/* 예산·보고 화면의 기관 설정 — 담당: wlgusdl522
 * 여기 적은 칸이 기관 설정 화면의 ‘예산·보고’ 항목에 나타나고,
 * budget.js 에서 TodayMeal.setting("budget.칸이름") 으로 읽어요.
 */
TodayMeal.registerSettings({
  key: "budget",
  name: "예산·보고",
  desc: "예산·보고 화면에서 쓰는 값을 정해요.",
  owner: "예산·보고 담당",
  order: 50,
  cards: [
    {
      title: "보고 기간",
      fields: [
        { key: "showPrevQuarter", type: "checkbox", label: "분기 첫 달에는 지난 분기를 먼저 보여 주기", "default": true,
          help: "10월에 화면을 열면 3분기(7~9월)가 먼저 골라져요. 분기 보고를 내는 시기라서요." }
      ]
    },
    {
      title: "자주 쓰는 지급대상",
      help: "지출 기록에서 지급대상을 적을 때 목록으로 골라 쓸 수 있어요.",
      fields: [
        { key: "payees", type: "list", label: "지급대상", addLabel: "지급대상 추가 +",
          fields: [
            { key: "name", type: "text", label: "이름", placeholder: "예) ○○농산" },
            { key: "program", type: "select", label: "주로 쓰는 사업", options: "programs", empty: "정하지 않음" }
          ],
          "default": [{ name: "○○농산", program: "dining" }, { name: "△△식품", program: "lunchbox" }, { name: "한국전력공사", program: "" }] }
      ]
    }
  ]
});
