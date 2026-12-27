# 스터디 API Spec

> **시간대 확장 (2026-11-27 BE 반영, V71):** 모집 시간대·목록 필터·시각 표시는 [timezone/spec.md](../timezone/spec.md) 가 정본이다. `timezone` 필드·Query(`KST`/`PST`/`BOTH`)는 **삭제**했다 — 호환 없이 바로 바꾼다(timezone 부록 A). 데이터는 최신 모집 회차의 `STUDY_RECRUITMENT.RECRUITMENT_TZ_MODE` + [`STUDY_RECRUITMENT_ZONE`](../../docs/erd/STUDY_RECRUITMENT_ZONE.md), `STUDY.TIMEZONE` 은 읽기 전용 · 폐기 예정.
>
> - **요청** (등록 · 수정, 사이트 · 백오피스): `recruitmentTimeZones: { mode: unset|all|selected, zones: IANA[] }`. `recruitDeadline` · `startAt` · `endAt`(백오피스만) 은 ISO 순간 또는 날짜(`YYYY-MM-DD`) — 날짜면 Query `displayTimeZone` 기준 마감 23:59:59 · 시작 00:00 · 종료 그다음 날 00:00 을 UTC 로. 백오피스는 `displayTimeZone` → 저장된 헤더 → 프로필 → 서울, 사이트는 프로필 → `displayTimeZone` → 서울 (timezone §3.4 · §7)
> - **응답** (목록 · 상세 · 백오피스 목록): `recruitmentTimeZones` · `recruitmentTimeZoneLabel` · `recruitDeadlineFormatted`(`FormattedInstant` + `dDay`) · `startAtFormatted` · 최상위 `displayTimeZone`. 사이트 목록 · 상세는 `canApply` 도 준다. 기존 UTC 필드(`recruitDeadlineAt` · `startAt`)는 그대로
> - **Query**: `GET /api/studies` · `GET /api/studies/{id}` 는 `timeZone`(기기 시간대 대체값). `GET /api/studies` 의 필터는 `recruitmentZone`(단일 IANA, OR · `all` · `unset` 포함). 백오피스 `GET /api/admin/studies(/{id})` 는 `displayTimeZone`
> - **필터 후보**: `GET /api/studies/recruitment-zones` (timezone §3.2)
> - 백오피스 목록 정렬 `TIMEZONE_ASC/DESC` 는 이름을 두고 `selected → all → unset` 순으로 바꿨다
>
> ERD: [STUDY](../../docs/erd/STUDY.md) · [STUDY_RECRUITMENT](../../docs/erd/STUDY_RECRUITMENT.md)
> Story PRD: [등록](../../01-planning/stories/study-create/PRD.md) · [수정·삭제](../../01-planning/stories/study-edit/PRD.md) · [공개](../../01-planning/stories/captain-publish-study/PRD.md) · [다음 기수](../../01-planning/stories/captain-reregister-cohort/PRD.md) · [운영 콘솔 목록](../../01-planning/stories/captain-list-all-studies/PRD.md) · [사용자 상세](../../01-planning/stories/crew-view-study-detail/PRD.md) · [운영 현황](../../01-planning/stories/study-detail/PRD.md) · [목록](../../01-planning/stories/crew-browse-studies/PRD.md)
> 갱신: 2026-12-23 — 스터디를 등록한 캡틴의 표기를 「작성자」에서 「생성자」로 통일. 칼럼(`CREATED_BY`) · 정렬 값(`AUTHOR`)은 그대로
> 갱신: 2026-12-14 — 상세에 `canCreateNextCohort` 추가 (백오피스 상세만 판정, 사이트 상세는 늘 false). 「다음 달 기수 만들기」 버튼을 닫을지 정한다 (ZAPP #172, [club-cohort](../club-cohort/spec.md#다음-달-기수-만들기))
> 갱신: 2026-12-06 — [운영 종료](#스터디-운영-종료) `POST /api/admin/studies/{studyId}/close` 추가 (`ENDED → CLOSED`, 그 프로그램의 최신 기수만, 되돌릴 수 없음). 상세에 `canClose` · `closeBlockedReason` 추가. 오류 코드 `STUDY_NOT_ENDED` · `STUDY_NOT_LATEST_COHORT` · `STUDY_ALREADY_CLOSED` (ZAPP #196, [POL-0002](../../01-planning/_registry/policies/POL-0002-study-status.md#판정-규칙))
> 갱신: 2026-12-06 — 백오피스 등록 · 수정이 종료일(`endAt`)을 받는다. 날짜만 보내면 그다음 날 0시에 끝난다. 지금보다 이르거나 진행 시작일보다 이른 종료일, 모집 마감일과 같은 날이거나 그 전인 종료일은 400, 끝난 스터디의 종료일 변경은 409 `STUDY_ENDED`. 사이트 수정은 `endAt` 을 받지 않는다. 상세에 `endDate` · `canChangeEndAt` 추가. 등록은 어긴 필드를 저장 전에 모두 모아 답한다 (ZAPP #195 · #199, [POL-0002](../../01-planning/_registry/policies/POL-0002-study-status.md#판정-규칙))
> 갱신: 2026-11-16 — 등록 시 `STUDY.OWNER_CAPTAIN_ID`(담당 캡틴)도 채운다. `CREATED_BY` 는 등록자 기록만 ([share 11-16](../../docs/share/2026-11-16-owner-captain-assignable.md))
> 생성일: 2026-09-08 (GET) · 2026-09-11 (POST 절 추가)
> 갱신: 2026-09-19 — 신청 폼·제출·결과 API 는 [study-application/spec.md](../study-application/spec.md) 로 분리
> 갱신: 2026-09-20 — STUDY_COHORT 테이블 폐기. 코호트 필드는 STUDY 로 통합, 모집 마감은 STUDY_RECRUITMENT 로 분리. 응답·요청 구조 반영
> 갱신: 2026-09-22 — 스키마 정리 제안 반영(**백엔드 미반영, 제안 단계**): `STUDY_KIND` 를 STUDY_PROGRAM 으로 이동, `SLUG`·`IS_HIDDEN`·`PUBLISH_AT`·`STUDY.CAPACITY`·`STUDY_DELIVERY_FORMAT` 삭제, 공개 = `STUDY_RECRUITMENT.START_AT` 유무, 상태 5단계, 상시 모집 폐지
> 갱신: 2026-09-22 — PATCH/DELETE 스펙 추가 (#117 을 이 스펙의 스키마 제안에 맞춰 반영: `isHidden` 삭제, `studyKind` 는 STUDY_PROGRAM 소속이라 수정 불가, `recruitDeadline` null 불가, `capacity`·`startAt`·`discordChannelUrl`·`driveUrl` 수정 항목 추가)
> 갱신: 2026-09-23 — `timezone` 필드 추가(**제안 단계, 백엔드 미반영**): 등록 폼에서 운영자가 KST/PST/동시 진행 중 직접 고르는 선택 입력. GET/POST/PATCH 세 곳에 반영. 운영 콘솔 목록에 컬럼 추가. 이 필드가 생기기 전 데이터는 값이 없어 사이트가 일정·킥오프 문구로 추정하거나 「시간대 미정」으로 보인다 — [crew-browse-studies PRD](../../01-planning/stories/crew-browse-studies/PRD.md#3-시간대-필터)
> 갱신: 2026-09-24 — **공개 판정 정정**(PR #129 리뷰): 「공개 = `START_AT` 유무」를 「공개 = `STATUS != DRAFT`」로 바꾼다. `START_AT` 은 `STATUS` 와 별개 필드라 한쪽만 바뀌는 동기화 버그 여지가 있고, 지금 등록 API가 `START_AT=now` 를 채우는 별도 버그와도 얽혀 있었다 — `STATUS` 하나로 판정하면 두 문제 다 공개 여부에는 영향을 주지 않는다. 상세: [ERD](../../docs/erd/STUDY.md#공개-여부) · [POL-0002](../../01-planning/_registry/policies/POL-0002-study-status.md#공개-여부)
> 갱신: 2026-09-27 — 백오피스 정보 탭 연동. GET 응답에 `programId`·`oneLineSummary`·`schedule`·`discordChannelUrl`·`driveUrl` 추가, PATCH 가 `capacity`·`startAt`·`discordChannelUrl`·`driveUrl` 을 받는다(`null` = 비움, 키 생략 = 유지). **정원 저장 위치는 아직 `STUDY.CAPACITY`** 다 — 아래 「스터디 수정」 참고. `timezone` 은 컬럼이 없어 여전히 미구현
> 갱신: 2026-09-28 — category 유효값 표를 11종(`StudyCategory` enum)으로 정정
> 갱신: 2026-09-29 — 팀 결정: 스터디 상세도 백오피스용 `GET /api/admin/studies/{studyId}` 를 따로 둔다. 운영 콘솔은 이 경로를, 사용자 사이트 상세는 캡틴·네비게이터에게만 DRAFT 를 보여 준다
> 갱신: 2026-09-29 — **관객별 엔드포인트로 나눈다**: 백오피스가 부르는 것은 `/api/admin/studies`(`AdminStudyController`, 캡틴만), 사용자 사이트는 `/api/studies`. 두 관객이 다 하는 일(목록·상세·수정)만 경로가 둘이고 로직은 `StudyService` 를 공유한다. 등록·삭제·공개는 `/api/admin` 으로 옮긴다. 근거·순서: 아래 「관객별 엔드포인트」
> 갱신: 2026-09-29 — **생성자(`CREATED_BY`) 추가 (제안 단계, 백엔드 미반영)**: 스터디를 등록한 계정을 서버가 기록한다. 운영 콘솔 목록에 「생성자」 열을 넣고 「출석률」 열을 뺐다 — [captain-list-all-studies PRD](../../01-planning/stories/captain-list-all-studies/PRD.md)
> 갱신: 2026-09-30 — 스터디 상세 FE 구현 완료(`StudyDetailView` + `useStudyDetail` 훅이 `GET /api/studies/{studyId}` 를 직접 호출). `sort` 파라미터 없음 확정 — 목록은 항상 최신순 고정.
> 갱신: 2026-10-05 — 스키마 정리 반영(V26~V30): 정원은 최신 모집 회차(`RECRUITMENT_CAPACITY`), `SLUG`·`IS_HIDDEN`·`STUDY_DELIVERY_FORMAT` 삭제, `CREATED_BY` 추가. 목록 단계 필터도 최신 회차 신청 수 기준
> 갱신: 2026-10-24 — `timezone` 구현(V40 `STUDY.TIMEZONE`). 등록·수정(사이트·백오피스)이 받고 상세가 준다. 목록·시간대 필터는 고른 값이 있으면 그 값, 없으면 `schedule` 문구로 판정한다
> 갱신: 2026-12-23 — 상세 응답에 `captainNickname`(담당 캡틴의 닉네임만) · `viewCount` 와 `POST /api/studies/{studyId}/views` 추가. 퍼널·계측: 이벤트 추가 없음
> 갱신: 2026-10-30 — `STUDY_RECRUITMENT.START_AT` NULL 허용(V49). 등록은 비워 두고 공개할 때 채우며, 공개 취소하면 비운다 — 등록 직후 신청 폼이 「모집이 시작되어」로 잠기던 버그를 고친다. 기존 DRAFT 스터디의 값도 V49 가 비운다
> 갱신: 2026-12-23 — 백오피스 스터디 상세 `closesOnPublish` · `canLinkDiscord` · `creatorNickname` · `createdAtFormatted` (구현 PR #682)
> 갱신: 2026-12-27 — 목록 조회를 코드대로 적는다: 정렬은 단계 순·같은 단계에서는 최근 등록 순, `status` 4단계, `recruitDeadlineBefore` · `offset` · `limit`

## 엔드포인트 목록

**사용자 사이트 — `/api/studies` (`StudyController`)**

| Method | Path | 설명 | 인증 | 상태 |
|--------|------|------|------|------|
| GET | /api/studies | 스터디 목록 (DRAFT 제외) | X | 구현완료 |
| GET | /api/studies/{studyId} | 스터디 상세 조회 — DRAFT 는 캡틴·그 스터디 네비게이터에게만, 그 밖엔 404 | 선택 | 구현완료 |
| POST | /api/studies/{studyId}/views | 공고 열람 기록 — 조회 수를 돌려준다 | X | 구현완료 |
| PATCH | /api/studies/{studyId} | 스터디 수정 (네비게이터가 맡은 스터디를). 종료일(`endAt`)은 받지 않는다 | O (캡틴·네비게이터) | 구현완료. 부르는 사이트 화면은 아직 없다 |

**백오피스 — `/api/admin/studies` (`AdminStudyController`, 캡틴만)**

| Method | Path | 설명 | 인증 | 상태 |
|--------|------|------|------|------|
| GET | /api/admin/studies | 스터디 목록 (DRAFT 포함, `category`·`studyKind`·`status`·`statuses`·`studyId`·`offset`·`limit` 등) | O (ADMIN) | 구현완료 — 콘솔 목록이 부른다 |
| GET | /api/admin/studies/search | 가벼운 스터디 검색 — ID·제목만 (`keyword` 필수, `studyKind`·`statuses` 선택) | O (ADMIN) | 구현완료 — 등록 창 「복제할 스터디」 검색이 부른다 |
| GET | /api/admin/studies/{studyId} | 스터디 상세 (DRAFT 포함) | O (ADMIN) | 구현완료 — 콘솔 상세가 부른다 |
| POST | /api/admin/studies | 스터디 등록 (새 프로그램) | O (ADMIN) | 구현완료 — 옛 `POST /api/studies` 는 없앴다 · `studyProgramId` 를 보내면 400 (AC-7) |
| GET | /api/admin/study-programs | 프로그램 목록 (`studyKind` 필수). `programId`·`title`·`latestStudyId` 만 준다 | O (ADMIN) | 구현완료 · 지금 부르는 화면 없음 (등록 모달의 「기존 클럽의 새 기수」 드롭다운을 없앴다) |
| PATCH | /api/admin/studies/{studyId} | 스터디 수정 | O (ADMIN) | 구현완료 — 사이트용과 로직 공유, 콘솔 정보 탭이 부른다 |
| DELETE | /api/admin/studies/{studyId} | 스터디 삭제 | O (ADMIN) | 구현완료 — 옛 `DELETE /api/studies/{studyId}` 는 없앴다 |
| POST | /api/admin/studies/{studyId}/publish | 스터디 공개 (= 모집 시작) | O (ADMIN) | 구현완료 |
| POST | /api/admin/studies/{studyId}/unpublish | 공개 취소 | O (ADMIN) | 구현완료 |
| POST | /api/admin/studies/{studyId}/close | [운영 종료](#스터디-운영-종료) (`ENDED → CLOSED`) | O (ADMIN) | 구현완료 |

신청 폼 설계 · 신청 제출 · 신청 결과 · 디스코드 연동은 [study-application/spec.md](../study-application/spec.md). 옛 경로 `PATCH /api/studies/{studyId}/cohorts/{cohortId}/application-form` 은 폐기.

> 프로그램을 따로 등록·수정하는 길은 없다 — 프로그램은 제목·종류뿐이고 기수 없는 프로그램은 의미가 없어 생성은 스터디 등록이 함께 한다 ([STUDY_PROGRAM](../../docs/erd/STUDY_PROGRAM.md)). 위 목록 하나만 둔 이유다.

> **STUDY_COHORT 폐기**: 이 스펙은 초기에 `STUDY_COHORT` 테이블을 별도로 두었으나, 실제 도메인 모델은 코호트 필드를 `STUDY` 에 통합했다. 모집 마감·정원은 `STUDY_RECRUITMENT` 가 담당한다.

상태: `스펙작성중` → `스펙확정` → `구현중` → `구현완료`

> 목록·상세 응답의 `recruitStatus`(모집중/모집마감 파생 판정)와 `currentApplicants`
> 의 집계 기준은 [study-recruit-status/spec.md](../study-recruit-status/spec.md) 가 정본이다.

### 관객별 엔드포인트

> 규칙: [endpoint-convention](../../docs/backend-development-guide/api/endpoint-convention.md#관객으로-경로를-가른다--apiadmin) ·
> [docs/share/2026-09-24](../../docs/share/2026-09-24-admin-api-path.md) · 권한: [POL-0001](../../01-planning/_registry/policies/POL-0001-roles.md)

**백오피스가 부르는 API 는 `/api/admin` 아래 둔다.** 백오피스에는 캡틴만 들어온다(POL-0001).
**같은 일을 사용자 사이트에서도 하면 그 일만 경로를 하나 더 둔다** — 권한 판정이 다르기 때문이다.

| 하는 일 | 백오피스 (캡틴) | 사용자 사이트 | 경로가 둘인 이유 / 하나인 이유 |
|---|---|---|---|
| 목록 | DRAFT 포함 | DRAFT 제외 | 보이는 범위와 조건·응답 모양이 다르다 |
| 상세 | DRAFT 포함 | DRAFT 는 캡틴·그 스터디 네비게이터에게만 | 네비게이터는 백오피스에 못 들어와 사이트에서 맡은 스터디를 읽고 고친다. 그 밖의 사람에게 DRAFT 는 404 — `StudyApplicationFormService#getForm` 과 같은 방식 |
| 수정 | 캡틴 | 캡틴 · 맡은 스터디의 네비게이터 | POL-0001 — 네비게이터도 「스터디 정보 수정」 권한이 있지만 백오피스엔 못 들어온다 |
| 등록 · 삭제 · 공개 | 캡틴 | — | 캡틴만 하는 일(POL-0001 「사이트 전체」). 쓰지 않을 사이트 경로를 만들지 않는다 |

**새 엔드포인트가 필요한 이유** ([common-guide](../../docs/common-guide.md) — 기존 API 로 안 되는 이유): 수정 경로 하나에
「캡틴만」과 「캡틴·네비게이터」 두 판정이 섞이면 호출 화면으로 분기해야 한다 — 규약이 금지하는 권한 우회 지점이다.
등록·삭제는 캡틴만 하는 일이라 백오피스 경로에만 둔다.

#### 원본에서 복사해 등록 (ST-042 · 스펙작성중)

기존 `POST /api/admin/studies`를 확장한다. 다음은 복제 기능의 구현 계약이며, 일반 등록의 기존 계약은 유지한다.

| 조건 | 처리 |
| --- | --- |
| `sourceStudyId` 생략 또는 null | 기존 등록 분기. 기존 API와 동일하게 마감일 생략·null 허용. 값이 있으면 미래 시각 검증 |
| `sourceStudyId` 지정, `studyProgramId` 생략 또는 null, `studyKind` 생략 또는 `STUDY` | 캡틴 권한을 확인하고 서버에서 원본을 조회한다. 일반 STUDY의 ENDED·CLOSED만 복제할 수 있다. 원본 검색과 등록 검증은 종료 시각을 반영한 상태로 판단한다. 공개 스터디는 종료 시각이 되면 스케줄러가 ENDED를 저장하기 전에도 복제할 수 있다 |
| 복제에 `studyKind=CLUB` 지정 | 잘못된 등록 모드 조합으로 400. 생성 작업을 시작하지 않는다 |

복제 원본은 [스터디 검색](#스터디-검색-백오피스) `GET /api/admin/studies/search?keyword=…&studyKind=STUDY&statuses=ENDED,CLOSED` 으로 찾는다. 프론트는 글을 치다 멈추면 부르고, 검색어가 비어 있으면 부르지 않는다.

- **AC-1 · 글과 모집 값.** 제목·한 줄 소개·상세 설명·카테고리는 편집 후 제출한 값을 저장한다. 제목 중복을 허용한다. 모집 마감일·정원·일정·시작일·종료일·킥오프 일시·디스코드·드라이브는 원본에서 상속하지 않는다. `kickoffAt` 은 선택이며, 보내면 새 킥오프 회차를 요청 값으로 만든다. 종료일은 새 모집의 `endAt`을 사용하며, 비우면 종료일 없이 등록한다. 복제할 때 `recruitDeadline`은 필수이며 기존 미래 시각 검증을 따른다. 진행 시작일은 일반 등록과 같은 규칙을 따른다 — 마감일 앞이어도 된다(진행 중에도 모집할 수 있다, ST-049).
- **AC-2 · 썸네일 수명.** 복제 요청의 `keepSourceThumbnail`은 기본 true다. true면 원본 이미지를 새 키로 복사하고, false면 `thumbnailFileId`가 있으면 새 이미지, 없으면 기본 이미지를 사용한다. true와 새 파일 ID를 함께 보내면 400이다. 기존 일반 등록의 `thumbnailFileId` 계약은 유지한다. 유지 시 서버가 원본으로부터 이미지를 확보한다. 다른 캡틴이 올린 파일도 원본 스터디의 복제 권한으로 처리한다. 새 이미지를 선택한 경우 기존 업로드 계약의 `thumbnailFileId`를 검증해 사용한다. 원본 또는 복제본의 썸네일을 나중에 교체·제거하거나 스터디를 삭제해도 **다른 쪽의 이미지 URL에서 실제 파일을 계속 읽을 수 있어야 한다.** 기존 교체 경로가 이전 파일을 삭제하므로 URL 문자열만 복사하는 구현은 이 조건을 충족하지 않는다. 서버에서 원본 파일을 새 키로 복사하여 수명을 독립시킨다.
- **AC-3 · 신청 질문.** 서버가 원본에서 질문 순서·유형·문구·필수 여부·선택지·기타 허용·도움말·플레이스홀더를 읽어 복제한다. 원본 폼 제목·폼 설명·응답·신청자·참여자·반·출석은 복사하지 않는다. 질문이 없으면 빈 폼으로 등록한다. 복제 후 한쪽의 질문을 수정해도 상대 질문은 그대로다.
- **AC-4 · 저장과 실패.** 새 프로그램, DRAFT 스터디, 모집 정보, 새 기본 반과 질문을 하나의 등록 트랜잭션에서 저장한다. 질문 저장 등 중간 실패 시 모두 롤백하고 원본을 보존한다. 커밋 실패 시 디스코드 연동을 시작하지 않으며, 복제를 위해 별도 생성한 파일이 있다면 실패 시 정리한다.
- **AC-5 · 성공 응답.** 기존 등록처럼 본문 없는 `201 Created`와 `Location: /api/admin/studies/{새 studyId}`를 반환한다. 백오피스는 Location의 ID로 상세를 연다.

**백엔드 인수 테스트 (구현 시)**

1. 기존 일반 등록 요청을 그대로 재실행한다. 복제의 마감일 생략·null은 400으로 거절한다.
2. ENDED·CLOSED 각각에서 동일 제목으로 등록하고 원본과 다른 프로그램·스터디 ID, DRAFT 상태, 응답 Location을 확인한다. 권한 없음, 없는 원본, 진행 중 원본, 클럽 원본, 모드 조합 오류에서는 생성 건수가 증가하지 않아야 한다.
3. 원본 썸네일을 유지해 복제한 뒤 원본/복제본을 번갈아 교체·삭제하는 독립 케이스에서 상대 이미지의 실제 조회 성공을 검증한다. 원본 이미지 없음, 명시적 제거, 새 업로드 교체도 확인한다.
4. 선택지·필수 여부가 있는 질문과 응답이 있는 원본으로 복제한다. 질문 정의만 복사되고 응답 건수는 0인지, 빈 폼 원본도 등록되는지 확인한다.
5. 질문 저장 중 실패를 주입한다. 프로그램·스터디·모집·기본 반의 건수가 모두 이전과 같고 원본 질문·이미지가 유지되는지 확인한 뒤 같은 입력으로 재시도한다.
6. 복제 요청의 마감일 누락·null·과거 시각은 400으로 거절하고 미래 마감일은 해당 순간까지 모집한다.
   `kickoffAt` 없이도 복제되며, 보낸 경우 복제본의 킥오프는 요청 값이고 원본 킥오프는 바뀌지 않는다.
7. 종료 시각이 됐지만 저장 상태가 OPEN인 일반 스터디에서 상세의 `canCopy`, 원본 검색 결과 포함 여부, 복제 등록 허용 여부가 일치하는지 확인한다. 종료 시각이 지난 DRAFT와 종료된 클럽은 모두 복제할 수 없다.

[ST-042 PRD](../../01-planning/stories/captain-reuse-ended-study/PRD.md)

**사이트 상세가 권한을 보는 이유**: 사이트 상세는 원래 공개 경로지만, 네비게이터가 맡은 DRAFT 스터디를 사이트에서 읽어야
고칠 수 있다. 가르는 기준이 「어느 화면에서 불렀나」가 아니라 **「호출자가 누구인가」**(토큰의 계정)라서 규약이 금지하는
분기가 아니다. 공개 경로에도 JWT 필터가 돌아 토큰이 있으면 계정을 안다. 권한이 없으면 403 이 아니라 **404** — 공개 전
스터디가 있다는 사실도 드러내지 않는다.

#### 구현 모양 — 로직은 공유, 권한 검사는 관객마다

`StudyApplicationFormService` 와 같은 모양이다. 컨트롤러는 인증 주체를 꺼내 서비스의 **관객별 진입 메서드**를 부른다.
진입 메서드가 권한을 검사하고, 본문은 **권한을 모르는 private 메서드**로 공유한다.

```java
// StudyService (api.study) — 관객별 진입 메서드: 권한 검사 → 공유 본문

// 사이트 — DRAFT 가 아니면 누구나, DRAFT 는 캡틴·그 스터디 네비게이터만. 그 밖엔 404
@Transactional(readOnly = true)
public StudyDetailResponse getDetail(Long studyId, Long accountId) { // accountId: 비로그인이면 null
    Study study = findAny(studyId);
    if (study.getStatus() == StudyStatus.DRAFT
            && !studyCaptainGuard.isCaptainOrNavigator(accountId, studyId)) {
        throw new BusinessException(ErrorCode.NOT_FOUND, "스터디를 찾을 수 없습니다.");
    }
    return toDetail(study);
}

// 백오피스 — 캡틴만. DRAFT 포함
@Transactional(readOnly = true)
public StudyDetailResponse getDetailForBackOffice(Long accountId, Long studyId) {
    studyCaptainGuard.assertCaptain(accountId, "백오피스는 캡틴(ADMIN)만 접근할 수 있습니다.");
    return toDetail(findAny(studyId));
}

// 사이트 — 캡틴 또는 맡은 스터디의 네비게이터
@Transactional
public void updateFromSite(Long accountId, Long studyId, StudyUpdateRequest request) {
    studyCaptainGuard.assertCaptainOrNavigator(accountId, studyId, "스터디 수정 권한이 없습니다.");
    applyUpdate(findAny(studyId), request);
}

// 백오피스 — 캡틴만
@Transactional
public void updateFromBackOffice(Long accountId, Long studyId, StudyUpdateRequest request) {
    studyCaptainGuard.assertCaptain(accountId, "스터디 수정 권한이 없습니다.");
    applyUpdate(findAny(studyId), request);
}

// create(accountId, request) · delete(accountId, studyId) — 캡틴 전용이라 진입 메서드 하나. 첫 줄이 assertCaptain

// 공유 본문 — 권한 검사를 하지 않는다
private void applyUpdate(Study study, StudyUpdateRequest request) {
    // 검증 · 필드 반영 · 최신 모집 회차 UPDATE (지금 update 의 본문)
}

private StudyDetailResponse toDetail(Study study) {
    return StudyDetailResponse.from(study, applicantCount(study), latestRecruitDeadlineAt(study));
}
```

`findAny` 는 없으면 404 인 조회 헬퍼다. 상태를 먼저 봐서 공개 스터디에는 권한 조회를 하지 않는다. `isCaptainOrNavigator` 는 예외 대신 참·거짓을 돌려주는 `StudyCaptainGuard` 메서드다.

- **공유 본문 안에 한쪽 관객의 규칙을 넣지 않는다.** 지금 `update` 는 안에서 `assertCaptainOrNavigator` 를 부른다 —
  백오피스 경로가 이걸 그대로 부르면 네비게이터가 `/api/admin` 을 통과한다
- 권한 검사는 전부 `StudyCaptainGuard` 로. 지금 `create`·`delete` 의 `SystemRole.ADMIN` 직접 비교는 `assertCaptain` 으로 바꾼다
- 이름 접미사(`FromSite`·`FromBackOffice`·`ForBackOffice`)는 **경로가 둘인 일에만** 붙인다. 캡틴 전용인 `create`·`delete` 는 그대로
- 요청 DTO(`StudyCreateRequest`·`StudyUpdateRequest`)와 상세 응답(`StudyDetailResponse`)은 두 경로가 같이 쓴다.
  백오피스에만 필요한 필드가 생기면 그때 백오피스 응답을 따로 둔다 (목록은 이미 `BackofficeStudyListResponse` 로 따로다)
- 컨트롤러·DTO·서비스는 모두 `api.study` 패키지 — [module-structure](../../docs/backend-development-guide/module-structure.md#package-convention)
- 권한은 `@PreAuthorize(hasRole)` 가 아니라 `StudyCaptainGuard` 로 본다 — `hasRole` 로 올리는 건 [docs/share/2026-09-24](../../docs/share/2026-09-24-admin-api-path.md)에서 다음 작업으로 미뤘다

#### 이전 순서

스테이지가 중간에 깨지지 않게 **새 경로를 먼저 열고 → 화면을 옮기고 → 옛 경로를 닫는다.**

1. ✅ **백엔드 — 추가**: `AdminStudyController` 에 `GET /{studyId}` · `POST` · `PATCH /{studyId}` · `DELETE /{studyId}`. 옛 경로는 그대로 둔다
2. **백오피스 프론트**: `features/studies/queries.ts` 의 상세·수정·삭제를 `/api/admin/studies/{id}` 로 바꾼다.
   ✅ 상세·수정·삭제는 옮겼다. **목록은 남았다** — `GET /api/admin/studies` 가 `status`·페이지를 지원하지만 교체 여부는 팀 확인 중이다.
   등록 모달(`StudyCreateDialog`, `TODO(api)`)은 처음부터 `POST /api/admin/studies`
3. ✅ **백엔드 — 제거**: `StudyController` 의 `POST` · `DELETE` 를 없앤다. `PATCH` 는 `updateFromSite` 로 연결.
   옛 `POST` 는 부르는 화면이 없었고 옛 `DELETE` 를 부르던 콘솔은 2단계에서 같이 옮겨서, 과도기 없이 한 번에 뺐다
4. ✅ **백엔드 — 사이트 상세 권한별 공개 범위**: DRAFT 는 캡틴·그 스터디 네비게이터에게만. 숨김 플래그(`IS_HIDDEN`)는 V27 에서 삭제했다.
   (한때 상세를 사이트 경로 하나로 합쳤다가, 팀 결정으로 백오피스 상세를 다시 뒀다 — 2026-09-29)

#### 테스트

[testing-guide](../../docs/backend-development-guide/testing-guide.md) 대로 **엔드포인트마다** 통합 테스트 = 성공 1건 + 실패 코어.

| 엔드포인트 | 성공 | 401 | 400 | 403 | 404 |
|---|---|---|---|---|---|
| `GET /api/admin/studies/{id}` | DRAFT 도 200 | 토큰 없음 | — | 크루 · **네비게이터** | 없는 id |
| `POST /api/admin/studies` | 201 + `Location` | 토큰 없음 | 필수 누락 | 크루 · 네비게이터 | — |
| `PATCH /api/admin/studies/{id}` | 204 | 토큰 없음 | 검증 실패 | 크루 · **네비게이터** | 없는 id |
| `DELETE /api/admin/studies/{id}` | 204 | 토큰 없음 | — | 크루 · 네비게이터 | 없는 id |
| `PATCH /api/studies/{id}` | 네비게이터 204 | 토큰 없음 | 검증 실패 | 크루 · 다른 스터디 네비게이터 | 없는 id |
| `GET /api/studies/{id}` | 공개 200 · DRAFT 는 캡틴·그 스터디 네비게이터 200 | — | — | — (403 대신 404) | 없는 id · DRAFT 를 크루·다른 스터디 네비게이터·비로그인이 조회 |

굵게 표시한 칸이 이번 분리의 핵심이다 — **네비게이터가 `/api/admin` 에서는 403** 이어야 한다.
사이트 상세의 권한별 공개 범위는 `StudyDetailVisibilityIntegrationTest` 가 덮는다.
진입 메서드별 역할 조합(캡틴·네비게이터·크루·비로그인)은 `StudyServiceTest` 단위 테스트로 덮는다.

---

## 스터디 목록 조회

### 기본 정보

- **Method**: GET
- **Path**: `/api/studies`
- **인증**: 불필요 (공개)
- **설명**: 공개된 스터디 목록을 조회한다

### 상태

구현완료 — DB 기반으로 동작 중 (카테고리·상태·키워드·마감일 필터 포함). 필드 단위 응답 스펙은 미작성.

### Query Parameters

| 이름     | 타입   | 필수 | 설명                                                                                                                              |
| -------- | ------ | ---- | --------------------------------------------------------------------------------------------------------------------------------- |
| keyword  | String | N    | 제목·소개 부분일치 검색 (대소문자 무관)                                                                                           |
| status   | String | N    | 단계 필터. `RECRUITING` / `UPCOMING` / `ONGOING` / `CLOSED`                                                                       |
| recruitmentZone | String | N | 모집 시간대 필터 — IANA 하나. `selected` 에 그 지역이 있거나 `all` · `unset`(모집 회차 없음 포함)이면 나온다. 무효 · 오프셋 값은 400 (timezone §3.2) |
| timeZone | String | N | 시각 표시 대체값(기기 시간대). 로그인 회원은 프로필이 먼저 (timezone §3.4) |
| category | String | N    | 분야 필터 (API enum 값, 예: `AI_ML`·`ALGORITHM`). 유효값은 [CATEGORY_DISPLAY](../../frontend/packages/utils/src/constants.ts) 참고 |
| recruitDeadlineBefore | Instant | N | 지금 신청할 수 있고 모집 마감이 이 시각 전인 스터디만 |
| offset | int | N | 건너뛸 건수. 기본 0, 음수는 0 |
| limit | int | N | 받을 건수. 기본 20. 컨트롤러에 상한 검증 없음. 사용자 사이트는 100을 보낸다 |

> **응답의 킥오프**: 항목마다 `kickoffAt`(UTC, 없으면 null)과 `kickoffAtFormatted`(`FormattedInstant`)를 싣는다. 킥오프 반의 첫 회차 예정 시각이며 클럽은 늘 null 이다. 카드는 신청을 받는 시작 전 스터디에만 보인다.

> **정렬**: 고르는 정렬은 없다 — 모집 중 → 시작 예정 → 진행 중 → 종료, 같은 단계에서는 최근 등록 순(`studyId` 내림차순).
>
> **응답**: `{ items, total, offset, limit, displayTimeZone }`.

> **공개 기준**: 목록에는 `STATUS != DRAFT` 인 스터디만 나온다. 별도 숨김 플래그는 없다(`IS_HIDDEN` 은 V27 에서 삭제)
> (`STATUS` 가 5단계라 `= OPEN` 만으로는 `ONGOING`·`ENDED`·`CLOSED` 를 놓친다).
> **모집 시작 일자(`START_AT`) 는 공개 판정에 쓰지 않는다** — `STATUS` 와 별개 필드라 동기화가 어긋날
> 수 있어서다([ERD](../../docs/erd/STUDY.md#공개-여부) 참고). `status` 필터 값은 `STATUS` 가 아니라 4단계(`StudyPhase`)다.
>
> **사이트 상태 표기**: `DRAFT` 안 보임 / `OPEN` = 모집 중 / `ONGOING` = 진행 중 / `ENDED`·`CLOSED` = 종료 ([ERD](../../docs/erd/STUDY.md#사용자-사이트-표기)).
>
> **FE 사용처 갱신(2026-09-22)**: 사용자 사이트 목록·상세 카드가 시작일(`startAt`)·시간대를 항상
> 표시한다. 필드 단위 응답 스펙을 쓸 때 `startAt` 을 반드시 포함할 것 — 상세 조회 응답과 같은 소스
> (`STUDY.START_AT`)다. 모집 마감일은 카드에 따로 텍스트로 두지 않고, 상단 상태 배지(`모집중 (D-N)`·
> `모집중`·`시작 예정`·`진행중`·`종료`)로만 표현한다 — `recruitDeadline`·`recruitStatus` 로 계산한다.
> D-N 산정은 `recruitDeadline` 하나면 된다. 목록에서는 정렬·신청하기·찜을 더 이상 제공하지 않는다
> (둘러보기 전용으로 축소, 신청은 상세에서만 한다). playground 근거:
> [crew-browse-studies PRD](../../01-planning/stories/crew-browse-studies/PRD.md).
>
> **운영 콘솔 목록 갱신(2026-09-22)**: 「진행 일정」(`schedule`, 자유 텍스트) 열을 빼고 **스터디 시작일**
> (`startAt`) 열을 넣었다 — 정렬·필터를 걸 수 있는 값이라야 목록에 둔다는 원칙에 맞춘다. **종류**
> (`studyKind`) 열과 드롭다운 필터도 추가했다 — 기수가 아니라 프로그램의 속성이지만 운영자가 클럽만
> 걸러 보는 일이 많다. **시간대**(`timezone`) 열도 추가했다(2026-09-23) — 등록 폼에서 운영자가
> 직접 고르는 값이라 KST/PST 문구를 추정할 필요가 없어졌다. 이 화면의 정본 Story PRD 는 사내
> 워크스페이스에 있다(PUBLIC 레포라 링크 생략 — [AGENT.md](../../AGENT.md)); 이 repo 안의 정본은
> playground 화면 명세다:
> [studies/spec.ts](../../frontend/apps/playground/src/app/(proto)/proto/console/studies/spec.ts).
>
> **운영 콘솔 목록 갱신(2026-09-29)**: **생성자** 열을 추가하고 **출석률** 열을 뺐다. 생성자는 등록한
> 캡틴의 닉네임(`ACCOUNT.NICKNAME`)이고 `STUDY.CREATED_BY` 로 찾는다 — 컬럼이 없던 시절
> 등록된 스터디는 비어 있어 「—」로 보인다. 출석률은 기수 운영 화면(위 요약 카드 · 출석 탭)에서 본다 — 목록 응답에
> 넣지 않는다. 정본: [captain-list-all-studies PRD](../../01-planning/stories/captain-list-all-studies/PRD.md)

---

## 스터디 목록 조회 (백오피스)

- **Method / Path**: `GET /api/admin/studies` — `AdminStudyController` · 구현완료
- **인증**: `ACCOUNT.SYSTEM_ROLE=ADMIN` (`assertCaptain`)
- **Query**: `category`(StudyCategory) · `studyKind`(STUDY/CLUB) · `status`(StudyStatus) · `statuses`(쉼표로 구분한 StudyStatus 목록 — `status` 와 함께 쓰거나 비우면 400) · `studyId`(Long) — 모두 선택. 검색·필터·정렬(`visibility` · `recruitStatus` · `recruitFilter` · `keyword` · `hasApplicationForm` · `sort`)은 [dashboard §4.4](../dashboard/spec.md). `offset`(기본 0) · `limit`(기본 20, 1~100) 페이지네이션 지원
- **설명**: DRAFT 포함 전 상태. 등록 직후 스터디가 여기 나온다
- **Response — 200**: `{ items: [{ studyId, programId, title, status, category, studyKind, recruitmentCapacity, currentApplicants, recruitStatus, recruitmentStartAt, recruitDeadlineAt, recruitDeadlineFormatted, startAt, startAtFormatted, recruitmentTimeZones, recruitmentTimeZoneLabel, hasApplicationForm, authorNickname, ownerCaptain, cohortMonth }], total, displayTimeZone, offset, limit }` (`BackofficeStudyListResponse`)
  - `recruitmentTimeZones` · `recruitmentTimeZoneLabel` — 최신 모집 회차의 값 그대로. 모집 회차가 없으면 `unset`. 일정 문구로 추정하지 않는다 ([captain-list-all-studies](../../01-planning/stories/captain-list-all-studies/PRD.md) 2-3). `recruitDeadlineFormatted` · `startAtFormatted` · 최상위 `displayTimeZone` 은 Query `displayTimeZone`(헤더) → 저장된 헤더 → 프로필 → 서울 (timezone §3.4)
  - `cohortMonth`: `"2027-01" | null`. 클럽 기수의 달(`Study.clubCohortMonth()`). 스터디는 `null`. 표시 시간대로 바꾸지 않는다
  - `authorNickname` — 등록한 캡틴의 닉네임(`STUDY.CREATED_BY` → `ACCOUNT.NICKNAME`). 기록이 없으면 `null` (2026-10-31)
  - `ownerCaptain`: `{ accountId, nickname } | null`. `STUDY.OWNER_CAPTAIN_ID` → `ACCOUNT`, [참여 명단의 `ownerCaptain`](../study-group/spec.md)과 같은 모양이다. 담당 캡틴이 없으면 `null`
  - `sort` 의 `OWNER_CAPTAIN_ASC` · `OWNER_CAPTAIN_DESC`: 닉네임순, 값이 없는 행은 맨 뒤, 같으면 `studyId` 오름차순
- **프론트엔드 사용처**: back-office-front 스터디 관리 목록 — `lib/api.ts` `fetchStudies`(전부) · `fetchStudyListPage`(서버 페이지), 화면 `features/studies/StudiesTable.tsx`

---

## 스터디 검색 (백오피스)

- **Method / Path**: `GET /api/admin/studies/search` — `AdminStudyController` · 구현완료
- **인증**: `ACCOUNT.SYSTEM_ROLE=ADMIN` (`AdminStudyController` 의 `@RequireAdmin` → `AdminGuardInterceptor` → `StudyCaptainGuard.assertCaptain`). 아니면 403 `FORBIDDEN`
- **설명**: 고르는 칸에 쓰는 가벼운 검색. 제목 또는 한 줄 소개로 찾아 `STUDY` 의 ID·제목과 건수만 읽는다 — 모집·명부·생성자를 조회하지 않는다. 거르기 조건은 [스터디 목록 조회 (백오피스)](#스터디-목록-조회-백오피스)와 같다
- **Query**:

| 이름 | 타입 | 필수 | 설명 |
|---|---|---|---|
| keyword | String | O | 제목·한 줄 소개의 부분 검색. 앞뒤 공백 제거, 대소문자 구분 없음, `%`·`_` 도 글자로 찾는다. 없거나 비면 400 |
| studyKind | STUDY / CLUB | X | 생략 시 둘 다 |
| statuses | StudyStatus 목록 | X | 쉼표로 구분. 저장값이 아니라 종료 시각까지 읽은 지금 상태로 거른다. 생략 시 전체 |
| offset | int | X | 기본 0, 0 이상 |
| limit | int | X | 기본 20, 1~100 |

보낸 Query 가 빈 값이면 400 이다.

- **Response — 200**: `{ items: [{ studyId, title }], total, offset, limit }` — 제목이 `keyword` 와 같은 스터디(앞뒤 공백 제거·대소문자 무시) 먼저, 나머지는 스터디 ID 내림차순
- **Error**: 400 `INVALID_INPUT`(keyword 누락·빈 값, 빈 값 Query, 모르는 `studyKind`·`statuses` 값, offset·limit 범위) · 401 · 403 `FORBIDDEN`
- **프론트엔드 사용처**: back-office-front `features/studies/repository.ts` `searchStudies(keyword, { studyKind, statuses })` — 등록 창 「복제할 스터디」(`studyKind=STUDY&statuses=ENDED,CLOSED`, 최대 20건, 서버가 준 순서대로)

---

## 스터디 상세 조회

### 기본 정보

- **Method**: GET
- **Path**: `/api/studies/{studyId}`
- **인증**: 선택 — 없어도 공개 스터디는 보인다. 토큰(헤더 또는 쿠키)이 있으면 캡틴·그 스터디 네비게이터인지 보고 DRAFT 도 보여 준다
- **설명**: 스터디 ID 로 스터디 정보를 조회한다. 운영 콘솔은 아래 「스터디 상세 조회 (백오피스)」를 쓴다 ([사이트 상세가 권한을 보는 이유](#관객별-엔드포인트))

### Path Parameters

| 이름    | 타입 | 설명      |
| ------- | ---- | --------- |
| studyId | Long | 스터디 ID |

### Query Parameters

없음

### Request Body

없음

### Response — 200

실제 응답(`StudyDetailResponse`). 아래 필드 표의 `recruitDeadline` 은 응답에서 `recruitDeadlineAt` 이다.
`deliveryFormat` 은 스키마 정리로 제거되었다 — 프론트엔드 타입과 이 스펙 응답 예시 모두 포함하지 않는다.

```json
{
  "id": 1,
  "programId": 1,
  "programTitle": "알고리즘 스터디",
  "title": "알고리즘 스터디",
  "oneLineSummary": "매주 알고리즘 문제를 풀고 코드 리뷰합니다.",
  "description": "매주 알고리즘 문제를 풀고 코드 리뷰하는 스터디",
  "category": "ALGORITHM",
  "studyKind": "STUDY",
  "thumbnailUrl": "https://example.com/thumb.jpg",
  "captainNickname": "모카",
  "viewCount": 12,
  "status": "OPEN",
  "recruitStatus": "RECRUITING",
  "curriculum": "[{\"week\":1,\"topic\":\"배열\"}]",
  "capacity": 20,
  "currentApplicants": 18,
  "schedule": "매주 목 20:00 · 8주 과정",
  "recruitmentTimeZones": { "mode": "selected", "zones": ["Asia/Seoul", "America/Los_Angeles"] },
  "recruitmentTimeZoneLabel": "한국 미국 동시 진행",
  "canApply": true,
  "displayTimeZone": "Asia/Seoul",
  "recruitDeadlineAt": "2026-10-01T00:00:00Z",
  "recruitDeadlineFormatted": { "instant": "2026-10-01T00:00:00Z", "displayTimeZone": "Asia/Seoul", "localDate": "2026-10-01", "localTime": "09:00", "clock24": true, "abbreviation": "KST", "offsetLabel": "UTC+09:00", "dDay": 5 },
  "startAt": "2026-10-15T00:00:00Z",
  "endAt": "2026-12-15T15:00:00Z",
  "endDate": "2026-12-15",
  "canChangeEndAt": true,
  "canCopy": false,
  "canClose": false,
  "closeBlockedReason": null,
  "canCreateNextCohort": false,
  "discordChannelUrl": "https://discord.com/channels/123/456",
  "discordLinked": false,
  "driveUrl": "https://drive.google.com/drive/folders/abc",
  "closesOnPublish": false,
  "canLinkDiscord": false,
  "creatorNickname": "jamie",
  "createdAtFormatted": {
    "displayTimeZone": "Asia/Seoul",
    "localDate": "2026-07-01",
    "localTime": "10:00",
    "abbreviation": "KST",
    "offsetLabel": "UTC+9"
  }
}
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| id | Long | N | 스터디 ID | STUDY.ID |
| programId | Long | N | 스터디 프로그램 ID | STUDY.PROGRAM_ID |
| programTitle | String | N | 프로그램 제목. 콘솔 정보 탭이 읽기 전용으로 표시 | STUDY_PROGRAM.TITLE (PROGRAM_ID 로 조인) |
| title | String | N | 스터디 제목 | STUDY.TITLE |
| oneLineSummary | String | N | 한 줄 소개 | STUDY.ONE_LINE_SUMMARY |
| description | String | Y | 상세 소개 (마크다운 허용. 등록 시 「목표 / 진행 방식 / 참가 대상 / 특이사항」 기본 템플릿 — 미구현 · 다음 작업) | STUDY.DESCRIPTION |
| category | String | N | 분야 (enum). 유효값은 아래 표 참조 | STUDY.CATEGORY |
| studyKind | String | N | STUDY / CLUB. 프로그램의 종류 | STUDY_PROGRAM.STUDY_KIND (PROGRAM_ID 로 조인) |
| thumbnailUrl | String | Y | 썸네일 | STUDY.THUMBNAIL_URL |
| captainNickname | String | Y | 담당 캡틴의 닉네임. 비로그인에게도 준다. 담당 캡틴이 없으면 null. 사진·이메일 등 다른 계정 정보는 싣지 않는다 ([POL-0007](../../01-planning/_registry/policies/POL-0007-account-data.md)) | STUDY.OWNER_CAPTAIN_ID → ACCOUNT.NICKNAME |
| viewCount | Long | N | 이 공고를 본 사람 수 ([공고 열람 기록](#공고-열람-기록-조회-수)) | STUDY_VIEW — 서로 다른 `VIEWER_KEY` 수 |
| status | String | N | 라이프사이클 (enum). DRAFT / OPEN / ONGOING / ENDED / CLOSED — [전이 규칙](../../docs/erd/STUDY.md#상태--status-운영진행-라이프사이클). `ENDED` 는 종료일이 지나면 스케줄러가 1분 안에 저장한다 (2026-12-05) | STUDY.STATUS |
| recruitStatus | String | Y | 모집 상태 (enum). `status != OPEN` 이면 null | 계산: 스터디 종료(`END_AT` 경과), STUDY_RECRUITMENT.RECRUIT_DEADLINE_AT 경과 또는 RECRUITMENT_CAPACITY 도달 (id 최대인 회차 기준) → [상세](../study-recruit-status/spec.md#판정-규칙) |
| curriculum | String | Y | 커리큘럼 JSON | STUDY.CURRICULUM |
| capacity | Integer | Y | 모집 정원. null = 제한 없음 | STUDY_RECRUITMENT.RECRUITMENT_CAPACITY — id 최대인 회차 1건 |
| currentApplicants | Long | N | 보이는 인원. 명부 `ACTIVE` · `COMPLETED` 중 `MEMBER` · `LEADER` 수이고 `CO_LEADER` 는 세지 않는다. 수료한 사람도 센다(목록의 `currentApplicants` 와 같은 값, [study-recruit-status](../study-recruit-status/spec.md)). 정원이 없어도, 비로그인에게도 준다 | STUDY_PARTICIPANT — `countCrewByStudyIds` |
| recruitDeadline | String | N | 모집 마감 (ISO 8601 UTC). 상시 모집은 없다 | STUDY_RECRUITMENT.RECRUIT_DEADLINE_AT — id 최대인 회차 1건 |
| schedule | String | Y | 진행 일정 (자유 텍스트) | STUDY.SCHEDULE |
| recruitmentTimeZones | Object | N | `{ mode, zones }` — 최신 모집 회차 값 그대로, 없으면 `unset`. 추정하지 않는다 | STUDY_RECRUITMENT.RECRUITMENT_TZ_MODE · STUDY_RECRUITMENT_ZONE |
| recruitmentTimeZoneLabel | String | N | `한국 미국 동시 진행` · `한국 단독 진행` · `미국 단독 진행` · `미정`, 그 밖의 나라가 있으면 짧은 이름을 ` / ` 로 ([timezone §3.2](../timezone/spec.md)) | 계산 |
| canApply | Boolean | N | 지금 신청할 수 있는가 = `recruitStatus == RECRUITING`. 끝난 스터디(`Study.isEnded`)는 `recruitStatus` 가 `RECRUIT_CLOSED`(종료일이 지나 `ENDED` 로 저장된 뒤에는 `null`)라 모집 회차가 열려 있어도 false (2026-12-05) ([study-recruit-status](../study-recruit-status/spec.md)). 조회 시간대와 무관 | `Study.canApply` |
| displayTimeZone | String | N | `*Formatted` 를 만든 시간대 | timezone §3.4 |
| recruitDeadlineFormatted · startAtFormatted | Object | Y | `FormattedInstant` (마감은 `dDay` 포함). 원본 UTC 가 null 이면 null | timezone §3.3 |
| startAt | String | Y | 진행 시작 일시 (ISO 8601 UTC). `recruitDeadline`·`schedule` 과는 다른 값 | STUDY.START_AT |
| endAt | String | Y | 종료 순간 (ISO 8601 UTC). 이 순간부터 끝난 스터디다. 날짜로 넣었으면 그다음 날 0시다(예: 12/15 까지 진행 → `2026-12-15T15:00:00Z` = 12/16 00:00 KST). 마지막 진행일은 `endDate` 다. null = 끝나지 않음 | STUDY.END_AT |
| endDate | String | Y | 마지막 진행일 `YYYY-MM-DD` — `endAt` 의 1ms 앞을 `displayTimeZone` 달력으로 본 날짜. 날짜로 넣은 종료일이 그대로 돌아오고, 클럽 기수의 다음 달 1일 0시는 그달 말일이다. 백오피스 상세 헤더가 「… 까지」로, 정보 탭 종료일 칸이 같은 날로 보인다. null = 끝나지 않음 | `StudyDateInput.lastDayOf` |
| canChangeEndAt | Boolean | N | 종료일을 바꿀 수 있는가. 끝난 스터디(`ENDED` · `CLOSED` · 종료일이 지난 공개 스터디)는 false — 백오피스 정보 탭이 종료일 칸을 잠근다 ([POL-0002](../../01-planning/_registry/policies/POL-0002-study-status.md#판정-규칙)). 백오피스 PATCH 기준이다: 사이트 상세에도 같은 값이 실리지만 사이트 PATCH 는 종료일을 받지 않는다 | `Study.canChangeEndAt` |
| canCopy | Boolean | N | 복제 원본으로 쓸 수 있는 스터디인지 나타낸다. 일반 스터디 중 조회 시점에 끝난 경우만 true다. 사이트와 백오피스 상세가 같은 값을 준다. 요청자 권한은 포함하지 않으며 등록 시 캡틴 권한을 따로 확인한다. 백오피스는 이 값으로 「스터디 복제」 버튼을 표시한다. 종료 시각이 지났지만 스케줄러가 아직 상태를 저장하지 않았다면 `status=OPEN`, `canCopy=true`, `canClose=false`일 수 있다 | `studyKind == STUDY` 및 `Study.isEnded(now)` |
| cohortMonth | String | Y | 클럽 기수의 달 `YYYY-MM`. 시작일의 달보다 뒤일 수 있다([club-cohort](../club-cohort/spec.md#데이터)). 일반 스터디 · 달이 빈 옛 기수는 null | STUDY.COHORT_MONTH |
| canClose | Boolean | N | 운영 종료할 수 있는가 = `closeBlockedReason == null`. 종료(`ENDED`)로 저장된 그 프로그램의 최신 기수만 true. 백오피스 상세 머리의 「운영 종료」 버튼을 잠글지 정한다. **사이트 상세(`GET /api/studies/{id}`)는 판정하지 않고 늘 `false` · `closeBlockedReason` null 이다** — `NOT_LATEST_COHORT` 가 공개하지 않은 다음 기수(`DRAFT`)가 있다는 것을 알리지 않게 하고, 공개 상세에 쿼리를 더하지 않는다 ([운영 종료](#스터디-운영-종료)) | `Study.closeBlockedReason` · `StudyService.toDetail` |
| closeBlockedReason | String | Y | 운영 종료할 수 없는 이유 (enum). `ALREADY_CLOSED` 이미 운영 종료 · `NOT_LATEST_COHORT` 같은 프로그램에 `ID` 가 더 큰 기수가 있다(상태와 관계없이, 종료돼도 풀리지 않는다) · `NOT_ENDED` 아직 `ENDED` 로 저장되지 않았다. 이 순서로 하나만 준다. null = 운영 종료할 수 있다 | `Study.closeBlockedReason` (최신 기수 ID 는 `StudyRepository.findLatestIdByProgramId`) |
| canCreateNextCohort | Boolean | N | 「다음 달 기수 만들기」를 열 수 있는가. 진행 중인 클럽 기수이고 같은 프로그램에 다음 기수의 달(`COHORT_MONTH` = 이 기수 종료일 다음 날의 달, 그 달이 이번 기수의 달이면 그다음 달) 기수가 없을 때만 true. 종료일 없는 옛 기수는 false. 백오피스 상세 머리의 버튼을 열지, 「다음 달 기수 만듦」으로 닫을지 정한다 ([ST-021 PRD](../../01-planning/stories/captain-reregister-cohort/PRD.md) 명세 0). **사이트 상세는 판정하지 않고 늘 `false` 다** — 백오피스 버튼이고, 공개하지 않은 다음 기수가 있다는 것을 알리지 않는다(`canClose` 와 같다). API 는 이 값을 보지 않는다 — 끝난 기수에서도 만든다 ([다음 달 기수 만들기](../club-cohort/spec.md#다음-달-기수-만들기)) | `Study.canCreateNextCohort` · `StudyService.toDetail` |
| discordChannelUrl | String | Y | 참고용 채널 링크 하나(주로 로비). 없으면 사이트 기본 초대 링크로 안내. **사이트 상세는 캡틴과 참여 중단이 아닌 참여자(네비게이터 포함)에게만 채우고 그 밖엔 null** ([share](../../docs/share/2026-09-30-study-detail-private-urls.md)). 자동화(채널 조회·삭제 감지)의 근거로 쓰지 않는다 — [상세](../../docs/erd/STUDY.md#채널-삭제와-closed) | STUDY.DISCORD_CHANNEL_URL |
| discordLinked | Boolean | N | 저장된 디스코드 연결 여부. 채널 URL 유무와 무관하며, 미연결이면 백오피스에서 만들 수 있는지는 `canLinkDiscord` 가 말한다. 연결은 프로그램 단위라 클럽의 다음 기수는 만들자마자 true 다 | 이 기수의 `PROGRAM_ID` 로 STUDY_DISCORD_LINK 행 존재 여부 |
| closesOnPublish | Boolean | N | 공개하면 정원 때문에 바로 모집 마감되는가. 작성 중이고 정원을 차지하는 인원(다음 달 기수는 이어받은 인원 포함)이 정원 이상일 때만 true, 정원 제한이 없으면 false. 공개는 막지 않고 백오피스 공개 확인 창이 경고한다 (2026-12-22). **사이트 상세는 늘 false** | `Study.closesOnPublish` |
| canLinkDiscord | Boolean | N | 디스코드 카테고리 · 역할을 새로 만들 수 있는가. 미연결이고 `discordChannelUrl` 이 비어 있을 때만 true (2026-12-22). **사이트 상세는 늘 false** | `Study.canLinkDiscord` |
| creatorNickname | String | Y | 등록한 사람의 닉네임. 백오피스 상세에만, 기록이 없으면(탈퇴 포함) null | STUDY.CREATED_BY → ACCOUNT.NICKNAME |
| createdAtFormatted | Object | Y | 등록 시각의 `FormattedInstant`. 백오피스 상세에만 | STUDY.CREATED_AT |
| driveUrl | String | Y | 참고용 자료 드라이브 링크. 사이트 상세의 채움 조건은 `discordChannelUrl` 과 같다 | STUDY.DRIVE_URL |
| kickoffAt | String | Y | 킥오프 일시 (ISO 8601 UTC). 킥오프 반·회차가 없으면 null(클럽은 늘 null). 사이트 상세 · 백오피스 상세 모두 싣는다 — 사이트 상세 화면이 「킥오프」 칸으로 보인다 (2026-12-10) | 계산: `StudyService.kickoffAtOf` — 킥오프 반(`GROUP_TYPE=KICKOFF`)의 첫 회차 `SCHEDULED_AT` |
| kickoffAtFormatted | Object | Y | `kickoffAt` 을 `displayTimeZone` 으로 포맷한 `FormattedInstant`. `kickoffAt` 이 null 이면 null | timezone §3.3 |

> **소스**: 이 필드가 어느 테이블·컬럼에서 오는지. 계산 필드는 `계산: {로직}`

#### category 유효값 (StudyCategory enum)

| 코드 | 라벨 |
|------|------|
| `AI_ML` | AI · ML |
| `ALGORITHM` | 알고리즘 |
| `DATA` | 데이터 |
| `SOFTWARE` | 소프트웨어 개발 |
| `CAREER` | 커리어 |
| `BOOK_CLUB` | 북클럽 |
| `LANGUAGE` | 어학 |
| `LIFESTYLE` | 라이프스타일 |
| `PRODUCT` | 기획 · PM |
| `BUSINESS` | 비즈니스 |
| `OTHER` | 기타 |

> 2026-09-21 14종 → 11종으로 합쳤다 (CS → ALGORITHM, BACKEND·FRONTEND·MOBILE → SOFTWARE, PLANNING·PM → PRODUCT, DESIGN → OTHER). 정본은 `StudyCategory` enum. **단일 값** — 다중 주제는 지원하지 않는다.

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 404 | NOT_FOUND | studyId 에 해당하는 스터디 없음 |
| 404 | NOT_FOUND | 공개 전(`STATUS = DRAFT`)인데 호출자가 캡틴도 그 스터디 네비게이터도 아님 (비로그인 포함). 403 이 아니다 |

### 프론트엔드 사용처

- `frontend/apps/core-front/src/app/[locale]/studies/[id]/page.tsx` — 상세 페이지
- `frontend/apps/core-front/src/features/studies/server.ts` — `getStudy(id)`
- 운영 콘솔은 이 경로를 쓰지 않는다 — 아래 `GET /api/admin/studies/{studyId}` 를 쓴다
- 구현: `StudyService#getDetail(studyId, accountId)`. 공개 판정은 `STATUS != DRAFT` 하나 — `Study#isPubliclyVisible`(OPEN 만)과 다르다.
  숨김 플래그(`IS_HIDDEN`)는 V27 에서 삭제했다 — 목록(`StudyListJpqlDao`)도 `STATUS != DRAFT` 하나로 거른다

### 미확정

- [NEEDS CLARIFICATION] CLUB 에서 같은 STUDY_PROGRAM 아래 여러 STUDY 가 있을 때 어떤 기수를 기본으로 보여줄지 (현재는 studyId 직접 지정)
- [NEEDS CLARIFICATION] `startAt` 이 비어 있는 기존 데이터의 처리 — 등록·수정 요청에는 필드가 생겼지만(위 참고), 이 필드가 생기기 전 데이터는 여전히 비어 있을 수 있다. playground mock 은 대표 날짜·킥오프 문구·모집 마감일로 값을 추정해 채운다(FE 전용 임시 처리) — 실제 데이터 백필 여부와 방법 미정. [crew-browse-studies PRD](../../01-planning/stories/crew-browse-studies/PRD.md) 참고
- 공개 여부는 `STATUS != DRAFT` 로 정한다 — `DRAFT` 면 404, 아니면 조회 가능. 별도 숨김 플래그(`IS_HIDDEN`)는 없다. 모집 시작 일자(`START_AT`)는 판정에 쓰지 않는다 — [ERD](../../docs/erd/STUDY.md#공개-여부) 참고.

---

## 공고 열람 기록 (조회 수)

- **Method**: POST
- **Path**: `/api/studies/{studyId}/views`
- **인증**: 선택 — 인증 쿠키가 있으면 회원으로 센다
- **설명**: 사용자 사이트 상세가 열릴 때 한 번 부른다. 열람을 기록하고 지금까지 본 사람 수를 돌려준다 ([POL-0007](../../01-planning/_registry/policies/POL-0007-account-data.md))

### Request Body

| 필드 | 타입 | 필수 | 설명 |
|---|---|---|---|
| visitorId | UUID | O | 프론트가 만든 1st-party 쿠키 `sc_visitor` 값(만든 날부터 1년, 다시 방문해도 늘리지 않는다). API 는 다른 오리진이라 본문에 싣는다 |

### Response — 200

```json
{ "viewCount": 12 }
```

### 세는 규칙 (서버가 정한다)

- 하루의 기준은 **UTC** 날짜다. 같은 사람은 하루에 한 줄만 남는다
- 열람 기록은 14개월 뒤 지운다([보관 기한](../data-retention/spec.md)). 지운 기록의 사람 수는 `STUDY_VIEW_ARCHIVE` 에 남는다. 회원이 기록이 모두 지워진 뒤 다시 보면 한 번 더 센다
- `viewCount` = 전체 기간의 서로 다른 사람 수. 상세 응답(`GET /api/studies/{studyId}`)의 `viewCount` 와 같다
- 비로그인은 방문자 ID 가 한 사람이다. 같은 방문자 ID 로 로그인하면 그 전 비로그인 기록을 회원의 것으로 합친다. 로그아웃 뒤 열람도 같은 사람이다
- 회원은 기기가 달라도 한 사람이다
- 캡틴(`ADMIN`)의 로그인 열람은 기록하지 않고 지금 숫자만 돌려준다
- 액세스 토큰이 없거나 만료된 요청은 비로그인으로 센다. 그래서 사용자 사이트는 로그인한 사람이면 `POST /api/auth/refresh` 로 갱신한 뒤 부르고, 갱신하지 못하면 부르지 않는다
- 탈퇴하면 `ACCOUNT_ID` 만 지운다. 숫자는 줄지 않는다
- 알려진 한계: 로그인하지 않은 캡틴은 센다. 방문자 ID 를 새로 만들어 보내면 숫자를 늘릴 수 있다. 같은 브라우저에서 같은 날 두 번째 회원은 그날은 세지 않는다

### Error Responses

| 상태 | 코드 | 조건 |
|------|-----------|------|
| 400 | — | `visitorId` 가 없거나 UUID 가 아님 |
| 404 | NOT_FOUND | 스터디가 없거나 `DRAFT` |

### 퍼널·계측

- 유입 → 가입 사이(공고 관심)를 보여 주는 화면 숫자다. Amplitude · GA4 이벤트는 추가하지 않는다

---

## 스터디 상세 조회 (백오피스)

- **Method / Path**: `GET /api/admin/studies/{studyId}` — `AdminStudyController` · 구현완료
- **인증**: `ACCOUNT.SYSTEM_ROLE=ADMIN` (`assertCaptain`)
- **설명**: 사이트 상세와 같은 응답이되 **DRAFT 도 보여 준다.** 서비스 `getDetailForBackOffice` → 공유 본문 `toDetail`.
  등록 응답의 `Location` 이 가리키는 곳
- **Response — 200**: `StudyDetailResponse` (사이트 상세와 같은 필드다. 다만 `canClose` · `closeBlockedReason` · `canCreateNextCohort` · `closesOnPublish` · `canLinkDiscord` · `creatorNickname` · `createdAtFormatted` 는 백오피스 상세만 싣는다 — [운영 종료](#스터디-운영-종료))
- **Error Responses**

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 401 | UNAUTHORIZED | 로그인 필요 |
| 403 | FORBIDDEN | ADMIN 아님 (네비게이터 포함) |
| 404 | NOT_FOUND | studyId 에 해당하는 스터디 없음 |

- **프론트엔드 사용처**: `back-office-front` `features/studies/queries.ts` 의 `useStudyDetail`

---

## 스터디 등록

> 유저스토리: 운영자(ADMIN)가 새 스터디를 등록한다.

### 인수 기준

| ID   | 기준                                                                                                                                              |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-1 | title·oneLineSummary·category 세 필수 항목을 채우면 등록된다                                                                                      |
| AC-2 | 등록한 스터디는 공개 API 에 노출되지 않는다 — 등록 직후는 항상 `STATUS=DRAFT`(비공개)다. 운영 콘솔 조회에는 포함된다                              |
| AC-3 | recruitDeadline 을 지정하면 그날이 지나면 `RECRUIT_CLOSED` 로 판정된다                                                                            |
| AC-4 | 복제 요청의 recruitDeadline 누락·null은 400. 기존 일반 등록 API는 생략·null을 허용하며, 값이 있으면 미래 시각을 검증한다                                                                                  |
| AC-5 | category 가 목록 카드 색·아이콘의 기준이다                                                                                                        |
| AC-6 | `studyProgramId` 없이 등록하면 새 프로그램이 첫 기수와 함께 만들어지고, 종류는 `studyKind`(기본 `STUDY`)로 정해진다. 등록 후 종류는 바뀌지 않는다 |
| AC-7 | `studyProgramId` 를 보내면 400 — 클럽의 다음 기수는 [club-cohort](../club-cohort/spec.md) 「다음 달 기수 만들기」로만 만든다 (POL-0012) |
| AC-8 | capacity 를 비우면 제한 없음, 값이 있으면 1 이상의 정수여야 한다                                                                                  |
| AC-9 | endAt 을 비우면 끝나지 않는다. 날짜만 보내면 그날까지 진행하고 그다음 날 0시에 끝난다. 지금보다 이르거나, 진행 시작일보다 이르거나, 마지막 진행일이 모집 마감일과 같은 날이거나 그 전이면 400 이다 |

### 기본 정보

- **Method**: POST
- **Path**: `/api/admin/studies` — `AdminStudyController`. 옛 `POST /api/studies` 는 없앴다
- **인증**: 필요 — `ACCOUNT.SYSTEM_ROLE=ADMIN` 만 (`assertCaptain`) (지금 단계에서는 **캡틴 = 운영자**. 일반 회원에게 셀프서비스로 캡틴 자격을 여는 건 이후 Story)
- **설명**: 캡틴(=ADMIN)이 새 스터디(`STUDY_PROGRAM.STUDY_KIND` 는 요청의 `studyKind`, 기본 `STUDY`, `STATUS=DRAFT`)를 등록한다. 프로그램은 따로 등록하지 않는다 — 새 프로그램이면 첫 기수와 함께 만들고, 클럽의 다음 기수는 여기서 만들지 않는다 — [club-cohort](../club-cohort/spec.md) 「다음 달 기수 만들기」가 만든다 (`studyProgramId` 를 보내면 400). `STUDY_RECRUITMENT` 행 1개와 **기본 반**(`STUDY_GROUP`, 이름 「기본반」) 1개를 항상 함께 생성한다 — 신청자가 들어갈 반이다 (2026-10-20, → [share 10-18](../../docs/share/2026-10-18-roster-on-apply.md)). `CLUB` 이면 기본 반에 `startAt` 달(KST)의 1일~말일 날마다 회차를 함께 만든다 — 출석 행은 넣지 않고, `startAt` 이 없으면 만들지 않는다 ([club-cohort](../club-cohort/spec.md) 「날마다 회차」, 2026-12-13). 등록 화면에서는 POL-0002에 따라 마감일을 필수로 받는다. API는 복제 요청에서 마감일 누락·null을 400으로 처리하고, 기존 일반 등록의 생략·null 허용 동작을 유지한다.

### Request Body

```json
{
  "title": "AI 논문 스터디",
  "oneLineSummary": "AI 논문을 함께 읽고 토론합니다.",
  "description": "매주 목요일 논문 하나씩 읽고 토론합니다.",
  "category": "AI_ML",
  "thumbnailFileId": null,
  "recruitDeadline": "2026-11-01T00:00:00Z",
  "capacity": 20,
  "schedule": "매주 목 20:00 · 8주 과정",
  "recruitmentTimeZones": { "mode": "selected", "zones": ["Asia/Seoul"] },
  "startAt": null,
  "endAt": null,
  "discordChannelUrl": null,
  "driveUrl": null
}
```

| 필드              | 타입    | 필수 | 검증                                                                                                                                                                 | 소스                                                                                      |
| ----------------- | ------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| expectedSourceThumbnailUrl | String | N | 원본 유지 시 백오피스가 미리 본 URL. 이미지가 없으면 빈 문자열을 보낸다. 비교에만 사용하며 생략한 기존 요청은 등록 시점 원본을 사용한다. | 요청 옵션 |
| keepSourceThumbnail | Boolean | N | 복제에서 기본 true. 원본 파일을 새 키로 복사. false면 thumbnailFileId 또는 기본 이미지 사용. 일반 등록에서 지정하면 400 | 요청 옵션 |
| sourceStudyId     | Long | N | 생략·null이면 기존 등록. 지정하면 일반 STUDY의 ENDED·CLOSED 원본에서 신청 질문과 기본 썸네일을 가져온다. `studyKind=CLUB`이면 400. 상세 조건은 ST-042 절 참조 | 복제 원본 STUDY.ID |
| studyProgramId    | Long    | N    | **받지 않는다** — 값을 보내면 400 (AC-7). 프로그램은 늘 title 로 새로 만든다 | 없음 |
| studyKind         | String  | N    | `STUDY` / `CLUB`. 기본 `STUDY` | STUDY_PROGRAM.STUDY_KIND |
| programTitle      | String  | Y (`CLUB`) / N (`STUDY`) | 클럽 이름, 30자 이하. 클럽에서 비면 400 `programTitle: …`. 다음 기수의 제목이 된다. `STUDY` 는 보지 않는다. 클럽의 `startAt`·`endAt` 날짜는 `displayTimeZone` 이 아니라 KST 로 읽는다 | STUDY_PROGRAM.TITLE |
| title             | String  | Y    | 1~30자 (trim 후)                                                                                                                                                     | STUDY.TITLE                                                                               |
| oneLineSummary    | String  | Y    | 비어 있으면 등록 불가                                                                                                                                                | STUDY.ONE_LINE_SUMMARY                                                                    |
| description       | String  | N    | —                                                                                                                                                                    | STUDY.DESCRIPTION                                                                         |
| category          | String  | Y    | StudyCategory enum 값 중 하나. 유효값은 GET 응답의 enum 표 참조                                                                                                      | STUDY.CATEGORY                                                                            |
| thumbnailFileId | Long | N | 복제 시 원본 유지 여부는 keepSourceThumbnail으로 지정하며 false일 때 파일 ID=교체, 생략·null=기본 이미지. 새 파일 ID는 기존 업로드 검증(내 것·썸네일용·연결 전)을 따른다. 일반 등록의 생략·null은 썸네일 없음. 파일 수명 독립성은 ST-042 AC-2 참조 | STUDY.THUMBNAIL_URL |
| recruitDeadline | String | Y | ISO 8601 UTC 시각 또는 `YYYY-MM-DD`. 날짜만 보내면 표시 시간대의 23:59:59로 해석하며 마감 시각은 미래여야 한다. 일반 등록·복제 모두 필수다 (상시 모집 없음, POL-0002) | STUDY_RECRUITMENT.RECRUIT_DEADLINE_AT. 정책상 NOT NULL. DB 의 NULL 허용은 옛 데이터 때문에 남아 있다 |
| capacity          | Integer | N    | 1 이상의 정수. 비우면(null) 제한 없음                                                                                                                                | STUDY_RECRUITMENT.RECRUITMENT_CAPACITY                                                    |
| schedule          | String  | N    | 자유 텍스트                                                                                                                                                          | STUDY.SCHEDULE                                                                            |
| recruitmentTimeZones | Object | N | `{ mode, zones }`. 생략하면 `unset`. 규칙은 timezone §3.2 | STUDY_RECRUITMENT.RECRUITMENT_TZ_MODE · STUDY_RECRUITMENT_ZONE |
| startAt           | String  | Y (`CLUB`) / N (`STUDY`) | 클럽은 없으면 400 `startAt: …`. ISO 8601 UTC 시각 또는 `YYYY-MM-DD`. 날짜만 보내면 표시 시간대의 00:00:00으로 해석한다(클럽은 KST). 진행이 실제로 시작하는 일시 — `recruitDeadline`·`schedule` 과는 다른 값. 등록 시점엔 보통 비어 있고, 등록 후 PATCH로 지정하거나 변경할 수 있다 | STUDY.START_AT                                                                            |
| endAt             | String  | Y (`CLUB`) / N (`STUDY`) | ISO 8601 UTC 순간, 또는 날짜(`YYYY-MM-DD`) — 날짜면 `displayTimeZone` 의 그다음 날 00:00 (그날까지 진행). 지금보다 늦어야 하고, `startAt` 이 있으면 그보다 늦어야 한다. `recruitDeadline` 이 있으면 마지막 진행일이 마감일보다 뒤여야 한다 — 같은 날짜는 거절한다(아래 「종료일」). 비우면 끝나지 않는다. 순간은 그대로 저장한다. 클럽 기수의 말일을 날짜로 넣으면(`displayTimeZone` 서울) [club-cohort](../club-cohort/spec.md) 의 「다음 달 1일 0시(KST)」와 같다. 클럽은 없으면 400 `endAt: …`, 수정에서 `null` 로 비우면 400 | STUDY.END_AT |
| discordChannelUrl | String  | N    | http(s) URL. 클럽 새 기수는 보통 직전 기수와 같은 값                                                                                                                 | STUDY.DISCORD_CHANNEL_URL                                                                 |
| driveUrl          | String  | N    | http(s) URL. 클럽 새 기수는 보통 직전 기수와 같은 값                                                                                                                 | STUDY.DRIVE_URL                                                                           |
| kickoffAt         | String  | N | ISO 8601 UTC. 킥오프 일시. 선택이다. `startAt` 이 있으면 `displayTimeZone` 기준 시작일 당일까지만 받는다(늦으면 400 `kickoffAt: …`). `CLUB` 에는 없다. `STUDY` 는 킥오프 반(`GROUP_TYPE = KICKOFF`)을 늘 만들고 회차는 일시를 보냈을 때만 만든다. **백오피스 POST 에서만** 받는다. 지난 시각도 받는다 | STUDY_GROUP(GROUP_TYPE=KICKOFF) · STUDY_MEETING 생성                                     |

#### 원본 검색 응답 추가분 — 스펙작성중 (2026-12-22, 미구현 · 다음 작업)

[ST-001 PRD](../../01-planning/stories/study-create/PRD.md) 의 「복제할 스터디」 둘째 줄·가져온 원본 카드에 필요한 계약 초안이다. 원본 검색 응답 `items[]` 에 `category` · `startAt` · `thumbnailUrl` 을 더한다. 지금 응답은 `studyId` · `title` 뿐이다.

**서버가 자동으로 채우는 필드 (요청에 포함하지 않음):**

| 필드                       | 고정값                     | 비고                                                                                                                                          |
| -------------------------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| STUDY.STATUS               | `DRAFT`                    | 등록 후 ADMIN이 [공개(모집 시작)](#스터디-공개--공개-취소)로 OPEN 으로 전환                                                                   |
| STUDY_RECRUITMENT.START_AT | `null`                     | 등록 시 비워 둔다(V49 부터 NULL 허용). 공개(`STATUS: DRAFT → OPEN`) 시 최신 회차 `START_AT` 을 `now()` 로 채우고, 공개 취소 시 `null` 로 되돌린다. 공개 판정 자체는 `STATUS` 로 한다 — `START_AT` 은 "모집이 언제 시작됐는가"를 기록하는 사실 데이터다 |
| STUDY_PROGRAM.TITLE        | `CLUB` 은 요청의 `programTitle`, `STUDY` 는 `title` | 새 프로그램일 때만 |
| STUDY.CREATED_BY           | 요청한 계정의 `ACCOUNT.ID` | 생성자. 인증 토큰의 계정으로 채우고 요청 바디로 받지 않는다. 등록 뒤 바뀌지 않는다 — PATCH 가 건드리지 않는다. 구현됨(V29). 「등록한 사람」 기록이다 — 권한 판정에 쓰지 않는다 (2026-11-16) |
| STUDY.OWNER_CAPTAIN_ID     | 요청한 계정의 `ACCOUNT.ID` | **담당 캡틴**. 등록할 때 만든 캡틴으로 채운다. PATCH 가 건드리지 않는다 — 바꾸는 곳은 [신청자 탭 담당 캡틴 바꾸기](../study-group/spec.md#담당-캡틴-바꾸기). 명부에 넣지 않는다 — 참여하려면 신청한다 ([POL-0001](../../01-planning/_registry/policies/POL-0001-roles.md)) |

### Response — 201 No Content

응답 바디 없음. `Location` 헤더에 생성된 스터디 URI를 담는다.

```
Location: /api/admin/studies/{id}
```

### Error Responses

| 상태 | errorCode     | 조건                                                                                                                                                                                                                                                                                                                                                                       |
| ---- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400  | INVALID_INPUT | title·oneLineSummary·category 누락, recruitDeadline 누락·null, 복제 요청에서 kickoffAt 누락, title 30자 초과, category 가 유효하지 않은 enum 값, recruitDeadline 이 현재 시각이거나 과거, capacity 가 1 미만, studyKind 가 유효하지 않은 값, recruitmentTimeZones 규칙 위반(timezone §3.2), recruitDeadline · startAt · endAt 형식 오류, endAt 이 현재 시각보다 늦지 않거나 startAt 보다 늦지 않음, endAt 의 마지막 진행일이 recruitDeadline 과 같은 날이거나 그 전, displayTimeZone 무효, `studyProgramId` 를 보냄(본문 형식 · title·oneLineSummary·category 같은 필수 칸 · displayTimeZone 을 통과한 뒤 나머지보다 먼저 보고, 이 오류만 답한다). 복제 요청의 원본이 STUDY의 ENDED·CLOSED가 아님, 복제에 `studyKind=CLUB` 지정. 실패한 필드 전부를 `필드명: 사유` 형태로 응답(입력 값 검사 기준, 범위는 「종료일」 절) |
| 401  | UNAUTHORIZED  | 로그인 필요                                                                                                                                                                                                                                                                                                                                                                |
| 403  | FORBIDDEN     | `SYSTEM_ROLE` 이 `ADMIN` 아님                                                                                                                                                                                                                                                                                                                                              |

원본 유지 시 미리 본 썸네일과 등록 시점의 원본이 다르거나 복사 중 변경되면 409 `STUDY_COPY_THUMBNAIL_CHANGED`를 반환한다. 작성한 내용을 유지한 채 원본 썸네일을 다시 선택할 수 있다. 직접 교체하거나 제거하면 비교를 생략한다.

복제 원본이 존재하지 않으면 404 `NOT_FOUND`를 반환한다. 권한·원본 조회·상태·요청 조합 검증 실패 시 새 데이터를 생성하지 않는다.

500(저장 실패)은 별도 errorCode 없이 처리.

### 프론트엔드 사용처

`back-office-front` `components/StudyCreateDialog.tsx` — 아직 `TODO(api)`, 연결 시 `POST /api/admin/studies`. 프로토타입: `frontend/apps/playground/src/proto/console/components/StudyCreateDialog.tsx`(등록 · 다음 기수 만들기), `StudyForm.tsx`

### 미확정

- ~~권한 범위~~ → **결정**: `SYSTEM_ROLE=ADMIN` 만 개설 가능 ("캡틴 = 운영자", 지금 단계). 일반 회원에게 캡틴 자격을 부여하는 신청/승인 플로우는 범위 밖 — 필요해지면 별도 Story

- ~~DRAFT → OPEN 전환 주체~~ → **결정**: 개설자(=ADMIN)가 직접 전환한다. 별도 승인 단계 없음 — ERD 상태 다이어그램의 "운영자 공개"를 개설자 본인이 수행하는 것으로 해석
- **상시 모집 폐지 유지** — POL-0002에 따라 복제도 모집 마감일을 필수로 입력한다. 상시 모집 재도입은 별도 정책 변경으로 다룬다.
- ~~종류 전환~~ → **결정**: `STUDY_PROGRAM.STUDY_KIND` 는 한 번 정하면 변경하지 못한다. 변경 API 를 두지 않는다
- ~~`publishAt` (공개 예약)~~ → **폐지**: 예약 공개는 없다. `STUDY.PUBLISH_AT` 컬럼과 응답의 `publishAt` 을 두지 않는다. 등록 후 `STATUS=DRAFT` 로 비공개 상태이며, 캡틴이 모집을 시작하면(=공개) `OPEN` 이 된다
- **이름 중복 허용** — 일반 스터디 복제와 클럽 새 기수 모두 동일 제목을 허용한다. 스터디 ID로 구분하고 등록 후 제목을 수정할 수 있다 (PR #532 리뷰 결정).
- **[NEEDS CLARIFICATION] 진행 일정 타입** — 지금은 `STUDY.SCHEDULE VARCHAR(255)` 자유 텍스트. 기간 정렬·필터가 필요하면 `START_AT`/`END_AT` 로 받아야 한다
- ~~다중 카테고리~~ → **결정**: 지원하지 않는다. `category` 단일 값만 받는다 — 등록 폼도 라디오 버튼(단일 선택)으로 맞췄다. 여러 분야에 걸쳐도 대표 분야 하나만 고른다
- ~~**운영 종료(`ENDED → CLOSED`) API 미구현** — 캡틴이 채널 삭제를 확인하고 누르는 수동 전환이며(자동 검증 없음), `PROGRAM_ID` 안에서 `ID` 가 가장 큰 행에서만 허용해야 한다 — [ERD](../../docs/erd/STUDY.md#채널-삭제와-closed). 만들 때 이 제약을 서버에서도 검증할 것~~ → 됨 (2026-12-06, ZAPP #196). 최신 기수 제약도 서버가 검증한다 ([스터디 운영 종료](#스터디-운영-종료))

---

## 스터디 공개 · 공개 취소

> 유저스토리: 운영자(ADMIN)가 등록해 둔 스터디를 공개(= 모집 시작)하거나 내린다.

### 기본 정보

| | publish | unpublish |
|---|---|---|
| Method | POST | POST |
| Path | `/api/admin/studies/{studyId}/publish` | `/api/admin/studies/{studyId}/unpublish` |
| 인증 | `ACCOUNT.SYSTEM_ROLE=ADMIN` | `ACCOUNT.SYSTEM_ROLE=ADMIN` |
| Request Body | 없음 | 없음 |
| Response | 204 No Content | 204 No Content |

캡틴 전용이라 `/api/admin` 만 둔다. 네비게이터 불가. 서버에 확인 단계 없음 (확인 팝업은 FE 절차).

### 동작

| 동작 | 선행 조건 | 결과 |
|------|-----------|------|
| publish (공개) | `STATUS=DRAFT` AND `APPLICATION_FORM.questions` ≥ 1 AND `END_AT` 이 없거나 아직 안 됨 | `STATUS=OPEN`, 최신 회차(id MAX) `STUDY_RECRUITMENT.START_AT = now()` |
| unpublish (공개 취소) | `STATUS=OPEN` AND 시작 전(`STUDY.START_AT` 이 없거나 아직 안 됨, `STUDY.END_AT` 도 안 지남) | `STATUS=DRAFT`. 최신 회차 `STUDY_RECRUITMENT.START_AT = null` (모집 시작 전으로). 신청·크루·반·출석 변경 없음. 알림/이력 없음. |

- 공개 = 모집 시작. 사이트 노출 여부는 `STATUS != DRAFT` 단일 판정.
- `START_AT` 은 "모집이 언제 시작됐는가"라는 사실 데이터 — 노출 판정의 근거가 아님 ([ERD](../../docs/erd/STUDY.md#공개-여부)).
- 시작한 스터디(진행 중·종료)는 unpublish 불가 (409 `STUDY_ALREADY_STARTED`). 판정은 저장된 `STATUS` 가 아니라 `Study#statusAsOf(now)` — `STATUS=OPEN` 으로 남아 있어도 `STUDY.START_AT`·`END_AT` 이 지났으면 막는다. 크루·출석이 이미 돌고 있어 내리면 사이트에서 사라진다.
- `CLOSED` 에서 unpublish 도 불가 (409 `CONFLICT`).
- 종료일이 지난 `DRAFT` 는 publish 불가 (409 `CONFLICT`). 작성 중은 종료일이 지나도 끝나지 않지만, 공개하는 순간 끝나 1분 안에 `ENDED` 로 저장되고 명부가 완료로 바뀐다. 종료일을 먼저 늦추고 공개한다 (2026-12-06, ZAPP #195).
- 프로토타입은 공개·공개 취소 모두 확인 팝업을 거친다. 서버에 확인 단계는 없다.
- 정원이 이미 찬 작성 중 기수도 공개할 수 있다. 백오피스 확인 창은 상세의 `closesOnPublish` 로 「공개하면 바로 모집 마감됩니다」를 경고만 한다 (2026-12-22).

### Error Responses

**publish**

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 401 | UNAUTHORIZED | 로그인 필요 |
| 403 | FORBIDDEN | ADMIN 아님 (네비게이터 포함) |
| 404 | NOT_FOUND | studyId 없음 |
| 409 | CONFLICT | 이미 `OPEN`·`ONGOING`·`ENDED`·`CLOSED` 상태, 또는 종료일(`END_AT`)이 지남 |
| 409 | APPLICATION_FORM_REQUIRED | `APPLICATION_FORM` 없거나 `questions` 0개 |

**unpublish**

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 401 | UNAUTHORIZED | 로그인 필요 |
| 403 | FORBIDDEN | ADMIN 아님 (네비게이터 포함) |
| 404 | NOT_FOUND | studyId 없음 |
| 409 | STUDY_ALREADY_STARTED | 시작일 경과(진행 중) 또는 종료일 경과·`ENDED` (저장된 `STATUS` 가 `OPEN` 이어도) |
| 409 | CONFLICT | `DRAFT`·`CLOSED` 상태에서 unpublish |

### 신규 ErrorCode

```java
APPLICATION_FORM_REQUIRED(409, "신청 폼을 먼저 연결하세요.")
STUDY_ALREADY_STARTED(409, "시작한 스터디는 비공개로 바꿀 수 없습니다.")
```

FE가 "신청 폼을 먼저 연결하세요." 안내를 별도로 표시해야 하므로 전용 코드 추가. 신청 폼 판정 기준: `APPLICATION_FORM.questions` 배열 길이 ≥ 1 (NOT NULL 만으로 불충분).

### 구현 메모

- `publish(accountId, studyId)` · `unpublish(accountId, studyId)` — 캡틴 전용이라 진입 메서드 각각 하나. 첫 줄 `assertCaptain`. `create`·`delete` 패턴과 동일. `FromSite`/`ForBackOffice` 접미사 없음.
- 신청 폼 판정: `study.getApplicationForm()` null 이거나 `questions` 배열 길이 0 → `APPLICATION_FORM_REQUIRED`. APPLICATION_FORM JSON 구조 정본: [study-application/spec.md §APPLICATION_FORM](../study-application/spec.md)
- 상태 전이는 `Study` 엔티티의 의미 있는 메서드(`Study#publish(now)` · `Study#unpublish(now)`)로. setter 금지. unpublish 의 선행 조건(시작 여부·`OPEN`)과 publish 의 종료일 경과는 엔티티가 검사한다.
- 최신 회차: `STUDY_RECRUITMENT` 에서 `id` MAX 인 행. 등록 시 `START_AT = null`, publish 시 `now()`, unpublish 시 `null` 로 되돌린다(V49). 신청 폼은 공개·신청 여부와 상관없이 고칠 수 있다 ([study-application 「신청 질문의 보존」](../study-application/spec.md#신청-질문의-보존), 2026-12-01).

### 테스트 요구사항

| 엔드포인트 | 성공 | 401 | 403 | 404 | 409-CONFLICT | 409-APP_FORM |
|---|---|---|---|---|---|---|
| `POST /api/admin/studies/{id}/publish` | DRAFT+폼 있음 → 204, STATUS=OPEN, 최신 회차 START_AT 채워짐 | 토큰 없음 | 네비게이터 | 없는 id | 이미 OPEN · 종료일 경과 | 폼 없음/questions 0개 |
| `POST /api/admin/studies/{id}/unpublish` | 시작 전 OPEN → 204, STATUS=DRAFT, START_AT 비움 | 토큰 없음 | 네비게이터 | 없는 id | 시작일·종료일 경과(STUDY_ALREADY_STARTED) · DRAFT·CLOSED(CONFLICT) | — |

### 프론트엔드 사용처

- `back-office-front` 운영 콘솔 스터디 목록 — 공개 설정 토글 ([captain-publish-study PRD](../../01-planning/stories/captain-publish-study/PRD.md))
- 아직 미구현 (`TODO(api)`)

### 미확정 → 해소

| 항목 | 이전 상태 | 결정 |
|------|-----------|------|
| 공개 취소 조건 | 신청 0건일 때만 vs 언제나 | **언제나 허용** (신청 기록 유지) |
| 경로 형태 | `/publish` vs `PATCH` | **POST `/publish`·`/unpublish`** |
| 신청 폼 없음 응답 코드 | 미정 | **409 APPLICATION_FORM_REQUIRED** |

---

## 스터디 운영 종료

> 2026-12-06 — ZAPP #196. 규칙의 정본은 [POL-0002 판정 규칙](../../01-planning/_registry/policies/POL-0002-study-status.md#판정-규칙)의 「종료 → 운영 종료」와 [ERD 「채널 삭제와 CLOSED」](../../docs/erd/STUDY.md#채널-삭제와-closed)다.

> 유저스토리: 캡틴이 디스코드 채널을 지운 뒤, 종료된 스터디를 운영 종료로 바꾼다.

### 기본 정보

- **Method / Path**: `POST /api/admin/studies/{studyId}/close` — `AdminStudyController` · `AdminStudyCloseService`
- **인증**: `ACCOUNT.SYSTEM_ROLE=ADMIN` (`@RequireAdmin` + `assertCaptain`). POL-0002 의 「캡틴만」이 이것이다. 공개 · 공개 취소처럼 캡틴이면 누구나 누른다 — 담당 캡틴으로 좁히지 않는다
- **Request Body**: 없음
- **Response**: 204 No Content

### 동작

| 선행 조건 | 결과 |
|---|---|
| `STATUS = ENDED` AND 그 프로그램에서 `ID` 가 가장 큰 기수 | `STATUS = CLOSED`. 완료된 명부 · 출석 · 신청 · 회차는 바꾸지 않는다. 운영 종료 자체는 알림 · 도메인 이벤트를 내지 않는다. 닫기 전에 남은 완료 전환을 마치는 경우만 그 전환이 행마다 `study_participant.completed` 를 낸다(아래 처리 순서 3) |

- 되돌리는 API 는 없다 (`CLOSED --> [*]`). 화면은 누르기 전에 확인 창으로 디스코드 채널을 먼저 지웠는지 묻는다. 서버에 확인 단계는 없다
- 시스템은 디스코드 채널이 실제로 지워졌는지 확인하지 않는다 ([ERD 「채널 삭제와 CLOSED」](../../docs/erd/STUDY.md#채널-삭제와-closed))
- **최신 기수는 상태와 관계없이 `STUDY.ID` 가 가장 큰 기수다.** 다음 기수가 작성 중(`DRAFT`)으로만 있어도 지난 기수는 운영 종료할 수 없다
- 판정은 `Study.closeBlockedReason(최신 기수 ID)` 한 곳이 한다. 상세의 `canClose` · `closeBlockedReason` 도 같은 메서드에 같은 쿼리(`findLatestIdByProgramId`)로 센 값을 넘긴다
- 판정은 저장된 `STATUS` 로 본다(`statusAsOf` 가 아니다). 종료일이 지나고 스케줄러가 `ENDED` 로 저장하기 전 1분 동안 상세는 `NOT_ENDED` 라 버튼이 잠긴다. 그 사이에 API 를 바로 부르면 아래 처리 순서 3 이 먼저 `ENDED` 로 저장하고 명부를 완료로 바꾼 뒤 닫는다

### 처리 순서

1. `assertCaptain` — 캡틴이 아니면 403. 없는 스터디보다 먼저 본다
2. 스터디 행을 잠그고(`findByIdForUpdate`) 읽는다. 두 번 누름과 완료 전환 스케줄러가 이 잠금으로 줄을 선다. 늦게 온 두 번째 누름은 `CLOSED` 를 보고 409 `STUDY_ALREADY_CLOSED` 다
3. 같은 트랜잭션에서 완료 전환(`StudyParticipantCompletionService.complete`)을 한 번 부른다. 완료 전환은 `CLOSED` 를 건너뛰므로, 닫은 뒤에 `ACTIVE` 행이 남으면 완료로 넘어갈 길이 없다. 보통은 바꿀 것이 없고, 바뀌는 경우는 둘이다: 종료일이 지나고 스케줄러가 돌기 전 1분(이때 `ENDED` 저장과 명부 완료가 여기서 일어난다)과, `ENDED` 인데 종료 뒤 명부에 더한 행이 남았을 때다. 바뀐 행마다 `study_participant.completed` 가 나는 것은 스케줄러와 같다 ([study-participant 「완료」](../study-participant/spec.md#완료-completed))
4. `Study.close(최신 기수 ID)` — 막히면 아래 409 하나로 답하고, 3 에서 바꾼 것도 함께 롤백된다. 종료 저장과 명부 완료는 스케줄러가 1분 안에 따로 한다
5. 같은 프로그램의 새 기수 등록과는 잠금을 나누지 않는다. 둘이 겹쳐 지난 기수가 닫히고 새 기수가 함께 생겨도, 운영 종료 뒤 새 기수를 여는 것은 막지 않는 재개라([ERD](../../docs/erd/STUDY.md#채널-삭제와-closed)) 결과가 같다

### Error Responses

| 상태 | errorCode | 조건 |
|---|---|---|
| 401 | UNAUTHORIZED | 로그인 필요 |
| 403 | FORBIDDEN | ADMIN 아님 (네비게이터 포함) |
| 404 | NOT_FOUND | studyId 없음 |
| 409 | STUDY_ALREADY_CLOSED | 이미 `CLOSED` |
| 409 | STUDY_NOT_LATEST_COHORT | 같은 프로그램에 `ID` 가 더 큰 기수가 있다 |
| 409 | STUDY_NOT_ENDED | `DRAFT`, 또는 종료일 전이거나 종료일이 없는 `OPEN` · `ONGOING`. 종료일이 지난 `OPEN` 은 처리 순서 3 이 먼저 `ENDED` 로 저장하므로 닫힌다 |

409 는 위 표의 순서로 하나만 답한다 — `closeBlockedReason` 과 같은 순서다. 최신 기수가 아니면 종료돼도 풀리지 않으므로 종료 여부보다 먼저 알린다.

### 신규 ErrorCode

```java
STUDY_NOT_ENDED(409, "종료된 스터디만 운영 종료할 수 있습니다.")
STUDY_NOT_LATEST_COHORT(409, "가장 최신 기수만 운영 종료할 수 있습니다.")
STUDY_ALREADY_CLOSED(409, "이미 운영 종료한 스터디입니다.")
```

`CONFLICT` 하나로 묶지 않는다 — `closeBlockedReason` 값과 하나씩 맞는다(`StudyCloseBlockedReason.errorCode`).

### 화면 (백오피스)

- 스터디 상세 머리의 「사이트 공개」 버튼 아래에 「운영 종료」 버튼(Danger)을 둔다 (`CloseStudyButton`)
- `canClose` 가 false 면 숨기지 않고 잠근 채 이유를 버튼 아래 한 줄로 보인다. `NOT_ENDED` 는 「종료일이 지나 종료된 뒤에 운영 종료할 수 있습니다.」, `NOT_LATEST_COHORT` 는 「다음 기수가 있는 기수는 운영 종료할 수 없습니다.」다. `ALREADY_CLOSED` 면 버튼을 그리지 않는다 — 상태 배지가 「운영 종료」를 보인다. 화면이 상태 · 기수로 다시 판정하지 않는다
- 누르면 확인 창(제목 「운영 종료」, 그 아래 스터디 제목)이 「디스코드 채널을 모두 지웠나요?」를 묻고, 되돌릴 수 없다는 것과 명부 · 출석은 그대로 남는다는 것을 알린다. 기본 포커스는 「취소」, 실행 버튼은 Destructive 「운영 종료」다 ([POL-0008](../../01-planning/_registry/policies/POL-0008-screen-rules.md)). 서버가 거절하면 창을 연 채 `errorMessage` 를 보인다
- 성공하면 스터디 캐시를 무효화하고 목록(서버 컴포넌트)을 `router.refresh()` 로 다시 받는다

### 테스트

- 단위 `StudyTest`: `close_endedLatestCohort` · `close_blockedReasons`(이유의 순서, 거절하면 상태 그대로)
- 통합 `AdminStudyCloseIntegrationTest`: 성공(명부 그대로) · 닫기 전 완료 전환(종료일이 지난 `OPEN` · 종료 뒤 남은 `ACTIVE`) · 거절하면 완료 전환도 롤백 · `STUDY_NOT_ENDED` · `STUDY_NOT_LATEST_COHORT`(다음 기수가 `DRAFT`) · `STUDY_ALREADY_CLOSED`(두 번 누름) · 401 · 403 · 404 · 백오피스 상세의 `canClose` · `closeBlockedReason` · 사이트 상세는 판정을 싣지 않음
- 백오피스 `CloseStudyButton.test.tsx`: 확인 창을 거쳐야 부른다 · 취소 · 잠금과 이유 · 운영 종료면 그리지 않음 · 409 문구. `response-schema.test.ts`: MSW 상세의 같은 판정
- 스테이지 확인: [`.prober/tests/study-close.md`](../../.prober/tests/study-close.md)

### 프론트엔드 사용처

- `back-office-front` `features/studies/CloseStudyButton.tsx` · `queries.ts` 의 `useCloseStudy` · `repository.ts` 의 `closeStudy`
- MSW: `packages/mock` `handlers/studies.ts` 의 `POST /api/admin/studies/:id/close`(상태를 바꾸지 않는다). `data.ts` 가 상세에 같은 순서의 판정을 싣는다 — 끝난 시드는 채널까지 지웠으면 `CLOSED`, 아니면 `ENDED`

---

## 스터디 수정

> 유저스토리: 캡틴 또는 네비게이터가 등록된 스터디의 내용을 수정한다.

### 인수 기준

| ID   | 기준                                                                                     |
| ---- | ---------------------------------------------------------------------------------------- |
| AC-1 | 등록 때 입력한 항목(프로그램·종류·상태 제외)을 모두 수정할 수 있다                       |
| AC-2 | 저장하면 사용자 사이트 목록·상세에 바뀐 내용이 즉시 반영된다                             |
| AC-3 | 등록과 같은 검증이 적용되며, 실패하면 저장되지 않고 어떤 필드가 문제인지 응답에 포함된다 |
| AC-4 | recruitDeadline 을 수정하면 모집 상태 판정에 즉시 반영된다                               |
| AC-5 | 끝나지 않은 스터디(작성 중 · 모집 중 · 진행 중)는 종료일(endAt)을 늦추거나 당기거나 비울 수 있다. 끝난 스터디(`ENDED` · `CLOSED` · 종료일이 지난 공개 스터디)는 종료일을 바꿀 수 없다 — 완료로 바뀐 명부를 되돌릴 일이 생기지 않게 (ZAPP #199) |

### 기본 정보

- **Method**: PATCH
- **Path**: 관객마다 하나 — 요청·응답·검증은 같고 권한만 다르다 ([관객별 엔드포인트](#관객별-엔드포인트))

| Path | 누가 | 서비스 진입 메서드 |
|---|---|---|
| `/api/admin/studies/{studyId}` | 캡틴만 (**신설**) — 운영 콘솔 정보 탭 | `updateFromBackOffice` → `assertCaptain` |
| `/api/studies/{studyId}` | 캡틴 또는 맡은 스터디의 네비게이터 — 사용자 사이트 | `updateFromSite` → `assertCaptainOrNavigator` |

- **인증**: 필요 — 위 표 (미확정: 네비게이터의 맡은 스터디 범위 정의 필요)
- **설명**: 스터디 정보를 부분 수정한다. 전송한 필드만 반영하며, 누락한 필드는 기존 값을 유지한다. `recruitDeadline`·`capacity` 수정 시 **id 최대인(최신) `STUDY_RECRUITMENT`** 행을 UPDATE 한다 — 모집 회차가 여러 개(추가 모집)여도 지난 회차는 손대지 않는다.

### Path Parameters

| 이름    | 타입 | 설명      |
| ------- | ---- | --------- |
| studyId | Long | 스터디 ID |

### Request Body

```json
{
  "title": "AI 논문 스터디 시즌 2",
  "oneLineSummary": "AI 최신 논문을 함께 읽고 토론합니다.",
  "description": "매주 목요일 논문 하나씩 읽고 토론합니다.",
  "category": "AI_ML",
  "recruitDeadline": "2026-12-01T00:00:00Z",
  "capacity": 20,
  "schedule": "매주 목 20:00 · 8주 과정",
  "recruitmentTimeZones": { "mode": "all", "zones": [] },
  "startAt": "2026-10-15T00:00:00Z",
  "endAt": "2026-12-15",
  "discordChannelUrl": "https://discord.com/channels/123/456",
  "driveUrl": "https://drive.google.com/drive/folders/abc"
}
```

| 필드              | 타입    | 필수 | 검증                                                      | 소스                                                         |
| ----------------- | ------- | ---- | --------------------------------------------------------- | ------------------------------------------------------------ |
| title             | String  | N    | 1~30자 (trim 후)                                          | STUDY.TITLE                                                  |
| oneLineSummary    | String  | N    | 비어 있으면 저장 불가                                     | STUDY.ONE_LINE_SUMMARY                                       |
| description       | String  | N    | —                                                         | STUDY.DESCRIPTION                                            |
| category          | String  | N    | StudyCategory enum 값 중 하나                             | STUDY.CATEGORY                                               |
| recruitDeadline   | String  | N    | **null 불가.** 값을 보내면 미래여야 함 — 상시 모집은 없다. 종료일이 있으면 그 마지막 진행일보다 이른 날짜여야 한다 | STUDY_RECRUITMENT.RECRUIT_DEADLINE_AT — 최신 회차 행 UPDATE  |
| capacity          | Integer | N    | 1 이상의 정수, 또는 `null`(제한 없음)                     | STUDY_RECRUITMENT.RECRUITMENT_CAPACITY — 최신 회차 행 UPDATE |
| schedule          | String  | N    | 자유 텍스트                                               | STUDY.SCHEDULE                                               |
| recruitmentTimeZones | Object | N | `{ mode, zones }`, 또는 `null`(`unset` 으로 되돌림). 최신 모집 회차 행을 바꾼다 | STUDY_RECRUITMENT.RECRUITMENT_TZ_MODE · STUDY_RECRUITMENT_ZONE |
| startAt           | String  | N    | ISO 8601 UTC, 또는 `null`(미정으로 되돌림 — 클럽은 400). 클럽 기수는 KST 달이 바뀌면 날마다 회차를 다시 만들거나(기수 시작 전) 400(시작 뒤) — 아래 「클럽 기수의 시작일」 | STUDY.START_AT                                               |
| endAt             | String  | N    | 등록과 같다, 또는 `null`(끝나지 않음으로 되돌림). **백오피스 PATCH 에서만** 받는다 — 사이트 PATCH 는 키만 있어도 400. 끝난 스터디(`ENDED` · `CLOSED` · 종료일이 지난 공개 스터디)는 바꿀 수 없다(409). 끝나기 전(작성 중 · 모집 중 · 진행 중)이면 늦추고 · 당기고 · 비울 수 있다. 최신 모집 회차의 마감일보다 뒤여야 한다. 보낸 값이 저장된 값과 같으면 바꾸지 않는 것으로 본다 | STUDY.END_AT |
| discordChannelUrl | String  | N    | http(s) URL, 또는 `null`                                  | STUDY.DISCORD_CHANNEL_URL                                    |
| driveUrl          | String  | N    | http(s) URL, 또는 `null`                                  | STUDY.DRIVE_URL                                              |
| thumbnailFileId   | Long    | N    | 새로 올린 번호, 또는 `null`(썸네일 지움). **백오피스 PATCH 에서만** 반영. 옛 파일은 커밋 뒤 지운다 — 다른 운영자가 올린 것이어도 | STUDY.THUMBNAIL_URL |
| kickoffAt         | String  | N    | ISO 8601 UTC. 킥오프 일시. **백오피스 PATCH 에서만** 받는다. 킥오프 반·회차가 없으면 만들고, 있으면 `SCHEDULED_AT` 만 바꾼다. 지난 시각도 받는다. `kickoffAt` 이나 `startAt` 이 바뀌는 요청은 킥오프가 시작일 당일 이내인지 본다(400. 사이트 수정의 `startAt` 도 같다) — 종료일과 같거나 뒤면 400 `MEETING_AFTER_STUDY_END`, 다른 회차와 같은 날이면 409 `MEETING_DATE_CONFLICT`. 끝난 스터디는 409 `STUDY_ENDED` | STUDY_GROUP(GROUP_TYPE=KICKOFF) · STUDY_MEETING |

**수정 불가 필드:**

| 필드           | 이유                                                                                                           |
| -------------- | -------------------------------------------------------------------------------------------------------------- |
| studyProgramId | 프로그램 연결은 변경 불가 — [POL-0003](../../01-planning/_registry/policies/POL-0003-study-fields.md)          |
| studyKind      | `STUDY_PROGRAM` 소속이라 이 엔드포인트로 못 고친다. 등록 후 변경 불가 — [ERD](../../docs/erd/STUDY_PROGRAM.md) |
| status         | 별도 API(`/publish`·`/unpublish`·[`/close`](#스터디-운영-종료))에서만 전환                                     |

### 구현 메모 (2026-09-27)

- **`null` 과 키 생략을 구분한다.** `capacity`·`startAt`·`endAt`·`recruitmentTimeZones`·`discordChannelUrl`·`driveUrl` 은 `null`(또는 빈 문자열 주소)을 보내면 비우고,
  키를 빼면 그대로 둔다. 나머지 필드는 `null` 이면 바꾸지 않는다
- **정원은 최신 모집 회차의 `STUDY_RECRUITMENT.RECRUITMENT_CAPACITY` 에 저장한다** (V26 에서 `STUDY.CAPACITY` 를 옮기고 삭제).
  목록 응답·목록 단계 필터(JPQL)·상세의 모집 상태 판정이 모두 같은 회차의 정원과 신청 수를 비교한다. 모집 회차가 없으면 정원 수정은 404 다
- `recruitmentTimeZones` 는 최신 모집 회차에 저장한다(V71). 남은 지역 행은 두고 빠진 지역만 지운다. `STUDY.TIMEZONE` 에는 더 쓰지 않는다
- 마감을 보내지 않은 수정은 `displayTimeZone` 이 달라도 저장된 마감 UTC 를 바꾸지 않는다 (PRD §6)
- 운영 콘솔(정보 탭)은 **바뀐 칸만** 보낸다. 마감이 지난 스터디의 다른 칸을 고칠 때 지난 `recruitDeadline` 을 다시 보내면 400 이다
- **클럽 기수의 시작일** (2026-12-13, ZAPP #232) — 백오피스 · 사이트 PATCH 가 같은 `applyUpdate` 를 탄다. `startAt` 의 KST 달이 그대로면 기본 반의 회차를 새 기간(시작일~마지막 진행일)에 맞춘다 — 빠진 날은 더하고, 기간 밖 날은 출석 기록이 없을 때만 지운다. 달이 바뀌거나 처음 넣으면 기수 시작 전(지금 < 기존 `START_AT`, 또는 기존 값 없음)에는 기본 반의 회차를 지우고 새 달로 다시 만든다. 값이 있는 시작일을 `null` 로 비우면 400. 이미 시작했으면 400 — [club-cohort](../club-cohort/spec.md) 「날마다 회차」
- 프론트엔드 사용처: `frontend/apps/back-office-front/src/features/studies/StudyInfoTab.tsx` (DELETE 도 같은 파일) — 호출은 `features/studies/queries.ts` `useUpdateStudy`. `/api/admin/studies/{studyId}` 로 옮긴다

### Response — 204 No Content

응답 바디 없음.

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 400 | INVALID_INPUT | 검증 실패 — title 30자 초과, oneLineSummary 빈 값, category 가 유효하지 않은 enum 값, recruitDeadline 이 과거이거나 null, capacity 가 1 미만, recruitmentTimeZones 규칙 위반, displayTimeZone 무효, recruitDeadline·startAt·endAt·discordChannelUrl·driveUrl 형식 오류, 새 endAt 이 지금 또는 그 전, 바꾼 뒤의 endAt 이 startAt 과 같거나 이름(종료일을 바꿨으면 `endAt:`, 시작일만 바꿨으면 `startAt:`), 바꾼 뒤의 마지막 진행일이 최신 모집 회차의 마감일과 같은 날이거나 그 전(종료일을 바꿨으면 `endAt:`, 마감일만 바꿨으면 `recruitDeadline:`), 사이트 PATCH 에 `endAt` 키가 있음, 시작한 클럽 기수의 `startAt` 을 다른 KST 달로 바꿈(`startAt: 시작한 클럽 기수는 다른 달로 옮길 수 없습니다.`). 실패한 필드를 `필드명: 사유` 형태로 응답 |
| 401 | UNAUTHORIZED | 로그인 필요 |
| 403 | FORBIDDEN | `/api/admin` — ADMIN 아님(네비게이터 포함). `/api/studies` — 캡틴도 그 스터디 네비게이터도 아님 |
| 404 | NOT_FOUND | studyId 에 해당하는 스터디 없음 |
| 409 | STUDY_ENDED | 끝난 스터디(`Study.canChangeEndAt` false)의 종료일을 바꾸거나 비움. 메시지는 `endAt: 끝난 스터디의 종료일은 바꿀 수 없습니다.` |

500(저장 실패)은 별도 errorCode 없이 처리.

### 종료일 (2026-12-06, ZAPP #195 · #199)

- 규칙은 [POL-0002 판정 규칙](../../01-planning/_registry/policies/POL-0002-study-status.md#판정-규칙)을 따른다 — 종료일은 끝나기 전이면 바꿀 수 있고, 모집 마감일보다 뒤여야 하며, 날짜만 넣은 종료일은 그날까지 진행한다
- 검증은 `Study` 한 곳이 한다. 수정은 `changePeriod(startAt, endAt, 마감일이 끝나는 순간, 마감일을 바꿨는가, now)`, 등록은 저장 전에 `newPeriodViolations` 로 같은 규칙을 모은다. 바꾸지 않은 값끼리의 순서는 보지 않는다 — 다른 칸만 고친 저장이 옛 데이터 때문에 막히지 않게
- **종료일은 모집 마감일보다 뒤여야 한다 — 날짜로 판정한다.** 마감은 날짜로 받으면 그날 23:59:59, 종료일은 다음 날 0시로 저장돼 시각으로만 비교하면 같은 날짜도 1초 차이로 통과한다. 그래서 종료 순간이 마감일이 끝나는 순간(마감일 다음 날 0시, `StudyDateInput.dayEndOf`)보다 늦어야 한다. 예(서울): 마감 12/10 이면 종료일 12/10 은 400, 12/11 부터 받는다. 마감일은 최신 모집 회차(`STUDY_RECRUITMENT` id 가 가장 큰 행) 기준이다. 백오피스 폼(`studyFormSchemaFor`)도 같은 기준으로 날짜를 비교하고 서버처럼 바꾼 칸이 있을 때만 순서를 보며, 종료일 달력은 시작일과 마감일 다음 날 가운데 늦은 날부터 연다
- 마감일을 바꾸는 경로는 등록 · 수정(백오피스 · 사이트) PATCH 뿐이고, 둘 다 이 규칙을 탄다. 추가 모집으로 새 모집 회차를 만드는 API 는 아직 없다 — 만들 때 같은 규칙을 넣는다
- 등록은 어긴 필드를 저장 전에 모두 모아 `필드: 사유` 를 쉼표로 이어 한 번에 400 으로 답한다(빈 값 · 형식 오류처럼 요청 검증 단계에서 걸리는 것은 그 단계가 모아 따로 답한다. 모집 시간대 규칙 위반처럼 값을 해석하다 걸리는 것과 프로그램 · 썸네일처럼 저장된 데이터를 보는 검사는 첫 실패 하나를 답한다). 백오피스 폼은 쉼표로 이은 메시지를 칸마다 나눠 보인다
- 끝났는지는 저장된 상태만 보지 않고 `Study.isEnded(now)` 로 본다 — 종료일이 지나고 스케줄러가 `ENDED` 로 저장하기 전 1분 사이에도 끝난 것이다
- 날짜를 다음 날 0시로 바꾸는 규칙은 `StudyDateInput.toEnd` 한 곳에 있다. 시작일처럼 `displayTimeZone` 달력으로 해석한다
- **사이트 PATCH 는 종료일을 받지 않는다.** 종료일이 지나면 1분 안에 명부 전체가 완료로 바뀌고 되돌릴 수 없어, 캡틴이 백오피스에서만 넣는다(POL-0002 「종료일은 캡틴이 백오피스에서 넣는다」). 지금 사이트 PATCH 를 부르는 화면은 없다. 썸네일처럼 조용히 무시하지 않고 400 으로 거절한다 — 무시하면 호출자는 바뀐 줄 안다
- 백오피스 정보 탭은 `canChangeEndAt` 이 false 면 종료일 칸을 잠근다. 화면이 날짜로 끝났는지 다시 계산하지 않는다. 잠긴 칸과의 순서 오류는 시작일 · 마감일 가운데 고칠 칸에 보인다. 상세 헤더는 `endDate` 를 「… 까지」로 보인다 — 종료 순간(다음 날 0시)을 보이면 캡틴이 하루 늦게 저장된 줄 알고 하루 당길 수 있다
- 백오피스 PATCH 가 `startAt` · `endAt` · `recruitDeadline` 을 보내면(사이트 PATCH 는 `startAt` · `recruitDeadline` 을 보내면) `STUDY` 행을 잠그고(`findByIdForUpdate`) 읽는다. 완료 전환 스케줄러도 같은 행을 잠그고 `ENDED` 로 저장하므로, 종료 순간에 걸친 요청이 끝난 스터디에 미래 종료일을 덮어쓰지 않는다. 동시에 들어온 기간 변경끼리 서로 옛 값으로 비교해 순서가 어긋난 채 저장되는 일도 막는다
- 종료일이 지난 `DRAFT` 는 공개할 수 없다(위 「공개 · 공개 취소」). 작성 중에 종료일이 지나면 종료일을 늦춘 뒤 공개한다
- 테스트: 단위 `StudyTest`(`changePeriod` · `newPeriodViolations` · `canChangeEndAt` · `publish`) · `StudyDateInputTest`(`toEnd` · `lastDayOf` · `dayEndOf`), 통합 `AdminStudyPublishIntegrationTest.publish_endAtPassed`, `AdminStudyCrudIntegrationTest`(등록 · 수정 저장과 `endDate`, 지금보다 이른 값 · 시작일보다 이른 값 400, 마감일과 같은 날 400 · 다음 날 통과, 등록의 여러 칸 오류를 한 번에, 수정에서 마감일 · 종료일 순서 400, 끝난 스터디 409, 진행 중 늦추기 · 비우기), `StudyUpdateIntegrationTest.siteRejectsEndAt` · `siteRejectsStartAtNotBeforeEndAt`. 종료일이 지난 스터디가 `ENDED` 가 되는 흐름은 #591 의 `StudyParticipantCompletionIntegrationTest` 가 덮는다

### 미확정

- **네비게이터 권한 범위** — 전 항목인가, 일부 항목은 캡틴 전용인가.
- **네비게이터의 맡은 스터디 범위** — 담당자–스터디 관계 테이블이 없으면 서버 측 권한 체크 불가. 별도 Story 에서 정의 필요.

---

## 스터디 삭제

> 유저스토리: 캡틴이 더 이상 사용하지 않는 스터디를 삭제한다.

### 인수 기준

| ID   | 기준                                                           |
| ---- | -------------------------------------------------------------- |
| AC-1 | 삭제된 스터디는 사용자 사이트 목록·상세에서 즉시 사라진다      |
| AC-2 | 스터디와 함께 크루 명단(참여 기록)과 출석 기록이 모두 삭제된다 |
| AC-3 | 삭제는 되돌릴 수 없다                                          |

### 기본 정보

- **Method**: DELETE
- **Path**: `/api/admin/studies/{studyId}` — `AdminStudyController`. 캡틴 전용이라 사이트 경로는 두지 않는다. 옛 `DELETE /api/studies/{studyId}` 는 없앴다
- **인증**: 필요 — 캡틴(ADMIN) 만 (`assertCaptain`). 크루 명단·출석 기록까지 함께 사라지므로 네비게이터는 불가
- **설명**: 스터디와 그에 달린 모든 모집·참여·출석 기록을 영구 삭제한다. 소프트 삭제가 아닌 물리 삭제다. 클럽의 다른 기수(형제 `STUDY` 행)는 영향받지 않는다 — `STUDY_PROGRAM` 은 그대로 남는다.

### Path Parameters

| 이름    | 타입 | 설명      |
| ------- | ---- | --------- |
| studyId | Long | 스터디 ID |

### Request Body

없음.

### Response — 204 No Content

응답 바디 없음.

### 삭제 시 함께 제거되는 데이터

| 테이블            | 조건                              | 비고                           |
| ----------------- | --------------------------------- | ------------------------------ |
| STUDY             | ID = studyId                      | 대상 기수 본체                 |
| STUDY_RECRUITMENT | STUDY_ID = studyId                | 모집 회차 전체(추가 모집 포함) |
| STUDY_APPLICATION | RECRUITMENT_ID in 위 회차         | 신청 기록                      |
| STUDY_GROUP       | STUDY_ID = studyId                | 반                             |
| STUDY_PARTICIPANT | STUDY_ID = studyId                | 크루 명단                      |
| STUDY_PARTICIPANT_GROUP_MOVE | STUDY_ID = studyId     | 반 이동 기록 ([ERD](../../docs/erd/STUDY_PARTICIPANT_GROUP_MOVE.md)) |
| ATTENDANCE        | STUDY_ID = studyId (또는 연관 FK) | 출석 기록                      |
| STUDY_DISCORD_LINK | PROGRAM_ID = 이 기수의 PROGRAM_ID, 같은 프로그램에 다른 기수가 없을 때만 | 연결은 프로그램 단위라 클럽의 다른 기수가 남아 있으면 둔다. 디스코드 카테고리 · 역할은 남는다 ([discord-study-link](../discord-study-link/spec.md) 「프로그램 단위 연결」) |

> 위 테이블 목록은 현재 ERD 기준이며, 관련 테이블이 추가되면 함께 갱신한다.

### Error Responses

| 상태 | errorCode    | 조건                            |
| ---- | ------------ | ------------------------------- |
| 401  | UNAUTHORIZED | 로그인 필요                     |
| 403  | FORBIDDEN    | 권한 없음 (ADMIN 아님)          |
| 404  | NOT_FOUND    | studyId 에 해당하는 스터디 없음 |

### 미확정

- **삭제 대신 보관(아카이브)** — 종료된 스터디의 출석 기록은 통계의 근거다. 아카이브 전환으로 대체할지 검토 필요.
- **진행 중 스터디 삭제 허용 여부** — 참여자가 있는 `STATUS=OPEN` 이후 단계 스터디도 삭제할 수 있게 할지, `CLOSED` 상태에서만 삭제 가능하게 막을지 미결.

---

## 신청 폼 · 신청 · 결과

유저스토리 「캡틴은 스터디 신청용 폼을 작성할 수 있다」·「크루는 스터디 신청 폼을 제출할 수 있다」·「캡틴은 스터디 신청서 결과를 모아볼 수 있다」는 [study-application/spec.md](../study-application/spec.md) 가 정본이다.

결정 요약 (상세는 그쪽):

- 저장 위치는 `STUDY.APPLICATION_FORM` (기수). 신청 행은 `STUDY_APPLICATION.RECRUITMENT_ID` (모집 회차)
- 이름·이메일은 폼에 두지 않고 계정에서 읽는다. 디스코드 별명·참여 요일은 플랫폼 기본 문항
- 질문 설명은 여러 줄 마크다운 원문

## 퍼널·계측

- 단계: 유입 → 활성화 (탐색 · 상세 · 신청 진입)
- 이벤트 (front, 이 API 를 쓰는 화면): `Study Filter Tab Changed` · `Study Category Filtered` · `Study Searched` · `Study Card Clicked` · `Hero CTA Clicked`, 신청 진입은 `Study Apply *` ([study-application](../study-application/spec.md))
- 이 문서로 바뀌는 이벤트는 없다. A/B 없음
- 운영 종료(2026-12-06): 해당 없음 — 캡틴의 운영 작업이라 퍼널 밖이고 이벤트를 더하지 않는다
