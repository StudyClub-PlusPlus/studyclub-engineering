'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { Button } from '@studyclub/ui';
import { Plus } from 'lucide-react';

import { StudyCreateDialog } from '@/features/studies/StudyCreateDialog';

/**
 * 페이지 헤더의 생성 버튼 + 등록 팝업.
 *
 * `?new=1` 로 팝업이 바로 열린다 — 문서·메신저에서 버튼 위치를 설명하지 않고 링크 하나로 보내기 위함.
 *
 * 주소는 `useSearchParams` 대신 마운트 후 `window.location` 으로 읽는다.
 * `useSearchParams` 는 Suspense 경계를 요구하는데, 그 fallback 버튼이 실제 버튼과 함께 남아
 * "눌리지 않는 버튼"이 생겼다. 이 화면은 첫 렌더에 파라미터가 필요하지 않으므로 마운트 후 읽으면 충분하다.
 */
export function StudyCreateButton({ label = '스터디 등록' }: { label?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('new') === '1') setOpen(true);
  }, []);

  /** 팝업 상태를 주소에 반영한다 (히스토리를 쌓지 않고 교체). */
  function syncUrl(next: boolean) {
    const url = new URL(window.location.href);
    if (next) url.searchParams.set('new', '1');
    else url.searchParams.delete('new');
    window.history.replaceState(null, '', url);
  }

  return (
    <>
      <Button
        size='sm'
        leadingIcon={<Plus size={15} />}
        onClick={() => {
          setOpen(true);
          syncUrl(true);
        }}
      >
        {label}
      </Button>
      <StudyCreateDialog
        open={open}
        // 등록 다음 할 일은 신청 폼 연결이다 — 신청 폼 없이는 공개할 수 없다. 상세의 신청 폼 탭으로 바로 간다
        onCreated={(studyId) => {
          syncUrl(false);
          setOpen(false);
          router.push(`/studies/${studyId}?tab=form`);
        }}
        onConfirmed={() => {
          // 기본값은 URL에 싣지 않는다. 새 등록은 DRAFT일 수 있으므로 기본 목록의 첫 페이지로 간다.
          router.push('/studies');
          // 목록은 서버 컴포넌트가 가져오므로 생성 직후 최신 데이터를 다시 받는다.
          router.refresh();
        }}
        onClose={() => {
          setOpen(false);
          syncUrl(false);
        }}
      />
    </>
  );
}
