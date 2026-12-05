# 회원 웹 알림 Tasks

> Plan: [plan.md](./plan.md) | Spec: [spec.md](./spec.md)
> 날짜: 2026-12-05

## 포맷: `[ID] [P?] 설명`

- **[P]**: 병렬 실행 가능 (다른 태스크와 파일이 겹치지 않음)
- Phase 는 의존성 기준. Phase N 이 끝나야 Phase N+1 시작. 단 **Phase 5(FE)는 Phase 0 뒤 BE 와 병렬**로 MSW 기준 진행하고, 실제 API 교체만 Phase 2 뒤에 한다
- 경로 약어: `dom/` = `backend/domain/src/main/java/com/studyclub/domain/`, `api/` = `backend/api/src/main/java/com/studyclub/api/`, `mig/` = `backend/domain/src/main/resources/db/migration/`, `core/` = `frontend/apps/core-front/src/`, `bo/` = `frontend/apps/back-office-front/src/`, `mock/` = `frontend/packages/mock/src/`
- `{n}` 은 구현 시점 beta · develop 의 다음 마이그레이션 번호 (현재 기준 V75)

---

## Phase 0: 스펙 미확정 해소 및 `스펙확정` 전환

- [ ] T000 [P] 미확정 1: 인프라 담당이 운영 · stage 의 `cors.allowed-origins` · `BACK_OFFICE_ORIGINS` · `AUTH_COOKIE_DOMAIN` 에 백오피스 Origin · 상위 도메인이 들어 있는지 확인 (값은 레포에 적지 않는다)
- [ ] T001 [P] 미확정 5: 회차 담당과 회차 추가 `Idempotency-Key` 도입 여부 결정 → 채택 시 `specs/study-meeting/spec.md` 수정 PR
- [ ] T002 [P] 미확정 6: notification 담당과 행사 메일 `NOTIFICATION` 행 최소 90일 보관 합의 → `specs/notification/spec.md` 한 줄
- [ ] T003 [P] 미확정 2 · 3 · 4(2단계 유형): 출석 · 회고 · 클럽 기수 담당 및 기획과 결정. 1단계 착수를 막지 않는다
- [ ] T004 결정을 `spec.md` 「미확정」 · 「결정 사항」과 `docs/share/2026-12-05-web-notification-spec-decisions.md` 에 반영. 1단계 범위 미확정이 0 이면 엔드포인트 상태 `스펙확정`, `specs/README.md` 상태 갱신
- [ ] T005 FE · BE 가 spec 의 유형 표 · payload · action · 에러 코드를 함께 읽고 이견을 스펙 PR 로 정리 (계약 동결)

## Phase 1: DB 마이그레이션 · 도메인 모델 · ERD 문서

- [ ] T010 `mig/V{n}__create_web_notification.sql` — spec 「데이터 모델」 DDL 4테이블 · 인덱스 · 유일 제약 · FK(수신자 → 발생 건만)
- [ ] T011 `dom/webnotification/WebNotificationType.java` (23개 enum, `category()`, N03 생성 금지 표시) · `WebNotificationCategory.java` · `NotificationActionType.java` · `NotificationDestination.java`
- [ ] T012 `dom/webnotification/WebNotification.java` (`BaseEntity`, setter 없음, `markRead` · `linkContent` · `action()` · `expiresAtOf`) + `WebNotificationRepository.java`
- [ ] T013 [P] `dom/webnotification/payload/WebNotificationPayload.java` sealed interface + 유형별 record · `Subject` · `MeetingRef` (JSON 직렬화, PII 키 없음)
- [ ] T014 [P] `dom/webnotification/WebNotificationDispatch.java` · `WebNotificationDispatchRecipient.java` · `WebNotificationDispatchRepository.java` (`claim` · `complete` · `fail` · `reschedule` · `cancel`)
- [ ] T015 [P] `dom/webnotification/WebNotificationReadAll.java` · `WebNotificationReadAllRepository.java`
- [ ] T016 [P] `dom/webnotification/NotificationVisibility.java` (역할 범위 · 노출 창 판정) · 포트 `WebNotificationSourceReader.java`
- [ ] T017 [P] `docs/erd/WEB_NOTIFICATION.md` · `WEB_NOTIFICATION_DISPATCH.md` · `WEB_NOTIFICATION_DISPATCH_RECIPIENT.md` · `WEB_NOTIFICATION_READ_ALL.md` · `docs/erd/README.md` 행, `.prober/map/concepts.json`
- [ ] T018 단위 테스트 `WebNotificationTest` — `action()` 유형 23개 표(N21 연결 전후 포함), `markRead` 멱등, `linkContent` 최초 고정, `expiresAtOf`(2024-02-29 → 2025-02-28 같은 시각), 정확히 90일 제외
- [ ] T019 [P] 단위 테스트 `NotificationVisibilityTest` · `WebNotificationDispatchTest`(백오프 · 5회 `FAILED` · `PENDING` 만 재계산)

## Phase 2: 코어 수신함 API 5종 · 보관 일일 정리 · 탈퇴 연동 · 테스트

- [ ] T020 `backend/common/.../error/ErrorCode.java` 에 `NOTIFICATION_NOT_FOUND`(404) · `NOTIFICATION_CONTENT_UNAVAILABLE`(404) · `NOTIFICATION_CATEGORY_NOT_ALLOWED`(403) · `NOTIFICATION_SNAPSHOT_EXPIRED`(400) · `NOTIFICATION_READ_ALL_SCOPE_CHANGED`(409)
- [ ] T021 [P] `api/webnotification/NotificationCursor.java` (base64url 코덱) + 단위 테스트
- [ ] T022 `api/webnotification/dto/` — 목록 · 행 · `subject` · `action` · 개수 · 원문 · 읽음 · 모두 읽음 응답 record
- [ ] T023 `api/webnotification/WebNotificationSourceReaderImpl.java` — 역할 · 명부 · 담당 캡틴 · 공지/메일 수신 기록 · 본인 메일 행 조회 (N+1 없음)
- [ ] T024 `api/webnotification/WebNotificationQueryService.java` — 목록(커서 · `snapshotAt` 검증 · `totalCount` · `unreadCount` · 판정) · 개수
- [ ] T025 `api/webnotification/WebNotificationContentService.java` — 공지(`탈퇴한 회원`) · 행사 메일(본인 `NOTIFICATION` 행 + `NotificationTemplateRenderer`) · 수신 검증 · 404 분기
- [ ] T026 `api/webnotification/WebNotificationReadService.java` — 개별 읽음(조건부 UPDATE) · 모두 읽음(키 저장 · 역할 범위 비교 409 · `READ_AT = asOf`)
- [ ] T027 `api/webnotification/MyNotificationController.java` (`/api/me/notifications`, `@RequireOnboarding`, `@SecurityRequirement(name = "bearerAuth")`, `Idempotency-Key` UUID 검증)
- [ ] T028 [P] SecurityConfig 변경 없음 확인 (기본 인증 필요)
- [ ] T029 통합 테스트 `MyNotificationControllerTest` — 성공(목록 · 개수 · 원문 TEXT/HTML · 읽음 · 모두 읽음), 401, 403 `ONBOARDING_REQUIRED`, 403 `NOTIFICATION_CATEGORY_NOT_ALLOWED`, 404 남의 알림 · 90일 · 만료 · 이전 캡틴 `N24`, 404 원문(원본 삭제 · 비수신자 · N21 미연결), 400 커서 · 스냅샷 · 키, 409 모두 읽음 역할 변경, 커서 60건 3페이지 + `snapshotAt` 뒤 생성분 미포함, 읽음 재요청 최초 `readAt`, 모두 읽음 같은 키 재시도 · `asOf` 뒤 생성분 미변경, `bo_` 토큰(Origin = 백오피스)으로 `PUT …/read` 성공
- [ ] T030 `api/cleanup/CleanupScheduler.java` 에 `webNotification` 작업 + `api/webnotification/WebNotificationRetentionService.java` (만료 알림 · 오래된 발생 건 · 모두 읽음 행, 키셋 100건, ID · 예외 클래스만 로그)
- [ ] T031 [P] 통합 테스트 — 정리 후 `STUDY_NOTICE` · `EVENT_MAIL` 원본 유지, 2/29 생성 건 만료일 처리
- [ ] T032 `api/auth/AccountDeletionService.java` — 계정 잠금 뒤 `WEB_NOTIFICATION` · `..._DISPATCH_RECIPIENT` · `..._READ_ALL` 삭제 단계 + 통합 테스트(탈퇴 뒤 행 0, 대기 발생 건 전달 시 생성 안 됨)
- [ ] T033 [P] `specs/user-leave/spec.md` 처리 순서 · 보존 요약, `specs/data-retention/spec.md` 정리 작업 한 줄

## Phase 3: 도메인 이벤트 · 업무 트리거 1차 (`N01` · `N02` · `N04` · `N05` · `N08~N12` · `N15~N24`) + 복구 · 알람

- [ ] T040 `api/webnotification/WebNotificationDispatchListener.java` 공통 — BEFORE_COMMIT, 출시 스위치(`web-notification.launched-at`), 발생 건 + 수신자 저장, `UNIQUE(TYPE, SOURCE_KEY)` 충돌 무시
- [ ] T041 `api/webnotification/WebNotificationDeliveryService.java` — AFTER_COMMIT `@Async` 즉시 전달, 수신자 재검증(계정 `FOR SHARE` · 분반 자격 · 담당 캡틴), INSERT 충돌 건너뜀, 500명 단위 트랜잭션, N21 전달 시 최초 취소메일 `CONTENT_ID`
- [ ] T042 `api/webnotification/WebNotificationDispatchScheduler.java` — 1분 fixedDelay, `LOCKED_AT` 선점(5분), 백오프, 5회 `FAILED` → `OpsAlertNotifier.send(ERROR, …)`
- [ ] T043 [P] 설정: `application.yml` `web-notification.launched-at: ${WEB_NOTIFICATION_LAUNCHED_AT:}`, `.env.example` · `docker-compose.yml` 이름만
- [ ] T044 [P] N01 구독 `study_notice.sent` (`STUDY_NOTICE_RECIPIENT` 전원, `CONTENT_ID = noticeId`)
- [ ] T045 [P] N02 · N24 구독 `study_application.submitted` (N24 는 당시 `OWNER_CAPTAIN_ID`, null 이면 생략)
- [ ] T046 N04 `AdminStudyParticipantService.bulkUpdate()` 에 `study_participant.group_changed` 발행 + 구독, N05 `study_participant.role_changed`(`MEMBER → LEADER`) 구독
- [ ] T047 N08 `StudyMeetingService.createMeetings()` · `AdminStudyGroupService.setKickoff()`(최초)에 `study_meeting.added` 발행(미래 회차 · 번호) + 구독
- [ ] T048 N09 `StudyMeetingService.updateMeeting()` · `AdminStudyGroupService.setKickoff()`(이동) · `moveUpcomingMeetings()` 에 `study_meeting.rescheduled`(실제 UTC 변경만) + 구독
- [ ] T049 N10 `StudyMeetingService.deleteMeetings()` 에 삭제 전 `study_meeting.cancelled` + 구독
- [ ] T050 N11 · N12 `updateMeeting()` 발표자 차 → `study_meeting.presenters_changed` + 구독(행위자 본인 제외, N12 자격 확인)
- [ ] T051 [P] N15 · N16 · N17 · N18 구독 (`registration_submitted` · `registrations_confirmed` · `registrations_declined` · `registrations_cancelled`)
- [ ] T052 [P] N19 구독 `club_event_mail.sent`(`ANNOUNCEMENT`), N21 발생 건 `club_event.cancelled` + `CANCELLATION` 메일 BEFORE_COMMIT 원문 연결(`CONTENT_ID IS NULL` 조건부)
- [ ] T053 N20 `AdminClubEventService.update()` 에 `club_event.details_changed`(`changedFields` · `newlyConfirmedRegistrationIds`) + 구독(수신자별 항목 분배)
- [ ] T054 [P] N22 `feedback.replied`, N23 `user.registered` 구독
- [ ] T055 통합 테스트 — A01~A07 · A10~A17 · A23~A36 · A45 · A48 (사이트 · 백오피스 두 입구 모두), 복구: 전달 중 예외 → 재처리 시 누락분만 · `NOTIFICATION`(메일) 행 수 불변, `FAILED` 시 ERROR 알람 1회
- [ ] T056 [P] 단위 테스트 — N20 항목 분배(온라인 · 오프라인 · 대기 · 취소), 링크 비교(공백 · 삭제 · 최초 등록), 발표자 차, 회차 번호 고정
- [ ] T057 [P] `specs/domain-events/spec.md` 이벤트 표(새 이벤트 · 웹 알림 구독자), `specs/ops-alerts/spec.md`(웹 알림 생성 실패 ERROR · DB 재처리 절차)

## Phase 4: 도메인 연결 2차 (`N13` · `N14` · `N06` 선행 작업 포함)

- [ ] T060 [미확정 2] `mig/V{n+1}__add_study_attendance_recorded_at.sql` + `dom/attendance/StudyAttendance` 에 `RECORDED_AT`, `StudyAttendanceRepository.markPresent` · `upsertStatus` 가 채움, 기본 `ABSENT` 생성 경로(`StudyMeetingService.createMeetings` · `AdminStudyParticipantService.createAbsent`)는 NULL
- [ ] T061 `DiscordAttendanceService.mark()` · `AttendanceUpsertService.writeUpdates()` 에 `study_attendance.recorded`(실제 처리 칸, 전후) + 구독 → `ATTENDANCE_RECORDED`
- [ ] T062 [P] FE 출석 화면이 손댄 칸을 같은 값이라도 전송: `core/features/attendance/` · `bo/features/` 출석부 (API 모양 변경 없음)
- [ ] T063 통합 테스트 A12(킥오프 출석) · A18 · A19 · A20 + `specs/attendance` · `specs/discord-attendance` 갱신
- [ ] T064 [미확정 3] `api/retro/MeetingRetroService.meetingEndAt()` · `deadline()` 을 `SCHEDULED_AT + 120분` 기준으로, `specs/meeting-retro/spec.md` 판정 절 수정, 기존 회고 테스트 갱신
- [ ] T065 N14 예약: 회차 생성(정규) → 발생 건(`RESOLVE_AT_DELIVERY`, `+180분`), `rescheduled` → `PENDING` 재계산, `cancelled` → `CANCELLED`, 전달 시점 수신자(시작 시점 명부 ∩ 미작성 ∩ 마감 전)
- [ ] T066 통합 테스트 A21 · A22 (시계 고정)
- [ ] T067 [미확정 4] 기획이 정한 완주 확정 저장 지점에 `study_participant.completed` 발행 + 구독 → `STUDY_COMPLETED`(클럽 `cohortName`), `specs/club-cohort` · `specs/study-participant` 갱신
- [ ] T068 통합 테스트 A08 · A09

## Phase 5: FE (core-front · back-office-front · MSW · 화면/prober 테스트)

- [ ] T070 [P] `core/features/notifications/schemas.ts` (Zod, `type` 별 payload union, 모르는 `type` 건너뜀) · `repository.ts` (5개 함수, `lib/http.ts`) · `queries.ts` (`useNotificationsInfinite` · `useUnreadNotificationCount` · 읽음 · 모두 읽음 mutation)
- [ ] T071 [P] `mock/msw/handlers/me-notifications.ts` + `handlers/index.ts` 등록, `mock/data/notifications.ts` 예시를 API 응답 모양 프리셋으로 (기본 · 크루 · 빈 · 99+ · 60건 · 원문 404 · 읽음 실패 · 409 · 캡틴 해제)
- [ ] T072 `core/features/notifications/copy.ts` — spec 문구 표 ko/en, 회차 `label`, 조사 판정 + 단위 테스트(23개 유형 × ko/en, 킥오프 · 복수 · 정정)
- [ ] T073 헤더 알림 버튼 · 배지 · 데스크톱 패널 (`core/components/SiteHeader.tsx`, `core/features/notifications/components/NotificationBell.tsx` · `NotificationPanel.tsx`), 모바일은 알림함 이동
- [ ] T074 내 알림함 `core/app/[locale]/my/notifications/page.tsx` + `NotificationInbox.tsx` · `NotificationList.tsx` — 필터 · `totalCount` · 커서 이어보기 · 모두 읽음 · 빈 상태 문구 · 복귀 복원(sessionStorage)
- [ ] T075 원문 팝업 `NotificationContentModal.tsx` (TEXT 텍스트 노드 · HTML sandbox iframe · 표시 뒤 읽음 · 오류 + 상세 버튼)
- [ ] T076 목적지 연결: 일정 · 출석 · 회고 · 행사 상세 · 내 문의 · 마이페이지가 `?notification={id}` 로드 성공 시 읽음 + 쿼리 제거, 조회 불가 안내 카드 `NotificationUnavailable.tsx`
- [ ] T077 [P] `NEXT_PUBLIC_BACK_OFFICE_BASE_URL` 설정(`.env.example` · 배포 설정 이름) + `N24` 새 탭 링크
- [ ] T078 [P] back-office-front `bo/features/studies/StudyConsole.tsx` + `bo/features/notifications/repository.ts` — 신청자 탭 로드 성공 뒤 읽음 1회 · 쿼리 제거, 실패 시 미호출
- [ ] T079 화면 테스트(vitest) — 배지 99+, 운영 필터 노출 · 해제 복귀, 커서 · 중복 요청 방지 · 실패 재시도, 안 읽음 필터 팝업 닫기 제거, sandbox 속성, 탭 재활성화 실패 시 기존 유지, back-office 성공 · 403 · 404 · 로그인 `next` 보존
- [ ] T080 실제 API 교체 확인(Phase 2 뒤): MSW 끄고 stage 대조, `node scripts/check-component-drift.mjs` · `pnpm test` · 줄표 자기검사
- [ ] T081 [P] prober 테스트 케이스 (헤더 · 알림함 · 원문 · N24 백오피스 읽음)

## Phase 6: 문서 · 인수 기준(A01~A48) 검증 · 마무리

- [ ] T090 acceptance A01~A48 을 stage 에서 격리 계정으로 실행해 결과 기록 (`acceptance.md` 상태 갱신은 기획과 함께)
- [ ] T091 [P] `01-planning/stories/crew-read-notifications/PRD.md` §3 개발 범위 BE 줄 상태, `specs/README.md` 상태
- [ ] T092 [P] `docs/share/2026-12-05-web-notification-spec-decisions.md` 반영 칸 · 상태
- [ ] T093 `/spec review web-notification` 으로 스펙 ↔ 구현 대조 후 엔드포인트 상태 `구현완료`
- [ ] T094 `WEB_NOTIFICATION_LAUNCHED_AT` 운영 값 설정(출시 시각)과 stage 확인 뒤 develop 반영

---

## Checkpoint

- [ ] 모든 Phase 완료
- [ ] spec.md 상태를 `구현완료` 로 변경
- [ ] `/spec review web-notification` 검증 통과
- [ ] `node scripts/check-dev-scope.mjs` 새 오류 없음
