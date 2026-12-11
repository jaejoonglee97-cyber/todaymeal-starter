-- 오늘한끼 · 식단·일지 테이블 (식단 작성 · 조리계획서 · 입고 검수 · 운영일지 · 인쇄)
-- Supabase 대시보드 → SQL Editor 에 붙여 넣고 실행해요. 여러 번 실행해도 괜찮아요.
-- 지금 화면은 브라우저에 저장해요 (meal/store.js). 이 테이블은 공용 저장소로 옮길 때 쓰는 설계예요. 설명은 docs/meal-backend.md.
--
-- 여러 기관이 함께 쓰는 포털이라 모든 표에 org_id(기관 약속어, 예: 'seoul-a')가 있어요.
-- 로그인한 직원은 staff_orgs 에 등록된 기관의 기록만 읽고 쓸 수 있어요 (RLS).

/* ───────── 0. 기관 직원 · 기관 설정 ───────── */

-- 직원 ↔ 기관 (한 사람이 여러 기관에 있을 수 있어요)
create table if not exists public.staff_orgs (
  user_id    uuid not null references auth.users(id) on delete cascade,
  org_id     text not null,
  role       text not null default 'staff' check (role in ('admin', 'staff', 'kitchen')),  -- 기관 관리자 · 담당자 · 조리 인력
  created_at timestamptz not null default now(),
  primary key (user_id, org_id)
);

-- 그 기관 직원인지 (RLS 에서 써요. security definer 라서 staff_orgs 의 RLS 를 다시 타지 않아요)
create or replace function public.is_org_member(p_org text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff_orgs where user_id = auth.uid() and org_id = p_org);
$$;
create or replace function public.is_org_admin(p_org text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff_orgs where user_id = auth.uid() and org_id = p_org and role = 'admin');
$$;

-- 기관 설정 화면 값 (지금 브라우저의 'todaymeal.settings.v1' 과 같은 내용)
--   section: 'org' 기관 정보 · 'meals' 식단·조리 · 'dailylog' 운영일지 · 'attendance' … (settings/<화면>.js 의 key)
create table if not exists public.org_settings (
  org_id     text not null,
  section    text not null,
  value      jsonb not null default '{}'::jsonb check (jsonb_typeof(value) = 'object'),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid() references auth.users(id),
  primary key (org_id, section)
);

-- 바꾼 시각 자동 기록
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- 한국 시간 오늘
create or replace function public.kst_today() returns date
language sql stable as $$ select (now() at time zone 'Asia/Seoul')::date; $$;

/* ───────── 1. 사업 (BUSINESS_CODE) ───────── */
-- 기관 설정 → 사업. 끈 사업(is_active = false)은 설정 화면 말고는 어디에도 나오지 않아요.
create table if not exists public.business_programs (
  org_id       text not null,
  key          text not null,               -- dining 경로식당(무료급식) · paiddining 실비급식 · lunchbox 도시락 · therapeutic 치료식 · sidedish 밑반찬 · 기관이 더한 약속어 (대체식은 사업이 아니라 그날의 식사 종류)
  name         text not null,               -- 지침 용어
  report_name  text,                        -- 보고서·일지에 쓸 이름
  is_active    boolean not null default true,
  capacity     int not null default 0 check (capacity >= 0),
  op_days      int[] not null default '{0,1,2,3,4}' check (op_days <@ array[0, 1, 2, 3, 4, 5, 6]),  -- 월=0 … 일=6
  unit_price   int not null default 0 check (unit_price >= 0),          -- 1식 단가(원)
  log_template text not null default 'basic' check (log_template in ('free', 'paid', 'sidedish', 'basic')),
  sort_order   int not null default 0,
  updated_at   timestamptz not null default now(),
  primary key (org_id, key)
);

/* ───────── 2. 식단 (DAILY_MEAL) ───────── */
create table if not exists public.daily_meals (
  id           uuid primary key default gen_random_uuid(),
  org_id       text not null,
  program      text not null,
  meal_date    date not null,
  meal_type    text not null default 'lunch' check (meal_type in ('breakfast', 'lunch', 'dinner')),
  menu_items   text[] not null default '{}',     -- 메뉴 칸 순서대로 (빈 칸은 '')
  kcal         int check (kcal is null or kcal >= 0),
  winter_items text[] not null default '{}',     -- 동절기 특식
  updated_at   timestamptz not null default now(),
  updated_by   uuid default auth.uid() references auth.users(id),
  unique (org_id, program, meal_date, meal_type),
  foreign key (org_id, program) references public.business_programs (org_id, key) on update cascade
);
create index if not exists daily_meals_date_idx on public.daily_meals (org_id, meal_date);

/* ───────── 3. 조리계획서 (COOKING_PLAN) ───────── */
-- 메뉴별 재료·1인량·조리방법. 식단 메뉴 이름을 name_key 로 맞춰 자동으로 불러와요.
create table if not exists public.recipes (
  id          uuid primary key default gen_random_uuid(),
  org_id      text not null,
  name        text not null,
  name_key    text not null,                    -- 띄어쓰기·괄호를 뺀 이름 (MealStore.key 와 같은 규칙)
  ingredients jsonb not null default '[]'::jsonb check (jsonb_typeof(ingredients) = 'array'),  -- [{ name, amount, unit }] amount 는 1인량
  steps       text not null default '',          -- 한 줄에 한 단계
  note        text not null default '',
  updated_at  timestamptz not null default now(),
  updated_by  uuid default auth.uid() references auth.users(id),
  unique (org_id, name_key)
);

-- 그날 조리 계획: 총 계획 인원, 조리 인력 확인
create table if not exists public.cooking_plans (
  org_id     text not null,
  program    text not null,
  plan_date  date not null,
  servings   int check (servings is null or servings >= 0),
  checks     jsonb not null default '{}'::jsonb check (jsonb_typeof(checks) = 'object'),  -- { "고○○": "2026-10-15T09:10" }
  updated_at timestamptz not null default now(),
  primary key (org_id, program, plan_date),
  foreign key (org_id, program) references public.business_programs (org_id, key) on update cascade
);

/* ───────── 4. 운영일지 (DAILY_LOG) ───────── */
-- 양식마다 다른 칸은 data(jsonb)에 두고, 계산에 쓰는 식수만 칸으로 꺼내요.
--   data: { groups: {"복지관 회원": 190, …}, volunteers, staffCook, staffServe, staffPack, pairs: [{volunteers, users}],
--           pickup, changes, opinion, donation, monitoring, etc, photoIds: [] }
create table if not exists public.daily_logs (
  id         uuid primary key default gen_random_uuid(),
  org_id     text not null,
  program    text not null,
  log_date   date not null,
  template   text not null default 'basic' check (template in ('free', 'paid', 'sidedish', 'basic')),
  meal_count int not null default 0 check (meal_count >= 0),     -- 일계 인원 (1명 이상이면 그날을 1회로 세요)
  revenue    int not null default 0 check (revenue >= 0),        -- 일간 총 수입 (실비: 구분별 식수 × 단가)
  data       jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object'),
  saved_at   timestamptz not null default now(),
  updated_by uuid default auth.uid() references auth.users(id),
  unique (org_id, program, log_date),
  foreign key (org_id, program) references public.business_programs (org_id, key) on update cascade
);
create index if not exists daily_logs_date_idx on public.daily_logs (org_id, log_date);

-- 위생교육 · 운영회의 · 만족도 조사 → 그날 일지의 일계·월계·누계
create table if not exists public.log_events (
  id         uuid primary key default gen_random_uuid(),
  org_id     text not null,
  kind       text not null check (kind in ('hygiene', 'meeting', 'survey')),
  event_date date not null,
  title      text not null,
  people     int not null default 0 check (people >= 0),
  score      numeric(5, 1) check (score is null or (score >= 0 and score <= 100)),  -- 만족도(%)
  summary    text not null default '',
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid() references auth.users(id)
);
create index if not exists log_events_idx on public.log_events (org_id, kind, event_date);

/* ───────── 5. 조리 인력 · 교육 · 보건증 (STAFF · HYGIENE_TRAINING · HEALTH_CERTIFICATE) ───────── */
create table if not exists public.kitchen_staff (
  id               uuid primary key default gen_random_uuid(),
  org_id           text not null,
  name             text not null,
  role             text not null check (role in ('영양사', '조리사', '조리원', '조리보조원', '사회복지사', '자원봉사자')),
  health_cert_date date,                          -- 보건증 검진일 (1년마다 재검진)
  edu_a_target     boolean not null default true, -- 교육 1(보수교육) 대상
  edu_b_target     boolean not null default true, -- 교육 2(위생교육) 대상
  sort_order       int not null default 0,
  updated_at       timestamptz not null default now(),
  unique (org_id, name)
);

-- 연도별 교육 이수: edu = { "A": {date, hours, place}, "B": {date, hours, place} }
create table if not exists public.staff_education (
  org_id     text not null,
  edu_year   int not null check (edu_year between 2000 and 2100),
  staff_name text not null,
  edu        jsonb not null default '{}'::jsonb check (jsonb_typeof(edu) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (org_id, edu_year, staff_name)
);

-- 보건증 상태: 검진일 + 12개월 = 재검진 기한, 검진일 + 알림 개월(기관 설정 dailylog.healthAlertMonths, 기본 11) 부터 알림
create or replace view public.kitchen_staff_health with (security_invoker = true) as
select s.*,
  (s.health_cert_date + interval '12 months')::date as due_date,
  (s.health_cert_date + make_interval(months => coalesce((select (o.value ->> 'healthAlertMonths')::int from public.org_settings o
     where o.org_id = s.org_id and o.section = 'dailylog'), 11)))::date as alert_from,
  ((s.health_cert_date + interval '12 months')::date - public.kst_today()) as days_left,
  case
    when s.health_cert_date is null then 'none'
    when (s.health_cert_date + interval '12 months')::date <= public.kst_today() then 'danger'
    when (s.health_cert_date + make_interval(months => coalesce((select (o.value ->> 'healthAlertMonths')::int from public.org_settings o
           where o.org_id = s.org_id and o.section = 'dailylog'), 11)))::date <= public.kst_today() then 'warn'
    else 'ok'
  end as health_status
from public.kitchen_staff s;

/* ───────── 6. 입고 검수 ───────── */
create table if not exists public.inspections (
  id           uuid primary key default gen_random_uuid(),
  org_id       text not null,
  program      text,
  inspect_date date not null,
  vendor       text not null default '',
  inspector    text not null default '',
  file_name    text not null default '',
  format       text not null default 'auto',        -- 업체 검수서 양식 (meal/vendor-formats.js: ourhome 아워홈 검수서 · auto 자동으로 찾기)
  site         text not null default '',            -- 업체 검수서의 '사업장'
  checks       jsonb not null default '{}'::jsonb check (jsonb_typeof(checks) = 'object'),
                                                    -- { facility, vehicle: good|fair|bad, vehicleChilled, vehicleFrozen: '3℃' }
  saved_at     timestamptz not null default now(),
  updated_by   uuid default auth.uid() references auth.users(id),
  unique (id, org_id)
);
create index if not exists inspections_date_idx on public.inspections (org_id, inspect_date);

create table if not exists public.inspection_items (
  id            uuid primary key default gen_random_uuid(),
  inspection_id uuid not null,
  org_id        text not null,
  line_no       int not null default 0,
  name          text not null,
  name_key      text not null,
  spec          text not null default '',
  qty           numeric,
  unit          text not null default '',
  price         numeric,
  amount        numeric,
  origin        text not null default '',
  mfg_date      date,                   -- 제조일자
  exp_date      date,                   -- 소비기한
  temp          text not null default '',
  status        text not null default 'ok' check (status in ('ok', 'warn', 'bad')),  -- 적합 · 확인 필요 · 부적합
  note          text not null default '',             -- 조치사항·비고
  needs_date    boolean not null default false,
  mark          text not null default '',             -- 업체 특이성 글자 (아워홈: A 금지 · B 주의 · C 전처리 · E 친환경 · S 간소화 · P 자사상품)
  pack          text not null default '' check (pack in ('', 'ok', 'bad')),       -- 포장 상태
  quality       text not null default '' check (quality in ('', 'ok', 'bad')),    -- 품질 상태
  storage       text not null default '' check (storage in ('', 'chilled', 'meat', 'frozen', 'room')),  -- 보관 방법 (meat: 냉장 생선·육류)
  foreign key (inspection_id, org_id) references public.inspections (id, org_id) on delete cascade
);
create index if not exists inspection_items_key_idx on public.inspection_items (org_id, name_key);

-- 예전에 이 파일로 만든 표에도 새 칸을 더해요 (여러 번 실행해도 괜찮아요)
alter table public.inspections add column if not exists format text not null default 'auto';
alter table public.inspections add column if not exists site text not null default '';
alter table public.inspections add column if not exists checks jsonb not null default '{}'::jsonb;
alter table public.inspection_items add column if not exists mark text not null default '';
alter table public.inspection_items add column if not exists pack text not null default '';
alter table public.inspection_items add column if not exists quality text not null default '';
alter table public.inspection_items add column if not exists storage text not null default '';
-- 보관 방법에 '냉장 생선·육류'(meat)를 더했어요. 예전 조건을 새 조건으로 바꿔 끼워요.
alter table public.inspection_items drop constraint if exists inspection_items_storage_check;
alter table public.inspection_items add constraint inspection_items_storage_check
  check (storage in ('', 'chilled', 'meat', 'frozen', 'room'));

-- 품목을 '날짜 필요 아님'으로 직접 바꾼 기록 (검수 화면에서 '날짜 필요'를 끈 경우)
create table if not exists public.item_overrides (
  org_id     text not null,
  name_key   text not null,
  needs_date boolean not null,
  updated_at timestamptz not null default now(),
  primary key (org_id, name_key)
);

-- 품목 기록: 제조일자·소비기한을 적은 적이 있는 품목은 다음 검수에서 노란 줄로 강조해요
create or replace view public.item_history with (security_invoker = true) as
select i.org_id, it.name_key,
  (array_agg(it.name order by i.inspect_date desc, i.saved_at desc))[1] as name,
  coalesce(o.needs_date, bool_or(it.needs_date or it.mfg_date is not null or it.exp_date is not null)) as needs_date,
  (array_agg(it.mfg_date order by i.inspect_date desc, i.saved_at desc) filter (where it.mfg_date is not null))[1] as last_mfg,
  (array_agg(it.exp_date order by i.inspect_date desc, i.saved_at desc) filter (where it.exp_date is not null))[1] as last_exp,
  max(i.inspect_date) as last_date,
  count(*)::int as count,
  -- 새 칸은 뷰 맨 뒤에 더해요 (create or replace view 는 있던 칸 순서를 못 바꿔요)
  (array_agg(it.storage order by i.inspect_date desc, i.saved_at desc) filter (where it.storage <> ''))[1] as storage
from public.inspection_items it
join public.inspections i on i.id = it.inspection_id
left join public.item_overrides o on o.org_id = i.org_id and o.name_key = it.name_key
group by i.org_id, it.name_key, o.needs_date;

/* ───────── 7. 사진 (RECEIVING_PHOTO · 급식 사진) ───────── */
-- 파일은 저장소 버킷 'meal-photos' 에 '{org_id}/{kind}/{날짜}/{id}.jpg' 로 둬요.
create table if not exists public.meal_photos (
  id           uuid primary key default gen_random_uuid(),
  org_id       text not null,
  kind         text not null check (kind in ('receiving', 'log')),  -- 입고 물품 · 급식(일지)
  program      text not null,
  photo_date   date not null,
  storage_path text not null unique,
  file_name    text not null default '',
  width        int,
  height       int,
  note         text not null default '',
  taken_at     timestamptz not null default now(),
  updated_by   uuid default auth.uid() references auth.users(id),
  check (storage_path like org_id || '/%')
);
create index if not exists meal_photos_idx on public.meal_photos (org_id, kind, program, photo_date);

/* ───────── 8. 운영일지 계산 (화면의 MealLog.dayStat 과 같은 규칙) ───────── */
-- 일계·월계·누계 (횟수·명). 누계는 회계연도 시작 월(기관 설정 org.fyStart, 기본 1월)부터.
create or replace function public.meal_log_stats(p_org text, p_program text, p_date date)
returns table (day_times int, day_people int, month_times int, month_people int, total_times int, total_people int)
language sql stable security invoker set search_path = public as $$
  with m as (
    select coalesce((select (value ->> 'fyStart')::int from public.org_settings where org_id = p_org and section = 'org'), 1) as start_month
  ), fy as (
    select make_date(case when extract(month from p_date)::int >= m.start_month then extract(year from p_date)::int
                          else extract(year from p_date)::int - 1 end, m.start_month, 1) as start
    from m
  )
  select
    (count(*) filter (where l.log_date = p_date and l.meal_count > 0))::int,
    coalesce(sum(l.meal_count) filter (where l.log_date = p_date), 0)::int,
    (count(*) filter (where l.log_date >= date_trunc('month', p_date)::date and l.meal_count > 0))::int,
    coalesce(sum(l.meal_count) filter (where l.log_date >= date_trunc('month', p_date)::date), 0)::int,
    (count(*) filter (where l.meal_count > 0))::int,
    coalesce(sum(l.meal_count), 0)::int
  from fy
  left join public.daily_logs l on l.org_id = p_org and l.program = p_program and l.log_date between fy.start and p_date;
$$;

-- 위생관리(보존식 기록표) 화면이 읽던 모양: menu_date, program('경로식당 중식'처럼), items
create or replace view public.daily_meals_for_hygiene with (security_invoker = true) as
select d.org_id, d.meal_date as menu_date,
  coalesce(p.report_name, p.name) ||
    case when d.meal_type = 'lunch' and d.program not in ('dining', 'paiddining') then ''
         else ' ' || case d.meal_type when 'breakfast' then '조식' when 'lunch' then '중식' else '석식' end end as program,
  array_remove(d.menu_items, '') as items
from public.daily_meals d
join public.business_programs p on p.org_id = d.org_id and p.key = d.program
where p.is_active;

/* ───────── 9. 바꾼 시각 트리거 ───────── */
do $$
declare t text;
begin
  foreach t in array array['org_settings', 'business_programs', 'daily_meals', 'recipes', 'cooking_plans', 'log_events',
                           'kitchen_staff', 'staff_education', 'item_overrides'] loop
    execute format('drop trigger if exists touch_updated_at on public.%I', t);
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function public.touch_updated_at()', t);
  end loop;
end;
$$;

/* ───────── 10. 권한 (RLS): 그 기관 직원만 ───────── */
do $$
declare t text;
begin
  foreach t in array array['org_settings', 'business_programs', 'daily_meals', 'recipes', 'cooking_plans', 'daily_logs', 'log_events',
                           'kitchen_staff', 'staff_education', 'inspections', 'inspection_items', 'item_overrides', 'meal_photos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "기관 직원만" on public.%I', t);
    execute format('create policy "기관 직원만" on public.%I for all to authenticated using (public.is_org_member(org_id)) with check (public.is_org_member(org_id))', t);
  end loop;
end;
$$;

-- 기관 설정·사업은 기관 관리자만 바꿔요 (읽기는 직원 모두)
drop policy if exists "기관 직원만" on public.org_settings;
drop policy if exists "직원 읽기" on public.org_settings;
drop policy if exists "관리자 쓰기" on public.org_settings;
create policy "직원 읽기" on public.org_settings for select to authenticated using (public.is_org_member(org_id));
create policy "관리자 쓰기" on public.org_settings for all to authenticated using (public.is_org_admin(org_id)) with check (public.is_org_admin(org_id));
drop policy if exists "기관 직원만" on public.business_programs;
drop policy if exists "직원 읽기" on public.business_programs;
drop policy if exists "관리자 쓰기" on public.business_programs;
create policy "직원 읽기" on public.business_programs for select to authenticated using (public.is_org_member(org_id));
create policy "관리자 쓰기" on public.business_programs for all to authenticated using (public.is_org_admin(org_id)) with check (public.is_org_admin(org_id));

-- 직원 목록: 내 기록은 내가 읽고, 기관 관리자는 그 기관 직원을 관리해요
alter table public.staff_orgs enable row level security;
drop policy if exists "내 기관 읽기" on public.staff_orgs;
drop policy if exists "관리자 관리" on public.staff_orgs;
create policy "내 기관 읽기" on public.staff_orgs for select to authenticated using (user_id = auth.uid() or public.is_org_admin(org_id));
create policy "관리자 관리" on public.staff_orgs for all to authenticated using (public.is_org_admin(org_id)) with check (public.is_org_admin(org_id));

/* ───────── 11. 사진 저장소 (공개 안 함, 10MB, 사진만) ───────── */
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('meal-photos', 'meal-photos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

-- 경로 첫 폴더가 기관 약속어: 'seoul-a/receiving/2026-10-15/….jpg'
drop policy if exists "기관 직원 식단 사진" on storage.objects;
create policy "기관 직원 식단 사진" on storage.objects for all to authenticated
  using (bucket_id = 'meal-photos' and public.is_org_member((storage.foldername(name))[1]))
  with check (bucket_id = 'meal-photos' and public.is_org_member((storage.foldername(name))[1]));
