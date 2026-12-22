package com.studyclub.api.webnotification.subscriber;

import com.studyclub.api.webnotification.WebNotificationRecorder;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.account.UserRegisteredEvent;
import com.studyclub.domain.feedback.Feedback;
import com.studyclub.domain.feedback.FeedbackReplied;
import com.studyclub.domain.feedback.FeedbackRepository;
import com.studyclub.domain.webnotification.NotificationSubject;
import com.studyclub.domain.webnotification.WebNotificationDispatch;
import com.studyclub.domain.webnotification.WebNotificationPayload;
import com.studyclub.domain.webnotification.WebNotificationType;
import java.util.Map;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/** 문의 회신(N22) · 가입 환영(N23) → 웹 알림 발생 건. {@code BEFORE_COMMIT}. */
@Component
class AccountWebNotificationSubscriber {

    private final WebNotificationRecorder recorder;
    private final WebNotificationSubjects subjects;
    private final FeedbackRepository feedbacks;
    private final AccountRepository accounts;

    AccountWebNotificationSubscriber(
            WebNotificationRecorder recorder,
            WebNotificationSubjects subjects,
            FeedbackRepository feedbacks,
            AccountRepository accounts) {
        this.recorder = recorder;
        this.subjects = subjects;
        this.feedbacks = feedbacks;
        this.accounts = accounts;
    }

    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    void onFeedbackReplied(FeedbackReplied event) {
        // 탈퇴 후에도 문의는 남으므로 제목을 복사하기 전에 제출자 계정을 확인한다.
        if (accounts.findByIdForShare(event.accountId()).isEmpty()) {
            return;
        }
        Feedback feedback = feedbacks.findById(event.feedbackId()).orElseThrow();
        WebNotificationDispatch dispatch =
                WebNotificationDispatch.fixed(
                        "feedback:" + event.feedbackId(),
                        subjects.feedback(event.feedbackId()),
                        new WebNotificationPayload.FeedbackReplied(feedback.getType()),
                        event.occurredAt());
        dispatch.addRecipient(event.accountId(), Map.of());
        recorder.record(dispatch);
    }

    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    void onUserRegistered(UserRegisteredEvent event) {
        WebNotificationDispatch dispatch =
                WebNotificationDispatch.fixed(
                        "account:" + event.accountId(),
                        NotificationSubject.service(),
                        new WebNotificationPayload.NoFacts(WebNotificationType.WELCOME),
                        event.occurredAt());
        dispatch.addRecipient(event.accountId(), Map.of());
        recorder.record(dispatch);
    }
}
