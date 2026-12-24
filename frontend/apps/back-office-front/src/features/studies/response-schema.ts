import { formattedInstantSchema, studyTimeFields } from '@studyclub/utils';
import { z } from 'zod';

export const apiStudyDetailSchema = z.object({
  id: z.number(),
  programId: z.number(),
  programTitle: z.string(),
  title: z.string(),
  oneLineSummary: z.string(),
  description: z.union([z.null(), z.string()]),
  category: z.string(),
  studyKind: z.union([z.literal('STUDY'), z.literal('CLUB')]),
  thumbnailUrl: z.union([z.null(), z.string()]),
  status: z.union([
    z.literal('DRAFT'),
    z.literal('OPEN'),
    z.literal('ONGOING'),
    z.literal('ENDED'),
    z.literal('CLOSED'),
  ]),
  recruitStatus: z.union([z.null(), z.literal('RECRUITING'), z.literal('RECRUIT_CLOSED')]),
  /** 사이트 목록과 같은 단계. 작성 중이면 null. 이 값을 모르는 옛 서버를 위해 비어 있어도 받는다 */
  phase: z.union([z.literal('RECRUITING'), z.literal('UPCOMING'), z.literal('ONGOING'), z.literal('CLOSED')]).nullish(),
  curriculum: z.union([z.null(), z.string()]),
  capacity: z.union([z.null(), z.number()]),
  schedule: z.union([z.null(), z.string()]),
  ...studyTimeFields,
  recruitDeadlineAt: z.union([z.null(), z.string()]),
  startAt: z.union([z.null(), z.string()]),
  cohortMonth: z.string().nullish(),
  endAt: z.union([z.null(), z.string()]),
  endDate: z.string().nullable(),
  canChangeEndAt: z.boolean(),
  canCopy: z.boolean().optional(),
  canClose: z.boolean(),
  closeBlockedReason: z.union([
    z.null(),
    z.literal('ALREADY_CLOSED'),
    z.literal('NOT_LATEST_COHORT'),
    z.literal('NOT_ENDED'),
  ]),
  /** 이 값을 모르는 옛 서버를 위해 비어 있어도 받는다 */
  canCreateNextCohort: z.boolean().optional(),
  discordLinked: z.boolean(),
  canLinkDiscord: z.boolean(),
  closesOnPublish: z.boolean(),
  creatorNickname: z.string().nullable(),
  createdAtFormatted: formattedInstantSchema.nullable(),
  discordChannelUrl: z.union([z.null(), z.string()]),
  driveUrl: z.union([z.null(), z.string()]),
  kickoffAt: z.union([z.null(), z.string()]),
});

export const emptyResponseSchema = z.null();

export const studyDiscordLinkSchema = z.object({
  discordStudyId: z.string(),
  discordRoleId: z.string(),
});

/** 백오피스 스터디 목록 중 달 넘기기에 쓰는 칸만 — 같은 클럽의 기수 찾기. */
export const clubCohortsSchema = z.object({
  items: z.array(
    z.object({
      studyId: z.number(),
      programId: z.number(),
      startAt: z.string().nullable(),
      cohortMonth: z.string().nullish(),
    }),
  ),
});

export const nextCohortSchema = z.object({ studyId: z.number(), carried: z.number() });

export const clubPeriodSchema = z.object({ startDate: z.string(), endDate: z.string() });

export const nextCohortPreviewSchema = clubPeriodSchema.extend({ recruitDeadlineDate: z.string() });
