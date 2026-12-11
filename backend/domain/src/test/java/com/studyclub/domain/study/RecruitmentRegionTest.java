package com.studyclub.domain.study;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class RecruitmentRegionTest {

    @Test
    @DisplayName("지역 ↔ 저장 값: 한국 = 서울, 미국 = LA, 동시 = 둘 다, 미정 = unset")
    void roundTrip() {
        for (RecruitmentRegion region : RecruitmentRegion.values()) {
            assertThat(RecruitmentRegion.of(region.toTimeZones())).isEqualTo(region);
        }
        assertThat(RecruitmentRegion.BOTH.toTimeZones().zones())
                .containsExactly("Asia/Seoul", "America/Los_Angeles");
    }

    @Test
    @DisplayName("옛 값 읽기: all → 동시, 뉴욕 → 미국, 한국 · 미국 밖만 → 미정")
    void legacy() {
        assertThat(RecruitmentRegion.of(RecruitmentTimeZones.of("all", null)))
                .isEqualTo(RecruitmentRegion.BOTH);
        assertThat(
                        RecruitmentRegion.of(
                                RecruitmentTimeZones.of("selected", List.of("America/New_York"))))
                .isEqualTo(RecruitmentRegion.US);
        assertThat(
                        RecruitmentRegion.of(
                                RecruitmentTimeZones.of("selected", List.of("Europe/London"))))
                .isEqualTo(RecruitmentRegion.UNSET);
    }

    @Test
    @DisplayName("필터: 한국 → 한국 · 동시, 미국 → 미국 · 동시, 동시 → 동시만, 미정은 늘 통과")
    void admits() {
        assertThat(RecruitmentRegion.KR.admits(RecruitmentRegion.KR)).isTrue();
        assertThat(RecruitmentRegion.KR.admits(RecruitmentRegion.BOTH)).isTrue();
        assertThat(RecruitmentRegion.KR.admits(RecruitmentRegion.US)).isFalse();
        assertThat(RecruitmentRegion.US.admits(RecruitmentRegion.KR)).isFalse();
        assertThat(RecruitmentRegion.BOTH.admits(RecruitmentRegion.KR)).isFalse();
        assertThat(RecruitmentRegion.BOTH.admits(RecruitmentRegion.BOTH)).isTrue();
        assertThat(RecruitmentRegion.BOTH.admits(RecruitmentRegion.UNSET)).isTrue();
        assertThat(RecruitmentRegion.fromFilter("both")).contains(RecruitmentRegion.BOTH);
        assertThat(RecruitmentRegion.fromFilter("JP")).isEmpty();
    }
}
