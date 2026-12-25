---
name: self-review
description: "PR self-review 를 3단계(quick/standard/deep)로 병렬 에이전트 실행하고 .workspace/{PR번호}/ 에 리뷰 파일을 남긴다. 치명적 결함은 바로 고치고 specs/{도메인}/spec.md 와 구현의 정합성도 맞춘다. PR 을 올리기 전이나 PR 템플릿의 셀프 리뷰 항목을 채울 때 쓴다. 「셀프 리뷰」「self-review」「PR 전에 리뷰해줘」「내 변경 리뷰」「/self-review deep」"
---

# /self-review — PR Self Review

변경된 파일을 병렬 에이전트로 리뷰하고, 결과를 `.workspace/{PR번호}/review.md` 에 남긴다.

## 사용법

```
/self-review                    # standard 레벨, PR 번호 자동 감지
/self-review quick              # quick — 치명적 결함만
/self-review deep               # deep — 전체 코드 품질
/self-review {PR번호}           # PR 번호 지정
/self-review deep {PR번호}      # 레벨 + PR 번호
```

## 레벨

| 레벨 | 범위 | 자동 수정 |
|------|------|-----------|
| **quick** | 치명적 결함만 (보안, 데이터 손실, 크래시) | O (치명적) |
| **standard** | quick + 로직 버그, 에러 핸들링, 네이밍 | O (치명적) |
| **deep** | standard + 성능, 구조, 테스트 커버리지, 스펙 정합성 | O (치명적) |

**치명적 결함은 레벨에 관계없이 무조건 수정한다.**

## 실행 절차

### 1단계: PR 번호 결정

```bash
# 현재 브랜치에서 PR 번호 자동 감지
gh pr view --json number -q .number 2>/dev/null
# 없으면 브랜치명을 PR 식별자로 사용
git branch --show-current
```

PR 번호가 있으면 `{PR번호}`, 없으면 브랜치명을 폴더명으로 쓴다.

### 2단계: 변경 파일 수집

```bash
# PR 이 있으면 PR diff
gh pr diff {PR번호} --name-only
# 없으면 beta(기능 PR 의 대상) 와의 분기점 대비 diff (untracked 포함)
git fetch origin beta
git diff "$(git merge-base origin/beta HEAD)" --name-only && git ls-files --others --exclude-standard
```

### 화면 변경 근거 점검 (모든 레벨)

변경으로 보이는 것이 달라지는지 먼저 판단한다. 기준과 방법은 [`screen-evidence.md`](../../../docs/frontend-development-guide/screen-evidence.md).

- 달라지면: PR 본문(PR 전이면 `.workspace/screens/`)에 대상 화면마다 수정 전·후가 같은 조건으로 있는가. 신규 화면은 수정 전이 「없음 (신규 화면)」인가
- 더 고친 PR 이면: 수정 후가 지금 화면인가. 이미 있는 수정 전은 처음 것 그대로 둔다 (다시 찍으라고 지적하지 않는다)
- 이미지를 열어 실사용자 개인정보 · 토큰 · stage/prod 화면이 없는지 본다
- 달라지지 않으면: 「화면 변경 없음: 이유」가 있는가

빠졌으면 PR 을 올리기 전에 채운다 (수정 전을 놓쳤으면 같은 문서의 「수정 전 캡처를 놓쳤을 때」). 채울 수 없으면 🟡 경고로 남기고 사용자에게 알린다. 개인정보 · 토큰이 보이는 이미지는 🔴 치명적이다.

### 3단계: 병렬 에이전트 리뷰

변경된 파일을 **도메인/모듈 기준으로 그룹핑**하고, 그룹당 Agent 를 띄워 **병렬** 리뷰한다.

#### 에이전트 분배 전략

```
변경 파일 목록
├── backend/**  → Agent: "be-review" (Java/Spring 리뷰)
├── frontend/** → Agent: "fe-review" (TS/React 리뷰)
├── specs/**    → Agent: "sdd-review" (스펙 정합성 리뷰)
├── docs/**     → Agent: "docs-review" (문서 정합성)
└── 기타        → Agent: "misc-review"
```

- 파일이 5개 이하면 에이전트 1개로 처리 (오버헤드 > 이득)
- 각 에이전트는 할당된 파일을 Read 로 읽고 리뷰 결과를 `.workspace/{PR번호}/partial/{에이전트명}.md` 에 쓴다
- 모든 에이전트 완료 후 partial 파일을 합쳐서 `review.md` 를 만든다

#### Agent 프롬프트 (각 에이전트에 전달)

각 에이전트는 아래 지시를 받는다:

```
리뷰 대상 파일: {파일 목록}
리뷰 레벨: {quick|standard|deep}
PR 번호: {PR번호}

아래 기준으로 각 파일을 Read 해서 리뷰하라.
결과를 .workspace/{PR번호}/partial/{에이전트명}.md 에 쓴다.

[치명적 결함 기준]
- 시크릿·토큰·API 키 하드코딩 (PUBLIC 레포!)
- SQL injection, XSS, 인증 우회
- 데이터 손실 가능 경로
- NPE / null 접근이 확실한 경로
- 무한 루프 / 무한 재귀
→ 치명적 결함은 직접 Edit 으로 수정한다.

[standard 추가 기준]
- 로직 버그: 조건 반전, off-by-one, 빠진 break/return
- 에러 핸들링: catch 없는 외부 호출, 빈 catch 블록
- 네이밍: 의도를 숨기는 이름
- 하드코딩 매직 넘버
- 판정 위치 ([규약](../../../docs/backend-development-guide/api/endpoint-convention.md#판정은-서버가-내려준다)):
  - FE — 서버가 줄 수 있는 판정(모집 상태·정원·가능 여부·비율)을 날짜·숫자로 다시 계산한다 → 응답 필드를 쓰거나, 없으면 `// TODO(api)` 로 요청
  - FE — `packages/mock` 공유 판정 함수에 축(시작일·정원·인원)을 더한다 → 다른 앱까지 바뀐다
- 파일 이름 ([규약](../../../docs/frontend-development-guide/project-structure.md#파일-배치-규칙--기능-옆에-둔다)):
  - FE — 컴포넌트가 아닌 파일(훅·유틸)을 camelCase(`useXxx.ts`)로 만든다 → kebab-case(`use-xxx.ts`)
- 부품 ([규약](../../../docs/frontend-development-guide/component-guide.md#공용-ui--studyclubui-먼저)):
  - FE — `@studyclub/ui` 에 있는 부품(Button · Input · Select · Checkbox · Radio · Switch · FilterChip · Segmented · Tabs · ButtonLink · HelpPopover …)을 화면에서 HTML 요소나 손 클래스로 다시 짠다 → ui 부품을 쓴다. 모양이 안 맞으면 ui 부품에 props 를 더한다
  - FE — 새 부품을 앱 · `proto/` 에 만든다 → `pnpm --filter @studyclub/ui new-component` 로 `packages/ui` 에 만들고 design-system.md §9 에 스펙을 더한다
  - FE — `ui-native:` 예외 표시의 이유가 인정 목록(영역 전체가 누르는 곳 · 고유 팝오버 · 표 머리 정렬 · 브랜드 규정 …)에 없다
- 목록 상태 위치 ([규약](../../../docs/frontend-development-guide/api-integration.md#필터검색페이지는-url-에)):
  - FE — 목록의 탭·필터·검색어·페이지를 `useState` 로 든다 → URL 쿼리(`useSearchParams` + `router.replace`)로. 새로고침·뒤로 가기에 조건이 사라진다
  - FE — 개인정보(이메일 원본 등)를 URL 에 싣는다
  - BE — 화면이 쓸 판정을 응답에 안 넣고 재료만 준다 / 같은 판정을 엔드포인트마다 다른 쿼리로 센다

[deep 추가 기준]
- 성능: N+1 쿼리, O(n²) 루프
- 구조: 단일 책임 위반, 거대 메서드 (>50줄), 중복 코드
- 테스트: 변경된 로직에 테스트 존재 여부
```

#### Codex 연동

리뷰 시작 전에 Codex 설치 여부를 확인한다:

```bash
which codex 2>/dev/null
```

Codex 가 있으면:
- 각 에이전트 대신 `codex exec` 를 호출하여 파일별 리뷰를 실행한다 (`codex "…"` 는 대화형 TUI 를 띄워 멈춘다)
- `codex exec "Review this file for {레벨} level issues: {파일경로}"` 형태
- Codex 결과를 파싱해서 동일한 partial 파일 형식으로 저장한다
- Codex 가 없으면 위의 Agent 방식으로 폴백한다

### 4단계: SDD (Spec-Driven Development) 정합성 검사

**모든 레벨**에서 실행한다 (변경 파일에 해당 도메인 코드가 있을 때만).

#### 절차

1. 변경된 파일에서 도메인을 추출한다 (패키지명, 경로에서 유추)
2. `specs/{도메인}/spec.md` 가 있는지 확인한다
3. 있으면 스펙 vs 구현을 대조한다:

| 검사 항목 | 방법 |
|-----------|------|
| URL 일치 | Controller `@RequestMapping` vs spec.md Path |
| DTO 필드 일치 | Response DTO 필드 vs spec.md 응답 표 |
| 에러 코드 일치 | Service 의 BusinessException vs spec.md Error Responses |
| SecurityConfig | permitAll 목록 vs spec.md 인증 여부 |
| 상태 전이 | 엔티티 메서드 vs spec.md / ERD 상태 정의 |
| 판정 필드 | 응답 DTO 의 판정 필드가 엔티티 메서드로 계산되는가 · 같은 메서드를 부르는 다른 서비스가 같은 재료 쿼리를 쓰는가 |

4. **불일치 발견 시**:
   - 구현이 맞고 스펙이 오래된 경우 → 구현 상태 표시와 분석(analytics) 스펙만 직접 고친다. 요구사항·필드는 spec.md 를 고치지 않고 **기획에 변경을 요청**한다 (PRD 도 같다)
   - 이미 구현된 스펙을 수정할 경우 → PR 코멘트에 개발 작업자를 언급하여 기획 변경점을 알린다
   - 스펙이 맞고 구현이 틀린 경우 → **구현을 수정**한다
   - 판단 불가 → 🟡 경고로 기록하고 수동 확인 요청

5. 스펙 변경 사항도 `review.md` 에 기록한다:

```markdown
## 📋 SDD 정합성

| 도메인 | 항목 | 상태 | 조치 |
|--------|------|------|------|
| study | URL 일치 | ✅ | — |
| study | DTO 필드 | ⚠️ thumbnailUrl 누락 | 기획에 spec.md 의 thumbnailUrl 제거 요청 (FE 미사용) |
```

### 5단계: 리뷰 파일 합산

`.workspace/{PR번호}/partial/*.md` 를 합쳐서 `.workspace/{PR번호}/review.md` 를 만든다.

```markdown
# Self Review — PR #{PR번호}

> 브랜치: {브랜치명}
> 레벨: {quick|standard|deep}
> 날짜: {YYYY-MM-DD}
> 변경 파일: {N}개
> 리뷰 방식: {Agent 병렬|Codex}

## 🔴 치명적 (자동 수정됨)

| 파일 | 라인 | 내용 | 수정 |
|------|------|------|------|
| path/to/file.java | 42 | 하드코딩된 DB 비밀번호 | process.env 참조로 교체 |

## 🟡 경고

| 파일 | 라인 | 내용 | 제안 |
|------|------|------|------|
| path/to/file.java | 15 | 빈 catch 블록 | 로그 추가 또는 rethrow |

## 🟢 참고

- {개선하면 좋지만 필수는 아닌 것}

## 📋 SDD 정합성

| 도메인 | 항목 | 상태 | 조치 |
|--------|------|------|------|
| | | | |

## 요약

- 화면 변경 근거: {전·후 첨부|화면 변경 없음|누락}
- 치명적: {N}건 (모두 수정됨)
- 경고: {N}건
- 참고: {N}건
- SDD 불일치: {N}건 (수정됨: {N}건)
- 판정: ✅ PASS / ⚠️ PASS WITH WARNINGS / ❌ FAIL
```

**판정 기준**:
- `PASS`: 치명적 0 + 경고 ≤ 2
- `PASS WITH WARNINGS`: 치명적 0 (수정 후) + 경고 > 2
- `FAIL`: 치명적이 자동 수정 불가능한 경우 (구조적 보안 결함 등)

### 6단계: 출력

```
🔍 Self Review 완료 — PR #{PR번호} ({레벨})

📄 .workspace/{PR번호}/review.md

🔴 치명적: {N}건 → 모두 수정됨
🟡 경고: {N}건
🟢 참고: {N}건
📋 SDD: {N}건 불일치 → {N}건 수정

판정: {PASS|PASS WITH WARNINGS|FAIL}
```

## 주의사항

- `.workspace/` 는 `.gitignore` 에 등록되어 있다 — 리뷰 파일은 커밋하지 않는다
- 치명적 결함 수정은 별도 커밋으로 남긴다 (메시지: `fix: self-review 치명적 결함 수정`)
- SDD 스펙 수정도 별도 커밋 (메시지: `docs: self-review SDD 정합성 반영`)
- deep 레벨에서 스펙 정합성 검사는 `specs/{도메인}/spec.md` 가 있을 때만
- Codex 가 설치되어 있으면 Codex 우선, 없으면 Agent 병렬로 폴백
