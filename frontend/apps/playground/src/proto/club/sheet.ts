'use client';

import { useEffect, useState } from 'react';

import { CLUB_TODAY, seedBook, seedMembers } from '@console/lib/club-seed';
import { daysIn, isoDay, monthOf, type ClubBook, type ClubConfig, type ClubMember } from '@console/lib/clubs';

/**
 * 클럽 기수 하나의 출석 시트 — 명단과 멤버 × 날짜 기록. **구글 시트 한 장**과 같다.
 *
 * 운영 콘솔(캡틴이 입력)과 사용자 사이트(멤버가 보기)가 **같은 기록**을 본다.
 *
 * TODO(api): GET /api/admin/studies/{studyId}/attendances (캡틴) · GET /api/me/studies/{studyId}/attendances (멤버)
 */
export type ClubSheet = {
  club: ClubConfig;
  /** 이 날 뒤의 칸은 아직 입력할 수 없다 */
  today: string;
  members: ClubMember[];
  book: ClubBook;
};

/** 이번 기수의 달 — 「YYYY-MM」 */
export const CURRENT_MONTH = CLUB_TODAY.slice(0, 7);

/** 그 달 기수의 시트. 지난 달은 「오늘」을 말일로 둔다 — 모든 칸이 지난 날이다 */
export function seedSheet(club: ClubConfig, month = CURRENT_MONTH): ClubSheet {
  const members = seedMembers(club, month);
  const past = month < CURRENT_MONTH;
  const today = past ? isoDay(monthOf(`${month}-01`), daysIn(monthOf(`${month}-01`))) : CLUB_TODAY;
  return { club, today, members, book: seedBook(members, today, past) };
}

/* ── 같은 기록을 여러 화면이 본다 — 프로토는 모듈 안에 들고 있는다 ─────────── */

const sheets = new Map<string, ClubSheet>();
const listeners = new Set<() => void>();

function getSheet(club: ClubConfig, month: string): ClubSheet {
  const key = `${club.key}:${month}`;
  if (!sheets.has(key)) sheets.set(key, seedSheet(club, month));
  return sheets.get(key)!;
}

/** 같은 클럽 · 같은 달이면 콘솔에서 저장한 기록이 사용자 사이트에도 보인다. 달은 기수 하나다 */
export function useClubSheet(club: ClubConfig, month = CURRENT_MONTH): [ClubSheet, (next: ClubSheet) => void] {
  const [sheet, setLocal] = useState(() => getSheet(club, month));
  useEffect(() => {
    const on = () => setLocal(getSheet(club, month));
    on();
    listeners.add(on);
    return () => void listeners.delete(on);
  }, [club, month]);
  const set = (next: ClubSheet) => {
    sheets.set(`${club.key}:${month}`, next);
    listeners.forEach((l) => l());
  };
  return [sheet, set];
}
