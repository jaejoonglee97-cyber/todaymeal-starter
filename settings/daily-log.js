/* 운영일지 화면의 기관 설정 — 사업별 일지 양식, 연간 목표, 실비 단가, 조리 인력·보건증, 밑반찬 운영 기준이에요.
 * 화면에서는 TodayMeal.setting("dailylog.targets") 처럼 읽어요. (MODULES.md 참고)
 * 이름은 예시예요. 실제 이용자·직원 정보는 기관 설정 화면에서 기관이 직접 넣어요.
 */
(function () {
  "use strict";

  var MONTHS = [];
  for (var m = 1; m <= 12; m++) MONTHS.push([String(m), m + "월"]);
  var USE = [["yes", "대상"], ["no", "해당 없음"]];

  TodayMeal.registerSettings({
    key: "dailylog",
    name: "운영일지",
    desc: "사업별 운영일지 양식과 연간 목표, 실비 단가, 조리 인력·보건증, 밑반찬 운영 기준을 정해요.",
    owner: "식단·일지 담당",
    order: 45,
    cards: [
      {
        title: "운영일지 양식",
        help: "사업마다 어떤 일지 양식을 쓸지 골라요. 목록에 없는 사업은 기본형으로 써요.",
        fields: [
          { key: "templates", type: "list", label: "사업별 양식", addLabel: "사업 추가 +",
            fields: [
              { key: "program", type: "select", label: "사업", options: "programs" },
              { key: "template", type: "select", label: "일지 양식",
                options: [["free", "무료 경로식당형"], ["paid", "실비 경로식당형"], ["sidedish", "밑반찬 배달형"], ["basic", "기본형"]] }
            ],
            "default": [
              { program: "dining", template: "free" },
              { program: "paiddining", template: "paid" },
              { program: "sidedish", template: "sidedish" },
              { program: "lunchbox", template: "basic" }
            ] },
          { key: "signTeam", type: "select", label: "결재란에 쓸 팀", options: "teams", empty: "기본 (담당·팀장·관장)",
            help: "조직·결재선에서 정한 그 팀의 첫 번째 결재선 칸을 일지 결재란에 써요.", "default": "" }
        ]
      },
      {
        title: "연간 목표",
        help: "운영일지의 목표·달성률 계산에 써요. 급식한 날 하루를 1회로 세요.",
        fields: [
          { key: "targets", type: "list", label: "사업별 목표", addLabel: "사업 추가 +",
            fields: [
              { key: "program", type: "select", label: "사업", options: "programs" },
              { key: "count", type: "number", label: "연간 횟수", unit: "회", min: 0 },
              { key: "people", type: "number", label: "연간 인원", unit: "명", min: 0 }
            ],
            // 예시 기관: 경로식당 하루 약 72명 × 313일, 밑반찬 24명 × 주 1회(52회), 도시락 18명 × 365일
            "default": [
              { program: "dining", count: 313, people: 22540 },
              { program: "sidedish", count: 52, people: 1248 },
              { program: "lunchbox", count: 365, people: 6570 }
            ] }
        ]
      },
      {
        title: "실비 이용 구분·단가",
        help: "실비 경로식당형 일지의 구분별 식수와 수입금액(식수 × 1식 단가)에 써요. 연간 횟수 목표는 위 ‘연간 목표’를 따라요.",
        fields: [
          { key: "paidGroups", type: "list", label: "이용 구분", addLabel: "구분 추가 +",
            fields: [
              { key: "name", type: "text", label: "구분" },
              { key: "price", type: "number", label: "1식 단가", unit: "원", min: 0 },
              { key: "people", type: "number", label: "연간 목표 인원", unit: "명", min: 0 }
            ],
            "default": [
              { name: "복지관 회원", price: 2000, people: 49400 },
              { name: "유급방문", price: 5000, people: 741 },
              { name: "무급봉사자", price: 0, people: 741 },
              { name: "직원(복지관)", price: 5000, people: 2470 }
            ] }
        ]
      },
      {
        title: "위생교육·운영회의·만족도 조사 목표",
        help: "운영일지 아래쪽 실적 칸의 연간 목표예요.",
        fields: [
          { key: "hygieneCount", type: "number", label: "위생교육 연간 횟수", unit: "회", min: 0, "default": 12 },
          { key: "hygienePeople", type: "number", label: "위생교육 연간 인원", unit: "명", min: 0, "default": 48 },
          { key: "meetingCount", type: "number", label: "운영회의 연간 횟수", unit: "회", min: 0, "default": 12 },
          { key: "meetingPeople", type: "number", label: "운영회의 연간 인원", unit: "명", min: 0, "default": 60 },
          { key: "surveyCount", type: "number", label: "만족도·기호도 조사 연간 횟수", unit: "회", min: 0, "default": 2 },
          { key: "surveyPeople", type: "number", label: "만족도·기호도 조사 연간 인원", unit: "명", min: 0, "default": 110 }
        ]
      },
      {
        title: "조리 인력·보건증",
        help: "운영일지 인력관리 칸에 자동으로 들어가요. 보건증 검진일에서 알림 기준 개월이 지나면 재검진 알림이 떠요.",
        fields: [
          { key: "kitchenStaff", type: "list", label: "조리 인력", addLabel: "사람 추가 +",
            fields: [
              { key: "name", type: "text", label: "이름" },
              { key: "role", type: "select", label: "직책", options: ["영양사", "조리사", "조리원", "조리보조원", "사회복지사", "자원봉사자"] },
              { key: "healthDate", type: "date", label: "보건증 검진일" },
              { key: "eduA", type: "select", label: "교육 1 대상", options: USE },
              { key: "eduB", type: "select", label: "교육 2 대상", options: USE }
            ],
            "default": [
              { name: "김○○", role: "영양사", healthDate: "2026-01-07", eduA: "yes", eduB: "yes" },
              { name: "고○○", role: "조리사", healthDate: "2025-11-10", eduA: "yes", eduB: "yes" },
              { name: "송○○", role: "조리원", healthDate: "2026-01-07", eduA: "no", eduB: "yes" },
              { name: "정○○", role: "조리보조원", healthDate: "2025-08-12", eduA: "no", eduB: "yes" }
            ] },
          { key: "healthAlertMonths", type: "number", label: "보건증 재검진 알림", unit: "개월 지나면 알림", min: 1, max: 12, "default": 11 },
          { key: "eduAName", type: "text", label: "교육 1 이름", "default": "보수교육" },
          { key: "eduBName", type: "text", label: "교육 2 이름", "default": "위생교육(협회)" }
        ]
      },
      {
        title: "밑반찬 운영",
        help: "동절기에는 밑반찬 식단에 동절기 특식 칸이 더해져요. 포장 인력은 요일·주차가 맞는 줄을 먼저 불러오고, 없으면 바로 전 일지의 포장 인력을 불러와요.",
        fields: [
          { key: "deliveryTeamName", type: "text", label: "배달표 제목", placeholder: "예) 해피투게더 배달활동",
            help: "밑반찬 일지 배달 현황 표의 배달 인원 칸 제목이에요.", "default": "배달 활동" },
          { key: "winterStart", type: "select", label: "동절기 시작", options: MONTHS, "default": "11" },
          { key: "winterEnd", type: "select", label: "동절기 끝", options: MONTHS, "default": "2" },
          { key: "packPresets", type: "list", label: "포장 인력 미리 정하기", addLabel: "줄 추가 +",
            fields: [
              { key: "day", type: "select", label: "요일", options: [["0", "월"], ["1", "화"], ["2", "수"], ["3", "목"], ["4", "금"], ["5", "토"], ["6", "일"]] },
              { key: "week", type: "select", label: "주차", options: [["0", "매주"], ["1", "첫째 주"], ["2", "둘째 주"], ["3", "셋째 주"], ["4", "넷째 주"], ["5", "다섯째 주"]] },
              { key: "names", type: "text", label: "포장 인력", placeholder: "예) 김○○, 박○○" }
            ],
            "default": [
              { day: "2", week: "0", names: "김○○, 박○○, 하○○" }
            ] },
          { key: "deliveryPairs", type: "list", label: "배달 매칭표 기본값", addLabel: "줄 추가 +",
            help: "일지를 처음 쓸 때 이 표를 불러오고, 다음부터는 바로 전 일지의 표를 불러와요.",
            fields: [
              { key: "volunteers", type: "text", label: "배달 인원" },
              { key: "users", type: "text", label: "서비스 이용자" }
            ],
            "default": [
              { volunteers: "이○○, 홍○○", users: "이○○, 박○○" },
              { volunteers: "이○○, 심○○", users: "신○○, 이○○" },
              { volunteers: "백○○, 최○○", users: "채○○, 윤○○" },
              { volunteers: "권○○, 정○○", users: "신○○, 김○○" },
              { volunteers: "김○○, 김○○", users: "김○○, 조○○" },
              { volunteers: "최○○, 이○○", users: "이○○, 윤○○" }
            ] },
          { key: "pickupDefault", type: "textarea", label: "직접 수령 어르신 기본 명단", placeholder: "예) 김○○, 이○○", "default": "" }
        ]
      }
    ]
  });
})();
