# PRD: 01-planning/stories/crew-my-club/PRD.md (ST-044) · 캡틴 편집은 captain-club-monthly-attendance/PRD.md (ST-043) 완료 기준 8
# 대응표: docs/frontend-development-guide/core-e2e-prd-map.md
# 예정 명세. .meta.ts의 prdScenarios는 부분 화면 근거이며 전체 행동을 증명하지 않는다.
@planned @ST-044
Feature: ST-044 크루는 클럽 기수의 출석 판을 볼 수 있다.

  Background:
    Given 클럽 기수(얼리버드 9월 · WeeklyX 9월)에 참여한 회원이 로그인되어 있다
    And 시각은 2026-09-16(KST)로 고정되어 있다

  @CORE-ST-044-S01 @CORE-ST-044-S02 @catalog-partial
  Scenario: CORE-ST-044-S01 멤버 × 그 달 날짜 판 · 내 줄 맨 위
    When 크루로 /ko/my/joined/11/schedule 에 들어간다
    Then 첫 탭(출석)에 그 기수 멤버 전원 × 1일~말일 판이 보인다
    And 내 줄이 「나」와 함께 맨 위에 있다
    # 부분 실행 근거: my-joined-club--crew · smoke 「크루는 탭이 「출석」 하나이고 판을 보기만 한다」

  @CORE-ST-044-S03 @catalog-partial
  Scenario: CORE-ST-044-S03 참여한 달만 넘기기
    When 제목 옆 「‹」를 누른다
    Then 내가 참여한 이전 기수(7월)로 넘어가고, 참여하지 않은 8월은 건너뛴다
    # 부분 실행 근거: ClubAttendanceSection.test.tsx

  @CORE-ST-044-S04 @CORE-ST-044-S05 @catalog-partial
  Scenario: CORE-ST-044-S04 출석률 · 출석 일수 · 날마다 출석 수 · 보기 전용
    Then 사람별 출석률 · 출석 일수와 맨 아래 「출석 · 지각」 줄이 보인다
    And 칸은 누를 수 없고 제목 옆 「?」에 입력 주체와 칸 글자의 뜻이 있다
    # 부분 실행 근거: my-joined-club--crew, my-joined-club--board-help

  @CORE-ST-044-S06 @CORE-ST-043-S08 @catalog-partial
  Scenario: CORE-ST-044-S06 캡틴은 같은 자리에서 편집
    When 캡틴으로 /ko/my/joined/14/schedule 에 들어간다
    Then 탭은 「출석 · 공지」이고 백오피스 출석부와 같은 편집 판(작업 바 · 고르기 · 저장)이 보인다
    And 칸을 고치면 달 넘기기가 닫히고, 저장하면 같은 admin API 로 반영된다
    # 부분 실행 근거: my-joined-club--captain · smoke 「캡틴은 칸을 눌러 고치면 …」

  @CORE-ST-044-S07 @catalog-partial
  Scenario: CORE-ST-044-S07 정보 카드에 캡틴
    Then 정보 카드의 네비게이터 자리에 「캡틴 · 이름」이 있고 스터디 시간 칸이 없다
    # 부분 실행 근거: my-joined-club--crew

  @CORE-ST-044-S08
  Scenario: CORE-ST-044-S08 그 기수 멤버가 아니면 차단
    When 멤버가 아닌 회원이 주소로 들어간다
    Then 서버가 403 이고 「이 스터디의 일정을 볼 수 없습니다.」가 보인다

  @CORE-ST-044-S09 @catalog-partial
  Scenario: CORE-ST-044-S09 내 스터디룸 클럽 카드는 날짜로
    When /ko/my/joined 를 연다
    Then 클럽 카드는 기간 1일~말일, 크루 「16일째 · 출석 N일 · 출석률」, 캡틴 「16일째 · 멤버 N · 출석률」로 보인다
    And 주간 일정에 클럽 회차가 없다
    And 완주한 클럽 카드는 「출석한 날 / 그 달 날짜 수 일」이다
    # 부분 실행 근거: my-joined--club, my-joined--ended
