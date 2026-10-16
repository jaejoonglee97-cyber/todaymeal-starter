/* db.js — Supabase 연결 (외부 라이브러리 없이 Supabase REST·Auth API 를 직접 부름)
 *
 *   TodayMeal.db.isRemote()                    // core/db-config.js 가 supabase 면 true
 *   await TodayMeal.db.ensureSession()         // 로그인 안 했으면 로그인 창을 띄움
 *   await TodayMeal.db.myOrgs()                // [{ org_id, role, display_name, orgs: { name, gu } }]
 *   await TodayMeal.db.select("budget_expenses", { org_id: "eq.seoul-a", order: "withdraw_date" })
 *   await TodayMeal.db.upsert("budget_openings", row, "org_id,year,line_id")
 *   await TodayMeal.db.remove("budget_expenses", { id: "eq." + id })
 *
 * 권한은 Supabase 행 수준 보안(RLS)이 지켜요: 자기 기관 데이터만 보이고, '보기만' 직원은 못 써요.
 */
(function (global) {
  "use strict";

  var CFG = global.TODAYMEAL_DB || { provider: "local" };
  var SESSION_KEY = "todaymeal.session";
  var session = null;
  try { session = JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); } catch (e) { session = null; }

  function isRemote() { return CFG.provider === "supabase" && !!CFG.supabaseUrl && !!CFG.supabaseAnonKey; }
  function base() { return CFG.supabaseUrl.replace(/\/+$/, ""); }
  function keep(s) {
    session = s;
    try { s ? localStorage.setItem(SESSION_KEY, JSON.stringify(s)) : localStorage.removeItem(SESSION_KEY); } catch (e) { /* 무시 */ }
  }

  // 오류를 실무자가 알아볼 수 있는 말로
  function friendly(status, body) {
    var msg = (body && (body.message || body.msg || body.error_description || body.error)) || "";
    if (status === 401 || /JWT/i.test(msg)) return "로그인이 풀렸어요. 다시 로그인해 주세요.";
    if (status === 403 || /row-level security/i.test(msg)) return "권한이 없어요. ‘보기만’ 권한이면 저장할 수 없어요.";
    if (/check constraint/i.test(msg)) return "입력값이 규칙에 맞지 않아요. (" + msg + ")";
    if (/Invalid login/i.test(msg)) return "이메일이나 비밀번호가 맞지 않아요.";
    return msg || "서버에 저장하지 못했어요. (" + status + ")";
  }

  function call(path, opts) {
    opts = opts || {};
    var headers = Object.assign({ apikey: CFG.supabaseAnonKey, "Content-Type": "application/json" }, opts.headers || {});
    if (session && session.access_token && !opts.noAuth) headers.Authorization = "Bearer " + session.access_token;
    return fetch(base() + path, { method: opts.method || "GET", headers: headers, body: opts.body ? JSON.stringify(opts.body) : undefined })
      .then(function (res) {
        return res.text().then(function (t) {
          var data = null;
          try { data = t ? JSON.parse(t) : null; } catch (e) { data = t; }
          if (!res.ok) { var err = new Error(friendly(res.status, data)); err.status = res.status; err.detail = data; throw err; }
          return data;
        });
      });
  }

  /* ===== 로그인 (Supabase Auth: 이메일·비밀번호) ===== */
  function signIn(email, password) {
    return call("/auth/v1/token?grant_type=password", { method: "POST", body: { email: email, password: password }, noAuth: true })
      .then(function (s) { s.expires_at = Date.now() + (s.expires_in || 3600) * 1000; keep(s); return s; });
  }
  function refresh() {
    if (!session || !session.refresh_token) return Promise.reject(new Error("로그인이 필요해요."));
    return call("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: { refresh_token: session.refresh_token }, noAuth: true })
      .then(function (s) { s.expires_at = Date.now() + (s.expires_in || 3600) * 1000; keep(s); return s; })
      .catch(function (e) { keep(null); throw e; });
  }
  function signOut() {
    var p = session ? call("/auth/v1/logout", { method: "POST" }).catch(function () { /* 무시 */ }) : Promise.resolve();
    return p.then(function () { keep(null); });
  }
  function validSession() {
    if (!session) return Promise.resolve(null);
    if (session.expires_at && session.expires_at - Date.now() > 60000) return Promise.resolve(session);
    return refresh().catch(function () { return null; });
  }

  // 로그인 창 (common.css 클래스만 사용)
  function loginDialog(message) {
    return new Promise(function (resolve) {
      var d = document.createElement("dialog");
      d.className = "card sheet sheet-sm";
      d.setAttribute("aria-labelledby", "login-title");
      d.innerHTML =
        "<form method='dialog' novalidate>" +
        "<h2 class='title' id='login-title'>오늘한끼 로그인</h2>" +
        "<p class='help'>" + (message || "기관 직원 계정으로 로그인해요. 계정은 기관 관리자가 만들어 줘요.") + "</p>" +
        "<div class='form-grid'>" +
        "<label class='field span-2'>이메일<input class='input' type='email' name='email' autocomplete='username' required></label>" +
        "<label class='field span-2'>비밀번호<input class='input' type='password' name='password' autocomplete='current-password' required></label>" +
        "</div><p class='form-error' role='alert'></p>" +
        "<div class='sheet-actions'><span class='spacer'></span><button type='submit' class='btn btn-dark'>로그인</button></div></form>";
      document.body.appendChild(d);
      var f = d.querySelector("form"), err = d.querySelector(".form-error");
      d.addEventListener("cancel", function (e) { e.preventDefault(); }); // 로그인 전에는 닫지 않음
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        err.textContent = "";
        signIn(f.email.value.trim(), f.password.value).then(function () { d.close(); d.remove(); resolve(session); })
          .catch(function (x) { err.textContent = x.message; });
      });
      d.showModal();
      f.email.focus();
    });
  }
  function ensureSession() {
    return validSession().then(function (s) { return s || loginDialog(); });
  }

  /* ===== 표 읽기·쓰기 (PostgREST) ===== */
  function qs(params) {
    return Object.keys(params || {}).map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(params[k]); }).join("&");
  }
  // 401 이면 한 번 토큰을 새로 받아 다시 시도
  function withAuth(fn) {
    return fn().catch(function (e) {
      if (e.status !== 401) throw e;
      return refresh().then(fn, function () { return loginDialog("로그인이 풀렸어요. 다시 로그인해 주세요.").then(fn); });
    });
  }
  function select(table, params) {
    return withAuth(function () { return call("/rest/v1/" + table + "?" + qs(Object.assign({ select: "*" }, params))); });
  }
  function upsert(table, rows, onConflict) {
    return withAuth(function () {
      return call("/rest/v1/" + table + (onConflict ? "?on_conflict=" + encodeURIComponent(onConflict) : ""), {
        method: "POST", body: rows, headers: { Prefer: "resolution=merge-duplicates,return=representation" }
      });
    });
  }
  function remove(table, match) {
    return withAuth(function () { return call("/rest/v1/" + table + "?" + qs(match), { method: "DELETE", headers: { Prefer: "return=minimal" } }); });
  }
  function myOrgs() {
    var uid = session && session.user && session.user.id;
    return select("org_members", { select: "org_id,role,display_name,orgs(name,gu)", user_id: "eq." + uid });
  }
  // 기관 설정(org_settings) → TodayMeal.setting() 이 읽는 모양으로
  function loadSettings(orgId) {
    return select("org_settings", { org_id: "eq." + orgId }).then(function (rows) {
      var s = { orgId: orgId, modules: {} };
      rows.forEach(function (r) {
        if (r.module === "common") Object.assign(s, r.value);
        else s.modules[r.module] = r.value;
      });
      return s;
    });
  }

  global.TodayMeal = global.TodayMeal || {};
  global.TodayMeal.db = {
    isRemote: isRemote, ensureSession: ensureSession, signIn: signIn, signOut: signOut,
    user: function () { return session && session.user; },
    select: select, upsert: upsert, remove: remove, myOrgs: myOrgs, loadSettings: loadSettings,
    uuid: function () {
      if (global.crypto && crypto.randomUUID) return crypto.randomUUID();
      return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, function (c) {
        return (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16);
      });
    }
  };
})(window);
