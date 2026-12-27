'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { getMyAttendance, meetingWindow, meetingsOf, STATUS_LABEL } from '@core/lib/attendance';
import { getUser } from '@core/lib/auth';
import { t } from '@core/lib/i18n';
import { PAGE } from '@core/lib/layout';
import {
  SCHEDULE_ROLE_LABEL,
  TITLE_MAX,
  isKickoff,
  meetingLabel,
  patchMeeting,
  scheduleAccessOf,
  wallLabel,
  zoneLabel,
  type ProtoMeeting,
} from '@core/lib/meetings';
import { getGroupAttendance, saveGroupAttendance, type AttendanceBook } from '@core/lib/navigator-attendance';
import { ME_ID, participantsOf } from '@core/lib/schedule-board';
import { useDisplayTimeZone } from '@core/lib/use-display-timezone';
import type { AttendanceStatus, Study } from '@studyclub/types';
import { Badge, Button, ButtonLink, Card, EmptyState, HelpPopover, Input, Modal, Select, toast } from '@studyclub/ui';
import { ArrowLeft } from 'lucide-react';

import { SPEC } from './spec';
import { ScreenSpecRegistrar } from '@/proto/annotate';
import { kindRules } from '@/proto/lib/study-kind';
import { useMswStudies } from '@/proto/lib/use-msw-studies';

const STATUSES: AttendanceStatus[] = ['present', 'late', 'absent', 'excused'];

/** 회차 상세 (ST-052) — 그 회차에서 할 일을 한 화면에 모은다. 클럽은 대상이 아니다. */
export default function MeetingDetailPage() {
  const params = useParams();
  const router = useRouter();
  const locale = params?.locale === 'en' ? 'en' : 'ko';
  const id = typeof params?.id === 'string' ? params.id : '';
  const meetingId = typeof params?.meetingId === 'string' ? decodeURIComponent(params.meetingId) : '';
  const base = `/proto/core/${locale}/my/joined`;
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!getUser()) {
      router.replace(`/proto/core/${locale}/login?next=${encodeURIComponent(`${base}/${id}/meeting/${meetingId}`)}`);
      return;
    }
    setReady(true);
  }, [base, id, locale, meetingId, router]);

  // 주소 값은 study_id(STUDY.ID) 다.
  const study = useMswStudies().find((s) => String(s.study_id) === id);
  if (!ready) return <div className='px-6 py-16 text-center type-body-sm text-fg-secondary'>불러오는 중…</div>;

  const meeting = study && kindRules(study).meetings ? meetingsOf(study).find((m) => m.id === meetingId) : undefined;
  if (!study || !meeting) {
    return (
      <div className={`${PAGE} py-16`}>
        <EmptyState title='회차를 볼 수 없습니다' description='참여 중인 스터디의 회차만 볼 수 있습니다.' />
        <p className='mt-4 text-center'>
          <ButtonLink href={base} linkAs={Link} variant='secondary' size='sm'>
            내 스터디로
          </ButtonLink>
        </p>
      </div>
    );
  }
  return <MeetingDetail key={`${study.id}-${meeting.id}`} study={study} meeting={meeting} locale={locale} />;
}

function MeetingDetail({ study, meeting, locale }: { study: Study; meeting: ProtoMeeting; locale: 'ko' | 'en' }) {
  const router = useRouter();
  const zone = useDisplayTimeZone();
  const { role, group, canEdit } = scheduleAccessOf(study);
  const start = meetingWindow(study, meeting).start;
  const started = start.getTime() <= Date.now();
  const studyPath = `/proto/core/${locale}/my/joined/${study.study_id}/schedule`;
  const [dirty, setDirty] = useState(false);
  const [leaveTo, setLeaveTo] = useState<string | null>(null);
  // 시작한 회차 · 끝난 스터디 · 킥오프의 제목은 지금 회차 수정 API 가 받지 않는다.
  const goalEditable = canEdit && !started && study.status !== 'closed' && !isKickoff(meeting);

  // 저장하지 않은 출석이 있으면 화면 안 링크를 누를 때 한 번 묻는다.
  useEffect(() => {
    if (!dirty) return;
    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      const el = (e.target as Element | null)?.closest?.('a[href]');
      if (!(el instanceof HTMLAnchorElement) || el.target === '_blank') return;
      const url = new URL(el.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      e.preventDefault();
      e.stopPropagation();
      setLeaveTo(`${url.pathname}${url.search}`);
    }
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [dirty]);

  return (
    <div className={`${PAGE} pb-16 pt-8`}>
      <ScreenSpecRegistrar spec={SPEC} />
      <Link href={studyPath} className='inline-flex items-center gap-1.5 type-label-lg text-fg-secondary hover:text-fg'>
        <ArrowLeft size={15} /> 일정
      </Link>

      <header data-anno='lead:1' className='mt-3'>
        <p className='type-body-sm text-fg-muted'>
          {t(study.title, locale)} · {group.name}
        </p>
        <h1 className='mt-1 flex flex-wrap items-center gap-2 type-headline-lg'>
          {meetingLabel(meeting)}
          {role !== 'crew' && <Badge tone={role}>{SCHEDULE_ROLE_LABEL[role]}</Badge>}
        </h1>
        <p className='tnum mt-1 type-title-md text-fg-secondary'>
          {wallLabel(start, zone)} {zoneLabel(zone, start)}
        </p>
      </header>

      <div className='mt-6 flex flex-col gap-4'>
        <GoalCard study={study} meeting={meeting} timeZone={group.timeZone} editable={goalEditable} />
        {canEdit ? (
          <TeamAttendance study={study} meeting={meeting} start={start} onDirtyChange={setDirty} />
        ) : (
          <MyAttendance study={study} meeting={meeting} href={`${studyPath}/attendance`} />
        )}
        <Card data-anno='lead:4' padding='lg'>
          <ul className='divide-y divide-border'>
            {canEdit && <NextItem label='공지' href={`${studyPath}/notice`} />}
            <NextItem label='발표자' href={studyPath} />
            <NextItem label='발표 자료' />
            <NextItem label='회고' href={`${studyPath}/retro?meeting=${encodeURIComponent(meeting.id)}`} />
          </ul>
        </Card>
      </div>

      <Modal
        open={leaveTo !== null}
        onClose={() => setLeaveTo(null)}
        title='저장하지 않은 변경이 있습니다'
        footer={
          <>
            <Button
              variant='secondary'
              onClick={() => {
                const to = leaveTo!;
                setLeaveTo(null);
                setDirty(false);
                router.push(to);
              }}
            >
              저장하지 않고 나가기
            </Button>
            <Button onClick={() => setLeaveTo(null)}>이 화면에 머물기</Button>
          </>
        }
      >
        <p className='type-body-sm text-fg-secondary'>저장을 누르지 않으면 고친 출석이 사라집니다.</p>
      </Modal>
    </div>
  );
}

function GoalCard({
  study,
  meeting,
  timeZone,
  editable,
}: {
  study: Study;
  meeting: ProtoMeeting;
  timeZone: string;
  editable: boolean;
}) {
  const [saved, setSaved] = useState(meeting.title ?? '');
  const [value, setValue] = useState(saved);
  const tooLong = value.trim().length > TITLE_MAX;
  return (
    <Card data-anno='lead:2' padding='lg'>
      <h2 className='type-title-md'>이번 회차 목표</h2>
      {editable ? (
        <form
          className='mt-3 flex items-start gap-2'
          onSubmit={(e) => {
            e.preventDefault();
            // TODO(api): PUT /api/studies/{studyId}/meetings/{meetingId} — title 과 지금의 scheduledAt
            patchMeeting(study.id, meeting.id, { title: value }, timeZone);
            setSaved(value.trim());
            setValue(value.trim());
            toast.success('저장했습니다');
          }}
        >
          <div className='min-w-0 flex-1'>
            <Input
              aria-label='이번 회차 목표'
              placeholder='예: 3장 읽고 발표'
              value={value}
              maxLength={TITLE_MAX + 10}
              error={tooLong ? `목표는 ${TITLE_MAX}자까지 쓸 수 있습니다.` : undefined}
              onChange={(e) => setValue(e.target.value)}
            />
          </div>
          <Button type='submit' disabled={tooLong || value.trim() === saved}>
            저장
          </Button>
        </form>
      ) : (
        <p className={saved ? 'mt-2 whitespace-pre-wrap break-words type-body-md' : 'mt-2 type-body-md text-fg-muted'}>
          {saved || '목표 없음'}
        </p>
      )}
    </Card>
  );
}

function TeamAttendance({
  study,
  meeting,
  start,
  onDirtyChange,
}: {
  study: Study;
  meeting: ProtoMeeting;
  start: Date;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [book, setBook] = useState<AttendanceBook>(() => {
    const stored = getGroupAttendance(study);
    return stored[ME_ID] ? stored : { ...stored, [ME_ID]: { ...getMyAttendance(study.id) } };
  });
  const [changes, setChanges] = useState<Record<string, AttendanceStatus>>({});
  // 이 회차 전에 참여를 중단한 사람은 대상이 아니다.
  const people = participantsOf(study).filter((p) => !p.left || new Date(p.left.at) > start);
  const statusOf = (pid: string) => changes[pid] ?? book[pid]?.[meeting.id];
  const checked = people.filter((p) => statusOf(p.id)).length;
  const dirty = Object.keys(changes).length > 0;

  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  function change(pid: string, status: AttendanceStatus) {
    setChanges((prev) => {
      const next = { ...prev, [pid]: status };
      if (book[pid]?.[meeting.id] === status) delete next[pid];
      return next;
    });
  }

  function save() {
    // TODO(api): POST /api/me/studies/{studyId}/attendances — body: { studyGroupId, updates[] }
    const next = { ...book };
    for (const [pid, status] of Object.entries(changes)) next[pid] = { ...next[pid], [meeting.id]: status };
    saveGroupAttendance(study, next);
    setBook(next);
    setChanges({});
    toast.success('저장했습니다');
  }

  return (
    <Card data-anno='lead:3' padding='lg'>
      <div className='flex flex-wrap items-center gap-2'>
        <h2 className='type-title-md'>
          출석 <span className='tnum type-label-lg text-fg-muted'>{checked}/{people.length}</span>
        </h2>
        <HelpPopover label='출석 설명'>디스코드 출석 체크 결과도 여기에 보입니다.</HelpPopover>
        <div className='ml-auto flex gap-2'>
          <Button
            data-anno='lead:3-1'
            variant='secondary'
            size='sm'
            disabled={checked === people.length}
            onClick={() => people.filter((p) => !statusOf(p.id)).forEach((p) => change(p.id, 'present'))}
          >
            남은 인원 출석
          </Button>
          <Button size='sm' disabled={!dirty} onClick={save}>
            저장
          </Button>
        </div>
      </div>
      <ul data-anno='lead:3-2' className='mt-3 divide-y divide-border'>
        {people.map((p) => (
          <li key={p.id} className='flex items-center justify-between gap-3 py-2'>
            <span className='min-w-0 truncate type-body-md'>{p.name}</span>
            <div className='w-28 shrink-0'>
              <Select
                size='sm'
                aria-label={`${p.name} 출석 상태`}
                value={statusOf(p.id) ?? ''}
                onChange={(e) => change(p.id, e.target.value as AttendanceStatus)}
              >
                <option value='' disabled>
                  미체크
                </option>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </Select>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function MyAttendance({ study, meeting, href }: { study: Study; meeting: ProtoMeeting; href: string }) {
  const status = getGroupAttendance(study)[ME_ID]?.[meeting.id] ?? getMyAttendance(study.id)[meeting.id];
  return (
    <Card data-anno='lead:5' padding='lg'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h2 className='type-title-md'>내 출석</h2>
        <div className='flex items-center gap-3'>
          <span className={status ? 'type-label-lg' : 'type-label-lg text-fg-muted'}>
            {status ? STATUS_LABEL[status] : '미체크'}
          </span>
          <ButtonLink href={href} linkAs={Link} variant='secondary' size='sm'>
            출석부 보기
          </ButtonLink>
        </div>
      </div>
    </Card>
  );
}

/** 2차 항목 — 자리와 이동만. 화면이 없으면 「준비 중」. */
function NextItem({ label, href }: { label: string; href?: string }) {
  return (
    <li className='flex items-center justify-between gap-3 py-2'>
      <h2 className='type-title-md'>{label}</h2>
      {href ? (
        <ButtonLink href={href} linkAs={Link} variant='tertiary' size='sm' aria-label={`${label} 보기`}>
          보기
        </ButtonLink>
      ) : (
        <span className='type-label-sm text-fg-muted'>준비 중</span>
      )}
    </li>
  );
}
