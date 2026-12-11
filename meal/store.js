/* meal/store.js — 식단·조리·입고·운영일지 저장소 (MealStore)
 *
 * 화면은 이 파일의 MealStore 만 불러요. 저장 방식(지금은 이 브라우저)은 '저장 어댑터' 하나로 모았어요.
 * 공용 저장소(예: Supabase)가 정해지면 MealStore.useAdapter(새 어댑터) 만 바꾸면 되고, 화면 코드는 그대로예요.
 * 테이블 설계는 docs/meal-backend.md 와 supabase/meal.sql 을 봐요.
 *
 *   MealStore.load().then(function () {
 *     MealStore.getMenu("dining", "2026-10-15", "lunch");      // 읽기는 바로 (메모리)
 *     MealStore.setMenu("dining", "2026-10-15", "lunch", rec);  // 쓰기는 메모리 + 저장소 (Promise)
 *   });
 *
 * 기록 모양 (날짜는 'YYYY-MM-DD', 시각은 'YYYY-MM-DDTHH:MM', 사업은 영문 약속어 dining·paiddining·sidedish …)
 *   식단       menus[사업][날짜][끼니]   = { items: ["잡곡밥", …], kcal: 650, winter: ["동절기 특식", …], updatedAt }
 *              끼니: "breakfast" 조식 · "lunch" 중식 · "dinner" 석식 · "sub" 대체식 (대체식 요일이 있는 사업만)
 *   조리계획서 recipes[id]               = { id, name, key, ingredients: [{ name, amount, unit }], steps, note, updatedAt }
 *              amount 는 1인량 (unit: g, ml, 개 …). key 는 메뉴 이름을 맞춰 보는 값 (MealStore.key(name))
 *   조리 계획  plans[사업][날짜]         = { servings: 230, checks: { "고○○": "2026-10-15T09:10" } }
 *   운영일지   logs[사업][날짜]          = { 일지 양식마다 다른 칸 … , savedAt }  (daily-log.js 참고)
 *   행사       events[]                  = { id, kind: "hygiene"|"meeting"|"survey", date, title, people, score, summary }
 *   교육 이수  education[연도][이름]     = { A: { date, hours, place }, B: { date, hours, place } }
 *   검수       inspections[]             = { id, date, program, vendor, inspector, fileName, items: [검수 품목 …], savedAt }
 *              검수 품목 = { name, spec, qty, unit, price, amount, origin, mfgDate, expDate, temp, storage: "chilled"|"meat"(냉장 생선·육류)|"frozen"|"room"|"",
 *                            status: "ok" 적합 | "warn" 확인 필요 | "bad" 부적합, note, needsDate }
 *   품목 기록  items[key]                = { name, needsDate, lastMfg, lastExp, lastDate, count, storage }
 *   사진       photos[]                  = { id, kind: "receiving"|"log", program, date, name, blobId, width, height, at, note }
 *              사진 파일은 IndexedDB 에 따로 둬요 (MealStore.photoUrl(id) 로 꺼내요)
 */
(function (global) {
  "use strict";

  var VERSION = "v1";
  var EMPTY = {
    menus: {}, recipes: {}, plans: {}, logs: {}, events: [], education: {},
    inspections: [], items: {}, photos: [], meta: {}
  };
  var DOMAINS = Object.keys(EMPTY);
  // 위생관리(보존식 기록표)가 읽는 식단 사본: { 'YYYY-MM-DD': { '경로식당 중식': [메뉴…] } }
  var SHARED_MENU_KEY = "onulhankki.menus";
  var MEAL_NAMES = { breakfast: "조식", lunch: "중식", dinner: "석식", sub: "대체식" };

  var cache = null;
  var loading = null;
  var listeners = [];
  var urlCache = {};

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function orgId() {
    try { return (global.TodayMeal && TodayMeal.currentId && TodayMeal.currentId()) || "default"; } catch (e) { return "default"; }
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function nowStamp() {
    var d = global.TodayMeal ? TodayMeal.now() : new Date();   // 체험 중이면 교육 기준일 + 지금 시각
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }
  function uid(prefix) {
    var r = "";
    if (global.crypto && crypto.getRandomValues) {
      var b = crypto.getRandomValues(new Uint8Array(8));
      for (var i = 0; i < b.length; i++) r += (b[i] < 16 ? "0" : "") + b[i].toString(16);
    } else r = Math.random().toString(16).slice(2) + Date.now().toString(16);
    return (prefix || "id") + "-" + r;
  }

  /* ───────── 저장 어댑터: 이 브라우저 (localStorage + IndexedDB) ───────── */
  function storageKey(domain) { return "todaymeal.meal." + VERSION + "." + orgId() + "." + domain; }

  var localAdapter = (function () {
    var idb = null;
    function openDb() {
      if (idb) return idb;
      idb = new Promise(function (res, rej) {
        if (!global.indexedDB) { rej(new Error("이 브라우저는 사진을 저장할 수 없어요.")); return; }
        var r = indexedDB.open("todaymeal-meal", 1);
        r.onupgradeneeded = function () { r.result.createObjectStore("blobs"); };
        r.onsuccess = function () { res(r.result); };
        r.onerror = function () { rej(r.error); };
      });
      return idb;
    }
    function run(mode, fn) {
      return openDb().then(function (db) {
        return new Promise(function (res, rej) {
          var tx = db.transaction("blobs", mode), req = fn(tx.objectStore("blobs"));
          tx.oncomplete = function () { res(req && req.result); };
          tx.onerror = function () { rej(tx.error); };
          tx.onabort = function () { rej(tx.error || new Error("저장하지 못했어요.")); };
        });
      });
    }
    return {
      name: "local",
      loadAll: function () {
        var out = {};
        DOMAINS.forEach(function (d) {
          var v = null;
          try { v = JSON.parse(localStorage.getItem(storageKey(d)) || "null"); } catch (e) { v = null; }
          out[d] = v === null ? clone(EMPTY[d]) : v;
        });
        return Promise.resolve(out);
      },
      loadOne: function (domain) {
        var v = null;
        try { v = JSON.parse(localStorage.getItem(storageKey(domain)) || "null"); } catch (e) { v = null; }
        return Promise.resolve(v === null ? clone(EMPTY[domain]) : v);
      },
      save: function (domain, value) {
        try {
          localStorage.setItem(storageKey(domain), JSON.stringify(value));
          return Promise.resolve();
        } catch (e) {
          return Promise.reject(new Error("저장 공간이 모자라서 저장하지 못했어요. 오래된 사진을 지워 주세요."));
        }
      },
      putBlob: function (id, blob) { return run("readwrite", function (s) { return s.put(blob, id); }); },
      getBlob: function (id) { return run("readonly", function (s) { return s.get(id); }); },
      deleteBlob: function (id) { return run("readwrite", function (s) { return s.delete(id); }); },
      // 다른 탭(예: 조리실 화면)에서 바뀐 내용을 알려 줘요
      watch: function (onChange) {
        global.addEventListener("storage", function (e) {
          if (!e.key) return;
          var prefix = "todaymeal.meal." + VERSION + "." + orgId() + ".";
          if (e.key.indexOf(prefix) === 0) onChange(e.key.slice(prefix.length));
        });
      }
    };
  })();

  var adapter = localAdapter;

  function emit(domain, source) {
    listeners.slice().forEach(function (fn) { try { fn(domain, source); } catch (e) { /* 화면 쪽 오류는 무시 */ } });
  }
  function need() { if (!cache) throw new Error("MealStore.load() 를 먼저 불러 주세요."); }
  function persist(domain) {
    need();
    return adapter.save(domain, cache[domain]).then(function () { emit(domain, "local"); });
  }

  function mirrorMenus() {
    // 위생관리 화면(보존식 기록표)이 같은 식단을 읽을 수 있게 사본을 남겨요. 실패해도 괜찮아요.
    try {
      var names = {};
      ((global.TodayMeal && TodayMeal.org() && TodayMeal.org().programs) || []).forEach(function (p) { names[p.key] = p.name; });
      var out = {};
      Object.keys(cache.menus).forEach(function (prog) {
        Object.keys(cache.menus[prog]).forEach(function (date) {
          Object.keys(cache.menus[prog][date]).forEach(function (meal) {
            var rec = cache.menus[prog][date][meal];
            if (!rec || !rec.items || !rec.items.filter(Boolean).length) return;
            var label = (names[prog] || prog) + (meal === "lunch" && prog !== "dining" && prog !== "paiddining" ? "" : " " + (MEAL_NAMES[meal] || meal));
            (out[date] = out[date] || {})[label] = rec.items.filter(Boolean);
          });
        });
      });
      localStorage.setItem(SHARED_MENU_KEY, JSON.stringify(out));
    } catch (e) { /* 무시 */ }
  }

  function normKey(name) {
    return String(name || "").replace(/\([^)]*\)/g, "").replace(/[\s·.,/]+/g, "").toLowerCase();
  }

  var api = {
    VERSION: VERSION,
    MEALS: [["breakfast", "조식"], ["lunch", "중식"], ["dinner", "석식"]],
    MEAL_NAMES: MEAL_NAMES,
    uid: uid,
    now: nowStamp,
    key: normKey,

    /* ───── 시작 ───── */
    load: function () {
      if (cache) return Promise.resolve(api);
      if (loading) return loading;
      loading = adapter.loadAll().then(function (all) {
        cache = {};
        DOMAINS.forEach(function (d) { cache[d] = all[d] !== undefined && all[d] !== null ? all[d] : clone(EMPTY[d]); });
        if (adapter.watch) adapter.watch(function (domain) {
          if (DOMAINS.indexOf(domain) < 0 || !adapter.loadOne) return;
          adapter.loadOne(domain).then(function (v) { cache[domain] = v; emit(domain, "remote"); });
        });
        return api;
      });
      return loading;
    },
    // 저장 방식 바꾸기 (공용 저장소가 정해지면). 어댑터 모양은 localAdapter 와 같아요.
    useAdapter: function (a) { adapter = a; cache = null; loading = null; },
    adapterName: function () { return adapter.name; },
    // 바뀐 내용 듣기: fn(domain, "local"|"remote")
    on: function (fn) { listeners.push(fn); return function () { listeners = listeners.filter(function (x) { return x !== fn; }); }; },
    // 통째로 읽기·쓰기 (고급). 가능하면 아래 함수를 써요.
    data: function (domain) { need(); return cache[domain]; },
    save: function (domain) { return persist(domain); },
    isEmpty: function () {
      need();
      return !cache.meta.seeded && !Object.keys(cache.menus).length && !Object.keys(cache.logs).length && !Object.keys(cache.recipes).length;
    },

    /* ───── 식단 ───── */
    getMenu: function (program, date, meal) {
      need();
      var p = cache.menus[program], d = p && p[date];
      return (d && d[meal || "lunch"]) || null;
    },
    setMenu: function (program, date, meal, rec) {
      need();
      var p = cache.menus[program] = cache.menus[program] || {};
      var d = p[date] = p[date] || {};
      var items = (rec && rec.items || []).map(function (x) { return String(x || "").trim(); });
      while (items.length && !items[items.length - 1]) items.pop();
      var winter = (rec && rec.winter || []).map(function (x) { return String(x || "").trim(); }).filter(Boolean);
      if (!items.length && !winter.length && !(rec && rec.kcal)) delete d[meal || "lunch"];
      else d[meal || "lunch"] = { items: items, kcal: rec.kcal === "" || rec.kcal === undefined ? null : rec.kcal, winter: winter, updatedAt: nowStamp() };
      if (!Object.keys(d).length) delete p[date];
      mirrorMenus();
      return persist("menus");
    },
    // from~to 사이 그 사업의 식단: [{ date, meal, rec }]
    menuRange: function (program, from, to) {
      need();
      var p = cache.menus[program] || {}, out = [];
      Object.keys(p).sort().forEach(function (date) {
        if (date < from || date > to) return;
        Object.keys(p[date]).forEach(function (meal) { out.push({ date: date, meal: meal, rec: p[date][meal] }); });
      });
      return out;
    },

    /* ───── 조리계획서 (메뉴별 재료·1인량·조리방법) ───── */
    recipes: function () {
      need();
      return Object.keys(cache.recipes).map(function (id) { return cache.recipes[id]; })
        .sort(function (a, b) { return a.name.localeCompare(b.name, "ko"); });
    },
    getRecipe: function (id) { need(); return cache.recipes[id] || null; },
    // 메뉴 이름으로 찾기: 띄어쓰기·괄호를 빼고 맞춰 봐요
    findRecipe: function (name) {
      need();
      var k = normKey(name);
      if (!k) return null;
      for (var id in cache.recipes) if (cache.recipes[id].key === k) return cache.recipes[id];
      return null;
    },
    putRecipe: function (rec) {
      need();
      var r = clone(rec);
      r.name = String(r.name || "").trim();
      if (!r.name) return Promise.reject(new Error("메뉴 이름을 적어 주세요."));
      r.key = normKey(r.name);
      var same = api.findRecipe(r.name);
      if (!r.id) r.id = same ? same.id : uid("rcp");
      else if (same && same.id !== r.id) return Promise.reject(new Error("‘" + same.name + "’ 조리계획서가 이미 있어요."));
      r.ingredients = (r.ingredients || []).filter(function (g) { return g && String(g.name || "").trim(); });
      r.updatedAt = nowStamp();
      cache.recipes[r.id] = r;
      return persist("recipes").then(function () { return r; });
    },
    removeRecipe: function (id) { need(); delete cache.recipes[id]; return persist("recipes"); },

    /* ───── 그날 조리 계획 (총 계획 인원, 조리 인력 확인) ───── */
    getPlan: function (program, date) {
      need();
      var p = cache.plans[program];
      return (p && p[date]) || null;
    },
    setPlan: function (program, date, rec) {
      need();
      var p = cache.plans[program] = cache.plans[program] || {};
      p[date] = clone(rec);
      return persist("plans");
    },
    // 조리 인력이 '확인했어요'를 누르면 기록해요
    checkPlan: function (program, date, staffName) {
      need();
      var p = cache.plans[program] = cache.plans[program] || {};
      var rec = p[date] = p[date] || { servings: null, checks: {} };
      rec.checks = rec.checks || {};
      rec.checks[staffName] = nowStamp();
      return persist("plans");
    },

    /* ───── 운영일지 ───── */
    getLog: function (program, date) { need(); var p = cache.logs[program]; return (p && p[date]) || null; },
    setLog: function (program, date, rec) {
      need();
      var p = cache.logs[program] = cache.logs[program] || {};
      var r = clone(rec); r.savedAt = nowStamp();
      p[date] = r;
      return persist("logs");
    },
    removeLog: function (program, date) { need(); if (cache.logs[program]) delete cache.logs[program][date]; return persist("logs"); },
    // { 날짜: 일지 } (from~to 를 주면 그 사이만)
    logs: function (program, from, to) {
      need();
      var p = cache.logs[program] || {}, out = {};
      Object.keys(p).forEach(function (d) { if ((!from || d >= from) && (!to || d <= to)) out[d] = p[d]; });
      return out;
    },
    // 그 날짜 바로 전의 일지: { date, rec } 또는 null
    prevLog: function (program, date) {
      need();
      var p = cache.logs[program] || {}, best = null;
      Object.keys(p).forEach(function (d) { if (d < date && (!best || d > best)) best = d; });
      return best ? { date: best, rec: p[best] } : null;
    },

    /* ───── 위생교육·운영회의·만족도 조사 ───── */
    events: function (kind, from, to) {
      need();
      return cache.events.filter(function (e) {
        return (!kind || e.kind === kind) && (!from || e.date >= from) && (!to || e.date <= to);
      }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    },
    putEvent: function (rec) {
      need();
      var r = clone(rec); if (!r.id) r.id = uid("evt");
      var i = cache.events.findIndex(function (x) { return x.id === r.id; });
      if (i < 0) cache.events.push(r); else cache.events[i] = r;
      return persist("events").then(function () { return r; });
    },
    removeEvent: function (id) {
      need();
      cache.events = cache.events.filter(function (x) { return x.id !== id; });
      return persist("events");
    },

    /* ───── 조리 인력 교육 이수 (연도별) ───── */
    education: function (year) { need(); return cache.education[String(year)] || {}; },
    setEducation: function (year, rec) { need(); cache.education[String(year)] = clone(rec); return persist("education"); },

    /* ───── 입고 검수 ───── */
    inspections: function () {
      need();
      return cache.inspections.slice().sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
    },
    getInspection: function (id) { need(); return cache.inspections.filter(function (x) { return x.id === id; })[0] || null; },
    putInspection: function (rec) {
      need();
      var r = clone(rec); if (!r.id) r.id = uid("ins");
      r.savedAt = nowStamp();
      var i = cache.inspections.findIndex(function (x) { return x.id === r.id; });
      if (i < 0) cache.inspections.push(r); else cache.inspections[i] = r;
      // 품목 기록: 제조일자·소비기한을 적은 적이 있는 품목은 다음 검수에서 '날짜 확인 필요'로 강조해요
      (r.items || []).forEach(function (it) {
        var k = normKey(it.name);
        if (!k) return;
        var m = cache.items[k] = cache.items[k] || { name: it.name, needsDate: false, count: 0 };
        m.name = it.name;
        m.count = (m.count || 0) + 1;
        if (it.mfgDate || it.expDate || it.needsDate) m.needsDate = true;
        if (it.mfgDate) m.lastMfg = it.mfgDate;
        if (it.expDate) m.lastExp = it.expDate;
        if (it.storage) m.storage = it.storage;   // 보관 방법(냉장·냉동·실온)은 다음 검수에서 먼저 골라 둬요
        m.lastDate = r.date;
      });
      return Promise.all([persist("inspections"), persist("items")]).then(function () { return r; });
    },
    removeInspection: function (id) {
      need();
      cache.inspections = cache.inspections.filter(function (x) { return x.id !== id; });
      return persist("inspections");
    },
    itemMeta: function (name) { need(); return cache.items[normKey(name)] || null; },
    setItemMeta: function (name, patch) {
      need();
      var k = normKey(name); if (!k) return Promise.resolve();
      var m = cache.items[k] = cache.items[k] || { name: name, needsDate: false, count: 0 };
      Object.keys(patch).forEach(function (x) { m[x] = patch[x]; });
      return persist("items");
    },

    /* ───── 사진 (입고 물품·급식 사진) ───── */
    photos: function (filter) {
      need();
      var f = filter || {};
      return cache.photos.filter(function (p) {
        return (!f.kind || p.kind === f.kind) && (!f.program || p.program === f.program) &&
          (!f.date || p.date === f.date) && (!f.from || p.date >= f.from) && (!f.to || p.date <= f.to);
      }).sort(function (a, b) { return a.at < b.at ? -1 : a.at > b.at ? 1 : 0; });
    },
    // blob: 줄인 사진 (MealUI.resizeImage 결과), meta: { kind, program, date, name, width, height, note }
    addPhoto: function (blob, meta) {
      need();
      var rec = clone(meta || {});
      rec.id = uid("pho"); rec.blobId = uid("blob"); rec.at = nowStamp();
      return adapter.putBlob(rec.blobId, blob).then(function () {
        cache.photos.push(rec);
        return persist("photos").then(function () { return rec; });
      });
    },
    updatePhoto: function (id, patch) {
      need();
      var p = cache.photos.filter(function (x) { return x.id === id; })[0];
      if (!p) return Promise.resolve(null);
      Object.keys(patch).forEach(function (k) { if (k !== "id" && k !== "blobId") p[k] = patch[k]; });
      return persist("photos").then(function () { return p; });
    },
    removePhoto: function (id) {
      need();
      var p = cache.photos.filter(function (x) { return x.id === id; })[0];
      if (!p) return Promise.resolve();
      cache.photos = cache.photos.filter(function (x) { return x.id !== id; });
      if (urlCache[p.blobId]) { URL.revokeObjectURL(urlCache[p.blobId]); delete urlCache[p.blobId]; }
      return persist("photos").then(function () { return adapter.deleteBlob(p.blobId).catch(function () {}); });
    },
    // 사진 주소 (img src 에 넣어요). 없으면 "" 이에요.
    photoUrl: function (id) {
      need();
      var p = cache.photos.filter(function (x) { return x.id === id; })[0];
      if (!p) return Promise.resolve("");
      if (urlCache[p.blobId]) return Promise.resolve(urlCache[p.blobId]);
      return adapter.getBlob(p.blobId).then(function (b) {
        if (!b) return "";
        urlCache[p.blobId] = URL.createObjectURL(b);
        return urlCache[p.blobId];
      }).catch(function () { return ""; });
    },

    /* ───── 예시 데이터 표시 ───── */
    markSeeded: function () { need(); cache.meta.seeded = true; cache.meta.seededAt = nowStamp(); return persist("meta"); },
    // 이 기관의 식단·일지 기록을 모두 지워요 (예시 데이터 다시 넣기 등)
    resetAll: function () {
      need();
      var blobs = cache.photos.map(function (p) { return p.blobId; });
      DOMAINS.forEach(function (d) { cache[d] = clone(EMPTY[d]); });
      return Promise.all(DOMAINS.map(function (d) { return adapter.save(d, cache[d]); }))
        .then(function () { return Promise.all(blobs.map(function (b) { return adapter.deleteBlob(b).catch(function () {}); })); })
        .then(function () { emit("*", "local"); });
    }
  };

  global.MealStore = api;
})(window);
