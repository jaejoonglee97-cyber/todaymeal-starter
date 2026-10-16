/* 오늘한끼 · 위생관리 저장소
 *
 * 화면(hygiene.js)은 이 파일의 window.HygieneDB만 불러요.
 * - Supabase 연결 정보(config.js)가 있고 로그인돼 있으면 → Supabase에 저장
 * - 아니면 → 이 브라우저(localStorage·IndexedDB)에만 저장
 *
 * 화면에서 쓰는 기록 모양 (날짜·시각은 모두 기기 시간 기준 문자열)
 *   점검표  { inspector, results: {항목id: 'ok'|'warn'|'bad'|'na'}, actions: {항목id: 조치사항}, savedAt: 'YYYY-MM-DDTHH:MM' }
 *   보존식  { id, date: 'YYYY-MM-DD', meal, menus, keeper, inTime: 'HH:MM', checks: {...}, disposedAt: 'YYYY-MM-DDTHH:MM' | '', disposer }
 *   보건증  { id, name, role, issued: 'YYYY-MM-DD', expires: 'YYYY-MM-DD', fileId, fileName, fileType }
 *   설정    { checklist: { hidden: [항목id], custom: [{ id, group, sub, text }] } }  ← 기관 전체에 같이 적용
 */
(() => {
'use strict';

const TABLE = { settings: 'hygiene_settings', checklist: 'hygiene_checklists', samples: 'preserved_samples', staff: 'health_certificates', menus: 'meal_menus' };
// 식단표는 식단·일지 화면이 쓰고, 위생관리는 읽기만 해요.
//   Supabase: meal_menus 테이블 (supabase/meal_menus.sql)
//   브라우저: localStorage 'onulhankki.menus' = { 'YYYY-MM-DD': { '경로식당 중식': ['잡곡밥', ...], ... } }
const MENU_KEY = 'onulhankki.menus';
const BUCKET = 'health-certificates';

const pad = n => String(n).padStart(2, '0');
const toLocal = iso => { if (!iso) return ''; const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const toIso = local => local ? new Date(local).toISOString() : null;
const uuid = () => {
  if (window.crypto?.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

/* ───────── 이 브라우저에만 저장 ───────── */
const local = (() => {
  const KEY = 'onulhankki.hygiene.';
  const get = (k, fallback) => { try { const v = localStorage.getItem(KEY + k); return v ? JSON.parse(v) : fallback; } catch { return fallback; } };
  const set = (k, v) => { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch (e) { throw new Error('local-save'); } };
  let idb;
  const open = () => idb || (idb = new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error('no-idb'));
    const r = indexedDB.open('onulhankki-hygiene', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const run = (mode, fn) => open().then(d => new Promise((res, rej) => {
    const tx = d.transaction('files', mode); const req = fn(tx.objectStore('files'));
    tx.oncomplete = () => res(req.result); tx.onerror = () => rej(tx.error);
  }));
  const upsert = (list, rec) => { const i = list.findIndex(x => x.id === rec.id); if (i < 0) list.push(rec); else list[i] = rec; return list; };

  return {
    mode: 'local',
    failMessage: '저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.',
    async load() {
      const checklist = get('checklist', null), samples = get('samples', null), staff = get('staff', null);
      return { checklist: checklist || {}, samples: samples || [], staff: staff || [], settings: get('settings', {}), empty: !checklist && !samples && !staff };
    },
    async saveSettings(key, value) { const all = get('settings', {}); all[key] = value; set('settings', all); },
    async seed(data) { set('checklist', data.checklist); set('samples', data.samples); set('staff', data.staff); },
    async saveChecklist(date, rec) { const all = get('checklist', {}); all[date] = rec; set('checklist', all); },
    async getMenu(date, program) {
      try { const all = JSON.parse(localStorage.getItem(MENU_KEY) || '{}'); return all[date]?.[program] || null; } catch { return null; }
    },
    // 예시 식단표: 식단표가 하나도 없을 때만 넣어요
    async seedMenus(menus) {
      try { if (!localStorage.getItem(MENU_KEY)) localStorage.setItem(MENU_KEY, JSON.stringify(menus)); } catch { /* 저장 못 해도 화면은 동작해요 */ }
    },
    async saveSample(rec) { set('samples', upsert(get('samples', []), rec)); },
    async saveStaff(rec) { set('staff', upsert(get('staff', []), rec)); },
    async deleteStaff(rec) {
      set('staff', get('staff', []).filter(x => x.id !== rec.id));
      if (rec.fileId) await this.deleteFile(rec.fileId).catch(() => {});
    },
    async putFile(file) { const id = 'f-' + uuid(); await run('readwrite', s => s.put(file, id)); return id; },
    async getFile(id) { return run('readonly', s => s.get(id)); },
    async deleteFile(id) { await run('readwrite', s => s.delete(id)); },
  };
})();

/* ───────── Supabase에 저장 ───────── */
function remote(sb) {
  const ok = ({ data, error }) => { if (error) throw error; return data; };

  const fromChecklist = r => ({ inspector: r.inspector || '', results: r.results || {}, actions: r.actions || {}, savedAt: toLocal(r.saved_at) });
  const fromSample = r => ({
    id: r.id, date: r.sample_date, meal: r.meal, menus: r.menus, keeper: r.keeper, inTime: (r.in_time || '').slice(0, 5),
    checks: r.checks || {}, disposedAt: toLocal(r.disposed_at), disposer: r.disposer || '',
  });
  const toSample = s => ({
    id: s.id, sample_date: s.date, meal: s.meal, menus: s.menus, keeper: s.keeper, in_time: s.inTime,
    checks: s.checks, disposed_at: toIso(s.disposedAt), disposer: s.disposer || null,
  });
  const fromStaff = r => ({
    id: r.id, name: r.name, role: r.role, issued: r.issued_on, expires: r.expires_on,
    fileId: r.file_path || '', fileName: r.file_name || '', fileType: r.file_type || '',
  });
  const toStaff = p => ({
    id: p.id, name: p.name, role: p.role, issued_on: p.issued, expires_on: p.expires,
    file_path: p.fileId || null, file_name: p.fileName || null, file_type: p.fileType || null,
  });

  return {
    mode: 'supabase',
    failMessage: '저장하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.',
    async load() {
      const [c, s, h, st] = await Promise.all([
        sb.from(TABLE.checklist).select('*').then(ok),
        sb.from(TABLE.samples).select('*').order('sample_date').order('in_time').then(ok),
        sb.from(TABLE.staff).select('*').then(ok),
        sb.from(TABLE.settings).select('key, value').then(ok),
      ]);
      const settings = {};
      st.forEach(r => { settings[r.key] = r.value; });
      const checklist = {};
      c.forEach(r => { checklist[r.check_date] = fromChecklist(r); });
      return { checklist, samples: s.map(fromSample), staff: h.map(fromStaff), settings, empty: false };
    },
    async saveSettings(key, value) {
      ok(await sb.from(TABLE.settings).upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' }));
    },
    async seed() { /* Supabase에는 예시 데이터를 넣지 않아요 */ },
    async seedMenus() { /* Supabase에는 예시 데이터를 넣지 않아요 */ },
    async getMenu(date, program) {
      const row = ok(await sb.from(TABLE.menus).select('items').eq('menu_date', date).eq('program', program).maybeSingle());
      return row?.items?.length ? row.items : null;
    },
    async saveChecklist(date, rec) {
      ok(await sb.from(TABLE.checklist).upsert({
        check_date: date, inspector: rec.inspector, results: rec.results, actions: rec.actions, saved_at: toIso(rec.savedAt),
      }, { onConflict: 'check_date' }));
    },
    async saveSample(rec) { ok(await sb.from(TABLE.samples).upsert(toSample(rec))); },
    async saveStaff(rec) { ok(await sb.from(TABLE.staff).upsert(toStaff(rec))); },
    async deleteStaff(rec) {
      ok(await sb.from(TABLE.staff).delete().eq('id', rec.id));
      if (rec.fileId) await this.deleteFile(rec.fileId).catch(() => {});
    },
    async putFile(file) {
      const ext = (file.name.match(/\.([A-Za-z0-9]{1,8})$/) || [, file.type === 'application/pdf' ? 'pdf' : 'jpg'])[1].toLowerCase();
      const path = `${uuid()}.${ext}`;
      ok(await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false }));
      return path;
    },
    async getFile(path) { return ok(await sb.storage.from(BUCKET).download(path)); },
    async deleteFile(path) { ok(await sb.storage.from(BUCKET).remove([path])); },
  };
}

/* ───────── 로그인 ─────────
 * config.js가 비어 있으면 로그인 없이 이 브라우저에만 저장해요.
 * config.js가 있으면 직원 명단(app_staff)에 있는 사람이 로그인해야 쓸 수 있어요.
 */
let client;
function getClient() {
  const cfg = window.ONUL_CONFIG?.supabase || {};
  if (!cfg.url || !cfg.anonKey) return null;
  if (!window.supabase?.createClient) throw new Error('no-library');   // 인터넷이 끊겨 라이브러리를 못 불러옴
  return client || (client = window.supabase.createClient(cfg.url, cfg.anonKey));
}
// 지금 로그인한 사람이 누구인지: signed-out | not-staff | staff
async function whoAmI(sb) {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return { status: 'signed-out' };
  const { data, error } = await sb.from('app_staff').select('name, role').eq('user_id', session.user.id).maybeSingle();
  if (error) throw error;
  return data ? { status: 'staff', user: { ...data, email: session.user.email } } : { status: 'not-staff', email: session.user.email };
}
const auth = {
  enabled: () => { const c = window.ONUL_CONFIG?.supabase || {}; return !!(c.url && c.anonKey); },
  async whoAmI() { const sb = getClient(); return sb ? whoAmI(sb) : { status: 'local' }; },
  async signIn(email, password) {
    const sb = getClient();
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return whoAmI(sb);
  },
  async signOut() { const sb = getClient(); if (sb) await sb.auth.signOut(); },
};

/* ───────── 어느 쪽에 저장할지 정하기 ─────────
 * mode: local (이 브라우저) | supabase | login (로그인 필요) | not-staff (명단에 없음) | offline (연결 안 됨)
 */
let chosen;
async function pick() {
  let sb;
  try { sb = getClient(); } catch { return { mode: 'offline' }; }
  if (!sb) return local;
  try {
    const me = await whoAmI(sb);
    if (me.status === 'signed-out') return { mode: 'login' };
    if (me.status === 'not-staff') return { mode: 'not-staff', email: me.email };
    return Object.assign(remote(sb), { user: me.user });
  } catch {
    return { mode: 'offline' };
  }
}

window.HygieneDB = {
  uuid,
  auth,
  ready: () => chosen || (chosen = pick()),
};
})();
