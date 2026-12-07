package com.studyclub.api.calendar;

import com.studyclub.common.error.BusinessException;
import com.studyclub.common.error.ErrorCode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import tools.jackson.databind.ObjectMapper;

@Component
public class StateSigner {

    private static final Duration TTL = Duration.ofMinutes(10);

    private final byte[] secret;
    private final ObjectMapper objectMapper;

    public StateSigner(
            @Value("${google.calendar.state-secret:}") String secret, ObjectMapper objectMapper) {
        this.secret =
                StringUtils.hasText(secret) ? secret.getBytes(StandardCharsets.UTF_8) : new byte[0];
        this.objectMapper = objectMapper;
    }

    public boolean isConfigured() {
        return secret.length > 0;
    }

    public String sign(long accountId, Instant now) {
        requireConfigured();
        Payload payload = new Payload(accountId, now.plus(TTL).toEpochMilli());
        try {
            String json = objectMapper.writeValueAsString(payload);
            String body =
                    Base64.getUrlEncoder()
                            .withoutPadding()
                            .encodeToString(json.getBytes(StandardCharsets.UTF_8));
            String sig = hmac(body);
            return body + "." + sig;
        } catch (Exception e) {
            throw new IllegalStateException("state 생성 실패", e);
        }
    }

    public long verifyAccountId(String state, long expectedAccountId, Instant now) {
        requireConfigured();
        if (!StringUtils.hasText(state) || state.length() > 2000) {
            throw new BusinessException(ErrorCode.CALENDAR_AUTHORIZATION_INVALID);
        }
        int dot = state.lastIndexOf('.');
        if (dot <= 0) {
            throw new BusinessException(ErrorCode.CALENDAR_AUTHORIZATION_INVALID);
        }
        String body = state.substring(0, dot);
        String sig = state.substring(dot + 1);
        if (!MessageDigest.isEqual(
                hmac(body).getBytes(StandardCharsets.US_ASCII),
                sig.getBytes(StandardCharsets.US_ASCII))) {
            throw new BusinessException(ErrorCode.CALENDAR_AUTHORIZATION_INVALID);
        }
        try {
            byte[] json = Base64.getUrlDecoder().decode(body);
            Payload payload = objectMapper.readValue(json, Payload.class);
            if (payload.accountId() != expectedAccountId) {
                throw new BusinessException(ErrorCode.CALENDAR_AUTHORIZATION_INVALID);
            }
            if (now.toEpochMilli() > payload.expiresAt()) {
                throw new BusinessException(ErrorCode.CALENDAR_AUTHORIZATION_INVALID);
            }
            return payload.accountId();
        } catch (BusinessException e) {
            throw e;
        } catch (Exception e) {
            throw new BusinessException(ErrorCode.CALENDAR_AUTHORIZATION_INVALID);
        }
    }

    private void requireConfigured() {
        if (!isConfigured()) {
            throw new BusinessException(
                    ErrorCode.EXTERNAL_SERVICE_ERROR, "캘린더 OAuth state 키가 설정되지 않았습니다.");
        }
    }

    private String hmac(String body) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            return Base64.getUrlEncoder()
                    .withoutPadding()
                    .encodeToString(mac.doFinal(body.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new IllegalStateException("state 서명 실패", e);
        }
    }

    private record Payload(long accountId, long expiresAt) {}
}
