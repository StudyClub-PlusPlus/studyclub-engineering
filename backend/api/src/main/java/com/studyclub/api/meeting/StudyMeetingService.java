package com.studyclub.api.meeting;

import com.studyclub.api.study.StudyCaptainGuard;
import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.common.event.EventMeta;
import com.studyclub.domain.account.Account;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.attendance.AttendanceStatus;
import com.studyclub.domain.attendance.StudyAttendance;
import com.studyclub.domain.attendance.StudyAttendanceRepository;
import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.study.GroupType;
import com.studyclub.domain.study.MeetingSchedule;
import com.studyclub.domain.study.MeetingSnapshot;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyGroup;
import com.studyclub.domain.study.StudyGroupRepository;
import com.studyclub.domain.study.StudyMeeting;
import com.studyclub.domain.study.StudyMeetingChanged;
import com.studyclub.domain.study.StudyMeetingRepository;
import com.studyclub.domain.study.StudyMeetingsAdded;
import com.studyclub.domain.study.StudyMeetingsCancelled;
import com.studyclub.domain.study.StudyMeetingsRescheduled;
import com.studyclub.domain.study.StudyPresentersChanged;
import com.studyclub.domain.study.StudyRepository;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.function.Supplier;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 사용자 사이트 「스터디 일정」 — 분반 회차 조회·추가·수정·삭제, 발표 신청, 규칙 저장 (specs/study-meeting/spec.md). 백오피스 일정 탭의 회차
 * 쓰기 · 규칙({@code admin*})도 같은 코드를 탄다 — 권한만 {@link EditAccess} 로 갈린다.
 *
 * <p>쓰기는 분반 행 → 분반 회차 순으로 잠근 뒤 검증한다. 디스코드 출석이 같은 회차 잠금으로 회차를 자동 시작하므로, 잠금을 쥔 뒤에 「시작한 회차」 를 판정해야 판정
 * 직후 디스코드가 그 회차를 여는 일이 없다.
 */
@Service
public class StudyMeetingService {

    private static final DateTimeFormatter HH_MM = DateTimeFormatter.ofPattern("HH:mm");
    private static final String EDIT_FORBIDDEN = "이 분반의 회차를 관리할 권한이 없습니다.";
    private static final String VIEW_FORBIDDEN = "이 스터디의 일정을 볼 수 없습니다.";
    private static final String MEMBER_FORBIDDEN = "이 분반 참여자만 발표를 신청할 수 있습니다.";
    static final int MAX_DELETE_IDS = 100;

    private final StudyRepository studyRepository;
    private final StudyGroupRepository studyGroupRepository;
    private final StudyMeetingRepository studyMeetingRepository;
    private final StudyParticipantRepository studyParticipantRepository;
    private final StudyAttendanceRepository studyAttendanceRepository;
    private final AccountRepository accountRepository;
    private final StudyCaptainGuard studyCaptainGuard;
    private final ApplicationEventPublisher eventPublisher;

    public StudyMeetingService(
            StudyRepository studyRepository,
            StudyGroupRepository studyGroupRepository,
            StudyMeetingRepository studyMeetingRepository,
            StudyParticipantRepository studyParticipantRepository,
            StudyAttendanceRepository studyAttendanceRepository,
            AccountRepository accountRepository,
            StudyCaptainGuard studyCaptainGuard,
            ApplicationEventPublisher eventPublisher) {
        this.studyRepository = studyRepository;
        this.studyGroupRepository = studyGroupRepository;
        this.studyMeetingRepository = studyMeetingRepository;
        this.studyParticipantRepository = studyParticipantRepository;
        this.studyAttendanceRepository = studyAttendanceRepository;
        this.accountRepository = accountRepository;
        this.studyCaptainGuard = studyCaptainGuard;
        this.eventPublisher = eventPublisher;
    }

    @Transactional(readOnly = true)
    public StudyMeetingListResponse list(Long accountId, Long studyId, Long studyGroupId) {
        Study study = study(studyId);
        Long groupId = studyGroupId != null ? studyGroupId : myGroupId(accountId, studyId);
        StudyGroup group =
                studyGroupRepository
                        .findById(groupId)
                        .orElseThrow(
                                () -> new BusinessException(ErrorCode.NOT_FOUND, "분반을 찾을 수 없습니다."));
        if (!group.getStudyId().equals(studyId)) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "이 스터디의 분반이 아닙니다.");
        }
        boolean canEdit =
                studyCaptainGuard.assertCanViewGroup(
                        accountId, study.getOwnerCaptainId(), studyId, groupId, VIEW_FORBIDDEN);
        return listView(study, group, accountId, canEdit);
    }

    /**
     * 백오피스 일정 탭 — 캡틴(ADMIN)은 어느 스터디의 어느 반이든 본다. 사이트 목록과 같은 응답 · 같은 계산이다 (킥오프 여부 · 번호 · 시작 여부).
     * {@code me} 는 명부와 상관없이 {@code participantId = null}, {@code canEdit = true}.
     */
    @Transactional(readOnly = true)
    public StudyMeetingListResponse adminList(Long studyId, Long groupId) {
        Study study = study(studyId);
        StudyGroup group =
                studyGroupRepository
                        .findById(groupId)
                        .filter(g -> g.getStudyId().equals(studyId))
                        .orElseThrow(
                                () -> new BusinessException(ErrorCode.NOT_FOUND, "분반을 찾을 수 없습니다."));
        return listView(study, group, null, true);
    }

    // 사이트 · 백오피스 목록이 함께 쓴다. accountId 가 null 이면 내 명부 행을 찾지 않는다
    private StudyMeetingListResponse listView(
            Study study, StudyGroup group, Long accountId, boolean canEdit) {
        Long groupId = group.getId();
        List<StudyParticipant> roster = studyParticipantRepository.findByStudyGroupId(groupId);
        List<StudyMeeting> meetings =
                studyMeetingRepository.findByStudyGroupIdOrderByScheduledAt(groupId);
        Map<Long, StudyParticipant> participantById =
                roster.stream()
                        .collect(Collectors.toMap(StudyParticipant::getId, Function.identity()));
        Map<Long, String> nameByAccount = new HashMap<>(nicknames(roster));
        Map<Long, String> discordNicknameByAccount = new HashMap<>(discordNicknames(roster));

        // 반 이동 후 지난 회차에 발표자로 남아 있는 사람은 현재 roster에 없다.
        // 없는 presenter를 보완 조회해 name을 채운다.
        Set<Long> allPresenterIds =
                meetings.stream()
                        .flatMap(
                                m ->
                                        Stream.of(
                                                m.getPresenter1ParticipantId(),
                                                m.getPresenter2ParticipantId()))
                        .filter(Objects::nonNull)
                        .collect(Collectors.toSet());
        Set<Long> missingIds =
                allPresenterIds.stream()
                        .filter(id -> !participantById.containsKey(id))
                        .collect(Collectors.toSet());
        if (!missingIds.isEmpty()) {
            List<StudyParticipant> extra = studyParticipantRepository.findAllById(missingIds);
            extra.forEach(p -> participantById.put(p.getId(), p));
            nameByAccount.putAll(nicknames(extra));
        }

        // 킥오프 반의 회차를 맨 앞에 붙인다 — 킥오프는 번호 0, 타입 KICKOFF
        StudyMeeting kickoffMeeting =
                studyGroupRepository
                        .findByStudyIdAndGroupType(study.getId(), GroupType.KICKOFF)
                        .flatMap(
                                kg ->
                                        studyMeetingRepository
                                                .findByStudyGroupIdOrderByScheduledAt(kg.getId())
                                                .stream()
                                                .findFirst())
                        .orElse(null);

        Instant now = Instant.now();
        Map<Long, Integer> numbers = MeetingSchedule.numbersOf(meetings);
        List<StudyMeetingListResponse.MeetingView> meetingViews =
                new ArrayList<>(meetings.size() + (kickoffMeeting != null ? 1 : 0));
        if (kickoffMeeting != null) {
            meetingViews.add(
                    new StudyMeetingListResponse.MeetingView(
                            kickoffMeeting.getId(),
                            "KICKOFF",
                            0,
                            kickoffMeeting.getScheduledAt(),
                            kickoffMeeting.getTitle(),
                            null,
                            null,
                            kickoffMeeting.isStarted(now)));
        }
        for (StudyMeeting meeting : meetings) {
            meetingViews.add(
                    new StudyMeetingListResponse.MeetingView(
                            meeting.getId(),
                            "REGULAR",
                            numbers.get(meeting.getId()),
                            meeting.getScheduledAt(),
                            meeting.getTitle(),
                            presenter(
                                    meeting.getPresenter1ParticipantId(),
                                    participantById,
                                    nameByAccount),
                            presenter(
                                    meeting.getPresenter2ParticipantId(),
                                    participantById,
                                    nameByAccount),
                            meeting.isStarted(now)));
        }

        List<StudyMeetingListResponse.ParticipantView> candidates =
                roster.stream()
                        .filter(p -> StudyCaptainGuard.ROSTER_STATUSES.contains(p.getStatus()))
                        .map(
                                p ->
                                        new StudyMeetingListResponse.ParticipantView(
                                                p.getId(),
                                                nameByAccount.get(p.getAccountId()),
                                                discordNicknameByAccount.get(p.getAccountId())))
                        .sorted(
                                Comparator.comparing(
                                        StudyMeetingListResponse.ParticipantView::name,
                                        Comparator.nullsLast(Comparator.naturalOrder())))
                        .toList();
        List<String> navigatorNames =
                roster.stream()
                        .filter(p -> p.getParticipantRole() == ParticipantRole.LEADER)
                        .filter(p -> StudyCaptainGuard.NAVIGATOR_STATUSES.contains(p.getStatus()))
                        .map(p -> nameByAccount.get(p.getAccountId()))
                        .filter(Objects::nonNull)
                        .toList();
        String navigatorName = navigatorNames.isEmpty() ? null : String.join(", ", navigatorNames);
        Long myParticipantId =
                roster.stream()
                        .filter(p -> p.getAccountId().equals(accountId))
                        .filter(p -> StudyCaptainGuard.VIEWER_STATUSES.contains(p.getStatus()))
                        .map(StudyParticipant::getId)
                        .findFirst()
                        .orElse(null);

        var zone = MeetingSchedule.zoneOf(group.getTimezone());
        String startTime =
                group.getStartAt() == null ? null : group.getStartAt().atZone(zone).format(HH_MM);
        return new StudyMeetingListResponse(
                new StudyMeetingListResponse.StudyView(
                        study.getId(),
                        study.getTitle(),
                        study.getDiscordChannelUrl(),
                        study.getDriveUrl()),
                new StudyMeetingListResponse.StudyGroupView(
                        group.getId(),
                        group.getName(),
                        zone.getId(),
                        startTime,
                        navigatorName,
                        group.getRules(),
                        group.getDaysOfWeek()),
                new StudyMeetingListResponse.MeView(myParticipantId, canEdit),
                candidates,
                meetingViews,
                studyGroupRepository.findByStudyId(study.getId()).stream()
                        .filter(g -> !g.isKickoff())
                        .sorted(Comparator.comparing(StudyGroup::getId))
                        .map(g -> new StudyMeetingListResponse.GroupOption(g.getId(), g.getName()))
                        .toList());
    }

    @Transactional
    public void create(Long accountId, Long studyId, StudyMeetingRequests.Create request) {
        createMeetings(
                studyId,
                request.studyGroupId(),
                request.scheduledAts(),
                request.title(),
                site(accountId, EDIT_FORBIDDEN, this::notThisStudy),
                accountId);
        eventPublisher.publishEvent(
                StudyMeetingChanged.of(accountId, studyId, request.studyGroupId()));
    }

    /** 백오피스 회차 추가 — 캡틴이면 어느 반이든. 반은 경로로 받는다. */
    @Transactional
    public void adminCreate(
            Long studyId,
            Long groupId,
            StudyMeetingRequests.AdminCreate request,
            Long actorAccountId) {
        createMeetings(
                studyId,
                groupId,
                request.scheduledAts(),
                request.title(),
                adminAccess,
                actorAccountId);
        eventPublisher.publishEvent(StudyMeetingChanged.of(null, studyId, groupId));
    }

    private void createMeetings(
            Long studyId,
            Long groupId,
            List<Instant> scheduledAts,
            String title,
            EditAccess access,
            Long actorAccountId) {
        // 분반 잠금을 트랜잭션의 첫 조회로 둔다. REPEATABLE READ 스냅샷은 첫 일반 조회 때 잡히므로, 잠금을 쥔 뒤에 읽어야 먼저 끝난 같은 분반 추가가
        // 보인다
        StudyGroup group = lockGroup(groupId);
        Study study = study(studyId);
        if (!group.getStudyId().equals(studyId)) {
            throw access.wrongStudy().get();
        }
        // 킥오프 반의 회차는 회차 추가 API 로 만들지 않는다
        if (group.isKickoff()) {
            throw access.wrongStudy().get();
        }
        access.assertCanEdit(study, group.getId());
        Instant now = Instant.now();
        study.assertMeetingsChangeable(now);
        // 보낸 시각만으로 정해지는 종료일 검사를 기존 회차와 견주는 검사보다 먼저 한다 — 같은 날 409 를 고친 뒤에야 종료일을 알게 되지 않게
        study.assertMeetingsBeforeEnd(scheduledAts, MeetingSchedule.zoneOf(group.getTimezone()));

        // 회차 행은 잠그지 않는다 — 분반 잠금이 이미 줄을 세운다. 회차 범위를 FOR UPDATE 로 잡으면 회차 없는 두 분반이 같은 인덱스 끝 gap 을 함께
        // 잡고 서로의 INSERT 를 기다리다 교착한다. 추가는 시작 판정이 없어 디스코드 잠금과 맞출 일도 없다
        List<StudyMeeting> existing =
                studyMeetingRepository.findByStudyGroupIdOrderByScheduledAt(group.getId());
        new MeetingSchedule(group.getTimezone(), existing).checkAdd(scheduledAts, now);

        // 반복(2개 이상)은 묶음 ID 를 남긴다 — 나중의 묶음 단위 수정·삭제를 위해 (결정 2)
        String seriesId = scheduledAts.size() > 1 ? UUID.randomUUID().toString() : null;
        // 킥오프는 여기서 만들지 않는다 — 캡틴이 백오피스에서 정한다 (결정 11)
        List<StudyMeeting> created =
                studyMeetingRepository.saveAll(
                        // 예정 시각 오름차순으로 넣는다. 디스코드 출석은 여러 분반의 회차를 차례로 잠그는데, 그 잠금이 이 분반 앞 gap 을 쥔 상태에서
                        // 뒤쪽 회차를 먼저 넣어 두면 디스코드는 그 미커밋 행을, 이쪽은 앞쪽 gap 을 서로 기다려 교착한다. 앞에서부터 넣으면 아무 행도
                        // 넣기 전에 기다린다
                        scheduledAts.stream()
                                .sorted()
                                .map(
                                        at ->
                                                StudyMeeting.schedule(
                                                        group.getId(), at, title, seriesId))
                                .toList());
        // 클럽 회차에는 출석 행을 미리 넣지 않는다 — 캡틴이 나중에 몰아서 입력하므로 입력 전의 날은 「기록 없음」이다 (POL-0012)
        if (studyRepository.isClub(studyId)) {
            return;
        }
        // 시작 전 ABSENT 는 결석이 아니다 — 내 스터디는 빈칸으로 보이고, 출석률은 지난 회차만 센다
        List<StudyParticipant> roster =
                studyParticipantRepository.findByStudyGroupIdAndStatusIn(
                        group.getId(), StudyCaptainGuard.ROSTER_STATUSES);
        List<StudyAttendance> absences = new ArrayList<>(created.size() * roster.size());
        for (StudyMeeting meeting : created) {
            for (StudyParticipant participant : roster) {
                absences.add(
                        StudyAttendance.builder()
                                .accountId(participant.getAccountId())
                                .studyId(studyId)
                                .studyGroupId(group.getId())
                                .studyMeetingId(meeting.getId())
                                .status(AttendanceStatus.ABSENT)
                                .build());
            }
        }
        studyAttendanceRepository.saveAll(absences);
        publishAdded(studyId, group.getId(), created, now, actorAccountId);
    }

    /** 새 미래 회차가 저장됐다 — 요청 1건에 이벤트 1건 (웹 알림 N08). 번호는 지금 분반 전체 회차 기준이다. */
    private void publishAdded(
            Long studyId,
            Long groupId,
            List<StudyMeeting> created,
            Instant now,
            Long actorAccountId) {
        List<Long> futureIds =
                created.stream()
                        .filter(m -> m.getScheduledAt().isAfter(now) && m.isNotStarted())
                        .map(StudyMeeting::getId)
                        .toList();
        if (futureIds.isEmpty()) {
            return;
        }
        List<StudyMeeting> all =
                studyMeetingRepository.findByStudyGroupIdOrderByScheduledAt(groupId);
        eventPublisher.publishEvent(
                new StudyMeetingsAdded(
                        EventMeta.now(actorAccountId),
                        studyId,
                        groupId,
                        MeetingSnapshot.of(all, futureIds)));
    }

    @Transactional
    public void update(
            Long accountId, Long studyId, Long meetingId, StudyMeetingRequests.Update request) {
        LockedMeeting locked =
                lockMeetingForEdit(
                        studyId,
                        null,
                        meetingId,
                        site(accountId, EDIT_FORBIDDEN, this::meetingNotFound));
        updateMeeting(locked, request, accountId);
        eventPublisher.publishEvent(
                StudyMeetingChanged.of(accountId, studyId, locked.meeting().getStudyGroupId()));
    }

    /** 백오피스 회차 수정 — 캡틴이면 어느 반이든. 경로의 반 회차가 아니면 404. 킥오프는 「킥오프 정하기」로만 (사이트와 같다). */
    @Transactional
    public void adminUpdate(
            Long studyId,
            Long groupId,
            Long meetingId,
            StudyMeetingRequests.Update request,
            Long actorAccountId) {
        updateMeeting(
                lockMeetingForEdit(studyId, groupId, meetingId, adminAccess),
                request,
                actorAccountId);
        eventPublisher.publishEvent(StudyMeetingChanged.of(null, studyId, groupId));
    }

    private void updateMeeting(
            LockedMeeting locked, StudyMeetingRequests.Update request, Long actorAccountId) {
        StudyMeeting meeting = locked.meeting();
        // 잠금을 기다리는 동안 예정 시각이 지날 수 있어 잠근 뒤에 잰다
        Instant now = Instant.now();
        locked.study().assertMeetingsChangeable(now);
        // 종료일은 바뀔 시각으로 회차를 고치기 전에 본다. 시작한 회차(409)는 종료일보다 먼저 알린다
        // 제목 · 발표자만 고쳐도 화면은 시각을 함께 보낸다. 시각이 그대로면 종료일을 보지 않는다 — 종료일보다 늦게 잡혀 있던 회차도 제목은 고친다
        if (meeting.movesTo(request.getScheduledAt())) {
            meeting.assertNotStarted(now);
            locked.study()
                    .assertMeetingsBeforeEnd(List.of(request.getScheduledAt()), locked.zone());
        }
        Instant previousAt = meeting.getScheduledAt();
        Set<Long> presentersBefore = presenterIds(meeting);
        meeting.reschedule(request.getScheduledAt(), request.getTitle(), now);
        locked.schedule().checkReschedule(meeting, request.getScheduledAt());

        // 발표자는 보낸 칸만 바꾼다 — 화면을 연 사이 크루가 신청한 칸을 덮지 않는다
        if (request.presenter1Sent()) {
            Long p1 = request.getPresenter1ParticipantId();
            if (p1 != null) assertActiveRoster(meeting.getStudyGroupId(), Set.of(p1));
            meeting.updatePresenter(1, p1);
        }
        if (request.presenter2Sent()) {
            Long p2 = request.getPresenter2ParticipantId();
            if (p2 != null) assertActiveRoster(meeting.getStudyGroupId(), Set.of(p2));
            meeting.updatePresenter(2, p2);
        }
        publishUpdated(locked, previousAt, presentersBefore, actorAccountId);
    }

    private static Set<Long> presenterIds(StudyMeeting meeting) {
        Set<Long> ids = new LinkedHashSet<>();
        if (meeting.getPresenter1ParticipantId() != null)
            ids.add(meeting.getPresenter1ParticipantId());
        if (meeting.getPresenter2ParticipantId() != null)
            ids.add(meeting.getPresenter2ParticipantId());
        return ids;
    }

    /** 일시가 실제로 바뀌었으면 N09, 운영자가 발표자를 바꿨으면 N11 · N12 이벤트를 낸다. */
    private void publishUpdated(
            LockedMeeting locked,
            Instant previousAt,
            Set<Long> presentersBefore,
            Long actorAccountId) {
        StudyMeeting meeting = locked.meeting();
        Long groupId = meeting.getStudyGroupId();
        Long studyId = locked.study().getId();
        Long actor = actorAccountId;
        List<StudyMeeting> all = null;
        if (!meeting.getScheduledAt().equals(previousAt)) {
            all = studyMeetingRepository.findByStudyGroupIdOrderByScheduledAt(groupId);
            eventPublisher.publishEvent(
                    new StudyMeetingsRescheduled(
                            EventMeta.now(actor),
                            studyId,
                            groupId,
                            MeetingSnapshot.of(all, List.of(meeting.getId()))));
        }
        Set<Long> presentersAfter = presenterIds(meeting);
        Set<Long> assigned = new LinkedHashSet<>(presentersAfter);
        assigned.removeAll(presentersBefore);
        Set<Long> unassigned = new LinkedHashSet<>(presentersBefore);
        unassigned.removeAll(presentersAfter);
        if (assigned.isEmpty() && unassigned.isEmpty()) {
            return;
        }
        if (all == null) {
            all = studyMeetingRepository.findByStudyGroupIdOrderByScheduledAt(groupId);
        }
        eventPublisher.publishEvent(
                new StudyPresentersChanged(
                        EventMeta.now(actor),
                        studyId,
                        groupId,
                        MeetingSnapshot.of(all, List.of(meeting.getId())).get(0),
                        accountIdsOf(assigned),
                        accountIdsOf(unassigned)));
    }

    private List<Long> accountIdsOf(Set<Long> participantIds) {
        return studyParticipantRepository.findAllById(participantIds).stream()
                .map(StudyParticipant::getAccountId)
                .toList();
    }

    /**
     * 한 분반의 회차 여럿을 지운다 — 하나라도 막히면 아무것도 지우지 않는다 (specs/study-meeting/spec.md 결정 13). 잠금 순서는 단건 수정과
     * 같다: 분반 → 분반 회차.
     */
    @Transactional
    public void deleteAll(
            Long accountId, Long studyId, Long studyGroupId, Collection<Long> meetingIds) {
        deleteMeetings(
                studyId,
                studyGroupId,
                meetingIds,
                site(accountId, EDIT_FORBIDDEN, this::meetingNotFound),
                accountId);
        eventPublisher.publishEvent(StudyMeetingChanged.of(accountId, studyId, studyGroupId));
    }

    /** 백오피스 회차 일괄 삭제 — 캡틴이면 어느 반이든. 반은 경로로 받는다. */
    @Transactional
    public void adminDeleteAll(
            Long studyId, Long groupId, Collection<Long> meetingIds, Long actorAccountId) {
        deleteMeetings(studyId, groupId, meetingIds, adminAccess, actorAccountId);
        eventPublisher.publishEvent(StudyMeetingChanged.of(null, studyId, groupId));
    }

    private void deleteMeetings(
            Long studyId,
            Long studyGroupId,
            Collection<Long> meetingIds,
            EditAccess access,
            Long actorAccountId) {
        if (meetingIds == null || meetingIds.isEmpty() || meetingIds.contains(null)) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "지울 회차를 골라 주세요.");
        }
        Set<Long> ids = new LinkedHashSet<>(meetingIds);
        if (ids.size() > MAX_DELETE_IDS) {
            throw new BusinessException(
                    ErrorCode.INVALID_INPUT, "회차는 한 번에 " + MAX_DELETE_IDS + "개까지 지웁니다.");
        }
        StudyGroup group = lockGroup(studyGroupId);
        Study study = study(studyId);
        if (!group.getStudyId().equals(studyId)) {
            throw access.wrongStudy().get();
        }
        // 킥오프 반의 회차는 회차 삭제 API 로 지우지 않는다
        if (group.isKickoff()) {
            throw new BusinessException(ErrorCode.KICKOFF_NOT_DELETABLE);
        }
        access.assertCanEdit(study, studyGroupId);
        List<StudyMeeting> meetings =
                studyMeetingRepository.findByStudyGroupIdForUpdate(studyGroupId);
        // 없는 ID · 다른 분반 회차 · 잠금 대기 중 지워진 회차가 여기서 걸린다
        List<StudyMeeting> targets = ids.stream().map(id -> find(meetings, id)).toList();
        // 잠금을 기다리는 동안 예정 시각이 지날 수 있어 잠근 뒤에 잰다
        Instant now = Instant.now();
        study.assertMeetingsChangeable(now);
        new MeetingSchedule(group.getTimezone(), meetings).checkDelete(targets, now);

        // 출석 → 회차 외래키가 없어 DB 가 지워 주지 않는다. 휴가는 출석 행의 EXCUSED 라 함께 사라진다
        // 일괄 DELETE 가 영속성 컨텍스트를 비우므로 회차를 먼저 지운다 (DELETE 전에 flush 된다)
        // 지운 뒤에는 번호도 명부도 읽을 수 없다 — 이벤트에 지우기 전 값을 담는다 (웹 알림 N10)
        List<StudyMeeting> ordered =
                meetings.stream()
                        .sorted(Comparator.comparing(StudyMeeting::getScheduledAt))
                        .toList();
        List<MeetingSnapshot> cancelled = MeetingSnapshot.of(ordered, ids);
        List<Long> recipients =
                studyParticipantRepository
                        .findByStudyGroupIdAndStatusIn(
                                studyGroupId, List.of(ParticipantStatus.ACTIVE))
                        .stream()
                        .map(StudyParticipant::getAccountId)
                        .toList();
        studyMeetingRepository.deleteAll(targets);
        studyAttendanceRepository.deleteByStudyMeetingIdIn(ids);
        eventPublisher.publishEvent(
                new StudyMeetingsCancelled(
                        EventMeta.now(actorAccountId),
                        studyId,
                        studyGroupId,
                        cancelled,
                        recipients));
    }

    /** 크루가 빈 발표자 칸에 자기를 넣는다. 같은 칸에 동시에 신청하면 회차 잠금을 먼저 쥔 쪽이 이긴다. */
    @Transactional
    public void signUpPresenter(Long accountId, Long studyId, Long meetingId, int slot) {
        LockedPresenter locked = lockMeetingForPresenter(accountId, studyId, meetingId);
        locked.meeting().signUpPresenter(slot, locked.participantId(), Instant.now());
    }

    @Transactional
    public void cancelPresenter(Long accountId, Long studyId, Long meetingId, int slot) {
        LockedPresenter locked = lockMeetingForPresenter(accountId, studyId, meetingId);
        locked.meeting().cancelPresenter(slot, locked.participantId(), Instant.now());
    }

    @Transactional
    public void saveRules(Long accountId, Long studyId, Long groupId, String rules) {
        changeRules(
                studyId,
                groupId,
                rules,
                site(accountId, "이 분반의 규칙을 고칠 권한이 없습니다.", this::notThisStudy));
    }

    /** 백오피스 규칙 저장 — 캡틴이면 어느 반이든. */
    @Transactional
    public void adminSaveRules(Long studyId, Long groupId, String rules) {
        changeRules(studyId, groupId, rules, adminAccess);
    }

    private void changeRules(Long studyId, Long groupId, String rules, EditAccess access) {
        StudyGroup group = lockGroup(groupId);
        Study study = study(studyId);
        if (!group.getStudyId().equals(studyId)) {
            throw access.wrongStudy().get();
        }
        access.assertCanEdit(study, groupId);
        group.changeRules(rules);
    }

    /**
     * 회차를 엔티티로 읽기 전에 분반부터 잠근다. 먼저 읽어 두면 잠근 뒤 다시 조회해도 영속성 컨텍스트의 낡은 값(START_AT 등)이 남는다. 다른 스터디의 회차는
     * 없는 회차로 본다 (404).
     */
    private LockedMeeting lockMeetingForEdit(
            Long studyId, Long expectedGroupId, Long meetingId, EditAccess access) {
        Long groupId =
                studyMeetingRepository
                        .findStudyGroupIdById(meetingId)
                        .orElseThrow(this::meetingNotFound);
        // 백오피스는 반을 경로로 받는다 — 다른 반의 회차는 없는 회차로 본다
        if (expectedGroupId != null && !expectedGroupId.equals(groupId)) {
            throw meetingNotFound();
        }
        StudyGroup group = lockGroup(groupId);
        Study study = study(studyId);
        if (!group.getStudyId().equals(studyId)) {
            throw meetingNotFound();
        }
        // 킥오프 반의 회차는 회차 수정 API 로 고치지 않는다 — 스터디 수정 API 로만
        if (group.isKickoff()) {
            throw meetingNotFound();
        }
        access.assertCanEdit(study, groupId);
        List<StudyMeeting> meetings = studyMeetingRepository.findByStudyGroupIdForUpdate(groupId);
        return new LockedMeeting(
                find(meetings, meetingId),
                new MeetingSchedule(group.getTimezone(), meetings),
                study,
                MeetingSchedule.zoneOf(group.getTimezone()));
    }

    /** 발표 신청은 명부 행이 있어야 한다 — 캡틴 우회 없음. 넣을 명부 행이 없으면 신청할 수 없다. */
    private LockedPresenter lockMeetingForPresenter(Long accountId, Long studyId, Long meetingId) {
        Long groupId =
                studyMeetingRepository
                        .findStudyGroupIdById(meetingId)
                        .orElseThrow(this::meetingNotFound);
        StudyGroup group = lockGroup(groupId);
        Study study = study(studyId);
        if (!group.getStudyId().equals(studyId)) {
            throw meetingNotFound();
        }
        account(accountId);
        StudyParticipant me =
                studyParticipantRepository
                        .findByStudyGroupIdAndAccountIdForUpdate(groupId, accountId)
                        .filter(p -> StudyCaptainGuard.VIEWER_STATUSES.contains(p.getStatus()))
                        .orElseThrow(
                                () -> new BusinessException(ErrorCode.FORBIDDEN, MEMBER_FORBIDDEN));
        List<StudyMeeting> meetings = studyMeetingRepository.findByStudyGroupIdForUpdate(groupId);
        StudyMeeting meeting = find(meetings, meetingId);
        // 끝난 스터디를 진행 중 명부보다 먼저 본다 — 완료한 크루도 「끝난 스터디」 로 알린다(403 이면 화면이 다른 이유로 읽는다).
        // 스케줄러가 명부를 완료로 바꾸기 전 1분 사이 · 명부가 남은 CLOSED 도 여기서 막힌다
        study.assertMeetingsChangeable(Instant.now());
        if (!StudyCaptainGuard.ROSTER_STATUSES.contains(me.getStatus())) {
            throw new BusinessException(ErrorCode.FORBIDDEN, MEMBER_FORBIDDEN);
        }
        return new LockedPresenter(meeting, me.getId());
    }

    // 발표자로 넣을 사람은 그 분반의 활성 참여자여야 한다 — 다른 분반·참여 중단한 사람은 400.
    // 고른 행만 잠그고 읽는다 — 잠금을 기다리는 동안 커밋된 참여 중단을 놓치지 않게 (share 10-18 D7)
    private void assertActiveRoster(Long groupId, Set<Long> participantIds) {
        if (participantIds.isEmpty()) {
            return;
        }
        Set<Long> active =
                studyParticipantRepository
                        .findByIdInAndStudyGroupIdForUpdate(participantIds, groupId)
                        .stream()
                        .filter(p -> StudyCaptainGuard.ROSTER_STATUSES.contains(p.getStatus()))
                        .map(StudyParticipant::getId)
                        .collect(Collectors.toSet());
        if (!active.containsAll(participantIds)) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "이 분반 참여자만 발표자로 고를 수 있습니다.");
        }
    }

    private StudyMeetingListResponse.PresenterView presenter(
            Long participantId,
            Map<Long, StudyParticipant> participantById,
            Map<Long, String> nameByAccount) {
        if (participantId == null) {
            return null;
        }
        StudyParticipant participant = participantById.get(participantId);
        if (participant == null) {
            return new StudyMeetingListResponse.PresenterView(participantId, null, false);
        }
        return new StudyMeetingListResponse.PresenterView(
                participantId,
                nameByAccount.get(participant.getAccountId()),
                StudyCaptainGuard.VIEWER_STATUSES.contains(participant.getStatus()));
    }

    private Map<Long, String> nicknames(List<StudyParticipant> roster) {
        List<Long> accountIds = roster.stream().map(StudyParticipant::getAccountId).toList();
        return accountRepository.findAllById(accountIds).stream()
                .filter(a -> a.getNickname() != null)
                .collect(Collectors.toMap(Account::getId, Account::getNickname));
    }

    private Map<Long, String> discordNicknames(List<StudyParticipant> roster) {
        List<Long> accountIds = roster.stream().map(StudyParticipant::getAccountId).toList();
        return accountRepository.findAllById(accountIds).stream()
                .filter(a -> a.visibleDiscordNickname() != null)
                .collect(Collectors.toMap(Account::getId, Account::visibleDiscordNickname));
    }

    private StudyMeeting find(List<StudyMeeting> meetings, Long meetingId) {
        return meetings.stream()
                .filter(m -> m.getId().equals(meetingId))
                .findFirst()
                .orElseThrow(this::meetingNotFound);
    }

    private StudyGroup lockGroup(Long groupId) {
        return studyGroupRepository
                .findByIdForUpdate(groupId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "분반을 찾을 수 없습니다."));
    }

    // 분반을 안 주면 이 스터디의 내 명부 행이 속한 분반 — 명부에 없는 캡틴은 분반을 골라 와야 한다.
    // WITHDRAWN 행을 건너뛰어 재합류(다른 반) 크루가 구 반 ID 를 받지 않도록 한다. 완료(COMPLETED)는 끝난 스터디의 내 반이다.
    // 네비게이터는 항상 NAVIGATOR_STATUSES 행이 있으므로 orElseThrow 에 도달하지 않는다.
    private Long myGroupId(Long accountId, Long studyId) {
        account(accountId);
        return studyParticipantRepository
                .findFirstByStudyIdAndAccountIdAndStatusIn(
                        studyId, accountId, StudyCaptainGuard.VIEWER_STATUSES)
                .map(StudyParticipant::getStudyGroupId)
                .orElseThrow(
                        () ->
                                studyCaptainGuard.isCaptainOrNavigator(accountId, studyId)
                                        ? new BusinessException(
                                                ErrorCode.INVALID_INPUT, "studyGroupId 를 지정해 주세요.")
                                        : new BusinessException(
                                                ErrorCode.FORBIDDEN, VIEW_FORBIDDEN));
    }

    private void account(Long accountId) {
        if (accountId == null || !accountRepository.existsById(accountId)) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED);
        }
    }

    private Study study(Long studyId) {
        return studyRepository
                .findById(studyId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "스터디를 찾을 수 없습니다."));
    }

    private BusinessException meetingNotFound() {
        return new BusinessException(ErrorCode.NOT_FOUND, "회차를 찾을 수 없습니다.");
    }

    private BusinessException notThisStudy() {
        return new BusinessException(ErrorCode.INVALID_INPUT, "이 스터디의 분반이 아닙니다.");
    }

    private BusinessException groupNotFound() {
        return new BusinessException(ErrorCode.NOT_FOUND, "분반을 찾을 수 없습니다.");
    }

    /**
     * 회차 쓰기 · 규칙의 권한 — 사이트는 그 스터디를 만든 캡틴 · 그 분반 네비게이터({@link
     * StudyCaptainGuard#assertCanEditGroup}), 백오피스는 컨트롤러의 {@code @RequireAdmin} 이 이미 봤다. 다른 스터디의 반일
     * 때 던질 예외도 관객마다 다르다 — 사이트는 회차 추가 · 규칙 400 · 수정 · 삭제 404, 백오피스는 모두 404 (기존 백오피스 목록 · 킥오프와 같다).
     */
    private interface EditAccess {
        void assertCanEdit(Study study, Long groupId);

        Supplier<BusinessException> wrongStudy();
    }

    private EditAccess site(
            Long accountId, String forbidden, Supplier<BusinessException> wrongStudy) {
        return new EditAccess() {
            @Override
            public void assertCanEdit(Study study, Long groupId) {
                studyCaptainGuard.assertCanEditGroup(
                        accountId, study.getOwnerCaptainId(), groupId, forbidden);
            }

            @Override
            public Supplier<BusinessException> wrongStudy() {
                return wrongStudy;
            }
        };
    }

    private final EditAccess adminAccess =
            new EditAccess() {
                @Override
                public void assertCanEdit(Study study, Long groupId) {}

                @Override
                public Supplier<BusinessException> wrongStudy() {
                    return StudyMeetingService.this::groupNotFound;
                }
            };

    private record LockedMeeting(
            StudyMeeting meeting, MeetingSchedule schedule, Study study, ZoneId zone) {}

    private record LockedPresenter(StudyMeeting meeting, Long participantId) {}
}
