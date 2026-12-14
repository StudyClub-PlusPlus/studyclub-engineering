'use client';

// 수강생 페이지(A8) — 로그인 게이팅. 서버 미들웨어가 access 쿠키로 1차 게이트하고,
// 여기서도 클라이언트 세션(sc_user)이 없으면 /login 으로 보낸다(방어적).
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';


import { NotificationReadReceipt } from '@core/components/NotificationsProvider';
import { DiscordTransferConsentRow } from '@core/components/ProfileConsent';
import { JobField, RealNameField, RegionField } from '@core/components/ProfileExtraFields';
import { useDiscordLink } from '@core/components/useDiscordLink';
import { getUser, setUser as saveSessionUser, type SessionUser } from '@core/lib/auth';
import { type Locale } from '@core/lib/content';
import { hasDiscordParticipation } from '@core/lib/discord-preview';
import { DISCORD_NICKNAME_NOTICE, LINKED_DISCORD_NICKNAME_NOTICE } from '@core/lib/i18n';
import { PAGE } from '@core/lib/layout';
import {
  getDiscord,
  getDisplayName,
  getMarketing,
  getTimeZone,
  setDiscord,
  setDisplayName,
  setMarketing,
  setTimeZone,
  type DiscordLink,
} from '@core/lib/me';
import { checkNicknameAvailability, normalizeNickname } from '@core/lib/nickname-availability';
import { isOnboardingTimeZone, nicknameError, snapToOnboardingZone } from '@core/lib/onboarding';
import {
  formatRegionDisplay,
  jobDisplayLabel,
  jobError,
  realNameError,
  regionError,
  resolveJobCode,
  splitStoredJob,
} from '@core/lib/profile-fields';
import { TimeZoneField, zoneName, Button, Checkbox, IconButton, Modal } from '@studyclub/ui';
import { Check, MessageCircle, Pencil } from 'lucide-react';

import { MY_EVENTS_SPEC, SPEC } from './spec';
import { ScreenSpecRegistrar } from '@/proto/annotate';
import { MyEventsSummary } from '@/proto/events/MyEventsSummary';

/**
 * 마이페이지 — beta 실제 프로필 카드에 행사 신청 요약을 더한다.
 *
 * 스터디 목록은 두지 않는다. 참여 중·참여 종료는 내 스터디룸, 관심은 찜한 스터디가 맡는다.
 * 신청에는 승인 대기가 없다 (POL-0004) — 신청하면 곧 참여라 따로 기다리는 목록이 필요 없다.
 *
 * 거주 지역은 내 정보에 있다. 신청 시 참여 가능 요일과 함께 남겨, 운영자가 어느 시간대 응답인지 알게 한다.
 */
export default function MyPage() {
  const params = useParams();
  const router = useRouter();
  const locale = ((params?.locale as string) ?? 'ko') as Locale;
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(false);

  const [timeZone, setTimeZoneState] = useState('Asia/Seoul');
  const [name, setName] = useState('');
  const realName = user?.realName ?? '';
  const jobTitle = user?.jobTitle ?? '';
  const countryCode = user?.countryCode ?? '';
  const city = user?.city ?? '';
  const [discord, setDiscordState] = useState<DiscordLink>(null);
  const [disconnectBlocked, setDisconnectBlocked] = useState(false);
  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [connectAgreed, setConnectAgreed] = useState(false);
  const { linking, error: discordError, connect, cancel: cancelDiscordLink } = useDiscordLink(locale);
  // 닉네임·이름·직군·거주 지역·시간대를 함께 편집하고 저장한다.
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftRealName, setDraftRealName] = useState('');
  const [draftJobSelection, setDraftJobSelection] = useState('');
  const [draftJobCustom, setDraftJobCustom] = useState('');
  const [draftCountryCode, setDraftCountryCode] = useState('');
  const [draftCity, setDraftCity] = useState('');
  const [draftZone, setDraftZone] = useState('');
  /** 방금 저장된 줄 — 잠깐 「저장됨」을 띄운다 */
  const [savedRow, setSavedRow] = useState<'profile' | 'discord' | null>(null);
  const [composing, setComposing] = useState(false);
  const [marketing, setMarketingState] = useState(false);
  const [nickStatus, setNickStatus] = useState<'idle' | 'checking' | 'available' | 'taken' | 'error'>('idle');

  useEffect(() => {
    const u = getUser();
    if (!u) {
      router.replace(`/proto/core/${locale}/login?next=/proto/core/${locale}/my`);
      return;
    }
    setUser(u);
    const currentZone = getTimeZone();
    setName(getDisplayName() ?? u.nickname ?? u.email);
    setTimeZoneState(currentZone);
    setDiscordState(getDiscord());
    setMarketingState(getMarketing());
    setReady(true);
  }, [locale, router]);

  const trimmedName = draftName.trim();
  const unchangedName = normalizeNickname(trimmedName) === normalizeNickname(name);
  const nameFormatError = composing || unchangedName ? undefined : nicknameError(draftName, locale);

  useEffect(() => {
    if (!editing || composing || nameFormatError || unchangedName) {
      setNickStatus('idle');
      return;
    }
    const controller = new AbortController();
    setNickStatus('checking');
    const timer = setTimeout(() => {
      checkNicknameAvailability(trimmedName, controller.signal)
        .then((r) => setNickStatus(r.available ? 'available' : 'taken'))
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setNickStatus('error');
        });
    }, 400);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [editing, trimmedName, composing, nameFormatError, unchangedName]);

  const nameLine: { text: string; tone: 'muted' | 'error' | 'ok' } = nameFormatError
    ? { text: nameFormatError, tone: 'error' }
    : nickStatus === 'checking'
      ? { text: '확인 중입니다', tone: 'muted' }
      : nickStatus === 'available'
        ? { text: '사용할 수 있는 닉네임입니다', tone: 'ok' }
        : nickStatus === 'taken'
          ? { text: '이미 사용중인 닉네임입니다', tone: 'error' }
          : nickStatus === 'error'
            ? { text: '확인하지 못했습니다. 다시 시도해 주세요', tone: 'muted' }
            : { text: '2~20자 · 한글, 영문, 숫자, 밑줄(_)', tone: 'muted' };

  const nameBlocked = !unchangedName && (Boolean(nameFormatError) || nickStatus === 'taken' || nickStatus === 'checking');
  const draftRealNameErr = realNameError(draftRealName, locale);
  const draftJobErr = jobError(draftJobSelection, draftJobCustom, locale);
  const draftRegionErr = regionError(draftCountryCode, draftCity, locale);
  const profileBlocked =
    composing ||
    nameBlocked ||
    Boolean(draftRealNameErr) ||
    Boolean(draftJobErr) ||
    Boolean(draftRegionErr) ||
    !isOnboardingTimeZone(draftZone);

  if (!ready || !user) {
    return <div className='px-6 py-16 text-center type-body-sm text-fg-secondary'>불러오는 중…</div>;
  }

  function flash(row: 'profile' | 'discord') {
    setSavedRow(row);
    window.setTimeout(() => setSavedRow((cur) => (cur === row ? null : cur)), 1800);
  }

  function openEditor() {
    const splitJob = splitStoredJob(jobTitle);
    setDraftName(name);
    setDraftRealName(realName);
    setDraftJobSelection(splitJob.selection);
    setDraftJobCustom(splitJob.custom);
    setDraftCountryCode(countryCode);
    setDraftCity(city);
    setDraftZone(snapToOnboardingZone(timeZone));
    setNickStatus('idle');
    setEditing(true);
  }

  function saveProfile() {
    if (profileBlocked) return;
    const nextRealName = draftRealName.trim();
    const nextJob = resolveJobCode(draftJobSelection, draftJobCustom);
    const changed =
      !unchangedName ||
      nextRealName !== realName ||
      nextJob !== jobTitle ||
      draftCountryCode !== countryCode ||
      draftCity !== city ||
      draftZone !== timeZone;

    if (!unchangedName) {
      setName(trimmedName);
      setDisplayName(trimmedName);
    }
    if (draftZone !== timeZone) {
      setTimeZoneState(draftZone);
      setTimeZone(draftZone);
    }
    if (changed && user) {
      const updatedUser: SessionUser = {
        ...user,
        nickname: trimmedName,
        realName: nextRealName,
        jobTitle: nextJob,
        countryCode: draftCountryCode,
        city: draftCity,
        timeZone: draftZone,
      };
      setUser(updatedUser);
      saveSessionUser(updatedUser);
      flash('profile');
    }
    setEditing(false);
  }

  function changeMarketing(on: boolean) {
    // TODO(api): PUT /api/me/marketing-consent — 실패하면 이전 값으로 되돌리고 사유를 보여준다
    setMarketingState(on);
    setMarketing(on);
    // 「저장됨」을 띄우지 않는다 — 체크 상태가 곧 결과다
  }

  function openConnectModal() {
    setConnectAgreed(false);
    setConnectModalOpen(true);
  }

  function closeConnectModal() {
    cancelDiscordLink();
    setConnectModalOpen(false);
    setConnectAgreed(false);
  }

  function connectDiscord() {
    connect(() => {
      setDiscordState(getDiscord());
      setDisconnectBlocked(false);
      setConnectModalOpen(false);
      setConnectAgreed(false);
      flash('discord');
    });
  }

  function disconnectDiscord() {
    if (hasDiscordParticipation()) {
      setDisconnectBlocked(true);
      return;
    }
    setDisconnectBlocked(false);
    setDiscord(null);
    setDiscordState(null);
    flash('discord');
  }

  return (
    <div className={`${PAGE} pb-16 pt-10`}>
      {ready && user && <NotificationReadReceipt target='/my' />}
      <h1 className='type-headline-lg'>마이페이지</h1>

      <ScreenSpecRegistrar spec={SPEC} />
      <ScreenSpecRegistrar spec={MY_EVENTS_SPEC} />
      {/* beta 실제 화면과 같은 사진·프로필 카드 구조. 닉네임·시간대는 저장으로 함께 확정한다. */}
      <section
        data-anno='profile:1'
        data-clarity-mask='true'
        className={`card mt-5 ${editing ? '' : 'overflow-hidden'}`}
      >
        <div className='flex items-start gap-4 px-6 pb-5 pt-6'>
          <div className='shrink-0'>
            {user.picture ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={user.picture} alt='' className='h-14 w-14 rounded-full object-cover' />
            ) : (
              <div
                aria-hidden='true'
                className='grid h-14 w-14 place-items-center rounded-full bg-surface-2 type-title-lg text-fg-secondary'
              >
                {(name || user.email).trim().slice(0, 1).toUpperCase()}
              </div>
            )}
          </div>
          <div className='min-w-0 flex-1 pt-2'>
          {editing ? (
            /* 이름이 있던 줄이 입력칸이 되고, 이메일 줄 자리에 상태 문구가 온다 — 카드 높이가 그대로다 */
            <div data-anno='profile:2'>
              <div className='flex items-center gap-2'>
                <input
                  // ui-native: 닉네임 바로 고치기 — 이름 줄이 그대로 밑줄 칸이 되어 카드 높이를 지킨다
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onCompositionStart={() => setComposing(true)}
                  onCompositionEnd={() => setComposing(false)}
                  onKeyDown={(e) => {
                    if (composing) return;
                    if (e.key === 'Enter') saveProfile();
                    if (e.key === 'Escape') setEditing(false);
                  }}
                  autoFocus
                  maxLength={20}
                  aria-label='닉네임'
                  /* 테두리 대신 밑줄 — 상자로 만들면 그 줄만 키가 커져 카드가 달라 보인다 */
                  className='min-w-0 flex-1 border-0 border-b-2 border-brand bg-transparent p-0 pb-0.5 type-title-lg text-fg outline-none'
                />
                <span className='tnum shrink-0 type-label-sm text-fg-placeholder'>{trimmedName.length}/20</span>
              </div>
              <p
                className={`mt-1 truncate type-body-sm ${
                  nameLine.tone === 'ok'
                    ? 'text-success-700'
                    : nameLine.tone === 'error'
                      ? 'text-error-700'
                      : 'text-fg-muted'
                }`}
              >
                {nameLine.text}
              </p>
            </div>
          ) : (
            <div>
              <div className='flex min-w-0 items-center gap-1.5'>
                <p className='truncate type-title-lg text-fg'>{name}</p>
                <IconButton
                  variant='tertiary'
                  size='sm'
                  data-anno='profile:1-1'
                  onClick={openEditor}
                  title='내 정보 수정'
                  aria-label='내 정보 수정'
                  icon={<Pencil />}
                />
                <Saved show={savedRow === 'profile'} />
              </div>
              <p className='mt-0.5 truncate type-body-sm text-fg-muted'>{user.email}</p>
            </div>
          )}
          </div>
        </div>

        <dl className='divide-y divide-border border-t border-border type-body-sm'>
          <Field label='이름' anno='profile:2-1' saved={false}>
            {editing ? (
              <div className='w-full max-w-xs'>
                <RealNameField
                  id='my-real-name'
                  hideLabel
                  size='md'
                  value={draftRealName}
                  onChange={setDraftRealName}
                  locale={locale}
                  error={draftRealNameErr}
                />
              </div>
            ) : (
              <span className='font-semibold text-fg'>{realName || '—'}</span>
            )}
          </Field>

          <Field label='직군' anno='profile:2-2' saved={false}>
            {editing ? (
              <div className='w-full max-w-xs'>
                <JobField
                  id='my-job'
                  hideLabel
                  size='md'
                  selection={draftJobSelection}
                  custom={draftJobCustom}
                  onSelectionChange={setDraftJobSelection}
                  onCustomChange={setDraftJobCustom}
                  locale={locale}
                  error={draftJobErr}
                />
              </div>
            ) : (
              <span className='font-semibold text-fg'>{jobDisplayLabel(jobTitle, locale)}</span>
            )}
          </Field>

          <Field label='거주 지역' anno='profile:2-3' saved={false}>
            {editing ? (
              <div className='w-full max-w-md'>
                <RegionField
                  id='my-region'
                  hideLabel
                  size='md'
                  countryCode={draftCountryCode}
                  city={draftCity}
                  onCountryChange={setDraftCountryCode}
                  onCityChange={setDraftCity}
                  onSuggestedTimeZone={setDraftZone}
                  locale={locale}
                  error={draftRegionErr}
                />
              </div>
            ) : (
              <span className='font-semibold text-fg'>{formatRegionDisplay(countryCode, city, locale)}</span>
            )}
          </Field>

          <Field label='시간대' anno='profile:3' saved={false}>
            {editing ? (
              <div className='w-full max-w-xs'>
                <TimeZoneField
                  annotation='3'
                  value={draftZone}
                  onChange={setDraftZone}
                  locale={locale}
                  hideLabel
                  size='md'
                  prioritizeCountries
                />
              </div>
            ) : (
              <span className='font-semibold text-fg'>{zoneName(timeZone, locale) ?? timeZone}</span>
            )}
          </Field>
        </dl>
        {editing && (
          <div className='flex justify-end gap-2 border-t border-border px-6 py-3'>
            <Button size='sm' variant='tertiary' onClick={() => setEditing(false)}>
              취소
            </Button>
            <Button size='sm' onClick={saveProfile} disabled={profileBlocked}>
              저장
            </Button>
          </div>
        )}
      </section>

      <section
        aria-label={locale === 'ko' ? '디스코드 및 마케팅 수신 설정' : 'Discord and marketing preferences'}
        data-clarity-mask='true'
        className='card mt-4'
      >
        <dl className='divide-y divide-border type-body-sm'>
          <Field label='디스코드' anno='profile:4' saved={savedRow === 'discord'}>
            <div className='min-w-0 flex-1'>
              <div className='flex flex-wrap items-center gap-2'>
              {discord ? (
                <>
                  <span className='truncate font-semibold text-fg'>@{discord.handle}</span>
                  <Button size='sm' variant='tertiary' onClick={disconnectDiscord}>
                    연결 해제
                  </Button>
                </>
              ) : (
                <>
                  <span className='text-fg-muted'>연결 안 됨</span>
                  <Button size='sm' variant='secondary' onClick={openConnectModal} loading={linking}>
                    연결하기
                  </Button>
                </>
              )}
              </div>
              {(!discord || editing) && (
                <p className='mt-1.5 break-keep type-body-sm text-fg-secondary'>
                  {discord ? LINKED_DISCORD_NICKNAME_NOTICE[locale] : DISCORD_NICKNAME_NOTICE[locale]}
                </p>
              )}
              {discordError && <p data-anno='profile:4-2' role='alert' className='mt-3 type-body-sm text-error-700'>{discordError}</p>}
              {disconnectBlocked && (
                <div data-anno='profile:4-1' className='mt-3 rounded-control bg-error-50 p-3 type-body-sm'>
                  {/*
                    첫 줄(「해제할 수 없어요」)은 뺀다 — 눌렀는데 안 됐다는 건 화면이 이미 말한다.
                    남길 것은 **그래서 무엇을 해야 하는가**다.
                    **「캡틴」이라고 부른다** — 스터디마다 배정된 운영진이라는 개념이 아직 없고,
                    참여 중단은 백오피스에서만 되는데 백오피스는 캡틴만 들어온다. 화면에서 사람을
                    가리킬 때는 역할 이름(캡틴 · 네비게이터 · 크루)으로 적는다.
                  */}
                  <p role='alert' className='leading-relaxed text-error-700'>
                    참여 중인 모든 스터디의 참여를 중단한 뒤 다시 시도해 주세요.
                    <br />참여 중단은 캡틴에게 문의해 주세요.
                  </p>
                  <Link href={`/proto/core/${locale}/my/joined`} className='mt-2 inline-flex min-h-9 items-center font-semibold text-fg underline underline-offset-4'>
                    내 스터디 확인하기
                  </Link>
                </div>
              )}
            </div>
          </Field>

          {/*
            가입 때 받는 선택 동의라 끄고 켜는 길이 있어야 한다. 가입 화면에만 두면 바꿀 수 없다.
            가입 완료·탈퇴 안내는 이 값과 무관하게 나간다.
          */}
          {/* 체크박스는 **상태가 곧 결과**다 — 켜졌는지 꺼졌는지가 보이므로 「저장됨」이 할 말이 없다 */}
          <Field label='마케팅 수신' anno='profile:5' saved={false}>
            <Checkbox
              label='스터디 소식과 행사 안내를 이메일로 받기'
              checked={marketing}
              onChange={(ev) => changeMarketing(ev.target.checked)}
            />
          </Field>
        </dl>
      </section>

      <Modal
        open={connectModalOpen}
        onClose={closeConnectModal}
        title={locale === 'ko' ? '디스코드 연결' : 'Connect Discord'}
        footer={
          <>
            <Button variant='secondary' onClick={closeConnectModal}>
              {locale === 'ko' ? '취소' : 'Cancel'}
            </Button>
            <Button
              disabled={!connectAgreed}
              loading={linking}
              leadingIcon={<MessageCircle size={16} />}
              onClick={connectDiscord}
            >
              {locale === 'ko' ? '디스코드 연결하기' : 'Connect Discord'}
            </Button>
          </>
        }
      >
        <div className='flex flex-col gap-3 py-2'>
          {discordError && (
            <p role='alert' className='type-body-sm text-error-700'>
              {discordError}
            </p>
          )}
          <p className='type-body-sm text-fg-secondary'>
            {locale === 'ko'
              ? '스터디는 디스코드에서 진행됩니다. 연결 전에 아래 내용을 확인해 주세요.'
              : 'Studies run on Discord. Please review the agreement below before connecting.'}
          </p>
          <DiscordTransferConsentRow
            id='my-discord-transfer-consent'
            locale={locale}
            agreed={connectAgreed}
            onChange={setConnectAgreed}
            disabled={linking}
          />
        </div>
      </Modal>

      {/* 찾을 수 있되 눈에 띄지 않게 — 카드 안 한 줄을 통째로 내주면 링크 하나에 무게가 실린다 */}
      <div className='mt-3 px-1'>
        <Link
          data-anno='profile:7'
          href={`/proto/core/${locale}/my/leave`}
          className='type-label-sm text-fg-muted underline-offset-4 hover:text-fg-secondary hover:underline'
        >
          회원 탈퇴
        </Link>
      </div>

      <MyEventsSummary locale={locale} />
    </div>
  );
}

/** 내 정보 한 줄 — 이름은 왼쪽 고정 폭, 값과 동작은 오른쪽. */
function Field({
  label,
  anno,
  saved,
  children,
}: {
  label: string;
  anno: string;
  saved: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className='flex min-h-14 flex-col gap-2 px-6 py-3 sm:flex-row sm:items-center sm:gap-0'>
      {/* 이름 칸은 고정 폭 — 값이 이름 바로 옆에서 시작해 한 줄로 읽힌다 */}
      <dt className='shrink-0 whitespace-nowrap font-medium text-fg-secondary sm:w-28'>{label}</dt>
      <dd data-anno={anno} className='flex min-w-0 flex-1 items-center gap-2'>
        {children}
        {/* 저장 표시는 줄 끝 — 값 옆에 두면 값이 밀려 움직인다 */}
        <span className='ml-auto shrink-0'>
          <Saved show={saved} />
        </span>
      </dd>
    </div>
  );
}

/** 저장 직후 잠깐 뜨는 표시 — 즉시 저장되는 줄이 정말 저장됐는지 알 수 있게 */
function Saved({ show }: { show: boolean }) {
  return (
    <span
      aria-live='polite'
      className={`inline-flex items-center gap-0.5 type-label-sm text-success-700 transition-opacity duration-300 ${
        show ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {show && (
        <>
          <Check size={12} strokeWidth={3} /> 저장됨
        </>
      )}
    </span>
  );
}
