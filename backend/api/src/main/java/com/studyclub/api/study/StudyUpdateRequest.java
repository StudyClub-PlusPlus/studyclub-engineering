package com.studyclub.api.study;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.studyclub.domain.study.StudyCategory;
import jakarta.validation.constraints.Size;
import java.time.Instant;

/**
 * PATCH /api/studies/{studyId} 요청 바디. 전송된 필드만 반영한다.
 *
 * <p>title·oneLineSummary·description·category·recruitDeadline·schedule 은 null 이면 바꾸지 않는다.
 *
 * <p>capacity·startAt·endAt·recruitmentTimeZones·discordChannelUrl·driveUrl 은 스펙상 {@code null} 이
 * "제한 없음·미정·끝나지 않음으로 되돌림"이다. 그래서 "키를 안 보냄"과 "null 을 보냄"을 구분해야 하고, record 로는 둘이 같아진다. Jackson 은 JSON
 * 에 키가 있을 때만 setter 를 부르므로 setter 가 {@code *Present} 표시를 남긴다.
 */
public class StudyUpdateRequest {

    @Size(max = 60) private String title;

    @Size(max = 255) private String oneLineSummary;

    private String description;
    private StudyCategory category;
    private StudyDateInput recruitDeadline;
    private String schedule;

    private Integer capacity;
    private boolean capacityPresent;
    private StudyDateInput startAt;
    private boolean startAtPresent;

    /** 종료일. 키가 있고 {@code null} 이면 끝나지 않음으로 되돌린다. 백오피스 수정에서만 받는다. */
    private StudyDateInput endAt;

    private boolean endAtPresent;
    private RecruitmentTimeZonesRequest recruitmentTimeZones;
    private boolean recruitmentTimeZonesPresent;

    @Size(max = 2048) private String discordChannelUrl;

    private boolean discordChannelUrlPresent;

    @Size(max = 2048) private String driveUrl;

    private boolean driveUrlPresent;

    /** 썸네일 — 올리기 API 가 준 번호. 키가 있고 {@code null} 이면 썸네일을 지운다. 백오피스 수정에서만 반영한다. */
    private Long thumbnailFileId;

    private boolean thumbnailFileIdPresent;

    /**
     * 킥오프 일시. UTC Instant. STUDY 종류 스터디에서만 반영한다. 키가 있고 {@code null} 이면 킥오프 반의 회차를 그대로 두지 않고 거절한다 —
     * 킥오프 일시는 한 번 정하면 null 로 되돌릴 수 없다. 백오피스 수정에서만 반영한다.
     */
    private Instant kickoffAt;

    private boolean kickoffAtPresent;

    @JsonCreator
    public StudyUpdateRequest() {}

    public StudyUpdateRequest(
            String title,
            String oneLineSummary,
            String description,
            StudyCategory category,
            Instant recruitDeadline,
            String schedule) {
        this.title = title;
        this.oneLineSummary = oneLineSummary;
        this.description = description;
        this.category = category;
        this.recruitDeadline = StudyDateInput.of(recruitDeadline);
        this.schedule = schedule;
    }

    public String title() {
        return title;
    }

    public String oneLineSummary() {
        return oneLineSummary;
    }

    public String description() {
        return description;
    }

    public StudyCategory category() {
        return category;
    }

    public StudyDateInput recruitDeadline() {
        return recruitDeadline;
    }

    public String schedule() {
        return schedule;
    }

    public Integer capacity() {
        return capacity;
    }

    public boolean capacityPresent() {
        return capacityPresent;
    }

    public StudyDateInput startAt() {
        return startAt;
    }

    public boolean startAtPresent() {
        return startAtPresent;
    }

    public StudyDateInput endAt() {
        return endAt;
    }

    public boolean endAtPresent() {
        return endAtPresent;
    }

    public RecruitmentTimeZonesRequest recruitmentTimeZones() {
        return recruitmentTimeZones;
    }

    public boolean recruitmentTimeZonesPresent() {
        return recruitmentTimeZonesPresent;
    }

    public String discordChannelUrl() {
        return discordChannelUrl;
    }

    public boolean discordChannelUrlPresent() {
        return discordChannelUrlPresent;
    }

    public String driveUrl() {
        return driveUrl;
    }

    public boolean driveUrlPresent() {
        return driveUrlPresent;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public void setOneLineSummary(String oneLineSummary) {
        this.oneLineSummary = oneLineSummary;
    }

    public void setDescription(String description) {
        this.description = description;
    }

    public void setCategory(StudyCategory category) {
        this.category = category;
    }

    public void setRecruitDeadline(StudyDateInput recruitDeadline) {
        this.recruitDeadline = recruitDeadline;
    }

    public void setSchedule(String schedule) {
        this.schedule = schedule;
    }

    public void setCapacity(Integer capacity) {
        this.capacity = capacity;
        this.capacityPresent = true;
    }

    public void setStartAt(StudyDateInput startAt) {
        this.startAt = startAt;
        this.startAtPresent = true;
    }

    public void setEndAt(StudyDateInput endAt) {
        this.endAt = endAt;
        this.endAtPresent = true;
    }

    public void setRecruitmentTimeZones(RecruitmentTimeZonesRequest recruitmentTimeZones) {
        this.recruitmentTimeZones = recruitmentTimeZones;
        this.recruitmentTimeZonesPresent = true;
    }

    public void setDiscordChannelUrl(String discordChannelUrl) {
        this.discordChannelUrl = discordChannelUrl;
        this.discordChannelUrlPresent = true;
    }

    public void setDriveUrl(String driveUrl) {
        this.driveUrl = driveUrl;
        this.driveUrlPresent = true;
    }

    public Long thumbnailFileId() {
        return thumbnailFileId;
    }

    public boolean thumbnailFileIdPresent() {
        return thumbnailFileIdPresent;
    }

    public void setThumbnailFileId(Long thumbnailFileId) {
        this.thumbnailFileId = thumbnailFileId;
        this.thumbnailFileIdPresent = true;
    }

    public Instant kickoffAt() {
        return kickoffAt;
    }

    public boolean kickoffAtPresent() {
        return kickoffAtPresent;
    }

    public void setKickoffAt(Instant kickoffAt) {
        this.kickoffAt = kickoffAt;
        this.kickoffAtPresent = true;
    }
}
