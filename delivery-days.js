/* 도시락·밑반찬 배달 요일 — 배달 관리(delivery.html)와 배달원 화면(driver.html)이 함께 씁니다.
   요일은 기관마다 달라서 코드에 쓰지 않고, 기관 설정 → 사업의 "운영 요일"(programs[].days)을 읽습니다.
   - 기관 설정 값은 그 브라우저에만 저장되므로, 배달 관리 화면이 읽은 요일을 settings 표("delivery_days")에도 저장해
     기관 설정을 하지 않은 배달원 휴대폰에서도 같은 요일을 씁니다.
   - 기관 설정은 월=0 … 일=6, 배달 화면은 Date.getDay()처럼 일=0, 월=1 … 토=6 으로 씁니다. */
(function () {
  "use strict";

  const DAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"];
  const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
  // 기관 설정을 읽기 전 잠깐 쓰는 값
  const DEFAULT = { lunch: [1, 2, 3, 4, 5], side: [2, 5] };
  const PROGRAM_KEY = { lunchbox: "lunch", sidedish: "side" };
  const SHARED_KEY = "delivery_days";

  // [1,2,3,4,5] → "월~금", [2,5] → "화·금"
  function text(days) {
    const list = WEEK_ORDER.filter(d => days.includes(d));
    if (!list.length) return "배달 요일 없음";
    const start = WEEK_ORDER.indexOf(list[0]);
    const runs = list.length >= 3 && list.every((d, i) => WEEK_ORDER[start + i] === d);
    return runs ? DAY_NAMES[list[0]] + "~" + DAY_NAMES[list[list.length - 1]] : list.map(d => DAY_NAMES[d]).join("·");
  }

  // 기관 설정 사업 목록 → { lunch: [...], side: [...] }. 운영하지 않는 사업은 배달 요일이 없습니다.
  function fromPrograms(programs) {
    const days = { lunch: [], side: [] };
    (programs || []).forEach(p => {
      const k = PROGRAM_KEY[p.key];
      if (k && p.on !== false && Array.isArray(p.days)) days[k] = p.days.map(d => (Number(d) + 1) % 7);
    });
    return days;
  }

  // share: 배달 관리 화면이면 true — 이 브라우저의 기관 설정 값을 settings 표에 저장해 배달원 화면과 나눕니다.
  async function load(sb, share) {
    let saved = null;
    try { saved = TodayMeal.savedSettings(); } catch (e) { /* 기관 설정 없음 */ }
    if (saved && Array.isArray(saved.programs)) {
      const days = fromPrograms(saved.programs);
      if (share) await sb.from("settings").upsert({ key: SHARED_KEY, value: days });
      return days;
    }
    const { data, error } = await sb.from("settings").select("value").eq("key", SHARED_KEY).maybeSingle();
    if (!error && data && data.value && Array.isArray(data.value.lunch) && Array.isArray(data.value.side)) return data.value;
    try { return fromPrograms(TodayMeal.org().programs); } catch (e) { return { lunch: DEFAULT.lunch.slice(), side: DEFAULT.side.slice() }; }
  }

  window.DeliveryDays = { DEFAULT, text, load };
})();
