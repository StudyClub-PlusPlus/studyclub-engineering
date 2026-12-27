# profile-fields API Spec — 이름 · 직군 · 거주 지역 필수 입력, 기존 회원 보충 입력

> ERD: [ACCOUNT](../../docs/erd/ACCOUNT.md) · ACCOUNT_CONSENT — 바뀌는 컬럼은 아래 「데이터」
> 정책: [POL-0007 회원 데이터와 탈퇴](../../01-planning/_registry/policies/POL-0007-account-data.md) · [POL-0005 닉네임](../../01-planning/_registry/policies/POL-0005-nickname.md) · [POL-0006 시간대](../../01-planning/_registry/policies/POL-0006-timezone.md)
> 생성일: 2026-12-17 · 갱신: 2026-12-18 — 리뷰 반영(별명 노출 · 디스코드 연결 가드 · 보충 전 허용 범위 · 프론트엔드 연동 규칙 · 지역 표 보존) · 2026-12-19 — 2차 리뷰 반영(동의 시각 규칙 · 32자 예시 · 동의 버전 확정 · 프로필 사진 응답 · 행사 신청 가드) · 근거 PR: #621 (기획 · Playground, 2026-12-14 머지)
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
- **`DISCORD_NICKNAME`(VARCHAR 100)** 을 두 경로가 변경한다.
  - 디스코드 연동(`AccountDiscordLinkService`): 디스코드 서버에서 보이는 이름으로 덮어쓴다.
  - 스터디 신청 제출(`StudyApplicationService`): 계정 별명이 없거나 공백일 때만 신청서 별명으로 채운다.
- **동의 종류**: #681이 반영된 beta의 `ConsentType`은 `TERMS_OF_SERVICE` 1.0, `PRIVACY_POLICY` 2.0, `MARKETING` 1.0이다. 이번 개편에서도 `PRIVACY_POLICY` 2.0을 유지한다.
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
| POST | /api/me/discord/link | 디스코드 연결 — `@RequireOnboarding`(프로필 완성) · `thirdPartyTransferAgreed` 필수 추가, 서버 별명을 덮어쓰지 않는다 | O (프로필 완성) | 구현완료 · 변경 스펙작성중 |
| POST | /api/studies/{studyId}/applications | 스터디 신청 — 프로필 게이트, 이미 있는 계정 별명은 덮어쓰지 않고, 없으면 제출값을 저장한다 | O (프로필 완성) | 구현완료 · 변경 스펙작성중 |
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

- 마이그레이션 하나: `V{다음 번호}__account_real_name.sql`. 쓰는 시점 develop 의 마지막은 V82(`create_web_notification`)라 이 마이그레이션은 V83 이다. `ALTER TABLE ACCOUNT ADD COLUMN REAL_NAME VARCHAR(12) NULL` 하나뿐이고 백필은 없다. 기존 회원 값은 보충 입력으로 받는다.
- **NULL 을 허용하는 이유**: 개편 전 가입자 행에 넣을 값이 없다. 「필수」는 DB 제약이 아니라 신규 온보딩 검증과 프로필 게이트가 지킨다.
- `ACCOUNT_CONSENT` 는 스키마를 바꾸지 않는다. `CONSENT_TYPE` 값만 둘 늘어난다(아래 「동의」).

## 검증 — 온보딩 · 보충 입력 · 프로필 수정 공통

세 API 가 **같은 검증기**를 쓴다. 한쪽만 규칙이 다르면 두 화면이 다른 말을 한다(profile-edit 의 닉네임 원칙과 같다).

| 필드 | 규칙 | 실패 |
|---|---|---|
| `realName` | trim 후 1~12자(코드 포인트 기준). `/` · 제어 문자(줄바꿈 포함, `\p{Cc}`) · 이모지(`\p{Extended_Pictographic}`) 금지. **제어 문자는 trim 하기 전 원문에서 먼저 본다**(「홍길동\n」 · 「\t백엔드」 도 거절 — 정리한 값만 보면 앞뒤 줄바꿈이 사라져 통과한다). 길이 검사와 저장은 trim 한 값 | `400 INVALID_INPUT` `realName: 사유` |
| `jobTitle` | 프리셋 코드 14개 중 하나(정확히 일치), **또는** 직접 입력: trim 후 1~10자, `/` · 제어 문자 · 이모지 금지. 제어 문자는 `realName` 과 같이 trim 전 원문에서 먼저 본다(프리셋 코드 뒤 「BE\n」 도 거절). 저장은 trim 한 값 | `400 INVALID_INPUT` `jobTitle: 사유` |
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

국가 · 지역 247개, 도시 449개(`(국가 코드, 영문 도시명)` 조합 기준, 2026-12-18 beta) 표가 지금은 Playground 에만 있다(`playground/src/proto/core/lib/profile-locations.ts` · `profile-fields.ts`). 숫자는 표가 정본이고, 이 문서의 숫자는 참고용이다. 서버도 이 표가 필요하다. 쓰는 곳은 세 군데다.

1. `city` 가 그 국가의 도시인지 검증
2. 서버 별명의 한국어 도시명
3. (참고) 국가 → 시간대 제안, 기존 시간대 → 국가 제안. 시간대 제안은 화면 기능이라 서버는 쓰지 않는다

Playground 표에는 도시마다 붙은 시간대 말고도 국가별 시간대 정보가 두 가지 더 있다. 화면의 시간대 제안이 이 둘에 기대고 있으므로 **옮길 때 둘 다 보존한다.**

- `otherZones`: 도시 선택지에는 없지만 그 국가에 속한 시간대다(아르헨티나 `America/Argentina/Jujuy` 등). 국가가 단일 시간대인지 복수 시간대인지는 「도시 시간대 + `otherZones`」의 서로 다른 개수로 정한다. 이것이 빠지면 뉴질랜드 등에서 제안 시점(국가 선택 즉시 / 도시 선택 시)이 달라진다.
- `aliases`: 예전 IANA ID 다(`Canada/Eastern`, `America/Buenos_Aires` 등). 기존 회원의 저장된 시간대로 국가를 제안할 때 쓴다(보충 입력 「국가가 없으면 기존 시간대로 국가만 제안」). 이것이 빠지면 `Canada/Eastern` → `CA` 같은 매핑이 사라진다.

**정본은 두 파일이고, 화면용 사본은 하나다.** 시간대 라벨(`time-zone-labels.tsv` ↔ `time-zone-labels.json`)과 같은 방식으로 둔다.

- 정본 1 — 도시: `backend/common/src/main/resources/com/studyclub/common/profile/profile-cities.tsv`
  - 열: `countryCode` · `cityEn` · `cityKo` · `timeZone` · `nicknameCity`(비면 `cityKo`)
  - 키는 `(countryCode, cityEn)` 이다. 이름이 같은 다른 나라 도시가 있으므로 `cityEn` 하나로는 행을 찾지 않는다.
- 정본 2 — 국가별 추가 시간대: `backend/common/src/main/resources/com/studyclub/common/profile/profile-country-zones.tsv`
  - 열: `countryCode` · `timeZone` · `kind`(`OTHER` = Playground `otherZones`, `ALIAS` = Playground `aliases`)
  - 서버 검증과 별명은 이 파일을 쓰지 않는다. 화면 사본을 만드는 재료이고, 정본을 한 곳에 모으려고 백엔드에 둔다.
- 화면용 사본: `frontend/packages/utils/src/profile-locations.json` — 국가 코드별 `{ cities, otherZones, aliases }`. 지금 Playground `PROFILE_LOCATIONS` 와 같은 모양이다.
  - core-front 와 back-office-front 가 같이 쓴다. back-office 는 `국가/도시` 표시에 쓴다.
  - Playground 도 이 사본을 읽도록 옮긴다.
- 세 파일이 같은지는 테스트로 막는다. `TimeZoneLabelsTest` 와 `time-zones.test.ts` 처럼 양쪽에서 행 수와 해시를 비교한다. 옮긴 뒤 Playground 의 시간대 제안 테스트(`profile-fields.test.ts`)가 그대로 통과해야 한다.
- 도시를 더하는 일(#621 에서 하남 · 어바인 · 세인트루이스 · 빅토리아를 추가한 것처럼)은 정본 한 줄 + 사본 재생성이다.
- **표에서 도시를 빼면** 이미 그 도시로 저장한 회원은 다음 저장 때 400 을 맞는다. **빼지 않고 더하기만 한다.** 도시 이름을 바꿔야 하면 이전 이름을 데이터 이전으로 같이 옮긴다. 이전도 `(countryCode, cityEn)` 기준으로 찾는다 — 영문 이름만으로 찾으면 같은 이름의 다른 나라 도시까지 바뀐다.

## 서버 별명 — `ACCOUNT.DISCORD_NICKNAME`

```
DISCORD_NICKNAME = realName + "/" + jobTitle + "/" + nicknameCity(countryCode, city)
```

- `nicknameCity` = 지역 표의 `nicknameCity`. 비어 있으면 한국어 도시명(`cityKo`)이다.
  - 예외 매핑은 #621 그대로다: `LK:Sri Jayawardenepura Kotte` → `코테`, `US:San Francisco` → `SF`, `US:Los Angeles` → `LA`, `US:Washington, D.C.` → `DC`.
- **상한 32자 보장**: 이름 12 + `/` 1 + 직군 10 + `/` 1 + 지역 8.
  - 표의 모든 도시가 `nicknameCity` 8자 이하인지 테스트로 막는다. #621 의 전수 검증(국가 · 지역 247개, 도시 449개)을 서버 테스트로 옮긴다.
- **화면 언어와 상관없이 같은 별명이다.** 지역은 언제나 한국어 도시명(예외 매핑 `SF` · `LA` · `DC` · `코테` 포함)이다. 영어 화면 회원도 같다(#621 결정, 2026-12-18 리뷰 확인). 도시 저장값(`CITY`)은 표준 영문명이라 별명과 따로 간다.
  - 직군 프리셋은 가장 긴 것이 `DevOps` 6자라 10자 안이다.
- **만드는 때**: 네 값이 모두 있는 계정에서 아래 셋 중 하나가 커밋될 때. 같은 트랜잭션에서 컬럼을 덮어쓴다.
  - 온보딩 완료
  - 보충 입력 저장
  - `PATCH /api/me` 에서 이름 · 직군 · 국가 · 도시 중 하나가 바뀔 때
- **디스코드 연동 여부와 상관없이 만든다.** 연동 전에도 값이 있어야 연동 직후 스쿼드가 바로 쓴다.
- **보여 주는 것은 연동한 회원만이다.** 공개 범위는 연동해야 생긴다(POL-0007 「디스코드 연동 시」). 그런데 연동하지 않은 회원도 스터디 명부에는 남아 있을 수 있다.
  - 예: 기존 회원이 스터디를 완주한 뒤 디스코드 연결을 해제했다(완주 뒤에는 해제가 된다). 그 뒤 보충 입력을 마치면, 미연동인데도 `DISCORD_NICKNAME` 에 실명 · 직군 · 도시가 새로 들어간다.
  - 지금 출석부(`AttendanceService`)와 일정(`StudyMeetingService`)은 연동 여부를 보지 않고, 값만 있으면 별명을 내려준다. 그대로 두면 지난 스터디의 다른 참여자에게 새로 입력한 실명이 보인다.
  - 그래서 사용자 사이트 스터디 화면이 별명을 내려줄 때는 `Account.visibleDiscordNickname()` 을 쓴다. 연동했으면(`isDiscordLinked()`) `DISCORD_NICKNAME`, 아니면 null 이다. 그 칸이 null 일 때는 지금처럼 닉네임으로 대신 그린다.
  - 고칠 곳: `AttendanceService`(출석부 명부) · `StudyMeetingService`(일정 · 발표자 · 네비게이터). 별명을 내려주는 사용자 사이트 응답이 더 생기면 같은 메서드를 쓴다.
  - **참여를 중단한 사람의 별명은 사용자 사이트 출석부에서 비운다.** 동의 문구상 이름 · 직군 · 도시는 참여 중이거나 완주한 스터디 화면에 보이는 범위다. `includeWithdrawn=true` 로 중단자 행을 함께 내려줘도 그 행의 `discordNickname` 은 null 이고(중단 기록 행 · 닉네임 · 상태는 그대로), 참여 중(`ACTIVE`) · 완주(`COMPLETED`) 행만 값을 싣는다(2026-12-24 리뷰). 운영진용 명단(`/api/admin/**`)은 기존 정책대로 내려준다.
  - 일정(`StudyMeetingService`)은 발표자 후보를 참여 중(`ACTIVE`)으로만 거르고 발표자 표시에는 별명을 싣지 않아 중단자의 별명이 내려가지 않는다(코드 확인 2026-12-24).
  - 다시 연동하면 바로 최신 별명이 보인다. 컬럼에는 언제나 최신 계산값이 있고, 보이는지 여부만 연동으로 정하기 때문이다.
  - 본인 응답(`GET /api/me` 의 `discordNickname`)은 연동과 상관없이 값을 그대로 싣는다. 본인 정보다.
  - 백오피스 참여 명단(`AdminStudyParticipantQueryService`)은 바꾸지 않는다. 캡틴 운영 콘솔은 실명도 보이는 지면이다(POL-0007).
- `Account` 에 별명을 바꾸는 공개 메서드를 따로 두지 않는다.
  - `completeOnboarding` · `completeProfile` · `updateProfile` 이 네 값을 받으면서 안에서 별명을 같이 계산한다.
  - 지금의 `changeDiscordNickname(String)` 은 없앤다. 아래 두 경로가 더는 쓰지 않는다.

### 지금 이 컬럼을 덮어쓰는 두 경로

| 경로 | 지금 | 바뀐 뒤 | 이유 |
|---|---|---|---|
| 디스코드 연동 `POST /api/me/discord/link` | 서버에서 보이는 이름(`user.nickname()`)으로 덮어쓴다 | **덮어쓰지 않는다.** `DISCORD_ID` · `DISCORD_HANDLE` 만 쓴다 | 별명의 정본이 프로필로 바뀌었다. 연동할 때마다 디스코드 쪽 이름으로 덮으면 프로필에서 만든 값이 사라진다 |
| 스터디 신청 `POST /api/studies/{studyId}/applications` | 신청서 별명 칸 값으로 계정을 덮어쓴다 | **이미 있는 계정 별명은 덮어쓰지 않는다. 없으면(NULL·빈 값) 제출한 값을 저장한다**(2026-12-24). 신청서 답(`FORM_ANSWER.discordNickname`)에는 제출한 값 그대로 남긴다 | 같은 컬럼을 두 화면이 서로 덮으면 다음 프로필 저장 때 신청에서 적은 값이 말없이 사라진다. 신청서 답은 그 시점 기록이라 남긴다 |

- **신청서 별명 칸은 이번 작업에서 그대로 둔다.** 기본값은 지금처럼 `ACCOUNT.DISCORD_NICKNAME` 이고, 이제 계산값이다. 칸을 고쳐 제출해도 신청은 지금처럼 된다. 서버는 이미 있는 계정 별명을 덮어쓰지 않고, 없을 때만 제출한 값을 저장한다. 그 값은 다음 프로필 저장 때 계산값으로 바뀐다.
  - 별명이 프로필로 자동 생성되므로, 나중에 신청서에서 별명 항목 자체를 빼는 방향이다(2026-12-18 리뷰). 스터디 스쿼드 담당이라 이번 개발이 끝난 뒤 따로 요청한다.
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
  - 행은 `UNIQUE(ACCOUNT_ID, CONSENT_TYPE, CONSENT_VERSION)` 이라 같은 버전이면 하나다. 같은 버전에 다시 동의하고 재연결에 성공하면 `AGREED_AT` 을 그 시각으로 새로 쓴다.
  - 마케팅 동의와는 다르다. 마케팅 동의는 값이 지금과 같으면 기존 시각을 그대로 둔다([profile-edit](../profile-edit/spec.md)). 디스코드 동의는 연결할 때마다 새로 받은 동의이므로 시각을 갱신한다.
- 연결 해제 · 회원 탈퇴 때 동의 행을 지우지 않는다. 탈퇴는 계정과 함께 지워진다(user-leave).
  - 해제 뒤 다시 연결하면 위 규칙대로 다시 받는다.
- **버전 확정**(2026-12-19 리뷰): 수집 정보와 공개 범위가 크게 바뀌므로 `PRIVACY_POLICY` 는 `2.0` 으로 올린다. 새로 생기는 `PRIVACY_ADDITIONAL` · `THIRD_PARTY_TRANSFER` 는 `1.0` 으로 시작한다.
- **이용약관 버전**(PR #657 리뷰): 이용약관 제6조(회원정보의 변경)가 이름 · 직군 변경을 담도록 바뀌었으므로 `TERMS_OF_SERVICE` 도 `1.0` → `1.1` 로 올린다. 개인정보와 같이 **신규 가입자만** `1.1` 을 받는다. 기존 회원은 이용약관을 다시 받지 않는다(보충 입력은 `PRIVACY_ADDITIONAL` 만 받는다). 가입 화면의 초안 동의 버전(`ONBOARDING_CONSENT_VERSION`)에도 이용약관 `1.1` 을 함께 적어, 옛 문안에 해 둔 체크가 새 문안 동의로 남지 않게 한다.
  - **문안**: 개인정보 처리방침 개정안과 새 동의서 2종의 상세 문안은 #621 Playground 에 있다(`playground/src/proto/core/lib/legal.ts` · `components/ProfileConsent.tsx`). 구현은 이 문안을 옮긴다.
  - 배포 전 문안 최종 검토와 개정 공지 · 적용일 확인은 기획(#621 작성자)이 맡는다(아래 「구현 순서 제안」).

## 프로필 완성 판정과 게이트

- **판정**: `Account.isProfileCompleted()` = 온보딩 완료 + `REAL_NAME` · `JOB_TITLE` · `COUNTRY_CODE` · `CITY` 가 모두 공백이 아니다.
  - 판정은 이 메서드 하나다.
  - `GET /api/me` 의 `profileCompleted`, 게이트, 행사 상세의 `applyBlockedReason` 이 모두 이걸 부른다([판정은 서버가 내려준다](../../docs/backend-development-guide/api/endpoint-convention.md#판정은-서버가-내려준다)).
- **새 오류 코드**: `PROFILE_REQUIRED(403, "프로필을 완성해야 합니다.")`.
  - `ONBOARDING_REQUIRED` 와 코드를 나누는 이유: 가는 화면이 다르다(온보딩 폼 vs 보충 입력).
  - 판정 순서는 온보딩 먼저, 프로필 다음이다. 온보딩 미완료 계정은 `profileCompleted=false` 이지만 받는 오류는 `ONBOARDING_REQUIRED` 다.
  - 프론트가 이 코드를 어떻게 다루는지는 아래 「프론트엔드 연동 규칙」에 적었다. 받았다고 언제나 보충 입력 화면으로 보내지는 않는다.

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
- **백오피스가 쓰는 사용자 사이트 API 는 캡틴에게 프로필을 묻지 않는다.** back-office-front 스터디 상세의 회고 탭은 `/api/admin/**` 이 아니라 사용자 사이트 API 두 개를 쓴다.
  - 회고 상태 `GET /api/me/studies/{studyId}/retros/status`
  - 회고 목록 `GET /api/studies/{studyId}/meetings/{meetingId}/retros`
  - 둘 다 `@RequireOnboarding` 이라, 기본값을 바꾸면 보충 전 캡틴의 백오피스 회고 조회가 막힌다. 그래서 두 API 에 세 번째 표시를 단다.

  ```java
  @RequireOnboarding(allowIncompleteProfileForAdmin = true) // 캡틴(SystemRole.ADMIN)은 프로필 판정을 건너뛴다. 크루는 기본값대로 막힌다
  ```

  - 일반 회원의 회고 접근 제한은 그대로다. 회고 쓰기 · 👍 는 이 표시를 달지 않는다.
  - 백오피스가 사용자 사이트 API 를 새로 쓰게 되면 같은 표시를 단다. 구현 PR 에서 back-office-front 의 `/api/` 호출 중 `/api/admin` 이 아닌 것을 한 번 더 훑는다.

### 막는 곳 (프로필 완성 필요)

지금 `@RequireOnboarding` 이 붙은 회원 API 는 위 기본값 덕분에 자동으로 막힌다. 아래 「예외」에 있는 것만 표시를 바꾼다. **지금 가드가 없어서 새로 붙이는 곳**은 이렇다.

| API | 지금 | 바뀐 뒤 | 근거 |
|---|---|---|---|
| `POST /api/studies/{studyId}/applications` | 인증만 | `@RequireOnboarding` | 신규 스터디 신청은 보충 입력 후 (PRD · POL-0007) |
| `POST` · `PUT /{meetingId}` · `DELETE /api/studies/{studyId}/meetings` (회차 추가 · 수정 · 삭제) | 인증만 | `@RequireOnboarding` | 일정 편집은 보충 입력 후 (crew-joined-studies) |
| `PUT` · `DELETE /api/studies/{studyId}/meetings/{meetingId}/presenters/{slot}/me` (발표 신청 · 취소) | 인증만 | `@RequireOnboarding` | 발표 신청과 취소는 보충 입력 후 (crew-joined-studies) |
| `POST /api/studies/{studyId}/groups/{groupId}/notices` (반 공지 보내기) · `PUT …/rules` (반 규칙 저장) | 인증만 | `@RequireOnboarding` | 같은 이유 — 보충 전에는 일정 읽기만 열린다 |
| `GET /api/studies/{studyId}/groups/{groupId}/notices/compose` (공지 작성 화면 값) · `GET …/notices` (보낸 기록) | 인증 + 역할 검사 | `@RequireOnboarding` (역할 검사는 그대로) | #621 의 `member-access.test.ts` 는 보충 전 공지 탭 진입을 막는다. 사이트 공지(`/api/notices`)는 공개 그대로 |
| `POST /api/me/discord/link` (디스코드 연결) | 인증만 (DSC-03 때문에 일부러 비움) | `@RequireOnboarding` | #621 이 연결 시점을 모두 프로필 완성 뒤로 정했다. 일반 가입은 가입 완료 뒤, 스터디 신청은 온보딩 · 보충 입력 뒤, 마이페이지는 프로필 완성 뒤다. 미완성 상태에서 새로 연결할 일이 없다. 해제(`DELETE`)는 예외 그대로 |

행사 신청도 막는다. 행사 신청은 가드가 아니라 `ClubEventApplication` 판정으로 막는다. 그래서 `POST /api/events/{eventId}/registrations` 는 가드에서 프로필을 보지 않는다(`allowIncompleteProfile = true`, 아래 「예외」). 온보딩 판정은 지금처럼 가드와 `ApplyBlockedReason.ONBOARDING_REQUIRED` 가 둘 다 한다.

- `ApplyBlockedReason` 에 `PROFILE_REQUIRED(ErrorCode.PROFILE_REQUIRED)` 를 **맨 마지막**(`FULL` 다음)에 더한다. 선언 순서가 판정 순서다.
  - 맨 뒤에 두는 이유: 보충 입력을 요구하는 건 「프로필만 채우면 지금 신청할 수 있는」 행사뿐이어야 한다.
  - 앞에 두면 이미 참가가 확정된 회원(`ALREADY_REGISTERED`)이나 끝난 · 마감된 행사에도 `PROFILE_REQUIRED` 가 먼저 나간다. 그러면 화면이 신청 내역 · 입장 · 취소 대신 보충 입력을 권하게 된다.
  - 재신청(취소 뒤 다시 신청)은 `ALREADY_REGISTERED` 가 아니라서 이 판정까지 온다. 그래서 신규 신청과 재신청 둘 다 보충 입력을 요구받는다.
- 그러면 행사 상세의 `applyBlockedReason` 과 신청 제출의 거절이 같은 값을 쓴다. 상세의 `myRegistration` 은 이 판정과 상관없이 그대로 내려간다.

### 예외 (프로필 미완성도 허용)

| API | 표시 | 근거 (PRD 3장 「처리」) |
|---|---|---|
| `GET /api/me` · `GET /api/nicknames/availability` | 가드 없음 (그대로) | 본인 조회 |
| `POST /api/me/profile-completion` | `allowIncompleteProfile = true` | 보충 저장 자체 |
| `DELETE /api/me` (회원 탈퇴) | 가드 없음 (그대로) | 보충 전 탈퇴 허용 |
| `DELETE /api/me/discord/link` (연결 해제) | 가드 없음 (그대로) | 참여 중 스터디 없을 때 해제 허용. 참여 중 판정(409)은 그대로 |
| `GET /api/me/studies` · `GET /api/me/studies/{studyId}` (내 스터디 목록 · 상세) | `allowIncompleteProfile = true` | 기존 스터디 일정 읽기 전용 조회. 탈퇴 화면의 담당 스터디 확인도 이 API 다 |
| `GET /api/studies/{studyId}/meetings…` (회차 읽기) | 가드 없음 (그대로) | 기존 스터디 일정 조회. 참여 · 담당 검증은 그대로 |
| `GET /api/me/events` · `GET /api/events/{eventId}/registrations/me` · `DELETE /api/events/{eventId}/registrations/me` | `allowIncompleteProfile = true` | 기존 행사 내역 조회 · 참가 확정 후 입장 · 기한 내 취소. 기한 · 상태 검증은 그대로 |
| `POST /api/events/{eventId}/registrations` (행사 신청) | `allowIncompleteProfile = true` | **가드에서 막지 않는다.** 프로필 완성 여부는 행사 신청 조건(`ApplyBlockedReason`, 맨 뒤)에서 따로 판정한다. 가드가 먼저 막으면 기존 신청 · 마감 · 정원 판정보다 `PROFILE_REQUIRED` 가 앞서고, 상세 화면의 `applyBlockedReason` 과 제출 거절이 서로 다른 값을 쓰게 된다 (2026-12-19 리뷰) |
| `GET /api/studies/{studyId}/applications/me` (내 신청 여부) | 가드 없음 (그대로) | 공개 상세 화면이 로그인 회원에게 그리는 값이다. 막으면 상세 조회가 깨진다 |
| `GET /api/me/feedbacks` · `GET /api/me/feedbacks/{feedbackId}` · `GET /api/me/feedbacks/{feedbackId}/images/{imageId}` (내 문의 목록 · 상세 · 첨부 이미지) | `allowIncompleteProfile = true` | 기존 문의 답변 확인 (2026-12-18 리뷰). 새 문의 작성 `POST /api/feedbacks` 는 막힌다 |
| `GET /api/me/notifications` · `…/unread-count` · `…/{notificationId}/content` · `PUT …/{notificationId}/read` · `POST …/read-all` (웹 알림 — BE 구현 전) | `allowIncompleteProfile = true` | 참여 중인 스터디 · 행사 알림 확인 (2026-12-18 리뷰). 알림을 눌러 가는 페이지는 그 페이지의 제한을 그대로 따른다 |
| `GET /api/me/studies/{studyId}/retros/status` · `GET /api/studies/{studyId}/meetings/{meetingId}/retros` (회고 상태 · 목록) | `allowIncompleteProfileForAdmin = true` | 캡틴의 백오피스 회고 탭. 크루는 막힌다 (위 「가드」) |
| 공개 조회(`/api/studies` · `/api/events` 목록 · 상세 · `/api/notices`) | 가드 없음 (그대로) | 공개 화면 |
| `/api/admin/**` | `@RequireAdmin` (그대로) | 백오피스 운영 콘솔 |

- **클럽 출석 판 `GET /api/me/studies/{studyId}/attendances` 는 예외가 아니다.** PRD 가 「첫 탭이 출석판인 클럽은 제외」로 정했다. 출석 저장(`POST`)도 막힌다.
- **위 표에 없는 회원 API 는 막힌다.** 예: 북마크 · 새 문의 작성, 회고 쓰기 · 👍, 업로드, 프로필 사진, 마케팅 동의, `PATCH /api/me`, 캘린더 연동, 디스코드 연결.
  - 프로필 사진 · 마케팅 동의 · `PATCH /api/me` 는 마이페이지 기능이다. 미완성 회원은 마이페이지 대신 보충 입력 화면으로 가므로 막혀도 화면이 깨지지 않는다.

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
| profileCompleted | Boolean | N | 프로필 완성 여부. 온보딩 미완료 계정도 `false` 다. 그래서 이 값 하나로 화면을 정하지 않는다. `onboardingCompletedAt` 과 함께 본다(「프론트엔드 연동 규칙」 1) | 계산: `Account.isProfileCompleted()` |
| discordNickname | String | Y | (기존 칸 · 의미 변경) 서버 계산 별명. 개편 전 가입자는 보충 전까지 예전 값. 본인 응답이라 연동하지 않았어도 싣는다 | ACCOUNT.DISCORD_NICKNAME |

- 본인 응답이라 실명을 그대로 싣는다.
- **프로필 사진 `PUT` · `DELETE /api/me/profile-image` 도 응답을 `AccountSelfView` 로 바꾼다.** 지금은 `AccountView` 를 내려주고, 프론트가 이 응답으로 세션 user 를 덮는다. 그대로 두면 `profileCompleted` · 네 값 · 디스코드 칸이 세션에서 빠진다. 온보딩 완료 응답을 바꾸는 것과 같은 이유다([profile-image](../profile-image/spec.md) 도 같이 고쳤다, 2026-12-19 리뷰).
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
   - 현재 버전 행이 있으면 `AGREED=true` 로 두고 `AGREED_AT` 을 저장 시각으로 새로 쓴다. 보충 입력에서 받은 새 동의이기 때문이다. 행이 없으면 현재 버전으로 만든다.
- **이벤트는 내지 않는다.** 가입 이벤트(`UserRegisteredEvent`)는 이미 나갔다.
  - 디스코드 서버에 별명을 반영하는 방법(도메인 이벤트를 낼지 등)은 이번 작업 뒤 디스코드 스쿼드가 정해 구현한다(2026-12-18 리뷰). 이번 작업은 DB 저장까지다.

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

- **가드**: `@RequireOnboarding`(기본값 — 온보딩 + 프로필 완성)을 붙인다. 지금은 DSC-03 때문에 일부러 비워 두었다.
  - #621 이 연결 시점을 모두 프로필 완성 뒤로 정했다. 일반 가입은 가입 완료 뒤, 스터디 신청은 온보딩 · 보충 입력 뒤, 마이페이지는 프로필 완성 뒤다.
  - 신규 가입자는 온보딩을 마치면 프로필이 완성된 상태라, 가입 직후 연결 단계가 그대로 된다.
  - 해제 `DELETE /api/me/discord/link` 는 바꾸지 않는다. 보충 전에도 참여 중 스터디가 없으면 해제할 수 있다.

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
- **서버 별명을 덮어쓰지 않는다** (위 「지금 이 컬럼을 덮어쓰는 두 경로」). 당분간은 신청 창 별명 「새로고침」이 다시 연동해 계정 별명을 덮어쓰고, PR #657 머지 때 덮어쓰지 않는 것으로 바꾼다 (2026-12-25 결정).

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 400 | INVALID_INPUT | 기존 조건 + `thirdPartyTransferAgreed` 가 true 아님 · 누락 |
| 403 | ONBOARDING_REQUIRED | 온보딩 미완료 |
| 403 | PROFILE_REQUIRED | 프로필 미완성 |

**배포**: 새 필드가 필수라 기존 화면의 연결 요청이 400 이 된다. core-front(가입 후 연결 · 신청 게이트 · 마이페이지)와 같이 배포한다.

## POST /api/studies/{studyId}/applications (변경)

- `@RequireOnboarding` 을 붙인다. 프로필 미완성이면 `403 PROFILE_REQUIRED`, 온보딩 미완료면 `403 ONBOARDING_REQUIRED` 다.
  - 지금은 온보딩 판정이 따로 없다. 신청 버튼 앞의 로그인 · 온보딩 화면 가드만 믿고 있다.
- 신청서 별명 답은 `FORM_ANSWER` 에 저장한다. 계정 별명이 없을 때만(NULL·빈 값) 계정에도 저장하고, 이미 있으면 바꾸지 않는다(2026-12-24).
- 별명 칸 검증(1~100자)과 나머지 검사 순서는 그대로다. 기존 신청 기능은 지금처럼 동작한다.
- **403 이 세 가지가 된다**: `ONBOARDING_REQUIRED` · `PROFILE_REQUIRED` · `FORBIDDEN`(디스코드 미연동, 지금 메시지 「디스코드 연동이 필요합니다.」). 화면은 상태 코드가 아니라 `errorCode` 로 나눈다(「프론트엔드 연동 규칙」 5).

---

## 프론트엔드 사용처

| 화면 | 쓰는 것 |
|---|---|
| core-front `/onboarding` | 이름 · 직군 · 국가 → 도시 2단 검색 · 시간대 자동 제안 → `POST /accounts/onboarding` |
| core-front 보충 입력 (`/onboarding` 의 보충 단계 — 경로는 FE PR 이 정한다) | `GET /api/me` 로 미리 채움 → `POST /api/me/profile-completion`. 연동 여부(`discordLinked`)로 동의 1개 / 2개를 나눈다 |
| core-front 전역 | 아래 「프론트엔드 연동 규칙」 1 · 2 · 3 |
| core-front `/my` 내 정보 | 네 값 조회 · 수정 → `PATCH /api/me`(여섯 항목 모두 보낸다). 직군은 코드 → 풀네임, 지역은 `국가/도시` 한국어로 표시(지역 표 사본) |
| core-front 디스코드 연결 (가입 후 · 신청 게이트 · 마이페이지) | 동의 체크 → `POST /api/me/discord/link { code, thirdPartyTransferAgreed: true }` |
| core-front 행사 상세 (`EventDetailView.tsx` · `response-schema.ts`) | 「프론트엔드 연동 규칙」 4 |
| core-front 스터디 신청 (`ApplyDialog.tsx`) | 「프론트엔드 연동 규칙」 5 |
| back-office-front 회원 목록 · 상세 | `국가/도시` 표시에 같은 지역 표 사본을 쓴다 (유저 상세 스펙 #620) |

## 프론트엔드 연동 규칙

2026-12-18 리뷰에서 core-front 지금 코드와 대조해 정했다. FE 구현 PR 이 이 순서를 따른다.

1. **화면 분기는 두 값을 순서대로 본다.** #621 기획 · Playground 와 같다. `profileCompleted` 하나만 보면 신규 가입자(온보딩 미완료도 `false`)까지 보충 입력 화면으로 간다.

   | 조건 | 화면 |
   |---|---|
   | `onboardingCompletedAt == null` | 신규 가입 온보딩 |
   | `onboardingCompletedAt != null && profileCompleted == false` | 기존 회원 보충 입력 |
   | `onboardingCompletedAt != null && profileCompleted == true` | 정상 이용 |

   - 오류 코드도 같은 순서다. `ONBOARDING_REQUIRED` 는 온보딩, `PROFILE_REQUIRED` 는 보충 입력이다.
   - 보충 입력으로 보낼 때는 쿼리 · 해시를 포함한 원래 경로를 `next` 로 넘긴다. 저장이 끝나면 그 경로로 돌아가 하던 일(스터디 신청 · 행사 신청 · 문의 작성)을 이어 간다.

2. **보충 전에 열린 화면에서는 보충 입력으로 강제 이동하지 않는다.** 대신 상단에 프로필 완성 안내 줄을 그린다.
   - 열린 화면: 공개 화면, 내 스터디 목록, 기존 스터디 일정(읽기 전용, 클럽 출석판 제외), 내 행사 · 신청 내역 · 입장 · 기한 내 취소, 내 문의 목록 · 상세, 웹 알림, 탈퇴 화면.
   - 알림을 눌러 간 페이지가 보충 입력이 필요한 기능이면 그 페이지의 제한을 그대로 따른다.

3. **열린 화면에서는 막힌 API 를 자동으로 부르지 않는다.** 지금 일정 화면은 일정 조회 말고도 두 API 를 들어오자마자 부른다.
   - `schedule/page.tsx` 의 `useStudyAttendance()`: 출석부 `GET /api/me/studies/{studyId}/attendances`
   - `StudyManageShell.tsx` 의 `useRetroStatus()`: 회고 상태 `GET /api/me/studies/{studyId}/retros/status`
   - 보충 전에는 둘 다 `403 PROFILE_REQUIRED` 다. 그래서 `profileCompleted == false` 면 이 쿼리를 켜지 않는다(`enabled: false`). 그 자리에는 보충 입력 링크를 그린다.
   - `PROFILE_REQUIRED` 를 받았을 때 보충 입력 화면으로 보내는 것은 **회원이 직접 한 동작**뿐이다. 버튼 클릭, 저장(뮤테이션), 막힌 화면으로의 이동이 여기에 든다. 화면이 알아서 부른 조회가 이 코드를 받아도 전역에서 이동시키지 않는다. 그러면 기존 일정 조회까지 막힌다.

4. **행사 상세**
   - `response-schema.ts` 의 `applyBlockedReasonSchema` 에 `PROFILE_REQUIRED` 를 더한다.
   - `myRegistration`(기존 신청)을 먼저 그린다. 신청 내역 조회 · 참가 확정 후 입장 · 기한 내 취소는 프로필과 상관없이 지금처럼 된다. 서버도 `PROFILE_REQUIRED` 를 판정 맨 뒤에 둔다(「막는 곳」). 그래서 이미 신청했거나 신청할 수 없는 행사에는 이 값이 나오지 않는다.
   - `applyBlockedReason == PROFILE_REQUIRED` 이면 `EventDetailView.tsx` 의 신청 버튼은 **눌린다**. 누르면 보충 입력 화면으로 간다(`next` 에 `?apply=1` 포함). 신규 신청과 재신청이 같다.

5. **스터디 신청서 제출의 403** — 지금 `ApplyDialog.tsx` 는 403 이면 사유와 상관없이 신청서를 닫고 디스코드 연동 팝업을 연다. 이를 `errorCode` 로 나눈다.

   | errorCode | 화면 |
   |---|---|
   | `ONBOARDING_REQUIRED` | 신규 가입 온보딩 |
   | `PROFILE_REQUIRED` | 기존 회원 보충 입력 |
   | `FORBIDDEN` (디스코드 미연동) | 디스코드 연동 팝업 (지금 동작) |

   - 작성하던 신청서 내용은 지우지 않는다. 지금 신청 폼의 작성 중 보관 방식을 그대로 쓴다.
   - 필요한 절차(온보딩 · 보충 입력 · 연동)를 마치면 같은 스터디의 신청 흐름(`?apply=1`)으로 돌아와 이어서 제출한다.
   - 신청 PRD(crew-submit-application)의 403 처리 규칙도 같이 고쳤다.

6. **가입 목적별 복귀** — 온보딩을 마친 뒤 어디로 가는지는 가입하던 목적(`next` 주소)이 정한다(#621 · crew-google-login-onboarding PRD). 로그인 · 온보딩 · 보충 입력을 거치는 내내 목적과 쿼리를 잃지 않는다.

   | 목적 (`next`) | 가입 직후 |
   |---|---|
   | 일반 가입 | 디스코드 연결 선택 화면 → `next` |
   | 스터디 신청 (`/studies/{id}?apply=1`) | 디스코드 연결 단계 → 연결 성공 뒤 신청서 |
   | 행사 신청 (`/events/{id}?apply=1`) · 문의 작성 (`/my/feedbacks?write=1`) · 개선 의견 (`?feedback=idea`) | **디스코드 단계 없이** 바로 신청 창 · 작성 창 |

   - 비로그인 행사 신청도 로그인 주소에 `apply=1` 을 달아 보낸다. 로그인 → 온보딩 → 보충 입력 → 행사 상세로 돌아와 신청 창이 한 번 열린다.
   - 행사 상세는 `?apply=1` 로 돌아오면 **돌아온 뒤의 최신 조회가 끝난 뒤** 창을 한 번만 연다. 보충 전에 받아 둔 옛 `PROFILE_REQUIRED` 결과가 캐시에 남아 있어도 그것을 보고 의도를 지우지 않는다. 기존 신청 · 마감 상태가 먼저다.

7. **보충 중 세션이 끝났을 때** — 보충 입력 화면은 로그인 주소의 `next` 에 보충 전용 주소(`/onboarding?step=profile&next=…`)를 담아 보낸다. 로그인 화면은 기존 `returnPath` 검증을 그대로 두되, **이 한 가지 모양만** 안쪽 `next` 를 다시 검증해 받는다. 다른 `/onboarding` · `/login` 주소와 바깥 주소는 지금처럼 `/my` 로 떨어진다. 같은 회원이 다시 로그인하면 보충 입력을 이어 가고(작성하던 값은 회원별 초안에서 복원), 끝나면 쿼리 · 해시를 포함한 원래 화면으로 돌아간다.

8. **보충 입력에서 탈퇴 화면으로 갔다 돌아올 때** — 보충 입력은 탈퇴 화면에 `?next=` 를 넘긴다. 탈퇴 화면의 취소 · 뒤로 가기는 `next` 가 있으면 작성 중이던 보충 입력(`next` 유지)으로, 없으면(마이페이지에서 진입) 지금처럼 마이페이지로 간다.

9. **옛 세션** — 이 기능이 나가기 전부터 로그인한 세션에는 `profileCompleted` 가 없다. 회원 화면(`MemberAccessGuard`)은 완성 여부를 모르는 세션이 보충 전에 막히는 화면을 열 때 화면을 그리기 전에 `GET /api/me` 로 한 번 확인해 세션을 채운다. 보충 전에도 열려 있는 화면(기존 일정 · 내 행사 · 문의 목록 · 탈퇴)은 묻지 않고 연다. 확인이 401 이면 로그인으로, 그 밖의 실패는 화면을 막지 않고 서버의 403 에 맡긴다(같은 화면에서 되풀이해 묻지 않는다).

10. **내 문의 「문의하기」** — 목록은 보충 전에도 열리지만 새 문의는 막혀 있다. 버튼을 누르는 시점에 보충 여부를 확인해, 필요하면 작성 창을 열지 않고 보충 입력으로 보낸다(`next` = `/my/feedbacks?write=1`). 보충을 마치면 같은 주소로 돌아와 작성 창이 바로 열린다. 푸터의 `?write=1` 경로와 같다.
11. **디스코드 별명은 브라우저에 두지 않는다** — 서버 별명(`discordNickname`)은 이름 · 직군 · 도시를 합친 값이라, 이름 · 직군 · 지역을 세션에 두지 않는 규칙과 같이 세션(`sc_user`) · 신청서 초안(`sc_apply_draft_*`)에 저장하지 않는다. 신청 폼은 열 때마다 `GET /api/me` 의 서버 값으로 별명 칸을 채운다. 읽지 못하면 칸은 비어 있고 새로고침으로 다시 읽는다. 옛 버전이 저장해 둔 세션의 별명은 읽을 때 걸러진다.
12. **보충 전 일정 화면의 쓰기** — 기존 일정과 규칙 조회는 보충 전에도 열려 있다. 발표 신청 · 취소, 회차 추가 · 수정 · 삭제, 스터디 규칙 편집은 **쓰기를 시작하는 시점**(버튼을 누르거나 입력을 시작할 때)에 `profileCompleted=false` 면 요청을 보내지 않고 보충 입력으로 보낸다(`next` = 지금 화면). 다 입력한 뒤 저장이 막혀 입력을 잃는 일을 막는다. 완성 여부를 모르는 옛 세션은 저장 요청이 `PROFILE_REQUIRED` 로 막힐 때 같은 곳으로 보낸다.
13. **내 정보 수정의 반영 범위 안내** — 디스코드를 연결한 회원이 내 정보를 고칠 때 「이름·직군·도시를 바꾸면 참여 중이거나 완주한 스터디 화면에도 자동으로 반영돼요.」 를 보여 준다(PR #657 리뷰). 서버가 바꾸는 것은 계정의 서버 별명 값(`Account.discordNickname`)까지이고, **이미 디스코드 서버에 설정된 별명은 바꾸지 않는다**(서버 별명 자동 동기화는 범위 밖, 디스코드 스쿼드). 그래서 PRD 의 「디스코드 서버 별명과」 는 넣지 않았다. 동기화가 구현되면 그때 문구를 고친다.

## 테스트

| 영역 | 케이스 | 기대 |
|---|---|---|
| 검증 | 이름 13자 · `/` 포함 · 줄바꿈 · 이모지 · 공백만 | 400 `realName: …` |
| | 직군 `BE` / `백엔드` / 직접 입력 11자 / `/` 포함 | 200 / 200(직접 입력) / 400 / 400 |
| | 국가 `us`(소문자) · `ZZ` | 400 |
| | `KR` + `Seattle` · `US` + `시애틀` · `US` + `LA` | 400 (다른 나라 도시 · 한국어 · 별칭) |
| | `US` + `Washington, D.C.` | 200 |
| 서버 별명 | 이름 12 · 직군 10 · `AR`+`Buenos Aires` | `…/…/부에노스아이레스`, 32자 (상한) |
| | `LK`+`Sri Jayawardenepura Kotte` | 지역 `코테` (약칭 매핑) |
| | 지역 표 전체 | 모든 도시 `nicknameCity` ≤ 8자 (전수) |
| | `US`+`San Francisco` | 지역 `SF` |
| | `PATCH /api/me` 로 도시만 변경 | `discordNickname` 지역만 바뀜 |
| | `PATCH /api/me` 로 닉네임 · 시간대만 변경 | `discordNickname` 그대로 |
| 덮어쓰기 정리 | 프로필 완성 회원이 디스코드 연동 | `DISCORD_NICKNAME` 그대로, 핸들만 갱신 |
| | 스터디 신청서 별명 칸에 다른 값 제출 | `FORM_ANSWER` 에 제출값, 계정 별명 그대로 |
| | 계정 별명이 없는 회원이 스터디 신청 | `FORM_ANSWER` 와 계정 별명 모두 제출값 |
| 온보딩 | 새 필드 누락 | 400, 아무것도 저장 안 됨 · 이벤트 없음 |
| | 이미 완료된 계정이 네 값을 담아 재호출 | 200 현재 상태, 네 값 저장 안 됨 |
| | 성공 | `PRIVACY_POLICY` 새 버전 행, `PRIVACY_ADDITIONAL` 행 없음 |
| 보충 입력 | 미연동 회원 · `thirdPartyTransferAgreed` 없음 | 200, `PRIVACY_ADDITIONAL` 1행 |
| | 연동 회원 · 같은 버전 `THIRD_PARTY_TRANSFER` 행이 이미 있음 | 200, 행 하나 그대로 · `AGREED_AT` 은 저장 시각 |
| | 연동 회원 · `thirdPartyTransferAgreed` 없음 / false | 400 |
| | 연동 회원 · 둘 다 true | 200, 동의 2행, `profileCompleted=true` |
| | 이미 완성된 계정이 다른 값으로 호출 | 200 현재 상태, 값 안 바뀜 |
| | 온보딩 미완료 계정 | 403 `ONBOARDING_REQUIRED` |
| | 동시에 두 번 | 한 번만 저장, 동의 행 중복 없음 |
| 게이트 | 미완성 회원: 스터디 신청 · 행사 신청 · 북마크 · 새 문의 작성 · 회고 쓰기 · 회차 쓰기 · 발표 신청 · 반 공지 보내기 · 공지 작성 화면 값 · 보낸 기록 · 클럽 출석 판 · 디스코드 연결 | 403 `PROFILE_REQUIRED` |
| | 미완성 회원: `GET /api/me` · 보충 저장 · 탈퇴 · 연결 해제 · 내 스터디 · 회차 읽기 · 내 행사 · 내 신청서 조회 · 기한 내 취소 · 내 신청 여부 · 내 문의 목록 · 상세 · 첨부 이미지 · 웹 알림 조회 · 읽음 | 허용 (기존 검증 그대로) |
| | 미완성 캡틴: `/api/admin/**` · 회고 상태 · 회고 목록 | 허용 |
| | 미완성 크루: 회고 상태 · 회고 목록 | 403 `PROFILE_REQUIRED` |
| | 행사 상세 (미완성 회원 · 신청 가능한 행사) | `applyBlockedReason=PROFILE_REQUIRED` |
| | 행사 신청 제출 (미완성 회원 · 이미 신청 / 마감) | 가드 통과 → 각각 `EVENT_ALREADY_REGISTERED` · `EVENT_REGISTRATION_CLOSED` (`PROFILE_REQUIRED` 아님) |
| | 행사 상세 (미완성 회원 · 이미 참가 확정 / 마감 / 정원 마감) | 각각 `ALREADY_REGISTERED` · `RECRUITMENT_CLOSED` · `FULL` (`PROFILE_REQUIRED` 아님) |
| 별명 노출 | 완주 뒤 연결을 해제한 회원이 보충 입력 | 출석부 · 일정 응답의 별명 null(닉네임으로 그림), 본인 `GET /api/me` 에는 계산값 |
| | 같은 회원이 다시 연동 | 출석부 · 일정에 최신 계산값 |
| | 온보딩 미완료 회원이 막힌 API 호출 | 403 `ONBOARDING_REQUIRED` (프로필보다 먼저) |
| 디스코드 연결 | `thirdPartyTransferAgreed` 누락 | 400, 연결 · 동의 행 없음 |
| | 성공 | `THIRD_PARTY_TRANSFER` 행 (2026-12-19 확정 버전 `1.0`), 같은 버전 재연결이면 `AGREED_AT` 을 재연결 시각으로 갱신 |
| | 참여 중 다른 계정으로 갈아타기 (409) | 동의 행 남지 않음 |
| 지역 표 | 백엔드 tsv 둘 ↔ utils json | 도시 · `otherZones` · `aliases` 행 수 · 해시 일치 |
| | 옮긴 뒤 시간대 제안 | `Canada/Eastern` → `CA`, 뉴질랜드 제안 시점 그대로 (`profile-fields.test.ts` 통과) |
| | 같은 영문 이름의 다른 나라 도시 | `(countryCode, cityEn)` 으로 각각 구분 |

## 구현 순서 제안

1. 지역 표 정본(도시 tsv · 국가별 추가 시간대 tsv) + 사본(json) + 동기화 테스트. Playground 가 사본을 읽게 옮긴다.
2. 마이그레이션(`REAL_NAME`) · `JobPreset` · 검증기(`@ValidRealName` · `@ValidJobTitle` · 국가 · 도시 교차 검증) · `Account` 메서드와 서버 별명 계산.
3. `AccountSelfView` 확장 · `POST /accounts/onboarding` · `PATCH /api/me`.
4. `PROFILE_REQUIRED` · 가드 기본값 변경 · 예외 표시(캡틴 회고 포함) · 가드 없던 API 에 가드 추가 · `ApplyBlockedReason` 맨 뒤.
5. `ConsentType` 둘 · `POST /api/me/profile-completion` · 디스코드 연결 동의 필드 · 덮어쓰기 두 곳 정리 · 출석부 · 일정의 별명 노출(`visibleDiscordNickname`).
6. FE(core-front 온보딩 · 보충 입력 · 마이페이지 · 연결 동의 · 「프론트엔드 연동 규칙」) — 3 · 5 와 **같이 배포**한다. 필수 필드가 늘어서 따로 나가면 400 이 난다.

배포 전에 할 일(PRD): 개인정보 처리방침 개정안 · 새 동의서 2종 문안 최종 검토, 개정 공지 · 적용일 확인 — 기획이 맡는다. 코드 배포와 같이 나가야 한다.

이번 개발 뒤 다른 스쿼드에 따로 요청할 것(2026-12-18 리뷰):

- 스터디 스쿼드: 신청서에서 디스코드 별명 항목 빼기.
- 디스코드 스쿼드: 자동 생성 별명을 디스코드 서버에 바로 반영하기. 연동 방식(도메인 이벤트 등)은 스쿼드가 정한다.

## 미확정

없음 — 다섯 건 모두 리뷰에서 정했다(2026-12-18 · 2026-12-19, 아래 「결정 기록」).

## 결정 기록

| 날짜 | 결정 | 이유 |
|---|---|---|
| 2026-12-17 | 보충 입력은 전용 `POST /api/me/profile-completion` | 받는 값(동의 있음 · 닉네임 · 시간대 없음)과 성격(한 번의 전이)이 `PATCH /api/me` 와 다르다. `PATCH` 를 게이트 예외로 풀지 않아도 된다 |
| 2026-12-17 | 게이트는 `@RequireOnboarding` 이 기본으로 프로필도 보고, 예외만 `allowIncompleteProfile = true` | PRD 가 「막고, 적어 둔 것만 예외」다. 표시를 빠뜨렸을 때 열리는 것보다 막히는 게 안전하다 |
| 2026-12-17 | `DISCORD_NICKNAME` 은 서버 계산값만. 연동 · 신청이 덮어쓰지 않는다 | 같은 컬럼을 세 경로가 덮으면 마지막에 쓴 쪽이 이긴다. #621 이 정본을 프로필로 정했다 |
| 2026-12-17 | `REAL_NAME` 은 NULL 허용, 백필 없음 | 개편 전 가입자 값이 없다. 필수는 온보딩 검증과 게이트가 지킨다 |
| 2026-12-17 | 지역 표 정본은 백엔드 tsv, 화면은 생성된 json | 검증과 별명 계산이 서버에서 일어난다. 시간대 라벨과 같은 방식이라 동기화 테스트도 같은 모양이다 |
| 2026-12-17 | 도시 · 국가로 시간대를 서버가 바꾸지 않는다 | 시간대 자동 제안은 화면 기능이고, 회원이 따로 고칠 수 있다(PRD) |
| 2026-12-18 | 별명은 연동과 상관없이 만들되, 사용자 사이트 스터디 화면에는 연동한 회원의 별명만 보인다 | 완주 뒤 연결을 해제한 회원도 명부에 남는다. 보충 입력으로 새로 넣은 실명이 지난 스터디 참여자에게 보이면 안 된다 (리뷰) |
| 2026-12-18 | 디스코드 연결 `POST` 에 `@RequireOnboarding`, 해제 `DELETE` 는 그대로 | #621 이 연결 시점을 모두 프로필 완성 뒤로 정했다 (리뷰) |
| 2026-12-18 | 반 공지 작성 화면 값 · 보낸 기록도 프로필 완성 필요 | #621 의 `member-access.test.ts` 가 보충 전 공지 탭을 막는다 (리뷰) |
| 2026-12-18 | 내 문의 목록 · 상세 · 첨부 이미지, 웹 알림 조회 · 읽음은 보충 전 허용. 새 문의 작성은 막는다 | 일정 조회 · 행사 입장은 열면서 그 변경을 알리는 알림과 기존 문의 답변을 막으면 불편하다 (리뷰 — PRD 가 놓친 부분) |
| 2026-12-18 | 백오피스 회고 탭이 쓰는 사용자 사이트 회고 조회 두 API 는 캡틴에게 프로필을 묻지 않는다 (`allowIncompleteProfileForAdmin`) | 보충 전에도 캡틴의 운영 업무가 막히지 않는다는 PRD 원칙. 크루의 회고 제한은 그대로 (리뷰) |
| 2026-12-18 | `ApplyBlockedReason.PROFILE_REQUIRED` 는 판정 맨 뒤 | 이미 참가 확정된 회원이나 신청할 수 없는 행사에 보충 입력을 권하지 않는다 (리뷰) |
| 2026-12-18 | 화면 분기는 `onboardingCompletedAt` → `profileCompleted` 순서. 열린 화면은 강제 이동하지 않고, 막힌 API 를 자동으로 부르지 않는다. 403 은 `errorCode` 로 나눈다 | `profileCompleted` 하나로는 신규 가입자를 구분하지 못한다. 자동 조회의 403 으로 이동시키면 일정 조회까지 막힌다 (리뷰) |
| 2026-12-18 | 신청서 별명 칸은 이번에 그대로 두고 계정을 덮어쓰지 않는다. 항목 제거는 스터디 스쿼드에 따로 요청 | 기존 신청 기능을 깨지 않는다 (리뷰) |
| 2026-12-24 | 계정 별명이 없는 신청자가 낸 별명은 계정에도 저장한다. 이미 있으면 덮어쓰지 않는다 (12-17 「서버 계산값만」의 예외) | 소유자 결정. 별명이 빈 계정은 출석부 · 일정의 별명 칸이 비어 보인다 |
| 2026-12-18 | 디스코드 서버 반영 방식은 디스코드 스쿼드가 정한다. 이번 작업은 DB 저장까지 | 리뷰 |
| 2026-12-18 | 별명 지역은 화면 언어와 상관없이 한국어 도시명(SF · LA · DC · 코테 예외 유지) | 별명 표기 통일 · 32자 제한 (#621, 리뷰) |
| 2026-12-19 | 동의 버전 확정: `PRIVACY_POLICY` 2.0, `PRIVACY_ADDITIONAL` · `THIRD_PARTY_TRANSFER` 1.0. 문안은 #621 Playground 를 옮기고, 배포 전 최종 검토 · 공지는 기획이 맡는다 | 2차 리뷰 |
| 2026-12-24 | 이용약관 제6조 개정에 따라 `TERMS_OF_SERVICE` 1.0 → 1.1. 신규 가입자만 받고 기존 회원 재동의는 없다 | PR #657 리뷰 |
| 2026-12-19 | 디스코드 · 보충 입력 동의는 같은 버전에 다시 동의하면 `AGREED_AT` 을 갱신한다(마케팅 동의와 다름) | 연결 · 보충 때마다 새로 받은 동의다 (2차 리뷰) |
| 2026-12-19 | 행사 신청 `POST` 는 가드에서 프로필을 보지 않고 `ApplyBlockedReason` 에서만 판정 | 가드가 먼저 막으면 판정 순서(맨 뒤)가 깨진다 (2차 리뷰) |
| 2026-12-19 | 프로필 사진 `PUT` · `DELETE` 응답도 `AccountSelfView` | 프론트가 응답으로 세션 user 를 덮는다 (2차 리뷰) |
| 2026-12-18 | 지역 표는 `otherZones` · `aliases` 까지 보존하고, 도시 키는 `(countryCode, cityEn)` | 다섯 열만 옮기면 기존 시간대 → 국가 제안과 단일 · 복수 시간대 판정이 달라진다. 같은 이름의 다른 나라 도시가 있다 (리뷰) |

## 한계 / 후속

- **디스코드 서버 별명 실제 반영** — 스쿼드 담당. 연동 해제 · 탈퇴 뒤 디스코드에 남은 별명은 자동으로 지우지 않는다(POL-0007 · crew-leave 고지).
- **[user-onboarding](../user-onboarding/spec.md) 의 「실명을 갖지 않는다」 문장** — 이 PR 에서 이 스펙을 가리키도록 고쳤다.
- **백오피스 실명 노출** — 유저 상세 스펙(#620)이 `realName` 을 `ACCOUNT.REAL_NAME` 에서 채운다. 마스킹 · 열람 감사 로그는 없다(POL-0007).
- **NFC 정규화** — 이름 · 직군 직접 입력도 닉네임처럼 정규화하지 않는다. trim 만 한다.
