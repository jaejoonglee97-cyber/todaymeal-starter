/* 기본 기관 설정 — 새 기관은 이 파일을 이어받아(extends: "default") 다른 부분만 적습니다.
 * 기관마다 바뀌는 공통 값(기관 이름, 사업, 재원)이 여기 있습니다. 화면 코드에는 쓰지 않습니다.
 * 실무자가 기관 설정 화면에서 저장한 값이 있으면 그 값이 이 파일보다 먼저 쓰입니다.
 */
(function () {
  "use strict";

  TodayMeal.registerOrg({
    id: "default",
    name: "○○노인복지관",

    // 사업 (지침 용어 → 영문 약속어)
    programs: [
      { key: "dining", name: "경로식당" },
      { key: "lunchbox", name: "도시락" },
      { key: "therapeutic", name: "치료식" },
      { key: "sidedish", name: "밑반찬" },
      { key: "substitute", name: "대체식" }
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
