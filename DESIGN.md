# 오늘한끼 디자인 규칙 (필수)

> **이 문서는 이 저장소의 유일한 디자인 기준입니다.** 모든 화면·컴포넌트는 예외 없이 이 규칙을 따릅니다.
> 원본: [오늘한끼 디자인 시스템](https://claude.ai/artifact/7f8c6fBkd8rxci69gYFQY2) — 원본이 바뀌면 이 문서도 함께 고칩니다.

노인복지관 무료급식·영양사업 통합 웹앱 **오늘한끼**의 공통 디자인 규칙입니다. 4차 '비비드' 디자인(크림 바탕 + 빨강·노랑 강조)이 기준입니다.

## 누가, 어디서 쓰나

- 사회복지사·영양사: PC에서 출석·식수 집계, 운영일지, 검수, 예산 보고.
- 조리원·배달 인력: 휴대폰에서 위생 체크, 배달 전달 기록.
- 그래서 **한 화면이 PC와 휴대폰 폭 모두에서** 동작해야 합니다. 폭이 좁아지면 카드는 세로로 쌓이고, 표는 가로 스크롤 상자에 넣습니다.

## 말투와 글

- 해요체로 짧게 씁니다. 예) "이번 주 빠진 기록이 2건 있어요", "식수 확정하기".
- 버튼은 동사로 끝냅니다: `출석 체크`, `기록 저장`, `분기 엑셀 내려받기`.
- 숫자에는 단위를 붙입니다: `146식`, `98명`, `-20℃`, `D-17`.
- 사업 이름은 지침 용어를 그대로 씁니다: 경로식당, 도시락, 밑반찬, 대체식, 보존식, 급식 수령부.
- **개인정보**: 목록·카드·시안에서 이용자 이름은 `이○○ 님`처럼 가리고, 상세 화면에서만 전체 이름을 보입니다. 시안과 테스트 데이터에는 실제 이용자 정보를 넣지 않습니다.

## 색

- 바탕은 `cream-50`, 첫 화면과 헤더 띠는 `cream-100`, 카드는 `surface`.
- 주요 행동(출석 체크, 저장, 확정)은 **한 화면에 하나만** `brand` 빨강으로 칠합니다. 나머지 버튼은 `ink` 검정 또는 테두리 버튼.
- 강조 카드 4색은 의미를 고정합니다: `purple` = 안부확인·배달, `yellow` = 누락 알림·식수, `brand` = 일정·마감, `green` = 검수·식재료. `yellow`와 `green` 위 글자는 항상 `ink`.
- 상태는 색 + 글자로 함께 표시합니다 (색만으로 구분 금지):
  - 적합·완료 → `success-bg` / `success-fg`
  - 확인 필요·미흡 → `warn-bg` / `warn-fg`
  - 부적합·미수령·결석 → `danger-bg` / `danger-fg`
  - 해당 없음·대기 → `cream-100` / `ink-soft`
- 아이콘 원·이름 원 배경은 `tint-orange`, `tint-violet`, `warn-bg`, `success-bg`, `danger-bg`를 돌려 씁니다.

| 토큰 | 값 | 용도 |
|---|---|---|
| `cream-50` | `#FFFBF4` | 페이지 기본 배경 |
| `cream-100` | `#FFF4E4` | 상단 헤더·첫 화면 띠, 보조 카드 배경 |
| `surface` | `#FFFFFF` | 카드, 입력창, 목록 행 배경 |
| `line` | `#EFE3D2` | 입력창·보조 버튼 테두리, 구분선 |
| `ink` | `#1E1A17` | 본문 글자, 어두운 카드 배경, 검정 버튼 |
| `ink-soft` | `#4A423B` | 메뉴 글자, 카드 안 설명 글자 (cream-50 위 9:1) |
| `ink-muted` | `#6B625A` | 보조 정보 글자 (5.5:1 이상). 13px 미만에는 쓰지 않음 |
| `brand` | `#C42A22` | 주요 버튼, 활성 메뉴 밑줄, 링크, 알림 배지. 흰 글자 5.6:1 |
| `brand-deep` | `#B8261F` | 강조 숫자 카드(식수 일계) 배경, 이용자 이름 강조 글자 |
| `yellow` | `#F5C33B` | 첫 화면 큰 배너, 누락 알림 카드. 글자는 항상 ink |
| `purple` | `#7E2BAA` | 안부확인 카드, 배달 관련 강조. 흰 글자 7:1 |
| `green` | `#8CC63F` | 검수·식재료 카드. 글자는 항상 ink |
| `success-bg` / `success-fg` | `#E4F3E6` / `#1E6B3C` | 적합·완료 칩 (5.9:1) |
| `warn-bg` / `warn-fg` | `#FFF3C4` / `#7A5B00` | 주의·확인 필요 칩 (5.6:1) |
| `danger-bg` / `danger-fg` | `#FDE1DF` / `#A8221B` | 미흡·부적합·미수령 칩 (5.8:1) |
| `tint-orange` | `#FDECD8` | 아이콘 원 배경(이용자·예산), 이름 원 배경 |
| `tint-violet` | `#F3E3F5` | 아이콘 원 배경(배달), 이름 원 배경 |

## 글꼴

- 큰 제목·핵심 숫자: **Black Han Sans** (`display-xl` 58px, `display-l` 34px, `display-m` 27px). 한 화면에 1~2곳만.
- 나머지: **IBM Plex Sans KR**. 본문 `body` 15px가 최소 기본값입니다. 어르신 응대 화면은 17px 이상.
- 보조 글자 `caption` 12px는 날짜·단위 같은 짧은 정보에만.
- 두 글꼴 모두 Google Fonts에서 불러옵니다.

| 스타일 | 글꼴 | 크기 / 줄높이 | 굵기 |
|---|---|---|---|
| `display-xl` | Black Han Sans | 58 / 64px | 400 |
| `display-l` | Black Han Sans | 34 / 40px | 400 |
| `display-m` | Black Han Sans | 27 / 32px | 400 |
| `title` | IBM Plex Sans KR | 24 / 32px | 700 |
| `card-title` | IBM Plex Sans KR | 17 / 24px | 700 |
| `body` | IBM Plex Sans KR | 15 / 22px | 400 |
| `label` | IBM Plex Sans KR | 13 / 18px | 700 |
| `caption` | IBM Plex Sans KR | 12 / 16px | 600 |

## 모양과 간격

- 모서리: 버튼 `radius-sm`, 입력창·목록 행 `radius-md`, 카드 `radius-lg`, 배너·강조 카드 `radius-xl`, 알약 버튼·아이콘 원 `radius-pill`.
- 간격: 카드 안 `space-5`, 카드 사이 `space-4`, 섹션 사이 `space-7`, 페이지 좌우 `space-6`. 콘텐츠 최대 폭 1240px.
- 그림자: 흰 카드 `shadow-card`, 색 카드 `shadow-pop`. **그 밖의 그림자·그라데이션은 쓰지 않습니다.**

## 화면 구성 패턴

- **상단 메뉴**: 로고 + 메뉴 + 검색 + 알림 + 담당자. 처리할 건수는 메뉴 위 작은 배지(`결석 4`, `대기 6`).
- **첫 화면 띠**: 왼쪽 큰 노란 배너(제목·빠른 입력), 오른쪽 숫자 카드 + 정보 카드.
- **업무 바로가기**: 76px 아이콘 원 + 아래 이름. 한 줄 8개, 휴대폰은 5개.
- **오늘 챙길 일**: 색 카드 4장. 작은 제목(`label`) → 큰 제목(`display-m`, 두 줄) → `바로가기 →`.
- **사람 카드**: 이름 원(68px)이 카드 위로 반쯤 올라오고, 옆에 단계 배지, 아래 이름·사유·`기록 +` 버튼.

## 아이콘

- 24px 격자의 선 아이콘, 선 굵기 1.8~2, 둥근 끝. 색은 놓인 원·글자 색을 따릅니다.
- **이모지·사진 아이콘은 쓰지 않습니다.** 장식 아이콘은 `aria-hidden`, 글자 없는 아이콘 버튼에는 `aria-label`을 붙입니다.

## 접근성 기본

- 누르는 영역 최소 44×44px. 휴대폰 주요 버튼은 높이 52px.
- 글자 대비 4.5:1 이상 (24px 이상 큰 글자는 3:1).
- 진짜 `<button>`, `<a>`, `<label>`+`<input>`을 씁니다. div에 클릭을 붙이지 않습니다.

## CSS 변수 (그대로 복사해서 사용)

색·글꼴·간격 값을 코드에 직접 적지 말고 아래 변수를 씁니다.

```css
@import url("https://fonts.googleapis.com/css2?family=Black+Han+Sans&family=IBM+Plex+Sans+KR:wght@400;600;700&display=swap");

:root {
  /* 색 */
  --cream-50: #FFFBF4;
  --cream-100: #FFF4E4;
  --surface: #FFFFFF;
  --line: #EFE3D2;
  --ink: #1E1A17;
  --ink-soft: #4A423B;
  --ink-muted: #6B625A;
  --brand: #C42A22;
  --brand-deep: #B8261F;
  --yellow: #F5C33B;
  --purple: #7E2BAA;
  --green: #8CC63F;
  --success-bg: #E4F3E6;
  --success-fg: #1E6B3C;
  --warn-bg: #FFF3C4;
  --warn-fg: #7A5B00;
  --danger-bg: #FDE1DF;
  --danger-fg: #A8221B;
  --tint-orange: #FDECD8;
  --tint-violet: #F3E3F5;

  /* 글꼴 */
  --font-display: "Black Han Sans", "IBM Plex Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif;
  --font-sans: "IBM Plex Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif;

  /* 간격 */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 24px;
  --space-6: 32px;
  --space-7: 56px;

  /* 모서리 */
  --radius-sm: 10px;
  --radius-md: 14px;
  --radius-lg: 22px;
  --radius-xl: 30px;
  --radius-pill: 999px;

  /* 그림자 */
  --shadow-card: 0 12px 28px rgba(120, 80, 20, 0.10);
  --shadow-pop: 0 14px 28px rgba(30, 26, 23, 0.18);

  --content-max: 1240px;
}

body {
  margin: 0;
  background: var(--cream-50);
  color: var(--ink);
  font: 400 15px/22px var(--font-sans);
}
```

## 화면 만들기 전 점검표

- [ ] 색·간격·모서리·그림자는 모두 위 변수만 썼나요?
- [ ] `brand` 빨강 주요 버튼이 한 화면에 하나뿐인가요?
- [ ] 상태 표시는 색 + 글자로 함께 했나요?
- [ ] 본문 15px 이상(어르신 응대 화면 17px 이상), 대비 4.5:1 이상인가요?
- [ ] 누르는 영역 44×44px 이상, 휴대폰 주요 버튼 52px인가요?
- [ ] 휴대폰 폭에서 카드가 세로로 쌓이고, 표는 가로 스크롤 상자에 있나요?
- [ ] 목록·카드의 이용자 이름은 `이○○ 님`처럼 가렸나요?
- [ ] 이모지·그라데이션·지정 외 그림자를 쓰지 않았나요?
