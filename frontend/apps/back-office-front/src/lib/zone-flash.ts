import { useSyncExternalStore } from 'react';

// 서버가 다시 계산하는 값은 새 응답이 온 뒤에야 그려진다. 그때도 빛나도록 표시를 잠시 남긴다
const KEEP_MS = 5000;

let mark: number | null = null;
let count = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(next: number | null) {
  mark = next;
  listeners.forEach((listener) => listener());
}

/** 운영자가 헤더에서 표시 시간대를 바꿨다. */
export function markZoneChange() {
  clearTimeout(timer);
  timer = setTimeout(() => set(null), KEEP_MS);
  set(++count);
}

export function clearZoneChange() {
  clearTimeout(timer);
  set(null);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function useZoneFlashKey(): number | null {
  return useSyncExternalStore(
    subscribe,
    () => mark,
    () => null,
  );
}
