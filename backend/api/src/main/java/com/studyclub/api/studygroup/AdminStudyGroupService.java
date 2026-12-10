package com.studyclub.api.studygroup;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.common.event.EventMeta;
import com.studyclub.domain.attendance.StudyAttendanceRepository;
import com.studyclub.domain.study.MeetingSchedule;
import com.studyclub.domain.study.MeetingSnapshot;
import com.studyclub.domain.study.MeetingType;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyGroup;
import com.studyclub.domain.study.StudyGroupRepository;
import com.studyclub.domain.study.StudyMeeting;
import com.studyclub.domain.study.StudyMeetingRepository;
import com.studyclub.domain.study.StudyMeetingsAdded;
import com.studyclub.domain.study.StudyMeetingsRescheduled;
import com.studyclub.domain.study.StudyRepository;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 백오피스의 반 — 캡틴이 스터디에 반을 만든다 (specs/study-group/spec.md). */
@Service
public class AdminStudyGroupService {

    private static final String DUPLICATE_NAME = "같은 이름의 반이 이미 있습니다.";
    private static final DateTimeFormatter HH_MM = DateTimeFormatter.ofPattern("HH:mm");

    private final StudyRepository studyRepository;
    private final StudyGroupRepository studyGroupRepository;
    private final StudyMeetingRepository studyMeetingRepository;
    private final StudyAttendanceRepository studyAttendanceRepository;
    private final StudyGroupDeletability studyGroupDeletability;
    private final ApplicationEventPublisher eventPublisher;

    public AdminStudyGroupService(
            StudyRepository studyRepository,
            StudyGroupRepository studyGroupRepository,
            StudyMeetingRepository studyMeetingRepository,
            StudyAttendanceRepository studyAttendanceRepository,
            StudyGroupDeletability studyGroupDeletability,
            ApplicationEventPublisher eventPublisher) {
        this.studyRepository = studyRepository;
        this.studyGroupRepository = studyGroupRepository;
        this.studyMeetingRepository = studyMeetingRepository;
        this.studyAttendanceRepository = studyAttendanceRepository;
        this.studyGroupDeletability = studyGroupDeletability;
        this.eventPublisher = eventPublisher;
    }

    /**
     * 반 제목·요일·시간대를 바꾼다. 보낸 필드만 반영한다. 이름이 같은 스터디 안에 이미 있으면 409. {@code moveUpcomingMeetings} 면 시작 전
     * 회차도 새 시간대·시각으로 옮긴다.
     */
    @Transactional
    public StudyGroupUpdateResponse update(
            Long studyId, Long groupId, StudyGroupUpdateRequest request) {
        // 회차를 옮기면 회차 API 와 같은 순서로 잠근다 — 분반 먼저, 트랜잭션의 첫 조회로
        StudyGroup group =
                studyGroupRepository
                        .findByIdForUpdate(groupId)
                        .filter(g -> g.getStudyId().equals(studyId))
                        .orElseThrow(
                                () -> new BusinessException(ErrorCode.NOT_FOUND, "반을 찾을 수 없습니다."));
        if (request.name() != null) {
            // 엔티티를 바꾸기 전에 확인한다 — 먼저 바꾸면 조회 직전 자동 flush 가 제약 위반을 500 으로 낸다
            String name = StudyGroup.normalizeName(request.name());
            // 이름 변경 없이 그대로면 중복 확인을 건너뛴다
            if (!name.equalsIgnoreCase(group.getName())
                    && studyGroupRepository.existsByStudyIdAndNameIgnoreCase(studyId, name)) {
                throw new BusinessException(ErrorCode.CONFLICT, DUPLICATE_NAME);
            }
            group.changeName(name);
            try {
                studyGroupRepository.flush();
            } catch (DataIntegrityViolationException e) {
                // 확인과 저장 사이에 다른 요청이 같은 이름을 먼저 넣은 경우의 마지막 방어선 (uk_study_group_study_name)
                throw new BusinessException(ErrorCode.CONFLICT, DUPLICATE_NAME);
            }
        }
        if (request.daysOfWeek() != null) group.changeDaysOfWeek(request.daysOfWeek());
        ZoneId oldZone = MeetingSchedule.zoneOf(group.getTimezone());

        // timezone 과 startTime 은 서로 영향을 주므로 함께 처리한다. null 이면 바꾸지 않는다.
        // timezone 만 바뀌고 startTime 이 없으면 벽시계 시각을 유지한 채 Instant 를 재계산한다.
        if (request.timezone() != null) {
            if (request.startTime() == null
                    && group.getStartAt() != null
                    && group.getTimezone() != null) {
                String wall = group.getStartAt().atZone(oldZone).format(HH_MM);
                group.changeStartAt(
                        LocalTime.parse(wall, HH_MM)
                                .atDate(LocalDate.EPOCH)
                                .atZone(MeetingSchedule.zoneOf(request.timezone()))
                                .toInstant());
            }
            group.changeTimezone(request.timezone());
        }
        if (request.startTime() != null) {
            // timezone 이 없으면 MeetingSchedule.zoneOf 의 기본값(Asia/Seoul)으로 저장한다 — 회차 조회와 같은 규칙
            group.changeStartAt(
                    LocalTime.parse(request.startTime(), HH_MM)
                            .atDate(LocalDate.EPOCH)
                            .atZone(MeetingSchedule.zoneOf(group.getTimezone()))
                            .toInstant());
        }
        if (request.moveUpcomingMeetings()
                && (request.timezone() != null || request.startTime() != null)) {
            moveUpcomingMeetings(study(studyId), group, oldZone, request.startTime());
        }

        String startTime =
                group.getStartAt() == null || group.getTimezone() == null
                        ? null
                        : group.getStartAt()
                                .atZone(MeetingSchedule.zoneOf(group.getTimezone()))
                                .format(HH_MM);
        return new StudyGroupUpdateResponse(
                group.getId(),
                group.getName(),
                group.getDaysOfWeek(),
                startTime,
                group.getTimezone());
    }

    /**
     * 시작 전 회차를 반의 새 시간대로 옮긴다. 날짜는 옛 시간대의 현지 날짜를 그대로 두고, 시각은 새 {@code startTime} 이 있으면 그것, 없으면 회차마다의
     * 벽시계 시각이다. 시작한 회차는 출석이 있을 수 있어 두고, 옮긴 결과가 지난 시각이거나 다른 회차와 같은 날이면 전부 되돌린다(400 · 409). 시각이 바뀌는
     * 회차가 없으면 아무것도 하지 않는다 — 끝난 스터디라도 반 시각은 바뀐다. 있으면 끝난 스터디는 옮기지 않고(409), 시각이 바뀌는 회차가 종료일과 같거나 뒤로 가도
     * 전부 되돌린다(400).
     */
    private void moveUpcomingMeetings(
            Study study, StudyGroup group, ZoneId oldZone, String startTime) {
        // 디스코드 출석이 같은 잠금으로 회차를 시작시킨다 — 잠근 뒤에 시작 여부를 판정한다
        List<StudyMeeting> meetings =
                studyMeetingRepository.findByStudyGroupIdForUpdate(group.getId());
        Instant now = Instant.now();
        ZoneId newZone = MeetingSchedule.zoneOf(group.getTimezone());
        List<StudyMeeting> moved = new ArrayList<>();
        List<Instant> targets = new ArrayList<>();
        List<Instant> changedTimes = new ArrayList<>();
        for (StudyMeeting meeting : meetings) {
            if (meeting.isStarted(now)) continue;
            LocalDateTime wall = meeting.getScheduledAt().atZone(oldZone).toLocalDateTime();
            if (startTime != null) wall = wall.with(LocalTime.parse(startTime, HH_MM));
            // 서머타임으로 겹치는 시각은 앞쪽, 없는 시각은 뒤로 민다 — 반 시각 저장(atZone)과 같은 규칙
            Instant target = wall.atZone(newZone).toInstant();
            moved.add(meeting);
            targets.add(target);
            // 회차 수정과 같다 — 시각이 그대로인 회차는 종료일을 보지 않는다
            if (meeting.movesTo(target)) changedTimes.add(target);
        }
        if (changedTimes.isEmpty()) return;
        study.assertMeetingsChangeable(now);
        // 종료일은 바뀔 시각으로 회차를 하나도 옮기기 전에 본다
        study.assertMeetingsBeforeEnd(changedTimes, newZone);
        List<Long> changedIds = new ArrayList<>();
        for (int i = 0; i < moved.size(); i++) {
            if (moved.get(i).movesTo(targets.get(i))) changedIds.add(moved.get(i).getId());
            moved.get(i).reschedule(targets.get(i), moved.get(i).getTitle(), now);
        }
        MeetingSchedule schedule = new MeetingSchedule(group.getTimezone(), meetings);
        for (StudyMeeting meeting : moved) {
            schedule.checkReschedule(meeting, meeting.getScheduledAt());
        }
        publishRescheduled(study.getId(), group.getId(), meetings, changedIds);
    }

    /** 일시가 실제로 바뀐 미래 회차가 있으면 이벤트 1건 (웹 알림 N09). 번호는 바뀐 뒤 순서 기준이다. */
    private void publishRescheduled(
            Long studyId, Long groupId, List<StudyMeeting> meetings, List<Long> changedIds) {
        if (changedIds.isEmpty()) {
            return;
        }
        List<StudyMeeting> ordered =
                meetings.stream()
                        .sorted(Comparator.comparing(StudyMeeting::getScheduledAt))
                        .toList();
        eventPublisher.publishEvent(
                new StudyMeetingsRescheduled(
                        EventMeta.now(actorIdOrNull()),
                        studyId,
                        groupId,
                        MeetingSnapshot.of(ordered, changedIds)));
    }

    private static Long actorIdOrNull() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        return authentication != null && authentication.getPrincipal() instanceof Long id
                ? id
                : null;
    }

    /**
     * 반을 지운다. 기본 반(스터디의 첫 반)은 명부가 비어 있어도 409 — 신청자가 들어가는 반이다. 탈퇴(DELETED) 밖의 명부 행이 하나라도 있으면 409 —
     * 수료 · 참여 중단 크루의 반 기록이 끊기지 않게. 명부가 비어도 탈퇴 회원 밖의 출석 행이 남았으면 409 — 반을 옮긴 크루의 지난 출석은 옛 반에 남는다. 회차와
     * 탈퇴 회원의 출석 행만 함께 지운다.
     */
    @Transactional
    public void delete(Long studyId, Long groupId) {
        studyGroupRepository
                .findById(groupId)
                .filter(g -> g.getStudyId().equals(studyId))
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "반을 찾을 수 없습니다."));
        Long defaultGroupId =
                studyGroupRepository
                        .findFirstByStudyIdOrderByIdAsc(studyId)
                        .map(StudyGroup::getId)
                        .orElse(null);
        // 참여 명단 groups[].canDelete 와 같은 판정 — 버튼과 삭제가 어긋나지 않게
        studyGroupDeletability
                .blocker(groupId, defaultGroupId)
                .ifPresent(
                        blocker -> {
                            throw switch (blocker) {
                                case DEFAULT_GROUP ->
                                        new BusinessException(
                                                ErrorCode.DEFAULT_GROUP_NOT_DELETABLE,
                                                "기본 반은 삭제할 수 없습니다.");
                                case ROSTER ->
                                        new BusinessException(
                                                ErrorCode.GROUP_NOT_EMPTY,
                                                "소속 크루가 있어 반을 삭제할 수 없습니다.");
                                case ATTENDANCE ->
                                        new BusinessException(
                                                ErrorCode.GROUP_NOT_EMPTY,
                                                "출석 기록이 남아 있어 반을 삭제할 수 없습니다.");
                            };
                        });
        studyAttendanceRepository.deleteByStudyGroupId(groupId);
        studyMeetingRepository.deleteByStudyGroupIdIn(List.of(groupId));
        studyGroupRepository.deleteById(groupId);
    }

    /**
     * 반의 킥오프(0회차)를 정하거나 옮긴다 (specs/study-meeting/spec.md 결정 11). 없으면 만들고, 있으면 일자만 바꾼다. 지난 시각도 받는다 —
     * 이미 운영 중인 반의 킥오프를 나중에 적는다. 출석 행은 깔지 않는다 — 킥오프는 기록이 없으면 빈 칸이고, 디스코드 출석·출석부 저장이 행을 만든다.
     */
    @Transactional
    public void setKickoff(Long studyId, Long groupId, Instant scheduledAt) {
        // 회차 API 와 같은 순서로 잠근다 — 분반 먼저, 트랜잭션의 첫 조회로
        StudyGroup group =
                studyGroupRepository
                        .findByIdForUpdate(groupId)
                        .filter(g -> g.getStudyId().equals(studyId))
                        .orElseThrow(
                                () -> new BusinessException(ErrorCode.NOT_FOUND, "반을 찾을 수 없습니다."));
        Study study = study(studyId);
        // 킥오프도 회차다 — 끝난 스터디는 지난 날로 적는 것도 막고, 종료일과 같거나 뒤로는 잡지 않는다
        study.assertMeetingsChangeable(Instant.now());
        study.assertMeetingsBeforeEnd(
                List.of(scheduledAt), MeetingSchedule.zoneOf(group.getTimezone()));
        // 옮길 때만 회차 행을 잠근다 — 디스코드가 같은 킥오프를 시작시키며 쓴 시작 시각을 옛 값으로 덮지 않게. 처음 만들 때는 잠그지 않는다: 회차 없는 두
        // 반이 같은 gap 을 잡고 서로의 INSERT 를 기다리다 교착한다 (회차 추가와 같은 이유)
        List<StudyMeeting> meetings =
                studyMeetingRepository.existsByStudyGroupIdAndMeetingType(
                                groupId, MeetingType.KICKOFF)
                        ? studyMeetingRepository.findByStudyGroupIdForUpdate(groupId)
                        : studyMeetingRepository.findByStudyGroupIdOrderByScheduledAt(groupId);
        StudyMeeting kickoff =
                meetings.stream().filter(StudyMeeting::isKickoff).findFirst().orElse(null);
        new MeetingSchedule(group.getTimezone(), meetings).checkKickoff(kickoff, scheduledAt);
        Instant now = Instant.now();
        if (kickoff == null) {
            StudyMeeting created =
                    studyMeetingRepository.save(StudyMeeting.kickoff(groupId, scheduledAt));
            if (created.getScheduledAt().isAfter(now)) {
                List<StudyMeeting> all =
                        studyMeetingRepository.findByStudyGroupIdOrderByScheduledAt(groupId);
                eventPublisher.publishEvent(
                        new StudyMeetingsAdded(
                                EventMeta.now(actorIdOrNull()),
                                studyId,
                                groupId,
                                MeetingSnapshot.of(all, List.of(created.getId()))));
            }
        } else {
            Instant previousAt = kickoff.getScheduledAt();
            boolean wasUpcoming = kickoff.isNotStarted() && previousAt.isAfter(now);
            kickoff.rescheduleKickoff(scheduledAt);
            if (wasUpcoming
                    && !kickoff.getScheduledAt().equals(previousAt)
                    && kickoff.getScheduledAt().isAfter(now)) {
                publishRescheduled(studyId, groupId, meetings, List.of(kickoff.getId()));
            }
        }
    }

    /** 제목만으로 반을 만든다. 회차·출석은 만들지 않는다 — 회차는 회차 추가 API 로만 생긴다. */
    @Transactional
    public StudyGroupCreateResponse create(Long studyId, StudyGroupCreateRequest request) {
        if (!studyRepository.existsById(studyId)) {
            throw new BusinessException(ErrorCode.NOT_FOUND, "스터디를 찾을 수 없습니다.");
        }
        StudyGroup group = StudyGroup.create(studyId, request.name());
        if (studyGroupRepository.existsByStudyIdAndNameIgnoreCase(studyId, group.getName())) {
            throw new BusinessException(ErrorCode.CONFLICT, DUPLICATE_NAME);
        }
        try {
            studyGroupRepository.saveAndFlush(group);
        } catch (DataIntegrityViolationException e) {
            // 확인과 저장 사이에 다른 요청이 같은 이름을 먼저 넣은 경우의 마지막 방어선 (uk_study_group_study_name)
            throw new BusinessException(ErrorCode.CONFLICT, DUPLICATE_NAME);
        }
        return new StudyGroupCreateResponse(group.getId(), group.getName());
    }

    private Study study(Long studyId) {
        return studyRepository
                .findById(studyId)
                .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND, "스터디를 찾을 수 없습니다."));
    }
}
