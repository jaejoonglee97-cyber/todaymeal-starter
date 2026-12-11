/* meal/meals.js — 식단 작성 · 조리계획서 · 조리실 화면 (meals.html)
 *
 *   meals.html?tab=menu&program=dining&week=2026-10-12&meal=lunch   식단 작성 (사업별 한 주)
 *   meals.html?tab=plan&program=dining&date=2026-10-15              조리계획서 (하루, 계획 인원·조리계획서 모음)
 *   meals.html?tab=plan&view=kitchen&program=dining                  조리실 화면 (큰 글씨, 조리 인력 확인)
 *
 * 저장은 모두 MealStore 로 해요. 사업은 MealUI.programs() (켜 둔 사업만), 끼니·메뉴 칸 수는 기관 설정(meals.*)을 따라요.
 * 1인량·총량 글자는 meal/forms-menu.js 의 MealMenu 를 함께 써요.
 */
(function (global) {
  "use strict";

  var U = global.MealUI, S = global.MealStore, D = U.date, h = U.h, K = global.MealMenu;
  var TAB = U.query("tab") === "plan" ? "plan" : "menu";
  var KITCHEN = TAB === "plan" && U.query("view") === "kitchen";
  // 재료 단위는 기관 설정(meals.units)에서 더하고 바꿔요. 새 줄은 첫 단위로 시작해요.
  function firstUnit() { return U.units()[0]; }
  var PHONE = global.matchMedia ? global.matchMedia("(max-width: 720px)") : null;
  var ACTS = {};          // data-act 이름 → 할 일
  var CLEAN = "바뀐 내용이 없어요", DIRTY = "저장하지 않은 내용이 있어요";

  /* ───────── 작은 도구 ───────── */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function trim(s) { return String(s === undefined || s === null ? "" : s).trim(); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function hm(stamp) { return String(stamp || "").slice(11, 16); }
  function chip(cls, text) { return "<span class='chip " + cls + "'>" + h(text) + "</span>"; }
  function mealName(key) { return S.MEAL_NAMES[key] || key; }
  // 기본 끼니: 중식을 운영하면 중식, 아니면 운영하는 첫 끼니
  function defaultMeal() {
    var list = U.meals();
    return list.some(function (m) { return m[0] === "lunch"; }) ? "lunch" : list[0][0];
  }
  function setSaveState(text) { var el = $("#save-state"); if (el) el.textContent = text; }
  // 주소의 ?org= 를 이어 붙여요 (다른 기관으로 미리보기 중일 때)
  function link(href) {
    var org = U.query("org");
    return org ? href + (href.indexOf("?") >= 0 ? "&" : "?") + "org=" + encodeURIComponent(org) : href;
  }
  function qs(params) {
    return Object.keys(params).filter(function (k) { return params[k] !== "" && params[k] !== null && params[k] !== undefined; })
      .map(function (k) { return k + "=" + encodeURIComponent(params[k]); }).join("&");
  }
  function rangeLabel(dates) {
    if (!dates.length) return "";
    if (dates.length === 1) return D.mdw(dates[0]);
    return D.md(dates[0]) + " – " + D.md(dates[dates.length - 1]);
  }
  // 칸 글자 → 메뉴 이름들 (동절기 특식 칸은 쉼표로 여러 개)
  function names(val, multi) {
    var s = trim(val);
    if (!s) return [];
    return multi ? s.split(/\s*,\s*/).map(trim).filter(Boolean) : [s];
  }
  function recipeChip(val, multi) {
    var list = names(val, multi);
    if (!list.length) return "";
    var ok = list.every(function (n) { return !!S.findRecipe(n); });
    return ok ? chip("chip-ok", "조리계획서 있음") : chip("chip-none", "조리계획서 없음");
  }
  // 지금 사업을 맨 앞에 둔 켜 둔 사업 목록 (주간 식단표·보존식 라벨 인쇄용)
  function programsFirst(first) {
    return [first].concat(U.programs().map(function (p) { return p.key; }).filter(function (k) { return k !== first; })).join(",");
  }
  function printLinks(list) {
    return "<div class='print-links'><span class='label'>인쇄</span>" + list.map(function (x) {
      return "<a class='btn btn-line' href='" + h(link("print.html?" + qs(x[1]))) + "'>" + U.icon("print", 20) + h(x[0]) + "</a>";
    }).join("") + "</div>";
  }
  function heroSet(title, desc, actions) {
    var org = $("#hero-org");
    if (org) org.textContent = U.orgName();
    $("#hero-title").textContent = title;
    $("#hero-desc").textContent = desc;
    $("#hero-actions").innerHTML = actions;
    document.title = title + " — 오늘한끼";
  }
  function noPrograms() {
    $("#main").innerHTML = "<div id='program-tabs'></div>";
    U.programTabs($("#program-tabs"), "", function () {});
    $$("#hero-actions .btn-primary").forEach(function (b) { b.disabled = true; });
  }
  function onPhoneChange(fn) {
    if (!PHONE) return;
    if (PHONE.addEventListener) PHONE.addEventListener("change", fn);
    else if (PHONE.addListener) PHONE.addListener(fn);
  }

  // 조리계획서 본문: 재료 표(1인량, 인원이 있으면 총량)와 조리 방법
  function recipeBody(r, people) {
    var rows = (r.ingredients || []).map(function (g) {
      return "<tr><td>" + h(g.name) + "</td><td class='num'>" + h(K.perOne(g)) + "</td>" +
        (people ? "<td class='num'><strong>" + h(K.total(g, people)) + "</strong></td>" : "") + "</tr>";
    }).join("");
    var table = rows ?
      "<div class='table-wrap'><table class='data-table ing-table'><caption class='visually-hidden'>" + h(r.name) + " 재료</caption>" +
        "<thead><tr><th scope='col'>재료</th><th scope='col' class='num'>1인량</th>" +
        (people ? "<th scope='col' class='num'>총량 (" + h(U.num(people)) + "명)</th>" : "") + "</tr></thead><tbody>" + rows + "</tbody></table></div>" :
      "<p class='help'>적힌 재료가 없어요.</p>";
    var st = K.steps(r.steps);
    return "<div class='recipe-cols'><div class='recipe-col'>" + table + "</div><div class='recipe-col'>" +
      "<p class='label sub-label'>조리 방법</p>" +
      (st.length ? "<ol class='steps'>" + st.map(function (s) { return "<li>" + h(s) + "</li>"; }).join("") + "</ol>" : "<p class='help'>적힌 조리 방법이 없어요.</p>") +
      (trim(r.note) ? "<p class='recipe-note'><span class='label'>메모</span> " + h(r.note) + "</p>" : "") + "</div></div>";
  }

  /* ═══════════════════ 식단 작성 ═══════════════════ */
  var M = { tool: null, importBook: null };

  function blankDraft() { var out = []; for (var i = 0; i < U.slots(); i++) out.push(""); return { items: out, kcal: "", winter: "" }; }
  function recToDraft(rec) {
    var d = blankDraft(), items = (rec && rec.items) || [];
    for (var i = 0; i < Math.max(d.items.length, items.length); i++) d.items[i] = trim(items[i]);
    d.kcal = rec && rec.kcal !== null && rec.kcal !== undefined && rec.kcal !== "" ? String(rec.kcal) : "";
    d.winter = ((rec && rec.winter) || []).join(", ");
    return d;
  }
  function draftToRec(x) {
    var items = [];
    for (var i = 0; i < x.items.length; i++) items.push(trim(x.items[i]));
    var kc = trim(x.kcal);
    return { items: items, kcal: kc === "" || isNaN(Number(kc)) ? "" : Math.round(Number(kc)), winter: names(x.winter, true) };
  }
  function draftFilled(x) { return x.items.some(function (v) { return trim(v); }) || trim(x.kcal) !== "" || trim(x.winter) !== ""; }
  function recFilled(rec) { return !!rec && (itemsFilled(rec.items) || (rec.winter || []).length > 0 || !!rec.kcal); }
  function itemsFilled(list) { return (list || []).some(function (v) { return trim(v); }); }

  function calcLayout() {
    var n = U.slots();
    M.dates.forEach(function (d) { n = Math.max(n, M.draft[d].items.length); });
    M.rows = n;
    M.showWinter = M.program === "sidedish" || M.dates.some(U.inWinter) || M.dates.some(function (d) { return trim(M.draft[d].winter); });
  }
  function loadDraft() {
    var p = U.program(M.program);
    M.dates = p ? D.weekDates(M.week, p.days) : [];
    M.draft = {};
    M.dates.forEach(function (d) { M.draft[d] = recToDraft(S.getMenu(M.program, d, M.meal)); });
    M.dirty = false;
    calcLayout();
  }
  function markDirty() { M.dirty = true; setSaveState(DIRTY); }

  function menuStart() {
    M.program = U.pickProgram();
    var wq = U.query("week"), mq = U.query("meal"), meals = U.meals(M.program);
    M.week = D.weekStart(D.isDate(wq) ? wq : U.today());
    M.meal = meals.some(function (m) { return m[0] === mq; }) ? mq : defaultMeal();
    M.phone = !!(PHONE && PHONE.matches);
    M.focus = null;
    heroSet("식단 작성", "사업마다 한 주 식단을 적어요. 메뉴 이름이 조리계획서와 맞으면 바로 불러와요.",
      "<p class='save-state' id='save-state' aria-live='polite'>" + CLEAN + "</p>" +
      "<button type='button' class='btn btn-primary' data-act='save-menu'>" + U.icon("check", 20) + "식단 저장</button>");
    if (!U.programs().length) { noPrograms(); return; }
    loadDraft();
    renderMenuMain();

    var main = $("#main");
    main.addEventListener("input", function (e) {
      var t = e.target;
      if (t.classList.contains("menu-input")) onCellInput(t);
      else if (t.classList.contains("kcal-input")) { M.draft[t.getAttribute("data-date")].kcal = t.value; markDirty(); }
    });
    main.addEventListener("focusin", function (e) {
      var t = e.target;
      if (t.classList && t.classList.contains("menu-input")) selectCell(t.getAttribute("data-date"), t.getAttribute("data-slot"));
    });
    main.addEventListener("change", function (e) {
      if (e.target.id !== "week-date") return;
      var v = e.target.value;
      if (D.isDate(v) && D.weekStart(v) !== M.week) leaveTo({ week: D.weekStart(v) });
    });
    onPhoneChange(function () { M.phone = !!PHONE.matches; renderGrid(); });
    global.addEventListener("beforeunload", function (e) { if (M.dirty) { e.preventDefault(); e.returnValue = ""; } });
    S.on(function (domain, source) {
      if (domain === "recipes" || domain === "*") refreshRecipeBits();
      if ((domain === "menus" || domain === "*") && source === "remote") {
        if (M.dirty) U.toast("다른 창에서 식단이 바뀌었어요. 지금 저장하면 이 화면 내용으로 바뀌어요.");
        else { loadDraft(); renderGrid(); renderPanel(); }
      }
    });
  }

  // 사업·주·끼니 바꾸기 (저장하지 않은 내용이 있으면 한 번 더 누르게 해요)
  function leaveTo(ch) {
    if (M.dirty && !U.armed("leave:" + JSON.stringify(ch), "저장하지 않은 식단이 있어요. 한 번 더 누르면 저장하지 않고 넘어가요.")) {
      var wi = $("#week-date");
      if (wi) wi.value = M.week;
      return;
    }
    if (ch.program) M.program = ch.program;
    if (ch.week) M.week = ch.week;
    if (ch.meal) M.meal = ch.meal;
    // 대체식 끼니는 대체식 요일이 있는 사업에만 있어요
    if (!U.meals(M.program).some(function (m) { return m[0] === M.meal; })) M.meal = defaultMeal();
    U.setQuery({ program: M.program, week: M.week, meal: U.meals(M.program).length > 1 ? M.meal : null });
    M.focus = null;
    loadDraft();
    setSaveState(CLEAN);
    renderMenuMain();
  }

  function renderMenuMain() {
    var meals = U.meals(M.program), many = U.programs().length > 1;
    $("#main").innerHTML =
      "<section class='card controls-card' aria-label='사업·주 고르기'>" +
        "<div id='program-tabs'></div>" +
        (meals.length > 1 ? "<div class='sub-tabs' role='tablist' aria-label='끼니'>" + meals.map(function (m) {
          var on = m[0] === M.meal;
          return "<button type='button' class='sub-tab' role='tab' aria-selected='" + on + "' data-act='pick-meal' data-meal='" + h(m[0]) + "'>" + h(m[1]) + "</button>";
        }).join("") + "</div>" : "") +
        "<div class='controls-row'>" +
          "<div class='date-nav' role='group' aria-label='주 고르기'>" +
            "<button type='button' class='icon-btn' data-act='week-prev' aria-label='이전 주'>" + U.icon("left") + "</button>" +
            "<p class='date-nav-label'>" + h(rangeLabel(M.dates) || D.md(M.week) + " 주") + "</p>" +
            "<button type='button' class='icon-btn' data-act='week-next' aria-label='다음 주'>" + U.icon("right") + "</button>" +
            "<button type='button' class='btn btn-line' data-act='week-this'>이번 주</button>" +
            "<label class='visually-hidden' for='week-date'>날짜로 주 고르기</label>" +
            "<input class='input' type='date' id='week-date' value='" + h(M.week) + "'>" +
          "</div>" +
          "<div class='tool-row'>" +
            "<button type='button' class='btn btn-line' data-act='last-week'>" + U.icon("calendar", 20) + "지난주 식단 불러오기</button>" +
            (many ? "<button type='button' class='btn btn-line' data-act='open-copy' aria-controls='menu-tool' aria-expanded='" + (M.tool === "copy") + "'>" + U.icon("copy", 20) + "다른 사업에 복사</button>" : "") +
            "<button type='button' class='btn btn-line' data-act='open-import' aria-controls='menu-tool' aria-expanded='" + (M.tool === "import") + "'>" + U.icon("upload", 20) + "엑셀 식단표 불러오기</button>" +
          "</div>" +
        "</div>" +
      "</section>" +
      "<div id='menu-tool'></div>" +
      "<div class='split menu-split'>" +
        "<section class='grid-wrap' id='grid-wrap' aria-labelledby='grid-title'></section>" +
        "<aside class='card recipe-panel' id='recipe-panel' aria-label='조리계획서 미리보기'></aside>" +
      "</div>" +
      "<datalist id='recipe-names'></datalist>";
    U.programTabs($("#program-tabs"), M.program, function (k) { if (k !== M.program) leaveTo({ program: k }); }, "식단을 쓸 사업");
    renderDatalist();
    renderTool();
    renderGrid();
    renderPanel();
  }

  function renderDatalist() {
    var dl = $("#recipe-names");
    if (dl) dl.innerHTML = S.recipes().map(function (r) { return "<option value='" + h(r.name) + "'></option>"; }).join("");
  }

  /* ───── 주간 식단 칸 (PC: 표, 휴대폰: 요일 카드) ───── */
  function slotName(slot) { return slot === "w" ? "동절기 특식" : "메뉴 " + (Number(slot) + 1); }
  function cellValue(date, slot) { var x = M.draft[date]; return slot === "w" ? x.winter : (x.items[Number(slot)] || ""); }
  function cellId(date, slot) { return date + "-" + slot; }
  function inputHtml(date, slot) {
    var v = cellValue(date, slot);
    return "<input class='input menu-input' type='text' id='mi-" + cellId(date, slot) + "' list='recipe-names' autocomplete='off' data-date='" + h(date) + "' data-slot='" + h(slot) + "' value='" + h(v) + "'" +
      (slot === "w" ? " placeholder='예) 사골곰탕'" : "") + ">";
  }
  function stateHtml(date, slot) {
    return "<span class='menu-state' id='ms-" + cellId(date, slot) + "'>" + recipeChip(cellValue(date, slot), slot === "w") + "</span>";
  }
  function viewBtn(date, slot) {
    return "<button type='button' class='icon-btn' data-act='show-recipe' data-date='" + h(date) + "' data-slot='" + h(slot) + "' id='mv-" + cellId(date, slot) + "'" +
      " aria-label='" + h(D.mdw(date) + " " + slotName(slot) + " 조리계획서 보기") + "'" + (trim(cellValue(date, slot)) ? "" : " hidden") + ">" + U.icon("book", 20) + "</button>";
  }
  function kcalInput(date, id) {
    return "<span class='unit kcal-unit'><input class='input kcal-input' type='number' min='0' step='1' inputmode='numeric' id='" + id + "' data-date='" + h(date) + "' value='" + h(M.draft[date].kcal) + "'><span>kcal</span></span>";
  }
  function slotsList() {
    var out = [];
    for (var s = 0; s < M.rows; s++) out.push(String(s));
    return out;
  }

  function tableHtml() {
    var head = "<tr><th scope='col' class='corner'>구분</th>" + M.dates.map(function (d) {
      return "<th scope='col'>" + h(D.slash(d) + "(" + D.weekday(d) + ")") + "</th>";
    }).join("") + "</tr>";
    var cell = function (d, s) {
      return "<td><div class='menu-cell'><label class='visually-hidden' for='mi-" + cellId(d, s) + "'>" + h(D.mdw(d) + " " + slotName(s)) + "</label>" + inputHtml(d, s) + stateHtml(d, s) + "</div></td>";
    };
    var rows = slotsList().map(function (s) {
      return "<tr><th scope='row'>" + h(slotName(s)) + "</th>" + M.dates.map(function (d) { return cell(d, s); }).join("") + "</tr>";
    }).join("");
    rows += "<tr><th scope='row'>열량</th>" + M.dates.map(function (d) {
      return "<td><label class='visually-hidden' for='kc-" + h(d) + "'>" + h(D.mdw(d) + " 열량") + "</label>" + kcalInput(d, "kc-" + d) + "</td>";
    }).join("") + "</tr>";
    if (M.showWinter) rows += "<tr><th scope='row'>동절기 특식</th>" + M.dates.map(function (d) { return cell(d, "w"); }).join("") + "</tr>";
    return "<div class='table-wrap'><table class='data-table week-table'>" +
      "<caption class='visually-hidden'>" + h(U.programName(M.program) + " " + mealName(M.meal) + " " + rangeLabel(M.dates) + " 식단") + "</caption>" +
      "<thead>" + head + "</thead><tbody>" + rows + "</tbody></table></div>";
  }

  function dayCardsHtml() {
    return "<div class='day-cards'>" + M.dates.map(function (d) {
      var line = function (s) {
        return "<div class='menu-line'><div class='menu-line-head'><label class='label' for='mi-" + cellId(d, s) + "'>" + h(slotName(s)) + "</label>" + stateHtml(d, s) + "</div>" +
          "<div class='menu-line-input'>" + inputHtml(d, s) + viewBtn(d, s) + "</div></div>";
      };
      return "<section class='card day-card' aria-labelledby='dc-" + h(d) + "'>" +
        "<h3 class='card-title' id='dc-" + h(d) + "'>" + h(D.mdw(d)) + "</h3>" +
        slotsList().map(line).join("") +
        "<div class='menu-line'><label class='label' for='kp-" + h(d) + "'>열량</label>" + kcalInput(d, "kp-" + d) + "</div>" +
        (M.showWinter ? line("w") : "") +
        "</section>";
    }).join("") + "</div>";
  }

  function renderGrid() {
    var box = $("#grid-wrap");
    if (!box) return;
    var p = U.program(M.program);
    var printWeek = [
      ["주간 식단표", { doc: "weekly-menu", programs: programsFirst(M.program), week: M.week }],
      ["주방 게시용", { doc: "kitchen-menu", program: M.program, week: M.week, meal: M.meal }],
      ["보존식 라벨", { doc: "sample-label", programs: programsFirst(M.program), week: M.week, meal: M.meal }]
    ];
    box.className = "grid-wrap" + (M.phone ? "" : " card");
    box.innerHTML =
      "<div class='panel-head'><div><h2 class='title' id='grid-title'>" + h(p.name + " " + mealName(M.meal)) + "</h2>" +
        "<p class='panel-desc'>" + h(rangeLabel(M.dates) + " · " + M.dates.length + "일 운영 · 메뉴 칸에 이름을 적으면 조리계획서를 찾아요") + "</p></div></div>" +
      (M.dates.length ? (M.phone ? dayCardsHtml() : tableHtml()) : "<p class='empty'>이 주에 운영하는 날이 없어요.</p>") +
      printLinks(printWeek);
  }

  function onCellInput(inp) {
    var date = inp.getAttribute("data-date"), slot = inp.getAttribute("data-slot");
    if (!M.draft[date]) return;
    if (slot === "w") M.draft[date].winter = inp.value;
    else M.draft[date].items[Number(slot)] = inp.value;
    var st = $("#ms-" + cellId(date, slot));
    if (st) st.innerHTML = recipeChip(inp.value, slot === "w");
    var vb = $("#mv-" + cellId(date, slot));
    if (vb) vb.hidden = !trim(inp.value);
    markDirty();
    if (M.focus && M.focus.date === date && M.focus.slot === slot) renderPanel();
  }
  function selectCell(date, slot) {
    if (M.focus && M.focus.date === date && M.focus.slot === slot) return;
    M.focus = { date: date, slot: slot };
    $$(".menu-cell.is-current, .menu-line.is-current").forEach(function (x) { x.classList.remove("is-current"); });
    var inp = $("#mi-" + cellId(date, slot));
    if (inp && inp.closest(".menu-cell, .menu-line")) inp.closest(".menu-cell, .menu-line").classList.add("is-current");
    renderPanel();
  }
  function refreshRecipeBits() {
    renderDatalist();
    $$(".menu-input").forEach(function (inp) {
      var date = inp.getAttribute("data-date"), slot = inp.getAttribute("data-slot"), st = $("#ms-" + cellId(date, slot));
      if (st) st.innerHTML = recipeChip(inp.value, slot === "w");
    });
    renderPanel();
  }

  /* ───── 오른쪽(휴대폰은 아래) 조리계획서 미리보기 ───── */
  function renderPanel() {
    var box = $("#recipe-panel");
    if (!box) return;
    var f = M.focus;
    if (!f || !M.draft[f.date]) {
      box.innerHTML = "<h2 class='card-title'>조리계획서 미리보기</h2>" +
        "<p class='help'>메뉴 칸을 고르면 그 메뉴의 재료(1인량)와 조리 방법을 여기에 바로 보여 줘요.</p>" +
        "<a class='btn btn-line' href='" + h(link("meals.html?" + qs({ tab: "plan", program: M.program }))) + "'>" + U.icon("book", 20) + "조리계획서 모음 보기</a>";
      return;
    }
    var list = names(cellValue(f.date, f.slot), f.slot === "w");
    var head = "<p class='eyebrow'>" + h(D.mdw(f.date) + " · " + slotName(f.slot)) + "</p>";
    var dayLink = "<a class='btn btn-line' href='" + h(link("meals.html?" + qs({ tab: "plan", program: M.program, date: f.date }))) + "'>" + U.icon("file", 20) + "이날 조리계획서 보기</a>";
    if (!list.length) {
      box.innerHTML = head + "<h2 class='title'>빈 칸이에요</h2><p class='help'>메뉴 이름을 적으면 같은 이름의 조리계획서를 찾아 보여 줘요.</p>" + dayLink;
      return;
    }
    box.innerHTML = head + list.map(function (name) {
      var r = S.findRecipe(name);
      if (!r) {
        return "<section class='recipe-view'><div class='recipe-view-head'><h2 class='title'>" + h(name) + "</h2>" + chip("chip-none", "조리계획서 없음") + "</div>" +
          "<p class='help'>이 메뉴의 조리계획서가 아직 없어요. 지금 써 두면 조리계획서 탭과 인쇄에 바로 나와요.</p>" +
          "<div class='row'><button type='button' class='btn btn-dark' data-act='new-recipe' data-name='" + h(name) + "'>" + U.icon("edit", 20) + "조리계획서 쓰기</button></div></section>";
      }
      return "<section class='recipe-view'><div class='recipe-view-head'><h2 class='title'>" + h(r.name) + "</h2>" + chip("chip-ok", "조리계획서 있음") + "</div>" +
        recipeBody(r, 0) +
        "<div class='row'><button type='button' class='btn btn-line' data-act='edit-recipe' data-id='" + h(r.id) + "'>" + U.icon("edit", 20) + "조리계획서 고치기</button></div></section>";
    }).join("") + dayLink;
  }

  /* ───── 저장 ───── */
  ACTS["save-menu"] = function (btn) {
    if (!M.dates || !M.dates.length) return;
    btn.disabled = true;
    var jobs = M.dates.map(function (d) { return S.setMenu(M.program, d, M.meal, draftToRec(M.draft[d])); });
    Promise.all(jobs).then(function () {
      M.dirty = false;
      setSaveState("저장했어요 " + hm(S.now()));
      U.toast(U.programName(M.program) + " " + rangeLabel(M.dates) + " 식단을 저장했어요.");
    }).catch(function (e) {
      setSaveState(DIRTY);
      U.toast((e && e.message) || "저장하지 못했어요. 다시 눌러 주세요.");
    }).then(function () { btn.disabled = false; });
  };

  /* ───── 주·끼니 이동 ───── */
  ACTS["week-prev"] = function () { leaveTo({ week: D.addDays(M.week, -7) }); };
  ACTS["week-next"] = function () { leaveTo({ week: D.addDays(M.week, 7) }); };
  ACTS["week-this"] = function () { var w = D.weekStart(U.today()); if (w !== M.week) leaveTo({ week: w }); };
  ACTS["pick-meal"] = function (b) { var m = b.getAttribute("data-meal"); if (m !== M.meal) leaveTo({ meal: m }); };
  ACTS["show-recipe"] = function (b) {
    selectCell(b.getAttribute("data-date"), b.getAttribute("data-slot"));
    var panel = $("#recipe-panel");
    if (panel) panel.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  /* ───── 지난주 식단 불러오기 ───── */
  ACTS["last-week"] = function () {
    var next = {}, found = 0;
    M.dates.forEach(function (d) {
      var rec = S.getMenu(M.program, D.addDays(d, -7), M.meal);
      if (recFilled(rec)) { next[d] = recToDraft(rec); found++; }
    });
    if (!found) { U.toast("지난주에 적힌 " + U.programName(M.program) + " 식단이 없어요."); return; }
    var hasNow = M.dates.some(function (d) { return draftFilled(M.draft[d]); });
    if (hasNow && !U.armed("last-week", "지금 적힌 식단을 지난주 식단으로 바꿔요. 한 번 더 누르면 불러와요.")) return;
    Object.keys(next).forEach(function (d) { M.draft[d] = next[d]; });
    calcLayout();
    markDirty();
    renderGrid();
    renderPanel();
    U.toast("지난주 식단 " + found + "일을 불러왔어요. 확인하고 ‘식단 저장’을 눌러 주세요.");
  };

  /* ───── 다른 사업에 복사 · 엑셀 불러오기 (펼치는 상자) ───── */
  ACTS["open-copy"] = function () { M.tool = M.tool === "copy" ? null : "copy"; renderTool(); };
  ACTS["open-import"] = function () { M.tool = M.tool === "import" ? null : "import"; renderTool(); };
  ACTS["tool-close"] = function () {
    var was = M.tool;
    M.tool = null; M.importBook = null;
    renderTool();
    var opener = $("[data-act='open-" + was + "']");
    if (opener) opener.focus();
  };

  function toolHead(id, title, help) {
    return "<div class='card-head'><div><h2 class='card-title' id='" + id + "'>" + h(title) + "</h2><p class='help'>" + h(help) + "</p></div>" +
      "<button type='button' class='icon-btn' data-act='tool-close' aria-label='" + h(title + " 닫기") + "'>" + U.icon("x") + "</button></div>";
  }
  function renderTool() {
    var box = $("#menu-tool");
    if (!box) return;
    $$("[data-act='open-copy'], [data-act='open-import']").forEach(function (b) {
      b.setAttribute("aria-expanded", String(b.getAttribute("data-act") === "open-" + M.tool));
    });
    if (M.tool === "copy") {
      var others = U.programs().filter(function (p) { return p.key !== M.program; });
      box.innerHTML = "<section class='card tool-card' aria-labelledby='copy-title'>" +
        toolHead("copy-title", "다른 사업에 복사", "이 화면의 " + U.programName(M.program) + " " + rangeLabel(M.dates) + " 식단(저장 전 내용 포함)을 고른 사업의 같은 날짜에 넣어요. 그 사업이 쉬는 날은 건너뛰어요.") +
        "<fieldset class='fs'><legend class='label'>복사할 사업</legend><div class='check-row'>" + others.map(function (p) {
          return "<label class='check'><input type='checkbox' name='copy-target' value='" + h(p.key) + "'><span>" + h(p.name) + "</span></label>";
        }).join("") + "</div></fieldset>" +
        "<div class='row'><button type='button' class='btn btn-dark' data-act='copy-apply'>" + U.icon("copy", 20) + "선택한 사업에 복사</button></div>" +
        "</section>";
    } else if (M.tool === "import") {
      box.innerHTML = "<section class='card tool-card' aria-labelledby='import-title'>" +
        toolHead("import-title", "엑셀 식단표 불러오기", "기관 주간식단표(.xlsx)를 올리면 날짜 줄을 찾아 메뉴와 열량을 읽어요. 채운 뒤 ‘식단 저장’을 눌러야 저장돼요.") +
        "<div id='import-drop'></div><div id='import-result' class='import-result'></div></section>";
      U.photoPicker($("#import-drop"), {
        title: "엑셀 식단표를 여기로 끌어다 놓아요", help: ".xlsx 파일을 읽어요. 예전 엑셀(.xls)은 .xlsx로 저장한 뒤 올려 주세요.",
        accept: ".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", camera: false, onFiles: readXlsx
      });
      renderImportResult();
    } else box.innerHTML = "";
  }

  ACTS["copy-apply"] = function () {
    var targets = $$("input[name='copy-target']:checked").map(function (x) { return x.value; });
    if (!targets.length) { U.toast("복사할 사업을 골라 주세요."); return; }
    var jobs = [], overwrite = 0;
    targets.forEach(function (k) {
      var p = U.program(k);
      if (!p) return;
      var dates = D.weekDates(M.week, p.days);
      M.dates.forEach(function (d) {
        if (dates.indexOf(d) < 0 || !draftFilled(M.draft[d])) return;
        if (recFilled(S.getMenu(k, d, M.meal))) overwrite++;
        jobs.push({ key: k, date: d, rec: draftToRec(M.draft[d]) });
      });
    });
    if (!jobs.length) { U.toast("고른 사업이 운영하는 날과 겹치는 식단이 없어요."); return; }
    if (overwrite && !U.armed("copy:" + targets.join(","), "이미 적힌 식단 " + overwrite + "일을 덮어써요. 한 번 더 누르면 복사해요.")) return;
    Promise.all(jobs.map(function (j) { return S.setMenu(j.key, j.date, M.meal, j.rec); })).then(function () {
      var label = targets.map(U.programName).join(", ");
      M.tool = null;
      renderTool();
      U.toast(label + "에 식단 " + jobs.length + "일을 복사했어요.");
    }).catch(function (e) { U.toast((e && e.message) || "복사하지 못했어요."); });
  };

  /* ───── 엑셀 식단표 읽기 ─────
   * 날짜가 3칸 이상 있는 줄(엑셀 날짜 숫자 40000~60000, "1/5", "1월 5일")을 머리줄로 보고,
   * 그 아래 줄을 메뉴로 읽다가 열량(kcal) 줄이나 빈 줄에서 멈춰요. 열량 아래 '밑반찬'·'대체식'처럼
   * 지금 사업 이름이 붙은 줄이 있으면 그 줄을 읽어요.
   */
  var WEEKDAY_RE = /^\(?\s*([월화수목금토일])(요일)?\s*\)?$/;
  var KCAL_RE = /열량|kcal|칼로리|에너지/i;
  function colName(i) {
    var s = "", n = i + 1;
    while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
    return s;
  }
  function nearYear(mo, d, ref) {
    var y0 = Number(ref.slice(0, 4)), best = y0, gap = Infinity;
    [y0 - 1, y0, y0 + 1].forEach(function (y) {
      var g = Math.abs(D.diffDays(y + "-" + U.pad(mo) + "-" + U.pad(d), ref));
      if (g < gap) { gap = g; best = y; }
    });
    return best;
  }
  function excelDate(text, ref) {
    var s = trim(text), m, y, mo, d;
    if (!s) return "";
    if (/^\d+(\.\d+)?$/.test(s)) {
      var n = Number(s);
      if (n < 40000 || n > 60000) return "";
      var dt = new Date(1899, 11, 30);
      dt.setDate(dt.getDate() + Math.floor(n));
      return D.ymd(dt);
    }
    if ((m = /(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})/.exec(s))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else if ((m = /(\d{1,2})\s*월\s*(\d{1,2})\s*일/.exec(s)) || (m = /^(\d{1,2})\s*\/\s*(\d{1,2})(?!\d)/.exec(s))) { mo = +m[1]; d = +m[2]; y = null; }
    else return "";
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return "";
    if (y === null) y = nearYear(mo, d, ref);
    var out = y + "-" + U.pad(mo) + "-" + U.pad(d);
    return D.isDate(out) && D.parse(out).getDate() === d ? out : "";
  }
  function kcalOf(v) {
    var m = /(\d[\d,]*(?:\.\d+)?)/.exec(String(v || ""));
    return m ? String(Math.round(Number(m[1].replace(/,/g, "")))) : "";
  }
  // 한 칸 글자 → 메뉴들 (줄바꿈·쉼표로 나눠요). '동절기'가 붙은 메뉴는 동절기 특식으로 보내요.
  function splitCell(v) {
    var out = { items: [], winter: [] };
    String(v || "").split(/\s*(?:\r?\n|,)\s*/).map(trim).filter(Boolean).forEach(function (x) {
      if (/동절기/.test(x)) out.winter.push(trim(x.replace(/\(?\s*동절기\s*(특식)?\s*\)?/g, "")) || x);
      else out.items.push(x);
    });
    return out;
  }
  function parseSheet(sheet, ref) {
    var cell = function (c, r) { return trim(sheet.cells[colName(c) + r]); };
    var header = 0, cols = [], r, c;
    for (r = 1; r <= sheet.rows && !header; r++) {
      var found = [], days = [];
      for (c = 0; c < sheet.cols; c++) {
        var v = cell(c, r), dt = excelDate(v, ref), wd = WEEKDAY_RE.exec(v);
        if (dt) found.push({ c: c, date: dt });
        else if (wd) days.push({ c: c, dow: "월화수목금토일".indexOf(wd[1]) });
      }
      if (found.length >= 3) { header = r; cols = found; }
      else if (found.length >= 1 && days.length >= 3) {
        // 수식 칸에 값이 남지 않은 파일: 첫 날짜와 '(화)' 같은 요일 글자로 나머지 날짜를 채워요 (날짜는 요일 글자 왼쪽 칸)
        var base = found[0], list = [base];
        days.forEach(function (x) {
          var col = x.c - 1;
          if (col <= base.c || list.some(function (y) { return y.c === col; })) return;
          list.push({ c: col, date: D.addDays(base.date, x.dow - D.dow(base.date)) });
        });
        if (list.length >= 3) { header = r; cols = list; }
      }
    }
    if (!header) return null;
    cols.sort(function (a, b) { return a.c - b.c; });
    var span = 1;
    if (cols.length > 1) span = Math.min.apply(null, cols.slice(1).map(function (x, i) { return x.c - cols[i].c; }));
    var labelOf = function (row) { for (var i = 0; i < cols[0].c; i++) { var v = cell(i, row); if (v) return v; } return ""; };
    var valuesOf = function (row) {
      return cols.map(function (x) { for (var i = x.c; i < x.c + span; i++) { var v = cell(i, row); if (v) return v; } return ""; });
    };
    var items = cols.map(function () { return []; }), kcal = cols.map(function () { return ""; });
    var started = false, ended = false, block = "";
    for (r = header + 1; r <= sheet.rows; r++) {
      var lab = labelOf(r), vals = valuesOf(r), empty = vals.every(function (v) { return !v; });
      if (KCAL_RE.test(lab)) { vals.forEach(function (v, i) { kcal[i] = kcalOf(v); }); r++; break; }
      if (!started) {
        // 머리줄 바로 아래 빈 줄·요일 줄은 건너뛰어요
        if (!lab && vals.every(function (v) { return !v || WEEKDAY_RE.test(v); })) continue;
        started = true; block = lab;
      } else {
        if (empty) { ended = true; continue; }      // 빈 줄: 메뉴 끝 (아래 열량 줄은 더 찾아봐요)
        if (ended) break;
        if (lab && lab !== block) break;           // '밑반찬'처럼 다른 구분 줄
      }
      if (!ended) vals.forEach(function (v, i) { items[i].push(v.replace(/\s*\r?\n\s*/g, " ")); });
    }
    var extras = [];
    for (; r <= sheet.rows; r++) {
      var l2 = labelOf(r), v2 = valuesOf(r);
      if (l2 && v2.some(Boolean)) extras.push({ label: l2, values: v2 });
    }
    return { sheet: sheet.name, cols: cols, items: items, kcal: kcal, block: block, extras: extras };
  }
  // 지금 사업에 맞춰 날짜별 식단으로: [{ date, items, kcal, winter }]
  function importResult() {
    var b = M.importBook;
    if (!b) return null;
    if (b.error) return { error: b.error };
    var parsed = null;
    for (var i = 0; i < b.book.sheets.length && !parsed; i++) {
      var p = parseSheet(b.book.sheets[i], M.week);
      if (p && (p.items.some(itemsFilled) || p.extras.length)) parsed = p;
    }
    if (!parsed) return { error: "날짜 줄을 찾지 못했어요. 한 줄에 날짜(예: 10/12, 10월 12일)가 3칸 이상 있는 주간식단표인지 확인해 주세요." };
    var norm = function (s) { return String(s || "").replace(/\s+/g, ""); };
    var pname = norm(U.programName(M.program));
    var match = parsed.extras.filter(function (x) { return pname && norm(x.label).indexOf(pname) >= 0; })[0];
    var days = parsed.cols.map(function (x, i) {
      var cellList = match ? splitCell(match.values[i]) : splitCell(parsed.items[i].join("\n"));
      if (!match) {
        // 메뉴 칸 위치를 그대로 지켜요 (가운데 빈 칸 포함)
        var list = parsed.items[i].slice(0);
        while (list.length && !trim(list[list.length - 1])) list.pop();
        cellList.items = list.filter(function (v) { return !/동절기/.test(v); }).map(trim);
      }
      return { date: x.date, items: cellList.items, winter: cellList.winter, kcal: match ? "" : parsed.kcal[i] };
    });
    return { sheet: parsed.sheet, source: match ? match.label.replace(/\s+/g, " ") : (parsed.block || "메뉴"), days: days, week: D.weekStart(days[0].date) };
  }
  function readXlsx(files) {
    var f = files[0];
    if (!f) return;
    if (!/\.xlsx$/i.test(f.name)) {
      M.importBook = { fileName: f.name, error: "엑셀(.xlsx) 파일만 읽을 수 있어요. 예전 엑셀(.xls)은 .xlsx로 저장한 뒤 올려 주세요." };
      renderImportResult();
      return;
    }
    var out = $("#import-result");
    if (out) out.innerHTML = "<p class='help' role='status'>‘" + h(f.name) + "’ 파일을 읽고 있어요…</p>";
    global.XlsxRead.read(f).then(function (book) {
      M.importBook = { fileName: f.name, book: book };
    }).catch(function (e) {
      M.importBook = { fileName: f.name, error: (e && e.message) || "파일을 읽지 못했어요." };
    }).then(renderImportResult);
  }
  function renderImportResult() {
    var box = $("#import-result");
    if (!box) return;
    var res = importResult();
    if (!res) { box.innerHTML = ""; return; }
    if (res.error) { box.innerHTML = "<p class='form-error' role='alert'>" + h(res.error) + "</p>"; return; }
    var p = U.program(M.program), dates = D.weekDates(res.week, p.days), use = 0;
    var rows = res.days.map(function (day) {
      var filled = itemsFilled(day.items) || day.winter.length || day.kcal;
      var status;
      if (D.weekStart(day.date) !== res.week) status = chip("chip-none", "다른 주라서 건너뛰어요");
      else if (dates.indexOf(day.date) < 0) status = chip("chip-none", "운영하지 않는 날이에요");
      else if (!filled) status = chip("chip-none", "메뉴가 없어요");
      else { status = chip("chip-ok", "채워요"); use++; }
      var list = day.items.filter(Boolean).concat(day.winter.map(function (w) { return w + " (동절기)"; }));
      return "<tr><th scope='row'>" + h(D.mdw(day.date)) + "</th><td>" + h(list.join(" · ")) + "</td><td class='num'>" + (day.kcal ? h(day.kcal + "kcal") : "") + "</td><td>" + status + "</td></tr>";
    }).join("");
    box.innerHTML =
      "<p class='import-meta'><strong>" + h(M.importBook.fileName) + "</strong> · " + h(res.sheet) + " 시트 · ‘" + h(res.source) + "’ 줄에서 읽었어요</p>" +
      (res.week !== M.week ? "<p class='help'>이 식단표는 " + h((res.week.slice(0, 4) !== M.week.slice(0, 4) ? res.week.slice(0, 4) + "년 " : "") + D.md(res.week)) + " 주예요. 채우면 그 주로 옮겨 가요.</p>" : "") +
      "<div class='table-wrap'><table class='data-table import-table'><caption class='visually-hidden'>엑셀에서 읽은 식단 미리보기</caption>" +
      "<thead><tr><th scope='col'>날짜</th><th scope='col'>메뉴</th><th scope='col' class='num'>열량</th><th scope='col'>채우기</th></tr></thead><tbody>" + rows + "</tbody></table></div>" +
      "<div class='row'><button type='button' class='btn btn-dark' data-act='import-apply'" + (use ? "" : " disabled") + ">" + U.icon("check", 20) + h("식단표에 채우기 (" + use + "일)") + "</button></div>";
  }
  ACTS["import-apply"] = function () {
    var res = importResult();
    if (!res || res.error) return;
    if (res.week !== M.week && M.dirty && !U.armed("import-week", "저장하지 않은 식단이 있어요. 한 번 더 누르면 엑셀 식단표의 주로 옮겨 채워요.")) return;
    if (res.week !== M.week) {
      M.week = res.week;
      U.setQuery({ program: M.program, week: M.week, meal: U.meals(M.program).length > 1 ? M.meal : null });
      loadDraft();
    }
    var n = 0;
    res.days.forEach(function (day) {
      if (!M.draft[day.date] || !(itemsFilled(day.items) || day.winter.length || day.kcal)) return;
      var x = blankDraft();
      day.items.forEach(function (v, i) { x.items[i] = v; });
      x.kcal = day.kcal || "";
      x.winter = day.winter.join(", ");
      M.draft[day.date] = x;
      n++;
    });
    M.tool = null; M.importBook = null; M.focus = null;
    calcLayout();
    renderMenuMain();
    if (n) { markDirty(); U.toast("엑셀 식단 " + n + "일을 채웠어요. 확인하고 ‘식단 저장’을 눌러 주세요."); }
    else U.toast("채울 식단이 없어요.");
  };

  /* ═══════════════════ 조리계획서 · 조리실 화면 ═══════════════════ */
  var P = { search: "" };

  function planProgram() { return U.program(P.program); }
  function capacity() { var p = planProgram(); return p ? p.capacity : 0; }
  function loadServings() {
    var pl = S.getPlan(P.program, P.date);
    P.servings = pl && Number(pl.servings) > 0 ? String(pl.servings) : (capacity() ? String(capacity()) : "");
    P.dirty = false;
  }
  function people() { var n = Number(P.servings); return n > 0 ? Math.round(n) : capacity(); }
  function runsOn(date) { var p = planProgram(); return !!p && p.days.indexOf(D.dow(date)) >= 0; }
  // 이전·다음 운영일 (2주 안에 없으면 하루씩)
  function stepDay(date, dir) {
    for (var i = 1; i <= 14; i++) { var d = D.addDays(date, dir * i); if (runsOn(d)) return d; }
    return D.addDays(date, dir);
  }
  function mealsOfDay() {
    return U.meals(P.program).map(function (m) {
      var rec = S.getMenu(P.program, P.date, m[0]);
      return { key: m[0], name: m[1], rec: rec, items: K.dayItems(rec) };
    });
  }

  function planHero() {
    if (KITCHEN) {
      heroSet("조리실 화면", "오늘 만들 메뉴의 재료와 조리 방법이에요. 다 읽었으면 내 이름 옆 ‘확인했어요’를 눌러 주세요.",
        "<a class='btn btn-line' href='" + h(link("meals.html?" + qs({ tab: "plan", program: P.program, date: P.date }))) + "'>" + U.icon("left", 20) + "조리계획서로 돌아가기</a>");
    } else {
      heroSet("조리계획서", "그날 식단의 재료와 조리 방법을 계획 인원에 맞춰 보여 줘요. 메뉴 이름이 같으면 조리계획서를 자동으로 불러와요.",
        "<p class='save-state' id='save-state' aria-live='polite'>" + (P.dirty ? DIRTY : CLEAN) + "</p>" +
        "<button type='button' class='btn btn-primary' data-act='save-servings'>" + U.icon("check", 20) + "계획 인원 저장</button>");
    }
  }

  function planStart() {
    P.program = U.pickProgram();
    var dq = U.query("date");
    P.date = D.isDate(dq) ? dq : U.today();
    loadServings();
    planHero();
    if (!U.programs().length) { noPrograms(); return; }
    renderPlanMain();

    var main = $("#main");
    main.addEventListener("input", function (e) {
      var t = e.target;
      if (t.id === "servings") {
        P.servings = t.value; P.dirty = true; setSaveState(DIRTY);
        renderPlanMeals();
      } else if (t.id === "lib-search") { P.search = t.value; renderLibList(); }
    });
    main.addEventListener("change", function (e) {
      if (e.target.id !== "plan-date") return;
      var v = e.target.value;
      if (D.isDate(v) && v !== P.date) planGo({ date: v });
    });
    global.addEventListener("beforeunload", function (e) { if (P.dirty) { e.preventDefault(); e.returnValue = ""; } });
    // 다른 창(예: 영양사 PC ↔ 조리실 화면)에서 바뀌면 바로 다시 그려요
    S.on(function (domain, source) {
      if (["menus", "recipes", "plans", "*"].indexOf(domain) < 0) return;
      if ((domain === "plans" || domain === "*") && source === "remote" && !P.dirty) loadServings();
      renderPlanDay();
      if (!KITCHEN && (domain === "recipes" || domain === "*")) renderLibList();
    });
  }

  function planGo(ch) {
    if (P.dirty && !U.armed("leave:" + JSON.stringify(ch), "저장하지 않은 계획 인원이 있어요. 한 번 더 누르면 저장하지 않고 넘어가요.")) {
      var di = $("#plan-date");
      if (di) di.value = P.date;
      return;
    }
    if (ch.program) P.program = ch.program;
    if (ch.date) P.date = ch.date;
    U.setQuery({ program: P.program, date: P.date });
    loadServings();
    planHero();
    renderPlanMain();
  }

  function renderPlanMain() {
    var main = $("#main");
    main.classList.toggle("is-kitchen", KITCHEN);
    main.innerHTML =
      "<section class='card controls-card' aria-label='사업·날짜 고르기'>" +
        "<div id='program-tabs'></div>" +
        "<div class='controls-row'><div class='date-nav' role='group' aria-label='날짜 고르기'>" +
          "<button type='button' class='icon-btn' data-act='day-prev' aria-label='이전 운영일'>" + U.icon("left") + "</button>" +
          "<p class='date-nav-label'>" + h(D.mdw(P.date)) + "</p>" +
          "<button type='button' class='icon-btn' data-act='day-next' aria-label='다음 운영일'>" + U.icon("right") + "</button>" +
          "<button type='button' class='btn btn-line' data-act='day-today'>오늘</button>" +
          "<label class='visually-hidden' for='plan-date'>날짜 고르기</label>" +
          "<input class='input' type='date' id='plan-date' value='" + h(P.date) + "'>" +
        "</div></div>" +
      "</section>" +
      (KITCHEN ? "<div class='stack kitchen-stack' id='plan-day'></div>" :
        "<div class='split plan-split'><div class='stack' id='plan-day'></div>" +
        "<aside class='card library' id='library' aria-labelledby='lib-title'></aside></div>");
    U.programTabs($("#program-tabs"), P.program, function (k) { if (k !== P.program) planGo({ program: k }); }, "조리계획서를 볼 사업");
    renderPlanDay();
    if (!KITCHEN) renderLibrary();
  }

  function renderPlanDay() {
    var box = $("#plan-day");
    if (!box) return;
    var p = planProgram(), meals = mealsOfDay(), has = meals.some(function (m) { return m.items.length; });
    var focusId = document.activeElement && document.activeElement.id === "servings" ? "servings" : "";
    box.innerHTML = summaryHtml(p, has) + "<div class='stack' id='plan-meals'></div>" + (KITCHEN && (has || runsOn(P.date)) ? staffHtml() : "");
    renderPlanMeals();
    // 인원 칸이 없는 날(운영하지 않는 날)은 저장 버튼을 쉬게 해요
    $$("#hero-actions [data-act='save-servings']").forEach(function (btn) { btn.disabled = !$("#servings"); });
    if (focusId) { var inp = $("#servings"); if (inp) inp.focus(); }
  }

  function summaryHtml(p, has) {
    var pl = S.getPlan(P.program, P.date), staff = U.staff(), checks = (pl && pl.checks) || {};
    var done = staff.filter(function (s) { return checks[s.name]; }).length;
    var staffChip = staff.length ? chip(done === staff.length ? "chip-ok" : done ? "chip-warn" : "chip-none", "조리 인력 확인 " + done + "/" + staff.length + "명") : "";
    var head = "<div class='card-head'><div><p class='eyebrow'>" + h(p.name) + "</p><h2 class='title' id='plan-day-title'>" + h(D.full(P.date)) + "</h2></div>" + staffChip + "</div>";
    var week = D.weekStart(P.date), meal = defaultMeal();

    if (!has && !runsOn(P.date)) {
      var next = stepDay(P.date, 1);
      return "<section class='card plan-summary' aria-labelledby='plan-day-title'>" + head +
        "<p>이 날은 " + h(p.name) + " 운영일이 아니에요.</p>" +
        "<div class='row'><button type='button' class='btn btn-line' data-act='day-go' data-date='" + h(next) + "'>" + U.icon("right", 20) + h("다음 운영일 보기 · " + D.mdw(next)) + "</button></div></section>";
    }
    if (KITCHEN) {
      return "<section class='card plan-summary' aria-labelledby='plan-day-title'>" + head +
        "<p class='kitchen-people'><span class='label'>총 계획 인원</span> <strong class='title'>" + h(U.num(people()) + "명") + "</strong></p>" +
        (!has ? "<p>이 날 식단이 아직 없어요. 영양사에게 물어봐 주세요.</p>" : "") +
        (staff.length && has ? "<div class='row'><a class='btn btn-line' href='#staff-card'>" + U.icon("users", 20) + "조리 인력 확인으로 가기</a></div>" : "") +
        "</section>";
    }
    var saved = pl && Number(pl.servings) > 0;
    return "<section class='card plan-summary' aria-labelledby='plan-day-title'>" + head +
      "<div class='plan-people'><div class='field'><label for='servings'>총 계획 인원</label>" +
        "<span class='unit'><input class='input' type='number' id='servings' min='1' step='1' inputmode='numeric' value='" + h(P.servings) + "'><span>명</span></span>" +
        "<span class='help'>" + h(saved ? "저장한 인원이에요. 정원은 " + U.num(capacity()) + "명이에요." : "정원 " + U.num(capacity()) + "명을 기본으로 써요. 바꾸면 총량이 바로 바뀌어요.") + "</span></div></div>" +
      (!has ? "<div class='notice'><p>이 날 " + h(p.name) + " 식단이 아직 없어요.</p><a class='btn btn-line' href='" + h(link("meals.html?" + qs({ program: P.program, week: week }))) + "'>" + U.icon("edit", 20) + "식단 쓰러 가기</a></div>" : "") +
      "<div class='row plan-links'><a class='btn btn-line' href='" + h(link("meals.html?" + qs({ tab: "plan", view: "kitchen", program: P.program, date: P.date }))) + "'>" + U.icon("screen", 20) + "조리실 화면으로 보기</a></div>" +
      printLinks([
        ["조리계획서", { doc: "cooking-plan", program: P.program, week: week }],
        ["주간 식단표", { doc: "weekly-menu", programs: programsFirst(P.program), week: week }],
        ["주방 게시용", { doc: "kitchen-menu", program: P.program, week: week, meal: meal }],
        ["보존식 라벨", { doc: "sample-label", programs: programsFirst(P.program), week: week, meal: meal }]
      ]) +
      "</section>";
  }

  function renderPlanMeals() {
    var box = $("#plan-meals");
    if (!box) return;
    var n = people();
    box.innerHTML = mealsOfDay().filter(function (m) { return m.items.length; }).map(function (m) {
      var kc = m.rec && Number(m.rec.kcal) > 0 ? U.num(m.rec.kcal) + "kcal · " : "";
      return "<section class='card meal-plan' aria-labelledby='meal-" + h(m.key) + "'>" +
        "<div class='card-head'><h2 class='title' id='meal-" + h(m.key) + "'>" + h(m.name) + "</h2><span class='caption'>" + h(kc + m.items.length + "가지") + "</span></div>" +
        "<div class='recipe-list'>" + m.items.map(function (it, i) { return recipeBlock(it, i, n); }).join("") + "</div></section>";
    }).join("");
  }

  function recipeBlock(it, i, n) {
    var r = S.findRecipe(it.name), title = (i + 1) + ". " + it.name + (it.winter ? " (동절기)" : "");
    var head = "<div class='recipe-block-head'><h3 class='" + (KITCHEN ? "display-m" : "card-title") + "'>" + h(title) + "</h3>" +
      (r ? (KITCHEN ? "" : chip("chip-ok", "조리계획서 있음")) : chip("chip-none", "조리계획서가 아직 없어요")) + "</div>";
    if (!r) {
      return "<article class='recipe-block'>" + head +
        (KITCHEN ? "<p class='help'>조리 방법은 영양사에게 물어봐 주세요.</p>" :
          "<div class='row'><button type='button' class='btn btn-line' data-act='new-recipe' data-name='" + h(it.name) + "'>" + U.icon("edit", 20) + "조리계획서 쓰기</button></div>") +
        "</article>";
    }
    return "<article class='recipe-block'>" + head + recipeBody(r, n) +
      (KITCHEN ? "" : "<div class='row'><button type='button' class='btn btn-line' data-act='edit-recipe' data-id='" + h(r.id) + "' aria-label='" + h(r.name + " 조리계획서 고치기") + "'>" + U.icon("edit", 20) + "고치기</button></div>") +
      "</article>";
  }

  function staffHtml() {
    var staff = U.staff(), pl = S.getPlan(P.program, P.date), checks = (pl && pl.checks) || {};
    var body = staff.length ? "<ul class='staff-list'>" + staff.map(function (s) {
      var at = checks[s.name];
      return "<li class='staff-row'><div class='staff-who'><p class='staff-name'>" + h(s.name) + "</p>" + (s.role ? "<p class='caption'>" + h(s.role) + "</p>" : "") + "</div>" +
        "<div class='staff-act'>" + (at ? chip("chip-ok", "확인 " + hm(at)) :
          chip("chip-none", "확인 전") + "<button type='button' class='btn btn-dark' data-act='check' data-name='" + h(s.name) + "' aria-label='" + h(s.name + " 확인했어요") + "'>" + U.icon("check", 20) + "확인했어요</button>") +
        "</div></li>";
    }).join("") + "</ul>" :
      "<p class='help'>기관 설정 → 운영일지 → 조리 인력·보건증에 이름을 넣으면 여기에 나와요.</p>";
    return "<section class='card staff-card' id='staff-card' aria-labelledby='staff-title'>" +
      "<h2 class='title' id='staff-title'>조리 인력 확인</h2>" +
      "<p class='help'>조리계획서를 다 읽었으면 내 이름 옆 ‘확인했어요’를 눌러 주세요.</p>" + body + "</section>";
  }

  /* ───── 조리계획서 모음 ───── */
  function renderLibrary() {
    var box = $("#library");
    if (!box) return;
    box.innerHTML =
      "<div class='card-head'><div><h2 class='card-title' id='lib-title'>조리계획서 모음</h2><p class='caption' id='lib-count'></p></div>" +
        "<button type='button' class='btn btn-dark' data-act='new-recipe'>" + U.icon("plus", 20) + "새로 쓰기</button></div>" +
      "<div class='search-box'><label class='visually-hidden' for='lib-search'>조리계획서 찾기</label>" + U.icon("search", 20) +
        "<input class='input' type='search' id='lib-search' placeholder='메뉴·재료 이름으로 찾기' value='" + h(P.search) + "'></div>" +
      "<ul class='lib-list' id='lib-list'></ul>";
    renderLibList();
  }
  function renderLibList() {
    var ul = $("#lib-list");
    if (!ul) return;
    var all = S.recipes(), q = S.key(P.search);
    var list = q ? all.filter(function (r) {
      return (r.key || S.key(r.name)).indexOf(q) >= 0 || (r.ingredients || []).some(function (g) { return S.key(g.name).indexOf(q) >= 0; });
    }) : all;
    $("#lib-count").textContent = q ? all.length + "개 중 " + list.length + "개" : all.length + "개";
    ul.innerHTML = list.length ? list.map(function (r) {
      return "<li><button type='button' class='lib-item' data-act='edit-recipe' data-id='" + h(r.id) + "'>" +
        "<span class='lib-name'>" + h(r.name) + "</span><span class='caption'>" + h("재료 " + (r.ingredients || []).length + "가지") + "</span></button></li>";
    }).join("") : "<li class='empty'>찾는 조리계획서가 없어요.</li>";
  }

  /* ───── 계획 인원 저장 · 날짜 이동 · 조리 인력 확인 ───── */
  ACTS["save-servings"] = function (btn) {
    var n = Number(P.servings);
    if (!(n > 0)) { U.toast("계획 인원을 1명 이상으로 적어 주세요."); var i = $("#servings"); if (i) i.focus(); return; }
    var rec = clone(S.getPlan(P.program, P.date) || {});
    rec.servings = Math.round(n);
    rec.checks = rec.checks || {};
    btn.disabled = true;
    S.setPlan(P.program, P.date, rec).then(function () {
      P.dirty = false;
      setSaveState("저장했어요 " + hm(S.now()));
      U.toast(D.mdw(P.date) + " " + U.programName(P.program) + " 계획 인원을 " + U.num(rec.servings) + "명으로 저장했어요.");
      renderPlanDay();
    }).catch(function (e) { U.toast((e && e.message) || "저장하지 못했어요."); })
      .then(function () { btn.disabled = false; });
  };
  ACTS["day-prev"] = function () { planGo({ date: stepDay(P.date, -1) }); };
  ACTS["day-next"] = function () { planGo({ date: stepDay(P.date, 1) }); };
  ACTS["day-today"] = function () { var t = D.ymd(TodayMeal.baseToday()); if (t !== P.date) planGo({ date: t }); };
  ACTS["day-go"] = function (b) { planGo({ date: b.getAttribute("data-date") }); };
  ACTS.check = function (b) {
    var name = b.getAttribute("data-name");
    b.disabled = true;
    S.checkPlan(P.program, P.date, name).then(function () {
      U.toast(name + " 님 확인을 기록했어요.");
      renderPlanDay();
      var title = $("#staff-title");
      if (title) { title.setAttribute("tabindex", "-1"); title.focus(); }
    }).catch(function (e) { b.disabled = false; U.toast((e && e.message) || "기록하지 못했어요."); });
  };

  /* ═══════════════════ 조리계획서 쓰기·고치기 (dialog) ═══════════════════ */
  var E = { rec: null, isNew: true, opener: null };
  function dlg() { return $("#recipe-dialog"); }

  function openEditor(opts) {
    var r = opts.id ? S.getRecipe(opts.id) : (opts.name ? S.findRecipe(opts.name) : null);
    E.isNew = !r;
    E.rec = r ? clone(r) : { id: "", name: opts.name || "", ingredients: [], steps: "", note: "" };
    E.rec.ingredients = (E.rec.ingredients || []).map(function (g) { return { name: g.name || "", amount: g.amount === null || g.amount === undefined ? "" : g.amount, unit: g.unit || "g" }; });
    while (E.rec.ingredients.length < 3) E.rec.ingredients.push({ name: "", amount: "", unit: firstUnit() });
    E.opener = document.activeElement;
    var d = dlg();
    d.innerHTML = editorHtml();
    document.body.classList.add("editor-open");
    if (d.showModal) d.showModal(); else d.setAttribute("open", "");
    var first = E.rec.name ? $("[data-ing='name']", d) : $("#rf-name", d);
    if (first) first.focus();
  }
  function closeEditor() {
    var d = dlg();
    if (d.open && d.close) d.close(); else d.removeAttribute("open");
  }
  function unitOptions(unit) {
    var all = U.units(), list = all.indexOf(unit) >= 0 || !unit ? all : all.concat([unit]);  // 설정에 없는 옛 단위도 그대로 보여요
    return list.map(function (u) { return "<option value='" + h(u) + "'" + (u === unit ? " selected" : "") + ">" + h(u) + "</option>"; }).join("");
  }
  function ingRows() {
    return E.rec.ingredients.map(function (g, i) {
      var n = i + 1;
      return "<li class='ing-row'>" +
        "<input class='input ing-name' data-ing='name' aria-label='재료 " + n + " 이름' autocomplete='off' value='" + h(g.name) + "'" + (i === 0 ? " placeholder='예) 쌀'" : "") + ">" +
        "<input class='input' type='number' step='any' min='0' inputmode='decimal' data-ing='amount' aria-label='재료 " + n + " 1인량' value='" + h(g.amount) + "'" + (i === 0 ? " placeholder='70'" : "") + ">" +
        "<select class='input' data-ing='unit' aria-label='재료 " + n + " 단위'>" + unitOptions(g.unit) + "</select>" +
        "<button type='button' class='icon-btn' data-act='ing-remove' data-i='" + i + "' aria-label='재료 " + n + " 빼기'>" + U.icon("x", 20) + "</button></li>";
    }).join("");
  }
  function editorHtml() {
    var r = E.rec;
    return "<form class='recipe-form' id='recipe-form' novalidate>" +
      "<div class='card-head'><div><p class='eyebrow'>" + (E.isNew ? "새 조리계획서" : "조리계획서 고치기") + "</p>" +
        "<h2 class='title' id='recipe-dialog-title'>" + h(r.name || "조리계획서 쓰기") + "</h2></div>" +
        "<button type='button' class='icon-btn' data-act='editor-close' aria-label='닫기'>" + U.icon("x") + "</button></div>" +
      "<div class='field'><label for='rf-name'>메뉴 이름</label><input class='input' id='rf-name' autocomplete='off' value='" + h(r.name) + "' placeholder='예) 고등어조림'>" +
        "<span class='help'>식단에 적는 이름과 같으면 자동으로 불러와요. 띄어쓰기·괄호는 달라도 돼요.</span></div>" +
      "<fieldset class='fs'><legend class='label'>재료와 1인량</legend>" +
        "<p class='help'>1인량을 적으면 조리계획서 탭에서 계획 인원만큼 총량을 계산해요.</p>" +
        "<div class='ing-head' aria-hidden='true'><span>재료</span><span>1인량</span><span>단위</span><span></span></div>" +
        "<ol class='ing-list' id='ing-list'>" + ingRows() + "</ol>" +
        "<button type='button' class='btn btn-line' data-act='ing-add'>" + U.icon("plus", 20) + "재료 추가</button></fieldset>" +
      "<div class='field'><label for='rf-steps'>조리 방법</label><span class='help'>한 줄에 한 단계씩 적어요.</span>" +
        "<textarea class='input textarea' id='rf-steps' rows='5'>" + h(r.steps || "") + "</textarea></div>" +
      "<div class='field'><label for='rf-note'>메모</label><textarea class='input textarea' id='rf-note' rows='2'>" + h(r.note || "") + "</textarea></div>" +
      "<p class='form-error' id='rf-error' role='alert'></p>" +
      "<div class='editor-actions'>" +
        (E.isNew ? "" : "<button type='button' class='btn btn-line' data-act='recipe-delete'>" + U.icon("trash", 20) + "조리계획서 지우기</button>") +
        "<span class='grow'></span>" +
        "<button type='button' class='btn btn-line' data-act='editor-close'>닫기</button>" +
        "<button type='submit' class='btn btn-primary'>" + U.icon("check", 20) + "조리계획서 저장</button>" +
      "</div></form>";
  }
  // 화면에 적힌 값을 E.rec 에 모아요
  function readEditor() {
    var d = dlg();
    E.rec.name = $("#rf-name", d).value;
    E.rec.ingredients = $$(".ing-row", d).map(function (row) {
      var a = $("[data-ing='amount']", row).value;
      return { name: trim($("[data-ing='name']", row).value), amount: a === "" || isNaN(Number(a)) ? "" : Number(a), unit: $("[data-ing='unit']", row).value };
    });
    E.rec.steps = $("#rf-steps", d).value.replace(/\s+$/, "");
    E.rec.note = trim($("#rf-note", d).value);
  }
  function editorError(msg, focusSel) {
    var el = $("#rf-error", dlg());
    if (el) el.textContent = msg;
    if (focusSel) { var f = $(focusSel, dlg()); if (f) f.focus(); }
  }

  ACTS["new-recipe"] = function (b) { openEditor({ name: b.getAttribute("data-name") || "" }); };
  ACTS["edit-recipe"] = function (b) { openEditor({ id: b.getAttribute("data-id") }); };
  ACTS["editor-close"] = function () { closeEditor(); };
  ACTS["ing-add"] = function () {
    readEditor();
    E.rec.ingredients.push({ name: "", amount: "", unit: firstUnit() });
    $("#ing-list", dlg()).innerHTML = ingRows();
    var rows = $$(".ing-row", dlg());
    $("[data-ing='name']", rows[rows.length - 1]).focus();
  };
  ACTS["ing-remove"] = function (b) {
    readEditor();
    var i = Number(b.getAttribute("data-i"));
    E.rec.ingredients.splice(i, 1);
    if (!E.rec.ingredients.length) E.rec.ingredients.push({ name: "", amount: "", unit: firstUnit() });
    $("#ing-list", dlg()).innerHTML = ingRows();
    var rows = $$(".ing-row", dlg()), row = rows[Math.min(i, rows.length - 1)];
    $("[data-ing='name']", row).focus();
  };
  ACTS["recipe-delete"] = function () {
    if (E.isNew || !E.rec.id) return;
    if (!U.armed("del:" + E.rec.id, "한 번 더 누르면 ‘" + E.rec.name + "’ 조리계획서를 지워요.")) return;
    var name = E.rec.name;
    S.removeRecipe(E.rec.id).then(function () {
      closeEditor();
      U.toast("‘" + name + "’ 조리계획서를 지웠어요.");
    }).catch(function (e) { editorError((e && e.message) || "지우지 못했어요."); });
  };
  function saveRecipe() {
    readEditor();
    var r = E.rec;
    if (!trim(r.name)) { editorError("메뉴 이름을 적어 주세요.", "#rf-name"); return; }
    var same = S.findRecipe(r.name);
    if (E.isNew && same) { editorError("‘" + same.name + "’ 조리계획서가 이미 있어요. 조리계획서 모음에서 골라 고쳐 주세요.", "#rf-name"); return; }
    var bad = r.ingredients.filter(function (g) { return g.name && g.amount !== "" && Number(g.amount) < 0; })[0];
    if (bad) { editorError("‘" + bad.name + "’ 1인량은 0보다 커야 해요."); return; }
    var save = $("#recipe-form button[type='submit']", dlg());
    if (save) save.disabled = true;
    S.putRecipe({ id: r.id || "", name: r.name, ingredients: r.ingredients, steps: r.steps, note: r.note }).then(function (out) {
      closeEditor();
      U.toast("‘" + out.name + "’ 조리계획서를 저장했어요.");
    }).catch(function (e) {
      editorError((e && e.message) || "저장하지 못했어요.", "#rf-name");
      if (save) save.disabled = false;
    });
  }

  function initEditor() {
    var d = dlg();
    if (!d) return;
    d.addEventListener("submit", function (e) { e.preventDefault(); saveRecipe(); });
    d.addEventListener("close", function () {
      document.body.classList.remove("editor-open");
      d.innerHTML = "";
      if (E.opener && document.body.contains(E.opener) && E.opener.focus) E.opener.focus();
    });
  }

  /* ═══════════════════ 시작 ═══════════════════ */
  document.addEventListener("click", function (e) {
    var el = e.target.closest ? e.target.closest("[data-act]") : null;
    if (!el || el.disabled) return;
    var fn = ACTS[el.getAttribute("data-act")];
    if (fn) { e.preventDefault(); fn(el, e); }
  });

  U.boot(TAB, function () {
    initEditor();
    if (TAB === "plan") planStart(); else menuStart();
  });
})(window);
