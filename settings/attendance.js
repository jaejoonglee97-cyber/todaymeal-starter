/* 출석·식수 화면의 기관 설정 (출석 체크 · 안부확인·상담 · 식수 집계)
 * 화면에서는 TodayMeal.setting("attendance.welfareStart") 처럼 읽어요.
 * 기관 설정 화면(settings.html) → 출석·식수 에서 실무자가 바꿀 수 있어요.
 */
TodayMeal.registerSettings({
  key: "attendance",
  name: "출석·식수",
  desc: "출석 체크와 안부확인 기준을 정해요.",
  owner: "출석·식수 담당",
  order: 30,
  cards: [
    {
      title: "안부확인",
      help: "결석·미수령한 분 중 사유를 모르는 분을 안부확인 목록에 올리는 기준이에요.",
      fields: [
        {
          key: "welfareStart",
          type: "radio",
          label: "안부확인 시작 기준",
          options: [
            ["day1", "결석·미수령 당일 (운영지침: 당일 전화 → 익일까지 방문)"],
            ["day2", "2일 이상 이어서 결석·미수령했을 때"]
          ],
          help: "사전 결석(입원 등)과 사유를 아는 결석, 배달을 거부한 날은 세지 않아요.",
          "default": "day1"
        }
      ]
    }
  ]
});
