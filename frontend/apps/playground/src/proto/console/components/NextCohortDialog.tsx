'use client';

import { useEffect, useState } from 'react';

import { nextCohortPeriod } from '@console/lib/club-period';
import { daysIn, fullDate, isoDay, monthOf } from '@console/lib/clubs';
import { Button, HelpPopover, Input, Modal, toast } from '@studyclub/ui';

import type { ClubSheet } from '@/proto/club/sheet';

/**
 * 다음 달 기수 만들기 — 지금 「다음 달 시트를 복사해 새로 만드는 일」을 버튼 하나로.
 *
 * - 제목 · 소개 · 신청 폼 · 디스코드 · 자료실은 이번 기수에서 그대로 복사한다
 * - 기간은 이번 기수 종료일 다음 날부터, 모집 마감은 새 시작일 전날로 정해진다 — 캡틴이 고르지 않는다
 * - 이번 기수에서 참여 중인 멤버를 모두 이어서 넣는다. 빼야 할 사람은 먼저 출석 탭에서 참여 중단한다 — 이 창에서 고르지 않는다
 * - 미공개로 만든다. 공개(모집 시작)는 지금처럼 스터디 목록 · 상세의 「사이트 공개」로 한다
 *
 * TODO(api): POST /api/admin/studies/{studyId}/next-cohort — { capacity } — 이번 기수 ACTIVE · COMPLETED 참여자 전원을 넘긴다 → 201 Location
 */
export function NextCohortDialog({
  open,
  onClose,
  sheet,
  endAt,
  onCreated,
  onGoAttendance,
}: {
  open: boolean;
  onClose: () => void;
  sheet: ClubSheet;
  /** 이번 기수의 진행 종료일(`yyyy-mm-dd`) */
  endAt?: string;
  onCreated: () => void;
  /** 「출석 탭으로」 — 뺄 사람을 참여 중단하러 간다 */
  onGoAttendance: () => void;
}) {
  const { club, today, members } = sheet;
  // 목 기수에 종료일이 없으면 이번 달 말일로 본다
  const cur = monthOf(today);
  const period = nextCohortPeriod(cur, endAt || isoDay(cur, daysIn(cur)));
  const next = period.month;
  const active = members.filter((m) => !m.leftOn);
  const [capacity, setCapacity] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!open) return;
    setCapacity(club.capacity ? String(club.capacity) : '');
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps -- 열 때 한 번 채운다

  const cap = capacity === '' ? undefined : Number(capacity);
  const capError =
    cap !== undefined && (!Number.isInteger(cap) || cap < 1)
      ? '1 이상의 정수를 입력하세요.'
      : cap !== undefined && cap < active.length
        ? `이어서 참여하는 ${active.length}명보다 작을 수 없습니다.`
        : undefined;

  async function create() {
    setSaving(true);
    await new Promise((r) => setTimeout(r, 400));
    setSaving(false);
    onCreated();
    onClose();
    toast.success(`${club.title} ${next.month}월 기수를 미공개로 만들었습니다 — ${active.length}명 이어서 참여`);
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title='다음 달 기수 만들기'
      size='lg'
      footer={
        <Button data-anno='cohort:4' onClick={create} loading={saving} disabled={Boolean(capError)}>
          미공개로 만들기
        </Button>
      }
    >
      <div className='flex flex-col gap-5 py-2'>
        <dl data-anno='cohort:1' className='grid grid-cols-[6rem_1fr] gap-x-4 gap-y-2 type-body-sm'>
          <dt className='text-fg-muted'>제목</dt>
          <dd className='text-fg'>{club.title}</dd>
          <dt className='text-fg-muted'>기수</dt>
          <dd className='tnum text-fg'>
            {next.year}년 {next.month}월
          </dd>
          <dt className='text-fg-muted'>진행</dt>
          <dd className='tnum text-fg'>
            {fullDate(period.startAt)} ~ {fullDate(period.endAt)}
          </dd>
          <dt className='text-fg-muted'>모집 마감</dt>
          <dd className='tnum text-fg'>{fullDate(period.deadline)}</dd>
          <dt className='text-fg-muted'>기타</dt>
          <dd className='text-fg-secondary'>소개 · 신청 폼 · 디스코드 · 자료실을 이번 기수에서 그대로 가져옵니다</dd>
        </dl>

        <div data-anno='cohort:2' className='w-40'>
          <Input
            label='정원'
            type='number'
            min={1}
            suffix='명'
            placeholder='제한 없음'
            value={capacity}
            error={capError}
            onChange={(e) => setCapacity(e.target.value)}
          />
        </div>

        <section data-anno='cohort:3' className='flex flex-col gap-2'>
          <h3 className='flex items-center gap-1 type-label-lg text-fg'>
            이어서 참여 <span className='tnum text-fg-muted'>{active.length}명</span>
            <HelpPopover label='이어서 참여 설명'>
              <p>이번 기수에서 참여 중인 멤버는 다시 신청하지 않아도 다음 달 명단에 들어갑니다.</p>
              <p className='mt-1.5'>참여 중단한 사람은 넣지 않습니다. 이어서 참여한 인원도 정원에 셉니다.</p>
            </HelpPopover>
          </h3>
          <ul className='flex flex-wrap gap-x-3 gap-y-1 rounded-md bg-surface-1 px-4 py-3 type-body-sm text-fg'>
            {active.map((m, i) => (
              <li key={m.id}>
                {m.name}
                {i < active.length - 1 && <span className='ml-3 text-fg-muted'>·</span>}
              </li>
            ))}
          </ul>
          <p data-anno='cohort:3-1' className='flex flex-wrap items-center gap-x-2 type-label-sm text-fg-muted'>
            다음 달에 넣지 않을 사람은 먼저 출석 탭에서 참여 중단하세요.
            <Button
              size='sm'
              variant='tertiary'
              onClick={() => {
                onClose();
                onGoAttendance();
              }}
            >
              출석 탭으로
            </Button>
          </p>
        </section>
      </div>
    </Modal>
  );
}
