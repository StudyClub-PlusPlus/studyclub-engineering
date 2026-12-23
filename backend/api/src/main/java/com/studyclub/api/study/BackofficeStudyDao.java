package com.studyclub.api.study;

import com.studyclub.domain.study.Study;
import java.time.Instant;
import java.util.List;

interface BackofficeStudyDao {

    /** 검색·모집·신청 폼을 포함한 모든 조건과 정렬을 DB에서 적용한 페이지. */
    List<Study> getStudies(BackofficeStudyListFilter filter, Instant asOf, int offset, int limit);

    long count(BackofficeStudyListFilter filter, Instant asOf);

    /** {@link #getStudies} 와 같은 조건으로 ID·제목만 읽는다. 제목이 검색어와 같은 것 먼저, 나머지는 ID 내림차순. */
    List<IdAndTitle> getIdAndTitles(
            BackofficeStudyListFilter filter, Instant asOf, int offset, int limit);

    record IdAndTitle(Long id, String title) {}
}
