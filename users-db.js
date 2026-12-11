/* 오늘한끼 · 이용자 관리 저장소
 *
 * 화면(users.js)은 이 파일의 window.UsersDB만 불러요.
 * - 1.0: config.js가 비어 있어서 → 이 브라우저(localStorage)에만 저장
 * - config.js에 Supabase 연결 정보가 있으면 → member_ 표 5개에 저장 (1.1에서 로그인·권한과 함께 표 설계를 다시 안내해요)
 *
 * 화면은 자료 전체(S)를 메모리에 들고 있다가 save()를 부릅니다.
 * Supabase 모드에서는 마지막으로 저장한 모습과 비교해서 바뀐 줄만 올리고 지운 줄만 지워요.
 * 저장이 실패하면 다음 save() 때 바뀐 내용을 다시 올립니다.
 */
(() => {
'use strict';

const T = { settings: 'member_settings', users: 'member_users', att: 'member_attendance', checks: 'member_welfare_checks', changes: 'member_service_changes' };
const LOCAL_KEY = 'ohk-users-v1';
const CHUNK = 500;

const cfg = window.ONUL_CONFIG && window.ONUL_CONFIG.supabase;
const sb = cfg && cfg.url && cfg.anonKey && window.supabase ? window.supabase.createClient(cfg.url, cfg.anonKey) : null;
const ORG = (() => { try { return (window.TodayMeal && TodayMeal.org().id) || 'default'; } catch (e) { return 'default'; } })();

const nz = v => (v === '' || v === undefined ? null : v);
const ok = ({ data, error }) => { if (error) throw error; return data; };
const chunks = (list, n) => { const out = []; for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n)); return out; };

/* ───────── 화면 모양 ↔ 표 한 줄 ───────── */
const toUser = u => ({
  org_id: ORG, member_no: u.no, name: u.name, birth: u.birth, gender: u.gender === '여' || u.gender === '남' ? u.gender : null,
  address: nz(u.address), dong: nz(u.dong), phone: nz(u.phone), guardian_phone: nz(u.guardian),
  service: u.svc, category: u.type, priority: u.rank ? +u.rank : null, select_reason: nz(u.reason),
  status: u.status, process_step: u.step ? +u.step : null, step_dates: u.stepDates || {},
  apply_date: nz(u.applyDate), reg_date: nz(u.regDate), end_date: nz(u.endDate), end_reason: nz(u.endReason),
  mobility: !!u.mobility, service_history: u.hist || [], note: nz(u.note), updated_at: new Date().toISOString(),
});
const fromUser = r => ({
  no: r.member_no, name: r.name, birth: r.birth || '', gender: r.gender || '', address: r.address || '', dong: r.dong || '',
  phone: r.phone || '', guardian: r.guardian_phone || '', svc: r.service, type: r.category, rank: r.priority ? String(r.priority) : '',
  reason: r.select_reason || '', status: r.status, step: r.process_step ? String(r.process_step) : '', stepDates: r.step_dates || {},
  applyDate: r.apply_date || '', regDate: r.reg_date || '', endDate: r.end_date || '', endReason: r.end_reason || '',
  mobility: !!r.mobility, hist: r.service_history && r.service_history.length ? r.service_history : [{ from: '', svc: r.service }], note: r.note || '',
});
const toAtt = (key, v) => {
  const [ds, svc, no] = key.split('|');
  const base = { org_id: ORG, att_key: key, attend_date: ds, service: svc, member_no: no, updated_at: new Date().toISOString() };
  if (v === 'o' || v.r === 'o') return Object.assign(base, { result: '출석', reason: null, reason_etc: null, check_method: null, check_date: null, memo: null });
  return Object.assign(base, { result: '결석', reason: nz(v.reason), reason_etc: nz(v.etc), check_method: nz(v.method), check_date: nz(v.cdate), memo: nz(v.memo) });
};
const fromAtt = r => r.result === '출석' ? 'o'
  : { r: 'x', reason: r.reason || '', etc: r.reason_etc || '', method: r.check_method || '', cdate: r.check_date || '', memo: r.memo || '' };
const toCheck = c => ({ id: String(c.id), org_id: ORG, member_no: c.no, service: nz(c.svc), absent_from: nz(c.from), check_date: c.date, method: nz(c.method), action: nz(c.action), memo: nz(c.memo) });
const fromCheck = r => ({ id: r.id, no: r.member_no, svc: r.service || '', from: r.absent_from || '', date: r.check_date, method: r.method || '', action: r.action || '', memo: r.memo || '', at: r.created_at });
const toChange = c => ({ id: String(c.id), org_id: ORG, member_no: c.no, from_service: nz(c.from), to_service: c.to, change_date: c.date, reason: nz(c.reason) });
const fromChange = r => ({ id: r.id, no: r.member_no, from: r.from_service || '', to: r.to_service, date: r.change_date, reason: r.reason || '', at: (r.created_at || '').slice(0, 10) });

/* ───────── 마지막으로 저장한 모습 ───────── */
const str = v => (typeof v === 'string' ? v : JSON.stringify(v));
function snapshot(S) {
  return {
    settings: JSON.stringify(S.settings),
    users: new Map(S.users.map(u => [u.no, JSON.stringify(u)])),
    att: new Map(Object.keys(S.att).map(k => [k, str(S.att[k])])),
    checks: new Map(S.checks.map(c => [String(c.id), JSON.stringify(c)])),
    changes: new Map(S.changes.map(c => [String(c.id), JSON.stringify(c)])),
  };
}
function diff(prev, next) {
  const up = [], del = [];
  next.forEach((v, k) => { if (prev.get(k) !== v) up.push(k); });
  prev.forEach((v, k) => { if (!next.has(k)) del.push(k); });
  return { up, del };
}

/* ───────── Supabase ───────── */
async function readAll(table, orderBy) {
  const out = [];
  for (let i = 0; ; i += 1000) {   // Supabase는 한 번에 1000줄까지만 돌려줘요
    const rows = ok(await sb.from(table).select('*').eq('org_id', ORG).order(orderBy).range(i, i + 999));
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}
async function upsertRows(table, rows, conflict) {
  for (const part of chunks(rows, CHUNK)) ok(await sb.from(table).upsert(part, { onConflict: conflict }));
}
async function deleteRows(table, col, keys) {
  for (const part of chunks(keys, 200)) ok(await sb.from(table).delete().eq('org_id', ORG).in(col, part));
}

let snap = null, running = null, again = false, timer = null, lastError = null, savedAt = null;
const listeners = [];
const emit = () => listeners.forEach(fn => fn(api.status()));

async function pushNow(S) {
  const next = snapshot(S), p = snap;
  if (next.settings !== p.settings) ok(await sb.from(T.settings).upsert({ org_id: ORG, value: S.settings, updated_at: new Date().toISOString() }, { onConflict: 'org_id' }));
  const byNo = new Map(S.users.map(u => [u.no, u]));
  let d = diff(p.users, next.users);
  await upsertRows(T.users, d.up.map(no => toUser(byNo.get(no))), 'org_id,member_no');
  await deleteRows(T.users, 'member_no', d.del);
  d = diff(p.att, next.att);
  await upsertRows(T.att, d.up.map(k => toAtt(k, S.att[k])), 'org_id,att_key');
  await deleteRows(T.att, 'att_key', d.del);
  const byId = list => new Map(list.map(x => [String(x.id), x]));
  const checks = byId(S.checks), changes = byId(S.changes);
  d = diff(p.checks, next.checks);
  await upsertRows(T.checks, d.up.map(id => toCheck(checks.get(id))), 'id');
  await deleteRows(T.checks, 'id', d.del);
  d = diff(p.changes, next.changes);
  await upsertRows(T.changes, d.up.map(id => toChange(changes.get(id))), 'id');
  await deleteRows(T.changes, 'id', d.del);
  snap = next;
}
function run(getS) {
  if (running) { again = true; return running; }
  running = (async () => {
    do {
      again = false; emit();
      try { await pushNow(getS()); lastError = null; savedAt = new Date(); }
      catch (e) { lastError = e; console.error('[UsersDB] 저장 실패', e); break; }
    } while (again);
    running = null; emit();
  })();
  return running;
}

/* ───────── 화면에서 쓰는 것 ───────── */
let currentS = null;
const api = {
  mode: sb ? 'supabase' : 'local',
  org: ORG,
  /** 자료 전체를 읽어요. 아무것도 없으면 null */
  async load() {
    if (!sb) {
      try { const v = JSON.parse(localStorage.getItem(LOCAL_KEY)); return v && Array.isArray(v.users) ? v : null; } catch (e) { return null; }
    }
    const [st, users, att, checks, changes] = await Promise.all([
      sb.from(T.settings).select('value').eq('org_id', ORG).maybeSingle().then(ok),
      readAll(T.users, 'member_no'), readAll(T.att, 'att_key'), readAll(T.checks, 'id'), readAll(T.changes, 'id'),
    ]);
    const S = { settings: st ? st.value : null, users: users.map(fromUser), att: {}, checks: checks.map(fromCheck), changes: changes.map(fromChange) };
    att.forEach(r => { S.att[r.att_key] = fromAtt(r); });
    const empty = !st && !users.length && !att.length;
    // 기준 모습: 설정 행이 없으면 첫 저장 때 설정을 올리도록 비워 둬요
    snap = snapshot(Object.assign({}, S, { settings: S.settings || {} }));
    if (!st) snap.settings = '';
    return empty ? null : S;
  },
  /** Supabase가 비어 있을 때: 지금 자료 전체를 처음부터 올릴 기준을 잡아요 */
  markEmpty() { snap = { settings: '', users: new Map(), att: new Map(), checks: new Map(), changes: new Map() }; },
  /** 바뀐 내용을 저장해요. Supabase 모드에서는 0.4초 모았다가 올려요 */
  save(S) {
    currentS = S;
    if (!sb) { try { localStorage.setItem(LOCAL_KEY, JSON.stringify(S)); return Promise.resolve(); } catch (e) { return Promise.reject(e); } }
    if (!snap) api.markEmpty();
    clearTimeout(timer);
    return new Promise(res => { timer = setTimeout(() => { timer = null; run(() => currentS).then(res); }, 400); emit(); });
  },
  /** 기다리는 저장을 바로 올려요 */
  flush() { if (!sb || !currentS) return Promise.resolve(); clearTimeout(timer); timer = null; return run(() => currentS); },
  pending() { return !!sb && (!!timer || !!running || !!lastError); },
  status() { return { mode: api.mode, saving: !!timer || !!running, error: lastError, savedAt }; },
  onStatus(fn) { listeners.push(fn); },
};
window.UsersDB = api;
})();
