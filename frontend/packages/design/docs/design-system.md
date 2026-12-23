# 스터디클럽 디자인 시스템 v2.0

> 사회인 스터디클럽 플랫폼 · 사용자 사이트 + 운영자 콘솔 공용
> 톤: 친근·명료한 전문성 · Primary: Cobalt · Highlight: Tangerine · Light 전용
> 모든 본문·상태·인터랙션 컬러는 WCAG 2.2 대비비 검증 완료

---

## 📌 작업 요약

사회인 스터디클럽의 **사용자 사이트**와 **운영자 콘솔**이 하나의 토큰을 공유하도록 설계한 디자인 시스템입니다. 지금처럼 두 곳이 색을 따로 들고 있으면 시간이 지날수록 반드시 어긋나기 때문에, 이 문서의 핵심 원칙은 **"토큰은 한 파일(`tokens.css`)에만 있고, 모든 컴포넌트는 raw HEX가 아니라 semantic 토큰만 참조한다"** 입니다. 색을 바꿔야 할 때 한 파일만 고치면 두 앱이 함께 바뀝니다.

브랜드 방향은 "친근하지만 전문적"입니다. 신뢰를 주는 Cobalt(`--color-primary #5267D8`)를 중심축으로, Tangerine highlight는 알림과 제한적인 강조에만 사용합니다. 상태는 success/warning/danger/info/neutral 체계를 사용하며 highlight와 혼용하지 않습니다.

---

## 1. 브랜드 디렉션

### 1-1. 브랜드 퍼스널리티 (5)

| 형용사 | 의미 | 디자인 반영 |
|---|---|---|
| **신뢰할 수 있는 (Trustworthy)** | 내 출석·이력 데이터가 정확하다는 안심 | 절제된 채도, 명확한 대비, 일관된 상태 색 |
| **따뜻한 (Warm)** | 혼자가 아니라 함께 공부한다는 감각 | 부드러운 라운딩, 넉넉한 여백, tonal 강조색 |
| **명료한 (Clear)** | 지금 뭘 해야 하는지 바로 보임 | 뚜렷한 정보 위계, 1 화면 1 주요 액션 |
| **함께하는 (Communal)** | 스터디·역할·동료가 중심 | 역할/상태 색 시스템, 아바타·진행률 시각화 |
| **성장 지향 (Growth-oriented)** | 완주율·출석률이 곧 성취 | 진행률/달성 지표를 success 색으로 축하 |

### 1-2. 브랜드 보이스 (Do / Don't)

| 상황 | Do ✅ | Don't ❌ |
|---|---|---|
| 라벨·설명 | "모집 마감일" + 필요하면 「?」 도움말 | 칸 아래에 늘 펼친 문장형 안내 |
| 버튼/CTA | "스터디 신청하기", "출석 체크" | "제출", "확인" |
| 빈 상태 | "아직 신청한 스터디가 없어요. 둘러볼까요?" | "데이터가 없습니다" |
| 오류 | "정원이 방금 찼어요. 대기자로 신청할 수 있어요" | "Error: 요청 실패" |
| 운영진 콘솔 | 간결·사실 위주 ("출석률 82% · 12명 활동") | 사용자 사이트의 감성 카피를 콘솔에 그대로 복붙 |

> 사용자 사이트는 **친근한 반말톤에 가까운 존댓말(~해요체)**, 운영자 콘솔은 **간결한 정보 전달체(~함/~됨, 수치 우선)**. 같은 색·컴포넌트를 쓰되 카피 톤만 문맥에 맞춥니다.

### 1-3. 디자인 원칙 (5)

1. **모든 값은 토큰이다.** 컴포넌트 코드에 HEX·px 리터럴을 직접 쓰지 않는다. 색·간격·라운딩·그림자는 반드시 semantic 토큰을 참조한다. (두 앱 동기화의 전제)
2. **8pt 그리드를 지킨다.** 모든 spacing은 4px의 배수. 정렬이 눈에 보이지 않아도 시스템이 리듬을 만든다.
3. **위계는 크기가 아니라 대비로 만든다.** 폰트를 키우기 전에 weight·색(ink/secondary/muted)·여백으로 위계를 준다. 화면당 히어로 사이즈는 하나만.
4. **상태는 색 하나로 말하지 않는다.** 색 + 아이콘 + 텍스트를 함께 쓴다(색맹 대응). 모집중/출석/결석을 색만으로 구분하지 않는다.
5. **밀도는 앱마다 다르되, 색은 같다.** 콘솔은 더 촘촘하게(작은 라운딩·조밀한 행), 사이트는 더 여유롭게. 하지만 두 앱의 브랜드/상태 색은 100% 동일하다.

---

## 2. Color System

모든 색은 Tailwind v4의 `--color-*` 네임스페이스를 사용합니다. 컴포넌트는 단계값보다 역할 토큰을 우선하고, 기존 `primary-600` 같은 scale은 마이그레이션 호환용으로만 유지합니다.

### 2-1. Brand & Highlight

| Token | HEX | 용도 |
|---|---|---|
| `--color-primary` | `#5267D8` | 주요 CTA, 선택 상태, 진행률 |
| `--color-primary-hover` | `#485BCB` | Primary hover |
| `--color-primary-active` | `#4053BF` | Primary pressed |
| `--color-primary-dark` | `#344183` | 링크, 강조 배경, 진한 라벨 |
| `--color-primary-light` | `#E9ECFF` | 선택 영역과 보조 배경 |
| `--color-highlight` | `#FF805C` | 알림, 제한적인 강조, 아이콘 버튼 |
| `--color-highlight-hover` | `#EF704F` | Highlight hover |
| `--color-flash-bg` | highlight 32% | Flash 배경 (§9-8) |
| `--color-flash-glow` | highlight 60% | Flash 가장자리 빛 (§9-8) |

흰색 텍스트 대비는 Primary `4.89:1`, hover `5.78:1`, active `6.55:1`로 모두 AA를 통과합니다. Highlight 위에는 흰색 대신 `--color-on-highlight`(`#282A43`, `5.65:1`)를 사용합니다. 모집 중 chip은 highlight가 아니라 success를 사용합니다.

### 2-2. Text

| Token | HEX | 용도 |
|---|---|---|
| `--color-ink` | `#282A43` | 제목과 기본 본문 |
| `--color-text-secondary` | `#626476` | 설명과 helper text |
| `--color-text-muted` | `#6C6D7F` | 메타데이터, 타임스탬프, 보조 내비게이션 |
| `--color-text-placeholder` | `#717384` | placeholder. page-bg 위 `4.56:1` |
| `--color-text-tertiary` | `#9798A8` | 비정보성 장식·대비 면제 상태 전용 |

### 2-3. Border, Focus & Surface

| Token | HEX | 용도 |
|---|---|---|
| `--color-border` | `#E2E1E9` | 기본 경계, 구분선, 비선택 컨트롤 |
| `--color-border-strong` | `#8D90A3` | 선택된 input·control 경계 |
| `--color-button-secondary-border` | `#CBCFE5` | Secondary 버튼 기본 1px 경계 |
| `--color-border-interactive` | `#7A8BD8` | hover와 focus 경계 |
| `--color-focus-ring` | `#7183DA` | 키보드 focus 전용 3px ring |
| `--color-page-bg` | `#FBFCFF` | 페이지 기본 배경 |
| `--color-surface-raised` | `#FFFFFF` | 카드, popover, dialog |
| `--color-cloud` | `#F7F5FB` | 표 헤더와 보조 영역 |
| `--color-disabled-bg` | `#EFF0F5` | disabled 배경 |
| `--color-disabled-fg` | `#77798A` | disabled 전경 |

`border-strong`, `border-interactive`, `focus-ring`은 page-bg 위에서 각각 `3.08:1`, `3.14:1`, `3.43:1`입니다. Focus ring에는 primary-light를 사용하지 않습니다.

### 2-4. Semantic feedback

| 역할 | 배경 | 전경 | 도메인 |
|---|---|---|---|
| Success | `#E6F4EC` | `#357553` | 출석, 모집 중 |
| Warning | `#FFF1D8` | `#8A5D18` | 지각, 마감 임박 |
| Danger | `#FCE9E6` | `#A94740` | 결석, 오류 |
| Info | `#E4F0F5` | `#356F86` | 내비게이터, 조퇴 |
| Neutral | `#F0EFF4` | `#696A7C` | 미확인, 마감, 종료 |

### 2-5. 도메인 매핑 — 스터디 상태 / 역할 / 출석

색을 "빨강=나쁨"이 아니라 **도메인 의미**에 고정합니다. 반드시 색 + 텍스트(+아이콘/dot) 함께.

**모집/진행 상태 (Study Status)**

| 상태 | 배경 | 텍스트 | dot |
|---|---|---|---|
| 모집중 | success-bg | success-fg | success-fg |
| 마감임박 (정원 80%↑ or D-3) | warning-bg | warning-fg | warning-fg |
| 모집마감 | neutral-bg | neutral-fg | neutral-fg |
| 진행중 | info-bg | info-fg | info-fg |
| 진행중 · 추가 모집 | info-bg | info-fg | success-fg (모집중 dot) |
| 시작 예정 (모집 마감 · 시작 전) | neutral-bg | neutral-fg | neutral-fg |
| 종료 | neutral-bg | neutral-fg | neutral-fg |

진행 중에 추가 모집을 받으면 배지 바탕은 진행중(info) 그대로 두고 dot 만 모집중 색으로 바꾼다 — 새 톤을 만들지 않는다. 시작 예정은 신청을 받지 않으므로 모집마감과 같은 톤이다 (2026-12-11, ZAPP #147). 콘솔 상세 머리는 스터디 상태 배지와 모집 상태 배지를 나란히 두 개 보인다.

**역할 (Role)**

| 역할 | 스타일 | 배경 / 텍스트 |
|---|---|---|
| 캡틴 (운영진) | 브랜드 강조 | primary-light / primary-dark |
| 네비게이터 (스터디장) | 정보 강조 | info-bg / info-fg |
| 멤버 | 중립 | neutral-bg / neutral-fg |

**출석 상태 (Attendance)**

| 상태 | 배경 / 텍스트 | 아이콘 |
|---|---|---|
| 출석 | success-bg / success-fg | ● 체크 |
| 지각 | warning-bg / warning-fg | ◐ 시계 |
| 결석 | danger-bg / danger-fg | ○ 엑스 |
| 휴가(허가) | info-bg / info-fg | ✈ 비행기 |
| 미체크 | neutral-bg / neutral-fg | — 대시 |

**출석률 임계 색(텍스트/미터)**: ≥80% → success-fg, 60–79% → warning-fg, <60% → danger-fg.

### 2-6. 차트 카테고리 팔레트 (대시보드 분야별)

순서를 고정한 6색입니다. Semantic 색상을 데이터 카테고리 색으로 재사용하지 않으며, 색맹 대응을 위해 라벨을 병기합니다.

| 순서 | 이름 | HEX | 예시 매핑 |
|---|---|---|---|
| 1 | cobalt | `#5267D8` | 개발 |
| 2 | coral | `#D86645` | 어학 |
| 3 | green | `#3F8460` | 디자인 |
| 4 | amber | `#B1781B` | 자격증 |
| 5 | teal | `#397D8F` | 독서/교양 |
| 6 | violet | `#765AB5` | 기타 |

> 상태별 차트(모집중/진행중/마감)는 카테고리 팔레트가 아니라 **2-5의 상태 색**을 그대로 사용. 그리드선 border, 축 텍스트 text-muted(sm).

### 2-7. 히트 단계 (순차 — 많고 적음)

한 색상(primary)의 밝기 4단계 + 빈 칸입니다. 값이 클수록 진합니다. 카테고리 · 상태 색과 섞지 않고, 숫자를 툴팁 · 범례로 함께 보입니다(색만으로 읽히게 두지 않는다). 이웃 단계 ΔE(OKLab×100)는 색각 이상에서도 16 이상입니다.

| 토큰 | 값 | 쓰는 곳 |
|---|---|---|
| `--color-heat-0` | `cloud` | 0 — 빈 칸 |
| `--color-heat-1` | `primary-200` | 최대의 1/4 이하. 숫자는 `fg`(10.5:1) |
| `--color-heat-2` | `primary-400` | 1/2 이하. 숫자는 `fg`(5.8:1) |
| `--color-heat-3` | `primary-600` | 3/4 이하. 숫자는 `on-primary`(4.9:1) |
| `--color-heat-4` | `primary-900` | 최대. 숫자는 `on-primary`(9.4:1) |

---

## 3. Typography

### 3-1. Font Family

| 역할 | 폰트 | 비고 |
|---|---|---|
| Display / Body | **Pretendard Variable** (한글+라틴 통합) | 국내 IT 표준, 가변폰트 1개로 100~900 커버. 별도 영문 폰트 불필요 |
| 코드·토큰 값·식별자 | `font-mono` | JetBrains Mono → D2Coding → Pretendard Variable → Pretendard → 시스템 고정폭. Mono 웹폰트는 추가 로딩하지 않는다. |
| 날짜·비율·일반 수치 | Pretendard Variable + `tabular-nums` / `tnum` | 본문 서체를 유지하면서 숫자 폭을 정렬한다. |

**웹폰트 로딩 전략**
- 현재 세 앱의 루트 레이아웃에서 Pretendard Variable CDN stylesheet를 로딩한다.
- CSS family 첫 이름은 실제 로딩 이름인 `"Pretendard Variable"`을 유지한다.
- Mono는 기존 선언을 유지한다. 로컬 설치 여부에 따라 fallback이 적용된다.

### 3-2. 콘텐츠 역할 기반 타입 스케일

정본은 `typography.css`의 Tailwind `@utility`이다. 앱·공통 UI·proto가 함께 사용한다.
크기 대신 실제 콘텐츠 역할로 선택한다. 기존 `text-*` 토큰은 호환용이며 신규 코드에서는 사용하지 않는다.

| Token | px | line-height | letter-spacing | weight | 용도 |
|---|---|---|---|---|---|
| type-display-lg | 56 | 64px | −0.035em | 500 | 홈 히어로·캠페인 메시지 |
| type-display-sm | 44 | 52px | −0.03em | 500 | 상세 핵심 메시지 |
| type-headline-lg | 36 | 46px | −0.025em | 600 | 사용자 사이트 페이지 제목 |
| type-headline-md | 28 | 38px | −0.02em | 600 | 운영 콘솔 페이지 제목·주요 섹션 제목 |
| type-headline-sm | 24 | 34px | −0.015em | 600 | 작은 섹션 제목 |
| type-title-lg | 20 | 30px | −0.01em | 600 | 스터디 카드 제목·사용자 사이트 카드/패널 제목 |
| type-title-md | 18 | 27px | −0.005em | 600 | 행사 카드 제목·운영 콘솔 카드/섹션 제목·리스트 제목·강조 문장 |
| type-body-lg | 18 | 30px | 0 | 400 | 리드 문단·긴 소개 |
| type-body-md | 16 | 27px | 0 | 400 | 기본 본문·일반 폼 입력값/placeholder |
| type-body-sm | 14 | 22px | 0 | 400 | 보조 설명·테이블 내용·조밀한 Console 폼 입력값 |
| type-label-lg | 14 | 20px | 0 | 600 | md/lg 버튼·탭·필드 라벨·목록 필터 선택값·목록 검색 입력값/placeholder |
| type-label-sm | 12 | 18px | +0.005em | 500 | sm 버튼·배지·메타·타임스탬프·캡션 |

### 3-3. 적용 규칙

- Display Large는 모바일 36/44px, Small은 32/42px. 48rem 이상에서 위 데스크톱 값을 사용한다.
- Display 2줄은 편집 가이드다. 긴 제목을 강제로 잘라내지 않는다.
- 역할 클래스가 크기·굵기·행간·자간을 함께 소유한다. 이전 `text-*`, `font-*` 굵기, `leading-*`, `tracking-*`와 중복하지 않는다.
- 기본 굵기는 400/500/600. 본문 내부 `strong`/`b`는 600이며 700 이상은 쓰지 않는다.
- `font-mono`, `uppercase`, `capitalize`, `tabular-nums`는 역할과 독립적이다. 전환 과정에서 자동 추가하지 않는다. 한글 제목에는 대문자 효과·넓은 자간을 주지 않는다.
- 읽기 문단에 `type-prose`를 사용한다. 최대 65ch, 한국어는 최대 40ic로 제한한다. 짧은 라벨·테이블에는 적용하지 않는다.
- Console의 별도 기본 15px 예외는 제거한다. 조밀한 영역은 `type-body-sm`을 명시한다.
- 일반 폼의 입력값과 목록 탐색 컨트롤을 구분한다. 스터디 목록의 「시간대 전체」 선택값과 「스터디 검색」 placeholder/입력값은 `type-label-lg`다. 일반 폼의 이름·소개 입력에는 `type-body-md`를 사용한다.
- 운영 콘솔의 페이지 제목(유저·스터디·행사·알림·대시보드·상세)은 `type-headline-md`다. 상단 브랜드명·사이드바 라벨과 구분한다.
- 운영 콘솔 카드/섹션 제목(진행중 스터디·모집중 스터디·예정 행사·차트 제목)과 행사 카드 제목(예: 시스템 디자인 라이브 토크)은 `type-title-md`다. 스터디 카드 제목의 `type-title-lg`와 구분한다.
- 보조 텍스트도 기존 AA 색상 토큰을 유지한다. 메일 HTML과 OG 이미지의 독립 렌더링은 별도 관리한다.

---

## 4. Spacing (8pt Grid, 4px base)

| Token | px | | Token | px |
|---|---|---|---|---|
| space-0 | 0 | | space-6 | 24 |
| space-px | 1 | | space-8 | 32 |
| space-0.5 | 2 | | space-10 | 40 |
| space-1 | 4 | | space-12 | 48 |
| space-2 | 8 | | space-16 | 64 |
| space-3 | 12 | | space-20 | 80 |
| space-4 | 16 | | space-24 | 96 |
| space-5 | 20 | | space-32 | 128 |

**Component spacing (내부 패딩·요소 간격)**
- 뱃지: py 2 / px 8 · 아이콘-텍스트 gap 4
- 버튼 md: py 10 / px 16 · 아이콘-라벨 gap 8
- 입력 md: py 10 / px 14
- 카드 패딩: 20(콘솔) ~ 24(사이트)
- 폼 필드 간 세로 간격: 16 · 라벨-필드 gap 6
- 리스트 아이템 간격: 8~12

**Layout spacing (섹션·페이지)**
- 컨테이너 max-width: 1200(콘솔) / 1280(사이트) · 좌우 gutter 24(desktop) / 16(mobile)
- 섹션 세로 여백: 64~96(desktop) / 40~56(mobile)
- 카드 그리드 gap: 20~24
- 사이드바 폭(콘솔): 240~260

---

## 5. Border Radius

부드러운 인상을 위해 컨트롤은 8, 카드는 16으로 잡습니다(Toss 계열의 친근함). 콘솔은 밀도를 위해 컨트롤을 6~8로 낮춰도 되지만 **색은 절대 바꾸지 않습니다**.

| Token | px | | 컴포넌트 권장(semantic) |
|---|---|---|---|
| radius-none | 0 | | `--radius-control` (입력·셀렉트) = **8**, 버튼은 **8/9/10** |
| radius-xs | 2 | | `--radius-chip` (필터칩·태그) = 8 |
| radius-sm | 4 | | `--radius-card` = **16** |
| radius-md | 8 | | `--radius-modal` = 20 (모바일 바텀시트 상단 24) |
| radius-lg | 12 | | `--radius-pill` (상태뱃지·아바타그룹) = 9999 |
| radius-xl | 16 | | `--radius-avatar` = 9999 |
| radius-2xl | 24 | | 체크박스 = 4 / 스위치 트랙 = 9999 |
| radius-full | 9999 | | |

---

## 6. Elevation (Shadow)

기본 elevation에 더해 floating card에는 Cobalt 계열 tint를 사용합니다.

| Token | box-shadow | 용도 |
|---|---|---|
| shadow-none | `none` | flat 요소, 인풋 resting |
| shadow-xs | `0 1px 2px rgba(23,25,35,.06)` | 버튼, 인풋 hover, 작은 칩 |
| shadow-sm | `0 1px 2px rgba(23,25,35,.06), 0 2px 6px rgba(23,25,35,.08)` | 카드 resting |
| shadow-md | `0 2px 4px rgba(23,25,35,.06), 0 6px 16px rgba(23,25,35,.10)` | 카드 hover, 드롭다운 |
| shadow-lg | `0 4px 8px rgba(23,25,35,.06), 0 12px 28px rgba(23,25,35,.12)` | 팝오버, 중앙 모달 |
| shadow-xl | `0 8px 16px rgba(23,25,35,.08), 0 24px 56px rgba(23,25,35,.16)` | 다이얼로그, 커맨드 팔레트 |
| shadow-card | `0 16px 40px rgba(52,65,131,.14)` | floating card, raised surface |
| shadow-flash | `0 0 0 3px flash-bg, 0 0 12px 3px flash-glow` | Flash 전용. 엘리베이션이 아니다 |

**넘침 그늘**: `--color-scroll-shade` `rgba(23,25,35,.12)`. 가로로 넘친 표의 가려진 쪽 가장자리에 24px 폭으로 이 색에서 투명으로 번진다. 칸이 더 있다는 표시이며 엘리베이션이 아니다 — 끝까지 밀면 그 쪽 그늘은 사라진다(§9-7-2).

**포커스 링**: `--shadow-focus-ring: 0 0 0 3px var(--color-focus-ring)`. 키보드 포커스 전용이며 page-bg 위 `3.43:1`을 확보합니다. 기존 컴포넌트용 `--ring`은 이 토큰을 가리키는 호환 alias입니다.

---

## 7. Motion

| Duration | ms | 용도 |
|---|---|---|
| instant | 0 | 즉시 |
| fast | 150 | hover, 토글, 색 전환(micro) |
| base | 250 | 대부분의 전환, 드롭다운/툴팁 |
| slow | 400 | 모달·바텀시트·페이지 전환 |
| slower | 600 | 온보딩·완주 축하 등 큰 연출 |
| flash | 1200 | 다시 적힌 값을 한 번 알리는 반짝임(Flash, 9-8) |

| Easing | cubic-bezier | 용도 |
|---|---|---|
| ease-out | `(0.22, 1, 0.36, 1)` | 등장(기본). 요소가 나타날 때 |
| ease-in-out | `(0.65, 0, 0.35, 1)` | 상태 간 이동·리사이즈 |
| ease-in | `(0.4, 0, 1, 1)` | 퇴장. 요소가 사라질 때 |
| spring | `(0.34, 1.56, 0.64, 1)` | 토글·체크·완주 배지 등 살짝 튕기는 확인 |

> **접근성**: `@media (prefers-reduced-motion: reduce)` 에서 모든 duration → 0~1ms, transform 애니메이션 제거. 출석 체크 같은 필수 피드백은 애니메이션 없이도 색·아이콘으로 전달되어야 함.

---

## 8. Semantic 토큰 레이어 — 두 앱 동기화의 핵심

**문제**: 지금 사용자 사이트와 운영자 콘솔이 색 설정을 각자(95줄 / 104줄) 들고 있어 새 디자인을 넣으면 두 곳을 맞춰야 하고, 이후에도 계속 어긋납니다.

**해결**: 아래 3계층으로 나누고, **팔레트(1계층)와 semantic(2계층)은 `tokens.css` 한 파일에만** 둡니다. 두 앱은 이 파일을 import만 하고, 컴포넌트는 오직 2계층 semantic 토큰만 참조합니다.

```
[1] 역할 기반 컬러      → primary, ink, page-bg, success-bg ... (진실의 원천)
        ↓ 별칭
[2] 호환 별칭           → --color-brand, --color-fg, --color-surface-1 ...
        ↓ 참조
[3] 컴포넌트           → .sc-button { background: var(--color-primary) }  ← HEX 금지
```

**주요 semantic 토큰(발췌)** — 전체는 `tokens.css` 참고.

| Semantic | = 팔레트 | 의미 |
|---|---|---|
| `--color-primary` | `#5267D8` | 브랜드 기준 액션 |
| `--color-primary-hover/active` | Cobalt 단계 | hover / pressed |
| `--color-primary-light` | `#E9ECFF` | 선택 영역·Secondary/Tertiary hover 배경 |
| `--color-highlight` | `#FF805C` | 제한적 강조. 상태색으로 사용 금지 |
| `--color-ink` | `#282A43` | 본문·헤딩 |
| `--color-text-secondary/muted` | Cool neutral | 설명 / 메타데이터 |
| `--color-text-placeholder` | `#717384` | placeholder |
| `--color-page-bg` | `#FBFCFF` | 페이지 바닥 |
| `--color-surface-raised` | `#FFFFFF` | 카드·모달 |
| `--color-cloud` | `#F7F5FB` | 표 헤더·보조 영역 |
| `--color-border*` | Fog / interactive Cobalt | 구분선 / 입력 / 선택 경계 |
| `--shadow-focus-ring` | focus-ring 3px | 키보드 포커스 |
| `--color-recruiting-*` 등 | 2-5 도메인 색 | 상태/역할/출석 |

**두 앱의 허용 차이 = 밀도 뿐(색 아님).** 콘솔이 더 촘촘해야 하면 아래처럼 **밀도 토큰만** override 하고 색 토큰은 건드리지 않습니다.

```css
/* console-only.css — 색은 절대 재정의하지 않음. 콘솔 루트에만 건다 */
[data-app="console"] {
  --radius-control: 6px;   /* 사이트 8 → 콘솔 6 */
  --radius-card: 12px;     /* 사이트 16 → 콘솔 12 */
  /* 글꼴은 공통 역할 스케일. 조밀한 내용에 type-body-sm을 사용한다. */
  --row-height: 44px;      /* 출석부/테이블 조밀 */
}
```

**마이그레이션 순서** (기존 95줄/104줄 → 단일 소스)
1. 두 파일의 색 값을 뽑아 이 시스템의 가장 가까운 토큰에 매핑(예: 기존 `--main:#4a5cf2` → `--color-brand`).
2. 컴포넌트에서 HEX 리터럴을 전부 semantic 토큰 참조로 치환.
3. 두 앱의 색 정의 파일을 삭제하고 공용 `tokens.css` 하나를 import.
4. 콘솔에만 필요한 밀도 차이는 `console-only.css`(색 없음)로 통합 관리.
> 실제 두 파일을 공유해 주시면 "기존 변수 → 새 토큰" 1:1 매핑 표를 만들어 드립니다.

### 8-1. CSS 진입점 파일 구조 (`@studyclub/design`)

개별 앱에서 토큰과 공통 셸 클래스(`.card`, `html`, 기본 앵커 등)를 중복 정의하지 않도록 `@studyclub/design`에서 정본 CSS를 제공합니다.

| 파일 | 내용 | 사용처 |
|---|---|---|
| `tokens.css` | 1계층 Primitive + 2계층 Semantic 토큰 원천 (Tailwind v4 `@theme`) | 공용 원천 |
| `compat.css` | 구 토큰 점진적 마이그레이션 별칭 브리지 | 공용 |
| `base.css` | `tokens` + `compat` + `html`/`body`/`.card`/`.card-hover`/`.no-scrollbar` | 공통 베이스 (Storybook 등) |
| `core.css` | `base.css` + `.hero-glow` | `core-front`, `playground proto/core` |
| `console-only.css` | 콘솔 밀도 오버라이드(`[data-app="console"]` 스코프) + `.bo-table`. 버튼은 공통 `buttons.css` 소유 | `playground` (core.css 위에 추가) |
| `console.css` | `base.css` + `console-only.css` | `back-office-front` |

**앱별 `globals.css` 적용 형태**:
```css
/* core-front */
@import '@studyclub/design/core.css';
@source "../../../../packages/ui/src";

/* playground — 사이트·콘솔 프로토가 한 앱에 같이 있다 */
@import '@studyclub/design/core.css';
@import '@studyclub/design/console-only.css';
@source "../../../../packages/ui/src";

/* back-office-front */
@import '@studyclub/design/console.css';
@source "../../../../packages/ui/src";
```

---

## 9. Components

각 컴포넌트는 semantic 토큰으로만 정의합니다. (실제 CSS는 `tokens.css` + 스타일가이드 HTML 참고)

### 9-1. Button

| 변형 | 배경 | 텍스트 | hover | 용도 |
|---|---|---|---|---|
| Primary (solid) | brand(600) | 흰색 | brand-hover(700) | 화면당 1개 주요 액션 |
| Secondary (outline) | surface-raised + button-secondary-border | ink | primary-light / border-interactive | 보조 행동 |
| Tertiary | 투명 | primary-dark | primary-light | 취소·닫기·건너뛰기·낮은 우선순위 |
| Danger (outline) | surface-raised + danger-fg 테두리 | danger-fg | danger-bg | 삭제·참여 중단을 **여는** 버튼 |
| Destructive | danger-fg | on-primary | brightness 90% | 되돌릴 수 없는 **마지막 확인** (확인 모달의 「삭제」) |

**고르는 법 — 행동의 성격으로 정한다.** 같은 행동은 어느 화면에서나 같은 변형이다 ([POL-0008](../../../../01-planning/_registry/policies/POL-0008-screen-rules.md#버튼)).

| 성격 | 예 | 변형 |
|---|---|---|
| 주 행동 — 한 묶음에 하나 | 저장 · 만들기 · 회차 추가 | Primary |
| 보조 행동 | 수정 · 반 추가 | Secondary |
| 되돌리기 | 취소 · 변경 취소 · 선택 해제 | Tertiary |
| 지우기 · 내보내기를 연다 | 삭제 · 참여 중단 | Danger |
| 지우기 마지막 확인 | 확인 모달의 「삭제」 | Destructive |

- 한 줄에 함께 둘 때 되돌리기는 왼쪽, 주 행동은 오른쪽 끝.
- 화면에서 `className` 으로 색을 덧칠해 변형을 흉내 내지 않는다 — 필요한 모양이 없으면 여기에 변형을 더한다.

**사이즈**: 기본 md. sm 32px/px12/gap4/radius8/아이콘14/`type-label-sm`, md 40px/px16/gap8/radius9/아이콘16/`type-label-lg`, lg 48px/px20/gap8/radius10/아이콘20/`type-label-lg`.
다른 주소로 가는 것은 **ButtonLink** — 모양 · 변형 · 크기는 Button 과 같고 a(또는 next/link)로 그린다. 바깥 사이트는 새 탭(external). 링크에 sc-button 클래스를 손으로 붙이지 않는다.
IconButton 만 xs 24px/radius8/아이콘14 가 있다 — 표 칸 · 글줄 안처럼 줄 높이를 지켜야 하는 자리(행의 보기 · 재발송, 문장 옆 도움말). 터치 장치에서는 아래 규칙대로 누르는 영역이 44px 로 넓어진다.

- 정본: `buttons.css`와 `@studyclub/ui`의 `Button`/`IconButton`. 버튼 전용 `radius-button-sm/md/lg`를 사용하므로 Console의 `radius-control`에 영향을 받지 않는다.
- `Button`/`IconButton`의 기본 타입은 `button`이다. 폼을 제출할 때만 `type="submit"`을 명시한다.
- Secondary 기본 상태: 배경 `#FFFFFF`, 테두리 `1px solid #CBCFE5`(`--color-button-secondary-border`), 글자 `#282A43`. 입력 필드의 일반 `border`/선택 `border-strong` 규칙은 유지한다.
- 텍스트 버튼 최소 너비: sm 64px / md 80px / lg 96px. 긴 레이블은 콘텐츠에 맞춰 확장한다. IconButton은 제외하며 정사각형 크기를 유지한다. 고밀도 콘솔·테이블의 sm은 `min-w-0`으로 해제할 수 있다. 버튼 그룹은 동일 너비를 강제하지 않는다(카탈로그 비교 예시 제외).
- Hover: Y -1px, Pressed: scale .98 + 그림자 없음. 전환은 공통 `duration-fast` 150ms. Reduced Motion에서는 transform을 제거한다.
- 버튼 전용 Focus-visible: focus-ring 색의 3px outline + 3px offset. 입력·셀렉트의 기존 포커스는 유지한다.
- Disabled 및 Loading은 native `disabled`. Disabled bg/fg·그림자 없음·hover/pressed 차단·포커스 대상 제외. `aria-disabled`도 실제 비활성으로 처리한다.
- Loading은 native disabled + `aria-busy=true`로 중복 실행을 막고, 원래 레이블과 아이콘을 계속 표시한다. 버튼 내부 스피너는 사용하지 않는다. 사용처에서 버튼 외부의 `role=status` 영역으로 처리 상태를 안내하고, 필요한 공간을 미리 확보해 레이아웃 이동을 막는다.
- `state="error"`는 실패한 저장/제출 상태이며 Danger와 다르다. 레이블은 「저장」 그대로 유지한다. 사용처가 근처에 실패 문구를 `role="alert"`로 표시하고 `aria-describedby`로 연결한다. 재실행 중 Loading, 성공 시 Default, 실패 시 Error를 화면에서 제어한다.
- Primary Error와 Destructive는 danger-fg 채움/on-primary, Secondary Error는 danger-bg/fg/테두리, Tertiary Error는 danger-bg/fg(테두리 없음). 모든 hover/pressed에서 빨간 계열 유지. 우선순위는 Disabled/Loading → Error/Destructive/Danger → Pressed → Hover → Default.
- `leadingIcon`/`trailingIcon` API를 유지한다. 장식 아이콘은 aria-hidden. IconButton은 각 크기의 정사각형이며 `aria-label` 필수다.
- 터치 장치에서는 sm/md의 클릭 영역을 양축 최소 44px로 확장한다. 인접 타깃이 겹치지 않도록 배치 간격을 확보한다. 주요 CTA 전체 너비는 레이아웃에서 `w-full sm:w-auto`처럼 지정한다.
- Ghost는 Tertiary로 이름을 바꾼다. Tonal은 제거하며 보조 행동은 Secondary, 초기화/되돌리기는 Tertiary로 전환한다. Native button 속성(type, form, onClick, aria-*)은 유지한다.

### 9-2. Input / Select / Textarea

- 기본: h40, px14, radius `--radius-control`, bg surface-raised, border `--color-border`, text ink, placeholder text-placeholder.
- 선택된 control: border `--color-border-strong`. 포커스: border-interactive + `--shadow-focus-ring`. 에러: border danger-fg + error 링 + helper danger-fg.
- disabled: disabled-bg / disabled-fg.
- 라벨 type-label-lg ink · helper type-label-sm text-muted · 입력값 type-body-md(Console은 type-body-sm) · 필수표시 danger-fg `*`.
- 설명(`help`): 라벨 바로 오른쪽 4px 에 「?」(Help Popover, 9-8). helper 는 오류 · 상태처럼 늘 보여야 하는 것에만 쓴다.
- 앞 아이콘(`leadingIcon`): 검색 돋보기 등 장식 아이콘을 왼쪽 12px 에 두고 입력값은 pl 36px 에서 시작. 색 text-placeholder, aria-hidden.
- 뒤 단추(`trailing`): 달력 · 시계 열기처럼 누르는 IconButton xs 를 칸 오른쪽 6px 에 둔다. 입력값은 pr 36px 에서 멈춘다.
- Console 툴바(검색·필터)는 `size="sm"`(h32, type-body-sm). 값을 고른 필터 Select 는 border-brand + font-semibold 로 「걸려 있음」을 보인다(전체일 때는 border-strong · text-secondary).
- **Checkbox / Radio**: 16px, accent brand, 포커스 링은 입력과 같은 `--shadow-focus-ring`. 라벨 type-label-lg ink, 라벨 클릭으로도 토글. 막힌(`disabled`) 상태는 둘 다 라벨이 text-disabled-fg 로 흐려지고 커서는 not-allowed 다 — 체크박스만 진하게 남으면 같은 미리보기 안에서 라디오보다 굵어 보인다. Radio 는 같은 `name` 묶음에서 하나만 고르고, 묶음 제목은 `fieldset`+`legend` 로 단다. 설명(`description`)은 라벨 아래 type-label-sm text-muted. 표의 행 선택처럼 라벨이 안 보이는 자리는 `hideLabel`(라벨은 스크린리더용으로 남긴다).
- **Date Picker**: 날짜 입력은 브라우저 기본 `<input type="date">` 대신 Input 칸 + 오른쪽 달력 단추(IconButton xs tertiary, CalendarDays)다. 칸에 `YYYY-MM-DD` 를 바로 칠 수 있고(숫자 8자리는 맞춰 준다), 다 치기 전 글자는 칸에만 남았다가 칸을 떠나면 마지막 값으로 돌아간다. 값은 `YYYY-MM-DD` 또는 `''`. 달력 창은 달력 단추 바로 아래 1.5 간격(자리가 모자라면 위)에 단추 오른쪽 끝을 맞춰 뜨고 surface-raised · border · radius-card · shadow-lg · 좌우 16px · 위아래 12px, 폭 20rem. 머리는 이전 · 다음 달 IconButton sm 과 「2026년 11월」(type-label-lg semibold). 요일 머리 type-label-sm text-muted, 일요일부터 6주. 날짜 칸 36px radius-control type-label-lg tnum: 이번 달 ink · 앞뒤 달 text-placeholder · 오늘 border-strong 테두리 + semibold · 고른 날 brand 채움/on-brand · hover primary-light · min · max 밖은 앞뒤 달보다 한 단계 흐린 text-tertiary(neutral-400)로 두고 누를 수 없게 막는다(취소선 없음. 누를 수 없는 칸이라 대비 기준 예외). 아래 줄에 「오늘」 · (필수가 아니면) 「지우기」 Tertiary sm. 방향키 하루 · 한 주, Home/End 주의 처음 · 끝, PageUp/Down 한 달(Shift 면 한 해), Enter 로 고르고 Esc 는 창만 닫아 칸으로 포커스를 돌린다(모달까지 닫지 않는다). 창은 화면 기준(fixed)으로 놓아 표의 가로 스크롤 · 모달 본문에 잘리지 않는다.
- **Time Picker**: 브라우저 기본 `<input type="time">` 은 OS · 언어마다 모양이 달라 오전/오후 칸이 초처럼 보였다(bug-10). 그래서 Date Picker 와 같은 칸 + 시계 단추(Clock)로 쓴다. 칸에 `HH:mm`(숫자 4자리 가능)을 치거나 창의 시(00~23) · 분(기본 5분 간격) 두 목록(listbox, 칸 32px, 최대 높이 14rem)에서 고른다. 시를 고르면 창이 남아 분 목록으로 넘어가고, 분을 고르면 닫힌다. 고른 칸은 brand 채움. 지금 값의 분이 간격에 안 맞아도 목록에 남긴다. 방향키 위아래로 옮기고 좌우로 시 · 분을 오간다. 시계 단추 · 창의 이름은 칸 이름에 「시각 목록 열기」 · 「시각 고르기」를 붙이되, 칸 이름이 이미 「시각」으로 끝나면(「A반 시각」, 괄호 속 시간대가 뒤에 붙은 「시작 시각 (KST)」도) 「목록 열기」 · 「고르기」만 붙인다 — 「A반 시각 시각 목록 열기」처럼 겹쳐 읽히지 않게.
- **Time Zone Picker**: 시간대 고르기. Select 모양 단추(sm 32 · md 40 · lg 48, sm 은 제목 줄에서 Button sm 과 나란히 놓을 때, 테두리 · 글자 굵기는 Select 와 같다 — 고른 값도 보통 굵기 text-ink, 테두리는 기본 border)를 누르면 칸 폭과 같은 목록 창이 뜬다. 한 줄은 지역 이름(type-label-lg semibold) + 아래 UTC 차이(type-label-sm text-muted), 고른 줄에 brand 체크. 7개 이상이면 맨 위에 검색 칸(Input sm + 돋보기)이 붙어 이름 · 지역 ID · 별칭으로 좁히고, 같은 국가는 surface-2 머리글 아래 묶는다. 결과가 없으면 「검색 결과가 없습니다.」(role=status). 목록 아래 footer 자리에 「전체 시간대에서 찾기」 같은 Tertiary sm 을 둘 수 있다. 지역 이름표 · 순서는 앱이 `options` 로 넘긴다 — ui 는 이름을 짓지 않는다. 이름표는 「국가 · 도시」(한국 · 서울)로 앱마다 같게 쓴다. 제목 줄 · 툴바처럼 라벨을 숨기면(`hideLabel`) 스크린리더는 이름과 지금 값을 함께 읽는다(「시간대 한국 · 서울」). 몇 개 중 하나를 바로 고르는 폼 값(KST · PST · 동시 진행)은 FilterChip `role="radio"` 묶음을 쓴다.
- **Search Combobox**: 서버에서 찾아 고르는 칸(복제할 스터디 원본 등). Input(돋보기 leadingIcon, sm 32 · md 40 · lg 48)에 글을 치다 300ms 멈추면 앱이 검색해 결과를 넘기고, 칸 폭과 같은 목록 창(Time Zone Picker 와 같은 창 · max-height 256)에 한 줄씩(type-label-lg text-ink, 가리킨 줄 primary-light) 띄운다. 항목에 `description` 이 있으면 둘째 줄(type-label-sm text-muted · 한 줄 말줄임)로 붙인다. ↑↓ 로 가리키고 Enter · 클릭으로 고른다. 고르거나 Esc · 바깥 클릭 · 포커스 이동이면 창만 닫힌다. 검색어가 비면 창을 띄우지 않는다. 「검색 중」 · 「검색 결과가 없습니다.」 · 건수 안내는 목록 아래 type-label-sm text-muted 로 보이고, 늘 붙어 있는 `role=status` 에서 스크린리더가 읽는다. 실패하면 창 아래 footer 자리에 「다시 검색」 Tertiary sm. 고른 값은 칸에 남기지 않는다 — 앱이 칸 아래에 따로 보여 준다. 몇 개 안 되는 고정 목록은 Select, 받아 둔 목록을 좁히는 칸은 Time Zone Picker.
- **Switch**: 누르는 즉시 반영되고 다시 눌러 그대로 되돌리는 설정. 트랙 36×20 radius-full, 꺼짐 surface-3, 켜짐 brand(기본) 또는 success-600(「공개됨」처럼 켜진 상태가 좋은 소식일 때). 손잡이 16px surface-raised + shadow-sm, 이동은 duration-base ease-out. 이름은 트랙 왼쪽 type-label-lg text-secondary. 막힌 상태는 `aria-disabled` + opacity 60% 로 포커스는 남겨 막힌 이유(`aria-describedby`)를 읽게 한다. 제출하는 폼 안의 예/아니오는 Checkbox.
- **Switch 대신 Button**: 확인 창을 거치거나, 시점이 지나면 되돌릴 수 없거나, 새 일이 시작되는 동작(사이트 공개 = 모집 시작)은 동사 라벨 Button 을 쓴다. 토글은 「가볍게 켜고 끄는 설정」으로 읽혀 누른 결과를 작게 보이게 하고, 막힌 이유와 다음 할 일을 담기 어렵다. 상태는 Badge 가 따로 말한다

### 9-3. Card

- bg surface-raised, border `--color-border` 1px, radius `--radius-card`(16), 패딩 20~24, `shadow-sm` resting.
- **인터랙티브 카드**(스터디 카드 등): hover 시 `shadow-md` + `translateY(-2px)`(base/ease-out). 포커스 가능하면 `--ring`.
- 구조: (선택)썸네일/컬러 스트립 → 헤더(태그+상태) → 타이틀 → 본문 → 메타 → 푸터(CTA).

### 9-4. Badge / Status Pill

- 패딩 py2/px8, type-label-sm, radius `--radius-pill`. tonal 스타일: bg `{semantic}-50`, text `{semantic}-700`, 선행 dot `{semantic}-500`(6px).
- 상태/역할/출석 매핑은 **2-5** 그대로. 색만으로 구분 금지 → 텍스트 라벨 필수.

### 9-5. Study Card (핵심)

구현: `@studyclub/ui` 의 `StudyCard`. 앱은 `Study` 를 props 로 바꿔 넘기기만 하고 모양은 ui 에서만 고친다.

```
┌───────────────────────────────┐
│ ● 모집중 D-5                   │  ← 글래스 상태 배지 (bg-black/40 + blur)
│                        ┌────┐ │  ← 썸네일 64px 정사각형 · radius-xl · 가운데 잘라 채움
│                        └────┘ │     (사진이 없으면 같은 틀에 카테고리 그림)
│ </> DEV                        │  ← 카테고리 type-label-sm uppercase white/70
│ React 딥다이브 스터디            │  ← type-title-lg white (모바일 1줄 · sm 이상 2줄 clamp)
│   ↑ 컬러 헤더 160px — 카테고리 그라디언트 │
├───────────────────────────────┤
│ 한 줄 소개 (2줄 clamp)           │  ← type-body-sm text-fg-secondary
│ 🚀 킥오프 12/28 · 시작 01/04     │
│ 🗓 매주 목 20:00                 │  ← 정보 줄 type-label-sm text-fg-muted
│ 🌐 한국                          │
└───────────────────────────────┘
```
- **둘러보기 전용.** 신청하기·찜(북마크)·인기(HOT) 배지·조회수를 두지 않는다. 신청은 상세에서만 한다 —
  목록에서 실수로 신청 버튼을 누르지 않게 하기 위해서다.
- 카드 전체가 링크다(stretched link). 헤더 높이를 고정해 목록의 카드 높이를 맞춘다.
- 헤더 색·아이콘·라벨은 카테고리를 따라간다(같은 분야 = 같은 색). 공식 11개(`STUDY_CATEGORIES`)는
  `categoryMeta` 의 표에서 정해지고, 표에 없는 옛 자유입력 값만 키워드로 추정한다.
- 제목은 모바일 두 칸에서 1줄, sm 이상에서 2줄 말줄임이고 `title` 속성으로 전체를 보인다. 썸네일은 위쪽에 있어 제목과 겹치지 않는다. 제목은 30자까지만 받는다(스터디 등록·수정 백오피스 폼 · API 모두 같은 한도).
- 썸네일은 업로드 사진이든 카테고리 그림이든 같은 정사각형 · `rounded-xl` 틀에 넣는다. sm 이상은 64px(오른쪽 위), 모바일 두 칸은 폭이 좁아 40px로 줄여 상태 배지 아래에 둔다. 사진은 가로세로 비율과 상관없이 가운데를 잘라 채우고(`object-cover`), 카테고리 그림은 틀 안에 맞춘다.
- 정보 줄은 한 줄 말줄임이 기본이다. 잘리면 뜻이 없는 날짜 줄만 `wrap` 으로 줄을 바꾼다. 값이 없는 줄은 두지 않는다.
- 상태 배지(모집중 D-N / 마감임박 / 시작 예정 / 진행중 / 진행중 · 추가 모집 / 종료)는 목록·상세가 같은 함수로 만든다.
  모집 마감일은 배지와 겹치므로 본문에 따로 쓰지 않는다.

### 9-6. Attendance Table (출석부 · 구글시트 대체)

- 구조: 좌측 **멤버 열 고정**, 상단 **세션(회차) 행 고정**. 셀 = 출석 chip.
- 셀 탭 시 순환: 출석 → 지각 → 결석 → 휴가 → 미체크. 각 상태는 2-5 색 + 아이콘.
- 행 높이 48~56(콘솔은 44). 헤더 bg cloud/type-label-sm, 셀 type-body-sm ink, 구분선 border.
- 우측 고정 **출석률 열**: tabular-nums + 임계 색(≥80 success / 60–79 warning / <60 error). 즉시 집계.
- 정정/휴가는 별도 모달(사유·허가 토글). 변경 이력은 툴팁으로.

### 9-6-1. Day Attendance Board (클럽 날짜 출석 판)

클럽 기수의 출석부 — `DayAttendanceBoard`. 구글 시트와 같은 모양이라 **열이 회차가 아니라 날짜**(기수 시작일~마지막 진행일)다. 기수의 달이 아닌 날은 머리에 「4/1」처럼 달을 함께 적는다. 캡틴은 고치고, 크루는 같은 판을 보기만 한다.

- 제목 줄: 「출석」 type-title-md · 「전체 N」 type-label-lg text-muted · 「?」 Help Popover(입력 주체 · 칸 글자의 뜻) · 바로 오른쪽 Month Stepper
- 칸: h-8 · radius-sm · 값의 **첫 글자**(출 · 지 · 결 · 휴). 색은 §9-6 과 같다(출석 success-100/700 · 지각 warning-100/700 · 결석 error-50/700 · 휴가 surface-2/fg-secondary · 기록 없음 surface-1). 색만으로 가르지 않는다
- 날짜 머리: 날짜 tnum + 요일 type-label-sm. 오늘은 text-brand 에 「오늘」, 뒤의 날은 text-muted
- 왼쪽 고정: (편집이면) 고르기 상자 · 닉네임(내 줄은 맨 위 「나」 text-brand) · 참여 중단은 흐린 글자 「12/10(목) 참여 중단」으로 맨 아래
- 신청 답 열: 신청 폼에서 「출석부 표시」를 고른 질문마다 한 열(2개까지) — 머리는 그 질문 제목, 답이 없는 칸은 「-」. 닉네임 오른쪽에 두되 고정하지 않는다. 휴대폰(sm 아래)에서는 열을 숨기고 닉네임 아래 type-label-sm text-muted 로 답을 질문 순서대로 줄마다 둔다(빈 답은 「-」로 자리를 지킨다)
- 오른쪽 고정: 출석률(%) + 「출석 N일」(지각 0.5일). 맨 아래 surface-1 줄은 날마다 출석 · 지각 수
- 편집: 칸을 누를 때마다 출석 → 지각 → 결석 → 휴가 → 기록 없음. 오늘 뒤 칸은 미리 내는 휴가만 — 휴가 ↔ 기록 없음만 돈다(일괄 변경의 날짜는 오늘까지). 참여 중단 뒤 칸은 누를 수 없다 — 참여 중단할 때 그 사람의 오늘 뒤 휴가는 함께 지운다. 고친 칸은 2px 상태 색 ring(§9-6). 맨 위 Table Action Bar(§9-7-1) — 「n명 선택」(전체 수는 제목 옆 「전체 N」 하나) · 바꿀 날짜 · 기록 일괄 변경 · 참여 중단(진행 중 기수만) · 저장 안 한 칸 수 · 변경 취소 · 저장
- 참여 중단 · 참여 중단 취소는 확인 Modal 을 거쳐 그때까지 고친 칸과 함께 저장한다

### 9-7. Dashboard Stat Card

- 라벨 type-label-sm text-muted → 값 type-headline-md~lg ink tabular-nums → 델타 type-body-sm(success-fg ▲ / danger-fg ▼).
- 예: "활성 인원 128명 ▲12", "평균 출석률 82% ▲3%p", "운영 스터디 24개".
- 차트: 분야별=2-6 카테고리 팔레트, 상태별=2-5 상태 색, 추이=primary 라인 + primary-light area.

### 9-7-1. Table Action Bar (표 맨 위 작업 바)

고르고 · 고치고 · 저장하는 표 카드 **맨 위 한 줄**: `TableActionBar`(`selection` 왼쪽 · `save` 오른쪽) + `SelectionCount`(「n명 선택」 · 「n개 선택」).

- 왼쪽: 고른 것에 하는 일(일괄 변경 드롭다운 · 삭제 · 참여 중단 · 선택 해제). 고르기 전에도 「0개 선택」으로 보이고 드롭다운 · 버튼은 잠겨 비활성 색(`disabled-bg` · `disabled-fg`)
- 「적용」 버튼을 두지 않는다. 일괄 변경 드롭다운은 마우스로 고르는 순간(키보드는 화살표로 옮긴 뒤 Enter 를 누르거나 칸을 떠날 때) 반영하고 처음 글로 돌아온다
- 오른쪽: 「변경 취소」(고친 것이 있을 때만) · 「저장」(늘, 고친 것이 없으면 잠김)
- 저장 실패: 「변경 취소」 앞에 `type-label-sm` `text-error-700` 한 줄(`role="alert"`). 확인 창이 열려 있으면 창 안에 둔다. 고친 것은 그대로 두고, 다시 고치면 걷힌다. 성공은 표가 바뀌는 것으로 알려 문구를 두지 않는다
- 표 카드 안 맨 위, sticky top(`--table-action-bar-top`, 기본 4rem = 사이트 머리 높이). 카드는 `overflow-clip`(스크롤 상자를 만들지 않아야 sticky 가 화면에 붙는다), 가로 스크롤은 표만
- 배경 `surface-raised`(카드와 같은 색) + 아래 `border` 선 하나. 띠 · 그림자 없음
- 표 제목 옆 개수는 「전체 N」 만. 고른 수는 작업 바에만
- 고른 것과 상관없는 추가 버튼(「회차 추가」 등)은 표 제목 줄 오른쪽. 규칙 원문은 [POL-0008 「표 맨 위 작업 바」](../../../../01-planning/_registry/policies/POL-0008-screen-rules.md#표-맨-위-작업-바)

### 9-7-2. Table Card (표 카드 · 넘침 표시)

콘솔 표의 겉 상자: `TableCard`(`top` 에 §9-7-1 작업 바, 본문은 `.bo-table`).

- 카드(`card`)는 `overflow-clip` — 작업 바가 화면 위에 붙는다. 스크롤은 안쪽 상자만 한다
- **가로로 넘치면 가려진 쪽 가장자리에 그늘**(`--color-scroll-shade` → 투명, 폭 24px). 처음엔 오른쪽에만, 밀면 왼쪽에도, 끝에 닿으면 그 쪽은 사라진다. 그늘은 누르는 것을 막지 않는다(`pointer-events: none`)
- `fitScreen`: 명단처럼 길어지는 표. 높이를 40rem(약 10줄)으로 묶고 안에서 세로로 민다 — 화면이 그보다 낮으면 화면 높이(사이트 머리 `--table-action-bar-top` 와 작업 바를 뺀 만큼)에 맞춘다. 칸 제목 줄은 위에 붙고(배경 `surface-raised` + 아래 `border` 1px), 가로 스크롤 막대가 늘 화면 안에 보인다. 여러 줄을 한 번에 고르는 표는 페이지로 나누지 않고 이것을 쓴다
- `stickyFirstColumn`: 칸이 많아 가로로 미는 표에서 첫 칸(누구인지 · 무엇인지)을 왼쪽에 붙인다. 붙은 칸은 배경 `surface-raised` + 오른쪽 `border` 1px. 붙은 칸을 덮지 않도록 왼쪽 그늘은 그리지 않는다(오른쪽 그늘은 그대로)
- 칸 순서는 고치는 칸 · 중요한 칸을 왼쪽에 — 넘쳐 가려지는 것이 덜 중요한 칸이 되게 한다
- 표 최소 너비(`tableClassName='min-w-…'`)는 본문 폭(콘솔 `max-w-5xl`)보다 넓게 잡지 않는다 — 넓으면 큰 화면에서도 늘 넘친다

### 9-8. 기타 컴포넌트 요약

| 컴포넌트 | 핵심 스펙 |
|---|---|
| Tabs | 언더라인형. active text primary-dark + 2px underline primary, inactive text-muted. 탭이 넘치면 가로로만 스크롤한다 — 바닥 선(inset 1px border) · 밑줄 · 포커스 링(inset 3px focus-ring)은 탭 줄 안에 그려 세로 스크롤바가 생기지 않게 한다 |
| Filter Chip | pill. 미선택 border/text-secondary/surface-raised · 선택 border-strong + primary-light/primary-dark(다중) 또는 primary solid(단일). 요일 고르기처럼 한 글자면 w-9 정사각에 가깝게. 폼 값으로 하나만 고르는 묶음(카테고리 · 진행 방식 · 시간대)은 `role="radio"` + 묶음 `role="radiogroup"` — 상태는 aria-checked 로 알린다. 화면 전환 탭 줄은 Segmented · Tabs 를 쓴다 |
| Modal/Dialog | radius `--radius-modal`, `shadow-xl`, 오버레이 rgba(23,25,35,.48), 등장 base/ease-out, 모바일은 바텀시트(상단 radius 24). 머리는 `title`(하는 일) + `description`(대상 · 기준, 작은 글씨) — 대상을 제목에 붙이지 않는다. 저장 · 적용 결과를 기다리는 동안은 `busy` — 닫기(X)를 잠그고(흐리게) Esc 로 닫지 않는다. 누른 버튼이 잠겨 포커스가 빠지면 창 제목(`h2`, `tabIndex=-1`)으로 옮기고(키보드에서 넘어왔으면 제목에 포커스 링 `--shadow-focus-ring`, 처리가 끝나도 남는다), 잠기지 않은 칸이 없으면 Tab 도 제목에 머문다. 제목에서 Tab 은 첫 칸, Shift+Tab 은 마지막 칸으로 간다. 패널 자체에는 `tabIndex` 를 달지 않는다 — 달면 창 안 팝오버(달력 · 시각)의 빈 곳을 누를 때 패널이 포커스를 받아 팝오버가 닫힌다. 창에는 `aria-busy` 를 달지 않는다 — 창 안의 처리 중 안내(role=status)가 읽히지 않을 수 있다 |
| Toast | 좌측 상태 색 스트립 4px + 아이콘, bg 흰색, shadow-lg, 자동 4s |
| Avatar | radius-full, 사이즈 24/32/40, 이니셜 fallback primary-light/primary-dark, 역할 링(캡틴=primary) |
| Nav | 사이트=상단 가로 네비(surface-raised + border 하단), 콘솔=좌측 사이드바(page-bg, active primary-light/primary-dark) |
| Empty State | 일러스트/아이콘 + 안내 카피(~해요체) + 주요 CTA. 예: "아직 신청한 스터디가 없어요" |
| Help Popover | 제목 · 값 옆 IconButton xs(「?」, 기준 안내는 ⓘ)를 누르면 아래 1.5 간격에 뜬다. surface-raised · border · radius-card · shadow-md · p-3, 폭 18rem(화면 폭 -2rem 상한), 글자 type-label-sm text-secondary. 바깥 클릭 · 포커스 이동 · Esc 로 닫고 Esc 는 단추로 포커스를 돌린다. 창(Modal) 안에서도 Esc 는 말풍선만 닫는다(창은 열린 채). align으로 선호 정렬을 정하고, 화면 양쪽에 최소 16px 여백이 남도록 위치를 자동 보정한다. 화면 크기 변경·스크롤에도 위치를 다시 맞춘다. 늘 펼쳐 두는 안내문 대신 쓴다 |
| Heat Grid | 행 × 열 칸(예: 요일 × 시각)의 많고 적음을 §2-7 히트 단계로 칠한다. 칸 사이 2px 간격 · 칸 radius-xs(2px) · 행 머리 type-label-sm text-secondary · 열 머리는 몇 칸마다만 type-label-sm text-muted. 칸은 누르는 단추 — 고른 칸은 2px `fg` 테두리 + `aria-pressed`, 다시 누르면 풀린다. 마우스 · 포커스가 올라간 칸의 설명을 격자 아래 한 줄(aria-live)에 보이고, `tooltip` 을 주면 칸 옆에 말풍선(surface-raised · border · radius-card · shadow-md, 자리가 모자라면 왼쪽)으로 설명과 내용(예: 사람 이름)을 띄우며, 칸이 넓으면(열 12칸 이하) `showValues` 로 값을 칸 안에 type-label-sm 굵게 적고(0 은 비움, 색은 §2-7), 화살표 키로 칸을 옮긴다(로빙 tabindex). 아래에 「적음 → 많음」 범례와 최대값. 열이 12칸을 넘으면 좁은 화면에서 격자만 가로 스크롤 |
| Capacity Bar | 높이 6px(h-1.5) · radius pill · 트랙 surface-3. `capacity`(기본)는 정원 대비 — primary, 80% 이상 warning-fg. `goal` 은 목표 대비 진행 — primary, 100% 이상 success-fg, 100% 를 넘어도 가득 찬 데서 멈춘다. `role="progressbar"` · aria-valuenow(%) · 라벨은 아래 type-label-sm text-placeholder |
| Pagination / Segmented | segmented control은 track cloud, active surface-raised + shadow-xs. 화면 전환은 `tablist`, 선택지가 둘셋인 폼 값(프로그램 종류)은 `selectionRole="radio"` (`radiogroup` + aria-checked) |
| Markdown Editor | 라벨(+「?」) 아래 서식 줄(IconButton tertiary sm: 제목 · 굵게 · 기울임 · 목록 · 번호 목록 · 링크)과 오른쪽 「작성 · 미리보기」 Segmented sm. 작성은 Textarea, 미리보기는 radius-control · border 상자에 읽는 화면과 같은 렌더러로 그린다(min-h-24, 비면 「내용이 없습니다.」). 미리보기 중에는 서식 단추를 닫는다 |
| Flash | 기준(표시 시간대 등)이 바뀌어 다시 적힌 값을 한 번 반짝인다. 배경 `--color-flash-bg` + 빛 `--shadow-flash`, radius-xs, `--duration-flash` 동안 밝았다가 ease-out 으로 사라진다. 자리를 밀지 않는다(여백 · 크기 변화 없음). 글자 안의 값은 `span`, 칸 · 카드 전체는 `as="div"`. 모션 줄이기에서는 번지는 움직임 없이 같은 색을 그 시간 동안 고정해 보였다가 끈다 |
| Month Stepper | 「‹ 2026년 12월 ›」. IconButton tertiary sm 두 개 사이에 type-label-lg tnum(min-w-24 가운데). 고를 수 있는 달만 오가고(빠진 달은 건너뜀) 처음 · 끝 달에서는 그쪽 화살표를 닫는다. 저장 안 한 고침이 있으면 `locked` 로 둘 다 닫는다. 달 글자는 aria-live |

---

## 10. Layout & 적용 가이드

- **그리드**: 12컬럼. 사이트 컨테이너 1280 / gutter 24 / 컬럼 gap 24. 콘솔 1200 + 좌측 사이드바 240.
- **스터디 목록**: 상단 필터바(검색 + 카테고리 칩 + 상태 칩) → 카드 그리드(3열 desktop / 2열 tablet / 1열 mobile, gap 24). 정렬·조회수·북마크.
- **스터디 상세**: 좌 2/3 본문(설명·일정·회차) + 우 1/3 sticky 신청 카드(정원·상태·CTA). 조회수/북마크 상단.
- **대시보드(콘솔)**: 상단 stat 카드 4개 → 분야별/상태별 차트 2열 → 인기 스터디·최근 활동 리스트.
- **출석부(콘솔)**: 상단 스터디·회차 선택 → 고정 헤더/열 테이블 → 우측 출석률 요약.
- **마이페이지/수강**: 참여 중 스터디 카드 + "다음 세션" 하이라이트 배너(brand-subtle bg) + 참여 이력 타임라인.
- **모바일 앱**: 동일 토큰 사용. 하단 탭바(홈·탐색·수강·마이), 상단 라운딩 바텀시트, 터치 타깃 44px, 푸시 알림 배지 danger-fg.

---

## 11. 접근성 체크리스트 (WCAG 2.2 AA)

| 항목 | 페어 | 대비비 | 판정 |
|---|---|---|---|
| 본문 | ink / page-bg | 13.62 | ✅ AA |
| 보조 텍스트 | text-secondary / page-bg | 5.68 | ✅ AA |
| muted 텍스트 | text-muted / page-bg | 4.95 | ✅ AA |
| placeholder | text-placeholder / page-bg | 4.56 | ✅ AA |
| Primary 버튼 | on-primary / primary | 4.89 | ✅ AA |
| Primary hover | on-primary / primary-hover | 5.78 | ✅ AA |
| Primary pressed | on-primary / primary-active | 6.55 | ✅ AA |
| Highlight | on-highlight / highlight | 5.65 | ✅ AA |
| Success chip | success-fg / success-bg | 4.85 | ✅ AA |
| Warning chip | warning-fg / warning-bg | 5.14 | ✅ AA |
| 툴팁 위 경고 문구 | warning-fg-inverse / neutral-900 | 8.58 | ✅ AA |
| Danger chip | danger-fg / danger-bg | 4.90 | ✅ AA |
| Info chip | info-fg / info-bg | 4.80 | ✅ AA |
| Neutral chip | neutral-fg / neutral-bg | 4.64 | ✅ AA |
| 선택된 입력 경계 | border-strong / page-bg | 3.08 | ✅ UI 3:1 |
| Focus ring | focus-ring / page-bg | 3.43 | ✅ UI 3:1 |

**규칙**: ① 상태는 색+텍스트+아이콘 3중 인코딩. ② 모집 중 chip은 success, 비상태 강조만 highlight. ③ 입력·선택 컨트롤 포커스는 `--shadow-focus-ring`, 버튼은 focus-ring 색의 3px outline + 3px offset. ④ 장식 border는 3:1 미만을 허용하지만 입력·포커스·선택 경계는 3:1 이상. ⑤ disabled 요소는 대비 요건 면제(1.4.3). ⑥ 버튼 터치 타깃은 양축 44px 이상 확보.

---

## 12. ⚠️ 주의사항 / 트레이드오프

- **Highlight 위 흰글씨 금지.** 반드시 `--color-on-highlight`를 사용합니다.
- **text-tertiary는 일반 텍스트 금지.** placeholder는 AA를 통과하는 `--color-text-placeholder`를 사용합니다.
- **Semantic 컬러는 상태 피드백 전용.** 차트 카테고리 팔레트와 혼용하지 않습니다.
- **장식 보더의 낮은 대비는 의도된 것.** 미니멀한 인상을 위해 resting 보더는 연하게, 대신 포커스/에러/선택 등 **상태를 전달하는 경계는 반드시 3:1↑**.
- **라이트 전용이지만 구조는 다크 확장 대비 완료.** 확장 시 단순 invert 금지 — surface는 순수 검정 대신 `#0D0E13`/`#16181F` 계열, primary는 채도 낮추고 명도 올린 버전으로 **재설계**. semantic 레이어 덕에 컴포넌트 수정 없이 토큰만 교체하면 됨.
- **밀도 차이는 밀도 토큰으로만.** 콘솔을 촘촘하게 만들 때 색을 새로 정의하지 말 것 — `console-only.css`에서 radius/폰트/행높이만 조정.
- **한글 우선 검수.** 자간·line-height는 라틴 기준으로 짜면 한글에서 답답해 보임. 실제 한글 문장으로 QA 필수.

---

*Design System v2.0 · Cobalt + Tangerine highlight · WCAG 2.2 AA 검증 · Light 전용*
