# STUDY_VIEW — 공고 열람

공개 스터디 상세(공고)를 본 기록. 상세의 「조회 N명」을 센다. 규칙은 [POL-0007](../../01-planning/_registry/policies/POL-0007-account-data.md), 계약은 [study 스펙](../../specs/study/spec.md#공고-열람-기록-조회-수).

## 컬럼

| 컬럼 | 타입 | NULL | 설명 |
|---|---|---|---|
| ID | BIGINT PK | N | |
| STUDY_ID | BIGINT | N | → STUDY. FK 없는 ID 참조. 스터디를 삭제하면 함께 지운다 |
| VISITOR_ID | VARCHAR(36) | N | 브라우저 쿠키 `sc_visitor` 의 무작위 UUID |
| VIEWER_KEY | VARCHAR(36) | N | 사람을 세는 키. 비로그인은 방문자 ID, 회원은 그 회원이 처음 쓴 방문자 ID |
| ACCOUNT_ID | BIGINT | Y | 로그인한 회원. 탈퇴하면 NULL |
| VIEW_DATE | DATE | N | UTC 날짜 |

## 제약
- `UNIQUE(STUDY_ID, VISITOR_ID, VIEW_DATE)` — 브라우저당 하루 한 줄
- 인덱스 `(STUDY_ID, VIEWER_KEY)` — 사람 수 집계, `(ACCOUNT_ID)` — 탈퇴 비식별

## 조회 수
`COUNT(DISTINCT VIEWER_KEY) WHERE STUDY_ID = ?`
