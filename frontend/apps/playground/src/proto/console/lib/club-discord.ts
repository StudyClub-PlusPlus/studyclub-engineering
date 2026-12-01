import { isoDay, monthOf, shortDate, type ClubBook, type ClubMember } from '@console/lib/clubs';
import type { AttendanceStatus } from '@studyclub/types';

/**
 * 디스코드 주차 포스트의 댓글 → 출석 칸.
 *
 * 지금 얼리버드는 캡틴이 「12월 1주차」 포스트를 올리고, 멤버가 댓글로 인증한 요일을 남긴다.
 *
 *     Ji Hoon - (월)(목)금토일
 *     Luna - 화목
 *     Pam -
 *
 * - 요일 글자 → 출석, 괄호 안 요일 `(월)` → 지각
 * - 적지 않은 요일 → 결석. 빈 줄(`Pam -`)은 그 주 모두 결석
 * - 휴가는 바꾸지 않는다 — 캡틴이 칸을 눌러 직접 넣는다. 이미 휴가인 칸은 그대로 둔다
 * - 댓글이 없는 멤버는 건드리지 않는다
 *
 * 화면과 떼어 둔다 — 같은 규칙을 서버 · 테스트에서도 그대로 쓴다.
 */

const WEEK = ['월', '화', '수', '목', '금', '토', '일'] as const;

export type ClubWeek = {
  /** 그 달의 몇째 주 */
  no: number;
  /** 월요일 ~ 일요일 7일 */
  days: string[];
  label: string;
};

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * 그 달의 주차 — 주는 월~일. **목요일이 든 달이 그 주를 가진다.**
 * 그래서 1주차의 월~수가 지난달일 수 있고, 마지막 주의 금~일이 다음 달일 수 있다.
 */
export function weeksOf(today: string): ClubWeek[] {
  const m = monthOf(today);
  const first = isoDay(m, 1);
  const dow = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7; // 월 = 0
  // 1일이 든 주의 목요일이 이번 달이면 그 주가 1주차, 아니면 다음 주가 1주차
  let monday = addDays(first, -dow);
  if (addDays(monday, 3) < first) monday = addDays(monday, 7);
  const weeks: ClubWeek[] = [];
  for (let no = 1; addDays(monday, 3).slice(0, 7) === first.slice(0, 7); no += 1) {
    const days = WEEK.map((_, i) => addDays(monday, i));
    weeks.push({ no, days, label: `${m.month}월 ${no}주차 · ${shortDate(days[0])} ~ ${shortDate(days[6])}` });
    monday = addDays(monday, 7);
  }
  return weeks;
}

export type CommentCell = { id: string; day: string; status: AttendanceStatus };

export type CommentResult = {
  cells: CommentCell[];
  /** 읽은 사람 */
  people: number;
  counts: Record<'present' | 'late' | 'absent', number>;
  unknownNames: string[];
  /** 요일로 읽을 수 없는 글자가 있던 줄의 이름 */
  unreadable: string[];
  /** 참여 중인데 댓글이 없는 멤버 — 그대로 둔다 */
  silent: string[];
};

/** 한 줄 — 「이름 - 요일들」. 구분은 첫 `-` · `:` */
function splitLine(line: string): [string, string] | undefined {
  const i = line.search(/[-–:]/);
  if (i < 0) return undefined;
  return [line.slice(0, i).trim(), line.slice(i + 1)];
}

/** 「월화(수)」 → { 월: present, 화: present, 수: late }. 요일 · 괄호 · 띄어쓰기 · 쉼표 밖의 글자가 있으면 undefined */
function readDays(raw: string): Map<string, 'present' | 'late'> | undefined {
  const out = new Map<string, 'present' | 'late'>();
  const rest = raw.replace(/\(\s*([월화수목금토일])\s*\)|([월화수목금토일])/g, (_, late: string, plain: string) => {
    if (late) out.set(late, 'late');
    else if (!out.has(plain)) out.set(plain, 'present');
    return '';
  });
  return /^[\s,·.]*$/.test(rest) ? out : undefined;
}

export function parseDiscordComments({
  text,
  week,
  members,
  book,
  editable,
}: {
  text: string;
  week: ClubWeek;
  members: ClubMember[];
  book: ClubBook;
  /** 이 칸을 고칠 수 있는가 — 다른 달 · 오늘 뒤 · 참여 중단 뒤는 건너뛴다 */
  editable: (m: ClubMember, day: string) => boolean;
}): CommentResult {
  const cells: CommentCell[] = [];
  const counts = { present: 0, late: 0, absent: 0 };
  const unknownNames: string[] = [];
  const unreadable: string[] = [];
  const seen = new Set<string>();
  const norm = (s: string) => s.trim().toLowerCase();

  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parts = splitLine(line);
    if (!parts) {
      unreadable.push(line.trim());
      continue;
    }
    const [name, raw] = parts;
    const m = members.find((x) => norm(x.name) === norm(name));
    if (!m) {
      unknownNames.push(name);
      continue;
    }
    const days = readDays(raw);
    if (!days) {
      unreadable.push(name);
      continue;
    }
    seen.add(m.id);
    week.days.forEach((day, i) => {
      if (!editable(m, day)) return;
      // 휴가는 캡틴이 넣는다 — 댓글로 덮지 않는다
      if (book[m.id]?.[day] === 'excused') return;
      const status = days.get(WEEK[i]) ?? 'absent';
      cells.push({ id: m.id, day, status });
      counts[status] += 1;
    });
  }
  const silent = members.filter((m) => !m.leftOn && !seen.has(m.id)).map((m) => m.name);
  return { cells, people: seen.size, counts, unknownNames, unreadable, silent };
}
