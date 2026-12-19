# ACCOUNT — 회원

로그인한 사람. 프로필·지역·디스코드 연결. 인증 수단은 [ACCOUNT_IDENTITY](./ACCOUNT_IDENTITY.md) 로 분리.

## 컬럼

| 컬럼 | 타입 | NULL | 설명 |
|---|---|---|---|
| ID | BIGINT PK | N | |
| EMAIL | VARCHAR(255) | N | 대표 이메일. UNIQUE |
| NICKNAME | VARCHAR(20) | N | 화면 표시명. 2~20자, UNIQUE |
| PROFILE_IMG_URL | VARCHAR(2048) | Y | 프로필 사진 주소. 가입 때 구글 사진 주소가 들어가고, 마이페이지에서 올리면 우리 저장소(CloudFront) 주소로 바뀐다. 지우면 null ([profile-image](../../specs/profile-image/spec.md)) |
| REAL_NAME | VARCHAR(12) | Y | 이름(실명). NULL = 아직 받지 않은 개편 전 가입자(V82, 백필 없음). 신규 가입부터는 온보딩이 항상 채운다. 「필수」는 DB 제약이 아니라 온보딩 검증과 프로필 게이트가 지킨다 ([profile-fields](../../specs/profile-fields/spec.md)) |
| JOB_TITLE | VARCHAR(100) | Y | 프리셋 코드(`SWE`, `PM` …) 또는 직접 입력 원문(최대 10자) |
| COUNTRY_CODE | CHAR(2) | Y | ISO 3166-1 alpha-2 대문자 (`KR`, `US`, `CA`) |
| CITY | VARCHAR(100) | Y | 그 국가 도시 목록의 표준 영문 이름 (`Seattle`, `Washington, D.C.`) |
| REGION_GROUP | VARCHAR(20) | Y | 권역 — `KR` / `NA` / `ETC`. 회차 시간대 묶음용 |
| SYSTEM_ROLE | VARCHAR(20) | N | 아래 |
| TIME_ZONE | VARCHAR(64) | Y | 지역 이름이 있는 모든 IANA ID. 오프셋만 있는 ID(`+09:00` · `GMT+9`)는 받지 않고, deprecated 링크(`US/Pacific`)는 정본으로 저장한다. [시간대 확장 스펙](../../specs/timezone/spec.md) §3.1 |
| ADMIN_DISPLAY_TIME_ZONE | VARCHAR(64) | Y | 백오피스 헤더 표시용 IANA (V71). `SYSTEM_ROLE=ADMIN` 만 쓴다. NULL 이면 `TIME_ZONE` → 서울. `PATCH /api/admin/me/display-time-zone` 만 바꾸고 `TIME_ZONE` 과 따로 움직인다. [timezone 스펙 §4.1](../../specs/timezone/spec.md) |
| DISCORD_ID | VARCHAR(64) | Y | 디스코드 내부 식별자 (snowflake) |
| DISCORD_HANDLE | VARCHAR(64) | Y | 표시용 핸들 |
| DISCORD_NICKNAME | VARCHAR(100) | Y | 서버 계산 별명 `이름/직군/지역`(최대 32자). 온보딩 · 보충 입력 · 프로필 수정이 같은 트랜잭션에서 덮어쓰고, 디스코드 연동과 스터디 신청은 덮어쓰지 않는다 ([profile-fields](../../specs/profile-fields/spec.md)) |
| ONBOARDING_COMPLETED_AT | DATETIME | Y | 온보딩 완료 시간 |
| ACTIVATED_AT | DATETIME(6) | Y | 첫 활성화 시각 — 첫 스터디 신청 또는 첫 행사 신청이 저장된 때. 신청 트랜잭션이 계정 행 잠금 아래 NULL 일 때만 채운다 (V63, [analytics](../../specs/analytics/spec.md)) |
| ACTIVATION_ACTION | VARCHAR(20) | Y | 첫 활성화를 만든 행동 `STUDY_APPLIED` / `EVENT_APPLIED`. `ACTIVATED_AT` 과 함께 채운다 |

## 관계
- 1 : N [ACCOUNT_IDENTITY](./ACCOUNT_IDENTITY.md)
- 1 : N [ACCOUNT_CONSENT](./ACCOUNT_CONSENT.md)
- 세션 토큰은 [SESSION](./SESSION.md) (Redis 캐시 — DB 관계 없음)
- 1 : N [STUDY_APPLICATION](./STUDY_APPLICATION.md), [STUDY_PARTICIPANT](./STUDY_PARTICIPANT.md), [STUDY_ATTENDANCE](./STUDY_ATTENDANCE.md), [STUDY_REVIEW](./STUDY_REVIEW.md), [STUDY_BOOKMARK](./STUDY_BOOKMARK.md), [STUDY_PROPOSAL](./STUDY_PROPOSAL.md)

## 상태 — SYSTEM_ROLE

시스템 권한. 스터디 안에서의 역할(반장 등)은 여기가 아니라 [STUDY_PARTICIPANT.PARTICIPANT_ROLE](./STUDY_PARTICIPANT.md#상태--participant_role) 이다.

| 값 | 뜻 |
|---|---|
| `MEMBER` | 기본. 탐색·신청·출석·마이페이지 |
| `ADMIN` | 운영자. 백오피스 전 기능 |

전이는 운영자 수동뿐. 기본값 `MEMBER`. 백오피스 로그인은 `ADMIN` 만 통과한다 — 첫 ADMIN 은 SQL 로 올린다

## 제약
- `UNIQUE(EMAIL)`
- `UNIQUE(NICKNAME)` — 영문 대소문자를 구분하지 않고 중복 방지
- `UNIQUE(DISCORD_ID)` — NULL 허용

## 미확정
- drawio 는 `COUNTRY_CODE`·`TIME_ZONE`·`SYSTEM_ROLE` 이 NUMBER(코드). 여기서는 문자열 코드로 제안.
