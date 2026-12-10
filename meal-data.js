/* 오늘한끼 출석·식수 공통 데이터
   - 출석 체크(attendance.html), 안부확인·상담(welfare-check.html), 식수 집계(meal-count.html)가 같이 써요.
   - 이용자는 이용자 관리 명단을 그대로 읽어요 (users-sample.js 의 UsersSample.local).
     이용자 관리를 아직 안 열었으면 예시 기관 명단으로 시작해요. 이름은 가린 이름(김○○)이에요.
   - 사업 이름·운영 요일·정원·1식 단가는 기관 설정에서, 관할 동주민센터는 이용자 관리 설정에서 읽어요.
   - 기록은 이 브라우저(localStorage)에 저장돼요. 탭을 닫아도 남고, 「체험 처음으로 되돌리기」로 지워요.
       체험 중: 예시 기관의 지난 기록을 열 때마다 같은 모양으로 다시 만들고, 바꾼 기록만 따로 저장해요.
       시험 중: 지난 기록 없이 빈 출석부로 시작하고, 체크한 기록을 모두 저장해요.
       운영(기관 DB 연결): 출석·식수는 아직 기관 DB에 연결하지 않았어요(1.1). 명단을 비우고 안내만 보여요. */
(function () {
'use strict';

/* ───────── 날짜 ───────── */
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const sameDay = (a, b) => ymd(a) === ymd(b);
const dayDiff = (a, b) => Math.round((parseYmd(ymd(a)) - parseYmd(ymd(b))) / 86400000); // a - b (일)
const md = d => `${d.getMonth() + 1}/${d.getDate()}`;
const mdw = d => `${md(d)}(${WEEK[d.getDay()]})`;

// '오늘'은 공통 함수에서 받아요: 주소의 ?date=2026-10-13 → 체험 중이면 교육 기준일 → 실제 오늘
const TODAY = TodayMeal.today();
function nowStamp() { const n = new Date(); return `${ymd(TODAY)}T${pad(n.getHours())}:${pad(n.getMinutes())}`; }

/* ───────── 운영 달력 ───────── */
const HOLIDAYS = {
  '2026-01-01': '신정', '2026-02-16': '설날 연휴', '2026-02-17': '설날', '2026-02-18': '설날 연휴',
  '2026-03-01': '삼일절', '2026-03-02': '대체공휴일', '2026-05-05': '어린이날', '2026-05-24': '부처님오신날',
  '2026-05-25': '대체공휴일', '2026-06-03': '지방선거일', '2026-06-06': '현충일', '2026-08-15': '광복절',
  '2026-08-17': '대체공휴일', '2026-09-24': '추석 연휴', '2026-09-25': '추석', '2026-09-26': '추석 연휴',
  '2026-10-03': '개천절', '2026-10-05': '대체공휴일', '2026-10-09': '한글날', '2026-12-25': '성탄절',
  '2027-01-01': '신정',
};
// 특식 연 7회. 날짜는 기관이 정해요 (가짜 설정값)
const SPECIAL_DAYS = {
  '2026-02-13': '설날 특식', '2026-05-08': '어버이날 특식', '2026-05-22': '석가탄신일 특식',
  '2026-07-15': '복날 특식', '2026-09-23': '추석 특식', '2026-10-02': '노인의날 특식', '2026-12-24': '성탄절 특식',
};

/* ───────── 사업 ─────────
   이름·운영 요일·정원·1식 단가는 기관 설정 → 사업(orgs/default.js)에서 읽어요. 기관 설정에서 끈 사업은 빠져요.
   plan: 계획 인원/일(= 정원), yearDays: 올해 급식일(운영 달력으로 세요), price: 1식 단가(원, 시 90 : 구 10)
   경로식당: 운영 요일에 식당을 열고, 토요일과 명절·공휴일에는 대체식이 나가요 (지침상 주 6일).
   도시락:   운영 요일에 배달하고, 주말과 공휴일에는 대체식이 나가요 (지침상 주 7일).
   밑반찬:   운영 요일에만 나가요. 감조정 불가라 공휴일에도 나가요. */
const RULES = {
  dining:   { name: '경로식당', delivery: false, workDays: [1, 2, 3, 4, 5], subDays: [6],    holidayToSub: true,  plan: 80, price: 4500 },
  lunchbox: { name: '도시락',   delivery: true,  workDays: [1, 2, 3, 4, 5], subDays: [0, 6], holidayToSub: true,  plan: 20, price: 4500 },
  sidedish: { name: '밑반찬',   delivery: true,  workDays: [3],             subDays: [],     holidayToSub: false, plan: 25, price: 5000 },
};
function readPrograms() {
  let list = null;
  try { list = TodayMeal.org().programs; } catch (e) { /* 기관 설정이 없으면 기본 규칙 */ }
  const out = {};
  for (const k of Object.keys(RULES)) {
    const o = list ? list.find(x => x.key === k) : {};
    if (!o) continue;
    const p = { ...RULES[k] };
    if (o.name) p.name = o.name;
    // 기관 설정의 요일은 월=0 … 일=6, 여기(Date.getDay)는 일=0 … 토=6
    if (Array.isArray(o.days) && o.days.length) p.workDays = o.days.map(d => (Number(d) + 1) % 7).sort((x, y) => x - y);
    if (+o.capacity > 0) p.plan = +o.capacity;
    if (+o.price > 0) p.price = +o.price;
    p.subDays = p.subDays.filter(d => !p.workDays.includes(d));
    out[k] = p;
  }
  return Object.keys(out).length ? out : JSON.parse(JSON.stringify(RULES));
}
const PROGRAMS = readPrograms();
const SI_RATE = 0.9;                                  // 일반식·대체식·밑반찬: 시 90 : 구 10
const SPECIAL_PRICE = { si: 4250, gu: 250 };          // 특식 4,500원: 시 4,250 · 구 250

// 'meal' 일반식 | 'special' 특식 | 'sub' 대체식 | 'off' 급식 없음
function dayType(prog, d) {
  const p = PROGRAMS[prog], dow = d.getDay(), key = ymd(d);
  const work = p.workDays.includes(dow), sub = p.subDays.includes(dow);
  if (p.holidayToSub && HOLIDAYS[key]) return (work || sub) ? 'sub' : 'off';
  if (work) return SPECIAL_DAYS[key] ? 'special' : 'meal';
  return sub ? 'sub' : 'off';
}
const isWorkType = t => t === 'meal' || t === 'special';
// 올해 급식일: 운영 달력에서 급식이 있는 날을 세요 (경로식당 313일 · 도시락 365일 · 밑반찬 52일)
for (const k of Object.keys(PROGRAMS)) {
  let n = 0;
  for (let d = new Date(TODAY.getFullYear(), 0, 1); d.getFullYear() === TODAY.getFullYear(); d = addDays(d, 1)) if (dayType(k, d) !== 'off') n++;
  PROGRAMS[k].yearDays = n;
}

// 오늘까지는 체크할 수 있고, 오늘 바로 뒤에 이어지는 대체식일은 미리 나눠 드릴 수 있어서 체크할 수 있어요
function isCheckable(prog, d) {
  if (dayType(prog, d) === 'off') return false;
  if (dayDiff(d, TODAY) <= 0) return true;
  for (let c = addDays(TODAY, 1); dayDiff(c, d) <= 0; c = addDays(c, 1)) {
    if (isWorkType(dayType(prog, c))) return false;
  }
  return true;
}

function choices(prog, d) {
  if (PROGRAMS[prog].delivery) {
    return [{ set: 'P', text: '전달완료' }, { set: 'A', how: 'away', text: '부재' }, { set: 'A', how: 'refuse', text: '거부' }];
  }
  if (dayType(prog, d) === 'sub') return [{ set: 'P', text: '수령' }, { set: 'A', text: '미수령' }];
  return [{ set: 'P', text: '출석' }, { set: 'A', text: '결석' }];
}
// 결석·미수령 기록을 부르는 말
function missWord(prog, d, rec) {
  if (PROGRAMS[prog].delivery) return rec && rec.how === 'refuse' ? '거부' : '부재';
  return dayType(prog, d) === 'sub' ? '미수령' : '결석';
}

/* ───────── 이용자: 이용자 관리 명단 ─────────
   이용 중이거나 종결한 분을 사업별로 나눠요. 서비스를 바꾼 분은 바꾸기 전·후 사업에 한 번씩 들어가요.
   id 는 회원번호의 숫자예요 (M0012 → 12). 출석부 칸과 기록이 이 번호로 사람을 찾아요. */
const MODE = TodayMeal.mode();
const ROSTER = MODE === 'live' || !window.UsersSample ? null : window.UsersSample.local(ymd(TODAY));
const USET = (ROSTER && ROSTER.settings) || {};
const FAR_PAST = new Date(2000, 0, 1);
const isYmd = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

function mulberry32(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
// 글자로 씨앗을 정해요: 같은 사람·같은 날이면 언제 열어도 같은 값이 나와요
function hashOf(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const rngFor = key => mulberry32(hashOf(key));

const REASONS = ['미확인', '사전연락', '병원진료', '입원', '건강악화', '연락두절', '기타'];
const KNOWN_REASONS = ['사전연락', '병원진료', '입원', '건강악화', '기타'];
const NEEDS_CHECK = new Set(['미확인', '연락두절']); // 사유를 모르면 안부확인이 필요해요

// 회원번호 → 숫자 번호. 숫자가 없거나 겹치면 100000번부터 차례로 붙여요
function numberIds(users) {
  const ids = new Map(), used = new Set();
  for (const u of users) {
    const m = /^\D*(\d+)$/.exec(String(u.no || '')), n = m ? Number(m[1]) : 0;
    if (n > 0 && !used.has(n)) { ids.set(u, { id: n, fromNo: true }); used.add(n); }
  }
  let next = 100000;
  for (const u of users) {
    if (ids.has(u)) continue;
    while (used.has(next)) next++;
    ids.set(u, { id: next, fromNo: false }); used.add(next);
  }
  return ids;
}
// 한 분이 어느 사업을 언제부터 언제까지 이용했는지 (이용자 관리의 서비스 변경 기록 hist 를 읽어요)
function segmentsOf(u) {
  if (u.status !== '이용' && u.status !== '종결') return [];
  if (u.status === '종결' && !isYmd(u.endDate)) return [];
  const hist = (Array.isArray(u.hist) && u.hist.length ? u.hist : [{ from: '', svc: u.svc }])
    .slice().sort((a, b) => String(a.from || '').localeCompare(String(b.from || '')));
  const reg = isYmd(u.regDate) ? u.regDate : '', end = isYmd(u.endDate) ? u.endDate : '';
  const out = [];
  hist.forEach((h, i) => {
    const next = hist[i + 1] && isYmd(hist[i + 1].from) ? hist[i + 1] : null;
    const from = isYmd(h.from) && h.from > reg ? h.from : reg;
    let to = next ? ymd(addDays(parseYmd(next.from), -1)) : end;
    if (end && to > end) to = end;
    if (from && to && from > to) return;
    out.push({ svc: h.svc, from, to, why: next ? '서비스 변경' : (u.endReason || '') });
  });
  return out;
}

const people = {};
Object.keys(PROGRAMS).forEach(k => { people[k] = []; });
if (ROSTER && Array.isArray(ROSTER.users)) {
  const ids = numberIds(ROSTER.users);
  for (const u of ROSTER.users) {
    const { id, fromNo } = ids.get(u), birthY = isYmd(u.birth) ? Number(u.birth.slice(0, 4)) : null;
    for (const seg of segmentsOf(u)) {
      if (!people[seg.svc]) continue;                     // 기관 설정에서 끈 사업
      const r = rngFor('person|' + u.no);
      people[seg.svc].push({
        id, prog: seg.svc, no: fromNo ? id : String(u.no), memberNo: String(u.no),
        name: u.name || '이름 없음', sex: u.gender || '', age: birthY ? TODAY.getFullYear() - birthY : null,
        cls: u.type || '기타', fund: u.type === '일반' ? '자부담' : '시·구',
        start: seg.from ? parseYmd(seg.from) : FAR_PAST, end: seg.to ? parseYmd(seg.to) : null, endReason: seg.why,
        phone: u.phone || '', guardian: u.guardian || '', dong: u.dong || '',
        plan: null, decline: null,
        // 체험용 출석 습관 (체험 중 지난 기록을 만들 때만 써요): 평소 출석률, 자주 빠지는 요일
        rate: r() < 0.12 ? 0.55 + r() * 0.2 : 0.88 + r() * 0.1,
        weakDay: r() < 0.2 ? 1 + Math.floor(r() * 5) : null,
      });
    }
  }
  Object.values(people).forEach(list => list.sort((a, b) => a.id - b.id));
}

// 관할 동주민센터: 이용자 관리 설정의 주민센터 목록을 읽어요
const CENTERS = (Array.isArray(USET.centers) ? USET.centers : []).filter(c => c && c.dong);
function contactOf(p) {
  const center = CENTERS.find(c => c.dong === p.dong) || { dong: p.dong || '관할동 없음', phone: '' };
  return {
    phone: p.phone,
    guardian: p.guardian ? { rel: '보호자', phone: p.guardian } : null,
    area: center.dong, center,
  };
}

// 메모 자동 가림: 주민등록번호·전화번호·계좌번호처럼 보이는 숫자와 이용자 이름을 *** 로 바꿔요 (이용자 관리와 같은 규칙)
function anonymize(text) {
  let t = String(text || '');
  t = t.replace(/\d{6}\s*-?\s*[1-4]\d{6}/g, '***');
  t = t.replace(/0\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}/g, '***');
  t = t.replace(/\d{2,6}-\d{2,6}-\d{2,7}/g, '***');
  t = t.replace(/\d{9,}/g, '***');
  for (const prog of Object.keys(people)) {
    for (const p of people[prog]) if (p.name && p.name.length >= 2) t = t.split(p.name).join('***');
  }
  return t;
}

const isActive = (p, d) => dayDiff(d, p.start) >= 0 && (!p.end || dayDiff(d, p.end) <= 0);
const inPlan = (p, d) => p.plan && dayDiff(d, p.plan.from) >= 0 && dayDiff(d, p.plan.to) <= 0;
const activePeople = (prog, d) => people[prog].filter(p => isActive(p, d));
const personById = (prog, id) => (people[prog] || []).find(p => p.id === id);   // 기관 설정에서 끈 사업이면 없어요

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const choseong = s => [...s].map(ch => { const c = ch.charCodeAt(0) - 0xAC00; return c >= 0 && c <= 11171 ? CHO[Math.floor(c / 588)] : ch; }).join('');
function matchPerson(p, q) {
  if (!q) return true;
  // 번호로 찾기: 12 · 0012 · M0012 모두 이용자 관리 회원번호 M0012 인 분을 찾아요
  if (/^[A-Za-z]*\d+$/.test(q)) return p.memberNo.toUpperCase() === q.toUpperCase() || String(p.no) === String(Number(q.replace(/\D/g, '')));
  if (/^[ㄱ-ㅎ]+$/.test(q)) return choseong(p.name).includes(q);
  return p.name.includes(q);
}

/* ───────── 출석 기록 ───────── */
const records = new Map();   // 수령부 한 칸 = 한 기록 { s: 'P'|'A', r: 사유, how: 'away'|'refuse' }
const confirmed = new Set(); // 식수 확정한 날
const extras = new Map();    // 명부 외 유료 식수 (경로식당)
const auditLog = [];         // 확정 뒤 고친 기록
const editedConfirmed = new Set();
// 이 브라우저에서 바꾼 칸·날. 체험 중에는 이것만 저장하고, 열 때 예시 기록 위에 덮어써요
const touched = new Set(), confirmedNew = new Set(), extrasTouched = new Set();
function setRec(k, rec) { if (rec) records.set(k, rec); else records.delete(k); touched.add(k); }
const rkey = (p, d) => `${p.prog}|${p.id}|${ymd(d)}`;
const dkey = (prog, d) => `${prog}|${ymd(d)}`;
const getRecord = (p, d) => records.get(rkey(p, d)) || null;
const isConfirmed = (prog, d) => confirmed.has(dkey(prog, d));
const getExtra = (prog, d) => extras.get(dkey(prog, d)) || 0;
function setExtra(prog, d, n) { extras.set(dkey(prog, d), n); extrasTouched.add(dkey(prog, d)); save(); }

// 기록을 바꿔요. 확정한 날을 처음 고치면 firstConfirmedEdit 가 true 예요.
function putRecord(p, d, rec) {
  const k = dkey(p.prog, d);
  let firstConfirmedEdit = false;
  if (confirmed.has(k)) {
    auditLog.push({ at: nowStamp(), person: p.id, date: ymd(d), before: getRecord(p, d), after: rec });
    if (!editedConfirmed.has(k)) { editedConfirmed.add(k); firstConfirmedEdit = true; }
  }
  setRec(rkey(p, d), rec);
  syncAutoChecks(p.prog);
  save();
  return { firstConfirmedEdit };
}

// 식수 확정: 아직 체크하지 않은 분은 결석·부재(사유 미확인)로 기록해요
function confirmDay(prog, d) {
  for (const p of activePeople(prog, d)) {
    if (!getRecord(p, d)) setRec(rkey(p, d), PROGRAMS[prog].delivery ? { s: 'A', r: '미확인', how: 'away' } : { s: 'A', r: '미확인' });
  }
  confirmed.add(dkey(prog, d)); confirmedNew.add(dkey(prog, d));
  syncAutoChecks(prog);
  save();
}

function dayCounts(prog, d) {
  const c = { P: 0, A: 0, N: 0, fund: { '시·구': 0, '자부담': 0 }, paid: getExtra(prog, d) };
  if (dayType(prog, d) === 'off') return { ...c, meals: 0 };
  for (const p of activePeople(prog, d)) {
    const r = getRecord(p, d);
    if (!r) c.N++;
    else if (r.s === 'P') { c.P++; c.fund[p.fund]++; }
    else c.A++;
  }
  return { ...c, meals: c.P + c.paid };
}

/* ───────── 안부확인·상담 ─────────
   당일 전화 → 익일까지 방문 → 동주민센터·자치구 연락 (운영지침 급식운영관리 1항)
   check  { id, prog, personId, since, stage, stageAt, absences[], note, auto, log[], doneAt, result }
   note   { id, prog, personId, at, method, content, follow, by } — 상담 내용은 담당자·관리자만 봐요 */
const STAGE = { call: '전화', visit: '방문', agency: '기관', done: '확인' };
const METHOD_OF = { call: '유선', visit: '방문', agency: '유선' };          // 안부확인 보고서의 확인방법
const ACTIONS = ['이상 없음', '재방문 필요', '주민센터 연계', '병원·119 연계'];  // 이용자 관리와 같은 조치 목록
// 안부확인 시작 기준: 기관 설정 → 출석·식수 (settings/attendance.js). day1 결석 당일 · day2 2일 이상 연속
function welfareStart() {
  try { return (window.TodayMeal && window.TodayMeal.setting('attendance.welfareStart')) || 'day1'; } catch (e) { return 'day1'; }
}
const STAGE_ORDER = { agency: 1, visit: 2, call: 3, done: 4 };
const checks = [];
const notes = [];
let nextCheckId = 100, nextNoteId = 100;
const openCheckFor = (prog, pid) => checks.find(c => c.prog === prog && c.personId === pid && c.stage !== 'done');

// 오늘 결석·미수령인데 사유를 모르면 '전화' 단계 안부확인을 만들어요
// 오늘까지 이어진 결석·미수령 날짜 (사전 결석·거부는 빼요). 오늘 아직 체크 전이면 빈 목록
function absenceRun(p, prog) {
  const run = [];
  for (let d = TODAY, k = 0; k < 60; k++, d = addDays(d, -1)) {
    if (dayType(prog, d) === 'off' || !isActive(p, d)) continue;
    const r = getRecord(p, d);
    if (!r) { if (sameDay(d, TODAY)) return []; break; }
    if (r.s === 'A' && r.how !== 'refuse' && !inPlan(p, d)) run.unshift(ymd(d)); else break;
  }
  return run;
}
// 오늘 결석·미수령인데 사유를 모르면 '전화' 단계 안부확인을 만들어요 (기준이 2일 연속이면 이틀째부터)
function syncAutoChecks(prog) {
  if (dayType(prog, TODAY) === 'off') return;
  const t = ymd(TODAY), minRun = welfareStart() === 'day2' ? 2 : 1;
  for (const p of activePeople(prog, TODAY)) {
    const rec = getRecord(p, TODAY);
    const unknown = !!rec && rec.s === 'A' && rec.how !== 'refuse' && NEEDS_CHECK.has(rec.r);
    const run = unknown ? absenceRun(p, prog) : [];
    const needs = unknown && run.length >= minRun;
    const open = openCheckFor(prog, p.id);
    if (needs && !open) {
      const days = minRun === 2 ? run : [t];
      checks.push({ id: nextCheckId++, prog, personId: p.id, since: days[0], stage: 'call', stageAt: t, createdOn: t, absences: days, auto: true, log: [],
        note: minRun === 2 ? `${run.length}일 이어서 ${missWord(prog, TODAY, rec)} · 전화 확인 필요`
          : rec.how === 'away' ? '배달 때 부재 · 전화 확인 필요' : `오늘 ${missWord(prog, TODAY, rec)} · 전화 확인 필요` });
    } else if (needs && open && !open.absences.includes(t)) {
      open.absences.push(t);
    } else if (!needs && open) {
      if (!(rec && rec.s === 'A')) open.absences = open.absences.filter(x => x !== t);
      if (open.auto && open.stage === 'call' && open.createdOn === t && open.log.length === 0) checks.splice(checks.indexOf(open), 1);
    }
  }
}

// 기한: 전화는 당일, 방문은 전화 다음 날까지, 기관 연락은 며칠째인지 보여 줘요
function checkDue(c) {
  if (c.stage === 'done') return { text: '완료', cls: 'chip-ok', left: Infinity };
  if (c.stage === 'agency') { const n = dayDiff(TODAY, parseYmd(c.since)); return { text: `${n}일째`, cls: 'chip-danger', left: -Infinity }; }
  const due = c.stage === 'call' ? parseYmd(c.stageAt) : addDays(parseYmd(c.stageAt), 1);
  const left = dayDiff(due, TODAY);
  if (left < 0) return { text: `${-left}일 지남`, cls: 'chip-danger', left, due };
  if (c.stage === 'call') return { text: left === 0 ? '오늘' : `D-${left}`, cls: 'chip-warn', left, due };
  return { text: `D-${left}`, cls: 'chip-warn', left, due };
}

// 단계 결과를 기록하고 다음 단계로 넘겨요. next: 'done' | 'visit' | 'agency' | 'stay'
function recordCheck(id, f) {
  const c = checks.find(x => x.id === id);
  if (!c || c.stage === 'done') return null;
  const t = ymd(TODAY);
  const next = f.next === 'done' && f.action === '재방문 필요' ? 'revisit' : f.next;
  c.log.push({ at: nowStamp(), stage: c.stage, method: METHOD_OF[c.stage], result: f.resultText, action: f.action || '',
    text: f.memo || '', place: f.place || '', by: '담당자' });
  if (f.reason) applyReason(c, f.reason);
  if (next === 'done') {
    c.stage = 'done'; c.doneAt = t; c.result = f.resultText; c.action = f.action || '';
    c.note = [f.action, f.reason].filter(Boolean).join(' · ') || f.resultText;
  } else if (next === 'revisit') {
    c.stage = 'visit'; c.stageAt = t; c.note = `${f.resultText} · 재방문 필요`;
  } else if (f.next === 'visit') {
    c.stage = 'visit'; c.stageAt = t; c.note = '전화 미연결 · 방문 필요';
  } else if (f.next === 'agency') {
    c.stage = 'agency'; c.stageAt = t; c.note = '방문했으나 부재 · 기관 연락 필요';
  } else {
    c.note = `${f.place} 연락 · 회신 대기`;
  }
  save();
  return c;
}
// 확인한 사유를 결석·미수령 기록에 채워요 (수령부·급식일지의 미수령 사유로 쓰여요)
function applyReason(c, reason) {
  const p = personById(c.prog, c.personId);
  for (const s of c.absences) {
    const d = parseYmd(s), rec = getRecord(p, d);
    if (rec && rec.s === 'A' && NEEDS_CHECK.has(rec.r)) setRec(rkey(p, d), { ...rec, r: reason });
  }
}

function addNote(n) {
  const note = { id: nextNoteId++, at: nowStamp(), by: '담당자', ...n };
  notes.push(note);
  save();
  return note;
}

// 한 분의 지난 30일 결석·안부확인·상담을 최근 것부터
function timelineOf(prog, pid) {
  const p = personById(prog, pid), ev = [];
  for (let i = 30; i >= 0; i--) {
    const d = addDays(TODAY, -i), rec = getRecord(p, d);
    if (rec && rec.s === 'A') ev.push({ at: `${ymd(d)}T00:00`, kind: 'absence', label: missWord(prog, d, rec), text: rec.r });
  }
  for (const c of checks.filter(x => x.prog === prog && x.personId === pid)) {
    for (const l of c.log) ev.push({ at: l.at, kind: l.stage, label: STAGE[l.stage], text: [l.place, l.result, l.action, l.text].filter(Boolean).join(' · ') });
  }
  for (const n of notes.filter(x => x.prog === prog && x.personId === pid)) {
    ev.push({ at: n.at, kind: 'note', label: `상담 · ${n.method}`, text: n.content, follow: n.follow });
  }
  return ev.sort((a, b) => b.at.localeCompare(a.at));
}

/* ───────── 보관: 이 브라우저(localStorage) ─────────
   체험 중: 날짜마다 따로 저장해요 (?date= 로 다른 날을 열면 그날의 체험 기록이에요)
   시험 중: 하나로 저장해요. 운영(기관 DB 연결): 아직 저장하지 않아요 (1.1) */
const ORG_ID = (() => { try { return (window.TodayMeal && window.TodayMeal.currentId()) || 'default'; } catch (e) { return 'default'; } })();
const STORE_KEY = MODE === 'demo' ? `todaymeal.attendance.demo.v5.${ORG_ID}|${ymd(TODAY)}`
  : MODE === 'trial' ? `todaymeal.attendance.trial.v1.${ORG_ID}` : null;
let version = 0;                       // 기록이 바뀔 때마다 1씩 늘어요 (집계 화면이 다시 계산할지 판단)
let story = null;                      // 체험 이야기에 나오는 분들 (save 에 같이 저장해요)
function save() {
  version++;
  if (!STORE_KEY) return;
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({
      v: 1, story,
      records: [...touched].map(k => [k, records.get(k) || null]),
      confirmed: [...confirmedNew], extras: [...extrasTouched].map(k => [k, extras.get(k) || 0]), edited: [...editedConfirmed],
      checks, notes, auditLog, nextCheckId, nextNoteId,
    }));
  } catch (e) { /* 저장이 막혀 있어도 화면은 그대로 써요 */ }
}
function load() {
  if (!STORE_KEY) return null;
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY));
    const lists = ['records', 'confirmed', 'extras', 'edited', 'checks', 'notes', 'auditLog'];
    return s && s.v === 1 && lists.every(k => Array.isArray(s[k])) ? s : null;
  } catch (e) { return null; }
}
// 저장한 기록을 덮어써요. 이용자 관리에서 지운 분의 안부확인·상담은 빼요
function restore(s) {
  s.records.forEach(([k, v]) => setRec(k, v));
  s.confirmed.forEach(k => { confirmed.add(k); confirmedNew.add(k); });
  s.extras.forEach(([k, n]) => { extras.set(k, n); extrasTouched.add(k); });
  s.edited.forEach(k => editedConfirmed.add(k));
  checks.push(...s.checks.filter(c => personById(c.prog, c.personId)));
  notes.push(...s.notes.filter(n => personById(n.prog, n.personId)));
  auditLog.push(...s.auditLog);
  nextCheckId = Math.max(100, Number(s.nextCheckId) || 0); nextNoteId = Math.max(100, Number(s.nextNoteId) || 0);
}
function reset() {
  try { if (STORE_KEY) localStorage.removeItem(STORE_KEY); } catch (e) { /* 무시 */ }
}

/* ───────── 체험용 지난 기록 ─────────
   체험 중에만 만들어요. 사람·날짜마다 정해진 씨앗을 써서 열 때마다 같은 기록이 나와요.
   그래서 이용자 관리에서 한 분을 더하거나 빼도 다른 분의 지난 기록은 그대로예요. */
// 계절에 따라 출석이 조금씩 달라요 (겨울·한여름에 낮게). 평균 0.91 기준 비율
const SEASON = [0.86, 0.87, 0.9, 0.92, 0.93, 0.92, 0.89, 0.88, 0.92, 0.93, 0.92, 0.9].map(v => v / 0.91);
function attendChance(p, d, t) {
  let c = p.rate * SEASON[d.getMonth()];
  if (t === 'sub') c *= 0.93;                       // 대체식은 받으러 오시는 비율이 조금 낮아요
  if (t === 'special') c *= 1.05;                   // 특식일엔 조금 더 오세요
  if (p.weakDay === d.getDay()) c *= 0.7;
  if (p.decline && dayDiff(d, p.decline) >= 0) c *= 0.55;
  return Math.min(0.99, c);
}
function weighted(r, list) { let x = r() * list.reduce((s, v) => s + v[1], 0); for (const [v, w] of list) { if ((x -= w) < 0) return v; } return list[0][0]; }
function fakeRecord(p, d, t, r) {
  if (inPlan(p, d)) return { s: 'A', r: p.plan.reason };
  if (r() < attendChance(p, d, t)) return { s: 'P' };
  const declining = p.decline && dayDiff(d, p.decline) >= 0;
  const rec = { s: 'A', r: weighted(r, declining
    ? [['건강악화', 40], ['병원진료', 30], ['연락두절', 15], ['기타', 15]]
    : [['사전연락', 40], ['병원진료', 25], ['건강악화', 10], ['연락두절', 8], ['기타', 17]]) };
  if (PROGRAMS[p.prog].delivery) rec.how = r() < 0.85 ? 'away' : 'refuse';
  return rec;
}
function workDayBefore(prog, d, n) {
  let c = d, k = 0;
  while (k < n) { c = addDays(c, -1); if (isWorkType(dayType(prog, c))) k++; }
  return c;
}
function generate() {
  // 올해 1월 1일부터 (연초라 기록이 너무 짧으면 석 달 전부터) — 분기·반기·연 집계용
  const jan1 = new Date(TODAY.getFullYear(), 0, 1), back3 = new Date(TODAY.getFullYear(), TODAY.getMonth() - 3, 1);
  const genFrom = jan1 < back3 ? jan1 : back3;
  for (let d = genFrom; dayDiff(d, TODAY) < 0; d = addDays(d, 1)) {
    const ds = ymd(d);
    for (const prog of Object.keys(PROGRAMS)) {
      const t = dayType(prog, d);
      if (t === 'off') continue;
      confirmed.add(dkey(prog, d));
      if (prog === 'dining' && isWorkType(t)) extras.set(dkey(prog, d), 2 + Math.floor(rngFor(`extra|${ds}`)() * 6));
      for (const p of activePeople(prog, d)) records.set(rkey(p, d), fakeRecord(p, d, t, rngFor(`${p.memberNo}|${prog}|${ds}`)));
    }
  }
  // 오늘은 일부만 체크한 상태 (오늘 처음 오시는 분은 빼요)
  const ts = ymd(TODAY);
  for (const prog of Object.keys(PROGRAMS)) {
    const t = dayType(prog, TODAY);
    if (t === 'off') continue;
    if (prog === 'dining' && isWorkType(t)) extras.set(dkey(prog, TODAY), 0);
    for (const p of activePeople(prog, TODAY)) {
      if (dayDiff(TODAY, p.start) <= 0) continue;
      if (inPlan(p, TODAY)) { records.set(rkey(p, TODAY), { s: 'A', r: p.plan.reason }); continue; }
      const r = rngFor(`${p.memberNo}|${prog}|${ts}|today`);
      if (r() < 0.25) continue;
      if (r() < attendChance(p, TODAY, t)) records.set(rkey(p, TODAY), { s: 'P' });
      else records.set(rkey(p, TODAY), PROGRAMS[prog].delivery ? { s: 'A', r: '미확인', how: 'away' } : { s: 'A', r: '미확인' });
    }
  }
}

/* 체험 이야기: 사전 결석(입원) 1명, 최근 4주 사이 출석이 줄어든 3명, 안부확인 사례 3명(방문·기관 연락·완료),
   오늘 도시락 배달 때 부재 1명. 경로식당을 두 달 넘게 이용 중인 분 중에서 번호 순서로 골라요. */
function pickStory() {
  const st = { plan: null, decline: [], cases: [], away: null };
  const since = addDays(TODAY, -60);
  const pool = (people.dining || []).filter(p => !p.end && dayDiff(since, p.start) >= 0);
  const take = i => (pool.length ? pool.splice(i % pool.length, 1)[0] : null);
  const cases = [take(2), take(15), take(25)], planned = take(11);
  st.cases = cases.every(Boolean) ? cases.map(p => p.id) : [];
  if (planned) st.plan = { id: planned.id, from: ymd(addDays(TODAY, -5)), to: ymd(addDays(TODAY, 6)), reason: '입원' };
  st.decline = [take(30), take(41), take(55)].filter(Boolean).map(p => p.id);
  const lb = (people.lunchbox || []).filter(p => !p.end && dayDiff(TODAY, p.start) > 0);
  if (lb.length) st.away = lb[3 % lb.length].id;
  return st;
}
function applyStory(st) {
  if (!st || !people.dining) return;
  const pl = st.plan && personById('dining', st.plan.id);
  if (pl) pl.plan = { from: parseYmd(st.plan.from), to: parseYmd(st.plan.to), reason: st.plan.reason };
  (st.decline || []).forEach(id => { const p = personById('dining', id); if (p) { p.decline = addDays(TODAY, -28); p.rate = 0.95; } });
}
// 처음 열 때 한 번만: 안부확인 사례와 상담 기록을 만들어요 (바꾼 기록으로 저장돼요)
function setupStory(st) {
  const [a, b, c] = (st.cases || []).map(id => personById('dining', id));
  if (a && b && c) {
    const d1 = workDayBefore('dining', TODAY, 1), d2 = workDayBefore('dining', TODAY, 2);
    const s1 = ymd(d1), s2 = ymd(d2), visitDay = addDays(d2, 1);
    setRec(rkey(a, d1), { s: 'A', r: '연락두절' });
    setRec(rkey(a, TODAY), null);
    checks.push({ id: 1, prog: 'dining', personId: a.id, since: s1, stage: 'visit', stageAt: s1, absences: [s1],
      note: `${dayDiff(TODAY, d1) === 1 ? '어제' : mdw(d1)} 결석 · 전화 미연결`,
      log: [{ at: `${s1}T14:10`, stage: 'call', method: '유선', result: '받지 않으세요', action: '', text: '두 번 걸었지만 받지 않으셨어요.', place: '', by: '담당자' }] });

    const bAbs = [];
    for (let d = d2; dayDiff(d, TODAY) <= 0; d = addDays(d, 1)) {
      if (dayType('dining', d) !== 'off' && isActive(b, d)) { setRec(rkey(b, d), { s: 'A', r: '연락두절' }); bAbs.push(ymd(d)); }
    }
    checks.push({ id: 2, prog: 'dining', personId: b.id, since: s2, stage: 'agency', stageAt: ymd(visitDay), absences: bAbs,
      note: '방문했으나 부재 · 동주민센터 연락',
      log: [
        { at: `${s2}T13:40`, stage: 'call', method: '유선', result: '받지 않으세요', action: '', text: '', place: '', by: '담당자' },
        { at: `${ymd(visitDay)}T10:30`, stage: 'visit', method: '방문', result: '안 계세요 · 확인하지 못했어요', action: '', text: '문을 두드렸지만 인기척이 없었어요. 이웃 말로는 며칠 못 봤대요.', place: '', by: '담당자' },
        { at: `${ymd(visitDay)}T15:20`, stage: 'agency', method: '유선', result: '연락했어요 · 회신을 기다려요', action: '주민센터 연계', text: '안부 확인을 요청했어요.', place: '동주민센터', by: '담당자' },
      ] });

    setRec(rkey(c, d1), { s: 'A', r: '병원진료' });
    checks.push({ id: 3, prog: 'dining', personId: c.id, since: s1, stage: 'done', stageAt: s1, doneAt: s1, absences: [s1],
      result: '통화했어요 · 별일 없어요', action: '이상 없음', note: '이상 없음 · 병원진료',
      log: [{ at: `${s1}T13:55`, stage: 'call', method: '유선', result: '통화했어요 · 별일 없어요', action: '이상 없음', text: '병원에 다녀오셨대요.', place: '', by: '담당자' }] });
    notes.push({ id: 1, prog: 'dining', personId: c.id, at: `${s1}T14:05`, method: '전화', by: '담당자',
      content: '무릎 통증으로 정형외과 진료를 받으셨어요. 다음 주 수요일에도 진료가 있어서 그날은 못 오신대요.',
      follow: '다음 주 수요일 사전 결석 등록' });
    notes.push({ id: 2, prog: 'dining', personId: a.id, at: `${ymd(addDays(TODAY, -20))}T11:00`, method: '내방', by: '담당자',
      content: '계단을 내려오기가 점점 힘들다고 하셨어요. 아직은 식당에 오시겠대요.',
      follow: '다음 달 도시락 전환 여부 다시 여쭤보기' });
  }
  const lb = st.away && personById('lunchbox', st.away);
  if (lb && dayType('lunchbox', TODAY) !== 'off') setRec(rkey(lb, TODAY), { s: 'A', r: '미확인', how: 'away' });
}

/* ───────── 열기 ───────── */
const savedState = load();
if (MODE === 'demo') {
  story = (savedState && savedState.story) || pickStory();
  applyStory(story);
  generate();
}
if (savedState) restore(savedState);
else if (MODE === 'demo') setupStory(story);
Object.keys(PROGRAMS).forEach(syncAutoChecks);   // 안부확인 시작 기준이 바뀌었을 수 있어서 열 때마다 맞춰요
save();

// 화면 위 안내: 운영 모드이거나 명단이 비어 있을 때만 보여요 (각 화면의 #dataNote)
const NOTICE = MODE === 'live' ? '출석·식수는 아직 기관 DB에 연결하지 않았어요 · 1.1에서 연결해요'
  : !Object.values(people).some(list => list.length) ? '아직 이용 중인 분이 없어요 · 이용자 관리에서 이용자를 넣으면 여기에 나와요' : '';
const noteEl = document.getElementById('dataNote');
if (noteEl && NOTICE) { noteEl.textContent = NOTICE; noteEl.hidden = false; }

window.MD = {
  WEEK, pad, ymd, parseYmd, addDays, sameDay, dayDiff, md, mdw, TODAY,
  HOLIDAYS, SPECIAL_DAYS, PROGRAMS, dayType, isWorkType, isCheckable, choices, missWord,
  REASONS, KNOWN_REASONS, NEEDS_CHECK, people, isActive, inPlan, activePeople, personById, contactOf, matchPerson,
  getRecord, putRecord, isConfirmed, confirmDay, getExtra, setExtra, dayCounts, SI_RATE, SPECIAL_PRICE,
  STAGE, STAGE_ORDER, checks, notes, openCheckFor, checkDue, recordCheck, addNote, timelineOf, reset,
  dataVersion: () => version, CENTERS, ACTIONS, METHOD_OF, anonymize, welfareStart, orgId: ORG_ID, mode: MODE, notice: NOTICE,
};
})();
