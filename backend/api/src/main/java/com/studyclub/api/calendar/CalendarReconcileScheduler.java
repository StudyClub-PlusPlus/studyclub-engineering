package com.studyclub.api.calendar;

import com.studyclub.domain.calendar.CalendarConnection;
import com.studyclub.domain.calendar.CalendarConnectionRepository;
import com.studyclub.domain.calendar.CalendarConnectionStoredStatus;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(value = "calendar.reconcile.enabled", matchIfMissing = true)
public class CalendarReconcileScheduler {

    private static final Logger log = LoggerFactory.getLogger(CalendarReconcileScheduler.class);

    private final CalendarConnectionRepository connectionRepository;
    private final CalendarSyncService syncService;

    public CalendarReconcileScheduler(
            CalendarConnectionRepository connectionRepository, CalendarSyncService syncService) {
        this.connectionRepository = connectionRepository;
        this.syncService = syncService;
    }

    @Scheduled(fixedDelayString = "${calendar.reconcile.fixed-delay-ms:900000}")
    public void run() {
        List<CalendarConnection> targets =
                List.copyOf(
                        connectionRepository.findByStatusIn(
                                List.of(
                                        CalendarConnectionStoredStatus.CONNECTED,
                                        CalendarConnectionStoredStatus.PENDING)));
        for (CalendarConnection connection : targets) {
            try {
                syncService.reconcileQuietly(connection.getId());
            } catch (RuntimeException e) {
                log.warn("calendar periodic reconcile failed id={}", connection.getId(), e);
            }
        }
    }
}
