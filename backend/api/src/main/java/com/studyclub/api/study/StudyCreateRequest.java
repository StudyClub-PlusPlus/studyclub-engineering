package com.studyclub.api.study;

import com.studyclub.domain.study.StudyCategory;
import com.studyclub.domain.study.StudyKind;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;

/**
 * 스터디 등록 요청.
 *
 * <p>프로그램은 따로 등록하지 않는다 — 기수 없는 프로그램은 의미가 없다(docs/erd/STUDY_PROGRAM.md). 그래서 이 요청 하나가 두 경우를 다 맡는다:
 *
 * <ul>
 *   <li><b>새 프로그램</b> — {@code studyProgramId} 를 비우고 {@code studyKind} 로 종류를 정한다. 프로그램과 첫 기수가 한 번에
 *       만들어진다
 *   <li><b>기존 클럽의 새 기수</b> — {@code studyProgramId} 로 붙인다. 그 프로그램은 {@code CLUB} 이어야 한다 (스터디는 기수가
 *       1개다)
 * </ul>
 *
 * <p>둘을 함께 보내면 400 이다 — specs/study/spec.md AC-6 · AC-7.
 *
 * <p>썸네일은 주소가 아니라 {@code POST /api/uploads/images} 가 준 번호({@code thumbnailFileId})로 받는다
 * (docs/flows/image-upload.md). 비우면 썸네일 없음.
 *
 * <p>{@code recruitDeadline} 은 필수다 — 상시 모집은 없다 (POL-0002).
 *
 * <p>{@code recruitmentTimeZones} 를 비우면 모집 시간대 미정({@code unset})이다. {@code recruitDeadline} ·
 * {@code startAt} · {@code endAt} 은 순간 또는 날짜({@link StudyDateInput}) — 날짜면 요청의 {@code
 * displayTimeZone} 으로 해석한다 (specs/timezone/spec.md §7). {@code endAt} 을 비우면 끝나지 않는다.
 *
 * <p>{@code kickoffAt} — STUDY 종류 스터디의 킥오프 일시. UTC Instant. CLUB 에는 없다. 등록 시 STUDY 종류면 필수 (스펙
 * §킥오프). 복제 등록도 STUDY 라서 필수이고, 원본의 킥오프는 가져오지 않는다.
 *
 * <p>{@code sourceStudyId} · {@code keepSourceThumbnail} · {@code expectedSourceThumbnailUrl} — 종료된
 * 스터디 복제 등록 (specs/study/spec.md ST-042).
 */
public record StudyCreateRequest(
        Long studyProgramId,
        StudyKind studyKind,
        @NotBlank @Size(max = 60) String title,
        @NotBlank @Size(max = 255) String oneLineSummary,
        String description,
        @NotNull StudyCategory category,
        Long thumbnailFileId,
        StudyDateInput recruitDeadline,
        String schedule,
        RecruitmentTimeZonesRequest recruitmentTimeZones,
        Integer capacity,
        StudyDateInput startAt,
        StudyDateInput endAt,
        @Size(max = 2048) String discordChannelUrl,
        @Size(max = 2048) String driveUrl,
        Instant kickoffAt,
        Long sourceStudyId,
        Boolean keepSourceThumbnail,
        String expectedSourceThumbnailUrl) {
    /** 복제가 아닌 등록 — 복제 칸 셋을 비운다. */
    public StudyCreateRequest(
            Long studyProgramId,
            StudyKind studyKind,
            @NotBlank @Size(max = 60) String title,
            @NotBlank @Size(max = 255) String oneLineSummary,
            String description,
            @NotNull StudyCategory category,
            Long thumbnailFileId,
            StudyDateInput recruitDeadline,
            String schedule,
            RecruitmentTimeZonesRequest recruitmentTimeZones,
            Integer capacity,
            StudyDateInput startAt,
            StudyDateInput endAt,
            @Size(max = 2048) String discordChannelUrl,
            @Size(max = 2048) String driveUrl,
            Instant kickoffAt) {
        this(
                studyProgramId,
                studyKind,
                title,
                oneLineSummary,
                description,
                category,
                thumbnailFileId,
                recruitDeadline,
                schedule,
                recruitmentTimeZones,
                capacity,
                startAt,
                endAt,
                discordChannelUrl,
                driveUrl,
                kickoffAt,
                null,
                null,
                null);
    }
}
