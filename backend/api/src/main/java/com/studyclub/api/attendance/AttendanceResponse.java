package com.studyclub.api.attendance;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

public record AttendanceResponse(
        StudySummary study,
        List<MeetingSummary> meetings,
        List<ParticipantAttendance> participants) {

    public record StudySummary(
            long id,
            String title,
            int participantCount,
            int totalMeetings,
            Double avgAttendanceRate) {}

    public record MeetingSummary(
            long id,
            Instant scheduledAt,
            /** 클럽 기수 전용 — 회차의 KST 날짜(클럽의 하루는 KST 로 센다). 일반 스터디는 null. */
            LocalDate date,
            /**
             * {@code KICKOFF} · {@code REGULAR} — 킥오프 반 소속 회차면 KICKOFF (출석률에서 뺀다). 화면이 이 값으로 킥오프 칸을
             * 판정한다.
             */
            String type) {}

    public record ParticipantAttendance(
            long participantId,
            String displayName,
            /** 스터디클럽 디스코드 서버 별명. 연동 안 했거나 회원 탈퇴면 null (share D6). */
            String discordNickname,
            String participantRole,
            boolean captain,
            String participantStatus,
            Instant leftAt,
            List<AttendanceEntry> attendances,
            Double attendanceRate,
            /**
             * 클럽 기수 전용 — showInRoster=true 질문(최대 2개)의 답. 폼의 질문 순서대로, 답이 없으면 그 자리는 null. 일반 스터디 · 켠
             * 질문이 없으면 빈 목록.
             */
            List<String> rosterAnswers) {}

    public record AttendanceEntry(long meetingId, String status) {}
}
