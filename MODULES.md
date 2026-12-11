# 기관 설정과 화면 모듈 규칙

오늘한끼는 서울시 무료급식사업을 운영하는 여러 복지관이 함께 쓰는 업무포털입니다. 기관마다 사업 구성, 재원, 팀·결재선, 보고 양식이 다르기 때문에 **기관마다 다른 값은 화면 코드에 쓰지 않고 기관 설정에 모읍니다.** 실무자는 개발자 없이 기관 설정 화면(`settings.html`)에서 값을 정하고, 각 화면은 그 값을 읽어 씁니다.

## 폴더 구조

```
core/                     공통 뼈대 (모든 화면이 함께 씀 — 공통 담당만 고침)
  todaymeal.js            기관 설정 등록·선택·읽기, 모드와 '오늘', 저장소 목록·되돌리기 (TodayMeal)
  xlsx-read.js            올린 엑셀(.xlsx)의 글자·병합 읽기 (XlsxRead)
  menu.js                 공통 위쪽 메뉴 연결 — 모든 화면의 홈·이용자·출석·식수… 링크를 실제 화면으로 맞추고, 모드 띠를 넣어요
  xlsx-lite.js            엑셀(.xlsx) 파일 만들기 — 병합·테두리·제목 (XlsxLite)
  db-config.js            저장 위치 설정: local(브라우저) / supabase
  db.js                   Supabase 연결: 로그인, 표 읽기·쓰기 (TodayMeal.db)
supabase/                 Supabase 표 정의 (migrations/*.sql)와 설정 방법 (README.md)
orgs/                     기관 기본 설정 — 기관마다 파일 하나
  default.js              기본 설정 (기관 이름, 사업(운영 요일·대체식 요일), 재원, 운영 달력, 보고 주기(schedules))
  example-b.js            예시 기관 B (다른 부분만 적은 예)
settings/                 화면별 설정 칸 — 화면 담당자마다 파일 하나
  attendance.js           출석·식수 (화면별 설정 견본으로 봐도 돼요)
  budget.js               예산·보고 (사업 구분, 7% 한도, 체크카드 예외 사유, 증빙 종류)
  meals.js                식단·조리 (끼니, 메뉴 칸, 재료 단위, 보존식 채취자·폐기일)
  receiving.js            입고·검수 (냉장·냉장 생선·육류·냉동 배송 온도 기준, 생선·육류로 볼 품목, 기본 검수자, 식자재 업체와 업체별 검수서 양식)
  daily-log.js            운영일지 (일지 양식, 연간 목표, 실비 단가, 조리 인력·교육, 밑반찬 운영·배달표 제목)
settings.html/.css/.js    기관 설정 화면 (공통)
meals.html                식단 작성 · 조리계획서 · 조리실 화면 (?tab=plan&view=kitchen)
receiving.html            입고·검수 (입고 사진, 거래내역서 읽기·검수, 검수 기록)
daily-log.html            운영일지 (사업별 일지, 위생교육·운영회의·만족도, 인력·교육)
print.html                인쇄 (등록된 양식을 골라 A4 그대로 인쇄)
meal/                     식단·일지 구역 공통 (위 네 화면이 함께 씀)
  store.js                저장소 MealStore — 지금은 이 브라우저, 저장 어댑터만 바꾸면 공용 저장소로
  common.js               MealUI — 상단 메뉴, 날짜, 켜 둔 사업·끼니, 기관 설정 읽기, 보건증 상태(위생관리 기록), 사진 넣기
  forms.js                MealForms — 인쇄 양식 등록 (각 화면이 meal/forms-<이름>.js 로 양식을 넣음)
  forms-menu.js           양식: 주간 식단표 · 주방 식단 · 조리계획서 · 보존식 라벨
  forms-receiving.js      양식: 입고 물품 사진(A4 6분할) · 식재료 검수 기록
  forms-log.js            양식: 운영일지 (무료·실비·밑반찬·기본형)
  log-calc.js             MealLog — 일계·월계·누계·달성률·수입금액 계산 (홈 대시보드도 쓸 수 있음: MealLog.overview(날짜))
  invoice-parse.js        InvoiceParse — 거래내역서(엑셀 .xlsx·.xls·CSV·PDF·사진) 읽기
  xls-read.js             XlsRead — 예전 엑셀(.xls) 칸 읽기 (외부 라이브러리 없음)
  vendor-formats.js       VendorFormats — 식자재 업체별 검수서 양식 (아워홈 검수서: 읽기·첨부 안내·그 양식 그대로 인쇄)
  meal.css / print.css    화면 공통 배치 / A4 인쇄 양식
  sample.js               처음 열 때 넣는 가짜 예시 데이터
vendor/                   외부 도구를 저장소 안에 넣어 둔 곳 — 인터넷이 없어도 화면이 열려요
  fonts/                  글꼴 (IBM Plex Sans KR 400·600·700, woff2). common.css 가 fonts.css 를 불러요. 라이선스는 OFL-IBMPlexSansKR.txt
  pdfjs/                  PDF 읽기 (거래내역서, 기관 양식 일지)
  pdf-lib/                PDF 만들기 (기관 양식 일지)
  supabase/               기관 DB 연결 (이용자 관리·위생관리·배달)
  xlsx.full.min.js        엑셀 읽기·만들기 (이용자 관리)
  (인터넷이 있어야 하는 것: 입고·검수 「사진 글자 읽기」(tesseract), 배달 주소 찾기(카카오))
supabase/meal.sql         식단·일지 공용 저장소 테이블 설계 (아직 화면과 연결 안 함)
docs/meal-backend.md      위 테이블·API·저장 어댑터 설명
users-sample.js           이용자 명단 예시와 읽기 (UsersSample) — 이용자 관리와 출석·식수가 같은 명단을 써요. 기관 이름·자치구·정원은 기관 설정에서 읽어요
health-records.js         보건증 기록 하나 (HealthRecords) — 위생관리가 쓰고 운영일지가 읽어요. 재검진 30일 전부터 알려요
users-db.js · users.js    이용자 관리 저장소(UsersDB)와 화면
meal-data.js              출석·안부확인·식수 집계 공통 데이터 (MD) — 이용자 관리 명단을 읽고 기록을 이 브라우저에 저장
index.html · home.js      홈 — 출석(MD)·식단·운영일지·검수(MealStore)·보건증(HealthRecords)·보고 주기(TodayMeal.org().schedules)를 읽어 오늘 출석, 오늘 챙길 일(급한 순), 오늘 식수·식단, 이번 달 식수를 계산해요. 홈은 저장하지 않아요
AGENTS.md · CLAUDE.md     AI 도구(Codex·Claude Code)가 먼저 읽는 약속 — 초보 교육생과 일하는 법, 되돌리기, 지킬 규칙 (CLAUDE.md는 AGENTS.md를 불러요)
start.html · start.js     「우리 기관으로 시작하기」 — 기관 이름·사업·정원·요일·동주민센터를 넣고 예시 자료 없이 우리 기관 시험으로 시작
check.html                준비 확인 — 브라우저·저장소·글꼴·화면 폭·AI 도구 연결 (check-ai.js 는 AI가 컴퓨터마다 만들고 git에는 안 올려요)
practice/                 실습 과제 카드(README.md), 과제별 완료본(done/1~4, 앞 과제까지 누적), 성공 화면 사진(img/)
scripts/practice-done.py  완료본 다시 만들기 · scripts/practice-shots.js 성공 화면 사진 다시 찍기 (강사용)
docs/file-map.md          하고 싶은 일 → 고칠 곳 (파일 지도)
docs/prepare-*.md         교육 준비 안내 (개인·기관 업무용 노트북) · docs/it-request.md 전산 담당자 요청서
```

### 이용자 명단을 읽을 때 (`users-sample.js`)

이용자 명단이 필요한 화면은 따로 가짜 명단을 만들지 않고 이용자 관리 명단을 읽어요.

```js
var S = UsersSample.local(TodayMeal.todayYmd());   // 이 브라우저에 저장된 명단 (없으면 예시 기관 명단을 만들어 저장)
S.users      // [{ no: "M0012", name: "김○○", svc: "dining", status: "이용", regDate, endDate, hist, phone, dong, … }]
S.settings   // 이용자 관리 설정 (관할 동주민센터 centers 등)
```

- 출석·식수(`meal-data.js`)는 이 명단에서 「이용」·「종결」인 분을 사업별로 나눠 써요. 회원번호의 숫자(M0012 → 12)가 출석부 번호예요.
- 운영 모드(기관 DB 연결)에서는 명단이 기관 DB에 있어서 이 함수로 읽지 않아요. 출석·식수는 1.1에서 기관 DB에 연결해요.

## 기관 설정 화면에서 정하는 것

| 메뉴 | 내용 | 누가 쓰나 |
|---|---|---|
| 기관 정보 | 기관명, 자치구, 기관장, 주소·전화, 회계연도 시작 월 | 모든 화면·보고서 |
| 조직·결재선 | 팀 목록, 팀마다 결재선 여러 개(칸 직위·결재자·순서) | 보고서 결재란 |
| 사업 | 경로식당·실비급식·도시락·치료식·밑반찬 운영 여부, 보고서에 쓸 이름, 정원, 1식 단가, 운영 요일, 대체식 요일 | 모든 화면 |
| 운영 달력 | 해마다 공휴일·휴관일과 특식일 (날짜·이름) | 출석·식수, 식단·일지, 예산, 위생관리 |
| 재원·지출 종류 | 쓰는 재원과 보고서 이름, 지출 종류 목록 | 예산·보고 등 |
| 보고 주기 | 보고서마다 주기·마감일·알림 | 알림, 보고 |
| 보고 양식 | 기관 엑셀 양식 올리기 → 칸마다 값 연결 → 표 영역 → 서식·거르기 → 미리보기 | 보고서 내보내기 |
| 권한·기록 | 직원 팀·권한, 바뀐 기록 | 전체 |
| 화면별 설정 | 각 화면 담당자가 `settings/<화면>.js`로 넣은 칸 | 그 화면 |

## 화면에서 기관 설정 읽기

화면은 아래 순서로 불러옵니다.

```html
<script src="config.js"></script>            <!-- 기관 DB 연결 정보 (비어 있으면 브라우저 저장) -->
<script src="core/todaymeal.js"></script>
<script src="orgs/default.js"></script>
<script src="settings/내화면.js"></script>   <!-- 내 화면 설정 칸이 있으면 -->
<script src="내화면.js"></script>
```

```js
var org = TodayMeal.org();                    // 기관명, 사업(programs), 재원(funds) — 기관 설정 화면에서 바꾼 값이 반영됨
org.programs.forEach(function (p) { ... });   // { key: "dining", name: "경로식당" } (name 은 보고서에 쓸 이름)
TodayMeal.setting("attendance.closeTime");    // 내 화면 설정 값 (저장한 값이 없으면 기본값)
TodayMeal.calendar();                         // 운영 달력 { holiday: { "2026-10-09": "한글날" }, special: { "2026-10-02": "노인의날 특식" } }
org.schedules;                                // 보고 주기 [{ name, cycle: "월"|"분기"|"반기"|"연", due: 마감일, remind: 며칠 전 알림 }] (기관 설정 → 보고 주기)
org.fyStart;                                  // 회계연도 시작 달 (1·3·7, 기본 1) — 분기·반기를 이 달에 맞춰 나눠요
TodayMeal.mealType("dining", "2026-10-09");   // 그날 식사: "meal" 일반식 · "special" 특식 · "sub" 대체식 · "off" 급식 없음
```

### 그날 급식이 있는지 (`TodayMeal.mealType`)

쉬는 날·특식일·대체식일을 화면마다 따로 셈하지 않고 `TodayMeal.mealType(사업, 날짜)`로 물어요. 기관 설정의 운영 달력과 사업의 운영 요일·대체식 요일로 정해요.

- **대체식은 사업이 아니라 그날의 식사 종류예요.** 사업마다 「대체식 요일」을 정해요. (예시: 경로식당 토요일, 도시락 토·일요일, 밑반찬 없음)
- 운영 요일이면 `meal`, 그날이 특식일이면 `special`, 대체식 요일이면 `sub`, 나머지는 `off`예요.
- 대체식 요일이 있는 사업은 공휴일·휴관일에 `sub`(운영 요일이나 대체식 요일일 때)예요. 대체식 요일이 없는 사업은 공휴일에도 운영 요일대로 나가요.
- 요일은 기관 설정과 같이 **월=0 … 일=6**이에요. (자바스크립트 `getDay()`는 일=0이라 달라요)

## 모드와 '오늘' (`TodayMeal.today()`)

교육장에서 모두 같은 화면을 보도록, 오늘한끼에는 세 가지 모드가 있어요.

| 모드 | `TodayMeal.mode()` | '오늘' | 저장 |
|---|---|---|---|
| 체험 (처음 열면 이 모드) | `"demo"` | 교육 기준일 **2026-10-13 (화)** 로 고정 | 이 브라우저 |
| 우리 기관 시험 | `"trial"` | 실제 오늘 | 이 브라우저 |
| 기관 DB 연결 | `"live"` (`config.js`에 Supabase 값이 있을 때) | 실제 오늘 | 기관 DB |

- **'오늘'은 꼭 공통 함수로 구해요.** 화면에서 `new Date()`로 오늘 날짜를 구하면 체험 중에 화면마다 날짜가 달라져요.
  - `TodayMeal.today()` — 오늘 `Date`. 순서: 주소의 `?date=2026-10-15` → 체험이면 교육 기준일 → 실제 오늘
  - `TodayMeal.todayYmd()` — 같은 날을 `"YYYY-MM-DD"`로
  - `TodayMeal.baseToday()` — 주소의 `?date=`를 빼고 본 오늘. 예시 자료를 만들 때, 「오늘로」 버튼에 써요
  - `TodayMeal.now()` — 오늘 날짜 + 지금 시각. 기록 시각에 써요. 체험에서는 시각도 오전 10:20으로 고정돼요 (어느 PC에서 언제 열어도 같은 화면)
  - 저장 시각(`updated_at` 같은 서버 기록)처럼 실제 시각이 필요한 곳은 `new Date()`를 그대로 써요.
- **예시 자료는 체험일 때만 채워요.** 화면이 비어 있을 때 예시 이용자·식단·기록을 넣기 전에 `TodayMeal.useExamples()`를 봐요(체험일 때만 `true`). 우리 기관 시험은 빈 상태로 시작해요.
- 체험·시험 중에는 `core/menu.js`가 화면 맨 위에 **모드 띠**를 넣어요. 체험 중에는 「우리 기관으로 시작하기」(`start.html`)와 「체험 처음으로 되돌리기」, 시험 중에는 「체험으로 돌아가기」 버튼이 있어요.
- `start.html`(「우리 기관으로 시작하기」)은 기관 이름·사업·정원·요일·동주민센터를 받아 `TodayMeal.reset("trial")`로 다시 연 뒤 기관 설정과 이용자 관리 설정에 저장해요. 넣은 값은 다시 여는 동안 `sessionStorage`의 `todaymeal.start.pending`에 잠깐 맡겨요(지우기 목록에 일부러 넣지 않아요).
- `TodayMeal.reset("demo")`는 이 브라우저의 오늘한끼 기록을 모두 지우고 그 화면을 다시 열어요. (`"trial"`이면 지운 뒤 우리 기관 시험 모드로 시작해요.) 지우기는 다시 열린 화면에서 다른 스크립트보다 먼저 해요.

### 새 저장소를 만들면 목록에 더해요

「체험 처음으로 되돌리기」는 `core/todaymeal.js` 맨 위의 `STORAGE` 목록에 있는 것만 지워요.
**새 화면이 `localStorage`·`sessionStorage`·IndexedDB에 저장하면 그 이름을 목록에 꼭 더해요.** (끝이 `*`이면 그 글자로 시작하는 이름 모두)

```js
var STORAGE = {
  local:   ["todaymeal.mode", "ohk-users-v1", "todaymeal.attendance.*", "todaymeal.meal.*", …],
  session: ["todaymeal.driverPin", …],
  idb:     ["todaymeal-meal", "onulhankki-hygiene", "onul-journal"]
};
```

## 위쪽 메뉴 (`core/menu.js`)

모든 화면의 위쪽 메뉴(홈 · 이용자 · 출석·식수 · 식단·일지 · 검수·위생 · 배달 · 예산·보고)는 `core/menu.js`가 한 곳에서 맞춥니다.

- 화면 HTML 맨 아래 `</body>` 바로 위에 `<script src="core/menu.js"></script>` 한 줄을 넣습니다. 하위 폴더 화면은 `../core/menu.js`.
- 위쪽 메뉴 모양은 각자 만든 그대로 두고, **메뉴 글자를 보고 링크만** 실제 화면으로 바꿉니다. 지금 화면이 속한 메뉴에 밑줄(`aria-current="page"`)을 붙입니다.
- 보이는 위쪽 메뉴가 없는 화면(로그인 전 등)에는 같은 디자인의 메뉴 띠가 들어갑니다.
- **새 화면을 만들면** `core/menu.js`의 `MENU`에서 그 화면이 속한 메뉴의 `pages`에 파일 이름을 더합니다. (공통 담당에게 요청)
- 배달원용(`driver.html`)처럼 직원 메뉴가 보이면 안 되는 화면은 이 줄을 넣지 않습니다.

## 화면 모듈을 만들 때 지킬 것

1. 기관 이름, 사업·재원 목록, 팀·결재선, 기준 시각·일수, 목록, 보고 양식처럼 **기관마다 다를 수 있는 값은 코드에 직접 쓰지 않습니다.** 공통 값은 `TodayMeal.org()`, 내 화면 값은 `TodayMeal.setting()`에서 읽습니다.
2. 새 값이 필요하면 먼저 "이 값은 기관 설정으로 만들까요?"를 사용자(기관 담당자)에게 물어보고, 내 화면 값이면 아래처럼 `settings/<화면>.js`에 칸을 만듭니다.
3. 영문 약속어(사업: `dining` 경로식당(무료급식), `paiddining` 실비급식(실비 경로식당), `lunchbox` 도시락, `therapeutic` 치료식, `sidedish` 밑반찬 / 재원: `city` 시보조금, `district` 구보조금, `self` 자부담)는 모든 기관이 똑같이 씁니다. 화면에 보이는 이름만 기관마다 바뀝니다.
   - 기관 설정에서 **끈 사업은 설정 화면 말고는 어디에도 나오지 않아야 합니다.** 사업 목록은 꼭 `TodayMeal.org().programs`(켜 둔 사업만)에서 꺼내 씁니다.
4. 저장 키에는 기관 id를 붙입니다. 예) `todaymeal.attendance.v1.seoul-a`
5. `core/`와 `settings.js`는 공통 담당만 고칩니다. 고칠 일이 있으면 공통 담당에게 요청합니다.

## 기관 설정에 내 화면 설정 넣기

기관 설정 화면(`settings.html`)은 누구나 자기 화면의 설정 칸을 넣을 수 있습니다. **`settings.js`는 고치지 않고**, 자기 브랜치에서 파일 하나만 만들면 됩니다.

1. `settings/<화면>.js` 파일을 만듭니다. (예·견본: `settings/attendance.js`)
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
| `date` | 날짜 고르기 (`YYYY-MM-DD`) | |
| `textarea` | 여러 줄 글 | |
| `select` | 목록에서 하나 고르기 | `options`, `empty`(비워 둘 때 글자) |
| `radio` | 동그라미 중 하나 고르기 | `options` |
| `checkbox` | 켜기·끄기 | |
| `days` | 요일 고르기 (월=0 … 일=6) | |
| `list` | 줄을 더하고 빼는 표 | `fields`(줄 안의 칸들), `addLabel` |
| `id` | 화면에 안 보이는 줄 고유번호 (`list` 안에서만) | 줄을 추가하면 자동으로 만들어짐. 이름이 바뀌어도 기록이 끊기지 않게 할 때 씀 |

- 모든 칸에 `key`, `label`, `"default"`, `help`(설명)를 적을 수 있습니다.
- `options`는 `["가", "나"]`, `[["값", "보일 글자"], ...]`, 또는 기관 설정에서 가져오는 이름 `"programs"`(운영 사업) `"funds"`(재원) `"teams"`(팀) `"staff"`(직원) 중 하나를 씁니다.
- 기관 공통 값(기관명, 사업, 재원, 팀·결재선)은 다시 만들지 말고 `TodayMeal.org()`나 `options: "programs"`처럼 가져다 씁니다.
- 지금은 미리보기라서 설정이 그 브라우저에만 저장됩니다. 공용 저장소가 정해지면 `core/todaymeal.js`의 저장·읽기 부분만 바뀌고, 각자 만든 `settings/<화면>.js`는 그대로 씁니다.

## 기관 기본 설정 파일 (`orgs/`)

기관 설정 화면에서 아직 아무것도 저장하지 않았을 때 쓰는 기본값입니다.

```js
TodayMeal.registerOrg({
  id: "seoul-a",            // 영문 kebab-case
  "extends": "default",     // 기본 설정을 이어받고 다른 부분만 적음
  name: "○○노인복지관",
  programs: [ { key: "dining", name: "경로식당" }, { key: "lunchbox", name: "도시락" } ]
});
```

- 객체는 깊게 합치고, 배열(`programs` 등)은 통째로 바꿉니다. 값에 `null`을 넣으면 그 항목을 지웁니다.
- 기관 고르기: 주소에 `?org=seoul-a`를 붙이거나, 마지막으로 고른 기관이 그 브라우저에 기억됩니다.

## 데이터 저장 (1.0은 이 브라우저, 기관 DB는 1.1)

- **1.0은 모든 화면이 이 브라우저에만 저장합니다.** `config.js`와 `core/db-config.js`는 비워 둡니다. 직원 로그인이 없어서 기관 DB를 연결하면 주소를 아는 누구나 자료를 볼 수 있기 때문입니다.
- 기관 DB(Supabase) 설계는 [supabase/README.md](supabase/README.md)에 있습니다. 1.1에서 로그인·권한과 함께 연결합니다.
- `core/db-config.js`가 `local`이면 브라우저에만, `supabase`면 Supabase에 저장합니다. 화면 코드는 같은 함수로 둘 다 지원합니다.
- 1.1용 새 표는 `supabase/migrations/`에 새 SQL 파일로 추가하고, 모든 표에 `org_id`와 행 수준 보안(RLS)을 넣습니다.
- 예: 예산·보고(`budget.js`)는 로그인 → 내 기관 → 기관 설정(`org_settings`) → 예산 기록 순서로 읽고, 바뀐 기록만 한 줄씩 저장합니다.

## 아직 안 되는 것 (미리보기 단계)

- **기관 설정 화면의 Supabase 저장**: 표(`org_settings`)와 읽기(`TodayMeal.db.loadSettings`)는 준비됐고, 기관 설정 화면(`settings.js`)의 저장 버튼을 Supabase에 연결하는 일이 남았습니다. (공통 작업)
- **채운 엑셀 내려받기**: 보고 양식은 채운 모습을 화면에서 미리 보는 데까지 됩니다. 원본 서식을 지키며 값을 채워 저장하는 기능은 다음 단계입니다. 그래서 기관 설정의 「보고 양식」·「권한·기록」에는 **준비 중** 표시가 붙어요 (`settings.js` 의 `SECTIONS` → `soon`).
- **같은 구 양식 나눠 쓰기**: 기관 DB가 있어야 해서 준비 중이에요.
- **식사제공/운영일지(기관 양식)** (`journal/`): **실험** 단계예요. 지어낸 예시 기록(`journal/js/fake-data.js`)으로 채우고, 출석·식단 기록과는 아직 이어지지 않았어요. 전체 화면에만 걸려 있어요.
- 한글(.hwp)·예전 엑셀(.xls) 양식은 아직 올릴 수 없습니다.
