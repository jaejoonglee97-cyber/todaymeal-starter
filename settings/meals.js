/* 식단·조리 화면의 기관 설정 — 식단표, 조리계획서, 보존식 라벨에 쓰는 기준이에요.
 * 화면에서는 TodayMeal.setting("meals.slots") 처럼 읽어요. (MODULES.md 참고)
 */
TodayMeal.registerSettings({
  key: "meals",
  name: "식단·조리",
  desc: "식단표와 조리계획서, 보존식 라벨에 쓰는 기준을 정해요.",
  owner: "식단·일지 담당",
  order: 40,
  cards: [
    {
      title: "식단표",
      help: "운영하는 끼니만 식단 작성·인쇄 화면에 나와요.",
      fields: [
        { key: "breakfast", type: "checkbox", label: "조식 운영", "default": false },
        { key: "lunch", type: "checkbox", label: "중식 운영", "default": true },
        { key: "dinner", type: "checkbox", label: "석식 운영", "default": false },
        { key: "slots", type: "number", label: "끼니마다 메뉴 칸", unit: "칸", min: 3, max: 8, "default": 6, help: "식단표와 보존식 라벨의 메뉴 칸 수예요." },
        { key: "dietitian", type: "text", label: "식단표에 쓸 영양사 이름", placeholder: "예) 김○○", "default": TodayMeal.useExamples() ? "김○○" : "" },
        { key: "originNote", type: "textarea", label: "식단표 아래 안내·원산지 표시",
          "default": "* 상기 메뉴는 식자재 수급 상황에 따라 바뀔 수 있어요. 쌀: 국내산 / 잡곡: 국내산 / 배추김치(배추·고춧가루: 국내산) / 돼지고기: 국내산 / 닭고기: 국내산 / 소고기: 호주산 / 고등어: 국내산 / 두부(대두: 외국산)" }
      ]
    },
    {
      title: "조리계획서",
      help: "조리계획서 재료 칸에서 고를 단위예요. 줄을 더하거나 빼서 기관에서 쓰는 단위로 맞춰요.",
      fields: [
        { key: "units", type: "list", label: "재료 단위", addLabel: "단위 추가 +",
          fields: [{ key: "unit", type: "text", label: "단위", placeholder: "예) 컵" }],
          "default": [{ unit: "g" }, { unit: "ml" }, { unit: "kg" }, { unit: "L" }, { unit: "개" }, { unit: "장" }, { unit: "모" }, { unit: "봉" }] }
      ]
    },
    {
      title: "보존식 라벨",
      help: "식단표를 인쇄할 때 보존식 라벨이 함께 나가요. 폐기일은 채취일에 이 일수를 더해 빨간 글자로 적혀요.",
      fields: [
        { key: "collector", type: "text", label: "채취자 (직책·이름)", placeholder: "예) 조리원 송○○", "default": TodayMeal.useExamples() ? "송○○" : "" },
        { key: "disposeDays", type: "number", label: "폐기일", unit: "일 뒤 (채취일 기준)", min: 1, max: 30, "default": 7 }
      ]
    }
  ]
});
