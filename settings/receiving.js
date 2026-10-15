/* 입고·검수 화면의 기관 설정 — 배송 온도 기준, 기본 검수자, 업체 목록이에요.
 * 화면에서는 TodayMeal.setting("receiving.chilledMax") 처럼 읽어요. (MODULES.md 참고)
 */
TodayMeal.registerSettings({
  key: "receiving",
  name: "입고·검수",
  desc: "입고 검수의 배송 온도 기준과 기본 검수자, 자주 쓰는 업체를 정해요.",
  owner: "식단·일지 담당",
  order: 42,
  cards: [
    {
      title: "배송 온도 기준",
      help: "품목의 보관 방법(냉장·냉동)을 고르고 온도를 적으면, 기준보다 높을 때 ‘확인 필요’로 표시해요.",
      fields: [
        { key: "chilledMax", type: "number", label: "냉장 식품", unit: "℃ 이하", min: -10, max: 20, "default": 5 },
        { key: "frozenMax", type: "number", label: "냉동 식품", unit: "℃ 이하", min: -40, max: 0, "default": -18 }
      ]
    },
    {
      title: "검수자 · 업체",
      fields: [
        { key: "inspector", type: "text", label: "기본 검수자", placeholder: "예) 영양사 김○○",
          help: "새 검수에 먼저 채워져요. 비워 두면 식단·조리 설정의 영양사 이름을 써요.", "default": "" },
        { key: "vendors", type: "list", label: "업체 목록", addLabel: "업체 추가 +",
          help: "업체명 칸에서 고를 수 있어요. 검수한 적 있는 업체도 함께 나와요.",
          fields: [
            { key: "name", type: "text", label: "업체명" },
            { key: "items", type: "text", label: "주로 납품하는 품목", placeholder: "예) 두부, 콩나물" }
          ],
          "default": [
            { name: "○○식자재", items: "육류, 채소" },
            { name: "△△푸드", items: "가공식품, 계란" }
          ] }
      ]
    }
  ]
});
