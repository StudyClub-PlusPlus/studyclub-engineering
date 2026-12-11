package com.studyclub.api.webnotification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

import com.studyclub.domain.webnotification.NotificationSubject;
import com.studyclub.domain.webnotification.WebNotificationDispatch;
import com.studyclub.domain.webnotification.WebNotificationDispatchRepository;
import com.studyclub.domain.webnotification.WebNotificationPayload;
import com.studyclub.domain.webnotification.WebNotificationType;
import java.time.Instant;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class WebNotificationSwitchTest {

    @Test
    @DisplayName("스위치가 꺼져 있으면 발생 건을 저장하지 않는다")
    void disabledRecordsNothing() {
        WebNotificationDispatchRepository dispatches =
                mock(WebNotificationDispatchRepository.class);
        WebNotificationRecorder recorder =
                new WebNotificationRecorder(
                        dispatches,
                        new WebNotificationSettings(false),
                        mock(WebNotificationDispatchNudger.class));
        WebNotificationDispatch dispatch =
                WebNotificationDispatch.fixed(
                        "account-off",
                        NotificationSubject.service(),
                        new WebNotificationPayload.NoFacts(WebNotificationType.WELCOME),
                        Instant.now(),
                        Instant.now());
        dispatch.addRecipient(1L, java.util.Map.of());

        assertThat(recorder.record(dispatch)).isFalse();
        verifyNoInteractions(dispatches);
    }
}
