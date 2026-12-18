package com.studyclub.api.webnotification;

import com.studyclub.api.study.StudyCaptainGuard;
import com.studyclub.domain.account.Account;
import com.studyclub.domain.account.SystemRole;
import com.studyclub.domain.participant.ParticipantStatus;
import com.studyclub.domain.participant.StudyParticipantRepository;
import com.studyclub.domain.study.StudyRepository;
import com.studyclub.domain.webnotification.StoredPayload;
import com.studyclub.domain.webnotification.WebNotificationDispatch;
import com.studyclub.domain.webnotification.WebNotificationType;
import java.util.Map;
import org.springframework.stereotype.Component;

/**
 * 수신 대상 재검증 (specs/web-notification/spec.md 「수신 대상 재검증」). 발생 시점에 고정한 수신자를 전달 직전에 다시 본다 — 새로 합류한 사람은
 * 더하지 않는다. 계정이 있는지는 호출자가 {@code FOR SHARE} 로 읽어 확인했다.
 */
@Component
class WebNotificationRecipientPolicy {

    private final StudyParticipantRepository participants;
    private final StudyRepository studies;
    private final WebNotificationSettings settings;
    private final StudyCaptainGuard guard;

    WebNotificationRecipientPolicy(
            StudyParticipantRepository participants,
            StudyRepository studies,
            WebNotificationSettings settings,
            StudyCaptainGuard guard) {
        this.guard = guard;
        this.participants = participants;
        this.studies = studies;
        this.settings = settings;
    }

    boolean accepts(WebNotificationDispatch dispatch, Account account) {
        if (!settings.isEnabled()) {
            return false;
        }
        WebNotificationType type = dispatch.getType();
        Map<String, Object> subject = StoredPayload.subjectOf(dispatch.getPayload());
        return switch (type) {
            case MEETINGS_ADDED, MEETINGS_RESCHEDULED ->
                    StoredPayload.isCommonKickoff(dispatch.getPayload())
                            ? stillActiveInStudy(subject, account.getId())
                            : stillInGroup(subject, account.getId());
            case ATTENDANCE_CHANGED ->
                    guard.canViewAttendanceAsParticipant(
                            account.getId(),
                            StoredPayload.studyIdOf(subject),
                            StoredPayload.studyGroupIdOf(subject));
            case MEETINGS_CANCELLED, PRESENTER_UNASSIGNED -> stillInGroup(subject, account.getId());
            case STUDY_APPLICATION_RECEIVED -> stillOwnerCaptain(subject, account);
            default -> true;
        };
    }

    private boolean stillActiveInStudy(Map<String, Object> subject, Long accountId) {
        Long studyId = StoredPayload.studyIdOf(subject);
        return studyId != null
                && participants.existsByStudyIdAndAccountIdAndStatusIn(
                        studyId, accountId, StudyCaptainGuard.ROSTER_STATUSES);
    }

    private boolean stillInGroup(Map<String, Object> subject, Long accountId) {
        Long groupId = StoredPayload.studyGroupIdOf(subject);
        if (groupId == null) {
            return false;
        }
        return participants
                .findByStudyGroupIdAndAccountId(groupId, accountId)
                .map(p -> p.getStatus() == ParticipantStatus.ACTIVE)
                .orElse(false);
    }

    private boolean stillOwnerCaptain(Map<String, Object> subject, Account account) {
        Long studyId = StoredPayload.studyIdOf(subject);
        if (studyId == null || account.getSystemRole() != SystemRole.ADMIN) {
            return false;
        }
        return studies.findById(studyId).map(s -> s.isOwnedBy(account.getId())).orElse(false);
    }
}
