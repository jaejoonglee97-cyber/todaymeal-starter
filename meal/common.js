/* meal/common.js — 식단·일지 화면들이 함께 쓰는 도구 (MealUI)
 *
 *   MealUI.boot("menu", function () { ... });   // 저장소 읽기 → (처음이면 예시 데이터) → 상단 메뉴 그리기 → 화면 시작
 *   MealUI.programs()          // 켜 둔 사업만: [{ key, name, capacity, days, price }]  (끈 사업은 어디에도 안 나와요)
 *   MealUI.today()             // 오늘 'YYYY-MM-DD' (주소에 ?date=2026-10-15 를 붙이면 그날로 바꿔 볼 수 있어요)
 *   MealUI.setting("meals.slots")  // 기관 설정 값 (TodayMeal.setting 과 같아요)
 *
 * 화면 구역(area): "menu" 식단 작성 · "plan" 조리계획서 · "receiving" 입고·검수 · "log" 운영일지 · "print" 인쇄
 */
(function (global) {
  "use strict";

  var WEEK = ["월", "화", "수", "목", "금", "토", "일"];       // 기관 설정과 같은 순서 (월=0 … 일=6)
  var WEEK_FULL = ["월요일", "화요일", "수요일", "목요일", "금요일", "토요일", "일요일"];
  var TEMPLATE_BY_KEY = { dining: "free", paiddining: "paid", sidedish: "sidedish" };

  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function h(s) {
    return String(s === undefined || s === null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }

  /* ───────── 날짜 ('YYYY-MM-DD' 글자로 다뤄요) ───────── */
  function ymd(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function parse(s) { var p = String(s).split("-").map(Number); return new Date(p[0], p[1] - 1, p[2] || 1); }
  function isDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) && !isNaN(parse(s).getTime()); }
  function addDays(s, n) { var d = parse(s); d.setDate(d.getDate() + n); return ymd(d); }
  function addMonths(s, n) {
    var d = parse(s), day = d.getDate();
    var t = new Date(d.getFullYear(), d.getMonth() + n, 1);
    var last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
    t.setDate(Math.min(day, last));
    return ymd(t);
  }
  function dow(s) { return (parse(s).getDay() + 6) % 7; }          // 월=0 … 일=6
  function weekStart(s) { return addDays(s, -dow(s)); }             // 그 주 월요일
  function diffDays(a, b) { return Math.round((parse(a) - parse(b)) / 86400000); } // a - b (일)
  function weekOfMonth(s) { return Math.floor((parse(s).getDate() - 1) / 7) + 1; } // 1~5 (그 달 몇 번째 같은 요일)
  var date = {
    ymd: ymd, parse: parse, isDate: isDate, addDays: addDays, addMonths: addMonths, dow: dow,
    weekStart: weekStart, diffDays: diffDays, weekOfMonth: weekOfMonth,
    // 주(월요일)의 운영 요일 날짜들
    weekDates: function (monday, days) {
      var list = days && days.length ? days.slice().sort() : [0, 1, 2, 3, 4];
      return list.map(function (i) { return addDays(monday, Number(i)); });
    },
    md: function (s) { var d = parse(s); return (d.getMonth() + 1) + "월 " + d.getDate() + "일"; },
    mdw: function (s) { var d = parse(s); return (d.getMonth() + 1) + "월 " + d.getDate() + "일(" + WEEK[dow(s)] + ")"; },
    full: function (s) { var d = parse(s); return d.getFullYear() + "년 " + (d.getMonth() + 1) + "월 " + d.getDate() + "일 " + WEEK_FULL[dow(s)]; },
    dot: function (s) { var d = parse(s); return String(d.getFullYear()).slice(2) + "." + pad(d.getMonth() + 1) + "." + pad(d.getDate()); },
    slash: function (s) { var d = parse(s); return (d.getMonth() + 1) + "/" + d.getDate(); },
    weekday: function (s) { return WEEK[dow(s)]; },
    WEEK: WEEK
  };

  function query(name) {
    var m = new RegExp("[?&]" + name + "=([^&#]*)").exec(global.location.search);
    return m ? decodeURIComponent(m[1]) : "";
  }
  // 주소 글자 바꾸기 (새로고침 없이). 값이 "" 나 null 이면 빼요.
  function setQuery(params) {
    var u = new URL(global.location.href);
    Object.keys(params).forEach(function (k) {
      if (params[k] === "" || params[k] === null || params[k] === undefined) u.searchParams.delete(k);
      else u.searchParams.set(k, params[k]);
    });
    global.history.replaceState(null, "", u.pathname + u.search + u.hash);
  }

  function today() {
    var q = query("date");
    return isDate(q) ? q : ymd(TodayMeal.baseToday());   // 체험 중이면 교육 기준일
  }

  /* ───────── 기관 설정 읽기 ───────── */
  function setting(path) { return global.TodayMeal ? TodayMeal.setting(path) : undefined; }
  function saved() { try { return TodayMeal.savedSettings(); } catch (e) { return null; } }

  // 켜 둔 사업만 (기관 설정에서 끈 사업은 모든 화면·인쇄에서 빠져요)
  function programs() {
    var org = (global.TodayMeal && TodayMeal.org()) || { programs: [] };
    var s = saved(), extra = {};
    if (s && s.programs) s.programs.forEach(function (p) { extra[p.key] = p; });
    return (org.programs || []).filter(function (p) { return !extra[p.key] || extra[p.key].on !== false; }).map(function (p) {
      var x = extra[p.key] || p;
      return {
        key: p.key,
        name: p.name,
        capacity: Number(x.capacity) || 0,
        days: Array.isArray(x.days) && x.days.length ? x.days.map(Number) : [0, 1, 2, 3, 4],
        subDays: Array.isArray(x.subDays) ? x.subDays.map(Number) : [],
        price: Number(x.price) || 0
      };
    });
  }
  function program(key) { return programs().filter(function (p) { return p.key === key; })[0] || null; }
  function programName(key) { var p = program(key); return p ? p.name : key; }
  // 고른 사업 (주소의 ?program= → 켜 둔 첫 사업)
  function pickProgram(preferred) {
    var list = programs(), q = query("program");
    var want = [q, preferred].filter(Boolean);
    for (var i = 0; i < want.length; i++) if (list.some(function (p) { return p.key === want[i]; })) return want[i];
    return list.length ? list[0].key : "";
  }
  // 이 사업의 운영일지 양식: "free" | "paid" | "sidedish" | "basic"
  function template(key) {
    var rows = setting("dailylog.templates") || [];
    for (var i = 0; i < rows.length; i++) if (rows[i] && rows[i].program === key && rows[i].template) return rows[i].template;
    return TEMPLATE_BY_KEY[key] || "basic";
  }
  // 운영하는 끼니: [["lunch", "중식"], …]. 사업(key)을 주면 그 사업에 대체식 요일이 있을 때 대체식도 더해요.
  // 대체식은 따로 있는 사업이 아니라 그날의 식사 종류예요. 대체식을 나눠 드리는 날 식단에 적어요.
  function meals(key) {
    var out = MealStore.MEALS.filter(function (m) { return setting("meals." + m[0]) === true; });
    if (!out.length) out = [["lunch", "중식"]];
    var p = key ? program(key) : null;
    return p && p.subDays.length ? out.concat([["sub", MealStore.MEAL_NAMES.sub]]) : out;
  }
  // 기본 끼니: 중식을 운영하면 중식, 아니면 운영하는 첫 끼니
  function defaultMeal() {
    var list = meals();
    return list.some(function (m) { return m[0] === "lunch"; }) ? "lunch" : list[0][0];
  }
  function slots() { var n = Number(setting("meals.slots")); return n >= 3 && n <= 8 ? n : 6; }
  function disposeDays() { var n = Number(setting("meals.disposeDays")); return n > 0 ? n : 7; }
  // 회계연도 시작일 (기관 정보의 '회계연도 시작 월', 없으면 1월)
  function fyStart(s) {
    var st = saved(), m = Number(st && st.org && st.org.fyStart) || 1, d = parse(s);
    var y = d.getMonth() + 1 >= m ? d.getFullYear() : d.getFullYear() - 1;
    return y + "-" + pad(m) + "-01";
  }
  function monthStart(s) { return s.slice(0, 8) + "01"; }
  // 동절기인지 (밑반찬 운영 설정의 시작·끝 달)
  function inWinter(s) {
    var a = Number(setting("dailylog.winterStart")) || 11, b = Number(setting("dailylog.winterEnd")) || 2;
    var m = parse(s).getMonth() + 1;
    return a <= b ? m >= a && m <= b : m >= a || m <= b;
  }
  function target(key) {
    var rows = setting("dailylog.targets") || [];
    for (var i = 0; i < rows.length; i++) if (rows[i] && rows[i].program === key) return { count: Number(rows[i].count) || 0, people: Number(rows[i].people) || 0 };
    return { count: 0, people: 0 };
  }
  function paidGroups() {
    return (setting("dailylog.paidGroups") || []).filter(function (g) { return g && String(g.name || "").trim(); })
      .map(function (g) { return { name: String(g.name).trim(), price: Number(g.price) || 0, people: Number(g.people) || 0 }; });
  }
  // 조리 인력 명단 (기관 설정 → 운영일지 → 조리 인력·교육).
  // 보건증은 위생관리 → 보건증 기록 한 곳에서 넣어요. 이름·직무가 같은 기록의 발급일·유효기간을 붙여요 (health-records.js)
  function staff() {
    var HR = global.HealthRecords;
    return (setting("dailylog.kitchenStaff") || []).filter(function (p) { return p && String(p.name || "").trim(); })
      .map(function (p) {
        var name = String(p.name).trim(), rec = HR ? HR.find(name, p.role || "") : null;
        return { name: name, role: p.role || "", healthDate: rec ? rec.issued : "", expires: rec ? rec.expires : "", eduA: p.eduA !== "no", eduB: p.eduB !== "no" };
      });
  }
  // 보건증 상태: 유효기간이 30일 남으면 재검진 알림, 지나면 기한 지남 (위생관리 보건증 기록과 같은 기준)
  function healthStatus(expires, on) {
    var HR = global.HealthRecords, st = HR ? HR.status(expires, parse(on || today())) : { level: "none", left: null }, left = st.left;
    if (st.level === "none") return { level: "none", cls: "chip-none", text: "보건증 기록 없음", due: "", dday: null };
    if (left < 0) return { level: "danger", cls: "chip-danger", text: "재검진 기한 지남 D+" + (-left), due: expires, dday: left };
    if (left === 0) return { level: "danger", cls: "chip-danger", text: "오늘 재검진 D-day", due: expires, dday: 0 };
    if (st.level === "warn") return { level: "warn", cls: "chip-warn", text: "재검진 D-" + left, due: expires, dday: left };
    return { level: "ok", cls: "chip-ok", text: "정상 D-" + left, due: expires, dday: left };
  }
  // 결재란 칸 이름: 기관 설정 운영일지 → 결재란 팀의 첫 결재선, 없으면 담당·팀장·관장
  function signSteps() {
    var team = setting("dailylog.signTeam"), s = saved();
    if (team && s && s.teams) {
      var t = s.teams.filter(function (x) { return x.id === team; })[0];
      if (t && t.lines && t.lines[0] && t.lines[0].steps && t.lines[0].steps.length) return t.lines[0].steps.map(function (x) { return x.title || ""; });
    }
    return ["담당", "팀장", "관장"];
  }
  // 조리계획서 재료 단위 (기관 설정 → 식단·조리). 비어 있으면 기본 단위.
  var UNIT_DEFAULT = ["g", "ml", "kg", "L", "개", "장", "모", "봉"];
  function units() {
    var out = [];
    (setting("meals.units") || []).forEach(function (r) { var u = String(r && r.unit || "").trim(); if (u && out.indexOf(u) < 0) out.push(u); });
    return out.length ? out : UNIT_DEFAULT.slice();
  }
  // 입고 검수: 업체 목록, 기본 검수자, 배송 온도 기준
  function vendors() {
    var VF = global.VendorFormats;
    return (setting("receiving.vendors") || []).filter(function (v) { return v && String(v.name || "").trim(); })
      .map(function (v) {
        var name = String(v.name).trim(), fmt = String(v.format || "").trim();
        // 양식을 안 골랐으면 업체 이름으로 짐작해요 (아워홈 → 아워홈 검수서)
        if (!fmt || (VF && !VF.get(fmt))) fmt = VF ? VF.guess(name) : "auto";
        return { name: name, items: String(v.items || "").trim(), format: fmt };
      });
  }
  function inspector() { return String(setting("receiving.inspector") || "").trim() || String(setting("meals.dietitian") || "").trim(); }
  function tempLimits() {
    var lim = function (key, fallback) {
      var v = setting("receiving." + key), n = Number(v);
      return v !== "" && v !== null && v !== undefined && isFinite(n) ? n : fallback;
    };
    return { chilled: lim("chilledMax", 10), meat: lim("meatMax", 5), frozen: lim("frozenMax", -18) };
  }
  // 온도 확인: storage "chilled" 냉장 | "meat" 냉장 생선·육류 | "frozen" 냉동 | "room" 실온, temp "4℃" 같은 글자
  //   → { level: "none" | "ok" | "warn", text }
  function tempCheck(storage, temp) {
    var m = /-?\d+(\.\d+)?/.exec(String(temp || "")), lim = tempLimits();
    if (!m || !(storage in { chilled: 1, meat: 1, frozen: 1 })) return { level: "none", text: "" };
    var t = Number(m[0]), max = lim[storage];
    return t > max ? { level: "warn", text: "기준 " + max + "℃ 넘음" } : { level: "ok", text: "기준 " + max + "℃ 이하" };
  }
  // 품목 이름으로 보관 방법 짐작: 기관 설정의 '생선·육류로 볼 품목' 글자가 있으면 "meat" (이름에 '냉동'이 있으면 "frozen"), 아니면 ""
  function guessStorage(name) {
    var n = String(name || "").replace(/\s+/g, "");
    if (!n) return "";
    var hit = splitList(setting("receiving.meatWords")).some(function (w) { w = w.replace(/\s+/g, ""); return w && n.indexOf(w) >= 0; });
    return hit ? (n.indexOf("냉동") >= 0 ? "frozen" : "meat") : "";
  }
  function orgName() { var o = global.TodayMeal && TodayMeal.org(); return (o && o.name) || ""; }

  /* ───────── 글자 ───────── */
  function num(n) { var v = Number(n) || 0; return v.toLocaleString("ko-KR"); }
  function pct(a, b) { return b > 0 ? Math.round((a / b) * 1000) / 10 : 0; }
  // 이름 가리기: 홍길동 → 홍○○ (이미 가린 이름은 그대로)
  function maskName(name) {
    var s = String(name || "").trim();
    if (!s || s.indexOf("○") >= 0) return s;
    return s.charAt(0) + new Array(Math.max(s.length, 2)).join("○");
  }
  function maskList(text) {
    return String(text || "").split(/\s*,\s*/).filter(Boolean).map(maskName).join(", ");
  }
  function splitList(text) { return String(text || "").split(/\s*[,\n]\s*/).map(function (x) { return x.trim(); }).filter(Boolean); }

  /* ───────── 아이콘 (24px 선 아이콘, 장식용은 aria-hidden) ───────── */
  var PATHS = {
    gear: "<circle cx='12' cy='12' r='3'/><path d='M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z'/>",
    camera: "<path d='M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z'/><circle cx='12' cy='13' r='4'/>",
    upload: "<path d='M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4'/><polyline points='17 8 12 3 7 8'/><line x1='12' y1='3' x2='12' y2='15'/>",
    print: "<polyline points='6 9 6 2 18 2 18 9'/><path d='M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2'/><rect x='6' y='14' width='12' height='8'/>",
    plus: "<line x1='12' y1='5' x2='12' y2='19'/><line x1='5' y1='12' x2='19' y2='12'/>",
    x: "<line x1='18' y1='6' x2='6' y2='18'/><line x1='6' y1='6' x2='18' y2='18'/>",
    left: "<polyline points='15 18 9 12 15 6'/>",
    right: "<polyline points='9 18 15 12 9 6'/>",
    calendar: "<rect x='3' y='4' width='18' height='18' rx='2'/><line x1='16' y1='2' x2='16' y2='6'/><line x1='8' y1='2' x2='8' y2='6'/><line x1='3' y1='10' x2='21' y2='10'/>",
    check: "<polyline points='20 6 9 17 4 12'/>",
    alert: "<path d='M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z'/><line x1='12' y1='9' x2='12' y2='13'/><line x1='12' y1='17' x2='12.01' y2='17'/>",
    trash: "<polyline points='3 6 5 6 21 6'/><path d='M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6'/><path d='M10 11v6'/><path d='M14 11v6'/><path d='M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2'/>",
    file: "<path d='M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z'/><polyline points='14 2 14 8 20 8'/>",
    users: "<path d='M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2'/><circle cx='9' cy='7' r='4'/><path d='M23 21v-2a4 4 0 0 0-3-3.87'/><path d='M16 3.13a4 4 0 0 1 0 7.75'/>",
    clock: "<circle cx='12' cy='12' r='10'/><polyline points='12 6 12 12 16 14'/>",
    book: "<path d='M4 19.5A2.5 2.5 0 0 1 6.5 17H20'/><path d='M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z'/>",
    edit: "<path d='M12 20h9'/><path d='M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z'/>",
    copy: "<rect x='9' y='9' width='13' height='13' rx='2'/><path d='M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1'/>",
    search: "<circle cx='11' cy='11' r='8'/><line x1='21' y1='21' x2='16.65' y2='16.65'/>",
    truck: "<rect x='1' y='3' width='15' height='13'/><polygon points='16 8 20 8 23 11 23 16 16 16 16 8'/><circle cx='5.5' cy='18.5' r='2.5'/><circle cx='18.5' cy='18.5' r='2.5'/>",
    screen: "<rect x='2' y='3' width='20' height='14' rx='2'/><line x1='8' y1='21' x2='16' y2='21'/><line x1='12' y1='17' x2='12' y2='21'/>"
  };
  function icon(name, size) {
    var s = size || 24;
    return "<svg class='icon' width='" + s + "' height='" + s + "' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round' aria-hidden='true' focusable='false'>" + (PATHS[name] || "") + "</svg>";
  }

  /* ───────── 상단 메뉴 + 식단·일지 구역 메뉴 ───────── */
  var AREAS = [
    ["menu", "식단 작성", "meals.html"],
    ["plan", "조리계획서", "meals.html?tab=plan"],
    ["receiving", "입고·검수", "receiving.html"],
    ["log", "운영일지", "daily-log.html"],
    ["print", "인쇄", "print.html"]
  ];
  // 다른 화면으로 갈 때 ?org= 를 이어 붙여요
  function orgQuery(href) {
    var keep = query("org") ? "org=" + encodeURIComponent(query("org")) : "";
    return keep ? href + (href.indexOf("?") >= 0 ? "&" : "?") + keep : href;
  }
  function headerHtml(area) {
    var link = orgQuery;
    return "<header class='top-nav'><div class='container top-nav-inner'>" +
      "<a class='logo display-m' href='" + link("dashboard.html") + "'>오늘한끼</a>" +
      "<nav aria-label='주 메뉴'><ul class='menu'>" +
      [["dashboard.html", "홈"], ["users.html", "이용자"], ["attendance.html", "출석·식수"], ["meals.html", "식단·일지", true],
        ["hygiene.html", "검수·위생"], ["delivery.html", "배달"], ["budget.html", "예산·보고"]].map(function (m) {
        return "<li><a href='" + link(m[0]) + "'" + (m[2] ? " aria-current='page'" : "") + ">" + m[1] + "</a></li>";
      }).join("") + "</ul></nav>" +
      "<div class='nav-tools'><a class='staff-chip' href='" + link("settings.html") + "'>" + icon("gear", 18) + "기관 설정</a></div>" +
      "</div></header>" +
      "<nav class='area-nav' aria-label='식단·일지 메뉴'><div class='container'><ul class='area-menu'>" +
      AREAS.map(function (a) {
        return "<li><a class='area-link' href='" + link(a[2]) + "'" + (a[0] === area ? " aria-current='page'" : "") + ">" + a[1] + "</a></li>";
      }).join("") + "</ul></div></nav>";
  }
  function header(area) {
    var el = document.getElementById("app-header");
    if (el) el.innerHTML = headerHtml(area);
  }

  /* ───────── 알림 글 (화면 아래) ───────── */
  var toastTimer;
  function toast(msg) {
    var t = document.getElementById("meal-toast");
    if (!t) {
      t = document.createElement("div");
      t.id = "meal-toast"; t.className = "toast"; t.setAttribute("role", "status"); t.setAttribute("aria-live", "polite");
      document.body.appendChild(t);
    }
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 3200);
  }
  // 지우기 같은 일은 한 번 더 누르게 해요 (미리보기 창에서는 confirm() 이 막혀 있어요)
  var armedKey = null, armedTimer;
  function armed(key, msg) {
    if (armedKey === key) { armedKey = null; return true; }
    armedKey = key; toast(msg);
    clearTimeout(armedTimer); armedTimer = setTimeout(function () { armedKey = null; }, 4000);
    return false;
  }

  /* ───────── 사진 넣기 (끌어다 놓기 · 파일 고르기 · 카메라) ───────── */
  // container 안에 넣기 상자를 그려요. onFiles(File[]) 로 고른 사진을 받아요.
  // opts: { title, help, accept, camera: false (카메라 단추 숨김), multiple: false (한 개만), imagesOnly, onFiles }
  function photoPicker(container, opts) {
    var o = opts || {}, id = "pp-" + Math.random().toString(36).slice(2, 8);
    container.innerHTML =
      "<div class='drop-zone photo-drop' data-drop>" +
      "<p class='drop-title'>" + icon("upload") + "<span>" + h(o.title || "사진을 여기로 끌어다 놓아요") + "</span></p>" +
      (o.help ? "<p class='help'>" + h(o.help) + "</p>" : "") +
      "<div class='drop-actions'>" +
      "<label class='btn btn-line' for='" + id + "-file'>" + icon("file", 20) + "파일 고르기</label>" +
      "<input class='visually-hidden' id='" + id + "-file' type='file' accept='" + h(o.accept || "image/*") + "'" + (o.multiple === false ? "" : " multiple") + ">" +
      (o.camera === false ? "" : "<label class='btn btn-dark' for='" + id + "-cam'>" + icon("camera", 20) + "카메라로 찍기</label>" +
        "<input class='visually-hidden' id='" + id + "-cam' type='file' accept='image/*' capture='environment'>") +
      "</div></div>";
    var zone = container.querySelector("[data-drop]");
    var pass = function (list) {
      var files = Array.prototype.slice.call(list || []).filter(function (f) { return !o.imagesOnly || /^image\//.test(f.type); });
      if (files.length && o.onFiles) o.onFiles(files);
    };
    container.querySelectorAll("input[type=file]").forEach(function (inp) {
      inp.addEventListener("change", function () { pass(inp.files); inp.value = ""; });
    });
    zone.addEventListener("dragover", function (e) { e.preventDefault(); zone.classList.add("is-over"); });
    zone.addEventListener("dragleave", function () { zone.classList.remove("is-over"); });
    zone.addEventListener("drop", function (e) { e.preventDefault(); zone.classList.remove("is-over"); pass(e.dataTransfer.files); });
    return zone;
  }
  // 사진 줄이기: 긴 쪽 maxSide px, JPEG. → Promise<{ blob, width, height }>
  function resizeImage(file, maxSide, quality) {
    var max = maxSide || 1600;
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var w = img.naturalWidth, hh = img.naturalHeight, r = Math.min(1, max / Math.max(w, hh));
        var c = document.createElement("canvas");
        c.width = Math.round(w * r); c.height = Math.round(hh * r);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) {
          if (b) res({ blob: b, width: c.width, height: c.height });
          else rej(new Error("사진을 줄이지 못했어요."));
        }, "image/jpeg", quality || 0.82);
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error("사진 파일을 읽지 못했어요.")); };
      img.src = url;
    });
  }

  /* ───────── 사업 고르기 탭 ───────── */
  // container 에 켜 둔 사업 탭을 그려요. onPick(key) 로 바뀐 사업을 받아요.
  function programTabs(container, current, onPick, label) {
    var list = programs();
    if (!list.length) {
      container.innerHTML = "<div class='card empty-card'><p class='card-title'>운영하는 사업이 없어요</p>" +
        "<p class='help'>기관 설정 → 사업에서 운영할 사업을 켜 주세요.</p><a class='btn btn-line' href='" + h(orgQuery("settings.html")) + "'>기관 설정 열기</a></div>";
      return;
    }
    container.innerHTML = "<div class='program-tabs' role='tablist' aria-label='" + h(label || "사업") + "'>" + list.map(function (p) {
      var on = p.key === current;
      return "<button type='button' class='program-tab' role='tab' id='ptab-" + h(p.key) + "' data-program='" + h(p.key) + "' aria-selected='" + on + "' tabindex='" + (on ? 0 : -1) + "'>" + h(p.name) + "</button>";
    }).join("") + "</div>";
    var tabs = Array.prototype.slice.call(container.querySelectorAll("[data-program]"));
    tabs.forEach(function (b, i) {
      b.addEventListener("click", function () { onPick(b.getAttribute("data-program")); });
      b.addEventListener("keydown", function (e) {
        var j = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : null;
        if (j === null) return;
        e.preventDefault();
        var n = tabs[(j + tabs.length) % tabs.length];
        n.focus(); onPick(n.getAttribute("data-program"));
      });
    });
  }

  /* ───────── 시작 ───────── */
  function boot(area, start) {
    header(area);
    MealStore.load().then(function () {
      // 예시 식단·기록은 체험일 때만 넣어요. 우리 기관 시험은 빈 상태로 시작해요
      if (global.MealSample && MealStore.isEmpty() && (!global.TodayMeal || TodayMeal.useExamples())) return MealSample.seed();
    }).then(function () {
      start();
    }).catch(function (e) {
      var main = document.querySelector("main") || document.body;
      main.insertAdjacentHTML("afterbegin", "<div class='card load-error' role='alert'><p class='card-title'>화면을 열지 못했어요</p><p class='help'>" + h(e && e.message || e) + "</p></div>");
      if (global.console) console.error(e);
    });
  }

  global.MealUI = {
    h: h, pad: pad, date: date, query: query, setQuery: setQuery, today: today,
    setting: setting, programs: programs, program: program, programName: programName, pickProgram: pickProgram,
    template: template, meals: meals, slots: slots, disposeDays: disposeDays, fyStart: fyStart, monthStart: monthStart,
    inWinter: inWinter, target: target, defaultMeal: defaultMeal, orgQuery: orgQuery, paidGroups: paidGroups, staff: staff, healthStatus: healthStatus,
    signSteps: signSteps, orgName: orgName, units: units, vendors: vendors, inspector: inspector, tempLimits: tempLimits, tempCheck: tempCheck, guessStorage: guessStorage,
    deliveryTeamName: function () { return String(setting("dailylog.deliveryTeamName") || "").trim() || "배달 활동"; },
    num: num, pct: pct, maskName: maskName, maskList: maskList, splitList: splitList,
    icon: icon, header: header, toast: toast, armed: armed,
    photoPicker: photoPicker, resizeImage: resizeImage, programTabs: programTabs, boot: boot
  };
})(window);
