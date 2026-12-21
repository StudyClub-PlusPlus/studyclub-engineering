'use client';

import { useRef, useState } from 'react';

import { Button, Input, Radio } from '@studyclub/ui';
import { Search } from 'lucide-react';

import { searchCopySources } from './repository';

/** 확인 창을 닫은 뒤 돌아갈 곳이 사라졌을 때(「선택 해제」) 다이얼로그가 이 칸으로 포커스를 보낸다 */
export const COPY_SOURCE_SEARCH_ID = 'copySourceSearch';

type Source = { studyId: number; title: string };
type Result = { items: Source[]; total: number };

/** 제목이 검색어와 똑같은 줄을 앞에 둔다. 나머지는 서버 순서(최근 것부터)를 지킨다. */
function exactFirst(items: Source[], keyword: string) {
  const key = keyword.toLocaleLowerCase();
  const exact = items.filter((item) => item.title.trim().toLocaleLowerCase() === key);
  return [...exact, ...items.filter((item) => !exact.includes(item))];
}

/**
 * 「종료 스터디 재활용」 — 검색어를 넣고 Enter 를 누르거나 칸 밖을 누르면 찾고, 결과를 칸 아래에 늘어놓는다.
 * 검색어가 비면 부르지 않는다. 고른 원본은 결과에 없어도 맨 위에 남는다.
 */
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
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [searching, setSearching] = useState(false);
  const [failed, setFailed] = useState(false);
  // 라디오는 방향키로 옮기기만 해도 체크되고 click 까지 난다 — 방향키는 표시만 하고, 포인터로 누르거나 Enter 를 쳐야 불러온다
  const [marked, setMarked] = useState<number | null>(null);
  const pointerPick = useRef(false);
  // 늦게 온 옛 검색 결과가 새 결과를 덮지 않게 마지막 요청만 받는다
  const latest = useRef(0);

  // 칸 밖(blur)은 실패한 검색을 되풀이하지 않는다 — 「다시 검색」을 누르는 순간 blur 가 먼저 돌아 단추가 사라진다
  async function search(trigger: 'enter' | 'blur' | 'retry') {
    const keyword = query.trim();
    if (!keyword) {
      latest.current++;
      setSearched(null);
      setResult(null);
      setFailed(false);
      setSearching(false);
      return;
    }
    if (trigger !== 'retry' && keyword === searched && (trigger === 'blur' || !failed)) return;
    const request = ++latest.current;
    setSearched(keyword);
    setSearching(true);
    setFailed(false);
    try {
      const page = await searchCopySources(keyword);
      if (request === latest.current) {
        setResult({ items: exactFirst(page.items, keyword), total: page.total });
        setMarked(null);
      }
    } catch {
      if (request === latest.current) {
        setResult(null);
        setFailed(true);
      }
    } finally {
      if (request === latest.current) setSearching(false);
    }
  }

  const rows = result?.items ?? [];
  const pinned = selected && !rows.some((item) => item.studyId === selected.studyId) ? [selected, ...rows] : rows;
  const checked = marked ?? selected?.studyId;
  const status = searching
    ? '검색 중'
    : !result
      ? ''
      : result.items.length === 0
        ? '검색 결과가 없습니다.'
        : result.total > result.items.length
          ? `${result.total}건 중 ${result.items.length}건 · 검색어를 더 구체적으로 입력하세요.`
          : '';

  function pick(studyId: number | undefined) {
    if (studyId !== undefined && studyId !== selected?.studyId) onPick(studyId);
  }

  return (
    <div className='flex flex-col gap-2'>
      <Input
        label='종료 스터디 재활용'
        id={COPY_SOURCE_SEARCH_ID}
        help='종료 스터디의 제목, 한 줄 소개, 상세 설명, 카테고리, 썸네일, 신청 질문을 가져옵니다.'
        size='sm'
        leadingIcon={<Search size={14} />}
        placeholder='제목 · 한 줄 소개 검색'
        enterKeyHint='search'
        value={query}
        disabled={disabled}
        onChange={(event) => setQuery(event.target.value)}
        onBlur={() => void search('blur')}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          void search('enter');
        }}
      />
      {pinned.length > 0 && (
        <div
          role='radiogroup'
          aria-label='검색 결과'
          className='flex max-h-48 flex-col gap-2 overflow-y-auto'
          onPointerDown={() => (pointerPick.current = true)}
          onKeyDown={(event) => {
            pointerPick.current = false;
            if (event.key !== 'Enter') return;
            event.preventDefault();
            pick(checked);
          }}
        >
          {pinned.map((item) => (
            <Radio
              key={item.studyId}
              name='sourceStudy'
              label={`${item.title} · #${item.studyId}`}
              description={selected?.studyId === item.studyId ? '가져온 원본' : undefined}
              checked={checked === item.studyId}
              disabled={disabled}
              onChange={() => setMarked(item.studyId)}
              onClick={() => {
                if (!pointerPick.current) return;
                pointerPick.current = false;
                pick(item.studyId);
              }}
            />
          ))}
        </div>
      )}
      {selected && (
        <div>
          <Button variant='tertiary' size='sm' disabled={disabled} onClick={onClear}>
            선택 해제
          </Button>
        </div>
      )}
      {!searching && failed && (
        <div className='flex items-center gap-2'>
          <p role='alert' className='type-label-sm text-danger-fg'>
            검색하지 못했습니다.
          </p>
          <Button variant='tertiary' size='sm' disabled={disabled} onClick={() => void search('retry')}>
            다시 검색
          </Button>
        </div>
      )}
      {/* 늘 붙어 있는 알림 자리 — 글만 바꿔야 스크린리더가 바뀐 상태를 읽는다 */}
      <p role='status' className={status ? 'type-label-sm text-fg-muted' : 'sr-only'}>
        {status}
      </p>
    </div>
  );
}
