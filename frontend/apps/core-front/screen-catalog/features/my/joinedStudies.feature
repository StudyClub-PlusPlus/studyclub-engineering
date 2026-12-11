# PRD 연결 정본: docs/frontend-development-guide/core-e2e-prd-map.md
# 설명용 명세. 실제 실행 범위는 .meta.ts의 assertions·steps이며 전체 행동 완료를 뜻하지 않는다.
Feature: 내 스터디 — 크루 참여 스터디 모음 (crew-joined-studies)

  Background:
    Given 온보딩을 완료한 회원이 로그인되어 있다

  Scenario: 비로그인 사용자의 접근 시도
    Given 로그인되지 않은 사용자
    When /ko/my/joined 페이지에 접속한다
    Then /ko/login?next=%2Fko%2Fmy%2Fjoined 경로로 리다이렉트된다

  Scenario: 온보딩 미완료 사용자의 접근 시도
    Given 온보딩이 완료되지 않은 로그인 사용자
    When /ko/my/joined 페이지에 접속한다
    Then 온보딩(/ko/onboarding) 페이지로 리다이렉트된다

  Scenario: 기본 화면 로드 (참여중 탭 & 주간 일정)
    When /ko/my/joined 페이지에 접속한다
    Then 상단에 "내 스터디" 페이지 제목이 표시된다
    And 상단에 주간 일정("이번 주 일정 YYYY년 M월") 그리드가 7칸(월~일)으로 렌더링된다
    And 참여 상태 세그먼트 탭 중 "참여중" 탭이 기본 선택되어 있다
    And 참여 중인 스터디 카드 목록이 렌더링된다

  Scenario: 프로필 시간대로 일정 표시
    Given 프로필 시간대가 뉴욕·토론토로 설정되어 있다
    When 내 스터디룸을 연다
    Then 주간 일정과 카드의 날짜·시각은 프로필 시간대로 표시된다
    And 상단에 "내 시간대: 뉴욕·토론토(ET)"가 표시된다
    And 회차 약칭은 날짜에 따라 EDT 또는 EST로 표시된다
    And KST/PDT 전환 탭은 표시하지 않는다

  Scenario: 주간 일정 주 이동
    Given 주간 일정이 표시되어 있다
    When "다음 주" 이동 버튼을 클릭한다
    Then 주간 일정이 다음 주로 변경되고 제목이 "주간 일정 YYYY년 M월"로 변경된다
    When "이전 주" 이동 버튼을 클릭한다
    Then 현재 주의 일정("이번 주 일정 YYYY년 M월")으로 돌아온다

  Scenario: 참여 상태 탭 변경 필터링
    When "시작전" 탭을 클릭한다
    Then 시작 전 스터디 카드만 목록에 남고 정렬은 "다음 회차 순"으로 유지된다
    When "참여 종료" 탭을 클릭한다
    Then 참여가 종료된 스터디 카드만 남고 정렬이 "종료일 최근 순"으로 자동 전환된다
    And 완주한 스터디 카드가 참여 중단 스터디보다 상단에 우선 배치된다
    When "전체" 탭을 클릭한다
    Then 모든 참여 스터디가 표시된다

  Scenario: 참여 종료 탭에서 완주 카드와 참여 중단 카드 구분
    Given "참여 종료" 탭이 선택되어 있다
    Then 완주 스터디 카드는 골드/앰버 테두리와 "완주" 배지, 완주 점수판("완주를 축하합니다!")이 표시된다
    And 참여 중단(withdrawn) 카드는 회색 "종료" 배지와 "다음 일정 없음" 문구가 표시되며 클릭할 수 없다

  Scenario: 역할 드롭다운 필터링
    Given 운영하는 스터디(캡틴 또는 네비게이터)가 하나 이상 있다
    When 역할 드롭다운에서 "운영 (캡틴·네비게이터)"을 선택한다
    Then 내가 캡틴 또는 네비게이터로 맡은 스터디만 목록에 남는다
    When "참여 (크루)"를 선택한다
    Then 일반 크루로 참여한 스터디만 목록에 남는다

  Scenario: 정렬 드롭다운 순서 변경
    When 정렬 드롭다운에서 "이름 순"을 선택한다
    Then 스터디 카드가 한글 가나다순으로 정렬되고 1페이지로 이동한다

  Scenario: 카드 클릭 시 스터디 일정으로 이동
    Given 참여중인 스터디 카드가 목록에 보인다
    When 스터디 카드를 클릭한다
    Then 해당 스터디의 스터디 일정(/ko/my/joined/:id/schedule) 화면으로 이동한다

  Scenario: 클럽 기수 카드는 회차 대신 날짜로 (ST-044)
    Given 시각이 2026-09-16(KST)이고 얼리버드 9월(크루) · WeeklyX 9월(캡틴) 기수에 참여 중이다
    When /ko/my/joined 를 연다
    Then 클럽 카드의 기간은 1일 ~ 말일이다
    And 크루 카드는 「16일째 · 출석 N일 · 출석률」, 캡틴 카드는 「16일째 · 멤버 N · 출석률」이다
    And 주간 일정에 클럽 회차가 없다
