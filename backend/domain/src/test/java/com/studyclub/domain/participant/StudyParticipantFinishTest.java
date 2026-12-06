package com.studyclub.domain.participant;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.domain.study.StudyKind;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

class StudyParticipantFinishTest {

    private static StudyParticipantFinish finish(
            ParticipantStatus status, StudyKind kind, long absences) {
        return new StudyParticipantFinish(1L, 1L, 1L, status, kind, absences);
    }

    @Test
    @DisplayName("완주 - 클럽은 완료하면 결석이 있어도 완주다")
    void clubCompletedIsFinished() {
        assertThat(finish(ParticipantStatus.COMPLETED, StudyKind.CLUB, 3).finished()).isTrue();
    }

    @Test
    @DisplayName("완주 - 일반 스터디는 완료하고 결석이 0번이면 완주다")
    void studyCompletedWithoutAbsenceIsFinished() {
        assertThat(finish(ParticipantStatus.COMPLETED, StudyKind.STUDY, 0).finished()).isTrue();
    }

    @Test
    @DisplayName("완주 - 일반 스터디는 결석이 1번이라도 있으면 완료일 뿐 완주가 아니다")
    void studyCompletedWithAbsenceIsNotFinished() {
        assertThat(finish(ParticipantStatus.COMPLETED, StudyKind.STUDY, 1).finished()).isFalse();
    }

    @Test
    @DisplayName("완주 - 스터디 행이 없어 종류를 모르면 일반 스터디처럼 결석 수로 판정한다")
    void unknownKindFollowsAbsences() {
        assertThat(finish(ParticipantStatus.COMPLETED, null, 0).finished()).isTrue();
        assertThat(finish(ParticipantStatus.COMPLETED, null, 1).finished()).isFalse();
    }

    @ParameterizedTest
    @EnumSource(
            value = ParticipantStatus.class,
            names = "COMPLETED",
            mode = EnumSource.Mode.EXCLUDE)
    @DisplayName("완주 - 완료(COMPLETED)가 아니면 클럽이어도 · 결석이 없어도 완주가 아니다")
    void notCompletedIsNotFinished(ParticipantStatus status) {
        assertThat(finish(status, StudyKind.CLUB, 0).finished()).isFalse();
        assertThat(finish(status, StudyKind.STUDY, 0).finished()).isFalse();
    }
}
