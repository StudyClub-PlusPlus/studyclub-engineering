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
  /** STUDY_DISCORD_LINK 행 존재 여부. 채널 URL 입력 여부와 별개다. */
  discordLinked: boolean;
  discordChannelUrl: string | null;
  driveUrl: string | null;
  /** STUDY 종류이고 킥오프 반·회차가 있을 때만 채운다. CLUB 이면 null. UTC ISO 8601. */
  kickoffAt: string | null;
};

/**
 * 등록 모달의 「기존 클럽의 새 기수」 드롭다운 항목 — `GET /api/admin/study-programs?studyKind=CLUB`.
 * `latestStudyId` 로 그 클럽의 최신 기수 상세를 다시 불러 폼을 채운다.
 */
export type ApiStudyProgram = {
  programId: number;
  title: string;
  latestStudyId: number | null;
};

/**
 * POST 바디. 프로그램은 둘 중 하나만 보낸다 — 새 프로그램이면 `studyKind`, 기존 클럽의 새 기수면
 * `studyProgramId`. 둘을 함께 보내면 서버가 400 으로 거절한다(종류는 한 번 정하면 못 바꾼다).
 */
export type StudyCreatePayload = {
  sourceStudyId?: number;
  keepSourceThumbnail?: boolean;
  expectedSourceThumbnailUrl?: string;
  studyProgramId?: number;
  studyKind?: 'STUDY' | 'CLUB';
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

export const STATUS_LABEL: Record<ApiStudyDetail['status'], string> = {
  DRAFT: '비공개',
  OPEN: '모집',
  ONGOING: '진행중',
  ENDED: '종료',
  CLOSED: '운영 종료',
};

/** 백엔드 enum 순서를 그대로 쓴다 — 사용자 사이트 필터와 순서가 어긋나면 같은 화면을 다르게 읽게 된다. */
export const CATEGORY_OPTIONS = Object.entries(CATEGORY_DISPLAY).map(([value, label]) => ({ value, label }));
