'use client';

import { HelpPopover, Select, toast } from '@studyclub/ui';
import { Loader2 } from 'lucide-react';

import { useChangeOwnerCaptain } from '@/features/participants/queries';
import type { CaptainCandidate, OwnerCaptain } from '@/features/participants/types';
import { ApiError } from '@/lib/http';

/**
 * 담당 캡틴 — 스터디당 한 명, 캡틴 계정 중에서 고른다. 명부(참여 크루)와 상관없다 (POL-0001).
 *
 * 명단의 반 · 역할처럼 모았다가 「저장」하지 않고 **고르는 즉시 저장**한다. 저장되기 전에는 지금 값 그대로 두고 옆에서
 * 하나가 돈다 — 실패해도 바뀐 것처럼 남지 않게.
 */
export function OwnerCaptainSection({
  studyId,
  owner,
  candidates,
}: {
  studyId: number;
  owner: OwnerCaptain | null;
  candidates: CaptainCandidate[];
}) {
  const mutation = useChangeOwnerCaptain(studyId);
  // 지금 담당 캡틴이 후보에 없을 수 있다(캡틴 권한이 풀림) — 그래도 지금 값은 보인다
  const showOwnerOption = owner && !candidates.some((c) => c.accountId === owner.accountId);

  function pick(value: string) {
    const accountId = Number(value);
    if (!accountId || accountId === owner?.accountId) return;
    mutation.mutate(accountId, {
      onSuccess: () => toast.success('담당 캡틴을 바꿨습니다.'),
      onError: (error) =>
        toast.error(error instanceof ApiError ? error.message : '담당 캡틴을 바꾸지 못했습니다. 다시 시도하세요.'),
    });
  }

  return (
    <section aria-label='담당 캡틴' className='card flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3'>
      <div className='flex items-center gap-1.5'>
        <h2 className='font-semibold'>담당 캡틴</h2>
        <HelpPopover label='담당 캡틴 설명'>
          신청 폼 수정 · 참여 중단 · 사이트 일정 관리를 맡습니다. 참여하지 않아도 됩니다.
        </HelpPopover>
      </div>
      <div className='flex items-center gap-2'>
        <Select
          size='sm'
          aria-label='담당 캡틴'
          value={owner ? String(owner.accountId) : ''}
          disabled={mutation.isPending}
          onChange={(ev) => pick(ev.target.value)}
          className='w-auto'
        >
          {!owner && <option value=''>없음 · 캡틴 누구나</option>}
          {showOwnerOption && <option value={owner.accountId}>{owner.nickname}</option>}
          {candidates.map((c) => (
            <option key={c.accountId} value={c.accountId}>
              {c.onboarded ? c.nickname : `${c.nickname} · 온보딩 전`}
            </option>
          ))}
        </Select>
        {mutation.isPending && (
          <span role='status' className='inline-flex'>
            <Loader2 size={16} className='animate-spin text-fg-muted' aria-hidden />
            <span className='sr-only'>저장 중</span>
          </span>
        )}
      </div>
    </section>
  );
}
