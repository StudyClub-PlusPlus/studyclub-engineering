'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import type { Locale, Study } from '@studyclub/types';
import { Button, ButtonLink } from '@studyclub/ui';
import { createPortal } from 'react-dom';

import { ApplyDialog } from '@/features/applications/ApplyDialog';
import { ApplyDiscordGate } from '@/features/applications/ApplyDiscordGate';
import { takeApplyDraft } from '@/features/applications/draft';
import { shouldWaitForMyApplication } from '@/features/applications/intent-resume';
import { useMyApplication } from '@/features/applications/queries';
import { addApplication, getApplication } from '@/features/applications/storage';
import { clearSession, getUser } from '@/features/auth/auth';
import { withApplyIntent, withoutApplyIntent } from '@/features/onboarding/model';
import { fetchDiscordLinkState, forgetDiscordLinkState } from '@/features/profile/discord';
import { needsProfile, onboardingPath, profileCompletionPath } from '@/features/profile-fields/access';
import { recruitLabel, recruitState } from '@/features/studies/recruit';
import { useDeadlineClock } from '@/features/studies/use-deadline-clock';
import { track } from '@/lib/analytics';
import { t } from '@/lib/i18n';

export function ApplyButton({ study, locale }: { study: Study; locale: Locale }) {
  const router = useRouter();
  const pathname = usePathname();
  const [formOpen, setFormOpen] = useState(false);
  const [discordOpen, setDiscordOpen] = useState(false);
  const [alreadyApplied, setAlreadyApplied] = useState(false);
  const [withdrawn, setWithdrawn] = useState(false);
  const [deadlineLabel, setDeadlineLabel] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  /** GET /api/me 로 연동 여부를 묻는 중 — 두 번 눌러 창이 겹치지 않게 막는다 */
  const [checking, setChecking] = useState(false);
  /** 연동 여부를 기다리는 사이 페이지를 떠났으면 창을 열거나 이동하지 않는다 */
  const mounted = useRef(true);
  /** apply=1 복귀 소비는 한 번만 — 의존성이 바뀌어도 폼을 다시 열지 않는다 */
  const consumedApplyIntent = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const now = useDeadlineClock(study.recruitDeadlineAt);
  const state = recruitState(study, now);
  const applyLabel = deadlineLabel ?? recruitLabel(state, locale);
  const doneLabel = t({ ko: '신청 완료', en: 'Applied' }, locale);
  const withdrawnLabel = t({ ko: '참여 중단됨', en: 'Withdrawn' }, locale);

  const isUser = Boolean(getUser());
  // isFetched: apply=1 복귀 때 신청 여부 조회가 끝나기 전에 의도를 소비하면, myApp 갱신으로
  // effect 가 재실행·cancel 되고 버튼이 로딩에 갇힌다 (#376 리뷰).
  const { data: myApp, isFetched: myAppFetched } = useMyApplication(study.study_id, isUser);

  useEffect(() => {
    setReady(true);
    if (myApp?.withdrawn) setWithdrawn(true);
    const local = Boolean(getApplication(study.id));
    if (local || myApp?.applied) {
      setAlreadyApplied(true);
      if (myApp?.applied && !local) {
        addApplication({
          studyId: study.id,
          appliedAt: myApp.submittedAt?.slice(0, 10) ?? new Date().toISOString().slice(0, 10),
          status: 'pending',
          region: 'KR',
        });
      }
    }
  }, [study.id, myApp]);

  // 로그인·온보딩·디스코드 연결에서 돌아온 신청 의도(apply=1)를 소비한다.
  useEffect(() => {
    if (consumedApplyIntent.current || !ready) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('apply') !== '1') return;
    // 로그인 사용자는 내 신청 조회가 끝난 뒤에만 소비한다 — 신청 여부를 먼저 판정한다
    if (shouldWaitForMyApplication(isUser, myAppFetched)) return;

    consumedApplyIntent.current = true;
    const clean = withoutApplyIntent(`${url.pathname}${url.search}${url.hash}`);
    router.replace(clean, { scroll: false });

    const user = getUser();
    if (!user?.onboardingCompletedAt || needsProfile(user)) return;
    if (state === 'closed' || Boolean(getApplication(study.id)) || myApp?.applied || myApp?.withdrawn) {
      // 창을 열지 않으니 보관해 둔 답은 쓸 곳이 없다
      takeApplyDraft(user.id, study.study_id);
      return;
    }

    let cancelled = false;
    void (async () => {
      setChecking(true);
      try {
        const linkState = await fetchDiscordLinkState(user.id);
        if (cancelled || !mounted.current) return;
        if (linkState === 'unauthorized') {
          clearSession();
          router.push(`/${locale}/login?next=${encodeURIComponent(withApplyIntent(pathname))}`);
          return;
        }
        if (needsProfile(getUser())) {
          router.push(profileCompletionPath(locale, withApplyIntent(pathname)));
          return;
        }
        if (linkState === 'unlinked') {
          setDiscordOpen(true);
          return;
        }
        setFormOpen(true);
      } finally {
        // cancel·언마운트여도 로딩을 푼다 — consumed 만 남고 checking 이 true 로 남는 경우를 막는다
        if (mounted.current) setChecking(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    ready,
    state,
    study.id,
    study.study_id,
    myApp?.applied,
    myApp?.withdrawn,
    myAppFetched,
    isUser,
    pathname,
    locale,
    router,
  ]);

  const isClosed = state === 'closed' || Boolean(deadlineLabel);

  async function requestApply() {
    if (alreadyApplied || withdrawn || checking) return;
    track({
      name: 'Study Apply CTA Clicked',
      props: {
        study_id: String(study.study_id),
        study_title_ko: study.title.ko,
        study_category: study.category ?? '',
        study_status: study.status,
        has_external_form: false,
      },
    });
    const nextWithApply = withApplyIntent(pathname);
    const loginPath = `/${locale}/login?next=${encodeURIComponent(nextWithApply)}`;
    const user = getUser();
    if (!user) {
      router.push(loginPath);
      return;
    }
    if (!user.onboardingCompletedAt) {
      router.push(onboardingPath(locale, nextWithApply));
      return;
    }
    // 이름 · 직군 · 거주 지역이 비어 있으면 보충 입력을 마치고 이 스터디의 신청 흐름(?apply=1)으로 돌아온다
    if (needsProfile(user)) {
      track({ name: 'Profile Backfill Redirected', props: { source: 'action' } });
      router.push(profileCompletionPath(locale, nextWithApply));
      return;
    }
    // 연동 여부는 서버(ACCOUNT.DISCORD_ID)가 정본이다. 모르면(조회 실패 · 필드 없음) 폼을 열고,
    // 제출이 403 으로 막히면 그때 연동 창을 연다(onRequireDiscord).
    setChecking(true);
    const linkState = await fetchDiscordLinkState(user.id);
    if (!mounted.current) return;
    setChecking(false);
    if (linkState === 'unauthorized') {
      clearSession();
      router.push(loginPath);
      return;
    }
    if (needsProfile(getUser())) {
      router.push(profileCompletionPath(locale, nextWithApply));
      return;
    }
    if (linkState === 'unlinked') {
      setDiscordOpen(true);
      return;
    }
    setFormOpen(true);
  }

  function handleLinked() {
    setDiscordOpen(false);
    setFormOpen(true);
  }

  function handleSubmitted() {
    setFormOpen(false);
    setAlreadyApplied(true);
  }

  // 외부 신청 폼(구글 폼 등)이 있으면 그쪽으로 보낸다.
  if (study.recruit_url && !isClosed) {
    return (
      // 바깥 신청 폼으로 가는 링크 — 아래 신청 버튼과 같은 알약 모양 · 너비 100%
      <ButtonLink
        href={study.recruit_url}
        external
        size='lg'
        className='w-full rounded-pill'
        onClick={() => {
          track({
            name: 'Study Apply CTA Clicked',
            props: {
              study_id: String(study.study_id),
              study_title_ko: study.title.ko,
              study_category: study.category ?? '',
              study_status: study.status,
              has_external_form: true,
            },
          });
          track({
            name: 'Study Apply External Opened',
            props: { study_id: String(study.study_id), study_title_ko: study.title.ko },
          });
        }}
      >
        {applyLabel}
      </ButtonLink>
    );
  }

  // 스터디 상세의 신청 버튼만 예외로 알약 모양 · 카드 너비 100% 를 쓴다 — 마감 · 신청 완료 · 신청하기가 같은 자리 같은 크기로 바뀐다
  const trigger = isClosed ? (
    <Button type='button' size='lg' className='w-full rounded-pill' disabled>
      {applyLabel}
    </Button>
  ) : ready && withdrawn ? (
    <Button type='button' size='lg' className='w-full rounded-pill' disabled>
      {withdrawnLabel}
    </Button>
  ) : ready && alreadyApplied ? (
    <Button type='button' size='lg' className='w-full rounded-pill' disabled>
      {doneLabel}
    </Button>
  ) : (
    // 확인 중에는 loading 으로 막는다 — design-system §9-1 은 버튼 안 스피너를 쓰지 않는다
    <Button type='button' size='lg' className='w-full rounded-pill' onClick={requestApply} loading={checking}>
      {applyLabel}
    </Button>
  );

  if (isClosed) return trigger;

  const dialogs = (
    <>
      <ApplyDiscordGate
        locale={locale}
        open={discordOpen}
        onClose={() => setDiscordOpen(false)}
        onLinked={handleLinked}
      />
      <ApplyDialog
        study={study}
        locale={locale}
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onSubmitted={handleSubmitted}
        onDeadline={(label) => setDeadlineLabel(label)}
        onWithdrawn={() => setWithdrawn(true)}
        onRequireStep={(step) => {
          const nextWithApply = withApplyIntent(pathname);
          if (step === 'login') router.push(`/${locale}/login?next=${encodeURIComponent(nextWithApply)}`);
          else
            router.push(
              step === 'onboarding'
                ? onboardingPath(locale, nextWithApply)
                : profileCompletionPath(locale, nextWithApply),
            );
        }}
        onRequireDiscord={() => {
          const user = getUser();
          if (user) forgetDiscordLinkState(user.id);
          setFormOpen(false);
          setDiscordOpen(true);
        }}
      />
    </>
  );

  return (
    <>
      {trigger}
      {ready ? createPortal(dialogs, document.body) : null}
    </>
  );
}
