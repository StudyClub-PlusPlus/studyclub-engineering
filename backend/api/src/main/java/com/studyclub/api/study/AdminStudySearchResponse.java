package com.studyclub.api.study;

import java.util.List;

/** 가벼운 스터디 검색 결과 — 고를 때 보이는 ID·제목만 담는다. 내용은 고른 뒤 상세 API 로 받는다. */
public record AdminStudySearchResponse(List<Item> items, long total, int offset, int limit) {

    public record Item(Long studyId, String title) {}
}
