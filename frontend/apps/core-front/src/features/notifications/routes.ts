import type { Locale } from '@studyclub/types';

import type { NotificationAction } from './schemas';

/** 운영 콘솔 주소. 새 설정을 만들지 않고 기존 값을 쓴다 (spec 결정 「N24 백오피스 읽음」). */
const BACKOFFICE_URL = (process.env.NEXT_PUBLIC_BACKOFFICE_URL ?? '').replace(/\/$/, '');

/**
 * 서버가 내려준 `action` 으로 목적지 주소를 만든다 (spec 「클릭 동작」 경로 표). 화면이 `type` 이나 역할로 목적지를 다시
 * 정하지 않는다. 일반 이동은 `notification={id}` 를 붙여 목적지가 정상 로드된 뒤 읽음을 부를 수 있게 한다.
 * 필요한 ID 가 없으면 null — 그 줄은 누를 수 없게 그린다.
 */
export function notificationHref(action: NotificationAction, notificationId: number, locale: Locale): string | null {
  const { studyId, meetingId, eventId, feedbackId } = action.target;
  const withId = (path: string) => `/${locale}${path}${path.includes('?') ? '&' : '?'}notification=${notificationId}`;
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
    case 'EVENT_DETAIL':
      return eventId === null ? null : withId(`/events/${eventId}`);
    case 'FEEDBACK_DETAIL':
      return feedbackId === null ? null : withId(`/my/feedbacks/${feedbackId}`);
    case 'MY_PAGE':
      return withId('/my');
    case 'ADMIN_STUDY_APPLICANTS':
      if (studyId === null || !BACKOFFICE_URL) return null;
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
