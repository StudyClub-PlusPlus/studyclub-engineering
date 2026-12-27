# 참여 중단 (출석부) · 완료 API Spec

> ERD: [STUDY_PARTICIPANT](../../docs/erd/STUDY_PARTICIPANT.md) · [STUDY_ATTENDANCE](../../docs/erd/STUDY_ATTENDANCE.md)
> 정책: [POL-0001 역할과 권한](../../01-planning/_registry/policies/POL-0001-roles.md)
> 갱신: 2026-12-06 — 참여 상태 쉬는 중(`PAUSED`)을 없앴다. 남은 행은 [`V76`](#남은-쉬는-중-행--v76) 이 바꾼다 (ZAPP #200)

> **변경 예정 (2026-12-28, 스펙작성중, 미구현)**: 반의 마지막 네비게이터는 후임을 지정하기 전에는 참여 중단할 수 없다(409 `NAVIGATOR_REQUIRED` 제안). 아래 「서버는 막지 않는다」를 바꾼다. 회원 탈퇴는 막지 않는다. [ST-052 PRD](../../01-planning/stories/navigator-lead-meeting/PRD.md) · [POL-0001](../../01-planning/_registry/policies/POL-0001-roles.md)
> 갱신: 2026-12-06 — 운영 종료(`CLOSED`)는 늘 명부가 완료된 뒤다: 백오피스 「운영 종료」는 종료(`ENDED`)된 최신 기수만 닫고, 닫기 전에 완료 전환을 한 번 돌린다. 「`ENDED` 를 거치지 않고 `CLOSED` 가 된 스터디의 명부」 항목을 해소했다 (ZAPP #196, [study 스펙 「운영 종료」](../study/spec.md#스터디-운영-종료))
> 갱신: 2026-12-06 — [완료와 완주](#완료와-완주): 완료(`COMPLETED`)가 곧 완주다. 12-05 의 「일반 스터디는 결석 0회면 완주」를 거둔다 (ZAPP #194, 기획 결정은 [PR #597 코멘트](https://github.com/StudyClub-PlusPlus/studyclub-engineering/pull/597#issuecomment-7456074621))
> 갱신: 2026-12-05 — [완료](#완료-completed): 종료일이 지난 스터디를 `ENDED` 로 저장하며 명부의 `ACTIVE` · `PAUSED` 행을 `COMPLETED` 로 바꾸는 전환 서비스 · 스케줄러 · `study_participant.completed` 이벤트 · 완료자 읽기 경로. 완주는 저장하지 않고 계산한다 (ZAPP #193, 기획 결정은 PR #591 코멘트)
> 갱신: 2026-11-16 — 담당 캡틴 판정을 `STUDY.CREATED_BY` 에서 `STUDY.OWNER_CAPTAIN_ID` 로 ([share 11-16](../../docs/share/2026-11-16-owner-captain-assignable.md)). 처음 값은 만든 캡틴, 백오피스 신청자 탭에서 바꾼다
> 생성일: 2026-10-07
> 상태: 구현완료 (2026-10-20)
> 갱신: 2026-10-22 — 서버 동작에 잠금 순서(분반 → 명부 행 → 회차)를 적었다. 회원 탈퇴 · 발표 신청도 같은 잠금을 쓴다 (#301 에서 옮겨 옴)
> 갱신: 2026-10-23 — 백오피스 경로도 `withdrawals[]` 를 받는다. 담당 캡틴만, 대상에 네비게이터도 (기획 결정 · 아래 「백오피스 경로」)
>
> Story PRD:
> - [네비게이터는 참여자를 스터디에서 제명할 수 있다.](../../01-planning/stories/navigator-withdraw-participant/PRD.md)

## 엔드포인트 목록

| Method | Path | 설명 | 인증 | 상태 |
|--------|------|------|------|------|
| POST | /api/me/studies/{studyId}/attendances | 출석 저장에 `withdrawals[]`(참여 중단) 추가 — 한 요청 · 한 트랜잭션 | O (같은 분반 네비게이터 · 담당 캡틴) | 구현완료 |
| POST | /api/admin/studies/{studyId}/attendances | 백오피스 출석 저장에 같은 `withdrawals[]` | O (담당 캡틴) | 구현완료 |

상태: `스펙작성중` → `스펙확정` → `구현중` → `구현완료`

**새 엔드포인트를 만들지 않는다.** 출석부에서 참여 중단은 출석 고치기와 같은 「저장」으로 나간다 — 네비게이터가 칸을 고치고 사람을 「중단 예정」으로 둔 뒤 저장 한 번에 둘 다 반영한다 (2026-10-07 기획 결정). 그래서 기존 [출석 생성/수정 API](../attendance/spec.md#출석-생성수정-upsert) 의 요청에 필드를 하나 더한다. 둘을 따로 부르면 하나만 성공하는 경우를 화면이 설명해야 한다.

되돌리는 API(다시 참여)는 두지 않는다 (2026-10-07 기획 결정).

**경로**: 출석 API 가 사용자 사이트(`/api/me/…`) · 백오피스(`/api/admin/…`)로 나뉜 뒤(#241 · #244), `withdrawals[]` 는 처음에 사용자 사이트 경로에만 더했다 (2026-10-20). **2026-10-23 기획 결정**으로 백오피스 경로도 받는다 — 백오피스 출석부에서 담당 캡틴이 크루와 네비게이터의 참여를 중단시킨다. 두 경로는 **누가 · 누구를** 만 다르고 요청 · 판정 순서 · 잠금 · 감사 로그 · 이벤트는 같다.

| 경로 | 누가 | 누구를 |
|------|------|--------|
| `/api/me/…` (사용자 사이트) | 같은 분반 네비게이터 · 담당 캡틴 | 크루(`MEMBER`)만. 네비게이터 · 담당 캡틴 행은 403 |
| `/api/admin/…` (백오피스) | 담당 캡틴만 (다른 캡틴은 출석만 고친다) | 크루 · 네비게이터(`LEADER`). 담당 캡틴 자신은 400 `CANNOT_WITHDRAW_SELF` |

---

## 출석 저장 + 참여 중단

### 기본 정보

- **Method**: POST
- **Path**: `/api/me/studies/{studyId}/attendances`
- **인증**: 필요 — 아래 권한
- **설명**: 기존 출석 upsert 에 `withdrawals[]` 를 더한다. `updates[]` 만 보내면 지금과 똑같다.

### Path Parameters

| 이름 | 타입 | 설명 |
|------|------|------|
| studyId | Long | `STUDY.ID` |

### Request Body

```json
{
  "studyGroupId": 7,
  "updates": [
    { "meetingId": 4, "participantId": 23, "status": "PRESENT" }
  ],
  "withdrawals": [20, 21]
}
```

| 필드 | 타입 | 필수 | 검증 |
|------|------|------|------|
| studyGroupId | Long | Y | 기존 규칙 그대로 — 출석을 기록할 분반. 네비게이터는 이 분반의 행만 중단할 수 있다 |
| updates | array | N | 기존 규칙 그대로. **`withdrawals` 가 있으면 빈 배열이어도 된다** |
| withdrawals | Long[] | N | 참여를 중단할 명부 행 `STUDY_PARTICIPANT.ID`. 중복 → 400 |
| (둘 합쳐) | — | — | `updates` · `withdrawals` 가 모두 비면 400 |

> 기존 규칙 「`updates` 빈 배열 → 400」은 「`updates` · `withdrawals` 가 모두 비면 400」으로 바뀐다. `withdrawals` 를 보내지 않는 기존 호출은 결과가 같다.

### 권한

통과하는 호출자는 둘이다. `withdrawals` 가 있을 때 아래로 판정한다(`updates` 만 있으면 기존 출석 쓰기 권한).

- **같은 분반의 네비게이터** — 호출자의 명부 행이 요청의 `studyGroupId` 분반에 있고, `PARTICIPANT_ROLE = LEADER` 이며 살아 있다(`ACTIVE`, 끝난 스터디에서는 `COMPLETED` 도. 끝난 스터디의 `withdrawals` 는 아래 대상 제한에서 409 로 거절되고, `updates` 만 있는 출석 저장은 된다). 출석 쓰기와 같은 분반 단위다 ([authz-guards](../authz-guards/spec.md) B — 타 분반 네비게이터 403). `CO_LEADER` 는 2026-10-09 에 없앴다 ([POL-0001](../../01-planning/_registry/policies/POL-0001-roles.md))
- **담당 캡틴** — `STUDY.OWNER_CAPTAIN_ID = 호출자`. `OWNER_CAPTAIN_ID` 가 NULL 이면 캡틴(`ADMIN`) 누구나 ([POL-0001](../../01-planning/_registry/policies/POL-0001-roles.md))

그 밖은 403. 크루로 참여한 다른 캡틴도 403 — 스터디 단위 가드 `@RequireCaptainOrNavigator` 는 `ADMIN` 이면 누구나 통과시키므로 `withdrawals` 판정에는 **쓰지 않는다**. 담당 캡틴은 `OWNER_CAPTAIN_ID` 로 판정한다.

서버에서 검증한다. 화면에서 체크박스를 숨기는 것은 편의일 뿐이다.

### 백오피스 경로 (2026-10-23 기획 결정)

- **호출자**: `@RequireAdmin`(캡틴) 을 지난 뒤, `withdrawals` 가 있으면 **담당 캡틴**만 — `STUDY.OWNER_CAPTAIN_ID = 호출자`, `OWNER_CAPTAIN_ID` 가 NULL 이면 캡틴 누구나(위 사용자 사이트와 같은 판정, `StudyCaptainGuard.assertOwnerCaptain`). 그 밖의 캡틴은 403 — 출석만 고치는 요청은 지금처럼 캡틴 누구나 된다
- **분반**: 담당 캡틴이라 요청의 `studyGroupId` 와 다른 분반의 행도 중단한다(사용자 사이트의 담당 캡틴과 같다)
- **대상**: 네비게이터(`LEADER`) 행도 된다. 나머지 제한은 그대로 — 나 자신 400 · 담당 캡틴의 명부 행 403(호출자가 담당 캡틴이라 실제로는 「나 자신」이 먼저 걸린다. `OWNER_CAPTAIN_ID` NULL 이면 해당 없음) · `DELETED`·`COMPLETED` 409 · 끝난 스터디 409 · 이미 `WITHDRAWN` 멱등
- **판정 순서 · 잠금 · 감사 로그 · 이벤트**: 아래 그대로 (`ParticipantWithdrawalService.prepareForBackOffice`)
- **디스코드**: 스터디 role 은 `study_participant.withdrawn` 구독자(DSC-09)가 뗀다. 중단된 사람이 네비게이터(`participantRole = LEADER`)면 같은 구독자가 navigator role 도 맞춘다 — 다른 진행 중 스터디에서 LEADER 면 유지, 아니면 회수 (DSC-09)
- 네비게이터를 중단하면 그 분반에 네비게이터가 없을 수 있다. 서버는 막지 않는다 — 새 네비게이터는 신청자 탭에서 캡틴이 정한다
- **중단된 네비게이터의 권한**: 행은 `WITHDRAWN` · `LEADER` 로 남는다 — 역할을 `MEMBER` 로 내리지 않는다(이벤트가 중단 직전 역할을 실어야 DSC-09 가 네비게이터 role 을 뗀다). 대신 네비게이터 권한은 **살아 있거나 완료한 명부 행(`ACTIVE` · `COMPLETED`)의 `LEADER`** 에만 준다 — 사이트 출석 저장 · 출석부 · 회차 추가 · 수정 · 삭제 · 비공개 상세 모두 403 / 404 (`StudyCaptainGuard`, 2026-10-24 #325 리뷰)

### 판정 순서

권한 없는 호출자가 403 · 404 차이로 다른 스터디의 명부 행을 알아내지 못하게 아래 순서로 본다.

1. 401 — 로그인 안 함
2. 404 — 없는 스터디
3. 403 — 호출자가 이 스터디의 네비게이터 · 담당 캡틴이 아님
4. 400 — `withdrawals[]` 의 ID 가 이 스터디의 명부 행이 아님 (`updates[].participantId` 와 같은 규칙)
5. 403 — 대상이 다른 분반(네비게이터 호출자일 때)
6. 대상 제한 (아래)

### 대상 제한 (`withdrawals[]` 각 항목)

| 대상 | 결과 |
|------|------|
| 나 자신 | 400 `CANNOT_WITHDRAW_SELF` — 스스로 그만두는 길은 따로다 |
| 네비게이터 행 (`LEADER`) | 사용자 사이트: 403 `FORBIDDEN` — 운영진의 참여는 백오피스에서 담당 캡틴이 중단한다. 백오피스: 중단한다 (2026-10-23) |
| 담당 캡틴의 명부 행 (`ACCOUNT_ID = STUDY.OWNER_CAPTAIN_ID`) | 403 `FORBIDDEN` — 같은 이유. `OWNER_CAPTAIN_ID` 가 NULL 이면 해당 없음 |
| `DELETED` (회원 탈퇴) · `COMPLETED` | 409 `PARTICIPANT_NOT_ACTIVE` |
| 끝난 스터디 (`Study.isEnded` — `STUDY.STATUS ∈ {ENDED, CLOSED}` 이거나 `END_AT` 경과, 2026-11-18 bug-37) | 409 `STUDY_ENDED` |
| 이미 `WITHDRAWN` | 그대로 둔다(멱등). `LEFT_AT` 을 덮어쓰지 않는다 |

### 서버 동작

1. 요청 전체를 **한 트랜잭션**으로 묶는다. 하나라도 거절되면 출석도 중단도 반영하지 않는다
   - **잠금**: 트랜잭션의 첫 조회로 **이 스터디의 분반을 모두** ID 오름차순으로 잠근다(`FOR UPDATE`) — 담당 캡틴은 다른 분반 행도 중단하므로 대상이 어느 분반인지 미리 알 수 없다. 이어 중단 대상 명부 행, 요청한 분반 · 대상 분반의 회차를 잠그고 읽는다. 회차 수정 · 발표 신청 · 회원 탈퇴가 같은 분반 잠금과 같은 명부 행 잠금을 쓴다 — 동시에 들어온 발표 신청이 중단자를 다시 넣지 못하고, 회원 탈퇴의 `DELETED` 와 중단의 `LEFT_AT` 이 서로를 덮어쓰지 않는다 ([share D7](../../docs/share/2026-10-18-schedule-attendance-feedback.md), [회차 스펙 「잠금」](../study-meeting/spec.md))
   - `LEFT_AT` 은 잠금을 얻은 **뒤**의 서버 시각이다. 발표자를 비울 회차도 잠근 뒤에 「시작했는지」 판정한다 — 디스코드 출석이 같은 회차 잠금으로 회차를 시작한다
2. `updates[]` — 기존 출석 upsert 그대로
3. `withdrawals[]` — `STATUS = WITHDRAWN`, `LEFT_AT = now()` (UTC). 지난 날짜로 소급하지 않는다
4. 출석 행은 지우지 않는다. `SCHEDULED_AT > LEFT_AT` 인 회차는 출석률 집계에서 빠진다 — 시각으로 견주므로 같은 날 뒤 회차도 빠진다. 산식은 [attendance spec](../attendance/spec.md) 의 `upper_bound` 그대로
5. 같은 요청에서 중단 대상의 `LEFT_AT` 뒤 회차 칸을 고쳐도 저장은 하되 집계에서 빠진다
6. 이번에 중단된 행이 맡은 **중단 시각 뒤에 시작하는 회차**의 발표자1 · 2 칸을 비운다. 이미 시작한 회차의 발표 기록은 남는다 ([share D7](../../docs/share/2026-10-18-schedule-attendance-feedback.md), 2026-10-20 반영)
7. 이번에 중단된 행마다 도메인 이벤트 `study_participant.withdrawn` 을 발행한다 — 커밋 뒤 구독자가 받는다 ([domain-events](../domain-events/spec.md)). 이미 중단된 행은 발행하지 않는다. 디스코드 스터디 role 회수(DSC-09)가 듣는다

### 감사 로그

신규 기록은 접속 IP와 당시 `PARTICIPANT_ROLE`·`PARTICIPANT_ID`도 저장한다. MEMBER 중단은 1년(2년 의무 대상이면 설정 변경), LEADER 중단은 권한 말소이므로 3년 보관한다. 역할이 없는 과거 로그는 자동 삭제를 보류한다. [공통 정리 스펙](../data-retention/spec.md)을 따른다.

이번에 중단된 행마다 [ADMIN_AUDIT_LOG](../../docs/erd/ADMIN_AUDIT_LOG.md) 한 줄 — `ACTION = WITHDRAW` · `ACTOR` = 호출자 · `TARGET` = 중단된 사람 · `BEFORE` = 중단 직전 상태 · `AFTER` = 명부 행 ID · 시각. 출석 저장과 **같은 트랜잭션**이다. 이미 중단된 행은 남기지 않는다. 이름 · 이메일은 남기지 않는다. 사유는 받지도 남기지도 않는다 — 하차 · 제명을 가르지 않는다 ([출석부 PRD](../../01-planning/stories/navigator-edit-attendance/PRD.md) §2-1).

### Response — 204 No Content

기존과 같다. 응답 바디 없음 — 화면은 명부를 다시 읽어 `participantStatus` · `leftAt` 을 받는다 ([출석 명부 조회](../attendance/spec.md#출석-명부-조회)).

### Error Responses

기존 [출석 upsert 오류](../attendance/spec.md#출석-생성수정-upsert)에 아래를 더한다.

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 400 | INVALID_INPUT | `updates` · `withdrawals` 가 모두 비었음 · `withdrawals` 중복 · 스터디 소속 아닌 명부 행 |
| 400 | CANNOT_WITHDRAW_SELF | 호출자 자신의 행 |
| 403 | FORBIDDEN | 권한 없음(백오피스는 담당 캡틴이 아님) · 다른 분반 · 대상이 네비게이터(사용자 사이트만) · 담당 캡틴 |
| 409 | PARTICIPANT_NOT_ACTIVE | 대상이 `DELETED` · `COMPLETED` |
| 409 | STUDY_ENDED | 스터디가 `ENDED` · `CLOSED` 이거나 `END_AT` 이 지났다 (`Study.isEnded`) |

### 테스트 (통합)

- 성공: 같은 분반 네비게이터가 `updates` 1건 + `withdrawals` 2건 → 204 · 출석 반영 · 두 행 `WITHDRAWN` · `LEFT_AT` 채워짐 · 출석 행 그대로
- 성공: `withdrawals` 만 (빈 `updates`) → 204
- 성공(기존 호환): `updates` 만 → 204, 명부 상태 변화 없음
- 멱등: 이미 `WITHDRAWN` 인 행 → 204 · `LEFT_AT` 그대로
- 원자성: `withdrawals` 한 건이 403 이면 같은 요청의 `updates` 도 반영되지 않음
- 401 · 둘 다 빔 400 · 나 자신 400 · 다른 분반 네비게이터 403 · 크루로 참여한 다른 캡틴 403 · 대상이 네비게이터 403 · 다른 스터디의 명부 행 400 · 탈퇴 행 409 · 끝난 스터디 409
- 백오피스(`AdminAttendanceIntegrationTest`): 담당 캡틴이 크루 · 네비게이터(다른 분반 포함) 중단 → 204 · 감사 로그 · 이벤트 · `OWNER_CAPTAIN_ID` NULL 이면 다른 캡틴도 204 · 담당 아닌 캡틴: 출석만 204, 중단 섞이면 403 + 출석 미반영 · 나 자신 400 · 탈퇴 행 409 · 끝난 스터디 409 · 다른 스터디 행 400 · 사용자 사이트는 여전히 네비게이터 대상 403

### 프론트엔드 사용처

- `frontend/apps/playground/src/proto/console/components/AttendanceTab.tsx` 의 저장 (프로토 — `// TODO(api)`)
- `frontend/apps/core-front/src/features/attendance/repository.ts` · `features/attendance/AttendanceTabContent.tsx` — 사용자 사이트 출석 탭 저장
- `frontend/apps/back-office-front/src/features/attendance/` — 백오피스 출석 탭 저장 (담당 캡틴이 아니면 서버 403 을 그대로 보여 준다). 네비게이터는 화면에서 참여 중단을 잠근다 — 신청자 탭에서 권한을 회수한 뒤 중단한다 (2026-10-24, [출석부 PRD](../../01-planning/stories/captain-view-attendance-roster/PRD.md) 개발 범위)

## 완료 (COMPLETED)

> 2026-12-05 — ZAPP #193. 기획 결정은 세은님의 [PR #591 코멘트](https://github.com/StudyClub-PlusPlus/studyclub-engineering/pull/591)(2026-12-05)를 따른다. 이벤트 계약은 ST-056 웹 알림 스펙(PR #589 의 N06)이 정했다

스터디가 **종료(`ENDED`)될 때** 명부의 `ACTIVE` 행을 한 번에 `COMPLETED`(완료)로 바꾼다. 종료는 자동이다. 종료일(`END_AT`)이 지나면 스케줄러가 스터디의 `STATUS` 를 `ENDED` 로 저장하고, 같은 트랜잭션에서 명부를 바꾼다. 운영 종료(`CLOSED`, 백오피스의 수동 버튼)는 완료와 관계없어 그 명부를 그대로 둔다. 다만 버튼은 닫기 전에 이 전환을 한 번 불러, 스케줄러가 아직 돌지 않았거나 남은 행이 있으면 먼저 마친다 ([study 스펙 「운영 종료」](../study/spec.md#스터디-운영-종료)). 작성 중(`DRAFT`)은 종료일이 지나도 종료되지 않는다.

명부를 바꾸는 계기와 「끝났다」는 판정은 다르다. `Study.isEnded` · `StudyLifecycleQuery.ENDED_JPQL` 은 `ENDED` · `CLOSED` 이거나 `END_AT` 이 지난 스터디를 끝났다고 보고, 모집 마감 · 신청 거절 · 참여 중단 거절 · 공지 차단에 그대로 쓴다. 종료일이 지나고 스케줄러가 `ENDED` 를 저장하기 전 1분도 끝난 것으로 읽기 위해서다.

새 엔드포인트는 없다.

### 완료와 완주

- **완료(`COMPLETED`)**: 스터디가 종료될 때까지 참여를 중단하지 않고 남은 사람이다. 참여 상태로 저장한다
- **완주**: 완료가 곧 완주다. 일반 스터디 · 클럽 모두 출석으로 따로 판정하지 않는다 (2026-12-06, 세은님 [PR #597 코멘트](https://github.com/StudyClub-PlusPlus/studyclub-engineering/pull/597#issuecomment-7456074621), [POL-0002](../../01-planning/_registry/policies/POL-0002-study-status.md))
- 결석 때문에 완주로 보면 안 되는 사람은 캡틴(네비게이터 · 담당 캡틴)이 끝나기 전에 참여 중단(`WITHDRAWN`)으로 처리한다. 종료일이 지나면 참여 중단이 `409 STUDY_ENDED` 로 막힌다(`ParticipantWithdrawalService` 가 상태보다 먼저 본다)
- 읽는 곳: 내 스터디는 명부가 `COMPLETED` 이면 「완주」 배지와 완주 점수판을 붙인다(`MyStudyQueryService.relation`). 점수판의 숫자는 출석으로 센다. 신청자 이력의 지난 완주율은 `COMPLETED` 행 수로 센다(`findHistoriesByAccountIds`)
- 완주 알림(N06)은 [POL-0013](../../01-planning/_registry/policies/POL-0013-web-notification.md) 그대로 명부가 `COMPLETED` 가 되면 보낸다. 받는 쪽에서 출석으로 다시 거르지 않는다
- 운영 규칙: 회차를 만들 때 출석 행이 `ABSENT` 로 미리 생기므로 체크하지 않은 회차는 결석으로 남아 출석률을 깎는다. 그래서 「미팅이 끝나면 캡틴이 출석을 모두 체크한다」를 운영 규칙으로 둔다. 데이터 구조는 바꾸지 않는다

12-05 에는 「일반 스터디는 완료한 사람 중 결석 0회만 완주」로 정했다가 거뒀다. 결석 기준은 킥오프 · 종료일 뒤 회차 같은 예외를 계속 만들었고, 결석이 있어도 참여 중단 없이 끝까지 남은 사람을 완주로 보이지 못했다. 그 구현(PR #597)은 머지하지 않았다.

### 상태별 결과

| 전환 전 | 결과 | 이벤트 |
|---|---|---|
| `ACTIVE` | `COMPLETED`. `LEFT_AT` 은 비워 둔다(출석률 분모를 끊지 않는다). 역할(`PARTICIPANT_ROLE`)은 그대로 | 1건 |
| `WITHDRAWN` · `DELETED` · `COMPLETED` | 그대로 | 없음 |

상태는 엔티티 메서드 `StudyParticipant.complete()` 로만 바꾼다. 일괄 `UPDATE` 를 쓰지 않는다: 행마다 이벤트를 내야 하기 때문이다. 메서드는 바꿨으면 true 를 돌려주고, 서비스는 true 인 행에만 이벤트를 낸다. 그래서 두 번 돌려도 이벤트가 늘지 않는다.

### 전환 서비스 — `StudyParticipantCompletionService.complete(studyId, now)`

1. 부른 쪽의 트랜잭션에 합류한다(`REQUIRED`). 스케줄러는 트랜잭션 없이 부르므로 스터디마다 따로 커밋되고, 실패한 스터디는 `ENDED` 저장까지 함께 롤백된다. 다른 서비스가 스터디를 잠그거나 바꾼 트랜잭션 안에서 불러도, 같은 트랜잭션이라 자기 잠금을 기다리지 않는다. 운영 종료(`AdminStudyCloseService`)가 스터디 행을 잠근 뒤 `CLOSED` 로 바꾸기 전에 이렇게 부른다. 이 서비스는 `CLOSED` 를 건너뛰어, 닫은 뒤에 남은 행은 완료로 넘어갈 길이 없기 때문이다 ([study 스펙 「운영 종료」](../study/spec.md#스터디-운영-종료))
2. 스터디 행을 잠그고(`FOR UPDATE`) 다시 판정한다. `OPEN` · `ONGOING` 인데 `END_AT` 이 지났으면 `ENDED` 로 저장한다(`Study.endIfDue`). 그 뒤에도 `ENDED` 가 아니면 0건이다: 없는 스터디 · 후보를 고른 뒤 종료일이 늦춰진 스터디 · `CLOSED` · `DRAFT`
3. 그 스터디의 `ACTIVE` 명부 행을 ID 순으로 잠그고 읽는다
4. 행마다 `complete()` 를 부르고, 바뀐 행마다 `study_participant.completed` 를 같은 트랜잭션에서 발행한다 (행위자 없음, [domain-events](../domain-events/spec.md))
5. 바꾼 행 수를 돌려준다. 명부가 비어 있어도 `ENDED` 저장은 남는다

잠금 순서는 스터디 → 명부 행이다. 참여 중단은 분반 → 명부 행 순서로 잠그고 스터디 행은 잠그지 않는다. 회원 탈퇴는 자기가 담당한 스터디 행(`OWNER_CAPTAIN_ID` 비우기) → 분반 → 명부 행 순서라 방향이 같다. 그래서 서로 기다리는 순환이 생기지 않는다.

### 스케줄러 — `StudyParticipantCompletionScheduler`

- 1분 간격으로 돈다 (`fixedDelay`, `study.participant-completion.fixed-delay-ms`, 기본 60000)
- 후보는 두 가지다 (`StudyParticipantRepository.findStudyIdsToComplete`). 하나는 `OPEN` · `ONGOING` 인데 `END_AT` 이 지난 스터디이고, 다른 하나는 `ENDED` 인데 `ACTIVE` 행이 남은 스터디다(손으로 `ENDED` 를 넣었거나 종료 뒤에 명부에 더한 행). `CLOSED` · `DRAFT` 는 후보가 아니다
- 후보마다 전환 서비스를 부른다. 실패하면 `log.error` 를 남기고 다음 스터디로 넘어간다
- 실패를 운영 알림([ops-alerts](../ops-alerts/spec.md) `ERROR`)으로 보내지 않는다. 행사 종료 자동 전환(`ClubEventEndSettlementScheduler`)과 같은 방식이다. 실패한 스터디는 1분마다 다시 후보가 되므로, 알림으로 보내려면 같은 실패를 묶는 장치가 먼저 필요하다
- `study.participant-completion.enabled=false`(환경 변수 `STUDY_PARTICIPANT_COMPLETION_ENABLED`)로 끈다. 테스트 설정은 꺼 두고 서비스를 직접 부른다
- 클럽 기수는 `END_AT`(다음 달 1일 0시 KST)이 지나면 1분 안에 종료되고 명부가 넘어간다 ([club-cohort](../club-cohort/spec.md))

### 스터디를 `ENDED` 로 저장하면 바뀌는 것

지금까지 `STATUS` 를 `ENDED` 로 쓰는 코드가 없어서, 종료일이 지난 스터디도 `OPEN` 으로 남아 날짜로만 끝난 것으로 읽혔다. 저장이 생기면서 저장된 상태값을 읽는 곳이 아래처럼 바뀐다.

| 곳 | `OPEN` 으로 남았을 때 | `ENDED` 로 저장된 뒤 |
|---|---|---|
| 목록 · 상세 `status` | `OPEN` (상세 화면은 모집 중으로 표시) | `ENDED` (사이트는 「종료」) |
| 목록 · 상세 `recruitStatus` | `RECRUIT_CLOSED` | `null` — `OPEN` 일 때만 값을 준다. 사이트는 `RECRUITING` 이 아니면 마감으로 보인다. `canApply` 는 둘 다 false |
| 신청 제출 | `409` `모집이 마감되었습니다.` | `404` — `STATUS = OPEN` 검사에서 먼저 막힌다 ([study-application](../study-application/spec.md) 신청 제출 1) |
| 진행 중 담당 스터디(`StudyStatus.ENDED_STATUSES`) | 진행 중으로 센다 — 캡틴 권한 해제가 `OWNS_STUDY` 로 막힌다 | 끝난 스터디로 센다 — 해제할 때 담당 칸을 비운다 ([admin-users](../admin-users/spec.md)) |

### 이미 끝난 스터디 — `V75`

배포할 때 Flyway `V75__complete_participants_of_ended_studies.sql` 이 이미 끝난 스터디의 `ACTIVE` · `PAUSED` 행을 한 번에 `COMPLETED` 로 바꾼다. 대상 스터디는 스케줄러 후보와 같다: `ENDED` 이거나, `OPEN` · `ONGOING` 인데 `END_AT` 이 지났다(`END_AT` 은 UTC 로 저장돼 `UTC_TIMESTAMP(6)` 과 비교한다). `CLOSED` 는 빠진다. **이벤트는 내지 않는다**: 지난 완료에 알림(N06)을 보내지 않기 위해서다. 그 스터디들의 `STATUS` 는 배포 뒤 스케줄러가 `ENDED` 로 저장하고, 바꿀 행이 남지 않아 이벤트도 내지 않는다.

stage 는 Flyway 를 끈 환경이라 이 마이그레이션이 돌지 않는다. 2026-12-06 stage 에는 대상 행이 없었고, 종료일이 지난 `OPEN` 스터디 3개(명부 없음)는 배포 직후 스케줄러가 `ENDED` 로 저장했다. 같은 날 테스트 스터디의 종료일을 당겨 확인한 결과, 1분 안에 `ENDED` 로 저장되고 `ACTIVE` · `PAUSED` 는 `COMPLETED`, `WITHDRAWN` 은 그대로였다. 종료일이 지난 `CLOSED` 스터디는 상태도 명부도 바뀌지 않았다.

### 남은 쉬는 중 행 — `V76`

쉬는 중(`PAUSED`)은 2026-12-06 에 없앴다 (ZAPP #200). 그 상태로 바꾸는 기능이 없었고, 회차 하나의 부재는 출석의 휴가(`EXCUSED`)로 적는다. 값을 지운 뒤 `PAUSED` 행이 남으면 엔티티를 읽을 때 실패하므로, 배포할 때 Flyway `V76__clear_paused_participants.sql` 이 남은 행을 바꾼다.

- 끝난 스터디(`V75` 와 같은 조건: `ENDED` 이거나, `OPEN` · `ONGOING` 인데 `END_AT` 이 지났다)의 행은 `COMPLETED`
- 나머지(진행 중 · 작성 중 · 운영 종료)는 `ACTIVE`. 운영 종료(`CLOSED`)의 `ACTIVE` 행이 그대로 남는 것과 같다
- 이벤트는 내지 않는다. 여기서 `COMPLETED` 가 된 사람에게 완료 알림(N06)은 가지 않는다
- `PAUSED` 행이 없으면 아무 행도 바꾸지 않는다. 2026-12-06 stage 에는 `PAUSED` 행이 없었다

### 완료한 사람이 보는 것

| 화면 · API | 완료자 | 기준 |
|---|---|---|
| 스터디 일정 · 회차 상세 · 비공개 링크 · 회고 상태 | 본다. 끝난 뒤에도 내 반의 기록이다 | `StudyCaptainGuard.VIEWER_STATUSES` |
| 네비게이터 권한 (일정 · 출석 고치기) | 완료한 네비게이터도 권한(`canEdit`)이 남아 출석 · 스터디 규칙을 고친다(기획 결정: 일단 허용). 출석 탭의 일괄 변경도 완료 행을 고를 수 있고, 참여 중단만 막는다(`409 STUDY_ENDED`). 회차 추가 · 수정 · 삭제는 권한과 따로 끝난 스터디라 `409 STUDY_ENDED` ([회차 스펙 결정 15](../study-meeting/spec.md#끝난-스터디--종료일), 2026-12-06) | `StudyCaptainGuard.NAVIGATOR_STATUSES` · core-front `AttendanceTabContent` · `Study.assertMeetingsChangeable` |
| 출석부 기본 명단 | 든다 (`ACTIVE` · `COMPLETED`, [attendance](../attendance/spec.md)) | `AttendanceService` |
| 백오피스 참여 명단 · `participantCount` | 든다 ([study-group](../study-group/spec.md)) | `AdminStudyParticipantQueryService` |
| 목록 인원(`currentApplicants`) · 백오피스 인원 정렬 | 센다 ([study-recruit-status](../study-recruit-status/spec.md)) | `countCrewByStudyIds` · `CREW_COUNT` |
| 모집 판정 · 신청 정원 | 세지 않는다 (결정 D4-A) | `countCapacityHoldersByStudyIds` · 신청은 `countByStudyIdAndStatusAndParticipantRoleIn(ACTIVE)` |
| 공지 받는 사람 · 발표자 후보 · 발표 신청 · 새 회차 출석 행 | 들지 않는다. 진행 중인 반의 명부다(발표 신청은 끝난 스터디라 `409 STUDY_ENDED`, 2026-12-06 [회차 스펙 결정 15](../study-meeting/spec.md#끝난-스터디--종료일)) | `StudyCaptainGuard.ROSTER_STATUSES` |
| 내 스터디(`/my/joined`) | 카드가 「참여 종료」 탭으로 옮겨 간다. 완료가 곧 완주라 「완주」 배지와 「완주를 축하합니다!」 출석 점수판이 붙는다. 배포 때 `V75` 가 지난 스터디를 한꺼번에 바꾸므로 이 화면도 한꺼번에 바뀐다 | `MyStudyQueryService.relation` 의 `COMPLETED` ([my-studies](../my-studies/spec.md)) |
| 회원 탈퇴 운영 알림의 스터디 목록 | 든다. 완료해도 디스코드 스터디 role 이 남기 때문이다(캡틴이 직접 회수한다) | `AccountDeletionService` ([ops-alerts](../ops-alerts/spec.md)) |

끝난 스터디는 신청을 받지 않는다(목록 · 상세 `canApply = false`, 신청 제출은 위 표처럼 `409` 또는 `404`). 완료로 `ACTIVE` 가 줄면 정원이 다시 비고, 신청서 없는 완료 행이 신청으로 되살아나기 때문이다 ([study-application](../study-application/spec.md) 신청 제출 1).

### 기획 결정 (2026-12-05, 12-06 개정)

(→ [share 12-05](../../docs/share/2026-12-05-study-end-and-participant-completion.md))

| 질문 | 결정 | 코드 |
|---|---|---|
| 일반 스터디는 어떻게 끝나나 | 종료(`ENDED`)는 자동이다 — 백오피스에서 넣은 종료일이 지나면 끝난다. 운영 종료(`CLOSED`)는 수동이다 — 백오피스 스터디 상세의 「운영 종료」 버튼으로 끝낸다. 종료(`ENDED`)된 최신 기수만 누를 수 있다. 종료일 입력 칸과 버튼은 2026-12-06 에 생겼다 (ZAPP #195 · #196) | `Study.endIfDue` · `Study.closeBlockedReason` |
| 운영 종료(`CLOSED`)도 완료인가 | 아니다. 참여 상태는 스터디가 `ENDED` 로 바뀔 때만 완료로 바뀐다 | `findStudyIdsToComplete` · 전환 서비스 2 |
| 쉬는 중(`PAUSED`)도 넘기나 | 넘겼다가 2026-12-06 에 `PAUSED` 를 없앴다. 남은 행은 `V76` 이 바꾼다 (ZAPP #200) | `StudyParticipant.COMPLETABLE_STATUSES` · `V76` |
| 디스코드 스터디 role 을 회수하나 | 회수하지 않는다. 캡틴이 직접 회수하는 지금 방식을 유지한다 | — |
| 완료한 네비게이터가 출석을 고치나 | 일단 허용한다 | `StudyCaptainGuard.NAVIGATOR_STATUSES` |
| 누가 완주인가 | 완료가 곧 완주다. 결석 때문에 완주로 보면 안 되는 사람은 캡틴이 끝나기 전에 참여 중단으로 처리한다 (2026-12-06 개정, 12-05 에는 일반 스터디만 결석 0회였다) | `MyStudyQueryService.relation` · `findHistoriesByAccountIds` |

[POL-0002](../../01-planning/_registry/policies/POL-0002-study-status.md) 도 같은 규칙으로 고쳤다 (2026-12-06) — 종료일이 지나면 `ENDED` 로 저장하고, `START_AT` 은 상태를 바꾸지 않는다.

### 테스트

- 단위 `StudyParticipantTest`: `ACTIVE` 만 `COMPLETED` 로 바뀌고 `LEFT_AT` 은 비어 있다. `WITHDRAWN` · `DELETED` · `COMPLETED` 는 그대로이고 false
- 단위 `StudyTest.endIfDue`: 종료일이 지난 `OPEN` · `ONGOING` 만 `ENDED` 가 된다. 종료일 전 · 종료일 없음 · `DRAFT` · `CLOSED` · 이미 `ENDED` 는 그대로
- 통합 `StudyParticipantCompletionIntegrationTest`: 종료일이 지난 스터디가 `ENDED` 로 저장되고 `ACTIVE` 만 바뀌며 행마다 이벤트 1건(행위자 없음) · 나머지 상태 0건 · 두 번째 실행 0건 · `ENDED` 는 종료일 없이도 넘어감 · `CLOSED` 는 종료일이 지나도 후보가 아니고 그대로 · 명부가 빈 스터디도 `ENDED` 로 저장 · 끝나지 않은 스터디 · `DRAFT` · 없는 스터디 0건 · 잠근 뒤 다시 판정
- `StudyParticipantCompletionSchedulerTest`: 한 스터디가 실패해도 다음 후보를 처리한다
- MySQL `PausedParticipantMigrationIntegrationTest`: `V76` 이 끝난 스터디(`ENDED` · 종료일이 지난 `OPEN` · `ONGOING`)의 `PAUSED` 는 `COMPLETED`, 나머지(종료일 전 · 종료일 없음 · `CLOSED` · `DRAFT`)는 `ACTIVE` 로 바꾸고 다른 상태 · `LEFT_AT` · `UPDATED_AT` 은 그대로 둔다. `PAUSED` 행이 없으면 아무것도 바꾸지 않는다. `UPDATE … JOIN` · `UTC_TIMESTAMP` 때문에 H2 로는 돌지 않아, 빈 MySQL 을 `MIGRATION_TEST_DB_URL` 로 줄 때만 돈다. 테스트가 그 DB 를 비우므로 DB 이름이 `_migration_test` 로 끝나지 않으면 바로 실패한다
- 통합 `CompletedParticipantReadPathIntegrationTest`: 완료한 크루가 일정 · 출석부 · 회고 상태를 본다(200) · 완료한 네비게이터가 일정 편집 권한(`canEdit`)을 지키고 출석을 저장한다(회차 자체는 끝난 스터디라 409 — [회차 스펙 결정 15](../study-meeting/spec.md#끝난-스터디--종료일)) · 참여를 중단한 사람은 끝난 스터디의 일정도 여전히 403 · 완료자는 발표자 후보에 없고 발표 신청은 끝난 스터디라 409 · 완료한 네비게이터의 참여 중단은 409 · 백오피스 명단과 인원 · 목록 인원과 인원 정렬 · 모집 판정은 `ACTIVE` 만
- `StudyApplicationSubmissionIntegrationTest.rejectsEndedStudy` · `StudyTest.canApply_endedStudy`: 끝난 스터디는 신청할 수 없다
- `AdminStudyQueryIntegrationTest.recruitmentMatchesDomain`: 백오피스 `RECRUITING` 필터가 `END_AT` 이 지난 `OPEN` 을 엔티티 판정처럼 모집 마감으로 본다
- `AccountDeletionIntegrationTest`: 완료 행도 탈퇴 운영 알림의 스터디 목록에 든다
- 프런트: core-front `AttendanceTabContent.test.tsx`(완료 행 일괄 변경 · 참여 중단 잠금) · 백오피스 `ParticipantsTab.test.tsx`(반 카드 인원 · 완료 행 잠금)

## 퍼널·계측

해당 없음 — 참여 중단 · 완료에 분석 이벤트가 없다. 완료의 `study_participant.completed` 는 서버 안의 도메인 이벤트이고 Amplitude · GA4 로 보내지 않는다. 크루가 신청을 취소하는 `My Application Cancelled` 와는 다른 흐름이다.

## 미확정

- 이 PR 밖에서 할 일 — 세은님이 ZAPP 이슈로 만들어 #193 에 잇는다 (2026-12-05)
  - ~~백오피스에 「운영 종료」 버튼 추가~~ → 됨 (ZAPP #196, [study 스펙 「운영 종료」](../study/spec.md#스터디-운영-종료)). 종료일 입력 칸도 됐다 (ZAPP #195)
  - ~~미팅 등록 시 종료일 검사. 지금은 종료일보다 늦은 회차도 만들 수 있다~~ → 됨 (ZAPP #197, [회차 스펙 결정 15](../study-meeting/spec.md#끝난-스터디--종료일))
  - ~~끝난 스터디의 남은 회차 수정 막기. 아래 「알려진 한계」의 `400` 도 이걸로 사라진다~~ → 됨 (ZAPP #198, 같은 결정 15)
  - ~~종료일 늦추기는 진행 중인 스터디에서만 허용~~ 됐다 (ZAPP #199) — 끝난 스터디는 종료일을 바꿀 수 없어(`409 STUDY_ENDED`) 완료 행을 `ACTIVE` 로 되돌릴 일이 생기지 않는다 ([study 스펙 「종료일」](../study/spec.md#종료일-2026-12-06-zapp-195--199))
  - ~~`PAUSED` 제거 (스펙 · ERD · 코드)~~ → 됨 (ZAPP #200, [`V76`](#남은-쉬는-중-행--v76))
- ~~[NEEDS CLARIFICATION] `ENDED` 를 거치지 않고 `CLOSED` 가 된 스터디의 명부 — 명부가 `ACTIVE` 로 남는다. 끝난 스터디라 참여 중단도 `409` 로 막혀서, 내 스터디에서 「참여 중」으로 보이고 디스코드 연결 해제와 백오피스 「참여 중」 집계에 계속 걸린다. 「운영 종료」 버튼을 만들 때 함께 정한다~~ → 해소 (2026-12-06, ZAPP #196). **앞으로는 생기지 않는다**: 「운영 종료」 버튼은 종료(`ENDED`)로 저장된 기수만 닫고, 닫기 전에 같은 트랜잭션에서 완료 전환을 한 번 돌린다. 그래서 새로 생기는 `CLOSED` 는 늘 명부가 완료된 뒤다. **옛 데이터는 따로 고치지 않는다**: 2026-12-06 stage 의 `CLOSED` 스터디 72개는 모두 명부가 없었다. 운영(prod) 데이터는 확인하지 못했다. 명부가 `ACTIVE` 로 남은 옛 `CLOSED` 가 있으면 이 PR 밖에서 손으로 정리한다
- [NEEDS CLARIFICATION] 끝난 뒤에 완주를 거두는 방법 — 종료일이 지나면 참여 중단이 막히고 완료 행은 반 · 역할도 고칠 수 없어서, 결석을 늦게 알아챈 사람을 완주에서 뺄 길이 없다. 지금은 캡틴이 종료일 전에 처리하는 운영 규칙으로만 막는다
- ~~알려진 한계: 끝난 스터디에서 아직 오지 않은 회차를 고치며 발표자 칸을 같이 보내면, 완료한 발표자가 진행 중 명부에 없어 `400` 이 난다. 끝난 뒤에 남은 회차는 드물어서 그대로 둔다~~ → 끝난 스터디는 회차 수정을 명부를 보기 전에 409 `STUDY_ENDED` 로 막아 이 `400` 이 나지 않는다 (2026-12-06, [회차 스펙 결정 15](../study-meeting/spec.md#끝난-스터디--종료일))

- [NEEDS CLARIFICATION] 중단당한 사람에게 알림(메일 · 디스코드 DM)을 보낼지. 지금은 보내지 않는다 — 네비게이터가 디스코드에서 말한다
- 디스코드 채널 권한 회수 — `study_participant.withdrawn` 이벤트를 디스코드 쪽 구독자가 받아 스터디 role 을 뗀다 (DSC-09). 중단된 사람이 네비게이터면 navigator role 도 맞춘다. 링크(`discordChannelUrl`)는 `WITHDRAWN` 이면 감춘다 ([my-studies](../my-studies/spec.md) `relation = WITHDRAWN`)
- [NEEDS CLARIFICATION] 잘못 중단한 행을 되살리는 길 — 사용자 사이트에는 없다. 백오피스에 둘지 미정
