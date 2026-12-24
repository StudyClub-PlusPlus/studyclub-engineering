package com.studyclub.domain.study;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.studyclub.common.error.BusinessException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class StudyNextClubCohortTest {

    private static final ZoneId KST = ZoneId.of("Asia/Seoul");

    @ParameterizedTest(name = "{0}~{1} 다음 기수는 {2}~{3}")
    @CsvSource({
        "2026-12-01, 2026-12-31, 2027-01-01, 2027-01-31",
        "2027-03-01, 2027-04-04, 2027-04-05, 2027-05-02",
        "2027-03-01, 2027-04-11, 2027-04-12, 2027-05-02",
        "2027-03-01, 2027-03-31, 2027-04-01, 2027-05-02",
    })
    void startsTheDayAfterAndClosesTheDayBefore(
            LocalDate start, LocalDate end, LocalDate nextStart, LocalDate nextEnd) {
        Study current = cohort(start, end);

        Study next = current.nextClubCohort(StudyKind.CLUB, "새벽 클럽", 7L);

        assertThat(next.getStartAt()).isEqualTo(midnight(nextStart));
        assertThat(next.getEndAt()).isEqualTo(midnight(nextEnd.plusDays(1)));
        assertThat(next.getCohortMonth()).isEqualTo(nextStart.withDayOfMonth(1));
        assertThat(current.nextCohortRecruitDeadline())
                .isEqualTo(end.atTime(23, 59, 59).atZone(KST).toInstant());
    }

    @Test
    @DisplayName("종료일을 당겨 다음 시작일이 같은 달이면 다음 달 기수다 — 종료일도 그 기수 달의 규칙")
    void shortenedCohortIsFollowedByTheNextMonth() {
        Study current = cohort(LocalDate.of(2027, 3, 1), LocalDate.of(2027, 3, 20));

        Study next = current.nextClubCohort(StudyKind.CLUB, "새벽 클럽", 7L);

        assertThat(next.getStartAt()).isEqualTo(midnight(LocalDate.of(2027, 3, 21)));
        assertThat(next.getEndAt()).isEqualTo(midnight(LocalDate.of(2027, 5, 3)));
        assertThat(next.getCohortMonth()).isEqualTo(LocalDate.of(2027, 4, 1));
        assertThat(current.nextCohortMonth()).isEqualTo(YearMonth.of(2027, 4));
    }

    @Test
    @DisplayName("종료일이 없는 기수는 다음 기수 기간을 정할 수 없다")
    void rejectsCohortWithoutEnd() {
        Study current = cohort(LocalDate.of(2027, 3, 1), null);

        assertThatThrownBy(() -> current.nextClubCohort(StudyKind.CLUB, "새벽 클럽", 7L))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("종료일");
    }

    private static Study cohort(LocalDate start, LocalDate end) {
        return Study.builder()
                .id(10L)
                .programId(3L)
                .title("새벽 클럽")
                .oneLineSummary("소개")
                .category(StudyCategory.DATA)
                .status(StudyStatus.OPEN)
                .cohortMonth(start.withDayOfMonth(1))
                .startAt(midnight(start))
                .endAt(end == null ? null : midnight(end.plusDays(1)))
                .build();
    }

    private static Instant midnight(LocalDate day) {
        return day.atStartOfDay(KST).toInstant();
    }

    @Test
    @DisplayName("다음 달 기수 - 다음 달 1일 0시(KST)부터 그다음 달 1일 0시까지, 작성 중, 복사 목록만 옮기고 담당 캡틴은 만든 사람")
    void nextClubCohort() {
        Study current =
                Study.builder()
                        .id(10L)
                        .programId(3L)
                        .title("12월 기수")
                        .oneLineSummary("소개")
                        .description("설명")
                        .category(StudyCategory.DATA)
                        .status(StudyStatus.OPEN)
                        .thumbnailUrl("https://cdn.example.test/t.png")
                        .schedule("매일")
                        .discordChannelUrl("https://discord.example.test/c")
                        .driveUrl("https://drive.example.test/d")
                        .ownerCaptainId(1L)
                        .cohortMonth(LocalDate.of(2026, 12, 1))
                        .startAt(at(2026, 12, 1))
                        .endAt(at(2027, 1, 1))
                        .build();

        Study next = current.nextClubCohort(StudyKind.CLUB, "새벽 클럽", 7L);

        assertThat(next.getId()).isNull();
        assertThat(next.getProgramId()).isEqualTo(3L);
        assertThat(next.getTitle()).isEqualTo("새벽 클럽");
        assertThat(next.getStatus()).isEqualTo(StudyStatus.DRAFT);
        assertThat(next.getCohortMonth()).isEqualTo(LocalDate.of(2027, 1, 1));
        assertThat(next.getStartAt()).isEqualTo(at(2027, 1, 1));
        assertThat(next.getEndAt()).isEqualTo(at(2027, 2, 1));
        assertThat(next.getOneLineSummary()).isEqualTo("소개");
        assertThat(next.getDescription()).isEqualTo("설명");
        assertThat(next.getCategory()).isEqualTo(StudyCategory.DATA);
        assertThat(next.getDiscordChannelUrl()).isEqualTo("https://discord.example.test/c");
        assertThat(next.getDriveUrl()).isEqualTo("https://drive.example.test/d");
        assertThat(next.getThumbnailUrl()).isNull();
        assertThat(next.getSchedule()).isNull();
        assertThat(next.getCreatedBy()).isEqualTo(7L);
        assertThat(next.getOwnerCaptainId()).isEqualTo(7L);
    }

    @Test
    @DisplayName("기수의 달 - COHORT_MONTH 가 없으면 시작일을 KST 로 본 달. 둘 다 없으면 다음 달 기수를 만들 수 없다(400)")
    void cohortMonthFallsBackToStart() {
        Study noMonth =
                Study.builder()
                        .programId(3L)
                        .status(StudyStatus.OPEN)
                        .startAt(at(2026, 11, 15))
                        .endAt(at(2026, 12, 1))
                        .build();
        assertThat(noMonth.clubCohortMonth()).isEqualTo(YearMonth.of(2026, 11));
        assertThat(noMonth.nextClubCohort(StudyKind.CLUB, "클럽", 1L).getCohortMonth())
                .isEqualTo(LocalDate.of(2026, 12, 1));

        Study unknown = Study.builder().programId(3L).status(StudyStatus.OPEN).build();
        assertThatThrownBy(() -> unknown.nextClubCohort(StudyKind.CLUB, "클럽", 1L))
                .isInstanceOf(BusinessException.class);
    }

    @Test
    @DisplayName("다음 달 기수 - 클럽이 아니면 400")
    void nextClubCohort_notClub() {
        Study study =
                Study.builder()
                        .programId(3L)
                        .status(StudyStatus.OPEN)
                        .startAt(at(2026, 12, 1))
                        .build();

        assertThatThrownBy(() -> study.nextClubCohort(StudyKind.STUDY, "스터디", 1L))
                .isInstanceOf(BusinessException.class)
                .hasMessageContaining("클럽 기수가 아닙니다");
    }

    @Test
    @DisplayName("다음 기수의 달 · 모집 마감 - 종료일 다음 날의 달, 마감은 종료일 23:59:59(KST). 종료일이 없으면 둘 다 null")
    void nextCohortMonthAndDeadline() {
        Study december =
                Study.builder()
                        .programId(3L)
                        .status(StudyStatus.OPEN)
                        .cohortMonth(LocalDate.of(2026, 12, 1))
                        .startAt(at(2026, 12, 15))
                        .endAt(at(2027, 1, 1))
                        .build();
        assertThat(december.nextCohortMonth()).isEqualTo(YearMonth.of(2027, 1));
        assertThat(december.nextCohortRecruitDeadline())
                .isEqualTo(Instant.parse("2026-12-31T14:59:59Z"));

        Study unknown = Study.builder().programId(3L).status(StudyStatus.DRAFT).build();
        assertThat(unknown.nextCohortMonth()).isNull();
        assertThat(unknown.nextCohortRecruitDeadline()).isNull();
    }

    @Test
    @DisplayName("기수의 달 맞추기 - 시작일의 달 1일로 맞추고, 시작일이 없으면 비운다")
    void syncCohortMonthToStart() {
        Study study =
                Study.builder()
                        .programId(3L)
                        .status(StudyStatus.DRAFT)
                        .startAt(at(2027, 3, 31))
                        .build();
        study.syncCohortMonthToStart();
        assertThat(study.getCohortMonth()).isEqualTo(LocalDate.of(2027, 3, 1));

        Study noStart = Study.builder().programId(3L).status(StudyStatus.DRAFT).build();
        noStart.syncCohortMonthToStart();
        assertThat(noStart.getCohortMonth()).isNull();
    }

    @Test
    @DisplayName("만들기 버튼 - 진행 중인 클럽 기수이고 다음 달 기수가 없을 때만 연다")
    void canCreateNextCohort() {
        Instant now = at(2026, 12, 14);
        Study ongoing =
                Study.builder()
                        .programId(3L)
                        .status(StudyStatus.OPEN)
                        .startAt(at(2026, 12, 1))
                        .endAt(at(2027, 1, 1))
                        .build();
        assertThat(ongoing.canCreateNextCohort(StudyKind.CLUB, false, now)).isTrue();
        assertThat(ongoing.canCreateNextCohort(StudyKind.CLUB, true, now)).isFalse();
        assertThat(ongoing.canCreateNextCohort(StudyKind.STUDY, false, now)).isFalse();

        Study notStarted =
                Study.builder()
                        .programId(3L)
                        .status(StudyStatus.OPEN)
                        .startAt(at(2027, 1, 1))
                        .endAt(at(2027, 2, 1))
                        .build();
        assertThat(notStarted.canCreateNextCohort(StudyKind.CLUB, false, now)).isFalse();
        assertThat(ongoing.canCreateNextCohort(StudyKind.CLUB, false, at(2027, 1, 1))).isFalse();

        Study draft =
                Study.builder()
                        .programId(3L)
                        .status(StudyStatus.DRAFT)
                        .startAt(at(2026, 12, 1))
                        .endAt(at(2027, 1, 1))
                        .build();
        assertThat(draft.canCreateNextCohort(StudyKind.CLUB, false, now)).isFalse();
    }

    private static Instant at(int year, int month, int day) {
        return LocalDate.of(year, month, day).atStartOfDay(KST).toInstant();
    }
}
