# PRD: 01-planning/stories/captain-reregister-cohort/PRD.md
# 대응표: docs/frontend-development-guide/admin-e2e-prd-map.md
# 자동화 예정 명세. 이 파일만으로 실행·검증된 것으로 보지 않는다.
@planned @ST-021
Feature: ST-021 캡틴은 기존 스터디를 재등록할 수 있다(기수제).

  Background:
    Given 캡틴으로 인증되어 있고 해당 PRD의 대상 화면에 접근할 수 있다
    And 시각과 API 응답은 시나리오 조건에 맞는 테스트 데이터로 고정되어 있다

# 실행 카탈로그(표시 상태 일부): study-detail--next-cohort
  @BO-ST-021-S01 @AC-1 @AC-2 @AC-3 @AC-4 @AC-5 @catalog-partial
  Scenario: BO-ST-021-S01 다음 달 기수 창
    When 진행 중인 클럽 기수 상세에서 다음 달 기수 만들기를 누른다
    Then 진행 중인 클럽 기수 스터디 상세 머리의 「다음 달 기수 만들기」
    And 창에 새 기수 요약 표시 — 제목 · 기간(다음 달 1일~말일, 연도 포함) · 모집 마감(이번 달 말일) · 기타 복사 항목. 날짜 고르기 없음
    And 정원 기본값은 이번 기수 값, 수정 가능 — 이어서 참여 인원 미만 차단
    And 이어서 참여 목록 — 참여 중인 멤버 닉네임 전원, 고르기 없음. 설명은 「?」
    And 뺄 사람은 출석 탭에서 참여 중단 안내 · 「출석 탭으로」 이동

  @BO-ST-021-S02 @AC-6 @AC-7 @AC-8
  Scenario: BO-ST-021-S02 미공개로 만들기
    When 「미공개로 만들기」를 누르고 이번 기수 상세를 다시 연다
    Then 「미공개로 만들기」로 다음 달 기수 생성 · 참여 중인 멤버 전원 명단 등록
    And 다음 달 기수가 이미 있으면 버튼 닫힘
    And 공개(모집 시작)는 스터디와 같은 「사이트 공개」

  @BO-ST-021-V01
  Scenario: BO-ST-021-V01 기본
    When 진행 중인 클럽 기수 상세에서 창을 연다
    Then 이번 기수 정원과 이어서 참여 명단이 채워진 창

  @BO-ST-021-V02
  Scenario: BO-ST-021-V02 검증 실패
    When 정원을 이어서 참여 인원보다 작게 넣는다
    Then 정원 칸 오류 / `이어서 참여하는 N명보다 작을 수 없습니다.` · 만들기 잠김

  @BO-ST-021-V03
  Scenario: BO-ST-021-V03 처리중
    When 만들기 응답을 기다린다
    Then 만들기 잠김 · 창이 닫히지 않음

  @BO-ST-021-V04
  Scenario: BO-ST-021-V04 완료
    When 만들기가 성공한다
    Then 새 기수 상세로 이동 / `다음 달 기수를 미공개로 만들었습니다 · N명 이어서 참여`
