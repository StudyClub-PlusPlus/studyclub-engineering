package com.studyclub.api.study;

import com.studyclub.api.application.StudyApplicationFormService;
import com.studyclub.api.upload.UploadService;
import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.common.event.EventMeta;
import com.studyclub.domain.account.Account;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.application.StudyApplicationRepository;
import com.studyclub.domain.attendance.StudyAttendanceRepository;
import com.studyclub.domain.bookmark.StudyBookmarkRepository;
import com.studyclub.domain.discord.StudyDiscordLinkRepository;
import com.studyclub.domain.notice.StudyNoticeRepository;
import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.StudyParticipantGroupMoveRepository;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.storage.StorageObject;
import com.studyclub.domain.storage.StoragePurpose;
import com.studyclub.domain.study.GroupType;
import com.studyclub.domain.study.MeetingSchedule;
import com.studyclub.domain.study.MeetingSnapshot;
import com.studyclub.domain.study.RecruitmentTimeZones;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyGroup;
import com.studyclub.domain.study.StudyGroupRepository;
import com.studyclub.domain.study.StudyKind;
import com.studyclub.domain.study.StudyMeeting;
import com.studyclub.domain.study.StudyMeetingChanged;
import com.studyclub.domain.study.StudyMeetingRepository;
import com.studyclub.domain.study.StudyMeetingsAdded;
import com.studyclub.domain.study.StudyMeetingsRescheduled;
import com.studyclub.domain.study.StudyProgram;
import com.studyclub.domain.study.StudyProgramRepository;
import com.studyclub.domain.study.StudyRecruitment;
import com.studyclub.domain.study.StudyRecruitmentRepository;
import com.studyclub.domain.study.StudyRepository;
import com.studyclub.domain.study.StudyStatus;
import com.studyclub.domain.view.StudyViewArchiveRepository;
import com.studyclub.domain.view.StudyViewRepository;
import java.time.Instant;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionOperations;

/**
 * 스터디 등록·조회·수정·삭제. 백오피스({@code /api/admin/studies})와 사용자 사이트({@code /api/studies})가 같이 쓴다.
 *
 * <p>두 관객이 다 하는 일(상세·수정)은 관객별 진입 메서드가 권한을 검사하고, 본문은 권한을 모르는 private 메서드로 공유한다. 공유 본문에 한쪽 관객의 규칙을
 * 넣으면 다른 쪽 경로로 새어 든다 — specs/study/spec.md 「관객별 엔드포인트」
 */
@Service
public class StudyService {

    private static final Pattern HTTP_URL =
            Pattern.compile("^https?://\\S+$", Pattern.CASE_INSENSITIVE);

    private final StudyRepository studyRepository;
    private final StudyApplicationRepository studyApplicationRepository;
    private final StudyRecruitmentRepository studyRecruitmentRepository;
    private final StudyProgramRepository studyProgramRepository;
    private final AccountRepository accountRepository;
    private final StudyGroupRepository studyGroupRepository;
    private final StudyMeetingRepository studyMeetingRepository;
    private final StudyAttendanceRepository studyAttendanceRepository;
    private final StudyParticipantRepository studyParticipantRepository;
    private final StudyParticipantGroupMoveRepository studyParticipantGroupMoveRepository;
    private final StudyBookmarkRepository studyBookmarkRepository;
    private final StudyViewRepository studyViewRepository;
    private final StudyViewArchiveRepository studyViewArchiveRepository;
    private final StudyCaptainGuard studyCaptainGuard;
    private final StudyDiscordLinkRepository studyDiscordLinkRepository;
    private final StudyNoticeRepository studyNoticeRepository;
    private final StudyApplicationFormService studyApplicationFormService;
    private final UploadService uploadService;
    private final ApplicationEventPublisher eventPublisher;
    private final TransactionOperations registrationTransaction;

    public StudyService(
            StudyRepository studyRepository,
            StudyApplicationRepository studyApplicationRepository,
            StudyRecruitmentRepository studyRecruitmentRepository,
            StudyProgramRepository studyProgramRepository,
            AccountRepository accountRepository,
            StudyGroupRepository studyGroupRepository,
            StudyMeetingRepository studyMeetingRepository,
            StudyAttendanceRepository studyAttendanceRepository,
            StudyParticipantRepository studyParticipantRepository,
            StudyParticipantGroupMoveRepository studyParticipantGroupMoveRepository,
            StudyBookmarkRepository studyBookmarkRepository,
            StudyViewRepository studyViewRepository,
            StudyViewArchiveRepository studyViewArchiveRepository,
            StudyCaptainGuard studyCaptainGuard,
            StudyDiscordLinkRepository studyDiscordLinkRepository,
            StudyNoticeRepository studyNoticeRepository,
            StudyApplicationFormService studyApplicationFormService,
            UploadService uploadService,
            ApplicationEventPublisher eventPublisher,
            TransactionOperations registrationTransaction) {
        this.studyRepository = studyRepository;
        this.studyApplicationRepository = studyApplicationRepository;
        this.studyRecruitmentRepository = studyRecruitmentRepository;
        this.studyProgramRepository = studyProgramRepository;
        this.accountRepository = accountRepository;
        this.studyGroupRepository = studyGroupRepository;
        this.studyMeetingRepository = studyMeetingRepository;
        this.studyAttendanceRepository = studyAttendanceRepository;
        this.studyParticipantRepository = studyParticipantRepository;
        this.studyParticipantGroupMoveRepository = studyParticipantGroupMoveRepository;
        this.studyBookmarkRepository = studyBookmarkRepository;
        this.studyViewRepository = studyViewRepository;
        this.studyViewArchiveRepository = studyViewArchiveRepository;
        this.studyCaptainGuard = studyCaptainGuard;
        this.studyDiscordLinkRepository = studyDiscordLinkRepository;
        this.studyNoticeRepository = studyNoticeRepository;
        this.studyApplicationFormService = studyApplicationFormService;
        this.uploadService = uploadService;
        this.eventPublisher = eventPublisher;
        this.registrationTransaction = registrationTransaction;
    }

    /**
     * @param displayTimeZone 날짜만 보낸 마감 · 시작일을 해석할 시간대 — 이 탭의 헤더 기준 (specs/timezone/spec.md §7)
     */
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public Long create(Long accountId, StudyCreateRequest request, String displayTimeZone) {
        studyCaptainGuard.assertCaptain(accountId, "스터디 등록 권한이 없습니다.");
        if (request.studyProgramId() != null) {
            throw new BusinessException(
                    ErrorCode.INVALID_INPUT,
                    "studyProgramId: 등록은 새 프로그램만 만듭니다. 클럽의 다음 기수는 「다음 달 기수 만들기」로 만드세요.");
        }
        Instant now = Instant.now();
        Study source = resolveCopySource(request, now);
        Instant recruitDeadline =
                request.recruitDeadline() == null
                        ? null
                        : request.recruitDeadline().toDeadline(displayTimeZone);
        String periodZone =
                request.studyKind() == StudyKind.CLUB
                        ? MeetingSchedule.DEFAULT_ZONE.getId()
                        : displayTimeZone;
        Instant startAt = request.startAt() == null ? null : request.startAt().toStart(periodZone);
        Instant endAt = request.endAt() == null ? null : request.endAt().toEnd(periodZone);
        RecruitmentTimeZones recruitmentTimeZones =
                request.recruitmentTimeZones() == null
                        ? RecruitmentTimeZones.UNSET
                        : request.recruitmentTimeZones().toDomain();
        Instant recruitDeadlineDayEnd = StudyDateInput.dayEndOf(recruitDeadline, displayTimeZone);
        // 저장 전에 어긴 필드를 모두 모아 한 번에 답한다 — 하나씩 답하면 고쳐 보낼 때마다 다음 오류가 나온다 (스펙 등록 400)
        List<String> violations = new ArrayList<>();
        if (recruitDeadline == null) {
            violations.add("recruitDeadline: 모집 마감일을 입력하세요.");
        }
        if (recruitDeadline != null && !now.isBefore(recruitDeadline)) {
            violations.add("recruitDeadline: 모집 마감일은 미래여야 합니다.");
        }
        if (request.capacity() != null && request.capacity() < 1) {
            violations.add("capacity: 1 이상의 정수여야 합니다.");
        }
        if (!isHttpUrlOrBlank(request.discordChannelUrl())) {
            violations.add("discordChannelUrl: http(s):// 로 시작하는 주소여야 합니다.");
        }
        if (!isHttpUrlOrBlank(request.driveUrl())) {
            violations.add("driveUrl: http(s):// 로 시작하는 주소여야 합니다.");
        }
        violations.addAll(Study.newPeriodViolations(startAt, endAt, recruitDeadlineDayEnd, now));
        // 클럽에는 킥오프가 없어 보내 와도 보지 않는다
        if (request.studyKind() != StudyKind.CLUB) {
            violations.addAll(
                    Study.kickoffViolations(
                            request.kickoffAt(),
                            StudyDateInput.dayEndOf(startAt, displayTimeZone),
                            true));
        }
        // 클럽은 시작일의 달로 날마다 회차를 만든다 — 없으면 출석 판이 빈다
        if (request.studyKind() == StudyKind.CLUB && startAt == null) {
            violations.add("startAt: 진행 시작일을 입력하세요.");
        }
        if (request.studyKind() == StudyKind.CLUB && endAt == null) {
            violations.add("endAt: 진행 종료일을 입력하세요.");
        }
        if (request.studyKind() == StudyKind.CLUB
                && (request.programTitle() == null || request.programTitle().isBlank())) {
            violations.add("programTitle: 프로그램 제목을 입력하세요.");
        }
        if (!violations.isEmpty()) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, String.join(", ", violations));
        }

        StorageObject preparedThumbnail = null;
        if (source != null && !Boolean.FALSE.equals(request.keepSourceThumbnail())) {
            String expected = request.expectedSourceThumbnailUrl();
            if (expected != null
                    && !expected.equals(java.util.Objects.toString(source.getThumbnailUrl(), ""))) {
                throw new BusinessException(ErrorCode.STUDY_COPY_THUMBNAIL_CHANGED);
            }
            try {
                preparedThumbnail =
                        uploadService.prepareStudyThumbnail(source.getThumbnailUrl(), accountId);
            } catch (BusinessException e) {
                verifyUnchangedThumbnail(source, findStudy(request.sourceStudyId()));
                throw new BusinessException(
                        ErrorCode.STUDY_COPY_THUMBNAIL_FAILED,
                        "원본 썸네일을 복사할 수 없습니다. 썸네일을 교체하거나 제거한 뒤 다시 시도해 주세요.");
            }
        }
        Long fileId =
                preparedThumbnail != null ? preparedThumbnail.getId() : request.thumbnailFileId();
        try {
            return registrationTransaction.execute(
                    transaction -> {
                        Instant registrationTime = Instant.now();
                        if (recruitDeadline != null && !recruitDeadline.isAfter(registrationTime)) {
                            throw new BusinessException(
                                    ErrorCode.INVALID_INPUT, "recruitDeadline: 모집 마감일은 미래여야 합니다.");
                        }
                        Study currentSource = resolveCopySource(request, registrationTime);
                        if (source != null
                                && !Boolean.FALSE.equals(request.keepSourceThumbnail())) {
                            verifyUnchangedThumbnail(source, currentSource);
                        }
                        return saveRegistration(
                                accountId,
                                request,
                                currentSource,
                                fileId,
                                recruitDeadline,
                                startAt,
                                endAt,
                                recruitDeadlineDayEnd,
                                recruitmentTimeZones,
                                registrationTime);
                    });
        } catch (RuntimeException e) {
            if (preparedThumbnail != null)
                uploadService.discardPendingStudyThumbnail(preparedThumbnail);
            throw e;
        }
    }

    private void verifyUnchangedThumbnail(Study previous, Study current) {
        if (!java.util.Objects.equals(previous.getThumbnailUrl(), current.getThumbnailUrl())) {
            throw new BusinessException(ErrorCode.STUDY_COPY_THUMBNAIL_CHANGED);
        }
    }

    private Long saveRegistration(
            Long accountId,
            StudyCreateRequest request,
            Study source,
            Long fileId,
            Instant recruitDeadline,
            Instant startAt,
            Instant endAt,
            Instant recruitDeadlineDayEnd,
            RecruitmentTimeZones recruitmentTimeZones,
            Instant now) {
        String trimmedTitle = request.title().trim();
        String programTitle =
                request.studyKind() == StudyKind.CLUB
                        ? request.programTitle().trim()
                        : trimmedTitle;
        StudyProgram program =
                studyProgramRepository.save(
                        StudyProgram.builder()
                                .title(programTitle)
                                .studyKind(
                                        request.studyKind() != null
                                                ? request.studyKind()
                                                : StudyKind.STUDY)
                                .build());

        Study study =
                studyRepository.save(
                        Study.builder()
                                .programId(program.getId())
                                .title(trimmedTitle)
                                .oneLineSummary(request.oneLineSummary())
                                .description(request.description())
                                .category(request.category())
                                .status(StudyStatus.DRAFT)
                                .thumbnailUrl(attachThumbnail(fileId, accountId, now))
                                .schedule(request.schedule())
                                .createdBy(accountId)
                                // 처음 담당 캡틴은 만든 캡틴 — 신청자 탭에서 바꾼다 (POL-0001)
                                .ownerCaptainId(accountId)
                                .build());

        study.changePeriod(startAt, endAt, recruitDeadlineDayEnd, true, now);
        if (source != null) studyApplicationFormService.copyQuestions(source, study);
        if (request.discordChannelUrl() != null && !request.discordChannelUrl().isBlank()) {
            study.changeDiscordChannelUrl(request.discordChannelUrl());
        }
        if (request.driveUrl() != null && !request.driveUrl().isBlank()) {
            study.changeDriveUrl(request.driveUrl());
        }

        StudyRecruitment recruitment =
                studyRecruitmentRepository.save(
                        StudyRecruitment.builder()
                                .studyId(study.getId())
                                .title(StudyRecruitment.FIRST_TITLE)
                                .description("")
                                // 모집 시작 시각은 비워 둔다 — 공개(= 모집 시작)할 때 채운다
                                .recruitDeadlineAt(recruitDeadline)
                                .build());
        if (request.capacity() != null) recruitment.updateCapacity(request.capacity());
        recruitment.changeTimeZones(recruitmentTimeZones);

        // 신청자가 들어갈 반 — 반을 나눌지는 신청자를 보고 캡틴이 정한다
        StudyGroup defaultGroup = studyGroupRepository.save(StudyGroup.defaultOf(study.getId()));

        // 클럽 기수는 시작하는 달의 날마다 회차 하나 — 출석 판의 칸이 곧 날짜다. 출석 행은 넣지 않는다 (specs/club-cohort/spec.md 「날마다
        // 회차」)
        if (program.getStudyKind() == StudyKind.CLUB) {
            syncClubCohortMonth(study);
            studyMeetingRepository.saveAll(
                    StudyMeeting.clubDaily(
                            defaultGroup.getId(), study.getStartAt(), study.getEndAt()));
        }

        // STUDY 종류는 킥오프 반을 늘 만들고, 회차는 일시를 받았을 때만 만든다 — 킥오프는 선택이고, 비워 둔 스터디도
        // 나중에 수정에서 넣을 수 있어야 한다. 클럽은 킥오프가 없다
        if (program.getStudyKind() == StudyKind.STUDY) {
            StudyGroup kickoffGroup =
                    studyGroupRepository.save(StudyGroup.createKickoff(study.getId()));
            if (request.kickoffAt() != null) {
                studyMeetingRepository.save(
                        StudyMeeting.schedule(
                                kickoffGroup.getId(),
                                request.kickoffAt(),
                                StudyGroup.KICKOFF_GROUP_NAME));
            }
        }

        return study.getId();
    }

    private Study resolveCopySource(StudyCreateRequest request, Instant now) {
        if (request.sourceStudyId() == null) {
            if (request.keepSourceThumbnail() != null) {
                throw new BusinessException(
                        ErrorCode.INVALID_INPUT, "keepSourceThumbnail: 복제 요청에만 사용할 수 있습니다.");
            }
            return null;
        }
        if (request.studyKind() == StudyKind.CLUB
                || (!Boolean.FALSE.equals(request.keepSourceThumbnail())
                        && request.thumbnailFileId() != null)) {
            throw new BusinessException(
                    ErrorCode.INVALID_INPUT, "sourceStudyId: 복제 요청의 프로그램 또는 썸네일 옵션이 올바르지 않습니다.");
        }
        Study source = findStudy(request.sourceStudyId());
        StudyKind kind =
                studyProgramRepository
                        .findById(source.getProgramId())
                        .map(StudyProgram::getStudyKind)
                        .orElse(null);
        if (!source.canCopy(kind, now)) {
            throw new BusinessException(
                    ErrorCode.INVALID_INPUT, "sourceStudyId: 종료된 일반 스터디만 복제할 수 있습니다.");
        }
        return source;
    }

    /**
     * 사용자 사이트 — 권한은 {@code @RequireCaptainOrNavigator} 가 검사한다. 종료일은 받지 않는다 — 종료일이 지나면 명부 전체가 완료로
     * 바뀌어 되돌릴 수 없어, 캡틴이 백오피스에서만 넣는다 (POL-0002).
     */
    @Transactional
    public void updateFromSite(
            Long accountId, Long studyId, StudyUpdateRequest request, String displayTimeZone) {
        // 인증 → 존재 순서. 없는 스터디에 네비게이터 판정을 먼저 돌리면 404 대신 403 이 나간다
        if (!accountRepository.existsById(accountId)) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED);
        }
        // 시작일 · 마감일을 바꾸면 행을 잠근다 — 동시에 들어온 종료일 변경과 서로 옛 값으로 비교해 순서가 어긋난 채 저장되지 않게
        Study study =
                request.startAtPresent() || request.recruitDeadline() != null
                        ? findStudyForUpdate(studyId)
                        : findStudy(studyId);
        if (request.endAtPresent()) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "endAt: 종료일은 백오피스에서만 바꿀 수 있습니다.");
        }
        Instant oldStartAt = study.getStartAt();
        applyUpdate(study, request, displayTimeZone);
        if (!Objects.equals(oldStartAt, study.getStartAt())) {
            assertKickoffNotAfterStart(study, kickoffAtOf(studyId), false, displayTimeZone);
        }
    }

    /** 백오피스 — 권한은 {@code @RequireAdmin} 가 검사한다. 썸네일은 백오피스에서만 바꾼다. */
    @Transactional
    public void updateFromBackOffice(
            Long accountId, Long studyId, StudyUpdateRequest request, String displayTimeZone) {
        // 완료 전환과 기간 변경이 같은 행을 잠근다. 킥오프도 두 요청이 같은 이전 시각을 읽거나 빈 반에 중복 등록하지 않도록 한다.
        Study study =
                request.startAtPresent()
                                || request.kickoffAtPresent()
                                || request.endAtPresent()
                                || request.recruitDeadline() != null
                        ? findStudyForUpdate(studyId)
                        : findStudy(studyId);
        Instant oldStartAt = study.getStartAt();
        applyUpdate(study, request, displayTimeZone);
        boolean startChanged = !Objects.equals(oldStartAt, study.getStartAt());
        if (request.kickoffAtPresent()) {
            updateKickoff(study, request.kickoffAt(), accountId, startChanged, displayTimeZone);
        } else if (startChanged) {
            assertKickoffNotAfterStart(study, kickoffAtOf(studyId), false, displayTimeZone);
        }
        if (request.thumbnailFileIdPresent()) {
            replaceThumbnail(
                    study, attachThumbnail(request.thumbnailFileId(), accountId, Instant.now()));
        }
    }

    private void assertKickoffNotAfterStart(
            Study study, Instant kickoffAt, boolean kickoffChanged, String displayTimeZone) {
        List<String> violations =
                Study.kickoffViolations(
                        kickoffAt,
                        StudyDateInput.dayEndOf(study.getStartAt(), displayTimeZone),
                        kickoffChanged);
        if (!violations.isEmpty()) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, String.join(", ", violations));
        }
    }

    private void updateKickoff(
            Study study,
            Instant scheduledAt,
            Long accountId,
            boolean startChanged,
            String displayTimeZone) {
        if (scheduledAt == null) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "kickoffAt: 킥오프 일시를 입력하세요.");
        }
        // 클럽과 킥오프 반이 없는 옛 스터디는 이 입력을 무시한다.
        Long studyId = study.getId();
        StudyGroup group =
                studyGroupRepository
                        .findByStudyIdAndGroupType(studyId, GroupType.KICKOFF)
                        .orElse(null);
        if (group == null) {
            return;
        }

        Long groupId = group.getId();
        // 검증용으로 먼저 읽어 두면 이후 잠금을 얻어도 JPA가 디스코드 출석 전의 START_AT을 재사용한다.
        List<StudyMeeting> meetings = studyMeetingRepository.findByStudyGroupIdForUpdate(groupId);
        Instant now = Instant.now();
        boolean published = study.isPubliclyVisible() && !study.isEnded(now);
        if (meetings.isEmpty()) {
            assertKickoffNotAfterStart(study, scheduledAt, true, displayTimeZone);
            StudyMeeting created =
                    studyMeetingRepository.save(
                            StudyMeeting.schedule(
                                    groupId, scheduledAt, StudyGroup.KICKOFF_GROUP_NAME));
            eventPublisher.publishEvent(StudyMeetingChanged.of(null, studyId, groupId));
            if (published && created.getScheduledAt().isAfter(now)) {
                eventPublisher.publishEvent(
                        new StudyMeetingsAdded(
                                EventMeta.now(accountId),
                                studyId,
                                groupId,
                                List.of(MeetingSnapshot.kickoff(created.getId()))));
            }
            return;
        }

        StudyMeeting current = meetings.get(0);
        boolean kickoffChanged = !scheduledAt.equals(current.getScheduledAt());
        if (kickoffChanged || startChanged) {
            assertKickoffNotAfterStart(study, scheduledAt, kickoffChanged, displayTimeZone);
        }
        boolean upcomingChange = !current.isStarted(now) && current.movesTo(scheduledAt);
        current.rescheduleKickoff(scheduledAt);
        eventPublisher.publishEvent(StudyMeetingChanged.of(null, studyId, groupId));
        if (published && upcomingChange && current.getScheduledAt().isAfter(now)) {
            eventPublisher.publishEvent(
                    new StudyMeetingsRescheduled(
                            EventMeta.now(accountId),
                            studyId,
                            groupId,
                            List.of(MeetingSnapshot.kickoff(current.getId()))));
        }
    }

    /** 올려 둔 번호를 썸네일로 연결하고 주소를 돌려준다. 번호가 없으면 null (썸네일 없음). */
    private String attachThumbnail(Long fileId, Long accountId, Instant now) {
        if (fileId == null) {
            return null;
        }
        return uploadService.publicUrl(
                uploadService.attach(fileId, accountId, StoragePurpose.STUDY_THUMBNAIL, now));
    }

    /**
     * 썸네일 주소를 바꾸고 옛 파일은 커밋 뒤 지운다. 주인 조건 대신 용도 조건으로 찜한다 — 썸네일은 운영자 여럿이 고치는 자원이라, A 가 올린 것을 B 가 바꿔도
     * 지워져야 한다. 스터디를 고칠 권한은 호출자가 이미 확인했다.
     */
    private void replaceThumbnail(Study study, String newUrl) {
        var old =
                uploadService.markDeletingByUrlForPurpose(
                        study.getThumbnailUrl(), StoragePurpose.STUDY_THUMBNAIL, Instant.now());
        study.changeThumbnailUrl(newUrl);
        uploadService.deleteAfterCommit(old.stream().toList());
    }

    /**
     * 클럽 기수의 시작일 수정이 날마다 회차의 달을 바꾸는지. 같은 달 안에서 날만 바꾸면 회차는 그대로다 — 시작 전 날 판정만 따라 바뀐다. 달이 바뀌는데 기수가 이미
     * 시작했으면 400 — 출석이 쌓인 회차를 옮길 수 없다. 기수 시작 전에는 출석 저장을 막으므로 다시 만들 때 지울 출석이 없다.
     */
    private boolean clubMonthChanges(Study study, Instant newStartAt, Instant now) {
        if (!studyRepository.isClub(study.getId())) {
            return false;
        }
        Instant oldStartAt = study.getStartAt();
        YearMonth newMonth = StudyMeeting.clubMonthOf(newStartAt);
        if (Objects.equals(StudyMeeting.clubMonthOf(oldStartAt), newMonth)) {
            return false;
        }
        // 기수 달이 시작일의 달보다 뒤인 기수는 시작일을 기수 달로 옮겨도 달이 그대로다
        if (newMonth != null && newMonth.equals(study.storedCohortMonth())) {
            return false;
        }
        if (oldStartAt != null && !now.isBefore(oldStartAt)) {
            throw new BusinessException(
                    ErrorCode.INVALID_INPUT, "startAt: 시작한 클럽 기수는 다른 달로 옮길 수 없습니다.");
        }
        return true;
    }

    /** 기간 안의 빠진 날은 더하고, 기간 밖의 날은 출석 기록이 없을 때만 지운다. */
    private void syncClubDailyMeetings(Study study) {
        studyGroupRepository.findByStudyId(study.getId()).stream()
                .filter(g -> !g.isKickoff())
                .min(Comparator.comparing(StudyGroup::getId))
                .ifPresent(
                        group -> {
                            List<StudyMeeting> old =
                                    studyMeetingRepository.findByStudyGroupIdForUpdate(
                                            group.getId());
                            List<StudyMeeting> wanted =
                                    StudyMeeting.clubDaily(
                                            group.getId(), study.getStartAt(), study.getEndAt());
                            Set<Instant> wantedDays =
                                    wanted.stream()
                                            .map(StudyMeeting::getScheduledAt)
                                            .collect(Collectors.toSet());
                            Set<Instant> oldDays =
                                    old.stream()
                                            .map(StudyMeeting::getScheduledAt)
                                            .collect(Collectors.toSet());
                            studyMeetingRepository.deleteAll(
                                    old.stream()
                                            .filter(m -> !wantedDays.contains(m.getScheduledAt()))
                                            .filter(
                                                    m ->
                                                            !studyAttendanceRepository
                                                                    .existsByStudyMeetingId(
                                                                            m.getId()))
                                            .toList());
                            studyMeetingRepository.saveAll(
                                    wanted.stream()
                                            .filter(m -> !oldDays.contains(m.getScheduledAt()))
                                            .toList());
                        });
    }

    // 값을 바꾸기 전에 조회한다 — 바꾼 뒤 조회하면 자동 flush 가 UNIQUE 에 먼저 걸린다
    private void syncClubCohortMonth(Study study) {
        YearMonth month = StudyMeeting.clubMonthOf(study.getStartAt());
        if (month != null
                && studyRepository.existsByProgramIdAndCohortMonthAndIdNot(
                        study.getProgramId(), month.atDay(1), study.getId())) {
            throw new BusinessException(
                    ErrorCode.CONFLICT, "startAt: 이 클럽에 " + month + " 기수가 이미 있습니다.");
        }
        study.syncCohortMonthToStart();
    }

    /** 기본 반의 회차를 지우고 지금 시작일의 달로 날마다 회차를 다시 만든다. */
    private void rebuildClubDailyMeetings(Study study) {
        studyGroupRepository.findByStudyId(study.getId()).stream()
                .filter(g -> !g.isKickoff())
                .min(Comparator.comparing(StudyGroup::getId))
                .ifPresent(
                        group -> {
                            // 디스코드 출석 · 회차 삭제와 같은 순서로 회차를 먼저 잠근다 — 출석 DELETE 가 먼저 잡으면 디스코드 출석과 교착한다
                            List<StudyMeeting> old =
                                    studyMeetingRepository.findByStudyGroupIdForUpdate(
                                            group.getId());
                            if (!old.isEmpty()) {
                                studyMeetingRepository.deleteAll(old);
                                // 기수 시작 전에는 화면 출석을 받지 않아 보통 비어 있다 — 남은 행(디스코드 출석 등)은 회차와 함께 지운다.
                                // 영속성 컨텍스트를 비우지 않는 DELETE 다 — 비우면 뒤이은 study 수정(링크 · 썸네일)이 저장되지 않는다
                                studyAttendanceRepository.deleteByStudyMeetingIdInKeepingContext(
                                        old.stream().map(StudyMeeting::getId).toList());
                            }
                            studyMeetingRepository.saveAll(
                                    StudyMeeting.clubDaily(
                                            group.getId(), study.getStartAt(), study.getEndAt()));
                        });
    }

    // 수정 본문 — 권한을 검사하지 않는다. 진입 메서드가 검사한 뒤에만 부른다
    // 마감을 보내지 않은 수정은 저장된 마감 UTC 를 그대로 둔다 — 표시 시간대가 바뀌어도 (PRD §6)
    private void applyUpdate(Study study, StudyUpdateRequest request, String displayTimeZone) {
        Instant oldStartAt = study.getStartAt();
        Instant oldEndAt = study.getEndAt();
        Instant recruitDeadline =
                request.recruitDeadline() == null
                        ? null
                        : request.recruitDeadline().toDeadline(displayTimeZone);
        String periodZone =
                studyRepository.isClub(study.getId())
                        ? MeetingSchedule.DEFAULT_ZONE.getId()
                        : displayTimeZone;
        Instant startAt = request.startAt() == null ? null : request.startAt().toStart(periodZone);
        Instant endAt = request.endAt() == null ? null : request.endAt().toEnd(periodZone);
        RecruitmentTimeZones recruitmentTimeZones =
                !request.recruitmentTimeZonesPresent()
                        ? null
                        : request.recruitmentTimeZones() == null
                                ? RecruitmentTimeZones.UNSET
                                : request.recruitmentTimeZones().toDomain();
        if (request.title() != null && request.title().isBlank()) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "title: 제목을 입력하세요.");
        }
        if (request.oneLineSummary() != null && request.oneLineSummary().isBlank()) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "oneLineSummary: 한 줄 소개를 입력하세요.");
        }
        if (recruitDeadline != null && !Instant.now().isBefore(recruitDeadline)) {
            throw new BusinessException(
                    ErrorCode.INVALID_INPUT, "recruitDeadline: 모집 마감일은 미래여야 합니다.");
        }
        if (request.capacityPresent() && request.capacity() != null && request.capacity() < 1) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "capacity: 1 이상의 정수여야 합니다.");
        }
        if (request.discordChannelUrlPresent() && !isHttpUrlOrBlank(request.discordChannelUrl())) {
            throw new BusinessException(
                    ErrorCode.INVALID_INPUT, "discordChannelUrl: http(s):// 로 시작하는 주소여야 합니다.");
        }
        if (request.driveUrlPresent() && !isHttpUrlOrBlank(request.driveUrl())) {
            throw new BusinessException(
                    ErrorCode.INVALID_INPUT, "driveUrl: http(s):// 로 시작하는 주소여야 합니다.");
        }

        // 클럽의 시작일은 지울 수 없다 — 지우면 날마다 회차가 함께 사라진다. 원래 비어 있던 기수의 다른 칸 수정은 막지 않는다
        if (request.startAtPresent()
                && startAt == null
                && study.getStartAt() != null
                && studyRepository.isClub(study.getId())) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "startAt: 클럽은 진행 시작일을 비울 수 없습니다.");
        }
        if (request.endAtPresent()
                && endAt == null
                && study.getEndAt() != null
                // 끝난 기수는 아래 changePeriod 가 409 STUDY_ENDED 로 답한다
                && study.canChangeEndAt(Instant.now())
                && studyRepository.isClub(study.getId())) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "endAt: 클럽은 진행 종료일을 비울 수 없습니다.");
        }

        study.update(
                request.title(),
                request.oneLineSummary(),
                request.description(),
                request.category(),
                request.schedule());
        // 클럽 기수의 달이 바뀌면 날마다 회차를 다시 만든다 — 기수 시작 전에만. 시작한 뒤면 400 (specs/club-cohort/spec.md 「날마다 회차」)
        boolean clubMonthChanged =
                request.startAtPresent() && clubMonthChanges(study, startAt, Instant.now());
        if (request.startAtPresent() || request.endAtPresent() || recruitDeadline != null) {
            // 마감일은 최신 모집 회차 기준 — 이 요청이 바꾸면 새 값, 아니면 저장된 값
            Instant deadline =
                    recruitDeadline != null
                            ? recruitDeadline
                            : studyRecruitmentRepository
                                    .findLatestRecruitDeadlineByStudyId(study.getId())
                                    .orElse(null);
            study.changePeriod(
                    request.startAtPresent() ? startAt : study.getStartAt(),
                    request.endAtPresent() ? endAt : study.getEndAt(),
                    StudyDateInput.dayEndOf(deadline, displayTimeZone),
                    recruitDeadline != null,
                    Instant.now());
        }
        if (clubMonthChanged) {
            syncClubCohortMonth(study);
            rebuildClubDailyMeetings(study);
        } else if (studyRepository.isClub(study.getId())
                && !(Objects.equals(oldStartAt, study.getStartAt())
                        && Objects.equals(oldEndAt, study.getEndAt()))) {
            syncClubDailyMeetings(study);
        }
        if (request.discordChannelUrlPresent()) {
            study.changeDiscordChannelUrl(request.discordChannelUrl());
        }
        if (request.driveUrlPresent()) study.changeDriveUrl(request.driveUrl());

        if (request.capacityPresent() || recruitDeadline != null || recruitmentTimeZones != null) {
            StudyRecruitment recruitment =
                    studyRecruitmentRepository
                            .findLatestIdByStudyId(study.getId())
                            .flatMap(studyRecruitmentRepository::findByIdWithZonesForUpdate)
                            .orElseThrow(
                                    () ->
                                            new BusinessException(
                                                    ErrorCode.NOT_FOUND, "모집 회차를 찾을 수 없습니다."));
            if (request.capacityPresent()) recruitment.updateCapacity(request.capacity());
            if (recruitDeadline != null) recruitment.updateDeadline(recruitDeadline);
            if (recruitmentTimeZones != null) recruitment.changeTimeZones(recruitmentTimeZones);
        }
    }

    @Transactional
    public void delete(Long studyId) {
        // 잠가서 조회한다 — 봇 응답을 기다리던 디스코드 연결 저장과 엇갈려 지운 스터디에 연결이 남지 않게
        Study study =
                studyRepository
                        .findByIdForUpdate(studyId)
                        .orElseThrow(
                                () ->
                                        new BusinessException(
                                                ErrorCode.NOT_FOUND, "스터디를 찾을 수 없습니다."));
        if (study.getThumbnailUrl() != null) {
            replaceThumbnail(study, null);
        }

        List<Long> groupIds =
                studyGroupRepository.findByStudyId(studyId).stream()
                        .map(StudyGroup::getId)
                        .toList();
        List<Long> recruitmentIds =
                studyRecruitmentRepository.findByStudyId(studyId).stream()
                        .map(StudyRecruitment::getId)
                        .toList();

        // 반 행을 ID 오름차순으로 먼저 잠근다 (탈퇴가 반을 잠그는 순서와 같다). 공지 발송은 반 행을 잠그고 저장하므로, 진행 중인 발송이 끝난 뒤에
        // 공지를 지워야 그 발송의 공지가 삭제에서 빠지지 않는다. 이후의 발송은 반이 없어 404 다
        groupIds.stream().sorted().forEach(studyGroupRepository::findByIdForUpdate);

        if (!groupIds.isEmpty()) {
            studyMeetingRepository.deleteByStudyGroupIdIn(groupIds);
        }
        studyAttendanceRepository.deleteByStudyId(studyId);
        // 보낸 공지 기록 — 받는 사람 행까지 함께 지운다. 메일 발송 이력(NOTIFICATION)은 발송 이력이라 남긴다
        studyNoticeRepository.deleteByStudyId(studyId);
        studyGroupRepository.deleteByStudyId(studyId);
        studyParticipantRepository.deleteByStudyId(studyId);
        studyParticipantGroupMoveRepository.deleteByStudyId(studyId);
        if (!recruitmentIds.isEmpty()) {
            studyApplicationRepository.deleteByRecruitmentIdIn(recruitmentIds);
        }
        studyRecruitmentRepository.deleteByStudyId(studyId);
        studyBookmarkRepository.deleteByStudyId(studyId);
        // 디스코드 연결은 프로그램에 걸려 있어 클럽의 다른 기수가 남아 있으면 그대로 둔다. 디스코드 카테고리·역할은 남는다 — 봇에 삭제 API 가 없다
        if (!studyRepository.existsByProgramIdAndIdNot(study.getProgramId(), studyId)) {
            studyDiscordLinkRepository.deleteByProgramId(study.getProgramId());
        }
        studyViewRepository.deleteByStudyId(studyId);
        studyViewArchiveRepository.deleteById(studyId);
        studyRepository.deleteById(studyId);
    }

    /**
     * 사용자 사이트 상세. 공개된 스터디는 누구나, 공개 전(DRAFT)은 캡틴과 그 스터디의 네비게이터만 본다 — 네비게이터는 백오피스에 못 들어와 사이트에서 맡은
     * 스터디를 읽고 고친다. 그 밖의 사람에게는 없는 것처럼 404. 디스코드 채널·자료실 링크는 {@link
     * StudyCaptainGuard#canSeePrivateLinks} 인 사람에게만 채운다.
     *
     * @param accountId 비로그인이면 {@code null}
     * @param displayTimeZone {@code *Formatted} 를 만들 시간대
     */
    @Transactional(readOnly = true)
    public StudyDetailResponse getDetail(Long studyId, Long accountId, String displayTimeZone) {
        Study study = findStudy(studyId);
        // 공개 판정은 STATUS != DRAFT (POL-0002). 상태를 먼저 봐서 공개 스터디에는 권한 조회를 하지 않는다
        if (study.getStatus() == StudyStatus.DRAFT
                && !studyCaptainGuard.isCaptainOrNavigator(accountId, studyId)) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "스터디를 찾을 수 없습니다.");
        }
        StudyDetailResponse detail = toDetail(study, displayTimeZone, false);
        return studyCaptainGuard.canSeePrivateLinks(accountId, studyId)
                ? detail
                : detail.withoutPrivateLinks();
    }

    /** 백오피스 상세 — 권한은 {@code @RequireAdmin}. DRAFT 도 보여 준다. */
    @Transactional(readOnly = true)
    public StudyDetailResponse getDetailForBackOffice(Long studyId, String displayTimeZone) {
        return toDetail(findStudy(studyId), displayTimeZone, true);
    }

    // 상세 본문 — 권한을 검사하지 않는다. 운영 종료 판정 · 디스코드 만들기 판정 · 생성자는 백오피스 상세에만 싣는다
    private StudyDetailResponse toDetail(
            Study study, String displayTimeZone, boolean withCloseJudgement) {
        StudyRecruitment latestRecruitment =
                studyRecruitmentRepository
                        .findFirstByStudyIdOrderByIdDesc(study.getId())
                        .orElse(null);
        Instant recruitDeadlineAt =
                latestRecruitment != null ? latestRecruitment.getRecruitDeadlineAt() : null;
        Integer recruitmentCapacity =
                latestRecruitment != null ? latestRecruitment.getRecruitmentCapacity() : null;
        Instant kickoffAt = kickoffAtOf(study.getId());
        StudyProgram program =
                studyProgramRepository
                        .findById(study.getProgramId())
                        .orElseThrow(
                                () ->
                                        new BusinessException(
                                                ErrorCode.NOT_FOUND, "스터디 프로그램을 찾을 수 없습니다."));
        return StudyDetailResponse.from(
                study,
                program,
                crewCount(study),
                recruitDeadlineAt,
                recruitmentCapacity,
                latestRecruitment != null
                        ? latestRecruitment.timeZones()
                        : RecruitmentTimeZones.UNSET,
                studyDiscordLinkRepository.existsByProgramId(study.getProgramId()),
                withCloseJudgement,
                withCloseJudgement ? creatorNicknameOf(study) : null,
                withCloseJudgement
                        ? studyRepository.findLatestIdByProgramId(study.getProgramId())
                        : null,
                withCloseJudgement ? nextClubCohortExists(study, program) : null,
                displayTimeZone,
                Instant.now(),
                kickoffAt,
                captainNicknameOf(study),
                studyViewRepository.countViewers(study.getId()));
    }

    private String captainNicknameOf(Study study) {
        return study.getOwnerCaptainId() == null
                ? null
                : accountRepository
                        .findById(study.getOwnerCaptainId())
                        .map(Account::getNickname)
                        .orElse(null);
    }

    private String creatorNicknameOf(Study study) {
        if (study.getCreatedBy() == null) return null;
        return accountRepository
                .findById(study.getCreatedBy())
                .map(Account::getNickname)
                .orElse(null);
    }

    private boolean nextClubCohortExists(Study study, StudyProgram program) {
        YearMonth next = study.nextCohortMonth();
        return program.getStudyKind() == StudyKind.CLUB
                && next != null
                && studyRepository.existsByProgramIdAndCohortMonth(
                        study.getProgramId(), next.atDay(1));
    }

    /** 킥오프 반의 첫 회차 예정 시각. 킥오프 반·회차가 없으면 null. */
    private Instant kickoffAtOf(Long studyId) {
        return studyGroupRepository
                .findByStudyIdAndGroupType(studyId, GroupType.KICKOFF)
                .map(
                        kickoffGroup ->
                                studyMeetingRepository
                                        .findByStudyGroupIdOrderByScheduledAt(kickoffGroup.getId())
                                        .stream()
                                        .findFirst()
                                        .map(StudyMeeting::getScheduledAt)
                                        .orElse(null))
                .orElse(null);
    }

    @Transactional
    public void publish(Long accountId, Long studyId) {
        studyCaptainGuard.assertCaptain(accountId, "스터디 공개 권한이 없습니다.");
        Study study = findStudy(studyId);
        if (study.getStatus() != StudyStatus.DRAFT) {
            throw new BusinessException(ErrorCode.CONFLICT, "DRAFT 상태인 스터디만 공개할 수 있습니다.");
        }
        validateApplicationFormHasQuestions(study.getApplicationForm());
        study.publish(Instant.now());
        studyRecruitmentRepository
                .findFirstByStudyIdOrderByIdDesc(studyId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "모집 회차를 찾을 수 없습니다."))
                .updateStartAt(Instant.now());
    }

    @Transactional
    public void unpublish(Long accountId, Long studyId) {
        studyCaptainGuard.assertCaptain(accountId, "스터디 공개 취소 권한이 없습니다.");
        Study study = findStudy(studyId);
        study.unpublish(Instant.now());
        // 모집 시작 전으로 되돌린다
        studyRecruitmentRepository
                .findFirstByStudyIdOrderByIdDesc(studyId)
                .ifPresent(recruitment -> recruitment.updateStartAt(null));
    }

    private void validateApplicationFormHasQuestions(String applicationForm) {
        if (!studyApplicationFormService.hasAtLeastOneQuestion(applicationForm)) {
            throw new BusinessException(ErrorCode.APPLICATION_FORM_REQUIRED, "신청 폼을 먼저 연결하세요.");
        }
    }

    private Study findStudy(Long studyId) {
        return studyRepository
                .findById(studyId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "스터디를 찾을 수 없습니다."));
    }

    private Study findStudyForUpdate(Long studyId) {
        return studyRepository
                .findByIdForUpdate(studyId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "스터디를 찾을 수 없습니다."));
    }

    private static boolean isHttpUrlOrBlank(String value) {
        return value == null || value.isBlank() || HTTP_URL.matcher(value.trim()).matches();
    }

    /** 명부 ACTIVE 중 정원 역할 인원 — 목록과 동일한 기준 (결정 D4-A, study-recruit-status/spec.md). */
    private long crewCount(Study study) {
        return studyParticipantRepository
                .countCapacityHoldersByStudyIds(
                        List.of(study.getId()), ParticipantRole.CAPACITY_ROLES)
                .stream()
                .findFirst()
                .map(row -> (Long) row[1])
                .orElse(0L);
    }
}
