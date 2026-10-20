# Supabase 연결과 Vercel 배포

## 1. Supabase 프로젝트 만들기

1. [supabase.com](https://supabase.com)에서 새 프로젝트를 만듭니다. 지역(Region)은 **Northeast Asia (Seoul)** 을 고릅니다.
2. **SQL Editor**에서 아래 파일을 **순서대로** 하나씩 붙여 넣고 실행합니다. 여러 번 실행해도 괜찮습니다.

   | 순서 | 파일 | 만드는 것 |
   |---|---|---|
   | 1 | `meal_menus.sql` | 식단표(`meal_menus`) |
   | 2 | `hygiene.sql` | 위생관리 테이블 4개, 보건증 파일 저장소 |

## 2. 로그인 없음

화면에 로그인이 없습니다. **화면 주소를 아는 사람은 누구나 기록과 보건증 파일을 보고 고칠 수 있습니다.** 주소는 직원끼리만 나눕니다.

## 3. 화면에 연결 정보 넣기

**Project Settings → API** 에서 `Project URL`과 `anon public` 키를 복사해 저장소의 `config.js`에 넣습니다.

```js
window.ONUL_CONFIG = {
  supabase: {
    url: 'https://xxxx.supabase.co',
    anonKey: 'eyJ...',
  },
};
```

- publishable 키(`sb_publishable_…`)는 브라우저에 보여도 되는 키입니다.
- **`service_role` 키는 절대 넣지 않습니다.** 이 키는 모든 권한을 우회합니다.

## 4. Vercel 배포

1. Vercel에서 이 GitHub 저장소를 가져옵니다(Import).
2. Framework Preset은 **Other**, 빌드 명령과 출력 폴더는 비워 둡니다.
3. `배포주소/hygiene` 로 들어가면 위생관리 화면이 열립니다.

## 저장 방식

| 상황 | 동작 |
|---|---|
| `config.js`가 비어 있음 | 이 브라우저에만 저장 (예시 데이터로 시작) |
| `config.js`가 있음 | Supabase에 저장 |
| 인터넷이 끊김 | "연결하지 못했어요" 안내, 입력 잠김 |

Supabase에는 예시 데이터를 넣지 않습니다. 처음에는 빈 화면에서 시작합니다.

## 테이블

| 테이블 | 내용 |
|---|---|
| `hygiene_settings` | 위생관리 설정 (점검 항목 끄기·추가). 기관 전체 공통 |
| `hygiene_checklists` | 위생관리점검표, 하루 한 줄 (`check_date`) |
| `preserved_samples` | 보존식 기록표, 보존식 한 건에 한 줄. 144시간 전에는 폐기 기록이 저장되지 않습니다. |
| `meal_menus` | 식단표, 날짜·급식 구분마다 한 줄. 식단·일지 화면이 쓰고, 보존식 기록표가 식단을 여기서 불러옵니다. |
| `health_certificates` | 보건증 기록, 종사자 한 명에 한 줄. 스캔 파일은 `health-certificates` 저장소(비공개)에 둡니다. |

---

## 예산·보고 (budget) 표 — 제안 단계, 팀과 맞출 예정

> **지금 팀 규칙(위 2번 "로그인 없음", `config.js`, `supabase/<화면>.sql`)과 방식이 달라요.**
> 예산·보고 SQL은 `supabase/migrations/`에 **로그인 + 기관별 권한(RLS)** 방식으로 만들어 두었고, 화면(`budget.html`)은 `core/db-config.js`가 비어 있어서 **아직 브라우저에만 저장**해요.
> 실제 프로젝트(`toktok2-dot's Project`)에 이 SQL을 실행하기 전에 로그인 여부와 파일 위치를 팀과 맞춰서 고칠게요. 그 전에는 **실행하지 마세요.**

오늘한끼는 Supabase(PostgreSQL)에 데이터를 저장합니다. 여러 복지관이 **한 프로젝트를 함께** 쓰고, 모든 표는 `org_id`로 기관을 나눕니다. 행 수준 보안(RLS)이 켜져 있어서 직원은 **자기 기관 데이터만** 보고, '보기만' 권한은 저장할 수 없습니다.

### 처음 한 번 (관리자)

1. Supabase에서 프로젝트를 만듭니다.
2. **SQL Editor**에서 `migrations/` 파일을 이름 순서대로 실행합니다.
   - `20261016000001_common_orgs.sql` — 공통: 기관, 직원, 기관 설정 (공통 작업)
   - `20261016000002_budget.sql` — 예산·보고
   - 여러 번 실행해도 괜찮게 만들어 두었습니다.
3. 기관을 등록합니다.
   ```sql
   insert into public.orgs (id, name, gu) values ('seodaemun-senior', '○○노인복지관', '서대문구');
   ```
4. **Authentication → Users**에서 직원 계정(이메일·비밀번호)을 만들고, 기관과 연결합니다.
   ```sql
   insert into public.org_members (org_id, user_id, role, display_name)
   values ('seodaemun-senior', '<Users 화면의 User UID>', 'admin', '김○○');   -- admin / staff / viewer
   ```
   이후 직원 추가·권한 변경은 기관 관리자(admin)가 할 수 있습니다.
5. `core/db-config.js`에 주소와 anon 키를 넣습니다. (**Project Settings → API**)
   ```js
   window.TODAYMEAL_DB = { provider: "supabase", supabaseUrl: "https://xxxx.supabase.co", supabaseAnonKey: "eyJ..." };
   ```
   실제 값은 저장소에 올리지 말고 배포할 때만 넣습니다. `provider: "local"`이면 지금처럼 브라우저에만 저장합니다.

### 표 목록

| 표 | 내용 | 키 |
|---|---|---|
| `orgs` | 기관 | `id` |
| `org_members` | 직원 ↔ 기관, 권한(admin·staff·viewer) | `org_id, user_id` |
| `org_settings` | 기관 설정 (메뉴 하나 = 한 줄, 값은 JSON) | `org_id, module` |
| `budget_expenses` | 지출 (통장 출금일, 비목, 증빙, 소명·승인) | `id` |
| `budget_receipts` | 교부(수령)·이자 | `id` |
| `budget_openings` | 연초 이월액 | `org_id, year, line_id` |
| `budget_quarter_lines` | 분기별 신청 인원, 잔액 발생 사유 | `org_id, year, quarter, line_id` |
| `budget_people` | 월별 이용 인원 | `org_id, month, line_id` |

이월액·잔액·정산서·7% 한도는 저장하지 않고 위 기록으로 화면에서 계산합니다.

### 권한 (RLS)

| | 보기 | 기록 쓰기 | 기관 설정·직원 관리 |
|---|---|---|---|
| 기관 관리자 `admin` | 자기 기관 | ○ | ○ |
| 담당자 `staff` | 자기 기관 | ○ | × |
| 보기만 `viewer` | 자기 기관 | × | × |
| 로그인 안 함 | × | × | × |

공통 함수 `is_org_member(org)`, `can_write_org(org)`, `is_org_admin(org)`를 새 표의 정책에도 그대로 씁니다.

### 새 화면의 표를 만들 때 (예산·보고 방식 제안 — 지금 팀 규칙은 TEAM-SUPABASE.md)

- 파일: `migrations/<날짜시각>_<화면>.sql` (예: `20261020000001_attendance.sql`). 이미 올라간 파일은 고치지 않고 새 파일을 추가합니다.
- 표 이름: `<화면 약속어>_<내용>` (예: `attendance_records`), 칸 이름은 영문 `snake_case`.
- 모든 표에 `org_id text not null references public.orgs(id)`, `updated_at` + `touch_updated_at()` 트리거, RLS 정책을 넣습니다. (`20261016000002_budget.sql` 아래쪽을 복사해 쓰면 됩니다)
- 이용자 개인정보(이름·주민번호·연락처·주소)가 들어가는 표는 따로 표시하고, 목록 화면에는 가린 이름만 보냅니다.
- 화면에서는 `TodayMeal.db.select / upsert / remove`로 읽고 씁니다. (`core/db.js`)

### 확인한 것

PostgreSQL 16에 Supabase의 `auth.uid()`·`authenticated` 역할을 흉내 내어 두 파일을 실제로 적용하고 확인했습니다.

- 두 번 적용해도 오류 없음
- 담당자: 자기 기관 쓰기 ○, 다른 기관 쓰기·수정 ×, 기관 설정 쓰기 ×
- 보기만: 읽기 ○, 쓰기 ×
- 로그인 안 함: 읽기 ×
- 값 검사: 출금일이 지급일보다 빠름, 없는 비목, 1일이 아닌 월 → 거부
- 예산·보고 화면을 이 DB에 붙여 로그인 → 지출·교부·인원·이월·비고 저장 → 새로고침 → 삭제까지 확인
