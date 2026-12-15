# STUDY_PARTICIPANT — 명부

반에 소속된 사람. 신청 제출 시 기본 반으로 생기고, 출석·마이페이지·완주율의 기준이 된다.
"운영자가 수동으로 옮기거나 복사하는 단계"를 없애는 테이블 — 제출 = 명부 편입.

## 컬럼

| 컬럼 | 타입 | NULL | 설명 |
|---|---|---|---|
| ID | BIGINT PK | N | |
| ACCOUNT_ID | BIGINT FK → ACCOUNT | N | |
| STUDY_CLASS_ID | BIGINT FK → STUDY_CLASS | N | 반. 반 이동 = 이 값 변경 + [STUDY_PARTICIPANT_GROUP_MOVE](./STUDY_PARTICIPANT_GROUP_MOVE.md) 한 줄 (→ [share 11-19](../share/2026-11-19-group-move-log.md)) |
| STUDY_COHORT_ID | BIGINT FK → STUDY_COHORT | N | 비정규화 — "이 사람이 몇 기 멤버였는가" 조회용 (STUDY_CLASS_ID 로 도출 가능). 반 이동 시에도 같은 기수 안이면 불변 |
| STATUS | VARCHAR(20) | N | 아래 |
| PARTICIPANT_ROLE | VARCHAR(20) | N | 아래 |
| JOINED_AT | DATETIME | N | 편입 시각 |
| LEFT_AT | DATETIME | Y | 참여가 끝난 시각. `WITHDRAWN`·`DELETED` 일 때만 값이 있다(`COMPLETED` 는 비어 있다). 출석률 집계가 이 시각까지의 회차만 분모에 넣는다(2026-10-01) |
| CARRIED_FROM_ID | BIGINT | Y | **이어서 참여** — 다음 달 클럽 기수로 넘어온 행이면 이전 기수 참여 행의 ID. 같은 테이블이지만 다른 기수라 외래키 없이 둔다. 다른 행은 NULL. 클럽 재참여율을 이것으로 센다. V80 ([club-cohort](../../specs/club-cohort/spec.md#다음-달-기수-만들기)) |

## 관계
- N : 1 [ACCOUNT](./ACCOUNT.md), [STUDY_CLASS](./STUDY_CLASS.md)
- 출처: [STUDY_APPLICATION](./STUDY_APPLICATION.md) 제출. 담당 캡틴도 신청으로만 들어온다

## 상태 — STATUS

| 값 | 뜻 |
|---|---|
| `ACTIVE` | 참여 중. 기본값 |
| `WITHDRAWN` | 참여 중단 — 하차 · 제명을 가르지 않는다. 삭제 대신 이 상태. `LEFT_AT` 에 중단 시각. 네비게이터 · 담당 캡틴이 출석부에서 중단시킬 수 있다 ([참여 중단 스펙](../../specs/study-participant/spec.md)) |
| `COMPLETED` | 완료 — 스터디가 종료될 때까지 참여를 중단하지 않고 남은 사람. 스터디가 종료(`ENDED`)될 때 `ACTIVE` 행이 넘어온다. 종료일(`END_AT`)이 지나면 1분 간격 스케줄러가 스터디를 `ENDED` 로 저장하고, 같은 트랜잭션에서 행마다 엔티티 메서드로 바꾸며 `study_participant.completed` 를 낸다. 운영 종료(`CLOSED`)는 넘기지 않는다. `LEFT_AT` 은 비워 둔다. 배포 전에 이미 끝난 스터디는 `V75` 가 이벤트 없이 한 번에 바꿨다. 완료가 곧 완주다. 결석 때문에 완주로 보면 안 되는 사람은 네비게이터 · 담당 캡틴이 끝나기 전에 참여 중단으로 처리한다 ([완료와 완주](../../specs/study-participant/spec.md#완료와-완주), 2026-12-06) |
| `DELETED` | 회원 탈퇴로 사라진 행. 삭제 대신 이 상태 — 행을 지우면 STUDY_ATTENDANCE(ACCOUNT_ID 로만 연결, FK 없음)가 출석률 집계에서 통째로 빠지기 때문([user-leave spec](../../specs/user-leave/spec.md)). `LEFT_AT` 에 탈퇴 시각. ACCOUNT_ID 는 그대로 둔다 — 참조할 ACCOUNT 행 자체가 없어져 더는 사람으로 되짚을 수 없다 |

> 쉬는 중(`PAUSED`)은 2026-12-06 에 없앴다. 그 상태로 바꾸는 기능이 없었고, 회차 하나의 부재는 출석의 휴가(`EXCUSED`)로 적는다. 남은 행은 `V76` 이 끝난 스터디면 `COMPLETED`, 아니면 `ACTIVE` 로 바꿨다.

```mermaid
stateDiagram-v2
  [*] --> ACTIVE : 신청 제출
  ACTIVE --> WITHDRAWN : 하차
  ACTIVE --> COMPLETED : 스터디 종료 (스케줄러)
  ACTIVE --> DELETED : 회원 탈퇴
  COMPLETED --> DELETED : 회원 탈퇴
  WITHDRAWN --> DELETED : 회원 탈퇴
  WITHDRAWN --> [*]
  COMPLETED --> [*]
  DELETED --> [*]
```

## 상태 — PARTICIPANT_ROLE

스터디 안에서의 역할. 시스템 권한(ACCOUNT.SYSTEM_ROLE)과 별개.

> 캡틴 값은 두지 않는다. 스터디를 만든 **담당 캡틴**이 참여하려면 신청하고, 그러면 이 테이블에 크루와 같은 `MEMBER` 행이 생긴다. 「담당 캡틴인가」는 이 테이블이 아니라 `STUDY.OWNER_CAPTAIN_ID` 로 판정한다 ([POL-0001](../../01-planning/_registry/policies/POL-0001-roles.md), 2026-11-16 — 그전엔 `CREATED_BY`).

| 값 | 뜻 |
|---|---|
| `MEMBER` | 기본 |
| `LEADER` | 반장(네비게이터). 회차 시작·출석 체크·수정 권한 (디스코드 명령어) |

> 부반장(`CO_LEADER`)은 두지 않는다 ([POL-0001](../../01-planning/_registry/policies/POL-0001-roles.md)). 2026-10-09 V35 가 남아 있던 행을 `LEADER` 로 올리고 enum 에서 지웠다.

## 제약
- `UNIQUE(ACCOUNT_ID, STUDY_CLASS_ID)`
- 같은 기수의 다른 반에 동시 소속 금지는 앱 레벨 (`STUDY_COHORT_ID` 는 비정규화 컬럼이라 DB 제약 대상이 아님)

## 미확정
- ~~반 이동 이력을 남길지~~ → 별도 표 [STUDY_PARTICIPANT_GROUP_MOVE](./STUDY_PARTICIPANT_GROUP_MOVE.md) 에 남긴다 (2026-11-19, → [share 11-19](../share/2026-11-19-group-move-log.md))
- 운영 `MEMO` — 표 설계에 있음. (`LEFT_AT` 은 2026-10-01 회원 탈퇴 작업으로 DELETED 구현 완료; WITHDRAWN 은 `StudyParticipant.markWithdrawn()` 로 2026-10-05 구현 완료)
