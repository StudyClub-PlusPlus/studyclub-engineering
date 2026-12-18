package com.studyclub.api.attendance;

import com.studyclub.api.participant.ParticipantWithdrawalService;
import com.studyclub.api.study.StudyCaptainGuard;
import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.common.event.EventMeta;
import com.studyclub.domain.attendance.AttendanceStatus;
import com.studyclub.domain.attendance.StudyAttendance;
import com.studyclub.domain.attendance.StudyAttendanceChanged;
import com.studyclub.domain.attendance.StudyAttendanceRepository;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.study.GroupType;
import com.studyclub.domain.study.MeetingSnapshot;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyGroup;
import com.studyclub.domain.study.StudyGroupRepository;
import com.studyclub.domain.study.StudyMeeting;
import com.studyclub.domain.study.StudyMeetingRepository;
import com.studyclub.domain.study.StudyRepository;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.apache.commons.lang3.tuple.Pair;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AttendanceUpsertService {

    private final StudyRepository studyRepository;
    private final StudyGroupRepository studyGroupRepository;
    private final StudyParticipantRepository studyParticipantRepository;
    private final StudyMeetingRepository studyMeetingRepository;
    private final StudyAttendanceRepository studyAttendanceRepository;
    private final ParticipantWithdrawalService participantWithdrawalService;
    private final StudyCaptainGuard studyCaptainGuard;
    private final ApplicationEventPublisher eventPublisher;

    public AttendanceUpsertService(
            StudyRepository studyRepository,
            StudyGroupRepository studyGroupRepository,
            StudyParticipantRepository studyParticipantRepository,
            StudyMeetingRepository studyMeetingRepository,
            StudyAttendanceRepository studyAttendanceRepository,
            ParticipantWithdrawalService participantWithdrawalService,
            StudyCaptainGuard studyCaptainGuard,
            ApplicationEventPublisher eventPublisher) {
        this.studyRepository = studyRepository;
        this.studyGroupRepository = studyGroupRepository;
        this.studyParticipantRepository = studyParticipantRepository;
        this.studyMeetingRepository = studyMeetingRepository;
        this.studyAttendanceRepository = studyAttendanceRepository;
        this.participantWithdrawalService = participantWithdrawalService;
        this.studyCaptainGuard = studyCaptainGuard;
        this.eventPublisher = eventPublisher;
    }

    /**
     * 사용자 사이트 출석부 저장 — 출석 고치기와 참여 중단이 <b>한 트랜잭션</b>이다 (specs/study-participant/spec.md). 중단이 있으면 중단
     * 권한·대상을 먼저 다 본 뒤 출석을 쓰고 중단을 반영한다. 중단이 없으면 권한은 호출자(컨트롤러)가 출석 쓰기 가드로 본다.
     */
    @Transactional
    public void saveFromSite(Long actorAccountId, Long studyId, AttendanceUpsertRequest request) {
        if (!request.hasWithdrawals() && !request.hasUndoWithdrawals()) {
            upsert(studyId, request.studyGroupId(), request);
            return;
        }
        if (request.hasWithdrawals()) {
            saveWithWithdrawals(
                    studyId,
                    request,
                    participantWithdrawalService.prepare(
                            actorAccountId,
                            studyId,
                            request.studyGroupId(),
                            request.withdrawals()));
        } else if (!request.updates().isEmpty()) {
            writeUpdates(studyId, request.studyGroupId(), request.updates());
        }
        if (request.hasUndoWithdrawals()) {
            applyUndoWithdrawals(actorAccountId, studyId, request.undoWithdrawals());
        }
    }

    /**
     * 백오피스 출석부 저장 — 사용자 사이트와 같은 한 트랜잭션이다. 출석만이면 {@code @RequireAdmin} 을 통과한 캡틴 누구나, 중단·중단취소가 있으면 담당
     * 캡틴만 · 대상에 네비게이터도 (2026-10-23 기획 결정, specs/study-participant/spec.md).
     */
    @Transactional
    public void saveFromBackOffice(
            Long actorAccountId, Long studyId, AttendanceUpsertRequest request) {
        if (!request.hasWithdrawals() && !request.hasUndoWithdrawals()) {
            upsert(studyId, request.studyGroupId(), request);
            return;
        }
        // withdrawals 또는 undoWithdrawals 가 있는 경우
        if (request.hasWithdrawals()) {
            saveWithWithdrawals(
                    studyId,
                    request,
                    participantWithdrawalService.prepareForBackOffice(
                            actorAccountId,
                            studyId,
                            request.studyGroupId(),
                            request.withdrawals()));
        } else if (!request.updates().isEmpty()) {
            writeUpdates(studyId, request.studyGroupId(), request.updates());
        }
        if (request.hasUndoWithdrawals()) {
            applyUndoWithdrawals(actorAccountId, studyId, request.undoWithdrawals());
        }
    }

    private void saveWithWithdrawals(
            Long studyId,
            AttendanceUpsertRequest request,
            ParticipantWithdrawalService.Prepared withdrawals) {
        if (!request.updates().isEmpty()) {
            writeUpdates(studyId, request.studyGroupId(), request.updates());
        }
        participantWithdrawalService.apply(withdrawals);
    }

    /**
     * 권한은 호출자(컨트롤러)가 검사한다. 어드민 경로는 {@code @RequireAdmin}, 사용자 경로는 {@code
     * studyCaptainGuard.assertCaptainOrNavigatorOfGroup} 으로 각각 처리한다. 참여 중단({@code withdrawals})은 받지
     * 않는다 — 중단이 있으면 {@link #saveFromSite} · {@link #saveFromBackOffice} 를 쓴다.
     */
    @Transactional
    public void upsert(Long studyId, Long studyGroupId, AttendanceUpsertRequest request) {
        if (request.hasWithdrawals()) {
            throw new BusinessException(
                    ErrorCode.INVALID_INPUT, "이 경로는 참여 중단(withdrawals)을 받지 않습니다.");
        }
        // null-status 항목은 출석 행 삭제로 처리되므로 비어 있는 것이 아님 — isEmpty()로 충분
        if (request.updates().isEmpty()) {
            throw new BusinessException(
                    ErrorCode.INVALID_INPUT, "updates · withdrawals · undoWithdrawals 가 모두 비었습니다.");
        }
        writeUpdates(studyId, studyGroupId, request.updates());
    }

    private static final ZoneId KST = ZoneId.of("Asia/Seoul");

    private void writeUpdates(
            Long studyId,
            Long studyGroupId,
            List<AttendanceUpsertRequest.AttendanceUpsertItem> upsertRequests) {
        Study study = loadStudy(studyId);
        validateGroupBelongsToStudy(studyId, studyGroupId);

        ValidRequestContext validRequestContext = validateRequests(upsertRequests);

        List<StudyMeeting> lockedMeetings =
                loadAndValidateMeetings(validRequestContext.meetingIds(), studyId, studyGroupId);
        Map<Long, StudyParticipant> participantById =
                loadAndValidateParticipants(
                        validRequestContext.participantIds(), studyId, studyGroupId);

        boolean club = isClubCohort(study);
        if (club) {
            Map<Long, StudyMeeting> meetingById =
                    lockedMeetings.stream().collect(Collectors.toMap(StudyMeeting::getId, m -> m));
            validateClubCohortDateRules(
                    study.getStartAt(),
                    upsertRequests,
                    validRequestContext.statuses(),
                    meetingById,
                    participantById);
        }

        Map<Pair<Long, Long>, AttendanceStatus> before =
                club
                        ? Map.of()
                        : loadPreviousStatuses(
                                validRequestContext, participantById, upsertRequests);
        List<ChangedCell> changed = new ArrayList<>();

        Instant now = Instant.now();
        for (int i = 0; i < upsertRequests.size(); i++) {
            AttendanceUpsertRequest.AttendanceUpsertItem item = upsertRequests.get(i);
            StudyParticipant participant = participantById.get(item.participantId());
            AttendanceStatus status = validRequestContext.statuses().get(i);
            if (status == null) {
                // null = 미체크로 되돌리기 — 출석 행을 지운다 (알림 없음)
                studyAttendanceRepository.deleteByStudyMeetingIdAndAccountId(
                        item.meetingId(), participant.getAccountId());
            } else {
                AttendanceStatus previous =
                        before.get(Pair.of(item.meetingId(), participant.getAccountId()));
                studyAttendanceRepository.upsertStatus(
                        participant.getAccountId(),
                        studyId,
                        participant.getStudyGroupId(),
                        item.meetingId(),
                        status.name(),
                        now);
                if (!club && previous != status) {
                    changed.add(
                            new ChangedCell(
                                    item.meetingId(),
                                    participant.getAccountId(),
                                    previous,
                                    status));
                }
            }
        }
        publishChanged(studyId, studyGroupId, lockedMeetings, changed);
    }

    private Map<Pair<Long, Long>, AttendanceStatus> loadPreviousStatuses(
            ValidRequestContext context,
            Map<Long, StudyParticipant> participantById,
            List<AttendanceUpsertRequest.AttendanceUpsertItem> items) {
        Set<Long> accountIds = new HashSet<>();
        for (int i = 0; i < items.size(); i++) {
            if (context.statuses().get(i) != null) {
                accountIds.add(participantById.get(items.get(i).participantId()).getAccountId());
            }
        }
        if (accountIds.isEmpty()) {
            return Map.of();
        }
        Map<Pair<Long, Long>, AttendanceStatus> before = new HashMap<>();
        for (StudyAttendance row :
                studyAttendanceRepository.findForUpdateByMeetingsAndAccounts(
                        context.meetingIds(), accountIds)) {
            before.put(Pair.of(row.getStudyMeetingId(), row.getAccountId()), row.getStatus());
        }
        return before;
    }

    /** 실제로 바뀐 칸이 있을 때만 한 번 발행한다. 회차 번호는 이벤트를 낸 순간의 표시 번호다. */
    private void publishChanged(
            Long studyId,
            Long studyGroupId,
            List<StudyMeeting> lockedMeetings,
            List<ChangedCell> changed) {
        if (changed.isEmpty()) {
            return;
        }
        Set<Long> meetingIds =
                changed.stream().map(ChangedCell::meetingId).collect(Collectors.toSet());
        // 킥오프는 별도 반에 있어 일반 회차 번호에서 빼고, 수신자 소속 반은 그대로 둔다.
        List<StudyMeeting> regular =
                lockedMeetings.stream()
                        .filter(m -> studyGroupId.equals(m.getStudyGroupId()))
                        .toList();
        Map<Long, MeetingSnapshot> snapshots = new HashMap<>();
        for (MeetingSnapshot snapshot : MeetingSnapshot.of(regular, meetingIds)) {
            snapshots.put(snapshot.meetingId(), snapshot);
        }
        for (StudyMeeting meeting : lockedMeetings) {
            if (!studyGroupId.equals(meeting.getStudyGroupId())) {
                snapshots.put(meeting.getId(), MeetingSnapshot.kickoff(meeting.getId()));
            }
        }
        List<StudyAttendanceChanged.Change> changes =
                changed.stream()
                        .map(
                                c ->
                                        new StudyAttendanceChanged.Change(
                                                snapshots.get(c.meetingId()),
                                                c.accountId(),
                                                c.previousStatus(),
                                                c.status()))
                        .toList();
        eventPublisher.publishEvent(
                new StudyAttendanceChanged(EventMeta.now(null), studyId, studyGroupId, changes));
    }

    private record ChangedCell(
            Long meetingId,
            Long accountId,
            AttendanceStatus previousStatus,
            AttendanceStatus status) {}

    private boolean isClubCohort(Study study) {
        return studyRepository.isClub(study.getId());
    }

    private void validateClubCohortDateRules(
            Instant cohortStartAt,
            List<AttendanceUpsertRequest.AttendanceUpsertItem> items,
            List<AttendanceStatus> statuses,
            Map<Long, StudyMeeting> meetingById,
            Map<Long, StudyParticipant> participantById) {
        Instant now = Instant.now();
        LocalDate today = LocalDate.ofInstant(now, KST);
        for (int i = 0; i < items.size(); i++) {
            AttendanceUpsertRequest.AttendanceUpsertItem item = items.get(i);
            AttendanceStatus status = statuses.get(i);
            StudyMeeting meeting = meetingById.get(item.meetingId());
            StudyParticipant participant = participantById.get(item.participantId());

            LocalDate meetingDate = LocalDate.ofInstant(meeting.getScheduledAt(), KST);

            // 기수가 시작하기 전에는 출석을 받지 않는다 — 미리 내는 휴가도 시작한 뒤부터. 시작 전에 달을 옮기면 회차를 다시 만드는데, 그때 지울
            // 출석이 생기지 않게 한다 (2026-12-13, specs/club-cohort/spec.md 「출석」)
            if (status != null && (cohortStartAt == null || now.isBefore(cohortStartAt))) {
                throw new BusinessException(
                        ErrorCode.INVALID_INPUT, "기수가 시작하기 전에는 출석을 저장할 수 없습니다.");
            }

            // 시작 전 날은 입력하는 곳이 아니다. 지우기(null)는 받는다 — 예전에 들어간 값을 치울 수 있게
            if (status != null && meeting.isBeforeCohortStart(cohortStartAt)) {
                throw new BusinessException(ErrorCode.INVALID_INPUT, "기수 시작 전 날에는 출석을 저장할 수 없습니다.");
            }

            if (participant.getLeftAt() != null) {
                LocalDate withdrawalDate = LocalDate.ofInstant(participant.getLeftAt(), KST);
                if (meetingDate.isAfter(withdrawalDate)) {
                    throw new BusinessException(
                            ErrorCode.INVALID_INPUT, "참여 중단 뒤의 회차는 출석을 저장할 수 없습니다.");
                }
            }

            if (meetingDate.isAfter(today)
                    && status != null
                    && status != AttendanceStatus.EXCUSED) {
                throw new BusinessException(
                        ErrorCode.INVALID_INPUT, "오늘 뒤의 회차에는 휴가(EXCUSED)만 저장할 수 있습니다.");
            }
        }
    }

    // ValidRequestContext 의 statuses 는 items 와 1:1 대응. null = 삭제(미체크 되돌리기)
    private record ValidRequestContext(
            List<AttendanceStatus> statuses, Set<Long> meetingIds, Set<Long> participantIds) {}

    /**
     * 클럽 기수 전용 참여 중단 취소 — {@code WITHDRAWN → ACTIVE}, {@code LEFT_AT} 비움.
     *
     * <ul>
     *   <li>클럽 기수가 아니면 400
     *   <li>끝난 기수면 409
     *   <li>대상이 {@code WITHDRAWN} 이 아니면 400
     *   <li>권한: 담당 캡틴만 (specs/club-cohort/spec.md)
     * </ul>
     */
    private void applyUndoWithdrawals(
            Long actorAccountId, Long studyId, List<Long> participantIds) {
        Study study =
                studyRepository
                        .findById(studyId)
                        .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));

        if (!isClubCohort(study)) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "undoWithdrawals 는 클럽 기수 전용입니다.");
        }
        studyCaptainGuard.assertOwnerCaptain(
                actorAccountId, study.getOwnerCaptainId(), "담당 캡틴만 참여 중단을 취소할 수 있습니다.");
        if (study.isEnded()) {
            throw new BusinessException(ErrorCode.STUDY_ENDED, "끝난 기수의 참여 중단은 취소할 수 없습니다.");
        }

        Set<Long> ids = new HashSet<>(participantIds);
        List<StudyParticipant> participants =
                studyParticipantRepository.findByIdInAndStudyId(ids, studyId);
        if (participants.size() != ids.size()) {
            throw new BusinessException(
                    ErrorCode.INVALID_INPUT, "participantId 가 이 스터디에 속하지 않습니다.");
        }
        for (StudyParticipant p : participants) {
            if (p.getStatus() != ParticipantStatus.WITHDRAWN) {
                throw new BusinessException(
                        ErrorCode.INVALID_INPUT,
                        "WITHDRAWN 상태가 아닌 참여자는 되살릴 수 없습니다. participantId=" + p.getId());
            }
        }
        participants.forEach(StudyParticipant::undoWithdrawal);
    }

    private Study loadStudy(Long studyId) {
        return studyRepository
                .findById(studyId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
    }

    private void validateGroupBelongsToStudy(Long studyId, Long studyGroupId) {
        StudyGroup group =
                studyGroupRepository
                        .findById(studyGroupId)
                        .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
        if (!studyId.equals(group.getStudyId())) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "studyGroupId가 이 스터디에 속하지 않습니다.");
        }
    }

    private ValidRequestContext validateRequests(
            List<AttendanceUpsertRequest.AttendanceUpsertItem> updates) {
        List<AttendanceStatus> statuses = new ArrayList<>(updates.size());
        Set<Long> meetingIds = new HashSet<>();
        Set<Long> participantIds = new HashSet<>();
        Set<Pair<Long, Long>> seenPairs = new HashSet<>();

        for (AttendanceUpsertRequest.AttendanceUpsertItem item : updates) {
            if (item.status() == null) {
                statuses.add(null); // null = 삭제(미체크 되돌리기)
            } else {
                try {
                    statuses.add(AttendanceStatus.from(item.status()));
                } catch (IllegalArgumentException e) {
                    throw new BusinessException(ErrorCode.INVALID_INPUT, e.getMessage());
                }
            }
            if (!seenPairs.add(Pair.of(item.meetingId(), item.participantId()))) {
                throw new BusinessException(
                        ErrorCode.INVALID_INPUT, "(meetingId, participantId) 조합이 중복되었습니다.");
            }
            meetingIds.add(item.meetingId());
            participantIds.add(item.participantId());
        }

        return new ValidRequestContext(statuses, meetingIds, participantIds);
    }

    private List<StudyMeeting> loadAndValidateMeetings(
            Set<Long> meetingIds, Long studyId, Long studyGroupId) {
        List<StudyMeeting> meetings =
                studyMeetingRepository.findByIdInAndStudyId(meetingIds, studyId);
        if (meetings.size() != meetingIds.size()) {
            throw meetingNotInStudy();
        }
        // 킥오프는 스터디에 하나인 킥오프 반의 회차다 — 크루는 그 반에 없으므로, 어느 반의 출석부에서든 그 반 크루의 킥오프 출석을 적는다
        // (study-meeting 스펙 결정 11 「출석은 찍고 출석률에서 뺀다」)
        Long kickoffGroupId =
                studyGroupRepository
                        .findByStudyIdAndGroupType(studyId, GroupType.KICKOFF)
                        .map(StudyGroup::getId)
                        .orElse(null);
        boolean mixedOrWrongGroup =
                meetings.stream()
                        .anyMatch(
                                m ->
                                        !studyGroupId.equals(m.getStudyGroupId())
                                                && !m.getStudyGroupId().equals(kickoffGroupId));
        if (mixedOrWrongGroup) {
            throw new BusinessException(
                    ErrorCode.INVALID_INPUT, "회차가 서로 다른 분반이거나 studyGroupId와 일치하지 않습니다.");
        }
        // 잠금 순서: 요청한 반의 회차 → 킥오프 반의 회차 (킥오프를 함께 적을 때만)
        List<StudyMeeting> locked =
                new ArrayList<>(studyMeetingRepository.findByStudyGroupIdForUpdate(studyGroupId));
        if (kickoffGroupId != null
                && !kickoffGroupId.equals(studyGroupId)
                && meetings.stream().anyMatch(m -> kickoffGroupId.equals(m.getStudyGroupId()))) {
            locked.addAll(studyMeetingRepository.findByStudyGroupIdForUpdate(kickoffGroupId));
        }
        Set<Long> lockedIds = locked.stream().map(StudyMeeting::getId).collect(Collectors.toSet());
        if (!lockedIds.containsAll(meetingIds)) {
            throw meetingNotInStudy();
        }
        return locked;
    }

    private static BusinessException meetingNotInStudy() {
        return new BusinessException(
                ErrorCode.INVALID_INPUT, "meetingId가 존재하지 않거나 이 스터디에 속하지 않습니다.");
    }

    private Map<Long, StudyParticipant> loadAndValidateParticipants(
            Set<Long> participantIds, Long studyId, Long studyGroupId) {
        List<StudyParticipant> participants =
                studyParticipantRepository.findByIdInAndStudyId(participantIds, studyId);
        if (participants.size() != participantIds.size()) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "participantId가 이 스터디에 속하지 않습니다.");
        }
        boolean wrongGroup =
                participants.stream().anyMatch(p -> !studyGroupId.equals(p.getStudyGroupId()));
        if (wrongGroup) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "participantId가 요청한 반에 속하지 않습니다.");
        }
        return participants.stream().collect(Collectors.toMap(StudyParticipant::getId, p -> p));
    }
}
