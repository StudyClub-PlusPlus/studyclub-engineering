# profile-fields API Spec — 이름 · 직군 · 거주 지역 필수 입력, 기존 회원 보충 입력

> ERD: [ACCOUNT](../../docs/erd/ACCOUNT.md) · ACCOUNT_CONSENT — 바뀌는 컬럼은 아래 「데이터」
> 정책: [POL-0007 회원 데이터와 탈퇴](../../01-planning/_registry/policies/POL-0007-account-data.md) · [POL-0005 닉네임](../../01-planning/_registry/policies/POL-0005-nickname.md) · [POL-0006 시간대](../../01-planning/_registry/policies/POL-0006-timezone.md)
> 생성일: 2026-12-17 · 근거 PR: #621 (기획 · Playground, 2026-12-14 머지)
> 상태: 스펙작성중
>
> Story PRD:
> - [크루는 소셜 계정(Google·Apple)으로 로그인하고 온보딩을 마칠 수 있다.](../../01-planning/stories/crew-google-login-onboarding/PRD.md) — 신규 가입 · 기존 회원 보충 입력 · 디스코드 연결 동의
> - [크루는 프로필을 수정할 수 있다.](../../01-planning/stories/crew-edit-profile/PRD.md) — 마이페이지 이름 · 직군 · 거주 지역 수정
> - 영향: [스터디 신청](../../01-planning/stories/crew-submit-application/PRD.md) · [행사 신청](../../01-planning/stories/crew-apply-event/PRD.md) · [내 스터디](../../01-planning/stories/crew-joined-studies/PRD.md) · [회원 탈퇴](../../01-planning/stories/crew-leave/PRD.md)

#621 이 회원 데이터 정책을 바꿨다. **이름(실명) · 직군 · 거주 지역(국가 · 도시)** 은 이제 필수 항목이다.

- **신규 가입**: 온보딩 한 페이지에서 받는다.
- **개편 전 가입자**: 넷 중 하나라도 비어 있으면 회원 기능을 쓰기 전에 채운다(**강제 보충 입력**).
- **서버 별명**: 서버가 이 값으로 디스코드 서버 별명 `이름/직군/지역`(최대 32자)을 만들어 `ACCOUNT.DISCORD_NICKNAME` 에 저장한다. 디스코드 스쿼드와 스터디 화면(출석부 · 일정 등)이 이 컬럼을 같이 읽는다.

이 스펙이 정하는 것:

1. 네 값의 저장 형식과 검증 — 온보딩 · 보충 입력 · 프로필 수정이 **한 벌**로 쓴다
2. 서버 별명 조합 규칙과, 지금 이 컬럼을 덮어쓰는 두 경로(디스코드 연동 · 스터디 신청)의 정리
3. `POST /accounts/onboarding` · `PATCH /api/me` · `GET /api/me` 의 필드 추가
4. 기존 회원 보충 입력 API 와 **프로필 게이트**(`403 PROFILE_REQUIRED`) — 막는 곳과 예외
5. 새 동의 두 종류(개인정보 추가 수집 · 이용 / 제3자 제공 · 국외 이전)와 디스코드 연결 요청의 동의 필드

다루지 않는 것:

- **디스코드 서버 별명을 디스코드에 실제로 바꾸는 일** — 디스코드 스쿼드 담당(PRD 「범위 밖」). 이 스펙은 컬럼 값까지다.
- **백오피스 화면** — 운영 콘솔의 실명 노출은 유저 상세 스펙([admin-users](../admin-users/spec.md), PR #620)의 몫이다. 여기서는 POL-0007 결정(실명은 가리지 않고 열람 감사 로그도 남기지 않는다)만 확인한다.
- **개인정보 처리방침 실제 개정 · 공지** — 정책 · 법무 할 일(PRD 개발 범위). 이 스펙의 배포 선행 조건이다.

## 지금 (beta 기준)

- **직군 · 국가 · 도시 컬럼**: `ACCOUNT.JOB_TITLE`(VARCHAR 100) · `COUNTRY_CODE`(CHAR 2) · `CITY`(VARCHAR 100)는 V3 부터 있다. 그런데 **어느 코드도 채우지 않는다.** 그래서 지금 모든 계정이 null 이고, 개편 전 가입자는 전원 보충 입력 대상이다.
- **실명**: 컬럼이 없다. [user-onboarding](../user-onboarding/spec.md) 은 「`NAME` — 안 만든다」로 정해 뒀는데, #621 의 POL-0007 개정으로 뒤집혔다.
- **`DISCORD_NICKNAME`(VARCHAR 100)** 을 두 경로가 덮어쓴다.
  - 디스코드 연동(`AccountDiscordLinkService`): 디스코드 서버에서 보이는 이름으로 덮어쓴다.
  - 스터디 신청 제출(`StudyApplicationService`): 신청서 별명 칸에 적은 값으로 덮어쓴다.
- **동의 종류**: `ConsentType` 은 `TERMS_OF_SERVICE` · `PRIVACY_POLICY` · `MARKETING` 셋이고, 버전은 모두 `1.0` 이다.
- **온보딩 가드**: `@RequireOnboarding` 가드(`OnboardingGuardInterceptor`)는 `ONBOARDING_COMPLETED_AT` 만 본다.
  - 스터디 신청 제출 · 일정(회차) 쓰기 · 반 공지 · 반 규칙 API 에는 가드가 없다. 인증만 본다.
- **행사 신청 판정**: `ApplyBlockedReason` 이 `ONBOARDING_REQUIRED` 를 상세 화면 판정과 신청 거절에 같이 쓴다.

## 엔드포인트 목록

| Method | Path | 설명 | 인증 | 상태 |
|--------|------|------|------|------|
| POST | /accounts/onboarding | 신규 온보딩 — `realName` · `jobTitle` · `countryCode` · `city` 필수 추가, 서버 별명 생성 | O (미완료 가능) | 구현완료 · 변경 스펙작성중 |
| GET | /api/me | 본인 조회 — 네 값과 `profileCompleted` 추가 | O (미완료 가능) | 구현완료 · 변경 스펙작성중 |
| POST | /auth/social-login | 로그인 — 응답 `account`(`AccountSelfView`)가 위와 같이 늘어난다 | X | 구현완료 · 변경 스펙작성중 |
| PATCH | /api/me | 프로필 수정 — 네 값 필수 추가, 바뀌면 서버 별명 다시 생성 | O (프로필 완성) | 구현완료 · 변경 스펙작성중 |
| POST | /api/me/profile-completion | **기존 회원 보충 입력** — 네 값 + 추가 동의 저장 | O (온보딩 완료 · 프로필 미완성 가능) | 스펙작성중 |
| POST | /api/me/discord/link | 디스코드 연결 — `thirdPartyTransferAgreed` 필수 추가, 서버 별명을 덮어쓰지 않는다 | O | 구현완료 · 변경 스펙작성중 |
| POST | /api/studies/{studyId}/applications | 스터디 신청 — 프로필 게이트, 계정 별명을 덮어쓰지 않는다 | O (프로필 완성) | 구현완료 · 변경 스펙작성중 |
| — | 회원 전용 API 전반 | 프로필 게이트 `403 PROFILE_REQUIRED` 와 예외 목록 | — | 스펙작성중 |

상태: `스펙작성중` → `스펙확정` → `구현중` → `구현완료`

---

## 데이터

**ACCOUNT**

| 컬럼 | 변경 | 형식 | 비고 |
|---|---|---|---|
| `REAL_NAME` | **추가** `VARCHAR(12) NULL` | 이름(실명) | NULL = 아직 안 받음(개편 전 가입자). 신규 가입부터는 항상 채워진다 |
| `JOB_TITLE` | 그대로 (VARCHAR 100) | 프리셋 코드 또는 직접 입력 원문(최대 10자) | 길이를 줄이지 않는다 — 데이터가 없어 줄일 이득이 없고, 상한은 검증기가 지킨다 |
| `COUNTRY_CODE` | 그대로 (CHAR 2) | ISO 3166-1 alpha-2 대문자 | |
| `CITY` | 그대로 (VARCHAR 100) | 그 국가 도시 목록의 **표준 영문 이름 전체** (`Seattle`, `Buenos Aires`, `Washington, D.C.`) | |
| `DISCORD_NICKNAME` | 그대로 (VARCHAR 100) · **의미 변경** | 서버 계산값 `이름/직군/지역` (최대 32자) | 아래 「서버 별명」. 프로필이 완성된 계정은 이 값만 들어간다 |
| `REGION_GROUP` | 그대로 | — | 이번에도 채우지 않는다 ([profile-edit](../profile-edit/spec.md) 「지역은 시간대에서 파생한다」) |

- 마이그레이션 하나: `V{다음 번호}__account_real_name.sql`. 쓰는 시점 beta 의 마지막은 V81 이다. `ALTER TABLE ACCOUNT ADD COLUMN REAL_NAME VARCHAR(12) NULL` 하나뿐이고 백필은 없다. 기존 회원 값은 보충 입력으로 받는다.
- **NULL 을 허용하는 이유**: 개편 전 가입자 행에 넣을 값이 없다. 「필수」는 DB 제약이 아니라 신규 온보딩 검증과 프로필 게이트가 지킨다.
- `ACCOUNT_CONSENT` 는 스키마를 바꾸지 않는다. `CONSENT_TYPE` 값만 둘 늘어난다(아래 「동의」).

## 검증 — 온보딩 · 보충 입력 · 프로필 수정 공통

세 API 가 **같은 검증기**를 쓴다. 한쪽만 규칙이 다르면 두 화면이 다른 말을 한다(profile-edit 의 닉네임 원칙과 같다).

| 필드 | 규칙 | 실패 |
|---|---|---|
| `realName` | trim 후 1~12자(코드 포인트 기준). `/` · 제어 문자(줄바꿈 포함, `\p{Cc}`) · 이모지(`\p{Extended_Pictographic}`) 금지. 저장은 trim 한 값 | `400 INVALID_INPUT` `realName: 사유` |
| `jobTitle` | 프리셋 코드 14개 중 하나(정확히 일치), **또는** 직접 입력: trim 후 1~10자, `/` · 제어 문자 · 이모지 금지. 저장은 trim 한 값 | `400 INVALID_INPUT` `jobTitle: 사유` |
| `countryCode` | 서버 지역 표(아래)에 있는 ISO alpha-2 코드. 대문자만 받는다 — 서버가 대소문자를 바꿔 주지 않는다 | `400 INVALID_INPUT` `countryCode: 사유` |
| `city` | **그 `countryCode` 의 도시 목록**에 있는 표준 영문 이름과 정확히 일치. 다른 나라 도시 · 한국어 이름 · 별칭(`LA`, `판교`)은 받지 않는다. 별칭 검색은 화면 기능이다 | `400 INVALID_INPUT` `city: 사유` |

- **직군 프리셋 코드 14개**: `SWE` · `BE` · `FE` · `MLE` · `DS` · `DE` · `DA` · `DevOps` · `HWE` · `PM` · `UX` · `QA` · `학생` · `취준`.
  - 서버에는 `JobPreset` enum(코드 → 한국어 · 영어 풀네임)으로 둔다.
  - 언어와 상관없이 같은 코드로 저장한다.
  - 직접 입력값이 우연히 코드와 같으면(`PM`) 프리셋으로 본다. 저장값이 같아서 구분할 이유가 없다.
- **`/` 를 막는 이유**: 서버 별명의 구분자다.
  - 직접 입력 직군 10자와 실명 12자는 별명 32자 상한에서 나온 숫자다(아래).
- **오류 메시지 형식**: 기존 `@Valid` 컨벤션 그대로다. 실패한 필드 전부를 `"필드명: 사유"` 로 콤마 join 한다. 오류 코드는 새로 만들지 않는다.
- **로그**: 응답 · 로그 · 에러 리포트에 `realName` 원문을 남기지 않는다. 필드명과 사유만 남긴다(crew-submit-application 의 별명 규칙과 같다).

### 지역 표 — 화면과 서버가 같은 파일을 읽는다

국가 247개 · 도시 448개 표가 지금은 Playground 에만 있다(`playground/src/proto/core/lib/profile-locations.ts` · `profile-fields.ts`). 서버도 이 표가 필요하다. 쓰는 곳은 세 군데다.

1. `city` 가 그 국가의 도시인지 검증
2. 서버 별명의 한국어 도시명
3. (참고) 국가 → 시간대 제안. 시간대 제안은 화면 기능이라 서버는 쓰지 않는다

**정본은 한 파일이다.** 시간대 라벨(`time-zone-labels.tsv` ↔ `time-zone-labels.json`)과 같은 방식으로 둔다.

- 정본: `backend/common/src/main/resources/com/studyclub/common/profile/profile-locations.tsv`
  - 열: `countryCode` · `cityEn` · `cityKo` · `timeZone` · `nicknameCity`(비면 `cityKo`)
- 화면용 사본: `frontend/packages/utils/src/profile-locations.json`
  - core-front 와 back-office-front 가 같이 쓴다. back-office 는 `국가/도시` 표시에 쓴다.
  - Playground 도 이 사본을 읽도록 옮긴다.
- 두 파일이 같은지는 테스트로 막는다. `TimeZoneLabelsTest` 와 `time-zones.test.ts` 처럼 양쪽에서 행 수와 해시를 비교한다.
- 도시를 더하는 일(#621 에서 하남 · 어바인 · 세인트루이스 · 빅토리아를 추가한 것처럼)은 정본 한 줄 + 사본 재생성이다.
- **표에서 도시를 빼면** 이미 그 도시로 저장한 회원은 다음 저장 때 400 을 맞는다. **빼지 않고 더하기만 한다.** 도시 이름을 바꿔야 하면 이전 이름을 데이터 이전으로 같이 옮긴다.

## 서버 별명 — `ACCOUNT.DISCORD_NICKNAME`

```
DISCORD_NICKNAME = realName + "/" + jobTitle + "/" + nicknameCity(countryCode, city)
```

- `nicknameCity` = 지역 표의 `nicknameCity`. 비어 있으면 한국어 도시명(`cityKo`)이다.
  - 예외 매핑은 #621 그대로다: `LK:Sri Jayawardenepura Kotte` → `코테`, `US:San Francisco` → `SF`, `US:Los Angeles` → `LA`, `US:Washington, D.C.` → `DC`.
- **상한 32자 보장**: 이름 12 + `/` 1 + 직군 10 + `/` 1 + 지역 8.
  - 표의 모든 도시가 `nicknameCity` 8자 이하인지 테스트로 막는다. #621 의 247개 국가 · 448개 도시 전수 검증을 서버 테스트로 옮긴다.
  - 직군 프리셋은 가장 긴 것이 `DevOps` 6자라 10자 안이다.
- **만드는 때**: 네 값이 모두 있는 계정에서 아래 셋 중 하나가 커밋될 때. 같은 트랜잭션에서 컬럼을 덮어쓴다.
  - 온보딩 완료
  - 보충 입력 저장
  - `PATCH /api/me` 에서 이름 · 직군 · 국가 · 도시 중 하나가 바뀔 때
- **디스코드 연동 여부와 상관없이 만든다.** 연동 전에도 값이 있어야 연동 직후 스쿼드가 바로 쓴다. 공개 범위는 연동해야 생긴다(디스코드 서버 · 같은 스터디 화면). 그래서 연동 전 값은 어디에도 보이지 않는다.
  - 스터디 화면은 명부 참여자만 그린다. 그리고 스터디 참여는 연동이 있어야 된다.
- `Account` 에 별명을 바꾸는 공개 메서드를 따로 두지 않는다.
  - `completeOnboarding` · `completeProfile` · `updateProfile` 이 네 값을 받으면서 안에서 별명을 같이 계산한다.
  - 지금의 `changeDiscordNickname(String)` 은 없앤다. 아래 두 경로가 더는 쓰지 않는다.

### 지금 이 컬럼을 덮어쓰는 두 경로

| 경로 | 지금 | 바뀐 뒤 | 이유 |
|---|---|---|---|
| 디스코드 연동 `POST /api/me/discord/link` | 서버에서 보이는 이름(`user.nickname()`)으로 덮어쓴다 | **덮어쓰지 않는다.** `DISCORD_ID` · `DISCORD_HANDLE` 만 쓴다 | 별명의 정본이 프로필로 바뀌었다. 연동할 때마다 디스코드 쪽 이름으로 덮으면 프로필에서 만든 값이 사라진다 |
| 스터디 신청 `POST /api/studies/{studyId}/applications` | 신청서 별명 칸 값으로 계정을 덮어쓴다 | **계정을 덮어쓰지 않는다.** 신청서 답(`FORM_ANSWER.discordNickname`)에는 제출한 값 그대로 남긴다 | 같은 컬럼을 두 화면이 서로 덮으면 다음 프로필 저장 때 신청에서 적은 값이 말없이 사라진다. 신청서 답은 그 시점 기록이라 남긴다 |

- **신청서 별명 칸의 기본값**: 지금처럼 `ACCOUNT.DISCORD_NICKNAME` 이고, 이제 계산값이다.
  - 칸을 계속 고칠 수 있게 둘지, 읽기 전용으로 바꿀지는 신청 PRD 가 정할 일이다 — [미확정](#미확정).
  - 어느 쪽이든 서버는 계정을 덮어쓰지 않는다.
- **개편 전 가입자의 기존 값**(신청 때 적은 별명)은 보충 입력이 끝날 때 계산값으로 바뀐다. 그 전까지는 그대로 둔다. 스터디 화면이 그 사이에도 지금처럼 이 값을 보여 준다.

## 동의

`ConsentType` 에 둘을 더한다. 문안과 버전은 지금처럼 코드에 두고 같은 PR 에서 함께 바꾼다([user-onboarding](../user-onboarding/spec.md) 「약관 문안·버전 관리」).

| 종류 | 이름 | 언제 받나 | 필수 |
|---|---|---|---|
| `PRIVACY_POLICY` | 개인정보 수집 · 이용 (**버전 올림**) | 신규 온보딩. 수집 항목에 이름 · 직군 · 거주 지역과 서버 별명 공개 범위가 들어간다 | 필수 |
| `PRIVACY_ADDITIONAL` | 개인정보 **추가** 수집 · 이용 | 기존 회원 보충 입력 | 필수 |
| `THIRD_PARTY_TRANSFER` | 개인정보 제3자 제공 및 국외 이전 (디스코드) | 디스코드 연결 직전 · 이미 연동한 회원의 보충 입력 | 연결하려면 필수 |

- **신규 가입자는 `PRIVACY_ADDITIONAL` 을 받지 않는다.** 올린 버전의 `PRIVACY_POLICY` 가 같은 항목을 이미 담는다.
- **보충 입력**: `PRIVACY_POLICY` 를 다시 받지 않는다. 「이미 완료한 기존 이용약관은 다시 묻지 않는다」(PRD)이고, 추가 항목만 `PRIVACY_ADDITIONAL` 로 받는다.
- **`THIRD_PARTY_TRANSFER` 는 연결마다 다시 확인하지 않는다.**
  - 현재 버전 행이 `AGREED=true` 로 있으면 연결 요청의 동의 값이 `true` 인지만 본다.
  - 화면은 연결 직전에 늘 체크박스를 보여 준다(PRD). 그래서 요청에는 항상 `true` 가 온다.
  - 행은 `UNIQUE(ACCOUNT_ID, CONSENT_TYPE, CONSENT_VERSION)` 이라 같은 버전이면 하나다. 다시 동의하면 `AGREED_AT` 만 새로 쓴다(마케팅 동의 변경과 같은 방식).
- 연결 해제 · 회원 탈퇴 때 동의 행을 지우지 않는다. 탈퇴는 계정과 함께 지워진다(user-leave).
  - 해제 뒤 다시 연결하면 위 규칙대로 다시 받는다.
- 버전 문자열은 법무 문안이 확정될 때 정한다 — [미확정](#미확정).

## 프로필 완성 판정과 게이트

- **판정**: `Account.isProfileCompleted()` = 온보딩 완료 + `REAL_NAME` · `JOB_TITLE` · `COUNTRY_CODE` · `CITY` 가 모두 공백이 아니다.
  - 판정은 이 메서드 하나다.
  - `GET /api/me` 의 `profileCompleted`, 게이트, 행사 상세의 `applyBlockedReason` 이 모두 이걸 부른다([판정은 서버가 내려준다](../../docs/backend-development-guide/api/endpoint-convention.md#판정은-서버가-내려준다)).
- **새 오류 코드**: `PROFILE_REQUIRED(403, "프로필을 완성해야 합니다.")`.
  - 프론트는 이 코드를 받으면 보충 입력 화면으로 보낸다. 쿼리와 해시를 포함한 원래 경로를 `next` 로 넘긴다.
  - `ONBOARDING_REQUIRED` 와 코드를 나누는 이유: 가는 화면이 다르다(온보딩 폼 vs 보충 입력).
  - 판정 순서는 온보딩 먼저, 프로필 다음이다.

### 가드

`@RequireOnboarding` 이 **기본으로 프로필도 본다.** 예외만 표시한다.

```java
@RequireOnboarding                              // 온보딩 + 프로필 완성 (기본)
@RequireOnboarding(allowIncompleteProfile = true) // 온보딩만 — 아래 예외 목록
```

- **막는 쪽을 기본으로 두는 이유**: PRD 의 규칙은 「사용자 사이트 회원 기능은 막고, 적어 둔 것만 예외」다.
  - 예외를 기본으로 두면 새 API 가 표시를 빠뜨렸을 때 말없이 열린다.
  - 막는 쪽이 기본이면 빠뜨렸을 때 막히고, 테스트에서 바로 드러난다.
- `OnboardingGuardInterceptor` 가 같은 계정 조회로 두 판정을 한다. 조회가 더 늘지 않는다.
- 메서드의 표시가 클래스의 표시보다 먼저다. `ParticipantHubController` 처럼 클래스에 붙은 경우 예외 메서드에만 `allowIncompleteProfile = true` 를 단다.
- **`@RequireAdmin`(백오피스 `/api/admin/**`)은 프로필을 보지 않는다.** 캡틴의 운영 업무가 막히지 않게 한다(PRD). 지금도 두 가드는 따로라 할 일은 「`@RequireAdmin` 에 프로필 판정을 넣지 않는다」뿐이다.

### 막는 곳 (프로필 완성 필요)

지금 `@RequireOnboarding` 이 붙은 회원 API 는 위 기본값 덕분에 자동으로 막힌다. 아래 「예외」에 있는 것만 표시를 바꾼다. **지금 가드가 없어서 새로 붙이는 곳**은 이렇다.

| API | 지금 | 바뀐 뒤 | 근거 |
|---|---|---|---|
| `POST /api/studies/{studyId}/applications` | 인증만 | `@RequireOnboarding` | 신규 스터디 신청은 보충 입력 후 (PRD · POL-0007) |
| `POST` · `PUT /{meetingId}` · `DELETE /api/studies/{studyId}/meetings` (회차 추가 · 수정 · 삭제) | 인증만 | `@RequireOnboarding` | 일정 편집은 보충 입력 후 (crew-joined-studies) |
| `PUT` · `DELETE /api/studies/{studyId}/meetings/{meetingId}/presenters/{slot}/me` (발표 신청 · 취소) | 인증만 | `@RequireOnboarding` | 발표 신청과 취소는 보충 입력 후 (crew-joined-studies) |
| `POST /api/studies/{studyId}/groups/{groupId}/notices` (반 공지 보내기) · `PUT …/rules` (반 규칙 저장) | 인증만 | `@RequireOnboarding` | 같은 이유 — 읽기 전용 조회만 예외다. 공지 작성 화면 값(`GET …/notices/compose`)과 보낸 기록(`GET …/notices`)은 가드 없음 그대로 |

행사 신청도 막는다. 행사 신청은 가드가 아니라 `ClubEventApplication` 판정으로 막는다.

- `ApplyBlockedReason` 에 `PROFILE_REQUIRED(ErrorCode.PROFILE_REQUIRED)` 를 `ONBOARDING_REQUIRED` 바로 다음 순서로 더한다.
- 그러면 행사 상세의 `applyBlockedReason` 과 신청 제출의 거절이 같은 값을 쓴다. 신규 신청과 재신청이 둘 다 이 판정을 지난다.

### 예외 (프로필 미완성도 허용)

| API | 표시 | 근거 (PRD 3장 「처리」) |
|---|---|---|
| `GET /api/me` · `GET /api/nicknames/availability` | 가드 없음 (그대로) | 본인 조회 |
| `POST /api/me/profile-completion` | `allowIncompleteProfile = true` | 보충 저장 자체 |
| `DELETE /api/me` (회원 탈퇴) | 가드 없음 (그대로) | 보충 전 탈퇴 허용 |
| `DELETE /api/me/discord/link` (연결 해제) | 가드 없음 (그대로) | 참여 중 스터디 없을 때 해제 허용. 참여 중 판정(409)은 그대로 |
| `GET /api/me/studies` · `GET /api/me/studies/{studyId}` (내 스터디룸 목록 · 상세) | `allowIncompleteProfile = true` | 기존 스터디 일정 읽기 전용 조회. 탈퇴 화면의 담당 스터디 확인도 이 API 다 |
| `GET /api/studies/{studyId}/meetings…` (회차 읽기) | 가드 없음 (그대로) | 기존 스터디 일정 조회. 참여 · 담당 검증은 그대로 |
| `GET /api/me/events` · `GET /api/events/{eventId}/registrations/me` · `DELETE /api/events/{eventId}/registrations/me` | `allowIncompleteProfile = true` | 기존 행사 내역 조회 · 참가 확정 후 입장 · 기한 내 취소. 기한 · 상태 검증은 그대로 |
| `GET /api/studies/{studyId}/applications/me` (내 신청 여부) | 가드 없음 (그대로) | 공개 상세 화면이 로그인 회원에게 그리는 값이다. 막으면 상세 조회가 깨진다 |
| 공개 조회(`/api/studies` · `/api/events` 목록 · 상세 · `/api/notices`) | 가드 없음 (그대로) | 공개 화면 |
| `/api/admin/**` | `@RequireAdmin` (그대로) | 백오피스 운영 콘솔 |

- **클럽 출석 판 `GET /api/me/studies/{studyId}/attendances` 는 예외가 아니다.** PRD 가 「첫 탭이 출석판인 클럽은 제외」로 정했다. 출석 저장(`POST`)도 막힌다.
- **위 표에 없는 회원 API 는 막힌다.** 예: 북마크 · 내 문의 작성 · 조회, 회고, 업로드, 프로필 사진, 마케팅 동의, `PATCH /api/me`, 캘린더 연동, 웹 알림.
  - 프로필 사진 · 마케팅 동의 · `PATCH /api/me` 는 마이페이지 기능이다. 미완성 회원은 마이페이지 대신 보충 입력 화면으로 가므로 막혀도 화면이 깨지지 않는다.
  - 내 문의 조회와 웹 알림처럼 「읽기」인데 막히는 것은 [미확정](#미확정)에 적었다.
- `POST /api/me/discord/link`(연결)는 지금처럼 가드가 없다. 온보딩에 연결 단계가 있어서 일부러 비워 둔 것이다(DSC-03). 이번에 바꾸지 않는다.

---

## POST /accounts/onboarding (변경)

### 기본 정보

- **Method**: POST
- **Path**: `/accounts/onboarding`
- **인증**: 필요 (온보딩 미완료 가능)
- **설명**: 신규 온보딩 완료. 기존 필드에 이름 · 직군 · 국가 · 도시를 더해 **한 트랜잭션**으로 저장한다. 서버 별명도 같이 만든다

### Request Body

```jsonc
{
  "age14Confirmed": true,
  "termsOfServiceAgreed": true,
  "privacyPolicyAgreed": true,     // 올린 버전으로 저장된다
  "marketingAgreed": false,
  "realName": "홍길동",             // 추가 · 필수
  "nickname": "gildong",
  "jobTitle": "BE",                // 추가 · 필수. 프리셋 코드 또는 직접 입력(최대 10자)
  "countryCode": "US",             // 추가 · 필수
  "city": "Seattle",               // 추가 · 필수. 표준 영문 이름
  "timeZone": "America/Los_Angeles"
}
```

### Response — 200

`AccountSelfView` (아래 「`GET /api/me`」와 같은 모양). 지금 응답 타입은 `AccountView` 이고, 이번에 `AccountSelfView` 로 바꾼다. 프론트는 가입 직후 세션 user 를 이 응답으로 덮는다. `AccountView` 에는 실명을 싣지 않으므로 응답 타입을 바꿔야 한다.

### 처리

- **멱등 순서는 그대로**: 이미 완료된 계정은 검증보다 먼저 확인해 현재 상태로 200 을 낸다.
  - 개편 전 가입자가 이 API 를 다시 불러도 네 값은 저장되지 않는다. 그 계정은 보충 입력 API 를 쓴다.
- **검증**: 위 「검증」표. 하나라도 실패하면 아무것도 저장하지 않는다(기존 규칙).
- **저장**: `Account.completeOnboarding(realName, nickname, jobTitle, countryCode, city, timeZone, now)` 가 상태 전이와 서버 별명 계산을 한 번에 한다.
- **이벤트**: `UserRegisteredEvent` 는 그대로 ACCOUNT 당 한 번이다. 페이로드는 바뀌지 않는다.

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 400 | INVALID_INPUT | 기존 조건 + `realName` · `jobTitle` · `countryCode` · `city` 형식 위반 |
| 401 | UNAUTHORIZED | 토큰 없음 · 만료 |
| 409 | CONFLICT | 닉네임 중복 (그대로) |

### 배포

**새 필드 넷이 모두 필수다.** 기존 다섯 필드만 보내는 화면의 요청은 400 이 된다. `age14Confirmed` 를 넣을 때처럼 프론트와 백엔드를 같이 배포하고, 누락값을 기본값으로 채우지 않는다.

## GET /api/me · 로그인 응답 `account` (변경)

`AccountSelfView` 에 다섯 칸을 더한다. 로그인 응답의 `account` 와 `PATCH /api/me` · 보충 입력 응답이 같은 모양이다.

```jsonc
{
  "id": 7,
  "email": "jin@gmail.com",
  "nickname": "jinjoong",
  // … 기존 칸 그대로 (picture · role · createdAt · timeZone · onboardingCompletedAt · discordNickname · discordLinked · discordHandle)
  "realName": "진중",
  "jobTitle": "SWE",
  "countryCode": "CA",
  "city": "Vancouver",
  "profileCompleted": true
}
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| realName | String | Y | 이름(실명). 개편 전 가입자는 보충 전까지 null | ACCOUNT.REAL_NAME |
| jobTitle | String | Y | 프리셋 코드 또는 직접 입력 원문. 풀네임 표시는 화면이 코드로 바꾼다 | ACCOUNT.JOB_TITLE |
| countryCode | String | Y | ISO alpha-2 | ACCOUNT.COUNTRY_CODE |
| city | String | Y | 표준 영문 도시 이름. 한국어 표시는 화면이 지역 표로 바꾼다 | ACCOUNT.CITY |
| profileCompleted | Boolean | N | 프로필 완성 여부. `false` 면 프론트가 보충 입력 화면으로 보낸다. 온보딩 미완료 계정도 `false` 다 | 계산: `Account.isProfileCompleted()` |
| discordNickname | String | Y | (기존 칸 · 의미 변경) 서버 계산 별명. 개편 전 가입자는 보충 전까지 예전 값 | ACCOUNT.DISCORD_NICKNAME |

- 본인 응답이라 실명을 그대로 싣는다.
- 계정 목록용 `AccountView` 에는 넷 다 싣지 않는다. 지금 `discordNickname` 을 싣지 않는 것과 같은 이유다(본인 칸만 `AccountSelfView`).

## PATCH /api/me (변경)

### 기본 정보

- **Method**: PATCH
- **Path**: `/api/me`
- **인증**: 필요 · 프로필 완성 필요 (`@RequireOnboarding` 기본값)
- **설명**: 마이페이지 내 정보 저장. 닉네임 · 시간대에 이름 · 직군 · 국가 · 도시가 더해진다. **여전히 부분 갱신은 없다** — 여섯 필드 모두 필수다([profile-edit](../profile-edit/spec.md) 「부분 갱신은 없다」)

### Request Body

```jsonc
{
  "nickname": "honggildong",
  "realName": "홍길동",
  "jobTitle": "PM",
  "countryCode": "KR",
  "city": "Seongnam",
  "timeZone": "Asia/Seoul"
}
```

### Response — 200

`AccountSelfView`. 이름 · 직군 · 국가 · 도시 중 하나라도 바뀌었으면 `discordNickname` 도 새 값이다.

### 처리

- 닉네임 본인 제외 중복 검사 · 시간대 검증은 그대로다. 네 값은 「검증」표를 따른다.
- `Account.updateProfile(nickname, realName, jobTitle, countryCode, city, timeZone)` 하나로 바꾼다. 서버 별명은 그 안에서 다시 계산한다.
  - 값이 그대로면 별명도 그대로다. 컬럼은 같은 값으로 덮인다.
- **국가 · 도시가 바뀌어도 시간대를 서버가 바꾸지 않는다.** 시간대 자동 제안은 화면 기능이고, 저장은 요청에 온 `timeZone` 이다(PRD 「시간대는 따로 수정 가능」).

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 400 | INVALID_INPUT | 여섯 필드 중 형식 위반 (실패한 필드 전부) |
| 401 | UNAUTHORIZED | 토큰 없음 · 만료 |
| 403 | ONBOARDING_REQUIRED | 온보딩 미완료 |
| 403 | PROFILE_REQUIRED | 프로필 미완성 — 보충 입력 API 를 쓴다 |
| 409 | CONFLICT | 다른 계정이 쓰는 닉네임 |

### 배포

`POST /accounts/onboarding` 과 같다. 새 필드 넷이 필수라 프론트와 같이 배포한다.

## POST /api/me/profile-completion (신규)

### 기본 정보

- **Method**: POST
- **Path**: `/api/me/profile-completion`
- **인증**: 필요 · 온보딩 완료 필요 · 프로필 미완성 허용 (`@RequireOnboarding(allowIncompleteProfile = true)`)
- **설명**: 개편 전 가입자의 강제 보충 입력. 이름 · 직군 · 국가 · 도시와 추가 동의를 **한 트랜잭션**으로 저장하고 서버 별명을 만든다

### Request Body

```jsonc
{
  "realName": "홍길동",                // 필수
  "jobTitle": "SWE",                  // 필수
  "countryCode": "KR",                // 필수
  "city": "Seoul",                    // 필수
  "additionalPrivacyAgreed": true,    // 필수. true 만 허용
  "thirdPartyTransferAgreed": true    // 디스코드 연동 회원은 필수(true 만 허용). 미연동 회원은 보내지 않는다 — 보내도 무시
}
```

- **닉네임 · 시간대는 받지 않는다.** PRD: 이미 정한 값은 다시 묻지 않고, 기존 시간대도 바꾸지 않는다.
- **화면이 넷을 다 보낸다.** 이미 저장된 항목은 미리 채워서 보낸다(PRD 「저장된 항목은 유지」). 서버는 부분 갱신을 하지 않는다.
- **`thirdPartyTransferAgreed` 의 필수 여부는 서버가 정한다.** 요청 시점의 `Account.isDiscordLinked()` 로 판정한다. 화면이 연동 여부를 잘못 알고 있어도 서버 판정이 이긴다.

### Response — 200

`AccountSelfView`. `profileCompleted=true`, `discordNickname` 이 계산값이다.

### 처리

1. 계정 행을 쓰기 잠금으로 읽는다. 연동 여부 판정과 동의 행 생성이 연결 · 해제와 겹치지 않게 하려는 것이다. 디스코드 연결 해제도 계정 행을 잠근다.
2. **이미 완성된 계정이면** 검증보다 먼저 확인하고, 요청을 무시한 채 현재 상태로 200 을 낸다(온보딩과 같은 멱등 순서).
   - 두 탭에서 동시에 눌러도 한쪽만 저장한다.
   - 완성된 회원이 값을 고치는 길은 `PATCH /api/me` 하나다.
3. 「검증」표 + 동의 검증. 하나라도 실패하면 아무것도 저장하지 않는다.
4. `Account.completeProfile(realName, jobTitle, countryCode, city)` 로 네 값을 쓰고 서버 별명을 계산한다.
5. `ACCOUNT_CONSENT` 에 `PRIVACY_ADDITIONAL` 을 쓴다. 연동 회원이면 `THIRD_PARTY_TRANSFER` 도 쓴다.
   - 현재 버전 행이 있으면 `AGREED` · `AGREED_AT` 만 덮어쓴다(마케팅 동의와 같은 방식).
- **이벤트는 내지 않는다.** 가입 이벤트(`UserRegisteredEvent`)는 이미 나갔다.
  - 스쿼드가 별명 변경을 알아야 하는지는 [미확정](#미확정)에 적었다.

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 400 | INVALID_INPUT | 네 값 형식 위반, `additionalPrivacyAgreed` 가 true 아님, 연동 회원인데 `thirdPartyTransferAgreed` 가 true 아님 |
| 401 | UNAUTHORIZED | 토큰 없음 · 만료 |
| 403 | ONBOARDING_REQUIRED | 온보딩 미완료 — 온보딩 폼이 먼저다 |

### 경로를 따로 두는 이유

PRD 는 「`PATCH /api/me` 또는 전용 보충 저장 API」로 열어 뒀다. 전용 API 로 정한다.

- **받는 값이 다르다.**
  - 보충은 닉네임 · 시간대를 받지 않고 동의를 받는다.
  - `PATCH /api/me` 는 여섯 필드가 모두 필수이고 동의를 받지 않는다.
  - 한 API 에 두면 「동의가 있을 때만 필수」 같은 분기가 생긴다.
- **한 번만 일어나는 전이다.** 온보딩과 같다(미완성 → 완성, 멱등). 온보딩 완료가 `PATCH` 가 아니라 `POST /accounts/onboarding` 인 것과 같은 이유다.
- **게이트 예외 범위가 좁아진다.** `PATCH /api/me` 를 예외로 풀면, 미완성 회원이 보충 화면을 건너뛰고 닉네임만 바꾸는 길이 열린다.

## POST /api/me/discord/link (변경)

### Request Body

```jsonc
{
  "code": "…",                       // 기존
  "thirdPartyTransferAgreed": true   // 추가 · 필수. true 만 허용
}
```

- PRD: 연결 직전(가입 후 연결 · 스터디 신청 게이트 · 마이페이지 연결 모달)에 「[필수] 개인정보 제3자 제공 및 국외 이전 동의」를 받는다. 체크해야 연결 버튼이 눌린다.
  - 화면만 막으면 API 로는 동의 없이 연결된다. 그래서 서버도 받는다.
- **저장 위치**: 연결에 성공한 트랜잭션에서 `THIRD_PARTY_TRANSFER` 행을 쓴다(「동의」 규칙).
  - 디스코드 쪽 오류 · `409 CONFLICT` · `409 DISCORD_UNLINK_BLOCKED` 로 실패하면 동의 행도 남기지 않는다. 연결 상태는 성공한 뒤에만 바꾼다는 PRD 원칙과 같다.
- **서버 별명을 덮어쓰지 않는다** (위 「지금 이 컬럼을 덮어쓰는 두 경로」).

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 400 | INVALID_INPUT | 기존 조건 + `thirdPartyTransferAgreed` 가 true 아님 · 누락 |

**배포**: 새 필드가 필수라 기존 화면의 연결 요청이 400 이 된다. core-front(가입 후 연결 · 신청 게이트 · 마이페이지)와 같이 배포한다.

## POST /api/studies/{studyId}/applications (변경)

- `@RequireOnboarding` 을 붙인다. 프로필 미완성이면 `403 PROFILE_REQUIRED`, 온보딩 미완료면 `403 ONBOARDING_REQUIRED` 다.
  - 지금은 온보딩 판정이 따로 없다. 신청 버튼 앞의 로그인 · 온보딩 화면 가드만 믿고 있다.
- 신청서 별명 답은 `FORM_ANSWER` 에만 저장한다. `account.changeDiscordNickname(...)` 줄을 없앤다.
- 별명 칸 검증(1~100자)과 나머지 검사 순서는 그대로다.

---

## 프론트엔드 사용처

| 화면 | 쓰는 것 |
|---|---|
| core-front `/onboarding` | 이름 · 직군 · 국가 → 도시 2단 검색 · 시간대 자동 제안 → `POST /accounts/onboarding` |
| core-front 보충 입력 (`/onboarding` 의 보충 단계 — 경로는 FE PR 이 정한다) | `GET /api/me` 로 미리 채움 → `POST /api/me/profile-completion`. 연동 여부(`discordLinked`)로 동의 1개 / 2개를 나눈다 |
| core-front 전역 | `profileCompleted=false` 또는 `403 PROFILE_REQUIRED` → 보충 입력 화면으로 이동(`next` 에 원래 경로 · 쿼리 · 해시). 예외 화면(내 스터디룸 · 일정 읽기 · 내 행사 · 탈퇴)은 상단에 프로필 완성 안내 줄을 그린다 |
| core-front `/my` 내 정보 | 네 값 조회 · 수정 → `PATCH /api/me`. 직군은 코드 → 풀네임, 지역은 `국가/도시` 한국어로 표시(지역 표 사본) |
| core-front 디스코드 연결 (가입 후 · 신청 게이트 · 마이페이지) | 동의 체크 → `POST /api/me/discord/link { code, thirdPartyTransferAgreed: true }` |
| back-office-front 회원 목록 · 상세 | `국가/도시` 표시에 같은 지역 표 사본을 쓴다 (유저 상세 스펙 #620) |

## 테스트

| 영역 | 케이스 | 기대 |
|---|---|---|
| 검증 | 이름 13자 · `/` 포함 · 줄바꿈 · 이모지 · 공백만 | 400 `realName: …` |
| | 직군 `BE` / `백엔드` / 직접 입력 11자 / `/` 포함 | 200 / 200(직접 입력) / 400 / 400 |
| | 국가 `us`(소문자) · `ZZ` | 400 |
| | `KR` + `Seattle` · `US` + `시애틀` · `US` + `LA` | 400 (다른 나라 도시 · 한국어 · 별칭) |
| | `US` + `Washington, D.C.` | 200 |
| 서버 별명 | 이름 12 · 직군 10 · `LK`+`Sri Jayawardenepura Kotte` | `…/…/코테`, 32자 |
| | 지역 표 전체 | 모든 도시 `nicknameCity` ≤ 8자 (전수) |
| | `US`+`San Francisco` | 지역 `SF` |
| | `PATCH /api/me` 로 도시만 변경 | `discordNickname` 지역만 바뀜 |
| | `PATCH /api/me` 로 닉네임 · 시간대만 변경 | `discordNickname` 그대로 |
| 덮어쓰기 정리 | 프로필 완성 회원이 디스코드 연동 | `DISCORD_NICKNAME` 그대로, 핸들만 갱신 |
| | 스터디 신청서 별명 칸에 다른 값 제출 | `FORM_ANSWER` 에 제출값, 계정 별명 그대로 |
| 온보딩 | 새 필드 누락 | 400, 아무것도 저장 안 됨 · 이벤트 없음 |
| | 이미 완료된 계정이 네 값을 담아 재호출 | 200 현재 상태, 네 값 저장 안 됨 |
| | 성공 | `PRIVACY_POLICY` 새 버전 행, `PRIVACY_ADDITIONAL` 행 없음 |
| 보충 입력 | 미연동 회원 · `thirdPartyTransferAgreed` 없음 | 200, `PRIVACY_ADDITIONAL` 1행 |
| | 연동 회원 · `thirdPartyTransferAgreed` 없음 / false | 400 |
| | 연동 회원 · 둘 다 true | 200, 동의 2행, `profileCompleted=true` |
| | 이미 완성된 계정이 다른 값으로 호출 | 200 현재 상태, 값 안 바뀜 |
| | 온보딩 미완료 계정 | 403 `ONBOARDING_REQUIRED` |
| | 동시에 두 번 | 한 번만 저장, 동의 행 중복 없음 |
| 게이트 | 미완성 회원: 스터디 신청 · 행사 신청 · 북마크 · 회고 쓰기 · 회차 쓰기 · 발표 신청 · 반 공지 보내기 · 클럽 출석 판 | 403 `PROFILE_REQUIRED` |
| | 미완성 회원: `GET /api/me` · 보충 저장 · 탈퇴 · 연결 해제 · 내 스터디룸 · 회차 읽기 · 내 행사 · 내 신청서 조회 · 기한 내 취소 · 내 신청 여부 | 허용 (기존 검증 그대로) |
| | 미완성 캡틴: `/api/admin/**` | 허용 |
| | 행사 상세 (미완성 회원) | `applyBlockedReason=PROFILE_REQUIRED` |
| | 온보딩 미완료 회원이 막힌 API 호출 | 403 `ONBOARDING_REQUIRED` (프로필보다 먼저) |
| 디스코드 연결 | `thirdPartyTransferAgreed` 누락 | 400, 연결 · 동의 행 없음 |
| | 성공 | `THIRD_PARTY_TRANSFER` 행, 같은 버전 재연결이면 `AGREED_AT` 만 갱신 |
| | 참여 중 다른 계정으로 갈아타기 (409) | 동의 행 남지 않음 |
| 지역 표 | 백엔드 tsv ↔ utils json | 행 수 · 해시 일치 |

## 구현 순서 제안

1. 지역 표 정본(tsv) + 사본(json) + 동기화 테스트. Playground 가 사본을 읽게 옮긴다.
2. 마이그레이션(`REAL_NAME`) · `JobPreset` · 검증기(`@ValidRealName` · `@ValidJobTitle` · 국가 · 도시 교차 검증) · `Account` 메서드와 서버 별명 계산.
3. `AccountSelfView` 확장 · `POST /accounts/onboarding` · `PATCH /api/me`.
4. `PROFILE_REQUIRED` · 가드 기본값 변경 · 예외 표시 · 가드 없던 쓰기 API 에 가드 추가 · `ApplyBlockedReason`.
5. `ConsentType` 둘 · `POST /api/me/profile-completion` · 디스코드 연결 동의 필드 · 덮어쓰기 두 곳 정리.
6. FE(core-front 온보딩 · 보충 입력 · 마이페이지 · 연결 동의) — 3 · 5 와 **같이 배포**한다. 필수 필드가 늘어서 따로 나가면 400 이 난다.

배포 선행 조건(PRD): 개인정보 처리방침 수집 항목 개정과 공지가 같이 나가야 한다.

## 미확정

- [NEEDS CLARIFICATION] **동의 버전 문자열** — `PRIVACY_POLICY` 를 몇으로 올릴지(`1.1` / `2.0`), `PRIVACY_ADDITIONAL` · `THIRD_PARTY_TRANSFER` 첫 버전. 법무 문안이 확정될 때 정한다.
- [NEEDS CLARIFICATION] **신청서 별명 칸** — 계정 별명이 계산값이 되면 신청서 칸을 계속 고칠 수 있게 둘지, 읽기 전용으로 바꿀지. crew-submit-application PRD 는 아직 「기본값 = 계정 별명, 고칠 수 있음」이다. 이 스펙은 어느 쪽이든 계정을 덮어쓰지 않는다.
- [NEEDS CLARIFICATION] **보충 전에 막히는 읽기** — 내 문의 목록 · 상세, 웹 알림(`/api/me/notifications`, BE 구현 전)은 PRD 예외 목록에 없어서 막힌다. 의도인지 확인이 필요하다. 예외로 두려면 표에 한 줄 더하면 된다.
- [NEEDS CLARIFICATION] **스쿼드가 별명 변경을 아는 방법** — 지금은 컬럼을 읽기만 한다. 바뀐 즉시 디스코드에 반영하려면 도메인 이벤트(`AccountDiscordNicknameChanged`, 커밋 후)가 필요할 수 있다. 스쿼드 쪽 방식에 맞춘다.
- [NEEDS CLARIFICATION] **영문 화면의 서버 별명** — 별명의 지역은 언어와 상관없이 한국어 도시명이다(#621). 영어권 회원도 디스코드에서 한국어 지역명을 보게 된다. #621 이 정한 대로 두되, 기획 확인이 필요하다.

## 결정 기록

| 날짜 | 결정 | 이유 |
|---|---|---|
| 2026-12-17 | 보충 입력은 전용 `POST /api/me/profile-completion` | 받는 값(동의 있음 · 닉네임 · 시간대 없음)과 성격(한 번의 전이)이 `PATCH /api/me` 와 다르다. `PATCH` 를 게이트 예외로 풀지 않아도 된다 |
| 2026-12-17 | 게이트는 `@RequireOnboarding` 이 기본으로 프로필도 보고, 예외만 `allowIncompleteProfile = true` | PRD 가 「막고, 적어 둔 것만 예외」다. 표시를 빠뜨렸을 때 열리는 것보다 막히는 게 안전하다 |
| 2026-12-17 | `DISCORD_NICKNAME` 은 서버 계산값만. 연동 · 신청이 덮어쓰지 않는다 | 같은 컬럼을 세 경로가 덮으면 마지막에 쓴 쪽이 이긴다. #621 이 정본을 프로필로 정했다 |
| 2026-12-17 | `REAL_NAME` 은 NULL 허용, 백필 없음 | 개편 전 가입자 값이 없다. 필수는 온보딩 검증과 게이트가 지킨다 |
| 2026-12-17 | 지역 표 정본은 백엔드 tsv 하나, 화면은 생성된 json | 검증과 별명 계산이 서버에서 일어난다. 시간대 라벨과 같은 방식이라 동기화 테스트도 같은 모양이다 |
| 2026-12-17 | 도시 · 국가로 시간대를 서버가 바꾸지 않는다 | 시간대 자동 제안은 화면 기능이고, 회원이 따로 고칠 수 있다(PRD) |

## 한계 / 후속

- **디스코드 서버 별명 실제 반영** — 스쿼드 담당. 연동 해제 · 탈퇴 뒤 디스코드에 남은 별명은 자동으로 지우지 않는다(POL-0007 · crew-leave 고지).
- **[user-onboarding](../user-onboarding/spec.md) 의 「실명을 갖지 않는다」 문장** — 이 PR 에서 이 스펙을 가리키도록 고쳤다.
- **백오피스 실명 노출** — 유저 상세 스펙(#620)이 `realName` 을 `ACCOUNT.REAL_NAME` 에서 채운다. 마스킹 · 열람 감사 로그는 없다(POL-0007).
- **NFC 정규화** — 이름 · 직군 직접 입력도 닉네임처럼 정규화하지 않는다. trim 만 한다.
