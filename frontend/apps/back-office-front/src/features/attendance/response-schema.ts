import { z } from 'zod';

export const apiAttendanceSchema = z.object({
  study: z.object({
    id: z.number(),
    title: z.string(),
    participantCount: z.number(),
    totalMeetings: z.number(),
    avgAttendanceRate: z.union([z.null(), z.number()]),
  }),
  meetings: z.array(
    z.object({
      id: z.number(),
      scheduledAt: z.string(),
      /** 클럽 기수의 그 날 「YYYY-MM-DD」(KST). 스터디 회차에는 없다 (specs/club-cohort 「출석」). */
      date: z.string().nullish(),
    }),
  ),
  participants: z.array(
    z.object({
      participantId: z.number(),
      displayName: z.string(),
      discordNickname: z.union([z.string(), z.null()]).optional(),
      /** 신청 폼 「출석부 표시」 질문(2개까지)의 답 — 폼 질문 순서대로, 답이 없으면 null. 클럽 출석 판의 신청 답 열 (specs/club-cohort 「출석」). */
      rosterAnswers: z.array(z.union([z.string(), z.null()])).optional(),
      participantRole: z.string(),
      captain: z.boolean(),
      participantStatus: z.string(),
      leftAt: z.union([z.null(), z.string()]),
      attendances: z.array(
        z.object({
          meetingId: z.number(),
          status: z.union([
            z.null(),
            z.literal('PRESENT'),
            z.literal('LATE'),
            z.literal('ABSENT'),
            z.literal('EXCUSED'),
          ]),
        }),
      ),
      attendanceRate: z.union([z.null(), z.number()]),
    }),
  ),
});

/** 스터디 출석률 요약 — 모든 반 가중평균(0 ~ 1). 체크된 회차가 없으면 null. */
export const apiAttendanceSummarySchema = z.object({
  attendanceRate: z.union([z.null(), z.number()]),
});

export const emptyResponseSchema = z.null();
