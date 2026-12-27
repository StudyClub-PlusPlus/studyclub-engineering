# 종료된 스터디의 완료 전환 (ZAPP #193)

대상: stage (`backend-develop` · `back-office-front-develop` · `core-front-develop`). 스펙 [study-participant 「완료」](../../specs/study-participant/spec.md#완료-completed). 스테이지의 테스트 계정만 쓴다. 담당 캡틴 계정 하나, 같은 반의 네비게이터 · 크루 계정 하나씩, 그 반에서 참여를 중단한 크루 계정 하나로 한다. 결과 · 캡처에 실제 회원 정보와 토큰을 남기지 않는다.

준비: 진행 중(OPEN, 시작일 지남)인 테스트 스터디 하나와 지난 회차 둘 이상. 하나는 `CP-EDIT-01` 에서 출석으로 바꾸고, 하나는 크루를 결석으로 남겨 `CP-MY-01` 에서 본다. 그 스터디의 최근 모집 회차는 마감일이 없거나 아직 지나지 않았고 정원이 남아 있어야 한다(모집이 이미 마감돼 있으면 `CP-LIST-01` · `CP-APPLY-01` 이 이번 변경 없이도 같은 결과를 낸다). 크루가 발표자인 회차가 하나 있으면 `CP-VIEW-01` 을 함께 본다. 화면에서는 종료일을 넣을 수 없으므로 **DB 권한자가 그 스터디의 `STUDY.END_AT` 을 지금보다 몇 분 뒤(UTC)로 바꿔 둔다**. `CP-CLOSED-01` 용으로 `ACTIVE` 참여자가 있는 다른 테스트 스터디 하나를 `STATUS = CLOSED`, `END_AT` 을 지난 시각으로 바꿔 둔다. 스테이지는 Flyway 를 끄고 있어 `V75` 가 돌지 않는다. 그래서 전환은 스케줄러로만 확인한다.

| ID | 절차 | 기대 결과 |
|---|---|---|
| CP-BEFORE-01 | `END_AT` 이 지나기 전에 캡틴으로 백오피스 › 스터디 › 신청자 탭을 연다 | 네비게이터 · 크루가 보이고 인원 수에 든다. 참여 중단한 크루는 보이지 않는다 |
| CP-BEFORE-02 | `END_AT` 이 지나기 전에 `GET /api/studies?keyword={스터디 제목}` | 그 스터디의 `canApply` 가 `true`, `recruitStatus` 가 `RECRUITING` |
| CP-RUN-01 | `END_AT` 이 지나고 1~2분 뒤 같은 탭을 새로고침한다 | 네비게이터 · 크루가 그대로 보이고, `참여 크루 N` 과 반 카드의 인원도 그대로다(0명으로 바뀌지 않는다). 두 사람의 선택 칸이 잠긴다(완료 행은 반 · 역할을 고치지 않는다) |
| CP-RUN-02 | 서버 로그에서 `완료 전환 실패` 를 찾는다 | 이 스터디로 남은 줄이 없다 |
| CP-RUN-03 | `GET /api/studies/{id}` | `status` 가 `ENDED`(종료로 저장됐다), `recruitStatus` 가 `null`, `canApply` 가 `false` |
| CP-CLOSED-01 | 1~2분 뒤 `CLOSED` 로 둔 스터디를 캡틴으로 백오피스 › 신청자 탭에서 열고, `GET /api/studies/{id}` 를 부른다 | 참여자의 선택 칸이 잠기지 않는다(완료 행만 잠긴다 — 운영 종료는 완료로 넘기지 않는다). API 의 `status` 는 `CLOSED` 그대로다 |
| CP-VIEW-01 | 크루로 사용자 사이트 › 내 스터디 › 그 스터디 › 일정 탭 | 일정이 보인다(403 이 아니다). 크루가 맡은 발표자 칸이 `(참여 종료)` 로 바뀌지 않는다 |
| CP-VIEW-02 | 크루로 출석 탭 | 출석부가 보이고, 네비게이터 · 크루가 명단에 있다. 참여 중단한 크루는 없다 |
| CP-VIEW-03 | 크루로 `GET /api/me/studies/{id}/retros/status` (반을 주지 않는다) | 200 |
| CP-EDIT-01 | 네비게이터로 출석 탭에서 지난 회차의 크루 칸을 출석으로 바꿔 저장 | 저장된다. 새로고침해도 출석으로 남는다 |
| CP-EDIT-02 | 네비게이터로 출석 탭에서 크루의 선택 칸을 고른다 | 선택된다. 「출석 상태」 일괄 변경을 쓸 수 있고, 「참여 중단」 버튼은 잠기며 `끝난 스터디에서는 참여 중단할 수 없습니다.` 가 보인다 |
| CP-MY-01 | 크루로 사용자 사이트 › 내 스터디 | 그 스터디 카드가 「참여 종료」 탭에 있고 「완주」 배지와 `완주를 축하합니다!` 출석 점수판이 보인다. 결석으로 남긴 회차가 있어 점수판이 n/m(n < m)이어도 완주다(완료가 곧 완주) |
| CP-DENY-01 | 참여를 중단한 크루로 그 스터디의 일정 탭 | 지금처럼 볼 수 없다(403) |
| CP-LIST-01 | `GET /api/studies?keyword={스터디 제목}` | 그 스터디의 `currentApplicants` 가 0 이 아니라 완료한 사람 수다. `canApply` 는 `false`, `recruitStatus` 는 `null`(`ENDED` 로 저장된 뒤다. `CP-BEFORE-02` 에서는 `true` · `RECRUITING`) |
| CP-DETAIL-01 | `GET /api/studies/{id}` 와 백오피스 상세 `GET /api/admin/studies/{id}` | `currentApplicants` 가 `CP-LIST-01` 의 목록 값과 같다(완료한 사람 수, 0 아님). `canApply` 는 `false`, `recruitStatus` 는 `null` |
| CP-LIST-02 | 백오피스 스터디 목록을 `지원 현황` 열로 내림차순 정렬 | 그 스터디의 지원 현황이 완료한 사람 수로 보이고, 그 수로 정렬된다(0명으로 맨 뒤에 가지 않는다) |
| CP-APPLY-01 | 디스코드를 연동한 새 크루 계정으로 그 스터디에 `POST /api/studies/{id}/applications` | 404. 신청 행이 생기지 않는다(`ENDED` 로 저장된 뒤라 `STATUS = OPEN` 검사에서 막힌다) |
| CP-API-01 | 크루로 `GET /api/me/studies/{id}/attendances?studyGroupId={반}` | 200. 네비게이터 · 크루 줄의 `participantStatus` 가 `COMPLETED` |

로컬 회귀 테스트: `backend/api/src/test/java/com/studyclub/api/participant/` (`StudyParticipantCompletionIntegrationTest` · `StudyParticipantCompletionSchedulerTest` · `CompletedParticipantReadPathIntegrationTest`), `backend/api/src/test/java/com/studyclub/api/application/StudyApplicationSubmissionIntegrationTest` (`rejectsEndedStudy`), `backend/domain/src/test/java/com/studyclub/domain/participant/StudyParticipantTest`, `backend/domain/src/test/java/com/studyclub/domain/study/StudyTest` (`canApply_endedStudy` · `endIfDue`), 백오피스 `src/features/participants/ParticipantsTab.test.tsx`, core-front `src/features/attendance/AttendanceTabContent.test.tsx`.
