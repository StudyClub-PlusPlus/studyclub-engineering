# 분반 · 참여 명단 (백오피스) API Spec

> ERD: [STUDY_GROUP](../../docs/erd/STUDY_GROUP.md) · [STUDY_PARTICIPANT](../../docs/erd/STUDY_PARTICIPANT.md) · [STUDY_MEETING](../../docs/erd/STUDY_MEETING.md) · [STUDY_APPLICATION](../../docs/erd/STUDY_APPLICATION.md)
> 정책: [POL-0001 역할과 권한](../../01-planning/_registry/policies/POL-0001-roles.md) · [POL-0006 시간대와 지역](../../01-planning/_registry/policies/POL-0006-timezone.md)
> 생성일: 2026-10-06
> 갱신: 2026-12-11 — 참여 명단 `groups[]` 에서 킥오프 반(`GROUP_TYPE = KICKOFF`)을 뺀다 — 신청자 탭에 킥오프 반 카드 · 수정 · 삭제가 보이지 않게. 반 · 역할 한 번에 바꾸기도 킥오프 반으로 옮기면 404, 신청자가 들어가는 기본 반도 처음 만든 일반 반
> 갱신: 2026-12-08 — 반마다 네비게이터 2명 제한 · 참여 명단 `groups[]` 반별 스터디 시간 구현완료. 신청자 탭 「반 편성안 만들기」가 이 API 들을 쓴다 (프론트엔드 사용처)
> 갱신: 2026-12-06 — 반 수정의 `moveUpcomingMeetings` 는 끝난 스터디면 409 `STUDY_ENDED`, 옮긴 회차가 종료일과 같거나 뒤면 400 `MEETING_AFTER_STUDY_END` ([회차 스펙 결정 15](../study-meeting/spec.md#끝난-스터디--종료일))
> 갱신: 2026-12-02 — 반 · 역할 한 번에 바꾸기에 반마다 네비게이터 2명 제한 · 넘으면 409 `NAVIGATOR_LIMIT_EXCEEDED` ([captain-suggest-classes PRD](../../01-planning/stories/captain-suggest-classes/PRD.md)). 상태: 구현완료 (2026-12-08)
> 갱신: 2026-12-02 — 참여 명단에 `groups[].daysOfWeek · startTime · timezone` — 반 편성안을 다시 돌릴 때 시각이 정해진 기존 반에 크루를 넣는다 ([captain-suggest-classes PRD](../../01-planning/stories/captain-suggest-classes/PRD.md)). 상태: 구현완료 (2026-12-08)
> 갱신: 2026-11-21 — 참여 명단에 `participants[].availableDays` — 신청자 탭 「참여 가능 시간」 표 · 참여 가능 요일 열 ([share 11-21](../../docs/share/2026-11-21-availability-overlap.md)). 상태: 구현완료
> 갱신: 2026-11-25 — 반 이동 기록(서버 동작 5-5) 구현완료 (V65 마이그레이션). 스터디 삭제가 그 스터디의 기록도 지운다
> 갱신: 2026-11-19 — 반 이동 때 [STUDY_PARTICIPANT_GROUP_MOVE](../../docs/erd/STUDY_PARTICIPANT_GROUP_MOVE.md) 에 한 줄 남긴다 (서버 동작 5-5). 「시작 뒤 반 이동」 미결을 반별 구간 출석률로 닫았다 ([share 11-19](../../docs/share/2026-11-19-group-move-log.md))
> 갱신: 2026-11-18 — 반 수정 `PATCH /{groupId}` 에 `moveUpcomingMeetings` — 시간대 · 정규 시각을 바꿀 때 시작 전 회차도 옮길 수 있다 ([회차 스펙 결정 14](../study-meeting/spec.md#결정-사항))
> 갱신: 2026-11-16 — 담당 캡틴 바꾸기 `PATCH …/owner-captain` 추가, 참여 명단에 `ownerCaptain`. 담당 캡틴 판정을 `STUDY.OWNER_CAPTAIN_ID` 로 ([share 11-16](../../docs/share/2026-11-16-owner-captain-assignable.md))
> 갱신: 2026-11-01 — `PATCH /{groupId}` 구현완료 — daysOfWeek · startTime · timezone 추가 (V54 마이그레이션)
> 갱신: 2026-10-23 — 참여 명단 `groups[].isDefault` 추가 (기본 반 칩을 서버 판정으로)
> 갱신: 2026-10-21 — 한 사람씩 바꾸던 `PATCH …/{participantId}/role` · `…/group` 을 일괄 `PATCH …/participants` 하나로 합쳤다
> 상태: 구현완료
>
> Story PRD:
> - [캡틴은 개별 스터디의 참석자를 볼 수 있다.](../../01-planning/stories/captain-view-attendees/PRD.md)
> - [캡틴은 스터디 신청자를 보고 반을 결정할 수 있다.](../../01-planning/stories/captain-assign-classes/PRD.md)
> - [캡틴은 신청자의 참여 가능 요일로 자동 제안된 반 편성안을 확인하고 적용할 수 있다.](../../01-planning/stories/captain-suggest-classes/PRD.md)
> 갱신: 2026-12-23 — 백오피스 스터디 상세 담당 캡틴 후보 `captainCandidates` (구현 PR #682)

## 엔드포인트 목록

| Method | Path | 설명 | 인증 | 상태 |
|--------|------|------|------|------|
| GET | /api/admin/studies/{studyId}/participants | 참여 명단 (반 · 반별 스터디 시간 · 담당) | O (ADMIN) | 구현완료 |
| PATCH | /api/admin/studies/{studyId}/participants | 반 지정 · 이동 + 네비게이터 지정 · 해제를 한 번에 (신청자 탭 「저장」 · 반 편성안 적용) | O (ADMIN) | 구현완료 |
| PATCH | /api/admin/studies/{studyId}/owner-captain | 담당 캡틴 바꾸기 (신청자 탭 맨 위 「담당 캡틴」 칸) | O (ADMIN) | 구현완료 |
| POST | /api/admin/studies/{studyId}/groups | 반 만들기 (제목만. 회차 없음) | O (ADMIN) | 구현완료 |
| PATCH | /api/admin/studies/{studyId}/groups/{groupId} | 반 제목 · 반별 스터디 시간(요일 · 시각 · 시간대) 수정. 회차는 만들지 않고, 고르면 시작 전 회차를 새 시각으로 옮긴다 | O (ADMIN) | 구현완료 |
| DELETE | /api/admin/studies/{studyId}/groups/{groupId} | 반 삭제 (빈 반만) | O (ADMIN) | 구현완료 |

상태: `스펙작성중` → `스펙확정` → `구현중` → `구현완료`

모두 `@RequireAdmin`. 반 편성 · 역할(네비게이터) 지정은 네비게이터가 하지 못한다 ([POL-0001](../../01-planning/_registry/policies/POL-0001-roles.md)).

---

## 참여 명단

### 기본 정보

- **Method**: GET
- **Path**: `/api/admin/studies/{studyId}/participants`
- **인증**: 필요 — ADMIN
- **설명**: 그 스터디의 명부 전체. 반 · 담당(네비게이터)을 함께 준다. 캡틴도 신청했으면 크루와 같은 행으로 들어 있다.

### Path Parameters

| 이름 | 타입 | 설명 |
|------|------|------|
| studyId | Long | 스터디 ID |

### Query Parameters

| 이름 | 타입 | 필수 | 기본 | 설명 |
|------|------|------|------|------|
| includeLeft | Boolean | N | false | 기본은 `ACTIVE` · `COMPLETED`(완료, 2026-12-05). true 면 `WITHDRAWN` 행도 준다. `DELETED`(탈퇴) 행은 늘 뺀다 |

### Response — 200

```json
{
  "studyId": 3,
  "participantCount": 18,
  "recruitmentCapacity": 20,
  "ownerCaptain": { "accountId": 5, "nickname": "sora" },
  "groups": [
    {
      "groupId": 7,
      "name": "A반",
      "isDefault": true,
      "canDelete": false,
      "daysOfWeek": ["thu"],
      "startTime": "20:00",
      "timezone": "Asia/Seoul"
    }
  ],
  "participants": [
    {
      "participantId": 41,
      "accountId": 12,
      "nickname": "jamie",
      "discordNickname": "제이미/BE/서울/분산시스템",
      "regionGroup": null,
      "timeZone": "Asia/Seoul",
      "availableDays": ["mon", "thu"],
      "groupId": 7,
      "participantRole": "LEADER",
      "status": "ACTIVE",
      "captain": false,
      "joinedAt": "2026-09-01T00:00:00Z"
    }
  ],
  "captainCandidates": [
    { "accountId": 1, "nickname": "jamie", "onboarded": true }
  ]
}
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| participantCount | Int | N | `ACTIVE` · `COMPLETED` 행 수 — 끝난 스터디는 완료자 수. 신청한 담당 캡틴도 크루와 같이 센다 | 계산 |
| recruitmentCapacity | Int | Y | 정원. null 이면 제한 없음 | 최신 STUDY_RECRUITMENT.RECRUITMENT_CAPACITY |
| ownerCaptain | Object | Y | 담당 캡틴 — 신청자 탭 맨 위 「담당 캡틴」 칸. 명부에 있는지와 상관없다. 없으면 null — 화면은 「없음 · 캡틴 누구나」 | STUDY.OWNER_CAPTAIN_ID |
| ownerCaptain.accountId · nickname | Long · String | N | 계정 ID · 닉네임 | ACCOUNT.ID · ACCOUNT.NICKNAME |
| captainCandidates[] | Array | N | 담당 캡틴 후보 — `SYSTEM_ROLE = ADMIN` 계정 전체, 닉네임순 | ACCOUNT |
| captainCandidates[].accountId · nickname | Long · String | N | 계정 ID · 닉네임 전체. 가리지 않는다 | ACCOUNT.ID · ACCOUNT.NICKNAME |
| captainCandidates[].onboarded | Boolean | N | false 면 `nickname` 은 가입 때 붙은 임시값(`account_…`) — 화면이 「온보딩 전」을 붙인다 | ACCOUNT.ONBOARDING_COMPLETED_AT |
| groups[] | Array | N | 그 스터디의 분반. 만든 순서(`ID` 오름차순). 킥오프 반(`GROUP_TYPE = KICKOFF`)은 넣지 않는다 — 크루를 배정하는 반이 아니다 | STUDY_GROUP |
| groups[].isDefault | Boolean | N | 기본 반(그 스터디에서 처음 만든 일반 반)이면 true — 「기본」 칩. 「반 삭제」의 `DEFAULT_GROUP_NOT_DELETABLE` 과 같은 판정 | 계산 |
| groups[].daysOfWeek | String[] | N | 스터디 요일 `mon` ~ `sun`, 월 → 일 순서. 정하지 않았으면 `[]` — 반 편성안이 시각이 정해진 기존 반을 후보로 넣는다 (2026-12-02) | STUDY_GROUP.DAYS_OF_WEEK |
| groups[].startTime | String (HH:mm, 분반 현지) | Y | 스터디 시각. 정하지 않았으면 null. 아래 `timezone` 현지 시각이다 — 시간대가 저장되지 않은 반도 `Asia/Seoul` 로 읽어 시각을 준다(반 수정 응답은 이때 `startTime` · `timezone` 을 null 로 준다) | STUDY_GROUP.START_AT 을 `timezone` 현지 시각으로 |
| groups[].timezone | String (IANA) | N | 반 기준 시간대. `startTime` 을 읽는 기준. 저장된 값이 없으면 `Asia/Seoul` (반 수정과 같은 기본값) | STUDY_GROUP.TIMEZONE |
| groups[].canDelete | Boolean | N | 이 반을 지울 수 있으면 true — 신청자 탭 「삭제」 버튼. `includeLeft` 와 상관없이 `DELETED` 밖의 명부 행(`ACTIVE` · `COMPLETED` · `WITHDRAWN`)도, 탈퇴 회원 밖의 출석 행도 하나도 없을 때만 true. 기본 반은 늘 false. 「반 삭제」 API 와 같은 판정 | 계산 |
| participants[].participantId | Long | N | | STUDY_PARTICIPANT.ID |
| participants[].nickname | String | N | 이메일은 싣지 않는다 — 명단에서 쓰는 곳이 없다 (2026-12-07) | ACCOUNT.NICKNAME |
| participants[].discordNickname | String | Y | 디스코드 서버 별명. 신청 때 받은 값으로 갱신된다. 없으면 null — 화면 「—」 | ACCOUNT.DISCORD_NICKNAME |
| participants[].regionGroup | String | Y | `KR` · `NA` · `ETC`. 지금 어느 코드도 채우지 않아 늘 null 이다(profile-edit 「지역은 시간대에서 파생한다」). 화면은 `timeZone` 을 쓴다 | ACCOUNT.REGION_GROUP |
| participants[].timeZone | String | Y | 프로필 IANA 시간대(`Asia/Seoul` 등). 온보딩 전이면 null. 화면은 약칭(KST · ET · PCT · PT)으로 보이고 이 값으로 거른다 | ACCOUNT.TIME_ZONE |
| participants[].availableDays | String[] | N | 이 스터디에 낸 신청서의 참여 가능 요일 키(`mon` … `sun`), 월 → 일 순서. 신청서가 없으면 `[]`. 화면은 크루 현지 요일 그대로 보이고, 「참여 가능 시간」 표는 `timeZone` 과 함께 기준 시간대로 옮겨 센다 (클라이언트 계산 — [captain-assign-classes PRD §3 계산 규칙](../../01-planning/stories/captain-assign-classes/PRD.md)) | STUDY_APPLICATION.FORM_ANSWER.availableDays — 같은 계정 · 같은 스터디의 신청 행. 여러 개면 ID 가 가장 큰 것 |
| participants[].groupId | Long | N | 반. 신청 직후에는 기본 반 (2026-10-20) | STUDY_PARTICIPANT.STUDY_GROUP_ID |
| participants[].participantRole | String | N | `LEADER` = 네비게이터 · `MEMBER` | STUDY_PARTICIPANT.PARTICIPANT_ROLE |
| participants[].captain | Boolean | N | 이 행이 담당 캡틴이면 true — 「캡틴」 칩. 담당 캡틴은 신청했을 때만 행이 있다 | 계산: `Study.isOwnedBy(ACCOUNT_ID)` — `STUDY.OWNER_CAPTAIN_ID = ACCOUNT_ID` |
| participants[].status | String | N | `ACTIVE` · `COMPLETED` · `WITHDRAWN`(`includeLeft=true` 일 때만). `COMPLETED` 행은 반 · 역할을 바꾸지 못한다(아래 409 `PARTICIPANT_NOT_ACTIVE`) | STUDY_PARTICIPANT.STATUS |

정렬: 담당 캡틴 → 네비게이터 → 반 이름 → 닉네임. `groupId` 가 `groups[]` 에 없는 행(킥오프 반 등)은 반 이름 기준 맨 뒤다.

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 401 | UNAUTHORIZED | 토큰 없음 |
| 403 | FORBIDDEN | ADMIN 아님 |
| 404 | NOT_FOUND | 없는 스터디 |

---

## 반 · 역할 한 번에 바꾸기

> **변경 예정 (2026-12-28, 스펙작성중, 미구현)**: 바꾸기 전에 활성 네비게이터가 있던 반이 바꾼 뒤 0명이 되면 409 `NAVIGATOR_REQUIRED`(제안)로 전체를 거절한다. 같은 요청에서 후임을 지정하면 통과한다. [ST-052 PRD](../../01-planning/stories/navigator-lead-meeting/PRD.md) · [POL-0001](../../01-planning/_registry/policies/POL-0001-roles.md)

### 기본 정보

- **Method**: PATCH
- **Path**: `/api/admin/studies/{studyId}/participants`
- **인증**: 필요 — ADMIN
- **설명**: 신청자 탭의 「저장」. 고른 크루들의 반 지정 · 이동과 네비게이터 지정 · 해제를 **한 번에** 반영한다. 한 줄이라도 거절되면 아무것도 바뀌지 않는다 (2026-10-21 — [share](../../docs/share/2026-10-21-participant-bulk-change.md)).
  화면이 여러 명을 고쳐 모았다가 한 번에 저장하므로 API 도 한 번이다 — 한 사람씩 부르면 중간에 실패했을 때 「어중간한 편성」이 남는다 ([PRD 3-5](../../01-planning/stories/captain-view-attendees/PRD.md)). 출석부 저장(`updates[]` · `withdrawals[]`)과 같은 방식이다.

### Request Body

```json
{
  "changes": [
    { "participantId": 41, "groupId": 7, "participantRole": "LEADER" },
    { "participantId": 42, "groupId": 7 },
    { "participantId": 43, "participantRole": "MEMBER" }
  ]
}
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| changes[] | Array | Y | 바뀐 줄만. 1개 이상. 같은 `participantId` 가 두 번 나오면 400 |
| changes[].participantId | Long | Y | 그 스터디의 명부 행 |
| changes[].groupId | Long | N | 옮길 반. 같은 스터디의 분반. 없으면 반은 그대로 |
| changes[].participantRole | String | N | `LEADER` = 네비게이터 · `MEMBER`. 없으면 역할은 그대로 (부반장 `CO_LEADER` 는 2026-10-09 에 없앴다 — [POL-0001](../../01-planning/_registry/policies/POL-0001-roles.md)) |

한 줄에 `groupId` · `participantRole` 중 하나는 있어야 한다 — 둘 다 없으면 400.

### 서버 동작

1. 요청 전체를 먼저 검사한다. 하나라도 걸리면 그 오류로 끝내고 아무것도 쓰지 않는다
2. 활성 행(`ACTIVE`)만 바꾼다. 아니면 409 `PARTICIPANT_NOT_ACTIVE`
3. 한 줄 안에서는 **반을 먼저 바꾸고 역할을 본다** — 「B반으로 옮기며 네비게이터로」를 한 줄로 보낼 수 있다
4. 바뀐 뒤 반이 없는(`groupId` null) 행을 `LEADER` 로 만들지 않는다 — 400. 네비게이터는 그 반을 맡는 사람이다 (출석 · 일정 권한도 반 단위로 판정한다)
   - 반마다 네비게이터는 2명까지다 (2026-12-02). 바뀐 뒤 한 반의 활성(`ACTIVE`) `LEADER` 가 2명을 넘으면 409 `NAVIGATOR_LIMIT_EXCEEDED`. 이번 요청으로 `LEADER` 가 새로 들어가는 반(역할을 `LEADER` 로 바꾸거나 `LEADER` 가 옮겨 오는 반)만 센다 — 원래 2명을 넘어 있던 반의 다른 변경은 막지 않고, 그런 반은 바뀐 뒤 인원이 바뀌기 전보다 늘 때만 막는다(3명인 반에서 한 명을 내리고 한 명을 올리는 맞바꾸기는 통과, 2026-12-09)
   - 5-1 의 분반 잠금 뒤에 센다. 같은 반에 네비게이터를 동시에 지정하는 두 요청이 둘 다 통과하지 않는다
   - `errorMessage` 에 넘친 반의 `groupId` 와 그 반 `LEADER` 의 `participantId` 를 적는다
5. 반 이동 — 신청자는 기본 반에 들어와 있다. 반을 나누면 이 요청으로 옮긴다. 아래는 전체 요청과 **같은 트랜잭션**이다
   1. **잠근다 — 이 요청에 걸린 반(옛 반 · 새 반 모두) id 오름차순으로, 반 행 다음 그 반의 회차 행** (`StudyGroupRepository.findByIdForUpdate` → `StudyMeetingRepository.findByStudyGroupIdForUpdate`)
      - 반 행: 회차 추가·수정·삭제도 반 행을 잠근다([회차 스펙 「잠금」](../study-meeting/spec.md#잠금)). 옮기는 동안 반에 회차가 새로 생기거나 지워지지 않는다
      - 회차 행: 디스코드 출석이 같은 잠금으로 회차를 자동 시작한다. 잠근 뒤에 「예정 회차」를 판정해야 판정 직후 회차가 시작되는 일이 없다
      - 순서를 반 id 오름차순으로 고정한다 — 디스코드 출석도 반 id 오름차순으로 회차를 잠근다. 순서가 다르면 서로를 기다리며 멈춘다
     - 구현: 참여 중단과 같은 「분반 → 명부 행 → 회차」 순서다 — 트랜잭션의 첫 조회로 이 스터디의 분반을 모두 id 오름차순으로 잠그고(`findByStudyIdForUpdate`), 대상 명부 행을 잠가 최신 상태로 읽은 뒤(`findByIdInAndStudyIdForUpdate`) 1~4 를 검증하고, 옛 반 · 새 반의 회차를 잠근다. 그래야 검증과 이동 사이에 참여 중단이 끼어들지 못한다 ([share 10-18 D7](../../docs/share/2026-10-18-schedule-attendance-feedback.md))
   2. **옛 반의 예정 회차 출석 행을 지운다** — 상태(`ABSENT`·`EXCUSED` 등)와 상관없이
      - 예정 회차 = 잠금을 얻은 **뒤** 시각으로 아직 시작하지 않은 회차 (`START_AT IS NULL AND SCHEDULED_AT > now()`). 회차 목록의 `started = false` 와 같은 기준이다
      - 이유: 그 사람은 이제 그 회차에 오지 않는다. 남겨 두면 옛 반 출석 집계(대시보드)에 그 사람이 결석으로 섞이고, 화면 명단에는 없는 사람의 행이 된다
      - 사전 휴가(`EXCUSED`)도 지운다 — 휴가는 그 회차에 붙은 것이라, 오지 않을 회차의 휴가는 뜻이 없다
   3. **옛 반의 지난 회차(시작한 회차) 출석은 그대로 둔다.** 이미 일어난 사실이다
   4. 옛 반에서 맡은 **예정** 회차의 발표자 칸은 비운다 — [회차 스펙](../study-meeting/spec.md)
   5. 명부 행의 반을 바꾼다 (`STUDY_PARTICIPANT.STUDY_GROUP_ID = groupId`). `STUDY_ID` · `JOINED_AT` 은 그대로
      - **반 이동 기록 한 줄을 남긴다** — [STUDY_PARTICIPANT_GROUP_MOVE](../../docs/erd/STUDY_PARTICIPANT_GROUP_MOVE.md): 옛 반 · 새 반의 ID 와 **이름**(1단계에서 잠근 반 행에서 읽는다), `MOVED_AT` = 1단계 잠금 뒤의 `now`(2단계 「예정 회차」 판정과 같은 값), `MOVED_BY_ACCOUNT_ID` = 요청한 캡틴. 반이 실제로 바뀐 행만 (→ [share 11-19](../../docs/share/2026-11-19-group-move-log.md))
      - 이름을 복사해 두는 이유: 반을 지우면 반 행이 사라진다. 네비게이터 출석부는 그 뒤에도 「A반에서 이동」을 보여 준다
      - 옮긴 캡틴은 기록만 한다. 어느 응답에도 내지 않는다
   6. **새 반의 예정 회차마다 출석 행을 `ABSENT` 로 만든다** — 회차 생성 규칙과 같다. 이미 행이 있으면(그 반에 있다가 나갔다 돌아온 경우) 건드리지 않는다 (`UNIQUE(STUDY_MEETING_ID, ACCOUNT_ID)`). 클럽 기수는 만들지 않는다 — [club-cohort](../club-cohort/spec.md) 「날마다 회차」 (2026-12-13)
   7. 새 반의 지난 회차에는 출석 행을 만들지 않는다 — 그때 그 반에 없었다

   > 비유: 학원에서 반을 옮기면 **지난 수업 출석부**는 옛 반에 그대로 남고, **다음 수업부터** 새 반 출석부에 이름이 올라간다. 옛 반 출석부의 앞으로 칸은 지운다.
6. 지금 값과 같은 필드는 건너뛴다 — 같은 값만 보낸 줄도 200
7. 접속 IP·직전 역할·참여 ID를 함께 기록하고 행위 시각부터 3년 보관한 뒤 삭제한다 ([공통 정리 스펙](../data-retention/spec.md)). 역할이 실제로 바뀐 줄마다 [ADMIN_AUDIT_LOG](../../docs/erd/ADMIN_AUDIT_LOG.md) 한 줄(`ACTION = PARTICIPANT_ROLE` · `BEFORE` = 변경 전 역할 · `AFTER` = 명부 행 ID)을 같은 트랜잭션에 남기고, `study_participant.role_changed` 를 발행한다 (`previousRole` · `newRole`). 반만 바뀐 줄은 발행하지 않는다. 구독자(디스코드 네비게이터 role, DSC-08)는 커밋 뒤에 받는다 — 페이로드는 [domain-events](../domain-events/spec.md) 에 COM-01 로 올린다

### Response — 200

바뀐 줄의 결과. 화면은 이 값으로 명단을 다시 그린다 (또는 명단을 다시 받는다).

```json
{
  "participants": [
    { "participantId": 41, "groupId": 7, "participantRole": "LEADER" },
    { "participantId": 42, "groupId": 7, "participantRole": "MEMBER" },
    { "participantId": 43, "groupId": 8, "participantRole": "MEMBER" }
  ]
}
```

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 400 | INVALID_INPUT | `changes` 비었음 · 같은 행 두 번 · 한 줄에 바꿀 값 없음 · 역할 값 목록 밖 · 다른 스터디의 반 · 반 없는 행을 `LEADER` 로 |
| 401 · 403 | UNAUTHORIZED · FORBIDDEN | |
| 404 | NOT_FOUND | 없는 스터디 · 그 스터디의 명부 행이 아님 · 없는 반 · 킥오프 반(`GROUP_TYPE = KICKOFF` — 크루를 배정하는 반이 아니다) |
| 409 | PARTICIPANT_NOT_ACTIVE | 하차 · 탈퇴 · 완료한 행 |
| 409 | NAVIGATOR_LIMIT_EXCEEDED | 바뀐 뒤 네비게이터(`LEADER`)가 2명을 넘는 반이 있음 (원래 넘어 있던 반은 바뀌기 전보다 늘 때만) |

`errorMessage` 에는 걸린 `participantId` 를 적는다 — 화면이 그 줄을 짚어 준다.

---

## 담당 캡틴 바꾸기

### 기본 정보

- **Method**: PATCH
- **Path**: `/api/admin/studies/{studyId}/owner-captain`
- **인증**: 필요 — ADMIN. **캡틴이면 누구나** 바꾼다 — 지금 담당 캡틴이 아니어도 된다 ([POL-0001](../../01-planning/_registry/policies/POL-0001-roles.md), 2026-11-16)
- **설명**: 신청자 탭 맨 위 「담당 캡틴」 칸. 스터디를 만들면 만든 캡틴이 담당 캡틴이 되고, 여기서 다른 캡틴으로 바꾼다. 명부와 상관없다 — 담당 캡틴은 참여하지 않아도 된다 ([share 11-16](../../docs/share/2026-11-16-owner-captain-assignable.md)).
  명단 행의 「저장」(`PATCH …/participants`)과 따로 둔다 — 그쪽은 명부 행을 바꾸고, 이쪽은 스터디 한 칸을 바꾼다. 신청자 탭의 모아서 저장과 섞지 않고 고르는 즉시 저장한다.

### Request Body

```json
{ "accountId": 5 }
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| accountId | Long | Y | 새 담당 캡틴. `SYSTEM_ROLE = ADMIN` 인 계정. 비우는 요청은 받지 않는다 — 담당 캡틴은 탈퇴 · 권한 해제로만 비워진다 |

후보 목록은 [참여 명단](#참여-명단) 응답의 `captainCandidates` 다. 백오피스는 캡틴만 들어오므로 온보딩 전 캡틴도 저장된 닉네임 전체를 보인다 (2026-12-22). 이메일은 싣지 않는다.

### 서버 동작

1. 스터디가 없으면 404
2. **대상 계정을 잠그고 읽는다** (`SELECT … FOR UPDATE`). 없거나 탈퇴했으면 404, `ADMIN` 이 아니면 409 `OWNER_CAPTAIN_NOT_ADMIN`
   - 왜 잠그나: 캡틴 권한 변경([admin-users](../admin-users/spec.md#계정-권한-변경))도 `ADMIN` 행을 모두 잠근다. 「B 를 담당 캡틴으로 지정」과 「B 의 캡틴 권한 해제」가 동시에 오면 한쪽이 끝날 때까지 다른 쪽이 기다린다. 잠그지 않으면 권한 해제가 「담당 스터디 없음」을 보고 통과한 직후 지정이 커밋되어, 크루가 담당 캡틴인 스터디가 생긴다
3. 지금 값과 같으면 아무것도 바꾸지 않고 200. 감사 기록도 남기지 않는다
4. 끝난 스터디(`ENDED` · `CLOSED`)여도 바꿀 수 있다
5. `Study.changeOwnerCaptain(accountId)` 로 바꾼다
6. [ADMIN_AUDIT_LOG](../../docs/erd/ADMIN_AUDIT_LOG.md) 한 줄을 같은 트랜잭션에 남긴다 — `ACTION = OWNER_CAPTAIN` · `TARGET_ACCOUNT_ID` = 새 담당 캡틴 · `BEFORE_VALUE` = 옛 담당 캡틴 계정 ID(없었으면 NULL) · `AFTER_VALUE` = 스터디 ID. 보관 기간은 `ROLE_CHANGE` 와 같다
7. 이벤트는 발행하지 않는다 — 담당 캡틴은 디스코드 role 과 이어져 있지 않다

### Response — 200

```json
{ "studyId": 3, "ownerCaptain": { "accountId": 5, "nickname": "sora" } }
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| studyId | Long | N | | STUDY.ID |
| ownerCaptain.accountId · nickname | Long · String | N | 바뀐 뒤 담당 캡틴 | STUDY.OWNER_CAPTAIN_ID → ACCOUNT |

화면은 이 값으로 칸을 다시 그리고, 명단의 「캡틴」 칩(`participants[].captain`)은 참여 명단을 다시 받아 맞춘다.

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 400 | INVALID_INPUT | `accountId` 없음 |
| 401 | UNAUTHORIZED | 토큰 없음 |
| 403 | FORBIDDEN | ADMIN 아님 |
| 404 | NOT_FOUND | 없는 스터디 · 없거나 탈퇴한 계정 |
| 409 | OWNER_CAPTAIN_NOT_ADMIN | 대상이 캡틴(`ADMIN`)이 아님 |

---

## 반 만들기

### 기본 정보

- **Method**: POST
- **Path**: `/api/admin/studies/{studyId}/groups`
- **인증**: 필요 — ADMIN
- **설명**: 제목만 받아 분반을 만든다. **회차는 만들지 않는다** — 반별 스터디 시간은 아래 「반 이름 · 반별 스터디 시간」으로 따로 정하고, 회차는 회차 추가로 만든다 (→ [share 10-14](../../docs/share/2026-10-14-class-title-and-captain-applies.md)).

### Request Body

```json
{ "name": "A반" }
```

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| name | String | Y | 반 제목. 앞뒤 공백을 자르고 1~20자(코드포인트 기준). 같은 스터디에 같은 이름(대소문자 무시)의 반이 있으면 409 |

### 서버 동작

- `START_AT` · `TIMEZONE` · 시작일 · 종료일 · 요일은 비운다
- 이름 중복은 `UNIQUE(STUDY_ID, NAME)` 가 막는다. 운영 DB 정렬(`utf8mb4_unicode_ci`)이 대소문자를 가리지 않아 `A반` 과 `a반` 도 같은 이름이다 — 서버도 대소문자를 무시하고 먼저 확인한다. 확인과 저장 사이에 같은 이름이 먼저 들어오면 제약 위반을 409 로 바꾼다
- 회차 · 출석 행은 만들지 않는다

### Response — 201

```json
{ "groupId": 7, "name": "A반" }
```

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 400 | INVALID_INPUT | `name` 누락 · 공백뿐 · 20자 초과 |
| 401 · 403 | UNAUTHORIZED · FORBIDDEN | |
| 404 | NOT_FOUND | 없는 스터디 |
| 409 | CONFLICT | 이 스터디에 같은 이름의 반이 있음 — 화면은 `errorMessage` 를 입력칸 아래에 적는다 |

---

## 반 이름 · 반별 스터디 시간

> 반별 스터디 시간: 반 하나의 요일 · 시각 · 시간대 (예: 매주 목 20:00 KST). 화면에서는 반 정보 카드 안의 「스터디 시간」이다

### 기본 정보

- **Method**: PATCH
- **Path**: `/api/admin/studies/{studyId}/groups/{groupId}`
- **인증**: 필요 — ADMIN
- **설명**: 반 제목(신청자 탭 「수정」)이나 반별 스터디 시간(일정 탭 「스터디 시간 정하기 · 수정」)을 바꾼다. 보낸 필드만 바꾼다. **회차는 만들지 않는다** (→ [share 10-14](../../docs/share/2026-10-14-class-title-and-captain-applies.md)). `moveUpcomingMeetings: true` 면 시작 전 회차를 새 시각으로 옮긴다 (2026-11-18, [회차 스펙 결정 14](../study-meeting/spec.md#결정-사항))

### Request Body

```json
{
  "name": "A반",
  "daysOfWeek": ["thu"],
  "startTime": "20:00",
  "timezone": "Asia/Seoul",
  "moveUpcomingMeetings": true
}
```

보낸 필드만 반영한다. null(또는 키 없음)이면 기존 값을 그대로 유지한다.

| 필드 | 타입 | 필수 | 설명 |
|------|------|------|------|
| name | String | N | 반 제목. 앞뒤 공백을 자르고 1~20자(코드포인트 기준) |
| daysOfWeek | String[] | N | `mon` ~ `sun`, 1개 이상 |
| startTime | String (HH:mm, 분반 현지) | N | timezone 없으면 `Asia/Seoul` 기준으로 저장 |
| timezone | String (IANA) | N | 지역 이름이 있는 모든 IANA ([timezone §3.1](../timezone/spec.md)). 오프셋만 있는 ID 는 400, deprecated 링크는 정본으로 저장 |
| moveUpcomingMeetings | Boolean | N | 기본 false. true 이고 `timezone` 이나 `startTime` 을 보냈을 때만 시작 전 회차를 옮긴다 |

기간(시작일 · 종료일)은 받지 않는다. 반의 기간은 저장하지 않고 첫 회차 ~ 마지막 회차로 계산한다.

### 서버 동작

- null(키 없음 포함)이면 바꾸지 않는다
- 이름 중복 규칙은 「반 만들기」와 같다 — 같은 스터디의 다른 반과 이름(대소문자 무시)이 겹치면 409 `CONFLICT`. 지금 이름 그대로 보내면 통과
- `timezone` 만 바뀌고 `startTime` 이 없으면 벽시계 시각을 유지한 채 `START_AT` Instant 를 새 시간대로 재계산한다
- `startTime` 을 보낼 때 반에 `timezone` 이 없으면 `Asia/Seoul` 기준으로 저장한다 — 회차 조회(`MeetingSchedule.zoneOf`)와 같은 기본값
- 반 행을 `FOR UPDATE` 로 잠그고 시작한다 — 트랜잭션의 첫 조회. 회차 API 와 같은 순서다 ([회차 스펙 「잠금」](../study-meeting/spec.md#잠금))
- 출석은 건드리지 않는다. 회차를 만들거나 지우지 않는다
- `moveUpcomingMeetings` 가 없거나 false 면 이미 있는 회차의 시각은 따라 바뀌지 않는다 — 회차마다 `SCHEDULED_AT` 을 갖는다
- `moveUpcomingMeetings: true` 이고 `timezone` · `startTime` 중 하나라도 보냈으면, 반 회차를 `FOR UPDATE` 로 잠근 뒤 **시작 전 회차**(`START_AT IS NULL AND SCHEDULED_AT > now`. 킥오프는 별도 반이라 옮기지 않는다 — 스터디 수정의 `kickoffAt` 으로 고친다)의 `SCHEDULED_AT` 을 다시 계산한다
  - 날짜: 옛 시간대의 현지 날짜 그대로
  - 시각: `startTime` 을 보냈으면 그 시각, 시간대만 보냈으면 회차마다의 옛 벽시계 시각
  - 새 시간대(보내지 않았으면 지금 시간대)로 UTC 를 계산한다. 서머타임으로 같은 시각이 두 번 있으면 앞쪽, 없는 시각이면 그만큼 뒤로 민다 — 반별 스터디 시간 저장과 같은 `java.time` 기본 규칙
  - 시작한 회차는 그대로 둔다. 출석 행은 회차 ID 에 붙어 따라온다
  - 옮긴 결과가 지난 시각이면 400 `INVALID_INPUT`, 다른 회차와 같은 날(새 시간대 현지 날짜)이면 409 `MEETING_DATE_CONFLICT`. 반 이름 · 시각 변경까지 전부 되돌린다
  - 시각이 바뀌는 회차가 없으면 회차는 그대로 두고 반만 바꾼다 — 끝난 스터디도 같다. 있으면 끝난 스터디(`ENDED` · `CLOSED` · 종료일 경과)는 옮기지 않고 409 `STUDY_ENDED`, 시각이 바뀌는 회차가 종료일과 같거나 뒤로 가면 400 `MEETING_AFTER_STUDY_END`. 둘 다 회차를 하나도 옮기기 전에 보고, 반 이름 · 시각 변경까지 되돌린다. 옮기기를 고르지 않으면 끝난 스터디도 반 시간을 바꾼다 ([회차 스펙 「끝난 스터디 · 종료일」](../study-meeting/spec.md#끝난-스터디--종료일), 2026-12-06)

### Response — 200

```json
{ "groupId": 7, "name": "A반", "daysOfWeek": ["thu"], "startTime": "20:00", "timezone": "Asia/Seoul" }
```

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 400 | INVALID_INPUT | 이름 길이 밖 · 요일 0개 · 요일 키 밖 · startTime HH:mm 형식 밖 · 시간대 목록 밖 · 회차를 옮기면 지난 시각이 되는 회차가 있음 |
| 401 · 403 | UNAUTHORIZED · FORBIDDEN | |
| 404 | NOT_FOUND | 없는 스터디 · 반 · 킥오프 반(`GROUP_TYPE = KICKOFF`) |
| 400 | MEETING_AFTER_STUDY_END | 회차를 옮기면 종료일과 같거나 뒤가 되는 회차가 있음 |
| 409 | CONFLICT | 이 스터디의 다른 반과 이름이 같음 |
| 409 | MEETING_DATE_CONFLICT | 회차를 옮기면 다른 회차와 같은 날이 됨 |
| 409 | STUDY_ENDED | 끝난 스터디에서 회차도 옮기기를 골랐고 시각이 바뀌는 회차가 있음 |

### 킥오프

반 만들기도, 회차 추가도 킥오프를 만들지 않는다. **킥오프 일시는 스터디 등록(`POST /api/admin/studies`)의 `kickoffAt` 또는 스터디 수정(`PATCH /api/admin/studies/{studyId}`)의 `kickoffAt` 으로 정한다** — [회차 스펙 「킥오프 정하기」](../study-meeting/spec.md#킥오프-정하기-백오피스) (2026-10-22, [share](../../docs/share/2026-10-22-kickoff-by-captain.md), 2026-12-07 수정 — `PUT .../kickoff` 엔드포인트 제거). 킥오프는 별도 반(`STUDY_GROUP.GROUP_TYPE = KICKOFF`)이다 — 회차 추가 API 에서 만들지 않는다.

---

## 반 삭제

### 기본 정보

- **Method**: DELETE
- **Path**: `/api/admin/studies/{studyId}/groups/{groupId}`
- **인증**: 필요 — ADMIN

### 서버 동작

- 기본 반(그 스터디에서 처음 만든 일반 반)은 명부가 비어 있어도 409 `DEFAULT_GROUP_NOT_DELETABLE` — 신청자가 들어가는 반이다 (2026-10-20)
- `ACTIVE` · `COMPLETED` · `WITHDRAWN` 명부 행이 하나라도 있으면 409 `GROUP_NOT_EMPTY` — 수료 · 참여 중단 크루가 어느 반이었는지 기록이 끊기지 않게 지우지 않는다. 참여 중단 크루의 반은 출석률(`LEFT_AT` 까지의 회차) 계산에도 쓰인다
- 그 반 출석 행(`STUDY_ATTENDANCE.STUDY_GROUP_ID` = 그 반 — 그 반 크루가 적은 킥오프 출석 포함, 2026-12-11)이 하나라도 있으면 409 `GROUP_NOT_EMPTY` — 반을 지우려고 출석 기록을 지우지 않는다. 다른 반으로 옮긴 크루의 지난 출석은 옛 반에 남아 있어(「반 · 역할 한 번에 바꾸기」 서버 동작 5), 명부가 비어도 출석 기록은 남을 수 있다. 회원 탈퇴(그 스터디 명부 행이 `DELETED`)한 사람의 출석 행은 세지 않는다 (2026-10-21)
- 회원 탈퇴로 남은 `DELETED` 행만 있고 위 출석 행도 없으면 지울 수 있다
- 지우면 그 반의 회차와, 탈퇴 회원의 출석 행만 함께 지운다

### Response — 204 No Content

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 401 · 403 | UNAUTHORIZED · FORBIDDEN | |
| 404 | NOT_FOUND | 없는 스터디 · 반 · 킥오프 반(`GROUP_TYPE = KICKOFF` — 지울 수 없다) |
| 409 | DEFAULT_GROUP_NOT_DELETABLE | 기본 반 (명부가 비어 있어도) |
| 409 | GROUP_NOT_EMPTY | `ACTIVE` · `COMPLETED` · `WITHDRAWN` 크루가 있음, 또는 탈퇴 회원 밖의 출석 기록이 남아 있음 |

---

## 데이터 변경

- ✅ `STUDY_GROUP` 에 `DAYS_OF_WEEK VARCHAR(30) NULL` 추가 — V54 마이그레이션 완료. 스터디 시간 수정 창과 「회차 추가」 기본 요일이 읽는다. 시작일 · 종료일 컬럼은 두지 않는다(기간은 회차에서 계산)
- ✅ `ErrorCode` 에 `PARTICIPANT_NOT_ACTIVE(409)` · `GROUP_NOT_EMPTY(409)` 추가
- ✅ `STUDY` 에 `OWNER_CAPTAIN_ID BIGINT NULL` · 인덱스 `idx_study_owner_captain` 추가, 기존 행은 `CREATED_BY` 값으로 채움 — V58 마이그레이션 (2026-11-16)
- ✅ `ErrorCode` 에 `OWNER_CAPTAIN_NOT_ADMIN(409)` 추가 · 감사 액션 `OWNER_CAPTAIN` 추가
- ✅ `ErrorCode` 에 `NAVIGATOR_LIMIT_EXCEEDED(409)` 추가 (2026-12-08, R2)
- ✅ `STUDY_PARTICIPANT_GROUP_MOVE` 표와 인덱스 3개 추가 — V65 마이그레이션 (2026-11-25, → [share 11-19](../../docs/share/2026-11-19-group-move-log.md))

## 프론트엔드 사용처

- back-office-front 스터디 상세 · `/studies/{id}/applicants` — `features/participants/AvailabilitySection.tsx`: `participants[].availableDays` · `timeZone` 으로 「참여 가능 시간」 표를 그리고 칸을 고르면 명단을 거른다. 명단 「참여 가능 요일」 열. 응답에 `availableDays` 가 없으면 빈 배열로 읽는다
- back-office-front 스터디 상세 · `/studies/{id}/applicants` — `features/participants/ParticipantsTab.tsx`: 명단 · 반 생성/제목 수정/삭제 · 개별/일괄 반 · 역할(크루 · 네비게이터) 변경 후 한 번에 저장 — 한 줄에 `groupId` · `participantRole` 중 바뀐 것만 싣는다. 참여 명단 GET · 일괄 PATCH는 위 계약에 연결했으며 BE 구현 후 실제 연동 검증이 필요하다.
- back-office-front 일정 탭 — 스터디 시간 정하기 · 수정(`GroupTimeDialog`)이 이 PATCH 로 `daysOfWeek` · `startTime` · `timezone` 을 저장한다. 시각이나 시간대가 바뀌고 시작 전 회차(서버 `started` 가 false)가 있으면 「아직 시작 안 한 회차 N개도 새 시각으로 옮길까요?」 를 묻고 「옮기기」면 `moveUpcomingMeetings: true`, 「반 정보만 바꾸기」면 false 를 보낸다. 요일(`weekdays`)은 참여 명단 GET 응답에 없던 때부터 브라우저 저장소에도 함께 남긴다 — GET 이 `daysOfWeek` 를 돌려주게 되어(2026-12-08) 지울 수 있으나 아직 남아 있다
- back-office-front 신청자 탭 「반 편성안 만들기」 — `features/participants/GroupSuggestDialog.tsx` · `group-suggest.ts` ([captain-suggest-classes PRD](../../01-planning/stories/captain-suggest-classes/PRD.md)): 창을 열 때 참여 명단 GET 을 받아 `@studyclub/utils` 의 `suggestGroupsByCount` 로 자동과 고를 수 있는 반 개수마다 편성안을 만들어 두고 `recommendedPlan` 의 추천 안으로 연다. 반 개수를 바꾸면(반 개수 표 「이 안으로」 · 다른 개수 칸) GET 을 다시 부르지 않고 계산해 둔 안을 꺼낸다. 명단을 못 받았거나 배정이 명단 변경으로 거절되면 「다시 불러오기」로 GET 을 다시 부른다. 편성 대상은 기본반의 `ACTIVE` 크루, 기존 반 후보는 `groups[].daysOfWeek` · `startTime` 이 모두 있는 반이다. 기본반이 아니고 시각이 없는 반에 `ACTIVE` 크루가 있으면 그 크루는 옮기지 않고, 편성안이 그 크루의 가능 시간으로 반 시간을 골라 후보 반으로 쓴다(2026-12-08). 기본반에 시각이 없으면 [반 회차 목록](../study-meeting/spec.md)(`GET …/groups/{groupId}/meetings`)으로 이미 있는 회차 수를 세어 적용 확인에 알린다. 적용은 반 만들기(`POST …/groups`) → 반별 스터디 시간(`PATCH …/groups/{groupId}`, `moveUpcomingMeetings: false`, 시각이 없던 기본반 · 기존 반 포함) → 일괄 배정(`PATCH …/participants`, 옮길 크루와 새로 고른 네비게이터) 순서다. 중간에 멈추면 만든 반 · 저장한 시간을 기억했다가 다시 적용할 때 남은 단계부터 잇는다. 멈춘 뒤 크루를 모두 뺀 새 반은 다시 적용할 때, 시간 저장 전에 멈춘 새 반은 명단을 다시 받기 전에 먼저 지운다(`DELETE …/groups/{groupId}`). 반 만들기가 409 면 편성안으로 돌아가 그 반 제목 칸에 「같은 이름의 반이 있습니다.」, 배정이 409 `PARTICIPANT_NOT_ACTIVE` · `NAVIGATOR_LIMIT_EXCEEDED` 면 「명단이 바뀌었습니다. 다시 불러와 바뀐 명단으로 편성안을 만드세요.」와 「다시 불러오기」
- 역할 변경 프로토: playground `console/studies/{id}` 신청자 탭

## 퍼널·계측

해당 없음 — 백오피스 분반 · 명단 관리라 트래킹 플랜 대상 밖이다.

## 미확정

- ~~신청자 가능 시간 집계~~ → 별도 집계 API 없이 참여 명단에 `availableDays` 를 싣고 화면이 기준 시간대로 겹쳐 센다 (2026-11-21, → [share 11-21](../../docs/share/2026-11-21-availability-overlap.md))
- ~~한 사람씩 바꾸는 `PATCH …/{participantId}/role` · `…/group`~~ → 일괄 `PATCH …/participants` 로 합쳤다. 화면이 「저장」으로 한 번에 반영하는데 API 가 한 사람씩이면 중간 실패 때 일부만 바뀐다 (2026-10-21)
- ~~신청자를 명부(`STUDY_PARTICIPANT`)에 넣는 시점~~ → **신청 제출 때, 기본 반으로**. 기본 반은 스터디를 만들 때 생기는 첫 반(「기본반」)이고 지울 수 없다. 다른 반으로는 「반 · 역할 한 번에 바꾸기」(`PATCH …/participants`)로 옮긴다 (2026-10-20, → [share 10-18](../../docs/share/2026-10-18-roster-on-apply.md))
- ~~반 일정을 바꿀 때 지워지는 회차에 걸린 휴가 신청 처리~~ → 스터디 시간 수정이 회차를 지우지 않아 없어졌다 (2026-10-14)
- ~~스터디 시작 뒤 반 이동의 출석률~~ → **반 평균은 반별 구간, 개인 출석률은 모든 구간 합산.** 구간은 옛 반에서 참여 중단처럼 이동 시각까지, 새 반에서 들어온 시각부터. 새 반 출석부는 옛 반 기록을 회차 번호로 맞춰 「A반」 표시와 함께 보여 준다 — 출석 행은 옮기지 않는다. 이동 시각은 반 이동 기록에 남긴다 (2026-11-19, → [share 11-19](../../docs/share/2026-11-19-group-move-log.md) · [attendance 출석률 산식](../attendance/spec.md#출석률-산식)). 위 「서버 동작」의 지난 출석 · 예정 출석 처리는 그대로다
- [NEEDS CLARIFICATION · 기획 미정] **다른 반 출석** — A반 참여자가 B반 회차에 나와 출석할 수 있다(2026-10-20 확인). 어느 반 회차에 어떤 상태로 기록하고 출석률에 어떻게 셀지 정해지지 않았다. 지금 임시 규칙: 대시보드는 다른 반 참석을 **소속 반 회차의 `EXCUSED`** 로 인정한다([대시보드 스펙](../dashboard/spec.md)), 디스코드 출석은 다른 반 회차에 찍지 않고 `noMeeting[]` 으로 돌려준다([디스코드 출석 스펙](../discord-attendance/spec.md)). ERD 의 `STUDY_ATTENDANCE.STUDY_GROUP_ID` 는 「실제 참석한 반」을 가정했지만 코드는 소속 반으로 쓴다
  - 검토 중인 안 (2026-10-20, 미결정) — 두 항목을 한 규칙으로 묶는다: **출석은 언제나 소속 반 회차에 적고, 다른 반에서 한 출석은 같은 회차 번호의 소속 반 회차로 옮겨 적는다.** 반 이동은 지난 회차 전부를 새 반 같은 번호 회차로 옮겨 적는다. 함께 검토: (a) 출석 행에 실제 참석한 회차 표시 (b) 반 이동 이력 (c) 크루별 출석 기록 목록. (a)(b)는 나중에 채울 수 없으니 옮겨 적기와 같이 넣어야 한다
- [NEEDS CLARIFICATION] 명단 열람을 그 스터디의 네비게이터에게도 열지 (PRD 는 허용) — 연다면 사용자 사이트 경로를 따로 두고 이메일을 빼야 한다
