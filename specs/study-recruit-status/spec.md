# 모집 상태 (모집 마감 자동 판정) Spec

> ERD: [STUDY](../../docs/erd/STUDY.md) § "모집 상태" · [STUDY_RECRUITMENT](../../docs/erd/STUDY_RECRUITMENT.md) · 관련 스펙: [study/spec.md](../study/spec.md)
> Story PRD: [스터디 목록](../../01-planning/stories/crew-browse-studies/PRD.md) · [콘솔 스터디 목록](../../01-planning/stories/captain-list-all-studies/PRD.md)
> 생성일: 2026-09-15
> 상태: 구현완료. 모집 · 진행 분리(ST-049, ZAPP #147)는 스펙작성중 — 아래 [모집과 진행을 따로 본다](#모집과-진행을-따로-본다-st-049)
> 갱신: 2026-12-11 — 목록 단계에 `UPCOMING`(시작 예정) 추가, 상세에 `phase` 추가, 캡틴의 「즉시 마감」 · 「추가 모집」 API 추가 (결정 #D20)
> 이슈: Notion 51 「[기능] 모집 마감 (정원 도달 or 기한 만료 시 자동)」
> 시간대 확장 (2026-11-27 BE 반영): 판정은 그대로 **저장된 UTC 순간 하나**(`now >= RECRUIT_DEADLINE_AT`)로 한다 — 조회자 시간대를 보지 않는다. 목록 · 상세에 같은 판정의 `canApply`(= `recruitStatus == RECRUITING`, `Study.canApply`)와 조회 시간대로 포맷한 `recruitDeadlineFormatted`(`FormattedInstant` + `dDay`)를 더했다. `dDay` 는 표시용이라 판정에 쓰지 않고 마감 뒤에는 null 이다. 레거시 마감 UTC 는 이관하지 않는다 ([timezone §3.3 · §4.5](../timezone/spec.md)).

## WHAT

코호트가 아직 모집 중인지 마감됐는지를 **매 조회마다 계산해서** 목록·상세 응답에 실어 보낸다.
운영자가 "마감" 버튼을 누르는 게 아니라 **기한이 지나거나 정원이 차면 자동으로** 마감으로 보인다.

저장하지 않는다. 저장하면 "DB 에는 모집중인데 마감일은 지난" 상태가 생기고, 그걸 맞춰주는
배치가 필요해진다. 계산은 마감일·정원·신청자 수 셋이면 끝나므로 컬럼도 배치도 없다.

지금 프론트는 `cohort.status`(라이프사이클)를 모집 상태로 겸해서 쓰고 있다 —
`frontend/apps/core-front/src/features/studies/model.ts` 의 `DRAFT → 'recruiting'` 매핑이 그 흔적이다.
이 스펙이 두 축을 분리한다.

## 두 축을 겹치지 않는다

| | 타입 | 정하는 주체 | 저장 |
|---|---|---|---|
| `status` (라이프사이클) | `StudyStatus` = `DRAFT` / `OPEN` / `ONGOING` / `ENDED` / `CLOSED` (5단계 제안 — 구현은 아직 3값) | 사람(운영자·네비게이터) | `STUDY.STATUS` |
| `recruitStatus` (모집 상태) | `RecruitStatus` = `RECRUITING` / `RECRUIT_CLOSED` | 날짜·정원 | **안 함 (계산)** |

`recruitStatus` 는 `status = OPEN` 일 때만 값이 있다. 그 밖에서는 **`null`** —
"마감됐다"가 아니라 "모집 상태라는 개념이 없다"다. `DRAFT` 는 아직 공개 전이고 `ONGOING`·`ENDED`·`CLOSED` 는
모집 이후 단계이니, 그 넷은 `status` 가 이미 다 말해준다.

## 모집과 진행을 따로 본다 (ST-049)

스터디 상태(진행)와 모집 상태는 서로 다른 축이다. 진행 중이어도 모집을 열 수 있고, 시작 전이어도 모집이 마감될 수 있다 (2026-12-10 결정 #D20, ZAPP #147).

- **스터디 상태(진행 축)**: 작성 중 → 시작 전 → 진행 중 → 종료 → 운영 종료. 작성 중 · 운영 종료는 캡틴이, 나머지는 날짜(`START_AT` · `END_AT`)가 정한다. `STUDY.STATUS` 의 `ONGOING` 값은 저장하지 않는다 — 진행 중은 `START_AT` 경과로 계산한다 ([ERD](../../docs/erd/STUDY.md))
- **모집 상태**: 모집중 / 마감. 마감일 · 정원 자동 판정 위에 캡틴의 「즉시 마감」 · 「추가 모집」을 얹는다. 시작 전 · 진행 중에만 있다
- 사용자 사이트 목록 단계(`phase`)는 둘을 묶어 보인다

| `phase` | 진행 | 모집 | 사이트 탭 | 카드 배지 |
|---|---|---|---|---|
| `RECRUITING` | 시작 전 | 모집중 | 모집 중 | 모집중 (D-N) |
| `UPCOMING` | 시작 전 | 마감 | 시작 예정 | 모집 마감 |
| `ONGOING` | 진행 중 | 모집중이면 `canApply = true` | 진행 중 | 진행중 · 추가 모집 / 진행중 |
| `CLOSED` | 종료 · 운영 종료 | 없음 | 종료 | 모집 마감 |

판정 순서(`Study.phase`, 목록 JPQL `PHASE_RANK` 가 같은 규칙): 끝났다 → `CLOSED`, 시작했다 → `ONGOING`, 모집중 → `RECRUITING`, 나머지 → `UPCOMING`. 기본 정렬은 선언 순서(모집 중 → 시작 예정 → 진행 중 → 종료)다.

예전에는 시작 전인데 마감된 스터디가 `CLOSED`(종료 탭)로 나왔다. 마감일부터 시작일까지 모든 스터디가 이 구간을 거쳐, 합격한 크루가 자기 스터디를 「종료」에서 찾았다.

신청 가능 여부는 `canApply` 하나로 정한다. 시작일은 보지 않는다 — 진행 중 추가 모집이면 신청을 받는다. 화면도 `phase` 로 신청을 다시 막지 않고 `canApply` 를 따른다.

## 판정 규칙

```
status != OPEN                        → null
스터디가 끝났다 (Study.isEnded)                    → RECRUIT_CLOSED
now >= recruitDeadline                            → RECRUIT_CLOSED
recruitmentCapacity != null && 현재 크루 수 >= recruitmentCapacity → RECRUIT_CLOSED
그 외                                              → RECRUITING
```

| 경계 | 결과 | 근거 |
|---|---|---|
| `OPEN` 인데 `END_AT` 이 지났다 | `RECRUIT_CLOSED` | 끝난 스터디다. 완료로 정원 인원이 줄어도 모집이 다시 열리지 않는다. 스케줄러가 1분 안에 `ENDED` 로 저장하면 첫 줄에 걸려 `null` 이 된다 (2026-12-05) |
| `now == recruitDeadline` (정확히 마감 시각) | `RECRUIT_CLOSED` | ERD 가 `now() >= RECRUIT_DEADLINE` 을 마감으로 쓴다. 마감 시각 그 순간은 이미 못 받는다 |
| `recruitmentCapacity == null` | 정원으로는 마감 안 됨 | 무제한. 크루가 9999 여도 `RECRUITING` |
| 현재 크루 수 `== recruitmentCapacity` | `RECRUIT_CLOSED` | 정원 "도달"이 마감. 초과까지 기다리지 않는다 |

**정원·마감·현재 크루 수는 스터디 단위다.** `STUDY_RECRUITMENT.RECRUITMENT_CAPACITY` 를 정원으로 쓴다. **정원을 차지하는 인원은 명부 기준이다 — 하차(WITHDRAWN) 가 생기면 빈자리가 열린다 (결정 D4-A).** 현재 크루 수는 `STUDY_PARTICIPANT.STATUS = ACTIVE` 이면서 `PARTICIPANT_ROLE IN (MEMBER, LEADER)` 인 행의 수다. 모집 회차가 여러 개면 id 최대인 회차 1건을 기준으로 판정한다 ([study/spec.md](../study/spec.md)). 응답 필드명 `capacity` 는 유지하되 값은 그 회차의 `RECRUITMENT_CAPACITY` 다.

구현: `Study.recruitStatus(long crewCount)` — `isClosingSoon()` 바로 옆.
현재 크루 수는 `STUDY_PARTICIPANT` 애그리거트 소관이라 엔티티가 직접 세지 않고 **인자로 받는다**
(`StudyParticipantRepository.countCapacityHoldersByStudyIds` — 애그리거트 사이는 ID 참조, [ddd-guide](../../docs/backend-development-guide/ddd-guide.md)).

## 정원을 차지하는 인원 — 명부 기준 (결정 D4-A)

신청(STUDY_APPLICATION)은 명부(STUDY_PARTICIPANT) 합류와 동시에 이루어지며 별도 상태 없이 행이 남는다.
하차(WITHDRAWN) 후 신청 행은 그대로 남지만 명부 행 상태가 WITHDRAWN 으로 바뀐다.
신청 행 수는 감소하지 않으므로 하차가 생겨도 모집이 "정원 마감"으로 고정되는 버그가 발생한다.

**정원을 차지하는 인원은 현재 명부(ACTIVE + CAPACITY_ROLES)로 센다.**

| 명부 역할/상태 | 정원 차지 | 왜 |
|---|---|---|
| ACTIVE + MEMBER | O | 현재 참여 중 |
| ACTIVE + LEADER | O | 네비게이터도 자리를 차지한다 |
| WITHDRAWN (모든 역할) | X | 하차로 자리를 비웠다 |

**표시(`currentApplicants`)와 정원 판정은 같은 수를 쓴다.** 프론트가 이 값을
`seats: { total: capacity, taken: currentApplicants }` 로 그리고 있어
두 수가 갈리면 정원 20 에 `21/20` 이 찍힌다.
"N명 참여 중" 표시와 "정원 도달" 판정은 같은 수여야 한다.

**완료(COMPLETED)는 표시에만 더한다** (2026-12-05, [study-participant 「완료」](../study-participant/spec.md#완료-completed)).
스터디가 종료(`ENDED`)되면 `ACTIVE` 가 `COMPLETED` 로 넘어가 정원을 차지하는 인원이 0 이 된다. 표시까지 0 이 되면 끝난 스터디가
「0명」으로 보이고 백오피스 「인원」 정렬에서 맨 뒤로 밀린다. 그래서 둘을 가른다.

| 수 | 기준 | 쓰는 곳 |
|---|---|---|
| 정원을 차지하는 인원 | `ACTIVE` + CAPACITY_ROLES | `recruitStatus` · `canApply` · `phase` (`countCapacityHoldersByStudyIds` · `CAPACITY_HOLDER_COUNT`) · 신청 정원 검사 (`StudyApplicationService.checkCapacity` 의 `countByStudyIdAndStatusAndParticipantRoleIn(ACTIVE)`) |
| 보이는 인원 | `ACTIVE` · `COMPLETED` + CAPACITY_ROLES | `currentApplicants` · 백오피스 `sort=APPLICANTS_*` (`countCrewByStudyIds` · `CREW_COUNT`) |

`COMPLETED` 행은 끝난 스터디에만 생긴다(종료일 늦추기는 진행 중인 스터디에서만 허용하기로 했다. [study-participant 미확정](../study-participant/spec.md#미확정)). 그래서 끝나지 않은 스터디에서는 두 수가 같고, 위 `21/20` 문제는 생기지 않는다.
끝난 스터디는 `recruitStatus` 가 `RECRUIT_CLOSED`(`ENDED` 로 저장된 뒤에는 `null`)이고 `canApply = false` 다. 정원이 비어도 모집이 다시 열리지 않고, 신청 제출도 `409`(저장된 뒤에는 `404`)다. 백오피스 `recruitStatus=RECRUITING` 필터도 `END_AT` 이 지난 스터디를 뺀다(`BackofficeStudyQueryDao`).

---

## 스터디 목록 조회 — 응답 변경

### 기본 정보

- **Method**: GET
- **Path**: `/api/studies`
- **인증**: 불필요 (공개)
- **변경**: `cohort` 에 `recruitStatus` 필드 추가. 나머지 필드·필터·페이지네이션 그대로

### Response — 200 (변경분만)

```json
{
  "items": [
    {
      "studyId": 1,
      "cohort": {
        "cohortId": 1,
        "status": "OPEN",
        "recruitStatus": "RECRUITING",
        "capacity": 20,
        "currentApplicants": 18,
        "recruitDeadline": "2026-10-01T00:00:00Z",
        "closingSoon": false
      }
    }
  ],
  "total": 1, "offset": 0, "limit": 20
}
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| cohort.recruitStatus | String | Y | `RECRUITING` / `RECRUIT_CLOSED`. `status != OPEN` 이면 null | 계산: 위 [판정 규칙](#판정-규칙) |
| phase | String | N | `RECRUITING` / `UPCOMING` / `ONGOING` / `CLOSED`. 필터 `?status=` 도 같은 값을 받는다. `UPCOMING` 은 2026-12-11 추가 | 계산: [모집과 진행을 따로 본다](#모집과-진행을-따로-본다-st-049) |
| cohort.currentApplicants | long | N | 참여 중이거나 완료한 크루 수 (명부 ACTIVE · COMPLETED + CAPACITY_ROLES). 끝나지 않은 스터디는 정원 판정과 같은 수 | 계산: `STUDY_PARTICIPANT.STATUS IN (ACTIVE, COMPLETED) AND ROLE IN (MEMBER, LEADER)` |

### Error Responses

변경 없음.

---

## 스터디 상세 조회 — 응답 변경

### 기본 정보

- **Method**: GET
- **Path**: `/api/studies/{studyId}`
- **인증**: 불필요 (공개)
- **변경**: `cohort` 에 `recruitStatus` 필드 추가

### Response — 200 (변경분만)

```json
{
  "id": 1,
  "cohort": {
    "id": 1,
    "status": "OPEN",
    "recruitStatus": "RECRUIT_CLOSED",
    "capacity": 20
  }
}
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| cohort.recruitStatus | String | Y | 목록과 같은 규칙·같은 신청자 수 쿼리 | 계산: 위 [판정 규칙](#판정-규칙) |
| phase | String | Y | 목록과 같은 단계. 작성 중이면 null. 백오피스 상세(`GET /api/admin/studies/{studyId}`)도 같은 값을 준다 (2026-12-11) | 계산: `Study.phase` |

상세도 `currentApplicants` 를 내려준다([study](../study/spec.md#스터디-상세-조회), #681). 값은 목록과 달리
**정원을 차지하는 인원**(`ACTIVE` 만)이라, 완료자가 있는 끝난 스터디에서는 목록의 값과 다를 수 있다.

### Error Responses

변경 없음.

### 프론트엔드 사용처

- `frontend/apps/core-front/src/features/studies/model.ts` — `toStudy()` 가 모집 상태를 `recruitStatus` 로 그린다 (예전 `mapStatus()` 가
  `cohort.status` 로 흉내내던 것을 교체)
- 스터디 목록 상태 필터 (지연 · 아연)

---

## 모집 즉시 마감 (ST-049)

### 기본 정보

- **Method**: POST
- **Path**: `/api/admin/studies/{studyId}/recruitment/close`
- **인증**: 캡틴(ADMIN)
- **동작**: 최신 모집 회차의 `RECRUIT_DEADLINE_AT` 을 지금으로 당긴다. 진행 중이어도 된다. 응답 204

스터디 행 → 모집 회차 행 순서로 잠근다. 신청 제출(계정 → 스터디 → 회차)과 같은 방향이라 마지막 한 자리 신청과 겹쳐도 한쪽이 기다린다.

### Error Responses

| 상태 | errorCode | 조건 |
|---|---|---|
| 403 | FORBIDDEN | 캡틴이 아니다 |
| 404 | NOT_FOUND | 스터디나 모집 회차가 없다 |
| 409 | STUDY_NOT_PUBLISHED | 작성 중(`DRAFT`) |
| 409 | STUDY_ENDED | 끝났다(`Study.isEnded`) |
| 409 | RECRUITMENT_ALREADY_CLOSED | 이미 마감 — 마감일 경과 또는 정원 도달. 두 번 누름 |

## 추가 모집 (ST-049)

### 기본 정보

- **Method**: POST
- **Path**: `/api/admin/studies/{studyId}/recruitments`
- **Query**: `displayTimeZone` (선택) — 날짜만 보낸 마감을 해석할 시간대. 없으면 백오피스 표시 시간대 규칙
- **인증**: 캡틴(ADMIN)
- **동작**: 새 모집 회차(`STUDY_RECRUITMENT` 행)를 연다. 응답 201, `Location: /api/admin/studies/{studyId}`

### Request

```json
{ "recruitDeadline": "2027-01-10", "capacity": 15 }
```

| 필드 | 타입 | 필수 | 설명 |
|---|---|---|---|
| recruitDeadline | String | Y | 날짜(`YYYY-MM-DD`, 표시 시간대 23:59:59) 또는 ISO-8601 순간. 지금보다 뒤여야 하고, 마지막 진행일이 마감일보다 뒤여야 한다 |
| capacity | Integer | N | 기수 전체 정원 — 이미 참여 중인 크루도 센다. 지금 참여 인원(명부 ACTIVE · 정원 역할)보다 커야 한다. null 이면 제한 없음 |

새 회차의 제목은 「N차 모집」(N = 이 기수의 회차 수 + 1), 설명 · 모집 시간대는 직전 회차에서 물려받는다. `START_AT` 은 지금이다. 신청서와 질문은 기수(`STUDY.APPLICATION_FORM`)에 있어 그대로 쓴다. 판정은 이미 id 최대 회차를 보므로 여는 순간부터 새 회차로 판정하고 신청도 새 회차로 들어간다.

정원을 기수 전체로 두는 이유: 정원 판정이 회차와 관계없이 명부 ACTIVE 전체를 센다(결정 D4-A). 회차별 추가 인원으로 받으면 판정 쿼리를 회차별로 나눠야 한다.

### Error Responses

| 상태 | errorCode | 조건 |
|---|---|---|
| 400 | INVALID_INPUT | `recruitDeadline` 누락 · 과거 · 마지막 진행일 이후(`recruitDeadline:`), `capacity` 1 미만 · 지금 인원 이하(`capacity:`) |
| 403 | FORBIDDEN | 캡틴이 아니다 |
| 404 | NOT_FOUND | 스터디나 모집 회차가 없다 |
| 409 | STUDY_NOT_PUBLISHED | 작성 중(`DRAFT`) |
| 409 | STUDY_ENDED | 끝났다 |
| 409 | RECRUITMENT_STILL_OPEN | 모집이 열려 있다 — 마감일 · 정원은 정보 탭(`PATCH /api/admin/studies/{studyId}`)에서 바꾼다 |

### 프론트엔드 사용처

- 백오피스 스터디 상세 머리 `RecruitmentControl` — 모집중이면 「모집 즉시 마감」, 마감이면 「추가 모집 열기」 하나만 보인다. 시작 전 · 진행 중에만 그린다
- 백오피스 스터디 상세 머리 배지 — 스터디 상태(시작 전 · 진행 중 …)와 모집 상태(모집중 · 모집 마감)를 따로 보인다
- 백오피스 등록 · 수정 폼 — 「진행 시작일은 모집 마감일보다 빠를 수 없어요」 규칙을 지웠다. 서버도 이 순서를 보지 않는다. 종료일이 마감일 뒤여야 한다는 규칙은 그대로다

## 스키마 변경

**없다.** 파생 상태라 컬럼을 만들지 않았으므로 `V12__*.sql` 도 없다. ST-049 도 스키마를 바꾸지 않는다 — 즉시 마감은 마감일을 당기고, 추가 모집은 기존 `STUDY_RECRUITMENT` 에 행을 더한다.
엔티티 필드도 안 늘었다 (`StudyCohort` 에 메서드만 추가).

## 테스트

| 위치 | 덮는 것 |
|---|---|
| `domain/.../StudyCohortTest` | 판정 규칙 단위 — 마감 시각 정확히 now / 1초 전 / 경과, 정원 도달·초과, `recruitmentCapacity` null, `DRAFT`·`CLOSED` → null |
| `domain/.../StudyTest` | `phase` — 시작 전 마감 `UPCOMING`, 진행 중 + 모집중 `ONGOING` · `canApply`, `recruitDeadlineViolations` |
| `api/.../StudyListIntegrationTest` | 목록 4단계 필터와 응답 `phase` 일치, 정렬, 종료 임박 필터가 진행 중 추가 모집을 포함 |
| `api/.../AdminStudyRecruitmentIntegrationTest` | 즉시 마감 · 추가 모집 성공과 409 · 400 |
| `api/.../StudyRecruitStatusIntegrationTest` | 목록·상세 응답에 필드가 실제로 실리는지, 마감 시각·정원 도달·무제한 정원·`STATUS != OPEN` 케이스 종단 검증 (명부 WITHDRAWN 하차 후 빈자리 오픈 케이스는 `AdminStudyListIntegrationTest`·`AdminStudyQueryIntegrationTest` 참조) |

## 퍼널·계측

- 퍼널 단계: 활성화(신청). 진행 중 추가 모집이 열리면 진행 중 스터디에서도 신청이 생긴다
- 이벤트 추가 · 변경: 이벤트 이름은 그대로다. 값이 하나 늘었다 — `Study Filter Tab Changed` 의 `tab` 과 `study_status` 속성(`Study Card Clicked` · `Study Apply CTA Clicked` · `Study Apply Completed` 등 `StudyBaseProps`)에 `upcoming`
- OMTM 기대: 진행 중 스터디의 신청 수가 0 에서 늘어난다. 측정은 `Study Apply Completed` 를 `study_status = ongoing` 으로 나눠 배포 전후 4주를 비교한다
- 실험: 하지 않는다. 캡틴이 손으로 여는 기능이라 대조군을 만들 수 없다
- 캡틴의 즉시 마감 · 추가 모집은 운영 동작이라 이벤트를 보내지 않는다

## 미확정

- `UPCOMING` 은 2026-12-11 에 **다른 뜻으로** 다시 생겼다 — 「모집 예정」이 아니라 「모집 마감 · 시작 전(시작 예정)」이다. 아래 줄은 옛 「모집 예정」 이야기다
- ~~`UPCOMING`(모집예정)~~ → **폐지**: 예약 공개는 없다. 공개 = 모집 시작이라 캡틴이 모집을 시작하는 순간(`STATUS: DRAFT → OPEN`) 모집도 함께 시작되고, `DRAFT` 는 목록에 나오지 않는다. 그래서 모집예정으로 판정할 구간이 없다
- ~~`ONGOING` 저장~~ → **2026-12-10 결정 #D20 으로 대체**: 진행 중은 `START_AT` 경과로 계산하고 `STATUS` 에 저장하지 않는다. 모집 판정을 `STATUS` 에서 떼어 낸 대신이다
- ~~`ONGOING` / `ENDED`~~ → **결정(2026-09-22 제안)**: 진행·종료는 모집 상태가 아니라 라이프사이클 `STATUS` 로 **저장**한다 (`DRAFT → OPEN → ONGOING → ENDED → CLOSED`, [전이 규칙](../../docs/erd/STUDY.md#상태--status-운영진행-라이프사이클)). 날짜로 계산하지 않고 사람·이벤트가 바꾼다. `RecruitStatus` 는 모집중/마감 둘만 유지하고 `status != OPEN` 이면 `null` 이라는 규칙은 그대로다
- **[NEEDS CLARIFICATION] 서버측 `recruitStatus` 필터 파라미터.**
  목록은 필터 → 정렬 → `offset/limit` 순으로 **서버에서** 자르므로, 프론트가 받은 페이지만
  걸러내면 페이지마다 개수가 들쭉날쭉해진다. 상태 필터를 제대로 하려면
  `GET /api/studies?recruitStatus=RECRUITING` 가 필요하다. 이번엔 "노출"까지만 하고
  파라미터는 안 넣었다 — 필터 스펙(기본값·`status` 와의 조합)은 FE 와 합의가 먼저다.
- **[NEEDS CLARIFICATION] `closingSoon` 과의 관계.**
  `closingSoon`(`StudyCohort.isClosingSoon()`)은 `status = OPEN` + 마감일이 `now + 3일` 이전인지만
  본다. 그래서 (a) 정원이 차서 `RECRUIT_CLOSED` 인데 `closingSoon = true`, (b) **마감일이 이미 지난**
  코호트도 `closingSoon = true` 두 조합이 나온다. 둘 다 `recruitStatus == RECRUITING` 일 때만
  true 로 좁히면 한 번에 풀리는데, 지금 화면 표기를 바꾸는 일이라 이번 PR 에서는 건드리지 않았다.

## 변경이력

| 날짜 | 변경 | 근거 |
|---|---|---|
| 2026-09-15 | 최초 작성 — `RecruitStatus` 파생 상태 + `countByStudyIds` 정원 판정 기준 수정 | Notion 이슈 51 |
| 2026-09-22 | 상시 모집·`UPCOMING`·`STUDY.CAPACITY`·`IS_HIDDEN` 폐지, `status` 5단계로 확장 (제안 — 백엔드 미반영) | 스키마 정리 제안 |
| 2026-11-07 | 정원 판정 기준을 신청 건수 → 명부 ACTIVE 로 변경 (결정 D4-A). 하차 후 빈자리가 열린다 | P1-10 |
| 2026-12-05 | 보이는 인원(`currentApplicants` · 백오피스 인원 정렬)에 완료(`COMPLETED`)를 더한다. 정원 판정은 ACTIVE 그대로. 끝난 스터디는 `RECRUIT_CLOSED` · `canApply = false`. 종료일이 지나면 `ENDED` 로 저장해 `null` 이 된다 | ZAPP #193 |
| 2026-12-11 | 모집과 진행을 따로 본다 — 목록 단계 `UPCOMING`(시작 예정) 추가, 상세 `phase` 추가, 즉시 마감 · 추가 모집 API, 시작일과 마감일 순서 규칙 삭제 | ZAPP #147 · 결정 #D20 |
