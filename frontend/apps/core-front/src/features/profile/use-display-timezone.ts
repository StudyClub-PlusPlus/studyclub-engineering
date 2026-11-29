'use client';

import { useSyncExternalStore } from 'react';

import { getUser, USER_CHANGED_EVENT } from '@/features/auth/auth';
import { resolveDisplayZone } from '@/features/schedule/timezone';

export function subscribeToUserChanges(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener(USER_CHANGED_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(USER_CHANGED_EVENT, onChange);
  };
}

export function getDisplayTimeZone(): string {
  let device: string | undefined;
  try {
    device = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    /* device zone unavailable */
  }
  return resolveDisplayZone(getUser()?.timeZone, device);
}

/** 프로필 저장·다른 탭의 프로필 변경을 즉시 반영한다. */
export function useDisplayTimeZone() {
  return useSyncExternalStore(subscribeToUserChanges, getDisplayTimeZone, () => 'Asia/Seoul');
}

function viewerKey() {
  return [getUser()?.id ?? 'guest', getDisplayTimeZone()].join(':');
}
export function useViewerKey() {
  return useSyncExternalStore(subscribeToUserChanges, viewerKey, () => 'guest:Asia/Seoul');
}
