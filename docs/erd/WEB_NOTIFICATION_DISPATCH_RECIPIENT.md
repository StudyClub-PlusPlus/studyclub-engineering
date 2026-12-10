# WEB_NOTIFICATION_DISPATCH_RECIPIENT — 발생 건의 수신자

[WEB_NOTIFICATION_DISPATCH](./WEB_NOTIFICATION_DISPATCH.md) 한 건을 받을 사람 한 명당 한 행. 수신자별로 달라지는 사실(예: 행사 정보 변경의 `changedFields`)은 `PAYLOAD` 에 둔다.

> 스펙: [web-notification](../../specs/web-notification/spec.md)

## 컬럼

| 컬럼 | 타입 | NULL | 설명 |
|---|---|---|---|
| ID | BIGINT PK | N | |
| DISPATCH_ID | BIGINT FK → WEB_NOTIFICATION_DISPATCH | N | |
| ACCOUNT_ID | BIGINT | N | ID 참조([ACCOUNT](./ACCOUNT.md)). 전달 시점에 다시 확인한다(탈퇴·반 이탈이면 건너뜀) |
| PAYLOAD | JSON | Y | 수신자별 덮어쓰는 사실 |
| CREATED_AT / UPDATED_AT | DATETIME(6) | N | `BaseEntity` |

## 관계

- N : 1 [WEB_NOTIFICATION_DISPATCH](./WEB_NOTIFICATION_DISPATCH.md) — FK `fk_web_notification_dispatch_recipient_dispatch` (`ON DELETE CASCADE`)
- N : 1 [ACCOUNT](./ACCOUNT.md) — ID 참조만. 회원 탈퇴 때 미처리 건의 이 회원 행을 지운다

## 제약

- `uk_web_notification_dispatch_recipient UNIQUE(DISPATCH_ID, ACCOUNT_ID)`
- `idx_web_notification_dispatch_recipient_account (ACCOUNT_ID)` — 탈퇴 정리

## 마이그레이션

`V78__create_web_notification.sql` (domain).
