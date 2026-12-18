# 백오피스 회원 API Spec — 회원 목록 · 유저 상세 · 개인정보 보기 · 계정 권한 변경

> 갱신: 2026-12-13 — **유저 상세(ST-057)** 를 더한다. 단건 상세 `GET /api/admin/users/{accountId}` 와 탭별 조회 3개(`…/studies` · `…/events` · `…/feedbacks`). 이메일 · 디스코드 보기와 권한 변경은 기존 API 를 그대로 쓴다 ([유저 상세](#유저-상세)). 상태: 이 부분은 스펙작성중
> 갱신: 2026-11-16 — 진행 중인 스터디의 담당 캡틴은 캡틴 권한을 내릴 수 없다(`OWNS_STUDY`). 끝난 스터디만 맡았으면 내릴 때 담당 캡틴 칸을 비운다. 담당 캡틴 판정은 `STUDY.OWNER_CAPTAIN_ID` ([share 11-16](../../docs/share/2026-11-16-owner-captain-assignable.md))
> 갱신: 2026-10-31 — 디스코드 아이디도 이메일과 같은 개별 열람·감사 기록 방식으로 제공한다. 목록에는 연동 여부만 보낸다.
> 갱신: 2026-10-31 — 이메일·디스코드 모두 플레이그라운드의 눈 아이콘 보기·가리기를 반영한다. 가리면 원본을 지우고, 다시 열 때 새 요청과 감사 기록을 남긴다.
> 갱신: 2026-11-01 — [180일간 명부 참여·로그인이 모두 없는 회원만 휴면으로 표시](../../docs/share/2026-10-31-user-dormancy-180-days.md)하는 기준을 실제 회원 목록 API와 백오피스에도 적용한다.

> ERD: [ACCOUNT](../../docs/erd/ACCOUNT.md), [STUDY_PARTICIPANT](../../docs/erd/STUDY_PARTICIPANT.md), [STUDY](../../docs/erd/STUDY.md), [ADMIN_AUDIT_LOG](../../docs/erd/ADMIN_AUDIT_LOG.md) (신규) · 유저 상세: [ACCOUNT_IDENTITY](../../docs/erd/ACCOUNT_IDENTITY.md), [ACCOUNT_CONSENT](../../docs/erd/ACCOUNT_CONSENT.md), [STUDY_PROGRAM](../../docs/erd/STUDY_PROGRAM.md), [STUDY_GROUP](../../docs/erd/STUDY_GROUP.md), [STUDY_MEETING](../../docs/erd/STUDY_MEETING.md), [STUDY_ATTENDANCE](../../docs/erd/STUDY_ATTENDANCE.md), [CLUB_EVENT](../../docs/erd/CLUB_EVENT.md), [CLUB_EVENT_REGISTRATION](../../docs/erd/CLUB_EVENT_REGISTRATION.md), [FEEDBACK](../../docs/erd/FEEDBACK.md)
> 생성일: 2026-10-01
> 갱신: 2026-10-04 — PR #163 리뷰 반영. 인가는 `@RequireAdmin`, 이메일은 마스킹 + 「보기」 + 감사 로그, 권한 변경 화면은 응답 뒤 반영, 미확정 정리 ([결정 기록](#결정-기록))
> 갱신: 2026-10-05 — 권한 변경 성공 시 디스코드 설정 안내 추가. 디스코드 역할은 자동으로 바꾸지 않는다
> 갱신: 2026-10-07 — POL-0001 변경(#199 등) 반영. 권한표 스터디 단위에 「회차 관리」 행, 담당 캡틴 명부 행도 「참여 중」으로 센다
> 갱신: 2026-10-08 — `beta` 반영: 기획 폴더 `01-planning/` 이동, POL-0001 담당 캡틴 = `STUDY.CREATED_BY`·반 편성 때 명부 편입(#208)
> 갱신: 2026-10-08 — **기획 문서(PRD)에 적힌 이름을 따른다** — 경로 `/api/admin/users`·`…/system-role`, 역할 필터 `role`, 에러 코드 `CANNOT_CHANGE_OWN_ROLE`·`LAST_ADMIN_REQUIRED`, 스펙 위치 `specs/admin-users/` (옛 `specs/admin-accounts/` 에서 옮김). 동작은 PR #163 합의 그대로 ([PRD 와 다른 곳](#기획-문서와-다른-곳))
> 갱신: 2026-10-14 — POL-0001 반 편성 때 명부 편입 원복. 담당 캡틴은 신청했을 때만 명부에 있다
> 상태: 구현완료 (2026-10-10, PR #219 · #221) — 유저 상세 4개 엔드포인트만 스펙작성중 (2026-12-13)
>
> Story PRD:
> - [캡틴으로서, 전체 회원 리스트를 조회할 수 있다](../../01-planning/stories/captain-list-users/PRD.md)
> - [캡틴으로서, 유저에게 서로 다른 역할과 권한을 줄 수 있다](../../01-planning/stories/captain-grant-roles/PRD.md)
> - [캡틴은 개별 회원의 상세 정보와 활동 이력을 조회할 수 있다 (ST-057)](../../01-planning/stories/captain-view-user-detail/PRD.md) — 유저 상세
>
> 정책: [POL-0001 역할과 권한](../../01-planning/_registry/policies/POL-0001-roles.md) — 계정 권한(캡틴·크루)과 스터디 역할(네비게이터)은 다른 층이다
> 관련: [authz-guards/spec.md](../authz-guards/spec.md) — 인가는 이 스펙을 따른다. [back-office-login/spec.md](../back-office-login/spec.md) — 「2단계 — 역할 부여」를 이 스펙이 받는다. [user-leave/spec.md](../user-leave/spec.md) — 탈퇴 계정은 물리 삭제라 목록에 나오지 않는다
> 기준 프로토타입: playground 운영 콘솔 › 유저 (`frontend/apps/playground/src/proto/console/components/UsersTable.tsx`, `components/DiscordCell.tsx`, `lib/roles.ts`). 이메일·디스코드 열람은 눈 아이콘으로 열고 다시 가리는 모양을 따른다.
> 기준 프로토타입(유저 상세): playground 운영 콘솔 › 유저 › 이름 클릭 (`app/(proto)/proto/console/users/[id]/spec.ts`, `proto/console/components/UserDetail.tsx`, `lib/user-detail.ts`, `lib/users-list-return.ts`, `components/RoleBadgeSelect.tsx`)

## 엔드포인트 목록

| Method | Path | 설명 | 인증 | 상태 |
|--------|------|------|------|------|
| GET | /api/admin/users | 회원 목록 — 필터·검색·페이지, 걸러진 뒤 총 인원. 이메일은 가려서 준다 | O (`@RequireAdmin`) | 구현완료 |
| POST | /api/admin/users/{accountId}/email-reveals | 한 명의 이메일 원본 보기 — 감사 로그를 남긴다 | O (`@RequireAdmin`) | 구현완료 |
| POST | /api/admin/users/{accountId}/discord-reveals | 한 명의 디스코드 아이디 보기 — 감사 로그를 남긴다 | O (`@RequireAdmin`) | 구현완료 |
| PATCH | /api/admin/users/{accountId}/system-role | 계정 권한 변경 (ADMIN ↔ MEMBER) — 감사 로그를 남긴다 | O (`@RequireAdmin`) | 구현완료 |
| GET | /api/admin/role-permissions | 역할별 기본 권한표 | O (`@RequireAdmin`) | 구현완료 |
| GET | /api/admin/users/{accountId} | 유저 상세 — 기본 정보 · 요약 카운트 · 탭 배지 건수 · 권한 변경 차단 사유 · 휴면 (ST-057) | O (`@RequireAdmin`) | 스펙작성중 |
| GET | /api/admin/users/{accountId}/studies | 유저 상세 「스터디 · 클럽」 탭 — 담당 캡틴 스터디 · 참여 이력 · 출석률 | O (`@RequireAdmin`) | 스펙작성중 |
| GET | /api/admin/users/{accountId}/events | 유저 상세 「행사」 탭 — 행사 신청 이력(재신청 · 취소 사유 포함), 페이지 | O (`@RequireAdmin`) | 스펙작성중 |
| GET | /api/admin/users/{accountId}/feedbacks | 유저 상세 「문의 · 오류 신고」 탭 — 접수 이력, 페이지 | O (`@RequireAdmin`) | 스펙작성중 |
| ~~GET~~ | ~~/accounts~~ | 옛 유저 목록 — **삭제됨** (#221, [아래](#옛-get-accounts-를-없앤다)) | O (`@RequireAdmin`, #178) | 삭제 |

상태: `스펙작성중` → `스펙확정` → `구현중` → `구현완료`

---

## 먼저 읽을 것 — 용어와 저장 값

화면은 POL-0001 의 이름(캡틴·네비게이터·크루)을 쓰고, API 는 **DB enum 값 그대로** 주고받는다. 화면 이름으로 바꾸는 일은 프론트의 라벨 맵 한 곳에서 한다.

| 화면 | 층 | API·DB 값 | 누가 바꾸나 |
|---|---|---|---|
| 캡틴 | 계정 권한 | `ACCOUNT.SYSTEM_ROLE = ADMIN` | 캡틴이 이 화면에서 (`PATCH …/system-role`) |
| 크루 | 계정 권한 | `ACCOUNT.SYSTEM_ROLE = MEMBER` | 〃 |
| 네비게이터 | 스터디 역할 | `STUDY_PARTICIPANT.PARTICIPANT_ROLE = LEADER` | 그 스터디의 크루 명단에서 — **이 스펙 범위 밖** |

- **네비게이터는 계정 값이 아니다.** 한 사람이 여러 스터디를 맡을 수 있고 맡은 스터디마다 명부 행이 따로 선다. 그래서 `PATCH …/system-role` 은 `ADMIN`·`MEMBER` 둘만 받는다.
- 「담당 스터디가 있다」 = 명부 행 중 `PARTICIPANT_ROLE = LEADER` 이고 `STATUS = ACTIVE` 인 것이 하나라도 있다. 부반장(`CO_LEADER`)은 2026-10-09 에 없앴다 ([POL-0001](../../01-planning/_registry/policies/POL-0001-roles.md)) — 역할은 [`StudyCaptainGuard`](../../backend/api/src/main/java/com/studyclub/api/study/StudyCaptainGuard.java) 와 같은 기준. 상태는 다르다: 가드는 끝난 스터디의 완료(`COMPLETED`) 네비게이터에게도 일정 · 출석 고치기를 남기지만(`NAVIGATOR_STATUSES`, 2026-12-05), 여기서는 지난 일이라 세지 않는다.
- 「참여 중인 스터디」 = 명부 행 중 `STATUS = ACTIVE` 인 것의 `STUDY_ID` 개수(중복 제거). 하차(`WITHDRAWN`)·완료(`COMPLETED`)는 지난 일이라 세지 않는다.
  - `PARTICIPANT_ROLE` 은 가리지 않는다. 담당 캡틴(`STUDY.OWNER_CAPTAIN_ID`)은 **신청했을 때만** `MEMBER` 로 명부에 있고 그 행도 센다 (POL-0001, 2026-10-14). 담당 캡틴 행은 `LEADER` 가 아니므로 「담당 스터디(네비게이터)」에는 잡히지 않는다.
  - 신청하지 않은 담당 캡틴은 명부 행이 없어 세지 않는다 — 운영만 하는 스터디는 참여가 아니다.

### 인가 — authz-guards 를 따른다

[authz-guards](../authz-guards/spec.md) 대로 **권한은 어노테이션으로만 건다.** 새 컨트롤러 `AdminUserController` 클래스에 `@RequireAdmin` 을 붙이고, 서비스 안에서 `assertCaptain` 같은 권한 검사를 다시 하지 않는다. 판정은 `AdminGuardInterceptor` 가 요청마다 DB 로 `SYSTEM_ROLE = ADMIN` 을 본다.

- `PATCH …/system-role` 은 authz-guards 표 A 의 「역할 변경」 행(구현 시 `@RequireAdmin`)이 가리키는 엔드포인트다.
- `PATCH` 안에서 `ADMIN` 행을 잠그는 것은 권한 검사가 아니라 **캡틴 수 판정의 동시성 장치**다 ([처리 규칙](#처리-규칙)).

### 최고 관리자 (2026-11-20, 청사진 super-admin)

캡틴 위에 **최고 관리자** 층이 하나 있다. 정본은 env `SUPER_ADMIN_EMAILS`(콤마 목록) 하나다 (`SuperAdmins`, 설정 키 `super-admin.emails`).

- 읽기: 콤마로 나누고 trim · 소문자 · 빈 칸 · 중복 제거. 비면 최고 관리자 없음(부팅 경고 한 줄). **코드에 기본 이메일을 두지 않는다**
- 판정은 DB 가 아니라 **계정 이메일이 목록에 있는가**다. DB 는 부팅마다 채우는 사본이다
- 부팅 동기화: 목록의 계정이 크루면 캡틴으로 올린다(멱등). 가입 전인 사람은 건너뛰고 가입 뒤 다음 부팅에 올라간다. 첫 캡틴 · 잠금 복구가 DB 직접 수정 대신 env 수정 + 재배포가 된다
- 최고 관리자인 캡틴은 화면 · API 로 못 내린다 → `403 SUPER_ADMIN_LOCKED`
- 캡틴을 크루로 내리는 것은 **최고 관리자만** 한다 → 아니면 `403 NOT_SUPER_ADMIN`. 크루를 캡틴으로 올리는 것은 지금처럼 캡틴 누구나
- 이건 `@RequireAdmin` 을 서비스에서 다시 보는 것이 아니라 내림의 도메인 규칙이라 `roleChangeBlockedReason` 한 곳에서 판정한다
- 목록 행마다 `superAdmin`(Boolean) 을 준다. 이메일 원문은 내보내지 않는다

### 기획 문서와 다른 곳

**이름은 PRD 를 따른다.** [회원 목록](../../01-planning/stories/captain-list-users/PRD.md) · [역할 부여](../../01-planning/stories/captain-grant-roles/PRD.md) PRD 의 API 절이 적은 경로 · 파라미터 · 에러 코드를 그대로 쓴다. PRD 이후 리뷰(PR #163)에서 운영진·리드 회의 결정으로 더해진 동작은 이 스펙이 정한다 — 기획 반영은 기획 쪽에서 한다.

| 기획 (PRD · Notion) | 이 스펙 | 이유 |
|---|---|---|
| PRD — 검색은 닉네임과 이메일의 **부분 일치** | 닉네임 부분 일치, 이메일은 **전체 일치만** | 이메일을 가리기로 한 결정(PR #163)과 함께 정했다. 부분 일치를 두면 검색만으로 가린 이메일을 알아낼 수 있다. **기획 반영 대기** ([미확정](#미확정)) |
| PRD — 이메일이 담긴 목록은 운영 콘솔 API 로만 | 목록은 마스킹, 「보기」(`POST …/email-reveals`)로 한 명씩 원본, 볼 때마다 감사 로그 | PR #163 리뷰 — 운영진 결정. 기획 문서에는 아직 없다 |
| PRD 미확정 — 권한 변경 이력을 남길지 | 감사 로그 `ADMIN_AUDIT_LOG` 에 `ROLE_CHANGE` 로 남긴다 | PR #163 리뷰 결정 |
| — | 권한 변경 성공 뒤 디스코드 설정 안내, 역할별 권한표 `GET /api/admin/role-permissions` | PR #163 리뷰 · 리드 회의 결정, Notion 「역할별 기본 권한」 표 |
| Notion — `role: captain \| crew` | 응답 `systemRole: ADMIN \| MEMBER` | DB enum 그대로 (`GET /api/me` 의 `role` 과 같은 값). 필터 `role` 의 값과는 다르다 — 아래 [Query Parameters](#query-parameters) |
| Notion — `navigatorOf: string[]` (스터디 id) | `navigatorOf: [{ studyId, title }]` | 화면이 **이름**을 적는다. id 만 주면 프론트가 스터디를 또 조회해야 한다 |
| Notion — `enrollment.navigator` 신규 필드 | 기존 `STUDY_PARTICIPANT.PARTICIPANT_ROLE = LEADER` | 이미 있는 컬럼이다 |
| Notion — `name` (null 이면 이메일 로컬파트) | `name` = `ACCOUNT.NICKNAME`, 온보딩 전이면 null. 화면은 **마스킹된** 로컬파트를 적는다 | 온보딩 전 닉네임은 `account_<랜덤>` 임시값이라 사람 이름이 아니다. 원본 로컬파트를 쓰면 마스킹이 무너진다 |
| Notion — `studyCount` | 응답에 없음. `dormant` 만 준다 | 정렬이 서버라 프론트가 개수를 쓸 곳이 없다. 휴면 판정도 서버 한 곳에서 |

---

## 회원 목록 조회

### 기본 정보

- **Method**: GET
- **Path**: `/api/admin/users`
- **인증**: 필요 — `@RequireAdmin`
- **설명**: 가입한 회원을 필터·검색·페이지로 조회한다. 이메일은 가려서 준다. 응답의 `total` 은 **걸러진 뒤 전체 수**다 (지금 페이지의 행 수가 아니다)

### Path Parameters

없음

### Query Parameters

| 이름 | 타입 | 필수 | 기본 | 설명 |
|------|------|------|------|------|
| role | String | N | `ALL` | `ALL` \| `CAPTAIN` \| `NAVIGATOR` \| `CREW` — 화면의 역할 탭. 아래 표 |
| q | String | N | — | **이름 부분 일치 또는 이메일 전체 일치**, 둘 다 대소문자 무시. 앞뒤 공백을 자르고 빈 문자열이면 조건 없음. 최대 100자 |
| offset | Integer | N | 0 | 0 이상 |
| limit | Integer | N | 20 | 1 ~ 100. 화면은 20 고정 |

- 모든 조건은 **AND** 로 걸린다. `q` 안의 이름·이메일 두 조건은 OR 다.
- 이름은 응답의 `name` 과 같은 값(온보딩 완료자의 닉네임)에 건다. 온보딩 전 임시 닉네임(`account_…`)으로는 찾히지 않는다.
- **이메일은 전체가 같을 때만 찾힌다.** 부분 일치를 두면 「보기」를 누르지 않고 검색만 반복해서 가려진 이메일을 알아낼 수 있다 — 감사 로그를 비켜 가는 길이 된다. 이미 아는 이메일로만 찾으므로 검색으로 새로 새는 정보가 없다.
- `q` 의 `%`·`_` 는 와일드카드가 아니라 글자로 취급한다 (LIKE 이스케이프).

**`role` — 화면 탭과 같다**

| 값 | 탭 | 조건 | 결과에 포함되는 사람 |
|---|---|---|---|
| `ALL` | 전체 | 없음 | 모두 |
| `CAPTAIN` | 캡틴 | `SYSTEM_ROLE = ADMIN` | 캡틴 계정 |
| `NAVIGATOR` | 네비게이터 | 담당 스터디가 있다 ([용어](#먼저-읽을-것--용어와-저장-값)) | 담당 스터디가 있는 사람 — 캡틴이 맡았으면 캡틴도 |
| `CREW` | 크루 | `SYSTEM_ROLE = MEMBER` | 크루 계정 — 네비게이터도 계정은 크루라 함께 나온다 |

- 네 값이 서로 배타적이지 않다. 기획 프로토타입(`UsersTable`)과 같은 동작이다.
- 값 이름은 화면 탭 이름이다. 응답의 `systemRole`(`ADMIN`·`MEMBER`)과 헷갈리지 않게 필터 값만 탭 이름을 쓴다 — 탭에는 계정 권한이 아닌 「네비게이터」가 있기 때문이다.

### 정렬

서버가 정렬한다. 페이지가 서버에 있으므로 화면에서 정렬하면 한 페이지 안에서만 섞인다.

1. 가입일 최신순 (`ACCOUNT.CREATED_AT DESC`)
2. `ACCOUNT.ID DESC` — 같은 값끼리 페이지를 넘길 때 순서가 흔들리지 않게

권한·담당·참여 수처럼 **운영자가 바꾸는 값은 정렬 키로 쓰지 않는다.** 예전에는 캡틴 → 담당 → 참여 수 → 가입일 순이었는데, 목록에서 권한을 바꾸면 목록을 다시 받으면서 그 회원이 다른 자리(다른 페이지)로 옮겨 가 방금 바꾼 사람을 다시 찾아야 했다. 캡틴·네비게이터만 보려면 역할 탭(`role`)을 쓴다. 다른 정렬은 요청이 생기면 그때 `sort` 를 더한다.

### Request Body

없음

### Response — 200

```json
{
  "items": [
    {
      "id": 3,
      "name": "가온",
      "maskedEmail": "g***@example.com",
      "systemRole": "ADMIN",
      "navigatorOf": [],
      "dormant": true,
      "joinedAt": "2026-08-12T03:41:09Z",
      "roleChangeBlockedReason": "CANNOT_CHANGE_OWN_ROLE",
      "discordLinked": true
    },
    {
      "id": 18,
      "name": "하늘",
      "maskedEmail": "h***@example.com",
      "systemRole": "MEMBER",
      "navigatorOf": [
        { "studyId": 21, "title": "AI 논문 리딩" },
        { "studyId": 9, "title": "알고리즘 스터디" }
      ],
      "dormant": false,
      "joinedAt": "2026-09-01T11:00:00Z",
      "roleChangeBlockedReason": null,
      "discordLinked": false
    },
    {
      "id": 27,
      "name": null,
      "maskedEmail": "n***@example.com",
      "systemRole": "MEMBER",
      "navigatorOf": [],
      "dormant": true,
      "joinedAt": "2026-09-30T08:15:42Z",
      "roleChangeBlockedReason": null,
      "discordLinked": true
    }
  ],
  "total": 134,
  "offset": 0,
  "limit": 20
}
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| items | Array | N | 이 페이지의 회원. 결과가 없거나 `offset` 이 범위 밖이면 `[]` | |
| items[].id | Long | N | 계정 ID. `…/{accountId}/email-reveals`·`…/{accountId}/system-role` 의 경로 값 | ACCOUNT.ID |
| items[].name | String | Y | 표시 이름. **온보딩 전이면 null** — 화면은 `maskedEmail` 의 로컬파트(`n***`)를 적는다 | ACCOUNT.NICKNAME (계산: `ONBOARDING_COMPLETED_AT IS NULL` 이면 null) |
| items[].maskedEmail | String | N | 가린 이메일. 앞 1자 + `***` + `@` 이후 (`h***@gmail.com`). 원본은 [이메일 보기](#이메일-보기)로만 | 계산: ACCOUNT.EMAIL 마스킹 ([security-guide](../../docs/backend-development-guide/security-guide.md#마스킹-기준)) |
| items[].systemRole | String | N | `ADMIN` \| `MEMBER` | ACCOUNT.SYSTEM_ROLE |
| items[].navigatorOf | Array | N | 담당 스터디. 없으면 `[]`. 편입 최신순 — 화면은 첫 개만 적고 나머지는 개수로 접는다 | 계산: STUDY_PARTICIPANT (`PARTICIPANT_ROLE = LEADER`, `STATUS = ACTIVE`), `JOINED_AT DESC` |
| items[].navigatorOf[].studyId | Long | N | | STUDY.ID |
| items[].navigatorOf[].title | String | N | | STUDY.TITLE |
| items[].dormant | Boolean | N | 「휴면」 표기. 최근 180일간 명부 참여와 로그인이 모두 없을 때만 true | 계산: `Account.isDormant` — 아래 휴면 판정 기준 |
| items[].joinedAt | String | N | 가입일. UTC ISO 8601 | ACCOUNT.CREATED_AT |
| items[].roleChangeBlockedReason | String | Y | 이 행의 권한을 지금 바꿀 수 없는 이유. 바꿀 수 있으면 null. 아래 표 | 계산: `Account.roleChangeBlockedReason(요청자 ID, ADMIN 수, 진행 중 담당 스터디 유무, 이 행이 최고 관리자, 요청자가 최고 관리자)` — 권한 변경 API 의 거절도 같은 메서드 |
| items[].discordLinked | Boolean | N | 디스코드 계정 연동 여부 — 목록 「디스코드」 칸 (2026-10-27) | 계산: `ACCOUNT.DISCORD_ID` 있음 |
| items[].superAdmin | Boolean | N | 최고 관리자인가 — 화면이 「최고 관리자」 배지를 붙인다 (2026-11-20) | 계산: ACCOUNT.EMAIL ∈ env `SUPER_ADMIN_EMAILS` |
| total | Long | N | 걸러진 뒤 전체 수 — 화면의 「총 N명」 | 계산: COUNT |
| offset | Integer | N | 요청 값 그대로 | |
| limit | Integer | N | 요청 값 그대로 | |

### 휴면 판정

- 요청당 한 번 정한 현재 시각에서 180 × 24시간을 뺀 시각을 경계로 삼는다. 경계 시각의 기록도 최근 기록이다.
- `ACCOUNT.CREATED_AT`과 모든 로그인 수단의 `MAX(ACCOUNT_IDENTITY.LAST_LOGIN_AT)`이 모두 경계보다 과거여야 한다. 사이트·백오피스 로그인은 같은 기록을 갱신한다. 화면 열람과 토큰 갱신은 새 로그인으로 세지 않는다.
- 명부는 역할·반·상태와 무관하게 모두 확인한다. `JOINED_AT`부터 참여 종료까지를 참여 기간으로 보고, 모든 참여 기간이 경계 전에 끝났을 때만 휴면이다.
  - ACTIVE: 스터디 `END_AT`까지 참여한다. 종료일이 없으면 현재 참여 중이거나 종료 시각 미확인이므로 휴면으로 단정하지 않는다.
  - COMPLETED: 스터디 `END_AT`까지 참여했다.
  - WITHDRAWN·DELETED: `LEFT_AT`까지 참여했다. 스터디 `END_AT`이 있으면 둘 중 이른 시각을 쓴다.
- 가입일·최근 로그인일이 없거나, 명부가 참조하는 스터디가 없거나, 참여 시작·종료일이 누락/역전되어 있으면 `false`다. 명부 행이 전혀 없는 것은 참여 이력이 없다는 뜻이다.
- 캡틴도 같은 기준이다. 가입 후 180일 이내면 휴면이 아니다. 로그인 수단을 합친 최신 로그인일이 존재하면 일부 수단의 날짜가 비어 있어도 그 최신값을 쓴다.
- 휴면 기준은 정렬·권한·접근 가능 여부를 바꾸지 않는다.
- 화면은 서버의 `dormant`를 그대로 표시한다. 목록 위 안내와 휴면 툴팁은 「최근 180일간 스터디 참여 및 로그인 기록이 없는 회원」이다.

디스코드 아이디 원본(`discordHandle`)과 숫자 ID 는 목록 응답에 포함하지 않는다. 원본은 [디스코드 보기](#디스코드-보기)로만 제공한다.

- 필드 이름을 `email` 이 아니라 `maskedEmail` 로 둔다 — 원본으로 착각해 다른 곳에 쓰지 않게 이름이 말하게 한다.
- 마스킹은 서버가 한다. 원본을 내려보내고 화면에서 가리면 응답·브라우저 개발자 도구에 원본이 남는다.

**`roleChangeBlockedReason`** — 판정은 서버 한 곳에서 하고, 화면은 이 값으로 배지를 잠그고 사유 문구를 띄운다. 위에서부터 먼저 맞는 것 하나만 준다.

| 값 | 조건 | 화면 문구 |
|---|---|---|
| `CANNOT_CHANGE_OWN_ROLE` | 이 행이 요청자 본인 | 자기 역할은 스스로 바꿀 수 없습니다. 다른 캡틴에게 요청하세요. |
| `LAST_ADMIN_REQUIRED` | 이 행이 `ADMIN` 이고 `ADMIN` 이 1명뿐 | 마지막 캡틴입니다. 먼저 다른 캡틴을 세우세요. |
| `SUPER_ADMIN_LOCKED` | 이 행이 `ADMIN` 이고 최고 관리자 (2026-11-20) | 최고 관리자입니다. 서버 설정(SUPER_ADMIN_EMAILS)을 고쳐야 바뀝니다. |
| `NOT_SUPER_ADMIN` | 이 행이 `ADMIN` 이고 요청자가 최고 관리자가 아님 (2026-11-20) | 캡틴을 크루로 내리는 것은 최고 관리자만 할 수 있습니다. |
| `OWNS_STUDY` | 이 행이 `ADMIN` 이고 진행 중인 스터디(`STATUS` 가 `ENDED` · `CLOSED` 가 아님 — `DRAFT` 포함)의 담당 캡틴(`STUDY.OWNER_CAPTAIN_ID`) (2026-11-16). 종료일이 지난 스터디는 1분 안에 `ENDED` 로 저장돼 빠진다 (2026-12-05) | 담당 중인 스터디가 있습니다. 스터디 신청자 탭에서 담당 캡틴을 먼저 바꿔 주세요. |
| `null` | 위 모두 아님 | — |

> 2026-10-27 `DISCORD_LINK_REQUIRED`(디스코드 미연동 크루는 캡틴으로 못 올림, STD-05)를 뺐다. 캡틴에게 디스코드 연동은 필수가 아니다 — [share 10-27](../../docs/share/2026-10-27-captain-discord-optional.md)

> 요청자는 언제나 `ADMIN` 이므로, `ADMIN` 이 1명이면 그 1명은 요청자 본인이라 `CANNOT_CHANGE_OWN_ROLE` 가 먼저 걸린다. 목록에서 `LAST_ADMIN_REQUIRED` 이 보이는 일은 사실상 없다. **마지막 캡틴을 실제로 지키는 것은 `PATCH` 의 잠금 판정**이다 — 캡틴 둘이 동시에 서로를 내리는 경우 ([아래](#처리-규칙)).

**빈 결과·범위 밖**

- 조건에 맞는 사람이 없으면 `{ "items": [], "total": 0, … }`. 화면은 「조건에 맞는 유저가 없습니다.」 와 「총 0명」, 페이지 이동 없음.
- `offset ≥ total` 이면 `items: []` 와 실제 `total` 을 준다 (에러 아님). 화면은 `total` 로 마지막 페이지를 계산해 다시 부른다 — 권한을 바꾼 뒤 필터 결과가 줄어드는 경우.

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 400 | INVALID_INPUT | `offset < 0`, `limit` 이 1~100 밖, `role` 이 `ALL`·`CAPTAIN`·`NAVIGATOR`·`CREW` 가 아님, `q` 가 100자 초과 |
| 401 | UNAUTHORIZED | 토큰 없음·무효, 또는 토큰의 계정이 없음(탈퇴) |
| 403 | FORBIDDEN | 요청자가 `ADMIN` 이 아님 (`@RequireAdmin`) |

### 프론트엔드 사용처

- `frontend/apps/back-office-front/src/app/users/page.tsx` — 지금은 `GET /accounts` 전체를 받아 그린다. 탭·검색·페이지·네비게이터 칸·휴면·권한 배지·이메일 「보기」로 바꾼다 (프로토 `UsersTable` 기준)
- `frontend/apps/back-office-front/src/features/users/queries.ts` → `useUsers()` — `/api/admin/users` 로 교체, 쿼리 키에 필터·`offset` 포함
- `frontend/apps/back-office-front/src/features/users/types.ts` → `ApiUser` 를 이 응답 모양으로 교체
- `frontend/packages/mock/src/msw/handlers/accounts.ts` — 핸들러 그룹을 `/api/admin/users` 로 옮기고 `ApiAccount` 를 이 모양으로. 프리셋: 정상 · 빈 결과 · 403

---

## 유저 상세

> ST-057 · [PRD](../../01-planning/stories/captain-view-user-detail/PRD.md) · 프로토 `UserDetail.tsx`. 상태: 스펙작성중 (2026-12-13)

캡틴이 유저 목록에서 회원 이름을 눌러 한 사람의 **계정 정보 · 요약 지표 · 스터디/클럽 · 행사 · 문의** 를 한 화면에서 보고, 그 자리에서 계정 권한을 바꾸는 화면(`/users/{accountId}`)의 API 다.

### 한눈에 — 화면 영역과 API

| 화면 영역 (PRD 번호) | API | 언제 부르나 |
|---|---|---|
| 1 목록 복귀 | 없음 (FE 만) | — |
| 2 상단 헤더 · 권한 배지 | `GET /api/admin/users/{accountId}` · 바꿀 때 `PATCH …/system-role` (기존) | 화면 진입 · 권한 변경 성공 직후 |
| 3 기본 정보 카드 | `GET /api/admin/users/{accountId}` · 눈 아이콘 `POST …/email-reveals` · `POST …/discord-reveals` (기존) | 화면 진입 · 눈 아이콘을 누를 때 |
| 4 요약 지표 4칸 · 탭 배지 3개 | `GET /api/admin/users/{accountId}` 의 `summary` | 화면 진입 |
| 5 스터디 · 클럽 탭 | `GET /api/admin/users/{accountId}/studies` | 탭을 처음 열 때 (기본 탭이라 진입 직후) |
| 6 행사 탭 | `GET /api/admin/users/{accountId}/events?offset&limit` | 탭을 처음 열 때 · 페이지를 넘길 때 |
| 7 문의 · 오류 신고 탭 | `GET /api/admin/users/{accountId}/feedbacks?offset&limit` | 탭을 처음 열 때 · 페이지를 넘길 때 |

### 공통 규칙 (네 엔드포인트 모두)

- **인가** — `AdminUserController` 클래스의 `@RequireAdmin` 을 그대로 탄다. 서비스에서 권한을 다시 보지 않는다 ([인가](#인가--authz-guards-를-따른다)). 캡틴만 본다 ([POL-0001](../../01-planning/_registry/policies/POL-0001-roles.md))
- **대상 계정이 없으면 404** — `404 NOT_FOUND`, `errorMessage` 「회원을 찾을 수 없습니다.」 (기존 이메일 · 디스코드 보기와 같은 코드 · 문구). 탈퇴는 `ACCOUNT` 행을 물리 삭제하므로([user-leave](../user-leave/spec.md)) 탈퇴 회원도 404 다. **탭 API 도 매번 계정부터 확인**한다 — 상세를 연 뒤 탈퇴하면 다음 탭 요청이 404 가 되고 화면은 「유저를 찾을 수 없습니다.」로 바뀐다
- **`accountId` 형식** — 경로 변수는 `Long`. 숫자가 아니면(`/users/abc`) Spring 이 `MethodArgumentTypeMismatchException` 을 내고 `GlobalExceptionHandler` 가 `400 INVALID_INPUT` 으로 바꾼다 (지금 코드 그대로). 화면은 API 를 부르기 전에 걸러 「유저를 찾을 수 없습니다.」를 보인다 ([프론트엔드 사용처](#유저-상세--프론트엔드-사용처)). 0 · 음수는 계정이 없으니 404
- **캐시** — 응답 헤더 `Cache-Control: no-store`. 한 사람의 직군 · 지역 · 활동 이력이 모인 응답이라 브라우저 · 프록시 캐시에 남기지 않는다
- **원본 개인정보를 싣지 않는다** — 이메일 원본 · 디스코드 아이디(username) · 디스코드 숫자 ID 는 어느 응답에도 없다. 이메일은 `maskedEmail`, 디스코드는 연동 여부만. 원본은 기존 [이메일 보기](#이메일-보기) · [디스코드 보기](#디스코드-보기)로만 받는다 ([POL-0007](../../01-planning/_registry/policies/POL-0007-account-data.md))
- **시각은 UTC ISO 8601** (`2026-12-05T01:20:00Z`). 표시 시간대로 바꾸는 일은 화면이 한다 ([POL-0006](../../01-planning/_registry/policies/POL-0006-timezone.md)). 예외는 클럽 기수 기간 — 서버가 **KST 달력 날짜**(`YYYY-MM-DD`)로 준다 ([아래](#클럽-기수-기간--kst-달력-날로-서버가-준다))
- **enum 은 DB 값 그대로** — 화면 이름으로 바꾸는 일은 FE 라벨 맵 한 곳에서 한다 ([먼저 읽을 것](#먼저-읽을-것--용어와-저장-값))
- **감사 기록 없음** — 조회는 `ADMIN_AUDIT_LOG` 에 쓰지 않는다. 원본을 여는 보기 · 권한 변경만 기존대로 쓴다
- **탭을 단건 상세와 나눈 이유** — [결정 기록](#결정-기록) 2026-12-13. 탭 배지 건수는 단건 상세가 미리 준다

---

### 유저 상세 조회

#### 기본 정보

- **Method**: GET
- **Path**: `/api/admin/users/{accountId}`
- **인증**: 필요 — `@RequireAdmin`
- **설명**: 한 회원의 헤더 · 기본 정보 카드 · 요약 지표 · 탭 배지 건수 · 권한 배지 잠금 사유를 한 번에 준다. 탭 목록은 주지 않는다

#### Path Parameters

| 이름 | 타입 | 설명 |
|------|------|------|
| accountId | Long | 대상 계정 ID — 목록의 `items[].id` |

#### Query Parameters / Request Body

없음

#### Response — 200

```json
{
  "id": 18,
  "name": "하늘",
  "realName": null,
  "maskedEmail": "h***@example.com",
  "profileImgUrl": "https://cdn.example.com/profile/18.webp",
  "systemRole": "ADMIN",
  "superAdmin": false,
  "roleChangeBlockedReason": "OWNS_STUDY",
  "dormant": false,
  "onboardingCompletedAt": "2026-09-01T11:05:00Z",
  "joinedAt": "2026-09-01T11:00:00Z",
  "lastLoginAt": "2026-12-12T23:40:10Z",
  "jobTitle": "백엔드 개발자",
  "countryCode": "KR",
  "city": "서울",
  "timeZone": "Asia/Seoul",
  "legacyDiscordNickname": null,
  "discordLinked": true,
  "loginProviders": ["GOOGLE"],
  "marketingConsent": { "agreed": true, "agreedAt": "2026-09-01T11:05:00Z" },
  "summary": {
    "activeCount": 2,
    "navigatorCount": 1,
    "ownedOngoingCount": 1,
    "completedCount": 3,
    "withdrawnCount": 1,
    "totalParticipations": 6,
    "uniqueStudyCount": 6,
    "confirmedEventsCount": 2,
    "totalEventsCount": 4,
    "feedbackCount": 2,
    "unreviewedFeedbackCount": 1
  }
}
```

온보딩 전 회원 예시 (나머지 필드는 위와 같은 규칙):

```json
{
  "id": 27,
  "name": null,
  "realName": null,
  "maskedEmail": "n***@example.com",
  "profileImgUrl": null,
  "systemRole": "MEMBER",
  "superAdmin": false,
  "roleChangeBlockedReason": null,
  "dormant": false,
  "onboardingCompletedAt": null,
  "joinedAt": "2026-12-10T08:15:42Z",
  "lastLoginAt": "2026-12-10T08:15:42Z",
  "jobTitle": null,
  "countryCode": null,
  "city": null,
  "timeZone": null,
  "legacyDiscordNickname": null,
  "discordLinked": false,
  "loginProviders": ["APPLE"],
  "marketingConsent": null,
  "summary": {
    "activeCount": 0, "navigatorCount": 0, "ownedOngoingCount": 0,
    "completedCount": 0, "withdrawnCount": 0, "totalParticipations": 0,
    "uniqueStudyCount": 0, "confirmedEventsCount": 0, "totalEventsCount": 0,
    "feedbackCount": 0, "unreviewedFeedbackCount": 0
  }
}
```

**기본 정보 · 헤더**

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| id | Long | N | 계정 ID | ACCOUNT.ID |
| name | String | Y | 표시 이름(닉네임). **온보딩 전이면 null** — 화면은 `maskedEmail` 로컬파트(`n***`)와 「온보딩 미완료」 배지를 적는다. 목록 `items[].name` 과 같은 규칙 | ACCOUNT.NICKNAME (계산: `ONBOARDING_COMPLETED_AT IS NULL` 이면 null) |
| realName | String | Y | 이름(실명). **지금은 언제나 null** — `ACCOUNT` 에 실명 컬럼이 없고 POL-0007 이 「실명을 갖고 있지 않는다」고 정한다. 온보딩 개편이 컬럼과 정책을 더하면 그 스펙이 소스를 채운다. 화면은 null 이면 괄호째 생략한다 ([미확정](#미확정)) | 없음 (온보딩 개편 후 정해진다) |
| maskedEmail | String | N | 가린 이메일. 목록과 같은 마스킹 | 계산: `EmailMasking.mask(ACCOUNT.EMAIL)` |
| profileImgUrl | String | Y | 프로필 사진 주소. null 이거나 로드에 실패하면 화면은 이니셜 아바타 | ACCOUNT.PROFILE_IMG_URL |
| systemRole | String | N | `ADMIN` \| `MEMBER` — 권한 배지 | ACCOUNT.SYSTEM_ROLE |
| superAdmin | Boolean | N | 최고 관리자인가 — 「최고 관리자」 배지 | 계산: `SuperAdmins.includes(account)` (목록과 같다) |
| roleChangeBlockedReason | String | Y | 권한 배지 잠금 사유 5종 중 먼저 맞는 하나. 바꿀 수 있으면 null. 값 · 우선순위 · 화면 문구는 [목록의 표](#휴면-판정) 아래 `roleChangeBlockedReason` 표와 **같다** | 계산: `Account.roleChangeBlockedReason(요청자 ID, ADMIN 수, 진행 중 담당 스터디 유무, 대상이 최고 관리자, 요청자가 최고 관리자)` — 목록 · 권한 변경과 같은 메서드 · 같은 재료 쿼리 |
| dormant | Boolean | N | 「휴면」 배지. 목록과 같은 [휴면 판정](#휴면-판정) | 계산: `Account.isDormant(lastLoginAt, 참여 기간 목록, now)` |
| onboardingCompletedAt | String | Y | 온보딩 완료 시각. null = 온보딩 미완료 | ACCOUNT.ONBOARDING_COMPLETED_AT |
| joinedAt | String | N | 가입 시각 | ACCOUNT.CREATED_AT |
| lastLoginAt | String | Y | 최근 로그인 시각 — 모든 로그인 수단 중 가장 늦은 값. 기록이 없으면 null(화면 `—`) | 계산: `MAX(ACCOUNT_IDENTITY.LAST_LOGIN_AT)` (목록 DAO 와 같은 서브쿼리) |
| jobTitle | String | Y | 직군. 온보딩 전이거나 입력이 없으면 null(화면 `—`) | ACCOUNT.JOB_TITLE (계산: 온보딩 전이면 null) |
| countryCode | String | Y | 국가 ISO 3166-1 alpha-2 (`KR`, `US`, `CA`). 한국어 국가명은 화면이 바꾼다 ([지역 표기](#지역-표기--서버는-코드-화면은-한국어)) | ACCOUNT.COUNTRY_CODE (계산: 온보딩 전이면 null) |
| city | String | Y | 도시 — 입력값 그대로 | ACCOUNT.CITY (계산: 온보딩 전이면 null) |
| timeZone | String | Y | 회원 설정 시간대 IANA ID. 화면은 지역명으로 적는다 ([시간대 칸](#기본-정보-시간대-칸--서버는-iana-화면은-지역명)) | ACCOUNT.TIME_ZONE (계산: 온보딩 전이면 null) |
| legacyDiscordNickname | String | Y | 개편 전 가입자의 디스코드 별명 — 헤더 보조 줄 「디스코드 별명 …」. **직군과 국가가 모두 비었을 때만** 값을 준다. 그 밖에는 null | 계산: `JOB_TITLE IS NULL AND COUNTRY_CODE IS NULL` 이면 ACCOUNT.DISCORD_NICKNAME, 아니면 null |
| discordLinked | Boolean | N | 디스코드 연동 여부 — 「연동」(눈 아이콘) / 「미연동」 | 계산: `Account.isDiscordLinked()` (DISCORD_ID 있음, 목록과 같다) |
| loginProviders | Array\<String\> | N | 로그인 수단. `GOOGLE` \| `APPLE` \| `EMAIL`(스테이지 테스트 로그인). 지금은 한 사람에 하나지만 `UNIQUE(ACCOUNT_ID, ISSUER)` 라 여럿일 수 있어 배열로 둔다. 순서 `GOOGLE` → `APPLE` → `EMAIL`. 없으면 `[]`(화면 `—`) | ACCOUNT_IDENTITY.ISSUER |
| marketingConsent | Object | Y | 마케팅 수신 동의. **온보딩 전이면 null**(화면 `—`) | 아래 |
| marketingConsent.agreed | Boolean | N | 지금 동의 상태. `MARKETING` 행이 없으면 false | ACCOUNT_CONSENT.AGREED (`CONSENT_TYPE = MARKETING` 중 `AGREED_AT DESC, ID DESC` 첫 행) |
| marketingConsent.agreedAt | String | Y | 마지막 변경 시각. `MARKETING` 행이 없으면 null — 화면은 날짜 없이 「미동의」 | ACCOUNT_CONSENT.AGREED_AT (같은 행) |

- **휴면 · 차단 사유 · 최고 관리자는 목록과 한 글자도 다르지 않아야 한다.** 목록에서 잠긴 배지가 상세에서 풀려 보이면 안 된다 — 같은 엔티티 메서드에 같은 쿼리로 센 재료를 넘긴다 ([판정은 서버가 내려준다](../../docs/backend-development-guide/api/endpoint-convention.md#판정은-서버가-내려준다))
  - ADMIN 수 = `accountRepository.countBySystemRole(ADMIN)`
  - 진행 중 담당 스터디 유무 = `studyRepository.findOwnerCaptainIdsWithStatusNotIn([accountId], StudyStatus.ENDED_STATUSES)` 가 비어 있지 않음 (`DRAFT` 포함)
  - 요청자 최고 관리자 = `superAdmins.includes(요청자 계정)`
  - 참여 기간 = 이 계정의 모든 명부 행 × `StudyParticipant.participationPeriod(STUDY.STATUS, STUDY.END_AT)` (목록 DAO 와 같은 LEFT JOIN)
- **온보딩 전이면 개인 입력값을 null 로 준다** (`name` · `jobTitle` · `countryCode` · `city` · `timeZone` · `marketingConsent`). PRD 상태표의 「온보딩 미완료 → `—`」를 서버가 정한다. 화면은 null 이면 `—` 만 그린다
- `legacyDiscordNickname` 은 디스코드 서버 별명(이름/직무/지역 등)이라 개인정보일 수 있다. 개편 뒤 가입자는 직군 · 지역이 있어 별명이 필요 없으므로 **필요한 경우에만** 싣는다

**요약 지표 · 탭 배지 — `summary`**

| 필드 | 타입 | NULL | 화면 | 설명 | 소스 |
|------|------|------|------|------|------|
| summary.activeCount | Integer | N | 「참여 중」 · 「참여 N」 | 참여 중인 스터디 · 클럽 기수 수 | 계산: STUDY_PARTICIPANT `STATUS = ACTIVE` 의 `STUDY_ID` 중복 제거 수 (목록 「참여 중인 스터디」와 같은 정의, `PARTICIPANT_ROLE` 무관) |
| summary.navigatorCount | Integer | N | 첫 칸 보조 줄 「네비게이터 N」 · 아바타 테두리 | 그중 네비게이터인 것 | 계산: 위 중 `PARTICIPANT_ROLE = LEADER` 의 `STUDY_ID` 수 |
| summary.ownedOngoingCount | Integer | N | 「운영 M」 — 0 보다 크면 첫 칸 제목이 「참여 · 운영」 | 진행 중인 담당 캡틴 스터디 수. **비공개(`DRAFT`) 포함** | 계산: STUDY `OWNER_CAPTAIN_ID = accountId AND STATUS NOT IN (ENDED, CLOSED)` 수 — `OWNS_STUDY` 판정과 같은 조건 |
| summary.completedCount | Integer | N | 「완주 N」 | | 계산: STUDY_PARTICIPANT `STATUS = COMPLETED` 행 수 |
| summary.withdrawnCount | Integer | N | 「중단 N」 | | 계산: STUDY_PARTICIPANT `STATUS = WITHDRAWN` 행 수 |
| summary.totalParticipations | Integer | N | 「전체 참여 N」 | 참여 이력 표의 전체 행 수와 같다 | 계산: STUDY_PARTICIPANT `STATUS IN (ACTIVE, COMPLETED, WITHDRAWN)` 행 수 |
| summary.uniqueStudyCount | Integer | N | 「스터디 · 클럽」 탭 배지 | 담당과 참여가 겹치는 스터디를 한 번만 센 고유 스터디 수 | 계산: `{담당 캡틴 스터디 STUDY.ID (상태 무관)} ∪ {명부 행 STUDY_ID (DELETED 제외)}` 의 크기 |
| summary.confirmedEventsCount | Integer | N | 「확정 N」 | | 계산: CLUB_EVENT_REGISTRATION `ACCOUNT_ID = accountId AND STATUS = CONFIRMED` 행 수 |
| summary.totalEventsCount | Integer | N | 「전체 신청 N」 · 「행사」 탭 배지 | 재신청한 행 · 취소 행을 모두 센다 | 계산: CLUB_EVENT_REGISTRATION `ACCOUNT_ID = accountId` 행 수 |
| summary.feedbackCount | Integer | N | 「문의 · 오류 신고」 칸 숫자 · 탭 배지 | 지금 남아 있는 접수 수 (보유 기간 1년이 지난 행은 이미 지워져 세지 않는다) | 계산: FEEDBACK `ACCOUNT_ID = accountId` 행 수 |
| summary.unreviewedFeedbackCount | Integer | N | 보조 줄 「미확인 N」 (0 이면 「누적 접수 기록」) | | 계산: 위 중 `STATUS = NEW` 수 |

- **같은 스터디를 운영하면서 참여도 하면 「참여」와 「운영」에 1건씩 센다.** 담당 캡틴은 신청했을 때만 명부에 있고(POL-0001, 2026-10-14) 운영(`OWNER_CAPTAIN_ID`)과 참여(명부)는 다른 사실이다. 탭 배지(`uniqueStudyCount`)만 중복을 뺀다
- 숫자에 단위(개 · 건)를 붙이지 않는 것, 전체 평균 출석률을 상단에 두지 않는 것은 화면 규칙이다 — 응답에 평균 출석률 필드가 없다
- **탭 배지와 탭 목록의 `total` 은 다른 순간의 값일 수 있다.** 상세를 받은 뒤 회원이 행사를 신청하면 행사 탭의 `total` 이 배지보다 1 크다. 페이지 수는 탭 응답의 `total` 로 계산하고, 배지는 상세를 다시 받을 때 맞춰진다 (권한 변경 성공 · 화면 재진입)
- `DELETED` 명부 행(회원 탈퇴 말소)은 계정이 남아 있는 한 생기지 않는다. 그래도 모든 집계에서 뺀다
- `ACCOUNT_DELETED` 취소 사유도 같은 이유로 살아 있는 계정에는 없다

#### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 400 | INVALID_INPUT | `accountId` 가 숫자가 아님 (`/users/abc`) |
| 401 | UNAUTHORIZED | 토큰 없음 · 무효, 또는 토큰의 계정이 없음(탈퇴) |
| 403 | FORBIDDEN | 요청자가 `ADMIN` 이 아님 (`@RequireAdmin`) |
| 404 | NOT_FOUND | `accountId` 의 계정이 없음 (탈퇴 · 없는 번호) — 「회원을 찾을 수 없습니다.」 |

새 에러 코드는 없다.

---

### 유저 상세 — 스터디 · 클럽

#### 기본 정보

- **Method**: GET
- **Path**: `/api/admin/users/{accountId}/studies`
- **인증**: 필요 — `@RequireAdmin`
- **설명**: 「스터디 · 클럽」 탭 — 담당 캡틴 스터디와 참여 이력(출석률 포함)을 **전부** 준다. 페이지 없음

#### Path Parameters

| 이름 | 타입 | 설명 |
|------|------|------|
| accountId | Long | 대상 계정 ID |

#### Query Parameters / Request Body

없음. 참여 이력 필터(전체 · 참여 중 · 완주 · 참여 중단)는 화면이 받은 목록을 `status` 로 거른다 — 한 사람의 참여 이력은 수십 건 안이라 전부 받아도 된다. 판정이 아니라 응답 값으로 고르는 것이다.

#### 정렬

| 목록 | 정렬 (1차 → 마지막) |
|---|---|
| `ownedStudies` | 진행 중(`DRAFT` · `OPEN` · `ONGOING`) 먼저 → 끝남(`ENDED` · `CLOSED`) → `STUDY.START_AT DESC` (NULL 은 그 묶음의 맨 뒤) → `STUDY.ID DESC` |
| `participations` | `ACTIVE` → `COMPLETED` → `WITHDRAWN` → `STUDY_PARTICIPANT.JOINED_AT DESC` → `STUDY_PARTICIPANT.ID DESC` |

#### Response — 200

```json
{
  "ownedStudies": [
    {
      "studyId": 131,
      "title": "얼리버드",
      "kind": "CLUB",
      "status": "OPEN",
      "startAt": "2026-11-30T15:00:00Z",
      "endAt": "2026-12-31T15:00:00Z",
      "cohortStartDate": "2026-12-01",
      "cohortEndDate": "2026-12-31"
    },
    {
      "studyId": 98,
      "title": "AI 논문 리딩",
      "kind": "STUDY",
      "status": "ENDED",
      "startAt": "2026-09-01T00:00:00Z",
      "endAt": "2026-11-01T00:00:00Z",
      "cohortStartDate": null,
      "cohortEndDate": null
    }
  ],
  "participations": [
    {
      "participantId": 902,
      "studyId": 131,
      "title": "얼리버드",
      "kind": "CLUB",
      "groupName": null,
      "participantRole": "MEMBER",
      "status": "ACTIVE",
      "attendanceRate": 0.88,
      "attendancePoints": 11.5,
      "attendanceCountedMeetings": 13,
      "joinedAt": "2026-11-25T03:00:00Z",
      "endedAt": null,
      "endedBy": null,
      "cohortStartDate": "2026-12-01",
      "cohortEndDate": "2026-12-31"
    },
    {
      "participantId": 755,
      "studyId": 21,
      "title": "알고리즘 스터디",
      "kind": "STUDY",
      "groupName": "화요일반",
      "participantRole": "LEADER",
      "status": "ACTIVE",
      "attendanceRate": 0.7916666666666666,
      "attendancePoints": 9.5,
      "attendanceCountedMeetings": 12,
      "joinedAt": "2026-10-01T09:00:00Z",
      "endedAt": null,
      "endedBy": null,
      "cohortStartDate": null,
      "cohortEndDate": null
    },
    {
      "participantId": 610,
      "studyId": 98,
      "title": "AI 논문 리딩",
      "kind": "STUDY",
      "groupName": "수요일반",
      "participantRole": "MEMBER",
      "status": "COMPLETED",
      "attendanceRate": 1.0,
      "attendancePoints": 8.0,
      "attendanceCountedMeetings": 8,
      "joinedAt": "2026-09-01T09:00:00Z",
      "endedAt": "2026-11-01T00:00:00Z",
      "endedBy": "STUDY_END",
      "cohortStartDate": null,
      "cohortEndDate": null
    },
    {
      "participantId": 433,
      "studyId": 77,
      "title": "시스템 디자인",
      "kind": "STUDY",
      "groupName": "일요일반",
      "participantRole": "MEMBER",
      "status": "WITHDRAWN",
      "attendanceRate": null,
      "attendancePoints": 0.0,
      "attendanceCountedMeetings": 0,
      "joinedAt": "2026-09-05T09:00:00Z",
      "endedAt": "2026-09-28T10:12:00Z",
      "endedBy": "LEFT",
      "cohortStartDate": null,
      "cohortEndDate": null
    }
  ]
}
```

**`ownedStudies[]` — 담당 캡틴 스터디** (없으면 `[]` — 화면은 이 영역을 그리지 않는다)

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| studyId | Long | N | 링크 `/studies/{studyId}` | STUDY.ID |
| title | String | N | 스터디명. 클럽 기수는 클럽 이름 그대로(`얼리버드`) | STUDY.TITLE |
| kind | String | N | `STUDY` \| `CLUB` — 「구분」 칸 | STUDY_PROGRAM.STUDY_KIND (`STUDY.PROGRAM_ID`) |
| status | String | N | `DRAFT` \| `OPEN` \| `ONGOING` \| `ENDED` \| `CLOSED` — 「스터디 상태」 칸 | STUDY.STATUS |
| startAt | String | Y | 진행 시작 시각 | STUDY.START_AT |
| endAt | String | Y | 진행 종료 경계(**이 순간부터 끝**, 날짜로 넣은 값은 그다음 날 0시) | STUDY.END_AT |
| cohortStartDate | String | Y | 클럽 기수 첫날 `YYYY-MM-DD` (KST). 스터디면 null | 계산: `START_AT` 의 KST 날짜 |
| cohortEndDate | String | Y | 클럽 기수 말일 `YYYY-MM-DD` (KST). 스터디이거나 `END_AT` 이 없으면 null | 계산: `END_AT − 1ns` 의 KST 날짜 |

- 조건: `STUDY.OWNER_CAPTAIN_ID = accountId`, 상태 무관(끝난 것 포함). 담당 캡틴 칸이 비워진 스터디(강등 · 탈퇴)는 나오지 않는다
- 크루(`MEMBER`)는 진행 중 담당 스터디를 가질 수 없고(`OWNS_STUDY`), 내릴 때 끝난 스터디의 담당 칸도 비운다(권한 변경 5-2). 그래서 크루는 사실상 `[]` 이지만 서버는 `SYSTEM_ROLE` 로 거르지 않고 위 조건만 본다

**`participations[]` — 참여 이력** (없으면 `[]`)

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| participantId | Long | N | 명부 행 ID — 같은 스터디에 행이 둘 이상이어도 행마다 한 줄. 목록 키 | STUDY_PARTICIPANT.ID |
| studyId | Long | N | 링크 `/studies/{studyId}` | STUDY_PARTICIPANT.STUDY_ID |
| title | String | N | | STUDY.TITLE |
| kind | String | N | `STUDY` \| `CLUB` | STUDY_PROGRAM.STUDY_KIND |
| groupName | String | Y | 「소속 반」 — 지금 반 이름(반을 옮겼으면 옮긴 뒤 반). **클럽 기수는 null**(반이 하나라 화면 `—`) | STUDY_GROUP.NAME (`STUDY_PARTICIPANT.STUDY_GROUP_ID`), 계산: `kind = CLUB` 이면 null |
| participantRole | String | N | `LEADER`(네비게이터) \| `MEMBER`(크루) — 「역할」 칸. 담당 캡틴이 신청해 들어간 행도 이 값을 그대로 적는다(`MEMBER` 면 「크루」) | STUDY_PARTICIPANT.PARTICIPANT_ROLE |
| status | String | N | `ACTIVE`(참여 중) \| `COMPLETED`(완주) \| `WITHDRAWN`(참여 중단). `PAUSED` 는 없다(2026-12-06 폐기), `DELETED` 는 싣지 않는다 | STUDY_PARTICIPANT.STATUS |
| attendanceRate | Double | Y | 개인 출석률 0 ~ 1. **분모 0 이면 null** — 화면 `—` | 계산: [출석률](#출석률--명부와-같은-계산기) |
| attendancePoints | Double | N | 출석률 분자 — `PRESENT` 1 + `LATE` 0.5. 스터디 칸 괄호 `(9.5/12)` 의 앞 수 | 계산: `AttendanceRateCalculator.components(...)[0]` |
| attendanceCountedMeetings | Integer | N | 출석률 분모 — 센 회차 수. 괄호의 뒤 수 | 계산: `AttendanceRateCalculator.components(...)[1]` |
| joinedAt | String | N | 참여 시작 시각 — 스터디 「참여 기간」의 앞 날짜 | STUDY_PARTICIPANT.JOINED_AT |
| endedAt | String | Y | 참여 끝 시각. `ACTIVE` 면 null(화면 `YYYY-MM-DD ~`) | 계산: 아래 |
| endedBy | String | Y | `endedAt` 의 뜻 — `STUDY_END`(스터디 종료 경계, 이 순간부터 끝) \| `LEFT`(참여 중단한 순간). `endedAt` 이 null 이면 null | 계산: 아래 |
| cohortStartDate | String | Y | 클럽 기수 첫날 (KST). 스터디면 null | 계산: `STUDY.START_AT` 의 KST 날짜 |
| cohortEndDate | String | Y | 클럽 기수 말일 (KST). 스터디이거나 `END_AT` 이 없으면 null | 계산: `STUDY.END_AT − 1ns` 의 KST 날짜 |

`endedAt` · `endedBy` — 휴면 판정의 `StudyParticipant.participationPeriod(STUDY.STATUS, STUDY.END_AT)` 를 그대로 쓴다. `ACTIVE` 만 null 로 덮는다.

| `status` | `endedAt` | `endedBy` |
|---|---|---|
| `ACTIVE` | null | null |
| `COMPLETED` | `STUDY.END_AT` (없으면 null) | `STUDY_END` (null 이면 null) |
| `WITHDRAWN` | `LEFT_AT` 과 `STUDY.END_AT` 중 이른 것. `LEFT_AT` 이 없는 옛 기록이면 null | 이른 쪽이 `LEFT_AT` 이면 `LEFT`, `END_AT` 이면 `STUDY_END` |

> 서버가 `endedBy` 를 주는 이유: `STUDY_END` 는 「그다음 날 0시」라 화면이 1ms 앞 날짜를 적어야 하고(`endAtToLastDay`), `LEFT` 는 그 순간의 날짜를 적는다. 이 둘을 시각만 보고 화면이 가리면 「스터디 종료와 중단 중 이른 날」 판정을 화면이 다시 하게 된다.

##### 출석률 — 명부와 같은 계산기

- **산식은 [출석 스펙 「출석률 산식」](../attendance/spec.md#출석률-산식) 그대로**: `(PRESENT × 1 + LATE × 0.5) ÷ 센 회차`. 휴가(`EXCUSED`) · 미체크 회차는 분모에서 빠지고, 분모가 0(회차 없음 · 미체크만 · 휴가만)이면 null. 하차 뒤 회차는 분모에서 빠진다
- **계산기는 `AttendanceRateCalculator` 하나** — `components(participant, 그 명부 행의 반 회차, 그 계정의 출석 행 맵, now)` 와 `rate(...)`. 사이트 [내 스터디](../my-studies/spec.md) `attendanceRate`(`MyStudyQueryService`) · 백오피스 출석부 명부와 같은 메서드 · 같은 재료다. 클럽 기수도 같은 계산기다 ([club-cohort](../club-cohort/spec.md) 「허용 값 · 출석률은 스터디와 같다」)
- **회차 범위** — 그 명부 행의 `STUDY_GROUP_ID` 에 속한 회차만. 참여자는 킥오프 반에 들어가지 않으므로 킥오프 회차는 저절로 빠진다(2026-12-11, 출석률에서 킥오프 제외와 같다)
- **반 이동** — 출석 스펙 2026-11-19 「있었던 반 모두 합산」은 아직 구현 전이고, 지금 코드(`MyStudyQueryService` · `AttendanceService`)는 지금 반 회차만 센다. 이 API 도 **같은 계산 경로를 따른다** — 합산이 구현되면 그 구현이 고치는 계산기 · 재료 조회를 이 API 도 함께 쓴다. 별도 산식을 만들지 않는다
- 화면 표기는 화면 규칙이다: 스터디 `79% (9.5/12)` — 분자는 정수면 정수, 0.5 단위면 소수 한 자리. 클럽(`kind = CLUB`)은 일 단위 기록이라 괄호 없이 `%` 만. 비율은 `Math.round(rate × 100)`

##### 클럽 기수 기간 — KST 달력 날로 서버가 준다

- 클럽 기수는 「그 달 1일 ~ 말일」(KST)이고 `END_AT` 은 **다음 달 1일 0시 KST** 다 ([club-cohort](../club-cohort/spec.md) 「기수 상태」). 화면 표시 시간대로 그대로 바꾸면 미국 시간대에서 `11-30 ~ 12-30` 처럼 밀린다. 그래서 서버가 `cohortStartDate` · `cohortEndDate` 를 KST 날짜로 준다
- 클럽 행의 「참여 기간」은 가입일(`joinedAt`)이 아니라 **기수 기간**으로 적는다 — 전달 말 이어서 참여로 만든 행은 `JOINED_AT` 이 전달이라 혼동된다 (PRD)
- `ACTIVE` 인 클럽 행도 기수 기간 전체(`2026-12-01 ~ 2026-12-31`)를 적는다 — 기수의 끝은 정해져 있다. 프로토의 `2026-12-01 ~` 표기와 다르다 ([기획 문서와 다른 곳 — 유저 상세](#기획-문서와-다른-곳--유저-상세))
- `club-cohort` 스펙의 `STUDY.COHORT_MONTH` 컬럼은 아직 코드에 없다. 그래서 `START_AT` · `END_AT` 에서 계산한다. 컬럼이 생겨도 값은 같다
- 제목은 `STUDY.TITLE` 그대로(`얼리버드`). 기수 번호는 없다 ([POL-0012](../../01-planning/_registry/policies/POL-0012-club-cohort.md))

#### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 400 | INVALID_INPUT | `accountId` 가 숫자가 아님 |
| 401 | UNAUTHORIZED | 토큰 없음 · 무효 |
| 403 | FORBIDDEN | 요청자가 `ADMIN` 이 아님 |
| 404 | NOT_FOUND | 계정 없음 (탈퇴 등) — 「회원을 찾을 수 없습니다.」 |

- 명부 행이 가리키는 `STUDY` · `STUDY_PROGRAM` · `STUDY_GROUP` 이 없으면(정합성이 깨진 옛 데이터) 그 행을 **건너뛴다** — `MyStudyQueryService` 와 같다. 500 을 내지 않는다

---

### 유저 상세 — 행사

#### 기본 정보

- **Method**: GET
- **Path**: `/api/admin/users/{accountId}/events`
- **인증**: 필요 — `@RequireAdmin`
- **설명**: 「행사」 탭 — 이 회원의 행사 신청 행을 **모두**(취소 후 재신청한 이전 행 포함) 최신 신청순으로 페이지에 담아 준다

#### Path Parameters

| 이름 | 타입 | 설명 |
|------|------|------|
| accountId | Long | 대상 계정 ID |

#### Query Parameters

| 이름 | 타입 | 필수 | 기본 | 설명 |
|------|------|------|------|------|
| offset | Integer | N | 0 | 0 이상 |
| limit | Integer | N | 20 | 1 ~ 100. 화면은 20 고정 |

백오피스 목록의 공통 페이지 방식(`offset`/`limit`, 응답 `{items, total, offset, limit}`)과 같다.

#### 정렬

`CLUB_EVENT_REGISTRATION.CREATED_AT DESC, CLUB_EVENT_REGISTRATION.ID DESC` 고정. 인덱스 `idx_club_event_registration_account_event (ACCOUNT_ID, CLUB_EVENT_ID)` 로 계정 행을 좁힌다 — 한 사람의 신청은 많아야 수십 건이다.

#### Response — 200

```json
{
  "items": [
    {
      "registrationId": 4410,
      "eventId": 57,
      "title": "2026 연말 온라인 네트워킹",
      "eventStartsAt": "2026-12-19T10:00:00Z",
      "channel": "ONLINE",
      "status": "CONFIRMED",
      "cancelReason": null,
      "appliedAt": "2026-12-05T02:11:00Z"
    },
    {
      "registrationId": 4302,
      "eventId": 57,
      "title": "2026 연말 온라인 네트워킹",
      "eventStartsAt": "2026-12-19T10:00:00Z",
      "channel": "ONLINE",
      "status": "CANCELLED",
      "cancelReason": "SELF_CANCELLED",
      "appliedAt": "2026-12-01T07:30:00Z"
    },
    {
      "registrationId": 3120,
      "eventId": 41,
      "title": "베이 지역 피크닉",
      "eventStartsAt": "2026-09-20T01:00:00Z",
      "channel": "OFFLINE",
      "status": "CANCELLED",
      "cancelReason": "EVENT_CANCELLED",
      "appliedAt": "2026-09-10T04:00:00Z"
    }
  ],
  "total": 3,
  "offset": 0,
  "limit": 20
}
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| items | Array | N | 이 페이지의 신청. 없거나 `offset` 이 범위 밖이면 `[]` | |
| items[].registrationId | Long | N | 신청 행 ID — 목록 키. 같은 행사의 재신청 행은 다른 번호 | CLUB_EVENT_REGISTRATION.ID |
| items[].eventId | Long | N | 링크 `/events/{eventId}` | CLUB_EVENT_REGISTRATION.CLUB_EVENT_ID |
| items[].title | String | N | 행사명 | CLUB_EVENT.TITLE |
| items[].eventStartsAt | String | N | 행사 일시 — 화면은 `YYYY-MM-DD HH:mm <약칭>` | CLUB_EVENT.STARTS_AT |
| items[].channel | String | N | 「참여 방식」 — 이 신청이 고른 방식 `ONLINE` \| `OFFLINE` (행사 전체의 진행 방식이 아니다) | CLUB_EVENT_REGISTRATION.CHANNEL |
| items[].status | String | N | `PENDING`(확인 대기) \| `CONFIRMED`(참가 확정) \| `DECLINED`(참가 불가) \| `CANCELLED`(신청 취소) | CLUB_EVENT_REGISTRATION.STATUS |
| items[].cancelReason | String | Y | `status = CANCELLED` 일 때만. `SELF_CANCELLED`(본인 취소) \| `ADMIN_CANCELLED`(운영진 취소) \| `EVENT_CANCELLED`(행사 취소). `ACCOUNT_DELETED` 는 enum 에 있지만 살아 있는 계정에는 생기지 않는다 — 와도 화면은 「신청 취소」만 적는다 | CLUB_EVENT_REGISTRATION.CANCEL_REASON |
| items[].appliedAt | String | N | 신청 시각 — 화면 「신청일」 `YYYY-MM-DD` | CLUB_EVENT_REGISTRATION.CREATED_AT |
| total | Long | N | 이 회원의 전체 신청 행 수 | 계산: COUNT |
| offset | Integer | N | 요청 값 그대로 | |
| limit | Integer | N | 요청 값 그대로 | |

- 행사(`CLUB_EVENT`)는 신청과 ID 참조뿐이라(FK 없음) JPQL 에서 `JOIN ClubEvent e ON e.id = r.clubEventId` 로 **한 쿼리**에 읽는다. 행사 행이 없는 신청은 내부 조인으로 빠진다 — 행사는 지우는 API 가 없어 생기지 않는다
- 「행사 참여」 요약의 `confirmedEventsCount` 는 상태별 수라 이 목록과 같은 행에서 센다
- `offset ≥ total` 이면 `items: []` 와 실제 `total` (에러 아님)

#### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 400 | INVALID_INPUT | `accountId` 가 숫자가 아님, `offset < 0`, `limit` 이 1 ~ 100 밖 |
| 401 | UNAUTHORIZED | 토큰 없음 · 무효 |
| 403 | FORBIDDEN | 요청자가 `ADMIN` 이 아님 |
| 404 | NOT_FOUND | 계정 없음 (탈퇴 등) |

---

### 유저 상세 — 문의 · 오류 신고

#### 기본 정보

- **Method**: GET
- **Path**: `/api/admin/users/{accountId}/feedbacks`
- **인증**: 필요 — `@RequireAdmin`
- **설명**: 「문의 · 오류 신고」 탭 — 이 회원이 보낸 문의 · 개선 의견 · 오류 신고를 최신 접수순으로 페이지에 담아 준다. 본문 · 회신 · 메모는 주지 않는다 (상세는 기존 `GET /api/admin/feedbacks/{feedbackId}`)

#### Path Parameters

| 이름 | 타입 | 설명 |
|------|------|------|
| accountId | Long | 대상 계정 ID |

#### Query Parameters

| 이름 | 타입 | 필수 | 기본 | 설명 |
|------|------|------|------|------|
| offset | Integer | N | 0 | 0 이상 |
| limit | Integer | N | 20 | 1 ~ 100. 화면은 20 고정 |

#### 정렬

`FEEDBACK.CREATED_AT DESC, FEEDBACK.ID DESC` 고정 — 인덱스 `idx_feedback_account_created (ACCOUNT_ID, CREATED_AT)` 를 탄다.

#### Response — 200

```json
{
  "items": [
    {
      "feedbackId": 24,
      "createdAt": "2026-12-03T05:20:00Z",
      "type": "BUG",
      "title": "출석 탭이 열리지 않아요",
      "status": "NEW"
    },
    {
      "feedbackId": 12,
      "createdAt": "2026-10-28T13:02:00Z",
      "type": "QUESTION",
      "title": "다음 기수 모집은 언제인가요",
      "status": "DONE"
    }
  ],
  "total": 2,
  "offset": 0,
  "limit": 20
}
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| items | Array | N | 이 페이지의 건. 없거나 `offset` 이 범위 밖이면 `[]` | |
| items[].feedbackId | Long | N | 링크 `/feedbacks/{feedbackId}` | FEEDBACK.ID |
| items[].createdAt | String | N | 접수 시각 — 화면 `YYYY-MM-DD HH:mm <약칭>` | FEEDBACK.CREATED_AT |
| items[].type | String | N | `QUESTION`(문의) \| `IDEA`(개선 의견) \| `BUG`(오류 신고) | FEEDBACK.TYPE |
| items[].title | String | N | 제목 | FEEDBACK.TITLE |
| items[].status | String | N | `NEW`(미확인) \| `SEEN`(확인) \| `DONE`(완료). 운영 콘솔 값 그대로 — 제출자용 `RECEIVED`/`ANSWERED` 가 아니다 | FEEDBACK.STATUS |
| total | Long | N | 지금 남아 있는 이 회원의 접수 수 | 계산: COUNT |
| offset | Integer | N | 요청 값 그대로 | |
| limit | Integer | N | 요청 값 그대로 | |

- **회신 여부 칸을 두지 않는다** — `STATUS = DONE ⇔ 회신 있음` 을 엔티티가 지킨다([FEEDBACK](../../docs/erd/FEEDBACK.md)). 상태가 곧 회신 여부다
- 보유 기간(첫 회신 또는 접수부터 1년)이 지난 건은 서버가 이미 지웠으므로 나오지 않는다 — 「누적」은 남아 있는 기록 기준이다 ([share 10-31](../../docs/share/2026-10-31-feedback-retention.md))
- `offset ≥ total` 이면 `items: []` 와 실제 `total`

#### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 400 | INVALID_INPUT | `accountId` 가 숫자가 아님, `offset < 0`, `limit` 이 1 ~ 100 밖 |
| 401 | UNAUTHORIZED | 토큰 없음 · 무효 |
| 403 | FORBIDDEN | 요청자가 `ADMIN` 이 아님 |
| 404 | NOT_FOUND | 계정 없음 (탈퇴 등) |

---

### 유저 상세에서 쓰는 기존 API — 연동 규칙

계약(경로 · 요청 · 응답 · 에러)은 바꾸지 않는다. 유저 상세 화면에서 쓸 때의 화면 규칙만 정한다. 감사 기록에 「어느 화면에서 봤나」는 따로 남기지 않는다 (`ADMIN_AUDIT_LOG` 스키마 그대로).

**이메일 보기 `POST …/email-reveals` · 디스코드 보기 `POST …/discord-reveals`**

1. 기본 정보 카드의 이메일 · 디스코드 칸은 **가린 상태로 시작**한다 (`maskedEmail` · 「연동」)
2. 눈 아이콘을 누르면 그 버튼을 비활성화하고 로딩 아이콘 + 스크린리더 「확인 중…」. 요청 중 다시 눌러도 요청을 또 보내지 않는다 — 감사 기록이 두 줄 쌓이지 않게. 기존 `useRevealEmail(accountId)` · `useRevealDiscord(accountId)` 의 `isBusy()` 를 쓴다
3. 성공하면 원본을 **그 화면 state 에만** 두고 눈 가림 아이콘으로 바꾼다. mutation 결과는 `reset()` 으로 바로 지운다(`gcTime: 0`). 쿼리 캐시 · URL · localStorage · sessionStorage 에 넣지 않는다
4. 가림 아이콘을 누르면 원본을 state 에서 지운다(API 없음). 다시 열면 새 요청 · 새 감사 기록
5. 실패하면 가린 상태를 그대로 두고 토스트. **디스코드 보기의 404** — `discordLinked = true` 인데 `DISCORD_HANDLE` 이 비어 있거나 그 사이 연동이 풀린 경우 — 는 「연동된 디스코드 아이디를 확인할 수 없습니다.」 토스트 (서버 `errorMessage` 대신 이 문구). 이메일 보기의 404 는 계정이 사라진 것이므로 「유저를 찾을 수 없습니다.」 화면으로 바꾼다
6. **다시 가리는 때** — 화면을 떠날 때(언마운트), 다른 회원 상세로 옮길 때(`accountId` 가 바뀔 때), 상세를 다시 받을 때(권한 변경 성공 등). 탭 전환 · 탭 페이지 이동은 상세를 다시 받지 않으므로 그대로 둔다

**계정 권한 변경 `PATCH …/system-role`**

1. 배지가 `roleChangeBlockedReason` 으로 잠겨 있으면 고를 수 없고, 올리거나(hover · focus) 누르면 사유 툴팁 — 문구는 목록과 같은 `features/users/labels.ts` 맵. `OWNS_STUDY` 툴팁에 스터디 이름을 나열하지 않는다
2. 고르면 응답 전까지 배지는 **기존 값 그대로** + 대기 표시, 그동안 다시 고를 수 없다 (`useChangeAccountRole(accountId).isBusy()`). 낙관적 갱신을 하지 않는다 ([화면 동작](#화면-동작--응답을-받은-뒤에-바꾼다))
3. 성공하면 — 같은 값 200 은 바뀐 것이 없으니 아래 a · b 를 하지 않는다(화면은 애초에 같은 값을 보내지 않는다)
   - a. 토스트 「변경 성공. 디스코드 권한은 별도로 변경해야 합니다.」 ([디스코드 역할은 자동으로 바꾸지 않는다](#디스코드-역할은-자동으로-바꾸지-않는다))
   - b. **상세를 다시 받는다** — `userKeys.detail(accountId)` 무효화(기존 `userKeys.all` 무효화에 딸려 간다). 내림이면 끝난 스터디의 담당 칸이 비워져 `ownedStudies` · `summary.ownedOngoingCount` · `uniqueStudyCount` 가 바뀌고, 최고 관리자가 아닌 캡틴으로 올렸으면 다음 조회의 `roleChangeBlockedReason` 이 `NOT_SUPER_ADMIN` 으로 잠긴다. 「스터디 · 클럽」 탭도 함께 무효화한다
   - c. 열려 있던 이메일 · 디스코드 원본을 즉시 지운다 (위 6)
4. 실패하면 배지를 그대로 두고 토스트 「권한을 바꾸지 못했습니다. 다시 시도하세요.」 — 사유가 있는 4xx(`409 CANNOT_CHANGE_OWN_ROLE` · `LAST_ADMIN_REQUIRED` · `OWNS_STUDY`, `403 SUPER_ADMIN_LOCKED` · `NOT_SUPER_ADMIN`)는 서버 `errorMessage` 를 그대로 띄운다. 그 뒤 상세를 다시 받아 잠금 사유를 맞춘다
5. **도중 탈퇴** — `404 NOT_FOUND` 면 토스트 없이 「유저를 찾을 수 없습니다.」 화면으로 바꾼다

---

### 유저 상세 — 표기 규칙 (FE)

#### 지역 표기 — 서버는 코드, 화면은 한국어

- 서버는 `countryCode`(ISO alpha-2) · `city`(입력값)만 준다. 화면은 `국가/도시`로 적는다 — 국가는 `new Intl.DisplayNames(['ko'], { type: 'region' }).of(countryCode)`(브라우저 내장, 라이브러리 추가 없음)로 「대한민국」 · 「미국」 · 「캐나다」. 도시가 없으면 국가만, 국가가 없으면 `—`
- 한국어 매핑 표를 서버 · 레포에 따로 두지 않는다. 온보딩 개편이 국가명 표기(「한국」 대 「대한민국」)를 다르게 정하면 그 맵을 `@studyclub/utils` 에 두고 이 화면도 그것을 쓴다 ([미확정](#미확정))

#### 기본 정보 「시간대」 칸 — 서버는 IANA, 화면은 지역명

- 서버는 `timeZone` 을 IANA ID 그대로 준다 (`America/Los_Angeles`)
- 화면은 back-office-front 의 기존 회원 시간대 표시와 같은 함수로 적는다 — 스터디 신청자 탭(`features/participants/ParticipantsTab.tsx`)의 `zoneLabel(timeZone, 'ko')`(`@studyclub/utils`, CLDR 지역명, 예: 「서울」 · 「로스앤젤레스」). null 이면 `—`. 헤더 표시 시간대(`useDisplayTimeZone`)와는 다른 값이다 — 회원 본인의 설정이다
- 그래서 IANA 원문을 화면에 적지 않는다 (프로토는 원문 — [기획 문서와 다른 곳](#기획-문서와-다른-곳--유저-상세))

#### 일시 · 날짜

| 항목 | 응답 필드 | 표시 | 시간대 |
|---|---|---|---|
| 온보딩 완료일 · 가입일 · 마케팅 동의 변경일 | `onboardingCompletedAt` · `joinedAt` · `marketingConsent.agreedAt` | `YYYY-MM-DD` | 헤더 표시 시간대 |
| 최근 로그인 · 행사 일시 · 문의 접수 시각 | `lastLoginAt` · `eventStartsAt` · `createdAt` | `YYYY-MM-DD HH:mm <약칭>` (약칭은 `tzAbbr`) | 헤더 표시 시간대 |
| 행사 신청일 | `appliedAt` | `YYYY-MM-DD` | 헤더 표시 시간대 |
| 담당 스터디 진행 기간 | `startAt` · `endAt` | `YYYY-MM-DD ~ YYYY-MM-DD` — 끝은 `endAtToLastDay(endAt, zone)`(1ms 앞 날짜). `endAt` 없으면 `YYYY-MM-DD ~` | 헤더 표시 시간대 |
| 스터디 참여 기간 | `joinedAt` · `endedAt` · `endedBy` | `ACTIVE` 는 `YYYY-MM-DD ~`. 끝은 `endedBy = STUDY_END` 면 `endAtToLastDay`, `LEFT` 면 그 시각의 날짜 | 헤더 표시 시간대 |
| 클럽 기수 기간 (담당 · 참여 모두) | `cohortStartDate` · `cohortEndDate` | `YYYY-MM-DD ~ YYYY-MM-DD` — 받은 문자열 그대로. 변환하지 않는다 | **KST 달력 날 고정** |

#### 라벨 (서버 값 → 화면)

| 대상 | 값 → 화면 |
|---|---|
| 스터디 상태 `status` | 백오피스 스터디 목록과 같은 이름 — `DRAFT` 작성 중 · `OPEN` 개설 · `ONGOING` 진행 중 · `ENDED` 종료 · `CLOSED` 운영 종료 ([POL-0002](../../01-planning/_registry/policies/POL-0002-study-status.md), `features/studies/StudiesTable.tsx`) |
| 구분 `kind` | `STUDY` 스터디 · `CLUB` 클럽 |
| 역할 `participantRole` | `LEADER` 네비게이터(배지) · `MEMBER` 크루 — `ROLE_LABEL` |
| 참여 상태 `status` | `ACTIVE` 참여 중 · `COMPLETED` 완주 · `WITHDRAWN` 참여 중단 |
| 행사 신청 상태 | `PENDING` 확인 대기 · `CONFIRMED` 참가 확정 · `DECLINED` 참가 불가 · `CANCELLED` 신청 취소 |
| 취소 사유 | `SELF_CANCELLED` 본인 취소 · `ADMIN_CANCELLED` 운영진 취소 · `EVENT_CANCELLED` 행사 취소 (그 밖은 표시 안 함) |
| 참여 방식 `channel` | `ONLINE` 온라인 · `OFFLINE` 오프라인 |
| 문의 유형 · 상태 | 백오피스 문의 목록(`features/feedbacks/labels.ts`)과 같은 맵 |
| 로그인 수단 | `GOOGLE` Google · `APPLE` Apple · `EMAIL` 이메일. 여럿이면 `, ` 로 잇는다 |
| 마케팅 동의 | null → `—` · `agreed` → `동의 (YYYY-MM-DD)` · 아니면 `미동의 (YYYY-MM-DD)`, `agreedAt` 이 null 이면 `미동의` |
| 휴면 배지 툴팁 | 「최근 180일간 스터디 참여 및 로그인 기록이 없는 회원」 (목록과 같은 상수) |

화면 문구에 줄표(em dash · en dash)를 쓰지 않는다 — 빈 값 표시 `—` 는 문구가 아니라 빈 칸 기호로 목록과 같이 쓴다 ([ui-copy](../../docs/frontend-development-guide/ui-copy.md)).

---

### 유저 상세 — 프론트엔드 사용처

**라우트 · 진입 · 복귀**

- `frontend/apps/back-office-front/src/app/users/[id]/page.tsx` (신규) — 프로토 `UserDetail.tsx` 기준. `id` 가 `^[1-9][0-9]{0,18}$` 가 아니면 API 를 부르지 않고 「유저를 찾을 수 없습니다.」 화면 (PRD 완료 기준 8)
- `frontend/apps/back-office-front/src/features/users/components/UsersTable.tsx` — 이름을 `/users/{id}` 링크로. 누를 때 지금 목록 쿼리(`?role=…&q=…&page=…`, `app/users/page.tsx` 의 `useUrlState`)를 sessionStorage 키 하나에 적는다 (프로토 `lib/users-list-return.ts` 와 같은 방식, 값은 쿼리 문자열뿐 — 개인정보 아님)
- 「← 유저 목록」 — 저장된 쿼리가 `?` 로 시작하면 `/users{쿼리}`, 없거나 저장소를 못 쓰면 `/users`. 첫 렌더는 `/users` 로 그리고 마운트 뒤 저장값을 얹는다(하이드레이션 불일치 방지)
- 탭은 URL 쿼리 `?tab=events` · `?tab=feedbacks` (기본 「스터디 · 클럽」은 쿼리 없음, 허용 밖 값은 기본 탭). `router.replace` 로 바꿔 탭마다 기록이 쌓이지 않게 하고, 스터디 · 행사 · 문의 상세로 갔다가 뒤로 오면 그 탭이 다시 열린다. 행사 · 문의 탭의 페이지는 화면 state(탭을 바꾸면 1페이지)
- 링크: 스터디명 → `/studies/{studyId}`, 행사명 → `/events/{eventId}`, 문의 제목 → `/feedbacks/{feedbackId}`

**API 레이어** (`features/users/`)

- `repository.ts` — `userDetail(accountId)`, `userStudies(accountId)`, `userEvents(accountId, {offset, limit})`, `userFeedbacks(accountId, {offset, limit})`. 각각 `response-schema.ts` 의 Zod 스키마를 `http()` 에 넘긴다
- `types.ts` — `ApiAdminUserDetail` · `ApiAdminUserStudies` · `ApiAdminUserEventPage` · `ApiAdminUserFeedbackPage` (이 스펙의 응답과 1:1)
- `queries.ts` — 키는 `userKeys.all` 아래에 둔다: `detail(id)` = `['users', 'detail', id]`, `studies(id)`, `events(id, page)`, `feedbacks(id, page)`. 그래서 기존 `useChangeAccountRole` 의 `invalidateQueries(userKeys.all)` 가 상세 · 탭까지 다시 받는다. 탭 쿼리는 `enabled: 지금 탭` 으로 탭을 처음 열 때 부른다. 페이지 이동은 `keepPreviousData`
- 404(`ApiError.status === 404`)는 어느 쿼리에서 와도 「유저를 찾을 수 없습니다.」 화면으로 바꾼다

**화면 상태** (PRD 「상태별 화면」)

| 상태 | 화면 |
|---|---|
| 상세 로딩 | 헤더 · 기본 정보 · 요약 · 탭 영역 스켈레톤 |
| 상세 404 · 잘못된 ID | 「← 유저 목록」 + 「유저를 찾을 수 없습니다.」 + 「탈퇴했거나 존재하지 않는 회원입니다.」 + 「유저 목록으로」 버튼 |
| 상세 그 밖 실패(5xx · 네트워크) | 「정보를 불러오지 못했습니다. 다시 시도하세요.」 + 「다시 시도」 — `0` 으로 그리지 않는다 |
| 탭 로딩 | 상단(헤더 · 기본 정보 · 요약)은 그대로, 탭 영역만 로딩 |
| 탭 실패 | 탭 영역만 「목록을 불러오지 못했습니다. 다시 시도하세요.」 + 「다시 시도」 |
| 탭 빈 결과 | 「참여한 스터디가 없습니다.」(필터가 전체일 때) · 「선택한 조건의 참여 이력이 없습니다.」(필터가 있을 때) · 「신청한 행사가 없습니다.」 · 「접수한 문의·오류 신고가 없습니다.」 |
| 한 페이지 이하 | 페이지 버튼 숨김 (`total ≤ 20`) |

**목 (MSW)**

- `frontend/packages/mock/src/msw/handlers/accounts.ts` — `/api/admin/users` 그룹에 `GET /:id` · `GET /:id/studies` · `GET /:id/events` · `GET /:id/feedbacks` 추가. 데이터는 `example.com` 이메일 · 가상 닉네임만
- 프리셋(DevTool 시나리오): 정상(담당 · 참여 · 클럽 · 재신청 · 취소 사유가 모두 있는 캡틴) · 온보딩 미완료 · 개편 전 가입자(`legacyDiscordNickname`) · 휴면 · 최고 관리자 · 활동 없음(모두 0 · 빈 목록) · 404 · 상세 500 · 탭 500 · 디스코드 보기 404

---

### 유저 상세 — 테스트 케이스 (구현 PR 기준)

**BE 통합** (`api-test/account/AdminUserDetailIntegrationTest.java` 등, 성공 1건 + 실패 코어)

| 대상 | 경우 | 기대 |
|---|---|---|
| GET 상세 | ADMIN 요청, 활동이 있는 회원 | 200, 응답 필드 전부, `Cache-Control: no-store`, 응답 본문 어디에도 이메일 원본 · `DISCORD_HANDLE` · `DISCORD_ID` 가 없다 |
| | 온보딩 전 회원 | `name` · `jobTitle` · `countryCode` · `city` · `timeZone` · `marketingConsent` 가 null, `maskedEmail` 은 있다 |
| | 직군 · 국가가 빈 개편 전 가입자 + 디스코드 별명 | `legacyDiscordNickname` = 별명. 직군이나 국가가 있으면 null |
| | 본인 · 진행 중(`DRAFT` 포함) 담당 캡틴 · 최고 관리자 · 요청자가 최고 관리자 아님 | `roleChangeBlockedReason` 이 각각 `CANNOT_CHANGE_OWN_ROLE` · `OWNS_STUDY` · `SUPER_ADMIN_LOCKED` · `NOT_SUPER_ADMIN` — **같은 회원의 목록 행과 같은 값** |
| | 휴면 회원 (가입 · 로그인 · 참여 모두 180일 전) | `dormant = true`, 목록 행과 같은 값 |
| | 같은 스터디의 담당 캡틴이면서 `ACTIVE` 참여 | `activeCount` 1 · `ownedOngoingCount` 1 · `uniqueStudyCount` 1 |
| | 마케팅 행 없음 / 동의 후 철회 | `{agreed:false, agreedAt:null}` / `{agreed:false, agreedAt: 철회 시각}` |
| | 행사 취소 후 재신청 | `totalEventsCount` 2, `confirmedEventsCount` 는 확정 행만 |
| | 문의 `NEW` · `DONE` 각 1 | `feedbackCount` 2 · `unreviewedFeedbackCount` 1 |
| | 없는 계정 / MEMBER 요청 / 토큰 없음 / `/users/abc` | 404 / 403 / 401 / 400 |
| GET studies | 담당(진행 · 끝남) + 참여(ACTIVE · COMPLETED · WITHDRAWN) + 클럽 기수 | 200, 두 목록의 정렬 순서, `kind`, 클럽 `groupName = null`, `cohortStartDate`/`cohortEndDate` 가 KST 날짜(`END_AT` 다음 달 1일 0시 KST → 말일) |
| | 출석 PRESENT · LATE · EXCUSED · ABSENT · 미체크 섞임 | `attendancePoints` · `attendanceCountedMeetings` · `attendanceRate` 가 같은 회원의 `GET /api/admin/studies/{id}/attendances` 명부 `attendanceRate` 와 같다 |
| | 회차 없음 · 휴가만 | `attendanceRate = null`, 분모 0 |
| | WITHDRAWN (`LEFT_AT` 이 `END_AT` 보다 이름 / 늦음 / 없음) | `endedBy` `LEFT` / `STUDY_END` / null |
| | 담당 캡틴 칸이 비워진 끝난 스터디 | `ownedStudies` 에 없다 |
| | 없는 계정 / MEMBER | 404 / 403 |
| GET events | 재신청 · 취소 사유 3종 · 25건 | 200, `CREATED_AT DESC, ID DESC`, 첫 페이지 20건 · `total` 25, `cancelReason` 은 `CANCELLED` 에만 |
| | `offset ≥ total` / `limit=0` / 없는 계정 | 200 `items=[]` / 400 / 404 |
| GET feedbacks | 21건 | 200, 정렬, 20건 · `total` 21, 본문 · 회신 · 메모 필드 없음 |
| | `limit=101` / 없는 계정 / MEMBER | 400 / 404 / 403 |
| 쿼리 수 | 참여 10건 · 행사 20건 회원 | 상세 · 각 탭의 SELECT 수가 행 수에 비례하지 않는다 (Hibernate `Statistics` 또는 쿼리 카운트로 상한 확인) |

**BE 단위**

- `endedAt`/`endedBy` 계산 — `participationPeriod` 재사용 + `ACTIVE` null · `LEFT` 대 `STUDY_END` 판정
- 클럽 기수 날짜 — `START_AT`/`END_AT` → KST `YYYY-MM-DD` (말일 · 윤년 2월 · `END_AT` null)
- 요약 집계 — 중복 제거(`uniqueStudyCount`) · `DRAFT` 포함 운영 수 · `DELETED` 제외

**FE 컴포넌트 · 동작** (`features/users/user-detail.test.tsx` · `user-detail.behavior.test.tsx`, MSW)

| 대상 | 경우 | 기대 |
|---|---|---|
| 진입 | `/users/abc` · `/users/0` | API 호출 없이 「유저를 찾을 수 없습니다.」 |
| | 상세 404 | 같은 화면 + 「유저 목록으로」 |
| | 상세 500 | 「정보를 불러오지 못했습니다. 다시 시도하세요.」, 숫자 `0` 이 보이지 않는다 |
| 헤더 | 온보딩 전 | 이름 자리에 `n***` + 「온보딩 미완료」, 직군 · 지역 · 시간대 · 마케팅 `—` |
| | 개편 전 가입자 | 실명 괄호 없음, 보조 줄 「디스코드 별명 …」 |
| | `realName` 값 있음(목) | `닉네임 (실명)` |
| 기본 정보 | `countryCode=US`, `city=시애틀` / 도시 없음 | 「미국/시애틀」 / 「미국」 |
| | `timeZone=America/Los_Angeles` | `zoneLabel` 의 한국어 지역명, IANA 원문 아님 |
| 요약 | `ownedOngoingCount > 0` | 제목 「참여 · 운영」, 「참여 N · 운영 M」, 단위 없음 |
| 이메일 · 디스코드 보기 | 열기 · 가리기 · 다시 열기 | 다시 열 때 POST 가 한 번 더 간다. 요청 중 두 번 눌러도 POST 1회 |
| | 디스코드 404 | 가린 상태 유지 + 「연동된 디스코드 아이디를 확인할 수 없습니다.」 |
| | 원본이 열린 채 권한 변경 성공 | 원본이 사라지고 가린 값 |
| 권한 변경 | 성공 | 토스트 「변경 성공. 디스코드 권한은 별도로 변경해야 합니다.」, 상세 GET 재호출 |
| | 409 · 403 | 배지 그대로, `errorMessage` 토스트 |
| | 404 | 「유저를 찾을 수 없습니다.」 화면 |
| | 잠긴 배지 | 선택 불가, 사유 툴팁 |
| 탭 | `?tab=events` 로 진입 | 행사 탭이 열리고 행사 API 만 부른다 |
| | 탭 500 | 상단은 그대로, 탭 영역만 오류 + 「다시 시도」 |
| | 참여 필터 「완주」 | `COMPLETED` 행만 |
| 표기 | 스터디 출석 9.5/12 · 클럽 0.88 · null | `79% (9.5/12)` · `88%` · `—` |
| | 클럽 기수 + 표시 시간대 `America/Los_Angeles` | 기간이 `2026-12-01 ~ 2026-12-31` 그대로 |
| | 취소 사유 | 「신청 취소」 옆 「본인 취소」 등 |
| 복귀 | 목록 `?role=CAPTAIN&page=2` 에서 진입 후 「← 유저 목록」 | `/users?role=CAPTAIN&page=2` |
| | 직접 진입 | `/users` |

---

### 기획 문서와 다른 곳 — 유저 상세

PRD 를 바꾸지 않는다. 경로 · 필드는 이 스펙이 정본이다 (AGENT.md). 기획 반영은 기획 쪽에서 한다.

| PRD · 프로토 | 이 스펙 | 이유 |
|---|---|---|
| 상단 헤더 「닉네임(실명)」 | `realName` 필드는 두되 지금은 언제나 null | `ACCOUNT` 에 실명 컬럼이 없고 POL-0007 이 실명을 갖지 않는다고 정한다. 온보딩 개편이 정책 · 컬럼을 더한다 |
| PRD 「스터디 상태 라벨 — `비공개`·`모집`·`진행중`·`종료`·`운영 종료`」 | `작성 중`·`개설`·`진행 중`·`종료`·`운영 종료` | PRD 가 「기존 백오피스 정본을 따른다」고 했고, 지금 백오피스 스터디 목록 · POL-0002 의 이름이 이것이다 |
| 프로토 기본 정보 「시간대」 = IANA 원문 | `zoneLabel(timeZone, 'ko')` 지역명 | 백오피스의 기존 회원 시간대 표시(신청자 탭)와 통일 (PRD §4 미확정 2 — 아래 결정) |
| 프로토 클럽 `ACTIVE` 행 기간 `2026-12-01 ~` | `2026-12-01 ~ 2026-12-31` | PRD 「클럽은 기수 기간으로 표시」. 기수의 끝은 정해져 있다 |
| PRD 출석률 「반 이동 이력이 있으면 기존 출석부와 동일한 기준」 | 지금 코드는 지금 반 회차만 센다 — 같은 계산기를 따른다 | 출석 스펙의 반 이동 합산은 「구현 전」. 같은 계산 경로를 쓰므로 구현되면 함께 바뀐다 |
| club-cohort 스펙의 `STUDY.COHORT_MONTH` | 쓰지 않는다 — `START_AT`/`END_AT` 으로 기수 기간 계산 | 컬럼이 아직 코드에 없다 |
| PRD 행사 취소 사유 3종 | DB enum 은 4종(`ACCOUNT_DELETED` 포함) | 탈퇴 회원은 상세에 오지 않아 화면에는 3종만 보인다 |
| PRD 잘못된 ID(`/users/abc`) → 오류 안내 | API 는 400 `INVALID_INPUT`, 화면은 부르기 전에 걸러 404 와 같은 안내 | 기존 `GlobalExceptionHandler` 동작. 새 에러 코드를 만들지 않는다 |
| 프로토 `loginProviders` 표시 「Google」 단일 | 응답은 배열 | `UNIQUE(ACCOUNT_ID, ISSUER)` 라 여러 수단이 가능하다. 지금은 하나 |
| PRD 링크 `admin-users/spec.md#L231-L240` · `#L239` | 이 스펙 갱신으로 줄 번호가 밀렸다 | 줄 번호 링크라 PRD 쪽 링크를 [휴면 판정](#휴면-판정) 아래 `roleChangeBlockedReason` 표 앵커로 바꾸는 것은 기획 쪽에서 |

---

## 디스코드 보기

### 기본 정보

- **Method**: POST
- **Path**: `/api/admin/users/{accountId}/discord-reveals`
- **인증**: 필요 — `@RequireAdmin` (캡틴만)
- **설명**: 해당 회원의 디스코드 username을 반환하고 `DISCORD_REVEAL` 감사 로그 한 행을 남긴다. 숫자 ID·표시 이름은 반환하지 않는다.

### 파라미터

| 이름 | 위치 | 타입 | 설명 |
|---|---|---|---|
| accountId | Path | Long | 열람 대상 계정 ID |

Query Parameters / Request Body 없음.

### 처리 규칙

1. 계정이 없거나 디스코드 미연동, 또는 저장된 username이 없으면 `404 NOT_FOUND`. 원본과 열람 기록을 반환·생성하지 않는다.
2. 이메일 보기와 같이 하나의 트랜잭션에서 요청자·대상 계정 ID와 `DISCORD_REVEAL`을 `ADMIN_AUDIT_LOG`에 저장하고 원본을 반환한다. 기록 실패 시 `500 INTERNAL_ERROR`로 롤백하여 원본도 보내지 않는다.
3. 본인 열람도 동일하게 기록하며, 성공한 요청마다 한 행을 남긴다. 로그에는 디스코드 아이디 원문을 담지 않는다.
4. 응답은 `Cache-Control: no-store`. 이메일 보기와 같은 이유로 POST를 사용한다.

### Response — 200

```json
{ "id": 18, "discordHandle": "sample_crew" }
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|---|---|---|---|---|
| id | Long | N | 대상 계정 ID | ACCOUNT.ID |
| discordHandle | String | N | 디스코드 username (`@` 제외) | ACCOUNT.DISCORD_HANDLE |

### Error Responses

| 상태 | errorCode | 조건 |
|---|---|---|
| 401 | UNAUTHORIZED | 인증 없음·무효 |
| 403 | FORBIDDEN | 캡틴이 아님 |
| 404 | NOT_FOUND | 계정 없음·미연동·username 없음 |
| 500 | INTERNAL_ERROR | 감사 로그 저장 실패 등 |

### 프론트엔드 사용처

- `frontend/apps/back-office-front/src/features/users/components/DiscordCell.tsx`: 미연동은 「미연동」만, 연동 상태는 「연동」과 눈 아이콘을 표시한다. 버튼의 접근성 이름·툴팁으로 보기·가리기를 구분한다.
- 클릭 중에는 해당 버튼을 비활성화하고 로딩 아이콘과 스크린리더용 「확인 중…」을 표시한다. 성공하면 그 줄에 `@username`을 보여주고 눈 가림 아이콘으로 바꾼다. 실패하면 가린 상태를 유지하고 오류를 안내한다.
- 눈 가림 아이콘을 누르면 해당 원본을 페이지 state에서 즉시 지운다. 가리기는 API를 호출하지 않으며, 다시 눈 아이콘을 누르면 새 요청으로 새 감사 기록을 남긴 뒤 원본을 보여준다.
- 원본은 페이지 state에만 보관한다. 이메일과 같이 목록 데이터 갱신·화면 이탈 시에도 비운다. 시간 제한은 추가하지 않는다.
- 이메일 보기와 독립적으로 동작한다. 원본을 목록·mutation 캐시, URL, localStorage에 남기지 않는다.

### 미확정

- 보관 기간·접속 IP·자동 삭제는 [공통 정리 스펙](../data-retention/spec.md)을 따른다.

---

## 이메일 보기

### 기본 정보

- **Method**: POST
- **Path**: `/api/admin/users/{accountId}/email-reveals`
- **인증**: 필요 — `@RequireAdmin`
- **설명**: 한 명의 이메일 원본을 돌려준다. 돌려줄 때마다 [감사 로그](#감사-로그)에 `EMAIL_REVEAL` 한 행을 남긴다

**왜 POST 인가.** 이 요청은 「보기」라는 사건을 하나 기록한다. GET 으로 두면 프리페치·재시도·링크 미리보기만으로도 감사 기록이 쌓이거나, 반대로 캐시가 응답을 대신해 기록 없이 원본이 보일 수 있다. POST 는 브라우저와 라이브러리가 알아서 부르지 않는다.

### Path Parameters

| 이름 | 타입 | 설명 |
|------|------|------|
| accountId | Long | 이메일을 볼 계정 ID (`items[].id`) |

### Query Parameters / Request Body

없음

### 처리 규칙

한 트랜잭션 안에서:

1. 대상 계정이 없으면 `404 NOT_FOUND`. 감사 기록을 남기지 않는다.
2. `ADMIN_AUDIT_LOG` 에 `(ACTOR_ACCOUNT_ID = 요청자, ACTION = EMAIL_REVEAL, TARGET_ACCOUNT_ID = 대상)` 한 행을 쓴다.
3. 이메일 원본을 돌려준다.

- **기록이 안 남으면 이메일도 안 나간다.** 2 가 실패하면 트랜잭션이 롤백되고 `500 INTERNAL_ERROR` 다.
- 본인 이메일을 보는 것도 막지 않고 똑같이 기록한다 — 예외를 두지 않는 편이 기록을 읽을 때 헷갈리지 않는다.
- 응답 헤더에 `Cache-Control: no-store` 를 둔다. 원본이 브라우저·프록시 캐시에 남지 않게 한다.
- 횟수 제한은 두지 않는다. 누가 몇 번 봤는지는 감사 로그로 남는다.

### Response — 200

```json
{ "id": 18, "email": "haneul@example.com" }
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| id | Long | N | 대상 계정 ID | ACCOUNT.ID |
| email | String | N | 이메일 원본 | ACCOUNT.EMAIL |

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 401 | UNAUTHORIZED | 토큰 없음·무효, 또는 토큰의 계정이 없음(탈퇴) |
| 403 | FORBIDDEN | 요청자가 `ADMIN` 이 아님 (`@RequireAdmin`). 감사 기록 없음 |
| 404 | NOT_FOUND | `accountId` 에 해당하는 계정 없음 (탈퇴 등). 감사 기록 없음 |

### 프론트엔드 사용처

- `frontend/apps/back-office-front/src/app/users/page.tsx` — 이메일 칸 옆 눈 아이콘. 누르면 해당 버튼을 비활성화하고 로딩 아이콘과 스크린리더용 「확인 중…」을 표시한다. 성공하면 그 줄의 이메일과 눈 가림 아이콘을 보여준다.
- 눈 가림 아이콘을 누르면 해당 이메일 원본을 페이지 state에서 즉시 지우고 마스킹 상태로 돌아간다. 가리기는 API를 호출하지 않는다. 다시 열 때는 `POST …/email-reveals`를 새로 호출하여 감사 기록을 남긴다. 디스코드 열람·가리기와 독립적으로 동작한다.
  - 받은 원본은 **그 화면의 메모리에만** 둔다. 쿼리 캐시에 오래 두거나 URL·localStorage 에 넣지 않는다
  - 목록을 다시 받거나 화면을 떠나면 다시 가려진다. 다시 보려면 다시 누른다(다시 기록된다)
  - 실패하면 가린 값을 그대로 두고 `errorMessage` 를 토스트로 띄운다
- `frontend/apps/back-office-front/src/features/users/queries.ts` — `useRevealEmail()` mutation 신설
- `frontend/packages/mock/src/msw/handlers/accounts.ts` — 프리셋: 성공 · 404 · 403

---

## 계정 권한 변경

### 기본 정보

- **Method**: PATCH
- **Path**: `/api/admin/users/{accountId}/system-role`
- **인증**: 필요 — `@RequireAdmin`
- **설명**: 대상 계정의 `SYSTEM_ROLE` 을 `ADMIN` 또는 `MEMBER` 로 바꾸고 [감사 로그](#감사-로그)에 `ROLE_CHANGE` 를 남긴다. 화면에서 고르는 즉시 호출한다 (저장 버튼 없음)

### Path Parameters

| 이름 | 타입 | 설명 |
|------|------|------|
| accountId | Long | 대상 계정 ID (`items[].id`) |

### Query Parameters

없음

### Request Body

```json
{ "systemRole": "ADMIN" }
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| systemRole | String | Y | `ADMIN` \| `MEMBER`. 그 밖의 값(`LEADER` 등)은 400 |

### 처리 규칙

요청자가 캡틴인지는 `@RequireAdmin` 이 이미 봤다. 서비스는 한 트랜잭션 안에서 아래 순서로 판정한다.

1. **`ADMIN` 행들을 잠그고 센다** — `SYSTEM_ROLE = ADMIN` 인 행을 `SELECT … FOR UPDATE` 로 읽는다.
2. 대상 계정이 없으면 `404 NOT_FOUND`.
3. 대상이 요청자 본인이면 `409 CANNOT_CHANGE_OWN_ROLE`. 값이 같아도 막는다.
4. 대상의 현재 값과 요청 값이 같으면 **아무것도 바꾸지 않고 200**. 감사 기록도 남기지 않는다 (중복 클릭·재시도에 안전).
5. `ADMIN → MEMBER` 이고 1 에서 센 `ADMIN` 수가 1 이하이면 `409 LAST_ADMIN_REQUIRED`.
   - 디스코드 연동 여부는 보지 않는다 — 올림도 내림도 (2026-10-27, 그전에는 미연동 크루를 올리면 `409 DISCORD_LINK_REQUIRED`).
5-0. `ADMIN → MEMBER` 이고 대상이 최고 관리자면 `403 SUPER_ADMIN_LOCKED`, 요청자가 최고 관리자가 아니면 `403 NOT_SUPER_ADMIN` (2026-11-20, [최고 관리자](#최고-관리자-2026-11-20-청사진-super-admin)). 5 뒤에 두는 것은 캡틴 둘이 동시에 서로를 내릴 때 잠금 판정(`LAST_ADMIN_REQUIRED`)이 먼저 보이게 하려는 것이다
5-1. `ADMIN → MEMBER` 이고 대상이 **진행 중인 스터디**(`ENDED` · `CLOSED` 밖, `DRAFT` 포함)의 담당 캡틴이면 `409 OWNS_STUDY` (2026-11-16). `errorMessage` 에 그 스터디 제목을 적는다 — 「담당 중인 스터디가 있습니다: ○○, △△. 스터디 신청자 탭에서 담당 캡틴을 먼저 바꿔 주세요.」
   - 1 의 잠금이 동시성을 막는다 — [담당 캡틴 바꾸기](../study-group/spec.md#담당-캡틴-바꾸기)는 대상 계정 행을 잠그고 `ADMIN` 인지 본다. 두 요청이 같은 계정 행을 기다리므로 「검사 통과 직후 담당 지정」이 끼어들지 못한다
5-2. `ADMIN → MEMBER` 로 바꿀 때, 대상이 담당 캡틴인 **끝난 스터디**(`ENDED` · `CLOSED`)의 `OWNER_CAPTAIN_ID` 를 같은 트랜잭션에서 NULL 로 비운다 — 크루 계정이 담당 캡틴으로 남지 않게. 비운 스터디는 「캡틴 누구나」가 담당 일을 한다. 따로 감사 기록을 남기지 않는다 — 7 의 `ROLE_CHANGE` 가 원인 기록이다
6. `Account` 의 상태 변경 메서드로 바꾼다 (setter 금지 — 규칙 3·5 는 서비스가 판정하고, 엔티티는 값 전이만 책임진다).
7. `ADMIN_AUDIT_LOG` 에 `(ACTOR_ACCOUNT_ID = 요청자, ACTION = ROLE_CHANGE, TARGET_ACCOUNT_ID = 대상, BEFORE_VALUE, AFTER_VALUE)` 한 행을 쓴다. 6 과 같은 트랜잭션이라 기록 없이 권한만 바뀌는 일은 없다.

**왜 1 에서 잠그고 세나.** 캡틴이 A·B 둘일 때 A 가 B 를, B 가 A 를 동시에 내린다고 하자. 잠그지 않으면 두 요청 모두 「캡틴 2명」을 보고 통과해 캡틴이 0명이 된다 — 백오피스에 아무도 못 들어오고, 되돌리려면 SQL 이 필요하다. 잠그고 세면:

1. 먼저 온 요청(A → B): `ADMIN` 2명을 보고 통과, B 가 크루가 된다.
2. 뒤에 온 요청(B → A): 앞 요청이 커밋될 때까지 기다렸다가 다시 세면 1명. 대상 A 가 마지막 캡틴이라 `LAST_ADMIN_REQUIRED` 으로 거절된다.

캡틴이 0명이 되는 일은 이 판정만으로 막힌다. 그래서 「요청자가 아직 캡틴인가」를 서비스에서 다시 볼 필요가 없고, 그 판정은 `@RequireAdmin` 에 맡긴다 (authz-guards — 서비스 안에서 권한을 다시 보지 않는다).

**반영 시점**

- **내림(ADMIN → MEMBER)은 즉시 먹는다.** `@RequireAdmin` 이 요청마다 DB 로 `ADMIN` 을 보므로 내려진 사람의 다음 요청부터 `403` 이다. 이미 열린 백오피스 화면은 남아 있지만 데이터를 못 받는다.
- **올림(MEMBER → ADMIN)은 다음 백오피스 로그인부터.** 백오피스 로그인은 그 시점의 `SYSTEM_ROLE` 을 본다 ([back-office-login](../back-office-login/spec.md)). JWT 형식은 바뀌지 않는다.

### Response — 200

```json
{ "id": 18, "systemRole": "ADMIN" }
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| id | Long | N | 대상 계정 ID | ACCOUNT.ID |
| systemRole | String | N | 변경 후 값 | ACCOUNT.SYSTEM_ROLE |

### 화면 동작 — 응답을 받은 뒤에 바꾼다

권한은 **저장된 상태를 정확히 보여주는 것**이 먼저다. 응답 전에 배지를 바꿔 두면 `409` 로 거절될 때 잠깐 캡틴으로 보였다가 돌아가는데, 캡틴 권한은 백오피스 접근과 바로 이어져 그 순간도 오해를 부른다. 기획의 완료 기준(「저장 성공 응답 수신 시점」)과도 맞는다.

1. 고르면 기존 배지는 그대로 두고 그 줄에 「변경 중」을 표시한다.
2. 처리 중에는 **그 줄만** 막는다. 다른 줄은 계속 바꿀 수 있다.
3. 성공하면 목록을 다시 받는다 — 캡틴 수가 바뀌면 다른 줄의 `roleChangeBlockedReason`·탭 결과도 바뀌기 때문이다. 정렬은 가입일이라 그 회원의 자리는 그대로다.
   함께 **디스코드 설정은 따로 바꿔야 한다는 안내**를 띄운다 — 운영자에게 문의하라는 내용. 올림·내림 모두 띄운다 ([아래](#디스코드-역할은-자동으로-바꾸지-않는다)).
4. 거절되면 기존 배지를 그대로 두고 사유를 안내한다. 디자인이 정해지기 전까지는 `errorMessage` 를 토스트로 띄운다.

「변경 중」과 실패 안내를 어떻게 보여줄지는 기획에도 미구현으로 남아 있다 — 디자인에서 정한다.

### 디스코드 역할은 자동으로 바꾸지 않는다

캡틴·크루가 바뀌면 그 회원의 디스코드 서버 설정(역할)도 바뀌어야 한다. 다만 권한 변경은 자주 일어나는 일이 아니라서 **자동 연동 없이 운영자가 손으로 바꾸기로 했다** (2026-10-04 리드 회의, 디스코드 스쿼드 합의).

- 이 API 는 디스코드를 부르지 않는다. 응답도 바뀌지 않는다.
- 대신 화면이 권한 변경 성공 직후 「디스코드 설정은 운영자에게 문의해 바꿔 주세요」 취지의 안내를 띄운다. 정확한 문구와 모양은 playground 에 반영되는 대로 따른다.
- 실패(4xx)나 같은 값 요청에는 안내를 띄우지 않는다 — 바뀐 것이 없다.

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 400 | INVALID_INPUT | `systemRole` 없음, 또는 `ADMIN`·`MEMBER` 가 아님 |
| 401 | UNAUTHORIZED | 토큰 없음·무효, 또는 토큰의 계정이 없음(탈퇴) |
| 403 | FORBIDDEN | 요청자가 `ADMIN` 이 아님 (`@RequireAdmin`) |
| 403 | SUPER_ADMIN_LOCKED | 최고 관리자인 캡틴을 `MEMBER` 로 내리려 함 (2026-11-20) — 「최고 관리자입니다. 서버 설정(SUPER_ADMIN_EMAILS)을 고쳐야 바뀝니다.」 |
| 403 | NOT_SUPER_ADMIN | 최고 관리자가 아닌 캡틴이 다른 캡틴을 내리려 함 (2026-11-20) — 「캡틴을 크루로 내리는 것은 최고 관리자만 할 수 있습니다.」 |
| 404 | NOT_FOUND | `accountId` 에 해당하는 계정 없음 (탈퇴 등) |
| 409 | CANNOT_CHANGE_OWN_ROLE | **신규.** 대상이 요청자 본인 — 「자기 역할은 스스로 바꿀 수 없습니다. 다른 캡틴에게 요청하세요.」 |
| 409 | LAST_ADMIN_REQUIRED | **신규.** 마지막 `ADMIN` 을 `MEMBER` 로 내리려 함 — 「마지막 캡틴입니다. 먼저 다른 캡틴을 세우세요.」 |
| 409 | OWNS_STUDY | 진행 중인 스터디의 담당 캡틴을 `MEMBER` 로 내리려 함 (2026-11-16) — 「담당 중인 스터디가 있습니다: {제목들}. 스터디 신청자 탭에서 담당 캡틴을 먼저 바꿔 주세요.」 |

- 두 신규 코드는 `ErrorCode` 에 `CONFLICT` 뒤로 추가한다 (`fromStatus(409)` 는 첫 409 인 `CONFLICT` 를 써야 한다). 403 두 코드는 같은 이유로 `FORBIDDEN` 뒤에 둔다.
- 이름이 목록의 `roleChangeBlockedReason` 값과 같은 사유를 가리킨다 — 화면이 잠그는 이유와 서버가 거절하는 이유가 하나의 어휘다.

### 프론트엔드 사용처

- `frontend/apps/back-office-front/src/app/users/page.tsx` — 권한 배지 선택 (프로토 `RoleBadgeSelect`). `roleChangeBlockedReason` 이 있으면 잠그고 사유를 툴팁으로. 처리 중 표시·그 줄 비활성화·성공 시 디스코드 안내는 [화면 동작](#화면-동작--응답을-받은-뒤에-바꾼다)
- `frontend/apps/back-office-front/src/features/users/queries.ts` — `useChangeAccountRole()` mutation 신설. 낙관적 갱신을 하지 않는다. 성공 시 목록 무효화
- `frontend/packages/mock/src/msw/handlers/accounts.ts` — 프리셋: 성공 · 409 CANNOT_CHANGE_OWN_ROLE · 409 LAST_ADMIN_REQUIRED · 403

---

## 역할별 기본 권한표 조회

### 기본 정보

- **Method**: GET
- **Path**: `/api/admin/role-permissions`
- **인증**: 필요 — `@RequireAdmin`
- **설명**: 화면의 「역할별 기본 권한」 표 두 개(스터디 단위 · 사이트 전체)를 서버의 단일 정의에서 내려준다. 열람 전용

**왜 서버에 두나.** 권한 이름 목록은 출석 수정·공지·대시보드가 게이팅을 붙일 때 참조하는 기준이다. 화면 표와 서버 판정이 따로 정의되면 표에는 「허용」인데 서버는 막는 일이 생긴다. 서버에 `Permission` 정의를 하나 두고 표는 그것을 그대로 그린다. POL-0001 권한표가 기획 정본이고, 이 정의는 그것을 옮긴 것이다.

### Path Parameters / Query Parameters / Request Body

없음

### Response — 200

```json
{
  "groups": [
    {
      "scope": "STUDY",
      "roles": ["ADMIN", "LEADER", "MEMBER"],
      "permissions": [
        { "key": "CREW_VIEW", "label": "스터디 크루 명단 열람", "allowedRoles": ["ADMIN", "LEADER"] },
        { "key": "STUDY_EDIT", "label": "스터디 정보 수정", "allowedRoles": ["ADMIN", "LEADER"] },
        { "key": "ATTENDANCE_EDIT", "label": "출석 현황 수정", "allowedRoles": ["ADMIN", "LEADER"] },
        { "key": "MEETING_MANAGE", "label": "회차 관리 (추가·수정·삭제) — 담당 반에 한해", "allowedRoles": ["ADMIN", "LEADER"] },
        { "key": "NOTICE_STUDY", "label": "스터디 공지 발행", "allowedRoles": ["ADMIN", "LEADER"] }
      ]
    },
    {
      "scope": "SITE",
      "roles": ["ADMIN", "MEMBER"],
      "permissions": [
        { "key": "STUDY_CREATE", "label": "스터디 등록", "allowedRoles": ["ADMIN"] },
        { "key": "STUDY_PUBLISH", "label": "스터디 공개", "allowedRoles": ["ADMIN"] },
        { "key": "CREW_MANAGE", "label": "반 편성", "allowedRoles": ["ADMIN"] },
        { "key": "EVENT_MANAGE", "label": "행사 등록 및 수정", "allowedRoles": ["ADMIN"] },
        { "key": "NOTICE_SITE", "label": "사이트 공지 발행", "allowedRoles": ["ADMIN"] },
        { "key": "USER_VIEW", "label": "전체 유저 명단 열람", "allowedRoles": ["ADMIN"] },
        { "key": "USER_ROLE", "label": "유저 역할 수정", "allowedRoles": ["ADMIN"] }
      ]
    }
  ]
}
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| groups | Array | N | 표 하나 = 그룹 하나. `STUDY` → `SITE` 순 | 계산: 서버 `Permission` 정의 |
| groups[].scope | String | N | `STUDY` (네비게이터 권한은 담당 스터디에 국한) \| `SITE` | 〃 |
| groups[].roles | Array\<String\> | N | 이 표의 열. 권한이 많은 쪽부터. `ADMIN`=캡틴, `LEADER`=네비게이터, `MEMBER`=크루 | 〃 |
| groups[].permissions | Array | N | 이 표의 행. 위 순서 그대로 그린다 | 〃 |
| groups[].permissions[].key | String | N | 권한 키. 게이팅 코드가 참조하는 이름 | 〃 |
| groups[].permissions[].label | String | N | 「하는 일」 칸 문구 | 〃 |
| groups[].permissions[].allowedRoles | Array\<String\> | N | 허용하는 역할. `roles` 의 부분집합 | 〃 |

- **행은 POL-0001 권한표를 따른다** (스터디 단위 5 · 사이트 전체 7). 키는 프로토 `lib/roles.ts` 의 `PermissionKey`(`crew.view` …)를 대문자 스네이크로 옮겼고, 프로토에 아직 없는 「회차 관리」만 `MEETING_MANAGE` 로 새로 지었다 — 프로토 권한표는 POL-0001 보다 한 행 적다.
- POL-0001 의 「신청 폼 · 신청 결과」 표는 **넣지 않는다.** 열이 담당 캡틴·다른 캡틴으로 나뉘어 역할별 기본 권한이 아니라 스터디마다 달라지는 규칙이고, 화면 기획(Notion)은 표 둘이다. 기획이 넣기로 하면 그룹을 하나 더 보탠다 — 응답 모양은 그대로 받을 수 있다 ([미확정](#미확정)).
- 역할 키는 DB 값(`ADMIN`·`LEADER`·`MEMBER`)을 쓴다 — 이 스펙 전체가 DB 값을 쓰므로 한 기능 안에 어휘를 둘 두지 않는다.
- 표 제목(「스터디 단위 권한」·「사이트 전체 권한」)과 제목 옆 한마디(「네비게이터 권한은 담당 스터디에 국한」)는 `scope` 로 프론트가 정한다.
- **화면은 응답을 그대로 그린다.** 그룹·열·행을 화면 코드에 박지 않는다 — 행이나 그룹이 늘어도 서버 정의만 고치면 된다. 이름표가 없는 역할 키·`scope` 는 키 문자열을 그대로 보인다.
- **출석 체크는 권한이 아니라 여기 없다.** 기록된 출석을 고치는 일(`ATTENDANCE_EDIT`)만 있다 (POL-0001).
- 역할 밖의 개별 권한 예외는 두지 않는다 — 사람마다 권한을 켜는 API 는 없다.

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 401 | UNAUTHORIZED | 토큰 없음·무효 |
| 403 | FORBIDDEN | 요청자가 `ADMIN` 이 아님 (`@RequireAdmin`) |

### 프론트엔드 사용처

- `frontend/apps/back-office-front/src/app/users/page.tsx` — 제목 옆 ⓘ 로 여는 권한표 모달 (프로토 `PermissionMatrixDialog`). 모달을 열 때 부르고 `staleTime` 을 길게 둔다 — 배포 사이에 바뀌지 않는다
- `frontend/packages/mock/src/msw/handlers/` — 신규 핸들러

---

## 감사 로그

운영자가 개인정보를 보거나 권한을 바꾼 일을 DB 에 남긴다. 앱 로그(Loki)는 30일이 지나면 지워져 「누가 언제 이 사람 이메일을 봤나」·「누가 이 사람을 캡틴으로 올렸나」에 답할 수 없다.

테이블: [`ADMIN_AUDIT_LOG`](../../docs/erd/ADMIN_AUDIT_LOG.md) (신규)

| ACTION | 언제 쓰나 | BEFORE_VALUE / AFTER_VALUE |
|---|---|---|
| `EMAIL_REVEAL` | [이메일 보기](#이메일-보기) 성공 | NULL / NULL |
| `DISCORD_REVEAL` | [디스코드 보기](#디스코드-보기) 성공 | NULL / NULL |
| `ROLE_CHANGE` | [계정 권한 변경](#계정-권한-변경)으로 값이 실제로 바뀜 | `MEMBER` / `ADMIN` 처럼 변경 전후 `SYSTEM_ROLE` |

- 이메일·닉네임 원문은 복제하지 않는다. 계정 ID·행위·접속 IP와 필요한 역할 스냅샷을 저장한다. ID·IP도 개인정보일 수 있으므로 접근 제한과 파기 기준을 적용한다.
- `ACCOUNT` 와 FK를 걸지 않는다. 탈퇴 후에도 정해진 기한까지 남기되 자동 파기한다.
- 기록은 **그 행위와 같은 트랜잭션**에서 쓴다. 기록이 실패하면 행위도 일어나지 않는다.
- 고치거나 지우는 API는 없다. 보관 기한이 끝난 행은 자동 정리에서 지운다.
- `DISCORD_REVEAL`은 기존 `ACTION VARCHAR(20)`에 들어가는 새 값이다. 컬럼·테이블 추가나 스키마 변경은 없다.
- 이메일·디스코드 조회는 1년(법정 대상이면 2년 설정), 권한 변경·탈퇴 말소는 3년. [공통 정리 스펙](../data-retention/spec.md)과 [ERD](../../docs/erd/ADMIN_AUDIT_LOG.md)를 따른다.
- 기록을 조회하는 화면·API 는 이 스펙 범위 밖이다. 필요해지면 별도 스펙으로 연다.

---

## 옛 `GET /accounts` 를 없앤다

`AccountController` 의 `GET /accounts` 는 원래 로그인만 하면 누구나 전체 회원 이메일을 받던 구멍이었고, #178 에서 `@RequireAdmin` 이 붙어 닫혔다. 이 스펙의 `GET /api/admin/users` 가 그 자리를 대신하므로, 부르는 곳(백오피스 유저 화면 `features/users/queries.ts`)을 옮기는 구현 PR 에서 함께 지운다. 남겨 두면 마스킹 없이 원본 이메일을 주는 경로가 하나 더 있게 된다.

- `POST /accounts/onboarding` 은 그대로 둔다 — 관객이 다른 사용자 사이트 API 다.
- 새 엔드포인트는 `AdminUserController` 에 둔다 (`@RequestMapping("/api/admin")` 아래 `/users`·`/role-permissions`, 클래스에 `@RequireAdmin`). 사용자 쪽 컨트롤러와 섞지 않는다 ([endpoint-convention](../../docs/backend-development-guide/api/endpoint-convention.md) 규칙 2·4).
- `docs/backend-development-guide/api/endpoint-convention.md` 의 엔드포인트 표에서 `GET /users` 행을 새 경로로 고친다.

## 보안·개인정보

- 모든 엔드포인트가 `/api/admin` 아래라 `SecurityConfig` 의 기본 `authenticated()` 를 타고, `@RequireAdmin` 이 캡틴만 통과시킨다. `permitAll` 추가 없음.
- **디스코드 아이디는 목록에 보내지 않는다.** 원본은 개별 「보기」로만 반환하고 `DISCORD_REVEAL`을 기록한다.
- **목록의 이메일은 서버에서 가린다.** 원본은 「보기」로 한 명씩만, 볼 때마다 감사 로그에 남는다.
- **이메일 검색은 전체 일치만** — 부분 검색으로 가린 이메일을 알아내는 길을 막는다 ([Query Parameters](#query-parameters)).
- 이메일·디스코드 보기 응답은 `Cache-Control: no-store`.
- 마스킹 함수는 공용 유틸로 올린다. 지금 `NotificationListResponse.maskEmail` 이 주석에 「두 번째 사용처가 생기면 공용 유틸로 승격한다」고 남겨 둔 바로 그 경우다.
- 앱 로그에는 ID 만 남긴다.
- 탈퇴 계정은 `ACCOUNT` 행이 물리 삭제되므로 별도 조건 없이 목록에 나오지 않는다 ([user-leave](../user-leave/spec.md)).
- **유저 상세 4개 응답** — 이메일 원본 · 디스코드 아이디 · 디스코드 숫자 ID 를 싣지 않는다. `Cache-Control: no-store`. 탈퇴 · 없는 계정은 404. 온보딩 전이면 개인 입력값(직군 · 지역 · 시간대 · 마케팅)을 null 로, 디스코드 별명은 직군 · 국가가 모두 빈 개편 전 가입자에게만 싣는다. 조회는 감사 기록을 남기지 않는다 — 원본을 여는 보기만 남긴다
- 유저 상세 화면은 받은 이메일 · 디스코드 원본을 화면 state 에만 두고, 화면 이탈 · 다른 회원으로 이동 · 상세 재조회 때 지운다 ([연동 규칙](#유저-상세에서-쓰는-기존-api--연동-규칙))
- 문의 본문 · 회신 · 캡틴 메모와 행사 신청 답(질문 · 답 사본)은 유저 상세 응답에 넣지 않는다 — 각 상세 화면에서 본다

## 스키마

**테이블 1개 추가** — [`ADMIN_AUDIT_LOG`](../../docs/erd/ADMIN_AUDIT_LOG.md). ERD 문서는 이 PR 에, 마이그레이션(`V{n}__admin_audit_log.sql`)과 엔티티는 구현 PR 에 넣는다. 번호는 구현 PR 을 올릴 때의 `beta` 최신 번호 다음 (번호 충돌은 `backend-migration-check` 가 잡는다).

- 그 밖에 쓰는 컬럼: `ACCOUNT`(ID·NICKNAME·EMAIL·SYSTEM_ROLE·CREATED_AT·ONBOARDING_COMPLETED_AT), `STUDY_PARTICIPANT`(ACCOUNT_ID·STUDY_ID·STATUS·PARTICIPANT_ROLE·JOINED_AT), `STUDY`(ID·TITLE). 기존 테이블은 바꾸지 않는다.
- **유저 상세는 스키마를 바꾸지 않는다** (마이그레이션 없음). 더 읽는 컬럼: `ACCOUNT`(PROFILE_IMG_URL · JOB_TITLE · COUNTRY_CODE · CITY · TIME_ZONE · DISCORD_ID · DISCORD_NICKNAME), `ACCOUNT_IDENTITY`(ISSUER · LAST_LOGIN_AT), `ACCOUNT_CONSENT`(CONSENT_TYPE · AGREED · AGREED_AT), `STUDY`(PROGRAM_ID · STATUS · START_AT · END_AT · OWNER_CAPTAIN_ID), `STUDY_PROGRAM`(STUDY_KIND), `STUDY_GROUP`(NAME), `STUDY_PARTICIPANT`(ID · STUDY_GROUP_ID · LEFT_AT), `STUDY_MEETING` · `STUDY_ATTENDANCE`(출석률 재료), `CLUB_EVENT_REGISTRATION`(ID · CLUB_EVENT_ID · ACCOUNT_ID · CHANNEL · STATUS · CANCEL_REASON · CREATED_AT), `CLUB_EVENT`(TITLE · STARTS_AT), `FEEDBACK`(ID · ACCOUNT_ID · TYPE · TITLE · STATUS · CREATED_AT)
- 실명 컬럼은 이 스펙이 만들지 않는다 — 온보딩 개편 스펙의 몫이다
- 인덱스는 기존 것으로 충분하다: `idx_study_participant_account(ACCOUNT_ID)`, `idx_club_event_registration_account_event`, `idx_feedback_account_created`. 한 사람의 행만 읽는다
- 명부 집계는 기존 인덱스 `idx_study_participant_account(ACCOUNT_ID)` 를 탄다. 회원 수가 수백 명 규모라 목록 한 번에 집계 서브쿼리를 붙여도 된다 — 구현 방식은 plan 에서.
- 참고: `docs/erd/STUDY_PARTICIPANT.md` 는 아직 `STUDY_CLASS_ID`·`STUDY_COHORT_ID` 로 적혀 있지만 코드는 `STUDY_GROUP_ID`·`STUDY_ID` 다 (V15 이름 변경). 이 스펙은 코드를 따른다.

## 테스트 (구현 PR 기준)

통합 — 스펙의 성공·에러 응답 그대로.

| 대상 | 경우 | 기대 |
|---|---|---|
| GET 목록 | ADMIN 요청 | 200, 정렬 순서(가입일 최신순 → id), 권한을 바꿔도 순서가 그대로, `total` 은 필터 뒤 수, `maskedEmail` 이 `h***@…` 꼴 |
| | 응답 본문 | 이메일 원본이 어디에도 없다 |
| | `role` 네 값 · `q` 조합 | AND 로 걸림. `CREW` 에 네비게이터 계정도 나옴. `q` 는 이름 부분 일치(대소문자 무시) |
| | `q` 에 이메일 전체 / 이메일 일부 | 전체는 찾힘(대소문자 무시) / 일부는 안 찾힘 |
| | 온보딩 전 계정 | `name = null`, 임시 닉네임으로 검색 안 됨 |
| | 하차·완료한 네비게이터 | `navigatorOf` 에 없음, 참여 수에 안 셈 |
| | 본인 행 | `roleChangeBlockedReason = CANNOT_CHANGE_OWN_ROLE` |
| | `offset ≥ total` | 200, `items = []`, `total` 은 실제 값 |
| | MEMBER 요청 / 토큰 없음 / `limit=0` | 403 / 401 / 400 |
| POST 이메일 보기 | ADMIN 요청 | 200 원본, `Cache-Control: no-store`, `EMAIL_REVEAL` 1행 (요청자·대상 ID) |
| | 없는 계정 / MEMBER 요청 | 404 / 403, 감사 기록 0행 |
| POST 디스코드 보기 | ADMIN 요청 / 반복 요청 | 200 username, `Cache-Control: no-store`, 요청마다 `DISCORD_REVEAL` 1행. 원문은 로그에 없음 |
| | 미인증 / MEMBER / 없는 계정·미연동·username 없음 / 기록 실패 | 각각 401 / 403 / 404 / 500. 원본과 열람 기록 없음 |
| GET 목록 | 디스코드 연동 계정 | 연동 여부만 반환. username·숫자 ID 없음 |
| PATCH 권한 | MEMBER → ADMIN | 200, DB 반영, `ROLE_CHANGE` 1행 (`MEMBER` → `ADMIN`) |
| | 같은 값 | 200, 변경 없음, 감사 기록 0행 |
| | 본인 | 409 CANNOT_CHANGE_OWN_ROLE, 감사 기록 0행 |
| | 없는 계정 / MEMBER 요청 / `systemRole=LEADER` | 404 / 403 / 400 |
| GET 권한표 | ADMIN / MEMBER | 200 (POL-0001 스터디 단위 5행 · 사이트 전체 7행과 같은 순서·허용) / 403 |

단위·기타:

- `LAST_ADMIN_REQUIRED` 은 HTTP 로 차례차례 부르면 만들 수 없다 (ADMIN 이 1명이면 그 사람이 요청자라 `CANNOT_CHANGE_OWN_ROLE` 가 먼저 걸린다). 판정 로직을 단위 테스트로 검증한다.
- 「캡틴 둘이 동시에 서로를 내리면 한쪽만 성공」은 잠금 읽기가 H2 에서 MySQL 과 같게 동작하는지에 달려 있어 검증 방식(Testcontainers 등)을 plan 에서 정한다.
- 감사 기록 쓰기가 실패하면 이메일을 돌려주지 않고 권한도 바뀌지 않는다 — 저장소를 실패시키는 테스트로 확인한다.
- 마스킹 유틸 — 일반 · `@` 앞 1자 · `@` 없음 · null.

## 퍼널·계측

해당 없음 — 백오피스 회원 관리라 트래킹 플랜 대상(사용자 사이트) 밖이다. 이벤트도 지표 변화도 없다.

유저 상세(2026-12-13)도 해당 없음 — 퍼널 단계(유입 · 가입 · 활성화 · 결제 · 재방문)를 바꾸지 않는다. 추가 · 변경 이벤트 없음(Amplitude · GA4 · front · server 모두), OMTM 변화 없음, 실험(A/B) 없음. [트래킹 플랜](../analytics/spec.md)은 고치지 않는다.

## 범위 밖

- 네비게이터 지정·해제 — 스터디 크루 명단 소관 ([study-group](../study-group/spec.md) · [captain-view-attendees](../../01-planning/stories/captain-view-attendees/PRD.md))
- ~~회원 상세 화면~~ — 2026-12-13 [유저 상세](#유저-상세)로 범위에 넣었다
- 초대 · 정지 · 탈퇴 처리 · 명단 내보내기(CSV)
- 유저 상세 2차 — 알림 발송 이력 탭, 백오피스 다른 화면(문의 상세 제출자 · 스터디 명단 · 행사 참가자)의 이름 → 유저 상세 링크, 클럽 연속일 · 주간 달성률 (PRD 비고)
- 유저 상세의 회고 — 회고는 익명이라 캡틴에게도 작성자와 내용을 잇지 않는다 ([meeting-retro](../meeting-retro/spec.md)). 1차에서 탭째 뺀다. 「유저별 회고」 조회 API 는 만들지 않는다
- 유저 상세에서 네비게이터 지정 · 반 변경 · 참여 중단 · 담당 캡틴 변경 · 신청서 답 보기 · 디스코드 강제 해제 · 회원 정지 · 캡틴 메모 · 감사 이력 조회 — 기존 화면 소관이거나 PRD 범위 밖
- 정지 계정 — `ACCOUNT` 에 정지 상태가 없다. 생기면 목록 포함 여부를 그때 정한다
- ~~`CO_LEADER` 제거 — 별도 작업 (POL-0001)~~ — 2026-10-09 완료 (V35)
- 감사 로그 조회 화면·API는 별도. 만료 자동 삭제는 [공통 정리 스펙](../data-retention/spec.md)에서 구현한다.
- 이메일 보기 횟수 제한
- 디스코드 역할 자동 연동 — 운영자가 수동으로 바꾼다 ([위](#디스코드-역할은-자동으로-바꾸지-않는다))

## 결정 기록

| 날짜 | 결정 | 근거 |
|---|---|---|
| 2026-10-04 | 인가는 `@RequireAdmin` 으로만. 서비스 안 권한 재확인 없음. `PATCH` 의 잠금은 캡틴 수 판정용으로만 남긴다 | #178 머지, authz-guards 스펙. PR #163 리뷰 |
| 2026-10-04 | 이메일은 목록에서 마스킹, 「보기」(`POST …/email-reveals`)로 한 명씩 원본, 볼 때마다 감사 로그. 이메일 검색은 전체 일치만 | PR #163 리뷰 — 운영진(디스코드) 의견. Notion 미확정 4 를 대체 |
| 2026-10-04 | 권한 변경도 같은 감사 로그 테이블에 남긴다 (`ROLE_CHANGE`) | PR #163 리뷰. 처음 제안(INFO 로그만)을 대체 |
| 2026-10-04 | 권한 변경 화면은 응답을 받은 뒤 바꾼다. 처리 중엔 그 줄만 막는다 | PR #163 리뷰 |
| 2026-10-04 | 「참여 중」에 `PAUSED` 포함 · 권한표 역할 키는 DB 값 · 권한표는 서버에서 | PR #163 리뷰 — 제안대로 합의 |
| 2026-10-04 | 권한이 바뀌어도 디스코드 역할은 자동으로 바꾸지 않는다. 성공 시 화면이 운영자 문의 안내를 띄운다 | 리드 회의 — 디스코드 스쿼드 합의. PR #163 리뷰로 전달 |
| 2026-10-08 | **API 이름은 기획 문서(PRD)를 따른다** — `/api/admin/users`, `…/system-role`, 필터 `role`, 409 `CANNOT_CHANGE_OWN_ROLE`·`LAST_ADMIN_REQUIRED`, 스펙 위치 `specs/admin-users/`. PR #163 에서 정한 `accounts`·`systemRole`+`navigator`·`CANNOT_CHANGE_OWN_ROLE`·`LAST_ADMIN_REQUIRED` 을 대체한다 | 개발은 기획을 따른다. PRD 의 API 절(#206)과 맞춤 |
| 2026-10-10 | **마지막 캡틴의 탈퇴는 막지 않는다.** 권한 변경은 캡틴 0명을 막지만(`LAST_ADMIN_REQUIRED`), 탈퇴는 회원 데이터 정책대로 막는 조건이 없다. 캡틴이 0명이 되면 백오피스에 아무도 못 들어가므로 **DB 에서 직접 `SYSTEM_ROLE=ADMIN` 을 넣어 복구한다** — 드문 일이라 화면·API 를 두지 않는다 | 리드 결정 (PR #219 리뷰). [POL-0007](../../01-planning/_registry/policies/POL-0007-account-data.md) |
| 2026-12-13 | **유저 상세는 단건 상세 + 탭별 조회 3개로 나눈다** (`GET …/{accountId}` · `…/studies` · `…/events` · `…/feedbacks`). 탭 배지 건수(`uniqueStudyCount` · `totalEventsCount` · `feedbackCount`)는 단건 상세의 `summary` 가 미리 준다 | PRD §4 미확정 3. 행사 · 문의는 20건 페이지라 한 응답에 넣으면 페이지를 넘길 때마다 헤더 · 요약까지 다시 계산한다. 출석률(회차 · 출석 조회)이 가장 무거운데 그 탭을 열 때만 필요하다. 탭 하나가 실패해도 상단은 남는다(PRD 「탭별 지연 조회 실패」 상태). 배지를 탭 응답에서 세면 탭을 열기 전에 배지가 비므로 상세가 준다 |
| 2026-12-13 | **실명(`realName`)은 응답 필드로 두되 지금은 null.** 직군 · 지역은 기존 `JOB_TITLE` · `COUNTRY_CODE` · `CITY` 를 그대로 쓰고, 서버는 ISO 국가 코드 + 도시를, 화면은 `Intl.DisplayNames('ko')` 로 국가명을 적는다. 개편 전 가입자 보조로 `DISCORD_NICKNAME` 을 직군 · 국가가 모두 빈 경우에만 싣는다 | PRD §4 미확정 1 · 비고 「배포 선행 조건」. POL-0007 「실명을 갖고 있지 않는다」 — 실명 수집 · 컬럼은 정책 개정과 함께 온보딩 개편이 정한다. 필드를 먼저 두면 개편 때 화면 · 계약을 다시 바꾸지 않는다 |
| 2026-12-13 | **기본 정보 「시간대」 칸 — 서버는 IANA ID, 화면은 `zoneLabel(tz, 'ko')` 지역명** | PRD §4 미확정 2. 백오피스가 회원 시간대를 이미 이렇게 적는다(신청자 탭 `ParticipantsTab`). 한 콘솔에서 같은 값이 두 모양으로 보이지 않게 |
| 2026-12-13 | 유저 상세의 휴면 · 권한 잠금 사유 · 최고 관리자는 목록과 같은 엔티티 메서드 · 같은 재료 쿼리. 출석률은 `AttendanceRateCalculator` 를 명부 · 내 스터디와 같은 재료(그 명부 행의 반 회차 + 계정 출석 행)로 부른다. 클럽 기수 기간만 서버가 KST 날짜로 준다 | AGENT.md 「판정은 서버가 내려준다」. 클럽 `END_AT` 은 다음 달 1일 0시 KST 라 표시 시간대로 바꾸면 날짜가 밀린다 |
| 2026-11-20 | **최고 관리자 층** — env `SUPER_ADMIN_EMAILS` 의 사람은 부팅 때 캡틴이 되고 화면 · API 로 못 내린다(403). 캡틴 내리기는 최고 관리자만(403). 2026-10-10 의 「캡틴 0명이면 DB 직접 수정」 복구 길이 env 수정 + 재배포로 바뀐다 | 청사진 super-admin, 유니버스 백오피스 공통 계약 (사용자 지시) |

## 미확정

- 감사 로그 보관 기준은 2026-10-31 확정. 운영 적용 전 2년 의무 대상 여부는 실제 규모·항목으로 확인한다 ([공통 정리 스펙](../data-retention/spec.md)).
- 권한 「변경 중」·실패 안내의 화면 모양 — 디자인에서 정한다. API 계약에는 영향 없음. 정해지기 전까지 실패는 `errorMessage` 토스트. 이메일·디스코드 열람 아이콘과 처리 중 표시는 위 프론트엔드 사용처를 따른다.
- 이메일·디스코드 열람·가리기와 감사 기록은 Story PRD에 반영했다. Notion 반영 여부는 별도 확인한다.
- **이메일 검색 방식** — PRD 는 닉네임·이메일 부분 일치, 이 스펙은 이메일 전체 일치(PR #163 합의, 마스킹과 함께). 기획 반영 대기 ([기획 문서와 다른 곳](#기획-문서와-다른-곳))
- **권한표에 POL-0001 「신청 폼 · 신청 결과」 표를 넣을지** — 기획 확인 대기. 지금은 넣지 않는다 ([권한표](#역할별-기본-권한표-조회)). 넣기로 하면 서버 정의에 그룹 추가 + 화면 열 이름표에 「담당 캡틴」·「다른 캡틴」
- ~~반 편성 전 담당 캡틴을 「참여 중」으로 볼지~~ → 보지 않는다. 담당 캡틴은 신청했을 때만 참여다 (POL-0001, 2026-10-14)
- 프로토 권한표에 「회차 관리」 행이 없다 — POL-0001 과 맞추는 것은 기획 쪽에서

**유저 상세 (2026-12-13)** — PRD §4 의 세 건은 [결정 기록](#결정-기록)에 스펙 기준안으로 정했다. 아래는 기획 확인이 남는 부분이다. 어느 답이 와도 API 계약(필드 이름 · 타입)은 바뀌지 않는다.

- **실명 수집과 소스** — 온보딩 개편이 실명 컬럼 · POL-0007 개정 · 개인정보 처리방침을 정하면 `realName` 의 소스를 그 컬럼으로 채운다. 그 전에는 null. PRD 대로 유저 상세는 개편 뒤 배포한다 — 개편이 늦어지면 실명 없이 먼저 배포할지는 기획 결정
- **개편 전 가입자 백필** — 직군 · 지역 · 실명을 기존 회원에게 다시 받을지(백필) 기획 미정. 백필하지 않으면 그 회원은 계속 `—` + 디스코드 별명으로 보인다
- **국가명 표기** — 지금 기준은 브라우저 `Intl.DisplayNames('ko')`(「대한민국」 · 「미국」). 프로토는 「한국」 · 「미국」. 온보딩 개편이 국가 선택지의 한국어 이름표를 따로 정하면 그 맵을 `@studyclub/utils` 에 두고 이 화면도 쓴다
- **시간대 칸 표기** — 지역명(「서울」)으로 정했다. 기획이 약칭(「KST」)이나 IANA 원문을 원하면 FE 한 줄만 바뀐다
- **클럽 `ACTIVE` 행 기간** — 기수 전체(`12-01 ~ 12-31`)로 정했다. 프로토는 `12-01 ~`. 기획이 프로토를 원하면 FE 표기만 바뀐다
- **반 이동 합산 출석률** — 출석 스펙의 합산이 구현되기 전까지 이 화면의 출석률은 지금 반 기준이다 (명부 · 내 스터디와 같다)
