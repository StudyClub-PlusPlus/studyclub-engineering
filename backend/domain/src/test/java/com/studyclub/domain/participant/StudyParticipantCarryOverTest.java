package com.studyclub.domain.participant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

class StudyParticipantCarryOverTest {

    private static final Instant JOINED = Instant.parse("2026-12-14T00:00:00Z");

    @ParameterizedTest
    @EnumSource(
            value = ParticipantStatus.class,
            names = {"ACTIVE", "COMPLETED"})
    @DisplayName("ACTIVE · COMPLETED 는 다음 기수 기본 반의 ACTIVE 크루가 되고 이전 참여 ID 를 남긴다 — 네비게이터도 크루로")
    void carryOver(ParticipantStatus status) {
        StudyParticipant previous = previous(status, ParticipantRole.LEADER);

        StudyParticipant carried = StudyParticipant.carryOver(previous, 20L, 200L, JOINED);

        assertThat(carried.getId()).isNull();
        assertThat(carried.getAccountId()).isEqualTo(5L);
        assertThat(carried.getStudyId()).isEqualTo(20L);
        assertThat(carried.getStudyGroupId()).isEqualTo(200L);
        assertThat(carried.getStatus()).isEqualTo(ParticipantStatus.ACTIVE);
        assertThat(carried.getParticipantRole()).isEqualTo(ParticipantRole.MEMBER);
        assertThat(carried.getJoinedAt()).isEqualTo(JOINED);
        assertThat(carried.getCarriedFromId()).isEqualTo(99L);
    }

    @ParameterizedTest
    @EnumSource(
            value = ParticipantStatus.class,
            names = {"ACTIVE", "COMPLETED"},
            mode = EnumSource.Mode.EXCLUDE)
    @DisplayName("참여 중단 · 탈퇴 등은 넘어가지 않는다")
    void carryOver_rejected(ParticipantStatus status) {
        StudyParticipant previous = previous(status, ParticipantRole.MEMBER);

        assertThatThrownBy(() -> StudyParticipant.carryOver(previous, 20L, 200L, JOINED))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("넘어가는 상태는 ACTIVE · COMPLETED 둘이다")
    void carryableStatuses() {
        assertThat(StudyParticipant.CARRYABLE_STATUSES)
                .containsExactlyInAnyOrder(ParticipantStatus.ACTIVE, ParticipantStatus.COMPLETED);
    }

    private static StudyParticipant previous(ParticipantStatus status, ParticipantRole role) {
        return StudyParticipant.builder()
                .id(99L)
                .accountId(5L)
                .studyId(10L)
                .studyGroupId(100L)
                .status(status)
                .participantRole(role)
                .joinedAt(Instant.parse("2026-12-01T00:00:00Z"))
                .build();
    }
}
