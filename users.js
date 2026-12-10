/* 오늘한끼 · 이용자 관리 (MVP)
 * 저장은 users-db.js(UsersDB)가 맡아요: config.js에 Supabase 연결 정보가 있으면 Supabase, 없으면 이 브라우저.
 * 데이터 필드 약속어: 경로식당 dining, 도시락 lunchbox, 밑반찬 sidedish */
'use strict';

/* ───────── 상수 ───────── */
const SVC = { dining: '경로식당', lunchbox: '도시락', sidedish: '밑반찬' };
const SVC_KEYS = Object.keys(SVC);
const SVC_DOC = {
  dining:   { roster: '경로식당 급식 이용자 명부' },
  lunchbox: { roster: '도시락배달 이용자 명부' },
  sidedish: { roster: '밑반찬배달 이용자 명부' },
};
const STATUS = ['신청', '대기', '이용', '종결'];
const STATUS_CHIP = { 신청: 'chip-warn', 대기: 'chip-none', 이용: 'chip-ok', 종결: 'chip-none' };
const TYPES = ['수급자', '차상위', '기타', '일반'];
const RANK_TYPE = { 1: '기타', 2: '수급자', 3: '차상위', 4: '기타' };
const STEPS = [
  { t: '무료급식 지원 신청', d: '결식우려가 있는 저소득 어르신', who: '동주민센터 → 수행기관' },
  { t: '가정방문',          d: '지원대상 여부 판단',            who: '수행기관' },
  { t: '무료급식 신청',      d: '구청에 급식 신청',              who: '수행기관' },
  { t: '적격여부 결정',      d: '무료급식 적격 결정',            who: '어르신복지과' },
];
const END_REASONS = ['사망', '전출', '시설입소', '자격변동', '본인포기', '부적격', '기타'];
const CHANGE_REASONS = ['거동불편', '건강악화', '본인희망', '기타'];
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const HEAD = ['회원번호', '이름', '생년월일', '성별', '주소', '관할동', '연락처', '보호자연락처', '서비스유형', '구분', '선정순위', '선정사유',
  '상태', '선정절차단계', '신청일', '등록일', '종결일', '종결사유', '거동불편', '비고'];
const FIELD = { 회원번호: 'no', 이름: 'name', 성명: 'name', 생년월일: 'birth', 성별: 'gender', 주소: 'address', 관할동: 'dong', 연락처: 'phone',
  보호자연락처: 'guardian', 서비스유형: 'svc', 서비스: 'svc', 구분: 'type', 선정순위: 'rank', 선정사유: 'reason', 상태: 'status',
  선정절차단계: 'step', 신청일: 'applyDate', 등록일: 'regDate', 종결일: 'endDate', 종결사유: 'endReason', 거동불편: 'mobility', 비고: 'note' };

/* ───────── 날짜 ───────── */
const pad = n => String(n).padStart(2, '0');
const fmt = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return fmt(d); };
const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
const lastDay = ym => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };
const md = s => `${+s.slice(5, 7)}/${+s.slice(8, 10)}`;
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(parse(s));
const TODAY = fmt(TodayMeal.today());   // 체험 중이면 교육 기준일
const THIS_YM = TODAY.slice(0, 7);

/* ───────── 도움 함수 ───────── */
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const icon = id => `<svg class="icon" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const telHref = p => 'tel:' + String(p || '').replace(/[^\d+]/g, '');
const maskName = n => !n ? '' : n.length <= 1 ? n : n[0] + '○'.repeat(Math.max(2, n.length - 1)).slice(0, Math.max(2, n.length - 1));
const age = b => isDate(b) ? (+TODAY.slice(0, 4) - +b.slice(0, 4)) : '';
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.timer); toast.timer = setTimeout(() => { t.hidden = true; }, 3200);
}
function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* ───────── 저장소 ───────── */
let S;
const ui = { svcFilter: 'all', year: +TODAY.slice(0, 4), showNames: false, search: '', fStatus: '', fSvc: '', fRank: '',
  docSvc: 'dining', docMonth: THIS_YM };

// 기관 이름·지역·정원은 기관 설정 파일(orgs/default.js)과 기관 설정 화면의 값으로 시작해요
function orgDefaults() {
  let org = null;
  try { org = window.TodayMeal && TodayMeal.org(); } catch (e) { /* 기관 설정 없음 */ }
  const progs = (org && org.programs) || [];
  const cap = k => { const p = progs.find(x => x.key === k); return p ? +p.capacity || 0 : 0; };
  return { name: (org && org.name) || '○○노인복지관', region: (org && org.region) || '○○구',
    cap: { dining: cap('dining'), lunchbox: cap('lunchbox'), sidedish: cap('sidedish') } };
}
function defaultSettings() {
  const y = +TODAY.slice(0, 4), o = orgDefaults();
  return {
    orgType: 'senior', orgName: o.name, district: o.region,
    cap: o.cap,
    appr: { dining: { on: false, limit: '', doc: '' }, lunchbox: { on: false, limit: '', doc: '' }, sidedish: { on: false, limit: '', doc: '' } },
    centers: [{ dong: '○○1동', phone: '02-0000-0001' }, { dong: '○○2동', phone: '02-0000-0002' },
      { dong: '△△1동', phone: '02-0000-0003' }, { dong: '△△2동', phone: '02-0000-0004' }],
    criteria: {
      1: '생계급여수급자 부적합으로 탈락된 생활이 어려운 독거어르신으로서 실제 부양가족이 없는 자',
      2: '기초생활수급어르신(기준중위소득 48% 이하)',
      3: '실제 부양가족이 없는 차상위 어르신(기준중위소득 50% 이하)',
      4: '기타 구청장이 인정하는 어르신',
    },
    gsheetUrl: '', gsheetAt: '',
  };
}

const DB = window.UsersDB;
const REMOTE = DB.mode === 'supabase';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const emptyState = () => ({ settings: defaultSettings(), users: [], att: {}, checks: [], changes: [] });

/* 자료 읽기: Supabase가 비어 있으면 빈 상태로, 브라우저 저장이 비어 있으면 예시 자료로 시작해요 */
async function load() {
  let data = null;
  try { data = await DB.load(); }
  catch (e) {
    console.error(e);
    view().innerHTML = `<div class="card stack"><h2 class="title">자료를 불러오지 못했어요</h2>
      <p>인터넷 연결을 확인해 주세요. Supabase에 표를 아직 안 만들었다면 <b>supabase/users.sql</b>을 SQL Editor에서 실행해 주세요.</p>
      <p class="t-caption">${esc(e.message || e)}</p><div><button class="btn btn-dark" type="button" data-act="reload">다시 불러오기</button></div></div>`;
    return false;
  }
  S = data || (REMOTE ? emptyState() : seed());
  normalize();
  if (!data) save();
  return true;
}
function normalize() {
  S.settings = Object.assign(defaultSettings(), S.settings);
  S.att ||= {}; S.checks ||= []; S.changes ||= [];
  S.changes.forEach(c => { c.id ||= uid(); });
  S.users.forEach(u => { u.hist ||= [{ from: '', svc: u.svc }]; u.svc = svcAt(u, TODAY); u.stepDates ||= {}; });
}
function save() {
  DB.save(S).catch(() => toast('브라우저에 저장하지 못했어요. 설정에서 백업 파일을 내려받아 주세요.'));
}
function syncLine(st = DB.status()) {
  const el = $('#sync-line'); if (!el) return;
  if (!REMOTE) { el.innerHTML = '자료는 이 브라우저에 저장돼요 · 설정에서 백업할 수 있어요'; return; }
  const time = st.savedAt ? `${pad(st.savedAt.getHours())}:${pad(st.savedAt.getMinutes())}` : '';
  el.innerHTML = st.error ? `<span class="chip chip-danger">저장하지 못했어요</span> 인터넷 연결을 확인해 주세요 <button class="btn btn-line" type="button" data-act="retry-save">다시 저장</button>`
    : st.saving ? '<span class="chip chip-warn">저장 중</span> Supabase에 올리고 있어요'
    : `<span class="chip chip-ok">Supabase</span> 함께 쓰는 저장소에 저장돼요${time ? ` · ${time} 저장됨` : ''} <button class="btn btn-line" type="button" data-act="reload">새로 불러오기</button>`;
}
DB.onStatus(syncLine);

/* ───────── 규칙 ───────── */
const isSenior = () => S.settings.orgType === 'senior';
const orgLabel = () => isSenior() ? '노인종합복지관' : '종합사회복지관';
const typesForOrg = () => isSenior() ? TYPES : TYPES.filter(t => t !== '일반');
function svcAt(u, ds) { let s = u.hist[0].svc; for (const h of u.hist) if (h.from <= ds) s = h.svc; return s; }
function activeOn(u, ds) {
  if (u.status !== '이용' && u.status !== '종결') return false;
  if (u.regDate && ds < u.regDate) return false;
  if (u.status === '종결' && !u.endDate) return false;
  if (u.endDate && ds > u.endDate) return false;
  return true;
}
const usersOn = (svc, ds) => S.users.filter(u => activeOn(u, ds) && svcAt(u, ds) === svc).sort(byNo);
const byNo = (a, b) => a.no.localeCompare(b.no, 'ko', { numeric: true });
const userBy = no => S.users.find(u => u.no === no);
const showName = u => ui.showNames ? esc(u.name) : esc(maskName(u.name));

/* 정원률: 실무자가 정원(식수인원)의 110%까지 받으며 등록합니다. */
function capInfo(svc) {
  const cap = +S.settings.cap[svc] || 0;
  const list = S.users.filter(u => u.status === '이용' && u.svc === svc);
  const gen = isSenior() ? list.filter(u => u.type === '일반').length : 0;
  const n = list.length - gen;
  const max = Math.floor(cap * 1.1);
  const ap = S.settings.appr[svc];
  const approved = ap.on && +ap.limit > max;
  const limit = approved ? +ap.limit : max;
  const rate = cap ? n / cap * 100 : 0;
  const level = n <= cap ? 'ok' : n <= limit ? 'warn' : 'over';
  return { cap, n, gen, max, limit, rate, level, approved, ap, left: limit - n };
}
async function confirmCapacity(svc, type) {
  if (isSenior() && type === '일반') return true;
  const c = capInfo(svc);
  if (c.n + 1 <= c.limit) return true;
  return ask(`${SVC[svc]} 정원 ${c.cap}명의 ${c.approved ? '구청장 승인 인원' : '110%'}(${c.limit}명)를 넘어요.\n지금 ${c.n}명 → ${c.n + 1}명이 돼요. 계속할까요?`);
}

/* 서비스 변경: 변경일부터 명부·출석부·정원이 새 서비스로 바뀝니다. */
function changeService(u, to, date, reason) {
  const from = svcAt(u, date);
  if (from === to) return false;
  u.hist = u.hist.filter(h => h.from < date || h.from === '');
  if (u.hist.length === 1 && u.hist[0].from === '' && date <= (u.regDate || '')) u.hist[0].svc = to;
  else u.hist.push({ from: date, svc: to });
  u.svc = svcAt(u, TODAY);
  S.changes.push({ id: uid(), no: u.no, from, to, date, reason, at: TODAY });
  return true;
}

/* ───────── 예시 데이터 (가린 이름·가짜 연락처만) ─────────
 * 예시 기관 「한끼노인복지관」 이야기 (출석·식수 화면의 예시와 같은 숫자예요):
 *   경로식당 76명 · 도시락 18명 · 밑반찬 24명 이용 중
 *   선정 절차 4명(경로식당 2명 · 도시락 2명) — 도시락은 이분들이 시작하면 정원 20명이 차요 → 도시락 대기 3명
 *   이번 달 종결 1명(4일 전 시설입소), 지난 종결 4명
 *   한 달 전 거동이 불편해져 경로식당 → 도시락으로 바꾼 분 1명
 */
function seed() {
  const rnd = mulberry32(20261014);
  const pick = a => a[Math.floor(rnd() * a.length)];
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  S = { settings: defaultSettings(), users: [], att: {}, checks: [], changes: [] };
  const sur = ['김', '이', '박', '최', '정', '강', '조', '윤', '장', '임', '한', '오', '서', '신', '권', '황'];
  const start = `${+TODAY.slice(0, 4) - 1}-01-01`;
  const monthStart = TODAY.slice(0, 8) + '01';
  const rows = [];
  const add = (n, svc, status, extra) => { for (let k = 0; k < n; k++) rows.push(Object.assign({ svc, status }, extra)); };
  add(76, 'dining', '이용');
  add(17, 'lunchbox', '이용');
  add(1, 'lunchbox', '이용', { moved: true });
  add(24, 'sidedish', '이용');
  [[1, 'dining'], [2, 'lunchbox'], [3, 'dining'], [4, 'lunchbox']].forEach(([step, svc]) => add(1, svc, '신청', { step }));
  add(3, 'lunchbox', '대기');
  add(1, 'dining', '종결', { endNow: true });
  add(2, 'dining', '종결'); add(1, 'lunchbox', '종결'); add(1, 'sidedish', '종결');
  // 등록 번호가 사업별로 몰리지 않게 섞어요 (씨앗이 같아서 누가 열어도 같은 순서예요)
  for (let i = rows.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [rows[i], rows[j]] = [rows[j], rows[i]]; }
  rows.forEach((r, i) => {
    const svc = r.moved ? 'dining' : r.svc;
    const general = svc === 'dining' && r.status === '이용' && rnd() < 0.12;
    const rank = general ? '' : pick([2, 2, 2, 3, 3, 1, 4]);
    const u = {
      no: 'M' + pad(i + 1).padStart(4, '0'), name: pick(sur) + '○○',
      birth: `${ri(1934, 1954)}-${pad(ri(1, 12))}-${pad(ri(1, 28))}`, gender: rnd() < 0.7 ? '여' : '남',
      dong: pick(S.settings.centers).dong, phone: `010-0000-${pad(i + 1).padStart(4, '0')}`,
      guardian: rnd() < 0.5 ? `010-0001-${pad(i + 1).padStart(4, '0')}` : '',
      svc, type: general ? '일반' : RANK_TYPE[rank], rank: rank ? String(rank) : '', reason: '',
      status: '이용', step: '', applyDate: '', regDate: '', endDate: '', endReason: '',
      mobility: svc !== 'dining', note: '', stepDates: {}, hist: [{ from: '', svc }],
    };
    u.address = `${S.settings.district} ${u.dong} ○○로 ${ri(10, 99)}`;
    if (u.type === '기타') u.reason = rank === 1 ? '생계급여 탈락, 독거' : '구청장 인정';
    if (u.type === '차상위') u.reason = '차상위, 부양가족 없음';
    if (r.status === '대기') { u.status = '대기'; u.applyDate = addDays(TODAY, -ri(10, 90)); }
    else if (r.status === '신청') {
      u.status = '신청'; u.step = String(r.step); u.applyDate = addDays(TODAY, -ri(5 + (r.step - 1) * 6, 40));
      if (u.step === '1') u.rank = '';
      for (let st = 1; st <= r.step; st++) u.stepDates[st] = addDays(u.applyDate, (st - 1) * 6);
    } else if (r.status === '종결' && !r.endNow) {
      u.regDate = addDays(start, ri(-300, 120));
      u.applyDate = addDays(u.regDate, -ri(14, 40));
      u.status = '종결';
      u.endDate = addDays(u.regDate, ri(60, Math.max(61, daysBetween(u.regDate, monthStart) - 1)));
      u.endReason = pick(['전출', '본인포기', '사망']);
    } else {
      u.regDate = addDays(start, ri(-300, daysBetween(start, TODAY) - 40));
      u.applyDate = addDays(u.regDate, -ri(14, 40));
      if (r.endNow) { u.status = '종결'; u.endDate = addDays(TODAY, -4); u.endReason = '시설입소'; }
    }
    S.users.push(u);
    if (r.moved) { changeService(u, 'lunchbox', addDays(TODAY, -30), '거동불편'); u.mobility = true; }
  });
  return S;
}

/* ───────── 화면 전환 ───────── */
const VIEWS = { dash: viewDash, users: viewUsers, process: viewProcess, docs: viewDocs, settings: viewSettings };
let current = 'dash';
function route() {
  const h = (location.hash || '#dash').slice(1);
  current = VIEWS[h] ? h : 'dash';
  closeDialog();
  $$('.tabs a').forEach(a => a.toggleAttribute('aria-current', a.getAttribute('href') === '#' + current));
  $$('.tabs a[aria-current]').forEach(a => a.setAttribute('aria-current', 'page'));
  render();
}
function render() {
  updateHeader();
  VIEWS[current]();
}
function updateHeader() {
  $('#org-pill').textContent = orgLabel();
  $('#org-line').textContent = `${S.settings.orgName} · ${S.settings.district} · ${TODAY.replace(/-/g, '.')} (${WEEK[parse(TODAY).getDay()]})`;
}
const view = () => $('#view');

/* ───────── 1. 현황 대시보드 ───────── */
function viewDash() {
  const f = ui.svcFilter;
  const inSvc = u => f === 'all' || u.svc === f;
  const svcs = f === 'all' ? SVC_KEYS : [f];
  const cnt = st => S.users.filter(u => u.status === st && inSvc(u)).length;
  const endedM = S.users.filter(u => u.status === '종결' && inSvc(u) && (u.endDate || '').startsWith(THIS_YM)).length;
  const flow = flowStats(inSvc);
  const years = flow.years;
  if (!years.includes(String(ui.year))) { years.push(String(ui.year)); years.sort(); }
  const months = Array.from({ length: 12 }, (_, i) => `${ui.year}-${pad(i + 1)}`);

  const active = S.users.filter(u => u.status === '이용' && inSvc(u));
  const waiting = S.users.filter(u => u.status === '대기' && inSvc(u)).sort((a, b) => (a.rank || 9) - (b.rank || 9) || a.applyDate.localeCompare(b.applyDate));
  const ended = S.users.filter(u => u.status === '종결' && inSvc(u) && (u.endDate || '').startsWith(String(ui.year)));

  const segBtn = (v, label) => `<button type="button" data-act="svc-filter" data-v="${v}" aria-pressed="${f === v}">${label}</button>`;
  view().innerHTML = `
  <section>
    <div class="sec-head">
      <div><h2 class="title">한눈에 보기</h2><p class="muted">오늘 ${md(TODAY)} 기준이에요.</p></div>
      <div class="seg" role="group" aria-label="서비스 고르기">${segBtn('all', '전체')}${SVC_KEYS.map(k => segBtn(k, SVC[k])).join('')}</div>
    </div>
    <div class="grid-auto">
      ${stat('현재 이용자', active.length, '명', isSenior() ? `무료급식 ${active.filter(u => u.type !== '일반').length}명 · 일반 ${active.filter(u => u.type === '일반').length}명` : '이용 상태')}
      ${stat('대기', cnt('대기'), '명', '적격 결정 후 자리를 기다려요')}
      ${stat('선정절차 진행', cnt('신청'), '명', '신청 ~ 적격여부 결정', '#process')}
      ${stat('이번 달 종결', endedM, '명', `${+THIS_YM.slice(5)}월 종결 처리`)}
    </div>
  </section>

  <section>
    <div class="sec-head"><div><h2 class="title">정원 대비 이용자</h2>
      <p class="muted">정원(식수인원)의 110%까지 선정할 수 있어요. 구청장 사전 승인을 받으면 넘을 수 있어요.</p></div>
      <a class="btn btn-line" href="#settings">정원 바꾸기</a></div>
    <div class="grid-3">${svcs.map(capCard).join('')}</div>
  </section>

  <section class="grid-2 top">
    <article class="card">
      <h3 class="t-card">현재 이용자 구성</h3>
      ${hbars('구분별', typesForOrg().map(t => [t, active.filter(u => u.type === t).length]))}
      ${hbars('선정순위별', [1, 2, 3, 4].map(r => [`${r}순위`, active.filter(u => u.rank === String(r)).length]).concat(isSenior() ? [['해당 없음', active.filter(u => !u.rank).length]] : []))}
      ${f === 'all' ? hbars('서비스별', SVC_KEYS.map(k => [SVC[k], active.filter(u => u.svc === k).length])) : ''}
    </article>
    <article class="card">
      <h3 class="t-card">종결현황 <span class="muted t-label">${ui.year}년 · ${ended.length}명</span></h3>
      ${ended.length ? hbars('종결사유별', END_REASONS.map(r => [r, ended.filter(u => u.endReason === r).length]).filter(r => r[1])) : '<p class="empty">종결된 분이 없어요.</p>'}
    </article>
  </section>

  <section class="card">
    <div class="sec-head"><div><h2 class="title">월별 이용현황</h2><p class="muted">막대는 그달 말 이용자 수예요. 막대에 마우스를 올리면 신규 등록과 종결 인원이 보여요.</p></div>
      <label class="field">연도<select class="input" data-chg="year">${years.map(y => `<option ${+y === ui.year ? 'selected' : ''}>${y}</option>`).join('')}</select></label></div>
    <div class="chart-wrap"><svg class="chart" id="chart-month" role="img" aria-label="${ui.year}년 월말 이용자 막대그래프"></svg><div class="tooltip" hidden></div></div>
    <details><summary>표로 보기</summary><div class="table-wrap"><table>
      <thead><tr><th>월</th><th class="num">월말 이용자</th><th class="num">신규 등록</th><th class="num">종결</th></tr></thead>
      <tbody>${months.map(m => `<tr><td>${+m.slice(5)}월</td><td class="num">${m > THIS_YM ? '-' : endCount(m, svcs) + '명'}</td><td class="num">${flow.reg[m] || 0}명</td><td class="num">${flow.end[m] || 0}명</td></tr>`).join('')}</tbody>
    </table></div></details>
  </section>

  <section class="card">
    <h2 class="title">연도별 이용현황</h2>
    <p class="muted">막대는 그해 말(올해는 오늘) 이용자 수예요.</p>
    <div class="chart-wrap"><svg class="chart" id="chart-year" role="img" aria-label="연도별 연말 이용자 막대그래프"></svg><div class="tooltip" hidden></div></div>
    <details><summary>표로 보기</summary><div class="table-wrap"><table><thead><tr><th>연도</th><th class="num">연말 이용자</th><th class="num">신규 등록</th><th class="num">종결</th></tr></thead>
    <tbody>${years.map(y => `<tr><td>${y}년</td><td class="num">${yearEndCount(y, svcs)}명</td><td class="num">${flow.regY[y] || 0}명</td><td class="num">${flow.endY[y] || 0}명</td></tr>`).join('')}</tbody></table></div></details>
  </section>

  <section class="card">
    <div class="sec-head"><div><h2 class="title">대기현황</h2><p class="muted">선정순위가 높고 오래 기다린 순서예요.</p></div>
      <label class="check"><input type="checkbox" data-chg="names" ${ui.showNames ? 'checked' : ''}>이름 전체 보기</label></div>
    ${waiting.length ? `<div class="table-wrap"><table><thead><tr><th>순번</th><th>이름</th><th>회원번호</th><th>서비스</th><th>선정순위</th><th>신청일</th><th class="num">대기</th><th></th></tr></thead><tbody>
      ${waiting.map((u, i) => `<tr><td>${i + 1}</td><td>${showName(u)} 님</td><td>${esc(u.no)}</td><td>${SVC[u.svc]}</td><td>${u.rank ? u.rank + '순위' : '-'}</td><td>${esc(u.applyDate)}</td>
        <td class="num">${u.applyDate ? daysBetween(u.applyDate, TODAY) + '일' : '-'}</td><td><button class="btn btn-line" type="button" data-act="start-use" data-no="${esc(u.no)}">이용 시작</button></td></tr>`).join('')}
    </tbody></table></div>` : '<p class="empty">대기 중인 분이 없어요.</p>'}
  </section>`;

  drawBars($('#chart-month'), months.map(m => {
    const n = m > THIS_YM ? 0 : endCount(m, svcs);
    return { label: `${+m.slice(5)}월`, v: n, hl: m === THIS_YM, tip: `${ui.year}년 ${+m.slice(5)}월 · 월말 이용자 ${m > THIS_YM ? '-' : n + '명'} · 신규 등록 ${flow.reg[m] || 0}명 · 종결 ${flow.end[m] || 0}명` };
  }));
  drawBars($('#chart-year'), years.map(y => {
    const n = yearEndCount(y, svcs);
    return { label: `${y}`, v: n, hl: y === TODAY.slice(0, 4), tip: `${y}년 · 연말 이용자 ${n}명 · 신규 등록 ${flow.regY[y] || 0}명 · 종결 ${flow.endY[y] || 0}명` };
  }));
}
function stat(label, n, unit, sub, href) {
  return `<article class="card stat"><p class="t-label muted">${label}</p><p class="display-l">${n}<span class="unit">${unit}</span></p>
    <p class="muted">${sub}</p>${href ? `<a href="${href}" class="t-label" style="display:inline-flex;min-height:44px;align-items:center;color:var(--brand)">자세히 보기 →</a>` : ''}</article>`;
}
function capCard(svc) {
  const c = capInfo(svc);
  const scale = Math.max(130, c.rate + 10, c.cap ? c.limit / c.cap * 100 + 10 : 0);
  const chip = c.level === 'ok' ? '<span class="chip chip-ok">정원 이내</span>'
    : c.level === 'warn' ? `<span class="chip chip-warn">${c.n > c.max ? '구청장 승인 범위' : '10% 추가 선정 중'}</span>`
    : `<span class="chip chip-danger">${c.approved ? '승인 인원 초과' : '110% 초과'}</span>`;
  return `<article class="card">
    <div class="row-gap" style="justify-content:space-between"><h3 class="t-card">${SVC[svc]}</h3>${chip}</div>
    <p style="margin-top:var(--space-3)"><span class="cap-num">${c.cap ? c.rate.toFixed(1) : '-'}%</span></p>
    <div class="cap-bar" role="img" aria-label="정원 ${c.cap}명 중 ${c.n}명, ${c.rate.toFixed(1)}%">
      <span class="fill ${c.level}" style="width:${Math.min(100, c.rate / scale * 100)}%"></span>
      <span class="mark" style="left:${100 / scale * 100}%"><span>100%</span></span>
      <span class="mark" style="left:${110 / scale * 100}%"><span>110%</span></span>
    </div>
    <p><b>${c.n}명</b> / 정원 ${c.cap}명 · ${c.left >= 0 ? `추가 가능 <b>${c.left}명</b>` : `<b>${-c.left}명 초과</b>`} (최대 ${c.limit}명)</p>
    ${c.approved ? `<p class="t-caption" style="margin-top:4px">구청장 승인 ${c.ap.limit}명${c.ap.doc ? ' · ' + esc(c.ap.doc) : ''}</p>` : ''}
    ${c.gen ? `<p class="t-caption" style="margin-top:4px">일반 이용자 ${c.gen}명은 정원 계산에서 빼요</p>` : ''}
  </article>`;
}
function hbars(title, rows) {
  const max = Math.max(1, ...rows.map(r => r[1]));
  return `<p class="t-label" style="margin-top:var(--space-4)">${title}</p><ul class="hbars">${rows.map(([k, v]) =>
    `<li><span>${esc(k)}</span><span class="track"><span style="width:${v / max * 100}%"></span></span><b>${v}명</b></li>`).join('')}</ul>`;
}
/* 등록·종결 흐름: 월·연도별 신규 등록(이용 시작)과 종결 인원 */
function flowStats(inSvc) {
  const reg = {}, end = {}, regY = {}, endY = {}, ys = new Set([TODAY.slice(0, 4)]);
  S.users.forEach(u => {
    if (!inSvc(u) || (u.status !== '이용' && u.status !== '종결')) return;
    if (u.regDate) { reg[u.regDate.slice(0, 7)] = (reg[u.regDate.slice(0, 7)] || 0) + 1; regY[u.regDate.slice(0, 4)] = (regY[u.regDate.slice(0, 4)] || 0) + 1; ys.add(u.regDate.slice(0, 4)); }
    if (u.status === '종결' && u.endDate) { end[u.endDate.slice(0, 7)] = (end[u.endDate.slice(0, 7)] || 0) + 1; endY[u.endDate.slice(0, 4)] = (endY[u.endDate.slice(0, 4)] || 0) + 1; }
  });
  const sorted = [...ys].sort(), years = [];
  for (let y = +sorted[0]; y <= +TODAY.slice(0, 4); y++) years.push(String(y));
  return { reg, end, regY, endY, years: years.slice(-6) };
}
const countOn = (ds, svcs) => svcs.reduce((n, svc) => n + usersOn(svc, ds).length, 0);
const endCount = (m, svcs) => countOn(m === THIS_YM ? TODAY : `${m}-${pad(lastDay(m))}`, svcs);
const yearEndCount = (y, svcs) => countOn(y === TODAY.slice(0, 4) ? TODAY : `${y}-12-31`, svcs);

/* 막대그래프 (단일 계열, 이번 달·올해만 강조) */
function drawBars(svg, items) {
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, at, p) => { const n = document.createElementNS(NS, tag); for (const k in at) n.setAttribute(k, at[k]); p.appendChild(n); return n; };
  const tip = svg.nextElementSibling;
  svg.innerHTML = '';
  const W = svg.clientWidth || 600, H = svg.clientHeight || 240, m = { t: 12, r: 8, b: 28, l: 44 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const raw = Math.max(1, ...items.map(i => i.v));
  const step = Math.pow(10, Math.floor(Math.log10(raw))) / 2;
  const max = Math.ceil(raw / step) * step;
  const y = v => m.t + ih - v / max * ih;
  const g = el('g', { class: 'grid' }, svg);
  for (let i = 0; i <= 4; i++) {
    const v = Math.round(max / 4 * i);
    el('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }, g);
    el('text', { x: m.l - 8, y: y(v) + 4, 'text-anchor': 'end' }, g).textContent = v;
  }
  const band = iw / items.length, bw = Math.max(6, Math.min(36, band - 8));
  items.forEach((it, i) => {
    const x = m.l + band * i + (band - bw) / 2, top = y(it.v), h = m.t + ih - top;
    if (h > 0) {
      const r = Math.min(4, h, bw / 2);
      el('path', { class: 'bar' + (it.hl ? ' hl' : ''), d: `M${x},${top + h}V${top + r}Q${x},${top} ${x + r},${top}H${x + bw - r}Q${x + bw},${top} ${x + bw},${top + r}V${top + h}Z` }, svg);
    }
    el('text', { x: x + bw / 2, y: H - 8, 'text-anchor': 'middle' }, svg).textContent = it.label;
    const hit = el('rect', { class: 'hit', x: m.l + band * i, y: m.t, width: band, height: ih, tabindex: 0, role: 'img', 'aria-label': it.tip }, svg);
    const show = () => { tip.textContent = it.tip; tip.hidden = false; tip.style.left = Math.min(W - 120, Math.max(120, x + bw / 2)) + 'px'; tip.style.top = Math.max(16, top) + 'px'; };
    const hide = () => { tip.hidden = true; };
    hit.addEventListener('mouseenter', show); hit.addEventListener('focus', show);
    hit.addEventListener('mouseleave', hide); hit.addEventListener('blur', hide);
  });
}

/* ───────── 2. 이용자 목록·등록 ───────── */
function viewUsers() {
  const q = ui.search.trim();
  const list = S.users.filter(u => (!q || u.name.includes(q) || u.no.includes(q)) && (!ui.fStatus || u.status === ui.fStatus)
    && (!ui.fSvc || u.svc === ui.fSvc) && rankMatch(u, ui.fRank)).sort(byNo);
  const bad = isSenior() ? [] : S.users.filter(u => u.type === '일반' && u.status !== '종결');
  view().innerHTML = `
  <section>
    <div class="sec-head">
      <div><h2 class="title">이용자 목록</h2><p class="muted">모두 ${S.users.length}명 · 이용 ${S.users.filter(u => u.status === '이용').length}명 · 대기 ${S.users.filter(u => u.status === '대기').length}명 · 신청 ${S.users.filter(u => u.status === '신청').length}명 · 종결 ${S.users.filter(u => u.status === '종결').length}명</p></div>
      <div class="toolbar">
        <button class="btn btn-primary" type="button" data-act="new-user">${icon('plus')}이용자 등록</button>
        <button class="btn btn-dark" type="button" data-act="import-users">${icon('up')}엑셀 가져오기</button>
        <button class="btn btn-line" type="button" data-act="gsheet">구글 시트 불러오기</button>
        <button class="btn btn-line" type="button" data-act="template">${icon('down')}등록 양식 내려받기</button>
        <button class="btn btn-line" type="button" data-act="export-users">목록 엑셀 내려받기</button>
      </div>
    </div>
    ${bad.length ? `<p class="notice" style="margin-bottom:var(--space-4)">${icon('info')}종합사회복지관은 일반 어르신이 이용할 수 없어요. '일반 이용'으로 등록된 분 ${bad.length}명을 확인해 주세요.</p>` : ''}
    <div class="card">
      <div class="toolbar" style="margin-bottom:var(--space-4)">
        <label class="field">이름·회원번호 찾기<input class="input" type="search" data-chg="search" value="${esc(ui.search)}" placeholder="예) M0012"></label>
        <label class="field">상태<select class="input" data-chg="fStatus"><option value="">전체</option>${STATUS.map(s => `<option ${ui.fStatus === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
        <label class="field">서비스<select class="input" data-chg="fSvc"><option value="">전체</option>${SVC_KEYS.map(k => `<option value="${k}" ${ui.fSvc === k ? 'selected' : ''}>${SVC[k]}</option>`).join('')}</select></label>
        <label class="field">선정순위<select class="input" data-chg="fRank"><option value="">전체</option>${RANK_FILTER().map(([v, t]) => `<option value="${v}" ${ui.fRank === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="check"><input type="checkbox" data-chg="names" ${ui.showNames ? 'checked' : ''}>이름 전체 보기</label>
      </div>
      ${list.length ? `<div class="table-wrap"><table>
        <thead><tr><th>회원번호</th><th>이름</th><th>생년월일</th><th>서비스</th><th>선정순위</th><th>상태</th><th>등록일</th><th>종결일</th><th>관할동</th><th></th></tr></thead>
        <tbody>${list.map(u => `<tr>
          <td>${esc(u.no)}</td><td>${showName(u)} 님</td><td>${esc(u.birth)} <span class="muted">(${age(u.birth)}세)</span></td>
          <td>${SVC[u.svc]}${u.hist.length > 1 ? ' <span class="chip chip-warn">변경</span>' : ''}</td>
          <td>${rankLabel(u)}</td>
          <td><span class="chip ${STATUS_CHIP[u.status]}">${u.status}${u.status === '신청' && u.step ? ` ${u.step}단계` : ''}</span></td>
          <td>${esc(u.regDate) || '-'}</td><td>${esc(u.endDate) || '-'}</td><td>${esc(u.dong)}</td>
          <td><button class="btn btn-line" type="button" data-act="edit-user" data-no="${esc(u.no)}">보기·수정</button></td></tr>`).join('')}
        </tbody></table></div>` : '<p class="empty">찾는 이용자가 없어요.</p>'}
    </div>
  </section>`;
}

/* 목록에서는 개인정보인 구분(수급자·차상위 등) 대신 선정순위만 보여요. 구분은 이용자 상세와 명부에만 나와요. */
function rankLabel(u) {
  if (u.type === '일반') return isSenior() ? '일반 이용' : '<span class="chip chip-danger">일반 · 확인 필요</span>';
  return u.rank ? `${u.rank}순위` : '<span class="muted">미정</span>';
}
const RANK_FILTER = () => [['1', '1순위'], ['2', '2순위'], ['3', '3순위'], ['4', '4순위'], ...(isSenior() ? [['general', '일반 이용']] : []), ['none', '미정 (선정 전)']];
function rankMatch(u, f) {
  if (!f) return true;
  if (f === 'general') return u.type === '일반';
  if (f === 'none') return u.type !== '일반' && !u.rank;
  return u.type !== '일반' && u.rank === f;
}

function userForm(u, preset = {}) {
  const isNew = !u;
  const d = Object.assign({ no: nextNo(), name: '', birth: '', gender: '여', address: '', dong: S.settings.centers[0]?.dong || '', phone: '', guardian: '',
    svc: 'dining', type: '수급자', rank: '2', reason: '', status: '신청', step: '1', applyDate: TODAY, regDate: '', endDate: '', endReason: '', mobility: false, note: '' }, u || {}, preset);
  const opt = (list, v, labels) => list.map((x, i) => `<option value="${esc(x)}" ${String(v) === String(x) ? 'selected' : ''}>${esc(labels ? labels[i] : x)}</option>`).join('');
  const histHtml = u && u.hist.length > 1 ? `<ul class="t-caption" style="margin:var(--space-2) 0 0;padding-left:18px">${u.hist.slice(1).map(h => `<li>${md(h.from)} ${h.from.slice(0, 4)}년부터 ${SVC[h.svc]}</li>`).join('')}</ul>` : '';
  openDialog(isNew ? '이용자 등록' : `이용자 정보 · ${esc(u.no)}`, `
    <form id="user-form" class="stack" novalidate>
      <fieldset><legend>기본 정보</legend><div class="form-grid">
        <label class="field">회원번호 *<input class="input" name="no" value="${esc(d.no)}" ${isNew ? '' : 'readonly'} required></label>
        <label class="field">이름 *<input class="input" name="name" value="${esc(d.name)}" required autocomplete="off"></label>
        <label class="field">생년월일 *<input class="input" type="date" name="birth" value="${esc(d.birth)}" required></label>
        <label class="field">성별<select class="input" name="gender">${opt(['여', '남'], d.gender)}</select></label>
        <label class="field">관할 동주민센터 *<select class="input" name="dong">${opt(S.settings.centers.map(c => c.dong), d.dong)}</select></label>
        <label class="field">연락처<input class="input" name="phone" value="${esc(d.phone)}" inputmode="tel"></label>
        <label class="field span-2">주소 *<input class="input" name="address" value="${esc(d.address)}"></label>
        <label class="field">보호자 연락처<input class="input" name="guardian" value="${esc(d.guardian)}" inputmode="tel"></label>
      </div><p class="t-caption" style="margin-top:var(--space-2)">주민등록번호는 받지 않아요. 생년월일과 회원번호로만 관리해요.</p></fieldset>
      <fieldset><legend>선정 정보</legend><div class="form-grid">
        <label class="field">서비스 *<select class="input" name="svc" ${isNew ? '' : 'disabled'}>${opt(SVC_KEYS, d.svc, SVC_KEYS.map(k => SVC[k]))}</select></label>
        <label class="field">구분 *<select class="input" name="type">${opt(typesForOrg(), d.type)}</select></label>
        <label class="field">선정순위<select class="input" name="rank">${opt(['', '1', '2', '3', '4'], d.rank, ['해당 없음', '1순위', '2순위', '3순위', '4순위'])}</select></label>
        <p class="span-3 t-caption" id="rank-desc">${d.rank ? esc(S.settings.criteria[d.rank]) : '일반 이용자(노인종합복지관)는 선정순위가 없어요.'}</p>
        <label class="field span-2">선정사유 <span class="muted">(수급자 외의 경우만)</span><input class="input" name="reason" value="${esc(d.reason)}" maxlength="40"></label>
        <label class="check"><input type="checkbox" name="mobility" ${d.mobility ? 'checked' : ''}>거동불편</label>
      </div>
      ${isNew ? '' : `<p class="t-caption" style="margin-top:var(--space-2)">지금 서비스: <b>${SVC[u.svc]}</b> · 서비스를 바꾸려면 아래 '서비스 변경'을 써 주세요.</p>${histHtml}`}</fieldset>
      <fieldset><legend>상태</legend><div class="form-grid">
        <label class="field">상태 *<select class="input" name="status">${opt(STATUS, d.status)}</select></label>
        <label class="field">선정절차 단계<select class="input" name="step">${opt(['', '1', '2', '3', '4'], d.step, ['-', ...STEPS.map((s, i) => `${i + 1}. ${s.t}`)])}</select></label>
        <label class="field">신청일<input class="input" type="date" name="applyDate" value="${esc(d.applyDate)}"></label>
        <label class="field">등록일(이용 시작)<input class="input" type="date" name="regDate" value="${esc(d.regDate)}"></label>
        <label class="field">종결일<input class="input" type="date" name="endDate" value="${esc(d.endDate)}"></label>
        <label class="field">종결사유<select class="input" name="endReason">${opt(['', ...END_REASONS], d.endReason, ['-', ...END_REASONS])}</select></label>
        <label class="field span-3">비고<input class="input" name="note" value="${esc(d.note)}" maxlength="60"></label>
      </div></fieldset>
      ${!isNew && u.status === '이용' ? `<fieldset><legend>서비스 변경 <span class="muted t-label">(거동불편 등)</span></legend><div class="form-grid">
        <label class="field">바꿀 서비스<select class="input" id="chg-to">${opt(SVC_KEYS.filter(k => k !== u.svc), '', SVC_KEYS.filter(k => k !== u.svc).map(k => SVC[k]))}</select></label>
        <label class="field">변경일<input class="input" type="date" id="chg-date" value="${TODAY}"></label>
        <label class="field">변경사유<select class="input" id="chg-reason">${opt(CHANGE_REASONS, '거동불편')}</select></label>
      </div><p class="t-caption" style="margin:var(--space-2) 0">변경일부터 명부·출석부·수령부·정원 계산이 새 서비스로 바뀌어요.</p>
      <button class="btn btn-dark" type="button" data-act="change-svc" data-no="${esc(u.no)}">서비스 변경하기</button></fieldset>` : ''}
      <p class="err" id="form-err" role="alert"></p>
    </form>`,
    `${isNew ? '' : `<button class="btn btn-line" type="button" data-act="delete-user" data-no="${esc(u.no)}">삭제</button>`}
     <button class="btn btn-line" type="button" data-act="close">닫기</button>
     <button class="btn btn-primary" type="submit" form="user-form">${isNew ? '등록하기' : '저장하기'}</button>`);
  const form = $('#user-form');
  form.rank.addEventListener('change', () => {
    $('#rank-desc').textContent = form.rank.value ? S.settings.criteria[form.rank.value] : '일반 이용자(노인종합복지관)는 선정순위가 없어요.';
    if (form.rank.value) form.type.value = RANK_TYPE[form.rank.value];
  });
  form.type.addEventListener('change', () => { if (form.type.value === '일반') form.rank.value = ''; });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const o = Object.fromEntries(new FormData(form));
    o.mobility = form.mobility.checked;
    o.svc = isNew ? o.svc : u.svc;
    Object.keys(o).forEach(k => { if (typeof o[k] === 'string') o[k] = o[k].trim(); });
    if (o.status === '이용' && !o.regDate) o.regDate = TODAY;
    const errs = validateUser(o);
    if (isNew && userBy(o.no)) errs.unshift('이미 있는 회원번호예요');
    if (errs.length) { $('#form-err').textContent = errs.join(' · '); return; }
    if (o.status === '이용' && (isNew || u.status !== '이용') && !await confirmCapacity(o.svc, o.type)) return;
    if (isNew) { o.hist = [{ from: '', svc: o.svc }]; o.stepDates = o.status === '신청' && o.step ? { [o.step]: TODAY } : {}; S.users.push(o); }
    else { if (o.step && o.step !== u.step) u.stepDates[o.step] = TODAY; Object.assign(u, o); }
    save(); closeDialog(); toast(isNew ? '이용자를 등록했어요.' : '저장했어요.'); render();
  });
}
function nextNo() {
  const n = S.users.map(u => +(u.no.match(/\d+$/) || [0])[0]).reduce((a, b) => Math.max(a, b), 0);
  return 'M' + String(n + 1).padStart(4, '0');
}
function validateUser(o) {
  const e = [];
  if (!o.no) e.push('회원번호가 없어요');
  if (!o.name) e.push('이름이 없어요');
  if (!isDate(o.birth)) e.push('생년월일 형식(1945-03-01)이 맞지 않아요');
  if (!SVC[o.svc]) e.push('서비스유형은 경로식당·도시락·밑반찬 중 하나예요');
  if (!TYPES.includes(o.type)) e.push('구분은 수급자·차상위·기타·일반 중 하나예요');
  if (o.type === '일반' && !isSenior()) e.push('종합사회복지관은 일반 어르신이 이용할 수 없어요');
  if (o.type !== '일반' && !o.rank && o.status !== '신청') e.push('무료급식 대상자는 선정순위(1~4순위)가 필요해요');
  if (o.rank && !['1', '2', '3', '4'].includes(String(o.rank))) e.push('선정순위는 1~4예요');
  if (!STATUS.includes(o.status)) e.push('상태는 신청·대기·이용·종결 중 하나예요');
  ['applyDate', 'regDate', 'endDate'].forEach(k => { if (o[k] && !isDate(o[k])) e.push(`${{ applyDate: '신청일', regDate: '등록일', endDate: '종결일' }[k]} 형식이 맞지 않아요`); });
  if (o.status === '종결' && !o.endDate) e.push('종결일을 넣어 주세요');
  if (o.regDate && o.endDate && o.regDate > o.endDate) e.push('등록일이 종결일보다 늦어요');
  if (o.dong && !S.settings.centers.some(c => c.dong === o.dong)) e.push(`관할동 '${o.dong}'이 설정에 없어요`);
  return e;
}

/* 엑셀·구글 시트 가져오기 */
function cellDate(v) {
  if (v === '' || v == null) return '';
  if (typeof v === 'number') { const p = XLSX.SSF.parse_date_code(v); return p ? `${p.y}-${pad(p.m)}-${pad(p.d)}` : ''; }
  if (v instanceof Date) return fmt(v);
  const s = String(v).trim();
  let m = s.match(/^(\d{4})[.\-/년\s]+(\d{1,2})[.\-/월\s]+(\d{1,2})/); if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = s.match(/^(\d{4})(\d{2})(\d{2})$/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return s;
}
function cellSvc(v) {
  const s = String(v || '').trim();
  if (!s) return '';
  if (SVC[s]) return s;
  if (s.includes('경로') || s.includes('급식')) return 'dining';
  if (s.includes('도시락')) return 'lunchbox';
  if (s.includes('반찬')) return 'sidedish';
  return s;
}
function sheetRows(wb) {
  const ws = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
}
function readFile(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => { try { res(XLSX.read(new Uint8Array(r.result), { type: 'array' })); } catch (e) { rej(e); } };
    r.onerror = rej; r.readAsArrayBuffer(file);
  });
}
function parseUsers(aoa) {
  const norm = h => String(h || '').replace(/\s|\*/g, '');
  const hi = aoa.findIndex(r => r.map(norm).includes('회원번호') && r.map(norm).some(h => h === '이름' || h === '성명'));
  if (hi < 0) throw new Error('머리글에 회원번호와 이름이 있는 줄을 찾지 못했어요. 등록 양식을 내려받아 써 주세요.');
  const cols = aoa[hi].map(h => FIELD[norm(h)]);
  const out = [];
  aoa.slice(hi + 1).forEach((r, i) => {
    if (r.every(c => String(c).trim() === '')) return;
    if (String(r[aoa[hi].map(norm).indexOf('비고')] ?? '').trim() === '예시') return; // 양식의 예시 줄
    const o = { _row: hi + i + 2 };
    cols.forEach((f, j) => { if (f) o[f] = r[j]; });
    ['birth', 'applyDate', 'regDate', 'endDate'].forEach(k => { if (k in o) o[k] = cellDate(o[k]); });
    if ('svc' in o) o.svc = cellSvc(o.svc);
    if ('rank' in o) { const n = String(o.rank).match(/[1-4]/); o.rank = n ? n[0] : ''; }
    if ('step' in o) { const n = String(o.step).match(/[1-4]/); o.step = n ? n[0] : ''; }
    if ('mobility' in o) o.mobility = /^(예|y|yes|o|○|true|1)$/i.test(String(o.mobility).trim());
    Object.keys(o).forEach(k => { if (typeof o[k] === 'string') o[k] = o[k].trim(); else if (typeof o[k] === 'number' && k !== '_row') o[k] = String(o[k]); });
    out.push(o);
  });
  return out;
}
function previewImport(rows, source) {
  const seen = new Set();
  const plan = rows.map(r => {
    const ex = r.no ? userBy(String(r.no)) : null;
    const filled = Object.fromEntries(Object.entries(r).filter(([k, v]) => k !== '_row' && v !== ''));
    let merged;
    if (ex) merged = Object.assign({}, ex, filled);
    else merged = Object.assign({ gender: '', address: '', dong: '', phone: '', guardian: '', type: '', rank: '', reason: '', step: '', applyDate: '', regDate: '', endDate: '', endReason: '', mobility: false, note: '' }, filled);
    if (!merged.status) merged.status = merged.regDate ? '이용' : '신청';
    const errs = validateUser(merged);
    if (r.no && seen.has(String(r.no))) errs.push('파일 안에 같은 회원번호가 또 있어요');
    seen.add(String(r.no));
    let kind = errs.length ? 'err' : ex ? 'upd' : 'add';
    let diff = [];
    if (kind === 'upd') {
      diff = Object.keys(filled).filter(k => String(ex[k] ?? '') !== String(filled[k]));
      if (!diff.length) kind = 'same';
    }
    return { r, ex, merged, errs, kind, diff };
  });
  const c = k => plan.filter(p => p.kind === k).length;
  const after = {};
  SVC_KEYS.forEach(s => { after[s] = S.users.filter(u => u.status === '이용' && u.svc === s && !(isSenior() && u.type === '일반')).length; });
  plan.filter(p => p.kind === 'add' || p.kind === 'upd').forEach(p => {
    const was = p.ex && p.ex.status === '이용' && !(isSenior() && p.ex.type === '일반') ? p.ex.svc : null;
    const now = p.merged.status === '이용' && !(isSenior() && p.merged.type === '일반') ? p.merged.svc : null;
    if (was) after[was]--; if (now) after[now]++;
  });
  const warn = SVC_KEYS.filter(s => after[s] > capInfo(s).limit).map(s => `${SVC[s]} ${after[s]}명 (최대 ${capInfo(s).limit}명)`);
  const label = { add: '<span class="chip chip-ok">추가</span>', upd: '<span class="chip chip-warn">수정</span>', err: '<span class="chip chip-danger">오류</span>', same: '<span class="chip chip-none">변경 없음</span>' };
  const flabel = Object.fromEntries(Object.entries(FIELD).map(([k, v]) => [v, k]));
  openDialog(`가져오기 미리보기 · ${esc(source)}`, `
    <div class="row-gap"><span class="chip chip-ok">추가 ${c('add')}명</span><span class="chip chip-warn">수정 ${c('upd')}명</span><span class="chip chip-danger">오류 ${c('err')}줄</span><span class="chip chip-none">변경 없음 ${c('same')}명</span></div>
    <p class="muted">회원번호가 같으면 수정, 없으면 추가해요. 파일에 없는 이용자는 그대로 둬요. 빈칸은 기존 값을 지우지 않아요.</p>
    ${warn.length ? `<p class="notice">${icon('info')}반영하면 정원 110%를 넘어요: ${warn.join(', ')}</p>` : ''}
    <div class="table-wrap"><table><thead><tr><th>줄</th><th>회원번호</th><th>이름</th><th>결과</th><th>내용</th></tr></thead><tbody>
    ${plan.map(p => `<tr><td>${p.r._row}</td><td>${esc(p.r.no)}</td><td>${esc(maskName(String(p.r.name || p.ex?.name || '')))}</td><td>${label[p.kind]}</td>
      <td class="wrap">${p.kind === 'err' ? `<span class="err">${esc(p.errs.join(' · '))}</span>` : p.kind === 'upd' ? esc(p.diff.map(k => flabel[k] || k).join(', ')) + ' 바뀜' : ''}</td></tr>`).join('')}
    </tbody></table></div>`,
    `<button class="btn btn-line" type="button" data-act="close">닫기</button>
     <button class="btn btn-primary" type="button" id="apply-import" ${c('add') + c('upd') ? '' : 'disabled'}>${c('add') + c('upd')}명 반영하기</button>`);
  $('#apply-import').addEventListener('click', () => {
    plan.forEach(p => {
      if (p.kind === 'add') { const o = p.merged; delete o._row; o.hist = [{ from: '', svc: o.svc }]; o.stepDates = {}; S.users.push(o); }
      if (p.kind === 'upd') {
        const u = p.ex, o = p.merged; delete o._row;
        const newSvc = o.svc; o.svc = u.svc; o.hist = u.hist;
        Object.assign(u, o);
        if (newSvc !== u.svc) changeService(u, newSvc, TODAY, '자료 가져오기');
      }
    });
    save(); closeDialog(); toast(`${c('add')}명 추가, ${c('upd')}명 수정했어요.`); render();
  });
}
function downloadTemplate() {
  const ex = ['M0101', '홍○○', '1945-03-01', '여', `${S.settings.district} ○○1동 ○○로 12`, S.settings.centers[0]?.dong || '○○1동', '010-0000-0000', '', '경로식당', '수급자', 2, '', '이용', '', '2026-01-02', '2026-01-15', '', '', '아니오', '예시'];
  const ws = XLSX.utils.aoa_to_sheet([HEAD, ex]);
  ws['!cols'] = HEAD.map(h => ({ wch: h === '주소' ? 28 : 12 }));
  const guide = [
    ['오늘한끼 이용자 등록 양식 작성 안내'], [],
    ['항목', '쓰는 법'],
    ['회원번호', '기관 안에서 겹치지 않는 번호. 같은 번호로 다시 올리면 수정돼요.'],
    ['생년월일·신청일·등록일·종결일', '2026-01-15 처럼 써요. 주민등록번호는 쓰지 않아요.'],
    ['서비스유형', '경로식당 / 도시락 / 밑반찬'],
    ['구분', typesForOrg().join(' / ') + (isSenior() ? '  (일반 = 노인종합복지관 일반 이용자)' : '  (종합사회복지관은 일반 이용 불가)')],
    ['선정순위', '1 / 2 / 3 / 4 (일반 이용자는 비워 둬요)'],
    ...[1, 2, 3, 4].map(r => [`  ${r}순위`, S.settings.criteria[r]]),
    ['선정사유', '수급자 외의 경우만 적어요'],
    ['상태', '신청 / 대기 / 이용 / 종결'],
    ['선정절차단계', '1 신청 → 2 가정방문 → 3 무료급식 신청 → 4 적격여부 결정 (상태가 신청일 때)'],
    ['관할동', S.settings.centers.map(c => c.dong).join(' / ') + '  (설정에 있는 이름 그대로)'],
    ['종결사유', END_REASONS.join(' / ')],
    ['거동불편', '예 / 아니오'],
    [], ['비고가 "예시"인 2번째 줄은 가져올 때 건너뛰어요. 지우고 써도 돼요. 개인정보가 담긴 파일은 기관 PC에만 보관해 주세요.'],
  ];
  const ws2 = XLSX.utils.aoa_to_sheet(guide); ws2['!cols'] = [{ wch: 26 }, { wch: 90 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '이용자등록'); XLSX.utils.book_append_sheet(wb, ws2, '작성안내');
  XLSX.writeFile(wb, '오늘한끼_이용자등록양식.xlsx');
}
function exportUsers() {
  const keys = HEAD.map(h => FIELD[h]);
  const rows = S.users.slice().sort(byNo).map(u => keys.map(k => k === 'svc' ? SVC[u.svc] : k === 'mobility' ? (u.mobility ? '예' : '아니오') : (u[k] ?? '')));
  const ws = XLSX.utils.aoa_to_sheet([HEAD, ...rows]);
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, '이용자등록');
  XLSX.writeFile(wb, `오늘한끼_이용자목록_${TODAY}.xlsx`);
}
function gsheetDialog() {
  openDialog('구글 시트 불러오기', `
    <p>등록 양식과 같은 머리글로 만든 구글 스프레드시트 주소를 넣어 주세요.</p>
    <label class="field">시트 주소<input class="input" id="gs-url" value="${esc(S.settings.gsheetUrl)}" placeholder="https://docs.google.com/spreadsheets/d/…"></label>
    <p class="notice">${icon('info')}구글 시트에서 [파일 → 공유 → 웹에 게시 → CSV]로 게시한 주소가 가장 잘 돼요. 개인정보가 담긴 시트는 기관 계정에서만 관리해 주세요.</p>
    ${S.settings.gsheetAt ? `<p class="t-caption">마지막 동기화: ${esc(S.settings.gsheetAt)}</p>` : ''}
    <p class="err" id="gs-err" role="alert"></p>`,
    `<button class="btn btn-line" type="button" data-act="close">닫기</button><button class="btn btn-primary" type="button" id="gs-go">지금 동기화</button>`);
  $('#gs-go').addEventListener('click', async () => {
    const url = $('#gs-url').value.trim();
    if (!url) return;
    try {
      const text = await fetchSheet(url);
      const rows = parseUsers(sheetRows(XLSX.read(text, { type: 'string' })));
      S.settings.gsheetUrl = url; S.settings.gsheetAt = new Date().toLocaleString('ko-KR'); save();
      previewImport(rows, '구글 시트');
    } catch (e) { $('#gs-err').textContent = e.message || '시트를 읽지 못했어요.'; }
  });
}
async function fetchSheet(url) {
  let u = url;
  const id = url.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (url.includes('/pubhtml')) u = url.replace(/\/pubhtml.*$/, '/pub?output=csv');
  else if (id && id[1] !== 'e') { const gid = (url.match(/[#&?]gid=(\d+)/) || [])[1] || '0'; u = `https://docs.google.com/spreadsheets/d/${id[1]}/export?format=csv&gid=${gid}`; }
  let res;
  try { res = await fetch(u); } catch (e) { throw new Error('시트를 읽지 못했어요. "웹에 게시(CSV)" 주소인지, 공유가 켜져 있는지 확인해 주세요.'); }
  if (!res.ok) throw new Error(`시트를 읽지 못했어요 (${res.status}). 공유 설정을 확인해 주세요.`);
  return res.text();
}

/* ───────── 3. 선정절차 ───────── */
function viewProcess() {
  const apps = S.users.filter(u => u.status === '신청').sort((a, b) => (a.applyDate || '').localeCompare(b.applyDate || ''));
  const byStep = s => apps.filter(u => String(u.step || '1') === String(s));
  view().innerHTML = `
  <section>
    <div class="sec-head"><div><h2 class="title">선정절차</h2><p class="muted">신규 무료급식 신청은 4단계를 거쳐요. 카드의 버튼으로 다음 단계로 넘겨요.</p></div>
      <button class="btn btn-primary" type="button" data-act="new-apply">${icon('plus')}신규 신청 등록</button></div>
    <ol class="flow" aria-label="선정절차 4단계">
      ${STEPS.map((s, i) => `<li class="step"><span class="num">${i + 1}</span><b>${s.t}</b><span class="muted">${s.d}</span><span class="who">${s.who}</span>
        <span class="t-label">${byStep(i + 1).length}명 진행 중</span></li>${i < 3 ? `<li class="arrow" aria-hidden="true">${icon('arrow')}</li>` : ''}`).join('')}
    </ol>
  </section>
  <section>
    <div class="sec-head"><h2 class="title">단계별 진행 현황</h2><label class="check"><input type="checkbox" data-chg="names" ${ui.showNames ? 'checked' : ''}>이름 전체 보기</label></div>
    <div class="kanban">${STEPS.map((s, i) => `<div class="col"><h3 class="t-card">${i + 1}. ${s.t}<span class="chip chip-none">${byStep(i + 1).length}명</span></h3>
      ${byStep(i + 1).map(u => procCard(u, i + 1)).join('') || '<p class="muted" style="padding:var(--space-2)">없어요</p>'}</div>`).join('')}</div>
  </section>`;
}
function procCard(u, step) {
  const since = u.stepDates?.[step] || u.applyDate || TODAY;
  const days = daysBetween(since, TODAY);
  const dots = [1, 2, 3, 4].map(s => `<i class="${s < step ? 'done' : s === step ? 'now' : ''}"></i>`).join('');
  const done = [1, 2, 3, 4].filter(s => s < step && u.stepDates?.[s]).map(s => `${s}단계 ${md(u.stepDates[s])}`).join(' · ');
  let act = '';
  if (step === 2) act = `<label class="field">가정방문 판단 · 선정순위<select class="input" data-chg="proc-rank" data-no="${esc(u.no)}">
      ${['', '1', '2', '3', '4'].map(r => `<option value="${r}" ${u.rank === r ? 'selected' : ''}>${r ? r + '순위' : '고르기'}</option>`).join('')}</select></label>`;
  if (step < 4) act += `<div class="row-gap"><button class="btn btn-dark" type="button" data-act="proc-next" data-no="${esc(u.no)}">다음 단계로 ${icon('arrow')}</button>
      ${step === 2 ? `<button class="btn btn-line" type="button" data-act="proc-reject" data-no="${esc(u.no)}">부적합</button>` : ''}</div>`;
  else act = `<div class="row-gap"><button class="btn btn-dark" type="button" data-act="proc-ok" data-v="이용" data-no="${esc(u.no)}">적격 · 이용 시작</button>
      <button class="btn btn-line" type="button" data-act="proc-ok" data-v="대기" data-no="${esc(u.no)}">적격 · 대기</button>
      <button class="btn btn-line" type="button" data-act="proc-reject" data-no="${esc(u.no)}">부적격</button></div>`;
  return `<article class="card k-card">
    <div class="row-gap" style="justify-content:space-between"><b>${showName(u)} 님</b>${days > 14 ? `<span class="chip chip-danger">지연 ${days}일</span>` : `<span class="chip chip-none">${days}일째</span>`}</div>
    <div class="dots" aria-label="4단계 중 ${step}단계">${dots}</div>
    <p class="t-caption">${esc(u.no)} · ${SVC[u.svc]} · 신청 ${u.applyDate ? md(u.applyDate) : '-'}${u.rank ? ` · ${u.rank}순위` : ''}</p>
    ${done ? `<p class="t-caption">${done}</p>` : ''}
    ${act}
    <button class="btn btn-line" type="button" data-act="edit-user" data-no="${esc(u.no)}">정보 보기</button>
  </article>`;
}

/* ───────── 4. 서류 출력 ───────── */
function viewDocs() {
  view().innerHTML = `
  <section>
    <div class="sec-head"><div><h2 class="title">이용자 명부</h2><p class="muted">급식자 관리 명부(별첨4)를 A4 세로로 미리 보고 인쇄하거나 내려받아요.</p></div></div>
    <div class="card"><div class="toolbar">
      <label class="field">서비스<select class="input" data-chg="docSvc">${SVC_KEYS.map(k => `<option value="${k}" ${ui.docSvc === k ? 'selected' : ''}>${SVC_DOC[k].roster}</option>`).join('')}</select></label>
      <label class="field">월<input class="input" type="month" data-chg="docMonth" value="${ui.docMonth}" max="${THIS_YM}"></label>
    </div>
    <div class="row-gap" style="margin-top:var(--space-4)">
      <button class="btn btn-primary" type="button" data-act="print">${icon('print')}인쇄하기</button>
      <button class="btn btn-dark" type="button" data-act="pdf">PDF로 저장</button>
      <button class="btn btn-line" type="button" data-act="word">${icon('file')}Word 내려받기</button>
      <button class="btn btn-line" type="button" data-act="xlsx">${icon('down')}엑셀 내려받기</button>
    </div>
    <p class="t-caption" style="margin-top:var(--space-3)">출석부·수령부와 안부확인 보고서는 출석·식수 화면에서 뽑아요.</p></div>
  </section>
  <div class="paper-wrap" style="margin-top:var(--space-5)"><div class="paper" id="paper">${buildDoc().html}</div></div>`;
}
const buildDoc = () => rosterDoc();
const ymText = ym => `${ym.slice(0, 4)}년 ${+ym.slice(5)}월`;
function refDate(ym) { return ym === THIS_YM ? TODAY : `${ym}-${pad(lastDay(ym))}`; }
function rosterDoc() {
  const svc = ui.docSvc, ym = ui.docMonth, ref = refDate(ym);
  const list = usersOn(svc, ref);
  const head = ['연번', '성명', '생년월일', '주소', '구분', '선정사유', '비고'];
  const rows = list.map((u, i) => {
    const chg = S.changes.filter(c => c.no === u.no && c.date.startsWith(ym)).map(c => `${md(c.date)} ${SVC[c.from]}→${SVC[c.to]}`).join(', ');
    const why = u.type === '수급자' ? '' : u.type === '일반' ? '일반 이용' : [u.rank ? `${u.rank}순위` : '', u.reason].filter(Boolean).join(' ');
    return [i + 1, u.name, u.birth, u.address, u.type, why, [chg, u.note].filter(Boolean).join(' / ')];
  });
  const blank = Math.max(0, 22 - rows.length);
  const html = `<div class="doc">
    <div class="doc-top"><span>(별첨4)</span><span></span></div>
    <h1>급식자 관리 명부</h1>
    <div class="doc-top"><span>${esc(S.settings.orgName)} · ${ymText(ym)} (${md(ref)} 기준) · ${rows.length}명</span><span>(${SVC_DOC[svc].roster.split(' ')[0]})</span></div>
    <table><colgroup><col style="width:7%"><col style="width:11%"><col style="width:13%"><col style="width:29%"><col style="width:10%"><col style="width:16%"><col style="width:14%"></colgroup>
    <thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr><tr><th></th><th></th><th></th><th></th><th style="font-weight:400">${isSenior() ? '수급자/차상위/기타/일반' : '수급자/차상위/기타'}</th><th style="font-weight:400">수급자 외의 경우만 기재</th><th></th></tr></thead>
    <tbody>${rows.map(r => `<tr>${r.map((c, j) => `<td class="${j === 3 || j === 6 ? 'l' : ''}">${esc(c)}</td>`).join('')}</tr>`).join('')}
    ${('<tr>' + '<td>&nbsp;</td>'.repeat(7) + '</tr>').repeat(blank)}</tbody></table>
  </div>`;
  return { html, title: `${SVC_DOC[svc].roster}_${ym}`, aoa: [[`급식자 관리 명부 (${SVC_DOC[svc].roster.split(' ')[0]})`], [`${S.settings.orgName} · ${ymText(ym)} (${md(ref)} 기준)`], head, ...rows] };
}
function wordDoc(d) {
  // Word용 파일은 화면 CSS 변수를 못 읽어서 서식을 따로 넣습니다 (인쇄물 검정 선).
  const css = `@page{size:21cm 29.7cm;margin:1.5cm}body{font-family:'맑은 고딕';font-size:10pt}
    h1{text-align:center;font-size:16pt;text-decoration:underline}table{border-collapse:collapse;width:100%}
    th,td{border:1px solid #1E1A17;padding:2pt 3pt;text-align:center;font-size:9pt}td.l{text-align:left}.att td,.att th{font-size:7pt;padding:1pt}
    .doc-top{margin:4pt 0}.legend,.sign{width:auto}.sign td{height:36pt;width:50pt}.off{background:#FFF4E4}`;
  const body = d.html.replace(/<div class="doc-top"><span>(.*?)<\/span>(.*?)<\/div>/gs, '<p class="doc-top">$1 &nbsp; $2</p>');
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
    <head><meta charset="utf-8"><title>${esc(d.title)}</title><style>${css}</style></head><body>${body}</body></html>`;
  download(new Blob(['﻿', html], { type: 'application/msword' }), `${d.title}.doc`);
}

/* ───────── 5. 설정 ───────── */
function viewSettings() {
  const st = S.settings;
  view().innerHTML = `
  <form id="set-form" class="stack" style="gap:var(--space-5)">
    <section class="card">
      <h2 class="title">기관 정보</h2>
      <div class="form-grid" style="margin-top:var(--space-4)">
        <label class="field">기관명<input class="input" name="orgName" value="${esc(st.orgName)}"></label>
        <label class="field">자치구<input class="input" name="district" value="${esc(st.district)}"></label>
      </div>
      <div class="grid-2" style="margin-top:var(--space-4)">
        ${[['community', '종합사회복지관', '무료급식 지원사업만 해요. 일반 어르신은 이용할 수 없고, 1~4순위 선정기준으로만 등록해요.'],
           ['senior', '노인종합복지관', '일반 어르신도 이용할 수 있어요(구분: 일반). 무료급식·도시락·밑반찬을 운영하고, 식권 발급 엑셀로 출석을 넣을 수 있어요.']].map(([v, t, d]) =>
          `<label class="card" style="display:flex;gap:var(--space-3);cursor:pointer;border:2px solid ${st.orgType === v ? 'var(--ink)' : 'var(--line)'}">
            <input type="radio" name="orgType" value="${v}" ${st.orgType === v ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--ink)">
            <span><b class="t-card">${t}</b><br><span class="muted">${d}</span></span></label>`).join('')}
      </div>
    </section>
    <section class="card">
      <h2 class="title">정원(식수인원)</h2>
      <p class="muted">정원의 110%까지 선정할 수 있어요. 구청장 사전 승인을 받으면 승인 인원까지 늘려요.</p>
      <div class="table-wrap" style="margin-top:var(--space-3)"><table><thead><tr><th>서비스</th><th>정원</th><th>110% 최대</th><th>구청장 사전승인</th><th>승인 인원</th><th>승인 문서번호·날짜</th></tr></thead><tbody>
      ${SVC_KEYS.map(k => `<tr><td><b>${SVC[k]}</b></td>
        <td><input class="input" type="number" min="0" name="cap-${k}" value="${st.cap[k]}" style="width:96px" aria-label="${SVC[k]} 정원"></td>
        <td>${Math.floor(st.cap[k] * 1.1)}명</td>
        <td><label class="check"><input type="checkbox" name="ap-${k}" ${st.appr[k].on ? 'checked' : ''}>승인 받음</label></td>
        <td><input class="input" type="number" min="0" name="apl-${k}" value="${esc(st.appr[k].limit)}" style="width:96px" aria-label="${SVC[k]} 승인 인원"></td>
        <td><input class="input" name="apd-${k}" value="${esc(st.appr[k].doc)}" placeholder="예) 어르신복지과-1234 (2026.3.2)" aria-label="${SVC[k]} 승인 문서"></td></tr>`).join('')}
      </tbody></table></div>
    </section>
    <section class="card stack">
      <h2 class="title">관할 동주민센터</h2>
        <p class="muted">한 줄에 하나씩 '동 이름, 전화번호'로 써요. 이용자의 관할동을 고를 때 쓰고, 출석·식수 화면의 안부확인에서도 이 목록을 써요.</p>
        <textarea class="input" name="centers" rows="8" aria-label="동주민센터 목록">${esc(st.centers.map(c => `${c.dong}, ${c.phone}`).join('\n'))}</textarea>
    </section>
    <section class="card stack">
      <h2 class="title">대상자 선정기준</h2>
      <p class="muted">구청 지침이 바뀌면 문구를 고쳐 주세요.</p>
      ${[1, 2, 3, 4].map(r => `<label class="field">${r}순위<input class="input" name="cr-${r}" value="${esc(st.criteria[r])}"></label>`).join('')}
    </section>
    <div class="row-gap"><button class="btn btn-primary" type="submit">설정 저장</button><p class="err" id="set-err" role="alert"></p></div>
  </form>
  <section class="card stack">
    <h2 class="title">자료 관리</h2>
    <p class="muted">${REMOTE ? `자료는 Supabase(기관 id: ${esc(DB.org)})에 저장돼 같은 기관 직원이 함께 봐요. 예시 자료로 되돌리기·모든 자료 지우기는 모두의 자료에 적용되니 조심해 주세요.` : '자료는 이 브라우저에만 저장돼요. 정기적으로 백업 파일을 내려받아 기관 PC에 보관해 주세요.'}</p>
    <div class="row-gap">
      <button class="btn btn-dark" type="button" data-act="backup">${icon('down')}백업 내려받기</button>
      <button class="btn btn-line" type="button" data-act="restore">${icon('up')}백업 불러오기</button>
      <button class="btn btn-line" type="button" data-act="reset-demo">예시 자료로 되돌리기</button>
      <button class="btn btn-line" type="button" data-act="wipe">모든 자료 지우기</button>
    </div>
  </section>`;
  $('#set-form').addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target, fd = new FormData(f);
    const centers = f.centers.value.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [dong, ...p] = l.split(','); return { dong: dong.trim(), phone: p.join(',').trim() }; });
    if (!centers.length) { $('#set-err').textContent = '동주민센터를 하나 이상 넣어 주세요.'; return; }
    const st2 = S.settings;
    st2.orgName = fd.get('orgName').trim(); st2.district = fd.get('district').trim(); st2.orgType = fd.get('orgType');
    SVC_KEYS.forEach(k => {
      st2.cap[k] = Math.max(0, +fd.get('cap-' + k) || 0);
      st2.appr[k] = { on: !!fd.get('ap-' + k), limit: fd.get('apl-' + k), doc: fd.get('apd-' + k).trim() };
    });
    st2.centers = centers;
    [1, 2, 3, 4].forEach(r => { st2.criteria[r] = fd.get('cr-' + r).trim(); });
    save(); toast('설정을 저장했어요.'); render();
  });
}

/* ───────── 대화상자 ───────── */
// 브라우저 confirm() 대신 쓰는 확인 창 (미리보기 화면에서도 동작)
function ask(msg, okLabel = '계속하기') {
  return new Promise(resolve => {
    const d = $('#ask');
    d.innerHTML = `<div class="dlg-body" style="padding-top:var(--space-5)"><p class="t-card" style="white-space:pre-line">${esc(msg)}</p></div>
      <div class="dlg-foot"><button class="btn btn-line" type="button" data-v="0">취소</button><button class="btn btn-dark" type="button" data-v="1">${esc(okLabel)}</button></div>`;
    const done = v => { d.onclick = null; d.oncancel = null; if (d.open) d.close(); resolve(v); };
    d.onclick = e => { const b = e.target.closest('button[data-v]'); if (b) { e.stopPropagation(); done(b.dataset.v === '1'); } };
    d.oncancel = e => { e.preventDefault(); done(false); };
    d.showModal(); $('button[data-v="1"]', d).focus();
  });
}
function openDialog(title, body, foot) {
  const d = $('#dlg');
  d.innerHTML = `<div class="dlg-head"><h2 class="title" id="dlg-title">${title}</h2><button class="icon-btn" type="button" data-act="close" aria-label="닫기">${icon('close')}</button></div>
    <div class="dlg-body">${body}</div><div class="dlg-foot">${foot}</div>`;
  if (!d.open) d.showModal();
}
function closeDialog() { const d = $('#dlg'); if (d.open) d.close(); }

/* ───────── 이벤트 ───────── */
let filePurpose = '';
function pickFile(purpose, accept = '.xlsx,.xls,.csv') { filePurpose = purpose; const f = $('#file-in'); f.accept = accept; f.value = ''; f.click(); }

const ACT = {
  'close': () => closeDialog(),
  'svc-filter': el => { ui.svcFilter = el.dataset.v; render(); },
  'new-user': () => userForm(null),
  'new-apply': () => userForm(null, { status: '신청', step: '1', rank: '' }),
  'edit-user': el => { closeDialog(); userForm(userBy(el.dataset.no)); },
  'delete-user': async el => {
    const u = userBy(el.dataset.no);
    if (!await ask(`${maskName(u.name)} 님(${u.no}) 자료와 출석 기록을 모두 지울까요? 보통은 '종결'로 바꿔 주세요.`)) return;
    S.users = S.users.filter(x => x !== u);
    Object.keys(S.att).forEach(k => { if (k.endsWith('|' + u.no)) delete S.att[k]; });
    S.checks = S.checks.filter(c => c.no !== u.no); S.changes = S.changes.filter(c => c.no !== u.no);
    save(); closeDialog(); toast('지웠어요.'); render();
  },
  'change-svc': async el => {
    const u = userBy(el.dataset.no), to = $('#chg-to').value, date = $('#chg-date').value, reason = $('#chg-reason').value;
    if (!isDate(date)) { $('#form-err').textContent = '변경일을 넣어 주세요.'; return; }
    if (!await confirmCapacity(to, u.type)) return;
    if (!await ask(`${md(date)}부터 ${SVC[svcAt(u, date)]} → ${SVC[to]}로 바꿀까요?\n명부와 출석부·수령부가 함께 바뀌어요.`)) return;
    changeService(u, to, date, reason); if (reason === '거동불편') u.mobility = true;
    save(); closeDialog(); toast(`${SVC[to]}(으)로 바꿨어요.`); render();
  },
  'start-use': async el => {
    const u = userBy(el.dataset.no);
    if (!u.rank && u.type !== '일반') { toast('선정순위를 먼저 넣어 주세요.'); userForm(u); return; }
    if (!await confirmCapacity(u.svc, u.type)) return;
    u.status = '이용'; u.regDate = TODAY; save(); toast('이용을 시작했어요.'); render();
  },
  'import-users': () => pickFile('users'),
  'template': () => downloadTemplate(),
  'export-users': () => exportUsers(),
  'gsheet': () => gsheetDialog(),
  'proc-next': el => {
    const u = userBy(el.dataset.no), next = (+u.step || 1) + 1;
    if (next === 3 && !u.rank) { toast('가정방문 판단 후 선정순위를 골라 주세요.'); return; }
    u.step = String(next); u.stepDates[next] = TODAY; save(); render();
  },
  'proc-ok': async el => {
    const u = userBy(el.dataset.no), to = el.dataset.v;
    if (!u.rank && u.type !== '일반') { toast('선정순위가 없어요. 정보를 확인해 주세요.'); return; }
    if (to === '이용' && !await confirmCapacity(u.svc, u.type)) return;
    u.status = to; u.step = ''; if (to === '이용') u.regDate = TODAY;
    save(); toast(to === '이용' ? '적격 결정, 이용을 시작했어요.' : '적격 결정, 대기로 옮겼어요.'); render();
  },
  'proc-reject': async el => {
    const u = userBy(el.dataset.no);
    if (!await ask(`${maskName(u.name)} 님을 부적격으로 종결할까요?`)) return;
    u.status = '종결'; u.endDate = TODAY; u.endReason = '부적격'; u.step = ''; save(); render();
  },
  'print': () => window.print(),
  'pdf': () => { toast("인쇄 창에서 대상을 'PDF로 저장'으로 골라 주세요."); setTimeout(() => window.print(), 400); },
  'word': () => wordDoc(buildDoc()),
  'xlsx': () => {
    const d = buildDoc(); const ws = XLSX.utils.aoa_to_sheet(d.aoa); const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '서류'); XLSX.writeFile(wb, `${d.title}.xlsx`);
  },
  'backup': () => download(new Blob([JSON.stringify(S)], { type: 'application/json' }), `오늘한끼_이용자관리_백업_${TODAY}.json`),
  'restore': () => pickFile('restore', '.json'),
  'reset-demo': async () => {
    if (!await ask(REMOTE ? '함께 쓰는 Supabase의 이 기관 자료를 모두 지우고 예시 자료(가짜 이용자 42명)로 바꿀까요? 다른 직원 화면에도 바뀌어요. 먼저 백업해 두세요.' : '지금 자료를 지우고 예시 자료로 바꿀까요? 먼저 백업해 두세요.')) return;
    S = seed(); normalize(); save(); toast('예시 자료로 바꿨어요.'); render();
  },
  'wipe': async () => {
    if (!await ask('모든 이용자·출석·안부확인 자료를 지울까요? 되돌릴 수 없어요. 설정은 남아요.')) return;
    S.users = []; S.att = {}; S.checks = []; S.changes = []; save(); toast('모든 자료를 지웠어요.'); render();
  },
};
const CHG = {
  'year': el => { ui.year = +el.value; render(); },
  'names': el => { ui.showNames = el.checked; render(); },
  'search': el => { ui.search = el.value; render(); const s = $('[data-chg="search"]'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); },
  'fStatus': el => { ui.fStatus = el.value; render(); },
  'fSvc': el => { ui.fSvc = el.value; render(); },
  'fRank': el => { ui.fRank = el.value; render(); },
  'proc-rank': el => { const u = userBy(el.dataset.no); u.rank = el.value; if (u.rank && u.type !== '일반') u.type = RANK_TYPE[u.rank]; save(); },
  'docSvc': el => { ui.docSvc = el.value; render(); },
  'docMonth': el => { if (/^\d{4}-\d{2}$/.test(el.value)) { ui.docMonth = el.value; render(); } },
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (el && ACT[el.dataset.act]) { e.preventDefault(); ACT[el.dataset.act](el); }
});
document.addEventListener('change', e => {
  const el = e.target.closest('[data-chg]');
  if (el && CHG[el.dataset.chg]) CHG[el.dataset.chg](el);
});
$('#file-in').addEventListener('change', async e => {
  const file = e.target.files[0]; if (!file) return;
  try {
    if (filePurpose === 'users') previewImport(parseUsers(sheetRows(await readFile(file))), file.name);
    else if (filePurpose === 'restore') {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.users) || !data.settings) throw new Error('오늘한끼 백업 파일이 아니에요.');
      if (!await ask(`백업의 이용자 ${data.users.length}명으로 지금 자료를 바꿀까요?`)) return;
      S = data; normalize(); save(); toast('백업을 불러왔어요.'); render();
    }
  } catch (err) { toast(err.message || '파일을 읽지 못했어요.'); }
});
let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (current === 'dash') render(); }, 200); });
window.addEventListener('hashchange', route);

if (!window.XLSX) setTimeout(() => toast('엑셀 기능을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.'), 300);
ACT['reload'] = async () => { await DB.flush(); if (await load()) route(); };
ACT['retry-save'] = () => DB.flush();
window.addEventListener('beforeunload', e => { if (DB.pending()) { DB.flush(); e.preventDefault(); e.returnValue = ''; } });

(async () => {
  view().innerHTML = '<p class="empty">자료를 불러오는 중이에요…</p>';
  syncLine();
  if (await load()) route();
})();
