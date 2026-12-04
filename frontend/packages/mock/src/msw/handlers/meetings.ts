import { HttpResponse } from "msw";

import { studies } from "../../data";
import { getStudyCrew } from "../../data/crew";
import { currentUserName, mockClient, type MockResolveContext } from "../utils";

const GROUP_ID_OFFSET = 1000;
// 같은 스터디의 다른 반 — 크루·네비게이터도 보기만 한다
const OTHER_GROUP_ID_OFFSET = 1500;
/** 4줄 — line-clamp-4 에서 잘리지 않으므로 「모두 보기」 버튼 없음 */
const RULES_SHORT = `1. 각 주차에 최대 2명(발표자1, 발표자2)이 발표를 진행합니다.
2. 발표자1이 메인으로 발표하고, 발표자2는 부족한 점을 보충하거나 덧붙입니다.
3. 발표 자료는 언어 무관, 단 1장이라도 같이 볼 수 있는 자료를 준비합니다.
4. 발표 1시간(2명), Q&A 20분. 질문은 각자 1개씩 준비하면 좋습니다(강제 아님).`;

/** 5줄 — line-clamp-4 에서 잘리므로 「모두 보기」 버튼 노출 */
const RULES_LONG = `1. 각 주차에 최대 2명(발표자1, 발표자2)이 발표를 진행합니다.
2. 발표자1이 메인으로 발표하고, 발표자2는 부족한 점을 보충하거나 덧붙입니다.
3. 발표 자료는 언어 무관, 단 1장이라도 같이 볼 수 있는 자료를 준비합니다.
4. 발표 1시간(2명), Q&A 20분. 질문은 각자 1개씩 준비하면 좋습니다(강제 아님).
5. 불참 시 최소 하루 전까지 채널에 미리 공유해 주세요.`;

/** 5줄 규칙을 쓸 스터디 ID. 나머지는 RULES_SHORT. */
const LONG_RULES_IDS = new Set([3, 9, 19, 22, 25, 28]);
const rulesState = new Map<number, string>();

function rulesFor(studyId: number): string {
  if (rulesState.has(studyId)) return rulesState.get(studyId)!;
  return LONG_RULES_IDS.has(studyId) ? RULES_LONG : RULES_SHORT;
}
export const CAPTAIN_STUDY_IDS = new Set([1, 9, 14, 20]);
/**
 * 캡틴 스터디 중 내가 반 명부에 없는 곳 — 회차 응답의 me.participantId 가 null 이고 명부에 내가 없다.
 * 나머지 캡틴 스터디(1 · 9)는 명부에 있다(스터디를 만들 때 들어간다). 회고는 명부에 있으면 쓰고, 없으면 쓰지 않는다.
 */
export const OFF_ROSTER_CAPTAIN_STUDY_IDS = new Set([20]);
// 11 · 14 는 클럽 기수(얼리버드 · WeeklyX 9월)다 — 클럽에는 네비게이터가 없어 네비게이터 예시는 스터디(19)로 둔다
export const NAVIGATOR_STUDY_IDS = new Set([19]);
export const withdrawnState = new Map<number, Set<number>>();
export function getWithdrawnParticipants(studyId: number): Set<number> {
  return withdrawnState.get(studyId) ?? new Set<number>();
}
type MeetingRow = {
  id: number;
  type: string;
  number: number;
  scheduledAt: string;
  title: string;
  presenter1: { participantId: number; name: string; active: boolean } | null;
  presenter2: { participantId: number; name: string; active: boolean } | null;
  started: boolean;
};
type MeetingResponse = {
  study: {
    id: number;
    title: string;
    discordChannelUrl: string | null;
    driveUrl: string | null;
  };
  studyGroup: {
    id: number;
    name: string;
    timezone: string;
    startTime: string;
    navigatorName: string;
    rules: string | null;
  };
  me: { participantId: number | null; canEdit: boolean };
  participants: Array<{
    participantId: number;
    name: string;
    discordNickname?: string | null;
    left?: boolean;
    active?: boolean;
  }>;
  meetings: MeetingRow[];
  groups: Array<{ id: number; name: string }>;
};
const meetingState = new Map<number, MeetingRow[]>();

function addDaysYmd(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function meetingsWithKickoff(
  study: (typeof studies)[number],
  crewMeetings: ReturnType<typeof getStudyCrew>["meetings"],
): Array<{ id: string; no: number; date: string }> {
  const sorted = [...crewMeetings].sort((a, b) => a.date.localeCompare(b.date));
  const first = sorted[0];
  if (!first) return sorted;
  const kickoffMeeting = {
    id: `${study.id}-kickoff`,
    no: 0,
    date: addDaysYmd(first.date, -7),
  };
  return [kickoffMeeting, ...sorted];
}

/** attendance 핸들러가 동일한 meeting ID를 쓸 수 있도록 현재 상태를 공유 */
export function getStudyMeetingIds(
  studyId: number,
  study: (typeof studies)[number],
): Array<{ id: number; scheduledAt: string; type: string }> {
  const stored = meetingState.get(studyId);
  if (stored)
    return stored.map((m) => ({ id: m.id, scheduledAt: m.scheduledAt, type: m.type }));
  const crew = getStudyCrew(study);
  const time =
    study.schedule?.ko
      .match(/(\d{1,2}):(\d{2})/)
      ?.slice(1)
      .join(":") ?? "20:00";
  return meetingsWithKickoff(study, crew.meetings).map((m) => ({
    id: numericId(m.id),
    scheduledAt: `${m.date}T${time}:00+09:00`,
    type: m.no === 0 ? "KICKOFF" : "REGULAR",
  }));
}

function studyOf(id: string | string[] | undefined) {
  const studyId = Number(Array.isArray(id) ? id[0] : id);
  return studies.find((study) => study.study_id === studyId);
}

export function numericMeetingId(value: string) {
  return Math.abs(
    [...value].reduce(
      (hash, character) => (hash * 31 + character.charCodeAt(0)) | 0,
      7,
    ),
  );
}

const numericId = numericMeetingId;

function scheduledAt(date: string, study: (typeof studies)[number]) {
  const time =
    study.schedule?.ko
      .match(/(\d{1,2}):(\d{2})/)
      ?.slice(1)
      .join(":") ?? "20:00";
  return `${date}T${time}:00+09:00`;
}

function responseFor({
  request,
  params,
}: Pick<MockResolveContext, "params"> & { request?: Request }):
  MeetingResponse | undefined {
  const study = studyOf(params.studyId);
  if (!study) return undefined;
  const crew = getStudyCrew(study);
  const groupId = study.study_id + GROUP_ID_OFFSET;
  const isCaptain = CAPTAIN_STUDY_IDS.has(study.study_id);
  const offRoster = isCaptain && OFF_ROSTER_CAPTAIN_STUDY_IDS.has(study.study_id);
  const isNavigator = NAVIGATOR_STUDY_IDS.has(study.study_id);
  const myName = currentUserName(request);
  const withdrawnSet = getWithdrawnParticipants(study.study_id);

  const navigatorName = isNavigator ? myName : isCaptain ? "가온" : "소율";
  const otherGroupId = study.study_id + OTHER_GROUP_ID_OFFSET;
  const viewingOther =
    request != null &&
    Number(new URL(request.url).searchParams.get("studyGroupId")) === otherGroupId;

  let participants: Array<{
    participantId: number;
    name: string;
    discordNickname?: string | null;
    left?: boolean;
    active?: boolean;
  }>;
  if (isCaptain) {
    participants = [
      ...(offRoster ? [] : [{ participantId: 1, name: myName, discordNickname: null }]),
      { participantId: 2, name: "가온", discordNickname: null },
      ...crew.crew
        .filter((p) => p.name !== "가온")
        .map((p, i) => ({
          participantId: i + 3,
          name: p.name,
          discordNickname: p.discordNickname ?? null,
        })),
    ];
  } else if (isNavigator) {
    participants = [
      { participantId: 1, name: myName, discordNickname: null },
      ...crew.crew.map((p, i) => ({
        participantId: i + 2,
        name: p.name,
        discordNickname: p.discordNickname ?? null,
      })),
    ];
  } else {
    participants = [
      { participantId: 1, name: myName, discordNickname: null },
      { participantId: 2, name: "소율", discordNickname: null },
      ...crew.crew
        .filter((p) => p.name !== "소율")
        .map((p, i) => ({
          participantId: i + 3,
          name: p.name,
          discordNickname: p.discordNickname ?? null,
        })),
    ];
  }

  participants = participants.map((p) => ({
    ...p,
    left: withdrawnSet.has(p.participantId),
    active: !withdrawnSet.has(p.participantId),
  }));

  const response = {
    study: {
      id: study.study_id,
      title: study.title.ko,
      discordChannelUrl: study.discord_url ?? null,
      driveUrl: study.driveUrl ?? null,
    },
    studyGroup: {
      id: viewingOther ? otherGroupId : groupId,
      name: viewingOther ? "다른 분반" : "내 스터디 분반",
      timezone: "Asia/Seoul",
      startTime: study.schedule?.ko.match(/(\d{1,2}:\d{2})/)?.[1] ?? "20:00",
      navigatorName: viewingOther ? "하람" : navigatorName,
      rules: viewingOther ? null : rulesFor(study.study_id),
    },
    me: {
      participantId: offRoster || viewingOther ? null : 1,
      canEdit: isCaptain || (isNavigator && !viewingOther),
      captain: isCaptain,
    },
    groups: [
      { id: groupId, name: "내 스터디 분반" },
      { id: otherGroupId, name: "다른 분반" },
    ],
    participants,
    meetings: meetingsWithKickoff(study, crew.meetings).map((meeting) => ({
      id: numericId(meeting.id),
      type: meeting.no === 0 ? "KICKOFF" : "REGULAR",
      number: meeting.no,
      scheduledAt: scheduledAt(meeting.date, study),
      title: meeting.no === 0 ? "킥오프" : "",
      presenter1:
        study.study_id === 19 && meeting.no === 4
          ? { participantId: 2, name: "건우", active: true }
          : null,
      presenter2: null,
      started:
        new Date(scheduledAt(meeting.date, study)).getTime() <= Date.now(),
    })),
  };
  const baseMeetings = meetingState.get(study.study_id) ?? response.meetings;
  // 참여 중단한 사람은 아직 시작하지 않은 회차의 발표자에서 빠진다(10-18 D7). 지난 회차의 발표 기록은 남긴다
  const presenterOf = (p: MeetingRow["presenter1"], started: boolean) => {
    if (!p) return null;
    const active = !withdrawnSet.has(p.participantId);
    return active || started ? { ...p, active } : null;
  };
  const meetings = baseMeetings.map((m) => {
    const started = new Date(m.scheduledAt).getTime() <= Date.now();
    return {
      ...m,
      presenter1: presenterOf(m.presenter1, started),
      presenter2: presenterOf(m.presenter2, started),
    };
  });
  return { ...response, participants, meetings };
}

function studyIdOf(params: Record<string, string | string[]>) {
  return Number(
    Array.isArray(params.studyId) ? params.studyId[0] : params.studyId,
  );
}

/**
 * TODO(api): GET /api/studies/:studyId/meetings
 * TODO(api): POST /api/studies/:studyId/meetings
 * TODO(api): PUT /api/studies/:studyId/meetings/:meetingId
 * TODO(api): DELETE /api/studies/:studyId/meetings (본문 studyGroupId · meetingIds)
 * TODO(api): PUT /api/studies/:studyId/groups/:groupId/rules
 * TODO(api): PUT /api/studies/:studyId/meetings/:meetingId/presenters/:slot/me
 * TODO(api): DELETE /api/studies/:studyId/meetings/:meetingId/presenters/:slot/me
 */
/**
 * 응답 모양은 실제 API(`StudyMeetingListResponse`)와 같게 — 목이 더 주는 필드를 화면이 기대면 실제 연결에서 깨진다.
 * 안에서 쓰는 참여 중단 · 캡틴 · 디스코드 닉네임은 내보내기 직전에 뺀다 (MeView = participantId · canEdit, ParticipantView = participantId · name).
 */
function toApiResponse(r: ReturnType<typeof responseFor>) {
  if (!r) return r;
  return {
    ...r,
    me: { participantId: r.me.participantId, canEdit: r.me.canEdit },
    participants: r.participants.map(({ participantId, name }) => ({ participantId, name })),
  };
}

export const studyMeetingsHandlers = mockClient.createHandlerGroup(
  "/api/studies",
  [
    {
      method: "GET",
      path: "/:studyId/meetings",
      presets: [
        {
          label: "정상",
          status: 200,
          response: (context: MockResolveContext) =>
            toApiResponse(responseFor(context)) ??
            HttpResponse.json(
              {
                errorCode: "NOT_FOUND",
                errorMessage: "스터디를 찾을 수 없습니다.",
              },
              { status: 404 },
            ),
        },
        {
          label: "권한 없음",
          status: 403,
          response: {
            errorCode: "FORBIDDEN",
            errorMessage: "권한이 없습니다.",
          },
        },
      ],
    },
    {
      method: "POST",
      path: "/:studyId/meetings",
      presets: [
        {
          label: "성공",
          status: 204,
          response: async ({ request, params }: MockResolveContext) => {
            const studyId = studyIdOf(params);
            const current = responseFor({ params })?.meetings ?? [];
            const body = (await request.json()) as {
              scheduledAts: string[];
              title?: string;
            };
            const next = [...current];
            body.scheduledAts.forEach((scheduledAt, index) =>
              next.push({
                id: Date.now() + index,
                type: "REGULAR",
                number: next.length + 1,
                scheduledAt,
                title: body.title ?? "",
                presenter1: null,
                presenter2: null,
                started: new Date(scheduledAt).getTime() <= Date.now(),
              }),
            );
            meetingState.set(studyId, next);
            return null;
          },
        },
        {
          label: "권한 없음",
          status: 403,
          response: {
            errorCode: "FORBIDDEN",
            errorMessage: "권한이 없습니다.",
          },
        },
      ],
    },
    {
      method: "PUT",
      path: "/:studyId/meetings/:meetingId",
      presets: [
        {
          label: "성공",
          status: 204,
          response: async ({ request, params }: MockResolveContext) => {
            const studyId = studyIdOf(params);
            const meetingId = Number(
              Array.isArray(params.meetingId)
                ? params.meetingId[0]
                : params.meetingId,
            );
            const body = (await request.json()) as {
              scheduledAt: string;
              title?: string;
              presenter1ParticipantId?: number | null;
              presenter2ParticipantId?: number | null;
            };
            const current = responseFor({ params })?.meetings ?? [];
            const participants = responseFor({ params })?.participants ?? [];
            const toPresenter = (id: number | null | undefined) => {
              if (!id) return null;
              const found = participants.find((p) => p.participantId === id);
              return found
                ? {
                    participantId: found.participantId,
                    name: found.name,
                    active: !found.left,
                  }
                : null;
            };
            meetingState.set(
              studyId,
              current.map((meeting) =>
                meeting.id === meetingId
                  ? {
                      ...meeting,
                      scheduledAt: body.scheduledAt,
                      title: body.title ?? "",
                      started:
                        new Date(body.scheduledAt).getTime() <= Date.now(),
                      presenter1:
                        "presenter1ParticipantId" in body
                          ? toPresenter(body.presenter1ParticipantId)
                          : meeting.presenter1,
                      presenter2:
                        "presenter2ParticipantId" in body
                          ? toPresenter(body.presenter2ParticipantId)
                          : meeting.presenter2,
                    }
                  : meeting,
              ),
            );
            return null;
          },
        },
        {
          label: "권한 없음",
          status: 403,
          response: {
            errorCode: "FORBIDDEN",
            errorMessage: "권한이 없습니다.",
          },
        },
      ],
    },
    {
      method: "DELETE",
      path: "/:studyId/meetings",
      presets: [
        {
          label: "성공",
          status: 204,
          response: async ({ params, request }: MockResolveContext) => {
            const studyId = studyIdOf(params);
            const body = (await request.json()) as { meetingIds: number[] };
            const ids = new Set(body.meetingIds);
            const current = responseFor({ params })?.meetings ?? [];
            meetingState.set(
              studyId,
              current.filter((meeting) => !ids.has(meeting.id)),
            );
            return null;
          },
        },
        {
          label: "시작한 회차가 섞임",
          status: 409,
          response: {
            errorCode: "MEETING_ALREADY_STARTED",
            errorMessage: "3회차는 이미 시작해 지울 수 없습니다.",
          },
        },
        {
          label: "권한 없음",
          status: 403,
          response: {
            errorCode: "FORBIDDEN",
            errorMessage: "권한이 없습니다.",
          },
        },
      ],
    },
    {
      method: "PUT",
      path: "/:studyId/groups/:groupId/rules",
      presets: [
        {
          label: "성공",
          status: 204,
          response: async ({ params, request }: MockResolveContext) => {
            const studyId = studyIdOf(params);
            try {
              const body = (await request.json()) as { rules?: string };
              if (body?.rules !== undefined) {
                rulesState.set(studyId, body.rules);
              }
            } catch {}
            return null;
          },
        },
        {
          label: "권한 없음",
          status: 403,
          response: {
            errorCode: "FORBIDDEN",
            errorMessage: "권한이 없습니다.",
          },
        },
      ],
    },
    {
      method: "PUT",
      path: "/:studyId/meetings/:meetingId/presenters/:slot/me",
      presets: [
        {
          label: "성공",
          status: 204,
          response: ({ params, request }: MockResolveContext) => {
            const studyId = studyIdOf(params);
            const meetingId = Number(
              Array.isArray(params.meetingId)
                ? params.meetingId[0]
                : params.meetingId,
            );
            const slot = Number(
              Array.isArray(params.slot) ? params.slot[0] : params.slot,
            ) as 1 | 2;
            const current = responseFor({ params, request })?.meetings ?? [];
            const myName = currentUserName(request);
            const me = { participantId: 1, name: myName, active: true };
            meetingState.set(
              studyId,
              current.map((m) =>
                m.id === meetingId
                  ? {
                      ...m,
                      ...(slot === 1 ? { presenter1: me } : { presenter2: me }),
                    }
                  : m,
              ),
            );
            return null;
          },
        },
        {
          label: "선착순 마감",
          status: 409,
          response: {
            errorCode: "PRESENTER_SLOT_TAKEN",
            errorMessage: "이미 다른 크루가 신청했습니다.",
          },
        },
        {
          label: "권한 없음",
          status: 403,
          response: {
            errorCode: "FORBIDDEN",
            errorMessage: "권한이 없습니다.",
          },
        },
      ],
    },
    {
      method: "DELETE",
      path: "/:studyId/meetings/:meetingId/presenters/:slot/me",
      presets: [
        {
          label: "성공",
          status: 204,
          response: ({ params, request }: MockResolveContext) => {
            const studyId = studyIdOf(params);
            const meetingId = Number(
              Array.isArray(params.meetingId)
                ? params.meetingId[0]
                : params.meetingId,
            );
            const slot = Number(
              Array.isArray(params.slot) ? params.slot[0] : params.slot,
            ) as 1 | 2;
            const current = responseFor({ params, request })?.meetings ?? [];
            meetingState.set(
              studyId,
              current.map((m) =>
                m.id === meetingId
                  ? {
                      ...m,
                      ...(slot === 1
                        ? { presenter1: null }
                        : { presenter2: null }),
                    }
                  : m,
              ),
            );
            return null;
          },
        },
        {
          label: "권한 없음",
          status: 403,
          response: {
            errorCode: "FORBIDDEN",
            errorMessage: "권한이 없습니다.",
          },
        },
      ],
    },
  ],
);
