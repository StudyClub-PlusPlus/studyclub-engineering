# 구글 캘린더 연동 API Spec: 내 스터디룸의 분반 일정을 Google 캘린더 ‘StudyClub’ 에 자동 반영한다

> ERD: [STUDY_MEETING](../../docs/erd/STUDY_MEETING.md) · [STUDY_PARTICIPANT](../../docs/erd/STUDY_PARTICIPANT.md) · [STUDY_GROUP](../../docs/erd/STUDY_GROUP.md) · [ACCOUNT](../../docs/erd/ACCOUNT.md). 새 테이블: [CALENDAR_CONNECTION](../../docs/erd/CALENDAR_CONNECTION.md) · [CALENDAR_EVENT_LINK](../../docs/erd/CALENDAR_EVENT_LINK.md) (초안은 아래 [데이터 모델](#데이터-모델-제안))
> 생성일: 2026-11-29
> 상태: 스펙작성중 — 미확정 1~9 · 11 은 결정됨(추천안 채택과 #578 리뷰 · #579 PRD). 남은 것: 10(구글 클라우드 설정과 구글 API 실제 호출 확인, 인프라) · 12(코드 교환 · 계정 확인 단계의 실패를 즉시 실패로 보여도 되는지, 기획). 이것이 닫히기 전에는 `스펙확정` 으로 올리지 않는다 ([미확정과 결정](#미확정과-결정))
>
> Story PRD:
> - [크루로서, 내가 참여 중인 스터디를 모아 볼 수 있다](../../01-planning/stories/crew-joined-studies/PRD.md) §2 「1-2 구글 캘린더 연동」 · §3 「외부 연동」
> - 같은 기획의 나머지 두 기능 (이 스펙은 새 API 를 만들지 않는다):
>   - [크루는 행사에 신청하고 참가 확정 상태를 확인할 수 있다](../../01-planning/stories/crew-apply-event/PRD.md) §2 「4 내 신청 내역」: 행사 한 건 저장
>   - [네비게이터는 스터디 회차를 등록할 수 있다](../../01-planning/stories/navigator-register-sessions/PRD.md) §2 「8-1」: 다음 회차 한 건 저장
>
> 기획 PR: #566 (`design(calendar)`, 머지됨 · 7606d7a3). PR 본문이 「스터디룸의 Google OAuth 와 실제 일정 동기화는 후속 개발 범위」라고 못 박았다. 이 스펙이 그 후속이다
> 기준 프로토타입: playground `/proto/core/ko/my/joined?calendarExample={review|cancelled|denied|error|success|connected|disconnectError|disconnected|reconnected}` (`CalendarSubscription.tsx` · `lib/calendar.ts`)
> 실제 경로(연결 전): core-front `/[locale]/my/joined`. 지금은 이 화면에 연동 버튼이 없다

## 범위: 세 기능, 이 스펙이 다루는 것은 하나

| # | 기능 | 방식 | 이 스펙 |
|---|---|---|---|
| A | 참가 확정 행사 한 건을 「구글 캘린더에 추가」 | 브라우저가 Google 일정 작성 링크(`action=TEMPLATE`)를 새 탭으로 연다. 저장은 사람이 Google 에서 한다. 서버·계정 연결 없음 | 새 API 없음. 쓰는 응답 필드와 판정 문제만 [행사 한 건 저장](#행사-한-건-저장-a-새-api-없음)에 적는다 |
| B | 스터디 일정표의 「다음 회차 Google 캘린더에 추가」 | 같은 일정 작성 링크. core-front 에 이미 있다 (`features/schedule/google-calendar.ts`) | 변경 없음. PRD 개발 범위 표도 「없음」 |
| **C** | **내 스터디룸 「구글 캘린더 연동」** | **Google OAuth 로 사용자 계정에 전용 보조 캘린더 ‘StudyClub’ 을 만들고, 내 분반 회차를 서버가 등록·갱신한다** | **이 스펙의 본문** |

## 엔드포인트 목록

사용자 사이트 `/api/me/calendar-connection` (`CalendarConnectionController`). 모두 로그인 + 온보딩 완료(`@RequireOnboarding`). 본인의 연동만 다루므로 남의 연동을 가리킬 경로 변수가 없다.

| Method | Path | 설명 | 인증 | 상태 |
|--------|------|------|------|------|
| GET | /api/me/calendar-connection | 연동 상태 · 연동할(연동 중인) 스터디 · 일정 수 · 연동 계정 | O | 스펙작성중 |
| POST | /api/me/calendar-connection/authorization | Google 동의 화면 주소와 `state` 만들기 | O | 스펙작성중 |
| POST | /api/me/calendar-connection | 인가 코드로 연동을 접수(202): 코드 교환 · 계정 확인 뒤 `PENDING` 으로 저장. 캘린더 준비와 일정 등록은 작업이 이어서 한다 | O | 스펙작성중 |
| DELETE | /api/me/calendar-connection | 연동 해제: `DISCONNECTING` 표시 후 요청 안에서 구글 토큰 폐기까지 끝낸다. Google 에 이미 만든 캘린더·일정은 그대로 | O | 스펙작성중 |

상태: `스펙작성중` → `스펙확정` → `구현중` → `구현완료`

관객 경로 규약([endpoint-convention](../../docs/backend-development-guide/api/endpoint-convention.md)): 백오피스에서 부를 일이 없어 `/api/admin` 은 두지 않는다.

---

## 결정 사항

| # | 항목 | 결정 | 근거 |
|---|---|---|---|
| 1 | 권한 범위 | 스코프는 `https://www.googleapis.com/auth/calendar.app.created` 하나(+ 계정 식별용 `openid` `email`). 사용자의 기존 캘린더·일정은 읽지도 쓰지도 못한다 | PRD §3 「외부 연동」. 최소 권한 |
| 2 | 외부 라이브러리 | **추가하지 않는다.** 기존 `GoogleOAuthClient` 처럼 `RestClient` 로 Google REST 를 직접 부른다 | AGENT.md 「외부 라이브러리 임의 추가 금지」. 부르는 API 가 `calendars.insert` · `events.insert/patch/delete` · `token` · `revoke` 정도로 적다 |
| 3 | 연동 단위 | 계정당 연동 하나(`CALENDAR_CONNECTION.ACCOUNT_ID` 유일). Google 계정은 StudyClub 로그인 방식과 무관하게 동의 화면에서 고른다 | PRD 「Google 또는 Apple 중 어느 방식으로 로그인했든 원하는 Google 계정」 |
| 4 | 연동 완료의 정의 | 전용 캘린더 생성(또는 재사용)과 대상 회차 등록이 **모두 성공**한 뒤에만 `status = CONNECTED`. 일부만 되면 `PENDING` 으로 두고 만든 캘린더 · 일정 대응과 **암호화한 리프레시 토큰은 남긴다**. 남은 등록은 주기 대조가 이어서 끝내고, 끝나면 `CONNECTED` 로 올린다. 복구할 수 없는 오류이거나 기한(시작 후 2시간, 잠정)을 넘기면 `FAILED` 로 끝내고, `FAILED` 는 이후 자동으로 완료되지 않는다 | PRD §1-2 「일정 등록이 모두 성공하면」「최초 등록이 일부만 성공한 뒤 재시도하거나 … 재사용해 중복 생성을 방지」. 토큰을 남기지 않으면 재시도마다 사용자가 동의 화면을 다시 거쳐야 수렴한다 (PR #578 리뷰). 최종 실패로 안내한 작업이 나중에 완료되는 흐름은 쓰지 않는다 ([#579 PRD](../../01-planning/stories/crew-joined-studies/PRD.md#캘린더-상태-계약)) |
| 5 | 동기화 방식 | **목표 상태 대조(reconcile)**. 「내 연동에 있어야 할 회차 집합」을 DB 에서 다시 계산해 Google 쪽 대응 기록과 비교하고 모자라면 만들고 달라졌으면 고친다. 회차 추가·시간 변경 이벤트는 대조를 **빨리 돌리는 신호**일 뿐이고, 주기 대조가 안전망이다 | 도메인 이벤트는 메모리 전달이라 프로세스가 죽거나 실행기 대기열(100)이 넘치면 사라진다 ([domain-events §전달 보장](../domain-events/spec.md#전달-보장)). 이벤트마다 반응하면 명부 변경·반 이동·스터디 종료 같은 입구를 일일이 따라가야 한다 |
| 6 | Google 일정 ID | 서버가 정한다: `scmtg` + 회차 ID 를 base32hex 로 쓴 문자열. Google 허용 문자는 소문자 `a-v` · 숫자 `0-9`, 길이 5~1024자 ([events.insert](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert)). `events.insert` 가 409 `duplicate` 를 주면 같은 ID 를 이번 내용과 `status: confirmed` 로 `patch` 해 되살리고, 응답의 `status` 가 `confirmed` 일 때만 반영으로 본다. 지운 일정의 ID 를 다시 쓸 수 있는지는 공식 문서에 없다(「취소된 일정은 복원할 수 있다」고만 한다) → 실제 호출로 확인한다(E2E). 되살리지 못하면(응답이 `confirmed` 가 아니거나 404 · 410) 순번을 붙인 새 ID `scmtr{n}{회차 base32hex}`(n = 1~9)로 만들고 그 ID 를 대응 기록에 저장한다. 순번을 끝에 붙이면 base32hex 가 Google 허용 글자를 모두 써서 다른 회차의 ID 와 겹칠 수 있어, 접두어의 다섯째 글자와 고정 위치 한 자리로 구분한다 | 재시도·동시 실행이 같은 회차를 두 번 만들지 못한다 = PRD 「중복 생성을 방지」. 공식 문서도 클라이언트 지정 ID 가 「중간 실패 때 중복 생성을 막는다」고 안내한다 |
| 7 | 토큰 | 리프레시 토큰만 저장한다. 액세스 토큰은 저장하지 않고 쓸 때 교환한다. 저장은 AES-256-GCM 암호문(키 ID 포함). 재연동마다 새 토큰으로 덮어쓴다(Google 은 클라이언트·사용자당 발급 수를 제한하고 오래된 토큰을 무효화한다) | [security-guide](../../docs/backend-development-guide/security-guide.md). 응답·로그·이벤트·분석에 싣지 않는다 |
| 8 | 인가 `state` | 상태 없는 서명값: `{accountId, expiresAt}` 를 서버 비밀키로 HMAC. 만료 10분. 코드 교환 때 로그인 계정과 `accountId` 가 같아야 한다 | 저장소 없이 CSRF · 다른 계정 콜백을 막는다. 단회 사용은 `state` 가 아니라 인가 코드가 1회용이라는 Google 의 규칙이 보장한다 (nonce 는 저장소 없이는 무의미해 두지 않는다) |
| 9 | 해제의 뜻 (PR #578 리뷰로 개정) | 해제는 **`DISCONNECTING` 으로 표시한 뒤 요청 안에서 구글 토큰 폐기(`revoke`)까지 끝낸다.** 폐기가 성공(또는 이미 무효)하면 `DISCONNECTED` 로 바꾸고 토큰 · 이메일을 지운다. **그 밖의 모든 결과(시간 초과(잠정 5초), 연결 끊김, 5xx 등)는 구글이 폐기를 끝냈는지 알 수 없는 것으로 보고 `DISCONNECT_UNCONFIRMED`(해제 결과 미확인)로 둔다.** `CONNECTED` 로 되돌리지 않고 토큰은 남긴다. 이 상태에서는 일정 동기화를 멈추고 새 인증 시작 · 연동하기를 서버가 409 로 막으며 자동 재시도는 하지 않는다. 사용자가 「다시 시도」를 누르면 해제를 다시 요청한다. `DISCONNECTING` 동안도 새 인증 시작과 연동하기는 막는다. 폐기할 토큰은 지우기 **전에** 복호화해 메모리에 두고 이벤트에 싣지 않는다 | 해제 직후 같은 계정으로 재연동하면 늦게 실행된 이전 폐기가 새 연결의 권한을 취소할 수 있다(PR #578 리뷰). 폐기를 요청 안에서 끝내고 그동안 새 인증을 막으면 늦게 실행되는 폐기가 없다. 우리 서버가 기다리는 시간이 끝나도 구글의 폐기 요청까지 취소되는 것은 아니라서, 시간 초과를 「연동 유지」로 확정하면 실제로는 권한이 취소됐는데 화면은 연동 중으로 보이고 폐기된 토큰으로 동기화를 시도한다(PR #578 리뷰, #579 PRD 「권한 취소 결과가 불명확한 경우를 해제 실패로 단정하지 않는다」). 이미 폐기된 토큰을 다시 폐기하면 400(이미 무효)이 와서 성공으로 보므로 다시 시도는 안전하다. 모든 비성공을 미확인으로 묶어, 처리됐는지 알 수 없는 경우를 구분하는 규칙을 따로 두지 않았다. 이벤트 페이로드에는 토큰을 싣지 못하므로([domain-events](../domain-events/spec.md)) 이벤트 구독으로는 폐기할 수 없다 |
| 10 | 같은 계정 재연동 | `GOOGLE_SUBJECT` 가 같으면 `CALENDAR_ID` · 일정 대응 기록을 재사용한다(응답 `reconnected = true`). 다른 Google 계정이면 옛 캘린더와는 인연을 끊고 새로 만든다(옛 캘린더는 옛 계정에 남는다) | PRD 「같은 Google 계정으로 재연동할 때는 남아 있는 전용 캘린더를 재사용」 |
| 11 | 연동하기의 처리 방식 (2026-12-01 개정) | **접수 후 비동기로 처리한다.** 요청 안에서는 인가 코드 교환과 계정 확인까지만 하고 202(`PENDING`)로 응답한다. 캘린더 준비와 일정 등록은 접수한 작업이 요청 밖에서 하나씩 이어서 하고, 화면은 `GET` 폴링으로 진행을 본다. 처리 시간 예산과 batch 는 두지 않는다 | #579 PRD: 서버 재시도를 유지하고 재시도 중에는 「처리 중」을 보이며, 요청 시간 초과만으로 실패를 보이지 않는다. 일정을 하나씩 등록해도 Google 한도(사용자당 분당 600건) 안이고, 결정적 일정 ID(결정 6)와 부분 성공 보존(결정 4)으로 재시도가 수렴한다 |
| 12 | 끝나지 않은 일정의 회차가 삭제·명부 이탈·반 이동 (2026-11-29) | **구글 일정도 지운다.** 해제 때만 일정을 남긴다 | 취소된 회차가 캘린더에 남으면 사용자가 헛걸음한다. PRD 「해제하면 … 일정은 유지」는 해제에 한한 문장이다 |
| 13 | 일정의 설명·장소·언어 (2026-11-29) | 설명 = 스터디의 디스코드 채널 주소(있을 때, 다음 회차 저장과 같게), 장소 = 비움, 제목 언어 = 한국어 고정 | 두 저장 기능이 같은 모양이어야 한다. 서버는 사용자 화면 언어를 모른다 |
| 14 | 반영 시점 (2026-11-29) | 신호 즉시(비동기) + 15분 주기 대조. 연속 실패의 ops 알림은 보내지 않는다 | 잠정값. 운영 규모를 본 뒤 조정한다 |
| 15 | 연동 기록 보관 (2026-11-29) | 해제 때 `GOOGLE_EMAIL` 을 비운다(해제 뒤에는 보일 곳이 없다). `GOOGLE_SUBJECT` · `CALENDAR_ID` · 일정 대응 기록은 같은 계정 재연동 재사용을 위해 **탈퇴 때까지** 둔다. **별도 보관 기간과 정리 작업은 두지 않는다** | 남는 것은 식별자와 대응 번호뿐이고 행 수는 사용자 × 회차(1년 상한)로 한정된다. 이메일은 쓰임이 끝나는 해제 시점에 지워 개인정보 보유를 최소화한다. 정리 작업을 새로 만들 이유가 없다 |
| 16 | OMTM 기대 변화 (2026-11-29) | 서비스 전체의 OMTM 은 정의돼 있지 않고 기존 스펙은 스토리 단위로 「기대 변화」를 적는다. 이 기능은 **연동 사용자의 스터디 회차 출석률 상승을 관찰**한다 (A/B 없음) | [event-status](../event-status/spec.md) · [event-participant](../event-participant/spec.md) 의 「관찰용」 선례. 서비스 OMTM 이 정해지면 그때 바꾼다 |
| 17 | 작업 구분 (PR #578 리뷰, 개정) | 같은 연동에 여러 작업이 있을 수 있어서(연동하기 직후의 주기 대조, 해제 중인 작업, 재연동 전의 옛 작업) 상태 전이는 이 저장소의 선례대로 **`WHERE STATUS = ?(읽은 상태)` 조건부 갱신**으로 한다. 여기에 **시도 식별자**를 하나 더한다: 연동 시도가 시작될 때 `CONNECT_STARTED_AT` 을 새 값으로 저장하고, 모든 작업은 시작 때 이 값을 들고 다닌다. 완료 · 실패 저장과 `CALENDAR_ID` · 일정 대응 저장은 `WHERE ID = ? AND STATUS = … AND CONNECT_STARTED_AT = ?` 조건부 갱신(대응 저장은 `INSERT … SELECT` 한 문장)이고, 영향 행이 0 이면 그 작업은 응답도 이벤트도 내지 않고 조용히 포기한다. 해제 · 권한 취소 · 실패 복귀는 상태 조건만으로 충분하므로 식별자를 바꾸지 않는다. Google 호출은 트랜잭션 밖에서 하고 저장만 짧은 트랜잭션으로 한다. 임대(잠금) 컬럼과 별도의 시도 번호 컬럼은 두지 않는다 | 상태 조건만으로는 `PENDING → 해제 → 재연동 → 다시 PENDING` 으로 같은 값이 돌아온 경우(옛 작업이 새 시도를 먼저 완료시키는 문제)를 막지 못하고, 이것을 막는 데는 시도마다 바뀌는 값 하나면 된다. 시도 시작 때만 바뀌는 값이라 고칠 곳이 하나뿐이어서 구현 담당이 빠뜨리기 어렵고, 이미 있는 `CONNECT_STARTED_AT`(DATETIME(6))을 재사용해 컬럼을 늘리지 않는다. 일정은 ID 가 결정적이라(결정 6) 작업이 중복 실행돼도 무해해서 임대는 필요 없다. 캘린더 생성만 결정적이지 않아 한 작업만 하게 한다(결정 24). [jpa-guide](../../docs/backend-development-guide/jpa-guide.md) 「외부 API 호출은 트랜잭션 밖에서」와도 맞다 |
| 18 | 상태 응답 (PR #578 리뷰, #579 PRD) | `GET` 은 `connected` 불리언 대신 `status`(`NOT_CONNECTED` · `PENDING` · `CONNECTED` · `REVOKED` · `FAILED` · `DISCONNECTING` · `DISCONNECT_UNCONFIRMED`)를 준다. 보조로 `previouslyConnected` · `reconnected` · `actions`(`connect` · `retry` · `disconnect`)를 함께 내린다. 권한 취소는 `status = REVOKED` 로 노출한다 | [#579 PRD 「캘린더 상태 계약」](../../01-planning/stories/crew-joined-studies/PRD.md#캘린더-상태-계약)이 `connected` 하나로 화면을 판정하지 말고 최초 미연동 · 직접 해제 · 권한 취소를 구분하라고 정했다. 지금 가능한 동작은 AGENT.md 「판정은 서버가 내려준다」에 따라 화면이 상태로 다시 계산하지 않고 서버가 `actions` 로 준다 |
| 19 | 재시도 정책 (PR #578 리뷰) | **복구 가능한 오류**(Google 429 · 5xx · 비율 제한 403, 시간 초과, 네트워크 오류)는 `PENDING` 을 유지하고 다음 주기 대조(15분)가 다시 시도한다. **복구 불가 오류**(`invalid_grant` = 권한 철회, 스코프 취소, 비율 제한이 아닌 403)이거나 시작 후 2시간(잠정)을 넘기면 `FAILED` 로 끝내고 토큰을 지운다. 만든 캘린더와 일정 대응은 `FAILED` 뒤에도 남겨 사용자가 「다시 시도」하면 재사용한다. `FAILED` 는 종료 상태라 어떤 작업도 `CONNECTED` 로 바꾸지 못한다 | #579 PRD 가 횟수 · 간격 · 최대 처리 시간을 스펙에서 정하라고 했다. 별도 백오프 스케줄러 없이 기존 15분 주기 대조를 재시도 간격으로 쓰고, 종료는 `CONNECT_STARTED_AT` 기준으로 판정한다. 2시간과 오류 분류는 잠정값이다. 기한을 짧게 잡은 이유: 처리 중에는 사용자에게 보이는 버튼이 없어(#579 PRD) 기한이 길수록 사용자가 막히고, 구글 장애 · 한도 오류는 대부분 2시간 안에 풀리기 때문이다 (15분 간격이면 최대 8번 시도) |
| 20 | OAuth 클라이언트 (PR #578 리뷰) | 캘린더는 **로그인과 별개의 전용 구글 OAuth 클라이언트**를 쓴다. 설정 키는 로그인과 분리한다(가칭 `GOOGLE_CALENDAR_CLIENT_ID` · `GOOGLE_CALENDAR_CLIENT_SECRET` · `GOOGLE_CALENDAR_REDIRECT_URI`). 코드는 캘린더 전용 어댑터(`GoogleCalendarOAuthClient`)가 이 설정만 읽고, 기존 `GoogleOAuthClient` 와 설정 · 빈을 공유하지 않는다. 로그인 설정과 콜백(`/api/auth/callback`)은 바꾸지 않는다 | 리뷰어 제안: 기존 로그인 설정과 캘린더 설정을 구분해서 관리한다. 로그인은 구글 토큰을 보관하지 않아 분리해도 영향이 없고, 스코프 · 리디렉션 URI · 동의 화면 심사를 로그인과 독립으로 다룰 수 있다. 구글 클라우드 설정과 환경별 등록은 구현 중 BE 담당과 인프라가 정한다 ([미확정 10](#미확정과-결정)) |
| 21 | 캘린더 존재 확인 (PR #578 리뷰) | 연동 시작 때 `CALENDAR_ID` 가 있으면 **`calendars.get` 으로 캘린더의 존재와 접근 가능 여부를 먼저 확인**한다(200 이면 그대로 쓰고, 404 · 410 이면 새로 만든다). 일정 호출이 404 면 `calendars.get` 으로 구분한다: 캘린더가 있으면 그 일정만 다시 만들고, 없으면 캘린더를 재생성하고 대응 기록을 비운다. 일정 내용이 같아 호출을 생략하는 규칙(`SYNC_HASH`)은 유지하고 주기적인 존재 확인은 하지 않는다. 사용자가 개별 일정만 지운 경우는 내용이 같으면 되살리지 않는다 | 해시가 같으면 구글을 부르지 않아서, 구글에서 캘린더가 지워졌어도 재연동이 완료로 처리될 수 있다. `calendars.get` 은 `calendar.app.created` 로 허용된다(공식 문서). 새 일정이 생기면 404 로 어차피 감지되므로 주기 확인은 비용 대비 이득이 작다. 삭제된 캘린더의 응답 코드는 문서에 없어 404 · 410 을 모두 「없음」으로 본다 ([미확정 10](#미확정과-결정)) |
| 22 | 캘린더 생성 결과가 불명확할 때 (PR #578 리뷰) | `calendars.insert` 응답을 받으면 **즉시 `CALENDAR_ID` 를 단독 짧은 트랜잭션으로 저장**한다(시도 식별자 조건부, 저장이 실패하면 메모리의 ID 로 몇 번 다시 저장한다). 요청을 보낸 뒤 응답을 받지 못한 드문 경우(시간 초과 · 연결 끊김)에는 구글에 캘린더가 만들어졌을 수 있어, 재시도 때 같은 이름의 캘린더가 하나 더 생길 수 있다. 응답은 받았지만 DB 저장 전에 서버가 중단돼 ID 를 잃는 경우도 같다. 이 중복은 **막을 수 없는 한계**로 두고 탐색 · 복구 절차는 만들지 않는다. 사용자가 구글에서 직접 지울 수 있다 | 구글 문서상 생성 때 클라이언트가 ID 를 정할 수 없고, 이 스코프로 잃어버린 캘린더를 찾는 방법이 문서화돼 있지 않다(`calendarList.list` 는 이 스코프 목록에 없다). 발생 조건(응답 유실)이 드물고 피해가 빈 캘린더 하나라 탐색 · 복구까지 두는 것은 과하다. `calendarList.list` 가 실제로 동작하면 기존 ‘StudyClub’ 을 먼저 찾는 보완을 구현 담당이 검토한다 ([미확정 10](#미확정과-결정)) |
| 23 | 연동 시작 저장 순서 (PR #578 리뷰) | **계정 확인을 먼저 끝낸 뒤** 토큰 · 계정 식별자 · 이메일 · `PENDING` · 시도 식별자(`CONNECT_STARTED_AT`)와, 계정이 바뀐 경우의 옛 `CALENDAR_ID` · 일정 대응 정리를 **한 트랜잭션**으로 반영한다. 토큰 교환 · 스코프 확인 · 계정 확인까지는 DB 에 아무것도 쓰지 않는다. 계정 확인은 id_token 검증이 아니라 기존 `GoogleOAuthClient` 처럼 userinfo 호출로 한다 | 새 토큰과 `PENDING` 을 먼저 저장하고 나중에 계정을 확인하면, 둘 사이에서 실패했을 때 새 계정의 토큰과 이전 계정의 캘린더 정보가 섞인 채 자동 재시도 대상이 된다. 계정 확인 전에 실패하면 새 토큰만 덮어쓴 상태를 남기지 않고 기존 연동 정보를 유지한다. userinfo 호출은 서명 · audience 검증 코드를 새로 만들지 않는 기존 패턴이다 |
| 24 | 캘린더 생성은 한 작업만 (PR #578 리뷰) | **같은 연결의 캘린더 생성 · 재생성은 한 번에 한 작업만** 한다. 만들기 전에 생성을 선점하고(조건부 갱신), 선점하지 못한 작업은 저장된 `CALENDAR_ID` 를 다시 읽어 쓰며, 아직 없으면 이번 주기를 건너뛰고 다음 주기에 다시 본다. 재생성(`calendars.get` 이 404 · 410)은 옛 `CALENDAR_ID` 를 비우는 것과 선점을 한 조건부 갱신으로 한다. 선점한 작업이 죽어 2분(잠정)이 지나면 선점이 만료돼 다른 작업이 만들 수 있고, 이때의 중복 가능성은 한계(결정 22)에 포함한다. **제어 방식은 구현 담당이 정해도 된다**: 참고 안은 `CALENDAR_CREATING_SINCE` 컬럼의 조건부 갱신이고, 연동별 락이나 단일 실행기도 같은 규칙을 지키면 된다 | 시도 식별자는 같은 시도의 두 작업(연동하기 직후의 즉시 실행 작업과 15분 주기 대조)이 공유하므로 둘 다 `CALENDAR_ID` 가 없는 상태를 읽고 각각 `calendars.insert` 를 부를 수 있다. 일정은 ID 가 결정적이라 중복 등록이 무해하지만(결정 6) 캘린더 ID 는 구글이 정해서 중복 실행이 곧 중복 캘린더가 된다. 임대 전체를 되살릴 필요는 없고 생성 단계만 한 작업에 몰아주면 된다 |

---

## 용어와 판정

- **연동 대상 스터디(N)**: 내 명부 행이 `ACTIVE` 이고 [내 스터디](../my-studies/spec.md) 의 `relation ∈ {UPCOMING, ONGOING}` 인 스터디. 같은 메서드로 계산한다 (`Study` · `StudyParticipant` 의 기존 판정을 재사용하고 새로 만들지 않는다)
- **내 분반 회차**: 그 스터디에서 내 `STUDY_PARTICIPANT.STUDY_GROUP_ID` 반의 `STUDY_MEETING` (킥오프 포함)
- **대상 일정(M)**: 연동 대상 스터디의 내 분반 회차 중 **종료 전**인 것. 종료 = `SCHEDULED_AT + 1시간`. 현재 주·목록 탭·역할 필터와 무관하다
- **일정 내용**(PRD §1-2 「정책」)
  - 제목: 스터디명, 회차 표시(킥오프는 「킥오프」, 정규는 N회차), 회차 제목 순으로 잇고 같은 문구는 한 번만 쓴다. 회차 번호는 [study-meeting](../study-meeting/spec.md) 의 계산 규칙(킥오프 0, 정규는 `SCHEDULED_AT` 순번)을 따른다
  - 시작 = `SCHEDULED_AT`, 종료 = 시작 + 1시간
  - 설명 = 스터디의 디스코드 채널 주소(`STUDY.DISCORD_CHANNEL_URL`, 있을 때만), 장소 = 비움, 제목 언어 = 한국어 고정 (결정 13. PRD 는 정하지 않았다)
- **판정은 서버가 준다**: `status` · `actions` · 두 개수 · 연동 중인 스터디 목록을 서버가 계산해 내린다. 프론트는 `/api/me/studies` 로 N · M 을 다시 세지 않고, `status` 로 버튼을 다시 판정하지 않는다 (PRD 의 「연동할 스터디 N개」는 이 응답 값이다)

---

## 연동 상태 조회

### 기본 정보

- **Method**: GET
- **Path**: `/api/me/calendar-connection`
- **인증**: 필요 (`@RequireOnboarding`)
- **설명**: 「구글 캘린더 연동」 팝업을 열 때와, 팝업이 열려 있는 동안 진행 상태를 확인할 때 부른다. 진행 상태는 폴링으로 확인한다(잠정 3초 간격, 팝업이 닫히면 멈춘다). 상태(`status`)와 지금 가능한 동작(`actions`)을 주고, 연동 전이면 연동할 스터디 · 일정 수, 연동 중이면 연동 중인 스터디 · 연동 계정을 준다

### Response — 200

```json
{
  "status": "CONNECTED",
  "previouslyConnected": true,
  "reconnected": false,
  "googleEmail": "me@example.com",
  "studyCount": 3,
  "meetingCount": 18,
  "studies": [
    { "studyId": 12, "title": "DDIA 2판 수요일반" },
    { "studyId": 15, "title": "알고리즘 토요일반" },
    { "studyId": 21, "title": "CS 스터디" }
  ],
  "actions": { "connect": false, "retry": false, "disconnect": true }
}
```

연동 전(`NOT_CONNECTED`): `googleEmail = null`, `actions.connect = true`, 나머지는 지금 기준 값. 상태별 값은 아래 표를 따른다.

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| status | String | N | 연결 상태. 아래 표의 7개 값. 저장된 `STATUS` 가 없거나 `DISCONNECTED` 면 `NOT_CONNECTED`, 나머지는 같은 이름. 저장된 `DISCONNECTING` 이 `DISCONNECTING_SINCE` 로부터 2분(잠정)을 넘겨 남아 있으면 해제가 중단된 것이라 `DISCONNECT_UNCONFIRMED` | 계산: `CalendarConnection.statusView()` |
| previouslyConnected | Boolean | N | 한 번이라도 연동을 완료한 적이 있나. 최초 미연동과 직접 해제 뒤를 가른다 (둘 다 연동 전 화면이지만 재연동 판단에 쓴다) | 계산: `CONNECTED_AT IS NOT NULL` |
| reconnected | Boolean | N | 마지막 연동 시도가 재연동이었나. 완료 화면에서 「추가했어요」와 「다시 연동했어요」를 가른다 | CALENDAR_CONNECTION.ATTEMPT_RECONNECT |
| googleEmail | String | Y | 연동한 Google 계정 이메일. `status = CONNECTED` 일 때만. **본인 응답에만** 나간다 | CALENDAR_CONNECTION.GOOGLE_EMAIL |
| studyCount | Integer | N | N. 연동 대상 스터디 수 | 계산: 위 「연동 대상 스터디」 |
| meetingCount | Integer | N | M. 대상 일정 수 | 계산: 위 「대상 일정」 |
| studies[] | Array | N | 연동 대상 스터디, `studyId` 오름차순. 없으면 `[]` (프로토가 이 순서로 앞 두 개를 쓴다) | 계산 |
| studies[].studyId | Long | N | | STUDY.ID |
| studies[].title | String | N | 스터디 제목 (`locale` 별 분기 없음. 기존 `/api/me/studies` 의 `title` 과 같은 값) | STUDY.TITLE |
| actions | Object | N | 지금 가능한 동작. 화면은 이 값으로 버튼을 그린다 | 계산: `CalendarConnection.actions()` |
| actions.connect | Boolean | N | 「연동하기」 · 「다시 연동하기」를 그릴까. `status` 가 `NOT_CONNECTED` 또는 `REVOKED` | 계산 |
| actions.retry | Boolean | N | 실패 안내의 「다시 시도」를 그릴까. `status = FAILED` | 계산 |
| actions.disconnect | Boolean | N | 「연동 해제」(미확인 상태에서는 「다시 시도」)를 그릴까. `status` 가 `CONNECTED` 또는 `DISCONNECT_UNCONFIRMED` | 계산 |

> `studies` 는 「스터디 이름 최대 두 개, 세 개 이상이면 외 K개」 문구용이다. 문구는 프론트가 만들고 서버는 목록만 준다.
> 응답 크기는 참여 스터디 수에 비례하며 `/api/me/studies` 와 같은 급이라 페이징하지 않는다.

`status` 와 화면 ([#579 PRD 「캘린더 상태 계약」](../../01-planning/stories/crew-joined-studies/PRD.md#캘린더-상태-계약)):

| status | 뜻 | 화면 | actions |
|---|---|---|---|
| `NOT_CONNECTED` | 최초 미연동이거나 직접 해제를 마친 뒤 | 연동 전 안내 | `connect` |
| `PENDING` | 연동하기 작업(등록 · 자동 재시도)이 진행 중 | 「캘린더를 연동하고 있어요」와 「닫기」 | 없음 |
| `CONNECTED` | 연동 완료 | 연동 계정과 해제 안내 | `disconnect` |
| `REVOKED` | 연동 후 구글에서 권한 취소를 서버가 확인 | 「Google 캘린더 연결이 끊어졌어요.」와 「다시 연동하기」 | `connect` |
| `FAILED` | 연동 작업이 복구 불가이거나 재시도 한도를 넘겨 최종 종료 | 연동 실패 안내와 「다시 시도」 | `retry` |
| `DISCONNECTING` | 해제 처리 중 | 「캘린더 연동을 해제하고 있어요」와 비활성 「해제 중…」 | 없음 |
| `DISCONNECT_UNCONFIRMED` | 해제를 요청했지만 구글이 폐기를 끝냈는지 확인하지 못함 (시간 초과 · 연결 끊김 · 5xx, 또는 중단된 해제) | 기존 실패 화면에 「연동 해제를 완료했는지 확인하지 못했어요. 잠시 후 다시 시도해 주세요.」와 「다시 시도」. 별도 안내 화면은 두지 않는다 | `disconnect` (「다시 시도」) |

`FAILED` 로 가는 전이는 [연동하기](#연동하기)에서, `DISCONNECTING` · `DISCONNECT_UNCONFIRMED` 로 가는 전이는 [연동 해제](#연동-해제)에서 정한다.

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 401 | UNAUTHORIZED | 토큰 없음·무효 |
| 403 | ONBOARDING_REQUIRED | 온보딩 전 |

### 프론트엔드 사용처

- (연결 전) core-front `/my/joined` 의 「구글 캘린더 연동」 팝업. 기준: playground `CalendarSubscription.tsx` · `calendarSummary()`

---

## 동의 화면 주소 만들기

### 기본 정보

- **Method**: POST
- **Path**: `/api/me/calendar-connection/authorization`
- **인증**: 필요 (`@RequireOnboarding`)
- **설명**: 「연동하기」를 누르면 부른다. `CONNECTED` 면 409 `CALENDAR_ALREADY_CONNECTED`, `PENDING` · `DISCONNECTING` · `DISCONNECT_UNCONFIRMED` 이면 409 `CALENDAR_OPERATION_IN_PROGRESS` 로 거절해서 해제 처리 중에 새 인증이 시작되지 않게 한다 (결정 9). 콜백(연동하기)도 같은 상태 검사로 막는다 서버가 `state` 를 만들어 Google 동의 화면 주소를 준다. 프론트는 로그인과 같이 **팝업**으로 열고 콜백에서 코드를 받는다 ([auth-flow](../../docs/frontend-development-guide/auth-flow.md))
- 본문 없음. 부수효과 없음(저장하지 않는다). 그래도 POST 인 이유: 호출마다 새 `state` 를 만들고, 캐시되면 안 된다

### Response — 200

```json
{ "authorizationUrl": "https://accounts.google.com/o/oauth2/v2/auth?client_id=…&state=…" }
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| authorizationUrl | String | N | 아래 파라미터로 만든 Google 동의 화면 주소 | 계산 |

주소 파라미터 (값은 코드에 두지 않고 설정에서 읽는다):

| 파라미터 | 값 | 이유 |
|---|---|---|
| `client_id` | 캘린더 전용 클라이언트 ID (`GOOGLE_CALENDAR_CLIENT_ID`) | 결정 20. 로그인 클라이언트와 별개 |
| `scope` | `openid email https://www.googleapis.com/auth/calendar.app.created` | 결정 1 |
| `access_type` | `offline` | 리프레시 토큰 |
| `prompt` | `select_account consent` | PRD 「Google 에서 대상 계정을 선택」. `consent` 가 없으면 두 번째 연동부터 리프레시 토큰이 안 온다 |
| `include_granted_scopes` | `false` | 로그인 때 받은 스코프를 합치지 않는다 |
| `redirect_uri` | 캘린더용 설정값 `GOOGLE_CALENDAR_REDIRECT_URI` (core-front 콜백 라우트). 로그인 콜백과 **다른** 경로 | 로그인 콜백으로 오면 로그인 흐름이 코드를 가로챈다 (결정 20) |
| `state` | 결정 8 | |

### Error Responses

| 상태 | errorCode | 조건 |
|------|-----------|------|
| 401 | UNAUTHORIZED | |
| 403 | ONBOARDING_REQUIRED | |
| 409 | CALENDAR_ALREADY_CONNECTED | 이미 연동 중(`CONNECTED`) |
| 409 | CALENDAR_OPERATION_IN_PROGRESS | 연동 작업이 진행 중(`PENDING`)이거나 해제 처리 중(`DISCONNECTING`)이거나 해제 결과 미확인(`DISCONNECT_UNCONFIRMED`) |
| 503 | EXTERNAL_SERVICE_ERROR | 캘린더용 구글 OAuth 클라이언트 설정이 없음 (`GOOGLE_CALENDAR_CLIENT_ID/SECRET/REDIRECT_URI` 중 하나라도 비었음. 캘린더 전용 어댑터가 검사한다) |

---

## 연동하기

### 기본 정보

- **Method**: POST
- **Path**: `/api/me/calendar-connection`
- **인증**: 필요 (`@RequireOnboarding`)
- **설명**: 팝업이 돌려준 `code` · `state` 로 연동을 접수한다. 인가 코드 교환과 계정 확인까지만 요청 안에서 하고 **202** 로 응답한다. 캘린더 준비와 일정 등록은 접수한 작업이 요청 밖에서 이어서 한다 (결정 11)

### Request Body

```json
{ "code": "4/0A…", "state": "eyJ…" }
```

| 필드 | 타입 | 필수 | 검증 | 설명 |
|------|------|------|------|------|
| code | String | Y | 공백 불가, 2000자 이하 | Google 인가 코드. 로그에 남기지 않는다 |
| state | String | Y | 공백 불가, 2000자 이하 | 위 단계의 값 |

동의 창을 닫거나 권한을 거절한 경우(`error=access_denied`)는 **서버를 부르지 않는다**. 프론트가 PRD 문구대로 처리한다(닫음: 연동 전 화면 · 거절: 「캘린더를 연동하려면 Google에서 권한을 허용해 주세요.」).

### 처리 순서

1. `state` 검증 (서명 · 만료 · `accountId` = 로그인 계정). 실패 400 `CALENDAR_AUTHORIZATION_INVALID`
2. 이 계정의 `CALENDAR_CONNECTION` 행을 읽는다(없으면 만든다. 동시에 두 요청이 만들면 유일 제약을 어긴 쪽을 잡아 409 로 돌려준다). 연동을 시작할 수 있는 상태는 행 없음 · `DISCONNECTED` · `REVOKED` · `FAILED` 뿐이다. `CONNECTED` 면 409 `CALENDAR_ALREADY_CONNECTED`, `PENDING` · `DISCONNECTING` · `DISCONNECT_UNCONFIRMED` 이면 진행 중인 작업이 있거나 해제 결과 확인이 필요해 409 `CALENDAR_OPERATION_IN_PROGRESS`. 이후 Google 호출은 모두 트랜잭션 밖에서 하고, 상태를 바꾸는 저장만 읽은 상태 조건부 갱신(`WHERE STATUS = ?`)으로 한다. 다른 요청이 먼저 바꿨으면 409 `CALENDAR_OPERATION_IN_PROGRESS` (결정 17)
3. 코드 → 토큰 교환(캘린더용 클라이언트, 결정 20). 응답의 허용된 스코프에 `calendar.app.created` 가 **없으면** 400 `CALENDAR_SCOPE_MISSING` (동의 화면에서 캘린더 체크만 끈 경우. 프론트는 거절과 같은 문구). **이 단계까지는 DB 에 아무것도 쓰지 않는다** (결정 23)
4. 계정 확인: 기존 `GoogleOAuthClient` 처럼 `openid email` 의 userinfo 로 `GOOGLE_SUBJECT` · `GOOGLE_EMAIL` 을 얻는다(DB 쓰기 없음). 그다음 **한 트랜잭션**으로, 읽은 상태가 그대로일 때만(`WHERE STATUS = ?(읽은 상태)`) 저장한다: 리프레시 토큰(암호화), `GOOGLE_SUBJECT`, `GOOGLE_EMAIL`, `STATUS = PENDING`, `CONNECT_STARTED_AT = now`(이번 시도의 식별자, 결정 17), `ATTEMPT_RECONNECT`(처리 시작 때 `CONNECTED_AT` 이 있었고 `GOOGLE_SUBJECT` 가 저장된 값과 같으면 true). 저장된 `GOOGLE_SUBJECT` 와 다른 계정이면 같은 트랜잭션에서 옛 대응 기록을 지우고 `CALENDAR_ID` 를 비운다 (결정 10 · 23). 계정 확인에 실패하면 새 토큰만 덮어쓴 상태를 남기지 않고 기존 연동 정보를 그대로 둔다. 저장한 토큰은 작업이 중단돼도 주기 대조가 이어서 끝낼 수 있게 한다. **여기까지가 요청 안에서 하는 일이다. 요청은 202 로 끝나고, 5번부터는 접수한 작업이 요청 밖에서 이어서 한다** (즉시 시작하고, 끝나지 않으면 주기 대조가 이어받는다)
5. 전용 캘린더: `CALENDAR_ID` 가 있으면 먼저 `calendars.get` 으로 존재와 접근 가능 여부를 확인한다. 200 이면 그대로 쓰고, 404 · 410 이면 캘린더가 지워진 것이라 대응 기록을 비우고 새로 만든다. `CALENDAR_ID` 가 없으면 `calendars.insert`(이름 ‘StudyClub’)로 만든다. **캘린더를 만들거나 다시 만드는 작업은 같은 연결에서 한 번에 하나뿐이다** (결정 24): 만들기 전에 생성을 선점하고, 선점하지 못한 작업은 저장된 `CALENDAR_ID` 를 다시 읽어 쓰고 아직 없으면 이번 주기를 건너뛴다. 응답을 받으면 **즉시 `CALENDAR_ID` 를 저장**한다(단독 짧은 트랜잭션, 시도 식별자 조건부, 실패하면 메모리의 ID 로 다시 저장). 요청을 보낸 뒤 응답을 받지 못했다면 구글에 만들어졌을 수 있어 재시도 때 같은 이름의 캘린더가 하나 더 생길 수 있고, 응답은 받았지만 DB 저장 전에 서버가 중단돼 ID 를 잃는 경우도 같다. 막을 수 없는 한계로 두고, 사용자가 구글에서 직접 지울 수 있다 (결정 22). 일정 호출이 404 를 받으면 다시 `calendars.get` 으로 구분한다: 200 이면 그 일정만 없는 것이라 그 일정만 다시 만들고(결정적 ID 로 insert, 409 면 patch), 404 · 410 이면 캘린더가 지워진 것이라 새로 만들고 대응 기록을 비운 뒤 처음부터 등록한다 (결정 21). `calendars.get` 은 `calendar.app.created` 로 허용된다(공식 문서). 삭제된 캘린더의 응답 코드는 문서에 없어 404 · 410 을 모두 「없음」으로 본다. 그 밖의 오류(429 · 5xx · 시간 초과)는 복구 가능한 오류다 (결정 19)
6. 대상 일정(M) 전부 대조해 하나씩 등록한다 ([동기화 규칙](#동기화-규칙)와 같은 대조). 복구 가능한 오류가 나면 멈추고 `PENDING` 을 유지한다. 복구 불가 오류이거나 기한을 넘기면 `FAILED` 로 끝낸다 (결정 19). `CALENDAR_ID` 와 일정 대응 기록을 저장할 때마다 `STATUS = PENDING` 이고 `CONNECT_STARTED_AT` 이 시작 때 들고 간 값 그대로인지 확인하고, 아니면(해제 · 권한 취소 · 계정 변경 · 재연동) 멈춘다. 계정이 바뀐 뒤 이전 작업이 이전 계정의 대응을 남기지 못하게 한다 (결정 17)
7. 전부 등록되면 **조건부 갱신**으로 완료한다: `UPDATE … SET STATUS = 'CONNECTED', CONNECTED_AT = now, CONNECT_COUNT = CONNECT_COUNT + 1 WHERE ID = ? AND STATUS = 'PENDING' AND CONNECT_STARTED_AT = ?`. 영향 행이 1 일 때만 커밋 뒤 `calendar.connected` 를 발행한다. 0 이면(그 사이 해제 · 권한 취소 · 재연동 · 최종 실패로 상태나 시도 식별자가 바뀜) 이 작업은 폐기하고 일정 대응도 더 저장하지 않는다. 백그라운드 재시도의 완료와 실패 저장도 같은 규칙이다 (결정 17)

일부 일정이 복구 가능한 오류로 실패하면 5 · 6번에서 만든 캘린더와 대응 기록, 저장한 리프레시 토큰은 **남기고** `STATUS = PENDING` 을 유지한다. 남은 등록은 [주기 대조](#동기화-규칙)가 이어서 끝내고, 전부 등록되면 스스로 `CONNECTED` 로 올리며 `calendar.connected` 를 낸다 (결정 4 · 11 · 19). 사용자가 그 사이에 「연동하기」를 다시 누르면 `PENDING` 이라 409 이고 화면은 상태를 다시 읽는다. `FAILED` 가 되면 토큰을 지우고 `actions.retry` 를 켠다. 「다시 시도」는 새 동의로 처음부터 연동하기를 시작하며, 남은 캘린더와 대응 기록을 재사용한다

### Response — 202

```json
{ "status": "PENDING", "reconnected": false }
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| status | String | N | 항상 `PENDING` (접수). 이후 진행과 결과는 `GET` 으로 확인한다 | 계산 |
| reconnected | Boolean | N | 이전에 연동했다가 해제한 같은 Google 계정을 다시 연동했나. 「‘StudyClub’ 캘린더를 다시 연동했어요」 와 「추가했어요」를 가른다 | 계산: 처리 시작 때 `CONNECTED_AT` 이 있었고 `GOOGLE_SUBJECT` 가 같음 |

### Error Responses

| 상태 | errorCode | 조건 | 프론트 문구 |
|------|-----------|------|---|
| 400 | INVALID_INPUT | `code`/`state` 비었거나 너무 김 | 「캘린더를 연동하지 못했어요」 |
| 400 | CALENDAR_AUTHORIZATION_INVALID | `state` 서명·만료·계정 불일치, 또는 코드가 거절됨(`invalid_grant`) | 위와 같음 |
| 400 | CALENDAR_SCOPE_MISSING | 허용된 스코프에 캘린더 없음 | 「캘린더를 연동하려면 Google에서 권한을 허용해 주세요.」 |
| 401 | UNAUTHORIZED | | 세션 만료 처리(기존) |
| 403 | ONBOARDING_REQUIRED | | |
| 409 | CALENDAR_ALREADY_CONNECTED | 이미 연동 중(`CONNECTED`) | 연동 상태를 다시 읽어 「연동 중」 화면 |
| 409 | CALENDAR_OPERATION_IN_PROGRESS | 같은 연동의 작업이 진행 중(`PENDING`)이거나 해제 처리 중(`DISCONNECTING`) · 해제 결과 미확인(`DISCONNECT_UNCONFIRMED`), 또는 동시에 행을 만들거나 상태를 바꾼 두 요청 중 진 쪽 | 연동 상태를 다시 읽어 처리 중 화면 |
| 503 | EXTERNAL_SERVICE_ERROR | Google 오류 · 할당량 (인가 코드 교환 · 계정 확인 단계). 작업이 시작되지 않았고 DB 변경이 없다 ([미확정 12](#미확정과-결정)) | 「캘린더를 연동하지 못했어요」 + 「다시 시도」 |

### 프론트엔드 사용처

- (연결 전) 팝업 콜백 라우트 → 이 API. 202 를 받으면 처리 중 화면을 보이고 `GET` 을 폴링해 `PENDING` 이 끝날 때까지 갱신한다. 팝업을 닫아도 서버 작업은 계속되고, 다시 열면 현재 상태를 읽는다

---

## 연동 해제

### 기본 정보

- **Method**: DELETE
- **Path**: `/api/me/calendar-connection`
- **인증**: 필요 (`@RequireOnboarding`)
- **설명**: 동기화를 멈춘다. **Google 의 ‘StudyClub’ 캘린더와 그 안의 과거·향후 일정은 지우지 않는다**(PRD). 구글 토큰 폐기까지 한 요청 안에서 끝낸다 (결정 9)

### 처리

1. 읽은 상태가 `CONNECTED` 또는 `DISCONNECT_UNCONFIRMED` 일 때만 해제를 시작한다. `PENDING` 이거나 2분(잠정) 안의 `DISCONNECTING` 이면 409 `CALENDAR_OPERATION_IN_PROGRESS`. 행이 없거나 `DISCONNECTED` · `REVOKED` · `FAILED` 면 변경 없이 200 (멱등). 2분(잠정)을 넘겨 남은 `DISCONNECTING` 은 중단된 해제라 `DISCONNECT_UNCONFIRMED` 로 취급한다 (폐기가 이미 끝났을 수 있다)
2. **짧은 트랜잭션**: `UPDATE … SET STATUS = 'DISCONNECTING', DISCONNECTING_SINCE = now WHERE ID = ? AND STATUS IN ('CONNECTED', 'DISCONNECT_UNCONFIRMED')`. 영향 행이 0 이면 다른 요청이 먼저 바꾼 것이라 409. 이 표시 뒤로 새 인증 시작과 연동하기(콜백)는 다른 탭에서도 409 로 막힌다 (결정 9). 상태가 `CONNECTED` 가 아니게 되므로 진행 중인 대조는 다음 저장에서 폐기된다 (결정 17). **토큰은 복호화해 메모리에 둔다**
3. 트랜잭션 밖에서 메모리의 토큰으로 구글 폐기(`revoke`)를 **이 요청 안에서** 부른다 (제한 시간 잠정 5초). 응답 200 이거나 이미 무효인 토큰(400)이면 성공으로 본다. 토큰은 메서드 인자로만 넘기고 이벤트 · 로그에 싣지 않는다
4. **성공**: 짧은 트랜잭션으로 `WHERE STATUS = 'DISCONNECTING'` 일 때 `STATUS = DISCONNECTED`, `DISCONNECTED_AT = now` 로 바꾸고 `DISCONNECTING_SINCE` · 리프레시 토큰 · `GOOGLE_EMAIL` 을 비운다. `CALENDAR_ID` · `GOOGLE_SUBJECT` · 일정 대응 기록은 **남긴다** (같은 계정 재연동 재사용용). 영향 행이 1 일 때만 커밋 뒤 `calendar.disconnected` 를 발행하고 200 을 돌려준다
5. **그 밖의 결과**(시간 초과 · 연결 끊김 · 5xx 등, 구글이 폐기를 끝냈는지 알 수 없음): `WHERE STATUS = 'DISCONNECTING'` 일 때 `STATUS = DISCONNECT_UNCONFIRMED` 로 바꾸고 토큰은 그대로 둔다. **`CONNECTED` 로 되돌리지 않는다.** 503 `CALENDAR_DISCONNECT_UNCONFIRMED` 를 돌려준다. 화면은 기존 실패 화면에 「연동 해제를 완료했는지 확인하지 못했어요. 잠시 후 다시 시도해 주세요.」를 보이고 자동 재시도는 없다. 결과가 확인될 때까지 일정 동기화는 멈추고 새 연동은 막는다. 사용자는 「다시 시도」로 해제를 다시 요청한다(이미 폐기됐다면 재폐기가 400 이라 성공으로 보고 `DISCONNECTED` 가 된다)

폐기를 요청 안에서 끝내므로 **늦게 실행되는 이전 폐기 작업이 없다.** 프로세스가 폐기 성공 뒤 저장 전에 죽으면 `DISCONNECTING` 이 남고, 2분(잠정) 뒤 `DISCONNECT_UNCONFIRMED` 로 취급한다. 사용자가 「다시 시도」를 누르면 이미 폐기된 토큰의 재폐기가 400(이미 무효)이라 성공으로 보고 `DISCONNECTED` 가 된다. `DISCONNECTING` 과 `DISCONNECT_UNCONFIRMED` 는 주기 대조 대상이 아니다.

구글 문서는 폐기가 완전히 반영되기까지 시간이 걸릴 수 있다고 하고, 같은 계정의 새 토큰에 미치는 영향은 문서에 없다. 해제 직후 같은 계정으로 재연동하는 경우를 구현 때 실제 계정으로 확인한다 ([미확정 10](#미확정과-결정)). 근거 없는 재연동 대기 시간은 두지 않는다.

### Response — 200

```json
{ "status": "NOT_CONNECTED" }
```

| 필드 | 타입 | NULL | 설명 | 소스 |
|------|------|------|------|------|
| status | String | N | 해제를 마친 뒤의 상태. 이미 연동 중이 아니었으면 그 상태 그대로 | 계산: `CalendarConnection.statusView()` |

### Error Responses

| 상태 | errorCode | 조건 | 프론트 문구 |
|------|-----------|------|---|
| 401 | UNAUTHORIZED | | 세션 만료 처리(기존) |
| 403 | ONBOARDING_REQUIRED | | |
| 409 | CALENDAR_OPERATION_IN_PROGRESS | `PENDING` 이거나 해제가 이미 진행 중(`DISCONNECTING`), 또는 동시에 상태를 바꾼 요청에 짐 | 상태를 다시 읽어 해당 화면 |
| 503 | CALENDAR_DISCONNECT_UNCONFIRMED | 구글 폐기가 시간 초과 · 연결 끊김 · 5xx 등으로 끝났는지 알 수 없음. `DISCONNECT_UNCONFIRMED` 가 되고 토큰은 남는다 | 「연동 해제를 완료했는지 확인하지 못했어요. 잠시 후 다시 시도해 주세요.」 + 「다시 시도」 |

---

## 동기화 규칙

내부 동작이고 API 가 아니다. `CalendarSyncService.reconcile(connectionId)` 하나가 전부 한다.

**목표 집합** `D` = 위 「대상 일정」(회차 ID 집합 + 각 회차의 제목·시작).
**현재 집합** `L` = `CALENDAR_EVENT_LINK` 의 회차 ID 집합.

| 비교 | 동작 |
|---|---|
| `D − L` | Google 에 만든다 (결정 6의 ID). 대응 기록 저장 |
| `D ∩ L` 이고 `SYNC_HASH` 가 다르다 (제목·시작이 바뀜) | 그 일정을 `patch`. 해시 갱신. **같으면 Google 을 부르지 않는다** (그래서 캘린더가 지워진 것은 연동 시작 때 `calendars.get` 으로 먼저 확인한다. 결정 21. 사용자가 개별 일정만 지운 경우는 내용이 같으면 되살리지 않는다) |
| `L − D` 중 **아직 끝나지 않은** 일정 (삭제된 회차 · 명부에서 빠진 스터디 · 반 이동) | Google 일정을 `delete` 하고 대응 기록을 지운다 (결정 12). 이미 Google 에서 지워졌으면(404·410) 성공으로 본다 |
| `L − D` 중 이미 끝난 일정 | 건드리지 않는다. 대응 기록도 그대로 둔다 (정리 작업 없음, 결정 15) |
| 끝난(종료 전이 아닌) 회차의 시간 변경 | 반영하지 않는다. 시작한 회차는 수정 자체가 [막혀 있다](../study-meeting/spec.md) |

- **당일 변경에도 StudyClub 은 별도 알림을 보내지 않는다** (PRD). Google 의 일정 알림 설정은 사용자 것이다
- **실행 시점**: ① 연동하기(위) ② 회차 추가·시간 변경·삭제, 명부 입구·출구(`study_participant.joined` · `withdrawn`)의 커밋 뒤 **영향받는 연동만** 비동기로 ③ **주기 대조**(재시도 간격이기도 하다, 결정 19) — `CONNECTED` 연결 전부와, 토큰이 남은 `PENDING` 연결(연동하기가 끝내지 못한 것)을 돈다. `PENDING` 은 전부 등록되면 스스로 `CONNECTED` 로 올리고 `calendar.connected` 를 낸다. 잠정 15분 주기, 연동 수천 건까지는 순차 (결정 14)
- **동시성**: 같은 연동에 작업이 둘 이상 돌 수 있다(연동하기 직후의 주기 대조 등). 일정 ID 가 결정적이라 일정의 중복 등록은 무해하고(409 면 `patch`), 캘린더 생성만 한 작업이 선점한다(결정 24). 상태를 바꾸는 저장만 상태 조건과 시도 식별자 조건부 갱신으로 막는다 (결정 17). 조건이 달라진 작업은 조용히 포기한다. 해제는 다른 작업을 기다리지 않고 상태를 바꿔 진행 중 작업을 무효로 만든다
- **실패**: 일정 하나의 실패가 나머지를 막지 않는다. `CONNECTED` 에서 한 회차가 복구 불가 오류를 내면 그 회차만 건너뛰고 나머지 등록 · 수정 · 삭제를 계속한 뒤 `LAST_ERROR_CODE = GOOGLE_ERROR` 를 남긴다(`PENDING` 이면 결정 19 대로 `FAILED`). 복구 가능한 오류 · 권한 오류는 그 자리에서 멈추고 삭제 단계로 가지 않는다. 대응 기록을 저장하지 못한 DB 오류는 완료로 올리지 않는다. 실패한 회차는 다음 대조가 다시 시도한다. 연동 행에 `LAST_ERROR_CODE` · `LAST_SYNCED_AT` 만 남기고(원문 응답 · 토큰 없음) 사용자에게 보이지 않는다
- **404 구분**: 일정 호출이 404 · 410 이면 `calendars.get` 으로 캘린더가 있는지 확인한다. 있으면 그 일정만 다시 만들고, 없으면 캘린더를 재생성하고 대응 기록을 비운 뒤 이 연동의 일정을 처음부터 등록한다 (결정 21)
- **재시도와 종료**: 복구 가능한 오류는 `PENDING` 을 유지하고 다음 주기(15분)에 다시 시도한다. 복구 불가 오류이거나 `CONNECT_STARTED_AT` 으로부터 2시간(잠정)을 넘기면 `FAILED` 로 끝낸다 (결정 19). 즉시 실행 작업이 실행기 대기열 초과로 버려져도 주기 대조가 `PENDING` 을 이어받는다 ([domain-events](../domain-events/spec.md))
- **토큰 오류**: `CONNECTED` 의 리프레시가 `invalid_grant`(사용자가 Google 에서 권한을 취소) 면 `STATUS = REVOKED` 로 바꾸고 토큰을 지운다. `PENDING` 중의 `invalid_grant` 는 복구 불가라 `FAILED` 로 끝낸다 (결정 19). `REVOKED` 일 때 `GET` 은 `status = REVOKED`, `actions.connect = true` 를 주고, 화면은 연결 끊김 안내와 「다시 연동하기」를 보인다 (결정 18). 일정 반영은 멈추고 구글의 캘린더와 일정은 그대로 둔다. 서버는 호출 오류로만 권한 취소를 알 수 있어서, 사용자가 구글에서 취소한 뒤 최대 한 주기(15분)까지는 `CONNECTED` 로 보일 수 있다 (결정 14)
- **Google 할당량**: 사용자당 분당 600건 · 프로젝트당 분당 10,000건(슬라이딩 윈도우). 초과는 403 `userRateLimitExceeded` · `rateLimitExceeded` 또는 429 로 온다 — 같은 방식으로 처리한다. 응답을 받으면 잘라낸 지수 백오프(`min(2^n + 무작위 0~1초, 최대 32~64초)`)로 재시도하고, 같은 캘린더에 빠르게 연속 쓰면 한도 전에도 거절될 수 있다. 일정은 하나씩 등록한다. 호출 수가 한도에 가까워지면 batch(한 호출에 최대 1000건, n건은 n건으로 센다, 순서 보장 없음)를 쓸 수 있다
- **탈퇴**: 계정 삭제 서비스가 연동 행 · 대응 기록을 지우기 **전에** 토큰을 복호화해 메모리에 두고, 커밋 뒤 폐기를 시도한다 (해제와 달리 요청이 끝난 뒤 최선 노력이다. 계정이 사라져 재연동할 일이 없어 순서 경합이 없고, 이벤트 경유가 아니다). Google 의 캘린더 · 일정은 **지우지 않는다**. [user-leave](../user-leave/spec.md) 의 삭제 단계에 한 줄 추가한다 (구현 PR)

---

## 데이터 모델 (제안)

구현 PR 에서 `V{n}__create_calendar_connection.sql` 과 `docs/erd` 를 만든다. 번호는 그때 최신 beta 에서 확인한다 (지금 최신은 V71). 아래는 스펙 합의용 초안이다. 애그리거트 하나: `CalendarConnection`(루트) + `CalendarEventLink`(자식, 같은 애그리거트라 FK 허용). 회차는 ID 참조 + 인덱스.

**CALENDAR_CONNECTION**

| 컬럼 | 타입 | NULL | 설명 |
|---|---|---|---|
| ID | BIGINT PK | N | |
| ACCOUNT_ID | BIGINT | N | → ACCOUNT. **UNIQUE**. FK 없음(애그리거트 밖, 인덱스만) |
| STATUS | VARCHAR(32) | N | `PENDING`(연동하기가 끝나지 않음, 토큰 보유) · `CONNECTED` · `DISCONNECTED` · `REVOKED` · `FAILED`(연동 작업 최종 종료) · `DISCONNECTING`(해제 처리 중) · `DISCONNECT_UNCONFIRMED`(해제 결과 미확인, 토큰 보유) |
| GOOGLE_SUBJECT | VARCHAR(255) | Y | Google `sub` (OpenID 가 최대 255자까지 허용) |
| GOOGLE_EMAIL | VARCHAR(320) | Y | 연동한 계정 이메일. 연동 중에만 값이 있고 해제 때 비운다. PII. 응답은 본인에게만, 로그·이벤트·분석에는 싣지 않는다 (필요하면 `maskEmail`) |
| CALENDAR_ID | VARCHAR(255) | Y | 전용 캘린더 ID |
| CALENDAR_CREATING_SINCE | DATETIME(6) | Y | 캘린더 생성 · 재생성을 선점한 시각(참고 안, 결정 24). 비어 있거나 2분(잠정)을 넘기면 다른 작업이 선점할 수 있다. 생성 응답을 저장할 때 비운다. 방식은 구현 담당이 달리 정해도 된다 |
| REFRESH_TOKEN_ENC | VARBINARY(1024) | Y | AES-256-GCM 암호문. `PENDING` · `CONNECTED` · `DISCONNECTING` · `DISCONNECT_UNCONFIRMED` 일 때만 값이 있다 |
| ENC_KEY_ID | VARCHAR(16) | Y | 암호화 키 번호 (키 교체용) |
| CONNECTED_AT | DATETIME(6) | Y | 마지막으로 `CONNECTED` 가 된 시각. 한 번도 안 됐으면 null |
| DISCONNECTED_AT | DATETIME(6) | Y | |
| CONNECT_COUNT | INT | N | 연동 성공 횟수 (분석 `insert_id` 용). 기본 0 |
| CONNECT_STARTED_AT | DATETIME(6) | Y | 연동 시도가 시작된 시각이자 **시도 식별자**. 시도가 시작될 때마다 새 값으로 저장하고, 작업은 시작 때 이 값을 들고 다니며 완료 · 실패 · 일정 대응 저장은 이 값과 상태가 그대로일 때만 반영된다 (결정 17). 재시도 기한(2시간, 잠정) 판정 기준이기도 하다 |
| ATTEMPT_RECONNECT | BOOLEAN | N | 마지막 연동 시도가 재연동인가. 연동 시도가 시작될 때 정한다. 기본 false |
| DISCONNECTING_SINCE | DATETIME(6) | Y | 해제 처리 중이 시작된 시각. 2분(잠정)을 넘겨 `DISCONNECTING` 으로 남아 있으면 중단된 해제로 보고 `DISCONNECT_UNCONFIRMED` 로 취급한다 (결정 9) |
| LAST_SYNCED_AT | DATETIME(6) | Y | |
| LAST_ERROR_CODE | VARCHAR(40) | Y | 마지막 실패의 분류 코드만 |
| CREATED_AT · UPDATED_AT | | N | `BaseEntity` |

**CALENDAR_EVENT_LINK**

| 컬럼 | 타입 | NULL | 설명 |
|---|---|---|---|
| ID | BIGINT PK | N | |
| CALENDAR_CONNECTION_ID | BIGINT FK | N | → CALENDAR_CONNECTION |
| STUDY_MEETING_ID | BIGINT | N | → STUDY_MEETING (ID 참조, FK 없음). 회차가 지워져도 행이 남을 수 있다 |
| GOOGLE_EVENT_ID | VARCHAR(64) | N | 결정 6 |
| SYNC_HASH | VARCHAR(64) | N | 마지막으로 보낸 제목·시작·설명의 해시 |
| STARTS_AT | DATETIME(6) | N | 마지막으로 보낸 시작(UTC). 「끝났나」 판정용 |
| CREATED_AT · UPDATED_AT | | N | |

제약: UNIQUE `(CALENDAR_CONNECTION_ID, STUDY_MEETING_ID)`, 인덱스 `STUDY_MEETING_ID`.
보관: 별도 기간·정리 작업은 두지 않는다. 해제 때 `GOOGLE_EMAIL` 만 비우고, 나머지는 같은 계정 재연동 재사용을 위해 탈퇴 때까지 둔다 (결정 15).

---

## 행사 한 건 저장 (A, 새 API 없음)

PRD [crew-apply-event §4 내 신청 내역](../../01-planning/stories/crew-apply-event/PRD.md). **서버를 새로 만들지 않는다.** 일정 작성 링크를 브라우저에서 만든다.

쓰는 필드는 이미 [event-registration 상세 응답](../event-registration/spec.md#행사-상세)에 있다.

| 링크 칸 | 소스 필드 |
|---|---|
| 제목 | `title` |
| 시작 · 종료 | `startsAt` · `endsAt`. `endsAt` 이 null 이면 시작 + 1시간 + 설명에 「종료 시각은 아직 정해지지 않았어요.」 (`effectiveEndsAt` 은 쓰지 않는다: 그건 「시작일 다음 날 00:00」 라서 일정이 하루로 늘어난다) |
| 장소 | 내 신청 `myRegistration.channel` 이 `ONLINE` 이면 `myRegistration.onlineUrl` (null 이면 비움), `OFFLINE` 이면 `offline.location` |
| 설명 | 행사 상세 페이지 주소 |

**버튼을 보일지 (2026-11-29 결정)**: 서버가 `myRegistration.canAddToCalendar` 로 내려주고 화면은 그 값만 그린다. 판정은 `STATUS = CONFIRMED` ∧ 행사 취소 아님 ∧ `now < effectiveEndsAt` 이다. PRD 는 처음에 화면이 `status` 와 `displayStatus` 로 직접 판정한다고 썼지만, AGENT.md 「판정은 서버가 내려준다」에 따라 응답 필드로 바꿨다. 필드는 [event-registration 상세 응답](../event-registration/spec.md#행사-상세)에 추가했고, PRD 개발 범위 표(`crew-apply-event` §3)도 맞췄다. 구현은 행사 신청 BE 와 같은 PR 이거나 그 뒤 작은 PR 이다.

---

## 퍼널·계측

[analytics](../analytics/spec.md) 의 규약을 따른다. 아래 표는 **정의**이고, analytics 스펙의 이벤트 표와 [domain-events](../domain-events/spec.md) 표는 **구현 PR 에서 함께** 고친다 (표에 없는 이벤트를 코드에 먼저 넣지 않는다 · 코드 없는 이벤트를 표에 먼저 두지 않는다).

- **퍼널 단계**: 활성화(신청) → **재방문 · 참석**. 캘린더 연동은 신청 뒤 회차마다 사용자를 돌아오게 하는 장치다 (A 는 행사 참석, C 는 스터디 회차 참석)
- **OMTM 에 기대하는 변화**: 연동 사용자의 스터디 회차 출석률 상승을 관찰한다 (결정 16, 관찰용). 서비스 OMTM 은 정의돼 있지 않다
- **실험(A/B)**: 하지 않는다. 연동 사용자 대 미사용자를 `Calendar Connected` 로 나눠 회차 출석률을 비교한다 (관찰)

| 행동 | Amplitude | GA4 | 속성 | 보내는 곳 · 시점 | 중복 방지 |
|---|---|---|---|---|---|
| 연동하기 누름 | `Calendar Connect Clicked` | — | `surface` = `my_joined` | front | — |
| 연동 실패 | `Calendar Connect Failed` | — | `reason` = `cancelled` · `denied` · `error` (`error` 는 접수 전 즉시 실패(503)이거나 `GET` 이 `status = FAILED` 를 준 경우, `http_status` 포함) | front, 팝업 닫음 · 거절 · 최종 실패 | — |
| 연동 완료 | `Calendar Connected` | — | `reconnected` · `study_count` · `meeting_count` | **server**, 연동 커밋 뒤 비동기, 실패는 삼킨다 | `insert_id = calendar_connected_{connectionId}_{connectCount}` |
| 연동 해제 | `Calendar Disconnected` | — | — | **server**, 해제 커밋 뒤 | `insert_id = calendar_disconnected_{connectionId}_{connectCount}` |
| 일정 한 건 저장 누름 | `Calendar Event Add Clicked` | — | `surface` = `event` · `study_next_meeting`, `event_id` 또는 `study_id` | front, 링크를 연 순간. A·B 둘 다 (B 는 지금 계측이 없다) | — |

- 가입·결제처럼 **확정되는 사건**(연동 완료·해제)은 서버가 보낸다. 클릭·실패 같은 퍼널 단서는 front
- 이메일·Google 계정 정보·캘린더 ID 는 이벤트에 싣지 않는다. 분석 ID · 수집 중단 규칙은 기존과 같다
- GA4 는 쓰지 않는다 (권장 이벤트에 해당하는 것이 없다)

### 도메인 이벤트 (구현 PR 에서 domain-events 표에 추가)

| name | 언제 | 페이로드 | 구독자 |
|---|---|---|---|
| `calendar.connected` | 연동 성공 커밋 뒤, 연동 1건마다. 완료 조건부 갱신(영향 행 1)에 성공한 작업만 발행한다 | `accountId` · `connectionId` · `reconnected` · `studyCount` · `meetingCount`. 이메일 · 토큰 · 캘린더 ID 없음 | `AnalyticsEventListener` (@Async) |
| `calendar.disconnected` | 해제 커밋 뒤(실제로 바뀌었을 때만) | `accountId` · `connectionId` | `AnalyticsEventListener` (@Async). 토큰 폐기는 구독이 아니라 서비스가 메모리의 토큰으로 직접 부른다 (결정 9) |
| 동기화 신호 | 회차 추가·시간 변경·삭제 | [study-meeting 결정 4](../study-meeting/spec.md) 「회차 변경 알림은 범위 밖」이라 지금 이 이벤트가 없다. 구현 PR 이 `study_meeting.changed`(`studyId` · `studyGroupId`) 한 종류를 새로 둔다 | `CalendarSyncListener` (@Async, 대조 신호만) |

ops 알림은 보내지 않는다 (결정 14). 연속 실패가 문제가 되면 그때 [ops-alerts](../ops-alerts/spec.md) 표에 더한다.

---

## 보안·개인정보

- Google 리프레시 토큰은 암호문으로만 저장하고 응답·로그·이벤트·분석·`LAST_ERROR_CODE` 에 싣지 않는다. 암호화 키·OAuth 클라이언트 비밀은 코드·레포에 없다 (`process.env` / 설정 참조만, 값은 내부 시크릿 SSOT 에서 GitHub Actions Secret 으로 주입)
- 인가 코드·`state` 는 로그에 남기지 않는다 (400 응답 메시지에도 값을 넣지 않는다)
- `GOOGLE_EMAIL` 은 본인에게만 내리고 `maskEmail` 없이 쓰는 곳은 이 응답 하나다 (PRD 가 「연동 계정 · 이메일」 표시를 요구한다). 운영 도구·감사 로그에는 가려서 넣는다
- 사용자는 남의 연동을 가리킬 수 없다: 경로·본문에 계정/연동 ID 가 없고 서버가 로그인 계정으로만 조회한다
- 프론트 콜백 라우트는 `postMessage` 의 origin 을 검증한다 ([auth-flow 「팝업 메시지 검증」](../../docs/frontend-development-guide/auth-flow.md))
- 스코프는 최소(결정 1). Google Cloud 콘솔의 OAuth 동의 화면 심사 범주와 승인 절차는 [미확정 10](#미확정과-결정)

---

## 테스트 (구현 때 기준)

- 통합: 연동 접수(202, `PENDING`) 뒤 완료(신규 · 재연동) / `state` 변조·만료·다른 계정 → 400 / 스코프 누락 → 400 / 이미 연동 → 409 / Google 5xx·429 는 `PENDING` 을 유지하고 만든 일정을 보존 → **재시도가 같은 일정을 중복 생성하지 않음** / 해제 멱등(연동 중이 아니면 변경 없이 200) / **`PENDING` 의 토큰 보존, 주기 대조가 끝내면 `CONNECTED` 로 올라가고 `calendar.connected` 가 한 번만 나감 / 복구 불가 오류 · 2시간 초과는 `FAILED` 이고 이후 자동 완료되지 않음 / 인가 코드 교환 · 계정 확인 단계의 실패는 503 이고 DB 변경이 없음(다른 계정으로 전환하던 중이어도 기존 연동 정보가 그대로 유지됨)** / 경합(해제 중 완료 저장, 재연동 뒤 이전 작업의 완료 저장, 연동하기 두 개)에서 늦은 작업은 `CONNECTED` 로 바꾸지 못하고 이벤트도 내지 않음 / 해제 때 폐기 호출이 이 요청 안에서 메모리 토큰으로 가고 이벤트에는 토큰이 없음 / 폐기 시간 초과 · 모호한 실패는 503 이고 `DISCONNECT_UNCONFIRMED` 가 되며 `CONNECTED` 로 복귀하지 않음 / `DISCONNECTING` · `DISCONNECT_UNCONFIRMED` 중 동기화 제외, 인증 시작 · 연동하기는 409 / 미확인 상태에서 「다시 시도」의 재폐기(400 이미 무효)는 `DISCONNECTED` 가 됨 / 중단된 `DISCONNECTING` 은 `DISCONNECT_UNCONFIRMED` 로 취급됨 / `GET` 이 상태별로 `status` · `actions` 를 올바르게 내리고 `NOT_CONNECTED` 와 `REVOKED` 를 구분함 / 재연동 때 캘린더가 지워져 있으면 재생성하고 일정을 모두 다시 등록함 / 일정 호출 404 는 `calendars.get` 으로 구분함(캘린더 있음: 그 일정만 재생성, 없음: 캘린더 재생성과 대응 기록 비움) / 캘린더 생성 응답 직후 `CALENDAR_ID` 저장 실패는 메모리의 ID 로 다시 저장함 / 같은 연동에서 두 작업이 동시에 캘린더가 없는 상태를 읽어도 캘린더는 한 번만 생성됨(선점 경합) / 401 · 403 / 남의 연동이 보이지 않음
- 단위: 목표 집합 계산(상태 · 반 · 종료 전 경계 `SCHEDULED_AT + 1시간`) · 제목 조립(킥오프 · 중복 문구) · 해시가 같으면 Google 호출 없음 · 대조의 `D − L` / `D ∩ L` / `L − D` · 토큰 암복호화(키 교체) · `state` 서명
- Google 은 실제로 부르지 않는다. 어댑터 경계에서 대역으로 바꾼다
- 사용자 동작이 바뀌는 PR 이라 **prober 테스트 케이스**를 PR 에 같이 올린다 (AGENT.md 개발 규칙 5)

---

## 미확정과 결정

> 번호는 처음 쓴 순서 그대로다(다른 문서가 번호로 가리킨다). 2026-11-29 에 추천안을 모두 채택해 **결정됨** 표시를 달았다. 남은 것만 열려 있다. 팀이 정할 것은 [docs/share](../../docs/share/2026-11-29-calendar-integration-decisions.md) 에도 한 건으로 남겼다.

| # | 항목 | 상태 | 내용 |
|---|---|---|---|
| 1 | 연동하기 처리 방식 | **결정됨** | 결정 11. 접수 후 비동기로 처리하고 상한과 처리 시간 예산은 두지 않는다. 프록시·로드밸런서 시간 초과 값도 더는 필요하지 않다 |
| 2 | 끝나지 않은 일정의 삭제·이탈·반 이동 | **결정됨** | 결정 12. 구글 일정도 지운다. PRD 에는 `crew-joined-studies` §1-2 「정책」에 한 줄 더한다 (구현 PR) |
| 3 | C 일정의 설명·장소·언어 | **결정됨** | 결정 13 |
| 4 | 반영 지연·주기·ops 알림 | **결정됨**(잠정) | 결정 14 |
| 5 | 해제 때 Google 토큰 폐기 실패 | **결정됨** | 결정 9. 폐기가 성공하지 않으면 「해제 결과 미확인」으로 두고 연동 유지로 확정하지 않는다. 다시 시도는 사용자가 한다 (#579 PRD 「권한 취소 결과가 불명확한 경우를 해제 실패로 단정하지 않는다」, PR #578 리뷰) |
| 6 | 권한 취소 뒤 안내 | **결정됨** | 결정 18. `GET` 이 `status = REVOKED` 로 구분해 내리고 화면은 연결 끊김 안내와 「다시 연동하기」를 보인다 (#579 PRD). 반영 지연은 최대 15분 |
| 7 | 연동 기록 보관 기간 | **결정됨** | 결정 15. 기간을 두지 않는다. 해제 때 이메일을 비우고 나머지는 탈퇴 때까지. 개인정보처리방침에 Google 계정 연동 항목이 들어가는지는 법무·기획 확인 (data-retention 스펙도 처리방침 개정은 범위 밖으로 두었다) |
| 8 | 행사 버튼 노출 판정 | **결정됨** | 서버 필드 `myRegistration.canAddToCalendar` ([행사 한 건 저장](#행사-한-건-저장-a-새-api-없음)). event-registration 스펙 · PRD 반영 완료 |
| 9 | OMTM | **결정됨** | 결정 16. 서비스 OMTM 은 없고 이 기능은 회차 출석률 관찰로 적는다 |
| 10 | **[NEEDS CLARIFICATION]** Google Cloud 동의 화면과 구글 API 확인 | 열림 | 공식 문서로 확인된 것: 이 스코프는 보조 캘린더 생성과 그 안 일정의 조회·생성·변경·삭제를 허용한다. 확인 안 된 것: ① 이 스코프가 민감 범주(앱 심사 대상)인지 — 콘솔에서 확인 ② (결정됨) 캘린더 전용 새 OAuth 클라이언트를 둔다 (결정 20) ③ stage/prod 등록 ④ 앱 게시 상태가 「테스트」이면 리프레시 토큰이 짧게 만료할 수 있는지(기억 기반, 공식 문서 미확인) ⑤ 삭제한 일정 ID 재사용 · `patch` 로 복원 가능 여부는 구현 때 실제 호출로 확인 ⑥ 구글 폐기가 같은 계정의 새 토큰에 영향을 주는지, 이미 무효인 토큰 폐기의 응답 코드, 삭제된 캘린더에 대한 `calendars.get` 응답 코드(404 · 410 중 무엇인지)는 구현 담당이 실제 계정으로 확인한다 (해제 직후 재연동 포함). ⑦ `calendarList.list` 가 이 스코프에서 실제로 동작하는지, 동작하면 기존 ‘StudyClub’ 을 먼저 찾아 중복 생성을 줄일 수 있는지 확인한다. 나머지는 구현 중 BE 담당이 확인하고, 인프라 지원이 필요하면 인프라 담당과 협의한다 (값은 내부 SSOT) |
| 11 | 연동 작업이 진행되는 동안의 표시 | **결정됨** | 결정 4 · 11 · 19. 서버 재시도를 유지하고 재시도 중에는 「처리 중」을 보인다. 요청 시간 초과만으로 실패를 보이지 않고, 복구 불가 오류나 기한 초과로 끝난 작업만 `FAILED` (#579 PRD). 재시도 간격 15분, 최대 2시간(잠정) |
| 12 | **[NEEDS CLARIFICATION]** 코드 교환 · 계정 확인 단계의 실패 | 열림 | 인가 코드가 1회용이라 이 단계에서 실패하면 서버가 재시도할 작업이 아직 없다. 지금은 503 과 「캘린더를 연동하지 못했어요」+「다시 시도」로 즉시 실패를 보인다. #579 PRD 의 「서버가 재시도하는 동안은 처리 중」 문구와 어긋나지 않는지 기획 확인 |
