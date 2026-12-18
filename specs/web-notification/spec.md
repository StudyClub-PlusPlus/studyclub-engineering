# 회원 웹 알림 API Spec

> ERD: 신규 [WEB_NOTIFICATION](#데이터-모델) · [WEB_NOTIFICATION_DISPATCH](#데이터-모델) · [WEB_NOTIFICATION_DISPATCH_RECIPIENT](#데이터-모델) · [WEB_NOTIFICATION_READ_ALL](#데이터-모델) ([docs/erd](../../docs/erd/WEB_NOTIFICATION.md) 에 추가됨). 참조: [STUDY_NOTICE](../../docs/erd/STUDY_NOTICE.md) · [STUDY_NOTICE_RECIPIENT](../../docs/erd/STUDY_NOTICE_RECIPIENT.md) · [EVENT_MAIL](../../docs/erd/EVENT_MAIL.md) · [EVENT_MAIL_RECIPIENT](../../docs/erd/EVENT_MAIL_RECIPIENT.md) · [NOTIFICATION](../../docs/erd/NOTIFICATION.md) · [ACCOUNT](../../docs/erd/ACCOUNT.md)
> 생성일: 2026-12-05
> 상태: 구현중 · 수신함 API와 유형별 생성, 화면 연동 포함. `N03`은 예약만, `N07`은 `N08`에 통합
>
> Story PRD:
> - [크루는 내 알림을 확인하고 관련 내용을 열어 볼 수 있다. (ST-056)](../../01-planning/stories/crew-read-notifications/PRD.md)
>
> 정책 정본: [POL-0013 회원 웹 알림](../../01-planning/_registry/policies/POL-0013-web-notification.md) · 인수 기준: [acceptance.md (A01~A63)](../../01-planning/stories/crew-read-notifications/acceptance.md) · 결정 요약: [share 12-03](../../docs/share/2026-12-03-web-notification-policy.md) · [share 12-04 출결](../../docs/share/2026-12-04-attendance-change-notifications.md) · [share 12-05 기획 결정](../../docs/share/2026-12-05-web-notification-policy-decisions.md) · [share 12-05 스펙 결정](../../docs/share/2026-12-05-web-notification-spec-decisions.md)
> 기준 프로토타입: playground `/proto/core/{locale}/my/notifications` (`frontend/apps/playground/src/proto/core/components/Notification*.tsx` · `proto/core/lib/notifications.ts` · `frontend/packages/mock/src/data/notifications.ts`)
> 기획 PR: #587 · #590 (업무 기능 경계) · [#640](https://github.com/StudyClub-PlusPlus/studyclub-engineering/pull/640) (공통 킥오프·클럽 기수·읽음 처리)

회원이 자기 알림함에서 스터디·행사·문의·계정·운영 소식을 확인하고, 원문 팝업이나 관련 화면으로 이동한다.
기존 [notification](../notification/spec.md) 은 **이메일 템플릿·발송 이력(아웃박스) 전용**이고, 이 스펙은 그와 분리된 **웹 수신함** 저장 모델과 API 를 정한다. 이메일·디스코드 발송 종류나 횟수는 늘리지 않는다.

이 문서는 백엔드 1명 · 프론트엔드 1명이 **이 문서만 보고** 병렬 구현할 수 있도록 응답 shape · 유형별 사실 스냅샷(`payload`) · 클릭 동작 · 에러 코드 · 인증 경계를 정본으로 고정한다. 정책 문장(무엇을 언제 누구에게)은 POL-0013 이 정본이고, 여기서는 그 문장을 기술 계약(필드 · 키 · 쿼리 조건)으로 옮긴다.

## 목차

- [엔드포인트 목록](#엔드포인트-목록)
- [공통 규칙](#공통-규칙)
- [내 알림 목록](#내-알림-목록)
- [미읽음 개수](#미읽음-개수)
- [알림 원문 조회](#알림-원문-조회)
- [개별 읽음](#개별-읽음)
- [모두 읽음](#모두-읽음)
- [알림 유형 · 카테고리 · 사실 스냅샷 · 클릭 동작](#알림-유형--카테고리--사실-스냅샷--클릭-동작)
- [문구 렌더링 (ko/en)](#문구-렌더링-koen)
- [생성 규칙](#생성-규칙)
- [유형별 발생 지점 · 수신 대상 · 발생 건 식별자](#유형별-발생-지점--수신-대상--발생-건-식별자)
- [보관 · 탈퇴 · 출시](#보관--탈퇴--출시)
- [데이터 모델](#데이터-모델)
- [보안 · 개인정보](#보안--개인정보)
- [퍼널·계측](#퍼널계측)
- [테스트 기준 (A01~A63 대응)](#테스트-기준-a01a63-대응)
- [결정 사항](#결정-사항)
- [미확정](#미확정)

## 엔드포인트 목록

| Method | Path | 설명 | 인증 | 상태 |
|--------|------|------|------|------|
| GET | /api/me/notifications | 내 알림 목록: 커서 20건 · 읽음/종류 필터 · 첫 조회 스냅샷 경계(시각 + 생성 경계 ID) 고정 · `totalCount` · `unreadCount` · 판정 필드 | O (`@RequireOnboarding`) | 구현중 |
| GET | /api/me/notifications/unread-count | 헤더 배지·탭 복귀용 미읽음 수와 판정 필드 | O (`@RequireOnboarding`) | 구현중 |
| GET | /api/me/notifications/{notificationId}/content | 공지(`N01`)·행사 안내/취소 메일(`N19`·`N21`) 원문 | O (`@RequireOnboarding`) | 구현중 |
| PUT | /api/me/notifications/{notificationId}/read | 개별 읽음 (멱등, 최초 `readAt` 유지). `back-office-front` 의 `N24` 읽음도 이 경로 | O (`@RequireOnboarding`) | 구현중 |
| POST | /api/me/notifications/read-all | 모두 읽음: 처리 범위를 먼저 따로 커밋해 고정(시각 + 생성 경계 ID) · `Idempotency-Key` 재시도 멱등 | O (`@RequireOnboarding`) | 구현중 |

상태: `스펙작성중` → `스펙확정` → `구현중` → `구현완료`

백오피스용 `/api/admin` 경로는 두지 않는다. 다섯 API 모두 **본인 수신함**만 다루는 사이트용 엔드포인트이고, 운영 콘솔(`back-office-front`)은 `N24` 읽음 한 가지를 위해 같은 `PUT …/read` 를 부른다 ([인증 경계](#n24-백오피스-읽음-호출-경계)). 알림을 만드는 API 는 없다. 생성은 서버 내부(도메인 이벤트 구독자 · 예약 처리기)만 한다.

---

## 공통 규칙

- **성공 응답 래퍼 없음**, 에러는 `{ "errorCode", "errorMessage" }`. 시각은 UTC ISO 8601(`2026-12-05T10:00:00Z`), enum 은 대문자 문자열
- **본인만**: 모든 요청은 JWT principal 의 `accountId` 의 알림만 다룬다. 요청에 계정 ID 를 받지 않는다. 남의 알림 ID 는 존재하지 않는 것과 같은 404 로 응답한다(존재 여부를 흘리지 않는다)
- **기준 시각 `deliverAt`**: 알림의 정렬·90일 노출·1년 보관의 기준은 `WEB_NOTIFICATION.DELIVER_AT`(원래 발생 시각, `N14` 는 예약 시각)이다. 지연 생성·재처리로 늦게 만들어진 행도 `DELIVER_AT` 은 원래 값이라 노출 기간이 늘지 않는다. 응답의 `createdAt` 이 이 값이다
- **노출 창(visible window)**: `deliverAt > 기준시각 − 90일` 이고 `deliverAt ≤ 기준시각` 이고 `expiresAt > 기준시각`. 정확히 90일이 되는 순간부터 제외한다(`>` 비교, A46). 기준시각은 목록이면 커서에 담긴 `snapshotAt`, 그 밖은 서버 현재 시각이다. 모두 읽음은 최초 접수 시각 `asOf`에 고정한 범위 안에서 실제 변경 시점에도 노출 가능한 행만 처리한다
- **생성 경계(snapshot boundary)**: `DELIVER_AT` 은 원래 발생 시각이라, 장애 복구로 10:01 에 만든 행도 `DELIVER_AT = 09:50` 일 수 있다. 그래서 「그 순간 알림함에 실제로 있던 행」은 시각으로 가를 수 없고 **`ID ≤ snapshotMaxId`** 로 가른다. 목록 이어보기와 모두 읽음이 같은 방식으로 경계를 잡는다 ([스냅샷 경계](#스냅샷-경계-잡기))
- **역할 범위(role scope)**: 현재 `ACCOUNT.SYSTEM_ROLE = ADMIN` 이면 모든 카테고리, 아니면 `MANAGEMENT` 를 제외한다. 요청마다 DB 에서 다시 본다(JWT 에 역할이 없다, `AdminGuardInterceptor` 와 같은 방식). 판정 메서드는 하나: `NotificationVisibility.of(role, now)` → `categories()` · `includesManagement()`. 목록·개수·원문·읽음·모두 읽음이 모두 같은 메서드를 쓴다
- **조회 가능(visible)** = 본인 소유 + 노출 창 안 + 역할 범위 안. 아래 문서에서 「조회 가능한 알림」은 이 뜻이다
- **401**: 토큰 없음·만료 → `401 UNAUTHORIZED`(시큐리티 필터). **403 `ONBOARDING_REQUIRED`**: 온보딩 미완료(`OnboardingGuardInterceptor`, ADMIN 예외 없음)

### 에러 코드 (이 스펙이 추가)

`ErrorCode` 정책(프론트가 분기할 때만 새 코드)에 따라 아래만 추가하고 나머지는 기존 코드를 쓴다.

| errorCode | HTTP | 프론트 분기 |
|---|---|---|
| `NOTIFICATION_NOT_FOUND` | 404 | 알림 없음·남의 알림·90일 경과·1년 만료·역할 범위 밖(이전 캡틴의 `N24`). 원문 팝업은 「안내 메일을 불러올 수 없어요」, 읽음은 조용히 무시(미읽음 유지) |
| `NOTIFICATION_CONTENT_UNAVAILABLE` | 404 | 원문을 줄 수 없음: 원본(`STUDY_NOTICE`·`EVENT_MAIL`·수신자 메일 행) 삭제, 수신 기록 없음, `N21` 원문 미연결. 팝업에 오류 + `행사 상세 보기`(행사) / `내 스터디 보러 가기`(공지). 읽음 유지 |
| `NOTIFICATION_CATEGORY_NOT_ALLOWED` | 403 | `category=MANAGEMENT` 인데 현재 캡틴이 아님. 프론트는 종류 필터를 `전체 종류` 로 되돌리고 운영 필터를 숨긴 뒤 다시 조회 |
| `NOTIFICATION_SNAPSHOT_EXPIRED` | 400 | 이어보기 커서에 담긴 `snapshotAt` 이 1시간보다 오래됐거나 미래. 프론트는 첫 20건부터 다시 조회 |
| `NOTIFICATION_READ_ALL_SCOPE_CHANGED` | 409 | 최초 범위 확정과 실제 변경 사이 또는 재시도 전에 운영 알림 접근 범위가 바뀜. 변경을 취소하고 기존 키·목록을 지운 뒤 새 권한으로 조회 |

`INVALID_INPUT`(400): 쿼리·헤더 형식 오류. `FORBIDDEN` 은 쓰지 않는다(본인 리소스라 403 은 위 두 경우뿐).

---

## 내 알림 목록

### 기본 정보

- **Method**: GET
- **Path**: `/api/me/notifications`
- **인증**: 필요 (`@RequireOnboarding`)
- **설명**: 조회 가능한 내 알림을 `deliverAt DESC, id DESC` 로 20건씩 커서 조회한다. 첫 요청이 스냅샷 경계(`snapshotAt` + `snapshotMaxId`)를 정해 커서에 담고, 같은 이어보기는 커서만 넘겨 90일 경계와 **첫 조회 때 실제로 있던 행**을 고정한다. 헤더 최근 알림 패널(첫 20건)과 내 알림함이 같은 API 를 쓴다

### Query Parameters

| 이름 | 타입 | 필수 | 기본 | 설명 |
|------|------|------|------|------|
| unreadOnly | Boolean | N | `false` | `true` 면 `readAt IS NULL` 만 |
| category | String | N | 없음(전체 종류) | `STUDY` · `EVENT` · `FEEDBACK` · `ACCOUNT` · `MANAGEMENT`. 그 밖의 값은 400 `INVALID_INPUT`. `MANAGEMENT` 를 비캡틴이 보내면 403 `NOTIFICATION_CATEGORY_NOT_ALLOWED` |
| cursor | String | N | 없음(첫 페이지) | 직전 응답의 `nextCursor`. 불투명 문자열(서버가 `snapshotAt`·`snapshotMaxId`·`deliverAt`·`id` 를 base64url 로 인코딩). 형식 오류는 400 `INVALID_INPUT`. 커서의 `snapshotAt` 이 `now − 1시간` 보다 이르거나 `now` 보다 늦으면 400 `NOTIFICATION_SNAPSHOT_EXPIRED` |
| limit | Integer | N | 20 | 1~20. 밖이면 400 `INVALID_INPUT` |

**필터 전환과 복귀** (A38·A60)

- 처음 고른 읽음·종류 조합은 `cursor` 없이 최대 20건을 요청한다. 필터를 바꿀 때는 맨 위로 이동한다. 같은 계정·권한에서 이전 조합으로 돌아오면 이미 펼친 목록을 재사용할 수 있다(전체 40건 → 스터디 20건 → 전체 40건). 다른 조합의 커서를 이어 쓰지 않는다.
- 목록을 갱신하면 응답의 `unreadCount`·`canMarkAllRead`·`availableCategories`를 배지·안 읽음 탭·버튼·종류 필터에 함께 반영한다. `totalCount`는 현재 조합의 건수에만 쓴다. 캐시 복귀 시 오래된 응답이 최신 미읽음 수를 덮어쓰지 않게 한다. 개별 읽음이 저장된 뒤에는 저장 전에 요청했던 목록이 읽음 시각과 배지를 되돌리지 않도록 한다.
- **계정·권한 변경** (A61). 다른 탭의 로그아웃·계정 전환이나 `availableCategories` 변경을 감지하면 이전 목록·원문·복귀 위치와 처리 중이거나 실패한 모두 읽음 요청을 새 범위에 재사용하지 않는다. 늦은 응답도 무시한다. 권한이 바뀌면 운영 필터를 선택하지 않았더라도 새 범위의 `전체 종류` 첫 묶음을 맨 위에 표시한다. 서버에 저장된 운영 알림과 읽음 상태는 유지한다.
- 처음 접속하거나 다시 조회할 때 동시에 요청한 목록과 미읽음 수의 운영 권한이 다르면 운영 알림과 필터를 우선 숨긴다. 뒤늦게 도착한 응답으로 운영 권한을 넓히기 전에는 서버에서 다시 확인한다. 재확인 실패 시에도 운영 알림은 숨긴다.

### 쿼리 조건 (서버)

```
ACCOUNT_ID = :me
AND ID <= :snapshotMaxId                                   -- 생성 경계: 첫 조회 때 실제로 있던 행만
AND DELIVER_AT <= :snapshotAt AND DELIVER_AT > :snapshotAt - 90일 AND EXPIRES_AT > :snapshotAt
AND CATEGORY IN (:역할 범위 ∩ :category)
AND (:unreadOnly = false OR READ_AT IS NULL)
AND (:cursor 없음 OR (DELIVER_AT, ID) < (:cursorDeliverAt, :cursorId))
ORDER BY DELIVER_AT DESC, ID DESC
LIMIT :limit + 1        -- 1건 더 읽어 hasNext 판정
```

`readAt` 은 커서와 무관하게 **현재 값**을 싣는다(다른 기기에서 읽었으면 반영, A43). `unreadOnly=true` 이어보기 중 이미 읽힌 행은 다음 페이지에서 빠질 수 있다. 커서가 정렬 위치라 중복·누락은 생기지 않는다.

인덱스: `idx_web_notification_account_deliver (ACCOUNT_ID, DELIVER_AT, ID)` · `idx_web_notification_account_category_deliver` 가 정렬과 범위를 맡고, `ID <= :snapshotMaxId` 는 같은 인덱스 안에서 걸러진다(인덱스에 `ID` 가 있다). 경계를 잡는 `MAX(ID)` 는 `idx_web_notification_account_id (ACCOUNT_ID, ID)` 로 한 번에 읽는다.

### 스냅샷 경계 잡기

첫 페이지(`cursor` 없음)와 [모두 읽음](#모두-읽음)의 첫 시도가 같은 메서드 `WebNotificationSnapshots.capture(accountId, now)` 로 경계를 잡는다.

1. 짧은 쓰기 트랜잭션에서 `SELECT ID FROM ACCOUNT WHERE ID = :me FOR UPDATE`. 전달기는 알림 행을 넣기 전에 같은 계정 행을 `FOR SHARE` 로 잡으므로([수신 대상 재검증](#수신-대상-재검증)), 이 잠금은 **그 계정에 알림을 넣는 중인 전달 트랜잭션이 커밋될 때까지** 기다리고, 잡은 동안에는 새 전달이 기다린다
2. 잠금을 쥔 뒤 `snapshotMaxId = COALESCE(MAX(ID), 0) FROM WEB_NOTIFICATION WHERE ACCOUNT_ID = :me`, `snapshotAt = now` 를 읽고 커밋한다
3. 잠금이 풀린 뒤 들어오는 행은 `AUTO_INCREMENT` 가 더 큰 ID 를 준다. 그래서 `ID <= snapshotMaxId` = 「경계를 잡은 순간 이미 커밋돼 있던 그 계정의 행」이다. 9:50 발생 건이 10:01 에 복구 생성돼도 ID 가 경계보다 커서 같은 이어보기·같은 모두 읽음 재시도에 들어오지 않는다(A42 · A51). 새로 조회하면 정렬 위치(`DELIVER_AT = 09:50`)에 보인다

이어보기(`cursor` 있음)는 경계를 다시 잡지 않고 커서 값을 그대로 쓴다. 전달 배치가 계정 잠금을 보유한 동안에는 첫 조회가 대기할 수 있다. 커서는 서명하지 않는다. 고쳐 보내도 본인 알림의 범위만 바뀌므로 권한 문제는 없다.

### Response — 200

```json
{
  "items": [
    {
      "id": 9001,
      "type": "MEETINGS_RESCHEDULED",
      "category": "STUDY",
      "createdAt": "2026-12-05T09:30:00Z",
      "readAt": null,
      "subject": {
        "kind": "STUDY",
        "studyId": 42,
        "studyKind": "STUDY",
        "studyTitle": "파이썬 판다스 머신러닝 코딩",
        "studyGroupId": 7,
        "groupName": "목요일반",
        "eventId": null,
        "eventTitle": null,
        "feedbackId": null,
        "feedbackTitle": null
      },
      "payload": {
        "count": 1,
        "meetings": [{ "meetingId": 311, "meetingKind": "REGULAR", "meetingNumber": 3 }]
      },
      "action": {
        "type": "NAVIGATE",
        "destination": "STUDY_SCHEDULE",
        "target": { "studyId": 42, "studyGroupId": 7, "meetingId": null, "eventId": null, "feedbackId": null }
      }
    }
  ],
  "totalCount": 63,
  "unreadCount": 12,
  "hasNext": true,
  "nextCursor": "MjAyNi0xMi0wNVQxMDowMDowMFp8OTA0MHwyMDI2LTEyLTA1VDA5OjMwOjAwWnw5MDAx",
  "availableCategories": ["STUDY", "EVENT", "FEEDBACK", "ACCOUNT"],
  "canMarkAllRead": true
}
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| items | Object[] | N | 알림 행. 0건이면 `[]` | WEB_NOTIFICATION |
| items[].id | Long | N | 알림 ID | WEB_NOTIFICATION.ID |
| items[].type | String | N | 내부 유형 enum ([유형 표](#유형-표)) | WEB_NOTIFICATION.TYPE |
| items[].category | String | N | `STUDY` · `EVENT` · `FEEDBACK` · `ACCOUNT` · `MANAGEMENT` | WEB_NOTIFICATION.CATEGORY |
| items[].createdAt | String | N | 생성 기준 시각(원래 발생 시각). 정렬·표시 기준 | WEB_NOTIFICATION.DELIVER_AT |
| items[].readAt | String | Y | 최초 읽음 시각. 안 읽었으면 null | WEB_NOTIFICATION.READ_AT |
| items[].subject | Object | N | 대상 줄(생성 당시 이름 스냅샷 + 대상 ID). [대상 블록](#대상-블록-subject) | WEB_NOTIFICATION.PAYLOAD.subject |
| items[].payload | Object | N | 유형별 사실 스냅샷. 유형마다 키가 다르다 ([유형별 payload](#유형별-payload)). 키가 없는 유형은 `{}` | WEB_NOTIFICATION.PAYLOAD (subject 제외) |
| items[].action | Object | N | 클릭 동작 판정 ([클릭 동작](#클릭-동작-action)) | 계산: `WebNotification.action()` |
| totalCount | Long | N | **현재 필터**(`unreadOnly`·`category`)와 스냅샷 경계(`snapshotAt`·`snapshotMaxId`) 기준 조회 가능 전체 건수. 「N개의 알림」. 정렬 위치와 무관하며 `unreadOnly=true`이면 새로 읽은 행만큼 줄어들 수 있음 | 계산: 위 쿼리 조건(정렬 위치 조건 제외) COUNT |
| unreadCount | Long | N | 필터와 무관, **지금(now)** 기준 조회 가능한 전체 미읽음 수. 실제 숫자 그대로(99+ 가공은 헤더 배지에서 프론트가 표시 형식으로만) | 계산: `NotificationVisibility` + `READ_AT IS NULL` COUNT |
| hasNext | Boolean | N | 다음 페이지가 있는가 | 계산: `limit + 1` 건 조회 |
| nextCursor | String | Y | 다음 페이지 커서. `hasNext=false` 면 null | 계산: 스냅샷 경계(`snapshotAt`, `snapshotMaxId`) + 마지막 행의 (`DELIVER_AT`, `ID`) |
| availableCategories | String[] | N | 이 사용자에게 보일 종류 필터(순서 고정: `STUDY`·`EVENT`·`FEEDBACK`·`ACCOUNT`·`MANAGEMENT`). 비캡틴은 `MANAGEMENT` 없음 | 계산: `NotificationVisibility.categories()` |
| canMarkAllRead | Boolean | N | 모두 읽음 버튼 활성 여부 = `unreadCount > 0` | 계산: `NotificationVisibility` 미읽음 존재 |

> **판정 필드**: `action` · `availableCategories` · `canMarkAllRead` · `unreadCount` 는 서버 판정이다. 프론트는 역할(`role`)·`type` 으로 필터 노출이나 클릭 목적지를 다시 계산하지 않는다 ([판정은 서버가 내려준다](../../docs/backend-development-guide/api/endpoint-convention.md#판정은-서버가-내려준다)). 「처리 중이면 비활성」은 화면 상태라 프론트가 더한다.

> **페이지네이션 응답 모양**: 컨벤션의 `items/total/offset/limit` 대신 커서형 `items/totalCount/hasNext/nextCursor` 를 쓴다 ([결정 2](#결정-사항)). 스냅샷 경계는 커서 안에만 있다(별도 쿼리 파라미터 없음).

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 400 | INVALID_INPUT | `category`·`cursor`·`limit` 형식 오류 |
| 400 | NOTIFICATION_SNAPSHOT_EXPIRED | 커서의 `snapshotAt` 이 `now − 1시간` 보다 이르거나 미래 |
| 401 | UNAUTHORIZED | 로그인 아님 |
| 403 | ONBOARDING_REQUIRED | 온보딩 미완료 |
| 403 | NOTIFICATION_CATEGORY_NOT_ALLOWED | `category=MANAGEMENT` 이고 현재 캡틴 아님 |

### 프론트엔드 사용처

- `frontend/apps/core-front/src/features/notifications/repository.ts` → `getNotifications({ unreadOnly, category, cursor })` (신규)
- `frontend/apps/core-front/src/features/notifications/queries.ts` → `useNotificationsInfinite` (React Query `useInfiniteQuery`, `pageParam = cursor`)
- `frontend/apps/core-front/src/components/SiteHeader.tsx` 의 알림 버튼 → 최근 알림 패널(`limit=20`, 이어보기 없음)
- `frontend/apps/core-front/src/app/[locale]/my/notifications/page.tsx` (신규) — 내 알림함
- 기준 프로토: playground `NotificationInbox.tsx` · `NotificationList.tsx` · `NotificationBell.tsx`

### 미확정

- 없음 (1시간 유효 기간은 [결정 3](#결정-사항), 생성 경계는 [결정 19](#결정-사항))

---

## 미읽음 개수

### 기본 정보

- **Method**: GET
- **Path**: `/api/me/notifications/unread-count`
- **인증**: 필요 (`@RequireOnboarding`)
- **설명**: 헤더 배지 · 사이트 복귀 · 브라우저 탭 재활성화 때 쓰는 가벼운 갱신. 목록 행을 읽지 않는다

### Query Parameters

없음

### Response — 200

```json
{
  "unreadCount": 128,
  "canMarkAllRead": true,
  "availableCategories": ["STUDY", "EVENT", "FEEDBACK", "ACCOUNT", "MANAGEMENT"]
}
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| unreadCount | Long | N | 지금 기준 조회 가능한 전체 미읽음 수(실제 숫자). 목록 응답의 `unreadCount` 와 같은 메서드·같은 쿼리 | 계산: `NotificationVisibility` + `READ_AT IS NULL` COUNT |
| canMarkAllRead | Boolean | N | `unreadCount > 0` | 계산: 같음 |
| availableCategories | String[] | N | 목록 응답과 같음. 프론트는 이 값으로 캡틴 권한 해제를 감지해 운영 필터를 숨기고 선택 필터를 `전체 종류` 로 되돌린다 | 계산: `NotificationVisibility.categories()` |

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 401 | UNAUTHORIZED | 로그인 아님 |
| 403 | ONBOARDING_REQUIRED | 온보딩 미완료. 프론트는 알림 버튼을 그리지 않는다(PRD §2-1 「온보딩을 마친 회원에게만 표시」) |

### 프론트엔드 사용처

- `frontend/apps/core-front/src/features/notifications/queries.ts` → `useUnreadNotificationCount` (헤더, `refetchOnWindowFocus`, 사이트 복귀 시 무효화)
- 헤더 배지: 0 이면 숨김, 100 이상이면 `99+`(표시 형식). 패널·알림함의 `안 읽음 N` 은 실제 숫자

### 미확정

- 없음

---

## 알림 원문 조회

### 기본 정보

- **Method**: GET
- **Path**: `/api/me/notifications/{notificationId}/content`
- **인증**: 필요 (`@RequireOnboarding`)
- **설명**: 원문 팝업 대상(`action.type` 이 `POPUP_NOTICE` · `POPUP_EVENT_MAIL`)의 발송 당시 원문을 준다. 본인 소유 + 조회 가능 + **원본 수신 기록에 본인이 있음**을 모두 확인한다. GET 은 읽음을 바꾸지 않는다(프론트가 본문 표시 뒤 `PUT …/read` 를 따로 부른다)

### Path Parameters

| 이름 | 타입 | 설명 |
|------|------|------|
| notificationId | Long | 알림 ID |

### 원문 소스와 검증

| 유형 | 원본 | 본인 수신 검증 | 본문 |
|---|---|---|---|
| `STUDY_NOTICE`(N01) | `STUDY_NOTICE` (ID = `WEB_NOTIFICATION.CONTENT_ID`) | `STUDY_NOTICE_RECIPIENT` 에 (`NOTICE_ID`, `ACCOUNT_ID = me`) 행 존재 | `STUDY_NOTICE.TITLE` · `BODY`(일반 텍스트) · `CREATED_AT`(보낸 시각). 작성자 = `SENDER_ACCOUNT_ID` 의 현재 `ACCOUNT.NICKNAME`, 계정이 없으면 `탈퇴한 회원`(`StudyNoticeService.WITHDRAWN_SENDER` 와 같은 상수). 메일·디스코드 선택이나 전송 결과와 무관 |
| `EVENT_ANNOUNCEMENT`(N19) · 원문 연결된 `EVENT_CANCELLED`(N21) | `EVENT_MAIL` (ID = `CONTENT_ID`) | `EVENT_MAIL_RECIPIENT` 에 (`EVENT_MAIL_ID`, `ACCOUNT_ID = me`) 행 존재. N21 은 추가로 `EVENT_MAIL.TYPE = CANCELLATION` · `CLUB_EVENT_ID` 가 알림의 행사와 같음 | **본인 메일 행** `NOTIFICATION`(`REFERENCE_ID = EVENT_MAIL.ID`, 본인 `RECIPIENT_USER_ID`, 행사 조건)의 템플릿 스냅샷(`SUBJECT_TEMPLATE`·`BODY_TEMPLATE`)에 그 행의 `PAYLOAD` 를 `NotificationTemplateRenderer` 로 치환한 결과 = 실제로 받은 메일. 형식은 `EVENT_MAIL.FORMAT`. 보낸 시각 `EVENT_MAIL.CREATED_AT`. 이메일 전송 실패(`FAILED`)여도 접수된 행이 있으면 준다(A27·A32). 본인 메일 행이 없으면 공통 본문·다른 수신자 행으로 대신하지 않고 404 `NOTIFICATION_CONTENT_UNAVAILABLE`(A55). 이 행은 최소 90일 보관한다([notification](../notification/spec.md#행사-메일-행-보관--웹-알림-원문-소스-2026-12-05)). 결정 9 · 결정 24 |

공통 본문(`EVENT_MAIL.BODY`)은 쓰지 않는다. 온라인·오프라인 참여 안내가 모두 들어 있어 본인이 받지 않은 온라인 링크·주소가 노출될 수 있다. 템플릿을 나중에 고치거나 지워도 원문은 그 행의 템플릿 스냅샷(`SUBJECT_TEMPLATE`·`BODY_TEMPLATE`)으로 그리므로 발송 당시 내용 그대로다(A54).

### Response — 200

```json
{
  "notificationId": 9002,
  "contentType": "STUDY_NOTICE",
  "sourceId": 77,
  "title": "이번 주 논문과 질문 준비 안내",
  "body": "목요일반 여러분, 이번 주에는 …\nhttps://arxiv.org/abs/1706.03762",
  "contentFormat": "TEXT",
  "senderName": "탈퇴한 회원",
  "senderWithdrawn": true,
  "sentAt": "2026-12-05T08:00:00Z",
  "subject": {
    "kind": "STUDY", "studyId": 42, "studyKind": "STUDY", "studyTitle": "AI 논문 읽기",
    "studyGroupId": 7, "groupName": "목요일반",
    "eventId": null, "eventTitle": null, "feedbackId": null, "feedbackTitle": null
  },
  "detailAction": {
    "type": "NAVIGATE",
    "destination": "STUDY_SCHEDULE",
    "target": { "studyId": 42, "studyGroupId": 7, "meetingId": null, "eventId": null, "feedbackId": null }
  }
}
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| notificationId | Long | N | | WEB_NOTIFICATION.ID |
| contentType | String | N | `STUDY_NOTICE` · `EVENT_MAIL` | 계산: 유형 |
| sourceId | Long | N | 원본 ID (공지 ID 또는 행사 메일 ID) | WEB_NOTIFICATION.CONTENT_ID |
| title | String | N | 공지 제목 또는 본인 메일 제목 | STUDY_NOTICE.TITLE / 계산: 본인 NOTIFICATION 제목 렌더링 |
| body | String | N | 원문 본문. TEXT 는 그대로(이스케이프 전 원문), HTML 은 HTML 문서 문자열 | STUDY_NOTICE.BODY / 계산: 본인 NOTIFICATION 본문 렌더링 |
| contentFormat | String | N | `TEXT` · `HTML`. 공지는 항상 `TEXT` | 계산: 공지는 `TEXT` / EVENT_MAIL.FORMAT |
| senderName | String | N | 공지: 작성자 현재 닉네임 또는 `탈퇴한 회원`. 행사 메일: 고정 `StudyClub` 운영진 표시용 값 `STUDYCLUB_TEAM`(프론트가 「스터디클럽 운영진 / StudyClub team」으로 번역) | 계산: ACCOUNT.NICKNAME(SENDER_ACCOUNT_ID) |
| senderWithdrawn | Boolean | N | 공지 작성자 계정이 없음. 행사 메일은 false | 계산 |
| sentAt | String | N | 접수(보낸) 시각 | STUDY_NOTICE.CREATED_AT / EVENT_MAIL.CREATED_AT |
| subject | Object | N | 알림의 대상 블록 그대로(생성 당시 스냅샷) | WEB_NOTIFICATION.PAYLOAD.subject |
| detailAction | Object | N | 팝업 안 「내 스터디 보러 가기」(`STUDY_SCHEDULE`) · 「행사 상세 보기」(`EVENT_DETAIL`) 목적지. 모양은 `action` 과 같고 `type` 은 항상 `NAVIGATE` | 계산 |

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 400 | INVALID_INPUT | 원문이 생길 수 없는 유형(`STUDY_NOTICE` · `EVENT_ANNOUNCEMENT` · `EVENT_CANCELLED` 이외). `EVENT_CANCELLED` 미연결은 400 이 아니라 아래 404 `NOTIFICATION_CONTENT_UNAVAILABLE` |
| 401 | UNAUTHORIZED | 로그인 아님 |
| 403 | ONBOARDING_REQUIRED | 온보딩 미완료 |
| 404 | NOTIFICATION_NOT_FOUND | 알림 없음 · 남의 알림 · 90일 경과 · 1년 만료 · 역할 범위 밖 |
| 404 | NOTIFICATION_CONTENT_UNAVAILABLE | 원본 행 없음(스터디 삭제로 공지 연쇄 삭제 등) · 본인 수신 행 없음 · 본인 메일 행 없음 · `N21` 미연결 |

### 프론트엔드 사용처

- `features/notifications/repository.ts` → `getNotificationContent(id)`; 원문 팝업 `features/notifications/components/NotificationContentModal.tsx` (신규, `@studyclub/ui` `Modal`)
- **TEXT**: React 텍스트 노드로 그린다(자동 이스케이프). 줄바꿈 보존(`whitespace-pre-wrap`), `https?://` 만 `<a target="_blank" rel="noreferrer">` 로 링크화. 공지는 프로토의 「스터디 공지 메일 양식」 모양을 core-front 컴포넌트로 옮겨 그린다(서버는 템플릿을 주지 않는다, [결정 10](#결정-사항))
- **HTML**: `<iframe sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={'<base target="_blank">' + body}>`. `allow-scripts` · `allow-same-origin` 을 주지 않는다
- 읽음: TEXT 는 본문 렌더 직후, HTML 은 iframe `onLoad` 뒤 `PUT …/read`. 404 두 코드면 오류 문구 + 상세 버튼만, 읽음 호출 안 함

### 미확정

- 없음. 행사 메일 원문은 본인 메일 행으로 그리고, 그 행을 최소 90일 보관한다([결정 24](#결정-사항), PR #590 결정 6)

---

## 개별 읽음

### 기본 정보

- **Method**: PUT
- **Path**: `/api/me/notifications/{notificationId}/read`
- **인증**: 필요 (`@RequireOnboarding`)
- **설명**: 원문·목적지 화면이 정상 표시된 뒤 프론트가 부른다. 멱등: 이미 읽었으면 바꾸지 않고 기존 `readAt` 을 그대로 돌려준다(최초 `readAt` 유지). 안 읽음으로 되돌리는 API 는 없다

### Path Parameters

| 이름 | 타입 | 설명 |
|------|------|------|
| notificationId | Long | 알림 ID |

### Request Body

없음

### 처리

```
UPDATE WEB_NOTIFICATION SET READ_AT = :now
 WHERE ID = :id AND ACCOUNT_ID = :me AND READ_AT IS NULL
   AND <조회 가능 조건(now)>
```

갱신 0행이면 같은 조건에서 `READ_AT IS NULL` 만 뺀 행을 읽어, 있으면 그 `readAt` 으로 200, 없으면 404. 조건부 UPDATE 라 동시 요청도 최초 값 하나만 남는다.

### Response — 200

```json
{ "notificationId": 9001, "readAt": "2026-12-05T10:03:12Z", "unreadCount": 11 }
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| notificationId | Long | N | | WEB_NOTIFICATION.ID |
| readAt | String | N | 최초 읽음 시각 (재요청이면 기존 값) | WEB_NOTIFICATION.READ_AT |
| unreadCount | Long | N | 처리 뒤 지금 기준 전체 미읽음 수 | 계산: `NotificationVisibility` 미읽음 COUNT |

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 401 | UNAUTHORIZED | 로그인 아님 (백오피스 쿠키 만료 포함) |
| 403 | ONBOARDING_REQUIRED | 온보딩 미완료 |
| 404 | NOTIFICATION_NOT_FOUND | 알림 없음 · 남의 알림(백오피스 로그인 계정이 알림 수신 계정과 다른 경우 포함) · 90일 경과 · 1년 만료 · 역할 범위 밖 |

### N24 백오피스 읽음 호출 경계

코드에서 확인한 사실과 계약:

| 항목 | 확인한 사실 (코드) | 계약 |
|---|---|---|
| 필터 체인 | `SecurityConfig` 에 `/api/admin/**` 전용 체인이 없다. 기본 체인 하나가 `JwtAuthFilter` 로 인증한다 (`SecurityConfig.java:86-153`) | 새 체인·`permitAll` 없음 |
| 어떤 쿠키를 읽나 | 경로가 아니라 **요청 `Origin`** 으로 고른다. `auth.back-office-origins`(`BACK_OFFICE_ORIGINS`) 에 든 Origin 이면 `bo_access_token`, 그 밖이면 `sc_access_token`. `Authorization: Bearer` 가 있으면 그것이 우선 (`JwtAuthFilter.java:81-112`) | 백오피스 화면은 브라우저에서 `NEXT_PUBLIC_API_BASE_URL` 로 직접 `credentials: 'include'` 호출(`back-office-front/src/lib/http.ts`). 따라서 `bo_access_token` 이 쓰인다 |
| 계정 동일성 | JWT 는 `sub`(계정 ID) 만 담고 플랫폼·역할 클레임이 없다. principal 은 `Long accountId` (`JwtService.java:67-78`). 운영자는 같은 `ACCOUNT` 행의 `SYSTEM_ROLE = ADMIN` | `bo_` 토큰으로도 `/api/me/notifications/{id}/read` 가 같은 계정의 알림으로 처리된다. 백오피스에 다른 구글 계정으로 로그인했으면 404 → 미읽음 유지(정상) |
| 온보딩 | `@RequireOnboarding` 는 ADMIN 예외가 없다 (`OnboardingGuardInterceptor.java:50-51`). 백오피스 로그인은 온보딩을 검사하지 않는다 (`AccountRegistrar.findAdmin`) | 읽음 API 도 `@RequireOnboarding` 를 유지한다. 온보딩 미완료 담당 캡틴에게도 `N24` 는 **생성**한다. 종·목록·읽음은 온보딩을 마친 뒤에만 되고, 마친 뒤 최근 90일 안의 `N24` 를 본다(A49). `N24` 는 core-front 알림함(온보딩 완료 필요)에서만 클릭되므로 정상 경로에서 403 은 나지 않는다. 403 이면 미읽음 유지 |
| CORS | `allowCredentials(true)`, 메서드에 `PUT` 포함, Origin 목록은 `cors.allowed-origins` env (`SecurityConfig.java:155-165`). 운영·stage 값은 레포에 없다 | 백오피스는 이미 같은 API 서버를 직접 부르고 있다. 스테이지의 CORS·`BACK_OFFICE_ORIGINS`·로그인 쿠키와 「알림 클릭 → 신청자 목록 로드 → 읽음 요청」은 **BE 구현자가 확인**하고, 환경설정 변경이나 추가 권한이 필요하면 기획 담당자에게 요청한다(A50, [plan 인수인계](./plan.md#be-담당)) |
| 백오피스 주소 | 서버는 `BACK_OFFICE_BASE_URL` → `app.back-office-base-url`(`StudyApplicationLink`, 신청 알림 메일 링크), core-front 는 `NEXT_PUBLIC_BACKOFFICE_URL`(`features/schedule/StudyManageShell.tsx`)을 이미 쓴다 | 새 설정 키를 만들지 않고 core-front 의 `NEXT_PUBLIC_BACKOFFICE_URL` 을 재사용한다. 서버는 `N24` 응답에 주소를 싣지 않는다(프론트가 `action.target.studyId` 로 조립) |

**back-office-front 흐름** (A40):

1. core-front 가 `N24` 클릭 시 새 탭으로 `{NEXT_PUBLIC_BACKOFFICE_URL}/studies/{studyId}?tab=crew&notification={notificationId}` 를 연다. 이 경로는 기존 담당 캡틴 새 신청 메일 링크(`StudyApplicationLink`)와 같은 신청자 탭이다. 백오피스 주소는 core-front 의 기존 공개 환경 값 `NEXT_PUBLIC_BACKOFFICE_URL` 로 조립한다(빌드 인자라 서버 라우트에서는 비어 있으므로 클라이언트 컴포넌트에서 읽는다)
2. 미로그인이면 기존 미들웨어가 `/api/auth/refresh?next=…` → `/login?next=…` 로 보내고, `safeNext` 가 `notification` 쿼리를 포함한 경로를 보존한다. 로그인 성공 뒤 같은 URL 로 돌아온다. 로그인을 중단하면 아무 호출도 없다(미읽음 유지)
3. `StudyConsole` 이 `tab=crew` 의 신청자 목록(`ParticipantsTab`)을 **정상 로드한 뒤**(목록 쿼리 성공) `notification` 이 양의 정수면 `PUT /api/me/notifications/{id}/read` 를 **한 번** 부른다. 결과와 무관하게 `notification` 쿼리를 `router.replace` 로 지운다(새로고침 재호출 방지)
4. 신청자 탭이 403·404·로딩 실패면 읽음을 부르지 않는다. 읽음 호출의 401·403·404·네트워크 오류는 화면에 표시하지 않는다(운영 화면을 막지 않는다)

### 프론트엔드 사용처

- core-front의 `features/notifications/repository.ts`에서 `markNotificationRead(id)`를 호출한다. 원문을 성공적으로 표시하거나 [목적지별 데이터](#클릭-동작-action)를 확인한 뒤에만 호출한다.
- back-office-front: `src/features/studies/StudyConsole.tsx`(또는 `ParticipantsTab`) + `src/features/notifications/repository.ts` (신규, `markNotificationRead`)
- 목적지 조회 불가(PRD §2-7 안내 카드)면 호출하지 않는다

### 미확정

- 없음. 주소 설정 재사용·온보딩 조건 유지는 [결정 20](#결정-사항). 스테이지 환경 확인은 BE 구현자 확인 항목([plan 인수인계](./plan.md#be-담당))

---

## 모두 읽음

### 기본 정보

- **Method**: POST
- **Path**: `/api/me/notifications/read-all`
- **인증**: 필요 (`@RequireOnboarding`)
- **설명**: 선택 필터·불러온 개수와 무관하게 **최초 접수 시점에 알림함에 있던** 조회 가능한 미읽음 전체를 읽음으로 바꾼다. 처리 범위(`asOf` + 생성 경계 `snapshotMaxId` + 역할 범위)는 읽음 처리보다 **먼저 따로 커밋**해 두므로, 읽음 처리가 실패해도 같은 `Idempotency-Key` 재시도는 첫 범위만 다시 적용한다. 이후 도착한 알림(원래 발생 시각이 과거인 복구 생성분 포함), 90일 경과 알림은 건드리지 않고 아무것도 지우지 않는다

### Request Headers

| 이름 | 필수 | 설명 |
|------|------|------|
| Idempotency-Key | Y | 화면이 새 요청을 전송할 때 생성한 UUID v4. 전송 실패·응답 유실 뒤 유효시간 내 재시도는 같은 키를 쓴다. 성공했거나 계정·권한이 바뀌면 버린다. 누락·형식 오류는 400 `INVALID_INPUT` |

### Request Body

없음

### 처리 (범위 확정 트랜잭션 → 읽음 트랜잭션)

두 단계를 **서로 다른 트랜잭션**으로 나눈다. 조립 메서드(`WebNotificationReadAllService.markAll`)는 트랜잭션을 열지 않고 두 빈을 차례로 부른다(같은 빈 안 호출이면 프록시를 거치지 않아 트랜잭션이 갈라지지 않는다).

**1단계: 처리 범위 확정** (`WebNotificationReadAllScopeService.fix`, `REQUIRES_NEW` · `READ_COMMITTED`, 짧게 끝내고 커밋)

1. `WEB_NOTIFICATION_READ_ALL` 에서 (`ACCOUNT_ID = me`, `IDEMPOTENCY_KEY`) 행을 찾는다. `READ_COMMITTED`를 사용해 이 조회 뒤 계정 잠금을 기다리는 사이에 커밋된 알림도 잠금 획득 후 `MAX(ID)`에 반영한다
2. 없으면 [스냅샷 경계 잡기](#스냅샷-경계-잡기)와 같은 방법으로 경계를 잡아(계정 행 `FOR UPDATE` → `MAX(ID)`) `AS_OF = now`, `SNAPSHOT_MAX_ID`, `INCLUDES_MANAGEMENT = 현재 역할 범위` 로 행을 만들고 **커밋한다**. 같은 키 두 요청이 동시에 오면 유일 제약 위반 쪽은 다시 읽어 저장된 범위를 쓴다
3. 있으면 저장된 범위를 그대로 쓴다. 저장된 `INCLUDES_MANAGEMENT` 가 현재 역할 범위와 다르면 **아무것도 바꾸지 않고** 409 `NOTIFICATION_READ_ALL_SCOPE_CHANGED`(캡틴 권한 해제·부여 뒤 재시도. PRD §3-2 「계정·역할 변경 시 진행 중이거나 실패한 처리를 취소하고 새 권한 범위를 적용」)

**2단계: 읽음 처리** (`WebNotificationReadAllApplyService.apply`, 별도 트랜잭션)

인증된 본인의 `ACCOUNT` 행을 `FOR SHARE`로 잠그고 실제 변경 직전에 계정과 운영 알림 권한을 다시 확인한다. 계정이 사라지면 401 `UNAUTHORIZED`, 현재 `ADMIN` 여부가 저장된 `INCLUDES_MANAGEMENT`와 다르면 409 `NOTIFICATION_READ_ALL_SCOPE_CHANGED`를 반환한다. 최초 요청과 재시도 모두 적용하며 실패 시 어떤 알림도 변경하지 않는다. 잠금을 유지한 채 현재 시각 `now`를 읽고 아래 조건으로 갱신한다.

```
UPDATE WEB_NOTIFICATION SET READ_AT = :asOf
 WHERE ACCOUNT_ID = :me AND READ_AT IS NULL
   AND ID <= :snapshotMaxId                                  -- 첫 시도 때 실제로 있던 행만
   AND DELIVER_AT <= :asOf AND DELIVER_AT > :now - 90일 AND EXPIRES_AT > :now
   AND CATEGORY IN (:저장된 범위의 카테고리)
```

- `READ_AT = asOf` 라 재시도로 읽음 시각이 바뀌지 않는다. 이미 읽은 행은 조건에서 빠진다. 대상 삭제·접근 불가로 열 수 없는 알림도 조회 가능 조건만 맞으면 포함한다(POL-0013 §6)
- 2단계가 실패·롤백돼도 1단계 행은 이미 커밋돼 남는다. 그래서 10:00 첫 시도가 실패하고 10:01 에 같은 키로 재시도하면, 그 사이 도착한 알림과 9:50 발생분이 10:01 에 복구 생성된 알림은 모두 `ID > snapshotMaxId` 라 읽음 처리되지 않는다(A42)
- 범위 기록은 생성 후 1일이 지나면 일일 정리 대상이다. 화면은 최초 전송부터 24시간 미만일 때만 같은 키를 다시 보낸다. 24시간 이상 지난 뒤 재시도하면 키를 버리고 만료를 안내한다. 이 클릭으로는 요청을 보내지 않으며 회원이 다시 명시적으로 누른 경우에만 새 범위를 잡는다.

응답에 처리 건수(이번 요청에서 바뀐 행 수)와 처리 뒤 `unreadCount` 를 싣는다.

### Response — 200

```json
{ "asOf": "2026-12-05T10:05:00Z", "updatedCount": 12, "unreadCount": 0 }
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| asOf | String | N | 고정 범위의 기준 시각(최초 접수 시점). 생성 경계 ID 는 응답에 싣지 않는다 | WEB_NOTIFICATION_READ_ALL.AS_OF |
| updatedCount | Integer | N | 이번 요청이 읽음으로 바꾼 수. 재시도면 0일 수 있다 | 계산: UPDATE 행 수 |
| unreadCount | Long | N | 처리 뒤 지금 기준 전체 미읽음 수. `asOf` 뒤 도착분이 있으면 0 이 아니다 | 계산: `NotificationVisibility` |

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 400 | INVALID_INPUT | `Idempotency-Key` 없음·형식 오류 |
| 401 | UNAUTHORIZED | 로그인하지 않았거나 처리 전 계정이 삭제됨 |
| 403 | ONBOARDING_REQUIRED | 온보딩 미완료 |
| 409 | NOTIFICATION_READ_ALL_SCOPE_CHANGED | 최초 범위 확정 뒤 실제 변경 직전 또는 재시도 시점에 운영 알림 접근 범위가 바뀜 |

미읽음이 0건인데 불러도 200(`updatedCount: 0`)이다. 버튼 비활성은 `canMarkAllRead` 로 화면이 막는다.

### 프론트엔드 사용처

- 알림함의 「모두 읽음」은 `canMarkAllRead`가 참이고 처리 중인 요청이 없을 때 실행한다.
- **전송 전 오프라인**이면 「인터넷 연결을 확인한 후 다시 시도해 주세요.」만 표시한다. 새 키나 처리 범위를 만들지 않고, 요청을 대기열에 넣지 않으며, 연결이 복구돼도 자동 실행하지 않는다. 회원이 다시 누를 때 새 요청을 보낸다(A59).
- **전송 후 실패·응답 유실** 시 읽음 상태를 유지한다. 오프라인에서 다시 누르면 연결 안내만 표시하고 기존 요청 키와 최초 범위를 유지한다. 연결 복구 후 회원이 직접 재시도할 때만 유효한 키를 다시 쓴다(A42). 서버가 아직 범위를 저장하지 못했다면 처음 접수되는 시점에 범위가 정해진다.
- 성공하면 키를 버리고 목록·개수를 갱신한다. 409는 기존 키를 폐기하고 새 권한 범위의 첫 목록과 미읽음 수를 조회한다.
- 다른 탭을 포함해 계정·권한이 바뀌면 이전 요청을 취소하고 실패 상태·키를 버린다. 새 계정의 요청으로 자동 전환하지 않는다(A61).

### 미확정

- 없음

---

## 알림 유형 · 카테고리 · 사실 스냅샷 · 클릭 동작

### 카테고리

| category | 화면 필터 (ko / en) | 포함 유형 | 노출 |
|---|---|---|---|
| `STUDY` | 스터디 / Studies | N01~N06 · N08~N14 (공지·활동·일정·클럽 통합) | 모두 |
| `EVENT` | 행사 / Events | N15~N21 | 모두 |
| `FEEDBACK` | 문의 / Support | N22 | 모두 |
| `ACCOUNT` | 계정 / Account | N23 | 모두 |
| `MANAGEMENT` | 스터디 운영 / Study management | N24 | 현재 `SYSTEM_ROLE = ADMIN` 만 (목록·개수·헤더·모두 읽음·원문·읽음 모두) |

카테고리는 유형에서 정해진다(`WebNotificationType.category()`). 생성 때 `WEB_NOTIFICATION.CATEGORY` 에 복사해 필터 인덱스로 쓴다.

클럽의 공지(`N01`)·신규 신청 완료(`N02`)·완주(`N06`)는 `STUDY`에 포함한다. 다음 달 기수에 그대로 이어서 참여하면 신규 신청 이벤트가 없어 `N02`·`N24`가 생기지 않는다. 클럽의 날짜별 출석 칸은 `STUDY_MEETING`에 저장해도 `N08~N14`가 발생하지 않는다(A57).

### 유형 표

`N07` 은 결번(`N08` 에 통합)이라 enum 이 없다. `N03` 은 enum 만 예약하고 생성 경로가 없다(현행 신청은 기본반 편입까지 `N02` 하나, POL-0013 §3-1).

| ID | type | category | action.type | destination | 단계 |
|---|---|---|---|---|---|
| N01 | `STUDY_NOTICE` | STUDY | `POPUP_NOTICE` | (팝업, 상세 `STUDY_SCHEDULE`) | 1차 |
| N02 | `STUDY_JOINED` | STUDY | `NAVIGATE` | `STUDY_SCHEDULE` | 1차 |
| N03 | `STUDY_GROUP_ASSIGNED` | STUDY | `NAVIGATE` | `STUDY_SCHEDULE` | 예약(미생성) |
| N04 | `STUDY_GROUP_CHANGED` | STUDY | `NAVIGATE` | `STUDY_SCHEDULE` | 1차 |
| N05 | `NAVIGATOR_ASSIGNED` | STUDY | `NAVIGATE` | `STUDY_SCHEDULE` | 1차 |
| N06 | `STUDY_COMPLETED` | STUDY | `NAVIGATE` | `MY_STUDY_HISTORY` | 2차 (선행 작업 없음, #591 완료 이벤트에 연결) |
| N08 | `MEETINGS_ADDED` | STUDY | `NAVIGATE` | `STUDY_SCHEDULE` | 1차 |
| N09 | `MEETINGS_RESCHEDULED` | STUDY | `NAVIGATE` | `STUDY_SCHEDULE` | 1차 |
| N10 | `MEETINGS_CANCELLED` | STUDY | `NAVIGATE` | `STUDY_SCHEDULE` | 1차 |
| N11 | `PRESENTER_ASSIGNED` | STUDY | `NAVIGATE` | `STUDY_SCHEDULE` | 1차 |
| N12 | `PRESENTER_UNASSIGNED` | STUDY | `NAVIGATE` | `STUDY_SCHEDULE` | 1차 |
| N13 | `ATTENDANCE_CHANGED` | STUDY | `NAVIGATE` | `STUDY_ATTENDANCE` | 2차 (선행 작업 없음) |
| N14 | `RETRO_OPENED` | STUDY | `NAVIGATE` | `STUDY_RETRO` | 2차 (선행 작업 없음) |
| N15 | `EVENT_REGISTRATION_PENDING` | EVENT | `NAVIGATE` | `EVENT_DETAIL` | 1차 |
| N16 | `EVENT_REGISTRATION_CONFIRMED` | EVENT | `NAVIGATE` | `EVENT_DETAIL` | 1차 |
| N17 | `EVENT_REGISTRATION_DECLINED` | EVENT | `NAVIGATE` | `EVENT_DETAIL` | 1차 |
| N18 | `EVENT_REGISTRATION_CANCELLED` | EVENT | `NAVIGATE` | `EVENT_DETAIL` | 1차 |
| N19 | `EVENT_ANNOUNCEMENT` | EVENT | `POPUP_EVENT_MAIL` | (팝업, 상세 `EVENT_DETAIL`) | 1차 |
| N20 | `EVENT_DETAILS_CHANGED` | EVENT | `NAVIGATE` | `EVENT_DETAIL` | 1차 |
| N21 | `EVENT_CANCELLED` | EVENT | 원문 연결 전 `NAVIGATE`, 연결 후 `POPUP_EVENT_MAIL` | `EVENT_DETAIL` | 1차 |
| N22 | `FEEDBACK_REPLIED` | FEEDBACK | `NAVIGATE` | `FEEDBACK_DETAIL` | 1차 |
| N23 | `WELCOME` | ACCOUNT | `NAVIGATE` | `MY_PAGE` | 1차 |
| N24 | `STUDY_APPLICATION_RECEIVED` | MANAGEMENT | `ADMIN_TAB` | `ADMIN_STUDY_APPLICANTS` | 1차 |

### 대상 블록 (`subject`)

모든 알림이 같은 모양이다. 생성 당시 이름을 고정 저장한다(A44). 해당 없는 칸은 null.

| 필드 | 타입 | NULL | 설명 |
|---|---|---|---|
| kind | String | N | `STUDY` · `EVENT` · `FEEDBACK` · `SERVICE`(N23, 대상 줄 「스터디클럽 / StudyClub」) |
| studyId | Long | Y | `STUDY.ID` (STUDY · N24) |
| studyKind | String | Y | `STUDY` · `CLUB` (스터디인지 클럽인지. 클럽은 분반명 미표시·N06 문구 분기) |
| studyTitle | String | Y | 생성 당시 스터디명 |
| studyGroupId | Long | Y | `STUDY_GROUP.ID`. 공통 킥오프 일정(`N08`·`N09`)과 `N24`는 null. 개인 킥오프 출결(`N13`)은 변경 당시 소속 일반 분반 ID |
| groupName | String | Y | 생성 당시 실제 분반명. 클럽·공통 킥오프 일정·반 없음은 null. 개인 킥오프 출결은 기록 본인이 속한 일반 분반명 |
| eventId | Long | Y | `CLUB_EVENT.ID` |
| eventTitle | String | Y | 생성 당시 행사명 |
| feedbackId | Long | Y | `FEEDBACK.ID` |
| feedbackTitle | String | Y | 생성 당시 문의 제목 |

### 유형별 `payload`

`payload` 는 `subject` 를 뺀 유형별 사실이다. 모든 키는 NOT NULL 이 기본이고 nullable 은 표에 적는다. **온라인 참여 링크 원문·주소·이메일·전화번호·닉네임은 어떤 payload 에도 넣지 않는다.**

공통 조각 `MeetingRef` = `{ "meetingId": Long, "meetingKind": "KICKOFF" | "REGULAR", "meetingNumber": Integer }`. `meetingNumber` 는 생성 당시 표시 번호(`MeetingSchedule.numbersOf`, 킥오프 = 0, 정규 1..n)를 고정한 값이다. 이후 앞 회차 삭제로 번호가 바뀌어도 과거 알림은 그대로다.

| type | payload 키 | 예시 |
|---|---|---|
| `STUDY_NOTICE` | `noticeId`(Long) | `{ "noticeId": 77 }` |
| `STUDY_JOINED` | `applicationId`(Long) | `{ "applicationId": 501 }` |
| `STUDY_GROUP_ASSIGNED` | 없음 (`subject.groupName` 이 배정 분반) | `{}` |
| `STUDY_GROUP_CHANGED` | `previousGroupName`(String, Y — 표시하지 않지만 사실 기록) | `{ "previousGroupName": "기본반" }` |
| `NAVIGATOR_ASSIGNED` | 없음 (`subject.groupName`) | `{}` |
| `STUDY_COMPLETED` | `participantId`(Long, `COMPLETED`로 바뀐 명부 행), `cohortMonth`(String, 클럽 기수의 연월 `YYYY-MM`, 일반 스터디는 null) | `{ "participantId": 812, "cohortMonth": "2026-08" }` |
| `MEETINGS_ADDED` · `MEETINGS_RESCHEDULED` · `MEETINGS_CANCELLED` | `count`(Integer ≥ 1), `meetings`(MeetingRef[], 회차 순) | `{ "count": 3, "meetings": [ … ] }` |
| `PRESENTER_ASSIGNED` · `PRESENTER_UNASSIGNED` | `meeting`(MeetingRef) | `{ "meeting": { "meetingId": 311, "meetingKind": "REGULAR", "meetingNumber": 3 } }` |
| `ATTENDANCE_CHANGED` | `meeting`(MeetingRef), `status`(저장된 새 값 `PRESENT`·`LATE`·`ABSENT`·`EXCUSED`), `previousStatus`(저장 직전 서버 값, 같은 enum, Y — null 이면 기록 없음에서 입력. 사실 기록용이며 문구에 쓰지 않는다) | `{ "meeting": {…}, "status": "PRESENT", "previousStatus": "ABSENT" }` |
| `RETRO_OPENED` | `meeting`(MeetingRef, 항상 REGULAR), `deadline`(String, 전달 시점에 계산한 작성 마감. 표시하지 않지만 사실 기록) | `{ "meeting": {…}, "deadline": "2026-12-12T11:00:00Z" }` |
| `EVENT_REGISTRATION_PENDING` | `registrationId` | `{ "registrationId": 88 }` |
| `EVENT_REGISTRATION_CONFIRMED` | `registrationId`, `channel`(`ONLINE`·`OFFLINE`) | `{ "registrationId": 88, "channel": "ONLINE" }` |
| `EVENT_REGISTRATION_DECLINED` | `registrationId`, `cause`(`ADMIN`·`EVENT_ENDED`) | |
| `EVENT_REGISTRATION_CANCELLED` | `registrationId`, `cause`(`SELF`·`ADMIN`) | |
| `EVENT_ANNOUNCEMENT` | `eventMailId` | `{ "eventMailId": 31 }` |
| `EVENT_DETAILS_CHANGED` | `changedFields`(String[], 순서 고정 `TIME` → `VENUE` → `ONLINE_URL`, 1개 이상, 그 수신자가 받을 항목만) | `{ "changedFields": ["TIME", "ONLINE_URL"] }` |
| `EVENT_CANCELLED` | 없음. 원문 연결 여부는 `action.type` 과 아래 판정으로 | `{}` |
| `FEEDBACK_REPLIED` | `feedbackType`(`QUESTION`·`IDEA`·`BUG`) | `{ "feedbackType": "BUG" }` |
| `WELCOME` | 없음 | `{}` |
| `STUDY_APPLICATION_RECEIVED` | `applicationId` | `{ "applicationId": 502 }` |

`EVENT_CANCELLED` 의 취소메일 연결 전·후 판정: `WEB_NOTIFICATION.CONTENT_ID` 가 null 이면 연결 전(`action.type = NAVIGATE`, `destination = EVENT_DETAIL`), 값이 있으면 연결 후(`action.type = POPUP_EVENT_MAIL`). 프론트는 `action.type` 만 본다(`hasMailContent` 같은 별도 필드를 두지 않는다 — 판정이 한 곳).

### 클릭 동작 (`action`)

| 필드 | 타입 | NULL | 설명 |
|---|---|---|---|
| type | String | N | `POPUP_NOTICE`(공지 원문 팝업) · `POPUP_EVENT_MAIL`(행사 메일 원문 팝업) · `NAVIGATE`(같은 탭 이동) · `ADMIN_TAB`(운영 콘솔 새 탭) |
| destination | String | Y | 아래 표. `POPUP_*` 이면 팝업 안 상세 버튼 목적지 |
| target | Object | N | 경로 조립용 ID. `{ studyId, studyGroupId, meetingId, eventId, feedbackId }`, 해당 없는 칸 null |

| destination | core-front 경로 (프론트가 조립, `{locale}` 접두) | 쓰는 target |
|---|---|---|
| `STUDY_SCHEDULE` | `/my/joined/{studyId}/schedule` | studyId |
| `STUDY_ATTENDANCE` | `/my/joined/{studyId}/schedule/attendance` | studyId |
| `STUDY_RETRO` | `/my/joined/{studyId}/schedule/retro?meeting={meetingId}` | studyId · meetingId |
| `MY_STUDY_HISTORY` | `/my/joined?status=ended` (스터디·클럽 동일, PR #590 결정 4) | studyId |
| `EVENT_DETAIL` | `/events/{eventId}` | eventId |
| `FEEDBACK_DETAIL` | `/my/feedbacks/{feedbackId}` | feedbackId |
| `MY_PAGE` | `/my` | — |
| `ADMIN_STUDY_APPLICANTS` | `{NEXT_PUBLIC_BACKOFFICE_URL}/studies/{studyId}?tab=crew&notification={id}` (새 탭, `rel="noopener"`) | studyId |

일반 이동은 목적지에 `notification={id}`를 붙인다. 알림이 접근 권한을 부여하지 않는다. 목적지 API가 현재 권한을 확인하고 필요한 데이터를 정상적으로 표시한 뒤 읽음을 요청한다. 읽음 처리 후 알림용 쿼리만 제거하고 다른 쿼리는 유지한다. 조회 불가(403·404) 시 PRD §2-7 안내 카드를 표시하고 미읽음으로 남긴다(A40·A45·A62).

- **일정**은 이미 같은 화면을 보고 있어도 현재 소속 분반과 회차 데이터를 새로 조회한다. 이전 일정 캐시만 표시되거나 조회에 실패하면 읽음을 요청하지 않는다. 공통 킥오프도 현재 분반의 일정표에서 확인한다. 스냅샷의 분반명은 알림 발생 당시 정보다.
- **행사 신청 결과**(`N15~N18`)는 `/events/{eventId}?notification={id}&registration=1`로 이동한다. 새로 조회한 `GET /api/events/{eventId}`의 `myRegistration`이 있고 내 신청 결과가 표시돼야 한다. 공개 정보만 표시되면 읽음 처리하지 않는다. 신청 결과가 표시되면 참여 링크가 아직 없어도 읽음 처리한다.
- **행사 정보 변경·원문 없는 취소**(`N20`·`N21`)는 `registration=1` 없이 최신 행사 상세를 정상 표시하면 된다. 원문 팝업의 상세 버튼에는 읽음용 쿼리를 넣지 않는다.

---

## 문구 렌더링 (ko/en)

서버는 문장을 저장하지 않는다. 프론트가 `type` + `subject` + `payload` 로 현재 화면 언어의 문장을 만든다(`features/notifications/copy.ts`, 표 기반). 문구 의미가 바뀌는 개편은 기존 유형을 고치지 않고 새 `type` 을 추가한다(POL-0013 §4).

**대상 줄**: STUDY 는 `{studyTitle} · {groupName}`(groupName 이 null 이면 스터디명만), EVENT 는 `{eventTitle}`, FEEDBACK 은 `{feedbackTitle}`, SERVICE 는 `스터디클럽 / StudyClub`.

**회차 표기** `label(m)`: ko 는 REGULAR `{n}회차`, KICKOFF `킥오프`(「0회차」 금지). en 은 `session {n}` / `the kickoff`.

| type | ko | en |
|---|---|---|
| STUDY_NOTICE | 새로운 공지가 도착했어요. | You have a new study notice. |
| STUDY_JOINED | 스터디 신청이 완료되었어요. 참여 안내와 일정을 확인해 주세요. | You have joined the study. View the participation details. |
| STUDY_GROUP_ASSIGNED | 참여 분반이 {groupName}(으)로 배정되었어요. | You were assigned to {groupName}. |
| STUDY_GROUP_CHANGED | 참여 분반이 {groupName}(으)로 변경되었어요. 일정을 확인해 주세요. | Your group changed to {groupName}. Check the schedule. |
| NAVIGATOR_ASSIGNED | {groupName} 네비게이터로 지정되었어요. 일정과 출석을 관리할 수 있어요. | You were assigned as the {groupName} navigator. |
| STUDY_COMPLETED | 스터디를 완주했어요! 내 스터디룸에서 참여 기록을 확인해 주세요. / 클럽 예시(`2026-08`) 2026년 8월 기수를 완주했어요. 내 스터디룸에서 참여 기록을 확인해 주세요. | You completed the study! View your participation history. / You completed the August 2026 cohort. View your history in My study room. |
| MEETINGS_ADDED | count=1: {label}가 새로 등록되었어요. 일정표를 확인해 주세요. (킥오프: 킥오프 일정이 새로 등록되었어요. 일정표를 확인해 주세요.) / count≥2: 새 회차 {count}개가 등록되었어요. | A new session ({label}) was added. Check the schedule. (킥오프: The kickoff was scheduled. Check the schedule.) / {count} new sessions were added. |
| MEETINGS_RESCHEDULED | count=1: {label} 일정이 변경되었어요. 변경된 일시를 확인해 주세요. (킥오프: 킥오프 일정이 변경되었어요. 변경된 일시를 확인해 주세요.) / count≥2: 예정된 회차 {count}개의 일정이 변경되었어요. 변경된 일시를 확인해 주세요. | The schedule for {label} has changed. Check the updated date and time. (킥오프: The kickoff schedule changed. Check the new date and time.) / The schedule for {count} upcoming sessions has changed. |
| MEETINGS_CANCELLED | count=1: {label}가 취소되었어요. 남은 일정을 확인해 주세요. / count≥2: 예정된 회차 {count}개가 취소되었어요. 남은 일정을 확인해 주세요. | {label} was cancelled. Check the remaining schedule. / {count} upcoming sessions were cancelled. |
| PRESENTER_ASSIGNED | {label} 발표자로 지정되었어요. 발표 일정을 확인해 주세요. | You were assigned as the presenter for {label}. Check your presentation schedule. |
| PRESENTER_UNASSIGNED | {label} 발표자 지정이 해제되었어요. | Your presenter assignment for {label} was removed. |
| ATTENDANCE_CHANGED | {label} 출결 기록이 {status}(으)로 변경되었어요. (킥오프: 킥오프 출결 기록이 {status}(으)로 변경되었어요.) 단문 1종, `previousStatus` 와 무관하게 같은 문장, 이전 값 병기 없음 | Your attendance record for {label} was changed to {status}. |
| RETRO_OPENED | {label} 회고를 작성할 수 있어요. 모임에서 느낀 점을 남겨 주세요. | You can write a retrospective for {label}. Share your thoughts on the meeting. |
| EVENT_REGISTRATION_PENDING | 행사 신청이 접수되었어요. 운영진 확인을 기다려 주세요. | Your event application is awaiting review. |
| EVENT_REGISTRATION_CONFIRMED | ONLINE: 온라인 참가가 확정되었어요. 참여 링크를 확인해 주세요. / OFFLINE: 오프라인 참가가 확정되었어요. 장소와 일정을 확인해 주세요. | Your online attendance is confirmed. View the joining link. / Your in-person attendance is confirmed. Check the venue and schedule. |
| EVENT_REGISTRATION_DECLINED | 이번 행사에 참여하기 어렵게 되었어요. 신청 결과를 확인해 주세요. | Your event application was declined. View the result. |
| EVENT_REGISTRATION_CANCELLED | 행사 신청이 취소되었어요. 내 신청 내역을 확인해 주세요. | Your event registration was cancelled. |
| EVENT_ANNOUNCEMENT | 행사 안내가 도착했어요. | You have a new event announcement. |
| EVENT_DETAILS_CHANGED | 1개: TIME 행사 일정이 변경되었어요. 변경된 일시를 확인해 주세요. / VENUE 행사 장소 안내가 변경되었어요. 방문 전 위치를 확인해 주세요. / ONLINE_URL 온라인 참여 링크가 업데이트되었어요. 참여 링크를 확인해 주세요. · 2개 이상: 행사 {항목·항목}이 변경되었어요. 변경된 안내를 확인해 주세요. (항목명 TIME=일시, VENUE=장소, ONLINE_URL=온라인 참여 링크, 「·」로 연결) | The event schedule changed. Check the updated time. / The venue information changed. Check it before travelling. / The online joining link was updated. Check the joining link. · The event {time and online joining link} changed. Check the updated details. |
| EVENT_CANCELLED | 행사가 취소되었어요. 취소 안내를 확인해 주세요. | The event was cancelled. Check the cancellation details. |
| FEEDBACK_REPLIED | {QUESTION=문의 · BUG=오류 신고 · IDEA=개선 의견}에 답변이 도착했어요. | You have a reply to your {support request · bug report · suggestion}. |
| WELCOME | 스터디클럽에 오신 것을 환영해요! 내 정보와 연결 상태를 확인해 보세요. | Welcome to StudyClub! Review your profile and connections. |
| STUDY_APPLICATION_RECEIVED | 담당 스터디에 새 신청이 도착했어요. 신청자를 확인해 주세요. | A new application arrived for your study. View the applicants. |

출석 상태 이름: `PRESENT` 출석/present, `LATE` 지각/late, `ABSENT` 결석/absent, `EXCUSED` 휴가/excused. `ATTENDANCE_CHANGED` 문장은 PR #590 의 POL-0013 §4 · playground `packages/mock/src/data/notifications.ts`(`attendance-*` 예시 5개)와 글자 단위로 같다(「최종 확정」 표현 없음). 조사(`가/이`, `(으)로`, `을/를`)는 프론트의 받침 판정 함수로 맞춘다(킥오프·회차 숫자·분반명 모두). en 문구는 playground `packages/mock/src/data/notifications.ts` 의 en 값이 기준이다. 문구 확정은 기획 소유이며, 위 표와 PRD 가 다르면 PRD/POL 이 이긴다.

---

## 생성 규칙

### 결합 전략: 발생 건 아웃박스 (`WEB_NOTIFICATION_DISPATCH`)

```mermaid
sequenceDiagram
    participant S as 업무 서비스 (한 트랜잭션)
    participant L as 업무별 웹 알림 구독자 (BEFORE_COMMIT)
    participant D as WEB_NOTIFICATION_DISPATCH (+ RECIPIENT)
    participant P as WebNotificationDeliveryService
    participant W as WEB_NOTIFICATION
    S->>S: 업무 저장 → 도메인 이벤트 발행
    S->>L: 같은 트랜잭션
    L->>D: 발생 건 1행 + 수신자 스냅샷 (실패 시 업무 전체 롤백)
    Note over S,D: 커밋
    D--)P: AFTER_COMMIT @Async (즉시 전달) / 1분 주기 폴러 (복구 · 예약)
    P->>W: 수신자 재검증 후 INSERT … 유일 키 충돌은 건너뜀
    P->>D: DONE (실패는 재시도 → FAILED + 운영 알람)
```

1. **원래 업무와 같은 트랜잭션에는 발생 건만 쓴다.** 업무 서비스가 도메인 이벤트를 발행하면, 다른 빈의 `@TransactionalEventListener(BEFORE_COMMIT)` 구독자가 `WEB_NOTIFICATION_DISPATCH` 1행과 수신자 스냅샷(`WEB_NOTIFICATION_DISPATCH_RECIPIENT`)을 같은 트랜잭션에 저장한다. 업무가 롤백·검증 실패·미리보기면 이벤트도 발생 건도 없다(POL-0013 §2-1). 이 저장이 실패하면 예외를 삼키지 않아 업무도 롤백된다 — 메일 아웃박스(`NOTIFICATION`)와 같은 규칙([domain-events](../domain-events/spec.md) 「아웃박스 행을 만드는 구독자는 `BEFORE_COMMIT`」)
2. **알림 행은 커밋 뒤 만든다.** `AFTER_COMMIT` `@Async` 구독자가 그 발생 건을 바로 전달한다(대부분 몇 초 안). 실행기 대기열이 넘쳐 버려져도 발생 건이 DB 에 있어 폴러가 메운다
3. **폴러**(`WebNotificationDispatchScheduler`, 1분 주기 fixedDelay): `STATUS = PENDING AND NEXT_ATTEMPT_AT <= now` 를 오래된 순 100건씩. 즉시 전달 중인 건과 겹치지 않게 `LOCKED_AT`(선점 5분 만료)을 조건부 UPDATE 로 잡는다(`NotificationClaimService` 와 같은 방식, ShedLock 없음)
4. **전달(멱등)**: 수신자 100명 단위 트랜잭션으로 나눠, 수신자마다 [재검증](#수신-대상-재검증) 후 `WEB_NOTIFICATION` 을 `INSERT`. 계정 `FOR SHARE` 잠금을 쥐는 시간이 이 트랜잭션 길이라, [스냅샷 경계](#스냅샷-경계-잡기)의 대기 상한도 이 값으로 정해진다. 유일 제약 `(ACCOUNT_ID, DEDUP_KEY)` 충돌은 이미 만든 것으로 보고 건너뛴다. 그래서 재처리는 **누락 회원만 보충**한다(A36). 이메일·디스코드 쪽 코드는 전혀 부르지 않는다(외부 채널 재전송 없음)
5. **실패와 알람**: 전달 중 예외면 `ATTEMPT_COUNT + 1`, `NEXT_ATTEMPT_AT = now + 2^시도 분`(최대 30분), `LAST_ERROR` 에 예외 클래스 이름만. 5회 실패면 `FAILED` + `OpsAlertNotifier.send(ERROR, "웹 알림 생성 실패", {dispatchId, type, attempts})`. 첫 실패는 WARN 로그(`dispatchId` · `type`)만. `FAILED` 는 자동으로 다시 돌지 않는다. 원인을 고친 뒤 운영자가 DB 에서 `PENDING` 으로 되돌리면 같은 규칙으로 누락분만 보충된다(백오피스 재처리 UI 는 범위 밖, POL-0013 §1). 이 절차를 [ops-alerts](../ops-alerts/spec.md) 표에 한 줄 추가한다(구현 PR)
6. **수신자 0명**은 `DONE` 으로 정상 종료한다(POL-0013 §2-8)

### 발생 건 식별자와 중복 방지 키

- **발생 건 식별자** `SOURCE_KEY`: 유형별로 아래 [발생 지점 표](#유형별-발생-지점--수신-대상--발생-건-식별자) 의 값. `UNIQUE(TYPE, SOURCE_KEY)` 라 같은 발생 건의 발생 건 행은 하나다. 이미 있으면 새로 만들지 않는다(요청 연타·재처리)
- **중복 방지 키** `DEDUP_KEY` = `{TYPE}:{SOURCE_KEY}`, 유일 제약은 `(ACCOUNT_ID, DEDUP_KEY)` = POL-0013 §5 의 「발생 건 식별자 + 규칙 ID + 수신 계정 ID」. 이메일 행 ID·템플릿 ID·현재 시각을 쓰지 않는다
- **변경형 알림의 식별자는 도메인 이벤트의 `eventId`(UUID)**: 회차 일시 변경·분반 이동처럼 「저장 요청 1건」이 발생 건인 유형은, 그 요청이 발행한 도메인 이벤트의 `eventId` 를 쓴다. 값이 같은 재저장·재시도는 실제 변경이 없어 이벤트 자체가 나지 않는다(POL-0013 §2-5). 별도 저장 `A → B → A` 는 이벤트 둘 → 알림 둘(A36)
- **실제 변경 판정은 업무 서비스가** 저장 전후 값을 비교해 이벤트에 「실제로 바뀐 것만」 담는다. 한 트랜잭션 안에서 바뀌었다 돌아온 값은 전후 비교에서 빠진다

### 수신 대상 재검증

발생 건에 **발생 시점 수신자를 고정**하고(POL-0013 §2-3), 전달 직전에 다음을 다시 본다. 새로 합류한 사람은 추가하지 않는다.

| 검사 | 적용 | 방법 |
|---|---|---|
| 계정이 있다(탈퇴 아님) | 모든 유형 | `ACCOUNT` 행을 `FOR SHARE` 로 읽고 있을 때만 INSERT (탈퇴 트랜잭션의 계정 쓰기 잠금과 직렬화. 탈퇴 커밋 뒤면 행이 없어 생성 안 됨, A47) |
| 일반 분반 자격 유지 | 정규 일정 `N08`·`N09`·`N10`, 발표자 제외 `N12` | 지금 그 분반의 `ACTIVE` 명부에 없으면 제외 |
| 공통 킥오프 자격 유지 | `N08`·`N09` 중 `meetingKind = KICKOFF` | 현재 같은 스터디의 `ACTIVE` 참여자. 같은 스터디 내 반 이동은 허용하고 중단자는 제외 |
| 본인 출결 열람 | `N13` | 해당 스터디 `ACTIVE`·`COMPLETED`이며 본인 출석 탭 접근 가능. 중단한 캡틴도 제외 |
| 담당 캡틴 유지 | `N24` | 지금도 `STUDY.OWNER_CAPTAIN_ID = 수신자` 이고 `SYSTEM_ROLE = ADMIN` (A35) |
| 본인 결과 알림 | `N02`·`N04`·`N05`·`N06`·`N11`·`N15~N18`·`N22`·`N23` | 계정 유효성만 |
| 회고 대상 | `N14` | 전달 시점에 회고 화면에 들어가 실제로 작성할 수 있는 미작성자를 계산. 참여 중단자 제외 ([N14](#n14-회고-예약)) |
| 생성 스위치 | 모든 유형 | `web-notification.enabled` 가 켜져 있어야 한다 ([출시](#출시-기준)) |

`N22`는 전달 전 계정 확인에 더해 첫 공개 답변을 저장하는 트랜잭션에서 **제목을 복사하기 전에** 제출자 계정에 공유 잠금을 건다. 계정이 이미 없으면 답변 저장은 유지하고 웹 알림 발생 건·수신자 행·문의 제목 사본을 모두 생략한다(A63).

### 묶음 규칙

- 정규 회차 `N08`·`N09`·`N10`은 저장 요청·분반·수신자별 1건이다. 공통 킥오프 `N08`·`N09`는 저장 요청·스터디·수신자별 1건이다. 한 요청의 복수 회차는 `payload.count`·`meetings`로 묶고 서로 다른 저장은 합치지 않는다.
- `N20`: 한 저장의 변경 항목 중 **그 수신자가 받을 항목의 합집합** 1건(아래 표). 해당 항목이 없는 수신자는 0건
- `N04`·`N05` 를 한 저장에서 함께 바꾸면 각각 1건(서로 다른 유형·식별자, A07)
- 같은 계정이 여러 역할로 수신 대상이 되어도 `(ACCOUNT_ID, DEDUP_KEY)` 로 1건(A03·A36). 전역적으로 행위자 본인을 빼지 않는다. 본인 제외는 `N11`·`N12` 만

### N21 행사 전체 취소와 취소메일 연결

두 작업이 서로를 찾아 연결한다. 알림 전달기는 `N21` 행을 만들 때 이미 접수된 본인 취소메일을 찾아 넣고, 취소메일 접수는 이미 있는 `N21` 행에 원문을 단다. 두 작업이 동시에 돌면 「서로 아직 없음」을 보고 둘 다 연결 없이 끝날 수 있으므로(리뷰 #589 r4808933741), **행사 행 잠금으로 줄을 세우고 주기 보정을 둔다**.

1. **발생 건**: 행사 취소(`club_event.cancelled`)에서 즉시 `N21` 발생 건을 만든다. 수신자 = 그 이벤트의 `cancelledRegistrationIds` 의 계정(취소 직전 `PENDING`·`CONFIRMED`). 기존 취소·참가 불가·탈퇴자는 이미 그 목록에 없다. 같은 트랜잭션의 일괄 신청 취소는 `club_event.registrations_cancelled` 를 발행하지 않으므로 `N18` 이 생기지 않는다(현행 코드와 같음). 같은 저장의 다른 변경도 `N20` 을 만들지 않는다(행사 취소는 상태 전환 API 단독 저장)
2. **줄 세우기(행사 행 잠금)**: 아래 ①②는 각자의 트랜잭션에서 상대 쪽을 조회하기 전에 `SELECT ID FROM CLUB_EVENT WHERE ID = :eventId FOR UPDATE` 를 잡는다(②는 첫 문장, ①은 아래 계정 잠금 다음). 같은 행사에 대한 두 작업은 이 잠금에서 한 줄로 서므로, 뒤에 선 쪽은 앞선 쪽의 커밋 결과를 반드시 본다. `N21` 전달 트랜잭션은 `READ COMMITTED` 로 열어 잠금 뒤의 조회가 최신 커밋을 읽게 한다(취소메일 쪽 `UPDATE` 는 원래 최신 커밋을 읽는다). 잠금 순서는 전역으로 `ACCOUNT` → `CLUB_EVENT` 다(탈퇴·신청 제출이 계정을 먼저 잠그고 행사를 잠근다). 그래서 전달기는 한 덩어리의 계정을 ID 오름차순으로 먼저 `FOR SHARE` 로 읽은 뒤 행사 행을 잠그고, 그 뒤에 취소메일을 조회한다. 취소메일 접수 쪽은 행사 행만 잠그므로 이 순서와 엇갈리지 않아 교착이 없다. 「첫 문장」의 뜻은 「취소메일을 조회하기 전」이다(계정 잠금은 메일을 읽지 않는다)
   - **① `N21` 생성 시 이미 접수된 본인 취소메일이 있으면 즉시 연결**: 전달기는 `N21` 행을 만들 때, 같은 행사의 `EVENT_MAIL.TYPE = CANCELLATION` 메일 중 그 수신자가 `EVENT_MAIL_RECIPIENT` 에 있는 **가장 이른** `EVENT_MAIL.ID` 를 `CONTENT_ID` 로 넣는다
   - **② 취소메일 접수 시 기존 `N21` 이 있으면 즉시 연결**: 취소 안내 메일(`club_event_mail.sent`, `type = CANCELLATION`)의 `BEFORE_COMMIT` 구독자가 그 메일의 `EVENT_MAIL_RECIPIENT` 계정마다:
     ```
     UPDATE WEB_NOTIFICATION SET CONTENT_ID = :eventMailId, CONTENT_LINKED_AT = :now
      WHERE ACCOUNT_ID = :recipient AND DEDUP_KEY = 'EVENT_CANCELLED:event:{eventId}'
        AND CONTENT_ID IS NULL
        AND DELIVER_AT > :now - 90일 AND EXPIRES_AT > :now
     ```
     메일 접수가 롤백되면 연결도 없다(같은 트랜잭션). 이메일 전송 실패는 연결에 영향이 없다(A32)
3. **③ 미연결 보정**: [보정 작업](#보정-작업-webnotificationreconcilescheduler)이 10분마다 최근 90일 안의 `N21` 중 `CONTENT_ID IS NULL` 인 행을 찾아, 위 ①과 같은 「본인이 받은 가장 이른 취소메일」이 있으면 ②와 같은 조건부 `UPDATE` 로 연결한다. 잠금으로 막히지 않은 경로(예: 잠금 추가 전 배포 경계, 수동 DB 복구)가 남아도 결국 연결된다
4. **불변 조건**: 어느 순서로 실행돼도 `CONTENT_ID IS NULL` 조건부 갱신이라 **본인 최초 취소메일 하나**로 수렴한다(재발송·추가 취소메일이 덮지 않음, A31 · A52). 연결은 `CONTENT_ID`·`CONTENT_LINKED_AT` 만 바꾸고 `ID`·`DELIVER_AT`·`READ_AT`·`PAYLOAD`·`CREATED_AT` 은 건드리지 않는다(재정렬·문구 변경·안 읽음 복귀 없음). `N18`·`N19` 를 만들지 않는다. 90일 지난 알림은 연결하지 않는다
5. 연결은 만료를 늘리지 않는다(`EXPIRES_AT` 불변, A46)

### N20 행사 정보 변경 판정

행사 수정 저장(`AdminClubEventService.update`)이 저장 전후를 비교해 새 도메인 이벤트 `club_event.details_changed`(`changedFields`, 전후 값은 싣지 않음)를 발행한다. 공개 중(`PUBLISHED`·`CLOSED`)이고 아직 끝나지 않은 행사만, `CANCELLED` 와 종료 행사는 발행하지 않는다.

| 항목 | 비교 | 받는 사람 |
|---|---|---|
| `TIME` | 시작·종료의 UTC 절대 시각 | `CONFIRMED` + `PENDING` |
| `VENUE` | `CLUB_EVENT_CHANNEL.LOCATION`(OFFLINE) 앞뒤 공백 제거 문자열. null ↔ 빈 문자열은 같다 | `OFFLINE` 채널 `CONFIRMED` |
| `ONLINE_URL` | `CLUB_EVENT_CHANNEL.ONLINE_URL` 앞뒤 공백 제거 문자열(대소문자·쿼리 정규화 없음). **새 값이 비어 있으면(삭제) 알리지 않는다**. 최초 등록(빈 → 값)은 알린다 | `ONLINE` 채널 `CONFIRMED` |

- 같은 저장에서 `REVIEW → AUTO` 로 **이번에 확정된** 신청(`club_event.registrations_confirmed` 의 `registrationIds`)은 `N16` 만 받고 `N20` 에서 뺀다(A30). 구독자는 같은 트랜잭션의 두 이벤트를 모두 받아야 하므로 `details_changed` 페이로드에 `newlyConfirmedRegistrationIds` 를 함께 싣는다
- 내부 메모·설명 수정·공백만 바뀐 링크는 `changedFields` 에 들어가지 않는다(A29)

### N14 회고 예약

기존 회고 작성 규칙(`MeetingRetroService`)은 **그대로 둔다**(PR #590 결정 3). 알림은 그 규칙을 읽기만 한다. 목표는 「알림을 받은 순간 회고 화면에 들어가 실제로 작성할 수 있고 아직 안 쓴 사람에게만, 회차·회원별 한 번」이다.

**기존 규칙 (코드 확인, `MeetingRetroService`)**

| 항목 | 현재 계산 | 위치 |
|---|---|---|
| 작성 시작 `opensAt` | `END_AT` 이 있으면 그 값, 없으면 `SCHEDULED_AT + 120분` | `meetingEndAt()` |
| 작성 마감 `deadline` | 같은 분반의 다음 정규 회차 `SCHEDULED_AT`. 마지막 정규 회차면 `opensAt + 7일` | `deadline()` |
| 쓸 사람 | 그 분반 명부 행 중 `JOINED_AT ≤ SCHEDULED_AT` 이고 (`LEFT_AT` 없음 또는 `LEFT_AT ≥ SCHEDULED_AT`). 캡틴도 명부에 있으면 포함 | `isWritableParticipant()` |
| 제외 | 킥오프(`RETRO_NOT_OPEN`) | `assertMeetingEnded()` |
| 화면 접근 | 알림 수신자는 현재도 해당 분반 명부의 `ACTIVE`·`COMPLETED` 상태여야 한다. 관리 권한만으로는 수신할 수 없다 | `StudyCaptainGuard.VIEWER_STATUSES`, 화면 진입의 `StudyMeetingService.myGroupId()` |

「쓸 사람」은 **회차 시작 시점**의 자격이고 「화면 접근」은 **지금**의 자격이라 둘 다 필요하다. 저장 API(`write()`)는 참여 상태를 보지 않아, 회차 시작 뒤에 중단한 사람도 「쓸 사람」 조건은 통과한다. 알림이 「쓸 사람」만 재사용하면 열 수 없는 화면으로 안내하게 된다. 회고 컨트롤러에는 `@RequireGroupRoster` 가 붙어 있지 않고 판정은 서비스가 `StudyCaptainGuard` 로 한다.

`END_AT` 은 디스코드 출석이 4시간 넘게 열린 회차를 닫을 때만 그 순간 시각으로 기록한다(`DiscordAttendanceService.pickMeeting`). 그래서 `END_AT` 이 기록되는 시점에는 대개 기본 작성 시작(`SCHEDULED_AT + 120분`)이 이미 지났다.

**구현 방식**: 위 세 계산을 `MeetingRetroService` 안의 private 메서드에서 꺼내 `RetroWritePolicy`(api `retro` 패키지, 상태 없는 컴포넌트)로 옮기고 회고 서비스와 알림이 함께 부른다. 계산식은 바꾸지 않는 이동이다(기존 회고 테스트가 그대로 통과해야 한다). 알림 수신 판정은 이 컴포넌트의 「쓸 사람」에 `StudyCaptainGuard.VIEWER_STATUSES` 를 함께 건다. 상태 목록을 알림 쪽에 따로 적지 않고, `write()` 와 회고 화면의 접근 판정은 바꾸지 않는다. 알림이 같은 규칙을 따로 베끼면 회고 규칙이 바뀔 때 어긋난다.

1. **예약 = 회차당 발생 건 1행**: `TYPE = RETRO_OPENED`, `SOURCE_KEY = meeting:{meetingId}`, `RECIPIENT_MODE = RESOLVE_AT_DELIVERY`(수신자 스냅샷 없음). 정규 회차(`REGULAR`)만, 킥오프·클럽 회차는 만들지 않는다
2. **알림 예정 시각** `DELIVER_AT = opensAt + 60분`. 다만 그 값이 `deadline`과 같거나 늦으면 `opensAt` 으로 당긴다(다음 회차가 바로 붙은 분반). `END_AT` 이 없는 보통 회차는 `SCHEDULED_AT + 180분` 으로 기존 기획안과 같다. 60분 여유는 모임이 조금 늦게 끝나도 회고 화면이 이미 열려 있게 하려는 값이다(잠정값, [plan 잠정값](./plan.md#be-담당))
3. **예약을 만드는 때**: (a) 정규 회차 생성(`study_meeting.added` 구독자, 출시 뒤 발생 건), (b) [보정 작업](#보정-작업-webnotificationreconcilescheduler)의 누락 예약 탐지. 기능 활성화 전에 미리 등록된 회차는 (b)가 잡는다(아래 5)
4. **미발송 예약 재계산** (`STATUS = PENDING` 만, `DONE` 은 그대로라 재발송 없음, A22):
   - 회차 일시 변경(`study_meeting.rescheduled`)·회차 추가·삭제(`added`·`cancelled`)가 있으면 **그 분반의 `PENDING` 회고 예약 전부**를 다시 계산한다. 다음 회차가 바뀌면 앞 회차의 마감도 바뀌기 때문이다
   - 회차 삭제는 그 회차 예약을 `CANCELLED`
   - `END_AT` 기록은 따로 이벤트를 만들지 않고 **전달 직전 재계산**(아래 5)에 맡긴다. `END_AT` 은 기록 순간의 시각이라 예정 시각을 앞당기는 일이 없고, 늦어진 작성 시작은 전달 직전에 다시 계산해 미룬다
5. **전달 직전 재확인** (`DELIVER_AT` 도달 시, 전달 트랜잭션 안에서 최신 회차·명부·회고를 다시 읽는다):
   - 회차가 없거나 일반 스터디의 정규 회차가 아니면 `CANCELLED`. 킥오프 전용 반과 클럽 일별 회차는 보정에서 제외하고 이미 잡힌 예약도 발송하지 않는다
   - 최신 값으로 `opensAt`·`deadline` 을 다시 계산한다. `now < opensAt` 이면 보내지 않고 `DELIVER_AT` 을 새 예정 시각으로 미룬다(`PENDING` 유지). `now ≥ deadline` 이면 보내지 않고 `CANCELLED`(마감 뒤 소급 발송 없음)
   - 수신자 = 그 회차 분반의 명부 행 중 `RetroWritePolicy` 의 쓸 사람 ∩ **지금** `VIEWER_STATUSES`(`ACTIVE`·`COMPLETED`) ∩ 그 회차 회고 미작성(`STUDY_MEETING_RETRO` 에 본인 행 없음) ∩ 계정 유효. 역할·출석 결과로 빼지 않는다(명부 안 네비게이터·캡틴 포함, 완료한 사람 포함). 명부 밖 캡틴, 회차 시작 전 이탈자, **회차 시작 뒤 발송 전에 참여를 중단한 사람**(캡틴 포함)은 제외한다(A21 · A22). 예: 20시 회차에 참여하고 22시 30분에 참여 중단하면 23시 `N14` 는 0건
   - 대상 0명이어도 `DONE` 으로 끝낸다. 그 뒤 새로 쓸 수 있게 된 사람에게 다시 보내지 않는다(생애 1회)
6. **생애 1회**: `DEDUP_KEY = RETRO_OPENED:meeting:{meetingId}` 와 `UNIQUE(TYPE, SOURCE_KEY)` 로 회차·회원별 한 번. 폴러 재실행·예약 재계산·보정 작업은 같은 행이다
7. **출시 기준과 소급 금지**: 예약을 만드는 순간 이미 `DELIVER_AT ≤ now` 인 회차는 예약하지 않는다(POL-0013 §8). 단 4·5의 재계산으로 미뤄진 예약은 원래 예약이 있던 것이므로 그대로 보낸다
8. 선행 작업 없음: 회고 작성 규칙·`END_AT` 처리·회고 API 는 바꾸지 않는다. 바뀌는 것은 `RetroWritePolicy` 로의 메서드 이동뿐이다. 접근 판정은 기존 상수를 읽기만 한다

### 보정 작업 (`WebNotificationReconcileScheduler`)

10분 주기(fixedDelay) 한 스케줄러가 두 가지를 메운다. 출시 스위치가 꺼져 있으면 아무것도 하지 않는다. 둘 다 유일 제약·조건부 `UPDATE` 로 멱등이라 여러 인스턴스가 함께 돌아도 결과가 같다.

1. **`N14` 누락 예약 탐지** (리뷰 #589 r4808942500): `STUDY_MEETING` 중 일반 스터디의 정규 분반·정규 회차만 대상으로 `SCHEDULED_AT` 이 `now − 1일` 이후인 것을 키셋 100건씩 읽어, `RETRO_OPENED:meeting:{id}` 발생 건이 없으면 [N14](#n14-회고-예약) 2의 규칙으로 예정 시각을 계산한다. 예정 시각이 `now` 보다 뒤일 때만 `INSERT`(충돌 무시). 예: 12월 1일에 12월 12일·19일 회차를 등록하고 12월 10일에 기능을 켜면, 켠 뒤 첫 실행에서 두 회차 예약이 생긴다(A53). 앱 기동 직후(`ApplicationReadyEvent`)에도 한 번 돈다
2. **`N21` 미연결 보정**: [N21](#n21-행사-전체-취소와-취소메일-연결) 3

### N13 출결 기록 변경

PR #590 결정 2와 [12-04 결정](../../docs/share/2026-12-04-attendance-change-notifications.md)대로, 담당자의 **수동 저장으로 실제 값이 바뀐 본인**에게만 보낸다. 기존 칸 선택·일괄 변경·변경 셀 전송·저장 흐름과 출석 API·DB 는 그대로다.

- **발생 지점**: `AttendanceUpsertService.writeUpdates()` 하나. 사용자 사이트(`saveFromSite` · `upsert`)와 백오피스(`saveFromBackOffice`)가 모두 이 메서드를 지난다(참여 중단과 함께 저장해도 같다)
- **제외 경로**는 클럽 일별 인증(날짜별 회차 포함), 디스코드 자동 출석(`DiscordAttendanceService.mark` → `markPresent`), 회차 생성·명부 편입 때의 기본 `ABSENT` 생성이다. 시간이 지나도 따로 발행하지 않는다.
- **판정**: `writeUpdates` 가 같은 트랜잭션에서 요청 칸의 **저장 직전 서버 값**을 `SELECT … FOR UPDATE` 로 먼저 읽고(행이 없으면 「기록 없음」), 저장 뒤 값과 비교한다. 화면이 보낸 이전 값은 쓰지 않는다

  | 저장 직전 서버 값 | 요청 | N13 |
  |---|---|---|
  | 기록 없음 | `PRESENT`·`LATE`·`ABSENT`·`EXCUSED` | 1건 (`previousStatus = null`) |
  | 기본 `ABSENT` 포함 어떤 값 A | 다른 값 B | 1건 (`previousStatus = A`) |
  | A | 같은 값 A (기본 결석 재저장 포함) | 0건 |
  | 어떤 값 | `null`(기록 해제, 행 삭제) | 0건 |
  | 저장 실패·검증 실패·롤백 | | 0건 (이벤트가 커밋되지 않음) |

- **동시 저장**: 이미 행이 있는 칸은 `FOR UPDATE` 가 줄을 세워 뒤 저장이 앞 저장의 결과를 이전 값으로 본다. 두 담당자가 같은 빈 칸을 동시에 처음 채우면 InnoDB 가 한쪽을 교착으로 되돌려 그 저장이 실패하므로 알림도 1건이다
- **이벤트**: 실제로 바뀐 칸이 하나라도 있으면 `study_attendance.changed`(`changes[{meeting, accountId, previousStatus, status}]`)를 한 번 발행한다. 바뀐 칸이 없으면 발행하지 않는다
- **수신자·식별자**: 바뀐 칸의 기록 본인. 발생 건은 회차마다 하나, `SOURCE_KEY = {eventId}:meeting:{meetingId}`, 수신자별 `payload` 에 `status`·`previousStatus`. 한 저장에서 같은 사람의 여러 회차가 바뀌면 회차마다 1건, 같은 발생 건의 재처리는 유일 키로 0건
- **개인 킥오프 출결**에는 `meetingKind=KICKOFF`, `meetingNumber=0`을 저장하고 화면에는 「킥오프」로 표시한다. `subject.studyGroupId`·`subject.groupName`은 출결 변경 당시 기록 본인이 속한 일반 분반 값이다. 전용 킥오프반 이름은 노출하지 않는다.
- **전달 조건**은 기록 본인의 유효 계정, 해당 스터디의 `ACTIVE`·`COMPLETED` 참여 상태, 본인 출석 탭 접근이다. 과거 회차·완주 후 정정도 같다. 참여 중단과 정정을 함께 저장하면 출결은 정상 반영하고 중단자에게는 알리지 않는다. `SYSTEM_ROLE=ADMIN`이어도 `WITHDRAWN`이면 제외한다(A58).
- **선행 작업 없음**: `STUDY_ATTENDANCE.RECORDED_AT` 추가, 같은 값 재선택 전송, 출결 확정 단계는 하지 않는다(이전 초안의 선행 작업 삭제)

---

## 유형별 발생 지점 · 수신 대상 · 발생 건 식별자

**확인한 사실**은 현재 코드 위치, **추가**는 이 스펙이 구현에 요구하는 변경이다. 이벤트 이름 규칙은 [domain-events](../domain-events/spec.md). 모든 경로에서 백오피스·사이트 두 입구를 모두 연결한다.

| ID | 발생 지점 (확인한 사실) | 사용할 도메인 이벤트 | 수신자 (발생 시점 고정) | SOURCE_KEY |
|---|---|---|---|---|
| N01 | `StudyNoticeService.send()` → `StudyNoticeSent` 발행 | 기존 `study_notice.sent` | `STUDY_NOTICE_RECIPIENT` 전원 (채널 선택 무관) | `notice:{noticeId}` |
| N02 | `StudyApplicationService.submit()` — 신청과 명부 편입이 한 트랜잭션, `StudyApplicationSubmitted` 발행 | 기존 `study_application.submitted` | 신청자 | `application:{applicationId}` |
| N03 | 별도 최초 배정 경로 없음 | — | — | — (생성 안 함) |
| N04 | `AdminStudyParticipantService.bulkUpdate()` — 반 이동은 이벤트 없이 `STUDY_PARTICIPANT_GROUP_MOVE` 에만 기록 | **추가** `study_participant.group_changed` (반 ID 가 실제로 바뀐 행마다) | 이동한 본인 | 이벤트 `eventId` + `:participant:{participantId}` |
| N05 | 같은 `bulkUpdate()` → `StudyParticipantRoleChanged` | 기존 `study_participant.role_changed` 중 `MEMBER → LEADER` 만 | 지정 본인 | 이벤트 `eventId` |
| N06 | `StudyParticipantCompletionService.complete()` → 명부 행마다 `StudyParticipant.complete()` → `StudyParticipantCompleted` 발행 (#591) | 기존 `study_participant.completed` ([N06](#n06-완주)) | `COMPLETED` 로 바뀐 명부 행의 본인 | `participant:{participantId}` (클럽은 그 기수의 명부 행) |
| N08 | `StudyMeetingService.createMeetings()`, 공개 후 킥오프 최초 추가는 `StudyService.updateFromBackOffice()` → `updateKickoff()` | `study_meeting.added` (저장된 미래 회차 목록) | 정규는 해당 분반, 공통 킥오프는 같은 스터디의 전체 `ACTIVE` 명부 | `{eventId}:group:{groupId}`, 공통 킥오프는 `{eventId}:study:{studyId}` |
| N09 | `StudyMeetingService.updateMeeting()`, `StudyService.updateKickoff()`, `AdminStudyGroupService.update()`의 미래 회차 일괄 이동 | `study_meeting.rescheduled` (`SCHEDULED_AT`이 실제로 바뀐 미래 회차만) | N08과 같음 | N08과 같음 |
| N10 | `deleteAll()`·`adminDeleteAll()` → `deleteMeetings()` (회차·출석 물리 삭제, 킥오프는 삭제 불가) | **추가** `study_meeting.cancelled` (삭제 **전** 회차 번호·명부를 읽어 담는다. 미래 회차만) | 삭제 직전 그 분반 명부 중 유효 회원 | 이벤트 `eventId` + `:group:{groupId}` |
| N11·N12 | `updateMeeting()` 의 `updatePresenter(slot)`. 크루 본인 `signUpPresenter()`·`cancelPresenter()` 와 탈퇴·중단·반 이동의 `releasePresenters` 는 제외 | **추가** `study_meeting.presenters_changed` (운영자 수정에서만, 전후 발표자 집합의 차) | 추가된 사람(N11) · 빠진 사람(N12). 행위자 본인 제외. N12 는 지금 분반 자격이 있는 사람만 | 이벤트 `eventId` + `:meeting:{meetingId}:{direction}` (`ASSIGNED` 또는 `UNASSIGNED`) |
| N13 | `AttendanceUpsertService.writeUpdates()` (사이트 `saveFromSite`·`upsert`, 백오피스 `saveFromBackOffice`). 디스코드 `DiscordAttendanceService.mark()` 는 제외 | **추가** `study_attendance.changed` (저장 직전 서버 값 대비 실제로 바뀐 칸만) | 바뀐 칸의 기록 본인 | 이벤트 `eventId` + `:meeting:{meetingId}` |
| N14 | 회고 창은 `MeetingRetroService` 에서 요청 때 계산 (스케줄러 없음). 계산을 `RetroWritePolicy` 로 옮겨 함께 쓴다 | 회차 추가·일시 변경·삭제 이벤트 + 보정 작업으로 예약 관리 | 전달 시점 계산 (화면 접근 가능 · 작성 가능 · 미작성) | `meeting:{meetingId}` |
| N15 | `ClubEventSiteService.submit()` → `ClubEventRegistrationSubmittedEvent(status)` | 기존 `club_event.registration_submitted` 중 `PENDING` | 신청자 | `registration:{registrationId}` |
| N16 | 같은 이벤트의 `CONFIRMED`(자동 확정), `AdminClubEventRegistrationService.decide()` 확정, `AdminClubEventService.update()` 의 `REVIEW → AUTO` 일괄 확정 | 기존 `club_event.registration_submitted`(`CONFIRMED`) · `club_event.registrations_confirmed` | 확정 본인 (`channel` 은 신청의 참여 방식) | `registration:{registrationId}` |
| N17 | `decide()` 참가 불가(`ADMIN`), `ClubEventEndSettlementService.settle()`(`EVENT_ENDED`, 1분 주기 스케줄러) | 기존 `club_event.registrations_declined` | 해당 신청자 | `registration:{registrationId}` |
| N18 | `ClubEventSiteService.cancel()`(`SELF`), `decide()` 취소(`ADMIN`). 탈퇴·행사 전체 취소는 이 이벤트를 내지 않음 | 기존 `club_event.registrations_cancelled` | 해당 신청자 | `registration:{registrationId}` |
| N19 | `AdminClubEventMailService.send()` → `ClubEventMailSentEvent` | 기존 `club_event_mail.sent` 중 `ANNOUNCEMENT` | `EVENT_MAIL_RECIPIENT` 전원. 실패 메일 재발송(`/api/admin/notifications/resend`)은 이 이벤트를 내지 않아 새 알림 없음 | `event-mail:{eventMailId}` |
| N20 | `AdminClubEventService.update()` | **추가** `club_event.details_changed` | [N20 표](#n20-행사-정보-변경-판정) | 이벤트 `eventId` |
| N21 | `AdminClubEventService.changeStatus()` → `ClubEventCancelledEvent(cancelledRegistrationIds)`. 취소 메일은 여기서 보내지 않고 캡틴이 따로 `CANCELLATION` 메일을 보낸다 | 기존 `club_event.cancelled` + `club_event_mail.sent`(`CANCELLATION`) 연결 | 취소 직전 `PENDING`·`CONFIRMED` 신청자 | `event:{eventId}` |
| N22 | `AdminFeedbackService.patch()` 첫 회신 → `FeedbackReplied` | 기존 `feedback.replied` | 계정이 남은 제출자만. 탈퇴 시 발생 건도 생략 | `feedback:{feedbackId}` |
| N23 | 온보딩 최초 완료 → `UserRegisteredEvent` (계정당 1회) | 기존 `user.registered` | 본인 | `account:{accountId}` |
| N24 | `StudyApplicationService.submit()` → `StudyApplicationSubmitted`. 기존 `StudyApplicationEmailListener` 가 「현재 담당 캡틴」을 같은 이벤트로 찾는다 | 기존 `study_application.submitted` | 발생 당시 `STUDY.OWNER_CAPTAIN_ID` (null 이면 0건). 다른 캡틴·네비게이터 없음. 담당 캡틴 본인이 신청해도 N02 와 별개 | `application:{applicationId}` |

- **클럽 제외**. `STUDY_PROGRAM.STUDY_KIND = CLUB`이면 일별 회차를 등록·수정하거나 인증을 저장해도 `N08~N14`는 생성하지 않는다. 회고 예약 누락 보정과 전달 직전 재확인에도 적용한다(A57).
- **공개된 미래 일정**. `N08~N10`은 공개된 일반 스터디(`OPEN`·`ONGOING`, 종료 전)의 아직 시작하지 않은 미래 회차에만 적용한다. `SCHEDULED_AT > now`이고 `START_AT IS NULL`이어야 한다. 과거 기록 보정·이미 시작한 회차는 제외한다.
- **공통 킥오프**. `StudyService.create()`의 미공개(`DRAFT`) 등록과 미공개 중 수정은 발송하지 않는다. 공개하거나 회원이 합류할 때도 소급하지 않는다. 공개 후에는 기존 미래 킥오프 일시가 다른 미래 일시로 바뀌면 `N09`, 전용 반에 회차가 없는 상태에서 미래 킥오프를 처음 추가하면 `N08`을 보낸다. 전용 반이 없는 과거 스터디에 새 반을 만들지는 않는다. 같은 시각 재저장과 제목·설명만 변경한 저장은 제외한다(A12).
- 백오피스에서 킥오프 일시를 수정할 때는 스터디를 잠근 뒤 최초 회차 조회부터 해당 행을 잠근다. 같은 회차로 일시를 검증하고 변경 알림 여부를 판단한다. 디스코드 출석으로 실제 시작 시각이 먼저 저장됐다면 그 값을 보존하고 예정 시각을 바꿔도 `N09`를 생성하지 않는다.
- 전용 반 ID는 킥오프 저장과 내부 이벤트에 사용한다. 알림 `payload.meetings`에는 `KICKOFF` 한 건을 넣고 `subject.studyGroupId`·`subject.groupName`은 null로 둔다. 저장 당시 스터디 전체 `ACTIVE` 명부를 고정하고 전달 직전에도 같은 스터디에 참여 중인지 확인한다. 그사이 반을 옮기면 수신하고 중단하거나 새로 합류하면 제외한다(A56).
- **회차 생성 실패·미리보기**: 반복 일정 미리보기는 서버 저장이 없어 이벤트도 없다
- **정규 회차 `N08`과 재시도** (PR #590 결정 5): 회차 등록 API·화면은 바꾸지 않는다(`Idempotency-Key` 추가 없음). `study_meeting.added` 는 `createMeetings()` 가 회차를 실제로 저장한 트랜잭션에서만 발행되므로
  - 등록 실패·검증 실패(과거 시각·1~N개 범위)·같은 날 중복 409 는 회차도 이벤트도 없어 `N08` 0건
  - 응답을 못 받은 재시도: 첫 요청이 커밋됐으면 재시도는 같은 분반·같은 날짜 검증(분반 행 잠금으로 직렬화)에 걸려 409 → 0건. 첫 요청이 실패했으면 재시도가 실제로 등록되므로 그 성공 건에 1건
  - 같은 성공 건의 알림 재처리(폴러·복구)는 `SOURCE_KEY = {eventId}:group:{groupId}` 유일 키로 1건
  - 다른 날짜로 다시 등록하면 실제로 새 회차가 생기므로 새 `N08` 이다(A11)

### N06 완주

- **원칙**: 참여자 명부 행의 상태가 `COMPLETED` 로 **바뀌는 저장**이 발생 건이다. 스터디·클럽 모두 같고, 알림 쪽에서 종료일·출석률·클럽 월 결과로 따로 판정하지 않는다(PR #590 결정 4)
- **전환 기능 (#591, 구현됨)**: `StudyParticipantCompletionService.complete(studyId, now)` 가 종료일이 지난 스터디를 `ENDED` 로 저장하고, 같은 트랜잭션에서 명부의 `ACTIVE` 행을 `StudyParticipant.complete()` 로 한 행씩 `COMPLETED` 로 바꾸며 바뀐 행마다 이벤트를 낸다(벌크 UPDATE 아님). 부르는 곳은 `StudyParticipantCompletionScheduler`(1분 주기)와 운영 종료 직전의 `AdminStudyCloseService` 다. 클럽 기수도 같은 공통 전환을 탄다. 참여 중단(`WITHDRAWN`)한 행은 바뀌지 않는다
- **이벤트**: 기존 `StudyParticipantCompleted`(`study_participant.completed`). 필드는 `meta`(`EventMeta`: `eventId` · `occurredAt` · `actorId`, 시스템 전환이라 `actorId` 는 null) · `studyId` · `participantId` · `accountId`
- **연결 방식**: 이 스펙이 할 일은 구독자를 붙이는 것뿐이다. 웹 알림 `BEFORE_COMMIT` 구독자가 발생 건을 저장한다(다른 유형과 같은 아웃박스). 전환이 롤백되면 알림도 없고, 발생 건 저장이 실패하면 그 스터디의 전환도 함께 롤백돼 다음 실행에서 다시 시도한다. 전환 서비스와 이벤트는 바꾸지 않는다
- **중복 방지**: `SOURCE_KEY = participant:{participantId}` 라 명부 행 하나에 생애 한 번이다. 배치 재실행·`COMPLETED → ACTIVE → COMPLETED` 정정·후속 출석 정정은 새 알림을 만들지 않는다(POL-0013 §5 「재실행·후속 출석 정정으로 재발송 없음」, A08)
- **클럽**은 기수별 명부 행마다 한 건이다. `Study.clubCohortMonth()`가 반환한 기수 연월(`STUDY.COHORT_MONTH`, 이전 데이터에 값이 없으면 기존 시작일 기준)을 `payload.cohortMonth`에 `YYYY-MM` 형식으로 고정한다. 12월 기수의 완료 처리가 1월에 이뤄져도 해당 12월을 표시한다. 화면 언어를 바꿀 때 이 값으로 문구만 다시 그린다. 기수 연월이 없는 과거 알림은 현재 날짜를 추정하지 않고 「클럽을 완주했어요. 내 스터디룸에서 참여 기록을 확인해 주세요.」로 표시한다. 목적지는 스터디와 같은 `/my/joined?status=ended`다(A09·A44).
- **과거 완료는 소급하지 않는다**: 배포 때 `V75__complete_participants_of_ended_studies.sql` 이 이미 끝난 스터디의 명부를 한 번에 `COMPLETED` 로 바꾼 건은 이벤트를 내지 않았다. 그 사람들에게 `N06` 을 만들지 않고, 명부를 훑어 알림을 채우는 배치도 두지 않는다. 구독자는 [출시 기준](#출시-기준)도 따른다
- **연동 검증**: 테스트용 이벤트 발행만으로 끝내지 않고, `StudyParticipantCompletionService` 실제 경로(종료일이 지난 스터디·클럽 기수)로 1건 생성, 재실행 0건, 중단자 0건을 확인한다(A08 · A09)

---

## 보관 · 탈퇴 · 출시

### 노출 90일 · 보관 1년

- `EXPIRES_AT` = `DELIVER_AT` 의 UTC 날짜·시각에 **1년을 더한 값**(`deliverAt.atZone(UTC).plusYears(1).toInstant()`). 2월 29일 생성 건은 다음 해 2월 28일 같은 시각이 된다(java.time 의 말일 보정, A46). 읽음·원문 연결·재처리로 바꾸지 않는다
- 만료 건은 일일 삭제 전이라도 조회·원문·읽음·모두 읽음·재처리에서 제외한다(모든 쿼리에 `EXPIRES_AT > now`)
- **일일 정리**: 기존 `CleanupScheduler`(`dataCleanupScheduler`, `cleanup.fixed-delay-ms`) 에 작업 `webNotification` 을 추가한다. `AuditRetentionService` 와 같은 방식으로 `(EXPIRES_AT, ID)` 키셋 100건씩 후보를 읽어 삭제하고, 실패는 ID·예외 클래스만 로그. 함께 지운다:
  - `WEB_NOTIFICATION`: `EXPIRES_AT <= now`
  - `WEB_NOTIFICATION_DISPATCH`(+ 수신자, FK cascade): `STATUS IN (DONE, CANCELLED)` 이고 `UPDATED_AT <= now − 30일`, `FAILED` 는 `UPDATED_AT <= now − 1년`
  - `WEB_NOTIFICATION_READ_ALL`: `CREATED_AT <= now − 1일`
- **공용 원본 비연쇄**: `STUDY_NOTICE`·`EVENT_MAIL`·`NOTIFICATION`·`FEEDBACK` 은 ID 참조만 하고 FK·cascade 가 없다. 웹 알림 정리는 원본을 지우지 않는다. 반대로 원본이 지워지면(스터디 삭제의 공지 삭제) 알림은 남고 원문 조회만 `NOTIFICATION_CONTENT_UNAVAILABLE`

### 회원 탈퇴 (`DELETE /api/me`)

`AccountDeletionService.deleteAccount()` 의 한 트랜잭션에 단계를 추가한다(계정 쓰기 잠금 뒤, 계정 삭제 전):

1. `DELETE FROM WEB_NOTIFICATION WHERE ACCOUNT_ID = :me` (개인 알림·스냅샷 즉시 삭제, 1년 보관보다 우선)
2. `DELETE FROM WEB_NOTIFICATION_DISPATCH_RECIPIENT WHERE ACCOUNT_ID = :me` (전달 대기 중인 개인 몫 취소)
3. `DELETE FROM WEB_NOTIFICATION_READ_ALL WHERE ACCOUNT_ID = :me`
4. `N14` 예약은 회차 단위이고 수신자를 전달 시점에 계산하며 계정이 없으면 빠지므로, 탈퇴한 회원의 회고 알림은 생기지 않는다(「개인 예약 취소」와 같은 효과)

전달기는 수신자 `ACCOUNT` 를 `FOR SHARE` 로 읽고 만든다. 탈퇴가 먼저 계정 잠금을 쥐면 전달기는 기다렸다가 계정이 없어 건너뛴다. 전달기가 먼저 만들면 탈퇴의 1단계가 그 행까지 지운다(A47).

**발신자 탈퇴**: 공지 원문의 작성자명은 조회 때 `SENDER_ACCOUNT_ID` 로 현재 계정을 찾아, 없으면 `탈퇴한 회원`이다. 웹 알림 쪽에 지울 것이 없다(payload 에 닉네임을 넣지 않기 때문). 제목·본문은 유지한다.

[user-leave](../user-leave/spec.md) 처리 순서와 삭제·보존 요약표에 한 줄씩 추가한다(구현 PR).

### 출시 기준

- 생성 스위치는 `web-notification.enabled`(환경 변수 `WEB_NOTIFICATION_ENABLED`, 기본 `false`)다. 꺼져 있으면 새 발생 건을 기록하지 않고 전달 폴러·예약 보정을 실행하지 않는다. 이미 저장된 개인 알림은 일반 조회·읽음 조건을 적용한다. 일일 정리 설정(`web-notification.retention.enabled`, 기본 `true`)은 별도다.
- 스위치를 켠 뒤에 일어난 일부터 발생 건이 만들어진다. 꺼져 있는 동안의 이력을 소급 생성하는 배치는 없다(A48)
- `N14` 는 예외적으로 **출시 전에 등록된 회차도** 알림 예정 시각이 출시 뒤이고 아직 지나지 않았으면 [보정 작업](#보정-작업-webnotificationreconcilescheduler)이 예약을 만든다(POL-0013 §3-2 「기능 활성화 전에 등록된 회차도 예약 누락 없이 연결」, A53). 예정 시각이 이미 지난 회차는 만들지 않는다(소급 없음)
- playground 39개 예시는 mock 전용이고 실제 회원에게 배포하지 않는다

---

## 데이터 모델

마이그레이션은 `backend/domain/src/main/resources/db/migration/V82__create_web_notification.sql`이다. `V78`은 킥오프 전용 반, `V79~V81`은 클럽 회차·기수·디스코드 연동에서 사용한다.

애그리거트: `WebNotification`(루트, 단독) · `WebNotificationDispatch`(루트) + `WebNotificationDispatchRecipient`(같은 애그리거트, FK 허용) · `WebNotificationReadAll`(루트). 다른 애그리거트(`ACCOUNT`·`STUDY`·`STUDY_NOTICE`·`EVENT_MAIL` 등)는 **ID 참조 + 인덱스**, FK 없음.

```sql
-- 회원 웹 알림 (specs/web-notification/spec.md · POL-0013)
CREATE TABLE WEB_NOTIFICATION (
    ID                BIGINT       NOT NULL AUTO_INCREMENT,
    ACCOUNT_ID        BIGINT       NOT NULL,             -- 수신 계정 (ID 참조)
    TYPE              VARCHAR(40)  NOT NULL,             -- WebNotificationType
    CATEGORY          VARCHAR(20)  NOT NULL,             -- 유형에서 파생, 필터용 사본
    DEDUP_KEY         VARCHAR(160) NOT NULL,             -- {TYPE}:{SOURCE_KEY}
    DISPATCH_ID       BIGINT       NULL,                 -- 만든 발생 건 (ID 참조, 정리 후 고아 허용)
    PAYLOAD           JSON         NOT NULL,             -- { subject, ...유형별 사실 }
    CONTENT_ID        BIGINT       NULL,                 -- N01 STUDY_NOTICE.ID · N19/N21 EVENT_MAIL.ID
    CONTENT_LINKED_AT DATETIME(6)  NULL,                 -- N21 원문 연결 시각
    DELIVER_AT        DATETIME(6)  NOT NULL,             -- 생성 기준 시각 (정렬·90일·1년 기준)
    EXPIRES_AT        DATETIME(6)  NOT NULL,             -- DELIVER_AT + 1년 (UTC 달력)
    READ_AT           DATETIME(6)  NULL,
    CREATED_AT        DATETIME(6)  NOT NULL,
    UPDATED_AT        DATETIME(6)  NOT NULL,
    PRIMARY KEY (ID),
    UNIQUE KEY uk_web_notification_account_dedup (ACCOUNT_ID, DEDUP_KEY),
    KEY idx_web_notification_account_id (ACCOUNT_ID, ID),
    KEY idx_web_notification_account_deliver (ACCOUNT_ID, DELIVER_AT, ID),
    KEY idx_web_notification_account_category_deliver (ACCOUNT_ID, CATEGORY, DELIVER_AT, ID),
    KEY idx_web_notification_account_read (ACCOUNT_ID, READ_AT, DELIVER_AT),
    KEY idx_web_notification_expires (EXPIRES_AT, ID),
    KEY idx_web_notification_type_deliver (TYPE, DELIVER_AT)  -- N21 미연결 보정 (최근 90일 TYPE 범위)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 발생 건 아웃박스 · N14 예약
CREATE TABLE WEB_NOTIFICATION_DISPATCH (
    ID              BIGINT       NOT NULL AUTO_INCREMENT,
    TYPE            VARCHAR(40)  NOT NULL,
    SOURCE_KEY      VARCHAR(115) NOT NULL,               -- 발생 건 식별자
    RECIPIENT_MODE  VARCHAR(30)  NOT NULL,               -- FIXED | RESOLVE_AT_DELIVERY (N14)
    PAYLOAD         JSON         NOT NULL,               -- 수신자 공통 사실 (subject 포함)
    STATUS          VARCHAR(20)  NOT NULL,               -- PENDING | DONE | CANCELLED | FAILED
    DELIVER_AT      DATETIME(6)  NOT NULL,               -- 원래 발생 시각 또는 예약 시각
    NEXT_ATTEMPT_AT DATETIME(6)  NOT NULL,
    LOCKED_AT       DATETIME(6)  NULL,                   -- 선점 (5분 만료)
    ATTEMPT_COUNT   INT          NOT NULL DEFAULT 0,
    LAST_ERROR      VARCHAR(200) NULL,                   -- 예외 클래스 이름만
    PROCESSED_AT    DATETIME(6)  NULL,
    CREATED_AT      DATETIME(6)  NOT NULL,
    UPDATED_AT      DATETIME(6)  NOT NULL,
    PRIMARY KEY (ID),
    UNIQUE KEY uk_web_notification_dispatch_source (TYPE, SOURCE_KEY),
    KEY idx_web_notification_dispatch_pending (STATUS, NEXT_ATTEMPT_AT, ID),
    KEY idx_web_notification_dispatch_cleanup (STATUS, UPDATED_AT, ID)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE WEB_NOTIFICATION_DISPATCH_RECIPIENT (
    ID          BIGINT      NOT NULL AUTO_INCREMENT,
    DISPATCH_ID BIGINT      NOT NULL,
    ACCOUNT_ID  BIGINT      NOT NULL,
    PAYLOAD     JSON        NULL,                        -- 수신자별 사실 (N13 상태, N20 항목, N16 채널 등)
    CREATED_AT  DATETIME(6) NOT NULL,
    UPDATED_AT  DATETIME(6) NOT NULL,
    PRIMARY KEY (ID),
    UNIQUE KEY uk_web_notification_dispatch_recipient (DISPATCH_ID, ACCOUNT_ID),
    KEY idx_web_notification_dispatch_recipient_account (ACCOUNT_ID),
    CONSTRAINT fk_web_notification_dispatch_recipient_dispatch
        FOREIGN KEY (DISPATCH_ID) REFERENCES WEB_NOTIFICATION_DISPATCH (ID) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 모두 읽음 고정 범위 (읽음 처리 전에 따로 커밋, 재시도 멱등)
CREATE TABLE WEB_NOTIFICATION_READ_ALL (
    ID                  BIGINT      NOT NULL AUTO_INCREMENT,
    ACCOUNT_ID          BIGINT      NOT NULL,
    IDEMPOTENCY_KEY     VARCHAR(36) NOT NULL,            -- UUID 소문자
    AS_OF               DATETIME(6) NOT NULL,            -- 최초 접수 시각·DELIVER_AT 상한 기준
    SNAPSHOT_MAX_ID     BIGINT      NOT NULL,            -- 생성 경계: 첫 시도 때 그 계정의 MAX(WEB_NOTIFICATION.ID), 없으면 0
    INCLUDES_MANAGEMENT TINYINT(1)  NOT NULL,
    CREATED_AT          DATETIME(6) NOT NULL,
    UPDATED_AT          DATETIME(6) NOT NULL,
    PRIMARY KEY (ID),
    UNIQUE KEY uk_web_notification_read_all_account_key (ACCOUNT_ID, IDEMPOTENCY_KEY),
    KEY idx_web_notification_read_all_created (CREATED_AT, ID)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE INDEX idx_study_meeting_scheduled ON STUDY_MEETING (SCHEDULED_AT);
```

| 인덱스 | 쓰는 쿼리 |
|---|---|
| `uk_web_notification_account_dedup` | 전달 멱등(누락분만 보충), N21 원문 연결 대상 찾기 |
| `idx_web_notification_account_id` | 스냅샷 경계 `MAX(ID)` (목록 첫 페이지·모두 읽음 첫 시도) |
| `idx_web_notification_account_deliver` | 전체 종류 목록 커서·`totalCount` (`ID <= snapshotMaxId` 포함) |
| `idx_web_notification_account_category_deliver` | 종류 필터 목록·역할 범위 |
| `idx_web_notification_account_read` | `unreadCount`·안 읽음 필터·모두 읽음 UPDATE |
| `idx_web_notification_expires` | 일일 정리 |
| `idx_web_notification_type_deliver` | N21 미연결 보정(`TYPE` + `DELIVER_AT` 하한) |
| `uk_web_notification_dispatch_source` | 같은 발생 건 1행 |
| `idx_web_notification_dispatch_pending` | 폴러·예약 도달 |

보정 작업의 `N14` 누락 탐지는 `idx_study_meeting_scheduled`로 `STUDY_MEETING`의 `SCHEDULED_AT` 범위를 읽는다. `N21` 미연결 보정은 `uk_web_notification_account_dedup` 이 아니라 `TYPE`·`CONTENT_ID` 조건이라, 최근 90일 `N21` 만 읽도록 `DELIVER_AT` 하한을 함께 건다(행사 취소 알림은 수가 적다).

- `PAYLOAD` 는 JSON 이고 엔티티에서는 유형별 record 로 직렬화한다(`WebNotificationPayload` sealed interface). 이메일·링크·닉네임 키를 둘 자리가 없게 record 로 막는다
- 엔티티는 `BaseEntity` 상속, setter 없음. 상태 변경은 `markRead(now)`·`linkContent(mailId, now)`(`CONTENT_ID` 가 null 일 때만)·`action()`(판정) 메서드
- 출석·회고·회차 테이블은 바꾸지 않는다(이전 초안의 `STUDY_ATTENDANCE.RECORDED_AT` 추가는 삭제)
- **stage** 는 Flyway off(Hibernate `update`)라 엔티티 정의가 곧 스키마다. 인덱스 이름을 엔티티 `@Table(indexes=…)` 에도 맞춘다
- `.prober/map/concepts.json`·`flows/` 와 `docs/erd/` 4개 문서는 구현 PR 에서 추가한다

---

## 보안 · 개인정보

- **소유권**: 모든 쿼리의 첫 조건이 `ACCOUNT_ID = principal`. 남의 알림은 404(`NOTIFICATION_NOT_FOUND`)로 존재를 숨긴다
- **원문 수신자 검증**: 알림 소유만으로 원문을 주지 않는다. `STUDY_NOTICE_RECIPIENT`·`EVENT_MAIL_RECIPIENT` 에 본인 행이 있어야 한다(A45). 활동이 끝났어도 수신 기록이 있고 90일 안이면 연다
- **권한 비부여**: 알림 클릭으로 이동한 화면은 그 화면 API 의 현재 권한 판정을 따른다. 이전 캡틴의 `N24` 는 목록에서 빠지고(역할 범위), 백오피스 신청자 탭은 `@RequireAdmin` 이 막는다
- **본문 렌더링**: TEXT 는 프론트가 텍스트 노드로 넣어 이스케이프한다(`dangerouslySetInnerHTML` 금지). 링크는 `https?://` 만. HTML 메일은 `sandbox`(스크립트·same-origin 미허용) iframe `srcDoc` 으로만 그린다
- **PII**: 목록·원문 응답과 payload 에 이메일·전화·온라인 참여 링크·닉네임(공지 작성자 표시명 제외)을 넣지 않는다. 행사 메일 원문은 본인이 실제로 받은 본인 메일 본문만 준다(공통 본문의 다른 채널 정보 비노출)
- **로그**: `notificationId`·`dispatchId`·`type`·건수만. payload·제목·본문·계정 이메일을 남기지 않는다. 예외는 클래스 이름만
- **ops 알림**: 웹 알림 생성 `FAILED` 만 ERROR 로 보낸다(필드: `dispatchId`·`type`·`attempts`, 개인정보 없음). 정상 생성은 보내지 않는다
- Clarity 를 쓰는 화면이면 알림 목록·원문 팝업 영역에 `data-clarity-mask="true"` (제목·본문에 개인 이름이 있을 수 있다)

---

## 퍼널·계측

해당 없음 — [PRD §3 「퍼널·계측」](../../01-planning/stories/crew-read-notifications/PRD.md): 이번 범위에는 별도 사용자 행동 분석 이벤트나 A/B 실험을 추가하지 않는다. [analytics/spec.md](../analytics/spec.md) 트래킹 플랜은 바꾸지 않는다. 이 스펙이 더하는 도메인 이벤트(`study_meeting.*` 등)는 웹 알림 구독자 전용이고 `AnalyticsEventListener` 를 붙이지 않는다.

---

## 테스트 기준 (A01~A63 대응)

종류: **I** 통합(`@SpringBootTest` + MockMvc, 성공 + 실패 코어), **U** 단위(엔티티·판정·렌더링), **F** 화면(vitest + Testing Library), **P** prober 케이스(구현 PR 에 올린다).

| A | 기대 | 테스트 |
|---|---|---|
| A01 | 선택 3명 각 1건, 미선택 0 | I: 공지 보내기 → 수신자별 `STUDY_NOTICE` 1건 |
| A02 | 디스코드만·디스코드 실패여도 유지, 원문 열람 | I: `channels=[DISCORD]` → 알림·원문 200, `NOTIFICATION` 메일 행 0 |
| A03 | 템플릿 2개여도 1건 | I: 템플릿 2개 + 공지/가입 → 회원별 1건 |
| A04 | `N02` 1, `N03` 0, 다른 반원 0 | I: 신청 제출 |
| A05 | 이동 `N04` 1, 재저장 0 | I: `PATCH …/participants` 2회 |
| A06 | 지정 `N05` 1, 재저장·해제 0 | I |
| A07 | 동시 저장 `N04`+`N05` 각 1 | I |
| A08 | `COMPLETED` 전환 1, 같은 발생 건 재처리·재전환 0, 종료일 경과·출석률 변화 0 | I: `StudyParticipantCompletionService.complete()` 실제 경로 → 바뀐 행마다 1건, 재실행·같은 `participantId` 재발행 0, 중단자 0, 이벤트 없이 `COMPLETED` 인 행(`V75`) 0 (2차) |
| A09 | 12월 클럽 기수가 다음 해 1월에 완주 처리돼도 12월로 표시하고 본인에게만 1건 | I(`cohortMonth`) + F(문구와 `/my/joined?status=ended`) |
| A10 | 8개 저장 복수 1건, 미리보기·실패 0 | I: `POST meetings` 반복 + 400 케이스 |
| A11 | 3개 1건, 별도 2회 각 1, 날짜 중복 409·실패 0, 첫 실패 후 성공 1, 같은 발생 건 재처리 0 | I: 같은 날짜 재요청 409 → `N08` 0, 첫 요청 롤백 후 재요청 성공 → 1, 발생 건 `PENDING` 되돌려 재전달 → 추가 0. 회차 API 요청 모양 변경 없음 |
| A12 | 미공개 킥오프 등록·수정·공개·합류 시 0건. 공개 후 일시 변경은 두 반 20명에게 각각 1건. 출결 정정은 기록 본인만 1건 | I + F(공통 일정에 분반명 없음, 출결은 소속 일반 분반·킥오프 표시, 회고 안내 0건) |
| A13 | `SCHEDULED_AT` 변경만 `N09` | I: 제목·`END_AT`·동일 시각 0 |
| A14 | 반 시간 이동 5개 1건, UTC 변경 0이면 0 | I: `PATCH groups/{id}` `moveUpcomingMeetings` |
| A15 | 단건·복수 `N10`, 재처리 0 | I |
| A16 | A·B→B·C: A `N12`, C `N11` | I |
| A17 | 본인 신청·취소, 행위자 본인 0 | I |
| A18 | 기본 `ABSENT` 생성·유지·같은 결석 재저장·기록 해제·디스코드 출석과 재처리 모두 0 | I: 회차 생성 · `markPresent` · 같은 값 `POST attendances` · `status=null` → 0 (2차) |
| A19 | 사이트·백오피스 수동 저장의 실제 변경만 본인별 1, 일괄 변경은 바뀐 사람만, 같은 값·해제·실패·롤백 0, 재처리 0 | I(두 입구) + U(저장 직전 값 판정 표) (2차) |
| A20 | 기본 결석→출석, 출석→지각 각각 단문 1건, 기존 알림 문구·사실 유지 | I + F(단문 1종 ko/en, 킥오프 표기) (2차) |
| A21 | 작성 가능한 미작성 크루·네비만, 명부 밖 캡틴·작성 완료·작성 불가 0 | I: 시계 고정 + 예약 도달, `RetroWritePolicy` 의 쓸 사람 중 `ACTIVE`·`COMPLETED` 만, 완료한 사람 포함 (2차) |
| A22 | 일시·다음 회차 변경 재계산, 늦어진 작성 시작은 미룸, 마감·취소·삭제·작성 완료·권한 상실 0, 재실행 0 | I: `rescheduled`·`cancelled` 뒤 `DELIVER_AT`·`STATUS`, 전달 직전 `END_AT` 기록 케이스, 20시 회차 참여 → 22:30 참여 중단 → 23시 `N14` 0건(같은 분반의 남은 미작성자는 1건) (2차) |
| A23 | `N15` 1, 확정 시 방식별 `N16` 1 | I |
| A24 | `AUTO` 는 `N16` 만 | I |
| A25 | `ADMIN`·`EVENT_ENDED` 모두 `N17` | I: `decide` + `settle()` |
| A26 | `SELF`·`ADMIN` 모두 `N18` | I |
| A27 | 접수 시 2명 `N19`, 재발송 기존 유지 | I: `POST mails` + `resend` |
| A28 | 수신자별 항목 합집합 | I + U(`changedFields` 수신자 분배) |
| A29 | 최초 등록·실제 수정만 | U |
| A30 | 새 확정 `N16` 만, 기존 확정 `N20` | I |
| A31 | 취소 즉시 `N21`, 최초 메일 연결·고정, 타인 미연결 | I: 취소 → 메일 2회 → `CONTENT_ID` 최초 값 |
| A32 | 접수 실패 미연결, 전송 실패여도 원문, 조회 실패 읽음 유지 | I(404 `NOTIFICATION_CONTENT_UNAVAILABLE`) + F |
| A33 | 첫 공개 회신만 `N22` | I |
| A34 | 최초 가입만 `N23` | I |
| A35 | 담당 캡틴만, 미지정·권한 상실 0 | I: 전달 직전 담당 변경 |
| A36 | 실패 0, 동일 발생 건 1, 복구는 누락분만, `A→B→A` 각각 | I: 전달 중간 예외 → 재처리 → 누락분만, 외부 채널 호출 0 (메일 행 수 불변) |
| A37 | 캡틴만 운영 필터, 비캡틴 제외, 해제 시 복귀 | I(`availableCategories`·403) + F |
| A38 | 처음 보는 필터는 최대 20건. 같은 권한에서 이전 필터로 돌아오면 펼친 40건을 재사용할 수 있음 | I(60건 커서 3페이지, 첫 조회 뒤 생성분 미포함) + F(필터 변경 시 맨 위, 상세 복귀 시 이전 위치) |
| A39 | 배지 `99+`, 패널·탭 실제 숫자 | F |
| A40 | 열람만 읽음 없음, 표시 뒤 읽음, 최초 `readAt`, N24 | I(PUT 2회 같은 값) + F(core·back-office) |
| A41 | 안 읽음 필터 팝업 닫기 제거, 실패 시 유지 | F |
| A42 | 고정 범위·이후 도착 제외·재시도 최초 범위·0건 비활성 | I: 2단계 강제 실패 → 1단계 행 남음 확인 → 그 사이 `DELIVER_AT` 이 `asOf` 이전인 행을 새로 `INSERT`(복구 생성 흉내) → 같은 키 재시도 → 새 행 미변경·기존 대상만 읽음. 역할 변경 409. F(저장 실패 뒤 오프라인 재시도 시 기존 키 보존, 연결 복구 후 직접 재시도, 24시간 경과 시 전송 차단) |
| A43 | 탭 재활성화 동기화, 실패 시 기존 유지 | F |
| A44 | 이름 변경·다음 기수 시작 뒤에도 기존 알림의 사실 유지 | I(이름·기수 연월 고정) + F(`2026-08`을 「2026년 8월 기수」 / 「August 2026 cohort」로 표시) |
| A45 | 타인 차단, 과거 수신자 열람, 비수신자 차단, 권한 비부여 | I |
| A46 | 90일 경계, 1년(2/29) 만료 정리, 원본 비연쇄 | U(`expiresAt` 2/29) + I(정확히 90일 제외, 정리 후 원본 존재) |
| A47 | 탈퇴 즉시 삭제·예약 무효, 발신자 탈퇴 표시 | I: 탈퇴 → 행 0, 공지 원문 `senderName=탈퇴한 회원` |
| A48 | 켠 뒤만 | U: 스위치가 꺼져 있으면 발생 건 0, I: 켠 뒤 이벤트는 생성 |
| A49 | 온보딩 미완료 캡틴에게도 `N24` 생성, 완료 전 403, 완료 뒤 90일 안 확인 | I |
| A50 | 스테이지 동일 계정 `N24` 클릭 → 신청자 목록 → 읽음 | 수동 확인(BE 구현자, [plan](./plan.md#be-담당)) + I(`bo_` 토큰 `PUT …/read`) |
| A51 | 이어보기 중 과거 `DELIVER_AT` 행이 늦게 생겨도 다음 페이지·`totalCount` 에 안 들어옴, 새 조회에는 보임 | I: 첫 페이지 → `DELIVER_AT` 과거 행 `INSERT` → 커서로 2페이지 → 미포함, 첫 페이지 재조회 → 포함 |
| A52 | 취소 알림 생성과 본인 취소메일 접수의 순서 바꿈·동시 실행에도 최초 메일 연결, ID·시각·읽음 유지 | I: 두 순서 + 두 스레드 동시(래치) + 보정 작업 단독, `CONTENT_ID` = 가장 이른 메일 |
| A53 | 활성화 전 등록·예정 시각 미도래 회차 예약 생성, 지난 회차 0 | I: 스위치를 켜기 전에 회차 생성 → 켠 뒤 보정 작업 → 발생 건 1, 예정 시각 지난 회차 0 |
| A54 | 발송 뒤 템플릿 수정·삭제해도 90일 안 원문은 발송 당시 본인 내용 | I: 템플릿 수정 후 `GET …/content` 본문 불변 |
| A55 | 본인 메일 행 없음 → 대체 없이 404 `NOTIFICATION_CONTENT_UNAVAILABLE`, 읽음 유지 | I + F |
| A56 | 공개된 스터디의 공통 킥오프 최초 추가·일시 변경은 전체 참여자 각 1건 | I(전달 전 반 이동 허용·중단자와 저장 후 합류자 제외, 재처리 중복 0건, 정규 일정은 해당 분반만) |
| A57 | 클럽 일별 회차·인증은 `N08~N14` 0건, 공지·신규 신청·완주는 각각 수신 | I(회고 예약 보정 포함, 이어서 참여 시 신청 알림 0건) + F(스터디 필터) |
| A58 | 출결 정정과 참여 중단 동시 저장은 출결만 반영 | I(중단자·중단한 캡틴·본인 출석 탭 접근 불가자 0건, 접근 가능한 참여자와 완주자 각 1건) |
| A59 | 첫 전송 전 오프라인이면 안내만 표시, 재연결 자동 실행 없음 | F(재연결 뒤 직접 누른 시점에 최초 전송, 사이에 온 알림 포함) |
| A60 | 미읽음 0건에서 새 알림 도착 뒤 필터를 바꾸면 행·배지·미읽음 수 1, 모두 읽음 활성화 | F(저장된 목록 재사용·새 응답 반영) |
| A61 | 다른 탭에서 계정 전환 시 이전 목록·원문·요청 초기화. 실제 읽음 처리 직전 캡틴 권한 해제 시 변경 취소 | I(2단계 409, 읽음 상태 유지) + F(늦은 응답 무시, 새 범위 전체 종류 첫 20건 이내·맨 위) |
| A62 | 같은 화면이라도 최신 일정 확인 후 읽음. 행사 신청 결과는 본인 내역이 표시돼야 읽음 | F(이전 일정 캐시·신청 내역 조회 실패 시 미읽음, 참여 링크만 준비 중이면 읽음) |
| A63 | 탈퇴 회원의 문의에 첫 공개 회신 저장 | I(회신 성공, 웹 알림·발생 건·수신자 행·제목 사본 0건) |

- 단위: `WebNotification.action()` 유형별 표 전체, `NotificationVisibility`, `expiresAt` 계산, `N20` 분배, `N13` 저장 직전 값 판정 표, `N14` 예정 시각(`END_AT` 유무·마감 근접), `RetroWritePolicy`(옮긴 뒤 기존 회고 테스트 그대로 통과), 커서 인코딩(스냅샷 경계 포함), `MeetingRef` 번호 고정
- 화면: copy 표(유형 23개 × ko/en, 킥오프·복수 분기, 출결 단문 1종), 헤더 배지, 커서 이어보기·중복 요청 방지·실패 시 같은 커서 재시도, 원문 팝업 sandbox 속성, 조회 불가 카드, back-office `?notification=` 처리(성공·403·404·미로그인)

---

## 결정 사항

| # | 결정 | 근거 |
|---|---|---|
| 1 | 경로는 `/api/me/notifications` 아래 다섯 개, `/api/admin` 경로 없음. 백오피스 `N24` 읽음도 같은 `PUT …/read` | 본인 수신함은 관객이 「본인」 하나. JWT 가 계정 ID 만 담아 `bo_` 토큰도 같은 계정으로 처리된다(코드 확인). 운영 전용 경로를 만들면 같은 판정을 두 번 구현한다 |
| 2 | 목록은 커서형 envelope `items/totalCount/hasNext/nextCursor` (컨벤션의 `total/offset/limit` 예외) | PRD·POL 이 커서 20건 + 「N개의 알림」을 요구한다. offset 은 새 알림 유입 때 중복·누락이 난다. `totalCount` 이름은 PRD 용어 |
| 3 | 스냅샷 경계(`snapshotAt` + `snapshotMaxId`)는 서버가 첫 페이지에서 정해 커서에 담고 1시간까지 유효, 그 밖은 400 `NOTIFICATION_SNAPSHOT_EXPIRED` 로 처음부터 | 같은 세션의 90일 경계·신규 유입 고정(POL §6)과 「90일이 되면 제외」 사이의 차이를 1시간 안으로 묶는다. 커서 하나만 넘기면 되어 프론트가 짝을 맞출 일이 없다 |
| 4 | 개별 읽음은 `PUT …/{id}/read`(본문 없음, 멱등) | 상태를 「읽음」으로 맞추는 멱등 연산. 하위 리소스 PUT 선례(`…/likes/{section}`, `…/presenters/{slot}/me`). 되돌리기 API 는 없다 |
| 5 | 모두 읽음은 `POST …/read-all` + `Idempotency-Key`, 첫 시도의 `asOf`·`snapshotMaxId`·역할 범위를 `WEB_NOTIFICATION_READ_ALL` 에 **읽음 처리와 다른 트랜잭션으로 먼저 커밋**. 실제 변경 직전 또는 재시도 시 권한 범위가 다르면 409 | 읽음 처리가 실패해도 첫 범위가 남아 재시도가 최초 범위만 처리한다(A42, 리뷰 r4808864344). 키 규칙은 행사 신청 선례. 역할 변경 시 진행 중 처리 취소(PRD §3-2) |
| 6 | 판정 필드 `action`·`availableCategories`·`canMarkAllRead` 를 서버가 준다. 문장은 프론트가 `type`+사실로 렌더 | AGENT.md 「판정은 서버가 내려준다」. 다국어 문구는 화면 언어 기준(POL §4) |
| 7 | 생성은 발생 건 아웃박스: 같은 트랜잭션에 `WEB_NOTIFICATION_DISPATCH`(+수신자) → 커밋 뒤 `@Async` 전달 + 1분 폴러 복구, 5회 실패 시 `FAILED` + ERROR 운영 알람 | 업무와 같은 트랜잭션이라 유실 없음(POL §2-2), 알림 행 생성 실패가 업무를 막지 않음(POL §5-1), 누락분만 멱등 보충(A36). `@Async` 실행기 상한(2·100)으로 버려진 작업도 폴러가 메운다 |
| 8 | 중복 방지는 `UNIQUE(ACCOUNT_ID, DEDUP_KEY)`, `DEDUP_KEY = {TYPE}:{SOURCE_KEY}`. 변경형 알림의 `SOURCE_KEY` 는 도메인 이벤트 `eventId` | POL §5 의 「발생 건 + 규칙 + 계정」. 실제 변경이 없으면 이벤트가 없어 재저장 0건, `A→B→A` 는 이벤트 둘 |
| 9 | 행사 메일 원문은 본인 `NOTIFICATION` 메일 행(템플릿 스냅샷 + PAYLOAD)으로 렌더. 공통 `EVENT_MAIL.BODY`·다른 수신자 행으로 대체하지 않음 | 공통 본문에 온라인·오프라인 참여 안내가 함께 있어 받지 않은 링크·주소가 보인다. 「본인이 받은 원문 고정」(PRD §2-6, PR #590 결정 6) |
| 10 | 공지 원문은 구조화 필드(TEXT)로 주고 「공지 메일 양식」 모양은 프론트 컴포넌트가 그린다 | 공지 메일 템플릿은 스냅샷이 없고 디스코드만 고른 공지는 메일 행이 없다. 원본은 `STUDY_NOTICE` 하나(POL §5-4) |
| 11 | `N21` 원문 연결은 `CONTENT_ID IS NULL` 조건부 UPDATE(최초 고정) + 전달 시점 최초 메일 조회, 두 경로를 행사 행 `FOR UPDATE` 로 줄 세우고 10분 보정 작업으로 미연결을 메움. 90일 경과 건 미연결, `EXPIRES_AT` 불변 | POL §5 「N21」 1~7. 동시 실행 시 서로 못 찾는 순서를 잠금으로 막고, 남는 경우는 보정이 수렴시킨다(A52, 리뷰 r4808933741) |
| 12 | `N14` 는 회차당 예약 발생 건 1행(`RESOLVE_AT_DELIVERY`), 예정 시각 = 기존 작성 시작 + 60분(마감 넘으면 작성 시작). 분반 회차가 바뀌면 `PENDING` 재계산, 전달 직전 화면 접근(`ACTIVE`·`COMPLETED`)·작성 가능·미작성 재확인, 삭제 시 `CANCELLED` | 기존 회고 규칙 유지(PR #590 결정 3). 작성 가능 판정은 `RetroWritePolicy` 하나를 회고와 함께 쓰고, 화면 접근은 `StudyCaptainGuard.VIEWER_STATUSES` 를 재사용해 참여 중단자를 뺀다(리뷰 r4819017857). 생애 1회는 유일 키 |
| 13 | 회차 표시 번호는 생성 시 `MeetingRef.meetingNumber` 로 고정 | 번호는 저장되지 않고 계산된다(`MeetingSchedule.numbersOf`). 앞 회차 삭제 뒤에도 과거 알림의 회차를 지킨다(POL §4) |
| 14 | `EXPIRES_AT = DELIVER_AT(UTC) + 1년`(java.time 말일 보정), 일일 정리는 기존 `CleanupScheduler` 에 작업 추가 | 2/29 → 2/28(A46). 새 스케줄링 인프라 없음 |
| 15 | 탈퇴는 `AccountDeletionService` 트랜잭션에서 알림·대기 수신자·모두 읽음 행 삭제. 전달기는 계정 `FOR SHARE` | 1년 보관보다 즉시 삭제 우선(POL §7). 잠금으로 탈퇴 직후 생성 경합 차단(웰컴메일 리스너 선례) |
| 16 | 생성 스위치 `WEB_NOTIFICATION_ENABLED`(기본 꺼짐) | 켠 뒤 일만 알림이 되어 소급 없음(POL §8). 단계 배포·문제 시 끄기 스위치. 다른 `*_ENABLED` 스위치와 같은 방식 |
| 17 | 테이블 이름 `WEB_NOTIFICATION*`, 기존 `NOTIFICATION`(메일 아웃박스)·develop 의 `WEB_PUSH_SUBSCRIPTION` 과 분리 | 메일 이력과 수신함의 수명·권한이 다르다(PRD §3). 웹 푸시(브라우저 푸시)는 POL-0013 첫 버전 제외 범위 |
| 18 | 에러 코드 5개만 추가, 나머지는 `INVALID_INPUT`·`UNAUTHORIZED`·`ONBOARDING_REQUIRED` | `ErrorCode` 정책: 프론트 분기가 필요할 때만 |
| 19 | 「그 순간 실제로 있던 알림」의 경계는 `ID ≤ snapshotMaxId`. 경계는 계정 행 `FOR UPDATE` 를 쥔 뒤 `MAX(ID)` 로 잡는다(목록 첫 페이지·모두 읽음 첫 시도 공통) | `DELIVER_AT` 은 원래 발생 시각이라 복구 생성분을 못 가른다(리뷰 r4808910945). 전달기의 계정 `FOR SHARE` 와 맞물려 진행 중인 삽입이 끝난 뒤의 값을 읽고, 이후 삽입은 더 큰 ID 를 받는다 |
| 20 | `N24` 는 기존 주소 설정(`BACK_OFFICE_BASE_URL` → `app.back-office-base-url`, core-front `NEXT_PUBLIC_BACKOFFICE_URL`)을 재사용하고 새 키를 만들지 않는다. 읽음 API 의 온보딩 조건 유지, 미완료 캡틴에게도 생성 | PR #590 결정 1. 스테이지 환경 확인은 BE 구현자 항목 |
| 21 | `N13` 은 `AttendanceUpsertService.writeUpdates()` 의 저장 직전 서버 값 대비 실제 변경만, 단문 1종(`ATTENDANCE_CHANGED`). 디스코드·기본 결석·기록 해제·같은 값·클럽 일별 인증·참여 중단자 제외, 출석 DB·API·화면 변경 없음 | PR #590 결정 2, [12-04 결정](../../docs/share/2026-12-04-attendance-change-notifications.md). `RECORDED_AT`·같은 값 재전송 선행 작업 삭제 |
| 22 | `N06` 은 명부 행이 `COMPLETED` 로 바뀌는 트랜잭션의 `study_participant.completed` 에 연결, `SOURCE_KEY = participant:{participantId}` 생애 1회. 전환과 이벤트는 #591 구현을 그대로 쓰고, `V75` 일괄 완료분은 소급하지 않음 | PR #590 결정 4, #591. 알림이 완주를 따로 판정하지 않는다 |
| 23 | `N08`은 공개된 미래 회차가 실제로 추가된 경우에만 발생. 회차 등록 API·화면 변경(`Idempotency-Key`) 없음. 정규 회차는 같은 분반·같은 날짜 409, 공통 킥오프는 전용 반의 기존 회차 확인, 알림 재처리는 발생 건 유일 키로 중복을 막는다 | PR #590 결정 5 |
| 24 | 행사 메일 원문에 쓰는 회원별 메일 행(`NOTIFICATION`)은 최소 90일 보관. [notification](../notification/spec.md#행사-메일-행-보관--웹-알림-원문-소스-2026-12-05) 에 요건 반영 | PR #590 결정 6. 알림 노출 90일 동안 원문이 먼저 사라지지 않게 한다 |
| 25 | `N14` 누락 예약·`N21` 미연결은 10분 주기 `WebNotificationReconcileScheduler` 하나로 메운다(기동 직후 1회 포함) | 출시 전 등록 회차(리뷰 r4808942500)와 잠금 밖 경로를 같은 멱등 보정으로 다룬다. 새 인프라 없음 |

---

## 미확정

없음. 초안의 미확정 1~6 은 PR #590(기획 결정)과 PR #589 리뷰 답변으로 모두 결정됐다. [share 12-05 스펙 결정](../../docs/share/2026-12-05-web-notification-spec-decisions.md)에 요약했다.

| # | 항목 | 결정 | 반영 위치 |
|---|---|---|---|
| 1 | `N24` 백오피스 주소·온보딩·환경 확인 | 결정됨: 기존 주소 설정 재사용, 읽음 API 온보딩 조건 유지, 미완료 캡틴에게도 생성. 스테이지 확인은 BE 구현자 | [N24 경계](#n24-백오피스-읽음-호출-경계) · 결정 20 · [plan 인수인계](./plan.md#be-담당) |
| 2 | `N13` 범위 | 결정됨: 담당자 수동 저장의 실제 변경만, 단문 1종. `RECORDED_AT`·같은 값 재전송 선행 작업 삭제 | [N13](#n13-출결-기록-변경) · 결정 21 |
| 3 | `N14` 회고 규칙 | 결정됨: 기존 작성 시작·마감·`END_AT` 처리 유지, 작성 가능한 미작성자에게만. 예정 시각·재계산·재확인·활성화 전 회차 보정은 이 스펙에서 설계. 발송 전에 참여 중단한 사람은 제외 | [N14](#n14-회고-예약) · 결정 12 · 25 |
| 4 | `N06` 완주 | 결정됨: 명부 행 `COMPLETED` 전환 시 1건. 전환 기능은 #591 로 구현됨, 남은 일은 구독자 연결 | [N06](#n06-완주) · 결정 22 |
| 5 | `N08` 재시도 | 결정됨: 회차 등록 API·화면 변경 없음. 실제 등록 성공 건만, 같은 발생 건 재처리 1건 | [발생 지점](#유형별-발생-지점--수신-대상--발생-건-식별자) · 결정 23 |
| 6 | 행사 메일 원문 | 결정됨: 회원별 메일 기록 재사용, 최소 90일 보관 | [원문 조회](#알림-원문-조회) · 결정 24 |

구현자가 확인할 남은 항목(스펙 결정이 아니라 환경·연결 확인)은 [plan 인수인계](./plan.md#구현-담당-인수인계)에 있다: 스테이지 CORS·`BACK_OFFICE_ORIGINS`·쿠키 확인, 마이그레이션 번호.
