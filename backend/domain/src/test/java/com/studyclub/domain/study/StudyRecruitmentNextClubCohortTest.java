package com.studyclub.domain.study;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.studyclub.common.error.BusinessException;
import java.time.Instant;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class StudyRecruitmentNextClubCohortTest {

    private static final Instant DEADLINE = Instant.parse("2026-12-31T14:59:59Z");

    @Test
    @DisplayName("성공 - 「1차 모집」, 마감 · 정원을 넣고 시작 시각은 비워 둔다")
    void forNextClubCohort() {
        StudyRecruitment recruitment = StudyRecruitment.forNextClubCohort(20L, DEADLINE, 15, 3);

        assertThat(recruitment.getStudyId()).isEqualTo(20L);
        assertThat(recruitment.getTitle()).isEqualTo(StudyRecruitment.FIRST_TITLE);
        assertThat(recruitment.getDescription()).isEmpty();
        assertThat(recruitment.getRecruitDeadlineAt()).isEqualTo(DEADLINE);
        assertThat(recruitment.getRecruitmentCapacity()).isEqualTo(15);
        assertThat(recruitment.getStartAt()).isNull();
    }

    @Test
    @DisplayName("성공 - 정원이 없으면 제한 없음, 이어서 참여할 사람 수와 같은 정원도 된다")
    void forNextClubCohort_capacityBoundary() {
        assertThat(
                        StudyRecruitment.forNextClubCohort(20L, DEADLINE, null, 3)
                                .getRecruitmentCapacity())
                .isNull();
        assertThat(StudyRecruitment.forNextClubCohort(20L, DEADLINE, 3, 3).getRecruitmentCapacity())
                .isEqualTo(3);
    }

    @Test
    @DisplayName("실패 - 정원이 이어서 참여할 사람 수보다 적으면 400")
    void forNextClubCohort_capacityBelowCarried() {
        assertThatThrownBy(() -> StudyRecruitment.forNextClubCohort(20L, DEADLINE, 2, 3))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("capacity");
    }
}
