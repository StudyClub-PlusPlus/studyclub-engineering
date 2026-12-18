/**
 * 회원 웹 알림 목 (specs/web-notification/spec.md). 응답 모양은 실제 API 와 같다 — 화면은 MSW 를 끄고 실제 API 로
 * 바꿀 때 코드를 고치지 않는다. 기존 `notifications.ts` 는 운영 메일 이력 목이라 따로 둔다.
 *
 * 시나리오(프리셋)마다 알림함이 따로 있고, 읽음 · 모두 읽음은 그 알림함의 메모리 상태를 바꾼다. 새로고침하면 처음으로 돌아간다.
 */

export type MockNotificationScenario = 'crew' | 'captain' | 'revoked' | 'empty' | 'many';

type Category = 'STUDY' | 'EVENT' | 'FEEDBACK' | 'ACCOUNT' | 'MANAGEMENT';
type Subject = {
  kind: 'STUDY' | 'EVENT' | 'FEEDBACK' | 'SERVICE';
  studyId: number | null;
  studyKind: 'STUDY' | 'CLUB' | null;
  studyTitle: string | null;
  studyGroupId: number | null;
  groupName: string | null;
  eventId: number | null;
  eventTitle: string | null;
  feedbackId: number | null;
  feedbackTitle: string | null;
};
type Action = {
  type: 'POPUP_NOTICE' | 'POPUP_EVENT_MAIL' | 'NAVIGATE' | 'ADMIN_TAB';
  destination: string | null;
  target: { studyId: number | null; studyGroupId: number | null; meetingId: number | null; eventId: number | null; feedbackId: number | null };
};
export type MockNotification = {
  id: number;
  type: string;
  category: Category;
  createdAt: string;
  readAt: string | null;
  subject: Subject;
  payload: Record<string, unknown>;
  action: Action;
};

const EMPTY_SUBJECT: Subject = {
  kind: 'SERVICE', studyId: null, studyKind: null, studyTitle: null, studyGroupId: null, groupName: null,
  eventId: null, eventTitle: null, feedbackId: null, feedbackTitle: null,
};
const EMPTY_TARGET: Action['target'] = { studyId: null, studyGroupId: null, meetingId: null, eventId: null, feedbackId: null };

// 목적지가 MSW 의 다른 목(내 스터디 · 행사)에 있는 ID 를 쓴다 — 눌렀을 때 실제 화면이 열린다
const STUDY = { studyId: 1, groupId: 11, title: 'AI 논문 읽기', group: '목요일반' };
const STUDY_B = { studyId: 3, groupId: 31, title: '파이썬 판다스 머신러닝 코딩', group: '수요일반' };
const CLUB = { studyId: 13, title: 'WeeklyX' };
const EVENT = { eventId: 1001, title: '연말 네트워킹 밋업' };
const PAST_EVENT = { eventId: 1000, title: '가을 오프라인 모각코' };

const study = (s: { studyId: number; groupId?: number; title: string; group?: string }, kind: 'STUDY' | 'CLUB' = 'STUDY'): Subject => ({
  ...EMPTY_SUBJECT, kind: 'STUDY', studyId: s.studyId, studyKind: kind, studyTitle: s.title,
  studyGroupId: s.groupId ?? null, groupName: s.group ?? null,
});
const event = (e: { eventId: number; title: string }): Subject => ({ ...EMPTY_SUBJECT, kind: 'EVENT', eventId: e.eventId, eventTitle: e.title });
const meeting = (meetingId: number, meetingNumber: number) => ({ meetingId, meetingKind: meetingNumber === 0 ? 'KICKOFF' : 'REGULAR', meetingNumber });

function go(destination: string, subject: Subject, extra: Partial<Action['target']> = {}, type: Action['type'] = 'NAVIGATE'): Action {
  return {
    type, destination,
    target: { ...EMPTY_TARGET, studyId: subject.studyId, studyGroupId: subject.studyGroupId, eventId: subject.eventId, feedbackId: subject.feedbackId, ...extra },
  };
}

type Row = Omit<MockNotification, 'id' | 'createdAt' | 'readAt'> & { minutesAgo: number; read?: boolean };

/** 크루 한 명이 받을 법한 알림 — 1차 · 2차 유형을 하나 이상씩. 원문 팝업 세 가지(공지 · 행사 안내 · 취소 메일)를 포함한다. */
function crewRows(): Row[] {
  const s = study(STUDY);
  const common = study({ studyId: STUDY.studyId, title: STUDY.title });
  const s2 = study(STUDY_B);
  const club = study(CLUB, 'CLUB');
  const e = event(EVENT);
  const past = event(PAST_EVENT);
  const feedback: Subject = { ...EMPTY_SUBJECT, kind: 'FEEDBACK', feedbackId: 1, feedbackTitle: '연동했는데 구글 캘린더에서 일정이 안 보여요' };
  return [
    { type: 'STUDY_NOTICE', category: 'STUDY', subject: s, payload: { noticeId: 77 }, action: go('STUDY_SCHEDULE', s, {}, 'POPUP_NOTICE'), minutesAgo: 5 },
    { type: 'EVENT_ANNOUNCEMENT', category: 'EVENT', subject: e, payload: { eventMailId: 31 }, action: go('EVENT_DETAIL', e, {}, 'POPUP_EVENT_MAIL'), minutesAgo: 10 },
    { type: 'FEEDBACK_REPLIED', category: 'FEEDBACK', subject: feedback, payload: { feedbackType: 'BUG' }, action: go('FEEDBACK_DETAIL', feedback), minutesAgo: 15 },
    { type: 'EVENT_REGISTRATION_PENDING', category: 'EVENT', subject: e, payload: { registrationId: 88 }, action: go('EVENT_DETAIL', e), minutesAgo: 30 },
    { type: 'EVENT_REGISTRATION_CONFIRMED', category: 'EVENT', subject: e, payload: { registrationId: 88, channel: 'ONLINE' }, action: go('EVENT_DETAIL', e), minutesAgo: 60 },
    { type: 'MEETINGS_RESCHEDULED', category: 'STUDY', subject: s2, payload: { count: 1, meetings: [meeting(311, 3)] }, action: go('STUDY_SCHEDULE', s2), minutesAgo: 90 },
    { type: 'MEETINGS_ADDED', category: 'STUDY', subject: s, payload: { count: 2, meetings: [meeting(404, 4), meeting(405, 5)] }, action: go('STUDY_SCHEDULE', s), minutesAgo: 120 },
    { type: 'MEETINGS_CANCELLED', category: 'STUDY', subject: s2, payload: { count: 1, meetings: [meeting(302, 2)] }, action: go('STUDY_SCHEDULE', s2), minutesAgo: 150 },
    { type: 'PRESENTER_ASSIGNED', category: 'STUDY', subject: s, payload: { meeting: meeting(303, 3) }, action: go('STUDY_SCHEDULE', s), minutesAgo: 180 },
    { type: 'ATTENDANCE_CHANGED', category: 'STUDY', subject: s, payload: { meeting: meeting(303, 3), status: 'PRESENT', previousStatus: 'ABSENT' }, action: go('STUDY_ATTENDANCE', s), minutesAgo: 210 },
    { type: 'RETRO_OPENED', category: 'STUDY', subject: s, payload: { meeting: meeting(303, 3), deadline: new Date(Date.now() + 6 * 86400000).toISOString() }, action: go('STUDY_RETRO', s, { meetingId: 303 }), minutesAgo: 240 },
    { type: 'EVENT_DETAILS_CHANGED', category: 'EVENT', subject: e, payload: { changedFields: ['TIME', 'ONLINE_URL'] }, action: go('EVENT_DETAIL', e), minutesAgo: 300, read: true },
    { type: 'EVENT_CANCELLED', category: 'EVENT', subject: past, payload: {}, action: go('EVENT_DETAIL', past, {}, 'POPUP_EVENT_MAIL'), minutesAgo: 360, read: true },
    { type: 'STUDY_JOINED', category: 'STUDY', subject: s2, payload: { applicationId: 501 }, action: go('STUDY_SCHEDULE', s2), minutesAgo: 24 * 60, read: true },
    { type: 'STUDY_GROUP_CHANGED', category: 'STUDY', subject: s2, payload: { previousGroupName: '기본반' }, action: go('STUDY_SCHEDULE', s2), minutesAgo: 26 * 60, read: true },
    { type: 'NAVIGATOR_ASSIGNED', category: 'STUDY', subject: s, payload: {}, action: go('STUDY_SCHEDULE', s), minutesAgo: 30 * 60, read: true },
    { type: 'PRESENTER_UNASSIGNED', category: 'STUDY', subject: s, payload: { meeting: meeting(302, 2) }, action: go('STUDY_SCHEDULE', s), minutesAgo: 34 * 60, read: true },
    { type: 'ATTENDANCE_CHANGED', category: 'STUDY', subject: s, payload: { meeting: meeting(300, 0), status: 'PRESENT', previousStatus: 'ABSENT' }, action: go('STUDY_ATTENDANCE', s), minutesAgo: 38 * 60, read: true },
    { type: 'MEETINGS_RESCHEDULED', category: 'STUDY', subject: common, payload: { count: 1, meetings: [meeting(300, 0)] }, action: go('STUDY_SCHEDULE', common), minutesAgo: 39 * 60, read: true },
    { type: 'MEETINGS_ADDED', category: 'STUDY', subject: common, payload: { count: 1, meetings: [meeting(300, 0)] }, action: go('STUDY_SCHEDULE', common), minutesAgo: 40 * 60, read: true },
    { type: 'EVENT_REGISTRATION_DECLINED', category: 'EVENT', subject: past, payload: { registrationId: 70, cause: 'ADMIN' }, action: go('EVENT_DETAIL', past), minutesAgo: 48 * 60, read: true },
    { type: 'EVENT_REGISTRATION_CANCELLED', category: 'EVENT', subject: past, payload: { registrationId: 71, cause: 'SELF' }, action: go('EVENT_DETAIL', past), minutesAgo: 52 * 60, read: true },
    { type: 'STUDY_COMPLETED', category: 'STUDY', subject: club, payload: { participantId: 812, cohortMonth: '2026-08' }, action: go('MY_STUDY_HISTORY', club), minutesAgo: 60 * 60, read: true },
    { type: 'WELCOME', category: 'ACCOUNT', subject: EMPTY_SUBJECT, payload: {}, action: go('MY_PAGE', EMPTY_SUBJECT), minutesAgo: 80 * 24 * 60, read: true },
  ];
}

function captainRows(): Row[] {
  const s = study({ studyId: 9, title: 'DDIA 2판 읽기' });
  return [
    { type: 'STUDY_APPLICATION_RECEIVED', category: 'MANAGEMENT', subject: s, payload: { applicationId: 502 }, action: go('ADMIN_STUDY_APPLICANTS', s, {}, 'ADMIN_TAB'), minutesAgo: 3 },
    ...crewRows(),
  ];
}

/** 이어보기 · 99+ 배지 확인용 — 같은 유형을 여러 번. */
function manyRows(): Row[] {
  const s = study(STUDY);
  return Array.from({ length: 120 }, (_, i) => ({
    type: 'MEETINGS_RESCHEDULED', category: 'STUDY' as const, subject: s,
    payload: { count: 1, meetings: [meeting(1000 + i, (i % 12) + 1)] },
    action: go('STUDY_SCHEDULE', s), minutesAgo: 5 + i * 30,
  }));
}

// 캡틴 해제: 캡틴일 때 받은 운영 알림(N24)이 저장돼 있지만 지금 권한으로는 보이지 않는다 — 목록 · 개수 · 모두 읽음에서 빠지고
// 운영 필터를 보내면 403 이다 (spec 「역할 범위」)
const ROWS: Record<MockNotificationScenario, () => Row[]> = {
  crew: crewRows,
  captain: captainRows,
  revoked: captainRows,
  empty: () => [],
  many: manyRows,
};

const states = new Map<MockNotificationScenario, MockNotification[]>();

function stateOf(scenario: MockNotificationScenario): MockNotification[] {
  let rows = states.get(scenario);
  if (!rows) {
    const now = Date.now();
    rows = ROWS[scenario]().map(({ minutesAgo, read, ...row }, index) => {
      const createdAt = new Date(now - minutesAgo * 60000).toISOString();
      return { ...row, id: 9000 + index, createdAt, readAt: read ? createdAt : null };
    });
    states.set(scenario, rows);
  }
  return rows;
}

export function resetMockMeNotifications() {
  states.clear();
}

const categoriesOf = (scenario: MockNotificationScenario): Category[] =>
  scenario === 'captain' ? ['STUDY', 'EVENT', 'FEEDBACK', 'ACCOUNT', 'MANAGEMENT'] : ['STUDY', 'EVENT', 'FEEDBACK', 'ACCOUNT'];

const visible = (scenario: MockNotificationScenario) =>
  stateOf(scenario).filter((row) => categoriesOf(scenario).includes(row.category));

const unreadOf = (scenario: MockNotificationScenario) => visible(scenario).filter((row) => !row.readAt).length;

export function mockUnreadCount(scenario: MockNotificationScenario) {
  const unreadCount = unreadOf(scenario);
  return { unreadCount, canMarkAllRead: unreadCount > 0, availableCategories: categoriesOf(scenario) };
}

/** 커서는 「몇 번째부터」만 담는다. 실제 서버의 커서처럼 불투명 문자열로 다룬다. */
const encodeCursor = (offset: number) => btoa(`offset:${offset}`);
function decodeCursor(cursor: string | null): number | null {
  if (!cursor) return 0;
  try {
    const match = /^offset:(\d+)$/.exec(atob(cursor));
    return match ? Number(match[1]) : null;
  } catch {
    return null;
  }
}

export function mockNotificationPage(scenario: MockNotificationScenario, url: URL) {
  const unreadOnly = url.searchParams.get('unreadOnly') === 'true';
  const category = url.searchParams.get('category');
  const limit = Number(url.searchParams.get('limit') ?? 20);
  const offset = decodeCursor(url.searchParams.get('cursor'));
  if (offset === null || !Number.isInteger(limit) || limit < 1 || limit > 20) {
    return { error: { status: 400, errorCode: 'INVALID_INPUT', errorMessage: 'cursor · limit 형식이 맞지 않습니다.' } };
  }
  if (category && !categoriesOf(scenario).includes(category as Category)) {
    return category === 'MANAGEMENT'
      ? { error: { status: 403, errorCode: 'NOTIFICATION_CATEGORY_NOT_ALLOWED', errorMessage: '운영 알림을 볼 수 없습니다.' } }
      : { error: { status: 400, errorCode: 'INVALID_INPUT', errorMessage: 'category 값이 맞지 않습니다.' } };
  }
  const rows = visible(scenario)
    .filter((row) => (!unreadOnly || !row.readAt) && (!category || row.category === category))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id);
  const items = rows.slice(offset, offset + limit);
  const hasNext = offset + limit < rows.length;
  return {
    body: {
      items,
      totalCount: rows.length,
      unreadCount: unreadOf(scenario),
      hasNext,
      nextCursor: hasNext ? encodeCursor(offset + limit) : null,
      availableCategories: categoriesOf(scenario),
      canMarkAllRead: unreadOf(scenario) > 0,
    },
  };
}

export function mockMarkRead(scenario: MockNotificationScenario, id: number) {
  const row = visible(scenario).find((item) => item.id === id);
  if (!row) return null;
  row.readAt ??= new Date().toISOString();
  return { notificationId: id, readAt: row.readAt, unreadCount: unreadOf(scenario) };
}

export function mockMarkAllRead(scenario: MockNotificationScenario) {
  const asOf = new Date().toISOString();
  let updatedCount = 0;
  for (const row of visible(scenario)) {
    if (!row.readAt) {
      row.readAt = asOf;
      updatedCount += 1;
    }
  }
  return { asOf, updatedCount, unreadCount: unreadOf(scenario) };
}

const NOTICE_BODY = `목요일반 여러분, 이번 주에는 Attention Is All You Need를 함께 읽어요.

전체 수식을 이해하지 않아도 괜찮습니다. 초록과 모델 구조를 먼저 읽고, self-attention이 어떤 문제를 해결하는지 생각해 와 주세요.

읽을 논문
https://arxiv.org/abs/1706.03762`;

const EVENT_MAIL_BODY = `<!doctype html><html><body style="font-family:sans-serif;line-height:1.6;color:#1f2328">
<h2 style="margin:0 0 12px">연말 네트워킹 밋업 안내</h2>
<p>신청해 주셔서 감사합니다. 행사 당일 아래 안내를 확인해 주세요.</p>
<p><a href="https://studyclub.life/events">행사 페이지 바로가기</a></p>
</body></html>`;

export function mockNotificationContent(scenario: MockNotificationScenario, id: number) {
  const row = visible(scenario).find((item) => item.id === id);
  if (!row) return { status: 404, body: { errorCode: 'NOTIFICATION_NOT_FOUND', errorMessage: '알림을 찾을 수 없습니다.' } };
  if (row.action.type !== 'POPUP_NOTICE' && row.action.type !== 'POPUP_EVENT_MAIL') {
    return { status: 400, body: { errorCode: 'INVALID_INPUT', errorMessage: '원문이 없는 알림입니다.' } };
  }
  const notice = row.type === 'STUDY_NOTICE';
  return {
    status: 200,
    body: {
      notificationId: row.id,
      contentType: notice ? 'STUDY_NOTICE' : 'EVENT_MAIL',
      sourceId: notice ? 77 : 31,
      title: notice ? '이번 주 논문과 질문 준비 안내' : row.type === 'EVENT_CANCELLED' ? '행사 취소 안내' : '연말 네트워킹 밋업 안내',
      body: notice ? NOTICE_BODY : EVENT_MAIL_BODY,
      contentFormat: notice ? 'TEXT' : 'HTML',
      senderName: notice ? '목요일반 네비게이터' : 'STUDYCLUB_TEAM',
      senderWithdrawn: false,
      sentAt: row.createdAt,
      subject: row.subject,
      detailAction: { ...row.action, type: 'NAVIGATE' },
    },
  };
}
