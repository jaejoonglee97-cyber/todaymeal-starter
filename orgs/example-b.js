/* 예시 기관 B — 기본 설정을 이어받아 다른 부분만 적은 예시입니다. (가짜 기관)
 * 새 기관을 만들 때 이 파일을 복사해서 id·name 과 다른 부분만 고치면 됩니다.
 */
(function () {
  "use strict";

  TodayMeal.registerOrg({
    id: "example-b",
    "extends": "default",
    name: "△△종합사회복지관",

    // 이 기관은 밑반찬 사업이 없어요.
    programs: [
      { key: "dining", name: "경로식당" },
      { key: "lunchbox", name: "도시락" }
    ],

    modules: {
      budget: {
        forms: {
          // 신청서: 제목만 다르게
          application: {
            title: "{연도}년도 저소득 어르신 무료급식 보조금 교부 신청",
            info: ["신청 기관: {기관명}", "신청일: {작성일}"]
          },
          // 구청 보고: 재원별로 묶고, 열 순서·결재란·끝맺음이 달라요.
          district: {
            desc: "분기 안에 집행한 내역을 재원별로 묶어 보고해요.",
            title: "무료급식 지원사업 보조금 집행 내역 ({기간})",
            info: ["기관명: {기관명}", "집행 기간: {시작일} ~ {종료일}"],
            groupBy: "fundName", subtotal: "{값} 계", total: "총계",
            sign: ["담당", "사무국장", "관장"],
            columns: [
              { header: "연번", type: "no", width: 6 },
              { header: "재원", field: "fundName", width: 10 },
              { header: "사업명", field: "programName", width: 10 },
              { header: "집행일자", field: "paidDate", width: 12 },
              { header: "적요", field: "items", width: 30 },
              { header: "거래처", field: "vendor", width: 14 },
              { header: "발주액", field: "amount", type: "won", sum: true },
              { header: "집행액", field: "paidAmount", type: "won", sum: true }
            ],
            footer: ["위와 같이 보조금 집행 내역을 보고합니다.", "{작성일}", "{기관명}장 (직인)"]
          }
        }
      }
    }
  });
})();
