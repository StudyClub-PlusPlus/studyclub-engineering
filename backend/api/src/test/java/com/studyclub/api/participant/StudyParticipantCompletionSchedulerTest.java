package com.studyclub.api.participant;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class StudyParticipantCompletionSchedulerTest {

    @Test
    @DisplayName("한 스터디가 실패해도 다음 후보를 계속 처리한다")
    void continuesAfterFailure() {
        StudyParticipantCompletionService service = mock(StudyParticipantCompletionService.class);
        when(service.findCandidates(any())).thenReturn(List.of(1L, 2L));
        when(service.complete(eq(1L), any())).thenThrow(new IllegalStateException("boom"));

        new StudyParticipantCompletionScheduler(service).run();

        verify(service).complete(eq(2L), any());
    }
}
