# 모집과 진행을 따로 본다 — 시작 예정 탭 · 진행 중 추가 모집 · 즉시 마감 (ZAPP #147 · ST-049)

대상: stage (`backend-develop` · `back-office-front-develop` · `core-front-develop`). 스펙 [study-recruit-status 「모집과 진행을 따로 본다」](../../specs/study-recruit-status/spec.md#모집과-진행을-따로-본다-st-049) · [POL-0002](../../01-planning/_registry/policies/POL-0002-study-status.md). 스테이지의 테스트 계정만 쓴다. 캡틴 계정 하나, 크루 계정 둘로 한다. 결과 · 캡처에 실제 회원 정보와 토큰을 남기지 않는다.

준비: 캡틴으로 백오피스에서 공개한 테스트 스터디 셋을 만든다.

- 스터디 A — 진행 시작일 5일 뒤, 모집 마감일 2일 뒤. 정원 10
- 스터디 B — 진행 시작일 3일 뒤, 모집 마감일은 A 처럼 두고 아래 RPS-03 에서 즉시 마감한다
- 스터디 C — 진행 시작일이 이미 지났고 종료일 30일 뒤. 등록 폼에서 시작일을 마감일보다 앞에 둔다(이 규칙이 풀렸는지도 함께 본다). 모집 마감일은 지난 날로는 못 넣으니 1일 뒤로 두고 RPS-05 에서 즉시 마감한다. 크루 1 이 참여 중

| ID | 절차 | 기대 결과 |
|---|---|---|
| RPS-01 | 백오피스 › 스터디 등록에서 진행 시작일을 모집 마감일보다 앞 날로 넣고 저장 | 저장된다. 「진행 시작일은 모집 마감일보다 빠를 수 없어요」가 뜨지 않는다. 종료일을 마감일과 같거나 앞으로 넣으면 종료일 칸에 오류가 뜬다 |
| RPS-02 | 백오피스 › 스터디 목록 · A 상세 머리 | 목록 「스터디 상태」 칸이 「시작 전」이다(「개설」이 아니다). 상세 머리에 「시작 전」 배지와 「모집중」 배지가 따로 있고 「모집 즉시 마감」 버튼이 보인다 |
| RPS-03 | B 상세 › 「모집 즉시 마감」 › 확인 창의 「지금 마감」 | 창이 닫히고 배지가 「모집 마감」, 버튼이 「추가 모집 열기」로 바뀐다. 정보 탭의 모집 마감일이 오늘(지금 시각)이다. 사용자 사이트 B 상세의 신청 버튼이 막혀 있다 |
| RPS-04 | 사용자 사이트 › 스터디 목록 › 「시작 예정」 탭 | B 가 있다. A 는 「모집 중」 탭, C 는 「진행 중」 탭에 있다. B 는 「종료」 탭에 없다 |
| RPS-05 | C 상세 › 「모집 즉시 마감」 → 「추가 모집 열기」에서 마감일을 오늘보다 7일 뒤, 정원을 지금 참여 인원 이하로 넣고 「모집 열기」 | 「지금 참여 인원(n명)보다 커야 합니다」 오류. 정원을 참여 인원 + 2 로 고쳐 다시 누르면 열리고 배지가 「진행 중」 + 「모집중」이 된다 |
| RPS-06 | 사용자 사이트 › 「진행 중」 탭의 C 카드 · C 상세 | 카드 배지가 「진행중 · 추가 모집」이다. 크루 2 로 C 상세에서 신청하면 신청이 된다 |
| RPS-07 | 모집이 열려 있는 C 에서 다시 「추가 모집 열기」를 부르도록 다른 탭에서 열어 둔 창으로 「모집 열기」 | 「모집이 아직 열려 있습니다」 토스트. 새 회차가 생기지 않는다 |
| RPS-08 | 작성 중(미공개) 스터디 상세 머리 | 「모집 즉시 마감」 · 「추가 모집 열기」 버튼이 없다 |

로컬 회귀 테스트: `backend/domain/src/test/java/com/studyclub/domain/study/StudyTest` (`phase_recruitClosedBeforeStart` · `phase_ongoingWhileRecruiting` · `recruitDeadlineViolations`), `backend/api/src/test/java/com/studyclub/api/study/StudyListIntegrationTest`, `backend/api/src/test/java/com/studyclub/api/study/AdminStudyRecruitmentIntegrationTest`, back-office `src/features/studies/RecruitmentControl.test.tsx` · `StudyForm.test.ts`, core-front `src/features/studies/recruit.test.ts` (「진행 중 추가 모집」).
