/* 기본 기관 설정 — 새 기관은 이 파일을 이어받아(extends: "default") 다른 부분만 적습니다.
 * 기관마다 바뀌는 공통 값(기관 이름, 지역, 사업, 재원)이 여기 있습니다. 화면 코드에는 쓰지 않습니다.
 * 실무자가 기관 설정 화면에서 저장한 값이 있으면 그 값이 이 파일보다 먼저 쓰입니다.
 *
 * 지금 값은 교육·체험용 예시 기관 「한끼노인복지관」이에요. (실제 기관이 아니에요)
 * 우리 기관으로 바꿀 때는 name·region·head 와 사업의 on·capacity·days·price 를 고쳐요.
 */
(function () {
  "use strict";

  TodayMeal.registerOrg({
    id: "default",
    name: "우리동네노인복지관",
    region: "한강구",          // 자치구·시군구
    head: "홍○○",            // 기관장

    // 사업 (지침 용어 → 영문 약속어). on 운영 여부(false 면 어느 화면에도 안 나와요),
    // capacity 정원(명), days 운영 요일(월=0 … 일=6), price 1식 단가(원)
    programs: [
      { key: "dining", name: "경로식당", on: true, capacity: 80, days: [0, 1, 2, 3, 4], price: 4500 },
      { key: "paiddining", name: "실비급식", on: false, capacity: 100, days: [0, 1, 2, 3, 4], price: 2000 },
      { key: "lunchbox", name: "도시락", on: true, capacity: 20, days: [0, 1, 2, 3, 4], price: 4500 },
      { key: "therapeutic", name: "치료식", on: false, capacity: 10, days: [0, 2, 4], price: 6500 },
      { key: "sidedish", name: "밑반찬", on: true, capacity: 25, days: [2], price: 5000 },
      { key: "substitute", name: "대체식", on: false, capacity: 30, days: [0, 1, 2, 3, 4], price: 4500 }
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
