/* todaymeal.js — 오늘한끼 공통 뼈대: 기관(org) 설정을 등록하고 고르는 곳.
 *
 * 모든 화면은 기관마다 다른 값(기관 이름, 사업 목록, 재원, 보고 양식 …)을 코드에 직접 쓰지 않고
 * TodayMeal.org() 에서 꺼내 씁니다. 기관마다 orgs/<기관>.js 파일 하나만 만들면 됩니다.
 * 자세한 규칙은 MODULES.md 를 봅니다.
 *
 *   TodayMeal.registerOrg({ id: "default", name: "○○노인복지관", programs: [...], modules: { attendance: {...} } });
 *   TodayMeal.registerOrg({ id: "b", extends: "default", name: "△△복지관", programs: [...] });
 *
 *   var org = TodayMeal.org();             // 지금 고른 기관 설정 (extends 를 모두 합친 결과)
 *   var cfg = TodayMeal.module("attendance");  // 그 기관의 화면별 기본값 (modules.attendance)
 *
 * 화면별 설정 (각 화면 담당자가 settings/<화면>.js 에서 등록 → 기관 설정 화면에 자동으로 나타남):
 *   TodayMeal.registerSettings({ key: "attendance", name: "출석·식수", cards: [{ title: "...", fields: [...] }] });
 *   TodayMeal.setting("attendance.closeTime")  // 실무자가 저장한 값 (없으면 기본값)
 */
(function (global) {
  "use strict";

  var registry = {};
  var ORG_KEY = "todaymeal.org";
  var SETTINGS_KEY = "todaymeal.settings.v1";
  var sections = [];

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

  var api = {
    registerOrg: function (cfg) {
      if (!cfg || !cfg.id) throw new Error("기관 설정에는 id 가 꼭 있어야 해요.");
      registry[cfg.id] = cfg;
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
    // 기관 설정 화면에서 저장한 기관명·사업·재원이 있으면 기관 설정 파일 위에 덮어써요.
    org: function () {
      var o = resolve(api.currentId()), s = saved();
      if (!o || !s) return o;
      var over = {};
      if (s.org && s.org.name) over.name = s.org.name;
      var pick = function (list) {
        return list.filter(function (x) { return x.on; }).map(function (x) { return { key: x.key, name: x.alias || x.name }; });
      };
      if (s.programs) over.programs = pick(s.programs);
      if (s.funds) over.funds = pick(s.funds);
      return merge(o, over);
    },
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
    useSettings: function (obj) { override = obj; },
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
    }
  };

  global.TodayMeal = api;
})(window);
