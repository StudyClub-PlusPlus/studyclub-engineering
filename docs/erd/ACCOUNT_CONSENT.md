# ACCOUNT_CONSENT — 회원 동의

회원 가입 시점에 동의한 약관.
온보딩 완료 시점에 3행이 만들어짐.
현재는 온보딩 시점에 사용자가 동의한 약관 버전을 기록함.
마케팅 수신 동의는 마이페이지에서 바꿀 수 있음. 바꾸면 현재 버전의 `MARKETING` 행을 덮어쓰고 행을 새로 쌓지 않음.
약관 개정 시 기존 회원의 재동의 필요 여부와 재동의 흐름은 아직 기획되지 않음.

## 컬럼

| 컬럼 | 타입 | NULL | 설명 |
|---|---|---|---|
| ID | BIGINT PK | N | |
| ACCOUNT_ID | BIGINT FK → ACCOUNT | N | ACCOUNT.ID FK |
| CONSENT_TYPE | VARCHAR(20) | N | 동의 유형. `MARKETING` etc. |
| AGREED | BOOLEAN | N | 해당 항목에 대한 동의 여부 |
| AGREED_AT | DATETIME | N | 동의 시각. |
| CONSENT_VERSION | VARCHAR(20) | N | 동의 시점에 서버가 관리하던 해당 동의 종류의 게시 버전 |

## 관계
- N : 1 [ACCOUNT](./ACCOUNT.md)

## CONSENT_TYPE
- `MARKETING` — 마케팅 수신 동의. 이메일·디스코드
- `TERMS_OF_SERVICE` — 서비스 이용 약관 동의
- `PRIVACY_POLICY` — 개인정보 수집·이용 동의 (버전 `2.0` — 이름·직군·거주 지역과 서버 별명 공개 범위 포함)
- `PRIVACY_ADDITIONAL` — 개인정보 추가 수집·이용 동의. 기존 회원 보충 입력에서만 받는다 (`1.0`)
- `THIRD_PARTY_TRANSFER` — 개인정보 제3자 제공 및 국외 이전 동의(디스코드). 디스코드 연결 · 연동 회원의 보충 입력 때 받고, 같은 버전에 다시 동의하면 `AGREED_AT` 을 새로 쓴다 (`1.0`)
