package com.studyclub.api.calendar;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import javax.crypto.Cipher;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

@Component
public class TokenCipher {

    private static final String PREFIX = "v1:";
    private static final int GCM_TAG_BITS = 128;
    private static final int IV_BYTES = 12;
    private static final int MIN_BLOB_BYTES = IV_BYTES + GCM_TAG_BITS / 8;

    // getInstanceStrong() 은 리눅스에서 /dev/random 을 기다리며 막힐 수 있다
    private final SecureRandom random = new SecureRandom();
    private final Map<String, SecretKey> keysById;
    private final String defaultKeyId;

    /** {@code keyId:base64(32바이트)} 를 쉼표로 잇는다. 첫 번째 키로 암호화하고, 나머지는 옛 암호문 복호화에만 쓴다. */
    public TokenCipher(@Value("${google.calendar.token-keys:}") String tokenKeys) {
        Map<String, SecretKey> parsed = new LinkedHashMap<>();
        if (StringUtils.hasText(tokenKeys)) {
            for (String entry : tokenKeys.split(",")) {
                String trimmed = entry.trim();
                if (trimmed.isEmpty()) {
                    continue;
                }
                int sep = trimmed.indexOf(':');
                if (sep <= 0 || sep == trimmed.length() - 1) {
                    throw new IllegalStateException("CALENDAR_TOKEN_KEYS 형식이 올바르지 않습니다.");
                }
                String id = trimmed.substring(0, sep);
                byte[] raw = Base64.getDecoder().decode(trimmed.substring(sep + 1));
                if (raw.length != 32) {
                    throw new IllegalStateException("CALENDAR_TOKEN_KEYS 는 32바이트 키여야 합니다.");
                }
                if (parsed.putIfAbsent(id, new SecretKeySpec(raw, "AES")) != null) {
                    throw new IllegalStateException("CALENDAR_TOKEN_KEYS 에 같은 키 ID 가 두 번 있습니다.");
                }
            }
        }
        this.keysById = Collections.unmodifiableMap(parsed);
        this.defaultKeyId = parsed.isEmpty() ? null : parsed.keySet().iterator().next();
    }

    public boolean isConfigured() {
        return defaultKeyId != null;
    }

    public String defaultKeyId() {
        return defaultKeyId;
    }

    public byte[] encrypt(String plain) {
        if (!isConfigured()) {
            throw new IllegalStateException("캘린더 토큰 암호화 키가 설정되지 않았습니다.");
        }
        try {
            byte[] iv = new byte[IV_BYTES];
            random.nextBytes(iv);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(
                    Cipher.ENCRYPT_MODE,
                    keysById.get(defaultKeyId),
                    new GCMParameterSpec(GCM_TAG_BITS, iv));
            byte[] ciphertext = cipher.doFinal(plain.getBytes(StandardCharsets.UTF_8));
            ByteBuffer buf = ByteBuffer.allocate(iv.length + ciphertext.length);
            buf.put(iv);
            buf.put(ciphertext);
            return (PREFIX + defaultKeyId + ":" + Base64.getEncoder().encodeToString(buf.array()))
                    .getBytes(StandardCharsets.UTF_8);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("캘린더 토큰 암호화 실패", e);
        }
    }

    /** 형식이 깨졌거나 키를 모르거나 변조됐으면 {@link IllegalArgumentException}. */
    public String decrypt(byte[] stored) {
        if (stored == null) {
            return null;
        }
        String text = new String(stored, StandardCharsets.UTF_8);
        if (!text.startsWith(PREFIX)) {
            throw new IllegalArgumentException("알 수 없는 토큰 암호문 형식입니다.");
        }
        String rest = text.substring(PREFIX.length());
        int sep = rest.indexOf(':');
        if (sep <= 0) {
            throw new IllegalArgumentException("토큰 암호문에 키 ID 가 없습니다.");
        }
        SecretKey key = keysById.get(rest.substring(0, sep));
        if (key == null) {
            throw new IllegalArgumentException("알 수 없는 암호화 키 ID 입니다.");
        }
        byte[] blob = Base64.getDecoder().decode(rest.substring(sep + 1));
        if (blob.length < MIN_BLOB_BYTES) {
            throw new IllegalArgumentException("토큰 암호문이 너무 짧습니다.");
        }
        ByteBuffer buf = ByteBuffer.wrap(blob);
        byte[] iv = new byte[IV_BYTES];
        buf.get(iv);
        byte[] ciphertext = new byte[buf.remaining()];
        buf.get(ciphertext);
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(GCM_TAG_BITS, iv));
            return new String(cipher.doFinal(ciphertext), StandardCharsets.UTF_8);
        } catch (GeneralSecurityException e) {
            throw new IllegalArgumentException("캘린더 토큰 복호화 실패", e);
        }
    }
}
