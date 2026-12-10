package com.studyclub.api.webnotification;

import com.studyclub.domain.webnotification.WebNotificationDispatch;
import com.studyclub.domain.webnotification.WebNotificationDispatchRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * 발생 건을 <b>업무 트랜잭션 안에서</b> 저장한다. 구독자({@code BEFORE_COMMIT})가 부르며, 저장이 실패하면 예외를 삼키지 않아 업무도 롤백된다.
 * 커밋되면 바로 전달하도록 커밋 뒤 한 번 깨운다 — 깨우기가 버려져도 발생 건이 DB 에 있어 폴러가 메운다.
 */
@Component
public class WebNotificationRecorder {

    private static final Logger log = LoggerFactory.getLogger(WebNotificationRecorder.class);

    private final WebNotificationDispatchRepository dispatches;
    private final WebNotificationSettings settings;
    private final WebNotificationDispatchNudger nudger;

    WebNotificationRecorder(
            WebNotificationDispatchRepository dispatches,
            WebNotificationSettings settings,
            WebNotificationDispatchNudger nudger) {
        this.dispatches = dispatches;
        this.settings = settings;
        this.nudger = nudger;
    }

    /**
     * @return 새로 저장했으면 true. 출시 전이거나 출시 기준 이전 사건이거나 같은 발생 건이 이미 있으면 false
     */
    public boolean record(WebNotificationDispatch dispatch) {
        if (!settings.accepts(dispatch.getDeliverAt())) {
            return false;
        }
        if (dispatches.existsByTypeAndSourceKey(dispatch.getType(), dispatch.getSourceKey())) {
            return false;
        }
        WebNotificationDispatch saved = dispatches.save(dispatch);
        log.debug("웹 알림 발생 건 저장 dispatchId={} type={}", saved.getId(), saved.getType());
        wakeAfterCommit(saved.getId());
        return true;
    }

    private void wakeAfterCommit(Long dispatchId) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            nudger.deliver(dispatchId);
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(
                new TransactionSynchronization() {
                    @Override
                    public void afterCommit() {
                        nudger.deliver(dispatchId);
                    }
                });
    }
}
