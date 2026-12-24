'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

import { Button } from './Button';
import { Checkbox } from './Checkbox';
import { cx } from './cx';
import {
  attendedDays,
  changedCells,
  DAY_ATTENDANCE_STATUSES,
  dayRate,
  monthDays,
  nextDayStatus,
  setDayCell,
  type DayAttendanceBook,
  type DayAttendanceStatus,
} from './day-attendance';
import { Select } from './Field';
import { HelpPopover } from './HelpPopover';
import { Modal } from './Modal';
import { SelectionCount, TableActionBar } from './TableActionBar';

/**
 * 날짜 출석 판 — 멤버 × 그 달 1일~말일. design-system.md §9-6-1.
 *
 * 클럽 기수의 출석부다. 구글 시트와 같은 모양이라 열이 회차가 아니라 날짜다.
 * `onSubmit` 이 없으면 보기만(크루), 있으면 칸 누르기 · 고르기 · 일괄 변경 · 참여 중단 · 저장(캡틴).
 * 칸을 눌러도 저장하지 않는다 — 「저장」으로 한 번에 보낸다. 참여 중단 · 취소도 그때까지 고친 칸과 함께 보낸다.
 */

export type DayBoardMember = {
  id: string;
  name: string;
  /** 「출석부 표시」 질문(2개까지)의 답 — `extraLabels` 와 같은 순서, 답이 없으면 그 자리는 null. */
  extras?: Array<string | null>;
  /** 참여 중단한 날 「YYYY-MM-DD」. 이 뒤 칸은 잠긴다. */
  leftOn?: string;
  /** 서버 출석률 0~1 — 고친 칸이 없는 줄은 이 값. null 은 기록 없음. 없으면 칸으로 계산한다. */
  serverRate?: number | null;
};

export type DayBoardSubmit = {
  book: DayAttendanceBook;
  /** 오늘로 참여 중단할 멤버. */
  withdraw: string[];
  /** 참여 중단을 취소할 멤버. */
  reinstate: string[];
};

export interface DayAttendanceBoardProps {
  /** 「YYYY-MM」 — `days` 가 없으면 열은 이 달의 1일~말일. */
  month: string;
  /** 열로 둘 날짜(오름차순). 기수 기간이 달력 한 달과 다를 때 넘긴다. */
  days?: string[];
  /** 오늘 「YYYY-MM-DD」(KST). 뒤의 칸은 휴가만 미리 넣는다. 지난 달이면 말일보다 뒤다. */
  today: string;
  members: DayBoardMember[];
  /** 저장된 기록. */
  book: DayAttendanceBook;
  /** 신청 답 열의 머리(「목표 시간」) — 질문마다 한 열, 2개까지. 비면 열이 없다. */
  extraLabels?: string[];
  /** 보는 사람 — 줄을 맨 위에 두고 「나」를 붙인다. */
  meId?: string;
  /** 「?」 첫 줄 — 누가 어떻게 입력하는지. */
  note: string;
  /** 제목 바로 오른쪽(달 넘기기). 저장 안 한 칸이 있는지를 받는다. */
  titleExtra?: (dirty: boolean) => ReactNode;
  /** 기록을 둘 수 있는 날(회차가 있는 날). 없으면 모든 날. */
  cellDays?: string[];
  /** 고치기 — 없으면 보기 전용. */
  onSubmit?: (submit: DayBoardSubmit) => void;
  /** 진행 중인 기수 — 참여 중단 · 취소가 열린다. 지난 기수는 기록 고치기만. */
  current?: boolean;
  /** 저장 중 — 버튼을 잠근다. */
  saving?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
}

// 색 · 고친 칸 테두리는 회차 출석부(§9-6)와 같다. 칸이 28~31개라 글자는 첫 글자만
const CELL: Record<DayAttendanceStatus, string> = {
  present: 'bg-success-100 text-success-700',
  late: 'bg-warning-100 text-warning-700',
  absent: 'bg-error-50 text-error-700',
  excused: 'bg-surface-2 text-fg-secondary',
};
const CHANGED_RING: Record<DayAttendanceStatus, string> = {
  present: 'ring-success-700',
  late: 'ring-warning-700',
  absent: 'ring-error-700',
  excused: 'ring-fg-secondary',
};
const SHORT: Record<DayAttendanceStatus, string> = { present: '출', late: '지', absent: '결', excused: '휴' };
const LABEL: Record<DayAttendanceStatus, string> = { present: '출석', late: '지각', absent: '결석', excused: '휴가' };
const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];

const weekdayOf = (day: string) => WEEKDAY[new Date(`${day}T00:00:00Z`).getUTCDay()];
const shortDate = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}(${weekdayOf(day)})`;

function BoardHelp({ note }: { note: string }) {
  return (
    <HelpPopover label='출석 판 설명'>
      <p className='font-semibold text-fg'>{note}</p>
      <ul className='mt-2 space-y-1.5'>
        {DAY_ATTENDANCE_STATUSES.map((k) => (
          <li key={k} className='flex items-center gap-1.5'>
            <span className={cx('grid h-5 w-5 place-items-center rounded-sm type-label-sm', CELL[k])}>{SHORT[k]}</span>
            {LABEL[k]}
            {k === 'late' && ' (0.5일)'}
          </li>
        ))}
        <li className='flex items-center gap-1.5'>
          <span className='h-5 w-5 rounded-sm bg-surface-1' />
          기록 없음
        </li>
      </ul>
    </HelpPopover>
  );
}

/**
 * 일괄 변경 드롭다운 — 「적용」 없이 고르면 반영한다(§9-7-1). 키보드로 옮기는 동안은 보이기만 하고
 * Enter · 칸을 떠날 때 반영한다 — 화살표로 훑기만 해도 고른 사람 전원에게 얹히지 않게.
 */
function ApplyOnPick({
  disabled,
  onPick,
}: {
  disabled: boolean;
  onPick: (value: DayAttendanceStatus | 'clear') => void;
}) {
  const [pending, setPending] = useState('');
  const keyboard = useRef(false);
  function commit(v: string) {
    setPending('');
    if (v) onPick(v as DayAttendanceStatus | 'clear');
  }
  return (
    <Select
      size='sm'
      aria-label='바꿀 기록'
      disabled={disabled}
      value={pending}
      onPointerDown={() => {
        keyboard.current = false;
      }}
      onKeyDown={(e) => {
        keyboard.current = true;
        if (e.key === 'Enter') {
          e.preventDefault();
          commit(pending);
        }
        if (e.key === 'Escape') setPending('');
      }}
      onChange={(e) => (keyboard.current ? setPending(e.target.value) : commit(e.target.value))}
      onBlur={() => pending && commit(pending)}
    >
      <option value=''>기록</option>
      {DAY_ATTENDANCE_STATUSES.map((s) => (
        <option key={s} value={s}>
          {LABEL[s]}
        </option>
      ))}
      <option value='clear'>기록 지우기</option>
    </Select>
  );
}

export function DayAttendanceBoard({
  month,
  days: periodDays,
  today,
  members,
  book,
  extraLabels = [],
  meId,
  note,
  titleExtra,
  cellDays,
  onSubmit,
  current = false,
  saving = false,
  onDirtyChange,
}: DayAttendanceBoardProps) {
  const editing = onSubmit !== undefined;
  const [draft, setDraft] = useState(book);
  useEffect(() => setDraft(book), [book]);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [bulkDay, setBulkDay] = useState('');
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [reinstating, setReinstating] = useState<DayBoardMember | null>(null);

  const changed = editing ? changedCells(book, draft) : 0;
  const dirty = changed > 0;
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  const days = periodDays ?? monthDays(month);
  const recordable = new Set(cellDays ?? days);
  const pastDays = days.filter((d) => d <= today && recordable.has(d));
  const rank = (m: DayBoardMember) => (m.id === meId ? 0 : m.leftOn ? 2 : 1);
  const rows = [...members].sort((a, b) => rank(a) - rank(b));
  const active = members.filter((m) => !m.leftOn);
  const selected = active.filter((m) => picked.has(m.id));
  const dayForBulk = pastDays.includes(bulkDay) ? bulkDay : (pastDays[pastDays.length - 1] ?? '');
  const shown = editing ? draft : book;
  const counts = days.map((d) => rows.filter((m) => ['present', 'late'].includes(shown[m.id]?.[d] ?? '')).length);
  const lead = editing;

  // 오늘 뒤 칸도 누를 수 있다 — 미리 내는 휴가만 돈다(nextDayStatus). 참여 중단한 날 뒤는 잠긴다
  const editable = (m: DayBoardMember, day: string) =>
    editing && recordable.has(day) && !(m.leftOn && day > m.leftOn);

  // 한꺼번에 바꾸기는 오늘까지만 — dayForBulk 가 pastDays(오늘까지) 안에서만 고른다
  function applyBulk(v: DayAttendanceStatus | 'clear') {
    let next = draft;
    for (const m of selected)
      if (editable(m, dayForBulk)) next = setDayCell(next, m.id, dayForBulk, v === 'clear' ? undefined : v);
    setDraft(next);
  }

  function submit(withdraw: string[] = [], reinstate: string[] = []) {
    // 참여 중단하는 사람의 오늘 뒤 칸(미리 낸 휴가)은 지운다 — 중단한 날 뒤 칸은 잠겨 다시 못 지운다.
    // 서버는 같은 요청에서 칸을 먼저 쓰고 중단 날짜를 나중에 적으므로 이 지우기는 통과한다
    let book = draft;
    for (const id of withdraw)
      for (const d of Object.keys(book[id] ?? {})) if (d > today) book = setDayCell(book, id, d, undefined);
    onSubmit?.({ book, withdraw, reinstate });
  }

  const pickAll = () => setPicked(selected.length === active.length ? new Set() : new Set(active.map((m) => m.id)));
  const pickOne = (id: string) =>
    setPicked((cur) => {
      const n = new Set(cur);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div>
      <div className='mb-4 flex flex-wrap items-center gap-x-4 gap-y-2'>
        <h2 className='type-title-md'>
          출석
          <span className='tnum ml-2 type-label-lg text-fg-muted'>전체 {members.length}</span>
          <span className='ml-1'>
            <BoardHelp note={note} />
          </span>
        </h2>
        {titleExtra?.(dirty)}
      </div>

      {/* overflow-clip — 카드 모서리는 자르되 스크롤 상자는 만들지 않는다. 그래야 작업 바가 화면 위에 붙는다 */}
      <div className='card overflow-clip'>
        {editing && (
          <TableActionBar
            position='top'
            className='border-b border-border bg-surface-raised px-4'
            selection={
              <>
                {/* 전체 수는 제목 옆 「전체 N」 하나 — 작업 바는 고른 수만 (회차 출석부 · POL-0008 「표 맨 위 작업 바」) */}
                <SelectionCount count={selected.length} unit='명' />
                <Select
                  size='sm'
                  aria-label='바꿀 날짜'
                  disabled={selected.length === 0}
                  value={dayForBulk}
                  onChange={(e) => setBulkDay(e.target.value)}
                >
                  {pastDays.map((d) => (
                    <option key={d} value={d}>
                      {shortDate(d)}
                    </option>
                  ))}
                </Select>
                <ApplyOnPick disabled={saving || selected.length === 0} onPick={applyBulk} />
                {current && (
                  <Button
                    size='sm'
                    variant='danger'
                    disabled={saving || selected.length === 0}
                    onClick={() => setWithdrawOpen(true)}
                  >
                    참여 중단
                  </Button>
                )}
                {selected.length > 0 && (
                  <Button size='sm' variant='tertiary' onClick={() => setPicked(new Set())}>
                    선택 해제
                  </Button>
                )}
              </>
            }
            save={
              <>
                {dirty && <span className='tnum type-label-sm text-fg-muted'>저장 안 한 칸 {changed}</span>}
                {dirty && (
                  <Button variant='tertiary' size='sm' onClick={() => setDraft(book)} disabled={saving}>
                    변경 취소
                  </Button>
                )}
                <Button size='sm' onClick={() => submit()} loading={saving} disabled={!dirty}>
                  저장
                </Button>
              </>
            }
          />
        )}
        <div className='overflow-x-auto'>
          <table className='min-w-full border-separate border-spacing-0 type-body-sm'>
            <thead>
              <tr>
                {lead && (
                  <th className='sticky left-0 z-10 w-10 bg-surface-raised px-3 py-3'>
                    <Checkbox
                      label='전체 선택'
                      hideLabel
                      checked={active.length > 0 && selected.length === active.length}
                      indeterminate={selected.length > 0 && selected.length < active.length}
                      disabled={active.length === 0}
                      onChange={pickAll}
                    />
                  </th>
                )}
                <th
                  className={cx(
                    'sticky z-10 w-24 min-w-24 whitespace-nowrap bg-surface-raised px-3 py-3 text-left type-label-sm text-fg-muted sm:w-32 sm:min-w-32',
                    lead ? 'left-10' : 'left-0',
                  )}
                >
                  닉네임
                </th>
                {extraLabels.map((label, i) => (
                  // 휴대폰에서는 날짜 칸이 보이도록 열을 숨기고 닉네임 아래에 작게 둔다
                  <th
                    key={i}
                    className='hidden max-w-32 whitespace-nowrap px-2 py-3 text-left type-label-sm text-fg-muted sm:table-cell'
                  >
                    <span className='block truncate' title={label}>
                      {label}
                    </span>
                  </th>
                ))}
                {days.map((d) => (
                  <th
                    key={d}
                    className={cx(
                      'min-w-9 px-0.5 py-1 text-center type-label-sm',
                      d === today ? 'text-brand' : d > today ? 'text-fg-muted' : 'text-fg-secondary',
                    )}
                  >
                    <span className='tnum block'>
                      {d.slice(0, 7) === month ? Number(d.slice(8)) : `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`}
                    </span>
                    <span className='block text-fg-muted'>{d === today ? '오늘' : weekdayOf(d)}</span>
                  </th>
                ))}
                <th className='sticky right-0 z-10 min-w-16 whitespace-nowrap bg-surface-raised px-3 py-3 text-center type-label-sm text-fg-muted'>
                  출석률
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => {
                const row = shown[m.id];
                // 고친 칸이 없으면 서버 값 — 산식은 서버가 정본이다. 고쳤으면 저장 전 미리보기
                const edited = editing && changedCells({ [m.id]: book[m.id] ?? {} }, { [m.id]: row ?? {} }) > 0;
                const rate =
                  !edited && m.serverRate !== undefined
                    ? m.serverRate === null
                      ? undefined
                      : Math.round(m.serverRate * 100)
                    : dayRate(row);
                return (
                  <tr key={m.id} className={cx(m.leftOn && 'text-fg-muted', m.id === meId && 'font-semibold')}>
                    {lead && (
                      <td className='sticky left-0 z-10 border-t border-border bg-surface-raised px-3 py-1'>
                        {!m.leftOn && (
                          <Checkbox
                            label={`${m.name} 선택`}
                            hideLabel
                            checked={picked.has(m.id)}
                            onChange={() => pickOne(m.id)}
                          />
                        )}
                      </td>
                    )}
                    <td
                      className={cx(
                        'sticky z-10 border-t border-border bg-surface-raised px-3 py-1',
                        lead ? 'left-10' : 'left-0',
                      )}
                    >
                      <span className='block max-w-24 truncate type-label-lg sm:max-w-32' title={m.name}>
                        {m.name}
                        {m.id === meId && <span className='ml-1 type-label-sm text-brand'>나</span>}
                      </span>
                      {/* 휴대폰은 답 열 대신 이름 아래 — 빈 답도 「-」로 자리를 지켜 어느 질문의 답인지 섞이지 않게 */}
                      {extraLabels.length > 0 &&
                        m.extras?.some(Boolean) &&
                        extraLabels.map((label, i) => (
                          <span
                            key={i}
                            title={`${label}: ${m.extras?.[i] ?? '-'}`}
                            className='tnum block max-w-24 truncate whitespace-nowrap type-label-sm text-fg-muted sm:hidden'
                          >
                            {m.extras?.[i] || '-'}
                          </span>
                        ))}
                      {m.leftOn && (
                        <span className='block whitespace-nowrap type-label-sm text-fg-muted'>
                          {shortDate(m.leftOn)} 참여 중단
                        </span>
                      )}
                      {editing && current && m.leftOn && (
                        <Button size='sm' variant='tertiary' disabled={saving} onClick={() => setReinstating(m)}>
                          참여 중단 취소
                        </Button>
                      )}
                    </td>
                    {extraLabels.map((_, i) => {
                      const answer = m.extras?.[i];
                      return (
                        <td
                          key={i}
                          className='tnum hidden max-w-32 whitespace-nowrap border-t border-border px-2 py-1 type-label-sm sm:table-cell'
                        >
                          {answer ? (
                            <span className='block truncate' title={answer}>
                              {answer}
                            </span>
                          ) : (
                            <span className='text-fg-muted'>-</span>
                          )}
                        </td>
                      );
                    })}
                    {days.map((d) => {
                      const v = row?.[d];
                      const isChanged = editing && book[m.id]?.[d] !== v;
                      const label = `${m.name} ${shortDate(d)} ${v ? LABEL[v] : '기록 없음'}`;
                      const cls = cx(
                        'grid h-8 w-full place-items-center rounded-sm tnum transition-colors',
                        editing ? 'type-label-lg' : 'type-label-sm',
                        v ? CELL[v] : d > today || m.leftOn ? 'text-fg-muted' : 'bg-surface-1 text-fg-muted',
                        isChanged && cx('ring-2', v ? CHANGED_RING[v] : 'ring-border-strong'),
                      );
                      return (
                        <td key={d} className='border-t border-border px-0.5 py-1'>
                          {editable(m, d) ? (
                            <button
                              // ui-native: 출석부 칸 — 칸 전체가 누르는 곳이고 누를 때마다 값이 돈다
                              type='button'
                              aria-label={isChanged ? `${label} · 저장되지 않음` : label}
                              title={
                                d > today
                                  ? '오늘 뒤는 휴가만 미리 넣을 수 있습니다'
                                  : '눌러서 출석 → 지각 → 결석 → 휴가 → 기록 없음'
                              }
                              disabled={saving}
                              onClick={() => setDraft(setDayCell(draft, m.id, d, nextDayStatus(v, d > today)))}
                              className={cx(cls, !v && 'hover:bg-surface-2')}
                            >
                              {v ? SHORT[v] : ''}
                            </button>
                          ) : (
                            <span role='img' aria-label={label} className={cls}>
                              {v ? SHORT[v] : ''}
                            </span>
                          )}
                        </td>
                      );
                    })}
                    <td className='tnum sticky right-0 z-10 min-w-16 whitespace-nowrap border-t border-border bg-surface-raised px-3 py-1 text-center type-label-sm'>
                      <span className='block text-fg'>{rate === undefined ? '-' : `${rate}%`}</span>
                      <span className='block text-fg-muted'>출석 {attendedDays(row)}일</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className='bg-surface-1'>
                {lead && <td className='sticky left-0 z-10 bg-surface-1' />}
                <td
                  className={cx(
                    'sticky z-10 whitespace-nowrap bg-surface-1 px-3 py-1.5 type-label-sm text-fg-muted',
                    lead ? 'left-10' : 'left-0',
                  )}
                >
                  출석 · 지각
                </td>
                {extraLabels.map((_, i) => (
                  <td key={i} className='hidden sm:table-cell' />
                ))}
                {days.map((d, i) => (
                  <td key={d} className='tnum px-0.5 py-1.5 text-center type-label-sm text-fg-secondary'>
                    {d <= today ? counts[i] : ''}
                  </td>
                ))}
                <td className='sticky right-0 z-10 bg-surface-1' />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      <Modal
        open={withdrawOpen}
        onClose={() => setWithdrawOpen(false)}
        title='참여 중단'
        description={`오늘(${shortDate(today)})로 참여가 끝납니다.`}
        busy={saving}
        footer={
          <>
            <Button variant='secondary' data-autofocus onClick={() => setWithdrawOpen(false)}>
              취소
            </Button>
            <Button
              variant='destructive'
              onClick={() => {
                submit(
                  selected.map((m) => m.id),
                  [],
                );
                setPicked(new Set());
                setWithdrawOpen(false);
              }}
            >
              {selected.length}명 참여 중단
            </Button>
          </>
        }
      >
        <p className='type-label-lg text-fg'>{selected.map((m) => m.name).join(', ')}</p>
        <ul className='mt-2 list-disc space-y-1 pl-5 type-body-sm text-fg-secondary'>
          <li>오늘 뒤의 날짜는 입력할 수 없습니다.</li>
          <li>다음 달 기수를 만들 때 이어서 참여할 멤버에서 빠집니다.</li>
          {dirty && <li>저장 안 한 칸 {changed}개도 함께 저장됩니다.</li>}
        </ul>
      </Modal>

      <Modal
        open={reinstating !== null}
        onClose={() => setReinstating(null)}
        title='참여 중단 취소'
        description={reinstating?.name}
        busy={saving}
        footer={
          <>
            <Button variant='secondary' data-autofocus onClick={() => setReinstating(null)}>
              닫기
            </Button>
            <Button
              onClick={() => {
                if (reinstating) submit([], [reinstating.id]);
                setReinstating(null);
              }}
            >
              참여 중단 취소
            </Button>
          </>
        }
      >
        <ul className='list-disc space-y-1 pl-5 type-body-sm text-fg-secondary'>
          <li>
            다시 참여 중으로 돌아갑니다. {reinstating?.leftOn ? shortDate(reinstating.leftOn) : ''} 뒤의 날짜도 입력할
            수 있습니다.
          </li>
          {dirty && <li>저장 안 한 칸 {changed}개도 함께 저장됩니다.</li>}
        </ul>
      </Modal>
    </div>
  );
}
