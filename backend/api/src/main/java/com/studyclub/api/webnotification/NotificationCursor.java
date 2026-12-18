package com.studyclub.api.webnotification;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;

/**
 * 이어보기 커서 — 스냅샷 경계({@code snapshotAt} · {@code snapshotMaxId}) + 마지막 행의 정렬 위치({@code deliverAt} ·
 * {@code id}). 불투명 문자열이며 서명하지 않는다. 고쳐 보내도 본인 알림의 범위만 바뀐다.
 */
record NotificationCursor(Instant snapshotAt, long snapshotMaxId, Instant deliverAt, long id) {

    /** 스냅샷을 믿는 시간. 넘으면 첫 페이지부터 다시. */
    /** 앱 인스턴스끼리 시계가 조금 어긋나도 바로 다음 쪽 요청을 거절하지 않는다. */
    private static final Duration CLOCK_SKEW = Duration.ofSeconds(5);

    static final Duration VALIDITY = Duration.ofHours(1);

    private static final String SEPARATOR = "|";

    String encode() {
        String raw =
                String.join(
                        SEPARATOR,
                        snapshotAt.toString(),
                        Long.toString(snapshotMaxId),
                        deliverAt.toString(),
                        Long.toString(id));
        return Base64.getUrlEncoder()
                .withoutPadding()
                .encodeToString(raw.getBytes(StandardCharsets.UTF_8));
    }

    /**
     * @throws BusinessException 형식 오류는 {@code INVALID_INPUT}, 스냅샷이 1시간보다 오래됐거나 미래면 {@code
     *     NOTIFICATION_SNAPSHOT_EXPIRED}
     */
    static NotificationCursor decode(String cursor, Instant now) {
        NotificationCursor decoded = parse(cursor);
        if (decoded.snapshotAt.isBefore(now.minus(VALIDITY))
                || decoded.snapshotAt.isAfter(now.plus(CLOCK_SKEW))) {
            throw new BusinessException(
                    ErrorCode.NOTIFICATION_SNAPSHOT_EXPIRED, "알림 목록을 처음부터 다시 불러와 주세요.");
        }
        return decoded;
    }

    private static NotificationCursor parse(String cursor) {
        try {
            String raw = new String(Base64.getUrlDecoder().decode(cursor), StandardCharsets.UTF_8);
            String[] parts = raw.split("\\|", -1);
            if (parts.length != 4) {
                throw new IllegalArgumentException("칸 수");
            }
            long maxId = Long.parseLong(parts[1]);
            long id = Long.parseLong(parts[3]);
            if (maxId < 0 || id < 0) {
                throw new IllegalArgumentException("음수");
            }
            return new NotificationCursor(
                    Instant.parse(parts[0]), maxId, Instant.parse(parts[2]), id);
        } catch (RuntimeException e) {
            throw new BusinessException(ErrorCode.INVALID_INPUT, "cursor 형식이 올바르지 않습니다.");
        }
    }
}
