/* 예산·보고 화면 — 보조금 신청서·정산서, 발주 금액·정산, 구청 보고양식, 분기(3개월) 엑셀 저장.
 * 지금은 가짜 데이터를 브라우저(localStorage)에 저장합니다.
 * 나중에 Google 스프레드시트 등으로 옮길 때는 loadState / saveState만 고치면 됩니다.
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
  var ORG_NAME = "○○노인복지관";
  var STORAGE_KEY = "todaymeal.budget.v2";

  /* ===== 예시 데이터 (가짜) ===== */
  function seed() {
    var b = function (apply, grant) { return { apply: apply, grant: grant }; };
    return {
      budgets: {
        "2026": {
          dining: { city: b(50000000, 48000000), district: b(25000000, 24000000), self: b(6000000, 6000000) },
          lunchbox: { city: b(30000000, 30000000), district: b(15000000, 15000000), self: b(3000000, 3000000) },
          sidedish: { city: b(20000000, 18000000), district: b(10000000, 9000000), self: b(2000000, 2000000) }
        }
      },
      orders: [
        { id: "o1", no: "PO-2026-04-01", date: "2026-04-06", program: "dining", fund: "city", vendor: "○○농산", items: "쌀, 잡곡, 채소류", amount: 9800000, inspectedAmount: 9800000, paidAmount: 9800000, paidDate: "2026-04-09", note: "" },
        { id: "o2", no: "PO-2026-05-01", date: "2026-05-08", program: "lunchbox", fund: "district", vendor: "△△식품", items: "반찬류 일괄", amount: 6400000, inspectedAmount: 6400000, paidAmount: 6400000, paidDate: "2026-05-12", note: "" },
        { id: "o3", no: "PO-2026-07-01", date: "2026-07-01", program: "dining", fund: "city", vendor: "○○농산", items: "쌀 20kg×30, 잡곡 5kg×12", amount: 1860000, inspectedAmount: 1860000, paidAmount: 1860000, paidDate: "2026-07-03", note: "" },
        { id: "o4", no: "PO-2026-07-02", date: "2026-07-03", program: "lunchbox", fund: "city", vendor: "△△식품", items: "반찬류, 3칸 용기 500개", amount: 2450000, inspectedAmount: 2380000, paidAmount: 2380000, paidDate: "2026-07-06", note: "용기 50개 품절로 감액" },
        { id: "o5", no: "PO-2026-07-03", date: "2026-07-14", program: "dining", fund: "district", vendor: "◇◇마트", items: "위생장갑, 앞치마, 세제", amount: 184000, inspectedAmount: 184000, paidAmount: 184000, paidDate: "2026-07-15", note: "" },
        { id: "o6", no: "PO-2026-08-01", date: "2026-08-04", program: "sidedish", fund: "city", vendor: "□□축산", items: "돼지고기 40kg, 닭고기 30kg", amount: 1320000, inspectedAmount: 1320000, paidAmount: 1320000, paidDate: "2026-08-05", note: "" },
        { id: "o7", no: "PO-2026-08-02", date: "2026-08-18", program: "sidedish", fund: "self", vendor: "◎◎상회", items: "고춧가루, 참기름", amount: 90000, inspectedAmount: 86000, paidAmount: 86000, paidDate: "2026-08-19", note: "" },
        { id: "o8", no: "PO-2026-09-01", date: "2026-09-01", program: "dining", fund: "city", vendor: "○○농산", items: "채소류, 사과 10kg×6", amount: 1540000, inspectedAmount: 1490000, paidAmount: 1450000, paidDate: "2026-09-03", note: "사과 등급 조정 차액 확인 중" },
        { id: "o9", no: "PO-2026-09-02", date: "2026-09-22", program: "lunchbox", fund: "district", vendor: "△△식품", items: "도시락 반찬류(10월분)", amount: 2100000, inspectedAmount: null, paidAmount: null, paidDate: "", note: "" },
        { id: "o10", no: "PO-2026-10-01", date: "2026-10-05", program: "dining", fund: "city", vendor: "○○농산", items: "쌀 20kg×25, 계란 30구×20", amount: 1720000, inspectedAmount: 1720000, paidAmount: 1720000, paidDate: "2026-10-06", note: "" }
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
  function has(v) { return v !== null && v !== undefined && v !== ""; }
  function nameOf(list, key) { for (var i = 0; i < list.length; i++) if (list[i].key === key) return list[i].name; return key || ""; }
  function uid(p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function todayIso() { var d = new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function chip(cls, text) { return '<span class="chip ' + cls + '">' + h(text) + "</span>"; }
  function sumBy(list, f) { return list.reduce(function (s, x) { return s + (Number(f(x)) || 0); }, 0); }

  /* ===== 기간 (3개월 단위) ===== */
  var period = (function () {
    var d = new Date();
    var y = d.getFullYear(), m = d.getMonth() + 1, q = Math.ceil(m / 3);
    // 분기 첫 달은 막 끝난 분기를 보고하는 시기라서 이전 분기를 먼저 보여 줘요.
    if (m % 3 === 1) { q -= 1; if (q === 0) { q = 4; y -= 1; } }
    return { year: y, quarter: q };
  })();
  function cur() {
    var y = period.year, q = period.quarter, sm = q * 3 - 2, em = q * 3;
    return {
      start: y + "-" + pad(sm) + "-01",
      end: y + "-" + pad(em) + "-" + pad(new Date(y, em, 0).getDate()),
      label: y + "년 " + q + "분기",
      months: sm + "~" + em + "월"
    };
  }
  function inRange(date, r) { return !!date && date >= r.start && date <= r.end; }
  function ytd(date, r) { return !!date && date >= period.year + "-01-01" && date <= r.end; }

  /* ===== 계산 ===== */
  function budgetOf(program, fund, kind) {
    var y = state.budgets[String(period.year)] || {};
    var c = y[program] && y[program][fund];
    return (c && c[kind]) || 0;
  }
  function paidOrders(test) { return state.orders.filter(function (o) { return has(o.paidAmount) && test(o.paidDate); }); }
  function paidInQuarter() { var r = cur(); return paidOrders(function (d) { return inRange(d, r); }); }
  function paidToDate() { var r = cur(); return paidOrders(function (d) { return ytd(d, r); }); }
  function byPaidDate(a, b) { return (a.paidDate || "").localeCompare(b.paidDate || "") || a.date.localeCompare(b.date); }

  // 정산 기준 금액 = 검수 금액(없으면 발주 금액)
  function settlement(o) {
    var base = has(o.inspectedAmount) ? Number(o.inspectedAmount) : Number(o.amount);
    if (!has(o.paidAmount)) return { base: base, diff: null, text: "미정산" };
    var diff = base - Number(o.paidAmount);
    return { base: base, diff: diff, text: diff === 0 ? "정산 완료" : "차액 확인" };
  }
  // 발주·정산 표에 보일 발주: 발주일이나 지급일이 분기 안
  function quarterOrders() {
    var r = cur();
    return state.orders.filter(function (o) { return inRange(o.date, r) || inRange(o.paidDate, r); })
      .sort(function (a, b) { return a.date.localeCompare(b.date); });
  }

  /* ===== 보고서 (화면 표와 엑셀이 같은 행을 씀) =====
   * 구청 양식 지침을 받으면 여기의 열 이름·순서만 고치면 됩니다.
   * 칸 값 { v: 값, b: true } 는 굵은 글씨(합계 줄)입니다.
   */
  var B = function (v) { return { v: v, b: true }; };
  var REPORTS = {
    application: {
      title: function () { return period.year + "년 보조금 신청서"; },
      sheet: "보조금신청서",
      build: function () {
        var rows = [["사업", "재원", "신청액", "교부 결정액", "차이(신청-교부)"]];
        var T = { a: 0, g: 0 };
        PROGRAMS.forEach(function (p) {
          var P = { a: 0, g: 0 };
          FUNDS.forEach(function (f) {
            var a = budgetOf(p.key, f.key, "apply"), g = budgetOf(p.key, f.key, "grant");
            rows.push([p.name, f.name, a, g, a - g]);
            P.a += a; P.g += g;
          });
          rows.push([B(p.name + " 소계"), "", B(P.a), B(P.g), B(P.a - P.g)]);
          T.a += P.a; T.g += P.g;
        });
        rows.push([B("총계"), "", B(T.a), B(T.g), B(T.a - T.g)]);
        return { rows: rows, cols: [16, 12, 16, 16, 16] };
      }
    },
    settlement: {
      title: function () { return cur().label + " 보조금 정산서"; },
      sheet: "보조금정산서",
      build: function () {
        var q = paidInQuarter(), y = paidToDate();
        var amt = function (list, p, f) { return sumBy(list.filter(function (o) { return o.program === p && o.fund === f; }), function (o) { return o.paidAmount; }); };
        var rows = [["재원", "사업", "교부액", "분기 집행액", "누계 집행액", "잔액", "집행률(%)"]];
        var T = { b: 0, q: 0, y: 0 };
        FUNDS.forEach(function (f) {
          var F = { b: 0, q: 0, y: 0 };
          PROGRAMS.forEach(function (p) {
            var b = budgetOf(p.key, f.key, "grant"), qa = amt(q, p.key, f.key), ya = amt(y, p.key, f.key);
            rows.push([f.name, p.name, b, qa, ya, b - ya, pct(ya, b)]);
            F.b += b; F.q += qa; F.y += ya;
          });
          rows.push([B(f.name + " 소계"), "", B(F.b), B(F.q), B(F.y), B(F.b - F.y), B(pct(F.y, F.b))]);
          T.b += F.b; T.q += F.q; T.y += F.y;
        });
        rows.push([B("총계"), "", B(T.b), B(T.q), B(T.y), B(T.b - T.y), B(pct(T.y, T.b))]);
        return { rows: rows, cols: [16, 12, 16, 16, 16, 16, 11] };
      }
    },
    orders: {
      title: function () { return cur().label + " 발주 금액·정산"; },
      sheet: "발주정산",
      build: function () {
        var rows = [["발주번호", "발주일", "사업", "재원", "업체", "품목", "발주 금액", "검수 금액", "정산(지급) 금액", "지급일(통장 출금일)", "차액", "상태", "비고"]];
        var list = quarterOrders();
        list.forEach(function (o) {
          var s = settlement(o);
          rows.push([o.no, o.date, nameOf(PROGRAMS, o.program), nameOf(FUNDS, o.fund), o.vendor, o.items, Number(o.amount),
            has(o.inspectedAmount) ? Number(o.inspectedAmount) : "", has(o.paidAmount) ? Number(o.paidAmount) : "",
            o.paidDate || "", s.diff === null ? "" : s.diff, s.text, o.note || ""]);
        });
        if (list.length) {
          rows.push([B("합계 " + list.length + "건"), "", "", "", "", "", B(sumBy(list, function (o) { return o.amount; })),
            B(sumBy(list, function (o) { return o.inspectedAmount; })), B(sumBy(list, function (o) { return o.paidAmount; })), "", "", "", ""]);
        }
        return { rows: rows, cols: [16, 12, 10, 10, 14, 26, 14, 14, 16, 18, 12, 10, 26], count: list.length, list: list };
      }
    },
    district: {
      title: function () { return cur().label + " 구청 보고 (" + cur().months + " 지출 내역)"; },
      sheet: "구청보고",
      build: function () {
        var list = paidInQuarter().sort(byPaidDate);
        var rows = [["번호", "지급일(통장 출금일)", "사업", "재원", "발주번호", "지급대상", "내역", "발주 금액", "검수 금액", "지급 금액", "비고"]];
        list.forEach(function (o, i) {
          rows.push([i + 1, o.paidDate, nameOf(PROGRAMS, o.program), nameOf(FUNDS, o.fund), o.no, o.vendor, o.items,
            Number(o.amount), has(o.inspectedAmount) ? Number(o.inspectedAmount) : "", Number(o.paidAmount), o.note || ""]);
        });
        if (list.length) {
          rows.push([B("합계"), "", "", "", "", "", "", "", "", B(sumBy(list, function (o) { return o.paidAmount; })), ""]);
          rows.push([]);
          rows.push([B("사업·재원별 합계"), "", B("사업"), B("재원"), "", "", "", "", "", B("지급 금액"), ""]);
          PROGRAMS.forEach(function (p) {
            FUNDS.forEach(function (f) {
              var s = sumBy(list.filter(function (o) { return o.program === p.key && o.fund === f.key; }), function (o) { return o.paidAmount; });
              if (s) rows.push(["", "", p.name, f.name, "", "", "", "", "", s, ""]);
            });
          });
        }
        return { rows: rows, cols: [8, 18, 10, 10, 16, 14, 28, 14, 14, 14, 26], count: list.length };
      }
    }
  };
  var REPORT_ORDER = ["application", "settlement", "orders", "district"];

  /* ===== 엑셀 ===== */
  function sheetFor(key) {
    var rep = REPORTS[key], b = rep.build();
    var head = b.rows[0].map(function (c) { return { v: c, b: true }; });
    var rows = [[B(rep.title())], ["기관: " + ORG_NAME, "", "작성일: " + todayIso()], [], head].concat(b.rows.slice(1));
    return { name: rep.sheet, rows: rows, cols: b.cols, header: 0 };
  }
  function stamp(key) { return key === "application" ? period.year + "년" : period.year + "년_" + period.quarter + "분기"; }
  function exportAll() {
    XlsxLite.download("오늘한끼_예산보고_" + stamp() + ".xlsx", REPORT_ORDER.map(sheetFor));
  }
  function exportOne(key) {
    XlsxLite.download("오늘한끼_" + REPORTS[key].sheet + "_" + stamp(key) + ".xlsx", [sheetFor(key)]);
  }

  /* ===== 화면 그리기 ===== */
  // 보고서 행을 화면 표로 그림. format[열번호]: "won" | "pct" | function(값, 행번호)
  function drawTable(key, opts) {
    var b = REPORTS[key].build(), rows = b.rows, fmt = opts.format || {};
    var val = function (c) { return c && typeof c === "object" ? c.v : c; };
    var isBold = function (row) { return row.some(function (c) { return c && typeof c === "object" && c.b; }); };
    var numCol = function (i) { return fmt[i] === "won" || fmt[i] === "pct"; };
    var cols = rows[0].length + (opts.extraHead ? 1 : 0);
    var html = "<thead><tr>" + rows[0].map(function (c, i) {
      return "<th" + (numCol(i) ? " class='num'" : "") + ">" + h(c) + "</th>";
    }).join("") + (opts.extraHead ? "<th>" + opts.extraHead + "</th>" : "") + "</tr></thead><tbody>";
    if (b.count === 0) html += "<tr><td colspan='" + cols + "' class='empty'>" + h(opts.empty) + "</td></tr>";
    rows.slice(1).forEach(function (row, ri) {
      if (!row.length) { html += "<tr class='gap'><td colspan='" + cols + "'></td></tr>"; return; }
      html += "<tr" + (isBold(row) ? " class='total'" : "") + ">";
      for (var i = 0; i < rows[0].length; i++) {
        var v = val(row[i]), f = fmt[i], out;
        if (typeof f === "function") out = f(v, ri);
        else if (f === "won" && typeof v === "number") out = won(v);
        else if (f === "pct" && typeof v === "number") out = v + "%";
        else out = h(v);
        html += "<td" + (numCol(i) ? " class='num'" : "") + ">" + out + "</td>";
      }
      if (opts.extraHead) html += "<td>" + opts.extra(ri) + "</td>";
      html += "</tr>";
    });
    $("#table-" + key).innerHTML = html + "</tbody>";
    $("#title-" + key).textContent = REPORTS[key].title();
    return b;
  }

  function renderAll() {
    var r = cur();
    drawTable("application", { format: { 2: "won", 3: "won", 4: "won" } });

    $("#desc-settlement").textContent = "교부 결정액 기준이에요. 집행액은 발주·정산의 지급 금액을 통장 출금일로 셈하고, 누계는 1월부터 " + r.months.split("~")[1] + "까지예요.";
    drawTable("settlement", { format: { 2: "won", 3: "won", 4: "won", 5: "won", 6: "pct" } });

    var orders = quarterOrders();
    var STATUS = { "정산 완료": "chip-ok", "차액 확인": "chip-warn", "미정산": "chip-none" };
    var wonOr = function (empty) { return function (v, ri) { return v === "" ? (ri < orders.length ? empty : "") : won(v); }; };
    drawTable("orders", {
      format: {
        6: "won", 7: wonOr(chip("chip-warn", "검수 전")), 8: wonOr(chip("chip-none", "지급 전")), 10: wonOr("-"),
        11: function (v) { return STATUS[v] ? chip(STATUS[v], v) : h(v); }
      },
      empty: r.label + "에 기록된 발주가 없어요.",
      extraHead: "<span class='visually-hidden'>관리</span>",
      extra: function (ri) { return ri < orders.length ? "<button type='button' class='btn btn-line' data-edit-order='" + h(orders[ri].id) + "'>수정</button>" : ""; }
    });
    // 숫자 열 오른쪽 정렬 (함수로 그린 열)
    $$("#table-orders tr").forEach(function (tr) { [7, 8, 10].forEach(function (i) { if (tr.children[i]) tr.children[i].classList.add("num"); }); });

    drawTable("district", { format: { 7: "won", 8: "won", 9: "won" }, empty: r.label + "에 지급한 내역이 없어요." });
  }

  /* ===== 탭 ===== */
  function selectTab(key, focus) {
    REPORT_ORDER.forEach(function (k) {
      var t = $("#tab-" + k), on = k === key;
      t.setAttribute("aria-selected", on);
      t.tabIndex = on ? 0 : -1;
      $("#panel-" + k).hidden = !on;
      if (on && focus) t.focus();
    });
  }

  /* ===== 발주 기록 창 ===== */
  function fillSelect(sel, items, current) {
    sel.innerHTML = items.map(function (it) {
      return "<option value='" + h(it.key) + "'" + (it.key === current ? " selected" : "") + ">" + h(it.name) + "</option>";
    }).join("");
  }
  var deleteArmed = false;
  function openOrder(id) {
    var o = id ? state.orders.filter(function (x) { return x.id === id; })[0] : null;
    var f = $("#form-order");
    f.reset();
    $("#order-error").textContent = "";
    $$("[aria-invalid]", f).forEach(function (el) { el.removeAttribute("aria-invalid"); });
    fillSelect(f.program, PROGRAMS, o ? o.program : PROGRAMS[0].key);
    fillSelect(f.fund, FUNDS, o ? o.fund : FUNDS[0].key);
    f.id.value = o ? o.id : "";
    f.no.value = o ? o.no : "";
    f.date.value = o ? o.date : todayIso();
    f.vendor.value = o ? o.vendor : "";
    f.items.value = o ? o.items : "";
    f.amount.value = o ? o.amount : "";
    f.inspectedAmount.value = o && has(o.inspectedAmount) ? o.inspectedAmount : "";
    f.paidAmount.value = o && has(o.paidAmount) ? o.paidAmount : "";
    f.paidDate.value = o ? o.paidDate || "" : "";
    f.note.value = o ? o.note || "" : "";
    $("#dlg-order-title").textContent = o ? "발주 기록 고치기" : "발주 기록";
    var del = $("#btn-delete-order");
    del.hidden = !o;
    del.textContent = "발주 삭제";
    deleteArmed = false;
    $("#dlg-order").showModal();
  }
  function saveOrder(ev) {
    ev.preventDefault();
    var f = $("#form-order");
    var label = function (n) { return f[n].closest("label").firstChild.textContent.trim(); };
    var bad = ["no", "date", "vendor", "items", "amount"].filter(function (n) {
      return !String(f[n].value).trim() || (n === "amount" && !(Number(f.amount.value) > 0));
    });
    // 지급 금액과 지급일은 둘 다 있거나 둘 다 없어야 해요.
    var paidA = f.paidAmount.value !== "", paidD = f.paidDate.value !== "";
    if (paidA && !paidD) bad.push("paidDate");
    if (paidD && !paidA) bad.push("paidAmount");
    $$("[aria-invalid]", f).forEach(function (el) { el.removeAttribute("aria-invalid"); });
    bad.forEach(function (n) { f[n].setAttribute("aria-invalid", "true"); });
    if (bad.length) {
      $("#order-error").textContent = "빠진 칸이 있어요: " + bad.map(label).join(", ");
      f[bad[0]].focus();
      return;
    }
    if (paidD && f.paidDate.value < f.date.value) {
      f.paidDate.setAttribute("aria-invalid", "true");
      $("#order-error").textContent = "지급일이 발주일보다 빨라요. 날짜를 확인해 주세요.";
      f.paidDate.focus();
      return;
    }
    var num = function (v) { return v === "" ? null : Math.round(Number(v)); };
    var data = {
      id: f.id.value || uid("o"), no: f.no.value.trim(), date: f.date.value,
      program: f.program.value, fund: f.fund.value, vendor: f.vendor.value.trim(), items: f.items.value.trim(),
      amount: num(f.amount.value), inspectedAmount: num(f.inspectedAmount.value),
      paidAmount: num(f.paidAmount.value), paidDate: f.paidDate.value, note: f.note.value.trim()
    };
    var i = state.orders.findIndex(function (x) { return x.id === data.id; });
    if (i >= 0) state.orders[i] = data; else state.orders.push(data);
    saveState();
    $("#dlg-order").close();
    renderAll();
  }

  /* ===== 신청액·교부액 입력 창 ===== */
  function openBudget() {
    $("#budget-help").textContent = period.year + "년 사업별·재원별 신청액과 교부 결정액을 원 단위로 적어요.";
    var html = "<thead><tr><th>사업</th><th>재원</th><th>신청액</th><th>교부 결정액</th></tr></thead><tbody>";
    PROGRAMS.forEach(function (p) {
      FUNDS.forEach(function (f, i) {
        var cell = function (kind, text) {
          return "<td><label class='field'><span class='visually-hidden'>" + h(p.name + " " + f.name + " " + text) + "</span>" +
            "<input class='input' type='number' min='0' step='1' inputmode='numeric' id='b-" + p.key + "-" + f.key + "-" + kind + "' value='" + budgetOf(p.key, f.key, kind) + "'></label></td>";
        };
        html += "<tr>" + (i === 0 ? "<td rowspan='" + FUNDS.length + "' class='card-title nowrap'>" + h(p.name) + "</td>" : "") +
          "<td class='nowrap'>" + h(f.name) + "</td>" + cell("apply", "신청액") + cell("grant", "교부 결정액") + "</tr>";
      });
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
        var get = function (kind) { return Math.max(0, Math.round(Number($("#b-" + p.key + "-" + f.key + "-" + kind).value) || 0)); };
        state.budgets[y][p.key][f.key] = { apply: get("apply"), grant: get("grant") };
      });
    });
    saveState();
    $("#dlg-budget").close();
    renderAll();
  }

  /* ===== 시작 ===== */
  function init() {
    var years = {};
    years[new Date().getFullYear()] = 1;
    years[period.year] = 1;
    Object.keys(state.budgets).forEach(function (y) { years[y] = 1; });
    state.orders.forEach(function (o) { if (o.date) years[o.date.slice(0, 4)] = 1; });
    var ys = Object.keys(years).map(Number).sort();
    $("#sel-year").innerHTML = ys.map(function (y) { return "<option value='" + y + "'" + (y === period.year ? " selected" : "") + ">" + y + "년</option>"; }).join("");
    $("#sel-quarter").value = String(period.quarter);
    $("#sel-year").addEventListener("change", function () { period.year = Number(this.value); renderAll(); });
    $("#sel-quarter").addEventListener("change", function () { period.quarter = Number(this.value); renderAll(); });
    $("#period-form").addEventListener("submit", function (e) { e.preventDefault(); });

    REPORT_ORDER.forEach(function (k, i) {
      var t = $("#tab-" + k);
      t.addEventListener("click", function () { selectTab(k); });
      t.addEventListener("keydown", function (e) {
        var n = null, L = REPORT_ORDER.length;
        if (e.key === "ArrowRight") n = REPORT_ORDER[(i + 1) % L];
        if (e.key === "ArrowLeft") n = REPORT_ORDER[(i - 1 + L) % L];
        if (e.key === "Home") n = REPORT_ORDER[0];
        if (e.key === "End") n = REPORT_ORDER[L - 1];
        if (n) { e.preventDefault(); selectTab(n, true); }
      });
    });

    document.addEventListener("click", function (e) {
      var t = e.target.closest("[data-edit-order],[data-export],[data-close]");
      if (!t) return;
      if (t.hasAttribute("data-edit-order")) openOrder(t.getAttribute("data-edit-order"));
      else if (t.hasAttribute("data-export")) exportOne(t.getAttribute("data-export"));
      else if (t.hasAttribute("data-close")) t.closest("dialog").close();
    });

    $("#btn-export-all").addEventListener("click", exportAll);
    $("#btn-add-order").addEventListener("click", function () { openOrder(null); });
    $("#btn-edit-budget").addEventListener("click", openBudget);
    $("#form-order").addEventListener("submit", saveOrder);
    $("#form-budget").addEventListener("submit", saveBudget);

    // 지우기는 두 번 눌러 확인해요.
    $("#btn-delete-order").addEventListener("click", function () {
      if (!deleteArmed) { deleteArmed = true; this.textContent = "한 번 더 누르면 지워져요"; return; }
      var id = $("#form-order").id.value;
      state.orders = state.orders.filter(function (x) { return x.id !== id; });
      saveState(); $("#dlg-order").close(); renderAll();
    });
    var resetArmed = false;
    $("#btn-reset").addEventListener("click", function () {
      if (!resetArmed) { resetArmed = true; this.textContent = "한 번 더 누르면 입력한 내용이 지워져요"; return; }
      resetArmed = false; this.textContent = "예시 데이터로 되돌리기";
      state = seed(); saveState(); renderAll();
    });

    renderAll();
  }

  init();
})();
