'use client';

import { useEffect, useState } from 'react';

import { CLUB_TODAY, seedBook, seedMembers } from '@console/lib/club-seed';
import type { ClubBook, ClubConfig, ClubMember } from '@console/lib/clubs';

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

export function seedSheet(club: ClubConfig, today = CLUB_TODAY): ClubSheet {
  const members = seedMembers(club);
  return { club, today, members, book: seedBook(members, today) };
}

/* ── 같은 기록을 여러 화면이 본다 — 프로토는 모듈 안에 들고 있는다 ─────────── */

const sheets = new Map<string, ClubSheet>();
const listeners = new Set<() => void>();

function getSheet(club: ClubConfig): ClubSheet {
  if (!sheets.has(club.key)) sheets.set(club.key, seedSheet(club));
  return sheets.get(club.key)!;
}

/** 같은 클럽이면 콘솔에서 저장한 기록이 사용자 사이트에도 보인다 */
export function useClubSheet(club: ClubConfig): [ClubSheet, (next: ClubSheet) => void] {
  const [sheet, setLocal] = useState(() => getSheet(club));
  useEffect(() => {
    const on = () => setLocal(getSheet(club));
    on();
    listeners.add(on);
    return () => void listeners.delete(on);
  }, [club]);
  const set = (next: ClubSheet) => {
    sheets.set(club.key, next);
    listeners.forEach((l) => l());
  };
  return [sheet, set];
}
