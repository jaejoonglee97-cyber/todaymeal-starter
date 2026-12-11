/* 오늘한끼 · 이용자 명단 예시와 읽기
 *
 * 이용자 관리(users.js)와 출석·안부확인·식수 집계(meal-data.js)가 같이 써요.
 *   UsersSample.defaults(오늘)  // 이용자 관리 설정의 처음 값 (기관 이름·지역·정원·주민센터 등)
 *   UsersSample.seed(오늘)      // 예시 기관 「한끼노인복지관」 명단 130명 (가린 이름·가짜 연락처만)
 *   UsersSample.local(오늘)     // 이 브라우저에 저장된 명단. 없으면 체험은 예시 명단, 우리 기관 시험은 빈 명단을 만들어 저장해요
 *   UsersSample.empty()         // 빈 명단 (설정은 처음 값)
 *   UsersSample.syncOrg(설정)   // 기관 이름·자치구·정원을 기관 설정 값으로 맞춰요 (이 셋은 기관 설정 한 곳에서만 바꿔요)
 * 오늘은 'YYYY-MM-DD' 글자로 받아요 (TodayMeal.todayYmd()).
 *
 * 예시 명단을 바꾸면 이용자 관리와 출석 화면이 함께 바뀌어요.
 */
(function () {
'use strict';

var KEY = 'ohk-users-v1';   // users-db.js 의 LOCAL_KEY 와 같아요
// 예시 자료(가짜 명단·예시 주민센터)는 체험일 때만 넣어요. 파일 하나짜리(기관 설정 없음)도 예시로 시작해요
var examples = function () { return !window.TodayMeal || TodayMeal.useExamples(); };

var pad = function (n) { return String(n).padStart(2, '0'); };
var fmt = function (d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
var parse = function (s) { var a = s.split('-').map(Number); return new Date(a[0], a[1] - 1, a[2]); };
var addDays = function (s, n) { var d = parse(s); d.setDate(d.getDate() + n); return fmt(d); };
var daysBetween = function (a, b) { return Math.round((parse(b) - parse(a)) / 864e5); };
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
var RANK_TYPE = { 1: '기타', 2: '수급자', 3: '차상위', 4: '기타' };

// 기관 이름·지역·정원은 기관 설정(orgs/default.js 와 기관 설정 화면)에서 읽어요. 이용자 관리에서는 바꾸지 않아요
function orgDefaults() {
  var org = null;
  try { org = window.TodayMeal && TodayMeal.org(); } catch (e) { /* 기관 설정 없음 */ }
  var progs = (org && org.programs) || [];
  var cap = function (k) { var p = progs.find(function (x) { return x.key === k; }); return p ? +p.capacity || 0 : 0; };
  return { name: (org && org.name) || '○○노인복지관', region: (org && org.region) || '○○구',
    cap: { dining: cap('dining'), lunchbox: cap('lunchbox'), sidedish: cap('sidedish') } };
}

function defaults() {
  var o = orgDefaults();
  return {
    orgType: 'senior', orgName: o.name, district: o.region,
    cap: o.cap,
    appr: { dining: { on: false, limit: '', doc: '' }, lunchbox: { on: false, limit: '', doc: '' }, sidedish: { on: false, limit: '', doc: '' } },
    centers: examples() ? [{ dong: '○○1동', phone: '02-0000-0001' }, { dong: '○○2동', phone: '02-0000-0002' },
      { dong: '△△1동', phone: '02-0000-0003' }, { dong: '△△2동', phone: '02-0000-0004' }] : [],
    criteria: {
      1: '생계급여수급자 부적합으로 탈락된 생활이 어려운 독거어르신으로서 실제 부양가족이 없는 자',
      2: '기초생활수급어르신(기준중위소득 48% 이하)',
      3: '실제 부양가족이 없는 차상위 어르신(기준중위소득 50% 이하)',
      4: '기타 구청장이 인정하는 어르신',
    },
    gsheetUrl: '', gsheetAt: '',
  };
}

/* ───────── 예시 명단 (가린 이름·가짜 연락처만) ─────────
 * 예시 기관 「한끼노인복지관」 이야기 (출석·식수 화면이 이 명단을 그대로 읽어요):
 *   경로식당 76명 · 도시락 18명 · 밑반찬 24명 이용 중
 *   선정 절차 4명(경로식당 2명 · 도시락 2명) — 도시락은 이분들이 시작하면 정원 20명이 차요 → 도시락 대기 3명
 *   이번 달 종결 1명(4일 전 시설입소), 지난 종결 4명
 *   한 달 전 거동이 불편해져 경로식당 → 도시락으로 바꾼 분 1명
 *   엿새 전에 경로식당 이용을 시작한 신규 이용자 1명
 */
function seed(today) {
  var rnd = mulberry32(20261014);
  var pick = function (a) { return a[Math.floor(rnd() * a.length)]; };
  var ri = function (a, b) { return a + Math.floor(rnd() * (b - a + 1)); };
  var S = { settings: defaults(), users: [], att: {}, checks: [], changes: [] };
  var sur = ['김', '이', '박', '최', '정', '강', '조', '윤', '장', '임', '한', '오', '서', '신', '권', '황'];
  var start = (+today.slice(0, 4) - 1) + '-01-01';
  var monthStart = today.slice(0, 8) + '01';
  var rows = [];
  var add = function (n, svc, status, extra) { for (var k = 0; k < n; k++) rows.push(Object.assign({ svc: svc, status: status }, extra)); };
  add(76, 'dining', '이용');
  add(17, 'lunchbox', '이용');
  add(1, 'lunchbox', '이용', { moved: true });
  add(24, 'sidedish', '이용');
  [[1, 'dining'], [2, 'lunchbox'], [3, 'dining'], [4, 'lunchbox']].forEach(function (x) { add(1, x[1], '신청', { step: x[0] }); });
  add(3, 'lunchbox', '대기');
  add(1, 'dining', '종결', { endNow: true });
  add(2, 'dining', '종결'); add(1, 'lunchbox', '종결'); add(1, 'sidedish', '종결');
  // 등록 번호가 사업별로 몰리지 않게 섞어요 (씨앗이 같아서 누가 열어도 같은 순서예요)
  for (var i = rows.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)); var tmp = rows[i]; rows[i] = rows[j]; rows[j] = tmp; }
  var fresh = null;
  rows.forEach(function (r, i) {
    var svc = r.moved ? 'dining' : r.svc;
    var general = svc === 'dining' && r.status === '이용' && rnd() < 0.12;
    var rank = general ? '' : pick([2, 2, 2, 3, 3, 1, 4]);
    var u = {
      no: 'M' + pad(i + 1).padStart(4, '0'), name: pick(sur) + '○○',
      birth: ri(1934, 1954) + '-' + pad(ri(1, 12)) + '-' + pad(ri(1, 28)), gender: rnd() < 0.7 ? '여' : '남',
      dong: pick(S.settings.centers).dong, phone: '010-0000-' + pad(i + 1).padStart(4, '0'),
      guardian: rnd() < 0.5 ? '010-0001-' + pad(i + 1).padStart(4, '0') : '',
      svc: svc, type: general ? '일반' : RANK_TYPE[rank], rank: rank ? String(rank) : '', reason: '',
      status: '이용', step: '', applyDate: '', regDate: '', endDate: '', endReason: '',
      mobility: svc !== 'dining', note: '', stepDates: {}, hist: [{ from: '', svc: svc }],
    };
    u.address = S.settings.district + ' ' + u.dong + ' ○○로 ' + ri(10, 99);
    if (u.type === '기타') u.reason = rank === 1 ? '생계급여 탈락, 독거' : '구청장 인정';
    if (u.type === '차상위') u.reason = '차상위, 부양가족 없음';
    if (r.status === '대기') { u.status = '대기'; u.applyDate = addDays(today, -ri(10, 90)); }
    else if (r.status === '신청') {
      u.status = '신청'; u.step = String(r.step); u.applyDate = addDays(today, -ri(5 + (r.step - 1) * 6, 40));
      if (u.step === '1') u.rank = '';
      for (var st = 1; st <= r.step; st++) u.stepDates[st] = addDays(u.applyDate, (st - 1) * 6);
    } else if (r.status === '종결' && !r.endNow) {
      u.regDate = addDays(start, ri(-300, 120));
      u.applyDate = addDays(u.regDate, -ri(14, 40));
      u.status = '종결';
      u.endDate = addDays(u.regDate, ri(60, Math.max(61, daysBetween(u.regDate, monthStart) - 1)));
      u.endReason = pick(['전출', '본인포기', '사망']);
    } else {
      u.regDate = addDays(start, ri(-300, daysBetween(start, today) - 40));
      u.applyDate = addDays(u.regDate, -ri(14, 40));
      if (r.endNow) { u.status = '종결'; u.endDate = addDays(today, -4); u.endReason = '시설입소'; }
      else if (!fresh && svc === 'dining' && !general && i >= 100) fresh = u;
    }
    S.users.push(u);
    // 서비스 변경: 변경일부터 명부·출석부·정원이 새 서비스로 바뀌어요 (users.js 의 changeService 와 같은 기록)
    if (r.moved) {
      var date = addDays(today, -30);
      u.hist.push({ from: date, svc: 'lunchbox' });
      u.svc = 'lunchbox'; u.mobility = true;
      S.changes.push({ id: 'sample-move-1', no: u.no, from: 'dining', to: 'lunchbox', date: date, reason: '거동불편', at: today });
    }
  });
  // 신규 이용자: 엿새 전에 시작했어요 (출석 화면에 '신규' 표시가 보여요)
  if (fresh) { fresh.regDate = addDays(today, -6); fresh.applyDate = addDays(today, -24); }
  return S;
}

// 이 브라우저에 저장된 명단을 바로 읽어요. 없으면 예시 명단을 만들어 저장해요 (이용자 관리를 처음 연 것과 같아요)
// 이용자 관리 설정의 기관 이름·자치구·정원을 기관 설정 값으로 덮어써요
function syncOrg(settings) {
  if (!settings || window.TODAYMEAL_STANDALONE) return settings;   // 파일 하나짜리에는 기관 설정 화면이 없어요
  var o = orgDefaults();
  settings.orgName = o.name;
  settings.district = o.region;
  settings.cap = Object.assign({}, settings.cap, o.cap);
  return settings;
}

function local(today) {
  try {
    var v = JSON.parse(localStorage.getItem(KEY));
    if (v && Array.isArray(v.users)) { syncOrg(v.settings); return v; }
  } catch (e) { /* 저장된 명단이 깨졌으면 예시로 시작해요 */ }
  var S = examples() ? seed(today) : empty();
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* 저장이 막혀 있어도 화면은 그대로 써요 */ }
  return S;
}

function empty() { return { settings: defaults(), users: [], att: {}, checks: [], changes: [] }; }

window.UsersSample = { KEY: KEY, defaults: defaults, seed: seed, empty: empty, local: local, syncOrg: syncOrg };
})();
