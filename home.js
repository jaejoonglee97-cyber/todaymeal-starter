/* home.js — 홈(index.html): 오늘 무엇을 하면 되는지 보여 줘요
 *
 * 숫자를 여기에 직접 쓰지 않아요. 모두 다른 화면이 남긴 기록에서 읽어요.
 *   출석·결석·식수·안부확인   meal-data.js (MD)          — 출석 체크·안부확인·식수 집계 화면과 같은 기록
 *   오늘 식단·운영일지·검수    meal/store.js (MealStore)  — 식단 작성·운영일지·입고·검수 화면과 같은 기록
 *   보건증 재검진              health-records.js          — 위생관리 → 보건증 기록
 *   보고 마감                  기관 설정 → 보고 주기       (TodayMeal.org().schedules)
 *   사업 이름·정원·요일·단가   기관 설정 → 사업            (MD.PROGRAMS 가 읽어요)
 *
 * 홈에 보이는 것 (위에서부터)
 *   1. 오늘 출석       — 식당 사업의 출석 체크 진행. 버튼은 하나만 (상황에 맞는 다음 할 일)
 *   2. 오늘 챙길 일    — 할 일이 있는 것만 한 줄씩, 급한 것부터. 없으면 "모두 마쳤어요"
 *   3. 오늘 준비할 식수 — 사업별 식수(체크 중이면 예상)와 오늘 식단
 *   4. 바로가기        — 자주 여는 화면 4개
 *   5. 이번 달 식수    — 한 줄 요약. 그래프·비교는 식수 집계 화면에서
 */
(function () {
  'use strict';

  var T = window.TodayMeal, M = window.MD;
  if (!T || !M) return;

  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var num = function (n) { return Number(n || 0).toLocaleString('ko-KR'); };
  var chip = function (c) { return "<span class='chip " + c[0] + "'>" + esc(c[1]) + '</span>'; };
  var icon = function (id) { return "<svg class='icon' aria-hidden='true'><use href='#i-" + id + "'/></svg>"; };
  var TODAY = M.TODAY, ds = M.ymd(TODAY), WEEK = M.WEEK;
  var PROGS = M.PROGRAMS, KEYS = Object.keys(PROGS);
  var MAIN = KEYS.filter(function (k) { return !PROGS[k].delivery; })[0] || KEYS[0];   // 출석 카드에 보일 사업 (식당)
  var KIND = { meal: '일반식', special: '특식', sub: '대체식', off: '쉬는 날' };
  var DAY_NAMES = ['월', '화', '수', '목', '금', '토', '일'];   // 기관 설정의 요일 (월=0 … 일=6)
  var hasPeople = KEYS.some(function (k) { return (M.people[k] || []).length; });
  var dateText = function (d) { return (d.getMonth() + 1) + '월 ' + d.getDate() + '일'; };
  var mask = function (n) { n = String(n || '').trim(); return !n || n.indexOf('○') >= 0 ? n : n.charAt(0) + '○○'; };

  // 그날의 식사 이름: 일반식 · 특식 (노인의날 특식) · 대체식 (한글날) · 쉬는 날
  function kindText(prog, d) {
    var t = M.dayType(prog, d), y = M.ymd(d), name = t === 'special' ? M.SPECIAL_DAYS[y] : M.HOLIDAYS[y];
    return KIND[t] + (name && t !== 'meal' ? ' (' + name + ')' : '');
  }
  function orgProgram(key) { return (T.org().programs || []).filter(function (p) { return p.key === key; })[0]; }
  function daysText(key) {
    var p = orgProgram(key), days = ((p && p.days) || []).map(function (d) { return DAY_NAMES[d]; });
    return days.length ? days.join('·') + '요일에 나가요' : '운영 요일을 정해 주세요';
  }

  // 「박○○ 사회복지사」는 체험용 예시 이름이에요. 우리 기관 시험에서는 빼요
  if (!T.useExamples()) Array.prototype.forEach.call(document.querySelectorAll('.topbar .me'), function (el) { el.remove(); });

  /* ───────── 맨 위: 오늘 날짜와 사업별 식사 ───────── */
  $('todayTitle').textContent = dateText(TODAY) + ' ' + WEEK[TODAY.getDay()] + '요일';
  $('todaySub').textContent = KEYS.map(function (k) { return PROGS[k].name + ' ' + kindText(k, TODAY); }).join(' · ') || '운영하는 사업이 없어요';

  /* ───────── 1. 오늘 출석 ───────── */
  function attendance() {
    var p = PROGS[MAIN], numHtml = '', tally = '', action = '', state = null;
    var go = function (href, text, primary) { action = "<a class='btn " + (primary ? 'btn-primary' : 'btn-line') + "' href='" + esc(href) + "'>" + esc(text) + '</a>'; };
    if (p) $('att-title').textContent = p.name + ' 출석';
    if (M.mode === 'live') {
      numHtml = "<span class='t-card'>출석·식수는 1.1에서 기관 DB와 연결해요</span>";
      tally = esc(M.notice);
      go('users.html', '이용자 관리 열기', true);
    } else if (!p) {
      numHtml = "<span class='t-card'>운영하는 사업이 아직 없어요</span>";
      tally = '기관 설정 → 사업에서 운영하는 사업을 켜요.';
      go('settings.html#programs', '기관 설정 열기', true);
    } else if (!hasPeople) {
      numHtml = "<span class='t-card'>이용 중인 어르신이 아직 없어요</span>";
      tally = '이용자 관리에 어르신을 넣으면 여기서 오늘 출석 체크를 시작해요.';
      go('users.html', '이용자 관리 열기', true);
    } else if (M.dayType(MAIN, TODAY) === 'off') {
      numHtml = "<span class='t-card'>오늘은 " + esc(p.name) + ' 쉬는 날이에요</span>';
      for (var d = M.addDays(TODAY, 1), k = 0; k < 14; k++, d = M.addDays(d, 1)) {
        if (M.dayType(MAIN, d) !== 'off') { tally = '다음 식사는 ' + M.mdw(d) + ' ' + esc(kindText(MAIN, d)) + '이에요.'; break; }
      }
      state = ['chip-none', '쉬는 날'];
      go('attendance.html', '출석 체크 열기', false);
    } else {
      var c = M.dayCounts(MAIN, TODAY), total = c.P + c.A + c.N, checked = c.P + c.A, done = M.isConfirmed(MAIN, TODAY);
      var bar = $('attBar');
      bar.setAttribute('aria-valuemax', total);
      bar.setAttribute('aria-valuenow', checked);
      bar.setAttribute('aria-valuetext', total + '명 중 ' + checked + '명 체크');
      bar.firstElementChild.style.width = (total ? Math.round(checked / total * 100) : 0) + '%';
      $('attProgress').hidden = false;
      numHtml = "<span class='display-l'>" + num(checked) + '</span><small>/ ' + num(total) + '명 체크했어요</small>';
      tally = chip(['chip-ok', '출석 ' + num(c.P) + '명']) + chip(['chip-danger', '결석 ' + num(c.A) + '명']) + chip(['chip-none', '미체크 ' + num(c.N) + '명']);
      if (done) { state = ['chip-ok', '식수 확정']; go('attendance.html', '출석 기록 보기', false); }
      else if (!c.N) { state = ['chip-ok', '체크 끝']; go('attendance.html', '식수 확정하러 가기', true); }
      else if (checked) { state = ['chip-warn', '체크 중']; go('attendance.html', '출석 체크 이어 하기', true); }
      else { state = ['chip-none', '시작 전']; go('attendance.html', '출석 체크 시작하기', true); }
    }
    $('attNum').innerHTML = numHtml;
    $('attTally').innerHTML = tally;
    $('attAction').innerHTML = action;
    if (state) { $('attState').className = 'chip ' + state[0]; $('attState').textContent = state[1]; $('attState').hidden = false; }
  }

  /* ───────── 3. 오늘 준비할 식수 ─────────
   * 체크가 끝나지 않은 사업은 "출석 + 아직 체크하지 않은 분"을 예상 식수로 보여 줘요 (조리실이 미리 준비하게). */
  function meals() {
    var total = 0, guess = false, counted = false;
    $('progList').innerHTML = KEYS.map(function (k) {
      var p = PROGS[k], t = M.dayType(k, TODAY), n = null, st;
      if (t === 'off') st = ['chip-none', M.HOLIDAYS[ds] ? '쉬는 날 (' + M.HOLIDAYS[ds] + ')' : daysText(k)];
      else {
        var c = M.dayCounts(k, TODAY);
        if (!(c.P + c.A + c.N)) st = ['chip-none', '이용자 없음'];
        else if (M.isConfirmed(k, TODAY)) { n = c.meals; st = ['chip-ok', '확정']; }
        else if (!c.N) { n = c.meals; st = ['chip-ok', p.delivery ? '전달 체크 끝' : '체크 끝']; }
        else { n = c.meals + c.N; guess = true; st = ['chip-warn', (p.delivery ? '전달 체크 중' : '체크 중') + ' · 예상']; }
      }
      if (n != null) { total += n; counted = true; }
      return "<li id='row-" + esc(k) + "'><span>" + esc(p.name) + '</span>' + (n == null ? '' : '<b>' + num(n) + '식</b>') + chip(st) + '</li>';
    }).join('') || '<li>운영하는 사업이 없어요</li>';
    // 셀 사업이 하나도 없으면(쉬는 날·이용자 없음) 0식 대신 빈 표시
    $('mealTotal').innerHTML = counted ? num(total) + '식' : "<span aria-hidden='true'>—</span><span class='sr-only'>오늘 셀 식수가 없어요</span>";
    if (guess) $('mealTotal').insertAdjacentHTML('afterend', "<p class='t-caption'>체크 중인 사업은 아직 체크하지 않은 분까지 넣은 예상 식수예요.</p>");
  }
  function menu(store) {
    var text = $('menuText'), note = $('menuNote');
    if (!store) { text.textContent = '식단을 읽지 못했어요.'; note.innerHTML = "<a class='more' href='meals.html'>식단 작성에서 확인하기" + icon('chev') + '</a>'; return; }
    var order = [MAIN].concat(KEYS.filter(function (k) { return k !== MAIN; })), found = null;
    order.some(function (k) {
      var t = M.dayType(k, TODAY);
      if (t === 'off') return false;
      var rec = MealStore.getMenu(k, ds, t === 'sub' ? 'sub' : 'lunch');
      if (rec && rec.items && rec.items.length) { found = { k: k, rec: rec }; return true; }
      return false;
    });
    if (!found) {
      var off = KEYS.every(function (k) { return M.dayType(k, TODAY) === 'off'; });
      text.textContent = off ? '오늘은 식사가 없어요.' : '오늘 식단이 아직 없어요.';
      note.innerHTML = off ? '' : "<a class='more' href='meals.html'>식단 작성에서 넣기" + icon('chev') + '</a>';
      return;
    }
    $('menuTitle').textContent = '오늘 식단 · ' + PROGS[found.k].name + ' ' + kindText(found.k, TODAY);
    text.textContent = found.rec.items.join(' · ');
    note.innerHTML = (found.rec.kcal ? "<span class='t-caption'>" + num(found.rec.kcal) + 'kcal</span>' : '') + "<a class='more' href='meals.html'>식단·조리계획서 보기" + icon('chev') + '</a>';
  }

  /* ───────── 2. 오늘 챙길 일 ─────────
   * 한 줄 = { icon, title, sub, chip, href, rank }. rank 가 작을수록 위에 보여요 (0 기한 지남 … 3 미리 챙길 일). */
  var open = M.checks.filter(function (c) { return c.stage !== 'done'; });
  var late = open.filter(function (c) { return c.stage !== 'agency' && M.checkDue(c).left < 0; });
  var waiting = open.filter(function (c) { return c.stage === 'agency'; });

  // 보고 마감: 월·분기·반기는 회계연도 시작 월부터 나눈 기간이 끝난 다음 달 due 일, 연은 다음 해 1월 due 일
  function nextDue(s, fy) {
    var span = { '월': 1, '분기': 3, '반기': 6, '연': 12 }[s.cycle];
    if (!span) return null;
    var base = TODAY.getFullYear() * 12 + TODAY.getMonth(), first = s.cycle === '연' ? 0 : (fy - 1);
    for (var e = base - 13; e <= base + 13; e++) {                       // e: 기간이 끝나는 달 (연*12 + 월)
      if ((((e - first + 1) % span) + span) % span !== 0) continue;
      var y = Math.floor((e + 1) / 12), m = (e + 1) % 12;
      var last = new Date(y, m + 1, 0).getDate(), date = new Date(y, m, Math.min(Math.max(Number(s.due) || 1, 1), last));
      if (M.dayDiff(date, TODAY) < 0) continue;
      var start = e - span + 1, sm = ((start % 12) + 12) % 12, idx = Math.floor((((start - first) % 12) + 12) % 12 / span);
      var label = s.cycle === '월' ? (sm + 1) + '월' : s.cycle === '분기' ? (idx + 1) + '분기' : s.cycle === '반기' ? (idx ? '하반기' : '상반기') : Math.floor(e / 12) + '년';
      return { date: date, label: label, left: M.dayDiff(date, TODAY), remind: Number(s.remind) || 0 };
    }
    return null;
  }
  var deadlines = (function () {
    var org = T.org(), fy = Number(org.fyStart) || 1;
    return (org.schedules || []).map(function (s) { var d = nextDue(s, fy); return d && { name: s.name, date: d.date, label: d.label, left: d.left, remind: d.remind }; })
      .filter(Boolean).sort(function (a, b) { return a.date - b.date; });
  })();

  function todoRows(store) {
    var rows = [];

    // 안부확인: 급한 분 이름 두 분까지
    if (open.length) {
      var sorted = open.slice().sort(function (a, b) { return (M.STAGE_ORDER[a.stage] - M.STAGE_ORDER[b.stage]) || (M.checkDue(a).left - M.checkDue(b).left); });
      var names = sorted.slice(0, 2).map(function (c) { var p = M.personById(c.prog, c.personId); return (mask(p && p.name) || '이름 없음') + ' 님'; });
      var rest = open.length - late.length - waiting.length;
      rows.push({ icon: 'phone', title: '안부확인할 어르신 ' + open.length + '명',
        sub: names.join(' · ') + (open.length > 2 ? ' 외 ' + (open.length - 2) + '명' : '') + (waiting.length ? ' · 동주민센터 회신 대기 ' + waiting.length + '명' : ''),
        chip: late.length ? ['chip-danger', '기한 지남 ' + late.length + '명'] : rest ? ['chip-warn', '오늘 연락 ' + rest + '명'] : ['chip-none', '회신 대기'],
        href: open.length === 1 ? 'welfare-check.html#case-' + encodeURIComponent(open[0].id) : 'welfare-check.html', rank: late.length ? 0 : 1 });
    }

    // 보고 마감: 기관 설정에서 정한 "며칠 전 알림" 안에 들어온 것만
    deadlines.filter(function (a) { return a.left <= a.remind; }).forEach(function (a) {
      rows.push({ icon: 'cal', title: a.name + ' 마감', sub: a.label + ' 몫을 ' + M.mdw(a.date) + '까지 내요',
        chip: [a.left <= 3 ? 'chip-danger' : 'chip-warn', a.left ? 'D-' + a.left : '오늘 마감'], href: 'budget.html', rank: a.left <= 3 ? 1 : 3 });
    });

    // 빠진 기록: 최근 일주일(어제까지) 중 이용자가 있던 날
    var noConfirm = [], noLog = [], keepsLog = {}, from = M.addDays(TODAY, -7);
    KEYS.forEach(function (k) { keepsLog[k] = !!store && Object.keys(MealStore.logs(k, M.ymd(M.addDays(TODAY, -60)), ds)).length > 0; });
    for (var d = from; M.dayDiff(d, TODAY) < 0; d = M.addDays(d, 1)) {
      KEYS.forEach(function (k) {
        var t = M.dayType(k, d);
        if (t === 'off' || !M.activePeople(k, d).length) return;
        if (!M.isConfirmed(k, d)) noConfirm.push({ k: k, d: d });
        // 운영일지는 식사를 차리는 날(일반식·특식)에 써요. 대체식은 전날 나눠 드려서 그날 일지가 없어요
        if (keepsLog[k] && M.isWorkType(t) && !MealStore.getLog(k, M.ymd(d))) noLog.push({ k: k, d: d });
      });
    }
    var days = function (list) {
      var seen = {}, out = [];
      list.forEach(function (x) { var y = M.ymd(x.d); if (!seen[y]) { seen[y] = 1; out.push(x.d); } });
      return out;
    };
    var dateList = function (ds2) { return ds2.slice(0, 3).map(M.mdw).join(', ') + (ds2.length > 3 ? ' 외 ' + (ds2.length - 3) + '일' : ''); };
    if (noConfirm.length) {
      var nc = days(noConfirm);
      rows.push({ icon: 'check', title: '식수를 확정하지 않은 날 ' + nc.length + '일', sub: dateList(nc), chip: ['chip-warn', '확정 필요'],
        href: 'attendance.html?date=' + M.ymd(nc[0]), rank: 2 });
    }
    if (noLog.length) {
      var nl = days(noLog);
      rows.push({ icon: 'book', title: '운영일지를 쓰지 않은 날 ' + nl.length + '일', sub: dateList(nl), chip: ['chip-warn', '작성 필요'],
        href: 'daily-log.html?date=' + M.ymd(nl[0]), rank: 2 });
    }

    // 보건증: 유효기간이 지났거나 30일 안에 끝나는 사람
    if (window.HealthRecords) {
      var due = HealthRecords.list().map(function (p) { return { p: p, s: HealthRecords.status(p.expires, TODAY) }; })
        .filter(function (x) { return x.s.level === 'danger' || x.s.level === 'warn'; })
        .sort(function (a, b) { return a.s.left - b.s.left; });
      if (due.length) {
        var gone = due.filter(function (x) { return x.s.level === 'danger'; }).length;
        rows.push({ icon: 'shield', title: '보건증 재검진 ' + due.length + '명',
          sub: due.slice(0, 2).map(function (x) { return x.p.name + ' ' + x.p.role + ' ' + (x.s.left < 0 ? '기한 지남' : x.s.left ? 'D-' + x.s.left : '오늘까지'); }).join(' · '),
          chip: gone ? ['chip-danger', '기한 지남 ' + gone + '명'] : ['chip-warn', HealthRecords.SOON_DAYS + '일 안'], href: 'hygiene.html#health', rank: gone ? 0 : 3 });
      }
    }

    // 검수: 오늘, 또는 사흘 안에 "확인 필요·부적합"이 나온 품목
    if (store) {
      var bad = function (r) { return (r.items || []).filter(function (i) { return i.status === 'warn' || i.status === 'bad'; }); };
      var recent = MealStore.inspections().filter(function (r) { return r.date <= ds && M.dayDiff(TODAY, M.parseYmd(r.date)) <= 3 && bad(r).length; });
      if (recent.length) {
        var r0 = recent[0], it = bad(r0)[0], count = recent.reduce(function (s, r) { return s + bad(r).length; }, 0);
        rows.push({ icon: 'box', title: '검수에서 확인할 품목 ' + count + '개',
          sub: (r0.date === ds ? '오늘' : M.mdw(M.parseYmd(r0.date))) + ' ' + (r0.vendor || '') + ' · ' + it.name + (it.note ? ' (' + it.note + ')' : ''),
          chip: [bad(r0).some(function (i) { return i.status === 'bad'; }) ? 'chip-danger' : 'chip-warn', '확인 필요'], href: 'receiving.html', rank: 3 });
      }
    }

    return rows.map(function (r, i) { r.i = i; return r; }).sort(function (a, b) { return (a.rank - b.rank) || (a.i - b.i); });
  }
  function todo(store) {
    var rows = todoRows(store);
    $('todo-title').textContent = rows.length ? '오늘 챙길 일 ' + rows.length + '가지' : '오늘 챙길 일';
    $('todoList').innerHTML = rows.length ? rows.map(function (r) {
      return "<li><a class='todo-row' href='" + esc(r.href) + "'>" +
        "<span class='circle'>" + icon(r.icon) + '</span>' +
        "<span class='todo-text'><span class='todo-title'>" + esc(r.title) + "</span><span class='todo-sub'>" + esc(r.sub) + '</span></span>' +
        chip(r.chip) + icon('chev') + '</a></li>';
    }).join('') : "<li class='todo-done'><span class='circle'>" + icon('done') + "</span><span class='todo-text'>" +
      (hasPeople ? "<span class='todo-title'>오늘 챙길 일을 모두 마쳤어요</span><span class='todo-sub'>안부확인·빠진 기록·마감·보건증·검수를 살펴봤어요.</span>"
        : "<span class='todo-title'>아직 챙길 일이 없어요</span><span class='todo-sub'>어르신과 기록이 쌓이면 안부확인·빠진 기록·마감 같은 할 일이 여기에 떠요.</span>") + '</span></li>';
  }

  /* ───────── 5. 이번 달 식수 (식수 집계 화면과 같은 계산) ───────── */
  function month() {
    var P = PROGS[MAIN];
    if (!P || !hasPeople || M.mode === 'live') { $('monthNum').textContent = '식수 집계 보기'; $('monthSub').textContent = '기간별 식수와 계획 대비를 봐요.'; return; }
    var meals = 0, closed = 0, closedMeals = 0;
    for (var d = new Date(TODAY.getFullYear(), TODAY.getMonth(), 1); M.dayDiff(d, TODAY) <= 0; d = M.addDays(d, 1)) {
      if (M.dayType(MAIN, d) === 'off' || !M.activePeople(MAIN, d).length) continue;
      var c = M.dayCounts(MAIN, d), isToday = M.dayDiff(d, TODAY) === 0;
      if (!c.P && !c.A && !isToday) continue;   // 기록이 없는 날
      meals += c.meals;
      if (!(isToday && !M.isConfirmed(MAIN, d))) { closed++; closedMeals += c.meals; }
    }
    $('monthLabel').textContent = (TODAY.getMonth() + 1) + '월 ' + P.name + ' 식수';
    $('monthNum').textContent = num(meals) + '식';
    $('monthSub').textContent = closed ? '하루 평균 ' + num(Math.round(closedMeals / closed)) + '식 · 계획 ' + num(P.plan) + '식 · 식수 집계에서 자세히' : '아직 출석 기록이 없어요 · 식수 집계에서 자세히';
  }

  /* ───────── 그리기 ───────── */
  attendance(); meals(); todo(null); month();
  if (M.mode === 'live') $('homeFoot').textContent = '출석·식수는 아직 기관 DB에 연결하지 않았어요(1.1). 홈의 출석 숫자는 비어 있어요.';
  else $('homeFoot').textContent = '홈의 숫자는 출석 체크·안부확인·식단·검수·보건증 기록에서 계산해요. 기록은 이 브라우저에 저장돼요.';

  var loaded = window.MealStore ? MealStore.load().then(function () {
    // 식단 작성을 아직 안 열었어도 체험 중이면 예시 식단을 넣어요 (식단 작성 화면과 같은 예시)
    if (window.MealSample && window.MealUI && MealStore.isEmpty() && T.useExamples()) return MealSample.seed();
  }).then(function () { return true; }, function (e) { if (window.console) console.error(e); return false; }) : Promise.resolve(false);
  loaded.then(function (store) { menu(store); todo(store); });
})();
