# WEB_NOTIFICATION — 회원 웹 알림 한 건

회원 한 명이 받는 웹 알림 한 건당 한 행. 헤더 종 아이콘 목록의 원천이다. 읽음 표시는 이 행의 `READ_AT` 하나뿐이고, 메일·디스코드와 달리 본문은 저장하지 않는다 — `PAYLOAD` 의 사실(번호·이름·이전 값)에서 화면이 문구를 만든다.

> 스펙: [web-notification](../../specs/web-notification/spec.md)

## 컬럼

| 컬럼 | 타입 | NULL | 설명 |
|---|---|---|---|
| ID | BIGINT PK | N | 커서 경계(`snapshotMaxId`)에도 쓴다 |
| ACCOUNT_ID | BIGINT | N | ID 참조([ACCOUNT](./ACCOUNT.md)) |
| TYPE | VARCHAR(40) | N | 알림 종류(`WebNotificationType`, 예: `MEETINGS_ADDED`) |
| CATEGORY | VARCHAR(20) | N | 목록 필터 분류 — `STUDY` · `EVENT` · `FEEDBACK` · `ACCOUNT` · `MANAGEMENT`(운영, ADMIN 만) |
| DEDUP_KEY | VARCHAR(160) | N | `{TYPE}:{SOURCE_KEY}` — 같은 사건에서 같은 사람에게 두 번 만들지 않는다 |
| DISPATCH_ID | BIGINT | Y | 만든 발생 건([WEB_NOTIFICATION_DISPATCH](./WEB_NOTIFICATION_DISPATCH.md)). ID 참조, FK 없음 |
| PAYLOAD | JSON | N | 대상(`subject`)·사실(`facts`) — 만드는 순간의 이름을 그대로 담는다. 행동(`action`)은 저장하지 않고 조회 때 계산한다 |
| CONTENT_ID | BIGINT | Y | 본문을 가진 알림이 잇는 원문 ID — N01 은 `STUDY_NOTICE.ID`, N19 · N21 은 `EVENT_MAIL.ID`(`NOTIFICATION.ID` 는 저장하지 않는다). 연결 전은 NULL |
| CONTENT_LINKED_AT | DATETIME(6) | Y | 원문을 이은 시각. 한 번 이으면 바꾸지 않는다 |
| DELIVER_AT | DATETIME(6) | N | 사용자에게 보이기 시작하는 시각(UTC). 미래 값이면 그때까지 숨긴다 |
| EXPIRES_AT | DATETIME(6) | N | `DELIVER_AT + 1년` — 지나면 정리 작업이 지운다 |
| READ_AT | DATETIME(6) | Y | 읽은 시각. NULL = 안 읽음 |
| CREATED_AT / UPDATED_AT | DATETIME(6) | N | `BaseEntity` |

## 관계

- N : 1 [ACCOUNT](./ACCOUNT.md) — ID 참조(애그리거트 간, FK 없음). 탈퇴하면 이 회원의 알림을 지운다 ([user-leave](../../specs/user-leave/spec.md))
- N : 1 [WEB_NOTIFICATION_DISPATCH](./WEB_NOTIFICATION_DISPATCH.md) — ID 참조, FK 없음. 발생 건은 30일 뒤 지워져도 알림은 남는다

## 상태

없음. `READ_AT` 이 읽음 여부를 가린다. 노출 창은 `DELIVER_AT > now − 90일 AND DELIVER_AT ≤ now AND EXPIRES_AT > now` (+ 역할별 분류).

## 제약

- `uk_web_notification_account_dedup UNIQUE(ACCOUNT_ID, DEDUP_KEY)`

## 인덱스

| 인덱스 | 쓰는 곳 |
|---|---|
| `idx_web_notification_account_id (ACCOUNT_ID, ID)` | 커서 경계 `maxId` · 전체 읽음 |
| `idx_web_notification_account_deliver (ACCOUNT_ID, DELIVER_AT, ID)` | 목록 |
| `idx_web_notification_account_category_deliver (ACCOUNT_ID, CATEGORY, DELIVER_AT, ID)` | 분류별 목록 |
| `idx_web_notification_account_read (ACCOUNT_ID, READ_AT, DELIVER_AT)` | 안 읽은 수 |
| `idx_web_notification_expires (EXPIRES_AT, ID)` | 보존 만료 정리 |
| `idx_web_notification_type_deliver (TYPE, DELIVER_AT)` | 종류별 보정 탐지 |

## 마이그레이션

`V78__create_web_notification.sql` (domain).
