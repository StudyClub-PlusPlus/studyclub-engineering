import { HttpResponse, passthrough } from 'msw';

import { CAPTAIN_STUDY_IDS, NAVIGATOR_STUDY_IDS, OFF_ROSTER_CAPTAIN_STUDY_IDS, getStudyMeetingIds } from './meetings';
import { studies } from '../../data';
import { getStudyCrew } from '../../data/crew';
import { currentUserName, mockClient, type MockResolveContext } from '../utils';

/**
 * 미팅 회고 목 — specs/meeting-retro/spec.md.
 * 다른 참여자는 끝난 회차마다 열에 여섯 꼴로 썼고, 나(participantId 1)는 가장 최근에 끝난 회차만 아직 안 썼다.
 * 캡틴 스터디(CAPTAIN_STUDY_IDS)도 내가 반 명부에 있으면 쓸 사람이다. 명부에 없는 캡틴 스터디(OFF_ROSTER_CAPTAIN_STUDY_IDS)에서만 쓸 사람이 아니다.
 */

const SECTIONS = ['GOOD', 'IMPROVE', 'FEELING'] as const;
type Section = (typeof SECTIONS)[number];
const MEETING_MINUTES = 120;
const LAST_MEETING_EXTRA_DAYS = 7;
const ME = 1;

const GOOD = [
  '같은 예제로 비교해 줘서 차이가 바로 보였어요.',
  '발표자가 예제를 직접 만들어 와서 토론이 구체적이었어요.',
  '표로 정리한 비교 자료가 좋았어요.',
  '실무 사례 이야기가 도움이 됐어요.',
  '시간 안에 딱 끝나서 집중이 잘 됐어요.',
];
const IMPROVE = [
  '실습 코드를 미리 공유해 주면 따라가기 쉬울 것 같아요.',
  '마지막 장까지는 시간이 부족했어요.',
  '화면 공유 글씨가 작았어요.',
  '토론 주제를 미리 알려 주세요.',
  '시작 시간이 자꾸 늦어져요.',
];
const FEELING = ['첫 발표라 떨렸는데 끝나고 나니 뿌듯해요.', '', '점점 스터디가 습관이 되는 느낌이에요.', '다음 주가 기다려져요.', ''];

type StoredRetro = {
  retroId: number;
  participantId: number;
  displayName: string;
  role: string;
  good: string;
  improve: string;
  feeling: string;
  writtenAt: string;
  likes: Record<Section, number>;
};

/** studyId → meetingId → 회고. 처음 열 때 가정 데이터로 채운다. */
const retroState = new Map<number, Map<number, StoredRetro[]>>();
/** 내가 누른 👍 — `${retroId}:${section}` */
const myLikes = new Set<string>();
let nextRetroId = 900_000;

function seed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return Math.abs(h);
}

function idOf(value: string | string[] | undefined) {
  return Number(Array.isArray(value) ? value[0] : value);
}

function error(status: number, errorCode: string, errorMessage: string) {
  return HttpResponse.json({ errorCode, errorMessage }, { status });
}

function contextOf(params: MockResolveContext['params'], request?: Request) {
  const studyId = idOf(params.studyId);
  const study = studies.find((s) => s.study_id === studyId);
  if (!study) return undefined;
  const captain = CAPTAIN_STUDY_IDS.has(studyId);
  const navigator = NAVIGATOR_STUDY_IDS.has(studyId);
  // 명부에 없는 캡틴 — 쓸 사람이 아니다 (서버는 participantId 가 null)
  const offRoster = captain && OFF_ROSTER_CAPTAIN_STUDY_IDS.has(studyId);
  const people = [
    ...(offRoster ? [] : [{ participantId: ME, name: currentUserName(request), role: navigator ? 'LEADER' : 'MEMBER' }]),
    ...getStudyCrew(study).crew.map((p, i) => ({ participantId: i + 2, name: p.name, role: 'MEMBER' })),
  ];
  const regular = getStudyMeetingIds(studyId, study)
    .filter((m) => m.type !== 'KICKOFF')
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  const meetings = regular.map((m, i) => {
    const end = new Date(m.scheduledAt).getTime() + MEETING_MINUTES * 60_000;
    const next = regular[i + 1];
    const deadline = next ? new Date(next.scheduledAt).getTime() : end + LAST_MEETING_EXTRA_DAYS * 86_400_000;
    return { id: m.id, no: i + 1, scheduledAt: m.scheduledAt, end, deadline };
  });
  return { studyId, captain, offRoster, navigator, people, meetings };
}

type Ctx = NonNullable<ReturnType<typeof contextOf>>;

function retrosOf(ctx: Ctx, meetingId: number): StoredRetro[] {
  const byMeeting = retroState.get(ctx.studyId) ?? new Map<number, StoredRetro[]>();
  retroState.set(ctx.studyId, byMeeting);
  const existing = byMeeting.get(meetingId);
  if (existing) return existing;
  const now = Date.now();
  const ended = ctx.meetings.filter((m) => m.end <= now);
  const meeting = ended.find((m) => m.id === meetingId);
  const list: StoredRetro[] = [];
  if (meeting) {
    const latest = ended.at(-1)?.id;
    for (const p of ctx.people) {
      const s = seed(`${meetingId}|${p.participantId}`);
      const wrote = p.participantId === ME ? meetingId !== latest : s % 10 < 6;
      if (!wrote) continue;
      list.push({
        retroId: nextRetroId++,
        participantId: p.participantId,
        displayName: p.name,
        role: p.role,
        good: GOOD[s % GOOD.length],
        improve: IMPROVE[(s >> 3) % IMPROVE.length],
        feeling: FEELING[(s >> 5) % FEELING.length],
        writtenAt: new Date(meeting.end + ((s >> 7) % 900) * 60_000).toISOString(),
        likes: { GOOD: s % 5, IMPROVE: (s >> 2) % 4, FEELING: 0 },
      });
    }
    for (const r of list) if (!r.feeling) r.likes.FEELING = 0;
    list.sort((a, b) => a.writtenAt.localeCompare(b.writtenAt));
  }
  byMeeting.set(meetingId, list);
  return list;
}

function ensure(ctx: Ctx, meetingId: number) {
  const meeting = ctx.meetings.find((m) => m.id === meetingId);
  if (!meeting || Date.now() < meeting.end)
    return { fail: error(409, 'RETRO_NOT_OPEN', '미팅이 끝나면 회고를 쓸 수 있어요.') };
  return { meeting };
}

/**
 * TODO(api): 실제 API 는 specs/meeting-retro/spec.md — 개발 서버에서만 이 목이 대신 답한다.
 */
export const meetingRetroMeHandlers = mockClient.createHandlerGroup('/api/me/studies', [
  {
    method: 'GET',
    path: '/:studyId/retros/status',
    presets: [
      {
        label: '정상',
        status: 200,
        response: ({ params, request }: MockResolveContext) => {
          const ctx = contextOf(params, request);
          if (!ctx) return error(404, 'NOT_FOUND', '스터디를 찾을 수 없습니다.');
          const now = Date.now();
          const all = getStudyMeetingIds(ctx.studyId, studies.find((s) => s.study_id === ctx.studyId)!).sort((a, b) =>
            a.scheduledAt.localeCompare(b.scheduledAt),
          );
          return {
            meetings: all.map((m) => {
              const r = ctx.meetings.find((x) => x.id === m.id);
              if (!r)
                return { meetingId: m.id, meetingEndAt: null, retroDeadline: null, retroOpen: null, retroMine: null };
              const mine = r.end <= now && retrosOf(ctx, r.id).some((x) => x.participantId === ME);
              return {
                meetingId: m.id,
                meetingEndAt: new Date(r.end).toISOString(),
                retroDeadline: new Date(r.deadline).toISOString(),
                retroOpen: r.end <= now && now < r.deadline,
                retroMine: ctx.offRoster ? null : mine,
              };
            }),
          };
        },
      },
    ],
  },
  {
    method: 'GET',
    path: '/:studyId/meetings/:meetingId/retros',
    presets: [
      {
        label: '정상',
        status: 200,
        response: ({ params, request }: MockResolveContext) => {
          const ctx = contextOf(params, request);
          if (!ctx) return error(404, 'NOT_FOUND', '스터디를 찾을 수 없습니다.');
          const meetingId = idOf(params.meetingId);
          const { fail } = ensure(ctx, meetingId);
          if (fail) return fail;
          const list = retrosOf(ctx, meetingId);
          const liked: Record<string, Record<string, boolean>> = {};
          for (const r of list) {
            const row = Object.fromEntries(SECTIONS.map((s) => [s, myLikes.has(`${r.retroId}:${s}`)]));
            if (Object.values(row).some(Boolean)) liked[String(r.retroId)] = row;
          }
          return {
            participantId: ctx.offRoster ? null : ME,
            retroId: list.find((r) => r.participantId === ME)?.retroId ?? null,
            liked,
          };
        },
      },
    ],
  },
  {
    method: 'PUT',
    path: '/:studyId/meetings/:meetingId/retro',
    presets: [
      {
        label: '성공',
        status: 200,
        response: async ({ params, request }: MockResolveContext) => {
          const ctx = contextOf(params, request);
          if (!ctx) return error(404, 'NOT_FOUND', '스터디를 찾을 수 없습니다.');
          if (ctx.offRoster) return error(403, 'FORBIDDEN', '이 회차의 회고를 작성할 수 없습니다.');
          const meetingId = idOf(params.meetingId);
          const { fail, meeting } = ensure(ctx, meetingId);
          if (fail) return fail;
          if (Date.now() >= meeting.deadline) return error(409, 'RETRO_CLOSED', '작성 기한이 지났어요.');
          const body = (await request.json()) as { good?: string; improve?: string; feeling?: string };
          const good = (body.good ?? '').trim();
          const improve = (body.improve ?? '').trim();
          const feeling = (body.feeling ?? '').trim();
          if (!good || !improve || good.length > 500 || improve.length > 500 || feeling.length > 500)
            return error(400, 'VALIDATION', '입력값을 확인해 주세요.');
          const list = retrosOf(ctx, meetingId);
          const mine = list.find((r) => r.participantId === ME);
          const writtenAt = new Date().toISOString();
          if (mine) {
            Object.assign(mine, { good, improve, feeling, writtenAt });
            if (!feeling) mine.likes.FEELING = 0;
            list.sort((a, b) => a.writtenAt.localeCompare(b.writtenAt));
            return new HttpResponse(null, { status: 200 });
          }
          const me = ctx.people.find((p) => p.participantId === ME)!;
          list.push({
            retroId: nextRetroId++,
            participantId: ME,
            displayName: me.name,
            role: me.role,
            good,
            improve,
            feeling,
            writtenAt,
            likes: { GOOD: 0, IMPROVE: 0, FEELING: 0 },
          });
          return new HttpResponse(null, { status: 201 });
        },
      },
      {
        label: '기한 지남',
        status: 409,
        response: { errorCode: 'RETRO_CLOSED', errorMessage: '작성 기한이 지났어요.' },
      },
    ],
  },
]);

function likeResponse(liked: boolean) {
  return ({ params, request }: MockResolveContext) => {
    const ctx = contextOf(params, request);
    if (!ctx) return error(404, 'NOT_FOUND', '스터디를 찾을 수 없습니다.');
    const meetingId = idOf(params.meetingId);
    const { fail } = ensure(ctx, meetingId);
    if (fail) return fail;
    const section = String(params.section) as Section;
    const retro = retrosOf(ctx, meetingId).find((r) => r.retroId === idOf(params.retroId));
    if (!retro || !SECTIONS.includes(section)) return error(404, 'NOT_FOUND', '회고를 찾을 수 없습니다.');
    if (retro.participantId === ME) return error(403, 'FORBIDDEN', '내 회고에는 공감할 수 없어요.');
    if (section === 'FEELING' && !retro.feeling) return error(409, 'EMPTY_SECTION', '비운 소감에는 공감할 수 없어요.');
    const key = `${retro.retroId}:${section}`;
    if (liked && !myLikes.has(key)) {
      myLikes.add(key);
      retro.likes[section] += 1;
    } else if (!liked && myLikes.has(key)) {
      myLikes.delete(key);
      retro.likes[section] -= 1;
    }
    return { count: retro.likes[section], liked };
  };
}

export const meetingRetroHandlers = mockClient.createHandlerGroup('/api/studies', [
  {
    method: 'GET',
    path: '/:studyId/meetings/:meetingId/retros',
    presets: [
      {
        label: '정상',
        status: 200,
        response: ({ params, request }: MockResolveContext) => {
          const ctx = contextOf(params, request);
          if (!ctx) return error(404, 'NOT_FOUND', '스터디를 찾을 수 없습니다.');
          const meetingId = idOf(params.meetingId);
          const { fail, meeting } = ensure(ctx, meetingId);
          if (fail) return fail;
          const list = retrosOf(ctx, meetingId);
          const lead = ctx.captain || ctx.navigator;
          const wrote = new Set(list.map((r) => r.participantId));
          return {
            meetingId,
            deadline: new Date(meeting.deadline).toISOString(),
            open: Date.now() < meeting.deadline,
            targets: lead ? ctx.people.length : null,
            // 회고는 익명이다 — 작성자 · 작성 시각을 싣지 않는다
            retros: list.map((r) => ({
              retroId: r.retroId,
              good: r.good,
              improve: r.improve,
              feeling: r.feeling,
              likes: { ...r.likes },
            })),
            // 작성 현황 — 명부 순서로. 누가 썼는지만, 어느 회고인지는 잇지 않는다
            written: lead
              ? ctx.people
                  .filter((p) => wrote.has(p.participantId))
                  .map((p) => ({ participantId: p.participantId, displayName: p.name }))
              : [],
            missing: lead
              ? ctx.people
                  .filter((p) => !wrote.has(p.participantId))
                  .map((p) => ({ participantId: p.participantId, displayName: p.name }))
              : [],
          };
        },
      },
    ],
  },
  {
    method: 'PUT',
    path: '/:studyId/meetings/:meetingId/retros/:retroId/likes/:section',
    presets: [{ label: '성공', status: 200, response: likeResponse(true) }],
  },
  {
    method: 'DELETE',
    path: '/:studyId/meetings/:meetingId/retros/:retroId/likes/:section',
    presets: [{ label: '성공', status: 200, response: likeResponse(false) }],
  },
]);

/* ── 백오피스 회고 모아보기 (GET /api/admin/retros) ─────────────────────── */

type AdminRow = {
  studyId: number;
  studyTitle: string;
  groupName: string;
  meetingId: number;
  meetingNo: number;
  meetingStartAt: string;
  closed: boolean;
  retro: StoredRetro | null;
};

const FIELD = { GOOD: 'good', IMPROVE: 'improve', FEELING: 'feeling' } as const;

/** 진행 중인 스터디의 끝난 회차 × 쓸 사람. 쓴 회고는 사용자 사이트 회고 목과 같은 데이터다. */
function adminRows(request?: Request): AdminRow[] {
  const now = Date.now();
  return studies
    .filter((s) => s.status === 'ongoing')
    .flatMap((study) => {
      const ctx = contextOf({ studyId: String(study.study_id) }, request);
      if (!ctx) return [];
      return ctx.meetings
        .filter((m) => m.end <= now)
        .flatMap((m) => {
          const list = retrosOf(ctx, m.id);
          return ctx.people.map((p) => ({
            studyId: ctx.studyId,
            studyTitle: study.title.ko,
            groupName: '기본반',
            meetingId: m.id,
            meetingNo: m.no,
            meetingStartAt: m.scheduledAt,
            closed: now >= m.deadline,
            retro: list.find((r) => r.participantId === p.participantId) ?? null,
          }));
        });
    });
}

/**
 * TODO(api): 실제 API 는 specs/meeting-retro/spec.md 「GET /api/admin/retros」(BE #128) — 개발 서버에서만 이 목이 대신 답한다.
 * CSV(export.csv)는 화면이 링크로 바로 열어 서비스 워커를 거치지 않으므로 목을 두지 않는다.
 */
export const adminRetrosHandlers = mockClient.createHandlerGroup('/api/admin', [
  {
    method: 'GET',
    path: '/retros',
    presets: [
      {
        label: '정상',
        status: 200,
        response: ({ request }: MockResolveContext) => {
          const url = new URL(request.url);
          const get = (k: string) => url.searchParams.get(k) ?? '';
          const studyId = Number(get('studyId')) || null;
          const meetingId = (studyId && Number(get('meetingId'))) || null;
          const section = get('section') as Section | '';
          const sections = (get('sections') ? get('sections').split(',') : SECTIONS) as Section[];
          const likeSort = get('likeSort') as Section | '';
          const likeDir = get('likeDir') === 'ASC' ? 1 : -1;
          const offset = Number(get('offset')) || 0;
          const limit = Number(get('limit')) || 20;

          const rows = adminRows(request).filter(
            (r) =>
              (!studyId || r.studyId === studyId) &&
              (!meetingId || r.meetingId === meetingId),
          );
          const written = rows.filter((r) => r.retro) as (AdminRow & { retro: StoredRetro })[];
          const has = (r: StoredRetro, s: Section) => Boolean(r[FIELD[s]]);
          const recent = (a: AdminRow & { retro: StoredRetro }, b: AdminRow & { retro: StoredRetro }) =>
            b.retro.writtenAt.localeCompare(a.retro.writtenAt);
          const items = section
            ? written
                .filter((r) => has(r.retro, section))
                .sort((a, b) =>
                  get('sort') === 'LIKES'
                    ? b.retro.likes[section] - a.retro.likes[section] || recent(a, b)
                    : recent(a, b),
                )
            : written
                .filter((r) => sections.some((s) => has(r.retro, s)))
                .sort((a, b) => {
                  if (likeSort) {
                    // 그 문항을 비운 회고는 방향과 상관없이 맨 뒤
                    const la = has(a.retro, likeSort) ? a.retro.likes[likeSort] : -1;
                    const lb = has(b.retro, likeSort) ? b.retro.likes[likeSort] : -1;
                    if (la !== lb) return la < 0 || lb < 0 ? lb - la : likeDir * (la - lb);
                  }
                  const sum = (r: StoredRetro) => sections.reduce((n, s) => n + (has(r, s) ? r.likes[s] : 0), 0);
                  return get('sort') === 'LIKES' ? sum(b.retro) - sum(a.retro) || recent(a, b) : recent(a, b);
                });
          const closed = rows.filter((r) => r.closed);
          return {
            summary: {
              rows: rows.length,
              written: written.length,
              closedRows: closed.length,
              closedWritten: closed.filter((r) => r.retro).length,
              good: written.filter((r) => has(r.retro, 'GOOD')).length,
              improve: written.filter((r) => has(r.retro, 'IMPROVE')).length,
              feeling: written.filter((r) => has(r.retro, 'FEELING')).length,
            },
            total: items.length,
            // 회고는 익명이다 — 참여자 이름을 싣지 않는다
            items: items.slice(offset, offset + limit).map((r) => ({
              retroId: r.retro.retroId,
              studyId: r.studyId,
              studyTitle: r.studyTitle,
              groupName: r.groupName,
              meetingId: r.meetingId,
              meetingNo: r.meetingNo,
              meetingStartAt: r.meetingStartAt,
              closed: r.closed,
              retro: {
                good: r.retro.good,
                improve: r.retro.improve,
                feeling: r.retro.feeling,
                likes: { ...r.retro.likes },
                writtenAt: r.retro.writtenAt,
              },
            })),
          };
        },
      },
      { label: '서버 오류', status: 500, response: { errorMessage: '회고를 불러오지 못했습니다.' } },
    ],
  },
  {
    // 회고 모아보기의 스터디 고르기만 답한다 — 다른 목록 요청(스터디 목록 화면)은 실제 서버로 보낸다
    method: 'GET',
    path: '/studies',
    presets: [
      {
        label: '진행 중 스터디',
        status: 200,
        response: ({ request }: MockResolveContext) => {
          const url = new URL(request.url);
          if (url.searchParams.get('status') !== 'ONGOING' || url.searchParams.get('sort') !== 'TITLE_ASC')
            return passthrough();
          const items = studies
            .filter((s) => s.status === 'ongoing')
            .map((s) => ({ studyId: s.study_id, title: s.title.ko }))
            .sort((a, b) => a.title.localeCompare(b.title));
          return { items, total: items.length, offset: 0, limit: 100 };
        },
      },
    ],
  },
]);
