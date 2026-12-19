# 회원 웹 알림 구현 계획

> Spec: [spec.md](./spec.md) | 날짜: 2026-12-05
> 정책: [POL-0013](../../01-planning/_registry/policies/POL-0013-web-notification.md) · 인수 기준: [acceptance.md (A01~A63)](../../01-planning/stories/crew-read-notifications/acceptance.md) · 결정: [share 12-05 기획 결정](../../docs/share/2026-12-05-web-notification-policy-decisions.md) · [share 12-05 스펙 결정](../../docs/share/2026-12-05-web-notification-spec-decisions.md)
> 상태: 구현중 · 공통 킥오프·클럽 기수·읽음 처리 기준([#640](https://github.com/StudyClub-PlusPlus/studyclub-engineering/pull/640)) 반영

## 대상 엔드포인트

| Method | Path | 설명 |
|--------|------|------|
| GET | /api/me/notifications | 커서 목록 + `totalCount` · `unreadCount` · 판정 필드 |
| GET | /api/me/notifications/unread-count | 미읽음 수 · `canMarkAllRead` · `availableCategories` |
| GET | /api/me/notifications/{notificationId}/content | 공지 · 행사 메일 원문 (본인 수신 검증) |
| PUT | /api/me/notifications/{notificationId}/read | 개별 읽음 (멱등). 백오피스 `N24` 도 이 경로 |
| POST | /api/me/notifications/read-all | 모두 읽음 (`Idempotency-Key`, 처리 범위를 먼저 따로 커밋해 고정) |

내부(API 아님): 발생 건 구독자 `webnotification/subscriber`의 유형별 구독자와 `WebNotificationRecorder`(BEFORE_COMMIT), 전달기 `WebNotificationDeliveryService`(AFTER_COMMIT @Async + 폴러), `WebNotificationDispatchScheduler`(1분), 보정 작업 `WebNotificationReconcileScheduler`(10분, `N14` 누락 예약 · `N21` 미연결), 일일 정리 작업, 탈퇴 단계, `N21` 원문 연결 구독자, `N14` 예약 관리.

## 기술 결정

| 결정 | 선택 | 이유 |
|------|------|------|
| 저장 모델 | 새 테이블 4개 `WEB_NOTIFICATION` · `WEB_NOTIFICATION_DISPATCH` · `..._DISPATCH_RECIPIENT` · `..._READ_ALL` | 기존 `NOTIFICATION` 은 메일 아웃박스(채널·주소·재발송 상태)라 수신함의 읽음·90일·역할 범위와 수명이 다르다 (spec 결정 17) |
| 업무와 결합 | 발생 건 아웃박스. BEFORE_COMMIT 에 발생 건 1행 + 수신자, 커밋 뒤 전달 | 유실 없음 + 알림 행 실패가 업무를 막지 않음 + 멱등 보충 (spec 결정 7) |
| 전달 실행 | AFTER_COMMIT `@Async`(기존 `AsyncConfig` 실행기) 즉시 전달 + 1분 fixedDelay 폴러. 선점은 `LOCKED_AT` 조건부 UPDATE(5분 만료) | 기존 `NotificationPollingScheduler` · `NotificationClaimService` 와 같은 방식. ShedLock 없음(레포에 없다) |
| 중복 방지 | `UNIQUE(ACCOUNT_ID, DEDUP_KEY)` + `UNIQUE(TYPE, SOURCE_KEY)`, INSERT 충돌은 건너뜀 | 재처리는 누락분만 (spec 결정 8) |
| 변경 감지 | 업무 서비스가 저장 전후를 비교해 「실제로 바뀐 것」만 담은 도메인 이벤트 발행 | 실제 변경만 알림(POL §2-5). 판정을 업무 쪽 한 곳에 둔다 |
| 사실 스냅샷 | `PAYLOAD` JSON ↔ 유형별 record(`WebNotificationPayload` sealed interface) | 유형별 키를 컴파일 시점에 고정, PII 키를 둘 자리를 없앤다 |
| 판정 | `NotificationVisibility.of(role, now)`(역할 범위 · 노출 창), `WebNotification.action()`(클릭 동작) | 목록 · 개수 · 원문 · 읽음 · 모두 읽음이 같은 메서드·같은 쿼리 재료 |
| 커서 | base64url(`snapshotAt` + `snapshotMaxId` + `deliverAt` epoch micros + `id`), 스냅샷 1시간 유효 | spec 결정 2 · 3 · 19 |
| 생성 경계 | `ID ≤ snapshotMaxId`. 계정 행 `FOR UPDATE` 뒤 `MAX(ID)` (`WebNotificationSnapshots.capture`) | 복구 생성분은 `DELIVER_AT` 이 과거라 시각으로 못 가른다. 전달기의 계정 `FOR SHARE` 와 맞물린다 (spec 결정 19) |
| 모두 읽음 | 범위 확정(`REQUIRES_NEW`, `WEB_NOTIFICATION_READ_ALL` 에 `AS_OF`·`SNAPSHOT_MAX_ID`·역할 범위 커밋) → 별도 트랜잭션에서 본인 계정·권한·현재 90일 범위 재검증 후 `READ_AT = asOf` 조건부 UPDATE | 읽음 처리 실패에도 첫 범위가 남는다 (spec 결정 5) |
| 회고 작성 가능 판정 | `MeetingRetroService` 의 private 계산을 `RetroWritePolicy` 로 옮겨 회고·알림이 함께 사용(계산식 불변) | 기존 회고 규칙 유지 + 알림과 어긋나지 않게 (spec 결정 12) |
| 보정 | `WebNotificationReconcileScheduler` 10분 + 기동 직후 1회, 유일 제약·조건부 UPDATE 로 멱등 | 출시 전 등록 회차 예약 · `N21` 잠금 밖 경로 (spec 결정 25) |
| 원문 | 공지 = `STUDY_NOTICE` 구조화 필드(TEXT), 행사 메일 = 본인 `NOTIFICATION` 행 렌더(`NotificationTemplateRenderer`), 그 행은 최소 90일 보관 | spec 결정 9 · 10 · 24 |
| 보관 | `EXPIRES_AT` 컬럼 + 기존 `CleanupScheduler` 작업 추가, 키셋 100건 | data-retention 패턴(`AuditRetentionService`) 재사용 (spec 결정 14) |
| 출시 스위치 | `web-notification.enabled`(env `WEB_NOTIFICATION_ENABLED`, 기본 `false`), 꺼지면 생성 꺼짐 | spec 결정 16 |
| 백오피스 주소 | 새 키 없음. core-front 기존 `NEXT_PUBLIC_BACKOFFICE_URL` 재사용(서버 `BACK_OFFICE_BASE_URL` → `app.back-office-base-url` 은 메일 링크용 그대로) | spec 결정 20 |
| FE 데이터 | core-front `features/notifications/` (repository · queries · copy · components), React Query `useInfiniteQuery` | FE 핵심 요약 2 (repository/queries 분리, Zod 응답 스키마) |
| FE 문구 | `copy.ts` 표 기반 ko/en 렌더 + 조사 판정 함수 | 서버는 사실만 저장 (spec 결정 6) |
| 새 외부 라이브러리 | 없음 | |

## 애그리거트 매핑

[ddd-guide](../../docs/backend-development-guide/ddd-guide.md) 기준. 모듈은 domain(`com.studyclub.domain.webnotification`) · api(`com.studyclub.api.webnotification`).

- `WebNotification` (루트) → `WebNotificationRepository`
  - 규칙: `markRead(now)`(이미 읽었으면 그대로), `linkContent(eventMailId, now)`(`CONTENT_ID` null 일 때만), `action()`, `isVisible(visibility)`, 정적 `expiresAtOf(deliverAt)`
  - 조회: `maxIdOf(accountId)`(스냅샷 경계)
- `WebNotificationDispatch` (루트) + `WebNotificationDispatchRecipient` (같은 애그리거트, FK cascade) → `WebNotificationDispatchRepository`
  - 규칙: `claim(now)`, `complete(now)`, `fail(errorClass, now)`(백오프 · 5회 `FAILED`), `reschedule(deliverAt)`(`PENDING` 만, `N14` 재계산 · 전달 직전 미룸), `cancel()`
- `WebNotificationReadAll` (루트, `AS_OF` · `SNAPSHOT_MAX_ID` · `INCLUDES_MANAGEMENT`) → `WebNotificationReadAllRepository`
- 외부 도메인은 ID로 참조하고 API 모듈에서 기존 저장소를 통해 조회한다.
  - `ACCOUNT`(역할 · 존재), `STUDY`(이름 · 종류 · 담당 캡틴), `STUDY_GROUP`(이름), `STUDY_PARTICIPANT`(명부 · 자격), `STUDY_MEETING`(번호 계산 `MeetingSchedule`), `STUDY_MEETING_RETRO`(작성 여부), `CLUB_EVENT` · `CLUB_EVENT_REGISTRATION` · `CLUB_EVENT_CHANNEL`, `FEEDBACK`, `STUDY_NOTICE(_RECIPIENT)`, `EVENT_MAIL(_RECIPIENT)`, `NOTIFICATION`(본인 행사 메일 행)
- 판정 `NotificationVisibility` 는 값 객체(domain). `ACCOUNT.SYSTEM_ROLE` 은 요청마다 읽는다

## 단계적 구현 계획

1단계와 2단계는 구현 순서를 나타낸다. `N13`·`N14`·`N06`도 이번 백엔드 구현에 포함한다. 기존 출결 저장·회고 작성 규칙과 #591의 완주 전환을 사용한다.

### 1단계: 코어 수신함 + 도메인 연결 1차

1. 마이그레이션 `V82__create_web_notification.sql` + 엔티티 4개 + `docs/erd` 문서 4개. `WEB_NOTIFICATION_READ_ALL.SNAPSHOT_MAX_ID`, `idx_web_notification_account_id` 포함
2. 도메인 규칙과 단위 테스트(`action()` 유형 표, `NotificationVisibility`, `expiresAtOf` 2/29, 백오프)
3. 조회 API 5종 + `ErrorCode` 5개 + 통합 테스트. 스냅샷 경계(`WebNotificationSnapshots`)와 모두 읽음 두 트랜잭션 분리 포함
4. 생성 기반: `WebNotificationRecorder`, 전달기(계정 `FOR SHARE`, 100명 단위), 폴러, ops 알람, 출시 스위치, 보정 작업 골격
5. 보관 일일 정리 작업 + 탈퇴 단계
6. 유형 연결 1차 — `N01` · `N02` · `N04` · `N05` · `N08~N12` · `N15~N24`(`N03` 생성 없음, `N07` 결번)
   - 기존 이벤트 그대로: `study_notice.sent`(N01), `study_application.submitted`(N02 · N24), `study_participant.role_changed`(N05), `club_event.registration_submitted`(N15 · N16), `club_event.registrations_confirmed`(N16), `club_event.registrations_declined`(N17), `club_event.registrations_cancelled`(N18), `club_event_mail.sent`(N19 · N21 연결), `club_event.cancelled`(N21), `feedback.replied`(N22), `user.registered`(N23)
   - 새 이벤트: `study_participant.group_changed`(N04), `study_meeting.added` · `.rescheduled` · `.cancelled` · `.presenters_changed`(N08~N12), `club_event.details_changed`(N20)
   - `N08` 은 회차 등록 API·화면을 바꾸지 않는다. 실제 저장 트랜잭션에서만 이벤트를 내고, 재시도 중복은 정규 회차의 같은 날 409와 발생 건 유일 키가 막는다. 공통 킥오프는 미공개 등록·수정·공개 시 소급 전송을 제외하고 공개 후 실제 추가·일시 변경만 처리한다
   - `N21` 은 행사 행 `FOR UPDATE` 줄 세우기 + 보정 작업의 미연결 보정까지 1단계에 넣는다
7. FE: core-front 헤더 · 패널 · 알림함 · 원문 팝업 · 조회 불가 · MSW, back-office-front `N24` 읽음 연동(`NEXT_PUBLIC_BACKOFFICE_URL`)

### 2단계: `N13` · `N14` · `N06` (선행 작업 없음)

1. `N13` — `AttendanceUpsertService.writeUpdates()` 에서 저장 직전 서버 값을 `FOR UPDATE` 로 읽어 실제로 바뀐 칸만 `study_attendance.changed` 발행 → `ATTENDANCE_CHANGED`(단문 1종). 디스코드 저장·기본 결석 생성·기록 해제·클럽 인증은 발행하지 않는다. 킥오프도 변경 당시 소속 일반 분반명을 고정하고, 전달 직전 본인의 출석 탭 접근과 참여 상태를 확인한다. 출석 DB·API·화면 변경 없음
2. `N14` — `RetroWritePolicy` 추출(계산식 불변), 일반 스터디의 정규 회차만 추가·일시 변경·삭제 이벤트로 예약 생성·분반 단위 재계산·취소, 전달 직전 화면 접근(`ACTIVE`·`COMPLETED`)·작성 가능·미작성 재확인, 보정 작업의 누락 예약 탐지(활성화 전 등록 회차). 회고 규칙·API 변경 없음
3. `N06` — #591 의 기존 `study_participant.completed` 에 구독자를 연결 → `STUDY_COMPLETED`(스터디 / 클럽은 `Study.clubCohortMonth()`의 연월을 `cohortMonth`에 `YYYY-MM` 형식으로 저장). `StudyParticipantCompletionService` 실제 경로 통합 테스트까지 함께 넣는다. `V75` 일괄 완료분은 소급하지 않는다

## 구현 순서

1. Repository · 엔티티 · 포트 (domain)
2. DTO · 커서 코덱 (api)
3. 목록·개수·개별 읽음 `WebNotificationQueryService`, 모두 읽음 `WebNotificationReadAllService`, 원문 `WebNotificationContentService`
4. 컨트롤러 `WebNotificationController`(`/api/me/notifications`, `@RequireOnboarding`, `@SecurityRequirement(bearerAuth)`)
5. SecurityConfig: 변경 없음(인증 필요가 기본) 확인
6. 마이그레이션 SQL
7. 생성 파이프라인(구독자 · 전달기 · 폴러 · 알람) → 유형별 구독 연결
8. 정리 · 탈퇴
9. 테스트 — 통합(성공 + 401/403/404/400/409) + 단위 + prober 케이스
10. FE 연동 (MSW → 실제 API)

## 의존성

- ERD 변경: **있음** (새 테이블 4개). 출석·회고·회차 테이블 변경 없음(이전 초안의 `STUDY_ATTENDANCE.RECORDED_AT` 삭제). 보정 작업용으로 `STUDY_MEETING(SCHEDULED_AT)` 인덱스 추가
- SecurityConfig: 변경 없음. 새 `permitAll` 없음. 스테이지 CORS · `BACK_OFFICE_ORIGINS` · 로그인 쿠키는 BE 구현자가 확인(아래 인수인계)
- 설정: `WEB_NOTIFICATION_ENABLED`(백엔드)만 새로 둔다. 백오피스 주소는 기존 `NEXT_PUBLIC_BACKOFFICE_URL`(core-front)·`BACK_OFFICE_BASE_URL`(서버) 재사용. `.env.example` · `docker-compose.yml` · 배포 시크릿 참조에 새 이름만 추가(값은 레포에 없음)
- 다른 스펙(같은 구현 PR 에서 한 줄씩): [domain-events](../domain-events/spec.md)(새 이벤트 7종: 1단계 6종 + `study_attendance.changed`. 기존 `study_participant.completed` 행에는 구독자만 추가), [ops-alerts](../ops-alerts/spec.md)(웹 알림 생성 실패 ERROR), [user-leave](../user-leave/spec.md)(탈퇴 단계), [data-retention](../data-retention/spec.md)(정리 작업). [notification](../notification/spec.md) 의 행사 메일 행 최소 90일 보관은 **이 스펙 PR 에서 반영했다**. 2단계에 [attendance](../attendance/spec.md)(N13 발생 지점 한 줄) · [meeting-retro](../meeting-retro/spec.md)(`RetroWritePolicy` 추출 사실 한 줄, 규칙 불변). [study-meeting](../study-meeting/spec.md)은 바꾸지 않는다
- 연계 스펙 헤더(이미 반영됨): study-notice · event-mail · meeting-retro 등에 「웹 알림 연동 예정」 줄이 있다
- 새 외부 라이브러리: 없음

## 리스크

- **변경 감지 누락**: 회차 · 반 · 행사 수정 입구가 사이트 · 백오피스 둘씩이다(`StudyMeetingService.create/adminCreate` 등). 한쪽만 이벤트를 내면 조용히 빠진다. 입구마다 통합 테스트를 둔다
- **`@Async` 실행기 포화**: 스레드 2 · 대기열 100 공유. 대량(행사 메일 수백 명) 전달이 다른 구독자를 밀어낼 수 있다. 전달기는 수신자 100명 단위로 나눠 한 트랜잭션씩, 버려진 작업은 폴러가 메운다
- **스냅샷 경계 잠금 대기**: 목록 첫 페이지 · 모두 읽음 첫 시도는 계정 행 `FOR UPDATE` 를 잡는다. 같은 계정에 전달 중인 배치(최대 100명 한 트랜잭션)가 끝날 때까지 기다린다. 배치를 100명으로 줄인 이유다. 응답 지연이 보이면 배치 크기를 더 줄인다(잠금 자체를 빼면 복구 생성분이 끼어든다)
- **탈퇴 경합**: 전달기의 계정 `FOR SHARE` 와 탈퇴의 계정 쓰기 잠금 순서. 전달기는 계정 → 알림 순서로만 잠근다(탈퇴 · 스냅샷 경계와 같은 순서)
- **번호 고정 시점**: `N10` 은 삭제 전에 번호를 계산해야 한다(삭제 뒤에는 회차가 없다). `N09` 의 반 시간 일괄 이동은 이동 뒤 번호가 같으므로 어느 쪽이든 같다
- **`N21` 경합**: 행사 취소 알림 전달과 취소메일 접수가 동시에 돌면 서로를 못 찾을 수 있다. 두 쪽 모두 트랜잭션 첫 문장으로 행사 행 `FOR UPDATE` 를 잡고(전달 쪽은 `READ COMMITTED`), 남는 경우는 보정 작업이 메운다. 테스트로 두 순서 · 동시 실행 · 보정 단독을 모두 본다
- **`N14` 규칙 이동**: `RetroWritePolicy` 로 옮길 때 계산식이 바뀌면 회고 화면 동작이 바뀐다. 기존 `MeetingRetroServiceTest` 를 고치지 않고 통과시키는 것을 완료 조건으로 둔다
- **`N06` 구독자 실패의 영향**: 발생 건은 완료 전환 트랜잭션 안에서 저장하므로, 구독자가 예외를 내면 그 스터디의 종료·완료 전환(운영 종료 포함)도 롤백된다. 실제 전환 경로 통합 테스트로 확인한다
- **JSON 컬럼**: stage 는 Hibernate `update` 라 `@JdbcTypeCode(SqlTypes.JSON)` 매핑이 MySQL `JSON` 으로 만들어지는지 확인한다(기존 `NOTIFICATION.PAYLOAD` 매핑을 따른다)
- **본 스펙이 PRD 를 넘어서 정한 것**: 에러 코드 이름, 커서 · 스냅샷 1시간, 모두 읽음 409, 행사 메일 원문 소스, `N14` 예정 시각(작성 시작 + 60분). 리뷰에서 바꿀 수 있는 잠정값은 아래 표에 모았다

## 구현 담당 인수인계

이 스펙은 작성자와 구현자가 다르다. BE 1명 · FE 1명이 서로의 코드를 보지 않고 병렬로 진행한다. 둘 사이의 계약은 [spec.md](./spec.md) 의 응답 표 · [유형 표](./spec.md#유형-표) · [payload](./spec.md#유형별-payload) · [action](./spec.md#클릭-동작-action) · 에러 코드가 전부다. 계약을 바꿔야 하면 스펙 수정 PR 을 먼저 올린다.

### BE 담당

**먼저 확인할 것** (스펙 결정은 모두 끝났다. 아래는 환경 · 연결 확인)

- `V82__create_web_notification.sql`을 적용하기 전 beta와 develop의 두 모듈에서 같은 마이그레이션 번호가 쓰이지 않았는지 다시 확인한다.
- **스테이지 `N24` 확인 (A50)**: 1단계 배포 뒤 스테이지에서 CORS(`cors.allowed-origins`) · `BACK_OFFICE_ORIGINS` · 로그인 쿠키(`AUTH_COOKIE_DOMAIN`) 설정을 보고, 같은 계정으로 「core-front 알림함 `N24` 클릭 → 백오피스 신청자 목록 로드 → `PUT /api/me/notifications/{id}/read` 성공」까지 확인한다. 환경설정 변경이나 추가 권한이 필요하면 기획 담당자에게 요청한다(값은 레포에 적지 않는다)

**트랜잭션 결합**

- 발생 건 저장은 반드시 `BEFORE_COMMIT` 구독자에서, 예외를 삼키지 않는다(업무 롤백). 알림 행 INSERT 는 반드시 커밋 뒤
- 구독자는 발행하는 서비스와 **다른 빈**(같은 빈이면 `@Async` 무시)
- 같은 트랜잭션에서 두 이벤트가 나는 경우(행사 수정의 `details_changed` + `registrations_confirmed`)는 한 이벤트 페이로드에 필요한 값을 함께 싣는다(spec 「N20」)
- 모두 읽음은 조립 메서드 → 범위 확정 빈(`REQUIRES_NEW`·`READ_COMMITTED`) → 읽음 빈(`@Transactional`) 순서다. 읽음 빈은 계정 행을 `FOR SHARE`로 잠그고 실제 변경 직전에 계정 유무·현재 역할 범위를 다시 확인한다. 계정이 사라지면 401, 운영 알림 접근 범위가 바뀌면 409로 변경 없이 종료한다. 최초 대상 중 90일이 지난 행은 처리하지 않는다.
- 목록 첫 페이지는 계정 행 `FOR UPDATE` 뒤 `MAX(ID)`를 읽는다. 모두 읽음은 키를 먼저 조회하므로 `READ_COMMITTED`에서 계정 잠금 대기 중 커밋된 알림까지 확인한다. `N21`은 트랜잭션 첫 문장에서 행사 행을 잠그며 전달 트랜잭션도 `READ_COMMITTED`다.

**기존 도메인 수정 지점** (확인한 실제 위치)

| 유형 | 파일 · 메서드 | 할 일 |
|---|---|---|
| N04 | `api/.../AdminStudyParticipantService.bulkUpdate()` | 반 ID 가 바뀐 행마다 `study_participant.group_changed` 발행(이전 · 새 반 이름 포함) |
| N05 | 같은 메서드의 `StudyParticipantRoleChanged` | 구독만 (`MEMBER → LEADER`) |
| N08 | `StudyMeetingService.createMeetings()`, `StudyService.updateFromBackOffice()` → `updateKickoff()` | 공개된 일반 스터디의 미래 회차만 `study_meeting.added` 발행. 공통 킥오프는 전용 반에 처음 회차를 만들 때만, 스터디 전체 `ACTIVE` 수신자 고정 |
| N09 | `StudyMeetingService.updateMeeting()`, `StudyService.updateKickoff()`, `AdminStudyGroupService`의 미래 회차 일괄 이동 | 실제 UTC 일시 변경에 `study_meeting.rescheduled` 발행. N08과 같은 조건으로 정규는 해당 분반, 킥오프는 같은 스터디 전체 참여 상태를 발송 직전 재확인 |
| N10 | `StudyMeetingService.deleteMeetings()` | 삭제 **전** 번호 · 명부를 읽어 `study_meeting.cancelled` |
| N11 · N12 | `StudyMeetingService.updateMeeting()` 의 `updatePresenter` | 전후 발표자 집합 차 → `study_meeting.presenters_changed` (행위자 본인 제외는 구독자에서). `signUpPresenter` · `cancelPresenter` · `releasePresenters` 는 발행하지 않음 |
| N08 (재시도) | `StudyMeetingService.createMeetings()` | 요청 모양 · 화면 변경 없음. 같은 날 409 `MEETING_DATE_CONFLICT`(분반 잠금 뒤 `MeetingSchedule.checkAdd`)는 그대로 |
| N13 (2단계) | `api/attendance/AttendanceUpsertService.writeUpdates()` | 요청 칸의 저장 직전 값 `FOR UPDATE` 조회 → 저장 → 클럽을 제외하고 실제로 바뀐 칸만 `study_attendance.changed`. `DiscordAttendanceService.mark()` · 기본 `ABSENT` 생성 경로는 건드리지 않는다 |
| N14 (2단계) | `api/retro/MeetingRetroService.meetingEndAt()` · `deadline()` · `isWritableParticipant()`, `api/study/StudyCaptainGuard.VIEWER_STATUSES` | 세 계산은 `RetroWritePolicy` 로 이동만(계산식 불변). 수신 판정은 쓸 사람에 `VIEWER_STATUSES` 를 함께 건다(`write()`·접근 가드는 수정 안 함). 예약은 회차 이벤트 구독자 · 보정 작업이 관리하며, 킥오프·클럽은 예약·보정·발송 모두 제외 |
| N06 (2단계) | `api/participant/StudyParticipantCompletionService.complete()` 가 내는 `StudyParticipantCompleted`(`meta` · `studyId` · `participantId` · `accountId`) | 구독만. 전환 서비스·이벤트는 수정하지 않음 |
| N16 | `api/event/AdminClubEventService.update()` | 기존 확정 이벤트 구독 + `details_changed` 에 새 확정 신청 ID |
| N20 | `AdminClubEventService.update()` | 저장 전후 비교로 `club_event.details_changed` |
| N21 | `AdminClubEventService.changeStatus()` 의 `ClubEventCancelledEvent`, `AdminClubEventMailService.sendOnce()` 의 `ClubEventMailSentEvent` | 발생 건 + `CANCELLATION` 메일 BEFORE_COMMIT 연결. 두 쪽 모두 첫 문장 `CLUB_EVENT` 행 `FOR UPDATE` |
| N22 | `AdminFeedbackService.patch()` → `AccountWebNotificationSubscriber` | 첫 회신 시 계정 확인 뒤 제목을 복사한다. 탈퇴자는 웹 알림 발생 건·수신자·제목 사본 미생성 |
| N24 | `api/.../StudyApplicationService.submit()` | 구독만. 담당 캡틴 판정은 `StudyApplicationEmailListener` 와 같은 방식 |
| 탈퇴 | `api/auth/AccountDeletionService.deleteAccount()` | 알림 · 대기 수신자 · 모두 읽음 행 삭제 단계 (계정 잠금 뒤) |
| 정리 | `api/cleanup/CleanupScheduler` | `webNotification` 작업 |
| 보정 | 새 `api/webnotification/WebNotificationReconcileScheduler` | `N14` 누락 예약 · `N21` 미연결, 10분 + 기동 직후 |

**복구 · 알람**

- `FAILED` 에서만 ERROR 운영 알람(`OpsAlertNotifier.send`). 운영자의 재처리는 DB 에서 `PENDING` 으로 되돌리는 것뿐이며, 그 절차를 [ops-alerts](../ops-alerts/spec.md) 에 적는다
- 전달기 · 원문 렌더링은 이메일 · 디스코드 발송 코드를 부르지 않는다. 통합 테스트로 복구 전후 `NOTIFICATION` 행 수가 같음을 확인한다

**잠정값 (운영하며 조정)**

| 값 | 현재 |
|---|---|
| 폴러 주기 | 1분 |
| 보정 작업 주기 | 10분 (+ 기동 직후 1회) |
| 전달 배치 | 수신자 100명 한 트랜잭션 |
| `N14` 예정 시각 | 기존 작성 시작 + 60분 (마감 넘으면 작성 시작) |
| 선점 만료 | 5분 |
| 재시도 | 5회, 백오프 2^n 분(최대 30분) |
| 스냅샷(커서) 유효 | 1시간 |
| 발생 건 행 보관 | `DONE` · `CANCELLED` 30일, `FAILED` 1년 |
| 모두 읽음 행 보관 | 1일 |

### FE 담당

**계약만 보고 시작한다**

- `features/notifications/schemas.ts` 에 spec 응답 표 그대로 Zod 스키마(`type` 은 enum, `payload` 는 `type` 별 discriminated union). 모르는 `type` 은 목록에서 건너뛰고 콘솔 경고(서버가 새 유형을 먼저 배포해도 화면이 깨지지 않게)
- MSW는 `frontend/packages/mock/src/msw/handlers/me-notifications.ts`와 `msw/data/me-notifications.ts`에서 API 응답 예시를 제공한다. 공통 킥오프와 개인 출결, 클럽 완주 기수, 캡틴·크루, 빈 목록, 99+, 이어보기, 원문 404, 읽음 실패·409를 검증한다. 플레이그라운드 예시 39건은 회원 데이터로 이관하지 않는다.

**core-front**

- 헤더(`src/components/SiteHeader.tsx`): 온보딩 완료 회원만 알림 버튼. 배지 0 숨김 · 100 이상 `99+`. 데스크톱 패널(첫 20건, `Modal`/팝오버, X · Escape · 바깥 클릭), 모바일은 `/my/notifications` 이동. 열기만으로 읽음 없음
- 내 알림함(`src/app/[locale]/my/notifications/page.tsx`): 읽음 필터 「전체 / 안 읽음 N」(`Segmented` 또는 `FilterChip`), 종류 필터는 `availableCategories` 로만 그림. 「N개의 알림」은 `totalCount`. 20건 커서 이어보기(하단 자동 로드 + 「알림 더 보기」), `pageParam = cursor`(스냅샷 경계가 커서 안에 있다), 추가 조회 중 중복 요청 금지, 실패 시 목록 유지 + 같은 커서 재시도. `NOTIFICATION_SNAPSHOT_EXPIRED` · `NOTIFICATION_CATEGORY_NOT_ALLOWED` 는 처음부터 다시
- 새 필터 조합은 처음 20건부터 시작한다. 같은 계정·권한에서 다시 선택한 필터는 펼친 범위를 재사용하고 맨 위로 이동한다. 목록 응답으로 헤더 배지·안 읽음 수·모두 읽음 가능 여부를 함께 갱신한다. 상세에서 돌아오면 이전 필터·불러온 개수·보던 위치를 복원한다.
- 다른 탭에서 계정·권한이 바뀌는 경우도 이전 목록·원문·복귀 위치·진행 중 요청·실패한 키를 폐기한다. 늦은 응답은 무시하고 권한 변경 뒤에는 전체 종류의 첫 묶음을 맨 위에서 보여 준다.
- 모두 읽음은 오프라인이면 연결 안내만 표시한다. 새 처리 범위를 잡거나 재연결 시 자동 실행하지 않는다. 이미 전송한 요청이 실패했다면 기존 키를 유지하고, 연결 복구 후 사용자가 누를 때만 재시도한다. 처음 전송한 뒤 24시간이 지나면 만료 안내만 표시하고 추가 클릭에서 새 요청을 보낸다.
- 원문 팝업: `GET …/content` → TEXT 는 텍스트 노드(줄바꿈 · `https?://` 링크), HTML 은 `sandbox="allow-popups allow-popups-to-escape-sandbox"` iframe `srcDoc`. 표시 성공 뒤 `PUT …/read`. 안 읽음 필터에서 팝업으로 읽은 행은 닫을 때 목록에서 제거
- 일반 이동은 [목적지별 조건](./spec.md#클릭-동작-action)을 만족한 뒤 읽음 처리한다. 일정은 같은 화면에서도 다시 조회한다. `N15~N18`은 `notification={id}&registration=1`로 이동하고 최신 `myRegistration`을 표시한 뒤 처리한다. 참여 링크만 준비 중인 경우는 정상 표시다. 읽음 후 알림용 쿼리만 제거한다.
- `N24`(`ADMIN_TAB`): 기존 `NEXT_PUBLIC_BACKOFFICE_URL`(`features/schedule/StudyManageShell.tsx` 와 같은 값, 클라이언트에서 읽기) + `/studies/{studyId}?tab=crew&notification={id}` 새 탭. core-front 는 읽음을 부르지 않는다
- 문구: `ATTENDANCE_CHANGED` 는 「{회차}회차 출결 기록이 {결과}(으)로 변경되었어요.」 단문 1종(킥오프 「킥오프 출결 기록이 …」), `previousStatus` 는 쓰지 않는다. 클럽 완주는 저장한 `cohortMonth`를 현재 언어에 따라 「2026년 8월 기수」 / 「August 2026 cohort」로 표시한다
- 갱신: 패널 열기 · 알림함 진입 · 사이트 복귀 · 탭 재활성화에 `unread-count` 와 목록 무효화. 실패 시 기존 값 유지 + 오류 · 재시도(0 으로 덮지 않음). 소켓 · 폴링 없음
- 문구: `copy.ts`(spec 문구 표, 조사 판정), 화면 문구에 줄표 금지([ui-copy](../../docs/frontend-development-guide/ui-copy.md)). 부품은 `@studyclub/ui` 먼저(`Modal` · `Button` · `IconButton` · `Segmented` · `FilterChip`), 행 전체가 누르는 곳은 `// ui-native:` 표시
- Clarity: 목록 · 팝업에 `data-clarity-mask="true"`

**back-office-front**

- `src/features/studies/StudyConsole.tsx`: `tab=crew` 이고 `notification` 쿼리가 양의 정수면, 신청자 목록 쿼리 **성공 뒤** `PUT /api/me/notifications/{id}/read` 한 번, 이어서 `router.replace` 로 쿼리 제거. 신청자 탭 실패 · 403 · 404 면 부르지 않는다. 읽음 오류는 화면에 표시하지 않는다
- 로그인 `next` 는 기존 `middleware.ts` → `/api/auth/refresh?next=` → `/login?next=` → `safeNext` 가 쿼리까지 보존한다(코드 확인). 테스트로 `notification` 쿼리가 로그인 뒤에도 남는지만 본다
- 호출은 기존 `src/lib/http.ts`(`credentials: 'include'`, `bo_access_token`)

**화면 · prober 테스트**: spec 「테스트 기준」의 F 항목. 사용자 동작이 바뀌므로 prober 케이스를 구현 PR 에 올린다(AGENT.md 개발 규칙 5).

### 스펙 밖에서 같이 고칠 문서 (구현 PR)

- `docs/erd/WEB_NOTIFICATION*.md` 4개 + `docs/erd/README.md`, `.prober/map`(concepts · flows)
- `specs/domain-events` 이벤트 표, `specs/ops-alerts` 표, `specs/user-leave` 탈퇴 단계 · 보존 요약, `specs/data-retention` 정리 작업
- PRD §3 개발 범위 표의 BE 상태(`구현중` 등)와 이 스펙 엔드포인트 상태
- `docs/share/2026-12-05-web-notification-spec-decisions.md` · `2026-12-05-web-notification-policy-decisions.md` 반영 칸(구현 상태)
