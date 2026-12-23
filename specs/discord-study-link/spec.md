# 스터디 ↔ 디스코드 연결 Spec

> ERD: [STUDY_DISCORD_LINK](../../docs/erd/STUDY_DISCORD_LINK.md) · [STUDY_PROGRAM](../../docs/erd/STUDY_PROGRAM.md) · [STUDY](../../docs/erd/STUDY.md) · [ACCOUNT](../../docs/erd/ACCOUNT.md)
> 봇 계약: [create-study](../../docs/discord-development-guide/api/create-study.md) · [summary](../../docs/discord-development-guide/api/summary.md) · [common-header](../../docs/discord-development-guide/api/common-header.md)
> 관련 스펙: [discord-attendance/spec.md](../discord-attendance/spec.md) — 이 테이블을 읽는 쪽
> Story PRD: [스터디 등록](../../01-planning/stories/study-create/PRD.md) (ST-001) — 등록하면 디스코드 채널이 따라 생긴다
> 생성일: 2026-09-29
> 갱신: 2026-12-16 — 연결을 기수가 아니라 프로그램에 건다 (V81, ZAPP #235). 아래 「프로그램 단위 연결」
> 상태: 구현완료
> 이슈: Notion 134 「[기능] Discord DB Table in BE」 남은 절반 (테이블은 #143 에서 생겼다)

## WHAT

스터디를 등록하면 백엔드가 봇의 `POST /api/v1/studies`(create-study)를 불러 디스코드에 카테고리·채널·역할을
만들고, 돌아온 `discordStudyId` · `discordRoleId` 를 `STUDY_DISCORD_LINK` 에 저장한다.
지금은 이 흐름이 없어서 테이블이 늘 비어 있고, 테이블을 읽는 디스코드 출석(`!출석체크`)이 전부 404 다.

새로 만드는 건 **봇 클라이언트 하나**, **스터디 등록 뒤에 붙는 호출 한 줄**, **실패했을 때 다시 붙이는 엔드포인트 하나**다.
처음에는 V21 의 `STUDY_ID` 에 걸었고, V81 에서 `PROGRAM_ID` 로 옮겼다 (아래 「프로그램 단위 연결」).

## 엔드포인트 목록

| Method | Path | 설명 | 인증 | 상태 |
|--------|------|------|------|------|
| POST | /api/admin/studies | 스터디 등록 — **바뀐 점: 커밋 뒤 봇 호출** (옛 `POST /api/studies` 에서 옮김) | ADMIN | 구현완료 |
| POST | /api/admin/studies/{studyId}/discord-link | 디스코드 연결 (재시도) | ADMIN | 구현완료 |

## 프로그램 단위 연결 (2026-12-15 결정, ZAPP #235)

클럽은 달이 바뀌어도 디스코드 카테고리 · 역할을 그대로 쓴다. 연결이 기수 하나(첫 기수)에 걸려 있으면 다음 달 기수(#172 · [club-cohort](../club-cohort/spec.md))에서
새 신청자에게 역할이 붙지 않고, 다음 달이 시작돼도 디스코드 출석이 이전 기수로 간다. 그래서 연결은 **프로그램**(`STUDY.PROGRAM_ID`)에 걸고,
어느 기수의 일인지는 읽는 쪽이 정한다. 일반 스터디는 프로그램 하나에 기수 하나라 결과가 이전과 같다.
연결을 기수마다 옮기는 일 · 스케줄러는 두지 않는다 ([#628 결정](https://github.com/StudyClub-PlusPlus/studyclub-engineering/pull/628#issuecomment-7725270788)).

| 읽는 곳 | 고르는 기준 | 코드 |
|---|---|---|
| 연결 · 재연결 | 기수의 프로그램에 연결이 있으면 봇을 부르지 않는다 (등록: 건너뜀 INFO, 재연결: 409) | `StudyDiscordLinkService` |
| 역할 부여 | 들어온 기수의 프로그램 연결로 준다. 공개 뒤 새 신청자도 바로 받는다 | `StudyRoleSyncListener` |
| 역할 회수 | 참여 중단(`withdrawn`) 때 같은 프로그램의 **어느 기수에든** `ACTIVE` 면 둔다. 어느 기수에도 `ACTIVE` 가 아닐 때만 뗀다 (1월 기수 참여 중에 2월 기수에서 중단해도 둔다). 1월 기수가 끝나 완료(`COMPLETED`)로 넘어갈 때는 떼지 않는다 — 완료는 role 을 회수하지 않는다 ([study-participant](../study-participant/spec.md) 「기획 결정」) | `StudyRoleSyncListener` |
| 디스코드 출석 | 클럽은 같은 프로그램 기수 중 **그날(KST)이 속한 달**(`COHORT_MONTH`)의 기수. 말일까지는 이전 기수, 1일부터는 다음 기수. 스터디는 프로그램의 기수 | `DiscordAttendanceService` ([discord-attendance](../discord-attendance/spec.md) 「기수 고르기」) |
| 공지 디스코드 전송 · 탈퇴 ops 알림 · 상세 `discordLinked` | 그 기수의 프로그램 연결 | `StudyNoticeDiscordGate` · `StudyNoticeDiscordRecorder` · `OpsAlertListener` · `StudyService` |
| 기수 삭제 | 같은 프로그램에 다른 기수가 남아 있으면 연결을 두고, 마지막 기수를 지울 때만 지운다 | `StudyService.delete` |

**칼럼을 옮긴 이유** — 연결을 기수에 둔 채 같은 프로그램의 연결을 찾아 쓰는 방법도 있었다. 그러면 연결이 첫 기수의 `STUDY_ID` 에 걸려 있어서
그 기수를 지우는 순간 클럽 전체의 연결이 사라진다. 그리고 한 프로그램에 연결 행이 둘 이상 생길 수 있어 「어느 행이 클럽의 연결인가」를 읽을 때마다 골라야 한다.
`PROGRAM_ID` 에 `UNIQUE` 를 걸면 둘 다 생기지 않는다.

**V81 이 기존 행을 옮기는 방법** — 행마다 그 기수의 `PROGRAM_ID` 를 채운다. 기수가 지워져 남은 행은 지운다(기수 삭제가 연결도 지워 와서 보통은 없다).
한 프로그램에 행이 둘 이상이면(기존 클럽에 새 기수를 등록하며 카테고리를 또 만든 경우) 먼저 만든 행만 남긴다. 지운 행의 카테고리 · 역할은 디스코드에 남는다.

**동시 연결** — 같은 클럽의 두 기수에서 동시에 다시 연결하면, 저장 직전 스터디 행에 이어 프로그램 행을 잠그고 연결을 다시 확인한다. 늦은 쪽은 409 이고
디스코드에 만든 카테고리는 ERROR 로그에 ID 를 남긴다 (아래 「알려진 한계」와 같다).

## 결정

정답이 하나가 아닌 것들이다. 전부 **가장 단순하고 되돌릴 수 있는 쪽**을 골랐다.

### 1. 호출 시점 — 스터디 등록 트랜잭션이 커밋된 **뒤에**, 같은 요청 안에서

`StudyController.create` 가 `studyService.create`(트랜잭션)를 끝낸 다음 봇을 부른다.

- **트랜잭션 안에 넣지 않는다.** 봇은 Discord 를 여섯 번 부르고 레이트 리밋에 걸리면 응답이 느려진다
  (429 가 밖으로 안 나온다 — create-study.md). 그동안 DB 커넥션을 잡고 있게 된다.
  더 나쁜 건 순서다: 봇이 성공했는데 우리 쪽이 롤백되면 디스코드에 고아 카테고리가 남고, 봇이 이름을
  `COMPLETED` 로 잡고 있어서 같은 이름으로 다시 만들 수도 없다.
- **커밋 뒤에 부르면** 반대 방향의 실패만 남는다: 스터디는 있는데 연결이 없다. 이건 정상 상태다 —
  ERD 가 이미 `1 : 0..1`(연결 없는 스터디가 정상)로 정해 두었다. 그리고 아래 재시도 엔드포인트로 복구된다.
- **비동기로 빼지 않는다.** 이벤트·큐가 이 프로젝트에 아직 없고, 봇 호출은 평소 수 초다. 등록 응답이
  그만큼 늦어지는 걸 받아들인다. 읽기 타임아웃 30초가 상한이다.
- 저장은 봇 응답을 받은 뒤의 짧은 트랜잭션 하나다. 그 안에서 `STUDY` 행을 잠가(`SELECT … FOR UPDATE`) 스터디가 아직 있는지 보고,
  이어 `STUDY_PROGRAM` 행을 잠근 뒤 다른 요청(같은 프로그램의 다른 기수 포함)이 먼저 연결하지 않았는지 다시 보고 저장한다
  (위 「프로그램 단위 연결」의 동시 연결). 스터디 삭제도 같은 `STUDY` 행을 먼저 잠그므로,
  봇을 기다리는 사이 스터디가 지워져도 지운 스터디에 연결이 생기지 않는다 (그 경우 `404`, 디스코드 쪽은 ERROR 로그).

### 2. 실패 처리 — 스터디는 만들고, 연결만 비워 둔다

등록 경로에서는 봇 호출이 **어떻게 실패해도 201 은 그대로** 나간다. 실패는 WARN 로그로 남긴다.

- 디스코드는 스터디 운영 도구지 스터디의 존재 조건이 아니다. 봇이 죽었다고 스터디 등록이 막히면
  디스코드와 무관한 운영까지 멈춘다.
- **다시 붙이는 수단**은 `POST /api/admin/studies/{studyId}/discord-link` 다. 등록 경로와 같은 호출을 하되
  실패를 삼키지 않고 에러로 돌려준다. 이름을 바꿔 보낼 수 있다 (아래 3).

### 3. studyName — `STUDY.TITLE` 을 보낸다. 409 는 이름을 바꿔 재시도한다

- 봇은 이 이름을 카테고리·역할 이름으로 **그대로 사람에게 보여 준다.** 그러니 사람이 붙인 제목이 맞다.
  `STUDY.TITLE` 은 최대 30자라 봇 한도(96자)를 넘지 않는다.
- 디스코드에 같은 이름의 카테고리가 이미 있으면(예: 같은 제목으로 복제한 스터디) 봇이 **409** 를 준다. 클럽의 다음 기수는 프로그램이 이미
  연결돼 있으면 그 연결을 같이 써서 봇을 부르지 않는다 (위 「프로그램 단위 연결」). 이름에 ID·기수 번호를 자동으로 붙이는
  규칙은 만들지 않는다 — 디스코드에 보이는 이름 규칙은 운영이 정할 일이고, 한번 정하면 되돌리기 어렵다.
  대신 등록 경로에서는 연결을 비워 두고, 재시도 엔드포인트의 `studyName` 으로 다른 이름(예: `알고리즘 스터디 2기`)을
  보내게 한다.
- 봇의 409 가 전부 이름 중복은 아니다. `DISCORD_CONFIG_GUILD_ID` 설정이 없어도 409 이고
  `detail` 로만 구분된다. `detail` 에 `with this name` 이 있을 때만 이름 중복(`409 CONFLICT`, 이름을 바꾸라는 안내)으로 보고,
  나머지 409 는 봇 설정 문제(`503`)로 본다. 설정 문제에 이름을 바꾸라고 하면 고칠 수 없는 걸 고치라는 말이 된다.
- ⚠️ 이름 중복 409 는 다시 두 경우가 섞여 있다: (a) 진짜 다른 스터디가 그 이름을 쓰고 있음, (b) 우리 요청이 봇에서 성공했는데
  응답을 못 받음(타임아웃). (b) 에서 새 이름으로 재시도하면 디스코드에 한 벌이 더 생긴다. 봇 409 바디에 기존 ID 가
  없어서 백엔드는 둘을 구분할 수 없다 — 봇 계약의 미정 사항 그대로다 (create-study.md §미정 사항).

### 4. 이미 연결된 스터디를 다시 호출하면 — 봇을 부르지 않고 409

연결은 프로그램에 걸리므로 「이미 연결됨」은 같은 프로그램의 다른 기수가 연결한 경우도 포함한다 (클럽의 다음 기수).
`PROGRAM_ID` 가 UNIQUE 라 두 번째 행은 어차피 못 들어간다. 봇을 먼저 부르고 저장에서 실패하면 디스코드에
고아 카테고리만 생긴다. 그래서 **봇 호출 전에** 연결이 있는지 보고 있으면 `409 CONFLICT` 로 끝낸다.
연결을 바꾸는(끊고 다시 붙이는) 기능은 만들지 않는다 — 봇에 스터디 삭제 API 가 없어서 끊어도 디스코드 쪽은 남는다.

### 5. 봇이 없는 환경 — 설정이 비어 있으면 부르지 않는다

`discord.bot-url`(env `DISCORD_BOT_URL`) 이나 `discord.api-key`(env `DISCORD_API_KEY`) 가 비어 있으면
등록 경로는 봇을 **부르지 않고** INFO 로그만 남긴다. 로컬·테스트·봇이 아직 없는 stage 에서 등록이 그대로 된다.
재시도 엔드포인트는 같은 상황에서 `503 EXTERNAL_SERVICE_ERROR` 를 준다 (`GoogleOAuthClient` 와 같은 결).

- API 키는 봇 → 백엔드 방향(`/api/discord/**`)에서 이미 쓰는 `discord.api-key` 를 그대로 쓴다.
  봇 계약이 "백엔드도 같은 값을 읽어 헤더에 싣는다" 고 정해 두었다 (common-header.md §X-API-Key).
- 둘 다 `application.yml` 에 넣지 않는다. `@Value` 기본값이 빈 문자열이고, 값은 배포 시 env 로 주입한다.

### 6. `X-Discord-User-ID` — 요청한 ADMIN 의 `ACCOUNT.DISCORD_ID`

봇은 요청자를 검사하지 않는다 — 누가 디스코드 스터디를 만들 수 있는지는 백엔드가 ADMIN 권한으로 정한다.
그래도 헤더는 필수라, 시스템 계정 ID 를 따로 두지 않고 스터디를 등록한 사람의 디스코드 ID 를 보낸다.
그 계정에 `DISCORD_ID` 가 없으면 봇을 부르지 않는다 (등록 경로: WARN 로그 / 재시도: `409`).

## 스터디 등록 — `POST /api/admin/studies` 의 바뀐 점

요청·응답·에러는 [study/spec.md](../study/spec.md) 그대로다. 201 을 돌려주기 직전에 봇을 한 번 부른다.

| 상황 | 스터디 | 연결 | 응답 | 로그 |
|------|--------|------|------|------|
| (스펙작성중, 2026-12-23) 저장된 채널 주소 있음 — 봇을 부르지 않는다 | 생성 | 없음 | 201 | INFO |
| 봇 설정 없음 | 생성 | 없음 | 201 | INFO |
| 요청자 `DISCORD_ID` 없음 | 생성 | 없음 | 201 | WARN |
| 봇 201 | 생성 | **생성** | 201 | INFO |
| 봇 409 · 4xx · 5xx · 타임아웃 · 연결 거부 | 생성 | 없음 | 201 | WARN (재시도 경로 안내) |

## 디스코드 연결 (재시도)

### 기본 정보

- **Method**: POST
- **Path**: `/api/admin/studies/{studyId}/discord-link`
- **인증**: 필요 — ADMIN (`StudyCaptainGuard.assertCaptain`, 스터디 등록과 같은 게이트)
- **설명**: 연결이 없는 스터디에 봇 create-study 를 불러 연결을 만든다
- **변경 예정(스펙작성중, 2026-12-23 오너 결정)**: 그 기수의 `STUDY.DISCORD_CHANNEL_URL` 이 있으면(공백만 있는 값 제외) 봇을 부르지 않고 `409 CONFLICT` 로 거절한다. 주소를 지우고 저장하면 만들 수 있다. 스터디 등록 직후의 자동 연결에도 같이 적용한다 (위 「스터디 등록」 표).

### Path Parameters

| 이름 | 타입 | 설명 |
|------|------|------|
| studyId | Long | 스터디 ID |

### Request Body (선택)

```json
{ "studyName": "알고리즘 스터디 2기" }
```

| 필드 | 타입 | 필수 | 제약 | 설명 |
|------|------|------|------|------|
| studyName | String | N | 공백 아님, 96자 이하 | 디스코드에 만들 이름. 없으면 `STUDY.TITLE`. 앞뒤 공백은 자른다 |

바디 자체를 생략해도 된다.

### Response — 201

```json
{ "discordStudyId": "1327394882193883136", "discordRoleId": "1327394882193883140" }
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| discordStudyId | String | N | 디스코드 카테고리 ID (snowflake) | STUDY_DISCORD_LINK.DISCORD_STUDY_ID |
| discordRoleId | String | N | 스터디 전용 역할 ID (snowflake) | STUDY_DISCORD_LINK.DISCORD_ROLE_ID |

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 400 | INVALID_INPUT | `studyName` 이 공백이거나 96자 초과 |
| 401 | UNAUTHORIZED | 토큰 없음·무효 |
| 403 | FORBIDDEN | ADMIN 아님 |
| 404 | NOT_FOUND | 스터디 없음 |
| 409 | CONFLICT | 이미 연결됨 — 같은 프로그램의 다른 기수가 연결한 경우 포함 (봇을 부르지 않는다) |
| 409 | CONFLICT | 요청자 계정에 `DISCORD_ID` 없음 (봇을 부르지 않는다) |
| 409 | CONFLICT | (스펙작성중) 저장된 채널 주소가 있음. 메시지 「채널 주소가 있어 만들 수 없습니다. 주소를 지우고 저장해 주세요.」 (봇을 부르지 않는다) |
| 404 | NOT_FOUND | 봇을 기다리는 사이 스터디가 삭제됨 (디스코드 쪽은 만들어졌고 ERROR 로그에 ID) |
| 409 | CONFLICT | 봇 409 이름 중복 — 디스코드에 같은 이름이 있거나 만드는 중. `studyName` 을 바꿔 재시도 |
| 409 | CONFLICT | 봇을 기다리는 사이 다른 요청(같은 프로그램의 다른 기수 포함)이 먼저 연결함 (디스코드 쪽은 ERROR 로그에 ID) |
| 503 | EXTERNAL_SERVICE_ERROR | 백엔드 봇 설정 없음·API 키 형식 오류, 봇 설정 409, 그 밖의 봇 에러(400·401·403·404·502·503), 타임아웃, 응답 ID 가 snowflake 가 아님 |

봇의 에러 `detail` 은 응답에 싣지 않는다 (길드·역할 ID 같은 봇 내부 사정이다). 서버 로그에만 남긴다.
예상 밖 예외는 메시지를 로그에 남기지 않는다 — 키 끝에 개행이 붙으면 JDK 가 헤더 값(= API 키)을 통째로 예외 메시지에 싣는다.

## 봇 호출 로그 (STD-06)

`DiscordBotClient.execute()` 가 모든 봇 호출을 중계하며 아래 포맷으로 남긴다.

| 상황 | 레벨 | 포맷 |
|------|------|------|
| 성공 | INFO | `op={} requester={} studyId={} status=ok elapsedMs={}` |
| 실패 | WARN | `op={} requester={} studyId={} status=failure reason={} elapsedMs={}` |

- `op`: 봇 엔드포인트 이름 — `create-study` · `assign-role` · `remove-role` · `assign-navigator-role` · `remove-navigator-role` · `get-study-channels` · `send-message` · `send-alert-message` · `send-announcement-message`
- `requester`: `X-Discord-User-ID` 값 (캡틴 디스코드 ID 또는 시스템 아이디)
- `studyId`: `discordStudyId` (없으면 `null`)
- `reason`: `CONFLICT` · `EXTERNAL_SERVICE_ERROR` · `HTTP-{상태코드}` · `봇_응답없음` · `요청생성_오류`

남기지 않는 것: 메시지 본문, API 키, Discord 토큰.

스터디 생성에는 성공 후 ID 쌍 로그가 하나 더 붙는다:
```
INFO op=create-study discordStudyId={} discordRoleId={}
```

## 봇 호출 — 백엔드가 보내는 것

```
POST {DISCORD_BOT_URL}/api/v1/studies
Content-Type: application/json
X-API-Key: {DISCORD_API_KEY}
X-Discord-User-ID: {요청자 ACCOUNT.DISCORD_ID}
Idempotency-Key: {호출마다 새 UUID v4}

{ "studyName": "..." }
```

- **자동 재시도는 하지 않는다.** 봇은 같은 이름의 두 번째 요청에 409 를 주므로 재시도해도 ID 를 받을 수 없다.
- 타임아웃: 연결 3초, 읽기 30초.
- 응답의 두 ID 는 `^[0-9]{17,20}$` 로 검증한 뒤 저장한다 (컬럼이 `VARCHAR(20)` 이고, 봇도 신뢰 경계 밖이다).

## 퍼널·계측

해당 없음 — 스터디 ↔ 디스코드 채널 연결이다. 개인 계정 연동 이벤트 `My Discord Connected` 와는 다르다.

## 백오피스 연결 상태 · 다시 연결 (DSC-10)

- 상세 응답의 `discordLinked`는 그 기수가 속한 프로그램의 `STUDY_DISCORD_LINK` 행 존재 여부다. 채널 URL 입력 여부와는 별개다. 클럽의 다음 기수는 만들자마자 `true` 다.
- **화면 변경 예정(스펙작성중, 2026-12-22, [study-edit PRD](../../01-planning/stories/study-edit/PRD.md) 6)**: 버튼 이름은 「채널 만들기」, 늘 보이되 연결됐거나 저장된 `discordChannelUrl` 이 있으면 잠근다. 미연결인데 주소가 있으면 「주소를 지우고 저장하면 만들 수 있습니다.」를 보인다. API 도 같은 조건에서 거절한다 (아래 「디스코드 연결 (재시도)」, 2026-12-23).
- 이번 구현은 미연결(`false`) 스터디에 「다시 연결」 버튼을 표시한다. 자동 연결 실패와 봇 설정 미비로 건너뛴 경우를 구분하지 않는다. 원인 구분이나 봇 설정 표시 기능은 포함하지 않는다.
- 창에는 스터디 제목을 기본 이름으로 채운다. 운영자가 디스코드 생성용 이름(앞뒤 공백 제거 후 1~96자)을 바꿔 `studyName`으로 보낼 수 있다. 스터디 제목은 수정하지 않는다.
- 실패하면 입력과 오류를 유지해 재시도할 수 있다. 연결이 확인되면 창을 닫는다. POST 성공은 상세 캐시에도 먼저 반영하며, 후속 조회가 일시적으로 실패하면 연결 상태를 유지하고 조회 재시도를 제공한다. 401·403·404에는 캐시 상세를 보여 주지 않는다.
- 이전 요청의 응답을 받지 못했다면 이름을 바꾸기 전에 디스코드 생성 여부를 확인하도록 안내한다.

## 늦게 연결된 스터디 — 기존 참여자 role 동기화 (DSC-11)

`link()` 로 연결을 저장한 직후, 이미 `ACTIVE` 상태인 참여자에게 디스코드 role 을 부여한다.
스터디 생성 시점에 봇 연결이 실패하여 나중에 재시도 엔드포인트로 연결한 경우, 기존 참여자가 음성 채널에 들어가지 못하는 문제를 해소한다.

### 동작

1. `STUDY_PARTICIPANT` 에서 해당 스터디와 **같은 프로그램의 모든 기수**의 `ACTIVE` 참여자 목록을 조회한다 (연결이 프로그램 단위라서다).
2. 각 참여자의 `ACCOUNT.DISCORD_ID` 를 조회하고, `DISCORD_ID` 가 없는 계정은 건너뛴다.
3. 디스코드 연동 계정이 하나도 없으면 INFO 로그만 남기고 종료한다.
4. 100명 단위 배치로 봇의 `assign-role` 을 호출한다. 요청자(`X-Discord-User-ID`)는 봇의 시스템 사용자 ID(`DiscordBotClient.systemUserId()`)를 사용한다.
5. 배치 내 일부 실패는 WARN 로그로 남기고 나머지 배치는 계속 진행한다.
6. 전체 호출이 `RuntimeException` 으로 실패해도 던지지 않는다 — 연결은 이미 저장됐고, 어긋난 role 은 손으로 맞춘다 (WARN 로그).

### 제약

- 등록 경로(`linkAfterCreate`)와 재시도 엔드포인트(`link`) 모두 적용된다.
- role 부여 실패는 연결 저장 성공 여부에 영향을 주지 않는다.
- `PENDING` · `WITHDRAWN` · `REJECTED` 상태 참여자는 대상에서 제외된다.

## 스터디 디스코드 주소 자동 채우기 (2026-11-25)

연결을 저장한 직후 `STUDY.DISCORD_CHANNEL_URL` 이 비어 있으면 봇 `get-study-channels` 로 방금 만든 카테고리의 채널을 읽어
**첫 텍스트 채널** 주소 `https://discord.com/channels/{DISCORD_CONFIG_GUILD_ID}/{채널 ID}` 로 채운다.

- 캡틴 · 운영진이 넣어 둔 주소는 덮어쓰지 않는다 (스터디 행을 잠그고 다시 확인한 뒤 쓴다)
- 길드 ID 설정이 없거나 텍스트 채널이 없거나 봇 조회가 실패하면 비워 둔다 — WARN 로그만, 연결은 성공이다
- 등록 경로(`linkAfterCreate`)와 재시도 엔드포인트(`link`) 모두 적용된다

## 알려진 한계

- **봇 성공 뒤 저장 실패** (DB 장애, 두 재시도가 동시에 다른 이름으로 들어와 늦은 쪽, 기다리는 사이 스터디 삭제) → 디스코드에 카테고리가 남고
  연결은 없다. ERROR 로그에 두 ID 를 남긴다. 수동으로 행을 넣어 붙인다 — 기존 ID 로 연결만 만드는 엔드포인트는 아직 없다.
- **스터디 삭제** 는 그 프로그램의 마지막 기수일 때만 연결 행을 지운다. 디스코드 카테고리·역할은 남는다 (봇에 삭제 API 가 없다).
