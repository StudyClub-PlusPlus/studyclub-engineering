import { studies } from '@studyclub/mock';
import type { LifecycleState, MemberRegion, Study } from '@studyclub/types';
import { lifecycleState } from '@studyclub/utils';

import { tx } from './l10n';
import { consoleUsers, studyAuthor, type ConsoleUser } from './users';
import { listFeedbacks, type FeedbackStatus, type FeedbackType } from '@/proto/lib/feedback';
import { kindOf } from '@/proto/lib/study-kind';

export type UserParticipationStatus = 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'WITHDRAWN';
export type UserParticipationFilter = 'ALL' | 'ACTIVE' | 'COMPLETED' | 'WITHDRAWN';
export type UserEventRegistrationStatus = 'PENDING' | 'CONFIRMED' | 'DECLINED' | 'CANCELLED';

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
  appliedAt: string;
};

export type UserFeedbackItem = {
  id: string;
  createdAt: string;
  type: FeedbackType;
  title: string;
  status: FeedbackStatus;
  replied: boolean;
};

export type UserRetroItem = {
  id: string;
  studyId: number;
  studyTitle: string;
  groupName: string;
  round: string;
  writtenAt: string;
  good: string;
  goodLikes: number;
  improve: string;
  improveLikes: number;
  feeling: string;
  feelingLikes: number;
};

export type UserDetailRecord = {
  user: ConsoleUser;
  /** 온보딩 개편으로 수집하는 이름(실명). 개편 전 가입자·미완료자는 null. */
  realName: string | null;
  jobTitle: string | null;
  /** `국가/도시` 형식 (예: 한국/서울, 미국/시애틀). 미입력 시 null. */
  regionLabel: string | null;
  /** 개편 전 가입자가 신청 시 적어 둔 디스코드 별명. 직군·지역이 비었을 때 헤더 보조 줄에 표시한다. */
  legacyDiscordNickname: string | null;
  onboardingCompletedAt: string | null;
  superAdmin: boolean;
  timeZone: string | null;
  loginProviders: string[];
  marketingConsent: { agreed: boolean; date: string } | null;
  ownedStudies: UserOwnedStudy[];
  participations: UserStudyParticipation[];
  events: UserEventItem[];
  feedbacks: UserFeedbackItem[];
  retros: UserRetroItem[];
};

export type UserDetailSummary = {
  activeCount: number;
  navigatorCount: number;
  ownedOngoingCount: number;
  completedCount: number;
  withdrawnCount: number;
  totalParticipations: number;
  confirmedEventsCount: number;
  totalEventsCount: number;
  feedbackCount: number;
  retroCount: number;
};

const GROUPS = ['화요일반', '수요일반', '목요일반', '토요일반', '일요일반'];
const JOBS = ['백엔드 개발자', '프론트엔드 개발자', '풀스택 개발자', 'AI 엔지니어', '프로덕트 매니저', '데이터 엔지니어'];
const REAL_NAMES = ['김하늘', '박서윤', '이도현', '정지우', '최민서', '윤서진', '한유진', '강태윤'];

const REGION_LABEL: Record<MemberRegion, string> = {
  KR: '한국/서울',
  NA: '미국/시애틀',
  ETC: '영국/런던',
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
  return kindOf(study) === 'club' || ['early-bird', 'weeklyx', 'daily-leetcode'].includes(study.id) ? 'CLUB' : 'STUDY';
}

function studyPeriod(study: Study, joinedAt: string, status: UserParticipationStatus, endedAt?: string | null): string {
  const start = joinedAt.slice(0, 10) || study.date?.slice(0, 10) || '2026-09-01';
  if (status === 'ACTIVE' || status === 'PAUSED') return `${start} ~`;
  const end = endedAt?.slice(0, 10) || '2026-10-31';
  return `${start} ~ ${end}`;
}

function studyLifecyclePeriod(study: Study): string {
  const start = study.startAt?.slice(0, 10) ?? study.date?.slice(0, 10) ?? '2026-10-01';
  return study.status === 'closed' ? `${start} ~ 2026-10-31` : `${start} ~`;
}

function buildClubShowcaseParticipations(): UserStudyParticipation[] {
  const earlyBird = studies.find((s) => s.id === 'early-bird');
  const leetcode = studies.find((s) => s.id === 'daily-leetcode');
  const weeklyx = studies.find((s) => s.id === 'weeklyx');
  const fallbackId = studies[0]?.study_id ?? 1;
  return [
    {
      studyId: earlyBird?.study_id ?? fallbackId,
      title: '얼리버드 · 2026년 12월',
      kind: 'CLUB',
      groupName: null,
      role: 'MEMBER',
      status: 'ACTIVE',
      attendanceMain: '88%',
      period: '2026-12-01 ~',
    },
    {
      studyId: leetcode?.study_id ?? fallbackId,
      title: 'Daily LeetCode · 2026년 11월',
      kind: 'CLUB',
      groupName: null,
      role: 'MEMBER',
      status: 'COMPLETED',
      attendanceMain: '88%',
      attendanceSub: '(연속 19일)',
      period: '2026-11-01 ~ 2026-11-30',
    },
    {
      studyId: weeklyx?.study_id ?? fallbackId,
      title: 'WEEKLY X · 2026년 10월',
      kind: 'CLUB',
      groupName: null,
      role: 'MEMBER',
      status: 'COMPLETED',
      attendanceMain: '114%',
      attendanceSub: '(주 달성)',
      period: '2026-10-01 ~ 2026-10-31',
    },
  ];
}

function participationSortRank(status: UserParticipationStatus): number {
  if (status === 'ACTIVE' || status === 'PAUSED') return 0;
  if (status === 'COMPLETED') return 1;
  return 2;
}

/**
 * 프로토용 유저 상세 조립.
 * TODO(api): GET /api/admin/users/{accountId} 및 탭별 상세 조회 API 로 교체.
 */
export function getUserDetail(id: string): UserDetailRecord | null {
  const user = consoleUsers.find((u) => u.id === id);
  if (!user) return null;

  const seed = hash(user.email);
  const showcaseNavigatorId = consoleUsers.find((u) => u.navigatorOf.length >= 2)?.id;
  const isShowcaseCrew = user.id === showcaseNavigatorId;
  const isOnboardingPending = user.id === 'activity-demo-unknown-login';
  const isLegacyProfile = user.id === 'robin' || user.id === 'activity-demo-old-completed';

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
          .sort((a, b) => Number(a.lifecycle === 'ENDED' || a.lifecycle === 'CLOSED') - Number(b.lifecycle === 'ENDED' || b.lifecycle === 'CLOSED'))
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
      if (!baseParticipations.some((p) => p.title === clubRow.title)) {
        baseParticipations.push(clubRow);
      }
    }
    const closedStudy = studies.find((s) => s.status === 'closed' && !baseParticipations.some((p) => p.studyId === s.study_id));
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
    const ongoing = studies.find((s) => s.status === 'ongoing');
    const closed = studies.find((s) => s.status === 'closed');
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
            appliedAt: '2026-12-02',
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
      replied: Boolean(f.reply),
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
              replied: Boolean(f.reply),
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
                replied: Boolean(f.reply),
              }))
          : [];

  const firstStudy = baseParticipations.find((p) => p.kind === 'STUDY');
  const closedParticipation = baseParticipations.find((p) => p.kind === 'STUDY' && p.status === 'COMPLETED');

  const retros: UserRetroItem[] = isOnboardingPending
    ? []
    : isShowcaseCrew && firstStudy
      ? [
          {
            id: `${user.id}-retro-1`,
            studyId: firstStudy.studyId,
            studyTitle: firstStudy.title,
            groupName: firstStudy.groupName ?? '목요일반',
            round: '11회차',
            writtenAt: '2026-10-28T13:30:00Z',
            good: '핵심 구조를 팀원들과 직접 화이트보드에 적어가며 따라가서 이전보다 훨씬 명확하게 이해했습니다. 발표자분이 비교 표를 미리 정리해주신 게 큰 도움이 됐습니다.',
            goodLikes: 5,
            improve: '분량이 길어 후반부 실험 섹션은 시간이 부족해 빠르게 넘어갔습니다. 다음 회차부터는 발표 20분, 토론 25분으로 시간을 나눠 두면 좋겠습니다.',
            improveLikes: 3,
            feeling: '네비게이터로 진행하면서 질문을 던지는 타이밍을 조금씩 감 잡고 있는 것 같아 뿌듯합니다.',
            feelingLikes: 4,
          },
          {
            id: `${user.id}-retro-2`,
            studyId: firstStudy.studyId,
            studyTitle: firstStudy.title,
            groupName: firstStudy.groupName ?? '목요일반',
            round: '10회차',
            writtenAt: '2026-10-21T14:05:00Z',
            good: '사전 질문 시트에 각자 이해 안 된 문단을 미리 적어오니 모임 시작하자마자 핵심 토론으로 들어가기 좋았습니다.',
            goodLikes: 2,
            improve: '참고 자료 링크를 드라이브에 회차별로 묶어두면 복습할 때 찾기 쉬울 것 같습니다.',
            improveLikes: 1,
            feeling: '',
            feelingLikes: 0,
          },
          ...(closedParticipation
            ? [
                {
                  id: `${user.id}-retro-3`,
                  studyId: closedParticipation.studyId,
                  studyTitle: closedParticipation.title,
                  groupName: closedParticipation.groupName ?? '화요일반',
                  round: '8회차 (종료)',
                  writtenAt: '2026-09-15T13:18:00Z',
                  good: '8주 동안 빠지지 않고 끝까지 완주한 것이 가장 큰 수확입니다. 다른 크루 풀이를 보며 시간복잡도를 줄이는 습관이 생겼습니다.',
                  goodLikes: 6,
                  improve: '마지막 주에는 시간 제한을 두고 풀어보는 회차가 있어도 재미있을 것 같습니다.',
                  improveLikes: 2,
                  feeling: '첫 완주였습니다. 다음 기수에는 네비게이터에도 도전해 보고 싶습니다.',
                  feelingLikes: 7,
                },
              ]
            : []),
        ]
      : firstStudy && !isLegacyProfile
        ? [
            {
              id: `${user.id}-retro-1`,
              studyId: firstStudy.studyId,
              studyTitle: firstStudy.title,
              groupName: firstStudy.groupName ?? '수요일반',
              round: '4회차',
              writtenAt: '2026-10-24T12:15:00Z',
              good: '시차가 있는데도 반 분위기가 좋아 매주 빠지지 않고 참여하게 됩니다.',
              goodLikes: 3,
              improve: '발표 자료가 모임 시작 직전에 올라오는 경우가 있어 하루 전에 공유되면 좋겠습니다.',
              improveLikes: 2,
              feeling: '',
              feelingLikes: 0,
            },
          ]
        : [];

  return {
    user,
    realName: isOnboardingPending || isLegacyProfile ? null : user.id === 'alex' ? '서준호' : REAL_NAMES[seed % REAL_NAMES.length]!,
    jobTitle: isOnboardingPending || isLegacyProfile ? null : user.id === 'alex' ? '프로덕트 매니저' : JOBS[seed % JOBS.length]!,
    regionLabel: isOnboardingPending || isLegacyProfile ? null : REGION_LABEL[user.region],
    legacyDiscordNickname: isLegacyProfile ? `${user.name}/프론트/부산` : null,
    onboardingCompletedAt: isOnboardingPending ? null : user.joinedAt,
    superAdmin: user.id === 'alex',
    timeZone: isOnboardingPending ? null : REGION_TIMEZONE[user.region],
    loginProviders: user.id === 'alex' ? ['Google', 'Apple'] : ['Google'],
    marketingConsent: isOnboardingPending ? null : { agreed: seed % 3 !== 0, date: user.joinedAt },
    ownedStudies,
    participations: baseParticipations,
    events,
    feedbacks,
    retros,
  };
}

export function filterParticipations(
  items: readonly UserStudyParticipation[],
  filter: UserParticipationFilter,
): UserStudyParticipation[] {
  if (filter === 'ALL') return [...items];
  if (filter === 'ACTIVE') return items.filter((item) => item.status === 'ACTIVE' || item.status === 'PAUSED');
  return items.filter((item) => item.status === filter);
}

export function summarizeUserDetail(detail: UserDetailRecord): UserDetailSummary {
  const active = detail.participations.filter((p) => p.status === 'ACTIVE' || p.status === 'PAUSED');
  return {
    activeCount: active.length,
    navigatorCount: active.filter((p) => p.role === 'LEADER').length,
    ownedOngoingCount: detail.ownedStudies.filter((s) => s.lifecycle !== 'ENDED' && s.lifecycle !== 'CLOSED').length,
    completedCount: detail.participations.filter((p) => p.status === 'COMPLETED').length,
    withdrawnCount: detail.participations.filter((p) => p.status === 'WITHDRAWN').length,
    totalParticipations: detail.participations.length,
    confirmedEventsCount: detail.events.filter((e) => e.status === 'CONFIRMED').length,
    totalEventsCount: detail.events.length,
    feedbackCount: detail.feedbacks.length,
    retroCount: detail.retros.length,
  };
}
