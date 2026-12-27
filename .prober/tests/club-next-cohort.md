# 클럽 다음 달 기수 만들기 (ZAPP #172 · ST-021)

대상: stage (`backend-develop`). 스펙 [club-cohort 「다음 달 기수 만들기」](../../specs/club-cohort/spec.md). 주로 API 로 확인하고, 창은 NC-DIALOG-01 에서 본다. 스테이지의 테스트 계정만 쓴다. 클럽 담당 캡틴 계정 하나, 그 기수의 크루 계정 둘(하나는 `ACTIVE`, 하나는 참여 중단), 캡틴 권한이 없는 계정 하나로 한다. 결과 · 캡처에 실제 회원 정보와 토큰을 남기지 않는다.

준비: 스테이지는 Flyway 를 끄고 있어 `V80` 이 돌지 않는다. **DB 권한자가 `V80__club_cohort_month_and_carry_over.sql` 을 손으로 한 번 적용한다.** 이번 달 진행 중(시작일 지남)인 테스트 클럽 기수 A 하나. A 의 신청 폼에 「출석부 표시」를 켠 질문이 하나 있고, `ACTIVE` 크루는 그 질문에 답해 둔다. 일반 스터디 B 하나.

| ID | 절차 | 기대 결과 |
|---|---|---|
| NC-DETAIL-01 | 캡틴으로 `GET /api/admin/studies/{A}` | `canCreateNextCohort` 가 `true` |
| NC-DETAIL-02 | `GET /api/studies/{A}` (사이트 상세) | `canCreateNextCohort` 가 `false` |
| NC-DIALOG-01 | 백오피스에서 A 상세의 「다음 달 기수 만들기」를 누르고 「복사 항목」 옆 「?」를 누른다. 확인한 뒤 만들지 않고 창을 닫는다 | 처음에는 「이번 기수와 같음」만 보이고, 누르면 가져오는 항목과 가져오지 않는 항목(썸네일 · 진행 일정 · 모집 시간대)이 말풍선에 나온다 |
| NC-CREATE-01 | 캡틴으로 `POST /api/admin/studies/{A}/next-cohort` 본문 `{ "capacity": 20 }` | 201. `Location` 이 `/api/admin/studies/{새 ID}`, 본문 `carried` 가 A 의 `ACTIVE` · `COMPLETED` 인원 수(참여 중단한 크루는 세지 않는다) |
| NC-CREATE-02 | `GET /api/admin/studies/{새 ID}` | `status` 가 `DRAFT`. 제목은 클럽 프로그램 제목, 시작일은 A 종료일 다음 날 0시, 종료일은 그 시작일이 속한 달의 다음 달 첫 월요일 0시(KST). 소개 · 상세 설명 · 카테고리 · 디스코드 · 드라이브가 A 와 같다. 모집 회차 「1차 모집」의 마감이 새 시작일 전날 23:59(KST), 정원 20 |
| NC-CREATE-03 | 새 기수의 신청 폼 탭 | A 의 질문이 그대로 있고 「출석부 표시」도 켜져 있다 |
| NC-CREATE-04 | 캡틴으로 새 기수의 출석 API `GET /api/admin/studies/{새 ID}/attendances?studyGroupId={기본 반}` | 시작일부터 종료 전날까지 날마다 회차가 있고 출석 기록은 없다. `ACTIVE` 크루가 명단에 있고 역할은 `MEMBER`, `rosterAnswers` 에 A 에서 낸 답이 있다. 참여 중단한 크루는 없다 |
| NC-MY-01 | `ACTIVE` 크루로 사용자 사이트 › 내 스터디 (`GET /api/me/studies`) | 새 기수가 없다(미공개). 캡틴이 새 기수를 공개(`publish`)한 뒤 다시 열면 보인다 |
| NC-APPLY-01 | 새 기수를 공개(`publish`)한 뒤 모집 마감 전에, 신청서 없이 이어서 참여한 `ACTIVE` 크루로 사용자 사이트의 새 기수 상세를 연다(`GET /api/studies/{새 ID}/applications/me`) | `applied` 가 `true`, `applicationId` · `submittedAt` 은 `null`. 버튼은 비활성 「신청 완료」이고 「신청하기」가 없다 |
| NC-APPLY-02 | 같은 새 기수에 명부에 없는 계정으로 `GET …/applications/me` | `applied` 가 `false`. 「신청하기」가 보인다 |
| NC-AGAIN-01 | NC-CREATE-01 을 한 번 더 보낸다 | 409. 새 기수가 하나 더 생기지 않는다 |
| NC-AGAIN-02 | 캡틴으로 `GET /api/admin/studies/{A}` | `canCreateNextCohort` 가 `false` |
| NC-BAD-01 | B 로 같은 요청 | 400 (클럽 기수가 아님) |
| NC-BAD-02 | 다른 진행 중 클럽 기수로, `capacity` 를 이어서 참여할 인원보다 1 작게 | 400. 새 기수가 생기지 않는다 |
| NC-BAD-03 | `capacity: 0` | 400 |
| NC-AUTH-01 | 로그인하지 않고 / 캡틴 권한이 없는 계정으로 / 없는 `studyId` 로 | 401 / 403 / 404 |
| NC-MONTH-01 | 캡틴으로 새 클럽 첫 기수를 등록하고, 시작일을 이미 기수가 있는 달로 바꿔 `PATCH /api/admin/studies/{id}` | 등록은 201. 달을 옮기는 수정은 409 |
| NC-PERIOD-01 | 종료일이 다음 달로 넘어간 진행 중 기수(예: 3/1~4/4)에서 다음 기수를 만들고 공개한 뒤 크루로 신청 | 4/5 시작, 마감 4/4 23:59. 마감 전에는 신청된다 |
| NC-PERIOD-02 | 종료일을 4/11 로 늦춘 기수에서 다음 기수 만들기 | 4/12 시작. 겹치는 날이 없다 |
| NC-PERIOD-03 | 종료일이 없는 옛 클럽 기수에서 `POST …/next-cohort` | 400 `endAt: …`. 새 기수가 생기지 않는다 |
| NC-PERIOD-04 | 진행 중 기수의 종료일을 당겨 다음 시작일이 같은 달이 되게 한 뒤(예: 3/1~3/20) 다음 기수 만들기. 백오피스 출석 탭과 내 스터디 출석에서 달을 넘긴다 | 3/21 시작 · 5/2 종료, 기수 달은 4월(`cohortMonth` `2027-04`). 달 넘기기에 3월과 4월이 각각 한 번씩 나온다 |
| NC-REGISTER-01 | 캡틴으로 `POST /api/admin/studies` 에 정상 등록 값과 A 의 `studyProgramId` 를 함께 보낸다 | 400. `errorMessage` 가 `studyProgramId:` 로 시작하고 새 기수가 생기지 않는다 |

로컬 회귀 테스트: `backend/api/src/test/java/com/studyclub/api/study/AdminNextCohortIntegrationTest`, `backend/domain/src/test/java/com/studyclub/domain/study/` (`StudyNextClubCohortTest` · `StudyRecruitmentNextClubCohortTest`), `backend/domain/src/test/java/com/studyclub/domain/participant/StudyParticipantCarryOverTest`.
