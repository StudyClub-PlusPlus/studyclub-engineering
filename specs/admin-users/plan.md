# admin-users 구현 계획

> Spec: [spec.md](./spec.md) | 날짜: 2026-10-07 | 기준: `beta` @ `b8d8a08`
> 갱신: 2026-10-08 — API 이름을 기획 문서(PRD)에 맞춤 (`/api/admin/users`, `…/system-role`, 필터 `role`, PRD 에러 코드). 스펙 위치 `specs/admin-users/`
>
> **기획 확인 대기 1건을 지금 가정으로 구현한다** — 권한표에 「신청 폼·결과」 표 없음. (「참여 중」은 명부 행만 센다 — 2026-10-14 확정: 담당 캡틴은 신청했을 때만 명부에 있다.) 답이 다르면 아래 [바꾸기 쉬운 자리](#바꾸기-쉬운-자리)만 고친다.

## 대상 엔드포인트

spec.md 의 엔드포인트 전부다.

| Method | Path | 설명 |
|--------|------|------|
| GET | `/api/admin/users` | 회원 목록 — 필터·검색·페이지, 이메일 마스킹 |
| POST | `/api/admin/users/{accountId}/email-reveals` | 이메일 원본 + 감사 로그 |
| PATCH | `/api/admin/users/{accountId}/system-role` | 계정 권한 변경 + 감사 로그 |
| GET | `/api/admin/role-permissions` | 역할별 기본 권한표 |
| ~~GET~~ | ~~`/accounts`~~ | 삭제 — 화면이 옮겨 간 뒤 ([PR 나누기](#pr-나누기)) |

## 기술 결정

| 결정 | 선택 | 이유 |
|------|------|------|
| 컨트롤러 | 새 `AdminUserController` (`com.studyclub.api.account`), 클래스에 `@RequireAdmin`, `@RequestMapping("/api/admin")` | authz-guards — 인가는 어노테이션으로만. endpoint-convention — 관객별 컨트롤러, `Admin*` 이름. 기존 `api.auth.AccountController` 는 사용자 쪽(온보딩)이라 섞지 않는다 |
| 목록 조회 | JPQL DAO `AdminAccountJpqlDao` — `BackofficeStudyJpqlDao` 와 같은 모양(조건 조립 → count 쿼리 + 페이지 쿼리) | 이미 있는 패턴. 조건이 선택적이라 Spring Data 메서드 이름으로는 못 쓴다 |
| 역할 필터 | `role` enum(`ALL`·`CAPTAIN`·`NAVIGATOR`·`CREW`, 기본 `ALL`) 하나를 받아 DAO 가 조건으로 바꾼다 — `CAPTAIN`=`SYSTEM_ROLE = ADMIN`, `NAVIGATOR`=담당 스터디 있음, `CREW`=`SYSTEM_ROLE = MEMBER` | PRD 의 `role` 파라미터. 탭과 1:1 이라 화면이 그대로 보낸다 |
| 「참여 중」·「담당」 조건 | DAO 안 상수 한 곳 — `ACTIVE_STATUSES = {ACTIVE}`, `NAVIGATOR_ROLES = {LEADER}`. 「참여 중」은 `PARTICIPANT_ROLE` 을 보지 않는다 | 기획 답에 따라 바뀔 수 있는 조건을 한 곳에 모은다. 서브쿼리·IN 조회가 모두 이 상수를 쓴다 |
| 정렬·휴면 집계 | 페이지 쿼리에서 `STUDY_PARTICIPANT` 상관 서브쿼리 2개(담당 여부 · 참여 중 스터디 수)를 SELECT·ORDER BY 에 둔다. Hibernate HQL 이 ORDER BY 서브쿼리를 못 받으면 같은 모양의 native SQL 로 바꾼다 | 정렬이 서버라 집계가 페이지 쿼리 안에 있어야 한다. 회원 수백 명 규모라 상관 서브쿼리로 충분하다 |
| 담당 스터디 이름 | 페이지의 계정 ID 들로 명부 + 스터디 제목을 **한 번에**(`IN`) 조회해 메모리에서 묶는다 | 행마다 조회하면 N+1. 페이지 20행이라 IN 한 번이면 된다 |
| 검색 `q` | `lower(nickname) LIKE lower(:q)` (온보딩 완료자만, `%`·`_` 이스케이프) **OR** `lower(email) = lower(:q)` | 스펙 — 이름은 부분 일치, 이메일은 전체 일치만 |
| 마스킹 | `common` 모듈에 `com.studyclub.common.privacy.EmailMasking` 신설, `NotificationListResponse.maskEmail` 도 이것을 쓰게 바꾼다 | 그 메서드 주석이 "두 번째 사용처가 생기면 공용 유틸로 승격"이라고 해 둔 경우. 규칙이 한 곳이어야 두 화면의 가린 모양이 같다 |
| 이메일 보기 | 서비스 `@Transactional` 한 메서드에서 대상 조회 → 감사 로그 저장 → 원본 반환. 컨트롤러가 `ResponseEntity` 로 `Cache-Control: no-store` | 저장이 실패하면 예외로 롤백되어 원본이 나가지 않는다 |
| 권한 변경 잠금 | `AccountRepository` 에 `@Lock(PESSIMISTIC_WRITE)` + `select a from Account a where a.systemRole = ADMIN` 메서드를 추가해 행 목록을 받고 개수를 센다 | 스펙 처리 규칙 1. 기존 `findByIdForUpdate` 와 같은 방식 |
| 잠금 범위 | `SYSTEM_ROLE` 에 인덱스를 두지 않는다. MySQL 은 잠금 읽기가 훑은 행을 잠그므로 실제로는 `ACCOUNT` 전체 행이 잠깐 잠긴다 | 캡틴이 드물게 하는 일이고 트랜잭션이 짧다. 문제가 보이면 인덱스로 잠금 범위를 줄인다 |
| 엔티티 메서드 | `Account.changeSystemRole(SystemRole) : boolean` — 값이 바뀌었으면 `true` | setter 금지. 같은 값이면 `false` 로 "변경 없음·감사 기록 없음"을 판정한다. 「본인」·「마지막 캡틴」은 계정 하나로 판단할 수 없는 규칙이라 서비스가 본다 |
| 감사 로그 | domain 모듈 `com.studyclub.domain.audit` — `AdminAuditLog`(BaseEntity, 정적 팩토리 `emailReveal(...)`·`roleChange(...)`), `AdminAuditAction` enum, `AdminAuditLogRepository` | 어떤 애그리거트에도 속하지 않는 insert-only 로그 (`AccountLeaveReason` 과 같은 위치 감각). 팩토리로 만들어 ACTION 과 BEFORE/AFTER 조합이 어긋나지 않게 한다 |
| 마이그레이션 | `V36__admin_audit_log.sql` — 테이블 + 인덱스 2개. 번호는 구현 PR 을 올릴 때 `backend/scripts/check-migration-versions.sh` 로 다시 확인 | 계획 때는 V31 이었으나 구현 중 beta 가 V35 까지 와서 V36 (2026-10-09) |
| 권한표 정의 | api 모듈 `com.studyclub.api.account.RolePermission` enum — `key`·`scope`·`label`·`allowedRoles`, 선언 순서 = 표 순서. 행은 POL-0001 (스터디 단위 5 · 사이트 전체 7), 그룹의 열(`roles`)도 enum 옆 정의에서 나온다 | 앞으로 게이팅을 붙일 인가 어노테이션도 api 모듈(`auth.security`)에 있어 같은 모듈에서 참조한다. 역할 키는 `SystemRole.ADMIN`·`ParticipantRole.LEADER`·`SystemRole.MEMBER` 의 이름을 그대로 쓴다 |
| 에러 코드 | `ErrorCode` 에 `CANNOT_CHANGE_OWN_ROLE(409)`·`LAST_ADMIN_REQUIRED(409)` 을 `CONFLICT` 뒤에 추가 | 스펙. `fromStatus(409)` 는 첫 409 인 `CONFLICT` 를 써야 한다 |
| 잠금 사유 계산 | 목록 서비스가 요청자 ID 와 `ADMIN` 수(COUNT 한 번)로 행마다 계산 | 스펙 — 판정은 서버 한 곳 |
| 동시성 테스트 | Testcontainers 를 들이지 않는다. H2 의 `SELECT … FOR UPDATE` 행 잠금으로 두 스레드 동시 강등 테스트를 시도하고, 결과가 불안정하면 판정 로직 단위 테스트 + stage(MySQL) 수동 확인으로 대신한 뒤 PR 에 적는다 | 외부 라이브러리 추가는 합의가 필요하다 (AGENT.md). 테스트 설정도 MySQL 없이 도는 것이 원칙이다 |
| FE 구조 | `features/users/` 를 새로 쓴다 — `types.ts`(응답 타입), `queries.ts`(`useUsers(filter)`·`useRevealEmail`·`useChangeAccountRole`·`useRolePermissions`). 화면은 playground `UsersTable` 을 옮기고 `@studyclub/ui` 의 Badge·Modal·Pagination·Toast·Segmented 를 쓴다 | 백오피스 기존 규약(키·fetcher·훅을 한 파일에). 프로토가 같은 UI 키트를 쓴다 |
| 이메일 원본 보관 (FE) | 페이지 컴포넌트 state(`Map<accountId, email>`)에만 둔다. 목록이 다시 오면 비운다. mutation 결과를 쿼리 캐시에 넣지 않는다 | 스펙 — 화면 메모리에만, 목록 재조회·화면 이탈 시 다시 가림 |
| 권한표 모달 (FE) | 응답의 `groups`→`roles`(열)→`permissions`(행)를 순서대로 그리기만 한다. 열 이름표(`ADMIN`→캡틴 …)·표 제목(`scope`)은 맵 하나, 맵에 없는 키는 키 문자열 그대로 | 행·그룹이 늘어도 FE 를 고치지 않는다 (「신청 폼·결과」 표가 들어올 수 있다) |
| 권한 변경 화면 | 낙관적 갱신 없음. mutation `isPending` 인 줄만 비활성화 + 「변경 중」, 성공 시 `['users']` 무효화 + 디스코드 안내 토스트, 실패 시 `errorMessage` 토스트 | 스펙 「화면 동작」 |
| 디스코드 안내 문구 | playground 에 반영되기 전까지는 임시 문구(「디스코드 설정은 운영자에게 문의해 바꿔 주세요.」)를 상수 하나로 두고, 반영되면 그 문구로 바꾼다 | 문구·모양은 playground 를 따른다 (스펙) |
| FE 에러 처리 | `ApiError` 를 그대로 쓰고 `errorMessage` 만 띄운다 | 이번 화면은 에러 코드로 분기할 곳이 없다 (잠금 사유는 목록 응답이 이미 준다) |

## 바꾸기 쉬운 자리

기획 확인을 기다리는 가정이 바뀌면 여기만 고친다.

| 가정 | 바뀌면 고칠 곳 |
|---|---|
| 권한표에 「신청 폼·결과」 표 없음 | `RolePermission` 에 그룹·행 추가 + FE 열 이름표 맵에 「담당 캡틴」·「다른 캡틴」 |
| 「회차 관리」 행 (POL-0001 기준, 프로토에는 없음) | `RolePermission` 한 줄 |

## 애그리거트 매핑

[ddd-guide.md](../../docs/backend-development-guide/ddd-guide.md) 기준.

- **Account** (루트) → `AccountRepository` — 목록의 계정 필드, 권한 변경(`changeSystemRole`), 이메일 원본
- **StudyParticipant** → `ACCOUNT_ID`·`STUDY_ID` 로 ID 참조. 담당 여부·참여 중 스터디 수·담당 스터디 목록 (DAO 의 서브쿼리 / IN 조회)
- **Study** → `STUDY_ID` 로 ID 참조. 담당 스터디 제목
- **AdminAuditLog** (독립 로그) → `AdminAuditLogRepository`. 행위한 서비스가 같은 트랜잭션에서 저장한다
- 「본인 변경 금지」·「마지막 캡틴」 은 계정 여러 개를 봐야 하는 규칙이라 `AdminAccountRoleService`(api) 에 둔다. 엔티티는 값 전이만 맡는다

## 구현 순서

BE 와 FE 는 처음부터 병렬로 간다. FE 는 MSW 목으로 화면을 먼저 만든다.

**BE**
1. common — `EmailMasking` + 단위 테스트, `ErrorCode` 2개 추가
2. domain — `Account.changeSystemRole` + 단위 테스트, `AdminAuditLog`·`AdminAuditAction`·`AdminAuditLogRepository`, `AccountRepository` 잠금 조회, `V36__admin_audit_log.sql`
3. api — 회원 목록: DAO·서비스·DTO·컨트롤러 GET + 통합 테스트
4. api — 이메일 보기: 서비스·컨트롤러 POST + 통합 테스트(감사 기록·no-store·롤백)
5. api — 권한 변경: 서비스·컨트롤러 PATCH + 통합 테스트 + 동시성 테스트 시도
6. api — 권한표: `RolePermission`·컨트롤러 GET + 통합 테스트
7. `NotificationListResponse` 가 `EmailMasking` 을 쓰게 교체 (기존 알림 테스트로 회귀 확인)

**FE**
1. mock — 응답 타입·목 데이터·MSW 핸들러(`/api/admin/users` 그룹, 권한표) + 에러 프리셋
2. `features/users/types.ts`·`queries.ts`
3. 목록 화면 — 탭·검색·인원 수·표(이름·휴면·이메일·권한·네비게이터·가입일)·페이지·빈 결과
4. 이메일 「보기」
5. 권한 배지 선택 — 잠금 사유 툴팁, 변경 중, 실패 토스트, 디스코드 안내
6. 권한표 모달

**마무리**
1. 메인이 BE `./gradlew check`, FE `lint`·`typecheck`·`test` 를 다시 돌린다
2. 로컬에서 BE + 백오피스를 함께 띄워 실제 API 로 화면을 확인한다
3. 리뷰 — 전체 리뷰 1회 + 권한 변경·이메일 보기 서비스(잠금·트랜잭션)만 집중 리뷰 1회
4. 스펙 상태를 `구현중` → (머지 후) `구현완료`, `docs/roadmap/tasks.md` 한 줄

## PR 나누기

**BE PR → FE PR** 순서로 두 개를 올린다.

| PR | 담는 것 | 머지 순서 |
|---|---|---|
| BE | 새 엔드포인트 4개, 감사 로그 엔티티·마이그레이션, 마스킹 유틸, 에러 코드. **옛 `GET /accounts` 는 남긴다** | 먼저 |
| FE | 백오피스 유저 화면·쿼리·목. **그리고 옛 `GET /accounts` 삭제**(`AccountController.list`) + endpoint-convention 표 정정 | BE 다음 |

옛 엔드포인트를 BE PR 에서 지우면 FE PR 이 머지되기 전까지 stage 의 유저 화면이 깨진다. 화면을 옮기는 PR 에서 함께 지우면 어느 순간에도 끊기지 않는다.

## 의존성

- **ERD 변경**: 있음 — `ADMIN_AUDIT_LOG` (문서는 스펙 PR #163, 엔티티·마이그레이션은 BE PR)
- **SecurityConfig**: 변경 없음 — `/api/admin` 은 기본 `authenticated()`, 캡틴 판정은 `@RequireAdmin`
- **authz-guards**: `@RequireAdmin`·`AdminGuardInterceptor` (#178, 머지됨)
- **playground**: 이메일 「보기」·디스코드 안내가 아직 반영 전 — 화면 모양·문구만 영향, API 무관. 반영되면 FE PR 에서 맞춘다
- **스펙 미확정**: 감사 로그 보관 기간 — 구현에 영향 없음 (오래된 기록 삭제는 범위 밖)
- **시작 시점**: 스펙 PR #163 머지됨(2026-10-08). API 이름을 PRD 에 맞추는 스펙 수정은 별도 PR

## 리스크

- **잠금 동작이 H2 와 MySQL 에서 다를 수 있다.** 동시성 테스트가 H2 에서 통과해도 MySQL 을 보증하지 않는다 → stage 에서 두 브라우저로 서로 강등하는 수동 확인을 PR 체크리스트에 넣는다.
- **잠금 범위** — 위 기술 결정대로 `ACCOUNT` 전체 행이 잠깐 잠긴다. 그 사이 다른 계정의 온보딩·프로필 수정이 기다린다. 짧아서 감수한다.
- **ORDER BY 서브쿼리** — HQL 이 못 받으면 native SQL 로 바꾸는데, H2(MySQL 모드)와 MySQL 의 방언 차이로 테스트와 운영이 갈릴 수 있다. native 로 가면 H2·MySQL 공통 문법만 쓴다.
- **마스킹 유틸 이동** — 알림 목록 응답이 바뀌지 않아야 한다. 기존 `AdminNotificationIntegrationTest` 로 확인한다.
- **탈퇴와의 차이** — `DELETE /api/me` 는 마지막 캡틴도 탈퇴시킨다 (user-leave 의 결정: SQL 로 복구 가능). 이 스펙의 「마지막 캡틴」 검사는 권한 변경에만 걸린다. 의도된 차이다.
- **FE 의 원본 이메일** — 컴포넌트 state 에만 두지만 React DevTools 로는 보인다. 캡틴 본인의 브라우저라 받아들인다. 쿼리 캐시·localStorage 에는 넣지 않는다.

---

# 유저 상세 (ST-057) 구현 계획

> Spec: [spec.md 「유저 상세」](./spec.md#유저-상세) | PRD: [captain-view-user-detail](../../01-planning/stories/captain-view-user-detail/PRD.md) | 날짜: 2026-12-13 | 기준: `beta` @ `8a5c2648`
>
> 스키마 변경 없음 · 새 에러 코드 없음 · 외부 라이브러리 추가 없음. BE 1명 · FE 1명이 처음부터 병렬로 간다 — FE 는 MSW 목으로 먼저 만든다.

## 대상 엔드포인트

| Method | Path | 설명 | 비고 |
|--------|------|------|------|
| GET | `/api/admin/users/{accountId}` | 단건 상세 — 기본 정보 · `summary` · 잠금 사유 · 휴면 | 신규 |
| GET | `/api/admin/users/{accountId}/studies` | 담당 캡틴 스터디 · 참여 이력 · 출석률 | 신규 |
| GET | `/api/admin/users/{accountId}/events` | 행사 신청 이력 (offset/limit) | 신규 |
| GET | `/api/admin/users/{accountId}/feedbacks` | 문의 · 오류 신고 이력 (offset/limit) | 신규 |
| POST · POST · PATCH | `…/email-reveals` · `…/discord-reveals` · `…/system-role` | 기존 재사용 | BE 변경 없음, FE 연동만 |

## 기술 결정

| 결정 | 선택 | 이유 |
|------|------|------|
| 컨트롤러 | 기존 `AdminUserController` 에 GET 4개를 더한다 (`@RequireAdmin` 클래스 그대로) | 같은 관객 · 같은 경로 묶음. 인가는 어노테이션으로만 (authz-guards) |
| 서비스 | 새 `AdminUserDetailService`(api `account` 패키지, `@Transactional(readOnly = true)`) 한 클래스에 메서드 4개 — `getDetail` · `getStudies` · `getEvents` · `getFeedbacks`. 각 메서드 첫 줄에서 `accountRepository.findById` → 없으면 `BusinessException(NOT_FOUND, "회원을 찾을 수 없습니다.")` | 탭 API 도 계정부터 확인해야 도중 탈퇴가 404 로 보인다. 목록 서비스(`AdminAccountQueryService`)는 페이지 조회 전용이라 섞지 않는다 |
| 응답 DTO | record 4개 — `AdminUserDetailResponse`(+ `Summary`, `MarketingConsent`), `AdminUserStudiesResponse`(+ `OwnedStudy`, `Participation`), `AdminUserEventPageResponse`(+ `Item`), `AdminUserFeedbackPageResponse`(+ `Item`). enum 필드는 도메인 enum 타입 그대로(`SystemRole` · `StudyStatus` · `StudyKind` · `ParticipantRole` · `ParticipantStatus` · `ClubEventRegistrationStatus` · `ClubEventRegistrationCancelReason` · `EventChannel` · `FeedbackType` · `FeedbackStatus` · `Issuer`) | 기존 목록 응답과 같은 방식 — 문자열로 바꾸지 않는다 |
| `Cache-Control` | 네 메서드 모두 `ResponseEntity.ok().cacheControl(CacheControl.noStore())` | 이메일 보기와 같은 방식 |
| 잠금 사유 · 휴면 · 최고 관리자 | **목록과 같은 재료 쿼리를 그대로 부른다** — `countBySystemRole(ADMIN)`, `studyRepository.findOwnerCaptainIdsWithStatusNotIn(List.of(id), StudyStatus.ENDED_STATUSES)`, `superAdmins.includes(...)`, `AdminAccountDao.getParticipationPeriods(List.of(id))`, 최근 로그인은 `AdminAccountDao` 에 `findLastLoginAt(accountId)`(목록 행 쿼리와 같은 `MAX(i.lastLoginAt)`) 하나를 더한다. 계산은 `Account.roleChangeBlockedReason(...)` · `Account.isDormant(...)` | AGENT.md 「같은 판정은 같은 메서드 · 같은 재료 쿼리」. 목록과 상세가 다른 쿼리를 쓰면 같은 사람이 목록에서는 잠기고 상세에서는 풀린다 |
| 요약 집계 | 명부 행은 `studyParticipantRepository.findByAccountId(id)` 한 번으로 받아 메모리에서 센다(`ACTIVE` · `LEADER` 는 `STUDY_ID` distinct, 완주 · 중단 · 전체는 행 수, `DELETED` 제외). 담당 스터디는 `StudyRepository.findByOwnerCaptainId(id)`(신규, 상태 무관) 한 번 → `ownedOngoingCount` 와 `uniqueStudyCount`(STUDY_ID 합집합). 행사 · 문의는 COUNT 쿼리 — `ClubEventRegistrationRepository.countByAccountId` · `countByAccountIdAndStatus(CONFIRMED)`, `FeedbackRepository.countByAccountId` · `countByAccountIdAndStatus(NEW)` (없으면 추가) | 한 사람의 행이라 수십 건. 쿼리 수가 행 수와 무관하게 고정(약 10개) |
| 출석률 재사용 | `MyStudyQueryService.getMyStudies` 와 **같은 일괄 조회 4개**를 쓴다 — `findByAccountId` → `studyRepository.findAllById(studyIds)` · `studyProgramRepository.findAllByIdIn(programIds)` · `studyMeetingRepository.findByStudyGroupIdInOrderByScheduledAt(groupIds)` · `studyAttendanceRepository.findByAccountIdAndStudyIdIn(id, studyIds)`, 반 이름은 `studyGroupRepository.findAllById(groupIds)`. 행마다 `AttendanceRateCalculator.components(participant, 그 반 회차, 출석 맵, now)` → 분자 · 분모 · `rate()` | 사이트 내 스터디 · 명부와 같은 계산기 · 같은 재료. 반 이동 합산이 구현되면 그 변경이 계산기 · 재료 조회를 고치므로 이 서비스도 그 경로를 부르게 맞춘다 — 별도 산식을 두지 않는다 |
| 재료 묶기 | `MyStudyQueryService` 의 조회 묶음을 복사하지 말고, 공용 조회 한 곳(`participant` 패키지의 `ParticipationAttendanceLoader` 같은 package-private 아닌 컴포넌트)으로 빼서 두 서비스가 같이 쓴다. 빼는 김에 `MyStudyQueryService` 는 동작을 바꾸지 않는다(기존 `MyStudy*` 테스트 그대로 통과) | 「같은 재료 쿼리」를 코드로 보장한다. 둘이 따로 고쳐지면 내 스터디와 유저 상세의 출석률이 갈린다 |
| 참여 끝 시각 | `participant.participationPeriod(study.getStatus(), study.getEndAt()).endedAt()` 를 쓰고 `ACTIVE` 만 null. `endedBy` 는 `WITHDRAWN` 에서 결과가 `LEFT_AT` 과 같으면 `LEFT`, 아니면 `STUDY_END` | 휴면 판정과 같은 메서드 — 「중단일과 종료일 중 이른 날」을 한 곳에서 |
| 클럽 기수 날짜 | 작은 순수 함수 `ClubCohortDates.of(startAt, endAt)` — `ZoneId.of("Asia/Seoul")` 로 `startAt` 날짜, `endAt.minusNanos(1)` 날짜. `kind = CLUB` 일 때만 | `END_AT` 이 다음 달 1일 0시 KST. 서버가 KST 날짜를 주면 화면이 시간대 판정을 다시 하지 않는다 |
| 정렬 | `/studies` 는 메모리 정렬(스펙 표의 Comparator). `/events` · `/feedbacks` 는 쿼리 `ORDER BY CREATED_AT DESC, ID DESC` + offset/limit | 앞은 전체를 주고, 뒤 둘은 페이지라 DB 정렬이어야 한다 |
| 행사 조회 | JPQL 한 쿼리 — `SELECT r.id, e.id, e.title, e.startsAt, r.channel, r.status, r.cancelReason, r.createdAt FROM ClubEventRegistration r JOIN ClubEvent e ON e.id = r.clubEventId WHERE r.accountId = :id ORDER BY r.createdAt DESC, r.id DESC` (생성자 표현식 · `setFirstResult/MaxResults`) + `countByAccountId` | 행마다 행사를 읽으면 N+1. ID 참조(FK 없음)라 `ON` 조인. 애그리거트를 넘는 읽기 전용 조회라 api 모듈 DAO(`AdminUserEventJpqlDao`)에 둔다 — `AdminAccountJpqlDao` 와 같은 자리 |
| 문의 조회 | `FeedbackRepository` 에 `findByAccountIdOrderByCreatedAtDescIdDesc(accountId, Pageable)` 대신 offset/limit 를 그대로 받는 JPQL(`setFirstResult`)로 — 기존 `FeedbackService` 운영 목록이 offset 을 다루는 방식을 따른다 | `PageRequest` 는 offset 이 limit 의 배수여야 해서 공통 offset/limit 계약과 안 맞는다 |
| 입력 검증 | `offset ≥ 0`, `1 ≤ limit ≤ 100` 을 서비스에서 확인해 400 `INVALID_INPUT` (목록 · 문의 운영 목록과 같은 상수 `DEFAULT_LIMIT 20` · `MAX_LIMIT 100`). 경로 `accountId` 형식 오류는 기존 `GlobalExceptionHandler` 가 400 | 기존 규칙 그대로 |
| `legacyDiscordNickname` | 서비스에서 `jobTitle == null && countryCode == null` 일 때만 `account.getDiscordNickname()` | 별명은 개인정보일 수 있어 필요한 경우에만 |
| 온보딩 전 null | 서비스에서 `onboardingCompletedAt == null` 이면 `name` · `jobTitle` · `countryCode` · `city` · `timeZone` · `marketingConsent` 를 null | PRD 상태표를 서버가 정한다 |
| 마케팅 동의 | `accountConsentRepository.findByAccountId(id)` 중 `MARKETING` 을 `agreedAt DESC, id DESC` 로 첫 행. 없으면 `{false, null}` | 버전마다 행이 생길 수 있어(UNIQUE 에 버전 포함) 최신 하나 |
| 로그인 수단 | `accountIdentityRepository.findByAccountId(id)` 의 `issuer` 를 enum 선언 순서(`GOOGLE`, `APPLE`, `EMAIL`)로 정렬 · 중복 제거 | |
| FE 라우트 | `bo/app/users/[id]/page.tsx` — 클라이언트 컴포넌트 `features/users/components/UserDetail.tsx` 를 `<Suspense>` 안에 둔다(`useSearchParams`). id 가 `^[1-9][0-9]{0,18}$` 가 아니면 쿼리를 켜지 않고 「유저를 찾을 수 없습니다.」 | PRD 완료 기준 8. 잘못된 주소에 서버 400 을 받아 다시 고르는 것보다 단순하다 |
| FE 목록 복귀 | `features/users/list-return.ts` — sessionStorage 키 `users:list-search` 에 목록 쿼리 문자열만 저장(`UsersTable` 이름 링크 `onClick`). 상세의 「← 유저 목록」은 `useUsersListHref()` — 첫 렌더 `/users`, 마운트 뒤 저장값. 저장 실패는 조용히 `/users` | 프로토 `users-list-return.ts` 그대로. 목록 필터는 이미 URL 쿼리(`role` · `q` · `page`)에 있어 문자열만 옮기면 된다 |
| FE 탭 상태 | `?tab=` 은 `useUrlState({ tab: 'studies' }, { tab: ['studies','events','feedbacks'] })` — 기본값은 URL 에 안 싣고 `router.replace` | 기존 `use-url-state` 규약. 뒤로 가기로 탭 복원 |
| FE 쿼리 키 | `userKeys.detail(id)` · `studies(id)` · `events(id, offset)` · `feedbacks(id, offset)` 를 `userKeys.all(['users'])` 아래 | 기존 `useChangeAccountRole` 의 `invalidateQueries(userKeys.all)` 가 상세 · 탭을 함께 다시 받는다 — 권한 변경 직후 재조회 요구를 새 코드 없이 만족 |
| FE 민감정보 state | 상세 화면 컴포넌트의 `useState<string \| null>` 두 개(이메일 · 디스코드). 기존 `useRevealEmail(accountId)` · `useRevealDiscord(accountId)` 를 쓰고 받자마자 `reset()`. `useEffect` 로 ① `accountId` 변경 ② 상세 쿼리 `dataUpdatedAt` 변경 ③ 언마운트 때 둘 다 null | 목록의 `use-revealed-emails` 와 같은 원칙(캐시 · URL · storage 금지). 상세 재조회 시점 = `dataUpdatedAt` 이 바뀌는 때라 권한 변경 성공 · 다시 시도 모두 덮는다 |
| FE 디스코드 404 문구 | 상세 화면에서만 `useRevealDiscord` 의 `onError` 를 덮지 않고, 호출부 `mutate(_, { onError })` 에서 `status === 404` 면 「연동된 디스코드 아이디를 확인할 수 없습니다.」. 훅 기본 토스트와 겹치지 않게 훅에 옵션 하나(예: 404 일 때 기본 토스트를 띄우지 않음)를 더한다. 목록 화면의 동작은 바꾸지 않는다 | PRD 상태표 「디스코드 404」 |
| FE 404 전환 | `ApiError.status === 404` 를 상세 · 탭 · 보기 · 권한 변경 어느 쪽에서 받아도 화면 state `notFound = true` | 도중 탈퇴 |
| FE 라벨 | `features/users/labels.ts` 에 유저 상세 라벨 맵을 더한다(참여 상태 · 행사 상태 · 취소 사유 · 채널 · 로그인 수단). 스터디 상태는 `features/studies` 의 기존 이름표, 문의 유형 · 상태는 `features/feedbacks/labels.ts` 를 import | 같은 값의 화면 이름을 한 곳에 |
| FE 부품 | `@studyclub/ui` 의 `Tabs`(배지) · `Badge` · `Pagination` · `IconButton size='xs'` · `ButtonLink` · `EmptyState` · `Avatar` · `FilterChip`/`Segmented`(참여 필터) · `toast`. 권한 배지는 기존 `features/users/components/RoleBadgeSelect.tsx` 재사용. 새 ui 부품이 필요하면 `pnpm --filter @studyclub/ui new-component` (CLAUDE.md) | 프로토가 같은 키트를 쓴다. 날 `<button>` 금지(drift 검사) |
| FE 지역 · 시간대 | 국가명 `new Intl.DisplayNames(['ko'], { type: 'region' })` 를 모듈 상수로 한 번 만들고 `try/catch`(잘못된 코드면 코드 그대로). 시간대 `zoneLabel(tz, 'ko')` (`@studyclub/utils`) | 라이브러리 추가 없음. 신청자 탭과 같은 시간대 표기 |

## 애그리거트 매핑

[ddd-guide.md](../../docs/backend-development-guide/ddd-guide.md) 기준. 모두 읽기 전용 조회라 애그리거트 상태를 바꾸지 않는다.

- **Account** (루트) — 기본 정보 · `roleChangeBlockedReason` · `isDormant` · `isDiscordLinked`. 판정은 기존 엔티티 메서드
- **AccountIdentity · AccountConsent** — Account 애그리거트 안. 각 리포지터리의 `findByAccountId`
- **StudyParticipant** — `participationPeriod` 재사용. `ACCOUNT_ID` 로 ID 참조
- **Study · StudyProgram · StudyGroup · StudyMeeting** — ID 참조. 일괄 `IN` 조회
- **StudyAttendance** — 계정 · 스터디 목록으로 일괄 조회, 계산은 `AttendanceRateCalculator`
- **ClubEventRegistration · ClubEvent** — ID 참조, DAO 한 쿼리 조인
- **Feedback** — `ACCOUNT_ID` 로 조회

## 구현 순서

**BE** (FE 와 병렬)
1. 공용 재료 조회 추출 — `MyStudyQueryService` 의 명부 · 스터디 · 프로그램 · 회차 · 출석 일괄 조회를 공용 컴포넌트로 빼고 기존 테스트로 회귀 확인
2. 리포지터리 · DAO 추가 — `StudyRepository.findByOwnerCaptainId`, `AdminAccountDao.findLastLoginAt`, 행사 · 문의 count 메서드, `AdminUserEventJpqlDao`, 문의 페이지 조회
3. `GET /users/{accountId}` — DTO · 서비스 `getDetail` · 컨트롤러 + 통합 테스트(목록과 같은 잠금 사유 · 휴면 대조 포함)
4. `GET …/studies` — `ClubCohortDates` 단위 테스트, `endedAt/endedBy` 단위 테스트, 통합 테스트(명부 `attendanceRate` 와 대조)
5. `GET …/events` · `GET …/feedbacks` — 통합 테스트(정렬 · 페이지 · 400 · 404)
6. 쿼리 수 상한 테스트, `./gradlew check`

**FE** (MSW 로 BE 와 병렬)
1. 목 — `mock/msw/handlers/accounts.ts` 에 4개 핸들러 + 시나리오 프리셋, 가상 데이터(`example.com`)
2. `types.ts` · `response-schema.ts`(Zod) · `repository.ts` · `queries.ts`
3. 라우트 · 목록 이름 링크 · 목록 복귀 · 404/잘못된 ID 화면
4. 헤더 · 기본 정보 · 요약 4칸 (라벨 · 지역 · 시간대 · 날짜 포맷)
5. 이메일 · 디스코드 보기 · 다시 가리기, 권한 배지 연동
6. 탭 3개 (URL `?tab`, 지연 조회, 로딩 · 실패 · 빈 상태, 페이지, 참여 필터, 클럽 기수 기간)
7. 컴포넌트 · 동작 테스트, `lint` · `typecheck` · `test`, `node scripts/check-component-drift.mjs`
8. Prober 테스트 케이스 `.prober/tests/admin-user-detail.md` (사용자 동작이 바뀌는 PR — AGENT.md 개발 규칙 5)

**마무리**
1. 로컬에서 BE + 백오피스를 함께 띄워 실제 API 로 확인 (가상 계정으로: 캡틴 · 크루 · 온보딩 전 · 클럽 참여자)
2. 스펙 상태 `스펙작성중` → `구현중` → 머지 뒤 `구현완료`, PRD 「개발 범위」 BE · FE 줄과 `specs/README.md` 함께
3. `develop` 에 합쳐 stage 에서 기획 · 디자인 확인

## PR 나누기 · 병렬

| PR | 담는 것 | 머지 순서 |
|---|---|---|
| BE | 엔드포인트 4개 · DTO · 서비스 · DAO · 테스트 · 공용 재료 조회 추출 | 먼저 (FE 와 동시에 개발) |
| FE | back-office-front 상세 화면 · 목 · 테스트 · Prober 케이스 | BE 다음 — 먼저 머지되면 stage 에서 상세가 404 를 받는다 |

- 둘이 맞춰야 하는 것은 **스펙의 응답 JSON 뿐**이다. 필드 이름 · 타입 · null 규칙이 다르면 스펙을 먼저 고친다
- FE 는 상세 진입 링크(목록 이름)를 FE PR 에서 함께 연다 — BE 없이 링크만 나가는 순간이 없다

## 의존성

- **ERD · 마이그레이션**: 없음
- **SecurityConfig**: 변경 없음
- **온보딩 개편**(실명 · 직군 · 지역 수집, POL-0007 개정): **배포 선행 조건**(PRD). 개발은 기다리지 않는다 — `realName` 은 null 로 두고 화면은 괄호를 생략한다. 개편이 실명 컬럼을 더하면 서비스 한 줄(`realName` 소스)만 바꾼다
- **출석 반 이동 합산**(attendance 스펙 2026-11-19, 구현 전): 공용 재료 조회를 함께 쓰므로 그 구현이 이 화면에도 반영된다
- **club-cohort `COHORT_MONTH`**: 쓰지 않는다

## 리스크

- **출석률 재료가 갈릴 위험** — 공용 조회로 빼지 않고 복사하면 내 스터디 · 명부 · 유저 상세가 따로 고쳐진다 → 기술 결정대로 한 곳에서. 통합 테스트가 명부 값과 대조한다
- **목록과 상세의 잠금 사유 · 휴면 불일치** — 재료 쿼리가 달라지면 생긴다 → 같은 저장소 메서드를 부르고, 통합 테스트가 같은 회원의 목록 행과 상세를 대조한다
- **클럽 날짜 경계** — `END_AT` 이 KST 0시가 아닌 옛 데이터면 말일이 하루 어긋날 수 있다. 스펙은 `END_AT − 1ns` 의 KST 날짜로 정했으니 데이터 문제로 본다
- **탭 배지와 탭 `total` 의 순간 차이** — 스펙이 허용한 차이다. 페이지 수는 탭 `total` 로
- **개인정보 노출** — 새 응답에 원본 이메일 · 디스코드 아이디가 들어가지 않는지 통합 테스트가 본문 전체를 문자열로 검사한다. `legacyDiscordNickname` 은 조건부
- **성능** — 한 사람 기준이라 행 수가 작다. 쿼리 수 상한 테스트로 N+1 만 막는다
