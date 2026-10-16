/* 오늘한끼 · 위생관리 공통 (위생관리 화면과 보존식 기록 모아보기가 같이 써요) */
(() => {
'use strict';

/* ───────── 날짜·글자 도우미 ───────── */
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

// ?date=2026-10-13 으로 '오늘'을 바꿔 볼 수 있어요
const TODAY = (() => {
  const q = new URLSearchParams(location.search).get('date');
  if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) return parseYmd(q);
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate());
})();
const now = () => { const n = new Date(); const t = new Date(TODAY); t.setHours(n.getHours(), n.getMinutes(), 0, 0); return t; };
const mondayOf = d => addDays(d, -((d.getDay() + 6) % 7));

/* ───────── 판정 ───────── */
const RESULT = {
  ok:   { sym: '○', label: '적합',     chip: 'chip-ok' },
  warn: { sym: '△', label: '미흡',     chip: 'chip-warn' },
  bad:  { sym: '×', label: '부적합',   chip: 'chip-danger' },
  na:   { sym: '−', label: '해당 없음', chip: 'chip-none' },
};
const needsAction = s => s === 'warn' || s === 'bad';
const resultChip = s => s ? `<span class="chip ${RESULT[s].chip}"><span aria-hidden="true">${RESULT[s].sym} </span>${RESULT[s].label}</span>` : '';

/* ───────── 2. 보존식 일일 위생 확인 항목 ───────── */
const DAY_CHECKS = [
  { k: 'health', label: '종사자 건강상태·개인위생', hint: '설사·발열·구토·손 상처, 위생복·위생모·마스크 착용' },
  { k: 'fridge', label: '냉장고 온도', hint: '5℃ 이하', temp: true, pass: t => t <= 5 },
  { k: 'freezer', label: '냉동고 온도 (보존식)', hint: '-18℃ 이하', temp: true, pass: t => t <= -18 },
  { k: 'core', label: '조리 중심온도', hint: '75℃ 1분 이상 (어패류 85℃ 1분 이상)', temp: true, pass: t => t >= 75 },
  { k: 'facility', label: '시설·기구 점검', hint: '냉장·냉동고, 소독기, 조리기구 작동과 상태' },
];
const HOLD_HOURS = 144;

/* ───────── 보존식 보관 상태 ───────── */
const sampleDue = s => addHours(parseDT(s.date, s.inTime), HOLD_HOURS);
function sampleState(s) {
  if (s.disposedAt) return 'done';
  return now() >= sampleDue(s) ? 'ready' : 'keep';
}
// 상태: keep 보관 중 · ready 폐기 가능 · done 폐기 완료
const STATE = {
  keep:  { label: '보관 중',   chip: 'chip-ok' },
  ready: { label: '폐기 가능', chip: 'chip-warn' },
  done:  { label: '폐기 완료', chip: 'chip-none' },
};

/* ───────── 로그인 확인 (모든 화면 공통) ─────────
 * 로그인이 필요하면 로그인 화면으로 보내고 false를 돌려줘요.
 * 쓸 수 있으면 위쪽에 이름과 로그아웃 버튼을 보여 주고 true를 돌려줘요.
 */
function guard(db, note) {
  const here = location.pathname.split('/').pop() + location.search + location.hash;
  if (db.mode === 'login' || db.mode === 'not-staff') {
    location.replace(`login.html?${db.mode === 'not-staff' ? 'reason=not-staff&' : ''}next=${encodeURIComponent(here)}`);
    return false;
  }
  if (db.mode === 'offline') {
    if (note) { note.textContent = '기관 데이터베이스에 연결하지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.'; note.classList.add('error'); }
    document.querySelectorAll('main button, main input, main select').forEach(el => { el.disabled = true; });
    return false;
  }
  if (db.mode === 'supabase' && db.user) {
    const me = document.querySelector('.me');
    if (me) {
      me.querySelector('.avatar').textContent = db.user.name.slice(0, 1);
      me.querySelector('.who').textContent = `${db.user.name} ${db.user.role}`.trim();
    }
    const out = document.getElementById('logoutBtn');
    if (out) {
      out.hidden = false;
      out.addEventListener('click', async () => {
        out.disabled = true;
        try { await window.HygieneDB.auth.signOut(); } finally { location.replace('login.html'); }
      });
    }
  }
  return true;
}

window.HygieneCommon = { guard, WEEK, pad, ymd, parseYmd, parseDT, dtLocal, addDays, addHours, md, mdw, hm, dayDiff, esc, mask, maskPerson, TODAY, now, mondayOf, RESULT, needsAction, resultChip, DAY_CHECKS, HOLD_HOURS, sampleDue, sampleState, STATE };
})();
