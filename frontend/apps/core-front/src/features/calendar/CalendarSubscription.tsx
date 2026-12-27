'use client';

import type { Locale } from '@studyclub/types';
import { Button, Modal } from '@studyclub/ui';
import { CalendarDays, CheckCircle2, CircleAlert, LoaderCircle } from 'lucide-react';

import type { CalendarConnection } from './response-schema';
import { useCalendarSubscription } from './use-calendar-subscription';

/** 연동 전 · 연동 중 요약 상자의 두 줄. 개수와 이름은 서버 응답 그대로 쓴다 */
export function calendarSummary(connection: CalendarConnection, locale: Locale, connected: boolean) {
  const en = locale === 'en';
  const count = connection.studyCount;
  const studyLabel = en ? `${count} ${count === 1 ? 'study' : 'studies'}` : `스터디 ${count}개`;
  if (connected) {
    const names = connection.studies.slice(0, 2).map((study) => study.title);
    const remaining = count - names.length;
    return {
      title: en ? `${studyLabel} connected` : `${studyLabel} 연동 중`,
      detail: names.join(', ') + (remaining > 0 ? (en ? ` and ${remaining} more` : ` 외 ${remaining}개`) : ''),
    };
  }
  const sessions = connection.meetingCount;
  return {
    title: en ? `${studyLabel} to connect` : `연동할 ${studyLabel}`,
    detail: en
      ? `${sessions} ${sessions === 1 ? 'event' : 'events'} will appear on your calendar`
      : `캘린더에 표시될 일정 ${sessions}개`,
  };
}

export function CalendarSubscription({ locale, accountId }: { locale: Locale; accountId: number | undefined }) {
  const calendar = useCalendarSubscription(accountId);
  const { screen, connection, actions } = calendar;
  const en = locale === 'en';
  const title = en ? 'Connect Google Calendar' : '구글 캘린더 연동';
  const review = screen === 'review';
  const connected = screen === 'connected';
  const summary = connection && (review || connected) ? calendarSummary(connection, locale, connected) : null;
  const deniedNote = calendar.denied && (review || screen === 'revoked') && (
    <p role='status' className='mt-2 break-keep type-body-sm text-fg-secondary'>
      {en ? 'To connect your calendar, allow access when Google asks.' : '캘린더를 연동하려면 Google에서 권한을 허용해 주세요.'}
    </p>
  );

  return (
    <>
      <Button variant='secondary' size='sm' leadingIcon={<CalendarDays />} onClick={calendar.show}>
        {title}
      </Button>
      <Modal open={calendar.open} onClose={calendar.close} title={title} size='lg'>
        {screen === 'loading' && (
          <p role='status' className='type-body-sm text-fg-muted'>
            {en ? 'Loading…' : '불러오는 중…'}
          </p>
        )}
        {screen === 'loadError' && (
          <>
            <p role='alert' className='type-body-sm text-fg-secondary'>
              {en ? 'Couldn’t load your calendar connection. Try again in a moment.' : '연동 상태를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'}
            </p>
            <Button className='mt-5 w-full' onClick={calendar.reload}>
              {en ? 'Try again' : '다시 시도'}
            </Button>
          </>
        )}
        {summary && connection && (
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
            {connected && connection.googleEmail && (
              <p className='mt-3 type-label-sm text-fg-secondary'>
                {en ? 'Connected account' : '연동 계정'} · <span data-clarity-mask='true'>{connection.googleEmail}</span>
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
            {deniedNote}
            {connected && actions.disconnect && (
              <Button className='mt-5 w-full' variant='destructive' onClick={calendar.disconnect}>
                {en ? 'Disconnect' : '연동 해제'}
              </Button>
            )}
            {review && (actions.connect || calendar.retryingConnect) && (
              <Button className='mt-5 w-full' loading={calendar.authorizing} onClick={calendar.connect}>
                {en ? 'Connect' : '연동하기'}
              </Button>
            )}
          </>
        )}
        {screen === 'revoked' && (
          <>
            <div role='status'>
              <p className='flex items-center gap-2 type-title-md'>
                <CircleAlert size={20} className='shrink-0 text-warning-700' aria-hidden='true' />
                {en ? 'Your Google Calendar connection was lost.' : 'Google 캘린더 연결이 끊어졌어요.'}
              </p>
              <p className='mt-2 break-keep type-body-sm text-fg-secondary'>
                {en ? 'Reconnect to keep your study schedule up to date.' : '스터디 일정을 계속 반영하려면 다시 연동해 주세요.'}
              </p>
            </div>
            {deniedNote}
            {actions.connect && (
              <Button className='mt-5 w-full' loading={calendar.authorizing} onClick={calendar.connect}>
                {en ? 'Reconnect' : '다시 연동하기'}
              </Button>
            )}
          </>
        )}
        {(screen === 'pending' || screen === 'disconnecting') && (
          <>
            <div role='status'>
              <p className='flex items-center gap-2 type-title-md'>
                <LoaderCircle
                  size={20}
                  className='shrink-0 text-primary-700 motion-safe:animate-spin'
                  aria-hidden='true'
                />
                {screen === 'disconnecting'
                  ? en
                    ? 'Disconnecting your calendar'
                    : '캘린더 연동을 해제하고 있어요'
                  : en
                    ? 'Connecting your calendar'
                    : '캘린더를 연동하고 있어요'}
              </p>
              <p className='mt-2 break-keep type-body-sm text-fg-secondary'>
                {screen === 'disconnecting'
                  ? en
                    ? 'Please wait a moment.'
                    : '잠시만 기다려 주세요.'
                  : en
                    ? 'We’re adding your study sessions to Google Calendar. This will continue even if you close this window.'
                    : '스터디 일정을 구글 캘린더에 등록하고 있어요. 창을 닫아도 계속 진행돼요.'}
              </p>
            </div>
            {screen === 'disconnecting' ? (
              <Button className='mt-5 w-full' variant='destructive' disabled>
                {en ? 'Disconnecting…' : '해제 중…'}
              </Button>
            ) : (
              <Button className='mt-5 w-full' onClick={calendar.close}>
                {en ? 'Close' : '닫기'}
              </Button>
            )}
          </>
        )}
        {(screen === 'failed' || screen === 'connectError') && (
          <>
            <div role='alert'>
              <p className='flex items-center gap-2 type-title-md'>
                <CircleAlert size={20} className='shrink-0 text-error-700' aria-hidden='true' />
                {en ? 'Couldn’t connect your calendar' : '캘린더를 연동하지 못했어요'}
              </p>
              <p className='mt-2 type-body-sm text-fg-secondary'>
                {en ? 'Please try again in a moment.' : '잠시 후 다시 시도해 주세요.'}
              </p>
            </div>
            {(screen === 'connectError' || actions.retry) && (
              <Button className='mt-5 w-full' onClick={calendar.retryConnect}>
                {en ? 'Try again' : '다시 시도'}
              </Button>
            )}
          </>
        )}
        {(screen === 'disconnectUnconfirmed' || screen === 'disconnectError') && (
          <>
            <div role='alert'>
              <p className='flex items-center gap-2 type-title-md'>
                <CircleAlert size={20} className='shrink-0 text-error-700' aria-hidden='true' />
                {en ? 'Couldn’t disconnect your calendar' : '캘린더 연동을 해제하지 못했어요'}
              </p>
              <p className='mt-2 type-body-sm text-fg-secondary'>
                {screen === 'disconnectUnconfirmed'
                  ? en
                    ? 'We couldn’t confirm whether disconnection finished. Try again in a moment.'
                    : '연동 해제를 완료했는지 확인하지 못했어요. 잠시 후 다시 시도해 주세요.'
                  : en
                    ? 'Your calendar is still connected. Try again in a moment.'
                    : '현재 연동은 유지돼요. 잠시 후 다시 시도해 주세요.'}
              </p>
            </div>
            {(screen === 'disconnectError' || actions.disconnect) && (
              <Button className='mt-5 w-full' variant='destructive' onClick={calendar.disconnect}>
                {en ? 'Try again' : '다시 시도'}
              </Button>
            )}
          </>
        )}
        {(screen === 'connectedDone' || screen === 'disconnectedDone') && (
          <>
            <div role='status'>
              <p className='flex items-center gap-2 type-title-md'>
                <CheckCircle2 size={20} className='shrink-0 text-success-700' aria-hidden='true' />
                {screen === 'disconnectedDone'
                  ? en
                    ? 'Calendar disconnected'
                    : '캘린더 연동을 해제했어요'
                  : calendar.reconnectedDone
                    ? en
                      ? 'Your “StudyClub” calendar is connected again'
                      : '‘StudyClub’ 캘린더를 다시 연동했어요'
                    : en
                      ? 'Your “StudyClub” calendar has been added'
                      : '‘StudyClub’ 캘린더를 추가했어요'}
              </p>
              <p className='mt-2 type-body-sm text-fg-secondary'>
                {screen === 'disconnectedDone'
                  ? en
                    ? 'Your existing events are still in Google Calendar.'
                    : '이미 추가된 일정은 구글 캘린더에 남아 있어요.'
                  : en
                    ? 'Find your study sessions in “StudyClub” in Google Calendar.'
                    : '구글 캘린더에서 ‘StudyClub’을 선택하면 내 분반 일정을 볼 수 있어요.'}
              </p>
            </div>
            <Button className='mt-5 w-full' onClick={calendar.close}>
              {en ? 'Done' : '확인'}
            </Button>
          </>
        )}
      </Modal>
    </>
  );
}
