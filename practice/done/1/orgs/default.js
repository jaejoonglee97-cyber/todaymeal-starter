/* 기본 기관 설정 — 새 기관은 이 파일을 이어받아(extends: "default") 다른 부분만 적습니다.
 * 기관마다 바뀌는 공통 값(기관 이름, 지역, 사업, 재원)이 여기 있습니다. 화면 코드에는 쓰지 않습니다.
 * 실무자가 기관 설정 화면에서 저장한 값이 있으면 그 값이 이 파일보다 먼저 쓰입니다.
 *
 * 지금 값은 교육·체험용 예시 기관 「한끼노인복지관」이에요. (실제 기관이 아니에요)
 * 우리 기관으로 바꿀 때는 name·region·head 와 사업의 on·capacity·days·subDays·price, 운영 달력(calendar), 보고 주기(schedules)를 고쳐요.
 */
(function () {
  "use strict";

  TodayMeal.registerOrg({
    id: "default",
    name: "우리동네노인복지관",
    region: "한강구",          // 자치구·시군구
    head: "홍○○",            // 기관장

    // 사업 (지침 용어 → 영문 약속어). on 운영 여부(false 면 어느 화면에도 안 나와요),
    // capacity 정원(명), days 운영 요일(월=0 … 일=6), price 1식 단가(원),
    // subDays 대체식 요일: 문을 닫는 요일에 대체식(간편식)을 드려요. 대체식 요일이 있는 사업은 공휴일에도 대체식을 드리고,
    //   대체식 요일이 없는 사업(밑반찬)은 공휴일에도 운영 요일대로 나가요. 대체식은 사업이 아니라 그날의 식사 종류예요.
    programs: [
      { key: "dining", name: "경로식당", on: true, capacity: 80, days: [0, 1, 2, 3, 4], subDays: [5], price: 4500 },
      { key: "paiddining", name: "실비급식", on: false, capacity: 100, days: [0, 1, 2, 3, 4], subDays: [], price: 2000 },
      { key: "lunchbox", name: "도시락", on: true, capacity: 20, days: [0, 1, 2, 3, 4], subDays: [5, 6], price: 4500 },
      { key: "therapeutic", name: "치료식", on: false, capacity: 10, days: [0, 2, 4], subDays: [], price: 6500 },
      { key: "sidedish", name: "밑반찬", on: true, capacity: 25, days: [2], subDays: [], price: 5000 }
    ],
    // 재원
    funds: [
      { key: "city", name: "시보조금" },
      { key: "district", name: "구보조금" },
      { key: "self", name: "자부담" }
    ],

    // 운영 달력: holiday 공휴일·휴관일 / special 특식일. 해마다 다음 해 날짜를 더해요 (기관 설정 → 운영 달력)
    calendar: [
      { date: "2026-01-01", kind: "holiday", name: "신정" },
      { date: "2026-02-13", kind: "special", name: "설날 특식" },
      { date: "2026-02-16", kind: "holiday", name: "설날 연휴" },
      { date: "2026-02-17", kind: "holiday", name: "설날" },
      { date: "2026-02-18", kind: "holiday", name: "설날 연휴" },
      { date: "2026-03-01", kind: "holiday", name: "삼일절" },
      { date: "2026-03-02", kind: "holiday", name: "대체공휴일" },
      { date: "2026-05-05", kind: "holiday", name: "어린이날" },
      { date: "2026-05-08", kind: "special", name: "어버이날 특식" },
      { date: "2026-05-22", kind: "special", name: "석가탄신일 특식" },
      { date: "2026-05-24", kind: "holiday", name: "부처님오신날" },
      { date: "2026-05-25", kind: "holiday", name: "대체공휴일" },
      { date: "2026-06-03", kind: "holiday", name: "지방선거일" },
      { date: "2026-06-06", kind: "holiday", name: "현충일" },
      { date: "2026-07-15", kind: "special", name: "복날 특식" },
      { date: "2026-08-15", kind: "holiday", name: "광복절" },
      { date: "2026-08-17", kind: "holiday", name: "대체공휴일" },
      { date: "2026-09-23", kind: "special", name: "추석 특식" },
      { date: "2026-09-24", kind: "holiday", name: "추석 연휴" },
      { date: "2026-09-25", kind: "holiday", name: "추석" },
      { date: "2026-09-26", kind: "holiday", name: "추석 연휴" },
      { date: "2026-10-02", kind: "special", name: "노인의날 특식" },
      { date: "2026-10-03", kind: "holiday", name: "개천절" },
      { date: "2026-10-05", kind: "holiday", name: "대체공휴일" },
      { date: "2026-10-09", kind: "holiday", name: "한글날" },
      { date: "2026-12-24", kind: "special", name: "성탄절 특식" },
      { date: "2026-12-25", kind: "holiday", name: "성탄절" },
      { date: "2027-01-01", kind: "holiday", name: "신정" }
    ],

    // 보고 주기: 보고서마다 주기(월·분기·반기·연)와 마감일. 기간이 끝난 다음 달(연이면 다음 해 1월) due 일까지 내요.
    // remind 일 전부터 알려요. 홈의 「일정·마감」이 가장 가까운 마감을 보여 줘요 (기관 설정 → 보고 주기)
    schedules: [
      { name: "구청 보고(지출 내역)", cycle: "분기", due: 10, remind: 3 },
      { name: "보조금 정산서", cycle: "분기", due: 15, remind: 5 },
      { name: "월별 급식 현황", cycle: "월", due: 5, remind: 2 },
      { name: "보조금 신청서", cycle: "연", due: 31, remind: 14 }
    ],

    // 화면별 기본값이 필요하면 modules.<화면> 에 둡니다. (MODULES.md 참고)
    modules: {}
  });
})();
