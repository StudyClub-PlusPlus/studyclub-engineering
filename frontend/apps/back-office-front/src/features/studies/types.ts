import type { RecruitmentTimeZones } from '@studyclub/types';
import type { formattedInstantSchema } from '@studyclub/utils';
import { CATEGORY_DISPLAY } from '@studyclub/utils';
import type { z } from 'zod';

// 백오피스 스터디 상세·등록·수정이 쓰는 타입.

/** 백엔드 `StudyCloseBlockedReason`. 이미 운영 종료 · 더 최신 기수가 있음 · 아직 종료 전. */
export type StudyCloseBlockedReason = 'ALREADY_CLOSED' | 'NOT_LATEST_COHORT' | 'NOT_ENDED';

/** 상세 응답. 백엔드 StudyDetailResponse 와 1:1 이다. 날짜는 ISO 8601 UTC. */
export type ApiStudyDetail = {
  id: number;
  programId: number;
  /** 프로그램 제목. 정보 탭이 프로그램을 읽기 전용으로 보여 주는 데 쓴다. */
  programTitle: string;
  title: string;
  oneLineSummary: string;
  description: string | null;
  category: string;
  studyKind: 'STUDY' | 'CLUB';
  thumbnailUrl: string | null;
  status: 'DRAFT' | 'OPEN' | 'ONGOING' | 'ENDED' | 'CLOSED';
  /** `status != OPEN` 이면 null — 모집 상태가 "없는" 것이지 마감이 아니다. */
  recruitStatus: 'RECRUITING' | 'RECRUIT_CLOSED' | null;
  /** 사이트 목록과 같은 단계. 작성 중이면 null. 진행 중의 추가 모집은 `recruitStatus` 가 말한다 */
  phase?: 'RECRUITING' | 'UPCOMING' | 'ONGOING' | 'CLOSED' | null;
  curriculum: string | null;
  capacity: number | null;
  schedule: string | null;
  /** 운영자가 고른 값 그대로. null = 미정 — 일정 문구로 추정한 값이 아니다. */
  recruitmentTimeZones: RecruitmentTimeZones;
  recruitmentTimeZoneLabel: string;
  recruitDeadlineFormatted: z.infer<typeof formattedInstantSchema> | null;
  startAtFormatted: z.infer<typeof formattedInstantSchema> | null;
  recruitDeadlineAt: string | null;
  startAt: string | null;
  cohortMonth?: string | null;
  /** 종료 순간. 날짜로 넣으면 그다음 날 0시다. null 이면 끝나지 않는다. */
  endAt: string | null;
  /** 마지막 진행일(`yyyy-mm-dd`, 헤더 시간대) — 종료일 칸과 같은 날. 화면이 다시 계산하지 않는다 (specs/timezone/spec.md). */
  endDate: string | null;
  /** 종료일을 바꿀 수 있는가 — 끝난 스터디(종료 · 운영 종료 · 종료일 경과)는 false (POL-0002). */
  canChangeEndAt: boolean;
  /** 종료 시각까지 반영한 서버의 복제 가능 여부. 이전 서버 응답에는 없다. */
  canCopy?: boolean;
  /** 운영 종료할 수 있는가 — 종료(ENDED)로 저장된 그 프로그램의 최신 기수만 true (POL-0002). */
  canClose: boolean;
  /** 운영 종료할 수 없는 이유. `canClose` 면 null. */
  closeBlockedReason: StudyCloseBlockedReason | null;
  /**
   * 「다음 달 기수 만들기」를 열 수 있는가 — 진행 중인 클럽 기수이고 다음 달 기수가 없을 때만 true (specs/study).
   * 이전 서버 응답에는 없다.
   */
  canCreateNextCohort?: boolean;
  /** STUDY_DISCORD_LINK 행 존재 여부. 채널 URL 입력 여부와 별개다. */
  discordLinked: boolean;
  /** 디스코드 카테고리 · 역할을 새로 만들 수 있는가 — 연결이 없고 채널 주소도 비었을 때만. */
  canLinkDiscord: boolean;
  /** 공개하면 정원 때문에 바로 모집 마감되는가. */
  closesOnPublish: boolean;
  creatorNickname: string | null;
  createdAtFormatted: z.infer<typeof formattedInstantSchema> | null;
  discordChannelUrl: string | null;
  driveUrl: string | null;
  /** STUDY 종류이고 킥오프 반·회차가 있을 때만 채운다. CLUB 이면 null. UTC ISO 8601. */
  kickoffAt: string | null;
};

/** POST 바디. 등록은 늘 새 프로그램이다 — 프로그램과 첫 기수를 함께 만들고 `studyKind` 로 종류를 정한다. */
export type StudyCreatePayload = {
  sourceStudyId?: number;
  keepSourceThumbnail?: boolean;
  expectedSourceThumbnailUrl?: string;
  studyKind?: 'STUDY' | 'CLUB';
  /** 클럽에서만 보낸다 — 클럽 이름. 스터디는 프로그램 제목이 `title` 이다. */
  programTitle?: string;
  title: string;
  oneLineSummary: string;
  description?: string;
  category: string;
  recruitDeadline: string;
  schedule?: string;
  /** 비우면 미정. */
  recruitmentTimeZones?: RecruitmentTimeZones;
  capacity?: number | null;
  startAt?: string | null;
  /** 날짜(`yyyy-mm-dd`)면 그날까지 진행하고 다음 날 0시에 끝난다. 비우면 끝나지 않는다. */
  endAt?: string | null;
  discordChannelUrl?: string | null;
  driveUrl?: string | null;
  /** 썸네일 — `POST /api/uploads/images` 가 준 번호. 주소 문자열은 받지 않는다. */
  thumbnailFileId?: number;
  /** STUDY 종류의 킥오프 일시. UTC ISO 8601. CLUB 에는 없고, STUDY 등록 시 필수. */
  kickoffAt?: string;
};

/**
 * PATCH 바디. 키를 빼면 그 값은 그대로 두고, `null` 을 보내면 비운다(정원 제한 없음 · 시작일 미정 · 주소 없음).
 * 정보 탭은 폼 전체를 보내므로 모든 키를 채운다.
 */
export type StudyUpdatePayload = {
  title?: string;
  oneLineSummary?: string;
  description?: string;
  category?: string;
  recruitDeadline?: string;
  schedule?: string;
  /** `null` 이면 미정으로 되돌린다. */
  recruitmentTimeZones?: RecruitmentTimeZones | null;
  capacity?: number | null;
  startAt?: string | null;
  /** `null` 이면 끝나지 않음으로 되돌린다. 끝난 스터디는 409 `STUDY_ENDED`. */
  endAt?: string | null;
  discordChannelUrl?: string | null;
  driveUrl?: string | null;
  /** 새로 올린 썸네일 번호. `null` 이면 썸네일을 지운다. */
  thumbnailFileId?: number | null;
  /** STUDY 종류의 킥오프 일시 변경. UTC ISO 8601. null 은 거절된다 — 보내지 않으면 그대로 둔다. */
  kickoffAt?: string;
};

/** 백엔드 enum 순서를 그대로 쓴다 — 사용자 사이트 필터와 순서가 어긋나면 같은 화면을 다르게 읽게 된다. */
export const CATEGORY_OPTIONS = Object.entries(CATEGORY_DISPLAY).map(([value, label]) => ({ value, label }));
