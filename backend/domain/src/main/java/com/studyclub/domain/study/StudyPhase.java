package com.studyclub.domain.study;

/**
 * 사용자 사이트 목록 탭 — 저장하지 않고 매 조회마다 계산한다. 진행(시작 전 · 진행 중 · 종료)과 모집(모집중 · 마감)을 사용자가 보는 단계 하나로 접는다. 진행
 * 중에도 모집은 열려 있을 수 있어, 그 스터디는 {@code ONGOING} 이고 {@code canApply} 가 따로 말한다.
 *
 * <p>판정 순서는 {@link Study#phase} 가 정본이다. 선언 순서가 기본 정렬 순서다.
 */
public enum StudyPhase {
    /** 시작 전이고 모집 중이다. */
    RECRUITING,
    /** 시작 전이고 모집이 마감됐다 — 합격한 크루가 시작을 기다린다. */
    UPCOMING,
    /** 시작했고 아직 끝나지 않았다. 모집이 열려 있으면 추가 모집 중이다. */
    ONGOING,
    /** 운영자가 종료했거나 종료 시각이 지났다. */
    CLOSED
}
