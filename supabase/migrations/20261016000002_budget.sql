-- 예산·보고 (담당: wlgusdl522)
-- 근거: 2026년 저소득 어르신 급식지원사업 운영지침(회계관리), 구청 분기 정산서 서식, 월별 급식 정산서
-- 이월액·잔액·정산서는 저장하지 않고 아래 기록으로 화면에서 계산합니다.
-- line_id 는 기관 설정(예산·보고 → 정산서 사업 구분)의 줄 id 입니다. (예: dining, lunchbox-winter)

-- 지출 (지침 회계 1~7: 통장 출금일 순 정리, 검수조서·사진·증빙, 체크카드 외 지출 소명, 간이영수증 승인)
create table if not exists public.budget_expenses (
  id                uuid primary key default gen_random_uuid(),
  org_id            text not null references public.orgs(id) on delete cascade,
  withdraw_date     date not null,                       -- 통장 출금일 (정리·집계 기준)
  pay_date          date,                                -- 지급 일시
  line_id           text not null,                       -- 정산서 사업 구분
  fund              text not null check (fund in ('city', 'district', 'self')),   -- 시보조금 / 구보조금 / 자부담
  category          text not null check (category in ('food', 'nonfood', 'health', 'allowance', 'consult', 'special', 'therapeutic', 'labor')),
  amount            bigint not null check (amount > 0),  -- 원
  purpose           text not null,                       -- 지급 목적
  payee             text not null,                       -- 지급 대상
  detail            text not null,                       -- 지급 내역
  pay_method        text not null default 'check_card' check (pay_method in ('check_card', 'cash', 'transfer', 'other_card')),
  ex_reason         text,                                -- 체크카드 예외 사유
  ex_proof          boolean not null default false,      -- 소명서 작성
  ex_reported       date,                                -- 구청 보고일
  inspected         boolean not null default false,      -- 물품검수조서 작성
  photo             boolean not null default false,      -- 구매 사진 첨부
  evidence          text[] not null default '{}',        -- 증빙 서류 (기관 설정 '증빙 종류' 이름)
  itemized          boolean not null default false,      -- 카드매출전표에 품목·수량·가격 표시
  simple_submitted  date,                                -- 간이영수증 소명자료 제출일
  simple_approved   date,                                -- 간이영수증 구청 승인일
  note              text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid default auth.uid(),
  check (pay_date is null or withdraw_date >= pay_date)
);
create index if not exists budget_expenses_org_date_idx on public.budget_expenses(org_id, withdraw_date);

-- 교부(수령)·이자 (보조금 전용통장 입금)
create table if not exists public.budget_receipts (
  id             uuid primary key default gen_random_uuid(),
  org_id         text not null references public.orgs(id) on delete cascade,
  received_date  date not null,                          -- 입금일
  line_id        text not null,
  fund           text not null check (fund in ('city', 'district')),
  kind           text not null check (kind in ('base', 'special', 'interest')),   -- 기본사업비 / 특식비 / 이자
  amount         bigint not null check (amount > 0),
  note           text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  created_by     uuid default auth.uid()
);
create index if not exists budget_receipts_org_date_idx on public.budget_receipts(org_id, received_date);

-- 연초 이월액 (전년도에서 넘어온 보조금 잔액)
create table if not exists public.budget_openings (
  org_id      text not null references public.orgs(id) on delete cascade,
  year        smallint not null,
  line_id     text not null,
  base        bigint not null default 0,
  special     bigint not null default 0,
  interest    bigint not null default 0,
  updated_at  timestamptz not null default now(),
  primary key (org_id, year, line_id)
);

-- 분기별 사업 구분: 신청 인원, 잔액 발생 사유(비고)
create table if not exists public.budget_quarter_lines (
  org_id      text not null references public.orgs(id) on delete cascade,
  year        smallint not null,
  quarter     smallint not null check (quarter between 1 and 4),
  line_id     text not null,
  applied     integer check (applied >= 0),              -- 신청 인원
  note        text,                                      -- 비고(잔액발생사유 등)
  updated_at  timestamptz not null default now(),
  primary key (org_id, year, quarter, line_id)
);

-- 월별 이용 인원 (출석·식수 화면이 연결되면 그쪽 자료로 채움)
create table if not exists public.budget_people (
  org_id           text not null references public.orgs(id) on delete cascade,
  month            date not null check (extract(day from month) = 1),   -- 그 달 1일
  line_id          text not null,
  served           integer check (served >= 0),          -- 수혜 인원
  total_days       smallint check (total_days between 0 and 31),
  served_days      smallint check (served_days between 0 and 31),       -- 지원 일수
  substitute_days  smallint check (substitute_days between 0 and 31),   -- 그중 대체식 일수
  month_total      integer check (month_total >= 0),     -- 월 누계 이용인원
  self_paid        integer check (self_paid >= 0),       -- 자부담 이용인원
  updated_at       timestamptz not null default now(),
  primary key (org_id, month, line_id)
);

-- updated_at 자동 갱신
do $$
declare t text;
begin
  foreach t in array array['budget_expenses', 'budget_receipts', 'budget_openings', 'budget_quarter_lines', 'budget_people'] loop
    execute format('drop trigger if exists %I_touch on public.%I', t, t);
    execute format('create trigger %I_touch before update on public.%I for each row execute function public.touch_updated_at()', t, t);
  end loop;
end $$;

-- 행 수준 보안: 자기 기관만 보기, 기관 관리자·담당자만 쓰기
do $$
declare t text;
begin
  foreach t in array array['budget_expenses', 'budget_receipts', 'budget_openings', 'budget_quarter_lines', 'budget_people'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I_read on public.%I', t, t);
    execute format('create policy %I_read on public.%I for select to authenticated using (public.is_org_member(org_id))', t, t);
    execute format('drop policy if exists %I_write on public.%I', t, t);
    execute format('create policy %I_write on public.%I for all to authenticated using (public.can_write_org(org_id)) with check (public.can_write_org(org_id))', t, t);
  end loop;
end $$;

grant select, insert, update, delete on public.budget_expenses, public.budget_receipts, public.budget_openings,
  public.budget_quarter_lines, public.budget_people to authenticated;
