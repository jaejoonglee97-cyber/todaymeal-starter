/* 예산·보고 화면 — 근거: 2026년 저소득 어르신 급식지원사업 운영지침(회계관리), 구청 분기 정산서 서식, 월별 급식 정산서
 *
 * - 지출 장부: 통장 출금일 순. 물품검수조서·사진·증빙, 체크카드 외 지출 소명·구청 보고, 간이영수증 소명·승인
 * - 교부·인원: 교부(수령)액·이자, 사업별 이용 인원, 연초 이월액
 * - 월별 정산서 / 분기 정산서: 위 기록으로 자동 계산 (이월액 = 앞 기간 잔액)
 * 기관마다 다른 값(사업 구분, 7% 한도, 예외 사유, 증빙 종류)은 기관 설정(settings/budget.js)에서 읽어요.
 * 지금은 가짜 데이터를 브라우저(localStorage)에 기관별로 저장해요.
 */
(function () {
  "use strict";

  /* ===== 기관 설정 (Supabase 를 쓰면 로그인 뒤 org_settings 에서 읽어요) ===== */
  var ORG, LINES, LIMIT_RATE, EXCEPTIONS, EVIDENCE, DUE_DAY, FUNDS, STORAGE_KEY;
  var S = function (k) { return TodayMeal.setting("budget." + k); };
  function loadConfig() {
    ORG = TodayMeal.org();
    LINES = (S("lines") || []).filter(function (l) { return l.name; });
    LIMIT_RATE = Number(S("limitRate")) || 0;
    EXCEPTIONS = (S("exceptions") || []).map(function (x) { return x.name; }).filter(Boolean);
    EVIDENCE = (S("evidence") || []).map(function (x) { return x.name; }).filter(Boolean);
    DUE_DAY = Number(S("dueDay")) || 10;
    FUNDS = ORG.funds || [];
    STORAGE_KEY = "todaymeal.budget.v6." + ORG.id;
  }
  var SIMPLE_RECEIPT = "간이영수증";
  var CARD_SLIP = "카드매출전표";
  var STATEMENT = "거래명세서";
  var DEPOSIT = "입금내역서";

  /* 비목 → 구청 서식의 집행 칸. limited 는 7% 한도에 들어가는 비목 (지침 회계 6번) */
  var CATS = [
    { key: "food", name: "식재료구입비", col: "food", group: "base", inspect: "식자재구매", photo: true },
    { key: "nonfood", name: "운영물품 구입", col: "nonfood", group: "base", inspect: "물품구매", limited: true },
    { key: "health", name: "종사자 건강진단비", col: "nonfood", group: "base", inspect: "종사자 건강진단비", limited: true },
    { key: "allowance", name: "조리보조원·배달 수당", col: "nonfood", group: "base", limited: true },
    { key: "consult", name: "영양사 자문료", col: "nonfood", group: "base" },
    { key: "special", name: "특식비", col: "special", group: "special", inspect: "식자재구매", photo: true },
    { key: "therapeutic", name: "치료식", col: "therapeutic", group: "base", inspect: "식자재구매", photo: true },
    { key: "labor", name: "인건비", col: "nonfood", group: "base" }
  ];

  /* ===== 예시 자료 (가짜) ===== */
  function seed() {
    var ex = [];
    var add = function (o) {
      ex.push(Object.assign({ id: "e" + (ex.length + 1), payDate: o.withdrawDate, fund: "city", payMethod: "체크카드", inspected: true, photo: true,
        evidence: [CARD_SLIP], itemized: true, note: "" }, o));
    };
    // 1·2분기는 합산 예시
    add({ withdrawDate: "2026-02-27", line: "dining", cat: "food", amount: 39800000, purpose: "1분기 경로식당 식재료(합산 예시)", payee: "여러 업체", detail: "1분기 합계" });
    add({ withdrawDate: "2026-05-29", line: "dining", cat: "food", amount: 40150000, purpose: "2분기 경로식당 식재료(합산 예시)", payee: "여러 업체", detail: "2분기 합계" });
    add({ withdrawDate: "2026-05-29", line: "lunchbox", cat: "food", amount: 37410000, purpose: "1·2분기 도시락 식재료(합산 예시)", payee: "여러 업체", detail: "상반기 합계" });
    add({ withdrawDate: "2026-05-29", line: "sidedish", cat: "food", amount: 18540000, purpose: "1·2분기 밑반찬 식재료(합산 예시)", payee: "여러 업체", detail: "상반기 합계" });
    add({ withdrawDate: "2026-06-25", line: "dietitian", cat: "labor", amount: 15448440, purpose: "1·2분기 영양사 인건비(합산 예시)", payee: "영양사 1명", detail: "1~6월 급여",
      inspected: false, photo: false, payMethod: "계좌이체", evidence: [DEPOSIT], itemized: false, exReason: EXCEPTIONS[2] || "", exProof: true, exReported: "2026-01-15" });
    add({ withdrawDate: "2026-04-17", line: "opex", cat: "nonfood", amount: 1650000, purpose: "상반기 운영물품(합산 예시)", payee: "여러 업체", detail: "상반기 합계" });
    // 3분기
    ["07-03", "07-17", "07-31", "08-14", "08-28", "09-11", "09-25"].forEach(function (d, i) {
      add({ withdrawDate: "2026-" + d, line: "dining", cat: "food", amount: [5480000, 5520000, 5390000, 5610000, 5450000, 5530000, 5470000][i],
        purpose: "경로식당 식재료 구입", payee: i % 2 ? "△△수산" : "○○농산", detail: i % 2 ? "생선·해산물, 두부" : "쌀, 채소, 계란" });
    });
    add({ withdrawDate: "2026-07-15", line: "dining", cat: "special", amount: 650000, purpose: "초복 특식(삼계탕)", payee: "□□축산", detail: "닭 130마리, 인삼·대추" });
    add({ withdrawDate: "2026-09-23", line: "dining", cat: "special", amount: 680000, purpose: "추석 특식", payee: "○○떡집", detail: "송편, 갈비찜 재료" });
    add({ withdrawDate: "2026-07-16", line: "dining", cat: "nonfood", amount: 380000, purpose: "위생용품 구입", payee: "◇◇마트", detail: "위생장갑, 앞치마, 세제", photo: false });
    add({ withdrawDate: "2026-08-20", line: "dining", cat: "health", amount: 120000, purpose: "조리종사자 건강진단", payee: "○○의원", detail: "건강진단 4명", photo: false, evidence: [CARD_SLIP] });
    add({ withdrawDate: "2026-08-12", line: "dining", cat: "therapeutic", amount: 420000, purpose: "치료식(당뇨식) 재료", payee: "◇◇헬스푸드", detail: "저염 간장, 현미, 두부" });
    add({ withdrawDate: "2026-09-30", line: "dining", cat: "allowance", amount: 600000, purpose: "조리보조원 수당(9월)", payee: "조리보조원 2명", detail: "유료봉사 수당", inspected: false, photo: false,
      payMethod: "계좌이체", evidence: [DEPOSIT], itemized: false, exReason: EXCEPTIONS[2] || "", exProof: true, exReported: "2026-10-01" });
    add({ withdrawDate: "2026-09-02", line: "dining", cat: "food", amount: 38000, purpose: "깻잎 추가 구입", payee: "○○시장 상인", detail: "깻잎 2단", evidence: [SIMPLE_RECEIPT], itemized: false,
      payMethod: "현금", exReason: EXCEPTIONS[1] || "", exProof: true, exReported: "", simpleSubmitted: "2026-09-03", simpleApproved: "" });
    add({ withdrawDate: "2026-07-20", line: "dining", cat: "food", amount: 820000, fund: "self", purpose: "자부담 이용자 식재료", payee: "○○농산", detail: "자부담 30명분" });
    ["07-25", "08-25", "09-25"].forEach(function (d) {
      add({ withdrawDate: "2026-" + d, line: "dietitian", cat: "labor", amount: 2574740, purpose: "영양사 인건비", payee: "영양사 1명", detail: "급여(" + Number(d.slice(0, 2)) + "월)",
        inspected: false, photo: false, payMethod: "계좌이체", evidence: [DEPOSIT], itemized: false, exReason: EXCEPTIONS[2] || "", exProof: true, exReported: "2026-07-10" });
    });
    add({ withdrawDate: "2026-08-05", line: "opex", cat: "nonfood", amount: 261000, purpose: "주방 소모품 구입", payee: "◇◇마트", detail: "냄비, 국자, 밀폐용기" });
    ["07-07", "08-07", "09-07"].forEach(function (d, i) {
      add({ withdrawDate: "2026-" + d, line: "lunchbox", cat: "food", amount: [6210000, 6180000, 6230000][i], purpose: "도시락 식재료 구입", payee: "○○농산", detail: "도시락 반찬 재료", fund: i === 1 ? "district" : "city" });
    });
    add({ withdrawDate: "2026-07-15", line: "lunchbox", cat: "special", amount: 250000, purpose: "초복 특식 도시락", payee: "□□축산", detail: "닭 45마리" });
    ["07-09", "08-06", "08-08", "09-10"].forEach(function (d, i) {
      var cash = i === 2;
      add({ withdrawDate: "2026-" + d, line: "sidedish", cat: "food", amount: [2967292, 3010000, 54000, 2995000][i], purpose: cash ? "밑반찬 양념 긴급 구입" : "밑반찬 식재료 구입",
        payee: cash ? "◎◎상회" : "△△식품", detail: cash ? "고춧가루, 참기름" : "밑반찬 재료", photo: i !== 3,
        payMethod: cash ? "현금" : "체크카드", evidence: cash ? ["현금영수증"] : [CARD_SLIP],
        exReason: cash ? (EXCEPTIONS[1] || "") : "", exProof: cash, exReported: cash ? "2026-08-09" : "" });
    });

    var rc = [];
    var rcv = function (date, line, fund, kind, amount, note) { rc.push({ id: "r" + (rc.length + 1), date: date, line: line, fund: fund, kind: kind, amount: amount, note: note || "" }); };
    [["2026-02-10", "1분기"], ["2026-04-10", "2분기"], ["2026-07-02", "3분기"]].forEach(function (q) {
      rcv(q[0], "dining", "city", "base", 40500000, q[1] + " 교부");
      rcv(q[0], "lunchbox", "city", "base", 16900000, q[1] + " 교부");
      rcv(q[0], "lunchbox", "district", "base", 1880000, q[1] + " 교부");
      rcv(q[0], "sidedish", "city", "base", 8370000, q[1] + " 교부");
      rcv(q[0], "sidedish", "district", "base", 930000, q[1] + " 교부");
      rcv(q[0], "dietitian", "city", "base", 7724220, q[1] + " 교부");
    });
    rcv("2026-02-10", "opex", "city", "base", 2000000, "연간 운영비");
    rcv("2026-07-02", "dining", "city", "special", 1330000, "3분기 특식비(초복·추석)");
    rcv("2026-07-02", "lunchbox", "city", "special", 250000, "3분기 특식비");
    rcv("2026-06-25", "dining", "city", "interest", 4120, "상반기 예금이자");

    var people = {};
    // 예시 기관(한끼노인복지관): 경로식당 76명 · 도시락 18명 · 밑반찬 24명
    // 밑반찬이 나간 날은 기관 설정 → 사업의 밑반찬 운영 요일로 세요 (예시 기관은 수요일, 달마다 4~5번)
    var sideDays = function (mm) {
      var n = 0;
      for (var d = new Date(2026, Number(mm) - 1, 1); d.getMonth() === Number(mm) - 1; d.setDate(d.getDate() + 1)) if (TodayMeal.mealType("sidedish", d) !== "off") n++;
      return n;
    };
    [["07", [76, 31, 27, 4, 1910, 12]], ["08", [75, 31, 26, 4, 1830, 11]], ["09", [76, 30, 26, 5, 1850, 12]]].forEach(function (m) {
      var p = m[1], wed = sideDays(m[0]);
      people["2026-" + m[0]] = {
        dining: { served: p[0], totalDays: p[1], servedDays: p[2], substitute: p[3], monthTotal: p[4], selfPaid: p[5] },
        lunchbox: { served: 18, totalDays: p[1], servedDays: p[1], substitute: 9, monthTotal: 18 * p[1], selfPaid: 0 },
        sidedish: { served: 24, totalDays: p[1], servedDays: wed, substitute: 0, monthTotal: 24 * wed, selfPaid: 0 }
      };
    });

    return {
      expenses: ex, receipts: rc, people: people,
      years: { "2026": {
        opening: { dining: { base: 349129, special: 0, interest: 2310 }, opex: { base: 300490 }, dietitian: { base: 13170 },
          sidedish: { base: 83573 }, "lunchbox-winter": { base: 885000 } },
        applied: { "3": { dining: 80, lunchbox: 20, sidedish: 25 } },
        notes: { "3": { "lunchbox-winter": "동절기(11~2월) 지원분이라 3분기 집행 없음" } }
      } }
    };
  }

  /* ===== 저장 =====
   * 로컬: 이 브라우저(localStorage)에 통째로 저장
   * Supabase: 바뀐 기록 한 줄씩 저장 (supabase/migrations/20261016000002_budget.sql 의 표)
   */
  var DB = TodayMeal.db;
  var REMOTE = !!(DB && DB.isRemote());
  var ORG_ID = null;   // Supabase 에서 쓰는 기관 id (로그인한 직원의 기관)
  var MY_ROLE = null;
  var state = null;

  function loadLocal() {
    try { var raw = localStorage.getItem(STORAGE_KEY); if (raw) return JSON.parse(raw); } catch (e) { /* 무시 */ }
    // 예시 지출·교부·인원은 체험일 때만. 우리 기관 시험은 빈 장부로 시작해요
    return TodayMeal.useExamples() ? seed() : { expenses: [], receipts: [], people: {}, years: {} };
  }
  function saveLocal() { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ } }

  // 화면 값 ↔ DB 칸 (영문 약속어)
  var PAY = { "체크카드": "check_card", "현금": "cash", "계좌이체": "transfer", "기타 카드": "other_card" };
  var PAY_BACK = {}; Object.keys(PAY).forEach(function (k) { PAY_BACK[PAY[k]] = k; });
  var nul = function (v) { return v === "" || v === undefined ? null : v; };
  var MAP = {
    expenseToRow: function (e) {
      return { id: e.id, org_id: ORG_ID, withdraw_date: e.withdrawDate, pay_date: nul(e.payDate), line_id: e.line, fund: e.fund, category: e.cat,
        amount: n(e.amount), purpose: e.purpose, payee: e.payee, detail: e.detail, pay_method: PAY[e.payMethod] || "check_card",
        ex_reason: nul(e.exReason), ex_proof: !!e.exProof, ex_reported: nul(e.exReported), inspected: !!e.inspected, photo: !!e.photo,
        evidence: e.evidence || [], itemized: !!e.itemized, simple_submitted: nul(e.simpleSubmitted), simple_approved: nul(e.simpleApproved), note: nul(e.note) };
    },
    rowToExpense: function (r) {
      return { id: r.id, withdrawDate: r.withdraw_date, payDate: r.pay_date || "", line: r.line_id, fund: r.fund, cat: r.category, amount: n(r.amount),
        purpose: r.purpose, payee: r.payee, detail: r.detail, payMethod: PAY_BACK[r.pay_method] || "체크카드", exReason: r.ex_reason || "", exProof: r.ex_proof,
        exReported: r.ex_reported || "", inspected: r.inspected, photo: r.photo, evidence: r.evidence || [], itemized: r.itemized,
        simpleSubmitted: r.simple_submitted || "", simpleApproved: r.simple_approved || "", note: r.note || "" };
    },
    receiptToRow: function (x) { return { id: x.id, org_id: ORG_ID, received_date: x.date, line_id: x.line, fund: x.fund, kind: x.kind, amount: n(x.amount), note: nul(x.note) }; },
    rowToReceipt: function (r) { return { id: r.id, date: r.received_date, line: r.line_id, fund: r.fund, kind: r.kind, amount: n(r.amount), note: r.note || "" }; },
    peopleKeys: { served: "served", totalDays: "total_days", servedDays: "served_days", substitute: "substitute_days", monthTotal: "month_total", selfPaid: "self_paid" }
  };

  function loadRemote() {
    var q = { org_id: "eq." + ORG_ID };
    return Promise.all([
      DB.select("budget_expenses", Object.assign({ order: "withdraw_date" }, q)),
      DB.select("budget_receipts", Object.assign({ order: "received_date" }, q)),
      DB.select("budget_openings", q), DB.select("budget_quarter_lines", q), DB.select("budget_people", q)
    ]).then(function (r) {
      var st = { expenses: r[0].map(MAP.rowToExpense), receipts: r[1].map(MAP.rowToReceipt), people: {}, years: {} };
      var yd = function (y) { y = String(y); st.years[y] = st.years[y] || { opening: {}, applied: {}, notes: {} }; return st.years[y]; };
      r[2].forEach(function (o) { yd(o.year).opening[o.line_id] = { base: n(o.base), special: n(o.special), interest: n(o.interest) }; });
      r[3].forEach(function (o) {
        var y = yd(o.year), q2 = String(o.quarter);
        if (o.applied !== null) { y.applied[q2] = y.applied[q2] || {}; y.applied[q2][o.line_id] = o.applied; }
        if (o.note) { y.notes[q2] = y.notes[q2] || {}; y.notes[q2][o.line_id] = o.note; }
      });
      r[4].forEach(function (o) {
        var k = o.month.slice(0, 7), row = {};
        Object.keys(MAP.peopleKeys).forEach(function (f) { if (o[MAP.peopleKeys[f]] !== null) row[f] = o[MAP.peopleKeys[f]]; });
        st.people[k] = st.people[k] || {}; st.people[k][o.line_id] = row;
      });
      return st;
    });
  }

  // 바뀐 것만 저장. 실패하면 알리고 서버 값으로 다시 그림
  var persist = (function () {
    function remote(p) {
      return p.then(function () { toast("저장했어요."); }).catch(function (e) {
        toast("저장하지 못했어요. " + e.message);
        return loadRemote().then(function (st) { state = st; renderAll(); });
      });
    }
    function local() { saveLocal(); toast("저장했어요."); return Promise.resolve(); }
    return {
      expense: function (e) { return REMOTE ? remote(DB.upsert("budget_expenses", MAP.expenseToRow(e), "id")) : local(); },
      expenseDeleted: function (id) { return REMOTE ? remote(DB.remove("budget_expenses", { id: "eq." + id })) : local(); },
      receipt: function (x) { return REMOTE ? remote(DB.upsert("budget_receipts", MAP.receiptToRow(x), "id")) : local(); },
      receiptDeleted: function (id) { return REMOTE ? remote(DB.remove("budget_receipts", { id: "eq." + id })) : local(); },
      opening: function (year, lineId) {
        if (!REMOTE) return local();
        var o = (state.years[String(year)].opening[lineId]) || {};
        return remote(DB.upsert("budget_openings", { org_id: ORG_ID, year: year, line_id: lineId, base: n(o.base), special: n(o.special), interest: n(o.interest) }, "org_id,year,line_id"));
      },
      quarterLine: function (year, quarter, lineId) {
        if (!REMOTE) return local();
        var y = state.years[String(year)], q = String(quarter);
        var applied = y.applied[q] && y.applied[q][lineId], note = y.notes[q] && y.notes[q][lineId];
        return remote(DB.upsert("budget_quarter_lines", { org_id: ORG_ID, year: year, quarter: quarter, line_id: lineId,
          applied: applied === undefined ? null : applied, note: nul(note) }, "org_id,year,quarter,line_id"));
      },
      people: function (ymKey, lineId) {
        if (!REMOTE) return local();
        var p = (state.people[ymKey] || {})[lineId] || {}, row = { org_id: ORG_ID, month: ymKey + "-01", line_id: lineId };
        Object.keys(MAP.peopleKeys).forEach(function (f) { row[MAP.peopleKeys[f]] = p[f] === undefined ? null : p[f]; });
        return remote(DB.upsert("budget_people", row, "org_id,month,line_id"));
      }
    };
  })();
  function newId(prefix) { return REMOTE ? DB.uuid() : uid(prefix); }

  /* ===== 도우미 ===== */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function h(s) { return String(s === null || s === undefined ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function n(v) { return Number(v) || 0; }
  function won(v) { return Math.round(n(v)).toLocaleString("ko-KR"); }
  function pad(x) { return (x < 10 ? "0" : "") + x; }
  function todayIso() { return TodayMeal.todayYmd(); }   // 체험 중이면 교육 기준일
  function chip(cls, t) { return "<span class='chip " + cls + "'>" + h(t) + "</span>"; }
  function uid(p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); }
  function lineOf(id) { return LINES.filter(function (l) { return l.id === id; })[0]; }
  function lineName(id) { var l = lineOf(id); return l ? l.name : "(지워진 사업 구분)"; }
  function catOf(k) { return CATS.filter(function (c) { return c.key === k; })[0] || CATS[0]; }
  function fundName(k) { var f = FUNDS.filter(function (x) { return x.key === k; })[0]; return f ? f.name : k; }
  function isSubsidy(fundKey) { return fundKey !== "self"; }
  var toastTimer;
  function toast(msg) { var t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, 3000); }

  /* ===== 기간 ===== */
  var period;
  function startPeriod() {
    var d = TodayMeal.today(), y = d.getFullYear(), m = d.getMonth() + 1, q = Math.ceil(m / 3);
    if (S("showPrevQuarter") !== false && m % 3 === 1) { q -= 1; if (q === 0) { q = 4; y -= 1; } }
    return { year: y, quarter: q, month: q * 3 - 2 };
  }
  function range(y, m1, m2) { return { start: y + "-" + pad(m1) + "-01", end: y + "-" + pad(m2) + "-" + pad(new Date(y, m2, 0).getDate()) }; }
  function qRange() { return range(period.year, period.quarter * 3 - 2, period.quarter * 3); }
  function mRange(m) { return range(period.year, m, m); }
  function inR(d, r) { return !!d && d >= r.start && d <= r.end; }
  function ym(m) { return period.year + "-" + pad(m); }
  function yearData() {
    var k = String(period.year);
    state.years[k] = state.years[k] || { opening: {}, applied: {}, notes: {} };
    return state.years[k];
  }

  /* ===== 계산: 이월 = 연초 이월 + (기간 전) 교부 − (기간 전) 보조금 집행 ===== */
  function subsidyExpenses(test) { return state.expenses.filter(function (e) { return isSubsidy(e.fund) && test(e); }); }
  function balanceBefore(lineId, date) {
    var op = (yearData().opening[lineId]) || {};
    var b = { base: n(op.base), special: n(op.special), interest: n(op.interest) };
    var yStart = period.year + "-01-01";
    state.receipts.forEach(function (r) { if (r.line === lineId && r.date >= yStart && r.date < date) b[r.kind] += n(r.amount); });
    subsidyExpenses(function (e) { return e.line === lineId && e.withdrawDate >= yStart && e.withdrawDate < date; })
      .forEach(function (e) { b[catOf(e.cat).group] -= n(e.amount); });
    return b;
  }
  // 한 사업 구분의 기간 정산
  function settle(lineId, r) {
    var open = balanceBefore(lineId, r.start);
    var recv = { base: 0, special: 0, interest: 0 };
    state.receipts.forEach(function (x) { if (x.line === lineId && inR(x.date, r)) recv[x.kind] += n(x.amount); });
    var spent = { food: 0, nonfood: 0, special: 0, therapeutic: 0, base: 0, specialGroup: 0, limited: 0 };
    subsidyExpenses(function (e) { return e.line === lineId && inR(e.withdrawDate, r); }).forEach(function (e) {
      var c = catOf(e.cat);
      spent[c.col] += n(e.amount);
      if (c.group === "special") spent.specialGroup += n(e.amount); else spent.base += n(e.amount);
      if (c.limited) spent.limited += n(e.amount);
    });
    var close = { base: open.base + recv.base - spent.base, special: open.special + recv.special - spent.specialGroup, interest: open.interest + recv.interest };
    return {
      open: open, recv: recv, spent: spent, close: close,
      openSum: open.base + open.special + open.interest,
      recvSum: recv.base + recv.special,
      spentSum: spent.base + spent.specialGroup,
      closeSum: close.base + close.special + close.interest
    };
  }
  function selfSpent(r) { return state.expenses.filter(function (e) { return !isSubsidy(e.fund) && inR(e.withdrawDate, r); }).reduce(function (s, e) { return s + n(e.amount); }, 0); }

  // 7% 한도: 급식(동절기 제외) 사업의 기본 급식비 실집행액 기준
  function limitCheck(r) {
    var rows = LINES.filter(function (l) { return l.kind === "meal" && !l.winter; }).map(function (l) {
      var s = settle(l.id, r), base = s.spent.base, used = s.spent.limited, max = Math.floor(base * LIMIT_RATE / 100);
      return { line: l, base: base, used: used, max: max, over: used > max };
    });
    return rows;
  }

  /* ===== 지출 점검 (지침 회계 1~7번) ===== */
  function issues(e) {
    var out = [], c = catOf(e.cat), ev = e.evidence || [];
    if (e.payMethod !== "체크카드") {
      if (!e.exReason || !e.exProof) out.push("소명서 필요");
      if (!e.exReported) out.push("구청 보고 필요");
    }
    if (ev.indexOf(SIMPLE_RECEIPT) >= 0 && !e.simpleApproved) out.push(e.simpleSubmitted ? "간이영수증 승인 대기" : "간이영수증 소명 필요");
    if (c.inspect && !e.inspected) out.push("검수조서 없음");
    if (c.photo && !e.photo) out.push("사진 없음");
    if (!ev.length) out.push("증빙 없음");
    var needStatement = (ev.indexOf(DEPOSIT) >= 0 && c.inspect) || (ev.indexOf(CARD_SLIP) >= 0 && !e.itemized);
    if (needStatement && ev.indexOf(STATEMENT) < 0) out.push("거래명세서 필요");
    return out;
  }

  /* ===== 화면: 요약 카드 ===== */
  function renderSummary() {
    var r = qRange(), recv = 0, spent = 0, close = 0;
    LINES.forEach(function (l) { var s = settle(l.id, r); recv += s.recvSum; spent += s.spentSum; close += s.closeSum; });
    var qEx = state.expenses.filter(function (e) { return inR(e.withdrawDate, r); });
    var bad = qEx.filter(function (e) { return issues(e).length; }).length;
    var over = limitCheck(range(period.year, 1, period.quarter * 3)).filter(function (x) { return x.over; }).length;
    var dm = period.quarter * 3 + 1, dy = period.year;
    if (dm > 12) { dm = 1; dy += 1; }
    var due = dy + "-" + pad(dm) + "-" + pad(DUE_DAY);
    var days = Math.round((new Date(due + "T00:00:00") - new Date(todayIso() + "T00:00:00")) / 86400000);
    var dText = days > 0 ? "D-" + days : days === 0 ? "D-day" : Math.abs(days) + "일 지남";
    $("#summary").innerHTML =
      "<article class='card stat-card'><p class='stat-label'>" + period.quarter + "분기 교부(수령)액 · 보조금</p><p class='title'>" + won(recv) + "원</p><p class='muted'>자부담 집행 " + won(selfSpent(r)) + "원은 따로 셈해요</p></article>" +
      "<article class='card stat-card'><p class='stat-label'>" + period.quarter + "분기 집행액 · 보조금</p><p class='title'>" + won(spent) + "원</p><p class='muted'>분기 말 잔액 " + won(close) + "원</p></article>" +
      "<article class='" + (bad || over ? "card-warn" : "card") + " stat-card'><p class='stat-label'>확인할 지출</p><p class='display-m'>" + (bad ? bad + "건 있어요" : "없어요") + "</p>" +
        "<p>" + (over ? LIMIT_RATE + "% 한도 넘은 사업 " + over + "개" : LIMIT_RATE + "% 한도 안이에요") + "</p>" +
        "<a class='stat-link' href='#ledger' data-goto='ledger' data-filter='issue'>바로가기 →</a></article>" +
      "<article class='" + (days < 0 ? "card-danger" : days <= 7 ? "card-warn" : "card") + " stat-card'><p class='stat-label'>" + period.quarter + "분기 정산서 마감 " + Number(due.slice(5, 7)) + "/" + Number(due.slice(8)) + "</p><p class='display-m'>" + dText + "</p>" +
        "<a class='stat-link' href='#quarter' data-goto='quarter'>정산서 보기 →</a></article>";
  }

  /* ===== 지출 장부 ===== */
  function renderLedger() {
    var f = $("#ledger-filter"), r = qRange();
    var list = state.expenses.filter(function (e) {
      if (!inR(e.withdrawDate, r)) return false;
      if (f.line.value && e.line !== f.line.value) return false;
      if (f.fund.value === "subsidy" && !isSubsidy(e.fund)) return false;
      if (f.fund.value === "self" && isSubsidy(e.fund)) return false;
      if (f.status.value === "issue" && !issues(e).length) return false;
      return true;
    }).sort(function (a, b) { return a.withdrawDate.localeCompare(b.withdrawDate); });
    var html = "<thead><tr><th>통장 출금일</th><th>사업 구분 · 재원</th><th>비목</th><th>지급 목적 · 내역</th><th>지급 대상</th><th class='num'>금액(원)</th><th>결제 · 증빙</th><th>확인</th><th><span class='visually-hidden'>관리</span></th></tr></thead><tbody>";
    if (!list.length) html += "<tr><td colspan='9' class='empty'>이 분기에 해당하는 지출이 없어요.</td></tr>";
    var total = 0;
    list.forEach(function (e) {
      total += n(e.amount);
      var is = issues(e);
      html += "<tr><td class='nowrap'>" + h(e.withdrawDate) + (e.payDate && e.payDate !== e.withdrawDate ? "<span class='sub'>지급 " + h(e.payDate) + "</span>" : "") + "</td>" +
        "<td class='nowrap'>" + h(lineName(e.line)) + "<span class='sub'>" + h(fundName(e.fund)) + "</span></td>" +
        "<td class='nowrap'>" + h(catOf(e.cat).name) + (catOf(e.cat).limited ? "<span class='sub'>" + LIMIT_RATE + "% 한도</span>" : "") + "</td>" +
        "<td>" + h(e.purpose) + "<span class='sub'>" + h(e.detail) + "</span></td>" +
        "<td>" + h(e.payee) + "</td><td class='num'>" + won(e.amount) + "</td>" +
        "<td class='nowrap'>" + h(e.payMethod) + "<span class='sub'>" + h((e.evidence || []).join(", ")) + "</span></td>" +
        "<td><div class='chips'>" + (is.length ? is.map(function (x) { return chip(/필요|없음/.test(x) ? "chip-danger" : "chip-warn", x); }).join("") : chip("chip-ok", "완료")) + "</div></td>" +
        "<td><button type='button' class='btn btn-line' data-edit-expense='" + h(e.id) + "'>수정</button></td></tr>";
    });
    if (list.length) html += "<tr class='total'><td colspan='5'>합계 " + list.length + "건</td><td class='num'>" + won(total) + "</td><td colspan='3'></td></tr>";
    $("#ledger-table").innerHTML = html + "</tbody>";
  }

  /* ===== 교부·인원 ===== */
  function monthsOfQuarter() { var a = period.quarter * 3 - 2; return [a, a + 1, a + 2]; }
  var peopleMonth = null;
  function renderReceipts() {
    var r = qRange(), yd = yearData(), q = String(period.quarter);
    var list = state.receipts.filter(function (x) { return inR(x.date, r); }).sort(function (a, b) { return a.date.localeCompare(b.date); });
    var kindName = { base: "기본사업비", special: "특식비", interest: "이자" };
    var rcHtml = "<div class='card table-card'><div class='card-head'><div><h3 class='card-title'>" + period.quarter + "분기 교부(수령)·이자 기록</h3><p class='help'>보조금 전용통장에 들어온 날짜로 적어요.</p></div></div>" +
      "<div class='table-wrap'><table class='data-table'><thead><tr><th>입금일</th><th>사업 구분</th><th>재원</th><th>구분</th><th class='num'>금액(원)</th><th>비고</th><th><span class='visually-hidden'>관리</span></th></tr></thead><tbody>" +
      (list.length ? list.map(function (x) {
        return "<tr><td class='nowrap'>" + h(x.date) + "</td><td>" + h(lineName(x.line)) + "</td><td>" + h(fundName(x.fund)) + "</td><td>" + kindName[x.kind] + "</td><td class='num'>" + won(x.amount) + "</td><td>" + h(x.note) + "</td>" +
          "<td><button type='button' class='btn btn-line' data-edit-receipt='" + h(x.id) + "'>수정</button></td></tr>";
      }).join("") : "<tr><td colspan='7' class='empty'>이 분기 교부 기록이 없어요. ‘교부 기록 +’로 적어요.</td></tr>") + "</tbody></table></div></div>";

    var months = monthsOfQuarter();
    if (months.indexOf(peopleMonth) < 0) peopleMonth = months[0];
    var mealLines = LINES.filter(function (l) { return l.kind === "meal"; });
    var pm = state.people[ym(peopleMonth)] || {};
    var applied = (yd.applied[q]) || {};
    var pInput = function (lid, key, v) {
      return "<input class='input' type='number' min='0' inputmode='numeric' data-people='" + lid + "|" + key + "' value='" + h(v === undefined ? "" : v) + "' aria-label='" + h(lineName(lid)) + " " + key + "'>";
    };
    var peopleHtml = "<div class='card table-card'><div class='card-head'><div><h3 class='card-title'>이용 인원</h3><p class='help'>출석·식수 화면이 연결되면 자동으로 채워져요. 지금은 직접 적어요.</p></div>" +
      "<div class='month-pick' role='group' aria-label='월 고르기'>" + months.map(function (m) {
        return "<button type='button' class='btn btn-line btn-pill' data-people-month='" + m + "' aria-pressed='" + (m === peopleMonth) + "'>" + m + "월</button>";
      }).join("") + "</div></div>" +
      "<div class='table-wrap'><table class='data-table'><thead><tr><th>사업 구분</th><th>신청 인원(분기)</th><th>수혜 인원</th><th>총 일수</th><th>지원 일수</th><th>그중 대체식 일수</th><th>월 누계 이용인원</th><th>자부담 이용인원</th></tr></thead><tbody>" +
      mealLines.map(function (l) {
        var p = pm[l.id] || {};
        return "<tr><td class='nowrap'>" + h(l.name) + "</td><td>" + "<input class='input' type='number' min='0' data-applied='" + l.id + "' value='" + h(applied[l.id] === undefined ? "" : applied[l.id]) + "' aria-label='" + h(l.name) + " 신청 인원'>" + "</td>" +
          ["served", "totalDays", "servedDays", "substitute", "monthTotal", "selfPaid"].map(function (k) { return "<td>" + pInput(l.id, k, p[k]) + "</td>"; }).join("") + "</tr>";
      }).join("") + "</tbody></table></div></div>";

    var openHtml = "<div class='card table-card'><div class='card-head'><div><h3 class='card-title'>" + period.year + "년 연초 이월액</h3><p class='help'>전년도에서 넘어온 보조금 잔액이에요. 분기·월 이월액은 여기서부터 자동으로 이어져요.</p></div></div>" +
      "<div class='table-wrap'><table class='data-table'><thead><tr><th>사업 구분</th><th>기본사업비</th><th>특식비</th><th>이자</th></tr></thead><tbody>" +
      LINES.map(function (l) {
        var o = yd.opening[l.id] || {};
        return "<tr><td class='nowrap'>" + h(l.name) + "</td>" + ["base", "special", "interest"].map(function (k) {
          return "<td><input class='input' type='number' min='0' data-opening='" + l.id + "|" + k + "' value='" + h(o[k] === undefined ? "" : o[k]) + "' aria-label='" + h(l.name) + " 이월 " + k + "'></td>";
        }).join("") + "</tr>";
      }).join("") + "</tbody></table></div></div>";
    $("#receipts-body").innerHTML = rcHtml + peopleHtml + openHtml;
    lockForViewer($("#receipts-body"));
  }

  /* ===== 월별 정산서 ===== */
  var monthSel = null;
  function monthlyData(m) {
    var r = mRange(m), pm = state.people[ym(m)] || {};
    var people = LINES.filter(function (l) { return l.kind === "meal"; }).map(function (l) {
      var p = pm[l.id] || {};
      return { line: l, p: p, avg: n(p.servedDays) ? Math.round(n(p.monthTotal) / n(p.servedDays)) : 0 };
    });
    var rows = LINES.map(function (l) { return { line: l, s: settle(l.id, r) }; });
    return { r: r, people: people, rows: rows, self: selfSpent(r) };
  }
  function renderMonthly() {
    var months = monthsOfQuarter();
    if (months.indexOf(monthSel) < 0) monthSel = months[0];
    $("#month-pick").innerHTML = months.map(function (m) {
      return "<button type='button' class='btn btn-line btn-pill' data-month='" + m + "' aria-pressed='" + (m === monthSel) + "'>" + m + "월</button>";
    }).join("");
    $("#monthly-title").textContent = "( " + monthSel + " )월 급식지원 사업 정산서";
    var d = monthlyData(monthSel);
    var t = { open: 0, recv: 0, spent: 0, close: 0 };
    var html = "<div class='card table-card'><div class='card-head'><div><h3 class='card-title'>1. 이용인원 현황</h3><p class='help'>기관명: " + h(ORG.name) + "</p></div></div>" +
      "<div class='table-wrap'><table class='data-table'><thead><tr><th>사업 구분</th><th class='num'>총 일수</th><th class='num'>지원 일수</th><th class='num'>그중 대체식</th><th class='num'>월 누계 이용인원</th><th class='num'>월 평균 이용인원</th><th class='num'>자부담 이용인원</th></tr></thead><tbody>" +
      d.people.map(function (x) {
        return "<tr><td class='nowrap'>" + h(x.line.name) + "</td><td class='num'>" + n(x.p.totalDays) + "일</td><td class='num'>" + n(x.p.servedDays) + "일</td><td class='num'>" + n(x.p.substitute) + "일</td>" +
          "<td class='num'>" + won(x.p.monthTotal) + "명</td><td class='num'>" + won(x.avg) + "명 / " + n(x.p.servedDays) + "일</td><td class='num'>" + won(x.p.selfPaid) + "명</td></tr>";
      }).join("") + "</tbody></table></div></div>" +
      "<div class='card table-card'><div class='card-head'><div><h3 class='card-title'>2. 집행내역 · 보조금</h3><p class='help'>단위: 원 · 자부담 집행 " + won(d.self) + "원은 따로 관리해요.</p></div></div>" +
      "<div class='table-wrap'><table class='data-table'><thead><tr><th>구분</th><th class='num'>이월액</th><th class='num'>교부내역</th><th class='num'>집행내역</th><th class='num'>집행잔액</th><th>비고</th></tr></thead><tbody>" +
      d.rows.map(function (x) {
        var s = x.s; t.open += s.openSum; t.recv += s.recvSum; t.spent += s.spentSum; t.close += s.closeSum;
        return "<tr><td class='nowrap'>" + h(x.line.name) + "</td><td class='num'>" + won(s.openSum) + "</td><td class='num'>" + won(s.recvSum) + "</td><td class='num'>" + won(s.spentSum) + "</td><td class='num'>" + won(s.closeSum) + "</td><td>" + (s.recv.interest ? "이자 " + won(s.recv.interest) : "") + "</td></tr>";
      }).join("") +
      "<tr class='total'><td>합계</td><td class='num'>" + won(t.open) + "</td><td class='num'>" + won(t.recv) + "</td><td class='num'>" + won(t.spent) + "</td><td class='num'>" + won(t.close) + "</td><td></td></tr></tbody></table></div></div>";
    $("#monthly-body").innerHTML = html;
  }

  /* ===== 분기 정산서 (구청 서식) ===== */
  function servedText(lineId) {
    var ms = monthsOfQuarter(), got = ms.map(function (m) { var p = (state.people[ym(m)] || {})[lineId]; return p && p.served ? n(p.served) : 0; });
    if (!got.some(Boolean)) return "";
    return ms.map(function (m, i) { return m + "월 " + won(got[i]) + "명"; }).join("\n");
  }
  function quarterRows() {
    var r = qRange(), applied = (yearData().applied[String(period.quarter)]) || {}, notes = (yearData().notes[String(period.quarter)]) || {};
    return LINES.map(function (l) {
      var s = settle(l.id, r);
      return { line: l, s: s, applied: applied[l.id], people: l.kind === "meal" ? servedText(l.id) : "", note: notes[l.id] || "" };
    });
  }
  function renderQuarter() {
    $("#quarter-title").textContent = period.year + "년 ( " + period.quarter + " )분기 급식지원사업 보조금 정산서";
    var rows = quarterRows(), T = {};
    var add = function (k, v) { T[k] = (T[k] || 0) + n(v); };
    var cell = function (v) { return "<td class='num'>" + (n(v) ? won(v) : "-") + "</td>"; };
    var head = "<thead><tr><th rowspan='3'>사업구분</th><th colspan='4'>이월액</th><th colspan='4'>수령액</th><th colspan='6'>집행액</th><th colspan='4'>잔액</th><th rowspan='3'>비고<br>(잔액발생사유 등)</th></tr>" +
      "<tr><th rowspan='2'>계</th><th rowspan='2'>기본사업비</th><th rowspan='2'>특식비</th><th rowspan='2'>이 자</th>" +
      "<th rowspan='2'>신청<br>인원</th><th rowspan='2'>계</th><th rowspan='2'>기본사업비</th><th rowspan='2'>특식비</th>" +
      "<th rowspan='2'>수혜<br>인원</th><th rowspan='2'>계</th><th colspan='2'>기본사업비</th><th rowspan='2'>특식비</th><th rowspan='2'>치료식</th>" +
      "<th rowspan='2'>계</th><th rowspan='2'>기본사업비</th><th rowspan='2'>특식비</th><th rowspan='2'>이 자</th></tr>" +
      "<tr><th>식재료구입비</th><th>식재료 외 구입비<br>(운영물품, 영양사자문료 등)</th></tr></thead>";
    var body = rows.map(function (x) {
      var s = x.s;
      add("openSum", s.openSum); add("ob", s.open.base); add("os", s.open.special); add("oi", s.open.interest);
      add("applied", x.applied); add("recvSum", s.recvSum); add("rb", s.recv.base); add("rs", s.recv.special);
      add("spentSum", s.spentSum); add("food", s.spent.food); add("nonfood", s.spent.nonfood); add("special", s.spent.special); add("ther", s.spent.therapeutic);
      add("closeSum", s.closeSum); add("cb", s.close.base); add("cs", s.close.special); add("ci", s.close.interest);
      var needNote = s.closeSum > 0 && !x.note;
      return "<tr><td class='line-name'>" + h(x.line.name) + "</td>" + cell(s.openSum) + cell(s.open.base) + cell(s.open.special) + cell(s.open.interest) +
        "<td class='num'>" + (x.applied ? won(x.applied) + "명" : "") + "</td>" + cell(s.recvSum) + cell(s.recv.base) + cell(s.recv.special) +
        "<td class='people'>" + h(x.people) + "</td>" + cell(s.spentSum) + cell(s.spent.food) + cell(s.spent.nonfood) + cell(s.spent.special) + cell(s.spent.therapeutic) +
        cell(s.closeSum) + cell(s.close.base) + cell(s.close.special) + cell(s.close.interest) +
        "<td><label><span class='visually-hidden'>" + h(x.line.name) + " 비고</span><input class='input wide' data-note='" + h(x.line.id) + "' value='" + h(x.note) + "'" +
        (needNote ? " placeholder='잔액 발생 사유를 적어요' aria-invalid='true'" : "") + "></label></td></tr>";
    }).join("");
    var tot = "<tr class='total'><td>총합계</td>" + ["openSum", "ob", "os", "oi"].map(function (k) { return cell(T[k]); }).join("") +
      "<td class='num'>" + (T.applied ? won(T.applied) + "명" : "") + "</td>" + ["recvSum", "rb", "rs"].map(function (k) { return cell(T[k]); }).join("") +
      "<td></td>" + ["spentSum", "food", "nonfood", "special", "ther", "closeSum", "cb", "cs", "ci"].map(function (k) { return cell(T[k]); }).join("") + "<td></td></tr>";

    var ytd = range(period.year, 1, period.quarter * 3);
    var lim = limitCheck(ytd);
    var limHtml = "<div class='card'><div class='card-head'><div><h3 class='card-title'>" + LIMIT_RATE + "% 한도 점검 · 1~" + (period.quarter * 3) + "월 누계</h3>" +
      "<p class='help'>운영물품·건강진단·조리보조원·배달 수당은 기본 급식비 실집행액(특식비·동절기 제외)의 " + LIMIT_RATE + "% 안에서 써요. (운영지침 회계관리 6)</p></div></div><div class='limit-grid'>" +
      lim.map(function (x) {
        var p = x.base ? Math.round(x.used / x.base * 1000) / 10 : 0;
        return "<div class='limit-item'><p class='card-title'>" + h(x.line.name) + " " + chip(x.over ? "chip-danger" : "chip-ok", x.over ? "한도 넘음" : "한도 안") + "</p>" +
          "<p>" + won(x.used) + "원 / 한도 " + won(x.max) + "원</p>" +
          "<div class='progress" + (x.over ? " over" : "") + "' role='img' aria-label='한도 대비 " + p + "%'><span style='width:" + Math.min(100, x.base ? x.used / Math.max(x.max, 1) * 100 : 0) + "%'></span></div>" +
          "<p class='help'>기본 급식비 실집행 " + won(x.base) + "원의 " + p + "%</p></div>";
      }).join("") + "</div></div>";

    $("#quarter-body").innerHTML = limHtml +
      "<div class='card table-card'><div class='card-head'><div><p class='help'>기관명: " + h(ORG.name) + " · (단위: 원)</p></div></div>" +
      "<div class='table-wrap'><table class='data-table form-table'>" + head + "<tbody>" + body + tot + "</tbody></table></div></div>";
    lockForViewer($("#quarter-body"));
  }

  /* ===== 엑셀 ===== */
  function quarterSheet() {
    var H = function (v) { return { v: v, s: "head" }; }, E = H("");
    var rows = [], merges = [];
    var blank = function () { var a = []; for (var i = 0; i < 20; i++) a.push(""); return a; };
    var r1 = blank(); r1[0] = { v: period.year + "년 ( " + period.quarter + " )분기 급식지원사업 보조금 정산서", s: "title" }; rows.push(r1); merges.push("A1:T1");
    var r2 = blank(); r2[0] = "기관명: " + ORG.name; r2[19] = "(단위:원)"; rows.push(r2);
    var h1 = [H("사업구분"), H("이월액"), E, E, E, H("수령액"), E, E, E, H("집행액"), E, E, E, E, E, H("잔액"), E, E, E, H("비고\n(잔액발생사유 등)")];
    var h2 = [E, H("계"), H("기본사업비"), H("특식비"), H("이 자"), H("신청\n인원"), H("계"), H("기본사업비"), H("특식비"), H("수혜\n인원"), H("계"), H("기본사업비"), E, H("특식비"), H("치료식"), H("계"), H("기본사업비"), H("특식비"), H("이 자"), E];
    var h3 = [E, E, E, E, E, E, E, E, E, E, E, H("식재료구입비"), H("식재료 외 구입비\n(운영물품, 영양사자문료 등)"), E, E, E, E, E, E, E];
    rows.push(h1, h2, h3);
    merges.push("A3:A5", "B3:E3", "F3:I3", "J3:O3", "P3:S3", "T3:T5", "L4:M4");
    ["B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "N", "O", "P", "Q", "R", "S"].forEach(function (c) { merges.push(c + "4:" + c + "5"); });
    var C = function (v) { return { v: n(v), s: "cell" }; }, T = {};
    quarterRows().forEach(function (x) {
      var s = x.s;
      var vals = [s.openSum, s.open.base, s.open.special, s.open.interest, n(x.applied), s.recvSum, s.recv.base, s.recv.special, null,
        s.spentSum, s.spent.food, s.spent.nonfood, s.spent.special, s.spent.therapeutic, s.closeSum, s.close.base, s.close.special, s.close.interest];
      vals.forEach(function (v, i) { if (v !== null) T[i] = (T[i] || 0) + n(v); });
      rows.push([{ v: x.line.name, s: "cell" }].concat(vals.map(function (v, i) { return i === 8 ? { v: x.people, s: "cell" } : i === 4 ? { v: v || "", s: "cell" } : C(v); }), [{ v: x.note, s: "cell" }]));
    });
    var last = rows.length + 1;
    rows.push([{ v: "총합계", s: "total" }].concat([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17].map(function (i) { return i === 8 ? { v: "", s: "total" } : { v: T[i] || 0, s: "total" }; }), [{ v: "", s: "total" }]));
    void last;
    var heights = { 0: 30, 2: 24, 3: 24, 4: 42 };
    for (var i = 5; i < rows.length - 1; i++) heights[i] = 48;
    return { name: "분기정산서", rows: rows, merges: merges, heights: heights, cols: [16, 13, 13, 11, 9, 8, 13, 13, 11, 11, 13, 13, 16, 11, 11, 13, 13, 11, 9, 24] };
  }
  function monthlySheet() {
    var rows = [], merges = [];
    var hd = function (a) { return a.map(function (v) { return { v: v, s: "head" }; }); };
    monthsOfQuarter().forEach(function (m) {
      var d = monthlyData(m), start = rows.length + 1;
      rows.push([{ v: "( " + m + " )월 급식지원 사업 정산서", s: "title" }]); merges.push("A" + start + ":G" + start);
      rows.push(["[기관명: " + ORG.name + "]"]);
      rows.push(["1. 이용인원 현황"]);
      rows.push(hd(["사업 구분", "총 일수", "지원 일수", "그중 대체식", "월 누계 이용인원", "월 평균 이용인원", "자부담 이용인원"]));
      d.people.forEach(function (x) {
        rows.push([x.line.name, n(x.p.totalDays), n(x.p.servedDays), n(x.p.substitute), n(x.p.monthTotal), x.avg, n(x.p.selfPaid)].map(function (v) { return { v: v, s: "cell" }; }));
      });
      rows.push([]);
      rows.push(["2. 집행내역 (보조금, 단위: 원)"]);
      rows.push(hd(["구분", "이월액", "교부내역", "집행내역", "집행잔액", "비고", ""]));
      var t = [0, 0, 0, 0];
      d.rows.forEach(function (x) {
        var s = x.s; t[0] += s.openSum; t[1] += s.recvSum; t[2] += s.spentSum; t[3] += s.closeSum;
        rows.push([x.line.name, s.openSum, s.recvSum, s.spentSum, s.closeSum, s.recv.interest ? "이자 " + won(s.recv.interest) : ""].map(function (v) { return { v: v, s: "cell" }; }));
      });
      rows.push(["합계"].concat(t, [""]).map(function (v) { return { v: v, s: "total" }; }));
      rows.push(["자부담 집행 " + won(d.self) + "원 (따로 관리)"]);
      rows.push([], []);
    });
    return { name: "월별정산서", rows: rows, merges: merges, cols: [20, 14, 14, 14, 16, 16, 16] };
  }
  function ledgerSheet() {
    var r = qRange();
    var head = ["번호", "통장 출금일", "지급 일시", "사업 구분", "재원", "비목", "지급 목적", "지급 대상", "지급 내역", "금액", "결제 방법", "예외 사유", "소명서", "구청 보고일",
      "증빙", "물품검수조서", "사진", "간이영수증 승인일", "확인 필요"];
    var rows = [[{ v: period.year + "년 " + period.quarter + "분기 지출 내역 (통장 출금일 순)", s: "title" }], ["기관명: " + ORG.name], head.map(function (v) { return { v: v, s: "head" }; })];
    state.expenses.filter(function (e) { return inR(e.withdrawDate, r); }).sort(function (a, b) { return a.withdrawDate.localeCompare(b.withdrawDate); }).forEach(function (e, i) {
      var other = e.payMethod !== "체크카드";
      rows.push([i + 1, e.withdrawDate, e.payDate || "", lineName(e.line), fundName(e.fund), catOf(e.cat).name, e.purpose, e.payee, e.detail, n(e.amount), e.payMethod,
        other ? e.exReason || "" : "", other ? (e.exProof ? "작성" : "없음") : "", other ? e.exReported || "" : "", (e.evidence || []).join(", "),
        e.inspected ? "O" : "X", e.photo ? "O" : "X", (e.evidence || []).indexOf(SIMPLE_RECEIPT) >= 0 ? e.simpleApproved || "승인 전" : "", issues(e).join(", ")].map(function (v) { return { v: v, s: "cell" }; }));
    });
    return { name: "지출내역", rows: rows, merges: ["A1:S1"], cols: [6, 12, 12, 16, 10, 16, 26, 14, 26, 13, 10, 30, 8, 12, 20, 10, 6, 14, 24] };
  }
  function exportQuarter() {
    XlsxLite.download(period.year + "년 " + period.quarter + "분기 정산서(급식지원사업_" + ORG.name + ").xlsx", [quarterSheet(), monthlySheet(), ledgerSheet()]);
    toast("분기 정산서·월별 정산서·지출 내역을 한 파일로 내려받았어요.");
  }

  // '보기만' 권한은 입력 칸을 잠가요 (저장은 서버 권한으로도 막혀 있어요)
  function lockForViewer(root) {
    if (MY_ROLE !== "viewer") return;
    $$("input, select, button[data-edit-receipt]", root).forEach(function (x) { x.disabled = true; });
  }
  function lockDialog(form) {
    var ro = MY_ROLE === "viewer";
    $$("input, select", form).forEach(function (x) { x.disabled = ro; });
    $$("button[type=submit], [id^=btn-del]", form).forEach(function (x) { x.hidden = ro || x.hidden; });
  }

  /* ===== 그리기 ===== */
  function renderAll() { renderSummary(); renderLedger(); renderReceipts(); renderMonthly(); renderQuarter(); }
  var TABS = ["ledger", "receipts", "monthly", "quarter"];
  function selectTab(k, focus) {
    TABS.forEach(function (x) { var t = $("#tab-" + x), on = x === k; t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1; $("#panel-" + x).hidden = !on; if (on && focus) t.focus(); });
  }

  /* ===== 지출 기록 창 ===== */
  function options(sel, items, cur) {
    sel.innerHTML = items.map(function (it) { var v = Array.isArray(it) ? it[0] : it, t = Array.isArray(it) ? it[1] : it; return "<option value='" + h(v) + "'" + (v === cur ? " selected" : "") + ">" + h(t) + "</option>"; }).join("");
  }
  var delArmed = false;
  function syncExpenseForm() {
    var f = $("#form-expense"), c = catOf(f.cat.value);
    var ev = $$("[name=ev]", f).filter(function (x) { return x.checked; }).map(function (x) { return x.value; });
    $("#sec-exception").hidden = f.payMethod.value === "체크카드";
    $("#sec-simple").hidden = ev.indexOf(SIMPLE_RECEIPT) < 0;
    $("#wrap-itemized").hidden = ev.indexOf(CARD_SLIP) < 0;
    $("#inspect-help").textContent = c.inspect ? "물품검수조서(" + c.inspect + ")를 지출 건마다 작성하고" + (c.photo ? " 구매 식자재 사진을 함께 붙여요." : " 증빙과 함께 보관해요.") : "이 비목은 물품검수조서가 필요 없어요. 증빙만 챙겨요.";
  }
  function openExpense(id) {
    var e = id ? state.expenses.filter(function (x) { return x.id === id; })[0] : null, f = $("#form-expense");
    f.reset(); $("#expense-error").textContent = "";
    $$("[aria-invalid]", f).forEach(function (x) { x.removeAttribute("aria-invalid"); });
    options(f.line, LINES.map(function (l) { return [l.id, l.name]; }), e ? e.line : LINES[0] && LINES[0].id);
    options(f.fund, FUNDS.map(function (x) { return [x.key, x.name]; }), e ? e.fund : "city");
    options(f.cat, CATS.map(function (c) { return [c.key, c.name + (c.limited ? " (" + LIMIT_RATE + "% 한도)" : "")]; }), e ? e.cat : "food");
    options(f.exReason, [["", "사유를 골라요"]].concat(EXCEPTIONS.map(function (x) { return [x, x]; })), e ? e.exReason || "" : "");
    $("#evidence-checks").innerHTML = EVIDENCE.map(function (x, i) {
      return "<label class='check'><input type='checkbox' name='ev' value='" + h(x) + "' id='e-ev-" + i + "'" + (e && (e.evidence || []).indexOf(x) >= 0 ? " checked" : "") + "><span>" + h(x) + "</span></label>";
    }).join("");
    var v = function (k, d) { return e && e[k] !== undefined ? e[k] : d; };
    f.id.value = v("id", ""); f.withdrawDate.value = v("withdrawDate", todayIso()); f.payDate.value = v("payDate", todayIso());
    f.amount.value = v("amount", ""); f.purpose.value = v("purpose", ""); f.payee.value = v("payee", ""); f.detail.value = v("detail", "");
    f.payMethod.value = v("payMethod", "체크카드"); f.exProof.checked = !!v("exProof", false); f.exReported.value = v("exReported", "");
    f.inspected.checked = !!v("inspected", false); f.photo.checked = !!v("photo", false); f.itemized.checked = !!v("itemized", false);
    f.simpleSubmitted.value = v("simpleSubmitted", ""); f.simpleApproved.value = v("simpleApproved", ""); f.note.value = v("note", "");
    $("#dlg-expense-title").textContent = e ? "지출 기록 고치기" : "지출 기록";
    var del = $("#btn-del-expense"); del.hidden = !e; del.textContent = "지출 삭제"; delArmed = false;
    syncExpenseForm();
    lockDialog(f);
    $("#dlg-expense").showModal();
  }
  function saveExpense(ev) {
    ev.preventDefault();
    var f = $("#form-expense"), lab = function (k) { return f[k].closest("label").firstChild.textContent.trim(); };
    var bad = ["withdrawDate", "amount", "purpose", "payee", "detail"].filter(function (k) { return !String(f[k].value).trim() || (k === "amount" && !(n(f.amount.value) > 0)); });
    $$("[aria-invalid]", f).forEach(function (x) { x.removeAttribute("aria-invalid"); });
    bad.forEach(function (k) { f[k].setAttribute("aria-invalid", "true"); });
    if (bad.length) { $("#expense-error").textContent = "빠진 칸이 있어요: " + bad.map(lab).join(", "); f[bad[0]].focus(); return; }
    if (f.payDate.value && f.withdrawDate.value < f.payDate.value) {
      f.withdrawDate.setAttribute("aria-invalid", "true");
      $("#expense-error").textContent = "통장 출금일이 지급 일시보다 빨라요. 날짜를 확인해 주세요."; f.withdrawDate.focus(); return;
    }
    var data = {
      id: f.id.value || newId("e"), withdrawDate: f.withdrawDate.value, payDate: f.payDate.value, line: f.line.value, fund: f.fund.value, cat: f.cat.value,
      amount: Math.round(n(f.amount.value)), purpose: f.purpose.value.trim(), payee: f.payee.value.trim(), detail: f.detail.value.trim(), payMethod: f.payMethod.value,
      exReason: f.exReason.value, exProof: f.exProof.checked, exReported: f.exReported.value,
      inspected: f.inspected.checked, photo: f.photo.checked, itemized: f.itemized.checked,
      evidence: $$("[name=ev]", f).filter(function (x) { return x.checked; }).map(function (x) { return x.value; }),
      simpleSubmitted: f.simpleSubmitted.value, simpleApproved: f.simpleApproved.value, note: f.note.value.trim()
    };
    var i = state.expenses.findIndex(function (x) { return x.id === data.id; });
    if (i >= 0) state.expenses[i] = data; else state.expenses.push(data);
    $("#dlg-expense").close(); renderAll();
    var is = issues(data);
    persist.expense(data).then(function () { if (is.length) toast("저장했어요. 확인할 점: " + is.join(", ")); });
  }

  /* ===== 교부 기록 창 ===== */
  var rDelArmed = false;
  function openReceipt(id) {
    var x = id ? state.receipts.filter(function (r) { return r.id === id; })[0] : null, f = $("#form-receipt");
    f.reset(); $("#receipt-error").textContent = "";
    options(f.line, LINES.map(function (l) { return [l.id, l.name]; }), x ? x.line : LINES[0] && LINES[0].id);
    options(f.fund, FUNDS.filter(function (k) { return isSubsidy(k.key); }).map(function (k) { return [k.key, k.name]; }), x ? x.fund : "city");
    f.id.value = x ? x.id : ""; f.date.value = x ? x.date : todayIso(); f.kind.value = x ? x.kind : "base";
    f.amount.value = x ? x.amount : ""; f.note.value = x ? x.note : "";
    $("#dlg-receipt-title").textContent = x ? "교부 기록 고치기" : "교부 기록";
    var del = $("#btn-del-receipt"); del.hidden = !x; del.textContent = "삭제"; rDelArmed = false;
    lockDialog(f);
    $("#dlg-receipt").showModal();
  }
  function saveReceipt(ev) {
    ev.preventDefault();
    var f = $("#form-receipt");
    if (!f.date.value || !(n(f.amount.value) > 0)) { $("#receipt-error").textContent = "입금일과 금액을 적어 주세요."; return; }
    var data = { id: f.id.value || newId("r"), date: f.date.value, line: f.line.value, fund: f.fund.value, kind: f.kind.value, amount: Math.round(n(f.amount.value)), note: f.note.value.trim() };
    var i = state.receipts.findIndex(function (x) { return x.id === data.id; });
    if (i >= 0) state.receipts[i] = data; else state.receipts.push(data);
    $("#dlg-receipt").close(); renderAll(); persist.receipt(data);
  }

  /* ===== 시작 ===== */
  // Supabase: 로그인 → 내 기관 → 기관 설정 → 예산 기록 / 로컬: 바로 시작
  function boot() {
    if (!REMOTE) { loadConfig(); state = loadLocal(); return Promise.resolve("이 브라우저에만 저장 중"); }
    $("#ledger-table").innerHTML = "<tbody><tr><td class='empty'>Supabase 에서 불러오는 중이에요…</td></tr></tbody>";
    return DB.ensureSession().then(function () { return DB.myOrgs(); }).then(function (orgs) {
      if (!orgs.length) throw new Error("이 계정이 속한 기관이 없어요. 기관 관리자에게 직원 등록을 부탁해 주세요.");
      var mine = orgs.filter(function (o) { return o.org_id === TodayMeal.currentId(); })[0] || orgs[0];
      ORG_ID = mine.org_id; MY_ROLE = mine.role;
      return DB.loadSettings(ORG_ID).then(function (st) {
        if (mine.orgs && mine.orgs.name && !(st.org && st.org.name)) { st.org = st.org || {}; st.org.name = mine.orgs.name; }
        TodayMeal.useSettings(st);
        loadConfig();
        if (mine.orgs && mine.orgs.name) ORG = Object.assign({}, ORG, { name: (st.org && st.org.name) || mine.orgs.name });
        return loadRemote();
      }).then(function (st) {
        state = st;
        return ["Supabase 연결", mine.display_name, { admin: "기관 관리자", staff: "담당자", viewer: "보기만" }[MY_ROLE]].filter(Boolean).join(" · ");
      });
    });
  }
  function init(dbState) {
    period = startPeriod();
    $("#org-name").textContent = ORG.name;
    $("#db-state").textContent = dbState;
    if (MY_ROLE === "viewer") $$("[data-act=add-expense],[data-act=add-receipt]").forEach(function (b) { b.hidden = true; });
    var years = {}; years[TodayMeal.today().getFullYear()] = 1; years[period.year] = 1;
    Object.keys(state.years).forEach(function (y) { years[y] = 1; });
    $("#sel-year").innerHTML = Object.keys(years).sort().map(function (y) { return "<option value='" + y + "'" + (Number(y) === period.year ? " selected" : "") + ">" + y + "년</option>"; }).join("");
    $("#sel-quarter").value = String(period.quarter);
    $("#sel-year").addEventListener("change", function () { period.year = Number(this.value); renderAll(); });
    $("#sel-quarter").addEventListener("change", function () { period.quarter = Number(this.value); renderAll(); });
    $("#period-form").addEventListener("submit", function (e) { e.preventDefault(); });
    var lf = $("#ledger-filter");
    lf.line.insertAdjacentHTML("beforeend", LINES.map(function (l) { return "<option value='" + h(l.id) + "'>" + h(l.name) + "</option>"; }).join(""));
    lf.addEventListener("change", renderLedger);
    lf.addEventListener("submit", function (e) { e.preventDefault(); });

    TABS.forEach(function (k, i) {
      var t = $("#tab-" + k);
      t.addEventListener("click", function () { selectTab(k); });
      t.addEventListener("keydown", function (e) {
        var nx = e.key === "ArrowRight" ? TABS[(i + 1) % TABS.length] : e.key === "ArrowLeft" ? TABS[(i + TABS.length - 1) % TABS.length] : null;
        if (nx) { e.preventDefault(); selectTab(nx, true); }
      });
    });

    document.addEventListener("click", function (e) {
      var t = e.target.closest("[data-goto],[data-act],[data-edit-expense],[data-edit-receipt],[data-close],[data-month],[data-people-month]");
      if (!t) return;
      if (t.hasAttribute("data-goto")) {
        e.preventDefault();
        if (t.getAttribute("data-filter")) { lf.status.value = t.getAttribute("data-filter"); renderLedger(); }
        selectTab(t.getAttribute("data-goto"), true);
      } else if (t.getAttribute("data-act") === "add-expense") openExpense(null);
      else if (t.getAttribute("data-act") === "add-receipt") openReceipt(null);
      else if (t.hasAttribute("data-edit-expense")) openExpense(t.getAttribute("data-edit-expense"));
      else if (t.hasAttribute("data-edit-receipt")) openReceipt(t.getAttribute("data-edit-receipt"));
      else if (t.hasAttribute("data-close")) t.closest("dialog").close();
      else if (t.hasAttribute("data-month")) { monthSel = Number(t.getAttribute("data-month")); renderMonthly(); }
      else if (t.hasAttribute("data-people-month")) { peopleMonth = Number(t.getAttribute("data-people-month")); renderReceipts(); }
    });
    // 표 안에서 바로 적는 칸 (인원·이월액·비고)
    document.addEventListener("change", function (e) {
      var t = e.target, yd = yearData(), q = String(period.quarter);
      var done;
      if (t.hasAttribute("data-people")) {
        var p = t.getAttribute("data-people").split("|"), key = ym(peopleMonth);
        state.people[key] = state.people[key] || {}; state.people[key][p[0]] = state.people[key][p[0]] || {};
        state.people[key][p[0]][p[1]] = t.value === "" ? undefined : n(t.value);
        done = persist.people(key, p[0]);
      } else if (t.hasAttribute("data-applied")) {
        var al = t.getAttribute("data-applied");
        yd.applied[q] = yd.applied[q] || {}; yd.applied[q][al] = t.value === "" ? undefined : n(t.value);
        done = persist.quarterLine(period.year, period.quarter, al);
      } else if (t.hasAttribute("data-opening")) {
        var o = t.getAttribute("data-opening").split("|");
        yd.opening[o[0]] = yd.opening[o[0]] || {}; yd.opening[o[0]][o[1]] = n(t.value);
        done = persist.opening(period.year, o[0]);
      } else if (t.hasAttribute("data-note")) {
        var nl = t.getAttribute("data-note");
        yd.notes[q] = yd.notes[q] || {}; yd.notes[q][nl] = t.value.trim();
        done = persist.quarterLine(period.year, period.quarter, nl);
      } else return;
      void done;
      renderSummary(); renderMonthly(); renderQuarter();
    });

    var fe = $("#form-expense");
    fe.addEventListener("change", syncExpenseForm);
    fe.addEventListener("submit", saveExpense);
    $("#form-receipt").addEventListener("submit", saveReceipt);
    $("#btn-del-expense").addEventListener("click", function () {
      if (!delArmed) { delArmed = true; this.textContent = "한 번 더 누르면 지워져요"; return; }
      var id = fe.id.value; state.expenses = state.expenses.filter(function (x) { return x.id !== id; });
      $("#dlg-expense").close(); renderAll(); persist.expenseDeleted(id);
    });
    $("#btn-del-receipt").addEventListener("click", function () {
      if (!rDelArmed) { rDelArmed = true; this.textContent = "한 번 더 누르면 지워져요"; return; }
      var id = $("#form-receipt").id.value; state.receipts = state.receipts.filter(function (x) { return x.id !== id; });
      $("#dlg-receipt").close(); renderAll(); persist.receiptDeleted(id);
    });
    $("#btn-export").addEventListener("click", exportQuarter);
    var resetArmed = false;
    $("#btn-reset").addEventListener("click", function () {
      if (!resetArmed) { resetArmed = true; this.textContent = "한 번 더 누르면 입력한 내용이 지워져요"; return; }
      resetArmed = false; this.textContent = "예시 데이터로 되돌리기"; state = seed(); saveLocal(); renderAll();
    });
    // Supabase 를 쓸 때는 예시 데이터로 되돌리기를 숨겨요 (실제 기록이 지워지면 안 되니까요)
    // 우리 기관 시험에서도 숨겨요 (예시가 우리 기관 장부에 섞이지 않게)
    $("#btn-reset").closest(".reset-row").hidden = REMOTE || !TodayMeal.useExamples();

    if (!LINES.length) toast("기관 설정 ‘예산·보고’에서 정산서 사업 구분을 먼저 정해 주세요.");
    renderAll();
  }

  boot().then(init).catch(function (e) {
    $("#ledger-table").innerHTML = "<tbody><tr><td class='empty'>" + h(e.message) + "</td></tr></tbody>";
    toast(e.message);
  });
})();
