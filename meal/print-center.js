/* meal/print-center.js — 인쇄 화면 (print.html)
 *
 * 각 화면이 MealForms.register 로 넣은 양식을 모두 보여 줘요. 하나씩 또는 여러 개를 골라 A4 그대로 미리 보고 한 번에 인쇄해요.
 *   print.html?doc=weekly-menu,sample-label&programs=dining,sidedish&week=2026-10-12&meal=lunch
 *   print.html?doc=receiving-photos&program=dining&date=2026-10-15
 *   print.html?doc=daily-log&program=paiddining&from=2026-10-01&to=2026-10-15
 * 양식 안쪽 모양은 각 양식 파일(meal/forms-*.js)이 정하고, 이 화면은 고르기·조건·미리보기·인쇄만 맡아요.
 */
(function (global) {
  "use strict";

  var U = global.MealUI, F = global.MealForms, D = U.date, h = U.h;
  var GROUPS = ["식단", "입고", "운영일지"];
  // 묶음: 등록된 양식만 골라요
  var PRESETS = [
    ["set", "식단표 세트", ["weekly-menu", "sample-label"], "주간 식단표와 보존식 라벨을 함께 뽑아요."],
    ["week", "이번 주 식단 전체", null, "식단 묶음의 양식을 모두 뽑아요."],
    ["photos", "입고 사진", ["receiving-photos"], "입고 물품 사진을 A4 한 장에 6장씩 뽑아요."],
    ["log", "운영일지", ["daily-log"], "사업별 운영일지를 하루 한 장씩 뽑아요."]
  ];
  var P = { docs: [], program: "", programs: [], week: "", date: "", from: "", to: "", meal: "" };
  var token = 0, timer = null;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function chip(cls, text) { return "<span class='chip " + cls + "'>" + h(text) + "</span>"; }
  function defs() { return F.list().filter(function (d) { return P.docs.indexOf(d.key) >= 0; }); }
  function presetKeys(p) {
    var keys = p[2] || F.list().filter(function (d) { return d.group === "식단"; }).map(function (d) { return d.key; });
    return keys.filter(function (k) { return !!F.get(k); });
  }
  function sameSet(a, b) { return a.length === b.length && a.every(function (x) { return b.indexOf(x) >= 0; }); }
  // 고른 양식들이 쓰는 조건 (합집합)
  function params() {
    var out = {};
    defs().forEach(function (d) { (d.params || []).forEach(function (p) { out[p] = true; }); });
    return out;
  }
  function list(v) { return String(v || "").split(",").map(function (x) { return x.trim(); }).filter(Boolean); }

  /* ───────── 상태 ↔ 주소 ───────── */
  function readUrl() {
    var known = F.list().map(function (d) { return d.key; }), today = U.today();
    var on = U.programs().map(function (p) { return p.key; });
    P.docs = list(U.query("doc")).filter(function (k) { return known.indexOf(k) >= 0; });
    P.program = on.indexOf(U.query("program")) >= 0 ? U.query("program") : (on[0] || "");
    var ps = list(U.query("programs")).filter(function (k) { return on.indexOf(k) >= 0; });
    P.programs = ps.length ? ps : on.slice();
    P.date = D.isDate(U.query("date")) ? U.query("date") : today;
    var w = U.query("week");
    P.week = D.weekStart(D.isDate(w) ? w : P.date);
    P.from = D.isDate(U.query("from")) ? U.query("from") : P.date;
    P.to = D.isDate(U.query("to")) ? U.query("to") : P.from;
    if (P.to < P.from) { var x = P.from; P.from = P.to; P.to = x; }
    var meals = U.meals(P.program).map(function (m) { return m[0]; });
    P.meal = meals.indexOf(U.query("meal")) >= 0 ? U.query("meal") : U.defaultMeal();
  }
  function writeUrl() {
    var pr = params(), allOn = sameSet(P.programs, U.programs().map(function (p) { return p.key; }));
    U.setQuery({
      doc: P.docs.join(","),
      program: pr.program ? P.program : "",
      programs: pr.programs && !allOn ? P.programs.join(",") : "",
      week: pr.week ? P.week : "",
      date: pr.date ? P.date : "",
      from: pr.range ? P.from : "",
      to: pr.range ? P.to : "",
      meal: pr.meal && U.meals(P.program).length > 1 ? P.meal : ""
    });
  }
  function ctx() {
    return { program: P.program, programs: P.programs.slice(), week: P.week, date: P.date, from: P.from, to: P.to, meal: P.meal };
  }

  /* ───────── 고르기 칸 ───────── */
  function renderControls() {
    var pr = params(), progs = U.programs(), meals = U.meals(P.program);
    if (!meals.some(function (m) { return m[0] === P.meal; })) P.meal = U.defaultMeal();   // 대체식은 대체식 요일이 있는 사업에만 있어요
    var all = F.list();
    var html = "<div><h2 class='card-title'>묶음으로 고르기</h2><div class='preset-row'>" + PRESETS.map(function (p) {
      var keys = presetKeys(p);
      if (!keys.length) return "";
      var on = sameSet(keys, P.docs);
      return "<button type='button' class='btn btn-line btn-pill preset' data-act='preset' data-preset='" + p[0] + "' aria-pressed='" + on + "' title='" + h(p[3]) + "'>" + h(p[1]) + "</button>";
    }).join("") + "</div></div>";

    html += "<div class='doc-groups'>" + GROUPS.concat(all.map(function (d) { return d.group; }).filter(function (g, i, a) { return GROUPS.indexOf(g) < 0 && a.indexOf(g) === i; }))
      .map(function (g) {
        var ds = all.filter(function (d) { return (d.group || "기타") === g; });
        if (!ds.length) return "";
        return "<fieldset class='fs doc-group'><legend class='label'>" + h(g) + "</legend><ul class='doc-list'>" + ds.map(function (d) {
          var id = "doc-" + d.key, on = P.docs.indexOf(d.key) >= 0;
          return "<li><label class='doc-item' for='" + id + "'><input type='checkbox' id='" + id + "' data-doc='" + h(d.key) + "'" + (on ? " checked" : "") + ">" +
            "<span class='doc-text'><span class='doc-name'>" + h(d.name) + " " + chip("chip-none", d.orientation === "landscape" ? "A4 가로" : "A4 세로") + "</span>" +
            (d.desc ? "<span class='help'>" + h(d.desc) + "</span>" : "") + "</span></label></li>";
        }).join("") + "</ul></fieldset>";
      }).join("") + "</div>";

    var conds = "";
    if (pr.program) {
      conds += "<label class='field' for='c-program'>사업<select class='input' id='c-program' data-c='program'>" + progs.map(function (p) {
        return "<option value='" + h(p.key) + "'" + (p.key === P.program ? " selected" : "") + ">" + h(p.name) + "</option>";
      }).join("") + "</select>" + (pr.programs ? "<span class='help'>사업 하나를 고르는 양식(조리계획서·주방 식단·입고 사진·운영일지)에 써요.</span>" : "") + "</label>";
    }
    if (pr.programs) {
      conds += "<fieldset class='fs'><legend class='label'>함께 뽑을 사업</legend><div class='check-row'>" + progs.map(function (p) {
        var id = "c-ps-" + p.key;
        return "<label class='check' for='" + id + "'><input type='checkbox' id='" + id + "' data-ps='" + h(p.key) + "'" + (P.programs.indexOf(p.key) >= 0 ? " checked" : "") + "><span>" + h(p.name) + "</span></label>";
      }).join("") + "</div><p class='help'>먼저 고른 사업이 주간 식단표 맨 위에 나와요." + (P.programs.length ? " 지금 맨 위: " + h(U.programName(P.programs[0])) : "") + "</p></fieldset>";
    }
    if (pr.week) {
      conds += "<div class='field-wrap'><p class='label'>주</p><div class='date-nav' role='group' aria-label='주 고르기'>" +
        "<button type='button' class='icon-btn' data-act='week-prev' aria-label='이전 주'>" + U.icon("left") + "</button>" +
        "<label class='visually-hidden' for='c-week'>주 (그 주의 아무 날)</label><input class='input' type='date' id='c-week' data-c='week' value='" + h(P.week) + "'>" +
        "<button type='button' class='icon-btn' data-act='week-next' aria-label='다음 주'>" + U.icon("right") + "</button></div>" +
        "<p class='help'>" + h(D.md(P.week) + " – " + D.md(D.addDays(P.week, 6))) + "</p></div>";
    }
    if (pr.date) conds += "<label class='field' for='c-date'>날짜<input class='input' type='date' id='c-date' data-c='date' value='" + h(P.date) + "'></label>";
    if (pr.range) {
      conds += "<fieldset class='fs'><legend class='label'>기간 (운영일지)</legend><div class='range-row'>" +
        "<label class='field' for='c-from'>시작<input class='input' type='date' id='c-from' data-c='from' value='" + h(P.from) + "'></label>" +
        "<label class='field' for='c-to'>끝<input class='input' type='date' id='c-to' data-c='to' value='" + h(P.to) + "'></label></div>" +
        "<p class='help'>저장한 일지만 하루 한 장씩 나와요.</p></fieldset>";
    }
    if (pr.meal && meals.length > 1) {
      conds += "<label class='field' for='c-meal'>끼니<select class='input' id='c-meal' data-c='meal'>" + meals.map(function (m) {
        return "<option value='" + m[0] + "'" + (m[0] === P.meal ? " selected" : "") + ">" + h(m[1]) + "</option>";
      }).join("") + "</select></label>";
    }
    if (conds) html += "<div class='stack conds'><h2 class='card-title'>조건</h2>" + conds + "</div>";
    if (!U.programs().length) html += "<p class='help'>운영하는 사업이 없어요. <a href='" + h(U.orgQuery("settings.html")) + "'>기관 설정</a>에서 사업을 켜 주세요.</p>";
    $("#controls").innerHTML = html;
  }

  /* ───────── 미리보기 ───────── */
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(renderPreview, 200);
  }
  function renderPreview() {
    var my = ++token, box = $("#sheets"), list = defs(), btn = $("#btn-print");
    writeUrl();
    if (!list.length) {
      box.innerHTML = "<div class='empty-state'><p class='card-title'>인쇄할 양식을 골라 주세요</p><p class='help'>오른쪽(휴대폰은 위쪽)에서 양식을 고르거나 묶음 단추를 눌러요.</p></div>";
      $("#page-summary").textContent = "양식을 골라 주세요";
      btn.disabled = true;
      return;
    }
    box.setAttribute("aria-busy", "true");
    $("#page-summary").textContent = "미리보기를 만드는 중이에요…";
    btn.disabled = true;
    var c = ctx();
    Promise.all(list.map(function (d) {
      return F.render(d.key, c).then(function (html) { return { def: d, html: html }; }, function (e) { return { def: d, error: e }; });
    })).then(function (res) {
      if (my !== token) return;          // 그새 조건이 바뀌었으면 버려요
      var html = "", portrait = 0, landscape = 0;
      res.forEach(function (r) {
        if (r.error) {
          html += "<div class='card form-error-card no-print' role='alert'>" + chip("chip-danger", "이 양식을 그리지 못했어요") +
            "<p class='card-title'>" + h(r.def.name) + "</p><p class='help'>" + h(r.error && r.error.message || r.error) + "</p></div>";
          return;
        }
        html += r.html;
      });
      box.innerHTML = html;
      box.querySelectorAll(".sheet").forEach(function (s) { if (s.classList.contains("is-landscape")) landscape++; else portrait++; });
      var total = portrait + landscape;
      $("#page-summary").textContent = total ? "모두 " + total + "쪽" + (portrait && landscape ? " · 세로 " + portrait + "쪽 · 가로 " + landscape + "쪽" : landscape ? " · 가로" : " · 세로") : "인쇄할 쪽이 없어요";
      btn.disabled = !total;
      box.setAttribute("aria-busy", "false");
    });
  }

  /* ───────── 단추·입력 ───────── */
  var ACTS = {
    preset: function (b) {
      var p = PRESETS.filter(function (x) { return x[0] === b.getAttribute("data-preset"); })[0];
      var keys = presetKeys(p);
      P.docs = sameSet(keys, P.docs) ? [] : keys;
      renderControls(); schedule();
    },
    "week-prev": function () { P.week = D.addDays(P.week, -7); renderControls(); schedule(); },
    "week-next": function () { P.week = D.addDays(P.week, 7); renderControls(); schedule(); }
  };

  U.boot("print", function () {
    $("#hero-org").textContent = U.orgName();
    readUrl();
    renderControls();
    renderPreview();

    $("#controls").addEventListener("change", function (e) {
      var t = e.target;
      if (t.hasAttribute("data-doc")) {
        var k = t.getAttribute("data-doc");
        // 등록 순서대로 두어요 (식단 → 입고 → 운영일지)
        var keep = P.docs.filter(function (x) { return x !== k; });
        if (t.checked) keep.push(k);
        P.docs = F.list().map(function (d) { return d.key; }).filter(function (x) { return keep.indexOf(x) >= 0; });
        renderControls();
        var again = document.getElementById("doc-" + k); if (again) again.focus();
      } else if (t.hasAttribute("data-ps")) {
        var key = t.getAttribute("data-ps");
        P.programs = P.programs.filter(function (x) { return x !== key; });
        if (t.checked) P.programs.push(key);          // 새로 고른 사업은 뒤에 붙어요
        renderControls();
        var b = document.getElementById("c-ps-" + key); if (b) b.focus();
      } else if (t.hasAttribute("data-c")) {
        var c = t.getAttribute("data-c"), v = t.value;
        if (c === "week") { if (!D.isDate(v)) return; P.week = D.weekStart(v); renderControls(); var w = $("#c-week"); if (w) w.focus(); }
        else if (c === "date" || c === "from" || c === "to") {
          if (!D.isDate(v)) return;
          P[c] = v;
          if (P.to < P.from) { if (c === "from") P.to = v; else P.from = v; renderControls(); var f = $("#c-" + c); if (f) f.focus(); }
        } else P[c] = v;
      } else return;
      schedule();
    });
    document.addEventListener("click", function (e) {
      var el = e.target.closest && e.target.closest("[data-act]");
      if (!el || el.disabled) return;
      var fn = ACTS[el.getAttribute("data-act")];
      if (fn) { e.preventDefault(); fn(el); }
    });
    $("#btn-print").addEventListener("click", function () {
      // 사진이 다 그려진 뒤에 인쇄 창을 열어요
      var imgs = Array.prototype.slice.call(document.querySelectorAll("#sheets img"));
      Promise.all(imgs.map(function (img) {
        return img.complete ? null : new Promise(function (res) { img.onload = img.onerror = res; });
      })).then(function () { global.print(); });
    });
  });
})(window);
