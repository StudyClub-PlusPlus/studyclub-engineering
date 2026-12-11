package com.studyclub.api.webnotification.subscriber;

import com.studyclub.domain.event.ClubEventRepository;
import com.studyclub.domain.feedback.Feedback;
import com.studyclub.domain.feedback.FeedbackRepository;
import com.studyclub.domain.study.Study;
import com.studyclub.domain.study.StudyGroup;
import com.studyclub.domain.study.StudyGroupRepository;
import com.studyclub.domain.study.StudyKind;
import com.studyclub.domain.study.StudyProgramRepository;
import com.studyclub.domain.study.StudyRepository;
import com.studyclub.domain.webnotification.NotificationSubject;
import org.springframework.stereotype.Component;

/** 알림의 대상 줄을 만든다 — 만드는 순간의 이름을 그대로 담는다(이후 이름이 바뀌어도 과거 알림은 그대로). 구독자가 업무 트랜잭션 안에서 부른다. */
@Component
public class WebNotificationSubjects {

    private final StudyRepository studies;
    private final StudyGroupRepository groups;
    private final StudyProgramRepository programs;
    private final ClubEventRepository events;
    private final FeedbackRepository feedbacks;

    WebNotificationSubjects(
            StudyRepository studies,
            StudyGroupRepository groups,
            StudyProgramRepository programs,
            ClubEventRepository events,
            FeedbackRepository feedbacks) {
        this.studies = studies;
        this.groups = groups;
        this.programs = programs;
        this.events = events;
        this.feedbacks = feedbacks;
    }

    /** 스터디(또는 클럽)와 반. 반이 없거나 클럽이면 {@code groupName} 은 null. */
    public NotificationSubject study(Long studyId, Long groupId) {
        Study study = studies.findById(studyId).orElseThrow();
        StudyKind kind =
                programs.findById(study.getProgramId())
                        .map(p -> p.getStudyKind())
                        .orElse(StudyKind.STUDY);
        StudyGroup group = groupId == null ? null : groups.findById(groupId).orElse(null);
        String groupName = group == null || kind == StudyKind.CLUB ? null : group.getName();
        return NotificationSubject.study(studyId, kind, study.getTitle(), groupId, groupName);
    }

    NotificationSubject event(Long eventId) {
        String title = events.findById(eventId).orElseThrow().getTitle();
        return NotificationSubject.event(eventId, title);
    }

    NotificationSubject feedback(Long feedbackId) {
        Feedback feedback = feedbacks.findById(feedbackId).orElseThrow();
        return NotificationSubject.feedback(feedbackId, feedback.getTitle());
    }
}
