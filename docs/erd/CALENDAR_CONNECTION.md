# CALENDAR_CONNECTION — 구글 캘린더 연동

계정 하나의 구글 캘린더 연동 한 줄. 사용자 구글 계정에 만든 전용 캘린더 ‘StudyClub’ 의 ID, 암호화한 리프레시 토큰, 연동 · 해제의 진행 상태를 둔다. 일정 하나하나의 대응은 [CALENDAR_EVENT_LINK](./CALENDAR_EVENT_LINK.md) 에 있다.

> 스펙: [calendar](../../specs/calendar/spec.md) · 마이그레이션 `V77__create_calendar_connection.sql` · 엔티티 `CalendarConnection` (애그리거트 루트)

## 컬럼

| 컬럼 | 타입 | NULL | 설명 |
|---|---|---|---|
| ID | BIGINT PK | N | |
| ACCOUNT_ID | BIGINT | N | [ACCOUNT](./ACCOUNT.md). 계정당 한 행 (UNIQUE). 다른 애그리거트라 FK 없음 |
| STATUS | VARCHAR(32) | N | 아래 [상태](#상태--status) |
| GOOGLE_SUBJECT | VARCHAR(255) | Y | 구글 `sub`. 같은 계정 재연동이면 캘린더 · 대응 기록을 재사용하는 판정 재료. 탈퇴 때까지 둔다 |
| GOOGLE_EMAIL | VARCHAR(320) | Y | 연동한 구글 계정 이메일. 연동 중에만 값이 있고 해제 · 실패 · 권한 취소 때 비운다. PII — 본인 응답에만, 로그 · 이벤트 · 분석 금지 |
| CALENDAR_ID | VARCHAR(255) | Y | 전용 캘린더 ID. `calendars.insert` 응답을 받으면 바로 저장한다 |
| CALENDAR_CREATING_SINCE | DATETIME(6) | Y | 캘린더 생성 · 재생성을 선점한 시각. 2분이 지나면 다른 작업이 선점할 수 있다. ID 를 저장할 때 비운다 |
| REFRESH_TOKEN_ENC | VARBINARY(1024) | Y | AES-256-GCM 암호문 (`v1:{키 ID}:{base64}`). `PENDING` · `CONNECTED` · `DISCONNECTING` · `DISCONNECT_UNCONFIRMED` 에서만 값이 있다 |
| ENC_KEY_ID | VARCHAR(16) | Y | 암호화한 키 ID (키 교체용) |
| CONNECTED_AT | DATETIME(6) | Y | 마지막으로 `CONNECTED` 가 된 시각. 한 번도 안 됐으면 null (`previouslyConnected`) |
| DISCONNECTED_AT | DATETIME(6) | Y | 마지막 해제 완료 시각 |
| CONNECT_COUNT | INT | N | 연동 성공 횟수. 기본 0. 분석 `insert_id` 재료 |
| CONNECT_STARTED_AT | DATETIME(6) | Y | 연동 시도 시작 시각이자 **시도 식별자**. 작업은 시작 때 이 값을 들고 다니고, 완료 · 실패 · 캘린더 ID · 일정 대응 저장은 이 값과 상태가 그대로일 때만 반영된다. 재시도 기한(2시간)의 기준 |
| ATTEMPT_RECONNECT | BOOLEAN | N | 마지막 연동 시도가 같은 구글 계정의 재연동인가 |
| DISCONNECTING_SINCE | DATETIME(6) | Y | 해제 시작 시각이자 **해제 시도 식별자**. 해제 결과(완료 · 미확인) 저장은 이 값이 시작 때 그대로일 때만 반영된다. 2분을 넘긴 `DISCONNECTING` 은 중단된 해제로 본다 |
| LAST_SYNCED_AT | DATETIME(6) | Y | 마지막으로 대조를 끝까지 마친 시각 |
| LAST_ERROR_CODE | VARCHAR(40) | Y | 마지막 실패의 분류 코드만 (`TIMEOUT` · `INVALID_GRANT` · `GOOGLE_ERROR` · `GOOGLE_RETRYABLE`). 응답 원문 · 토큰 없음 |
| CREATED_AT / UPDATED_AT | DATETIME(6) | N | `BaseEntity` |

## 관계

- N : 1 [ACCOUNT](./ACCOUNT.md) — ID 참조만 (FK 없음). 탈퇴 때 계정 삭제 서비스가 이 행과 대응 기록을 지운다
- 1 : N [CALENDAR_EVENT_LINK](./CALENDAR_EVENT_LINK.md) — 같은 애그리거트의 자식

## 상태 — STATUS

| 값 | 뜻 | 토큰 |
|---|---|---|
| `PENDING` | 연동 접수 뒤 캘린더 준비 · 일정 등록 중 (자동 재시도 포함) | 있음 |
| `CONNECTED` | 연동 완료 | 있음 |
| `DISCONNECTING` | 해제 중 — 구글 토큰 폐기를 요청 안에서 기다리는 중 | 있음 |
| `DISCONNECT_UNCONFIRMED` | 해제를 요청했지만 폐기가 끝났는지 모름 | 있음 |
| `DISCONNECTED` | 해제 완료 | 없음 |
| `REVOKED` | 사용자가 구글에서 권한을 취소한 것을 대조가 확인함 | 없음 |
| `FAILED` | 연동 작업이 복구 불가 오류 · 2시간 기한 초과로 끝남 (종료 상태) | 없음 |

화면용 `status` 는 이것과 1:1 이 아니다: 행이 없거나 `DISCONNECTED` 면 `NOT_CONNECTED`, 2분 넘은 `DISCONNECTING` 은 `DISCONNECT_UNCONFIRMED` (`CalendarConnection.statusView()`).

```mermaid
stateDiagram-v2
  [*] --> PENDING : 연동하기 (계정 확인 뒤)
  DISCONNECTED --> PENDING : 연동하기
  REVOKED --> PENDING : 다시 연동하기
  FAILED --> PENDING : 다시 시도
  PENDING --> CONNECTED : 일정 전부 등록
  PENDING --> FAILED : 복구 불가 · 2시간 초과
  CONNECTED --> REVOKED : 토큰 갱신 invalid_grant
  CONNECTED --> DISCONNECTING : 연동 해제
  DISCONNECT_UNCONFIRMED --> DISCONNECTING : 다시 시도
  DISCONNECTING --> DISCONNECTED : 폐기 확인 (200 · 400)
  DISCONNECTING --> DISCONNECT_UNCONFIRMED : 시간 초과 · 5xx · 2분 넘게 중단
```

모든 전이는 읽은 상태를 조건으로 건 갱신(`WHERE STATUS = ?`)이고, 연동하기 · 연동 작업의 저장(권한 취소 포함)은 `CONNECT_STARTED_AT` 까지, 해제 결과 저장은 `DISCONNECTING_SINCE` 까지 조건에 건다 (스펙 결정 17). JPQL 일괄 갱신이라 `UPDATED_AT` 은 각 문장이 직접 갱신한다.

## 제약

- `uk_calendar_connection_account (ACCOUNT_ID)` — 계정당 한 행. 처음 연동을 두 요청이 동시에 만들면 진 쪽은 409
- 탈퇴는 이 행을 쓰기 잠금으로 읽은 뒤 대응 기록과 함께 지운다 — 대응 저장(`INSERT … SELECT`)이 이 행을 읽어 잠그므로 탈퇴 중에 새 대응이 끼어들어 외래키에 걸리지 않는다
- 인덱스 `idx_calendar_connection_status (STATUS)` — 주기 대조가 `CONNECTED` · `PENDING` 을 고른다
