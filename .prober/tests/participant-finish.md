# 완주와 완료 나눠 보이기 (ZAPP #194)

대상: stage (`backend-develop` · `core-front-develop`). 스펙 [study-participant 「완주 계산」](../../specs/study-participant/spec.md#완주-계산) · [my-studies `finished`](../../specs/my-studies/spec.md). 스테이지의 테스트 계정만 쓴다. 담당 캡틴 계정 하나, 같은 반의 크루 계정 둘(크루 A · 크루 B), 네비게이터 계정 하나로 한다. 결과 · 캡처에 실제 회원 정보와 토큰을 남기지 않는다.

준비: 일반 스터디(프로그램 종류 `STUDY`)인 테스트 스터디 하나와 지난 정규 회차 둘 이상. 크루 A 는 지난 회차를 킥오프까지 모두 출석 · 지각 · 휴가로, 크루 B 는 정규 회차 하나만 결석으로 둔다. 킥오프 결석도 완주를 깬다(스펙 「미확정」). 그다음 [participant-completion](participant-completion.md) 의 준비대로 **DB 권한자가 그 스터디의 `STUDY.END_AT` 을 지금보다 몇 분 뒤(UTC)로 바꿔 두고**, 1~2분 뒤 두 크루가 완료(`COMPLETED`)로 바뀐 것을 확인한다. `FN-CLUB-01` 용으로 끝난 클럽 기수(프로그램 종류 `CLUB`)에 결석이 하나 있는 완료 크루가 있어야 한다. 없으면 같은 방법으로 만든다.

| ID | 절차 | 기대 결과 |
|---|---|---|
| FN-MY-01 | 크루 A 로 사용자 사이트 › 내 스터디룸 › 「참여 종료」 탭 | 그 스터디 카드에 메달과 「완주」 배지, `완주를 축하합니다!` 출석 점수판이 보인다 |
| FN-MY-02 | 크루 B 로 같은 탭 | 그 스터디 카드에 회색 「완료」 배지와 `다음 일정 없음` 이 보이고, 메달 · 「완주」 배지 · 점수판은 없다. 카드를 누르면 그 스터디 일정으로 간다 |
| FN-MY-03 | 크루 A · B 로 각각 `GET /api/me/studies` | 그 스터디 항목의 `relation` 은 둘 다 `COMPLETED`, `finished` 는 크루 A 가 `true`, 크루 B 가 `false` |
| FN-MY-04 | 네비게이터로 출석 탭에서 크루 B 의 결석 칸을 출석으로 바꿔 저장한 뒤, 크루 B 로 내 스터디룸을 새로고침 | 그 스터디 카드가 「완주」로 바뀐다(완주는 저장하지 않고 볼 때마다 계산한다). 확인한 뒤 결석으로 되돌린다 |
| FN-ORDER-01 | 「참여 종료」 탭에 완주 카드와 완료 카드가 함께 있는 계정으로 탭을 연다 | 완주 카드가 완료 카드보다 위에 있다 |
| FN-CLUB-01 | 결석이 있는 클럽 기수의 완료 크루로 「참여 종료」 탭 | 그 기수 카드가 「완주」다(클럽은 완료한 사람 모두가 완주) |
| FN-APP-01 | 크루 B 로 모집 중인 다른 테스트 스터디에 신청한 뒤, 관리자로 `GET /api/admin/studies/{그 스터디 id}/applications` | 크루 B 신청의 `previousParticipationCount` 가 지난 완료 · 참여 중단 수이고, `completionRate` 는 그중 완주 비율이다. 위 스터디는 완주가 아니라서 분자에 들지 않는다 |

로컬 회귀 테스트: `backend/domain/src/test/java/com/studyclub/domain/participant/` (`StudyParticipantFinishTest` · `StudyParticipantHistoryTest`), `backend/api/src/test/java/com/studyclub/api/participant/MyStudyIntegrationTest`, `backend/api/src/test/java/com/studyclub/api/application/AdminApplicationIntegrationTest` (`countsPreviousFinishesByFinishRule`), core-front `src/features/my-studies/mapper.test.ts` · `e2e/specs/joined-studies.spec.ts`.
