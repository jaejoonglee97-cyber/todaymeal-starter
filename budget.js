/* 예산·보고 화면 모듈 — 보조금 신청서·정산서, 발주 금액·정산, 구청 보고양식, 분기(3개월) 엑셀 저장.
 *
 * 기관마다 다른 것(기관 이름, 사업·재원 목록, 엑셀 양식)은 이 파일에 쓰지 않고
 * orgs/<기관>.js 의 modules.budget 설정에서 읽습니다. (MODULES.md 참고)
 *
 * 지금은 가짜 데이터를 브라우저(localStorage)에 기관별로 저장합니다.
 * 나중에 Google 스프레드시트 등으로 옮길 때는 loadState / saveState만 고치면 됩니다.
 */
(function () {
  "use strict";

  /* ===== 기관 설정 ===== */
  var ORG = TodayMeal.org();
  var CFG = TodayMeal.module("budget");
  var PROGRAMS = ORG.programs || [];
  var FUNDS = ORG.funds || [];
  var FORMS = CFG.forms || {};
  var FORM_ORDER = (CFG.formOrder || Object.keys(FORMS)).filter(function (k) { return FORMS[k]; });
  var STORAGE_KEY = "todaymeal.budget.v3." + ORG.id;

  /* ===== 예시 데이터 (가짜) — 기관에 없는 사업·재원 자료는 화면에서 빠집니다 ===== */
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
  function find(list, key) { for (var i = 0; i < list.length; i++) if (list[i].key === key) return list[i]; return null; }
  function uid(p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function todayIso() { var d = new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function chip(cls, text) { return '<span class="chip ' + cls + '">' + h(text) + "</span>"; }
  function sumBy(list, f) { return list.reduce(function (s, x) { return s + (Number(f(x)) || 0); }, 0); }
  function known(o) { return find(PROGRAMS, o.program) && find(FUNDS, o.fund); }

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
  // 양식 글 안의 {기관명} 등에 들어갈 값
  function vars() {
    var r = cur();
    return { "기관명": ORG.name, "연도": period.year, "분기": period.quarter, "기간": r.label + "(" + r.months + ")",
      "시작일": r.start, "종료일": r.end, "작성일": todayIso() };
  }

  /* ===== 양식이 쓰는 자료 (source) ===== */
  function budgetOf(program, fund, kind) {
    var y = state.budgets[String(period.year)] || {};
    var c = y[program] && y[program][fund];
    return (c && c[kind]) || 0;
  }
  function settlement(o) {
    // 정산 기준 = 검수 금액(없으면 발주 금액)
    var base = has(o.inspectedAmount) ? Number(o.inspectedAmount) : Number(o.amount);
    if (!has(o.paidAmount)) return { diff: "", status: "미정산" };
    var diff = base - Number(o.paidAmount);
    return { diff: diff, status: diff === 0 ? "정산 완료" : "차액 확인" };
  }
  function orderRow(o) {
    var s = settlement(o);
    return {
      id: o.id, no: o.no, date: o.date, program: o.program, fund: o.fund,
      programName: find(PROGRAMS, o.program).name, fundName: find(FUNDS, o.fund).name,
      vendor: o.vendor, items: o.items, amount: Number(o.amount),
      inspectedAmount: has(o.inspectedAmount) ? Number(o.inspectedAmount) : "",
      paidAmount: has(o.paidAmount) ? Number(o.paidAmount) : "", paidDate: o.paidDate || "",
      diff: s.diff, status: s.status, note: o.note || ""
    };
  }
  var SOURCES = {
    budgetRows: function () {
      var r = cur();
      var paid = state.orders.filter(function (o) { return known(o) && has(o.paidAmount); });
      var spent = function (p, f, test) {
        return sumBy(paid.filter(function (o) { return o.program === p && o.fund === f && test(o.paidDate); }), function (o) { return o.paidAmount; });
      };
      var rows = [];
      PROGRAMS.forEach(function (p) {
        FUNDS.forEach(function (f) {
          var apply = budgetOf(p.key, f.key, "apply"), grant = budgetOf(p.key, f.key, "grant");
          var q = spent(p.key, f.key, function (d) { return inRange(d, r); });
          var y = spent(p.key, f.key, function (d) { return ytd(d, r); });
          rows.push({ program: p.key, fund: f.key, programName: p.name, fundName: f.name,
            apply: apply, grant: grant, diff: apply - grant, quarterSpent: q, ytdSpent: y, balance: grant - y, rate: pct(y, grant) });
        });
      });
      return rows;
    },
    orders: function () {
      var r = cur();
      return state.orders.filter(function (o) { return known(o) && (inRange(o.date, r) || inRange(o.paidDate, r)); })
        .sort(function (a, b) { return a.date.localeCompare(b.date); }).map(orderRow);
    },
    payments: function () {
      var r = cur();
      return state.orders.filter(function (o) { return known(o) && has(o.paidAmount) && inRange(o.paidDate, r); })
        .sort(function (a, b) { return a.paidDate.localeCompare(b.paidDate) || a.date.localeCompare(b.date); }).map(orderRow);
    }
  };

  function buildForm(key) {
    var form = FORMS[key];
    var src = SOURCES[form.source];
    if (!src) throw new Error("양식 '" + form.name + "'의 source '" + form.source + "' 를 찾을 수 없어요.");
    return ReportEngine.build(form, src(), {
      vars: vars(),
      groupOrder: {
        programName: PROGRAMS.map(function (p) { return p.name; }),
        fundName: FUNDS.map(function (f) { return f.name; })
      }
    });
  }

  /* ===== 엑셀 ===== */
  function fileName(key) {
    var f = FORMS[key];
    return TodayMeal.fill(f.file || "{기관명}_" + (f.sheet || f.name) + "_{연도}년_{분기}분기", vars()) + ".xlsx";
  }
  function exportAll() {
    XlsxLite.download(TodayMeal.fill(CFG.allFile || "{기관명}_예산보고_{연도}년_{분기}분기", vars()) + ".xlsx",
      FORM_ORDER.map(function (k) { return buildForm(k).sheet; }));
  }
  function exportOne(key) { XlsxLite.download(fileName(key), [buildForm(key).sheet]); }

  /* ===== 화면: 탭·패널 만들기 (양식 수만큼) ===== */
  var ACTIONS = {
    budgetRows: "<button type='button' class='btn btn-line' data-action='edit-budget'>신청액·교부액 입력</button>",
    orders: "<button type='button' class='btn btn-line' data-action='add-order'>발주 기록 +</button>"
  };
  function buildShell() {
    $("#tabs").innerHTML = FORM_ORDER.map(function (k, i) {
      return "<button type='button' role='tab' class='tab' id='tab-" + k + "' aria-controls='panel-" + k + "' aria-selected='" + (i === 0) + "'" + (i ? " tabindex='-1'" : "") + ">" + h(FORMS[k].name) + "</button>";
    }).join("");
    $("#panels").innerHTML = FORM_ORDER.map(function (k, i) {
      var f = FORMS[k];
      // 같은 자료를 쓰는 양식이 여러 개면 입력 버튼은 처음 것에만
      var first = FORM_ORDER.filter(function (x) { return FORMS[x].source === f.source; })[0] === k;
      return "<section class='tab-panel' id='panel-" + k + "' role='tabpanel' aria-labelledby='tab-" + k + "'" + (i ? " hidden" : "") + ">" +
        "<div class='panel-head'><div><h2 class='title' id='title-" + k + "'></h2><p class='panel-desc'>" + h(f.desc || "") + "</p></div>" +
        "<div class='panel-actions'>" + (first && ACTIONS[f.source] ? ACTIONS[f.source] : "") +
        "<button type='button' class='btn btn-dark' data-export='" + k + "'>" + h(f.name) + " 엑셀 받기</button></div></div>" +
        "<div class='card table-card'><p class='form-info' id='info-" + k + "'></p>" +
        "<div class='table-wrap'><table class='data-table' id='table-" + k + "'></table></div>" +
        "<p class='form-info' id='foot-" + k + "'></p></div></section>";
    }).join("");
  }

  var STATUS = { "정산 완료": "chip-ok", "차액 확인": "chip-warn", "미정산": "chip-none" };
  function cellHtml(c, kind, field) {
    var v = c.v;
    if (kind === "data" && field === "status" && STATUS[v]) return chip(STATUS[v], v);
    if (kind === "data" && v === "" && field === "inspectedAmount") return chip("chip-warn", "검수 전");
    if (kind === "data" && v === "" && field === "paidAmount") return chip("chip-none", "지급 전");
    if (typeof v === "number" && c.type === "won") return won(v);
    if (typeof v === "number" && c.type === "pct") return v + "%";
    return h(v);
  }

  function renderForm(key) {
    var f = FORMS[key], out = buildForm(key), view = out.view, cols = f.columns;
    var editable = f.source === "orders";
    var numCls = function (t) { return ReportEngine.isNumType(t) && t !== "no" ? " class='num'" : ""; };
    var html = "<thead><tr>" + view.headers.map(function (c) { return "<th" + numCls(c.type) + ">" + h(c.v) + "</th>"; }).join("") +
      (editable ? "<th><span class='visually-hidden'>관리</span></th>" : "") + "</tr></thead><tbody>";
    var dataCount = view.body.filter(function (b) { return b.kind === "data"; }).length;
    if (!dataCount) html += "<tr><td colspan='" + (cols.length + (editable ? 1 : 0)) + "' class='empty'>" + cur().label + "에 해당하는 자료가 없어요.</td></tr>";
    view.body.forEach(function (b) {
      html += "<tr" + (b.kind === "data" ? "" : " class='total'") + ">";
      b.cells.forEach(function (c, i) {
        if (b.kind !== "data" && i > 0 && i < b.span) return;
        var span = b.kind !== "data" && i === 0 && b.span > 1 ? " colspan='" + b.span + "'" : "";
        html += "<td" + span + numCls(c.type) + ">" + cellHtml(c, b.kind, cols[i].field) + "</td>";
      });
      if (editable) html += "<td>" + (b.kind === "data" ? "<button type='button' class='btn btn-line' data-edit-order='" + h(b.row.id) + "'>수정</button>" : "") + "</td>";
      html += "</tr>";
    });
    $("#table-" + key).innerHTML = html + "</tbody>";
    $("#title-" + key).textContent = view.title;
    $("#info-" + key).textContent = view.info.join(" · ");
    var foot = [];
    if (view.sign) foot.push("엑셀에는 결재란(" + view.sign.join("·") + ")이 붙어요.");
    if (view.footer.length) foot.push("끝맺음: " + view.footer.join(" / "));
    $("#foot-" + key).textContent = foot.join(" ");
    $("#foot-" + key).hidden = !foot.length;
  }
  function renderAll() { FORM_ORDER.forEach(renderForm); }

  function selectTab(key, focus) {
    FORM_ORDER.forEach(function (k) {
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
        html += "<tr>" + (i === 0 ? "<td rowspan='" + FUNDS.length + "' class='card-title'>" + h(p.name) + "</td>" : "") +
          "<td>" + h(f.name) + "</td>" + cell("apply", "신청액") + cell("grant", "교부 결정액") + "</tr>";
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
    $("#org-name").textContent = ORG.name;

    // 기관 고르기 (등록된 기관이 둘 이상일 때만 보임)
    var orgs = TodayMeal.list();
    $("#org-field").hidden = orgs.length < 2;
    $("#sel-org").innerHTML = orgs.map(function (o) {
      return "<option value='" + h(o.id) + "'" + (o.id === ORG.id ? " selected" : "") + ">" + h(o.name) + "</option>";
    }).join("");
    $("#sel-org").addEventListener("change", function () { TodayMeal.setOrg(this.value); location.reload(); });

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

    buildShell();
    FORM_ORDER.forEach(function (k, i) {
      var t = $("#tab-" + k);
      t.addEventListener("click", function () { selectTab(k); });
      t.addEventListener("keydown", function (e) {
        var n = null, L = FORM_ORDER.length;
        if (e.key === "ArrowRight") n = FORM_ORDER[(i + 1) % L];
        if (e.key === "ArrowLeft") n = FORM_ORDER[(i - 1 + L) % L];
        if (e.key === "Home") n = FORM_ORDER[0];
        if (e.key === "End") n = FORM_ORDER[L - 1];
        if (n) { e.preventDefault(); selectTab(n, true); }
      });
    });

    document.addEventListener("click", function (e) {
      var t = e.target.closest("[data-edit-order],[data-export],[data-close],[data-action]");
      if (!t) return;
      if (t.hasAttribute("data-edit-order")) openOrder(t.getAttribute("data-edit-order"));
      else if (t.hasAttribute("data-export")) exportOne(t.getAttribute("data-export"));
      else if (t.hasAttribute("data-close")) t.closest("dialog").close();
      else if (t.getAttribute("data-action") === "add-order") openOrder(null);
      else if (t.getAttribute("data-action") === "edit-budget") openBudget();
    });

    $("#btn-export-all").addEventListener("click", exportAll);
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
