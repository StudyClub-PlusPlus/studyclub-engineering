'use client';

import { useEffect, useSyncExternalStore } from 'react';

import { isNamedTimeZone } from '@studyclub/utils';
import { z } from 'zod';

import { getUser, setUserTimeZone } from '@/features/auth/auth';
import { http } from '@/lib/http';
import { markZoneChange } from '@/lib/zone-flash';

export const FALLBACK_TIME_ZONE = 'Asia/Seoul';
const path = '/api/admin/me/display-time-zone';
const response = z.object({ timeZone: z.string().nullable(), profileTimeZone: z.string().nullable() });
const key = (id: number) => `bo_display_timezone:${id}`;
const change = 'bo:display-time-zone';
let pinned: { id: number; zone: string } | undefined;
function subscribe(listener: () => void) {
  window.addEventListener(change, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(change, listener);
    window.removeEventListener('storage', listener);
  };
}
export function getDisplayTimeZone(): string {
  if (typeof window === 'undefined') return FALLBACK_TIME_ZONE;
  const user = getUser();
  if (!user) return FALLBACK_TIME_ZONE;
  if (pinned?.id === user.id) return pinned.zone;
  try {
    const saved = user && localStorage.getItem(key(user.id));
    if (isNamedTimeZone(saved)) return saved;
    if (isNamedTimeZone(user?.timeZone)) return user.timeZone;
    const device = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (isNamedTimeZone(device)) return device;
  } catch {
    /* Storage or device settings unavailable. */
  }
  return FALLBACK_TIME_ZONE;
}
export function useDisplayTimeZone(): string {
  return useSyncExternalStore(subscribe, getDisplayTimeZone, () => FALLBACK_TIME_ZONE);
}
export async function saveDisplayTimeZone(zone: string) {
  const user = getUser();
  if (!user || !isNamedTimeZone(zone)) throw new Error('시간대를 저장할 수 없습니다.');
  const result = await http(path, response, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ timeZone: zone }),
  });
  if (getUser()?.id !== user.id) return;
  const before = getDisplayTimeZone();
  localStorage.setItem(key(user.id), result.timeZone ?? zone);
  if (getDisplayTimeZone() !== before) markZoneChange();
  window.dispatchEvent(new Event(change));
}
export async function syncProfileTimeZone(): Promise<void> {
  const user = getUser();
  if (!user) return;
  try {
    const result = await http(path, response);
    if (getUser()?.id !== user.id) return;
    if (!localStorage.getItem(key(user.id)) && isNamedTimeZone(result.timeZone))
      localStorage.setItem(key(user.id), result.timeZone);
    setUserTimeZone(result.profileTimeZone);
    window.dispatchEvent(new Event(change));
  } catch {
    /* Keep the last available setting. */
  }
}
export function ProfileTimeZoneSync() {
  useEffect(() => {
    void syncProfileTimeZone();
  }, []);
  return null;
}

const locks = new Set<symbol>();
const lockEvent = 'bo:display-time-zone-lock';
export function useLockDisplayTimeZone(locked: boolean) {
  useEffect(() => {
    if (!locked) return;
    const token = Symbol();
    const user = getUser();
    if (!locks.size && user) pinned = { id: user.id, zone: getDisplayTimeZone() };
    locks.add(token);
    window.dispatchEvent(new Event(lockEvent));
    return () => {
      locks.delete(token);
      if (!locks.size) {
        pinned = undefined;
        window.dispatchEvent(new Event(change));
      }
      window.dispatchEvent(new Event(lockEvent));
    };
  }, [locked]);
}
function subscribeLocks(listener: () => void) {
  window.addEventListener(lockEvent, listener);
  return () => window.removeEventListener(lockEvent, listener);
}
export function useIsDisplayTimeZoneLocked() {
  return useSyncExternalStore(
    subscribeLocks,
    () => locks.size > 0,
    () => false,
  );
}
