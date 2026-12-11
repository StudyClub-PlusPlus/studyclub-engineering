# 크루는 스터디 상세 정보를 볼 수 있다.

> 시간대 공통 규칙: [확장 PRD](../timezone-expansion/PRD.md).

기준 프로토타입: 스터디 상세 (playground 사용자 사이트 · 스터디 상세)

관련 결정: [09-30 모집 마감 시각은 필수다](../../../docs/share/2026-09-30-null-recruit-deadline.md)

## 1. 기본설명

· **진입·사용 흐름**

```mermaid
flowchart LR
  A["목록·내 스터디·참여·찜"] --> B["study_id 로 상세"]
  B --> C{"공개된 스터디인가"}
  C -->|아니오| D["찾을 수 없음"]
  C -->|예| E["상세를 읽음"]
  E --> F["스터디 목록"]
  E --> G{"신청하기를 누르는가"}
  G -->|예| H["신청 흐름"]
  G -->|아니오| E
```

· **완료 기준**

1. 공개 스터디 상세 조회 — 제목·한 줄 소개·카테고리·모집 상태·일정 또는 시간대·시작 예정일
2. 상세 소개 있을 때만 본문 노출
3. 잘못된 키·비공개 스터디는 상세 열리지 않음
4. 진입 경로 전부 `study_id` 키 사용
5. 모집 상태 문구는 목록과 동일
6. 시작 예정일 없으면 「미정」
7. 스터디 목록으로 돌아가기
8. 모집중이면 신청 흐름 시작 — 마감·기신청은 차단

## 2. 화면명세

> **화면**: 스터디 상세

### 1. 스터디 목록

- **내용**: `스터디 목록`
- **동작**: 누르면 스터디 목록으로 간다
- **데이터**: 없음

### 2. 모집 상태

- **내용**
  - 모집 중이고 마감일이 있으면 `모집중 (D-N)`. 마감 당일은 `모집중 (D-DAY)`
  - 마감일이 없으면 `모집중 (미정)` — 상시 모집은 폐지했다. 마감일이 필수라 이 경우는 옛 데이터뿐이다 ([crew-browse-studies](../crew-browse-studies/PRD.md)와 같은 문구)
  - 진행 중이면 `진행중`
  - 모집이 끝났으면 `모집 마감`
- **정책**
  - 문구는 `recruitBadge(study, locale)` 한 곳이다. 목록과 여기서 따로 계산하지 않는다
  - `D-N`은 회원 시간대의 마감 날짜와 오늘 날짜 차이다. 아직 마감 전인 당일만 `D-DAY`, 마감 순간부터 모집 마감
  - 마감까지 3일 이하면 마감 임박으로 구분한다. 구분 값은 `D-N` 숫자다. 색만으로 구분하지 않는다
  - 마감 임박 기준은 3일이다
- **데이터**: `study.status`, `study.recruitment.deadline`

### 3. 분야

- **내용**: 스터디 분야 이름
- **데이터**: `study.category`

### 4. 제목

- **내용**: 스터디 제목. 보는 언어의 문구
- **데이터**: `study.title`

### 5. 한 줄 소개

- **내용**: 한 줄 소개. 보는 언어의 문구
- **데이터**: `study.summary`

### 6. 일정·모집 시간대

- 진행 일정은 운영자가 입력한 문구 그대로 표시. 프로필에 따른 자동 환산·가상 확정 일정 없음.
- 모집 시간대는 한국 / 미국 / 동시 / 미정 넷으로 표시. 반 기준 시간대와 별개 ([POL-0006](../../_registry/policies/POL-0006-timezone.md)).
- 오른쪽 신청 카드의 정보 칸은 일정 · 모집 시간대 · 시작 예정일 · **참여 인원 · 모집 마감**을 같은 모양(아이콘 + 라벨 + 값)으로 한 줄씩 쓴다. 인원과 마감을 「·」로 한 줄에 몰아 쓰지 않는다 (2026-12-12)
- 스터디에는 「스터디: 참여하려면 신청이 필요합니다.」를 쓰지 않는다 — 신청 버튼이 이미 말한다 ([POL-0011](../../_registry/policies/POL-0011-ux-writing.md)). 클럽의 자동 이어짐 안내만 남긴다
- 마감은 회원 시간대의 날짜·시각·해당 날짜 약칭으로 표시. 실제 신청 가능 여부는 동일한 UTC 순간으로 판정.

### 7. 스터디 소개

- **내용**: 제목 `스터디 소개`. 본문은 상세 소개를 마크다운으로 그린다(제목 · 굵게 · 기울임 · 취소선 · 코드 · 링크 · 목록). 줄바꿈을 유지한다
- **정책**
  - `study.description`이 있을 때만 보인다
  - 운영 콘솔 등록·수정 폼이 마크다운을 받는다. 링크는 `http(s)` · `/` 로 시작할 때만 링크로 만든다
- **데이터**: `study.description` (마크다운)
- **조건**: 상세 소개가 있을 때

### 8. 시작 예정일

- **내용**: `시작 예정일 {날짜}`. 값이 없으면 `시작 예정일 미정`
- **정책**
  - 표시 값은 `studyStartValue(study, locale)` 한 곳이다. 목록과 여기서 따로 계산하지 않는다
  - 시작 예정일과 별도로 마감 일시를 회원 시간대와 약칭으로 표시한다
- **데이터**: `study.start_at`

### 9. 신청

- **내용**
  - 모집중이면 `신청하기`
  - 이미 신청했으면 `신청 완료`
  - 마감이면 `모집 마감`
- **동작**: `신청하기`만 누를 수 있다. 누르면 신청 흐름이 시작된다
- **정책**
  - 마감일 판정은 `recruitState(study)`다. `status`가 모집 중이 아니거나, 마감일이 지났거나, 모집을 닫았으면 마감이다
  - 마감일이 없는 옛 데이터는 모집 중으로 본다. `신청하기`를 보여 준다 (상시 모집은 폐지 — 새 스터디는 마감일이 필수다)
  - `신청 완료`와 `모집 마감`은 누르지 못한다
  - 누른 뒤의 로그인·디스코드·폼은 [crew-submit-application](../crew-submit-application/PRD.md)이 정한다
- **데이터**: `recruitState(study)`, 이 스터디의 신청 여부

### 상태별 화면

| 상태 | 화면 | 카피 |
| --- | --- | --- |
| 기본 | 상세 | 제목·한 줄 소개·분야·모집 상태·시작 예정일 |
| 소개 없음 | 소개 절 없음 | — |
| 시작일 없음 | 시작 예정일 | `시작 예정일 미정` |
| 모집 마감 | 신청 | `모집 마감` |
| 이미 신청 | 신청 | `신청 완료` |
| 없는 주소 | 찾을 수 없음 | `This page could not be found.` |

### 데이터 관계

```mermaid
erDiagram
  STUDY ||--o| STUDY_RECRUITMENT : "모집"
  STUDY {
    bigint ID "상세 조회 키"
    string SLUG "경로 키 아님"
    string TITLE
    string ONE_LINE_SUMMARY
    string DESCRIPTION
    string CATEGORY
    string SCHEDULE
    string STATUS "DRAFT OPEN ONGOING ENDED CLOSED"
    datetime START_AT
  }
  STUDY_RECRUITMENT {
    datetime RECRUIT_DEADLINE_AT "필수 (상시 모집 없음)"
  }
```

### 비고

- 범위 밖: 신청 폼 작성·제출, 찜, 목표·주제·대상·주차 커리큘럼·멤버·후기·통계·정원
- 구현완료(2026-09-30): `StudyDetailView` 클라이언트 컴포넌트가 `useStudyDetail` 훅을 통해 `GET /api/studies/{studyId}`를 직접 호출한다. 개발 환경은 MSW가 인터셉트, 프로덕션은 실 API로 동작. 404·500 상태에 대응하는 오류 화면도 클라이언트 단에서 처리한다

## 3. 시스템 요건

### 개발 범위

> 2026-10-14 `beta` 기준. **지금 → 할 일**만 적는다. 다 끝나면 「할 일」이 모두 「없음」이 된다.
> FE 「지금」은 실제 앱의 화면과 데이터 연결(API · mock)까지 본 값이다 — 완료 기준 하나하나의 동작은 따로 확인하지 않았다.
> BE 「지금」은 스펙 엔드포인트 표의 상태 칸을 옮겨 적는다.

| 구분 | 대상 | 지금 | 할 일 |
|---|---|---|---|
| FE | core-front `/studies/[id]` (`StudyDetailView`) | 있음 — `GET /api/studies/{id}` 연결 | `StudyDetailView.tsx` 의 낡은 `TODO(api)` 지우기 |
| BE | `GET /api/studies/{studyId}` | 구현완료 | 없음 |
| 기획 | 마감일 없는 옛 데이터 | 이 PRD 는 「신청하기」를 보여 준다 · 신청 API 는 막는다 | 어느 쪽인지 정한다 ([share 09-30](../../../docs/share/2026-09-30-null-recruit-deadline.md)) |

### 데이터

| 대상 | 필드 | 의미 |
| --- | --- | --- |
| 스터디 | ID | 상세 경로·조회 키. 정수 |
| 스터디 | SLUG | 저장용 식별자. 상세 경로·조회 키로 쓰지 않는다 |
| 스터디 | TITLE, ONE_LINE_SUMMARY, DESCRIPTION, CATEGORY, SCHEDULE, STATUS, START_AT | 화면에 읽는 값 |
| 스터디 | IS_HIDDEN, PUBLISH_AT, STATUS | 공개가 아니면 상세를 열지 않는다 |
| 모집 | RECRUIT_DEADLINE_AT | 필수 — 상시 모집은 없다. 지나면 마감. null 은 옛 데이터뿐이며 모집 중으로 본다 |

### 처리

- 조회 키는 `STUDY.ID`다. `SLUG`와 비교하지 않는다
- 키가 정수가 아니면 상세를 열지 않는다
- 그 ID의 스터디가 없거나 `STATUS = DRAFT`이면 상세를 열지 않는다
- 목록·내 스터디·참여 중·찜의 상세 링크도 같은 ID를 쓴다

### 계산 규칙 (단일 정의)

- 모집 열림: `recruitState(study)` — [study-recruit-status/spec.md](../../../specs/study-recruit-status/spec.md#판정-규칙)
- 모집 상태 문구: `recruitBadge(study, locale)` — 목록과 같다
- 시작일 표시: `studyStartValue(study, locale)` — `START_AT`가 없으면 `미정`
- 모집 시간대: 저장된 모드·지역을 표시한다. 일정 문구에서 추정하지 않는다(확장 PRD §4).

### API

| 메서드 | 경로 | 권한 |
| --- | --- | --- |
| GET | `/api/studies/{studyId}` | 불필요 (공개) |

`studyId`는 `STUDY.ID`다. 응답의 `slug`로 다시 조회하지 않는다. 계약은 [study/spec.md](../../../specs/study/spec.md) 상세 조회.

### 권한

- 조회: 누구나. 로그인하지 않아도 된다
- 신청하기를 누른 뒤의 로그인 확인은 [crew-submit-application](../crew-submit-application/PRD.md)

### 외부 연동

- 없음

## 4. 미확정

- 없는 스터디 안내를 한국어 문장으로 바꿀지. 지금은 `This page could not be found.`
- `START_AT`를 등록·수정 입력으로 받을지 — [crew-browse-studies](../crew-browse-studies/PRD.md)와 같다
