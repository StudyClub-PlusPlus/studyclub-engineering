package com.studyclub.domain.application;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;

/**
 * 신청 폼 질문 목록의 지문 — 질문을 화면 순서로 {@code [id, label, type, required, options, allowOther]} 배열로 만든 정규
 * JSON 의 SHA-256 16진수 (specs/study-application 「신청 질문의 보존」). 저장하지 않고 요청마다 계산한다.
 */
public final class ApplicationQuestionVersion {

    private ApplicationQuestionVersion() {}

    public static String of(List<ApplicationQuestionSnapshot> questions) {
        StringBuilder json = new StringBuilder("[");
        for (int i = 0; i < questions.size(); i++) {
            ApplicationQuestionSnapshot question = questions.get(i);
            if (i > 0) {
                json.append(',');
            }
            json.append('[');
            string(json, question.id()).append(',');
            string(json, question.label()).append(',');
            string(json, question.type().name()).append(',');
            json.append(question.required()).append(",[");
            List<String> options = question.options();
            for (int j = 0; j < options.size(); j++) {
                if (j > 0) {
                    json.append(',');
                }
                string(json, options.get(j));
            }
            json.append("],").append(question.allowOther()).append(']');
        }
        return sha256(json.append(']').toString());
    }

    // JSON 문자열 — 따옴표 · 역슬래시 · 제어 문자만 이스케이프한다. 같은 질문이면 언제나 같은 글이 나온다
    private static StringBuilder string(StringBuilder out, String value) {
        // 저장 검증 전에 들어간 옛 폼은 제목이 비어 있을 수 있다
        if (value == null) {
            return out.append("null");
        }
        out.append('"');
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c == '"' || c == '\\') {
                out.append('\\').append(c);
            } else if (c < 0x20) {
                out.append(String.format("\\u%04x", (int) c));
            } else {
                out.append(c);
            }
        }
        return out.append('"');
    }

    private static String sha256(String text) {
        try {
            byte[] digest =
                    MessageDigest.getInstance("SHA-256")
                            .digest(text.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 을 쓸 수 없습니다.", e);
        }
    }
}
