/* 기관 설정 화면 (미리보기) — 실무자가 포털 안에서 기관 정보·사업·재원·보고 주기·보고 양식·권한을 정합니다.
 *
 * 보고 양식은 기관이 쓰는 엑셀 파일을 올리고, 칸을 눌러 들어갈 값을 고르는 방식입니다.
 * 지금은 미리보기라서 설정을 이 브라우저(localStorage)에만 저장하고, 값은 예시 자료로 채워 보여 줍니다.
 */
(function () {
  "use strict";

  /* ===== 도우미 ===== */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function h(s) {
    return String(s === null || s === undefined ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function todayIso() { return TodayMeal.todayYmd(); }   // 체험 중이면 교육 기준일
  function chip(cls, t) { return "<span class='chip " + cls + "'>" + h(t) + "</span>"; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function colName(i) { var s = ""; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; }
  function ref(r, c) { return colName(c) + (r + 1); }
  function pct(a, b) { return b > 0 ? Math.round((a / b) * 1000) / 10 : 0; }

  var DAYS = ["월", "화", "수", "목", "금", "토", "일"];

  /* ===== 예시 자료 (가짜) — 실제로는 출석·식수, 예산·보고 화면에서 가져와요 ===== */
  var SAMPLE = {
    year: 2026, quarter: 3, start: "2026-07-01", end: "2026-09-30",
    budgets: {
      dining: { city: [50000000, 48000000], district: [25000000, 24000000], self: [6000000, 6000000] },
      lunchbox: { city: [30000000, 30000000], district: [15000000, 15000000], self: [3000000, 3000000] },
      sidedish: { city: [20000000, 18000000], district: [10000000, 9000000], self: [2000000, 2000000] },
      therapeutic: { city: [12000000, 12000000], district: [6000000, 6000000], self: [1000000, 1000000] }
    },
    expenses: [
      { date: "2026-04-09", program: "dining", fund: "city", payee: "○○농산", detail: "2분기 쌀·잡곡·채소류", amount: 9800000, note: "" },
      { date: "2026-05-12", program: "lunchbox", fund: "district", payee: "△△식품", detail: "도시락 반찬류 일괄", amount: 6400000, note: "" },
      { date: "2026-07-03", program: "dining", fund: "city", payee: "○○농산", detail: "쌀 20kg×30, 잡곡 5kg×12", amount: 1860000, note: "" },
      { date: "2026-07-06", program: "lunchbox", fund: "city", payee: "△△식품", detail: "반찬류, 3칸 용기 450개", amount: 2380000, note: "" },
      { date: "2026-07-15", program: "dining", fund: "district", payee: "◇◇마트", detail: "위생장갑, 앞치마, 세제", amount: 184000, note: "" },
      { date: "2026-08-05", program: "sidedish", fund: "city", payee: "□□축산", detail: "돼지고기 40kg, 닭고기 30kg", amount: 1320000, note: "" },
      { date: "2026-08-19", program: "sidedish", fund: "self", payee: "◎◎상회", detail: "고춧가루, 참기름", amount: 86000, note: "" },
      { date: "2026-09-03", program: "dining", fund: "city", payee: "○○농산", detail: "채소류, 사과 10kg×6", amount: 1450000, note: "" },
      { date: "2026-08-12", program: "therapeutic", fund: "city", payee: "◇◇헬스푸드", detail: "당뇨식 저염 반찬 재료", amount: 640000, note: "" },
      { date: "2026-09-08", program: "lunchbox", fund: "district", payee: "□□식품", detail: "주말 대체식 간편식(죽·두유)", amount: 930000, note: "" },
      { date: "2026-09-10", program: "lunchbox", fund: "district", payee: "한국전력공사", detail: "조리실 전기요금(8월분)", amount: 212000, note: "자동이체" }
    ],
    // 예시 기관 3분기: 경로식당 76명·평일 63일, 도시락 18명·92일(주말·공휴일 대체식 포함), 밑반찬 24명·수요일 14번(아래에서 운영 요일로 다시 세요)
    meals: {
      dining: { days: 63, people: 76, total: 4453 },
      lunchbox: { days: 92, people: 18, total: 1606 },
      sidedish: { days: 14, people: 24, total: 331 },
      therapeutic: { days: 39, people: 10, total: 380 }
    }
  };

  // 밑반찬 급식 일수는 기관 설정 → 사업의 밑반찬 운영 요일로 3분기 날짜를 세요 (연인원도 그만큼 바뀌어요)
  (function () {
    var n = 0, m = SAMPLE.meals.sidedish;
    for (var d = new Date(2026, 6, 1); d <= new Date(2026, 8, 30); d.setDate(d.getDate() + 1)) if (TodayMeal.mealType("sidedish", d) !== "off") n++;
    if (n) { m.total = Math.round(m.total / m.days * n); m.days = n; }
  })();

  /* 예시 양식: 구청 보고 엑셀 (가짜) */
  var SAMPLE_SHEET = {
    name: "집행보고", rows: 16, cols: 8,
    cells: {
      A1: "무료급식 지원사업 보조금 집행 보고",
      F2: "담당", G2: "팀장", H2: "관장",
      A5: "기관명", E5: "보고 기간", A6: "기관장", E6: "작성일",
      A8: "교부액", E8: "분기 집행액",
      A10: "연번", B10: "집행일자", C10: "사업명", D10: "재원", E10: "적요", F10: "거래처", G10: "금액", H10: "비고",
      A12: "합계",
      A14: "위와 같이 보조금 집행 내역을 보고합니다."
    },
    merges: ["A1:H1", "B5:D5", "F5:H5", "B6:D6", "F6:H6", "B8:D8", "F8:H8", "A12:F12", "A14:H14", "A15:H15", "A16:H16"]
  };

  /* ===== 기본 설정 ===== */
  var FILE = (window.TodayMeal && TodayMeal.orgFile()) || {};   // 기관 설정 파일 (orgs/default.js)
  var EX = TodayMeal.useExamples();   // 예시 직원 이름·바뀐 기록은 체험일 때만. 우리 기관 시험은 빈칸으로 시작해요
  var who = function (name) { return EX ? name : ""; };
  function defaults() {
    return {
      // 기관 이름·지역·기관장·사업은 기관 설정 파일(orgs/default.js)의 값으로 시작해요
      org: { name: FILE.name || "○○노인복지관", gu: FILE.region || "○○구", head: who(FILE.head || ""), addr: who("○○시 ○○구 ○○로 00"), tel: who("02-000-0000"), fyStart: 1 },
      // 조직(팀)과 팀별 결재선. 결재선마다 칸(직위)과 결재자를 정해요.
      teams: [
        { id: "t1", name: "복지1팀", lines: [
          { id: "l1", name: "기본 결재", steps: [{ title: "담당", person: who("박○○") }, { title: "팀장", person: who("최○○") }, { title: "관장", person: "" }] },
          { id: "l2", name: "100만원 이상 지출", steps: [{ title: "담당", person: who("박○○") }, { title: "팀장", person: who("최○○") }, { title: "사무국장", person: "" }, { title: "관장", person: "" }] }
        ] },
        { id: "t2", name: "복지2팀", lines: [
          { id: "l3", name: "기본 결재", steps: [{ title: "담당", person: "" }, { title: "팀장", person: who("윤○○") }, { title: "관장", person: "" }] }
        ] },
        { id: "t3", name: "영양팀", lines: [
          { id: "l4", name: "기본 결재", steps: [{ title: "담당", person: who("김○○") }, { title: "사무국장", person: "" }, { title: "관장", person: "" }] }
        ] }
      ],
      // 사업: 기관 설정 파일의 사업 목록 그대로 (끈 사업도 켜고 끌 수 있게 모두 보여요). 보고서 이름은 처음에 사업 이름과 같아요
      programs: (FILE.programs || []).map(function (p) {
        return { key: p.key, name: p.name, on: p.on !== false, alias: p.name, capacity: Number(p.capacity) || 0, days: (p.days || []).slice(), subDays: (p.subDays || []).slice(), price: Number(p.price) || 0 };
      }),
      // 운영 달력: 공휴일·휴관일(holiday)과 특식일(special). 기관 설정 파일의 날짜로 시작해요
      calendar: clone(FILE.calendar || []),
      funds: [
        { key: "city", name: "시보조금", on: true, alias: "시비" },
        { key: "district", name: "구보조금", on: true, alias: "구비" },
        { key: "self", name: "자부담", on: true, alias: "자부담" },
        { key: "donation", name: "후원금", on: false, alias: "후원금" }
      ],
      categories: [
        { name: "식재료비", on: true }, { name: "소모품비", on: true }, { name: "공공요금", on: true }, { name: "기타 운영비", on: true }
      ],
      schedules: [
        { name: "구청 보고(지출 내역)", cycle: "분기", due: 10, remind: 3 },
        { name: "보조금 정산서", cycle: "분기", due: 15, remind: 5 },
        { name: "월별 급식 현황", cycle: "월", due: 5, remind: 2 },
        { name: "보조금 신청서", cycle: "연", due: 31, remind: 14 }
      ],
      forms: [
        {
          id: "f1", name: "구청 보고(지출 내역)", file: "○○구_보조금집행보고_양식.xlsx", sheet: clone(SAMPLE_SHEET),
          cellMap: {
            B5: "org.name", F5: "period.label", B6: "org.head", F6: "period.written",
            B8: "budget|grant|all|all", F8: "budget|q|all|all", G12: "exp|sum", A15: "period.written", A16: "org.signline",
            F2: "sign|1", G2: "sign|2", H2: "sign|3"
          },
          approval: { team: "t1", line: "l1" },
          table: { row: 10, cols: { A: "no", B: "date", C: "program", D: "fund", E: "detail", F: "payee", G: "amount", H: "note" }, sort: "date", subtotal: "none", overflow: "insert", maxRows: 20 },
          format: { date: "dot", money: "plain", mask: true, programs: [], funds: [], fileName: "{기관명}_구청보고_{연도}년_{분기}분기" },
          share: "gu", updated: "2026-10-02"
        },
        { id: "f2", name: "보조금 정산서", file: "", sheet: null, cellMap: {}, table: null, format: null, approval: { team: "t1", line: "l2" }, share: "org", updated: "" },
        { id: "f3", name: "월별 급식 현황", file: "", sheet: null, cellMap: {}, table: null, format: null, approval: { team: "t3", line: "l4" }, share: "org", updated: "" }
      ],
      // 예시 기관 직원: 관장 홍○○ · 급식 담당 사회복지사 박○○ · 팀장 최○○ · 영양사 김○○ (조리 인력은 운영일지 설정에 있어요)
      staff: !EX ? [] : [
        { name: "박○○", title: "사회복지사", team: "t1", role: "기관 관리자" },
        { name: "최○○", title: "팀장", team: "t1", role: "담당자" },
        { name: "윤○○", title: "팀장", team: "t2", role: "담당자" },
        { name: "한○○", title: "사회복지사", team: "t2", role: "담당자" },
        { name: "김○○", title: "영양사", team: "t3", role: "담당자" }
      ],
      log: !EX ? [] : [
        { at: "2026-10-02 14:20", who: "박○○", what: "구청 보고(지출 내역) 양식의 칸 연결을 바꿨어요" },
        { at: "2026-09-28 10:05", who: "박○○", what: "밑반찬 운영 요일을 수요일로 바꿨어요" }
      ]
    };
  }

  /* ===== 저장 ===== (TodayMeal.setting() 이 같은 곳을 읽어요) */
  var KEY = TodayMeal.settingsKey;
  var MODULES = TodayMeal.settingsSections(); // 각 화면 담당자가 settings/<화면>.js 로 등록한 설정
  // 저장한 값이 일부뿐이어도(「우리 기관으로 시작하기」가 기관 이름·사업·달력만 저장해요) 나머지는 처음 값으로 채워요
  var state = TodayMeal.merge(defaults(), TodayMeal.savedSettings() || {});
  state.modules = state.modules || {};
  // 예전에 저장한 설정에는 운영 달력·대체식 요일이 없어요. 기관 설정 파일 값으로 채워요
  if (!Array.isArray(state.calendar)) state.calendar = clone(FILE.calendar || []);
  state.programs.forEach(function (p) {
    if (Array.isArray(p.subDays)) return;
    var f = (FILE.programs || []).filter(function (x) { return x.key === p.key; })[0];
    p.subDays = f && f.subDays ? f.subDays.slice() : [];
  });
  MODULES.forEach(function (m) { state.modules[m.key] = TodayMeal.merge(TodayMeal.settingsDefaults(m), state.modules[m.key] || {}); });
  var dirty = false;
  function markDirty() {
    dirty = true;
    var s = $("#save-state");
    s.innerHTML = chip("chip-warn", "저장하지 않은 변경이 있어요");
  }
  function addLog(what) {
    var d = TodayMeal.now();
    state.log.unshift({ at: todayIso() + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()), who: who("박○○") || "나", what: what });
  }
  function save(what) {
    if (what) addLog(what);
    state.orgId = TodayMeal.currentId();
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 무시 */ }
    dirty = false;
    $("#save-state").innerHTML = chip("chip-ok", "저장했어요");
    toast("설정을 저장했어요. 미리보기라서 이 브라우저에만 저장돼요.");
  }
  var toastTimer;
  function toast(msg) {
    var t = $("#toast");
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 3000);
  }

  /* ===== 데이터 사전: 양식 칸에 넣을 수 있는 값 ===== */
  function prog(key) { return state.programs.filter(function (p) { return p.key === key; })[0]; }
  function fund(key) { return state.funds.filter(function (f) { return f.key === key; })[0]; }
  var onPrograms = function () { return state.programs.filter(function (p) { return p.on; }); };
  var onFunds = function () { return state.funds.filter(function (f) { return f.on; }); };

  var SIMPLE_ITEMS = {
    "org.name": { group: "기관", label: "기관명", value: function () { return state.org.name; } },
    "org.gu": { group: "기관", label: "자치구", value: function () { return state.org.gu; } },
    "org.head": { group: "기관", label: "기관장 이름", value: function () { return state.org.head; } },
    "org.addr": { group: "기관", label: "주소", value: function () { return state.org.addr; } },
    "org.tel": { group: "기관", label: "전화", value: function () { return state.org.tel; } },
    "org.signline": { group: "기관", label: "기관장 직인 줄", value: function () { return state.org.name + "장 (인)"; } },
    "period.year": { group: "기간", label: "보고 연도", value: function () { return SAMPLE.year + "년"; } },
    "period.quarter": { group: "기간", label: "분기", value: function () { return SAMPLE.quarter + "분기"; } },
    "period.label": { group: "기간", label: "보고 기간", value: function () { return fmtDate(SAMPLE.start) + " ~ " + fmtDate(SAMPLE.end); } },
    "period.written": { group: "기간", label: "작성일", value: function () { return fmtDate(todayIso()); } },
    "exp|sum": { group: "지출", label: "지출 합계", value: function () { return fmtMoney(sumOf(quarterExpenses())); } },
    "exp|count": { group: "지출", label: "지출 건수", value: function () { return quarterExpenses().length + "건"; } }
  };
  var BUDGET_MEASURES = [["grant", "교부액"], ["apply", "신청액"], ["q", "분기 집행액"], ["ytd", "누계 집행액"], ["bal", "잔액"], ["rate", "집행률"]];
  var MEAL_MEASURES = [["days", "급식 일수"], ["people", "실인원"], ["total", "연인원(제공 식수)"]];
  var TABLE_FIELDS = [["", "비워 두기"], ["no", "번호"], ["date", "지급일"], ["program", "사업"], ["fund", "재원"], ["payee", "지급대상"], ["detail", "내역"], ["amount", "금액"], ["note", "비고"]];

  // 지금 고치는 양식이 쓰는 결재선
  var currentApproval = null;
  function findLine(ap) {
    if (!ap) return null;
    var t = state.teams.filter(function (x) { return x.id === ap.team; })[0];
    var l = t && t.lines.filter(function (x) { return x.id === ap.line; })[0];
    return l ? { team: t, line: l } : null;
  }
  function lineName(ap) { var f = findLine(ap); return f ? f.team.name + " · " + f.line.name : "정하지 않음"; }

  function measureName(list, k) { for (var i = 0; i < list.length; i++) if (list[i][0] === k) return list[i][1]; return k; }
  function itemLabel(id) {
    if (SIMPLE_ITEMS[id]) return SIMPLE_ITEMS[id].label;
    var p = id.split("|");
    if (p[0] === "budget") return measureName(BUDGET_MEASURES, p[1]) + " · " + (p[2] === "all" ? "전체 사업" : prog(p[2]).name) + " · " + (p[3] === "all" ? "전체 재원" : fund(p[3]).name);
    if (p[0] === "meal") return measureName(MEAL_MEASURES, p[1]) + " · " + (p[2] === "all" ? "전체 사업" : prog(p[2]).name);
    if (p[0] === "sign") return "결재 " + p[1] + "번 칸";
    return id;
  }
  function itemGroup(id) {
    if (SIMPLE_ITEMS[id]) return SIMPLE_ITEMS[id].group;
    return id.indexOf("budget|") === 0 ? "예산" : id.indexOf("meal|") === 0 ? "출석·식수" : id.indexOf("sign|") === 0 ? "결재" : "";
  }

  // 서식 (지금 고친 양식의 설정을 따름)
  var fmt = { date: "dot", money: "plain" };
  function fmtDate(iso) {
    var p = iso.split("-");
    if (fmt.date === "dash") return iso;
    if (fmt.date === "korean") return Number(p[1]) + "월 " + Number(p[2]) + "일";
    return p[0] + "." + Number(p[1]) + "." + Number(p[2]) + ".";
  }
  function fmtMoney(n) {
    if (fmt.money === "thousand") return Math.round(n / 1000).toLocaleString("ko-KR");
    if (fmt.money === "won") return n.toLocaleString("ko-KR") + "원";
    return n.toLocaleString("ko-KR");
  }
  function sumOf(list) { return list.reduce(function (s, e) { return s + e.amount; }, 0); }
  function filtered(list, f) {
    return list.filter(function (e) {
      var p = prog(e.program), fu = fund(e.fund);
      if (!p || !p.on || !fu || !fu.on) return false;
      if (f && f.programs && f.programs.length && f.programs.indexOf(e.program) < 0) return false;
      if (f && f.funds && f.funds.length && f.funds.indexOf(e.fund) < 0) return false;
      return true;
    });
  }
  var currentFormat = null;
  function quarterExpenses() { return filtered(SAMPLE.expenses.filter(function (e) { return e.date >= SAMPLE.start && e.date <= SAMPLE.end; }), currentFormat); }

  function itemValue(id) {
    if (SIMPLE_ITEMS[id]) return SIMPLE_ITEMS[id].value();
    var p = id.split("|");
    if (p[0] === "sign") {
      var fl = findLine(currentApproval), st = fl && fl.line.steps[Number(p[1]) - 1];
      if (!st) return "";
      return st.title + (fmt.signName && st.person ? " " + st.person : "");
    }
    if (p[0] === "budget") {
      var progs = p[2] === "all" ? onPrograms().map(function (x) { return x.key; }) : [p[2]];
      var funds = p[3] === "all" ? onFunds().map(function (x) { return x.key; }) : [p[3]];
      var val = function (m) {
        var s = 0;
        progs.forEach(function (pk) {
          funds.forEach(function (fk) {
            var b = SAMPLE.budgets[pk] && SAMPLE.budgets[pk][fk];
            var spent = function (from) { return sumOf(SAMPLE.expenses.filter(function (e) { return e.program === pk && e.fund === fk && e.date >= from && e.date <= SAMPLE.end; })); };
            if (m === "apply") s += b ? b[0] : 0;
            if (m === "grant") s += b ? b[1] : 0;
            if (m === "q") s += spent(SAMPLE.start);
            if (m === "ytd") s += spent(SAMPLE.year + "-01-01");
          });
        });
        return s;
      };
      if (p[1] === "bal") return fmtMoney(val("grant") - val("ytd"));
      if (p[1] === "rate") return pct(val("ytd"), val("grant")) + "%";
      return fmtMoney(val(p[1]));
    }
    if (p[0] === "meal") {
      var keys = p[2] === "all" ? onPrograms().map(function (x) { return x.key; }) : [p[2]];
      var n = keys.reduce(function (s, k) { var m = SAMPLE.meals[k]; return s + (m ? m[p[1]] : 0); }, 0);
      if (p[1] === "days" && p[2] === "all") n = Math.max.apply(null, keys.map(function (k) { return SAMPLE.meals[k] ? SAMPLE.meals[k].days : 0; }));
      return n.toLocaleString("ko-KR") + (p[1] === "days" ? "일" : p[1] === "people" ? "명" : "식");
    }
    return "";
  }
  function tableValue(field, e, i) {
    switch (field) {
      case "no": return String(i + 1);
      case "date": return fmtDate(e.date);
      case "program": return prog(e.program).alias || prog(e.program).name;
      case "fund": return fund(e.fund).alias || fund(e.fund).name;
      case "amount": return fmtMoney(e.amount);
      case "": return "";
      default: return e[field] || "";
    }
  }

  /* ===== 시트 격자 그리기 ===== */
  function mergeInfo(sheet) {
    var top = {}, covered = {};
    (sheet.merges || []).forEach(function (m) {
      var ab = m.split(":"), a = XlsxRead.splitRef(ab[0]), b = XlsxRead.splitRef(ab[1] || ab[0]);
      if (!a || !b) return;
      top[ref(a.r, a.c)] = { rs: b.r - a.r + 1, cs: b.c - a.c + 1 };
      for (var r = a.r; r <= b.r; r++) for (var c = a.c; c <= b.c; c++) if (r !== a.r || c !== a.c) covered[ref(r, c)] = ref(a.r, a.c);
    });
    return { top: top, covered: covered };
  }
  // opts: mode("cell"|"row"|"view"), map(칸→이름표), selected, tableRow, values(칸→값), newRows{row:true}
  function gridHtml(sheet, opts) {
    var mi = mergeInfo(sheet), html = "<table class='sheet-grid'><thead><tr><th class='corner'><span class='visually-hidden'>줄/열</span></th>";
    for (var c = 0; c < sheet.cols; c++) html += "<th scope='col'>" + colName(c) + "</th>";
    html += "</tr></thead><tbody>";
    for (var r = 0; r < sheet.rows; r++) {
      var rowCls = [];
      if (opts.tableRow === r) rowCls.push("is-table-row");
      if (opts.newRows && opts.newRows[r]) rowCls.push("is-new-row");
      html += "<tr" + (rowCls.length ? " class='" + rowCls.join(" ") + "'" : "") + ">";
      html += "<th scope='row'>" + (opts.mode === "row"
        ? "<button type='button' class='row-btn' data-pick-row='" + r + "' aria-label='" + (r + 1) + "번 줄을 표 시작 줄로'>" + (r + 1) + "</button>"
        : (r + 1)) + "</th>";
      for (c = 0; c < sheet.cols; c++) {
        var k = ref(r, c);
        if (mi.covered[k]) continue;
        var span = mi.top[k] ? (mi.top[k].cs > 1 ? " colspan='" + mi.top[k].cs + "'" : "") + (mi.top[k].rs > 1 ? " rowspan='" + mi.top[k].rs + "'" : "") : "";
        var text = opts.values && opts.values[k] !== undefined ? opts.values[k] : (sheet.cells[k] || "");
        var mapped = opts.map && opts.map[k];
        var cls = [];
        if (mapped) cls.push("is-mapped");
        if (opts.values && opts.values[k] !== undefined && opts.filledKeys && opts.filledKeys[k]) cls.push("is-filled");
        if (opts.selected === k) cls.push("is-selected");
        var inner = mapped && !opts.values ? "<span class='map-tag'>" + h(mapped) + "</span>" : h(text);
        if (opts.mode === "cell") {
          inner = "<button type='button' class='cell-btn' data-cell='" + k + "' aria-label='" + k + " 칸" + (text ? " (" + h(text) + ")" : "") + (mapped ? ", 연결: " + h(mapped) : "") + "'" +
            (opts.selected === k ? " aria-pressed='true'" : "") + ">" + inner + "</button>";
        }
        html += "<td" + span + (cls.length ? " class='" + cls.join(" ") + "'" : "") + ">" + inner + "</td>";
      }
      html += "</tr>";
    }
    return html + "</tbody></table>";
  }

  /* ===== 채운 모습 만들기 (미리보기) ===== */
  function fillSheet(form) {
    currentFormat = form.format;
    currentApproval = form.approval;
    fmt = form.format || { date: "dot", money: "plain" };
    var sheet = form.sheet, values = {}, filledKeys = {};
    Object.keys(sheet.cells).forEach(function (k) { values[k] = sheet.cells[k]; });
    Object.keys(form.cellMap).forEach(function (k) { values[k] = itemValue(form.cellMap[k]); filledKeys[k] = true; });
    var rows = sheet.rows, merges = (sheet.merges || []).slice(), newRows = {}, notes = [];
    var t = form.table;
    if (t && t.row !== null && t.row !== undefined) {
      var list = quarterExpenses().slice();
      var progOrder = state.programs.map(function (p) { return p.key; }), fundOrder = state.funds.map(function (f) { return f.key; });
      list.sort(function (a, b) {
        if (t.sort === "program") return progOrder.indexOf(a.program) - progOrder.indexOf(b.program) || a.date.localeCompare(b.date);
        if (t.sort === "fund") return fundOrder.indexOf(a.fund) - fundOrder.indexOf(b.fund) || a.date.localeCompare(b.date);
        return a.date.localeCompare(b.date);
      });
      // 묶음 소계
      var lines = [], gk = t.subtotal === "program" ? "program" : t.subtotal === "fund" ? "fund" : null;
      if (gk) {
        list.sort(function (a, b) {
          var o = gk === "program" ? progOrder : fundOrder;
          return o.indexOf(a[gk]) - o.indexOf(b[gk]);
        });
      }
      var amountCol = Object.keys(t.cols).filter(function (c) { return t.cols[c] === "amount"; })[0];
      var firstCol = colName(0);
      var groupSum = 0, n = 0;
      list.forEach(function (e, i) {
        lines.push({ e: e, i: n++ });
        groupSum += e.amount;
        var next = list[i + 1];
        if (gk && (!next || next[gk] !== e[gk])) {
          var nm = gk === "program" ? (prog(e.program).alias || prog(e.program).name) : (fund(e.fund).alias || fund(e.fund).name);
          lines.push({ subtotal: nm + " 소계", sum: groupSum });
          groupSum = 0;
        }
      });
      var limit = t.overflow === "fixed" ? Math.max(1, Number(t.maxRows) || 1) : lines.length;
      if (lines.length > limit) notes.push("지출 " + (lines.length - limit) + "줄은 정해진 줄 수(" + limit + "줄)를 넘어서 다음 장으로 넘어가요.");
      lines = lines.slice(0, limit);
      var extra = Math.max(lines.length - 1, 0);
      // 표 아래 칸·병합을 아래로 밀기
      if (extra) {
        var moved = {};
        Object.keys(values).forEach(function (k) {
          var p = XlsxRead.splitRef(k);
          if (p.r > t.row) { moved[ref(p.r + extra, p.c)] = values[k]; if (filledKeys[k]) { filledKeys[ref(p.r + extra, p.c)] = true; delete filledKeys[k]; } }
          else moved[k] = values[k];
        });
        values = moved;
        merges = merges.map(function (m) {
          return m.split(":").map(function (x) { var p = XlsxRead.splitRef(x); return p.r > t.row ? ref(p.r + extra, p.c) : x; }).join(":");
        });
        rows += extra;
      }
      lines.forEach(function (ln, j) {
        var r = t.row + j;
        newRows[r] = true;
        if (ln.subtotal) {
          values[ref(r, 0)] = ln.subtotal; filledKeys[ref(r, 0)] = true;
          if (amountCol) { values[amountCol + (r + 1)] = fmtMoney(ln.sum); filledKeys[amountCol + (r + 1)] = true; }
          return;
        }
        Object.keys(t.cols).forEach(function (c) {
          var k = c + (r + 1);
          values[k] = tableValue(t.cols[c], ln.e, ln.i);
          filledKeys[k] = true;
        });
      });
      if (!lines.length) notes.push("이 기간에 넣을 지출이 없어서 표가 비어 있어요.");
      void firstCol;
    }
    return { sheet: { name: sheet.name, rows: rows, cols: sheet.cols, cells: values, merges: merges }, values: values, filledKeys: filledKeys, newRows: newRows, notes: notes };
  }

  /* ===== 화면: 설정 항목 ===== */
  var SECTIONS = [
    { key: "org", name: "기관 정보", desc: "기관 이름, 자치구, 연락처를 정해요. 모든 보고서에 함께 쓰여요." },
    { key: "team", name: "조직·결재선", desc: "팀을 만들고, 팀마다 결재선을 따로 정해요. 보고 양식마다 어느 팀의 결재선을 쓸지 골라요." },
    { key: "programs", name: "사업", desc: "운영하는 사업을 고르고, 보고서에 쓸 이름과 정원·운영 요일·대체식 요일을 정해요." },
    { key: "calendar", name: "운영 달력", desc: "공휴일·휴관일과 특식일을 정해요. 출석·식수·운영일지가 이 날짜로 그날의 식사 종류를 정해요." },
    { key: "funds", name: "재원·지출 종류", desc: "쓰는 재원과 지출 종류 목록을 정해요." },
    { key: "schedule", name: "보고 주기", desc: "보고서마다 주기와 마감일, 알림을 정해요." },
    { key: "forms", name: "보고 양식", desc: "기관이 쓰는 엑셀 양식을 올리고, 칸마다 들어갈 값을 연결해요." },
    { key: "roles", name: "권한·기록", desc: "누가 설정을 바꿀 수 있는지 정하고, 바뀐 기록을 봐요." }
  ];
  MODULES.forEach(function (m) { SECTIONS.push({ key: "mod:" + m.key, name: m.name, desc: m.desc || "", module: m }); });
  var BUILTIN_COUNT = SECTIONS.length - MODULES.length;
  var RENDER_KEYS = SECTIONS.map(function (s) { return s.key; });
  // 주소 끝의 #programs 처럼 항목을 바로 열 수 있어요 (이용자 관리의 ‘정원 바꾸기’)
  var current = (function () { var k = (location.hash || "").slice(1); return RENDER_KEYS.indexOf(k) >= 0 ? k : "org"; })();
  var calYear = String(TodayMeal.today().getFullYear()); // 운영 달력에서 보는 해
  function dow(v) { var d = TodayMeal.parseYmd(v); return d ? "(" + DAYS[(d.getDay() + 6) % 7] + ")" : ""; }
  var teamPick = null; // 결재선 관리에서 고른 팀
  var teamTab = "teams"; // 조직·결재선 안의 탭: teams | lines
  var editor = null; // { formId, step, selected, draft }

  function formStatus(f) {
    if (!f.sheet) return { cls: "chip-none", text: "양식 없음" };
    if (!Object.keys(f.cellMap).length || !f.table) return { cls: "chip-warn", text: "연결 확인 필요" };
    return { cls: "chip-ok", text: "연결 완료" };
  }

  function renderNav() {
    $("#side-nav").innerHTML = SECTIONS.map(function (s, i) {
      var extra = "", groupHead = "";
      if (i === BUILTIN_COUNT) groupHead = "<li class='side-group'>화면별 설정</li>";
      if (s.key === "forms") {
        var need = state.forms.filter(function (f) { return formStatus(f).cls !== "chip-ok"; }).length;
        if (need) extra = " " + chip("chip-warn", "확인 " + need);
      }
      return groupHead + "<li><button type='button' class='side-btn' data-section='" + s.key + "'" + (s.key === current ? " aria-current='true'" : "") + ">" +
        "<span class='side-no'>" + (i + 1) + "</span><span>" + h(s.name) + "</span>" + extra + "</button></li>";
    }).join("");
  }

  /* ===== 화면별 설정: 필드 목록으로 자동 그리기 ===== */
  function optionsOf(f) {
    var o = f.options;
    if (o === "programs") return onPrograms().map(function (p) { return [p.key, p.name]; });
    if (o === "funds") return onFunds().map(function (x) { return [x.key, x.name]; });
    if (o === "teams") return state.teams.map(function (t) { return [t.id, t.name]; });
    if (o === "staff") return state.staff.map(function (m) { return [m.name, m.name + " 님 · " + m.title]; });
    return (o || []).map(function (x) { return Array.isArray(x) ? x : [x, x]; });
  }
  function fieldHtml(path, f, v, bare) {
    var id = "fld-" + path.replace(/\./g, "-");
    var lab = function (inner) {
      return bare ? "<label class='field'><span class='visually-hidden'>" + h(f.label) + "</span>" + inner + "</label>"
        : "<label class='field'>" + h(f.label) + inner + (f.help ? "<span class='help'>" + h(f.help) + "</span>" : "") + "</label>";
    };
    var num = function (extra) { return " data-type='number'" + (f.min !== undefined ? " min='" + f.min + "'" : "") + (f.max !== undefined ? " max='" + f.max + "'" : "") + (extra || ""); };
    switch (f.type) {
      case "id": return ""; // 목록 줄의 고유번호 (화면에 안 보임)
      case "number":
        var n = "<input class='input' id='" + id + "' type='number' data-bind='" + path + "' value='" + h(v) + "'" + num() + ">";
        return lab(f.unit ? "<span class='unit'>" + n + "<span>" + h(f.unit) + "</span></span>" : n);
      case "time": return lab("<input class='input' id='" + id + "' type='time' data-bind='" + path + "' value='" + h(v) + "'>");
      case "date": return lab("<input class='input' id='" + id + "' type='date' data-bind='" + path + "' value='" + h(v) + "'>");
      case "textarea": return lab("<textarea class='input textarea' id='" + id + "' data-bind='" + path + "' rows='3'>" + h(v) + "</textarea>");
      case "select":
        return lab("<select class='input' id='" + id + "' data-bind='" + path + "'>" + (f.empty !== undefined ? "<option value=''>" + h(f.empty) + "</option>" : "") +
          optionsOf(f).map(function (o) { return "<option value='" + h(o[0]) + "'" + (String(o[0]) === String(v) ? " selected" : "") + ">" + h(o[1]) + "</option>"; }).join("") + "</select>");
      case "checkbox":
        return "<div class='field-wrap'><label class='check'><input type='checkbox' id='" + id + "' data-bind='" + path + "'" + (v ? " checked" : "") + "><span>" + h(f.label) + "</span></label>" +
          (f.help ? "<p class='help'>" + h(f.help) + "</p>" : "") + "</div>";
      case "radio":
        return "<fieldset class='fs'><legend class='label'>" + h(f.label) + "</legend><div class='radio-group'>" + optionsOf(f).map(function (o) {
          return "<label class='radio'><input type='radio' name='" + id + "' value='" + h(o[0]) + "' data-bind='" + path + "'" + (String(o[0]) === String(v) ? " checked" : "") + "><span>" + h(o[1]) + "</span></label>";
        }).join("") + "</div>" + (f.help ? "<p class='help'>" + h(f.help) + "</p>" : "") + "</fieldset>";
      case "days":
        var days = Array.isArray(v) ? v : [];
        return "<div class='field-wrap'><p class='label'>" + h(f.label) + "</p><div class='day-toggles' role='group' aria-label='" + h(f.label) + "'>" + DAYS.map(function (d, di) {
          return "<button type='button' class='day-btn' data-act='mod-day' data-path='" + path + "' data-d='" + di + "' aria-pressed='" + (days.indexOf(di) >= 0) + "'>" + d + "</button>";
        }).join("") + "</div></div>";
      case "list":
        var rows = Array.isArray(v) ? v : [];
        var shown = f.fields.filter(function (sf) { return sf.type !== "id"; });
        return "<div class='field-wrap span-2'>" + (f.help ? "<p class='help'>" + h(f.help) + "</p>" : "") + "<div class='table-wrap'><table class='data-table compact'><thead><tr>" +
          shown.map(function (sf) { return "<th>" + h(sf.label) + "</th>"; }).join("") + "<th><span class='visually-hidden'>빼기</span></th></tr></thead><tbody>" +
          (rows.length ? rows.map(function (row, ri) {
            return "<tr>" + shown.map(function (sf) { return "<td>" + fieldHtml(path + "." + ri + "." + sf.key, sf, row[sf.key], true) + "</td>"; }).join("") +
              "<td><button type='button' class='icon-btn' data-act='list-del' data-path='" + path + "' data-i='" + ri + "' aria-label='" + (ri + 1) + "번째 줄 빼기'>" + ICON.x + "</button></td></tr>";
          }).join("") : "<tr><td colspan='" + (shown.length + 1) + "' class='help'>아직 없어요.</td></tr>") +
          "</tbody></table></div><button type='button' class='btn btn-line' data-act='list-add' data-path='" + path + "'>" + h(f.addLabel || f.label + " 추가 +") + "</button></div>";
      default:
        return lab("<input class='input' id='" + id + "' type='text' data-bind='" + path + "' value='" + h(v) + "'" + (f.placeholder ? " placeholder='" + h(f.placeholder) + "'" : "") + ">");
    }
  }
  function renderModule(m) {
    var vals = state.modules[m.key];
    return "<div class='panel-head'><div><h2 class='title'>" + h(m.name) + "</h2><p class='panel-desc'>" + h(m.desc || "") + "</p></div>" +
      (m.owner ? chip("chip-none", "만든 사람: " + m.owner) : "") + "</div>" +
      (m.cards || []).map(function (c) {
        return "<div class='card form-card'>" + (c.title ? "<div><h3 class='card-title'>" + h(c.title) + "</h3>" + (c.help ? "<p class='help'>" + h(c.help) + "</p>" : "") + "</div>" : "") +
          "<div class='form-grid'>" + (c.fields || []).map(function (f) { return fieldHtml("modules." + m.key + "." + f.key, f, vals[f.key]); }).join("") + "</div></div>";
      }).join("");
  }
  function getPath(obj, path) { return path.split(".").reduce(function (o, k) { return o === undefined || o === null ? undefined : o[k]; }, obj); }
  function fieldDef(path) {
    // "modules.attendance.limits" → 그 필드 정의
    var p = path.split("."), m = MODULES.filter(function (x) { return x.key === p[1]; })[0], found = null;
    (m.cards || []).forEach(function (c) { (c.fields || []).forEach(function (f) { if (f.key === p[2]) found = f; }); });
    return found;
  }

  function sectionHead(key, actions) {
    var s = SECTIONS.filter(function (x) { return x.key === key; })[0];
    return "<div class='panel-head'><div><h2 class='title'>" + h(s.name) + "</h2><p class='panel-desc'>" + h(s.desc) + "</p></div>" + (actions || "") + "</div>";
  }
  function input(bind, value, attrs) {
    return "<input class='input' data-bind='" + bind + "' value='" + h(value) + "' " + (attrs || "type='text'") + ">";
  }

  var RENDER = {
    org: function () {
      var o = state.org;
      return sectionHead("org") +
        "<div class='card form-card'><div class='form-grid'>" +
        "<label class='field'>기관명" + input("org.name", o.name) + "</label>" +
        "<label class='field'>자치구·시군구" + input("org.gu", o.gu, "type='text' placeholder='예) ○○구, ○○시, ○○군'") + "</label>" +
        "<label class='field'>기관장 이름" + input("org.head", o.head) + "</label>" +
        "<label class='field'>전화" + input("org.tel", o.tel, "type='tel'") + "</label>" +
        "<label class='field span-2'>주소" + input("org.addr", o.addr) + "</label>" +
        "<label class='field'>회계연도 시작 월<select class='input' data-bind='org.fyStart' data-type='number'>" +
          [1, 3, 7].map(function (m) { return "<option value='" + m + "'" + (m === Number(o.fyStart) ? " selected" : "") + ">" + m + "월</option>"; }).join("") + "</select></label>" +
        "</div></div>" +
        "<p class='help'>결재선은 ‘조직·결재선’에서 팀별로 정해요.</p>";
    },
    team: function () {
      if (!state.teams.some(function (t) { return t.id === teamPick; })) teamPick = state.teams[0].id;
      var ti = state.teams.findIndex(function (t) { return t.id === teamPick; }), cur = state.teams[ti];
      var members = function (t) { return state.staff.filter(function (s) { return s.team === t.id; }); };
      var tabs = "<div class='sub-tabs' role='tablist' aria-label='조직·결재선'>" +
        [["teams", "팀 목록", state.teams.length + "개"], ["lines", "결재선 관리", cur.name]].map(function (x) {
          return "<button type='button' role='tab' class='sub-tab' id='subtab-" + x[0] + "' data-subtab='" + x[0] + "' aria-controls='subpanel-" + x[0] + "' aria-selected='" + (teamTab === x[0]) + "'" + (teamTab === x[0] ? "" : " tabindex='-1'") + ">" +
            h(x[1]) + " <span class='sub-tab-meta'>" + h(x[2]) + "</span></button>";
        }).join("") + "</div>";
      var teamsPanel =
        "<div class='card form-card'><div class='card-head'><div><h3 class='card-title'>팀 목록</h3><p class='help'>기관의 팀을 모두 적어요. 직원의 팀은 ‘권한·기록’에서 정해요.</p></div>" +
        "<button type='button' class='btn btn-line' data-act='add-team'>팀 추가 +</button></div>" +
        "<ul class='team-list'>" + state.teams.map(function (t, i) {
          var m = members(t);
          return "<li><label class='field grow'><span class='visually-hidden'>" + (i + 1) + "번째 팀 이름</span>" + input("teams." + i + ".name", t.name, "type='text' data-rerender-team='1'") + "</label>" +
            "<span class='help team-meta'>팀원 " + m.length + "명 · 결재선 " + t.lines.length + "개</span>" +
            "<button type='button' class='btn btn-line' data-act='pick-team' data-id='" + t.id + "'>결재선 보기</button>" +
            "<button type='button' class='icon-btn' data-act='del-team' data-i='" + i + "' aria-label='" + h(t.name) + " 삭제'" + (state.teams.length < 2 ? " disabled" : "") + ">" + ICON.x + "</button></li>";
        }).join("") + "</ul></div>";
      var linesPanel =
        "<div class='card form-card'><div class='card-head'><div><h3 class='card-title'>결재선 관리</h3><p class='help'>팀을 고르면 그 팀의 결재선만 보여요.</p></div>" +
        "<label class='field team-pick'>팀 고르기<select class='input' id='team-pick'>" + state.teams.map(function (t) {
          return "<option value='" + t.id + "'" + (t.id === teamPick ? " selected" : "") + ">" + h(t.name) + " (결재선 " + t.lines.length + "개)</option>";
        }).join("") + "</select></label></div>" +
        "<p class='help'>" + h(cur.name) + " 팀원: " + (members(cur).length ? members(cur).map(function (m) { return h(m.name) + " 님"; }).join(", ") : "없음") + "</p>" +
        cur.lines.map(function (l, j) { return lineHtml(cur, ti, l, j); }).join("") +
        "<button type='button' class='btn btn-line' data-act='add-line' data-i='" + ti + "'>" + h(cur.name) + " 결재선 추가 +</button></div>";
      return sectionHead("team") + tabs +
        "<div role='tabpanel' id='subpanel-" + teamTab + "' aria-labelledby='subtab-" + teamTab + "'>" + (teamTab === "teams" ? teamsPanel : linesPanel) + "</div>";
    },
    programs: function () {
      return sectionHead("programs", "<button type='button' class='btn btn-line' data-act='add-program'>사업 추가 +</button>") +
        "<div class='card table-card'><div class='table-wrap'><table class='data-table'><thead><tr><th>운영</th><th>사업(지침 용어)</th><th>보고서에 쓸 이름</th><th>정원 · 1식 단가</th><th>운영 요일 · 대체식 요일</th></tr></thead><tbody>" +
        state.programs.map(function (p, i) {
          return "<tr" + (p.on ? "" : " class='is-off'") + "><td><label class='check'><input type='checkbox' data-bind='programs." + i + ".on'" + (p.on ? " checked" : "") + "><span class='visually-hidden'>" + h(p.name) + " 운영</span></label></td>" +
            "<td class='card-title'>" + h(p.name) + "</td>" +
            "<td><label class='alias'><span class='visually-hidden'>" + h(p.name) + " 보고서 이름</span>" + input("programs." + i + ".alias", p.alias) + "</label></td>" +
            "<td><div class='day-rows'>" +
              "<span class='label' aria-hidden='true'>정원</span><label class='unit'><span class='visually-hidden'>" + h(p.name) + " 정원</span>" + input("programs." + i + ".capacity", p.capacity, "type='number' min='0' data-type='number'") + "<span>명</span></label>" +
              "<span class='label' aria-hidden='true'>단가</span><label class='unit'><span class='visually-hidden'>" + h(p.name) + " 1식 단가</span>" + input("programs." + i + ".price", p.price, "type='number' min='0' step='100' data-type='number'") + "<span>원</span></label>" +
            "</div></td>" +
            "<td><div class='day-rows'>" +
              "<span class='label' aria-hidden='true'>운영</span><div class='day-toggles' role='group' aria-label='" + h(p.name) + " 운영 요일'>" + DAYS.map(function (d, di) {
                return "<button type='button' class='day-btn' data-act='toggle-day' data-i='" + i + "' data-d='" + di + "' aria-pressed='" + (p.days.indexOf(di) >= 0) + "'>" + d + "</button>";
              }).join("") + "</div>" +
              "<span class='label' aria-hidden='true'>대체식</span><div class='day-toggles' role='group' aria-label='" + h(p.name) + " 대체식 요일'>" + DAYS.map(function (d, di) {
                return "<button type='button' class='day-btn' data-act='toggle-subday' data-i='" + i + "' data-d='" + di + "' aria-pressed='" + ((p.subDays || []).indexOf(di) >= 0) + "'>" + d + "</button>";
              }).join("") + "</div></div></td></tr>";
        }).join("") + "</tbody></table></div></div>" +
        "<p class='help'>사업 이름(지침 용어)은 모든 기관이 같고, ‘보고서에 쓸 이름’만 우리 기관 양식에 맞게 바꿔요.</p>" +
        "<p class='help'>대체식 요일은 문을 닫는 요일에 대체식(간편식)을 드리는 날이에요. 대체식 요일이 있는 사업은 운영 달력의 공휴일·휴관일에도 대체식을 드리고, 대체식 요일이 없는 사업은 공휴일에도 운영 요일대로 나가요.</p>";
    },
    calendar: function () {
      var years = {};
      years[calYear] = true;
      var now = TodayMeal.today().getFullYear();
      years[now] = true; years[now + 1] = true;
      state.calendar.forEach(function (c) { if (c.date) years[c.date.slice(0, 4)] = true; });
      var rows = state.calendar.map(function (c, i) { return { c: c, i: i }; })
        .filter(function (x) { return !x.c.date || x.c.date.slice(0, 4) === calYear; })
        .sort(function (a, b) { return (a.c.date || "9999").localeCompare(b.c.date || "9999"); });
      var count = function (k) { return rows.filter(function (x) { return x.c.date && x.c.kind === k; }).length; };
      return sectionHead("calendar", "<button type='button' class='btn btn-line' data-act='add-cal'>날짜 추가 +</button>") +
        "<div class='card table-card'><div class='card-head'><label class='field team-pick'>보는 해<select class='input' id='cal-year'>" +
          Object.keys(years).sort().map(function (y) { return "<option value='" + y + "'" + (y === calYear ? " selected" : "") + ">" + y + "년</option>"; }).join("") + "</select></label>" +
          "<p class='help'>" + calYear + "년 · 공휴일·휴관일 " + count("holiday") + "일 · 특식일 " + count("special") + "일</p></div>" +
        (rows.length ? "<div class='table-wrap'><table class='data-table'><thead><tr><th>날짜</th><th>종류</th><th>이름</th><th><span class='visually-hidden'>빼기</span></th></tr></thead><tbody>" +
          rows.map(function (x) {
            var c = x.c, i = x.i, label = (c.date || "새 날짜") + " " + (c.name || "");
            return "<tr><td><label class='unit cal-date'><span class='visually-hidden'>" + h(label) + " 날짜</span>" + input("calendar." + i + ".date", c.date, "type='date'") + "<span class='cal-dow'>" + dow(c.date) + "</span></label></td>" +
              "<td><label><span class='visually-hidden'>" + h(label) + " 종류</span><select class='input' data-bind='calendar." + i + ".kind'>" +
                [["holiday", "공휴일·휴관일"], ["special", "특식일"]].map(function (o) { return "<option value='" + o[0] + "'" + (o[0] === c.kind ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select></label></td>" +
              "<td><label><span class='visually-hidden'>" + h(label) + " 이름</span>" + input("calendar." + i + ".name", c.name, "type='text' placeholder='예) 한글날'") + "</label></td>" +
              "<td><button type='button' class='icon-btn' data-act='del-cal' data-i='" + i + "' aria-label='" + h(label) + " 빼기'>" + ICON.x + "</button></td></tr>";
          }).join("") + "</tbody></table></div>"
          : "<p class='help'>" + calYear + "년 날짜가 아직 없어요. ‘날짜 추가 +’로 공휴일과 특식일을 넣어 주세요.</p>") +
        "</div>" +
        "<p class='help'>공휴일·휴관일에는 대체식 요일이 있는 사업(사업 설정)은 대체식을 드리고, 대체식 요일이 없는 사업은 운영 요일대로 나가요. 특식일은 그날 운영하는 사업의 식사가 특식이 돼요.</p>" +
        "<p class='help'>다음 해 공휴일과 우리 기관 특식일은 해마다 넣어 주세요. 기관이 쉬는 날(휴관일)도 공휴일·휴관일로 넣어요.</p>";
    },
    funds: function () {
      return sectionHead("funds") +
        "<div class='two-col'>" +
        "<div class='card form-card'><div class='card-head'><h3 class='card-title'>재원</h3><button type='button' class='btn btn-line' data-act='add-fund'>재원 추가 +</button></div>" +
        "<ul class='plain-list'>" + state.funds.map(function (f, i) {
          return "<li><label class='check'><input type='checkbox' data-bind='funds." + i + ".on'" + (f.on ? " checked" : "") + "><span>" + h(f.name) + "</span></label>" +
            "<label class='field grow'>보고서에 쓸 이름" + input("funds." + i + ".alias", f.alias) + "</label></li>";
        }).join("") + "</ul></div>" +
        "<div class='card form-card'><div class='card-head'><h3 class='card-title'>지출 종류</h3><button type='button' class='btn btn-line' data-act='add-category'>종류 추가 +</button></div>" +
        "<ul class='plain-list'>" + state.categories.map(function (c, i) {
          return "<li><label class='check'><input type='checkbox' data-bind='categories." + i + ".on'" + (c.on ? " checked" : "") + "><span class='visually-hidden'>" + h(c.name) + " 쓰기</span></label>" +
            "<label class='field grow'><span class='visually-hidden'>지출 종류 이름</span>" + input("categories." + i + ".name", c.name) + "</label></li>";
        }).join("") + "</ul><p class='help'>체크를 끄면 입력 화면 목록에서 숨겨져요. 지난 기록은 그대로 남아요.</p></div>" +
        "</div>";
    },
    schedule: function () {
      return sectionHead("schedule") +
        "<div class='card table-card'><div class='table-wrap'><table class='data-table'><thead><tr><th>보고서</th><th>주기</th><th>마감</th><th>알림</th></tr></thead><tbody>" +
        state.schedules.map(function (s, i) {
          var cycles = ["월", "분기", "반기", "연"];
          return "<tr><td class='card-title'>" + h(s.name) + "</td>" +
            "<td><label><span class='visually-hidden'>" + h(s.name) + " 주기</span><select class='input' data-bind='schedules." + i + ".cycle'>" +
              cycles.map(function (c) { return "<option" + (c === s.cycle ? " selected" : "") + ">" + c + "</option>"; }).join("") + "</select></label></td>" +
            "<td><label class='unit'><span>" + (s.cycle === "연" ? "다음 해 1월" : "끝난 다음 달") + "</span>" + input("schedules." + i + ".due", s.due, "type='number' min='1' max='31' data-type='number' aria-label='" + h(s.name) + " 마감일'") + "<span>일까지</span></label></td>" +
            "<td><label class='unit'>" + input("schedules." + i + ".remind", s.remind, "type='number' min='0' max='30' data-type='number' aria-label='" + h(s.name) + " 알림'") + "<span>일 전에 알림</span></label></td></tr>";
        }).join("") + "</tbody></table></div></div>";
    },
    forms: function () {
      if (editor) return renderEditor();
      return sectionHead("forms", "<div class='panel-actions'><button type='button' class='btn btn-line' data-act='import-gu'>같은 구 양식 가져오기</button><button type='button' class='btn btn-dark' data-act='new-form'>양식 추가 +</button></div>") +
        "<div class='form-list'>" + state.forms.map(function (f) {
          var st = formStatus(f);
          return "<article class='card form-item'><div class='form-item-main'><h3 class='card-title'>" + h(f.name) + "</h3>" +
            "<p class='help'>" + (f.sheet ? h(f.file) + " · 칸 연결 " + Object.keys(f.cellMap).length + "곳" + (f.table ? " · 표 1개" : "") + (f.updated ? " · " + h(f.updated) + " 수정" : "") : "아직 양식 파일을 올리지 않았어요.") + "</p>" +
            "<p class='help'>결재선: " + h(lineName(f.approval)) + "</p>" +
            "<p>" + chip(st.cls, st.text) + (f.share === "gu" ? " " + chip("chip-none", state.org.gu + " 공유 중") : "") + "</p></div>" +
            "<button type='button' class='btn " + (f.sheet ? "btn-line" : "btn-dark") + "' data-act='edit-form' data-id='" + f.id + "'>" + (f.sheet ? "양식 설정하기" : "양식 올리기") + "</button></article>";
        }).join("") + "</div>" +
        "<div class='card shared-box' id='shared-box' hidden></div>";
    },
    roles: function () {
      var roles = ["기관 관리자", "담당자", "보기만"];
      return sectionHead("roles") +
        "<div class='two-col'>" +
        "<div class='card table-card'><h3 class='card-title pad'>직원 권한</h3><div class='table-wrap'><table class='data-table'><thead><tr><th>이름</th><th>직위</th><th>팀</th><th>권한</th></tr></thead><tbody>" +
        state.staff.map(function (s, i) {
          return "<tr><td>" + h(s.name) + " 님</td><td>" + h(s.title) + "</td>" +
            "<td><label><span class='visually-hidden'>" + h(s.name) + " 팀</span><select class='input' data-bind='staff." + i + ".team' data-rerender='1'>" +
              state.teams.map(function (t) { return "<option value='" + t.id + "'" + (t.id === s.team ? " selected" : "") + ">" + h(t.name) + "</option>"; }).join("") + "</select></label></td><td><label><span class='visually-hidden'>" + h(s.name) + " 권한</span><select class='input' data-bind='staff." + i + ".role'>" +
            roles.map(function (r) { return "<option" + (r === s.role ? " selected" : "") + ">" + r + "</option>"; }).join("") + "</select></label></td></tr>";
        }).join("") + "</tbody></table></div>" +
        "<dl class='role-help'><dt>기관 관리자</dt><dd>모든 설정과 양식을 바꿔요.</dd><dt>담당자</dt><dd>입력하고 보고서를 내려받아요. 설정은 못 바꿔요.</dd><dt>보기만</dt><dd>화면과 보고서를 보기만 해요.</dd></dl></div>" +
        "<div class='card table-card'><h3 class='card-title pad'>바뀐 기록</h3><ul class='log-list'>" +
        state.log.slice(0, 12).map(function (l) { return "<li><span class='log-at'>" + h(l.at) + " · " + h(l.who) + " 님</span><span>" + h(l.what) + "</span></li>"; }).join("") +
        "</ul></div></div>";
    }
  };

  function lineHtml(t, i, l, j, members) {
    var base = "teams." + i + ".lines." + j;
    var used = state.forms.filter(function (f) { return f.approval && f.approval.line === l.id; }).map(function (f) { return f.name; });
    return "<section class='line-box' aria-label='" + h(t.name + " " + l.name) + "'>" +
      "<div class='card-head'><label class='field grow'>결재선 이름" + input(base + ".name", l.name) + "</label>" +
      "<button type='button' class='btn btn-line' data-act='del-line' data-i='" + i + "' data-j='" + j + "'" + (t.lines.length < 2 ? " disabled" : "") + ">결재선 삭제</button></div>" +
      "<ol class='approval-list'>" + l.steps.map(function (st, k) {
        return "<li><span class='side-no'>" + (k + 1) + "</span>" +
          "<label class='field grow'><span class='visually-hidden'>" + (k + 1) + "번째 결재 직위</span>" + input(base + ".steps." + k + ".title", st.title, "type='text' placeholder='직위'") + "</label>" +
          "<label class='field grow'><span class='visually-hidden'>" + (k + 1) + "번째 결재자</span><select class='input' data-bind='" + base + ".steps." + k + ".person'>" +
            "<option value=''>결재자 정하지 않음</option>" + state.staff.map(function (m) {
              return "<option value='" + h(m.name) + "'" + (m.name === st.person ? " selected" : "") + ">" + h(m.name) + " 님 · " + h(m.title) + (m.team !== t.id ? " (다른 팀)" : "") + "</option>";
            }).join("") + "</select></label>" +
          "<button type='button' class='icon-btn' data-act='up-step' data-i='" + i + "' data-j='" + j + "' data-k='" + k + "' aria-label='위로'" + (k === 0 ? " disabled" : "") + ">" + ICON.up + "</button>" +
          "<button type='button' class='icon-btn' data-act='del-step' data-i='" + i + "' data-j='" + j + "' data-k='" + k + "' aria-label='빼기'" + (l.steps.length < 2 ? " disabled" : "") + ">" + ICON.x + "</button></li>";
      }).join("") + "</ol>" +
      "<div class='line-foot'><button type='button' class='btn btn-line' data-act='add-step' data-i='" + i + "' data-j='" + j + "'>결재 칸 추가 +</button>" +
      signTable(l) + "</div>" +
      (used.length ? "<p class='help'>이 결재선을 쓰는 양식: " + used.map(h).join(", ") + "</p>" : "") +
      "</section>";
  }
  function signTable(l) {
    return "<table class='sign-preview' aria-label='결재란 미리 보기'><tr>" + l.steps.map(function (st) { return "<th>" + h(st.title) + "</th>"; }).join("") + "</tr><tr>" +
      l.steps.map(function (st) { return "<td>" + h(st.person) + "</td>"; }).join("") + "</tr></table>";
  }

  var ICON = {
    up: "<svg width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round' aria-hidden='true'><path d='m18 15-6-6-6 6'/></svg>",
    x: "<svg width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' aria-hidden='true'><path d='M18 6 6 18M6 6l12 12'/></svg>",
    upload: "<svg width='28' height='28' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round' aria-hidden='true'><path d='M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4'/><path d='m17 8-5-5-5 5'/><path d='M12 3v12'/></svg>"
  };

  /* ===== 양식 연결 편집기 ===== */
  var STEPS = ["양식 파일", "칸 연결", "표 영역", "서식·거르기", "미리보기·저장"];

  function openEditor(id) {
    var f = state.forms.filter(function (x) { return x.id === id; })[0];
    var draft = clone(f);
    if (!draft.approval) draft.approval = { team: state.teams[0].id, line: state.teams[0].lines[0].id };
    if (!draft.format) draft.format = { date: "dot", money: "plain", mask: true, programs: [], funds: [], fileName: "{기관명}_" + f.name.replace(/[^\w가-힣]/g, "") + "_{연도}년_{분기}분기" };
    editor = { formId: id, step: draft.sheet ? 1 : 0, selected: null, draft: draft, pickerGroup: "기관", orig: JSON.stringify(draft) };
    render();
  }

  function renderEditor() {
    var d = editor.draft;
    var steps = "<ol class='stepper'>" + STEPS.map(function (s, i) {
      var can = i === 0 || d.sheet;
      return "<li><button type='button' class='step-btn' data-step='" + i + "'" + (i === editor.step ? " aria-current='step'" : "") + (can ? "" : " disabled") + ">" +
        "<span class='side-no'>" + (i + 1) + "</span>" + h(s) + "</button></li>";
    }).join("") + "</ol>";
    var body = [stepFile, stepCells, stepTable, stepFormat, stepPreview][editor.step]();
    var nav = "<div class='editor-nav'>" +
      (editor.step > 0 ? "<button type='button' class='btn btn-line' data-step='" + (editor.step - 1) + "'>← 이전</button>" : "<span></span>") +
      (editor.step < STEPS.length - 1
        ? "<button type='button' class='btn btn-dark' data-step='" + (editor.step + 1) + "'" + (d.sheet ? "" : " disabled") + ">다음: " + STEPS[editor.step + 1] + " →</button>"
        : "<button type='button' class='btn btn-dark' data-act='save-form'>양식 저장</button>") + "</div>";
    return "<div class='editor-head'><button type='button' class='btn btn-line' data-act='close-editor'>← 양식 목록</button>" +
      "<div><p class='eyebrow'>보고 양식 설정</p><h2 class='title'>" + h(d.name) + "</h2></div></div>" + steps + body + nav;
  }

  function stepFile() {
    var d = editor.draft;
    var sheets = editor.book && editor.book.sheets.length > 1
      ? "<label class='field'>쓸 시트<select class='input' data-act-change='pick-sheet'>" + editor.book.sheets.map(function (s, i) {
          return "<option value='" + i + "'" + (d.sheet && s.name === d.sheet.name ? " selected" : "") + ">" + h(s.name) + "</option>";
        }).join("") + "</select></label>" : "";
    return "<div class='card form-card'>" +
      "<h3 class='card-title'>1. 기관이 쓰는 엑셀 양식을 올려요</h3>" +
      "<p class='help'>구청이나 시에 내는 양식 파일(.xlsx)을 그대로 올려요. 칸 모양과 병합은 그대로 두고, 값만 채워 넣어요.</p>" +
      "<label class='drop-zone' id='drop-zone'>" + ICON.upload +
        "<span class='card-title'>여기에 파일을 끌어다 놓거나 눌러서 골라요</span><span class='help'>엑셀 파일(.xlsx)만 돼요. 한글(.hwp) 양식은 아직 안 돼요.</span>" +
        "<input type='file' id='file-input' accept='.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'></label>" +
      "<p class='form-error' id='file-error' role='alert'></p>" +
      "<div class='file-row'>" + (d.sheet ? "<p>" + chip("chip-ok", "올린 양식") + " " + h(d.file) + " · 시트 ‘" + h(d.sheet.name) + "’</p>" : "<p class='help'>올린 양식이 없어요.</p>") +
      "<button type='button' class='btn btn-line' data-act='use-sample'>예시 양식으로 해 보기</button></div>" + sheets +
      (d.sheet ? "<div class='sheet-wrap'>" + gridHtml(d.sheet, { mode: "view" }) + "</div>" : "") + "</div>";
  }

  function mapLabels() {
    var m = {};
    Object.keys(editor.draft.cellMap).forEach(function (k) { m[k] = itemLabel(editor.draft.cellMap[k]); });
    return m;
  }

  function stepCells() {
    var d = editor.draft, sel = editor.selected;
    var picker;
    if (!sel) {
      picker = "<p class='card-title'>값을 넣을 칸을 눌러요</p><p class='help'>왼쪽 엑셀 화면에서 빈칸을 누르면, 그 칸에 들어갈 값을 여기서 골라요.</p>" +
        "<button type='button' class='btn btn-line full' data-act='auto-map'>자동으로 연결해 보기</button>" +
        "<p class='help'>‘기관명’, ‘보고 기간’처럼 옆 칸에 이름이 적힌 빈칸을 찾아 알맞은 값을 연결해요. 연결한 뒤 꼭 확인해 주세요.</p>" +
        connectedList();
    } else {
      var cur = d.cellMap[sel];
      var groups = ["기관", "기간", "예산", "출석·식수", "지출", "결재"];
      var g = editor.pickerGroup;
      var list = "";
      if (g === "예산") {
        list = "<div class='builder'>" +
          "<label class='field'>항목<select class='input' id='b-measure'>" + BUDGET_MEASURES.map(function (m) { return "<option value='" + m[0] + "'>" + m[1] + "</option>"; }).join("") + "</select></label>" +
          "<label class='field'>사업<select class='input' id='b-program'><option value='all'>전체 사업 합계</option>" + onPrograms().map(function (p) { return "<option value='" + p.key + "'>" + h(p.name) + "</option>"; }).join("") + "</select></label>" +
          "<label class='field'>재원<select class='input' id='b-fund'><option value='all'>전체 재원 합계</option>" + onFunds().map(function (f) { return "<option value='" + f.key + "'>" + h(f.name) + "</option>"; }).join("") + "</select></label>" +
          "<p class='help' id='b-example'></p>" +
          "<button type='button' class='btn btn-dark full' data-act='map-budget'>이 값 넣기</button></div>";
      } else if (g === "출석·식수") {
        list = "<div class='builder'>" +
          "<label class='field'>항목<select class='input' id='m-measure'>" + MEAL_MEASURES.map(function (m) { return "<option value='" + m[0] + "'>" + m[1] + "</option>"; }).join("") + "</select></label>" +
          "<label class='field'>사업<select class='input' id='m-program'><option value='all'>전체 사업 합계</option>" + onPrograms().map(function (p) { return "<option value='" + p.key + "'>" + h(p.name) + "</option>"; }).join("") + "</select></label>" +
          "<p class='help' id='m-example'></p>" +
          "<button type='button' class='btn btn-dark full' data-act='map-meal'>이 값 넣기</button>" +
          "<p class='help'>출석·식수 화면에서 입력한 자료를 가져와요.</p></div>";
      } else if (g === "결재") {
        fmt = d.format; currentApproval = d.approval;
        var fl = findLine(d.approval);
        list = "<p class='help'>결재선: " + h(lineName(d.approval)) + " (4단계 ‘서식·거르기’에서 바꿔요)</p>" +
          "<ul class='item-list'>" + (fl ? fl.line.steps : []).map(function (st, k) {
            var id = "sign|" + (k + 1);
            return "<li><button type='button' class='item-btn' data-map='" + id + "'" + (cur === id ? " aria-pressed='true'" : "") + "><span>결재 " + (k + 1) + "번 칸</span><span class='item-ex'>" + h(itemValue(id)) + "</span></button></li>";
          }).join("") + "</ul>";
      } else {
        fmt = d.format; currentFormat = d.format;
        list = "<ul class='item-list'>" + Object.keys(SIMPLE_ITEMS).filter(function (k) { return SIMPLE_ITEMS[k].group === g; }).map(function (k) {
          return "<li><button type='button' class='item-btn' data-map='" + k + "'" + (cur === k ? " aria-pressed='true'" : "") + "><span>" + h(SIMPLE_ITEMS[k].label) + "</span><span class='item-ex'>" + h(itemValue(k)) + "</span></button></li>";
        }).join("") + "</ul>";
      }
      picker = "<div class='picker-head'><p class='card-title'>" + sel + " 칸에 넣을 값</p>" +
        (cur ? "<p>" + chip("chip-ok", itemLabel(cur)) + " <button type='button' class='link-btn' data-act='unmap'>연결 지우기</button></p>" : "<p class='help'>아직 연결 안 됨</p>") + "</div>" +
        "<div class='group-tabs' role='group' aria-label='값 종류'>" + groups.map(function (x) {
          return "<button type='button' class='btn btn-line btn-pill' data-group='" + x + "' aria-pressed='" + (x === g) + "'>" + x + "</button>";
        }).join("") + "</div>" + list +
        "<button type='button' class='link-btn' data-act='deselect'>칸 고르기 그만</button>";
    }
    return "<div class='card form-card'><h3 class='card-title'>2. 칸마다 들어갈 값을 골라요</h3>" +
      "<p class='help'>표 바깥의 한 칸짜리 값(기관명, 기간, 합계 등)을 연결해요. 줄이 늘어나는 지출 목록은 다음 단계에서 정해요.</p>" +
      "<div class='mapper'><div class='sheet-wrap'>" + gridHtml(d.sheet, { mode: "cell", map: mapLabels(), selected: sel, tableRow: d.table ? d.table.row : null }) + "</div>" +
      "<aside class='picker'>" + picker + "</aside></div></div>";
  }
  function connectedList() {
    var keys = Object.keys(editor.draft.cellMap);
    if (!keys.length) return "";
    return "<p class='card-title'>연결한 칸 " + keys.length + "곳</p><ul class='connected'>" + keys.map(function (k) {
      return "<li><button type='button' class='link-btn' data-cell='" + k + "'>" + k + "</button> " + h(itemLabel(editor.draft.cellMap[k])) + "</li>";
    }).join("") + "</ul>";
  }

  function stepTable() {
    var d = editor.draft, t = d.table;
    var colsHtml = "";
    if (t) {
      colsHtml = "<div class='table-wrap'><table class='data-table compact'><thead><tr><th>열</th><th>양식의 열 이름</th><th>넣을 값</th></tr></thead><tbody>";
      for (var c = 0; c < d.sheet.cols; c++) {
        var cn = colName(c), head = d.sheet.cells[cn + t.row] || "";
        colsHtml += "<tr><td>" + cn + "</td><td>" + h(head || "-") + "</td><td><label><span class='visually-hidden'>" + cn + "열에 넣을 값</span><select class='input' data-tcol='" + cn + "'>" +
          TABLE_FIELDS.map(function (f) { return "<option value='" + f[0] + "'" + ((t.cols[cn] || "") === f[0] ? " selected" : "") + ">" + f[1] + "</option>"; }).join("") + "</select></label></td></tr>";
      }
      colsHtml += "</tbody></table></div>" +
        "<div class='form-grid'>" +
        "<label class='field'>순서<select class='input' data-tset='sort'>" + [["date", "지급일 순"], ["program", "사업 순 → 지급일 순"], ["fund", "재원 순 → 지급일 순"]].map(function (o) { return "<option value='" + o[0] + "'" + (t.sort === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select></label>" +
        "<label class='field'>소계 줄<select class='input' data-tset='subtotal'>" + [["none", "넣지 않기"], ["program", "사업별 소계"], ["fund", "재원별 소계"]].map(function (o) { return "<option value='" + o[0] + "'" + (t.subtotal === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select></label>" +
        "<label class='field'>줄이 모자라면<select class='input' data-tset='overflow'>" + [["insert", "줄을 늘려서 모두 넣기"], ["fixed", "정해진 줄 수만 쓰고 다음 장으로"]].map(function (o) { return "<option value='" + o[0] + "'" + (t.overflow === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select></label>" +
        "<label class='field'>한 장에 넣을 줄 수<input class='input' type='number' min='1' data-tset='maxRows' value='" + h(t.maxRows) + "'" + (t.overflow === "fixed" ? "" : " disabled") + "></label>" +
        "</div><button type='button' class='link-btn' data-act='clear-table'>표 영역 지우기</button>";
    }
    return "<div class='card form-card'><h3 class='card-title'>3. 지출 목록이 들어갈 표를 정해요</h3>" +
      "<p class='help'>표에서 <strong>첫 번째 내용 줄</strong>의 줄 번호를 눌러요. 지출 건수만큼 이 줄이 늘어나고, 그 아래(합계·결재란)는 아래로 밀려요.</p>" +
      (t ? "<p>" + chip("chip-ok", (t.row + 1) + "번 줄부터 지출 목록") + (editor.guessed ? " " + chip("chip-warn", "열 이름을 보고 자동으로 맞췄어요. 확인해 주세요") : "") + "</p>" : "<p>" + chip("chip-warn", "아직 표 시작 줄을 고르지 않았어요") + "</p>") +
      "<div class='sheet-wrap'>" + gridHtml(d.sheet, { mode: "row", map: mapLabels(), tableRow: t ? t.row : null }) + "</div>" + colsHtml + "</div>";
  }

  function stepFormat() {
    var f = editor.draft.format;
    var progChecks = onPrograms().map(function (p) {
      return "<label class='check'><input type='checkbox' data-fset-list='programs' value='" + p.key + "'" + (!f.programs.length || f.programs.indexOf(p.key) >= 0 ? " checked" : "") + "><span>" + h(p.name) + "</span></label>";
    }).join("");
    var fundChecks = onFunds().map(function (x) {
      return "<label class='check'><input type='checkbox' data-fset-list='funds' value='" + x.key + "'" + (!f.funds.length || f.funds.indexOf(x.key) >= 0 ? " checked" : "") + "><span>" + h(x.name) + "</span></label>";
    }).join("");
    var radio = function (name, opts) {
      return "<div class='radio-group' role='radiogroup'>" + opts.map(function (o) {
        return "<label class='radio'><input type='radio' name='" + name + "' value='" + o[0] + "' data-fset='" + name + "'" + (f[name] === o[0] ? " checked" : "") + "><span>" + o[1] + "</span></label>";
      }).join("") + "</div>";
    };
    var vars = { "기관명": state.org.name, "연도": SAMPLE.year, "분기": SAMPLE.quarter, "자치구": state.org.gu };
    var fileName = f.fileName.replace(/\{([^{}]+)\}/g, function (m, k) { return vars[k] !== undefined ? vars[k] : m; }) + ".xlsx";
    return "<div class='card form-card'><h3 class='card-title'>4. 값 모양과 넣을 범위를 정해요</h3>" +
      "<fieldset class='fs'><legend class='label'>날짜 모양</legend>" + radio("date", [["dot", "2026.7.3."], ["dash", "2026-07-03"], ["korean", "7월 3일"]]) + "</fieldset>" +
      "<fieldset class='fs'><legend class='label'>금액 모양</legend>" + radio("money", [["plain", "1,860,000"], ["won", "1,860,000원"], ["thousand", "1,860 (천원)"]]) + "</fieldset>" +
      "<fieldset class='fs'><legend class='label'>넣을 사업</legend><div class='check-row'>" + progChecks + "</div></fieldset>" +
      "<fieldset class='fs'><legend class='label'>넣을 재원</legend><div class='check-row'>" + fundChecks + "</div><p class='help'>예) 구청 보고에 구보조금만 넣어야 하면 구보조금만 남겨요.</p></fieldset>" +
      "<fieldset class='fs'><legend class='label'>결재선</legend><div class='form-grid'>" +
        "<label class='field'>팀<select class='input' data-aset='team'>" + state.teams.map(function (t) { return "<option value='" + t.id + "'" + (t.id === editor.draft.approval.team ? " selected" : "") + ">" + h(t.name) + "</option>"; }).join("") + "</select></label>" +
        "<label class='field'>결재선<select class='input' data-aset='line'>" + ((findLine(editor.draft.approval) || { team: state.teams.filter(function (t) { return t.id === editor.draft.approval.team; })[0] || state.teams[0] }).team.lines).map(function (l) {
          return "<option value='" + l.id + "'" + (l.id === editor.draft.approval.line ? " selected" : "") + ">" + h(l.name) + "</option>"; }).join("") + "</select></label></div>" +
        (findLine(editor.draft.approval) ? signTable(findLine(editor.draft.approval).line) : "") +
        "<label class='check'><input type='checkbox' data-fset-bool='signName'" + (f.signName ? " checked" : "") + "><span>결재란에 결재자 이름도 함께 넣기</span></label>" +
        "<p class='help'>엑셀 결재란 칸은 2단계 ‘칸 연결’의 ‘결재’에서 연결해요.</p></fieldset>" +
      "<fieldset class='fs'><legend class='label'>개인정보</legend><label class='check'><input type='checkbox' data-fset-bool='mask'" + (f.mask ? " checked" : "") + "><span>이용자 이름을 이○○처럼 가리기</span></label></fieldset>" +
      "<label class='field'>내려받을 파일 이름" + "<input class='input' data-fset='fileName' value='" + h(f.fileName) + "'></label>" +
      "<div class='chip-row' role='group' aria-label='파일 이름에 넣기'>" + ["기관명", "자치구", "연도", "분기"].map(function (k) {
        return "<button type='button' class='btn btn-line btn-pill' data-insert='{" + k + "}'>{" + k + "} 넣기</button>";
      }).join("") + "</div>" +
      "<p class='help'>예: <strong id='file-preview'>" + h(fileName) + "</strong></p></div>";
  }

  function stepPreview() {
    var d = editor.draft;
    var out = fillSheet(d);
    var checks = [];
    var mapped = Object.keys(d.cellMap).length;
    checks.push(mapped ? ["chip-ok", "한 칸 값 " + mapped + "곳을 연결했어요"] : ["chip-warn", "연결한 칸이 없어요"]);
    if (!d.table) checks.push(["chip-warn", "지출 목록 표를 정하지 않았어요"]);
    else {
      var used = Object.keys(d.table.cols).filter(function (c) { return d.table.cols[c]; }).length;
      checks.push(used ? ["chip-ok", "지출 목록 " + used + "개 열을 연결했어요"] : ["chip-warn", "표의 열을 하나도 연결하지 않았어요"]);
    }
    if (Object.keys(d.cellMap).some(function (k) { return d.cellMap[k].indexOf("meal|") === 0; })) checks.push(["chip-warn", "출석·식수 자료는 그 화면이 연결되면 채워져요. 지금은 예시 값이에요"]);
    out.notes.forEach(function (n) { checks.push(["chip-warn", n]); });
    return "<div class='card form-card'><h3 class='card-title'>5. 채워진 모습을 확인하고 저장해요</h3>" +
      "<p class='help'>" + SAMPLE.year + "년 " + SAMPLE.quarter + "분기 예시 자료로 채운 모습이에요. 초록 칸이 포털이 채운 칸이에요.</p>" +
      "<ul class='check-list'>" + checks.map(function (c) { return "<li>" + chip(c[0], c[0] === "chip-ok" ? "확인" : "확인 필요") + " " + h(c[1]) + "</li>"; }).join("") + "</ul>" +
      "<div class='sheet-wrap'>" + gridHtml(out.sheet, { mode: "view", values: out.values, filledKeys: out.filledKeys, newRows: out.newRows }) + "</div>" +
      "<fieldset class='fs'><legend class='label'>이 양식을 누구와 쓸까요?</legend><div class='radio-group'>" +
        "<label class='radio'><input type='radio' name='share' value='org' data-dset='share'" + (d.share === "org" ? " checked" : "") + "><span>우리 기관만</span></label>" +
        "<label class='radio'><input type='radio' name='share' value='gu' data-dset='share'" + (d.share === "gu" ? " checked" : "") + "><span>" + h(state.org.gu) + " 기관과 공유 (칸 연결도 함께)</span></label>" +
      "</div></fieldset></div>";
  }

  /* 자동 연결: 옆 칸 이름을 보고 빈칸에 값 연결 */
  var LABEL_RULES = [
    [/기관\s*명|시설\s*명/, "org.name"], [/기관장|대표자|시설장|관장\s*명/, "org.head"], [/주\s*소/, "org.addr"], [/전화|연락처/, "org.tel"],
    [/보고\s*기간|집행\s*기간|기\s*간/, "period.label"], [/작성일|보고일|제출일/, "period.written"],
    [/교부\s*액/, "budget|grant|all|all"], [/신청\s*액/, "budget|apply|all|all"], [/분기\s*집행|집행\s*액/, "budget|q|all|all"],
    [/누계/, "budget|ytd|all|all"], [/잔\s*액/, "budget|bal|all|all"], [/집행\s*률/, "budget|rate|all|all"],
    [/연인원|식수/, "meal|total|all"], [/실인원/, "meal|people|all"], [/급식\s*일수/, "meal|days|all"]
  ];
  var HEAD_RULES = [[/번호|연번|순번/, "no"], [/일자|지급일|집행일|날짜/, "date"], [/사업/, "program"], [/재원/, "fund"],
    [/거래처|지급\s*대상|업체|지급처/, "payee"], [/적요|내역|품목/, "detail"], [/금액|집행액|지급액/, "amount"], [/비고/, "note"]];

  function autoMap() {
    var d = editor.draft, sheet = d.sheet, mi = mergeInfo(sheet), n = 0;
    var owner = function (r, c) { var k = ref(r, c); return mi.covered[k] || k; };
    for (var r = 0; r < sheet.rows; r++) {
      for (var c = 1; c < sheet.cols; c++) {
        var k = ref(r, c);
        if (mi.covered[k] || sheet.cells[k] || d.cellMap[k]) continue;
        var left = sheet.cells[owner(r, c - 1)] || "";
        if (!left) continue;
        for (var i = 0; i < LABEL_RULES.length; i++) {
          if (LABEL_RULES[i][0].test(left)) { d.cellMap[k] = LABEL_RULES[i][1]; n++; break; }
        }
        if (/^\s*(합\s*계|총\s*계)\s*$/.test(left) && d.table) {
          var amountCol = Object.keys(d.table.cols).filter(function (x) { return d.table.cols[x] === "amount"; })[0];
          if (amountCol && amountCol + (r + 1) === k) { d.cellMap[k] = "exp|sum"; n++; }
        }
      }
    }
    // "보고합니다" 아래 빈 줄: 작성일, 기관장 직인 줄
    Object.keys(sheet.cells).forEach(function (k) {
      if (!/보고합니다|제출합니다/.test(sheet.cells[k])) return;
      var p = XlsxRead.splitRef(k), fills = ["period.written", "org.signline"], j = 0;
      for (var r2 = p.r + 1; r2 < sheet.rows && j < fills.length; r2++) {
        var k2 = ref(r2, 0);
        if (!sheet.cells[k2] && !mi.covered[k2] && !d.cellMap[k2]) { d.cellMap[k2] = fills[j++]; n++; }
      }
    });
    toast(n ? n + "곳을 자동으로 연결했어요. 맞는지 확인해 주세요." : "자동으로 연결할 칸을 찾지 못했어요. 칸을 눌러 직접 골라 주세요.");
  }
  function guessTable(row) {
    var d = editor.draft, cols = {};
    for (var c = 0; c < d.sheet.cols; c++) {
      var head = d.sheet.cells[colName(c) + row] || "";
      for (var i = 0; i < HEAD_RULES.length; i++) if (HEAD_RULES[i][0].test(head)) { cols[colName(c)] = HEAD_RULES[i][1]; break; }
    }
    return cols;
  }

  /* ===== 그리기 ===== */
  function render() {
    renderNav();
    $("#hero-org").textContent = state.org.name;
    var sec = SECTIONS.filter(function (s) { return s.key === current; })[0];
    $("#settings-body").innerHTML = "<section class='settings-section' aria-label='" + h(sec.name) + "'>" + (sec.module ? renderModule(sec.module) : RENDER[current]()) + "</section>";
    updateExamples();
  }
  function updateExamples() {
    if (!editor || editor.step !== 1) return;
    var be = $("#b-example");
    if (be) be.textContent = "예시 값: " + itemValue("budget|" + $("#b-measure").value + "|" + $("#b-program").value + "|" + $("#b-fund").value);
    var me = $("#m-example");
    if (me) me.textContent = "예시 값: " + itemValue("meal|" + $("#m-measure").value + "|" + $("#m-program").value);
  }

  /* ===== 값 바꾸기 (data-bind="org.name" 같은 경로) ===== */
  function setPath(obj, path, val) {
    var p = path.split("."), o = obj;
    for (var i = 0; i < p.length - 1; i++) o = o[p[i]];
    o[p[p.length - 1]] = val;
  }

  function loadFile(file) {
    var err = $("#file-error");
    if (!/\.xlsx$/i.test(file.name)) { err.textContent = "엑셀(.xlsx) 파일만 올릴 수 있어요. .xls 파일은 엑셀에서 ‘다른 이름으로 저장’으로 .xlsx로 바꿔 주세요."; return; }
    err.textContent = "";
    XlsxRead.read(file).then(function (book) {
      if (!book.sheets.length) throw new Error("시트가 없는 파일이에요.");
      editor.book = book;
      var d = editor.draft;
      d.file = file.name;
      d.sheet = book.sheets[0];
      d.cellMap = {};
      d.table = null;
      editor.selected = null;
      render();
      toast("양식을 읽었어요. 칸 연결은 처음부터 다시 해요.");
    }).catch(function (e) { err.textContent = e.message || "파일을 읽지 못했어요."; });
  }

  function init() {
    document.addEventListener("click", function (e) {
      var t = e.target.closest("button, [data-cell]");
      if (!t || t.disabled) return;
      var act = t.getAttribute("data-act");

      if (t.hasAttribute("data-section")) {
        if (editor && !confirmLeave()) return;
        editor = null; current = t.getAttribute("data-section"); render();
        $("#settings-body").focus();
        return;
      }
      if (t.hasAttribute("data-subtab")) { teamTab = t.getAttribute("data-subtab"); render(); $("#subtab-" + teamTab).focus(); return; }
      if (t.hasAttribute("data-step")) { editor.step = Number(t.getAttribute("data-step")); editor.selected = null; render(); scrollTop(); return; }
      if (t.hasAttribute("data-cell") && editor) { editor.selected = t.getAttribute("data-cell"); editor.pickerGroup = guessGroup(); render(); return; }
      if (t.hasAttribute("data-group")) { editor.pickerGroup = t.getAttribute("data-group"); render(); return; }
      if (t.hasAttribute("data-map")) { editor.draft.cellMap[editor.selected] = t.getAttribute("data-map"); editor.selected = null; render(); return; }
      if (t.hasAttribute("data-pick-row")) {
        var row = Number(t.getAttribute("data-pick-row"));
        var guessed = guessTable(row);
        editor.draft.table = { row: row, cols: guessed, sort: "date", subtotal: "none", overflow: "insert", maxRows: 20 };
        editor.guessed = Object.keys(guessed).length > 0;
        render(); return;
      }
      if (t.hasAttribute("data-insert")) {
        var inp = $("[data-fset='fileName']");
        inp.value += t.getAttribute("data-insert");
        editor.draft.format.fileName = inp.value;
        render(); return;
      }

      switch (act) {
        case "list-add":
          var lp = t.getAttribute("data-path"), lf = fieldDef(lp), row = {};
          lf.fields.forEach(function (sf) {
            row[sf.key] = sf.type === "id" ? "id" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)
              : sf["default"] !== undefined ? sf["default"] : sf.type === "number" ? 0 : sf.type === "select" && sf.empty === undefined ? (optionsOf(sf)[0] || [""])[0] : "";
          });
          getPath(state, lp).push(row); markDirty(); render(); break;
        case "list-del": getPath(state, t.getAttribute("data-path")).splice(Number(t.getAttribute("data-i")), 1); markDirty(); render(); break;
        case "mod-day":
          var dp = t.getAttribute("data-path"), arr = getPath(state, dp) || [], dv = Number(t.getAttribute("data-d")), di = arr.indexOf(dv);
          if (di >= 0) arr.splice(di, 1); else arr.push(dv);
          arr.sort(); setPath(state, dp, arr); markDirty(); t.setAttribute("aria-pressed", di < 0); break;
        case "add-team":
          var tid = "t" + Date.now().toString(36);
          teamPick = tid;
          state.teams.push({ id: tid, name: "새 팀", lines: [{ id: "l" + Date.now().toString(36), name: "기본 결재", steps: [{ title: "담당", person: "" }, { title: "팀장", person: "" }, { title: "관장", person: "" }] }] });
          markDirty(); render(); break;
        case "del-team":
          var ti = Number(t.getAttribute("data-i")), team = state.teams[ti];
          if (!armed("del-team-" + team.id, "‘" + team.name + "’을 지우려면 한 번 더 눌러 주세요. 팀원은 첫 번째 팀으로 옮겨져요.")) break;
          state.teams.splice(ti, 1);
          state.staff.forEach(function (m) { if (m.team === team.id) m.team = state.teams[0].id; });
          fixApprovals(); markDirty(); render(); break;
        case "pick-team":
          teamPick = t.getAttribute("data-id"); teamTab = "lines"; render();
          var tp = $("#team-pick"); if (tp) tp.focus();
          break;
        case "add-line":
          var tl = state.teams[Number(t.getAttribute("data-i"))];
          tl.lines.push({ id: "l" + Date.now().toString(36), name: "새 결재선", steps: [{ title: "담당", person: "" }, { title: "관장", person: "" }] });
          markDirty(); render(); break;
        case "del-line":
          var tl2 = state.teams[Number(t.getAttribute("data-i"))], lj = Number(t.getAttribute("data-j"));
          if (!armed("del-line-" + tl2.lines[lj].id, "결재선을 지우려면 한 번 더 눌러 주세요. 이 결재선을 쓰던 양식은 팀의 첫 결재선으로 바뀌어요.")) break;
          tl2.lines.splice(lj, 1); fixApprovals(); markDirty(); render(); break;
        case "add-step": stepsOf(t).push({ title: "결재", person: "" }); markDirty(); render(); break;
        case "up-step": var st = stepsOf(t), k = Number(t.getAttribute("data-k")); st.splice(k - 1, 0, st.splice(k, 1)[0]); markDirty(); render(); break;
        case "del-step": stepsOf(t).splice(Number(t.getAttribute("data-k")), 1); markDirty(); render(); break;
        case "toggle-day":
          var p = state.programs[Number(t.getAttribute("data-i"))], dd = Number(t.getAttribute("data-d")), at = p.days.indexOf(dd);
          if (at >= 0) p.days.splice(at, 1); else p.days.push(dd);
          p.days.sort(); markDirty();
          // 한 요일은 운영 요일이거나 대체식 요일 중 하나예요
          if (at < 0 && p.subDays && p.subDays.indexOf(dd) >= 0) { p.subDays.splice(p.subDays.indexOf(dd), 1); render(); break; }
          t.setAttribute("aria-pressed", at < 0); break;
        case "toggle-subday":
          var sp = state.programs[Number(t.getAttribute("data-i"))], sd = Number(t.getAttribute("data-d"));
          sp.subDays = sp.subDays || [];
          var sat = sp.subDays.indexOf(sd);
          if (sat >= 0) sp.subDays.splice(sat, 1); else sp.subDays.push(sd);
          sp.subDays.sort(); markDirty();
          if (sat < 0 && sp.days.indexOf(sd) >= 0) { sp.days.splice(sp.days.indexOf(sd), 1); render(); break; }
          t.setAttribute("aria-pressed", sat < 0); break;
        case "add-cal":
          state.calendar.push({ date: "", kind: "holiday", name: "" }); markDirty(); render();
          var nd = $$("[data-bind^='calendar.'][type='date']").filter(function (x) { return !x.value; })[0]; if (nd) nd.focus();
          break;
        case "del-cal": state.calendar.splice(Number(t.getAttribute("data-i")), 1); markDirty(); render(); break;
        case "add-program": state.programs.push({ key: "custom" + Date.now().toString(36), name: "새 사업", on: true, alias: "새 사업", capacity: 0, days: [], subDays: [], price: 0 }); markDirty(); render(); break;
        case "add-fund": state.funds.push({ key: "fund" + Date.now().toString(36), name: "새 재원", on: true, alias: "새 재원" }); markDirty(); render(); break;
        case "add-category": state.categories.push({ name: "새 지출 종류", on: true }); markDirty(); render(); break;
        case "new-form":
          var nf = { id: "f" + Date.now().toString(36), name: "새 보고 양식", file: "", sheet: null, cellMap: {}, table: null, format: null, share: "org", updated: "" };
          state.forms.push(nf); markDirty(); openEditor(nf.id); break;
        case "edit-form": openEditor(t.getAttribute("data-id")); break;
        case "close-editor": if (confirmLeave()) { editor = null; render(); } break;
        case "use-sample":
          var d = editor.draft; d.file = "○○구_보조금집행보고_양식(예시).xlsx"; d.sheet = clone(SAMPLE_SHEET); d.cellMap = {}; d.table = null; editor.book = null;
          render(); toast("예시 양식을 불러왔어요. ‘다음’을 눌러 칸을 연결해 보세요."); break;
        case "auto-map": autoMap(); render(); break;
        case "unmap": delete editor.draft.cellMap[editor.selected]; render(); break;
        case "deselect": editor.selected = null; render(); break;
        case "map-budget": editor.draft.cellMap[editor.selected] = "budget|" + $("#b-measure").value + "|" + $("#b-program").value + "|" + $("#b-fund").value; editor.selected = null; render(); break;
        case "map-meal": editor.draft.cellMap[editor.selected] = "meal|" + $("#m-measure").value + "|" + $("#m-program").value; editor.selected = null; render(); break;
        case "clear-table": editor.draft.table = null; render(); break;
        case "save-form":
          var dr = editor.draft; dr.updated = todayIso();
          state.forms = state.forms.map(function (f) { return f.id === dr.id ? dr : f; });
          save("‘" + dr.name + "’ 양식 설정을 저장했어요");
          editor = null; render(); break;
        case "import-gu":
          var box = $("#shared-box");
          box.hidden = false;
          box.innerHTML = "<h3 class='card-title'>" + h(state.org.gu) + " 기관이 공유한 양식</h3><ul class='plain-list'>" +
            [["△△종합사회복지관", "구청 보고(지출 내역)", "2026-09-30"], ["□□노인복지관", "보조금 정산서", "2026-07-12"]].map(function (s, i) {
              return "<li><div class='grow'><p class='card-title'>" + h(s[1]) + "</p><p class='help'>" + h(s[0]) + " · " + s[2] + " 수정 · 칸 연결 포함</p></div>" +
                "<button type='button' class='btn btn-line' data-act='do-import' data-i='" + i + "'>가져오기</button></li>";
            }).join("") + "</ul>";
          box.scrollIntoView({ behavior: "smooth", block: "nearest" });
          break;
        case "do-import":
          var src = clone(state.forms[0]);
          src.id = "f" + Date.now().toString(36); src.name = t.closest("li").querySelector(".card-title").textContent + " (가져옴)"; src.share = "org"; src.updated = todayIso();
          state.forms.push(src); markDirty(); addLog("같은 구 양식 ‘" + src.name + "’을 가져왔어요"); render();
          toast("양식을 가져왔어요. 우리 기관에 맞게 확인해 주세요."); break;
      }
    });

    document.addEventListener("input", function (e) {
      var t = e.target;
      if (t.hasAttribute("data-bind")) {
        var v = t.type === "checkbox" ? t.checked : t.getAttribute("data-type") === "number" ? Number(t.value) : t.value;
        setPath(state, t.getAttribute("data-bind"), v);
        markDirty();
        if (t.getAttribute("data-bind") === "org.name") $("#hero-org").textContent = t.value;
        // 운영 달력 날짜를 바꾸면 옆의 요일만 바꿔요 (줄 순서는 다음에 열 때 날짜순으로 맞춰요)
        if (/^calendar\.\d+\.date$/.test(t.getAttribute("data-bind"))) { var cd = t.parentNode.querySelector(".cal-dow"); if (cd) cd.textContent = dow(t.value); }
        if (t.type === "checkbox") { var tr = t.closest("tr"); if (tr) tr.classList.toggle("is-off", !t.checked); }
        if (t.hasAttribute("data-rerender") || /\.steps\.\d+\.person$/.test(t.getAttribute("data-bind"))) render();
        else if (/\.steps\.\d+\.title$/.test(t.getAttribute("data-bind"))) {
          var box = t.closest(".line-box"), m = /^teams\.(\d+)\.lines\.(\d+)/.exec(t.getAttribute("data-bind"));
          if (box && m) box.querySelector(".sign-preview").outerHTML = signTable(state.teams[Number(m[1])].lines[Number(m[2])]);
        }
        return;
      }
      if (!editor) return;
      var d = editor.draft;
      if (t.hasAttribute("data-fset")) {
        d.format[t.getAttribute("data-fset")] = t.value;
        if (t.getAttribute("data-fset") === "fileName") {
          var vars = { "기관명": state.org.name, "연도": SAMPLE.year, "분기": SAMPLE.quarter, "자치구": state.org.gu };
          $("#file-preview").textContent = t.value.replace(/\{([^{}]+)\}/g, function (m, k) { return vars[k] !== undefined ? vars[k] : m; }) + ".xlsx";
        }
      } else if (t.hasAttribute("data-fset-bool")) d.format[t.getAttribute("data-fset-bool")] = t.checked;
      else if (t.hasAttribute("data-fset-list")) {
        var name = t.getAttribute("data-fset-list");
        var checked = $$("[data-fset-list='" + name + "']").filter(function (x) { return x.checked; }).map(function (x) { return x.value; });
        var allN = $$("[data-fset-list='" + name + "']").length;
        d.format[name] = checked.length === allN ? [] : checked;
      } else if (t.hasAttribute("data-tcol")) { d.table.cols[t.getAttribute("data-tcol")] = t.value; editor.guessed = false; }
      else if (t.hasAttribute("data-tset")) {
        d.table[t.getAttribute("data-tset")] = t.value;
        if (t.getAttribute("data-tset") === "overflow") render();
      } else if (t.hasAttribute("data-dset")) d[t.getAttribute("data-dset")] = t.value;
      else if (t.hasAttribute("data-aset")) {
        if (t.getAttribute("data-aset") === "team") {
          var nt = state.teams.filter(function (x) { return x.id === t.value; })[0];
          d.approval = { team: nt.id, line: nt.lines[0].id };
        } else d.approval.line = t.value;
        render();
      }
      else if (t.getAttribute("data-act-change") === "pick-sheet") {
        d.sheet = editor.book.sheets[Number(t.value)]; d.cellMap = {}; d.table = null; render();
      }
      updateExamples();
    });
    document.addEventListener("change", function (e) {
      // 일부 브라우저는 select에서 input 이벤트를 안 보내요
      if (e.target.tagName === "SELECT" || e.target.type === "radio" || e.target.type === "checkbox") {
        if (e.target.hasAttribute("data-bind") && e.target.tagName === "SELECT" && e.target.getAttribute("data-bind").indexOf("schedules") === 0) render();
        updateExamples();
      }
      if (e.target.id === "file-input" && e.target.files[0]) loadFile(e.target.files[0]);
      if (e.target.id === "team-pick") { teamPick = e.target.value; render(); $("#team-pick").focus(); }
      if (e.target.id === "cal-year") { calYear = e.target.value; render(); $("#cal-year").focus(); }
      if (e.target.hasAttribute("data-rerender-team")) render();
    });
    document.addEventListener("keydown", function (e) {
      if (!e.target.hasAttribute || !e.target.hasAttribute("data-subtab")) return;
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        teamTab = teamTab === "teams" ? "lines" : "teams"; render(); $("#subtab-" + teamTab).focus();
      }
    });
    document.addEventListener("dragover", function (e) { if (e.target.closest("#drop-zone")) { e.preventDefault(); e.target.closest("#drop-zone").classList.add("is-over"); } });
    document.addEventListener("dragleave", function (e) { var z = e.target.closest("#drop-zone"); if (z) z.classList.remove("is-over"); });
    document.addEventListener("drop", function (e) {
      var z = e.target.closest("#drop-zone");
      if (!z) return;
      e.preventDefault(); z.classList.remove("is-over");
      if (e.dataTransfer.files[0]) loadFile(e.dataTransfer.files[0]);
    });

    $("#btn-save").addEventListener("click", function () {
      if (editor) {
        var dr = editor.draft; dr.updated = todayIso();
        state.forms = state.forms.map(function (f) { return f.id === dr.id ? dr : f; });
      }
      save(dirty || editor ? "기관 설정을 저장했어요" : "");
      render();
    });
    $("#settings-body").setAttribute("tabindex", "-1");
    render();
  }

  function stepsOf(btn) {
    return state.teams[Number(btn.getAttribute("data-i"))].lines[Number(btn.getAttribute("data-j"))].steps;
  }
  // 팀·결재선을 지운 뒤, 없는 결재선을 가리키는 양식을 바로잡기
  function fixApprovals() {
    state.forms.forEach(function (f) {
      if (f.approval && findLine(f.approval)) return;
      var t = (f.approval && state.teams.filter(function (x) { return x.id === f.approval.team; })[0]) || state.teams[0];
      f.approval = { team: t.id, line: t.lines[0].id };
    });
  }
  var armedKey = null, armedTimer;
  function armed(key, msg) {
    if (armedKey === key) { armedKey = null; return true; }
    armedKey = key; toast(msg);
    clearTimeout(armedTimer); armedTimer = setTimeout(function () { armedKey = null; }, 4000);
    return false;
  }

  var leaveArmed = false;
  function confirmLeave() {
    if (!editor || JSON.stringify(editor.draft) === editor.orig) return true;
    // 고친 내용이 있으면 한 번 더 누르게 해요. (미리보기 창에서는 confirm()이 막혀 있어요)
    if (leaveArmed) { leaveArmed = false; return true; }
    leaveArmed = true;
    toast("저장하지 않은 양식 설정은 사라져요. 나가려면 한 번 더 눌러 주세요.");
    setTimeout(function () { leaveArmed = false; }, 4000);
    return false;
  }
  function guessGroup() {
    var cur = editor.draft.cellMap[editor.selected];
    return cur ? itemGroup(cur) : editor.pickerGroup || "기관";
  }
  function scrollTop() { var b = $("#settings-body"); if (b.getBoundingClientRect().top < 0) b.scrollIntoView({ block: "start" }); }

  init();
})();
