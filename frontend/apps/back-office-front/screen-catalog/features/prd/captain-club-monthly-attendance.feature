# PRD: 01-planning/stories/captain-club-monthly-attendance/PRD.md
# 대응표: docs/frontend-development-guide/admin-e2e-prd-map.md
# 자동화 예정 명세. 이 파일만으로 실행·검증된 것으로 보지 않는다.
@planned @ST-043
Feature: ST-043 캡틴은 클럽 기수의 월간 출석부를 입력할 수 있다.

  Background:
    Given 캡틴으로 인증되어 있고 얼리버드 10월 기수(40) · 9월 기수(39)가 있다
    And 시각은 2026-10-16(KST), API 응답은 고정되어 있다 (club-attendance.meta.ts)

  @BO-ST-043-S01 @AC-1
  Scenario: BO-ST-043-S01 멤버 × 그 달 날짜 판
    When /studies/40?tab=attendance 를 연다
    Then 닉네임 · 신청 답(「출석부 표시」 질문마다 한 열, 머리는 질문 제목) · 1일~말일 칸 · 사람별 출석률 · 날마다 출석 수가 보이고 일정 탭이 없다

  @BO-ST-043-S02 @AC-2 @AC-4
  Scenario: BO-ST-043-S02 칸 누르기 · 저장 · 변경 취소
    When 빈 칸을 누른다
    Then 출석으로 바뀌고 저장 전 테두리 · 「저장 안 한 칸 1」이 보인다

  @BO-ST-043-S03 @AC-3
  Scenario: BO-ST-043-S03 여러 사람 한 날짜 일괄 변경
    When 사람을 고르고 날짜 · 기록을 고른다
    Then 고른 사람의 그 날짜 칸이 바로 바뀐다

  @BO-ST-043-S05 @AC-5
  Scenario: BO-ST-043-S05 오늘 뒤 칸은 휴가만 · 참여 중단 뒤 칸 잠김
    When 오늘 뒤 빈 칸을 누른다
    Then 휴가가 되고, 한 번 더 누르면 기록 없음으로 돌아온다
    And 참여 중단한 날 뒤 칸은 누를 수 없다

  @BO-ST-043-S06 @AC-6
  Scenario: BO-ST-043-S06 참여 중단 · 취소
    When 고른 사람을 참여 중단한다
    Then 확인 창에 오늘 날짜로 끝나고 이어서 참여에서 빠진다는 것이 보인다

  @BO-ST-043-S07 @AC-7
  Scenario: BO-ST-043-S07 위 요약 칸
    Then 상세 위 출석률 칸이 이번 기수 값(지각 0.5일)이다

  @BO-ST-043-S09 @BO-ST-043-S10 @AC-9 @AC-10
  Scenario: BO-ST-043-S09 달 넘기기 · 지난 기수
    When 「‹」로 9월 기수로 넘어간다
    Then 기록은 고칠 수 있고 참여 중단 · 취소는 없다
    And 저장 안 한 칸이 있으면 화살표가 닫힌다

  @BO-ST-043-V01
  Scenario: BO-ST-043-V01 기본 화면 (데스크톱 · 휴대폰)

  @BO-ST-043-V02
  Scenario: BO-ST-043-V02 「?」 칸 글자 설명
