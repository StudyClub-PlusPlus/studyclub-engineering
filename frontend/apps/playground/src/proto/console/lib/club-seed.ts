import { isoDay, monthOf, type ClubBook, type ClubConfig, type ClubMember } from '@console/lib/clubs';
import type { AttendanceStatus, Crew } from '@studyclub/types';

/**
 * 클럽 기수 프로토의 가짜 데이터 — 화면 규칙과 섞지 않는다.
 * TODO(api): 이 파일 전체가 서버 응답으로 바뀐다 — GET /api/admin/studies/{studyId}/attendances
 */

/** 프로토의 「오늘」 — 이번 기수(2026년 12월)의 중간 */
export const CLUB_TODAY = '2026-12-16';

/** 이 클럽의 기수(달) — 오래된 것부터. 캡틴은 모두 본다. TODO(api): 같은 프로그램의 STUDY.COHORT_MONTH 목록 */
export const CLUB_MONTHS = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];

/** 프로토의 「나」(크루)가 참여한 달 — 크루는 이 달만 본다. TODO(api): 내 STUDY_PARTICIPANT 가 있는 기수 */
export const MY_CLUB_MONTHS = ['2026-09', '2026-10', '2026-12'];

const NAMES = [
  '새벽세시',
  '모닝커피',
  '코딩하는곰',
  '꾸준함',
  '하루한걸음',
  '오늘도출근',
  '데이터덕후',
  '느린거북',
  '알고리즘초보',
  '산책러',
  '책벌레',
  '밤샘금지',
];

const WAKE = [
  '오전 5시',
  '오전 6시',
  '오전 6시',
  '오전 5시',
  '오전 7시',
  '오전 6시',
  '오전 6시',
  '오전 7시',
  '오전 5시',
  '오전 8시',
  '오전 6시',
  '오전 5시',
];

const X_HOURS = ['10시간', '7시간', '15시간', '20시간', '10시간', '12시간', '7시간', '15시간', '10시간', '8시간'];

/** 그 달 기수 명단. 클럽마다 사람 수가 다르고, 지난 달일수록 조금 적다. 참여 중단은 이번 달에만 둔다. */
export function seedMembers(club: ClubConfig, month = CLUB_TODAY.slice(0, 7)): ClubMember[] {
  const ago = CLUB_MONTHS.length - 1 - CLUB_MONTHS.indexOf(month);
  const current = ago === 0;
  const size = (club.key === 'earlybird' ? 12 : club.key === 'weeklyx' ? 10 : 9) - (ago % 3);
  return NAMES.slice(0, size).map((name, i) => ({
    id: `${club.key}-${i + 1}`,
    name,
    // 신청 답 — 프로토 가정 값
    extra: !club.rosterQuestion
      ? undefined
      : club.key === 'earlybird'
        ? WAKE[i]
        : club.key === 'weeklyx'
          ? X_HOURS[i]
          : `lc_${['dawn', 'bear', 'step', 'turtle', 'walker', 'owl', 'data', 'book', 'cup'][i] ?? i}`,
    leftOn: current && i === 7 ? '2026-12-08' : undefined,
  }));
}

/**
 * 클럽 기수 신청자 탭의 명단 — 이번 기수 시트에서 참여 중인 멤버. 위 요약 카드 「참석자」와 같은 사람이다.
 * 시트에는 닉네임만 있어, 시간대 · 디스코드 값은 데모 신청자에게서 차례로 빌린다.
 */
export function clubRoster(members: ClubMember[], crew: Crew[]): Crew[] {
  return members
    .filter((m) => !m.leftOn)
    .map((m, i) => {
      const base = crew.length > 0 ? crew[i % crew.length] : undefined;
      return {
        id: m.id,
        name: m.name,
        email: base?.email ?? '',
        region: base?.region ?? 'KR',
        appliedAt: base?.appliedAt ?? '',
        pastStudies: 0,
        discordNickname: base ? [m.name, ...base.discordNickname.split('/').slice(1)].join('/') : m.name,
      };
    });
}

/**
 * 그 달 출석. 이번 달은 1일부터 「오늘 − 3일」까지만 채운다 (입력이 며칠 밀린다). 지난 달은 말일까지 다 있다.
 */
export function seedBook(members: ClubMember[], today: string, full = false): ClubBook {
  const m = monthOf(today);
  const last = Number(today.slice(8, 10)) - (full ? 0 : 3);
  const shift = m.month;
  const book: ClubBook = {};
  members.forEach((mem, i) => {
    const row: Record<string, AttendanceStatus> = {};
    for (let d = 1; d <= last; d++) {
      const day = isoDay(m, d);
      if (mem.leftOn && day > mem.leftOn) break;
      const r = (i * 7 + d * 13 + shift * 5) % 17;
      let s: AttendanceStatus = r < 11 ? 'present' : r < 14 ? 'absent' : 'excused';
      if (r === 3) s = 'late';
      if (mem.leftOn && r > 6) s = 'absent';
      row[day] = s;
    }
    book[mem.id] = row;
  });
  return book;
}
