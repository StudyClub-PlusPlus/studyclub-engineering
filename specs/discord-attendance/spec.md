# 디스코드 일괄 출석 체크 Spec

> 웹 알림 경계([POL-0013](../../01-planning/_registry/policies/POL-0013-web-notification.md) `N13`): 디스코드 자동 출석은 웹 알림을 생성하지 않는다. 기존 출석 저장은 유지하며, N13은 담당자의 사용자 사이트·백오피스 수동 변경에만 연결한다. 실제 `END_AT` 갱신은 일정 변경(`N09`) 기준이 아니며, 회고 알림(`N14`)은 기존 회고 작성 가능 규칙을 그대로 따른다. [결정](../../docs/share/2026-12-05-web-notification-policy-decisions.md).

> ERD: [STUDY_ATTENDANCE](../../docs/erd/STUDY_ATTENDANCE.md) · [STUDY_MEETING](../../docs/erd/STUDY_MEETING.md) · [ACCOUNT](../../docs/erd/ACCOUNT.md)
> 관련 스펙: [attendance/spec.md](../attendance/spec.md) — 화면에서 찍는 출석 (같은 테이블, 다른 진입점)
> 봇 계약: [discord-development-guide/api/summary.md](../../docs/discord-development-guide/api/summary.md)
> Story PRD: [출석 상태 수정](../../01-planning/stories/navigator-edit-attendance/PRD.md) (ST-017) — 같은 출석을 디스코드에서 찍는 진입점
> 생성일: 2026-09-21
> 갱신: 2026-12-11 — 반에 열린 회차가 없고 킥오프가 「지금」(진행 중 · ±2h)이면 킥오프에 찍는다. V78 뒤 킥오프가 별도 반이 되어 킥오프 날 출석이 모두 `noMeeting` 으로 빠지던 문제 (회차 판정 규칙 「킥오프」)
> 갱신: 2026-12-16 — 디스코드 연결이 프로그램 단위가 되어, 클럽은 그날(KST)이 속한 달의 기수에 찍는다 (아래 「기수 고르기」, ZAPP #235)
> 상태: 구현완료 (백엔드 · 봇 커맨드 양쪽)
> 이슈: Notion 113 「[기능] Discord 일괄 출석 체크」 · Notion 134 「[기능] Discord DB Table in BE」
>  · Notion 136 「[기능] Discord Bot cmd - attendance」

## WHAT

반장이 공부방(음성 채널)의 **내장 채팅**에서 `!출석체크` 를 치면, 봇이 **그 시점 그 방에
접속해 있는 사람들의 스냅샷**을 백엔드로 보내고 백엔드가 출석을 찍는다. 반장이 이름을
하나씩 부르지 않는 게 목적이다.

이미 있는 걸 두 개 쓴다. 출석 저장은 [attendance/spec.md](../attendance/spec.md) 가 만든
`STUDY_ATTENDANCE` 애그리거트 그대로고, 디스코드 유저 → 회원 변환은 `ACCOUNT.DISCORD_ID`
(V3 부터 있는 `VARCHAR(64) UNIQUE NULL`) 그대로다. 새로 만드는 건 **디스코드 진입점 하나**와
**스터디 ↔ 디스코드 식별자 매핑 테이블 하나**뿐이다.

## 기수 고르기 — 연결은 프로그램, 출석은 그날의 기수 (2026-12-15)

`discordStudyId` 로 찾은 연결은 프로그램(`STUDY_PROGRAM`)을 가리킨다 ([discord-study-link](../discord-study-link/spec.md) 「프로그램 단위 연결」).
출석을 찍을 기수는 이렇게 고른다. 그 뒤(반장 확인 · 반 가르기 · 회차 판정)는 고른 기수 안에서 그대로다.

- **클럽** — 같은 프로그램 기수 중 **지금이 진행 기간에 든** 기수다(2026-12-22). 이번 달(KST, `STUDY.COHORT_MONTH`) 기수가 시작했으면 그 기수, 아직이면 `END_AT` 이 지나지 않은 지난달 기수다(예: 3월 기수 3/1~4/4 는 4월 4일까지).
  반장도 그 기수의 명부로 본다 — 지난 기수의 반장은 다음 기수로 넘어간 뒤부터 403 이다. 이어서 참여한 사람은 다음 기수에 크루(`MEMBER`)로 들어가므로
  (`StudyParticipant.carryOver`), 다음 기수에서도 치려면 캡틴이 그 기수에서 반장(`LEADER`)으로 다시 정해야 한다
- **스터디** — 프로그램의 기수 하나 (`ID` 가 가장 큰 기수. 스터디 프로그램에는 기수를 더 붙일 수 없다)
- **고를 기수가 없으면 404** (`NOT_FOUND`) — 다음 달 기수를 아직 만들지 않은 클럽이 지난달 기수의 기간이 끝난 뒤 출석을 치는 경우다. 연결이 없을 때와 같이 아무 기수에도 찍지 않는다.
  끝난 기수로 돌리지 않는다 — 그 기수에는 그날의 회차가 없다. 기획 확인 필요 (아래 「미확정」)
- `COHORT_MONTH` 가 빈 클럽 기수(V80 이 비워 둔 기수 — 시작일이 없거나 같은 클럽 · 같은 달 기수가 둘)는 고르지 않는다. 그 달에 다른 기수가 없으면 404 다.
  시작일이 없는 기수는 이전에도 회차를 고르지 못해 `noMeeting[]` 이었다 (아래 「클럽 기수」)

| 경계 (클럽, 1월 · 2월 기수가 있음) | 찍히는 기수 |
|---|---|
| 1월 31일 23:59 KST | 1월 기수 |
| 2월 1일 00:00 KST (2월 기수가 2/1 시작) | 2월 기수 |
| 4월 1일, 3월 기수 3/1~4/4 · 4월 기수 4/5~ | 3월 기수 |
| 2월 1일, 1월 기수가 끝났고 2월 기수를 아직 만들지 않음 | 없음 — 404 |

## 봇은 회차를 모른다 — 백엔드가 정한다

봇이 보내는 건 커맨드를 친 사람과 보이스 채널 참가자 목록뿐이다. `studyMeetingId` 는 **받지 않는다.**

봇에 회차를 들려주려면 봇이 회차 목록을 먼저 조회해야 하고(왕복 2회), 어느 회차가 "지금"인지
판단하는 로직이 봇과 백엔드 양쪽에 생긴다. 그 판단의 근거인 `START_AT`/`END_AT` 은 전부
백엔드에 있으므로 백엔드가 정하는 게 맞다.

[STUDY_MEETING](../../docs/erd/STUDY_MEETING.md) 이 이미 상태를 저장하지 않고 시각으로
계산하기 때문에 **"진행 중인 회차"는 이미 유일하게 정의돼 있다.** 그걸 그대로 쓴다.

### 회차 판정 규칙

**반마다** 따로 고른다. 그 반의 회차 중에서 아래 순서다.

```
1) 진행 중인 회차  (START_AT IS NOT NULL AND END_AT IS NULL)
   여럿이면 START_AT 이 가장 최근인 것 = 지금 모이는 중인 세션
2) 없으면, SCHEDULED_AT 이 now ± 2h 이내이고 아직 시작 안 한 회차 → START_AT 을 now 로 찍고 사용
   여럿이면 SCHEDULED_AT 이 now 에 가장 가까운 것
3) 1·2 모두 0건  → 킥오프가 「지금」인지 본다 (아래 「킥오프」)
4) 킥오프도 아니면 → 그 반은 건너뛴다. 사람들은 응답의 noMeeting[] 으로
```

#### 클럽 기수 (2026-12-13)

화면 출석 저장과 같은 날을 막는다 ([club-cohort](../club-cohort/spec.md) 「출석」). 400 으로 거절하지 않고 그 반을 `noMeeting[]` 으로 돌린다 — 한 요청에 여러 반이 섞여 있어서다.

- 기수가 시작하기 전(`START_AT` 이 없거나 now < `START_AT`)이면 1·2 의 후보가 없다
- 시작한 뒤에는 시작 전 날 회차(`START_AT` 의 KST 날짜보다 앞선 날)를 1·2 의 후보에서 뺀다. 그 회차를 시작(`START_AT` 찍기)하지도 않는다

#### 킥오프 (2026-12-11)

킥오프는 스터디에 하나인 킥오프 반(`STUDY_GROUP.GROUP_TYPE = KICKOFF`)의 회차라 크루의 반 회차 목록에 없다 ([회차 스펙 결정 11](../study-meeting/spec.md)). V78 로 킥오프가 별도 반이 된 뒤 킥오프 날 출석이 모두 `noMeeting[]` 으로 빠졌다. 그래서:

- **그 반에 1·2 로 고른 회차가 없을 때만** 킥오프를 본다. 반의 일반 회차가 먼저다
- 킥오프 = 킥오프 반의 `SCHEDULED_AT` 순 첫 회차 (회차 목록 · 출석부와 같은 기준). **같은 1·2 규칙으로 「지금」일 때만** 쓴다 — 진행 중이거나, 아직 시작 안 했고 예정 시각이 `now ± 2h`. 끝났거나 창 밖이면 그 반은 `noMeeting[]`
- 2 처럼 아직 시작 안 했으면 이 요청이 `START_AT` 을 찍는다 (여러 반이 같은 킥오프를 쓰므로 한 번만 시작된다)
- 출석 행의 `STUDY_GROUP_ID` 는 크루의 반이다 (화면 출석 저장과 같다). 출석률에서는 뺀다
- 응답 `groups[]` 는 반마다 한 줄 — `studyMeetingNumber: 0` · `meetingType: "KICKOFF"`
- 잠금: 일반 반들을 id 오름차순으로 다 잠근 **뒤에** 킥오프 반을 한 번 잠근다. 화면 출석 저장(요청한 반 → 킥오프 반)과 같은 순서라 교착하지 않는다
- `noMeetingGroups[].nearestMeeting` 은 지금처럼 그 반의 회차만 본다 — 킥오프는 넣지 않는다

**후보가 여럿이어도 거절하지 않는다.** 한 스터디가 보이스 채널을 두 개 쓰고 각각 세션이 열려 있는 건
깨진 데이터가 아니라 정상 운영이다 (2026-09-24 #111 리뷰, 김민정). 4XX 로 돌려주면 반장이 고칠 수
없는 걸 고치라는 말이 되고, 정말 깨진 데이터라면 4XX 가 아니라 5XX 여야 한다. 그래서 에러 대신
결정적인 규칙으로 하나를 고른다.

2번이 반장의 `!시작` 커맨드를 대신한다. 커맨드를 두 개로 나누면 반장이 `!시작` 을 빼먹었을 때
출석이 통째로 날아가는데, 실제 운영에서 그 실수가 더 흔하다.

3번을 에러로 만들지 않는 이유는 아래 "반은 요청이 정하지 않는다" 에 있다. 공부방을 여러 반이
같이 쓰므로, 지금 모이는 중이 아닌 반 사람이 방에 앉아 있는 건 흔한 일이다. 그것 때문에 요청
전체를 실패시키면 정작 모여 있는 반이 출석을 못 찍는다.

| 경계 | 결과 | 근거 |
|---|---|---|
| 예정 시각 1시간 전에 모여서 체크 | 2번으로 시작 | ±2h 안 |
| 예정 시각 3시간 뒤에 체크 | `noMeeting[]` | 여유를 넘겼다. 화면에서 회차를 만들고 다시 |
| 이미 `END_AT` 이 찍힌 회차뿐 | `noMeeting[]` | 끝난 회차에 소급 입력하지 않는다. 화면(`attendance/spec.md`)에서 수정 |
| 옆 반 사람이 공부방에 앉아 있음 | `noMeeting[]` | 그 반은 지금 모이는 중이 아니다 |
| 같은 반에 진행 중 회차가 2개 | 최근 시작한 쪽 | 보이스 채널 둘을 쓰는 정상 운영이다. 거절하지 않는다 |
| 킥오프 날, 킥오프 예정 30분 뒤에 체크 | 킥오프에 찍힘 (`KICKOFF`, 번호 0) | 반에 열린 회차가 없고 킥오프가 ±2h 안 |
| 킥오프 다음 날 체크 (반 회차도 없음) | `noMeeting[]` | 킥오프가 창 밖 — 지금 통화는 킥오프가 아니다 |
| 반에 진행 중 회차가 있고 킥오프도 창 안 | 반 회차 | 반 회차가 먼저다 (일반 회차는 킥오프 날짜 뒤로만 만들 수 있어 실제로는 겹치지 않는다) |

## 반은 요청이 정하지 않는다 — 참가자 명부가 정한다

출석은 `STUDY_MEETING` → `STUDY_GROUP`(반) 단위인데, 봇은 카테고리 ID 하나만 보낸다.
그리고 **반이 여러 개여도 공부방(보이스 채널)은 보통 하나다.** 보이스가 여러 개로 나뉘어도
어느 채널에서 치든 같은 카테고리 ID 가 올라오므로, 보이스 채널 ↔ 반 매핑으로는 반을 가를 수 없다.
(2026-09-21 #111 리뷰, 황준희)

그래서 반은 스냅샷에 찍힌 **사람 각자의 명부 소속**(`STUDY_PARTICIPANT.STUDY_GROUP_ID`)으로
가른다. 한 사람은 기수 안에서 반 하나에만 속한다 — DB 제약은 아니고 앱 레벨 규칙이다
([STUDY_PARTICIPANT](../../docs/erd/STUDY_PARTICIPANT.md) § 제약).

반이 여러 개인 건 정상이므로 **409 로 거절하지 않는다.** `STUDY_DISCORD_LINK` 에 보이스 채널
매핑 컬럼도 두지 않는다 — 애초에 성립하지 않는 설계다.

**home group 에만 찍는다.** [STUDY_ATTENDANCE](../../docs/erd/STUDY_ATTENDANCE.md) 는
`STUDY_GROUP_ID` 를 "실제 참석한 반(cross-group 출석 시 home group 이 아닐 수 있음)" 이라고
적어 두었지만, 출석률을 계산하는 `AttendanceRateCalculator` 는 참가자의 home group 회차만 본다
([attendance/spec.md](../attendance/spec.md) § 조회 로직 — "항상 그룹 전체 기준").
옆 반 회차에 찍으면 그 행이 출석률 조회에 안 잡혀 **오히려 결석으로 계산된다.** 그래서 여기서는
cross-group 출석을 만들지 않고, 자기 반이 모이는 중이 아니면 `noMeeting[]` 으로 돌려준다.

## 유저 매핑 — 새 테이블 없음

`discordUserId` → `ACCOUNT.DISCORD_ID` → `ACCOUNT.ID` → 그 반의 `STUDY_PARTICIPANT`.

`ACCOUNT.DISCORD_ID` 는 `UNIQUE` 라 조회가 한 번이다. 별도 매핑 테이블도, `ACCOUNT_IDENTITY`
행도 만들지 않는다.

이 컬럼을 **채우는 쪽은 Notion 44 「[기능] Discord 계정 연결」** 이고 아직 시작 전이다.
그래서 이 스펙은 44 를 기다리지 않는다 — 매칭 안 된 유저를 에러로 만들지 않고 응답에 담아
돌려준다. 44 가 붙기 전에는 전원이 `unmatched` 로 나올 뿐, 엔드포인트는 그대로 동작한다.

| 상황 | 처리 | 응답 |
|---|---|---|
| `DISCORD_ID` 매칭 없음 | 건너뛴다 | `unmatched[]` |
| 매칭됐지만 그 반 참가자가 아님 | 건너뛴다 | `notParticipant[]` |
| 참가자지만 `STATUS` 가 `ACTIVE` 가 아님 (`WITHDRAWN` · `COMPLETED`) | 건너뛴다 | `notParticipant[]` |
| 참가자지만 그 반이 지금 모이는 중이 아님 | 건너뛴다 | `noMeeting[]` |
| 참가자 (`ACTIVE`) | 그 사람의 반 회차에 출석 | `groups[].marked[]` |

구경 온 운영진이 보이스에 있어도 출석이 생기지 않는다. 봇은 응답을 받아 채널에
"N명 체크, M명 미연동" 을 찍으면 된다.

## 출석 기록

대상 회차 × 계정으로 `PRESENT` 를 **upsert** 한다.

- `UNIQUE(STUDY_MEETING_ID, ACCOUNT_ID)` 가 이미 있어 같은 스냅샷이 여러 번 와도 결과가 같다.
  봇이 재시도해도 안전하고, 그래서 `Idempotency-Key` 를 저장하지 않는다. **단 "고른 회차가 그대로인
  동안" 이다** — 재시도 사이에 회차가 바뀌면 아래 「미확정」 대로 다른 회차에도 찍힌다.
- 이미 `LATE` · `EXCUSED` 인 사람은 **덮어쓰지 않는다.** 반장이 화면에서 손으로 고쳐 둔 값이
  스냅샷 한 번에 날아가면 안 된다. `ABSENT` 와 없는 행만 `PRESENT` 로 간다.
- **두 보장 모두 DB 한 문장이 진다** — `INSERT ... ON DUPLICATE KEY UPDATE ... CASE WHEN
  STATUS = 'ABSENT'`. 조회한 뒤 저장하는 방식으로는 둘 다 깨진다. MySQL REPEATABLE READ 의
  비잠금 조회는 트랜잭션 최초 스냅샷을 재사용하므로 겹쳐 들어온 요청이 서로의 INSERT 를 못 보고
  유니크 제약을 때리고, 읽은 뒤 화면에서 `EXCUSED` 로 고치면 그 값을 덮어쓴다. 회차 행만 잠가서는
  둘 다 막지 못한다 (2026-09-29 Codex 리뷰, 실제 MySQL 재현).
- 회차 잠금(`SELECT ... FOR UPDATE`)은 **예정 회차 자동 시작에만** 남는다. 반은 id 오름차순으로
  잠근다 — 요청의 `discordUserIds` 순서를 따라가면 같은 사람들을 순서만 바꿔 보낸 두 요청이
  서로를 기다려 교착한다.
- 보이스에 없는 나머지 참가자는 건드리지 않는다. 회차 종료 시 미체크 인원을 `ABSENT` 로
  만드는 건 [STUDY_ATTENDANCE](../../docs/erd/STUDY_ATTENDANCE.md) 의 별도 항목이다.

`STUDY_ID` · `STUDY_GROUP_ID` 는 비정규화 컬럼이므로 같이 채운다. `STUDY_GROUP_ID` 는 크루의 반이다 — 킥오프 회차는 킥오프 반 소속이지만 출석 행은 크루의 반으로 남는다.

## 새 테이블 — STUDY_DISCORD_LINK (이슈 134)

봇이 아는 식별자는 `discordStudyId`(카테고리) 뿐이다. 그걸 `STUDY.ID` 로 바꿀 자리가 필요하다 (V81 부터는 `STUDY_PROGRAM.ID` 로 바꾼다 — 위 「기수 고르기」).

```sql
CREATE TABLE STUDY_DISCORD_LINK (
    ID               BIGINT       NOT NULL AUTO_INCREMENT,
    STUDY_ID         BIGINT       NOT NULL,
    DISCORD_STUDY_ID VARCHAR(20)  NOT NULL,
    DISCORD_ROLE_ID  VARCHAR(20)  NOT NULL,
    CREATED_AT       DATETIME     NOT NULL,
    UPDATED_AT       DATETIME     NOT NULL,
    PRIMARY KEY (ID),
    CONSTRAINT uk_study_discord_link_study   UNIQUE (STUDY_ID),
    CONSTRAINT uk_study_discord_link_discord UNIQUE (DISCORD_STUDY_ID)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci;
```

- snowflake 는 봇 계약대로 **문자열**이다 (`^[0-9]{17,20}$`). `BIGINT` 로 받으면 JS 정밀도에서
  깨진다.
- 위 DDL(V21)은 스터디 하나에 디스코드 카테고리 하나였다. 양쪽 다 `UNIQUE` 다. **V81 에서 `STUDY_ID` 를 `PROGRAM_ID` 로 옮겨 지금은 프로그램 하나에
  카테고리 하나다** — 지금 구조는 [STUDY_DISCORD_LINK](../../docs/erd/STUDY_DISCORD_LINK.md) 가 정본이다.
- `create-study` 응답의 `discordStudyId` · `discordRoleId` 쌍을 그대로 저장한다.
- **채널 목록(`discordChannelId`/`Name`/`Type`)은 저장하지 않는다.**
  [get-study-channels](../../docs/discord-development-guide/api/get-study-channels.md) 로
  언제든 조회되고, 저장하면 디스코드에서 채널을 지웠을 때 백엔드만 옛 값을 들고 있게 된다.
- `STUDY.DISCORD_CHANNEL_URL`(V2 부터 있음)과 역할이 겹친다. 그건 사람이 누르는 링크 한 개고
  이 테이블은 API 호출용 식별자다. **이 스펙에서 `DISCORD_CHANNEL_URL` 은 건드리지 않는다.**

## API — 출석 일괄 등록

### 기본 정보

- **Method**: POST
- **Path**: `/api/discord/studies/{discordStudyId}/attendances`
- **인증**: `X-API-Key` (서비스 간). 사용자 JWT 아님
- **호출자**: 디스코드 봇

경로는 `/api/...` 다. 봇 문서의 `/api/v1/...` 은 봇(FastAPI) 쪽 경로고, 이 레포 백엔드는
버전 세그먼트를 쓰지 않는다 (`/api/studies/{studyId}/attendances` 등).
`discord` 접두사를 두는 이유는 인증 필터를 경로로 가를 수 있어서다.

### 요청

```json
{
  "callerDiscordUserId": "1327394882193880001",
  "discordUserIds": ["1327394882193883136", "1327394882193883999"]
}
```

| 필드 | 타입 | 필수 | 검증 |
|---|---|---|---|
| `callerDiscordUserId` | `string` | Y | `^[0-9]{17,20}$`. 커맨드를 친 사람 |
| `discordUserIds` | `string[]` | Y | 1개 이상 100개 이하, 각 항목 `^[0-9]{17,20}$` |

**호출자는 그 스터디의 `LEADER` 이면서 명부에 살아 있어야(`ACTIVE`) 한다.**
아니면 403. 반 단위가 아니라 스터디 단위인 건 공부방을 같이 쓰기 때문이고, 화면 경로
(`AttendanceUpsertService.validateCallerIsCaptain`)가 이미 스터디 단위로 보고 있어 기준이 같다.

하차·완료는 행을 지우지 않고 `STATUS` 만 바꿔서 `PARTICIPANT_ROLE` 이 `LEADER` 로 남기 때문에,
역할만 보면 지난 기수 반장이 계속 출석을 찍을 수 있다. 그래서 상태를 같이 본다. 봇의 captain · navigator 역할은
길드 전체에 하나뿐이라 "그 스터디의 반장인지" 를 구분하지 못한다 — 봇 계약 § 역할이 스터디 단위 권한은
백엔드가 확인한다고 못 박은 그대로다.

경로의 `discordStudyId` 는 따로 형식 검증을 하지 않는다. 형식이 틀리면 매핑 조회가 비어 404 가 되고,
그게 맞는 답이다.

### 응답 — 200

```json
{
  "groups": [
    {
      "studyGroupId": 70,
      "studyMeetingNumber": 1,
      "meetingType": "REGULAR",
      "meetingTitle": "OT",
      "meetingStarted": true,
      "marked": ["1327394882193883136"]
    }
  ],
  "unmatched": ["1327394882193883999"],
  "notParticipant": [],
  "noMeeting": ["1327394882193884000"],
  "noMeetingGroups": [
    {
      "studyGroupId": 8,
      "groupName": "B",
      "timezone": "Asia/Seoul",
      "nearestMeeting": { "number": 0, "meetingType": "KICKOFF", "title": "킥오프", "scheduledAt": "2026-11-21T08:00:00Z" }
    }
  ]
}
```

| 필드 | 뜻 |
|---|---|
| `groups[].studyGroupId` | 출석이 찍힌 반 |
| `groups[].studyMeetingNumber` | 그 반에서 실제로 찍힌 회차의 회차 번호(킥오프 0). 행 ID(`STUDY_MEETING.ID`)가 아니다 — 일정 화면 `meetings[].number` 와 같은 계산(`MeetingSchedule.numbersOf`). 봇은 「N번 회차」로 적는다 |
| `groups[].meetingType` | `KICKOFF` · `REGULAR`. 봇은 킥오프를 번호·제목 없이 「킥오프」로 적는다 (킥오프 제목은 「킥오프」 고정) |
| `groups[].meetingTitle` | 회차 제목. 없으면 null. 봇은 정규 회차에 `1번 회차 「OT」` 처럼 붙인다 |
| `groups[].meetingStarted` | 이 호출이 그 회차를 시작시켰으면 `true` (판정 2번) |
| `groups[].marked` | 그 반에서 출석 처리된 디스코드 유저 |
| `unmatched` | 계정 연동이 안 된 유저 |
| `notParticipant` | 연동은 됐지만 이 스터디 명부에 없는 유저 |
| `noMeeting` | 명부에는 있지만 그 반이 지금 모이는 중이 아닌 유저 |
| `noMeetingGroups[]` | `noMeeting` 사람들의 반 · 반 시간대 · **끝나지 않은 회차 중 예정 시각이 지금에 가장 가까운 회차**(없으면 `nearestMeeting` null). 봇은 「B: 가장 가까운 회차 킥오프 11/21(토) 17:00 KST」 처럼 반 시간대로 적는다 — 반장이 회차 시각이 어긋난 걸 바로 안다 (2026-11-25, ZAPP 스터디클럽 #114: 킥오프가 17:00 으로 저장돼 11:40 모임에서 안 잡혔다) |

전원이 `unmatched` 여도, `groups` 가 비어도 **200** 이다. 호출은 정상이고 찍을 대상이 없을 뿐이다.
봇은 `groups[].marked` 를 합쳐 "N명 체크" 를 찍고, 나머지 세 목록은 이유별로 안내하면 된다.

### 에러

| 상태 | ErrorCode | 언제 |
|---|---|---|
| 400 | `INVALID_INPUT` | 배열이 비었거나 snowflake 형식 위반 |
| 401 | `UNAUTHORIZED` | `X-API-Key` 없음·불일치 |
| 403 | `FORBIDDEN` | 호출자가 그 반의 반장이 아님 |
| 404 | `NOT_FOUND` | `discordStudyId` 에 연결된 프로그램 없음, 또는 클럽에 그날이 속한 달의 기수가 없음 (「기수 고르기」) |

## 테스트

- 통합(`DiscordAttendanceIntegrationTest`, TestRestTemplate): 성공 1건 · 같은 스냅샷 2회 멱등 ·
  401(키 없음/틀림) · 400(빈 배열·형식 위반) · 403(반장 아님) · 404(매핑 없음)
- 통합(`DiscordApiKeyMissingTest`): 키를 설정하지 않은 배포에서는 헤더가 있든 없든 401
- 단위(`DiscordAttendanceServiceTest`): 회차 선택 경계 — 진행 중 우선, ±2h 안/밖, 종료된 회차만,
  후보 2건, 분반 2개, 403 일 때 회차를 시작시키지 않는지, 하차한 전 반장 403
- 단위: `LATE`·`EXCUSED` 를 덮어쓰지 않고 `ABSENT` 만 올리는지, 미연동 유저가 `unmatched` 인지
- 단위: 클럽 두 기수 — 말일 23:59 KST 는 이번 달 기수, 1일 0시 KST 는 다음 달 기수, 그 달 기수가 없으면 404 (시계를 고정한다)
- 통합: 클럽의 연결을 만든 지난 기수가 아니라 오늘이 속한 달의 기수에 찍히는지, 그 달 기수가 없으면 404 인지
- **봇 없이 전부 돌아간다.** 마이그레이션은 빈 MySQL 8 + `ddl-auto=validate` 부팅으로 따로 확인했다
  (`backend-migration-check` 와 같은 절차)

## 퍼널·계측

해당 없음 — 디스코드 일괄 출석은 봇 → 서버 수신이라 분석 이벤트가 없다.

## 미확정

- **클럽에 그날이 속한 달의 기수가 없을 때** (기획 확인 필요, 2026-12-16) — 지금은 404 로 아무 기수에도 찍지 않는다(「기수 고르기」).
  봇은 404 를 「아직 백오피스에 연결되지 않았습니다」로 옮기므로, 이 경우 반장이 보는 안내가 실제 이유(이번 달 기수 없음)와 다르다. 봇 문구는 이번 변경에서 건드리지 않았다
- **그 달 기수가 미공개(`DRAFT`)일 때** (기획 확인 필요) — 상태는 보지 않고 찍는다. 다음 달 기수를 만들고 공개하지 않은 채 1일이 되면, 이어서 참여한 사람의 출석이 미공개 기수에 쌓인다

- ~~**`STUDY_DISCORD_LINK` 행을 누가 만드는가.**~~ 해소됐다 — 스터디 등록이 봇의
  `create-study` 를 부르고 응답을 저장한다 (#145). 봇이 실패해도 스터디 등록은 되고, 연결은
  `POST /api/admin/studies/{id}/discord-link` 로 다시 붙인다. 계약은
  [discord-study-link/spec.md](../discord-study-link/spec.md).
- **재시도 중 회차가 바뀌면 멱등하지 않다.** 첫 요청이 M1 에 찍고 응답이 유실된 뒤 M1 이 끝나고
  M2 가 ±2h 안으로 들어오면, 같은 스냅샷을 재전송했을 때 M2 에도 찍힌다. 유니크 키가 달라 DB 가
  막지 못한다. 멱등 보장은 **"고른 회차가 그대로인 동안"** 으로 좁혀 읽어야 한다. 넓히려면 봇이
  커맨드마다 고유 event ID 를 보내고 백엔드가 선택한 회차를 같이 저장해야 한다.
- **회차의 주기 경계** (토 시작이면 토→금이 한 회차인지 등, #111 리뷰 Q3). 이 스펙은 회차를 주 단위로
  계산하지 않고 `STUDY_MEETING` 행의 `SCHEDULED_AT` 만 본다. 그 행을 어떤 주기로 만들지는
  [STUDY_GROUP](../../docs/erd/STUDY_GROUP.md) § 미확정 의 `WEEKDAY` 컬럼과 Notion 52
  「스터디 미팅(회차) 등록」 소관이다.
- **재시도 중 회차가 바뀌는 경우에 봇이 보탤 수 있는 것.** 위 멱등 항목을 넓히려면 봇이
  커맨드마다 고유 event ID 를 보내야 한다. 지금은 보내지 않는다 — 반장이 같은 회차 안에서
  두 번 치는 흔한 경우는 이미 안전하고, 회차가 갈리는 경우는 아직 실제로 겪지 않았다.

## 봇이 정하는 것

계약에 없지만 커맨드를 만들려면 정해야 했던 것들이다. 전부 봇 안에서 끝나므로 백엔드는
알 필요가 없지만, 왜 그렇게 굳었는지는 남겨 둔다.

| 정한 것 | 왜 |
|---|---|
| **음성 채널의 내장 채팅에서만 받는다** | 한 채널이 전부를 정한다 — 접속자가 명단, 그 채널의 카테고리가 `discordStudyId`, 응답이 가는 자리가 바로 그 사람들이 보는 곳. 아무 텍스트 채널에서나 받으면 반장이 B 스터디 공부방에 앉아 A 스터디 로비에서 칠 수 있고, 그러면 **B 의 참석자 명단이 A 의 로비에 뜬다** |
| `create-study` 가 만드는 `로비-{스터디}` 도 막힌다 | 판단 기준이 스터디 소속이 아니라 채널 종류다 |
| **봇 계정은 `discordUserIds` 에 넣지 않는다** | 공부방에 앉아 있는 봇이 `unmatched` 로 돌아와 "계정 미연동 N명" 을 오염시킨다. 사람은 백엔드가 `notParticipant` 로 걸러 주지만 봇은 봇이 걸러야 한다 |
| **결과는 멘션이 아니라 닉네임으로 적는다** | `unmatched`·`notParticipant`·`noMeeting` 은 문제를 알리는 목록이지 호출하는 게 아니다. `AllowedMentions.none()` 으로 한 번 더 막는다 |
| **404 는 "아직 백오피스에 연결되지 않았습니다" 로 옮긴다** | 봇이 보내는 카테고리 ID 는 디스코드가 준 값이라 형식이 틀릴 수 없다. 그래서 404 는 사실상 `STUDY_DISCORD_LINK` 에 행이 없다는 뜻 하나뿐이었다. 2026-12-16 부터는 클럽에 그날이 속한 달의 기수가 없을 때도 404 다 (위 「미확정」) |

`discordStudyId` 는 커맨드를 받은 음성 채널의 `category_id` 라 추가 조회가 없다.

## 백엔드가 정하고 알리는 것

봇 구현 전에 합의가 필요한 건 아래 세 개고, 근거가 전부 백엔드 쪽에 있어 여기서 정했다.
바꿔야 할 이유가 있으면 알려주시면 된다.

| 정한 것 | 값 | 왜 백엔드가 정하나 |
|---|---|---|
| 회차 선택 | 진행 중 > `now ±2h` 예정 회차 자동 시작 | 근거인 `START_AT`/`END_AT` 이 백엔드에만 있다 |
| 호출자 검증 | 요청에 `callerDiscordUserId` 포함, 백엔드가 반장 여부 확인 | 봇 역할은 길드 전체 하나라 스터디를 구분 못 한다 |
| 서비스 인증 | `X-API-Key` 단일 키, `discord.api-key` 프로퍼티로 주입 | 키가 비면 **아무도 통과시키지 않는다** — 설정 누락이 공개 엔드포인트가 되지 않게 |

`±2h` 는 운영 정책이라 상수 하나(`DiscordAttendanceService.MEETING_PICK_WINDOW`)로 뒀다.
스키마와 무관하니 쓰다가 좁히거나 넓히면 된다.
