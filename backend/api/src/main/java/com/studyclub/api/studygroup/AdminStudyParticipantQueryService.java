package com.studyclub.api.studygroup;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.account.Account;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.SystemRole;
import com.studyclub.domain.application.ApplicationDay;
import com.studyclub.domain.application.StudyApplication;
import com.studyclub.domain.application.StudyApplicationRepository;
import com.studyclub.domain.participant.ParticipantRole;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.study.MeetingSchedule;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyGroup;
import com.studyclub.domain.study.StudyGroupRepository;
import com.studyclub.domain.study.StudyRecruitment;
import com.studyclub.domain.study.StudyRecruitmentRepository;
import com.studyclub.domain.study.StudyRepository;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** 백오피스 참여 명단 조회 (specs/study-group/spec.md 「참여 명단」). */
@Service
public class AdminStudyParticipantQueryService {

    private static final DateTimeFormatter HH_MM = DateTimeFormatter.ofPattern("HH:mm");

    /**
     * 기본 명단 — 참여 중이거나 완료한 행. 인원(participantCount)도 이 상태만 센다. 끝난 스터디는 크루가 완료로 넘어가 완료자가 명단과 인원이 된다.
     */
    private static final List<ParticipantStatus> CURRENT_STATUSES =
            List.of(ParticipantStatus.ACTIVE, ParticipantStatus.COMPLETED);

    /** includeLeft — 하차(WITHDRAWN)까지. 탈퇴(DELETED)는 늘 뺀다. */
    private static final List<ParticipantStatus> WITH_LEFT_STATUSES =
            List.of(
                    ParticipantStatus.ACTIVE,
                    ParticipantStatus.COMPLETED,
                    ParticipantStatus.WITHDRAWN);

    private final StudyRepository studyRepository;
    private final StudyGroupRepository studyGroupRepository;
    private final StudyParticipantRepository studyParticipantRepository;
    private final StudyRecruitmentRepository studyRecruitmentRepository;
    private final AccountRepository accountRepository;
    private final StudyGroupDeletability studyGroupDeletability;
    private final StudyApplicationRepository studyApplicationRepository;
    private final ObjectMapper objectMapper;

    public AdminStudyParticipantQueryService(
            StudyRepository studyRepository,
            StudyGroupRepository studyGroupRepository,
            StudyParticipantRepository studyParticipantRepository,
            StudyRecruitmentRepository studyRecruitmentRepository,
            AccountRepository accountRepository,
            StudyGroupDeletability studyGroupDeletability,
            StudyApplicationRepository studyApplicationRepository,
            ObjectMapper objectMapper) {
        this.studyRepository = studyRepository;
        this.studyGroupRepository = studyGroupRepository;
        this.studyParticipantRepository = studyParticipantRepository;
        this.studyRecruitmentRepository = studyRecruitmentRepository;
        this.accountRepository = accountRepository;
        this.studyGroupDeletability = studyGroupDeletability;
        this.studyApplicationRepository = studyApplicationRepository;
        this.objectMapper = objectMapper;
    }

    /**
     * 그 스터디의 명부. 정렬은 캡틴 → 네비게이터 → 반 이름 → 닉네임.
     *
     * @throws BusinessException NOT_FOUND — 없는 스터디
     */
    @Transactional(readOnly = true)
    public StudyParticipantsResponse list(Long studyId, boolean includeLeft) {
        Study study =
                studyRepository
                        .findById(studyId)
                        .orElseThrow(
                                () ->
                                        new BusinessException(
                                                ErrorCode.NOT_FOUND, "스터디를 찾을 수 없습니다."));

        // 킥오프 반(GROUP_TYPE = KICKOFF)은 크루를 배정하는 반이 아니라 명부에서 뺀다.
        // 만든 순서 — 일반 반 중 첫 반이 기본 반이다 (반 삭제의 findFirstByStudyIdAndGroupTypeOrderByIdAsc(REGULAR) 와
        // 같은 기준)
        List<StudyGroup> groups =
                studyGroupRepository.findByStudyId(studyId).stream()
                        .filter(g -> !g.isKickoff())
                        .sorted(Comparator.comparing(StudyGroup::getId))
                        .toList();
        Long defaultGroupId = groups.isEmpty() ? null : groups.getFirst().getId();
        // 반 삭제와 같은 판정 — 반은 스터디마다 몇 개라 반마다 센다
        List<StudyParticipantsResponse.Group> groupResponses =
                groups.stream().map(g -> toGroup(g, defaultGroupId)).toList();

        List<StudyParticipant> rows =
                studyParticipantRepository.findByStudyIdAndStatusIn(
                        studyId, includeLeft ? WITH_LEFT_STATUSES : CURRENT_STATUSES);
        int participantCount =
                (int) rows.stream().filter(p -> CURRENT_STATUSES.contains(p.getStatus())).count();
        Map<Long, Account> accounts =
                accountRepository
                        .findAllById(rows.stream().map(StudyParticipant::getAccountId).toList())
                        .stream()
                        .collect(Collectors.toMap(Account::getId, Function.identity()));
        Map<Long, List<String>> availableDays = availableDaysOf(studyId, accounts.keySet());
        Map<Long, String> groupNames =
                groups.stream().collect(Collectors.toMap(StudyGroup::getId, StudyGroup::getName));

        List<StudyParticipantsResponse.Participant> participants =
                rows.stream()
                        .map(
                                p ->
                                        toParticipant(
                                                p,
                                                accounts.get(p.getAccountId()),
                                                availableDays.getOrDefault(
                                                        p.getAccountId(), List.of()),
                                                study))
                        .sorted(
                                Comparator.comparing(
                                                (StudyParticipantsResponse.Participant p) ->
                                                        !p.captain())
                                        .thenComparing(
                                                p -> p.participantRole() != ParticipantRole.LEADER)
                                        .thenComparing(
                                                p -> groupNames.get(p.groupId()),
                                                Comparator.nullsLast(Comparator.naturalOrder()))
                                        .thenComparing(
                                                StudyParticipantsResponse.Participant::nickname,
                                                Comparator.nullsLast(Comparator.naturalOrder())))
                        .toList();

        // 정원은 스터디 상세와 같은 「최신 모집 회차」(ID 최대)
        Integer recruitmentCapacity =
                studyRecruitmentRepository
                        .findFirstByStudyIdOrderByIdDesc(studyId)
                        .map(StudyRecruitment::getRecruitmentCapacity)
                        .orElse(null);

        // 담당 캡틴은 명부에 없을 수 있다 — 계정을 따로 읽는다. 탈퇴로 계정이 없으면 null
        OwnerCaptainResponse.OwnerCaptain ownerCaptain =
                study.getOwnerCaptainId() == null
                        ? null
                        : accountRepository
                                .findById(study.getOwnerCaptainId())
                                .map(
                                        a ->
                                                new OwnerCaptainResponse.OwnerCaptain(
                                                        a.getId(), a.getNickname()))
                                .orElse(null);

        return new StudyParticipantsResponse(
                studyId,
                participantCount,
                recruitmentCapacity,
                ownerCaptain,
                captainCandidates(),
                groupResponses,
                participants);
    }

    private List<StudyParticipantsResponse.CaptainCandidate> captainCandidates() {
        return accountRepository.findBySystemRole(SystemRole.ADMIN).stream()
                .map(
                        a ->
                                new StudyParticipantsResponse.CaptainCandidate(
                                        a.getId(),
                                        a.getNickname(),
                                        a.getOnboardingCompletedAt() != null))
                .sorted(Comparator.comparing(StudyParticipantsResponse.CaptainCandidate::nickname))
                .toList();
    }

    /** 계정별 이 스터디 신청서의 참여 가능 요일 — 여러 모집 회차에 냈으면 나중 신청서. */
    private Map<Long, List<String>> availableDaysOf(Long studyId, Set<Long> accountIds) {
        Map<Long, List<String>> days = new HashMap<>();
        if (accountIds.isEmpty()) {
            return days;
        }
        for (StudyApplication application :
                studyApplicationRepository.findByStudyIdAndAccountIdInOrderByIdDesc(
                        studyId, accountIds)) {
            days.computeIfAbsent(
                    application.getAccountId(), id -> daysOf(application.getFormAnswer()));
        }
        return days;
    }

    private StudyParticipantsResponse.Group toGroup(StudyGroup g, Long defaultGroupId) {
        ZoneId zone = MeetingSchedule.zoneOf(g.getTimezone());
        return new StudyParticipantsResponse.Group(
                g.getId(),
                g.getName(),
                g.getId().equals(defaultGroupId),
                studyGroupDeletability.canDelete(g.getId(), defaultGroupId),
                inWeekOrder(g.getDaysOfWeek() == null ? List.of() : g.getDaysOfWeek()),
                g.getStartAt() == null ? null : g.getStartAt().atZone(zone).format(HH_MM),
                zone.getId());
    }

    /** 요일 키를 월 → 일 순서로. 반 요일은 보낸 순서대로 저장된다. */
    private static List<String> inWeekOrder(List<String> days) {
        return Arrays.stream(ApplicationDay.values())
                .map(ApplicationDay::key)
                .filter(days::contains)
                .toList();
    }

    /** {@code FORM_ANSWER.availableDays} — 아는 요일 키만, 월 → 일 순서로. 읽을 수 없으면 빈 목록. */
    private List<String> daysOf(String formAnswer) {
        try {
            JsonNode node = objectMapper.readTree(formAnswer);
            if (node.isTextual()) {
                node = objectMapper.readTree(node.asText());
            }
            JsonNode raw = node.get("availableDays");
            if (raw == null || !raw.isArray()) {
                return List.of();
            }
            Set<String> picked = new HashSet<>();
            raw.forEach(d -> picked.add(d.asText()));
            return Arrays.stream(ApplicationDay.values())
                    .map(ApplicationDay::key)
                    .filter(picked::contains)
                    .toList();
        } catch (JacksonException e) {
            return List.of();
        }
    }

    private static StudyParticipantsResponse.Participant toParticipant(
            StudyParticipant p, Account account, List<String> availableDays, Study study) {
        return new StudyParticipantsResponse.Participant(
                p.getId(),
                p.getAccountId(),
                account != null ? account.getNickname() : null,
                account != null ? account.getDiscordNickname() : null,
                account != null ? account.getRegionGroup() : null,
                account != null ? account.getTimeZone() : null,
                availableDays,
                p.getStudyGroupId(),
                p.getParticipantRole(),
                p.getStatus(),
                study.isOwnedBy(p.getAccountId()),
                p.getJoinedAt());
    }
}
