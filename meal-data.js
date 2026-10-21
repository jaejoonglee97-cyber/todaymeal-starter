/* 오늘한끼 출석·식수 공통 데이터
   - 출석 체크(attendance.html)와 안부확인·상담(welfare-check.html)이 같이 씁니다.
   - 지금은 가짜 데이터예요. 화면을 오가도 이어지도록 이 탭의 sessionStorage에만 잠깐 두고, 탭을 닫으면 사라져요.
   - 저장소가 정해지면 이 파일의 '보관'(load/save)과 기록 함수만 바꾸면 돼요. 실제 이용자 정보는 브라우저 저장소에 두지 않아요. */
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

// ?date=2026-10-13 으로 '오늘'을 바꿔 볼 수 있어요
const TODAY = (() => {
  const q = new URLSearchParams(location.search).get('date');
  if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) return parseYmd(q);
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate());
})();
function nowStamp() { const n = new Date(); return `${ymd(TODAY)}T${pad(n.getHours())}:${pad(n.getMinutes())}`; }

/* ───────── 운영 달력 ─────────
   경로식당: 지침상 주 6일. 식당은 월~금 열고, 토요일과 명절·공휴일에는 대체식이 나가요.
   도시락:   지침상 주 7일. 월~금 배달, 주말과 공휴일에는 대체식이 나가요.
   밑반찬:   주 2회(화·금), 감조정 불가라 공휴일에도 나가요. */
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
// plan: 계획 인원/일, yearDays: 연 계획 급식일, price: 1식 단가(원, 시 90 : 구 10) — 2026 운영계획
const PROGRAMS = {
  dining:   { name: '경로식당', delivery: false, workDays: [1, 2, 3, 4, 5], subDays: [6],    holidayToSub: true,  plan: 76, yearDays: 313, price: 4500 },
  lunchbox: { name: '도시락',   delivery: true,  workDays: [1, 2, 3, 4, 5], subDays: [0, 6], holidayToSub: true,  plan: 18, yearDays: 365, price: 4500 },
  sidedish: { name: '밑반찬',   delivery: true,  workDays: [2, 5],          subDays: [],     holidayToSub: false, plan: 24, yearDays: 104, price: 5000 },
};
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

/* ───────── 가짜 이용자 ───────── */
function mulberry32(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const rand = mulberry32(20261013);
const pick = arr => arr[Math.floor(rand() * arr.length)];
function weighted(list) { let r = rand() * list.reduce((s, x) => s + x[1], 0); for (const [v, w] of list) { if ((r -= w) < 0) return v; } return list[0][0]; }

const SURNAMES = ['김', '김', '김', '이', '이', '박', '박', '최', '정', '강', '조', '윤', '장', '임', '한', '오', '서', '신', '권', '황', '안', '송', '홍'];
const FEMALE = ['순자', '영자', '정자', '옥자', '춘자', '명자', '숙자', '경자', '옥순', '말순', '복순', '금순', '정순', '영희', '덕순', '길자', '화자', '귀남', '분례', '점순', '순덕', '양순', '봉순', '막례', '순례', '갑순'];
const MALE = ['영수', '영철', '정호', '상철', '병철', '종수', '만수', '길수', '춘식', '봉수', '용길', '재덕', '석구', '동식', '판수', '복남'];
const REASONS = ['미확인', '사전연락', '병원진료', '입원', '건강악화', '연락두절', '기타'];
const KNOWN_REASONS = ['사전연락', '병원진료', '입원', '건강악화', '기타'];
const NEEDS_CHECK = new Set(['미확인', '연락두절']); // 사유를 모르면 안부확인이 필요해요

const people = { dining: [], lunchbox: [], sidedish: [] };
let nextPersonId = 1;
function makePeople(prog, count, ageMin, ageMax) {
  const used = new Set();
  for (let i = 0; i < count; i++) {
    let name, female;
    do { female = rand() < 0.72; name = pick(SURNAMES) + pick(female ? FEMALE : MALE); } while (used.has(name));
    used.add(name);
    const r = rand();
    people[prog].push({
      id: nextPersonId++, prog, no: i + 1, name, sex: female ? '여' : '남',
      age: ageMin + Math.floor(rand() * (ageMax - ageMin + 1)),
      cls: r < 0.6 ? '수급자' : r < 0.85 ? '차상위' : '기타',
      fund: rand() < 0.85 ? '시·구' : '자부담',
      start: addDays(TODAY, -(300 + Math.floor(rand() * 900))), end: null, plan: null,
      // 사람마다 다른 출석 습관 (분석용 가짜 값): 평소 출석률, 자주 빠지는 요일
      rate: rand() < 0.12 ? 0.55 + rand() * 0.2 : 0.88 + rand() * 0.1,
      weakDay: rand() < 0.2 ? 1 + Math.floor(rand() * 5) : null,
      decline: null,
    });
  }
}
makePeople('dining', 77, 66, 93);   // 한 분은 이번 달에 종료 → 지금 이용 76명
makePeople('lunchbox', 18, 70, 95);
makePeople('sidedish', 24, 70, 94);

// 보여 주기용 사례
const D = people.dining;
D[7].start = addDays(TODAY, -6);                                                      // 신규 이용자
D[20].end = addDays(TODAY, -4); D[20].endReason = '시설입소';                           // 이번 달 종료
D[33].name = D[4].name; D[33].age = D[4].age + 5;                                        // 동명이인
D[11].plan = { from: addDays(TODAY, -5), to: addDays(TODAY, 6), reason: '입원' };         // 사전 결석
[30, 41, 55].forEach(i => { D[i].decline = addDays(TODAY, -28); D[i].rate = 0.95; });     // 최근 4주 사이 출석이 줄어든 분

// 가짜 관할 동주민센터 (이용자 관리의 예시 주민센터와 같아요). 나중에 이용자 관리 설정의 주민센터 목록을 읽어요
const CENTERS = [
  { dong: '○○1동', phone: '02-0000-0001' }, { dong: '○○2동', phone: '02-0000-0002' },
  { dong: '△△1동', phone: '02-0000-0003' }, { dong: '△△2동', phone: '02-0000-0004' },
];
// 가짜 연락처: 가운데 번호를 0000으로 둬서 실제 번호와 섞이지 않게 해요
function contactOf(p) {
  const n = (p.id * 7919) % 9000 + 1000, g = (p.id * 104729) % 9000 + 1000, c = CENTERS[p.id % CENTERS.length];
  return {
    phone: `010-0000-${n}`,
    guardian: p.id % 5 === 0 ? null : { rel: ['딸', '아들', '며느리', '조카'][p.id % 4], phone: `010-0000-${g}` },
    area: c.dong, center: c,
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
const personById = (prog, id) => people[prog].find(p => p.id === id);

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const choseong = s => [...s].map(ch => { const c = ch.charCodeAt(0) - 0xAC00; return c >= 0 && c <= 11171 ? CHO[Math.floor(c / 588)] : ch; }).join('');
function matchPerson(p, q) {
  if (!q) return true;
  if (/^\d+$/.test(q)) return String(p.no) === q;
  if (/^[ㄱ-ㅎ]+$/.test(q)) return choseong(p.name).includes(q);
  return p.name.includes(q);
}

/* ───────── 출석 기록 ───────── */
const records = new Map();   // 수령부 한 칸 = 한 기록 { s: 'P'|'A', r: 사유, how: 'away'|'refuse' }
const confirmed = new Set(); // 식수 확정한 날
const extras = new Map();    // 명부 외 유료 식수 (경로식당)
const auditLog = [];         // 확정 뒤 고친 기록
const editedConfirmed = new Set();
const rkey = (p, d) => `${p.prog}|${p.id}|${ymd(d)}`;
const dkey = (prog, d) => `${prog}|${ymd(d)}`;
const getRecord = (p, d) => records.get(rkey(p, d)) || null;
const isConfirmed = (prog, d) => confirmed.has(dkey(prog, d));
const getExtra = (prog, d) => extras.get(dkey(prog, d)) || 0;
function setExtra(prog, d, n) { extras.set(dkey(prog, d), n); save(); }

// 기록을 바꿔요. 확정한 날을 처음 고치면 firstConfirmedEdit 가 true 예요.
function putRecord(p, d, rec) {
  const k = dkey(p.prog, d);
  let firstConfirmedEdit = false;
  if (confirmed.has(k)) {
    auditLog.push({ at: nowStamp(), person: p.id, date: ymd(d), before: getRecord(p, d), after: rec });
    if (!editedConfirmed.has(k)) { editedConfirmed.add(k); firstConfirmedEdit = true; }
  }
  if (rec) records.set(rkey(p, d), rec); else records.delete(rkey(p, d));
  syncAutoChecks(p.prog);
  save();
  return { firstConfirmedEdit };
}

// 식수 확정: 아직 체크하지 않은 분은 결석·부재(사유 미확인)로 기록해요
function confirmDay(prog, d) {
  for (const p of activePeople(prog, d)) {
    if (!getRecord(p, d)) records.set(rkey(p, d), PROGRAMS[prog].delivery ? { s: 'A', r: '미확인', how: 'away' } : { s: 'A', r: '미확인' });
  }
  confirmed.add(dkey(prog, d));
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
    if (rec && rec.s === 'A' && NEEDS_CHECK.has(rec.r)) records.set(rkey(p, d), { ...rec, r: reason });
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

/* ───────── 보관 (가짜 데이터: 이 탭의 sessionStorage) ───────── */
const ORG_ID = (() => { try { return (window.TodayMeal && window.TodayMeal.currentId()) || 'default'; } catch (e) { return 'default'; } })();
const STORE_KEY = `todaymeal.attendance.demo.v4.${ORG_ID}|${ymd(TODAY)}`;
let version = 0;                       // 기록이 바뀔 때마다 1씩 늘어요 (집계 화면이 다시 계산할지 판단)
function save() {
  version++;
  try {
    sessionStorage.setItem(STORE_KEY, JSON.stringify({
      records: [...records], confirmed: [...confirmed], extras: [...extras],
      checks, notes, auditLog, nextCheckId, nextNoteId,
    }));
  } catch (e) { /* 저장이 막혀 있어도 화면은 그대로 써요 */ }
}
function load() {
  try {
    const raw = sessionStorage.getItem(STORE_KEY);
    if (!raw) return false;
    const s = JSON.parse(raw);
    s.records.forEach(([k, v]) => records.set(k, v));
    s.confirmed.forEach(k => confirmed.add(k));
    s.extras.forEach(([k, v]) => extras.set(k, v));
    checks.push(...s.checks); notes.push(...s.notes); auditLog.push(...s.auditLog);
    nextCheckId = s.nextCheckId; nextNoteId = s.nextNoteId;
    return true;
  } catch (e) {
    records.clear(); confirmed.clear(); extras.clear(); checks.length = 0; notes.length = 0; auditLog.length = 0;
    return false;
  }
}
function reset() {
  try { sessionStorage.removeItem(STORE_KEY); } catch (e) { /* 무시 */ }
}

/* ───────── 처음 가짜 데이터 만들기 ───────── */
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
function fakeRecord(p, d, t) {
  if (inPlan(p, d)) return { s: 'A', r: p.plan.reason };
  if (rand() < attendChance(p, d, t)) return { s: 'P' };
  const declining = p.decline && dayDiff(d, p.decline) >= 0;
  const rec = { s: 'A', r: weighted(declining
    ? [['건강악화', 40], ['병원진료', 30], ['연락두절', 15], ['기타', 15]]
    : [['사전연락', 40], ['병원진료', 25], ['건강악화', 10], ['연락두절', 8], ['기타', 17]]) };
  if (PROGRAMS[p.prog].delivery) rec.how = rand() < 0.85 ? 'away' : 'refuse';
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
    for (const prog of Object.keys(PROGRAMS)) {
      const t = dayType(prog, d);
      if (t === 'off') continue;
      confirmed.add(dkey(prog, d));
      if (prog === 'dining' && isWorkType(t)) extras.set(dkey(prog, d), 2 + Math.floor(rand() * 6));
      for (const p of activePeople(prog, d)) records.set(rkey(p, d), fakeRecord(p, d, t));
    }
  }
  // 오늘은 일부만 체크한 상태
  for (const prog of Object.keys(PROGRAMS)) {
    const t = dayType(prog, TODAY);
    if (t === 'off') continue;
    if (prog === 'dining' && isWorkType(t)) extras.set(dkey(prog, TODAY), 0);
    for (const p of activePeople(prog, TODAY)) {
      if (inPlan(p, TODAY)) { records.set(rkey(p, TODAY), { s: 'A', r: p.plan.reason }); continue; }
      if (rand() < 0.25) continue;
      if (rand() < attendChance(p, TODAY, t)) records.set(rkey(p, TODAY), { s: 'P' });
      else records.set(rkey(p, TODAY), PROGRAMS[prog].delivery ? { s: 'A', r: '미확인', how: 'away' } : { s: 'A', r: '미확인' });
    }
  }

  // 안부확인 사례: 방문 단계 1명, 기관 연락 1명, 완료 1명
  const d1 = workDayBefore('dining', TODAY, 1), d2 = workDayBefore('dining', TODAY, 2);
  const s1 = ymd(d1), s2 = ymd(d2), visitDay = addDays(d2, 1);
  const a = D[2], b = D[15], c = D[25];
  records.set(rkey(a, d1), { s: 'A', r: '연락두절' });
  records.delete(rkey(a, TODAY));
  checks.push({ id: 1, prog: 'dining', personId: a.id, since: s1, stage: 'visit', stageAt: s1, absences: [s1],
    note: `${dayDiff(TODAY, d1) === 1 ? '어제' : mdw(d1)} 결석 · 전화 미연결`,
    log: [{ at: `${s1}T14:10`, stage: 'call', method: '유선', result: '받지 않으세요', action: '', text: '두 번 걸었지만 받지 않으셨어요.', place: '', by: '담당자' }] });

  const bAbs = [];
  for (let d = d2; dayDiff(d, TODAY) <= 0; d = addDays(d, 1)) {
    if (dayType('dining', d) !== 'off' && isActive(b, d)) { records.set(rkey(b, d), { s: 'A', r: '연락두절' }); bAbs.push(ymd(d)); }
  }
  checks.push({ id: 2, prog: 'dining', personId: b.id, since: s2, stage: 'agency', stageAt: ymd(visitDay), absences: bAbs,
    note: '방문했으나 부재 · 동주민센터 연락',
    log: [
      { at: `${s2}T13:40`, stage: 'call', method: '유선', result: '받지 않으세요', action: '', text: '', place: '', by: '담당자' },
      { at: `${ymd(visitDay)}T10:30`, stage: 'visit', method: '방문', result: '안 계세요 · 확인하지 못했어요', action: '', text: '문을 두드렸지만 인기척이 없었어요. 이웃 말로는 며칠 못 봤대요.', place: '', by: '담당자' },
      { at: `${ymd(visitDay)}T15:20`, stage: 'agency', method: '유선', result: '연락했어요 · 회신을 기다려요', action: '주민센터 연계', text: '안부 확인을 요청했어요.', place: '동주민센터', by: '담당자' },
    ] });

  records.set(rkey(c, d1), { s: 'A', r: '병원진료' });
  checks.push({ id: 3, prog: 'dining', personId: c.id, since: s1, stage: 'done', stageAt: s1, doneAt: s1, absences: [s1],
    result: '통화했어요 · 별일 없어요', action: '이상 없음', note: '이상 없음 · 병원진료',
    log: [{ at: `${s1}T13:55`, stage: 'call', method: '유선', result: '통화했어요 · 별일 없어요', action: '이상 없음', text: '병원에 다녀오셨대요.', place: '', by: '담당자' }] });
  notes.push({ id: 1, prog: 'dining', personId: c.id, at: `${s1}T14:05`, method: '전화', by: '담당자',
    content: '무릎 통증으로 정형외과 진료를 받으셨어요. 다음 주 수요일에도 진료가 있어서 그날은 못 오신대요.',
    follow: '다음 주 수요일 사전 결석 등록' });
  notes.push({ id: 2, prog: 'dining', personId: a.id, at: `${ymd(addDays(TODAY, -20))}T11:00`, method: '내방', by: '담당자',
    content: '계단을 내려오기가 점점 힘들다고 하셨어요. 아직은 식당에 오시겠대요.',
    follow: '다음 달 도시락 전환 여부 다시 여쭤보기' });

  const lb = people.lunchbox[3];
  if (dayType('lunchbox', TODAY) !== 'off') records.set(rkey(lb, TODAY), { s: 'A', r: '미확인', how: 'away' });
  Object.keys(PROGRAMS).forEach(syncAutoChecks);
}

if (!load()) generate();
Object.keys(PROGRAMS).forEach(syncAutoChecks);   // 안부확인 시작 기준이 바뀌었을 수 있어서 열 때마다 맞춰요
save();

window.MD = {
  WEEK, pad, ymd, parseYmd, addDays, sameDay, dayDiff, md, mdw, TODAY,
  HOLIDAYS, SPECIAL_DAYS, PROGRAMS, dayType, isWorkType, isCheckable, choices, missWord,
  REASONS, KNOWN_REASONS, NEEDS_CHECK, people, isActive, inPlan, activePeople, personById, contactOf, matchPerson,
  getRecord, putRecord, isConfirmed, confirmDay, getExtra, setExtra, dayCounts, SI_RATE, SPECIAL_PRICE,
  STAGE, STAGE_ORDER, checks, notes, openCheckFor, checkDue, recordCheck, addNote, timelineOf, reset,
  dataVersion: () => version, CENTERS, ACTIONS, METHOD_OF, anonymize, welfareStart, orgId: ORG_ID,
};
})();
