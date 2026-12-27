package com.studyclub.api.study;

import com.studyclub.common.time.FormattedInstant;
import com.studyclub.common.time.TimeZoneFormatService;
import com.studyclub.domain.study.RecruitStatus;
import com.studyclub.domain.study.RecruitmentTimeZones;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyCloseBlockedReason;
import com.studyclub.domain.study.StudyPhase;
import com.studyclub.domain.study.StudyProgram;
import java.time.Instant;
import java.util.Objects;

public record StudyDetailResponse(
        Long id,
        Long programId,
        String programTitle,
        String title,
        String oneLineSummary,
        String description,
        String category,
        String studyKind,
        String thumbnailUrl,
        /** 담당 캡틴의 닉네임. 공개하는 캡틴 정보는 이것뿐이다 (POL-0007). 담당 캡틴이 없으면 null */
        String captainNickname,
        /** 공고를 본 사람 수 (캡틴 제외) */
        long viewCount,
        String status,
        RecruitStatus recruitStatus,
        /** 사이트 목록과 같은 단계 — 모집 중 · 시작 예정 · 진행 중 · 종료. 작성 중이면 null. 진행 중의 추가 모집은 canApply 가 말한다 */
        StudyPhase phase,
        boolean canApply,
        String curriculum,
        Integer capacity,
        /** 보이는 인원. 목록의 {@code currentApplicants} 와 같은 값이다 */
        long currentApplicants,
        String schedule,
        RecruitmentTimeZonesView recruitmentTimeZones,
        String recruitmentTimeZoneLabel,
        String displayTimeZone,
        Instant recruitDeadlineAt,
        FormattedInstant recruitDeadlineFormatted,
        Instant startAt,
        FormattedInstant startAtFormatted,
        /** 클럽 기수의 달 {@code YYYY-MM}. 일반 스터디 · 달이 빈 옛 기수는 null. */
        String cohortMonth,
        Instant endAt,
        String endDate,
        boolean canChangeEndAt,
        boolean canCopy,
        boolean canClose,
        StudyCloseBlockedReason closeBlockedReason,
        boolean canCreateNextCohort,
        String discordChannelUrl,
        String driveUrl,
        boolean discordLinked,
        /** {@link Study#closesOnPublish}. 사이트 상세는 늘 false. */
        boolean closesOnPublish,
        /** {@link Study#canLinkDiscord}. 사이트 상세는 늘 false. */
        boolean canLinkDiscord,
        /** 등록한 사람의 닉네임 — 백오피스 상세에만. 기록이 없으면 null. */
        String creatorNickname,
        /** 등록 시각 — 백오피스 상세에만. */
        FormattedInstant createdAtFormatted,
        /** 킥오프 일시 — STUDY 종류이고 킥오프 반·회차가 있을 때만 채운다. CLUB 이면 null. */
        Instant kickoffAt,
        /**
         * {@code kickoffAt} 을 {@code displayTimeZone} 으로 포맷한 값. {@code kickoffAt} 이 null 이면 null.
         */
        FormattedInstant kickoffAtFormatted) {

    /**
     * {@code recruitmentTimeZones} 는 최신 모집 회차의 값 그대로다. {@code *Formatted} 는 {@code displayTimeZone}
     * 으로 서버가 포맷한 시각이다 (specs/timezone/spec.md §3.3).
     *
     * <p>{@code studyKind} · {@code programTitle} 은 기수가 아니라 프로그램의 값이다 — docs/erd/STUDY_PROGRAM.md.
     * 콘솔 정보 탭이 「프로그램 제목 · 종류 · 변경할 수 없음」을 읽기 전용으로 보여 주는 데 쓴다.
     *
     * @param capacityHolderCount 정원을 차지하는 인원 — 모집 판정의 재료 (결정 D4-A)
     * @param crewCount 보이는 인원 {@code currentApplicants} — 끝난 스터디는 완료자를 센다
     * @param latestStudyIdInProgram 그 프로그램의 최신 기수 ID — 운영 종료 판정에 쓴다. {@code null} 이면 판정하지 않고 {@code
     *     canClose=false} · {@code closeBlockedReason=null} 로 둔다(사이트 상세 — 공개하지 않은 다음 기수가 있다는 것을
     *     {@code NOT_LATEST_COHORT} 로 알리지 않는다)
     */
    public static StudyDetailResponse from(
            Study study,
            StudyProgram program,
            long capacityHolderCount,
            long crewCount,
            Instant recruitDeadlineAt,
            Integer recruitmentCapacity,
            RecruitmentTimeZones recruitmentTimeZones,
            boolean discordLinked,
            boolean forBackOffice,
            String creatorNickname,
            Long latestStudyIdInProgram,
            Boolean nextCohortExists,
            String displayTimeZone,
            Instant now,
            Instant kickoffAt,
            String captainNickname,
            long viewCount) {
        StudyCloseBlockedReason closeBlocked =
                latestStudyIdInProgram == null
                        ? null
                        : study.closeBlockedReason(latestStudyIdInProgram);
        boolean canClose = latestStudyIdInProgram != null && closeBlocked == null;
        boolean canCreateNextCohort =
                nextCohortExists != null
                        && study.canCreateNextCohort(program.getStudyKind(), nextCohortExists, now);
        return new StudyDetailResponse(
                study.getId(),
                study.getProgramId(),
                program.getTitle(),
                study.getTitle(),
                study.getOneLineSummary(),
                study.getDescription(),
                study.getCategory().name(),
                program.getStudyKind().name(),
                study.getThumbnailUrl(),
                captainNickname,
                viewCount,
                study.getStatus().name(),
                study.recruitStatus(
                        capacityHolderCount, recruitDeadlineAt, recruitmentCapacity, now),
                study.phase(capacityHolderCount, recruitDeadlineAt, recruitmentCapacity, now),
                study.canApply(capacityHolderCount, recruitDeadlineAt, recruitmentCapacity, now),
                study.getCurriculum(),
                recruitmentCapacity,
                crewCount,
                study.getSchedule(),
                RecruitmentTimeZonesView.from(recruitmentTimeZones),
                recruitmentTimeZones.siteLabel(),
                displayTimeZone,
                recruitDeadlineAt,
                TimeZoneFormatService.formatDeadline(recruitDeadlineAt, displayTimeZone, now),
                study.getStartAt(),
                TimeZoneFormatService.format(study.getStartAt(), displayTimeZone),
                Objects.toString(study.storedCohortMonth(), null),
                study.getEndAt(),
                // 종료일 칸과 같은 마지막 진행일 — 헤더가 종료 순간(다음 날 0시)을 보이면 하루 늦게 저장된 줄 안다
                study.getEndAt() == null
                        ? null
                        : StudyDateInput.lastDayOf(study.getEndAt(), displayTimeZone).toString(),
                study.canChangeEndAt(now),
                study.canCopy(program.getStudyKind(), now),
                canClose,
                closeBlocked,
                canCreateNextCohort,
                study.getDiscordChannelUrl(),
                study.getDriveUrl(),
                discordLinked,
                forBackOffice && study.closesOnPublish(capacityHolderCount, recruitmentCapacity),
                forBackOffice && study.canLinkDiscord(discordLinked),
                creatorNickname,
                forBackOffice
                        ? TimeZoneFormatService.format(study.getCreatedAt(), displayTimeZone)
                        : null,
                kickoffAt,
                TimeZoneFormatService.format(kickoffAt, displayTimeZone));
    }

    /** 디스코드 채널·자료실 링크를 비운 사본 — 볼 권한이 없는 사람에게 준다. */
    public StudyDetailResponse withoutPrivateLinks() {
        return new StudyDetailResponse(
                id,
                programId,
                programTitle,
                title,
                oneLineSummary,
                description,
                category,
                studyKind,
                thumbnailUrl,
                captainNickname,
                viewCount,
                status,
                recruitStatus,
                phase,
                canApply,
                curriculum,
                capacity,
                currentApplicants,
                schedule,
                recruitmentTimeZones,
                recruitmentTimeZoneLabel,
                displayTimeZone,
                recruitDeadlineAt,
                recruitDeadlineFormatted,
                startAt,
                startAtFormatted,
                cohortMonth,
                endAt,
                endDate,
                canChangeEndAt,
                canCopy,
                canClose,
                closeBlockedReason,
                canCreateNextCohort,
                null,
                null,
                discordLinked,
                false,
                false,
                null,
                null,
                kickoffAt,
                kickoffAtFormatted);
    }
}
