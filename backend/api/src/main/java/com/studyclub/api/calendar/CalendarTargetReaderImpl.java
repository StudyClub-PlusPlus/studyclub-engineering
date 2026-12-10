package com.studyclub.api.calendar;

import com.studyclub.api.participant.MyStudyQueryService;
import com.studyclub.api.participant.ParticipantHubResponses.MyStudyRelation;
import com.studyclub.domain.calendar.CalendarTargetReader;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.study.MeetingSchedule;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyMeeting;
import com.studyclub.domain.study.StudyMeetingRepository;
import com.studyclub.domain.study.StudyRepository;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class CalendarTargetReaderImpl implements CalendarTargetReader {

    private static final Duration MEETING_END_GRACE = Duration.ofHours(1);

    private final StudyParticipantRepository studyParticipantRepository;
    private final StudyRepository studyRepository;
    private final StudyMeetingRepository studyMeetingRepository;

    public CalendarTargetReaderImpl(
            StudyParticipantRepository studyParticipantRepository,
            StudyRepository studyRepository,
            StudyMeetingRepository studyMeetingRepository) {
        this.studyParticipantRepository = studyParticipantRepository;
        this.studyRepository = studyRepository;
        this.studyMeetingRepository = studyMeetingRepository;
    }

    @Override
    @Transactional(readOnly = true)
    public Targets targetsForAccount(long accountId, Instant now) {
        List<StudyParticipant> participants =
                studyParticipantRepository.findByAccountId(accountId).stream()
                        .filter(p -> p.getStatus() == ParticipantStatus.ACTIVE)
                        .toList();
        if (participants.isEmpty()) {
            return new Targets(List.of(), List.of());
        }
        List<Long> studyIds =
                participants.stream().map(StudyParticipant::getStudyId).distinct().toList();
        Map<Long, Study> studies =
                studyRepository.findAllById(studyIds).stream()
                        .collect(Collectors.toMap(Study::getId, Function.identity()));
        List<Long> groupIds =
                participants.stream().map(StudyParticipant::getStudyGroupId).distinct().toList();
        Map<Long, List<StudyMeeting>> meetingsByGroup =
                studyMeetingRepository.findByStudyGroupIdInOrderByScheduledAt(groupIds).stream()
                        .collect(Collectors.groupingBy(StudyMeeting::getStudyGroupId));

        List<StudyTarget> studyTargets = new ArrayList<>();
        List<MeetingTarget> meetingTargets = new ArrayList<>();

        for (StudyParticipant participant : participants) {
            Study study = studies.get(participant.getStudyId());
            if (study == null) {
                continue;
            }
            MyStudyRelation relation =
                    MyStudyQueryService.relation(participant.getStatus(), study.getStartAt(), now);
            if (relation != MyStudyRelation.UPCOMING && relation != MyStudyRelation.ONGOING) {
                continue;
            }
            studyTargets.add(new StudyTarget(study.getId(), study.getTitle()));
            List<StudyMeeting> meetings =
                    meetingsByGroup.getOrDefault(participant.getStudyGroupId(), List.of());
            Map<Long, Integer> numbers = MeetingSchedule.numbersOf(meetings);
            for (StudyMeeting meeting : meetings) {
                Instant end = meeting.getScheduledAt().plus(MEETING_END_GRACE);
                if (!now.isBefore(end)) {
                    continue;
                }
                meetingTargets.add(
                        new MeetingTarget(
                                meeting.getId(),
                                study.getId(),
                                study.getTitle(),
                                numbers.getOrDefault(meeting.getId(), 0),
                                meeting.getTitle(),
                                meeting.getScheduledAt(),
                                study.getDiscordChannelUrl()));
            }
        }
        studyTargets.sort(Comparator.comparingLong(StudyTarget::studyId));
        meetingTargets.sort(Comparator.comparingLong(MeetingTarget::meetingId));
        return new Targets(List.copyOf(studyTargets), List.copyOf(meetingTargets));
    }
}
