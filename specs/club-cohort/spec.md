# club-cohort API Spec

> ERD: [STUDY_PROGRAM](../../docs/erd/STUDY_PROGRAM.md) · [STUDY](../../docs/erd/STUDY.md) · [STUDY_PARTICIPANT](../../docs/erd/STUDY_PARTICIPANT.md) · [STUDY_MEETING](../../docs/erd/STUDY_MEETING.md) — 바뀌는 컬럼은 아래 「데이터」
> 정책: [POL-0012 클럽](../../01-planning/_registry/policies/POL-0012-club-cohort.md) · [POL-0001](../../01-planning/_registry/policies/POL-0001-roles.md)
> 생성일: 2026-11-24 · 갱신: 2026-11-29 — **구글 시트를 대신하는 만큼으로 줄였다** (R1 = 얼리버드). 클럽 API · 스케줄러(자동 초안 · 공개 · 이어서 참여) · 지난 기수 · 새 테이블을 뺐다
> 상태: 스펙작성중
>
> Story PRD:
> - [캡틴은 기존 스터디를 재등록할 수 있다(기수제). (ST-021)](../../01-planning/stories/captain-reregister-cohort/PRD.md) — 다음 달 기수 만들기 · 이어서 참여
> - [캡틴은 클럽 기수의 월간 출석부를 입력할 수 있다. (ST-043)](../../01-planning/stories/captain-club-monthly-attendance/PRD.md)
> - [크루는 클럽 기수의 출석 판을 볼 수 있다. (ST-044)](../../01-planning/stories/crew-my-club/PRD.md)

클럽(`STUDY_PROGRAM.STUDY_KIND = CLUB`)의 기수는 **달 하나인 스터디**다. 새로 만드는 것은 「다음 달 기수 만들기」 API 하나다.
출석은 **기존 출석 API 를 그대로** 쓴다 — 클럽 기수는 날마다 회차 하나라 출석부의 열이 곧 날짜다(구글 시트와 같은 모양). 새 테이블이 없다.
시각은 따로 적지 않으면 한국 시간(KST)이다.

## 엔드포인트 목록

디스코드 출석은 지금이 진행 기간에 든 기수에 찍는다 — 지난달 기수의 `END_AT` 이 지나지 않았고 이번 달 기수가 시작 전이면 지난달 기수다.

| Method | Path | 설명 | 인증 | 상태 |
|--------|------|------|------|------|
| POST | /api/admin/studies/{studyId}/next-cohort | 다음 달 기수 만들기 — 복사 · 이어서 참여 · 미공개. **클럽 기수를 이어서 만드는 유일한 API** | O (ADMIN) | 스펙작성중 |
| POST | /api/admin/studies | 스터디 등록 — `studyProgramId`(기존 클럽의 새 기수)를 받지 않는다. 새 클럽의 첫 기수만 만든다. 클럽이면 날마다 회차도 만든다(아래 「날마다 회차」, 구현완료) | O (ADMIN) | 구현완료 ([study](../study/spec.md) AC-7) |
| GET | /api/admin/studies/club-period | 새 클럽 첫 기수의 기본 기간 — `{startDate, endDate}` (작성 시각 KST 다음 달). 등록 폼이 채우고 캡틴이 고칠 수 있다 | O (ADMIN) | 구현완료 |
| GET | /api/admin/studies/{studyId}/next-cohort | 다음 달 기수 날짜 미리보기 — `{startDate, endDate, recruitDeadlineDate}`. 클럽이 아니면 400, 없으면 404 | O (ADMIN) | 구현완료 |
| POST | /api/admin/studies/{studyId}/publish | 모집 시작 — 기존 공개 그대로 | O (ADMIN) | 구현완료 |
| GET · POST | /api/admin/studies/{studyId}/attendances | 캡틴 출석부 — 기존 출석 (클럽 차이는 아래) | O (ADMIN) | 구현완료 · `undoWithdrawals[]` 추가 |
| GET | /api/me/studies/{studyId}/attendances | 크루 출석 판 — 기존 출석 명부 조회. 클럽 기수는 멤버 전원 · 보기만 | O (그 기수 참여자) | 구현완료 · 클럽 차이 |
| POST | /api/me/studies/{studyId}/attendances | 사용자 사이트 출석 저장 — 기존 출석 (클럽 차이는 아래) | O (캡틴 · 그 반 네비게이터) | 구현완료 · `undoWithdrawals[]` 추가 |

상태: `스펙작성중` → `스펙확정` → `구현중` → `구현완료`

---

## 데이터

| 대상 | 변경 | 비고 |
|---|---|---|
| `STUDY.COHORT_MONTH` | DATE NULL 추가 · `UNIQUE(PROGRAM_ID, COHORT_MONTH)` | 클럽 기수의 달(1일). 스터디는 NULL. 같은 달 기수가 둘 생기지 않게 막는다. 클럽 등록 · 시작일 수정 때 시작일의 달로 채운다(같은 달 기수가 있으면 409). 다음 기수는 시작일의 달이 이번 기수의 달과 같으면 그다음 달로 채운다(아래 「처리」 2). 그래서 시작일의 달보다 뒤일 수 있다 — 화면은 `cohortMonth` 를 읽고 시작일로 다시 계산하지 않는다. V80 이 이미 있는 기수를 채운다 — 시작일이 없거나 같은 클럽 · 같은 달 기수가 둘 이상이면 비워 둔다 |
| `STUDY_PARTICIPANT.CARRIED_FROM_ID` | BIGINT NULL 추가 | 이어서 참여로 만든 행의 이전 기수 참여 ID. 재참여율을 이것으로 센다 |
| 신청 폼 질문 `showInRoster` | `STUDY.APPLICATION_FORM` JSON 의 질문마다 boolean (새 칼럼 없음 · 없으면 false) | 폼에 **2개까지** — 3개 이상이면 저장 400. **장문형(`TEXTAREA`)은 고를 수 없다** — `true` 면 저장 400. 이 규칙 전에 저장된 장문형 선택은 캡틴이 폼을 다시 저장할 때까지 출석부에 그대로 보인다. 고른 질문의 답을 클럽 기수 출석부 응답의 `rosterAnswers`(폼 질문 순서대로) 로 준다(얼리버드 목표 시간). 다음 달 기수가 폼과 함께 복사한다. 화면: 운영 콘솔 신청 폼 탭의 「출석부 표시」 체크박스(클럽 기수만) · 신청 창의 공개 안내 · 출석부 닉네임 옆 열(질문마다 한 열, 열 이름 = 질문 제목) |
| 이어서 참여의 신청 답 | 이전 기수 신청 답을 **스냅샷(질문 문구 · 답 · `showInRoster`)** 으로 복사. 클럽은 `availableDays` 와 `scheduleAgreed` 를 이월하지 않는다 | 질문 ID 로 짝짓지 않는다 — 다음 기수 폼이 바뀌어도 답이 남는다. 새 기수 행의 `FORM_ANSWER` 는 `availableDays` 를 빈 배열로 두고 `scheduleAgreed` 키를 뺀다(클럽은 두 값을 저장하지 않는다, [POL-0012](../../01-planning/_registry/policies/POL-0012-club-cohort.md)). 다른 답과 이전 기수 행은 그대로다 |
| `STUDY_MEETING` | 클럽 기수는 날마다 1행 · `SCHEDULED_AT` = 그 날 0시(KST) | 회차는 「그 달의 몇째 날」을 가리키는 칸이다. 하루를 세는 기준은 스터디 규칙 글에 적는다. 만드는 때는 아래 「날마다 회차」 |

## 날마다 회차 — 기수를 만들 때 함께 만든다

2026-12-13 결정 ([#613 논의](https://github.com/StudyClub-PlusPlus/studyclub-engineering/pull/613#issuecomment-7667318919)). 출석 판의 칸은 회차마다 하나라, 회차가 없으면 판에 칸이 없다.

- 클럽 기수는 **시작일~마지막 진행일, 날마다 회차 하나**를 갖는다. 기본 기간은 그 달 첫 월요일 ~ 다음 달 첫 월요일 전날이다(`ClubPeriod`, POL-0012). 별도 테이블(`CLUB_CHECKIN`)은 두지 않는다 — [POL-0012](../../01-planning/_registry/policies/POL-0012-club-cohort.md) 「R1 에서 하지 않는 것」
- 만드는 곳은 두 군데이고 같은 처리를 부른다
  - 클럽의 첫 기수 — `POST /api/admin/studies` 로 클럽 기수를 등록할 때 (기본 반에)
  - 다음 기수 — `POST /api/admin/studies/{studyId}/next-cohort` (아래 「처리」 2)
- **출석 행을 미리 넣지 않는다.** 스터디는 회차를 만들 때와 반을 옮길 때 명부 전원에게 `ABSENT` 를 미리 넣는데, 클럽 기수는 넣지 않는다. 캡틴이 디스코드 인증을 보고 나중에 몰아서 입력하므로, 아직 입력하지 않은 날은 「기록 없음」이다 — 미리 넣으면 입력 전의 날이 모두 결석으로 보이고 출석률이 떨어진다
- 날짜는 KST 로 본 `START_AT` 부터 `END_AT` 바로 앞 날까지다. 시작일과 종료일은 둘 다 필수다(등록 · 수정, 2026-12-23). 종료일 없는 옛 클럽은 없으므로 별도 처리를 새로 만들지 않는다(소유자 결정 2026-12-23). 코드에 남은 대체 처리(현재 동작): `END_AT` 이 없는 기수만 시작한 달의 말일까지로 보고, 다음 기수 만들기는 400 이다. `START_AT` 이 없으면 만들지 않는다. 구현: `StudyMeeting.clubDaily` — 다음 기수 만들기도 이것을 부른다. 시작일·종료일을 고치면 빠진 날을 더하고, 기간 밖 날은 출석 기록이 없을 때만 지운다
- **시작 전 날** — 시작일보다 앞선 날의 회차(시작일을 늦췄는데 기록이 남았거나, 1일부터 만든 옛 기수)는 「시작 전 날」이다 (`StudyMeeting.isBeforeCohortStart`)
  - 출석률에서 뺀다 — 출석부 · 기수 출석률 요약 · 내 스터디 모두
  - 출석 저장은 400 `INVALID_INPUT` — 지우기(`status: null`)는 받는다
  - 출석부 응답의 회차마다 `beforeStart: true` — 화면은 그 칸의 입력을 막는다(색으로 구분하지는 않는다)
- **시작일을 고칠 때** (2026-12-13) — 같은 달 안에서 날만 바꾸거나 시작일을 기수 달(`COHORT_MONTH`) 안으로 옮기면 새 기간에 맞춘다(빠진 날은 더하고, 기간 밖 날은 출석 기록이 없을 때만 지운다). 달이 바뀌거나 시작일을 처음 넣으면:
  - 기수 시작 전(지금 < 기존 `START_AT`, 또는 `START_AT` 이 없었음)이면 기본 반의 회차를 지우고 새 달로 다시 만든다. 클럽의 시작일은 지울 수 없다 — 400 `INVALID_INPUT` (`startAt: 클럽은 진행 시작일을 비울 수 없습니다.`). 시작일이 필수가 아니던 때의 빈 기수만 `START_AT` 이 없을 수 있다
  - 기수가 이미 시작했으면 400 `INVALID_INPUT` (`startAt: 시작한 클럽 기수는 다른 달로 옮길 수 없습니다.`) — 출석이 쌓인 회차를 옮길 수 없다
  - 종료일만 고쳐도 새 기간에 맞춘다(위와 같은 규칙)
- 클럽 기수에 회차를 추가할 때(회차 추가 API)와 반을 옮길 때도 출석 행을 넣지 않는다
- 클럽 회차는 회차 상태 판정(`MISSED`) · 결석 알림 · 회차 시작 전 알림에서 뺀다. 2026-12-13 현재 셋 다 구현되지 않았다 — 만들 때 클럽 회차를 뺀다
- 이미 만들어진 클럽 기수(stage 등)에는 `START_AT` 달의 1일~말일 중 회차가 없는 날만 채워 넣는다 — Flyway `V79__club_cohort_daily_meetings`. 여러 번 돌려도 중복이 생기지 않는다. stage 는 Flyway 가 꺼져 있어 손으로 한 번 돌린다

## 기수 상태 — 날짜로 바뀐다 (매일 0시)

- 클럽 기수는 네비게이터 첫 미팅 등록 · 종료 처리를 기다리지 않는다
- `START_AT`: 진행 중이 된다. 저장된 상태는 `OPEN` 그대로이고, 진행 중은 `START_AT` 경과로 읽는다 ([study-meeting](../study-meeting/spec.md) 결정 5)
- 마지막 진행일 다음 날 0시: 기수를 `ENDED` 로 저장하고 참여자 `ACTIVE` 를 `COMPLETED` 로 바꾼다
  - 참여자 전환은 **스터디와 같은 공통 전환**이 맡는다 ([study-participant 「완료」](../study-participant/spec.md#완료-completed), 2026-12-05). `END_AT` 이 지나면 1분 안에 기수를 `ENDED` 로 저장하고, 같은 트랜잭션에서 명부의 `ACTIVE` 행을 `COMPLETED` 로 바꾸며 행마다 `study_participant.completed` 를 낸다. 클럽 전용 배치를 따로 두지 않는다
  - 그래서 클럽 기수의 **`END_AT` 은 마지막 진행일 다음 날 0시(KST)** 여야 한다
  - 기수를 `ENDED` 로 저장하는 일도 이 공통 전환이 한다 (2026-12-05). 그래서 기수 상태를 바꾸는 클럽 전용 배치(ST-021)는 따로 두지 않아도 된다
- 클럽 기수에는 `CLOSED` 전이가 없다 — 디스코드 채널을 다음 기수가 이어 쓴다

---

## 다음 달 기수 만들기

- **Method**: POST · **Path**: `/api/admin/studies/{studyId}/next-cohort`
- `studyId` 는 이번 기수. 클럽 기수(`STUDY_KIND = CLUB`)가 아니면 400
- 버튼을 열지는 백오피스 상세(`GET /api/admin/studies/{studyId}`)의 `canCreateNextCohort` 다 — 진행 중인 클럽 기수이고 다음 달 기수가 없을 때 true ([study 스펙](../study/spec.md)). 사이트 상세는 늘 false

### Request Body

```json
{
  "capacity": 20
}
```

| 필드 | 타입 | 필수 | 설명 |
|---|---|---|---|
| `capacity` | Integer | X | 다음 기수 정원. 없으면 제한 없음. 1 이상 · 이어서 참여할 사람 수(이번 기수 `ACTIVE` · `COMPLETED`) 이상 |

이어서 참여할 사람은 고르지 않는다 — 이번 기수의 `ACTIVE` · `COMPLETED` 참여자 전원이다. 이번 기수가 끝나면(`END_AT` 경과) `ACTIVE` 가 1분 안에 `COMPLETED` 로 넘어간다. 버튼은 진행 중인 기수에만 열리지만([PRD](../../01-planning/stories/captain-reregister-cohort/PRD.md)), 대화상자를 연 채 `END_AT` 이 지나거나 API 를 바로 부르면 끝난 기수에서 만들어진다. 둘을 함께 세야 이때도 같은 사람이 넘어간다 (2026-12-05). 참여 중단(`WITHDRAWN`) · 탈퇴(`DELETED`)는 넘어가지 않는다. 넣지 않을 사람은 만들기 전에 출석 API 의 `withdrawals[]` 로 참여 중단한다. 끝난 기수에서는 참여 중단이 `409 STUDY_ENDED` 이므로, 끝난 뒤에 만들었으면 다음 기수에서 중단한다.

### 처리 — 한 트랜잭션

1. 이번 기수에 `END_AT` 이 없으면 400 `INVALID_INPUT` (`endAt: …`). 같은 프로그램에 다음 기수 달의 기수가 있으면 409. **다음 기수 달**은 새 시작일이 속한 달이고, 종료일을 앞당겨 그 달이 이번 기수의 달과 같아지면 이번 기수의 다음 달이다
2. `STUDY`(`STATUS = DRAFT`, 제목은 프로그램 제목 그대로, `START_AT` 은 이번 기수 마지막 진행일 다음 날 0시, `END_AT` 은 다음 기수 달의 다음 달 첫 월요일 0시(`ClubPeriod.startingOn`), `COHORT_MONTH` 는 다음 기수 달. 예: 3/1~3/20 다음은 3/21 시작 · 4월 기수 · 5/2 까지, 위 「기수 상태」) · `STUDY_RECRUITMENT`(`RECRUIT_DEADLINE_AT` 새 기수 시작 전날 23:59, `START_AT` NULL, `CAPACITY`) · 기본 반 · 날마다 회차
3. 이번 기수의 소개 · 상세 설명 · 카테고리 · 디스코드 채널 · 드라이브 · 신청 폼(`showInRoster` 포함)을 복사한다
4. 이번 기수의 `ACTIVE` · `COMPLETED` 참여자마다 다음 기수 `STUDY_PARTICIPANT`(`ACTIVE`, 기본 반, `CARRIED_FROM_ID`) — 신청 답 스냅샷 복사

### Response

- 201 — `Location: /api/admin/studies/{newStudyId}` · `{ "studyId": 131, "carried": 11 }`
- 400 — 클럽 기수가 아님 · 정원 오류
- 409 CONFLICT — 다음 달 기수가 이미 있다

### 만든 뒤

- 공개는 기존 `publish` 다. 공개 조건은 [POL-0003](../../01-planning/_registry/policies/POL-0003-study-fields.md)
- 디스코드 연결(`STUDY_DISCORD_LINK`)은 새로 만들지 않는다. 연결이 프로그램에 걸려 있어 새 기수도 같은 카테고리 · 역할을 쓴다.
  새 기수에 들어온 사람은 그 역할을 받고, 역할은 프로그램의 어느 기수에도 참여 중이 아닐 때만 뗀다. 디스코드 출석은 진행 기간에 그날이 든 기수에 찍힌다
  ([discord-study-link](../discord-study-link/spec.md) 「프로그램 단위 연결」, 2026-12-15)
- 만든 뒤 이번 기수에서 참여 중단한 사람은 다음 기수에 남는다 — 캡틴이 다음 기수 신청자 탭에서 뺀다 (기존 참여 중단)
- 이어서 참여한 사람은 다음 기수의 참여자다 — 신청하려 하면 기존 「이미 참여 중」 검사(409)에 걸린다. `GET /api/studies/{studyId}/applications/me` 가 참여 중으로 답하므로 화면은 「신청 완료」로 보인다

---

## 출석 — 기존 출석 API 의 클럽 차이

[attendance](../attendance/spec.md) 그대로이고 아래만 다르다.

- 클럽 기수의 회차는 날마다 하나라 출석부의 열이 곧 날짜다. 응답에 회차 `date`(KST 날짜 — 기본 반은 시간대가 비어 있다)와 `beforeStart`(시작 전 날, 위 「날마다 회차」)를 함께 준다. 일반 스터디는 `date: null` · `beforeStart: false`
- 참여자 줄에 `rosterAnswers`(「출석부 표시」 질문 2개까지의 답 — 폼 질문 순서대로, 답이 없으면 그 자리는 null · 고른 질문이 없으면 빈 목록)를 더한다
- 허용 값 · 출석률은 스터디와 같다 — `PRESENT` · `LATE` · `ABSENT` · `EXCUSED`, 출석률 산식 그대로. 킥오프 회차가 없다
- 출석 행이 없는 날은 「기록 없음」이다 — 출석률의 센 날에 들지 않는다(POL-0012). `status: null` 은 행을 지워 「기록 없음」으로 되돌린다. 오늘 뒤에 미리 낸 휴가를 취소할 때도 같다 — `ABSENT` 로 바꾸지 않는다 (2026-12-13)
- **기수가 시작하기 전에는 출석을 받지 않는다** — 지금이 `START_AT` 보다 앞이거나 `START_AT` 이 없으면 값을 보내면 400. 미리 내는 휴가도 기수가 시작한 뒤부터다. 시작 전에 달을 옮기면 회차를 다시 만드는데, 그때 지울 출석이 생기지 않게 한다 (2026-12-13). 지우기(`status: null`)는 받는다
- 시작 전 날의 회차는 값을 받지 않는다 — 400. 지우기(`status: null`)는 받는다
- 디스코드 출석도 같은 날을 막는다 — 기수 시작 전이거나 시작 전 날 회차면 찍지 않고 그 반을 `noMeeting[]` 으로 돌린다 ([discord-attendance](../discord-attendance/spec.md) 「클럽 기수」)
- 오늘(KST) 뒤의 회차는 휴가(`EXCUSED`)만 받는다 — 다른 값이면 400 (2026-12-06, 미리 내는 휴가). 참여 중단 뒤의 회차면 값과 상관없이 400
- 끝난 기수도 `updates[]` 를 받는다. `withdrawals[]` 는 진행 중 기수만 — 끝난 기수면 `409 STUDY_ENDED`
- **`undoWithdrawals[]` (새로)** — 참여 중단 취소할 명부 행 ID. `WITHDRAWN → ACTIVE` · `LEFT_AT` 비움. 진행 중 기수만(끝난 기수면 `409 STUDY_ENDED` — `withdrawals[]` · 회차 변경과 같은 코드) · 대상이 `WITHDRAWN` 이 아니거나 다른 기수의 명부 행이면 400 · 클럽 기수가 아니면 400 · 권한은 담당 캡틴만이다. 사용자 사이트 · 백오피스 두 경로 모두 같고, 사이트의 `withdrawals[]` 와 달리 네비게이터 · 담당이 아닌 캡틴은 403
- 클럽 회차는 회차 상태 판정(`MISSED`) · 결석 알림 · 회차 시작 전 알림에서 뺀다 (위 「날마다 회차」)
- **크루 조회**(`GET /api/me/studies/{studyId}/attendances`) — 클럽 기수는 분반이 하나라 그 기수 참여자 전원이 멤버 전원의 줄을 본다. 쓰기 API 는 크루에게 열지 않는다(기존 그대로 — 네비게이터가 없다)

---

## 퍼널·계측

- 퍼널 단계: 재방문 — 클럽 재참여율(`CARRIED_FROM_ID` 가 있는 참여 ÷ 이전 기수 참여)
- 추가 이벤트 없음
