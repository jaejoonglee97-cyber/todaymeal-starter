-- 오늘한끼 공통: 기관(org), 직원(멤버), 기관 설정  ※ 공통 작업 — 공통 담당과 합의 후 적용
-- 여러 복지관이 한 Supabase 프로젝트를 함께 쓰고, 모든 표는 org_id 로 기관을 나눕니다.
-- 행 수준 보안(RLS): 자기 기관 데이터만 보이고, 'viewer'(보기만)는 쓸 수 없습니다.

create extension if not exists pgcrypto;

-- 기관
create table if not exists public.orgs (
  id          text primary key,                       -- 영문 약속어 (예: seodaemun-senior)
  name        text not null,                          -- 기관명
  gu          text,                                   -- 자치구
  created_at  timestamptz not null default now()
);

-- 직원 ↔ 기관 (Supabase Auth 사용자)
create table if not exists public.org_members (
  org_id      text not null references public.orgs(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  role        text not null default 'staff' check (role in ('admin', 'staff', 'viewer')),  -- 기관 관리자 / 담당자 / 보기만
  display_name text,                                  -- 화면에 보일 이름 (예: 김○○)
  created_at  timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index if not exists org_members_user_idx on public.org_members(user_id);

-- 기관 설정 (기관 설정 화면의 메뉴 하나 = 한 줄, 값은 JSON)
--   module: 'common'(기관 정보·조직·사업·재원 등) 또는 화면 약속어('budget', 'attendance' …)
create table if not exists public.org_settings (
  org_id      text not null references public.orgs(id) on delete cascade,
  module      text not null,
  value       jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now(),
  updated_by  uuid default auth.uid(),
  primary key (org_id, module)
);

-- 지금 로그인한 사람이 그 기관 직원인지 / 쓸 수 있는지
create or replace function public.is_org_member(p_org text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.org_members where org_id = p_org and user_id = auth.uid());
$$;
create or replace function public.can_write_org(p_org text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.org_members where org_id = p_org and user_id = auth.uid() and role in ('admin', 'staff'));
$$;
create or replace function public.is_org_admin(p_org text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.org_members where org_id = p_org and user_id = auth.uid() and role = 'admin');
$$;

-- updated_at 자동 갱신 (모든 표에서 함께 씀)
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists org_settings_touch on public.org_settings;
create trigger org_settings_touch before update on public.org_settings
  for each row execute function public.touch_updated_at();

alter table public.orgs enable row level security;
alter table public.org_members enable row level security;
alter table public.org_settings enable row level security;

drop policy if exists orgs_read on public.orgs;
create policy orgs_read on public.orgs for select to authenticated using (public.is_org_member(id));

drop policy if exists members_read on public.org_members;
create policy members_read on public.org_members for select to authenticated using (public.is_org_member(org_id));
drop policy if exists members_admin on public.org_members;
create policy members_admin on public.org_members for all to authenticated
  using (public.is_org_admin(org_id)) with check (public.is_org_admin(org_id));

drop policy if exists settings_read on public.org_settings;
create policy settings_read on public.org_settings for select to authenticated using (public.is_org_member(org_id));
-- 설정은 기관 관리자만 바꿈 (기관 설정 화면 '권한' 규칙)
drop policy if exists settings_write on public.org_settings;
create policy settings_write on public.org_settings for all to authenticated
  using (public.is_org_admin(org_id)) with check (public.is_org_admin(org_id));

-- 로그인한 사용자 권한 (Supabase 기본값과 같지만 분명히 적어 둠)
grant select on public.orgs to authenticated;
grant select, insert, update, delete on public.org_members, public.org_settings to authenticated;
