'use client';

import { useEffect, useState } from 'react';

const KEY = 'sc_study_list_page';

export function saveStudyListPage(page: number) {
  try {
    window.sessionStorage.setItem(KEY, String(page));
  } catch {
    // 저장소가 막힌 환경에서는 링크가 1페이지로 간다
  }
}

/** 첫 렌더는 서버와 같은 주소를 쓰고, 마운트 뒤에 저장된 페이지를 붙인다. */
export function useStudyListHref(locale: string): string {
  const base = `/proto/core/${locale}/studies`;
  const [query, setQuery] = useState('');
  useEffect(() => {
    try {
      const page = Number(window.sessionStorage.getItem(KEY));
      if (page > 1) setQuery(`?page=${page}`);
    } catch {
      // 위와 같다
    }
  }, []);
  return base + query;
}
