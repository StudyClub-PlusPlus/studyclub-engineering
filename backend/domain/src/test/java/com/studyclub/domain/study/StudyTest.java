package com.studyclub.domain.study;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import java.time.Instant;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Objects;
import org.assertj.core.data.TemporalUnitOffset;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class StudyTest {

    @Test
    @DisplayName("모집 중 + 마감 2일 후 → 종료 임박")
    void closingSoon_openAndDeadlineWithin3Days() {
        var study = getStudy(StudyStatus.OPEN);
        assertThat(study.isClosingSoon(Instant.now().plus(2, ChronoUnit.DAYS))).isTrue();
    }

    @Test
    @DisplayName("모집 중 + 마감 30일 후 → 종료 임박 아님")
    void notClosingSoon_openButDeadlineFarAway() {
        var study = getStudy(StudyStatus.OPEN);
        assertThat(study.isClosingSoon(Instant.now().plus(30, ChronoUnit.DAYS))).isFalse();
    }

    @Test
    @DisplayName("마감됨 + 마감일 가까움 → 종료 임박 아님 (OPEN 이 아니므로)")
    void notClosingSoon_closedStatus() {
        var study = getStudy(StudyStatus.CLOSED);
        assertThat(study.isClosingSoon(Instant.now().plus(1, ChronoUnit.DAYS))).isFalse();
    }

    @Test
    @DisplayName("모집 예정 + 마감일 가까움 → 종료 임박 아님 (OPEN 이 아니므로)")
    void notClosingSoon_draftStatus() {
        var study = getStudy(StudyStatus.DRAFT);
        assertThat(study.isClosingSoon(Instant.now().plus(1, ChronoUnit.DAYS))).isFalse();
    }

    @Test
    @DisplayName("모집 중 + 마감일 null → 종료 임박 아님")
    void notClosingSoon_nullDeadline() {
        var study = getStudy(StudyStatus.OPEN);
        assertThat(study.isClosingSoon(null)).isFalse();
    }

    @Test
    @DisplayName("모집 중 + 마감 전 + 정원 미달 → RECRUITING")
    void recruiting_beforeDeadlineAndUnderCapacity() {
        var study = getStudy(StudyStatus.OPEN, 30);
        assertThat(study.recruitStatus(29, Instant.now().plus(7, ChronoUnit.DAYS), 30))
                .isEqualTo(RecruitStatus.RECRUITING);
    }

    @Test
    @DisplayName("마감 시각이 정확히 지금 → RECRUIT_CLOSED (경계는 마감 쪽)")
    void recruitClosed_deadlineExactlyNow() {
        var study = getStudy(StudyStatus.OPEN, 30);
        assertThat(study.recruitStatus(0, Instant.now(), 30))
                .isEqualTo(RecruitStatus.RECRUIT_CLOSED);
    }

    @Test
    @DisplayName("고정 asOf: 마감 시각과 같으면 RECRUIT_CLOSED, 1초 전이면 RECRUITING")
    void recruitStatus_fixedAsOf_makesDeadlineBoundaryDeterministic() {
        var study = getStudy(StudyStatus.OPEN, 30);
        var deadline = Instant.parse("2026-06-15T12:00:00Z");

        assertThat(study.recruitStatus(0, deadline, 30, deadline))
                .isEqualTo(RecruitStatus.RECRUIT_CLOSED);
        assertThat(study.recruitStatus(0, deadline, 30, deadline.minusSeconds(1)))
                .isEqualTo(RecruitStatus.RECRUITING);
    }

    @Test
    @DisplayName("고정 asOf: 마감 2일 후면 종료 임박, asOf가 마감 직후면 아님")
    void isClosingSoon_fixedAsOf_makesWindowDeterministic() {
        var study = getStudy(StudyStatus.OPEN);
        var asOf = Instant.parse("2026-06-01T00:00:00Z");
        var deadline = asOf.plus(2, ChronoUnit.DAYS);

        assertThat(study.isClosingSoon(deadline, asOf)).isTrue();
        assertThat(study.isClosingSoon(deadline, deadline)).isFalse();
    }

    @Test
    @DisplayName("마감 1초 전 → RECRUITING")
    void recruiting_oneSecondBeforeDeadline() {
        var study = getStudy(StudyStatus.OPEN, 30);
        assertThat(study.recruitStatus(0, Instant.now().plusSeconds(1), 30))
                .isEqualTo(RecruitStatus.RECRUITING);
    }

    @Test
    @DisplayName("마감 시각 경과 → RECRUIT_CLOSED")
    void recruitClosed_deadlinePassed() {
        var study = getStudy(StudyStatus.OPEN, 30);
        assertThat(study.recruitStatus(0, Instant.now().minusSeconds(1), 30))
                .isEqualTo(RecruitStatus.RECRUIT_CLOSED);
    }

    @Test
    @DisplayName("신청자 수 = 정원 → RECRUIT_CLOSED (정원 도달)")
    void recruitClosed_capacityReached() {
        var study = getStudy(StudyStatus.OPEN);
        assertThat(study.recruitStatus(30, Instant.now().plus(30, ChronoUnit.DAYS), 30))
                .isEqualTo(RecruitStatus.RECRUIT_CLOSED);
    }

    @Test
    @DisplayName("정원 초과 → RECRUIT_CLOSED")
    void recruitClosed_overCapacity() {
        var study = getStudy(StudyStatus.OPEN);
        assertThat(study.recruitStatus(31, Instant.now().plus(30, ChronoUnit.DAYS), 30))
                .isEqualTo(RecruitStatus.RECRUIT_CLOSED);
    }

    @Test
    @DisplayName("정원 null (무제한) + 신청자 많음 → RECRUITING")
    void recruiting_nullCapacityNeverFills() {
        var study = getStudy(StudyStatus.OPEN);
        assertThat(study.recruitStatus(9999, Instant.now().plus(30, ChronoUnit.DAYS), null))
                .isEqualTo(RecruitStatus.RECRUITING);
    }

    @Test
    @DisplayName("마감일 null (상시 모집) + 정원 미달 → RECRUITING")
    void recruiting_nullDeadlineNeverExpires() {
        var study = getStudy(StudyStatus.OPEN);
        assertThat(study.recruitStatus(1, null, 30)).isEqualTo(RecruitStatus.RECRUITING);
    }

    @Test
    @DisplayName("마감일 null (상시 모집) + 정원 도달 → RECRUIT_CLOSED")
    void recruitClosed_nullDeadlineButCapacityReached() {
        var study = getStudy(StudyStatus.OPEN);
        assertThat(study.recruitStatus(30, null, 30)).isEqualTo(RecruitStatus.RECRUIT_CLOSED);
    }

    @Test
    @DisplayName("DRAFT → 모집 상태 없음 (null). OPEN 일 때만 의미 있다")
    void noRecruitStatus_draft() {
        var study = getStudy(StudyStatus.DRAFT);
        assertThat(study.recruitStatus(0, Instant.now().plus(7, ChronoUnit.DAYS), 30)).isNull();
    }

    @Test
    @DisplayName("CLOSED → 모집 상태 없음 (null). 마감이 아니라 '없음'이다")
    void noRecruitStatus_closed() {
        var study = getStudy(StudyStatus.CLOSED);
        assertThat(study.recruitStatus(0, Instant.now().plus(7, ChronoUnit.DAYS), 30)).isNull();
    }

    @Test
    @DisplayName("단계: DRAFT → 없음 (공개 목록 대상이 아니다)")
    void phase_draftIsNull() {
        var study = getStudy(StudyStatus.DRAFT);
        assertThat(study.phase(0, null, 30)).isNull();
    }

    @Test
    @DisplayName("단계: 시작 전 + 모집 중 → RECRUITING")
    void phase_recruiting() {
        var study = phased(StudyStatus.OPEN, days(10), null);
        assertThat(study.phase(0, days(3), 30)).isEqualTo(StudyPhase.RECRUITING);
    }

    @Test
    @DisplayName("단계: 시작 전인데 모집 마감 → UPCOMING (종료가 아니라 시작을 기다린다)")
    void phase_recruitClosedBeforeStart() {
        var study = phased(StudyStatus.OPEN, days(10), null);
        assertThat(study.phase(0, days(-1), 30)).isEqualTo(StudyPhase.UPCOMING);
        assertThat(study.phase(30, days(3), 30)).isEqualTo(StudyPhase.UPCOMING);
    }

    @Test
    @DisplayName("단계: 진행 중 + 모집 중 → ONGOING, 신청은 열려 있다 (추가 모집)")
    void phase_ongoingWhileRecruiting() {
        var study = phased(StudyStatus.OPEN, days(-1), days(30));
        assertThat(study.phase(0, days(3), 30)).isEqualTo(StudyPhase.ONGOING);
        assertThat(study.canApply(0, days(3), 30, Instant.now())).isTrue();
    }

    @Test
    @DisplayName("모집 마감일 규칙: 마지막 진행일이 마감일 뒤여야 한다. 시작일과는 견주지 않는다")
    void recruitDeadlineViolations() {
        assertThat(Study.recruitDeadlineViolations(days(30), days(10))).isEmpty();
        assertThat(Study.recruitDeadlineViolations(days(30), days(30)))
                .containsExactly("recruitDeadline: 종료일은 모집 마감일보다 뒤여야 합니다.");
        assertThat(Study.recruitDeadlineViolations(null, days(10))).isEmpty();
    }

    @Test
    @DisplayName("단계: 시작 후 종료 전 → ONGOING (모집 마감 여부와 무관)")
    void phase_ongoing() {
        var study = phased(StudyStatus.OPEN, days(-1), days(30));
        assertThat(study.phase(0, days(-5), 30)).isEqualTo(StudyPhase.ONGOING);
    }

    @Test
    @DisplayName("단계: 종료 시각 경과 → CLOSED (운영자가 아직 닫지 않아도)")
    void phase_endedByDate() {
        var study = phased(StudyStatus.OPEN, days(-30), days(-1));
        assertThat(study.phase(0, null, 30)).isEqualTo(StudyPhase.CLOSED);
    }

    @Test
    @DisplayName("단계: 운영자 종료 → CLOSED")
    void phase_closedByOperator() {
        var study = phased(StudyStatus.CLOSED, days(10), null);
        assertThat(study.phase(0, days(3), 30)).isEqualTo(StudyPhase.CLOSED);
    }

    @Test
    @DisplayName("단계: 운영자 종료 상태값 ENDED → CLOSED")
    void phase_endedStatus() {
        var study = phased(StudyStatus.ENDED, days(10), null);
        assertThat(study.phase(0, days(3), 30)).isEqualTo(StudyPhase.CLOSED);
    }

    @Test
    @DisplayName("지금 상태: 저장값이 OPEN 이어도 START_AT 이 지나면 ONGOING, END_AT 이 지나면 ENDED (bug-37)")
    void statusAsOf_readsDates() {
        Instant now = Instant.now();
        assertThat(phased(StudyStatus.OPEN, days(3), days(30)).statusAsOf(now))
                .isEqualTo(StudyStatus.OPEN);
        assertThat(phased(StudyStatus.OPEN, days(-1), days(30)).statusAsOf(now))
                .isEqualTo(StudyStatus.ONGOING);
        assertThat(phased(StudyStatus.OPEN, days(-1), null).statusAsOf(now))
                .isEqualTo(StudyStatus.ONGOING);
        assertThat(phased(StudyStatus.OPEN, days(-30), days(-1)).statusAsOf(now))
                .isEqualTo(StudyStatus.ENDED);
        assertThat(phased(StudyStatus.OPEN, null, null).statusAsOf(now))
                .isEqualTo(StudyStatus.OPEN);
        // 경계 — 정확히 그 시각이면 지난 것으로 본다
        assertThat(phased(StudyStatus.OPEN, now, null).statusAsOf(now))
                .isEqualTo(StudyStatus.ONGOING);
        assertThat(phased(StudyStatus.OPEN, days(-1), now).statusAsOf(now))
                .isEqualTo(StudyStatus.ENDED);
        assertThat(phased(StudyStatus.DRAFT, days(-30), days(-1)).statusAsOf(now))
                .isEqualTo(StudyStatus.DRAFT);
        assertThat(phased(StudyStatus.CLOSED, days(-1), days(30)).statusAsOf(now))
                .isEqualTo(StudyStatus.CLOSED);
    }

    @Test
    @DisplayName("끝났다: ENDED · CLOSED 이거나 END_AT 경과. 진행 중: 시작했고 안 끝났다")
    void isEnded_isOngoing() {
        Instant now = Instant.now();
        var started = phased(StudyStatus.OPEN, days(-1), days(30));
        var pastEnd = phased(StudyStatus.OPEN, days(-30), days(-1));
        var notStarted = phased(StudyStatus.OPEN, days(3), days(30));
        assertThat(started.isEnded(now)).isFalse();
        assertThat(started.isOngoing(now)).isTrue();
        assertThat(pastEnd.isEnded(now)).isTrue();
        assertThat(pastEnd.isOngoing(now)).isFalse();
        assertThat(notStarted.isEnded(now)).isFalse();
        assertThat(notStarted.isOngoing(now)).isFalse();
        assertThat(phased(StudyStatus.CLOSED, days(3), null).isEnded(now)).isTrue();
        assertThat(phased(StudyStatus.ENDED, null, null).isEnded(now)).isTrue();
    }

    @Test
    @DisplayName("신청 가능: 마감 1ms 전까지만, 같은 순간부터는 불가 — 조회 시간대와 무관하게 UTC 순간 하나로 판정")
    void canApply_deadlineInstant() {
        var study = getStudy(StudyStatus.OPEN);
        Instant deadline = Instant.parse("2026-09-16T14:59:59Z");

        assertThat(study.canApply(0, deadline, null, deadline.minusMillis(1))).isTrue();
        assertThat(study.canApply(0, deadline, null, deadline)).isFalse();
        assertThat(study.canApply(0, deadline, null, deadline.plusMillis(1))).isFalse();
    }

    @Test
    @DisplayName("신청 가능: 정원이 차거나 OPEN 이 아니면 불가, 마감 없음은 가능")
    void canApply_capacityAndStatus() {
        Instant now = Instant.parse("2026-09-01T00:00:00Z");
        Instant deadline = now.plusSeconds(3600);

        assertThat(getStudy(StudyStatus.OPEN).canApply(2, deadline, 2, now)).isFalse();
        assertThat(getStudy(StudyStatus.OPEN).canApply(1, deadline, 2, now)).isTrue();
        assertThat(getStudy(StudyStatus.OPEN).canApply(0, null, null, now)).isTrue();
        assertThat(getStudy(StudyStatus.DRAFT).canApply(0, deadline, null, now)).isFalse();
    }

    @Test
    @DisplayName("신청 가능: 끝난 스터디(END_AT 경과)는 마감 · 정원이 비어 있어도 불가 — 완료 전환으로 ACTIVE 가 줄어도 다시 열리지 않는다")
    void canApply_endedStudy() {
        Instant now = Instant.parse("2026-09-01T00:00:00Z");

        assertThat(
                        phased(StudyStatus.OPEN, now.minusSeconds(86400 * 30), now.minusSeconds(1))
                                .canApply(0, null, null, now))
                .isFalse();
        assertThat(
                        phased(
                                        StudyStatus.OPEN,
                                        now.plusSeconds(86400),
                                        now.plusSeconds(86400 * 30))
                                .canApply(0, null, null, now))
                .isTrue();
    }

    @Test
    @DisplayName("주소: 빈 문자열·공백은 null 로 저장하고, 앞뒤 공백은 자른다")
    void changeLinks_blankBecomesNull() {
        var study = getStudy(StudyStatus.OPEN);

        study.changeDiscordChannelUrl("  https://discord.com/channels/1/2 ");
        study.changeDriveUrl("   ");

        assertThat(study.getDiscordChannelUrl()).isEqualTo("https://discord.com/channels/1/2");
        assertThat(study.getDriveUrl()).isNull();
    }

    @Test
    @DisplayName("종료 저장: 종료일이 지난 OPEN · ONGOING 만 ENDED 가 되고 true, 나머지는 그대로 false")
    void endIfDue() {
        Instant now = Instant.now();
        for (StudyStatus status : new StudyStatus[] {StudyStatus.OPEN, StudyStatus.ONGOING}) {
            var pastEnd = phased(status, days(-30), days(-1));
            assertThat(pastEnd.endIfDue(now)).as(status.name()).isTrue();
            assertThat(pastEnd.getStatus()).isEqualTo(StudyStatus.ENDED);
            assertThat(pastEnd.endIfDue(now)).as("이미 ENDED").isFalse();
        }
        var atEnd = phased(StudyStatus.OPEN, days(-30), now);
        assertThat(atEnd.endIfDue(now)).as("종료일 그 시각").isTrue();

        for (Study study :
                new Study[] {
                    phased(StudyStatus.OPEN, days(-1), days(30)),
                    phased(StudyStatus.OPEN, days(-1), null),
                    phased(StudyStatus.DRAFT, days(-30), days(-1)),
                    phased(StudyStatus.CLOSED, days(-30), days(-1))
                }) {
            StudyStatus before = study.getStatus();
            assertThat(study.endIfDue(now)).as(before.name()).isFalse();
            assertThat(study.getStatus()).isEqualTo(before);
        }
    }

    @Test
    @DisplayName("운영 종료: 종료(ENDED)로 저장된 최신 기수만 CLOSED 가 된다")
    void close_endedLatestCohort() {
        Study study = cohort(10L, StudyStatus.ENDED, days(-1));

        assertThat(study.closeBlockedReason(10L)).isNull();
        study.close(10L);

        assertThat(study.getStatus()).isEqualTo(StudyStatus.CLOSED);
    }

    @Test
    @DisplayName(
            "운영 종료: 이미 CLOSED → ALREADY_CLOSED, 최신 기수가 아님 → NOT_LATEST_COHORT(종료 전이어도 먼저),"
                    + " 종료로 저장되지 않음 → NOT_ENDED(종료일만 지난 OPEN 포함). 거절하면 상태 그대로")
    void close_blockedReasons() {
        record Case(Study study, Long latestId, StudyCloseBlockedReason reason, ErrorCode code) {}
        List<Case> cases =
                List.of(
                        new Case(
                                cohort(10L, StudyStatus.CLOSED, days(-1)),
                                10L,
                                StudyCloseBlockedReason.ALREADY_CLOSED,
                                ErrorCode.STUDY_ALREADY_CLOSED),
                        new Case(
                                cohort(10L, StudyStatus.CLOSED, days(-1)),
                                11L,
                                StudyCloseBlockedReason.ALREADY_CLOSED,
                                ErrorCode.STUDY_ALREADY_CLOSED),
                        new Case(
                                cohort(10L, StudyStatus.ENDED, days(-1)),
                                11L,
                                StudyCloseBlockedReason.NOT_LATEST_COHORT,
                                ErrorCode.STUDY_NOT_LATEST_COHORT),
                        new Case(
                                cohort(10L, StudyStatus.ONGOING, days(30)),
                                11L,
                                StudyCloseBlockedReason.NOT_LATEST_COHORT,
                                ErrorCode.STUDY_NOT_LATEST_COHORT),
                        new Case(
                                cohort(10L, StudyStatus.DRAFT, null),
                                10L,
                                StudyCloseBlockedReason.NOT_ENDED,
                                ErrorCode.STUDY_NOT_ENDED),
                        new Case(
                                cohort(10L, StudyStatus.OPEN, days(30)),
                                10L,
                                StudyCloseBlockedReason.NOT_ENDED,
                                ErrorCode.STUDY_NOT_ENDED),
                        new Case(
                                cohort(10L, StudyStatus.ONGOING, days(30)),
                                10L,
                                StudyCloseBlockedReason.NOT_ENDED,
                                ErrorCode.STUDY_NOT_ENDED),
                        new Case(
                                cohort(10L, StudyStatus.OPEN, days(-1)),
                                10L,
                                StudyCloseBlockedReason.NOT_ENDED,
                                ErrorCode.STUDY_NOT_ENDED));
        for (Case c : cases) {
            StudyStatus before = c.study().getStatus();
            String label = before + " latest=" + c.latestId();

            assertThat(c.study().closeBlockedReason(c.latestId())).as(label).isEqualTo(c.reason());
            assertThatThrownBy(() -> c.study().close(c.latestId()))
                    .as(label)
                    .isInstanceOf(BusinessException.class)
                    .extracting(e -> ((BusinessException) e).errorCode())
                    .isEqualTo(c.code());
            assertThat(c.study().getStatus()).as(label).isEqualTo(before);
        }
    }

    @Test
    @DisplayName("기간 변경: 진행 중 스터디는 종료일을 늦추고 · 당기고 · 비울 수 있다")
    void changePeriod_ongoingStudyChangesEndAt() {
        Instant now = Instant.now();
        Instant start = days(-10);
        var study = phased(StudyStatus.OPEN, start, days(10));

        study.changePeriod(start, days(40), null, false, now);
        assertThat(study.getEndAt()).isCloseTo(days(40), within1m());
        study.changePeriod(start, days(5), null, false, now);
        assertThat(study.getEndAt()).isCloseTo(days(5), within1m());
        study.changePeriod(start, null, null, false, now);
        assertThat(study.getEndAt()).isNull();
    }

    @Test
    @DisplayName("기간 변경: 끝난 스터디(ENDED · CLOSED · 종료일 경과)는 종료일을 바꾸면 STUDY_ENDED, 값은 그대로")
    void changePeriod_endedStudyRejectsEndAt() {
        Instant now = Instant.now();
        for (Study study :
                new Study[] {
                    phased(StudyStatus.ENDED, days(-30), days(-1)),
                    phased(StudyStatus.CLOSED, days(-30), days(-1)),
                    // 스케줄러가 ENDED 로 저장하기 전 1분 사이 — 저장된 상태는 OPEN 이다
                    phased(StudyStatus.OPEN, days(-30), now.minusSeconds(1)),
                    phased(StudyStatus.ENDED, days(-30), null)
                }) {
            Instant before = study.getEndAt();
            for (Instant next : new Instant[] {days(30), null}) {
                if (Objects.equals(before, next)) continue;
                assertThatThrownBy(
                                () ->
                                        study.changePeriod(
                                                study.getStartAt(), next, null, false, now))
                        .as(study.getStatus() + " → " + next)
                        .extracting(e -> ((BusinessException) e).errorCode())
                        .isEqualTo(ErrorCode.STUDY_ENDED);
                assertThat(study.getEndAt()).isEqualTo(before);
            }
            assertThat(study.canChangeEndAt(now)).as(study.getStatus().name()).isFalse();
        }
    }

    @Test
    @DisplayName("기간 변경: 끝난 스터디도 종료일을 그대로 두면 시작일은 바꿀 수 있다")
    void changePeriod_endedStudyKeepsEndAtAndChangesStart() {
        Instant end = days(-1);
        var study = phased(StudyStatus.ENDED, days(-30), end);

        study.changePeriod(days(-20), end, null, false, Instant.now());

        assertThat(study.getStartAt()).isCloseTo(days(-20), within1m());
        assertThat(study.getEndAt()).isEqualTo(end);
    }

    @Test
    @DisplayName("기간 변경: 지금 · 지금보다 이른 종료일은 INVALID_INPUT, 작성 중(DRAFT)도 같다")
    void changePeriod_rejectsPastEndAt() {
        Instant now = Instant.now();
        for (StudyStatus status : new StudyStatus[] {StudyStatus.DRAFT, StudyStatus.OPEN}) {
            for (Instant past : new Instant[] {now, days(-1)}) {
                var study = phased(status, null, null);
                assertThatThrownBy(() -> study.changePeriod(null, past, null, false, now))
                        .as(status + " " + past)
                        .isInstanceOf(BusinessException.class)
                        .hasMessageStartingWith("endAt:")
                        .extracting(e -> ((BusinessException) e).errorCode())
                        .isEqualTo(ErrorCode.INVALID_INPUT);
                assertThat(study.getEndAt()).isNull();
            }
        }
    }

    @Test
    @DisplayName("기간 변경: 종료일이 진행 시작일과 같거나 이르면 INVALID_INPUT — 바꾼 쪽 필드로 알린다")
    void changePeriod_rejectsEndAtNotAfterStart() {
        Instant now = Instant.now();
        var study = phased(StudyStatus.DRAFT, days(10), null);
        assertThatThrownBy(() -> study.changePeriod(days(10), days(5), null, false, now))
                .hasMessageStartingWith("endAt:")
                .extracting(e -> ((BusinessException) e).errorCode())
                .isEqualTo(ErrorCode.INVALID_INPUT);
        Instant same = days(10);
        assertThatThrownBy(() -> study.changePeriod(same, same, null, false, now))
                .hasMessageStartingWith("endAt:");

        var withEnd = phased(StudyStatus.DRAFT, days(10), days(20));
        assertThatThrownBy(
                        () -> withEnd.changePeriod(days(25), withEnd.getEndAt(), null, false, now))
                .hasMessageStartingWith("startAt:")
                .extracting(e -> ((BusinessException) e).errorCode())
                .isEqualTo(ErrorCode.INVALID_INPUT);
        assertThat(withEnd.getStartAt()).isCloseTo(days(10), within1m());
    }

    @Test
    @DisplayName("기간 변경: 마지막 진행일이 모집 마감일과 같은 날이면 INVALID_INPUT, 다음 날부터 받는다 — 바꾼 쪽 필드로 알린다")
    void changePeriod_endAtMustFollowRecruitDeadline() {
        Instant now = Instant.now();
        Instant deadlineDayEnd = days(20); // 마감일 다음 날 0시
        var study = phased(StudyStatus.DRAFT, null, null);
        // 종료일을 마감일과 같은 날로 넣으면 종료 순간이 마감일 다음 날 0시와 같다
        assertThatThrownBy(
                        () -> study.changePeriod(null, deadlineDayEnd, deadlineDayEnd, false, now))
                .hasMessage("endAt: 종료일은 모집 마감일보다 뒤여야 합니다.")
                .extracting(e -> ((BusinessException) e).errorCode())
                .isEqualTo(ErrorCode.INVALID_INPUT);
        study.changePeriod(null, days(21), deadlineDayEnd, false, now);
        assertThat(study.getEndAt()).isCloseTo(days(21), within1m());

        // 종료일은 그대로 두고 마감일을 종료일 뒤로 옮기면 마감일 필드로 알린다
        assertThatThrownBy(() -> study.changePeriod(null, study.getEndAt(), days(21), true, now))
                .hasMessageStartingWith("recruitDeadline:");
        // 시작일만 바꾸면 마감일과의 순서는 보지 않는다 — 옛 데이터 때문에 다른 저장이 막히지 않게
        study.changePeriod(days(5), study.getEndAt(), days(30), false, now);
        assertThat(study.getStartAt()).isCloseTo(days(5), within1m());
    }

    @Test
    @DisplayName("새 기수: 진행 기간 규칙을 어긴 필드를 모두 모은다")
    void newPeriodViolations_collectsAll() {
        Instant now = Instant.now();
        assertThat(Study.newPeriodViolations(days(10), days(-1), days(5), now))
                .containsExactly(
                        "endAt: 종료일은 지금보다 늦어야 합니다.",
                        "endAt: 종료일은 진행 시작일보다 늦어야 합니다.",
                        "endAt: 종료일은 모집 마감일보다 뒤여야 합니다.");
        assertThat(Study.newPeriodViolations(days(10), days(30), days(5), now)).isEmpty();
        assertThat(Study.newPeriodViolations(days(10), null, days(5), now)).isEmpty();
    }

    @Test
    @DisplayName("킥오프: 시작일이 끝나기 전까지만 허용하고, 오류는 바꾼 필드에 붙인다")
    void kickoffViolations_untilStartDayEnd() {
        Instant startDayEnd = days(5);
        assertThat(Study.kickoffViolations(startDayEnd.minusSeconds(1), startDayEnd, true))
                .isEmpty();
        assertThat(Study.kickoffViolations(startDayEnd, null, true)).isEmpty();
        assertThat(Study.kickoffViolations(null, startDayEnd, true)).isEmpty();
        assertThat(Study.kickoffViolations(startDayEnd, startDayEnd, true))
                .containsExactly("kickoffAt: 킥오프는 진행 시작일보다 늦을 수 없습니다.");
        assertThat(Study.kickoffViolations(startDayEnd, startDayEnd, false))
                .containsExactly("startAt: 진행 시작일은 킥오프보다 빠를 수 없습니다.");
    }

    @Test
    @DisplayName("기간 변경: 시작일과 종료일을 한 번에 함께 옮기면 새 값끼리 비교한다")
    void changePeriod_movesBothTogether() {
        var study = phased(StudyStatus.DRAFT, days(10), days(20));

        study.changePeriod(days(30), days(60), null, false, Instant.now());

        assertThat(study.getStartAt()).isCloseTo(days(30), within1m());
        assertThat(study.getEndAt()).isCloseTo(days(60), within1m());
    }

    @Test
    @DisplayName("종료일 변경 가능: 끝나지 않은 DRAFT · OPEN · ONGOING 은 true")
    void canChangeEndAt_notEnded() {
        Instant now = Instant.now();
        assertThat(phased(StudyStatus.DRAFT, days(-30), days(-1)).canChangeEndAt(now))
                .as("DRAFT 는 종료일이 지나도 끝나지 않는다")
                .isTrue();
        assertThat(phased(StudyStatus.OPEN, days(-1), days(10)).canChangeEndAt(now)).isTrue();
        assertThat(phased(StudyStatus.ONGOING, days(-1), null).canChangeEndAt(now)).isTrue();
    }

    private static TemporalUnitOffset within1m() {
        return within(1, ChronoUnit.MINUTES);
    }

    private static Instant days(long days) {
        return Instant.now().plus(days, ChronoUnit.DAYS);
    }

    @Test
    @DisplayName("공개: 종료일이 아직이거나 없으면 OPEN 이 된다")
    void publish_endAtAhead() {
        var ahead = phased(StudyStatus.DRAFT, days(3), days(30));
        ahead.publish(Instant.now());
        assertThat(ahead.getStatus()).isEqualTo(StudyStatus.OPEN);

        var none = phased(StudyStatus.DRAFT, null, null);
        none.publish(Instant.now());
        assertThat(none.getStatus()).isEqualTo(StudyStatus.OPEN);
    }

    @Test
    @DisplayName("공개: 종료일이 지난 DRAFT 는 CONFLICT, DRAFT 그대로 — 종료일을 늦추면 공개할 수 있다")
    void publish_endAtPassed() {
        Instant now = Instant.now();
        var study = phased(StudyStatus.DRAFT, days(-30), now);
        assertThatThrownBy(() -> study.publish(now))
                .extracting(e -> ((BusinessException) e).errorCode())
                .isEqualTo(ErrorCode.CONFLICT);
        assertThat(study.getStatus()).isEqualTo(StudyStatus.DRAFT);
        assertThat(study.canChangeEndAt(now)).isTrue();

        study.changePeriod(study.getStartAt(), days(7), null, false, now);
        study.publish(now);
        assertThat(study.getStatus()).isEqualTo(StudyStatus.OPEN);
    }

    @Test
    @DisplayName("비공개 전환: 시작 전 OPEN 은 DRAFT 가 된다")
    void unpublish_beforeStart() {
        var study = phased(StudyStatus.OPEN, days(3), days(30));
        study.unpublish(Instant.now());
        assertThat(study.getStatus()).isEqualTo(StudyStatus.DRAFT);
    }

    @Test
    @DisplayName("비공개 전환: 시작일이 지난 OPEN 은 STUDY_ALREADY_STARTED")
    void unpublish_afterStart() {
        var study = phased(StudyStatus.OPEN, days(-1), days(30));
        assertThatThrownBy(() -> study.unpublish(Instant.now()))
                .isInstanceOf(BusinessException.class)
                .extracting(e -> ((BusinessException) e).errorCode())
                .isEqualTo(ErrorCode.STUDY_ALREADY_STARTED);
        assertThat(study.getStatus()).isEqualTo(StudyStatus.OPEN);
    }

    @Test
    @DisplayName("비공개 전환: 종료일이 지난 OPEN 도 STUDY_ALREADY_STARTED")
    void unpublish_afterEnd() {
        var study = phased(StudyStatus.OPEN, days(-30), days(-1));
        assertThatThrownBy(() -> study.unpublish(Instant.now()))
                .extracting(e -> ((BusinessException) e).errorCode())
                .isEqualTo(ErrorCode.STUDY_ALREADY_STARTED);
    }

    @Test
    @DisplayName("비공개 전환: DRAFT 는 CONFLICT")
    void unpublish_draft() {
        var study = phased(StudyStatus.DRAFT, days(3), null);
        assertThatThrownBy(() -> study.unpublish(Instant.now()))
                .extracting(e -> ((BusinessException) e).errorCode())
                .isEqualTo(ErrorCode.CONFLICT);
    }

    @Test
    @DisplayName("회차 바꾸기: ENDED · CLOSED 와 종료일이 지난 OPEN(스케줄러가 돌기 전)은 STUDY_ENDED, 진행 중 · 작성 중은 통과")
    void assertMeetingsChangeable() {
        Instant now = Instant.now();
        for (Study ended :
                new Study[] {
                    phased(StudyStatus.ENDED, days(-30), days(-1)),
                    phased(StudyStatus.CLOSED, days(-30), null),
                    phased(StudyStatus.OPEN, days(-30), days(-1)),
                    phased(StudyStatus.OPEN, days(-30), now)
                }) {
            assertThatThrownBy(() -> ended.assertMeetingsChangeable(now))
                    .as(ended.getStatus() + " · " + ended.getEndAt())
                    .extracting(e -> ((BusinessException) e).errorCode())
                    .isEqualTo(ErrorCode.STUDY_ENDED);
        }
        phased(StudyStatus.OPEN, days(-1), days(30)).assertMeetingsChangeable(now);
        phased(StudyStatus.OPEN, days(-1), null).assertMeetingsChangeable(now);
        phased(StudyStatus.DRAFT, days(-30), days(-1)).assertMeetingsChangeable(now);
    }

    @Test
    @DisplayName("회차 종료일 검사: 종료일과 같거나 뒤면 MEETING_AFTER_STUDY_END(하나만 넘어도), 앞이면 통과, 종료일이 없으면 보지 않는다")
    void assertMeetingsBeforeEnd() {
        Instant end = Instant.parse("2026-12-31T15:00:00Z");
        ZoneId seoul = ZoneId.of("Asia/Seoul");
        var study = phased(StudyStatus.OPEN, days(-30), end);

        study.assertMeetingsBeforeEnd(List.of(end.minusSeconds(1)), seoul);
        // 저장은 초로 자른다 — 종료 0.5초 전은 종료 1초 전으로 저장된다
        study.assertMeetingsBeforeEnd(List.of(end.minusMillis(500)), seoul);
        study.assertMeetingsBeforeEnd(List.of(), seoul);
        for (List<Instant> late :
                List.of(
                        List.of(end),
                        List.of(end.plus(7, ChronoUnit.DAYS)),
                        List.of(end.minus(7, ChronoUnit.DAYS), end.plus(1, ChronoUnit.DAYS)))) {
            assertThatThrownBy(() -> study.assertMeetingsBeforeEnd(late, seoul))
                    .as(late.toString())
                    .isInstanceOf(BusinessException.class)
                    .hasMessage("스터디 종료(1/1(금) 00:00 KST) 전으로만 회차를 잡을 수 있습니다.")
                    .extracting(e -> ((BusinessException) e).errorCode())
                    .isEqualTo(ErrorCode.MEETING_AFTER_STUDY_END);
        }

        phased(StudyStatus.OPEN, days(-30), null)
                .assertMeetingsBeforeEnd(List.of(end.plus(365, ChronoUnit.DAYS)), seoul);
    }

    private Study phased(StudyStatus status, Instant startAt, Instant endAt) {
        return Study.builder().programId(1L).status(status).startAt(startAt).endAt(endAt).build();
    }

    private Study cohort(Long id, StudyStatus status, Instant endAt) {
        return Study.builder()
                .id(id)
                .programId(1L)
                .status(status)
                .startAt(days(-30))
                .endAt(endAt)
                .build();
    }

    private Study getStudy(StudyStatus status) {
        return getStudy(status, 30);
    }

    private Study getStudy(StudyStatus status, Integer capacity) {
        return Study.builder().programId(1L).status(status).build();
    }
}
