/* home.js — 홈(index.html)의 숫자를 실제 기록에서 계산해요
 *
 * 숫자를 여기에 직접 쓰지 않아요. 모두 다른 화면이 남긴 기록에서 읽어요.
 *   출석·결석·식수·안부확인   meal-data.js (MD)          — 출석 체크·안부확인·식수 집계 화면과 같은 기록
 *   오늘 식단·운영일지·검수    meal/store.js (MealStore)  — 식단 작성·운영일지·입고·검수 화면과 같은 기록
 *   보고 마감                  기관 설정 → 보고 주기       (TodayMeal.org().schedules)
 *   사업 이름·정원·요일·단가   기관 설정 → 사업            (MD.PROGRAMS 가 읽어요)
 * 체험 중이면 예시 기관 기록, 우리 기관 시험이면 이 브라우저에 넣은 기록이 보여요.
 */
(function () {
  'use strict';

  var T = window.TodayMeal, M = window.MD;
  if (!T || !M) return;

  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var num = function (n) { return Number(n || 0).toLocaleString('ko-KR'); };
  var TODAY = M.TODAY, ds = M.ymd(TODAY), WEEK = M.WEEK;
  var PROGS = M.PROGRAMS, KEYS = Object.keys(PROGS);
  var MAIN = KEYS.filter(function (k) { return !PROGS[k].delivery; })[0] || KEYS[0];   // 맨 위 노란 띠에 보일 사업 (식당)
  var KIND = { meal: '일반식', special: '특식', sub: '대체식', off: '쉬는 날' };
  var STEP = { call: '1단계 전화', visit: '2단계 방문', agency: '3단계 동주민센터' };
  var DAY_NAMES = ['월', '화', '수', '목', '금', '토', '일'];   // 기관 설정의 요일 (월=0 … 일=6)
  var hasPeople = KEYS.some(function (k) { return (M.people[k] || []).length; });
  var dateText = function (d) { return (d.getMonth() + 1) + '월 ' + d.getDate() + '일'; };
  var mask = function (n) { n = String(n || '').trim(); return !n || n.indexOf('○') >= 0 ? n : n.charAt(0) + '○○'; };
  var link = function (href, text, cls) { return "<a class='btn " + cls + "' href='" + esc(href) + "'>" + esc(text) + '</a>'; };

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

  /* ───────── 위쪽: 이름표·결석 배지 ───────── */
  // 「박○○ 사회복지사」는 체험용 예시 이름이에요. 우리 기관 시험에서는 빼요
  if (!T.useExamples()) Array.prototype.forEach.call(document.querySelectorAll('.topbar .me'), function (el) { el.remove(); });
  var absent = KEYS.reduce(function (s, k) { return s + (M.dayType(k, TODAY) === 'off' ? 0 : M.dayCounts(k, TODAY).A); }, 0);
  if (absent) {
    $('absentBadge').textContent = '결석 ' + absent;
    $('absentBadge').setAttribute('aria-label', '오늘 결석·미수령 ' + absent + '명');
    $('absentBadge').hidden = false;
  }

  /* ───────── 노란 띠: 오늘 출석 체크 ───────── */
  function hero() {
    var p = PROGS[MAIN], title, tally = '', actions = [];
    $('heroDate').textContent = dateText(TODAY) + ' ' + WEEK[TODAY.getDay()] + '요일' + (p ? ' · ' + p.name + ' ' + kindText(MAIN, TODAY) : '');
    if (M.mode === 'live') {
      title = '출석·식수는<br>1.1에서 연결해요';
      tally = esc(M.notice);
      actions.push(link('users.html', '이용자 관리 열기', 'btn-primary'));
    } else if (!p) {
      title = '운영하는 사업이<br>아직 없어요';
      tally = '기관 설정 → 사업에서 운영하는 사업을 켜요.';
      actions.push(link('settings.html#programs', '기관 설정 열기', 'btn-primary'));
    } else if (!hasPeople) {
      title = '아직 이용 중인<br>어르신이 없어요';
      tally = '이용자 관리에서 어르신을 넣으면 오늘 출석 체크가 여기에 보여요.';
      actions.push(link('users.html', '이용자 관리 열기', 'btn-primary'));
    } else if (M.dayType(MAIN, TODAY) === 'off') {
      title = '오늘은 ' + esc(p.name) + '<br>쉬는 날이에요';
      for (var d = M.addDays(TODAY, 1), k = 0; k < 14; k++, d = M.addDays(d, 1)) {
        if (M.dayType(MAIN, d) !== 'off') { tally = '다음 식사는 ' + M.mdw(d) + ' ' + esc(kindText(MAIN, d)) + '이에요.'; break; }
      }
      actions.push(link('attendance.html', '출석 체크', 'btn-primary'), link('attendance.html#book', '월간 수령부 보기', 'btn-dark'));
    } else {
      var c = M.dayCounts(MAIN, TODAY), total = c.P + c.A + c.N, checked = c.P + c.A;
      var pct = total ? Math.round(checked / total * 100) : 0;
      title = M.isConfirmed(MAIN, TODAY) ? '오늘 식수를<br>' + num(c.meals) + '식으로 확정했어요'
        : checked ? '오늘 출석 체크가<br>' + num(checked) + '명까지 왔어요' : '오늘 출석 체크를<br>시작해 주세요';
      var bar = $('heroBar');
      bar.setAttribute('aria-valuemax', total);
      bar.setAttribute('aria-valuenow', checked);
      bar.firstElementChild.style.width = pct + '%';
      $('heroBarText').textContent = num(total) + '명 중 ' + num(checked) + '명 체크 · ' + pct + '%';
      $('heroProgress').hidden = false;
      tally = "<span class='chip chip-ok'>출석 " + num(c.P) + "명</span><span class='chip chip-danger'>결석 " + num(c.A) + "명</span><span class='chip chip-none'>미체크 " + num(c.N) + '명</span>';
      actions.push(link('attendance.html', '출석 체크', 'btn-primary'), link('attendance.html#book', '월간 수령부 보기', 'btn-dark'));
    }
    $('hero-title').innerHTML = title;
    $('heroTally').innerHTML = tally;
    $('heroActions').innerHTML = actions.join('');
  }

  /* ───────── 빨간 숫자 카드: 오늘 식수 ───────── */
  function count() {
    var total = 0, lines = [];
    KEYS.forEach(function (k) {
      if (M.dayType(k, TODAY) === 'off') return;
      var c = M.dayCounts(k, TODAY);
      total += c.meals;
      lines.push(esc(PROGS[k].name) + ' ' + num(c.meals) + '식' + (!M.isConfirmed(k, TODAY) && c.N ? ' (체크 중)' : ''));
    });
    $('countNum').innerHTML = num(total) + '<small>식</small>';
    $('countSub').innerHTML = lines.length ? lines.join('<br>') : '오늘은 식사가 없어요';
  }

  /* ───────── 오늘 챙길 일: 안부확인 ───────── */
  var open = M.checks.filter(function (c) { return c.stage !== 'done'; });
  var late = open.filter(function (c) { return c.stage !== 'agency' && M.checkDue(c).left < 0; });
  var waiting = open.filter(function (c) { return c.stage === 'agency'; });
  function welfareCard() {
    var rest = open.length - late.length - waiting.length, parts = [];
    if (late.length) parts.push('기한이 지난 분이 ' + late.length + '명이에요');
    if (rest) parts.push('오늘 연락할 분이 ' + rest + '명이에요');
    if (waiting.length) parts.push('동주민센터 회신을 기다리는 분이 ' + waiting.length + '명이에요');
    $('tWelfare').innerHTML = open.length ? '안부확인할<br>어르신 ' + open.length + '명' : '안부확인할<br>어르신이 없어요';
    $('tWelfareText').textContent = parts.length ? parts.join('. ') + '.' : '결석·미수령인데 사유를 모르면 여기에 떠요.';
  }

  /* ───────── 오늘 챙길 일: 보고 마감 (기관 설정 → 보고 주기) ─────────
   * 월·분기·반기는 회계연도 시작 월부터 나눈 기간이 끝난 다음 달 due 일, 연은 다음 해 1월 due 일이 마감이에요. */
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
  function dueCard() {
    var a = deadlines[0];
    if (!a) {
      $('tDue').innerHTML = '마감 일정이<br>없어요';
      $('tDueText').textContent = '기관 설정 → 보고 주기에서 보고서 마감일을 넣어요.';
      $('tDueLink').href = 'settings.html#schedule';
      return;
    }
    $('tDue').innerHTML = esc(a.name) + '<br>' + (a.left ? 'D-' + a.left : '오늘 마감');
    var next = deadlines[1];
    $('tDueText').textContent = a.label + ' 몫을 ' + dateText(a.date) + '까지 내요.' + (next ? ' 다음은 ' + next.name + ' (' + M.md(next.date) + ')이에요.' : '');
  }

  /* ───────── 안부확인 기다리는 어르신 ───────── */
  function people() {
    var list = open.slice().sort(function (a, b) {
      return (M.STAGE_ORDER[a.stage] - M.STAGE_ORDER[b.stage]) || (M.checkDue(a).left - M.checkDue(b).left);
    }).slice(0, 4);
    if (!list.length) { $('people').innerHTML = "<p class='muted'>지금 안부확인을 기다리는 어르신이 없어요.</p>"; return; }
    var tints = ['tint-e', 'tint-a', 'tint-b', 'tint-c'];
    $('people').innerHTML = list.map(function (c, i) {
      var p = M.personById(c.prog, c.personId), name = mask(p && p.name) || '이름 없음', due = M.checkDue(c);
      var why = (c.prog !== MAIN && PROGS[c.prog] ? PROGS[c.prog].name + ' · ' : '') + (c.note || M.md(M.parseYmd(c.since)) + '부터 결석');
      return "<article class='card person'>" +
        "<span class='name-circle " + tints[i % tints.length] + "' aria-hidden='true'>" + esc(name.charAt(0)) + '</span>' +
        "<span class='chip " + due.cls + " step'>" + esc(due.text) + '</span>' +
        "<p class='name'>" + esc(name) + ' 님</p>' +
        "<p class='t-label muted'>" + esc(STEP[c.stage] || '') + '</p>' +
        '<p>' + esc(why) + '</p>' +
        "<a class='btn btn-line' href='welfare-check.html#case-" + encodeURIComponent(c.id) + "'><svg class='icon' aria-hidden='true'><use href='#i-plus'/></svg>기록하기</a>" +
        '</article>';
    }).join('');
  }

  /* ───────── 안부확인 현황 · 사업별 오늘 현황 ───────── */
  function side() {
    var mon = ds.slice(0, 7);
    var rest = open.filter(function (c) { return late.indexOf(c) < 0 && waiting.indexOf(c) < 0; });
    var done = M.checks.filter(function (c) { return c.stage === 'done' && String(c.doneAt || '').slice(0, 7) === mon; }).length;
    var rows = [
      ['chip-danger', '기한 지남', '전화·방문 기한이 지났어요', late.length],
      ['chip-warn', '진행 중', '전화 · 방문', rest.length],
      ['chip-danger', '회신 대기', '동주민센터', waiting.length],
      ['chip-ok', '완료', '이번 달', done]
    ];
    $('welfareList').innerHTML = rows.map(function (r) {
      return "<li><span><span class='chip " + r[0] + "'>" + r[1] + '</span> ' + r[2] + '</span><b>' + r[3] + "<small class='t-label'>건</small></b></li>";
    }).join('');

    $('todayRows').innerHTML = KEYS.map(function (k) {
      var p = PROGS[k], t = M.dayType(k, TODAY), meals = '-', chip;
      if (t === 'off') chip = ['chip-none', M.HOLIDAYS[ds] ? '쉬는 날 (' + M.HOLIDAYS[ds] + ')' : daysText(k)];
      else {
        var c = M.dayCounts(k, TODAY), total = c.P + c.A + c.N;
        if (!total) chip = ['chip-none', '이용자 없음'];
        else {
          meals = num(c.meals) + '식';
          chip = M.isConfirmed(k, TODAY) ? ['chip-ok', '식수 확정']
            : c.N ? ['chip-warn', p.delivery ? '전달 체크 중' : '체크 중']
            : ['chip-ok', p.delivery ? '전달 체크 끝' : '체크 끝 · 확정 전'];
        }
      }
      return "<tr id='row-" + esc(k) + "'><td>" + esc(p.name) + "</td><td class='num'>" + meals + "</td><td><span class='chip " + chip[0] + "'>" + esc(chip[1]) + '</span></td></tr>';
    }).join('') || "<tr><td colspan='3'>운영하는 사업이 없어요</td></tr>";
  }

  /* ───────── 식수 집계 (주·월·분기) ───────── */
  var state = { period: 'month', prog: MAIN };
  function rangeFrom(period) {
    var y = TODAY.getFullYear(), m = TODAY.getMonth();
    if (period === 'week') return M.addDays(TODAY, -((TODAY.getDay() + 6) % 7));
    if (period === 'quarter') {
      var fy = Number(T.org().fyStart) || 1, back = (((m - (fy - 1)) % 3) + 3) % 3;
      return new Date(y, m - back, 1);
    }
    return new Date(y, m, 1);
  }
  function analyze(prog, from) {
    var P = PROGS[prog], out = { days: [], meals: 0, mealsClosed: 0, closed: 0, P: 0, A: 0, si: 0, gu: 0, today: false };
    if (!P) return out;
    for (var d = from; M.dayDiff(d, TODAY) <= 0; d = M.addDays(d, 1)) {
      var t = M.dayType(prog, d), isToday = M.dayDiff(d, TODAY) === 0;
      if (t === 'off') { out.days.push({ d: d, off: true }); continue; }
      var pres = 0, abs = 0, ppl = M.activePeople(prog, d);
      if (!ppl.length) { out.days.push({ d: d, none: true, t: t }); continue; }   // 이용자가 없던 날
      ppl.forEach(function (x) {
        var r = M.getRecord(x, d);
        if (!r) return;
        if (r.s !== 'P') { abs++; return; }
        pres++;
        if (x.fund !== '시·구') return;
        if (t === 'special' && prog !== 'sidedish') { out.si += M.SPECIAL_PRICE.si; out.gu += M.SPECIAL_PRICE.gu; }
        else { out.si += P.price * M.SI_RATE; out.gu += P.price * (1 - M.SI_RATE); }
      });
      if (!pres && !abs && !isToday) { out.days.push({ d: d, none: true, t: t }); continue; }   // 기록이 없는 날
      var v = pres + M.getExtra(prog, d), running = isToday && !M.isConfirmed(prog, d);
      out.days.push({ d: d, t: t, v: v, rate: pres + abs ? pres / (pres + abs) : null, today: running });
      out.meals += v; out.P += pres; out.A += abs;
      if (running) out.today = true; else { out.mealsClosed += v; out.closed++; }
    }
    return out;
  }
  function stats() {
    var P = PROGS[state.prog], from = rangeFrom(state.period), s = analyze(state.prog, from);
    var name = P ? P.name : '', plan = P ? P.plan : 0, deliv = P && P.delivery;
    $('statRange').textContent = from.getFullYear() + '년 ' + dateText(from) + ' ~ ' + dateText(TODAY) + (name ? ' · ' + name : '');
    $('sMeals').innerHTML = num(s.meals) + "<span class='unit'>식</span>";
    var ratio = s.closed && plan ? s.mealsClosed / (plan * s.closed) : null;
    $('sMealsSub').innerHTML = (ratio == null ? '' : "<span class='chip " + (ratio >= 0.9 ? 'chip-ok' : 'chip-warn') + "'>계획 대비 " + Math.round(ratio * 100) + '%</span>') +
      "<span class='t-caption'>" + (s.closed || s.today ? '운영 ' + (s.closed + (s.today ? 1 : 0)) + '일' + (s.today ? ' (오늘 진행 중)' : '') : '아직 출석 기록이 없어요') + '</span>';
    var avg = s.closed ? Math.round(s.mealsClosed / s.closed) : 0, diff = avg - plan;
    $('sAvg').innerHTML = num(avg) + "<span class='unit'>식</span>";
    $('sAvgSub').innerHTML = !s.closed || !plan ? '' : diff < 0 ? "<span class='chip chip-warn'>계획 " + plan + '식보다 ' + (-diff) + '식 적음</span>'
      : "<span class='chip chip-ok'>계획 " + plan + '식' + (diff ? '보다 ' + diff + '식 많음' : '과 같음') + '</span>';
    var rate = s.P + s.A ? s.P / (s.P + s.A) * 100 : null, word = deliv ? '전달률' : '출석률';
    $('sRate').parentNode.querySelector('h3').textContent = word;
    $('sRate').innerHTML = rate == null ? '—' : rate.toFixed(1) + "<span class='unit'>%</span>";
    $('sRateMeter').firstElementChild.style.width = (rate || 0) + '%';
    $('sRateMeter').setAttribute('aria-label', word + ' ' + (rate == null ? '기록 없음' : rate.toFixed(1) + '%'));
    $('sCost').innerHTML = num(Math.round((s.si + s.gu) / 10000)) + "<span class='unit'>만원</span>";
    $('sCostSub').innerHTML = "<span class='t-caption'>시 " + num(Math.round(s.si / 10000)) + '만원 · 구 ' + num(Math.round(s.gu / 10000)) + '만원 · 1식 ' + num(P ? P.price : 0) + '원</span>';
    chart(s, plan, name);
  }

  /* ───────── 일별 식수 막대그래프 ───────── */
  var svg = $('meal-chart'), tip = $('tip'), NS = 'http://www.w3.org/2000/svg', last = null;
  function el(tag, attrs, parent) { var n = document.createElementNS(NS, tag); for (var k in attrs) n.setAttribute(k, attrs[k]); parent.appendChild(n); return n; }
  function chart(s, plan, name) {
    last = { s: s, plan: plan, name: name };
    var days = s.days, any = days.some(function (x) { return x.v; });
    $('planLegend').textContent = '계획 ' + plan + '식';
    $('chart-desc').textContent = (days.length ? M.md(days[0].d) + '부터 ' + M.md(TODAY) + '까지 ' : '') + name + ' 일별 식수 막대그래프. 아래 표로도 볼 수 있어요.';
    document.querySelector('#chart-table tbody').innerHTML = days.map(function (x) {
      var day = M.mdw(x.d);
      if (x.off) return '<tr><td>' + day + "</td><td><span class='chip chip-none'>쉬는 날</span></td><td class='num'>-</td><td class='num'>-</td></tr>";
      if (x.none) return '<tr><td>' + day + '</td><td>' + KIND[x.t] + "</td><td class='num'>기록 없음</td><td class='num'>-</td></tr>";
      return '<tr><td>' + day + '</td><td>' + KIND[x.t] + (x.today ? ' (진행 중)' : '') + "</td><td class='num'>" + num(x.v) + "식</td><td class='num'>" + (x.rate == null ? '-' : (x.rate * 100).toFixed(1) + '%') + '</td></tr>';
    }).join('');
    $('chartEmpty').hidden = any;
    svg.setAttribute('display', any ? 'block' : 'none');
    svg.innerHTML = '';
    if (!any) return;

    var W = svg.clientWidth, H = svg.clientHeight, m = { t: 12, r: 8, b: 28, l: 36 };
    var iw = W - m.l - m.r, ih = H - m.t - m.b;
    var top = Math.max(plan, Math.max.apply(null, days.map(function (x) { return x.v || 0; })));
    var step = Math.max(10, Math.ceil(top * 1.1 / 3 / 10) * 10), MAX = step * 3;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    var y = function (v) { return m.t + ih - (v / MAX) * ih; };
    var band = iw / days.length, bw = Math.max(2, Math.min(28, band - 6)), dense = days.length > 31;

    var g = el('g', { 'class': 'grid axis' }, svg);
    [0, step, step * 2, MAX].forEach(function (v) {
      el('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }, g);
      el('text', { x: m.l - 8, y: y(v) + 4, 'text-anchor': 'end' }, g).textContent = v;
    });
    var bars = el('g', {}, svg), axis = el('g', { 'class': 'axis' }, svg), off = el('g', { 'class': 'off' }, svg), hits = [];
    days.forEach(function (x, i) {
      var cx = m.l + band * i + band / 2;
      if (!dense || x.d.getDate() % 5 === 1) el('text', { x: cx, y: H - 8, 'text-anchor': 'middle' }, axis).textContent = x.d.getDate();
      if (x.off || x.none || !x.v) {
        if (x.off && days.length <= 16) el('text', { x: cx, y: y(0) - 8, 'text-anchor': 'middle' }, off).textContent = '쉼';
        return;
      }
      var t0 = y(x.v), r = Math.min(4, bw / 2);
      var d = 'M' + (cx - bw / 2) + ',' + y(0) + ' V' + (t0 + r) + ' Q' + (cx - bw / 2) + ',' + t0 + ' ' + (cx - bw / 2 + r) + ',' + t0 +
        ' H' + (cx + bw / 2 - r) + ' Q' + (cx + bw / 2) + ',' + t0 + ' ' + (cx + bw / 2) + ',' + (t0 + r) + ' V' + y(0) + ' Z';
      x._bar = el('path', { d: d, 'class': 'bar' + (x.today ? ' today' : x.t === 'special' ? ' special' : '') }, bars);
      var label = M.mdw(x.d) + (x.today ? ' · 진행 중' : x.t !== 'meal' ? ' · ' + KIND[x.t] : '');
      var info = num(x.v) + '식' + (x.rate == null ? '' : ' · ' + (PROGS[state.prog].delivery ? '전달률 ' : '출석률 ') + (x.rate * 100).toFixed(1) + '%');
      hits.push({ x: x, cx: cx, top: t0, label: label, info: info });
    });
    var plan$ = el('g', { 'class': 'plan' }, svg);
    el('line', { x1: m.l, x2: W - m.r, y1: y(plan), y2: y(plan) }, plan$);
    el('text', { x: W - m.r, y: y(plan) - 6, 'text-anchor': 'end' }, plan$).textContent = '계획 ' + plan + '식';
    hits.forEach(function (h) {
      var hit = el('rect', { x: h.cx - band / 2, y: m.t, width: band, height: ih, 'class': 'hit', tabindex: 0, 'aria-label': h.label + ' ' + h.info }, svg);
      var show = function () {
        days.forEach(function (o) { if (o._bar) o._bar.classList.toggle('dim', o !== h.x); });
        tip.innerHTML = '<b>' + esc(h.label) + '</b><br>' + esc(h.info);
        tip.style.left = h.cx + 'px'; tip.style.top = h.top + 'px'; tip.hidden = false;
      };
      var hide = function () { days.forEach(function (o) { if (o._bar) o._bar.classList.remove('dim'); }); tip.hidden = true; };
      hit.addEventListener('mouseenter', show); hit.addEventListener('focus', show);
      hit.addEventListener('mouseleave', hide); hit.addEventListener('blur', hide);
    });
  }
  addEventListener('resize', function () { if (last) chart(last.s, last.plan, last.name); });

  // 기간·사업 고르기
  $('program').innerHTML = KEYS.map(function (k) { return "<option value='" + esc(k) + "'" + (k === state.prog ? ' selected' : '') + '>' + esc(PROGS[k].name) + '</option>'; }).join('');
  $('program').addEventListener('change', function () { state.prog = this.value; stats(); });
  Array.prototype.forEach.call(document.querySelectorAll('#periodSeg [data-period]'), function (b) {
    b.addEventListener('click', function () {
      state.period = b.getAttribute('data-period');
      Array.prototype.forEach.call(document.querySelectorAll('#periodSeg [data-period]'), function (o) { o.setAttribute('aria-pressed', String(o === b)); });
      stats();
    });
  });

  /* ───────── 식단·운영일지·검수 (MealStore 를 읽은 뒤) ───────── */
  var missCount = 0;
  function missCard(store) {
    // 최근 일주일(어제까지) 중 이용자가 있던 날에 식수 확정이나 운영일지가 빠진 날
    var noConfirm = 0, noLog = 0, from = M.addDays(TODAY, -7);
    var keepsLog = {};
    KEYS.forEach(function (k) { keepsLog[k] = !!store && Object.keys(MealStore.logs(k, M.ymd(M.addDays(TODAY, -60)), ds)).length > 0; });
    for (var d = from; M.dayDiff(d, TODAY) < 0; d = M.addDays(d, 1)) {
      KEYS.forEach(function (k) {
        var t = M.dayType(k, d);
        if (t === 'off' || !M.activePeople(k, d).length) return;
        if (!M.isConfirmed(k, d)) noConfirm++;
        // 운영일지는 식사를 차리는 날(일반식·특식)에 써요. 대체식은 전날 나눠 드려서 그날 일지가 없어요
        if (keepsLog[k] && M.isWorkType(t) && !MealStore.getLog(k, M.ymd(d))) noLog++;
      });
    }
    missCount = noConfirm + noLog;
    var parts = [];
    if (noConfirm) parts.push('식수를 확정하지 않은 날 ' + noConfirm + '건');
    if (noLog) parts.push('운영일지를 쓰지 않은 날 ' + noLog + '건');
    $('tMiss').innerHTML = missCount ? '최근 일주일 빠진<br>기록이 ' + missCount + '건' : '최근 일주일 빠진<br>기록이 없어요';
    $('tMissText').textContent = parts.length ? parts.join(', ') + '이에요.' : '식수 확정과 운영일지를 모두 챙겼어요.';
    $('tMissLink').href = noConfirm || !noLog ? 'attendance.html' : 'daily-log.html';
  }
  function recvCard(store) {
    if (!store) { $('tRecv').innerHTML = '검수 기록을<br>읽지 못했어요'; $('tRecvText').textContent = '입고·검수 화면에서 확인해요.'; return; }
    var all = MealStore.inspections(), bad = function (r) { return (r.items || []).filter(function (i) { return i.status === 'warn' || i.status === 'bad'; }); };
    var todays = all.filter(function (r) { return r.date === ds; });
    if (todays.length) {
      var items = [].concat.apply([], todays.map(bad));
      $('tRecv').innerHTML = '오늘 검수<br>' + todays.length + '건';
      $('tRecvText').textContent = items.length ? '확인이 필요한 품목이 ' + items.length + '개예요: ' + items.map(function (i) { return i.name; }).join(', ') + '.' : '모두 적합이에요.';
      return;
    }
    $('tRecv').innerHTML = '오늘 검수 기록이<br>아직 없어요';
    var recent = all.filter(function (r) { return r.date < ds && M.dayDiff(TODAY, M.parseYmd(r.date)) <= 7 && bad(r).length; })[0];
    if (recent) {
      var it = bad(recent)[0];
      $('tRecvText').textContent = M.md(M.parseYmd(recent.date)) + ' ' + (recent.vendor || '') + ' 검수에서 ' + it.name + ' 확인이 필요했어요' + (it.note ? ' (' + it.note + ')' : '') + '.';
    } else $('tRecvText').textContent = '식재료가 들어오면 사진과 함께 검수를 남겨요.';
  }
  function menuCard(store) {
    var note = $('menuNote'), kind = $('menuKind');
    if (!store) { note.textContent = '식단을 읽지 못했어요. 식단 작성 화면에서 확인해요.'; return; }
    var order = [MAIN].concat(KEYS.filter(function (k) { return k !== MAIN; })), found = null;
    order.some(function (k) {
      var t = M.dayType(k, TODAY);
      if (t === 'off') return false;
      var rec = MealStore.getMenu(k, ds, t === 'sub' ? 'sub' : 'lunch');
      if (rec && rec.items && rec.items.length) { found = { k: k, t: t, rec: rec }; return true; }
      return false;
    });
    if (!found) {
      var off = !PROGS[MAIN] || M.dayType(MAIN, TODAY) === 'off';
      $('menuList').innerHTML = '';
      note.innerHTML = off ? '오늘은 식사가 없어요.' : "오늘 식단이 아직 없어요. <a href='meals.html'>식단 작성에서 넣어요 →</a>";
      return;
    }
    kind.textContent = PROGS[found.k].name + ' ' + kindText(found.k, TODAY);
    kind.hidden = false;
    $('menuList').innerHTML = found.rec.items.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('');
    note.innerHTML = (found.rec.kcal ? num(found.rec.kcal) + 'kcal · ' : '') + "<a href='meals.html'>식단·조리계획서 보기 →</a>";
  }
  function bell() {
    var soon = deadlines[0] && deadlines[0].left <= deadlines[0].remind;
    $('bellDot').hidden = !(open.length || missCount || soon);
  }

  /* ───────── 그리기 ───────── */
  hero(); count(); welfareCard(); dueCard(); people(); side(); stats(); bell();
  if (M.mode === 'live') $('homeFoot').textContent = '출석·식수는 아직 기관 DB에 연결하지 않았어요(1.1). 홈의 출석 숫자는 비어 있어요.';

  var loaded = window.MealStore ? MealStore.load().then(function () {
    // 식단 작성을 아직 안 열었어도 체험 중이면 예시 식단을 넣어요 (식단 작성 화면과 같은 예시)
    if (window.MealSample && window.MealUI && MealStore.isEmpty() && T.useExamples()) return MealSample.seed();
  }).then(function () { return true; }, function (e) { if (window.console) console.error(e); return false; }) : Promise.resolve(false);
  loaded.then(function (store) { menuCard(store); missCard(store); recvCard(store); bell(); });
})();
