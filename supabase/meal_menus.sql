-- 오늘한끼 · 식단표 테이블 (식단·일지 화면이 쓰고, 위생관리 보존식 기록표가 읽어요)
-- Supabase 대시보드 → SQL Editor 에 붙여 넣고 실행해요. (여러 번 실행해도 괜찮아요)
-- 식단·일지 화면을 만들 때 이 모양에 맞춰 저장하면 보존식 기록표에 자동으로 식단이 들어가요.

create table if not exists public.meal_menus (
  id         uuid primary key default gen_random_uuid(),
  menu_date  date not null,
  program    text not null,      -- 급식 구분: 경로식당 중식, 도시락, 밑반찬, 대체식
  items      text[] not null,    -- 메뉴 목록, 예) {잡곡밥,미역국,고등어조림,도라지무침,배추김치}
  created_at timestamptz not null default now(),
  updated_by uuid default auth.uid() references auth.users(id),
  unique (menu_date, program)
);

alter table public.meal_menus enable row level security;
drop policy if exists "직원 전체 권한" on public.meal_menus;
drop policy if exists "누구나 읽고 쓰기" on public.meal_menus;
create policy "누구나 읽고 쓰기" on public.meal_menus for all to anon, authenticated using (true) with check (true);
