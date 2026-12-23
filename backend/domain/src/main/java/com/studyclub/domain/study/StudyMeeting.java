package com.studyclub.domain.study;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.support.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;

@Entity
@Table(
        name = "STUDY_MEETING",
        indexes = {
            @Index(
                    name = "idx_study_meeting_group_scheduled",
                    columnList = "STUDY_GROUP_ID, SCHEDULED_AT"),
            // 웹 알림 보정 작업(N14 누락 탐지)이 회차를 시각 범위로 읽는다 (specs/web-notification)
            @Index(name = "idx_study_meeting_scheduled", columnList = "SCHEDULED_AT")
        })
public class StudyMeeting extends BaseEntity {

    static final int TITLE_MAX_LENGTH = 50;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "STUDY_GROUP_ID", nullable = false)
    private Long studyGroupId;

    @Column(name = "SCHEDULED_AT", nullable = false)
    private Instant scheduledAt;

    @Column(name = "START_AT")
    private Instant startAt;

    @Column(name = "END_AT")
    private Instant endAt;

    @Column(name = "TITLE", length = TITLE_MAX_LENGTH)
    private String title;

    // 발표자 칸은 명부 행(STUDY_PARTICIPANT.ID)을 가리킨다. 애그리거트가 달라 외래키 없이 ID 로만 잡는다
    @Column(name = "PRESENTER1_PARTICIPANT_ID")
    private Long presenter1ParticipantId;

    @Column(name = "PRESENTER2_PARTICIPANT_ID")
    private Long presenter2ParticipantId;

    /** 한 요청으로 함께 만든 반복 회차 묶음. 지금은 저장만 하고 쓰는 기능이 없다 (결정 2). */
    @Column(name = "SERIES_ID", length = 36)
    private String seriesId;

    protected StudyMeeting() {}

    public StudyMeeting(Long studyGroupId, Instant scheduledAt, Instant startAt, Instant endAt) {
        this.studyGroupId = studyGroupId;
        this.scheduledAt = scheduledAt;
        this.startAt = startAt;
        this.endAt = endAt;
    }

    /** 네비게이터가 화면에서 회차를 잡는다. 실제 시작·종료는 디스코드가 기록하므로 비워 둔다 (specs/study-meeting/spec.md). */
    public static StudyMeeting schedule(Long studyGroupId, Instant scheduledAt, String title) {
        return schedule(studyGroupId, scheduledAt, title, null);
    }

    /** 반복으로 함께 만든 회차는 같은 {@code seriesId} 를 받는다. 한 번만 만든 회차는 null. */
    public static StudyMeeting schedule(
            Long studyGroupId, Instant scheduledAt, String title, String seriesId) {
        StudyMeeting meeting =
                new StudyMeeting(studyGroupId, MeetingSchedule.storable(scheduledAt), null, null);
        meeting.title = normalizeTitle(title);
        meeting.seriesId = seriesId;
        return meeting;
    }

    /**
     * 클럽 기수의 날마다 회차 — KST 로 본 기수 시작일부터 마지막 진행일까지, 하루 하나. 예정 시각은 그 날 0시(KST). 종료가 없거나 시작보다 앞서면 시작한
     * 달의 말일까지다. 시작이 없으면 빈 목록. 출석 행은 만들지 않는다 — 입력하지 않은 날은 「기록 없음」이다 (POL-0012).
     *
     * <p>예정 시각 오름차순으로 돌려준다 — 저장도 이 순서로 한다(회차 추가와 같은 이유, 디스코드 출석 잠금과 교착하지 않게).
     */
    public static List<StudyMeeting> clubDaily(
            Long studyGroupId, Instant cohortStartAt, Instant cohortEndAt) {
        if (cohortStartAt == null) {
            return List.of();
        }
        LocalDate first = LocalDate.ofInstant(cohortStartAt, MeetingSchedule.DEFAULT_ZONE);
        LocalDate last =
                cohortEndAt == null || !cohortEndAt.isAfter(cohortStartAt)
                        ? YearMonth.from(first).atEndOfMonth()
                        : LocalDate.ofInstant(
                                cohortEndAt.minusMillis(1), MeetingSchedule.DEFAULT_ZONE);
        List<StudyMeeting> meetings = new ArrayList<>();
        for (LocalDate day = first; !day.isAfter(last); day = day.plusDays(1)) {
            meetings.add(
                    schedule(
                            studyGroupId,
                            day.atStartOfDay(MeetingSchedule.DEFAULT_ZONE).toInstant(),
                            null));
        }
        return meetings;
    }

    /** 클럽 기수의 달 — 기수 시작을 KST 로 본 달. 시작이 없으면 null. 날마다 회차는 이 달의 1일~말일이다. */
    public static YearMonth clubMonthOf(Instant cohortStartAt) {
        return cohortStartAt == null
                ? null
                : YearMonth.from(cohortStartAt.atZone(MeetingSchedule.DEFAULT_ZONE));
    }

    /**
     * 클럽 기수의 시작 전 날 회차인지 — 기수 시작을 KST 로 본 날보다 앞선 날. 시작이 12/15 면 12/1~14. 출석률에서 빼고, 출석 저장은 400, 출석
     * 판은 그 칸의 입력을 막는다. 시작이 없으면 false. 클럽 기수에만 쓴다 — 스터디 회차에는 이 개념이 없다.
     */
    public boolean isBeforeCohortStart(Instant cohortStartAt) {
        if (cohortStartAt == null) {
            return false;
        }
        Instant startDay =
                LocalDate.ofInstant(cohortStartAt, MeetingSchedule.DEFAULT_ZONE)
                        .atStartOfDay(MeetingSchedule.DEFAULT_ZONE)
                        .toInstant();
        return scheduledAt.isBefore(startDay);
    }

    /** 킥오프 일자를 옮긴다. 지난 시각도 받는다 — 이미 운영 중인 스터디의 킥오프를 나중에 적는다. */
    public void rescheduleKickoff(Instant scheduledAt) {
        this.scheduledAt = MeetingSchedule.storable(scheduledAt);
    }

    /** 시작한 회차는 출석이 있어 지우거나 고치지 않는다. 킥오프 여부는 반 종류(GROUP_TYPE)로 판정하므로 서비스 레이어에서 확인한다. */
    public void assertDeletable(Instant now) {
        assertNotStarted(now);
    }

    /** 네비게이터·캡틴이 발표자 두 칸을 한번에 정한다. 테스트·픽스처 셋업용. 서비스 레이어에서는 {@link #updatePresenter} 를 쓴다. */
    public void assignPresenters(Long presenter1, Long presenter2) {
        if (presenter1 != null && presenter1.equals(presenter2)) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "발표자1과 다른 사람을 골라 주세요.");
        }
        this.presenter1ParticipantId = presenter1;
        this.presenter2ParticipantId = presenter2;
    }

    /** 네비게이터·캡틴이 발표자 한 칸만 바꾼다. 다른 칸은 그대로 둔다. 같은 사람이 두 칸에 들어갈 수 없다. */
    public void updatePresenter(int slot, Long participantId) {
        if (slot != 1 && slot != 2) {
            throw new IllegalArgumentException("발표자 칸은 1 또는 2 입니다: " + slot);
        }
        Long other = presenterAt(otherSlot(slot));
        if (participantId != null && participantId.equals(other)) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "발표자1과 다른 사람을 골라 주세요.");
        }
        setPresenterAt(slot, participantId);
    }

    /** 크루가 빈 발표자 칸에 자기를 넣는다. 선착순 — 찬 칸에는 넣지 않고, 한 회차에 한 칸만. */
    public void signUpPresenter(int slot, Long participantId, Instant now) {
        assertPresenterSlotOpen(slot, now);
        if (presenterAt(slot) != null) {
            throw new BusinessException(
                    ErrorCode.PRESENTER_SLOT_TAKEN, "다른 크루가 먼저 발표자" + slot + " 로 신청했습니다.");
        }
        if (participantId.equals(presenterAt(otherSlot(slot)))) {
            throw new BusinessException(
                    ErrorCode.PRESENTER_ALREADY_ASSIGNED, "이 회차에는 이미 발표자로 들어가 있습니다.");
        }
        setPresenterAt(slot, participantId);
    }

    /** 크루가 자기가 들어간 발표자 칸에서 빠진다. 다른 사람 이름은 뺄 수 없다. */
    public void cancelPresenter(int slot, Long participantId, Instant now) {
        assertPresenterSlotOpen(slot, now);
        if (!participantId.equals(presenterAt(slot))) {
            throw new BusinessException(ErrorCode.PRESENTER_NOT_ME, "내가 신청한 칸이 아닙니다.");
        }
        setPresenterAt(slot, null);
    }

    /**
     * 참여자가 분반을 떠나면 그가 맡은 예정 회차의 발표자 칸을 비운다. 시작한 회차는 기록이라 둔다.
     *
     * @return 칸을 비웠으면 true
     */
    public boolean releasePresenter(Long participantId, Instant now) {
        if (isStarted(now)) {
            return false;
        }
        boolean changed = false;
        if (participantId.equals(presenter1ParticipantId)) {
            presenter1ParticipantId = null;
            changed = true;
        }
        if (participantId.equals(presenter2ParticipantId)) {
            presenter2ParticipantId = null;
            changed = true;
        }
        return changed;
    }

    /** {@link #releasePresenter} 를 여러 명에게 — 분반을 떠나는 사람이 여럿일 때 (참여 중단 · 회원 탈퇴 · 반 이동). */
    public void releasePresenters(Collection<Long> participantIds, Instant now) {
        for (Long participantId : participantIds) {
            releasePresenter(participantId, now);
        }
    }

    private void assertPresenterSlotOpen(int slot, Instant now) {
        if (slot != 1 && slot != 2) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "발표자 칸은 1 또는 2 입니다.");
        }
        assertNotStarted(now);
    }

    private Long presenterAt(int slot) {
        if (slot == 1) return presenter1ParticipantId;
        if (slot == 2) return presenter2ParticipantId;
        throw new IllegalArgumentException("발표자 칸은 1 또는 2 입니다: " + slot);
    }

    private void setPresenterAt(int slot, Long participantId) {
        if (slot == 1) {
            presenter1ParticipantId = participantId;
        } else {
            presenter2ParticipantId = participantId;
        }
    }

    private static int otherSlot(int slot) {
        return slot == 1 ? 2 : 1;
    }

    /** 시작한 회차인지 — 예정 시각이 지났거나, 디스코드 출석이 예정 시각 전에 이미 열었다. 시작한 회차에는 출석이 찍혀 있을 수 있어 고치거나 지우지 않는다. */
    public boolean isStarted(Instant now) {
        return startAt != null || !now.isBefore(scheduledAt);
    }

    public void assertNotStarted(Instant now) {
        if (isStarted(now)) {
            throw new BusinessException(
                    ErrorCode.MEETING_ALREADY_STARTED, "이미 시작한 회차는 고치거나 지울 수 없습니다.");
        }
    }

    /** 이 시각으로 고치면 저장된 시각이 바뀌는지 — 저장 정밀도(초)로 잘라 비교한다. 화면은 제목만 고쳐도 시각을 함께 보낸다. */
    public boolean movesTo(Instant scheduledAt) {
        return !MeetingSchedule.storable(scheduledAt).equals(this.scheduledAt);
    }

    /**
     * 시작 전 회차의 시각·제목을 고친다. ID 가 그대로라 그 회차의 출석(휴가 포함)이 따라온다. 같은 날 중복은 {@link MeetingSchedule} 이 본다.
     */
    public void reschedule(Instant scheduledAt, String title, Instant now) {
        assertNotStarted(now);
        MeetingSchedule.assertFuture(scheduledAt, now);
        this.scheduledAt = MeetingSchedule.storable(scheduledAt);
        this.title = normalizeTitle(title);
    }

    // 공백뿐인 제목은 없는 제목이다 — 화면은 둘 다 「—」 로 보인다
    static String normalizeTitle(String title) {
        if (title == null) {
            return null;
        }
        // 길이는 공백을 떼기 전 입력으로 잰다 — 스펙은 입력 50자 초과를 400 으로 정했다
        if (title.length() > TITLE_MAX_LENGTH) {
            throw new BusinessException(
                    ErrorCode.INVALID_INPUT, "회차 제목은 " + TITLE_MAX_LENGTH + "자까지입니다.");
        }
        return title.isBlank() ? null : title.strip();
    }

    /** 회차가 진행 중인지 — 시작했고 아직 끝나지 않았다. 상태를 저장하지 않으므로 시각으로 판정한다. */
    public boolean isInProgress() {
        return startAt != null && endAt == null;
    }

    /** 아직 시작하지 않았는지. */
    public boolean isNotStarted() {
        return startAt == null;
    }

    /**
     * 회차를 시작한다. 디스코드 출석 체크가 예정 회차를 자동으로 열 때 쓴다 (specs/discord-attendance/spec.md).
     *
     * @throws IllegalStateException 이미 시작했을 때 — 시작 시각을 덮어쓰면 진행 중 판정이 흔들린다
     */
    public void start(Instant at) {
        if (startAt != null) {
            throw new IllegalStateException("이미 시작한 회차입니다: " + id);
        }
        this.startAt = at;
    }

    /**
     * 회차를 닫는다. 디스코드 출석 체크가 오래된 진행 중 회차를 자동으로 닫을 때 쓴다 (specs/discord-attendance/spec.md).
     *
     * @throws IllegalStateException 아직 시작하지 않았거나 이미 닫혔을 때
     */
    public void end(Instant at) {
        if (startAt == null) {
            throw new IllegalStateException("시작하지 않은 회차는 닫을 수 없습니다: " + id);
        }
        if (endAt != null) {
            throw new IllegalStateException("이미 닫힌 회차입니다: " + id);
        }
        this.endAt = at;
    }

    public Long getId() {
        return id;
    }

    public Long getStudyGroupId() {
        return studyGroupId;
    }

    public Instant getScheduledAt() {
        return scheduledAt;
    }

    public Instant getStartAt() {
        return startAt;
    }

    public Instant getEndAt() {
        return endAt;
    }

    public String getTitle() {
        return title;
    }

    public Long getPresenter1ParticipantId() {
        return presenter1ParticipantId;
    }

    public Long getPresenter2ParticipantId() {
        return presenter2ParticipantId;
    }

    public String getSeriesId() {
        return seriesId;
    }
}
