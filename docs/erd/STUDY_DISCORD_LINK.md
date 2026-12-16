# STUDY_DISCORD_LINK — 프로그램 ↔ 디스코드 식별자

프로그램(스터디 · 클럽) 하나가 쓰는 디스코드 카테고리·역할 ID. 봇이 아는 건 `DISCORD_STUDY_ID` 뿐이라
그걸 프로그램으로 바꾸는 자리가 필요하다.
봇 계약: [discord-development-guide/api/summary.md](../discord-development-guide/api/summary.md)

연결은 기수(`STUDY`)가 아니라 **프로그램**(`STUDY_PROGRAM`)에 건다 (V81, 2026-12-15 결정 · ZAPP #235).
클럽은 달이 바뀌어도 같은 카테고리 · 역할을 쓰기 때문이다. 일반 스터디는 프로그램 하나에 기수 하나라 기수에 거는 것과 결과가 같다.
어느 기수의 일인지는 읽는 쪽이 정한다 — 역할은 그 프로그램의 어느 기수든 참여 중(`ACTIVE`)인지, 디스코드 출석은 그날이 속한 달(`STUDY.COHORT_MONTH`)의 기수
([specs/discord-study-link/spec.md](../../specs/discord-study-link/spec.md) 「프로그램 단위 연결」).

## 컬럼

| 컬럼 | 타입 | NULL | 설명 |
|---|---|---|---|
| ID | BIGINT PK | N | |
| PROGRAM_ID | BIGINT → STUDY_PROGRAM | N | 이 카테고리를 쓰는 프로그램. FK 제약은 없다 (V21 의 `STUDY_ID` 도 없었다) |
| DISCORD_STUDY_ID | VARCHAR(20) | N | 스터디 카테고리 채널의 snowflake. `create-study` 응답 |
| DISCORD_ROLE_ID | VARCHAR(20) | N | 스터디 전용 역할의 snowflake. `create-study` 응답 |

snowflake 는 **문자열**이다 (`^[0-9]{17,20}$`). `BIGINT` 로 받으면 프론트·봇의 JS 정밀도에서 깨진다.

## 관계
- 1 : 0..1 [STUDY_PROGRAM](./STUDY_PROGRAM.md) — 디스코드를 아직 연결하지 않은 프로그램이 정상이다 (봇이 없거나 호출이 실패하면 연결 없이 등록된다).
  그 프로그램의 기수([STUDY](./STUDY.md))는 모두 이 연결을 같이 쓴다

## 상태
없음. 연결/해제는 행 존재 여부.

## 제약
- `UNIQUE(PROGRAM_ID)` (`uk_study_discord_link_program`) — 프로그램 하나에 디스코드 카테고리 하나
- `UNIQUE(DISCORD_STUDY_ID)` — 카테고리 하나가 두 프로그램에 붙지 않는다

## 저장하지 않는 것
- **채널 목록**(`discordChannelId`/`Name`/`Type`) — `get-study-channels` 로 언제든 조회된다.
  저장하면 디스코드에서 채널을 지웠을 때 백엔드만 옛 값을 들고 있게 된다.
- **보이스 채널 ↔ 분반 매핑** — 성립하지 않는다. 반이 여러 개여도 공부방은 보통 하나고, 보이스가
  나뉘어도 봇은 카테고리 ID 하나만 보낸다. 반은 참가자의 명부 소속으로 가른다
  (`specs/discord-attendance/spec.md`).

[STUDY.DISCORD_CHANNEL_URL](./STUDY.md) 과는 역할이 다르다. 그건 사람이 누르는 링크 한 개고
이 테이블은 API 호출용 식별자다.

## 행을 만드는 주체
스터디 등록(`POST /api/admin/studies`)이 커밋된 뒤 봇의 `create-study` 를 부르고 응답을 저장한다. 프로그램이 이미 연결돼 있으면
(기존 클럽의 새 기수) 부르지 않는다. 실패하면 `POST /api/admin/studies/{studyId}/discord-link` 로 다시 붙인다.
다음 달 기수 만들기(`next-cohort`)는 행을 만들지 않는다 — 같은 프로그램의 연결을 쓴다.
기수를 삭제해도 같은 프로그램에 다른 기수가 남아 있으면 행은 그대로다. 마지막 기수를 지울 때만 행을 지운다.
→ [specs/discord-study-link/spec.md](../../specs/discord-study-link/spec.md)

## 이력
- V21 — `STUDY_ID` 로 기수 하나에 걸었다
- V81 — `STUDY_ID` 를 지우고 `PROGRAM_ID` 로 옮겼다. 기존 행은 그 기수의 `PROGRAM_ID` 로 채웠다. 기수가 지워져 남은 행은 지우고,
  한 프로그램에 행이 둘 이상이면 먼저 만든 행(`ID` 가 작은 쪽)만 남겼다 — 지운 행의 카테고리 · 역할은 디스코드에 남는다
