import { z } from 'zod';

export const apiAttendanceSchema = z.object({
  study: z.object({
    id: z.number(),
    title: z.string(),
    participantCount: z.number(),
    totalMeetings: z.number(),
    avgAttendanceRate: z.union([z.number(), z.null()]),
  }),
  meetings: z.array(
    z.object({
      id: z.number(),
      scheduledAt: z.string(),
      /** 클럽 기수의 그 날 「YYYY-MM-DD」(KST). 스터디 회차에는 없다 (specs/club-cohort 「출석」). */
      date: z.string().nullish(),
      /** 킥오프 반 소속 회차면 KICKOFF — 출석률에서 뺀다. 옛 서버는 안 내린다 */
      type: z.enum(['KICKOFF', 'REGULAR']).optional(),
    }),
  ),
  participants: z.array(
    z.object({
      participantId: z.number(),
      displayName: z.string(),
      discordNickname: z.union([z.string(), z.null()]).optional(),
      participantRole: z.string(),
      captain: z.boolean(),
      participantStatus: z.string(),
      leftAt: z.union([z.string(), z.null()]),
      attendances: z.array(
        z.object({
          meetingId: z.number(),
          status: z.union([z.string(), z.null()]),
        }),
      ),
      attendanceRate: z.union([z.number(), z.null()]),
      // 클럽 기수 — 신청 폼에서 「출석부 표시」를 고른 질문(2개까지)의 답, 폼 질문 순서대로. 스터디는 빈 목록 · 옛 서버는 없다
      rosterAnswers: z.array(z.union([z.string(), z.null()])).optional(),
    }),
  ),
});

/** 클럽 날짜 판이 읽는 명부 — 출석 값이 네 가지로 좁혀진다. */
export const apiClubRosterSchema = apiAttendanceSchema.extend({
  participants: z.array(
    apiAttendanceSchema.shape.participants.element.extend({
      attendances: z.array(
        z.object({
          meetingId: z.number(),
          status: z.enum(['PRESENT', 'LATE', 'ABSENT', 'EXCUSED']).nullable(),
        }),
      ),
    }),
  ),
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
