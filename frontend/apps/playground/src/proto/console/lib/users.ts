// 유저 로스터 (프로토 mock).
//
// 실제 가입 계정은 백엔드에 있지만(`/api/users`), 프로토는 **역할·권한을 부여하는 화면**을
// 판단하려는 것이라 실제 계정 수(현재 0~수 명)로는 화면을 볼 수 없다. 그래서 이미 있는
// 스터디 크루 mock 에서 결정적으로 로스터를 만든다 — 난수를 쓰면 새로고침마다 명단이 바뀐다.
//
// TODO(api): GET /api/users — role 포함한 유저 목록으로 교체.

import { getStudyCrew, studies } from '@studyclub/mock';
import type { MemberRegion, Study } from '@studyclub/types';

import type { AccountRole } from './roles';
import { isDormant, type DormancyFacts, type RosterPeriod } from './user-dormancy';

export type UserStatus = 'active' | 'dormant';

export type ConsoleUser = DormancyFacts & {
  id: string;
  name: string;
  email: string;
  region: MemberRegion;
  /** 계정 권한 — 캡틴이거나 크루다. 네비게이터는 계정이 아니라 **스터디마다** 서는 역할이다. */
  account: AccountRole;
  /** 네비게이터로 맡은 스터디 id. 비어 있으면 맡은 스터디가 없다. */
  navigatorOf: string[];
  /** 가입일 (yyyy-mm-dd). */
  joinedAt: string;
  /** 참여 중인 스터디 id. */
  studyIds: string[];
  status: UserStatus;
};

/** 시연 날짜를 고정해 서버 렌더링·브라우저·새로고침에서 같은 예시를 보여준다. */
export const USER_ACTIVITY_AS_OF = new Date('2026-10-31T00:00:00Z');

function daysAgo(days: number): string {
  return new Date(USER_ACTIVITY_AS_OF.getTime() - days * 86_400_000).toISOString();
}

/** 캡틴 — 운영진 계정. mock operators 와 같은 사람으로 둔다. */
const CAPTAINS: { id: string; name: string; email: string; region: MemberRegion; joinedAt: string }[] = [
  { id: 'alex', name: 'Alex', email: 'alex@studyclub.life', region: 'NA', joinedAt: '2025-01-08' },
  { id: 'robin', name: 'Robin', email: 'robin@studyclub.life', region: 'NA', joinedAt: '2025-02-19' },
];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/** seed → 과거 날짜. 가입일은 순서를 만들기 위한 값이라 정확할 필요는 없고 흔들리지만 않으면 된다. */
function joinDate(seed: number): string {
  const start = Date.UTC(2025, 0, 1);
  const d = new Date(start + (seed % 420) * 86_400_000);
  return d.toISOString().slice(0, 10);
}

/**
 * 전 스터디의 크루를 이메일로 합쳐 유저 명단을 만든다.
 * 같은 사람이 여러 스터디에 있으면 한 줄로 접고 참여 스터디를 모은다.
 */
function buildRoster(): ConsoleUser[] {
  const byEmail = new Map<string, ConsoleUser>();

  for (const captain of CAPTAINS) {
    byEmail.set(captain.email, {
      ...captain,
      account: 'captain',
      navigatorOf: [],
      studyIds: [],
      // Alex는 최근 백오피스 로그인, Robin은 200일간 로그인·명부 이력이 없는 캡틴 예시.
      lastLoginAt: daysAgo(captain.id === 'alex' ? 1 : 200),
      rosterPeriods: [],
      status: 'active',
    });
  }

  for (const study of studies) {
    const { crew } = getStudyCrew(study);
    for (const c of crew) {
      const period: RosterPeriod = {
        studyId: study.id,
        joinedAt: c.appliedAt,
        ongoing: study.status !== 'closed',
        // 공용 스터디 mock에는 종료 시각이 없다. 종료일을 지어내 휴면으로 분류하지 않는다.
        endedAt: null,
      };
      const found = byEmail.get(c.email);
      if (found) {
        found.rosterPeriods?.push(period);
        if (period.ongoing && !found.studyIds.includes(study.id)) found.studyIds.push(study.id);
        continue;
      }
      const seed = hash(c.email);
      byEmail.set(c.email, {
        id: c.id,
        name: c.name,
        email: c.email,
        region: c.region,
        account: 'crew',
        navigatorOf: [],
        joinedAt: joinDate(seed),
        studyIds: period.ongoing ? [study.id] : [],
        lastLoginAt: daysAgo(seed % 240),
        rosterPeriods: [period],
        status: 'active',
      });
    }
  }

  for (const example of activityExamples()) byEmail.set(example.email, example);

  const rows = [...byEmail.values()].map((m) => ({
    ...m,
    status: (isDormant(m, USER_ACTIVITY_AS_OF) ? 'dormant' : 'active') as UserStatus,
  }));

  // 캡틴 먼저, 그다음 담당 스터디가 있는 사람, 그다음 참여가 많은 순 — 손댈 사람이 위로.
  const rank = (u: ConsoleUser) => (u.account === 'captain' ? 0 : u.navigatorOf.length > 0 ? 1 : 2);

  // 네비게이터를 시연용으로 세운다. 한 명은 두 스터디를 맡아 「+1」 표기를 볼 수 있게 한다.
  const staffable = rows
    .filter((r) => r.account === 'crew' && r.studyIds.length > 0)
    .sort((a, b) => b.studyIds.length - a.studyIds.length || a.email.localeCompare(b.email));
  staffable.slice(0, 2).forEach((r, i) => {
    r.navigatorOf = r.studyIds.slice(0, i === 0 ? 2 : 1);
  });

  rows.sort((a, b) => rank(a) - rank(b) || b.studyIds.length - a.studyIds.length || a.name.localeCompare(b.name));
  return rows;
}

/** `activity-demo`로 검색하면 비교 가능한 가상 회원들만 모인다. 모두 example.com 주소다. */
function activityExamples(): ConsoleUser[] {
  const ongoingStudy = studies.find((study) => study.status === 'ongoing');
  const completedStudy = studies.find((study) => study.status === 'closed');
  const period = (endedDaysAgo: number | null, ongoing = false): RosterPeriod => ({
    studyId: (ongoing ? ongoingStudy : completedStudy)?.id ?? 'activity-example',
    joinedAt: daysAgo(300),
    ongoing,
    endedAt: endedDaysAgo === null ? null : daysAgo(endedDaysAgo),
  });
  const examples: { key: string; name: string; facts: Partial<DormancyFacts> }[] = [
    { key: 'dormant', name: '한가람', facts: {} },
    { key: 'login', name: '이새봄', facts: { lastLoginAt: daysAgo(1) } },
    { key: 'completed', name: '정다온', facts: { rosterPeriods: [period(7)] } },
    { key: 'withdrawn', name: '최한결', facts: { rosterPeriods: [period(30)] } },
    { key: 'old-completed', name: '김해솔', facts: { rosterPeriods: [period(200)] } },
    { key: 'new', name: '박새별', facts: { joinedAt: daysAgo(7), lastLoginAt: daysAgo(7) } },
    { key: 'ongoing', name: '윤이든', facts: { rosterPeriods: [period(null, true)] } },
    { key: 'unknown-login', name: '오누리', facts: { lastLoginAt: null } },
    { key: 'unknown-end', name: '임라온', facts: { rosterPeriods: [period(null)] } },
  ];
  return examples.map(({ key, name, facts }) => {
    const activity = { joinedAt: daysAgo(400), lastLoginAt: daysAgo(200), rosterPeriods: [], ...facts };
    return {
      id: `activity-demo-${key}`,
      name,
      email: `activity-demo-${key}@example.com`,
      region: 'KR',
      account: 'crew',
      navigatorOf: [],
      ...activity,
      joinedAt: activity.joinedAt!.slice(0, 10),
      studyIds: activity.rosterPeriods?.filter((p) => p.ongoing).map((p) => p.studyId) ?? [],
      status: 'active',
    };
  });
}

export const consoleUsers: ConsoleUser[] = buildRoster();

/** 스터디 id → 제목(ko). 참여 스터디를 이름으로 보여주기 위한 표. */
export const studyTitleById: Record<string, string> = Object.fromEntries(studies.map((s) => [s.id, s.title.ko]));

/**
 * 스터디 생성자 — 그 스터디를 등록한 캡틴. 등록 요청을 보낸 계정이 곧 생성자다.
 * mock 스터디에는 생성자가 없어 스터디 id 로 캡틴 중 한 명을 결정적으로 고른다.
 *
 * TODO(api): 목록 응답의 생성자(STUDY.CREATED_BY)로 교체. 컬럼이 생기기 전 스터디는 생성자가 없다.
 */
export function studyAuthor(study: Study): { id: string; name: string; email: string } {
  const { id, name, email } = CAPTAINS[hash(study.id) % CAPTAINS.length];
  return { id, name, email };
}

/**
 * 담당 캡틴 — 처음 값은 만든 캡틴이다 (STUDY.OWNER_CAPTAIN_ID). 넘겨받은 스터디도 보이게 한 건은 다른 캡틴으로 둔다.
 *
 * TODO(api): GET /api/admin/studies 의 `ownerCaptain`
 */
export function studyOwnerCaptain(study: Study): { id: string; name: string } {
  const offset = study.study_id === HANDED_OVER_STUDY_ID ? 1 : 0;
  const { id, name } = CAPTAINS[(hash(study.id) + offset) % CAPTAINS.length];
  return { id, name };
}

const HANDED_OVER_STUDY_ID = 4;

/**
 * 담당 캡틴으로 고를 수 있는 사람 — 캡틴 계정 전체. 명부에 있는지와 상관없다.
 *
 * TODO(api): GET /api/admin/users?role=CAPTAIN&limit=100
 */
export function captainOptions(): { id: string; name: string }[] {
  // 온보딩 전 캡틴(임시 닉네임)의 상태를 보이는 예시 한 명
  return [
    ...CAPTAINS.map(({ id, name }) => ({ id, name })),
    { id: 'not-onboarded', name: 'account_3f9a1c · 온보딩 전' },
  ];
}

/**
 * 이 캡틴이 담당 캡틴인 **진행 중** 스터디 — 끝난 스터디는 빼고 센다. 하나라도 있으면 캡틴 권한을 내릴 수 없다.
 * 프로토는 신청자 탭에서 바꾸기 전의 값으로 센다.
 */
export function ownedOngoingStudies(captainId: string): Study[] {
  return studies.filter((s) => s.status !== 'closed' && studyOwnerCaptain(s).id === captainId);
}
