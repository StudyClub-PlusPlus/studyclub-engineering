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
`STUDY_VIEW_ARCHIVE.VIEWER_COUNT + COUNT(DISTINCT VIEWER_KEY) WHERE STUDY_ID = ?`

## 보관
열람일부터 14개월 뒤 매일 지운다 ([보관 기한](../../specs/data-retention/spec.md)). 지우기 전에 기록이 모두 사라지는 사람 수를 아래 표에 더한다.

## STUDY_VIEW_ARCHIVE

| 컬럼 | 타입 | NULL | 설명 |
|---|---|---|---|
| STUDY_ID | BIGINT PK | N | → STUDY. 스터디를 삭제하면 함께 지운다 |
| VIEWER_COUNT | BIGINT | N | 지운 기록의 사람 수. 누구인지는 남지 않는다 |
