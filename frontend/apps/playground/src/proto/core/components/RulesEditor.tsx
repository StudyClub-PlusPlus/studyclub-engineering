'use client';

import { useEffect, useState } from 'react';

import { RULES_MAX, RULES_PLACEHOLDER, getRules, saveRules } from '@core/lib/schedule-board';
import { Button, Textarea, cx } from '@studyclub/ui';

/**
 * 스터디 규칙 (STUDY_GROUP.RULES) — 분반마다 하나.
 *
 * 사용자 사이트 스터디 정보 카드와 백오피스 일정 탭이 같은 것을 쓴다.
 * 캡틴·네비게이터는 늘 열린 글 상자로 바로 고치고, 크루는 글로 본다(길면 4줄로 접는다).
 *
 * `storeKey` 는 분반의 저장 키다. 백오피스의 처음 반은 사용자 사이트 그 분반과 같은 키를 써서 같은 규칙을 본다.
 */
export function RulesEditor({
  storeKey,
  canEdit,
  onDirtyChange,
  placeholder = RULES_PLACEHOLDER,
}: {
  storeKey: string;
  canEdit: boolean;
  onDirtyChange: (dirty: boolean) => void;
  /** 빈 칸의 예시 — 클럽은 발표 규칙이 아니다 */
  placeholder?: string;
}) {
  const [rules, setRules] = useState('');
  /** 고치는 중인 글. 저장한 글과 다르면 저장·취소가 나온다. */
  const [draft, setDraft] = useState('');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const saved = getRules(storeKey);
    setRules(saved);
    setDraft(saved);
  }, [storeKey]);

  const long = rules.split('\n').length > 4 || rules.length > 240;
  const changed = draft.trim() !== rules.trim();

  const dirty = canEdit && changed;
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  // 저장하지 않은 규칙 글이 있으면 새로고침·창 닫기 때 브라우저가 묻는다.
  useEffect(() => {
    if (!dirty) return;
    function onBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = '';
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  function save() {
    // TODO(api): PUT /api/studies/{studyId}/groups/{groupId}/rules
    saveRules(storeKey, draft.trim());
    setRules(draft.trim());
    setDraft(draft.trim());
  }

  return (
    <>
      <h3 className='type-title-md text-fg'>스터디 규칙</h3>
      {canEdit ? (
        <div className='mt-2 flex flex-col gap-2'>
          <Textarea
            aria-label='스터디 규칙'
            value={draft}
            placeholder={placeholder}
            maxLength={RULES_MAX}
            rows={4}
            showCount
            className='bg-surface-1 leading-relaxed'
            onChange={(e) => setDraft(e.target.value)}
          />
          {changed && (
            <div className='flex justify-end gap-2'>
              <Button variant='tertiary' size='sm' onClick={() => setDraft(rules)}>
                변경 취소
              </Button>
              <Button size='sm' onClick={save}>
                저장
              </Button>
            </div>
          )}
        </div>
      ) : rules ? (
        <>
          <p
            className={cx(
              'mt-1.5 whitespace-pre-line type-body-sm text-fg-secondary',
              long && !open && 'line-clamp-4',
            )}
          >
            {rules}
          </p>
          {long && (
            <Button type='button' variant='tertiary' size='sm' aria-expanded={open} onClick={() => setOpen((o) => !o)} className='mt-1'>
              {open ? '접기' : '모두 보기'}
            </Button>
          )}
        </>
      ) : (
        <p className='mt-1.5 type-body-sm text-fg-muted'>아직 규칙이 없습니다.</p>
      )}
    </>
  );
}
