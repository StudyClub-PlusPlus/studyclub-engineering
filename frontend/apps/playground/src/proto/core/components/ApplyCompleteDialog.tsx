'use client';

import Link from 'next/link';

import type { Locale } from '@core/lib/content';
import { t } from '@core/lib/i18n';
import { useStudyListHref } from '@core/lib/study-list-return';
import { ButtonLink, Modal } from '@studyclub/ui';

/**
 * 스터디 신청 완료 팝업.
 *
 * 장바구니에 담은 뒤 「장바구니로 갈까요?」를 묻는 것과 같다.
 * 제출한 폼은 여기서 고치지 않는다.
 *
 * 다음 길을 둘 준다 — **스터디 목록**(더 고르기)과 **내 스터디**(방금 신청한 것 보기).
 * 내 스터디는 **새 창**으로 연다 — 보던 목록·상세를 잃지 않게 한다 (2026-11-21 회의).
 *
 * POL-0008 「창과 알림」의 「알리고 다음 길을 준다」 — 갈 곳 수만큼 액션 + X.
 * X 는 아무 데도 가지 않고 지금 화면(목록·상세)에 머문다는 뜻이다.
 */
export function ApplyCompleteDialog({
  locale,
  open,
  onClose,
}: {
  locale: Locale;
  open: boolean;
  onClose: () => void;
}) {
  const listHref = useStudyListHref(locale);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t({ ko: '스터디 신청 완료', en: 'Application submitted' }, locale)}
      footer={
        <>
          <ButtonLink
            data-anno='complete:2'
            variant='secondary'
            href={listHref}
            linkAs={Link}
            onClick={onClose}
          >
            {t({ ko: '스터디 목록', en: 'Study list' }, locale)}
          </ButtonLink>
          <ButtonLink data-anno='complete:3' href={`/proto/core/${locale}/my/joined`} external>
            {t({ ko: '내 스터디', en: 'My study room' }, locale)}
          </ButtonLink>
        </>
      }
    >
      <div data-anno='complete:1' className='flex flex-col gap-2 py-4 type-body-sm'>
        <p className='text-fg'>
          {t(
            {
              ko: '스터디 신청이 완료되었습니다. 내 스터디에서 일정과 공지를 볼 수 있습니다.',
              en: 'Your application is in. You can see the schedule and notices in My study room.',
            },
            locale,
          )}
        </p>
      </div>
    </Modal>
  );
}
