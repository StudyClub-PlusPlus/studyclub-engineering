'use client';

import { useEffect, useRef, useState } from 'react';

import {
  Button,
  Checkbox,
  cx,
  Input,
  Modal,
  Select,
  SelectionCount,
  TableActionBar,
  TimePicker,
  DatePicker,
} from '@studyclub/ui';
import { Plus } from 'lucide-react';

import { FoldField } from './FoldField';
import { ZoneValue } from '@/components/ZoneValue';
import { AddMeetingDialog } from '@/features/schedule/AddMeetingDialog';
import {
  isKickoff,
  meetingLabel,
  TITLE_MAX,
  validateEdit,
  type DraftErrors,
  type Meeting,
  type Person,
  type ScheduleGroup,
} from '@/features/schedule/meetings';
import type { MeetingPatch } from '@/features/schedule/store';
import { dateWithDow, dayLabel, wallParts, tzAbbr, zoneLabel } from '@/features/schedule/time';
import { useDisplayTimeZone, useLockDisplayTimeZone } from '@/lib/use-display-timezone';
import { resolveDateField } from '@/lib/wall-time';

/**
 * 일정 표 — 고른 반의 회차. 사용자 사이트 스터디 일정 표와 같은 표다 (navigator-register-sessions PRD §3 ~ §10).
 *
 * 예정 회차의 칸(일자 · 시각 · 제목 · 발표자)을 바로 고치고, 여러 줄을 「저장」으로 한 번에 보낸다.
 * 지우는 길은 체크박스 하나다. 킥오프와 시작한 회차(흐린 줄)는 고치거나 지울 수 없다 — 출석이 걸려 있다.
 * 킥오프는 스터디에 하나다 — 일시는 정보 탭(스터디 수정)의 킥오프 칸에서만 정하고, 표에서는 보기만 한다.
 * 끝난 스터디(`readOnly`)는 표를 보기만 한다 — 서버가 회차 쓰기를 409 STUDY_ENDED 로 막는다.
 * 백오피스는 옆 메뉴 때문에 본문이 좁아 제목 · 발표자 열을 좁혀 가로 스크롤 없이 둔다 (share 10-18 D12).
 */
export function ScheduleTable({
  group,
  meetings,
  people,
  pickable = people,
  onSave,
  onAdd,
  onDelete,
  onDirtyChange,
  startAdding = false,
  onStartedAdding,
  readOnly = false,
}: {
  group: ScheduleGroup;
  meetings: Meeting[];
  /** 발표자 칸에 이름을 적을 사람 — 참여를 중단한 사람도 지난 회차의 발표 기록에 남는다. */
  people: Person[];
  /** 발표자로 새로 고를 수 있는 사람. 없으면 `people`. 참여를 중단한 사람은 빠진다. */
  pickable?: Person[];
  /** 저장하지 못한 회차 ID 로 끝난다 — 그 줄의 고침은 남긴다. */
  onSave: (patches: Record<string, MeetingPatch>) => Promise<string[]>;
  onAdd: (input: { scheduledAts: string[]; title: string }) => void;
  onDelete: (ids: string[]) => void;
  onDirtyChange: (dirty: boolean) => void;
  /** 열자마자 회차 추가 창을 띄운다. */
  startAdding?: boolean;
  onStartedAdding?: () => void;
  /** 끝난 스터디 — 체크박스 · 작업 바 · 「회차 추가」 없이 보기만 한다. */
  readOnly?: boolean;
}) {
  const tz = group.time.tz;
  const [adding, setAdding] = useState(startAdding && !readOnly);
  const [checked, setChecked] = useState<Set<string>>(() => new Set());
  const [bulkConfirm, setBulkConfirm] = useState(false);
  /** 화면 문구 없이 스크린리더에만 결과를 알린다. */
  const [announce, setAnnounce] = useState('');
  /** 줄을 처음 고칠 때의 저장값. 저장할 때 발표자 칸이 「내가 바꾼 것」인지 이것과 견준다. */
  const bases = useRef<Record<string, RowDraft>>({});
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  /** 저장 요청이 끝나기 전까지 다시 누르지 못하게 한다 — 같은 PUT 이 두 번 나간다. */
  const [saving, setSaving] = useState(false);
  /** 표의 일자·시각을 어느 시간대로 보일지. 처음엔 반 시간대. */
  const zone = useDisplayTimeZone();

  const now = Date.now();
  const regular = meetings.filter((m) => !isKickoff(m));
  // 서버는 디스코드에서 일찍 시작한 회차도 시작으로 본다 — 시각이 안 됐어도 고치거나 지우지 않는다
  const started = (m: Meeting) => m.started === true || new Date(m.scheduledAt).getTime() <= now;
  const upcomingCount = regular.filter((m) => !started(m)).length;
  // 킥오프의 「킥오프」는 서버가 붙인 이름이다 — 회차 칸이 이미 말하므로 제목 칸에는 적은 제목만 둔다
  const writtenTitle = (m: Meeting) => (isKickoff(m) && m.title === '킥오프' ? '' : m.title);
  // 보기만 하는 표에 적은 제목이 하나도 없으면 빈 제목 열을 두지 않는다
  const showTitle = !readOnly || meetings.some((m) => writtenTitle(m));

  const saved = (m: Meeting): RowDraft => ({
    ...wallParts(new Date(m.scheduledAt), zone),
    scheduledAt: m.scheduledAt,
    title: m.title,
    presenter1: m.presenter1,
    presenter2: m.presenter2,
  });
  const valueOf = (m: Meeting) => drafts[m.id] ?? saved(m);
  const changedIds = meetings.filter((m) => drafts[m.id] && !sameRow(drafts[m.id], saved(m))).map((m) => m.id);
  const dirty = changedIds.length > 0;
  useLockDisplayTimeZone(dirty);

  // 고친 줄을 반영한 회차들로 같은 날 겹침을 본다 — 두 줄을 같은 날로 옮기는 것도 막아야 한다.
  const resolveRow = (m: Meeting, row = valueOf(m)) =>
    resolveDateField(row.date + 'T' + row.time, zone, { savedIso: m.scheduledAt, pickedIso: row.scheduledAt });
  const projected = meetings.map((m) => {
    const at = drafts[m.id] && resolveRow(m).iso;
    return at ? { ...m, ...wallParts(new Date(at), tz) } : m;
  });
  const errorsOf = (m: Meeting): RowErrors => {
    if (!changedIds.includes(m.id)) return {};
    const v = valueOf(m);
    const resolved = resolveRow(m);
    const found: RowErrors = resolved.iso
      ? validateEdit({ ...v, ...wallParts(new Date(resolved.iso), tz), scheduledAt: resolved.iso }, m.id, projected, tz)
      : { time: resolved.error ?? '일자와 시각을 정하세요.' };
    if (v.presenter1 && v.presenter1 === v.presenter2) found.presenter2 = '발표자1과 다른 사람을 고르세요.';
    return found;
  };
  const errorCount = changedIds.reduce((n, id) => {
    const m = meetings.find((x) => x.id === id);
    return n + (m ? Object.keys(errorsOf(m)).length : 0);
  }, 0);

  useEffect(() => {
    if (startAdding) onStartedAdding?.();
  }, [startAdding, onStartedAdding]);

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  function change(m: Meeting, patch: Partial<RowDraft>) {
    if (!bases.current[m.id]) bases.current[m.id] = saved(m);
    setAnnounce('');
    setDrafts((d) => ({ ...d, [m.id]: { ...(d[m.id] ?? saved(m)), ...patch } }));
  }

  function clearDrafts() {
    bases.current = {};
    setDrafts({});
  }

  function changeWall(m: Meeting, patch: { date?: string; time?: string }) {
    change(m, { ...patch, scheduledAt: undefined });
  }

  async function saveAll() {
    if (saving || !dirty || errorCount > 0) return;
    const patches: Record<string, MeetingPatch> = {};
    const sent: Record<string, RowDraft> = {};
    for (const id of changedIds) {
      const v = drafts[id];
      sent[id] = v;
      const before = bases.current[id];
      // 발표자 칸은 고치기 시작할 때와 달라진 것만 보낸다 — 그 사이 크루가 신청한 칸을 옛 값(빈칸)으로 덮지 않는다.
      const instant = resolveRow(
        meetings.find((m) => m.id === id)!,
        v,
      ).iso!;
      patches[id] = {
        ...wallParts(new Date(instant), tz),
        title: v.title,
        scheduledAt: instant,
        ...(v.presenter1 !== before?.presenter1 && { presenter1: v.presenter1 || null }),
        ...(v.presenter2 !== before?.presenter2 && { presenter2: v.presenter2 || null }),
      };
    }
    setSaving(true);
    let failed: Set<string>;
    try {
      failed = new Set(await onSave(patches));
    } finally {
      setSaving(false);
    }
    // 저장하지 못한 줄은 고침을 남긴다 — 고쳐서 다시 저장하거나 되돌릴 수 있게. 저장한 줄만 비운다.
    // 저장을 기다리는 동안 다시 고친 줄(보낸 값과 다른 초안)도 남긴다
    const done = changedIds.filter((id) => !failed.has(id));
    // 저장한 줄의 서버 값은 이제 보낸 값이다 — 남는 초안의 발표자 칸은 이것과 견준다
    for (const id of done) bases.current[id] = sent[id];
    setDrafts((d) => {
      const cleared = done.filter((id) => d[id] === sent[id]);
      for (const id of cleared) delete bases.current[id];
      return Object.fromEntries(Object.entries(d).filter(([id]) => !cleared.includes(id)));
    });
    setAnnounce(
      failed.size === 0
        ? `회차 ${done.length}개를 저장했습니다.`
        : `회차 ${done.length}개를 저장했고, ${failed.size}개는 저장하지 못해 고친 값을 남겨 두었습니다.`,
    );
  }

  function remove(targets: Meeting[]) {
    const ids = new Set(targets.map((t) => t.id));
    for (const id of ids) delete bases.current[id];
    onDelete([...ids]);
    setDrafts((d) => Object.fromEntries(Object.entries(d).filter(([id]) => !ids.has(id))));
    setAnnounce(
      targets.length === 1 ? `${meetingLabel(targets[0])}를 삭제했습니다.` : `회차 ${targets.length}개를 삭제했습니다.`,
    );
    setBulkConfirm(false);
    setChecked(new Set());
  }

  // 지울 수 있는 회차 — 예정된 정규 회차만
  const deletable = readOnly ? [] : meetings.filter((m) => !isKickoff(m) && !started(m));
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

  const noMeetings = (
    <div className='px-6 py-10 text-center type-body-sm text-fg-muted'>
      <p>아직 회차가 없습니다.</p>
      {!readOnly && (
        <Button size='sm' className='mt-3' leadingIcon={<Plus size={15} />} onClick={() => setAdding(true)}>
          회차 추가
        </Button>
      )}
    </div>
  );

  return (
    <div className='flex flex-col gap-4'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <h2 className='type-title-md'>
          일정
          <span className='tnum ml-2 type-label-lg text-fg-muted'>
            전체 {regular.length} · 예정 {upcomingCount}
          </span>
        </h2>
        {!readOnly && regular.length > 0 && (
          // 고른 것과 상관없는 일이라 작업 바가 아니라 제목 줄에 둔다. 강조는 작업 바 「저장」 하나라 보조 버튼이다.
          // 정규 회차가 없으면 빈 칸 안에 채운 버튼 하나만 둔다 — 서버가 붙여 준 킥오프만 있어도 그렇다
          <Button variant='secondary' size='sm' leadingIcon={<Plus size={15} />} onClick={() => setAdding(true)}>
            회차 추가
          </Button>
        )}
      </div>

      <p className='sr-only' aria-live='polite'>
        {announce}
      </p>

      {adding && (
        <AddMeetingDialog
          group={group}
          existing={meetings}
          onCancel={() => setAdding(false)}
          onAdd={(input, label) => {
            onAdd(input);
            setAdding(false);
            setAnnounce(`회차를 추가했습니다. ${label}`);
          }}
        />
      )}

      {meetings.length === 0 ? (
        <div className='card'>{noMeetings}</div>
      ) : (
        // overflow-clip — 카드 모서리는 자르되 스크롤 상자는 만들지 않는다. 그래야 작업 바가 화면 위에 붙는다
        <div className='card overflow-clip'>
          {/* 표 맨 위 작업 바 — 왼쪽은 고른 회차 삭제, 오른쪽은 저장 (POL-0008). 삭제는 고르기 전에도 늘 보인다.
              고칠 수 있는 정규 회차가 없으면(킥오프만 · 끝난 스터디) 둘 다 할 일이 없어 두지 않는다 */}
          {!readOnly && regular.length > 0 && (
            <TableActionBar
              className='top-[var(--table-action-bar-top,4rem)] bottom-auto border-b border-border bg-surface-raised px-4'
              selection={
                <>
                  <SelectionCount count={picked.length} unit='개' />
                  <Button
                    size='sm'
                    variant='danger'
                    disabled={picked.length === 0}
                    title={picked.length === 0 ? '지울 회차를 왼쪽 체크박스로 고르세요' : undefined}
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
                <span className='flex items-center gap-2'>
                  {errorCount > 0 && <p className='mr-1 type-label-sm text-error-700'>고칠 칸 {errorCount}개</p>}
                  {dirty && (
                    <Button variant='tertiary' size='sm' onClick={clearDrafts} disabled={saving}>
                      변경 취소
                    </Button>
                  )}
                  <Button size='sm' onClick={saveAll} disabled={saving || !dirty || errorCount > 0}>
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
                showTitle ? 'min-w-[56rem]' : 'min-w-[40rem]',
              )}
            >
              <thead>
                <tr className='text-left type-label-sm text-fg-muted'>
                  {!readOnly && (
                    <th className='w-10 py-3 pl-4'>
                      <Checkbox
                        label=''
                        aria-label='지울 수 있는 회차 전체 선택'
                        checked={allChecked}
                        disabled={deletable.length === 0}
                        indeterminate={picked.length > 0 && !allChecked}
                        onChange={() => setChecked(allChecked ? new Set() : new Set(deletable.map((m) => m.id)))}
                      />
                    </th>
                  )}
                  <th className='w-24 px-4 py-3 text-center'>회차</th>
                  <th className='w-36 px-2 py-3'>일자</th>
                  <th className='w-32 px-2 py-3'>
                    <ZoneValue>시각 ({zoneLabel(zone)})</ZoneValue>
                  </th>
                  {showTitle && <th className='w-60 px-2 py-3 text-center'>제목</th>}
                  <th className='w-32 px-2 py-3 text-center'>발표자1</th>
                  <th className='w-32 px-2 py-3 text-center'>발표자2</th>
                </tr>
              </thead>
              <tbody>
                {meetings.map((m) => {
                  const past = started(m);
                  const kickoff = isKickoff(m);
                  const shown = wallParts(new Date(m.scheduledAt), zone);
                  const v = valueOf(m);
                  const errors = errorsOf(m);
                  // 킥오프는 표에서 고치지 않는다 — 정보 탭의 킥오프 칸으로만
                  const editable = !readOnly && !past && !kickoff;
                  const wall = v;
                  const resolved = drafts[m.id] ? resolveRow(m) : undefined;
                  const cell = 'border-t border-border px-2 py-1.5 align-top';

                  const presenterCell = (slot: 'presenter1' | 'presenter2') => {
                    if (kickoff) return <span className='inline-block py-1.5 text-fg-muted'>-</span>;
                    if (editable) {
                      return (
                        <PresenterSelect
                          label={`${meetingLabel(m)} ${slot === 'presenter1' ? '발표자1' : '발표자2'}`}
                          placeholder={slot === 'presenter1' ? '발표자 1' : '발표자 2'}
                          people={pickable}
                          value={v[slot]}
                          onChange={(id) => change(m, { [slot]: id })}
                        />
                      );
                    }
                    const name = people.find((p) => p.id === m[slot])?.name;
                    return <span className={cx('inline-block py-1.5', !name && 'text-fg-muted')}>{name ?? '-'}</span>;
                  };

                  return (
                    <tr
                      key={m.id}
                      title={!readOnly && kickoff ? '킥오프 일시는 정보 탭에서 바꾸세요.' : undefined}
                      className={cx(
                        // 시작한 회차는 흐린 글자 — 상태 열 없이도 고칠 수 없는 줄임을 알린다
                        past && 'text-fg-muted',
                        kickoff && 'bg-surface-1',
                        changedIds.includes(m.id) && 'bg-brand-subtle/40',
                        bulkConfirm && checked.has(m.id) && 'bg-error-50',
                      )}
                    >
                      {!readOnly && (
                        <td className='border-t border-border py-2.5 pl-4 align-middle'>
                          {!kickoff && !past && (
                            <Checkbox
                              label=''
                              aria-label={`${meetingLabel(m)} 선택`}
                              checked={checked.has(m.id)}
                              onChange={() => toggle(m.id)}
                            />
                          )}
                        </td>
                      )}
                      <td className='tnum border-t border-border px-4 py-2.5 text-center align-middle font-semibold'>
                        {kickoff ? '킥오프' : m.no}
                        {past && <span className='sr-only'> (지난 회차 · 고칠 수 없음)</span>}
                      </td>
                      <td className={cx(cell, 'tnum')}>
                        {editable ? (
                          <ZoneValue as='div'>
                            <CellInput
                              label={`${meetingLabel(m)} 일자 (${zoneLabel(zone)})`}
                              value={wall.date}
                              error={errors.date}
                              onChange={(date) => changeWall(m, { date })}
                            />
                          </ZoneValue>
                        ) : (
                          <ZoneValue className='inline-block whitespace-nowrap py-1.5'>
                            {dateWithDow(shown.date)}
                          </ZoneValue>
                        )}
                      </td>
                      <td className={cx(cell, 'tnum')}>
                        {editable ? (
                          <>
                            <ZoneValue as='div'>
                              <TimePicker
                                size='sm'
                                aria-label={`${meetingLabel(m)} 시작 시각 (${zoneLabel(zone)})`}
                                value={wall.time}
                                error={errors.time}
                                onChange={(time) => changeWall(m, { time })}
                              />
                            </ZoneValue>
                            {resolved && resolved.choices.length > 1 && (
                              <FoldField
                                date={v.date}
                                choices={resolved.choices}
                                value={resolved.iso ?? undefined}
                                onChange={(scheduledAt) => change(m, { scheduledAt })}
                              />
                            )}
                          </>
                        ) : (
                          <ZoneValue className='inline-block py-1.5'>
                            {shown.time} {tzAbbr(zone, new Date(m.scheduledAt))}
                          </ZoneValue>
                        )}
                      </td>
                      {showTitle && (
                        <td className={cell}>
                          {editable ? (
                            <TitleInput
                              label={`${meetingLabel(m)} 제목`}
                              value={v.title}
                              error={errors.title}
                              onChange={(title) => change(m, { title })}
                            />
                          ) : writtenTitle(m) ? (
                            <span className='inline-block whitespace-pre-wrap break-words py-1.5'>
                              {writtenTitle(m)}
                            </span>
                          ) : (
                            <span className='block py-1.5 text-center text-fg-muted'>-</span>
                          )}
                        </td>
                      )}
                      <td className={cx(cell, 'text-center')}>{presenterCell('presenter1')}</td>
                      <td className={cx(cell, 'text-center')}>
                        {presenterCell('presenter2')}
                        {errors.presenter2 && <p className='mt-1 type-label-sm text-error-700'>{errors.presenter2}</p>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {/* 킥오프만 있는 반 — 서버는 스터디의 킥오프를 반마다 붙여 준다. 킥오프 줄은 두고 아래에 빈 안내를 잇는다 */}
          {regular.length === 0 && <div className='border-t border-border'>{noMeetings}</div>}
        </div>
      )}

      {/* 결정을 묻는 모달 — 취소가 기본 포커스. Enter 로 지워지면 안 된다 (POL-0008) */}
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
        <p className='type-body-sm text-fg-secondary'>
          {toDelete.length === 1
            ? `${meetingLabel(toDelete[0])}(${dayLabel(toDelete[0].date)})를 삭제할까요?`
            : `회차 ${toDelete.length}개(${toDelete.map((m) => meetingLabel(m)).join(', ')})를 삭제할까요?`}{' '}
          뒤 회차 번호는 당겨집니다. 되돌릴 수 없습니다.
        </p>
      </Modal>
    </div>
  );
}

/* ── 표 칸 ─────────────────────────────────────────────────────────────── */

type RowDraft = {
  scheduledAt?: string;
  date: string;
  time: string;
  title: string;
  presenter1: string;
  presenter2: string;
};

type RowErrors = DraftErrors & { presenter2?: string };

function sameRow(a: RowDraft, b: RowDraft): boolean {
  return (
    (!a.scheduledAt || !b.scheduledAt || Date.parse(a.scheduledAt) === Date.parse(b.scheduledAt)) &&
    a.date === b.date &&
    a.time === b.time &&
    a.title.trim() === b.title.trim() &&
    a.presenter1 === b.presenter1 &&
    a.presenter2 === b.presenter2
  );
}

function CellInput({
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
  return <DatePicker size='sm' aria-label={label} value={value} error={error} onChange={onChange} className='pl-2' />;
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
  people: Person[];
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
      {people.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </Select>
  );
}
