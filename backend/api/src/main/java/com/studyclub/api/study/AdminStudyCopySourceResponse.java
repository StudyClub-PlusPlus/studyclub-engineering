package com.studyclub.api.study;

import java.util.List;

/** 복제 원본 검색 결과 — 고를 때 보이는 ID·제목만 담는다. 원본 내용은 고른 뒤 상세 API 로 받는다. */
public record AdminStudyCopySourceResponse(
        List<CopySource> items, long total, int offset, int limit) {

    public record CopySource(Long studyId, String title) {}
}
