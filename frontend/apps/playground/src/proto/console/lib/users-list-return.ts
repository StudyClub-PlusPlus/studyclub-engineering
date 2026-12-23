'use client';

import { useEffect, useState } from 'react';

import { getUser, STORAGE_PREFIX } from './auth';

const LIST = '/proto/console/users';
type Visit = { id: string; actor: number | undefined; href: string };

// 검색어에 이메일이 있을 수 있어 브라우저 이력에는 식별자만 남긴다. 새 탭·새 문서는 빈 상태로 시작한다.
const visits = new Map<string, Visit>();
let pending: Omit<Visit, 'href'> | undefined;

function forgetVisits(event: Event) {
  if ('key' in event && event.key !== null && event.key !== `${STORAGE_PREFIX}user`) return;
  pending = undefined;
  visits.clear();
}

export function beginUsersListNavigation(id: string) {
  window.addEventListener('bo:session-change', forgetVisits);
  window.addEventListener('storage', forgetVisits);
  window.addEventListener('pagehide', forgetVisits);
  pending = { id, actor: getUser()?.id };
}

// 목록이 사라질 때 실제로 선택한 상세에 도착했는지 확인한다. 취소되거나 다른 곳으로 간 클릭에는 검색어를 남기지 않는다.
export function rememberUsersListSearch(search: string) {
  const visit = pending;
  pending = undefined;
  if (!visit || visit.actor !== getUser()?.id || window.location.pathname !== `${LIST}/${encodeURIComponent(visit.id)}`)
    return;
  const params = new URLSearchParams(search);
  for (const key of [...params.keys()]) {
    if (!['role', 'q', 'page'].includes(key)) params.delete(key);
  }
  if (!params.size) return;
  try {
    const key = crypto.getRandomValues(new Uint32Array(4)).join('-');
    window.history.replaceState({ ...window.history.state, usersListReturn: key }, '');
    visits.set(key, { ...visit, href: `${LIST}?${params}` });
  } catch {
    // 이력에 표시할 수 없으면 기본 목록을 쓴다.
  }
}

export function usersListHref(id: string): string {
  const actor = getUser()?.id;
  const entry = visits.get(window.history.state?.usersListReturn);
  return entry?.id === id && entry.actor === actor ? entry.href : LIST;
}

export function replaceUserDetailTab(id: string, qs: string) {
  // Next가 useSearchParams를 갱신하도록 사용자 정의 값만 넘긴다.
  const path = `${LIST}/${encodeURIComponent(id)}`;
  window.history.replaceState(
    { usersListReturn: window.history.state?.usersListReturn },
    '',
    qs ? `${path}?${qs}` : path,
  );
}

export function useUsersListHref(id: string): string {
  const [href, setHref] = useState(LIST);
  useEffect(() => {
    const update = () => setHref(usersListHref(id));
    update();
    const events = ['popstate', 'pageshow', 'bo:session-change', 'storage'];
    events.forEach((event) => window.addEventListener(event, update));
    return () => events.forEach((event) => window.removeEventListener(event, update));
  }, [id]);
  return href;
}
