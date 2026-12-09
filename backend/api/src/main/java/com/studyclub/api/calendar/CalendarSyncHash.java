package com.studyclub.api.calendar;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;

public final class CalendarSyncHash {

    private CalendarSyncHash() {}

    public static String of(String summary, Instant start, String description) {
        String payload =
                summary
                        + "|"
                        + start.toEpochMilli()
                        + "|"
                        + (description == null ? "" : description);
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(payload.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(hash.length * 2);
            for (byte b : hash) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }
}
