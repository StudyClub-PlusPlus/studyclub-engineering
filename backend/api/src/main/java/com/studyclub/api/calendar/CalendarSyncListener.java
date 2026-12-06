package com.studyclub.api.calendar;

import com.studyclub.domain.calendar.CalendarConnectionRepository;
import com.studyclub.domain.calendar.CalendarConnectionStoredStatus;
import com.studyclub.domain.participant.StudyParticipantJoined;
import com.studyclub.domain.participant.StudyParticipantWithdrawn;
import com.studyclub.domain.study.StudyMeetingChanged;
import java.util.Collection;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

@Component
public class CalendarSyncListener {

    private final CalendarConnectionRepository connectionRepository;
    private final CalendarSyncService syncService;

    public CalendarSyncListener(
            CalendarConnectionRepository connectionRepository, CalendarSyncService syncService) {
        this.connectionRepository = connectionRepository;
        this.syncService = syncService;
    }

    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onStudyMeetingChanged(StudyMeetingChanged event) {
        reconcileAllActive();
    }

    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onParticipantJoined(StudyParticipantJoined event) {
        reconcileForAccount(event.accountId());
    }

    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onParticipantWithdrawn(StudyParticipantWithdrawn event) {
        reconcileForAccount(event.accountId());
    }

    private void reconcileForAccount(long accountId) {
        connectionRepository
                .findByAccountId(accountId)
                .filter(
                        c ->
                                c.getStatus() == CalendarConnectionStoredStatus.CONNECTED
                                        || c.getStatus() == CalendarConnectionStoredStatus.PENDING)
                .ifPresent(c -> syncService.reconcileAsync(c.getId()));
    }

    private void reconcileAllActive() {
        Collection<com.studyclub.domain.calendar.CalendarConnection> connections =
                connectionRepository.findByStatusIn(
                        java.util.List.of(
                                CalendarConnectionStoredStatus.CONNECTED,
                                CalendarConnectionStoredStatus.PENDING));
        for (var c : connections) {
            syncService.reconcileAsync(c.getId());
        }
    }
}
