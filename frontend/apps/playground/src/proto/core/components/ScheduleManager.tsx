'use client';

import { useEffect, useRef, useState } from 'react';

import { calendarEvent, googleEventUrl } from '@core/lib/calendar';
import {
  addDaysYmd,
  DOW_LABEL,
  REPEAT_SPAN_LABEL,
  TITLE_MAX,
  dateWithDow,
  dayLabel,
  defaultUntil,
  dowOf,
  isKickoff,
  initialMeetingDraft,
  maxUntil,
  meetingLabel,
  planDraft,
  previewOf,
  validateEdit,
  zoneLabel,
  zoneTitle,
  zonedInstant,
  wallLabel,
  wallParts,
  wallInputErrors,
  wallTimeChoices,
  resolveWallInput,
  type DraftErrors,
  type MeetingDraft,
  type NavigatorGroup,
  type ProtoMeeting,
  type Repeat,
} from '@core/lib/meetings';
import { ME_ID, type Participant } from '@core/lib/schedule-board';
import { studySource, type ScheduleSource } from '@core/lib/schedule-source';
import { scheduleZoneTitle } from '@core/lib/schedule-timezone';
import { localDateTime, relativeTimeChanges } from '@core/lib/time-zone-preview';
import { useDisplayTimeZone, useIsConsoleTimeZone, useTimeZoneChangeLock } from '@core/lib/use-display-timezone';
import type { Locale, Study } from '@studyclub/types';
import {
  TimeZoneField,
  Button,
  ButtonLink,
  Checkbox,
  Input,
  Modal,
  Select,
  SelectionCount,
  TableActionBar,
  cx,
  FilterChip,
  TimePicker,
  DatePicker,
} from '@studyclub/ui';
import { CalendarPlus, Plus, X } from 'lucide-react';

/**
 * 스터디 일정 — 구글 시트 출석부의 일정표를 옮긴 화면. 참가자 누구나 본다.
 *
 * - 캡틴·네비게이터: 표의 칸을 바로 고친다(일자·시각·제목·발표자). 여러 칸을 고친 뒤 「저장」으로 한 번에.
 *   회차 추가(반복 포함)는 창으로, 삭제는 줄 아래 확인으로.
 * - 크루: 본다. 빈 발표자 칸에만 자기 이름을 넣고 뺄 수 있다(선착순) — 바로 저장된다.
 *
 * 킥오프는 0회차로 맨 위에 둔다. 지우지 않고, 발표자가 없고, 출석률에 넣지 않는다.
 * 킥오프 일자는 캡틴이 백오피스에서 「킥오프 정하기」로 정한다(`source.setKickoff`). 표에서는 고치지 않는다.
 * 시작한 회차(흐린 줄)는 고치거나 지우지 않는다 — 출석이 찍혀 있다.
 *
 * 백오피스는 같은 표를 반마다 쓴다 — `source` 로 고른 반의 회차를 넘긴다. 없으면 사용자 사이트의 내 분반.
 */
export function ScheduleManager({
  study,
  group,
  canEdit,
  onDirtyChange,
  source,
  allowPresenterSignup = true,
  startAdding = false,
  compact = false,
  calendarLocale,
  onStartedAdding,
}: {
  study: Study;
  group: NavigatorGroup;
  canEdit: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  source?: ScheduleSource;
  /** 열자마자 회차 추가 창을 띄운다 — 백오피스 출석 탭의 「회차 추가」가 이리로 보낸다. */
  startAdding?: boolean;
  allowPresenterSignup?: boolean;
  onStartedAdding?: () => void;
  /** 제목 · 발표자 열을 좁힌다 — 백오피스는 옆에 메뉴가 있어 본문이 좁다. 가로 스크롤 없이 들어가게. */
  compact?: boolean;
  /** 참가자의 내 스터디 일정 화면에서만 한 회차를 캘린더에 추가한다. */
  calendarLocale?: Locale;
}) {
  const src = source ?? studySource(study, group.timeZone);
  const [adding, setAdding] = useState(canEdit && startAdding);
  const [settingKickoff, setSettingKickoff] = useState(false);
  // 일괄 삭제 — 고른 예정 정규 회차. 확인 모달은 한 회차 삭제와 같은 창을 쓴다
  const [checked, setChecked] = useState<Set<string>>(() => new Set());
  const [bulkConfirm, setBulkConfirm] = useState(false);
  /** 신청이 밀렸을 때처럼 알려야 하지만 성공은 아닌 한 줄. */
  const [notice, setNotice] = useState<string | null>(null);
  /** 화면 문구 없이 스크린리더에만 결과를 알린다 — 늘 붙어 있는 aria-live 영역. */
  const [announce, setAnnounce] = useState('');
  /** 줄을 처음 고칠 때의 저장값. 저장할 때 발표자 칸이 「내가 바꾼 것」인지 이것과 견준다. */
  const bases = useRef<Record<string, RowDraft>>({});
  /** 고치는 중인 줄 — 저장 전까지는 화면에만 있다. */
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [incompleteWalls, setIncompleteWalls] = useState<Record<string, { date: string; time: string }>>({});
  const viewerZone = useDisplayTimeZone();
  const consoleTimeZone = useIsConsoleTimeZone();
  // 조회·수정 모두 내 시간대로 시작하고, 사용자가 메뉴에서 고른 경우에만 전환한다.
  const [inputZone, setInputZone] = useState<string | null>(null);
  const zone = canEdit && !consoleTimeZone ? (inputZone ?? viewerZone) : viewerZone;
  /** 저장소가 localStorage 라 렌더 트리거가 없다 — 바꿀 때마다 올려 다시 읽는다. */
  const [, setRev] = useState(0);
  const refresh = () => setRev((n) => n + 1);

  const now = Date.now();
  const meetings = src.meetings();
  const regular = meetings.filter((m) => !isKickoff(m));
  const kickoffRow = meetings.find(isKickoff);
  // 킥오프는 캡틴만 정한다. 백오피스가 넘긴 반에만 있다
  const canSetKickoff = canEdit && Boolean(src.setKickoff);
  const people = src.people;
  // 발표 신청은 그 반 명부에 있을 때만 — 반 칩으로 다른 반을 보면 칸이 닫힌다
  const onRoster = people.some((p) => p.id === ME_ID);
  const nameOf = (id?: string) => people.find((p) => p.id === id)?.name;
  const started = (m: ProtoMeeting) => src.startOf(m).getTime() <= now;
  const nextMeeting = calendarLocale && meetings.find((meeting) => !started(meeting));
  const upcomingCount = regular.filter((m) => !started(m)).length;

  const saved = (m: ProtoMeeting): RowDraft => ({
    ...wallParts(src.startOf(m), group.timeZone),
    scheduledAt: src.startOf(m).toISOString(),
    title: m.title ?? '',
    presenter1: m.presenter1 ?? '',
    presenter2: m.presenter2 ?? '',
  });
  const valueOf = (m: ProtoMeeting) => drafts[m.id] ?? saved(m);
  /** 적은 제목만 — 킥오프의 기본 제목 「킥오프」는 회차 칸이 이미 말한다 */
  const writtenTitle = (m: ProtoMeeting) => (isKickoff(m) && m.title === '킥오프' ? '' : (m.title ?? ''));
  // 보기만 하는 표에 적은 제목이 하나도 없으면 제목 열을 뺀다
  const showTitle = canEdit || meetings.some((m) => writtenTitle(m));
  const changedIds = meetings
    .filter((m) => incompleteWalls[m.id] || (drafts[m.id] && !sameRow(drafts[m.id], saved(m))))
    .map((m) => m.id);
  const dirty = changedIds.length > 0;
  useTimeZoneChangeLock(dirty || adding || settingKickoff);

  // 고친 줄을 반영한 회차들로 같은 날 겹침을 본다 — 두 줄을 같은 날로 옮기는 것도 막아야 한다.
  const projected = meetings.map((m) => (drafts[m.id] ? { ...m, date: drafts[m.id].date } : m));
  const errorsOf = (m: ProtoMeeting): RowErrors => {
    if (!changedIds.includes(m.id)) return {};
    const incomplete = incompleteWalls[m.id];
    if (incomplete) return wallInputErrors(incomplete.date, incomplete.time, zone);
    const v = valueOf(m);
    const found: RowErrors = validateEdit(v, m.id, projected, group.timeZone);
    if (v.presenter1 && v.presenter1 === v.presenter2) found.presenter2 = '발표자1과 다른 사람을 골라 주세요.';
    return found;
  };
  const errorCount = changedIds.reduce((n, id) => {
    const m = meetings.find((x) => x.id === id);
    return n + (m ? Object.keys(errorsOf(m)).length : 0);
  }, 0);

  // 창을 띄웠다고 알린다 — 다음에 이 탭에 올 때 또 열리지 않게.
  useEffect(() => {
    if (startAdding) onStartedAdding?.();
  }, [startAdding, onStartedAdding]);

  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);

  useEffect(() => {
    if (!dirty) return;
    function onBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = '';
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  function change(m: ProtoMeeting, patch: Partial<RowDraft>) {
    if (!bases.current[m.id]) bases.current[m.id] = saved(m);
    // 같은 결과 문장이 다시 와도 스크린리더가 읽도록 고칠 때 비운다.
    setAnnounce('');
    setDrafts((d) => ({ ...d, [m.id]: { ...(d[m.id] ?? saved(m)), ...patch } }));
  }

  function clearDrafts() {
    bases.current = {};
    setDrafts({});
    setIncompleteWalls({});
  }

  /**
   * 일자·시각 칸은 지금 고른 시간대로 받고, 선택한 UTC 순간을 함께 보관한다.
   * 반복되는 현지 시각도 시간대를 전환하거나 저장할 때 다시 해석하지 않는다.
   */
  function shownWall(v: RowDraft): { date: string; time: string } {
    return wallParts(new Date(v.scheduledAt), zone);
  }

  function changeWall(m: ProtoMeeting, patch: { date?: string; time?: string }, selectedAt?: string) {
    // 입력 중 프로필이 바뀌어도 작성 중인 숫자의 시간대는 유지한다.
    setInputZone(zone);
    const next = { ...(incompleteWalls[m.id] ?? shownWall(valueOf(m))), ...patch };
    const resolved = resolveWallInput(next.date, next.time, zone, [
      selectedAt,
      drafts[m.id]?.scheduledAt,
      src.startOf(m).toISOString(),
    ]);
    if (!resolved.instant) {
      setAnnounce('');
      setIncompleteWalls((walls) => ({ ...walls, [m.id]: next }));
      return;
    }
    setIncompleteWalls((walls) => Object.fromEntries(Object.entries(walls).filter(([id]) => id !== m.id)));
    change(m, { ...wallParts(resolved.instant, group.timeZone), scheduledAt: resolved.instant.toISOString() });
  }

  function saveAll() {
    if (!dirty || errorCount > 0) return;
    for (const id of changedIds) {
      const v = drafts[id];
      const m = meetings.find((x) => x.id === id)!;
      const before = bases.current[id] ?? saved(m);
      // 발표자 칸은 고치기 시작할 때와 달라진 것만 보낸다 — 그 사이 크루가 신청한 칸을 옛 값(빈칸)으로 덮지 않는다.
      // TODO(api): PUT /api/studies/{studyId}/meetings/{meetingId} — 바뀐 줄마다, 바꾼 발표자 칸만.
      src.patch(id, {
        ...(v.scheduledAt !== before.scheduledAt && { scheduledAt: v.scheduledAt }),
        title: v.title,
        ...(v.presenter1 !== before.presenter1 && { presenter1: v.presenter1 || null }),
        ...(v.presenter2 !== before.presenter2 && { presenter2: v.presenter2 || null }),
      });
    }
    setAnnounce(`회차 ${changedIds.length}개를 저장했습니다.`);
    clearDrafts();
    refresh();
  }

  /** 크루의 발표 신청 — 빈 칸에 나를 넣거나, 내 이름을 뺀다. 바로 저장한다. */
  function sign(m: ProtoMeeting, slot: 'presenter1' | 'presenter2', on: boolean) {
    const which = slot === 'presenter1' ? '발표자1' : '발표자2';
    // 누르기 직전 저장값을 다시 본다 — 화면을 연 사이 다른 크루가 먼저 신청했으면 덮지 않는다(선착순).
    const latest = src.meetings().find((x) => x.id === m.id);
    if (on && latest?.[slot]) {
      setNotice(`방금 다른 크루가 ${meetingLabel(m)} ${which}로 신청했습니다.`);
      refresh();
      return;
    }
    // TODO(api): PUT /api/studies/{studyId}/meetings/{meetingId}/presenters/{slot}/me (DELETE 로 취소)
    //            409 PRESENTER_SLOT_TAKEN 이면 위 문구를 보이고 목록을 다시 부른다.
    src.patch(m.id, { [slot]: on ? ME_ID : null });
    setNotice(null);
    setAnnounce(
      on ? `${meetingLabel(m)} ${which}로 신청했습니다.` : `${meetingLabel(m)} ${which} 신청을 취소했습니다.`,
    );
    refresh();
  }

  function remove(targets: ProtoMeeting[]) {
    // TODO(api): DELETE /api/studies/{studyId}/meetings 한 번
    //            body: { studyGroupId, meetingIds: [...] } — 전부 지우거나 하나도 안 지운다.
    //            409 (MEETING_ALREADY_STARTED · KICKOFF_NOT_DELETABLE)면 목록을 다시 불러 오고
    //            errorMessage 를 notice 로 보인다 — 서버가 「N회차, M회차는 이미 시작해 지울 수 없습니다.」 로 준다.
    const ids = new Set(targets.map((t) => t.id));
    for (const t of targets) {
      src.remove(t.id);
      delete bases.current[t.id];
    }
    setDrafts((d) => Object.fromEntries(Object.entries(d).filter(([id]) => !ids.has(id))));
    setIncompleteWalls((d) => Object.fromEntries(Object.entries(d).filter(([id]) => !ids.has(id))));
    setAnnounce(
      targets.length === 1 ? `${meetingLabel(targets[0]!)}를 지웠습니다.` : `회차 ${targets.length}개를 지웠습니다.`,
    );
    setBulkConfirm(false);
    setChecked(new Set());
    refresh();
  }

  // 지울 수 있는 회차 — 예정된 정규 회차만. 킥오프와 시작한 회차는 출석이 걸려 있어 지우지 않는다
  const deletable = canEdit ? meetings.filter((m) => !isKickoff(m) && !started(m)) : [];
  const picked = deletable.filter((m) => checked.has(m.id));
  const allChecked = deletable.length > 0 && picked.length === deletable.length;
  function toggle(id: string) {
    setChecked((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  const toDelete = bulkConfirm ? picked : [];

  return (
    <div className='flex flex-col gap-4'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        {/* 출석 탭 제목 줄과 같은 모양 — 제목 옆은 개수만, 고른 수는 작업 바에 */}
        <h2 data-anno='schedule:1' className='type-title-md'>
          일정
          <span className='tnum ml-2 type-label-lg text-fg-muted'>
            전체 {regular.length} · 예정 {upcomingCount}
          </span>
        </h2>
        <div className='flex max-w-full flex-wrap items-center gap-2'>
          {calendarLocale && nextMeeting && (
            <ButtonLink
              data-anno='schedule:8-1'
              external
              variant='secondary'
              size='sm'
              leadingIcon={<CalendarPlus size={15} />}
              title={calendarLocale === 'en' ? undefined : `다음 회차: ${meetingLabel(nextMeeting)}`}
              href={googleEventUrl(
                calendarEvent(study, nextMeeting, src.startOf(nextMeeting), calendarLocale),
                study.discord_url,
              )}
            >
              {calendarLocale === 'en' ? 'Add to Google Calendar' : '구글 캘린더에 추가'}
            </ButtonLink>
          )}
          {canEdit && !consoleTimeZone ? (
            <div data-anno='schedule:8' className='flex items-center'>
              <div className='w-48 max-w-full'>
                <TimeZoneField
                  prioritizeCountries
                  locale='ko'
                  label='시간대'
                  hideLabel
                  size='sm'
                  annotation={false}
                  value={zone}
                  disabled={Object.keys(incompleteWalls).length > 0}
                  onChange={setInputZone}
                />
              </div>
            </div>
          ) : !consoleTimeZone ? (
            <p data-anno='schedule:8' className='type-label-sm text-fg-secondary'>
              내 시간대: {scheduleZoneTitle(zone)}
            </p>
          ) : null}
          {canSetKickoff && (
            <span data-anno='schedule:10-1'>
              <Button size='sm' variant='secondary' onClick={() => setSettingKickoff(true)}>
                {kickoffRow ? '킥오프 수정' : '킥오프 정하기'}
              </Button>
            </span>
          )}
          {canEdit && meetings.length > 0 && (
            // 고른 것과 상관없는 일이라 작업 바가 아니라 제목 줄에 둔다 — 신청자 탭 「반 추가」와 같은 자리.
            // 강조는 작업 바 「저장」 하나 — 회차 추가는 보조 버튼이다. 회차가 없으면 빈 카드 안에 하나만 둔다
            <span data-anno='schedule:2'>
              <Button variant='secondary' size='sm' leadingIcon={<Plus size={15} />} onClick={() => setAdding(true)}>
                회차 추가
              </Button>
            </span>
          )}
        </div>
      </div>

      {canEdit && Object.keys(incompleteWalls).length > 0 && (
        <p id='schedule-zone-help' className='type-label-sm text-fg-secondary'>
          날짜와 시각을 올바르게 입력한 뒤 시간대를 바꿀 수 있습니다.
        </p>
      )}

      <p className='sr-only' aria-live='polite'>
        {announce}
      </p>

      {notice && (
        <p role='status' className='rounded-control bg-warning-50 px-3 py-2 type-label-lg text-warning-700'>
          {notice}
        </p>
      )}

      {adding && (
        <AddForm
          key={group.timeZone}
          source={src}
          group={group}
          inputZone={group.timeZone}
          onCancel={() => setAdding(false)}
          onAdded={(label) => {
            setAdding(false);
            setAnnounce(`회차를 추가했습니다. ${label}`);
            refresh();
          }}
        />
      )}

      {settingKickoff && (
        <KickoffForm
          source={src}
          group={group}
          onCancel={() => setSettingKickoff(false)}
          onSaved={(label) => {
            setSettingKickoff(false);
            setAnnounce(`킥오프를 정했습니다. ${label}`);
            refresh();
          }}
        />
      )}

      {meetings.length === 0 ? (
        <div className='card px-6 py-10 text-center type-body-sm text-fg-muted'>
          <p>아직 회차가 없습니다.</p>
          {canEdit && (
            <span data-anno='schedule:2'>
              <Button size='sm' className='mt-3' leadingIcon={<Plus size={15} />} onClick={() => setAdding(true)}>
                회차 추가
              </Button>
            </span>
          )}
        </div>
      ) : (
        // overflow-clip — 카드 모서리는 자르되 스크롤 상자는 만들지 않는다. 그래야 작업 바가 화면 위에 붙는다
        <div data-anno='schedule:3' className='card overflow-clip'>
          {canEdit && (
            // 표 맨 위 작업 바 — 한 줄. 왼쪽은 고른 회차 삭제, 오른쪽은 저장 (POL-0008). 출석부와 같은 자리 · 같은 모양.
            // 삭제는 늘 보인다 — 체크해야 나타나면 지우는 방법을 찾을 수 없다. 고르기 전에는 잠겨 있고 이유를 말한다
            <TableActionBar
              className='top-[var(--table-action-bar-top,4rem)] bottom-auto border-b border-border bg-surface-raised px-4'
              data-anno='schedule:3-7'
              selection={
                <>
                  <SelectionCount count={picked.length} unit='개' />
                  <Button
                    size='sm'
                    variant='danger'
                    disabled={picked.length === 0}
                    title={picked.length === 0 ? '지울 회차를 왼쪽 체크박스로 골라 주세요' : undefined}
                    onClick={() => setBulkConfirm(true)}
                  >
                    삭제
                  </Button>
                  {picked.length > 0 && (
                    <Button size='sm' variant='tertiary' onClick={() => setChecked(new Set())}>
                      선택 해제
                    </Button>
                  )}
                </>
              }
              save={
                <span data-anno='schedule:6' className='flex items-center gap-2'>
                  {errorCount > 0 && <p className='mr-1 type-label-sm text-error-700'>고칠 칸 {errorCount}개</p>}
                  {dirty && (
                    <Button variant='tertiary' size='sm' onClick={clearDrafts}>
                      변경 취소
                    </Button>
                  )}
                  <Button size='sm' onClick={saveAll} disabled={!dirty || errorCount > 0}>
                    저장
                  </Button>
                </span>
              }
            />
          )}
          <div className='overflow-x-auto'>
            <table
              className={cx(
                'w-full border-separate border-spacing-0 type-body-sm',
                !showTitle ? 'min-w-[40rem]' : compact ? 'min-w-[56rem]' : 'min-w-[66rem]',
              )}
            >
              <thead>
                <tr className='text-left type-label-sm text-fg-muted'>
                  {canEdit && (
                    <th data-anno='schedule:3-6' className='w-10 py-3 pl-4'>
                      <Checkbox
                        label='지울 수 있는 회차 전체 선택'
                        hideLabel
                        checked={allChecked}
                        disabled={deletable.length === 0}
                        indeterminate={picked.length > 0 && !allChecked}
                        onChange={() => setChecked(allChecked ? new Set() : new Set(deletable.map((m) => m.id)))}
                      />
                    </th>
                  )}
                  <th className='w-24 px-4 py-3 text-center'>회차</th>
                  <th className='w-36 px-2 py-3'>일자</th>
                  <th className={cx('px-2 py-3', canEdit ? 'w-32' : 'w-28')}>시각 ({zoneLabel(zone)})</th>
                  {showTitle && (
                    <th className={cx('px-2 py-3 text-center', compact ? 'w-60' : 'min-w-[16rem]')}>제목</th>
                  )}
                  <th data-anno='schedule:9' className={cx('px-2 py-3 text-center', compact ? 'w-32' : 'w-36')}>
                    발표자1
                  </th>
                  <th className={cx('px-2 py-3 text-center', compact ? 'w-32' : 'w-36')}>발표자2</th>
                </tr>
              </thead>
              <tbody>
                {meetings.flatMap((m) => {
                  const past = started(m);
                  const kickoff = isKickoff(m);
                  const start = src.startOf(m);
                  const shown = wallParts(start, zone);
                  const v = valueOf(m);
                  const errors = errorsOf(m);
                  const changed = changedIds.includes(m.id);
                  // 킥오프는 표에서 고치지 않는다. 캡틴이 「킥오프 정하기」로만 (사용자 사이트에서는 아무도)
                  const editable = canEdit && !past && !kickoff;
                  const wall = incompleteWalls[m.id] ?? shownWall(v);
                  const rowInstant = new Date(v.scheduledAt);
                  const timeChoices = wallTimeChoices(wall.date, wall.time, zone);
                  const selectedTime = incompleteWalls[m.id]
                    ? ''
                    : (timeChoices.find(
                        (choice) =>
                          Math.floor(Date.parse(choice.scheduledAt) / 60_000) ===
                          Math.floor(rowInstant.getTime() / 60_000),
                      )?.scheduledAt ?? '');
                  const abbreviation = zoneLabel(zone, rowInstant);
                  const cell = 'border-t border-border px-2 py-1.5 align-top';

                  const presenterCell = (slot: 'presenter1' | 'presenter2') => {
                    if (kickoff) return <span className='inline-block py-1.5 text-fg-muted'>-</span>;
                    if (editable) {
                      return (
                        <PresenterSelect
                          label={`${meetingLabel(m)} ${slot === 'presenter1' ? '발표자1' : '발표자2'}`}
                          placeholder={slot === 'presenter1' ? '발표자 1' : '발표자 2'}
                          people={people}
                          value={v[slot]}
                          onChange={(id) => change(m, { [slot]: id })}
                        />
                      );
                    }
                    const id = m[slot];
                    const other = slot === 'presenter1' ? m.presenter2 : m.presenter1;
                    const which = slot === 'presenter1' ? '발표자1' : '발표자2';
                    // 크루의 선착순 신청 — 빈 칸은 보조 버튼 모양의 칩 「신청」, 내 이름은 강조 칩 + × 로 취소.
                    if (allowPresenterSignup && !canEdit && !past && onRoster && !id && other !== ME_ID) {
                      return (
                        <Button
                          type='button'
                          variant='secondary'
                          size='sm'
                          data-anno='schedule:9-1'
                          aria-label={`${meetingLabel(m)} ${which} 신청`}
                          onClick={() => sign(m, slot, true)}
                          // 칸 너비를 따르되 제목 열이 없어 칸이 넓어져도 길게 늘어나지 않게 한다
                          className='w-full max-w-32 rounded-pill'
                        >
                          신청
                        </Button>
                      );
                    }
                    if (allowPresenterSignup && !canEdit && !past && id === ME_ID) {
                      return (
                        // 「신청」 칩과 같은 너비(칸 너비) — 신청 전후로 칸 모양이 바뀌지 않는다. 이름은 가운데, ×는 오른쪽 끝
                        <span className='inline-flex h-8 w-full min-w-16 max-w-32 items-center gap-1 rounded-pill bg-brand-subtle pl-6 pr-0.5 type-label-sm text-brand'>
                          <span className='min-w-0 flex-1 truncate text-center'>{nameOf(id)}</span>
                          <button
                            // ui-native: 내 이름 칩 안의 빼기 표시 — 칩의 일부
                            type='button'
                            aria-label={`${meetingLabel(m)} ${which} 신청 취소`}
                            title='신청 취소'
                            onClick={() => sign(m, slot, false)}
                            className='grid h-6 w-6 shrink-0 place-items-center rounded-full hover:bg-brand hover:text-on-brand'
                          >
                            <X size={12} strokeWidth={2.5} aria-hidden />
                          </button>
                        </span>
                      );
                    }
                    return (
                      <span className={cx('inline-block py-1.5', !nameOf(id) && 'text-fg-muted')}>
                        {nameOf(id) ?? '-'}
                      </span>
                    );
                  };

                  const row = (
                    <tr
                      key={m.id}
                      title={canEdit && kickoff && !canSetKickoff ? '킥오프 일정은 캡틴이 정합니다.' : undefined}
                      className={cx(
                        // 시작한 회차는 흐린 글자 — 상태 열 없이도 고칠 수 없는 줄임을 알린다.
                        past && 'text-fg-muted',
                        kickoff && 'bg-surface-1',
                        changed && 'bg-brand-subtle/40',
                        bulkConfirm && checked.has(m.id) && 'bg-error-50',
                      )}
                    >
                      {canEdit && (
                        <td className='border-t border-border py-2.5 pl-4 align-middle'>
                          {!kickoff && !past && (
                            <Checkbox
                              label={`${meetingLabel(m)} 선택`}
                              hideLabel
                              checked={checked.has(m.id)}
                              onChange={() => toggle(m.id)}
                            />
                          )}
                        </td>
                      )}
                      <td
                        data-anno={kickoff ? 'schedule:10' : undefined}
                        className='tnum border-t border-border px-4 py-2.5 text-center align-middle font-semibold'
                      >
                        {kickoff ? '킥오프' : m.no}
                        {past && <span className='sr-only'> (지난 회차 · 고칠 수 없음)</span>}
                      </td>
                      <td className={cn(cell, 'tnum')}>
                        {editable ? (
                          <CellInput
                            type='date'
                            label={`${meetingLabel(m)} 일자 (${abbreviation})`}
                            value={wall.date}
                            error={errors.date}
                            onChange={(date) => changeWall(m, { date })}
                          />
                        ) : (
                          <span className='inline-block whitespace-nowrap py-1.5'>{dateWithDow(shown.date)}</span>
                        )}
                      </td>
                      <td className={cn(cell, 'tnum')}>
                        {editable ? (
                          <div>
                            <div className='grid grid-cols-[minmax(7.5rem,1fr)_auto] items-start gap-2'>
                              <CellInput
                                type='time'
                                label={`${meetingLabel(m)} 시작 시각 (${abbreviation})`}
                                value={wall.time}
                                error={errors.time}
                                onChange={(time) => changeWall(m, { time })}
                              />
                              <span className='flex h-8 items-center whitespace-nowrap type-label-sm text-fg-muted'>
                                {abbreviation}
                              </span>
                            </div>
                            {timeChoices.length > 1 && (
                              <div className='mt-2'>
                                <Select
                                  size='sm'
                                  aria-label={`${meetingLabel(m)} 시각 구분`}
                                  value={selectedTime}
                                  onChange={(e) => changeWall(m, {}, e.target.value)}
                                >
                                  <option value='' disabled>
                                    시각을 선택해 주세요
                                  </option>
                                  {timeChoices.map((choice) => (
                                    <option key={choice.scheduledAt} value={choice.scheduledAt}>
                                      {choice.label.replace(`${wall.time} · `, '')}
                                    </option>
                                  ))}
                                </Select>
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className='inline-block py-1.5'>
                            {shown.time} {abbreviation}
                          </span>
                        )}
                      </td>
                      {showTitle && (
                        <td className={cn(cell, 'text-center')}>
                          {editable ? (
                            <TitleInput
                              label={`${meetingLabel(m)} 제목`}
                              value={v.title}
                              error={errors.title}
                              onChange={(title) => change(m, { title })}
                            />
                          ) : // 제목 열은 머리 · 글자 · 「-」 모두 가운데 — 회차 · 발표자 열과 같다
                          writtenTitle(m) ? (
                            <span className='inline-block whitespace-pre-wrap break-words py-1.5 align-middle text-center'>
                              {writtenTitle(m)}
                            </span>
                          ) : (
                            <span className='block py-1.5 text-center text-fg-muted'>-</span>
                          )}
                        </td>
                      )}
                      <td className={cn(cell, 'text-center')}>{presenterCell('presenter1')}</td>
                      <td className={cn(cell, 'text-center')}>
                        {presenterCell('presenter2')}
                        {errors.presenter2 && <p className='mt-1 type-label-sm text-error-700'>{errors.presenter2}</p>}
                      </td>
                    </tr>
                  );
                  return [row];
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 결정을 묻는 모달 — 취소가 기본 포커스. Enter 로 지워지면 안 된다 (POL-0008). 회차는 체크박스로 골라서만 지운다 */}
      <Modal
        open={toDelete.length > 0}
        onClose={() => setBulkConfirm(false)}
        title='회차 삭제'
        footer={
          <>
            <Button variant='secondary' data-autofocus onClick={() => setBulkConfirm(false)}>
              취소
            </Button>
            <Button variant='destructive' onClick={() => remove(toDelete)}>
              삭제
            </Button>
          </>
        }
      >
        <p data-anno='schedule:3-5' className='type-body-sm text-fg-secondary'>
          {toDelete.length === 1
            ? `${meetingLabel(toDelete[0]!)}(${dayLabel(toDelete[0]!.date)})를 삭제할까요?`
            : `회차 ${toDelete.length}개(${toDelete.map((m) => meetingLabel(m)).join(', ')})를 삭제할까요?`}{' '}
          뒤 회차 번호는 당겨집니다. 되돌릴 수 없습니다.
        </p>
      </Modal>
    </div>
  );
}

/* ── 표 칸 ─────────────────────────────────────────────────────────────── */

type RowDraft = {
  date: string;
  time: string;
  title: string;
  presenter1: string;
  presenter2: string;
  scheduledAt: string;
};

type RowErrors = DraftErrors & { presenter2?: string };

function sameRow(a: RowDraft, b: RowDraft): boolean {
  return (
    a.scheduledAt === b.scheduledAt &&
    a.date === b.date &&
    a.time === b.time &&
    a.title.trim() === b.title.trim() &&
    a.presenter1 === b.presenter1 &&
    a.presenter2 === b.presenter2
  );
}

function cn(...parts: string[]): string {
  return parts.join(' ');
}

function CellInput({
  type = 'text',
  label,
  value,
  placeholder,
  error,
  onChange,
}: {
  type?: 'text' | 'date' | 'time';
  label: string;
  value: string;
  placeholder?: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  if (type === 'date') {
    return <DatePicker size='sm' aria-label={label} value={value} error={error} onChange={onChange} className='pl-2' />;
  }
  if (type === 'time') {
    return <TimePicker size='sm' aria-label={label} value={value} error={error} onChange={onChange} className='pl-2' />;
  }
  return (
    <Input
      size='sm'
      aria-label={label}
      value={value}
      placeholder={placeholder}
      maxLength={TITLE_MAX + 10}
      error={error}
      onChange={(ev) => onChange(ev.target.value)}
      className='px-2'
    />
  );
}

function TitleInput({
  label,
  value,
  error,
  onChange,
}: {
  label: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  return (
    <Input
      size='sm'
      aria-label={label}
      value={value}
      placeholder='제목'
      maxLength={TITLE_MAX + 10}
      error={error}
      onChange={(ev) => onChange(ev.target.value)}
      className='px-2'
    />
  );
}

function PresenterSelect({
  label,
  placeholder,
  people,
  value,
  onChange,
}: {
  label: string;
  /** 비어 있을 때 보이는 글 — 고르면 칸을 비운다. */
  placeholder: string;
  people: Participant[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <Select
      aria-label={label}
      size='sm'
      value={value}
      onChange={(ev) => onChange(ev.target.value)}
      className={cx('w-full max-w-none', !value && 'text-fg-muted')}
    >
      <option value=''>{placeholder}</option>
      {/* 중단한 사람은 고를 수 없다. 이미 배정돼 있으면 그 칸에만 「(참여 종료)」로 남겨 보인다 — 빈 칸처럼 보이면 안 된다 */}
      {people
        .filter((p) => !p.left || p.id === value)
        .map((p) => (
          <option key={p.id} value={p.id} disabled={Boolean(p.left)}>
            {p.me ? `${p.name} (나)` : p.left ? `${p.name} (참여 종료)` : p.name}
          </option>
        ))}
    </Select>
  );
}

/* ── 회차 추가 (반복 포함) ──────────────────────────────────────────────────── */

/**
 * 캡틴이 반의 킥오프(0회차)를 정하거나 옮긴다. 1회차보다 앞이어야 한다. 지난 날도 받는다: 운영 중인 반의 킥오프를 나중에 적는다.
 * 처음 값은 지금 킥오프, 없으면 1회차 한 주 전 · 반의 스터디 시각.
 */
function KickoffForm({
  source,
  group,
  onCancel,
  onSaved,
}: {
  source: ScheduleSource;
  group: NavigatorGroup;
  onCancel: () => void;
  onSaved: (label: string) => void;
}) {
  const meetings = source.meetings();
  const current = meetings.find(isKickoff);
  const firstRegular = meetings.find((m) => !isKickoff(m));
  const [date, setDate] = useState(
    () => current?.date || (firstRegular ? addDaysYmd(firstRegular.date, -7) : new Date().toISOString().slice(0, 10)),
  );
  const [time, setTime] = useState(() => current?.time ?? group.startAt);
  const [touched, setTouched] = useState(false);

  const errors: { date?: string; time?: string } = {
    date: !date
      ? '일자를 정해 주세요.'
      : firstRegular && date >= firstRegular.date
        ? `킥오프는 1회차(${dayLabel(firstRegular.date)})보다 앞이어야 합니다.`
        : undefined,
    time: !time ? '시각을 정해 주세요.' : undefined,
  };
  const shown: typeof errors = touched ? errors : {};

  function submit() {
    setTouched(true);
    if (errors.date || errors.time) return;
    source.setKickoff?.(date, time);
    onSaved(wallLabel(zonedInstant(date, time, group.timeZone), group.timeZone));
  }

  return (
    <Modal
      open
      onClose={onCancel}
      title={current ? '킥오프 수정' : '킥오프 정하기'}
      description={`${group.name} · ${zoneTitle(group.timeZone)} 기준`}
      footer={
        <>
          <Button variant='secondary' onClick={onCancel}>
            취소
          </Button>
          <Button onClick={submit}>저장</Button>
        </>
      }
    >
      <div data-anno='schedule:10-1' className='flex flex-col gap-4 py-2'>
        <p className='type-body-sm text-fg-secondary'>
          규칙·일정·발표자를 정하는 첫 모임입니다. 네비게이터는 이 날을 고칠 수 없습니다.
        </p>
        <div className='grid gap-3 sm:grid-cols-2'>
          <DatePicker label='일자' required value={date} error={shown.date} onChange={(value) => setDate(value)} />
          <TimePicker
            label={`시작 시각 (${zoneLabel(group.timeZone)})`}
            required
            value={time}
            error={shown.time}
            onChange={(value) => setTime(value)}
          />
        </div>
      </div>
    </Modal>
  );
}

function AddForm({
  source,
  group,
  inputZone,
  onCancel,
  onAdded,
}: {
  source: ScheduleSource;
  group: NavigatorGroup;
  inputZone: string;
  onCancel: () => void;
  onAdded: (label: string) => void;
}) {
  const [draft, setDraft] = useState<MeetingDraft>(() => initialMeetingDraft(group, source.meetings(), inputZone));
  const [errors, setErrors] = useState<DraftErrors>({});
  const [touched, setTouched] = useState(false);

  const viewerZone = useDisplayTimeZone();
  const existing = source.meetings();
  const { errors: live, plan, ambiguousTimes = [] } = planDraft(draft, existing, inputZone, new Date(), group.timeZone);

  function groupPreview(plan: NonNullable<ReturnType<typeof planDraft>['plan']>) {
    const dates = plan.scheduledAts.map((at) => wallParts(new Date(at), group.timeZone).date);
    return previewOf({ ...plan, dates }, existing);
  }

  function change(patch: Partial<MeetingDraft>) {
    const next = { ...draft, ...patch };
    if (patch.time !== undefined && patch.time !== draft.time) next.occurrences = {};
    if (patch.repeat && patch.repeat !== 'none' && !next.until) next.until = defaultUntil(next.date, patch.repeat);
    // 매주를 처음 고르면 시작 날짜의 요일을 켜 둔다 — 빈 채로 두면 무엇을 눌러야 할지 모른다.
    if (patch.repeat === 'weekly' && next.weekdays.length === 0 && next.date) next.weekdays = [dowOf(next.date)];
    setDraft(next);
    // 한 번 막힌 뒤에는 고치는 즉시 문구가 풀려야 한다 — 다시 누를 때까지 빨간 채로 두지 않는다.
    if (touched) setErrors(planDraft(next, existing, inputZone, new Date(), group.timeZone).errors);
  }

  function submit() {
    setTouched(true);
    setErrors(live);
    if (!plan) return;
    const { from } = groupPreview(plan);
    source.add({
      dates: plan.dates,
      scheduledAts: plan.scheduledAts,
      time: draft.time,
      title: draft.title,
      timeZone: inputZone,
    });
    const first = plan.dates[0];
    const last = plan.dates[plan.dates.length - 1];
    onAdded(
      plan.dates.length === 1
        ? `${from}회차 · ${wallLabel(new Date(plan.scheduledAts[0]), inputZone)}`
        : `회차 ${plan.dates.length}개 · ${dayLabel(first)} ~ ${dayLabel(last)} ${draft.time}`,
    );
  }

  const inputInstant = resolveWallInput(draft.date, draft.time, inputZone, [draft.occurrences?.[draft.date]]).instant;
  const timeChanges = plan ? relativeTimeChanges(plan.scheduledAts, inputZone, viewerZone) : [];
  const preview = plan ? groupPreview(plan) : undefined;
  const first = plan?.dates[0];
  const firstInstant = plan ? new Date(plan.scheduledAts[0]) : undefined;
  const repeatOptions: { key: Repeat; label: string }[] = [
    { key: 'none', label: '반복 안 함' },
    { key: 'daily', label: '매일' },
    { key: 'weekly', label: '매주' },
  ];
  // 월요일부터 — 주간 일정과 같은 순서.
  const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

  function toggleWeekday(d: number) {
    const on = draft.weekdays.includes(d);
    change({ weekdays: on ? draft.weekdays.filter((x) => x !== d) : [...draft.weekdays, d].sort() });
  }

  return (
    <Modal
      open
      onClose={onCancel}
      title='회차 추가'
      description={`${group.name} · ${zoneTitle(inputZone, firstInstant)}`}
      footer={
        <>
          <Button variant='secondary' onClick={onCancel}>
            취소
          </Button>
          <span data-anno='schedule:7-7'>
            <Button
              onClick={submit}
              disabled={
                Boolean(live.until) ||
                ambiguousTimes.some(
                  ({ date, choices }) => !choices.some((choice) => choice.scheduledAt === draft.occurrences?.[date]),
                )
              }
            >
              {plan && plan.dates.length > 1 ? `회차 ${plan.dates.length}개 추가` : '추가'}
            </Button>
          </span>
        </>
      }
    >
      <div data-anno='schedule:7' className='flex flex-col gap-4 py-2'>
        <div className='grid gap-3 sm:grid-cols-2'>
          <div data-anno='schedule:7-1'>
            <DatePicker
              label={draft.repeat === 'none' ? '일자' : '시작 일자'}
              required
              value={draft.date}
              error={errors.date}
              onChange={(value) => change({ date: value })}
            />
          </div>
          <div data-anno='schedule:7-2'>
            <TimePicker
              label={`시작 시각 (${zoneLabel(inputZone, firstInstant)})`}
              required
              value={draft.time}
              error={errors.time}
              onChange={(value) => change({ time: value })}
            />
          </div>
        </div>

        {inputInstant && viewerZone !== inputZone && (
          <p className='type-label-sm text-fg-muted' aria-live='polite'>
            {scheduleZoneTitle(viewerZone)} 기준 · {localDateTime(inputInstant, viewerZone)}
          </p>
        )}

        {ambiguousTimes.map(({ date, choices }) => (
          <Select
            key={date}
            label={`${date} 시각 구분`}
            helper='이날은 같은 시각이 두 번 있습니다. 시계 전환 전후 중 하나를 선택해 주세요.'
            value={choices.some((c) => c.scheduledAt === draft.occurrences?.[date]) ? draft.occurrences![date] : ''}
            onChange={(e) => change({ occurrences: { ...draft.occurrences, [date]: e.target.value } })}
          >
            <option value='' disabled>
              시각을 선택해 주세요
            </option>
            {choices.map((choice) => (
              <option key={choice.scheduledAt} value={choice.scheduledAt}>
                {choice.label}
              </option>
            ))}
          </Select>
        ))}

        <div data-anno='schedule:7-3' className='flex flex-col gap-1.5'>
          <span className='type-label-lg text-neutral-800'>반복</span>
          <div role='group' aria-label='반복' className='flex flex-wrap gap-1.5'>
            {repeatOptions.map((o) => {
              const on = draft.repeat === o.key;
              return (
                <FilterChip key={o.key} selected={on} selectMode='single' onClick={() => change({ repeat: o.key })}>
                  {o.label}
                </FilterChip>
              );
            })}
          </div>
          {draft.repeat === 'weekly' && (
            <div data-anno='schedule:7-8' className='mt-1 flex flex-col gap-1'>
              <div role='group' aria-label='반복 요일' className='flex flex-wrap gap-1'>
                {WEEK_ORDER.map((d) => {
                  const on = draft.weekdays.includes(d);
                  return (
                    <FilterChip
                      key={d}
                      selected={on}
                      selectMode='single'
                      aria-label={`${DOW_LABEL[d]}요일`}
                      onClick={() => toggleWeekday(d)}
                      className='w-9 justify-center px-0'
                    >
                      {DOW_LABEL[d]}
                    </FilterChip>
                  );
                })}
              </div>
              {errors.weekdays && <p className='type-label-sm text-error-700'>{errors.weekdays}</p>}
            </div>
          )}
        </div>

        {draft.repeat !== 'none' && (
          <div data-anno='schedule:7-4' className='sm:max-w-[18rem]'>
            <DatePicker
              label='종료일'
              labelHint={`이 날까지 · 시작부터 최대 ${REPEAT_SPAN_LABEL}`}
              required
              min={draft.date}
              max={maxUntil(draft.date)}
              value={draft.until}
              error={live.until ?? errors.until}
              onChange={(value) => change({ until: value })}
            />
          </div>
        )}

        {timeChanges.length > 0 && (
          <div className='type-label-sm text-warning-700' role='status'>
            {timeChanges.map((change) => (
              <p key={change.at}>
                {dateWithDow(wallParts(new Date(change.at), viewerZone).date)} 회차부터 {scheduleZoneTitle(viewerZone)}{' '}
                기준 {change.before} → {change.after} · 서머타임
              </p>
            ))}
          </div>
        )}

        <div data-anno='schedule:7-5'>
          <Input
            label='제목'
            labelHint={`선택 · ${draft.title.trim().length}/${TITLE_MAX}`}
            placeholder={
              draft.repeat === 'none' ? '예: 3장 저장소와 검색' : '반복하면 모든 회차에 같은 제목이 붙습니다'
            }
            value={draft.title}
            error={errors.title}
            onChange={(ev) => change({ title: ev.target.value })}
          />
        </div>

        <div data-anno='schedule:7-6' className='rounded-control border border-border px-3.5 py-2.5 type-body-sm'>
          {plan && preview && first && firstInstant ? (
            <>
              <p className='flex flex-wrap items-baseline gap-x-3 font-semibold text-fg'>
                <span>
                  {plan.dates.length === 1 ? (
                    <>
                      <span className='tnum'>{preview.from}</span>회차로 추가됩니다
                    </>
                  ) : (
                    <>
                      회차 <span className='tnum'>{plan.dates.length}</span>개 ·{' '}
                      <span className='tnum'>
                        {preview.from}~{preview.to}
                      </span>
                      회차로 추가됩니다
                    </>
                  )}
                </span>
                <span className='tnum type-label-sm font-normal text-fg-secondary'>
                  {plan.dates.length > 1 ? '첫 회차 ' : ''}
                  {first}
                </span>
              </p>
              <ul className='mt-1 flex flex-col gap-0.5 type-label-sm text-fg-secondary'>
                {plan.dates.length > 1 && (
                  <li className='tnum'>
                    {dayLabel(first)} ~ {dayLabel(plan.dates[plan.dates.length - 1])}
                  </li>
                )}

                {plan.skipped.length > 0 && (
                  <li className='text-warning-700'>
                    건너뜀 <b className='tnum'>{plan.skipped.length}</b>개:{' '}
                    {plan.skipped.map((s) => `${dayLabel(s.date)} ${s.reason}`).join(', ')}
                  </li>
                )}
                {preview.shifted > 0 && (
                  <li>
                    기존 회차 <b className='tnum'>{preview.shifted}</b>개의 번호가 뒤로 밀립니다.
                  </li>
                )}
              </ul>
            </>
          ) : touched && errors.form ? (
            <p className='font-semibold text-error-700'>{errors.form}</p>
          ) : (
            <p className='text-fg-muted'>
              일자와 시작 시각을 정하면 몇 회차가 되는지 보여 드립니다. 반복은 시작부터 {REPEAT_SPAN_LABEL}까지.
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
}
