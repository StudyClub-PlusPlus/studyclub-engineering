# 알림 — 회원가입 웰컴메일 (USER_REGISTERED · EMAIL)

> 회원 웹 알림 경계([POL-0013](../../01-planning/_registry/policies/POL-0013-web-notification.md) · [ST-056](../../01-planning/stories/crew-read-notifications/PRD.md)): 이 문서는 운영용 이메일 템플릿·발송 이력 전용이다. 회원 웹 알림(최근 90일 조회·1년 보관 후 일일 삭제·탈퇴 즉시 삭제)은 별도 저장 모델과 스펙(`specs/web-notification`)으로 분리하며, 다중 이메일 템플릿·실패 재발송이 웹 알림 중복을 만들지 않는다. 행사 안내·취소 메일의 회원별 행은 웹 알림 원문 소스이므로 최소 90일 보관한다([아래](#행사-메일-행-보관--웹-알림-원문-소스-2026-12-05)).

> ERD: [NOTIFICATION](../../docs/erd/NOTIFICATION.md), [NOTIFICATION_TEMPLATE](../../docs/erd/NOTIFICATION_TEMPLATE.md)
> 관련: [user-onboarding/spec.md](../user-onboarding/spec.md) (트리거 쪽 계약) · [authz-guards/spec.md](../authz-guards/spec.md) (백오피스 인가) · [user-leave/spec.md](../user-leave/spec.md) (탈퇴 시 알림 비식별화)
> Story PRD: [알림 템플릿](../../01-planning/stories/notification-template/PRD.md) (ST-030) · [발송 이력](../../01-planning/stories/notification-history/PRD.md) (ST-032)
> 정책: [POL-0009 알림](../../01-planning/_registry/policies/POL-0009-notification.md)
> 같은 아웃박스·폴러로 나가는 두 번째 알림: 반 공지(`STUDY_NOTICE`) — [study-notice/spec.md](../study-notice/spec.md). 이 문서의 `NOTIFICATION` 컬럼에 `REFERENCE_ID` 가 더해진다 ([ERD](../../docs/erd/NOTIFICATION.md)) · [POL-0008 화면 공통 규칙](../../01-planning/_registry/policies/POL-0008-screen-rules.md)
> 문의 회신(`FEEDBACK_REPLIED`)도 같은 예약·폴러·재발송 흐름을 쓴다. 첫 회신에서만 예약하며 상세 계약은 [feedback](../feedback/spec.md#회신-알림).
> 생성일: 2026-09-12 · 상태: 구현중
> 갱신: 2026-10-30 — **같은 조건에 템플릿 여럿.** `UNIQUE(EVENT_TYPE, CHANNEL)` 를 걷어내고(일반 인덱스만 둔다) 추가·수정의 409 를 없앴다. 조건이 생기면 그 조건의 템플릿 **모두**로 알림 행을 만든다(수신자 × 템플릿). 같은 조건·같은 제목도 막지 않는다. 삭제 확인 화면이 지우는 것이 그 조건의 마지막인지는 목록에서 센다(응답 필드를 더하지 않는다) — 회원 탈퇴 조건은 이 갱신의 대상이 아니다
> 갱신: 2026-10-27 — **템플릿 추가·수정·삭제**(`POST`·`PUT`·`DELETE /api/admin/notification-templates`) 계약 추가. 이때는 같은 조건에 템플릿이 한 건뿐이었다(`UNIQUE(EVENT_TYPE, CHANNEL)`) — 위 2026-10-30 갱신으로 여럿이 가능해졌다
> 갱신: 2026-10-11 — 발송 이력 화면(FE)이 쓰는 API 확정, **실패 건 재발송**(`POST /api/admin/notifications/resend`) 추가. 재발송은 **새 행을 만들지 않고 그 행을 `PENDING` 으로 되돌린다** — 백엔드·발송 이력 화면(FE) 모두 구현완료(2026-10-16~18)

## 범위

알림 시스템 전체(모집 시작·마감임박·신청접수·승인/거절·세션리마인드·출석경고, 디스코드, 묶어보내기,
자동 재시도, 참가자 수신설정 화면)는 이 스펙의 대상이 아니다. 백오피스는 **조회**(템플릿·발송 이력)를
이번 스펙에 포함하고, 갱신(2026-10-11)으로 **실패 건 재발송**, 갱신(2026-10-27)으로 **템플릿 추가·수정·삭제**도 포함한다.

이 스펙은 **회원가입 완료 → 웰컴메일 발송 1건**을 처음이자 유일한 구현 대상으로 다룬다. 다만 이 기능이
`NOTIFICATION`/`NOTIFICATION_TEMPLATE` 테이블을 새로 만드는 첫 사례이므로, 두 테이블의 스키마는 향후
다른 이벤트가 재사용할 수 있는 모양으로 정의한다. **재사용 가능하게 정의하는 것과 지금 그 기능을
구현하는 것은 다르다** — 예를 들어 재시도 체인 추적용 컬럼은 이번 스키마에 넣지 않는다([뺀 것](#이번-스펙에서-뺀-것) 참고).

발송 자체는 이벤트 리스너 + 폴링 스케줄러로만 동작하는 백그라운드 기능이라 공개 API 가 없지만,
백오피스에서 템플릿·발송 이력을 **조회**하고 실패한 건을 **다시 보낼** 수 있어야 한다는 요구가 있어
API 6개(조회 2 + 재발송 1 + 템플릿 쓰기 3)를 이번 스펙에 포함한다 — [백오피스 — 알림 조회와 실패 건 재발송](#백오피스--알림-조회와-실패-건-재발송).

| Method | Path | 설명 | 인증 | 상태 |
|--------|------|------|------|------|
| GET | `/api/admin/notification-templates` | 알림 템플릿 목록 조회 | O (`@RequireAdmin`) | 구현완료 |
| POST | `/api/admin/notification-templates` | 알림 템플릿 추가 — 같은 조건에 여럿 둘 수 있다 | O (`@RequireAdmin`) | 구현완료 |
| PUT | `/api/admin/notification-templates/{id}` | 알림 템플릿 수정 — 조건·제목·본문 | O (`@RequireAdmin`) | 구현완료 |
| DELETE | `/api/admin/notification-templates/{id}` | 알림 템플릿 삭제 — 발송 이력은 남는다 | O (`@RequireAdmin`) | 구현완료 |
| GET | `/api/admin/notifications` | 발송 이력 조회 — 행마다 `canResend` 추가, `ids` 로 재발송한 건의 끝을 쫓는다 | O (`@RequireAdmin`) | 구현완료 |
| POST | `/api/admin/notifications/resend` | 실패 건 재발송 — 고른 FAILED 행을 그 행 그대로 PENDING 으로 되돌린다. 줄마다 가려 접수(`accepted`)·제외(`skipped`)를 돌려준다. 접수까지만 응답 | O (`@RequireAdmin`) | 구현완료 |

### 이 기능이 "알림(Notification)" 으로 추상화되고 이벤트 핸들러 방식으로 개발된다는 것의 확인

맞다 — 이 스펙이 이미 그 모양이다. 회원가입은 `UserRegisteredEvent` 를 발행하기만 하고, "누구에게
무엇을 어떻게 보낼지"는 전혀 모른다. 그 판단과 실제 발송은 전부 이 이벤트를 구독하는 알림 쪽
코드(리스너 → `NOTIFICATION` INSERT → 폴링 → 발송기)가 가진다. 다음 이벤트(모집 시작 등)를 추가할
때도 트리거 쪽은 이벤트 하나 더 발행하는 것으로 끝나고, 알림 쪽은 새 리스너 하나를 더 구독시키면
된다 — 알림 설계 문서의 "이벤트/채널 분리" 원칙 그대로다.

## 트리거 — 이미 있는 것

`UserRegisteredEvent`(`domain/account`)와 그걸 받는 `UserRegisteredEventListener`(`api/auth`)는
이미 구현돼 있다. 지금은 로그만 남긴다:

```java
@TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
public void onUserRegistered(UserRegisteredEvent event) {
    log.info("UserRegisteredEvent accountId={}", event.accountId());
}
```

이 스펙이 구현할 것은 **이 리스너를 확장해서 로그 대신 `NOTIFICATION` 행을 만드는 것**이다. 새 리스너를
따로 만들지, 이 메서드를 확장할지는 구현 단계 판단.

- **payload는 `accountId` 뿐** — [user-onboarding/spec.md §완료 처리와 이벤트](../user-onboarding/spec.md#완료-처리와-이벤트). 이름·이메일 등은 리스너가 `AccountRepository` 로 직접 읽는다.
- **ACCOUNT 당 정확히 1회** — 온보딩 완료 시점의 멱등 처리가 보장한다. 이 스펙에서 추가 중복 방지는 안 한다.
- **phase 는 `AFTER_COMMIT` 을 그대로 쓴다.** 알림 설계 문서 초안은 `BEFORE_COMMIT`(User INSERT 와 원자적 커밋)을 검토했지만, 이미 병합된 온보딩 스펙·코드가 `AFTER_COMMIT` 로 확정해 배포돼 있다 — ACCOUNT 트랜잭션이 이미 커밋된 뒤에 이벤트가 나가므로 이제 와서 `BEFORE_COMMIT` 으로 바꿔도 원자성을 얻지 못한다. 대신 이 선택이 만드는 실패 창구는 [실패 시 동작](#실패-시-동작)에 명시한다.

## 모듈 구조

새 Gradle 모듈 `notification` 을 추가한다 — **서버를 분리하는 것은 아니다.** 지금 배포되는
단위는 여전히 `:api` 하나뿐이고, `notification` 은 `:domain`/`:common` 처럼 `:api` 가 가져다 쓰는
라이브러리 모듈이다. 나중에 실제로 알림을 별도 서버로 떼어낼 가능성이 리드 회의에서 이미 언급된
상태라(알림 설계 이슈 코멘트), 그 경계를 지금부터 모듈로 그어 두면 그때 가서 패키지를 통째로 들어내는
정도로 끝난다.

```
backend/
├── api/            # 기존 그대로 — 컨트롤러(백오피스 조회 포함)·시큐리티
├── domain/         # 기존 그대로 — Account 등 핵심 도메인
├── notification/   # 신규 — NOTIFICATION·NOTIFICATION_TEMPLATE 엔티티+리포지토리,
│                   #        UserRegisteredEvent 리스너, 폴링 스케줄러, SES 발송기
└── common/         # 기존 그대로
```

- 의존 방향: `api → notification → domain → common` (기존 `api → domain → common` 은 그대로 유지)
- `notification` 이 `domain` 에 의존하는 이유: `UserRegisteredEvent` 타입과 닉네임 조회용
  `AccountRepository` 가 `domain` 에 있다. **이 의존이 있는 한 완전한 서버 분리는 아직 안 된 상태다** —
  진짜로 분리하려면 인프로세스 이벤트 대신 메시지 큐 등으로 이 결합을 끊어야 한다. 지금은 그 작업을 하지
  않는다는 것도 이 스펙의 결정이다.
- `api` 모듈에는 **백오피스 컨트롤러(REST 표현 계층)만** 남기고, 실제 조회 로직은 `notification` 모듈의
  서비스에 위임한다 — [module-structure.md](../../docs/backend-development-guide/module-structure.md) 의
  "컨트롤러는 api" 원칙과 충돌하지 않는다.
- 기존 `UserRegisteredEventListener`(`api/auth`, 지금은 로그만 남김)는 이 기능 범위에서는 폐기하고,
  같은 이벤트를 구독하는 리스너를 `notification` 모듈에 새로 둔다. `AccountOnboardingService` 쪽은
  변경이 없다 — 이벤트 발행자는 구독자가 몇 개든, 어느 모듈에 있든 알 필요가 없다.
- `docs/backend-development-guide/module-structure.md` 는 3모듈(레이어 기준) 구조만 설명한다 —
  이 문서 갱신은 구현 PR에서 같이 한다.

## 처리 흐름

```mermaid
sequenceDiagram
    participant Onboarding as AccountOnboardingService (기존)
    participant Listener as UserRegisteredEventListener (확장)
    participant DB as NOTIFICATION (DB)
    participant Poller as 웰컴메일 폴링 스케줄러 (신규)
    participant Sender as SesEmailSender (신규)
    participant SES as AWS SES

    Onboarding->>DB: ACCOUNT 갱신 커밋 (기존, 변경 없음)
    Note over Onboarding,Listener: AFTER_COMMIT — 커밋 후 실행
    Onboarding-->>Listener: UserRegisteredEvent(accountId)
    Listener->>DB: ACCOUNT 조회 (email, nickname)
    Listener->>DB: NOTIFICATION INSERT (status=PENDING, event_type=USER_REGISTERED, recipient_type=EMAIL)
    loop 30초 폴링
        Poller->>DB: PENDING 조회 + PROCESSING 전환 (FOR UPDATE SKIP LOCKED, 원자적 클레임)
        Poller->>Sender: 클레임한 건 위임
        Sender->>SES: SendEmail
        SES-->>Sender: 성공/실패
        Sender-->>Poller: 결과
        Poller->>DB: status를 SENT 또는 FAILED로 갱신
    end
```

클레임 쿼리는 알림 설계 문서에서 이미 확정한 것을 그대로 쓴다 — 두 스레드/인스턴스가 같은 순간에 폴링해도
`SELECT ... FOR UPDATE SKIP LOCKED` 로 서로 다른 행만 잠근다:

```sql
SELECT id, event_type, recipient_type, recipient_value, recipient_user_id, template_id, payload
FROM notification
WHERE status = 'PENDING'
  AND (scheduled_at IS NULL OR scheduled_at <= UTC_TIMESTAMP())
ORDER BY COALESCE(scheduled_at, created_at)
LIMIT 100
FOR UPDATE SKIP LOCKED;

UPDATE notification SET status = 'PROCESSING', locked_at = UTC_TIMESTAMP() WHERE id IN (:ids);
-- 여기서 COMMIT. SES 호출은 커밋 이후 별도로.
```

웰컴메일은 항상 `scheduled_at IS NULL`(즉시 발송)이라 이번 구현에서 `scheduled_at` 조건은 사실상
`TRUE` 로만 동작하지만, 컬럼과 쿼리는 시간 트리거형 이벤트(세션 리마인드 등)가 그대로 재사용할 수 있게
지금부터 이 모양으로 둔다.

- 클레임(SELECT+UPDATE)과 실제 SES 호출은 **반드시 다른 트랜잭션**이다 — 네트워크 호출을 트랜잭션 안에 넣지 않는다.
- 인덱스 초기 후보는 `(status, created_at)` — 없으면 폴링마다 풀스캔. 다만 이건 후보일 뿐, 최종 인덱스는
  구현 시 실제 데이터로 실행 계획(EXPLAIN)을 보고 정한다(리뷰 코멘트).
- **배치 크기 = 100** (확정). 폴링 주기(30초)보다 배치가 커서 밀리면 다음 폴링에서 나머지를 그대로 이어서 클레임하므로(SKIP LOCKED), 100건이 30초 안에 다 안 나가도 유실되지 않는다.

### 재수거(reclaim) 타임아웃 — 5분 권장

`PROCESSING` 인 채로 `locked_at` 이 **5분(300초)** 지난 행은 다시 `PENDING` 으로 되돌린다:

```sql
UPDATE notification
SET status = 'PENDING', locked_at = NULL
WHERE status = 'PROCESSING'
  AND locked_at < UTC_TIMESTAMP() - INTERVAL 5 MINUTE;
```

**근거**: 배치 100건을 순차로 SES 호출한다고 가정하면(발송기가 병렬화하지 않는 한) SES 호출 1건이
아무리 느려도 수백 ms~1초 수준이라 100건 전체가 끝나는 데 넉넉히 잡아도 1~2분이다. 5분은 그 위에
3배 안팎의 여유를 둔 값이라, 정상적으로 처리 중인 배치를 다른 인스턴스가 실수로 다시 채가는 일은 거의
없으면서도, 인스턴스가 죽어 멈춘 행은 최대 5분 안에 회수된다. 이 폴링 주기(30초)와 함께 애플리케이션
설정값으로 두어 운영 중에 조정 가능하게 한다 — 하드코딩하지 않는다.
- 재수거 쿼리는 클레임 쿼리 실행 **직전**(같은 폴링 사이클, 별도 트랜잭션)에 돌린다.

## 데이터 모델

### NOTIFICATION

| 컬럼 | 타입 | NULL | 설명 |
|---|---|---|---|
| ID | BIGINT PK | N | |
| EVENT_TYPE | VARCHAR(40) | N | `USER_REGISTERED`(웰컴메일) · `STUDY_NOTICE`(반 공지) · `FEEDBACK_REPLIED`(첫 문의 회신) · 행사 여섯 조건 `EVENT_ANNOUNCEMENT` · `EVENT_CANCELLATION` · `EVENT_REGISTRATION_PENDING` · `EVENT_REGISTRATION_CONFIRMED` · `EVENT_REGISTRATION_DECLINED` · `EVENT_REGISTRATION_CANCELLED` ([event-mail](../event-mail/spec.md)) |
| RECIPIENT_TYPE | VARCHAR(20) | N | 이번 구현에서 쓰는 값은 `EMAIL` 뿐. `DISCORD` 는 정의하지 않는다 |
| RECIPIENT_VALUE | VARCHAR(255) | N | 발송 시점 이메일 스냅샷 (나중에 회원이 이메일을 바꿔도 이 값은 그대로) |
| RECIPIENT_USER_ID | BIGINT | Y | ID 참조(ACCOUNT, FK 없음 — 애그리거트 간 참조는 ID+인덱스만) — 웰컴메일은 항상 본인 수신이라 이번 구현에서는 NULL 이 나오지 않는다. 컬럼 자체는 nullable(운영 공용 발송 등 미래 대비) |
| TEMPLATE_ID | BIGINT | N | ID 참조(NOTIFICATION_TEMPLATE, FK 없음) |
| SUBJECT_TEMPLATE · BODY_TEMPLATE | VARCHAR(255) · TEXT | Y | 예약 때 저장한 템플릿 제목 · 본문 원문 (V69). **행사 여섯 조건만** 채운다 — 있으면 폴러 · 재발송이 템플릿을 다시 읽지 않고 이 원문으로 보낸다. 기존 조건 · 기존 행은 NULL ([event-mail M6](../event-mail/spec.md#발송-내용-고정-m6)) |
| REFERENCE_ID | BIGINT | Y | 이 알림을 만든 쪽의 ID 참조 — `STUDY_NOTICE` 면 STUDY_NOTICE.ID, `FEEDBACK_REPLIED` 면 FEEDBACK.ID, `EVENT_ANNOUNCEMENT` · `EVENT_CANCELLATION` 이면 EVENT_MAIL.ID, `EVENT_REGISTRATION_*` 이면 CLUB_EVENT_REGISTRATION.ID (FK 없음). 웰컴메일은 NULL |
| SENDER_ACCOUNT_ID | BIGINT | Y | 보낸 사람의 ACCOUNT.ID 참조 (FK 없음). 공지 메일 · 행사 운영자 메일만 채운다 — 보낸 사람이 탈퇴하면 이 값으로 그가 보낸 메일 행을 찾아 보낸 사람 이름을 비식별화한다 |
| PAYLOAD | JSON | N | `USER_REGISTERED` 는 `{"nickname": "..."}`, `STUDY_NOTICE` 는 `{"studyTitle","groupName","senderName","title","body"}`, `FEEDBACK_REPLIED` 는 `{"nickname","feedbackUrl"}`. 리스너가 INSERT 시점에 `ACCOUNT.NICKNAME` 을 읽어 스냅샷 (발송 시점에 다시 조회하지 않음 — RECIPIENT_VALUE 와 같은 이유) |
| STATUS | VARCHAR(20) | N | `PENDING`/`PROCESSING`/`SENT`/`FAILED`/`CANCELLED` |
| LOCKED_AT | DATETIME(6) | Y | PROCESSING 전환 시각. 재수거 판단 기준이자 클레임 토큰 — 재수거로 값이 바뀌면 이전 클레임의 완료 처리를 무시한다 |
| ERROR_TYPE | VARCHAR(30) | Y | FAILED 일 때만. `TEMPLATE_MISSING`/`INVALID_RECIPIENT`/`PROVIDER_ERROR`/`UNKNOWN`. 자동 재시도 판단에는 안 쓴다(이번 구현엔 자동 재시도가 없음) — 실패 원인을 나중에 사람이 보기 위한 값 |
| SCHEDULED_AT | DATETIME(6) | Y | 이번 구현에서는 항상 NULL(즉시 발송). 시간 트리거형 이벤트를 위해 컬럼만 미리 둔다 |
| SENT_AT | DATETIME(6) | Y | 발송 성공 시각 |
| CREATED_AT / UPDATED_AT | DATETIME(6) | N | `BaseEntity` |

> **소스**: 신규 테이블 — 소스 컬럼 표기 대상 없음. PAYLOAD.nickname 의 소스는 `ACCOUNT.NICKNAME`(스냅샷, INSERT 시점).

### NOTIFICATION_TEMPLATE

문구를 코드/파일로 관리하면 문구 하나 고칠 때마다 PR·배포가 필요해진다는 이유로 DB 저장으로 정한다
(알림 설계 문서에서 이미 검토·확정). 백오피스에서 **조회·추가·수정·삭제**를 한다(아래
[백오피스 — 알림 조회](#백오피스--알림-조회와-실패-건-재발송)). 웰컴메일 템플릿 1행은 마이그레이션이 시딩한다.

| 컬럼 | 타입 | NULL | 설명 |
|---|---|---|---|
| ID | BIGINT PK | N | |
| EVENT_TYPE | VARCHAR(40) | N | `USER_REGISTERED` · `STUDY_NOTICE` · `FEEDBACK_REPLIED` · 행사 여섯 조건 (위 NOTIFICATION 과 같다) |
| CHANNEL | VARCHAR(20) | N | `EMAIL` |
| SUBJECT | VARCHAR(255) | N | |
| BODY | TEXT | N | 치환 변수는 조건마다 다르다 — `USER_REGISTERED` 는 `{{nickname}}`, `STUDY_NOTICE` 는 `{{studyTitle}}`·`{{groupName}}`·`{{senderName}}`·`{{title}}`·`{{body}}`, `FEEDBACK_REPLIED` 는 `{{nickname}}`·`{{feedbackUrl}}`. 태그(`<`)로 시작하면 HTML 본문 — 아래 [본문 형식](#본문-형식--html--텍스트-대체본) |
| UPDATED_AT | DATETIME(6) | N | `BaseEntity` |
| UPDATED_BY_ADMIN_ID | BIGINT | Y | ID 참조(ACCOUNT, FK 없음) — 추가·수정한 캡틴. 마이그레이션이 만든 행은 NULL |

- **같은 조건에 템플릿을 여럿 둘 수 있다.** 그 조건이 생기면 모두 발송한다(웰컴메일은 가입 한 번에 템플릿 수만큼, 스터디 공지는 받는 사람마다 템플릿 수만큼 `NOTIFICATION` 행이 생긴다). **행사 여섯 조건만 다르다** — ID 가 가장 작은 템플릿 한 건만 쓰고 받는 사람 한 명에 행 하나다 ([event-mail M1](../event-mail/spec.md#쓰는-템플릿)). 인덱스 `idx_notification_template_event_channel (EVENT_TYPE, CHANNEL)` — 유일 제약이 아니다
- 같은 조건·같은 제목도 막지 않는다. 추가·수정은 캡틴만 하고 목록에 조건과 제목이 보이므로 중복은 운영자가 알아보고 지운다 — 같은 문구를 둘 두면 같은 메일이 두 통 나간다
- RECIPIENT_USER_ID·TEMPLATE_ID·UPDATED_BY_ADMIN_ID 는 애그리거트 사이 참조라 FK 를 걸지 않는다 — ID + 인덱스만
  ([database-guide.md 외래키 정책](../../docs/backend-development-guide/database-guide.md)).

### 상태 전이

```mermaid
stateDiagram-v2
    [*] --> PENDING : 리스너가 INSERT
    PENDING --> PROCESSING : 폴링 스케줄러가 클레임
    PROCESSING --> SENT : SES 발송 성공
    PROCESSING --> FAILED : SES 발송 실패 (error_type 기록)
    PROCESSING --> PENDING : 재수거 (locked_at 타임아웃 — 인스턴스 재시작 등)
    PENDING --> CANCELLED : 수신 계정 탈퇴 — 발송 시도 전에 취소
    SENT --> [*]
    FAILED --> PENDING : 운영자가 재발송 (ERROR_TYPE 비움 — 자동 재시도는 없음)
    FAILED --> [*]
    CANCELLED --> [*]
```

`FAILED` 로 남은 건 **자동으로는 아무 것도 하지 않는다**. 운영자가 [재발송](#post-apiadminnotificationsresend)하면
**그 행이** `FAILED` → `PENDING` 으로 돌아가 다시 폴링을 탄다(새 행을 만들지 않는다 — 알림 하나에 줄 하나). `ERROR_TYPE` 은 비워진다. 운영 알림은 없다. [이번 스펙에서 뺀 것](#이번-스펙에서-뺀-것) 참고.

`CANCELLED` 는 `FAILED` 와 다르다 — `FAILED` 는 "발송을 시도했다가 실패"(`ERROR_TYPE` 이 그 원인을
설명), `CANCELLED` 는 "발송을 시도하기도 전에 더 이상 보낼 이유가 없어짐"이다. 둘을 구분하지 않고
같은 상태로 합치면, 운영에서 `FAILED` 를 모아 실제 발송 장애를 진단할 때 정상적인 취소 건이 섞여
노이즈가 된다. 이번 구현에서 `CANCELLED` 로 전이하는 유일한 트리거는 회원 탈퇴다 —
[user-leave spec](../user-leave/spec.md#알림-비식별화) 의 `DELETE /api/me` 가 `RECIPIENT_USER_ID`
가 자신인 `PENDING` 행을 이 상태로 전환한다(`PROCESSING` 은 이미 발송 시도 중이라 끼어들지 않는다).
`ERROR_TYPE` 은 `FAILED` 전용이라 `CANCELLED` 에는 채우지 않는다 — 사유는 상태값 자체로 이미
드러난다.

## 백오피스 — 알림 조회와 실패 건 재발송

"백오피스에서 템플릿과 발송 주소(수신처)를 볼 수 있어야 한다"는 요구를 읽기 전용 API 2개로 반영한다.
조회 두 개는 읽기 전용이고, **재발송은 FAILED 행을 `PENDING` 으로 되돌리는 쓰기**다. 갱신(2026-10-27)으로 **템플릿 추가·수정·삭제**도 여기에 있다.

인증은 기존 백오피스 로그인 플로우(`POST /auth/social-login`, `platform=BACK_OFFICE`)를 그대로 쓴다 —
이 스펙이 새 권한 체계를 만들지는 않는다.

**갱신(2026-10-11) — 인가는 `@RequireAdmin` 이다.** 두 엔드포인트는 `AdminNotificationController` 클래스
단위 `@RequireAdmin` 으로 **캡틴(`SYSTEM_ROLE = ADMIN`)만** 호출할 수 있다
([authz-guards/spec.md](../authz-guards/spec.md) 가 이 스펙의 "로그인만 되어 있으면 호출 가능"이던 구멍을
막았다). 캡틴이 아니면 403 `FORBIDDEN` 이다. 스터디 캡틴용 별도 권한은 두지 않는다 — 여기서 "캡틴"은
계정 권한(POL-0001)이다.

> 이전 판은 "요청마다 걸리는 ADMIN 역할 검사는 이번 구현에 없다"고 적었다. 그 전제는 더 이상 사실이
> 아니라 위로 대체했다.

### `GET /api/admin/notification-templates`

- **인증**: 필요 (백오피스)
- **설명**: 등록된 알림 템플릿 전체 목록. 같은 조건의 템플릿이 여럿일 수 있고(`id` 오름차순), 다음 이벤트가 추가돼도
  같은 응답 모양을 그대로 쓴다
- **Query Parameters**: 없음 (템플릿 수가 몇 개 안 되므로 페이지네이션 없이 전체 반환)

```json
[
  {
    "id": 1,
    "eventType": "USER_REGISTERED",
    "channel": "EMAIL",
    "subject": "[StudyClub] 회원가입을 환영합니다",
    "body": "안녕하세요, {{nickname}}님...",
    "updatedAt": "2026-09-12T00:00:00Z",
    "updatedByAdminId": null
  }
]
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|---|---|---|---|---|
| id | Long | N | | NOTIFICATION_TEMPLATE.ID |
| eventType | String | N | | NOTIFICATION_TEMPLATE.EVENT_TYPE |
| channel | String | N | | NOTIFICATION_TEMPLATE.CHANNEL |
| subject | String | N | | NOTIFICATION_TEMPLATE.SUBJECT |
| body | String | N | 플레이스홀더(`{{nickname}}`)가 그대로 포함된 원문 | NOTIFICATION_TEMPLATE.BODY |
| updatedAt | String | N | ISO-8601 UTC | NOTIFICATION_TEMPLATE.UPDATED_AT |
| updatedByAdminId | Long | Y | 추가·수정한 캡틴의 계정 ID. 시딩된 행은 `null` | NOTIFICATION_TEMPLATE.UPDATED_BY_ADMIN_ID |

**Error Responses**:

| 상태 | errorCode | 조건 |
|---|---|---|
| 401 | UNAUTHORIZED | 토큰 없음/만료 |
| 403 | FORBIDDEN | 로그인은 됐지만 `SYSTEM_ROLE = ADMIN`(캡틴)이 아님 — `@RequireAdmin` |

### `POST /api/admin/notification-templates`

- **인증**: 필요 — `@RequireAdmin` (캡틴만)
- **설명**: 알림 템플릿을 추가한다. 채널은 요청에 없다 — 지금 보낼 수 있는 것은 메일뿐이라 서버가 `EMAIL` 로 정한다.
  같은 조건(`eventType`)에 이미 템플릿이 있어도 추가된다 — 그 조건이 생기면 모두 나간다

```json
{ "eventType": "USER_REGISTERED", "subject": "[StudyClub] 회원가입을 환영합니다", "body": "안녕하세요, {{nickname}}님..." }
```

| 필드 | 타입 | 필수 | 검증 |
|---|---|---|---|
| eventType | String | O | `NotificationEventType` 값. 모르는 값은 400 |
| subject | String | O | 공백뿐이면 400. **255자 이하** (`SUBJECT VARCHAR(255)`, 글자 수) |
| body | String | O | 공백뿐이면 400. **UTF-8 65,535바이트 이하** (`BODY TEXT` 의 한도 — 글자 수가 아니라 바이트다. 넘으면 DB 가 오류를 내거나 잘라 저장하므로 서버가 먼저 막는다) |

- 앞뒤 공백은 그대로 저장한다 (본문은 HTML 이라 의미가 있을 수 있다). 제목은 화면이 `trim` 해서 보낸다
- 수정자(`updatedByAdminId`)는 토큰의 계정 ID 로 채운다

**Response 201**: `GET` 목록의 한 항목과 같은 모양 (`id`, `eventType`, `channel`, `subject`, `body`, `updatedAt`, `updatedByAdminId`)

**Error Responses**:

| 상태 | errorCode | 조건 |
|---|---|---|
| 400 | INVALID_INPUT | 검증 실패 (필수 누락, 길이 초과, 모르는 `eventType`) |
| 401 | UNAUTHORIZED | 토큰 없음/만료 |
| 403 | FORBIDDEN | 캡틴이 아님 |

> 이전 판의 `409 CONFLICT`(그 조건에 이미 템플릿이 있음)는 없앴다. 같은 조건에 여럿이 되므로 충돌이 아니다.

### `PUT /api/admin/notification-templates/{id}`

- **인증**: 필요 — `@RequireAdmin` (캡틴만)
- **설명**: 템플릿의 조건·제목·본문을 통째로 바꾼다. 조건도 바꿀 수 있다. 수정자와 마지막 수정(`updatedAt`)이 갱신된다
- **Request / 검증**: `POST` 와 같다
- **Response 200**: `POST` 의 응답과 같은 모양

**Error Responses**:

| 상태 | errorCode | 조건 |
|---|---|---|
| 400 | INVALID_INPUT | 검증 실패 |
| 401 / 403 | UNAUTHORIZED / FORBIDDEN | 인증 없음 / 캡틴이 아님 |
| 404 | NOT_FOUND | 없는 ID (이미 삭제됨) |

- 바꾸려는 조건에 이미 다른 템플릿이 있어도 수정된다(409 없음). 조건을 옮기면 원래 조건에 남는 템플릿 수가 바뀐다. **원래 조건의 마지막 템플릿을 옮기면 그 조건에 템플릿이 하나도 없게 된다** — 서버는 막지 않으므로(삭제와 같은 결과) 화면이 저장 전에 알린다 ([지운 뒤의 동작](#delete-apiadminnotification-templatesid))

- 내용이 하나도 바뀌지 않은 저장은 `updatedAt` 을 바꾸지 않을 수 있다 (JPA 가 변경을 감지하지 못한다)

### `DELETE /api/admin/notification-templates/{id}`

- **인증**: 필요 — `@RequireAdmin` (캡틴만)
- **설명**: 템플릿을 지운다. 되돌릴 수 없다. **발송 이력(`NOTIFICATION`)은 지우지 않는다** — 이력은 템플릿을 ID 로만
  참조하고 FK 가 없다
- **Response 204**: 바디 없음

**Error Responses**:

| 상태 | errorCode | 조건 |
|---|---|---|
| 401 / 403 | UNAUTHORIZED / FORBIDDEN | 인증 없음 / 캡틴이 아님 |
| 404 | NOT_FOUND | 없는 ID |

- 지운 뒤의 동작: 그 템플릿을 가리키는 `PENDING` 알림은 발송 때 `TEMPLATE_MISSING` 으로 실패한다(재발송해도 같다). 행사 여섯 조건의 행은 템플릿 원문을 함께 저장해 영향이 없다 (M6).
  **같은 조건에 다른 템플릿이 남아 있으면** 그 템플릿의 메일만 더 이상 나가지 않고, 남은 템플릿은 그대로 나간다.
  그 조건의 **마지막** 템플릿(목록에서 그 조건의 템플릿이 하나뿐인 경우)을 지우면 이후 이벤트에 어떤 일이 생기는지는 조건마다 다르다 — 아래 표

| 조건 | 치환 변수 | 템플릿이 하나도 없으면 |
|---|---|---|
| `USER_REGISTERED` (회원가입) | `{{nickname}}` | 알림 행을 만들지 못하고 에러 로그만 남긴다. 가입은 영향이 없다(`AFTER_COMMIT`) |
| `STUDY_NOTICE` (스터디 공지) | `{{studyTitle}}` `{{groupName}}` `{{senderName}}` `{{title}}` `{{body}}` | **메일을 포함한 공지는 저장 자체가 롤백된다**(메일 행 생성이 공지와 같은 트랜잭션 `BEFORE_COMMIT` — `IllegalStateException`). 메일과 디스코드를 함께 보내는 공지는 커밋이 없어 디스코드 글도 올라가지 않는다. 디스코드만 보내는 공지는 템플릿을 조회하지 않아 영향이 없다 ([study-notice 스펙](../study-notice/spec.md)) |
| `EVENT_ANNOUNCEMENT` · `EVENT_CANCELLATION` (행사 안내 · 취소 안내) | 안내: `{{nickname}}` `{{eventTitle}}` `{{channel}}` `{{eventSchedule}}` `{{participation}}` `{{notice}}` · 취소 안내: `{{nickname}}` `{{eventTitle}}` `{{notice}}` | 보내기가 409 `EVENT_MAIL_TEMPLATE_MISSING`, 작성 창은 템플릿 없음 안내 (`blockedReason = TEMPLATE_MISSING`). 다음으로 작은 ID 의 템플릿이 있으면 그 템플릿을 쓴다 |
| `EVENT_REGISTRATION_*` (행사 자동 메일 넷) | `{{nickname}}` `{{eventTitle}}` `{{eventSchedule}}` `{{channel}}` (+ `CONFIRMED` 만 `{{participation}}`) | 신청 · 참가 처리 · 취소 · 종료 전환은 그대로 커밋하고 메일만 건너뛰며 누락 경보(WARN, 10분 묶음). 복구해도 소급 발송 없음 (event-mail M2) |
| `FEEDBACK_REPLIED` (문의 회신) | `{{nickname}}` `{{feedbackUrl}}` | **첫 회신·완료 저장이 롤백된다**. 예약을 회신과 같은 트랜잭션에서 만들기 때문이다. 이미 있는 답변 수정에는 영향이 없다 ([feedback](../feedback/spec.md#회신-알림)) |

- 서버는 마지막 템플릿의 삭제·조건 변경을 막지 않는다. 대신 백오피스가 영향을 알린다. **삭제 확인**: 마지막이 아니면 「이 템플릿의 메일만 멈춘다」, 마지막이면 위 표의 조건별 영향. **수정 팝업에서 조건을 바꿀 때**: 원래 조건에서 이 템플릿이 마지막이면 저장 전에 같은 조건별 영향(「조건을 바꿔 저장하면 …」)을 알린다. 다른 템플릿이 남아 있으면 알리지 않는다. 저장은 막지 않는다. 마지막인지는 화면이 이미 받은 목록(페이지네이션 없이 전체)에서 같은 조건의 템플릿 수로 센다 — 안내 문구만 가르는 판정이고 서버는 삭제를 막지 않으므로 응답 필드를 따로 두지 않는다. 목록이 페이지네이션이나 조건 필터를 갖게 되면 서버 필드로 올린다. 본문 칸 아래 안내도 그 조건의 치환 변수를 알린다. (→ [share 10-29](../../docs/share/2026-10-29-notification-template-ops-rules.md))
  기존 세 조건은 서버가 조건에 없는 치환 변수를 막지 않는다 — 렌더러는 모르는 `{{x}}` 를 그대로 남기므로, 조건을 바꾸면 변수가 맞지 않는 문구가 저장될 수 있다 (후속). **행사 여섯 조건은 추가 · 수정 때 검사한다**: 조건별 허용 변수만, 괄호 안 공백 변수(`{{ notice }}`)는 지원하지 않는 변수, 안내 · 취소 안내는 본문에 `{{notice}}` 필수. 어기면 400 `INVALID_INPUT` 「지원하지 않는 변수입니다: {{…}}」 · 「행사 안내 내용이 들어갈 {{notice}}를 본문에 넣어 주세요.」 ([event-mail 「템플릿 검증」](../event-mail/spec.md#템플릿-검증-notification-스펙에-더한다))

### `GET /api/admin/notifications`

- **인증**: 필요 (백오피스)
- **설명**: 발송 이력 — 어떤 이벤트로, 어느 주소로, 어떤 상태로 나갔는지
- **Query Parameters**: `eventType`(선택), `status`(선택), `offset`(기본 0), `limit`(기본 20) 만 —
  기간(날짜 범위) 필터·정렬 옵션은 요구된 바 없어 이번 구현에 넣지 않는다. 여기에 **`ids`**(선택)를 더한다 —
  쉼표로 이은 ID 목록(최대 100개). 주면 그 행들을 `offset`·`limit` 과 상관없이 모두 준다(`total` 은 찾은 건수).
  **재발송을 접수한 건의 끝(`SENT`·`FAILED`)을 쫓을 때** 쓴다 — 쫓는 주기와 포기 시점은 FE 구현이 정한다
- **정렬**: 요청 시각(`CREATED_AT`) 내림차순, 같은 시각이면 `ID` 내림차순(페이지 경계에서 순서가 흔들리지 않게).  페이지네이션(`LIMIT`/`OFFSET`)과 필터·건수는 DB 가
  한다 — 전체를 읽어 와서 거르지 않는다
- **`total`**: 보이는 한 페이지가 아니라 **`eventType`·`status` 조건에 걸린 전체 건수**다
- **`limit` 상한**: 100. 넘기면 400 `INVALID_INPUT`.
- **범위 밖 `offset`**: `offset` 이 `total` 이상이면 에러가 아니라 빈 `items` 와 실제 `total` 을 준다

```jsonc
{
  "items": [
    {
      "id": 10,
      "eventType": "USER_REGISTERED",
      "recipientType": "EMAIL",
      "recipientValue": "h***@gmail.com",
      "status": "SENT",
      "templateId": 1,
      "sentAt": "2026-09-12T00:00:05Z",
      "createdAt": "2026-09-12T00:00:00Z",
      "canResend": false
    }
  ],
  "total": 1,
  "offset": 0,
  "limit": 20
}
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|---|---|---|---|---|
| id | Long | N | | NOTIFICATION.ID |
| eventType | String | N | | NOTIFICATION.EVENT_TYPE |
| recipientType | String | N | | NOTIFICATION.RECIPIENT_TYPE |
| recipientValue | String | N | **마스킹됨** (`h***@gmail.com`) — [security-guide.md](../../docs/backend-development-guide/security-guide.md) 의 이메일 마스킹 규칙 그대로 | NOTIFICATION.RECIPIENT_VALUE, 계산: 마스킹 |
| status | String | N | `PENDING`/`PROCESSING`/`SENT`/`FAILED`/`CANCELLED` | NOTIFICATION.STATUS |
| templateId | Long | N | | NOTIFICATION.TEMPLATE_ID |
| sentAt | String | Y | ISO-8601 UTC | NOTIFICATION.SENT_AT |
| createdAt | String | N | ISO-8601 UTC | NOTIFICATION.CREATED_AT |
| canResend | Boolean | N | **지금 재발송할 수 있는 건인가** — 서버가 판정한다(화면이 `status` 로 다시 계산하지 않는다). 조건은 [재발송 가능 조건](#재발송-가능-조건) | 계산: `Notification.canResend(existingAccountIds, stateChangedIds)` |

**Error Responses**:

| 상태 | errorCode | 조건 |
|---|---|---|
| 401 | UNAUTHORIZED | 토큰 없음/만료 |
| 400 | INVALID_INPUT | `offset` 이 0 미만이거나 `limit` 이 1 미만 또는 100 초과, 또는 `ids` 가 100개 초과, 또는 `eventType`·`status` 가 모르는 값 |
| 403 | FORBIDDEN | 로그인은 됐지만 `SYSTEM_ROLE = ADMIN`(캡틴)이 아님 — `@RequireAdmin` |

**결정 — `recipientValue` 마스킹 예외는 두지 않는다.** 운영진이 특정 회원 문의 대응 시 이메일 원문
대조가 필요해질 수 있다는 점은 알아두되, 이번 구현에서는 고려하지 않는다 — 필요해지면 별도 스펙에서
"본인 확인 후 원문 조회" 같은 형태로 다룬다.

> **기획과 다른 곳 — 수신 주소는 서버가 가린 채로 유지한다.** 기획 PRD(ST-032)와 POL-0009·POL-0007 은 「서버는 전체
> 주소를 내려주고 가리는 일은 화면이 한다」고 적었다. 이 스펙은 따르지 않는다 — [AGENT.md](../../AGENT.md) 가
> 응답에 개인정보 평문을 싣지 않도록 정하고, 유저 목록도 원본은 별도 「보기」 API + 감사 로그로만 연다
> ([admin-users](../admin-users/spec.md)). 그래서 이 화면에는 줄별 펼침이 없다. 기획과 합의가 필요한 사항이다
> ([docs/share](../../docs/share/2026-10-11-notification-resend.md)).

### `POST /api/admin/notifications/resend`

- **인증**: 필요 — `@RequireAdmin` (캡틴만)
- **설명**: 운영자가 고른 실패 건을 다시 보낸다. 고른 행을 **그 행 그대로** `FAILED` → `PENDING` 으로 되돌리고,
  이후 발송은 기존 폴링이 집어가서 기존 경로대로 한다. **새 행을 만들지 않는다** — 알림 하나에 줄 하나다
  ([POL-0009](../../01-planning/_registry/policies/POL-0009-notification.md) 「시도 이력을 남기지 않는다」)
- **접수까지만 응답한다**: 이 호출은 발송하지 않고 대기열에 넣는다. 보냈다는 뜻이 아니다. 끝(`SENT`·`FAILED`)은
  [`GET /api/admin/notifications?ids=`](#get-apiadminnotifications) 로 따로 쫓는다
- **경로 이름**: 기획 PRD(ST-032)가 정한 이름을 따른다 — 한 건도 묶음도 같은 경로
- **한 줄을 고쳐 쓰는 대가**: 재발송하면 `ERROR_TYPE` 이 비워져 **이전 실패 원인이 사라진다.** 다시 실패하면 그 새 원인이
  남는다. 시도 이력은 남기지 않기로 한 기획이다 (몇 번 만에 나갔는지는 운영자가 할 일을 바꾸지 않는다)

**Request Body**

```json
{ "ids": [41, 37] }
```

| 필드 | 타입 | 필수 | 설명 |
|---|---|---|---|
| ids | Long[] | O | 다시 보낼 `FAILED` 행의 ID. **1~100건.** 중복 ID 는 하나로 센다. 거른 실패 건이 100건을 넘으면 화면이 100건씩 나눠 부른다 |

**처리** — 줄마다 가려서 되돌린다 (부분 성공)

[디스코드 일괄 출석](../discord-attendance/spec.md#api--출석-일괄-등록)과 같은 방식이다 — 한 줄이 안 된다고 나머지를
막지 않고, 안 된 줄은 이유와 함께 돌려준다. 재발송은 줄마다 처리 가능 여부가 달라서(탈퇴한 회원, 그 사이 다른
캡틴이 먼저 누름) 하나 때문에 100건이 모두 거부되면 운영자가 어느 줄이 문제인지 알 수 없다.

1. `ids` 를 오름차순으로 `SELECT … FOR UPDATE` 로 잠그고 읽는다(`NotificationRepository.findByIdForUpdate` 와 같은 이유 —
   폴링이 같은 행을 클레임하거나 다른 캡틴이 같은 건을 누르는 중이면 끝날 때까지 기다린 뒤 최신 상태를 읽는다. 순서를
   고정해 교착을 피한다 — [study-meeting](../study-meeting/spec.md) 의 잠금 순서와 같은 이유). 없는 ID 가 하나라도 있으면
   **아무것도 바꾸지 않고** 404.
2. 줄마다 [재발송 가능 조건](#재발송-가능-조건)을 본다.
   - 만족하면 `Notification.resend()` 를 부른다 → `accepted`.
   - 아니면 그대로 두고 이유를 붙여 → `skipped`.
3. `resend()` 가 하는 일
   - `STATUS`: `FAILED` → `PENDING`
   - `ERROR_TYPE`·`LOCKED_AT` 을 비운다. `SENT_AT` 은 원래 비어 있다. `SCHEDULED_AT` 은 건드리지 않는다(즉시 발송이라 `null`)
   - `RECIPIENT_*`·`TEMPLATE_ID`·`PAYLOAD` 는 **그대로 쓴다** — 발송 시점 스냅샷이다(닉네임·이메일을 다시 조회하지 않는다)
4. 한 트랜잭션으로 커밋한다. SES 호출은 이 요청 안에서 하지 않는다.

**동시성**: 두 캡틴이 같은 건을 동시에 눌러도 먼저 잠근 쪽이 `PENDING` 으로 바꾸고, 뒤에 온 쪽은 잠금이 풀린 뒤
`PENDING` 인 행을 읽어 그 줄을 `skipped`(`NOT_FAILED`)로 돌려준다. 같은 줄이 두 번 나가지 않는다. 별도 유니크 제약이
필요 없다.

**Response — 202 Accepted**

```json
{
  "accepted": [41, 37],
  "skipped": [
    { "id": 52, "reason": "NOT_FAILED" },
    { "id": 60, "reason": "RECIPIENT_GONE" }
  ]
}
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|---|---|---|---|---|
| accepted | Long[] | N | `PENDING` 으로 되돌려 다시 보내기로 **접수한** 행의 ID. 비어 있을 수 있다. 끝(`SENT`·`FAILED`)을 쫓을 때 [`GET ?ids=`](#get-apiadminnotifications) 에 그대로 넘긴다 | NOTIFICATION.ID |
| skipped | Object[] | N | 접수하지 않은 행. 비어 있을 수 있다 | |
| skipped[].id | Long | N | 요청한 ID | NOTIFICATION.ID |
| skipped[].reason | String | N | `NOT_FAILED` — 실패가 아니다(이미 다시 보냈거나 지금 진행 중이거나 이미 나갔거나 탈퇴로 취소됨). `RECIPIENT_GONE` — 수신 회원이 탈퇴해 주소가 지워졌다. `STATE_CHANGED` — 행사 · 신청 상태가 바뀌었거나 스터디 신청 알림의 현재 담당자·권한·연결 상태가 바뀌어 다시 보낼 수 없다 | 계산: [재발송 가능 조건](#재발송-가능-조건) |

전부 `skipped` 여도, `accepted` 가 비어도 **202** 다 — 호출은 정상이고 다시 보낼 대상이 없을 뿐이다. 화면은
`accepted` 가 비었으면 추적하지 않고 `skipped` 를 안내한다.

**Error Responses**

| 상태 | errorCode | 조건 |
|---|---|---|
| 400 | INVALID_INPUT | `ids` 가 비었거나 100건 초과, 또는 null 원소 |
| 401 | UNAUTHORIZED | 토큰 없음/만료 |
| 403 | FORBIDDEN | 캡틴이 아님 — `@RequireAdmin` |
| 404 | NOT_FOUND | 없는 ID 가 하나라도 있음 (이 경우 아무것도 바뀌지 않는다) |

> 새 `ErrorCode` 는 필요 없다. 줄마다 못 보내는 이유는 오류가 아니라 응답의 `skipped[].reason` 으로 준다.

#### 전체 재발송 — 화면이 id 를 모으는 법

기획의 「전체 재발송」(상태를 「실패」로 거른 목록)은 이 API 에 **`ids` 로만** 요청한다 — 조건을 본문으로 받지 않는다
(기획 PRD 의 API 표가 `ids[]` 이다). 화면은 같은 조건으로 [`GET /api/admin/notifications?status=FAILED&limit=100`](#get-apiadminnotifications)
을 불러 id 를 모은다. 거른 건수가 100을 넘으면 다음 `offset` 으로 이어서 모으고 100건씩 나눠 이 API 를 부른다.

- **모은 뒤에** 다른 캡틴이 일부를 먼저 다시 보냈다면 그 줄은 `skipped` 로 돌아올 뿐 요청 전체는 막히지 않는다.
- **모으는 사이에** 다른 캡틴이 앞쪽을 다시 보내면 그 줄들이 「실패」 목록에서 빠져 뒤쪽이 앞으로 당겨지고, `offset` 이 가리키는 자리가
  어긋나 **뒤쪽을 건너뛴다**(예: 200건 중 앞 100건을 읽은 뒤 다른 캡틴이 그 100건을 보내면 `offset=100` 은 빈 목록이다).
  그래서 한 번 훑고 끝내지 않는다 — **중복을 없애며 모으고, 새 ID 가 더 나오지 않을 때까지 처음부터 다시 훑는다**(최대 5회).
  한 번에 읽은 한 페이지는 어긋날 수 없으므로 페이지가 하나뿐이면 다시 훑지 않는다.

#### 재발송 가능 조건

`canResend = true` 는 아래를 **모두** 만족할 때다. 판정은 엔티티 메서드 하나(`Notification.canResend`)가
하고, 목록 응답의 `canResend` 와 재발송 판정(위 처리 2)이 **같은 메서드에 같은 쿼리로 센 재료**를 넘긴다.

| 조건 | 재료 | 이유 |
|---|---|---|
| `STATUS = FAILED` | 행 자신 | 시도했다가 실패한 건만. `PENDING`·`PROCESSING`·`SENT` 는 같은 메일이 두 번 가고, `CANCELLED`(탈퇴로 취소)는 보낼 이유가 없다. 아니면 `skipped.reason = NOT_FAILED` |
| 수신 계정이 **남아 있다** | `RECIPIENT_USER_ID` 가 `null` 이거나 `ACCOUNT` 에 그 ID 가 있다 | 탈퇴한 회원의 `RECIPIENT_VALUE` 는 이미 비식별(마스킹)돼 있어 보낼 주소가 없다. 아니면 `skipped.reason = RECIPIENT_GONE` |
| 행사 메일이면 그 메일을 만든 **상태가 지금도 그대로**다 | 신청(`REFERENCE_ID` 또는 `EVENT_MAIL_RECIPIENT.REGISTRATION_ID`) · 행사 상태 — `ClubEventNotificationStates` 가 한 페이지의 행사 조건 행만 ID 묶음으로 읽는다 | 참가 확정 메일이 실패한 뒤 취소한 크루에게 확정 안내 · 링크가 다시 가지 않게. 조건별 표는 [event-mail 「재발송 가능 조건」](../event-mail/spec.md#재발송-가능-조건-행사-메일). 아니면 `skipped.reason = STATE_CHANGED` (계정 검사가 먼저) |

- `ERROR_TYPE` 으로는 거르지 않는다. `INVALID_RECIPIENT`·`TEMPLATE_MISSING` 이면 다시 보내도 실패할 수 있지만,
  그 판단은 운영자 몫이고 서버가 막지 않는다 — 막으면 「왜 못 누르는지」를 화면이 설명해야 한다
- 다시 보낸 행이 또 실패하면 그 행은 다시 `canResend=true` 다 — 같은 줄이므로 횟수 제한이 없다
- 화면은 `status` 로 다시 판정하지 않고 `canResend` 를 그린다. 이 필드가 `true` 인 줄에만 재발송을 세운다

### 프론트엔드 사용처

- 알림 템플릿 목록·추가·수정·삭제: `frontend/apps/back-office-front/src/app/notification-templates/` ·
  `frontend/apps/back-office-front/src/features/notification-templates/queries.ts` →
  `GET`·`POST /api/admin/notification-templates`, `PUT`·`DELETE /api/admin/notification-templates/{id}`
  - `frontend/packages/mock/src/msw/handlers/notification-templates.ts` (MSW)
- 발송 이력 화면(구현완료 2026-10-16): [PRD (ST-032)](../../01-planning/stories/notification-history/PRD.md)
  - 사이드바는 「알림」 **한 메뉴**이고 그 안에서 「알림 템플릿」·「발송 이력」 **두 탭**으로 가른다(기획 PRD·playground 와 같은 모양).
    발송 이력은 `/notifications`, 템플릿은 기존 `/notification-templates` 를 유지한다
  - `frontend/apps/back-office-front/src/app/notifications/page.tsx` (필터·페이지는 URL 쿼리 — `useUrlState`)
  - `frontend/apps/back-office-front/src/features/notifications/queries.ts` → `GET /api/admin/notifications`, `POST /api/admin/notifications/resend`
  - `frontend/packages/mock/src/msw/handlers/notifications.ts` (MSW)
  - 화면은 `canResend` 가 `true` 인 줄에만 재발송 아이콘을 세운다. 상태 문자열로 다시 계산하지 않는다
  - 한 줄 재발송은 묻지 않고, **실패만 거른 목록**에서만 「전체 재발송」이 서며 건수를 적은 확인 창으로 다시 묻는다.
    전체 재발송은 같은 조건으로 `GET ?status=FAILED&limit=100` 을 읽어 ID 를 모은 뒤 100건씩 `POST` 한다
  - 접수한 줄의 끝은 2초 주기로 `GET ?ids=` 로 쫓고 2분에서 포기한다. 포기하면 아무 말도 하지 않는다. 끝나면 토스트 한 번
  - **요청마다 제한 시간(15초)이 있다.** 응답이 오지 않으면 끊고 실패로 본다 — 걸린 요청이 줄의 로딩 표시와 「전체 재발송」 비활성을
    붙잡지 않게. 끝 추적은 요청마다 남은 포기 시간 안에서만 기다린다. 접수 요청이 제한 시간에 걸려도 다시 시도는 안전하다(서버가
    이미 접수한 줄은 `NOT_FAILED` 로 건너뛴다)
  - **로그인 만료(401)는 앱 공통 처리**(세션 정리 · 로그인 화면)로 간다. 재발송 흐름은 react-query 를 거치지 않아 공통 처리를 직접
    부른다. 401 이면 「다시 시도」를 띄우지 않고, 끝 추적도 더 쫓지 않는다(같은 401 이 반복될 뿐이다)
  - **시각은 줄마다 약칭 없이 시각만** 적고(24시간제, 운영자 프로필 시간대), 어느 시간대 기준인지는 **표 위에 한 번만** 밝힌다
    (POL-0006). 재발송 뒤 바꿔 둔 캐시는 오래된 것으로 표시해, 다음에 필터·페이지를 바꿔 읽을 때 서버에서 다시 읽는다
  - **거르는 조건에서 벗어난 줄을 그 자리에서 치우지 않는다** (기획 PRD). 접수·완료 때 목록을 다시 읽지 않고 화면이 가진 목록의 그
    줄만 상태를 바꾼다 — 「실패」로 거른 목록에서도 줄이 남고, 다음에 필터·페이지를 바꿔 새로 읽을 때 빠진다.
    `skipped` 로 돌아온 줄은 `GET ?ids=` 로 서버의 지금 모습을 읽어 맞춘다
  - 요청이 서버에 닿지 못하면(한 건도 나가지 않음) 오류 토스트에 「다시 시도」를 띄운다. 묶음이면 나가지 못한 줄만 다시 보낸다

## 웰컴메일 콘텐츠

- 트리거: `USER_REGISTERED`, 채널: `EMAIL`, 발송 시점: 즉시(`scheduled_at = NULL`)
- 제목: `[StudyClub] 회원가입을 환영합니다` (V38, 제목 규칙은 [메일 템플릿 README §제목 규칙](../../docs/mail-templates/README.md#제목-규칙))
- 본문은 알림 이벤트 카탈로그 문서의 초안을 그대로 쓰되, **`{{name}}` 을 `{{nickname}}` 으로 바꾼다** — 이 서비스는 실명(`NAME`) 컬럼을 두지 않기로 이미 결정했고([user-onboarding/spec.md](../user-onboarding/spec.md)), 화면에 보여줄 이름은 `ACCOUNT.NICKNAME` 하나뿐이다.
- 마케팅 수신 동의 여부와 무관하게 발송 — 가입 완료를 알리는 트랜잭션 메일이라 `ACCOUNT_CONSENT.MARKETING` 을 확인하지 않는다(이벤트 카탈로그 문서의 코멘트로 이미 확정: 홍보 문구를 최소화하고 정보 안내용으로 유지).

```
안녕하세요, {{nickname}}님.

StudyClub 회원가입이 완료되었습니다.
가입을 환영합니다!

StudyClub 바로가기

이 메일은 회원님의 가입 요청에 따라 가입 완료 사실을 안내하기 위해 발송되었습니다.

직접 가입하지 않으셨거나 계정 관련 문의가 있다면 support@studyclub.life으로 연락해 주세요.

감사합니다.
StudyClub 드림
```

렌더링은 `{{nickname}}` 문자열 치환 하나뿐이라 별도 템플릿 엔진 라이브러리 없이 `String.replace` 로
충분하다고 본다. 두 번째 이벤트(변수 여러 개·조건부 문구)가 생기면 그때 라이브러리 도입을 재검토한다.

> 위 텍스트는 V14 시딩 본문이다. **V38 부터 본문은 HTML 시안**([user-registered-email.html](../../frontend/apps/playground/src/proto/mail/templates/user-registered-email.html))이다 —
> 문구는 같고 표 레이아웃·버튼·링크가 붙었다. 제목은 그대로다.

### 본문 형식 — HTML + 텍스트 대체본

본문이 HTML 인지는 **별도 컬럼 없이 본문으로 정한다**: 앞 공백을 빼고 `<` 로 시작하면 HTML(`MailBody.isHtml`).
렌더러·발송기·백오피스 상세·playground 미리보기가 모두 이 규칙 하나를 쓴다.

| | 텍스트 본문 | HTML 본문 |
|---|---|---|
| 치환 값 | 그대로 끼운다 | `& < > " '` 를 HTML 이스케이프해서 끼운다 — 닉네임은 문자 제한이 없어 `<a href=…>` 가 링크가 될 수 있다 |
| SES `Body` | `text` 만 | `html`(렌더 결과) + `text`(대체본) — multipart/alternative 로 나간다 |
| 백오피스 상세 | `<pre>` | `sandbox=""` iframe(`srcdoc`) — 스크립트·폼·이동 차단 |

- 제목(SUBJECT)은 태그로 시작하지 않으므로 항상 텍스트 규칙(이스케이프 없음)이다 — 메일 헤더라 HTML 로 해석되지 않는다
- **텍스트 대체본은 HTML 에서 자동 생성**한다(`MailBody.toPlainText`). `BODY_TEXT` 컬럼을 두면 운영자가 두 벌을 맞춰야 하고,
  어긋나면 받는 메일함마다 내용이 달라진다. 규칙: `<head>`·`<style>`·`<script>`·주석 제거 → `<a href="U">L</a>` 는 `L (U)`
  (글자가 주소와 같거나 `mailto:` 주소면 글자만) → `<br>`·블록 끝(`p div h1-6 li tr table`)은 줄바꿈 → 나머지 태그 제거 →
  엔티티 해제 → 줄마다 공백 정리, 빈 줄은 하나로. 외부 파서 의존성 없이 정규식이다 — 템플릿이 복잡해져 대체본이 읽기 어려워지면 파서로 바꾼다
- `MailClient.send(category, to, subject, body)` 시그니처는 그대로다. 형식 판단은 발송기 안에서 한다

## 메일 발송 자격증명 (환경 설정)

SES 자격증명·발신 도메인은 notification 모듈의 `src/main/resources/notification.yml` 에
`mail` 하위로 **용도별 5개 카테고리**를 미리 정의해
두고, 값은 전부 env var 로 주입한다(PUBLIC 레포 — 레포에 평문 금지, [AGENT.md](../../AGENT.md)):

```yaml
mail:
  auth:
    configuration-set-name: ${MAIL_AUTH_CONFIGURATION_SET_NAME:}
    region: ${MAIL_AUTH_REGION:}
    sub-domain: ${MAIL_AUTH_SUB_DOMAIN:}
    from-address: ${MAIL_AUTH_FROM_ADDRESS:}
    access-key-id: ${MAIL_AUTH_ACCESS_KEY_ID:}
    secret-access-key: ${MAIL_AUTH_SECRET_ACCESS_KEY:}
    reply-to-address: ${MAIL_AUTH_REPLY_TO_ADDRESS:}
  news:
    configuration-set-name: ${MAIL_NEWS_CONFIGURATION_SET_NAME:}
    region: ${MAIL_NEWS_REGION:}
    sub-domain: ${MAIL_NEWS_SUB_DOMAIN:}
    from-address: ${MAIL_NEWS_FROM_ADDRESS:}
    access-key-id: ${MAIL_NEWS_ACCESS_KEY_ID:}
    secret-access-key: ${MAIL_NEWS_SECRET_ACCESS_KEY:}
    reply-to-address: ${MAIL_NEWS_REPLY_TO_ADDRESS:}
  notify:
    configuration-set-name: ${MAIL_NOTIFY_CONFIGURATION_SET_NAME:}
    region: ${MAIL_NOTIFY_REGION:}
    sub-domain: ${MAIL_NOTIFY_SUB_DOMAIN:}
    from-address: ${MAIL_NOTIFY_FROM_ADDRESS:}
    access-key-id: ${MAIL_NOTIFY_ACCESS_KEY_ID:}
    secret-access-key: ${MAIL_NOTIFY_SECRET_ACCESS_KEY:}
    reply-to-address: ${MAIL_NOTIFY_REPLY_TO_ADDRESS:}
  order:
    configuration-set-name: ${MAIL_ORDER_CONFIGURATION_SET_NAME:}
    region: ${MAIL_ORDER_REGION:}
    sub-domain: ${MAIL_ORDER_SUB_DOMAIN:}
    from-address: ${MAIL_ORDER_FROM_ADDRESS:}
    access-key-id: ${MAIL_ORDER_ACCESS_KEY_ID:}
    secret-access-key: ${MAIL_ORDER_SECRET_ACCESS_KEY:}
    reply-to-address: ${MAIL_ORDER_REPLY_TO_ADDRESS:}
  cs:
    configuration-set-name: ${MAIL_CS_CONFIGURATION_SET_NAME:}
    region: ${MAIL_CS_REGION:}
    sub-domain: ${MAIL_CS_SUB_DOMAIN:}
    from-address: ${MAIL_CS_FROM_ADDRESS:}
    access-key-id: ${MAIL_CS_ACCESS_KEY_ID:}
    secret-access-key: ${MAIL_CS_SECRET_ACCESS_KEY:}
    reply-to-address: ${MAIL_CS_REPLY_TO_ADDRESS:}
```

- 카테고리별로 `region` · `sub-domain`(예: `notify.studyclub.life`) · `from-address` · SES
  발송용 `access-key-id`/`secret-access-key` 를 따로 둔다 — 카테고리마다 다른 AWS 리전·발신
  서브도메인·IAM 자격증명을 쓸 수 있게 하기 위해서다(**결정 — 리전도 카테고리마다 달라질 수 있게
  설계**. 공통값 하나로 묶지 않는다). 값은 기존 `google.client-secret: ${GOOGLE_CLIENT_SECRET:}` 과
  같은 방식으로 env var 참조만 남기고 커밋하지 않는다.
- **이번 구현이 실제로 쓰는 건 `mail.notify.*` 뿐이다.** 웰컴메일은 "알림(notify)" 카테고리로 분류한다.
  `auth`/`news`/`order`/`cs` 는 값도, 이걸 읽는 코드도 이번 PR 에는 없다 — 나중에 다른 발송 기능(가입
  인증메일, 뉴스레터, 주문, CS)이 생겼을 때 같은 스키마를 그대로 재사용하기 위해 이름만 먼저 정의해
  두는 것이다. `SesEmailSender` 는 `mail.notify.region`/`access-key-id`/`secret-access-key` 로 SES
  클라이언트를 구성하고 `mail.notify.from-address` 로 발신한다.
- SES 발신 도메인의 실제 인증(DKIM 등록 등)은 AWS 콘솔에서 하는 운영 작업이라 이 스펙 범위 밖이다 —
  구현 전에 `mail.notify.sub-domain` 이 SES 에서 인증 완료된 상태여야 한다.
- **결정 — 로컬 개발 환경도 별도 목킹 없이 실제 SES 로 발송한다.** `mail.notify.*` 환경변수가 제대로
  채워져 있으면(로컬이든 운영이든) 그대로 SES 를 호출한다. 값이 비어 있으면(로컬에 `.env` 를 안 채운
  경우 등) SES 호출 시점에 에러가 나고 그 `NOTIFICATION` 행은 `FAILED` 로 남는 것으로 충분하다 — 이걸
  막으려는 별도 no-op/모킹 모드는 만들지 않는다.
- AWS SDK(SES) 의존성 추가는 [AGENT.md](../../AGENT.md) 의 "외부 라이브러리 임의 추가 금지 — 합의
  필수" 대상 — 구현 PR 리뷰에서 확인한다.

API의 `application.yml`은 `spring.config.import: classpath:notification.yml`로 모듈 설정을 읽는다.
`notification.polling.*` 기본값도 같은 파일에서 관리한다. 로컬의 실제 값은
`spring.config.additional-location`으로 읽는 외부 `secrets/application-local.yml`에서 덮어쓴다.

### SES configuration set

`mail.{category}.configuration-set-name`으로 카테고리별 구성 세트 이름을 지정한다.
값이 있으면 SES `SendEmail` 요청의 `ConfigurationSetName`에 전달한다.
미설정·빈 문자열·공백만 있는 값은 요청에서 생략하여 SES 발신 identity의 기본 설정을 따른다.
구성 세트 생성과 이벤트 수집 대상 설정은 인프라에서 관리한다.
참고: [SES SendEmail](https://docs.aws.amazon.com/ses/latest/APIReference/API_SendEmail.html).

## 실패 시 동작

`AFTER_COMMIT` 리스너 안에서 `NOTIFICATION` INSERT 가 실패하면(예: 그 순간 DB 커넥션 문제):

- 생성 서비스는 `REQUIRES_NEW` 로 새 트랜잭션을 연다. 기본 `REQUIRED` 는 AFTER_COMMIT 에 남은 기존 자원에 참여해 INSERT 가 커밋되지 않을 수 있다.
- ACCOUNT 트랜잭션은 이미 커밋된 뒤라 롤백되지 않는다 — 회원가입 자체는 그대로 성공한다.
- `@TransactionalEventListener(AFTER_COMMIT)` 는 커밋 성공 후 `afterCompletion` 경로에서 실행된다. 일반 `TransactionSynchronization.afterCommit()` 과는 다르며, 리스너 예외는 호출자에게 전파되지 않는다. 구현은 수신자 정보가 포함될 수 있는 예외 전문 대신 계정 ID와 예외 종류만 로그로 남긴다.
- 이 경우 그 회원은 **웰컴메일을 영영 못 받는다** — `NOTIFICATION` 행 자체가 안 생겼으니 폴링도, 나중에 만들 재시도 버튼도 대상을 못 찾는다.

이 위험은 알림 설계 문서가 `BEFORE_COMMIT` 으로 막으려던 바로 그 문제이지만, 위에서 설명했듯 이미
`AFTER_COMMIT` 이 확정·배포돼 있어 이번 스펙에서는 되돌리지 않는다.

**결정 — 이 유실 위험은 MVP 로 받아들인다.** 웰컴메일은 "못 받아도 서비스 이용에 지장 없는" 안내성
메일이고, 이 실패 창구를 없애려면 다시 `BEFORE_COMMIT`(또는 아웃박스를 진짜로 원자적으로 만드는 다른
방법)으로 돌아가야 하는데 그건 이미 배포된 온보딩 쪽 결정을 건드리는 별도 작업이다. 실패를 감지하는
운영 알림도 별도로 만들지 않는다(알림 설계 문서에서 이미 검토 후 안 붙이기로 확정한 것과 같은 결).

## 이번 스펙에서 뺀 것

알림 설계 문서(§1 이미 정해진 내용)에 있지만 이번 구현에는 없는 것과 이유:

| 뺀 것 | 이유 |
|---|---|
| `ORIGIN`/`ROOT_NOTIFICATION_ID`/`FINAL_STATUS`/`RETRY_COUNT`/`TRIGGERED_BY_ADMIN_ID` 컬럼 | 재시도 체인·시도 이력을 두지 않는다 — 수동 재발송(2026-10-11)은 같은 행을 `PENDING` 으로 되돌릴 뿐이라 컬럼이 필요 없다([POL-0009](../../01-planning/_registry/policies/POL-0009-notification.md) 「시도 이력을 남기지 않는다」). 자동 재시도는 "웰컴메일은 자동 재시도 없이, 필요하면 MVP 이후 추가"(알림 설계 이슈 코멘트) 그대로 뺀다 |
| `NotificationSender` 전략 인터페이스 | 지금 구현체가 `SesEmailSender` 하나뿐이라 인터페이스를 두면 과잉 추상화([ddd-guide.md](../../docs/backend-development-guide/ddd-guide.md) 안티패턴 참고). 디스코드 발송기가 실제로 추가될 때 도입 |
| 디스코드 채널 | "지금은 메일만, 추후 고려"(코멘트) |
| FR-05 묶어 보내기(다이제스트) | 웰컴메일은 수신자가 매번 다른 개인이라 그룹 크기가 항상 1 — 적용 대상 자체가 없다 |
| 참가자 수신설정 화면 | 웰컴메일은 수신거부 대상이 아닌 안내 메일 — 별도 스펙 |
| 회원 탈퇴 조건 | 이벤트 신설이 필요해 별도 작업 (PRD ST-030 완료 기준 4). 같은 조건에 템플릿 여럿은 2026-10-30 갱신으로 포함했다 |
| 자동 재시도 · 재발송 취소 · 실패 사유 상세 화면 | 재발송은 운영자가 고른 건만 한 번씩 되돌린다. 자동 재시도·취소는 없고, `ERROR_TYPE` 은 응답에 내지 않는다 |
| 자동 재수집형 실패 알림(디스코드 운영 알림 등) | 알림 설계 문서에서도 검토 후 안 붙이기로 확정 |

## 미확정

웰컴메일 스펙(2026-09)의 [NEEDS CLARIFICATION] 은 모두 확정했다. 각 섹션의 "결정 —" 문단 참고.

2026-10-11 발송 이력 FE·재발송 추가로 남은 것:

- **수신 주소 표기 — 개발 리뷰 합의, 기획 확인만 남음.** 기획 PRD(ST-032)·POL-0009 는 서버가 전체 주소를 내리라고 하고, 이 스펙은
  가린 값을 유지한다. 스펙 리뷰(PR #245)에서 가린 값 유지·줄별 펼침 미제공으로 합의했다. 운영자가 알림의 수신 회원을 알아야
  하는 경우는 필요해질 때 별도 스펙(「보기」 API + 감사 로그)으로 다룬다. 기획 문서가 아직 전체 주소 기준이라 기획의 수정이 필요하다
  ([docs/share](../../docs/share/2026-10-11-notification-resend.md))
- **발송 이력 PRD 의 문장 하나** — "재발송은 새 건을 만든다"가 "그 줄을 되돌린다"(POL-0009)와 모순이다. 기획이 고친다

## 퍼널·계측

해당 없음 — 운영자가 문구를 관리하는 백오피스 기능이라 사용자 퍼널과 이벤트를 바꾸지 않는다.

## 한계 / 후속

- **MVP 이후 — 동시 재발송 중 전체 실패 건 수집 누락 방지** ([PR #268 리뷰 합의](https://github.com/StudyClub-PlusPlus/studyclub-engineering/pull/268#discussion_r4317681873)). 현재 FE는 실패 목록을 `offset` 기반으로 100건씩 조회해 재발송 가능한 ID를 모으고, 중복을 제거하며 새 ID가 나오지 않을 때까지 최대 5회 처음부터 다시 훑는다. 다른 운영자가 수집 도중 계속 재발송하면 `FAILED` 목록이 줄어들어 아직 읽지 않은 항목이 앞으로 당겨지므로, 이 보완으로도 일부 대상이 누락될 수 있다. 누락된 건은 실패 목록에 남아 있어 전체 재발송을 한 번 더 실행하면 다시 수집할 수 있다. MVP에서는 이 한계를 수용하고, 이후 **커서 페이지네이션 또는 서버 조건 기반 재발송** 등 BE 변경으로 누락을 방지하는 방식을 PRD와 함께 협의한다. 구체적인 API 계약과 대상 범위는 후속 작업에서 확정한다.
- 나머지 5개 알림 이벤트(모집 시작·마감임박·신청접수·승인/거절·세션리마인드·출석경고), 디스코드 채널, 자동/수동 재시도, 묶어 보내기, 참가자 수신설정 화면 — 전부 별도 스펙.
- 백오피스 **조회**(템플릿 목록·발송 이력), **실패 건 재발송**, **템플릿 추가·수정·삭제**, **같은 조건에 템플릿 여럿**은 이번 스펙에 포함하지만, 회원 탈퇴 조건은 별도 작업.
- **같은 조건에 템플릿 여럿(2026-10-30)에서 정한 것과 남긴 것**
  - 팬아웃: 웰컴메일은 `REQUIRES_NEW` 한 트랜잭션에서 템플릿 수만큼 행을 만든다(0개면 에러 로그만). 스터디 공지는 공지 트랜잭션 안에서 수신자 × 템플릿으로 행을 만든다(0개면 지금처럼 예외로 공지 전체 롤백 — 「지운 뒤의 동작」 표). 재발송은 행 단위, 탈퇴 비식별화·`CANCELLED` 전이는 그 수신자·보낸 사람의 모든 행에 적용되므로 N행에서도 그대로다.
  - 공지별 메일 건수는 **받는 사람 수 기준**을 유지한다 — [study-notice 스펙](../study-notice/spec.md). 행 수로 세면 템플릿 수만큼 부풀기 때문이다.
  - 같은 조건·같은 제목의 중복은 막지 않는다. 같은 문구를 둘 두면 같은 메일이 두 통 나간다 — 운영 규칙으로 다룬다([share 10-29](../../docs/share/2026-10-29-notification-template-ops-rules.md)).
  - 발송 이력에서 같은 수신자의 N행은 `templateId` 로만 구분된다. 템플릿 제목을 함께 내려주는 것은 후속.
  - 폴링은 한 번에 100건이라 팬아웃으로 행이 늘면 사이클이 더 걸릴 수 있다(밀린 행은 다음 폴링에서 이어서 나가므로 유실은 없다).
  - 공지 한 번의 INSERT 는 받는 사람(최대 500) × 템플릿 수만큼이고, ID 가 `IDENTITY` 라 JDBC 배치 없이 행마다 나간다. 템플릿이 늘면 그 요청의 트랜잭션이 그만큼 길어진다.
  - **마이그레이션 V50 의 롤아웃**: (1) 롤링 배포 중 옛 인스턴스가 한 조건에 템플릿이 둘일 때 `Optional` 조회를 하면 예외가 나므로(웰컴은 삼켜져 메일이 안 가고, 공지는 롤백) 배포가 끝나기 전에는 같은 조건에 둘째 템플릿을 추가하지 않는다. (2) 둘째 템플릿이 생긴 뒤에는 유니크 제약을 다시 걸 수 없어 되돌릴 수 없다. (3) stage 는 Flyway 가 꺼져 있어 손으로 한 번 실행하는데, Hibernate `update` 가 `@Index` 를 먼저 만들었을 수 있으니 `SHOW INDEX` 로 보고 `idx_notification_template_event_channel` 이 있으면 `DROP INDEX uk_notification_template_event_channel` 만 실행한다 ([tasks T075](./tasks.md)).
- 재발송은 **누가 언제 눌렀는지 남기지 않는다** — 같은 행을 되돌리므로 남길 자리가 없고(`ADMIN_AUDIT_LOG` 는 계정 대상), 시도 이력을 남기지 않는 것이 기획이다. 필요해지면 별도 스펙.
- 이 스펙 이후 두 번째 이벤트를 구현할 때 `NotificationSender` 전략 패턴·`RecipientResolver` 도입, 그리고 `notification` 모듈이 아직 `domain` 에 직접 의존하는 부분(진짜 서버 분리 시 끊어야 할 지점)을 재검토한다(알림 설계 문서 참고).
- **스케줄러 중복 실행 방지 — `@Lock` vs `ShedLock`(리뷰 코멘트, PR #82).** 지금은 `NotificationRepository.findByIdForUpdate`(`@Lock(PESSIMISTIC_WRITE)`)로 `markSent`/`markFailed`의 확인·갱신만 원자적으로 묶어 데이터 정합성을 지킨다. 이건 "같은 행을 두 서버가 동시에 잘못 덮어쓰지 않는다"는 보장이지, "같은 스케줄 작업 자체를 한 서버만 실행한다"는 보장은 아니다 — 서버가 여러 대면 `@Scheduled` 폴링이 인스턴스마다 독립적으로 돈다. 서버가 실제로 여러 대가 될 때 어느 쪽으로 갈지는 그때의 요구사항에 달려 있다: 메일량이 늘어 여러 서버가 나눠 처리하는 게 유리하면 지금의 `@Lock` 방식을 그대로 확장하고, 메일량은 적지만 운영을 단순화하고 중복 실행 자체를 막는 게 더 중요해지면 `ShedLock` 같은 분산 락으로 스케줄러를 아예 한 인스턴스만 돌게 한다.

### 발신 주소·답장 주소 (2026-10-29)

- `from-address` 는 표시 이름을 붙일 수 있다 — `StudyClub <no_reply@notify.studyclub.life>`. stage 는 `StudyClub Stage` 로 받는 쪽에서 구분된다
- 발신 도메인은 `notify.studyclub.life`(본문 링크·사이트와 같은 도메인). 애플 비공개 릴레이로 가려면 이 도메인과 봉투 도메인(`bounce.notify.studyclub.life`)이 Apple Developer Email Sources 에 등록돼 있어야 한다 — [auth-apple-login](../auth-apple-login/spec.md)
- `reply-to-address` 가 있으면 SES `ReplyToAddresses` 로 싣는다. 비우면 싣지 않는다. 값은 받는 사람이 실제로 열어 보는 주소만

## 스터디 신청 알림 (2026-11-26)

- 조건 `STUDY_APPLICATION_RECEIVED`, 채널 EMAIL. 목록·템플릿 관리의 표시 이름은 **스터디 신청 알림**이다.
- 현재 담당 캡틴의 새 신청 알림이다. 생성 시점의 `OWNER_CAPTAIN_ID` 와 이메일을 수신자로 저장한다. `REFERENCE_ID = STUDY_APPLICATION.ID`, payload는 `{studyTitle, applicationsUrl}` 이다. 신청자 개인정보는 넣지 않는다.
- `StudyApplicationSubmitted` 의 BEFORE_COMMIT 구독자가 같은 트랜잭션에 예약한다. 예약 DB 오류는 신청도 롤백한다. 담당자·템플릿 누락은 신청 성공/예약 생략/커밋 후 WARN이다. 상세 조건·잠금은 [신청 스펙](../study-application/spec.md#담당-캡틴-신청-알림-2026-11-26)을 따른다.
- 최초 템플릿은 V72로 한 건만 등록한다. 이미 같은 조건이 있으면 덮어쓰거나 더 만들지 않는다. 운영자가 여러 개를 등록하면 각각 발송한다. 삭제·조건 이동으로 마지막 템플릿이 없어져도 신청은 계속 접수되고 운영 경고가 남는다.
- 백오피스 대표 주소는 공용 설정 `app.back-office-base-url`로 받으며, `BACK_OFFICE_BASE_URL` 환경변수로 지정한다. 로그인 허용 주소 목록 `BACK_OFFICE_ORIGINS`와는 별개다. 로컬 `http://localhost:4701`, stage `https://back-office-stage.studyclub.life`, 운영 `https://back-office.studyclub.life`. 링크는 `/studies/{studyId}?tab=crew` 이며 인증·인가를 우회하지 않는다. 값이 없거나 사이트 주소가 아니면 서버 기동에 실패하므로 코드 배포 전에 설정한다.
- 이 조건의 재발송은 연결 신청·스터디가 남아 있고 수신자가 **현재 담당 캡틴이며 ADMIN**이어야 한다. 그렇지 않으면 `canResend=false`, `skipped.reason=STATE_CHANGED`. 수신 계정 없음은 `RECIPIENT_GONE` 이 먼저다. 목록과 재발송은 `StudyApplicationNotificationStates.changedIds` 의 같은 일괄 조회 결과를 `Notification.resendSkipReason` 에 전달한다.
- 재발송은 참조 ID만 먼저 읽고 연결 스터디를 ID 오름차순으로 잠근 후 알림 행을 잠근다. 엔티티를 선조회하지 않아 1차 캐시의 옛 상태를 읽지 않는다. READ COMMITTED 로 담당자 변경·탈퇴 뒤 최신 조건을 판정한다. 이미 예약된 메일의 수신자를 새 담당자로 바꾸지는 않는다.

## 행사 메일 행 보관 — 웹 알림 원문 소스 (2026-12-05)

- 회원 웹 알림의 행사 안내·취소 메일 원문 팝업(`N19`·`N21`)은 공통 `EVENT_MAIL.BODY` 가 아니라 **본인이 받은 이 표의 행**(`EVENT_TYPE = EVENT_ANNOUNCEMENT`·`EVENT_CANCELLATION`, `REFERENCE_ID = EVENT_MAIL.ID`, 본인 `RECIPIENT_USER_ID`)의 템플릿 스냅샷(`SUBJECT_TEMPLATE`·`BODY_TEMPLATE`)과 `PAYLOAD` 로 그린다 ([web-notification 원문 조회](../web-notification/spec.md#알림-원문-조회), [POL-0013 §4·§6](../../01-planning/_registry/policies/POL-0013-web-notification.md)).
- **보관 요건**: 이 두 조건의 행은 `CREATED_AT` 부터 **최소 90일** 지우지 않는다. 웹 알림이 최근 90일 노출되는 동안 원문을 열 수 있어야 하기 때문이다. 지금은 이 표를 지우는 정리 작업이 없으므로 바뀌는 동작은 없다. 나중에 보관 기간 정리를 추가하면 이 두 조건은 90일 미만으로 지우지 않는다. 템플릿 스냅샷·`PAYLOAD` 를 비우는 정리도 같은 기준이다.
- **바꾸지 않는 것**: 회원 탈퇴 시 기존 비식별화·`CANCELLED` 전이([user-leave](../user-leave/spec.md#알림-비식별화))는 그대로다(탈퇴한 회원의 웹 알림은 즉시 삭제되므로 원문을 열 사람이 없다). 메일 발송 방식·재발송·새 삭제 기능은 추가하지 않는다.
- 행이 없거나 비식별화되어 원문을 만들 수 없으면 웹 알림 쪽은 공통 본문·다른 수신자 행으로 대신하지 않고 「불러올 수 없음」으로 처리한다(`NOTIFICATION_CONTENT_UNAVAILABLE`).
- 결정: [share 12-05](../../docs/share/2026-12-05-web-notification-policy-decisions.md) 6번, [event-mail](../event-mail/spec.md) 헤더의 같은 요건과 짝이다.
