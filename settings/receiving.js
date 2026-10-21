/* 입고·검수 화면의 기관 설정 — 배송 온도 기준, 기본 검수자, 식자재 업체 목록이에요.
 * 화면에서는 TodayMeal.setting("receiving.chilledMax") 처럼 읽어요. (MODULES.md 참고)
 * 식자재 업체는 기관마다 1년 단위 입찰로 달라요. 업체마다 '검수서 양식'을 고르면 입고·검수 화면이
 * 그 업체 파일을 올리는 방법을 안내하고, 그 양식대로 읽어서 그 양식 그대로 인쇄해요. (meal/vendor-formats.js)
 */
(function () {
  "use strict";

  // 검수서 양식: meal/vendor-formats.js 에 새 업체 양식을 넣으면 여기에도 한 줄 더해요
  var RECEIVING_FORMATS = [["auto", "자동으로 찾기 (엑셀·CSV·PDF·사진)"], ["ourhome", "아워홈 검수서 (.xls)"]];
  TodayMeal.registerSettings({
    key: "receiving",
    name: "입고·검수",
    desc: "입고 검수의 배송 온도 기준과 기본 검수자, 자주 쓰는 업체를 정해요.",
    owner: "식단·일지 담당",
    order: 42,
    cards: [
      {
        title: "배송 온도 기준",
        help: "품목의 보관 방법(냉장·냉장 생선·육류·냉동)을 고르고 온도를 적으면, 기준보다 높을 때 ‘확인 필요’로 표시해요. 기본값은 단체급식 검수 기준(냉장 10℃, 생선·육류 5℃, 냉동 -18℃)이에요.",
        fields: [
          { key: "chilledMax", type: "number", label: "냉장 식품", unit: "℃ 이하", min: -10, max: 20, "default": 10 },
          { key: "meatMax", type: "number", label: "냉장 생선·육류", unit: "℃ 이하", min: -10, max: 20, "default": 5 },
          { key: "frozenMax", type: "number", label: "냉동 식품", unit: "℃ 이하", min: -40, max: 0, "default": -18 },
          { key: "meatWords", type: "textarea", label: "생선·육류로 볼 품목",
            help: "품목 이름에 이 글자가 들어 있으면 보관 방법을 ‘냉장(생선·육류)’로 먼저 골라 둬요. 이름에 ‘냉동’이 있으면 냉동으로 골라요. 쉼표로 나눠 적어요.",
            "default": "소고기, 쇠고기, 한우, 우육, 돼지고기, 돈육, 닭, 계육, 오리, 생선, 고등어, 삼치, 갈치, 꽁치, 조기, 동태, 명태, 대구, 연어, 오징어, 낙지, 문어, 주꾸미, 새우, 꽃게, 게살, 조개, 바지락, 홍합, 생굴, 전복" }
        ]
      },
      {
        title: "검수자 · 업체",
        fields: [
          { key: "inspector", type: "text", label: "기본 검수자", placeholder: "예) 영양사 김○○",
            help: "새 검수에 먼저 채워져요. 비워 두면 식단·조리 설정의 영양사 이름을 써요.", "default": "" },
          { key: "vendors", type: "list", label: "식자재 업체", addLabel: "업체 추가 +",
            help: "올해 계약한 식자재 업체를 넣고 검수서 양식을 골라요. 첫 줄이 입고·검수 화면에 먼저 골라져요. 목록에 없는 양식은 ‘자동으로 찾기’를 골라요.",
            fields: [
              { key: "name", type: "text", label: "업체명" },
              { key: "format", type: "select", label: "검수서 양식", options: RECEIVING_FORMATS },
              { key: "items", type: "text", label: "주로 납품하는 품목", placeholder: "예) 식자재 전체" }
            ],
            "default": [
              { name: "아워홈", format: "ourhome", items: "식자재 전체" }
            ] }
        ]
      }
    ]
  });
})();
