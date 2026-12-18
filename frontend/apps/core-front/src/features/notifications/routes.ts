import type { Locale } from '@studyclub/types';

import type { NotificationAction, NotificationType } from './schemas';

/**
 * 운영 콘솔 주소. 새 설정을 만들지 않고 기존 값을 쓴다 (spec 결정 「N24 백오피스 읽음」). 로컬 기본값은
 * `StudyManageShell` 과 같다.
 */
const BACKOFFICE_URL = (process.env.NEXT_PUBLIC_BACKOFFICE_URL || 'http://localhost:4701').replace(/\/$/, '');

/**
 * 서버가 내려준 `action` 으로 목적지 주소를 만든다 (spec 「클릭 동작」 경로 표). 화면이 `type` 이나 역할로 목적지를 다시
 * 정하지 않는다. 일반 이동은 `notification={id}` 를 붙여 목적지가 정상 로드된 뒤 읽음을 부를 수 있게 한다.
 * 필요한 ID 가 없으면 null — 그 줄은 누를 수 없게 그린다.
 *
 * `markRead: false` 는 원문 팝업 아래 상세 버튼처럼 이동해도 그 알림을 읽음으로 만들면 안 되는 곳에 쓴다 — 원문을
 * 못 본 채 상세로 가면 읽음 상태를 그대로 둔다 (POL-0013 §6).
 */
export function notificationHref(
  action: NotificationAction,
  notificationId: number,
  locale: Locale,
  { markRead = true, type }: { markRead?: boolean; type?: NotificationType } = {},
): string | null {
  const { studyId, meetingId, eventId, feedbackId } = action.target;
  const withId = (path: string) =>
    markRead ? `/${locale}${path}${path.includes('?') ? '&' : '?'}notification=${notificationId}` : `/${locale}${path}`;
  switch (action.destination) {
    case 'STUDY_SCHEDULE':
      return studyId === null ? null : withId(`/my/joined/${studyId}/schedule`);
    case 'STUDY_ATTENDANCE':
      return studyId === null ? null : withId(`/my/joined/${studyId}/schedule/attendance`);
    case 'STUDY_RETRO':
      return studyId === null || meetingId === null
        ? null
        : withId(`/my/joined/${studyId}/schedule/retro?meeting=${meetingId}`);
    case 'MY_STUDY_HISTORY':
      return withId('/my/joined?status=ended');
    case 'EVENT_DETAIL': {
      if (eventId === null) return null;
      const href = withId(`/events/${eventId}`);
      return markRead && type?.startsWith('EVENT_REGISTRATION_') ? `${href}&registration=1` : href;
    }
    case 'FEEDBACK_DETAIL':
      return feedbackId === null ? null : withId(`/my/feedbacks/${feedbackId}`);
    case 'MY_PAGE':
      return withId('/my');
    case 'ADMIN_STUDY_APPLICANTS':
      if (studyId === null) return null;
      // 운영 콘솔은 언어 접두가 없다. 읽음은 콘솔이 신청자 목록을 불러온 뒤 부른다
      return `${BACKOFFICE_URL}/studies/${studyId}?tab=crew&notification=${notificationId}`;
    case null:
      return null;
  }
}

/** 팝업으로 원문을 여는 알림인가. */
export function opensContent(action: NotificationAction) {
  return action.type === 'POPUP_NOTICE' || action.type === 'POPUP_EVENT_MAIL';
}
