import type { L10n } from './i18n';

/** 사용자 사이트 목록 단계 — 모집중 · 시작 예정(시작 전인데 모집 마감) · 진행중 · 종료. 진행 중의 추가 모집은 `canApply` 가 말한다. */
export type StudyStatus = 'recruiting' | 'upcoming' | 'ongoing' | 'closed';
export type StudyFormat = 'online' | 'offline' | 'hybrid';
export type StudyKind = 'study' | 'club';
export type StudyTimezone = 'KST' | 'PST' | 'both';
/** 모집 범위. 실제 반 일정의 기준 시간대와 별개다. */
export type RecruitmentTimeZones = { mode: 'unset' | 'all' | 'selected'; zones: string[] };

export type StudyCategory =
  | 'AI · ML'
  | '알고리즘'
  | '데이터'
  | '소프트웨어 개발'
  | '커리어'
  | '북클럽'
  | '어학'
  | '라이프스타일'
  | '기획 · PM'
  | '비즈니스'
  | '기타';

export type RecruitmentStatus = 'open' | 'monthly' | 'always' | 'closed';
export type Recruitment = {
  status: RecruitmentStatus;
  cadence?: 'one-time' | 'monthly' | 'weekly' | 'rolling';
  form_url?: string;
  start?: string;
  deadline?: string;
  kickoff?: string;
  capacity?: number;
  note?: L10n;
};

export type ApplicationQuestionType = 'text' | 'textarea' | 'radio' | 'checkbox' | 'select' | 'time';

export type ApplicationQuestion = {
  id: string;
  label: string;
  type: ApplicationQuestionType;
  required: boolean;
  options?: string[];
  allowOther?: boolean;
  placeholder?: string;
  description?: string;
  /** 클럽 기수 전용 — 이 질문의 답을 출석부 닉네임 옆에 보인다. 폼에 2개까지 고를 수 있다 (specs/club-cohort) */
  showInRoster?: boolean;
};

export type StudyWeek = { label: L10n; title: L10n };
export type StudyReview = { text: L10n; author?: L10n };

export type StudyStats = {
  participants: number;
  completion_rate?: number;
  demographics?: { label: L10n; count: number }[];
};

export type Study = {
  id: string;
  study_id: number;
  title: L10n;
  summary: L10n;
  description?: L10n;
  status: StudyStatus;
  format: StudyFormat;
  schedule?: L10n;
  timezone?: StudyTimezone;
  recruitmentTimeZones?: RecruitmentTimeZones;
  recruitmentTimeZoneLabel?: string;
  canApply?: boolean;
  recruitDeadlineAt?: string;
  deadlineLabel?: string;
  deadlineDays?: number | null;
  deadlineReadAt?: number;
  startLocalDate?: string;
  /** 킥오프 일시 — 서버가 표시 시간대로 포맷한 「날짜 시각 약칭」. 상세 화면용 */
  kickoffLabel?: string;
  /** 목록 카드의 킥오프 날짜(`YYYY-MM-DD`, 표시 시간대). 킥오프가 없는 스터디는 비어 있다 */
  kickoffLocalDate?: string;
  /** 담당 캡틴의 닉네임. 상세에만 온다 (POL-0007 — 닉네임 말고는 공개하지 않는다) */
  captainNickname?: string;
  /** 공고를 본 사람 수. 상세에만 온다 */
  viewCount?: number;
  displayTimeZone?: string;
  lead?: string;
  seats?: { total: number; taken: number };
  discord_url?: string;
  driveUrl?: string;
  startAt?: string;
  /** 클럽 기수의 달 「YYYY-MM」 — 시작일의 달과 다를 수 있다. 스터디는 비어 있다 */
  cohortMonth?: string;
  endAt?: string;
  /** 시간대 없는 벽시계 `yyyy-mm-ddTHH:mm` — playground 저장분. 예시 데이터는 UTC ISO(`…Z`)라서 읽을 때 둘 다 받는다. */
  kickoffAt?: string;
  recruit_url?: string;
  order?: number;
  year?: string;
  date?: string;
  publish_at?: string;
  published?: boolean;
  program?: { id: string; title: L10n; kind: StudyKind };
  channelDeleted?: boolean;
  image?: string;
  host?: { name: L10n; credential?: L10n; avatar?: string };
  kind?: StudyKind;
  category?: string;
  goal?: L10n;
  topics?: L10n[];
  how_it_works?: L10n[];
  audience?: L10n;
  duration?: L10n;
  weeks?: StudyWeek[];
  recruitment?: Recruitment;
  applicationForm?: ApplicationQuestion[];
  applicationFormTitle?: string;
  applicationFormDescription?: string;
  /** 신청 폼의 「참여 가능한 요일」 문항을 묻는지. 없으면 묻는다. */
  applicationFormAskDays?: boolean;
  /** 백오피스 목록 API 가 준 스터디 라이프사이클 상태. */
  lifecycleStatus?: StudyLifecycleStatus;
  /** 백오피스 목록 API 가 준 현재 지원 인원. */
  applicantCount?: number;
  /** 백오피스 목록 API 가 계산한 신청 폼 존재 여부. 값이 있으면 applicationForm 보다 우선한다. */
  hasApplicationForm?: boolean;
  /** 백오피스 목록 — 등록한 캡틴의 닉네임(`STUDY.CREATED_BY`). 기록이 없으면 비어 있다. */
  authorNickname?: string;
  /** 백오피스 목록 — 지금의 담당 캡틴(`STUDY.OWNER_CAPTAIN_ID`). 없으면 비어 있다. */
  ownerCaptain?: { accountId: number; nickname: string | null };
  reviews?: StudyReview[];
  stats?: StudyStats;
  past_participants?: L10n[];
};

export type StudyProgram = NonNullable<Study['program']> & { cohorts: number };

export type RecruitState = 'apply' | 'closed';
export type PublishState = 'draft' | 'live';
export type LifecycleState = 'DRAFT' | 'OPEN' | 'ONGOING' | 'ENDED' | 'CLOSED';
/** API 의 STUDY.STATUS 그대로. {@link LifecycleState} 와 같은 값이다. */
export type StudyLifecycleStatus = LifecycleState;
