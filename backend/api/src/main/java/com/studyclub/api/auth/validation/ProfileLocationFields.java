package com.studyclub.api.auth.validation;

/** 국가 · 도시를 함께 받는 요청. 도시는 국가의 도시 목록에서만 고를 수 있어 두 필드를 같이 봐야 한다. */
public interface ProfileLocationFields {

    String countryCode();

    String city();
}
