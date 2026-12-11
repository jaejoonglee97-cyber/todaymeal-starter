/* start.js — 「우리 기관으로 시작하기」 (첫 실행 안내)
 *
 * 체험을 마친 교육생이 자기 기관 정보 네 가지를 넣고 「우리 기관 시험」으로 시작해요.
 *   1. 기관 이름 (지역은 골라서)   2. 운영하는 사업   3. 사업마다 정원·운영 요일·대체식 요일   4. 관할 동주민센터 (건너뛰어도 돼요)
 *
 * 「시작하기」를 누르면
 *   - 넣은 값을 sessionStorage(PENDING)에 잠깐 맡기고 TodayMeal.reset("trial") 로 이 화면을 다시 열어요.
 *   - 다시 열린 화면은 다른 스크립트보다 먼저 이 브라우저의 오늘한끼 기록을 모두 지우고 모드를 「우리 기관 시험」으로 바꿔요 (core/todaymeal.js).
 *   - 그다음 맡겨 둔 값을 기관 설정(TodayMeal.settingsKey)과 이용자 관리 설정(UsersSample.KEY)에 저장하고 지워요.
 *   PENDING 은 일부러 core/todaymeal.js 의 STORAGE 목록에 넣지 않아요. 넣으면 다시 열 때 값이 먼저 지워져요.
 *
 * 기관마다 다른 값은 여기 쓰지 않아요. 사업 목록과 처음 값은 기관 설정 파일(orgs/default.js)에서 읽어요.
 */
(function () {
  "use strict";

  var PENDING = "todaymeal.start.pending";
  var WEEK = ["월", "화", "수", "목", "금", "토", "일"];   // 기관 설정과 같이 월=0 … 일=6
  var $ = function (id) { return document.getElementById(id); };
  var h = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var T = window.TodayMeal;
  var FILE = T.orgFile() || {};
  var mode = T.mode();

  function realToday() {
    var n = new Date();
    return n.getFullYear() + "년 " + (n.getMonth() + 1) + "월 " + n.getDate() + "일 (" + "일월화수목금토".charAt(n.getDay()) + ")";
  }

  /* ───────── 처음 값 ─────────
   * 체험 중이면 기관 설정 파일의 사업 목록(켜기·정원·요일)으로 시작하고 기관 이름은 비워 둬요.
   * 우리 기관 시험 중이면 지금 저장된 우리 기관 값으로 채워요. */
  function startValues() {
    var saved = mode === "trial" ? T.savedSettings() : null;
    var list = (saved && Array.isArray(saved.programs) ? saved.programs : FILE.programs) || [];
    var centers = [];
    if (mode === "trial" && window.UsersSample) {
      centers = ((UsersSample.local(T.todayYmd()).settings || {}).centers || []).map(function (c) { return c.dong + ", " + c.phone; });
    }
    return {
      name: saved && saved.org ? saved.org.name || "" : "",
      region: saved && saved.org && saved.org.gu && saved.org.gu.indexOf("○○") < 0 ? saved.org.gu : "",
      programs: list.map(function (p) {
        return { key: p.key, name: p.name, on: p.on !== false, capacity: Number(p.capacity) || 0, days: (p.days || []).slice(), subDays: (p.subDays || []).slice() };
      }),
      centers: centers.join("\n")
    };
  }
  var V = startValues();

  /* ───────── 그리기 ───────── */
  function dayButtons(p, kind) {
    var on = kind === "sub" ? p.subDays : p.days;
    return "<div class='days' role='group' aria-label='" + h(p.name) + " " + (kind === "sub" ? "대체식 요일" : "운영 요일") + "'>" +
      WEEK.map(function (d, i) {
        return "<button type='button' class='day-btn' data-key='" + h(p.key) + "' data-kind='" + kind + "' data-d='" + i + "' aria-pressed='" + (on.indexOf(i) >= 0) + "'>" + d + "</button>";
      }).join("") + "</div>";
  }
  function renderPicks() {
    $("progPicks").innerHTML = V.programs.map(function (p) {
      return "<label class='pick'><input type='checkbox' data-pick='" + h(p.key) + "'" + (p.on ? " checked" : "") + ">" + h(p.name) + "</label>";
    }).join("");
  }
  function renderRows() {
    var on = V.programs.filter(function (p) { return p.on; });
    $("progRows").innerHTML = on.length ? on.map(function (p) {
      return "<div class='prog' data-prog='" + h(p.key) + "'><h3>" + h(p.name) + "</h3><div class='prog-grid'>" +
        "<label class='label' for='cap-" + h(p.key) + "'>정원</label>" +
        "<span class='cap'><input class='input' type='number' inputmode='numeric' min='1' id='cap-" + h(p.key) + "' data-cap='" + h(p.key) + "' value='" + (p.capacity || "") + "'>명</span>" +
        "<span class='label'>운영 요일</span>" + dayButtons(p, "day") +
        "<span class='label'>대체식 요일</span>" + dayButtons(p, "sub") +
        "</div></div>";
    }).join("") : "<p class='none-note'>2번에서 사업을 하나 이상 골라 주세요.</p>";
  }
  function prog(key) { return V.programs.filter(function (p) { return p.key === key; })[0]; }

  /* ───────── 확인 ───────── */
  function parseCenters(text) {
    var out = [], bad = 0;
    String(text || "").split(/\n/).forEach(function (line, i) {
      line = line.trim();
      if (!line) return;
      var at = line.search(/[,，]/);
      if (at < 0) { if (!bad) bad = i + 1; return; }
      var dong = line.slice(0, at).trim(), phone = line.slice(at + 1).trim();
      if (!dong) { if (!bad) bad = i + 1; return; }
      out.push({ dong: dong, phone: phone });
    });
    return { list: out, bad: bad };
  }
  function check() {
    var name = $("orgName").value.trim();
    if (!name) return { msg: "1번에 기관 이름을 넣어 주세요.", el: $("orgName") };
    var on = V.programs.filter(function (p) { return p.on; });
    if (!on.length) return { msg: "2번에서 운영하는 사업을 하나 이상 골라 주세요.", el: document.querySelector("[data-pick]") };
    for (var i = 0; i < on.length; i++) {
      var p = on[i];
      if (!(p.capacity >= 1)) return { msg: "3번에 " + p.name + " 정원을 1명 이상으로 넣어 주세요.", el: $("cap-" + p.key) };
      if (!p.days.length) return { msg: "3번에 " + p.name + " 운영 요일을 하루 이상 골라 주세요.", el: document.querySelector(".day-btn[data-key='" + p.key + "'][data-kind='day']") };
    }
    var c = parseCenters($("centers").value);
    if (c.bad) return { msg: "4번의 " + c.bad + "번째 줄에 쉼표(,)가 없어요. \"동 이름, 전화번호\"로 적어 주세요.", el: $("centers") };
    return null;
  }

  /* ───────── 시작하기: 값을 맡기고 다시 열기 ───────── */
  function submit(e) {
    e.preventDefault();
    $("formError").textContent = "";
    var bad = check();
    if (bad) { $("formError").textContent = bad.msg; if (bad.el) bad.el.focus(); return; }
    var ask = mode === "trial"
      ? "우리 기관 정보를 새로 넣고 다시 시작할까요?\n지금까지 이 브라우저에 넣은 우리 기관 기록과 설정이 모두 지워져요. 지운 기록은 되살릴 수 없어요."
      : "예시 자료를 지우고 우리 기관으로 시작할까요?\n이 브라우저의 체험 기록과 설정이 모두 지워져요.";
    if (!window.confirm(ask)) return;
    var values = {
      name: $("orgName").value.trim(),
      region: $("orgRegion").value.trim(),
      programs: V.programs,
      centers: parseCenters($("centers").value).list
    };
    try { sessionStorage.setItem(PENDING, JSON.stringify(values)); }
    catch (err) { $("formError").textContent = "이 브라우저에 저장할 수 없어요. 개인정보 보호(시크릿) 창이면 일반 창에서 열어 주세요."; return; }
    T.reset("trial");
  }

  /* ───────── 다시 열린 뒤: 기관 설정·이용자 관리 설정에 저장 ───────── */
  function apply(v) {
    var byKey = {};
    (FILE.programs || []).forEach(function (p) { byKey[p.key] = p; });
    var settings = {
      orgId: T.currentId(),
      org: { name: v.name, gu: v.region || FILE.region || "○○구" },
      programs: v.programs.map(function (p) {
        var f = byKey[p.key] || {};
        return { key: p.key, name: f.name || p.name, on: !!p.on, alias: f.name || p.name, capacity: Number(p.capacity) || 0,
          days: p.days.slice().sort(), subDays: p.subDays.slice().sort(), price: Number(f.price) || 0 };
      }),
      // 공휴일만 가져가요. 특식일은 기관마다 달라서 기관 설정 → 운영 달력에서 더해요
      calendar: (FILE.calendar || []).filter(function (c) { return c.kind === "holiday"; })
    };
    localStorage.setItem(T.settingsKey, JSON.stringify(settings));
    var users = UsersSample.empty();
    users.settings.centers = v.centers || [];
    UsersSample.syncOrg(users.settings);
    localStorage.setItem(UsersSample.KEY, JSON.stringify(users));
  }

  function showDone() {
    var org = T.org();
    $("startForm").hidden = true;
    $("donePanel").hidden = false;
    $("doneSummary").textContent = org.name + " · " + org.programs.map(function (p) { return p.name + " " + p.capacity + "명"; }).join(" · ") +
      ". 오늘은 " + realToday() + "이에요.";
    $("doneTitle").focus();
  }

  /* ───────── 시작 ───────── */
  if (mode === "live") {
    $("startForm").hidden = true;
    $("liveNote").hidden = false;
    return;
  }
  var pending = null;
  try { pending = JSON.parse(sessionStorage.getItem(PENDING) || "null"); } catch (e) { /* 깨졌으면 무시 */ }
  try { sessionStorage.removeItem(PENDING); } catch (e) { /* 무시 */ }
  if (pending && T.justReset === "trial") {
    try { apply(pending); showDone(); return; }
    catch (e) { $("formError").textContent = "저장하지 못했어요. 다시 한 번 시작해 주세요. (" + e.message + ")"; }
  }

  $("realToday").textContent = realToday();
  if (mode === "trial") {
    $("clearWhat").textContent = "우리 기관 기록과 설정";
    $("backLink").textContent = "그대로 두기";
  }
  $("orgName").value = V.name;
  $("orgRegion").value = V.region;
  $("centers").value = V.centers;
  renderPicks();
  renderRows();

  document.addEventListener("change", function (e) {
    var t = e.target;
    if (t.matches("[data-pick]")) { prog(t.getAttribute("data-pick")).on = t.checked; renderRows(); }
  });
  document.addEventListener("input", function (e) {
    var t = e.target;
    if (t.matches("[data-cap]")) prog(t.getAttribute("data-cap")).capacity = Number(t.value) || 0;
  });
  document.addEventListener("click", function (e) {
    var b = e.target.closest(".day-btn");
    if (!b) return;
    var p = prog(b.getAttribute("data-key")), d = Number(b.getAttribute("data-d"));
    var mine = b.getAttribute("data-kind") === "sub" ? p.subDays : p.days;
    var other = mine === p.days ? p.subDays : p.days;
    var at = mine.indexOf(d);
    if (at >= 0) mine.splice(at, 1);
    else { mine.push(d); var o = other.indexOf(d); if (o >= 0) other.splice(o, 1); }   // 같은 요일을 운영·대체식에 함께 고를 수 없어요
    // 다시 그려도 누른 단추에 초점이 남게
    var key = p.key, kind = b.getAttribute("data-kind");
    renderRows();
    var again = document.querySelector(".day-btn[data-key='" + key + "'][data-kind='" + kind + "'][data-d='" + d + "']");
    if (again) again.focus();
  });
  $("startForm").addEventListener("submit", submit);
})();
