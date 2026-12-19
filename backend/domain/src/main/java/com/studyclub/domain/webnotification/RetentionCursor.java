package com.studyclub.domain.webnotification;

import java.time.Instant;

/**
 * 정리 후보 한 건 — {@code (시각, ID)} 키셋의 다음 위치를 이 값에서 잇는다. 시각은 알림이면 {@code EXPIRES_AT}, 발생 건이면 {@code
 * UPDATED_AT} 이다.
 */
public record RetentionCursor(Long id, Instant at) {}
