/* 예산·보고 화면 — 지금은 가짜 데이터를 브라우저(localStorage)에 저장합니다.
 * 나중에 Google 스프레드시트 등 서버 저장소로 바꿀 때는 loadState / saveState만 고치면 됩니다.
 */
(function () {
  "use strict";

  /* ===== 기준 정보 (지침 용어 → 영문 약속어) ===== */
  var FUNDS = [
    { key: "city", name: "시보조금" },
    { key: "district", name: "구보조금" },
    { key: "self", name: "자부담" }
  ];
  var PROGRAMS = [
    { key: "dining", name: "경로식당" },
    { key: "lunchbox", name: "도시락" },
    { key: "sidedish", name: "밑반찬" }
  ];
  var EVIDENCE = [
    { key: "inspection", name: "검수조서" },
    { key: "photo", name: "사진" },
    { key: "receipt", name: "영수증" },
    { key: "statement", name: "거래명세서" }
  ];
  // 지출 종류별로 꼭 있어야 하는 증빙
  var CATEGORIES = [
    { key: "food", name: "식재료비", required: ["inspection", "photo", "receipt", "statement"] },
    { key: "supplies", name: "소모품비", required: ["receipt", "statement"] },
    { key: "utility", name: "공공요금", required: ["receipt"] },
    { key: "etc", name: "기타 운영비", required: ["receipt"] }
  ];
  var PAY_METHODS = ["체크카드", "계좌이체", "현금", "기타"];
  var NORMAL_PAY_METHOD = "체크카드";
  var RECEIPT_TYPES = ["카드매출전표", "세금계산서", "계산서", "현금영수증", "간이영수증"];
  var SIMPLE_RECEIPT = "간이영수증";

  var SETTINGS = {
    // 분기 보고 마감: 분기가 끝난 다음 달 며칠까지인지. 구청 지침을 받으면 고칩니다.
    reportDueDay: 15
  };

  var STORAGE_KEY = "todaymeal.budget.v1";

  /* ===== 예시 데이터 (가짜) ===== */
  function seed() {
    var ev = function (keys) {
      var o = {};
      keys.forEach(function (k) { o[k] = k + "_예시.pdf"; });
      return o;
    };
    var all = ["inspection", "photo", "receipt", "statement"];
    return {
      budgets: {
        "2026": {
          dining: { city: 48000000, district: 24000000, self: 6000000 },
          lunchbox: { city: 30000000, district: 15000000, self: 3000000 },
          sidedish: { city: 18000000, district: 9000000, self: 2000000 }
        }
      },
      orders: [
        { id: "o1", no: "PO-2026-07-01", date: "2026-07-01", program: "dining", vendor: "○○농산", items: "쌀, 잡곡", amount: 1860000, inspectedAmount: 1860000 },
        { id: "o2", no: "PO-2026-07-02", date: "2026-07-03", program: "lunchbox", vendor: "△△식품", items: "도시락 용기, 반찬류", amount: 2450000, inspectedAmount: 2380000 },
        { id: "o3", no: "PO-2026-08-01", date: "2026-08-04", program: "sidedish", vendor: "□□축산", items: "돼지고기, 닭고기", amount: 1320000, inspectedAmount: 1320000 },
        { id: "o4", no: "PO-2026-09-01", date: "2026-09-01", program: "dining", vendor: "○○농산", items: "채소류, 과일", amount: 1540000, inspectedAmount: null },
        { id: "o5", no: "PO-2026-10-01", date: "2026-10-05", program: "dining", vendor: "○○농산", items: "쌀, 계란", amount: 1720000, inspectedAmount: 1720000 }
      ],
      expenses: [
        { id: "e1", program: "dining", fund: "city", category: "food", orderId: "", spentDate: "2026-04-08", withdrawDate: "2026-04-09", amount: 9800000, payee: "○○농산", purpose: "경로식당 2분기 식재료 구입", detail: "쌀, 잡곡, 채소류", payMethod: "체크카드", receiptType: "카드매출전표", evidence: ev(all), exception: null },
        { id: "e2", program: "lunchbox", fund: "district", category: "food", orderId: "", spentDate: "2026-05-12", withdrawDate: "2026-05-12", amount: 6400000, payee: "△△식품", purpose: "도시락 2분기 반찬류 구입", detail: "반찬류 일괄", payMethod: "체크카드", receiptType: "카드매출전표", evidence: ev(all), exception: null },
        { id: "e3", program: "dining", fund: "city", category: "food", orderId: "o1", spentDate: "2026-07-02", withdrawDate: "2026-07-03", amount: 1860000, payee: "○○농산", purpose: "경로식당 7월 쌀·잡곡 구입", detail: "쌀 20kg×30, 잡곡 5kg×12", payMethod: "체크카드", receiptType: "카드매출전표", evidence: ev(all), exception: null },
        { id: "e4", program: "lunchbox", fund: "city", category: "food", orderId: "o2", spentDate: "2026-07-04", withdrawDate: "2026-07-06", amount: 2380000, payee: "△△식품", purpose: "도시락 7월 반찬류·용기 구입", detail: "반찬류, 3칸 용기 500개", payMethod: "계좌이체", receiptType: "세금계산서", evidence: ev(all),
          exception: { reason: "업체가 카드 결제를 받지 않아 계좌이체", proof: "업체 카드단말기 미보유 확인서.pdf", reportDate: "2026-07-07", approval: "승인", approvalDate: "2026-07-09", docNo: "복지정책과-2311" } },
        { id: "e5", program: "dining", fund: "district", category: "supplies", orderId: "", spentDate: "2026-07-15", withdrawDate: "2026-07-15", amount: 184000, payee: "◇◇마트", purpose: "경로식당 위생 소모품 구입", detail: "위생장갑, 앞치마, 세제", payMethod: "체크카드", receiptType: "카드매출전표", evidence: ev(["receipt"]), exception: null },
        { id: "e6", program: "sidedish", fund: "city", category: "food", orderId: "o3", spentDate: "2026-08-05", withdrawDate: "2026-08-05", amount: 1320000, payee: "□□축산", purpose: "밑반찬 8월 육류 구입", detail: "돼지고기 40kg, 닭고기 30kg", payMethod: "체크카드", receiptType: "카드매출전표", evidence: ev(["inspection", "receipt", "statement"]), exception: null },
        { id: "e7", program: "sidedish", fund: "self", category: "food", orderId: "", spentDate: "2026-08-19", withdrawDate: "2026-08-19", amount: 86000, payee: "○○시장 상인", purpose: "밑반찬 양념류 긴급 구입", detail: "고춧가루, 참기름", payMethod: "현금", receiptType: "간이영수증", evidence: ev(["photo", "receipt"]),
          exception: { reason: "재래시장 현금 거래만 가능", proof: "", reportDate: "", approval: "대기", approvalDate: "", docNo: "" } },
        { id: "e8", program: "dining", fund: "city", category: "food", orderId: "o4", spentDate: "2026-09-02", withdrawDate: "2026-09-03", amount: 1490000, payee: "○○농산", purpose: "경로식당 9월 채소·과일 구입", detail: "채소류, 사과 10kg×6", payMethod: "체크카드", receiptType: "카드매출전표", evidence: ev(["photo", "receipt", "statement"]), exception: null },
        { id: "e9", program: "lunchbox", fund: "district", category: "utility", orderId: "", spentDate: "2026-09-10", withdrawDate: "2026-09-10", amount: 212000, payee: "한국전력공사", purpose: "도시락 조리실 전기요금(8월분)", detail: "8월 사용분", payMethod: "계좌이체", receiptType: "세금계산서", evidence: ev(["receipt"]),
          exception: { reason: "공공요금 자동이체", proof: "자동이체 약정서.pdf", reportDate: "2026-09-11", approval: "대기", approvalDate: "", docNo: "" } },
        { id: "e10", program: "dining", fund: "self", category: "etc", orderId: "", spentDate: "2026-09-24", withdrawDate: "2026-09-25", amount: 45000, payee: "◎◎인쇄", purpose: "경로식당 이용 안내문 인쇄", detail: "A4 컬러 300장", payMethod: "체크카드", receiptType: "카드매출전표", evidence: {}, exception: null },
        { id: "e11", program: "dining", fund: "city", category: "food", orderId: "o5", spentDate: "2026-10-06", withdrawDate: "2026-10-06", amount: 1720000, payee: "○○농산", purpose: "경로식당 10월 쌀·계란 구입", detail: "쌀 20kg×25, 계란 30구×20", payMethod: "체크카드", receiptType: "카드매출전표", evidence: ev(all), exception: null }
      ]
    };
  }

  /* ===== 저장 ===== */
  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* 저장소를 못 쓰면 예시 데이터로 */ }
    return seed();
  }
  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ }
  }

  var state = loadState();

  /* ===== 도우미 ===== */
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  function h(s) {
    return String(s === null || s === undefined ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function won(n) { return (Math.round(n) || 0).toLocaleString("ko-KR") + "원"; }
  function pct(a, b) { return b > 0 ? Math.round((a / b) * 1000) / 10 : 0; }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function nameOf(list, key) { for (var i = 0; i < list.length; i++) if (list[i].key === key) return list[i].name; return key || ""; }
  function byKey(list, key) { for (var i = 0; i < list.length; i++) if (list[i].key === key) return list[i]; return null; }
  function uid(p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function todayIso() { var d = new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function chip(cls, text) { return '<span class="chip ' + cls + '">' + h(text) + "</span>"; }

  /* ===== 기간 ===== */
  var period = (function () {
    var d = new Date();
    var y = d.getFullYear(), m = d.getMonth() + 1, q = Math.ceil(m / 3);
    // 분기 첫 달에는 막 끝난 분기를 보고하는 시기이므로 이전 분기를 먼저 보여 줘요.
    if (m % 3 === 1) { q -= 1; if (q === 0) { q = 4; y -= 1; } }
    return { year: y, quarter: q };
  })();

  function qRange(y, q) {
    var sm = q * 3 - 2, em = q * 3;
    var last = new Date(y, em, 0).getDate();
    return { start: y + "-" + pad(sm) + "-01", end: y + "-" + pad(em) + "-" + pad(last), label: y + "년 " + q + "분기", months: sm + "~" + em + "월" };
  }
  function cur() { return qRange(period.year, period.quarter); }
  function inRange(date, r) { return !!date && date >= r.start && date <= r.end; }
  function yearToEnd(date, r) { return !!date && date >= period.year + "-01-01" && date <= r.end; }
  function dueDate() {
    var y = period.year, m = period.quarter * 3 + 1;
    if (m > 12) { m = 1; y += 1; }
    return y + "-" + pad(m) + "-" + pad(SETTINGS.reportDueDay);
  }

  /* ===== 계산 ===== */
  function budgetOf(program, fund) {
    var y = state.budgets[String(period.year)] || {};
    return (y[program] && y[program][fund]) || 0;
  }
  function sum(list) { return list.reduce(function (s, e) { return s + (Number(e.amount) || 0); }, 0); }
  function quarterExpenses() { var r = cur(); return state.expenses.filter(function (e) { return inRange(e.withdrawDate, r); }); }
  function ytdExpenses() { var r = cur(); return state.expenses.filter(function (e) { return yearToEnd(e.withdrawDate, r); }); }
  function sortByWithdraw(list) {
    return list.slice().sort(function (a, b) { return (a.withdrawDate || "").localeCompare(b.withdrawDate || "") || (a.spentDate || "").localeCompare(b.spentDate || ""); });
  }

  function missingEvidence(e) {
    var cat = byKey(CATEGORIES, e.category);
    var req = cat ? cat.required : ["receipt"];
    var ev = e.evidence || {};
    return req.filter(function (k) { return !ev[k]; });
  }
  function isException(e) { return e.payMethod !== NORMAL_PAY_METHOD || e.receiptType === SIMPLE_RECEIPT; }
  function exceptionWhy(e) {
    var w = [];
    if (e.payMethod !== NORMAL_PAY_METHOD) w.push(e.payMethod + " 지출");
    if (e.receiptType === SIMPLE_RECEIPT) w.push("간이영수증");
    return w.join(" · ");
  }
  // 예외 지출 진행 상태
  function exceptionStatus(e) {
    var x = e.exception || {};
    var lacks = [];
    if (!x.reason) lacks.push("사유");
    if (!x.proof) lacks.push("소명자료");
    if (!x.reportDate) lacks.push("구청 보고");
    if (lacks.length && (!x.reason || !x.proof)) return { cls: "chip-danger", text: "소명 미비", lacks: lacks };
    if (!x.reportDate) return { cls: "chip-warn", text: "구청 보고 전", lacks: lacks };
    if (x.approval === "반려") return { cls: "chip-danger", text: "반려", lacks: lacks };
    if (x.approval !== "승인" || !x.approvalDate) return { cls: "chip-warn", text: "승인 대기", lacks: x.approval === "승인" ? ["승인일"] : [] };
    return { cls: "chip-ok", text: "승인 완료", lacks: [] };
  }

  function orderSettlement(o) {
    var linked = state.expenses.filter(function (e) { return e.orderId === o.id; });
    var settled = sum(linked);
    var base = o.inspectedAmount !== null && o.inspectedAmount !== undefined && o.inspectedAmount !== "" ? Number(o.inspectedAmount) : Number(o.amount);
    var diff = base - settled;
    var status;
    if (!linked.length) status = { cls: "chip-none", text: "미정산" };
    else if (diff === 0) status = { cls: "chip-ok", text: "정산 완료" };
    else status = { cls: "chip-warn", text: "차액 확인" };
    return { linked: linked, settled: settled, base: base, diff: diff, status: status };
  }

  /* ===== 보고서 행 만들기 (화면 미리 보기·엑셀이 같은 내용을 씀) =====
   * 구청 양식 지침을 받으면 이 부분의 열 이름·순서만 고치면 됩니다.
   */
  var REPORTS = {
    application: {
      title: "보조금 신청서",
      desc: "사업별·재원별 교부 신청액이에요. 교부액 입력 값을 그대로 써요.",
      build: function () {
        var rows = [["사업", "시보조금", "구보조금", "자부담", "합계"]];
        var tot = { city: 0, district: 0, self: 0 };
        PROGRAMS.forEach(function (p) {
          var r = [p.name], s = 0;
          FUNDS.forEach(function (f) { var v = budgetOf(p.key, f.key); r.push(v); s += v; tot[f.key] += v; });
          r.push(s);
          rows.push(r);
        });
        rows.push([{ v: "합계", b: true }, { v: tot.city, b: true }, { v: tot.district, b: true }, { v: tot.self, b: true }, { v: tot.city + tot.district + tot.self, b: true }]);
        return { title: period.year + "년 보조금 신청서", rows: rows, cols: [16, 16, 16, 16, 16] };
      }
    },
    settlement: {
      title: "보조금 정산서",
      desc: "재원·사업별 교부액, 이번 분기 집행액, 누계 집행액, 잔액과 집행률이에요.",
      build: function () {
        var q = quarterExpenses(), y = ytdExpenses();
        var rows = [["재원", "사업", "교부액", "분기 집행액", "누계 집행액", "잔액", "집행률(%)"]];
        var T = { b: 0, q: 0, y: 0 };
        FUNDS.forEach(function (f) {
          var F = { b: 0, q: 0, y: 0 };
          PROGRAMS.forEach(function (p) {
            var b = budgetOf(p.key, f.key);
            var qa = sum(q.filter(function (e) { return e.fund === f.key && e.program === p.key; }));
            var ya = sum(y.filter(function (e) { return e.fund === f.key && e.program === p.key; }));
            rows.push([f.name, p.name, b, qa, ya, b - ya, pct(ya, b)]);
            F.b += b; F.q += qa; F.y += ya;
          });
          rows.push([{ v: f.name + " 소계", b: true }, "", { v: F.b, b: true }, { v: F.q, b: true }, { v: F.y, b: true }, { v: F.b - F.y, b: true }, { v: pct(F.y, F.b), b: true }]);
          T.b += F.b; T.q += F.q; T.y += F.y;
        });
        rows.push([{ v: "총계", b: true }, "", { v: T.b, b: true }, { v: T.q, b: true }, { v: T.y, b: true }, { v: T.b - T.y, b: true }, { v: pct(T.y, T.b), b: true }]);
        return { title: cur().label + " 보조금 정산서", rows: rows, cols: [16, 12, 16, 16, 16, 16, 11] };
      }
    },
    district: {
      title: "구청 보고양식",
      desc: "분기 지출 내역을 통장 출금일 순으로 정리하고, 증빙과 예외 지출 승인 기록을 함께 붙여요.",
      build: function () {
        var head = ["번호", "통장 출금일", "지출 일자", "사업", "재원", "지출 종류", "지급목적", "지급대상", "내역", "금액", "결제 방법", "증빙 종류"]
          .concat(EVIDENCE.map(function (x) { return x.name; }))
          .concat(["예외 구분", "사유", "소명자료", "구청 보고일", "승인 상태", "승인일", "승인 문서번호"]);
        var rows = [head];
        var list = sortByWithdraw(quarterExpenses());
        list.forEach(function (e, i) {
          var ev = e.evidence || {}, x = isException(e) ? (e.exception || {}) : null;
          var req = (byKey(CATEGORIES, e.category) || { required: [] }).required;
          rows.push([i + 1, e.withdrawDate, e.spentDate, nameOf(PROGRAMS, e.program), nameOf(FUNDS, e.fund), nameOf(CATEGORIES, e.category),
            e.purpose, e.payee, e.detail, Number(e.amount), e.payMethod, e.receiptType]
            .concat(EVIDENCE.map(function (k) { return ev[k.key] ? "O" : (req.indexOf(k.key) >= 0 ? "누락" : "-"); }))
            .concat(x ? [exceptionWhy(e), x.reason || "", x.proof || "", x.reportDate || "", x.approval || "대기", x.approvalDate || "", x.docNo || ""] : ["", "", "", "", "", "", ""]));
        });
        var total = [{ v: "합계", b: true }, "", "", "", "", "", "", "", "", { v: sum(list), b: true }];
        rows.push(total);
        return { title: cur().label + " 구청 보고 (지출 내역)", rows: rows,
          cols: [6, 12, 12, 10, 10, 11, 30, 16, 28, 14, 10, 13, 9, 9, 9, 10, 18, 26, 26, 12, 10, 12, 18] };
      }
    }
  };

  function orderSheet() {
    var r = cur();
    var rows = [["발주번호", "발주일", "사업", "업체", "품목", "발주 금액", "검수 금액", "정산(지출) 금액", "차액", "상태", "연결 지출 출금일"]];
    state.orders.filter(function (o) { return inRange(o.date, r); })
      .sort(function (a, b) { return a.date.localeCompare(b.date); })
      .forEach(function (o) {
        var s = orderSettlement(o);
        rows.push([o.no, o.date, nameOf(PROGRAMS, o.program), o.vendor, o.items, Number(o.amount),
          o.inspectedAmount === null || o.inspectedAmount === "" || o.inspectedAmount === undefined ? "" : Number(o.inspectedAmount),
          s.settled, s.diff, s.status.text, s.linked.map(function (e) { return e.withdrawDate; }).join(", ")]);
      });
    return { name: "발주정산", rows: rows, cols: [16, 12, 10, 14, 24, 14, 14, 16, 12, 10, 18] };
  }

  function evidenceSheet() {
    var rows = [["통장 출금일", "지급목적", "금액", "필요한 증빙", "누락 증빙", "상태"]];
    sortByWithdraw(quarterExpenses()).forEach(function (e) {
      var req = (byKey(CATEGORIES, e.category) || { required: [] }).required;
      var miss = missingEvidence(e);
      rows.push([e.withdrawDate, e.purpose, Number(e.amount), req.map(function (k) { return nameOf(EVIDENCE, k); }).join(", "),
        miss.map(function (k) { return nameOf(EVIDENCE, k); }).join(", "), miss.length ? "증빙 누락" : "완료"]);
    });
    return { name: "증빙점검", rows: rows, cols: [12, 32, 14, 32, 24, 10] };
  }

  function titled(rep, name) {
    var b = rep.build();
    var rows = [[{ v: b.title, b: true }], ["기관: ○○노인복지관", "", "작성일: " + todayIso()], []].concat(b.rows);
    return { name: name || rep.title, rows: rows, cols: b.cols, header: 0, headRow: 3 };
  }
  // 제목 줄이 붙은 시트에서 열 이름 줄을 굵게
  function boldRow(sheet, idx) {
    sheet.rows[idx] = sheet.rows[idx].map(function (c) { return { v: c, b: true }; });
    return sheet;
  }
  function reportSheet(key, name) { var s = titled(REPORTS[key], name); return boldRow(s, s.headRow); }

  function fileStamp() { return period.year + "년_" + period.quarter + "분기"; }

  function exportAll() {
    var sheets = [
      reportSheet("settlement", "정산서"),
      reportSheet("district", "구청보고_지출내역"),
      boldRow(Object.assign(orderSheet(), { header: 0 }), 0),
      boldRow(evidenceSheet(), 0),
      reportSheet("application", "보조금신청서")
    ];
    XlsxLite.download("오늘한끼_예산보고_" + fileStamp() + ".xlsx", sheets);
  }
  function exportOne(key) {
    XlsxLite.download("오늘한끼_" + REPORTS[key].title.replace(/\s/g, "") + "_" + (key === "application" ? period.year + "년" : fileStamp()) + ".xlsx", [reportSheet(key)]);
  }

  /* ===== 화면 그리기 ===== */
  function renderSummary() {
    var r = cur();
    var totalBudget = 0;
    PROGRAMS.forEach(function (p) { FUNDS.forEach(function (f) { totalBudget += budgetOf(p.key, f.key); }); });
    var q = quarterExpenses(), y = ytdExpenses();
    var qa = sum(q), ya = sum(y);
    var missing = q.filter(function (e) { return missingEvidence(e).length; }).length;
    var pending = q.filter(function (e) { return isException(e) && exceptionStatus(e).cls !== "chip-ok"; }).length;
    var due = dueDate();
    var days = Math.round((new Date(due + "T00:00:00") - new Date(todayIso() + "T00:00:00")) / 86400000);
    var dText = days > 0 ? "D-" + days : days === 0 ? "D-day" : Math.abs(days) + "일 지남";

    $("#summary").innerHTML =
      '<article class="card stat-card">' +
        '<p class="stat-label">' + period.year + "년 교부액 합계</p>" +
        '<p class="display-l">' + won(totalBudget) + "</p>" +
        "<p class=\"muted\">" + r.months + "까지 누계 집행률 " + pct(ya, totalBudget) + "%</p>" +
      "</article>" +
      '<article class="card stat-card">' +
        '<p class="stat-label">' + r.label + " 집행액</p>" +
        '<p class="title">' + won(qa) + "</p>" +
        '<p class="muted">잔액 ' + won(totalBudget - ya) + " · 지출 " + q.length + "건</p>" +
      "</article>" +
      '<article class="card-yellow stat-card">' +
        '<p class="stat-label">증빙 누락 알림</p>' +
        '<p class="display-m">' + (missing ? "증빙이 빠진 지출<br>" + missing + "건 있어요" : "빠진 증빙이<br>없어요") + "</p>" +
        '<a class="stat-link" href="#ledger" data-goto="ledger" data-filter="missing">바로가기 →</a>' +
      "</article>" +
      '<article class="card-red stat-card">' +
        '<p class="stat-label">' + r.label + " 구청 보고 마감 " + due.slice(5).replace("-", "/") + "</p>" +
        '<p class="display-m">' + dText + "<br>예외 대기 " + pending + "건</p>" +
        '<a class="stat-link" href="#reports" data-goto="reports">바로가기 →</a>' +
      "</article>";

    var badge = $("#nav-badge");
    badge.textContent = pending ? "대기 " + pending : "";
    badge.hidden = !pending;
  }

  function renderBudget() {
    var r = cur();
    $("#budget-desc").textContent = period.year + "년 교부액 기준이에요. 집행액은 통장 출금일로 셈하고, 누계는 " + r.months + "까지예요.";
    var q = quarterExpenses(), y = ytdExpenses();
    var html = "<thead><tr><th>사업</th><th>재원</th><th class='num'>교부액</th><th class='num'>" + period.quarter + "분기 집행액</th><th class='num'>누계 집행액</th><th class='num'>잔액</th><th>집행률</th></tr></thead><tbody>";
    var T = { b: 0, q: 0, y: 0 };
    PROGRAMS.forEach(function (p) {
      var P = { b: 0, q: 0, y: 0 };
      FUNDS.forEach(function (f, i) {
        var b = budgetOf(p.key, f.key);
        var qa = sum(q.filter(function (e) { return e.program === p.key && e.fund === f.key; }));
        var ya = sum(y.filter(function (e) { return e.program === p.key && e.fund === f.key; }));
        P.b += b; P.q += qa; P.y += ya;
        html += "<tr>" + (i === 0 ? "<td rowspan='" + (FUNDS.length + 1) + "' class='card-title nowrap'>" + h(p.name) + "</td>" : "") +
          "<td class='nowrap'>" + h(f.name) + "</td><td class='num'>" + won(b) + "</td><td class='num'>" + won(qa) + "</td><td class='num'>" + won(ya) + "</td>" +
          "<td class='num'>" + won(b - ya) + (b - ya < 0 ? " " + chip("chip-danger", "초과") : "") + "</td>" + rateCell(ya, b) + "</tr>";
      });
      html += "<tr class='group'><td>소계</td><td class='num'>" + won(P.b) + "</td><td class='num'>" + won(P.q) + "</td><td class='num'>" + won(P.y) + "</td><td class='num'>" + won(P.b - P.y) + "</td>" + rateCell(P.y, P.b) + "</tr>";
      T.b += P.b; T.q += P.q; T.y += P.y;
    });
    html += "<tr class='total'><td colspan='2'>총계</td><td class='num'>" + won(T.b) + "</td><td class='num'>" + won(T.q) + "</td><td class='num'>" + won(T.y) + "</td><td class='num'>" + won(T.b - T.y) + "</td>" + rateCell(T.y, T.b) + "</tr></tbody>";
    $("#budget-table").innerHTML = html;

    $("#fund-cards").innerHTML = FUNDS.map(function (f) {
      var b = 0;
      PROGRAMS.forEach(function (p) { b += budgetOf(p.key, f.key); });
      var ya = sum(y.filter(function (e) { return e.fund === f.key; }));
      return '<article class="card fund-card"><h3 class="card-title">' + h(f.name) + "</h3>" +
        "<dl><dt class='muted'>교부액</dt><dd>" + won(b) + "</dd><dt class='muted'>누계 집행액</dt><dd>" + won(ya) + "</dd><dt class='muted'>잔액</dt><dd class='card-title'>" + won(b - ya) + "</dd></dl>" +
        "<div class='progress' role='img' aria-label='집행률 " + pct(ya, b) + "%'><span style='width:" + Math.min(100, pct(ya, b)) + "%'></span></div>" +
        "<p class='muted'>집행률 " + pct(ya, b) + "%</p></article>";
    }).join("");
  }
  function rateCell(a, b) {
    var p = pct(a, b);
    return "<td class='nowrap'>" + p + "%<div class='progress' role='img' aria-label='집행률 " + p + "%'><span style='width:" + Math.min(100, p) + "%'></span></div></td>";
  }

  function renderLedger() {
    var f = $("#ledger-filter");
    var fp = f.program.value, ff = f.fund.value, fs = f.status.value;
    var list = sortByWithdraw(quarterExpenses()).filter(function (e) {
      if (fp && e.program !== fp) return false;
      if (ff && e.fund !== ff) return false;
      if (fs === "missing" && !missingEvidence(e).length) return false;
      if (fs === "exception" && !isException(e)) return false;
      return true;
    });
    var html = "<thead><tr><th>통장 출금일</th><th>지출 일자</th><th>사업 · 재원</th><th>지급목적 · 내역</th><th>지급대상</th><th class='num'>금액</th><th>결제 · 증빙 종류</th><th>증빙 연결</th><th>예외 지출</th><th><span class='visually-hidden'>관리</span></th></tr></thead><tbody>";
    if (!list.length) {
      html += "<tr><td colspan='10' class='empty'>" + cur().label + "에 해당하는 지출이 없어요.</td></tr>";
    }
    list.forEach(function (e) {
      var ev = e.evidence || {};
      var req = (byKey(CATEGORIES, e.category) || { required: [] }).required;
      var evChips = EVIDENCE.filter(function (k) { return req.indexOf(k.key) >= 0 || ev[k.key]; }).map(function (k) {
        return ev[k.key] ? chip("chip-ok", k.name) : chip("chip-danger", k.name + " 없음");
      }).join("");
      var exCell = isException(e) ? (function () { var s = exceptionStatus(e); return chip(s.cls, s.text) + "<span class='sub'>" + h(exceptionWhy(e)) + "</span>"; })() : chip("chip-none", "해당 없음");
      html += "<tr>" +
        "<td class='nowrap'>" + h(e.withdrawDate) + "</td>" +
        "<td class='nowrap'>" + h(e.spentDate) + "</td>" +
        "<td class='nowrap'>" + h(nameOf(PROGRAMS, e.program)) + "<span class='sub'>" + h(nameOf(FUNDS, e.fund)) + " · " + h(nameOf(CATEGORIES, e.category)) + "</span></td>" +
        "<td>" + h(e.purpose) + "<span class='sub'>" + h(e.detail) + "</span></td>" +
        "<td>" + h(e.payee) + "</td>" +
        "<td class='num'>" + won(e.amount) + "</td>" +
        "<td class='nowrap'>" + h(e.payMethod) + "<span class='sub'>" + h(e.receiptType) + "</span></td>" +
        "<td><div class='chips'>" + evChips + "</div></td>" +
        "<td>" + exCell + "</td>" +
        "<td><button type='button' class='btn btn-line' data-edit-expense='" + h(e.id) + "'>수정</button></td>" +
        "</tr>";
    });
    if (list.length) html += "<tr class='total'><td colspan='5'>합계 " + list.length + "건</td><td class='num'>" + won(sum(list)) + "</td><td colspan='4'></td></tr>";
    $("#ledger-table").innerHTML = html + "</tbody>";
  }

  function renderOrders() {
    var r = cur();
    var list = state.orders.filter(function (o) { return inRange(o.date, r); }).sort(function (a, b) { return a.date.localeCompare(b.date); });
    var html = "<thead><tr><th>발주일</th><th>발주번호</th><th>사업</th><th>업체 · 품목</th><th class='num'>발주 금액</th><th class='num'>검수 금액</th><th class='num'>정산(지출) 금액</th><th class='num'>차액</th><th>상태</th><th><span class='visually-hidden'>관리</span></th></tr></thead><tbody>";
    if (!list.length) html += "<tr><td colspan='10' class='empty'>" + r.label + "에 기록된 발주가 없어요.</td></tr>";
    var T = { a: 0, s: 0 };
    list.forEach(function (o) {
      var s = orderSettlement(o);
      T.a += Number(o.amount); T.s += s.settled;
      var insp = o.inspectedAmount === null || o.inspectedAmount === "" || o.inspectedAmount === undefined
        ? chip("chip-warn", "검수 전") : won(o.inspectedAmount);
      html += "<tr><td class='nowrap'>" + h(o.date) + "</td><td class='nowrap'>" + h(o.no) + "</td><td class='nowrap'>" + h(nameOf(PROGRAMS, o.program)) + "</td>" +
        "<td>" + h(o.vendor) + "<span class='sub'>" + h(o.items) + "</span></td>" +
        "<td class='num'>" + won(o.amount) + "</td><td class='num'>" + insp + "</td>" +
        "<td class='num'>" + won(s.settled) + "<span class='sub'>지출 " + s.linked.length + "건</span></td>" +
        "<td class='num'>" + (s.linked.length ? won(s.diff) : "-") + "</td>" +
        "<td>" + chip(s.status.cls, s.status.text) + "</td>" +
        "<td><button type='button' class='btn btn-line' data-edit-order='" + h(o.id) + "'>수정</button></td></tr>";
    });
    if (list.length) html += "<tr class='total'><td colspan='4'>합계 " + list.length + "건</td><td class='num'>" + won(T.a) + "</td><td></td><td class='num'>" + won(T.s) + "</td><td colspan='3'></td></tr>";
    $("#order-table").innerHTML = html + "</tbody>";
  }

  function renderExceptions() {
    var list = sortByWithdraw(quarterExpenses()).filter(isException);
    if (!list.length) {
      $("#exception-list").innerHTML = "<div class='card empty'>" + cur().label + "에는 체크카드 외 지출이나 간이영수증 사용이 없어요.</div>";
      return;
    }
    $("#exception-list").innerHTML = list.map(function (e) {
      var x = e.exception || {}, s = exceptionStatus(e);
      var dd = function (v, empty) { return v ? h(v) : chip("chip-danger", empty || "없음"); };
      return "<article class='card exception-card'>" +
        "<header><div><p class='muted'>" + h(e.withdrawDate) + " 출금 · " + h(nameOf(PROGRAMS, e.program)) + " · " + h(nameOf(FUNDS, e.fund)) + "</p>" +
        "<h3 class='card-title'>" + h(e.purpose) + " — " + won(e.amount) + "</h3></div>" +
        "<div class='chips'>" + chip("chip-warn", exceptionWhy(e)) + " " + chip(s.cls, s.text) + "</div></header>" +
        "<dl>" +
          "<div><dt class='muted'>지급대상</dt><dd>" + h(e.payee) + "</dd></div>" +
          "<div><dt class='muted'>사유</dt><dd>" + dd(x.reason) + "</dd></div>" +
          "<div><dt class='muted'>소명자료</dt><dd>" + dd(x.proof) + "</dd></div>" +
          "<div><dt class='muted'>구청 보고일</dt><dd>" + dd(x.reportDate, "보고 전") + "</dd></div>" +
          "<div><dt class='muted'>승인</dt><dd>" + h(x.approval || "대기") + (x.approvalDate ? " · " + h(x.approvalDate) : "") + (x.docNo ? "<span class='sub'>" + h(x.docNo) + "</span>" : "") + "</dd></div>" +
        "</dl>" +
        "<p><button type='button' class='btn btn-line' data-edit-expense='" + h(e.id) + "'>소명·승인 기록하기</button></p>" +
        "</article>";
    }).join("");
  }

  var previewKey = "settlement";
  function renderReports() {
    var r = cur();
    $("#report-desc").textContent = r.label + "(" + r.months + ") 기준이에요. 미리 보기로 확인한 뒤 엑셀로 내려받아요. 맨 위 ‘분기 엑셀 내려받기’는 모든 보고서를 한 파일에 시트별로 담아요.";
    $("#report-grid").innerHTML = Object.keys(REPORTS).map(function (k) {
      var rep = REPORTS[k];
      return "<article class='card report-card'><h3 class='card-title'>" + h(rep.title) + "</h3><p class='muted'>" + h(rep.desc) + "</p>" +
        "<div class='report-actions'><button type='button' class='btn btn-line' data-preview='" + k + "' aria-pressed='" + (previewKey === k) + "'>미리 보기</button>" +
        "<button type='button' class='btn btn-dark' data-export='" + k + "'>" + h(rep.title) + " 엑셀 받기</button></div></article>";
    }).join("");
    var b = REPORTS[previewKey].build();
    $("#preview-title").textContent = "미리 보기 · " + b.title;
    var rows = b.rows;
    var cell = function (c) { var v = c && typeof c === "object" ? c.v : c; return typeof v === "number" ? (v % 1 ? v.toFixed(1) : v.toLocaleString("ko-KR")) : h(v); };
    var isNum = function (c) { var v = c && typeof c === "object" ? c.v : c; return typeof v === "number"; };
    var bold = function (row) { return row.some(function (c) { return c && typeof c === "object" && c.b; }); };
    var html = "<thead><tr>" + rows[0].map(function (c) { return "<th>" + h(c) + "</th>"; }).join("") + "</tr></thead><tbody>";
    rows.slice(1).forEach(function (row) {
      html += "<tr" + (bold(row) ? " class='total'" : "") + ">" + row.map(function (c) { return "<td class='" + (isNum(c) ? "num" : "") + "'>" + cell(c) + "</td>"; }).join("") + "</tr>";
    });
    if (rows.length === 1) html += "<tr><td colspan='" + rows[0].length + "' class='empty'>이 기간에 해당하는 자료가 없어요.</td></tr>";
    $("#preview-table").innerHTML = html + "</tbody>";
  }

  function renderAll() {
    renderSummary();
    renderBudget();
    renderLedger();
    renderOrders();
    renderExceptions();
    renderReports();
  }

  /* ===== 탭 ===== */
  var TAB_KEYS = ["budget", "ledger", "orders", "exceptions", "reports"];
  function selectTab(key, focus) {
    TAB_KEYS.forEach(function (k) {
      var t = $("#tab-" + k), on = k === key;
      t.setAttribute("aria-selected", on);
      t.tabIndex = on ? 0 : -1;
      $("#panel-" + k).hidden = !on;
      if (on && focus) t.focus();
    });
  }

  /* ===== 지출 기록 창 ===== */
  function fillSelect(sel, items, current) {
    sel.innerHTML = items.map(function (it) {
      var v = typeof it === "string" ? it : it.key, n = typeof it === "string" ? it : it.name;
      return "<option value='" + h(v) + "'" + (v === current ? " selected" : "") + ">" + h(n) + "</option>";
    }).join("");
  }

  function renderEvidenceInputs(e) {
    var f = $("#form-expense");
    var cat = byKey(CATEGORIES, f.category.value) || CATEGORIES[0];
    var ev = (e && e.evidence) || collectEvidence();
    $("#evidence-help").textContent = cat.name + "는 " + cat.required.map(function (k) { return nameOf(EVIDENCE, k); }).join("·") + "이(가) 꼭 있어야 해요. 파일을 고르거나 보관 위치를 적으면 연결돼요.";
    $("#evidence-inputs").innerHTML = EVIDENCE.map(function (k) {
      var need = cat.required.indexOf(k.key) >= 0;
      return "<div class='evidence-item'>" +
        "<div class='evidence-name'><span class='card-title'>" + h(k.name) + "</span>" + (need ? chip("chip-warn", "필수") : chip("chip-none", "선택")) + "</div>" +
        "<label class='field'>파일명 또는 보관 위치<input class='input' type='text' name='ev_" + k.key + "' value='" + h(ev[k.key] || "") + "' placeholder='예) 2026-10 검수조서.pdf'></label>" +
        "<label class='field'>파일 고르기<input type='file' data-ev-file='" + k.key + "' accept='image/*,.pdf,.hwp,.hwpx,.xlsx,.xls,.jpg,.png'></label>" +
        "</div>";
    }).join("");
  }
  function collectEvidence() {
    var o = {};
    EVIDENCE.forEach(function (k) {
      var inp = $("#form-expense [name='ev_" + k.key + "']");
      if (inp && inp.value.trim()) o[k.key] = inp.value.trim();
    });
    return o;
  }
  function toggleExceptionFields() {
    var f = $("#form-expense");
    $("#exception-fields").hidden = !isException({ payMethod: f.payMethod.value, receiptType: f.receiptType.value });
  }
  function fillOrderOptions(current) {
    var sel = $("#form-expense").orderId;
    sel.innerHTML = "<option value=''>없음</option>" + state.orders.slice().sort(function (a, b) { return b.date.localeCompare(a.date); }).map(function (o) {
      return "<option value='" + h(o.id) + "'" + (o.id === current ? " selected" : "") + ">" + h(o.no + " · " + o.vendor + " · " + won(o.amount)) + "</option>";
    }).join("");
  }

  function openExpense(id) {
    var e = id ? state.expenses.filter(function (x) { return x.id === id; })[0] : null;
    var f = $("#form-expense");
    f.reset();
    $("#expense-error").textContent = "";
    $$("[aria-invalid]", f).forEach(function (el) { el.removeAttribute("aria-invalid"); });
    fillSelect(f.program, PROGRAMS, e ? e.program : PROGRAMS[0].key);
    fillSelect(f.fund, FUNDS, e ? e.fund : FUNDS[0].key);
    fillSelect(f.category, CATEGORIES, e ? e.category : CATEGORIES[0].key);
    fillSelect(f.payMethod, PAY_METHODS, e ? e.payMethod : NORMAL_PAY_METHOD);
    fillSelect(f.receiptType, RECEIPT_TYPES, e ? e.receiptType : RECEIPT_TYPES[0]);
    fillOrderOptions(e ? e.orderId : "");
    f.id.value = e ? e.id : "";
    f.spentDate.value = e ? e.spentDate : todayIso();
    f.withdrawDate.value = e ? e.withdrawDate : todayIso();
    f.amount.value = e ? e.amount : "";
    f.payee.value = e ? e.payee : "";
    f.purpose.value = e ? e.purpose : "";
    f.detail.value = e ? e.detail : "";
    var x = (e && e.exception) || {};
    f.exReason.value = x.reason || "";
    f.exProof.value = x.proof || "";
    f.exReportDate.value = x.reportDate || "";
    f.exApproval.value = x.approval || "대기";
    f.exApprovalDate.value = x.approvalDate || "";
    f.exDocNo.value = x.docNo || "";
    renderEvidenceInputs(e || { evidence: {} });
    toggleExceptionFields();
    $("#dlg-expense-title").textContent = e ? "지출 기록 고치기" : "지출 기록";
    $("#btn-delete-expense").hidden = !e;
    $("#dlg-expense").showModal();
  }

  function saveExpense(ev) {
    ev.preventDefault();
    var f = $("#form-expense");
    var need = ["spentDate", "withdrawDate", "amount", "payee", "purpose"];
    var bad = need.filter(function (n) { return !String(f[n].value).trim() || (n === "amount" && !(Number(f.amount.value) > 0)); });
    $$("[aria-invalid]", f).forEach(function (el) { el.removeAttribute("aria-invalid"); });
    bad.forEach(function (n) { f[n].setAttribute("aria-invalid", "true"); });
    if (bad.length) {
      $("#expense-error").textContent = "빠진 칸이 있어요: " + bad.map(function (n) { return f[n].closest("label").firstChild.textContent.trim(); }).join(", ");
      f[bad[0]].focus();
      return;
    }
    if (f.withdrawDate.value < f.spentDate.value) {
      f.withdrawDate.setAttribute("aria-invalid", "true");
      $("#expense-error").textContent = "통장 출금일이 지출 일자보다 빨라요. 날짜를 확인해 주세요.";
      f.withdrawDate.focus();
      return;
    }
    var data = {
      id: f.id.value || uid("e"),
      program: f.program.value, fund: f.fund.value, category: f.category.value, orderId: f.orderId.value,
      spentDate: f.spentDate.value, withdrawDate: f.withdrawDate.value, amount: Math.round(Number(f.amount.value)),
      payee: f.payee.value.trim(), purpose: f.purpose.value.trim(), detail: f.detail.value.trim(),
      payMethod: f.payMethod.value, receiptType: f.receiptType.value,
      evidence: collectEvidence(), exception: null
    };
    if (isException(data)) {
      data.exception = {
        reason: f.exReason.value.trim(), proof: f.exProof.value.trim(), reportDate: f.exReportDate.value,
        approval: f.exApproval.value, approvalDate: f.exApprovalDate.value, docNo: f.exDocNo.value.trim()
      };
    }
    var i = state.expenses.findIndex(function (x) { return x.id === data.id; });
    if (i >= 0) state.expenses[i] = data; else state.expenses.push(data);
    saveState();
    $("#dlg-expense").close();
    renderAll();
  }

  /* ===== 발주 기록 창 ===== */
  function openOrder(id) {
    var o = id ? state.orders.filter(function (x) { return x.id === id; })[0] : null;
    var f = $("#form-order");
    f.reset();
    $("#order-error").textContent = "";
    fillSelect(f.program, PROGRAMS, o ? o.program : PROGRAMS[0].key);
    f.id.value = o ? o.id : "";
    f.no.value = o ? o.no : "";
    f.date.value = o ? o.date : todayIso();
    f.vendor.value = o ? o.vendor : "";
    f.items.value = o ? o.items : "";
    f.amount.value = o ? o.amount : "";
    f.inspectedAmount.value = o && o.inspectedAmount !== null && o.inspectedAmount !== undefined ? o.inspectedAmount : "";
    $("#dlg-order-title").textContent = o ? "발주 기록 고치기" : "발주 기록";
    $("#btn-delete-order").hidden = !o;
    $("#dlg-order").showModal();
  }
  function saveOrder(ev) {
    ev.preventDefault();
    var f = $("#form-order");
    var need = ["no", "date", "vendor", "items", "amount"];
    var bad = need.filter(function (n) { return !String(f[n].value).trim() || (n === "amount" && !(Number(f.amount.value) > 0)); });
    $$("[aria-invalid]", f).forEach(function (el) { el.removeAttribute("aria-invalid"); });
    bad.forEach(function (n) { f[n].setAttribute("aria-invalid", "true"); });
    if (bad.length) {
      $("#order-error").textContent = "빠진 칸이 있어요: " + bad.map(function (n) { return f[n].closest("label").firstChild.textContent.trim(); }).join(", ");
      f[bad[0]].focus();
      return;
    }
    var data = {
      id: f.id.value || uid("o"), no: f.no.value.trim(), date: f.date.value, program: f.program.value,
      vendor: f.vendor.value.trim(), items: f.items.value.trim(), amount: Math.round(Number(f.amount.value)),
      inspectedAmount: f.inspectedAmount.value === "" ? null : Math.round(Number(f.inspectedAmount.value))
    };
    var i = state.orders.findIndex(function (x) { return x.id === data.id; });
    if (i >= 0) state.orders[i] = data; else state.orders.push(data);
    saveState();
    $("#dlg-order").close();
    renderAll();
  }

  /* ===== 교부액 입력 창 ===== */
  function openBudget() {
    $("#budget-help").textContent = period.year + "년 사업별·재원별 교부액을 원 단위로 적어요.";
    var html = "<thead><tr><th>사업</th>" + FUNDS.map(function (f) { return "<th>" + h(f.name) + "</th>"; }).join("") + "</tr></thead><tbody>";
    PROGRAMS.forEach(function (p) {
      html += "<tr><td class='card-title nowrap'>" + h(p.name) + "</td>" + FUNDS.map(function (f) {
        return "<td><label class='field'><span class='visually-hidden'>" + h(p.name + " " + f.name) + "</span>" +
          "<input class='input' type='number' min='0' step='1' inputmode='numeric' name='b_" + p.key + "_" + f.key + "' value='" + budgetOf(p.key, f.key) + "'></label></td>";
      }).join("") + "</tr>";
    });
    $("#budget-input-table").innerHTML = html + "</tbody>";
    $("#dlg-budget").showModal();
  }
  function saveBudget(ev) {
    ev.preventDefault();
    var y = String(period.year);
    state.budgets[y] = state.budgets[y] || {};
    PROGRAMS.forEach(function (p) {
      state.budgets[y][p.key] = state.budgets[y][p.key] || {};
      FUNDS.forEach(function (f) {
        var v = Math.max(0, Math.round(Number($("#form-budget [name='b_" + p.key + "_" + f.key + "']").value) || 0));
        state.budgets[y][p.key][f.key] = v;
      });
    });
    saveState();
    $("#dlg-budget").close();
    renderAll();
  }

  /* ===== 시작 ===== */
  function init() {
    // 연도 선택
    var years = {};
    years[new Date().getFullYear()] = 1;
    Object.keys(state.budgets).forEach(function (y) { years[y] = 1; });
    state.expenses.forEach(function (e) { if (e.withdrawDate) years[e.withdrawDate.slice(0, 4)] = 1; });
    var ys = Object.keys(years).map(Number).sort();
    if (ys.indexOf(period.year) < 0) ys.push(period.year);
    $("#sel-year").innerHTML = ys.map(function (y) { return "<option value='" + y + "'" + (y === period.year ? " selected" : "") + ">" + y + "년</option>"; }).join("");
    $("#sel-quarter").value = String(period.quarter);
    $("#sel-year").addEventListener("change", function () { period.year = Number(this.value); renderAll(); });
    $("#sel-quarter").addEventListener("change", function () { period.quarter = Number(this.value); renderAll(); });

    // 거르기 선택지
    var lf = $("#ledger-filter");
    lf.program.insertAdjacentHTML("beforeend", PROGRAMS.map(function (p) { return "<option value='" + p.key + "'>" + h(p.name) + "</option>"; }).join(""));
    lf.fund.insertAdjacentHTML("beforeend", FUNDS.map(function (p) { return "<option value='" + p.key + "'>" + h(p.name) + "</option>"; }).join(""));
    lf.addEventListener("change", renderLedger);
    lf.addEventListener("submit", function (e) { e.preventDefault(); });

    // 탭
    TAB_KEYS.forEach(function (k, i) {
      var t = $("#tab-" + k);
      t.addEventListener("click", function () { selectTab(k); });
      t.addEventListener("keydown", function (e) {
        var n = null;
        if (e.key === "ArrowRight") n = TAB_KEYS[(i + 1) % TAB_KEYS.length];
        if (e.key === "ArrowLeft") n = TAB_KEYS[(i - 1 + TAB_KEYS.length) % TAB_KEYS.length];
        if (e.key === "Home") n = TAB_KEYS[0];
        if (e.key === "End") n = TAB_KEYS[TAB_KEYS.length - 1];
        if (n) { e.preventDefault(); selectTab(n, true); }
      });
    });

    // 클릭 위임
    document.addEventListener("click", function (e) {
      var t = e.target.closest("[data-goto],[data-edit-expense],[data-edit-order],[data-preview],[data-export],[data-close]");
      if (!t) return;
      if (t.hasAttribute("data-goto")) {
        e.preventDefault();
        if (t.getAttribute("data-filter")) { lf.status.value = t.getAttribute("data-filter"); renderLedger(); }
        selectTab(t.getAttribute("data-goto"), true);
      } else if (t.hasAttribute("data-edit-expense")) {
        openExpense(t.getAttribute("data-edit-expense"));
      } else if (t.hasAttribute("data-edit-order")) {
        openOrder(t.getAttribute("data-edit-order"));
      } else if (t.hasAttribute("data-preview")) {
        previewKey = t.getAttribute("data-preview");
        renderReports();
        $("#preview-title").scrollIntoView({ behavior: "smooth", block: "start" });
      } else if (t.hasAttribute("data-export")) {
        exportOne(t.getAttribute("data-export"));
      } else if (t.hasAttribute("data-close")) {
        t.closest("dialog").close();
      }
    });

    $("#btn-export-all").addEventListener("click", exportAll);
    $("#btn-add-expense").addEventListener("click", function () { openExpense(null); });
    $("#btn-add-order").addEventListener("click", function () { openOrder(null); });
    $("#btn-edit-budget").addEventListener("click", openBudget);
    $("#form-expense").addEventListener("submit", saveExpense);
    $("#form-order").addEventListener("submit", saveOrder);
    $("#form-budget").addEventListener("submit", saveBudget);

    var fe = $("#form-expense");
    fe.category.addEventListener("change", function () { renderEvidenceInputs(null); });
    fe.payMethod.addEventListener("change", toggleExceptionFields);
    fe.receiptType.addEventListener("change", toggleExceptionFields);
    $("#evidence-inputs").addEventListener("change", function (e) {
      var k = e.target.getAttribute("data-ev-file");
      if (k && e.target.files && e.target.files[0]) $("#form-expense [name='ev_" + k + "']").value = e.target.files[0].name;
    });

    $("#btn-delete-expense").addEventListener("click", function () {
      var id = fe.id.value;
      if (!id || !confirm("이 지출 기록을 지울까요? 되돌릴 수 없어요.")) return;
      state.expenses = state.expenses.filter(function (x) { return x.id !== id; });
      saveState(); $("#dlg-expense").close(); renderAll();
    });
    $("#btn-delete-order").addEventListener("click", function () {
      var id = $("#form-order").id.value;
      if (!id || !confirm("이 발주 기록을 지울까요? 연결된 지출은 발주번호만 빠져요.")) return;
      state.orders = state.orders.filter(function (x) { return x.id !== id; });
      state.expenses.forEach(function (x) { if (x.orderId === id) x.orderId = ""; });
      saveState(); $("#dlg-order").close(); renderAll();
    });
    $("#btn-reset").addEventListener("click", function () {
      if (!confirm("지금까지 입력한 내용을 지우고 예시 데이터로 되돌릴까요?")) return;
      state = seed(); saveState(); renderAll();
    });

    renderAll();
  }

  init();
})();
