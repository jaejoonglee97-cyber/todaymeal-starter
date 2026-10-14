# 기관별 모듈 규칙 (제안)

오늘한끼는 여러 기관이 함께 쓰는 업무포털입니다. 기관마다 사업 구성, 재원, 보고 양식, 결재란이 다르기 때문에 **기관마다 다른 값은 화면 코드에 쓰지 않고 기관 설정 파일 하나에 모읍니다.** 새 기관이 들어오면 설정 파일만 하나 추가하고, 화면 코드는 고치지 않습니다.

> 이 문서는 예산·보고 화면(`budget.html`)에 먼저 적용한 구조입니다. 다른 화면에도 같은 방식을 쓰려면 팀(관리자 toktok2-dot)과 합의한 뒤 적용합니다.

## 폴더 구조

```
core/                    공통 뼈대 (모든 화면이 함께 씀)
  todaymeal.js           기관 설정 등록·선택 (TodayMeal)
  report-engine.js       양식 정의 → 엑셀 시트 + 화면 미리 보기 (ReportEngine)
  xlsx-lite.js           .xlsx 파일 만들기 (XlsxLite, 인터넷 없이 동작)
settings/                화면별 기관 설정 칸 — 화면 담당자마다 파일 하나
  budget.js              예산·보고 (wlgusdl522)
  example-attendance.js  출석·식수 견본
settings.html / .js      기관 설정 화면 (공통)
orgs/                    기관 설정 — 기관마다 파일 하나
  default.js             기본 설정 (모든 기관이 이어받음)
  example-b.js           예시 기관 B (다른 부분만 적은 예)
budget.html / budget.js  예산·보고 화면 모듈
```

화면은 아래 순서로 불러옵니다.

```html
<script src="core/todaymeal.js"></script>
<script src="core/xlsx-lite.js"></script>
<script src="core/report-engine.js"></script>
<script src="orgs/default.js"></script>
<script src="orgs/우리기관.js"></script>
<script src="내화면.js"></script>
```

## 기관 설정 파일

```js
TodayMeal.registerOrg({
  id: "seoul-a",                 // 영문 kebab-case
  "extends": "default",          // 기본 설정을 이어받고 다른 부분만 적음
  name: "○○노인복지관",
  programs: [ { key: "dining", name: "경로식당" }, { key: "lunchbox", name: "도시락" } ],
  funds:    [ { key: "city", name: "시보조금" }, { key: "district", name: "구보조금" }, { key: "self", name: "자부담" } ],
  modules: {
    budget:     { /* 예산·보고 화면 설정 */ },
    attendance: { /* 출석·식수 화면 설정 */ }
  }
});
```

- **합치는 규칙**: 객체는 깊게 합치고, 배열(`programs`, `columns` 등)은 통째로 바꿉니다. 값에 `null`을 넣으면 그 항목을 지웁니다. 예) `forms: { application: null }`이면 보조금 신청서 양식을 뺍니다.
- **기관 고르기**: 주소에 `?org=seoul-a`를 붙이거나, 화면의 "기관 양식" 목록에서 고릅니다. 마지막으로 고른 기관은 그 브라우저에 기억됩니다. 기관이 하나만 등록되어 있으면 목록은 숨겨집니다.
- 영문 약속어(사업: `dining` 경로식당, `lunchbox` 도시락, `therapeutic` 치료식, `sidedish` 밑반찬, `substitute` 대체식 / 재원: `city`, `district`, `self`)는 모든 기관이 똑같이 씁니다. 화면에 보이는 이름(`name`)만 기관마다 바꿉니다.

## 화면 모듈을 만들 때 지킬 것

1. 기관 이름, 사업·재원 목록, 보고 양식, 결재란, 마감일처럼 **기관마다 다를 수 있는 값은 코드에 직접 쓰지 않습니다.** `TodayMeal.org()`와 `TodayMeal.module("내모듈")`에서 읽습니다.
2. 기본값은 `orgs/default.js`의 `modules.<내모듈>`에 둡니다.
3. 화면 코드는 "자료(source)"만 만들고, 엑셀 모양은 양식 정의가 정합니다. 엑셀 내보내기는 `ReportEngine.build(양식, 자료, { vars })`로 만듭니다.
4. 저장 키에는 기관 id를 붙입니다. 예) `todaymeal.budget.v3.seoul-a`

## 기관 설정에 내 화면 설정 넣기

기관 설정 화면(`settings.html`)은 누구나 자기 화면의 설정 칸을 넣을 수 있습니다. **`settings.js`는 고치지 않고**, 자기 브랜치에서 파일 하나만 만들면 됩니다.

1. `settings/<화면>.js` 파일을 만듭니다. (예: `settings/attendance.js`, 견본: `settings/example-attendance.js`)
2. `settings.html` 아래쪽 "화면별 설정" 자리에 `<script src="settings/<화면>.js"></script>` 한 줄을 넣습니다.
3. 내 화면 HTML에도 같은 파일을 불러오고, 값은 `TodayMeal.setting("<화면>.<칸이름>")`으로 읽습니다. 실무자가 저장한 값이 없으면 `default` 값이 나옵니다.

```js
TodayMeal.registerSettings({
  key: "attendance",              // 화면 약속어 (영문)
  name: "출석·식수",               // 기관 설정 왼쪽 메뉴에 보일 이름
  desc: "출석 체크와 식수 집계 기준을 정해요.",
  owner: "출석·식수 담당",          // 누가 만든 설정인지
  order: 30,                       // 메뉴 순서 (작을수록 위)
  cards: [
    { title: "출석 체크", help: "카드 설명(생략 가능)", fields: [
      { key: "closeTime", type: "time", label: "출석 체크 마감 시각", "default": "11:30" },
      { key: "absentAlert", type: "number", label: "연속 결석 알림", unit: "일", min: 1, "default": 3 },
      { key: "limits", type: "list", label: "사업별 하루 식수 상한", addLabel: "사업 추가 +",
        fields: [
          { key: "program", type: "select", label: "사업", options: "programs" },
          { key: "limit", type: "number", label: "하루 최대", unit: "식" }
        ], "default": [] }
    ] }
  ]
});
```

| 칸 종류 (`type`) | 모양 | 더 적을 수 있는 것 |
|---|---|---|
| `text` (기본) | 글자 입력 | `placeholder` |
| `number` | 숫자 입력 | `unit`(단위 글자), `min`, `max` |
| `time` | 시각 고르기 | |
| `textarea` | 여러 줄 글 | |
| `select` | 목록에서 하나 고르기 | `options`, `empty`(비워 둘 때 글자) |
| `radio` | 동그라미 중 하나 고르기 | `options` |
| `checkbox` | 켜기·끄기 | |
| `days` | 요일 고르기 (월=0 … 일=6) | |
| `list` | 줄을 더하고 빼는 표 | `fields`(줄 안의 칸들), `addLabel` |

- 모든 칸에 `key`, `label`, `"default"`, `help`(설명)를 적을 수 있습니다.
- `options`는 `["가", "나"]`, `[["값", "보일 글자"], ...]`, 또는 기관 설정에서 가져오는 이름 `"programs"`(운영 사업) `"funds"`(재원) `"teams"`(팀) `"staff"`(직원) 중 하나를 씁니다.
- 기관 공통 값(기관명, 사업, 재원, 팀·결재선)은 다시 만들지 말고 `TodayMeal.org()`나 `options: "programs"`처럼 가져다 씁니다.
- 지금은 미리보기라서 설정이 그 브라우저에만 저장됩니다. 공용 저장소가 정해지면 `core/todaymeal.js`의 저장·읽기 부분만 바뀌고, 각자 만든 `settings/<화면>.js`는 그대로 씁니다.

## 엑셀 양식 정의

엑셀 양식은 코드가 아니라 설정입니다. 열 이름, 순서, 너비, 묶음(소계), 합계, 결재란, 제목, 끝맺음 문구를 기관 설정 파일에서 바꿉니다.

```js
district: {
  name: "구청 보고양식",                     // 화면 탭 이름
  sheet: "구청보고",                         // 엑셀 시트 이름
  file: "{기관명}_구청보고_{연도}년_{분기}분기", // 파일 이름
  source: "payments",                        // 화면 모듈이 주는 자료 이름
  title: "{기간} 무료급식 지원사업 지출 내역",
  info: ["기관명: {기관명}", "보고 기간: {시작일} ~ {종료일}"],
  sign: ["담당", "팀장", "관장"],             // 결재란 (오른쪽 위)
  groupBy: "programName", subtotal: "{값} 소계", total: "합계",
  columns: [
    { header: "번호", type: "no", width: 6 },
    { header: "지급일", field: "date", width: 12 },
    { header: "지급 금액", field: "amount", type: "won", sum: true }
  ],
  footer: ["위와 같이 보고합니다.", "{작성일}", "{기관명}장 (인)"]
}
```

| 항목 | 뜻 |
|---|---|
| `columns[].field` | 자료의 항목 이름. 계산이 필요하면 `value: function (row) {...}` |
| `columns[].type` | `text`(기본), `won`(금액), `num`, `pct`(소수 1자리), `no`(일련번호) |
| `columns[].sum` | 소계·합계 줄에서 더함 |
| `columns[].total` | 소계·합계 줄 값을 직접 계산. 예) 집행률 = `function (s) { return s.ytdSpent / s.grant * 100; }` |
| `groupBy` / `subtotal` | 이 항목으로 묶어 소계 줄을 붙임 |
| `total` | 맨 아래 합계 줄 이름. `false`면 없음 |
| `sign` | 결재란 칸 이름들 |
| `{기관명}` `{연도}` `{분기}` `{기간}` `{시작일}` `{종료일}` `{작성일}` | 자동으로 채워지는 값 |

예산·보고 화면이 주는 자료(`source`)와 항목은 `orgs/default.js` 맨 위 설명에 적혀 있습니다.

## 새 기관 추가하는 순서

1. `orgs/example-b.js`를 복사해 `orgs/<기관id>.js`로 만듭니다.
2. `id`와 `name`을 바꾸고, 기본과 다른 사업·재원·양식만 적습니다.
3. 기관이 쓰는 실제 엑셀 양식을 보며 `columns`의 열 이름·순서, `sign`, `title`, `footer`를 맞춥니다.
4. 화면 HTML에 `<script src="orgs/<기관id>.js"></script>`를 넣고, `?org=<기관id>`로 열어 미리 보기와 엑셀을 확인합니다.

## 아직 안 되는 것

- **셀 위치가 정해진 원본 양식 채우기**: 기관이 준 .xlsx 파일의 정해진 칸(예: C5에 기관명)에 값을 채우는 방식은 아직 없습니다. 지금은 "제목 + 안내 줄 + 표 + 합계 + 결재란 + 끝맺음" 모양의 양식을 만듭니다. 대부분의 표 형식 보고서는 이걸로 맞출 수 있고, 칸 위치가 고정된 양식이 필요하면 원본 파일 채우기 기능을 따로 추가합니다.
- 여러 표가 한 시트에 들어가는 양식은 시트를 나누거나 양식을 두 개로 만들어 씁니다.
