'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import type { Locale } from '@studyclub/types';
import { ButtonLink, Modal } from '@studyclub/ui';
import { ExternalLink } from 'lucide-react';
import { createPortal } from 'react-dom';

import { senderLabel, subjectLine } from '../copy';
import { useMarkNotificationRead, useNotificationContent } from '../queries';
import { notificationErrorCode } from '../repository';
import { notificationHref } from '../routes';
import type { NotificationAction, NotificationContent, NotificationItem } from '../schemas';

const LINK = /(https?:\/\/[^\s]+)/g;

/** 일반 텍스트 원문. React 텍스트 노드라 자동 이스케이프되고, http(s) 주소만 새 탭 링크로 만든다. */
function TextBody({ body, className = '' }: { body: string; className?: string }) {
  return (
    <p className={`whitespace-pre-wrap break-words ${className}`}>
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

function sentAtText(iso: string, locale: Locale) {
  return new Date(iso).toLocaleString(locale === 'ko' ? 'ko-KR' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' });
}

/**
 * 스터디 공지 — 공지 메일과 같은 양식(StudyClub · 스터디 · 분반 · 제목 · 본문 · 내 스터디 보러 가기 · 보낸 사람 · 시각)을
 * core-front 부품으로 그린다. 서버는 템플릿을 주지 않는다 (spec 결정 10). 값은 모두 텍스트 노드라 스크립트가 돌지 않고, 본문
 * 링크와 「내 스터디 보러 가기」는 새 탭이다 (PRD §2-5).
 */
function StudyNoticeMail({ content, studyHref, locale }: { content: NotificationContent; studyHref: string | null; locale: Locale }) {
  const ko = locale === 'ko';
  const sender = senderLabel(content.senderName, content.senderWithdrawn, locale);
  return (
    <div className='rounded-card bg-surface-2 p-3 sm:p-5'>
      <p className='px-1 pb-3 type-title-md text-ink'>StudyClub</p>
      <article className='overflow-hidden rounded-card border border-border bg-surface-raised'>
        <div aria-hidden className='h-1 bg-brand' />
        <div className='px-5 pb-6 pt-6 sm:px-8'>
          <p className='mb-2 type-label-sm text-brand'>{subjectLine(content.subject, locale)}</p>
          <h3 className='mb-4 type-headline-sm text-ink'>{content.title}</h3>
          <TextBody body={content.body} className='type-body-md text-fg-secondary' />
          {studyHref && (
            <div className='mt-6'>
              <ButtonLink href={studyHref} target='_blank' rel='noreferrer' trailingIcon={<ExternalLink size={16} />}>
                {ko ? '내 스터디 보러 가기' : 'Go to my study'}
              </ButtonLink>
            </div>
          )}
        </div>
        <div className='border-t border-border px-5 py-4 type-body-sm text-fg-muted sm:px-8'>
          {ko ? `이 공지는 ${sender}님이 보냈습니다.` : `Sent by ${sender}.`} · {sentAtText(content.sentAt, locale)}
        </div>
      </article>
    </div>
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

function unavailableText(item: NotificationItem | null, locale: Locale) {
  const ko = locale === 'ko';
  if (item?.action.type === 'POPUP_NOTICE') return ko ? '공지를 불러올 수 없어요.' : 'This notice is unavailable.';
  return ko
    ? '안내 메일을 불러올 수 없어요. 행사 상세에서 현재 안내를 확인해 주세요.'
    : 'This announcement email is unavailable. View the event for current information.';
}

/**
 * 원문 팝업 — 공지(`POPUP_NOTICE`) · 행사 안내 / 취소 메일(`POPUP_EVENT_MAIL`). 원문이 실제로 표시된 뒤에만 읽음을 부른다:
 * 텍스트는 그린 직후, HTML 은 iframe 이 다 읽힌 뒤. 불러오지 못하면 읽음을 부르지 않고 안 읽음으로 둔다.
 *
 * 헤더(`backdrop-filter`) 안에서 열려도 화면 전체를 덮도록 `document.body` 로 옮겨 그리고, 제목 · 설명까지 Clarity 에서
 * 가린다 (PR #606 리뷰).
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
  const [mounted, setMounted] = useState(false);
  const { data, error, fetchStatus, isPending, isError } = useNotificationContent(accountId, item?.id ?? null);
  const markRead = useMarkNotificationRead(accountId);
  // 같은 알림의 읽음을 두 번 보내지 않게 — 닫거나 실패하면 비워서 다시 열 때 다시 시도한다
  const readFor = useRef<number | null>(null);

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (item === null) readFor.current = null;
  }, [item]);

  // 오래된 원문이 캐시에 있어도 권한과 원문을 다시 확인 중이면 표시·읽음을 기다린다.
  const loading = isPending || fetchStatus !== 'idle';
  const shown = !loading && !isError && data && item && data.notificationId === item.id ? data : null;

  function acknowledge() {
    if (!item || !shown || item.readAt || readFor.current === item.id) return;
    readFor.current = item.id;
    markRead.mutate(item.id, {
      onError: () => {
        if (readFor.current === item.id) readFor.current = null;
      },
    });
  }

  useEffect(() => {
    if (shown && shown.contentFormat === 'TEXT') acknowledge();
    // acknowledge 는 보여 준 원문이 바뀔 때만 의미가 있다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);

  if (!mounted) return null;

  const code = isError ? notificationErrorCode(error) : null;
  const detailAction: NotificationAction | null =
    shown?.detailAction ?? (item?.action.destination ? { ...item.action, type: 'NAVIGATE' } : null);
  // 팝업 아래 상세 버튼으로 가는 것은 원문을 본 것이 아니다 — 읽음 쿼리를 붙이지 않는다 (POL-0013 §6)
  const detailHref = item && detailAction ? notificationHref(detailAction, item.id, locale, { markRead: false }) : null;
  const isNotice = item?.action.type === 'POPUP_NOTICE';
  const fallbackTitle = isNotice ? (ko ? '스터디 공지' : 'Study notice') : ko ? '행사 안내' : 'Event announcement';
  // 공지는 양식 안에 「내 스터디 보러 가기」가 있다 — 불러오지 못했을 때만 아래 버튼으로 둔다
  const footerHref = isNotice ? (isError ? detailHref : null) : detailHref;

  return createPortal(
    <div data-clarity-mask='true'>
      <Modal
        open={item !== null}
        onClose={onClose}
        title={shown?.title ?? fallbackTitle}
        description={item ? subjectLine(item.subject, locale) : undefined}
        size='lg'
        footer={
          footerHref && detailAction ? (
            isNotice ? (
              <ButtonLink href={footerHref} target='_blank' rel='noreferrer' trailingIcon={<ExternalLink size={16} />}>
                {detailLabel(detailAction, locale)}
              </ButtonLink>
            ) : (
              <ButtonLink linkAs={Link} href={footerHref} onClick={onClose}>
                {detailLabel(detailAction, locale)}
              </ButtonLink>
            )
          ) : undefined
        }
      >
        {loading && (
          <p role='status' className='py-10 text-center type-body-sm text-fg-muted'>
            {ko ? '불러오고 있어요.' : 'Loading…'}
          </p>
        )}
        {isError && (
          <p role='alert' className='py-10 text-center type-body-sm text-danger-fg'>
            {code === 'NOTIFICATION_NOT_FOUND' || code === 'NOTIFICATION_CONTENT_UNAVAILABLE'
              ? unavailableText(item, locale)
              : ko
                ? '불러오지 못했어요. 잠시 후 다시 시도해 주세요.'
                : 'Could not load. Try again later.'}
          </p>
        )}
        {shown &&
          (shown.contentType === 'STUDY_NOTICE' ? (
            <StudyNoticeMail content={shown} studyHref={detailHref} locale={locale} />
          ) : (
            <>
              <p className='mb-4 type-label-sm text-fg-muted'>
                {senderLabel(shown.senderName, shown.senderWithdrawn, locale)} · {sentAtText(shown.sentAt, locale)}
              </p>
              {shown.contentFormat === 'TEXT' ? (
                <TextBody body={shown.body} className='type-body-md text-fg' />
              ) : (
                <HtmlBody content={shown} onLoad={acknowledge} />
              )}
            </>
          ))}
      </Modal>
    </div>,
    document.body,
  );
}
