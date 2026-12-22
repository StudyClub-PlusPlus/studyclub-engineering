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
> 갱신 2026-12-21 · [프로필 개편 #657](https://github.com/StudyClub-PlusPlus/studyclub-engineering/pull/657) 머지 후 개발
>
> **BE와 FE가 스펙의 응답 JSON을 기준으로 병렬 개발한다.** 필드와 null 규칙은 스펙부터 맞춘다. 경로 약어는 위 포맷 절과 같다. 스키마 · 에러 코드 · 외부 라이브러리 추가 없음.

## BE 트랙 — PR 1

### Phase UB1: 재료 조회

- [ ] T300 공용 출석 재료 조회 — `api/participant/MyStudyQueryService.java`의 명부 · 스터디 · 프로그램 · 회차 · 출석 일괄 조회를 `ParticipationAttendanceLoader`로 추출하고 반 이름도 `StudyGroupRepository.findAllById`로 읽는다
  - `study.isPubliclyVisible()` 검사는 내 스터디룸에만 남긴다. 공용 조회는 다음 달 `DRAFT` 기수의 명부도 반환한다
  - 클럽은 출석률 계산용 회차에서 `m.isBeforeCohortStart(study.getStartAt())`인 날을 먼저 뺀다. 내 스터디룸의 회차 목록과 기존 `MyStudy*` 테스트 결과는 유지한다
- [ ] T301 [P] 담당 스터디 조회 — `domain/study/StudyRepository.java` 에 `List<Study> findByOwnerCaptainId(Long accountId)` (상태 무관)
- [ ] T302 [P] 최근 로그인 — `api/account/AdminAccountDao.java` · `AdminAccountJpqlDao.java` 에 `Instant findLastLoginAt(Long accountId)` — 목록 행 쿼리와 같은 `MAX(i.lastLoginAt)`
- [ ] T303 [P] 행사 · 문의 집계 — `ClubEventRegistrationRepository` 에 `countByAccountId` · `countByAccountIdAndStatus`, `FeedbackRepository` 에 `countByAccountId` · `countByAccountIdAndStatus` (이미 있으면 재사용)
- [ ] T304 [P] 행사 이력 DAO — `api/account/AdminUserEventJpqlDao.java`: `ClubEventRegistration r JOIN ClubEvent e ON e.id = r.clubEventId WHERE r.accountId = :id ORDER BY r.createdAt DESC, r.id DESC`, offset/limit (`setFirstResult` · `setMaxResults`), 생성자 표현식으로 행 record
- [ ] T305 [P] 문의 이력 조회 — `FeedbackRepository`(또는 api DAO)에 `ACCOUNT_ID = :id ORDER BY createdAt DESC, id DESC` offset/limit 조회. 본문 · 회신 · 메모는 SELECT 하지 않는다(projection)

### Phase UB2: 단건 상세 (GET `/api/admin/users/{accountId}`)

- [ ] T310 응답 DTO — `api/account/AdminUserDetailResponse.java` (record + 중첩 `Summary` · `MarketingConsent`). 필드 이름 · 순서 · null 규칙은 spec 「유저 상세 조회 › Response」 표 그대로
- [ ] T311 서비스 — `api/account/AdminUserDetailService.java`의 `getDetail(requesterId, accountId)`. 계정이 없으면 404 「회원을 찾을 수 없습니다.」
  - 잠금 사유는 `countBySystemRole(ADMIN)` · `findOwnerCaptainIdsWithStatusNotIn(List.of(id), ENDED_STATUSES)` · `superAdmins.includes`(요청자와 대상)로 `Account.roleChangeBlockedReason`을 호출한다. 휴면은 `findLastLoginAt` · `getParticipationPeriods(List.of(id))`로 `Account.isDormant`를 호출한다
  - 온보딩 전에는 `realName` 등 개인 입력값과 마케팅을 null로 둔다. 완료자는 `ACCOUNT.REAL_NAME` 등 저장된 필드를 읽는다. `isProfileCompleted()`는 보충 필요 여부만 판정한다. 실명은 캡틴 전용 콘솔에서 기본 표시하며 별도 열람 기록을 남기지 않는다
  - `discordNickname`은 프로필 완성 여부와 관계없이 `account.visibleDiscordNickname()`을 쓰고 공백은 null로 처리한다. 별명에서 프로필 정보를 추정하지 않는다
  - 마케팅은 `findByAccountIdAndConsentTypeAndConsentVersion(id, ConsentType.MARKETING, ConsentType.MARKETING.currentVersion())`으로 읽는다. 온보딩 완료 후 현재 버전 행이 없으면 `{agreed: false, agreedAt: null}`로 준다
  - 로그인 수단은 enum 순서로 정렬한다. `summary`는 `DRAFT`를 포함하고 `DELETED` 명부 행은 제외한다. 운영 중 건수는 잠금 판정과 같은 저장 상태 기준으로 세고, `uniqueStudyCount`는 담당과 명부의 스터디 ID 합집합 크기로 센다
- [ ] T312 엔드포인트 — `api/account/AdminUserController.java` 에 `GET /users/{accountId}` (`@PathVariable Long`), `Cache-Control: no-store`, `@Operation` 요약
- [ ] T313 통합 테스트 — `api-test/account/AdminUserDetailIntegrationTest.java`에서 스펙의 GET 상세 사례를 검사한다
  - 같은 회원의 목록과 상세에서 `roleChangeBlockedReason` · `dormant` · `superAdmin` 일치. 원본 이메일 · `DISCORD_HANDLE` · `DISCORD_ID` 미노출, `no-store`, 404/403/401/400(`/users/abc`)
  - 온보딩 전, 완료 후 실명만 없는 회원, 보충 전후의 연동 회원, 미연동 · 해제 · 공백 별명. 보충 후에도 온보딩 완료일 유지
  - 마케팅 현재 버전의 동의 · 미동의 시각, 과거 버전만 있는 경우와 기록이 전혀 없는 경우, 보충 입력 뒤 기존 마케팅 동의일 유지

### Phase UB3: 스터디 · 클럽 (GET `…/studies`)

- [ ] T320 [P] 클럽 기수 날짜 — `api/account/ClubCohortDates.java`에서 `study.clubCohortMonth()`의 첫날과 말일을 담당 · 참여 행에 공통 적용한다. `ClubCohortDatesTest`로 월 중간 시작 · 참여 중 · 종료일 없음 · 윤년 2월 · 기수 월 누락 시 시작일의 KST 월 사용 · 둘 다 없으면 두 날짜 null을 확인한다
- [ ] T321 [P] 참여 끝 판정 — `participationPeriod` 재사용 + `ACTIVE` null + `endedBy`(`LEFT`/`STUDY_END`) 를 DTO 조립 함수로. 단위 테스트(COMPLETED · WITHDRAWN 이른 쪽 둘 · `LEFT_AT` null)
- [ ] T322 응답 DTO — `api/account/AdminUserStudiesResponse.java` (`OwnedStudy` · `Participation`)
- [ ] T323 서비스 — `getStudies(accountId)`에서 계정 확인 후 조회 시각 `asOf`를 한 번 정한다
  - T300의 결과에 `DRAFT`는 포함하고 `DELETED`와 참조할 스터디 · 프로그램 · 반이 없는 행은 제외한다. 현재 반의 유효 회차로 `AttendanceRateCalculator.components` · `rate`를 호출한다. 클럽은 `groupName = null`로 둔다
  - 담당 스터디(T301)의 상태와 정렬 그룹은 `study.statusAsOf(asOf)`로 정한다. 담당 · 참여에 프로그램 종류 및 기수 날짜(T320)를 반영한 뒤 스펙의 두 정렬 규칙을 적용한다
- [ ] T324 엔드포인트 — `GET /users/{accountId}/studies`, `no-store`
- [ ] T325 통합 테스트 — `api-test/account/AdminUserStudiesIntegrationTest.java`
  - 시작 · 종료 경계에서 스터디 목록과 담당 행 상태 일치, 정렬 · 종류 · 기수 날짜, 담당이 해제된 종료 스터디 미표시, 404/403
  - 15일 시작 기수에서 10일 출석 제외, 15일 출석 · 16일 결석이면 50%, 시작 전 기록만 있으면 null. 공개된 기수는 출석부 · 내 스터디룸과 대조한다
  - 반 이동자는 최종 소속 반을 표시하고 출석부와 같은 기준으로 계산한다. 반 이동 합산 도입 시 세 화면을 함께 검증한다
  - 12월 참여자가 1월 기수에 자동 등록된 예에서 다른 이력이 없다면 공개 전에도 운영자 요약 · 탭 배지 · 참여 이력에 두 기수가 포함된다. 내 스터디룸은 공개 전 한 기수, 공개 후 두 기수다. 공개해도 중복 행이 생기지 않는다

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

- [ ] T400 [P] 목 데이터 · 핸들러 — `mock/msw/handlers/accounts.ts`의 `/api/admin/users` 그룹에 `GET /:id` · `/:id/studies` · `/:id/events` · `/:id/feedbacks` 추가(offset/limit 적용). 스펙 JSON과 같은 가상 데이터로 실명 유무, 직군 코드와 직접 입력값, 영문 도시명, 별명을 구성한다. 이메일은 `example.com`만 쓴다
- [ ] T401 [P] 시나리오 프리셋 — 정상(담당 · 참여 · 공개 전후 기수 · 재신청 · 취소 사유) · 온보딩 전 · 기존 회원 보충 전후 · 디스코드 미연동 및 빈 별명 · 휴면 · 최고 관리자 · 활동 없음 · 404 · 상세 500 · 탭 500 · 디스코드 보기 404 후 상세 성공/404/통신 실패 · 권한 변경 거절 후 잠금
- [ ] T402 타입 · 스키마 · 저장소 — `bo/features/users/types.ts`(spec 응답 4개), `response-schema.ts`(Zod), `repository.ts`(`userDetail` · `userStudies` · `userEvents` · `userFeedbacks`)
- [ ] T403 쿼리 — `bo/features/users/queries.ts`: `userKeys.detail/studies/events/feedbacks` 를 `userKeys.all` 아래에, `useUserDetail(id)` · `useUserStudies(id, enabled)` · `useUserEvents(id, offset, enabled)` · `useUserFeedbacks(id, offset, enabled)` (페이지는 `keepPreviousData`). 상세에서 `useRevealEmail` · `useRevealDiscord` · `useChangeAccountRole`의 기본 404 토스트를 끌 수 있게 한다. 목록의 오류 처리는 유지한다

### Phase UF2: 라우트 · 진입 · 복귀

- [ ] T410 라우트 — `bo/app/users/[id]/page.tsx` + `bo/features/users/components/UserDetail.tsx`(`<Suspense>`). id 검증 `^[1-9][0-9]{0,18}$` 실패면 API 없이 404 화면
- [ ] T411 목록 복귀 — `UsersTable.tsx` 이름 링크의 같은 탭 이동에서만 `features/users/list-return.ts`가 운영자 세션 · 대상 회원 · 목록 조건을 메모리에 연결한다. 상세 방문 기록의 식별자를 탭 전환에도 보존하고 뒤로 · 앞으로 가기에서 확인한다. 로그아웃 · 계정 변경 시 비우고, 직접 진입 · 새 탭 · 새로고침 · 일치하는 기록 없음은 `/users`로 보낸다. 검색어는 상세 URL · history state · 브라우저 저장소에 쓰지 않는다
- [ ] T412 404 · 오류 화면 — 상세 · 탭 · 이메일 보기 · 권한 변경의 404는 원문을 지우고 알림 없이 「유저를 찾을 수 없습니다.」 · 「탈퇴했거나 존재하지 않는 회원입니다.」 · 「유저 목록으로」(`ButtonLink`)만 표시한다. 디스코드 보기 404는 T423에서 확인한다. 첫 상세 조회 실패는 「정보를 불러오지 못했습니다. 다시 시도하세요.」 + 「다시 시도」, 로딩 중에는 스켈레톤

### Phase UF3: 상단 (헤더 · 기본 정보 · 요약)

- [ ] T420 헤더 — 아바타(사진 · 이니셜 폴백, 테두리 우선순위는 캡틴 → `navigatorCount > 0` → 크루), 닉네임(`name` null이면 `maskedEmail` 로컬파트), 실명이 있을 때만 괄호와 실명, 온보딩 미완료 · 휴면 툴팁 · 최고 관리자 배지. 온보딩 완료 시각이 없을 때만 미완료로 표시한다. 보조 줄에는 온보딩 상태 · 완료일과 최근 로그인을 표시하고 `discordNickname`이 있을 때만 구분점과 「디스코드 별명」을 붙인다
- [ ] T421 권한 배지 — 기존 `RoleBadgeSelect` + `useChangeAccountRole(id)`. 잠금 사유 툴팁, 대기 중 재선택 차단, 응답 전 기존 배지 유지
  - 목록과 상세의 `DISCORD_NOTICE`를 「변경 성공. 디스코드 권한은 별도로 변경해야 합니다.」로 통일한다. 변경 성공 시 `userKeys.all`을 무효화한다
  - 상세에서 변경 차단 사유가 있는 403 · 409는 `errorMessage`, 일반 실패는 「권한을 바꾸지 못했습니다. 다시 시도하세요.」를 한 번 표시한다. 실패 후에도 상세와 스터디 탭을 갱신해 권한과 잠금 사유 · 요약 · 담당 스터디를 맞춘다. 변경 요청은 자동 재시도하지 않는다. 회원 없음은 T412, 조회 권한 상실은 T423을 따른다
- [ ] T422 기본 정보 2열 × 4줄 — `@studyclub/utils`의 `jobDisplayLabel(jobTitle, 'ko')` · `formatRegionDisplay(countryCode, city, 'ko')` · `zoneLabel(timeZone, 'ko')` 사용. 이메일 · 디스코드 · 가입일 · 로그인 수단 · 마케팅은 스펙 표에 맞춘다. 미입력은 `—`, 마케팅 현재 버전 행이 없는 온보딩 완료자는 날짜 없는 「미동의」
- [ ] T423 이메일 · 디스코드 보기 — 각각 가린 채 시작한다. `IconButton size='xs'` 눈 아이콘은 요청 중 비활성화 + 「확인 중…」, 받으면 `reset()`, 직접 가리기는 해당 원문만 지우고 API 호출 없음
  - 같은 운영자 · 회원 · 상세 화면이면 권한 변경 성공 · 일반 실패, 재조회, 탭 또는 페이지 이동 시 열어 둔 항목만 유지한다. 원문은 화면 상태에만 두고 자동으로 다시 요청하지 않는다
  - 미연동 확인 시 디스코드 아이디만 지운다. 상세 이탈 · 회원 변경 · 새로고침 · 로그아웃 · 계정 전환 · 조회 권한 상실 · 회원 없음 확인 시 두 원문을 지운다. 무효가 된 요청의 늦은 응답은 무시한다
  - 디스코드 보기 404는 아이디를 가리고 상세를 한 번 재조회한다. 회원이 있으면 「연동된 디스코드 아이디를 확인할 수 없습니다.」 한 번, 미연동이면 별명과 보기 버튼도 숨긴다. 상세도 404면 T412, 통신 실패면 재시도 안내 한 번. 회원이 있거나 일시적으로 확인할 수 없으면 이메일은 유지한다
- [ ] T424 요약 4칸 — 참여 중 / 참여 · 운영, 누적(완주 · 중단, 전체 참여), 행사(확정, 전체 신청), 문의(수, 미확인 또는 「누적 접수 기록」). 단위 없음

### Phase UF4: 탭

- [ ] T430 탭 틀 — `Tabs` 배지는 `summary`(`uniqueStudyCount` · `totalEventsCount` · `feedbackCount`). `?tab=events|feedbacks` (`useSearchParams`, 기본 쿼리 없음, `history.replaceState`로 목록 복귀 식별자를 유지하며 URL 교체). 탭별 로딩 · 실패(「목록을 불러오지 못했습니다. 다시 시도하세요.」 + 「다시 시도」) · 빈 문구
- [ ] T431 스터디 · 클럽 탭 — 담당 캡틴 스터디 표(있을 때만: 스터디명 링크 · 구분 · 상태 라벨 · 진행 기간), 참여 필터(전체 · 참여 중 · 완주 · 참여 중단 + 건수) · 표(스터디명 링크 · 구분 · 소속 반 · 역할 · 참여 상태 · 출석률 · 참여 기간). 출석률 `79% (9.5/12)` / 클럽 `88%` / null `—`. 기간은 spec 「일시 · 날짜」 표(`endAtToLastDay` · `endedBy` · 클럽은 참여 중에도 기수 월 첫날부터 말일까지 서버 날짜 그대로, 두 날짜가 없으면 `—`)
- [ ] T432 행사 탭 — 행사명 링크 · 행사 일시(`YYYY-MM-DD HH:mm 약칭`) · 참여 방식 · 신청 상태 + 취소 사유 · 신청일. 20건 `Pagination`(한 페이지면 숨김), 탭 전환 시 1페이지
- [ ] T433 문의 탭 — 접수 시각 · 유형 배지 · 제목 링크 · 상태 배지(문의 목록 라벨 재사용). 20건 페이지
- [ ] T434 라벨 — `bo/features/users/labels.ts` 에 참여 상태 · 행사 상태 · 취소 사유 · 채널 · 로그인 수단 맵. 스터디 상태는 `lib/l10n.ts`의 `STATUS_LABEL`(`OPEN` → 「시작 전」), 문의 라벨은 기존 것을 import

### Phase UF5: 테스트 · 검사

- [ ] T440 [P] 컴포넌트 테스트 — `bo/features/users/user-detail.test.tsx`에서 스펙의 표기 사례 확인
  - 실명이 없을 때 빈 괄호 생략, 온보딩 완료 후 보충 전에도 미완료 배지 없음, 연동 회원의 보충 전후 별명과 미연동 · 공백 별명 생략
  - `BE` → 「백엔드 엔지니어」, 직접 입력은 원문, `US` · `Seattle` → 「미국/시애틀」, `America/Los_Angeles` → 「미국 · 로스앤젤레스」. 운영자 시간대를 바꿔도 회원의 지역 · 시간대 · 기수 날짜는 유지
  - 마케팅 미동의 날짜 유무와 온보딩 전 구분, 요약 · 담당 상태 · 출석률 · 클럽 기간 · 취소 사유
- [ ] T441 [P] 동작 테스트 — `bo/features/users/user-detail.behavior.test.tsx` (MSW)
  - 잘못된 ID 무호출 · 404 · 500 · `?tab=events` 진입 · 탭 500. 목록에서 진입해 탭 전환과 뒤로 가기 후에도 필터 · 검색어 · 페이지 복원, 같은 탭에서 다른 회원 주소를 직접 열거나 로그아웃 · 계정 전환 후에는 기본 목록
  - 보기 · 가리기 · 다시 보기와 중복 클릭 차단. 권한 변경 성공 · 거절 · 통신 오류 후 재조회와 단일 안내, 잠금 사유 · 담당 목록 갱신, 열린 항목만 유지하고 원문 추가 호출 없음. 화면 이탈 · 운영자 변경 · 조회 권한 상실 시 두 원문 삭제와 지연 응답 무시
  - 이메일 보기 · 권한 변경 404는 토스트 없이 화면 전환. 디스코드 보기 404 후 상세 성공 · 탈퇴 · 조회 실패에 따라 각각 안내 한 번 · 화면 전환만 · 재시도 안내 한 번
- [ ] T442 `frontend/` 에서 `pnpm --filter back-office-front lint` · `typecheck` · `test`, `pnpm --filter @studyclub/mock typecheck`, 레포 루트 `node scripts/check-component-drift.mjs` (날 `<button>` · 폼 요소 0)
- [ ] T443 Prober 테스트 케이스 — `.prober/tests/admin-user-detail.md`에 가상 계정 시나리오를 추가한다. 목록 복귀와 직접 진입, 열람 · 가리기, 권한 변경 후 재조회와 열람 유지, 회원 없음, 공개 전 기수, 탭 URL 복원, 잘못된 ID를 검증한다. Playground 시나리오와 구분해 실제 백오피스에서 확인한다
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
