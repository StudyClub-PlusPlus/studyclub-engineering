# 명부 · 출석 API Spec

> 웹 알림 연동 예정([POL-0013](../../01-planning/_registry/policies/POL-0013-web-notification.md) `N13`): 담당자의 사용자 사이트·백오피스 수동 저장으로 실제 출결 값이 바뀐 본인에게만 단문 1종으로 알린다(킥오프·기록 없음 입력·결과 간 변경 포함). 디스코드 자동 출석·기본 결석 유지·기록 해제(미체크)·시간 경과·동일 값 재저장·저장 실패는 제외한다. 기존 출결 입력·일괄 변경·저장 계약을 유지하며 결석 재확인·확정 버튼·동일 값 전송·`RECORDED_AT` 추가는 N13 선행 조건이 아니다. [결정](../../docs/share/2026-12-04-attendance-change-notifications.md).

> ERD: [STUDY_ATTENDANCE](../../docs/erd/STUDY_ATTENDANCE.md) · [STUDY_MEETING](../../docs/erd/STUDY_MEETING.md) · [STUDY_PARTICIPANT](../../docs/erd/STUDY_PARTICIPANT.md)
> Story PRD: [출석명부](../../01-planning/stories/captain-view-attendance-roster/PRD.md) · [네비게이터 출석 수정](../../01-planning/stories/navigator-edit-attendance/PRD.md) · [크루 출석 기록](../../01-planning/stories/crew-view-attendance-record/PRD.md) · [대시보드 출석률](../../01-planning/stories/console-dashboard/PRD.md)
> 갱신: 2026-11-16 — 담당 캡틴 판정을 `STUDY.CREATED_BY` 에서 `STUDY.OWNER_CAPTAIN_ID` 로 ([share 11-16](../../docs/share/2026-11-16-owner-captain-assignable.md)). 처음 값은 만든 캡틴, 백오피스 신청자 탭에서 바꾼다
> 생성일: 2026-09-15
> 갱신: 2026-11-19 — 반 이동을 반영했다. **개인 출석률은 있었던 반의 구간을 모두 합산**하고 **반 평균은 그 반 구간만** 센다. 명부 조회에 `groupMoves` · `movedOut` · 가져온 칸(`recordedGroupName` · `otherGroupAttendances`)을 더한다 — 새 반 출석부가 옛 반 기록을 회차 번호로 맞춰 보여 주고, 옛 반 출석부에는 옮겨 간 사람 줄을 참여 중단처럼 남긴다. 이동 정보는 네비게이터 · 캡틴에게만 준다 ([share 11-19](../../docs/share/2026-11-19-group-move-log.md)). 상태: 이 부분은 구현 전
> 상태: 스펙확정
> 갱신: 2026-10-23 — 백오피스 경로 조회에 통합 테스트를 붙여 구현완료. 백오피스 저장도 `withdrawals[]` 를 받는다 — 담당 캡틴이 크루 · 네비게이터를 중단 (2026-10-23 기획 결정)
> 갱신: 2026-12-11 — 킥오프 출석을 반 출석부에서 적는다. 명부 조회는 킥오프 회차를 칸 맨 앞에 더하고(출석률 · 회차 수에서는 뺀다), 출석 저장은 그 스터디 킥오프 반의 회차를 받는다 — V78 로 킥오프가 별도 반이 된 뒤 「회차가 서로 다른 분반」 400 으로 막혀 있었다
> 갱신: 2026-11-16 — 스터디 출석률 요약(`GET /api/admin/studies/{studyId}/attendances/summary`) 추가. 백오피스 스터디 상세 위 요약 카드의 「출석률」이 이 값을 그린다 — 운영자가 매일 보는 숫자라 탭을 열지 않아도 보이게 둔다

## 엔드포인트 목록

| Method | Path | 설명 | 인증 | 상태 |
|--------|------|------|------|------|
| GET | /api/me/studies/{studyId}/attendances | 출석 명부 조회 | O (그 분반 참여자·네비게이터·캡틴) | 구현완료 |
| POST | /api/me/studies/{studyId}/attendances | 출석 생성/수정 (upsert) | O (네비게이터 — 그 분반 LEADER) | 구현완료 |
| GET | /api/admin/studies/{studyId}/attendances | 출석 명부 조회 | O (캡틴) | 구현완료 |
| POST | /api/admin/studies/{studyId}/attendances | 출석 생성/수정 (upsert) · 참여 중단 | O (캡틴 — 중단은 담당 캡틴만) | 구현완료 |
| GET | /api/admin/studies/{studyId}/attendances/summary | 스터디 출석률 요약 (모든 반) | O (캡틴) | 구현완료 |

> 이번 스코프는 명부 화면을 띄우는 데 필요한 **조회 1개 + 생성 1개** API만 다룬다. 세션 취소, 휴가 신청·승인, 정정 이력 조회 등 나머지 CRUD는 별도 스펙.
> `[OPEN]` = 캡틴 확정 전 제안 기본값 / 팀 확인 필요.

관객별로 경로가 나뉜다. 크루·네비게이터용 `/api/me`, 캡틴 전용 백오피스는 `/api/admin`. 명부 화면은 따로 미팅 목록을 부르지 않는다 — 미팅 목록도 GET 응답 안의 `meetings[]`로 함께 내려간다. 회차를 관리(추가·수정·삭제)하는 화면의 목록은 [`GET /api/studies/{studyId}/meetings`](../study-meeting/spec.md)다.

### 관련 데이터 모델

> 전체 스키마는 [`docs/erd/`](../../docs/erd/README.md).

```
STUDY {
  id: long, program_id: long, title
}

STUDY_GROUP {
  id: long, study_id: long
  // STUDY_MEETING / STUDY_PARTICIPANT 모두 study가 아닌 group에 귀속.
  // study 단위 조회는 이 테이블을 경유해서 JOIN한다.
}

STUDY_MEETING {
  id: long, study_group_id: long, scheduled_at, start_at, end_at
}

STUDY_PARTICIPANT {
  id: long, account_id: long, study_group_id: long, study_id: long (비정규화),
  joined_at, left_at (WITHDRAWN·DELETED 일 때만),
  status: 'ACTIVE' | 'WITHDRAWN' | 'COMPLETED' | 'DELETED'
}

STUDY_ATTENDANCE {
  id: long, study_meeting_id: long, account_id: long (FK → ACCOUNT),
  study_id: long (비정규화), study_group_id: long (비정규화),
  status: 'PRESENT' | 'LATE' | 'ABSENT' | 'EXCUSED'
}
```

- `UNIQUE(study_meeting_id, account_id)`.
- `status='EXCUSED'`는 이 스코프에서는 POST 호출로 직접 세팅된다 (LeaveRequest 연동 없음).

---

## 출석 명부 조회

### 기본 정보

- **Method**: GET
- **Path**: `/api/me/studies/{studyId}/attendances` (크루·네비게이터·캡틴) / `/api/admin/studies/{studyId}/attendances` (캡틴 전용)
- **인증**: 필요 (Bearer) — `/api/me`: 그 스터디의 참여자(`ACTIVE` · `COMPLETED` — 끝난 스터디의 완료자도 본다, 2026-12-05. 크루 · 다른 반 네비게이터 포함, 조회만 — 2026-11-29 부터 같은 스터디의 다른 반도 본다) · 그 분반 네비게이터 · 캡틴. 이 스터디 명부에 없으면 403. `/api/admin`: 캡틴(SYSTEM_ROLE=ADMIN)만. 참여자 이름(`displayName`)과 디스코드 서버 별명(`discordNickname`)을 내린다 — 이메일·디스코드 계정 ID 는 내리지 않는다 (share D6)
- **설명**: 지정한 그룹의 명부(모든 회차 × 해당 그룹 참가자)를 기본으로 반환. `meetingId` 쿼리 파라미터로 특정 회차 하나만 필터링 가능 — 응답 구조는 동일, 내용만 좁아짐

### Path Parameters

| 이름 | 타입 | 설명 |
|------|------|------|
| studyId | Long | 스터디 ID |

### Query Parameters

| 이름 | 타입 | 필수 | 설명 |
|------|------|------|------|
| studyGroupId | Long | **Y** | 조회할 그룹 ID. 존재하지 않으면 404. studyId 소속이 아니면 400 |
| meetingId | Long | N | 특정 회차 하나만 필터링. 해당 그룹 소속(조회 로직 4-1 의 킥오프 회차 포함)이 아니거나 존재하지 않으면 404 |
| includeWithdrawn | Boolean | N | `false`(기본값)이면 ACTIVE · COMPLETED(완료) 참여자. `true`이면 WITHDRAWN·DELETED 포함 전체 |

### Request Body

없음

### 조회 로직 — 그룹 스코프 스티칭

단일 SQL JOIN으로 안 풀리는 이유: 출석률 계산에 "참가자 합류일 이전 미팅 제외" 같은 조건부 로직이 들어가서 애플리케이션 레이어에서 한 번 더 필터링이 필요하다. 각 테이블을 따로 조회하고, 합치는 것과 산식 계산은 서비스 레이어에서 한다.

```
1. STUDY                     WHERE id = studyId
                             → 404 if not found. 헤더 정보(title) 제공

2. STUDY_GROUP               WHERE id = studyGroupId
                             → 404 if not found. group.study_id ≠ studyId → 400

3. STUDY_PARTICIPANT         WHERE study_group_id = studyGroupId
                             includeWithdrawn=false → STATUS IN ('ACTIVE', 'COMPLETED') (WITHDRAWN·DELETED 제외)
                               - 완료(COMPLETED)는 끝난 스터디의 출석부가 비지 않게 넣는다 (2026-12-05, study-participant 「완료」)
                             includeWithdrawn=true  → 전체 (모든 상태 포함)
                             → 해당 그룹 참가자 목록. joined_at / status 포함
                             participantCount 는 필터 무관하게 항상 전체 수(모든 상태)

3-1. STUDY_PARTICIPANT_GROUP_MOVE  (보는 사람이 그 반 네비게이터 · 캡틴일 때만 — 크루면 건너뛴다)
                             WHERE participant_id IN (3의 id 목록)        → 줄마다 groupMoves[]
                             includeWithdrawn=true 이면 추가로
                             WHERE from_group_id = studyGroupId           → 옮겨 간 사람 줄 (movedOut)
                               - 지금 이 반에 있는 사람(3에 이미 있음)은 더하지 않는다 — 한 사람은 한 줄
                               - 여러 번 나갔으면 가장 늦은 이동 하나만
                               - participantCount 에는 세지 않는다 — 지금 이 반 명부가 아니다

3-2. 가져온 칸 (3-1 과 같은 조건 — 네비게이터 · 캡틴만)
                             이동 기록이 있는 지금 줄마다, 그 사람이 **다른 반에 있던 구간**의 회차와 출석 행을 읽는다
                             (STUDY_MEETING WHERE study_group_id IN (옛 반들) · STUDY_ATTENDANCE WHERE account_id = 그 사람)
                             - 옛 반 회차의 번호(MeetingSchedule.numbersOf — 킥오프 0, 정규 1부터)와 같은 번호의 이 반 회차 칸에 놓는다
                               → attendances[].status · recordedGroupName = 옛 반 이름(이동 기록의 그때 값)
                             - 이 반 칸에 이 반 기록이 이미 있으면 이 반 기록을 둔다 (A → B → A 처럼 돌아온 경우)
                             - 이 반에 같은 번호 회차가 없거나 위 이유로 놓지 못한 기록은 otherGroupAttendances[] 로 준다
                             - 출석 행은 옮기지도 복사하지도 않는다 — 화면에만 가져온다

4. STUDY_MEETING             WHERE study_group_id = studyGroupId ORDER BY scheduled_at
                             → 해당 그룹 미팅 목록 (출석률 · totalMeetings 는 이 목록만 센다)
4-1. 킥오프                  이 반이 킥오프 반이 아니면, 그 스터디 킥오프 반(GROUP_TYPE = KICKOFF)의 SCHEDULED_AT 순 첫 회차를
                             4의 맨 앞에 더한다 (2026-12-11). 크루는 킥오프 반에 없으므로 자기 반 출석부에서 킥오프 출석을 보고 적는다.
                             칸 · 출석 값에만 쓰고 출석률에서는 뺀다 (study-meeting 스펙 결정 11)

5. meetingId 파라미터가 있으면 4 · 4-1 의 목록에 속하는지 확인 → 없으면 404

6. STUDY_ATTENDANCE          WHERE study_meeting_id IN (4 · 4-1 의 id 목록)
                             → 출석 값. (study_meeting_id, account_id)로 매핑

7. 서비스 레이어:
   - 3 × 4 매트릭스 생성, 6의 값으로 셀 채움 (없으면 status=null)
   - 참가자별 attendanceRate 계산 (출석률 산식 절 참고) — meetingId 필터 여부와 무관하게 항상 그룹 전체 기준
     개인(attendanceRate) = 그 사람이 있었던 **모든 반의 구간 합산** — 지금 줄 · 옮겨 간 줄 모두. 가져온 칸이 보이든 말든 같은 값
     그룹 평균(avgAttendanceRate) = 이 반의 **구간만** — 지금 줄은 「이 반에 들어온 시각 ~ 상한」, 옮겨 간 줄은 「그 전 들어온 시각 ~ 이동 시각」. 가져온 칸은 넣지 않는다
   - 그룹 평균(가중평균) 계산 — 역시 그룹 전체 기준

8. meetingId 쿼리 파라미터가 있으면, 7까지 다 계산한 뒤 마지막에
   meetings[]와 각 참가자의 attendances[]를 그 미팅 하나로 필터링한다.
   필터는 응답을 "잘라내는" 것이지, 계산 자체를 줄이지 않는다.
```

### Response — 200

응답 구조는 `meetingId` 필터 유무와 무관하게 항상 동일하다 — 필터가 있으면 `meetings`와 각 참가자의 `attendances`가 원소 1개짜리 배열이 될 뿐, 필드 자체가 없어지거나 형태가 바뀌지 않는다.

```json
{
  "study": {
    "id": 1,
    "title": "System Design Interview Study",
    "participantCount": 7,
    "totalMeetings": 6,
    "avgAttendanceRate": 0.82
  },
  "meetings": [
    { "id": 1, "scheduledAt": "2026-09-21T20:00:00+09:00" }
  ],
  "participants": [
    {
      "participantId": 10,
      "displayName": "수아",
      "discordNickname": "수아/SWE/서울",
      "attendances": [
        { "meetingId": 1, "status": "PRESENT" },
        { "meetingId": 2, "status": "LATE" }
      ],
      "attendanceRate": 0.75
    }
  ]
}
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| study.id | Long | N | 스터디 ID | STUDY.ID |
| study.title | String | N | 스터디 제목 | STUDY.TITLE |
| study.participantCount | Int | N | 해당 그룹 참가자 수 | 계산: STUDY_PARTICIPANT count (그룹 스코프) |
| study.totalMeetings | Int | N | 해당 그룹 회차 수. 킥오프는 세지 않는다. 클럽 기수의 시작 전 날도 세지 않는다 — 출석률 분모와 같은 기준 (2026-12-13) | 계산: STUDY_MEETING count (그룹 스코프) |
| study.avgAttendanceRate | Double | Y | 그룹 가중평균. 분모 0이면 null | 계산: 출석률 산식 참고 |
| meetings[].id | Long | N | 미팅 ID. 킥오프가 있으면 맨 앞이 킥오프 회차다(조회 로직 4-1) | STUDY_MEETING.ID |
| meetings[].scheduledAt | String | N | 예정 시각 (ISO 8601) | STUDY_MEETING.SCHEDULED_AT |
| meetings[].type | String | N | `KICKOFF` · `REGULAR`. 킥오프 반(`GROUP_TYPE = KICKOFF`) 소속 회차면 `KICKOFF` — 화면은 이 값으로 킥오프 칸을 그리고 미리보기 출석률에서 뺀다 (2026-12-11, core-front `features/attendance/AttendanceTabContent.tsx`. 이 값이 없는 옛 응답만 회차 목록과 시각을 맞춰 판정한다) | 계산: STUDY_GROUP.GROUP_TYPE |
| meetings[].date | String | Y | 클럽 기수 전용 — 회차의 KST 날짜 `YYYY-MM-DD`. 일반 스터디는 null ([club-cohort](../club-cohort/spec.md) 「출석」) | 계산: STUDY_MEETING.SCHEDULED_AT |
| meetings[].beforeStart | Boolean | N | 클럽 기수의 시작 전 날이면 true — 화면은 그 칸의 입력을 막는다, 출석률에서 빠지고 저장은 400. 일반 스터디는 항상 false (2026-12-13, ZAPP #232) | 계산: STUDY.START_AT |
| participants[].participantId | Long | N | | STUDY_PARTICIPANT.ID |
| participants[].displayName | String | N | 사이트 닉네임 | ACCOUNT.NICKNAME |
| participants[].discordNickname | String | Y | 디스코드 서버 별명. 연동 안 했거나 회원 탈퇴면 null (share D6). `/api/me` 명단은 참여를 중단한 사람의 값도 null (참여 중 · 완주만 보임, 2026-12-24). `/api/admin` 명단은 중단자도 내려줌 | ACCOUNT.DISCORD_NICKNAME |
| participants[].participantRole | String | N | `LEADER` · `MEMBER`. 스터디 일정 출석부의 이름 옆 역할 칩(네비게이터) | STUDY_PARTICIPANT.PARTICIPANT_ROLE |
| participants[].captain | Boolean | N | 그 스터디의 담당 캡틴이면 true — 이름 옆 「캡틴」 칩. 다른 캡틴(ADMIN)이 참여했으면 false(크루) | 계산: `Study.isOwnedBy(ACCOUNT_ID)` — `STUDY.OWNER_CAPTAIN_ID = ACCOUNT_ID` |
| participants[].participantStatus | String | N | `ACTIVE` · `WITHDRAWN` · `COMPLETED` · `DELETED`. `WITHDRAWN`·`DELETED` 행은 `includeWithdrawn=true`일 때만 응답에 포함된다. 화면은 흐린 이름 + 칩, 맨 아래 줄 | STUDY_PARTICIPANT.STATUS |
| participants[].leftAt | String | Y | 떠난 시각(UTC). 이 뒤 회차 칸은 「—」. 화면은 하차·제명을 가르지 않고 「참여 중단」 칩 | STUDY_PARTICIPANT.LEFT_AT |
| participants[].groupMoves | Array | Y | 이 사람의 반 이동 기록, 오래된 순. 이동이 없으면 `[]`. **보는 사람이 크루면 null** — 네비게이터 · 캡틴만 본다 (share 11-19). 화면은 이름 옆 「A반에서 이동 · 11/10」 (가장 늦은 이동), 누르면 전체 | STUDY_PARTICIPANT_GROUP_MOVE |
| participants[].groupMoves[].fromGroupName | String | Y | 옛 반 이름 — 옮긴 그때 값이다. 반을 지웠거나 이름을 바꿔도 그대로. 반이 없던(미배정) 사람이면 null | FROM_GROUP_NAME |
| participants[].groupMoves[].toGroupName | String | Y | 새 반 이름 (그때 값) | TO_GROUP_NAME |
| participants[].groupMoves[].movedAt | String | N | 옮긴 시각(UTC) | MOVED_AT |
| participants[].movedOut | Object | Y | 이 반에서 **다른 반으로 옮겨 간** 사람 줄이면 값이 있다. 지금 이 반 사람이면 null. `includeWithdrawn=true` 이고 보는 사람이 네비게이터 · 캡틴일 때만 이런 줄이 온다. 화면은 참여 중단 줄처럼 흐린 이름 + 「B반으로 이동」 칩, 맨 아래 줄. 이동 뒤 회차 칸은 「—」 | STUDY_PARTICIPANT_GROUP_MOVE |
| participants[].movedOut.toGroupName | String | Y | 옮겨 간 반 이름 (그때 값) | TO_GROUP_NAME |
| participants[].movedOut.movedAt | String | N | 옮긴 시각(UTC). 이 반 출석률의 상한 | MOVED_AT |
| participants[].attendances[].meetingId | Long | N | | STUDY_MEETING.ID |
| participants[].attendances[].status | String | Y | `PRESENT \| LATE \| ABSENT \| EXCUSED \| null`. null = 미입력 | STUDY_ATTENDANCE.STATUS |
| participants[].attendances[].recordedGroupName | String | Y | 이 칸이 **다른 반에서 가져온 기록**이면 그 반 이름(옮긴 그때 값). 이 반 기록이면 null. 화면은 칸에 「A반」 표시 · 흐리게 · 고칠 수 없게. 보는 사람이 크루면 늘 null 이고 가져온 칸도 오지 않는다 (그 칸은 null 상태) | STUDY_PARTICIPANT_GROUP_MOVE.FROM_GROUP_NAME |
| participants[].otherGroupAttendances | Array | Y | 가져왔지만 이 반에 같은 번호 회차가 없어 칸에 놓지 못한 기록. 없으면 `[]`, 크루가 보면 null. 화면은 줄 맨 앞 「A반 기록」 묶음 | 3-2 |
| participants[].otherGroupAttendances[].groupName | String | N | 기록한 반 이름 (그때 값) | FROM_GROUP_NAME |
| participants[].otherGroupAttendances[].meetingNumber | Int | N | 그 반에서의 회차 번호 (킥오프 0) | 계산 |
| participants[].otherGroupAttendances[].scheduledAt | String | N | 그 회차 예정 시각 | STUDY_MEETING.SCHEDULED_AT |
| participants[].otherGroupAttendances[].status | String | N | 출석 값 | STUDY_ATTENDANCE.STATUS |
| participants[].attendanceRate | Double | Y | 개인 누적 출석률 — 반을 옮겼으면 **있었던 반 모두 합산**(가져온 칸 포함). 분모 0이면 null → 화면은 "–" 표시. 옮겨 온 크루면 화면은 「A반 포함」 보조 표시 (크루가 보면 숫자만) | 계산: 출석률 산식 참고 |

- 모든 status 값은 대문자로 내려간다. 서버 파싱은 대소문자 무관하게 처리한다.

### 출석률 산식

```
개인 출석률(participant) =
  분모 = 0이면 null ("–")
  else Σ(가중치) / checked_meetings

가중치: PRESENT=1.0, LATE=0.5, ABSENT=0
checked_meetings = countable_meetings 중 출석 행이 PRESENT · LATE · ABSENT 인 회차
                   // 휴가(EXCUSED)는 분모에서 뺀다 · 출석 행이 없는 회차(미체크)도 세지 않는다
// 반별 구간 — 그 반(G)에 있던 동안 (2026-11-19, STUDY_PARTICIPANT_GROUP_MOVE)
지금 반의 줄:
  lower_bound = max(participant.joined_at, G 로 들어온 가장 늦은 이동의 moved_at)   // 이동 기록이 없으면 joined_at
  upper_bound = participant.status IN ('ACTIVE', 'COMPLETED') ? now() : participant.left_at
옮겨 간 줄 (G 에서 나간 이동 하나):
  lower_bound = 그 이동 직전에 G 로 들어온 이동의 moved_at, 없으면 participant.joined_at
                (joined_at 이 이동보다 늦으면 — 재신청이 옮겼다 — 하한 없음)
  upper_bound = min(그 이동의 moved_at, 명부 행 상한)                           // 참여 중단처럼 이동 시각에 끊는다
countable_meetings = G 의 미팅 중
  G.group_type = 'REGULAR'           // 킥오프 반(GROUP_TYPE = KICKOFF) 회차는 출석만 남기고 출석률에서 뺀다 (study-meeting 스펙 결정 11)
  AND scheduled_at <= upper_bound
  AND scheduled_at >= lower_bound
  AND NOT 클럽 기수의 시작 전 날      // START_AT 의 KST 날짜보다 앞선 날 — 명부 · 요약 · 내 스터디 모두 뺀다 (2026-12-13, club-cohort 「날마다 회차」)

스터디 평균 = 분모 0인 참가자는 제외하고 Σ(이 반 구간 분자) / Σ(이 반 구간 분모)   // 가중평균. 반을 옮긴 적 없으면 개인 분자 · 분모와 같다
```

`upper_bound` 가 `left_at`([user-leave spec](../user-leave/spec.md) "WITHDRAWN·DELETED")인 경우
`left_at` 이 없으면(하차 시각을 모르는 과거 데이터) `countable_meetings` 는 항상 0 — 안전하게 전체
제외한다. WITHDRAWN 의 `left_at` 은 `StudyParticipant.markWithdrawn(withdrawnAt)` 이 채우며,
DELETED 는 `markDeletedDueToAccountDeletion(deletedAt)` 이 채운다. **하차·회원 탈퇴 이전 회차의 출석·결석은 그대로 집계에 남고, 이후 회차는 결석(0점)이 아니라
분모에서 아예 제외된다** — 하차 이후까지 결석으로 깔면 "하차"와 "결석"이라는 서로 다른 사실이 같은
숫자로 섞인다(2026-10-01, 회원 탈퇴 구현 중 수정).

반 이동 (2026-11-19): 반별 구간은 옛 반에서는 **참여 중단처럼** 이동 시각에 끊고, 새 반에서는 **들어온 시각부터**다. 숫자마다 구간을 다르게 모은다 — 한 회차를 두 번 세지 않는다.

| 숫자 | 모으는 구간 |
|---|---|
| 개인 출석률 — 명부 `attendanceRate` · [내 스터디](../my-studies/spec.md) `attendanceRate` · 완주 점수판 | 그 사람의 **모든 구간 합산** |
| 반 평균 — 명부 `avgAttendanceRate` | 그 반의 구간만 (가져온 칸 빼고) |
| [스터디 출석률 요약](#스터디-출석률-요약) · [대시보드](../dashboard/spec.md) | 구간마다 그 반에서 — 결과는 모든 구간 합산과 같다 |

검증(이동): A반 1~5회 5/5 후 6회차에 B반으로, B반 6~10회 3/5 → 개인 8/10 = 80% · A반 평균 몫 5/5 · B반 평균 몫 3/5 · 스터디 전체 몫 8/10.
이동 기록이 생기기 전에 옮긴 사람은 기록이 없어 지금처럼 `joined_at` 부터 지금 반에서 센다.

검증: 수아(출석·지각) = (1+0.5)/2 = 75%, 시우(출석만) = 1/1 = 100%, 하린(출석·휴가·결석) = 1/2 = 50%, 휴가만 = null(「–」).

> 2026-10-24 — 출석명부 PRD 3-4 에 맞췄다: 분모는 체크된 회차뿐, 휴가는 분모에서 뺀다. 전에는 휴가를 출석(1.0)으로, 출석 행이 없는 회차를 결석(0)으로 셌다. 화면 미리보기(core-front · 백오피스)와 대시보드가 같은 식을 쓴다 (`AttendanceRateCalculator`).
추가 검증(하차): 10회차 중 1~3회 출석 후 하차 → upper_bound=3회차 → 3/3=100%. 1~5회 중 3회 출석 후
하차 → 3/5=60%. (하차 이후 회차를 결석으로 깔면 3/10=30%가 되어 결석과 하차가 섞인다.)

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 404 | NOT_FOUND | 존재하지 않는 studyId |
| 404 | NOT_FOUND | 존재하지 않는 studyGroupId |
| 400 | INVALID_INPUT | studyGroupId가 해당 studyId 소속이 아님 |
| 404 | NOT_FOUND | meetingId가 해당 그룹 소속이 아니거나 존재하지 않음 |
| 400 | — | includeWithdrawn에 Boolean 외 값 → Spring 타입 바인딩 실패로 자동 처리 |

미팅이 하나도 없으면 200, `meetings: []`, `participants[].attendances: []`, `study.avgAttendanceRate: null`.

---

## 스터디 출석률 요약

### 기본 정보

- **Method**: GET
- **Path**: `/api/admin/studies/{studyId}/attendances/summary`
- **인증**: 필요 (Bearer) — 캡틴(SYSTEM_ROLE=ADMIN)만
- **설명**: 스터디의 **모든 반**을 합친 출석률 하나. 백오피스 스터디 상세 위 요약 카드(진행 일정 · 참석자 · 출석률)의 「출석률」이 이 값을 그린다. 반을 고르지 않는다 — 반별 숫자는 출석 탭(명부 `study.avgAttendanceRate`)에서 본다.

### Path Parameters

| 이름 | 타입 | 설명 |
|------|------|------|
| studyId | Long | 스터디 ID |

### 조회 로직

```
1. STUDY             WHERE id = studyId                 → 404 if not found
2. STUDY_GROUP       WHERE study_id = studyId           → 반 ID 목록
3. STUDY_MEETING     WHERE study_group_id IN (2)         → 반별 회차
4. STUDY_PARTICIPANT WHERE study_id = studyId           → 모든 상태 (하차·탈퇴도 떠나기 전 기록은 센다)
5. STUDY_ATTENDANCE  WHERE study_meeting_id IN (3)
6. 참가자마다 **반별 구간**마다 그 반의 회차를 넘겨 AttendanceRateCalculator.components() → 분자·분모
   - 지금 반 구간 + 옮겨 나간 반 구간 (STUDY_PARTICIPANT_GROUP_MOVE WHERE study_id = studyId) — 지운 반의 구간은 회차가 없어 0
   - 반이 없는 구간(미배정)은 건너뛴다
7. attendanceRate = Σ분자 / Σ분모 (분모 0인 참가자 제외 · 가중평균). Σ분모 = 0 이면 null
```

반별 평균을 다시 평균하지 않는다 — 크루 수가 다른 반이 같은 무게로 섞인다. 산식은 [출석률 산식](#출석률-산식)과 같다: 킥오프 · 휴가 · 미체크 회차는 빼고, 하차한 사람은 떠난 뒤 회차를 뺀다.
명부 `avgAttendanceRate` 는 `includeWithdrawn=false` 면 ACTIVE · COMPLETED 만 세지만, 요약은 늘 모든 상태를 센다 — 하차한 크루가 남긴 결석이 사라지면 숫자가 실제보다 좋아 보인다.

### Response — 200

```json
{ "attendanceRate": 0.82 }
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| attendanceRate | Double | Y | 스터디 전체 가중평균 (0 ~ 1). 체크된 회차가 없으면 null → 화면 「-」. 화면은 정수 `%` | 계산: 위 조회 로직 |

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 404 | NOT_FOUND | 존재하지 않는 studyId |
| 403 | FORBIDDEN | 캡틴이 아님 |

반 · 회차 · 출석이 없으면 200, `attendanceRate: null`.

---

## 출석 생성/수정 (upsert)

### 기본 정보

- **Method**: POST
- **Path**: `/api/admin/studies/{studyId}/attendances`
- **인증**: 필요 — 캡틴(SYSTEM_ROLE=ADMIN)
- **설명**: 스터디 안에서 하나 이상의 미팅 × 참가자 조합에 대해 출석 상태를 한 번에 기록. 여러 회차에 걸친 정정 + 신규 입력이 한 요청에 섞여도 됨. row가 없으면 INSERT, 있으면 UPDATE.

### Path Parameters

| 이름 | 타입 | 설명 |
|------|------|------|
| studyId | Long | 스터디 ID |

### Query Parameters

없음

### Request Body

```json
{
  "studyGroupId": 1,
  "updates": [
    { "meetingId": 1, "participantId": 20, "status": "PRESENT" },
    { "meetingId": 1, "participantId": 10, "status": "PRESENT" },
    { "meetingId": 2, "participantId": 30, "status": "PRESENT" }
  ]
}
```

| 필드 | 타입 | 필수 | 검증 |
|------|------|------|------|
| studyGroupId | Long | Y | 출석을 기록할 분반 ID. 존재하지 않으면 404. studyId 소속이 아니면 400. updates의 모든 meetingId는 이 분반 소속이거나 **그 스터디 킥오프 반의 회차**여야 함 (2026-12-11 — 크루는 킥오프 반에 없어 자기 반 출석부에서 킥오프 출석을 적는다. 출석 행의 `STUDY_GROUP_ID` 는 크루의 반) |
| updates | array | Y | 1개 이상. 빈 배열 → 400. **`withdrawals` 가 있으면 빈 배열이어도 된다** (두 경로 모두) |
| updates[].meetingId | Long | Y | studyId에 속한 StudyMeeting.id여야 함 → 아니면 400 |
| updates[].participantId | Long | Y | studyId에 속한 StudyParticipant.id여야 함 → 아니면 400 |
| updates[].status | String | **nullable** | `PRESENT \| LATE \| ABSENT \| EXCUSED` 또는 **`null`**. `null` = 해당 출석 행 삭제(미체크 되돌리기). 허용값 외 문자열 → 400 |
| updates[] 내 (meetingId, participantId) 중복 | — | — | 금지 → 400 |

> **`withdrawals[]` (2026-10-20 구현)** — 사용자 사이트 경로(`/api/me/…`)는 요청에 `withdrawals[]`(참여 중단할 명부 행 ID)를 받아, 출석부 「저장」 한 번에 출석과 참여 중단을 같은 트랜잭션으로 반영한다. 「`updates` 빈 배열 → 400」은 「`updates` · `withdrawals` 가 모두 비면 400」이 된다. `withdrawals` 를 보내지 않는 호출은 지금과 같다. ~~백오피스 경로(`/api/admin/…`)는 `withdrawals` 가 오면 400.~~ → **바뀜 (2026-10-23 기획 결정)**: 백오피스 경로도 `withdrawals[]` 를 받는다. 중단은 **담당 캡틴**만, 대상은 크루 · 네비게이터. `withdrawals` 없이 출석만 고치는 것은 지금처럼 캡틴 누구나. 필드 · 권한 · 대상 제한은 [참여 중단 스펙](../study-participant/spec.md).

### Response — 204 No Content

응답 바디 없음.

### 서버 동작

각 `updates[]` 항목마다:

1. `participantId`로 `account_id`를 조회한다.
2. `updates[].status` 가 **`null`** 이면 `(study_meeting_id, account_id)` 행을 **DELETE** 한다 — 미체크 상태로 되돌리기. 행이 없으면 no-op.
3. `status` 가 non-null 이면 `(study_meeting_id, account_id)` 에 `INSERT ... ON DUPLICATE KEY UPDATE STATUS` 한 문장으로 쓴다 — 없으면 생성, 있으면 status 만 교체.
4. 배치 전체를 하나의 트랜잭션으로 묶음 (all-or-nothing).
5. **가져온 칸은 받지 않는다** (2026-11-19) — 반 이동 기록이 있는 사람의, 이 반에 들어온 시각보다 앞선 회차 칸이면 400 `INVALID_INPUT`. 그 칸에는 옛 반 기록이 보이고, 고치려면 옛 반 출석부에서 고친다. 이동 기록이 없는 사람에게는 지금 규칙 그대로다

> 갱신: 2026-10-02 — 「기존 row 조회 → 있으면 update, 없으면 insert」 를 한 문장 upsert 로 바꿨다. 조회와 저장을 나누면 MySQL REPEATABLE READ 에서 조회가 트랜잭션 스냅샷을 읽어, 그 사이 다른 요청(디스코드 출석·다른 upsert)이 만든 행을 못 보고 다시 INSERT 하다 unique 위반 → 500 이 났다. 한 문장이면 DB 가 최신 행으로 판정해 충돌 자체가 없다 (디스코드 출석 `markPresent` 와 같은 방식). 회차 삭제와의 경합은 [회차 스펙 「잠금」](../study-meeting/spec.md#잠금).

### 동시성

last-write-wins, 낙관적 잠금 없음. 같은 칸을 동시에 고치면 나중 요청의 값이 남는다. unique 위반은 한 문장 upsert 라 생기지 않는다. `[OPEN]` — 필요시 버전 체크 추가.

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 400 | INVALID_INPUT | `updates` 와 `withdrawals` 가 모두 빈 배열 |
| 403 | FORBIDDEN | 캡틴(SYSTEM_ROLE=ADMIN)이 아님 · `withdrawals` 가 있는데 담당 캡틴이 아님 |
| 404 | NOT_FOUND | 존재하지 않는 studyId |
| 400 | INVALID_INPUT | updates[].meetingId가 스터디 소속 아니거나 존재하지 않음 |
| 400 | INVALID_INPUT | updates[].meetingId가 이 분반 · 킥오프 반 밖의 회차 (「회차가 서로 다른 분반이거나 studyGroupId와 일치하지 않습니다.」) |
| 400 | INVALID_INPUT | updates[].participantId가 스터디 소속 아님 |
| 400 | INVALID_INPUT | updates[].status 허용값 외 |
| 400 | INVALID_INPUT | updates[] 내 (meetingId, participantId) 중복 |
| 400 | INVALID_INPUT | 클럽 기수 규칙 — 기수가 시작하기 전(지금 < `START_AT` 또는 `START_AT` 없음)에 non-null 값(「기수가 시작하기 전에는 출석을 저장할 수 없습니다.」) · 시작 전 날에 non-null 값(「기수 시작 전 날에는 출석을 저장할 수 없습니다.」) · 참여 중단 뒤의 회차 · 오늘 뒤 회차에 `EXCUSED` 외 값. `status: null` 은 시작 전 날에도 받는다 ([club-cohort](../club-cohort/spec.md) 「출석」) |

### 킥오프 출석 (2026-12-11)

- 크루는 킥오프 반에 없으므로 **자기 반 출석부에서** 킥오프 출석을 적는다. 이 반 회차와 킥오프 회차를 한 요청에 섞어도 된다. 다른 일반 반의 회차는 지금처럼 400
- 출석 행의 `STUDY_GROUP_ID` 는 크루의 반이다. **반을 옮겨도 킥오프 행은 처음 적은 반에 남는다 (의도)** — 반 이동은 옛 반의 시작 전 회차 행만 지우고, 킥오프 행은 옮기지 않는다. 그래서 개강 전에 킥오프 출석을 적은 크루를 다른 반으로 옮기면 옛 반은 「출석 기록 있음」으로 지울 수 없다 ([반 삭제](../study-group/spec.md))
- 출석률 · `totalMeetings` 에는 넣지 않는다 ([출석률 산식](#출석률-산식))
- 잠금: 요청한 반의 회차 → (킥오프를 함께 적을 때만) 킥오프 반의 회차. 디스코드 출석도 일반 반들 → 킥오프 반 순서다
- **알려진 한계** — 저장은 킥오프 반의 회차를 모두 받지만, 명부 조회 · 회차 목록은 `SCHEDULED_AT` 순 첫 회차만 킥오프로 보인다. V78 이 반마다 있던 킥오프를 한 반에 모은 스터디(운영 1건)는 둘째 이후 킥오프의 옛 출석이 출석부에 보이지 않는다. 화면은 첫 회차만 보내므로 새 기록은 생기지 않는다. 받아들이기로 했다 (2026-12-11)

### 미확정

- `[OPEN]` 버전 체크(낙관적 잠금) 필요 여부

---

## 출석 생성/수정 (upsert) — 사용자 사이트 (네비게이터)

> **변경 예정 (2026-12-28, 스펙작성중)**: 사용자 사이트 출석 저장은 그 반 네비게이터와 **담당 캡틴**이 한다. 지금 구현의 가드는 ADMIN 이면 누구나 통과시키므로 담당 캡틴으로 좁힌다. [ST-052 PRD](../../01-planning/stories/navigator-lead-meeting/PRD.md) · [POL-0001](../../01-planning/_registry/policies/POL-0001-roles.md)

### 기본 정보

- **Method**: POST
- **Path**: `/api/me/studies/{studyId}/attendances`
- **인증**: 필요 — 그 분반의 네비게이터(`PARTICIPANT_ROLE=LEADER`, `STATUS IN (ACTIVE, COMPLETED)` — 완료한 네비게이터도 끝난 스터디의 출석을 고친다, 2026-12-05). 다른 분반 LEADER 또는 분반 MEMBER는 403.
- **설명**: 네비게이터가 자신이 맡은 분반의 출석을 수정. 요청 구조는 `/api/admin/…` POST와 동일. 인증은 어노테이션 가드 대신 코드에서 `assertCaptainOrNavigatorOfGroup` 으로 검사한다 (`studyGroupId`가 request body에 있어 인터셉터가 읽지 못하기 때문).

### Path Parameters

| 이름 | 타입 | 설명 |
|------|------|------|
| studyId | Long | 스터디 ID |

### Query Parameters

없음

### Request Body

`/api/admin/studies/{studyId}/attendances` POST 와 동일.

```json
{
  "studyGroupId": 1,
  "updates": [
    { "meetingId": 1, "participantId": 20, "status": "PRESENT" }
  ]
}
```

### Response — 204 No Content

응답 바디 없음.

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 403 | FORBIDDEN | 그 분반의 LEADER가 아님 (다른 분반 LEADER, MEMBER, 미참여자 포함) |
| 나머지 | — | `/api/admin/…` POST 와 동일 |

## 퍼널·계측

해당 없음 — 출석에 분석 이벤트가 없다. 출석률은 DB 에서 계산하고, 활성화(`Activated` = 첫 신청)와는 다른 숫자다.
