/* todaymeal.js — 오늘한끼 공통 뼈대: 기관(org) 설정을 등록하고 고르는 곳.
 *
 * 모든 화면은 기관마다 다른 값(기관 이름, 사업 목록, 재원, 보고 양식 …)을 코드에 직접 쓰지 않고
 * TodayMeal.org() 에서 꺼내 씁니다. 기관마다 orgs/<기관>.js 파일 하나만 만들면 됩니다.
 * 자세한 규칙은 MODULES.md 를 봅니다.
 *
 *   TodayMeal.registerOrg({ id: "default", name: "○○노인복지관", programs: [...], modules: { budget: {...} } });
 *   TodayMeal.registerOrg({ id: "b", extends: "default", name: "△△복지관", modules: { budget: { forms: { district: {...} } } } });
 *
 *   var org = TodayMeal.org();             // 지금 고른 기관 설정 (extends 를 모두 합친 결과)
 *   var cfg = TodayMeal.module("budget");  // 그 기관의 예산·보고 모듈 설정
 */
(function (global) {
  "use strict";

  var registry = {};
  var ORG_KEY = "todaymeal.org";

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

  var api = {
    registerOrg: function (cfg) {
      if (!cfg || !cfg.id) throw new Error("기관 설정에는 id 가 꼭 있어야 해요.");
      registry[cfg.id] = cfg;
    },
    // 고르는 순서: 주소의 ?org= → 이 브라우저에서 마지막으로 고른 기관 → <html data-org> → "default"
    currentId: function () {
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
    org: function () { return resolve(api.currentId()); },
    module: function (name) { var o = api.org(); return (o && o.modules && o.modules[name]) || {}; },
    // 화면에 기관 고르기 목록을 보일 때 씁니다. (기관이 하나뿐이면 숨겨도 됩니다)
    list: function () {
      return Object.keys(registry).map(function (id) { var o = resolve(id); return { id: id, name: o.name }; });
    },
    merge: merge,
    // "{기관명} {연도}년" 같은 글에 값 채우기
    fill: function (text, vars) {
      return String(text).replace(/\{([^{}]+)\}/g, function (m, k) { return vars[k] !== undefined ? vars[k] : m; });
    }
  };

  global.TodayMeal = api;
})(window);
