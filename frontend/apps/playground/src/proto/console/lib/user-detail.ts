import { studies } from '@studyclub/mock';
import type { LifecycleState, MemberRegion, Study } from '@studyclub/types';
import { lifecycleState, seoulDate } from '@studyclub/utils';

import { CLUB_MONTHS, CLUB_TODAY } from './club-seed';
import { daysIn, isoDay, monthOf, nextMonth, type Month } from './clubs';
import { discordHandle } from './discord';
import { tx } from './l10n';
import { assignBlockReason, type AccountRole } from './roles';
import { consoleUsers, studyAuthor, type ConsoleUser } from './users';
import { listFeedbacks, type FeedbackStatus, type FeedbackType } from '@/proto/lib/feedback';
import { kindOf } from '@/proto/lib/study-kind';

export type UserParticipationStatus = 'ACTIVE' | 'COMPLETED' | 'WITHDRAWN';
export type UserParticipationFilter = 'ALL' | 'ACTIVE' | 'COMPLETED' | 'WITHDRAWN';
export type UserEventRegistrationStatus = 'PENDING' | 'CONFIRMED' | 'DECLINED' | 'CANCELLED';
export type UserEventCancelReason = 'SELF_CANCELLED' | 'ADMIN_CANCELLED' | 'EVENT_CANCELLED';

export type UserOwnedStudy = {
  studyId: number;
  title: string;
  kind: 'STUDY' | 'CLUB';
  lifecycle: LifecycleState;
  period: string;
};

export type UserStudyParticipation = {
  studyId: number;
  title: string;
  kind: 'STUDY' | 'CLUB';
  groupName: string | null;
  role: 'LEADER' | 'MEMBER';
  status: UserParticipationStatus;
  attendanceMain: string;
  attendanceSub?: string;
  period: string;
};

export type UserEventItem = {
  eventId: string;
  title: string;
  eventAt: string;
  channel: '온라인' | '오프라인';
  status: UserEventRegistrationStatus;
  cancelReason?: UserEventCancelReason;
  appliedAt: string;
};

export type UserFeedbackItem = {
  id: string;
  createdAt: string;
  type: FeedbackType;
  title: string;
  status: FeedbackStatus;
};

export type UserDetailRecord = {
  user: ConsoleUser;
  /** 온보딩 개편으로 수집하는 이름(실명). 개편 전 가입자·미완료자는 null. */
  realName: string | null;
  jobTitle: string | null;
  /** `국가/도시` 형식 (예: 한국/서울, 미국/시애틀). 미입력 시 null. */
  regionLabel: string | null;
  discordNickname: string | null;
  onboardingCompletedAt: string | null;
  superAdmin: boolean;
  timeZone: string | null;
  loginProviders: string[];
  marketingConsent: { agreed: boolean; date: string | null } | null;
  ownedStudies: UserOwnedStudy[];
  participations: UserStudyParticipation[];
  events: UserEventItem[];
  feedbacks: UserFeedbackItem[];
};

export type UserDetailSummary = {
  activeCount: number;
  navigatorCount: number;
  ownedOngoingCount: number;
  uniqueStudyCount: number;
  completedCount: number;
  withdrawnCount: number;
  totalParticipations: number;
  confirmedEventsCount: number;
  totalEventsCount: number;
  feedbackCount: number;
  unreviewedFeedbackCount: number;
};

const GROUPS = ['화요일반', '수요일반', '목요일반', '토요일반', '일요일반'];
const PM = { code: 'PM', label: '프로덕트 매니저 · 기획' };
const JOBS = [
  { code: 'BE', label: '백엔드 엔지니어' },
  { code: 'FE', label: '프론트엔드 엔지니어' },
  { code: '기술 작가', label: '기술 작가' },
  { code: 'MLE', label: 'AI · 머신러닝 엔지니어' },
  PM,
  { code: 'DE', label: '데이터 엔지니어' },
];
const REAL_NAMES = ['김하늘', '박서윤', '이도현', '정지우', '최민서', '윤서진', '한유진', '강태윤'];

const REGIONS: Record<MemberRegion, { country: string; city: string }> = {
  KR: { country: '한국', city: '서울' },
  NA: { country: '미국', city: '시애틀' },
  ETC: { country: '영국', city: '런던' },
};

const REGION_TIMEZONE: Record<MemberRegion, string> = {
  KR: 'Asia/Seoul',
  NA: 'America/Los_Angeles',
  ETC: 'Europe/London',
};

function hash(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function studyKindOf(study: Study): 'STUDY' | 'CLUB' {
  return kindOf(study) === 'club' || study.id === 'early-bird' ? 'CLUB' : 'STUDY';
}

function clubPeriod(month: Month): string {
  return `${isoDay(month, 1)} ~ ${isoDay(month, daysIn(month))}`;
}

function clubPeriodOf(study: Study): string {
  const start = seoulDate(study.startAt ?? study.date);
  return start ? clubPeriod(monthOf(start)) : '—';
}

function studyPeriod(study: Study, joinedAt: string, status: UserParticipationStatus, endedAt?: string | null): string {
  if (studyKindOf(study) === 'CLUB') return clubPeriodOf(study);
  const start = joinedAt.slice(0, 10) || study.date?.slice(0, 10) || '2026-09-01';
  if (status === 'ACTIVE') return `${start} ~`;
  const end = endedAt?.slice(0, 10) || '2026-10-31';
  return `${start} ~ ${end}`;
}

function studyLifecyclePeriod(study: Study): string {
  if (studyKindOf(study) === 'CLUB') return clubPeriodOf(study);
  const start = study.startAt?.slice(0, 10) ?? study.date?.slice(0, 10) ?? '2026-10-01';
  return study.status === 'closed' ? `${start} ~ 2026-10-31` : `${start} ~`;
}

/** R1 클럽 범위(POL-0012): 얼리버드 기수(제목은 클럽 이름 그대로, 달은 기간으로 구분)와 기존 출석률 산식만 표시한다. */
function buildClubShowcaseParticipations(): UserStudyParticipation[] {
  const earlyBird = studies.find((s) => s.id === 'early-bird');
  if (!earlyBird) return [];
  const base = {
    studyId: earlyBird.study_id,
    title: tx(earlyBird.title),
    kind: 'CLUB',
    groupName: null,
    role: 'MEMBER',
  } as const;
  const current = monthOf(CLUB_TODAY);
  return [
    // 공개 전인 다음 달에도 이어서 참여하는 회원은 명부에 있다.
    { ...base, status: 'ACTIVE', attendanceMain: '—', period: clubPeriod(nextMonth(current)) },
    { ...base, status: 'ACTIVE', attendanceMain: '88%', period: clubPeriod(current) },
    { ...base, status: 'COMPLETED', attendanceMain: '93%', period: clubPeriod(monthOf(CLUB_MONTHS.at(-2)!)) },
  ];
}

function participationSortRank(status: UserParticipationStatus): number {
  if (status === 'ACTIVE') return 0;
  if (status === 'COMPLETED') return 1;
  return 2;
}

/**
 * 프로토용 유저 상세 조립.
 * TODO(api): GET /api/admin/users/{accountId} 및 탭별 상세 조회 API 로 교체.
 */
export function getUserDetail(id: string, savedRole?: AccountRole): UserDetailRecord | null {
  const original = consoleUsers.find((u) => u.id === id);
  if (!original) return null;
  const user = savedRole ? { ...original, account: savedRole } : original;

  const seed = hash(user.email);
  const showcaseNavigatorId = consoleUsers.find((u) => u.navigatorOf.length >= 2)?.id;
  const isShowcaseCrew = user.id === showcaseNavigatorId;
  const isOnboardingPending = user.id === 'activity-demo-unknown-login';
  const isLegacyProfile = user.id === 'robin' || user.id === 'activity-demo-old-completed';

  const hasProfile = !isOnboardingPending && !isLegacyProfile;
  const realName = hasProfile ? (user.id === 'alex' ? '서준호' : REAL_NAMES[seed % REAL_NAMES.length]!) : null;
  const job = hasProfile ? (user.id === 'alex' ? PM : JOBS[seed % JOBS.length]!) : null;
  const region = hasProfile ? REGIONS[user.region] : null;
  const storedNickname =
    realName && job && region
      ? `${realName}/${job.code}/${region.city}`
      : isLegacyProfile
        ? `${user.name}/프론트/부산`
        : null;

  const ownedStudies: UserOwnedStudy[] =
    user.account === 'captain'
      ? studies
          .filter((s) => studyAuthor(s).id === user.id)
          .map((s) => ({
            studyId: s.study_id,
            title: tx(s.title),
            kind: studyKindOf(s),
            lifecycle: lifecycleState(s),
            period: studyLifecyclePeriod(s),
          }))
          .sort(
            (a, b) =>
              Number(a.lifecycle === 'ENDED' || a.lifecycle === 'CLOSED') -
                Number(b.lifecycle === 'ENDED' || b.lifecycle === 'CLOSED') ||
              b.period.localeCompare(a.period) ||
              b.studyId - a.studyId,
          )
      : [];

  const studyById = new Map(studies.map((s) => [s.id, s]));
  const baseParticipations: UserStudyParticipation[] = (user.rosterPeriods ?? [])
    .map((p, idx): UserStudyParticipation | null => {
      const study = studyById.get(p.studyId);
      if (!study) return null;
      const kind = studyKindOf(study);
      const isNavigator = user.navigatorOf.includes(study.id);
      const status: UserParticipationStatus = p.ongoing
        ? 'ACTIVE'
        : user.id === 'activity-demo-withdrawn'
          ? 'WITHDRAWN'
          : 'COMPLETED';
      const total = 8 + ((seed + idx) % 5);
      const attended = status === 'WITHDRAWN' ? Math.max(1, Math.floor(total / 2)) : Math.max(total - ((seed + idx) % 2), 1);
      const rate = Math.round((attended / total) * 100);
      return {
        studyId: study.study_id,
        title: tx(study.title),
        kind,
        groupName: kind === 'CLUB' ? null : GROUPS[(seed + idx) % GROUPS.length]!,
        role: kind === 'CLUB' ? 'MEMBER' : isNavigator ? 'LEADER' : 'MEMBER',
        status,
        attendanceMain: `${rate}%`,
        attendanceSub: kind === 'CLUB' ? undefined : `(${attended}/${total})`,
        period: studyPeriod(study, p.joinedAt ?? user.joinedAt, status, p.endedAt),
      };
    })
    .filter((item): item is UserStudyParticipation => item !== null);

  if (isShowcaseCrew) {
    for (const clubRow of buildClubShowcaseParticipations()) {
      if (!baseParticipations.some((p) => p.title === clubRow.title && p.period === clubRow.period)) {
        baseParticipations.push(clubRow);
      }
    }
    const closedStudy = studies.find(
      (s) => s.status === 'closed' && studyKindOf(s) === 'STUDY' && !baseParticipations.some((p) => p.studyId === s.study_id),
    );
    if (closedStudy) {
      baseParticipations.push({
        studyId: closedStudy.study_id,
        title: tx(closedStudy.title),
        kind: 'STUDY',
        groupName: '일요일반',
        role: 'MEMBER',
        status: 'WITHDRAWN',
        attendanceMain: '50%',
        attendanceSub: '(2/4)',
        period: '2026-09-05 ~ 2026-09-28',
      });
    }
  } else if (user.id === 'alex' && baseParticipations.length === 0) {
    const ongoing = studies.find((s) => s.status === 'ongoing' && studyKindOf(s) === 'STUDY');
    const closed = studies.find((s) => s.status === 'closed' && studyKindOf(s) === 'STUDY');
    if (ongoing) {
      baseParticipations.push({
        studyId: ongoing.study_id,
        title: tx(ongoing.title),
        kind: 'STUDY',
        groupName: '목요일반',
        role: 'MEMBER',
        status: 'ACTIVE',
        attendanceMain: '83%',
        attendanceSub: '(10/12)',
        period: '2026-10-01 ~',
      });
    }
    if (closed) {
      baseParticipations.push({
        studyId: closed.study_id,
        title: tx(closed.title),
        kind: 'STUDY',
        groupName: '수요일반',
        role: 'MEMBER',
        status: 'COMPLETED',
        attendanceMain: '100%',
        attendanceSub: '(8/8)',
        period: '2026-06-01 ~ 2026-07-31',
      });
    }
  }

  baseParticipations.sort((a, b) => participationSortRank(a.status) - participationSortRank(b.status) || b.period.localeCompare(a.period));

  const events: UserEventItem[] = isOnboardingPending
    ? []
    : isShowcaseCrew
      ? [
          {
            eventId: 'preview-event-community',
            title: '2026 연말 온라인 네트워킹',
            eventAt: '2026-12-19T10:00:00Z',
            channel: '온라인',
            status: 'CONFIRMED',
            appliedAt: '2026-12-05',
          },
          {
            eventId: 'preview-event-community',
            title: '2026 연말 온라인 네트워킹',
            eventAt: '2026-12-19T10:00:00Z',
            channel: '온라인',
            status: 'CANCELLED',
            cancelReason: 'SELF_CANCELLED',
            appliedAt: '2026-12-01',
          },
          {
            eventId: 'preview-event-coffee',
            title: '백엔드 이력서 커피챗',
            eventAt: '2026-11-14T05:00:00Z',
            channel: '오프라인',
            status: 'CONFIRMED',
            appliedAt: '2026-11-01',
          },
          {
            eventId: 'preview-event-cancelled',
            title: '베이 지역 피크닉 · 우천 취소',
            eventAt: '2026-09-20T01:00:00Z',
            channel: '오프라인',
            status: 'CANCELLED',
            cancelReason: 'EVENT_CANCELLED',
            appliedAt: '2026-09-10',
          },
        ]
      : user.id === 'alex' || seed % 3 === 0
        ? [
            {
              eventId: 'preview-event-community',
              title: '2026 연말 온라인 네트워킹',
              eventAt: '2026-12-19T10:00:00Z',
              channel: '온라인',
              status: 'CONFIRMED',
              appliedAt: '2026-11-30',
            },
          ]
        : [];

  const allFeedbacks = listFeedbacks();
  const matchedFeedbacks = allFeedbacks
    .filter((f) => !f.authorLeft && f.author.toLowerCase() === user.name.toLowerCase())
    .map((f) => ({
      id: f.id,
      createdAt: f.createdAt,
      type: f.type,
      title: f.title,
      status: f.status,
    }));

  const feedbacks: UserFeedbackItem[] = isOnboardingPending
    ? []
    : matchedFeedbacks.length > 0
      ? matchedFeedbacks
      : isShowcaseCrew
        ? allFeedbacks
            .filter((f) => f.id === 'fb-24' || f.id === 'fb-12')
            .map((f) => ({
              id: f.id,
              createdAt: f.createdAt,
              type: f.type,
              title: f.title,
              status: f.status,
            }))
        : user.id === 'activity-demo-old-completed'
          ? allFeedbacks
              .filter((f) => f.id === 'fb-15')
              .map((f) => ({
                id: f.id,
                createdAt: f.createdAt,
                type: f.type,
                title: f.title,
                status: f.status,
              }))
          : [];

  return {
    user,
    realName,
    jobTitle: job?.label ?? null,
    regionLabel: region ? `${region.country}/${region.city}` : null,
    discordNickname: discordHandle(user.email) && storedNickname?.trim() ? storedNickname : null,
    onboardingCompletedAt: isOnboardingPending ? null : user.joinedAt,
    superAdmin: user.id === 'alex',
    timeZone: isOnboardingPending ? null : REGION_TIMEZONE[user.region],
    loginProviders: user.account === 'crew' && seed % 4 === 1 ? ['Apple'] : ['Google'],
    marketingConsent: isOnboardingPending
      ? null
      : user.id === 'activity-demo-unknown-end'
        ? { agreed: false, date: null }
        : { agreed: seed % 3 !== 0, date: user.joinedAt },
    ownedStudies,
    participations: baseParticipations,
    events,
    feedbacks,
  };
}

export function filterParticipations(
  items: readonly UserStudyParticipation[],
  filter: UserParticipationFilter,
): UserStudyParticipation[] {
  if (filter === 'ALL') return [...items];
  return items.filter((item) => item.status === filter);
}

/**
 * 계정 권한 변경 차단 사유 판정 (specs/admin-users/spec.md 우선순위 5종).
 * 위에서부터 먼저 걸리는 사유 하나만 반환한다.
 */
export function detailRoleBlockReason(args: {
  isSelf: boolean;
  targetRole: AccountRole;
  captainCount: number;
  targetIsSuperAdmin: boolean;
  actorIsSuperAdmin: boolean;
  ownsOngoingStudy: boolean;
}): string | null {
  const base = assignBlockReason({
    isSelf: args.isSelf,
    targetRole: args.targetRole,
    captainCount: args.captainCount,
  });
  if (base) return base;
  if (args.targetRole === 'captain' && args.targetIsSuperAdmin) {
    return '최고 관리자입니다. 서버 설정(SUPER_ADMIN_EMAILS)을 고쳐야 바뀝니다.';
  }
  if (args.targetRole === 'captain' && !args.actorIsSuperAdmin) {
    return '캡틴을 크루로 내리는 것은 최고 관리자만 할 수 있습니다.';
  }
  if (args.targetRole === 'captain' && args.ownsOngoingStudy) {
    return '담당 중인 스터디가 있습니다. 스터디 신청자 탭에서 담당 캡틴을 먼저 바꾸세요.';
  }
  return null;
}

export function summarizeUserDetail(detail: UserDetailRecord): UserDetailSummary {
  const active = detail.participations.filter((p) => p.status === 'ACTIVE');
  // 프로토는 여러 기수가 하나의 스터디 상세 주소를 사용하므로 클럽은 기간까지 묶어 센다.
  const studyKey = (s: UserOwnedStudy | UserStudyParticipation) =>
    s.kind === 'CLUB' ? `club:${s.studyId}:${s.period}` : `study:${s.studyId}`;
  const uniqueStudies = new Set([...detail.ownedStudies, ...detail.participations].map(studyKey));
  return {
    activeCount: new Set(active.map(studyKey)).size,
    navigatorCount: new Set(active.filter((p) => p.role === 'LEADER').map(studyKey)).size,
    ownedOngoingCount: detail.ownedStudies.filter((s) => s.lifecycle !== 'ENDED' && s.lifecycle !== 'CLOSED').length,
    uniqueStudyCount: uniqueStudies.size,
    completedCount: detail.participations.filter((p) => p.status === 'COMPLETED').length,
    withdrawnCount: detail.participations.filter((p) => p.status === 'WITHDRAWN').length,
    totalParticipations: detail.participations.length,
    confirmedEventsCount: detail.events.filter((e) => e.status === 'CONFIRMED').length,
    totalEventsCount: detail.events.length,
    feedbackCount: detail.feedbacks.length,
    unreviewedFeedbackCount: detail.feedbacks.filter((f) => f.status === 'new').length,
  };
}
