import { isoDay, monthOf, type ClubBook, type ClubConfig, type ClubMember } from '@console/lib/clubs';
import type { AttendanceStatus } from '@studyclub/types';

/**
 * 클럽 기수 프로토의 가짜 데이터 — 화면 규칙과 섞지 않는다.
 * TODO(api): 이 파일 전체가 서버 응답으로 바뀐다 — GET /api/admin/studies/{studyId}/attendances
 */

/** 프로토의 「오늘」 — 이번 기수(2026년 12월)의 중간 */
export const CLUB_TODAY = '2026-12-16';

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

/** 이번 기수 명단. 클럽마다 사람 수와 중단한 사람이 조금씩 다르다. */
export function seedMembers(club: ClubConfig): ClubMember[] {
  const size = club.key === 'earlybird' ? 12 : club.key === 'weeklyx' ? 10 : 9;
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
    leftOn: i === 7 ? '2026-12-08' : undefined,
  }));
}

/**
 * 이번 달 출석 — 캡틴이 시트와 함께 쓰므로 빈 날이 섞여 있다.
 * 1일부터 「오늘 − 3일」까지만 채운다 (시트에서 옮기는 데 며칠 걸린다).
 */
export function seedBook(members: ClubMember[], today: string): ClubBook {
  const m = monthOf(today);
  const last = Number(today.slice(8, 10)) - 3;
  const book: ClubBook = {};
  members.forEach((mem, i) => {
    const row: Record<string, AttendanceStatus> = {};
    for (let d = 1; d <= last; d++) {
      const day = isoDay(m, d);
      if (mem.leftOn && day > mem.leftOn) break;
      const r = (i * 7 + d * 13) % 17;
      let s: AttendanceStatus = r < 11 ? 'present' : r < 14 ? 'absent' : 'excused';
      if (r === 3) s = 'late';
      if (mem.leftOn && r > 6) s = 'absent';
      row[day] = s;
    }
    book[mem.id] = row;
  });
  return book;
}
