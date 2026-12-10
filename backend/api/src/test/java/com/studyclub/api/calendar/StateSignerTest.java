package com.studyclub.api.calendar;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class StateSignerTest {

    private static final Instant NOW = Instant.parse("2026-12-01T00:00:00Z");

    private final StateSigner signer =
            new StateSigner("state-secret-for-unit-test", JsonMapper.builder().build());

    private static void assertInvalid(Runnable call) {
        assertThatThrownBy(call::run)
                .isInstanceOf(BusinessException.class)
                .extracting(e -> ((BusinessException) e).errorCode())
                .isEqualTo(ErrorCode.CALENDAR_AUTHORIZATION_INVALID);
    }

    @Test
    @DisplayName("성공 - 같은 계정이 10분 안에 돌려준 state 는 통과한다")
    void verifies() {
        String state = signer.sign(7L, NOW);

        assertThat(signer.verifyAccountId(state, 7L, NOW.plus(Duration.ofMinutes(9))))
                .isEqualTo(7L);
    }

    @Test
    @DisplayName("실패 - 서명 한 글자를 바꾸면 400 CALENDAR_AUTHORIZATION_INVALID")
    void tamperedSignature() {
        String state = signer.sign(7L, NOW);
        char last = state.charAt(state.length() - 1);
        String tampered = state.substring(0, state.length() - 1) + (last == 'A' ? 'B' : 'A');

        assertInvalid(() -> signer.verifyAccountId(tampered, 7L, NOW));
    }

    @Test
    @DisplayName("실패 - 본문(계정)을 바꾸고 옛 서명을 붙여도 거절한다")
    void tamperedBody() {
        String mine = signer.sign(7L, NOW);
        String other = signer.sign(8L, NOW);
        String forged =
                other.substring(0, other.lastIndexOf('.')) + mine.substring(mine.lastIndexOf('.'));

        assertInvalid(() -> signer.verifyAccountId(forged, 8L, NOW));
    }

    @Test
    @DisplayName("실패 - 10분이 지난 state 는 거절한다")
    void expired() {
        String state = signer.sign(7L, NOW);

        assertInvalid(() -> signer.verifyAccountId(state, 7L, NOW.plus(Duration.ofMinutes(11))));
    }

    @Test
    @DisplayName("실패 - 다른 계정이 만든 state 로 콜백하면 거절한다 (다른 계정 콜백 · CSRF)")
    void otherAccount() {
        String state = signer.sign(7L, NOW);

        assertInvalid(() -> signer.verifyAccountId(state, 8L, NOW));
    }

    @Test
    @DisplayName("실패 - 다른 비밀키로 서명한 state 는 거절한다")
    void otherSecret() {
        String state =
                new StateSigner("another-secret", JsonMapper.builder().build()).sign(7L, NOW);

        assertInvalid(() -> signer.verifyAccountId(state, 7L, NOW));
    }
}
