# CALENDAR_EVENT_LINK — 캘린더 일정 대응

연동 하나에서 스터디 회차 하나를 구글 일정 하나에 잇는 기록. 대조가 「Google 에 이미 보낸 것」을 알아 같은 내용이면 Google 을 부르지 않고, 빠진 회차의 일정을 지울 수 있게 한다.

> 스펙: [calendar §동기화 규칙](../../specs/calendar/spec.md#동기화-규칙) · 마이그레이션 `V77__create_calendar_connection.sql` · 엔티티 `CalendarEventLink` ([CALENDAR_CONNECTION](./CALENDAR_CONNECTION.md) 애그리거트 안)

## 컬럼

| 컬럼 | 타입 | NULL | 설명 |
|---|---|---|---|
| ID | BIGINT PK | N | |
| CALENDAR_CONNECTION_ID | BIGINT FK | N | [CALENDAR_CONNECTION](./CALENDAR_CONNECTION.md) |
| STUDY_MEETING_ID | BIGINT | N | [STUDY_MEETING](./STUDY_MEETING.md). ID 참조만 (FK 없음) — 회차가 지워져도 행이 남을 수 있다 |
| GOOGLE_EVENT_ID | VARCHAR(64) | N | 서버가 정한 구글 일정 ID: `scmtg` + 회차 ID 의 base32hex. 생성 요청 본문의 `id` 로 보내 수정 · 삭제 · 재시도가 같은 일정을 가리킨다. 지운 일정을 그 ID 로 되살리지 못하면 `scmtr{순번}` + base32hex 로 새로 만들고 그 값을 저장한다 (스펙 결정 6) |
| SYNC_HASH | VARCHAR(64) | N | 마지막으로 보낸 제목 · 시작 · 설명의 해시. 같으면 Google 을 부르지 않는다 |
| STARTS_AT | DATETIME(6) | N | 마지막으로 보낸 시작 (UTC). 「이미 끝난 일정인가」 판정용 |
| CREATED_AT / UPDATED_AT | DATETIME(6) | N | `BaseEntity` |

## 관계

- N : 1 [CALENDAR_CONNECTION](./CALENDAR_CONNECTION.md) — FK `fk_calendar_event_link_connection`
- N : 1 [STUDY_MEETING](./STUDY_MEETING.md) — ID 참조만

## 상태 — STATUS

상태 컬럼은 없다. 저장 · 수정 · 삭제는 모두 연동의 상태와 시도 식별자(`CONNECT_STARTED_AT`)가 작업 시작 때 그대로일 때만 반영된다 (새 대응은 `INSERT … SELECT` 한 문장). 다른 구글 계정으로 다시 연동하거나 캘린더가 지워져 다시 만들면 연동의 대응 기록을 모두 지운다. 해제 · 실패 때는 같은 계정 재연동을 위해 남긴다.

## 제약

- `uk_calendar_event_link_connection_meeting (CALENDAR_CONNECTION_ID, STUDY_MEETING_ID)` — 연동마다 회차 하나에 한 일정
- 인덱스 `idx_calendar_event_link_meeting (STUDY_MEETING_ID)`
