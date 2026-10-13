/* 기본 기관 설정 — 새 기관은 이 파일을 이어받아(extends: "default") 다른 부분만 적습니다.
 * 기관마다 바뀌는 값은 모두 여기 있습니다. 화면 코드(budget.js 등)에는 쓰지 않습니다.
 */
(function () {
  "use strict";

  function pct(a, b) { return b > 0 ? Math.round((a / b) * 1000) / 10 : 0; }

  TodayMeal.registerOrg({
    id: "default",
    name: "○○노인복지관",

    // 사업 (지침 용어 → 영문 약속어)
    programs: [
      { key: "dining", name: "경로식당" },
      { key: "lunchbox", name: "도시락" },
      { key: "sidedish", name: "밑반찬" }
    ],
    // 재원
    funds: [
      { key: "city", name: "시보조금" },
      { key: "district", name: "구보조금" },
      { key: "self", name: "자부담" }
    ],

    modules: {
      /* ===== 예산·보고 모듈 =====
       * forms: 엑셀로 내보낼 양식들. 탭 순서는 formOrder 를 따릅니다.
       * source(쓸 자료):
       *   budgetRows — 사업×재원 한 줄씩: programName, fundName, apply(신청액), grant(교부 결정액), diff(신청-교부),
       *                quarterSpent(분기 집행액), ytdSpent(누계 집행액), balance(잔액), rate(집행률)
       *   orders     — 이 분기 발주: no, date, programName, fundName, vendor, items, amount, inspectedAmount,
       *                paidAmount, paidDate, diff(차액), status(정산 상태), note
       *   payments   — 이 분기에 지급한 발주(통장 출금일 순). 항목은 orders 와 같음
       * 글 안의 {기관명} {연도} {분기} {기간} {작성일} 은 자동으로 채워집니다.
       */
      budget: {
        formOrder: ["application", "settlement", "orders", "district"],
        forms: {
          application: {
            name: "보조금 신청서",
            desc: "사업별로 재원마다 신청액과 교부 결정액을 적어요.",
            sheet: "보조금신청서",
            file: "{기관명}_보조금신청서_{연도}년",
            period: "year",
            source: "budgetRows",
            title: "{연도}년 무료급식 지원사업 보조금 신청서",
            info: ["기관명: {기관명}    작성일: {작성일}"],
            groupBy: "programName", subtotal: "{값} 소계", total: "총계",
            columns: [
              { header: "사업", field: "programName", width: 14 },
              { header: "재원", field: "fundName", width: 12 },
              { header: "신청액", field: "apply", type: "won", sum: true, width: 16 },
              { header: "교부 결정액", field: "grant", type: "won", sum: true, width: 16 },
              { header: "차이(신청-교부)", field: "diff", type: "won", sum: true, width: 16 }
            ]
          },
          settlement: {
            name: "보조금 정산서",
            desc: "교부 결정액 기준이에요. 집행액은 지급 금액을 통장 출금일로 셈해요.",
            sheet: "보조금정산서",
            file: "{기관명}_보조금정산서_{연도}년_{분기}분기",
            source: "budgetRows",
            title: "{기간} 무료급식 지원사업 보조금 정산서",
            info: ["기관명: {기관명}    작성일: {작성일}"],
            groupBy: "fundName", subtotal: "{값} 소계", total: "총계",
            columns: [
              { header: "재원", field: "fundName", width: 12 },
              { header: "사업", field: "programName", width: 12 },
              { header: "교부액", field: "grant", type: "won", sum: true },
              { header: "분기 집행액", field: "quarterSpent", type: "won", sum: true },
              { header: "누계 집행액", field: "ytdSpent", type: "won", sum: true },
              { header: "잔액", field: "balance", type: "won", sum: true },
              { header: "집행률(%)", field: "rate", type: "pct", width: 11,
                total: function (s) { return pct(s.ytdSpent, s.grant); } }
            ]
          },
          orders: {
            name: "발주 금액·정산",
            desc: "발주 금액, 검수 금액, 실제 지급 금액을 맞대 봐요. 지급일은 통장 출금일로 적어요.",
            sheet: "발주정산",
            file: "{기관명}_발주정산_{연도}년_{분기}분기",
            source: "orders",
            title: "{기간} 발주 금액·정산 내역",
            info: ["기관명: {기관명}    작성일: {작성일}"],
            total: "합계",
            columns: [
              { header: "발주번호", field: "no", width: 16 },
              { header: "발주일", field: "date", width: 12 },
              { header: "사업", field: "programName", width: 10 },
              { header: "재원", field: "fundName", width: 10 },
              { header: "업체", field: "vendor", width: 14 },
              { header: "품목", field: "items", width: 26 },
              { header: "발주 금액", field: "amount", type: "won", sum: true },
              { header: "검수 금액", field: "inspectedAmount", type: "won", sum: true },
              { header: "지급 금액", field: "paidAmount", type: "won", sum: true },
              { header: "지급일(통장 출금일)", field: "paidDate", width: 14 },
              { header: "차액", field: "diff", type: "won", width: 12 },
              { header: "상태", field: "status", width: 10 },
              { header: "비고", field: "note", width: 24 }
            ]
          },
          district: {
            name: "구청 보고양식",
            desc: "분기 안에 지급한 내역을 통장 출금일 순으로 모으고 사업별 소계를 붙여요.",
            sheet: "구청보고",
            file: "{기관명}_구청보고_{연도}년_{분기}분기",
            source: "payments",
            title: "{기간} 무료급식 지원사업 지출 내역",
            info: ["기관명: {기관명}    보고 기간: {시작일} ~ {종료일}"],
            groupBy: "programName", subtotal: "{값} 소계", total: "합계",
            sign: ["담당", "팀장", "관장"],
            columns: [
              { header: "번호", type: "no", width: 6 },
              { header: "지급일", field: "paidDate", width: 12 },
              { header: "사업", field: "programName", width: 10 },
              { header: "재원", field: "fundName", width: 10 },
              { header: "지급대상", field: "vendor", width: 14 },
              { header: "내역", field: "items", width: 28 },
              { header: "지급 금액", field: "paidAmount", type: "won", sum: true },
              { header: "비고", field: "note", width: 24 }
            ],
            footer: ["위와 같이 보고합니다.", "{작성일}", "{기관명}장 (인)"]
          }
        }
      }
    }
  });
})();
