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

> Spec: [spec.md 「유저 상세」](./spec.md#유저-상세) | PRD: [captain-view-user-detail](../../01-planning/stories/captain-view-user-detail/PRD.md) | 갱신 2026-12-21 | [프로필 개편 #657](https://github.com/StudyClub-PlusPlus/studyclub-engineering/pull/657) 머지 후 개발
>
> #657의 프로필 컬럼과 공통 함수를 사용한다. 이 작업은 스키마 · 에러 코드 · 외부 라이브러리를 추가하지 않는다. BE와 FE가 병렬로 개발하고 FE는 MSW로 먼저 검증한다.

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
| 요약 집계 | 명부는 `studyParticipantRepository.findByAccountId(id)`로 한 번 읽는다. `DELETED`는 제외하고 공개 전(`DRAFT`) 기수의 명부도 포함한다. 참여 중과 그중 네비게이터인 건수는 `STUDY_ID` 중복을 빼고 완주 · 중단 · 전체는 행 수를 센다. 담당은 `StudyRepository.findByOwnerCaptainId(id)`로 모든 상태를 읽고, 운영 중은 잠금 판정과 같은 저장 상태 기준(`ENDED` · `CLOSED` 제외)으로 센다. `uniqueStudyCount`는 담당과 명부의 스터디 ID 합집합 크기다 | 같은 스터디를 담당하면서 참여하면 운영과 참여에 각각 한 번, 탭 배지에 한 번 포함한다 |
| 행사 · 문의 집계 | `ClubEventRegistrationRepository`와 `FeedbackRepository`의 `countByAccountId` · `countByAccountIdAndStatus`를 쓴다. 확정은 `CONFIRMED`, 미확인은 `NEW`로 센다 | 행 수가 늘어도 쿼리 수는 고정된다 |
| 공용 조회 | `MyStudyQueryService`의 명부 조회와 스터디 · 프로그램 · 회차 · 출석 일괄 조회를 `participant` 패키지의 `ParticipationAttendanceLoader`로 추출한다. 반 이름도 `studyGroupRepository.findAllById(groupIds)`로 한 번에 읽는다. 공개 여부(`study.isPubliclyVisible()`)는 내 스터디룸에서만 검사한다 | 공개 전 다음 기수에 이미 등록된 회원도 운영자는 요약 · 탭 배지 · 참여 이력에서 확인해야 한다 |
| 출석률 | 현재 반 회차 중 클럽은 `m.isBeforeCohortStart(study.getStartAt())`인 회차를 제외한 뒤 `AttendanceRateCalculator.components(participant, rateMeetings, attendanceByMeetingId, asOf)`와 `rate`를 쓴다. 이 필터는 출석률 계산용 회차에만 적용한다 | 출석부 · 내 스터디룸과 같은 계산을 쓴다. 15일 시작 기수는 1~14일에 출석 기록이 남아 있어도 집계에서 뺀다 |
| 참여 끝 시각 | `participant.participationPeriod(study.getStatus(), study.getEndAt()).endedAt()`을 쓰고 `ACTIVE`면 null로 둔다. 끝 시각이 없으면 `endedBy`도 null이다. 끝 시각이 있으면 `WITHDRAWN`에서 `LEFT_AT`과 같을 때 `LEFT`, 그 밖에는 `STUDY_END`로 둔다 | 휴면 판정과 같은 메서드 — 「중단일과 종료일 중 이른 날」을 한 곳에서 |
| 클럽 기수 날짜 | 담당 · 참여의 `CLUB` 행은 `study.clubCohortMonth()`가 반환한 `YearMonth`의 `atDay(1)` · `atEndOfMonth()`를 날짜 문자열로 준다. `COHORT_MONTH`가 없으면 메서드가 `START_AT`의 한국 기준 월을 사용한다. 둘 다 없으면 두 날짜 모두 null | 참여 중이거나 월 중간에 시작하거나 종료 시각이 없어도 기수 월 전체를 표시한다. 출석 계산 시작일은 실제 시작일이다 |
| 상태와 정렬 | `/studies`는 조회 시각 `asOf`를 한 번 정한다. 담당 스터디의 응답 상태와 정렬 그룹은 모두 `study.statusAsOf(asOf)`로 정한다. 두 목록의 나머지 정렬은 스펙 표를 따른다. `/events` · `/feedbacks`는 쿼리에서 `ORDER BY CREATED_AT DESC, ID DESC` + offset/limit | 스터디 목록과 같은 시각에는 같은 상태가 보여야 한다. 시작일이 지난 뒤에도 저장값은 `OPEN`일 수 있다 |
| 행사 조회 | JPQL 한 쿼리 — `SELECT r.id, e.id, e.title, e.startsAt, r.channel, r.status, r.cancelReason, r.createdAt FROM ClubEventRegistration r JOIN ClubEvent e ON e.id = r.clubEventId WHERE r.accountId = :id ORDER BY r.createdAt DESC, r.id DESC` (생성자 표현식 · `setFirstResult/MaxResults`) + `countByAccountId` | 행마다 행사를 읽으면 N+1. ID 참조(FK 없음)라 `ON` 조인. 애그리거트를 넘는 읽기 전용 조회라 api 모듈 DAO(`AdminUserEventJpqlDao`)에 둔다 — `AdminAccountJpqlDao` 와 같은 자리 |
| 문의 조회 | `FeedbackRepository` 에 `findByAccountIdOrderByCreatedAtDescIdDesc(accountId, Pageable)` 대신 offset/limit 를 그대로 받는 JPQL(`setFirstResult`)로 — 기존 `FeedbackService` 운영 목록이 offset 을 다루는 방식을 따른다 | `PageRequest` 는 offset 이 limit 의 배수여야 해서 공통 offset/limit 계약과 안 맞는다 |
| 입력 검증 | `offset ≥ 0`, `1 ≤ limit ≤ 100` 을 서비스에서 확인해 400 `INVALID_INPUT` (목록 · 문의 운영 목록과 같은 상수 `DEFAULT_LIMIT 20` · `MAX_LIMIT 100`). 경로 `accountId` 형식 오류는 기존 `GlobalExceptionHandler` 가 400 | 기존 규칙 그대로 |
| 실명과 프로필 | `onboardingCompletedAt == null`이면 `name` · `realName` · `jobTitle` · `countryCode` · `city` · `timeZone` · `marketingConsent`를 null로 준다. 완료자는 `account.getRealName()` 등 저장된 각 필드를 그대로 읽는다. 기존 회원이 보충하기 전에도 입력한 값은 보여 준다 | `Account.isProfileCompleted()`는 보충 필요 여부를 판정한다. 온보딩 미완료 배지는 온보딩 완료 시각으로만 정한다. 캡틴 전용 콘솔에서 실명은 기본 노출하며 별도 열람 기록을 남기지 않는다(POL-0007) |
| `discordNickname` | 온보딩 · 보충 여부와 독립적으로 `account.visibleDiscordNickname()`을 읽고 null · 공백이면 null로 준다. 미연동이면 저장값이 있어도 null이다 | 연동한 회원은 보충 전 기존 별명, 보충 후 서버가 계산한 별명이 보인다. 별명으로 프로필을 추정하거나 UI에서 별명을 다시 만들지 않는다 |
| 마케팅 동의 | 온보딩 완료자만 `accountConsentRepository.findByAccountIdAndConsentTypeAndConsentVersion(id, ConsentType.MARKETING, ConsentType.MARKETING.currentVersion())`으로 조회한다. 행이 있으면 동의 여부와 변경일을 그대로, 없으면 `{agreed: false, agreedAt: null}`을 준다 | 마이페이지와 같은 버전을 본다. 과거 버전이나 보충 입력 시 다른 항목에 동의한 날짜를 쓰지 않는다 |
| 로그인 수단 | `accountIdentityRepository.findByAccountId(id)` 의 `issuer` 를 enum 선언 순서(`GOOGLE`, `APPLE`, `EMAIL`)로 정렬 · 중복 제거 | |
| FE 라우트 | `bo/app/users/[id]/page.tsx` — 클라이언트 컴포넌트 `features/users/components/UserDetail.tsx` 를 `<Suspense>` 안에 둔다(`useSearchParams`). id 가 `^[1-9][0-9]{0,18}$` 가 아니면 쿼리를 켜지 않고 「유저를 찾을 수 없습니다.」 | PRD 완료 기준 8. 잘못된 주소에 서버 400 을 받아 다시 고르는 것보다 단순하다 |
| FE 목록 복귀 | `features/users/list-return.ts`에서 같은 탭으로 이름 링크를 따라갈 때만 운영자 세션 · 대상 회원 · 목록 조건(`role` · `q` · `page`)을 메모리에 연결한다. 도착한 상세 화면의 방문 기록에 복귀 식별자만 붙여 탭 전환과 뒤로 · 앞으로 가기에도 유지한다. 로그아웃 · 계정 변경 시 비운다 | 식별자 · 세션 · 회원이 모두 일치할 때만 복원한다. 직접 진입 · 새 탭 · 새로고침 · 복원 실패 시 `/users`로 간다. 이메일을 포함할 수 있는 검색어를 상세 URL · history state · 브라우저 저장소에 옮기지 않는다 |
| FE 탭 상태 | `useSearchParams`로 `?tab=events` · `?tab=feedbacks`를 읽고 기본 탭은 쿼리를 생략한다. 탭을 바꿀 때 `history.replaceState`로 목록 복귀 식별자를 유지한 채 현재 URL을 교체한다 | 탭별로 방문 기록을 쌓지 않고 다른 상세에서 뒤로 오면 선택한 탭과 목록 복귀 정보를 복원한다 |
| FE 권한 변경과 재조회 | `userKeys.detail(id)` · `studies(id)` · `events(id, offset)` · `feedbacks(id, offset)`를 `userKeys.all` 아래에 둔다. 변경 성공 시 기존 무효화로 목록과 상세를 갱신하고 목록 · 상세의 `DISCORD_NOTICE`를 「변경 성공. 디스코드 권한은 별도로 변경해야 합니다.」로 통일한다. 상세에서 변경 거절 · 일반 오류 시에도 상세와 스터디 탭을 무효화해 권한 · 잠금 사유 · 요약 · 담당 목록을 갱신한다 | 화면을 연 뒤 담당자가 바뀌면 기존 배지가 더 이상 유효하지 않을 수 있다. 조회만 다시 하고 변경을 자동 재시도하지 않는다 |
| FE 권한 변경 오류 | 권한 변경 차단 사유가 있는 403 · 409는 서버 `errorMessage`, 그 밖의 일반 실패는 「권한을 바꾸지 못했습니다. 다시 시도하세요.」를 한 번 표시한다. 404는 아래 처리로 보낸다 | 변경 권한 부족과 운영자의 회원 조회 권한 상실을 구분한다 |
| FE 열람 상태 | 이메일과 디스코드 아이디를 현재 상세 화면의 독립된 상태로 관리한다. 열람 요청은 중복을 막고 결과를 받으면 즉시 `reset()`한다. 같은 운영자가 같은 회원을 보는 동안 권한 변경 성공 · 일반 실패, 상세 재조회, 탭 · 페이지 전환은 열람 상태를 유지한다 | 원문을 자동으로 다시 요청하지 않는다. 열어 둔 항목만 그대로 보이고 열람 기록이 늘지 않는다 |
| FE 원문 삭제 | 직접 가린 항목만 비우고 미연동이 확인되면 디스코드 아이디만 비운다. 상세 이탈 · 대상 회원 변경 · 새로고침 · 로그아웃 · 운영자 변경 · 조회 권한 상실 · 회원 없음 확인 시 두 원문을 지운다. 무효가 된 요청의 늦은 응답은 무시한다 | 열람 원문을 쿼리 캐시 · URL · 브라우저 저장소에 보관하지 않는다. 목록의 가림 규칙은 유지한다 |
| FE 404 안내 | 상세에서 `useRevealEmail` · `useRevealDiscord` · `useChangeAccountRole`의 기본 404 알림을 끈다. 상세 · 탭 · 이메일 보기 · 권한 변경의 404는 알림 없이 회원 없음 화면으로 전환한다 | 중복 안내를 막고 목록의 오류 처리는 유지한다 |
| FE 디스코드 보기 404 | 아이디를 가리고 회원 상세를 서버에서 한 번 다시 조회한다. 회원이 있으면 「연동된 디스코드 아이디를 확인할 수 없습니다.」를 한 번 표시하고, 미연동이면 별명과 보기 버튼도 숨긴다. 상세도 404면 회원 없음 화면만 보여 준다. 통신 오류로 확인에 실패하면 한 번만 재시도를 안내한다 | 아이디만 없을 수도 있다. 회원이 남아 있거나 일시적으로 확인할 수 없으면 기존 화면과 이메일 열람 상태를 유지한다 |
| FE 라벨 | `features/users/labels.ts`에 참여 상태 · 행사 상태 · 취소 사유 · 채널 · 로그인 수단 라벨을 추가한다. 스터디는 `lib/l10n.ts`의 `STATUS_LABEL`(`OPEN`은 「시작 전」), 문의는 `features/feedbacks/labels.ts`를 쓴다 | 기존 목록과 문구를 맞춘다 |
| FE 부품 | `@studyclub/ui` 의 `Tabs`(배지) · `Badge` · `Pagination` · `IconButton size='xs'` · `ButtonLink` · `EmptyState` · `Avatar` · `FilterChip`/`Segmented`(참여 필터) · `toast`. 권한 배지는 기존 `features/users/components/RoleBadgeSelect.tsx` 재사용. 새 ui 부품이 필요하면 `pnpm --filter @studyclub/ui new-component` (CLAUDE.md) | 프로토가 같은 키트를 쓴다. 날 `<button>` 금지(drift 검사) |
| FE 직군 · 지역 · 시간대 | `@studyclub/utils`의 `jobDisplayLabel(jobTitle, 'ko')`, `formatRegionDisplay(countryCode, city, 'ko')`, `zoneLabel(timeZone, 'ko')`를 쓴다. 시간대가 없으면 `—`를 표시한다 | 거주지 `US` · `Seattle`은 「미국/시애틀」, 회원 시간대 `America/Los_Angeles`는 「미국 · 로스앤젤레스」다. 운영자의 표시 시간대를 바꿔도 두 값은 유지한다 |

## 애그리거트 매핑

[ddd-guide.md](../../docs/backend-development-guide/ddd-guide.md) 기준. 모두 읽기 전용 조회라 애그리거트 상태를 바꾸지 않는다.

- **Account** (루트) — 기본 정보 · `roleChangeBlockedReason` · `isDormant` · `isDiscordLinked`. 판정은 기존 엔티티 메서드
- **AccountIdentity · AccountConsent** — 로그인 수단은 계정별 조회, 마케팅은 계정 · 동의 유형 · 현재 버전으로 단건 조회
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
4. `GET …/studies` — `ClubCohortDates` · `endedAt/endedBy` 단위 테스트, 공개 전 기수 포함과 상태 경계 확인, 출석부 및 내 스터디룸과 출석률 대조
5. `GET …/events` · `GET …/feedbacks` — 통합 테스트(정렬 · 페이지 · 400 · 404)
6. 쿼리 수 상한 테스트, `./gradlew check`

**FE** (MSW 로 BE 와 병렬)
1. 목 — `mock/msw/handlers/accounts.ts` 에 4개 핸들러 + 시나리오 프리셋, 가상 데이터(`example.com`)
2. `types.ts` · `response-schema.ts`(Zod) · `repository.ts` · `queries.ts`
3. 라우트 · 이름 링크를 거친 목록 복귀 · 직접 주소 진입 · 404/잘못된 ID 화면
4. 헤더 · 기본 정보 · 요약 4칸 (라벨 · 지역 · 시간대 · 날짜 포맷)
5. 이메일 · 디스코드 각각 열람 · 가리기, 권한 변경 후 재조회와 열람 유지, 404 별도 처리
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
- **프로필 개편 #657** 머지 후 개발한다. `ACCOUNT.REAL_NAME`과 프로필 판정 · 표시 함수를 재사용한다. 배포 전 대상 환경의 마이그레이션 적용을 확인한다. 기존 회원의 빈 값은 본인이 보충할 때 채워진다
- **출석 반 이동 합산** — 첫 배포는 출석부 · 내 스터디룸과 동일하게 현재 반 회차를 쓴다. [출석 스펙](../attendance/spec.md)의 반 이동 합산이 구현되면 세 화면을 함께 전환한다. 반별 참여 구간의 출석 점수와 유효 회차 수를 각각 합산하고 표시하는 소속은 최종 반으로 유지한다
- **클럽 기수 월** — [클럽 기수](../club-cohort/spec.md)의 기존 `STUDY.COHORT_MONTH`와 `Study.clubCohortMonth()`를 사용한다

## 리스크

- **출석률 재료가 갈릴 위험** — 공용 조회로 빼지 않고 복사하면 내 스터디 · 명부 · 유저 상세가 따로 고쳐진다 → 기술 결정대로 한 곳에서. 통합 테스트가 명부 값과 대조한다
- **목록과 상세의 잠금 사유 · 휴면 불일치** — 재료 쿼리가 달라지면 생긴다 → 같은 저장소 메서드를 부르고, 통합 테스트가 같은 회원의 목록 행과 상세를 대조한다
- **클럽 날짜 경계** — 월 중간 시작 · 종료일 누락 · 윤년 2월을 검증한다. 화면은 서버의 날짜 문자열을 운영자 시간대로 다시 변환하지 않는다
- **탭 배지와 탭 `total` 의 순간 차이** — 스펙이 허용한 차이다. 페이지 수는 탭 `total` 로
- **개인정보 노출** — 이메일 원본 · `DISCORD_HANDLE` · `DISCORD_ID`를 새 응답에 싣지 않는지 통합 테스트로 확인한다. `discordNickname`은 연동된 회원의 비어 있지 않은 별명만 반환한다
- **성능** — 한 사람 기준이라 행 수가 작다. 쿼리 수 상한 테스트로 N+1 만 막는다
