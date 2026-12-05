package com.studyclub.domain.participant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import java.time.Instant;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class StudyParticipantTest {

    private StudyParticipant participantWith(ParticipantStatus status, Instant leftAt) {
        return StudyParticipant.builder()
                .accountId(1L)
                .studyGroupId(1L)
                .studyId(1L)
                .status(status)
                .participantRole(ParticipantRole.MEMBER)
                .joinedAt(Instant.parse("2026-01-01T00:00:00Z"))
                .leftAt(leftAt)
                .build();
    }

    @Test
    @DisplayName("markWithdrawn_호출_시_STATUS가_WITHDRAWN이고_leftAt이_기록된다")
    void markWithdrawn_호출_시_STATUS가_WITHDRAWN이고_leftAt이_기록된다() {
        StudyParticipant participant = participantWith(ParticipantStatus.ACTIVE, null);
        Instant withdrawnAt = Instant.parse("2026-06-01T00:00:00Z");

        participant.markWithdrawn(withdrawnAt);

        assertThat(participant.getStatus()).isEqualTo(ParticipantStatus.WITHDRAWN);
        assertThat(participant.getLeftAt()).isEqualTo(withdrawnAt);
    }

    @Test
    @DisplayName("참여 중단 - ACTIVE·PAUSED 는 WITHDRAWN 이 되고 true")
    void withdrawActiveOrPaused() {
        Instant now = Instant.parse("2026-06-01T00:00:00Z");
        for (ParticipantStatus status :
                new ParticipantStatus[] {ParticipantStatus.ACTIVE, ParticipantStatus.PAUSED}) {
            StudyParticipant participant = participantWith(status, null);

            assertThat(participant.withdraw(now)).isTrue();
            assertThat(participant.getStatus()).isEqualTo(ParticipantStatus.WITHDRAWN);
            assertThat(participant.getLeftAt()).isEqualTo(now);
        }
    }

    @Test
    @DisplayName("참여 중단 - 이미 WITHDRAWN 이면 leftAt 을 덮어쓰지 않고 false (멱등)")
    void withdrawIsIdempotent() {
        Instant withdrawnAt = Instant.parse("2026-03-01T00:00:00Z");
        StudyParticipant participant = participantWith(ParticipantStatus.WITHDRAWN, withdrawnAt);

        assertThat(participant.withdraw(Instant.parse("2026-06-01T00:00:00Z"))).isFalse();
        assertThat(participant.getLeftAt()).isEqualTo(withdrawnAt);
    }

    @Test
    @DisplayName("참여 중단 - 완주·탈퇴한 행은 PARTICIPANT_NOT_ACTIVE")
    void withdrawRejectsFinishedRows() {
        for (ParticipantStatus status :
                new ParticipantStatus[] {ParticipantStatus.COMPLETED, ParticipantStatus.DELETED}) {
            StudyParticipant participant = participantWith(status, null);

            assertThatThrownBy(() -> participant.withdraw(Instant.now()))
                    .isInstanceOfSatisfying(
                            BusinessException.class,
                            e ->
                                    assertThat(e.errorCode())
                                            .isEqualTo(ErrorCode.PARTICIPANT_NOT_ACTIVE));
            assertThat(participant.getStatus()).isEqualTo(status);
        }
    }

    @Test
    @DisplayName("완료 - ACTIVE · PAUSED 는 COMPLETED 가 되고 true, leftAt 은 비워 둔다")
    void completeActiveAndPaused() {
        for (ParticipantStatus status :
                new ParticipantStatus[] {ParticipantStatus.ACTIVE, ParticipantStatus.PAUSED}) {
            StudyParticipant participant = participantWith(status, null);

            assertThat(participant.complete()).as(status.name()).isTrue();
            assertThat(participant.getStatus()).isEqualTo(ParticipantStatus.COMPLETED);
            assertThat(participant.getLeftAt()).isNull();
        }
    }

    @Test
    @DisplayName("완료 - WITHDRAWN · DELETED · COMPLETED 는 그대로 두고 false")
    void completeLeavesOtherStatuses() {
        Instant leftAt = Instant.parse("2026-03-01T00:00:00Z");
        for (ParticipantStatus status :
                new ParticipantStatus[] {
                    ParticipantStatus.WITHDRAWN,
                    ParticipantStatus.DELETED,
                    ParticipantStatus.COMPLETED
                }) {
            Instant before =
                    status == ParticipantStatus.WITHDRAWN || status == ParticipantStatus.DELETED
                            ? leftAt
                            : null;
            StudyParticipant participant = participantWith(status, before);

            assertThat(participant.complete()).as(status.name()).isFalse();
            assertThat(participant.getStatus()).isEqualTo(status);
            assertThat(participant.getLeftAt()).isEqualTo(before);
        }
    }

    @Test
    @DisplayName("회원 탈퇴 - ACTIVE(leftAt 없음)였다면 탈퇴 시각을 leftAt 으로 채운다")
    void setsLeftAtForActiveParticipant() {
        StudyParticipant participant = participantWith(ParticipantStatus.ACTIVE, null);
        Instant deletedAt = Instant.parse("2026-09-01T00:00:00Z");

        participant.markDeletedDueToAccountDeletion(deletedAt);

        assertThat(participant.getStatus()).isEqualTo(ParticipantStatus.DELETED);
        assertThat(participant.getLeftAt()).isEqualTo(deletedAt);
    }

    @Test
    @DisplayName("회원 탈퇴 - 이미 WITHDRAWN 이었다면 하차 시각을 덮어쓰지 않는다 (출석률 오염 방지)")
    void keepsOriginalLeftAtWhenAlreadyWithdrawn() {
        Instant withdrawnAt = Instant.parse("2026-03-01T00:00:00Z");
        StudyParticipant participant = participantWith(ParticipantStatus.WITHDRAWN, withdrawnAt);
        Instant deletedAt = Instant.parse("2026-09-01T00:00:00Z");

        participant.markDeletedDueToAccountDeletion(deletedAt);

        assertThat(participant.getStatus()).isEqualTo(ParticipantStatus.DELETED);
        assertThat(participant.getLeftAt()).isEqualTo(withdrawnAt);
    }

    @Test
    @DisplayName("재신청 - 하차했던 행을 ACTIVE 크루로 되살리고 참여 시작을 재신청 시각으로 옮긴다")
    void rejoinResetsStatusRoleAndJoinedAt() {
        StudyParticipant participant =
                participantWith(ParticipantStatus.WITHDRAWN, Instant.parse("2026-03-01T00:00:00Z"));
        Instant rejoinedAt = Instant.parse("2026-10-20T00:00:00Z");

        participant.rejoinByApplication(rejoinedAt);

        assertThat(participant.getStatus()).isEqualTo(ParticipantStatus.ACTIVE);
        assertThat(participant.getParticipantRole()).isEqualTo(ParticipantRole.MEMBER);
        assertThat(participant.getJoinedAt()).isEqualTo(rejoinedAt);
        assertThat(participant.getLeftAt()).isNull();
        assertThat(participant.getStudyGroupId()).isEqualTo(1L);
    }
}
