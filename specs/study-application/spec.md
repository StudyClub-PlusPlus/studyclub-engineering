# 스터디 신청 API Spec

> ERD: [STUDY](../../docs/erd/STUDY.md) · [STUDY_APPLICATION](../../docs/erd/STUDY_APPLICATION.md) · [STUDY_RECRUITMENT](../../docs/erd/STUDY_RECRUITMENT.md) · [STUDY_PARTICIPANT](../../docs/erd/STUDY_PARTICIPANT.md) · [ACCOUNT](../../docs/erd/ACCOUNT.md)
> 갱신: 2026-12-22 — 추가 질문 타입에 `TIME`(시각, `HH:mm`)을 더한다. 백오피스 신청 폼은 설문 제목·설명을 기본 문구가 채워진 채 편집하고, 기본 문구 그대로면 비워 보낸다
> 갱신: 2026-12-11 — 신청자가 들어가는 기본 반은 일반 반(`GROUP_TYPE = REGULAR`) 중 처음 만든 반이다. 킥오프 반(V78)에는 넣지 않는다
> 갱신: 2026-12-01 — 모집이 시작되거나 신청이 들어온 뒤에도 담당 캡틴이 신청 폼을 고친다 (ZAPP #165, ST-023). 신청 행에 신청 당시 질문 사본(`QUESTIONS_SNAPSHOT`)을 함께 저장하고, 작성 중 폼이 바뀌면 질문 버전으로 막는다. 행사 신청과 같은 방식이다 ([event 「신청 질문의 보존」](../event/spec.md#신청-질문의-보존)). 아래 [신청 질문의 보존](#신청-질문의-보존) (→ [share 12-01](../../docs/share/2026-12-01-study-form-edit-after-recruit.md))
> 갱신: 2026-11-18 — 참여 중단(`WITHDRAWN`)된 사람은 같은 스터디에 다시 신청할 수 없다(`409 STUDY_WITHDRAWN`). 내 신청 여부는 스터디 전체 기준 `applied` 와 `withdrawn` 을 준다
> 갱신: 2026-11-16 — 담당 캡틴 판정을 `STUDY.CREATED_BY` 에서 `STUDY.OWNER_CAPTAIN_ID` 로 ([share 11-16](../../docs/share/2026-11-16-owner-captain-assignable.md)). 처음 값은 만든 캡틴, 백오피스 신청자 탭에서 바꾼다
> 생성일: 2026-09-19
> 상태: 스펙작성중
>
> 유저스토리:
> - 캡틴은 스터디 신청용 폼을 작성할 수 있다
> - 크루는 스터디 신청 폼을 제출할 수 있다
> - 캡틴은 스터디 신청서 결과를 모아볼 수 있다
>
> 기획 근거: playground 프로토 (`ApplicationFormTab` · `ApplyDialog` · `ResultsTab`)
>
> Story PRD:
> - [캡틴으로서, 스터디 신청용 폼을 제작할 수 있다](../../01-planning/stories/captain-application-form/PRD.md)
> - [크루로서, 스터디 신청 폼을 제출할 수 있다](../../01-planning/stories/crew-submit-application/PRD.md)
> - [캡틴으로서, 스터디 신청서 결과를 모아볼 수 있다](../../01-planning/stories/captain-application-results/PRD.md)

신청 폼 정의는 **기수(`STUDY.APPLICATION_FORM`)** 에 두고, 신청 행은 **모집 회차(`STUDY_APPLICATION.RECRUITMENT_ID`)** 에 붙인다. `STUDY_COHORT` 경로(`/cohorts/{cohortId}/…`)는 쓰지 않는다.

ERD 문서 일부(`STUDY_APPLICATION.md`, `STUDY_RECRUITMENT.md`)는 아직 `STUDY_COHORT` 를 가리킨다. 이 스펙의 정본은 [STUDY.md](../../docs/erd/STUDY.md) · [erd/README.md](../../docs/erd/README.md) 다이어그램이다.

## 엔드포인트 목록

| Method | Path | 설명 | 인증 | 스토리 | 상태 |
|--------|------|------|------|--------|------|
| GET | /api/studies/{studyId}/application-form | 신청 폼 조회 | 공개 (OPEN 기수) | 캡틴 설계 · 크루 제출 | 구현완료 |
| PUT | /api/studies/{studyId}/application-form | 신청 폼 저장 (사용자 사이트) | **폐기 — 코드에서 지운다** (2026-10-07). 네비게이터는 폼을 고치지 않고, 담당 캡틴은 백오피스 경로를 쓴다 | 캡틴은 스터디 신청용 폼을 작성할 수 있다 | 폐기 |
| GET | /api/admin/studies/{studyId}/application-form | 신청 폼 조회 (백오피스) | O (캡틴 누구나) | 캡틴은 스터디 신청용 폼을 작성할 수 있다 | 구현완료 |
| PUT | /api/admin/studies/{studyId}/application-form | 신청 폼 저장 (백오피스) | O (담당 캡틴만) | 캡틴은 스터디 신청용 폼을 작성할 수 있다 | 구현완료 |
| POST | /api/studies/{studyId}/applications | 신청 제출 | O (로그인 + 디스코드 연동) | 크루는 스터디 신청 폼을 제출할 수 있다 | 구현완료 — 같은 트랜잭션에서 기본 반 명부 편입 (2026-10-20, → [share 10-18](../../docs/share/2026-10-18-roster-on-apply.md)) |
| GET | /api/studies/{studyId}/applications/me | 내 신청 여부 | O (로그인) | 크루는 스터디 신청 폼을 제출할 수 있다 | 구현완료 |
| GET | /api/admin/studies/{studyId}/applications | 신청 결과 목록 | O (캡틴 누구나) | 캡틴은 스터디 신청서 결과를 모아볼 수 있다 | 구현완료 |
| POST | /api/me/discord/link | 디스코드 계정 연동 | O (로그인) | 크루는 스터디 신청 폼을 제출할 수 있다 | 구현완료 |
| DELETE | /api/me/discord/link | 디스코드 연결 해제 | O (로그인) | 마이페이지 디스코드 연결 ([profile-edit](../profile-edit/spec.md#디스코드-연결-화면-계약-2026-10-25)) | 구현완료 |

상태: `스펙작성중` → `스펙확정` → `구현중` → `구현완료`

## 공통 사항

### 담당 캡틴 신청 알림 (2026-11-26)

- 신청 성공 시 현재 `STUDY.OWNER_CAPTAIN_ID` 의 ADMIN 계정에게 `STUDY_APPLICATION_RECEIVED/EMAIL` 을 예약한다. 등록자·네비게이터·전체 운영진에게 보내지 않는다. 담당 캡틴 본인의 신청은 조용히 생략한다.
- `StudyApplicationSubmitted` 를 BEFORE_COMMIT 에 구독한다. 신청서·명부·메일 예약은 함께 커밋한다. 예약 DB 오류는 모두 롤백하고 실제 메일 발송 실패는 신청을 취소하지 않는다. 같은 신청의 중복 요청은 기존 409 검사로 예약 전에 막는다.
- 잠금은 신청 계정 → 스터디 → 모집 회차 순서다. 담당자 변경·탈퇴의 담당자 비우기도 같은 스터디 행을 잠근다. 메일 예약 중 수신 계정을 다시 잠그지 않는다(계정 → 스터디 순서 역전 방지).
- 담당자 없음(`OWNER_MISSING`), 계정 없음(`OWNER_ACCOUNT_NOT_FOUND`), ADMIN 아님(`OWNER_NOT_ADMIN`), 템플릿 없음(`TEMPLATE_MISSING`)이면 신청은 성공하고 메일 예약만 생략한다. 커밋 후 각 건의 사유·스터디 ID·신청 ID를 서버 로그에 남긴다. 운영 WARN 알림은 같은 스터디·사유를 서버 인스턴스마다 10분 단위로 묶는다. 최초 1건은 바로 알리고 이후 건수는 주기적으로 모아 보낸다. 재시작 시 집계는 사라지지만 개별 로그는 남는다.
- 본문에는 `{{studyTitle}}` 와 `{{applicationsUrl}}` 만 사용한다. 신청자 개인정보·답변은 넣지 않는다. 링크는 서버 설정 백오피스 주소 + `/studies/{studyId}?tab=crew` 이며 기존 로그인 후 복귀를 따른다.
- 같은 조건의 템플릿이 여럿이면 각각 예약한다. 과거 신청이나 누락 건을 소급 발송하지 않는다. 누락은 NOTIFICATION 행이 없어 발송 이력 재발송 대상이 아니다.
- 실패 행은 수신자가 현재 담당 캡틴(ADMIN)일 때만 재발송한다. 담당자·신청·스터디가 달라지거나 없어지면 `STATE_CHANGED` 로 제외한다. 목록의 `canResend` 도 같은 판정과 조회 재료를 사용한다.


- **accountId**: JWT `authentication.getPrincipal()`. 바디로 받지 않는다.
- **캡틴**: `ACCOUNT.SYSTEM_ROLE=ADMIN`. 스터디와 상관없는 계정 권한이다 ([POL-0001](../../01-planning/_registry/policies/POL-0001-roles.md)).
- **담당 캡틴**: 처음엔 이 기수를 생성한 캡틴, 백오피스 신청자 탭에서 바꾼다. 판정은 `STUDY.OWNER_CAPTAIN_ID = accountId` (2026-11-16). 저절로 참여하지 않는다. 참여하려면 크루처럼 신청하고, 신청하면 명부·정원 모두 크루와 같다 (2026-10-14, [POL-0001](../../01-planning/_registry/policies/POL-0001-roles.md)). `OWNER_CAPTAIN_ID` 가 NULL 인 기수는 담당 캡틴이 없으므로 캡틴 누구나 담당으로 본다.
- **네비게이터**: 이 기수 `STUDY_PARTICIPANT.PARTICIPANT_ROLE` 이 `LEADER` 인 크루. 신청 폼 수정·신청 결과 조회 권한이 없다 (백오피스 접근 불가).
- **날짜**: UTC ISO 8601.
- **에러 바디**: `{ "errorCode", "errorMessage" }`. `fields` 객체는 추가하지 않는다. 별명·폼 답·`DISCORD_ID`·`DISCORD_HANDLE` 원문은 넣지 않는다.
- **500**: 예기치 않은 서버 오류 시 `INTERNAL_ERROR`.

### 열려 있는 모집 회차

신청 제출·내 신청 조회는 기수의 **현재 열려 있는** `STUDY_RECRUITMENT` 한 건에 붙는다.

| 조건 | 판정 |
|------|------|
| 기수 `STUDY.STATUS` | `OPEN` |
| 시각 | `START_AT <= now() < RECRUIT_DEADLINE_AT` |
| 정원 | 아래 [정원](#정원) |

해당하는 행이 없으면 모집 마감으로 본다.

### 정원

신청은 선착순이 아니다. 분반 배정 전에는 신청서 수가 모집 정원을 초과해도 허용한다. 신청서 수 자체는 정원 검사에 사용하지 않는다.

비교 대상은 **분반 정원이 아니다.** 반은 신청 이후에 정한다. 대기열 없음.

1. `STUDY_RECRUITMENT.RECRUITMENT_CAPACITY` 가 있으면 — 기수 명부에서 `STATUS = ACTIVE`인 크루(`MEMBER`·`LEADER`)와 비교한다. 네비게이터와 신청한 담당 캡틴도 포함한다. `WITHDRAWN`·`COMPLETED`·`DELETED`는 제외한다
2. 없으면 인원 제한 없음

기수 단위 정원(`STUDY.CAPACITY`)은 없다.

**담당 캡틴도 신청했으면 정원에 들어간다** ([POL-0001](../../01-planning/_registry/policies/POL-0001-roles.md), 2026-10-14). 신청이 곧 참여라 크루와 구분하지 않는다 (→ [share 10-14](../../docs/share/2026-10-14-class-title-and-captain-applies.md)). 신청하지 않은 담당 캡틴은 명부에 없으므로 세지 않는다.

가득이면 저장하지 않는다.

### APPLICATION_FORM (STUDY.APPLICATION_FORM)

캡틴이 저장하는 JSON. **플랫폼 기본 문항(디스코드 별명·참여 가능 요일·일정 참여 확인)은 이 배열에 넣지 않는다.** 서버가 신청 화면에 항상 붙인다.

```json
{
  "title": "AI 논문 스터디 신청",
  "description": "매주 목요일 논문을 읽습니다.\n\n**준비물**은 가이드를 보세요.",
  "questions": [
    {
      "id": "reason",
      "label": "지원 사유",
      "type": "TEXT",
      "required": true,
      "placeholder": "내 답변",
      "description": "선택 입력입니다.\n\n**자유롭게** 적어도 됩니다."
    }
  ],
  "askAvailableDays": false
}
```

| 필드 | 타입 | 필수 | 제약 | 설명 |
|------|------|------|------|------|
| title | String | N | trim 후 1~200자. 빈 문자열은 null 과 같다 | 설문 제목. 없으면 `STUDY.TITLE` |
| description | String | N | TEXT. 마크다운 원문 저장. 서버는 HTML 로 바꾸지 않는다 | 설문 설명. 없으면 `STUDY.ONE_LINE_SUMMARY` |
| questions | Array | Y | 빈 배열 허용 — 추가 질문 없음 | 캡틴이 만든 추가 질문. 순서 = 화면 순서 |
| questions[].id | String | Y | 폼 안에서 UNIQUE. 공백 불가 | `FORM_ANSWER.answers` 키 |
| questions[].label | String | Y | trim 후 1~200자 | 질문 제목 |
| questions[].type | String | Y | `TEXT` / `TEXTAREA` / `RADIO` / `CHECKBOX` / `SELECT` / `TIME` | `TIME` 답은 `HH:mm` |
| questions[].required | Boolean | Y | | `true` 면 해당 타입 Empty 불가 |
| questions[].options | String[] | RADIO·CHECKBOX·SELECT 이면 Y | 1개 이상. 빈 문자열 옵션 불가 | 선택지. 유효값 ENUM |
| questions[].allowOther | Boolean | N | RADIO·CHECKBOX 만. 그 외 타입에 있으면 400 | `true` 면 라벨 `기타` + 자유 입력 |
| questions[].placeholder | String | N | TEXT·TEXTAREA 만 | 안내 예시 |
| questions[].description | String | N | TEXT. 마크다운 원문. 여러 줄 허용 | 지원자에게 보일 부가 설명 |
| questions[].showInRoster | Boolean | N | 2개까지. **`TEXTAREA` 는 `true` 면 400** — 긴 글은 출석부 열에 담지 않는다 | 클럽 출석부에 답 표시 ([club-cohort](../club-cohort/spec.md)) |
| askAvailableDays | Boolean | N | 없으면 `true` | `false` 면 `참여 가능한 요일` 문항을 묻지 않는다. 저장 요청에서 생략·null 이면 저장돼 있던 값을 그대로 둔다 |

`questions[]` 에 `min` / `max` 필드를 두지 않는다. 길이·개수 상한은 아래 유효값 표.

마크다운 범위(설문 설명·질문 설명 동일): `#`~`######` 제목, `**굵게**`, `*기울임*`, `~~취소선~~`, `` `코드` ``, `[링크](url)`, 순서/비순서 목록, 펜스 코드 블록. 렌더는 클라이언트. XSS 방지는 클라이언트 렌더러 책임.

### FORM_ANSWER (STUDY_APPLICATION.FORM_ANSWER)

```json
{
  "discordNickname": "홍길동/SWE/산호세/시스템디자인",
  "availableDays": ["mon", "wed"],
  "scheduleAgreed": true,
  "answers": {
    "reason": "논문을 같이 읽고 싶습니다."
  }
}
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| discordNickname | String | Y | 제출 시점 서버 별명. 지원자가 고칠 수 있고, 서버는 요청 값을 `FORM_ANSWER` 에 저장한다(2026-12-23). 계정 `DISCORD_NICKNAME` 이 없으면(NULL·빈 값) 계정에도 저장하고, 이미 있으면 덮어쓰지 않는다(2026-12-24) ([profile-fields](../profile-fields/spec.md)) |
| availableDays | String[] | N | `mon` `tue` `wed` `thu` `fri` `sat` `sun`. 화면 라벨이 아니라 이 키. **클럽 기수(`STUDY_KIND = CLUB`)는 받지 않는다** — 보내도 무시하고 저장하지 않는다 |
| scheduleAgreed | Boolean | 스터디 기수에 `STUDY.SCHEDULE` 이 있을 때만 Y (클럽 기수는 받지 않는다) | 일정이 있으면 `true`만 허용. 일정이 없으면 생략·null·false는 무시하고 저장하지 않으며 true는 거절 |
| answers | Object | Y | `questions[].id` → 문자열 또는 문자열 배열. 추가 질문이 없으면 `{}` |

행이 있으면 제출 완료다. 대기·취소·검토 상태값을 두지 않는다. 이미 낸 신청은 덮어쓰지 않는다.

### QUESTIONS_SNAPSHOT (STUDY_APPLICATION.QUESTIONS_SNAPSHOT)

신청할 때 답을 검사한 그 질문의 사본. `APPLICATION_FORM.questions` 순서 그대로다.

```json
[
  { "id": "reason", "label": "지원 사유", "type": "TEXT", "required": true, "options": [], "allowOther": false },
  { "id": "level", "label": "경험 수준", "type": "RADIO", "required": true, "options": ["처음", "1년 미만", "1년 이상"], "allowOther": true }
]
```

| 필드 | 타입 | 설명 |
|------|------|------|
| id | String | `APPLICATION_FORM.questions[].id`. `FORM_ANSWER.answers` 의 키와 같다 |
| label | String | 신청 당시 질문 제목 |
| type | String | `TEXT` / `TEXTAREA` / `RADIO` / `CHECKBOX` / `SELECT` / `TIME` |
| required | Boolean | 신청 당시 필수 여부 |
| options | String[] | 신청 당시 선택지. TEXT·TEXTAREA·TIME 은 `[]` |
| allowOther | Boolean | 신청 당시 기타 허용. 폼에 없으면 `false` |

`placeholder` · `description` 은 담지 않는다. 결과 화면이 쓰지 않는다. 컬럼은 NULL 을 허용한다. NULL 인 행은 아래 「사본이 없는 신청」이다.

### 신청 질문의 보존

행사 신청 질문과 같은 규칙이다 ([event 「신청 질문의 보존」](../event/spec.md#신청-질문의-보존), 2026-12-01 결정).

- 신청 폼 저장은 질문 목록 전체를 교체한다. 기존 신청은 **신청 당시 질문 사본**(`QUESTIONS_SNAPSHOT`)과 그때 낸 답(`FORM_ANSWER.answers`)으로 읽는다. 질문을 고치거나 지워도 기존 신청은 바뀌지 않는다
- 지금 폼 질문을 붙여 기존 답을 다시 그리지 않는다. 그래서 바꾼 질문은 이후 신청부터 적용된다. 새로 넣은 필수 질문도 기존 신청에는 없다. 기존 신청자에게 다시 받지 않는다(덮어쓰기 없음)
- 질문 `id` 는 폼 안에서 유지되는 안정 키다. 화면은 기존 질문의 `id` 를 그대로 보내고 새 질문에만 새 `id` 를 붙인다. 서버는 저장 전 폼과 비교하지 않는다
  - 단답·장문과 선택형(객관식·체크박스·드롭다운) 사이로 유형을 바꾸면 화면이 **새 `id`** 를 붙인다. 옛 답은 결과 화면에서 삭제된 질문으로 남고 새 유형의 집계와 섞이지 않는다. 선택형끼리 바꾸면 `id` 를 유지한다. 결과 집계가 문자열 답과 배열 답을 같이 센다 (2026-12-01 결정)
- **사본이 없는 신청** (이 변경 전에 낸 신청, `QUESTIONS_SNAPSHOT` NULL): 그때까지 폼은 신청이 한 건이라도 들어오면 잠겼으므로 이 신청은 모두 지금 폼으로 답했다. 신청 폼 저장은 질문을 바꾸기 **전에** 같은 트랜잭션에서, 사본이 없는 이 기수 신청에 **저장 전 폼의 질문**을 사본으로 채운다. 그래서 사본이 NULL 인 신청이 남아 있는 기수는 그 뒤로 폼이 저장된 적이 없다. 읽을 때는 지금 폼 질문을 그 신청의 사본으로 쓴다
  - 마이그레이션은 컬럼만 더하고 기존 행을 채우지 않는다. stage(Flyway off · Hibernate `update`)도 손으로 돌릴 SQL 이 없다
- **질문 버전 `questionVersion`**: 지금 폼 질문의 지문. 질문을 화면 순서로 `[id, label, type, required, options, allowOther]` 배열로 만든 정규 JSON 의 SHA-256 16진수다. 행사 [event-registration 「신청 질문과 질문 버전」](../event-registration/spec.md#신청-질문과-질문-버전) 과 같은 방법이고 재료에 `allowOther` 를 더한다. 질문이 없으면 `[]` 의 지문. 저장하지 않고 요청마다 계산한다. 설문 제목·설명·질문 설명·자리 표시를 고쳐도 바뀌지 않는다
  - 신청 폼 조회가 주고, 신청 제출이 그대로 돌려보낸다. 잠금 뒤 다시 계산한 값과 다르면 `409 APPLICATION_FORM_CHANGED`
  - 화면은 409 를 받으면 폼을 다시 읽어 **최신 질문**을 보여 주고, **바뀌지 않은 질문의 답만** 남긴다. 질문 하나하나를 `[id, label, type, required, options, allowOther]` 로 비교한다. 이 비교는 화면의 일이고 서버는 이전 질문을 기억하지 않는다

### 유효값 표

trim 후 판정. 화면과 서버가 같은 표. 실패 카피는 화면용. API `errorMessage`에는 필드명과 사유 코드를 담는다.
클라이언트 검증은 `frontend/apps/core-front/src/features/applications/schema.ts`의 Zod 스키마 팩토리(`makeApplySchema` + `.superRefine()`)로 구현하여 일원화한다.

신청 제출 Request에는 Bean Validation을 적용하지 않는다. 필수값 누락·요일 개수 초과·null 요일 항목은 도메인에서 검사해 각각 `필드명: empty`·`availableDays: max`·`availableDays: enum`으로 응답한다.

| 필드 | Empty | MIN | MAX | ENUM | 기본값 | 사유 코드 | 실패 카피 |
|------|-------|-----|-----|------|--------|-----------|-----------|
| discordNickname | 불가 | 1자 | 100자 | — | 계정 `DISCORD_NICKNAME`. 없으면 빈 칸. 지원자가 고칠 수 있다 | `empty` / `max` | `디스코드 서버 별명을 입력해 주세요.` / `100자 이내로 입력해 주세요.` |
| availableDays | 가능 (선택) | 0개 | 7개 | 요일 키 7종 | 없음 | `max` / `enum` | `참여 가능한 요일을 다시 선택해 주세요.` |
| scheduleAgreed | 일정 있으면 불가 | — | — | `true` | `false` | `empty` / `unexpected` | `일정 참여 가능 여부를 확인해 주세요.` |
| 추가 질문 TEXT | 필수면 불가 | 1자 | 200자 | — | 빈 칸 | `empty` / `max` | `필수 질문에 답해 주세요.` / `{N}자 이내로 입력해 주세요.` |
| 추가 질문 TEXTAREA | 필수면 불가 | 1자 | 2000자 | — | 빈 칸 | `empty` / `max` | 동일 |
| 추가 질문 TIME | 필수면 불가 | — | — | `00:00`~`23:59` (24시간 `HH:mm`) | 빈 칸 | `empty` / `format` | `필수 질문에 답해 주세요.` / `시각을 HH:mm 으로 입력해 주세요.` |
| 추가 질문 RADIO·SELECT | 필수면 불가 | 1개 | 1개 | 그 질문 `options`. 기타면 자유 입력 | 미선택 | `empty` / `enum` / `other-empty` / `other-max` | `필수 질문에 답해 주세요.` / `선택지를 다시 골라 주세요.` / `기타 내용을 입력해 주세요.` / `100자 이내로 입력해 주세요.` |
| 추가 질문 CHECKBOX | 필수면 불가 | 1개 | 옵션 수(+기타 1) | `options` + (기타 시) 자유 입력 | 없음 | 동일 | 동일 |
| 기타 자유 입력 | 기타를 고르면 불가 | 1자 | 100자 | — | 빈 칸 | `other-empty` / `other-max` | `기타 내용을 입력해 주세요.` / `100자 이내로 입력해 주세요.` |

신청 폼을 저장한 적 없는 스터디(`STUDY.APPLICATION_FORM` 이 NULL · 빈 값)는 추가 질문이 없는 것으로 보고 신청을 받는다 — 신청 폼 조회와 같은 판정 (2026-11-25, ZAPP 스터디클럽 #113). 공백만이면 빈 값이다. 오류 필드명은 `discordNickname` · `availableDays` · `scheduleAgreed` · `answers.{questionId}`.

CHECKBOX의 미선택은 키 생략 또는 빈 배열로 표현한다. 배열 안의 빈 문자열·공백 항목은 제거하지 않고 거절한다. 기타 허용 질문은 `other-empty`, 그 밖에는 `enum` 사유를 사용한다. 정상 선택지와 빈 기타를 함께 보내도 제출할 수 없다.

### 플랫폼 기본 문항 (캡틴이 빼지 못함)

| 문항 | 저장 위치 | 화면 |
|------|-----------|------|
| 디스코드 서버 별명 | `FORM_ANSWER.discordNickname` | 모든 신청 폼. 계정 값으로 미리 채우고 지원자가 고칠 수 있다. 계정 별명이 없을 때만 낸 값을 계정에도 저장하고, 있으면 덮어쓰지 않는다 (2026-12-24) |
| 참여 가능한 요일 | `FORM_ANSWER.availableDays` | 스터디 신청 폼. 진행 일정 유무와 무관. **클럽(`StudyKind.CLUB`)은 받지 않는다**(조회는 `askAvailableDays=false`) — 모임 시각이 없다 ([POL-0012](../../01-planning/_registry/policies/POL-0012-club-cohort.md), 2026-11-25 확정). 캡틴이 폼에서 끌 수 있다(`askAvailableDays`, 지우는 것이 아니다). 껐으면 화면에 없고, 제출에 실려 온 값은 검사 없이 버려 `[]` 로 저장한다 |
| 일정 참여 확인 | `FORM_ANSWER.scheduleAgreed` | 스터디에 `STUDY.SCHEDULE` 이 있을 때만. 없으면 화면에 `일정 미정`이고 이 문항은 없음. 클럽은 진행 방식 글이 있어도 묻지 않는다 |

이름·이메일은 신청 폼에 두지 않는다. 계정에서 읽기만 한다.

**요일을 껐을 때의 반 편성**: 반 편성안은 `availableDays` 로 반을 고른다. 끈 뒤에 신청한 크루는 요일이 없어 편성안에 배정되지 않고 「참여 가능 요일 없음」으로 남는다. 요일이 있는 크루가 한 명도 없고 후보 반도 없으면 편성안을 만들지 않는다. 끄기 전에 낸 신청의 답은 그대로 쓴다.

별명 기본값은 로그인 본인의 `GET /api/me` 응답에 있는 `discordNickname`에서 읽는다(폼을 열 때마다 다시 읽는다). null이면 빈 칸이고 지원자가 직접 입력한다. 지원자가 이미 고쳤으면 다시 읽은 값으로 덮어쓰지 않는다. 공개 신청 폼 조회 응답에 계정별 별명을 포함하지 않는다.

---

## 신청 폼 조회

> 스토리: 캡틴 설계 화면 로드 · 크루 신청 폼 렌더

### 기본 정보

- **Method**: GET
- **Path**: `/api/studies/{studyId}/application-form`
- **인증**: 불필요 — `STUDY.STATUS=OPEN` 일 때. DRAFT 기수를 보려면 로그인 + 캡틴 (담당이 아니어도 된다)
- **설명**: 설문 제목·설명·추가 질문과, 신청 화면에 필요한 기수 안내(일정·모집 기한·주제)를 반환한다. 플랫폼 기본 문항 정의는 응답에 넣지 않는다 — 클라이언트·서버가 이 스펙 표로 안다.

### Path Parameters

| 이름 | 타입 | 설명 |
|------|------|------|
| studyId | Long | 기수 ID (`STUDY.ID`) |

### Response — 200

```json
{
  "studyId": 1,
  "title": "AI 논문 스터디 신청",
  "description": "매주 목요일 논문을 읽습니다.",
  "schedule": "매주 목 20:00 · 8주 과정",
  "recruitDeadline": "2026-11-01T00:00:00Z",
  "category": "AI_ML",
  "summary": "AI 논문을 함께 읽고 토론합니다.",
  "detail": "매주 논문 하나씩 읽고 토론합니다.",
  "questions": [
    {
      "id": "reason",
      "label": "지원 사유",
      "type": "TEXT",
      "required": true,
      "placeholder": "내 답변",
      "description": null
    }
  ],
  "questionVersion": "9f2c…(64자)",
  "askAvailableDays": true
}
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| studyId | Long | N | | STUDY.ID |
| title | String | N | 설문 제목. 폼 title 없으면 기수 제목 | APPLICATION_FORM.title ?? STUDY.TITLE |
| description | String | Y | 설문 설명 마크다운. 폼 description 없으면 한 줄 소개 | APPLICATION_FORM.description ?? STUDY.ONE_LINE_SUMMARY |
| schedule | String | Y | 진행 일정. null 이면 신청 화면은 `일정 미정` 이고 참여 확인을 받지 않는다 | STUDY.SCHEDULE |
| scheduleConfirmRequired | Boolean | N | 일정 참여 확인을 받는가. 클럽은 진행 일정이 있어도 false (POL-0012) | 계산: `Study.requiresScheduleAgreement` |
| recruitDeadline | String | Y | 열려 있는 모집 회차 마감. 열려 있는 회차가 없으면 null | STUDY_RECRUITMENT.RECRUIT_DEADLINE_AT |
| category | String | N | 주제 | STUDY.CATEGORY |
| summary | String | N | 한 줄 소개 (등록 폼 항목 표시용) | STUDY.ONE_LINE_SUMMARY |
| detail | String | Y | 상세 소개 | STUDY.DESCRIPTION |
| questions | Array | N | 캡틴 추가 질문. 없으면 `[]` | APPLICATION_FORM.questions |
| questionVersion | String | N | 지금 질문의 지문. 신청 제출에 그대로 보낸다 | 계산: [신청 질문의 보존](#신청-질문의-보존) 「질문 버전」 |
| askAvailableDays | Boolean | N | `참여 가능한 요일` 문항을 묻는가. 질문 지문에는 들어가지 않는다 | 클럽이면 false, 아니면 APPLICATION_FORM.askAvailableDays ?? true |

`TIME` 답은 고른 사람이 적은 시각 그대로 저장하고 보여 준다. 시간대를 옮기지 않는다.

`APPLICATION_FORM` 이 null 이면 `title`/`description` 은 기수 제목·한 줄 소개, `questions` 는 `[]`.

백오피스 조회(`GET /api/admin/studies/{studyId}/application-form`)와 저장 응답도 같은 shape 이다. 예전 응답(사용자 사이트 · 백오피스 공통)에 있던 `locked` · `lockReason` 은 뺐다 (2026-12-01, 잠금 폐지).

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 401 | UNAUTHORIZED | DRAFT 기수인데 미로그인 |
| 403 | FORBIDDEN | DRAFT 기수인데 캡틴이 아님 |
| 404 | NOT_FOUND | studyId 없음, 또는 OPEN 이 아닌데 캡틴도 아님 |

### 프론트엔드 사용처

- `frontend/apps/core-front/src/features/applications/queries.ts` (`useStudyApplicationForm`)
- `frontend/apps/core-front/src/features/applications/ApplyDialog.tsx`
- `frontend/apps/core-front/src/features/applications/ApplicationFormUi.tsx`
- `frontend/apps/playground/src/proto/console/components/ApplicationFormTab.tsx`
- `frontend/apps/playground/src/proto/core/components/ApplyDialog.tsx`

---

## 신청 폼 저장

> 스토리: 캡틴은 스터디 신청용 폼을 작성할 수 있다

### 기본 정보

**폼 수정은 담당 캡틴만, 조회는 캡틴 누구나 한다.** 둘 다 백오피스 경로를 쓴다.

| Method | Path | 누가 | 판정 |
|---|---|---|---|
| PUT | `/api/admin/studies/{studyId}/application-form` | **담당 캡틴만** (백오피스) | `@RequireAdmin` + 서비스에서 `STUDY.OWNER_CAPTAIN_ID = accountId` (NULL 이면 통과) |
| GET | `/api/admin/studies/{studyId}/application-form` | **캡틴 누구나** (백오피스 편집 화면 · 담당이 아니면 읽기 전용) | `@RequireAdmin` |
| PUT | `/api/studies/{studyId}/application-form` | **폐기** — 컨트롤러 메서드를 지운다 | — |

- **설명**: 기수 신청 폼을 통째로 교체한다. 질문 설명은 여러 줄·마크다운 원문을 그대로 저장한다.
- 백오피스는 캡틴만 들어간다(POL-0001). **네비게이터는 신청 폼을 고치지 않는다** (2026-10-04 확정). 그래서 네비게이터용으로 열었던 사용자 사이트 경로 `PUT /api/studies/{studyId}/application-form` 은 **지운다** — `StudyApplicationFormController.replaceForm`·`StudyApplicationFormService.replaceFormFromSite` 와 그 테스트. 부르는 화면은 없다(core-front·back-office-front 호출 0건). 남겨 두면 네비게이터가 이 경로로 폼을 고칠 수 있다. 같은 경로의 `GET`(공개 조회)은 남긴다.
- 담당 캡틴 판정: `@RequireAdmin` 을 통과한 뒤, 서비스가 `STUDY.OWNER_CAPTAIN_ID` 를 요청 계정과 비교한다. 다르면 `403`. `OWNER_CAPTAIN_ID` 가 NULL 이면 통과한다.
  이전 결정 기록: [`docs/share/2026-09-24-admin-api-path.md`](../../docs/share/2026-09-24-admin-api-path.md)

### 정책

- **모집이 시작됐거나 신청이 들어온 뒤에도 고친다** (2026-12-01, ZAPP #165). 예전에는 신청이 1건 이상이거나 모집이 시작되면 `409 CONFLICT` 로 잠갔다. 이제 잠그지 않는다
- 행사 신청 질문과 같이 질문 추가·삭제·순서 변경, 제목·설명·선택지·필수 여부·유형 변경을 모두 받는다. 바꾼 질문은 이후 신청부터 적용되고, 기존 신청은 신청 당시 사본으로 읽는다 ([신청 질문의 보존](#신청-질문의-보존))
- 화면은 질문 영역에 보조 문구 `변경한 질문은 이후 신청부터 적용됩니다.` 를 둔다 (행사와 같은 문구). 저장 전 확인 창은 띄우지 않는다
- 디스코드 별명 문항은 이 API 로 지우거나 타입을 바꿀 수 없다 — `questions` 에 `id=discord` 를 넣으면 `400 INVALID_INPUT`.
- 미리보기 전용 엔드포인트는 없다. 저장한 JSON 이 곧 지원자 화면이다.

### 처리

한 트랜잭션에서 아래 순서로 처리한다. 먼저 걸리는 것 하나만 응답한다.

| # | 단계 | 실패 |
|---|---|---|
| 1 | `STUDY` 행을 쓰기 잠금으로 읽는다. 신청 제출이 같은 행을 잠그므로 저장과 신청이 한 줄로 선다 | 404 `NOT_FOUND` |
| 2 | 담당 캡틴 판정 | 403 `FORBIDDEN` |
| 3 | 요청 규칙 검사 (공백 정리, 플랫폼 문항 id, id 중복, 타입별 조합) | 400 `INVALID_INPUT` |
| 4 | 사본이 없는 이 기수 신청(`QUESTIONS_SNAPSHOT` NULL)에 **저장 전 폼의 질문**을 사본으로 채운다 ([신청 질문의 보존](#신청-질문의-보존) 「사본이 없는 신청」) | — |
| 5 | `STUDY.APPLICATION_FORM` 을 통째로 교체한다 | — |

- 1 의 잠금 덕분에, 신청 제출이 잠금을 얻은 뒤 읽은 폼·질문 버전은 그 신청이 커밋될 때까지 바뀌지 않는다
- 4 는 저장할 때마다 하지만 채울 행이 없으면 아무것도 바꾸지 않는다

### Request Body

공통 스키마 `APPLICATION_FORM` 과 동일. `questions` 는 반드시 보낸다 (빈 배열 가능).

### Response — 200

GET 신청 폼 조회와 같은 shape (저장 뒤 값과 새 `questionVersion`).

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 400 | INVALID_INPUT | 스키마 위반 (타입, 옵션 누락, 허용되지 않은 `allowOther`, 중복 id, 플랫폼 기본 문항 id 혼입, 장문형의 `showInRoster=true`). `errorMessage`에 위치와 사유 |
| 401 | UNAUTHORIZED | 로그인 필요 |
| 403 | FORBIDDEN | 이 기수 담당 캡틴이 아님 |
| 404 | NOT_FOUND | studyId 없음 |

### 퍼널·계측

해당 없음. 퍼널 단계와 이벤트를 바꾸지 않는다.

### 프론트엔드 사용처

- `frontend/apps/back-office-front/src/features/application-form/ApplicationFormTab.tsx` · `ApplicationFormEditor.tsx` — 보조 문구, 답 모양이 바뀐 질문의 새 id (`question.ts` `reassignIdsOnAnswerShapeChange`)
- `frontend/apps/playground/src/proto/console/components/ApplicationFormTab.tsx`

---

## 신청 제출

> 스토리: 크루는 스터디 신청 폼을 제출할 수 있다

### 기본 정보

- **Method**: POST
- **Path**: `/api/studies/{studyId}/applications`
- **인증**: 필요 — 로그인 회원. `ACCOUNT.DISCORD_ID` 가 있어야 한다 (화면 게이트만으로 끝내지 않는다)
- **설명**: 열려 있는 모집 회차에 신청 1건을 만들고, **같은 트랜잭션에서 명부의 기본 반에 넣는다**. 반을 나누면 캡틴이 옮긴다 (→ [share 10-18](../../docs/share/2026-10-18-roster-on-apply.md)).

### Request Body

```json
{
  "discordNickname": "홍길동/SWE/산호세/시스템디자인",
  "availableDays": ["mon", "wed", "sun"],
  "scheduleAgreed": true,
  "answers": {
    "reason": "논문을 같이 읽고 싶습니다."
  },
  "questionVersion": "9f2c…(64자)"
}
```

`FORM_ANSWER` 스키마에 `questionVersion` 하나를 더한다. `recruitmentId` 는 클라이언트가 보내지 않는다 — 서버가 열려 있는 회차를 고른다.

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| questionVersion | String | N | 신청 폼 조회에서 받은 값. 잠금 뒤 다시 계산한 값과 다르면 `409 APPLICATION_FORM_CHANGED`. 보내지 않으면 검사하지 않는다. 화면과 서버가 따로 배포되므로, 이 필드를 모르는 옛 화면의 신청을 배포 사이에 막지 않으려는 것이다. 새 화면은 언제나 보낸다 |

### 처리

1. 로그인 · `DISCORD_ID` 존재 · 이 기수 명부에서 참여 중단(`WITHDRAWN`)되지 않았는지 · 같은 기수(모든 모집 회차)에 기존 신청이 없는지 · 기존 명부 · 열려 있는 모집 회차 · 정원 검사

   **참여 중단된 사람은 같은 기수에 다시 신청할 수 없다** (2026-11-18). 명부 행이 `WITHDRAWN` 이면 신청서가 남아 있든 지워졌든 `409 STUDY_WITHDRAWN` 이다. 기존 신청 확인보다 먼저 본다. 다시 들이는 길은 [study-participant 미확정](../study-participant/spec.md#미확정)의 백오피스 복구다.
   기존 기수 신청 여부는 모집 기간과 답변 검사보다 먼저 확인한다. 저장 후 마감된 요청의 재시도도 `409` 이미 신청으로 응답하며 새 행을 만들지 않는다.
   이 기수 명부에 `ACTIVE`로 있으면 신청할 수 없다. 기존 신청 확인 다음, 모집 기간 검사 전에 확인한다.
   **끝난 스터디(`Study.isEnded` — `END_AT` 경과)는 받지 않는다** (2026-12-05). 종료일이 지나면 스케줄러가 1분 안에 `STATUS` 를 `ENDED` 로 저장하고, 그 뒤에는 위 `STATUS = OPEN` 검사가 `404` 로 막는다. 저장되기 전의 `OPEN` 스터디(종료일이 지난 뒤 1분 · 배포 직후 `V75` 가 명부만 바꾼 스터디)는 `STATUS = OPEN` 검사 다음, 열린 모집 회차 검사 전에 `409 CONFLICT` `모집이 마감되었습니다.` 완료 전환으로 `ACTIVE` 가 `COMPLETED` 로 바뀌면 정원이 다시 비고, 신청서 없는 완료 행이 5단계에서 되살아나기 때문이다 ([study-participant 「완료」](../study-participant/spec.md#완료-completed)).
   DB의 `UNIQUE(RECRUITMENT_ID, ACCOUNT_ID)`는 회차 안의 중복만 막는다. 기수 전체 중복을 막기 위해 계정 행을 잠근 상태에서 기존 신청 확인과 저장을 같은 트랜잭션으로 처리한다. **신청이 명부를 늘리므로** 정원 검사와 명부 insert 사이에 다른 신청이 끼지 않게 모집 회차 행도 잠근다 (마지막 한 자리에 두 명이 동시에 들어오지 않게). 이 트랜잭션은 `READ COMMITTED` 로 연다 — MySQL 기본(`REPEATABLE READ`)이면 회차 잠금 전 첫 일반 조회에서 스냅샷이 고정돼, 잠금을 얻은 뒤의 정원 COUNT 가 먼저 커밋된 신청을 못 본다 (2026-11-18, bug-49).
2. `questionVersion` 을 보냈고 지금 폼으로 다시 계산한 값과 다르면 `409 APPLICATION_FORM_CHANGED` (2026-12-01). 1의 상태 검사를 모두 지난 뒤에 본다. 그래서 이미 신청한 사람의 재시도는 폼이 바뀌었어도 `409` 이미 신청을 받는다
3. 유효값 표 검사. 한 필드라도 실패하면 저장하지 않는다. 공통 오류 응답의 `errorMessage`로 사유를 전달한다.
4. `STUDY_APPLICATION` insert. `FORM_ANSWER` 와, 3에서 답을 검사한 그 질문의 사본 `QUESTIONS_SNAPSHOT` 을 함께 저장한다 ([신청 질문의 보존](#신청-질문의-보존))

   `questions`가 배열이 아니거나 질문의 `id`·`type`·`required` 가 빠진 손상된 폼은 서버 오류로 차단한다. 폼을 저장한 적 없는 스터디(`APPLICATION_FORM` NULL · 빈 값, 위 유효값 표 아래 문단)와 정상적인 `questions: []`는 기본 문항만 제출할 수 있다.
5. `STUDY_PARTICIPANT` insert — `STATUS = ACTIVE` · `PARTICIPANT_ROLE = MEMBER` · `STUDY_GROUP_ID = 기본 반`(그 스터디의 일반 반(`GROUP_TYPE = REGULAR`) 중 id 가 가장 작은 반 — 킥오프 반에는 넣지 않는다, 2026-12-11) · `JOINED_AT = 지금`

   기본 반(일반 반)이 없는 스터디는 이때 「기본반」을 만든다 — 킥오프 반만 있어도 만든다 (모집 회차 행을 잠근 뒤라 둘이 생기지 않는다). 이 스터디 명부에 `COMPLETED`·`DELETED` 로 남은 행이 있으면(1단계를 지났으니 이 기수 신청서는 없다. 모집 회차를 지우면 신청서도 같이 지워진다) 새 행 대신 그 행을 되살린다 — `ACTIVE`·`MEMBER`, 반은 그대로, `JOINED_AT = 지금`, `LEFT_AT = NULL` (같은 반에 새 행을 만들면 `UNIQUE(ACCOUNT_ID, STUDY_GROUP_ID)` 에 걸린다)
6. `ACCOUNT.DISCORD_NICKNAME` 이 없으면(NULL·빈 값) 제출 별명을 저장한다. 이미 있으면 바꾸지 않는다
7. 도메인 이벤트 `study_application.submitted` 와 `study_participant.joined` 를 발행한다 — 5단계에서 들어온 명부 행(새 행·되살린 행 모두)으로 낸다. 신청 메일 예약 구독자는 커밋 전에 받고, 외부 알림 구독자는 커밋 뒤에 받는다 ([domain-events](../domain-events/spec.md)). 디스코드 스터디 role 부여(DSC-07)가 `joined` 를 듣는다
8. 커밋. 이후 같은 기수 POST 는 `409`

덮어쓰기 없음. 승인·거절 상태값 없음. 신청자는 분반을 선택하지 않는다. **신청 제출 = 기본 반 명부 편입**이다. 캡틴이 신청 결과를 보고 반을 더 나누면 참가자를 새 반으로 옮긴다.

### Response — 201 Created (본문 없음)

```
Location: /api/studies/{studyId}/applications/{applicationId}
```

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 400 | INVALID_INPUT | 유효값 표 위반. `errorMessage`에 필드명과 사유 코드. 답 원문 없음 |
| 401 | UNAUTHORIZED | 미로그인 · 로그인 만료. 저장하지 않는다. 화면은 아래 「제출 중 세션 끊김 후 신청 복귀」 |
| 403 | FORBIDDEN | `DISCORD_ID` 없음. 화면은 연동 팝업을 연다 |
| 404 | NOT_FOUND | studyId 없음 또는 공개 상태가 아님(`STATUS != OPEN` 또는 숨김) |
| 409 | STUDY_WITHDRAWN | 이 기수 명부에서 참여 중단됨. 화면은 버튼을 `참여 중단됨` 으로 바꾼다 |
| 409 | APPLICATION_FORM_CHANGED | 보낸 `questionVersion` 이 지금 폼과 다름. 화면은 폼을 다시 읽어 최신 질문을 보여 주고 바뀌지 않은 질문의 답만 남긴다. 문구 `신청 폼이 변경되었어요. 바뀐 질문을 확인한 뒤 다시 신청해 주세요.` |
| 409 | CONFLICT | 이미 이 기수에 신청함 · 이미 참여 중 · 모집 마감(끝난 스터디 포함) · 정원 초과. `errorMessage` 로 구분 |

`errorMessage` (409):

| 조건 | errorMessage |
|------|----------------|
| 참여 중단 (`STUDY_WITHDRAWN`) | `참여 중단된 스터디는 다시 신청할 수 없어요.` |
| 신청 폼 변경 (`APPLICATION_FORM_CHANGED`) | `신청 폼이 변경되었습니다. 변경된 질문을 확인해 주세요.` (화면은 이 값 대신 위 문구를 띄운다) |
| 이미 신청 | `이미 신청한 스터디입니다.` |
| 이미 참여 중 | `이미 참여 중인 스터디입니다.` |
| 클럽 이어서 참여 예정 | `다음 기수로 이어서 참여합니다. 따로 신청하지 않아도 돼요.` |
| 모집 마감 | `모집이 마감되었습니다.` |
| 정원 초과 | `정원이 가득 찼습니다.` |

### 프론트엔드 사용처

- `frontend/apps/core-front/src/features/applications/queries.ts` (`useSubmitApplication`)
- `frontend/apps/core-front/src/features/applications/ApplyDialog.tsx` — `questionVersion` 을 보내고, `409 APPLICATION_FORM_CHANGED` 면 폼을 다시 읽어 바뀌지 않은 질문의 답만 남긴다 (`form-changes.ts`)
- `frontend/apps/core-front/src/features/applications/schema.ts` (`makeApplySchema` Zod 팩토리)
- `frontend/apps/core-front/e2e/specs/study-apply.spec.ts`
- `frontend/apps/playground/src/proto/core/components/ApplyButton.tsx`
- `frontend/apps/playground/src/proto/core/components/ApplyDialog.tsx`
- `frontend/apps/playground/src/proto/core/components/ApplyDiscordGate.tsx`
- `frontend/apps/playground/src/proto/core/components/ApplyCompleteDialog.tsx`
- `frontend/apps/playground/src/proto/core/lib/apply-validation.ts`

신청하기는 상세에서만 연다(2026-09-22 변경 — 목록은 둘러보기 전용으로 신청하기·찜을 빼고, 이 API 는 상세의 신청하기 하나만 쓴다). `ApplyButton` 은 클릭 시 로그인 → 디스코드 연동 순으로 확인한 뒤 이 API 로 제출한다.

---

## 내 신청 여부

> 스토리: 크루는 스터디 신청 폼을 제출할 수 있다 — CTA `신청 완료`

### 기본 정보

- **Method**: GET
- **Path**: `/api/studies/{studyId}/applications/me`
- **인증**: 필요
- **설명**: 이 기수(모든 모집 회차)에 내 신청 행이 있는지와 명부에서 참여 중단됐는지를 반환한다. 신청 제출의 중복 판정과 같은 범위다. 신청 행은 **열려 있는 모집 회차**(없으면 가장 최근 회차) 것을 먼저 보고, 없으면 다른 회차 중 가장 최근 행을 준다.

화면: `withdrawn=true` 면 `참여 중단됨`(비활성), 아니고 `applied=true` 면 `신청 완료`(비활성). 둘 다 폼을 다시 열지 않는다.

### Response — 200

```json
{
  "applied": true,
  "applicationId": 42,
  "submittedAt": "2026-09-19T12:00:00Z",
  "withdrawn": false
}
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| applied | Boolean | N | | 계산: 이 기수 모집 회차 어디든 내 `STUDY_APPLICATION` 존재 |
| applicationId | Long | Y | `applied=false` 이면 null | STUDY_APPLICATION.ID |
| submittedAt | String | Y | 행 생성 시각. `applied=false` 이면 null | STUDY_APPLICATION.CREATED_AT (`BaseEntity`) |
| withdrawn | Boolean | N | 참이면 다시 신청할 수 없다 (신청 제출 `409 STUDY_WITHDRAWN`) | 계산: 이 기수 내 `STUDY_PARTICIPANT.STATUS = WITHDRAWN` |

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 401 | UNAUTHORIZED | 미로그인 · 탈퇴로 계정이 지워진 토큰 (신청서는 남으므로 막는다) |
| 404 | NOT_FOUND | studyId 없음 |

### 프론트엔드 사용처

- `frontend/apps/core-front/src/features/applications/queries.ts` (`useMyApplication`)
- `frontend/apps/core-front/src/features/applications/ApplyButton.tsx`
- `frontend/apps/playground/src/proto/core/components/ApplyButton.tsx`

---

## 신청 결과 목록

> 스토리: 캡틴은 스터디 신청서 결과를 모아볼 수 있다

### 기본 정보

- **Method**: GET
- **Path**: `/api/admin/studies/{studyId}/applications`
- **인증**: 필요 — 캡틴 (담당이 아니어도 된다). 네비게이터는 볼 수 없다
- **설명**: 이 기수 모집 회차의 신청 행을 반환한다. **집계 API 는 없다.** 질문별 막대·응답자별 표는 클라이언트가 이 목록으로 계산한다.

### Query Parameters

| 이름 | 타입 | 필수 | 설명 |
|------|------|------|------|
| recruitmentId | Long | N | 특정 모집 회차만. 이 기수 소속이 아니면 422 |

### 화면 규칙 (서버가 미리 집계하지 않음)

클라이언트가 이 응답으로 그린다.

- 헤더 카피: `응답자 {n}명` — `n = applications.length`
- 보기 전환 라벨: `질문별` / `응답자별`. 기본은 `질문별`
- **질문별**: 질문마다 응답 수. 선택지는 옵션별 인원만. 단답·장문은 답 텍스트만. **누가 답했는지는 붙이지 않는다**
- **응답자별**: 행 = 신청 1건. 열 = 디스코드 별명 · 이메일 · 시간대 · 참여 가능한 요일(클럽 기수 제외) · 추가 질문. 체크박스 답은 쉼표로 나열
- 플랫폼 기본 문항(별명·요일·일정 확인)은 질문별 카드에 넣지 않는다. 별명은 응답자별 표의 식별 컬럼으로만 쓴다
- 지금 폼 질문도 신청 사본의 질문도 없으면(`questions` 와 모든 `applications[].questions` 가 `[]`) 탭은 두고 안내: `이 스터디는 신청 폼에 추가 질문이 없습니다.` 지금 폼 질문이 `[]` 여도 사본에 질문이 있으면 아래 「삭제된 질문」으로 그린다

#### 폼을 고치기 전·후의 신청 (2026-12-01)

신청마다 `applications[].questions` 가 그 신청이 받은 질문이다 ([신청 질문의 보존](#신청-질문의-보존)). 화면은 지금 폼 질문(`questions`)으로 기존 답을 다시 해석하지 않는다.

- **질문별 카드 순서**: 지금 질문을 폼 순서대로, 그 아래에 신청 사본에만 있는 질문을 「삭제된 질문」 카드로 둔다. 삭제된 질문의 제목·선택지는 그 질문을 받은 가장 최근 신청(ID 가 가장 큰 신청)의 사본에서 읽는다
- **응답 수**: 그 질문을 받은 신청 중 답한 수다. 그 질문을 받지 않은 신청이 있으면 `이 질문을 받은 {N}명 중` 을 함께 보인다
- **선택지 막대**: 카드의 선택지마다, 그 선택지가 신청 당시에도 있었던 신청 중 고른 인원이다. 신청 당시 선택지였지만 카드 선택지에 없는 답은 「삭제된 선택지」 막대로 따로 센다. **그 신청 사본의 선택지에 없는** 답은 `기타 답변` 목록에 넣는다(기타를 끈 질문이면 `보기에 없는 답변`). 기타로 쓴 답이 나중에 선택지가 돼도 그 신청에서는 기타 답이다
- **응답자별 열**: 지금 질문, 그 뒤에 삭제된 질문(제목 옆 `(삭제된 질문)`). 그 질문을 받지 않은 신청의 칸은 흐린 글로 구분한다. 지금 질문이면 `질문 추가 전`, 삭제된 질문이면 그 질문을 받은 마지막 신청보다 뒤에 낸 신청은 `질문 삭제 후`, 앞에 낸 신청은 `질문 추가 전` 이다. `-` 는 질문을 받았지만 답하지 않은 칸이다

ERD 의 신청 행에는 거절 상태가 없다. 모든 행이 제출 완료다. 명부 `WITHDRAWN` 과의 관계는 [미확정](#미확정).

### Response — 200

```json
{
  "respondentCount": 16,
  "questions": [
    {
      "id": "reason",
      "label": "지원 사유",
      "type": "TEXT"
    }
  ],
  "applications": [
    {
      "id": 10,
      "recruitmentId": 3,
      "discordNickname": "홍길동/SWE/산호세/시스템디자인",
      "email": "gildong@example.com",
      "timeZone": "America/Los_Angeles",
      "availableDays": ["mon", "wed"],
      "scheduleAgreed": true,
      "answers": {
        "reason": "논문을 같이 읽고 싶습니다."
      },
      "questions": [
        { "id": "reason", "label": "지원 사유", "type": "TEXT", "required": true, "options": [], "allowOther": false }
      ]
    }
  ]
}
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| respondentCount | Integer | N | `applications.length` 와 같다 | 계산 |
| questions | Array | N | 지금 폼의 추가 질문. 질문별 카드의 순서·제목·선택지 | APPLICATION_FORM.questions (`id`/`label`/`type`/`options`/`allowOther`) |
| applications[].id | Long | N | | STUDY_APPLICATION.ID |
| applications[].recruitmentId | Long | N | | STUDY_APPLICATION.RECRUITMENT_ID |
| applications[].discordNickname | String | N | 계정 실명이 아니라 제출 별명 | FORM_ANSWER.discordNickname |
| applications[].applicantName | String | N | 신청자가 탈퇴했으면 `탈퇴한 회원` — 신청서는 탈퇴 후에도 보존된다 ([user-leave](../user-leave/spec.md)) | ACCOUNT.NICKNAME |
| applications[].email | String | Y | 신청자가 탈퇴했으면 null | ACCOUNT.EMAIL |
| applications[].timeZone | String | Y | 신청자 프로필 시간대(IANA). 응답자별 표의 시간대 열. 설정하지 않았거나 신청자가 탈퇴했으면 null | ACCOUNT.TIME_ZONE |
| applications[].submittedAt | String | N | 신청 시각 | STUDY_APPLICATION.CREATED_AT |
| applications[].previousParticipationCount | Long | N | 이 기수를 뺀 다른 기수 명부에서 `COMPLETED` · `WITHDRAWN` 으로 끝난 참여 수 | 계산: STUDY_PARTICIPANT |
| applications[].completionRate | Integer | Y | 위 참여 중 `COMPLETED` 비율(%, 반올림). 이전 참여가 없으면 null | 계산: STUDY_PARTICIPANT |
| applications[].availableDays | String[] | N | | FORM_ANSWER.availableDays |
| applications[].scheduleAgreed | Boolean | Y | 일정 없는 기수는 null | FORM_ANSWER.scheduleAgreed |
| applications[].answers | Object | N | | FORM_ANSWER.answers |
| applications[].questions | Array | N | 이 신청이 받은 질문. `QUESTIONS_SNAPSHOT` 과 같은 shape. 질문이 없던 폼이면 `[]` | STUDY_APPLICATION.QUESTIONS_SNAPSHOT. NULL 이면 지금 폼 질문 ([신청 질문의 보존](#신청-질문의-보존) 「사본이 없는 신청」) |

정렬: 신청 행 ID 오름차순 (먼저 낸 순).

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 401 | UNAUTHORIZED | 로그인 필요 |
| 403 | FORBIDDEN | 캡틴이 아님 |
| 404 | NOT_FOUND | studyId 없음 |
| 422 | INVALID_INPUT | `recruitmentId` 가 이 기수 모집 회차가 아님 |

### 프론트엔드 사용처

- `frontend/apps/playground/src/proto/console/components/ResultsTab.tsx`
- `frontend/apps/back-office-front/src/features/application-results/ApplicationResultsTab.tsx` — 신청 결과 탭. 질문별 집계·기타 답변·응답자별 표, 빈 상태·조회 실패·권한 오류를 처리한다. 보기는 URL에 저장하고 `recruitmentId`가 있으면 해당 회차를 조회한다. 폼을 고치기 전·후 구분은 `answers.ts` (`resultColumns` · `summarizeAnswers` · `notAskedLabel`)
- 모집 회차 선택 드롭다운은 회차 목록 조회 계약이 없어 미구현이다. 현재 응답은 선택된 회차의 신청만 포함하므로 여기서 전체 회차를 추론하지 않는다.

---

## 디스코드 계정 연동

> 스토리: 크루는 스터디 신청 폼을 제출할 수 있다 — 폼을 열기 전 게이트

### 기본 정보

- **Method**: POST
- **Path**: `/api/me/discord/link`
- **인증**: 필요 — 로그인 본인
- **설명**: 인가 코드를 서버가 토큰으로 바꿔 `ACCOUNT.DISCORD_ID` · `DISCORD_HANDLE` · `DISCORD_NICKNAME` 을 저장한다. 클라이언트가 보낸 식별자·핸들은 쓰지 않는다.
- **서버 별명** (2026-11-25): 길드 멤버 확인 응답의 `nick` → 없으면 `/users/@me` 의 `global_name` → 없으면 `username`. 연동할 때마다 덮어쓴다 — 신청 폼 별명 칸은 이 값으로 미리 채운다(지원자가 고칠 수 있다, 2026-12-23)

계정 도메인으로 옮길 수 있다. 신청 스토리가 이 값 없이 진행되지 않아 여기에 적는다.

### Request Body

```json
{
  "code": "oauth-authorization-code"
}
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| code | String | Y | 디스코드 OAuth 인가 코드 |

`discordId` / `handle` 을 바디에 넣으면 무시하거나 `400`.

### Response — 200 OK (2026-11-25, 전에는 204)

```json
{ "joinedGuild": true }
```

| 필드 | 타입 | 설명 |
|------|------|------|
| joinedGuild | Boolean | 이번 연동에서 서버가 스터디클럽 디스코드 서버에 새로 넣었는가. 신청 직전 연동 창이 「서버에 들어왔다 · 디스코드에서 규칙 동의를 마쳐 달라」 를 한 번 보인다 |

연결 여부는 이후 `GET /api/me`의 `discordLinked`로, 연결된 계정 이름은 `discordHandle`로 확인한다.

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 400 | INVALID_INPUT | `code` 없음 |
| 401 | UNAUTHORIZED | 미로그인 |
| 403 | DISCORD_NOT_IN_GUILD | 스터디클럽 디스코드 서버(길드) 멤버가 아니고 **봇이 넣지도 못함**(차단된 계정 · 디스코드 서버 수 한도 · 봇 권한 · 봇 없음, 사유는 봇 호출 로그 `op=add-guild-member`). 저장하지 않는다. 화면이 갈린다: 온보딩 권유 화면은 「나중에 연동하기」로 넘어가고, 신청 직전 연동 창은 서버 가입 안내(초대 링크는 프론트 상수 `site.discord_invite`)를 띄운다 |
| 409 | CONFLICT | 그 `DISCORD_ID` 가 다른 계정에 이미 있음 (`UNIQUE(DISCORD_ID)`) |
| 409 | DISCORD_UNLINK_BLOCKED | 이미 다른 디스코드 계정이 연동돼 있고 참여 중인 스터디가 있다 — 갈아타기 거절 (POL-0007). 연동은 그대로 둔다 |
| 503 | EXTERNAL_SERVICE_ERROR | 디스코드 토큰 교환 실패·타임아웃, 서버에 OAuth 설정 없음. 폼을 열지 않는다. 연동 팝업에 잔류 |

- 서버 밖이면 봇 [add-guild-member](../../docs/discord-development-guide/api/add-guild-member.md) 로 그 자리에서 넣는다 (ZAPP 스터디클럽 #112). 서버에 규칙 확인 · 온보딩 질문이 켜져 있어 들어온 사람은 디스코드에서 그 단계를 마쳐야 채팅할 수 있다
- 같은 계정이 같은 `DISCORD_ID` 로 다시 연동하면 200 (멱등). 핸들은 새 값으로 바뀐다.
- 외부 실패는 다른 연동(구글·봇)과 같은 503 이다 (처음 적었던 502 에서 바꿈, #298).

Playground는 OAuth 없이 연결 성공·실패·인증 취소를 시뮬레이션한다. 실패 시 미연결 유지, 오류 안내와 재시도 제공.

### 화면 흐름 (DSC-04, 2026-10-27)

```
「디스코드 연동하기」 ─ window.open ─▶ discord.com/oauth2/authorize (scope identify guilds.members.read guilds.join, state)
                                              │ 승인
                                              ▼
                <사이트>/api/auth/discord/callback ─ postMessage({code, state}) ─▶ 연동 창 ─▶ POST /api/me/discord/link
```

- 팝업은 클릭과 같은 틱에 연다 (await 뒤면 브라우저가 차단한다). 차단되면 「팝업을 허용한 뒤 다시」 문구
- 연동 창은 **같은 출처 · 표식 `studyclub-discord-oauth` · 이번에 만든 `state`** 가 모두 맞는 메시지만 받는다
- 창을 닫거나 디스코드에서 취소하면(`error=access_denied`) 문구 없이 연동 창에 남는다
- `redirect_uri` 는 `<사이트 주소>/api/auth/discord/callback`. 서버 `DISCORD_OAUTH_REDIRECT_URI` · Discord 개발자 포털 Redirects 와 글자까지 같아야 토큰 교환이 된다
- 켜는 조건: 프론트 빌드에 `NEXT_PUBLIC_DISCORD_CLIENT_ID` 가 있으면 켠다. 없으면 「준비 중」. 개발 서버는 client id 없이 목 코드로 켠다

### 퍼널·계측

- 단계: 활성화 (신청 직전 게이트 — 연동이 막히면 신청이 없다)
- 이벤트: `My Discord Connected{source=apply_gate}` (front) — 실제 연동 성공에서만 난다. `source` 로 온보딩·마이페이지 연동과 가른다. 실패는 `Discord Connect Failed{source=apply_gate, reason}` — 신청 직전에 서버 미가입(`not_in_guild`)으로 막히는 비율을 본다
- 기대: 신청 버튼 클릭 대비 신청 제출 전환이 0 에서 회복. A/B 없음

### 프론트엔드 사용처

- `frontend/apps/core-front/src/features/applications/ApplyDiscordGate.tsx` — 팝업은 `src/lib/discord.ts` 의 `requestDiscordCode`, 착지점은 `src/app/api/auth/discord/callback/route.ts`
- `frontend/apps/playground/src/proto/core/components/ApplyDiscordGate.tsx`

### 외부 연동 (SYS-02)

- 공급자: Discord OAuth
- 서버가 인가 코드 → 액세스 토큰 → 사용자 식별. 화면에 `DISCORD_ID` 를 돌려주지 않는다
- 실패·타임아웃 시 계정 컬럼을 부분 저장하지 않는다
- OAuth scope: `identify` `guilds.members.read` `guilds.join`. 길드 멤버 확인은 사용자 토큰으로 `GET /users/@me/guilds/{DISCORD_CONFIG_GUILD_ID}/member` (404 면 멤버 아님 → 봇이 그 토큰으로 서버에 넣는다)
- `guilds.join` 은 로그인용 OAuth 앱과 서버의 봇이 **같은 디스코드 앱**이어야 하고, 봇에 초대 만들기 권한이 있어야 한다. 액세스 토큰은 봇에 한 번 넘기고 저장 · 로그하지 않는다
- `redirect_uri` 는 서버 설정(`DISCORD_OAUTH_REDIRECT_URI`) 고정. 요청에서 받지 않는다
- `DISCORD_HANDLE` 은 디스코드 `username` (표시 이름 아님)
- 디스코드 호출이 다 끝난 뒤 저장만 짧은 트랜잭션으로 감싼다 — 호출 중 DB 커넥션을 잡지 않는다
- 설정: `DISCORD_OAUTH_CLIENT_ID` · `DISCORD_OAUTH_CLIENT_SECRET` · `DISCORD_OAUTH_REDIRECT_URI` · `DISCORD_CONFIG_GUILD_ID`

## 디스코드 연결 해제

> 화면: 마이페이지 디스코드 줄 — [profile-edit 「디스코드 연결 화면 계약」](../profile-edit/spec.md#디스코드-연결-화면-계약-2026-10-25)

### 기본 정보

- **Method**: DELETE
- **Path**: `/api/me/discord/link`
- **인증**: 필요 — 로그인 본인
- **설명**: `ACCOUNT.DISCORD_ID` · `DISCORD_HANDLE` 을 비운다. 신청 때 받은 서버 별명 `DISCORD_NICKNAME` 은 연동과 따로라 남긴다. 디스코드는 부르지 않는다.

### Response — 204 No Content

- 연동하지 않은 계정도 204 (멱등).
- 해제 뒤 다시 신청하려면 연동부터 다시 한다 (신청 제출 403).

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 401 | UNAUTHORIZED | 미로그인 |
| 409 | DISCORD_UNLINK_BLOCKED | 명부 행이 `ACTIVE` 인 스터디가 하나라도 있다. 연동은 그대로 둔다. 화면은 차단 문구와 「내 스터디 확인하기」를 띄운다 |

- 참여 중 판정은 내 스터디가 「시작 전 · 참여 중」으로 보여 주는 행과 같다. `WITHDRAWN` · `COMPLETED` 는 막지 않는다.
- 계정 행을 잠근 뒤 명부를 본다. 명부에 들어오는 길은 신청 제출뿐이고 그것도 계정을 먼저 잠그므로, 확인과 해제 사이에 새 참여가 끼어들지 못한다.
- 캡틴(`ADMIN`)도 크루와 같은 규칙으로 해제한다 (2026-10-27 — 그전에는 `409 DISCORD_LINK_REQUIRED` 로 막았다. [share 10-27](../../docs/share/2026-10-27-captain-discord-optional.md)).

---

## 권한 요약

| 동작 | 허용 | 검증 위치 |
|------|------|-----------|
| 신청 폼 조회 (OPEN) | 누구나 | 서버 (공개 여부·상태) |
| 신청 폼 조회 (DRAFT · 백오피스) | 캡틴 누구나 | 서버 |
| 신청 폼 저장 | 이 기수 담당 캡틴 | 서버 |
| 신청 제출 | 로그인 + `DISCORD_ID` | 서버 |
| 내 신청 여부 | 로그인 본인 | 서버 |
| 신청 결과 조회 | 캡틴 누구나 (네비게이터 불가) | 서버 |
| 디스코드 연동 | 로그인 본인 | 서버 |
| 디스코드 연결 해제 | 로그인 본인, 참여 중인 스터디 없음 | 서버 |
| 미로그인 신청 | 거절 | 서버. 프로토는 로그인 가정 |

---

## 개인정보

| 항목 | 목적 | 수명 |
|------|------|------|
| `FORM_ANSWER` | 스터디 운영·연락 | 신청 행이 있는 동안 |
| `QUESTIONS_SNAPSHOT` | 신청 당시 질문으로 답을 읽기. 캡틴이 쓴 질문 문구라 개인정보가 없다 | 신청 행이 있는 동안 |
| `DISCORD_NICKNAME` | 서버에서 사람을 찾기 | 계정에 남김. 탈퇴 때 계정과 함께 파기 |
| `DISCORD_ID` · `DISCORD_HANDLE` | 연동 식별 | 연동 해제 또는 탈퇴 때 삭제 |

수집: 디스코드 식별·핸들, 서버 별명, 참여 가능 요일, 일정 참여 확인, 캡틴이 받은 추가 답변.

---

## 미확정

- [NEEDS CLARIFICATION] `FORM_ANSWER` JSON 유지 vs `STUDY_QUESTION` + `STUDY_APPLICATION_ANSWER` 정규화 — ERD README 와 같음. 이 스펙은 JSON 으로 구현한다
- [NEEDS CLARIFICATION] 신청 행 삭제·계정 탈퇴 이후 법정 최소 보관 기간
- [NEEDS CLARIFICATION] 열려 있는 모집 회차가 동시에 둘이면 어느 회차에 붙일지. 지금은 1건이라고 가정
- [NEEDS CLARIFICATION] 결과 목록에서 명부 `WITHDRAWN` 인 사람의 신청을 뺄지. ERD 는 신청 행에 거절 상태가 없음
- [NEEDS CLARIFICATION] 공개한 기수(`STATUS` 가 `DRAFT` 가 아님)에서 추가 질문을 0개로 저장해도 되는지. 공개는 질문 1개 이상을 요구하는데(`409 APPLICATION_FORM_REQUIRED`), 모집 뒤 수정을 열면서 공개한 뒤에 0개가 될 수 있게 됐다 (2026-12-01). 확인 전까지 지금처럼 받는다


## 디스코드 연결 후 신청 복귀 (화면 계약)

- 신청하기에서 로그인 → 온보딩 → 디스코드 연결이 필요해도 선택한 스터디 유지.
- 로그인·가입 완료 여부와 연결 여부 확인 후 해당 신청 폼 열기. 중간에 모집이 마감됐거나 이미 신청한 경우 기존 신청 가능 여부 판정 우선.
- 가입 직후 연결 선택에서 나중에 하기를 누르면 선택한 스터디 상세로 복귀. 다시 신청하기를 누를 때 연결 필수 안내.
- Playground는 숫자 study_id 상세 URL의 `apply=1`을 소비하여 폼 열기. 새로고침 시 자동 반복 방지를 위해 소비 후 제거.
- 연결 실패·인증 취소는 오류 안내 후 재시도 가능. 신청 폼은 연결 성공 후 열기.
- 실제 OAuth에서는 검증된 state 및 내부 복귀 주소만 사용. 클라이언트의 연동 플래그와 무관하게 신청 API의 서버 연동 검증 유지.

## 이미 신청한 경우의 완료 화면 (화면 계약)

- `409` 이미 신청 응답이면 완료 화면을 보인다.
- 같은 브라우저의 다른 탭에서 먼저 신청한 것을 화면이 이미 알고 있어 요청을 보내지 않는 경우에도 `신청`·`다시 시도`에 같은 완료 화면을 보인다.
- 완료 창의 「내 스터디」 탭은 `GET /api/me/studies` 의 `relation` 을 따른다. 시작일이 없는 스터디는 `ONGOING` (참여중)이다 ([my-studies](../my-studies/spec.md)).

## 제출 중 세션 끊김 후 신청 복귀 (화면 계약)

- 신청 제출이 로그인 갱신 뒤에도 `401` 이면 신청 창에 로그인 안내를 보인다. 서버 `errorMessage` 를 그대로 보이지 않는다.
- `로그인` 은 답(별명 제외)을 그 탭에 보관하고 로그인 화면을 거쳐 해당 스터디 상세의 `?apply=1` 로 돌아온다.
- 돌아오면 신청 창을 다시 열고 답을 복원한다. 회원이 `신청` 을 눌러야 제출한다. 문구와 분기는 [신청 PRD](../../01-planning/stories/crew-submit-application/PRD.md) §2 「제출 중 세션 끊김」.
- API 변경 없음.
