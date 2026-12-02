# 구글 캘린더 연동 Tasks

> Plan: [plan.md](./plan.md) | Spec: [spec.md](./spec.md)
> 날짜: 2026-11-29

## 포맷: `[ID] [P?] 설명`

- **[P]**: 병렬 실행 가능 (다른 태스크와 파일이 겹치지 않음)
- Phase 는 의존성 기준. Phase N 이 끝나야 Phase N+1 시작
- 경로의 `{n}` 은 구현 시점 최신 beta 의 다음 마이그레이션 번호

---

## Phase 0: 착수 조건 (코드 전)

- [ ] T000 구현 담당이 시작 전에 확인(미확정 10): 구글 클라우드 콘솔의 스코프 범주 · 클라이언트 · 게시 상태와, 실제 계정으로 하는 호출 확인(→ [plan.md 「구현 담당 인수인계」](./plan.md#구현-담당-인수인계)). 결과를 해당 결정(6 · 9 · 21 · 22)과 `docs/share/2026-11-29-calendar-integration-decisions.md` 에 반영한다
- [ ] T001 [P] 인프라 담당과 캘린더 전용 OAuth 클라이언트 생성 · 스코프 · 콜백 URI · 심사 범주(stage · 운영 별), 토큰 암호화 키 · `state` 서명 키 주입 방식 확인 (미확정 10). 값은 레포에 적지 않는다
- [ ] T002 결정에 따라 spec.md 상태를 `스펙확정` 으로 올리고 PRD §3 개발 범위 표(`BE · Google 캘린더 연동`)를 「구현중」으로

## Phase 1: Infrastructure (domain · DB)

- [ ] T010 `backend/domain/src/main/resources/db/migration/V{n}__create_calendar_connection.sql` — `CALENDAR_CONNECTION`(`CONNECT_STARTED_AT` · `ATTEMPT_RECONNECT` · `DISCONNECTING_SINCE` · `CALENDAR_CREATING_SINCE` 포함) · `CALENDAR_EVENT_LINK`, 유일 제약 · 인덱스
- [ ] T011 `domain/calendar/CalendarConnection.java` · `CalendarEventLink.java` (`BaseEntity` 상속, setter 없음, 상태 전이 메서드)
- [ ] T012 [P] `domain/calendar/CalendarConnectionRepository.java`
- [ ] T013 [P] 포트 `domain/calendar/CalendarGateway.java` · `CalendarTargetReader.java`
- [ ] T014 [P] `docs/erd/CALENDAR_CONNECTION.md` · `CALENDAR_EVENT_LINK.md` · `docs/erd/README.md` 행
- [ ] T015 단위 테스트 `CalendarConnectionTest` — 상태 전이(PENDING→CONNECTED→DISCONNECTED→CONNECTED, REVOKED), `statusView()` · `actions()` 상태별 표(행 없음 · `DISCONNECTED` 는 `NOT_CONNECTED`), `reconnectedWith`, 토큰 비움 규칙

## Phase 2: Google 연결 (api)

- [ ] T020 [P] `api/calendar/TokenCipher.java` + 단위 테스트 (암복호화 · 키 교체 · 변조 거절)
- [ ] T021 [P] `api/calendar/StateSigner.java` + 단위 테스트 (서명 · 만료 · 계정 불일치)
- [ ] T022 `api/calendar/GoogleCalendarClient.java` — `calendars.get/insert` · `events.insert/patch/delete`, 429/5xx 백오프
- [ ] T022a `api/calendar/GoogleCalendarOAuthClient.java` — 코드 교환 · 리프레시 · `revoke` · userinfo. 캘린더 전용 설정(`GOOGLE_CALENDAR_*`)이 없으면 `EXTERNAL_SERVICE_ERROR`. 기존 `GoogleOAuthClient` 와 설정 · 빈을 공유하지 않는다
- [ ] T022b [P] 설정: `application.yml` · `.env.example` · `docker-compose.yml` · 배포 워크플로 시크릿 참조에 `GOOGLE_CALENDAR_CLIENT_ID/SECRET/REDIRECT_URI` 추가 (값은 레포에 없음, 로컬은 비워 둔다)
- [ ] T023 `ErrorCode` 에 `CALENDAR_AUTHORIZATION_INVALID`(400) · `CALENDAR_SCOPE_MISSING`(400) · `CALENDAR_ALREADY_CONNECTED`(409) · `CALENDAR_OPERATION_IN_PROGRESS`(409) · `CALENDAR_DISCONNECT_UNCONFIRMED`(503)

## Phase 3: 연동 API (GET · POST authorization · POST · DELETE /api/me/calendar-connection)

- [ ] T030 DTO `api/calendar/dto/` — 상태 응답 · 인가 주소 응답 · 연동 요청 · 접수 응답(202)
- [ ] T031 `api/calendar/CalendarTargetReaderImpl.java` — 대상 스터디·회차 쿼리 (`my-studies` relation 판정 재사용, N+1 없음)
- [ ] T032 `api/calendar/CalendarEventTitle.java` + 단위 테스트 (킥오프 · 중복 문구 · 회차 제목 없음. PRD 예시를 케이스로)
- [ ] T033 `api/calendar/CalendarSyncService.java` — `reconcile` (D−L · D∩L · L−D, 해시, 시도 식별자 조건부 저장, 캘린더 존재 확인 · 일정 404 구분, 생성 응답 직후 `CALENDAR_ID` 즉시 저장, 같은 연결의 캘린더 생성 선점) + 단위 테스트
- [ ] T034 `api/calendar/CalendarConnectionService.java` — status · authorization(`CONNECTED` · `PENDING` · `DISCONNECTING` · `DISCONNECT_UNCONFIRMED` 이면 409) · connect(코드 교환 · 스코프 · 계정 확인까지 DB 쓰기 없이 마친 뒤 한 트랜잭션으로 토큰 · 계정 · `PENDING` · 시도 식별자 저장(계정이 바뀌면 옛 캘린더 정보 정리), 202 접수, 비동기 작업 시작) · disconnect(`DISCONNECTING` 표시, 이 요청 안에서 메모리 토큰으로 구글 폐기, 성공 시 `DISCONNECTED`, 그 밖의 결과는 `DISCONNECT_UNCONFIRMED` + 503(`CONNECTED` 로 복귀하지 않음, 다시 시도는 재폐기), 상태 변경으로 진행 중 작업 무효화)
- [ ] T035 `api/calendar/CalendarConnectionController.java` (`@RequireOnboarding`)
- [ ] T036 통합 테스트 — 성공(신규 · 재연동) · `state` 변조/만료/타 계정 400 · 스코프 누락 400 · 이미 연동/진행 중 409 · 시도 식별자 경합(해제 중 완료, 재연동 뒤 이전 작업 완료)에서 늦은 작업이 `CONNECTED` 를 만들지 못하고 이벤트도 없음 · 접수 202 와 처리 중 `GET`(`PENDING`) · Google 실패는 `PENDING` 유지 + 토큰 보존 + 재시도 중복 없음 · 복구 불가 오류 · 2시간 초과는 `FAILED` 이고 자동 완료 없음 · 코드 교환 · 계정 확인 실패는 503 이고 DB 변경 없음(다른 계정 전환 중에도 기존 연동 정보 유지) · 해제 멱등(연동 중이 아니면 200) · 폐기 시간 초과 · 모호한 실패는 503 + `DISCONNECT_UNCONFIRMED`(`CONNECTED` 복귀 없음) · 미확인 상태의 동기화 제외 · `DISCONNECTING` · 미확인 중 인증 시작 · 연동하기 409 · 미확인에서 다시 시도의 재폐기(400)는 `DISCONNECTED` · 중단된 `DISCONNECTING` 은 미확인 취급 · 해제 때 폐기가 메모리 토큰으로 가고 이벤트에 토큰 없음 · `GET` 상태별 `status` · `actions` (`NOT_CONNECTED` 와 `REVOKED` 구분) · 재연동 때 삭제된 캘린더 재생성 · 일정 404 구분 · 동시 작업의 캘린더 생성 선점 경합(한 번만 생성) · 401 · 403 · 남의 연동 비노출
- [ ] T037 [P] SecurityConfig 변경 없음 확인 (기본 인증 필요)

## Phase 4: 자동 반영

- [ ] T040 `study_meeting.changed` 이벤트 정의 + 사이트·백오피스 회차 생성·수정·삭제 서비스에서 발행 (`StudyMeetingService` · `AdminStudyMeetingController` 경로)
- [ ] T041 `CalendarSyncListener` — 회차 변경 · `study_participant.joined` · `withdrawn` 구독 (`AFTER_COMMIT` · `@Async` · `fallbackExecution`, 다른 빈)
- [ ] T042 주기 대조 스케줄러 (시도 식별자나 상태가 달라진 작업은 폐기, 완료 · 실패 저장은 `STATUS` + `CONNECT_STARTED_AT` 조건부 갱신, 개별 연동 실패 격리, 복구 가능 오류는 `PENDING` 유지 후 재시도, 복구 불가 오류 · 2시간 초과는 `FAILED` + 토큰 삭제, 토큰 `invalid_grant` 는 `CONNECTED` 면 `REVOKED` · `PENDING` 이면 `FAILED`, 전부 등록되면 `CONNECTED` 승격 + `calendar.connected` 한 번)
- [ ] T043 통합 테스트 — 회차 추가·시간 변경이 연동에 반영 / 해시 같으면 Google 미호출 / 삭제·명부 이탈·반 이동 시 구글 일정과 대응 기록 삭제(404·410 은 성공, 결정 12) / 주기 대조가 유실을 메움
- [ ] T044 `AccountDeletionService` 에 연동 삭제 단계 (삭제 전 토큰 복호화 → 커밋 뒤 폐기) + 테스트, [user-leave](../user-leave/spec.md) 스펙 한 줄

## Phase 5: 계측

- [ ] T050 `calendar.connected` · `calendar.disconnected` 이벤트 + `AnalyticsEventListener` 서버 이벤트 2종 (`insert_id` 규칙) + 테스트
- [ ] T051 [P] `specs/analytics/spec.md` 표에 5종 추가 · `specs/domain-events/spec.md` 표에 3종 추가
- [ ] T052 [P] front 이벤트 3종 (`Calendar Connect Clicked` · `Calendar Connect Failed` · `Calendar Event Add Clicked`) — 허용 확인·`PageViewTracker` 와 같은 경로

## Phase 6: FE 연동 (core-front)

- [ ] T060 `features/calendar/repository.ts` · `queries.ts` (Zod 스키마, `lib/http.ts`)
- [ ] T061 팝업 UI — 연동 전 · 거절 · 실패 · 완료 · 연동 중 · 해제 · 해제 실패 · 재연동 (프로토 `CalendarSubscription.tsx` 문구 그대로, `@studyclub/ui` 부품, 줄표 금지 · `ui-copy`)
- [ ] T062 콜백 라우트 + `postMessage` origin 검증 ([auth-flow](../../docs/frontend-development-guide/auth-flow.md))
- [ ] T063 `/my/joined` 「내 시간대」 오른쪽 버튼
- [ ] T063a [P] BE: 행사 상세 `myRegistration.canAddToCalendar` — `ClubEventRegistration.canAddToCalendar(event, now)` 단위 테스트(CONFIRMED · 취소 · 종료 경계 `now < effectiveEndsAt`) + 통합 테스트, event-registration 스펙 상태 · PRD 개발 범위 표 갱신
- [ ] T064 [P] A: `EventDetailView` 「구글 캘린더에 추가」 (`myRegistration.canAddToCalendar` 로 노출, 링크 조립 `features/events/google-calendar.ts` + 단위 테스트, `endsAt` null 케이스, 온라인 링크 없음, 병행 행사)
- [ ] T065 [P] MSW 핸들러 (`packages/mock`) — 상태 시나리오 전환
- [ ] T066 화면 테스트 — 상태별 문구 (PRD 문구 일치)

## Phase 7: 문서 · 마무리

- [ ] T070 `01-planning/stories/crew-joined-studies/PRD.md` §1-2 「정책」에 삭제 정책 한 줄(결정 12), 두 PRD 개발 범위 표 갱신, `node scripts/check-dev-scope.mjs`
- [ ] T071 `pnpm --filter playground export-specs --check` (PRD·spec.ts 를 건드렸을 때)
- [ ] T072 `node scripts/check-component-drift.mjs`
- [ ] T073 `cd backend && ./gradlew check` · `pnpm test` (frontend) · 포맷 `spotlessApply`
- [ ] T074 prober 테스트 케이스를 PR 에 첨부

---

## Checkpoint

- [ ] 모든 Phase 완료
- [ ] spec.md 상태를 `구현완료` 로 변경
- [ ] `/spec review calendar` 검증 통과
- [ ] 마친 뒤 「`develop` 에 병합해서 스테이지에 올릴까요?」를 묻는다 (AGENT.md)
