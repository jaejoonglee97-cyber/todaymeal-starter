# 어디를 고치면 되나요 (파일 지도)

**하고 싶은 일 → 고칠 곳 → 확인할 화면** 표예요. 교육생도, AI 도구(Claude Code·Codex)도 같이 봐요.

- 「코드 없이」 칸에 길이 있으면, 화면에서 바로 바꿀 수 있어요. AI에게 부탁하지 않아도 돼요.
- 「코드로」 칸은 AI에게 부탁할 때 고칠 파일이에요. 처음 값(기본값)이 바뀌어요.
- 기관 기본 설정이나 예시 자료를 바꾼 뒤에는 **화면 맨 위 「체험 처음으로 되돌리기」** 를 누르고 확인해요. 브라우저가 예전 값을 기억하고 있어서예요.

---

## 기관과 사업

| 하고 싶은 일 | 코드 없이 | 코드로 | 확인할 화면 |
|---|---|---|---|
| 예시 자료 없이 우리 기관 값으로 시작하기 | 체험 중 화면 맨 위 「우리 기관으로 시작하기」 | `start.html`·`start.js` (넣은 값은 기관 설정에 저장돼요) | `start.html`, 모든 화면 맨 위 「우리 기관 시험 중」 |
| 기관 이름·지역(자치구)·기관장 바꾸기 | 기관 설정 → 기관 정보 | `orgs/default.js` 의 `name`·`region`·`head` | `users.html` 위 기관 이름 줄, 안부확인 「안내 예시」, `settings.html` |
| 사업 켜고 끄기 (경로식당·도시락·밑반찬·실비급식·치료식) | 기관 설정 → 사업 | `orgs/default.js` 의 `programs` → `on` | 출석·식수 위쪽 사업 단추, 식단 화면 사업 탭 |
| 정원 바꾸기 | 기관 설정 → 사업 | `orgs/default.js` 의 `programs` → `capacity` | `users.html` 한눈에 보기의 정원 카드, 식수 집계의 계획 인원 |
| 운영 요일 바꾸기 (예: 밑반찬 수요일 → 목요일) | 기관 설정 → 사업 | `orgs/default.js` 의 `programs` → `days` (월=0, 화=1 … 일=6) | 출석 체크 날짜 옆 안내 (`attendance.html?date=2026-10-15`), 홈 「○요일에 나가요」, 식단 화면 |
| 대체식 요일 바꾸기 (예: 도시락 토·일요일) | 기관 설정 → 사업 → 대체식 요일 | `orgs/default.js` 의 `programs` → `subDays` (운영 요일과 겹치지 않게) | 출석 체크 날짜 옆 「대체식이 나가는 날이에요」, 식단 화면의 「대체식」 끼니 |
| 공휴일·휴관일·특식일 더하기 (해마다) | 기관 설정 → 운영 달력 | `orgs/default.js` 의 `calendar` (`date`·`kind: "holiday"` 또는 `"special"`·`name`) | 출석 체크 날짜 옆 안내, 식수 집계, 식단 화면, 운영일지 |
| 1식 단가 바꾸기 | 기관 설정 → 사업 | `orgs/default.js` 의 `programs` → `price` | 식수 집계 「보조금 집행 추정」 |
| 재원 이름 바꾸기 (시보조금·구보조금·자부담) | 기관 설정 → 재원 | `orgs/default.js` 의 `funds` | `settings.html` |

## 이용자 관리 (`users.html`)

| 하고 싶은 일 | 코드 없이 | 코드로 | 확인할 화면 |
|---|---|---|---|
| 관할 동주민센터 이름·전화 | 이용자 관리 → 설정 → 관할 동주민센터 | `users-sample.js` 의 `defaults()` → `centers` | 이용자 관리 설정, 안부확인 사례의 「관할 동주민센터」 |
| 선정 기준(1~4순위) 문구 | 이용자 관리 → 설정 → 대상자 선정기준 | `users-sample.js` 의 `defaults()` → `criteria` | 이용자 관리 설정 |
| 이용자 구분 목록 (수급자·차상위·기타·일반) | — | `users.js` 의 `TYPES` | 이용자 등록 창 |
| 종결 사유·서비스 변경 사유 목록 | — | `users.js` 의 `END_REASONS`·`CHANGE_REASONS` | 이용자 수정 창 |
| 처음 들어 있는 예시 명단 (130명, 체험일 때만) | — | `users-sample.js` 의 `seed()` | `users.html`, 출석 체크 (출석·식수도 이 명단을 읽어요) |
| 명단 화면 모양 | — | `users.html`·`users.js` | `users.html` |

## 출석·식수 (`attendance.html` · `welfare-check.html` · `meal-count.html`)

세 화면이 `meal-data.js` 하나를 같이 써요. 명단은 이용자 관리에서 읽어요.

| 하고 싶은 일 | 코드 없이 | 코드로 | 확인할 화면 |
|---|---|---|---|
| 안부확인 시작 기준 (결석 당일 / 2일 연속) | 기관 설정 → 출석·식수 | `settings/attendance.js` 의 `welfareStart` | `welfare-check.html` |
| 결석 사유 목록 | — | `meal-data.js` 의 `REASONS`·`KNOWN_REASONS` | 출석 체크에서 결석을 누른 뒤 「사유」 |
| 안부확인 조치 목록 (이상 없음·재방문 필요 …) | — | `meal-data.js` 의 `ACTIONS` | 안부확인 기록 창 |
| 출석 체크 명단에 표시 더하기 | — | `attendance.html` 의 `rowHtml` (명단 한 줄을 그리는 곳) | `attendance.html` |
| 안부 전화 안내 문구 | 기관 이름·사업 이름은 기관 설정에서 채워요 | `welfare-check.html` 의 「안내 예시」 | 안부확인 사례 → 「기록 +」 → 전화 단계 |
| 식수 집계 카드·그래프 | — | `meal-count.html` | `meal-count.html` |

## 식단·일지 · 검수·위생

| 하고 싶은 일 | 코드 없이 | 코드로 | 확인할 화면 |
|---|---|---|---|
| 끼니(조식·중식·석식)·메뉴 칸 수·영양사 이름 | 기관 설정 → 식단·조리 | `settings/meals.js` | `meals.html` |
| 배송 온도 기준·검수자·식자재 업체 | 기관 설정 → 입고·검수 | `settings/receiving.js` | `receiving.html` |
| 운영일지 양식·연간 목표·실비 단가·조리 인력 | 기관 설정 → 운영일지 | `settings/daily-log.js` | `daily-log.html` |
| 보건증 (검진일·재검진 알림) | 위생관리 → 보건증 기록 | `health-records.js` (예시 기록 `example`, 알림 30일 `SOON_DAYS`) | `hygiene.html#health`, 운영일지 「인력·교육」 |
| 위생 점검 항목 더하기·끄기 | 위생관리 → 점검 항목 설정 | `hygiene.js` 의 `DEFAULT_CHECKLIST` (항목마다 겹치지 않는 id, 한 번 정한 id는 바꾸지 않아요) | `hygiene.html` 위생관리점검표 |
| 보존식 일일 위생 확인 항목 | — | `hygiene-common.js` 의 `DAY_CHECKS` | `hygiene.html` 보존식 |
| 보존식 급식 구분 (경로식당 중식·도시락 대체식 …) | 기관 설정 → 사업 (켜 둔 사업과 대체식 요일에서 만들어요) | `hygiene-common.js` 의 `mealKinds` | `hygiene.html` 보존식, `samples.html` |
| 인쇄 양식 (식단표·조리계획서·검수 기록·운영일지) | — | `meal/forms-*.js` | `print.html` |

## 예산·보고 · 공통

| 하고 싶은 일 | 코드 없이 | 코드로 | 확인할 화면 |
|---|---|---|---|
| 정산서 사업 구분·집행 한도·증빙 종류 | 기관 설정 → 예산·보고 | `settings/budget.js` | `budget.html` |
| 배달 화면 안내 문구 (기관 DB를 연결하지 않았을 때) | — | `delivery.html`·`driver.html` 의 `dbGuide` | `delivery.html`, `driver.html` |
| 위쪽 메뉴 순서·이름 (예: 배달 메뉴 숨기기) | — | `core/menu.js` 의 `MENU` (바꾸기 전에 AI가 먼저 물어봐요) | 모든 화면 위쪽 메뉴 |
| 홈 화면 배치·문구 | — | `index.html` (배치) · `home.js` (숫자 계산·카드 문구) | `index.html` |
| 보고 마감일 바꾸기 (예: 정산서 15일 → 20일) | 기관 설정 → 보고 주기 | `orgs/default.js` 의 `schedules` (`cycle`·`due`·`remind`) | 홈 「오늘 챙길 일」의 「○○ 마감」 줄 |
| 색·글꼴·버튼 모양 | — | **바꾸지 않아요.** 모든 화면이 `common.css` 하나를 같이 써서, 여기를 바꾸면 전부 바뀌어요 ([DESIGN.md](../DESIGN.md)) | — |
| 체험 기준 날짜 (2026년 10월 13일) | — | **바꾸지 않아요.** 교육장에서 모두 같은 화면을 보려고 고정했어요 | — |

---

**표에 없으면** AI에게 "○○를 바꾸고 싶은데 어느 파일을 고치면 돼?"라고 먼저 물어봐요. 화면과 파일이 어떻게 이어지는지는 [MODULES.md](../MODULES.md)에 있어요.
