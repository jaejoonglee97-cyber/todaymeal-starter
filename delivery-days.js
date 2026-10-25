/* 도시락·밑반찬 배달 요일 — 배달 관리(delivery.html)와 배달원 화면(driver.html)이 함께 씁니다.
   요일은 기관마다 달라서 코드에 쓰지 않고, 이용자 화면 설정의 "운영 요일"(member_settings.value.opDays)을 그대로 읽습니다.
   요일 숫자는 Date.getDay()와 같아요(일=0, 월=1 … 토=6). 저장된 설정이 없으면 이용자 화면 기본값을 씁니다. */
(function () {
  "use strict";

  const DAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"];
  const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
  // 이용자 화면(users.js defaultSettings)과 같은 기본값
  const DEFAULT = { lunch: [1, 2, 3, 4, 5], side: [2, 5] };
  const MEMBER_KEY = { lunch: "lunchbox", side: "sidedish" };

  // [1,2,3,4,5] → "월~금", [2,5] → "화·금"
  function text(days) {
    const list = WEEK_ORDER.filter(d => days.includes(d));
    if (!list.length) return "배달 요일 없음";
    const start = WEEK_ORDER.indexOf(list[0]);
    const runs = list.length >= 3 && list.every((d, i) => WEEK_ORDER[start + i] === d);
    return runs ? DAY_NAMES[list[0]] + "~" + DAY_NAMES[list[list.length - 1]] : list.map(d => DAY_NAMES[d]).join("·");
  }

  async function load(sb, org) {
    const days = { lunch: DEFAULT.lunch.slice(), side: DEFAULT.side.slice() };
    const { data, error } = await sb.from("member_settings").select("value").eq("org_id", org).maybeSingle();
    const opDays = !error && data && data.value && data.value.opDays;
    if (opDays) {
      Object.keys(MEMBER_KEY).forEach(k => {
        if (Array.isArray(opDays[MEMBER_KEY[k]])) days[k] = opDays[MEMBER_KEY[k]].map(Number);
      });
    }
    return days;
  }

  window.DeliveryDays = { DEFAULT, text, load };
})();
