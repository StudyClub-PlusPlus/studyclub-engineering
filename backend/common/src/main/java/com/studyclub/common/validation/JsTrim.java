package com.studyclub.common.validation;

import java.util.regex.Pattern;

/**
 * 화면의 {@code String.prototype.trim()} 과 같은 기준으로 앞뒤 공백을 지운다 — 화면과 서버가 같은 값을 「빈 값」으로 본다.
 *
 * <p>Java {@link String#strip()} 은 NBSP(U+00A0) · U+202F · BOM(U+FEFF) 을 남기고, 반대로 U+001C~001F 는
 * 지운다. 그래서 화면이 「필수」로 막는 값을 서버가 받거나 그 반대가 된다. 입력을 서버에서 다시 정리하는 곳은 이 클래스를 쓴다.
 */
public final class JsTrim {

    private static final String JS_WHITESPACE =
            "[\\t\\n\\u000B\\f\\r \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF]";

    private static final Pattern EDGE_WHITESPACE =
            Pattern.compile("^" + JS_WHITESPACE + "+|" + JS_WHITESPACE + "+$");

    private JsTrim() {}

    /** 앞뒤 공백을 JS {@code trim()} 과 같은 기준으로 지운다. null 은 null. */
    public static String trim(String value) {
        if (value == null) {
            return null;
        }
        return EDGE_WHITESPACE.matcher(value).replaceAll("");
    }
}
