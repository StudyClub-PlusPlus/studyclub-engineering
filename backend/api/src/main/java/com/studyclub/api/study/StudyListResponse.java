package com.studyclub.api.study;

import com.studyclub.common.time.FormattedInstant;
import com.studyclub.common.time.TimeZoneFormatService;
import com.studyclub.domain.study.RecruitStatus;
import com.studyclub.domain.study.RecruitmentTimeZones;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyCategory;
import com.studyclub.domain.study.StudyKind;
import com.studyclub.domain.study.StudyPhase;
import com.studyclub.domain.study.StudyStatus;
import java.time.Instant;
import java.util.List;

/**
 * @param displayTimeZone 항목의 {@code *Formatted} 를 만든 시간대 — 프로필 → 기기({@code timeZone} Query) → 서울
 */
public record StudyListResponse(
        List<StudySummary> items, long total, int offset, int limit, String displayTimeZone) {

    public record StudySummary(
            Long studyId,
            Long programId,
            String title,
            String oneLineSummary,
            StudyCategory category,
            StudyKind studyKind,
            String thumbnailUrl,
            String schedule,
            RecruitmentTimeZonesView recruitmentTimeZones,
            String recruitmentTimeZoneLabel,
            StudyStatus status,
            StudyPhase phase,
            RecruitStatus recruitStatus,
            boolean canApply,
            Integer capacity,
            long currentApplicants,
            Instant recruitDeadlineAt,
            FormattedInstant recruitDeadlineFormatted,
            Instant startAt,
            FormattedInstant startAtFormatted,
            Instant endAt,
            boolean closingSoon,
            Instant kickoffAt,
            FormattedInstant kickoffAtFormatted) {
        /**
         * {@code studyKind} 는 프로그램의 값이라 밖에서 받는다 — docs/erd/STUDY_PROGRAM.md.
         *
         * @param capacityHolderCount 정원을 차지하는 인원 — 모집 판정의 재료 (결정 D4-A)
         * @param crewCount 보이는 인원 {@code currentApplicants} — 끝난 스터디는 완료자를 센다
         */
        public static StudySummary from(
                Study study,
                StudyKind studyKind,
                long capacityHolderCount,
                long crewCount,
                Instant recruitDeadlineAt,
                Integer recruitmentCapacity,
                RecruitmentTimeZones recruitmentTimeZones,
                String displayTimeZone,
                Instant now,
                Instant kickoffAt) {
            return new StudySummary(
                    study.getId(),
                    study.getProgramId(),
                    study.getTitle(),
                    study.getOneLineSummary(),
                    study.getCategory(),
                    studyKind,
                    study.getThumbnailUrl(),
                    study.getSchedule(),
                    RecruitmentTimeZonesView.from(recruitmentTimeZones),
                    recruitmentTimeZones.siteLabel(),
                    study.getStatus(),
                    study.phase(capacityHolderCount, recruitDeadlineAt, recruitmentCapacity, now),
                    study.recruitStatus(
                            capacityHolderCount, recruitDeadlineAt, recruitmentCapacity, now),
                    study.canApply(
                            capacityHolderCount, recruitDeadlineAt, recruitmentCapacity, now),
                    recruitmentCapacity,
                    crewCount,
                    recruitDeadlineAt,
                    TimeZoneFormatService.formatDeadline(recruitDeadlineAt, displayTimeZone, now),
                    study.getStartAt(),
                    TimeZoneFormatService.format(study.getStartAt(), displayTimeZone),
                    study.getEndAt(),
                    study.isClosingSoon(recruitDeadlineAt, now),
                    kickoffAt,
                    TimeZoneFormatService.format(kickoffAt, displayTimeZone));
        }
    }
}
