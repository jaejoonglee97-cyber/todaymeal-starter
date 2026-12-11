/* menu.js — 오늘한끼 공통 위쪽 메뉴 연결
 *
 * 화면마다 위쪽 메뉴를 따로 만들어서 링크가 '#'이거나 서로 다른 곳을 가리키던 것을 한 곳에서 맞춰요.
 * - 화면에 이미 있는 위쪽 메뉴는 모양은 그대로 두고, 글자(홈·이용자·출석·식수 …)를 보고 링크만 고쳐요.
 * - 지금 화면이 속한 메뉴에 aria-current="page"(밑줄)를 붙여요.
 * - 보이는 위쪽 메뉴가 없는 화면(로그인 전 등)에는 같은 디자인의 얇은 메뉴 띠를 넣어요.
 *
 * - 체험·우리 기관 시험 중이면 화면 맨 위에 모드 띠(「우리 기관으로 시작하기」·「체험 처음으로 되돌리기」 버튼)를 넣어요.
 *   core/todaymeal.js 를 불러온 화면에서만 보여요.
 *
 * 쓰는 법: HTML 맨 아래(</ body> 바로 위)에 script 태그 한 줄로 core/menu.js 를 불러요.
 *   (하위 폴더 화면이면 ../core/menu.js)
 * 새 화면을 만들면 아래 MENU의 pages 에 파일 이름만 더해요.
 */
(function () {
  "use strict";

  var MENU = [
    { label: "홈", href: "index.html", pages: ["index.html", "dashboard.html", "screens.html", ""] },
    { label: "이용자", href: "users.html", pages: ["users.html"] },
    { label: "출석·식수", href: "attendance.html", pages: ["attendance.html", "welfare-check.html", "meal-count.html"] },
    { label: "식단·일지", href: "meals.html", pages: ["meals.html", "receiving.html", "daily-log.html", "print.html", "journal/"] },
    { label: "검수·위생", href: "hygiene.html", pages: ["hygiene.html", "samples.html"] },
    { label: "배달", href: "delivery.html", pages: ["delivery.html", "driver.html"] },
    { label: "예산·보고", href: "budget.html", pages: ["budget.html"] }
  ];
  var SETTINGS = { label: "기관 설정", href: "settings.html" };

  // 이 파일(core/menu.js) 위치로 저장소 맨 위 주소를 알아내요. 하위 폴더 화면에서도 링크가 맞게 돼요.
  var script = document.currentScript;
  var root = script && script.src ? new URL("../", script.src) : new URL("./", location.href);   // 파일 하나로 묶었을 때는 그 파일 옆
  var org = new URLSearchParams(location.search).get("org");
  function url(href) {
    var u = new URL(href, root);
    if (org) u.searchParams.set("org", org);
    return u.href;
  }

  // 지금 화면 경로 (저장소 맨 위 기준). Vercel 은 .html 을 뺀 주소로도 열려서 둘 다 맞춰요.
  var here = decodeURIComponent(location.pathname).replace(decodeURIComponent(root.pathname), "");
  function samePage(p) {
    if (p === "") return here === "";
    if (p.slice(-1) === "/") return here.indexOf(p) === 0;
    return here === p || here === p.replace(/\.html$/, "");
  }
  var current = MENU.filter(function (m) { return m.pages.some(samePage); })[0];
  var onSettings = samePage("settings.html");

  var LABELS = {};
  MENU.forEach(function (m) { LABELS[m.label] = m; });
  // 메뉴 글자 옆의 배지(결석 4 같은 것)는 빼고 읽어요
  function labelOf(a) {
    var clone = a.cloneNode(true);
    Array.prototype.forEach.call(clone.querySelectorAll("[class*=badge], [hidden], svg"), function (n) { n.remove(); });
    return clone.textContent.replace(/\s+/g, "").trim();
  }

  function fixLinks() {
    var found = [];
    Array.prototype.forEach.call(document.querySelectorAll("header a, nav a"), function (a) {
      if (a.closest(".ohk-portal")) return;
      if (a.classList.contains("logo")) { a.href = url("index.html"); return; }
      var m = LABELS[labelOf(a)];
      if (!m) return;
      found.push(a);
      if (a.getAttribute("href") !== url(m.href)) a.href = url(m.href);
      if (!current && !onSettings) return;   // 메뉴표에 없는 화면(내려받은 파일 등)은 원래 표시를 그대로 둬요
      var isCurrent = !onSettings && current === m;
      if (isCurrent) a.setAttribute("aria-current", "page");
      else if (a.getAttribute("aria-current") === "page") a.removeAttribute("aria-current");
      if (a.classList.contains("active") && !isCurrent) a.classList.remove("active");
    });
    return found;
  }

  /* 보이는 위쪽 메뉴가 없을 때 넣는 메뉴 띠 (색·간격은 common.css 변수만) */
  var bar = null;
  function addStyle() {
    if (document.getElementById("ohk-portal-style")) return;
    var st = document.createElement("style");
    st.id = "ohk-portal-style";
    st.textContent =
      ".ohk-portal{background:var(--glass-strong);border-bottom:1px solid var(--glass-line);-webkit-backdrop-filter:var(--glass-blur);backdrop-filter:var(--glass-blur);font-family:var(--font-sans)}" +
      ".ohk-portal-in{max-width:1240px;margin:0 auto;padding:0 var(--space-6);display:flex;align-items:center;gap:var(--space-5);min-height:60px}" +
      ".ohk-portal-logo{display:inline-flex;align-items:center;min-height:44px;font:700 24px/1 var(--font-display);letter-spacing:-0.03em;color:var(--core);text-decoration:none;flex:none}" +
      ".ohk-portal-nav{display:flex;gap:var(--space-1);overflow-x:auto;flex:1;align-self:stretch;align-items:flex-end}" +
      ".ohk-portal-nav a,.ohk-portal-set{display:inline-flex;align-items:center;justify-content:center;min-height:48px;min-width:44px;padding:0 var(--space-3);color:var(--ink-soft);font-weight:700;text-decoration:none;white-space:nowrap;border-bottom:3px solid transparent}" +
      ".ohk-portal-nav a[aria-current=page]{color:var(--ink);border-bottom-color:var(--core)}" +
      ".ohk-portal-set{flex:none;align-self:center;min-height:44px;border:1px solid var(--line);border-radius:var(--radius-pill);background:var(--surface);padding:0 var(--space-4)}" +
      ".ohk-portal a:focus-visible{outline:3px solid var(--core);outline-offset:2px}" +
      "@media (max-width:560px){.ohk-portal-in{padding:0 var(--space-4);gap:var(--space-3)}.ohk-portal-set{display:none}}" +
      /* 모드 띠: 띠는 차분한 유리, 앞머리 글자만 칩으로 — 체험은 주의(warn), 우리 기관 시험은 옅은 녹색. 색만이 아니라 글자로도 모드를 알려요 */
      ".ohk-mode{background:var(--glass-strong);color:var(--ink);border-bottom:1px solid var(--line);-webkit-backdrop-filter:var(--glass-blur);backdrop-filter:var(--glass-blur);font:400 15px/22px var(--font-sans)}" +
            ".ohk-mode-in{max-width:1240px;margin:0 auto;padding:var(--space-2) var(--space-6);display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-2) var(--space-4);min-height:56px}" +
      ".ohk-mode-text{flex:1 1 320px;margin:0}" +
      ".ohk-mode-text strong{display:inline-block;padding:2px var(--space-2);border-radius:8px;background:var(--warn-bg);color:var(--warn-fg);font-weight:700}" +
      ".ohk-mode[data-mode=trial] .ohk-mode-text strong{background:var(--core-tint);color:var(--core-deep)}" +
      ".ohk-mode-done{font-weight:700}" +
      ".ohk-mode-btn{flex:none;display:inline-flex;align-items:center;justify-content:center;min-height:44px;text-decoration:none;padding:0 var(--space-4);border:1px solid var(--line);border-radius:var(--radius-sm);background:var(--surface);color:var(--ink);font:700 15px/1 var(--font-sans);cursor:pointer}" +
      ".ohk-mode-btn:focus-visible{outline:3px solid var(--core);outline-offset:2px}" +
      "@media (max-width:560px){.ohk-mode-in{padding:var(--space-2) var(--space-4)}.ohk-mode-text{flex-basis:100%}.ohk-mode-more{display:none}.ohk-mode-btn{flex:1 1 0;min-width:0;padding:var(--space-1) var(--space-2);line-height:20px;text-align:center}}" +
      "@media print{.ohk-portal,.ohk-mode{display:none}}";
    document.head.appendChild(st);
  }

  /* 모드 띠: 지금 체험인지, 우리 기관 시험인지 화면 맨 위에 늘 보여 줘요 (기관 DB 연결 중이면 넣지 않아요) */
  var band = null;
  var WEEK = "일월화수목금토";
  function dateText(d) { return d.getFullYear() + "년 " + (d.getMonth() + 1) + "월 " + d.getDate() + "일 (" + WEEK.charAt(d.getDay()) + ")"; }
  function makeBand() {
    var T = window.TodayMeal;
    if (!T || !T.mode || window.self !== window.top) return;   // 다른 화면 안에 들어간 화면(미리보기)에는 넣지 않아요
    var mode = T.mode();
    if (mode !== "demo" && mode !== "trial") return;
    addStyle();
    var demo = mode === "demo";
    band = document.createElement("div");
    band.className = "ohk-mode";
    band.setAttribute("data-mode", mode);
    band.setAttribute("role", "region");
    band.setAttribute("aria-label", "지금 쓰는 모드");
    var text = demo
      ? "<strong>체험 중</strong> · <span class='ohk-mode-more'>예시 기관 자료로 </span>" + dateText(T.today()) + " 기준이에요<span class='ohk-mode-more'> · 기록은 이 브라우저에만 저장돼요</span>"
      : "<strong>우리 기관 시험 중</strong> · 오늘 " + dateText(T.today()) + "<span class='ohk-mode-more'> · 기록은 이 브라우저에만 저장돼요</span>";
    var done = T.justReset ? " <span class='ohk-mode-done' role='status'>" + (T.justReset === "demo" ? "· 처음 상태로 되돌렸어요" : "· 새로 시작했어요") + "</span>" : "";
    // 체험 중이면 「우리 기관으로 시작하기」(start.html)로 가는 길도 보여 줘요. 그 화면 안과 파일 하나짜리(옆에 start.html 이 없어요)에서는 빼요
    var start = demo && !samePage("start.html") && !window.TODAYMEAL_STANDALONE ? "<a class='ohk-mode-btn' href='" + url("start.html") + "'>우리 기관으로 시작하기</a>" : "";
    band.innerHTML = "<div class='ohk-mode-in'><p class='ohk-mode-text'>" + text + done + "</p>" + start +
      "<button type='button' class='ohk-mode-btn'>" + (demo ? "체험 처음으로 되돌리기" : "체험으로 돌아가기") + "</button></div>";
    band.querySelector("button").addEventListener("click", function () {
      var ask = demo
        ? "체험을 처음 상태로 되돌릴까요?\n이 브라우저에서 바꾼 기록과 설정이 모두 지워지고 예시 자료로 다시 시작해요."
        : "예시 기관 체험으로 돌아갈까요?\n이 브라우저에 넣은 우리 기관 기록과 설정이 모두 지워져요. 지운 기록은 되살릴 수 없어요.";
      if (window.confirm(ask)) T.reset("demo");
    });
    document.body.insertBefore(band, document.body.firstChild);
  }
  function makeBar() {
    addStyle();
    bar = document.createElement("header");
    bar.className = "ohk-portal";
    bar.innerHTML = "<div class='ohk-portal-in'><a class='ohk-portal-logo' href='" + url("index.html") + "'>오늘한끼</a>" +
      "<nav class='ohk-portal-nav' aria-label='오늘한끼 메뉴'>" +
      MENU.map(function (m) {
        return "<a href='" + url(m.href) + "'" + (!onSettings && current === m ? " aria-current='page'" : "") + ">" + m.label + "</a>";
      }).join("") + "</nav>" +
      "<a class='ohk-portal-set' href='" + url(SETTINGS.href) + "'" + (onSettings ? " aria-current='page'" : "") + ">" + SETTINGS.label + "</a></div>";
    document.body.insertBefore(bar, band ? band.nextSibling : document.body.firstChild);
  }
  function visible(el) { return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length); }

  var busy = false;
  function apply() {
    if (busy) return;
    busy = true;
    var found = fixLinks();
    var shown = found.some(visible);
    if (!shown && !bar) makeBar();
    if (bar && bar.hidden !== shown) bar.hidden = shown;
    busy = false;
  }

  function start() {
    makeBand();
    apply();
    // 화면이 메뉴를 나중에 그리거나(식단·일지), 로그인 뒤에 보여 주는 경우(배달)도 맞춰요
    var t = null;
    new MutationObserver(function () {
      clearTimeout(t);
      t = setTimeout(apply, 60);
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "class", "style"] });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
