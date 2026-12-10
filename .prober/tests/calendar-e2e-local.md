# 캘린더: 로컬 실연동 E2E (BE + Google)

대상: `feat/calendar-integration-be` 와 `feat/calendar-integration-fe` 가 합쳐진 로컬 스택. **실제** `GOOGLE_CALENDAR_*` · `CALENDAR_OAUTH_STATE_SECRET` · `CALENDAR_TOKEN_KEYS` · MySQL · Google Calendar API.

정본 스펙: [`specs/calendar/spec.md`](../../specs/calendar/spec.md) · 기획 [`crew-joined-studies/PRD.md`](../../01-planning/stories/crew-joined-studies/PRD.md) §1-2.

---

## 이미 있는 문서 (역할 구분)

| 문서 | 무엇을 검증 | Google / 실제 BE |
|------|-------------|------------------|
| [calendar-core-front.md](./calendar-core-front.md) | core-front UI · 문구 · 폴링 · MSW 프리셋 | ❌ (목 API) |
| [calendar-pending-playground.md](./calendar-pending-playground.md) 등 playground | 프로토 미리보기 상태 | ❌ |
| [`specs/calendar/spec.md`](../../specs/calendar/spec.md) | API 계약 · 상태 · 오류 코드 | 설계 정본 |
| `./gradlew check` · `CalendarConnectionIntegrationTest` | 연동 API 골격(mock OAuth/sync) | ❌ |
| **이 문서** | 로컬에서 사람이 돌리는 실연동 체크리스트 | ✅ |

UI 시나리오 번호 **CALENDAR-CORE-xx** 는 [calendar-core-front.md](./calendar-core-front.md) 와 같다. 실연동에서는 MSW를 끄고 같은 화면·문구 기대를 따르되, 아래 **BE-xx** 를 추가로 본다.

---

## 사전 조건

1. **브랜치**: BE + FE 캘린더 브랜치가 합쳐진 상태(로컬 merge 완료).
2. **`.env`** (이름만 — 값은 DM·로컬 생성, 커밋 금지):
   - 로그인: `GOOGLE_CLIENT_ID` / `SECRET` / `GOOGLE_REDIRECT_URI=http://localhost:4700/api/auth/callback`
   - 캘린더: `GOOGLE_CALENDAR_CLIENT_ID` / `SECRET` / `GOOGLE_CALENDAR_REDIRECT_URI=http://localhost:4700/api/calendar/callback`
   - `CALENDAR_OAUTH_STATE_SECRET`, `CALENDAR_TOKEN_KEYS` (형식 `keyId:base64(32바이트)`)
3. **Google Cloud**: 캘린더 전용 OAuth 클라이언트에 리디렉션 URI `http://localhost:4700/api/calendar/callback` 등록.
4. **실행** (권장):
   - `docker compose up -d mysql`
   - `cd backend && set -a && source ../.env && set +a && SERVER_PORT=28080 ./gradlew :api:bootRun`
   - `frontend`: `core-front/.env.local` → 루트 `.env` 심링크, `pnpm --filter core-front run dev`
   - ⚠️ `docker compose` 의 `api` 서비스만 쓰면 캘린더 env 가 안 들어갈 수 있음 → 위처럼 로컬 bootRun 권장.
5. **MSW**: 실 BE 를 보려면 개발자 도구 **MSW DevTool** 에서 **calendar** 핸들러 그룹 **끄기**. 네트워크에 `http://localhost:28080/api/me/calendar-connection` 이 찍혀야 함.
6. **계정**: 구글 로그인 + **온보딩 완료**. 참여 중 스터디 ≥1, 내 분반 **종료 전 회차** ≥1 (N·M > 0).

---

## A. 연동 · 해제 (핵심 E2E)

| ID | 절차 | 기대 결과 | 대응 CORE |
|----|------|-----------|-----------|
| E2E-A01 | `GET /api/me/calendar-connection` (로그인 후 Scalar 또는 네트워크) | `status=NOT_CONNECTED`, `studyCount`·`meetingCount` 가 데이터와 맞음 | CORE-02 |
| E2E-A02 | `/ko/my/joined` → 「구글 캘린더 연동」→ 「연동하기」 | 캘린더용 Google 동의(스코프 `calendar.app.created`). 로그인 OAuth 팝업과 **다른** client | CORE-03 |
| E2E-A03 | 동의 완료 | `4700/api/calendar/callback` → 팝업 닫힘 → `POST /api/me/calendar-connection` **202**, body `status=PENDING` | CORE-03 |
| E2E-A04 | 처리 중 UI | 「캘린더를 연동하고 있어요」, ~3초 간격 `GET` 폴링 | CORE-03 |
| E2E-A05 | 1~3분 대기 | `GET` → `status=CONNECTED`, `googleEmail` 표시. Google 캘린더에 **StudyClub** 캘린더 생성, 회차 일정 M건(제목·1시간 길이) | CORE-04 |
| E2E-A06 | 팝업 「닫기」 후 재오픈 | 자동 팝업 없음. `CONNECTED` 관리 화면(스터디 목록·연동 계정·해제) | CORE-05 |
| E2E-A07 | 「연동 해제」 | `DELETE` 200 → `DISCONNECTED`/`NOT_CONNECTED`. **Google 의 StudyClub 캘린더·기존 일정은 그대로** (스펙) | CORE-06 |
| E2E-A08 | 해제 후 다시 연동 완료 | 완료 토스트/문구 **「다시 연동했어요」** (`reconnected=true`) | CORE-07 |
| E2E-A09 | 동의 창에서 사용자가 닫기 | `POST /api/me/calendar-connection` **없음**, 연동 전 화면 | CORE-08 |
| E2E-A10 | 동의에서 권한 거절 | 거절 안내 문구, 연동 전 | CORE-09 |

---

## B. 동기화 (BE 변경 검증)

| ID | 절차 | 기대 결과 |
|----|------|-----------|
| E2E-B01 | `CONNECTED` 상태에서 참여 스터디의 **회차 시간 수정** (네비/캡틴 권한) | 수 초~수 분 내 Google 해당 일정 시간 변경 (`StudyMeetingChanged` + reconcile) |
| E2E-B02 | **새 회차 추가** | Google 에 새 일정 1건 (결정적 event id, 중복 insert 시 patch) |
| E2E-B03 | **종료된 회차 삭제** 또는 명부 이탈·반 이동으로 대상에서 빠짐 | Google 에서 해당 일정 **삭제** (스펙 결정 12) |
| E2E-B04 | 연동 직후 일부만 등록된 상태 시뮬레이션(네트워크 끊김 등) 어려우면 | `PENDING` 유지 시 폴링·15분 reconcile 로 eventual `CONNECTED` — 스펙 결정 4·11 |

| E2E-B05 | 같은 회차가 다시 대상이 되게 한다: 명부에서 빠졌다가(일정 삭제) 다시 참여하거나, 해제 · 재연동 뒤 대응 기록이 비어 같은 ID 로 다시 만들 때 | Google 캘린더에 그 일정이 **실제로 보인다**. 서버 로그 · DB 로 409 → `status=confirmed` patch 로 되살렸는지, 아니면 `scmtr1…` 새 ID 로 만들어 `CALENDAR_EVENT_LINK.GOOGLE_EVENT_ID` 가 바뀌었는지 기록한다 (스펙 결정 6 — 공식 문서에 없는 동작이라 실제 결과를 PR 에 남긴다) |
| E2E-B06 | 디스코드 주소가 있는 스터디의 회차를 연동한 뒤, 스터디의 디스코드 주소를 **지운다** | Google 일정의 설명에서 옛 주소가 **사라진다** (`description` 을 빈 값으로 보냄) |
---

## C. 행사 · 다음 회차 (서버 필드 + FE 링크)

| ID | 절차 | 기대 결과 | 대응 CORE |
|----|------|-----------|-----------|
| E2E-C01 | **참가 확정**·미종료 행사 상세 | `myRegistration.canAddToCalendar=true` → 「구글 캘린더에 추가」 | CORE-20 |
| E2E-C02 | 버튼 클릭 | 새 탭 `calendar.google.com` TEMPLATE URL (서버 저장 없음) | CORE-21 |
| E2E-C03 | 검토 중·취소·종료 행사 | 버튼 없음 (`canAddToCalendar=false`) | CORE-22 |
| E2E-C04 | 스터디 일정표 「다음 회차 구글 캘린더에 추가」 | TEMPLATE 링크만 (연동과 무관) | — |

---

## D. API · 오류 (선택, Scalar + JWT)

온보딩 완료 계정의 Bearer 로 호출.

| ID | 절차 | 기대 |
|----|------|------|
| E2E-D01 | 설정 비운 채 `POST .../authorization` | 503 `EXTERNAL_SERVICE_ERROR` |
| E2E-D02 | `CONNECTED` 에서 `POST .../authorization` | 409 `CALENDAR_ALREADY_CONNECTED` |
| E2E-D03 | `PENDING` 에서 `POST .../authorization` | 409 `CALENDAR_OPERATION_IN_PROGRESS` |
| E2E-D04 | 잘못된 `state` 로 `POST` | 400 `CALENDAR_AUTHORIZATION_INVALID` |
| E2E-D05 | 온보딩 미완료 계정 | 403 `ONBOARDING_REQUIRED` |

권한 취소(`REVOKED`)·`FAILED`·`DISCONNECT_UNCONFIRMED` 는 Google 계정 설정에서 앱 권한 제거·네트워크 차단 등으로 재현 — UI 는 CORE-12·13·15·16 과 동일.

---

## E. 회귀 · 자동화

| 실행 | 범위 |
|------|------|
| `cd backend && ./gradlew check` | 도메인 + 캘린더 통합(mock) |
| `cd frontend && pnpm --filter core-front test` | `CalendarSubscription`, callback route, `google-calendar` |
| CORE-17·18 (영문·모바일) | 실연동에서도 동일하게 수동 |
| CORE-30·31 (Amplitude) | 로컬 디버그 모드에서 이벤트명만 확인 (운영 키 없으면 미전송 가능) |

---

## 통과 기준 (PR 전 최소)

- **필수**: E2E-A02 ~ A07, E2E-B01, E2E-C01 ~ C02, `./gradlew check`, core-front 캘린더 유닛 테스트.
- **권장**: E2E-A08, B02, C03, D02.
- **스테이지 배포 후**: 동일 표를 stage URL·시크릿으로 한 번 더 (별도 기록).

검증 결과: _(날짜 / 검증자 / 브랜치 / 메모)_