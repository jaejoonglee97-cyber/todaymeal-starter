/* 오늘한끼 · 보건증 기록 읽기
 *
 * 보건증은 위생관리 → 보건증 기록 한 곳에서 넣어요. 운영일지(인력관리·교육 이수)는 여기서 읽기만 해요.
 * 운영일지의 조리 인력 명단(기관 설정 → 운영일지)과 이름·직무가 같은 기록을 찾아 붙여요.
 *
 *   HealthRecords.list()             // [{ name, role, issued, expires }] 이 브라우저의 보건증 기록
 *   HealthRecords.find(이름, 직무)     // 이름(과 직무)이 같은 기록. 없으면 null
 *   HealthRecords.status(유효기간, 오늘) // { level: "ok"|"warn"|"danger"|"none", left: 남은 날 }
 *   HealthRecords.example(기준일)      // 예시 기관 보건증 (가린 이름). 위생관리를 처음 열면 이 기록으로 시작해요 (TodayMeal.baseToday())
 *   HealthRecords.mirror(목록)          // 위생관리가 기관 DB에서 읽은 기록의 사본을 남겨요 (운영일지가 읽게)
 * 오늘은 Date 로 받아요 (TodayMeal.today()).
 */
(function () {
  'use strict';

  var STAFF_KEY = 'onulhankki.hygiene.staff';    // 위생관리를 이 브라우저에 저장할 때 (db.js)
  var MIRROR_KEY = 'onulhankki.hygiene.health';  // 위생관리를 기관 DB에 저장할 때 남기는 사본
  var SOON_DAYS = 30;                            // 유효기간이 이만큼 남으면 재검진 알림

  var pad = function (n) { return String(n).padStart(2, '0'); };
  var ymd = function (d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  var parse = function (s) { var a = String(s).split('-').map(Number); return new Date(a[0], a[1] - 1, a[2]); };
  var isDate = function (s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || ''); };
  var read = function (k) { try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return Array.isArray(v) ? v : null; } catch (e) { return null; } };
  var slim = function (p) { return { name: String(p.name || '').trim(), role: p.role || '', issued: p.issued || '', expires: p.expires || '' }; };

  // 예시 기관 조리 인력 보건증. days: 유효기간까지 남은 날 (하나는 지났고, 하나는 곧 끝나요)
  function example(today) {
    var t = today || new Date();
    return [
      { name: '김○○', role: '영양사', days: 140 },
      { name: '고○○', role: '조리사', days: 260 },
      { name: '송○○', role: '조리원', days: 18 },
      { name: '정○○', role: '조리보조원', days: -5 },
      { name: '한○○', role: '배식 봉사자', days: 75 }
    ].map(function (p) {
      var exp = new Date(t.getFullYear(), t.getMonth(), t.getDate() + p.days);
      var iss = new Date(exp.getFullYear() - 1, exp.getMonth(), exp.getDate() + 1);
      return { name: p.name, role: p.role, issued: ymd(iss), expires: ymd(exp) };
    });
  }

  function list() {
    var live = window.TodayMeal && TodayMeal.mode() === 'live';
    var got = live ? read(MIRROR_KEY) : read(STAFF_KEY);
    if (got) return got.map(slim);
    // 위생관리를 아직 열지 않았어요: 체험이면 처음 열 때 쓸 예시 기록과 같은 기록을 보여요 (우리 기관 시험은 빈 목록)
    var examples = window.TodayMeal ? TodayMeal.useExamples() : !live;
    return examples ? example(window.TodayMeal ? TodayMeal.baseToday() : new Date()) : [];
  }

  function find(name, role) {
    var n = String(name || '').trim(), all = list().filter(function (p) { return p.name === n; });
    return all.filter(function (p) { return p.role === role; })[0] || all[0] || null;
  }

  function status(expires, today) {
    if (!isDate(expires)) return { level: 'none', left: null };
    var t = today || new Date(), base = new Date(t.getFullYear(), t.getMonth(), t.getDate());
    var left = Math.round((parse(expires) - base) / 864e5);
    return { level: left < 0 ? 'danger' : left <= SOON_DAYS ? 'warn' : 'ok', left: left };
  }

  function mirror(records) {
    try { localStorage.setItem(MIRROR_KEY, JSON.stringify((records || []).map(slim))); } catch (e) { /* 사본은 못 남겨도 괜찮아요 */ }
  }

  window.HealthRecords = { SOON_DAYS: SOON_DAYS, list: list, find: find, status: status, example: example, mirror: mirror };
})();
