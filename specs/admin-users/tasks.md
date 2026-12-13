# admin-users Tasks

> Plan: [plan.md](./plan.md) | Spec: [spec.md](./spec.md)
> 날짜: 2026-10-07 · 갱신 2026-10-08 — API 이름을 기획 문서(PRD)에 맞춤

## 포맷: `[ID] [P?] 설명`

- **[P]**: 병렬 실행 가능 (같은 Phase 안의 다른 태스크와 파일이 겹치지 않음)
- Phase 는 의존성 기준. 같은 트랙(BE/FE) 안에서 Phase N 이 끝나야 Phase N+1 시작
- **BE 트랙과 FE 트랙은 처음부터 병렬**이다. FE 는 MSW 목으로 먼저 만든다
- 경로 약어: `common/` = `backend/common/src/main/java/com/studyclub/common/`, `domain/` = `backend/domain/src/main/java/com/studyclub/domain/`, `api/` = `backend/api/src/main/java/com/studyclub/api/`, `api-test/` = `backend/api/src/test/java/com/studyclub/api/`, `bo/` = `frontend/apps/back-office-front/src/`, `mock/` = `frontend/packages/mock/src/`

---

## BE 트랙 — PR 1 (옛 `GET /accounts` 는 남긴다)

### Phase B1: 공용 · 도메인

- [ ] T001 [P] 이메일 마스킹 유틸 — `common/privacy/EmailMasking.java` (`mask(String)`: 앞 1자 + `***` + `@` 이후, null·`@` 없음·`@` 가 맨 앞이면 `***`) + 단위 테스트 `api-test/privacy/EmailMaskingTest.java` (`common` 모듈에는 테스트 의존성이 없어 그것을 쓰는 api 모듈에 둔다 — 빌드 설정을 바꾸지 않는다)
- [ ] T002 [P] 에러 코드 2개 — `common/error/ErrorCode.java` 에 `CANNOT_CHANGE_OWN_ROLE(409)`·`LAST_ADMIN_REQUIRED(409)` 을 `CONFLICT` **뒤에** 추가 (문구는 spec 「계정 권한 변경 › Error Responses」). `api-test/web/ErrorCodeTest.java` 에 `fromStatus(409) == CONFLICT` 유지 확인 추가
- [ ] T003 [P] 계정 권한 전이 — `domain/account/Account.java` 에 `changeSystemRole(SystemRole) : boolean`(null 이면 예외, 같은 값이면 `false`) + `api-test/auth/AccountTest.java` 에 단위 테스트
- [ ] T004 [P] 감사 로그 엔티티 — `domain/audit/AdminAuditLog.java`(BaseEntity, 정적 팩토리 `emailReveal(actorId, targetId)`·`roleChange(actorId, targetId, before, after)`, setter 없음), `domain/audit/AdminAuditAction.java`(`EMAIL_REVEAL`·`ROLE_CHANGE`), `domain/audit/AdminAuditLogRepository.java`. 인덱스 2개를 `@Table(indexes=…)` 에 (ERD [ADMIN_AUDIT_LOG](../../docs/erd/ADMIN_AUDIT_LOG.md))
- [ ] T005 [P] 마이그레이션 — `backend/domain/src/main/resources/db/migration/V36__admin_audit_log.sql` (계획 때 V31, beta 가 V35 까지 와서 V36). 번호는 `backend/scripts/check-migration-versions.sh` 로 확인. 엔티티(T004)와 컬럼·인덱스 이름이 같아야 한다
- [ ] T006 ADMIN 잠금 조회 — `domain/account/AccountRepository.java` 에 `@Lock(PESSIMISTIC_WRITE)` + `select a from Account a where a.systemRole = ADMIN` 메서드 (`findByIdForUpdate` 옆, 왜 잠그는지 주석). T003 과 같은 모듈이지만 파일이 다르다

### Phase B2: 회원 목록 (GET `/api/admin/users`)

- [ ] T010 목록 조건·응답 — `api/account/AdminAccountListFilter.java`(record: role·q — `role` 은 `ALL`·`CAPTAIN`·`NAVIGATOR`·`CREW` enum, 기본 `ALL`), `api/account/AdminAccountListResponse.java`(record: items·total·offset·limit, 항목 record 는 spec 응답 표 그대로 — `maskedEmail`·`navigatorOf[{studyId,title}]`·`dormant`·`roleChangeBlockedReason`)
- [ ] T011 목록 DAO — `api/account/AdminAccountJpqlDao.java`(`BackofficeStudyJpqlDao` 모양: 조건 조립 → `count` + 페이지). 「참여 중」·「담당」 조건은 **클래스 상수 한 곳**(plan 「바꾸기 쉬운 자리」). 정렬 5단계(spec 「정렬」), `q` = 이름 부분 일치(온보딩 완료자, LIKE 이스케이프) OR 이메일 전체 일치(대소문자 무시). HQL 이 ORDER BY 서브쿼리를 못 받으면 H2·MySQL 공통 문법 native SQL 로
- [ ] T012 담당 스터디 일괄 조회 — 페이지 계정 ID 들로 `STUDY_PARTICIPANT`(담당 조건) + `STUDY.TITLE` 을 IN 한 번에, `JOINED_AT DESC`. T011 과 같은 DAO 또는 `StudyParticipantRepository` 쿼리
- [ ] T013 목록 서비스 — `api/account/AdminAccountQueryService.java`: 입력 검증(offset ≥ 0, limit 1~100, q 100자, 공백 trim), DAO 호출, `EmailMasking`, `name`(온보딩 전 null), `dormant`, `roleChangeBlockedReason`(요청자 ID · ADMIN COUNT 1회, CANNOT_CHANGE_OWN_ROLE 먼저)
- [ ] T014 컨트롤러 — `api/account/AdminUserController.java`: 클래스에 `@RequireAdmin`·`@RequestMapping("/api/admin")`·`@SecurityRequirement(name = "bearerAuth")`·`@Tag`, `GET /users`. 잘못된 enum·boolean 파라미터는 400 `INVALID_INPUT`
- [ ] T015 통합 테스트 — `api-test/account/AdminAccountListIntegrationTest.java`: spec 「테스트」 표의 GET 목록 행 전부 (정렬, 마스킹·원본 없음, 필터 AND, 이름 부분·이메일 전체/일부, 온보딩 전, 하차·완료 네비게이터 제외, 담당 캡틴처럼 `MEMBER` 역할 `ACTIVE` 행도 참여로 셈, 본인 CANNOT_CHANGE_OWN_ROLE, offset 범위 밖, 403/401/400)

### Phase B3: 이메일 보기 (POST `/api/admin/users/{accountId}/email-reveals`)

- [ ] T020 서비스 — `api/account/AdminAccountEmailService.java`: `@Transactional` 한 메서드에서 대상 조회(없으면 404) → `AdminAuditLog.emailReveal` 저장 → 원본 반환
- [ ] T021 엔드포인트 — `AdminUserController` 에 `POST /users/{accountId}/email-reveals`, `ResponseEntity` 로 `Cache-Control: no-store`, 응답 `{ id, email }`
- [ ] T022 통합 테스트 — `api-test/account/AdminAccountEmailRevealIntegrationTest.java`: 200 + no-store + 감사 1행(요청자·대상 ID, BEFORE/AFTER null) / 404·403 감사 0행 / 감사 저장 실패 시 원본 미반환·롤백 (저장소를 실패시키는 `@MockitoSpyBean` 등)

### Phase B4: 계정 권한 변경 (PATCH `/api/admin/users/{accountId}/system-role`)

- [ ] T030 요청 DTO — `api/account/AdminAccountRoleRequest.java`(`@NotNull SystemRole systemRole`), `AdminAccountRoleResponse.java`(`id`·`systemRole`)
- [ ] T031 서비스 — `api/account/AdminAccountRoleService.java`: spec 「처리 규칙」 1~7 순서 그대로 — ADMIN 잠금 조회(T006) → 404 → CANNOT_CHANGE_OWN_ROLE 409 → 같은 값 200(감사 없음) → LAST_ADMIN_REQUIRED 409 → `changeSystemRole` → `AdminAuditLog.roleChange`. 서비스 안에서 요청자 권한을 다시 보지 않는다 (authz-guards)
- [ ] T032 엔드포인트 — `AdminUserController` 에 `PATCH /users/{accountId}/system-role` (`@Valid`)
- [ ] T033 통합 테스트 — `api-test/account/AdminAccountRoleIntegrationTest.java`: MEMBER→ADMIN 200 + 감사 1행(`MEMBER`→`ADMIN`) / 같은 값 200 감사 0행 / 본인 409 / 404 / MEMBER 요청 403 / `systemRole=LEADER`·누락 400
- [ ] T034 단위 테스트 — `api-test/account/AdminAccountRoleServiceTest.java`: LAST_ADMIN_REQUIRED 판정(ADMIN 1명일 때 다른 ADMIN 을 내리는 상황을 리포지터리 목으로 구성), 판정 순서
- [ ] T035 동시성 테스트 시도 — `api-test/account/AdminAccountRoleConcurrencyIntegrationTest.java`: ADMIN 2명이 두 스레드에서 동시에 서로를 내리면 한쪽만 200·다른 쪽 409 LAST_ADMIN_REQUIRED·ADMIN 1명 남음. **H2 에서 불안정하면** `@Disabled` 하지 말고 파일을 빼고 PR 에 「stage 수동 확인」으로 남긴다 (plan 기술 결정)

### Phase B5: 권한표 (GET `/api/admin/role-permissions`)

- [ ] T040 [P] 권한 정의 — `api/account/RolePermission.java` enum (key·scope·label·allowedRoles, 선언 순서 = 표 순서, POL-0001 스터디 단위 5 · 사이트 전체 7) + 그룹별 열 정의
- [ ] T041 응답·엔드포인트 — `api/account/RolePermissionResponse.java`, `AdminUserController` 에 `GET /role-permissions` (enum 에서 조립, 화면 문구 외 계산 없음)
- [ ] T042 통합 테스트 — `api-test/account/RolePermissionIntegrationTest.java`: ADMIN 200(그룹·행·허용이 POL-0001 과 같은 순서) / MEMBER 403

### Phase B6: 정리

- [ ] T050 [P] 알림 마스킹 교체 — `api/notification/NotificationListResponse.java` 의 private `maskEmail` 을 `EmailMasking.mask` 로. `api-test/notification/AdminNotificationIntegrationTest.java` 그대로 통과
- [ ] T051 `cd backend && ./gradlew check` 통과 (spotless 포함)

---

## FE 트랙 — PR 2 (BE PR 머지 뒤 머지)

### Phase F1: 목 · 타입

- [ ] T101 [P] 목 데이터·핸들러 — `mock/msw/handlers/accounts.ts`: 그룹을 `/api/admin/users` 로 옮기고 `ApiAdminAccount`·목록 응답 타입을 spec 모양으로. `GET` 목록(필터·`q`·`offset`/`limit` 를 목에서 흉내 — 이메일은 **전체 일치만**), `POST /{id}/email-reveals`, `PATCH /{id}/system-role`(CANNOT_CHANGE_OWN_ROLE·LAST_ADMIN_REQUIRED 규칙 흉내) 프리셋: 정상 · 빈 결과 · 403 · 404 · 409 CANNOT_CHANGE_OWN_ROLE · 409 LAST_ADMIN_REQUIRED. 목 데이터는 `example.com` 만
- [ ] T102 [P] 권한표 목 — `mock/msw/handlers/role-permissions.ts` (spec 응답 예시 그대로) + `mock/msw/handlers/index.ts` 등록
- [ ] T103 타입·쿼리 — `bo/features/users/types.ts`(spec 응답 타입, 필터 타입), `bo/features/users/queries.ts`: `userKeys`(`['users', 'list', filter]` 등), `useUsers(filter)`, `useRevealEmail()`, `useChangeAccountRole()`(낙관적 갱신 없음, 성공 시 `['users']` 무효화), `useRolePermissions(enabled)`(`staleTime` 길게). 옛 `GET /accounts` 호출 제거

### Phase F2: 화면

- [ ] T110 목록 — `bo/app/users/page.tsx` (+ 필요하면 `bo/features/users/components/`): 프로토 `UsersTable` 기준 — 제목, 역할 탭(전체·캡틴·네비게이터·크루 → `role`), 검색(placeholder 「이름 · 이메일 검색」, 입력 디바운스), 「총 N명」(`total`), 표(이름+휴면 · 이메일 · 권한 · 네비게이터 · 가입일), 네비게이터 칸(첫 스터디 + `+N`, 전체는 title), 이름 null 이면 `maskedEmail` 로컬파트, 빈 결과 문구 「조건에 맞는 유저가 없습니다.」, 페이지(`@studyclub/ui` Pagination, 한 페이지면 숨김), 탭·검색 변경 시 첫 페이지, `offset ≥ total` 이면 마지막 페이지로 다시 요청. 로딩·에러 상태
- [ ] T111 이메일 「보기」 — 이메일 칸 옆 버튼. 처리 중 표시·중복 클릭 방지, 성공하면 그 줄만 원본, 원본은 페이지 state(`Map`)에만 두고 목록이 다시 오면 비운다. 실패는 `errorMessage` 토스트
- [ ] T112 권한 배지 선택 — 프로토 `RoleBadgeSelect` 기준(캡틴·크루, 현재 값 표시, 바깥·Esc 닫힘, `position: fixed`). `roleChangeBlockedReason` 이면 잠그고 사유 툴팁(spec 문구). 고르면 그 줄만 비활성화 + 「변경 중」, 성공하면 목록 무효화 + **디스코드 안내 토스트**(문구 상수 하나, 임시 「디스코드 설정은 운영자에게 문의해 바꿔 주세요.」), 실패하면 기존 배지 유지 + `errorMessage` 토스트
- [ ] T113 권한표 모달 — 제목 옆 ⓘ → `@studyclub/ui` Modal. 응답 `groups`→`roles`→`permissions` 를 순서대로 그리기만 한다 (행·열을 코드에 박지 않음). 역할·`scope` 이름표 맵 하나, 맵에 없는 키는 키 그대로. `STUDY` 표 제목 옆 「네비게이터 권한은 담당 스터디에 국한」
- [ ] T114 [P] 컴포넌트 테스트 — `bo/features/users/*.test.ts(x)`: 탭→파라미터 매핑, 이름 null 표기, 잠금 사유 표시, 권한표가 응답의 그룹 수만큼 그려짐

### Phase F3: 정리 (같은 FE PR)

- [ ] T120 옛 엔드포인트 삭제 — `api/auth/AccountController.java` 의 `list()`(GET `/accounts`)와 그 import 제거. `POST /accounts/onboarding` 은 유지. 관련 주석·`api/auth/dto/AccountDtos.java` 문서 주석의 `GET /accounts` 언급 정리
- [ ] T121 문서 — `docs/backend-development-guide/api/endpoint-convention.md` 의 `GET /users` 행을 새 엔드포인트 4개로
- [ ] T122 `frontend/` 에서 `pnpm --filter back-office-front lint`·`typecheck`·`test`, BE 는 `./gradlew check` (T120)

---

## 마무리 (메인 세션)

- [ ] T200 각 PR 의 검사를 메인이 다시 돌려 확인
- [ ] T201 로컬에서 BE + 백오피스를 함께 띄워 실제 API 로 화면 확인 (목록·검색·보기·권한 변경·권한표)
- [ ] T202 리뷰 — 전체 리뷰 1회 + `AdminAccountRoleService`·`AdminAccountEmailService` 집중 리뷰 1회
- [ ] T203 stage 수동 확인 — 캡틴 둘이 서로를 동시에 내리기(MySQL 잠금), 이메일 보기 감사 기록
- [ ] T204 spec 상태 `구현중` → 머지 뒤 `구현완료`, `docs/roadmap/tasks.md` 한 줄

## Checkpoint

- [ ] 모든 Phase 완료
- [ ] spec.md 상태를 `구현완료` 로 변경
- [ ] `/spec review admin-users` 검증 통과

---

# 유저 상세 (ST-057) Tasks

> Plan: [plan.md 「유저 상세」](./plan.md#유저-상세-st-057-구현-계획) | Spec: [spec.md 「유저 상세」](./spec.md#유저-상세) | PRD: [captain-view-user-detail](../../01-planning/stories/captain-view-user-detail/PRD.md)
> 날짜: 2026-12-13 · 기준 `beta` @ `8a5c2648`
>
> **BE 1명 · FE 1명이 처음부터 병렬로 간다.** 둘이 맞추는 것은 스펙의 응답 JSON 뿐이다 — 다르면 스펙을 먼저 고친다. 경로 약어는 위 포맷 절과 같다. 스키마 · 에러 코드 · 외부 라이브러리 추가 없음.

## BE 트랙 — PR 1

### Phase UB1: 재료 조회

- [ ] T300 공용 출석 재료 조회 — `api/participant/MyStudyQueryService.java` 의 일괄 조회(명부 `findByAccountId` → 스터디 `findAllById` · 프로그램 `findAllByIdIn` · 회차 `findByStudyGroupIdInOrderByScheduledAt` · 출석 `findByAccountIdAndStudyIdIn`)를 공용 컴포넌트(예: `api/participant/ParticipationAttendanceLoader.java`)로 빼고 반 이름(`StudyGroupRepository.findAllById`)도 함께 싣는다. `MyStudyQueryService` 는 이것을 쓰게 바꾸고 동작은 그대로 — 기존 내 스터디 테스트 그대로 통과
- [ ] T301 [P] 담당 스터디 조회 — `domain/study/StudyRepository.java` 에 `List<Study> findByOwnerCaptainId(Long accountId)` (상태 무관)
- [ ] T302 [P] 최근 로그인 — `api/account/AdminAccountDao.java` · `AdminAccountJpqlDao.java` 에 `Instant findLastLoginAt(Long accountId)` — 목록 행 쿼리와 같은 `MAX(i.lastLoginAt)`
- [ ] T303 [P] 행사 · 문의 집계 — `ClubEventRegistrationRepository` 에 `countByAccountId` · `countByAccountIdAndStatus`, `FeedbackRepository` 에 `countByAccountId` · `countByAccountIdAndStatus` (이미 있으면 재사용)
- [ ] T304 [P] 행사 이력 DAO — `api/account/AdminUserEventJpqlDao.java`: `ClubEventRegistration r JOIN ClubEvent e ON e.id = r.clubEventId WHERE r.accountId = :id ORDER BY r.createdAt DESC, r.id DESC`, offset/limit (`setFirstResult` · `setMaxResults`), 생성자 표현식으로 행 record
- [ ] T305 [P] 문의 이력 조회 — `FeedbackRepository`(또는 api DAO)에 `ACCOUNT_ID = :id ORDER BY createdAt DESC, id DESC` offset/limit 조회. 본문 · 회신 · 메모는 SELECT 하지 않는다(projection)

### Phase UB2: 단건 상세 (GET `/api/admin/users/{accountId}`)

- [ ] T310 응답 DTO — `api/account/AdminUserDetailResponse.java` (record + 중첩 `Summary` · `MarketingConsent`). 필드 이름 · 순서 · null 규칙은 spec 「유저 상세 조회 › Response」 표 그대로
- [ ] T311 서비스 — `api/account/AdminUserDetailService.java` `getDetail(requesterId, accountId)`: 계정 없으면 404 「회원을 찾을 수 없습니다.」 → 잠금 사유(`countBySystemRole(ADMIN)` · `findOwnerCaptainIdsWithStatusNotIn(List.of(id), ENDED_STATUSES)` · `superAdmins.includes` × 2 → `Account.roleChangeBlockedReason`) → 휴면(`findLastLoginAt` · `getParticipationPeriods(List.of(id))` → `Account.isDormant`) → 온보딩 전 null 처리 → `legacyDiscordNickname` 조건 → 마케팅(`MARKETING` 최신 행) → 로그인 수단(enum 순서) → `summary` 집계(spec 표의 계산 그대로, `DELETED` 제외, `uniqueStudyCount` = 담당 ∪ 명부 STUDY_ID)
- [ ] T312 엔드포인트 — `api/account/AdminUserController.java` 에 `GET /users/{accountId}` (`@PathVariable Long`), `Cache-Control: no-store`, `@Operation` 요약
- [ ] T313 통합 테스트 — `api-test/account/AdminUserDetailIntegrationTest.java`: spec 「유저 상세 — 테스트 케이스」 GET 상세 행 전부. 특히 **같은 회원의 `GET /api/admin/users` 행과 `roleChangeBlockedReason` · `dormant` · `superAdmin` 이 같다**, 응답 본문 문자열에 이메일 원본 · `DISCORD_HANDLE` · `DISCORD_ID` 없음, `no-store`, 404/403/401/400(`/users/abc`)

### Phase UB3: 스터디 · 클럽 (GET `…/studies`)

- [ ] T320 [P] 클럽 기수 날짜 — `api/account/ClubCohortDates.java`(순수 함수: `startAt` KST 날짜 · `endAt − 1ns` KST 날짜, null 안전) + 단위 테스트 `api-test/account/ClubCohortDatesTest.java` (12월 · 2월 윤년 · `END_AT` null)
- [ ] T321 [P] 참여 끝 판정 — `participationPeriod` 재사용 + `ACTIVE` null + `endedBy`(`LEFT`/`STUDY_END`) 를 DTO 조립 함수로. 단위 테스트(COMPLETED · WITHDRAWN 이른 쪽 둘 · `LEFT_AT` null)
- [ ] T322 응답 DTO — `api/account/AdminUserStudiesResponse.java` (`OwnedStudy` · `Participation`)
- [ ] T323 서비스 — `getStudies(accountId)`: 404 확인 → T300 재료 → 행마다 `AttendanceRateCalculator.components` · `rate` → 클럽은 `groupName = null` · 기수 날짜 → 담당 스터디(T301) + 프로그램 kind → spec 정렬 두 개. 참조 스터디 · 프로그램 · 반이 없는 행은 건너뛴다. `DELETED` 제외
- [ ] T324 엔드포인트 — `GET /users/{accountId}/studies`, `no-store`
- [ ] T325 통합 테스트 — `api-test/account/AdminUserStudiesIntegrationTest.java`: 정렬 · kind · 클럽 날짜 · 출석률이 같은 회원의 `GET /api/admin/studies/{id}/attendances` 명부 `attendanceRate` 와 같다 · 분모 0 null · 끝난 담당 칸 비운 스터디 없음 · 404/403

### Phase UB4: 행사 · 문의 (GET `…/events` · `…/feedbacks`)

- [ ] T330 응답 DTO — `AdminUserEventPageResponse.java` · `AdminUserFeedbackPageResponse.java` (`{items, total, offset, limit}`)
- [ ] T331 서비스 — `getEvents(accountId, offset, limit)` · `getFeedbacks(...)`: 404 확인 → 검증(offset ≥ 0, limit 1~100, 기본 20 — 400 `INVALID_INPUT`) → T304 · T305 · count
- [ ] T332 엔드포인트 — `GET /users/{accountId}/events` · `GET /users/{accountId}/feedbacks` (`offset` 기본 0 · `limit` 기본 20), `no-store`
- [ ] T333 통합 테스트 — `api-test/account/AdminUserEventsIntegrationTest.java` · `AdminUserFeedbacksIntegrationTest.java`: 재신청 두 행 · 취소 사유 · 25건 페이지 · `offset ≥ total` 빈 목록 · `limit=0`/`101` 400 · 404/403, 문의 응답에 본문 · 회신 · 메모 필드 없음

### Phase UB5: 정리

- [ ] T340 쿼리 수 상한 — 참여 10건 · 행사 20건 회원으로 상세 · `studies` · `events` 의 SELECT 수가 행 수에 비례하지 않음 (Hibernate `Statistics` 등, 새 라이브러리 없이)
- [ ] T341 `cd backend && ./gradlew check` 통과 (spotless 포함)
- [ ] T342 spec 엔드포인트 표 4줄 상태 `구현중`, PRD 「개발 범위」 BE 줄 (구현 PR 에서 — 기획 문서 수정은 그 PR 범위)

## FE 트랙 — PR 2 (BE 와 동시에 개발, BE 다음 머지)

### Phase UF1: 목 · 타입 · API

- [ ] T400 [P] 목 데이터 · 핸들러 — `mock/msw/handlers/accounts.ts` 의 `/api/admin/users` 그룹에 `GET /:id` · `/:id/studies` · `/:id/events` · `/:id/feedbacks` (offset/limit 흉내). 응답은 spec JSON 그대로. 데이터는 가상 닉네임 · `example.com` 만, 실명 예시는 쓰지 않는다(`realName` 은 목에서도 기본 null, 「실명 있음」 시나리오에서만 가상 값)
- [ ] T401 [P] 시나리오 프리셋 — DevTool 에서 고르는 것: 정상(담당 · 참여 · 클럽 · 재신청 · 취소 사유) · 온보딩 미완료 · 개편 전 가입자(`legacyDiscordNickname`) · 휴면 · 최고 관리자 · 활동 없음 · 404 · 상세 500 · 탭 500 · 디스코드 보기 404
- [ ] T402 타입 · 스키마 · 저장소 — `bo/features/users/types.ts`(spec 응답 4개), `response-schema.ts`(Zod), `repository.ts`(`userDetail` · `userStudies` · `userEvents` · `userFeedbacks`)
- [ ] T403 쿼리 — `bo/features/users/queries.ts`: `userKeys.detail/studies/events/feedbacks` 를 `userKeys.all` 아래에, `useUserDetail(id)` · `useUserStudies(id, enabled)` · `useUserEvents(id, offset, enabled)` · `useUserFeedbacks(id, offset, enabled)` (페이지는 `keepPreviousData`). `useRevealDiscord` 에 404 기본 토스트를 끄는 옵션(plan 기술 결정)

### Phase UF2: 라우트 · 진입 · 복귀

- [ ] T410 라우트 — `bo/app/users/[id]/page.tsx` + `bo/features/users/components/UserDetail.tsx`(`<Suspense>`). id 검증 `^[1-9][0-9]{0,18}$` 실패면 API 없이 404 화면
- [ ] T411 목록 복귀 — `bo/features/users/list-return.ts`(`rememberUsersListSearch` · `useUsersListHref`, sessionStorage 키 하나, 쿼리 문자열만). `bo/features/users/components/UsersTable.tsx` 이름 칸을 `/users/{id}` 링크로 + 클릭 때 저장
- [ ] T412 404 · 오류 화면 — 「유저를 찾을 수 없습니다.」 · 「탈퇴했거나 존재하지 않는 회원입니다.」 · 「유저 목록으로」(`ButtonLink`), 상세 실패 「정보를 불러오지 못했습니다. 다시 시도하세요.」 + 「다시 시도」, 로딩 스켈레톤. 어느 쿼리 · mutation 의 404 도 이 화면으로

### Phase UF3: 상단 (헤더 · 기본 정보 · 요약)

- [ ] T420 헤더 — 아바타(사진 · 이니셜 폴백, 테두리: 캡틴 → `navigatorCount > 0` → 크루), 닉네임(`name` null 이면 `maskedEmail` 로컬파트) · `(realName)` · 배지(온보딩 미완료 · 휴면+툴팁 · 최고 관리자), 보조 줄(온보딩 완료일 · 최근 로그인 · `legacyDiscordNickname`)
- [ ] T421 권한 배지 — 기존 `RoleBadgeSelect` + `useChangeAccountRole(id)`. 잠금 사유 툴팁(`labels.ts`), 대기 중 재선택 차단, 성공 토스트 「변경 성공. 디스코드 권한은 별도로 변경해야 합니다.」, 실패 토스트(사유 있는 4xx 는 `errorMessage`, 그 밖 「권한을 바꾸지 못했습니다. 다시 시도하세요.」), 404 는 화면 전환. 상세 재조회는 기존 `userKeys.all` 무효화로
- [ ] T422 기본 정보 2열 × 4줄 — 직군 · 지역(`Intl.DisplayNames('ko')` + 도시) · 이메일 · 시간대(`zoneLabel(tz,'ko')`) · 디스코드 · 가입일 · 로그인 수단 · 마케팅. null 은 `—`
- [ ] T423 이메일 · 디스코드 보기 — 가린 채 시작, `IconButton size='xs'` 눈 아이콘, 요청 중 비활성화 + 「확인 중…」, 받으면 `reset()`, 가리기는 API 없음, 디스코드 404 문구. 원본은 `useState` 둘뿐이고 `accountId` 변경 · 상세 `dataUpdatedAt` 변경 · 언마운트 때 null
- [ ] T424 요약 4칸 — 참여 중 / 참여 · 운영, 누적(완주 · 중단, 전체 참여), 행사(확정, 전체 신청), 문의(수, 미확인 또는 「누적 접수 기록」). 단위 없음

### Phase UF4: 탭

- [ ] T430 탭 틀 — `Tabs` 배지는 `summary`(`uniqueStudyCount` · `totalEventsCount` · `feedbackCount`). `?tab=events|feedbacks` (`useUrlState`, 기본 쿼리 없음, `router.replace`). 탭별 로딩 · 실패(「목록을 불러오지 못했습니다. 다시 시도하세요.」 + 「다시 시도」) · 빈 문구
- [ ] T431 스터디 · 클럽 탭 — 담당 캡틴 스터디 표(있을 때만: 스터디명 링크 · 구분 · 상태 라벨 · 진행 기간), 참여 필터(전체 · 참여 중 · 완주 · 참여 중단 + 건수) · 표(스터디명 링크 · 구분 · 소속 반 · 역할 · 참여 상태 · 출석률 · 참여 기간). 출석률 `79% (9.5/12)` / 클럽 `88%` / null `—`. 기간은 spec 「일시 · 날짜」 표(`endAtToLastDay` · `endedBy` · 클럽 기수 문자열 그대로)
- [ ] T432 행사 탭 — 행사명 링크 · 행사 일시(`YYYY-MM-DD HH:mm 약칭`) · 참여 방식 · 신청 상태 + 취소 사유 · 신청일. 20건 `Pagination`(한 페이지면 숨김), 탭 전환 시 1페이지
- [ ] T433 문의 탭 — 접수 시각 · 유형 배지 · 제목 링크 · 상태 배지(문의 목록 라벨 재사용). 20건 페이지
- [ ] T434 라벨 — `bo/features/users/labels.ts` 에 참여 상태 · 행사 상태 · 취소 사유 · 채널 · 로그인 수단 맵. 스터디 상태 · 문의 라벨은 기존 것을 import

### Phase UF5: 테스트 · 검사

- [ ] T440 [P] 컴포넌트 테스트 — `bo/features/users/user-detail.test.tsx`: spec 「FE 컴포넌트 · 동작」 표의 표기 행(헤더 상태별 · 지역 · 시간대 · 요약 · 출석률 · 클럽 기간 · 취소 사유)
- [ ] T441 [P] 동작 테스트 — `bo/features/users/user-detail.behavior.test.tsx` (MSW): 잘못된 ID 무호출 · 404 · 500 · 보기 열기/가리기/재요청 · 중복 클릭 1회 · 디스코드 404 · 권한 변경 성공 시 재조회 + 원본 지움 · 409 · 404 전환 · `?tab=events` 진입 · 탭 500 · 목록 복귀 쿼리 유지/직접 진입
- [ ] T442 `frontend/` 에서 `pnpm --filter back-office-front lint` · `typecheck` · `test`, `pnpm --filter @studyclub/mock typecheck`, 레포 루트 `node scripts/check-component-drift.mjs` (날 `<button>` · 폼 요소 0)
- [ ] T443 Prober 테스트 케이스 — `.prober/tests/admin-user-detail.md`: 목록 → 상세 → 복귀(필터 유지), 이메일 보기 · 가리기, 권한 변경 후 재조회, 탭 URL 복원, 잘못된 ID. 가상 계정만 (AGENT.md 개발 규칙 5)
- [ ] T444 spec 엔드포인트 표 상태 · PRD 「개발 범위」 FE 줄 · `specs/README.md` (구현 PR 에서)

## 마무리 (메인 세션)

- [ ] T450 BE · FE 검사를 메인이 다시 돌려 확인
- [ ] T451 로컬에서 BE + 백오피스를 함께 띄워 실제 API 로 확인 — 캡틴(담당 + 참여) · 크루 · 온보딩 전 · 클럽 참여자 · 탈퇴 직후(404)
- [ ] T452 리뷰 — 전체 1회 + `AdminUserDetailService`(목록과 같은 재료 · 개인정보 필드) 집중 1회
- [ ] T453 머지 뒤 `develop` 에 합쳐 stage 에서 기획 · 디자인 확인, spec 상태 `구현완료`

## Checkpoint (유저 상세)

- [ ] UB · UF Phase 완료
- [ ] spec 유저 상세 4줄 `구현완료`
- [ ] `/spec review admin-users` 통과
