# meeting-retro API Spec

> 웹 알림 연동([POL-0013](../../01-planning/_registry/policies/POL-0013-web-notification.md) `N14`): 기존 회고 작성 시작·마감·`END_AT` 처리 규칙을 유지하며, 일반 스터디 정규 회차의 미작성자 중 발송 시점에도 접근·작성이 가능한 사람에게만 `N14`를 1회 발송한다. 킥오프와 클럽 일별 회차는 예약·보정·발송에서 모두 제외한다. 알림 시점·재확인·예약 설계는 `specs/web-notification/spec.md`에서 다룬다. [결정](../../docs/share/2026-12-05-web-notification-policy-decisions.md).

> ERD: 새 테이블 `STUDY_MEETING_RETRO` · `STUDY_MEETING_RETRO_LIKE` (아래 「데이터」) · 참조 [STUDY_MEETING](../../docs/erd/STUDY_MEETING.md)
> 정책: [POL-0001](../../01-planning/_registry/policies/POL-0001-roles.md)
> 생성일: 2026-11-21
> 상태: 스펙확정
>
> Story PRD:
> - [크루는 미팅이 끝나면 회고를 남기고 같은 반 회고에 공감할 수 있다. (ST-039)](../../01-planning/stories/crew-write-meeting-retro/PRD.md)
> - [네비게이터는 반의 회차별 회고 작성 현황을 볼 수 있다. (ST-040)](../../01-planning/stories/navigator-view-meeting-retros/PRD.md)
> - [캡틴은 백오피스에서 스터디 미팅 회고를 모아 볼 수 있다. (ST-041)](../../01-planning/stories/captain-collect-meeting-retros/PRD.md)

미팅이 끝나면 그 회차의 참여자가 좋았던 점 · 개선할 점 · 소감을 남기고, 같은 반 참여자가 문항마다 👍 로 공감한다.

**회고는 익명이다.** 크루 · 네비게이터 · 캡틴 누구에게도 회고 내용과 쓴 사람을 잇지 않는다 — 응답의 회고 항목에 작성자 · 작성자 이름을 싣지 않는다.
네비게이터 · 캡틴은 작성 현황으로 **누가 썼는지만** 본다(`written` · `missing`). 내 회고가 무엇인지는 뷰어 컨텍스트의 `retroId` 로 나만 안다.
사이트 경로는 반 참여자 · 반 네비게이터 · 담당 캡틴, `/api/admin` 경로는 캡틴(ADMIN) 전용이다.
>
> 작성 시작 · 마감 · 쓸 사람의 계산은 `api/retro/RetroWritePolicy` 로 옮겼다(계산식 불변). 회고 서비스와 웹 알림 `N14` 가 같은 값을 쓴다.

## 엔드포인트 목록

| Method | Path | 설명 | 인증 | 상태 |
|--------|------|------|------|------|
| GET | /api/me/studies/{studyId}/meetings/{meetingId}/retros | 내 뷰어 컨텍스트 (내 회고 ID · 내가 누른 👍) | 필요 (반 참여자) | 구현완료 |
| GET | /api/studies/{studyId}/meetings/{meetingId}/retros | 한 회차의 익명 회고 목록 · 작성 현황(쓴 사람 · 안 쓴 사람, 네비게이터 · 캡틴만) | 필요 (같음) | 구현완료 |
| PUT | /api/me/studies/{studyId}/meetings/{meetingId}/retro | 내 회고 작성 · 수정 | 필요 (그 회차의 쓸 사람) | 구현완료 |
| PUT | /api/studies/{studyId}/meetings/{meetingId}/retros/{retroId}/likes/{section} | 👍 누르기 | 필요 (반 참여자, 자기 회고 제외) | 구현완료 |
| DELETE | /api/studies/{studyId}/meetings/{meetingId}/retros/{retroId}/likes/{section} | 👍 취소 | 필요 (같음) | 구현완료 |
| GET | /api/me/studies/{studyId}/retros/status | 반 회차별 회고 상태 (deadline·open·mine) | 필요 (반 참여자·네비·캡틴) | 구현완료 |
| GET | /api/admin/retros | 회고 모아보기 (쓴 회고만, 익명) | 필요 (ADMIN) | 보류 |
| GET | /api/admin/retros/export.csv | 같은 조건 CSV | 필요 (ADMIN) | 보류 |

상태: `스펙작성중` → `스펙확정` → `구현중` → `구현완료`

`보류`: 회고 모아보기는 필요한지 정하기 전이라 playground 프로토에만 둔다 (2026-12-01). 백오피스 앱에서 뺐고 서버도 만들지 않는다 — 아래 두 절은 다시 열 때를 위해 남긴다.

`section` = `GOOD` · `IMPROVE` · `FEELING`

## 판정

- 미팅 종료 = 회차 시작 + 진행 시간
- 기한 = 다음 정규 회차 시작. 마지막 회차는 미팅 종료 + 7일
- 쓸 수 있음 = 미팅 종료 ≤ 지금 < 기한
- 쓸 사람 = 그 회차 시작 때 반에 있던 참여자(`STUDY_PARTICIPANT`, 그전에 참여를 중단했으면 뺀다). 캡틴도 반 명부에 있으면 넣는다 — 명부에 없는 캡틴은 넣지 않는다
- 킥오프 회차에는 회고가 없다. 킥오프 회차의 `meetingEndAt` · `retroDeadline` · `retroOpen` · `retroMine` 은 `null`
- 회차별 회고 상태(`meetingEndAt` · `retroDeadline` · `retroOpen` · `retroMine`)는 `GET /api/me/studies/{studyId}/retros/status` 로 조회한다
- 시각(회차 시작 · 종료 · 기한 · 작성일)은 모두 UTC 로 내려준다. 화면은 보는 사람의 시간대(사용자 사이트 = 프로필 시간대, 백오피스 = 표시 시간대)로 날짜 · 시각을 바꾸고 약칭을 붙인다 — 일정 표와 같은 날짜가 나와야 한다

## 데이터

```mermaid
erDiagram
  STUDY_MEETING ||--o{ STUDY_MEETING_RETRO : "받는다"
  STUDY_MEETING_RETRO ||--o{ STUDY_MEETING_RETRO_LIKE : "받는다"
  STUDY_MEETING_RETRO {
    bigint ID
    bigint MEETING_ID
    bigint PARTICIPANT_ID "회차 · 참여자 유일"
    varchar GOOD "1~500자"
    varchar IMPROVE "1~500자"
    varchar FEELING "0~500자, 빈 문자열 = 안 남김"
    datetime CREATED_AT
    datetime UPDATED_AT "작성일로 보인다"
  }
  STUDY_MEETING_RETRO_LIKE {
    bigint RETRO_ID
    varchar SECTION "GOOD · IMPROVE · FEELING"
    bigint ACCOUNT_ID "회고 · 문항 · 계정 유일"
    datetime CREATED_AT
  }
```

## GET /api/me/studies/{studyId}/meetings/{meetingId}/retros

```json
{
  "participantId": 77,
  "retroId": 9001,
  "liked": {
    "9001": { "GOOD": true, "IMPROVE": false, "FEELING": false }
  }
}
```

- 인증 필요 (반 참여자)
- `retroId`: 내가 작성한 회고 ID. 미작성이면 `null`. 회고 목록에 작성자가 없으니 내 회고(「나」 표시 · 👍 막기 · 수정 폼 채우기)는 이 값으로만 찾는다
- `liked`: 내가 👍 누른 항목. `retroId → { section: boolean }` 맵. 아무것도 안 눌렀으면 `{}`
- FE는 `GET .../retros` 와 병렬로 요청하고 `retroId` 로 조합해 내 회고 위치와 누른 항목을 표시한다
- 끝나지 않은 회차는 `409 RETRO_NOT_OPEN`

## GET /api/studies/{studyId}/meetings/{meetingId}/retros

```
GET /api/studies/{studyId}/meetings/{meetingId}/retros?groupId={groupId}
```

- `groupId` (선택) — 캡틴(ADMIN)에게만 적용. 여러 반을 관리하는 캡틴이 어느 반 명부 기준으로 `targets`·`missing` 을 볼지 지정. 생략하면 그 미팅의 소속 반을 사용. 캡틴 외(네비게이터·크루)가 보내면 무시한다.

네비게이터·캡틴:
```json
{
  "meetingId": 301,
  "deadline": "2026-11-24T11:30:00Z",
  "open": true,
  "targets": 8,
  "retros": [
    {
      "retroId": 9001,
      "good": "…",
      "improve": "…",
      "feeling": "",
      "likes": { "GOOD": 3, "IMPROVE": 2, "FEELING": 0 }
    }
  ],
  "written": [{ "participantId": 55, "displayName": "민호" }],
  "missing": [{ "participantId": 80, "displayName": "하늘" }]
}
```

크루:
```json
{
  "meetingId": 301,
  "deadline": "2026-11-24T11:30:00Z",
  "open": true,
  "targets": null,
  "retros": [ ... ],
  "written": [],
  "missing": []
}
```

- **익명**: 회고 항목에 작성자(`author`) · 작성 시각(`writtenAt`)을 싣지 않는다 — 작성 시각도 작성 현황과 맞춰 보면 누가 썼는지 드러난다
- 순서: 쓴 순서(작성 시각 오름차순). 화면은 문항마다 👍 많은 순으로 다시 세운다
- 👍 를 누른 사람은 내려주지 않는다 — 수만
- `targets` · `written` · `missing` 은 그 반의 LEADER 와 ADMIN 에게만 채운다. 크루에게는 `targets: null` · `written: []` · `missing: []` — 작성 현황(「n명 중 m명 작성」 · 쓴 사람 · 안 쓴 사람)을 크루에게 보이지 않는다
- `written` 은 쓸 사람 중 회고를 쓴 사람, `missing` 은 안 쓴 사람. 둘 다 **명부 순서**다 — 쓴 순서로 주면 `retros` 순서와 맞춰 누가 무엇을 썼는지 드러난다. 어느 회고(`retroId`)를 썼는지는 싣지 않는다
- 내가 썼는지 · 내가 누른 👍 는 `GET /api/me/studies/{studyId}/meetings/{meetingId}/retros` 로 확인한다
- 끝나지 않은 회차는 `409 RETRO_NOT_OPEN`

## GET /api/me/studies/{studyId}/retros/status

```
GET /api/me/studies/{studyId}/retros/status?studyGroupId={groupId}
```

```json
{
  "meetings": [
    { "meetingId": 301, "meetingEndAt": "2026-11-17T13:00:00Z", "retroDeadline": "2026-11-24T11:30:00Z", "retroOpen": true,  "retroMine": false },
    { "meetingId": 300, "meetingEndAt": null,                   "retroDeadline": null,                   "retroOpen": null,  "retroMine": null  }
  ]
}
```

- 인증 필요 (반 참여자·네비게이터·캡틴)
- `studyGroupId` 생략 시 내 반 자동 감지 — 명부에 없는 캡틴처럼 반 명부가 없는 경우 필수
- `meetings` 순서: `scheduledAt` 오름차순
- 킥오프 회차: `meetingEndAt` · `retroDeadline` · `retroOpen` · `retroMine` 모두 `null`
- `meetingEndAt`: 미팅 종료 — 「판정」의 미팅 종료와 같은 값(실제 종료 시각, 없으면 회차 시작 + 진행 시간 120분). 작성 페이지의 「미팅 종료」 표시에 쓴다
- 끝나지 않은 정규 회차(scheduledAt이 미래): `retroDeadline`은 계산된 기한값(null 아님), `retroOpen: false`, `retroMine: false` (참여자) 또는 `null` (명부에 없는 캡틴)
- `retroOpen`: 미팅 종료 ≤ 지금 < 기한 (`true`) · 그 외 `false`
- `retroMine`: 내가 이 회차 회고를 작성했는지. 반 명부에 없는 사람(명부에 없는 캡틴)은 `null`

## PUT /api/me/studies/{studyId}/meetings/{meetingId}/retro

```json
{ "good": "…", "improve": "…", "feeling": "" }
```

- 앞뒤 공백을 지우고 저장한다. 없으면 만들고(201) 있으면 고친다(200). 고쳐도 👍 는 남는다
- `400 VALIDATION` — 필수 누락 · 500자 초과
- `409 RETRO_NOT_OPEN` — 미팅 전 · `409 RETRO_CLOSED` — 기한 뒤
- `403` — 쓸 사람이 아님 (명부에 없는 캡틴 포함). 명부에 있는 캡틴은 참여자와 같은 규칙으로 쓴다

## PUT · DELETE …/retros/{retroId}/likes/{section}

- 응답 `{ "count": 4, "liked": true }`. 같은 요청을 다시 보내도 결과가 같다
- `403` — 자기 회고 · 반 참여자가 아님
- `409 EMPTY_SECTION` — 비운 소감
- 기한과 상관없이 누른다

## GET /api/admin/retros

> 보류 (2026-12-01) — 위 엔드포인트 목록의 `보류` 참고

쿼리: `studyId` · `meetingId`(studyId 가 있을 때만) · `section=GOOD|IMPROVE|FEELING`(선택, 문항별 보기 — 그 문항을 쓴 회고만) · `sections=GOOD,IMPROVE,FEELING`(선택, 표 보기의 보이는 문항 — 하나도 안 쓴 회고는 뺀다. 없으면 셋 다) · `sort=RECENT|LIKES`(기본 RECENT) · `likeSort=GOOD|IMPROVE|FEELING`(선택, 표 보기에서 그 문항 👍 수로 먼저 세운다) · `likeDir=DESC|ASC`(기본 DESC) · `offset` · `limit`(기본 20)

```json
{
  "summary": { "rows": 31, "written": 21, "closedRows": 24, "closedWritten": 18, "good": 21, "improve": 21, "feeling": 15 },
  "total": 31,
  "items": [
    {
      "retroId": 9001,
      "studyId": 5,
      "studyTitle": "React 실전 스터디 3기",
      "groupName": "A반",
      "meetingId": 301,
      "meetingNo": 3,
      "meetingStartAt": "2026-11-17T11:00:00Z",
      "closed": true,
      "retro": {
        "good": "…",
        "improve": "…",
        "feeling": "",
        "likes": { "GOOD": 3, "IMPROVE": 2, "FEELING": 0 },
        "writtenAt": "2026-11-17T12:42:00Z"
      }
    }
  ]
}
```

- **익명**: 줄에 참여자(이름 · participantId)를 싣지 않고, 참여자 이름으로 찾는 쿼리도 없다. 누가 썼는지는 스터디 상세 회고 탭(`GET …/meetings/{meetingId}/retros` 의 `written`)에서만 본다
- `items` 는 진행 중인 스터디의 끝난 회차에서 **쓴 회고만**. 안 쓴 사람은 줄로 내려주지 않는다
- `summary` 의 `rows` · `closedRows` 는 작성률 분모라 쓸 사람 전체(끝난 회차 × 쓸 사람)로 센다. `total` 은 `items` 건수(쓴 회고)
- `summary` 는 좁힌 조건 전체로 센다
- `closed` = 작성 기한이 지났다. 작성률은 `closedWritten ÷ closedRows` — 기한 전 회차는 아직 쓸 수 있어 세지 않는다 (`closedRows` 가 0 이면 작성률 없음)
- 정렬: (RECENT) writtenAt 내림차순 / (LIKES) 아래 규칙
- `section` 이 있으면(문항별 보기) 그 문항이 빈 회고는 빼고, `total` 도 그 건수다. `sort` 는 `RECENT`(writtenAt 내림차순, 기본) · `LIKES`(그 문항 👍 내림차순, 같으면 RECENT). 표 보기에서도 `RECENT` · `LIKES` 를 쓴다 — 표의 `LIKES` 는 `sections` 문항 👍 합. `likeSort` 가 있으면 그것이 먼저다
- 시각은 모두 UTC(ISO 8601). 날짜 · 시각 표시는 화면이 보는 쪽 시간대로 바꾼다 — `meetingStartAt` 으로 회차 날짜를 구한다 (반 시간대 날짜를 내려주지 않는다)

## GET /api/admin/retros/export.csv

`GET /api/admin/retros` 와 같은 조건(페이지 없음). UTF-8 BOM.
쓴 회고만. 열: 스터디 · 반 · 회차 · 좋았던 점 · 좋았던 점 👍 · 개선할 점 · 개선할 점 👍 · 소감 · 소감 👍 · 작성일. 참여자 열은 없다(익명).
