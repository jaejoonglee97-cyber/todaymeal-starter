/* meal/log-calc.js — 운영일지 계산 (MealLog). 운영일지 화면·인쇄 양식·홈 대시보드가 함께 써요.
 *
 *   MealLog.dayStat("dining", "2026-10-15")      // { target, day, month, total, rate, pace }  (횟수·명)
 *   MealLog.paidStat("paiddining", "2026-10-15") // 실비: 이용 구분별 일계·월계·누계·수입금액 + 계
 *   MealLog.volunteerStat("sidedish", date)      // 밑반찬 봉사자 활동 일계·월계·누계
 *   MealLog.eventStat("hygiene", date)           // 위생교육·운영회의(meeting)·만족도 조사(survey)
 *   MealLog.menuFor(program, date)               // 금일 메뉴 (동절기 특식, 대체식 포함)
 *   MealLog.draft(program, date)                 // 저장한 일지, 없으면 직전 일지·기관 설정에서 불러온 새 일지
 *   MealLog.staffRows(year, date)                // 조리 인력 + 교육 이수 + 보건증 상태
 *   MealLog.overview(date)                       // 켜 둔 사업마다 오늘 식수·달성률·수입 (대시보드용)
 *
 * 셈 규칙
 *   - 일지의 식수(count)가 1명 이상인 날을 1회로 세요. (해당일을 1회로 산정)
 *   - 월계 = 그달 1일 ~ 그날, 누계 = 회계연도 시작일(기관 정보) ~ 그날
 *   - 달성률 = 누계 ÷ 연간 목표 (기관 설정 → 운영일지 → 연간 목표)
 *   - 실비 수입금액 = 이용 구분별 식수 × 그 구분의 1식 단가 (기관 설정 → 실비 이용 구분·단가)
 */
(function (global) {
  "use strict";

  var U = global.MealUI, S = global.MealStore, D = U.date;
  var EVENT_TARGET = {
    hygiene: ["hygieneCount", "hygienePeople", "위생교육"],
    meeting: ["meetingCount", "meetingPeople", "운영회의"],
    survey: ["surveyCount", "surveyPeople", "만족도 및 기호도 조사"]
  };

  function n(v) { var x = Number(v); return isFinite(x) ? x : 0; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function zero() { return { times: 0, people: 0 }; }
  function add(a, b) { a.times += b.times; a.people += b.people; return a; }
  function served(log) { return !!log && n(log.count) > 0; }

  // 그 사업의 일지를 from~to 로 더해요. pick(log) → { times, people }
  function sum(program, from, to, pick) {
    var logs = S.logs(program, from, to), out = zero();
    Object.keys(logs).forEach(function (d) { add(out, pick(logs[d])); });
    return out;
  }
  function meals(log) { return { times: served(log) ? 1 : 0, people: n(log && log.count) }; }

  // 기대 진도(%): 회계연도 중 지난 날 ÷ 연 일수
  function pace(date) {
    var from = U.fyStart(date), to = D.addMonths(from, 12);
    return U.pct(D.diffDays(date, from) + 1, D.diffDays(to, from));
  }
  // 달성률 칩: 기대 진도 이상이면 적합(초록), 아니면 확인 필요(노랑)
  function rateChip(rate, p) {
    return rate >= p ? { cls: "chip-ok", text: "달성률 " + rate + "%" } : { cls: "chip-warn", text: "달성률 " + rate + "% · 진도 " + p + "%" };
  }

  function dayStat(program, date) {
    var t = U.target(program), day = meals(S.getLog(program, date));
    var month = sum(program, U.monthStart(date), date, meals);
    var total = sum(program, U.fyStart(date), date, meals);
    return {
      target: t, day: day, month: month, total: total,
      rate: { times: U.pct(total.times, t.count), people: U.pct(total.people, t.people) },
      pace: pace(date)
    };
  }

  // 실비: 이용 구분마다 한 줄 + 계. 횟수는 급식한 날이면 구분마다 1회 (기관 서식과 같아요)
  function paidStat(program, date) {
    var groups = U.paidGroups(), t = U.target(program);
    var mFrom = U.monthStart(date), yFrom = U.fyStart(date);
    var logs = S.logs(program, yFrom, date), dates = Object.keys(logs);
    var rows = groups.map(function (g) {
      return { name: g.name, price: g.price, target: { count: t.count, people: g.people }, day: zero(), month: zero(), total: zero(), revenue: { day: 0, month: 0, total: 0 } };
    });
    dates.forEach(function (d) {
      var log = logs[d], on = served(log) ? 1 : 0;
      rows.forEach(function (r) {
        var c = n(log && log.groups && log.groups[r.name]), v = { times: on, people: c };
        add(r.total, v); r.revenue.total += c * r.price;
        if (d >= mFrom) { add(r.month, v); r.revenue.month += c * r.price; }
        if (d === date) { add(r.day, v); r.revenue.day += c * r.price; }
      });
    });
    var targetPeople = rows.reduce(function (s, r) { return s + r.target.people; }, 0) || t.people;
    var all = {
      name: "계", target: { count: t.count, people: targetPeople },
      day: meals(logs[date]), month: sum(program, mFrom, date, meals), total: sum(program, yFrom, date, meals),
      revenue: { day: 0, month: 0, total: 0 }
    };
    rows.forEach(function (r) { all.revenue.day += r.revenue.day; all.revenue.month += r.revenue.month; all.revenue.total += r.revenue.total; });
    all.rate = { times: U.pct(all.total.times, all.target.count), people: U.pct(all.total.people, all.target.people) };
    return { rows: rows, all: all, pace: pace(date) };
  }

  // 밑반찬 봉사자 활동: 봉사자가 1명 이상 온 날을 1회로 세요
  function vol(log) { var v = n(log && log.volunteers); return { times: v > 0 ? 1 : 0, people: v }; }
  function volunteerStat(program, date) {
    return {
      day: vol(S.getLog(program, date)),
      month: sum(program, U.monthStart(date), date, vol),
      total: sum(program, U.fyStart(date), date, vol)
    };
  }

  // 위생교육·운영회의·만족도 조사: 그날 기록 수를 횟수, 참석(응답) 인원을 명으로 세요
  function eventStat(kind, date) {
    var k = EVENT_TARGET[kind] || ["", "", kind];
    var list = S.events(kind, U.fyStart(date), date), mFrom = U.monthStart(date);
    var out = { kind: kind, name: k[2], target: { count: n(U.setting("dailylog." + k[0])), people: n(U.setting("dailylog." + k[1])) }, day: zero(), month: zero(), total: zero(), today: [], score: null };
    var scores = [];
    list.forEach(function (e) {
      var v = { times: 1, people: n(e.people) };
      add(out.total, v);
      if (e.date >= mFrom) add(out.month, v);
      if (e.date === date) { add(out.day, v); out.today.push(e); }
      if (e.score !== null && e.score !== "" && e.score !== undefined && isFinite(Number(e.score))) scores.push(Number(e.score));
    });
    out.rate = { times: U.pct(out.total.times, out.target.count), people: U.pct(out.total.people, out.target.people) };
    out.pace = pace(date);
    if (scores.length) out.score = Math.round(scores.reduce(function (a, b) { return a + b; }, 0) / scores.length * 10) / 10;
    return out;
  }

  // 금일 메뉴. 동절기 특식은 동절기(기관 설정)에만 붙여요.
  // 대체식은 무료 경로식당형 일지에 붙여요: 그날 대체식 식단을 적었거나, 다음 날이 대체식이 나가는 날이면 (비어 있어도) 칸을 보여요.
  function menuFor(program, date, meal) {
    var m = meal || U.defaultMeal();
    var rec = S.getMenu(program, date, m) || { items: [], kcal: null, winter: [] };
    var out = { meal: m, mealName: S.MEAL_NAMES[m] || m, items: (rec.items || []).filter(Boolean), kcal: rec.kcal, winter: U.inWinter(date) ? (rec.winter || []).filter(Boolean) : [], sub: null };
    if (U.template(program) === "free") {
      var sr = S.getMenu(program, date, "sub"), subItems = sr ? (sr.items || []).filter(Boolean) : [];
      if (subItems.length || TodayMeal.mealType(program, D.addDays(date, 1)) === "sub") out.sub = subItems;
    }
    return out;
  }

  // 포장 인력 미리 정하기: 요일이 같고 주차가 맞는 줄 (정확한 주차 > 매주)
  function packPreset(date) {
    var rows = U.setting("dailylog.packPresets") || [], dw = String(D.dow(date)), wk = String(D.weekOfMonth(date)), exact = null, every = null;
    rows.forEach(function (r) {
      if (!r || String(r.day) !== dw || !String(r.names || "").trim()) return;
      if (String(r.week) === wk) exact = exact || r;
      else if (String(r.week || "0") === "0") every = every || r;
    });
    var hit = exact || every;
    return hit ? String(hit.names).trim() : "";
  }

  // 일지 초안: 저장한 일지가 있으면 그대로, 없으면 직전 일지·기관 설정에서 불러와요.
  // sources[칸] = "prev" 직전 일지 | "preset" 요일 설정 | "settings" 기관 설정
  function draft(program, date) {
    var tmpl = U.template(program), saved = S.getLog(program, date);
    if (saved) {
      var s = clone(saved);
      if (tmpl === "paid") { s.groups = s.groups || {}; U.paidGroups().forEach(function (g) { if (s.groups[g.name] === undefined) s.groups[g.name] = ""; }); }
      if (tmpl === "sidedish") { s.pairs = s.pairs || []; if (s.pickup === undefined) s.pickup = ""; if (s.staffPack === undefined) s.staffPack = ""; }
      return { log: s, sources: {}, isNew: false, prevDate: null, template: tmpl };
    }
    var prev = S.prevLog(program, date), p = prev ? prev.rec : null, src = {};
    var log = { count: "", staffCook: "", staffServe: "", changes: "", opinion: "", donation: "", monitoring: "", etc: "", menuNote: "", photoIds: [] };
    if (p) {
      if (p.staffCook) { log.staffCook = p.staffCook; src.staffCook = "prev"; }
      if (p.staffServe) { log.staffServe = p.staffServe; src.staffServe = "prev"; }
      if (p.changes) { log.changes = p.changes; src.changes = "prev"; }
    }
    if (tmpl === "paid") {
      log.groups = {};
      U.paidGroups().forEach(function (g) { log.groups[g.name] = ""; });
    }
    if (tmpl === "sidedish") {
      log.volunteers = "";
      var preset = packPreset(date);
      if (preset) { log.staffPack = preset; src.staffPack = "preset"; }
      else if (p && p.staffPack) { log.staffPack = p.staffPack; src.staffPack = "prev"; }
      else log.staffPack = "";
      if (p && p.pairs && p.pairs.length) { log.pairs = clone(p.pairs); src.pairs = "prev"; }
      else {
        log.pairs = (U.setting("dailylog.deliveryPairs") || []).filter(function (r) { return r && (r.volunteers || r.users); })
          .map(function (r) { return { volunteers: r.volunteers || "", users: r.users || "" }; });
        if (log.pairs.length) src.pairs = "settings";
      }
      if (p && p.pickup) { log.pickup = p.pickup; src.pickup = "prev"; }
      else { log.pickup = U.setting("dailylog.pickupDefault") || ""; if (log.pickup) src.pickup = "settings"; }
    }
    return { log: log, sources: src, isNew: true, prevDate: prev ? prev.date : null, template: tmpl };
  }

  // 조리 인력 + 그해 교육 이수 + 보건증 상태
  function staffRows(year, date) {
    var edu = S.education(year), blank = function () { return { date: "", hours: "", place: "" }; };
    return U.staff().map(function (s) {
      var e = edu[s.name] || {};
      return {
        name: s.name, role: s.role, healthDate: s.healthDate, health: U.healthStatus(s.expires, date),
        eduA: s.eduA, eduB: s.eduB, A: e.A || blank(), B: e.B || blank()
      };
    });
  }
  function eduNames() {
    return { A: U.setting("dailylog.eduAName") || "보수교육", B: U.setting("dailylog.eduBName") || "위생교육" };
  }

  // 운영 요일 기준 앞뒤 날짜 (운영 요일이 없으면 하루씩)
  function stepDay(program, date, dir) {
    var p = U.program(program), days = p && p.days.length ? p.days : [0, 1, 2, 3, 4, 5, 6];
    var d = date;
    for (var i = 0; i < 14; i++) {
      d = D.addDays(d, dir);
      if (days.indexOf(D.dow(d)) >= 0) return d;
    }
    return D.addDays(date, dir);
  }
  function isOpDay(program, date) {
    var p = U.program(program);
    return !!p && p.days.indexOf(D.dow(date)) >= 0;
  }

  // 대시보드용: 켜 둔 사업마다 그날 식수·누계 달성률·실비 수입
  function overview(date) {
    return U.programs().map(function (p) {
      var st = dayStat(p.key, date), tmpl = U.template(p.key);
      var out = { key: p.key, name: p.name, template: tmpl, count: st.day.people, written: !!S.getLog(p.key, date), rate: st.rate, pace: st.pace, revenue: 0 };
      if (tmpl === "paid") out.revenue = paidStat(p.key, date).all.revenue.day;
      return out;
    });
  }

  global.MealLog = {
    dayStat: dayStat, paidStat: paidStat, volunteerStat: volunteerStat, eventStat: eventStat,
    menuFor: menuFor, packPreset: packPreset, draft: draft, staffRows: staffRows, eduNames: eduNames,
    stepDay: stepDay, isOpDay: isOpDay, overview: overview, pace: pace, rateChip: rateChip,
    EVENTS: [["hygiene", "위생교육"], ["meeting", "운영회의"], ["survey", "만족도 조사"]]
  };
})(window);
