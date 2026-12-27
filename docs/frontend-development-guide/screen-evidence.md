# 화면 변경 근거 (수정 전·후 캡처)

화면이 바뀌는 PR 은 본문 「화면 변경 근거」 절에 수정 전과 수정 후를 반드시 나란히 싣는다. 리뷰어가 앱을 띄우지 않고 차이를 보기 위해서다.

대상은 이 변경으로 보이는 것이 달라지는 모든 화면이다 (core-front · back-office-front · playground · 메일 본문). 백엔드나 `packages/` 만 고쳐도 화면이 달라지면 대상이다.

## 순서

1. **그 PR 에서 화면을 처음 고치기 전에** 대상 화면과 상태를 정하고 `.workspace/screens/before/` 에 캡처한다
2. 작업한다
3. PR 올리기 전에 같은 화면을 같은 조건으로 `.workspace/screens/after/` 에 **같은 파일 이름**으로 캡처한다
4. 열어서 본 뒤 `gh --attach` 로 PR 본문에 첨부한다

`.workspace/` 는 git 이 무시한다. 새 PR 의 작업을 시작할 때 `.workspace/screens/` 에 지난 PR 의 파일이 있으면 지운다.

## 같은 PR 을 더 고칠 때

**수정 전은 화면마다 한 번만 찍고 보존한다.** 리뷰 반영 · 추가 수정에서는 수정 후만 새로 찍어 바꾼다.

- 이미 수정 전이 있는 화면: `before/` 파일과 PR 본문의 수정 전 첨부를 다시 찍지도 덮어쓰지도 않는다
- 이 PR 에서 새로 고치게 된 화면: 그 화면을 고치기 전에 수정 전을 그때 한 번 찍어 더한다
- `before/` 파일이 없어도(다른 워크트리 · 세션) PR 본문에 수정 전이 첨부돼 있으면 그대로 둔다

## 촬영 조건

수정 전과 후는 아래가 모두 같아야 한다.

- **뷰포트**: 데스크톱 1280×900, 모바일 390×844. 모바일 배치가 바뀌면 둘 다 찍는다
- **데이터**: 같은 mock 시나리오 또는 같은 로컬 시드
- **역할**: 비로그인 · 크루 · 네비게이터 · 캡틴 중 같은 것
- **상태**: 같은 탭 · 필터 · 창 · 언어

## 개인정보 (PUBLIC 레포)

첨부한 이미지는 누구나 볼 수 있고, 올린 뒤에는 지워졌다고 보장할 수 없다.

- mock · 로컬 시드 데이터와 예시 계정(`example.com`)으로만 찍는다. stage · prod 화면은 첨부하지 않는다
- 실제 이름 · 메일 · 전화번호 · 토큰 · 키가 보이면 올리지 않는다. 주소창, 개발 도구, 알림, 다른 탭도 화면에 들어가지 않게 한다
- 올리기 **전에** 파일을 하나씩 열어 본다. 빈 화면 · 로딩 중 · 오류 창이면 다시 찍는다

## 찍는 법

### playground

[`capture-screens`](../../frontend/apps/playground/scripts/capture-screens.mjs) 를 쓴다. 뷰포트 · 역할 · 누를 것이 `shots.json` 에 남아 같은 조건으로 다시 찍힌다. 필요한 상태가 목록에 없으면 수정 전 캡처 전에 목록에 추가한다.

```bash
# frontend/ 에서. 고치기 전
pnpm --filter playground capture-screens 01-planning/stories/{story}/screens/shots.json
mkdir -p ../.workspace/screens/before
cp ../01-planning/stories/{story}/screens/{name}.png ../.workspace/screens/before/
git restore ../01-planning/stories/{story}/screens/*.png
```

고친 뒤에도 같은 명령으로 찍어 `after/` 로 복사한다. 더 고칠 때는 새로 고치게 된 화면만 `before/` 에 복사한다. `screens/` 의 PNG 를 커밋하는 것은 [`/prototype`](../../.claude/skills/prototype/SKILL.md) 의 프로토 PR 뿐이다.

### core-front · back-office-front

```bash
# frontend/ 에서
pnpm run dev:core-front                                          # http://localhost:4700 (next dev 는 항상 mock)
NEXT_PUBLIC_API_MOCKING=enabled pnpm run dev:back-office-front   # http://localhost:4701
```

브라우저 자동화 도구나 개발자 도구의 기기 크기 지정으로 위 뷰포트를 맞춰 찍는다. mock 으로 안 나오는 변경(서버 판정 · 저장 결과)은 로컬 백엔드와 시드 데이터로 찍는다.

### 수정 전 캡처를 놓쳤을 때

`beta` 와의 분기점을 다른 워크트리에 꺼내 거기서 찍는다. 작업 중인 파일은 건드리지 않는다.

```bash
git fetch origin beta
git worktree add --detach ../before-shot "$(git merge-base origin/beta HEAD)"
# ../before-shot/frontend 에서 pnpm install 후 앱을 띄워 찍는다
git worktree remove ../before-shot
```

## PR 에 첨부

`gh` **2.99.0 이상**의 `--attach` 를 쓴다 ([릴리스 노트](https://github.com/cli/cli/releases/tag/v2.99.0) · [GitHub 안내](https://github.blog/changelog/2026-09-01-github-cli-media-in-issues-pull-requests-and-comments/)). 이미지는 GitHub 첨부 저장소에 올라가므로 브랜치에 커밋하지 않고, 머지 뒤 브랜치를 지워도 깨지지 않는다. 버전이 낮으면 `winget upgrade --id GitHub.cli` (macOS 는 `brew upgrade gh`).

`.workspace/screens/body.md` 에 PR 본문 전체를 쓰고, 이미지는 그 파일 기준 상대 경로로 적는다.

```markdown
## 화면 변경 근거

촬영 조건: 1280×900 · mock · 캡틴

| 화면 | 수정 전 | 수정 후 |
|---|---|---|
| 스터디 목록 | ![수정 전](before/study-list.png) | ![수정 후](after/study-list.png) |
```

```bash
cd .workspace/screens
gh pr create --base beta --title "{제목}" --body-file body.md \
  --attach before/study-list.png --attach after/study-list.png

# 이미 올린 PR
gh pr edit {번호} --body-file body.md --attach before/study-list.png --attach after/study-list.png
```

더 고친 뒤에는 수정 후만 바꾼다. 읽어 온 본문에서 수정 후의 첨부 주소만 `after/{name}.png` 로 고치고, 그 파일만 `--attach` 한다. 수정 전의 첨부 주소는 그대로 둔다.

```bash
# .workspace/screens 에서
gh pr view {번호} --json body -q .body > body.md
# body.md 의 수정 후 주소를 after/study-list.png 로 고친 뒤
gh pr edit {번호} --body-file body.md --attach after/study-list.png
```

- 본문에 적은 경로가 첨부 주소(`https://github.com/user-attachments/assets/…`)로 바뀐다. 파일마다 `--attach` 를 하나씩 준다
- 명령이 0 이 아닌 코드로 끝나면 일부만 올라간 것이다. PR 본문을 확인하고 다시 올린다
- `--body-file` 은 본문을 통째로 바꾼다. 나중에 본문을 고칠 때는 `gh pr view {번호} --json body -q .body` 로 읽어 고쳐야 첨부 주소가 남는다
- 올린 뒤 PR 페이지를 열어 이미지가 보이는지 확인한다

## 화면이 없거나 한쪽만 있을 때

「화면 변경 근거」 절은 지우지 않는다.

| 경우 | 적는 법 |
|---|---|
| 보이는 것이 안 바뀜 (문서 · 설정 · 리팩터 · 화면에 안 드러나는 백엔드) | `화면 변경 없음: {이유}` 한 줄 |
| 신규 화면 · 신규 상태 | 수정 전 칸에 `없음 (신규 화면)` |
| 화면 삭제 | 수정 후 칸에 `없음 (삭제)` |
