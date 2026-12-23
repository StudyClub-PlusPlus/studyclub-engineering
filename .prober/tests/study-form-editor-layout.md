# 신청 폼 탭 — 기본 문항 · 질문 추가 위치 (ST-023 · IA-026)

대상: stage (`back-office-front-develop` · `core-front-develop`). PRD [신청 폼](../../01-planning/stories/captain-application-form/PRD.md) · [크루 신청](../../01-planning/stories/crew-submit-application/PRD.md) §3, 정책 [POL-0012](../../01-planning/_registry/policies/POL-0012-club-cohort.md). 스테이지의 테스트 계정만 쓴다. 결과 · 캡처에 실제 회원 정보와 토큰을 남기지 않는다.

준비: 추가 질문이 2개 이상인 스터디 하나, 클럽 기수 하나.

| ID | 절차 | 기대 결과 |
|---|---|---|
| FM-LAYOUT-01 | 캡틴으로 백오피스 › 스터디 › 신청 폼 탭을 연다 | 디스코드 서버 별명 카드 아래 `참여 가능한 요일`(월요일~일요일, 선택) 카드. 고칠 수 없고 체크박스 라벨이 흐리다 |
| FM-LAYOUT-02 | 클럽 기수의 신청 폼 탭을 연다 | `참여 가능한 요일` 카드와 `요일 묻기` 스위치가 없다 |
| FM-LAYOUT-03 | 같은 탭에서 `질문 추가`의 자리를 본다 | 질문 목록 아래, `저장` 위에 있다 |
| FM-LAYOUT-04 | `질문 추가`를 누른다 | 새 질문이 버튼 바로 위(목록 끝)에 생기고 편집 상태로 열린다 |
| FM-LAYOUT-05 | 제목을 비운 채 `저장` | 저장되지 않고 그 카드에 `질문 제목을 입력해 주세요.` |
| FM-LAYOUT-06 | 크루로 클럽 기수 신청 창을 연다 | `참여 가능한 요일`을 묻지 않는다. 일정 참여 확인 체크도 없다 |

로컬 회귀 테스트: 백오피스 `src/features/application-form/ApplicationFormEditor.test.tsx`.
