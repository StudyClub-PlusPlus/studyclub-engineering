'use client';

import { useRef, useState } from 'react';

import { Button, SearchCombobox } from '@studyclub/ui';

import { searchCopySources } from './repository';

/** 확인 창을 닫은 뒤 돌아갈 곳이 사라졌을 때(「선택 해제」) 다이얼로그가 이 칸으로 포커스를 보낸다 */
export const COPY_SOURCE_SEARCH_ID = 'copySourceSearch';

type Source = { studyId: number; title: string };

/** 제목이 검색어와 똑같은 줄을 앞에 둔다. 나머지는 서버 순서(최근 것부터)를 지킨다. */
function exactFirst(items: Source[], keyword: string) {
  const key = keyword.toLocaleLowerCase();
  const exact = items.filter((item) => item.title.trim().toLocaleLowerCase() === key);
  return [...exact, ...items.filter((item) => !exact.includes(item))];
}

/** 「종료 스터디 재활용」 — 치다 멈추면 찾아 목록 창에 띄우고, 고른 원본은 칸 아래 한 줄로 남긴다. */
export function CopySourcePicker({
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
      const page = await searchCopySources(keyword);
      if (request !== latest.current) return;
      setItems(exactFirst(page.items, keyword));
      setStatus(
        page.items.length === 0
          ? '검색 결과가 없습니다.'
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
        id={COPY_SOURCE_SEARCH_ID}
        label='종료 스터디 재활용'
        help='종료 스터디의 제목, 한 줄 소개, 상세 설명, 카테고리, 썸네일, 신청 질문을 가져옵니다.'
        placeholder='제목 · 한 줄 소개 검색'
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
        <div className='flex items-center gap-2 type-label-sm text-fg-muted'>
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
