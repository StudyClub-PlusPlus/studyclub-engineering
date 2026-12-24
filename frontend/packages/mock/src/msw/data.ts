import { mockLocalTime, studyTimes } from './timezone';
import type { Study } from '@studyclub/types';
import { CATEGORY_DISPLAY, recruitmentTimeZones, recruitmentZoneLabel, toISODate, zoneLabel } from '@studyclub/utils';

import { latestCohort, studies as mockStudies } from '..';

/** 서버 `RecruitmentTimeZones#siteLabel` 과 같은 문구 */
function siteTimeZoneLabel(study: Study): string {
  const { mode, zones } = recruitmentTimeZones(study);
  if (mode === 'all') return '한국 미국 동시 진행';
  const label = recruitmentZoneLabel(study, 'ko');
  const countries = new Set(zones.map((zone) => zoneLabel(zone, 'ko').split(' · ')[0]));
  if (![...countries].every((c) => c === '한국' || c === '미국') || !countries.size) return label;
  return countries.size === 2 ? '한국 미국 동시 진행' : `${[...countries][0]} 단독 진행`;
}

// ── 스터디 목록/상세 API 타입 ───────────────────────────────────────────
export type ApiStudy = {
  studyId: number;
  programId: number;
  title: string;
  oneLineSummary: string;
  category: string;
  studyKind: 'STUDY' | 'CLUB';
  thumbnailUrl: string | null;
  schedule: string | null;
  recruitmentTimeZones: NonNullable<Study['recruitmentTimeZones']>;
  recruitmentTimeZoneLabel: string;
  status: 'DRAFT' | 'OPEN' | 'ONGOING' | 'ENDED' | 'CLOSED';
  phase: 'RECRUITING' | 'UPCOMING' | 'ONGOING' | 'CLOSED';
  recruitStatus: 'RECRUITING' | 'RECRUIT_CLOSED' | null;
  capacity: number | null;
  currentApplicants: number;
  recruitDeadlineAt: string | null;
  startAt: string | null;
  endAt: string | null;
  closingSoon: boolean;
  kickoffAtFormatted: ReturnType<typeof mockLocalTime> | null;
};

export type ApiStudyDetail = {
  id: number;
  programId: number;
  title: string;
  oneLineSummary: string;
  description: string | null;
  category: string;
  studyKind: 'STUDY' | 'CLUB';
  thumbnailUrl: string | null;
  captainNickname: string | null;
  viewCount: number;
  status: 'DRAFT' | 'OPEN' | 'ONGOING' | 'ENDED' | 'CLOSED';
  recruitStatus: 'RECRUITING' | 'RECRUIT_CLOSED' | null;
  phase: 'RECRUITING' | 'UPCOMING' | 'ONGOING' | 'CLOSED' | null;
  curriculum: string | null;
  capacity: number | null;
  recruitDeadlineAt: string | null;
  schedule: string | null;
  recruitmentTimeZones: NonNullable<Study['recruitmentTimeZones']>;
  recruitmentTimeZoneLabel: string;
  startAt: string | null;
  endAt: string | null;
  /** 끝나지 않은 스터디(운영 종료가 아니고 종료일이 안 지남)만 true — 실제 API `StudyDetailResponse.canChangeEndAt` */
  canChangeEndAt: boolean;
  canCopy: boolean;
  /** 종료(ENDED)된 그 프로그램의 최신 기수만 true — 실제 API `StudyDetailResponse.canClose` */
  canClose: boolean;
  closeBlockedReason: 'ALREADY_CLOSED' | 'NOT_LATEST_COHORT' | 'NOT_ENDED' | null;
  /** 진행 중인 클럽 기수이고 다음 달 기수가 없을 때만 true — 실제 API `StudyDetailResponse.canCreateNextCohort` */
  canCreateNextCohort: boolean;
  discordChannelUrl: string | null;
  driveUrl: string | null;
  /** 프로그램(시리즈) 이름. 별도 프로그램이 없는 예시 스터디는 자신의 제목을 사용한다. */
  programTitle: string;
  /** 스터디에 디스코드 채널이 연결됐는지 — 실제 API `StudyDetailResponse.discordLinked` */
  discordLinked: boolean;
  /** 실제 API `StudyDetailResponse` 의 `canLinkDiscord` · `closesOnPublish` · `creatorNickname` · `createdAtFormatted` */
  canLinkDiscord: boolean;
  closesOnPublish: boolean;
  creatorNickname: string | null;
  createdAtFormatted: null;
  /** STUDY 종류의 킥오프 일시. CLUB 이면 null. UTC ISO 8601. */
  kickoffAt: string | null;
};

export type ApiPage<T> = {
  items: T[];
  total: number;
  offset: number;
  limit: number;
};

// ── 변환 헬퍼 ─────────────────────────────────────────────────────────

const DISPLAY_TO_ENUM: Record<string, string> = Object.fromEntries(
  Object.entries(CATEGORY_DISPLAY).map(([k, v]) => [v, k])
);

function categoryEnum(displayName: string): string {
  return DISPLAY_TO_ENUM[displayName] ?? displayName;
}

/**
 * 날짜 → 실제 API 가 주는 시각. 백오피스는 날짜 입력을 서울 시각으로 저장한다
 * (back-office-front StudyForm: 시작 `00:00+09:00`, 종료 그다음 날 `00:00+09:00`, 모집 마감 `23:59:59+09:00`).
 */
function seoulInstant(date: string | undefined, time: string): string | null {
  // 목 데이터에 `2026/03/21` 같은 표기가 섞여 있다 — yyyy-mm-dd 로 맞춘 뒤 읽고, 그래도 날짜가 아니면 null
  const ymd = toISODate(date);
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const at = new Date(`${ymd}T${time}+09:00`);
  return Number.isNaN(at.getTime()) ? null : at.toISOString();
}

function isoDate(date?: string): string | null {
  return seoulInstant(date, '00:00:00');
}

function isoDeadline(date?: string): string | null {
  return seoulInstant(date, '23:59:59');
}

/** 시드의 `date` 를 마지막 날로 본 종료 순간 — 실제 API 처럼 그다음 날 0시(서울, 서머타임 없음)에 끝난다. */
export function isoEnd(date?: string): string | null {
  const lastDay = isoDate(date);
  return lastDay ? new Date(Date.parse(lastDay) + 24 * 60 * 60 * 1000).toISOString() : null;
}

function toPhase(status: Study['status']): ApiStudy['phase'] {
  if (status === 'recruiting') return 'RECRUITING';
  if (status === 'upcoming') return 'UPCOMING';
  if (status === 'ongoing') return 'ONGOING';
  return 'CLOSED';
}

/** 모집 마감 — 진행 중 시드는 `canApply: true` 로 추가 모집을 표시한 것만 열려 있다. 시작 예정은 늘 마감이다. */
function isRecruitClosed(s: Study): boolean {
  if (s.status === 'closed' || s.status === 'upcoming') return true;
  if (s.status === 'ongoing' && s.canApply !== true) return true;
  return s.recruitment?.status === 'closed';
}

/** `Study.isEnded` 와 같은 판정 — 작성 중은 종료일이 지나도 끝나지 않는다. */
function isEndedMock(status: ApiStudyDetail['status'], endAt: string | null): boolean {
  if (status === 'ENDED' || status === 'CLOSED') return true;
  return status !== 'DRAFT' && endAt !== null && Date.parse(endAt) <= Date.now();
}

/** 종료 순간의 1ms 앞 날짜 — 실제 API `StudyDetailResponse.endDate`. */
function lastDay(endAt: string, zone: string): string {
  return mockLocalTime(new Date(Date.parse(endAt) - 1).toISOString(), zone).localDate;
}

/** 끝난 시드는 채널까지 지웠으면 운영 종료(CLOSED), 아니면 종료(ENDED) — `lifecycleState` 와 같은 기준. */
function toStudyStatus(s: Study): ApiStudyDetail['status'] {
  if (s.status === 'closed') return s.channelDeleted ? 'CLOSED' : 'ENDED';
  if (s.status === 'ongoing') return 'ONGOING';
  return 'OPEN';
}

/**
 * `Study.closeBlockedReason` 와 같은 순서 — 이미 운영 종료 → 같은 프로그램에 더 최신 기수 → 종료 전.
 * 실제 API 의 최신은 ID 최댓값(만든 순서)이다. 시드의 study_id 는 파일 순서라, 만든 순서에 가까운 `latestCohort`(모집 마감일)로 본다.
 */
function closeBlockedReason(s: Study, status: ApiStudyDetail['status']): ApiStudyDetail['closeBlockedReason'] {
  if (status === 'CLOSED') return 'ALREADY_CLOSED';
  const latest = s.program?.id === undefined ? undefined : latestCohort(s.program.id);
  if (latest !== undefined && latest.study_id !== s.study_id) return 'NOT_LATEST_COHORT';
  return status === 'ENDED' ? null : 'NOT_ENDED';
}

export function studyToApiStudy(s: Study): ApiStudy {
  const recruitClosed = isRecruitClosed(s);
  return {
    studyId: s.study_id,
    programId: Number(s.program?.id ?? s.study_id),
    title: s.title.ko,
    oneLineSummary: s.summary.ko,
    category: categoryEnum(s.category ?? ''),
    studyKind: s.kind === 'club' ? 'CLUB' : 'STUDY',
    thumbnailUrl: s.image ?? null,
    schedule: s.schedule?.ko ?? null,
    recruitmentTimeZones: recruitmentTimeZones(s),
    recruitmentTimeZoneLabel: siteTimeZoneLabel(s),
    status: toStudyStatus(s),
    phase: toPhase(s.status),
    recruitStatus: recruitClosed ? 'RECRUIT_CLOSED' : 'RECRUITING',
    capacity: s.seats?.total ?? null,
    currentApplicants: s.seats?.taken ?? 0,
    recruitDeadlineAt: isoDeadline(s.recruitment?.deadline),
    startAt: isoDate(s.startAt),
    endAt: isoEnd(s.date),
    closingSoon: false,
    kickoffAtFormatted: s.kickoffAt ? mockLocalTime(s.kickoffAt, 'Asia/Seoul') : null,
  };
}

export function studyToApiStudyDetail(s: Study, zone = 'Asia/Seoul') {
  const recruitClosed = isRecruitClosed(s);
  const endAt = isoEnd(s.date);
  const status = toStudyStatus(s);
  const blocked = closeBlockedReason(s, status);
  const ended = isEndedMock(status, endAt);
  const detail = studyTimes(
    {
      id: s.study_id,
      programId: Number(s.program?.id ?? s.study_id),
      title: s.title.ko,
      oneLineSummary: s.summary.ko,
      description: s.description?.ko ?? null,
      category: categoryEnum(s.category ?? ''),
      studyKind: s.kind === 'club' ? 'CLUB' : 'STUDY',
      thumbnailUrl: s.image ?? null,
      captainNickname: '모카',
      viewCount: 12,
      status,
      recruitStatus: recruitClosed ? 'RECRUIT_CLOSED' : 'RECRUITING',
      phase: toPhase(s.status),
      curriculum: null,
      capacity: s.seats?.total ?? null,
      recruitDeadlineAt: isoDeadline(s.recruitment?.deadline),
      schedule: s.schedule?.ko ?? null,
      recruitmentTimeZones: recruitmentTimeZones(s),
      recruitmentTimeZoneLabel: siteTimeZoneLabel(s),
      startAt: isoDate(s.startAt),
      endAt,
      // 실제 API 처럼 끝난 스터디(종료 · 운영 종료 · 종료일 지난 공개 스터디)만 잠근다 — 모집 마감은 잠그지 않는다
      canChangeEndAt: !ended,
      canCopy: s.kind !== 'club' && ended,
      canClose: blocked === null,
      closeBlockedReason: blocked,
      // mock 은 다음 달 기수를 따로 두지 않는다 — 진행 중인 클럽 기수면 늘 만들 수 있다
      canCreateNextCohort: s.kind === 'club' && toPhase(s.status) === 'ONGOING',
      discordChannelUrl: s.discord_url ?? null,
      driveUrl: s.driveUrl ?? null,
      programTitle: s.program?.title.ko ?? s.title.ko,
      discordLinked: Boolean(s.discord_url),
      canLinkDiscord: !s.discord_url,
      closesOnPublish: false,
      creatorNickname: null,
      createdAtFormatted: null,
      kickoffAt: s.kickoffAt ?? null,
    } satisfies ApiStudyDetail,
    zone,
  );
  return {
    ...detail,
    endDate: detail.endAt ? lastDay(detail.endAt, zone) : null,
    kickoffAtFormatted: detail.kickoffAt ? mockLocalTime(detail.kickoffAt, zone) : null,
  };
}

export type ApiApplicationFormQuestion = {
  id: string;
  label: string;
  type: 'TEXT' | 'TEXTAREA' | 'RADIO' | 'CHECKBOX' | 'SELECT' | 'TIME';
  required: boolean;
  placeholder?: string;
  description?: string;
  options?: string[];
  allowOther?: boolean;
  /** 클럽 기수 — 이 답을 출석부에서 모든 참여 크루가 본다 (폼에 2개까지) */
  showInRoster?: boolean;
};

export type ApiStudyApplicationForm = {
  studyId: number;
  title: string;
  description: string | null;
  schedule: string | null;
  /** 신청할 때 일정 참여 확인을 받는가. 클럽은 false. */
  scheduleConfirmRequired?: boolean;
  recruitDeadline: string | null;
  category: string;
  summary: string;
  detail: string | null;
  questions: ApiApplicationFormQuestion[];
  /** 지금 질문의 지문. 신청 제출에 그대로 보낸다 (옛 서버 응답에는 없다). */
  questionVersion?: string;
  /** 「참여 가능한 요일」 문항을 묻는지. 없으면 묻는다. */
  askAvailableDays?: boolean;
};

const ROSTER_LABEL = '목표 시간';

/**
 * 클럽 기수 — 출석 판 신청 답 열(목 명부의 목표 시간)의 머리가 되는 「출석부 표시」 질문.
 * 폼에 「목표 시간」 질문이 이미 있으면(얼리버드) 그 질문에 표시를 켜고, 없을 때만 선택 질문을 하나 더한다.
 */
export function withRosterQuestion(
  questions: ApiApplicationFormQuestion[],
  club: boolean,
): ApiApplicationFormQuestion[] {
  if (!club) return questions;
  if (questions.some((q) => q.label === ROSTER_LABEL))
    return questions.map((q) => (q.label === ROSTER_LABEL ? { ...q, showInRoster: true } : q));
  return [...questions, { id: 'roster-goal', label: ROSTER_LABEL, type: 'TEXT', required: false, showInRoster: true }];
}

export function findApiApplicationForm(studyId: number): ApiStudyApplicationForm | undefined {
  const s = mockStudies.find((m) => m.study_id === studyId);
  if (!s) return undefined;
  return {
    studyId: s.study_id,
    title: s.applicationFormTitle ?? s.title.ko,
    description: s.applicationFormDescription ?? s.summary.ko ?? null,
    schedule: s.schedule?.ko ?? null,
    scheduleConfirmRequired: s.kind !== 'club' && Boolean(s.schedule?.ko),
    recruitDeadline: isoDeadline(s.recruitment?.deadline),
    category: categoryEnum(s.category ?? ''),
    summary: s.summary.ko,
    detail: s.description?.ko ?? null,
    questions: withRosterQuestion(
      (s.applicationForm ?? []).map((q) => ({
        ...q,
        type: q.type.toUpperCase() as ApiApplicationFormQuestion['type'],
      })),
      s.kind === 'club' && Boolean(s.startAt),
    ),
    // 목 서버는 질문 버전을 비교하지 않는다. 409 는 MSW DevTool 의 「신청 폼 변경됨」 프리셋으로 본다
    questionVersion: `mock-${s.study_id}`,
    askAvailableDays: s.kind !== 'club',
  };
}

export const apiStudies: ApiStudy[] = mockStudies.map((study) => studyTimes(studyToApiStudy(study), 'Asia/Seoul'));

export function findApiStudyDetail(studyId: number): ApiStudyDetail | undefined {
  const s = mockStudies.find((m) => m.study_id === studyId);
  return s ? studyToApiStudyDetail(s) : undefined;
}
