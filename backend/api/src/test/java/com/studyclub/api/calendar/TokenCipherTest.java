package com.studyclub.api.calendar;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class TokenCipherTest {

    private static String key(int fill) {
        byte[] raw = new byte[32];
        java.util.Arrays.fill(raw, (byte) fill);
        return Base64.getEncoder().encodeToString(raw);
    }

    private static final String V1 = "v1:" + key(1);
    private static final String V2 = "v2:" + key(2);

    @Test
    @DisplayName("암호화한 토큰은 같은 키로 복호화된다")
    void roundTrip() {
        TokenCipher cipher = new TokenCipher(V1);

        byte[] stored = cipher.encrypt("refresh-token");

        assertThat(cipher.decrypt(stored)).isEqualTo("refresh-token");
        assertThat(new String(stored, StandardCharsets.UTF_8)).doesNotContain("refresh-token");
    }

    @Test
    @DisplayName("설정의 첫 번째 키가 기본 암호화 키다 — 키 교체 때 새 키를 앞에 두면 새 키로 암호화된다")
    void firstConfiguredKeyIsDefault() {
        for (int i = 0; i < 20; i++) {
            String id = "k" + i;
            TokenCipher cipher =
                    new TokenCipher(id + ":" + key(i) + ",z:" + key(99) + ",a:" + key(98));
            assertThat(cipher.defaultKeyId()).isEqualTo(id);
        }
        assertThat(new TokenCipher(V2 + "," + V1).defaultKeyId()).isEqualTo("v2");
        assertThat(new TokenCipher(V1 + "," + V2).defaultKeyId()).isEqualTo("v1");
    }

    @Test
    @DisplayName("키 교체 — 옛 키로 만든 암호문도 새 설정(새 키 + 옛 키)으로 복호화되고, 새 암호문은 새 키로 만든다")
    void keyRotation() {
        byte[] old = new TokenCipher(V1).encrypt("old-token");
        TokenCipher rotated = new TokenCipher(V2 + "," + V1);

        assertThat(rotated.decrypt(old)).isEqualTo("old-token");
        assertThat(new String(rotated.encrypt("new-token"), StandardCharsets.UTF_8))
                .startsWith("v1:v2:");
    }

    @Test
    @DisplayName("실패 - 옛 키를 설정에서 빼면 그 키의 암호문은 IllegalArgumentException")
    void unknownKeyRejected() {
        byte[] old = new TokenCipher(V1).encrypt("old-token");

        assertThatThrownBy(() -> new TokenCipher(V2).decrypt(old))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("실패 - 변조한 암호문은 GCM 인증에 걸려 IllegalArgumentException")
    void tamperedRejected() {
        TokenCipher cipher = new TokenCipher(V1);
        String stored = new String(cipher.encrypt("refresh-token"), StandardCharsets.UTF_8);
        String body = stored.substring("v1:v1:".length());
        byte[] blob = Base64.getDecoder().decode(body);
        blob[blob.length - 1] ^= 1;
        byte[] tampered =
                ("v1:v1:" + Base64.getEncoder().encodeToString(blob))
                        .getBytes(StandardCharsets.UTF_8);

        assertThatThrownBy(() -> cipher.decrypt(tampered))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName(
            "실패 - 키 ID 구분자가 없거나 본문이 IV 보다 짧은 손상 입력은 IllegalArgumentException (인덱스 · 버퍼 예외가 새지 않게)")
    void malformedRejected() {
        TokenCipher cipher = new TokenCipher(V1);
        String shortBlob = Base64.getEncoder().encodeToString(new byte[4]);

        for (String broken : new String[] {"v1:", "v1:nokey", "v1::abc", "v1:v1:" + shortBlob}) {
            assertThatThrownBy(() -> cipher.decrypt(broken.getBytes(StandardCharsets.UTF_8)))
                    .as(broken)
                    .isInstanceOf(IllegalArgumentException.class);
        }
    }

    @Test
    @DisplayName("실패 - 같은 키 ID 를 두 번 적으면 설정 오류로 막는다 — 어느 키가 쓰일지 모호해진다")
    void duplicateKeyIdRejected() {
        assertThatThrownBy(() -> new TokenCipher(V1 + ",v1:" + key(5)))
                .isInstanceOf(IllegalStateException.class);
    }
}
