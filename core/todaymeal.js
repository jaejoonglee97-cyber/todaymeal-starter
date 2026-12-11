/* todaymeal.js — 오늘한끼 공통 뼈대: 기관(org) 설정을 등록하고 고르는 곳.
 *
 * 모든 화면은 기관마다 다른 값(기관 이름, 사업 목록, 재원, 보고 양식 …)을 코드에 직접 쓰지 않고
 * TodayMeal.org() 에서 꺼내 씁니다. 기관마다 orgs/<기관>.js 파일 하나만 만들면 됩니다.
 * 자세한 규칙은 MODULES.md 를 봅니다.
 *
 *   TodayMeal.registerOrg({ id: "default", name: "한끼노인복지관", programs: [...], modules: { attendance: {...} } });
 *   TodayMeal.registerOrg({ id: "b", extends: "default", name: "△△복지관", programs: [...] });
 *
 *   var org = TodayMeal.org();             // 지금 고른 기관 설정 (extends 를 모두 합친 결과)
 *   var cfg = TodayMeal.module("attendance");  // 그 기관의 화면별 기본값 (modules.attendance)
 *
 * 화면별 설정 (각 화면 담당자가 settings/<화면>.js 에서 등록 → 기관 설정 화면에 자동으로 나타남):
 *   TodayMeal.registerSettings({ key: "attendance", name: "출석·식수", cards: [{ title: "...", fields: [...] }] });
 *   TodayMeal.setting("attendance.closeTime")  // 실무자가 저장한 값 (없으면 기본값)
 *
 * 모드와 '오늘' (모든 화면이 같은 날짜를 보게 해요):
 *   TodayMeal.mode()        // "demo" 체험 · "trial" 우리 기관 시험 · "live" 기관 DB(Supabase) 연결
 *   TodayMeal.today()       // 오늘 Date. 주소의 ?date= → 체험이면 교육 기준일 → 실제 오늘
 *   TodayMeal.todayYmd()    // 위와 같은 날을 "YYYY-MM-DD" 로
 *   TodayMeal.baseToday()   // 주소의 ?date= 를 빼고 본 오늘 (예시 자료 만들 때, 「오늘로」 버튼)
 *   TodayMeal.now()         // 오늘 날짜 + 지금 시각 (기록 시각). 체험이면 시각도 오전 10:20으로 고정
 *   new Date() 로 오늘을 직접 구하지 않아요. 체험 중에는 날짜가 교육 기준일로 고정돼야 해요.
 *   TodayMeal.useExamples() // 예시 자료(가짜 이용자·식단·기록·직원 이름)를 넣어도 되는지. 체험일 때만 true
 *                           // 우리 기관 시험·기관 DB 연결에서는 빈 상태로 시작해요
 *
 * 운영 달력과 그날의 식사 종류 (기관 설정 → 운영 달력 · 사업):
 *   TodayMeal.calendar()                  // { holiday: { "2026-10-03": "개천절" }, special: { "2026-10-02": "노인의날 특식" } }
 *   TodayMeal.mealType("dining", "2026-10-03")  // "meal" 일반식 · "special" 특식 · "sub" 대체식 · "off" 급식 없음
 *   대체식은 따로 있는 사업이 아니라 그날의 식사 종류예요. 사업마다 대체식 요일(subDays)을 정하고,
 *   대체식 요일이 있는 사업은 공휴일·휴관일에도 대체식을 드려요. 대체식 요일이 없는 사업은 공휴일에도 운영 요일대로 나가요.
 *
 * 브라우저 저장소: 새 화면이 localStorage·sessionStorage·IndexedDB 에 저장하면
 *   아래 STORAGE 목록에 이름을 더해요. 「체험 처음으로 되돌리기」가 이 목록을 보고 지워요.
 */
(function (global) {
  "use strict";

  var registry = {};
  var ORG_KEY = "todaymeal.org";
  var SETTINGS_KEY = "todaymeal.settings.v1";
  var MODE_KEY = "todaymeal.mode";
  var RESET_PARAM = "todaymeal-reset";
  var DEMO_DATE = "2026-10-13";   // 교육 기준일 (화). 체험 모드의 '오늘'
  var DEMO_TIME = [10, 20];       // 체험 모드의 '지금' (오전 10:20). 언제 열어도 보존식 보관 상태 같은 숫자가 같아요
  var sections = [];

  // 화면들이 쓰는 브라우저 저장소. 끝이 * 이면 그 글자로 시작하는 이름 모두.
  var STORAGE = {
    local: [
      "todaymeal.mode", "todaymeal.org", "todaymeal.settings.v1", "todaymeal.session",   // 공통·기관 설정·예산 로그인
      "ohk-users-v1",                                   // 이용자 관리 (출석·식수도 이 명단을 읽어요)
      "todaymeal.attendance.*",                         // 출석·안부확인·식수 집계 기록
      "todaymeal.meal.*", "onulhankki.menus",           // 식단·입고·운영일지·인쇄
      "onulhankki.hygiene.*",                           // 위생관리·보존식
      "todaymeal.budget.*",                             // 예산·보고
      "todaymeal.delivery.*",                          // 배달 근무표
      "todaymeal.check"                                 // 준비 확인 (check.html 이 잠깐 썼다가 지워요)
    ],
    session: [
      "todaymeal.attendance.*",                         // 예전 출석 체험 기록 (지금은 localStorage 에 저장해요)
      "todaymeal.driverPin",                           // 배달원 화면
      "todaymeal.check"                                 // 준비 확인
    ],
    idb: ["todaymeal-meal", "onulhankki-hygiene", "onul-journal", "todaymeal-check"]   // 사진·파일 (식단·위생·기관 양식 일지) · 준비 확인
  };

  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function ymd(d) { return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }
  function parseYmd(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
    if (!m) return null;
    var d = new Date(+m[1], +m[2] - 1, +m[3]);
    return d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? d : null;
  }
  function liveConfigured() {
    var c = global.ONUL_CONFIG && global.ONUL_CONFIG.supabase;
    return !!(c && c.url && c.anonKey);
  }
  function matches(name, list) {
    return list.some(function (p) { return p.slice(-1) === "*" ? name.indexOf(p.slice(0, -1)) === 0 : name === p; });
  }
  function sweep(store, list) {
    var names = [];
    for (var i = 0; i < store.length; i++) names.push(store.key(i));
    names.forEach(function (k) { if (matches(k, list)) store.removeItem(k); });
  }
  function clearAll() {
    try { sweep(localStorage, STORAGE.local); } catch (e) { /* 저장소를 못 쓰는 창 */ }
    try { sweep(sessionStorage, STORAGE.session); } catch (e) { /* 저장소를 못 쓰는 창 */ }
    // 이 화면은 아직 IndexedDB 를 열지 않았어요. 지우기가 먼저 줄을 서서, 뒤에 여는 화면은 빈 저장소를 받아요.
    STORAGE.idb.forEach(function (name) {
      try { global.indexedDB && global.indexedDB.deleteDatabase(name); } catch (e) { /* 무시 */ }
    });
  }

  function isPlain(o) { return o !== null && typeof o === "object" && !Array.isArray(o); }

  // 객체는 깊게 합치고, 배열·값은 덮어씁니다. null 을 넣으면 그 항목을 지웁니다.
  function merge(base, over) {
    if (!isPlain(base) || !isPlain(over)) return over === undefined ? base : over;
    var out = {};
    Object.keys(base).forEach(function (k) { out[k] = base[k]; });
    Object.keys(over).forEach(function (k) {
      if (over[k] === null) delete out[k];
      else out[k] = merge(base[k], over[k]);
    });
    return out;
  }

  function resolve(id, seen) {
    var raw = registry[id];
    if (!raw) return null;
    seen = seen || {};
    if (seen[id]) throw new Error("기관 설정이 서로를 이어받고 있어요: " + id);
    seen[id] = true;
    var parent = raw["extends"] ? resolve(raw["extends"], seen) : null;
    return parent ? merge(parent, raw) : raw;
  }

  function query(name) {
    var m = new RegExp("[?&]" + name + "=([^&#]*)").exec(global.location ? global.location.search : "");
    return m ? decodeURIComponent(m[1]) : "";
  }

  // 기관 설정 화면에서 저장한 값 (지금 기관 것만). Supabase 를 쓰면 useSettings() 로 넣은 값이 먼저예요.
  var override = null;
  function saved() {
    if (override) return override;
    try {
      var s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
      return s && s.orgId === api.currentId() ? s : null;
    } catch (e) { return null; }
  }
  // 필드 목록에서 기본값 모으기
  function defaultsOf(def) {
    var out = {};
    (def.cards || []).forEach(function (c) {
      (c.fields || []).forEach(function (f) {
        if (f.key) out[f.key] = f["default"] !== undefined ? JSON.parse(JSON.stringify(f["default"])) : (f.type === "list" ? [] : f.type === "checkbox" ? false : "");
      });
    });
    return out;
  }

  // calendar()·mealType() 이 한 해를 돌며 여러 번 불려도 빠르게: 기관 설정이 바뀔 때만 다시 읽어요
  var snap = null;
  function snapshot() {
    var raw = "";
    try { raw = localStorage.getItem(SETTINGS_KEY) || ""; } catch (e) { /* 무시 */ }
    var id = api.currentId() + "|" + (override ? "db" : raw);
    if (snap && snap.id === id) return snap;
    var o = api.org() || {}, cal = { holiday: {}, special: {} }, programs = {};
    (o.calendar || []).forEach(function (c) { (c.kind === "special" ? cal.special : cal.holiday)[c.date] = c.name || (c.kind === "special" ? "특식" : "휴일"); });
    (o.programs || []).forEach(function (p) {
      var days = (p.days || []).map(Number);
      programs[p.key] = { days: days, subDays: (p.subDays || []).map(Number).filter(function (x) { return days.indexOf(x) < 0; }) };
    });
    snap = { id: id, cal: cal, programs: programs };
    return snap;
  }

  var api = {
    registerOrg: function (cfg) {
      if (!cfg || !cfg.id) throw new Error("기관 설정에는 id 가 꼭 있어야 해요.");
      registry[cfg.id] = cfg;
      snap = null;
    },
    // 고르는 순서: 주소의 ?org= → 이 브라우저에서 마지막으로 고른 기관 → <html data-org> → "default"
    currentId: function () {
      if (override && override.orgId && registry[override.orgId]) return override.orgId;
      var candidates = [query("org")];
      try { candidates.push(localStorage.getItem(ORG_KEY)); } catch (e) { /* 무시 */ }
      candidates.push(document.documentElement.getAttribute("data-org"), "default");
      for (var i = 0; i < candidates.length; i++) if (candidates[i] && registry[candidates[i]]) return candidates[i];
      return Object.keys(registry)[0];
    },
    setOrg: function (id) {
      if (!registry[id]) return;
      try { localStorage.setItem(ORG_KEY, id); } catch (e) { /* 무시 */ }
    },
    // 지금 기관 설정. 기관 설정 화면에서 저장한 기관명·지역·기관장·사업·재원·운영 달력이 있으면 기관 설정 파일 위에 덮어써요.
    // 사업(programs)·재원(funds)은 켜 둔 것만 돌려줘요: [{ key, name, capacity, days, subDays, price }]
    // 운영 달력(calendar): [{ date: "2026-10-03", kind: "holiday" | "special", name: "개천절" }]
    // 보고 주기(schedules): [{ name, cycle: "월"|"분기"|"반기"|"연", due: 마감일, remind: 며칠 전부터 알림 }] · fyStart 회계연도 시작 월
    org: function () {
      var o = resolve(api.currentId()), s = saved();
      if (!o) return o;
      var over = {};
      if (s && s.org) {
        if (s.org.name) over.name = s.org.name;
        if (s.org.gu) over.region = s.org.gu;
        if (s.org.head) over.head = s.org.head;
      }
      var pick = function (list) {
        return (list || []).filter(function (x) { return x.on !== false; }).map(function (x) {
          var out = { key: x.key, name: x.alias || x.name };
          ["capacity", "days", "subDays", "price"].forEach(function (k) { if (x[k] !== undefined) out[k] = x[k]; });
          return out;
        });
      };
      over.programs = pick(s && s.programs ? s.programs : o.programs);
      over.funds = pick(s && s.funds ? s.funds : o.funds);
      over.calendar = (s && Array.isArray(s.calendar) ? s.calendar : o.calendar || []).filter(function (c) { return c && parseYmd(c.date); });
      over.schedules = s && Array.isArray(s.schedules) ? s.schedules : o.schedules || [];
      over.fyStart = Number(s && s.org && s.org.fyStart) || o.fyStart || 1;
      return merge(o, over);
    },
    // 운영 달력을 날짜로 찾기 쉽게: { holiday: { 날짜: 이름 }, special: { 날짜: 이름 } }
    calendar: function () { return snapshot().cal; },
    // 그날의 식사 종류. key 는 사업(dining …), date 는 "YYYY-MM-DD" 또는 Date
    mealType: function (key, date) {
      var snap = snapshot(), p = snap.programs[key];
      var d = typeof date === "string" ? parseYmd(date) : date;
      if (!p || !d) return "off";
      var dow = (d.getDay() + 6) % 7, day = ymd(d);   // 기관 설정의 요일은 월=0 … 일=6
      var work = p.days.indexOf(dow) >= 0, sub = p.subDays.indexOf(dow) >= 0;
      if (p.subDays.length && snap.cal.holiday[day]) return work || sub ? "sub" : "off";
      if (work) return snap.cal.special[day] ? "special" : "meal";
      return sub ? "sub" : "off";
    },
    // 기관 설정 파일(orgs/*.js) 그대로 — 끈 사업(on: false)까지 모두 (기관 설정 화면의 기본값에 써요)
    orgFile: function () { return resolve(api.currentId()); },
    module: function (name) { var o = api.org(); return (o && o.modules && o.modules[name]) || {}; },
    // 화면에 기관 고르기 목록을 보일 때 씁니다. (기관이 하나뿐이면 숨겨도 됩니다)
    list: function () {
      return Object.keys(registry).map(function (id) { var o = resolve(id); return { id: id, name: o.name }; });
    },
    /* ===== 화면별 설정 =====
     * def: { key, name, desc, owner, order, cards: [{ title, help, fields: [필드...] }] }
     * 필드 종류는 MODULES.md 의 '기관 설정에 내 화면 설정 넣기'를 봅니다.
     */
    registerSettings: function (def) {
      if (!def || !def.key || !def.name) throw new Error("화면별 설정에는 key 와 name 이 꼭 있어야 해요.");
      sections = sections.filter(function (x) { return x.key !== def.key; });
      sections.push(def);
      sections.sort(function (a, b) { return (a.order || 100) - (b.order || 100); });
    },
    settingsSections: function () { return sections.slice(); },
    settingsDefaults: defaultsOf,
    settingsKey: SETTINGS_KEY,
    savedSettings: saved,
    // Supabase 등에서 읽어 온 기관 설정을 씀 (TodayMeal.db.loadSettings 결과)
    useSettings: function (obj) { override = obj; snap = null; },
    // "attendance.closeTime" → 저장한 값, 없으면 등록한 기본값
    setting: function (path) {
      var p = path.split("."), def = sections.filter(function (x) { return x.key === p[0]; })[0];
      var s = saved(), mod = merge(def ? defaultsOf(def) : {}, (s && s.modules && s.modules[p[0]]) || {});
      var v = mod;
      for (var i = 1; i < p.length; i++) v = v === undefined || v === null ? undefined : v[p[i]];
      return v;
    },
    merge: merge,
    // "{기관명} {연도}년" 같은 글에 값 채우기
    fill: function (text, vars) {
      return String(text).replace(/\{([^{}]+)\}/g, function (m, k) { return vars[k] !== undefined ? vars[k] : m; });
    },

    /* ===== 모드와 '오늘' ===== */
    // config.js 에 기관 DB가 들어 있으면 "live", 아니면 이 브라우저에서 고른 모드 (처음에는 체험)
    mode: function () {
      if (liveConfigured()) return "live";
      var m = null;
      try { m = localStorage.getItem(MODE_KEY); } catch (e) { /* 무시 */ }
      return m === "trial" ? "trial" : "demo";
    },
    demoDate: DEMO_DATE,
    baseToday: function () {
      if (api.mode() === "demo") return parseYmd(DEMO_DATE);
      var n = new Date();
      return new Date(n.getFullYear(), n.getMonth(), n.getDate());
    },
    today: function () { return parseYmd(query("date")) || api.baseToday(); },
    // 화면이 비어 있을 때 예시 자료로 채워도 되는지: 체험일 때만. 우리 기관 시험은 빈 상태로 시작해요
    useExamples: function () { return api.mode() === "demo"; },
    todayYmd: function () { return ymd(api.today()); },
    now: function () {
      var n = new Date(), t = api.today();
      if (api.mode() === "demo") t.setHours(DEMO_TIME[0], DEMO_TIME[1], 0, 0);
      else t.setHours(n.getHours(), n.getMinutes(), n.getSeconds(), 0);
      return t;
    },
    ymd: ymd,
    parseYmd: parseYmd,

    /* ===== 브라우저 저장소와 되돌리기 ===== */
    storage: STORAGE,
    // 이 브라우저의 기록을 모두 지우고 to 모드("demo" 체험 · "trial" 우리 기관 시험)로 이 화면을 다시 열어요.
    // 지우기는 다시 연 화면에서 다른 스크립트보다 먼저 해요. 그래야 닫히는 화면이 옛 기록을 다시 써 넣지 못해요.
    reset: function (to) {
      if (api.mode() === "live") throw new Error("기관 DB에 연결된 상태에서는 되돌릴 수 없어요.");
      var u = new URL(global.location.href);
      u.searchParams.set(RESET_PARAM, to === "trial" ? "trial" : "demo");
      global.location.replace(u.href);
    },
    justReset: ""   // 방금 되돌렸으면 "demo" 또는 "trial"
  };

  global.TodayMeal = api;

  // 「체험 처음으로 되돌리기」 뒤에 다시 열린 화면: 다른 화면 스크립트가 저장소를 읽기 전에 지워요.
  (function () {
    var to = query(RESET_PARAM);
    if ((to !== "demo" && to !== "trial") || liveConfigured()) return;
    clearAll();
    if (to === "trial") { try { localStorage.setItem(MODE_KEY, "trial"); } catch (e) { /* 무시 */ } }
    api.justReset = to;
    try {
      var u = new URL(global.location.href);
      u.searchParams.delete(RESET_PARAM);
      global.history.replaceState(null, "", u.pathname + u.search + u.hash);
    } catch (e) { /* 주소 정리는 못 해도 괜찮아요 */ }
  })();
})(window);
