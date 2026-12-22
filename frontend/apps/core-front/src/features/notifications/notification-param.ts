/** 주소의 `notification` 쿼리 — 양의 정수일 때만. 서버 · 클라이언트 양쪽에서 쓴다 ('use client' 가 아니다). */
export function parseNotificationParam(value: string | null | undefined): number | null {
  if (!value || !/^\d+$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
