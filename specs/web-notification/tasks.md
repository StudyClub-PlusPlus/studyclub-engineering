# 회원 웹 알림 Tasks

> Plan: [plan.md](./plan.md) | Spec: [spec.md](./spec.md)
> 날짜: 2026-12-05 · 갱신: 2026-12-07 추가 리뷰(`N14` 참여 중단자 제외, `N06` #591 구현 기준) 반영

## 포맷: `[ID] [P?] 설명`

- **[P]**: 병렬 실행 가능 (다른 태스크와 파일이 겹치지 않음)
- Phase 는 의존성 기준. Phase N 이 끝나야 Phase N+1 시작. 단 **Phase 5(FE)는 Phase 0 뒤 BE 와 병렬**로 MSW 기준 진행하고, 실제 API 교체만 Phase 2 뒤에 한다
- 경로 약어: `dom/` = `backend/domain/src/main/java/com/studyclub/domain/`, `api/` = `backend/api/src/main/java/com/studyclub/api/`, `mig/` = `backend/domain/src/main/resources/db/migration/`, `core/` = `frontend/apps/core-front/src/`, `bo/` = `frontend/apps/back-office-front/src/`, `mock/` = `frontend/packages/mock/src/`
- `{n}` 은 구현 시점 beta · develop 의 다음 마이그레이션 번호 (현재 기준 V77)

---

## Phase 0: 스펙 확정 · 계약 동결

미확정 1~6 은 모두 결정됐다(spec 「미확정」 표). 남은 일은 리뷰 승인과 계약 동결이다.

- [x] T000 미확정 1~6 결정 반영: `N24` 기존 주소 설정 재사용 · 온보딩 조건 유지, `N13` 수동 변경 한정, `N14` 기존 회고 규칙 유지, `N06` `COMPLETED` 전환 연결, `N08` 일정 API 무변경, 행사 메일 기록 90일 보관 (PR #590 · 이 PR)
- [x] T001 리뷰 3건 반영: 모두 읽음 범위 선확정 트랜잭션 분리 + 생성 경계 `snapshotMaxId`(목록 커서 포함), `N21` 행사 행 잠금 + 미연결 보정, `N14` 활성화 전 등록 회차 누락 예약 보정 (이 PR)
- [x] T002 `specs/notification/spec.md` 에 행사 메일 회원별 기록 최소 90일 보관 요건 (이 PR)
- [ ] T003 PR #589 최종 리뷰 승인 뒤 엔드포인트 상태 `스펙확정`, `specs/README.md` 상태 갱신
- [ ] T004 FE · BE 가 spec 의 유형 표 · payload · action · 에러 코드 · 커서 모양을 함께 읽고 이견을 스펙 PR 로 정리 (계약 동결)

## Phase 1: DB 마이그레이션 · 도메인 모델 · ERD 문서

- [ ] T010 `mig/V{n}__create_web_notification.sql` — spec 「데이터 모델」 DDL 4테이블 · 인덱스(`idx_web_notification_account_id` 포함) · 유일 제약 · FK(수신자 → 발생 건만) · `WEB_NOTIFICATION_READ_ALL.SNAPSHOT_MAX_ID`. `STUDY_MEETING` 에 `SCHEDULED_AT` 으로 시작하는 인덱스가 없으면 함께 추가
- [ ] T011 `dom/webnotification/WebNotificationType.java` (23개 enum, N13 = `ATTENDANCE_CHANGED`, `category()`, N03 생성 금지 표시) · `WebNotificationCategory.java` · `NotificationActionType.java` · `NotificationDestination.java`
- [ ] T012 `dom/webnotification/WebNotification.java` (`BaseEntity`, setter 없음, `markRead` · `linkContent` · `action()` · `expiresAtOf`) + `WebNotificationRepository.java`(`maxIdOf(accountId)` 포함)
- [ ] T013 [P] `dom/webnotification/payload/WebNotificationPayload.java` sealed interface + 유형별 record · `Subject` · `MeetingRef` (JSON 직렬화, PII 키 없음)
- [ ] T014 [P] `dom/webnotification/WebNotificationDispatch.java` · `WebNotificationDispatchRecipient.java` · `WebNotificationDispatchRepository.java` (`claim` · `complete` · `fail` · `reschedule` · `cancel`)
- [ ] T015 [P] `dom/webnotification/WebNotificationReadAll.java`(`AS_OF` · `SNAPSHOT_MAX_ID` · `INCLUDES_MANAGEMENT`) · `WebNotificationReadAllRepository.java`
- [ ] T016 [P] `dom/webnotification/NotificationVisibility.java` (역할 범위 · 노출 창 판정) · 포트 `WebNotificationSourceReader.java`
- [ ] T017 [P] `docs/erd/WEB_NOTIFICATION.md` · `WEB_NOTIFICATION_DISPATCH.md` · `WEB_NOTIFICATION_DISPATCH_RECIPIENT.md` · `WEB_NOTIFICATION_READ_ALL.md` · `docs/erd/README.md` 행, `.prober/map/concepts.json`
- [ ] T018 단위 테스트 `WebNotificationTest` — `action()` 유형 23개 표(N21 연결 전후 포함), `markRead` 멱등, `linkContent` 최초 고정, `expiresAtOf`(2024-02-29 → 2025-02-28 같은 시각), 정확히 90일 제외
- [ ] T019 [P] 단위 테스트 `NotificationVisibilityTest` · `WebNotificationDispatchTest`(백오프 · 5회 `FAILED` · `PENDING` 만 재계산)

## Phase 2: 코어 수신함 API 5종 · 보관 일일 정리 · 탈퇴 연동 · 테스트

- [ ] T020 `backend/common/.../error/ErrorCode.java` 에 `NOTIFICATION_NOT_FOUND`(404) · `NOTIFICATION_CONTENT_UNAVAILABLE`(404) · `NOTIFICATION_CATEGORY_NOT_ALLOWED`(403) · `NOTIFICATION_SNAPSHOT_EXPIRED`(400) · `NOTIFICATION_READ_ALL_SCOPE_CHANGED`(409)
- [ ] T021 [P] `api/webnotification/NotificationCursor.java` (base64url 코덱: `snapshotAt` · `snapshotMaxId` · `deliverAt` · `id`) + 단위 테스트
- [ ] T022 `api/webnotification/dto/` — 목록 · 행 · `subject` · `action` · 개수 · 원문 · 읽음 · 모두 읽음 응답 record
- [ ] T023 `api/webnotification/WebNotificationSourceReaderImpl.java` — 역할 · 명부 · 담당 캡틴 · 공지/메일 수신 기록 · 본인 메일 행 조회 (N+1 없음)
- [ ] T024 `api/webnotification/WebNotificationSnapshots.java` — 짧은 쓰기 트랜잭션에서 첫 문장 계정 행 `FOR UPDATE` → `MAX(ID)` · `now` (목록 첫 페이지 · 모두 읽음 첫 시도 공통)
- [ ] T025 `api/webnotification/WebNotificationQueryService.java` — 목록(커서 · 스냅샷 1시간 검증 · `ID <= snapshotMaxId` · `totalCount` · `unreadCount` · 판정) · 개수
- [ ] T026 `api/webnotification/WebNotificationContentService.java` — 공지(`탈퇴한 회원`) · 행사 메일(본인 `NOTIFICATION` 행 + `NotificationTemplateRenderer`, 없으면 대체 없이 404) · 수신 검증 · 404 분기
- [ ] T027 `api/webnotification/WebNotificationReadService.java` — 개별 읽음(조건부 UPDATE)
- [ ] T028 모두 읽음 3개 빈: `WebNotificationReadAllService`(조립, 트랜잭션 없음) → `WebNotificationReadAllScopeService.fix`(`REQUIRES_NEW`, 키 조회 · 없으면 스냅샷 경계로 범위 저장 · 역할 범위 비교 409, 커밋) → `WebNotificationReadAllApplyService.apply`(`@Transactional`, `READ_AT = asOf` · `ID <= snapshotMaxId`)
- [ ] T029 `api/webnotification/MyNotificationController.java` (`/api/me/notifications`, `@RequireOnboarding`, `@SecurityRequirement(name = "bearerAuth")`, `Idempotency-Key` UUID 검증)
- [ ] T030 [P] SecurityConfig 변경 없음 확인 (기본 인증 필요)
- [ ] T031 통합 테스트 `MyNotificationControllerTest` — 성공(목록 · 개수 · 원문 TEXT/HTML · 읽음 · 모두 읽음), 401, 403 `ONBOARDING_REQUIRED`, 403 `NOTIFICATION_CATEGORY_NOT_ALLOWED`, 404 남의 알림 · 90일 · 만료 · 이전 캡틴 `N24`, 404 원문(원본 삭제 · 비수신자 · N21 미연결 · 본인 메일 행 없음 A55), 400 커서 · 스냅샷 · 키, 409 모두 읽음 역할 변경, 커서 60건 3페이지, 읽음 재요청 최초 `readAt`, `bo_` 토큰(Origin = 백오피스)으로 `PUT …/read` 성공, 온보딩 미완료 캡틴의 `N24` 는 생성되고 완료 뒤 조회됨(A49)
- [ ] T032 통합 테스트 — 생성 경계: (a) A42 모두 읽음 2단계 강제 실패 → 범위 행 남음 → `DELIVER_AT` 이 `asOf` 이전인 행을 새로 `INSERT` → 같은 키 재시도 → 새 행 미변경, (b) A51 첫 페이지 → 과거 `DELIVER_AT` 행 `INSERT` → 커서 2페이지 · `totalCount` 미포함 → 새 첫 페이지에는 포함, (c) 전달 트랜잭션이 계정 `FOR SHARE` 를 쥔 동안 스냅샷 경계가 기다렸다가 커밋 뒤 값을 읽음
- [ ] T033 `api/cleanup/CleanupScheduler.java` 에 `webNotification` 작업 + `api/webnotification/WebNotificationRetentionService.java` (만료 알림 · 오래된 발생 건 · 모두 읽음 행, 키셋 100건, ID · 예외 클래스만 로그)
- [ ] T034 [P] 통합 테스트 — 정리 후 `STUDY_NOTICE` · `EVENT_MAIL` 원본 유지, 2/29 생성 건 만료일 처리
- [ ] T035 `api/auth/AccountDeletionService.java` — 계정 잠금 뒤 `WEB_NOTIFICATION` · `..._DISPATCH_RECIPIENT` · `..._READ_ALL` 삭제 단계 + 통합 테스트(탈퇴 뒤 행 0, 대기 발생 건 전달 시 생성 안 됨)
- [ ] T036 [P] `specs/user-leave/spec.md` 처리 순서 · 보존 요약, `specs/data-retention/spec.md` 정리 작업 한 줄

## Phase 3: 도메인 이벤트 · 업무 트리거 1차 (`N01` · `N02` · `N04` · `N05` · `N08~N12` · `N15~N24`) + 복구 · 보정 · 알람

- [ ] T040 `api/webnotification/WebNotificationDispatchListener.java` 공통 — BEFORE_COMMIT, 출시 스위치(`web-notification.launched-at`), 발생 건 + 수신자 저장, `UNIQUE(TYPE, SOURCE_KEY)` 충돌 무시
- [ ] T041 `api/webnotification/WebNotificationDeliveryService.java` — AFTER_COMMIT `@Async` 즉시 전달, 수신자 재검증(계정 `FOR SHARE` · 분반 자격 · 담당 캡틴), INSERT 충돌 건너뜀, **100명 단위 트랜잭션**
- [ ] T042 `api/webnotification/WebNotificationDispatchScheduler.java` — 1분 fixedDelay, `LOCKED_AT` 선점(5분), 백오프, 5회 `FAILED` → `OpsAlertNotifier.send(ERROR, …)`
- [ ] T043 `api/webnotification/WebNotificationReconcileScheduler.java` — 10분 fixedDelay + `ApplicationReadyEvent` 1회, 출시 스위치 꺼지면 무동작. 이 Phase 에서는 `N21` 미연결 보정(최근 90일 `CONTENT_ID IS NULL` → 본인이 받은 가장 이른 취소메일로 조건부 UPDATE). `N14` 누락 예약 탐지는 T064 에서 추가
- [ ] T044 [P] 설정: `application.yml` `web-notification.launched-at: ${WEB_NOTIFICATION_LAUNCHED_AT:}`, `.env.example` · `docker-compose.yml` 이름만
- [ ] T045 [P] N01 구독 `study_notice.sent` (`STUDY_NOTICE_RECIPIENT` 전원, `CONTENT_ID = noticeId`)
- [ ] T046 [P] N02 · N24 구독 `study_application.submitted` (N24 는 당시 `OWNER_CAPTAIN_ID`, null 이면 생략, 온보딩 여부와 무관하게 생성)
- [ ] T047 N04 `AdminStudyParticipantService.bulkUpdate()` 에 `study_participant.group_changed` 발행 + 구독, N05 `study_participant.role_changed`(`MEMBER → LEADER`) 구독
- [ ] T048 N08 `StudyMeetingService.createMeetings()` · `AdminStudyGroupService.setKickoff()`(최초)에 `study_meeting.added` 발행(미래 회차 · 번호) + 구독. 회차 등록 API 요청 모양 · 화면 변경 없음
- [ ] T049 N09 `StudyMeetingService.updateMeeting()` · `AdminStudyGroupService.setKickoff()`(이동) · `moveUpcomingMeetings()` 에 `study_meeting.rescheduled`(실제 UTC 변경만) + 구독
- [ ] T050 N10 `StudyMeetingService.deleteMeetings()` 에 삭제 전 `study_meeting.cancelled` + 구독
- [ ] T051 N11 · N12 `updateMeeting()` 발표자 차 → `study_meeting.presenters_changed` + 구독(행위자 본인 제외, N12 자격 확인)
- [ ] T052 [P] N15 · N16 · N17 · N18 구독 (`registration_submitted` · `registrations_confirmed` · `registrations_declined` · `registrations_cancelled`)
- [ ] T053 N19 구독 `club_event_mail.sent`(`ANNOUNCEMENT`), N21 발생 건 `club_event.cancelled` + 줄 세우기: 전달 트랜잭션(`READ COMMITTED`)과 `CANCELLATION` 메일 BEFORE_COMMIT 구독자가 모두 첫 문장으로 `CLUB_EVENT` 행 `FOR UPDATE` → 전달 쪽은 가장 이른 본인 취소메일 `CONTENT_ID`, 메일 쪽은 `CONTENT_ID IS NULL` 조건부 연결
- [ ] T054 N20 `AdminClubEventService.update()` 에 `club_event.details_changed`(`changedFields` · `newlyConfirmedRegistrationIds`) + 구독(수신자별 항목 분배)
- [ ] T055 [P] N22 `feedback.replied`, N23 `user.registered` 구독
- [ ] T056 통합 테스트 — A01~A07 · A10~A17 · A23~A36 · A45 · A48 (사이트 · 백오피스 두 입구 모두), A11(같은 날짜 409 → 0, 첫 요청 롤백 후 재요청 성공 → 1, 같은 발생 건 재전달 → 추가 0), A52(취소 → 메일, 메일 → 취소 전달, 두 스레드 동시 실행, 보정 작업 단독 모두 최초 메일 연결 · ID · `DELIVER_AT` · `READ_AT` 불변), 복구: 전달 중 예외 → 재처리 시 누락분만 · `NOTIFICATION`(메일) 행 수 불변, `FAILED` 시 ERROR 알람 1회
- [ ] T057 [P] 단위 테스트 — N20 항목 분배(온라인 · 오프라인 · 대기 · 취소), 링크 비교(공백 · 삭제 · 최초 등록), 발표자 차, 회차 번호 고정
- [ ] T058 [P] `specs/domain-events/spec.md` 이벤트 표(새 이벤트 · 웹 알림 구독자), `specs/ops-alerts/spec.md`(웹 알림 생성 실패 ERROR · DB 재처리 절차)

## Phase 4: 도메인 연결 2차 (`N13` · `N14` · `N06` 선행 작업 없음)

출석 · 회고 · 회차의 DB · API · 화면은 바꾸지 않는다(이전 초안의 `RECORDED_AT` 마이그레이션 · 같은 값 재전송 · `END_AT` 우선 제거 태스크 삭제). T060~T063 과 T064~T067 은 서로 파일이 겹치지 않아 병렬로 진행할 수 있다.

- [ ] T060 [P] N13 `api/attendance/AttendanceUpsertService.writeUpdates()` — 요청 칸의 저장 직전 값을 `FOR UPDATE` 로 읽고, 저장 뒤 실제로 바뀐 칸(기록 없음 → 값, 값 A → 다른 값 B)만 모아 `study_attendance.changed` 발행. 같은 값 · `status = null`(기록 해제) · 디스코드 `markPresent` · 기본 `ABSENT` 생성은 발행 안 함
- [ ] T061 N13 구독 → `ATTENDANCE_CHANGED`(회차마다 발생 건, 수신자별 `status` · `previousStatus`, 단문 1종)
- [ ] T062 통합 테스트 A12(킥오프 출결 수동 변경) · A18 · A19 · A20 — 사이트 · 백오피스 두 입구, 일괄 변경은 바뀐 사람만, 같은 값 · 해제 · 실패 · 롤백 0, 재처리 0, 디스코드 0 + 단위 테스트(저장 직전 값 판정 표)
- [ ] T063 [P] `specs/attendance/spec.md` 에 N13 발생 지점 한 줄(출석 API 계약 불변)
- [ ] T064 [P] N14 `api/retro/RetroWritePolicy.java` — `MeetingRetroService` 의 `meetingEndAt()` · `deadline()` · `isWritableParticipant()` 를 옮기고 회고 서비스가 이를 부르게 바꿈(계산식 불변). 기존 `MeetingRetroServiceTest` 를 고치지 않고 통과
- [ ] T065 N14 예약 관리 — `study_meeting.added`(정규) → 발생 건(`RESOLVE_AT_DELIVERY`, 예정 시각 = 작성 시작 + 60분, 마감 넘으면 작성 시작), `added` · `rescheduled` · `cancelled` → 그 분반 `PENDING` 예약 재계산, 삭제 회차 `CANCELLED`. 전달 직전 재확인: 최신 작성 시작 전이면 미룸, 마감 지나면 `CANCELLED`, 수신자 = 쓸 사람 ∩ 지금 `StudyCaptainGuard.VIEWER_STATUSES`(`ACTIVE`·`COMPLETED`) ∩ 미작성 ∩ 계정 유효(발송 전 참여 중단자 제외)
- [ ] T066 N14 보정 — `WebNotificationReconcileScheduler` 에 누락 예약 탐지 추가(정규 · 비클럽 · `SCHEDULED_AT ≥ now − 1일`, 예정 시각이 `now` 뒤이고 `launched-at` 이후만 `INSERT`)
- [ ] T067 통합 테스트 A21 · A22 · A53 (시계 고정: 예약 도달 대상, 다음 회차 추가 · 일시 변경 재계산, 전달 직전 `END_AT` 기록, 마감 · 삭제 · 작성 완료 · 권한 상실 0, 20시 회차 참여 → 22:30 참여 중단 → 23시 0건, 완료한 사람은 포함, 재실행 0, 활성화 전 등록 회차 예약 생성 · 지난 회차 0) + `specs/meeting-retro/spec.md` 에 `RetroWritePolicy` 추출 사실 한 줄
- [ ] T068 N06 구독자: #591 의 기존 `StudyParticipantCompleted`(`study_participant.completed`, `meta` · `studyId` · `participantId` · `accountId`) → `STUDY_COMPLETED`(`SOURCE_KEY = participant:{participantId}`, 클럽 `cohortName`, 목적지 `/my/joined?status=ended`) + 단위 테스트
- [ ] T069 N06 연동 통합 테스트 A08 · A09: `StudyParticipantCompletionService.complete()` 실제 경로로 스터디 · 클럽 기수 각 1건, 재실행 · 같은 `participantId` 재발행 0, 참여 중단자 0, 이벤트 없이 `COMPLETED` 인 행(`V75` 일괄 처리분) 소급 0. `specs/domain-events/spec.md` 의 해당 이벤트 구독자 칸 갱신

## Phase 5: FE (core-front · back-office-front · MSW · 화면/prober 테스트)

- [x] T070 [P] `core/features/notifications/schemas.ts` (Zod, `type` 별 payload union, 모르는 `type` 건너뜀) · `repository.ts` (5개 함수, `lib/http.ts`) · `queries.ts` (`useNotificationsInfinite`(`pageParam = cursor`) · `useUnreadNotificationCount` · 읽음 · 모두 읽음 mutation)
- [x] T071 [P] `mock/msw/handlers/me-notifications.ts` + `handlers/index.ts` 등록, `mock/data/notifications.ts` 예시를 API 응답 모양 프리셋으로 (기본 · 크루 · 빈 · 99+ · 60건 · 원문 404 · 읽음 실패 · 409 · 캡틴 해제)
- [x] T072 `core/features/notifications/copy.ts` — spec 문구 표 ko/en, 회차 `label`, 기수 연월(`cohortMonth`) · 조사 판정 + 단위 테스트(23개 유형 × ko/en, 킥오프 · 복수 · 출결 단문 1종을 playground mock 문장과 글자 단위 대조)
- [x] T073 헤더 알림 버튼 · 배지 · 데스크톱 패널 (`core/components/SiteHeader.tsx`, `core/features/notifications/components/NotificationBell.tsx` · `NotificationPanel.tsx`), 모바일은 알림함 이동
- [x] T074 내 알림함 `core/app/[locale]/my/notifications/page.tsx` + `NotificationInbox.tsx` · `NotificationList.tsx` — 필터 · `totalCount` · 커서 이어보기 · 모두 읽음 · 오프라인 전송 차단과 24시간 재시도 만료 · 필터별 범위 복원 · 계정·권한 변경 시 초기화
- [x] T075 원문 팝업 `NotificationContentModal.tsx` (TEXT 텍스트 노드 · HTML sandbox iframe · 표시 뒤 읽음 · 오류 + 상세 버튼)
- [x] T076 목적지 연결: 일정 · 출석 · 회고 · 행사 상세 · 내 문의 · 마이페이지가 `?notification={id}` 로드 성공 시 읽음 + 쿼리 제거, 같은 화면의 일정도 재조회하고 N15~N18은 `registration=1`일 때 신청 내역을 확인한 뒤 읽음 처리. 조회 불가 안내 카드 `NotificationUnavailable.tsx`
- [x] T077 [P] `N24` 새 탭 링크 — 기존 `NEXT_PUBLIC_BACKOFFICE_URL` 재사용(새 env 없음, 클라이언트 컴포넌트에서 읽기)
- [x] T078 [P] back-office-front `bo/features/studies/StudyConsole.tsx` + `bo/features/notifications/repository.ts` — 신청자 탭 로드 성공 뒤 읽음 1회 · 쿼리 제거, 실패 시 미호출 (PR #606)
- [x] T079 화면 테스트(vitest) — 배지 99+, 운영 필터 노출 · 해제 복귀, 커서 · 중복 요청 방지 · 실패 재시도, 안 읽음 필터 팝업 닫기 제거, sandbox 속성, 탭 재활성화 실패 시 기존 유지, back-office 성공 · 403 · 404 · 로그인 `next` 보존 (PR #606, back-office 는 `member-read.test.tsx`)
- [ ] T080 실제 API 교체 확인(Phase 2 뒤): MSW 끄고 stage 대조, `node scripts/check-component-drift.mjs` · `pnpm test` · 줄표 자기검사
- [x] T081 [P] prober 테스트 케이스 (헤더 · 알림함 · 원문 · N24 백오피스 읽음) (`.prober/tests/web-notification-core-front.md`, PR #606)

## Phase 6: 문서 · 인수 기준(A01~A55) 검증 · 마무리

- [ ] T090 acceptance A01~A55 를 stage 에서 격리 계정으로 실행해 결과 기록 (`acceptance.md` 상태 갱신은 기획과 함께). A50 은 BE 구현자가 스테이지에서 동일 계정으로 `N24` 클릭 → 신청자 목록 → 읽음까지 확인하고, 환경설정 · 권한이 모자라면 기획 담당자에게 요청
- [ ] T091 [P] `01-planning/stories/crew-read-notifications/PRD.md` §3 개발 범위 BE 줄 상태, `specs/README.md` 상태
- [ ] T092 [P] `docs/share/2026-12-05-web-notification-spec-decisions.md` · `2026-12-05-web-notification-policy-decisions.md` 반영 칸(구현 상태)
- [ ] T093 `/spec review web-notification` 으로 스펙 ↔ 구현 대조 후 엔드포인트 상태 `구현완료`
- [ ] T094 `WEB_NOTIFICATION_LAUNCHED_AT` 운영 값 설정(출시 시각)과 stage 확인 뒤 develop 반영. 켠 직후 보정 작업이 활성화 전 등록 회차의 `N14` 예약을 만들었는지 확인

---

## Checkpoint

- [ ] 모든 Phase 완료
- [ ] spec.md 상태를 `구현완료` 로 변경
- [ ] `/spec review web-notification` 검증 통과
- [ ] `node scripts/check-dev-scope.mjs` 새 오류 없음
