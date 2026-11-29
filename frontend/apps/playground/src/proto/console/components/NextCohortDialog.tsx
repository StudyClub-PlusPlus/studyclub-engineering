'use client';

import { useEffect, useState } from 'react';

import { daysIn, isoDay, monthOf, nextMonth, shortDate, type ClubMember } from '@console/lib/clubs';
import { Button, Checkbox, Input, Modal, toast } from '@studyclub/ui';

import type { ClubSheet } from '@/proto/club/sheet';

/**
 * 다음 달 기수 만들기 — 지금 「다음 달 시트를 복사해 새로 만드는 일」을 버튼 하나로.
 *
 * - 제목 · 소개 · 신청 폼 · 디스코드 · 자료실은 이번 기수에서 그대로 복사한다
 * - 기간은 다음 달 1일~말일, 모집 마감은 이번 달 말일로 정해진다 — 캡틴이 고르지 않는다
 * - 이번 기수 멤버를 이어서 넣는다. 참여 중단한 사람은 빠지고, 캡틴이 체크를 풀어 뺄 수 있다
 * - 미공개로 만든다. 공개(모집 시작)는 지금처럼 스터디 목록 · 상세의 「사이트 공개」로 한다
 *
 * TODO(api): POST /api/admin/studies/{studyId}/next-cohort — { capacity, carryParticipantIds[] } → 201 Location
 */
export function NextCohortDialog({
  open,
  onClose,
  sheet,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  sheet: ClubSheet;
  onCreated: () => void;
}) {
  const { club, today, members } = sheet;
  const next = nextMonth(monthOf(today));
  const cur = monthOf(today);
  const active = members.filter((m) => !m.leftOn);
  const [carry, setCarry] = useState<Set<string>>(new Set());
  const [capacity, setCapacity] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!open) return;
    setCarry(new Set(active.map((m) => m.id)));
    setCapacity(club.capacity ? String(club.capacity) : '');
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps -- 열 때 한 번 채운다

  const cap = capacity === '' ? undefined : Number(capacity);
  const capError =
    cap !== undefined && (!Number.isInteger(cap) || cap < 1)
      ? '1 이상의 정수를 입력하세요.'
      : cap !== undefined && cap < carry.size
        ? `이어서 참여하는 ${carry.size}명보다 작을 수 없습니다.`
        : undefined;

  function toggle(m: ClubMember) {
    setCarry((s) => {
      const n = new Set(s);
      if (n.has(m.id)) n.delete(m.id);
      else n.add(m.id);
      return n;
    });
  }

  async function create() {
    setSaving(true);
    await new Promise((r) => setTimeout(r, 400));
    setSaving(false);
    onCreated();
    onClose();
    toast.success(`${club.title} ${next.month}월 기수를 미공개로 만들었습니다 — ${carry.size}명 이어서 참여`);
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
          <dt className='text-fg-muted'>진행</dt>
          <dd className='tnum text-fg'>
            {shortDate(isoDay(next, 1))} ~ {shortDate(isoDay(next, daysIn(next)))}
          </dd>
          <dt className='text-fg-muted'>모집 마감</dt>
          <dd className='tnum text-fg'>{shortDate(isoDay(cur, daysIn(cur)))}</dd>
          <dt className='text-fg-muted'>그 밖</dt>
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

        <fieldset data-anno='cohort:3' className='flex flex-col gap-2'>
          <legend className='type-label-lg text-fg'>
            이어서 참여 <span className='tnum text-fg-muted'>{carry.size}명</span>
          </legend>
          <p className='type-label-sm text-fg-muted'>
            체크한 멤버는 다시 신청하지 않아도 다음 달 명단에 들어갑니다. 참여 중단한 사람은 넣지 않습니다.
          </p>
          <ul className='grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3'>
            {active.map((m) => (
              <li key={m.id}>
                <Checkbox label={m.name} checked={carry.has(m.id)} onChange={() => toggle(m)} />
              </li>
            ))}
          </ul>
        </fieldset>
      </div>
    </Modal>
  );
}
