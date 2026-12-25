package com.studyclub.api.studygroup;

import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.ParticipantStatus;
import java.time.Instant;
import java.util.List;

/** 백오피스 참여 명단. specs/study-group/spec.md 「참여 명단」 */
public record StudyParticipantsResponse(
        Long studyId,
        int participantCount,
        Integer recruitmentCapacity,
        /** 담당 캡틴 — 명부와 상관없다. 없으면 null. */
        OwnerCaptainResponse.OwnerCaptain ownerCaptain,
        /** 「담당 캡틴」 칸의 후보 — 캡틴 계정 전체, 닉네임순. */
        List<CaptainCandidate> captainCandidates,
        List<Group> groups,
        List<Participant> participants) {

    /**
     * @param onboarded false 면 {@code nickname} 은 가입 때 붙은 임시값이다
     */
    public record CaptainCandidate(Long accountId, String nickname, boolean onboarded) {}

    public record Group(
            Long groupId,
            String name,
            boolean isDefault,
            boolean canDelete,
            /** 반별 스터디 시간의 요일 키, 월 → 일 순서. 정하지 않았으면 빈 목록. */
            List<String> daysOfWeek,
            /** {@code timezone} 기준 {@code HH:mm}. 정하지 않았으면 null. */
            String startTime,
            /** IANA 시간대. 정하지 않았으면 {@code Asia/Seoul}. */
            String timezone) {}

    public record Participant(
            Long participantId,
            Long accountId,
            String nickname,
            String discordNickname,
            String regionGroup,
            String timeZone,
            /** 이 스터디 신청서의 참여 가능 요일 키, 월 → 일 순서. 신청서가 없으면 빈 목록. */
            List<String> availableDays,
            Long groupId,
            ParticipantRole participantRole,
            ParticipantStatus status,
            boolean captain,
            Instant joinedAt) {}
}
