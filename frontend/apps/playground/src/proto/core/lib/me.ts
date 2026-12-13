'use client';

import { seedMyAttendance } from '@core/lib/attendance';
import { getUser } from '@core/lib/auth';
import { defaultLocationForTimeZone } from '@core/lib/profile-fields';
import { resolveDisplayZone } from '@core/lib/schedule-timezone';
import { studies } from '@studyclub/mock';
import type { MemberRegion } from '@studyclub/types';

import { saveMemberTimeZone } from '@/proto/lib/member-timezone-store';


/**
 * 로그인한 회원의 개인 데이터 — 관심 스터디·스터디 신청·거주 지역.
 *
 * 저장할 서버가 아직 없어 **브라우저에만** 남긴다(기기·브라우저가 바뀌면 사라진다).
 * 서버가 생기면 이 파일의 read/write 만 fetch 로 갈아끼우면 되고, 화면 코드는 그대로 둔다.
 *
 * TODO(api): GET/PUT /api/me/bookmarks · /api/me/applications · /api/me
 */

const BOOKMARK_KEY = 'sc_bookmarks';
const APPLICATION_KEY = 'sc_applications';
const REGION_KEY = 'sc_region';
const ZONE_KEY = 'sc_timezone';
const NAME_KEY = 'sc_display_name';
const REAL_NAME_KEY = 'sc_real_name';
const JOB_TITLE_KEY = 'sc_job_title';
const COUNTRY_KEY = 'sc_country_code';
const CITY_KEY = 'sc_city';
const DISCORD_KEY = 'sc_discord';
const DISCORD_NICK_KEY = 'sc_discord_nickname';
const MARKETING_KEY = 'sc_marketing';

/** 스터디클럽 서버 별명 예시. 이름/직무/지역/관심주제. */
export const DISCORD_NICKNAME_EXAMPLE = '홍길동/SWE/산호세/시스템디자인';

function readJSON<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 저장 실패(프라이빗 모드 등)해도 화면 동작은 막지 않는다
  }
}

// 예전 로컬 미리보기는 STUDY.ID를 저장했고 지금은 같은 스터디의 슬러그를 쓴다.
const slugByStudyId = new Map(studies.map((study) => [String(study.study_id), study.id]));

function storedStudySlug(id: string | number): string {
  return slugByStudyId.get(String(id)) ?? String(id);
}

/* ── 관심 스터디 ─────────────────────────────────────────────────────────────── */

export function getBookmarks(): string[] {
  return [...new Set(readJSON<(string | number)[]>(BOOKMARK_KEY, []).map(storedStudySlug))];
}

export function setBookmarked(studyId: string, on: boolean) {
  const ids = getBookmarks().filter((x) => x !== studyId);
  writeJSON(BOOKMARK_KEY, on ? [...ids, studyId] : ids);
}

/* ── 스터디 신청 ─────────────────────────────────────────────────────────── */

/**
 * 신청 상태 — **승인 단계가 없다** (POL-0004). 신청서를 내면 곧 참여다.
 * 예전 미리보기에 남은 'pending' 값은 읽을 때 참여로 본다.
 */
export type ApplicationStatus = 'accepted';

export type Application = {
  studyId: string;
  appliedAt: string; // yyyy-mm-dd
  status: ApplicationStatus;
  /** 신청 당시 거주 지역. 가능 시간을 어느 시간대로 적었는지 여기서 결정된다. */
  region: MemberRegion;
  /** 제출 당시 요일 답변의 기준 시간대. */
  timeZone?: string;
  /** 참여 가능한 요일. 예: `mon`, `wed`. */
  cells?: string[];
  motivation?: string;
};

export function getApplications(): Application[] {
  const applications = new Map<string, Application>();
  for (const app of readJSON<Application[]>(APPLICATION_KEY, [])) {
    const studyId = storedStudySlug(app.studyId);
    if (!applications.has(studyId) || app.studyId === studyId) {
      applications.set(studyId, { ...app, studyId, status: 'accepted' });
    }
  }
  return [...applications.values()];
}

export function getApplication(studyId: string): Application | undefined {
  return getApplications().find((a) => a.studyId === studyId);
}

/**
 * 이미 낸 신청서는 덮어쓰지 않는다. 수정은 아직 받지 않는다.
 */
export function addApplication(app: Application) {
  if (getApplication(app.studyId)) return;
  writeJSON(APPLICATION_KEY, [...getApplications(), { ...app, timeZone: app.timeZone ?? getTimeZone() }]);
}

export function cancelApplication(studyId: string) {
  writeJSON(
    APPLICATION_KEY,
    getApplications().filter((a) => a.studyId !== studyId),
  );
}

/* ── 거주 지역 ───────────────────────────────────────────────────────────── */

/**
 * 회원 거주 지역. 신청 응답과 함께 남겨 운영자가 어느 권역 신청인지 알게 한다.
 * 회원이 마이페이지에서 고친다.
 */
export function getRegion(): MemberRegion {
  const v = readJSON<string>(REGION_KEY, 'KR');
  return v === 'NA' || v === 'ETC' ? v : 'KR';
}

/**
 * 회원의 표시 시간대. 모집 권역·소속 반·기존 신청 답변은 변경하지 않는다.
 */
export function getTimeZone(): string {
  const saved = readJSON<string>(ZONE_KEY, '');
  const browser = typeof window === 'undefined' ? undefined : Intl.DateTimeFormat().resolvedOptions().timeZone;
  return resolveDisplayZone(saved, browser);
}

export function setTimeZone(zone: string, email = getUser()?.email) {
  writeJSON(ZONE_KEY, zone);
  if (email) saveMemberTimeZone(email, zone);
  window.dispatchEvent(new Event('sc:timezone-change'));
}

export function setRegion(region: MemberRegion) {
  writeJSON(REGION_KEY, region);
}

/* ── 표시 이름 ───────────────────────────────────────────────────────────── */

/**
 * 회원이 고친 표시 이름. 구글 계정 이름을 그대로 쓰기 싫은 경우가 있어 따로 둔다.
 * 고친 적이 없으면 undefined — 그때는 로그인 계정 이름을 쓴다.
 */
export function getDisplayName(): string | undefined {
  const v = readJSON<string>(NAME_KEY, '');
  return v || undefined;
}

export function setDisplayName(name: string) {
  writeJSON(NAME_KEY, name.trim());
}

/* ── 이름(실명) · 직군 · 거주 지역(국가·도시) ────────────────────────────── */

export function getRealName(): string | undefined {
  const v = readJSON<string>(REAL_NAME_KEY, '');
  return v.trim() || undefined;
}

export function setRealName(realName: string) {
  writeJSON(REAL_NAME_KEY, realName.trim());
}

export function getJobTitle(): string | undefined {
  const v = readJSON<string>(JOB_TITLE_KEY, '');
  return v.trim() || undefined;
}

export function setJobTitle(jobTitle: string) {
  writeJSON(JOB_TITLE_KEY, jobTitle.trim());
}

export function getCountryCode(): string | undefined {
  const v = readJSON<string>(COUNTRY_KEY, '');
  return v.trim() || undefined;
}

export function setCountryCode(countryCode: string) {
  writeJSON(COUNTRY_KEY, countryCode.trim().toUpperCase());
}

export function getCity(): string | undefined {
  const v = readJSON<string>(CITY_KEY, '');
  return v.trim() || undefined;
}

export function setCity(city: string) {
  writeJSON(CITY_KEY, city.trim());
}

/* ── 디스코드 연결 ───────────────────────────────────────────────────────── */

/**
 * 디스코드 계정 연결.
 *
 * 스터디 진행이 디스코드에서 이뤄지므로, 연결이 안 된 회원은 승인해도 합류할 수 없다.
 * 회원 본인이 지금 연결돼 있는지 알 수 있어야 한다.
 *
 * TODO(api): OAuth 연동 — GET /api/me/discord · POST /api/me/discord/link
 */
export type DiscordLink = { handle: string } | null;

export function getDiscord(): DiscordLink {
  const v = readJSON<string>(DISCORD_KEY, '');
  return v ? { handle: v } : null;
}

export function setDiscord(handle: string | null) {
  writeJSON(DISCORD_KEY, handle ?? '');
}

/**
 * 마케팅 정보 수신 동의.
 *
 * 가입 때 받는 **선택** 항목이라, 회원이 나중에 끄고 켤 수 있어야 한다 — 받기로 한 사람도
 * 마음이 바뀌고, 안 받기로 한 사람도 소식을 받고 싶어진다. 가입 화면에만 두면 바꿀 길이 없다.
 *
 * 가입 완료·탈퇴 같은 안내 메일은 이 값과 무관하게 나간다 (처리방침 제2조).
 *
 * TODO(api): GET/PATCH /api/me — ACCOUNT_CONSENT.MARKETING
 */
export function getMarketing(): boolean {
  return readJSON<boolean>(MARKETING_KEY, false);
}

export function setMarketing(on: boolean) {
  writeJSON(MARKETING_KEY, on);
}

/**
 * 스터디클럽 디스코드 서버 별명.
 *
 * 계정(`ACCOUNT.DISCORD_NICKNAME`)에 있으면 신청 폼의 기본값으로 채운다.
 * 지원자가 고친 값은 여기에 다시 저장한다.
 *
 * TODO(api): GET/PATCH /api/me — ACCOUNT.DISCORD_NICKNAME
 */
export function getDiscordNickname(): string | undefined {
  const v = readJSON<string>(DISCORD_NICK_KEY, '');
  return v.trim() || undefined;
}

export function setDiscordNickname(nickname: string) {
  writeJSON(DISCORD_NICK_KEY, nickname.trim());
}

/* ── 데모 데이터 ─────────────────────────────────────────────────────────── */

/**
 * 프로토타입 확인용 초기 데이터. 빈 화면만 보면 목록 레이아웃을 판단할 수 없어서,
 * 미리보기로 들어올 때 채운다. 버전이 같으면 다시 채우지 않으므로 직접 신청·취소한 결과는 남는다.
 */
const SEED_KEY = 'sc_demo_seed';
/** 더미 내용을 바꾸면 올린다 — 이미 한 번 열어본 브라우저에도 새 더미가 들어간다. */
const SEED_VERSION = 15;

/** A newly registered preview member must not inherit the demo member's studies or Discord. */
export function resetMemberData() {
  writeJSON(SEED_KEY, SEED_VERSION);
  writeJSON(APPLICATION_KEY, []);
  writeJSON(BOOKMARK_KEY, []);
  writeJSON(DISCORD_KEY, '');
  writeJSON(DISCORD_NICK_KEY, '');
  writeJSON(NAME_KEY, '');
  writeJSON(REAL_NAME_KEY, '');
  writeJSON(JOB_TITLE_KEY, '');
  writeJSON(COUNTRY_KEY, '');
  writeJSON(CITY_KEY, '');
  writeJSON(ZONE_KEY, '');
  writeJSON(REGION_KEY, 'KR');
  writeJSON(MARKETING_KEY, false);
}

function accepted(studyId: string, appliedAt: string): Application {
  return { studyId, appliedAt, status: 'accepted', region: 'KR' };
}

export function seedDemoData() {
  const version = readJSON<number>(SEED_KEY, 0);
  if (version >= SEED_VERSION) return;
  // 숫자 ID를 쓰던 v7 기록도 이제 읽을 수 있다. 마이페이지 방문 시 신청·취소·찜을 덮어쓰지 않는다.
  if (version === 7) {
    writeJSON(SEED_KEY, SEED_VERSION);
    return;
  }
  writeJSON(SEED_KEY, SEED_VERSION);
  {
    writeJSON(APPLICATION_KEY, [
      accepted('ddia-2nd', '2026-07-28'),
      accepted('ai-paper-study', '2026-08-11'),
      accepted('claude-code-source-study', '2026-07-20'),
      accepted('python-pandas-ml-coding', '2026-08-20'),
      // 클럽 — 진행 중인 얼리버드 기수. 끝까지 남으면 다음 기수로 이어진다 (POL-0012)
      accepted('early-bird-g3', '2026-08-25'),
      // 참여 종료 — 완주 / 참여 중단(배지는 "참여 종료")
      accepted('leetcode150-2026', '2026-02-03'),
      accepted('sql-for-data-analysis', '2025-11-12'),
      accepted('system-design-interview-ongoing', '2026-07-15'),
      accepted('db1-db2', '2025-10-01'),
      accepted('aws-cpc', '2025-09-12'),
      accepted('vibe-coding-basic-3', '2025-08-03'),
      accepted('security-study', '2025-07-14'),
      accepted('winning-resume', '2025-06-02'),
      accepted('ml-system-design-interview', '2025-05-11'),
      accepted('superintelligence', '2025-04-08'),
      accepted('streaming-systems', '2025-03-22'),
      {
        studyId: 'pytorch-ai-coding',
        appliedAt: '2026-08-14',
        status: 'accepted',
        region: 'KR',
        cells: ['mon', 'wed', 'sun'],
        motivation: 'PyTorch로 직접 구현해보고 싶어 신청합니다.',
      },
    ] satisfies Application[]);
  }
  seedMyAttendance(
    getApplications()
      .filter((a) => a.status === 'accepted')
      .map((a) => a.studyId),
  );
  writeJSON(BOOKMARK_KEY, ['pytorch-ai-coding', 'system-design-interview']);
  const demoZone = getTimeZone();
  const demoLoc = defaultLocationForTimeZone(demoZone);
  writeJSON(REAL_NAME_KEY, '서준호');
  writeJSON(JOB_TITLE_KEY, 'SWE');
  writeJSON(COUNTRY_KEY, demoLoc.countryCode);
  writeJSON(CITY_KEY, demoLoc.city);
  writeJSON(ZONE_KEY, demoZone);
  writeJSON(DISCORD_KEY, 'jiwon_dev');
  writeJSON(DISCORD_NICK_KEY, DISCORD_NICKNAME_EXAMPLE);
}
