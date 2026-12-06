package com.studyclub.domain.participant;

import static org.assertj.core.api.Assertions.assertThat;

import com.studyclub.domain.study.StudyKind;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class StudyParticipantHistoryTest {

    private static final Long CURRENT_STUDY_ID = 100L;

    private static StudyParticipantFinish row(
            Long accountId, Long studyId, ParticipantStatus status, StudyKind kind, long absences) {
        return new StudyParticipantFinish(
                accountId * 1000 + studyId, accountId, studyId, status, kind, absences);
    }

    @Test
    @DisplayName("지난 참여 - 이 기수를 뺀 완료 · 참여 중단 수와 그중 완주 수를 계정별로 센다")
    void countsPastParticipationsAndFinishes() {
        Map<Long, StudyParticipantHistory> histories =
                StudyParticipantHistory.of(
                        List.of(
                                row(1L, 1L, ParticipantStatus.COMPLETED, StudyKind.STUDY, 0),
                                row(1L, 2L, ParticipantStatus.COMPLETED, StudyKind.STUDY, 1),
                                row(1L, 3L, ParticipantStatus.COMPLETED, StudyKind.CLUB, 2),
                                row(1L, 4L, ParticipantStatus.WITHDRAWN, StudyKind.STUDY, 0),
                                row(2L, 1L, ParticipantStatus.COMPLETED, StudyKind.STUDY, 1)),
                        CURRENT_STUDY_ID);

        assertThat(histories.get(1L).previousParticipationCount()).isEqualTo(4);
        assertThat(histories.get(1L).finishedParticipationCount()).isEqualTo(2);
        assertThat(histories.get(1L).completionRate()).isEqualTo(50);
        assertThat(histories.get(2L).previousParticipationCount()).isEqualTo(1);
        assertThat(histories.get(2L).completionRate()).isZero();
    }

    @Test
    @DisplayName("지난 참여 - 이 기수 · 진행 중 · 회원 탈퇴 행은 세지 않고, 남는 참여가 없으면 계정이 빠진다")
    void skipsCurrentStudyAndUnfinishedRows() {
        Map<Long, StudyParticipantHistory> histories =
                StudyParticipantHistory.of(
                        List.of(
                                row(
                                        1L,
                                        CURRENT_STUDY_ID,
                                        ParticipantStatus.COMPLETED,
                                        StudyKind.CLUB,
                                        0),
                                row(1L, 2L, ParticipantStatus.ACTIVE, StudyKind.STUDY, 0),
                                row(1L, 3L, ParticipantStatus.PAUSED, StudyKind.STUDY, 0),
                                row(1L, 4L, ParticipantStatus.DELETED, StudyKind.STUDY, 0)),
                        CURRENT_STUDY_ID);

        assertThat(histories).isEmpty();
    }
}
