import { study } from './fixtures';
import type { Recipe, ScreenStateDef, ScreenStep } from '../../types';

// ST-040 백오피스 회고 탭 — 응답 모양은 src/features/meeting-retro/response-schema.ts.
// 시각은 카탈로그 고정 시각(2026-10-31T03:00:00Z) 앞뒤로 둔다: 1 · 2회차는 끝났고 3회차는 아직이다.
const studyPath = `/api/admin/studies/${study.id}`;
const participantsPath = `${studyPath}/participants`;
const statusPath = `/api/me/studies/${study.id}/retros/status`;
const listPath = (meetingId: number) => `/api/studies/${study.id}/meetings/${meetingId}/retros`;

const group = (groupId: number, name: string, i: number) => ({ groupId, name, isDefault: i === 0, canDelete: i > 0 });
const participants = (groups: ReturnType<typeof group>[]) => ({
  studyId: study.id, participantCount: 0, recruitmentCapacity: null, ownerCaptain: null, groups, participants: [],
});
const twoGroups = participants([group(1, 'A반', 0), group(2, 'B반', 1)]);

const meeting = (id: number, number: number, scheduledAt: string) => ({
  id, type: number === 0 ? 'KICKOFF' : 'REGULAR', number, scheduledAt, title: null, presenter1: null, presenter2: null, started: true,
});
const meetings = (groupId: number, list: ReturnType<typeof meeting>[]) => ({
  studyGroup: { id: groupId, name: '', timezone: 'Asia/Seoul', startTime: '20:00', navigatorName: null, rules: null, daysOfWeek: null },
  me: { participantId: null, canEdit: true }, participants: [], meetings: list,
});
const groupMeetings = meetings(1, [
  meeting(100, 0, '2026-10-08T11:00:00Z'),
  meeting(101, 1, '2026-10-15T11:00:00Z'),
  meeting(102, 2, '2026-10-29T11:00:00Z'),
  meeting(103, 3, '2026-11-05T11:00:00Z'),
]);
const status = {
  meetings: [
    { meetingId: 100, meetingEndAt: null, retroDeadline: null, retroOpen: null, retroMine: null },
    { meetingId: 101, meetingEndAt: '2026-10-15T13:00:00Z', retroDeadline: '2026-10-29T11:00:00Z', retroOpen: false, retroMine: null },
    { meetingId: 102, meetingEndAt: '2026-10-29T13:00:00Z', retroDeadline: '2026-11-05T11:00:00Z', retroOpen: true, retroMine: null },
    { meetingId: 103, meetingEndAt: '2026-11-05T13:00:00Z', retroDeadline: '2026-11-12T13:00:00Z', retroOpen: false, retroMine: null },
  ],
};
/** 회고는 익명이다 — 작성자 · 작성 시각이 없다. 누가 썼는지는 written 에만 */
const retro = (retroId: number, good: string, improve: string, feeling: string,
  likes: { GOOD: number; IMPROVE: number; FEELING: number }) => ({ retroId, good, improve, feeling, likes });
const list = {
  meetingId: 102, deadline: '2026-11-05T11:00:00Z', open: true, targets: 4,
  retros: [
    retro(1, '같은 예제로 비교해 줘서 차이가 바로 보였어요.', '실습 코드를 미리 공유해 주세요.', '', { GOOD: 1, IMPROVE: 3, FEELING: 0 }),
    retro(2, '발표 자료가 깔끔했어요.', '마지막 장은 시간이 부족했어요.', '첫 발표라 떨렸는데 뿌듯해요.', { GOOD: 4, IMPROVE: 1, FEELING: 2 }),
  ],
  written: [{ participantId: 11, displayName: '테스트크루' }, { participantId: 12, displayName: '테스트크루2' }],
  missing: [{ participantId: 13, displayName: '테스트크루3' }, { participantId: 14, displayName: '테스트네비' }],
};

/** 회고 탭이 부르는 응답 — 반 목록 · 반 회차 · 회고 상태 · 고른 회차 목록. */
const retroTabApi = (overrides: NonNullable<Recipe['api']> = []): NonNullable<Recipe['api']> => [
  ...overrides,
  { path: participantsPath, json: twoGroups },
  { path: `${studyPath}/groups/1/meetings`, json: groupMeetings },
  { path: statusPath, query: { studyGroupId: '1' }, json: status },
  { path: listPath(102), json: list },
];

const click = (selector: string): ScreenStep => ({ action: 'click', selector });
function state(id: string, scenario: string, pageId: string, url: string, text: string,
  api: NonNullable<Recipe['api']>, steps: ScreenStep[] = []): ScreenStateDef {
  return { id, label: text, pageId, prdScenarios: [scenario],
    rationale: 'PRD 연결 화면의 현재 코드 표시 상태. 서버 판정(쓸 사람 · 기한)은 이 캡처의 검증 범위가 아니다.',
    recipe: { render: { url }, api, steps }, viewports: ['desktop'], assertions: { text: { main: text } }, screenshot: { fullPage: true } };
}
const tabUrl = `/studies/${study.id}?tab=retro`;

export const prdRetroStates: ScreenStateDef[] = [
  state('study-detail--retro', 'BO-ST-040-S01', 'study-detail', tabUrl, '4명 중 2명 작성', retroTabApi()),
  state('study-detail--retro-no-ended', 'BO-ST-040-S01', 'study-detail', tabUrl, '이 반은 아직 끝난 미팅이 없습니다.',
    retroTabApi([{ path: statusPath, query: { studyGroupId: '1' }, json: { meetings: [status.meetings[0], status.meetings[3]] } }])),
  state('study-detail--retro-empty', 'BO-ST-040-S01', 'study-detail', tabUrl, '아직 이 회차에 남긴 회고가 없습니다.',
    retroTabApi([{ path: listPath(102), json: { ...list, retros: [], written: [], missing: [...list.missing, { participantId: 11, displayName: '테스트크루' }, { participantId: 12, displayName: '테스트크루2' }] } }])),
];
for (const item of prdRetroStates) {
  if (item.id === 'study-detail--retro') {
    item.assertions!.visible = ['[aria-label="작성 현황"]', 'nav[aria-label="반"]'];
    item.viewports = ['desktop', 'mobile'];
  }
}
// 회차 칩을 눌러 지난 회차를 본다 — 마감 문구가 「… 마감」으로 바뀐다
prdRetroStates.push({
  ...state('study-detail--retro-closed-meeting', 'BO-ST-040-S01', 'study-detail', tabUrl, '10.29 20:00 KST 마감',
    retroTabApi([{ path: listPath(101), json: { ...list, meetingId: 101, deadline: '2026-10-29T11:00:00Z', open: false } }]),
    [click('[role="radio"]:has-text("1회차")')]),
});
