package com.studyclub.api.webnotification;

import com.studyclub.api.webnotification.WebNotificationResponses.Content;
import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.account.Account;
import com.studyclub.domain.account.AccountRepository;
import com.studyclub.domain.event.mail.ClubEventMail;
import com.studyclub.domain.event.mail.ClubEventMailRepository;
import com.studyclub.domain.event.mail.ClubEventMailType;
import com.studyclub.domain.notice.StudyNotice;
import com.studyclub.domain.notice.StudyNoticeRepository;
import com.studyclub.domain.webnotification.NotificationAction;
import com.studyclub.domain.webnotification.NotificationActionType;
import com.studyclub.domain.webnotification.StoredPayload;
import com.studyclub.domain.webnotification.WebNotification;
import com.studyclub.domain.webnotification.WebNotificationType;
import com.studyclub.notification.Notification;
import com.studyclub.notification.NotificationEventType;
import com.studyclub.notification.NotificationRepository;
import com.studyclub.notification.NotificationTemplateRenderer;
import com.studyclub.notification.NotificationTemplateRenderer.RenderOptions;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 알림 원문(공지 · 행사 안내/취소 메일). 알림 소유만으로 원문을 주지 않는다 — 원본의 받는 사람 기록에 본인이 있어야 한다. GET 이라 읽음을 바꾸지 않는다.
 *
 * <p>행사 메일은 공통 본문이 아니라 <b>본인이 받은 메일 행</b>의 템플릿 스냅샷을 그 행의 값으로 치환해 준다 — 본인이 받지 않은 온라인 링크·주소가 새지 않는다.
 */
@Service
public class WebNotificationContentService {

    static final String WITHDRAWN_SENDER = "탈퇴한 회원";
    static final String TEAM_SENDER = "STUDYCLUB_TEAM";

    private final WebNotificationQueryService queryService;
    private final StudyNoticeRepository noticeRepository;
    private final ClubEventMailRepository mailRepository;
    private final NotificationRepository mailRows;
    private final AccountRepository accountRepository;
    private final NotificationTemplateRenderer renderer;

    WebNotificationContentService(
            WebNotificationQueryService queryService,
            StudyNoticeRepository noticeRepository,
            ClubEventMailRepository mailRepository,
            NotificationRepository mailRows,
            AccountRepository accountRepository,
            NotificationTemplateRenderer renderer) {
        this.queryService = queryService;
        this.noticeRepository = noticeRepository;
        this.mailRepository = mailRepository;
        this.mailRows = mailRows;
        this.accountRepository = accountRepository;
        this.renderer = renderer;
    }

    @Transactional(readOnly = true)
    public Content content(Long accountId, Long notificationId) {
        WebNotification notification =
                queryService.visibleOrThrow(accountId, notificationId, WebNotificationAccess.now());
        if (!notification.getType().hasContent()) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "원문이 없는 알림입니다.");
        }
        if (notification.getType() == WebNotificationType.STUDY_NOTICE) {
            return noticeContent(accountId, notification);
        }
        return eventMailContent(accountId, notification);
    }

    private Content noticeContent(Long accountId, WebNotification notification) {
        Long noticeId = notification.getContentId();
        if (noticeId == null) {
            throw unavailable(); // 생성 단계가 막아 정상 경로로는 없다. 행사 메일 쪽과 모양을 맞춘 방어다
        }
        StudyNotice notice =
                noticeRepository
                        .findById(noticeId)
                        .filter(n -> noticeRepository.isRecipient(noticeId, accountId))
                        .orElseThrow(WebNotificationContentService::unavailable);
        Optional<Account> sender = accountRepository.findById(notice.getSenderAccountId());
        return new Content(
                notification.getId(),
                "STUDY_NOTICE",
                noticeId,
                notice.getTitle(),
                notice.getBody(),
                "TEXT",
                sender.map(Account::getNickname).orElse(WITHDRAWN_SENDER),
                sender.isEmpty(),
                notice.getCreatedAt(),
                notification.subject(),
                detailAction(notification));
    }

    private Content eventMailContent(Long accountId, WebNotification notification) {
        Long mailId = notification.getContentId();
        if (mailId == null) {
            throw unavailable(); // N21 취소메일이 아직 연결되지 않았다
        }
        boolean cancelled = notification.getType() == WebNotificationType.EVENT_CANCELLED;
        ClubEventMail mail =
                mailRepository
                        .findById(mailId)
                        .filter(m -> mailRepository.isRecipient(mailId, accountId))
                        .filter(
                                m ->
                                        m.getType()
                                                == (cancelled
                                                        ? ClubEventMailType.CANCELLATION
                                                        : ClubEventMailType.ANNOUNCEMENT))
                        .filter(
                                m ->
                                        // JSON 에서 읽은 숫자는 Integer 일 수 있어 Long 으로 맞춘 값과 비교한다
                                        Objects.equals(
                                                m.getClubEventId(),
                                                StoredPayload.eventIdOf(notification.subject())))
                        .orElseThrow(WebNotificationContentService::unavailable);
        NotificationEventType rowType =
                cancelled
                        ? NotificationEventType.EVENT_CANCELLATION
                        : NotificationEventType.EVENT_ANNOUNCEMENT;
        Notification row =
                mailRows.findFirstByEventTypeAndReferenceIdAndRecipientUserIdOrderByIdAsc(
                                rowType, mailId, accountId)
                        .filter(Notification::hasTemplateSnapshot)
                        .orElseThrow(WebNotificationContentService::unavailable);
        Map<String, Object> payload = row.getPayload();
        return new Content(
                notification.getId(),
                "EVENT_MAIL",
                mailId,
                renderer.render(row.getSubjectTemplate(), payload),
                renderer.render(row.getBodyTemplate(), payload, RenderOptions.LINE_BREAKS),
                mail.getFormat().name(),
                TEAM_SENDER,
                false,
                mail.getCreatedAt(),
                notification.subject(),
                detailAction(notification));
    }

    /** 팝업 안 「내 스터디 보러 가기」 · 「행사 상세 보기」 — 항상 이동이다. */
    private static NotificationAction detailAction(WebNotification notification) {
        NotificationAction action = notification.action();
        return new NotificationAction(
                NotificationActionType.NAVIGATE, action.destination(), action.target());
    }

    private static BusinessException unavailable() {
        return new BusinessException(
                ErrorCode.NOTIFICATION_CONTENT_UNAVAILABLE, "알림 원문을 불러올 수 없습니다.");
    }
}
