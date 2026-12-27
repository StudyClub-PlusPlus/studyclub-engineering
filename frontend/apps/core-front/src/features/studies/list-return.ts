'use client';

import { useSyncExternalStore } from 'react';

const KEY = 'sc_study_list';

export function saveStudyListConditions(conditions: Record<string, string>, defaults: Record<string, string>) {
  const entries = Object.entries(conditions).filter(([key, value]) => value !== defaults[key]);
  try {
    window.sessionStorage.setItem(KEY, new URLSearchParams(entries).toString());
  } catch {
    // 저장소가 막힌 환경에서는 링크가 조건 없는 목록으로 간다
  }
}

function readQuery(): string {
  try {
    return window.sessionStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
}

const subscribe = () => () => {};

/** 마지막으로 본 조건의 스터디 목록 주소. 하이드레이션이 끝나기 전에는 서버처럼 조건을 붙이지 않는다. */
export function useStudyListHref(locale: string): string {
  const query = useSyncExternalStore(subscribe, readQuery, () => '');
  return query ? `/${locale}/studies?${query}` : `/${locale}/studies`;
}
