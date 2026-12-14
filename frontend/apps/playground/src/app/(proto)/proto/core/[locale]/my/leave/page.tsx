'use client';

import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';

import { clearSession, getUser, memberEntryPath, type SessionUser } from '@core/lib/auth';
import type { Locale } from '@core/lib/content';
import { resetMemberData } from '@core/lib/me';
import { returnPath } from '@core/lib/onboarding';
import { Button, Select } from '@studyclub/ui';
import { AlertTriangle, ArrowLeft } from 'lucide-react';

import { SPEC } from './spec';
import { ScreenSpecRegistrar } from '@/proto/annotate';
import { useMswStudies } from '@/proto/lib/use-msw-studies';

/** 탈퇴 사유 — 둘에 기타 하나. 겹치는 항목을 두면 같은 사람이 날마다 다른 칸을 골라 집계가 흔들린다. */
const REASONS = ['원하는 스터디 없음', '스터디 참여가 부담됨', '기타'];

/**
 * 회원 탈퇴.
 *
 * 되돌릴 수 없음 · 재가입 시 기록 · 홈페이지 디스코드 연동 정보 삭제를 안내한다.
 * 맡은 스터디가 있는 사람에게만 버튼 아래로 경고가 서고, 거기서 한 번 더 묻는다.
 *
 * TODO(api): DELETE /api/me — 지금은 화면에서만 처리한다. 담당 스터디 여부도 서버가 판정해야 한다.
 */
export default function LeavePage() {
  return (
    <Suspense fallback={<div className='px-6 py-16 text-center type-body-sm text-fg-secondary'>불러오는 중…</div>}>
      <LeavePageInner />
    </Suspense>
  );
}

function LeavePageInner() {
  const params = useParams();
  const router = useRouter();
  const search = useSearchParams();
  const locale = ((params?.locale as string) ?? 'ko') as Locale;

  const [user, setUser] = useState<SessionUser | null>(null);
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState('');
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (leaveTimer.current) clearTimeout(leaveTimer.current); }, []);

  function cancelLeave() {
    if (leaveTimer.current) clearTimeout(leaveTimer.current);
    leaveTimer.current = null;
    setPending(false);
    setConfirming(false);
  }

  const allStudies = useMswStudies();

  // 담당 스터디는 운영 쪽 값이라 사용자 사이트 mock 에 없다.
  // **프로토는 네비게이터 버전을 보여준다** — 볼 것이 더 많은 쪽이다. `?navigator=0` 이면 크루 화면.
  const navigatorOf = search.get('navigator') === '0' ? [] : allStudies.slice(0, 2);
  const isNavigator = navigatorOf.length > 0;

  useEffect(() => {
    const u = getUser();
    if (!u) {
      router.replace(`/proto/core/${locale}/login?next=/proto/core/${locale}/my/leave`);
      return;
    }
    setUser(u);
  }, [locale, router]);

  function leave() {
    if (leaveTimer.current) return;
    setPending(true);
    leaveTimer.current = setTimeout(() => {
      leaveTimer.current = null;
      resetMemberData();
      clearSession();
      router.replace(`/proto/core/${locale}`);
    }, 800);
  }

  if (!user) return <div className='px-6 py-16 text-center type-body-sm text-fg-secondary'>불러오는 중…</div>;

  const next = returnPath(search.get('next'), locale);
  const entry = memberEntryPath(user, locale, next);
  const backToProfile = entry ?? `/proto/core/${locale}/my`;
  function goBack() {
    cancelLeave();
    router.replace(backToProfile);
  }

  return (
    <div className='mx-auto w-full max-w-[640px] px-6 py-10'>
      <ScreenSpecRegistrar spec={SPEC} />

      <Button
        type='button'
        variant='tertiary'
        size='sm'
        leadingIcon={<ArrowLeft size={15} />}
        onClick={goBack}
        className='mb-6'
      >
        {entry ? (locale === 'ko' ? '프로필 입력으로 돌아가기' : 'Back to your profile') : '마이페이지'}
      </Button>

      <header data-anno='leave:1'>
        <h1 className='type-headline-lg'>회원 탈퇴</h1>
        <ul className='mt-3 flex flex-col gap-1.5 type-body-sm text-fg-secondary'>
          <li>· 탈퇴는 즉시 처리되며 되돌릴 수 없습니다.</li>
          <li>· 재가입은 가능하지만 이전 기록은 복구되지 않습니다.</li>
          <li>· 회원 탈퇴 시 홈페이지에 저장된 디스코드 연동 정보는 삭제되지만, 이미 디스코드 서버에 설정된 별명은 자동으로 삭제되지 않습니다.</li>
        </ul>
      </header>

      <section data-anno='leave:2' className='mt-7'>
        <Select
          id='leave-reason'
          label='탈퇴 사유'
          labelHint='선택'
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        >
          <option value=''>사유 선택</option>
          {REASONS.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </Select>
      </section>

      {isNavigator && (
        <section
          data-anno='leave:3'
          className='mt-7 rounded-card border border-warning-400 bg-warning-50 px-5 py-4 type-body-sm'
        >
          <p className='flex items-center gap-2 font-semibold text-warning-700'>
            <AlertTriangle size={16} /> 네비게이터로 맡은 스터디 {navigatorOf.length}개
          </p>
          <ul className='mt-2 flex flex-col gap-1 font-semibold text-fg'>
            {navigatorOf.map((s) => (
              <li key={s.id}>· {s.title.ko}</li>
            ))}
          </ul>
          <p className='mt-2 text-fg'>
            캡틴에게 탈퇴 사실을 꼭 공유해 주시길 바랍니다.
          </p>
          {confirming && (
            <div className='mt-4 flex flex-wrap items-center justify-end gap-3 border-t border-warning-400/50 pt-4'>
              <p className='mr-auto type-label-lg text-fg'>그래도 탈퇴하시겠습니까?</p>
              <Button variant='secondary' onClick={cancelLeave}>
                탈퇴 취소
              </Button>
              <Button variant='destructive' loading={pending} onClick={leave}>
                탈퇴
              </Button>
            </div>
          )}
        </section>
      )}
      <div data-anno='leave:4' className='mt-7 flex flex-wrap items-center justify-end gap-3'>
        <Button variant='secondary' onClick={goBack}>
          취소
        </Button>
        <Button
          variant='destructive'
          loading={pending && !isNavigator}
          // 한 번 더 묻는 것은 맡은 스터디가 있는 사람뿐 — 남는 것이 자기 것이 아니라서다.
          onClick={() => (isNavigator ? setConfirming(true) : leave())}
        >
          탈퇴
        </Button>
      </div>

    </div>
  );
}
