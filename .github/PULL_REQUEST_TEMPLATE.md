## 요약

<!-- 이 PR 이 무엇을 왜 하는지 1-3줄 -->

## 변경 사항

- 

## 화면 변경 근거

<!-- 방법: docs/frontend-development-guide/screen-evidence.md · mock/시드 데이터만. 화면 변경이 없으면 표를 지우고 「화면 변경 없음: 이유」 -->
<!-- 수정 전은 화면마다 한 번만 찍는다. 이 PR 을 더 고치면 수정 후만 바꾼다 -->

촬영 조건: {뷰포트} · {데이터} · {역할}

| 화면 | 수정 전 | 수정 후 |
|---|---|---|
|  |  |  |

## 체크리스트

### Self Review

- [ ] 내 코드를 직접 리뷰했다 (`/self-review` 실행 또는 수동)
- [ ] 불필요한 `console.log` / `println` / 디버그 코드를 제거했다
- [ ] 변수·함수 이름이 의도를 명확히 드러낸다
- [ ] 에러 핸들링이 빠진 경로가 없다

### 테스트

- [ ] **Stage 에서 테스트했다** (stage 화면 캡처는 첨부하지 않는다)
- [ ] 단위/통합 테스트를 추가 또는 업데이트했다
- [ ] 기존 테스트가 깨지지 않는다 (`./gradlew test` / `pnpm test`)

### 보안 (PUBLIC 레포)

- [ ] 시크릿·토큰·API 키·PII 가 코드에 없다
- [ ] `.env` 파일이 커밋에 포함되지 않았다

### 기타

- [ ] 스키마 변경 시 `V{n}__*.sql` 마이그레이션을 같이 넣었다
- [ ] 관련 문서(ERD, 스펙)를 업데이트했다
- [ ] `01-planning/stories/**` 또는 `frontend/apps/playground/**/spec.ts` 를 건드렸다면 `pnpm --filter playground export-specs --check` 통과 확인
- [ ] playground 프로토 화면을 바꿨다면 `capture-screens` 로 찍은 캡처를 `01-planning/stories/{story}/screens/` 에 넣고 본문 「화면 변경 근거」 절에 붙였다
- [ ] 화면이 바뀌면 처음 고치기 전에 한 번 찍은 수정 전과, 같은 조건의 수정 후를 「화면 변경 근거」에 첨부했고 PR 페이지에서 보이는 것을 확인했다 (없으면 「화면 변경 없음: 이유」)
- [ ] 첨부한 캡처에 실사용자 개인정보 · 토큰이 없다 (mock · 시드 데이터만)

<!-- repo-kit:start -->
## 팀 공유
- [ ] 팀이 알아야 할 결정이 생겼다 → `docs/share/` 에 한 장 (없으면 지운다)
- [ ] prod 사고 수정이다 → `docs/incidents/` 에 한 장 (없으면 지운다)
<!-- repo-kit:end -->
