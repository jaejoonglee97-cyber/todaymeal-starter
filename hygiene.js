/* 오늘한끼 · 위생관리 화면 동작. 저장은 db.js가 맡아요. */
(() => {
'use strict';

/* ───────── 공통 도우미 ───────── */
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const parseDT = (date, time) => { const d = parseYmd(date); const [h, mi] = time.split(':').map(Number); d.setHours(h, mi); return d; };
const dtLocal = d => `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const addHours = (d, h) => new Date(d.getTime() + h * 3600000);
const md = d => `${d.getMonth() + 1}/${d.getDate()}`;
const mdw = d => `${md(d)}(${WEEK[d.getDay()]})`;
const hm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const dayDiff = (a, b) => Math.round((parseYmd(ymd(a)) - parseYmd(ymd(b))) / 86400000);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mask = name => { const n = String(name || '').trim(); return n ? n[0] + '○'.repeat(Math.max(n.length - 1, 2)) : ''; };
// 목록에서는 "김○○ 영양사"처럼 이름만 가려요
const maskPerson = s => { const [n, ...rest] = String(s || '').trim().split(/\s+/); return [mask(n), ...rest].join(' '); };
const uid = () => window.HygieneDB.uuid();
const $ = id => document.getElementById(id);

// ?date=2026-10-13 으로 '오늘'을 바꿔 볼 수 있어요
const TODAY = (() => {
  const q = new URLSearchParams(location.search).get('date');
  if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) return parseYmd(q);
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate());
})();
const now = () => { const n = new Date(); const t = new Date(TODAY); t.setHours(n.getHours(), n.getMinutes(), 0, 0); return t; };
const mondayOf = d => addDays(d, -((d.getDay() + 6) % 7));

/* ───────── 저장소 (db.js) ───────── */
let db = null;            // 시작할 때 HygieneDB.ready()로 정해져요
let checklist = {}, samples = [], staff = [];
const failMsg = () => db?.failMessage || '저장하지 못했어요.';

/* ───────── 판정 ───────── */
const RESULT = {
  ok:   { sym: '○', label: '적합',     chip: 'chip-ok' },
  warn: { sym: '△', label: '미흡',     chip: 'chip-warn' },
  bad:  { sym: '×', label: '부적합',   chip: 'chip-danger' },
  na:   { sym: '−', label: '해당 없음', chip: 'chip-none' },
};
const needsAction = s => s === 'warn' || s === 'bad';
const optsHtml = (name, legend) => `
  <fieldset class="opts"><legend class="sr-only">${esc(legend)} 판정</legend>
    ${Object.entries(RESULT).map(([k, r]) => `
      <label class="opt"><input type="radio" name="${name}" value="${k}"><span class="s-${k}"><b aria-hidden="true">${r.sym}</b>${r.label}</span></label>`).join('')}
  </fieldset>`;
const resultChip = s => s ? `<span class="chip ${RESULT[s].chip}"><span aria-hidden="true">${RESULT[s].sym} </span>${RESULT[s].label}</span>` : '';

/* ───────── 1. 위생관리점검표 기본 항목 (기관 양식) ─────────
   기관마다 '점검 항목 설정'에서 항목을 끄거나 더할 수 있어요. 항목 id는 바꾸지 않아요(기록이 id로 저장돼요). */
const DEFAULT_CHECKLIST = [
  { group: '1. 개인위생 관리', subs: [
    { name: '복장관리', items: [['p1', '위생복, 위생모, 마스크, 앞치마 착용, 장신구 미착용 여부']] },
    { name: '위생', items: [
      ['p2', '위생복, 위생모, 작업화 등의 청결 여부 · 손 세척 및 소독의 필요성 숙지 여부, 손톱 청결'],
      ['p3', '조리원 보건증 소지']] },
    { name: '건강상태', items: [['p4', '식품취급자(조리종사자 포함) 건강상태 — 설사, 발열, 구토 및 화농성 질환 여부']] },
  ] },
  { group: '2. 식재료 검수 및 보관관리', subs: [
    { name: '검수일지', items: [['f1', '식재료 검수일지 작성, 보관 여부']] },
    { name: '검식관리', items: [['f2', '위생적인 검식 및 보존식 실시']] },
    { name: '유통기한', items: [['f3', '식재료의 유통기한 경과 확인(선입선출)']] },
    { name: '구분보관', items: [
      ['f4', '식품, 비식품(세척제, 소독제 등)을 구분 보관 여부'],
      ['f5', '표시사항 확인 및 보관기준 준수 / 무표시 식재 폐기']] },
    { name: '냉장·냉동고 관리', items: [
      ['f6', '냉장고·냉동고 적정온도 여부: 냉장 5℃ 이하, 냉동 -18℃ 이하'],
      ['f7', '냉장고·냉동고 청결 및 적정 상태']] },
  ] },
  { group: '3. 조리 관리', subs: [
    { name: '세척 및 소독', items: [['c1', '가열하지 않고 생으로 제공하는 야채·과일을 소독할 경우 식품첨가물로 허용된 살균제 사용 및 충분한 헹굼 여부']] },
    { name: '조리 시 주의사항', items: [
      ['c2', '육류, 어류 등 동물성 원료(돈가스, 만두, 떡갈비 등 분쇄육 등)를 가열 조리하는 경우 식품의 중심부까지 충분히 익힘 여부'],
      ['c3', '해동은 위생적인 방법으로 실시하고, 해동식품 재냉동 금지 확인']] },
    { name: '구분사용', items: [['c4', '칼·도마(어류·육류·채소류), 고무장갑, 앞치마 용도별 구분 사용 여부']] },
  ] },
  { group: '4. 배식 및 보존식 관리', subs: [
    { name: '배식', items: [
      ['s1', '배식용 보관용기는 세척·소독·건조된 것을 사용하며, 조리된 음식은 뚜껑 등을 덮어 교차오염 되지 않도록 관리'],
      ['s2', '배식시간 및 온도관리 / 기준이탈 식재에 대한 조치'],
      ['s3', '칼, 도마, 행주, 식기, 수저, 위생컵 등 조리기구 및 설비 등의 세척, 소독 여부']] },
    { name: '배식 후 관리', items: [
      ['s4', '배식대에서 배식하고 남은 음식물을 다시 사용·조리 또는 보관 여부'],
      ['s5', '잔반 및 쓰레기의 처리, 쓰레기장의 청결관리']] },
    { name: '보존식', items: [['s6', '보존식 보관 및 관리기준(-18℃ 이하, 144시간 이상) 준수 여부']] },
    { name: '청결', items: [
      ['s7', '세탁물(행주, 걸레, 수건 등) 청결 상태'],
      ['s8', '후드, 유리창, 소독기, 냉방시설 청결'],
      ['s9', '벽, 문, 창문, 창틀 청결'],
      ['s10', '바닥(주방/식당), 트렌치 청결 상태'],
      ['s11', '가스레인지, 식기세척기, 조리대 청결'],
      ['s12', '식탁, 의자, 양념통 청결 및 정리'],
      ['s13', '배식대/퇴식구 청결 및 부착물 관리'],
      ['s14', '부식류 정리정돈 및 냉장/냉동고 청결'],
      ['s15', '식수대(정수기)/수도꼭지 청결']] },
  ] },
  { group: '5. 시설관리', subs: [
    { name: '시설안전', items: [
      ['e1', '오염구역, 청결구역, 준청결구역 구분 여부'],
      ['e2', '방충, 방서 및 이물혼입 방지 여부'],
      ['e3', '자외선 또는 전기살균소독기, 열탕세척 소독시설, 환기시설 정상 작동 확인'],
      ['e4', '배수구 청결관리 여부 (조리장 바닥에 배수구가 있는 경우)'],
      ['e5', '가스누설 및 배관부식, 연소기 청결 상태, 경보기 상태'],
      ['e6', '전기시설의 상태(벗겨진 전선, 스파크)'],
      ['e7', '주방 안전장치 유무 및 주방기구의 안전관리 상태'],
      ['e8', '소화기 비치 상태']] },
  ] },
];
// 점검 항목 설정: { hidden: [안 쓰는 항목 id], custom: [{ id, group, sub, text }] }
const EMPTY_CONFIG = { hidden: [], custom: [] };
let ckConfig = EMPTY_CONFIG;
let CHECKLIST, ITEMS, TOTAL;

// 기본 항목 + 기관이 더한 항목 (끈 항목 포함). 설정 화면에서 씀
function fullChecklist(cfg) {
  const groups = DEFAULT_CHECKLIST.map(g => ({ group: g.group, subs: g.subs.map(s => ({ name: s.name, items: s.items.map(([id, text]) => ({ id, text })) })) }));
  (cfg.custom || []).forEach(c => {
    const g = groups.find(x => x.group === c.group) || groups[groups.length - 1];
    let sub = g.subs.find(s => s.name === c.sub);
    if (!sub) { sub = { name: c.sub, items: [] }; g.subs.push(sub); }
    sub.items.push({ id: c.id, text: c.text, custom: true });
  });
  return groups;
}
// 실제 점검표: 끈 항목과 빈 구분은 빼요
function applyChecklistConfig(cfg) {
  ckConfig = { hidden: cfg?.hidden || [], custom: cfg?.custom || [] };
  const hidden = new Set(ckConfig.hidden);
  CHECKLIST = fullChecklist(ckConfig)
    .map(g => ({ group: g.group, subs: g.subs.map(s => ({ name: s.name, items: s.items.filter(it => !hidden.has(it.id)).map(it => [it.id, it.text]) })).filter(s => s.items.length) }))
    .filter(g => g.subs.length);
  ITEMS = CHECKLIST.flatMap(g => g.subs.flatMap(s => s.items.map(([id, text]) => ({ id, text, group: g.group, sub: s.name }))));
  TOTAL = ITEMS.length;
}
applyChecklistConfig(EMPTY_CONFIG);
const doneCount = results => ITEMS.filter(it => results[it.id]).length;

/* ───────── 2. 보존식 일일 위생 확인 항목 ───────── */
const DAY_CHECKS = [
  { k: 'health', label: '종사자 건강상태·개인위생', hint: '설사·발열·구토·손 상처, 위생복·위생모·마스크 착용' },
  { k: 'fridge', label: '냉장고 온도', hint: '5℃ 이하', temp: true, pass: t => t <= 5 },
  { k: 'freezer', label: '냉동고 온도 (보존식)', hint: '-18℃ 이하', temp: true, pass: t => t <= -18 },
  { k: 'core', label: '조리 중심온도', hint: '75℃ 1분 이상 (어패류 85℃ 1분 이상)', temp: true, pass: t => t >= 75 },
  { k: 'facility', label: '시설·기구 점검', hint: '냉장·냉동고, 소독기, 조리기구 작동과 상태' },
];
const HOLD_HOURS = 144;

/* ───────── 예시 데이터 (가짜) ───────── */
function seed() {
  const checklist = {};
  const mon = mondayOf(TODAY);
  for (let i = 0; i < 5; i++) {
    const d = addDays(mon, i);
    if (d >= TODAY) break;
    const results = {}, actions = {};
    ITEMS.forEach(it => { results[it.id] = 'ok'; });
    results.e4 = 'na';
    if (i === 0) { results.s8 = 'warn'; actions.s8 = '후드 기름때 제거, 수요일 업체 청소 예약'; }
    checklist[ymd(d)] = { inspector: '김하늘 영양사', results, actions, savedAt: dtLocal(addHours(d, 15)) };
  }

  const samples = [];
  for (let back = 10; back >= 0; back--) {
    const d = addDays(TODAY, -back);
    if (d.getDay() === 0 || d.getDay() === 6) continue;
    const date = ymd(d);
    const checks = {
      health: { s: 'ok', a: '' }, fridge: { t: 3.2, s: 'ok', a: '' }, freezer: { t: -20.5, s: 'ok', a: '' },
      core: { t: 82, s: 'ok', a: '' }, facility: { s: 'ok', a: '' },
    };
    if (back === 4) { checks.fridge = { t: 6.8, s: 'bad', a: '문 닫힘 불량, 패킹 교체 후 2시간 뒤 4.1℃ 확인' }; }
    if (back === 2) { checks.health = { s: 'warn', a: '조리원 1명 손가락 상처, 방수밴드와 장갑 착용 후 배식만 담당' }; }
    const s = { id: uid(), date, meal: '경로식당 중식', menus: SAMPLE_MENUS[d.getDay()].join(', '), keeper: '김하늘 영양사', inTime: '12:10', checks, disposedAt: '', disposer: '' };
    const due = addHours(parseDT(date, s.inTime), HOLD_HOURS);
    if (addHours(due, 24) < now()) { s.disposedAt = dtLocal(addHours(due, 2)); s.disposer = '박서준 조리원'; }
    samples.push(s);
  }

  const y = TODAY.getFullYear(), m = TODAY.getMonth(), dd = TODAY.getDate();
  const issued = (back, extra = 0) => ymd(new Date(y - 1, m, dd + back + extra));
  const staff = [
    { name: '김하늘', role: '영양사', days: 140 },
    { name: '박서준', role: '조리원', days: -5 },
    { name: '이도윤', role: '조리원', days: 18 },
    { name: '최지우', role: '조리사', days: 260 },
    { name: '정민서', role: '배식 봉사자', days: 75 },
  ].map(p => {
    const iss = parseYmd(issued(p.days, 1));
    return { id: uid(), name: p.name, role: p.role, issued: ymd(iss), expires: ymd(oneYear(iss)), fileId: '', fileName: '', fileType: '' };
  });
  return { checklist, samples, staff };
}
// 예시 식단표 (요일별). 실제 식단은 식단·일지 화면에서 등록해요.
const SAMPLE_MENUS = {
  1: ['현미밥', '된장찌개', '닭볶음탕', '시금치나물', '깍두기'],
  2: ['잡곡밥', '미역국', '고등어조림', '도라지무침', '배추김치'],
  3: ['흑미밥', '콩나물국', '제육볶음', '애호박전', '배추김치'],
  4: ['보리밥', '북엇국', '두부조림', '무생채', '열무김치'],
  5: ['잡곡밥', '감자국', '돼지불고기', '숙주나물', '배추김치'],
};
function sampleMenuTable() {
  const out = {};
  for (let i = -21; i <= 21; i++) {
    const d = addDays(TODAY, i), w = d.getDay(), day = {};
    if (SAMPLE_MENUS[w]) { day['경로식당 중식'] = SAMPLE_MENUS[w]; day['도시락'] = SAMPLE_MENUS[w]; }
    if (w === 2 || w === 5) day['밑반찬'] = ['멸치볶음', '콩자반', '무말랭이무침'];
    if (w === 6) day['대체식'] = ['영양죽', '두유', '바나나'];
    if (Object.keys(day).length) out[ymd(d)] = day;
  }
  return out;
}
function oneYear(d) { return addDays(new Date(d.getFullYear() + 1, d.getMonth(), d.getDate()), -1); }

// 저장하는 동안 버튼을 잠가 두 번 저장되지 않게
async function busy(btn, job) {
  if (btn.disabled) return;
  btn.disabled = true; btn.setAttribute('aria-busy', 'true');
  try { return await job(); } finally { btn.disabled = false; btn.removeAttribute('aria-busy'); }
}

$('todayLabel').textContent = `${TODAY.getFullYear()}년 ${TODAY.getMonth() + 1}월 ${TODAY.getDate()}일 ${WEEK[TODAY.getDay()]}요일`;

/* ───────── 탭 ───────── */
const TABS = ['checklist', 'samples', 'health'];
function showTab(name, focus) {
  TABS.forEach(t => {
    const on = t === name;
    const tab = $('tab-' + t);
    tab.setAttribute('aria-selected', on); tab.tabIndex = on ? 0 : -1;
    $('panel-' + t).hidden = !on;
    if (on && focus) tab.focus();
  });
  try { history.replaceState(null, '', '#' + name); } catch { /* 미리보기 등에서는 무시 */ }
}
TABS.forEach((t, i) => {
  const tab = $('tab-' + t);
  tab.addEventListener('click', () => showTab(t));
  tab.addEventListener('keydown', e => {
    const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (dir) { e.preventDefault(); showTab(TABS[(i + dir + TABS.length) % TABS.length], true); }
  });
});
document.querySelectorAll('[data-goto]').forEach(b => b.addEventListener('click', () => {
  showTab(b.dataset.goto, true);
  $('tab-' + b.dataset.goto).scrollIntoView({ behavior: 'smooth', block: 'start' });
}));
showTab(TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'checklist');

/* ═════════ 1. 위생관리점검표 ═════════ */
let weekStart = mondayOf(TODAY);
let curDate = ymd(TODAY.getDay() === 0 || TODAY.getDay() === 6 ? addDays(weekStart, 4) : TODAY);
let dirty = false;
const form = $('ckForm');

function buildCkForm() {
form.innerHTML = CHECKLIST.map((g, gi) => `
  <section class="card group" aria-labelledby="g${gi}">
    <h2 class="t-card" id="g${gi}">${esc(g.group)}</h2>
    ${g.subs.map(s => `
      <div class="sub">
        <h3>${esc(s.name)}</h3>
        ${s.items.map(([id, text]) => `
          <div class="check-item" data-item="${id}">
            <p class="text" id="t-${id}">${esc(text)}${id === 'p3' ? '<span class="hint t-caption" id="p3hint"></span>' : ''}</p>
            ${optsHtml('r-' + id, text)}
            <label class="action field" hidden>조치사항
              <input class="input" name="a-${id}" autocomplete="off" placeholder="무엇을 어떻게 고쳤는지 적어요">
              <span class="error" hidden>미흡·부적합은 조치사항을 적어 주세요</span>
            </label>
          </div>`).join('')}
      </div>`).join('')}
  </section>`).join('') || '<p class="card empty">쓰는 점검 항목이 없어요. 점검 항목 설정에서 항목을 켜 주세요.</p>';
}

function readForm() {
  const results = {}, actions = {};
  ITEMS.forEach(it => {
    const r = form.querySelector(`input[name="r-${it.id}"]:checked`);
    if (r) results[it.id] = r.value;
    const a = form.elements['a-' + it.id].value.trim();
    if (a && r && needsAction(r.value)) actions[it.id] = a;
  });
  return { inspector: $('inspector').value.trim(), results, actions };
}
function syncActionRow(id) {
  const row = form.querySelector(`[data-item="${id}"]`);
  const r = form.querySelector(`input[name="r-${id}"]:checked`);
  const box = row.querySelector('.action');
  box.hidden = !(r && needsAction(r.value));
  if (box.hidden) { box.querySelector('.error').hidden = true; box.querySelector('.input').removeAttribute('aria-invalid'); }
}
function loadDay() {
  const rec = checklist[curDate] || { inspector: '', results: {}, actions: {} };
  form.reset();
  ITEMS.forEach(it => {
    const v = rec.results[it.id];
    if (v) form.querySelector(`input[name="r-${it.id}"][value="${v}"]`).checked = true;
    form.elements['a-' + it.id].value = rec.actions[it.id] || '';
    syncActionRow(it.id);
  });
  $('inspector').value = rec.inspector || '';
  $('inspector').removeAttribute('aria-invalid');
  dirty = false;
  renderCkMeta();
}
function countResults(results) {
  const c = { ok: 0, warn: 0, bad: 0, na: 0 };
  ITEMS.forEach(it => { if (results[it.id]) c[results[it.id]]++; });
  return c;
}
function renderCkMeta() {
  const { results } = readForm();
  const done = doneCount(results);
  const c = countResults(results);
  const d = parseYmd(curDate);
  $('ckProgress').textContent = `${mdw(d)} · ${TOTAL}개 중 ${done}개 기록`
    + (c.warn ? ` · 미흡 ${c.warn}개` : '') + (c.bad ? ` · 부적합 ${c.bad}개` : '');
  const saved = checklist[curDate]?.savedAt;
  $('ckStatus').textContent = dirty ? '저장하지 않은 변경이 있어요' : saved ? `${md(parseYmd(saved.slice(0, 10)))} ${saved.slice(11)}에 저장했어요` : '아직 저장한 기록이 없어요';
  renderDayTabs();
}
function renderWeek() {
  const end = addDays(weekStart, 4);
  $('weekLabel').textContent = `${mdw(weekStart)} ~ ${mdw(end)}`;
  renderDayTabs();
  renderWeekTable();
}
function renderDayTabs() {
  $('dayTabs').innerHTML = [0, 1, 2, 3, 4].map(i => {
    const d = addDays(weekStart, i), key = ymd(d);
    const rec = checklist[key];
    const n = rec ? doneCount(rec.results) : 0;
    const state = n && n === TOTAL ? '완료' : n ? `${n}/${TOTAL}` : (d > TODAY ? '예정' : '미기록');
    return `<button type="button" data-date="${key}" aria-pressed="${key === curDate}" aria-label="${mdw(d)} ${state}">
      ${WEEK[d.getDay()]} ${d.getDate()}<small aria-hidden="true">${state}</small></button>`;
  }).join('');
}
function weekTableHtml(forPrint) {
  const days = [0, 1, 2, 3, 4].map(i => addDays(weekStart, i));
  const recs = days.map(d => checklist[ymd(d)]);
  const cell = (rec, id) => {
    const v = rec?.results[id];
    if (!v) return `<td class="c">${forPrint ? '' : '<span class="sr-only">기록 없음</span>'}</td>`;
    return forPrint ? `<td class="c">${RESULT[v].sym}</td>`
      : `<td class="c"><span class="chip ${RESULT[v].chip}" title="${RESULT[v].label}"><span aria-hidden="true">${RESULT[v].sym}</span><span class="sr-only">${RESULT[v].label}</span></span></td>`;
  };
  const actionText = id => recs.map((r, i) => r?.actions[id] ? `${WEEK[days[i].getDay()]}: ${esc(r.actions[id])}` : '').filter(Boolean).join(' / ');
  let rows = '';
  CHECKLIST.forEach(g => {
    rows += `<tr class="group-row"><td colspan="8">${esc(g.group)}</td></tr>`;
    g.subs.forEach(s => s.items.forEach(([id, text], j) => {
      rows += `<tr>${j === 0 ? `<td rowspan="${s.items.length}" class="nowrap">${esc(s.name)}</td>` : ''}<td>${esc(text)}</td>${recs.map(r => cell(r, id)).join('')}<td>${actionText(id)}</td></tr>`;
    }));
  });
  return `<table class="${forPrint ? 'sheet' : ''}">
    <caption class="sr-only">${mdw(days[0])}부터 ${mdw(days[4])}까지 위생 점검 결과</caption>
    <thead><tr><th scope="col">구분</th><th scope="col">점검 사항</th>${days.map(d => `<th scope="col" class="c">${WEEK[d.getDay()]}</th>`).join('')}<th scope="col">조치사항</th></tr></thead>
    <tbody>${rows}</tbody></table>`;
}
function renderWeekTable() { $('weekTable').innerHTML = weekTableHtml(false); }

const confirmLeave = () => !dirty || ask('저장하지 않은 변경이 있어요. 저장하지 않고 이동할까요?', '저장 안 하고 이동');
$('dayTabs').addEventListener('click', async e => {
  const b = e.target.closest('button[data-date]');
  if (!b || b.dataset.date === curDate || !(await confirmLeave())) return;
  curDate = b.dataset.date; loadDay();
});
async function moveWeek(n) {
  if (!(await confirmLeave())) return;
  const offset = dayDiff(parseYmd(curDate), weekStart);
  weekStart = addDays(weekStart, 7 * n);
  curDate = ymd(addDays(weekStart, offset));
  renderWeek(); loadDay();
}
$('weekPrev').addEventListener('click', () => moveWeek(-1));
$('weekNext').addEventListener('click', () => moveWeek(1));

form.addEventListener('change', e => {
  if (e.target.type === 'radio') syncActionRow(e.target.name.slice(2));
  dirty = true; renderCkMeta();
});
form.addEventListener('input', e => {
  if (e.target.name?.startsWith('a-') && e.target.value.trim()) {
    e.target.removeAttribute('aria-invalid'); e.target.parentElement.querySelector('.error').hidden = true;
  }
  dirty = true; renderCkMeta();
});
$('inspector').addEventListener('input', () => { $('inspector').removeAttribute('aria-invalid'); dirty = true; renderCkMeta(); });

$('fillOk').addEventListener('click', () => {
  let n = 0;
  ITEMS.forEach(it => {
    if (!form.querySelector(`input[name="r-${it.id}"]:checked`)) {
      form.querySelector(`input[name="r-${it.id}"][value="ok"]`).checked = true; syncActionRow(it.id); n++;
    }
  });
  if (n) { dirty = true; renderCkMeta(); }
  $('ckStatus').textContent = n ? `${n}개 항목을 적합으로 채웠어요. 확인 후 저장해 주세요.` : '남은 항목이 없어요';
});

$('ckSave').addEventListener('click', () => busy($('ckSave'), async () => {
  const data = readForm();
  let firstBad = null;
  ITEMS.forEach(it => {
    const v = data.results[it.id];
    const input = form.elements['a-' + it.id];
    const missing = needsAction(v) && !input.value.trim();
    input.toggleAttribute('aria-invalid', missing);
    if (missing) input.setAttribute('aria-invalid', 'true');
    input.parentElement.querySelector('.error').hidden = !missing;
    if (missing && !firstBad) firstBad = input;
  });
  if (!data.inspector) { $('inspector').setAttribute('aria-invalid', 'true'); firstBad = firstBad || $('inspector'); }
  if (!Object.keys(data.results).length) { $('ckStatus').textContent = '판정한 항목이 없어요'; return; }
  if (firstBad) {
    $('ckStatus').textContent = !data.inspector ? '점검자 이름과 조치사항을 확인해 주세요' : '미흡·부적합 항목에 조치사항을 적어 주세요';
    firstBad.focus(); return;
  }
  // 지금 꺼 둔 항목의 예전 기록은 지우지 않고 남겨요
  const prev = checklist[curDate] || { results: {}, actions: {} };
  const active = new Set(ITEMS.map(it => it.id));
  const keep = obj => Object.fromEntries(Object.entries(obj || {}).filter(([id]) => !active.has(id)));
  const rec = { ...data, results: { ...keep(prev.results), ...data.results }, actions: { ...keep(prev.actions), ...data.actions }, savedAt: dtLocal(new Date()) };
  $('ckStatus').textContent = '저장하고 있어요';
  try { await db.saveChecklist(curDate, rec); } catch { $('ckStatus').textContent = failMsg(); return; }
  checklist[curDate] = rec;
  dirty = false;
  renderCkMeta(); renderWeekTable(); renderSummary();
  const left = TOTAL - doneCount(data.results);
  $('ckStatus').textContent = left ? `저장했어요. 아직 ${left}개 항목이 남았어요.` : '저장했어요. 오늘 점검을 모두 마쳤어요.';
}));

/* ───────── 점검 항목 설정 ───────── */
let setDraft = null;
const sameConfig = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const cloneConfig = c => ({ hidden: [...(c.hidden || [])], custom: (c.custom || []).map(x => ({ ...x })) });

function renderSettings() {
  const hidden = new Set(setDraft.hidden);
  const groups = fullChecklist(setDraft);
  const all = groups.flatMap(g => g.subs.flatMap(s => s.items));
  const on = all.filter(it => !hidden.has(it.id)).length;
  $('ckSetCount').textContent = `${all.length}개 중 ${on}개 사용` + (setDraft.custom.length ? ` · 추가 항목 ${setDraft.custom.length}개` : '');
  $('ckSetList').innerHTML = groups.map((g, gi) => {
    const ids = g.subs.flatMap(s => s.items.map(it => it.id));
    const anyOn = ids.some(id => !hidden.has(id));
    return `<section class="card group" aria-labelledby="sg${gi}">
      <div class="sec-head">
        <h2 class="t-card" id="sg${gi}">${esc(g.group)}</h2>
        <button class="btn btn-line btn-sm" type="button" data-group-all="${gi}" data-on="${anyOn ? 0 : 1}">${anyOn ? '이 분류 모두 끄기' : '이 분류 모두 켜기'}</button>
      </div>
      ${g.subs.map(s => `
        <div class="sub">
          <h3>${esc(s.name)}</h3>
          ${s.items.map(it => `
            <div class="set-item${hidden.has(it.id) ? ' off' : ''}">
              <label class="switch"><input type="checkbox" data-toggle="${esc(it.id)}" ${hidden.has(it.id) ? '' : 'checked'} aria-describedby="st-${esc(it.id)}">사용</label>
              <p id="st-${esc(it.id)}">${esc(it.text)}</p>
              ${it.custom ? `<div class="row"><span class="chip chip-none">추가 항목</span>
                <button class="btn btn-line btn-sm" type="button" data-remove="${esc(it.id)}">삭제<span class="sr-only"> (${esc(it.text)})</span></button></div>` : '<span></span>'}
            </div>`).join('')}
        </div>`).join('')}
    </section>`;
  }).join('');
  $('addGroup').innerHTML = groups.map(g => `<option>${esc(g.group)}</option>`).join('');
  syncSubList();
  $('ckSetStatus').textContent = sameConfig(setDraft, ckConfig) ? '바뀐 내용이 없어요' : '저장하지 않은 설정이 있어요';
}
function syncSubList() {
  const g = fullChecklist(setDraft).find(x => x.group === $('addGroup').value);
  $('addSubList').innerHTML = (g?.subs || []).map(s => `<option value="${esc(s.name)}"></option>`).join('');
}
async function openSettings() {
  if (!(await confirmLeave())) return;
  loadDay();                                   // 저장 안 한 점검 내용은 버려요
  setDraft = cloneConfig(ckConfig);
  $('ckWork').hidden = true; $('ckSettings').hidden = false;
  renderSettings();
  $('ckSetTitle').scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('ckSetTitle').setAttribute('tabindex', '-1'); $('ckSetTitle').focus({ preventScroll: true });
}
function closeSettings() {
  setDraft = null;
  $('ckSettings').hidden = true; $('ckWork').hidden = false;
  $('ckSetOpen').focus();
}
$('ckSetOpen').addEventListener('click', openSettings);
$('addGroup').addEventListener('change', syncSubList);

$('ckSetList').addEventListener('change', e => {
  const id = e.target.dataset.toggle;
  if (!id) return;
  const hidden = new Set(setDraft.hidden);
  if (e.target.checked) hidden.delete(id); else hidden.add(id);
  setDraft.hidden = [...hidden];
  renderSettings();
  $('ckSetList').querySelector(`[data-toggle="${CSS.escape(id)}"]`)?.focus();
});
$('ckSetList').addEventListener('click', e => {
  const all = e.target.closest('[data-group-all]'), rm = e.target.closest('[data-remove]');
  if (all) {
    const g = fullChecklist(setDraft)[+all.dataset.groupAll];
    const ids = g.subs.flatMap(s => s.items.map(it => it.id));
    const hidden = new Set(setDraft.hidden);
    ids.forEach(id => (all.dataset.on === '1' ? hidden.delete(id) : hidden.add(id)));
    setDraft.hidden = [...hidden];
    renderSettings();
    $('ckSetList').querySelector(`[data-group-all="${all.dataset.groupAll}"]`)?.focus();
  }
  if (rm) {
    const item = setDraft.custom.find(c => c.id === rm.dataset.remove);
    setDraft.custom = setDraft.custom.filter(c => c !== item);
    setDraft.hidden = setDraft.hidden.filter(id => id !== item.id);
    renderSettings();
    $('ckSetStatus').textContent = `'${item.text}' 항목을 뺐어요. 설정 저장을 눌러야 반영돼요.`;
  }
});
$('ckAddForm').addEventListener('submit', e => {
  e.preventDefault();
  const err = msg => { $('addError').textContent = msg; $('addError').hidden = false; };
  const sub = $('addSub').value.trim(), text = $('addText').value.trim();
  $('addSub').toggleAttribute('aria-invalid', !sub); $('addText').toggleAttribute('aria-invalid', !text);
  if (!sub || !text) { err('구분과 점검 사항을 모두 적어 주세요.'); (sub ? $('addText') : $('addSub')).focus(); return; }
  const dup = fullChecklist(setDraft).flatMap(g => g.subs.flatMap(s => s.items)).some(it => it.text.replace(/\s/g, '') === text.replace(/\s/g, ''));
  if (dup) { err('같은 점검 사항이 이미 있어요.'); $('addText').focus(); return; }
  setDraft.custom.push({ id: 'c-' + uid(), group: $('addGroup').value, sub, text });
  $('addError').hidden = true;
  const group = $('addGroup').value;
  renderSettings();
  $('addGroup').value = group; syncSubList();
  $('addText').value = ''; $('addText').focus();
  $('ckSetStatus').textContent = `'${text}' 항목을 더했어요. 설정 저장을 눌러야 반영돼요.`;
});
$('ckSetDefault').addEventListener('click', async () => {
  if (!(await ask('기본 항목으로 되돌릴까요? 추가한 항목은 빠지고, 끈 항목은 모두 다시 켜져요.', '기본값으로 되돌리기'))) return;
  setDraft = cloneConfig(EMPTY_CONFIG);
  renderSettings();
});
$('ckSetCancel').addEventListener('click', async () => {
  if (!sameConfig(setDraft, ckConfig) && !(await ask('저장하지 않은 설정이 있어요. 저장하지 않고 닫을까요?', '저장 안 하고 닫기'))) return;
  closeSettings();
});
$('ckSetSave').addEventListener('click', () => busy($('ckSetSave'), async () => {
  const draft = cloneConfig(setDraft);
  const fullIds = new Set(fullChecklist(draft).flatMap(g => g.subs.flatMap(s => s.items.map(it => it.id))));
  if (fullIds.size === draft.hidden.filter(id => fullIds.has(id)).length) { $('ckSetStatus').textContent = '항목을 하나 이상 켜 주세요.'; return; }
  $('ckSetStatus').textContent = '저장하고 있어요';
  try { await db.saveSettings('checklist', draft); } catch { $('ckSetStatus').textContent = failMsg(); return; }
  applyChecklistConfig(draft);
  buildCkForm(); loadDay(); renderWeekTable(); renderSummary();
  closeSettings();
  $('ckStatus').textContent = `점검 항목 설정을 저장했어요. 이제 ${TOTAL}개 항목을 점검해요.`;
}));

$('ckPrint').addEventListener('click', () => {
  const days = [0, 1, 2, 3, 4].map(i => addDays(weekStart, i));
  const who = [...new Set(days.map(d => checklist[ymd(d)]?.inspector).filter(Boolean))].join(', ');
  $('printSheet').innerHTML = `
    <div class="print-head">
      <div>
        <h1>위생관리점검표</h1>
        <p>점검일자: ${ymd(days[0]).replaceAll('-', '. ')} ~ ${ymd(days[4]).replaceAll('-', '. ')} · 점검자: ${esc(who || '')}</p>
        <p>※ 기록 방법: 적합 ○, 미흡 △, 부적합 ×, 해당 없음 − 표기, 부적합 시 조치사항 기재</p>
      </div>
      <table class="sign"><tr><th>담당</th><th>전결</th></tr><tr><td></td><td></td></tr></table>
    </div>
    ${weekTableHtml(true)}`;
  window.print();
});
window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

/* ═════════ 2. 보존식 기록표 ═════════ */
let editingSample = null;
let sampleFilter = 'all';
let disposingId = null;

$('dayChecks').innerHTML = DAY_CHECKS.map(c => `
  <div class="day-check" data-check="${c.k}">
    <p><b>${esc(c.label)}</b><span class="t-caption" style="display:block">기준: ${esc(c.hint)}</span></p>
    ${c.temp ? `<label class="temp"><span class="sr-only">${esc(c.label)}</span>
      <input class="input" type="number" step="0.1" inputmode="decimal" name="t-${c.k}" aria-describedby="u-${c.k}"><span id="u-${c.k}" aria-hidden="true">℃</span></label>` : '<span></span>'}
    ${optsHtml('sc-' + c.k, c.label)}
    <label class="action field" hidden>조치사항
      <input class="input" name="sa-${c.k}" autocomplete="off" placeholder="무엇을 어떻게 고쳤는지 적어요">
    </label>
  </div>`).join('');

const sf = $('sampleForm');
const sampleDue = s => addHours(parseDT(s.date, s.inTime), HOLD_HOURS);
function sampleState(s) {
  if (s.disposedAt) return 'done';
  return now() >= sampleDue(s) ? 'ready' : 'keep';
}
function syncCheckRow(k) {
  const row = $('dayChecks').querySelector(`[data-check="${k}"]`);
  const r = sf.querySelector(`input[name="sc-${k}"]:checked`);
  row.querySelector('.action').hidden = !(r && needsAction(r.value));
}
function updateDispose() {
  const date = $('sDate').value, time = $('sInTime').value;
  $('sDispose').textContent = date && time ? `${mdw(addHours(parseDT(date, time), HOLD_HOURS))} ${hm(addHours(parseDT(date, time), HOLD_HOURS))} 이후` : '반입시간을 넣어 주세요';
}
// 보존 일자·급식 구분이 바뀌면 식단표에서 식단을 불러와요.
// 직접 고친 식단은 덮어쓰지 않고, 바꿀지 버튼으로 물어봐요.
let menuFromPlan = '';      // 식단표에 있는 식단 (쉼표로 이은 글자)
let menuReq = 0;
const menuText = () => $('sMenus').value.split(/[,，]/).map(x => x.trim()).filter(Boolean).join(', ');
async function loadMenu({ overwrite = false } = {}) {
  const date = $('sDate').value, meal = $('sMeal').value, req = ++menuReq;
  const before = menuText(), wasAuto = !before || before === menuFromPlan;
  if (!date) return;
  $('sMenuNote').textContent = '식단표를 확인하고 있어요';
  let items = null;
  try { items = await db.getMenu(date, meal); } catch { /* 아래에서 안내 */ }
  if (req !== menuReq) return;             // 그사이 날짜를 또 바꿨으면 무시
  menuFromPlan = items ? items.join(', ') : '';
  const label = `${mdw(parseYmd(date))} ${meal}`;
  if (!items) {
    $('sMenuNote').textContent = `${label} 식단이 식단표에 없어요. 직접 적어 주세요.`;
    if (wasAuto && !overwrite) $('sMenus').value = '';
  } else if (overwrite || wasAuto) {
    $('sMenus').value = menuFromPlan;
    $('sMenus').removeAttribute('aria-invalid');
    $('sMenuNote').textContent = `${label} 식단표에서 불러왔어요.`;
  } else if (before === menuFromPlan) {
    $('sMenuNote').textContent = `${label} 식단표와 같아요.`;
  } else {
    $('sMenuNote').textContent = `식단표와 달라요. 식단표: ${menuFromPlan}`;
  }
  syncMenuButton();
}
function syncMenuButton() {
  $('sMenuLoad').hidden = !menuFromPlan || menuText() === menuFromPlan;
}
$('sDate').addEventListener('change', () => loadMenu());
$('sMeal').addEventListener('change', () => loadMenu());
$('sMenus').addEventListener('input', syncMenuButton);
$('sMenuLoad').addEventListener('click', () => { loadMenu({ overwrite: true }); $('sMenus').focus(); });

function resetSampleForm() {
  editingSample = null;
  sf.reset();
  $('sampleFormTitle').textContent = '보존식 기록 쓰기';
  $('sDate').value = ymd(TODAY);
  $('sInTime').value = hm(now());
  const last = samples[samples.length - 1];
  if (last) $('sKeeper').value = last.keeper;
  DAY_CHECKS.forEach(c => syncCheckRow(c.k));
  sf.querySelectorAll('[aria-invalid]').forEach(el => el.removeAttribute('aria-invalid'));
  $('sampleError').hidden = true;
  updateDispose();
  menuFromPlan = '';
  if (db) loadMenu();
}
function fillSampleForm(s) {
  editingSample = s.id;
  $('sampleFormTitle').textContent = `${mdw(parseYmd(s.date))} 보존식 기록 고치기`;
  $('sDate').value = s.date; $('sMeal').value = s.meal; $('sKeeper').value = s.keeper;
  $('sInTime').value = s.inTime; $('sMenus').value = s.menus;
  menuFromPlan = '';           // 저장된 식단은 그대로 두고, 식단표와 다르면 버튼으로 알려요
  loadMenu();
  DAY_CHECKS.forEach(c => {
    const v = s.checks[c.k] || {};
    sf.querySelectorAll(`input[name="sc-${c.k}"]`).forEach(r => { r.checked = r.value === v.s; });
    if (c.temp) sf.elements['t-' + c.k].value = v.t ?? '';
    sf.elements['sa-' + c.k].value = v.a || '';
    syncCheckRow(c.k);
  });
  $('sampleError').hidden = true;
  updateDispose();
  sf.scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('sDate').focus({ preventScroll: true });
}
$('sDate').addEventListener('input', updateDispose);
$('sInTime').addEventListener('input', updateDispose);
$('sampleReset').addEventListener('click', resetSampleForm);
$('dayChecks').addEventListener('change', e => {
  if (e.target.type === 'radio') syncCheckRow(e.target.name.slice(3));
});
$('dayChecks').addEventListener('input', e => {
  const name = e.target.name || '';
  if (!name.startsWith('t-')) return;
  const k = name.slice(2), c = DAY_CHECKS.find(x => x.k === k);
  const t = parseFloat(e.target.value);
  if (Number.isNaN(t)) return;
  sf.querySelector(`input[name="sc-${k}"][value="${c.pass(t) ? 'ok' : 'bad'}"]`).checked = true;
  syncCheckRow(k);
});

sf.addEventListener('submit', e => { e.preventDefault(); busy($('sampleSave'), saveSample); });
async function saveSample() {
  const err = msg => { $('sampleError').textContent = msg; $('sampleError').hidden = false; };
  sf.querySelectorAll('[aria-invalid]').forEach(el => el.removeAttribute('aria-invalid'));
  const required = ['sDate', 'sKeeper', 'sInTime', 'sMenus'].map($).filter(el => !el.value.trim());
  required.forEach(el => el.setAttribute('aria-invalid', 'true'));
  if (required.length) { err('보존 일자, 담당자, 반입시간, 식단을 모두 적어 주세요.'); required[0].focus(); return; }

  const checks = {};
  for (const c of DAY_CHECKS) {
    const r = sf.querySelector(`input[name="sc-${c.k}"]:checked`);
    const a = sf.elements['sa-' + c.k];
    const t = c.temp ? sf.elements['t-' + c.k].value : '';
    if (c.temp && t === '') { sf.elements['t-' + c.k].setAttribute('aria-invalid', 'true'); err(`${c.label}: 온도를 적어 주세요.`); sf.elements['t-' + c.k].focus(); return; }
    if (!r) { err(`${c.label} 판정을 골라 주세요.`); sf.querySelector(`input[name="sc-${c.k}"]`).focus(); return; }
    if (needsAction(r.value) && !a.value.trim()) { a.setAttribute('aria-invalid', 'true'); err(`${c.label}: ${RESULT[r.value].label}이에요. 조치사항을 적어 주세요.`); a.focus(); return; }
    checks[c.k] = { s: r.value, a: needsAction(r.value) ? a.value.trim() : '', ...(c.temp ? { t: parseFloat(t) } : {}) };
  }
  const rec = {
    date: $('sDate').value, meal: $('sMeal').value, keeper: $('sKeeper').value.trim(),
    inTime: $('sInTime').value, menus: $('sMenus').value.split(/[,，]/).map(x => x.trim()).filter(Boolean).join(', '), checks,
  };
  const prev = samples.find(s => s.id === editingSample);
  const full = prev ? { ...prev, ...rec } : { id: uid(), ...rec, disposedAt: '', disposer: '' };
  try { await db.saveSample(full); } catch { err(failMsg()); return; }
  if (prev) samples[samples.indexOf(prev)] = full; else samples.push(full);
  samples.sort((a, b) => (a.date + a.inTime).localeCompare(b.date + b.inTime));
  const wasEdit = !!prev;
  resetSampleForm();
  renderSamples(); renderSummary();
  $('sampleError').hidden = true;
  $('sampleListTitle').textContent = wasEdit ? '보존식 기록 · 고친 내용을 저장했어요' : '보존식 기록 · 새 기록을 저장했어요';
  setTimeout(() => { $('sampleListTitle').textContent = '보존식 기록'; }, 4000);
}

const FILTERS = [['all', '전체'], ['keep', '보관 중'], ['ready', '폐기 가능'], ['done', '폐기 완료']];
const STATE_CHIP = { keep: 'chip-ok', ready: 'chip-warn', done: 'chip-none' };
function renderSamples() {
  const counts = { all: samples.length, keep: 0, ready: 0, done: 0 };
  samples.forEach(s => { counts[sampleState(s)]++; });
  $('sampleFilter').innerHTML = FILTERS.map(([k, l]) =>
    `<button type="button" data-f="${k}" aria-pressed="${k === sampleFilter}">${l} ${counts[k]}</button>`).join('');

  const list = samples.filter(s => sampleFilter === 'all' || sampleState(s) === sampleFilter).slice().reverse();
  if (!list.length) { $('sampleTable').innerHTML = '<p class="empty">해당하는 기록이 없어요.</p>'; return; }
  $('sampleTable').innerHTML = `<table>
    <thead><tr><th scope="col">보존 일자</th><th scope="col">식단</th><th scope="col">담당자</th><th scope="col">반입</th>
      <th scope="col">냉동고</th><th scope="col">위생 확인</th><th scope="col">폐기 가능</th><th scope="col">상태</th><th scope="col">관리</th></tr></thead>
    <tbody>${list.map(s => {
      const st = sampleState(s), due = sampleDue(s);
      const fz = s.checks.freezer || {};
      const bad = DAY_CHECKS.filter(c => s.checks[c.k]?.s === 'bad').length;
      const warn = DAY_CHECKS.filter(c => s.checks[c.k]?.s === 'warn').length;
      const checkChip = bad ? `<span class="chip chip-danger">부적합 ${bad}</span>` : warn ? `<span class="chip chip-warn">미흡 ${warn}</span>` : '<span class="chip chip-ok">모두 적합</span>';
      const notes = DAY_CHECKS.filter(c => s.checks[c.k]?.a).map(c => `${c.label}: ${s.checks[c.k].a}`).join('\n');
      let stText;
      if (st === 'done') stText = `폐기 완료<br><span class="t-caption">${mdw(new Date(s.disposedAt))} ${s.disposedAt.slice(11)} · ${esc(maskPerson(s.disposer))}</span>`;
      else if (st === 'ready') stText = '폐기 가능';
      else { const h = Math.ceil((due - now()) / 3600000); stText = `보관 중<br><span class="t-caption">${h >= 24 ? `${Math.floor(h / 24)}일 ${h % 24}시간` : `${h}시간`} 남음</span>`; }
      return `<tr>
        <td class="nowrap"><b>${mdw(parseYmd(s.date))}</b><br><span class="t-caption">${esc(s.meal)}</span></td>
        <td>${esc(s.menus)}</td>
        <td class="nowrap">${esc(maskPerson(s.keeper))}</td>
        <td class="num">${esc(s.inTime)}</td>
        <td class="num">${fz.t ?? ''}℃ ${fz.s && fz.s !== 'ok' ? resultChip(fz.s) : ''}</td>
        <td class="nowrap" ${notes ? `title="${esc(notes)}"` : ''}>${checkChip}</td>
        <td class="nowrap">${mdw(due)} ${hm(due)}</td>
        <td class="nowrap"><span class="chip ${STATE_CHIP[st]}">${stText.split('<br>')[0]}</span>${stText.includes('<br>') ? '<br>' + stText.split('<br>')[1] : ''}</td>
        <td><div class="cell-actions">
          <button class="btn btn-line btn-sm" type="button" data-edit="${s.id}">수정</button>
          ${st !== 'done' ? `<button class="btn btn-line btn-sm" type="button" data-dispose="${s.id}">폐기 기록</button>` : ''}
        </div></td>
      </tr>`;
    }).join('')}</tbody></table>`;
}
$('sampleFilter').addEventListener('click', e => {
  const b = e.target.closest('button[data-f]');
  if (b) { sampleFilter = b.dataset.f; renderSamples(); $('sampleFilter').querySelector(`[data-f="${sampleFilter}"]`).focus(); }
});
$('sampleTable').addEventListener('click', e => {
  const ed = e.target.closest('[data-edit]'), dp = e.target.closest('[data-dispose]');
  if (ed) fillSampleForm(samples.find(s => s.id === ed.dataset.edit));
  if (dp) openDispose(dp.dataset.dispose);
});
function openDispose(id) {
  const s = samples.find(x => x.id === id);
  disposingId = id;
  const due = sampleDue(s);
  $('disposeTitle').innerHTML = `<b>${mdw(parseYmd(s.date))} ${esc(s.meal)}</b> 보존식 폐기를 기록해요. ${mdw(due)} ${hm(due)} 이후에 폐기할 수 있어요.`;
  $('dAt').value = dtLocal(now());
  $('dBy').value = $('dBy').value || s.keeper;
  $('disposeError').hidden = true;
  $('disposeBox').hidden = false;
  $('dAt').focus();
}
$('disposeCancel').addEventListener('click', () => { $('disposeBox').hidden = true; disposingId = null; });
$('disposeBox').addEventListener('submit', e => { e.preventDefault(); busy($('disposeBox').querySelector('[type=submit]'), saveDispose); });
async function saveDispose() {
  const s = samples.find(x => x.id === disposingId);
  const err = msg => { $('disposeError').textContent = msg; $('disposeError').hidden = false; };
  if (!$('dAt').value || !$('dBy').value.trim()) { err('폐기 일시와 담당자를 적어 주세요.'); return; }
  const [d, t] = $('dAt').value.split('T');
  if (parseDT(d, t) > now()) { err('아직 오지 않은 시각이에요. 실제로 폐기한 일시를 적어 주세요.'); $('dAt').focus(); return; }
  if (parseDT(d, t) < sampleDue(s)) { err(`보관 144시간이 지나지 않았어요. ${mdw(sampleDue(s))} ${hm(sampleDue(s))} 이후로 적어 주세요.`); $('dAt').focus(); return; }
  const done = { ...s, disposedAt: $('dAt').value, disposer: $('dBy').value.trim() };
  try { await db.saveSample(done); } catch { err(failMsg()); return; }
  samples[samples.indexOf(s)] = done;
  $('disposeBox').hidden = true; disposingId = null;
  renderSamples(); renderSummary();
}

/* ═════════ 3. 보건증 기록 ═════════ */
let editingStaff = null;
const hf = $('healthForm');
function healthState(p) {
  const left = dayDiff(parseYmd(p.expires), TODAY);
  if (left < 0) return { k: 'expired', chip: 'chip-danger', text: '만료', sub: `${-left}일 지남`, left };
  if (left <= 30) return { k: 'soon', chip: 'chip-warn', text: '만료 임박', sub: `D-${left}`, left };
  return { k: 'ok', chip: 'chip-ok', text: '유효', sub: `D-${left}`, left };
}
function renderHealth() {
  const list = staff.slice().sort((a, b) => a.expires.localeCompare(b.expires));
  if (!list.length) { $('healthTable').innerHTML = '<p class="empty">등록한 보건증이 없어요. 보건증 추가로 시작해 주세요.</p>'; return; }
  $('healthTable').innerHTML = `<table>
    <thead><tr><th scope="col">이름</th><th scope="col">직무</th><th scope="col">발급일</th><th scope="col">유효기간</th>
      <th scope="col">상태</th><th scope="col">스캔 파일</th><th scope="col">관리</th></tr></thead>
    <tbody>${list.map(p => {
      const st = healthState(p);
      return `<tr>
        <td class="nowrap"><b>${esc(mask(p.name))}</b></td>
        <td class="nowrap">${esc(p.role)}</td>
        <td class="nowrap">${p.issued.replaceAll('-', '. ')}</td>
        <td class="nowrap">${p.expires.replaceAll('-', '. ')}까지</td>
        <td class="nowrap"><span class="chip ${st.chip}">${st.text}</span> <span class="t-caption">${st.sub}</span></td>
        <td>${p.fileId
          ? `<button class="btn btn-line btn-sm" type="button" data-view="${p.id}"><svg class="icon" aria-hidden="true"><use href="#i-clip"/></svg>파일 보기<span class="sr-only"> (${esc(mask(p.name))})</span></button>`
          : '<span class="chip chip-warn">첨부 없음</span>'}</td>
        <td><div class="cell-actions">
          <button class="btn btn-line btn-sm" type="button" data-hedit="${p.id}">수정<span class="sr-only"> (${esc(mask(p.name))})</span></button>
          <button class="btn btn-line btn-sm" type="button" data-hdel="${p.id}">삭제<span class="sr-only"> (${esc(mask(p.name))})</span></button>
        </div></td>
      </tr>`;
    }).join('')}</tbody></table>`;
}
function openHealthForm(p) {
  editingStaff = p ? p.id : null;
  hf.reset();
  hf.querySelectorAll('[aria-invalid]').forEach(el => el.removeAttribute('aria-invalid'));
  $('healthError').hidden = true;
  $('healthFormTitle').textContent = p ? `${p.name} 님 보건증 고치기` : '보건증 추가';
  $('hName').value = p?.name || '';
  $('hRole').value = p?.role || '조리원';
  $('hIssued').value = p?.issued || ymd(TODAY);
  $('hExpires').value = p?.expires || ymd(oneYear(TODAY));
  $('hFileNow').textContent = p?.fileId ? `지금 첨부: ${p.fileName} · 새 파일을 고르면 바뀌어요` : '';
  hf.hidden = false;
  $('healthAdd').hidden = true;
  $('hName').focus();
}
function closeHealthForm() { hf.hidden = true; $('healthAdd').hidden = false; editingStaff = null; $('healthAdd').focus(); }
$('healthAdd').addEventListener('click', () => openHealthForm(null));
$('healthCancel').addEventListener('click', closeHealthForm);
$('hIssued').addEventListener('input', () => { if ($('hIssued').value) $('hExpires').value = ymd(oneYear(parseYmd($('hIssued').value))); });

hf.addEventListener('submit', e => { e.preventDefault(); busy(hf.querySelector('[type=submit]'), saveStaff); });
async function saveStaff() {
  const err = msg => { $('healthError').textContent = msg; $('healthError').hidden = false; };
  hf.querySelectorAll('[aria-invalid]').forEach(el => el.removeAttribute('aria-invalid'));
  const missing = ['hName', 'hIssued', 'hExpires'].map($).filter(el => !el.value.trim());
  missing.forEach(el => el.setAttribute('aria-invalid', 'true'));
  if (missing.length) { err('이름, 발급일, 유효기간을 모두 적어 주세요.'); missing[0].focus(); return; }
  if ($('hExpires').value < $('hIssued').value) { $('hExpires').setAttribute('aria-invalid', 'true'); err('유효기간이 발급일보다 빨라요.'); $('hExpires').focus(); return; }

  const prev = staff.find(p => p.id === editingStaff);
  const rec = { id: prev?.id || uid(), name: $('hName').value.trim(), role: $('hRole').value, issued: $('hIssued').value, expires: $('hExpires').value,
    fileId: prev?.fileId || '', fileName: prev?.fileName || '', fileType: prev?.fileType || '' };
  const file = $('hFile').files[0];
  if (file) {
    if (file.size > 10 * 1024 * 1024) { err('파일이 10MB보다 커요. 더 작게 스캔해 주세요.'); $('hFile').focus(); return; }
    if (!/^image\/|^application\/pdf$/.test(file.type)) { err('사진이나 PDF 파일만 올릴 수 있어요.'); $('hFile').focus(); return; }
    let fileId;
    try { fileId = await db.putFile(file); }
    catch { err(db.mode === 'local' ? '이 브라우저에서는 파일을 저장할 수 없어요.' : '파일을 올리지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.'); return; }
    Object.assign(rec, { fileId, fileName: file.name, fileType: file.type });
  }
  try { await db.saveStaff(rec); }
  catch { if (file) db.deleteFile(rec.fileId).catch(() => {}); err(failMsg()); return; }
  // 새 파일로 바꿨으면 예전 파일은 지워요
  if (file && prev?.fileId) db.deleteFile(prev.fileId).catch(() => {});
  if (prev) staff[staff.indexOf(prev)] = rec; else staff.push(rec);
  $('healthStatus').textContent = `${mask(rec.name)} 님 보건증을 저장했어요`;
  closeHealthForm(); renderHealth(); renderSummary();
}

$('healthTable').addEventListener('click', async e => {
  const v = e.target.closest('[data-view]'), ed = e.target.closest('[data-hedit]'), del = e.target.closest('[data-hdel]');
  if (ed) openHealthForm(staff.find(p => p.id === ed.dataset.hedit));
  if (del) {
    const p = staff.find(x => x.id === del.dataset.hdel);
    if (!(await ask(`${p.name} 님 보건증 기록을 지울까요? 첨부 파일도 함께 지워져요.`, '기록 지우기'))) return;
    $('filePreview').hidden = true;
    try { await db.deleteStaff(p); } catch { $('healthStatus').textContent = '지우지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.'; return; }
    staff = staff.filter(x => x !== p);
    $('healthStatus').textContent = `${mask(p.name)} 님 기록을 지웠어요`;
    renderHealth(); renderSummary();
  }
  if (v) {
    const p = staff.find(x => x.id === v.dataset.view);
    try {
      const blob = await db.getFile(p.fileId);
      if (!blob) throw new Error('missing');
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = URL.createObjectURL(blob);
      $('filePreviewTitle').textContent = `${mask(p.name)} ${p.role} 보건증 · ${p.fileName}`;
      $('filePreviewBody').innerHTML = p.fileType.startsWith('image/')
        ? `<img src="${previewUrl}" alt="${esc(mask(p.name))} 님 보건증 스캔">`
        : '<p class="muted">PDF 파일이에요. 화면 안에서는 사진 파일만 바로 볼 수 있어요.</p>';
      $('filePreview').hidden = false;
      $('filePreview').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      $('filePreviewClose').focus({ preventScroll: true });
    } catch {
      $('healthStatus').textContent = '파일을 찾지 못했어요. 다시 첨부해 주세요.';
    }
  }
});

let previewUrl = '';
$('filePreviewClose').addEventListener('click', () => { $('filePreview').hidden = true; $('healthTable').querySelector('[data-view]')?.focus(); });

/* ───────── 화면 안 확인창 (브라우저 확인창 대신) ───────── */
function ask(message, okLabel) {
  return new Promise(resolve => {
    const box = $('askBox'), back = document.activeElement;
    $('askMsg').textContent = message; $('askOk').textContent = okLabel;
    box.hidden = false; $('askCancel').focus();
    const done = v => { box.hidden = true; box.onkeydown = null; $('askOk').onclick = $('askCancel').onclick = null; back?.focus?.(); resolve(v); };
    $('askOk').onclick = () => done(true);
    $('askCancel').onclick = () => done(false);
    box.onkeydown = e => { if (e.key === 'Escape') done(false); };
  });
}

/* ───────── 요약 카드 ───────── */
function renderSummary() {
  const rec = checklist[ymd(TODAY)];
  const isWeekend = TODAY.getDay() === 0 || TODAY.getDay() === 6;
  const done = rec ? doneCount(rec.results) : 0;
  const c = rec ? countResults(rec.results) : { warn: 0, bad: 0 };
  $('sumCheck').innerHTML = isWeekend && !rec ? '오늘은 점검 없는 날' : `${done}<small>/${TOTAL}개</small>`;
  $('sumCheckChips').innerHTML = isWeekend && !rec ? '<span class="chip chip-none">주말</span>'
    : (done && done === TOTAL ? '<span class="chip chip-ok">점검 완료</span>' : `<span class="chip chip-none">남은 항목 ${TOTAL - done}개</span>`)
      + (c.warn ? ` <span class="chip chip-warn">미흡 ${c.warn}</span>` : '') + (c.bad ? ` <span class="chip chip-danger">부적합 ${c.bad}</span>` : '');

  const keep = samples.filter(s => sampleState(s) === 'keep').length;
  const ready = samples.filter(s => sampleState(s) === 'ready').length;
  const todaySample = samples.some(s => s.date === ymd(TODAY));
  $('sumSample').innerHTML = `보관 중 ${keep}<small>건</small>`;
  $('sumSampleChips').innerHTML = (ready ? `<span class="chip chip-warn">폐기 기록 필요 ${ready}건</span>` : '<span class="chip chip-ok">폐기 대기 없음</span>')
    + (isWeekend ? '' : todaySample ? ' <span class="chip chip-ok">오늘 보존 완료</span>' : ' <span class="chip chip-danger">오늘 보존식 미기록</span>');

  const states = staff.map(healthState);
  const expired = states.filter(s => s.k === 'expired').length, soon = states.filter(s => s.k === 'soon').length;
  const noFile = staff.filter(p => !p.fileId).length;
  $('sumHealth').innerHTML = `${staff.length}<small>명 관리 중</small>`;
  $('sumHealthChips').innerHTML = (expired ? `<span class="chip chip-danger">만료 ${expired}명</span> ` : '')
    + (soon ? `<span class="chip chip-warn">30일 안 만료 ${soon}명</span> ` : '')
    + (!expired && !soon ? '<span class="chip chip-ok">모두 유효</span> ' : '')
    + (noFile ? `<span class="chip chip-none">파일 없음 ${noFile}명</span>` : '');

  if ($('p3hint')) $('p3hint').innerHTML = expired || soon
    ? ` 보건증 ${expired ? `만료 ${expired}명` : ''}${expired && soon ? ', ' : ''}${soon ? `만료 임박 ${soon}명` : ''} · <a href="#health" data-goto-inline>보건증 기록 보기</a>`
    : '';
  const alerts = expired + ready + (isWeekend || todaySample ? 0 : 1);
  $('navBadge').hidden = !alerts;
  $('navBadge').textContent = `확인 ${alerts}`;
  $('navBadge').setAttribute('aria-label', `확인할 일 ${alerts}건`);
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-goto-inline]')) { e.preventDefault(); showTab('health', true); }
});

/* ───────── 시작 ───────── */
// 휴대폰에서 메뉴가 가로로 넘칠 때 현재 메뉴가 보이게
document.querySelector('.nav [aria-current="page"]').scrollIntoView({ block: 'nearest', inline: 'center' });
(async () => {
  db = await window.HygieneDB.ready();
  try {
    const data = await db.load();
    if (db.mode === 'local' && data.empty) { Object.assign(data, seed()); await db.seed(data).catch(() => {}); }
    await db.seedMenus(sampleMenuTable());
    ({ checklist, samples, staff } = data);
    applyChecklistConfig(data.settings?.checklist);
  } catch {
    $('saveModeNote').textContent = '기록을 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.';
    $('saveModeNote').classList.add('error');
  }
  if (db.mode === 'supabase') $('saveModeNote').textContent = '기관 데이터베이스에 저장돼요.';
  else if (db.reason === 'signed-out') $('saveModeNote').textContent = '로그인 전이라 이 브라우저에만 저장돼요.';
  buildCkForm(); renderWeek(); loadDay();
  resetSampleForm(); renderSamples();
  renderHealth();
  renderSummary();
})();
})();
