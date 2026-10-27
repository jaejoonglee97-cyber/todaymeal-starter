-- ============================================================================
-- 오늘한끼 · 배달 관리 Supabase 스키마
-- ============================================================================
-- 적용 방법: Supabase 대시보드 → SQL Editor → 이 파일 전체를 붙여넣고 실행합니다.
--           이미 예전 버전을 실행한 프로젝트도 이 파일 전체를 다시 실행하면
--           2인 1조·근무 조 칸이 추가됩니다(기존 데이터는 그대로 둡니다).
--
-- 접근 권한 설계
--   - 관리자 화면(delivery.html): 로그인이 없습니다. 다섯 표 모두 누구나(anon)
--     읽고 쓸 수 있습니다.
--     주의: 화면 주소를 아는 사람은 누구나 어르신 이름·주소·연락처와 배달원
--     PIN(settings 표)을 보고 고칠 수 있습니다. 주소는 직원끼리만 나눕니다.
--   - 배달원 화면(driver.html): "공유 PIN"을 입력하면 아래 두 RPC 함수
--     (driver_get_assignments / driver_mark_delivered)가 PIN을 검사한 뒤
--     필요한 데이터만 돌려줍니다.
--   - 근무 조(A·B조) 교대 근무표("shift_2026-10" 같은 키), 한 조 기본 근무일
--     ("shift_target"), 2인 1조 담당 인원("crew_capacity")도 settings 표에 둡니다.
--   - 카카오 REST API 키와 복지관 출발지 좌표도 settings 표에 저장해
--     직원 전체가 한 번만 설정하면 되게 했습니다(기존에는 각자 브라우저에
--     따로 저장했었습니다).
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. 배달원
-- ----------------------------------------------------------------------------
create table if not exists drivers (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  phone      text not null default '',
  area       text not null default '',   -- 담당 구역, 쉼표로 여러 개 (예: "홍제1동, 홍제2동")
  vehicle    text not null default '',
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 2. 대상자
-- ----------------------------------------------------------------------------
create table if not exists recipients (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  area       text not null,
  address    text not null,
  phone      text not null default '',
  service    text not null default 'lunch' check (service in ('lunch', 'side')),
  note       text not null default '',
  driver_id  uuid references drivers(id) on delete set null,
  lat        double precision,
  lng        double precision,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists recipients_driver_id_idx on recipients(driver_id);

create or replace function set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists recipients_set_updated_at on recipients;
create trigger recipients_set_updated_at
  before update on recipients
  for each row execute function set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. 날짜별 배달완료 기록
-- ----------------------------------------------------------------------------
create table if not exists delivery_logs (
  id            uuid primary key default gen_random_uuid(),
  recipient_id  uuid not null references recipients(id) on delete cascade,
  delivery_date date not null,
  delivered     boolean not null default true,
  delivered_at  timestamptz not null default now(),
  unique (recipient_id, delivery_date)
);

create index if not exists delivery_logs_date_idx on delivery_logs(delivery_date);

-- ----------------------------------------------------------------------------
-- 3-1. 2인 1조와 근무 조 (이미 위 표를 만든 프로젝트에도 그대로 다시 실행해도 됩니다)
--   - 배달원 두 명이 2인 1조(crews)가 되어 대상자를 맡습니다(recipients.crew_id).
--   - 배달원마다 근무 조(drivers.team: 'A' 또는 'B')가 있고, 평일마다 한 근무 조만 출근합니다.
--   - 2인 1조는 다른 근무 조의 2인 1조 하나와 교대 짝(partner_id)이 됩니다.
--     내 조가 쉬는 날에는 짝 조가 내 대상자에게 배달합니다.
--   - recipients.driver_id는 예전 방식(배달원 한 명 담당)이라 화면에서는 더 쓰지 않습니다.
-- ----------------------------------------------------------------------------
create table if not exists crews (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,                                   -- 예: "A1조"
  partner_id uuid references crews(id) on delete set null,     -- 교대 짝 2인 1조
  created_at timestamptz not null default now()
);

alter table drivers add column if not exists team text not null default '';
alter table drivers add column if not exists crew_id uuid references crews(id) on delete set null;
alter table recipients add column if not exists crew_id uuid references crews(id) on delete set null;

alter table drivers drop constraint if exists drivers_team_check;
alter table drivers add constraint drivers_team_check check (team in ('', 'A', 'B'));

create index if not exists drivers_crew_id_idx on drivers(crew_id);
create index if not exists recipients_crew_id_idx on recipients(crew_id);

-- 대상자는 이용자 화면(member_users)에서 불러옵니다. 서비스가 도시락·밑반찬이고 상태가 '이용'인 분만
-- 배달 화면이 열릴 때 회원번호(member_no)로 이어 붙이고, 이름·주소·연락처·서비스·구역(관할동)을 맞춥니다.
alter table recipients add column if not exists member_no text;
create unique index if not exists recipients_member_no_idx on recipients(member_no);

-- ----------------------------------------------------------------------------
-- 4. 설정값 (카카오 API 키, 복지관 출발지 좌표, 배달원 공유 PIN, 근무표)
-- ----------------------------------------------------------------------------
create table if not exists settings (
  key   text primary key,
  value jsonb not null
);

-- 배달원 공유 PIN의 기본값입니다. 반드시 바꿔서 쓰세요:
--   update settings set value = '{"pin": "새로운PIN"}'::jsonb where key = 'driver_pin';
insert into settings (key, value)
values ('driver_pin', '{"pin": "062500"}'::jsonb)
on conflict (key) do nothing;

-- ============================================================================
-- Row Level Security
-- ============================================================================
alter table drivers enable row level security;
alter table recipients enable row level security;
alter table delivery_logs enable row level security;
alter table settings enable row level security;
alter table crews enable row level security;

-- 관리자 화면에 로그인이 없으므로 다섯 표 모두 누구나 읽고 씁니다.
drop policy if exists "staff manage drivers" on drivers;
drop policy if exists "누구나 읽고 쓰기" on drivers;
create policy "누구나 읽고 쓰기" on drivers
  for all to anon, authenticated using (true) with check (true);

drop policy if exists "staff manage recipients" on recipients;
drop policy if exists "누구나 읽고 쓰기" on recipients;
create policy "누구나 읽고 쓰기" on recipients
  for all to anon, authenticated using (true) with check (true);

drop policy if exists "staff manage delivery_logs" on delivery_logs;
drop policy if exists "누구나 읽고 쓰기" on delivery_logs;
create policy "누구나 읽고 쓰기" on delivery_logs
  for all to anon, authenticated using (true) with check (true);

drop policy if exists "staff manage settings" on settings;
drop policy if exists "누구나 읽고 쓰기" on settings;
create policy "누구나 읽고 쓰기" on settings
  for all to anon, authenticated using (true) with check (true);

drop policy if exists "staff manage crews" on crews;
drop policy if exists "누구나 읽고 쓰기" on crews;
create policy "누구나 읽고 쓰기" on crews
  for all to anon, authenticated using (true) with check (true);


-- ============================================================================
-- 배달원용 RPC (PIN으로 직접 검사, SECURITY DEFINER로 표를 우회해서 조회)
-- ============================================================================

create or replace function driver_check_pin(p_pin text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from settings where key = 'driver_pin' and value->>'pin' = p_pin
  );
$$;

-- 오늘 배정된 대상자·배달원·2인 1조·근무표·복지관 출발지 좌표를 한 번에 돌려줍니다.
-- 근무표(shifts)는 "shift_"로 시작하는 settings 값을 모두 담습니다. 오늘 어느 근무 조가
-- 출근하는지는 배달원 화면이 이 근무표로 계산합니다.
create or replace function driver_get_assignments(p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  if not driver_check_pin(p_pin) then
    raise exception 'invalid pin';
  end if;

  select jsonb_build_object(
    'drivers', coalesce((select jsonb_agg(to_jsonb(d)) from drivers d), '[]'::jsonb),
    'crews', coalesce((select jsonb_agg(to_jsonb(c)) from crews c), '[]'::jsonb),
    'shifts', coalesce(
      (select jsonb_object_agg(key, value) from settings where key like 'shift\_%'),
      '{}'::jsonb
    ),
    'recipients', coalesce((select jsonb_agg(to_jsonb(r)) from recipients r), '[]'::jsonb),
    'logs', coalesce(
      (select jsonb_agg(to_jsonb(l)) from delivery_logs l where l.delivery_date = current_date),
      '[]'::jsonb
    ),
    'origin', (select value from settings where key = 'origin_latlng')
  ) into result;

  return result;
end;
$$;

-- 배달원이 "배달완료"를 켜고 끌 때 씁니다. 날짜는 항상 서버의 오늘(current_date)
-- 기준이라, 배달원 화면에서 다른 날짜를 조작할 수 없습니다.
create or replace function driver_mark_delivered(p_pin text, p_recipient_id uuid, p_delivered boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not driver_check_pin(p_pin) then
    raise exception 'invalid pin';
  end if;

  if p_delivered then
    insert into delivery_logs (recipient_id, delivery_date, delivered, delivered_at)
    values (p_recipient_id, current_date, true, now())
    on conflict (recipient_id, delivery_date)
      do update set delivered = true, delivered_at = now();
  else
    delete from delivery_logs
      where recipient_id = p_recipient_id and delivery_date = current_date;
  end if;
end;
$$;

-- anon 역할이 이 두 함수만 호출할 수 있게 합니다. 표 자체는 여전히 막혀 있습니다.
revoke all on function driver_get_assignments(text) from public;
revoke all on function driver_mark_delivered(text, uuid, boolean) from public;
grant execute on function driver_get_assignments(text) to anon;
grant execute on function driver_mark_delivered(text, uuid, boolean) to anon;

-- ============================================================================
-- 참고: 직원 계정 만들기
-- ============================================================================
-- Supabase 대시보드 → Authentication → Users → "Add user"에서 이메일과
-- 비밀번호를 직접 넣어 직원 계정을 만들어주세요. 이 스키마에는 가입 화면이
-- 없으므로, 계정은 관리자가 미리 만들어 직원에게 전달하는 방식입니다.
