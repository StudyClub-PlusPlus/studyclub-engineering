import type { EventRegistration, PreviewEvent } from '@studyclub/types';

/** 웹 알림의 신청 결과와 도착 화면이 같은 상태를 쓰는 별도 예시 행사. */
export function createNotificationEventExamples(base: PreviewEvent, member: Pick<EventRegistration, 'memberId' | 'name' | 'email'>, now: Date) {
  const definitions: { key: string; title: string; status: EventRegistration['status']; channel: EventRegistration['channel']; link?: boolean; auto?: boolean; live?: boolean; cancelled?: boolean }[] = [
    { key: 'pending', title: 'AI 커리어 Q&A', status: 'PENDING', channel: 'ONLINE' },
    { key: 'confirmed-online', title: 'PyTorch 실습 워크숍', status: 'CONFIRMED', channel: 'ONLINE', link: true },
    { key: 'confirmed-offline', title: '개발자 네트워킹 모임', status: 'CONFIRMED', channel: 'OFFLINE', auto: true },
    { key: 'link-pending', title: '데이터 엔지니어링 토크', status: 'CONFIRMED', channel: 'ONLINE' },
    { key: 'declined', title: '소규모 커리어 멘토링', status: 'DECLINED', channel: 'ONLINE' },
    { key: 'registration-cancelled', title: '주말 코드 리뷰 모임', status: 'CANCELLED', channel: 'ONLINE' },
    { key: 'live', title: '강화학습 실시간 질문 모임', status: 'CONFIRMED', channel: 'ONLINE', link: true, live: true },
    { key: 'cancelled-no-mail', title: '주말 공원 산책', status: 'CANCELLED', channel: 'OFFLINE', cancelled: true },
  ];
  const events = definitions.map((item, index): PreviewEvent => ({
    ...structuredClone(base),
    id: `preview-event-notification-${item.key}`,
    title: item.title,
    summary: '스터디클럽 크루들과 경험과 질문을 나누는 모임입니다.',
    description: `${item.title}에서 관심 있는 주제를 함께 이야기합니다.\n\n참여 방식과 신청 결과는 아래 내 신청 내역에서 확인해 주세요.`,
    startsAt: new Date(now.getTime() + (item.live ? -1800000 : (7 + index) * 86400000)).toISOString(),
    endsAt: new Date(now.getTime() + (item.live ? 5400000 : (7 + index) * 86400000 + 7200000)).toISOString(),
    deadlineAt: new Date(now.getTime() + (item.live ? -7200000 : (5 + index) * 86400000)).toISOString(),
    format: item.channel,
    location: item.channel === 'OFFLINE' ? 'Washington Park, 840 W Washington Ave, Sunnyvale, CA' : '',
    onlineUrl: item.link ? 'https://example.com/?event=pytorch-workshop' : '',
    confirmation: item.auto ? 'AUTO' : 'REVIEW',
    status: item.cancelled ? 'CANCELLED' : 'PUBLISHED',
    questions: [],
  }));
  const registrations = definitions.map((item, index): EventRegistration => ({
    ...member,
    id: `sample-notification-${item.key}`,
    eventId: events[index]!.id,
    channel: item.channel,
    status: item.status,
    createdAt: new Date(now.getTime() - 2 * 86400000).toISOString(),
    questions: [],
    answers: {},
  }));
  return { events, registrations };
}
