# 회차는 종료일 전으로만 · 끝난 스터디의 회차 잠금 (ZAPP #197 · #198)

대상: stage (`backend-develop` · `back-office-front-develop` · `core-front-develop`). 스펙 [study-meeting 「끝난 스터디 · 종료일」](../../specs/study-meeting/spec.md#끝난-스터디--종료일) · [study-group 「반 이름 · 반별 스터디 시간」](../../specs/study-group/spec.md#반-이름--반별-스터디-시간). 스테이지의 테스트 계정만 쓴다. 담당 캡틴 계정 하나, 같은 반의 네비게이터 · 크루 계정 하나씩으로 한다. 결과 · 캡처에 실제 회원 정보와 토큰을 남기지 않는다.

준비: 화면에서는 종료일을 넣을 수 없으므로 DB 권한자가 테스트 스터디의 `STUDY.STATUS` · `END_AT` 을 바꿔 두고, 끝나면 원래 값으로 돌린다.

- 스터디 A — 진행 중(`OPEN`). 반 시간(요일 · 시각)이 정해진 반 하나에 아직 오지 않은 정규 회차가 둘 이상 있다. `END_AT` 은 2~3주 뒤 마지막 예정 회차와 같은 날, 그 회차 시각 1시간 뒤로 둔다(예: 회차 12/17 20:00 KST 면 `END_AT` 12/17 21:00 KST). 회차도 킥오프도 없는 반(「빈 반」)을 하나 더 둔다
- 스터디 B — 진행 중(`OPEN`), `END_AT` 이 비어 있다
- 스터디 C — `STATUS = CLOSED`, `END_AT` 을 지난 시각으로. 명부가 `ACTIVE` 로 남아 있고 아직 오지 않은 회차가 하나 있다(완료 전환 스케줄러는 `CLOSED` 를 건드리지 않는다)

`MEETING_AFTER_STUDY_END` 문구는 `스터디 종료(M/d(요일) HH:mm 시간대) 전으로만 회차를 잡을 수 있습니다.` 이고(예: `12/17(목) 21:00 KST`) 시각은 반 시간대로 적는다. `STUDY_ENDED` 문구는 `끝난 스터디의 회차는 바꿀 수 없습니다.` 이다.

| ID | 절차 | 기대 결과 |
|---|---|---|
| MEG-END-01 | 네비게이터로 사용자 사이트 › 내 스터디룸 › A › 일정 탭에서 `END_AT` 뒤 날짜로 회차를 추가해 저장 | 표 위에 `MEETING_AFTER_STUDY_END` 문구가 보인다(「다시 저장해 주세요」가 아니다). 회차 추가 창 미리보기에 「스터디 기간이 …까지 늘어납니다」 줄이 없다. 새로고침해도 회차가 생기지 않는다 |
| MEG-END-02 | 같은 화면에서 `END_AT` 전 날짜 하나와 뒤 날짜 하나를 같은 제목으로 함께 추가해 저장(제목이 같으면 한 요청으로 간다) | `MEETING_AFTER_STUDY_END` 문구. 앞 날짜 회차도 생기지 않는다(한 요청 안에서는 일부만 만들지 않는다). 제목이 다르면 따로 가는 요청이라 MEG-END-09 를 본다 |
| MEG-END-03 | 이미 있는 회차의 날짜를 `END_AT` 과 같은 시각이나 그 뒤로 옮겨 저장 | `MEETING_AFTER_STUDY_END` 문구. 새로고침하면 원래 날짜다 |
| MEG-END-04 | `END_AT` 전 날짜로 회차를 추가하고, 다른 회차를 `END_AT` 전으로 옮겨 저장 | 둘 다 저장된다 |
| MEG-END-05 | 네비게이터로 B 의 일정 탭에서 몇 달 뒤(1년 안) 날짜로 회차를 추가 | 저장된다(종료일이 없으면 보지 않는다) |
| MEG-END-06 | 캡틴으로 백오피스 › A › 일정 탭에서 `END_AT` 뒤로 회차를 추가하고, 다른 회차를 `END_AT` 뒤로 옮긴다 | 두 번 모두 `MEETING_AFTER_STUDY_END` 문구가 토스트로 뜬다. 표는 고친 값을 남겨 두지만, 새로고침하면 회차가 생기지 않았고 날짜도 원래 값이다 |
| MEG-END-07 | 백오피스 › A › 일정 탭 › 「스터디 시간 수정」에서 시작 시각만 `END_AT` 보다 늦게 바꾸고(예: 20:00 → 22:00) 「회차도 옮길까요?」에서 옮긴다. 회차 옮기기는 날짜를 두고 시각만 바꾸므로 마지막 예정 회차가 `END_AT` 뒤로 간다 | `MEETING_AFTER_STUDY_END` 토스트. 새로고침하면 반 시간과 회차가 모두 원래 값이다 |
| MEG-END-09 | 「회차 추가」로 `END_AT` 전 날짜를 제목 「앞」으로, 다시 「회차 추가」로 `END_AT` 뒤 날짜를 제목 「뒤」로 추가해 저장. 이어서 「뒤」 줄의 날짜를 `END_AT` 전(「앞」과 다른 날)으로 고쳐 다시 저장 | 처음 저장에서 `MEETING_AFTER_STUDY_END` 문구가 뜨고 「앞」은 저장된 회차로 바뀐다. 다시 저장하면 「뒤」만 저장되고 같은 날 409(「다시 저장해 주세요」)가 나지 않는다. 새로고침하면 두 회차가 하나씩 있다 |
| MEG-END-08 | 백오피스 › A 를 API 로 `PATCH /api/admin/studies/{id}` `{ kickoffAt }` 에 `END_AT` 과 같거나 뒤 시각을 보낸다. 2026-12-07(#609) 뒤로 일정 탭에는 킥오프를 정하는 버튼이 없고, 정보 탭 킥오프 칸은 진행 시작일 당일까지만 받아 화면으로는 보낼 수 없다 | 400 `MEETING_AFTER_STUDY_END`. 킥오프가 그대로다 |
| MEG-ENDED-01 | 네비게이터로 C 의 일정 탭을 연다 | 「회차 추가」 · 체크박스 · 작업 바(삭제 · 저장)가 없고 아직 오지 않은 회차도 칸이 글자다. 시간대는 선택기 대신 「내 시간대: …」 글자다. 정보 카드의 규칙은 그대로 고칠 수 있다(MEG-ENDED-06) |
| MEG-ENDED-02 | 크루로 C 의 일정 탭을 연다. 스케줄러가 완료로 바꾼 `ENDED` 스터디의 완료한 크루로도 연다 | 아직 오지 않은 회차의 빈 발표자 칸에 「신청」 칩이 없고, 내가 들어간 칸도 × 없이 이름 글자다 |
| MEG-ENDED-03 | 캡틴으로 백오피스 › C › 일정 탭을 연다 | 「회차 추가」 · 체크박스 · 작업 바(삭제 · 저장)가 없고 아직 오지 않은 회차도 칸이 글자다(2026-12-18 IA-032 — 화면이 회차 쓰기를 열지 않는다. 서버는 여전히 `STUDY_ENDED` 로 막는다). 규칙 칸과 「스터디 시간 수정」은 있다 |
| MEG-ENDED-04 | 백오피스 › C › 「스터디 시간 수정」에서 시각을 바꿔 저장한다 | 「회차도 옮길까요?」를 묻지 않고 반 시간만 저장된다. 아직 오지 않은 회차는 그대로다(2026-12-18 IA-032 — 끝난 스터디의 옮기기는 서버가 `STUDY_ENDED` 로 막고 반 시간까지 되돌려서 화면이 묻지 않는다) |
| MEG-ENDED-05 | 네비게이터로 C 의 출석 탭에서 지난 회차의 크루 칸을 바꿔 저장 | 저장된다(출석은 막지 않는다) |
| MEG-ENDED-06 | 네비게이터로 C 의 일정 화면 스터디 정보 카드에서 규칙을 고쳐 저장 | 저장된다(규칙은 막지 않는다) |

로컬 회귀 테스트: `backend/domain/src/test/java/com/studyclub/domain/study/StudyTest` (`assertMeetingsChangeable` · `assertMeetingsBeforeEnd`), `backend/api/src/test/java/com/studyclub/api/meeting/StudyMeetingIntegrationTest` (`cannotAddMeetingsAfterStudyEnd` · `meetingsBeforeEndAreAllowed` · `cannotMoveMeetingAfterStudyEnd` · `rejectsMoveAfterStudyEndBeforeTouchingMeeting` · `endedStudyFreezesUpcomingMeetings` · `endedStudyStillTakesAttendance`), `backend/api/src/test/java/com/studyclub/api/studygroup/AdminStudyGroupUpdateIntegrationTest` (`endedStudyRejectsMovingMeetings` · `endedStudyWithoutUpcomingMeetingsStillChangesGroupTime` · `rejectsMoveOntoStudyEnd` · `rejectsMoveOntoStudyEndBeforeTouchingMeetings`), `AdminStudyGroupKickoffIntegrationTest` (`endedStudyRejectsKickoff` · `kickoffMustPrecedeStudyEnd`), back-office-front `src/features/schedule/ScheduleTab.test.tsx` (「끝난 스터디는 회차를 보기만 한다」), core-front `src/features/schedule/ScheduleTab.test.tsx` (「서버만 아는 회차 거절」 · 「저장이 일부만 거절될 때」 · 「발표 취소 실패」), `src/app/[locale]/my/joined/[id]/schedule/page.test.tsx` (「끝난 스터디」).
