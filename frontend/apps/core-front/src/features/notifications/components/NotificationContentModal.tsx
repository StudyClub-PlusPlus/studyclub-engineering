'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';

import type { Locale } from '@studyclub/types';
import { ButtonLink, Modal } from '@studyclub/ui';

import { senderLabel, subjectLine } from '../copy';
import { useMarkNotificationRead, useNotificationContent } from '../queries';
import { notificationErrorCode } from '../repository';
import { notificationHref } from '../routes';
import type { NotificationAction, NotificationContent, NotificationItem } from '../schemas';

const LINK = /(https?:\/\/[^\s]+)/g;

/** 일반 텍스트 원문. React 텍스트 노드라 자동 이스케이프되고, http(s) 주소만 새 탭 링크로 만든다. */
function TextBody({ body }: { body: string }) {
  return (
    <p className='whitespace-pre-wrap break-words type-body-md text-fg'>
      {body.split(LINK).map((part, index) =>
        /^https?:\/\//.test(part) ? (
          <a key={index} href={part} target='_blank' rel='noreferrer' className='text-brand underline underline-offset-4'>
            {part}
          </a>
        ) : (
          part
        ),
      )}
    </p>
  );
}

/**
 * HTML 행사 메일. 스크립트 · 같은 출처 권한 없이 격리하고, 링크는 새 탭으로만 열리게 한다 (spec 「원문 팝업」).
 * `allow-scripts` · `allow-same-origin` 을 주지 않는다.
 */
function HtmlBody({ content, onLoad }: { content: NotificationContent; onLoad: () => void }) {
  return (
    <iframe
      title={content.title}
      sandbox='allow-popups allow-popups-to-escape-sandbox'
      srcDoc={`<base target="_blank">${content.body}`}
      onLoad={onLoad}
      className='h-[60vh] w-full rounded-card border border-border bg-white'
    />
  );
}

function detailLabel(action: NotificationAction, locale: Locale) {
  const ko = locale === 'ko';
  if (action.destination === 'EVENT_DETAIL') return ko ? '행사 상세 보기' : 'View event';
  return ko ? '내 스터디 보러 가기' : 'Go to my study';
}

/**
 * 원문 팝업 — 공지(`POPUP_NOTICE`) · 행사 안내 / 취소 메일(`POPUP_EVENT_MAIL`). 원문이 실제로 표시된 뒤에만 읽음을 부른다:
 * 텍스트는 그린 직후, HTML 은 iframe 이 다 읽힌 뒤. 불러오지 못하면 읽음을 부르지 않고 안 읽음으로 둔다.
 */
export function NotificationContentModal({
  accountId,
  item,
  locale,
  onClose,
}: {
  accountId: number | null;
  item: NotificationItem | null;
  locale: Locale;
  onClose: () => void;
}) {
  const ko = locale === 'ko';
  const { data, error, isPending, isError } = useNotificationContent(accountId, item?.id ?? null);
  const markRead = useMarkNotificationRead(accountId);
  const readFor = useRef<number | null>(null);

  function acknowledge() {
    if (!item || item.readAt || readFor.current === item.id) return;
    readFor.current = item.id;
    markRead.mutate(item.id);
  }

  useEffect(() => {
    if (data && data.contentFormat === 'TEXT') acknowledge();
    // acknowledge 는 item · data 가 바뀔 때만 의미가 있다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const code = isError ? notificationErrorCode(error) : null;
  const detailAction = data?.detailAction ?? (item?.action.destination ? { ...item.action, type: 'NAVIGATE' as const } : null);
  const detailHref = item && detailAction ? notificationHref(detailAction, item.id, locale) : null;
  const fallbackTitle = item?.action.type === 'POPUP_EVENT_MAIL' ? (ko ? '행사 안내' : 'Event announcement') : ko ? '스터디 공지' : 'Study notice';

  return (
    <Modal
      open={item !== null}
      onClose={onClose}
      title={data?.title ?? fallbackTitle}
      description={item ? subjectLine(item.subject, locale) : undefined}
      size='lg'
      footer={
        detailHref && detailAction ? (
          <ButtonLink linkAs={Link} href={detailHref} onClick={onClose}>
            {detailLabel(detailAction, locale)}
          </ButtonLink>
        ) : undefined
      }
    >
      <div data-clarity-mask='true'>
        {isPending && (
          <p role='status' className='py-10 text-center type-body-sm text-fg-muted'>
            {ko ? '불러오고 있어요.' : 'Loading…'}
          </p>
        )}
        {isError && (
          <p role='alert' className='py-10 text-center type-body-sm text-danger-fg'>
            {code === 'NOTIFICATION_NOT_FOUND' || code === 'NOTIFICATION_CONTENT_UNAVAILABLE'
              ? item?.action.type === 'POPUP_NOTICE'
                ? ko ? '공지를 불러올 수 없어요.' : 'This notice is unavailable.'
                : ko ? '안내 메일을 불러올 수 없어요.' : 'This announcement is unavailable.'
              : ko ? '불러오지 못했어요. 잠시 후 다시 시도해 주세요.' : 'Could not load. Try again later.'}
          </p>
        )}
        {data && (
          <>
            <p className='mb-4 type-label-sm text-fg-muted'>
              {senderLabel(data.senderName, locale)} · {new Date(data.sentAt).toLocaleString(locale)}
            </p>
            {data.contentFormat === 'TEXT' ? <TextBody body={data.body} /> : <HtmlBody content={data} onLoad={acknowledge} />}
          </>
        )}
      </div>
    </Modal>
  );
}
