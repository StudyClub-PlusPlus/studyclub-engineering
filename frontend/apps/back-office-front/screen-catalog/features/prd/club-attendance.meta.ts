import { form, study } from './fixtures';
import type { Recipe, ScreenStateDef, ScreenStep } from '../../types';

/**
 * ST-043 클럽 출석부 — 스터디 상세(클럽 기수) › 출석 탭의 날짜 판.
 * 얼리버드 10월 기수(40)와 9월 기수(39). 오늘은 10/16(KST) — 판에 「오늘」과 그 뒤 칸(미리 낸 휴가만)이 함께 보인다.
 * 신청 답 열 머리는 신청 폼에서 「출석부 표시」를 고른 질문 제목(「목표 시간」)이다.
 */
const NOW = '2026-10-16T03:00:00Z';
const PROGRAM_ID = 7;
const COHORTS = [
  { studyId: 39, month: '2026-09' },
  { studyId: 40, month: '2026-10' },
];
const MEMBERS: Array<[string, string]> = [
  ['새벽세시', '오전 5시'],
  ['모닝커피', '오전 6시'],
  ['코딩하는곰', '오전 6시'],
  ['꾸준함', '오전 5시'],
  ['하루한걸음', '오전 7시'],
  ['오늘도출근', '오전 6시'],
  ['데이터덕후', '오전 6시'],
  ['아침산책', '오전 6시 30분'],
];
/** 4번(하루한걸음)은 그 달 10일에 참여를 중단했다 — 맨 아래 흐린 줄 */
const LEFT = 4;
const CYCLE = [
  'PRESENT',
  'PRESENT',
  'PRESENT',
  'LATE',
  'PRESENT',
  'EXCUSED',
  'PRESENT',
  'ABSENT',
  'PRESENT',
  null,
] as const;
const TODAY = '2026-10-16';
/** 오늘 뒤 미리 낸 휴가 — 새벽세시 10/20 */
const ADVANCE_VACATION = { member: 0, day: '2026-10-20' };

const pad = (n: number) => String(n).padStart(2, '0');
/** 그 날 0시(KST) = 전날 15:00Z */
const midnight = (day: string) => new Date(Date.parse(`${day}T00:00:00+09:00`)).toISOString();

function roster(studyId: number, month: string) {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const days = Array.from({ length: last }, (_, i) => `${month}-${pad(i + 1)}`);
  const meetings = days.map((date, i) => ({ id: studyId * 100 + i + 1, scheduledAt: midnight(date), date }));
  let score = 0;
  let total = 0;
  const participants = MEMBERS.map(([displayName, rosterAnswer], i) => {
    const leftOn = i === LEFT ? `${month}-10` : null;
    const attendances = meetings
      .filter((mt) => mt.date <= TODAY && !(leftOn && mt.date > leftOn))
      .map((mt, d) => ({ meetingId: mt.id, status: CYCLE[(d * 3 + i * 7) % CYCLE.length] as string | null }))
      .filter((a) => a.status !== null);
    const advance = meetings.find((mt) => mt.date === ADVANCE_VACATION.day);
    if (advance && i === ADVANCE_VACATION.member) attendances.push({ meetingId: advance.id, status: 'EXCUSED' });
    let s = 0;
    let t = 0;
    for (const a of attendances) {
      if (a.status === 'EXCUSED') continue;
      t += 1;
      s += a.status === 'PRESENT' ? 1 : a.status === 'LATE' ? 0.5 : 0;
    }
    score += s;
    total += t;
    return {
      participantId: studyId * 10 + i + 1,
      displayName,
      discordNickname: null,
      rosterAnswers: [rosterAnswer],
      participantRole: 'MEMBER',
      captain: false,
      participantStatus: leftOn ? 'WITHDRAWN' : 'ACTIVE',
      leftAt: leftOn ? `${leftOn}T00:00:00Z` : null,
      attendances,
      attendanceRate: t === 0 ? null : s / t,
    };
  });
  return {
    study: {
      id: studyId,
      title: '얼리버드',
      participantCount: participants.length,
      totalMeetings: last,
      avgAttendanceRate: score / total,
    },
    meetings,
    participants,
  };
}

function participants(studyId: number) {
  return {
    studyId,
    participantCount: MEMBERS.length,
    recruitmentCapacity: 20,
    ownerCaptain: { accountId: 1, nickname: '테스트캡틴' },
    groups: [{ groupId: studyId * 10, name: '기본반', isDefault: true, canDelete: false }],
    participants: [],
  };
}

const api: NonNullable<Recipe['api']> = [
  // 머리의 표시 시간대 고르기 — 회원 시간대가 비면 「한국 · 서울」만 남는다
  { path: '/api/admin/member-time-zones', json: { items: [] } },
  {
    path: '/api/admin/studies',
    query: { studyKind: 'CLUB' },
    json: {
      items: COHORTS.map((c) => ({ studyId: c.studyId, programId: PROGRAM_ID, startAt: midnight(`${c.month}-01`) })),
      total: COHORTS.length,
      offset: 0,
      limit: 100,
    },
  },
  ...COHORTS.flatMap(({ studyId, month }) => {
    const base = `/api/admin/studies/${studyId}`;
    return [
      {
        path: base,
        json: {
          ...study,
          id: studyId,
          programId: PROGRAM_ID,
          programTitle: '얼리버드',
          title: '얼리버드',
          category: 'LIFESTYLE',
          studyKind: 'CLUB',
          status: studyId === 40 ? 'ONGOING' : 'ENDED',
          recruitStatus: 'RECRUIT_CLOSED',
          schedule: '매일 아침 인증 · 한 달 단위',
          capacity: 20,
          startAt: midnight(`${month}-01`),
        },
      },
      {
        path: `${base}/application-form`,
        json: {
          ...form,
          studyId,
          questions: [
            ...form.questions,
            { id: 'goal', label: '목표 시간', type: 'TEXT', required: true, showInRoster: true },
          ],
        },
      },
      { path: `${base}/attendances/summary`, json: { attendanceRate: roster(studyId, month).study.avgAttendanceRate } },
      { path: `${base}/participants`, json: participants(studyId) },
      { path: `${base}/attendances`, json: roster(studyId, month) },
    ];
  }),
];

const click = (selector: string): ScreenStep => ({ action: 'click', selector });
const URL = '/studies/40?tab=attendance';

function state(
  id: string,
  scenarios: string[],
  label: string,
  steps: ScreenStep[],
  assertions: ScreenStateDef['assertions'],
  viewports: ScreenStateDef['viewports'] = ['desktop'],
): ScreenStateDef {
  return {
    id,
    label,
    prdScenarios: scenarios,
    pageId: 'study-detail',
    rationale: `현재 코드의 ${label} 화면. 클럽 기수 출석 탭의 표시 상태 검증 — 저장 · 참여 중단은 실행하지 않는다.`,
    recipe: { now: NOW, api, render: { url: URL }, steps },
    viewports,
    assertions,
    screenshot: { fullPage: true },
  };
}

export const prdClubAttendanceStates: ScreenStateDef[] = [
  state(
    'study-detail--club-attendance',
    ['BO-ST-043-V01', 'BO-ST-043-S01', 'BO-ST-043-S05', 'BO-ST-043-S07'],
    '클럽 출석부 — 멤버 × 그 달 날짜 판',
    [],
    {
      visible: [
        'h2:has-text("출석")',
        'select[aria-label="바꿀 날짜"]',
        'button[aria-label="다음 달"]',
      ],
      hidden: ['button:has-text("일정")'],
      // 신청 답 열 머리는 「출석부 표시」 질문 제목 — 휴대폰에서는 열을 숨겨 글자로만 본다
      text: { body: '2026년 10월', thead: '목표 시간' },
    },
    ['desktop', 'mobile'],
  ),
  state(
    'study-detail--club-attendance-editing',
    ['BO-ST-043-S02', 'BO-ST-043-S03', 'BO-ST-043-S09'],
    '클럽 출석부 — 칸을 고쳐 저장 전 · 달 넘기기 잠김',
    [click('button[aria-label="새벽세시 10/4(일) 기록 없음"]'), click('label:has-text("모닝커피 선택")')],
    { disabled: ['button[aria-label="이전 달"]'], text: { body: '저장 안 한 칸 1' } },
  ),
  state(
    'study-detail--club-attendance-advance-vacation',
    ['BO-ST-043-S05'],
    '클럽 출석부 — 오늘 뒤 칸은 휴가만 미리 넣기',
    [click('button[aria-label="모닝커피 10/18(일) 기록 없음"]')],
    {
      visible: [
        'button[aria-label="모닝커피 10/18(일) 휴가 · 저장되지 않음"]',
        'button[aria-label="새벽세시 10/20(화) 휴가"]',
      ],
      text: { body: '저장 안 한 칸 1' },
    },
  ),
  state(
    'study-detail--club-attendance-help',
    ['BO-ST-043-V02'],
    '클럽 출석부 — 「?」 칸 글자 설명',
    [click('button[aria-label="출석 판 설명"]')],
    { text: { body: '지각 (0.5일)' } },
  ),
  state(
    'study-detail--club-attendance-withdraw',
    ['BO-ST-043-S06'],
    '클럽 출석부 — 참여 중단 확인',
    [click('label:has-text("모닝커피 선택")'), click('role=button[name="참여 중단" s]')],
    {
      visible: ['[role="dialog"]'],
      text: { '[role="dialog"]': '다음 달 기수를 만들 때 이어서 참여할 멤버에서 빠집니다.' },
    },
  ),
  state(
    'study-detail--club-attendance-past',
    ['BO-ST-043-S09', 'BO-ST-043-S10'],
    '클럽 출석부 — 지난 기수(9월), 참여 중단 · 취소 없음',
    [click('button[aria-label="이전 달"]')],
    { hidden: ['button:has-text("참여 중단")'], text: { body: '2026년 9월' } },
  ),
];
