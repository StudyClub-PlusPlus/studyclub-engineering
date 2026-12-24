package com.studyclub.api.attendance;

import com.studyclub.api.application.ApplicationFormQuestionReader;
import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.account.Account;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.application.ApplicationFormQuestion;
import com.studyclub.domain.application.StudyApplication;
import com.studyclub.domain.application.StudyApplicationRepository;
import com.studyclub.domain.attendance.StudyAttendance;
import com.studyclub.domain.attendance.StudyAttendanceRepository;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.study.GroupType;
import com.studyclub.domain.study.MeetingSchedule;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyGroup;
import com.studyclub.domain.study.StudyGroupRepository;
import com.studyclub.domain.study.StudyMeeting;
import com.studyclub.domain.study.StudyMeetingRepository;
import com.studyclub.domain.study.StudyRepository;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Service
public class AttendanceService {

    private static final Logger log = LoggerFactory.getLogger(AttendanceService.class);
    // WITHDRAWN(중도 하차)은 계정이 멀쩡히 남아 있어 닉네임이 정상 조회된다. 이 기본값은 계정 조회
    // 자체가 실패할 때만 쓰인다 — 즉 DELETED(회원 탈퇴)인 참가자.
    private static final String DELETED_ACCOUNT_NICKNAME = "탈퇴한 회원";

    /** 기본 명단({@code includeWithdrawn=false}) — 참여 중과 완료. 끝난 스터디의 출석부가 비지 않게 완료자를 넣는다. */
    private static final Set<ParticipantStatus> DEFAULT_ROSTER_STATUSES =
            Set.of(ParticipantStatus.ACTIVE, ParticipantStatus.COMPLETED);

    private final StudyRepository studyRepository;
    private final StudyGroupRepository studyGroupRepository;
    private final StudyParticipantRepository studyParticipantRepository;
    private final StudyMeetingRepository studyMeetingRepository;
    private final StudyAttendanceRepository studyAttendanceRepository;
    private final AccountRepository accountRepository;
    private final StudyApplicationRepository studyApplicationRepository;
    private final ApplicationFormQuestionReader formQuestionReader;
    private final ObjectMapper objectMapper;

    public AttendanceService(
            StudyRepository studyRepository,
            StudyGroupRepository studyGroupRepository,
            StudyParticipantRepository studyParticipantRepository,
            StudyMeetingRepository studyMeetingRepository,
            StudyAttendanceRepository studyAttendanceRepository,
            AccountRepository accountRepository,
            StudyApplicationRepository studyApplicationRepository,
            ApplicationFormQuestionReader formQuestionReader,
            ObjectMapper objectMapper) {
        this.studyRepository = studyRepository;
        this.studyGroupRepository = studyGroupRepository;
        this.studyParticipantRepository = studyParticipantRepository;
        this.studyMeetingRepository = studyMeetingRepository;
        this.studyAttendanceRepository = studyAttendanceRepository;
        this.accountRepository = accountRepository;
        this.studyApplicationRepository = studyApplicationRepository;
        this.formQuestionReader = formQuestionReader;
        this.objectMapper = objectMapper;
    }

    /**
     * 서버 별명(이름/직군/지역)은 동의 문구상 참여 중이거나 완주한 스터디 화면에만 보인다. 사용자 사이트 명단에서는 참여를 중단한 사람의 값을 비운다(중단 기록 행은
     * 그대로). 운영진용 명단({@code adminView})은 기존 정책대로 내려준다.
     */
    private static String discordNicknameFor(
            StudyParticipant participant, Map<Long, String> discordNicknames, boolean adminView) {
        if (!adminView && !DEFAULT_ROSTER_STATUSES.contains(participant.getStatus())) {
            return null;
        }
        return discordNicknames.get(participant.getAccountId());
    }

    @Transactional(readOnly = true)
    public AttendanceResponse getAttendances(
            Long studyId,
            Long studyGroupId,
            Long meetingId,
            boolean includeWithdrawn,
            boolean adminView) {
        var study =
                studyRepository
                        .findById(studyId)
                        .orElseThrow(
                                () -> {
                                    log.error("Study not found: studyId={}", studyId);
                                    return new BusinessException(ErrorCode.NOT_FOUND);
                                });

        var group =
                studyGroupRepository
                        .findById(studyGroupId)
                        .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
        if (!studyId.equals(group.getStudyId())) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "studyGroupId가 이 스터디에 속하지 않습니다.");
        }

        List<StudyParticipant> allParticipants =
                studyParticipantRepository.findByStudyGroupId(studyGroupId);
        List<StudyParticipant> participants =
                includeWithdrawn
                        ? allParticipants
                        : allParticipants.stream()
                                .filter(p -> DEFAULT_ROSTER_STATUSES.contains(p.getStatus()))
                                .toList();
        // 율(rate) · 회차 수는 이 반의 회차로만 센다 — 킥오프는 출석률에서 뺀다 (study-meeting 스펙 결정 11)
        List<StudyMeeting> allMeetings =
                studyMeetingRepository.findByStudyGroupIdOrderByScheduledAt(studyGroupId);
        // 출석부 칸은 킥오프를 맨 앞에 더한다 — 크루는 킥오프 반에 없으므로 이 반 출석부에서 킥오프 출석을 보고 적는다.
        // 킥오프는 킥오프 반의 SCHEDULED_AT 순 첫 회차 (회차 목록 API 와 같은 기준)
        List<StudyMeeting> rosterMeetings = new ArrayList<>();
        if (!group.isKickoff()) {
            studyGroupRepository
                    .findByStudyIdAndGroupType(studyId, GroupType.KICKOFF)
                    .flatMap(
                            kg ->
                                    studyMeetingRepository
                                            .findByStudyGroupIdOrderByScheduledAt(kg.getId())
                                            .stream()
                                            .findFirst())
                    .ifPresent(rosterMeetings::add);
        }
        rosterMeetings.addAll(allMeetings);

        // meetingId가 주어지면 검증 후 응답 범위를 좁힌다; 율(rate) 계산은 항상 그룹 전체 기준
        List<StudyMeeting> meetings;
        if (meetingId != null) {
            meetings = rosterMeetings.stream().filter(m -> meetingId.equals(m.getId())).toList();
            if (meetings.isEmpty()) {
                throw new BusinessException(ErrorCode.NOT_FOUND);
            }
        } else {
            meetings = rosterMeetings;
        }

        List<Long> meetingIds = rosterMeetings.stream().map(StudyMeeting::getId).toList();
        List<StudyAttendance> allAttendances =
                meetingIds.isEmpty()
                        ? List.of()
                        : studyAttendanceRepository.findByStudyMeetingIdIn(meetingIds);

        // accountId → meetingId → attendance (matrix + 율 계산 공용)
        Map<Long, Map<Long, StudyAttendance>> accountIdToAttendanceMap =
                allAttendances.stream()
                        .collect(
                                Collectors.groupingBy(
                                        StudyAttendance::getAccountId,
                                        Collectors.toMap(
                                                StudyAttendance::getStudyMeetingId, a -> a)));

        Set<Long> accountIds =
                participants.stream()
                        .map(StudyParticipant::getAccountId)
                        .collect(Collectors.toSet());
        List<Account> accounts = accountRepository.findAllById(accountIds);
        Map<Long, String> nicknames =
                accounts.stream().collect(Collectors.toMap(Account::getId, Account::getNickname));
        Map<Long, String> discordNicknames =
                accounts.stream()
                        .filter(a -> a.visibleDiscordNickname() != null)
                        .collect(Collectors.toMap(Account::getId, Account::visibleDiscordNickname));

        // 클럽 기수 여부 — rosterAnswers · 회차 date 를 붙이기 위해 판정
        boolean isClub = studyRepository.isClub(study.getId());
        // 클럽 기수의 시작 전 날(시작이 12/15 면 12/1~14)은 입력을 막는 칸이고 출석률에서 뺀다 (specs/club-cohort/spec.md 「날마다
        // 회차」)
        Instant cohortStartAt = isClub ? study.getStartAt() : null;
        List<StudyMeeting> rateMeetings =
                allMeetings.stream().filter(m -> !m.isBeforeCohortStart(cohortStartAt)).toList();
        List<String> rosterQuestionIds = isClub ? rosterQuestionIdsOf(study) : List.of();
        Map<Long, List<String>> rosterAnswers =
                rosterAnswersOf(study, rosterQuestionIds, accountIds);

        Instant now = Instant.now();
        double totalNumerator = 0;
        long totalDenominator = 0;

        List<AttendanceResponse.ParticipantAttendance> participantAttendances = new ArrayList<>();
        for (StudyParticipant p : participants) {
            Map<Long, StudyAttendance> meetingIdToAttendance =
                    accountIdToAttendanceMap.getOrDefault(p.getAccountId(), Map.of());

            List<AttendanceResponse.AttendanceEntry> participantAttendancePerMeeting =
                    meetings.stream()
                            .map(
                                    m -> {
                                        StudyAttendance att = meetingIdToAttendance.get(m.getId());
                                        return new AttendanceResponse.AttendanceEntry(
                                                m.getId(),
                                                att != null ? att.getStatus().name() : null);
                                    })
                            .toList();

            double[] numeratorDenominatorPair =
                    AttendanceRateCalculator.components(
                            p, rateMeetings, meetingIdToAttendance, now);
            if (numeratorDenominatorPair[1] > 0) {
                totalNumerator += numeratorDenominatorPair[0];
                totalDenominator += (long) numeratorDenominatorPair[1];
            }

            boolean captain = study.isOwnedBy(p.getAccountId());

            participantAttendances.add(
                    new AttendanceResponse.ParticipantAttendance(
                            p.getId(),
                            nicknames.getOrDefault(p.getAccountId(), DELETED_ACCOUNT_NICKNAME),
                            discordNicknameFor(p, discordNicknames, adminView),
                            p.getParticipantRole().name(),
                            captain,
                            p.getStatus().name(),
                            p.getLeftAt(),
                            participantAttendancePerMeeting,
                            AttendanceRateCalculator.rate(numeratorDenominatorPair),
                            rosterAnswers.getOrDefault(
                                    p.getAccountId(), emptyAnswers(rosterQuestionIds.size()))));
        }

        Double avgRate = totalDenominator == 0 ? null : totalNumerator / totalDenominator;

        List<AttendanceResponse.MeetingSummary> meetingSummaries =
                meetings.stream()
                        .map(
                                m ->
                                        new AttendanceResponse.MeetingSummary(
                                                m.getId(),
                                                m.getScheduledAt(),
                                                // 클럽의 날은 KST 날이다 — 기본 반은 시간대가 비어 있다
                                                isClub
                                                        ? LocalDate.ofInstant(
                                                                m.getScheduledAt(),
                                                                MeetingSchedule.DEFAULT_ZONE)
                                                        : null,
                                                group.isKickoff()
                                                                || !studyGroupId.equals(
                                                                        m.getStudyGroupId())
                                                        ? "KICKOFF"
                                                        : "REGULAR",
                                                m.isBeforeCohortStart(cohortStartAt)))
                        .toList();

        return new AttendanceResponse(
                new AttendanceResponse.StudySummary(
                        study.getId(),
                        study.getTitle(),
                        allParticipants.size(),
                        rateMeetings.size(),
                        avgRate),
                meetingSummaries,
                participantAttendances);
    }

    /** 클럽 기수 전용 — 「출석부에 표시」를 켠 질문 ID, 폼의 질문 순서대로(최대 2개). */
    private List<String> rosterQuestionIdsOf(Study study) {
        return formQuestionReader.questionsOf(study).stream()
                .filter(q -> Boolean.TRUE.equals(q.showInRoster()))
                .map(ApplicationFormQuestion::id)
                .toList();
    }

    private static List<String> emptyAnswers(int size) {
        return size == 0 ? List.of() : Collections.nCopies(size, null);
    }

    /**
     * 클럽 기수 전용 — 계정 ID 별 rosterAnswers(질문 순서대로, 답이 없으면 null). 신청이 없는 계정은 맵에 없다.
     *
     * <p>같은 studyId 에 신청이 여럿이면 ID 가 큰(나중) 행의 답을 쓴다 — 이어서 참여로 복사된 최신 답이 앞에 온다.
     */
    private Map<Long, List<String>> rosterAnswersOf(
            Study study, List<String> questionIds, Set<Long> accountIds) {
        if (questionIds.isEmpty() || accountIds.isEmpty()) {
            return Map.of();
        }
        List<StudyApplication> applications =
                studyApplicationRepository.findByStudyIdAndAccountIdInOrderByIdDesc(
                        study.getId(), accountIds);
        Map<Long, List<String>> result = new HashMap<>();
        for (StudyApplication app : applications) {
            if (result.containsKey(app.getAccountId())) {
                continue; // ID 가 큰(나중) 행을 이미 저장했다
            }
            List<String> answers = new ArrayList<>(questionIds.size());
            for (String questionId : questionIds) {
                answers.add(extractAnswer(app.getFormAnswer(), questionId));
            }
            result.put(app.getAccountId(), answers);
        }
        return result;
    }

    private String extractAnswer(String formAnswerJson, String questionId) {
        if (formAnswerJson == null) {
            return null;
        }
        try {
            JsonNode answers = objectMapper.readTree(formAnswerJson).path("answers");
            JsonNode value = answers.path(questionId);
            if (value.isMissingNode() || value.isNull()) {
                return null;
            }
            if (value.isArray()) {
                List<String> items = new ArrayList<>();
                value.forEach(e -> items.add(e.asText()));
                return String.join(", ", items);
            }
            return value.asText();
        } catch (JacksonException e) {
            log.warn("rosterAnswers 추출 실패 — questionId={}", questionId, e);
            return null;
        }
    }

    /**
     * 스터디 모든 반을 합친 출석률 — 백오피스 스터디 상세 요약 카드. 참가자마다 지금 소속 반의 회차로 분자·분모를 구해 합산한다(가중평균). 반별 평균을 다시 평균하지
     * 않는다. 하차·탈퇴한 사람도 떠나기 전 기록은 센다 — 산식이 떠난 뒤 회차를 빼 준다(specs/attendance §스터디 출석률 요약).
     */
    @Transactional(readOnly = true)
    public AttendanceSummaryResponse getStudyAttendanceSummary(Long studyId) {
        Study study =
                studyRepository
                        .findById(studyId)
                        .orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
        // 클럽 기수의 시작 전 날은 출석률에서 뺀다 (specs/club-cohort/spec.md 「날마다 회차」)
        Instant cohortStartAt = studyRepository.isClub(studyId) ? study.getStartAt() : null;

        List<Long> groupIds =
                studyGroupRepository.findByStudyId(studyId).stream()
                        .map(StudyGroup::getId)
                        .toList();
        List<StudyMeeting> meetings =
                groupIds.isEmpty()
                        ? List.of()
                        : studyMeetingRepository.findByStudyGroupIdInOrderByScheduledAt(groupIds);
        if (meetings.isEmpty()) {
            return new AttendanceSummaryResponse(null);
        }
        Map<Long, List<StudyMeeting>> meetingsByGroupId =
                meetings.stream()
                        .filter(m -> !m.isBeforeCohortStart(cohortStartAt))
                        .collect(Collectors.groupingBy(StudyMeeting::getStudyGroupId));

        List<Long> meetingIds = meetings.stream().map(StudyMeeting::getId).toList();
        Map<Long, Map<Long, StudyAttendance>> accountIdToAttendanceMap =
                studyAttendanceRepository.findByStudyMeetingIdIn(meetingIds).stream()
                        .collect(
                                Collectors.groupingBy(
                                        StudyAttendance::getAccountId,
                                        Collectors.toMap(
                                                StudyAttendance::getStudyMeetingId, a -> a)));

        Instant now = Instant.now();
        double totalNumerator = 0;
        long totalDenominator = 0;
        for (StudyParticipant p : studyParticipantRepository.findByStudyId(studyId)) {
            List<StudyMeeting> groupMeetings = meetingsByGroupId.get(p.getStudyGroupId());
            if (groupMeetings == null) continue; // 미배정이거나 회차 없는 반
            double[] components =
                    AttendanceRateCalculator.components(
                            p,
                            groupMeetings,
                            accountIdToAttendanceMap.getOrDefault(p.getAccountId(), Map.of()),
                            now);
            totalNumerator += components[0];
            totalDenominator += (long) components[1];
        }
        return new AttendanceSummaryResponse(
                AttendanceRateCalculator.rate(new double[] {totalNumerator, totalDenominator}));
    }
}
