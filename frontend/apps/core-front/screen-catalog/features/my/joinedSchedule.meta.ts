import type { ScreenStateDef } from '../../types';

const CREW_STORAGE = [
  {
    key: 'sc_user',
    value: {
      id: 1,
      email: 'crew@test.com',
      nickname: '테스트크루',
      picture: null,
      role: 'MEMBER',
      onboardingCompletedAt: '2026-08-01T00:00:00Z',
    },
  },
];

export const joinedScheduleScreenStates: ScreenStateDef[] = [
  // ─── 일정 탭 (Schedule) ───────────────────────────────────────────────────
  {
    id: 'my-joined-schedule--crew',
    prdScenarios: ['CORE-ST-015-V02', 'CORE-ST-011-V01', 'CORE-ST-011-S01'],
    label: '내 스터디 일정 — 크루 (조회 & 발표 신청)',
    pageId: 'my-joined-schedule',
    rationale:
      '일반 크루 권한으로 접속했을 때 회차 추가 버튼이 없고, 발표자 신청 칩과 읽기 전용 표가 렌더링되는지 확인한다.',
    recipe: {
      storage: CREW_STORAGE,
      render: { url: '/ko/my/joined/3/schedule' },
    },
    viewports: ['desktop', 'mobile'],
    assertions: {
      visible: ['h1', 'table'],
      hidden: ['button:has-text("회차 추가")'],
    },
    screenshot: { fullPage: true },
  },
  {
    id: 'my-joined-schedule--navigator',
    prdScenarios: ['CORE-ST-015-V01', 'CORE-ST-015-S03'],
    label: '내 스터디 일정 — 네비게이터 (회차 관리 & 회차 추가)',
    pageId: 'my-joined-schedule',
    rationale:
      '네비게이터 권한으로 접속했을 때 스터디 정보 카드, 규칙 에디터, 회차 추가 버튼, 일정 수정 표가 올바르게 렌더링되는지 확인한다.',
    recipe: {
      // 네비게이터 예시 스터디(19)는 11/18 에 시작한다 — 지난 회차와 앞으로의 회차가 함께 보이는 날로 찍는다
      now: '2026-11-26T03:00:00Z',
      storage: CREW_STORAGE,
      render: { url: '/ko/my/joined/19/schedule' },
    },
    viewports: ['desktop', 'mobile'],
    assertions: {
      visible: ['h1', 'button:has-text("회차 추가")', 'table'],
    },
    screenshot: { fullPage: true },
  },
  {
    id: 'my-joined-schedule--captain',
    prdScenarios: ['CORE-ST-015-V01'],
    label: '내 스터디 일정 — 캡틴 (회차 관리 & 일정 수정)',
    pageId: 'my-joined-schedule',
    rationale: '캡틴 권한으로 접속했을 때 회차 추가 버튼 및 일정 편집 표가 렌더링되는지 확인한다.',
    recipe: {
      storage: CREW_STORAGE,
      render: { url: '/ko/my/joined/1/schedule' },
    },
    viewports: ['desktop', 'mobile'],
    assertions: {
      visible: ['h1', 'button:has-text("회차 추가")', 'table'],
    },
    screenshot: { fullPage: true },
  },

  // ─── 출석 탭 (Attendance) ─────────────────────────────────────────────────
  {
    id: 'my-joined-attendance--crew',
    prdScenarios: [
      'CORE-ST-010-V01',
      'CORE-ST-010-S01',
      'CORE-ST-010-S02',
      'CORE-ST-010-S05',
      'CORE-ST-017-V07',
      'CORE-ST-018-V10',
      'CORE-ST-018-S10',
    ],
    label: '내 스터디 출석 — 크루 (읽기 전용 출석 격자)',
    pageId: 'my-joined-attendance',
    rationale:
      '일반 크루 권한으로 출석 탭 접속 시 백오피스 출석부 버튼과 작업 바가 노출되지 않고 읽기 전용 표(닉네임 · 디스코드 닉네임 열)가 렌더링되는지 확인한다.',
    recipe: {
      storage: CREW_STORAGE,
      render: { url: '/ko/my/joined/3/schedule/attendance' },
    },
    viewports: ['desktop', 'mobile'],
    assertions: {
      visible: ['h2:has-text("출석")', 'button[aria-label="발표 표시 설명"]'],
      hidden: ['button:has-text("백오피스 출석부")', 'select[aria-label="바꿀 출석 상태"]'],
    },
    screenshot: { fullPage: true },
  },
  {
    id: 'my-joined-attendance--navigator',
    prdScenarios: ['CORE-ST-017-V01', 'CORE-ST-017-S01', 'CORE-ST-018-V01', 'CORE-ST-018-V02'],
    label: '내 스터디 출석 — 네비게이터 (출석 격자 & 일괄 변경)',
    pageId: 'my-joined-attendance',
    rationale:
      '네비게이터 권한으로 출석 탭에 접속했을 때 출석 격자와 표 맨 위 작업 바(「적용」 버튼 없는 일괄 변경)가 렌더링되고, 백오피스 출석부 버튼은 없는지 확인한다.',
    recipe: {
      // 네비게이터 예시 스터디(19)는 11/18 에 시작한다 — 지난 회차와 앞으로의 회차가 함께 보이는 날로 찍는다
      now: '2026-11-26T03:00:00Z',
      storage: CREW_STORAGE,
      render: { url: '/ko/my/joined/19/schedule/attendance' },
    },
    viewports: ['desktop', 'mobile'],
    assertions: {
      visible: ['[role="region"]', 'select[aria-label="바꿀 출석 상태"]'],
      hidden: ['button:has-text("백오피스 출석부")', 'button:has-text("출석 적용")'],
    },
    screenshot: { fullPage: true },
  },
  {
    id: 'my-joined-attendance--captain',
    prdScenarios: ['CORE-ST-017-V01', 'CORE-ST-017-S07'],
    label: '내 스터디 출석 — 캡틴 (출석 격자 & 백오피스 출석부)',
    pageId: 'my-joined-attendance',
    rationale:
      '캡틴 권한으로 출석 탭에 접속했을 때 정보 카드 바로가기 줄 맨 앞의 백오피스 출석부 버튼, 출석 격자, 표 맨 위 작업 바가 렌더링되는지 확인한다.',
    recipe: {
      storage: CREW_STORAGE,
      render: { url: '/ko/my/joined/1/schedule/attendance' },
    },
    viewports: ['desktop', 'mobile'],
    assertions: {
      visible: ['button:has-text("백오피스 출석부")', '[role="region"]', 'select[aria-label="바꿀 출석 상태"]'],
      hidden: ['button:has-text("출석 적용")'],
    },
    screenshot: { fullPage: true },
  },

  // ─── 클럽 기수 (얼리버드 9월 · WeeklyX 9월) ─────────────────────────────────
  // 오늘은 9/16(KST) — 진행 중인 기수의 「오늘」과 그 뒤 칸(캡틴은 휴가만 미리 넣는다)이 함께 보인다.
  // 신청 답 열 머리는 그 기수 신청 폼의 「출석부 표시」 질문 제목(목 폼의 「목표 시간」)
  {
    id: 'my-joined-club--crew',
    prdScenarios: [
      'CORE-ST-044-V01',
      'CORE-ST-044-S01',
      'CORE-ST-044-S02',
      'CORE-ST-044-S04',
      'CORE-ST-044-S05',
      'CORE-ST-044-S07',
    ],
    label: '스터디 일정(클럽) — 크루 (출석 판 보기만 · 내 줄 맨 위)',
    pageId: 'my-joined-schedule',
    rationale:
      '클럽 기수에 크루로 들어오면 탭이 「출석」 하나이고, 멤버 × 그 달 날짜 판을 보기만 하며 내 줄이 「나」와 함께 맨 위에 오는지, 정보 카드의 네비게이터 자리에 캡틴이 보이는지 확인한다.',
    recipe: {
      now: '2026-09-16T03:00:00Z',
      storage: CREW_STORAGE,
      render: { url: '/ko/my/joined/11/schedule' },
    },
    viewports: ['desktop', 'mobile'],
    assertions: {
      visible: ['h2:has-text("출석")', 'button[aria-label="이전 달"]'],
      hidden: ['select[aria-label="바꿀 기록"]', 'button:has-text("백오피스 출석부")'],
      // 신청 답 열 머리는 「출석부 표시」 질문 제목 — 휴대폰에서는 열을 숨겨 글자로만 본다
      text: { section: '캡틴', thead: '목표 시간' },
    },
    screenshot: { fullPage: true },
  },
  {
    id: 'my-joined-club--board-help',
    prdScenarios: ['CORE-ST-044-V02', 'CORE-ST-044-S05'],
    label: '스터디 일정(클럽) — 「?」 출석 판 설명',
    pageId: 'my-joined-schedule',
    rationale: '제목 옆 「?」를 누르면 입력 주체(캡틴)와 칸 글자의 뜻이 말풍선으로 열리는지 확인한다.',
    recipe: {
      now: '2026-09-16T03:00:00Z',
      storage: CREW_STORAGE,
      render: { url: '/ko/my/joined/11/schedule' },
      steps: [{ action: 'click', selector: 'button[aria-label="출석 판 설명"]' }],
    },
    viewports: ['desktop'],
    assertions: {
      text: { body: '출석은 캡틴이 디스코드 인증을 보고 입력합니다.' },
    },
    screenshot: { fullPage: true },
  },
  {
    id: 'my-joined-club--captain',
    prdScenarios: ['CORE-ST-044-S06', 'CORE-ST-043-S08'],
    label: '스터디 일정(클럽) — 캡틴 (같은 편집 판 · 공지 탭)',
    pageId: 'my-joined-schedule',
    rationale:
      '클럽 기수의 캡틴이면 탭이 「출석 · 공지」이고, 백오피스 출석부와 같은 편집 판(작업 바 · 고르기 · 저장)이 보이는지 확인한다.',
    recipe: {
      now: '2026-09-16T03:00:00Z',
      storage: CREW_STORAGE,
      render: { url: '/ko/my/joined/14/schedule' },
    },
    viewports: ['desktop', 'mobile'],
    assertions: {
      visible: ['[role="region"]', 'select[aria-label="바꿀 기록"]', 'button:has-text("백오피스 출석부")'],
    },
    screenshot: { fullPage: true },
  },

  // ─── 공지 탭 (Notice) ─────────────────────────────────────────────────────
  {
    id: 'my-joined-notice--captain',
    prdScenarios: ['CORE-ST-016-S01', 'CORE-ST-016-S02', 'CORE-ST-016-S04', 'CORE-ST-016-S07'],
    label: '내 스터디 공지 — 캡틴 (공지 쓰기 & 보낸 공지)',
    pageId: 'my-joined-notice',
    rationale:
      '캡틴이 공지 탭에 들어왔을 때 받는 사람 고르기 · 공지 쓰기 · 보낸 공지 기록이 일정 · 출석 탭과 같은 너비로 렌더링되는지 확인한다.',
    recipe: {
      storage: CREW_STORAGE,
      render: { url: '/ko/my/joined/1/schedule/notice' },
    },
    viewports: ['desktop'],
    assertions: {
      visible: ['h1'],
    },
    screenshot: { fullPage: true },
  },
];
