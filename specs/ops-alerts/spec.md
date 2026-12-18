# 운영자 알림 (ops alerts)

> 상태: 2단계 구현(등급별 라우팅, 2026-11-20) · 코드: `backend/api/src/main/java/com/studyclub/api/ops/` (`OpsAlertListener` 구독 → `OpsAlertNotifier` 전송)
>
> 이벤트 정의·발행 규칙은 [domain-events](../domain-events/spec.md)

## 왜

서비스 초반에는 가입·신청이 한 건 한 건 의미가 있다. 운영자가 DB 나 백오피스를 열어 보지 않아도
"방금 누가 가입했고 어떤 스터디에 신청이 들어왔는지" 를 운영 디스코드 채널에서 바로 보게 한다.

제품 소식(info)과 고장(warn·error)은 읽는 사람도 급한 정도도 달라 채널을 나눈다. stage 알림은 팀 채널로 가지 않는다.

## 등급과 목적지

| 등급 | 무엇 | 운영 | stage · beta |
|---|---|---|---|
| `INFO` | 제품 이벤트 (가입 · 신청 · 탈퇴) | 운영자 모음 채널(제품 소식) **+** 팀 운영 채널 | 운영자 모음 채널(제품 소식)만, 제목 `[Stage] ` |
| `WARN` | 사람이 그날 볼 것 (재시도 소진 · 외부 연동 거절) | 운영자 모음 채널(장애) | 〃 |
| `ERROR` | 사용자 피해 (배치 실패 등) | 운영자 모음 채널(장애), 색으로 WARN 과 구분 | 〃 |

판정 한 문장: 못 보면 무엇이 깨지나. 아무것도 안 깨지면 INFO, 오늘 사람이 손대야 하면 WARN, 사용자가 이미 피해를 보면 ERROR.

| env | 운영 | stage · beta | 비면 |
|---|---|---|---|
| `OPS_INFO_WEBHOOK_URL` | 제품 소식 채널 | 같은 값 | INFO 안 보냄 |
| `OPS_WARN_WEBHOOK_URL` | 장애 채널 | 같은 값 | WARN · ERROR 안 보냄 |
| `OPS_TEAM_WEBHOOK_URL` | 팀 운영 채널 | **넣지 않는다** | 팀 채널 안 보냄 |
| `OPS_DISCORD_WEBHOOK_URL` | 옛 이름. `OPS_TEAM_WEBHOOK_URL` 이 없을 때만 팀 채널로 읽는다 | 넣지 않는다 | — |

- 라우팅 표는 `OpsAlertNotifier.ROUTES` 한 곳. stage 를 팀 채널에서 빼는 건 배포 env 로 한다(코드에 환경 분기 없음)
- 팀 채널은 조용시간(KST 23:00–10:00)에 보내지 않고 버린다. 이 서비스엔 알림 큐가 없다. 운영자 모음 채널 둘은 언제든 보낸다
- 목적지마다 따로 보낸다. 한 곳이 실패해도 나머지는 간다

## 계약

| 항목 | 값 |
|---|---|
| 설정 | 위 env 표 (→ `ops.info-webhook-url` · `ops.warn-webhook-url` · `ops.team-webhook-url` · `ops.discord-webhook-url`). **전부 비어 있으면 아무것도 하지 않는다** |
| 환경 표시 | `APP_ENV` (→ `ops.env`, 기본 `local`). 제목 접두어 — `production` 없음 · `stage` `[Stage] ` · `beta` `[Beta] ` · 그 밖 `[Local] ` |
| 채널 | 운영자 모음 채널은 모든 환경이 같다. 접두어 `[Stage] ` · `[Beta] ` 와 서비스 표시 `[StudyClub]` 로 구분한다 |
| 페이로드 | 임베드 한 장 `{"embeds":[{"title":"<접두어>[StudyClub] <제목>","color":<int>,"fields":[{"name","value","inline":false}],"footer":{"text":"info|warn|error"},"timestamp":<ISO>}],"allowed_mentions":{"parse":[]}}` |
| 색 | INFO `0x2ECC71` · WARN `0xE67E22` · ERROR `0xE74C3C`. footer 에 등급 글자 |
| 한도 | 필드 값 1000자, 필드 10개 (넘치면 자르고 버린다) |
| 전송 | `OpsAlertListener` 가 커밋 뒤(`AFTER_COMMIT`)·`@Async` 스레드에서 부른다. 3초 타임아웃, 예외를 던지지 않는다. 실패는 warn 로그(예외 종류만 — URL 은 토큰이라 로그에 남기지 않는다) |
| 트랜잭션 | 롤백된 가입·신청은 이벤트가 전달되지 않아 알리지 않는다 |
| 개인정보 | 닉네임은 그대로. 이메일은 `ab***@domain.com` 으로 가린다. 토큰·비밀번호·전화번호는 싣지 않는다 |

## 이벤트

| 알림 | 구독 이벤트 | 등급 | 필드 |
|---|---|---|---|
| 신규 가입 | `UserRegisteredEvent` (온보딩 최초 완료) | INFO | 닉네임 · 이메일(마스킹) — 커밋된 계정 행에서 읽는다 |
| 스터디 신청 메일 예약 누락 | `StudyApplicationMailSkipped` | WARN | 스터디 ID · 최근 신청 ID · 조건 · 사유 · 최근 시각 · 누락 건수. 신청자 이름·연락처 없음 |
| 웹 알림 생성 실패 | (구독 이벤트 없음 — 전달기가 직접 보낸다) | ERROR | 발생 건 ID · 알림 종류 · 시도 횟수(5). 5번째 실패로 `FAILED` 가 될 때 한 번만. 수신자·본문은 없다 ([web-notification](../web-notification/spec.md)) |
| 스터디 신청 접수 | `StudyApplicationSubmitted` | INFO | 스터디(제목 #id) · 신청자 닉네임 · 신청 ID |
| 회원 탈퇴 | `AccountDeleted` | INFO | 닉네임 · 디스코드(핸들 (ID), 미연동이면 `미연동`) · 참여 중이던 스터디(탈퇴 직전 ACTIVE·COMPLETED, 줄마다 `제목 (#id) · <@&roleId> (roleId)`, 디스코드 연결이 없으면 `디스코드 미연결`, 알림 전에 스터디가 지워졌으면 `#id (삭제된 스터디)`) · 네비게이터(예/아니오). 계정 행은 커밋 뒤에 없으므로 이벤트 값으로 채우고, 스터디 제목·role ID 만 커밋된 행(`STUDY`·`STUDY_DISCORD_LINK`)에서 읽는다(role 은 그 스터디가 속한 프로그램의 연결). role 멘션은 `allowed_mentions` 가 비어 있어 아무도 부르지 않는다 |
| 행사 자동 메일 템플릿 없음 | `ClubEventMailTemplateMissing` ([event-mail M2](../event-mail/spec.md#템플릿이-없을-때-m2)) | WARN | 알림 조건(`EVENT_REGISTRATION_*`) · 행사 ID · 신청 ID 목록 · 건너뛴 메일 수(한 번의 처리에서 건너뛴 수 + 그 앞 창에서 묶인 수). 같은 (알림 조건, 행사) 는 10분에 한 번만 보내고, 그동안 묶인 건수는 다음 창의 첫 경보에 더한다. 묶음은 서버마다 따로 센다. 연락처는 싣지 않는다 |

**웹 알림 생성 실패 — 운영자 수동 복구 (T058).** 이 알림이 울리면 `WEB_NOTIFICATION_DISPATCH` 행이 `FAILED` 다. 다시 돌리기 전에 원인부터 본다. 원인이 그대로면 다시 `FAILED` 가 될 뿐이다.

1. 원인 확인: `SELECT ID, TYPE, ATTEMPT_COUNT, LAST_ERROR FROM WEB_NOTIFICATION_DISPATCH WHERE ID = ? AND STATUS = 'FAILED'` — `LAST_ERROR` 는 예외 클래스 이름이다. 코드·데이터 문제를 먼저 고친다.
2. 재처리: `UPDATE WEB_NOTIFICATION_DISPATCH SET STATUS = 'PENDING', ATTEMPT_COUNT = 0, LOCKED_AT = NULL, NEXT_ATTEMPT_AT = NOW(6), LAST_ERROR = NULL WHERE ID = ? AND STATUS = 'FAILED'`
3. 확인: 1분 안에 같은 행이 `DONE` 이 되고 `WEB_NOTIFICATION` 에 `DISPATCH_ID = ?` 행이 생겼는지 본다.

`STATUS` 만 되돌리면 안 된다. `ATTEMPT_COUNT` 가 5에 머물러 한 번만 다시 실패해도 곧바로 `FAILED` 가 되고, 횟수가 계속 쌓이면 다음 시도 시각의 시프트(`1L << ATTEMPT_COUNT`)가 한 바퀴 돈다. `FAILED` 가 아닌 행(진행 중 · `DONE`)에는 쓰지 않는다 — `WHERE` 의 `STATUS = 'FAILED'` 가 막는다. 이미 만든 알림은 유일 키로 건너뛰므로 다시 돌려도 중복되지 않는다.

**회원 탈퇴 알림의 용도** — 탈퇴는 디스코드 role 을 떼지 않는다. 받은 운영자가 위 스터디 role(네비게이터였으면 navigator role 도)을 손으로 정리하거나, 그냥 둔다. 그냥 두는 근거는 「스터디가 끝나면 role 도 같이 정리된다」는 디스코드 스쿼드 설명이다. 백엔드의 스터디 삭제(`StudyService`)는 봇에 삭제 API 가 없어 디스코드 role 을 남기므로, 이 보장은 백엔드가 하지 않는다. 프론트는 탈퇴 전에 스터디를 직접 정리하라는 안내를 보여준다 (2026-10-30 #02-squad-discord 합의). 참여 스터디를 읽어 role 을 하나씩 떼는 자동 정리는 봇 지연시간을 본 뒤 MVP 이후에 검토한다.

아직 없는 것 — 생기면 이 표에 추가한다.

- **신청 승인** — 승인(신청 → 참여자) API 가 아직 없다
- **출석 "첫" 이벤트** — 출석은 디스코드 봇·네비게이터가 회차마다 일괄로 올린다. 운영자가 알아야 할 "처음" 이 정의돼 있지 않다
- **결제** — 결제 기능이 없다

## 새 이벤트를 붙일 때

1. 사실이 이벤트로 없으면 [domain-events](../domain-events/spec.md) 규칙대로 만들어 서비스에서 발행한다
2. `OpsAlertListener` 에 `@Async @TransactionalEventListener(AFTER_COMMIT, fallbackExecution = true)` 메서드를 추가해 `notifier.send(Level, "제목", fields)` — 필드는 `LinkedHashMap` 으로 순서를 지킨다. 서비스에서 notifier 를 직접 부르지 않는다
3. 이 표에 한 줄 추가
4. 이메일은 `OpsAlertNotifier.maskEmail(...)`. 그 밖의 연락처·자격증명은 넣지 않는다

## 배포

위 env 표의 웹훅과 `APP_ENV` 를 **API 서버**(core-api) 배포 env 에 넣는다. 운영은 INFO · WARN · TEAM, stage 는 INFO · WARN 만. 값은 레포 밖 시크릿 저장소에서 주입한다.
로컬·CI 는 비워 둔다 (→ 보내지 않음).

## 검증

- `OpsAlertNotifierTest` — 로컬 HTTP 서버를 웹훅 자리에 세워 등급별 목적지(INFO 는 두 곳 · WARN/ERROR 는 한 곳 · TEAM 이 없으면 팀 0건 · 옛 env 대체 · 조용시간 팀 버림 · env 전부 비면 0건 · 한 목적지가 죽어도 나머지 전송)와 페이로드 모양·접두어·footer·마스킹·자르기를 본다
- `OpsAlertListenerTest` — 발행 → 리스너(`event-` 스레드) → notifier, notifier 가 던져도 발행자에게 새지 않는 것을 본다 (notifier 는 목)

실제 디스코드로는 보내지 않는다.

## 퍼널·계측

해당 없음 — 가입 · 신청을 운영 채널에 알리지만 Amplitude · GA4 로 보내는 기능은 아니다. 이벤트는 [analytics](../analytics/spec.md) 의 서버 전송이 따로 맡는다.

## 스터디 신청 메일 예약 누락 (2026-11-26)

신청 커밋 후 개별 WARN 로그를 남긴다. `OWNER_MISSING` · `OWNER_ACCOUNT_NOT_FOUND` · `OWNER_NOT_ADMIN` · `TEMPLATE_MISSING` 를 구분한다. 담당 캡틴 자신의 신청은 경고 대상이 아니다. 기존 신청 INFO 알림은 유지한다.

디스코드 WARN은 서버 인스턴스별 `(studyId, reason)` 를 키로 10분간 묶는다. 첫 건은 즉시 1건을 알린다. 이후 누락은 개수와 최근 신청 ID만 메모리에 쌓고 30초 간격 점검에서 10분이 지나면 요약한다. 추가 신청이 없어도 요약을 보낸다. 요약 후에도 다음 경고까지 10분을 유지하며 누락이 없던 창은 제거한다. 재시작 시 집계가 사라질 수 있고 여러 인스턴스에서는 각자 경고한다. 개별 서버 로그가 누락 진단의 정본이다. 새 DB 이력이나 복구 후 자동 소급 발송은 없다. 웹훅 미설정·전송 실패는 기존 OpsAlertNotifier 정책을 따른다.
