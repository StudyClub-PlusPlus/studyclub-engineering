'use client';

import { type ReactNode } from 'react';

import {
  ATTENDANCE_STATUSES,
  STATUS_LABEL,
  clubDays,
  clubRate,
  daysIn,
  isoDay,
  monthOf,
  shortDate,
  weekdayOf,
  type ClubBook,
  type ClubMember,
} from '@console/lib/clubs';
import type { AttendanceStatus } from '@studyclub/types';
import { HelpPopover, cx } from '@studyclub/ui';

import type { ClubSheet } from './sheet';

/**
 * 클럽 출석 판 — 멤버 × 그 달의 날짜. **지금 구글 시트와 같은 모양**이다.
 *
 * - 운영 콘솔(캡틴)은 칸을 눌러 값을 바꾼다 — 출석 → 지각 → 결석 → 휴가 → 기록 없음
 * - 사용자 사이트(멤버)는 같은 판을 보기만 한다
 *
 * 값은 스터디와 같은 출석 · 지각 · 결석 · 휴가다.
 */

// 색 · 고친 칸 테두리는 스터디 출석부(AttendanceTab)와 같다. 칸이 날짜(28~31개)라 글자는 첫 글자만 쓴다
const CELL: Record<AttendanceStatus, string> = {
  present: 'bg-success-100 text-success-700',
  late: 'bg-warning-100 text-warning-700',
  absent: 'bg-error-50 text-error-700',
  excused: 'bg-surface-2 text-fg-secondary',
};
const CHANGED_RING: Record<AttendanceStatus, string> = {
  present: 'ring-success-700',
  late: 'ring-warning-700',
  absent: 'ring-error-700',
  excused: 'ring-fg-secondary',
};
const SHORT: Record<AttendanceStatus, string> = { present: '출', late: '지', absent: '결', excused: '휴' };

type Anno = Partial<
  Record<'head' | 'legend' | 'table' | 'name' | 'extra' | 'dayHead' | 'cell' | 'total' | 'counts', string>
>;

/** 제목 옆 「?」 — 누가 입력하는지와 칸 글자의 뜻. 늘 펼쳐 두는 안내문은 두지 않는다(스터디 출석부와 같다) */
function BoardHelp({ note }: { note: string }) {
  return (
    <HelpPopover label='출석 판 설명'>
      <p className='font-semibold text-fg'>{note}</p>
      <ul className='mt-2 space-y-1.5'>
        {ATTENDANCE_STATUSES.map((k) => (
          <li key={k} className='flex items-center gap-1.5'>
            <span className={cx('grid h-5 w-5 place-items-center rounded-sm type-label-sm', CELL[k])}>{SHORT[k]}</span>
            {STATUS_LABEL[k]}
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

export function monthDays(today: string): string[] {
  const m = monthOf(today);
  return Array.from({ length: daysIn(m) }, (_, i) => isoDay(m, i + 1));
}

/** 이 칸을 고칠 수 있는가 — 참여 중단한 날 뒤는 잠긴다. 오늘 뒤는 휴가만 넣는다({@link nextValue}) */
export function editableCell(sheet: ClubSheet, m: ClubMember, day: string): boolean {
  return !(m.leftOn && day > m.leftOn);
}

/** 한 칸 바꾸기 — 값이 없으면 기록을 지운다 */
export function setCell(book: ClubBook, id: string, day: string, v: AttendanceStatus | undefined): ClubBook {
  const row = { ...(book[id] ?? {}) };
  if (v) row[day] = v;
  else delete row[day];
  return { ...book, [id]: row };
}

/** 누를 때 다음 값. 오늘 뒤는 미리 내는 휴가만 — 휴가 ↔ 기록 없음 */
function nextValue(cur: AttendanceStatus | undefined, future: boolean): AttendanceStatus | undefined {
  if (future) return cur === 'excused' ? undefined : 'excused';
  if (!cur) return ATTENDANCE_STATUSES[0];
  const i = ATTENDANCE_STATUSES.indexOf(cur);
  return i === ATTENDANCE_STATUSES.length - 1 ? undefined : ATTENDANCE_STATUSES[i + 1];
}

export function ClubBoard({
  sheet,
  title,
  titleExtra,
  note,
  toolbar,
  actionBar,
  onBook,
  baseline,
  lead,
  nameExtra,
  meId,
  anno = {},
}: {
  sheet: ClubSheet;
  /** 표 위 제목 — 옆에 「전체 N」과 「?」 (스터디 출석부와 같은 줄) */
  title: string;
  /** 제목 바로 오른쪽 — 달 넘기기 */
  titleExtra?: ReactNode;
  /** 「?」 첫 줄 — 누가 어떻게 입력하는지 */
  note: string;
  /** 제목 줄 오른쪽 */
  toolbar?: ReactNode;
  /** 카드 맨 위 작업 바 (캡틴의 고르기 · 저장) */
  actionBar?: ReactNode;
  /** 고치기 — 없으면 보기 */
  onBook?: (book: ClubBook) => void;
  /** 저장 전 값 — 바뀐 칸에 테두리 */
  baseline?: ClubBook;
  /** 맨 앞 칸 (캡틴의 고르기 상자) */
  lead?: { head: ReactNode; cell: (m: ClubMember) => ReactNode };
  /** 이름 아래 덧붙임 (참여 중단 취소) */
  nameExtra?: (m: ClubMember) => ReactNode;
  /** 사용자 사이트의 「나」 — 맨 위에 둔다 */
  meId?: string;
  anno?: Anno;
}) {
  const { book, today, club } = sheet;
  const days = monthDays(today);
  const rank = (m: ClubMember) => (m.id === meId ? 0 : m.leftOn ? 2 : 1);
  const rows = [...sheet.members].sort((a, b) => rank(a) - rank(b));
  const nameLeft = lead ? 'left-10' : 'left-0';
  // 출석 · 지각만 센다 — 결석 · 휴가는 한 날이 아니다
  const counts = days.map((d) => rows.filter((m) => ['present', 'late'].includes(book[m.id]?.[d] ?? '')).length);

  return (
    <div>
      <div className='mb-4 flex flex-wrap items-center justify-between gap-3'>
        <div className='flex flex-wrap items-center gap-x-4 gap-y-2'>
          <h2 data-anno={anno.head} className='type-title-md'>
            {title}
            <span className='tnum ml-2 type-label-lg text-fg-muted'>전체 {sheet.members.length}</span>
            <span data-anno={anno.legend} className='ml-1'>
              <BoardHelp note={note} />
            </span>
          </h2>
          {titleExtra}
        </div>
        {toolbar}
      </div>
      <div className='card overflow-clip'>
        {actionBar}
        <div className='overflow-x-auto'>
          <table data-anno={anno.table} className='min-w-full border-separate border-spacing-0 type-body-sm'>
            <thead>
              <tr>
                {lead && <th className='sticky left-0 z-10 w-10 bg-surface-raised px-3 py-3'>{lead.head}</th>}
                <th
                  data-anno={anno.name}
                  className={cx(
                    'sticky z-10 w-32 bg-surface-raised px-3 py-3 text-left type-label-sm text-fg-muted',
                    nameLeft,
                  )}
                >
                  닉네임
                </th>
                {club.rosterQuestion && (
                  <th
                    data-anno={anno.extra}
                    className='whitespace-nowrap px-2 py-3 text-left type-label-sm text-fg-muted'
                  >
                    {club.rosterQuestion.label}
                  </th>
                )}
                {days.map((d, i) => (
                  <th
                    key={d}
                    data-anno={i === 0 ? anno.dayHead : undefined}
                    className={cx(
                      'min-w-9 px-0.5 py-1 text-center type-label-sm',
                      d === today ? 'text-brand' : d > today ? 'text-fg-muted' : 'text-fg-secondary',
                    )}
                  >
                    <span className='tnum block'>{Number(d.slice(8))}</span>
                    <span className='block text-fg-muted'>{d === today ? '오늘' : weekdayOf(d)}</span>
                  </th>
                ))}
                <th
                  data-anno={anno.total}
                  className='sticky right-0 z-10 min-w-16 whitespace-nowrap bg-surface-raised px-3 py-3 text-center type-label-sm text-fg-muted'
                >
                  출석률
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m, ri) => {
                const row = book[m.id];
                const rate = clubRate(row);
                return (
                  <tr key={m.id} className={cx(m.leftOn && 'text-fg-muted', m.id === meId && 'font-semibold')}>
                    {lead && (
                      <td className='sticky left-0 z-10 border-t border-border bg-surface-raised px-3 py-1'>
                        {lead.cell(m)}
                      </td>
                    )}
                    <td className={cx('sticky z-10 border-t border-border bg-surface-raised px-3 py-1', nameLeft)}>
                      <span className='block truncate type-label-lg' title={m.name}>
                        {m.name}
                        {m.id === meId && <span className='ml-1 type-label-sm text-brand'>나</span>}
                      </span>
                      {m.leftOn && (
                        <span className='block type-label-sm text-fg-muted'>{shortDate(m.leftOn)} 참여 중단</span>
                      )}
                      {nameExtra?.(m)}
                    </td>
                    {club.rosterQuestion && (
                      <td className='tnum whitespace-nowrap border-t border-border px-2 py-1 type-label-sm'>
                        {m.extra}
                      </td>
                    )}
                    {days.map((d, di) => {
                      const v = row?.[d];
                      const changed = baseline !== undefined && baseline[m.id]?.[d] !== v;
                      const label = `${m.name} ${shortDate(d)} ${v ? STATUS_LABEL[v] : '기록 없음'}`;
                      const cls = cx(
                        'grid h-8 w-full place-items-center rounded-sm tnum transition-colors',
                        onBook ? 'type-label-lg' : 'type-label-sm',
                        v ? CELL[v] : d > today || m.leftOn ? 'text-fg-muted' : 'bg-surface-1 text-fg-muted',
                        changed && cx('ring-2', v ? CHANGED_RING[v] : 'ring-border-strong'),
                      );
                      const a = ri === 0 && di === 0 ? anno.cell : undefined;
                      return (
                        <td key={d} className='border-t border-border px-0.5 py-1'>
                          {onBook && editableCell(sheet, m, d) ? (
                            <button
                              // ui-native: 출석부 칸 — 칸 전체가 누르는 곳이고 누를 때마다 값이 돈다
                              type='button'
                              data-anno={a}
                              aria-label={changed ? `${label} · 저장되지 않음` : label}
                              title={d > today ? '오늘 뒤는 휴가만 미리 넣을 수 있어요' : undefined}
                              onClick={() => onBook(setCell(book, m.id, d, nextValue(v, d > today)))}
                              className={cx(cls, !v && 'hover:bg-surface-2')}
                            >
                              {v ? SHORT[v] : ''}
                            </button>
                          ) : (
                            <span role='img' data-anno={a} aria-label={label} className={cls}>
                              {v ? SHORT[v] : ''}
                            </span>
                          )}
                        </td>
                      );
                    })}
                    <td className='tnum sticky right-0 z-10 min-w-16 whitespace-nowrap border-t border-border bg-surface-raised px-3 py-1 text-center type-label-sm'>
                      <span className='block text-fg'>{rate === undefined ? '-' : `${rate}%`}</span>
                      <span className='block text-fg-muted'>출석 {clubDays(row)}일</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr data-anno={anno.counts} className='bg-surface-1'>
                {lead && <td className='sticky left-0 z-10 bg-surface-1' />}
                <td className={cx('sticky z-10 bg-surface-1 px-2 py-1.5 type-label-sm text-fg-muted', nameLeft)}>
                  출석 · 지각
                </td>
                {club.rosterQuestion && <td />}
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
    </div>
  );
}
