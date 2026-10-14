/* 배달원 A·B조 교대 근무표. delivery.html과 driver.html이 함께 씁니다.
   - 평일(월~금)마다 A조 또는 B조 한 조만 출근합니다.
   - 날짜 값: "A" · "B" · "off"(휴일, 배달 없음) · ""(미정)
   - 배달원은 다른 조의 짝을 한 명 가집니다. 내 조가 쉬는 날에는 짝이 내 대상자에게 배달합니다. */
(function () {
  "use strict";

  const KEY_PREFIX = "smp08_delivery_shift_";
  const LS_TARGET = "smp08_delivery_shift_target";
  const DEFAULT_TARGET = 10;
  const WORK_WEEKDAYS = [1, 2, 3, 4, 5];
  const TEAMS = ["A", "B"];

  const pad2 = n => String(n).padStart(2, "0");

  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }
  function writeJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* 저장 못 해도 화면은 동작 */ }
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

  function getTarget() {
    const n = parseInt(readJson(LS_TARGET, DEFAULT_TARGET), 10);
    return n > 0 ? n : DEFAULT_TARGET;
  }
  function setTarget(n) {
    writeJson(LS_TARGET, n);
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

  // 휴일을 빼고 A·B를 번갈아 넣습니다. 한 조가 목표 일수를 채우면 남은 날은 미정으로 둡니다.
  function autoMonth(year, month, startTeam, target, keepOff) {
    const days = {};
    const count = { A: 0, B: 0 };
    let next = TEAMS.includes(startTeam) ? startTeam : "A";
    workDates(year, month).forEach(k => {
      if (keepOff && keepOff[k] === "off") { days[k] = "off"; return; }
      let team = "";
      if (count[next] < target) team = next;
      else if (count[otherTeam(next)] < target) team = otherTeam(next);
      if (team) {
        count[team]++;
        next = otherTeam(team);
      }
      days[k] = team;
    });
    return days;
  }

  function loadMonth(year, month) {
    const stored = readJson(KEY_PREFIX + monthKey(year, month), null);
    if (stored && stored.days) return { days: stored.days, saved: true };
    return { days: autoMonth(year, month, "A", getTarget()), saved: false };
  }
  function saveMonth(year, month, days) {
    writeJson(KEY_PREFIX + monthKey(year, month), { days });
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

  // 그날 이 대상자에게 실제로 가는 배달원. 갈 사람이 없으면 null.
  // 근무 조가 미정이거나 담당자에게 조가 없으면 담당 배달원이 그대로 갑니다.
  function onDutyDriver(recipient, drivers, team) {
    const d = drivers.find(x => x.id === recipient.driverId);
    if (!d) return null;
    if (team !== "A" && team !== "B") return d;
    if (!d.team || d.team === team) return d;
    const partner = drivers.find(x => x.id === d.partnerId);
    return partner && partner.team === team ? partner : null;
  }

  function teamLabel(value) {
    if (value === "A" || value === "B") return value + "조";
    if (value === "off") return "휴일";
    return "미정";
  }

  window.DeliveryShift = {
    TEAMS, DEFAULT_TARGET,
    dateKey, monthKey, otherTeam, getTarget, setTarget, workDates,
    autoMonth, loadMonth, saveMonth, teamOn, countDays, onDutyDriver, teamLabel
  };
})();
