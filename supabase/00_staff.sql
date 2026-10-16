-- 오늘한끼 · 직원 명단 (가장 먼저 실행해요)
-- Supabase 대시보드 → SQL Editor 에 붙여 넣고 실행해요. (여러 번 실행해도 괜찮아요)
--
-- Supabase는 기본으로 누구나 가입할 수 있어요. 그래서 "로그인했는지"가 아니라
-- "이 명단에 있는 직원인지"로 기록을 읽고 쓸 수 있게 막아요.
-- 직원 등록 방법은 이 파일 맨 아래에 있어요.

create table if not exists public.app_staff (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  name       text not null,               -- 화면 위에 보이는 이름, 예) 김하늘
  role       text not null default '',    -- 예) 영양사, 사회복지사, 조리원
  created_at timestamptz not null default now()
);

-- 지금 로그인한 사람이 직원 명단에 있는지 (다른 테이블의 권한 검사에서 써요)
create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.app_staff where user_id = auth.uid());
$$;
revoke all on function public.is_staff() from public;
grant execute on function public.is_staff() to authenticated;

alter table public.app_staff enable row level security;
drop policy if exists "직원은 명단 보기" on public.app_staff;
create policy "직원은 명단 보기" on public.app_staff for select to authenticated
  using (user_id = auth.uid() or public.is_staff());
-- 명단 추가·수정은 대시보드(SQL Editor)에서만 해요. 화면에서는 바꿀 수 없어요.

-- ───────── 직원 등록 방법 ─────────
-- 1) Authentication → Users → Add user 로 이메일·비밀번호를 만들어요 ("Auto Confirm User" 켜기).
-- 2) 아래 줄의 이메일·이름·직무를 바꿔서 실행해요.
--
-- insert into public.app_staff (user_id, name, role)
-- select id, '김하늘', '영양사' from auth.users where email = 'nutrition@example.org'
-- on conflict (user_id) do update set name = excluded.name, role = excluded.role;
