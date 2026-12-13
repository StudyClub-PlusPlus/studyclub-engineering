'use client';

import { useEffect, useState } from 'react';

const KEY = 'proto:users-list-search';
const LIST = '/proto/console/users';

export function rememberUsersListSearch(search: string) {
  try {
    if (search) sessionStorage.setItem(KEY, search);
    else sessionStorage.removeItem(KEY);
  } catch {
    // 저장소를 못 쓰면 조건 없는 목록으로 돌아간다
  }
}

export function usersListHref(): string {
  try {
    const search = sessionStorage.getItem(KEY);
    return search && search.startsWith('?') ? `${LIST}${search}` : LIST;
  } catch {
    return LIST;
  }
}

/** 첫 렌더는 서버와 같게 `/proto/console/users`, 마운트 뒤 저장된 쿼리를 얹어 하이드레이션 불일치를 막는다. */
export function useUsersListHref(): string {
  const [href, setHref] = useState(LIST);
  useEffect(() => setHref(usersListHref()), []);
  return href;
}
