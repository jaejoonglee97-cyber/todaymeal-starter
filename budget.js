/* 예산·보고 화면 모듈 — 보조금 신청서·정산서, 구청 보고양식, 분기(3개월) 엑셀 저장.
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
  var STORAGE_KEY = "todaymeal.budget.v4." + ORG.id;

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
      // 지출 기록: 지급일은 통장 출금일
      expenses: [
        { id: "e1", date: "2026-04-09", program: "dining", fund: "city", payee: "○○농산", detail: "경로식당 2분기 쌀·잡곡·채소류", amount: 9800000, note: "" },
        { id: "e2", date: "2026-05-12", program: "lunchbox", fund: "district", payee: "△△식품", detail: "도시락 반찬류 일괄", amount: 6400000, note: "" },
        { id: "e3", date: "2026-07-03", program: "dining", fund: "city", payee: "○○농산", detail: "쌀 20kg×30, 잡곡 5kg×12", amount: 1860000, note: "" },
        { id: "e4", date: "2026-07-06", program: "lunchbox", fund: "city", payee: "△△식품", detail: "반찬류, 3칸 용기 450개", amount: 2380000, note: "" },
        { id: "e5", date: "2026-07-15", program: "dining", fund: "district", payee: "◇◇마트", detail: "위생장갑, 앞치마, 세제", amount: 184000, note: "" },
        { id: "e6", date: "2026-08-05", program: "sidedish", fund: "city", payee: "□□축산", detail: "돼지고기 40kg, 닭고기 30kg", amount: 1320000, note: "" },
        { id: "e7", date: "2026-08-19", program: "sidedish", fund: "self", payee: "◎◎상회", detail: "고춧가루, 참기름", amount: 86000, note: "" },
        { id: "e8", date: "2026-09-03", program: "dining", fund: "city", payee: "○○농산", detail: "채소류, 사과 10kg×6", amount: 1450000, note: "" },
        { id: "e9", date: "2026-09-10", program: "lunchbox", fund: "district", payee: "한국전력공사", detail: "도시락 조리실 전기요금(8월분)", amount: 212000, note: "자동이체" },
        { id: "e10", date: "2026-10-06", program: "dining", fund: "city", payee: "○○농산", detail: "쌀 20kg×25, 계란 30구×20", amount: 1720000, note: "" }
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
    // 기관 설정 ‘예산·보고 → 분기 첫 달에는 지난 분기를 먼저 보여 주기’ (settings/budget.js)
    var prevFirst = TodayMeal.setting("budget.showPrevQuarter");
    if (prevFirst !== false && m % 3 === 1) { q -= 1; if (q === 0) { q = 4; y -= 1; } }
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
  function expenseRow(e) {
    return {
      id: e.id, date: e.date, program: e.program, fund: e.fund,
      programName: find(PROGRAMS, e.program).name, fundName: find(FUNDS, e.fund).name,
      payee: e.payee, detail: e.detail, amount: Number(e.amount), note: e.note || ""
    };
  }
  var SOURCES = {
    budgetRows: function () {
      var r = cur();
      var list = state.expenses.filter(known);
      var spent = function (p, f, test) {
        return sumBy(list.filter(function (e) { return e.program === p && e.fund === f && test(e.date); }), function (e) { return e.amount; });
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
    payments: function () {
      var r = cur();
      return state.expenses.filter(function (e) { return known(e) && inRange(e.date, r); })
        .sort(function (a, b) { return a.date.localeCompare(b.date); }).map(expenseRow);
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
    payments: "<button type='button' class='btn btn-line' data-action='add-expense'>지출 기록 +</button>"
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

  function cellHtml(c) {
    var v = c.v;
    if (typeof v === "number" && c.type === "won") return won(v);
    if (typeof v === "number" && c.type === "pct") return v + "%";
    return h(v);
  }

  function renderForm(key) {
    var f = FORMS[key], out = buildForm(key), view = out.view, cols = f.columns;
    var editable = f.source === "payments";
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
        html += "<td" + span + numCls(c.type) + ">" + cellHtml(c) + "</td>";
      });
      if (editable) html += "<td>" + (b.kind === "data" ? "<button type='button' class='btn btn-line' data-edit-expense='" + h(b.row.id) + "'>수정</button>" : "") + "</td>";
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

  /* ===== 지출 기록 창 ===== */
  function fillSelect(sel, items, current) {
    sel.innerHTML = items.map(function (it) {
      return "<option value='" + h(it.key) + "'" + (it.key === current ? " selected" : "") + ">" + h(it.name) + "</option>";
    }).join("");
  }
  var deleteArmed = false;
  function openExpense(id) {
    var e = id ? state.expenses.filter(function (x) { return x.id === id; })[0] : null;
    var f = $("#form-expense");
    f.reset();
    $("#expense-error").textContent = "";
    $$("[aria-invalid]", f).forEach(function (el) { el.removeAttribute("aria-invalid"); });
    fillSelect(f.program, PROGRAMS, e ? e.program : PROGRAMS[0].key);
    fillSelect(f.fund, FUNDS, e ? e.fund : FUNDS[0].key);
    f.id.value = e ? e.id : "";
    f.date.value = e ? e.date : todayIso();
    f.payee.value = e ? e.payee : "";
    f.detail.value = e ? e.detail : "";
    f.amount.value = e ? e.amount : "";
    f.note.value = e ? e.note || "" : "";
    $("#dlg-expense-title").textContent = e ? "지출 기록 고치기" : "지출 기록";
    var del = $("#btn-delete-expense");
    del.hidden = !e;
    del.textContent = "지출 삭제";
    deleteArmed = false;
    $("#dlg-expense").showModal();
  }
  function saveExpense(ev) {
    ev.preventDefault();
    var f = $("#form-expense");
    var label = function (n) { return f[n].closest("label").firstChild.textContent.trim(); };
    var bad = ["date", "payee", "detail", "amount"].filter(function (n) {
      return !String(f[n].value).trim() || (n === "amount" && !(Number(f.amount.value) > 0));
    });
    $$("[aria-invalid]", f).forEach(function (el) { el.removeAttribute("aria-invalid"); });
    bad.forEach(function (n) { f[n].setAttribute("aria-invalid", "true"); });
    if (bad.length) {
      $("#expense-error").textContent = "빠진 칸이 있어요: " + bad.map(label).join(", ");
      f[bad[0]].focus();
      return;
    }
    var data = {
      id: f.id.value || uid("e"), date: f.date.value, program: f.program.value, fund: f.fund.value,
      payee: f.payee.value.trim(), detail: f.detail.value.trim(), amount: Math.round(Number(f.amount.value)), note: f.note.value.trim()
    };
    var i = state.expenses.findIndex(function (x) { return x.id === data.id; });
    if (i >= 0) state.expenses[i] = data; else state.expenses.push(data);
    saveState();
    $("#dlg-expense").close();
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
    // 기관 설정의 ‘자주 쓰는 지급대상’을 지급대상 칸 목록으로
    $("#payee-list").innerHTML = (TodayMeal.setting("budget.payees") || []).filter(function (p) { return p.name; })
      .map(function (p) { return "<option value='" + h(p.name) + "'></option>"; }).join("");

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
    state.expenses.forEach(function (e) { if (e.date) years[e.date.slice(0, 4)] = 1; });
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
      var t = e.target.closest("[data-edit-expense],[data-export],[data-close],[data-action]");
      if (!t) return;
      if (t.hasAttribute("data-edit-expense")) openExpense(t.getAttribute("data-edit-expense"));
      else if (t.hasAttribute("data-export")) exportOne(t.getAttribute("data-export"));
      else if (t.hasAttribute("data-close")) t.closest("dialog").close();
      else if (t.getAttribute("data-action") === "add-expense") openExpense(null);
      else if (t.getAttribute("data-action") === "edit-budget") openBudget();
    });

    $("#btn-export-all").addEventListener("click", exportAll);
    $("#form-expense").addEventListener("submit", saveExpense);
    $("#form-budget").addEventListener("submit", saveBudget);

    // 지우기는 두 번 눌러 확인해요.
    $("#btn-delete-expense").addEventListener("click", function () {
      if (!deleteArmed) { deleteArmed = true; this.textContent = "한 번 더 누르면 지워져요"; return; }
      var id = $("#form-expense").id.value;
      state.expenses = state.expenses.filter(function (x) { return x.id !== id; });
      saveState(); $("#dlg-expense").close(); renderAll();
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
