-- 오늘한끼 · 위생관리 테이블
-- Supabase 대시보드 → SQL Editor 에 붙여 넣고 실행해요. (여러 번 실행해도 괜찮아요)
-- 로그인 없이 누구나 읽고 쓸 수 있어요. (화면 주소를 아는 사람은 누구나 기록을 보고 고칠 수 있어요)

-- 0. 위생관리 설정: 기관 전체에 같이 적용 (예: key = 'checklist' → 점검 항목 켜기·끄기, 추가 항목)
create table if not exists public.hygiene_settings (
  key        text primary key,
  value      jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid() references auth.users(id)
);

-- 1. 위생관리점검표: 하루에 한 줄
create table if not exists public.hygiene_checklists (
  check_date date primary key,
  inspector  text not null,
  results    jsonb not null default '{}'::jsonb,   -- {항목id: ok|warn|bad|na}
  actions    jsonb not null default '{}'::jsonb,   -- {항목id: 조치사항}
  saved_at   timestamptz not null default now(),
  updated_by uuid default auth.uid() references auth.users(id)
);

-- 2. 보존식 기록표: 보존식 한 건마다 한 줄 (그날의 위생 확인 포함)
create table if not exists public.preserved_samples (
  id          uuid primary key default gen_random_uuid(),
  sample_date date not null,
  meal        text not null,                       -- 경로식당 중식, 도시락, 밑반찬, 대체식
  menus       text not null,
  keeper      text not null,
  in_time     time not null,                       -- 냉동고 반입시간
  checks      jsonb not null default '{}'::jsonb,  -- 건강·냉장·냉동·중심온도·시설 {s, a, t}
  disposed_at timestamptz,
  disposer    text,
  created_at  timestamptz not null default now(),
  updated_by  uuid default auth.uid() references auth.users(id),
  -- 보존 144시간이 지나야 폐기할 수 있어요 (한국 시간 기준)
  constraint preserved_samples_hold_144h check (
    disposed_at is null
    or disposed_at >= ((sample_date + in_time) at time zone 'Asia/Seoul') + interval '144 hours'
  )
);
create index if not exists preserved_samples_date_idx on public.preserved_samples (sample_date);

-- 3. 보건증 기록: 종사자 한 명마다 한 줄
create table if not exists public.health_certificates (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  role       text not null,
  issued_on  date not null,
  expires_on date not null check (expires_on >= issued_on),
  file_path  text,                                 -- 저장소(health-certificates) 안의 파일 경로
  file_name  text,
  file_type  text,
  created_at timestamptz not null default now(),
  updated_by uuid default auth.uid() references auth.users(id)
);

-- 누구나 읽고 쓰기 (로그인 없음)
alter table public.hygiene_settings    enable row level security;
alter table public.hygiene_checklists  enable row level security;
alter table public.preserved_samples   enable row level security;
alter table public.health_certificates enable row level security;

drop policy if exists "직원 전체 권한" on public.hygiene_settings;
drop policy if exists "직원 전체 권한" on public.hygiene_checklists;
drop policy if exists "직원 전체 권한" on public.preserved_samples;
drop policy if exists "직원 전체 권한" on public.health_certificates;
drop policy if exists "누구나 읽고 쓰기" on public.hygiene_settings;
create policy "누구나 읽고 쓰기" on public.hygiene_settings for all to anon, authenticated using (true) with check (true);
drop policy if exists "누구나 읽고 쓰기" on public.hygiene_checklists;
create policy "누구나 읽고 쓰기" on public.hygiene_checklists for all to anon, authenticated using (true) with check (true);
drop policy if exists "누구나 읽고 쓰기" on public.preserved_samples;
create policy "누구나 읽고 쓰기" on public.preserved_samples for all to anon, authenticated using (true) with check (true);
drop policy if exists "누구나 읽고 쓰기" on public.health_certificates;
create policy "누구나 읽고 쓰기" on public.health_certificates for all to anon, authenticated using (true) with check (true);

-- 보건증 스캔 파일 저장소 (주소로 바로 열리지 않게 비공개, 10MB까지, 사진·PDF만)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('health-certificates', 'health-certificates', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/gif', 'application/pdf'])
on conflict (id) do nothing;

drop policy if exists "직원 보건증 파일" on storage.objects;
drop policy if exists "누구나 보건증 파일" on storage.objects;
create policy "누구나 보건증 파일" on storage.objects for all to anon, authenticated
  using (bucket_id = 'health-certificates') with check (bucket_id = 'health-certificates');
