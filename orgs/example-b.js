/* 예시 기관 B — 기본 설정을 이어받아 다른 부분만 적은 예시입니다. (가짜 기관)
 * 새 기관을 만들 때 이 파일을 복사해서 id·name 과 다른 부분만 고치면 됩니다.
 */
(function () {
  "use strict";

  TodayMeal.registerOrg({
    id: "example-b",
    "extends": "default",
    name: "△△종합사회복지관",

    // 이 기관은 경로식당과 도시락만 운영해요.
    region: "△△구",
    programs: [
      { key: "dining", name: "경로식당", capacity: 60, days: [0, 1, 2, 3, 4], price: 4500 },
      { key: "lunchbox", name: "도시락", capacity: 30, days: [0, 1, 2, 3, 4], price: 4500 }
    ]
  });
})();
