export type ApiAttendance = {
  study: {
    id: number;
    title: string;
    participantCount: number;
    totalMeetings: number;
    avgAttendanceRate: number | null;
  };
  /** `type` — 킥오프 반 소속 회차면 KICKOFF (출석률에서 뺀다). 옛 서버는 안 내린다 */
  meetings: Array<{ id: number; scheduledAt: string; type?: 'KICKOFF' | 'REGULAR' }>;
  participants: Array<{
    participantId: number;
    displayName: string;
    /** 스터디클럽 디스코드 서버 별명 (10-18 D6). 회원 탈퇴면 null. 서버가 아직 안 내리면 없다. */
    discordNickname?: string | null;
    participantRole: string;
    captain: boolean;
    participantStatus: string;
    leftAt: string | null;
    /** status null = 미체크 (specs/attendance) */
    attendances: Array<{ meetingId: number; status: string | null }>;
    attendanceRate: number | null;
    /** 클럽 기수 — 「출석부 표시」 질문(2개까지)의 답, 폼 질문 순서대로. 답이 없으면 그 자리는 null · 스터디는 빈 목록 (specs/club-cohort) */
    rosterAnswers?: Array<string | null>;
  }>;
};
