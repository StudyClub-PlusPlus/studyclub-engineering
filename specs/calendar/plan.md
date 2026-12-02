# 구글 캘린더 연동 구현 계획

> Spec: [spec.md](./spec.md) | 날짜: 2026-11-29
> **2026-11-29: 미확정 1~9 · 11 은 결정됨.** PR #578 리뷰로 결정 4 · 9 · 11 을 고치고 결정 17(시도 식별자) · 18(상태 응답) · 19(재시도 정책) · 20(OAuth 클라이언트) · 21(캘린더 존재 확인) · 22(생성 결과 불명확) · 23(연동 시작 저장 순서) · 24(캘린더 생성은 한 작업만)을 더했다. 남은 것은 10(구글 클라우드 설정 · 구글 API 실제 호출 확인, 인프라)과 12(코드 교환 · 계정 확인 단계 실패의 즉시 실패 처리, 기획)이다. 10 의 ⑤(삭제한 일정 ID 재사용)는 일정 대응 코드를 쓰기 전에 확인한다 ([미확정과 결정](./spec.md#미확정과-결정))

## 대상 엔드포인트

| Method | Path | 설명 |
|--------|------|------|
| GET | /api/me/calendar-connection | 연동 상태 · 대상 스터디 · 일정 수 · 연동 계정 |
| POST | /api/me/calendar-connection/authorization | 동의 화면 주소 + `state` |
| POST | /api/me/calendar-connection | 연동 접수(202): 코드 교환 · 계정 확인 → `PENDING` 저장. 일정 등록은 비동기 작업 |
| DELETE | /api/me/calendar-connection | 해제: `DISCONNECTING` 표시 + 요청 안 동기 폐기, 200 `{status}` (멱등), 폐기 결과를 알 수 없으면 503 + `DISCONNECT_UNCONFIRMED` |

내부(API 아님): `CalendarSyncService.reconcile(connectionId)`, 주기 대조 스케줄러, 동기화 신호 구독자.
A(행사 한 건)·B(다음 회차 한 건)는 새 엔드포인트 없음. A 는 event-registration 상세 응답에 `myRegistration.canAddToCalendar` 한 필드를 더하고(스펙 반영 완료) 화면이 그 값으로 버튼을 그린다. B 는 변경 없음.

## 기술 결정

| 결정 | 선택 | 이유 |
|------|------|------|
| Google 호출 | `RestClient` 직접 호출 (`GoogleCalendarClient`) | 새 라이브러리 합의 불필요. 호출이 5종뿐. 기존 `GoogleOAuthClient` 패턴 |
| OAuth 클라이언트 | 캘린더 전용 클라이언트와 설정 키(`GOOGLE_CALENDAR_*`), 어댑터 `GoogleCalendarOAuthClient` 분리 | spec 결정 20. 로그인 설정과 독립으로 스코프 · 리디렉션 · 심사를 다룬다 |
| 도메인 ↔ Google 경계 | `domain.calendar` 에 포트 `CalendarGateway`, `api.calendar` 에 Google 어댑터 | 서비스·도메인 테스트에서 Google 을 대역으로 바꾼다. 기존 포트·어댑터 방식 ([ddd-guide](../../docs/backend-development-guide/ddd-guide.md)) |
| 동기화 | 목표 상태 대조 + 이벤트는 신호 + 15분 주기 안전망 | spec 결정 5. 이벤트 유실·입구 누락에 강하다 |
| 토큰 암호화 | AES-256-GCM, 키 번호(`ENC_KEY_ID`)로 교체 가능 | spec 결정 7. 키는 env (`CALENDAR_TOKEN_KEYS` 형태), 값은 내부 SSOT |
| `state` | HMAC 서명(상태 저장 없음) | spec 결정 8. 새 테이블 불필요 |
| 일정 ID | `scmtg` + 회차 ID base32hex, 409 면 `patch` | spec 결정 6. Google 허용 문자 `a-v0-9`, 길이 5~1024자라 `scmtg` 접두로 최소 길이를 맞춘다 |
| 동시성 | 상태 조건부 UPDATE(`WHERE STATUS = ?`, 저장소 선례) + 시도 식별자(`CONNECT_STARTED_AT`). 임대 · 행 잠금 없음, Google 호출은 트랜잭션 밖 | spec 결정 17. 해제가 늦은 완료 저장에 덮어써지는 경쟁과 재연동 때 옛 작업이 새 시도를 완료시키는 경쟁을 막고, 일정 ID 가 결정적이라 중복 실행은 무해하다 ([jpa-guide](../../docs/backend-development-guide/jpa-guide.md)) |
| 캘린더 생성 | 같은 연결에서 한 번에 한 작업만. 참고 안: `CALENDAR_CREATING_SINCE` 선점(2분 만료). 방식은 구현 담당이 선택 | spec 결정 24. 캘린더 ID 는 구글이 정해 결정적이지 않아, 작업이 중복 실행되면 중복 캘린더가 된다 |
| 스케줄러 | 기존 cleanup 스케줄러 패턴 재사용. 실행 중이면 건너뜀 | 새 인프라(큐) 없음 |
| 목표 집합 계산 | `my-studies` 의 `relation` 판정과 같은 메서드를 재사용, 쿼리는 연동 전체를 한 번에 (연동 계정 ID 묶음 → 회차 IN) | N+1 방지. 같은 판정을 두 곳에서 구현하지 않는다 |
| 연동하기 처리 | 접수 후 비동기. 요청 안에서는 코드 교환 · 계정 확인까지만 하고 202. 일정은 하나씩 등록, 복구 가능 오류는 `PENDING` 유지 + 15분 주기 대조가 재시도, 복구 불가 · 2시간 초과는 `FAILED` | spec 결정 4 · 11 · 19. 결정적 일정 ID 와 토큰 보존으로 동의 반복 없이 수렴한다 |
| 토큰 폐기 | 해제 요청 안에서 동기 호출(제한 시간 잠정 5초). 성공이면 해제 완료, 그 밖의 결과는 해제 결과 미확인(`DISCONNECT_UNCONFIRMED`)으로 두고 사용자가 다시 시도. 탈퇴는 요청 뒤 최선 노력. 둘 다 메모리의 토큰을 직접 넘김 | spec 결정 9. 늦은 폐기가 새 연결을 취소하는 경쟁을 없애고, 구글이 처리했는지 모르는 시간 초과를 연동 유지로 단정하지 않는다. 이벤트에는 토큰을 싣지 못한다 ([domain-events](../domain-events/spec.md)) |
| 삭제된 일정 | 끝나지 않은 `L − D` 는 Google 일정을 지운다 (404·410 은 성공) | spec 결정 12 |
| 회차 제목 규칙 | 서버에 한 곳(`CalendarEventTitle`)만 둔다. FE(B 버튼)는 이미 같은 규칙을 가진다 | 두 곳이 어긋나지 않게 테스트 케이스를 공유 (PRD 의 예시 값을 양쪽 테스트에 넣는다) |

## 애그리거트 매핑

[ddd-guide](../../docs/backend-development-guide/ddd-guide.md) 기준.

- `CalendarConnection` (루트) → `CalendarConnectionRepository`
  - 규칙은 엔티티에: `connect(...)` · `markPending()` · `disconnect()` · `revoke()` · `statusView()` · `actions()` · `reconnectedWith(subject)`. setter 없음
  - `CalendarEventLink` 는 루트를 통해서만 (같은 애그리거트라 FK 허용)
- 회차(`StudyMeeting`) · 명부(`StudyParticipant`) · 스터디 → **ID 참조**, 읽기 전용 쿼리 포트 `CalendarTargetReader` (domain 정의, api 구현). 연동 애그리거트가 회차를 소유하지 않는다
- 판정 필드(`status`, `actions`, `studyCount`, `meetingCount`)는 `CalendarConnection.statusView()` · `actions()` + `CalendarTargetReader` 결과로 한 서비스가 계산, 컨트롤러는 그대로 싣는다

## 구현 순서

1. 마이그레이션 `V{n}__create_calendar_connection.sql` (번호는 구현 시점 beta 에서 확인) + 엔티티 · `docs/erd/CALENDAR_CONNECTION.md` · `CALENDAR_EVENT_LINK.md`
2. 도메인: `CalendarConnection` 상태 전이 + 단위 테스트, `CalendarGateway` 포트, `CalendarTargetReader` 포트
3. 인프라: `TokenCipher`, `StateSigner`, `GoogleCalendarClient`(토큰 교환·캘린더·일정·폐기) — 설정이 비면 `EXTERNAL_SERVICE_ERROR`
4. 서비스: `CalendarConnectionService`(authorization · connect · disconnect · status), `CalendarSyncService.reconcile`
5. 컨트롤러 + DTO + 오류 코드 5종 (`CALENDAR_AUTHORIZATION_INVALID` · `CALENDAR_SCOPE_MISSING` · `CALENDAR_ALREADY_CONNECTED` · `CALENDAR_OPERATION_IN_PROGRESS` · `CALENDAR_DISCONNECT_UNCONFIRMED`) + SecurityConfig(인증 필요: 기본값이라 변경 없음 확인)
6. 신호: `study_meeting.changed` 발행(회차 생성·수정·삭제 서비스, 같은 트랜잭션) + 구독자 `CalendarSyncListener`(AFTER_COMMIT · @Async · fallbackExecution). 기존 `study_participant.joined` · `withdrawn` 구독 추가
7. 주기 대조 스케줄러: 시도 식별자나 상태가 달라진 작업은 폐기, 개별 연동 실패 격리, 복구 가능 오류는 `PENDING` 유지 후 재시도, 복구 불가 오류 · 2시간 초과는 `FAILED`, 전부 등록되면 `CONNECTED` 승격
8. 탈퇴 연동: `AccountDeletionService` 단계에 연동 행·대응 기록 삭제 + 폐기 시도 ([user-leave](../user-leave/spec.md) 한 줄)
9. 분석: 서버 이벤트 2종 + `AnalyticsEventListener` 구독, analytics · domain-events 스펙 표 갱신
10. 테스트 — 통합(성공 + 실패 코어) + 단위, prober 케이스
11. FE (core-front): `features/calendar/` (repository · queries · 팝업 UI), 콜백 라우트, `/my/joined` 버튼. 부품은 `@studyclub/ui` 먼저 (`Modal` · `Button` · 상태 문구). 기준은 playground `CalendarSubscription.tsx`
12. BE: `myRegistration.canAddToCalendar` (`ClubEventRegistration.canAddToCalendar(event, now)` + event-registration 스펙 상태 갱신 + 테스트). FE: A 행사 「구글 캘린더에 추가」 (`EventDetailView`, 이 필드로 버튼을 그림), 계측 이벤트 front 3종 (B 버튼 포함)
13. 문서: `docs/erd`, `specs/domain-events`, `specs/analytics`, PRD 개발 범위 표(`BE · Google 캘린더 연동` 상태), `.prober/map` 갱신 여부 확인, `docs/share` 반영 칸

## 의존성

- ERD 변경: **있음** (새 테이블 2개)
- SecurityConfig: 변경 없음 (인증 필요가 기본). 새 `permitAll` 없음
- 설정·시크릿: **캘린더 전용 OAuth 클라이언트**(스코프 `calendar.app.created` 와 콜백 URI 등록, 로그인 클라이언트와 별개), 토큰 암호화 키, `state` 서명 키. 모두 내부 SSOT 에서 주입 (미확정 10). `.env.example` · `docker-compose.yml` · 배포 시크릿 참조에 `GOOGLE_CALENDAR_*` 를 더한다
- 다른 스펙: [my-studies](../my-studies/spec.md)(relation 판정), [study-meeting](../study-meeting/spec.md)(회차 번호·변경 입구), [study-participant](../study-participant/spec.md)·명부 이벤트, [user-leave](../user-leave/spec.md)(탈퇴 단계), [domain-events](../domain-events/spec.md), [analytics](../analytics/spec.md), [event-registration](../event-registration/spec.md)(A, 미확정 8)
- 새 외부 라이브러리: 없음

## 리스크

- **재시도 종료 기준**: 2시간(잠정)과 복구 가능/불가 오류 분류가 실제 장애 양상에 맞는지 운영하며 조정한다. 코드 교환 · 계정 확인 단계의 실패는 DB 를 건드리지 않고 작업이 없어 즉시 실패로 처리하며 기획 확인 대기 (미확정 12)
- **Google 할당량**: 연동 수가 늘면 주기 대조가 호출을 낭비한다. 해시 비교로 변화 없으면 호출하지 않는 것이 핵심이다. 한 번 대조에 `events.list` 같은 전체 조회는 하지 않는다 (우리 대응 기록을 기준으로 한다)
- **사용자가 Google 에서 일정 · 캘린더를 직접 지움**: 캘린더 전체를 지웠으면 연동 시작 때와 일정 호출 404 때 `calendars.get` 으로 감지해 다시 만든다. 개별 일정만 지운 경우는 내용이 같으면 되살리지 않는다 (결정 21)
- **회차 변경 입구가 둘** (사이트 · 백오피스 `AdminStudyMeetingController`): 두 입구 모두 신호를 낸다. 한쪽을 빠뜨려도 주기 대조가 메우지만 지연이 생긴다
- **재시도 동시 실행**: 같은 연동에 작업이 둘 이상 돌 수 있다. 일정 ID 가 결정적이라 중복은 무해하고, 상태를 바꾸는 저장만 상태 조건과 시도 식별자 조건부 갱신으로 막는다 (스펙 「동시성」)
- **PII**: Google 이메일을 응답 한 곳 외에 어디에도 평문으로 내보내지 않는다. 구현 리뷰에서 로그·예외 메시지·이벤트를 점검
- **본 스펙이 PRD 를 넘어서 정한 것**: 결정 4(`PENDING` · `FAILED`) · 6 · 9(동기 폐기) · 19(재시도 정책)와 동기화 신호는 PRD 가 직접 말하지 않는다. #579 PRD 의 상태 계약과 어긋나지 않는지 구현 전에 기획에 확인한다 (미확정 12)


## 구현 담당 인수인계

이 스펙은 작성자와 구현자가 다르다. 스펙을 쓴 사람은 구현하지 않으므로, 구현 중에 확인해야 하는 것을 여기에 모은다. 막히는 곳은 [spec.md 「미확정과 결정」](./spec.md#미확정과-결정)을 먼저 본다.

### 1. 실제 호출로 확인할 것 (공식 문서에 없음)

| 항목 | 왜 | 확인 전 가정 | 결과를 반영할 곳 |
|---|---|---|---|
| 구글 폐기가 같은 계정의 새 토큰에 영향을 주는지 (해제 직후 재연동) | 문서는 "완전히 반영되기까지 시간이 걸릴 수 있다"고만 한다 | 영향 없음. 있어도 `REVOKED` 로 감지돼 다시 연동하면 복구 | 결정 9 |
| 이미 무효인 토큰 폐기의 응답 코드 | 문서에 없음 | 400 을 성공으로 본다 | 결정 9, 해제 처리 3번 |
| 삭제된 캘린더에 대한 `calendars.get` 응답 코드 | 문서에 없음 | 404 · 410 모두 「없음」 | 결정 21 |
| 지운 일정 ID 를 `insert` / `patch` 로 되살릴 수 있는지 | 문서는 "복원할 수 있다"고만 한다 | `patch` 로 `status = confirmed`. 안 되면 ID 끝에 순번을 붙여 새 ID | 결정 6 |
| `calendarList.list` 가 이 스코프에서 동작하는지 | 스코프 목록에 없음 | 동작하지 않음 | 결정 22 |
| `calendars.insert` 로 설명 필드를 쓸 수 있는지 | 문서는 `summary` 만 쓰기 가능으로 적음 | 쓰지 않음 | 선택 |

### 2. 설정과 인프라 (인프라 담당과 협의)

- 캘린더 전용 OAuth 클라이언트 생성, 스코프(`calendar.app.created`)의 심사 범주, stage · 운영 등록 (결정 20, 미확정 10)
- 앱 게시 상태가 「테스트」이면 리프레시 토큰이 짧게 만료할 수 있는지 (기억 기반, 공식 문서 미확인)
- 토큰 암호화 키와 `state` 서명 키. 값은 레포에 없고 내부 시크릿 저장소에서 주입한다
- `.env.example` · `docker-compose.yml` · 배포 시크릿에 `GOOGLE_CALENDAR_*` 를 더한다

### 3. 잠정값 (운영하며 조정)

| 값 | 현재 | 근거 |
|---|---|---|
| 상태 폴링 간격 | 3초 | 팝업이 열려 있는 동안만 (결정 11) |
| 주기 대조 · 재시도 간격 | 15분 | 결정 14 · 19 |
| 재시도 종료 기한 | 시작 후 2시간 (15분 간격, 최대 8번 시도) | 결정 19. 처리 중에는 사용자에게 버튼이 없어 길게 잡지 않았다 |
| 구글 폐기 제한 시간 | 5초 | 결정 9 |
| 중단된 해제로 보는 시간 | 2분 | 결정 9 |
| 캘린더 생성 선점 만료 | 2분 | 결정 24 |

### 4. 기획 확인 대기

- 미확정 12: 코드 교환 · 계정 확인 단계의 실패를 즉시 실패(「다시 시도」)로 보여도 되는지
- #579 PRD 의 상태 표에 「해제 결과 미확인」 한 줄과, 해제 실패 문구 「현재 연동은 유지돼요」 수정이 필요하다. 기획이 소유한 문서라 스펙 PR 에서 고치지 않는다 (결정 9)

### 5. 스펙 밖에서 같이 고칠 문서 (구현 PR)

- `docs/erd` 에 `CALENDAR_CONNECTION` · `CALENDAR_EVENT_LINK`
- `specs/analytics` 이벤트 표(5종)와 `specs/domain-events` 표(3종)
- `specs/user-leave` 삭제 단계에 연동 삭제 한 줄
- `01-planning/stories/crew-joined-studies/PRD.md` §1-2 정책에 「끝나지 않은 일정은 서버가 지운다」(결정 12) 한 줄과 개발 범위 표의 상태
- `specs/event-registration` 의 `canAddToCalendar` 는 행사 신청 BE 담당과 맞춰 구현한다
- 사용자 동작이 바뀌므로 prober 테스트 케이스를 구현 PR 에 올린다 (AGENT.md 개발 규칙 5)
