/* [예시] 출석·식수 화면의 기관 설정 — 출석·식수 담당자에게 넘길 예시예요.
 * 담당자가 이 파일을 settings/attendance.js 로 고쳐 쓰고, 이 예시 파일은 지우면 돼요.
 * 화면에서는 TodayMeal.setting("attendance.closeTime") 처럼 읽어요.
 */
TodayMeal.registerSettings({
  key: "attendance",
  name: "출석·식수",
  desc: "출석 체크와 식수 집계 기준을 정해요. (예시)",
  owner: "출석·식수 담당",
  order: 30,
  cards: [
    {
      title: "출석 체크",
      fields: [
        { key: "closeTime", type: "time", label: "출석 체크 마감 시각", "default": "11:30" },
        { key: "absentAlert", type: "number", label: "연속 결석 알림", unit: "일 이상 빠지면 안부확인 알림", min: 1, max: 30, "default": 3 },
        { key: "mealBasis", type: "radio", label: "식수 집계 기준", options: [["attend", "출석한 사람 수"], ["apply", "신청한 사람 수"]], "default": "attend" }
      ]
    },
    {
      title: "사업별 하루 식수 상한",
      help: "넘으면 출석 화면에 확인 표시가 떠요.",
      fields: [
        { key: "limits", type: "list", label: "상한", addLabel: "사업 추가 +",
          fields: [
            { key: "program", type: "select", label: "사업", options: "programs" },
            { key: "limit", type: "number", label: "하루 최대", unit: "식", min: 0 }
          ],
          "default": [{ program: "dining", limit: 130 }, { program: "lunchbox", limit: 50 }] }
      ]
    }
  ]
});
