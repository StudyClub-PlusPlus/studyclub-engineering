# StudyClub · AI Agent Context

이 파일은 Claude / Codex / 다른 AI agent 가 이 모노레포에서 작업할 때 따라야 할 컨텍스트와 개발 규약이다.

<!-- repo-kit:dev-rules 1.0.0 -->
## 개발 규칙 (MUST)

1. 주석은 코드로 알 수 없는 제약·이유만 쓴다. 코드를 다시 말하는 주석, 스펙·docs 에 있는 규칙을 옮긴 주석, 버그 번호·작업 이력 주석은 쓰지 않는다. 이번 변경으로 틀려진 주석은 같은 변경에서 지운다
2. 로직을 바꾸면 테스트를 같이 낸다
3. 버그 수정은 제보 증상을 재현하는 테스트를 먼저 쓰고, 고치기 전 코드에서 실패하는 것을 확인한다
4. 손댄 파일에 빠진 테스트가 보이면 같은 PR 에서 채운다
5. 사용자 동작이 바뀌는 PR 은 prober 테스트 케이스를 PR 에 같이 올린다 (머지되면 확정본)

테스트 쓰는 법은 이 레포의 `testing-guide.md`. 턴이 끝나면 `.claude/hooks/typecheck-on-stop.sh` 가 손댄 워크스페이스를 검사하고, 실패하면 끝내지 못한다.
<!-- /repo-kit:dev-rules -->

## ⚠️ 이 레포는 PUBLIC 이다

`StudyClub-PlusPlus/studyclub-engineering` 는 **공개 레포지토리**다. 아래는 **절대 커밋 금지**:

- `.env`, `.env.*`, 어떤 형태의 토큰·API 키·시크릿·비밀번호
- DB 접속 정보, 내부 서버 IP/URL, SSH 키(`*.pem`, `*.key`)
- 개인정보(회원 실명/연락처/이메일), 결제 정보
- 내부 전용 문서, 내부 레포의 경로/디렉토리 구조가 드러나는 내용

**시크릿은 내부 인프라 레포의 시크릿 SSOT 에서만 관리**하고, 배포 시 GitHub Actions Secret 으로 주입한다 (레포에 평문 금지).
민감정보가 필요하면 코드에는 `process.env.XXX` 로 참조만 하고 값은 넣지 않는다.

## 이게 뭐

StudyClub 스터디 클럽 서비스. **frontend**(사용자향 core-front + 운영자향 back-office-front) + **backend**(Spring Boot 멀티모듈).
core-front·back-office-front 는 **실제 백엔드 API** 로 동작하고, 백엔드는 stage·prod 에 배포된다. MSW mock 은 개발 모드에서만 켜진다 (core-front 는 `next dev` 면 항상, back-office-front 는 `NEXT_PUBLIC_API_MOCKING=enabled` 일 때만). playground 는 mock 으로 동작.

## 구조 (monorepo)

```
frontend/                # Node 워크스페이스(turbo) — 프론트 루트
  apps/
    core-front/          # 사용자향 (studyclub.life) — 랜딩/이벤트/스터디
    back-office-front/   # 운영자향 (back-office.studyclub.life) — 운영 콘솔
    playground/          # 디자인 컴포넌트 & 프로토타입 샌드박스
  packages/
    design/              # 디자인 토큰 & 정본 CSS (@studyclub/design — base, core, console)
    ui/                  # 공용 UI 컴포넌트 (@studyclub/ui — Storybook 포함)
    mock/                # mock 데이터 + MSW API 계층 (@studyclub/mock)
    types/               # 공용 도메인·국제화 타입 (@studyclub/types)
    utils/               # 공용 함수·상수 (@studyclub/utils)
01-planning/             # 기획 — stories/{story-name}/PRD.md · _registry/(스토리 목록·정책 POL-####)
specs/                   # API 스펙 — specs/{도메인}/spec.md
backend/                 # Spring Boot 4 멀티모듈 (Gradle) — api / domain / common
  api/  domain/  common/
```

공용 타입은 `@studyclub/types`, 공용 함수·상수는 `@studyclub/utils`에서 직접 가져온다. mock은 이를 재수출하지 않는다.

### packages/mock 상세 구조

```
frontend/packages/mock/
├── package.json
├── tsconfig.json
└── src/
    ├── index.ts                     # mock 데이터·설정 진입점
    │
    ├── constants/                   # 상수 정의
    │   ├── study.ts                 # 예시 신청 폼 템플릿
    │   ├── community.ts
    │   └── index.ts
    │
    ├── data/                        # 순수 Mock 데이터 소스
    │   ├── index.ts                 # studies, crew, community re-export
    │   ├── crew.ts
    │   ├── community.ts
    │   └── studies/                 # 스터디 도메인 원본 데이터
    │       ├── helpers.ts           # StudyDraft 타입 및 데이터 빌더 헬퍼
    │       ├── recruiting.ts        # 모집 중 데이터
    │       ├── ongoing.ts           # 진행 중 데이터
    │       ├── closed-2026.ts       # 2026년 마감 데이터
    │       ├── closed-2025.ts       # 2025년 마감 데이터
    │       ├── closed-2024.ts       # 2024년 마감 데이터
    │       └── index.ts             # 시드 병합 및 Study[] export
    │
    └── msw/                         # MSW (Mock Service Worker) 계층
        ├── index.ts                 # MSW 초기화 및 통합 진입점
        ├── context.ts               # 핸들러 프리셋/오버라이드 컨텍스트
        ├── utils.ts                 # mockClient 및 핸들러 그룹 생성기
        ├── provider.tsx             # React용 MSW Provider
        ├── devtool.tsx              # MSW 시나리오 변경 DevTool UI
        ├── data.ts                  # 도메인 모델(Study) -> 백엔드 API DTO(ApiStudy) 변환 매퍼
        └── handlers/                # API 엔드포인트별 핸들러
            ├── index.ts             # 전체 핸들러 취합
            ├── accounts.ts          # 계정 관련 엔드포인트 (/api/accounts/*)
            ├── notification-templates.ts
            └── studies.ts           # 스터디 관련 엔드포인트 (/api/studies/*)
```

## 실행

> 셋업 전체(.env · docker compose · 구글 로그인 · 실행 방식 A~D)는 [`ONBOARDING.md`](ONBOARDING.md). 아래는 요약.

```bash
# frontend
docker compose up -d --build                   # 전부 Docker (기본) — cp .env.example .env 먼저
cd frontend && pnpm install && pnpm run dev    # turbo (모든 앱)
#   개별: pnpm run dev:core-front / dev:back-office-front / dev:playground / storybook
#   루트 실행: pnpm --prefix frontend storybook (Storybook) / pnpm --prefix frontend run dev

# backend
cd backend && ./gradlew :api:bootRun           # JDK 25 는 Gradle 이 알아서 받아 쓴다 (아래)
```

**워크트리 환경**: JDK 를 설치하거나 `JAVA_HOME` 을 바꾸지 말고 `./gradlew` 를 바로 실행한다.
- `java -version` 이 11 이어도 `JAVA_HOME` 이 17 이상이면 된다. 컴파일·실행에 쓰는 JDK 25 는 Gradle 이 받아 `~/.gradle/jdks` 에 둔다 (`./gradlew javaToolchains` 로 확인)
- 프론트 의존성은 Orca 워크트리 setup([`orca.yaml`](orca.yaml))이 설치한다. Orca 밖에서 만든 워크트리는 `cd frontend && pnpm install`
- IDE 에서 직접 실행할 때는 JDK 25 가 필요하다

**Windows 경로 260자 제한** — 워크트리 경로(한글 폴더명 등)가 길면 `node_modules` 안 파일이 260자를 넘어 설치가 조용히 빠지고, vitest 가 `ERR_PACKAGE_IMPORT_NOT_DEFINED` 등으로 안 돈다.
- `frontend/.npmrc` 의 `virtual-store-dir-max-length=60` 이 패키지 폴더 이름을 줄인다(고정 pnpm 9 는 `pnpm-workspace.yaml` 설정을 안 읽는다). 지우지 않는다. 예전에 깐 워크트리는 `pnpm install` 이 「modules directory … removed and reinstalled」를 물으면 Y — 개발 서버를 끈 뒤에
- 워크트리는 짧은 경로에 만든다 — 폴더 이름은 영문 slug 로 짧게(예: `crew-table`), 저장소 경로 포함 80자 안
- 근본 해결은 Windows 긴 경로 켜기 (관리자 PowerShell, 한 번만): `New-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem' -Name LongPathsEnabled -Value 1 -PropertyType DWORD -Force` 와 `git config --global core.longpaths true`

## 작업 순서와 파일 담당

### 작업 순서

| 순서 | 단계 | 다음으로 넘어가는 조건 |
|------|------|------------------------|
| 1 | 우선순위 | 소유자 확인 |
| 2 | 기획 | 미확정 0건, 소유자 확정 |
| 3 | 개발 | 테스트와 CI 통과 |
| 4 | 검증 | 검증 통과 후 소유자 머지 (`main` 은 CODEOWNERS 승인 필요) |

- **개발로 넘기기 전에 개발까지 진행할지 먼저 확인한다** — 개발까지 진행하면 기획과 같은 브랜치에서 작업해 PR 하나를 쓴다. 기획만 하면 기획 PR 을 올린다
- **예외** — 화면이나 정책이 바뀌지 않는 버그 수정은 바로 개발한다

### 파일 담당

| 담당 | 고치는 것 |
|------|-----------|
| 기획 | `01-planning/` · PRD · 정책 · 스펙 · playground 프로토타입 |
| 개발 | 실제 앱 · 백엔드 · 테스트 |
| 작업마다 하나 지정 | `frontend/packages/` |

- **개발은 스펙에서 구현 상태 표시와 분석(analytics) 스펙만 고친다**
- **스펙의 요구사항과 필드는 기획이 고친다**
- **개발 중 스펙이 틀린 것을 발견하면 직접 고치지 않고 기획에 요청한다**
- **같은 파일을 쓰는 작업은 동시에 하지 않는다**

### 화면 캡처: 수정 전·후

UI 를 고치는 작업은 담당(기획 · 개발)에 상관없이 **수정 전 캡처와 수정 후 캡처를 PR 에 반드시 둘 다 싣는다.** 하나라도 없으면 머지 준비가 아니다. 조건 · 명령은 [`screen-evidence.md`](docs/frontend-development-guide/screen-evidence.md).

- **파일을 고치기 전에** 작업 대상 화면을 캡처한다
- **수정 전은 PR 에서 화면마다 한 번만** 찍어 보존한다. 더 고칠 때는 수정 후만 새로 찍어 바꾸고, 새로 고치게 된 화면만 그때 수정 전을 한 번 찍는다
- PR 올리기 전에 같은 화면을 같은 뷰포트 · 데이터 · 역할로 다시 캡처한다
- PR 본문 「화면 변경 근거」에 수정 전·후를 `gh --attach` 로 첨부한다. 화면이 없으면 「화면 변경 없음: 이유」, 신규 화면은 수정 전 칸에 「없음 (신규 화면)」
- **PUBLIC 레포** — mock · 시드 데이터와 예시 계정만 찍는다. 실사용자 정보 · 토큰이 보이는 이미지는 올리지 않는다. stage · prod 화면은 첨부하지 않는다

### PR 본문

[PR 템플릿](.github/PULL_REQUEST_TEMPLATE.md) 양식을 따른다. `--body` · `--body-file` 로 올릴 때도 같다. 「수정 유형」은 이 PR 이 고친 것을 모두 체크한다.

### Draft PR

저장소 파일을 고치는 작업에 적용한다. 조사 · 검증처럼 읽기만 하는 작업은 제외한다.

- **작업을 시작할 때 Draft PR 을 먼저 올린다** (`gh pr create --draft`). 올릴 커밋이 없으면 빈 커밋(`git commit --allow-empty`)을 올린다
- **본문 「Draft」에 반드시 적는다**: 할 일 · 안 할 일 · 고칠 화면이나 파일 · Draft 인 이유(작업 중) · 머지 가능 조건. 테스트 뒤 Draft 를 푸는 조건도 머지 가능 조건에 적는다
- **범위가 바뀌면 본문을 고친다**
- **테스트가 끝나지 않았으면 Draft 로 둔다.** 테스트 단계에서는 Draft 인 이유를 「테스트 진행 중」으로 바꾼다
- **중간에 그만두면** 본문에 이유를 적고 Draft PR 을 닫는다

### 개발 뒤 기획이 바뀌면

개발 PR 이 있는 기능의 요구사항 · 정책 · 화면 · 필드를 바꾸면, 그 기능을 개발한 작업자가 수정 여부를 확인할 수 있게 알린다. 오탈자 · 표현만 고쳐 동작이 그대로면 제외한다.

- **대상**: 그 기능의 개발 PR 작성자. `git log -- {기능 코드 경로}` 의 PR 번호나 `gh pr list --state all --search "{기능}"` 으로 찾는다
- **어디에 · 언제**

  | 개발 PR | 적는 곳 | 시점 |
  |---|---|---|
  | 열려 있다 | 그 PR 에 코멘트 | 변경이 확정된 즉시 |
  | 머지됐다 | 그 PR 에 코멘트 | 기획 변경 PR 을 올릴 때 |

  기획 변경 PR 본문의 「개발 뒤 기획 변경」에는 개발 PR 번호와 코멘트 링크를 남긴다. 기획과 개발이 같은 PR 이면 그 PR 본문에 적는다. 알린 뒤 기획이 또 바뀌면 다시 알린다
- **적을 내용**
  - 무엇이 바뀌었나: 전 → 후, 기획 PR · 문서 링크
  - 무엇을 확인하나: 영향 받는 화면 · API · 테이블, 그리고 「수정이 필요한지 답해 주세요」
- **`@` 언급**: 작성자의 GitHub 로그인으로 언급한다. 에이전트가 계정을 공유해 알림이 가지 않으면(작성자가 지금 `gh` 계정과 같거나 여러 에이전트가 쓰는 계정) `@` 대신 역할 이름(예: 「프론트 개발 담당」)을 적고, 팀에서 쓰는 전달 경로(조율자 · 담당자에게 보고)로 같은 내용을 넘긴 뒤 코멘트에 「전달함」을 남긴다. 넘길 경로가 없으면 소유자에게 알린다

## 작업 룰

- **푸시 전에 빌드한다** — 백엔드는 `cd backend && ./gradlew check` (테스트 + 포맷 검사),
  프론트는 `pnpm test`. 포맷이 걸리면 `./gradlew spotlessApply` 로 고친다.
  로컬에서 안 돌리면 PR CI(`backend-PR-CI`)가 잡지만, 그 전에 리뷰어 시간을 먹는다.
  **playground 를 고쳤으면 커밋 전에 `pnpm --filter playground run build` (frontend/ 에서)를 돌려 오류가 없는지 확인한 뒤에만 커밋한다** — `beta` 브랜치에 들어가면 바로 배포되는 유일한 앱이다(`playground-beta.yaml`). PR 에서는 `frontend-PR-CI` 가 빌드하지만 `beta` 에 직접 푸시하면 그 게이트를 안 거친다.
  `01-planning/stories/**` 또는 `playground/**/spec.ts` 를 건드렸으면 `pnpm --filter playground export-specs --check` 도 통과해야 한다.
  프론트 화면·부품을 고쳤으면 레포 루트에서 `node scripts/check-component-drift.mjs` 도 통과시킨다 — `@studyclub/ui` 와 같은 이름의 부품 사본,
  ui 부품이 있는데 직접 쓴 HTML 폼 요소(`<input>` · `<select>` · `<textarea>`)와 `<button>`, 버튼처럼 꾸민 링크(→ `ButtonLink`), 손으로 짠 말풍선(→ `HelpPopover`),
  스토리가 없거나 playground `/components` 카탈로그에 없는 ui 부품, 토큰을 건너뛴 값(Tailwind 기본 팔레트 색, `#hex` 색 코드, `text-[13px]` 같은 글자 크기)이 기준선보다 늘면 실패한다.
  일부러 둔 예외는 여는 태그 안에 `// ui-native: 이유` 를 단다(표시 없는 날 요소의 기준선은 0).
  부품 모양은 `packages/ui` 에서만 고친다. PR 에서는 `design-drift` CI 가 같은 검사를 돌린다.
- **스펙 먼저** — 새 API 는 `specs/{도메인}/spec.md` 를 먼저 쓴다. 가이드: [`docs/backend-development-guide/spec-driven-development.md`](docs/backend-development-guide/spec-driven-development.md)
- **Story PRD** — 화면 기획은 `01-planning/stories/{story-name}/PRD.md` 에만 만든다. `specs/` 안이나 레포 밖에 두지 않는다. 인덱스: [`01-planning/_registry/stories.md`](01-planning/_registry/stories.md). **`§2 화면명세` 안에 `spec.ts` `scope` 마다 `<!-- spec:start {scope} -->` / `<!-- spec:end {scope} -->` 마커를 넣고 `pnpm --filter playground export-specs` 로 내용을 채운다** — 마커 없이 PR 을 올리면 playground CI 가 막는다
- **기획은 `stories.md` 한 줄에서 출발한다** — 개발 전에 이 순서로 읽는다. 행의 링크를 따라가면 된다.
  1. [`stories.md`](01-planning/_registry/stories.md) 에서 Story(`ST-###`) 행을 찾는다
  2. **PRD** — 무엇을 만들고 언제 완료인지. 걸린 `POL-####` 은 여러 화면에 걸친 규칙
  3. **프로토** — 어떻게 생겼는지 (playground)
  4. **Spec** — API 경로·요청·응답·판정 필드. 경로·필드가 PRD 와 다르면 **스펙이 정본**이다
  5. [`docs/share/`](docs/share/README.md) — 목록의 **반영** 칸이 `됨`·`해당 없음` 이 아닌 같은 도메인 건. 문서에 아직 안 들어간 결정이다
  - PRD 머리의 **`관련 결정:`** 줄이 그 화면에 걸린 share 결정이다. share 를 PRD 에 반영할 때 이 줄에 링크를 단다 — [share README §반영](docs/share/README.md#반영--결정이-기획-문서에-들어갔나)
  - **무엇이 이미 있고 무엇을 만들지**는 PRD §3 「개발 범위」 표에 있다. 스펙 상태나 PRD 를 고쳤으면 `node scripts/check-dev-scope.mjs` 로 코드와 어긋나지 않았는지 본다
- **메일을 새로 만들거나 고치면 [`docs/mail-templates/README.md`](docs/mail-templates/README.md) 를 따른다** — 제목은 `[StudyClub] 무엇`, 본문 시안은 [`frontend/apps/playground/src/proto/mail/templates/`](frontend/apps/playground/src/proto/mail/templates/) 에 두고 가입메일(`user-registered-email.html`)을 복사해 시작한다 — playground `/proto/console/notifications/templates` 의 추가·수정 팝업에서 본문 편집과 미리보기를 오가며 확인한다. 문구 정본은 DB 라 반영은 `V{n}` 마이그레이션(stage 는 Flyway off — 손으로 한 번)
- **팀에 물을 것·정해진 것은 `docs/share/` 에** — 팀원의 결정·답변이 필요하거나, 정해져서 팀이 알아야 하는 것은
  `docs/share/YYYY-MM-DD-<주제>.md` 한 건으로 남기고 [`docs/share/README.md`](docs/share/README.md) 목록에 한 줄 추가한다.
  목록의 공유 칸은 **`공유전`** 으로 둔다 — 팀에는 모아서 한 번에 알리고 그때 `공유됨 (MM-DD)` 로 바꾼다 ([§공유](docs/share/README.md#공유--모아서-한-번에)).
  PR 설명이나 코드 주석에만 있으면 머지되는 순간 안 읽힌다. 규칙이 굳으면 `docs/` 로 올린다.
  **쓸 때는 그 작업을 안 한 사람이 읽는다고 가정한다** — 맨 앞에 「미리 알아야 할 것」으로 용어·배경을
  풀고, 약어는 처음 나올 때 설명하고, 비유를 하나 넣는다. 기획자·디자이너·이번 주 합류자가 읽고
  "무슨 일이 왜 정해졌는지" 말할 수 있어야 한다. 규칙 전문은 [`docs/share/README.md`](docs/share/README.md) §쓰는 법.
- **관객으로 경로를 가른다** — 백오피스가 부르는 API 는 `/api/admin` 아래, 파일은 `Admin*`.
  같은 일을 사용자 사이트에서도 하면 **사이트용 엔드포인트를 따로** 만든다 (권한 판정이 다르다).
  [`docs/backend-development-guide/api/endpoint-convention.md`](docs/backend-development-guide/api/endpoint-convention.md)
- **판정은 서버가 내려준다** — 모집 중인지 · 정원이 찼는지 · 출석률 · 할 수 있는지(`can*`)처럼
  정책으로 나오는 결론은 **엔티티 메서드 하나**가 계산하고 응답 필드로 준다. 프론트는 그 값을 그린다 —
  날짜·인원 같은 재료로 다시 계산하지 않는다. 같은 판정을 쓰는 엔드포인트(사이트용·`/api/admin`·목록·상세)는
  같은 메서드에 **같은 쿼리로 센 재료**를 넘긴다. 화면에 필요한 판정이 응답에 없으면 프론트에서 만들지 말고
  기획에 스펙 필드 추가를 요청한다. [`docs/backend-development-guide/api/endpoint-convention.md` §판정은 서버가 내려준다](docs/backend-development-guide/api/endpoint-convention.md#판정은-서버가-내려준다)
- **개발이 끝나면 스테이지까지 올린다** — PR 이 머지됐다고 끝이 아니다. `develop` 에 합쳐져야
  스테이지(`backend-develop` · `core-front-develop` · `back-office-front-develop`)가 배포되고,
  그때 처음 **기획·디자인이 눈으로 본다.** 내 브랜치에만 있으면 아무도 못 본 기능이다.
  에이전트는 작업을 마칠 때 **"`develop` 에 병합해서 스테이지에 올릴까요?" 를 먼저 묻는다** —
  시키기를 기다리지 않는다. 확인 주소는 `stage.studyclub.life`.
- **PUBLIC 레포** — 위 민감정보 금지 규칙 최우선.
- 외부 라이브러리 임의 추가 금지 — 합의 필수.
- 개발 모드·playground 의 목 데이터는 `frontend/packages/mock` 에 있다. 데이터 수정: 스터디는 `src/data/studies/` (`recruiting.ts`, `ongoing.ts`, `closed-*.ts`), 크루는 `src/data/crew.ts`, 커뮤니티·행사·공지는 `src/data/community.ts`. 실 API 교체 지점은 `// TODO(api)` 주석.
- 머지 승인: `main` 은 CODEOWNERS(@titaniper) 승인 후에만 머지한다 (외부 기여자 포함). `beta` · `develop` 은 소유자 머지를 허용한다.
- CI: 프론트=`.github/workflows/{core,back-office}-front-*` (context `frontend/`), 백엔드=`backend-*`.
  **playground 만 `beta` 브랜치에서 배포된다** (`playground-beta.yaml`) — 프로토타입이라 main 을 기다리지 않는다.
  `backend-PR-CI` 는 PR 마다 `./gradlew check` 를 돌린다 — 컴파일 실패·포맷 위반이 머지되는 걸 막는 게이트.
  `frontend-PR-CI` 는 `frontend/**`(playground 포함)·`01-planning/stories/**` 를 고친 PR 마다 모든 워크스페이스의 lint·typecheck, vitest·playground 규칙 검사,
  playground 빌드·`export-specs --check`, Storybook 빌드를 돌린다. 결과는 `frontend-check` 하나로 모인다. 디자인 이탈 검사는 `design-drift`.
  로컬 Node 가 25 이상이면 내장 `localStorage` 가 jsdom 을 가려 vitest 가 깨진다 — CI 와 같은 Node 22 를 쓰거나 `NODE_OPTIONS=--no-experimental-webstorage` 로 돌린다.
  `backend-migration-check` 는 PR 마다 빈 MySQL 에 마이그레이션을 적용해 본다 — 여기서 깨지면 `V*.sql` 을 고친다.
- **디스코드 봇의 `CREATE TABLE` 을 고치면 같은 커밋에서 `discord/.prober/map/schema.json` 도 다시 뽑는다** —
  `cd discord && python -m tests.test_prober_schema > .prober/map/schema.json`. 봇은 백엔드 MySQL 과 별개로 SQLite 테이블을 쓰고,
  Prober(DB 구조 지도)는 이 파일을 그대로 읽는다(`prober-map`). 파일이 실제 테이블과 다르면 `discord-PR-CI` 의 pytest 가 막는다.
- **`.prober/map/` 는 Prober 지도의 위층이다** — `concepts.json` 은 테이블을 개념 묶음으로 나누고 이름으로 못 찾는 관계(`CREATED_BY` → ACCOUNT, 디스코드 snowflake 등)를 적는다.
  `flows/*.json` 은 흐름 하나의 단계 순서(테이블 · op · 이벤트 · 시스템 밖). 테이블을 추가·삭제·이름 변경했거나 스펙의 처리 순서를 바꿨으면 같은 PR 에서 고친다.
  `prober-map` CI 가 스펙·`docs/erd`·`docs/flows` 와 함께 올리고, DB 구조에 없는 테이블을 가리키면 경고를 찍는다.

---

## 개발 가이드

### 공통

- **기존 API 를 먼저 활용한다.** 새 엔드포인트를 만들기 전에 기존 것으로 해결 가능한지 확인.
  → 상세: [`docs/common-guide.md`](docs/common-guide.md)

### Backend (Spring Boot)

코드를 작성·수정할 때 아래 가이드를 상황에 맞게 참고한다.

> **아무 코드나 쓰기 전에 [`docs/backend-development-guide/ddd-guide.md`](docs/backend-development-guide/ddd-guide.md) 를 먼저 읽는다.**
> 애그리거트를 어디에 긋고 로직을 어디에 두는지가 거기 있다. 새 기능은 그 문서의
> [새 기능 추가 절차](docs/backend-development-guide/ddd-guide.md#새-기능-추가-절차) 순서를 따른다.

| 상황 | 참고 문서 |
|------|----------|
| **설계 — 애그리거트·엔티티·값 객체·레이어** | [`docs/backend-development-guide/ddd-guide.md`](docs/backend-development-guide/ddd-guide.md) |
| 모듈 구조·패키지 규약 | [`docs/backend-development-guide/module-structure.md`](docs/backend-development-guide/module-structure.md) |
| API 엔드포인트 추가·수정 | [`docs/backend-development-guide/api/endpoint-convention.md`](docs/backend-development-guide/api/endpoint-convention.md) |
| **스펙 주도 개발 — 코드 전에 스펙** | [`docs/backend-development-guide/spec-driven-development.md`](docs/backend-development-guide/spec-driven-development.md) |
| 인증·JWT·OAuth | [`docs/backend-development-guide/auth-guide.md`](docs/backend-development-guide/auth-guide.md) |
| 보안·개인정보 마스킹 | [`docs/backend-development-guide/security-guide.md`](docs/backend-development-guide/security-guide.md) |
| OOP·캡슐화·DTO 변환 | [`docs/backend-development-guide/oop-guide.md`](docs/backend-development-guide/oop-guide.md) |
| 네이밍·주석 규약 | [`docs/backend-development-guide/code-style-guide.md`](docs/backend-development-guide/code-style-guide.md) |
| 테스트 코드 작성 | [`docs/backend-development-guide/testing-guide.md`](docs/backend-development-guide/testing-guide.md) |
| 입력 검증 (`@Valid`) | [`docs/backend-development-guide/validation-guide.md`](docs/backend-development-guide/validation-guide.md) |
| 예외 처리 | [`docs/backend-development-guide/exception-handling-guide.md`](docs/backend-development-guide/exception-handling-guide.md) |
| 로깅 | [`docs/backend-development-guide/logging-guide.md`](docs/backend-development-guide/logging-guide.md) |
| JPA·BaseEntity·N+1·트랜잭션 | [`docs/backend-development-guide/jpa-guide.md`](docs/backend-development-guide/jpa-guide.md) |
| 스키마 변경·마이그레이션·테이블 이름·외래키 | [`docs/backend-development-guide/database-guide.md`](docs/backend-development-guide/database-guide.md) |
| 데이터 모델 — 테이블·컬럼·상태값·전이 (ERD) | [`docs/erd/README.md`](docs/erd/README.md) — 테이블당 md 1개, 변경은 PR |

#### BE 핵심 요약

1. **DDD 먼저** — 애그리거트를 정하고 규칙을 엔티티에 둔다. 서비스는 조립만 한다
2. **엔티티는 `BaseEntity` 상속** — `createdAt`/`updatedAt` 을 손으로 채우지 않는다
3. **테이블·컬럼 이름은 대문자 snake_case**(`ACCOUNT`, `ACCOUNT_ID`), 테이블은 단수형
4. **스키마를 만드는 주체는 환경마다 하나** — prod·로컬은 Flyway(`validate`), **stage 는
   Hibernate(`update`, Flyway off)**. 둘 다 켜면 나중에 `Duplicate column` 으로 죽는다.
   엔티티를 바꿨으면 같은 PR 에 `V{n}__*.sql` — 검증은 `backend-migration-check` CI 가 한다
5. **외래키는 애그리거트 안에만** — 애그리거트 사이는 ID 참조 + 인덱스
6. **에러 응답은 `{errorCode, errorMessage}` 하나뿐** — 성공 응답에는 래퍼(`success`)가 없다.
   `BusinessException(ErrorCode.X, "...")` 로 던지면 `GlobalExceptionHandler` 가 변환한다
7. **PII 마스킹** — 응답과 로그에 개인정보 평문 노출 금지
8. **캡슐화** — 엔티티 상태 변경은 의미 있는 메서드로. setter 금지
9. **테스트를 같이 낸다** — 통합은 성공 1건 + 실패 코어(401/400/403/404), 단위는 규칙의 세부까지.
   `@DisplayName` 은 한글로
10. **기존 API 활용** — 새 엔드포인트 전에 기존 것 확장으로 해결 가능한지 먼저 확인
11. **판정은 응답에 싣는다** — 상태·가능 여부·비율은 엔티티 메서드로 계산해 필드로 준다. 같은 판정은 모든 엔드포인트가 같은 메서드·같은 재료 쿼리로

### Frontend (Next.js)

| 상황 | 참고 문서 |
|------|----------|
| 프로젝트 구조·Turbo·Mock | [`docs/frontend-development-guide/project-structure.md`](docs/frontend-development-guide/project-structure.md) |
| 디자인 시스템·토큰·정본 CSS | [`frontend/packages/design/docs/design-system.md`](frontend/packages/design/docs/design-system.md) |
| 컴포넌트 작성 패턴 & UI 라이브러리 | [`docs/frontend-development-guide/component-guide.md`](docs/frontend-development-guide/component-guide.md) |
| Storybook 컴포넌트 개발 가이드 | [`docs/frontend-development-guide/storybook-guide.md`](docs/frontend-development-guide/storybook-guide.md) |
| 인증 흐름 (OAuth·BFF) | [`docs/frontend-development-guide/auth-flow.md`](docs/frontend-development-guide/auth-flow.md) |
| 관심사 분리 | [`docs/frontend-development-guide/separation-of-concerns.md`](docs/frontend-development-guide/separation-of-concerns.md) |
| API 연동·에러/로딩 처리 | [`docs/frontend-development-guide/api-integration.md`](docs/frontend-development-guide/api-integration.md) |
| **화면 문구·표기 (줄표 금지 등)** | [`docs/frontend-development-guide/ui-copy.md`](docs/frontend-development-guide/ui-copy.md) |
| **화면 변경 근거 — 수정 전·후 캡처와 PR 첨부** | [`docs/frontend-development-guide/screen-evidence.md`](docs/frontend-development-guide/screen-evidence.md) |
| **화면 콘텐츠 폭 (PAGE·READ·FORM·DETAIL)** | [`docs/frontend-development-guide/layout.md`](docs/frontend-development-guide/layout.md) |
| **테스트 — 재현 먼저 · 화면 규칙은 화면으로 · 명령** | [`docs/frontend-development-guide/testing-guide.md`](docs/frontend-development-guide/testing-guide.md) |

#### FE 핵심 요약

1. **관심사 분리** — 페이지(조립) / features(기능 API·규칙·화면) / lib(앱 공통 기반) / packages(앱 간 공유) 역할 구분
2. **API 레이어** — `features/<기능>/repository.ts`에 HTTP 요청을, `queries.ts`에 React Query 훅을 둔다. 전송은 앱의 `lib/http.ts`를 사용하고 응답 Zod 스키마를 필수로 전달한다. 입력 폼은 기능별 스키마와 RHF `zodResolver`를 연결한다
3. **Server Component 기본** — `'use client'` 는 인터랙션 필요한 말단에만
4. **Mock 교체** — `// TODO(api)` 검색 → mock import 를 API 함수 호출로 교체
5. **판정을 다시 하지 않는다** — `recruitStatus` 같은 응답 필드를 그린다. 날짜·숫자로 재계산 금지, 없으면 기획에 스펙 필드 추가를 요청 ([api-integration §판정](docs/frontend-development-guide/api-integration.md#판정을-다시-하지-않는다))
6. **화면 문구에 줄표(em dash·en dash)를 쓰지 않는다**: 쌍점·쉼표·문장 나누기로. 대문자 자간 라벨(`LIFESTYLE`) 대신 칩과 같은 한글 이름. PR 전에 자기검사 0건 ([ui-copy](docs/frontend-development-guide/ui-copy.md))
7. **폭은 네 가지 중에서만**: 바깥은 언제나 `PAGE`(max-w-6xl), 글은 `READ`, 폼은 `FORM`, 상세는 2단 `DETAIL_GRID`. 상수는 `src/lib/layout.ts` ([layout](docs/frontend-development-guide/layout.md))
8. **부품은 `@studyclub/ui` 먼저**: 입력칸·선택·체크박스·버튼·토글·탭·버튼 모양 링크(`ButtonLink`)·도움말 말풍선(`HelpPopover`)은 `packages/ui/src/index.ts` 에 있는 부품을 쓴다. 모양이 안 맞으면 ui 부품에 props 를 더하고, 없는 부품은 `pnpm --filter @studyclub/ui new-component {Name}` 으로 스토리 · `/components` 카탈로그 칸과 함께 만들어 쓴다. 부품을 만들거나 고치기 전에 [`design-system.md`](frontend/packages/design/docs/design-system.md) §9 와 토큰(§2~§7)을 읽고 맞추며, §9 에 없는 부품은 같은 PR 에서 §9 에 스펙을 추가한다. 앱·`proto/` 에 새로 짜지 않는다. 카드 전체가 누르는 곳 같은 예외는 여는 태그 안에 `// ui-native: 이유` 를 단다 ([component-guide §공용 UI](docs/frontend-development-guide/component-guide.md#공용-ui--studyclubui-먼저))

---

## 도메인 이벤트 · 운영자 알림 (ops alerts)

사실이 생기면 도메인 이벤트를 발행하고, 부수효과(ops 알림·메일·외부 연동)는 구독자로 붙인다. 서비스 메서드에서 부수효과를 직접 부르지 않는다. 운영자가 초반에 알아야 할 이벤트는 OpsAlertListener 가 구독한다.

운영자가 초반에 알아야 할 이벤트(가입·신청·승인·실패)는 ops 알림으로 보낸다. 새 기능을 만들면 ops 이벤트가 필요한지 판단하고 spec 표에 추가한다. 알림은 등급(INFO·WARN·ERROR)을 달아 `OpsAlertNotifier.send(level, …)` 하나로 보내고, 목적지는 env 가 정한다(specs/ops-alerts §등급과 목적지). 코드에 환경 분기를 두지 않는다.

- 이벤트 규칙·목록: [specs/domain-events/spec.md](./specs/domain-events/spec.md)
- ops 알림 계약·표: [specs/ops-alerts/spec.md](./specs/ops-alerts/spec.md)
- 구독자는 발행하는 서비스와 다른 빈에 둔다 (같은 빈이면 `@Async` 가 무시된다)
- 이메일은 `maskEmail` 로 가리고, 토큰·비밀번호·전화번호는 싣지 않는다

## 이미지 업로드

이미지가 필요한 기능은 새로 만들지 않고 공용 길을 쓴다 — 먼저 올려 `fileId` 를 받고, 기능 저장 API 가 그 번호로 연결한다.
프론트는 `@studyclub/ui` 의 `useImageUpload`, 백엔드는 `UploadService.attach` · `markDeletingByUrl` · `deleteAfterCommit`.
기능 API 는 이미지 주소 문자열을 받지 않는다. 로컬은 키 없이 로컬 저장소로 돈다.

- 붙이는 법(새 용도 추가·교체·로컬 설정): [docs/flows/image-upload.md](./docs/flows/image-upload.md)
- 계약: [specs/profile-image/spec.md](./specs/profile-image/spec.md)


## 관련

- 승격 원본(도그푸딩): 내부 레포의 bakg 앱
- 에픽: 내부 이슈 트래커의 `studyclub-plusplus-service-setup`
- 도메인: studyclub.life / stage / api / back-office / back-office-stage

<!-- repo-kit:start -->
## 무엇을 어디에 쓰나 (repo-kit)

| 이런 일이 생기면 | 여기에 |
|---|---|
| 팀이 알아야 할 결정 · 팀에 물을 것 | `docs/share/YYYY-MM-DD-<주제>.md` (그 PR 안에서) |
| 굳은 결정 | `docs/adr/NNNN-<주제>.md` |
| prod 사고를 고쳤다 | `docs/incidents/YYYY-MM-DD-<요약>.md` (72시간 안) |
| 같은 운영 작업 · 고객 문의를 두 번째 한다 | `.agents/tasks/ops/` · `.agents/tasks/cs/` |
| 일을 끝냈다 | `docs/roadmap/tasks.md` 완료일 |
| 화면이 바뀌었다 | PR 「화면 변경 근거」에 캡처 — 월말 `docs/releases/<YYYY-MM>/` 가 모아 간다 |

일 시작 전 [`.agents/onboarding.md`](.agents/onboarding.md) 를 읽는다. 결정·사고·두 번째 운영 작업을 만나면 **같은 PR 에 넣을지 먼저 묻는다.**
<!-- repo-kit:end -->
