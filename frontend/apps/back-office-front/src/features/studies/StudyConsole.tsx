'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from 'react';

import { Badge, Button, Modal, Tabs } from '@studyclub/ui';
import { formattedTimeLabel } from '@studyclub/utils';
import { useIsMutating } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Lock } from 'lucide-react';

import { CopyStudyButton } from './CopyStudyButton';
import { ZoneValue } from '@/components/ZoneValue';
import { ApplicationFormTab } from '@/features/application-form/ApplicationFormTab';
import { useApplicationForm } from '@/features/application-form/queries';
import { ApplicationResultsTab } from '@/features/application-results/ApplicationResultsTab';
import { useStudyAttendanceRate } from '@/features/attendance/api';
import { AttendanceTab } from '@/features/attendance/AttendanceTab';
import { ClubAttendanceTab } from '@/features/attendance/ClubAttendanceTab';
import { RetroTab } from '@/features/meeting-retro/RetroTab';
import { useMemberNotificationRead } from '@/features/notifications/member-read';
import { DiscardGroupChangesDialog } from '@/features/participants/DiscardGroupChangesDialog';
import { ParticipantsTab } from '@/features/participants/ParticipantsTab';
import { participantKeys, useParticipants } from '@/features/participants/queries';
import { ScheduleTab } from '@/features/schedule/ScheduleTab';
import { closeBlockedReason, CloseStudyButton } from '@/features/studies/CloseStudyButton';
import { endAtToLastDay } from '@/features/studies/form-schema';
import { useStudiesListHref } from '@/features/studies/list-return';
import { NextCohortButton } from '@/features/studies/NextCohortButton';
import { publishBlockedReason, PublishButton } from '@/features/studies/PublishButton';
import { PublishConfirmDialog, type PublishTarget } from '@/features/studies/PublishConfirmDialog';
import { RecruitmentControl } from '@/features/studies/RecruitmentControl';
import { canControlRecruitment, STAGE_LABEL, STAGE_TONE, stageOf } from '@/features/studies/study-stage';
import { StudyInfoTab } from '@/features/studies/StudyInfoTab';
import { CATEGORY_OPTIONS, type ApiStudyDetail } from '@/features/studies/types';
import { useDisplayTimeZone } from '@/lib/use-display-timezone';
import { useUrlState } from '@/lib/use-url-state';

const TABS = [
  { key: 'info', label: '정보' },
  { key: 'form', label: '신청 폼' },
  { key: 'results', label: '신청 결과' },
  { key: 'crew', label: '신청자' },
  { key: 'schedule', label: '일정' },
  { key: 'attendance', label: '출석' },
  // 사용자 사이트 스터디 일정의 탭(일정 · 출석 · 회고)은 백오피스에도 둔다
  { key: 'retro', label: '회고' },
] as const;

const TAB_DEFAULTS = { tab: 'info' };
const TAB_ALLOWED = { tab: TABS.map(({ key }) => key) };

type TabKey = (typeof TABS)[number]['key'];

/** 나가기 전 확인 창의 문구 — 고친 것이 있는 탭마다. */
const LEAVE_COPY: Partial<Record<TabKey, string>> = {
  info: '저장하지 않은 스터디 정보 변경이 사라집니다.',
  form: '저장하지 않은 신청 폼 변경이 사라집니다.',
  schedule: '저장을 누르지 않으면 고친 일정·규칙이 사라집니다.',
  attendance: '저장을 누르지 않으면 고친 출석이 사라집니다. 나가기 전에 저장하세요.',
};

const categoryLabel = (code: string) => CATEGORY_OPTIONS.find((c) => c.value === code)?.label ?? code;

export function StudyConsole({
  detail,
  detailRefreshFailed = false,
}: {
  detail: ApiStudyDetail;
  detailRefreshFailed?: boolean;
}) {
  const [{ tab: urlTab }, setUrl] = useUrlState(TAB_DEFAULTS, TAB_ALLOWED);
  // 클럽 기수는 날마다 회차가 저절로 있어 일정 탭이 없다 — 출석 탭의 날짜 판이 그 달 전체다 (ST-043)
  const club = detail.studyKind === 'CLUB';
  const tabs = club ? TABS.filter((tb) => tb.key !== 'schedule') : TABS;
  const tab = club && urlTab === 'schedule' ? 'attendance' : urlTab;
  // 클럽의 마지막 진행일은 서울 날짜다 — 서버의 endDate 는 헤더 시간대로 온다
  const endDate = club ? endAtToLastDay(detail.endAt, 'Asia/Seoul') : detail.endDate;
  const setTab = useCallback((key: TabKey) => setUrl({ tab: key }, { reset: true }), [setUrl]);
  const [pendingParticipantAction, setPendingParticipantAction] = useState<(() => void) | null>(null);
  const [dirtyEditor, setDirtyEditor] = useState(false);
  const [editorVersion, setEditorVersion] = useState(0);
  const [savingForm, setSavingForm] = useState(false);
  /** 작성 중 스터디는 신청 폼을 저장할 때마다 공개를 권한다. */
  const [publishPrompt, setPublishPrompt] = useState<PublishTarget | null>(null);
  const [dirtyParticipants, setDirtyParticipants] = useState(false);
  const savingParticipants = useIsMutating({ mutationKey: participantKeys.assignments(detail.id) }) > 0;
  const router = useRouter();
  // 보고 있는 탭(일정 · 출석)의 저장 전 고침. 탭 · 반 · 링크를 누르면 나가기 전에 한 번 묻는다
  const [dirty, setDirty] = useState(false);
  // 고른 반 — 일정 · 출석 · 회고 탭이 같이 쓴다. 비면 첫 반
  const [groupId, setGroupId] = useState('');
  const displayTz = useDisplayTimeZone();
  /** 출석 탭의 「회차 추가」로 넘어왔으면 일정 탭에서 회차 추가 창을 바로 연다. */
  const [addOnOpen, setAddOnOpen] = useState(false);
  const startedAdding = useCallback(() => setAddOnOpen(false), []);
  const [leaving, setLeaving] = useState(false);
  const pendingLeave = useRef<(() => void) | null>(null);
  /** 뒤로가기를 붙잡으려고 쌓아 둔 같은 주소의 기록 칸이 지금 맨 위에 있는가. */
  const guardEntry = useRef(false);
  /** 새로고침 · 창 닫기 · 페이지 밖 이동 때 브라우저가 물을까. 「나가기」를 고르면 바로 끈다 — 두 번 묻지 않게. */
  const unloadGuard = useRef(false);
  // 비공개 스터디가 질문 없는 신청 폼 탭에서 나가면 알린다 — 질문이 없으면 서버가 공개를 막는다
  const formQuery = useApplicationForm(detail.id);
  const formMissing = tab === 'form' && detail.status === 'DRAFT' && formQuery.data?.questions.length === 0;
  /** 확인 창에서 「나가기」를 누른 탭 — 비동기 이동이 끝날 때까지 history guard 가 다시 붙잡지 않게 한다. */
  const [confirmedTab, setConfirmedTab] = useState<string | null>(null);
  if (confirmedTab !== null && confirmedTab !== tab) {
    setConfirmedTab(null);
  }
  /** 나가기 전에 물어야 하는가. */
  const blocking = confirmedTab !== tab && (dirty || formMissing);
  useEffect(() => {
    unloadGuard.current = blocking;
  }, [blocking]);
  useEffect(() => {
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (!unloadGuard.current) return;
      e.preventDefault();
      e.returnValue = '';
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  /** 저장하지 않은 고침이 있으면 확인 창을 띄우고, 없으면 바로 간다. */
  function guard(go: () => void) {
    if (!blocking) {
      go();
      return;
    }
    pendingLeave.current = go;
    setLeaving(true);
  }

  function confirmLeave() {
    const go = pendingLeave.current;
    pendingLeave.current = null;
    unloadGuard.current = false;
    setConfirmedTab(tab);
    setLeaving(false);
    setDirty(false);
    go?.();
    // 뒤로가기용 기록 칸은 이동이 갈아 끼우게 둔다 — 여기서 걷으면 탭 이동이 되돌아간다
    guardEntry.current = false;
  }

  // 옆 메뉴 · 목록 링크도 같은 확인을 거친다. 새 창 · 수정키 클릭은 그대로 둔다
  useEffect(() => {
    if (!blocking) return;
    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      const el = (e.target as Element | null)?.closest?.('a[href]');
      if (!(el instanceof HTMLAnchorElement) || el.target === '_blank' || el.hasAttribute('download')) return;
      const href = el.getAttribute('href');
      if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) return;
      const url = new URL(href, window.location.href);
      if (url.origin === window.location.origin && url.pathname === window.location.pathname) return;
      e.preventDefault();
      e.stopPropagation();
      pendingLeave.current = () => {
        // 뒤로가기용 기록 칸이 남아 있으면 그 칸을 새 주소로 갈아 끼운다 — 나간 뒤 뒤로가기 한 번에 이 화면으로 온다
        const replace = guardEntry.current;
        guardEntry.current = false;
        if (url.origin !== window.location.origin) {
          if (replace) window.location.replace(url.href);
          else window.location.assign(url.href);
          return;
        }
        const path = `${url.pathname}${url.search}${url.hash}`;
        if (replace) router.replace(path);
        else router.push(path);
      };
      setLeaving(true);
    }
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [blocking, router]);

  // 브라우저 뒤로가기도 같은 확인을 거친다. 저장 전 고침이 생기면 같은 주소의 기록 칸을 하나 더 쌓아 두고,
  // 뒤로가기가 그 칸을 지우면(화면은 그대로) 묻는다. Next 라우터가 읽는 history.state 를 그대로 복사해야
  // 라우터가 낯선 기록으로 보고 새로고침하지 않는다.
  useEffect(() => {
    if (!blocking || leaving) return;
    if (!guardEntry.current) {
      window.history.pushState(window.history.state, '', window.location.href);
      guardEntry.current = true;
    }
    function onPopState() {
      guardEntry.current = false;
      pendingLeave.current = () => window.history.back();
      setLeaving(true);
    }
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [blocking, leaving]);

  // 저장하거나 고침을 버려 깨끗해졌으면 쌓아 둔 기록 칸을 걷는다 — 남겨 두면 뒤로가기를 두 번 눌러야 나간다
  useEffect(() => {
    if (blocking || !guardEntry.current) return;
    guardEntry.current = false;
    window.history.back();
  }, [blocking]);

  const participantQuery = useParticipants(detail.id, tab === 'crew');
  // 캐시 재조회 중에도 isSuccess가 참일 수 있고, 명단이 null이면 권한 없음 화면이다.
  useMemberNotificationRead(
    tab === 'crew' &&
      participantQuery.isSuccess &&
      participantQuery.fetchStatus === 'idle' &&
      participantQuery.data?.studyId === detail.id,
  );
  const participantCount = participantQuery.data?.participantCount;
  // 모든 반을 합친 출석률 — 서버가 출석 탭과 같은 산식으로 계산한다(specs/attendance 「스터디 출석률 요약」)
  const attendanceRate = useStudyAttendanceRate(detail.id).data;
  const open = detail.recruitStatus === 'RECRUITING';
  const stage = stageOf(detail);
  const deadline = detail.recruitDeadlineFormatted ? formattedTimeLabel(detail.recruitDeadlineFormatted) : null;
  // 목록에 걸어 둔 필터 · 페이지로 돌아간다
  const listHref = useStudiesListHref();
  const canCopy = detail.canCopy ?? (detail.studyKind === 'STUDY' && ['ENDED', 'CLOSED'].includes(detail.status));
  const publishReasonId = useId();
  const closeReasonId = useId();
  const publishReason = publishBlockedReason(detail, formQuery);
  const closeReason = closeBlockedReason(detail);

  return (
    <div>
      <DiscardGroupChangesDialog
        open={pendingParticipantAction !== null}
        busy={savingParticipants}
        onClose={() => setPendingParticipantAction(null)}
        onConfirm={() => {
          if (savingParticipants) return;
          pendingParticipantAction?.();
          setPendingParticipantAction(null);
          setDirtyParticipants(false);
        }}
      />
      <Link
        href={listHref}
        className='inline-flex items-center gap-1.5 type-label-lg text-fg-secondary transition-colors hover:text-fg'
      >
        <ArrowLeft size={15} /> 스터디 관리
      </Link>

      <header className='mt-3 flex flex-wrap items-start justify-between gap-4'>
        <div className='min-w-0'>
          <div className='flex flex-wrap items-center gap-2'>
            <h1 className='type-headline-md'>{detail.title}</h1>
            {/* 스터디 상태와 모집 상태는 따로 본다 — 진행 중에도 모집중일 수 있다 (POL-0002) */}
            <Badge tone={STAGE_TONE[stage]} dot className='px-2.5 py-1 font-semibold'>
              {STAGE_LABEL[stage]}
            </Badge>
            {canControlRecruitment(stage) && (
              <>
                <Badge tone={open ? 'recruiting' : 'closed'} dot className='px-2.5 py-1 font-semibold'>
                  {open ? '모집중' : '모집 마감'}
                </Badge>
                {deadline && (
                  <span className='tnum type-label-sm text-fg-muted'>
                    <ZoneValue>~{deadline}</ZoneValue>
                  </span>
                )}
              </>
            )}
          </div>
          <p className='mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 type-body-sm text-fg-secondary'>
            <span>{categoryLabel(detail.category)}</span>
            <span className='text-fg-muted'>·</span>
            <span>{detail.studyKind === 'CLUB' ? '클럽' : '스터디'}</span>
          </p>
        </div>
        {/* 오른쪽은 동작만 — 버튼은 가로 1줄로 두고, 잠김 안내는 헤더 아래 안내 바로 모은다 */}
        <div className='ml-auto flex w-full shrink-0 flex-wrap items-center justify-end gap-2 sm:w-auto'>
          <PublishButton detail={detail} reasonId={publishReasonId} hideReason />
          {/* 기수를 잇는 것은 클럽뿐이다 — 스터디는 기수가 1개라 새 공고는 새 프로그램이다 */}
          {canCopy && (
            <CopyStudyButton
              detail={detail}
              guard={(open) => {
                if (savingParticipants || savingForm) return;
                const openCopy = () => {
                  if (dirty || dirtyParticipants) setTab('info');
                  if (dirtyEditor) setEditorVersion((version) => version + 1);
                  open();
                };
                if (dirtyParticipants) setPendingParticipantAction(() => openCopy);
                else if (dirtyEditor) {
                  pendingLeave.current = openCopy;
                  setLeaving(true);
                } else guard(openCopy);
              }}
            />
          )}
          <NextCohortButton detail={detail} onGoAttendance={() => guard(() => setTab('attendance'))} />
          <RecruitmentControl detail={detail} />
          <CloseStudyButton detail={detail} reasonId={closeReasonId} hideReason />
        </div>
      </header>

      {(publishReason || closeReason) && (
        <div
          role='note'
          aria-label='버튼 사용 조건 안내'
          className='mt-3 flex flex-col gap-1.5 rounded-card border border-border/80 bg-surface-raised px-4 py-2.5 type-label-sm'
        >
          {publishReason && (
            <div className='flex min-h-7 flex-wrap items-center justify-between gap-x-4 gap-y-1.5'>
              <div className='flex items-center gap-2 text-fg'>
                <Lock size={13} className='shrink-0 text-brand' aria-hidden='true' />
                <span className='shrink-0 font-semibold text-brand'>사이트 공개</span>
                <span className='text-fg-muted' aria-hidden='true'>
                  ·
                </span>
                <span id={publishReasonId}>{publishReason}</span>
              </div>
              {tab !== 'form' && (
                <Button
                  size='sm'
                  variant='tertiary'
                  trailingIcon={<ArrowRight size={13} />}
                  onClick={() => guard(() => setTab('form'))}
                  className='!h-7 shrink-0 !bg-brand/10 !px-2.5 !text-brand hover:!bg-brand/15'
                >
                  신청 폼 작성하기
                </Button>
              )}
            </div>
          )}
          {closeReason && (
            <div className='flex min-h-7 items-center gap-2 text-fg-muted'>
              <Lock size={13} className='shrink-0 text-fg-muted/80' aria-hidden='true' />
              <span className='shrink-0 font-medium text-fg-secondary'>운영 종료</span>
              <span aria-hidden='true'>·</span>
              <span id={closeReasonId}>{closeReason}</span>
            </div>
          )}
        </div>
      )}

      {/* 운영자가 매일 확인하는 숫자 — 탭을 옮겨 다니지 않아도 보이게 위에 둔다 */}
      <div className='mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3'>
        <Stat
          label='진행 일정'
          value={detail.schedule || '미정 · 신청자 조율'}
          small
          sub={endDate ? <ZoneValue when={!club}>{`${endDate}까지`}</ZoneValue> : '종료일 없음'}
        />
        <Stat
          label='참여 크루'
          value={participantCount == null ? '-' : String(participantCount)}
          sub={detail.capacity == null ? '정원 제한 없음' : `정원 ${detail.capacity}명`}
        />
        <Stat
          label='출석률'
          value={attendanceRate == null ? '-' : `${Math.round(attendanceRate * 100)}%`}
          sub={club ? '이번 기수 · 지각 0.5일' : '모든 반 · 지각 포함'}
        />
      </div>

      <Tabs
        className='mt-6'
        activeKey={tab}
        items={tabs.map((tb) => ({ key: tb.key, label: tb.label, disabled: savingForm || savingParticipants }))}
        onChange={(key) => {
          const next = key as (typeof TABS)[number]['key'];
          if (next === tab) return;
          // 신청자 탭(반 편성)과 일정 탭은 저장 전 고침을 따로 묻는다 — 한 번에 한 탭만 열려 있다
          if (dirtyParticipants) setPendingParticipantAction(() => () => setTab(next));
          else guard(() => setTab(next));
        }}
      />

      <div className='mt-5'>
        {tab === 'results' && (
          <ApplicationResultsTab
            studyId={detail.id}
            club={club}
            onEditForm={() => setTab('form')}
            onOpenCrew={() => setTab('crew')}
          />
        )}
        {tab === 'attendance' && club && <ClubAttendanceTab detail={detail} onDirtyChange={setDirty} />}
        {tab === 'attendance' && !club && (
          <AttendanceTab
            detail={detail}
            groupId={groupId}
            onGroup={setGroupId}
            onDirtyChange={setDirty}
            guard={guard}
            zone={displayTz}
            onGoCrew={() => guard(() => setTab('crew'))}
            onAddMeeting={() => {
              // 고친 출석이 남아 있으면 먼저 묻는다 — 창은 일정 탭에 바로 들어갈 때만 연다
              if (!dirty) setAddOnOpen(true);
              guard(() => setTab('schedule'));
            }}
          />
        )}
        {tab === 'retro' && <RetroTab detail={detail} groupId={groupId} onGroup={setGroupId} />}
        {tab === 'crew' && <ParticipantsTab studyId={detail.id} club={club} onDirtyChange={setDirtyParticipants} />}
        {tab === 'schedule' && (
          <ScheduleTab
            detail={detail}
            groupId={groupId}
            onGroup={setGroupId}
            onDirtyChange={setDirty}
            guard={guard}
            startAdding={addOnOpen}
            onStartedAdding={startedAdding}
          />
        )}
        {tab === 'form' && (
          <ApplicationFormTab
            key={editorVersion}
            study={detail}
            onSavingChange={setSavingForm}
            onDirtyChange={setDirtyEditor}
            onSaved={() => {
              if (detail.status === 'DRAFT')
                setPublishPrompt({ studyId: detail.id, title: detail.title, next: true, afterFormSave: true });
            }}
          />
        )}
        {tab === 'info' && (
          <StudyInfoTab
            key={editorVersion}
            detail={detail}
            detailRefreshFailed={detailRefreshFailed}
            onSavingChange={setSavingForm}
            onDirtyChange={setDirtyEditor}
          />
        )}
      </div>

      <PublishConfirmDialog target={publishPrompt} onClose={() => setPublishPrompt(null)} />

      <Modal
        open={leaving}
        onClose={() => setLeaving(false)}
        title={formMissing ? '신청 폼이 아직 없습니다' : '저장하지 않은 변경이 있습니다'}
        footer={
          <>
            <Button variant='secondary' onClick={confirmLeave}>
              {formMissing ? '나가기' : '저장하지 않고 나가기'}
            </Button>
            <Button onClick={() => setLeaving(false)}>{formMissing ? '신청 폼 작성하기' : '이 화면에 머물기'}</Button>
          </>
        }
      >
        <p className='type-body-sm text-fg-secondary'>
          {formMissing
            ? '신청 폼을 등록하지 않으면 스터디 모집을 시작할 수 없습니다.'
            : (LEAVE_COPY[tab as TabKey] ?? LEAVE_COPY.schedule)}
        </p>
      </Modal>
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
  /** 일정처럼 글자로 된 값 — 숫자와 같은 크기로 두면 줄이 넘쳐 카드 높이가 어긋난다 */
  small,
  sub,
}: {
  label: string;
  value: string;
  tone?: 'warn';
  small?: boolean;
  sub?: ReactNode;
}) {
  return (
    <div className='card px-4 py-3'>
      <p className='type-label-sm text-fg-muted'>{label}</p>
      <p
        className={`mt-0.5 font-semibold ${small ? 'truncate type-body-sm' : 'tnum type-title-lg'} ${
          tone === 'warn' ? 'text-warning-700' : 'text-fg'
        }`}
        title={small ? value : undefined}
      >
        {value}
      </p>
      {sub && <p className='tnum -mt-0.5 type-label-sm text-fg-muted'>{sub}</p>}
    </div>
  );
}
