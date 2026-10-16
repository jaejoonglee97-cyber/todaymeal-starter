# 팀 작업 안내 · Supabase와 깃허브

오늘한끼는 모든 화면이 **Supabase 프로젝트 하나**에 기록을 모읍니다. 각자 맡은 화면의 표(테이블)를 만들고, 코드를 깃허브에 올리면 됩니다.

| 항목 | 값 |
|---|---|
| Supabase 조직 / 프로젝트 | senior meal program / toktok2-dot's Project |
| Project URL | `https://rqwfbnbwvbgigzwkhspc.supabase.co` |
| 화면에 쓰는 키 | `config.js`에 들어 있는 publishable 키 (공개해도 되는 키) |
| 라이브러리 | `https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.2/dist/umd/supabase.js` |

> **secret 키(`sb_secret_…`)와 service_role 키는 코드·채팅·문서 어디에도 올리지 않습니다.** 모든 권한을 우회하는 키입니다.

---

## 0. 처음 한 번 (관리자)

1. Supabase **Organization settings → Team → Invite**로 팀원을 초대합니다. 초대받아야 SQL Editor를 쓸 수 있습니다.
2. 팀원마다 화면 로그인 계정을 만듭니다: **Authentication → Users → Add user** (Auto Confirm User 켜기)
3. SQL Editor에서 직원 명단에 등록합니다. 명단에 있어야 기록을 읽고 쓸 수 있습니다.

```sql
insert into public.app_staff (user_id, name, role)
select id, '이름', '직무' from auth.users where email = '팀원 이메일'
on conflict (user_id) do update set name = excluded.name, role = excluded.role;
```

이미 만들어진 공통 표: `app_staff`(직원 명단), `meal_menus`(식단표), 위생관리 표 4개. **다시 만들거나 지우지 않습니다.**

---

## 1. 내 화면의 표 만들기 (각자)

1. 저장소에 `supabase/<내화면>.sql` 파일을 만듭니다. 예) `supabase/attendance.sql`, `supabase/delivery.sql`
2. 아래 틀을 복사해 표 이름과 칸만 바꿉니다.
3. Supabase **SQL Editor → New query**에 붙여 넣고 **Run** 합니다.
4. **Table Editor**에 내 표가 보이면 끝입니다.

```sql
-- 오늘한끼 · 출석 기록 (attendance.html)
-- 여러 번 실행해도 괜찮게 만들어요.

create table if not exists public.attendance_records (
  id          uuid primary key default gen_random_uuid(),
  attend_date date not null,
  member_id   text not null,
  status      text not null,                     -- 예) 출석, 결석
  note        text,
  created_at  timestamptz not null default now(),
  updated_by  uuid default auth.uid() references auth.users(id)
);

-- 직원 명단에 있는 사람만 읽고 쓰기 (꼭 넣어요)
alter table public.attendance_records enable row level security;
drop policy if exists "직원 전체 권한" on public.attendance_records;
create policy "직원 전체 권한" on public.attendance_records
  for all to authenticated using (public.is_staff()) with check (public.is_staff());
```

### 지켜 주세요

- **`enable row level security`와 `is_staff()` 정책을 빠뜨리지 않습니다.** 빠뜨리면 로그인한 아무나, 또는 아무도 못 쓰게 됩니다.
- 표 이름은 영어 소문자와 `_`로, 내 화면 이름을 앞에 붙입니다. 예) `delivery_routes`, `budget_items`
- **다른 사람의 표는 고치거나 지우지 않습니다.** 바꿔야 하면 단톡방에서 먼저 말합니다.
- `drop table`은 쓰지 않습니다. 기록이 모두 사라집니다.
- 실행한 SQL은 꼭 `supabase/` 폴더에 파일로 남겨 깃허브에 올립니다. 그래야 다른 사람이 같은 표를 다시 만들 수 있습니다.

---

## 2. 화면에서 Supabase 쓰기

HTML 맨 아래, 내 스크립트보다 먼저 이 세 줄을 넣습니다. `login.html`, `config.js`, `db.js`는 공통 파일이라 그대로 씁니다.

```html
<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.2/dist/umd/supabase.js"></script>
<script src="config.js"></script>
<script src="db.js"></script>
```

내 스크립트에서는 이렇게 씁니다.

```js
const cfg = window.ONUL_CONFIG.supabase;
const sb = window.supabase.createClient(cfg.url, cfg.anonKey);

// 로그인 확인: 직원이 아니면 로그인 화면으로
const me = await window.HygieneDB.auth.whoAmI();
if (me.status !== 'staff') location.replace('login.html?next=' + encodeURIComponent(location.pathname.split('/').pop()));

// 읽기
const { data, error } = await sb.from('attendance_records').select('*').eq('attend_date', '2026-10-16');
// 쓰기
await sb.from('attendance_records').insert({ attend_date: '2026-10-16', member_id: 'A001', status: '출석' });
```

자세한 예시는 위생관리 화면의 `db.js`(저장)와 `hygiene.js`(화면)를 참고하세요.

---

## 3. 깃허브에 올리기 (각자)

[브랜치 사용 규칙](CONTRIBUTING.md) 그대로입니다.

```bash
git checkout <내 아이디>
git pull origin master            # 공통 파일(config.js, login.html 등) 받아오기
# 작업 …
git add 내화면.html 내화면.js supabase/내화면.sql
git commit -m "출석 화면 Supabase 연결"
git push origin <내 아이디>
```

그다음 GitHub에서 `<내 아이디>` → `master` Pull Request를 만듭니다.

- 올리는 것: `.html`, `.js`, `.css`, `supabase/*.sql`
- 올리지 않는 것: secret 키, 실제 이용자 개인정보, 엑셀 원본 자료
- `config.js`, `login.html`, `db.js`, `common.css`는 공통 파일이라 함부로 고치지 않습니다. 고쳐야 하면 먼저 말합니다.
