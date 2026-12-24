# 스터디 공고 · 신청 폼 읽기

[상세 PRD](../../01-planning/stories/crew-view-study-detail/PRD.md) · [신청 PRD](../../01-planning/stories/crew-submit-application/PRD.md) · [시간대 명세](../../specs/timezone/spec.md)

로컬 테스트 환경에서 캡틴 계정으로 모집 중인 공개 스터디 A 를 만든다. 상세 소개는 `## 소개` · 빈 줄 · `첫 문단` · 빈 줄 · `자료는 https://example.com/a_b에서 (https://example.com/c). [문서](https://example.com/doc) javascript:alert(1)` 이고, 모집 시간대는 한국 · LA 다. 크루 계정은 디스코드를 연동해 둔다.

| ID | 절차 | 기대 결과 |
|---|---|---|
| NOTICE-01 | `/ko/studies/{A}` 의 스터디 소개를 본다 | `https://example.com/a_b` · `https://example.com/c` · `문서` 가 링크이고 새 탭으로 열린다. `에서`, `).` 는 주소에 들어가지 않는다. `javascript:alert(1)` 은 글자로만 보인다 |
| NOTICE-02 | 같은 화면의 소개 글자색을 본다 | 제목과 같은 진한 색(`#282A43`)이다 |
| NOTICE-03 | 크루로 `신청하기` 를 누른다 | 신청 폼의 스터디 소개는 접혀 있고 `스터디 소개` 단추(V 표시)만 보인다 |
| NOTICE-04 | `스터디 소개` 를 눌렀다가 다시 누른다. 키보드(Tab · Enter)로도 해 본다 | 누르면 전문과 링크가 보이고 다시 누르면 접힌다. 입력하던 답은 그대로다 |
| NOTICE-05 | 상세 소개가 없는 스터디의 신청 폼을 연다 | `스터디 소개` 단추가 없다 |
| NOTICE-06 | `/ko/studies` 의 A 카드와 상세를 본다 | 진행 시간대가 `한국 미국 동시 진행` 이다 |
| NOTICE-07 | 모집 시간대를 한국만, LA 만으로 바꿔 각각 본다 | `한국 단독 진행`, `미국 단독 진행` 이다 |
| NOTICE-08 | 비로그인으로 A 상세를 본다 | 정보 칸에 `캡틴` 과 담당 캡틴의 닉네임이 보인다. 사진·이메일·실명은 보이지 않고, `GET /api/studies/{A}` 응답에도 없다 |
| NOTICE-09 | 담당 캡틴을 다른 캡틴으로 바꾸고 A 상세를 새로고침한다 | 새 담당 캡틴의 닉네임이 보인다 |
| NOTICE-10 | 새 브라우저(비로그인)로 A 상세를 열고 새로고침한다 | `조회` 숫자가 1 늘고, 새로고침해도 더 늘지 않는다. 쿠키 `sc_visitor` 가 있다 |
| NOTICE-11 | 같은 브라우저에서 크루로 로그인해 A 상세를 연다 | 숫자가 늘지 않는다 |
| NOTICE-12 | 캡틴으로 로그인해 A 상세를 연다 | 숫자가 늘지 않는다 |
| NOTICE-13 | NOTICE-11 의 크루가 탈퇴한 뒤 A 상세를 연다 | 탈퇴 전 숫자가 줄지 않는다. `STUDY_VIEW` 의 그 행은 `ACCOUNT_ID` 가 NULL 이다 |
| NOTICE-14 | 캡틴으로 로그인하고 15분이 지난 뒤(액세스 쿠키 만료) A 상세를 연다 | 숫자가 늘지 않는다 |
| NOTICE-15 | 소개에 `https://ko.wikipedia.org/wiki/GPT모델` 과 `https://example.com/a에서` 를 넣고 본다 | 앞은 `GPT모델` 까지, 뒤는 `a` 까지만 링크다 |
| NOTICE-16 | 15개월 전 날짜의 `STUDY_VIEW` 행을 넣고 A 의 조회 수를 본 뒤 서버를 다시 띄워 정리를 돌린다 | 행은 지워지고 조회 수는 같다 |
| NOTICE-17 | A 상세의 정보 칸을 위에서부터 본다 | 첫 줄이 `캡틴`, 마지막 줄이 `조회` 이고 각각 한 줄이다. 시간대 줄의 라벨은 `진행 시간대` 다 |
