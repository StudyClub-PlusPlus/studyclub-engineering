# 모집 뒤 신청 폼 수정 (ST-023 · ZAPP #165)

대상: stage (`backend-develop` · `back-office-front-develop` · `core-front-develop`). 스펙 [study-application 「신청 질문의 보존」](../../specs/study-application/spec.md#신청-질문의-보존), PRD [신청 폼](../../01-planning/stories/captain-application-form/PRD.md) · [신청 결과](../../01-planning/stories/captain-application-results/PRD.md) · [크루 신청](../../01-planning/stories/crew-submit-application/PRD.md). 스테이지의 테스트 계정만 쓴다. 백오피스는 그 스터디의 담당 캡틴 계정, 사용자 사이트는 디스코드를 연동한 크루 계정 둘(A · B)로 한다. 결과 · 캡처에 실제 회원 정보와 토큰을 남기지 않는다.

준비: 모집 중(OPEN)이고 추가 질문이 있는 테스트 스터디 하나. 질문 중 하나는 객관식(선택지 2개 이상)이다. 이 변경 전에 들어온 신청이 있으면 `FM-LEGACY-*` 도 본다.

| ID | 절차 | 기대 결과 |
|---|---|---|
| FM-EDIT-01 | 담당 캡틴으로 백오피스 › 스터디 › 신청 폼 탭을 연다 | 연필 · `질문 추가` · `저장`이 보인다. 질문 영역 위에 `변경한 질문은 이후 신청부터 적용됩니다.` 잠금 문구는 없다 |
| FM-EDIT-02 | 크루 A 로 신청한 뒤, 캡틴이 객관식 질문의 선택지 하나를 지우고 새 단답 질문을 하나 넣어 저장 | `저장되었습니다.` 확인 창 없이 저장된다 |
| FM-EDIT-03 | 크루 B 로 같은 스터디에 신청 | 바뀐 폼(새 질문 포함)으로 신청서가 열리고 제출된다 |
| FM-RESULT-01 | 캡틴으로 신청 결과 탭 › 질문별 | 크루 A 가 고른 지운 선택지는 `삭제된 선택지`로 따로 센다. 새 단답 질문 카드에 `이 질문을 받은 1명 중` |
| FM-RESULT-02 | 신청 결과 탭 › 응답자별 | 크루 A 행의 새 질문 칸은 흐린 `질문 추가 전`. 크루 B 행은 답 그대로 |
| FM-RESULT-03 | 캡틴이 질문 하나를 지우고 저장한 뒤 신청 결과 탭을 다시 연다 | 지운 질문이 지금 질문 뒤에 `삭제된 질문`으로 보이고 먼저 낸 답이 남아 있다. 응답자별 표에서 그 열 제목 옆에 `(삭제된 질문)` |
| FM-TYPE-01 | 답이 들어온 단답 질문의 유형을 객관식으로 바꿔 저장한 뒤 신청 결과 탭을 연다 | 옛 단답 답은 `삭제된 질문` 카드에 남고, 새 객관식 카드는 그 뒤 신청부터 센다 |
| FM-STALE-01 | 크루(새 계정)가 신청 창을 열어 답을 채운 채로 두고, 그 사이 캡틴이 크루가 답한 객관식 질문의 선택지를 고쳐 저장한다. 크루가 `신청`을 누른다 | 신청이 저장되지 않고 `신청 폼이 변경되었어요. 바뀐 질문을 확인한 뒤 다시 신청해 주세요.` 바뀐 질문의 답은 비고, 바뀌지 않은 질문의 답은 남는다 |
| FM-STALE-02 | FM-STALE-01 뒤 바뀐 질문에 다시 답하고 `신청` | 신청 완료 |
| FM-LEGACY-01 | 이 변경 전에 신청이 있던 스터디에서, 폼을 고치기 전에 신청 결과 탭을 연다 | 예전과 같은 결과. 질문 칸이 모두 답으로 보인다 |
| FM-LEGACY-02 | 그 스터디의 질문 하나를 고쳐 저장한 뒤 신청 결과 탭을 다시 연다 | 먼저 들어온 신청은 고치기 전 질문으로 보인다(FM-RESULT-01 · 03 과 같은 구분) |
| FM-API-01 | 크루로 `GET /api/studies/{id}/application-form` | 응답에 64자 `questionVersion`. 백오피스 `GET /api/admin/studies/{id}/application-form` 에 `locked` · `lockReason` 이 없다 |
| FM-API-02 | 크루가 `questionVersion` 을 받은 뒤 캡틴이 질문 제목이나 선택지를 고쳐 저장한다. 크루가 그 옛 값으로 `POST /api/studies/{id}/applications` | 409 `APPLICATION_FORM_CHANGED`. 신청 행이 생기지 않는다. 설문 제목 · 질문 설명만 고쳤으면 버전이 같아 신청된다 |

로컬 회귀 테스트: `backend/api/src/test/java/com/studyclub/api/application/` (`StudyApplicationFormIntegrationTest` · `StudyApplicationSubmissionIntegrationTest` · `AdminApplicationIntegrationTest`), `backend/domain/src/test/java/com/studyclub/domain/application/`, 백오피스 `src/features/application-form` · `src/features/application-results`, core-front `src/features/applications/ApplyDialog.test.tsx`.
