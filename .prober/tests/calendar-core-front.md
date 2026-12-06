# 캘린더: core-front 연동과 일정 한 건 저장

대상: core-front 개발 서버(`next dev`, MSW 켜짐) `/ko/my/joined` · `/en/my/joined` · 행사 상세 `/ko/events/1001` · 스터디 일정표. 백엔드 캘린더 API 가 아직 없어 `@studyclub/mock` 의 `calendar` 핸들러가 답한다. 상태는 MSW 데브툴에서 `/api/me/calendar-connection` 프리셋으로 바꾼다. 기본 프리셋(흐름 따라가기)은 연동하기 → 처리 중 → 약 4초 뒤 완료 → 해제를 실제 순서대로 보여 주고, 동의 화면 대신 `/api/calendar/callback` 으로 바로 돌아온다.

## C. 내 스터디룸 구글 캘린더 연동

| ID | 절차 | 기대 결과 |
|---|---|---|
| CALENDAR-CORE-01 | `/ko/my/joined` 에서 주간 일정 머리를 본다 | 「내 시간대: …」 오른쪽, 이전 · 다음 주 버튼 왼쪽에 보조 버튼 「구글 캘린더 연동」이 있다. 상태와 관계없이 이름이 같다 |
| CALENDAR-CORE-02 | 기본 프리셋에서 「구글 캘린더 연동」을 누른다 | 큰 팝업에 「연동할 스터디 3개」 · 「캘린더에 표시될 일정 18개」, 연동 안내 문구, 전체 너비 「연동하기」가 보인다. 미리보기 상태 드롭다운은 없다 |
| CALENDAR-CORE-03 | 「연동하기」를 누른다 | 작은 창이 열렸다 닫히고, 팝업이 「캘린더를 연동하고 있어요」와 「닫기」로 바뀐다. 개발자 도구 네트워크에서 `GET /api/me/calendar-connection` 이 3초 간격으로 다시 나간다 |
| CALENDAR-CORE-04 | 03 다음 팝업을 연 채 기다린다 | 몇 초 뒤 「‘StudyClub’ 캘린더를 추가했어요」와 「확인」으로 바뀌고 폴링이 멈춘다. 「확인」 뒤 다시 열면 「스터디 3개 연동 중」, 「DDIA 2판 수요일반, 알고리즘 토요일반 외 1개」, 「연동 계정 · study@example.com」, 빨간 「연동 해제」가 보인다 |
| CALENDAR-CORE-05 | 03 직후 「닫기」(또는 X · Esc)로 닫고 10초 기다린 뒤 다시 연다 | 닫혀 있는 동안 팝업이 저절로 열리지 않고 폴링 요청도 없다. 다시 열면 완료 안내 없이 연동 중 관리 화면이 바로 보인다 |
| CALENDAR-CORE-06 | 연동 중에서 「연동 해제」를 누른다 | 누르는 즉시 「캘린더 연동을 해제하고 있어요」와 비활성 「해제 중…」으로 바뀐 뒤 「캘린더 연동을 해제했어요」와 「확인」. 다시 열면 연동 전 화면이다 |
| CALENDAR-CORE-07 | 해제한 뒤 다시 「연동하기」 → 완료까지 기다린다 | 완료 문구가 「‘StudyClub’ 캘린더를 다시 연동했어요」다 |
| CALENDAR-CORE-08 | 「연동하기」를 누르고 작은 창을 바로 닫는다 (팝업 차단이 아니라 사용자가 닫기) | 서버 연동 요청(`POST /api/me/calendar-connection`)이 나가지 않고 연동 전 화면 그대로다 |
| CALENDAR-CORE-09 | 동의 주소 프리셋 「Google 에서 권한 거절」로 바꾸고 「연동하기」 | 연동 전 화면에 「캘린더를 연동하려면 Google에서 권한을 허용해 주세요.」가 더해지고 「연동하기」가 남는다 |
| CALENDAR-CORE-10 | 연동하기 프리셋 「캘린더 권한 빠짐 (400)」으로 바꾸고 「연동하기」 | 09와 같은 거절 안내 |
| CALENDAR-CORE-11 | 연동하기 프리셋 「Google 오류 (503)」으로 바꾸고 「연동하기」 | 「캘린더를 연동하지 못했어요」 · 「잠시 후 다시 시도해 주세요.」 · 「다시 시도」. 「다시 시도」를 누르면 연동 전 화면 |
| CALENDAR-CORE-12 | 조회 프리셋 「권한 취소됨 (REVOKED)」, 동의 주소 프리셋을 「권한 거절」로 두고 「다시 연동하기」 | 「Google 캘린더 연결이 끊어졌어요.」와 「다시 연동하기」가 그대로 있고 거절 안내가 함께 보인다. 창 닫기 · 503 에서도 연결 끊김 화면이 유지된다 |
| CALENDAR-CORE-13 | 조회 프리셋 「연동 최종 실패 (FAILED)」 | 「캘린더를 연동하지 못했어요」와 「다시 시도」. 누르면 서버 요청 없이 연동 전 화면과 「연동하기」 |
| CALENDAR-CORE-14 | 조회 프리셋 「연동 처리 중」 · 「해제 처리 중」을 차례로 고르고 연다 | 처리 중에는 「닫기」만, 해제 중에는 비활성 「해제 중…」만 있다. 연동 · 재시도 · 해제 버튼은 없다 |
| CALENDAR-CORE-15 | 해제 프리셋 「해제 결과 미확인 (503)」으로 바꾸고 연동 중에서 「연동 해제」 | 「캘린더 연동을 해제하지 못했어요」 · 「연동 해제를 완료했는지 확인하지 못했어요. 잠시 후 다시 시도해 주세요.」 · 빨간 「다시 시도」. 누르면 `DELETE` 가 다시 나간다. 조회 프리셋 「해제 결과 미확인」으로 열어도 같은 화면 |
| CALENDAR-CORE-16 | 해제 프리셋 「서버 오류 (500)」으로 바꾸고 「연동 해제」 | 「현재 연동은 유지돼요. 잠시 후 다시 시도해 주세요.」와 빨간 「다시 시도」(누르면 `DELETE` 재요청) |
| CALENDAR-CORE-17 | `/en/my/joined` 에서 02 · 04 · 06 · 15 를 반복한다 | 버튼 「Connect Google Calendar」, 「3 studies to connect」, 「Your “StudyClub” calendar has been added」, 「Calendar disconnected」, 「We couldn’t confirm whether disconnection finished. Try again in a moment.」 등 영문 문구 |
| CALENDAR-CORE-18 | 좁은 화면(390px)에서 주간 일정 머리와 팝업을 본다 | 버튼이 다음 줄로 내려가고 가로 넘침이 없다. 팝업은 바텀시트로 열린다 |

## A. 행사 한 건 저장

| ID | 절차 | 기대 결과 |
|---|---|---|
| CALENDAR-CORE-20 | 행사 상세 프리셋 「내 신청 참가 확정 (온라인)」 · 「(오프라인)」을 차례로 고르고 행사 1001 상세를 연다 | 「내 신청 내역」 제목 오른쪽에 「구글 캘린더에 추가」. 좁으면 다음 줄로 내려간다 |
| CALENDAR-CORE-21 | 「구글 캘린더에 추가」를 누른다 | 새 탭에 Google 일정 만들기 화면이 열리고 제목 · 시작 · 종료 · 장소(온라인 신청은 참여 링크, 오프라인 신청은 행사 장소)와 설명에 행사 상세 주소가 들어 있다. 돌아와도 버튼은 그대로다 |
| CALENDAR-CORE-22 | 기본 「상세」 프리셋으로 신청해 검토 중(`PENDING`)이 된 상태 · 취소한 상태, 확정 프리셋으로 종료된 행사 1000 을 연다 | 버튼이 없다 |
| CALENDAR-CORE-23 | 실제 서버(필드 없는 응답)에 붙여 확정 신청 행사를 연다 | 버튼이 없고 화면이 깨지지 않는다 (`canAddToCalendar` 기본값 false) |

## B. 스터디 다음 회차 저장 계측

| ID | 절차 | 기대 결과 |
|---|---|---|
| CALENDAR-CORE-30 | 스터디 일정표에서 「다음 회차 구글 캘린더에 추가」를 누른다 (Amplitude 디버그 켬) | `Calendar Event Add Clicked` 가 `surface=study_next_meeting`, `study_id` 와 함께 한 번 나간다. 행사 상세 버튼은 `surface=event`, `event_id` |
| CALENDAR-CORE-31 | 02 · 08 · 09 · 11 · 13(폴링 중 FAILED) 을 Amplitude 디버그로 본다 | `Calendar Connect Clicked{surface=my_joined}` 와 `Calendar Connect Failed{reason=cancelled·denied·error, http_status}` 가 나가고 이메일 · 캘린더 ID 는 없다 |

실제 Google 동의 화면, 백엔드 캘린더 API 의 상태 전이, 실제 캘린더 일정 등록은 이 케이스의 검증 대상이 아니다. **로컬 실연동**은 [calendar-e2e-local.md](./calendar-e2e-local.md) 를 따른다 (CALENDAR-CORE-xx 와 E2E-Axx 매핑 포함).
