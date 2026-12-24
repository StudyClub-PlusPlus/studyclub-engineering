import { mockClient, type MockResolveContext } from "../utils";
import { MOCK_ACTOR_ID, mockAdminAccounts } from "./accounts";

/**
 * 백오피스 참여 명단 — `GET /api/admin/studies/{studyId}/participants` (specs/study-group/spec.md 「참여 명단」,
 * 01-planning/stories/captain-view-attendees/PRD.md).
 * BE 가 아직 이 GET 을 만들지 않아(스펙작성중) 신청자 탭 · 일정 탭 발표자 · 출석부 줄이 비어 보인다.
 * devtool 에서 이 핸들러만 켜 두면 나머지 API 는 로컬 백엔드로 그대로 간다.
 *
 * 계약대로 — 기본은 `WITHDRAWN` 을 빼고 `?includeLeft=true` 면 넣는다. 정렬은 네비게이터 → 반 이름 → 닉네임.
 * `participantCount` 는 계약상 `ACTIVE` · `COMPLETED` 수다. 이 목에는 `COMPLETED` 행이 없어 `ACTIVE` 수와 같다.
 */

type Status = "ACTIVE" | "WITHDRAWN";

/** 신청서의 참여 가능 요일 — 평일 저녁형 · 주말형이 섞이게 id 로 돌려 쓴다. */
const DAY_SETS = [
  ["tue", "thu"],
  ["sat", "sun"],
  ["mon", "wed", "sat"],
  ["thu", "sat"],
  ["tue", "thu", "sun"],
  ["fri", "sat", "sun"],
];

/** 반별 스터디 시간 — 기본반은 아직 시각이 없고, 목요일반은 매주 목 20:00 KST. 반 편성안이 기존 반 · 시각 없는 기본반을 가른다 */
const GROUPS = [
  {
    groupId: 1,
    name: "기본반",
    isDefault: true,
    canDelete: false,
    daysOfWeek: [],
    startTime: null,
    timezone: "Asia/Seoul",
  },
  {
    groupId: 2,
    name: "목요일반",
    isDefault: false,
    canDelete: false,
    daysOfWeek: ["thu"],
    startTime: "20:00",
    timezone: "Asia/Seoul",
  },
];

const person = (
  id: number,
  nickname: string,
  status: Status,
  extra: {
    discordNickname?: string;
    groupId?: number;
    role?: "LEADER" | "MEMBER";
    timeZone?: string | null;
    accountId?: number;
    availableDays?: string[];
  } = {},
) => ({
  participantId: id,
  accountId: extra.accountId ?? 1000 + id,
  nickname,
  discordNickname: extra.discordNickname ?? null,
  regionGroup: null,
  timeZone: extra.timeZone === undefined ? "Asia/Seoul" : extra.timeZone,
  availableDays: extra.availableDays ?? DAY_SETS[id % DAY_SETS.length]!,
  groupId: extra.groupId ?? 1,
  participantRole: extra.role ?? "MEMBER",
  status,
  /** 서버처럼 담당 캡틴(ownerCaptain)과 같은 계정이면 true — `listOf` 가 채운다. */
  captain: false,
  joinedAt: `2026-10-${String(1 + (id % 9)).padStart(2, "0")}T01:00:00Z`,
});

type Row = ReturnType<typeof person>;

/**
 * 두 반 · 반마다 네비게이터 하나 · 신청한 담당 캡틴 한 줄(「캡틴」 칩) · 참여 중단(`includeLeft` 때만) ·
 * 디스코드 별명 없는 사람(「—」) · 시간대 없는 사람 · 닉네임이 겹치는 두 사람(디스코드 별명으로 가른다).
 */
const CREW: Row[] = [
  person(1, "jamie", "ACTIVE", {
    discordNickname: "제이미/BE/서울/분산시스템",
    role: "LEADER",
  }),
  // 담당 캡틴(캡틴 계정 3 · 다온)이 크루로도 신청한 줄
  person(2, "daon", "ACTIVE", {
    discordNickname: "다온/PM/서울",
    accountId: MOCK_ACTOR_ID,
  }),
  person(3, "doyun", "ACTIVE", {
    discordNickname: "도윤/FE/시애틀",
    timeZone: "America/Vancouver",
  }),
  person(4, "harin", "ACTIVE", { discordNickname: "하린/BE/부산" }),
  person(5, "minjun", "ACTIVE", { discordNickname: "민준/BE/서울" }),
  person(6, "minjun", "ACTIVE", {
    discordNickname: "민준/ML/LA",
    timeZone: "America/Los_Angeles",
  }),
  person(7, "seoyun", "ACTIVE", { timeZone: null }),
  // 신청서 없이 명부에 들어온 줄 — 요일이 비어 「-」
  person(9, "siwoo", "ACTIVE", { discordNickname: "시우/FE/서울", availableDays: [] }),
  person(8, "jihoo", "WITHDRAWN", { discordNickname: "지후/FE/서울" }),
  person(11, "chaewon", "ACTIVE", {
    discordNickname: "채원/DE/서울",
    groupId: 2,
    role: "LEADER",
  }),
  person(12, "eunwoo", "ACTIVE", {
    discordNickname: "은우/BE/토론토",
    groupId: 2,
    timeZone: "America/New_York",
  }),
  person(13, "yuna", "ACTIVE", { groupId: 2 }),
];

/** 스터디별 담당 캡틴 계정 id — 처음 값은 요청자(캡틴). 바꾸면 새로고침 전까지 남는다. */
const OWNERS = new Map<number, number>();
const ownerOf = (studyId: number) => {
  const id = OWNERS.get(studyId) ?? MOCK_ACTOR_ID;
  const account = mockAdminAccounts.find((a) => a.id === id);
  return account ? { accountId: account.id, nickname: account.nickname ?? `캡틴 ${account.id}` } : null;
};

const groupName = (id: number) =>
  GROUPS.find((g) => g.groupId === id)?.name ?? "";

function listOf(studyId: number, all: Row[], includeLeft: boolean) {
  const owner = ownerOf(studyId);
  const participants = all
    .filter((p) => includeLeft || p.status !== "WITHDRAWN")
    .map((p) => ({ ...p, captain: p.accountId === owner?.accountId }))
    .sort(
      (a, b) =>
        Number(b.participantRole === "LEADER") -
          Number(a.participantRole === "LEADER") ||
        groupName(a.groupId).localeCompare(groupName(b.groupId)) ||
        a.nickname.localeCompare(b.nickname),
    );
  return {
    studyId,
    participantCount: all.filter((p) => p.status === "ACTIVE").length,
    recruitmentCapacity: 20,
    ownerCaptain: owner,
    captainCandidates: mockAdminAccounts
      .filter((a) => a.systemRole === "ADMIN")
      .map((a) => ({ accountId: a.id, nickname: a.nickname ?? `account_${a.id}`, onboarded: a.nickname !== null })),
    groups: GROUPS,
    participants,
  };
}

const studyIdOf = ({ params }: MockResolveContext) =>
  Number(Array.isArray(params.id) ? params.id[0] : params.id);
const includeLeftOf = ({ request }: MockResolveContext) =>
  new URL(request.url).searchParams.get("includeLeft") === "true";

export const adminParticipantsHandlers = mockClient.createHandlerGroup(
  "/api/admin/studies",
  [
    {
      method: "GET",
      path: "/:id/participants",
      presets: [
        {
          label: "정상 (두 반 · 10명)",
          status: 200,
          response: (ctx: MockResolveContext) =>
            listOf(studyIdOf(ctx), CREW, includeLeftOf(ctx)),
        },
        {
          label: "빈 명단",
          status: 200,
          response: (ctx: MockResolveContext) =>
            listOf(studyIdOf(ctx), [], includeLeftOf(ctx)),
        },
        {
          label: "서버 오류",
          status: 500,
          response: { errorMessage: "서버 오류가 발생했습니다." },
        },
      ],
    },
    {
      method: "PATCH",
      path: "/:id/participants",
      presets: [
        {
          label: "성공 (반 · 역할 반영)",
          status: 200,
          // 바꾼 값을 CREW 에 남긴다. 저장 뒤 다시 불러와도 그대로 보이게 (새로고침하면 초기화).
          response: async ({ request }: MockResolveContext) => {
            const { changes } = (await request.json()) as {
              changes: {
                participantId: number;
                groupId?: number;
                participantRole?: "LEADER" | "MEMBER";
              }[];
            };
            return {
              participants: changes.map((c) => {
                const row = CREW.find((p) => p.participantId === c.participantId);
                if (row) {
                  row.groupId = c.groupId ?? row.groupId;
                  row.participantRole = c.participantRole ?? row.participantRole;
                }
                return {
                  participantId: c.participantId,
                  participantRole: row?.participantRole ?? c.participantRole,
                  groupId: row?.groupId ?? c.groupId,
                };
              }),
            };
          },
        },
        {
          label: "비활성 크루 거절",
          status: 409,
          response: {
            errorCode: "PARTICIPANT_NOT_ACTIVE",
            errorMessage: "participantId 4: 활성 상태의 크루만 변경할 수 있습니다.",
          },
        },
        {
          label: "네비게이터 초과 거절",
          status: 409,
          response: {
            errorCode: "NAVIGATOR_LIMIT_EXCEEDED",
            errorMessage:
              "groupId 2: 네비게이터는 반마다 2명까지입니다 (participantId 1, participantId 2, participantId 3).",
          },
        },
      ],
    },
    {
      method: "PATCH",
      path: "/:id/owner-captain",
      presets: [
        {
          label: "성공",
          status: 200,
          response: async (ctx: MockResolveContext) => {
            const studyId = studyIdOf(ctx);
            const { accountId } = (await ctx.request.json()) as { accountId: number };
            OWNERS.set(studyId, accountId);
            return { studyId, ownerCaptain: ownerOf(studyId) };
          },
        },
        {
          label: "캡틴 아님",
          status: 409,
          response: {
            errorCode: "OWNER_CAPTAIN_NOT_ADMIN",
            errorMessage: "캡틴만 담당 캡틴이 될 수 있습니다.",
          },
        },
      ],
    },
  ],
);
