# 식단·일지 공용 저장소 설계 (Supabase)

식단 작성·조리계획서·입고 검수·운영일지·인쇄 화면은 **지금 그 브라우저에만 저장**합니다(`meal/store.js`의 `MealStore`).
같은 기관 직원이 함께 쓰려면 공용 저장소가 필요해서, 그때 쓸 테이블과 API를 미리 정해 둡니다.

- 테이블: [`supabase/meal.sql`](../supabase/meal.sql) — Supabase SQL Editor에 붙여 넣고 실행합니다. 여러 번 실행해도 됩니다.
- **아직 화면과 연결하지 않았습니다.** 연결하려면 아래 「저장 어댑터 만들기」대로 어댑터 하나만 만들면 되고, 화면 코드는 바꾸지 않습니다.

## 무엇을 확인했나

PostgreSQL 16에 Supabase의 `auth`·`storage`를 흉내 낸 최소 구성을 만들고 `meal.sql`을 두 번 실행했습니다(다시 실행해도 오류 없음).
이전 버전으로 만든 데이터베이스에 새 버전을 실행해 새 칸이 더해지는 것도 확인했습니다(업체 검수서 칸).
그다음 두 기관(관리자 1명, 담당자 1명)으로 로그인한 상태를 만들어 아래를 확인했습니다.

| 확인한 것 | 결과 |
|---|---|
| 다른 기관 표에 쓰기 / 읽기 | 쓰기 막힘, 읽으면 0건 |
| 담당자가 사업(단가 등) 바꾸기 | 0건 바뀜 (관리자만 가능) |
| `meal_log_stats` 일계·월계·누계 | 화면 계산과 같은 규칙으로 맞게 나옴 |
| `kitchen_staff_health` 보건증 상태 | 정상 · 알림(11개월) · 기한 지남 · 검진일 없음 |
| `item_history` 날짜 필요 품목 | 제조일자·소비기한 적은 품목만 표시, 직접 끈 품목은 꺼짐 |
| 사진 저장소 폴더 권한 | 내 기관 폴더만 올릴 수 있음 |
| 끼니 값·음수 단가·없는 사업 | 제약 조건으로 막힘 |

실제 Supabase 프로젝트에서는 아직 실행해 보지 않았습니다.

## 표 구조

모든 표에 `org_id`(기관 약속어, 예: `seoul-a`)가 있고, 로그인한 직원은 `staff_orgs`에 등록된 기관의 기록만 읽고 씁니다(RLS).
기관 설정·사업은 기관 관리자(`role = 'admin'`)만 바꿉니다.

```mermaid
erDiagram
    staff_orgs }o--|| auth_users : "직원"
    business_programs ||--o{ daily_meals : "사업별 식단"
    business_programs ||--o{ daily_logs : "사업별 운영일지"
    business_programs ||--o{ cooking_plans : "그날 조리 계획"
    recipes ||..o{ daily_meals : "메뉴 이름(name_key)으로 연결"
    inspections ||--o{ inspection_items : "검수 품목"
    inspection_items }o..|| item_history : "품목별 모음(뷰)"
    kitchen_staff ||--o{ staff_education : "연도별 교육 이수"
    kitchen_staff ||..|| kitchen_staff_health : "보건증 상태(뷰)"
    log_events }o..o{ daily_logs : "그날 일지 일계·월계·누계"
    meal_photos }o--|| business_programs : "입고·급식 사진"
```

| 요청서의 이름 | 테이블 | 화면 저장소(`MealStore`) |
|---|---|---|
| BUSINESS_CODE | `business_programs` (사업 약속어·이름·운영 여부·정원·운영 요일·1식 단가·일지 양식) | 기관 설정 「사업」 + `dailylog.templates` |
| DAILY_MEAL | `daily_meals` (사업·날짜·끼니·메뉴 칸·열량·동절기 특식) | `menus[사업][날짜][끼니]` |
| COOKING_PLAN | `recipes` (메뉴별 재료·1인량·조리방법) + `cooking_plans` (그날 총 계획 인원·조리 인력 확인) | `recipes`, `plans` |
| DAILY_LOG | `daily_logs` (식수 `meal_count`, 수입 `revenue`, 양식별 칸은 `data` jsonb) | `logs[사업][날짜]` |
| STAFF · HEALTH_CERTIFICATE | `kitchen_staff` + 뷰 `kitchen_staff_health` | 기관 설정 `dailylog.kitchenStaff` |
| HYGIENE_TRAINING | `staff_education` (연도별 교육 1·2 이수) + `log_events` (위생교육·운영회의·만족도 조사) | `education`, `events` |
| RECEIVING_PHOTO | `meal_photos` + 저장소 버킷 `meal-photos` | `photos` + IndexedDB |
| (검수) | `inspections` (업체 검수서 양식 `format`, 사업장 `site`, 검수시설·배송차량 `checks`), `inspection_items` (특이성 `mark`, 포장 `pack`·품질 `quality`, 보관 방법 `storage`), `item_overrides`, 뷰 `item_history` | `inspections`, `items` |
| SAMPLE_MEAL_INSPECTION | 이 설계에는 없음 — 위생관리 화면(`kikikim378` 브랜치)의 `preserved_samples`가 맡음 | — |
| 기관 설정 | `org_settings` (`section`: `org`, `meals`, `dailylog` …) | `todaymeal.settings.v1` |

- 식자재 업체는 기관마다 1년 입찰로 달라서, 업체별 검수서 양식은 화면 코드(`meal/vendor-formats.js`)에 두고 기관은 기관 설정에서 업체와 양식만 고릅니다. 지금 있는 양식: 아워홈 검수서(.xls), 자동으로 찾기.
- 위생관리 화면은 `meal_menus`(메뉴 날짜, `'경로식당 중식'` 같은 이름, 메뉴 배열)를 읽습니다. 같은 모양을 `daily_meals_for_hygiene` 뷰로 냅니다. 이름이 겹치지 않게 식단 표 이름은 `daily_meals`로 했습니다.
- 운영일지 계산 규칙(화면의 `meal/log-calc.js`와 같음): 식수가 1명 이상인 날을 1회, 월계는 그달 1일부터, 누계는 회계연도 시작 월(`org_settings` `org.fyStart`, 기본 1월)부터. SQL 함수 `meal_log_stats(org, program, date)`가 같은 값을 돌려줍니다.

## API (Supabase REST)

주소 앞부분은 `https://<프로젝트>.supabase.co/rest/v1`, 머리글에 `apikey`와 로그인 토큰(`Authorization: Bearer …`)을 넣습니다.
쓰기는 `POST` + `Prefer: resolution=merge-duplicates`(같은 키면 덮어쓰기)로 합니다.

| 화면 저장소 함수 | 요청 |
|---|---|
| `getMenu` / `menuRange` | `GET /daily_meals?org_id=eq.{org}&program=eq.dining&meal_date=gte.2026-10-12&meal_date=lte.2026-10-18` |
| `setMenu` | `POST /daily_meals?on_conflict=org_id,program,meal_date,meal_type` (빈 식단이면 `DELETE` 같은 조건) |
| `recipes` / `findRecipe` | `GET /recipes?org_id=eq.{org}&order=name` / `&name_key=eq.{키}` |
| `putRecipe` / `removeRecipe` | `POST /recipes?on_conflict=org_id,name_key` / `DELETE /recipes?id=eq.{id}` |
| `getPlan` / `setPlan` / `checkPlan` | `GET·POST /cooking_plans?on_conflict=org_id,program,plan_date` |
| `getLog` / `logs` / `prevLog` | `GET /daily_logs?org_id=eq.{org}&program=eq.{사업}&log_date=lte.{날짜}&order=log_date.desc&limit=2` |
| `setLog` | `POST /daily_logs?on_conflict=org_id,program,log_date` (`meal_count`, `revenue`, 나머지는 `data`) |
| 일계·월계·누계 | `POST /rpc/meal_log_stats` `{ "p_org": "…", "p_program": "dining", "p_date": "2026-10-15" }` |
| `events` / `putEvent` / `removeEvent` | `GET·POST·DELETE /log_events` (`kind=eq.hygiene` 등) |
| `education` / `setEducation` | `GET·POST /staff_education?on_conflict=org_id,edu_year,staff_name` |
| `inspections` / `putInspection` | `POST /inspections` 다음 `POST /inspection_items` (품목은 검수 id로 지우고 다시 넣기) |
| `itemMeta` / `setItemMeta` | `GET /item_history?org_id=eq.{org}&name_key=eq.{키}` / `POST /item_overrides` |
| `photos` / `addPhoto` / `removePhoto` | `GET·POST·DELETE /meal_photos` + 저장소 `POST /storage/v1/object/meal-photos/{org}/{kind}/{날짜}/{id}.jpg` |
| 보건증 알림 | `GET /kitchen_staff_health?org_id=eq.{org}&health_status=in.(warn,danger)` (스타터 1.0 화면은 이 뷰 대신 위생관리 보건증 기록(`health_certificates`)을 `health-records.js`로 읽어요. 만료 30일 전부터 알려요) |

## 저장 어댑터 만들기

`MealStore`는 저장 방식을 어댑터 하나로 모았습니다. 공용 저장소로 옮길 때는 같은 모양의 어댑터를 만들어 화면이 열릴 때 바꿔 끼웁니다.

```js
MealStore.useAdapter({
  name: "supabase",
  loadAll: function () { /* 모든 분야를 읽어 { menus, recipes, plans, logs, events, education, inspections, items, photos, meta } 로 */ },
  loadOne: function (domain) { /* 한 분야만 다시 읽기 */ },
  save: function (domain, value) { /* 바뀐 분야 저장 */ },
  putBlob: function (id, blob) { /* 사진 올리기 */ },
  getBlob: function (id) { /* 사진 받기 */ },
  deleteBlob: function (id) { /* 사진 지우기 */ },
  watch: function (onChange) { /* Supabase Realtime 으로 다른 직원이 바꾼 분야를 onChange(domain) 으로 알려 주기 */ }
});
```

- 지금 어댑터는 분야(`menus`, `logs` …)를 통째로 저장합니다. 공용 저장소에서는 통째로 쓰지 말고, `save(domain, value)`에서 바뀐 줄만 골라 위 API로 보내는 편이 안전합니다(여러 사람이 동시에 고칠 때 덮어쓰기 방지).
- `watch`를 Supabase Realtime(`postgres_changes`)에 연결하면, 조리실 화면의 「확인했어요」와 계획 인원이 다른 기기에도 바로 보입니다(지금은 같은 기기의 다른 탭까지만).

## 옮기기 (브라우저 → 공용 저장소)

1. 기관 설정 화면의 값(`localStorage`의 `todaymeal.settings.v1`)을 `org_settings`·`business_programs`·`kitchen_staff`로 옮깁니다.
2. `todaymeal.meal.v1.{기관}.{분야}`의 JSON을 위 표 모양대로 넣습니다. 사진은 IndexedDB `todaymeal-meal`에서 꺼내 버킷에 올립니다.
3. 처음 열 때 넣는 예시 데이터(`meal/sample.js`)는 옮기지 않습니다. 예시 이름은 모두 가린 이름(김○○)입니다.
