-- 오늘한끼 · 이용자 관리 (users.html)
-- Supabase → SQL Editor → New query 에 통째로 붙여 넣고 Run 하세요.
-- 여러 번 실행해도 괜찮게 만들었어요. (drop table 은 쓰지 않아요)
--
-- 만드는 표 5개 — 모두 member_ 로 시작해요
--   member_settings         기관별 이용자 관리 설정 (기관 유형, 정원, 운영 요일, 휴무일, 주민센터, 선정기준)
--   member_users            이용자 (주민등록번호는 받지 않아요. 생년월일·회원번호만)
--   member_attendance       출석·수령 기록 (경로식당 출석 / 도시락·밑반찬 수령)
--   member_welfare_checks   2일 이상 결석·미수령 이용자 안부확인 기록
--   member_service_changes  서비스 변경 기록 (예: 거동불편으로 경로식당 → 도시락)
--
-- org_id: 여러 복지관이 같은 프로젝트를 쓰므로 모든 표에 기관 id를 붙여요. (기본 'default')
-- 서비스 약속어: dining 경로식당, lunchbox 도시락, sidedish 밑반찬

-- ───────── 1. 설정 ─────────
create table if not exists public.member_settings (
  org_id      text primary key default 'default',
  value       jsonb not null default '{}'::jsonb,       -- 화면의 설정 전체 (users.js defaultSettings 모양)
  updated_at  timestamptz not null default now(),
  updated_by  uuid default auth.uid() references auth.users(id)
);

-- ───────── 2. 이용자 ─────────
create table if not exists public.member_users (
  id              uuid primary key default gen_random_uuid(),
  org_id          text not null default 'default',
  member_no       text not null,                            -- 회원번호 (기관 안에서 겹치지 않음)
  name            text not null,
  birth           date not null,                            -- 생년월일
  gender          text check (gender in ('여', '남', '')),
  address         text,
  dong            text,                                     -- 관할 동주민센터 (설정의 주민센터 이름)
  phone           text,
  guardian_phone  text,
  service         text not null check (service in ('dining', 'lunchbox', 'sidedish')),  -- 오늘 기준 서비스
  category        text not null check (category in ('수급자', '차상위', '기타', '일반')),   -- 명부의 구분 (일반 = 노인종합복지관 일반 이용자)
  priority        smallint check (priority between 1 and 4),                             -- 대상자 선정기준 1~4순위
  select_reason   text,                                     -- 선정사유 (수급자 외의 경우만)
  status          text not null check (status in ('신청', '대기', '이용', '종결')),
  process_step    smallint check (process_step between 1 and 4),  -- 선정절차 단계 (상태가 신청일 때)
  step_dates      jsonb not null default '{}'::jsonb,       -- {"1": "2026-10-01", "2": "2026-10-07", ...}
  apply_date      date,                                     -- 신청일
  reg_date        date,                                     -- 등록일 (이용 시작)
  end_date        date,                                     -- 종결일
  end_reason      text,
  mobility        boolean not null default false,           -- 거동불편
  service_history jsonb not null default '[]'::jsonb,       -- [{"from": "", "svc": "dining"}, {"from": "2026-09-15", "svc": "lunchbox"}]
  note            text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  updated_by      uuid default auth.uid() references auth.users(id),
  unique (org_id, member_no)
);
create index if not exists member_users_status_idx on public.member_users (org_id, status);

-- ───────── 3. 출석·수령 ─────────
create table if not exists public.member_attendance (
  org_id       text not null default 'default',
  att_key      text not null,                               -- 'YYYY-MM-DD|서비스|회원번호' (화면이 만들어 넣어요)
  attend_date  date not null,
  service      text not null check (service in ('dining', 'lunchbox', 'sidedish')),
  member_no    text not null,
  result       text not null check (result in ('출석', '결석')),     -- 도시락·밑반찬은 화면에 수령·미수령으로 보여요
  reason       text,                                        -- 결석 사유: 건강상의 이유, 병원 입원, 지방 출타, 가족 방문, 연락두절, 기타
  reason_etc   text,                                        -- 사유가 기타일 때
  check_method text check (check_method in ('유선', '방문', '')),
  check_date   date,                                        -- 확인일자
  memo         text,                                        -- 짧은 메모 (화면에서 개인정보를 자동으로 가려요)
  updated_at   timestamptz not null default now(),
  updated_by   uuid default auth.uid() references auth.users(id),
  primary key (org_id, att_key)
);
create index if not exists member_attendance_date_idx on public.member_attendance (org_id, attend_date);

-- ───────── 4. 안부확인 ─────────
create table if not exists public.member_welfare_checks (
  id           text primary key,                            -- 화면이 만든 id
  org_id       text not null default 'default',
  member_no    text not null,
  service      text check (service in ('dining', 'lunchbox', 'sidedish')),
  absent_from  date,                                        -- 연속 결석이 시작된 날
  check_date   date not null,
  method       text check (method in ('유선', '방문')),
  action       text,                                        -- 이상 없음, 재방문 필요, 주민센터 연계, 병원·119 연계
  memo         text,                                        -- 100자 이내, 상세한 개인정보는 적지 않아요
  created_at   timestamptz not null default now(),
  updated_by   uuid default auth.uid() references auth.users(id)
);
create index if not exists member_welfare_checks_idx on public.member_welfare_checks (org_id, check_date);

-- ───────── 5. 서비스 변경 ─────────
create table if not exists public.member_service_changes (
  id            text primary key,                           -- 화면이 만든 id
  org_id        text not null default 'default',
  member_no     text not null,
  from_service  text check (from_service in ('dining', 'lunchbox', 'sidedish')),
  to_service    text not null check (to_service in ('dining', 'lunchbox', 'sidedish')),
  change_date   date not null,                              -- 이 날부터 새 서비스
  reason        text,                                       -- 거동불편, 건강악화, 본인희망, 기타
  created_at    timestamptz not null default now(),
  updated_by    uuid default auth.uid() references auth.users(id)
);

-- ───────── 화면에서 읽고 쓸 수 있게 열기 (꼭 넣어요. 빠뜨리면 화면에서 아무것도 저장되지 않아요) ─────────
-- 주의: 로그인이 없어서 화면 주소와 키를 아는 사람은 누구나 이용자 이름·주소를 볼 수 있어요.
--       주소는 직원끼리만 나누고, 로그인이 생기면 아래 정책을 authenticated 만으로 좁혀 주세요.
alter table public.member_settings        enable row level security;
alter table public.member_users           enable row level security;
alter table public.member_attendance      enable row level security;
alter table public.member_welfare_checks  enable row level security;
alter table public.member_service_changes enable row level security;

drop policy if exists "누구나 읽고 쓰기" on public.member_settings;
create policy "누구나 읽고 쓰기" on public.member_settings
  for all to anon, authenticated using (true) with check (true);

drop policy if exists "누구나 읽고 쓰기" on public.member_users;
create policy "누구나 읽고 쓰기" on public.member_users
  for all to anon, authenticated using (true) with check (true);

drop policy if exists "누구나 읽고 쓰기" on public.member_attendance;
create policy "누구나 읽고 쓰기" on public.member_attendance
  for all to anon, authenticated using (true) with check (true);

drop policy if exists "누구나 읽고 쓰기" on public.member_welfare_checks;
create policy "누구나 읽고 쓰기" on public.member_welfare_checks
  for all to anon, authenticated using (true) with check (true);

drop policy if exists "누구나 읽고 쓰기" on public.member_service_changes;
create policy "누구나 읽고 쓰기" on public.member_service_changes
  for all to anon, authenticated using (true) with check (true);
