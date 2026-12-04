# AI 이미지 프롬프트 — 스터디·소개 페이지 아이콘

스터디 카테고리 이미지(`study-art/`)와 소개 페이지 역할·지역 이미지(`about-art/`)를 만든 프롬프트다.
새 카테고리나 이미지가 필요하면 **아래 고정 문장에 주제만 바꿔 끼워** 만든다. 그래야 기존 세트와 톤이 맞는다.

| 예시 | | | |
|---|---|---|---|
| ![AI·ML](../../frontend/apps/core-front/public/study-art/study-ai_ml.webp) | ![북클럽](../../frontend/apps/core-front/public/study-art/study-book_club.webp) | ![캡틴](../../frontend/apps/core-front/public/about-art/role-captain.webp) | ![한국](../../frontend/apps/core-front/public/about-art/region-kr.webp) |
| AI·ML | 북클럽 | 캡틴 | 한국 |

## 고정 문장 — `<주제>` 만 바꾼다

```
A single app feature icon: <주제>.
Style: soft 3D, matte porcelain material, gentle studio lighting, rounded friendly shapes,
primary color #4F46E5 with white and light gray accents.
Centered object, generous padding, no text, no letters, no numbers, no logos,
transparent background, no floor shadow.
```

- `#4F46E5` 는 브랜드 주색(인디고)이다. 다른 색을 섞지 않는다
- 나머지 문장은 고치지 않는다. 한 단어만 바꿔도 빛·질감이 달라져 세트에서 튄다

## `<주제>` 쓰는 법

- **사물 하나의 비유**로 쓴다. 예) 커리어 → `a briefcase with an upward arrow`
- 사람·장면·글자는 넣지 않는다. 글자는 깨져서 나온다
- 영어로 쓴다. 한국어로 쓰면 결과가 들쭉날쭉하다

## 지금 쓰고 있는 주제 — 결과 22장

| 결과 | 파일 | 쓰는 곳 | 비유 (`<주제>` 에 넣은 뜻) |
|---|---|---|---|
| <img src="../../frontend/apps/core-front/public/study-art/study-ai_ml.webp" width="64" alt="study-ai_ml"> | `study-ai_ml` | AI·ML | 작은 로봇 머리와 빛나는 신경망 노드 |
| <img src="../../frontend/apps/core-front/public/study-art/study-algorithm.webp" width="64" alt="study-algorithm"> | `study-algorithm` | 알고리즘(CS) | 가지 뻗은 트리 노드가 붙은 퍼즐 조각 |
| <img src="../../frontend/apps/core-front/public/study-art/study-data.webp" width="64" alt="study-data"> | `study-data` | 데이터 | 쌓인 데이터베이스 원통과 작은 막대그래프 |
| <img src="../../frontend/apps/core-front/public/study-art/study-software.webp" width="64" alt="study-software"> | `study-software` | 소프트웨어 개발 | 꺾쇠 괄호 기호가 떠 있는 코드 창 |
| <img src="../../frontend/apps/core-front/public/study-art/study-career.webp" width="64" alt="study-career"> | `study-career` | 커리어 | 위로 향한 화살표가 붙은 서류가방 |
| <img src="../../frontend/apps/core-front/public/study-art/study-book_club.webp" width="64" alt="study-book_club"> | `study-book_club` | 북클럽 | 책 더미 위에 펼친 책 |
| <img src="../../frontend/apps/core-front/public/study-art/study-language.webp" width="64" alt="study-language"> | `study-language` | 어학 | 지구본 앞에 겹친 말풍선 두 개 |
| <img src="../../frontend/apps/core-front/public/study-art/study-lifestyle.webp" width="64" alt="study-lifestyle"> | `study-lifestyle` | 라이프스타일 | 해 뜨는 머그컵 |
| <img src="../../frontend/apps/core-front/public/study-art/study-product.webp" width="64" alt="study-product"> | `study-product` | 기획·PM | 핀 꽂힌 메모 보드 |
| <img src="../../frontend/apps/core-front/public/study-art/study-business.webp" width="64" alt="study-business"> | `study-business` | 비즈니스 | 상승 그래프가 그려진 문서 |
| <img src="../../frontend/apps/core-front/public/study-art/study-other.webp" width="64" alt="study-other"> | `study-other` | 기타 | 전구 |
| <img src="../../frontend/apps/core-front/public/study-art/study-backend.webp" width="64" alt="study-backend"> | `study-backend` | (예전 분류) 백엔드 | 서버 랙 |
| <img src="../../frontend/apps/core-front/public/study-art/study-frontend.webp" width="64" alt="study-frontend"> | `study-frontend` | (예전 분류) 프론트엔드 | 레이아웃 블록이 있는 브라우저 창 |
| <img src="../../frontend/apps/core-front/public/study-art/study-mobile.webp" width="64" alt="study-mobile"> | `study-mobile` | (예전 분류) 모바일 | 스마트폰 |
| <img src="../../frontend/apps/core-front/public/study-art/study-design.webp" width="64" alt="study-design"> | `study-design` | (예전 분류) 디자인 | 붓과 팔레트 |
| <img src="../../frontend/apps/core-front/public/about-art/role-crew.webp" width="64" alt="role-crew"> | `role-crew` | 소개 · 크루 | 둥글게 모인 세 사람 피규어와 펼친 책 |
| <img src="../../frontend/apps/core-front/public/about-art/role-navigator.webp" width="64" alt="role-navigator"> | `role-navigator` | 소개 · 네비게이터 | 깃발을 꽂은 나침반 |
| <img src="../../frontend/apps/core-front/public/about-art/role-captain.webp" width="64" alt="role-captain"> | `role-captain` | 소개 · 캡틴 | 선장 모자와 작은 조타륜 |
| <img src="../../frontend/apps/core-front/public/about-art/region-us.webp" width="64" alt="region-us"> | `region-us` | 소개 · 미국(실리콘밸리) | 금문교 |
| <img src="../../frontend/apps/core-front/public/about-art/region-kr.webp" width="64" alt="region-kr"> | `region-kr` | 소개 · 한국 | 남산타워 |
| <img src="../../frontend/apps/core-front/public/about-art/region-ca.webp" width="64" alt="region-ca"> | `region-ca` | 소개 · 캐나다 | 단풍잎 |
| <img src="../../frontend/apps/core-front/public/about-art/region-eu.webp" width="64" alt="region-eu"> | `region-eu` | 소개 · 유럽 | 알프스 봉우리와 작은 샬레 |

## 만들고 나서 볼 것

- **한 장에 하나씩** 만든다. 여러 개를 한 장에 그려 자르면 크기·빛이 제각각이 된다
- 배경이 정말 투명한지 본다. 흰 배경이 깔려 나오면 다시 만든다
- 흰 바탕과 연회색 바탕에 **48px 로 줄여 놓고** 무엇인지 읽히는지 본다. 기존 이미지 옆에 두고 크기·빛 방향이 맞는지도 같이 본다
- 넣을 때는 256px webp 로 줄여 `frontend/apps/core-front/public/study-art/` 또는 `about-art/` 에 둔다. 파일 이름은 위 표의 규칙(`study-<분류>` · `role-<역할>` · `region-<지역>`)을 따른다

> 처음 세트는 OpenAI `gpt-image-1` (품질 medium, 투명 배경)으로 만들었다. 다른 이미지 모델로 만들어도 되지만, 세트 안에서는 한 모델만 쓴다.
