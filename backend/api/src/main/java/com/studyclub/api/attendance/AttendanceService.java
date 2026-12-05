package com.studyclub.api.attendance;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.account.Account;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.attendance.StudyAttendance;
import com.studyclub.domain.attendance.StudyAttendanceRepository;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.study.StudyGroup;
import com.studyclub.domain.study.StudyGroupRepository;
import com.studyclub.domain.study.StudyMeeting;
import com.studyclub.domain.study.StudyMeetingRepository;
import com.studyclub.domain.study.StudyRepository;
import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AttendanceService {

    private static final Logger log = LoggerFactory.getLogger(AttendanceService.class);
    // WITHDRAWN(중도 하차)은 계정이 멀쩡히 남아 있어 닉네임이 정상 조회된다. 이 기본값은 계정 조회
    // 자체가 실패할 때만 쓰인다 — 즉 DELETED(회원 탈퇴)인 참가자.
    private static final String DELETED_ACCOUNT_NICKNAME = "탈퇴한 회원";

    /** 기본 명단({@code includeWithdrawn=false}) — 참여 중과 완주. 끝난 스터디의 출석부가 비지 않게 완주자를 넣는다. */
    private static final Set<ParticipantStatus> DEFAULT_ROSTER_STATUSES =
            Set.of(ParticipantStatus.ACTIVE, ParticipantStatus.COMPLETED);

    private final StudyRepository studyRepository;
    private final StudyGroupRepository studyGroupRepository;
    private final StudyParticipantRepository studyParticipantRepository;
    private final StudyMeetingRepository studyMeetingRepository;
    private final StudyAttendanceRepository studyAttendanceRepository;
    private final AccountRepository accountRepository;

    public AttendanceService(
            StudyRepository studyRepository,
            StudyGroupRepository studyGroupRepository,
            StudyParticipantRepository studyParticipantRepository,
            StudyMeetingRepository studyMeetingRepository,
            StudyAttendanceRepository studyAttendanceRepository,
            AccountRepository accountRepository) {
        this.studyRepository = studyRepository;
        this.studyGroupRepository = studyGroupRepository;
        this.studyParticipantRepository = studyParticipantRepository;
        this.studyMeetingRepository = studyMeetingRepository;
        this.studyAttendanceRepository = studyAttendanceRepository;
        this.accountRepository = accountRepository;
    }

    @Transactional(readOnly = true)
    public AttendanceResponse getAttendances(
            Long studyId, Long studyGroupId, Long meetingId, boolean includeWithdrawn) {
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
        List<StudyMeeting> allMeetings =
                studyMeetingRepository.findByStudyGroupIdOrderByScheduledAt(studyGroupId);

        // meetingId가 주어지면 검증 후 응답 범위를 좁힌다; 율(rate) 계산은 항상 그룹 전체 기준
        List<StudyMeeting> meetings;
        if (meetingId != null) {
            meetings = allMeetings.stream().filter(m -> meetingId.equals(m.getId())).toList();
            if (meetings.isEmpty()) {
                throw new BusinessException(ErrorCode.NOT_FOUND);
            }
        } else {
            meetings = allMeetings;
        }

        List<Long> meetingIds = allMeetings.stream().map(StudyMeeting::getId).toList();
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
                        .filter(a -> a.getDiscordNickname() != null)
                        .collect(Collectors.toMap(Account::getId, Account::getDiscordNickname));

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
                    AttendanceRateCalculator.components(p, allMeetings, meetingIdToAttendance, now);
            if (numeratorDenominatorPair[1] > 0) {
                totalNumerator += numeratorDenominatorPair[0];
                totalDenominator += (long) numeratorDenominatorPair[1];
            }

            boolean captain = study.isOwnedBy(p.getAccountId());

            participantAttendances.add(
                    new AttendanceResponse.ParticipantAttendance(
                            p.getId(),
                            nicknames.getOrDefault(p.getAccountId(), DELETED_ACCOUNT_NICKNAME),
                            discordNicknames.get(p.getAccountId()),
                            p.getParticipantRole().name(),
                            captain,
                            p.getStatus().name(),
                            p.getLeftAt(),
                            participantAttendancePerMeeting,
                            AttendanceRateCalculator.rate(numeratorDenominatorPair)));
        }

        Double avgRate = totalDenominator == 0 ? null : totalNumerator / totalDenominator;

        List<AttendanceResponse.MeetingSummary> meetingSummaries =
                meetings.stream()
                        .map(
                                m ->
                                        new AttendanceResponse.MeetingSummary(
                                                m.getId(), m.getScheduledAt()))
                        .toList();

        return new AttendanceResponse(
                new AttendanceResponse.StudySummary(
                        study.getId(),
                        study.getTitle(),
                        allParticipants.size(),
                        allMeetings.size(),
                        avgRate),
                meetingSummaries,
                participantAttendances);
    }

    /**
     * 스터디 모든 반을 합친 출석률 — 백오피스 스터디 상세 요약 카드. 참가자마다 지금 소속 반의 회차로 분자·분모를 구해 합산한다(가중평균). 반별 평균을 다시 평균하지
     * 않는다. 하차·탈퇴한 사람도 떠나기 전 기록은 센다 — 산식이 떠난 뒤 회차를 빼 준다(specs/attendance §스터디 출석률 요약).
     */
    @Transactional(readOnly = true)
    public AttendanceSummaryResponse getStudyAttendanceSummary(Long studyId) {
        if (!studyRepository.existsById(studyId)) {
            throw new BusinessException(ErrorCode.NOT_FOUND);
        }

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
                meetings.stream().collect(Collectors.groupingBy(StudyMeeting::getStudyGroupId));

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
