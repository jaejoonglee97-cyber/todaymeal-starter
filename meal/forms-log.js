/* meal/forms-log.js — 운영일지 인쇄 양식 (MealForms "daily-log")
 *
 * 기관이 쓰던 엑셀 일지의 행·열 구조(병합, 열 너비, 행 높이 비율)를 그대로 옮겨서 하루 한 장(A4 세로)으로 뽑아요.
 *   free     무료 경로식당형 : 현황(목표·일계·월계·누계) · 금일메뉴(조리식·대체식) · 급식사진 · 수행인력 · 변동사항 · 담당자의견 · 후원품 · 모니터링
 *   paid     실비 경로식당형 : 식단·열량 · 급식 인원(구분별 목표·일계·월계·누계·수입금액) · 비고 · 위생교육·운영회의·만족도 · 인력관리 · 기타사항
 *   sidedish 밑반찬 배달형   : 현황 + 봉사자 활동 · 금일메뉴(밑반찬·동절기) · 사진 · 수행인력 · 배달 현황 매칭표 · 직접 수령 · 모니터링
 *   basic    기본형          : 무료 경로식당형과 같은 틀 (대체식·후원품 칸 없음)
 * 계산은 meal/log-calc.js (MealLog) 를 써요. 저장한 일지만 뽑아요.
 */
(function (global) {
  "use strict";

  var U = global.MealUI, S = global.MealStore, ML = global.MealLog, F = global.MealForms, D = U.date, h = U.h;
  var PT = 0.3528;                // 엑셀 행 높이(pt) → mm
  var BUDGET = 268;               // 표가 쓸 수 있는 높이(mm) — A4 세로 277mm 에서 조금 남겨요
  var MAX_DAYS = 62;

  function n(v) { var x = Number(v); return isFinite(x) ? x : 0; }
  function td(text, o) {
    var a = o || {};
    return "<td" + (a.cs > 1 ? " colspan='" + a.cs + "'" : "") + (a.rs > 1 ? " rowspan='" + a.rs + "'" : "") + (a.cls ? " class='" + a.cls + "'" : "") + ">" + (a.html ? text : h(text)) + "</td>";
  }
  function th(text, o) {
    var a = {}, src = o || {};
    Object.keys(src).forEach(function (k) { a[k] = src[k]; });   // 받은 옵션은 고치지 않아요 (여러 칸이 함께 써요)
    a.cls = "bold" + (src.cls ? " " + src.cls : "");
    return td(text, a);
  }
  // rows: [[높이pt, "<td>…</td>…"], …] → 높이를 종이에 맞춰 줄여요. 사진 칸 높이(photoPt)도 같은 비율로 줄여 mm 로 넣어요.
  function table(widths, rows, photoPt) {
    var total = rows.reduce(function (s, r) { return s + r[0]; }, 0) * PT;
    var k = Math.min(1, BUDGET / total);
    var html = "<table class='ft log-ft'>" + F.cols(widths) + "<tbody>" + rows.map(function (r) {
      return "<tr style='height:" + (r[0] * PT * k).toFixed(2) + "mm'>" + r[1] + "</tr>";
    }).join("") + "</tbody></table>";
    return html.replace(/__PHOTO_H__/g, photoPt ? Math.max(10, photoPt * PT * k - 3).toFixed(1) : "40");
  }
  function title(program) { return U.programName(program) + " 운영일지"; }
  // 표 칸 숫자는 엑셀 서식처럼 단위 없이 적어요 (머리글에 횟수·명이 있어요)
  function people(v) { return U.num(v); }
  function times(v) { return U.num(v); }
  function list(items) { return (items || []).filter(Boolean).join(", "); }
  function photosHtml(urls) {
    if (!urls.length) return "<span class='muted-cell'>사진 없음</span>";
    return "<div class='log-photos' style='height:__PHOTO_H__mm'>" + urls.map(function (u) { return "<div class='log-photo'><img src='" + h(u) + "' alt='급식 사진'></div>"; }).join("") + "</div>";
  }
  function loadPhotos(program, date) {
    var ids = S.photos({ kind: "log", program: program, date: date }).slice(0, 3).map(function (p) { return p.id; });
    return Promise.all(ids.map(function (id) { return S.photoUrl(id); })).then(function (u) {
      u = u.filter(Boolean);
      // 인쇄 전에 사진을 다 읽어 둬요
      return Promise.all(u.map(function (src) {
        return new Promise(function (res) { var i = new Image(); i.onload = i.onerror = function () { res(); }; i.src = src; });
      })).then(function () { return u; });
    });
  }
  var blank = function (cs) { return td("", { cs: cs, cls: "no-border" }); };

  /* ───────── 무료 경로식당형 · 기본형 ───────── */
  function freePage(program, date, log, urls, basic) {
    var st = ML.dayStat(program, date), m = ML.menuFor(program, date);
    var W = [7.2, 10.2, 9.6, 8.43, 8.43, 8.43, 8.43, 8.43, 8.43, 8.43];
    var cook = "1. 조리 : " + (log.staffCook || ""), serve = "2. 배식 : " + (log.staffServe || "");
    var menuMain = (m.sub ? "- 조리식 : " : "- 메뉴 : ") + list(m.items) + (m.kcal ? " (" + U.num(m.kcal) + "kcal)" : "");
    var rows = [
      [51.75, td(title(program), { cs: 10, cls: "no-border t-24 bold" })],
      [66.95, td(D.full(date), { cs: 4, cls: "no-border left t-15" }) + blank(1) + td(F.signBox(), { cs: 5, cls: "no-border right", html: true })],
      [10.5, blank(10)],
      [35.1, th("현황", { rs: 5, cls: "vertical" }) + th("구 분") + th("목표", { cs: 2 }) + th("일계", { cs: 2 }) + th("월계", { cs: 2 }) + th("누계", { cs: 2 })],
      [35.1, th("수혜자", { rs: 2 }) + th("횟수") + th("명") + th("횟수") + th("명") + th("횟수") + th("명") + th("횟수") + th("명")],
      [35.1, td(times(st.target.count), { cls: "num" }) + td(people(st.target.people), { cls: "num" }) + td(times(st.day.times), { cls: "num" }) + td(people(st.day.people), { cls: "num" }) +
        td(times(st.month.times), { cls: "num" }) + td(people(st.month.people), { cls: "num" }) + td(times(st.total.times), { cls: "num" }) + td(people(st.total.people), { cls: "num" })],
      [35.1, th("금일메뉴", { rs: 2 }) + td(menuMain, { cs: 8, cls: "left" })],
      [54.75, td(m.sub ? "- 대체식 : " + list(m.sub) : (m.winter.length ? "- 동절기 특식 : " + list(m.winter) : ""), { cs: 8, cls: "left" })],
      [240.75, th("급식사진", { cs: 2 }) + td(photosHtml(urls), { cs: 8, html: true, cls: "cell-photo" })],
      [35.1, th("수행인력현황", { rs: 2, cs: 2 }) + td(cook, { cs: 8, cls: "left" })],
      [35.1, td(serve, { cs: 8, cls: "left" })],
      [126.75, th("변동사항", { cs: 2 }) + td(log.changes || "", { cs: 8, cls: "left top pre" })],
      [30, th("담당자의견", { cs: 2 }) + td(log.opinion || "", { cs: 8, cls: "left pre" })]
    ];
    if (!basic) rows.push([39, th("후원품", { cs: 2 }) + td(log.donation || "", { cs: 8, cls: "left pre" })]);
    rows.push([53.25, th("모니터링", { cs: 2 }) + td((basic ? "" : "<대체식 미수령 명단 및 조치사항>\n") + (log.monitoring || ""), { cs: 8, cls: "left top pre" })]);
    return table(W, rows, 240.75);
  }

  /* ───────── 실비 경로식당형 ───────── */
  function paidPage(program, date, log) {
    var ps = ML.paidStat(program, date), m = ML.menuFor(program, date), en = ML.eduNames(), staff = ML.staffRows(date.slice(0, 4), date);
    var W = [6.2, 21.8, 7.0, 8.1, 7.0, 8.43, 8.43, 8.43, 9.2, 8.43, 8.43, 8.43];
    var g = ps.rows, a = ps.all;
    var q = { cls: "num t-12 tight" };
    var quad = function (r) {
      return td(times(r.target.count), q) + td(people(r.target.people), q) + td(times(r.day.times), q) + td(people(r.day.people), q) +
        td(times(r.month.times), q) + td(people(r.month.people), q) + td(times(r.total.times), q) + td(people(r.total.people), q);
    };
    var sub = th("횟수") + th("명") + th("횟수") + th("명") + th("횟수") + th("명") + th("횟수") + th("명");
    var rows = [
      [31.5, td(title(program), { cs: 12, cls: "no-border t-24 bold" })],
      [17.25, blank(12)],
      [21, blank(8) + td(F.signBox(), { cs: 4, rs: 2, cls: "no-border right", html: true })],
      [50.25, td(D.full(date), { cs: 3, cls: "no-border left t-15" }) + blank(5)],
      [13.5, blank(12)],
      [18.75, th("식단", { rs: 2, cs: 2 }) + th("메뉴", { cs: 8 }) + th("열량(kcal)", { cs: 2 })],
      [45, td(list(m.items), { cs: 8 }) + td(m.kcal ? U.num(m.kcal) : "", { cs: 2, cls: "num" })],
      [6, blank(12)],
      [20, th("급식 인원", { rs: 2 + g.length + 2, cls: "vertical" }) + th("구분", { rs: 2 }) + th("목표", { cs: 2 }) + th("일계", { cs: 2 }) + th("월계", { cs: 2 }) + th("누계", { cs: 2 }) + th("수입금액(단위:원)", { rs: 2, cs: 2 })],
      [20, sub]
    ];
    g.forEach(function (r) { rows.push([30.75, th(r.name) + quad(r) + td(U.num(r.revenue.day), { cs: 2, cls: "num" })]); });
    rows.push([30.75, th("계") + quad(a) + td(U.num(a.revenue.day), { cs: 2, cls: "num bold" })]);
    rows.push([33.75, th("비고") + td(log.changes || "", { cs: 10, cls: "left pre" })]);
    rows.push([6, blank(12)]);
    rows.push([20, th("구분", { rs: 2, cs: 2 }) + th("목표", { cs: 2 }) + th("일계", { cs: 2 }) + th("월계", { cs: 2 }) + th("누계", { cs: 2 }) + th("비고", { rs: 2, cs: 2 })]);
    rows.push([20, sub]);
    ML.EVENTS.forEach(function (e) {
      var s = ML.eventStat(e[0], date);
      rows.push([27, th(s.name, { cs: 2 }) + quad({ target: { count: s.target.count, people: s.target.people }, day: s.day, month: s.month, total: s.total }) +
        td(s.today.map(function (x) { return x.title; }).join(", "), { cs: 2, cls: "t-12" })]);
    });
    rows.push([5.25, blank(12)]);
    rows.push([24, th("인력관리", { rs: 2, cs: 2 }) + th(en.A, { cs: 4 }) + th(en.B, { cs: 4 }) + th("보건증 검진일", { rs: 2, cs: 2 })]);
    var sm = { cls: "t-12 tight" };
    rows.push([20.25, th("교육일", sm) + th("이수시간", sm) + th("교육기관", { cs: 2, cls: "t-12 tight" }) + th("교육일", sm) + th("이수시간", sm) + th("교육기관", { cs: 2, cls: "t-12 tight" })]);
    // 교육일은 그해 기록이라 월/일만, 이수시간은 숫자만 (머리글에 단위가 있어요)
    var edu = function (on, e) {
      return on ? td(e.date ? D.slash(e.date) : "", sm) + td(e.hours !== "" && e.hours !== undefined ? String(e.hours) : "", { cls: "num t-12 tight" }) + td(e.place || "", { cs: 2, cls: "t-12 tight" }) :
        td("해당 없음", { cs: 4, cls: "muted-cell t-12 tight" });
    };
    for (var i = 0; i < Math.max(staff.length, 5); i++) {
      var s = staff[i];
      if (!s) { rows.push([24.75, td("", { cs: 2 }) + td("") + td("") + td("", { cs: 2 }) + td("") + td("") + td("", { cs: 2 }) + td("", { cs: 2 })]); continue; }
      var hd = s.healthDate ? D.dot(s.healthDate) : "", dd = s.health.dday;
      // 보건증 재검진 알림(유효기간 30일 전부터, 위생관리 보건증 기록)이 뜬 사람은 남은 날을 빨간 글자로 함께 적어요
      var mark = s.health.level === "warn" || s.health.level === "danger" ? " <span class='red'>" + (dd > 0 ? "D-" + dd : dd === 0 ? "D-day" : "D+" + (-dd)) + "</span>" : "";
      rows.push([24.75, th(s.name + " " + s.role, { cs: 2, cls: "t-12 tight" }) + edu(s.eduA, s.A) + edu(s.eduB, s.B) +
        td(h(hd) + mark, { cs: 2, html: true, cls: "t-12 tight" })]);
    }
    rows.push([5.25, blank(12)]);
    rows.push([54, th("기타사항", { cs: 2 }) + td(log.etc || "", { cs: 10, cls: "left top pre" })]);
    return table(W, rows);
  }

  /* ───────── 밑반찬 배달형 ───────── */
  function sidedishPage(program, date, log, urls) {
    var st = ML.dayStat(program, date), vs = ML.volunteerStat(program, date), m = ML.menuFor(program, date);
    var W = [7.2, 10.2, 1.4, 10.2, 9.6, 8.43, 8.43, 5.1, 8.43, 9.6, 8.43, 8.43, 8.43, 1.5];
    var pairs = (log.pairs || []).filter(function (r) { return r && (r.volunteers || r.users); });
    var pickup = U.splitList(log.pickup);
    var dataRows = Math.max(15, pairs.length, pickup.length);
    var serve = "2. 배달 : " + (log.staffServe || "") + (log.staffPack ? "\n3. 포장 : " + log.staffPack : "");
    var rows = [
      [51.75, td(title(program), { cs: 14, cls: "no-border t-24 bold" })],
      [66.95, td(D.full(date), { cs: 6, cls: "no-border left t-15" }) + blank(2) + td(F.signBox(), { cs: 6, cls: "no-border right", html: true })],
      [10.5, blank(14)],
      [27.95, th("현황", { rs: 5, cls: "vertical" }) + th("수혜자", { rs: 3 }) + th("구분", { cs: 2 }) + th("목표") + th("일계") + th("월계") + th("누계", { cs: 2 }) +
        th("봉사자 활동", { rs: 3 }) + th("일계") + th("월계") + th("누계", { cs: 2 })],
      [27.95, th("횟수", { cs: 2 }) + td(times(st.target.count), { cls: "num" }) + td(times(st.day.times), { cls: "num" }) + td(times(st.month.times), { cls: "num" }) + td(times(st.total.times), { cs: 2, cls: "num" }) +
        td(U.num(vs.day.people) + "명", { rs: 2, cls: "num" }) + td(U.num(vs.month.people) + "명", { rs: 2, cls: "num" }) + td(U.num(vs.total.people) + "명", { rs: 2, cs: 2, cls: "num" })],
      [27.95, th("인원", { cs: 2 }) + td(people(st.target.people), { cls: "num" }) + td(people(st.day.people), { cls: "num" }) + td(people(st.month.people), { cls: "num" }) + td(people(st.total.people), { cs: 2, cls: "num" })],
      [27.95, th("금일메뉴", { rs: 2 }) + th("밑반찬", { cs: 2 }) + td(list(m.items), { cs: 10, cls: "left" })],
      [27.95, th("동절기", { cs: 2 }) + td(list(m.winter), { cs: 10, cls: "left" })],
      [199.5, th("밑반찬\n사진", { cs: 2, cls: "pre" }) + td(photosHtml(urls), { cs: 12, html: true, cls: "cell-photo" })],
      [27.95, th("수행인력현황", { rs: 2, cs: 2 }) + td("1. 조리 : " + (log.staffCook || ""), { cs: 12, cls: "left" })],
      [56.1, td(serve, { cs: 12, cls: "left top pre" })],
      [9.95, th("밑반찬\n배달 현황\n(대체식 포함)", { rs: dataRows + 3, cs: 2, cls: "pre" }) + td("", { cs: 12, cls: "no-border" })],
      [24.95, td("", { cls: "no-border" }) + th(U.deliveryTeamName(), { cs: 2 }) + th("서비스 이용자", { cs: 2 }) + td("", { cs: 2, cls: "no-border" }) + th("직접 수령", { cs: 2 }) + th("서비스 이용자", { cs: 2 }) + td("", { cls: "no-border" })]
    ];
    for (var i = 0; i < dataRows; i++) {
      var p = pairs[i] || {}, pk = pickup[i];
      rows.push([24.95, td("", { cls: "no-border" }) + td(p.volunteers || "", { cs: 2, cls: "t-12" }) + td(p.users || "", { cs: 2, cls: "t-12" }) + td("", { cs: 2, cls: "no-border" }) +
        td(pk ? "직접 수령" : "", { cs: 2, cls: "t-12" }) + td(pk || "", { cs: 2, cls: "t-12" }) + td("", { cls: "no-border" })]);
    }
    rows.push([9.75, td("", { cs: 12, cls: "no-border" })]);
    rows.push([56.1, th("모니터링\n(미수령 사유)", { cs: 2, cls: "pre" }) + td("<대체식 미수령 명단 및 조치사항>\n" + (log.monitoring || ""), { cs: 12, cls: "left top pre" })]);
    return table(W, rows, 199.5);
  }

  function page(program, date) {
    var log = S.getLog(program, date), t = U.template(program);
    if (t === "paid") return Promise.resolve(paidPage(program, date, log));
    return loadPhotos(program, date).then(function (urls) {
      return t === "sidedish" ? sidedishPage(program, date, log, urls) : freePage(program, date, log, urls, t === "basic");
    });
  }

  F.register({
    key: "daily-log",
    name: "운영일지",
    group: "운영일지",
    orientation: "portrait",
    params: ["program", "range"],
    desc: "사업별 운영일지를 기관 서식대로 하루 한 장씩 뽑아요. 저장한 일지만 나와요.",
    pages: function (ctx) {
      var c = ctx || {}, today = U.today();
      var from = D.isDate(c.from) ? c.from : D.isDate(c.date) ? c.date : today;
      var to = D.isDate(c.to) ? c.to : from;
      if (to < from) { var x = from; from = to; to = x; }
      var progs = c.program && U.program(c.program) ? [c.program] : U.programs().map(function (p) { return p.key; });
      if (!progs.length) return ["<p class='form-title'>운영일지</p><p class='form-sub'>운영하는 사업이 없어요. 기관 설정에서 사업을 켜 주세요.</p>"];
      return S.load().then(function () {
        var jobs = [], cut = false;
        progs.forEach(function (pk) {
          Object.keys(S.logs(pk, from, to)).sort().forEach(function (d) {
            if (jobs.length >= MAX_DAYS) { cut = true; return; }
            jobs.push(page(pk, d));
          });
        });
        if (!jobs.length) {
          return ["<p class='form-title'>운영일지</p><p class='form-sub'>" + h(D.md(from) + (to !== from ? " – " + D.md(to) : "")) + "에 저장한 운영일지가 없어요. 운영일지 화면에서 먼저 저장해 주세요.</p>"];
        }
        return Promise.all(jobs).then(function (pages) {
          if (cut) U.toast("한 번에 " + MAX_DAYS + "장까지 뽑아요. 기간을 나눠서 인쇄해 주세요.");
          return pages;
        });
      });
    }
  });
})(window);
