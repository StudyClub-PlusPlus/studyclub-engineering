package com.studyclub.api.calendar;

import com.studyclub.domain.calendar.CalendarConnection;
import com.studyclub.domain.calendar.CalendarConnectionRepository;
import com.studyclub.domain.calendar.CalendarConnectionStoredStatus;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipant;
import com.studyclub.domain.participant.StudyParticipantJoined;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.participant.StudyParticipantWithdrawn;
import com.studyclub.domain.study.StudyMeetingChanged;
import java.util.List;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/** 커밋 뒤 영향받는 연동만 대조한다 (specs/calendar §동기화 규칙 「실행 시점」 ②). */
@Component
public class CalendarSyncListener {

    private static final List<CalendarConnectionStoredStatus> SYNCED =
            List.of(
                    CalendarConnectionStoredStatus.CONNECTED,
                    CalendarConnectionStoredStatus.PENDING);

    private final CalendarConnectionRepository connectionRepository;
    private final StudyParticipantRepository participantRepository;
    private final CalendarSyncService syncService;

    public CalendarSyncListener(
            CalendarConnectionRepository connectionRepository,
            StudyParticipantRepository participantRepository,
            CalendarSyncService syncService) {
        this.connectionRepository = connectionRepository;
        this.participantRepository = participantRepository;
        this.syncService = syncService;
    }

    /** 그 분반의 {@code ACTIVE} 참여자 연동만. 다른 분반 · 다른 스터디 사용자는 Google 을 부르지 않는다. */
    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onStudyMeetingChanged(StudyMeetingChanged event) {
        if (event.studyGroupId() == null) {
            return;
        }
        List<Long> accountIds =
                participantRepository
                        .findByStudyGroupIdAndStatusIn(
                                event.studyGroupId(), List.of(ParticipantStatus.ACTIVE))
                        .stream()
                        .map(StudyParticipant::getAccountId)
                        .distinct()
                        .toList();
        if (accountIds.isEmpty()) {
            return;
        }
        reconcile(connectionRepository.findByAccountIdInAndStatusIn(accountIds, SYNCED));
    }

    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onParticipantJoined(StudyParticipantJoined event) {
        reconcile(
                connectionRepository.findByAccountIdInAndStatusIn(
                        List.of(event.accountId()), SYNCED));
    }

    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onParticipantWithdrawn(StudyParticipantWithdrawn event) {
        reconcile(
                connectionRepository.findByAccountIdInAndStatusIn(
                        List.of(event.accountId()), SYNCED));
    }

    private void reconcile(List<CalendarConnection> connections) {
        for (CalendarConnection connection : connections) {
            syncService.reconcileQuietly(connection.getId());
        }
    }
}
