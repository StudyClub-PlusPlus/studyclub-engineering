package com.studyclub.api.study;

import java.util.List;

/**
 * {@code latestStudyId} 는 그 프로그램의 가장 최근 기수다. 소개·설명·주제는 이 id 로 상세 API({@code GET
 * /api/admin/studies/{id}})에서 읽는다 — 같은 값을 여기서 한 번 더 내려 주면 상세 응답과 어긋날 자리가 생긴다.
 */
public record AdminStudyProgramListResponse(List<ProgramSummary> items) {

    /** 기수가 하나도 없는 프로그램이면 {@code latestStudyId} 는 null 이다 — 채워 넣을 값이 없다. */
    public record ProgramSummary(Long programId, String title, Long latestStudyId) {}
}
