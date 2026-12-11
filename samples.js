/* 오늘한끼 · 보존식 기록 모아보기. 기록을 읽기만 하고, 고치는 곳은 위생관리 화면(hygiene.html)이에요. */
(() => {
'use strict';

const {
  WEEK, pad, ymd, parseYmd, addDays, mdw, hm, esc, maskPerson, TODAY,
  RESULT, resultChip, DAY_CHECKS, sampleDue, sampleState, STATE, mealKinds,
} = window.HygieneCommon;
const $ = id => document.getElementById(id);

const MEAL_SHORT = { '경로식당 중식': '중식', '도시락': '도시락', '밑반찬': '밑반찬', '대체식': '대체식' };
const ym = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const monthFirst = s => parseYmd(s + '-01');
const monthLast = s => { const f = monthFirst(s); return new Date(f.getFullYear(), f.getMonth() + 1, 0); };
const isWeekday = d => d.getDay() > 0 && d.getDay() < 6;
const hasIssue = s => DAY_CHECKS.some(c => ['warn', 'bad'].includes(s.checks?.[c.k]?.s));
const dtText = v => { if (!v) return ''; const d = new Date(v); return `${mdw(d)} ${hm(d)}`; };

let db = null;
let samples = [];

/* ───────── 검색 조건 (주소에 남겨서 새로고침·공유해도 그대로) ───────── */
const q = new URLSearchParams(location.search);
const state = {
  view: q.get('view') === 'list' ? 'list' : 'calendar',
  mode: q.get('mode') === 'range' ? 'range' : 'month',
  month: /^\d{4}-\d{2}$/.test(q.get('month') || '') ? q.get('month') : ym(TODAY),
  from: /^\d{4}-\d{2}-\d{2}$/.test(q.get('from') || '') ? q.get('from') : ymd(addDays(TODAY, -29)),
  to: /^\d{4}-\d{2}-\d{2}$/.test(q.get('to') || '') ? q.get('to') : ymd(TODAY),
  meal: q.get('meal') || '',
  status: q.get('status') || '',
  text: q.get('q') || '',
  selected: q.get('day') || '',
};
const expanded = new Set();

function saveUrl() {
  const p = new URLSearchParams();
  if (q.get('date')) p.set('date', q.get('date'));          // 시험용 '오늘' 유지
  p.set('view', state.view);
  if (state.mode === 'range' && state.view === 'list') { p.set('mode', 'range'); p.set('from', state.from); p.set('to', state.to); }
  else p.set('month', state.month);
  if (state.meal) p.set('meal', state.meal);
  if (state.status) p.set('status', state.status);
  if (state.text) p.set('q', state.text);
  if (state.selected) p.set('day', state.selected);
  try { history.replaceState(null, '', '?' + p.toString()); } catch { /* 미리보기 등에서는 무시 */ }
}

// 달력은 늘 한 달씩, 목록은 월별이나 기간 지정
function range() {
  if (state.view === 'calendar' || state.mode === 'month') return [ymd(monthFirst(state.month)), ymd(monthLast(state.month))];
  return [state.from, state.to];
}
function matches(s) {
  const [from, to] = range();
  if (s.date < from || s.date > to) return false;
  if (state.meal && s.meal !== state.meal) return false;
  if (state.status === 'issue' ? !hasIssue(s) : state.status && sampleState(s) !== state.status) return false;
  if (state.text) {
    const t = state.text.replace(/\s/g, '').toLowerCase();
    const hay = [s.menus, s.keeper, s.disposer, s.meal].join(' ').replace(/\s/g, '').toLowerCase();
    if (!hay.includes(t)) return false;
  }
  return true;
}

/* ───────── 검색 칸 ───────── */
function syncControls() {
  document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === state.view));
  document.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === state.mode));
  const range = state.view === 'list' && state.mode === 'range';
  $('modeField').hidden = state.view === 'calendar';       // 달력은 월별만
  $('monthField').hidden = range;
  $('fromField').hidden = $('toField').hidden = $('quickRange').hidden = !range;
  $('fMonth').value = state.month; $('fFrom').value = state.from; $('fTo').value = state.to;
  $('fMeal').value = state.meal; $('fStatus').value = state.status; $('fQuery').value = state.text;
  $('calendarView').hidden = state.view !== 'calendar';
  $('listView').hidden = state.view !== 'list';
}
document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => { state.view = b.dataset.view; render(); }));
document.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => { state.mode = b.dataset.mode; render(); }));
const moveMonth = n => { const f = monthFirst(state.month); state.month = ym(new Date(f.getFullYear(), f.getMonth() + n, 1)); state.selected = ''; render(); };
$('monthPrev').addEventListener('click', () => moveMonth(-1));
$('monthNext').addEventListener('click', () => moveMonth(1));
$('fMonth').addEventListener('change', () => { if ($('fMonth').value) { state.month = $('fMonth').value; state.selected = ''; render(); } });
$('fFrom').addEventListener('change', () => { state.from = $('fFrom').value; render(); });
$('fTo').addEventListener('change', () => { state.to = $('fTo').value; render(); });
$('fMeal').addEventListener('change', () => { state.meal = $('fMeal').value; render(); });
$('fStatus').addEventListener('change', () => { state.status = $('fStatus').value; render(); });
let typing;
$('fQuery').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { state.text = $('fQuery').value.trim(); render(); }, 200); });
$('searchForm').addEventListener('submit', e => e.preventDefault());
$('quickRange').addEventListener('click', e => {
  const b = e.target.closest('[data-quick]');
  if (!b) return;
  state.to = ymd(TODAY);
  state.from = b.dataset.quick === 'year' ? `${TODAY.getFullYear()}-01-01` : ymd(addDays(TODAY, 1 - Number(b.dataset.quick)));
  render();
});
$('fReset').addEventListener('click', () => {
  Object.assign(state, { month: ym(TODAY), from: ymd(addDays(TODAY, -29)), to: ymd(TODAY), meal: '', status: '', text: '', selected: '' });
  render();
});

/* ───────── 결과 요약 ───────── */
function renderSummary(list) {
  const [from, to] = range();
  const f = parseYmd(from), t = parseYmd(to);
  $('resultTitle').textContent = state.view === 'calendar' || state.mode === 'month'
    ? `${f.getFullYear()}년 ${f.getMonth() + 1}월 보존식 기록` : '보존식 기록';
  $('resultRange').textContent = `${from.replaceAll('-', '. ')} ~ ${to.replaceAll('-', '. ')}`;
  const count = k => list.filter(s => sampleState(s) === k).length;
  const issues = list.filter(hasIssue).length;
  const missing = missingDays().length;
  $('resultChips').innerHTML = `<span class="chip chip-none">기록 ${list.length}건</span>`
    + ['keep', 'ready', 'done'].map(k => count(k) ? ` <span class="chip ${STATE[k].chip}">${STATE[k].label} ${count(k)}건</span>` : '').join('')
    + (issues ? ` <span class="chip chip-danger">위생 확인 미흡·부적합 ${issues}건</span>` : '')
    + (missing ? ` <span class="chip chip-danger">기록 없는 평일 ${missing}일</span>` : '');
}
// 오늘까지의 평일 중 보존식 기록이 하나도 없는 날 (급식 구분·검색어와 상관없이)
function missingDays() {
  const [from, to] = range();
  const days = new Set(samples.map(s => s.date));
  const out = [];
  for (let d = parseYmd(from); d <= parseYmd(to) && d <= TODAY; d = addDays(d, 1)) {
    if (isWeekday(d) && !days.has(ymd(d))) out.push(ymd(d));
  }
  return out;
}

/* ───────── 달력 ───────── */
function renderCalendar(list) {
  const first = monthFirst(state.month), last = monthLast(state.month);
  const byDay = {};
  list.forEach(s => { (byDay[s.date] = byDay[s.date] || []).push(s); });
  const missing = new Set(missingDays());
  let html = WEEK.map((w, i) => `<div class="cal-head${i === 0 ? ' sun' : ''}" aria-hidden="true">${w}</div>`).join('');
  for (let i = 0; i < first.getDay(); i++) html += '<div class="cal-day blank" aria-hidden="true"></div>';
  for (let d = first; d <= last; d = addDays(d, 1)) {
    const key = ymd(d), recs = byDay[key] || [];
    const cls = ['cal-day', d.getDay() === 0 ? 'sun' : '', isWeekday(d) ? '' : 'weekend', key === ymd(TODAY) ? 'today' : ''].filter(Boolean).join(' ');
    const items = recs.map(s => {
      const st = sampleState(s), bad = hasIssue(s);
      return `<span class="chip ${STATE[st].chip}">${esc(MEAL_SHORT[s.meal] || s.meal)} · ${STATE[st].label}</span>`
        + (bad ? '<span class="chip chip-danger">위생 확인 문제</span>' : '');
    }).join('');
    const label = `${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEK[d.getDay()]}요일, `
      + (recs.length ? `보존식 ${recs.length}건` + (recs.some(hasIssue) ? ', 위생 확인 문제 있음' : '') : missing.has(key) ? '보존식 기록 없는 평일' : '기록 없음');
    html += `<button type="button" class="${cls}" data-day="${key}" aria-pressed="${key === state.selected}" aria-label="${label}">
      <span class="cal-num" aria-hidden="true">${d.getDate()}</span>
      <span class="cal-items" aria-hidden="true">${items}</span>
      ${recs.length ? `<span class="cal-count" aria-hidden="true">${recs.length}건${recs.some(hasIssue) ? ' !' : ''}</span>` : ''}
      ${missing.has(key) ? '<span class="cal-missing" aria-hidden="true"><span class="long">미기록</span><span class="short">없음</span></span>' : ''}
    </button>`;
  }
  $('calendar').innerHTML = html;
}
$('calendar').addEventListener('click', e => {
  const b = e.target.closest('[data-day]');
  if (!b) return;
  state.selected = b.dataset.day;
  render();
  $('dayDetail').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  $('calendar').querySelector(`[data-day="${state.selected}"]`)?.focus({ preventScroll: true });
});

/* ───────── 기록 자세히 ───────── */
function recordCard(s) {
  const st = sampleState(s), due = sampleDue(s);
  const checks = DAY_CHECKS.map(c => {
    const v = s.checks?.[c.k] || {};
    return `<tr><td>${esc(c.label)}</td><td class="num">${v.t != null ? `${v.t}℃` : ''}</td><td>${resultChip(v.s)}</td><td>${esc(v.a || '')}</td></tr>`;
  }).join('');
  const editUrl = `hygiene.html?${q.get('date') ? `date=${q.get('date')}&` : ''}edit=${encodeURIComponent(s.id)}#samples`;
  return `<article class="rec-card" aria-label="${mdw(parseYmd(s.date))} ${esc(s.meal)} 보존식">
    <div class="sec-head">
      <h3 class="t-card">${mdw(parseYmd(s.date))} ${esc(s.meal)}</h3>
      <div class="row"><span class="chip ${STATE[st].chip}">${STATE[st].label}</span>${hasIssue(s) ? ' <span class="chip chip-danger">위생 확인 문제</span>' : ''}</div>
    </div>
    <dl class="rec-meta">
      <div><dt>식단</dt><dd>${esc(s.menus)}</dd></div>
      <div><dt>담당자</dt><dd>${esc(maskPerson(s.keeper))}</dd></div>
      <div><dt>반입시간</dt><dd>${esc(s.inTime)}</dd></div>
      <div><dt>폐기 가능</dt><dd>${mdw(due)} ${hm(due)} 이후</dd></div>
      <div><dt>폐기</dt><dd>${s.disposedAt ? `${dtText(s.disposedAt)} · ${esc(maskPerson(s.disposer))}` : '아직 안 했어요'}</dd></div>
    </dl>
    <div class="table-wrap">
      <table>
        <caption class="sr-only">그날의 위생 확인</caption>
        <thead><tr><th scope="col">위생 확인</th><th scope="col">온도</th><th scope="col">판정</th><th scope="col">조치사항</th></tr></thead>
        <tbody>${checks}</tbody>
      </table>
    </div>
    <div class="form-actions"><a class="btn btn-line" href="${editUrl}">위생관리에서 수정</a></div>
  </article>`;
}
function renderDay(list) {
  if (state.view !== 'calendar' || !state.selected) { $('dayDetail').hidden = true; return; }
  const recs = list.filter(s => s.date === state.selected);
  const d = parseYmd(state.selected);
  $('dayTitle').textContent = `${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEK[d.getDay()]}요일 보존식`;
  $('dayRecords').innerHTML = recs.length ? recs.map(recordCard).join('')
    : `<p class="empty">${isWeekday(d) && d <= TODAY ? '이날은 보존식 기록이 없어요. 급식이 있었다면 위생관리에서 기록해 주세요.' : '이날은 보존식 기록이 없어요.'}</p>`;
  $('dayDetail').hidden = false;
}

/* ───────── 목록 ───────── */
function renderList(list) {
  const rows = list.slice().sort((a, b) => (b.date + b.inTime).localeCompare(a.date + a.inTime));
  if (!rows.length) { $('listTable').innerHTML = '<p class="empty">조건에 맞는 기록이 없어요. 기간이나 조건을 바꿔 보세요.</p>'; return; }
  $('listTable').innerHTML = `<table>
    <thead><tr><th scope="col">보존 일자</th><th scope="col">급식 구분</th><th scope="col">식단</th><th scope="col">담당자</th>
      <th scope="col">반입</th><th scope="col">냉동고</th><th scope="col">위생 확인</th><th scope="col">폐기 가능</th><th scope="col">상태</th><th scope="col">자세히</th></tr></thead>
    <tbody>${rows.map(s => {
      const st = sampleState(s), due = sampleDue(s), fz = s.checks?.freezer || {};
      const open = expanded.has(s.id);
      return `<tr>
        <td class="nowrap"><b>${mdw(parseYmd(s.date))}</b></td>
        <td class="nowrap">${esc(s.meal)}</td>
        <td>${esc(s.menus)}</td>
        <td class="nowrap">${esc(maskPerson(s.keeper))}</td>
        <td class="num">${esc(s.inTime)}</td>
        <td class="num">${fz.t ?? ''}℃</td>
        <td class="nowrap">${hasIssue(s) ? '<span class="chip chip-danger">미흡·부적합</span>' : '<span class="chip chip-ok">모두 적합</span>'}</td>
        <td class="nowrap">${mdw(due)} ${hm(due)}</td>
        <td class="nowrap"><span class="chip ${STATE[st].chip}">${STATE[st].label}</span>${s.disposedAt ? `<br><span class="t-caption">${dtText(s.disposedAt)}</span>` : ''}</td>
        <td><button class="btn btn-line btn-sm" type="button" data-expand="${esc(s.id)}" aria-expanded="${open}">${open ? '접기' : '자세히'}</button></td>
      </tr>${open ? `<tr class="detail-row"><td colspan="10">${recordCard(s)}</td></tr>` : ''}`;
    }).join('')}</tbody></table>`;
}
$('listTable').addEventListener('click', e => {
  const b = e.target.closest('[data-expand]');
  if (!b) return;
  const id = b.dataset.expand;
  if (expanded.has(id)) expanded.delete(id); else expanded.add(id);
  render();
  $('listTable').querySelector(`[data-expand="${CSS.escape(id)}"]`)?.focus();
});

/* ───────── 엑셀(CSV) 내려받기 ───────── */
$('csvBtn').addEventListener('click', () => {
  const list = samples.filter(matches).sort((a, b) => (a.date + a.inTime).localeCompare(b.date + b.inTime));
  if (!list.length) { $('resultRange').textContent = '내려받을 기록이 없어요.'; return; }
  const head = ['보존 일자', '급식 구분', '식단', '담당자', '반입시간', '폐기 가능 일시', '폐기 일시', '폐기 담당자', '상태',
    ...DAY_CHECKS.flatMap(c => [c.label + (c.temp ? '(℃)' : ''), c.label + ' 판정', c.label + ' 조치사항'])];
  const rows = list.map(s => {
    const due = sampleDue(s);
    return [s.date, s.meal, s.menus, s.keeper, s.inTime, `${ymd(due)} ${hm(due)}`,
      s.disposedAt ? s.disposedAt.replace('T', ' ') : '', s.disposer || '', STATE[sampleState(s)].label,
      ...DAY_CHECKS.flatMap(c => { const v = s.checks?.[c.k] || {}; return [c.temp ? (v.t ?? '') : '', v.s ? RESULT[v.s].label : '', v.a || '']; })];
  });
  // 온도가 없는 항목은 온도 칸을 빼요
  const keep = head.map((h, i) => !(i >= 9 && (i - 9) % 3 === 0 && !DAY_CHECKS[(i - 9) / 3].temp));
  const csvCell = v => `"${String(v).replace(/"/g, '""')}"`;
  const csv = [head, ...rows].map(r => r.filter((_, i) => keep[i]).map(csvCell).join(',')).join('\r\n');
  const [from, to] = range();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `보존식기록_${from}_${to}.csv`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
});

/* ───────── 그리기 ───────── */
// 급식 구분: 기관 설정 → 사업에서 켜 둔 사업 + 예전 기록에만 있는 구분
function fillMealFilter() {
  const kinds = mealKinds();
  samples.forEach(s => { if (s.meal && !kinds.includes(s.meal)) kinds.push(s.meal); });
  if (state.meal && !kinds.includes(state.meal)) kinds.push(state.meal);
  $('fMeal').innerHTML = '<option value="">전체</option>' + kinds.map(k => `<option>${esc(k)}</option>`).join('');
}
fillMealFilter();

function render() {
  $('searchError').hidden = true;
  if (state.view === 'list' && state.mode === 'range' && state.from > state.to) {
    $('searchError').textContent = '시작일이 종료일보다 늦어요. 날짜를 바꿔 주세요.';
    $('searchError').hidden = false;
  }
  syncControls();
  const list = samples.filter(matches);
  renderSummary(list);
  if (state.view === 'calendar') {
    if (state.selected && !state.selected.startsWith(state.month)) state.selected = '';
    renderCalendar(list); renderDay(list);
  } else {
    renderList(list); $('dayDetail').hidden = true;
  }
  saveUrl();
}

/* ───────── 시작 ───────── */
$('todayLabel').textContent = `${TODAY.getFullYear()}년 ${TODAY.getMonth() + 1}월 ${TODAY.getDate()}일 ${WEEK[TODAY.getDay()]}요일`;
document.querySelector('.nav [aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
syncControls();
(async () => {
  db = await window.HygieneDB.ready();
  if (!window.HygieneCommon.guard(db, $('saveModeNote'))) return;
  $('saveModeNote').textContent = db.mode === 'supabase' ? '기관 데이터베이스의 기록이에요.' : '이 브라우저에 저장된 기록이에요.';
  try {
    const data = await db.load();
    samples = data.samples || [];
    fillMealFilter();
    if (!samples.length && db.mode === 'local') $('saveModeNote').textContent = '이 브라우저에 저장된 보존식 기록이 없어요. 위생관리 화면에서 먼저 기록해 주세요.';
  } catch {
    $('saveModeNote').textContent = '기록을 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.';
  }
  if (!state.selected && state.month === ym(TODAY)) state.selected = ymd(TODAY);
  render();
})();
})();
