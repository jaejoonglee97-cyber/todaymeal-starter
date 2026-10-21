/* 기본 기관 설정 — 새 기관은 이 파일을 이어받아(extends: "default") 다른 부분만 적습니다.
 * 기관마다 바뀌는 공통 값(기관 이름, 사업, 재원)이 여기 있습니다. 화면 코드에는 쓰지 않습니다.
 * 실무자가 기관 설정 화면에서 저장한 값이 있으면 그 값이 이 파일보다 먼저 쓰입니다.
 */
(function () {
  "use strict";

  TodayMeal.registerOrg({
    id: "default",
    name: "○○노인복지관",

    // 사업 (지침 용어 → 영문 약속어). capacity 정원, days 운영 요일(월=0 … 일=6), price 1식 단가(원)는
    // 기관 설정 화면에서 저장하기 전까지 쓰는 기본값이에요.
    programs: [
      { key: "dining", name: "경로식당", capacity: 120, days: [0, 1, 2, 3, 4], price: 3500 },
      { key: "paiddining", name: "실비급식", capacity: 220, days: [0, 1, 2, 3, 4], price: 2000 },
      { key: "lunchbox", name: "도시락", capacity: 45, days: [0, 1, 2, 3, 4], price: 4500 },
      { key: "therapeutic", name: "치료식", capacity: 15, days: [0, 2, 4], price: 6500 },
      { key: "sidedish", name: "밑반찬", capacity: 60, days: [2], price: 6000 },
      { key: "substitute", name: "대체식", capacity: 30, days: [0, 1, 2, 3, 4], price: 4000 }
    ],
    // 재원
    funds: [
      { key: "city", name: "시보조금" },
      { key: "district", name: "구보조금" },
      { key: "self", name: "자부담" }
    ],

    // 화면별 기본값이 필요하면 modules.<화면> 에 둡니다. (MODULES.md 참고)
    modules: {}
  });
})();
