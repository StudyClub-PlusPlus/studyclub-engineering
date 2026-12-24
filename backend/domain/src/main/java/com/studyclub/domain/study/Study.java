package com.studyclub.domain.study;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.common.time.TimeZoneFormatService;
import com.studyclub.domain.support.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.DynamicUpdate;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(
        name = "STUDY",
        uniqueConstraints =
                @UniqueConstraint(
                        name = "uk_study_program_cohort_month",
                        columnNames = {"PROGRAM_ID", "COHORT_MONTH"}),
        indexes =
                @Index(name = "idx_study_program_study_status", columnList = "PROGRAM_ID, STATUS"))
@Getter
@Builder
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@AllArgsConstructor(access = AccessLevel.PRIVATE)
// 바뀐 칸만 UPDATE 한다 — 잠그지 않고 읽은 스터디 수정이 그사이 바뀐 담당 캡틴(OWNER_CAPTAIN_ID)을 옛 값으로 되돌리지 않게
@DynamicUpdate
public class Study extends BaseEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "PROGRAM_ID", nullable = false)
    private Long programId;

    @Column(nullable = false, length = 200)
    private String title;

    @Column(name = "ONE_LINE_SUMMARY", nullable = false, length = 255)
    private String oneLineSummary;

    @Column(columnDefinition = "text")
    private String description;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 50)
    private StudyCategory category;

    @Column(name = "THUMBNAIL_URL", length = 2048)
    private String thumbnailUrl;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private StudyStatus status;

    @Column(name = "APPLICATION_FORM", columnDefinition = "json")
    @JdbcTypeCode(SqlTypes.JSON)
    private String applicationForm;

    @Column(columnDefinition = "json")
    private String curriculum;

    @Column(name = "START_AT")
    private Instant startAt;

    @Column(name = "END_AT")
    private Instant endAt;

    @Column(name = "DISCORD_CHANNEL_URL", length = 2048)
    private String discordChannelUrl;

    @Column(name = "DRIVE_URL", length = 2048)
    private String driveUrl;

    @Column(length = 255)
    private String schedule;

    @Column(name = "PUBLISH_AT")
    private Instant publishAt;

    /** 등록한 사람 — 기록만. 권한 판정에 쓰지 않는다 (담당 캡틴은 {@link #ownerCaptainId}). */
    @Column(name = "CREATED_BY")
    private Long createdBy;

    /** 담당 캡틴 — 스터디당 한 명. NULL 이면 담당 캡틴의 일을 캡틴 누구나 한다 (POL-0001). */
    @Column(name = "OWNER_CAPTAIN_ID")
    private Long ownerCaptainId;

    @Column(name = "COHORT_MONTH")
    private LocalDate cohortMonth;

    private static final long CLOSING_SOON_DAYS = 3;
    private static final DateTimeFormatter END_LABEL =
            DateTimeFormatter.ofPattern("M/d(E) HH:mm z", Locale.KOREAN);

    /** 디스코드 카테고리 · 역할을 새로 만들 수 있는가 — 연결이 없고 채널 주소도 비어 있을 때만. */
    public boolean canLinkDiscord(boolean linked) {
        return !linked && (discordChannelUrl == null || discordChannelUrl.isBlank());
    }

    public void update(
            String title,
            String oneLineSummary,
            String description,
            StudyCategory category,
            String schedule) {
        if (title != null) this.title = title.trim();
        if (oneLineSummary != null) this.oneLineSummary = oneLineSummary.trim();
        if (description != null) this.description = description;
        if (category != null) this.category = category;
        if (schedule != null) this.schedule = schedule;
    }

    /**
     * 진행 시작일과 종료일을 함께 바꾼다. 시작일 {@code null} 은 미정, 종료일 {@code null} 은 끝나지 않음이다. 한쪽만 바꿀 때도 다른 쪽의 지금
     * 값을 넘긴다 — 시작일만 늦춰도 종료일과의 순서를 본다. 모집 마감일만 바꿀 때도 부른다 — 마감일과 종료일의 순서를 본다.
     *
     * <p>종료일은 {@link #canChangeEndAt} 일 때만 바뀐다. 나머지 규칙은 {@link #periodViolations} 이고, 어긴 필드를 모두 모아
     * 400 으로 답한다.
     *
     * @param recruitDeadlineDayEnd 최신 모집 회차의 마감일이 끝나는 순간(마감일 다음 날 0시). {@code null} 이면 마감일과의 순서를 보지
     *     않는다
     * @param recruitDeadlineChanged 이 요청이 마감일을 바꾸는가 — 순서 오류를 어느 필드에 붙일지 정한다
     */
    public void changePeriod(
            Instant startAt,
            Instant endAt,
            Instant recruitDeadlineDayEnd,
            boolean recruitDeadlineChanged,
            Instant now) {
        boolean startAtChanged = !Objects.equals(this.startAt, startAt);
        boolean endAtChanged = !Objects.equals(this.endAt, endAt);
        if (endAtChanged && !canChangeEndAt(now)) {
            throw new BusinessException(ErrorCode.STUDY_ENDED, "endAt: 끝난 스터디의 종료일은 바꿀 수 없습니다.");
        }
        List<String> violations =
                periodViolations(
                        startAt,
                        endAt,
                        recruitDeadlineDayEnd,
                        startAtChanged,
                        endAtChanged,
                        recruitDeadlineChanged,
                        now);
        if (!violations.isEmpty()) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, String.join(", ", violations));
        }
        this.startAt = startAt;
        this.endAt = endAt;
    }

    /** 새 기수의 진행 기간 규칙 위반 — 등록이 저장 전에 다른 입력 검사와 함께 모아 한 번에 답한다. 모든 값을 새로 넣는 것으로 본다. */
    public static List<String> newPeriodViolations(
            Instant startAt, Instant endAt, Instant recruitDeadlineDayEnd, Instant now) {
        return periodViolations(startAt, endAt, recruitDeadlineDayEnd, true, true, true, now);
    }

    /**
     * 킥오프는 진행 시작일 당일까지만 잡는다.
     *
     * @param startDayEnd 진행 시작일이 끝나는 순간(시작일 다음 날 0시)
     * @param kickoffChanged 이 요청이 킥오프를 바꾸는가 — 오류를 어느 필드에 붙일지 정한다
     */
    public static List<String> kickoffViolations(
            Instant kickoffAt, Instant startDayEnd, boolean kickoffChanged) {
        if (kickoffAt == null || startDayEnd == null || kickoffAt.isBefore(startDayEnd)) {
            return List.of();
        }
        return List.of(
                kickoffChanged
                        ? "kickoffAt: 킥오프는 진행 시작일보다 늦을 수 없습니다."
                        : "startAt: 진행 시작일은 킥오프보다 빠를 수 없습니다.");
    }

    /**
     * 새 모집 마감일이 이 기수의 종료일과 맞는지 — 추가 모집이 새 회차를 열 때 쓴다. 마지막 진행일이 마감일보다 뒤여야 한다는 {@link #changePeriod}
     * 의 규칙과 같다. 시작일과는 견주지 않는다 — 진행 중에도 모집할 수 있다.
     *
     * @param recruitDeadlineDayEnd 마감일이 끝나는 순간(마감일 다음 날 0시)
     */
    public static List<String> recruitDeadlineViolations(
            Instant endAt, Instant recruitDeadlineDayEnd) {
        return periodViolations(
                null, endAt, recruitDeadlineDayEnd, false, false, true, Instant.now());
    }

    /**
     * 진행 기간 규칙을 어긴 필드를 「필드: 사유」로 모은다. 바꾸지 않은 값끼리의 순서는 보지 않는다 — 다른 칸만 고친 저장이 옛 데이터 때문에 막히지 않게.
     *
     * <ul>
     *   <li>새 종료일은 지금보다 늦어야 한다 — 지난 날로 고치면 1분 안에 명부 전체가 완료로 바뀌고, 끝난 스터디라 되돌릴 수도 없다
     *   <li>종료일은 진행 시작일보다 늦어야 한다
     *   <li>마지막 진행일은 모집 마감일보다 뒤여야 한다 — 같은 날이면 거절한다. 모집 중에 끝나면 신청자까지 완료로 바뀐다 (2026-12-06 기획 결정)
     * </ul>
     */
    private static List<String> periodViolations(
            Instant startAt,
            Instant endAt,
            Instant recruitDeadlineDayEnd,
            boolean startAtChanged,
            boolean endAtChanged,
            boolean recruitDeadlineChanged,
            Instant now) {
        List<String> violations = new ArrayList<>();
        if (endAt == null) {
            return violations;
        }
        if (endAtChanged && !now.isBefore(endAt)) {
            violations.add("endAt: 종료일은 지금보다 늦어야 합니다.");
        }
        if ((startAtChanged || endAtChanged) && startAt != null && !startAt.isBefore(endAt)) {
            violations.add((endAtChanged ? "endAt" : "startAt") + ": 종료일은 진행 시작일보다 늦어야 합니다.");
        }
        if ((endAtChanged || recruitDeadlineChanged)
                && recruitDeadlineDayEnd != null
                && !recruitDeadlineDayEnd.isBefore(endAt)) {
            violations.add(
                    (endAtChanged ? "endAt" : "recruitDeadline") + ": 종료일은 모집 마감일보다 뒤여야 합니다.");
        }
        return violations;
    }

    /**
     * 종료일을 바꿀 수 있는가 — 끝나지 않은 스터디만. 끝난 스터디의 종료일을 늦춰 다시 진행 중으로 되돌리면 완료로 바뀐 명부를 되돌려야 한다 (POL-0002).
     */
    public boolean canChangeEndAt(Instant asOf) {
        return !isEnded(asOf);
    }

    public void changeDiscordChannelUrl(String discordChannelUrl) {
        this.discordChannelUrl = blankToNull(discordChannelUrl);
    }

    /** 썸네일 주소. 올리기 API 가 준 우리 저장소 주소만 들어온다 — 외부 주소 문자열을 받지 않는다. {@code null} 이면 없음. */
    public void changeThumbnailUrl(String thumbnailUrl) {
        this.thumbnailUrl = thumbnailUrl;
    }

    public void changeDriveUrl(String driveUrl) {
        this.driveUrl = blankToNull(driveUrl);
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    public boolean isClosingSoon(Instant recruitDeadlineAt) {
        return isClosingSoon(recruitDeadlineAt, Instant.now());
    }

    /**
     * 모집 임박 여부. {@code asOf} 는 집계 기준 시각이다 — 대시보드처럼 한 응답 안에서 같은 시계를 쓸 때 넘긴다.
     *
     * <p>조건: {@code OPEN} 이고 마감이 {@code asOf} 이후이며, {@code asOf} 로부터 3일(72시간) 미만이다. 정확히 72시간이면 임박이
     * 아니다.
     */
    public boolean isClosingSoon(Instant recruitDeadlineAt, Instant asOf) {
        return status == StudyStatus.OPEN
                && recruitDeadlineAt != null
                && recruitDeadlineAt.isAfter(asOf)
                && recruitDeadlineAt.isBefore(asOf.plus(CLOSING_SOON_DAYS, ChronoUnit.DAYS));
    }

    /**
     * 모집 상태를 계산한다. {@code STATUS = OPEN} 일 때만 의미가 있어 그 밖에서는 {@code null} 을 돌려준다 — 모집 상태가 "없는" 것이지
     * 마감된 것이 아니다.
     *
     * <p>{@code recruitDeadlineAt == null} 은 상시 모집이라 시각으로는 마감되지 않고, {@code recruitmentCapacity ==
     * null} 은 무제한이라 정원으로도 마감되지 않는다.
     *
     * <p>정원을 차지하는 인원은 STUDY_PARTICIPANT 애그리거트 소관이라 밖에서 받는다. 현재 ACTIVE 명부({@code
     * StudyParticipantRepository.countCapacityHoldersByStudyIds}) 를 넘긴다 (결정 D4-A).
     *
     * <p>{@code recruitDeadlineAt} · {@code recruitmentCapacity} 는 STUDY_RECRUITMENT 에서 가져온 값이다.
     */
    public RecruitStatus recruitStatus(
            long crewCount, Instant recruitDeadlineAt, Integer recruitmentCapacity) {
        return recruitStatus(crewCount, recruitDeadlineAt, recruitmentCapacity, Instant.now());
    }

    /**
     * {@link #recruitStatus(long, Instant, Integer)} 와 같되 마감 판정에 {@code asOf} 를 쓴다 — 대시보드 집계 기준 시각.
     */
    public RecruitStatus recruitStatus(
            long crewCount, Instant recruitDeadlineAt, Integer recruitmentCapacity, Instant asOf) {
        if (status != StudyStatus.OPEN) {
            return null;
        }
        // 끝난 스터디는 모집이 닫혀 있다. 완료 전환이 ACTIVE 를 COMPLETED 로 바꾸면 정원을 차지하는 인원이 줄어 다시 열린 것처럼 보이기 때문이다
        if (isEnded(asOf)) {
            return RecruitStatus.RECRUIT_CLOSED;
        }
        boolean deadlinePassed = recruitDeadlineAt != null && !asOf.isBefore(recruitDeadlineAt);
        boolean capacityReached = isCapacityReached(crewCount, recruitmentCapacity);
        return (deadlinePassed || capacityReached)
                ? RecruitStatus.RECRUIT_CLOSED
                : RecruitStatus.RECRUITING;
    }

    /** 공개하자마자 정원 때문에 모집 마감이 되는가 — 다음 달 기수는 이어받은 인원이 정원에 든다. 공개를 막지는 않는다. */
    public boolean closesOnPublish(long crewCount, Integer recruitmentCapacity) {
        return status == StudyStatus.DRAFT && isCapacityReached(crewCount, recruitmentCapacity);
    }

    private static boolean isCapacityReached(long crewCount, Integer recruitmentCapacity) {
        return recruitmentCapacity != null && crewCount >= recruitmentCapacity;
    }

    /**
     * 지금 신청할 수 있는가 — 종료 · 마감 UTC 순간 · 정원 · 공개 상태만 본다. 조회자 시간대는 보지 않아 서울 · LA · 토론토에서 같은 값이다 (PRD
     * §6).
     */
    public boolean canApply(
            long crewCount, Instant recruitDeadlineAt, Integer recruitmentCapacity, Instant asOf) {
        return recruitStatus(crewCount, recruitDeadlineAt, recruitmentCapacity, asOf)
                == RecruitStatus.RECRUITING;
    }

    /**
     * 목록 탭 단계를 계산한다. {@code DRAFT} 는 공개 목록에 나오지 않아 {@code null} 이다.
     *
     * <p>판정 순서: 종료(운영자 종료 또는 {@code END_AT} 경과) → 진행 중({@code START_AT} 경과) → 모집 중(모집 상태가 {@code
     * RECRUITING}) → 나머지는 시작 예정. 진행 중인 스터디의 모집 여부는 단계가 아니라 {@link #canApply} 가 말한다.
     */
    public StudyPhase phase(
            long crewCount, Instant recruitDeadlineAt, Integer recruitmentCapacity) {
        return phase(crewCount, recruitDeadlineAt, recruitmentCapacity, Instant.now());
    }

    /** {@link #phase(long, Instant, Integer)} 와 같되 {@code asOf} 시각으로 판정한다. */
    public StudyPhase phase(
            long crewCount, Instant recruitDeadlineAt, Integer recruitmentCapacity, Instant asOf) {
        if (status == StudyStatus.DRAFT) {
            return null;
        }
        if (isEnded(asOf)) {
            return StudyPhase.CLOSED;
        }
        if (startAt != null && !asOf.isBefore(startAt)) {
            return StudyPhase.ONGOING;
        }
        return recruitStatus(crewCount, recruitDeadlineAt, recruitmentCapacity, asOf)
                        == RecruitStatus.RECRUITING
                ? StudyPhase.RECRUITING
                : StudyPhase.UPCOMING;
    }

    /** 담당 캡틴인가 — {@code STUDY.OWNER_CAPTAIN_ID} 하나로 판정한다 (POL-0001). 비어 있으면 아무도 아니다. */
    public boolean isOwnedBy(Long accountId) {
        return ownerCaptainId != null && ownerCaptainId.equals(accountId);
    }

    /** 담당 캡틴을 바꾼다. 대상이 캡틴(ADMIN)인지는 호출하는 서비스가 계정을 잠그고 확인한다. */
    public void changeOwnerCaptain(Long accountId) {
        this.ownerCaptainId = accountId;
    }

    public boolean isPubliclyVisible() {
        return status != StudyStatus.DRAFT;
    }

    /**
     * 날짜까지 읽은 지금 상태. 저장된 {@code STATUS} 는 {@code ONGOING} 으로 넘어가지 않아(study-meeting 결정 5) 진행 중은
     * {@code START_AT} 경과로 판정한다. {@code ENDED} 는 종료일이 지나면 완료 전환 스케줄러가 1분 안에 저장하고({@link
     * #endIfDue}), 그 사이에도 끝난 것으로 읽도록 {@code END_AT} 경과를 같이 본다. 쿼리판은 {@link StudyLifecycleQuery} —
     * 한쪽만 고치면 어긋난다.
     */
    public StudyStatus statusAsOf(Instant asOf) {
        if (status == StudyStatus.DRAFT || status == StudyStatus.CLOSED) {
            return status;
        }
        if (status == StudyStatus.ENDED || (endAt != null && !asOf.isBefore(endAt))) {
            return StudyStatus.ENDED;
        }
        if (startAt != null && !asOf.isBefore(startAt)) {
            return StudyStatus.ONGOING;
        }
        return status;
    }

    public boolean isOngoing(Instant asOf) {
        return statusAsOf(asOf) == StudyStatus.ONGOING;
    }

    /**
     * 끝난 스터디 — 종료({@code ENDED}) · 운영 종료({@code CLOSED}) 이거나 {@code END_AT} 이 지났다. 명부 · 공지를 더 바꾸지
     * 않는다 (specs/study-participant/spec.md · specs/study-notice/spec.md). 명부를 완료로 넘기는 계기는 이것이 아니라
     * {@link #endIfDue} 다 — 운영 종료는 완료와 관계없다.
     */
    public boolean isEnded(Instant asOf) {
        StudyStatus current = statusAsOf(asOf);
        return current == StudyStatus.ENDED || current == StudyStatus.CLOSED;
    }

    /** 저장된 {@code COHORT_MONTH}. 비어 있으면 null. */
    public YearMonth storedCohortMonth() {
        return cohortMonth == null ? null : YearMonth.from(cohortMonth);
    }

    public YearMonth clubCohortMonth() {
        return cohortMonth != null
                ? YearMonth.from(cohortMonth)
                : StudyMeeting.clubMonthOf(startAt);
    }

    /** 다음 기수의 시작일 — 이 기수 마지막 진행일의 다음 날(KST). 종료일이 없으면 null. */
    private LocalDate nextCohortStartDay() {
        return endAt == null
                ? null
                : LocalDate.ofInstant(endAt.minusMillis(1), MeetingSchedule.DEFAULT_ZONE)
                        .plusDays(1);
    }

    /** 다음 기수의 달 — 시작일의 달. 종료일을 당겨 이번 기수와 같은 달에 시작하면 그다음 달이다. */
    public YearMonth nextCohortMonth() {
        LocalDate day = nextCohortStartDay();
        if (day == null) {
            return null;
        }
        YearMonth startMonth = YearMonth.from(day);
        YearMonth current = clubCohortMonth();
        return current == null || startMonth.isAfter(current) ? startMonth : current.plusMonths(1);
    }

    public void syncCohortMonthToStart() {
        YearMonth month = StudyMeeting.clubMonthOf(startAt);
        this.cohortMonth = month == null ? null : month.atDay(1);
    }

    public boolean canCreateNextCohort(StudyKind kind, boolean nextCohortExists, Instant asOf) {
        return kind == StudyKind.CLUB && !nextCohortExists && isOngoing(asOf);
    }

    public Study nextClubCohort(StudyKind kind, String programTitle, Long accountId) {
        if (kind != StudyKind.CLUB) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "studyId: 클럽 기수가 아닙니다.");
        }
        LocalDate startDay = nextCohortStartDay();
        if (startDay == null) {
            throw new BusinessException(
                    ErrorCode.INVALID_INPUT, "endAt: 종료일이 없어 다음 기수 기간을 정할 수 없습니다. 종료일을 먼저 입력하세요.");
        }
        YearMonth month = nextCohortMonth();
        ClubPeriod period = ClubPeriod.startingOn(startDay, month);
        return Study.builder()
                .programId(programId)
                .title(programTitle)
                .oneLineSummary(oneLineSummary)
                .description(description)
                .category(category)
                .status(StudyStatus.DRAFT)
                .discordChannelUrl(discordChannelUrl)
                .driveUrl(driveUrl)
                .createdBy(accountId)
                .ownerCaptainId(accountId)
                .cohortMonth(month.atDay(1))
                .startAt(period.startAt())
                .endAt(period.endAt())
                .build();
    }

    /** 다음 기수의 모집 마감 — 다음 기수 시작 전날 23:59:59(KST). 종료일이 없으면 null. */
    public Instant nextCohortRecruitDeadline() {
        LocalDate day = nextCohortStartDay();
        return day == null
                ? null
                : TimeZoneFormatService.endOfDay(
                        day.minusDays(1), MeetingSchedule.DEFAULT_ZONE.getId());
    }

    /** 신청할 때 「일정 참여 확인」을 받는가. 클럽은 모임 시각이 없어 묻지 않는다 (POL-0012). */
    public boolean requiresScheduleAgreement(boolean club) {
        return !club && schedule != null && !schedule.isBlank();
    }

    public boolean canCopy(StudyKind kind, Instant asOf) {
        return kind == StudyKind.STUDY && isEnded(asOf);
    }

    public boolean isEnded() {
        return isEnded(Instant.now());
    }

    /**
     * 끝난 스터디는 아직 오지 않은 회차도 만들거나 고치거나 지우지 않는다 (specs/study-meeting/spec.md 「끝난 스터디 · 종료일」). 출석 · 회고는
     * 이 검사를 거치지 않는다 — 완료한 네비게이터도 끝난 뒤 출석을 고친다.
     */
    public void assertMeetingsChangeable(Instant now) {
        if (isEnded(now)) {
            throw new BusinessException(ErrorCode.STUDY_ENDED, "끝난 스터디의 회차는 바꿀 수 없습니다.");
        }
    }

    /**
     * 회차는 종료일 전으로만 잡는다 — 종료일과 같은 시각도 막는다. 하나라도 걸리면 전부 거절한다: 일부만 만들면 무엇이 만들어졌는지 화면이 다시 맞춰야 한다.
     *
     * @param zone 메시지에 적는 종료 시각의 시간대 — 분반 시간대
     */
    public void assertMeetingsBeforeEnd(Collection<Instant> scheduledAts, ZoneId zone) {
        if (endAt == null) {
            return;
        }
        // 회차는 초로 잘라 저장된다 — 저장될 값으로 견준다
        boolean late =
                scheduledAts.stream()
                        .map(MeetingSchedule::storable)
                        .anyMatch(at -> !at.isBefore(endAt));
        if (late) {
            throw new BusinessException(
                    ErrorCode.MEETING_AFTER_STUDY_END,
                    "스터디 종료(" + endAt.atZone(zone).format(END_LABEL) + ") 전으로만 회차를 잡을 수 있습니다.");
        }
    }

    /**
     * 종료일({@code END_AT})이 지난 공개 스터디({@code OPEN} · {@code ONGOING})를 종료({@code ENDED})로 저장한다. 부르는
     * 서비스가 같은 트랜잭션에서 명부를 완료로 바꾼다 (specs/study-participant/spec.md 「완료」). 작성 중({@code DRAFT}) · 운영
     * 종료({@code CLOSED}) · 이미 {@code ENDED} 인 스터디와 종료일이 없거나 남은 스터디는 그대로 둔다.
     *
     * @return 이번에 {@code ENDED} 로 바뀌었으면 true
     */
    public boolean endIfDue(Instant asOf) {
        boolean open = status == StudyStatus.OPEN || status == StudyStatus.ONGOING;
        if (!open || endAt == null || asOf.isBefore(endAt)) {
            return false;
        }
        this.status = StudyStatus.ENDED;
        return true;
    }

    public void replaceApplicationForm(String applicationForm) {
        this.applicationForm = applicationForm;
    }

    /**
     * DRAFT → OPEN. 선행 조건(폼·상태) 검사는 서비스에서 한다. 종료일이 지난 스터디는 공개하는 순간 끝나 1분 안에 명부가 완료로 바뀌므로 막는다 — 작성
     * 중은 종료일이 지나도 끝나지 않으니({@link #statusAsOf}), 종료일을 먼저 늦추고 공개한다.
     */
    public void publish(Instant now) {
        if (endAt != null && !now.isBefore(endAt)) {
            throw new BusinessException(
                    ErrorCode.CONFLICT, "종료일이 지나 공개할 수 없습니다. 정보 탭에서 종료일을 먼저 늦추세요.");
        }
        this.status = StudyStatus.OPEN;
    }

    /** OPEN → DRAFT. 시작일이 지난 스터디는 크루·출석이 이미 돌고 있어 내리지 않는다. */
    public void unpublish(Instant now) {
        StudyStatus current = statusAsOf(now);
        if (current == StudyStatus.ONGOING || current == StudyStatus.ENDED) {
            throw new BusinessException(ErrorCode.STUDY_ALREADY_STARTED);
        }
        if (status != StudyStatus.OPEN) {
            throw new BusinessException(ErrorCode.CONFLICT, "공개 중인 스터디만 공개 취소할 수 있습니다.");
        }
        this.status = StudyStatus.DRAFT;
    }

    /**
     * 운영 종료(CLOSED)로 바꿀 수 없는 이유. 바꿀 수 있으면 {@code null}. 종료({@code ENDED})로 저장된 기수만 된다 — 종료일만 지나고 아직
     * 저장되지 않은 기수는 명부가 완료로 바뀌기 전이다. 최신 기수가 아니면 종료돼도 풀리지 않아 종료 여부보다 먼저 본다.
     *
     * @param latestStudyIdInProgram 그 프로그램에서 {@code ID} 가 가장 큰 기수 — 상태와 관계없이 센다
     */
    public StudyCloseBlockedReason closeBlockedReason(Long latestStudyIdInProgram) {
        if (status == StudyStatus.CLOSED) {
            return StudyCloseBlockedReason.ALREADY_CLOSED;
        }
        if (!Objects.equals(id, latestStudyIdInProgram)) {
            return StudyCloseBlockedReason.NOT_LATEST_COHORT;
        }
        if (status != StudyStatus.ENDED) {
            return StudyCloseBlockedReason.NOT_ENDED;
        }
        return null;
    }

    /** ENDED → CLOSED. 되돌리는 길은 없다. 명부는 바꾸지 않는다 — 완료는 종료될 때 이미 정해졌다. */
    public void close(Long latestStudyIdInProgram) {
        StudyCloseBlockedReason blocked = closeBlockedReason(latestStudyIdInProgram);
        if (blocked != null) {
            throw new BusinessException(blocked.errorCode());
        }
        this.status = StudyStatus.CLOSED;
    }
}
