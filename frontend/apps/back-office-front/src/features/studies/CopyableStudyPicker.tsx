'use client';

import { useRef, useState } from 'react';

import { Button, SearchCombobox } from '@studyclub/ui';

import { searchStudies } from './repository';

/** 확인 창을 닫은 뒤 돌아갈 곳이 사라졌을 때(「선택 해제」) 다이얼로그가 이 칸으로 포커스를 보낸다 */
export const COPYABLE_STUDY_SEARCH_ID = 'copyableStudySearch';

type Source = { studyId: number; title: string };

/** 「복제할 스터디」 — 치다 멈추면 찾아 목록 창에 띄우고, 고른 원본은 칸 아래 한 줄로 남긴다. */
export function CopyableStudyPicker({
  selected,
  disabled,
  onPick,
  onClear,
}: {
  selected?: Source;
  disabled?: boolean;
  onPick: (studyId: number) => void;
  onClear: () => void;
}) {
  const [items, setItems] = useState<Source[]>([]);
  const [status, setStatus] = useState<string>();
  const [failed, setFailed] = useState(false);
  const lastKeyword = useRef('');
  // 늦게 온 옛 검색 결과가 새 결과를 덮지 않게 마지막 요청만 받는다
  const latest = useRef(0);

  async function search(keyword: string) {
    const request = ++latest.current;
    lastKeyword.current = keyword;
    setFailed(false);
    if (!keyword) {
      setItems([]);
      setStatus(undefined);
      return;
    }
    setStatus('검색 중');
    try {
      // 복제할 수 있는 원본 — 일반 스터디 중 지금 상태가 종료 · 운영 종료인 것
      const page = await searchStudies(keyword, { studyKind: 'STUDY', statuses: ['ENDED', 'CLOSED'] });
      if (request !== latest.current) return;
      setItems(page.items);
      setStatus(
        page.items.length === 0
          ? '종료된 스터디 중에는 검색 결과가 없습니다.'
          : page.total > page.items.length
            ? `${page.total}건 중 ${page.items.length}건 · 검색어를 더 구체적으로 입력하세요.`
            : undefined,
      );
    } catch {
      if (request !== latest.current) return;
      setItems([]);
      setStatus('검색하지 못했습니다.');
      setFailed(true);
    }
  }

  return (
    <div className='flex flex-col gap-2'>
      <SearchCombobox
        id={COPYABLE_STUDY_SEARCH_ID}
        label='복제할 스터디'
        help='종료 스터디의 제목, 한 줄 소개, 상세 설명, 카테고리, 썸네일, 신청 질문을 가져옵니다.'
        placeholder='종료된 스터디의 제목 · 한 줄 소개'
        size='sm'
        disabled={disabled}
        options={items.map((item) => ({ value: String(item.studyId), label: `${item.title} · #${item.studyId}` }))}
        status={status}
        footer={
          failed ? (
            <Button variant='tertiary' size='sm' onClick={() => void search(lastKeyword.current)}>
              다시 검색
            </Button>
          ) : undefined
        }
        onSearch={(keyword) => void search(keyword)}
        onPick={(value) => {
          const studyId = Number(value);
          if (studyId !== selected?.studyId) onPick(studyId);
        }}
      />
      {selected && (
        <div className='flex items-center gap-2 rounded-control bg-surface-2 px-3 py-1.5 type-label-sm text-fg'>
          <span className='min-w-0 truncate'>
            가져온 원본: {selected.title} · #{selected.studyId}
          </span>
          <Button variant='tertiary' size='sm' disabled={disabled} onClick={onClear}>
            선택 해제
          </Button>
        </div>
      )}
    </div>
  );
}
