# 캘린더: 해제 처리 중

대상: Playground `/proto/core/ko/my/joined`. 실제 서버 작업 없이 화면과 상태 전환을 확인한다.

| ID | 절차 | 기대 결과 |
|---|---|---|
| CALENDAR-DISCONNECTING-01 | `?calendarExample=disconnecting`으로 진입한다 | 해제 진행 안내와 전체 너비의 비활성 「해제 중…」 버튼. 연동·재시도 버튼 없음 |
| CALENDAR-DISCONNECTING-02 | X로 닫고 페이지의 「구글 캘린더 연동」을 누른다. Esc로도 반복한다 | 페이지 버튼은 다른 상태와 동일한 문구 유지. 팝업만 닫히며 재열기 후 같은 처리 중 상태 유지. 새 연결 시작 안 함 |
| CALENDAR-DISCONNECTING-03 | 「연동 중 · 해제 안내」 → 「연동 해제」 | 완료 대신 해제 처리 중 화면 표시 |
| CALENDAR-DISCONNECTING-04 | 「연동 해제 실패」 → 「다시 시도」 | 해제 처리 중 화면 표시 |
| CALENDAR-DISCONNECTING-05 | 「해제 처리 중」 → 「연동 해제 완료」 → 「확인」 → 다시 열기 | 해제 완료 후 연동 전 화면. 다시 연동하면 재연동 완료 |
| CALENDAR-DISCONNECTING-06 | 다른 상태에서 「해제 처리 중」 선택 후 닫고 다시 연다 | URL로 진입한 경우와 동일하게 처리 중 유지 |
| CALENDAR-DISCONNECTING-07 | `/proto/core/en/my/joined?calendarExample=disconnecting`으로 진입하고 닫았다 다시 연다 | 영문 진행 안내와 비활성 「Disconnecting…」 버튼. 처리 중 유지 |
| CALENDAR-DISCONNECTING-08 | 좁은 화면에서 처리 중 안내를 확인한다 | 드롭다운·안내·버튼이 가로 넘침 없이 표시됨 |

실제 Google 권한 취소와 재연동 요청 간 순서 보장은 백엔드 구현 후 별도 검증한다. 이 미리보기는 자동 완료하지 않으며, 완료·실패는 드롭다운으로 선택한다.

검증: 2026-11-30 로컬 프로덕션 빌드에서 01~08 통과. X·Esc 재열기, 해제 요청·재시도, 완료 후 재연동, 한국어·영어를 확인했다. 좁은 화면은 실제 브라우저 너비 617px에서 가로 넘침이 없음을 확인했다. 기존 연동 처리 중 화면의 닫기·재열기도 통과했다.

캡처: `capture-screens`는 이 환경에서 Chrome 실행이 종료되어 실패했다. 동일 URL을 인앱 브라우저에서 검증·캡처하고 PNG로 형식만 변환했다.
