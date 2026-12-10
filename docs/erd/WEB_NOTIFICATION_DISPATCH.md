# WEB_NOTIFICATION_DISPATCH — 웹 알림 발생 건 (아웃박스)

업무 트랜잭션 안에서 「이 사건을 이 사람들에게 알린다」를 기록하는 아웃박스 행. 커밋되면 전달기가 수신자마다 [WEB_NOTIFICATION](./WEB_NOTIFICATION.md) 행을 만든다. 업무와 같이 커밋·롤백되므로 알림이 빠지거나 유령으로 생기지 않는다.

> 스펙: [web-notification](../../specs/web-notification/spec.md)

## 컬럼

| 컬럼 | 타입 | NULL | 설명 |
|---|---|---|---|
| ID | BIGINT PK | N | |
| TYPE | VARCHAR(40) | N | 알림 종류 |
| SOURCE_KEY | VARCHAR(115) | N | 사건 식별자 (예: `{eventId}:group:{groupId}`) |
| RECIPIENT_MODE | VARCHAR(30) | N | `FIXED`(수신자 행을 같이 저장) · `RESOLVE_AT_DELIVERY`(전달 시점에 계산 — N14, 후속) |
| PAYLOAD | JSON | N | 모든 수신자 공통 대상·행동·사실 |
| STATUS | VARCHAR(20) | N | `PENDING` · `DONE` · `FAILED` · `CANCELLED` |
| DELIVER_AT | DATETIME(6) | N | 알림이 보이기 시작할 시각 |
| NEXT_ATTEMPT_AT | DATETIME(6) | N | 다음 전달 시도 시각 |
| LOCKED_AT | DATETIME(6) | Y | 처리 중 표시. 5분 지나면 다른 워커가 이어받는다 |
| ATTEMPT_COUNT | INT | N | 5번 실패하면 `FAILED` + 운영 알람 |
| LAST_ERROR | VARCHAR(200) | Y | 마지막 실패(예외 종류) |
| PROCESSED_AT | DATETIME(6) | Y | 끝낸 시각 |
| CREATED_AT / UPDATED_AT | DATETIME(6) | N | `BaseEntity` |

## 관계

- 1 : N [WEB_NOTIFICATION_DISPATCH_RECIPIENT](./WEB_NOTIFICATION_DISPATCH_RECIPIENT.md) — 같은 애그리거트, FK + `ON DELETE CASCADE`
- 1 : N [WEB_NOTIFICATION](./WEB_NOTIFICATION.md) — 알림 쪽에서만 ID 로 가리킨다

## 상태

```
PENDING → (전달) → DONE
PENDING → (5회 실패) → FAILED
PENDING → (사건 무효화) → CANCELLED
```

보존: `DONE`·`CANCELLED` 30일, `FAILED` 1년 뒤 일 1회 정리(100건 단위).

## 제약

- `uk_web_notification_dispatch_source UNIQUE(TYPE, SOURCE_KEY)` — 같은 사건은 한 번만

## 마이그레이션

`V78__create_web_notification.sql` (domain).
