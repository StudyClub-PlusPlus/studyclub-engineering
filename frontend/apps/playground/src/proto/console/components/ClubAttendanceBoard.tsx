'use client';

import { useEffect, useState } from 'react';

import { BulkSelect, SelectAll } from '@console/components/AttendanceTab';
import { ClubPasteDialog } from '@console/components/ClubPasteDialog';
import { ATTENDANCE_STATUSES, STATUS_LABEL, shortDate, type ClubBook, type ClubMember } from '@console/lib/clubs';
import type { AttendanceStatus } from '@studyclub/types';
import { Button, Checkbox, Modal, Select, SelectionCount, TableActionBar } from '@studyclub/ui';
import { ClipboardPaste } from 'lucide-react';

import { ClubBoard, editableCell, monthDays, setCell } from '@/proto/club/ClubBoard';
import type { ClubSheet } from '@/proto/club/sheet';

/** 저장 전 고친 칸 수 */
function changedCount(a: ClubBook, b: ClubBook): number {
  let n = 0;
  for (const id of new Set([...Object.keys(a), ...Object.keys(b)]))
    for (const d of new Set([...Object.keys(a[id] ?? {}), ...Object.keys(b[id] ?? {})]))
      if (a[id]?.[d] !== b[id]?.[d]) n += 1;
  return n;
}

/**
 * 운영 콘솔 › 스터디 상세(클럽 기수) › 출석 — **구글 시트를 대신하는 출석부.**
 * 사용자 사이트 출석 탭과 같은 판(`ClubBoard`)에 캡틴 도구를 얹는다: 시트에서 붙여넣기 · 고르기 · 일괄 변경 · 참여 중단.
 *
 * 칸을 눌러도 저장하지 않는다. 여러 칸을 고친 뒤 「저장」으로 한 번에 반영한다 (스터디 출석부와 같다).
 *
 * TODO(api): GET · POST /api/admin/studies/{studyId}/attendances
 */
export function ClubAttendanceBoard({
  sheet,
  onSave,
  onWithdraw,
  onReinstate,
  onDirtyChange,
}: {
  sheet: ClubSheet;
  onSave: (book: ClubBook) => Promise<void>;
  /** 참여 중단 — 오늘 날짜로 끝난다 */
  onWithdraw: (ids: string[]) => void;
  /** 참여 중단 취소 — 다시 참여 중으로 */
  onReinstate: (id: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { today, members } = sheet;
  const [draft, setDraft] = useState(sheet.book);
  // 저장하면 그 값에서 다시 시작한다
  useEffect(() => setDraft(sheet.book), [sheet.book]);
  const [saving, setSaving] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [bulkDay, setBulkDay] = useState(today);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [reinstate, setReinstate] = useState<ClubMember | null>(null);

  const changed = changedCount(sheet.book, draft);
  const dirty = changed > 0;
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  const days = monthDays(today);
  const past = days.filter((d) => d <= today);
  const active = members.filter((m) => !m.leftOn);
  const selected = active.filter((m) => picked.has(m.id));
  const view: ClubSheet = { ...sheet, book: draft };

  function applyBulk(v: string) {
    let b = draft;
    for (const m of selected)
      if (editableCell(sheet, m, bulkDay))
        b = setCell(b, m.id, bulkDay, v === 'clear' ? undefined : (v as AttendanceStatus));
    setDraft(b);
  }

  async function save() {
    setSaving(true);
    await onSave(draft);
    setSaving(false);
  }

  return (
    <div>
      <div data-anno='clubbook:1' className='mb-3 flex flex-wrap items-center justify-between gap-3'>
        <div className='flex flex-wrap items-baseline gap-2'>
          <h2 className='type-title-md text-fg'>{Number(today.slice(5, 7))}월 출석부</h2>
          <span className='tnum type-label-sm text-fg-muted'>전체 {members.length}</span>
        </div>
        <Button
          data-anno='clubbook:1-1'
          size='sm'
          variant='secondary'
          leadingIcon={<ClipboardPaste size={14} />}
          onClick={() => setPasteOpen(true)}
        >
          시트에서 붙여넣기
        </Button>
      </div>

      <div className='card overflow-clip'>
        <TableActionBar
          position='top'
          className='top-[var(--table-action-bar-top,4rem)] bottom-auto border-b border-border bg-surface-raised px-4'
          data-anno='clubbook:4'
          selection={
            <>
              <SelectionCount count={selected.length} total={active.length} unit='명' />
              <Select
                data-anno='clubbook:4-1'
                size='sm'
                aria-label='바꿀 날짜'
                disabled={selected.length === 0}
                value={bulkDay}
                onChange={(e) => setBulkDay(e.target.value)}
              >
                {past.map((d) => (
                  <option key={d} value={d}>
                    {shortDate(d)}
                  </option>
                ))}
              </Select>
              <span data-anno='clubbook:4-2'>
                <BulkSelect
                  label='바꿀 기록'
                  placeholder='기록'
                  options={[
                    ...ATTENDANCE_STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] })),
                    { value: 'clear', label: '기록 지우기' },
                  ]}
                  disabled={saving || selected.length === 0}
                  onPick={applyBulk}
                />
              </span>
              <Button
                data-anno='clubbook:4-3'
                size='sm'
                variant='danger'
                disabled={saving || selected.length === 0}
                onClick={() => setWithdrawOpen(true)}
              >
                참여 중단
              </Button>
              {selected.length > 0 && (
                <Button size='sm' variant='tertiary' onClick={() => setPicked(new Set())}>
                  선택 해제
                </Button>
              )}
            </>
          }
          save={
            <span data-anno='clubbook:4-4' className='flex items-center gap-2'>
              {dirty && <span className='tnum type-label-sm text-fg-muted'>저장 안 한 칸 {changed}</span>}
              {dirty && (
                <Button variant='tertiary' size='sm' onClick={() => setDraft(sheet.book)} disabled={saving}>
                  변경 취소
                </Button>
              )}
              <Button size='sm' onClick={save} loading={saving} disabled={!dirty}>
                저장
              </Button>
            </span>
          }
        />
        <div className='p-3'>
          <ClubBoard
            sheet={view}
            baseline={sheet.book}
            onBook={setDraft}
            lead={{
              head: (
                <SelectAll
                  checked={active.length > 0 && selected.length === active.length}
                  partial={selected.length > 0 && selected.length < active.length}
                  onChange={() =>
                    setPicked(selected.length === active.length ? new Set() : new Set(active.map((m) => m.id)))
                  }
                />
              ),
              cell: (m) =>
                m.leftOn ? null : (
                  <Checkbox
                    label={`${m.name} 선택`}
                    hideLabel
                    checked={picked.has(m.id)}
                    onChange={() =>
                      setPicked((p) => {
                        const n = new Set(p);
                        if (n.has(m.id)) n.delete(m.id);
                        else n.add(m.id);
                        return n;
                      })
                    }
                  />
                ),
            }}
            nameExtra={(m) =>
              m.leftOn ? (
                <Button
                  data-anno={members.find((x) => x.leftOn)?.id === m.id ? 'clubbook:3-7' : undefined}
                  size='sm'
                  variant='tertiary'
                  disabled={saving}
                  onClick={() => setReinstate(m)}
                >
                  참여 중단 취소
                </Button>
              ) : null
            }
            anno={{
              legend: 'clubbook:2',
              table: 'clubbook:3',
              name: 'clubbook:3-1',
              extra: 'clubbook:3-2',
              dayHead: 'clubbook:3-3',
              cell: 'clubbook:3-4',
              total: 'clubbook:3-5',
              counts: 'clubbook:3-6',
            }}
          />
        </div>
      </div>

      <ClubPasteDialog
        open={pasteOpen}
        days={past}
        members={members}
        onClose={() => setPasteOpen(false)}
        onApply={(cells) => {
          let b = draft;
          for (const c of cells) {
            const m = members.find((x) => x.id === c.id);
            if (m && editableCell(sheet, m, c.day)) b = setCell(b, c.id, c.day, c.status);
          }
          setDraft(b);
          setPasteOpen(false);
        }}
      />

      <Modal
        open={withdrawOpen}
        onClose={() => setWithdrawOpen(false)}
        title='참여 중단'
        footer={
          <>
            <Button variant='secondary' data-autofocus onClick={() => setWithdrawOpen(false)}>
              취소
            </Button>
            <Button
              variant='danger'
              onClick={() => {
                onWithdraw(selected.map((m) => m.id));
                setPicked(new Set());
                setWithdrawOpen(false);
              }}
            >
              {selected.length}명 참여 중단
            </Button>
          </>
        }
      >
        <div data-anno='clubbook:5' className='py-4'>
          <p className='type-label-lg text-fg'>{selected.map((m) => m.name).join(', ')}</p>
          <p className='mt-1.5 type-body-sm text-fg-muted'>
            오늘({shortDate(today)})로 참여가 끝납니다. 다음 달 기수를 만들 때 이어서 참여할 멤버에서 빠집니다.
          </p>
        </div>
      </Modal>

      <Modal
        open={reinstate !== null}
        onClose={() => setReinstate(null)}
        title='참여 중단 취소'
        footer={
          <>
            <Button variant='secondary' data-autofocus onClick={() => setReinstate(null)}>
              닫기
            </Button>
            <Button
              onClick={() => {
                if (reinstate) onReinstate(reinstate.id);
                setReinstate(null);
              }}
            >
              참여 중단 취소
            </Button>
          </>
        }
      >
        <div data-anno='clubbook:5-1' className='py-4'>
          <p className='type-label-lg text-fg'>{reinstate?.name}</p>
          <p className='mt-1.5 type-body-sm text-fg-muted'>
            다시 참여 중으로 돌아갑니다. {reinstate?.leftOn ? shortDate(reinstate.leftOn) : ''} 뒤의 날짜도 입력할 수
            있습니다.
          </p>
        </div>
      </Modal>
    </div>
  );
}
