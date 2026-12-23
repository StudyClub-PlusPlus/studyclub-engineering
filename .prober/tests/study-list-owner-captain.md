# 백오피스 스터디 목록 · 담당 캡틴 열 (ST-022)

[captain-list-all-studies PRD](../../01-planning/stories/captain-list-all-studies/PRD.md) · [스터디 API 명세](../../specs/study/spec.md#스터디-목록-조회-백오피스) · [정렬](../../specs/dashboard/spec.md)

로컬 테스트 환경에서 캡틴 계정 두 개(닉네임 `가캡틴`, `나캡틴`)를 준비한다. `가캡틴` 이 스터디 A 를 등록한다.

| ID | 절차 | 기대 결과 |
|---|---|---|
| OWNER-01 | 백오피스 `/studies` 를 연다 | 「스터디 상태」 오른쪽에 「담당 캡틴」 열이 있고 「작성자」 열도 남아 있다. A 행은 두 열 모두 `가캡틴` 이다 |
| OWNER-02 | A 상세의 신청자 탭에서 담당 캡틴을 `나캡틴` 으로 바꾸고 목록으로 돌아와 새로고침한다 | A 행의 담당 캡틴은 `나캡틴`, 작성자는 `가캡틴` 그대로다 |
| OWNER-03 | 담당 캡틴이 비어 있는 스터디(옛 데이터) 행을 본다 | 담당 캡틴 칸이 「없음」 |
| OWNER-04 | 「담당 캡틴」 머리를 두 번 누른다 | 주소가 `sort=ownerCaptain:asc` → `ownerCaptain:desc` 로 바뀌고 닉네임 순서가 뒤집힌다. 담당 캡틴이 없는 행은 두 방향 모두 맨 뒤다 |
| OWNER-05 | `GET /api/admin/studies?sort=OWNER_CAPTAIN_ASC` 를 캡틴 토큰으로 부른다 | 200. 각 항목에 `ownerCaptain`(`accountId` · `nickname`) 과 `cohortMonth` 가 있고 이메일은 없다 |
| OWNER-06 | 1월 클럽 기수(제목에 월이 없음)를 두고 헤더 시간대를 미국 LA 로 바꾼다 | 제목 옆 배지가 「2027년 1월」 그대로다 |
| OWNER-07 | 제목에 「11월」이 들어간 1월 클럽 기수와 일반 스터디를 목록에서 본다 | 클럽 행에는 「2027년 1월」 배지가 있고 스터디 행에는 배지가 없다 |
