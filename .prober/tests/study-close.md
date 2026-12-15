# 백오피스 「운영 종료」 (ZAPP #196)

대상: stage (`backend-develop` · `back-office-front-develop` · `core-front-develop`). 스펙 [study 「운영 종료」](../../specs/study/spec.md#스터디-운영-종료). 스테이지의 테스트 계정만 쓴다. 캡틴 계정 하나, 스터디 A 의 크루 계정 하나, 네비게이터 계정 하나로 한다. 결과 · 캡처에 실제 회원 정보와 토큰을 남기지 않는다.

준비: 운영 종료는 되돌리는 API 가 없으므로 테스트 스터디로만 하고, 끝나면 DB 권한자가 `STUDY.STATUS` 를 원래 값으로 돌린다. 화면에서는 `ENDED` 를 바로 만들 수 없으므로 DB 권한자가 아래처럼 바꿔 둔다.

- 스터디 A — 일반 스터디(기수 하나). `STATUS = ENDED`, `END_AT` 은 지난 시각. 명부에 완료(`COMPLETED`) 크루 하나와 참여 중단(`WITHDRAWN`) 크루 하나가 있다
- 클럽 B — 같은 프로그램의 기수 둘. 앞 기수 B1 은 `STATUS = ENDED`, 뒤 기수 B2(ID 가 더 크다)는 `STATUS = DRAFT`
- 스터디 C — `STATUS = OPEN`, `END_AT` 은 2주 뒤

| ID | 절차 | 기대 결과 |
|---|---|---|
| SC-VIEW-01 | 캡틴으로 백오피스 › 스터디 › C 상세 | 머리의 「사이트 공개」 버튼 아래에 「운영 종료」 버튼이 있고 잠겨 있다. 버튼 아래에 `종료일이 지나 종료된 뒤에 운영 종료할 수 있습니다.` 가 보인다. 눌러도 창이 뜨지 않는다 |
| SC-VIEW-02 | B1 상세 | 버튼이 잠겨 있고 `다음 기수가 있는 기수는 운영 종료할 수 없습니다.` 가 보인다(뒤 기수가 작성 중이어도 같다) |
| SC-VIEW-03 | A 상세 | 버튼을 누를 수 있고 아래에 이유 글이 없다 |
| SC-CONFIRM-01 | A 에서 「운영 종료」를 누른다 | 확인 창이 뜬다. 제목 `운영 종료`, 본문 `디스코드 채널을 모두 지웠나요?` 와 되돌릴 수 없다는 안내가 보인다. 포커스는 「취소」에 있고 Enter 로 실행되지 않는다 |
| SC-CONFIRM-02 | 확인 창에서 「취소」 | 창이 닫힌다. 새로고침해도 상태 배지가 `종료` 다 |
| SC-CLOSE-01 | 다시 열어 창의 「운영 종료」(빨간 버튼) | 창이 닫히고 배지가 `운영 종료` 로 바뀐다. 「운영 종료」 버튼이 사라진다 |
| SC-CLOSE-02 | 캡틴 토큰으로 `GET /api/admin/studies/{A}` | `status` 가 `CLOSED`, `canClose` 가 `false`, `closeBlockedReason` 이 `ALREADY_CLOSED` |
| SC-CLOSE-03 | A 의 신청자 탭 | 완료 크루가 그대로 보이고 선택 칸이 잠겨 있다(명부는 바뀌지 않는다). 참여 중단 크루는 지금처럼 보이지 않는다 |
| SC-CLOSE-04 | 크루로 사용자 사이트 › 내 스터디룸 | A 카드가 「참여 종료」 탭에 있고 「완주」 배지가 그대로다 |
| SC-CLOSE-05 | 사용자 사이트 › 스터디 목록 | A 가 「종료」 탭에 있다(운영 종료와 종료를 사용자에게는 나누지 않는다) |
| SC-API-01 | 캡틴 토큰으로 `POST /api/admin/studies/{A}/close` 를 한 번 더 | 409 `STUDY_ALREADY_CLOSED` |
| SC-API-02 | 캡틴 토큰으로 B1 · C 에 `POST /api/admin/studies/{id}/close` | B1 은 409 `STUDY_NOT_LATEST_COHORT`, C 는 409 `STUDY_NOT_ENDED`. 두 스터디의 상태는 그대로다 |
| SC-DENY-01 | 네비게이터 · 크루 토큰으로 각각 `POST /api/admin/studies/{C}/close` | 둘 다 403 `FORBIDDEN`(상태보다 권한을 먼저 본다). C 의 상태 그대로 |

로컬 회귀 테스트: `backend/api/src/test/java/com/studyclub/api/study/AdminStudyCloseIntegrationTest`, `backend/domain/src/test/java/com/studyclub/domain/study/StudyTest` (`close_endedLatestCohort` · `close_blockedReasons`), 백오피스 `src/features/studies/CloseStudyButton.test.tsx` · `response-schema.test.ts`.
