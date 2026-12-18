import { createEventPreviewState } from './event-preview';
import { studies } from './studies';
import { previewStudyGroupName } from './study-groups';

/** 웹 알림함 검토용 데이터. 실제 메일·디스코드 발송과 독립적이다. */
export type NotificationKind = 'notice' | 'participation' | 'schedule' | 'event' | 'feedback' | 'account' | 'management';
export const NOTIFICATION_KINDS: NotificationKind[] = ['notice', 'participation', 'schedule', 'event', 'feedback', 'account', 'management'];
export const NOTIFICATION_KIND_LABELS: Record<NotificationKind, { ko: string; en: string }> = {
  notice: { ko: '스터디 공지', en: 'Study notices' },
  participation: { ko: '스터디·클럽 활동', en: 'Study & club activity' },
  schedule: { ko: '스터디 일정', en: 'Study schedule' },
  event: { ko: '행사', en: 'Events' },
  feedback: { ko: '문의 답변', en: 'Support replies' },
  account: { ko: '계정', en: 'Account' },
  management: { ko: '운영', en: 'Management' },
};
type Copy = { ko: string; en: string };
export type PreviewNotification = {
  id: string;
  kind: NotificationKind;
  context: Copy;
  message: Copy;
  createdAt: string;
  readAt: string | null;
  target: string;
  notice?: { title: Copy; body: Copy; author: string };
  eventCancellation?: boolean;
  /** 운영진이 보낸 특정 행사 안내 메일. 행사 상세의 최신 소개와 구분한다. */
  eventMailId?: string;
  eventMail?: { id: string; subject: string; body: string; format: 'HTML' | 'TEXT'; sentAt: string };
};

type Example = Omit<PreviewNotification, 'id' | 'createdAt' | 'readAt'>;

const FEEDBACK_EXAMPLES: { id: string; type: 'question' | 'bug' | 'idea'; title: Copy; body: string; reply: string }[] = [
  {
    id: 'notification-feedback-example', type: 'question',
    title: { ko: '클럽이랑 스터디는 뭐가 다른가요', en: 'What is the difference between a club and a study?' },
    body: '모집 중인 목록에 클럽과 스터디가 섞여 있는데 차이를 알고 싶어요.',
    reply: '스터디는 기수마다 정해진 기간에 함께 진도를 나가는 모임이고, 클럽은 기간 없이 매달 이어지는 모임이에요.\n클럽은 매달 추가 모집을 해서 합류할 수 있어요.',
  },
  {
    id: 'notification-feedback-calendar', type: 'bug',
    title: { ko: '연동했는데 구글 캘린더에서 일정이 안 보여요', en: 'My study schedule is missing from Google Calendar' },
    body: '내 스터디룸에서 구글 캘린더 연동을 완료했는데 캘린더 화면에 스터디 일정이 보이지 않습니다. 어디를 확인하면 될까요?',
    reply: '구글 캘린더 왼쪽 목록에서 「StudyClub」 캘린더가 표시되도록 선택되어 있는지 확인해 주세요.\n\n연동할 때 선택한 구글 계정으로 보고 있는지도 확인해 주세요. 그래도 일정이 없다면 스터디 이름과 누락된 회차를 알려 주시면 함께 확인하겠습니다.',
  },
  {
    id: 'notification-feedback-event-link', type: 'question',
    title: { ko: '온라인 행사 참여 링크는 어디서 볼 수 있나요', en: 'Where can I find the online event link?' },
    body: '온라인으로 행사를 신청했어요. 행사 당일에 들어갈 링크는 어디에서 확인하나요?',
    reply: '행사 상세 페이지의 「내 신청 내역」에서 참여 안내를 확인할 수 있어요.\n\n참가가 확정된 온라인 신청자에게 참여 링크가 표시됩니다. 아직 확인 대기 중이거나 링크가 공개되기 전이라면 이후 행사 안내를 확인해 주세요.',
  },
  {
    id: 'notification-feedback-filter', type: 'idea',
    title: { ko: '알림을 종류별로 골라 보고 싶어요', en: 'I would like to filter notifications by type' },
    body: '스터디 공지와 행사 알림이 섞여 있어서 원하는 소식을 다시 찾기 어려워요. 종류별로 볼 수 있으면 좋겠습니다.',
    reply: '의견 감사합니다! 내 알림함의 「알림 종류」에서 스터디·행사·문의·계정·스터디 운영을 선택할 수 있어요.\n\n「안 읽음」도 함께 선택하면 해당 종류에서 아직 확인하지 않은 알림만 볼 수 있습니다.',
  },
  {
    id: 'notification-feedback-discord', type: 'bug',
    title: { ko: '디스코드 연동 후에도 연결 안내가 다시 떠요', en: 'Discord connection instructions keep reappearing' },
    body: '디스코드 연동을 마쳤는데 스터디 신청을 누르면 연결 안내가 다시 나옵니다. 연결한 계정이 잘못된 건지 궁금해요.',
    reply: '연결한 디스코드 계정이 스터디클럽 서버에 가입한 계정과 같은지 확인해 주세요.\n\n연동을 마친 뒤 화면을 새로고침해도 안내가 반복되면, 발생한 시각과 표시되는 안내 문구를 알려 주세요. 연결 상태를 확인하겠습니다.',
  },
];

// 내 스터디룸의 완주 카드와 같은 기수다. 데모 회원이 캡틴인 클럽에는 본인 출석 행이 없다.
export const NOTIFICATION_CLUB_COHORT_ID = 'weeklyx-g2';

function clubCompletion(): Example {
  const club = studies.find((s) => s.id === NOTIFICATION_CLUB_COHORT_ID);
  if (!club?.date || club.status !== 'closed' || club.program?.kind !== 'club') {
    throw new Error('A completed club cohort is required for the notification preview');
  }
  const [year, month] = club.date.split('-').map(Number);
  const label = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'long', timeZone: 'UTC' })
    .format(Date.UTC(year, month - 1, 1));
  return {
    kind: 'participation', context: club.title, target: '/my/joined?status=ended',
    message: {
      ko: `${year}년 ${month}월 기수를 완주했어요. 내 스터디룸에서 참여 기록을 확인해 주세요.`,
      en: `You completed the ${label} cohort. View your history in My study room.`,
    },
  };
}

/** Use the same studies and events as their destination pages, including numeric study IDs. */
export function createNotificationExamples(now = Date.now()): PreviewNotification[] {
  function studyTarget(id: string, shared = false) {
    const study = studies.find((item) => item.id === id);
    if (!study) throw new Error(`Unknown notification study: ${id}`);
    const group = shared ? undefined : previewStudyGroupName(id);
    return {
      context: group ? { ko: `${study.title.ko} · ${group.ko}`, en: `${study.title.en} · ${group.en}` } : study.title,
      target: `/my/joined/${study.study_id}/schedule`,
      author: group ? `${group.ko} 네비게이터` : '네비게이터',
    };
  }
  function notice(studyId: string, title: Copy, body: Copy): Example {
    const { author, ...destination } = studyTarget(studyId);
    return {
      ...destination, kind: 'notice',
      message: { ko: '새로운 공지가 도착했어요.', en: 'You have a new study notice.' },
      notice: { title, body, author },
    };
  }
  function schedule(studyId: string, message: Copy): Example {
    const { context, target } = studyTarget(studyId);
    return { kind: 'schedule', context, target, message };
  }
  const events = createEventPreviewState(new Date(now)).events;
  function event(id: string, message: Copy): Example {
    const item = events.find((row) => row.id === id);
    if (!item) throw new Error(`Unknown notification event: ${id}`);
    return { kind: 'event', context: { ko: item.title, en: item.title }, message, target: `/events/${id}` };
  }
  function eventAnnouncement(id: string, index: number): Example {
    return {
      ...event(id, { ko: '행사 안내가 도착했어요.', en: 'You have a new event announcement.' }),
      eventMailId: `example-mail-${id}-batch-all-${index}`,
    };
  }
  function feedback(id: string): Example {
    const item = FEEDBACK_EXAMPLES.find((row) => row.id === id);
    if (!item) throw new Error(`Unknown notification feedback: ${id}`);
    const label = { question: '문의', bug: '오류 신고', idea: '개선 의견' }[item.type];
    return {
      kind: 'feedback', context: item.title,
      message: { ko: `${label}에 답변이 도착했어요.`, en: 'You have a reply to your support request.' },
      target: `/my/feedbacks/${item.id}`,
    };
  }
  function activity(studyId: string, message: Copy, target?: string): Example {
    const destination = studyTarget(studyId);
    return { kind: 'participation', context: destination.context, message, target: target ?? destination.target };
  }
  const studyPath = (id: string, suffix = '') => `${studyTarget(id).target}${suffix}`;
  // 서로 다른 서비스 상황을 앞쪽에 배치한다. 승인·거절은 행사에만 있고 스터디는 신청 즉시 참여한다.
  const scenarios: { key: string; example: Example }[] = [
    { key: 'event-pending', example: event('preview-event-notification-pending', { ko: '행사 신청이 접수되었어요. 운영진 확인을 기다려 주세요.', en: 'Your event application is awaiting review.' }) },
    { key: 'event-confirmed-online', example: event('preview-event-notification-confirmed-online', { ko: '온라인 참가가 확정되었어요. 참여 링크를 확인해 주세요.', en: 'Your online attendance is confirmed. View the joining link.' }) },
    { key: 'event-confirmed-offline', example: event('preview-event-notification-confirmed-offline', { ko: '오프라인 참가가 확정되었어요. 장소와 일정을 확인해 주세요.', en: 'Your in-person attendance is confirmed. Check the venue and schedule.' }) },
    { key: 'event-declined', example: event('preview-event-notification-declined', { ko: '이번 행사에 참여하기 어렵게 되었어요. 신청 결과를 확인해 주세요.', en: 'Your event application was declined. View the result.' }) },
    { key: 'event-registration-cancelled', example: event('preview-event-notification-registration-cancelled', { ko: '행사 신청이 취소되었어요. 내 신청 내역을 확인해 주세요.', en: 'Your event registration was cancelled.' }) },
    { key: 'study-joined', example: activity('pytorch-ai-coding', { ko: '스터디 신청이 완료되었어요. 참여 안내와 일정을 확인해 주세요.', en: 'You have joined the study. View the participation details.' }) },
    { key: 'study-group-assigned', example: activity('python-pandas-ml-coding', { ko: '참여 분반이 목요일반으로 배정되었어요.', en: 'You were assigned to the Thursday group.' }) },
    { key: 'study-group-changed', example: activity('ddia-2nd', { ko: '참여 분반이 수요일반으로 변경되었어요. 일정을 확인해 주세요.', en: 'Your group changed to Wednesday. Check the schedule.' }) },
    { key: 'session-added', example: schedule('claude-code-source-study', { ko: '새 회차 2개가 등록되었어요. 4·5회차 일정을 확인해 주세요.', en: 'Two new sessions were added. Check the schedule for sessions 4 and 5.' }) },
    { key: 'session-cancelled', example: schedule('python-pandas-ml-coding', { ko: '2회차가 취소되었어요. 남은 일정을 확인해 주세요.', en: 'Session 2 was cancelled. Check the remaining schedule.' }) },
    // 발표자 목록의 변경 전·후 차이에 해당하는 본인에게만 보내는 두 가지 예시.
    { key: 'presenter-assigned', example: schedule('ddia-2nd', { ko: '3회차 발표자로 지정되었어요. 발표 일정을 확인해 주세요.', en: 'You were assigned as the presenter for session 3. Check your presentation schedule.' }) },
    { key: 'presenter-removed', example: schedule('ddia-2nd', { ko: '2회차 발표자 지정이 해제되었어요.', en: 'Your presenter assignment for session 2 was removed.' }) },
    { key: 'event-time-changed', example: event('preview-event-notification-confirmed-online', { ko: '행사 일정이 변경되었어요. 변경된 일시를 확인해 주세요.', en: 'The event schedule changed. Check the updated time.' }) },
    { key: 'event-venue-changed', example: event('preview-event-notification-confirmed-offline', { ko: '행사 장소 안내가 변경되었어요. 방문 전 위치를 확인해 주세요.', en: 'The venue information changed. Check it before travelling.' }) },
    { key: 'event-link-updated', example: event('preview-event-notification-confirmed-online', { ko: '온라인 참여 링크가 업데이트되었어요. 참여 링크를 확인해 주세요.', en: 'The online joining link was updated. Check the joining link.' }) },
    { key: 'study-completed', example: activity('leetcode150-2026', { ko: '스터디를 완주했어요! 내 스터디룸에서 참여 기록을 확인해 주세요.', en: 'You completed the study! View your participation history.' }, '/my/joined?status=ended') },
    { key: 'navigator-assigned', example: activity('ddia-2nd', { ko: '수요일반 네비게이터로 지정되었어요. 일정과 출석을 관리할 수 있어요.', en: 'You were assigned as the Wednesday group navigator.' }) },
    { key: 'attendance-updated', example: activity('claude-code-source-study', { ko: '3회차 출결 기록이 출석으로 변경되었어요.', en: 'Your attendance record for session 3 was changed to present.' }, studyPath('claude-code-source-study', '/attendance')) },
    { key: 'attendance-late', example: activity('claude-code-source-study', { ko: '4회차 출결 기록이 지각으로 변경되었어요.', en: 'Your attendance record for session 4 was changed to late.' }, studyPath('claude-code-source-study', '/attendance')) },
    { key: 'attendance-absent', example: activity('claude-code-source-study', { ko: '2회차 출결 기록이 결석으로 변경되었어요.', en: 'Your attendance record for session 2 was changed to absent.' }, studyPath('claude-code-source-study', '/attendance')) },
    { key: 'attendance-excused', example: activity('claude-code-source-study', { ko: '1회차 출결 기록이 휴가로 변경되었어요.', en: 'Your attendance record for session 1 was changed to excused.' }, studyPath('claude-code-source-study', '/attendance')) },
    { key: 'retro-open', example: activity('claude-code-source-study', { ko: '3회차 회고를 작성할 수 있어요. 모임에서 느낀 점을 남겨 주세요.', en: 'You can write a retrospective for session 3. Share your thoughts on the meeting.' }, studyPath('claude-code-source-study', '/retro?meeting=claude-code-source-study-s3')) },
    { key: 'welcome', example: { kind: 'account', context: { ko: '스터디클럽', en: 'StudyClub' }, message: { ko: '스터디클럽에 오신 것을 환영해요! 내 정보와 연결 상태를 확인해 보세요.', en: 'Welcome to StudyClub! Review your profile and connections.' }, target: '/my' } },
    { key: 'captain-new-application', example: { kind: 'management', context: studyTarget('ai-paper-study').context, message: { ko: '담당 스터디에 새 신청이 도착했어요. 신청자를 확인해 주세요.', en: 'A new application arrived for your study. View the applicants.' }, target: `/console/studies/${studies.find((s) => s.id === 'ai-paper-study')!.study_id}?tab=crew` } },
    { key: 'event-unavailable', example: { kind: 'event', context: { ko: '지난 커뮤니티 모임', en: 'Previous community gathering' }, message: { ko: '행사 안내가 도착했어요.', en: 'Event information is available.' }, target: '/events/preview-event-removed' } },
    { key: 'study-unavailable', example: { kind: 'participation', context: { ko: '지난 스터디', en: 'Previous study' }, message: { ko: '스터디 참여 정보가 변경되었어요.', en: 'Your study participation information changed.' }, target: '/my/joined/999999/schedule' } },
    { key: 'initial-schedule', example: schedule('ai-paper-study', { ko: '새 회차 8개가 등록되었어요. 1~8회차 일정을 확인해 주세요.', en: 'Eight new sessions were added. Check the schedule for sessions 1–8.' }) },
    { key: 'attendance-corrected', example: activity('claude-code-source-study', { ko: '5회차 출결 기록이 출석으로 변경되었어요.', en: 'Your attendance record for session 5 was changed to present.' }, studyPath('claude-code-source-study', '/attendance')) },
    { key: 'event-details-changed', example: event('preview-event-notification-confirmed-online', { ko: '행사 일시·온라인 참여 링크가 변경되었어요. 변경된 안내를 확인해 주세요.', en: 'The event time and online joining link changed. Check the updated details.' }) },
    { key: 'event-cancelled-no-mail', example: { ...event('preview-event-notification-cancelled-no-mail', { ko: '행사가 취소되었어요. 취소 안내를 확인해 주세요.', en: 'The event was cancelled. Check the cancellation details.' }), eventCancellation: true } },
  ];
  // 별도 예시의 순서를 고정해 이전에 저장한 35개 알림의 시각과 읽음 여부를 유지한다.
  const kickoffStudy = 'python-pandas-ml-coding';
  function commonKickoff(message: Copy): Example {
    const { context, target } = studyTarget(kickoffStudy, true);
    return { kind: 'schedule', context, target, message };
  }
  const recent: { key: string; example: Example }[] = [
    { key: 'club-completed', example: clubCompletion() },
    { key: 'kickoff-attendance', example: activity(kickoffStudy, {
      ko: '킥오프 출결 기록이 출석으로 변경되었어요.',
      en: 'Your kickoff attendance was changed to present.',
    }, studyPath(kickoffStudy, '/attendance')) },
    { key: 'kickoff-rescheduled', example: commonKickoff({
      ko: '킥오프 일정이 변경되었어요. 변경된 일시를 확인해 주세요.',
      en: 'The kickoff schedule changed. Check the new date and time.',
    }) },
    // 공개 후 미래 킥오프를 처음 추가한 예외다. 모집 전 초안에 저장한 일정은 소급 발송하지 않는다.
    { key: 'kickoff-added', example: commonKickoff({
      ko: '킥오프 일정이 새로 등록되었어요. 일정표를 확인해 주세요.',
      en: 'The kickoff was scheduled. Check the schedule.',
    }) },
  ];
  const examples: { index: number; example: Example }[] = [
    { index: 0, example: notice('ai-paper-study',
      { ko: '이번 주 논문과 질문 준비 안내', en: 'This week’s paper and discussion questions' },
      { ko: '목요일반 여러분, 이번 주에는 Attention Is All You Need를 함께 읽어요.\n\n전체 수식을 이해하지 않아도 괜찮습니다. 초록과 모델 구조를 먼저 읽고, self-attention이 어떤 문제를 해결하는지 생각해 와 주세요.\n\n각자 궁금한 점을 한 가지씩 준비해 주세요. 발표 후에는 구현 경험과 연결해 이야기할 예정입니다.\n\n읽을 논문\nhttps://arxiv.org/abs/1706.03762', en: 'This week we are reading Attention Is All You Need.\n\nStart with the abstract and model architecture. Bring one question about self-attention; understanding every equation is not required.\n\nPaper\nhttps://arxiv.org/abs/1706.03762' }) },
    { index: 1, example: eventAnnouncement('preview-event-notification-confirmed-online', 0) },
    { index: 2, example: feedback('notification-feedback-calendar') },
    { index: 4, example: schedule('python-pandas-ml-coding',
      { ko: '3회차 일정이 변경되었어요. 변경된 일시를 확인해 주세요.', en: 'The schedule for session 3 has changed. Check the updated date and time.' }) },
    { index: 17, example: { ...event('preview-event-cancelled',
      { ko: '행사가 취소되었어요. 취소 안내를 확인해 주세요.', en: 'The event was cancelled. Check the cancellation details.' }), eventCancellation: true } },
  ];
  const hoursAgo = [5 / 60, 15 / 60, 25 / 60, 1, 2, 4, 7, 10, 18, 25, 30, 40, 48, 52, 60, 65, 72, 80, 90, 100, 110, 115, 120, 125, 130, 135, 140, 145, 150, 160];
  const variedExamples = examples.map(({ example, index: i }) => {
    const createdAt = new Date(now - (i < 3 ? (i + 1) * 5 * 60000 : (hoursAgo[i] + 24) * 3600000)).toISOString();
    return { ...example, id: `notification-example-${i + 1}`, createdAt, readAt: i < 8 ? null : createdAt };
  });
  return [...scenarios.map(({ key, example }, i) => {
    const createdAt = new Date(now - (i + 1) * 30 * 60000).toISOString();
    return { ...example, id: `notification-scenario-${key}`, createdAt, readAt: i < 11 || key.endsWith('-unavailable') ? null : createdAt };
  }), ...recent.map(({ key, example }, i) => ({
    ...example, id: `notification-scenario-${key}`,
    createdAt: new Date(now - (6 + i) * 60000).toISOString(), readAt: null,
  })), ...variedExamples].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Each supported demo persona owns a separate copy of these support conversations. */
export function createNotificationFeedbackExample(id: string, author: string, repliedAt: string) {
  const example = FEEDBACK_EXAMPLES.find((item) => item.id === id);
  if (!example) return undefined;
  return {
    id: example.id, type: example.type,
    title: example.title.ko, body: example.body,
    author, createdAt: new Date(Date.parse(repliedAt) - 86400000).toISOString(),
    userAgent: 'Playground preview', viewport: '—',
    status: 'done' as const, memo: '',
    reply: { body: example.reply, at: repliedAt },
  };
}
