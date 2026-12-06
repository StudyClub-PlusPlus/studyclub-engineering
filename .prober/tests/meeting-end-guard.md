# 회차는 종료일 전으로만 · 끝난 스터디의 회차 잠금 (ZAPP #197 · #198)

대상: stage (`backend-develop` · `back-office-front-develop` · `core-front-develop`). 스펙 [study-meeting 「끝난 스터디 · 종료일」](../../specs/study-meeting/spec.md#끝난-스터디--종료일) · [study-group 「반 이름 · 반별 스터디 시간」](../../specs/study-group/spec.md#반-이름--반별-스터디-시간). 스테이지의 테스트 계정만 쓴다. 담당 캡틴 계정 하나, 같은 반의 네비게이터 · 크루 계정 하나씩으로 한다. 결과 · 캡처에 실제 회원 정보와 토큰을 남기지 않는다.

준비: 화면에서는 종료일을 넣을 수 없으므로 DB 권한자가 테스트 스터디의 `STUDY.STATUS` · `END_AT` 을 바꿔 두고, 끝나면 원래 값으로 돌린다.

- 스터디 A — 진행 중(`OPEN`), `END_AT` 을 2~3주 뒤로. 아직 오지 않은 정규 회차 하나 이상, 반 시간(요일 · 시각)이 정해져 있다
- 스터디 B — 진행 중(`OPEN`), `END_AT` 이 비어 있다
- 스터디 C — `STATUS = CLOSED`, `END_AT` 을 지난 시각으로. 명부가 `ACTIVE` 로 남아 있고 아직 오지 않은 회차가 하나 있다(완료 전환 스케줄러는 `CLOSED` 를 건드리지 않는다)

`MEETING_AFTER_STUDY_END` 문구는 `스터디 종료(M/d(요일) HH:mm) 전으로만 회차를 잡을 수 있습니다.` 이고 시각은 반 시간대로 적는다. `STUDY_ENDED` 문구는 `끝난 스터디의 회차는 바꿀 수 없습니다.` 이다.

| ID | 절차 | 기대 결과 |
|---|---|---|
| MEG-END-01 | 네비게이터로 사용자 사이트 › 내 스터디룸 › A › 일정 탭에서 `END_AT` 뒤 날짜로 회차를 추가해 저장 | 표 위에 `MEETING_AFTER_STUDY_END` 문구가 보인다(「잠시 뒤 다시 저장해 주세요」가 아니다). 새로고침해도 회차가 생기지 않는다 |
| MEG-END-02 | 같은 화면에서 `END_AT` 전 날짜 하나와 뒤 날짜 하나를 같은 제목으로 함께 추가해 저장(제목이 같으면 한 요청으로 간다) | `MEETING_AFTER_STUDY_END` 문구. 앞 날짜 회차도 생기지 않는다(일부만 만들지 않는다) |
| MEG-END-03 | 이미 있는 회차의 날짜를 `END_AT` 과 같은 시각이나 그 뒤로 옮겨 저장 | `MEETING_AFTER_STUDY_END` 문구. 새로고침하면 원래 날짜다 |
| MEG-END-04 | `END_AT` 전 날짜로 회차를 추가하고, 다른 회차를 `END_AT` 전으로 옮겨 저장 | 둘 다 저장된다 |
| MEG-END-05 | 네비게이터로 B 의 일정 탭에서 몇 달 뒤(1년 안) 날짜로 회차를 추가 | 저장된다(종료일이 없으면 보지 않는다) |
| MEG-END-06 | 캡틴으로 백오피스 › A › 일정 탭에서 `END_AT` 뒤로 회차를 추가하고, 다른 회차를 `END_AT` 뒤로 옮긴다 | 두 번 모두 `MEETING_AFTER_STUDY_END` 문구가 토스트로 뜬다. 목록은 그대로다 |
| MEG-END-07 | 백오피스 › A › 일정 탭 › 「스터디 시간 수정」에서 아직 오지 않은 회차 하나가 `END_AT` 과 같거나 뒤로 가도록 요일 · 시각을 바꾸고 「회차도 옮길까요?」에서 옮긴다 | `MEETING_AFTER_STUDY_END` 토스트. 새로고침하면 반 시간과 회차가 모두 원래 값이다 |
| MEG-END-08 | 백오피스 › A 에서 킥오프를 `END_AT` 과 같거나 뒤 날짜로 정한다 | `MEETING_AFTER_STUDY_END` 토스트. 킥오프가 생기지 않는다 |
| MEG-ENDED-01 | 네비게이터로 C 의 일정 탭에서 아직 오지 않은 회차의 제목을 고쳐 저장하고, 회차 추가와 삭제도 각각 저장 | 세 번 모두 `STUDY_ENDED` 문구. 새로고침하면 그대로다 |
| MEG-ENDED-02 | 크루로 C 의 일정 탭에서 아직 오지 않은 회차의 발표자 「신청」 | `STUDY_ENDED` 문구(「방금 다른 크루가 신청했습니다」가 아니다). 칸이 비어 있다 |
| MEG-ENDED-03 | 캡틴으로 백오피스 › C › 일정 탭에서 회차 추가 · 수정 · 삭제 · 킥오프 정하기 | 모두 `STUDY_ENDED` 토스트 |
| MEG-ENDED-04 | 백오피스 › C › 「스터디 시간 수정」에서 시각을 바꾸고 「회차도 옮길까요?」에서 옮긴다. 다시 열어 같은 변경을 옮기지 않고 저장 | 옮기면 `STUDY_ENDED` 토스트이고 반 시간도 그대로다. 옮기지 않으면 반 시간만 저장된다 |
| MEG-ENDED-05 | 네비게이터로 C 의 출석 탭에서 지난 회차의 크루 칸을 바꿔 저장 | 저장된다(출석은 막지 않는다) |
| MEG-ENDED-06 | 네비게이터로 C 의 일정 화면 스터디 정보 카드에서 규칙을 고쳐 저장 | 저장된다(규칙은 막지 않는다) |

로컬 회귀 테스트: `backend/domain/src/test/java/com/studyclub/domain/study/StudyTest` (`assertMeetingsChangeable` · `assertMeetingsBeforeEnd`), `backend/api/src/test/java/com/studyclub/api/meeting/StudyMeetingIntegrationTest` (`cannotAddMeetingsAfterStudyEnd` · `meetingsBeforeEndAreAllowed` · `cannotMoveMeetingAfterStudyEnd` · `endedStudyFreezesUpcomingMeetings` · `endedStudyStillTakesAttendance`), `backend/api/src/test/java/com/studyclub/api/studygroup/AdminStudyGroupUpdateIntegrationTest` (`endedStudyRejectsMovingMeetings` · `rejectsMoveOntoStudyEnd`), `AdminStudyGroupKickoffIntegrationTest` (`endedStudyRejectsKickoff` · `kickoffMustPrecedeStudyEnd`), core-front `src/features/schedule/ScheduleTab.test.tsx` (「서버만 아는 회차 거절」).
