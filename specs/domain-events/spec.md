# 도메인 이벤트

> 상태: 1단계 구현 · 계약: `backend/common/src/main/java/com/studyclub/common/event/` · 실행기: `backend/api/src/main/java/com/studyclub/api/config/AsyncConfig.java`

## 공통 계약

모든 도메인 이벤트는 `DomainEvent` (common 모듈, `com.studyclub.common.event`) 를 구현한다.

| 필드 | 타입 | 뜻 |
|---|---|---|
| `eventId` | UUID | 이벤트마다 새로 만든다 (`EventMeta.now`) |
| `name` | String | `aggregate.past_tense`, snake case. 예 `user.registered` · `study_application.submitted` |
| `occurredAt` | Instant (UTC) | 사실이 생긴 시각 (`EventMeta.now`) |
| `aggregateType` | String | 사실이 생긴 aggregate. snake case (`account`, `study_application`) |
| `aggregateId` | String | 그 aggregate 의 id |
| `actorId` | String, nullable | 사실을 일으킨 계정 id. 시스템이 일으켰으면 null |
| 페이로드 | 이벤트별 | id 와 표시용 값만. 비밀값·토큰·연락처 원문은 싣지 않는다 |

Java 모양:

- 이벤트 = `record`. 첫 컴포넌트는 `EventMeta meta` (eventId · occurredAt · actorId), 그 뒤에 페이로드
- `name()` · `aggregateType()` · `aggregateId()` 를 구현한다. `name` 은 `NAME` 상수로 둔다
- 만들 때는 `of(...)` 정적 팩토리를 쓴다 — 메타를 손으로 채우지 않는다
- 클래스는 사실이 생긴 aggregate 의 `domain` 패키지에 둔다
- 버전 필드·이벤트 레지스트리·레포 간 공유 패키지는 두지 않는다 (필요해지면 그때)

### 이름 규칙

- `<aggregate>.<과거형 동사>` — 무엇이 **일어났다**. 명령(`send_mail`)이 아니라 사실(`user.registered`)
- Java 클래스 이름은 레포 관례를 따른다 (기존 `UserRegisteredEvent` 는 이름을 유지)

### 발행·전달 규칙

사실이 생기면 서비스가 도메인 이벤트를 발행하고, 부수효과(ops 알림·메일·외부 연동)는 **구독자**로 붙인다.
서비스 메서드에서 부수효과를 직접 부르지 않는다.

- 발행: `ApplicationEventPublisher.publishEvent(...)` — 트랜잭션 안에서
- 구독: 발행하는 서비스와 **다른 빈**에 `@TransactionalEventListener(phase = AFTER_COMMIT)`.
  같은 빈 안에 두면 프록시를 안 거쳐 `@Async` 가 무시된다
- 요청을 막으면 안 되는 구독자는 `@Async` 를 붙이고 `fallbackExecution = true` (트랜잭션 밖 발행도 받는다)
- **예외 — 아웃박스 행을 만드는 구독자는 `BEFORE_COMMIT`.** 메일처럼 잃으면 안 되는 부수효과는 구독자가 `NOTIFICATION` 행을 만들고 폴러가 보낸다. 이 행은 사실(공지 저장)과 **같은 트랜잭션에서** 커밋되어야 「사실은 있는데 메일 행이 없는」 상태가 생기지 않는다. 그래서 `BEFORE_COMMIT` 으로 받고, 행 생성이 실패하면 **예외를 삼키지 않고** 트랜잭션 전체를 롤백한다. 실제 발송(SES)은 커밋 뒤 폴러가 하므로 요청 트랜잭션에 외부 호출이 들어가지 않는다 (`study_notice.sent` → `StudyNoticeEmailListener`, `feedback.replied` → `FeedbackReplyEmailListener`)
- 구독자는 예외를 삼키고 warn/error 로그만 남긴다 — 이미 커밋된 사실을 되돌릴 수 없다. 로그에는 `eventId` 를 남긴다

### 전달 보장

메모리 안 · 커밋 뒤 전달이다. **커밋과 전송 사이에 프로세스가 죽으면 그 이벤트는 사라진다** (outbox 없음).
ops 알림처럼 잃어도 되는 부수효과에 맞다. 잃으면 안 되는 것(메일)은 구독자가 DB 행을 만들고 폴러가 보낸다 —
`specs/notification/spec.md` 의 웰컴메일이 그 방식이다.

`@Async` 실행기는 상한이 있다 — 스레드 2 · 대기열 100. 넘치면 작업을 버리고 warn 로그.

## 이벤트

| name | 클래스 | 언제 | aggregate (type · id) · actor | 페이로드 | 구독자 |
|---|---|---|---|---|---|
| `user.registered` | `UserRegisteredEvent` (domain.account) | 온보딩 최초 완료 = 가입 확정. 계정당 1회 | `account` · accountId · 본인 | `accountId` · `gaClientId`(nullable, GA4 귀속용) | `UserRegisteredNotificationListener` (웰컴메일 행 생성, 동기) · `OpsAlertListener` (@Async) · `AnalyticsEventListener` (@Async, [analytics](../analytics/spec.md)) · `AccountWebNotificationSubscriber` (`BEFORE_COMMIT`, 웹 알림 N23) |
| `study_application.submitted` | `StudyApplicationSubmitted` (domain.application) | 스터디 신청 저장 | `study_application` · applicationId · 신청자 | `applicationId` · `studyId` · `studyTitle` · `accountId` · `applicantNickname` | `StudyApplicationEmailListener` (BEFORE_COMMIT, 현재 담당 캡틴 메일 예약) · `OpsAlertListener` (@Async) · `StudyWebNotificationSubscriber` (`BEFORE_COMMIT`, 웹 알림 N02·N24) |
| `study_application.mail_skipped` | `StudyApplicationMailSkipped` (notification) | 담당자·템플릿 누락으로 예약을 생략함 | `study_application` · applicationId · 행위자 없음 | `studyId` · `applicationId` · `reason` | `StudyApplicationMailAlertListener` (AFTER_COMMIT 개별 로그) · `StudyApplicationMailAlerts` (AFTER_COMMIT, @Async WARN 집계) |
| `account.activated` | `AccountActivatedEvent` (domain.account) | 계정의 첫 스터디 신청 또는 첫 행사 신청 — 신청 트랜잭션이 계정 행 잠금 아래 `ACCOUNT.ACTIVATED_AT` 을 채웠을 때만. 계정당 1회 ([event-registration](../event-registration/spec.md#퍼널계측)) | `account` · accountId · 신청자 | `accountId` · `action`(`STUDY_APPLIED`·`EVENT_APPLIED`) · `studyId` 또는 `clubEventId` | `AnalyticsEventListener` (@Async, `Activated`) |
| `account.deleted` | `AccountDeleted` (domain.account) | 회원 탈퇴로 계정 삭제 ([user-leave](../user-leave/spec.md)). 계정당 1회 | `account` · accountId · 본인 | `accountId` · `nickname` · `discordUserId`(nullable) · `discordHandle`(nullable) · `studyIds`(탈퇴 직전 ACTIVE·COMPLETED — 완료해도 디스코드 role 이 남는다) · `navigator`(그중 LEADER 가 있었는지). 커밋 뒤에는 계정 행이 없어 지우기 전 값을 담는다 | `OpsAlertListener` (@Async) — 운영자가 디스코드 role 을 손으로 정리하도록 알린다 |
| `study_participant.joined` | `StudyParticipantJoined` (domain.participant) | 명부에 참여(`ACTIVE`)로 들어옴 — 새 행이든 빠졌던 옛 행을 되살렸든 행마다 1개. 지금 입구는 신청 제출([study-application](../study-application/spec.md) 신청 제출 5단계)과 다음 달 기수 만들기의 이어서 참여([club-cohort](../club-cohort/spec.md))다. 신청은 디스코드 연동을 먼저 검사하므로 이 사람에게는 디스코드 ID 가 있다. 이어서 참여는 검사하지 않아 없을 수 있다(구독자는 미연동이면 건너뛴다). 이때 `study_application.submitted`는 발행하지 않아 N02·N24도 생기지 않는다 | `study_participant` · participantId · 명부에 넣은 사람 (신청이면 본인) | `studyId` · `participantId` · `accountId` · `participantRole`(들어온 때, 신청이면 `MEMBER`) | `StudyRoleSyncListener` — 디스코드 스터디 role 을 명부에 맞춘다 (DSC-07) |
| `study_participant.role_changed` | `StudyParticipantRoleChanged` (domain.participant) | 백오피스 「반 · 역할 한 번에 바꾸기」에서 역할이 실제로 바뀐 명부 행마다 1개. 반만 바뀐 행 · 같은 역할로 보낸 행은 발행하지 않는다 ([study-group](../study-group/spec.md)) | `study_participant` · participantId · 바꾼 캡틴 | `studyId` · `participantId` · `accountId` · `previousRole` · `newRole` | `StudyRoleSyncListener` — LEADER 로 바뀌거나 LEADER 에서 바뀐 행마다 navigator role 을 명부에 맞춘다 (DSC-08) · `StudyWebNotificationSubscriber` (`BEFORE_COMMIT`, 웹 알림 N05 — MEMBER → LEADER 로 바뀐 행만) |
| `study_participant.withdrawn` | `StudyParticipantWithdrawn` (domain.participant) | 출석부에서 참여 중단 — 이번에 중단된 명부 행마다 1개. 이미 중단된 행은 발행하지 않는다 ([study-participant](../study-participant/spec.md)) | `study_participant` · participantId · 중단시킨 네비게이터·담당 캡틴 | `studyId` · `participantId` · `accountId` · `participantRole`(중단 직전) · `discordUserId`(중단 시점, 미연동이면 null — 구독자가 돌기 전에 연결을 해제해도 옛 계정에서 role 을 뗀다) | `StudyRoleSyncListener` — 디스코드 스터디 role 을 명부에 맞춘다 (DSC-09). 중단된 사람이 LEADER 면 navigator role 도 맞춘다 (DSC-09) |
| `study_participant.completed` | `StudyParticipantCompleted` (domain.participant) | 스터디가 종료(`ENDED`)로 저장될 때 명부 행이 `ACTIVE` → `COMPLETED`(완료)로 바뀜 — 바뀐 행마다 1개. 이미 `COMPLETED` 인 행 · 다른 상태 행은 발행하지 않아 다시 돌려도 늘지 않는다. 운영 종료(`CLOSED`)는 발행하지 않는다. 입구는 완료 전환 서비스 하나다 — 스케줄러, 그리고 운영 종료가 닫기 직전에 부른다 (2026-12-06, [study 「운영 종료」](../study/spec.md#스터디-운영-종료)). 배포 때 `V75` 가 한 번에 바꾼 지난 완료는 발행하지 않는다. 완료가 곧 완주라 완주 여부를 따로 담지 않는다 ([study-participant 「완료와 완주」](../study-participant/spec.md#완료와-완주), 2026-12-06) | `study_participant` · participantId · 행위자 없음 | `studyId` · `participantId` · `accountId` (+ `occurredAt` 은 `EventMeta`) | `StudyWebNotificationSubscriber` (`BEFORE_COMMIT`, 웹 알림 N06). 완료가 곧 완주라 N06 은 [POL-0013](../../01-planning/_registry/policies/POL-0013-web-notification.md) 그대로 이 이벤트마다 보낸다 (2026-12-06). 디스코드 role 은 회수하지 않는다(기획 결정 — 캡틴이 직접 회수) |
| `study_participant.group_changed` | `StudyParticipantGroupChanged` (domain.participant) | 백오피스 「반 · 역할 한 번에 바꾸기」에서 반이 실제로 바뀐 명부 행마다 1개 ([study-group](../study-group/spec.md)) | `study_participant` · participantId · 바꾼 캡틴 | `studyId` · `participantId` · `accountId` · `previousGroupId` · `previousGroupName` · `newGroupId` | `StudyWebNotificationSubscriber` (`BEFORE_COMMIT`, 웹 알림 N04) |
| `study_attendance.changed` | `StudyAttendanceChanged` (domain.attendance) | 일반 스터디 담당자의 수동 저장(사이트 · 백오피스)으로 출석 값이 저장 직전 서버 값과 실제로 달라진 칸이 있을 때 — 저장 1건에 1개. 같은 값 재저장 · 기록 해제(미체크) · 디스코드 자동 출석 · 기본 결석은 발행하지 않는다 | `study_attendance` · eventId · 저장한 계정 | `studyId` · `studyGroupId`(킥오프도 변경 당시 소속 일반 분반) · `changes`(`meeting`(`meetingId`·`kind`·`number`) · `accountId` · `previousStatus`(nullable) · `status`) | `StudyWebNotificationSubscriber` (`BEFORE_COMMIT`, 웹 알림 N13, 본인의 참여 상태와 출석 탭 접근을 전달 직전에 확인) |
| `study_meeting.added` | `StudyMeetingsAdded` (domain.study) | 공개된 일반 스터디의 미래 회차 추가. 공개 후 처음 추가한 킥오프 포함. 미공개 등록·지난 회차 보정은 제외 | `study_meeting` · eventId · 요청한 계정 | `studyId` · `studyGroupId`(공통 킥오프는 저장용 전용 반) · `meetings`(`meetingId`·`kind`·`number` — 이벤트를 낸 순간의 표시 번호) | `StudyWebNotificationSubscriber` (`BEFORE_COMMIT`, 웹 알림 N08, 정규는 해당 반·킥오프는 스터디 전체 `ACTIVE` 명부) · `RetroWebNotificationSubscriber` (`BEFORE_COMMIT`, 일반 스터디 정규 회차만 N14 회고 예약 생성 · 재계산) |
| `study_meeting.rescheduled` | `StudyMeetingsRescheduled` (domain.study) | 공개된 일반 스터디에서 미래 회차의 일시가 실제로 바뀐 요청마다 1개(회차 수정 · 공통 킥오프 이동 · 남은 회차 일괄 이동) | 위와 같음 | 위와 같음 | `StudyWebNotificationSubscriber` (웹 알림 N09, N08과 같은 수신 범위) · `RetroWebNotificationSubscriber` (일반 스터디 정규 회차만 N14 재계산) |
| `study_meeting.cancelled` | `StudyMeetingsCancelled` (domain.study) | 미래 회차 삭제 — 요청 1건에 1개 | 위와 같음 | 위 필드 + `recipientAccountIds`(삭제 직전 ACTIVE 명부) | `StudyWebNotificationSubscriber` (웹 알림 N10) · `RetroWebNotificationSubscriber` (N14 예약 취소 · 재계산) |
| `study_meeting.presenters_changed` | `StudyPresentersChanged` (domain.study) | 운영자가 회차 수정에서 발표자를 바꿈 — 추가·빠진 사람이 있을 때 회차마다 1개 | 위와 같음 | `studyId` · `studyGroupId` · `meeting` · `assignedAccountIds` · `unassignedAccountIds` | `StudyWebNotificationSubscriber` (웹 알림 N11·N12, 행위자 본인 제외) |
| `club_event.details_changed` | `ClubEventDetailsChanged` (domain.event) | 공개 중이고 끝나기 전인 행사의 일시·장소·온라인 링크가 실제로 바뀐 저장 1건에 1개. 링크를 지운 것만 바뀌었으면 발행하지 않는다 ([event](../event/spec.md)) | `club_event` · clubEventId · 수정한 캡틴 | `clubEventId` · `changedFields`(`TIME`·`VENUE`·`ONLINE_URL`) · `newlyConfirmedRegistrationIds`(같은 저장에서 확정된 신청 — N16 만 받는다) | `EventWebNotificationSubscriber` (`BEFORE_COMMIT`, 웹 알림 N20) |
| `study_notice.sent` | `StudyNoticeSent` (domain.notice) | 네비게이터·담당 캡틴이 반 공지를 보냄 — 공지 1건마다 1개 ([study-notice](../study-notice/spec.md)) | `study_notice` · noticeId · 보낸 사람 | `noticeId` · `studyId` · `studyGroupId` · `senderAccountId` · `sendEmail` · `sendDiscord` · `recipientCount` (제목·본문·주소는 싣지 않는다) | `StudyNoticeEmailListener` (`BEFORE_COMMIT`, 동기 — 받는 사람마다 메일 행 생성) · `StudyNoticeDiscordListener` (`@Async`, 로비 채널에 글 + 멘션). ops 알림은 보내지 않는다 · `StudyWebNotificationSubscriber` (`BEFORE_COMMIT`, 웹 알림 N01) |
| `feedback.replied` | `FeedbackReplied` (domain.feedback) | 캡틴의 첫 회신 저장. 회신 수정은 발행하지 않는다 ([feedback](../feedback/spec.md#회신-알림)) | `feedback` · feedbackId · 답변한 캡틴 | `feedbackId` · `accountId`(제출자). 답변·주소·닉네임은 싣지 않는다 | `FeedbackReplyEmailListener` (`BEFORE_COMMIT`, 동기 — 회신과 같은 트랜잭션에 메일 예약. 실패하면 회신도 롤백). ops 알림 없음 · `AccountWebNotificationSubscriber` (`BEFORE_COMMIT`, 제출자 계정이 남아 있을 때만 웹 알림 N22) |
| `club_event.registration_submitted` | `ClubEventRegistrationSubmittedEvent` (domain.event) | 크루가 행사에 신청 — 신청 1건마다 1개. 같은 `Idempotency-Key` 재시도는 새 신청이 없어 다시 나지 않는다 ([event-registration](../event-registration/spec.md#신청-제출)) | `club_event` · clubEventId · 신청자 | `clubEventId` · `registrationId` · `status`(`PENDING`·`CONFIRMED`). 연락처·답변은 싣지 않는다 | `AnalyticsEventListener` (@Async, `Event Registration Completed`). `ClubEventRegistrationEmailListener` (`BEFORE_COMMIT`, 동기 — `PENDING` 이면 확인 대기, `CONFIRMED` 면 참가 확정 메일 행. 템플릿이 없으면 메일만 건너뛰고 `club_event_mail.template_missing`) · `EventWebNotificationSubscriber` (`BEFORE_COMMIT`, 웹 알림 N15 접수 대기 · N16 자동 확정) |
| `club_event.registrations_cancelled` | `ClubEventRegistrationsCancelledEvent` (domain.event) | 행사 신청이 실제로 취소됨 — 취소 처리 1건마다 1개. 입구는 본인 취소(`cause = SELF`)와 운영진 개별 취소(`cause = ADMIN`, [event-participant](../event-participant/spec.md#참가-처리)). 회원 탈퇴 취소 · 행사 전체 취소는 발행하지 않는다 (행사 전체 취소는 `club_event.cancelled`) | `club_event` · clubEventId · 취소한 사람 | `clubEventId` · `registrationIds`(실제로 바꾼 신청) · `cause` | `AnalyticsEventListener` (@Async, 신청마다 `Event Registration Cancelled`). `ClubEventRegistrationEmailListener` (`BEFORE_COMMIT`, 신청마다 신청 취소 메일 행) · `EventWebNotificationSubscriber` (`BEFORE_COMMIT`, 웹 알림 N18) |
| `club_event.cancelled` | `ClubEventCancelledEvent` (domain.event) | 캡틴이 행사를 실제로 `CANCELLED` 로 바꿨다 — 취소 1건마다 1개. 이미 요청한 상태(S1) · 409 실패는 발행하지 않는다 ([event-status](../event-status/spec.md#도메인-이벤트)) | `club_event` · clubEventId · 취소한 캡틴 | `clubEventId` · `cancelledRegistrationIds`(같은 트랜잭션에서 `EVENT_CANCELLED` 로 바꾼 신청, 빈 배열 가능). 연락처·답변·안내 본문은 싣지 않는다 | `AnalyticsEventListener` (@Async, 신청마다 `Event Registration Cancelled{cancel_type=event_cancelled}`). 메일 · ops 알림 구독자 없음 — 취소 안내는 캡틴이 직접 보낸다 (S2) · `EventWebNotificationSubscriber` (`BEFORE_COMMIT`, 웹 알림 N21 발생 건 — 취소메일 연결은 전달·보정 작업) |
| `club_event.registrations_confirmed` | `ClubEventRegistrationsConfirmedEvent` (domain.event) | 확인 대기 신청이 참가 확정이 됐다 — 행사 수정의 확정 방식 `REVIEW → AUTO` 일괄 확정(바꾼 신청이 1건 이상일 때 수정 1건마다, [event](../event/spec.md#확정-방식-전환-수정의-연관-효과))과 운영진 참가 확정(처리 1건마다, [event-participant](../event-participant/spec.md#참가-처리)) | `club_event` · clubEventId · 저장 · 처리한 캡틴 | `clubEventId` · `registrationIds`(잠금 뒤 실제로 바꾼 신청). 연락처·답변은 싣지 않는다 | `ClubEventRegistrationEmailListener` (`BEFORE_COMMIT`, 신청마다 참가 확정 메일 행. 행 저장 실패 시 처리 전체 롤백). ops 알림 없음 · `EventWebNotificationSubscriber` (`BEFORE_COMMIT`, 웹 알림 N16) |
| `club_event.registrations_declined` | `ClubEventRegistrationsDeclinedEvent` (domain.event) | 확인 대기 신청이 참가 불가가 됐다 — 운영진 참가 불가(`cause = ADMIN`, 처리 1건마다)와 행사 종료 자동 전환(`cause = EVENT_ENDED`, 행사마다 · 바꾼 신청이 1건 이상일 때) ([event-participant](../event-participant/spec.md)) | `club_event` · clubEventId · 처리한 캡틴(종료 자동 전환은 null) | `clubEventId` · `registrationIds`(실제로 바꾼 신청) · `cause`. 연락처·답변은 싣지 않는다 | `ClubEventRegistrationEmailListener` (`BEFORE_COMMIT`, 신청마다 참가 불가 메일 행). ops 알림 없음 · `EventWebNotificationSubscriber` (`BEFORE_COMMIT`, 웹 알림 N17) |
| `club_event_mail.sent` | `ClubEventMailSentEvent` (domain.event.mail) | 캡틴이 행사 안내 · 취소 안내 메일을 보냈다 — 발송 1건마다 1개. 같은 `Idempotency-Key` 재시도는 다시 나지 않는다 ([event-mail](../event-mail/spec.md#메일-보내기)) | `club_event_mail` · mailId · 보낸 캡틴 | `mailId` · `clubEventId` · `type` · `recipientCount`. 제목·본문·안내 내용·주소는 싣지 않는다 | `ClubEventMailEmailListener` (`BEFORE_COMMIT`, 받는 사람마다 메일 행. 실패 시 발송 전체 롤백) · `EventWebNotificationSubscriber` (`BEFORE_COMMIT`, 웹 알림 N19 안내 메일 · N21 취소 알림의 원문 연결). ops 알림 없음 |
| `club_event_mail.template_missing` | `ClubEventMailTemplateMissing` (domain.event.mail) | 자동 메일 템플릿이 없어 처리 한 번에서 바뀐 신청들의 메일을 건너뛰었다 — 처리 1건마다 1개(종료 자동 전환이면 여러 신청). 처리는 커밋된다 ([event-mail M2](../event-mail/spec.md#템플릿이-없을-때-m2)) | `club_event` · clubEventId · 없음 | `eventType`(알림 조건 이름) · `clubEventId` · `registrationIds`(건너뛴 신청). 연락처는 싣지 않는다 | `OpsAlertListener` (@Async, WARN 「행사 자동 메일 템플릿 없음」, `(eventType, clubEventId)` 10분 묶음) |

| `analytics.deletion_requested` | `AnalyticsDeletionRequested` (domain.analytics) | 분석 중단 또는 탈퇴 트랜잭션 | `account_analytics` · accountId | `accountId` · `readyAt`. 외부 식별자는 싣지 않음 | `AnalyticsDeletionListener` (`AFTER_COMMIT`, 기존 cleanup 스케줄러에 첫 실행 예약). 유실 시 분석 행을 일일 cleanup이 회수. ops 알림 없음 |

가입 이벤트는 새로 만들지 않고 기존 `UserRegisteredEvent` 를 그대로 쓴다 — 같은 사실에 이벤트가 둘이면 구독자가 어느 쪽을 들을지 갈린다.

## 이벤트로 옮길 후보 (아직 직접 호출)

| 지금 | 위치 | 메모 |
|---|---|---|
| 디스코드 봇 스터디 생성 (`DiscordBotClient.createStudy`) | `StudyDiscordLinkService` | 응답에 봇이 만든 채널·역할 ID 가 필요해 지금은 동기여야 한다. 비동기로 바꾸려면 "연결 대기" 상태와 콜백이 필요하다 |
