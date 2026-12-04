import { EVENT_PREVIEW_MEMBER, type PreviewNotification } from '@studyclub/mock';
import type { EventMailPreview } from '@studyclub/types';

import { EVENT_WORKSPACE_STORAGE_KEY } from '@/proto/events/storage';

function storedMails(): EventMailPreview[] {
  try {
    const workspace = JSON.parse(localStorage.getItem(EVENT_WORKSPACE_STORAGE_KEY) ?? '{}');
    return Array.isArray(workspace.mails) ? workspace.mails : [];
  } catch { return []; }
}

export function resolveCancellationMail(row: PreviewNotification, workspaceMails?: EventMailPreview[]) {
  const mail = (workspaceMails ?? storedMails())
    .filter((item) => `/events/${item.eventId}` === row.target && item.kind === 'OPERATOR' && item.audience === 'CANCELLED_ACTIVE'
      && item.recipients.includes(EVENT_PREVIEW_MEMBER.email))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))[0];
  return mail ? resolveNotificationEventMail({ ...row, eventMailId: mail.id }, [mail]) : undefined;
}

/** 안내 발송 이력의 제목·본문을 보관한다. 현재 행사 소개나 다른 수신자의 메일로 대체하지 않는다. */
export function resolveNotificationEventMail(row: PreviewNotification, workspaceMails?: EventMailPreview[]): PreviewNotification['eventMail'] {
  if (!row.eventMailId || row.kind !== 'event') return undefined;
  let mails = workspaceMails;
  try {
    if (!mails) {
      const raw = localStorage.getItem(EVENT_WORKSPACE_STORAGE_KEY);
      if (!raw) return undefined;
      const workspace = JSON.parse(raw);
      if (!Array.isArray(workspace.mails)) return undefined;
      mails = workspace.mails;
    }
  } catch { return undefined; }
  const mail = mails?.find((item) => item.id === row.eventMailId && `/events/${item.eventId}` === row.target);
  if (!mail || typeof mail.subject !== 'string' || typeof mail.body !== 'string' || typeof mail.createdAt !== 'string') return undefined;
  if (row.eventCancellation && (mail.audience !== 'CANCELLED_ACTIVE' || !mail.recipients.includes(EVENT_PREVIEW_MEMBER.email))) return undefined;
  const ownDelivery = mail.deliveries?.find((delivery) => delivery.recipient === EVENT_PREVIEW_MEMBER.email);
  // 기존 행사 화면 예시는 미신청 상태도 포함한다. 이 경우 공통 발송 원문만 사용하고 타인 delivery는 읽지 않는다.
  const content = ownDelivery ?? mail;
  return {
    id: mail.id,
    subject: content.subject,
    body: content.body.replaceAll('{{nickname}}', EVENT_PREVIEW_MEMBER.name),
    format: content.format ?? 'TEXT',
    sentAt: mail.createdAt,
  };
}
