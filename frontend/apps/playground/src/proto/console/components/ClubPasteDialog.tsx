'use client';

import { useEffect, useMemo, useState } from 'react';

import { parseDiscordComments, weeksOf, type CommentCell } from '@console/lib/club-discord';
import { type ClubBook, type ClubMember } from '@console/lib/clubs';
import { Button, Modal, Select, Textarea } from '@studyclub/ui';

/**
 * 디스코드 댓글 붙여넣기 — 캡틴이 올린 주차 포스트(「12월 1주차」)의 댓글을 통째로 복사해 온다.
 * 한 줄에 한 사람: 「디스코드 별명 - 인증한 요일」. 규칙은 `club-discord.ts`.
 * 반영해도 저장 전이다 — 출석부에서 확인한 뒤 「저장」.
 */
export function ClubPasteDialog({
  open,
  today,
  members,
  book,
  editable,
  onClose,
  onApply,
}: {
  open: boolean;
  today: string;
  members: ClubMember[];
  book: ClubBook;
  editable: (m: ClubMember, day: string) => boolean;
  onClose: () => void;
  onApply: (cells: CommentCell[]) => void;
}) {
  // 시작한 주만 고른다. 기본은 가장 최근에 시작한 주
  const weeks = useMemo(() => weeksOf(today).filter((w) => w.days[0] <= today), [today]);
  const [weekNo, setWeekNo] = useState(weeks.at(-1)?.no ?? 1);
  const [text, setText] = useState('');
  useEffect(() => {
    if (!open) return;
    setText('');
    setWeekNo(weeks.at(-1)?.no ?? 1);
  }, [open, weeks]);

  const week = weeks.find((w) => w.no === weekNo) ?? weeks[0];
  const result = useMemo(
    () => (week ? parseDiscordComments({ text, week, members, book, editable }) : undefined),
    [text, week, members, book, editable],
  );
  const n = result?.cells.length ?? 0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title='디스코드 댓글 붙여넣기'
      size='lg'
      footer={
        <Button data-anno='clubbook:6-4' disabled={n === 0} onClick={() => result && onApply(result.cells)}>
          {n}칸 반영
        </Button>
      }
    >
      <div className='flex flex-col gap-4 py-2'>
        <Select
          data-anno='clubbook:6-1'
          label='주차'
          value={String(week?.no ?? '')}
          onChange={(e) => setWeekNo(Number(e.target.value))}
        >
          {weeks.map((w) => (
            <option key={w.no} value={w.no}>
              {w.label}
            </option>
          ))}
        </Select>
        <Textarea
          data-anno='clubbook:6-2'
          label='주차 포스트의 댓글'
          helper='한 줄에 한 사람 — 「디스코드 별명 - 인증한 요일」. 요일은 출석, (요일)은 지각, 적지 않은 요일은 결석입니다. 휴가는 바꾸지 않습니다.'
          rows={8}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={'새벽세시 - 월화(수)금\n모닝커피 - 화목\n코딩하는곰 - '}
        />
        {result && text.trim() && (
          <div data-anno='clubbook:6-3' className='rounded-md bg-surface-1 px-4 py-3 type-body-sm'>
            <p className='text-fg'>
              {result.people}명 · 출석 {result.counts.present} · 지각 {result.counts.late} · 결석 {result.counts.absent}
              칸을 반영합니다.
            </p>
            <p className='mt-1 text-fg-muted'>다른 달 · 오늘 뒤 · 참여 중단 뒤 · 휴가인 칸은 건너뜁니다.</p>
            {result.unknownNames.length > 0 && (
              <p className='mt-1 text-error-700'>명단에 없는 이름: {result.unknownNames.join(', ')}</p>
            )}
            {result.unreadable.length > 0 && (
              <p className='mt-1 text-error-700'>요일을 읽을 수 없는 줄: {result.unreadable.join(', ')}</p>
            )}
            {result.silent.length > 0 && (
              <p className='mt-1 text-fg-muted'>댓글이 없어 그대로 두는 멤버: {result.silent.join(', ')}</p>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
