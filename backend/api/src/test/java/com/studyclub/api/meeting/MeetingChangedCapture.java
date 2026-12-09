package com.studyclub.api.meeting;

import com.studyclub.domain.study.StudyMeetingChanged;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * 요청은 서버 스레드에서 처리돼 {@code @RecordApplicationEvents} 로는 못 잡는다 — 캘린더 대조 구독자와 같은 커밋 뒤 시점에 받아 둔다. 테스트에서
 * {@code @Import(MeetingChangedCapture.class)} 로 붙인다.
 */
@TestConfiguration
public class MeetingChangedCapture {

    @Bean
    public Received meetingChangedEvents() {
        return new Received();
    }

    public static class Received {
        private final List<StudyMeetingChanged> events = new CopyOnWriteArrayList<>();

        @TransactionalEventListener
        void on(StudyMeetingChanged event) {
            events.add(event);
        }

        public List<StudyMeetingChanged> forGroup(Long studyGroupId) {
            return events.stream().filter(e -> studyGroupId.equals(e.studyGroupId())).toList();
        }
    }
}
