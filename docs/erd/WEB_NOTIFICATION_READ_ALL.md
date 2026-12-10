# WEB_NOTIFICATION_READ_ALL — 전체 읽음 요청 기록

`POST /api/me/notifications/read-all` 의 멱등 키와 요청 시점 스냅샷을 담는 행. 같은 `Idempotency-Key` 를 다시 보내면 같은 범위를 다시 계산하지 않고 같은 결과를 돌려준다.

> 스펙: [web-notification](../../specs/web-notification/spec.md)

## 컬럼

| 컬럼 | 타입 | NULL | 설명 |
|---|---|---|---|
| ID | BIGINT PK | N | |
| ACCOUNT_ID | BIGINT | N | ID 참조([ACCOUNT](./ACCOUNT.md)) |
| IDEMPOTENCY_KEY | VARCHAR(36) | N | 요청 헤더의 UUID |
| AS_OF | DATETIME(6) | N | 「그 시점까지」의 기준 시각 |
| SNAPSHOT_MAX_ID | BIGINT | N | 요청 시점의 알림 최대 ID — 이 뒤에 생긴 알림은 읽음 처리하지 않는다 |
| INCLUDES_MANAGEMENT | TINYINT(1) | N | 운영 분류 포함 여부(요청 시점 역할) |
| CREATED_AT / UPDATED_AT | DATETIME(6) | N | `BaseEntity` |

## 관계

- N : 1 [ACCOUNT](./ACCOUNT.md) — ID 참조만. 탈퇴 때 지운다

## 제약

- `uk_web_notification_read_all_account_key UNIQUE(ACCOUNT_ID, IDEMPOTENCY_KEY)`
- `idx_web_notification_read_all_created (CREATED_AT, ID)` — 1일 뒤 정리

## 마이그레이션

`V78__create_web_notification.sql` (domain).
