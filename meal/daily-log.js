/* meal/daily-log.js — 사업별 운영일지 (daily-log.html)
 *
 *   daily-log.html?program=dining&date=2026-10-15            일지 쓰기 (양식은 기관 설정 → 운영일지 → 사업별 양식)
 *   daily-log.html?tab=hygiene | meeting | survey | staff    위생교육 · 운영회의 · 만족도 조사 · 인력·교육
 *
 * 계산은 meal/log-calc.js (MealLog), 저장은 MealStore 로 해요. 사업은 켜 둔 사업만 나와요.
 * 일지 양식: free 무료 경로식당형 · paid 실비 경로식당형 · sidedish 밑반찬 배달형 · basic 기본형
 */
(function (global) {
  "use strict";

  var U = global.MealUI, S = global.MealStore, ML = global.MealLog, D = U.date, h = U.h;
  var TABS = [["log", "일지 쓰기"], ["hygiene", "위생교육"], ["meeting", "운영회의"], ["survey", "만족도 조사"], ["staff", "인력·교육"]];
  var EVENT_TITLE = { hygiene: "조리실 위생교육", meeting: "급식 운영회의", survey: "만족도·기호도 조사" };
  var SRC_TEXT = { prev: "직전 일지에서 불러옴", preset: "요일 설정에서 불러옴", settings: "기관 설정에서 불러옴" };
  var CLEAN = "바뀐 내용이 없어요", DIRTY = "저장하지 않은 내용이 있어요";
  var ACTS = {};
  var L = { program: "", date: "", tab: "log", draft: null, dirty: false, ev: null, year: "", edu: null };

  /* ───────── 작은 도구 ───────── */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function chip(cls, text) { return "<span class='chip " + cls + "'>" + h(text) + "</span>"; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function int(v) { var n = Math.round(Number(v)); return isFinite(n) && n > 0 ? n : 0; }
  function hm(stamp) { return String(stamp || "").slice(11, 16); }
  function both(v) { return U.num(v.times) + "회 · " + U.num(v.people) + "명"; }
  function link(href) { return U.orgQuery(href); }
  function setSaveState(t) { var el = $("#save-state"); if (el) el.textContent = t; }
  function markDirty() { L.dirty = true; setSaveState(DIRTY); }
  function textarea(id, label, value, opts) {
    var o = opts || {};
    return "<label class='field" + (o.wide ? " span-all" : "") + "' for='" + id + "'>" + h(label) +
      "<textarea class='input textarea' id='" + id + "' " + (o.attr || "") + (o.placeholder ? " placeholder='" + h(o.placeholder) + "'" : "") + " rows='" + (o.rows || 3) + "'>" + h(value) + "</textarea></label>";
  }
  function srcChip(key) {
    var s = L.draft && L.draft.sources[key];
    if (!s) return "";
    return chip("chip-none", SRC_TEXT[s] + (s === "prev" && L.draft.prevDate ? " (" + D.slash(L.draft.prevDate) + ")" : ""));
  }
  // 저장하지 않은 내용이 있으면 한 번 더 눌러야 옮겨 가요
  function canLeave() {
    if (!L.dirty) return true;
    return U.armed("leave", "저장하지 않은 내용이 있어요. 그래도 옮기려면 한 번 더 눌러 주세요.");
  }

  /* ───────── 이동 ───────── */
  function go(params) {
    if (!canLeave()) return false;
    if (params.program !== undefined) L.program = params.program;
    if (params.date !== undefined) L.date = params.date;
    if (params.tab !== undefined) L.tab = params.tab;
    L.dirty = false; L.ev = null; L.edu = null;
    U.setQuery({ program: L.program, date: L.date, tab: L.tab === "log" ? "" : L.tab });
    load(); render();
    return true;
  }
  function load() {
    L.draft = L.program ? ML.draft(L.program, L.date) : null;
    L.year = L.year || L.date.slice(0, 4);
  }

  /* ───────── 첫 화면 띠 단추 (화면마다 빨간 단추 하나) ───────── */
  function renderHero() {
    var label = { log: "일지 저장", staff: "교육 기록 저장" }[L.tab] || "기록 저장";
    var act = { log: "save-log", staff: "save-edu" }[L.tab] || "save-event";
    var off = L.tab === "log" && !L.program;
    $("#hero-actions").innerHTML = "<p class='save-state' id='save-state' aria-live='polite'>" + (L.dirty ? DIRTY : CLEAN) + "</p>" +
      "<button type='button' class='btn btn-primary' data-act='" + act + "'" + (off ? " disabled" : "") + ">" + U.icon("check", 20) + h(label) + "</button>";
  }

  /* ───────── 그리기 ───────── */
  function render() {
    renderHero();
    var main = $("#main");
    main.innerHTML = "<div class='sub-tabs' role='tablist' aria-label='운영일지 메뉴'>" + TABS.map(function (t) {
      var on = t[0] === L.tab;
      return "<button type='button' class='sub-tab' role='tab' id='tab-" + t[0] + "' aria-controls='panel' aria-selected='" + on + "' tabindex='" + (on ? 0 : -1) + "' data-act='tab' data-tab='" + t[0] + "'>" + h(t[1]) + "</button>";
    }).join("") + "</div>" +
      "<section class='stack' id='panel' role='tabpanel' aria-labelledby='tab-" + L.tab + "'></section>";
    var panel = $("#panel");
    if (L.tab === "log") renderLog(panel);
    else if (L.tab === "staff") renderStaff(panel);
    else renderEvents(panel, L.tab);
  }

  /* ===== 일지 쓰기 ===== */
  function renderLog(panel) {
    panel.innerHTML = "<div class='card controls-card'><div id='ptabs'></div><div class='controls-row' id='log-controls'></div></div><div id='log-body' class='log-grid'></div>";
    U.programTabs($("#ptabs"), L.program, function (k) { if (k !== L.program) go({ program: k }); }, "사업");
    if (!L.program) { $("#log-controls").remove(); return; }
    var p = U.program(L.program), d = L.draft, saved = !d.isNew;
    var status = saved ? chip("chip-ok", "저장함 · " + D.slash(L.date) + " " + hm(d.log.savedAt)) :
      L.date <= U.today() ? chip("chip-warn", "아직 안 썼어요") : chip("chip-none", "쓰기 전");
    $("#log-controls").innerHTML =
      "<div class='date-nav' role='group' aria-label='날짜 고르기'>" +
        "<button type='button' class='icon-btn' data-act='day-prev' aria-label='전 운영일'>" + U.icon("left") + "</button>" +
        "<label class='visually-hidden' for='log-date'>일지 날짜</label><input class='input' type='date' id='log-date' value='" + h(L.date) + "'>" +
        "<button type='button' class='icon-btn' data-act='day-next' aria-label='다음 운영일'>" + U.icon("right") + "</button>" +
        "<button type='button' class='btn btn-line btn-sm' data-act='day-today'>오늘</button>" +
        "<p class='date-nav-label'>" + h(D.full(L.date)) + "</p>" +
      "</div>" +
      "<div class='row'>" + status + (ML.isOpDay(L.program, L.date) ? "" : chip("chip-warn", "운영 요일이 아니에요")) +
        chip("chip-none", { free: "무료 경로식당형", paid: "실비 경로식당형", sidedish: "밑반찬 배달형", basic: "기본형" }[d.template] + " 일지") +
        "<a class='btn btn-line btn-sm' href='" + h(link("print.html?doc=daily-log&program=" + encodeURIComponent(L.program) + "&from=" + L.date + "&to=" + L.date)) + "'>" + U.icon("print", 20) + "일지 인쇄</a>" +
      "</div>";
    var body = $("#log-body"), t = d.template;
    body.innerHTML =
      "<div class='card span-all' id='stat-card'>" + (t === "paid" ? paidStatHtml() : statHtml()) + "</div>" +
      "<div class='card' id='menu-card'>" + menuHtml() + "</div>" +
      "<div class='card' id='staff-card'>" + staffHtml() + "</div>" +
      "<div class='card span-all' id='photo-card'>" + photoHeadHtml() + "<div id='log-picker'></div><ul class='photo-grid' id='log-photos'></ul></div>" +
      (t === "sidedish" ? "<div class='card span-all' id='pair-card'>" + pairsHtml() + "</div>" : "") +
      (t === "paid" ? "<div class='card span-all'>" + eventsSummaryHtml() + "</div><div class='card span-all'>" + manpowerHtml() + "</div>" : "") +
      "<div class='card span-all' id='note-card'>" + notesHtml() + "</div>";
    U.photoPicker($("#log-picker"), { title: "사진을 여기로 끌어다 놓아요", help: "급식·배달 모습을 올려요. 일지를 인쇄하면 3장까지 들어가요.", imagesOnly: true, onFiles: addPhotos });
    renderPhotos();
    refreshStat();
  }

  // 무료·밑반찬·기본형: 수혜자 현황 (횟수·명 × 목표·일계·월계·누계)
  function statHtml() {
    var lg = L.draft.log, side = L.draft.template === "sidedish";
    return "<div class='card-head'><div><h2 class='card-title'>급식 현황</h2><p class='help'>식수를 적으면 이날을 1회로 세서 월계·누계·달성률을 바로 계산해요.</p></div><div class='row' id='rate-chips'></div></div>" +
      "<div class='stat-top'>" +
        "<label class='field big-field' for='f-count'>오늘 식수 (일계)<span class='unit'><input class='input' type='number' min='0' step='1' inputmode='numeric' id='f-count' data-f='count' value='" + h(lg.count) + "'><span>명</span></span></label>" +
        (side ? "<label class='field big-field' for='f-vol'>봉사자 활동 인원<span class='unit'><input class='input' type='number' min='0' step='1' inputmode='numeric' id='f-vol' data-f='volunteers' value='" + h(lg.volunteers) + "'><span>명</span></span></label>" : "") +
      "</div>" +
      "<div class='table-wrap'><table class='data-table stat-table'><thead><tr><th scope='col'>구분</th><th scope='col' class='num'>목표</th><th scope='col' class='num'>일계</th><th scope='col' class='num'>월계</th><th scope='col' class='num'>누계</th><th scope='col' class='num'>달성률</th></tr></thead><tbody id='stat-rows'></tbody></table></div>" +
      (side ? "<h3 class='card-title sub-title'>봉사자 활동</h3><div class='table-wrap'><table class='data-table stat-table'><thead><tr><th scope='col'>구분</th><th scope='col' class='num'>일계</th><th scope='col' class='num'>월계</th><th scope='col' class='num'>누계</th></tr></thead><tbody id='vol-rows'></tbody></table></div>" : "");
  }
  // 식수를 고치는 동안에도 월계·누계를 바로 보여 줘요 (저장한 값 대신 고친 값으로 바꿔 셈)
  function adjust(stat, savedV, nowV) {
    var dt = nowV.times - savedV.times, dp = nowV.people - savedV.people;
    return {
      day: nowV,
      month: { times: stat.month.times + dt, people: stat.month.people + dp },
      total: { times: stat.total.times + dt, people: stat.total.people + dp }
    };
  }
  function refreshStat() {
    var lg = L.draft.log, saved = S.getLog(L.program, L.date) || {};
    if (L.draft.template === "paid") return refreshPaid();
    var st = ML.dayStat(L.program, L.date), c = int(lg.count);
    var a = adjust(st, { times: int(saved.count) > 0 ? 1 : 0, people: int(saved.count) }, { times: c > 0 ? 1 : 0, people: c });
    var rt = { times: U.pct(a.total.times, st.target.count), people: U.pct(a.total.people, st.target.people) };
    var rc = function (r) { var x = ML.rateChip(r, st.pace); return chip(x.cls, x.text); };
    $("#stat-rows").innerHTML =
      "<tr><th scope='row'>횟수</th><td class='num'>" + U.num(st.target.count) + "회</td><td class='num'>" + a.day.times + "회</td><td class='num'>" + U.num(a.month.times) + "회</td><td class='num'>" + U.num(a.total.times) + "회</td><td class='num'>" + rt.times + "%</td></tr>" +
      "<tr><th scope='row'>인원</th><td class='num'>" + U.num(st.target.people) + "명</td><td class='num'>" + U.num(a.day.people) + "명</td><td class='num'>" + U.num(a.month.people) + "명</td><td class='num'>" + U.num(a.total.people) + "명</td><td class='num'>" + rt.people + "%</td></tr>";
    $("#rate-chips").innerHTML = (st.target.people ? rc(rt.people) : chip("chip-none", "연간 목표 없음"));
    if ($("#vol-rows")) {
      var vs = ML.volunteerStat(L.program, L.date), v = int(lg.volunteers), sv = int(saved.volunteers);
      var va = adjust(vs, { times: sv > 0 ? 1 : 0, people: sv }, { times: v > 0 ? 1 : 0, people: v });
      $("#vol-rows").innerHTML =
        "<tr><th scope='row'>횟수</th><td class='num'>" + va.day.times + "회</td><td class='num'>" + U.num(va.month.times) + "회</td><td class='num'>" + U.num(va.total.times) + "회</td></tr>" +
        "<tr><th scope='row'>인원</th><td class='num'>" + U.num(va.day.people) + "명</td><td class='num'>" + U.num(va.month.people) + "명</td><td class='num'>" + U.num(va.total.people) + "명</td></tr>";
    }
  }

  // 실비: 이용 구분별 식수 × 단가 = 수입금액
  function paidStatHtml() {
    var groups = U.paidGroups(), lg = L.draft.log;
    if (!groups.length) return "<div class='card-head'><h2 class='card-title'>급식 인원</h2></div><p class='help'>기관 설정 → 운영일지 → 실비 이용 구분·단가에 구분을 넣어 주세요.</p>" +
      "<a class='btn btn-line' href='" + h(link("settings.html")) + "'>기관 설정 열기</a>";
    return "<div class='card-head'><div><h2 class='card-title'>급식 인원 · 수입금액</h2><p class='help'>구분별 식수를 적으면 수입금액(식수 × 1식 단가)과 월계·누계·달성률을 바로 계산해요.</p></div>" +
      "<div class='revenue'><span class='label'>오늘 총 수입</span><strong class='num-big revenue-num' id='rev-total'>0원</strong></div></div>" +
      "<div class='table-wrap'><table class='data-table paid-table'><thead><tr><th scope='col'>구분</th><th scope='col' class='num'>1식 단가</th><th scope='col'>오늘 식수</th><th scope='col' class='num'>월계</th><th scope='col' class='num'>누계</th><th scope='col' class='num'>연간 목표</th><th scope='col' class='num'>달성률</th><th scope='col' class='num'>오늘 수입</th></tr></thead><tbody>" +
      groups.map(function (g, i) {
        return "<tr><th scope='row'>" + h(g.name) + "</th><td class='num'>" + U.num(g.price) + "원</td>" +
          "<td><span class='unit'><label class='visually-hidden' for='g-" + i + "'>" + h(g.name) + " 오늘 식수</label><input class='input' type='number' min='0' step='1' inputmode='numeric' id='g-" + i + "' data-g='" + h(g.name) + "' value='" + h(lg.groups ? lg.groups[g.name] : "") + "'><span>명</span></span></td>" +
          "<td class='num' data-cell='m-" + i + "'></td><td class='num' data-cell='t-" + i + "'></td><td class='num'>" + U.num(g.people) + "명</td><td class='num' data-cell='r-" + i + "'></td><td class='num' data-cell='v-" + i + "'></td></tr>";
      }).join("") +
      "<tr class='sum-row'><th scope='row'>계</th><td></td><td class='num' data-cell='d-all'></td><td class='num' data-cell='m-all'></td><td class='num' data-cell='t-all'></td><td class='num' data-cell='g-all'></td><td class='num' data-cell='r-all'></td><td class='num' data-cell='v-all'></td></tr>" +
      "</tbody></table></div><p class='help' id='paid-times'></p>";
  }
  function refreshPaid() {
    var groups = U.paidGroups();
    if (!groups.length) return;
    var st = ML.paidStat(L.program, L.date), lg = L.draft.log, saved = S.getLog(L.program, L.date) || {}, sg = saved.groups || {};
    var cell = function (k, v) { var el = $("[data-cell='" + k + "']"); if (el) el.textContent = v; };
    var sumNow = 0, revNow = 0, sumSaved = 0, mAll = st.all.month.people, tAll = st.all.total.people;
    st.rows.forEach(function (r, i) {
      var now = int(lg.groups && lg.groups[r.name]), was = int(sg[r.name]), dp = now - was;
      sumNow += now; sumSaved += was; revNow += now * r.price;
      var tot = r.total.people + dp;
      cell("m-" + i, U.num(r.month.people + dp) + "명");
      cell("t-" + i, U.num(tot) + "명");
      cell("r-" + i, U.pct(tot, r.target.people) + "%");
      cell("v-" + i, U.num(now * r.price) + "원");
    });
    var dAll = sumNow - sumSaved, servedNow = sumNow > 0 ? 1 : 0, servedWas = int(saved.count) > 0 ? 1 : 0;
    cell("d-all", U.num(sumNow) + "명");
    cell("m-all", U.num(mAll + dAll) + "명");
    cell("t-all", U.num(tAll + dAll) + "명");
    cell("g-all", U.num(st.all.target.people) + "명");
    cell("r-all", U.pct(tAll + dAll, st.all.target.people) + "%");
    cell("v-all", U.num(revNow) + "원");
    $("#rev-total").textContent = U.num(revNow) + "원";
    var times = st.all.total.times + servedNow - servedWas;
    $("#paid-times").textContent = "급식 횟수: 이번 달 " + U.num(st.all.month.times + servedNow - servedWas) + "회 · 누계 " + U.num(times) + "회 / 연간 목표 " + U.num(st.all.target.count) + "회 (" + U.pct(times, st.all.target.count) + "%)";
  }

  function menuHtml() {
    var m = ML.menuFor(L.program, L.date), side = L.draft.template === "sidedish";
    var pills = function (list) { return "<ul class='menu-pills'>" + list.map(function (x) { return "<li>" + h(x) + "</li>"; }).join("") + "</ul>"; };
    var edit = "<a class='btn btn-line btn-sm' href='" + h(link("meals.html?program=" + encodeURIComponent(L.program) + "&week=" + D.weekStart(L.date))) + "'>" + U.icon("edit", 20) + "식단 고치기</a>";
    var html = "<div class='card-head'><div><h2 class='card-title'>금일 메뉴</h2><p class='help'>식단 작성에서 적은 " + h(m.mealName) + " 식단을 불러왔어요.</p></div>" + edit + "</div>";
    if (!m.items.length && !(m.winter && m.winter.length)) html += "<p>" + chip("chip-warn", "식단이 없어요") + " <span class='help'>식단 작성에서 이날 식단을 먼저 적어 주세요.</span></p>";
    else {
      html += "<p class='label'>" + (side ? "밑반찬" : m.sub ? "조리식" : "메뉴") + (m.kcal ? " · " + U.num(m.kcal) + "kcal" : "") + "</p>" + pills(m.items);
      if (m.winter.length) html += "<p class='label'>동절기 특식</p>" + pills(m.winter);
    }
    if (m.sub) html += "<p class='label'>대체식</p>" + (m.sub.length ? pills(m.sub) : "<p class='help'>대체식 식단이 없어요.</p>");
    return html;
  }

  function staffHtml() {
    var lg = L.draft.log, t = L.draft.template;
    var field = function (id, key, label, ph) {
      return "<div class='field-line'><label class='field' for='" + id + "'><span class='row'>" + h(label) + srcChip(key) + "</span>" +
        "<input class='input' type='text' id='" + id + "' data-f='" + key + "' value='" + h(lg[key]) + "' placeholder='" + h(ph) + "'></label></div>";
    };
    return "<div class='card-head'><div><h2 class='card-title'>수행 인력</h2><p class='help'>새 일지는 직전 일지의 인력을 먼저 불러와요." + (t === "sidedish" ? " 포장 인력은 요일·주차 설정을 먼저 봐요." : "") + "</p></div></div>" +
      "<div class='stack'>" +
      field("f-cook", "staffCook", "조리", "예) 고○○, 송○○") +
      field("f-serve", "staffServe", t === "sidedish" ? "배달" : "배식", t === "sidedish" ? "예) 김○○, 박○○ 외" : "예) 자원봉사자 김○○") +
      (t === "sidedish" ? field("f-pack", "staffPack", "포장", "예) 김○○, 박○○") : "") +
      "</div>";
  }

  function photoHeadHtml() {
    var side = L.draft.template === "sidedish";
    return "<div class='card-head'><div><h2 class='card-title'>" + (side ? "밑반찬 사진" : "급식 사진") + "</h2><p class='help'>사진은 올리자마자 저장돼요.</p></div><span id='photo-count'></span></div>";
  }
  function renderPhotos() {
    var list = S.photos({ kind: "log", program: L.program, date: L.date }), box = $("#log-photos");
    if (!box) return;
    $("#photo-count").innerHTML = chip(list.length ? "chip-ok" : "chip-none", "사진 " + list.length + "장");
    box.innerHTML = list.map(function (p, i) {
      return "<li class='photo-item'><img id='ph-" + h(p.id) + "' alt='" + h((p.note || "급식 사진") + " " + (i + 1)) + "'>" +
        "<div class='row'><span class='help'>" + h(hm(p.at)) + " 올림</span>" +
        "<button type='button' class='icon-btn' data-act='photo-del' data-id='" + h(p.id) + "' aria-label='" + (i + 1) + "번째 사진 지우기'>" + U.icon("trash", 20) + "</button></div></li>";
    }).join("");
    list.forEach(function (p) { S.photoUrl(p.id).then(function (u) { var img = document.getElementById("ph-" + p.id); if (img && u) img.src = u; }); });
  }
  function addPhotos(files) {
    var prog = L.program, date = L.date, done = 0, fail = 0;
    var chain = Promise.resolve();
    files.forEach(function (f) {
      chain = chain.then(function () {
        return U.resizeImage(f).then(function (r) {
          return S.addPhoto(r.blob, { kind: "log", program: prog, date: date, name: f.name, width: r.width, height: r.height, note: "" });
        }).then(function () { done++; }, function () { fail++; });
      });
    });
    chain.then(function () {
      renderPhotos();
      U.toast(fail ? "사진 " + done + "장을 올렸어요. " + fail + "장은 올리지 못했어요 (JPG·PNG로 바꿔 주세요)." : "사진 " + done + "장을 올렸어요.");
    });
  }

  // 밑반찬 배달 현황 매칭표 + 직접 수령
  function pairsHtml() {
    var lg = L.draft.log, rows = lg.pairs || [];
    return "<div class='card-head'><div><h2 class='card-title'>배달 현황 (대체식 포함)</h2><p class='help'>배달 인원과 서비스 이용자를 짝지어 적어요. 표 제목은 기관 설정 → 운영일지에서 바꿔요. 새 일지는 직전 일지의 표를 불러와요.</p></div><span class='row'>" + srcChip("pairs") + "</span></div>" +
      "<div class='table-wrap'><table class='data-table pair-table'><thead><tr><th scope='col'>번호</th><th scope='col'>" + h(U.deliveryTeamName()) + "</th><th scope='col'>서비스 이용자</th><th scope='col'><span class='visually-hidden'>빼기</span></th></tr></thead><tbody>" +
      (rows.length ? rows.map(function (r, i) {
        return "<tr><td>" + (i + 1) + "</td>" +
          "<td><label class='visually-hidden' for='pv-" + i + "'>" + (i + 1) + "번 배달 인원</label><input class='input' id='pv-" + i + "' data-pair='" + i + "' data-pf='volunteers' value='" + h(r.volunteers) + "'></td>" +
          "<td><label class='visually-hidden' for='pu-" + i + "'>" + (i + 1) + "번 서비스 이용자</label><input class='input' id='pu-" + i + "' data-pair='" + i + "' data-pf='users' value='" + h(r.users) + "'></td>" +
          "<td><button type='button' class='icon-btn' data-act='pair-del' data-i='" + i + "' aria-label='" + (i + 1) + "번 줄 빼기'>" + U.icon("x", 20) + "</button></td></tr>";
      }).join("") : "<tr><td colspan='4' class='empty'>아직 없어요. ‘줄 추가’를 눌러 주세요.</td></tr>") +
      "</tbody></table></div><div class='row'><button type='button' class='btn btn-line' data-act='pair-add'>" + U.icon("plus", 20) + "줄 추가</button></div>" +
      "<label class='field' for='f-pickup'><span class='row'>직접 수령 어르신" + srcChip("pickup") + "</span>" +
      "<textarea class='input textarea' id='f-pickup' data-f='pickup' rows='2' placeholder='예) 김○○, 이○○'>" + h(lg.pickup) + "</textarea></label>";
  }

  // 실비: 위생교육·운영회의·만족도 조사 실적
  function eventsSummaryHtml() {
    return "<div class='card-head'><div><h2 class='card-title'>위생교육 · 운영회의 · 만족도 조사</h2><p class='help'>각 탭에 적은 기록이 이날 일계와 월계·누계에 자동으로 들어가요.</p></div></div>" +
      "<div class='table-wrap'><table class='data-table'><thead><tr><th scope='col'>구분</th><th scope='col' class='num'>목표</th><th scope='col' class='num'>일계</th><th scope='col' class='num'>월계</th><th scope='col' class='num'>누계</th><th scope='col'>이날 기록</th></tr></thead><tbody>" +
      ML.EVENTS.map(function (e) {
        var st = ML.eventStat(e[0], L.date);
        return "<tr><th scope='row'>" + h(st.name) + "</th><td class='num'>" + both({ times: st.target.count, people: st.target.people }) + "</td><td class='num'>" + both(st.day) + "</td><td class='num'>" + both(st.month) + "</td><td class='num'>" + both(st.total) + "</td>" +
          "<td>" + (st.today.length ? st.today.map(function (x) { return h(x.title); }).join(", ") : "<button type='button' class='link-btn' data-act='tab' data-tab='" + e[0] + "'>기록하러 가기</button>") + "</td></tr>";
      }).join("") + "</tbody></table></div>";
  }
  // 실비: 인력관리 (교육 이수 + 보건증)
  function manpowerHtml() {
    var rows = ML.staffRows(L.date.slice(0, 4), L.date), en = ML.eduNames();
    var edu = function (on, e) { return on ? "<td>" + h(e.date ? D.dot(e.date) : "-") + "</td><td class='num'>" + h(e.hours ? e.hours + "시간" : "-") + "</td><td>" + h(e.place || "-") + "</td>" : "<td colspan='3'>" + chip("chip-none", "해당 없음") + "</td>"; };
    return "<div class='card-head'><div><h2 class='card-title'>인력관리</h2><p class='help'>조리 인력은 기관 설정에서, 교육 이수는 ‘인력·교육’ 탭에서, 보건증은 위생관리 → 보건증 기록에서 적어요.</p></div>" +
      "<button type='button' class='btn btn-line btn-sm' data-act='tab' data-tab='staff'>교육 기록 고치기</button></div>" +
      (rows.length ? "<div class='table-wrap'><table class='data-table'><thead><tr><th scope='col' rowspan='2'>이름</th><th scope='colgroup' colspan='3'>" + h(en.A) + "</th><th scope='colgroup' colspan='3'>" + h(en.B) + "</th><th scope='col' rowspan='2'>보건증 검진일</th><th scope='col' rowspan='2'>재검진</th></tr>" +
        "<tr><th scope='col'>교육일</th><th scope='col'>이수 시간</th><th scope='col'>교육 기관</th><th scope='col'>교육일</th><th scope='col'>이수 시간</th><th scope='col'>교육 기관</th></tr></thead><tbody>" +
        rows.map(function (r) {
          return "<tr><th scope='row'>" + h(r.name) + " <span class='help'>" + h(r.role) + "</span></th>" + edu(r.eduA, r.A) + edu(r.eduB, r.B) +
            "<td>" + h(r.healthDate ? D.dot(r.healthDate) : "-") + "</td><td>" + chip(r.health.cls, r.health.text) + "</td></tr>";
        }).join("") + "</tbody></table></div>" :
        "<p class='help'>조리 인력이 없어요. 기관 설정 → 운영일지 → 조리 인력·교육에 넣어 주세요.</p>");
  }

  function notesHtml() {
    var lg = L.draft.log, t = L.draft.template, f = function (key, label, ph, rows, wide) {
      return textarea("f-" + key, label, lg[key], { attr: "data-f='" + key + "'", placeholder: ph, rows: rows, wide: wide });
    };
    var inner = t === "paid" ? f("changes", "비고", "", 2) + f("etc", "기타사항", "", 3) :
      t === "sidedish" ? f("monitoring", "모니터링 (미수령 사유)", "<대체식 미수령 명단 및 조치사항>", 3, true) :
      t === "free" ? f("changes", "변동사항", "예) 이번 달 신규·종결 이용자, 대체식 제공 요일", 4, true) + f("opinion", "담당자 의견", "", 2) + f("donation", "후원품", "", 2) + f("monitoring", "모니터링", "<대체식 미수령 명단 및 조치사항>", 3, true) :
      f("changes", "변동사항", "", 3, true) + f("opinion", "담당자 의견", "", 2) + f("monitoring", "모니터링", "", 2);
    return "<div class='card-head'><div><h2 class='card-title'>기록</h2>" + (L.draft.sources.changes ? "<p class='row help'>" + srcChip("changes") + " 변동사항은 직전 일지에서 이어 써요.</p>" : "") + "</div></div>" +
      "<div class='form-grid'>" + inner + "</div>";
  }

  // 일지 저장
  ACTS["save-log"] = function (btn) {
    if (!L.program) return;
    var lg = clone(L.draft.log), t = L.draft.template;
    if (t === "paid") {
      var g = {}, sum = 0;
      U.paidGroups().forEach(function (x) { g[x.name] = int(lg.groups && lg.groups[x.name]); sum += g[x.name]; });
      lg.groups = g; lg.count = sum;
    } else lg.count = int(lg.count);
    if (t === "sidedish") {
      lg.volunteers = int(lg.volunteers);
      lg.pairs = (lg.pairs || []).filter(function (r) { return String(r.volunteers || "").trim() || String(r.users || "").trim(); });
    }
    lg.photoIds = S.photos({ kind: "log", program: L.program, date: L.date }).map(function (p) { return p.id; });
    lg.template = t;
    btn.disabled = true;
    S.setLog(L.program, L.date, lg).then(function () {
      L.dirty = false; load(); render();
      U.toast(U.programName(L.program) + " " + D.md(L.date) + " 일지를 저장했어요");
    }, function (e) { btn.disabled = false; U.toast(e.message || "저장하지 못했어요"); });
  };

  /* ===== 위생교육 · 운영회의 · 만족도 조사 ===== */
  function blankEvent(kind) { return { id: "", kind: kind, date: L.date, title: EVENT_TITLE[kind], people: "", score: "", summary: "" }; }
  function renderEvents(panel, kind) {
    if (!L.ev || L.ev.kind !== kind) L.ev = blankEvent(kind);
    var st = ML.eventStat(kind, L.date), from = U.fyStart(L.date), list = S.events(kind, from, D.addDays(D.addMonths(from, 12), -1)).reverse();
    var survey = kind === "survey", e = L.ev, x = ML.rateChip(st.rate.times, st.pace);
    panel.innerHTML =
      "<div class='card'><div class='card-head'><div><h2 class='card-title'>" + h(st.name) + " 실적 (" + h(from.slice(0, 4)) + " 회계연도)</h2>" +
        "<p class='help'>적은 기록은 그날 실비 경로식당형 일지의 일계·월계·누계에 자동으로 들어가요. 목표는 기관 설정 → 운영일지에서 바꿔요.</p></div>" + chip(x.cls, x.text) + "</div>" +
        "<dl class='kpis'>" +
          "<div><dt class='label'>연간 목표</dt><dd>" + both({ times: st.target.count, people: st.target.people }) + "</dd></div>" +
          "<div><dt class='label'>이번 달</dt><dd>" + both(st.month) + "</dd></div>" +
          "<div><dt class='label'>누계</dt><dd>" + both(st.total) + "</dd></div>" +
          (survey ? "<div><dt class='label'>평균 만족도</dt><dd>" + (st.score === null ? "-" : st.score + "%") + "</dd></div>" : "") +
        "</dl></div>" +
      "<div class='split'>" +
        "<div class='card table-card'><h2 class='card-title pad'>기록 " + list.length + "건</h2>" +
          (list.length ? "<div class='table-wrap'><table class='data-table'><thead><tr><th scope='col'>날짜</th><th scope='col'>제목</th><th scope='col' class='num'>인원</th>" + (survey ? "<th scope='col' class='num'>만족도</th>" : "") + "<th scope='col'>내용</th><th scope='col'><span class='visually-hidden'>고치기·지우기</span></th></tr></thead><tbody>" +
            list.map(function (r) {
              return "<tr" + (r.id === e.id ? " class='is-warn'" : "") + "><td>" + h(D.mdw(r.date)) + "</td><td>" + h(r.title) + "</td><td class='num'>" + U.num(r.people) + "명</td>" +
                (survey ? "<td class='num'>" + (r.score === null || r.score === "" || r.score === undefined ? "-" : h(r.score) + "%") + "</td>" : "") +
                "<td class='summary-cell'>" + h(r.summary) + "</td>" +
                "<td><span class='row nowrap'><button type='button' class='icon-btn' data-act='ev-edit' data-id='" + h(r.id) + "' aria-label='" + h(D.md(r.date) + " " + r.title) + " 고치기'>" + U.icon("edit", 20) + "</button>" +
                "<button type='button' class='icon-btn' data-act='ev-del' data-id='" + h(r.id) + "' aria-label='" + h(D.md(r.date) + " " + r.title) + " 지우기'>" + U.icon("trash", 20) + "</button></span></td></tr>";
            }).join("") + "</tbody></table></div>" : "<p class='empty'>아직 기록이 없어요.</p>") +
        "</div>" +
        "<form class='card stack' id='ev-form' novalidate><div class='card-head'><h2 class='card-title'>" + (e.id ? "기록 고치기" : "새 기록") + "</h2>" +
          (e.id ? "<button type='button' class='btn btn-line btn-sm' data-act='ev-new'>새로 쓰기</button>" : "") + "</div>" +
          "<label class='field' for='ev-date'>날짜<input class='input' type='date' id='ev-date' data-e='date' value='" + h(e.date) + "' required></label>" +
          "<label class='field' for='ev-title'>제목<input class='input' type='text' id='ev-title' data-e='title' value='" + h(e.title) + "'></label>" +
          "<label class='field' for='ev-people'>" + (survey ? "응답 인원" : "참석 인원") + "<span class='unit'><input class='input' type='number' min='0' step='1' inputmode='numeric' id='ev-people' data-e='people' value='" + h(e.people) + "'><span>명</span></span></label>" +
          (survey ? "<label class='field' for='ev-score'>만족도<span class='unit'><input class='input' type='number' min='0' max='100' step='0.1' inputmode='decimal' id='ev-score' data-e='score' value='" + h(e.score) + "'><span>%</span></span></label>" : "") +
          "<label class='field' for='ev-summary'>" + (survey ? "결과 요약 (선호·비선호 메뉴 등)" : "내용 요약") + "<textarea class='input textarea' id='ev-summary' data-e='summary' rows='4'>" + h(e.summary) + "</textarea></label>" +
          "<p class='form-error' id='ev-error' role='alert'></p>" +
        "</form>" +
      "</div>";
    $("#ev-form").addEventListener("submit", function (ev) { ev.preventDefault(); ACTS["save-event"]($("#hero-actions .btn-primary")); });
  }
  ACTS["save-event"] = function (btn) {
    var e = clone(L.ev), err = $("#ev-error");
    if (!D.isDate(e.date)) { err.textContent = "날짜를 골라 주세요."; $("#ev-date").focus(); return; }
    if (!String(e.title || "").trim()) { err.textContent = "제목을 적어 주세요."; $("#ev-title").focus(); return; }
    e.people = int(e.people);
    e.score = e.kind === "survey" && String(e.score).trim() !== "" && isFinite(Number(e.score)) ? Math.max(0, Math.min(100, Number(e.score))) : null;
    if (!e.id) delete e.id;
    if (btn) btn.disabled = true;
    S.putEvent(e).then(function () {
      L.dirty = false; L.ev = blankEvent(e.kind); render();
      U.toast(D.md(e.date) + " " + e.title + " 기록을 저장했어요");
    }, function (x) { if (btn) btn.disabled = false; U.toast(x.message || "저장하지 못했어요"); });
  };
  ACTS["ev-edit"] = function (b) {
    if (!canLeave()) return;
    var r = S.events().filter(function (x) { return x.id === b.getAttribute("data-id"); })[0];
    if (!r) return;
    L.ev = { id: r.id, kind: r.kind, date: r.date, title: r.title, people: r.people, score: r.score === null || r.score === undefined ? "" : r.score, summary: r.summary || "" };
    L.dirty = false; render(); $("#ev-title").focus();
  };
  ACTS["ev-new"] = function () { if (!canLeave()) return; L.ev = blankEvent(L.tab); L.dirty = false; render(); $("#ev-date").focus(); };
  ACTS["ev-del"] = function (b) {
    var id = b.getAttribute("data-id");
    if (!U.armed("ev-del-" + id, "기록을 지우려면 한 번 더 눌러 주세요.")) return;
    S.removeEvent(id).then(function () { if (L.ev && L.ev.id === id) { L.ev = null; L.dirty = false; } render(); U.toast("기록을 지웠어요"); });
  };

  /* ===== 인력·교육 ===== */
  function renderStaff(panel) {
    var year = L.year || L.date.slice(0, 4), en = ML.eduNames(), rows = ML.staffRows(year, L.date);
    if (!L.edu || L.edu.year !== year) L.edu = { year: year, data: clone(S.education(year)) };
    var y = Number(L.date.slice(0, 4)), years = [y + 1, y, y - 1, y - 2];
    var val = function (name, k, f) { var e = L.edu.data[name] && L.edu.data[name][k]; return e ? e[f] : ""; };
    var eduCells = function (r, k, on, label) {
      if (!on) return "<td colspan='3'>" + chip("chip-none", "해당 없음") + "</td>";
      var id = function (f) { return "e-" + k + "-" + f + "-" + r.i; };
      var lab = function (f, t) { return "<label class='visually-hidden' for='" + id(f) + "'>" + h(r.name + " " + label + " " + t) + "</label>"; };
      return "<td>" + lab("date", "교육일") + "<input class='input' type='date' id='" + id("date") + "' data-edu='" + h(r.name) + "' data-k='" + k + "' data-ef='date' value='" + h(val(r.name, k, "date")) + "'></td>" +
        "<td><span class='unit'>" + lab("hours", "이수 시간") + "<input class='input hours' type='number' min='0' step='0.5' id='" + id("hours") + "' data-edu='" + h(r.name) + "' data-k='" + k + "' data-ef='hours' value='" + h(val(r.name, k, "hours")) + "'><span>시간</span></span></td>" +
        "<td>" + lab("place", "교육 기관") + "<input class='input' type='text' id='" + id("place") + "' data-edu='" + h(r.name) + "' data-k='" + k + "' data-ef='place' value='" + h(val(r.name, k, "place")) + "'></td>";
    };
    var alerts = rows.filter(function (r) { return r.health.level === "warn" || r.health.level === "danger"; });
    panel.innerHTML =
      (alerts.length ? "<div class='card-yellow card alert-card' role='status'><p class='label'>" + U.icon("alert", 20) + " 보건증 재검진</p><p class='display-m'>재검진할 사람이 " + alerts.length + "명 있어요</p>" +
        "<p>" + alerts.map(function (r) { return h(r.name) + " " + h(r.role) + " (" + h(r.health.text) + ")"; }).join(", ") + "</p></div>" : "") +
      "<div class='card table-card'><div class='card-head'><div><h2 class='card-title'>조리 인력 교육 이수 · 보건증</h2>" +
        "<p class='help'>보건증은 위생관리 → 보건증 기록에서 읽어요. 유효기간이 30일 남으면 재검진 알림이 떠요. 이름·직책·교육 대상은 기관 설정에서 바꿔요.</p></div>" +
        "<div class='row'><label class='field year-field' for='edu-year'>교육 연도<select class='input' id='edu-year'>" + years.map(function (x) { return "<option value='" + x + "'" + (String(x) === year ? " selected" : "") + ">" + x + "년</option>"; }).join("") + "</select></label>" +
        "<a class='btn btn-line btn-sm' href='" + h(link("hygiene.html") + "#health") + "'>보건증 기록</a>" +
        "<a class='btn btn-line btn-sm' href='" + h(link("settings.html")) + "'>" + U.icon("gear", 20) + "기관 설정</a></div></div>" +
        (rows.length ? "<div class='table-wrap'><table class='data-table edu-table'><thead><tr><th scope='col' rowspan='2'>이름</th><th scope='col' rowspan='2'>보건증 검진일</th><th scope='col' rowspan='2'>재검진</th><th scope='colgroup' colspan='3'>" + h(en.A) + "</th><th scope='colgroup' colspan='3'>" + h(en.B) + "</th></tr>" +
          "<tr><th scope='col'>교육일</th><th scope='col'>이수 시간</th><th scope='col'>교육 기관</th><th scope='col'>교육일</th><th scope='col'>이수 시간</th><th scope='col'>교육 기관</th></tr></thead><tbody>" +
          rows.map(function (r, i) {
            r.i = i;
            return "<tr><th scope='row'>" + h(r.name) + "<br><span class='help'>" + h(r.role) + "</span></th><td>" + h(r.healthDate ? D.dot(r.healthDate) : "-") + "</td><td>" + chip(r.health.cls, r.health.text) + "</td>" +
              eduCells(r, "A", r.eduA, en.A) + eduCells(r, "B", r.eduB, en.B) + "</tr>";
          }).join("") + "</tbody></table></div>" :
          "<p class='empty'>조리 인력이 없어요. 기관 설정 → 운영일지 → 조리 인력·교육에 넣어 주세요.</p>") +
      "</div>";
    $("#edu-year").addEventListener("change", function (e) {
      var v = e.target.value;
      if (!canLeave()) { e.target.value = year; return; }
      L.year = v; L.edu = null; L.dirty = false; render();
    });
  }
  ACTS["save-edu"] = function (btn) {
    var year = L.edu.year;
    btn.disabled = true;
    S.setEducation(year, L.edu.data).then(function () {
      L.dirty = false; L.edu = null; render(); U.toast(year + "년 교육 기록을 저장했어요");
    }, function (e) { btn.disabled = false; U.toast(e.message || "저장하지 못했어요"); });
  };

  /* ───────── 단추·입력 ───────── */
  ACTS.tab = function (b) { var t = b.getAttribute("data-tab"); if (t !== L.tab) go({ tab: t }); };
  ACTS["day-prev"] = function () { go({ date: ML.stepDay(L.program, L.date, -1) }); };
  ACTS["day-next"] = function () { go({ date: ML.stepDay(L.program, L.date, 1) }); };
  ACTS["day-today"] = function () { if (U.today() !== L.date) go({ date: U.today() }); };
  ACTS["photo-del"] = function (b) {
    var id = b.getAttribute("data-id");
    if (!U.armed("photo-del-" + id, "사진을 지우려면 한 번 더 눌러 주세요.")) return;
    S.removePhoto(id).then(function () { renderPhotos(); U.toast("사진을 지웠어요"); });
  };
  ACTS["pair-add"] = function () {
    var lg = L.draft.log; lg.pairs = lg.pairs || []; lg.pairs.push({ volunteers: "", users: "" });
    markDirty(); $("#pair-card").innerHTML = pairsHtml();
    var inp = $("#pv-" + (lg.pairs.length - 1)); if (inp) inp.focus();
  };
  ACTS["pair-del"] = function (b) {
    L.draft.log.pairs.splice(Number(b.getAttribute("data-i")), 1);
    markDirty(); $("#pair-card").innerHTML = pairsHtml();
  };

  function onInput(e) {
    var t = e.target;
    if (t.id === "log-date" || t.id === "edu-year") return;
    if (L.tab === "log" && L.draft) {
      var lg = L.draft.log;
      if (t.hasAttribute("data-f")) {
        lg[t.getAttribute("data-f")] = t.value; markDirty();
        if (t.getAttribute("data-f") === "count" || t.getAttribute("data-f") === "volunteers") refreshStat();
      } else if (t.hasAttribute("data-g")) {
        lg.groups = lg.groups || {}; lg.groups[t.getAttribute("data-g")] = t.value; markDirty(); refreshPaid();
      } else if (t.hasAttribute("data-pair")) {
        lg.pairs[Number(t.getAttribute("data-pair"))][t.getAttribute("data-pf")] = t.value; markDirty();
      }
    } else if (L.ev && t.hasAttribute("data-e")) {
      L.ev[t.getAttribute("data-e")] = t.value; markDirty(); $("#ev-error").textContent = "";
    } else if (L.edu && t.hasAttribute("data-edu")) {
      var name = t.getAttribute("data-edu"), k = t.getAttribute("data-k");
      var rec = L.edu.data[name] = L.edu.data[name] || {};
      rec[k] = rec[k] || { date: "", hours: "", place: "" };
      rec[k][t.getAttribute("data-ef")] = t.getAttribute("data-ef") === "hours" && t.value !== "" ? Number(t.value) : t.value;
      markDirty();
    }
  }

  U.boot("log", function () {
    $("#hero-org").textContent = U.orgName();
    var q = U.query("tab");
    L.tab = TABS.some(function (t) { return t[0] === q; }) ? q : "log";
    L.program = U.pickProgram();
    L.date = U.today();
    if (U.program(L.program) && U.query("date") === "" && !ML.isOpDay(L.program, L.date) && !S.getLog(L.program, L.date)) L.date = ML.stepDay(L.program, L.date, -1);
    load(); render();

    var main = $("#main");
    main.addEventListener("input", onInput);
    main.addEventListener("change", function (e) {
      if (e.target.id === "log-date") {
        var v = e.target.value;
        if (!D.isDate(v) || v === L.date) return;
        if (!go({ date: v })) e.target.value = L.date;
      } else if (e.target.tagName === "SELECT" || e.target.type === "checkbox") onInput(e);
    });
    main.addEventListener("keydown", function (e) {
      var tab = e.target.closest && e.target.closest("[role=tab].sub-tab");
      if (!tab) return;
      var i = TABS.map(function (t) { return t[0]; }).indexOf(tab.getAttribute("data-tab"));
      var j = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? TABS.length - 1 : null;
      if (j === null) return;
      e.preventDefault();
      var next = TABS[(j + TABS.length) % TABS.length][0];
      if (go({ tab: next })) $("#tab-" + next).focus();
    });
    document.addEventListener("click", function (e) {
      var el = e.target.closest && e.target.closest("[data-act]");
      if (!el || el.disabled) return;
      var fn = ACTS[el.getAttribute("data-act")];
      if (fn) { e.preventDefault(); fn(el); }
    });
    global.addEventListener("beforeunload", function (e) { if (L.dirty) { e.preventDefault(); e.returnValue = ""; } });
    // 다른 탭에서 식단·사진이 바뀌면 다시 그려요 (고치는 중이 아닐 때만)
    S.on(function (domain, source) {
      if (source !== "remote" || L.dirty) return;
      load(); render();
    });
  });

})(window);
