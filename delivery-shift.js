/* 배달원 A·B조 교대 근무표와 2인 1조. delivery.html과 driver.html이 함께 씁니다.
   - 평일(월~금)마다 A조 또는 B조 한 조만 출근합니다. 남는 날도 A·B가 번갈아 나갑니다.
   - 날짜 값: "A" · "B" · "off"(휴일, 배달 없음) · ""(미정)
   - 배달원 두 명이 2인 1조(crew)가 되어 대상자를 맡습니다. 조의 근무 조(A/B)는 구성원의 근무 조입니다.
   - 2인 1조는 다른 근무 조의 2인 1조 하나와 교대 짝이 됩니다. 내 조가 쉬는 날은 짝 조가 내 대상자에게 배달합니다.
   - 근무표는 저장소(store)에 "shift_2026-10", 기본 근무일은 "shift_target" 이름으로 둡니다.
     화면에서 useStore()로 Supabase settings 표를 넘겨주고, 넘기지 않으면 이 브라우저(localStorage)에 둡니다. */
(function () {
  "use strict";

  const MONTH_PREFIX = "shift_";
  const TARGET_NAME = "shift_target";
  const DEFAULT_TARGET = 10;
  const WORK_WEEKDAYS = [1, 2, 3, 4, 5];
  const TEAMS = ["A", "B"];

  const pad2 = n => String(n).padStart(2, "0");

  // 기본 저장소: 이 브라우저. get(name)은 값이 없으면 undefined를 돌려줍니다.
  const localStore = {
    get(name) {
      try {
        const raw = localStorage.getItem("todaymeal.delivery." + name);
        return raw ? JSON.parse(raw) : undefined;
      } catch (e) {
        return undefined;
      }
    },
    set(name, value) {
      try { localStorage.setItem("todaymeal.delivery." + name, JSON.stringify(value)); } catch (e) { /* 저장 못 해도 화면은 동작 */ }
    }
  };
  let store = localStore;
  function useStore(next) {
    store = next || localStore;
  }
  function readJson(name, fallback) {
    const v = store.get(name);
    return v === undefined || v === null ? fallback : v;
  }
  function writeJson(name, value) {
    store.set(name, value);
  }

  function dateKey(d) {
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }
  function monthKey(year, month) {
    return year + "-" + pad2(month + 1);
  }
  function otherTeam(team) {
    return team === "A" ? "B" : "A";
  }

  // 한 조의 기본 근무일. 평일이 더 많은 달의 남는 날은 A·B가 번갈아 나갑니다.
  function getTarget() {
    const n = parseInt(readJson(TARGET_NAME, DEFAULT_TARGET), 10);
    return n > 0 ? n : DEFAULT_TARGET;
  }
  function setTarget(n) {
    writeJson(TARGET_NAME, n);
  }

  // 그 달의 평일 날짜 목록 ("2026-10-01" 형식)
  function workDates(year, month) {
    const list = [];
    const d = new Date(year, month, 1);
    while (d.getMonth() === month) {
      if (WORK_WEEKDAYS.includes(d.getDay())) list.push(dateKey(d));
      d.setDate(d.getDate() + 1);
    }
    return list;
  }

  // 휴일을 빼고 모든 평일을 A·B 번갈아 넣습니다.
  function autoMonth(year, month, startTeam, keepOff) {
    const days = {};
    let next = TEAMS.includes(startTeam) ? startTeam : "A";
    workDates(year, month).forEach(k => {
      if (keepOff && keepOff[k] === "off") { days[k] = "off"; return; }
      days[k] = next;
      next = otherTeam(next);
    });
    return days;
  }

  function loadMonth(year, month) {
    const stored = readJson(MONTH_PREFIX + monthKey(year, month), null);
    if (stored && stored.days) return { days: stored.days, saved: true };
    return { days: autoMonth(year, month, "A"), saved: false };
  }
  function saveMonth(year, month, days) {
    writeJson(MONTH_PREFIX + monthKey(year, month), { days });
  }

  // 그날 근무 조. 주말이면 null.
  function teamOn(date) {
    const d = date || new Date();
    const days = loadMonth(d.getFullYear(), d.getMonth()).days;
    const k = dateKey(d);
    return Object.prototype.hasOwnProperty.call(days, k) ? days[k] : null;
  }

  function countDays(days) {
    const c = { A: 0, B: 0, off: 0, none: 0 };
    Object.values(days).forEach(v => {
      if (v === "A" || v === "B" || v === "off") c[v]++;
      else c.none++;
    });
    return c;
  }

  // 2인 1조의 근무 조: 구성원의 근무 조 (구성원이 없거나 조가 없으면 "")
  function crewTeam(crew, drivers) {
    const member = (crew.memberIds || []).map(id => drivers.find(d => d.id === id)).find(d => d && d.team);
    return member ? member.team : "";
  }

  // 그날 이 대상자에게 실제로 가는 2인 1조. 갈 조가 없으면 null.
  // 근무 조가 미정이거나 담당 조에 근무 조가 없으면 담당 조가 그대로 갑니다.
  function onDutyCrew(recipient, crews, drivers, team) {
    const c = crews.find(x => x.id === recipient.crewId);
    if (!c) return null;
    if (team !== "A" && team !== "B") return c;
    const own = crewTeam(c, drivers);
    if (!own || own === team) return c;
    const partner = crews.find(x => x.id === c.partnerId);
    return partner && crewTeam(partner, drivers) === team ? partner : null;
  }

  function teamLabel(value) {
    if (value === "A" || value === "B") return value + "조";
    if (value === "off") return "휴일";
    return "미정";
  }

  // "충정로 23길 15" → { road: "충정로 23길", num: 15 },  "연희맛로 17-4" → { road: "연희맛로", num: 17 }
  // 가까운 주소끼리 묶을 때 씁니다. 마지막 "~로/~길" 뒤의 첫 숫자를 번지로 봅니다.
  function parseAddress(address) {
    const text = String(address || "").trim();
    const m = text.match(/^(.*(?:로|길))\s*(\d+)/) || text.match(/^(.*?)(\d+)/);
    return m ? { road: m[1].trim(), num: parseInt(m[2], 10) } : { road: text, num: 0 };
  }

  // "2026-10-15" 날짜의 근무 조
  function teamOnDate(dateStr) {
    return teamOn(new Date(dateStr + "T00:00:00"));
  }

  window.DeliveryShift = {
    TEAMS, DEFAULT_TARGET, useStore,
    dateKey, monthKey, otherTeam, getTarget, setTarget, workDates,
    autoMonth, loadMonth, saveMonth, teamOn, teamOnDate, countDays, crewTeam, onDutyCrew, teamLabel, parseAddress
  };
})();
