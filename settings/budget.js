/* 예산·보고 화면의 기관 설정 — 담당: wlgusdl522
 * 근거: 2026년 저소득 어르신 급식지원사업 운영지침(회계관리), 구청 분기 정산서 서식
 * 기관 설정 화면의 ‘예산·보고’ 메뉴에 나타나고, budget.js 에서 TodayMeal.setting("budget.칸이름") 으로 읽어요.
 */
TodayMeal.registerSettings({
  key: "budget",
  name: "예산·보고",
  desc: "보조금 정산서의 사업 구분, 7% 한도, 체크카드 예외 사유, 증빙 종류를 정해요.",
  owner: "예산·보고 담당",
  order: 50,
  cards: [
    {
      title: "정산서 사업 구분",
      help: "구청 정산서의 줄(사업 구분)이에요. 구마다 동절기·교통카드·구비 추가지원처럼 다를 수 있어요.",
      fields: [
        { key: "lines", type: "list", label: "사업 구분", addLabel: "사업 구분 추가 +",
          fields: [
            { key: "id", type: "id" },
            { key: "name", type: "text", label: "이름", placeholder: "예) 경로식당" },
            { key: "kind", type: "select", label: "종류", options: [["meal", "급식"], ["opex", "운영비"], ["labor", "인건비"], ["etc", "기타"]] },
            { key: "winter", type: "checkbox", label: "동절기 추가지원" }
          ],
          "default": [
            { id: "dining", name: "경로식당", kind: "meal", winter: false },
            { id: "opex", name: "운영비 지원", kind: "opex", winter: false },
            { id: "dietitian", name: "영양사인건비", kind: "labor", winter: false },
            { id: "lunchbox", name: "도시락배달", kind: "meal", winter: false },
            { id: "lunchbox-winter", name: "동절기(도시락배달)", kind: "meal", winter: true },
            { id: "sidedish", name: "밑반찬배달", kind: "meal", winter: false },
            { id: "sidedish-winter", name: "동절기(밑반찬배달)", kind: "meal", winter: true },
            { id: "transit-winter", name: "동절기(교통카드)", kind: "etc", winter: true }
          ] }
      ]
    },
    {
      title: "집행 한도",
      fields: [
        { key: "limitRate", type: "number", label: "운영물품·건강진단·수당 한도", unit: "% (기본 급식비 실집행액 기준)", min: 0, max: 100, "default": 7,
          help: "지침: 기본 급식비 보조금(실집행, 특식비·동절기 제외)의 7% 안에서 운영물품, 건강진단, 조리보조원·배달 수당을 쓸 수 있어요." }
      ]
    },
    {
      title: "체크카드 외 지출",
      help: "보조금은 전용통장 체크카드로 쓰는 게 원칙이에요. 아래 사유일 때만 현금·기타로 쓰고, 소명서를 만들어 구청에 보고해요.",
      fields: [
        { key: "exceptions", type: "list", label: "예외 사유", addLabel: "사유 추가 +",
          fields: [{ key: "name", type: "text", label: "사유" }],
          "default": [
            { name: "1월 중 보조금이 교부되지 않아 체크카드 사용 불가" },
            { name: "체크카드 마그네틱 손상으로 즉시 다른 방법 지출 필요" },
            { name: "기타 불가피한 사유로 관할 구청 승인" }
          ] }
      ]
    },
    {
      title: "증빙 종류",
      help: "지출 기록에서 고를 증빙 목록이에요. 간이영수증은 쓰면 구청 소명·승인 칸이 나와요.",
      fields: [
        { key: "evidence", type: "list", label: "증빙", addLabel: "증빙 추가 +",
          fields: [{ key: "name", type: "text", label: "이름" }],
          "default": [{ name: "카드매출전표" }, { name: "거래명세서" }, { name: "세금계산서" }, { name: "현금영수증" }, { name: "입금내역서" }, { name: "간이영수증" }] }
      ]
    },
    {
      title: "보고 기간",
      fields: [
        { key: "dueDay", type: "number", label: "분기 정산서 마감", unit: "일 (분기가 끝난 다음 달)", min: 1, max: 31, "default": 10 },
        { key: "showPrevQuarter", type: "checkbox", label: "분기 첫 달에는 지난 분기를 먼저 보여 주기", "default": true }
      ]
    }
  ]
});
