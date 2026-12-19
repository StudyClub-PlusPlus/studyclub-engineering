package com.studyclub.api.webnotification;

import com.studyclub.api.webnotification.WebNotificationResponses.Item;
import com.studyclub.api.webnotification.WebNotificationResponses.Page;
import com.studyclub.api.webnotification.WebNotificationResponses.Read;
import com.studyclub.api.webnotification.WebNotificationResponses.UnreadCount;
import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import com.studyclub.domain.account.SystemRole;
import com.studyclub.domain.webnotification.NotificationVisibility;
import com.studyclub.domain.webnotification.WebNotification;
import com.studyclub.domain.webnotification.WebNotificationCategory;
import com.studyclub.domain.webnotification.WebNotificationRepository;
import java.time.Instant;
import java.util.List;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 내 알림 목록 · 미읽음 개수 · 개별 읽음. 클래스에 트랜잭션을 열지 않는다 — 스냅샷 경계는 자기 트랜잭션({@link WebNotificationSnapshots})에서
 * 잡고, 나머지는 한 문장씩의 읽기·조건부 UPDATE 다.
 */
@Service
public class WebNotificationQueryService {

    public static final int MAX_LIMIT = 20;

    /** 커서가 없을 때 정렬 위치 조건이 모든 행을 통과하도록 하는 맨 끝 값. */
    private static final Instant NO_CURSOR_DELIVER_AT = Instant.parse("9999-12-31T00:00:00Z");

    private final WebNotificationRepository notifications;
    private final WebNotificationAccess access;
    private final WebNotificationSnapshots snapshots;

    WebNotificationQueryService(
            WebNotificationRepository notifications,
            WebNotificationAccess access,
            WebNotificationSnapshots snapshots) {
        this.notifications = notifications;
        this.access = access;
        this.snapshots = snapshots;
    }

    public Page list(
            Long accountId,
            boolean unreadOnly,
            WebNotificationCategory category,
            String cursor,
            int limit) {
        if (limit < 1 || limit > MAX_LIMIT) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "limit 은 1~20 입니다.");
        }
        Instant now = WebNotificationAccess.now();
        NotificationCursor decoded = cursor == null ? null : NotificationCursor.decode(cursor, now);

        Instant snapshotAt;
        long snapshotMaxId;
        NotificationVisibility visibility;
        // 이 요청이 읽은 역할 — 목록 · 안 읽음 수 · 카테고리를 같은 역할로 맞춘다(리뷰 #608 R04)
        SystemRole role;
        if (decoded == null) {
            WebNotificationSnapshots.Snapshot snapshot = snapshots.capture(accountId, now);
            snapshotAt = snapshot.at();
            snapshotMaxId = snapshot.maxId();
            role = snapshot.role();
            visibility = NotificationVisibility.of(role, now);
        } else {
            snapshotAt = decoded.snapshotAt();
            snapshotMaxId = decoded.snapshotMaxId();
            // 역할은 요청마다 다시 읽는다. 90일 경계는 커서가 고정한 snapshotAt 을 쓴다.
            role = access.roleOf(accountId);
            visibility = NotificationVisibility.of(role, snapshotAt);
        }
        List<WebNotificationCategory> scope = visibility.scopeOf(category);

        List<WebNotification> rows =
                notifications.findPage(
                        accountId,
                        snapshotMaxId,
                        snapshotAt,
                        visibility.windowStart(),
                        scope,
                        unreadOnly,
                        decoded == null ? NO_CURSOR_DELIVER_AT : decoded.deliverAt(),
                        decoded == null ? Long.MAX_VALUE : decoded.id(),
                        PageRequest.of(0, limit + 1));
        boolean hasNext = rows.size() > limit;
        List<WebNotification> pageRows = hasNext ? rows.subList(0, limit) : rows;
        String nextCursor = null;
        if (hasNext) {
            WebNotification last = pageRows.get(pageRows.size() - 1);
            nextCursor =
                    new NotificationCursor(
                                    snapshotAt, snapshotMaxId, last.getDeliverAt(), last.getId())
                            .encode();
        }

        long totalCount =
                notifications.countVisible(
                        accountId,
                        snapshotMaxId,
                        snapshotAt,
                        visibility.windowStart(),
                        scope,
                        unreadOnly);
        long unreadCount = unreadCount(accountId, NotificationVisibility.of(role, now));
        return new Page(
                pageRows.stream().map(Item::from).toList(),
                totalCount,
                unreadCount,
                hasNext,
                nextCursor,
                visibility.categories(),
                unreadCount > 0);
    }

    public UnreadCount unreadCount(Long accountId) {
        NotificationVisibility visibility =
                access.visibility(accountId, WebNotificationAccess.now());
        long unread = unreadCount(accountId, visibility);
        return new UnreadCount(unread, unread > 0, visibility.categories());
    }

    /**
     * 멱등. 이미 읽었으면 최초 {@code readAt} 을 그대로 돌려준다.
     *
     * <p>{@code READ_COMMITTED} 로 연다 — 기본 격리수준(MySQL REPEATABLE READ)이면 첫 {@code visibility()} 조회에서
     * 스냅샷이 고정돼, 동시에 먼저 읽음 처리가 커밋돼도 조건부 UPDATE 가 0건인 뒤의 {@code findVisible()} 이 옛 스냅샷의 {@code readAt
     * = null} 과 갱신 전 안 읽음 수를 돌려준다(리뷰 #608 R03). H2 는 기본이 READ_COMMITTED 라 통합 테스트로는 재현되지 않는다.
     */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Read markRead(Long accountId, Long notificationId) {
        Instant now = WebNotificationAccess.now();
        NotificationVisibility visibility = access.visibility(accountId, now);
        notifications.markRead(
                notificationId, accountId, now, visibility.windowStart(), visibility.categories());
        WebNotification notification =
                notifications
                        .findVisible(
                                notificationId,
                                accountId,
                                now,
                                visibility.windowStart(),
                                visibility.categories())
                        .orElseThrow(WebNotificationQueryService::notFound);
        return new Read(
                notification.getId(), notification.getReadAt(), unreadCount(accountId, visibility));
    }

    /** 노출 창 · 역할 범위 안의 본인 알림 한 건. 없으면 존재 여부를 흘리지 않고 404. */
    WebNotification visibleOrThrow(Long accountId, Long notificationId, Instant now) {
        NotificationVisibility visibility = access.visibility(accountId, now);
        return notifications
                .findVisible(
                        notificationId,
                        accountId,
                        now,
                        visibility.windowStart(),
                        visibility.categories())
                .orElseThrow(WebNotificationQueryService::notFound);
    }

    long unreadCount(Long accountId, NotificationVisibility visibility) {
        return notifications.countVisible(
                accountId,
                Long.MAX_VALUE,
                visibility.at(),
                visibility.windowStart(),
                visibility.categories(),
                true);
    }

    static BusinessException notFound() {
        return new BusinessException(ErrorCode.NOTIFICATION_NOT_FOUND, "알림을 찾을 수 없습니다.");
    }
}
