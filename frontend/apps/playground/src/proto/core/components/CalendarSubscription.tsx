'use client';

import { useSearchParams } from 'next/navigation';
import { useState } from 'react';

import { calendarSummary } from '@core/lib/calendar';
import type { Locale, Study } from '@studyclub/types';
import { Button, Modal, Select } from '@studyclub/ui';
import { CalendarDays, CheckCircle2, CircleAlert, LoaderCircle } from 'lucide-react';

const screenLabels = {
  review: { ko: '연동 전', en: 'Before connection' },
  cancelled: { ko: '동의 창 닫음', en: 'Consent window closed' },
  denied: { ko: '권한 거절', en: 'Permission denied' },
  pending: { ko: '연동 처리 중', en: 'Connection in progress' },
  error: { ko: '연동 실패', en: 'Connection failed' },
  success: { ko: '연동 완료', en: 'Connection complete' },
  connected: { ko: '연동 중 · 해제 안내', en: 'Connected · disconnect options' },
  revoked: { ko: '연동 후 권한 취소', en: 'Access revoked after connection' },
  disconnecting: { ko: '해제 처리 중', en: 'Disconnection in progress' },
  disconnectError: { ko: '연동 해제 실패', en: 'Disconnect failed' },
  disconnected: { ko: '연동 해제 완료', en: 'Disconnect complete' },
  reconnected: { ko: '재연동 완료', en: 'Reconnected' },
} as const;

type CalendarExample = keyof typeof screenLabels;
type Step = CalendarExample | 'closed';
type CalendarProps = { studies: Study[]; locale: Locale };
type Subscription = 'new' | 'pending' | 'connected' | 'revoked' | 'disconnecting' | 'disconnected';

const subscriptionByExample: Record<CalendarExample, Subscription> = {
  review: 'new',
  cancelled: 'new',
  denied: 'new',
  pending: 'pending',
  error: 'new',
  success: 'connected',
  connected: 'connected',
  revoked: 'revoked',
  disconnecting: 'disconnecting',
  disconnectError: 'connected',
  disconnected: 'disconnected',
  reconnected: 'connected',
};

function isCalendarExample(value: string | null): value is CalendarExample {
  return value !== null && Object.hasOwn(screenLabels, value);
}

export function CalendarSubscription(props: CalendarProps) {
  const value = useSearchParams().get('calendarExample');
  const example = isCalendarExample(value) ? value : null;
  return <CalendarDialog key={example} {...props} example={example} />;
}

function CalendarDialog({ studies, locale, example }: CalendarProps & { example: CalendarExample | null }) {
  const [step, setStep] = useState<Step>(example ?? 'closed');
  const [subscription, setSubscription] = useState<Subscription>(subscriptionByExample[example ?? 'review']);
  const en = locale === 'en';
  const title = en ? 'Connect Google Calendar' : '구글 캘린더 연동';
  const connected = step === 'connected';
  const review = step === 'review' || step === 'denied' || step === 'cancelled';
  const failed = step === 'error' || step === 'disconnectError';
  const summary = review || connected ? calendarSummary(studies, locale, connected) : null;

  function open() {
    setStep(subscription === 'new' || subscription === 'disconnected' ? 'review' : subscription);
  }

  function connect() {
    setStep(subscription === 'new' ? 'success' : 'reconnected');
    setSubscription('connected');
  }

  function disconnect() {
    setStep('disconnecting');
    setSubscription('disconnecting');
  }

  return (
    <>
      <Button data-anno='1-2' variant='secondary' size='sm' leadingIcon={<CalendarDays />} onClick={open}>
        {title}
      </Button>
      <Modal
        open={step !== 'closed'}
        onClose={() => setStep('closed')}
        title={title}
        size='lg'
        className='pb-[var(--proto-dock)] sm:mx-4 sm:pb-0'
      >
        {step !== 'closed' && (
          <div className='mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3'>
            <label htmlFor='calendar-preview-state' className='type-label-sm text-fg-muted'>
              {en ? 'Preview state' : '미리보기 상태'}
            </label>
            <Select
              id='calendar-preview-state'
              size='sm'
              value={step}
              onChange={(event) => {
                const value = event.currentTarget.value;
                if (isCalendarExample(value)) {
                  setStep(value);
                  setSubscription(subscriptionByExample[value]);
                }
              }}
            >
              {Object.entries(screenLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label[locale]}
                </option>
              ))}
            </Select>
          </div>
        )}
        {summary && (
          <>
            <div className='flex items-center gap-3 rounded-card bg-surface-1 p-3'>
              <span className='grid size-10 shrink-0 place-items-center rounded-control bg-brand-subtle text-primary-700'>
                <CalendarDays size={20} aria-hidden='true' />
              </span>
              <div className='min-w-0 flex-1'>
                <p className='type-label-lg text-fg'>{summary.title}</p>
                {summary.detail && (
                  <p className='mt-0.5 break-words type-label-sm text-fg-secondary'>{summary.detail}</p>
                )}
              </div>
            </div>
            {connected && (
              <p className='mt-3 type-label-sm text-fg-secondary'>
                {en ? 'Connected account' : '연동 계정'} · study@example.com
              </p>
            )}
            <p className='mt-4 break-keep type-body-sm text-fg-secondary'>
              {connected
                ? en
                  ? 'Events already added will stay in Google Calendar. New sessions and time changes will no longer be synced.'
                  : '이미 추가된 일정은 구글 캘린더에 남아요. 앞으로 추가되는 회차나 시간 변경은 반영되지 않아요.'
                : en
                  ? 'You’ll find sessions from all your study groups in the “StudyClub” calendar in Google Calendar.'
                  : '연동하면 구글 캘린더의 ‘StudyClub’에서 참여 중인 모든 스터디의 내 분반 일정을 볼 수 있어요.'}
            </p>
            {step === 'denied' && (
              <p role='status' className='mt-2 break-keep type-body-sm text-fg-secondary'>
                {en
                  ? 'To connect your calendar, allow access when Google asks.'
                  : '캘린더를 연동하려면 Google에서 권한을 허용해 주세요.'}
              </p>
            )}
            {connected && (
              <Button className='mt-5 w-full' variant='destructive' onClick={disconnect}>
                {en ? 'Disconnect' : '연동 해제'}
              </Button>
            )}
          </>
        )}
        {step === 'revoked' && (
          <>
            <div role='status'>
              <p className='flex items-center gap-2 type-title-md'>
                <CircleAlert size={20} className='shrink-0 text-warning-700' aria-hidden='true' />
                {en ? 'Your Google Calendar connection was lost.' : 'Google 캘린더 연결이 끊어졌어요.'}
              </p>
              <p className='mt-2 break-keep type-body-sm text-fg-secondary'>
                {en
                  ? 'Reconnect to keep your study schedule up to date.'
                  : '스터디 일정을 계속 반영하려면 다시 연동해 주세요.'}
              </p>
            </div>
            <Button className='mt-5 w-full' onClick={connect}>
              {en ? 'Reconnect' : '다시 연동하기'}
            </Button>
          </>
        )}
        {(step === 'pending' || step === 'disconnecting') && (
          <>
            <div role='status'>
              <p className='flex items-center gap-2 type-title-md'>
                <LoaderCircle
                  size={20}
                  className='shrink-0 text-primary-700 motion-safe:animate-spin'
                  aria-hidden='true'
                />
                {step === 'disconnecting'
                  ? en
                    ? 'Disconnecting your calendar'
                    : '캘린더 연동을 해제하고 있어요'
                  : en
                    ? 'Connecting your calendar'
                    : '캘린더를 연동하고 있어요'}
              </p>
              <p className='mt-2 break-keep type-body-sm text-fg-secondary'>
                {step === 'disconnecting'
                  ? en
                    ? 'Please wait a moment.'
                    : '잠시만 기다려 주세요.'
                  : en
                    ? 'We’re adding your study sessions to Google Calendar. This will continue even if you close this window.'
                    : '스터디 일정을 구글 캘린더에 등록하고 있어요. 창을 닫아도 계속 진행돼요.'}
              </p>
            </div>
            <Button
              className='mt-5 w-full'
              variant={step === 'disconnecting' ? 'destructive' : 'primary'}
              disabled={step === 'disconnecting'}
              onClick={() => setStep('closed')}
            >
              {step === 'disconnecting' ? (en ? 'Disconnecting…' : '해제 중…') : en ? 'Close' : '닫기'}
            </Button>
          </>
        )}
        {failed && (
          <div role='alert'>
            <p className='flex items-center gap-2 type-title-md'>
              <CircleAlert size={20} className='shrink-0 text-error-700' aria-hidden='true' />
              {step === 'disconnectError'
                ? en
                  ? 'Couldn’t disconnect your calendar'
                  : '캘린더 연동을 해제하지 못했어요'
                : en
                  ? 'Couldn’t connect your calendar'
                  : '캘린더를 연동하지 못했어요'}
            </p>
            <p className='mt-2 type-body-sm text-fg-secondary'>
              {step === 'disconnectError'
                ? en
                  ? 'Your calendar is still connected. Try again in a moment.'
                  : '현재 연동은 유지돼요. 잠시 후 다시 시도해 주세요.'
                : en
                  ? 'Please try again in a moment.'
                  : '잠시 후 다시 시도해 주세요.'}
            </p>
          </div>
        )}
        {review && (
          <Button className='mt-5 w-full' onClick={connect}>
            {en ? 'Connect' : '연동하기'}
          </Button>
        )}
        {failed && (
          <Button
            className='mt-5 w-full'
            variant={step === 'disconnectError' ? 'destructive' : 'primary'}
            onClick={() => (step === 'disconnectError' ? disconnect() : setStep('review'))}
          >
            {en ? 'Try again' : '다시 시도'}
          </Button>
        )}
        {(step === 'success' || step === 'disconnected' || step === 'reconnected') && (
          <>
            <div role='status'>
              <p className='flex items-center gap-2 type-title-md'>
                <CheckCircle2 size={20} className='shrink-0 text-success-700' aria-hidden='true' />
                {step === 'disconnected'
                  ? en
                    ? 'Calendar disconnected'
                    : '캘린더 연동을 해제했어요'
                  : step === 'reconnected'
                    ? en
                      ? 'Your “StudyClub” calendar is connected again'
                      : '‘StudyClub’ 캘린더를 다시 연동했어요'
                    : en
                      ? 'Your “StudyClub” calendar has been added'
                      : '‘StudyClub’ 캘린더를 추가했어요'}
              </p>
              <p className='mt-2 type-body-sm text-fg-secondary'>
                {step === 'disconnected'
                  ? en
                    ? 'Your existing events are still in Google Calendar.'
                    : '이미 추가된 일정은 구글 캘린더에 남아 있어요.'
                  : en
                    ? 'Find your study sessions in “StudyClub” in Google Calendar.'
                    : '구글 캘린더에서 ‘StudyClub’을 선택하면 내 분반 일정을 볼 수 있어요.'}
              </p>
            </div>
            <Button className='mt-5 w-full' onClick={() => setStep('closed')}>
              {en ? 'Done' : '확인'}
            </Button>
          </>
        )}
      </Modal>
    </>
  );
}
