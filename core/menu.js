/* menu.js — 오늘한끼 공통 위쪽 메뉴 연결
 *
 * 화면마다 위쪽 메뉴를 따로 만들어서 링크가 '#'이거나 서로 다른 곳을 가리키던 것을 한 곳에서 맞춰요.
 * - 화면에 이미 있는 위쪽 메뉴는 모양은 그대로 두고, 글자(홈·이용자·출석·식수 …)를 보고 링크만 고쳐요.
 * - 지금 화면이 속한 메뉴에 aria-current="page"(밑줄)를 붙여요.
 * - 보이는 위쪽 메뉴가 없는 화면(로그인 전 등)에는 같은 디자인의 얇은 메뉴 띠를 넣어요.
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
      ".ohk-portal{background:var(--cream-100);border-bottom:1px solid var(--line);font-family:var(--font-sans)}" +
      ".ohk-portal-in{max-width:1240px;margin:0 auto;padding:0 var(--space-6);display:flex;align-items:center;gap:var(--space-5);min-height:60px}" +
      ".ohk-portal-logo{font:400 24px/1 var(--font-display);color:var(--brand);text-decoration:none;flex:none}" +
      ".ohk-portal-nav{display:flex;gap:var(--space-1);overflow-x:auto;flex:1;align-self:stretch;align-items:flex-end}" +
      ".ohk-portal-nav a,.ohk-portal-set{display:inline-flex;align-items:center;min-height:48px;padding:0 var(--space-3);color:var(--ink-soft);font-weight:700;text-decoration:none;white-space:nowrap;border-bottom:3px solid transparent}" +
      ".ohk-portal-nav a[aria-current=page]{color:var(--ink);border-bottom-color:var(--brand)}" +
      ".ohk-portal-set{flex:none;align-self:center;min-height:44px;border:1px solid var(--line);border-radius:var(--radius-pill);background:var(--surface);padding:0 var(--space-4)}" +
      ".ohk-portal a:focus-visible{outline:3px solid var(--yellow);outline-offset:2px}" +
      "@media (max-width:560px){.ohk-portal-in{padding:0 var(--space-4);gap:var(--space-3)}.ohk-portal-set{display:none}}" +
      "@media print{.ohk-portal{display:none}}";
    document.head.appendChild(st);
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
    document.body.insertBefore(bar, document.body.firstChild);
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
