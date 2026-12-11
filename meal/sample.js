/* meal/sample.js — 처음 열었을 때 넣는 예시 데이터 (MealSample)
 * 모두 가짜예요. 이름은 가린 이름(김○○)만 써요. 저장소가 비어 있을 때만 MealUI.boot() 가 한 번 넣어요.
 * 넣는 기간: 회계연도 시작일 ~ 오늘 (식단은 다음 주까지)
 */
(function (global) {
  "use strict";

  // 1인량: amount(unit). 조리방법은 줄마다 한 단계.
  var RECIPES = [
    ["잡곡밥", [["쌀", 70, "g"], ["현미", 10, "g"], ["찹쌀", 10, "g"], ["흑미", 5, "g"]], "쌀과 잡곡을 씻어 30분 불려요.\n물을 맞춰 밥을 지어요.\n10분 뜸 들인 뒤 고루 섞어요."],
    ["흰밥", [["쌀", 90, "g"]], "쌀을 씻어 30분 불려요.\n물을 맞춰 밥을 지어요."],
    ["미역국", [["건미역", 3, "g"], ["소고기(양지)", 15, "g"], ["국간장", 5, "ml"], ["참기름", 2, "ml"], ["다진마늘", 3, "g"]], "미역을 불려 먹기 좋게 썰어요.\n참기름에 소고기와 미역을 볶아요.\n물을 붓고 20분 끓인 뒤 국간장으로 간해요."],
    ["된장국", [["아욱", 30, "g"], ["된장", 12, "g"], ["멸치", 3, "g"], ["다진마늘", 2, "g"]], "멸치로 육수를 내요.\n된장을 풀고 아욱을 넣어 끓여요.\n마늘을 넣고 한소끔 더 끓여요."],
    ["소고기무국", [["무", 40, "g"], ["소고기(양지)", 15, "g"], ["국간장", 5, "ml"], ["대파", 5, "g"], ["다진마늘", 2, "g"]], "소고기와 무를 볶아요.\n물을 붓고 무가 익을 때까지 끓여요.\n국간장으로 간하고 대파를 넣어요."],
    ["북엇국", [["북어채", 8, "g"], ["두부", 20, "g"], ["계란", 10, "g"], ["대파", 5, "g"]], "북어채를 참기름에 볶아요.\n물을 붓고 끓으면 두부를 넣어요.\n계란을 풀어 넣고 대파를 올려요."],
    ["콩나물국", [["콩나물", 40, "g"], ["대파", 5, "g"], ["다진마늘", 2, "g"], ["소금", 1, "g"]], "콩나물을 씻어요.\n뚜껑을 덮고 끓여요.\n소금으로 간하고 대파를 넣어요."],
    ["고등어조림", [["고등어", 70, "g"], ["무", 40, "g"], ["간장", 8, "ml"], ["고춧가루", 2, "g"], ["다진마늘", 3, "g"], ["대파", 5, "g"]], "무를 깔고 고등어를 올려요.\n양념장을 끼얹어 중불에서 졸여요.\n중심 온도 75℃ 이상을 확인해요."],
    ["제육볶음", [["돼지고기(앞다리)", 70, "g"], ["양파", 20, "g"], ["고추장", 10, "g"], ["고춧가루", 2, "g"], ["간장", 4, "ml"], ["대파", 5, "g"]], "고기를 양념에 30분 재워요.\n센불에서 볶다가 양파·대파를 넣어요.\n중심 온도 75℃ 이상을 확인해요."],
    ["닭볶음탕", [["닭고기", 90, "g"], ["감자", 30, "g"], ["당근", 15, "g"], ["양파", 15, "g"], ["고춧가루", 3, "g"], ["간장", 6, "ml"]], "닭을 데쳐 기름을 빼요.\n양념과 채소를 넣고 졸여요.\n중심 온도 75℃ 이상을 확인해요."],
    ["소불고기", [["소고기(불고기용)", 60, "g"], ["양파", 20, "g"], ["당근", 5, "g"], ["간장", 8, "ml"], ["설탕", 3, "g"], ["참기름", 2, "ml"]], "고기를 양념에 재워요.\n채소와 함께 볶아요."],
    ["두부조림", [["두부", 70, "g"], ["간장", 6, "ml"], ["고춧가루", 1, "g"], ["대파", 3, "g"]], "두부를 지져요.\n양념장을 끼얹어 졸여요."],
    ["계란찜", [["계란", 50, "g"], ["새우젓", 2, "g"], ["대파", 3, "g"]], "계란에 물과 새우젓을 넣어 풀어요.\n약불에서 쪄요."],
    ["감자조림", [["감자", 50, "g"], ["간장", 6, "ml"], ["물엿", 4, "g"], ["식용유", 2, "ml"]], "감자를 깍둑썰기해 볶아요.\n간장·물엿을 넣고 졸여요."],
    ["어묵볶음", [["사각어묵", 40, "g"], ["양파", 10, "g"], ["간장", 4, "ml"], ["물엿", 3, "g"]], "어묵을 데쳐 썰어요.\n양파와 함께 볶아요."],
    ["시금치나물", [["시금치", 40, "g"], ["국간장", 2, "ml"], ["참기름", 2, "ml"], ["깨", 1, "g"]], "시금치를 데쳐 찬물에 헹궈요.\n물기를 짜고 양념에 무쳐요."],
    ["콩나물무침", [["콩나물", 40, "g"], ["소금", 0.5, "g"], ["참기름", 2, "ml"], ["깨", 1, "g"]], "콩나물을 데쳐 식혀요.\n양념에 무쳐요."],
    ["도라지무침", [["도라지", 30, "g"], ["고추장", 5, "g"], ["식초", 3, "ml"], ["설탕", 2, "g"]], "도라지를 소금에 주물러 쓴맛을 빼요.\n양념에 무쳐요."],
    ["오이무침", [["오이", 40, "g"], ["고춧가루", 1, "g"], ["식초", 3, "ml"], ["설탕", 2, "g"]], "오이를 썰어 소금에 절여요.\n양념에 무쳐요."],
    ["배추김치", [["배추김치(완제품)", 50, "g"]], "먹기 좋게 썰어 담아요."],
    ["깍두기", [["깍두기(완제품)", 50, "g"]], "그릇에 나눠 담아요."],
    ["잡채", [["당면", 15, "g"], ["돼지고기", 15, "g"], ["시금치", 10, "g"], ["당근", 5, "g"], ["양파", 10, "g"], ["간장", 6, "ml"]], "당면을 삶아요.\n채소와 고기를 따로 볶아요.\n모두 섞어 간을 맞춰요."],
    ["멸치볶음", [["잔멸치", 8, "g"], ["물엿", 3, "g"], ["식용유", 2, "ml"], ["깨", 1, "g"]], "멸치를 마른 팬에 볶아요.\n기름·물엿을 넣고 버무려요."],
    ["동그랑땡전", [["동그랑땡", 40, "g"], ["계란", 10, "g"], ["식용유", 4, "ml"]], "계란옷을 입혀 지져요.\n중심 온도 75℃ 이상을 확인해요."],
    ["떡국", [["떡국떡", 120, "g"], ["소고기(양지)", 15, "g"], ["계란", 15, "g"], ["대파", 5, "g"], ["국간장", 5, "ml"]], "떡을 물에 불려요.\n육수에 떡을 넣고 끓여요.\n계란 지단과 대파를 올려요."],
    ["우엉조림", [["우엉", 40, "g"], ["간장", 8, "ml"], ["물엿", 6, "g"]], "우엉을 채 썰어 데쳐요.\n간장·물엿에 졸여요."],
    ["장조림", [["소고기(홍두깨)", 40, "g"], ["메추리알", 20, "g"], ["간장", 10, "ml"]], "고기를 삶아 결대로 찢어요.\n간장 양념에 메추리알과 함께 졸여요."],
    ["사골곰탕", [["사골육수", 300, "ml"], ["소고기(양지)", 20, "g"], ["대파", 5, "g"], ["소금", 1, "g"]], "사골육수를 데워요.\n고기와 대파를 올려요."],
    ["팥죽", [["팥", 30, "g"], ["찹쌀", 20, "g"], ["새알심", 20, "g"], ["설탕", 3, "g"]], "팥을 삶아 걸러요.\n찹쌀을 넣고 저어 가며 쑤어요.\n새알심을 넣고 익혀요."]
  ];

  var LUNCH = [
    ["잡곡밥", "미역국", "고등어조림", "시금치나물", "감자조림", "배추김치"],
    ["흰밥", "된장국", "제육볶음", "콩나물무침", "어묵볶음", "깍두기"],
    ["잡곡밥", "소고기무국", "닭볶음탕", "도라지무침", "계란찜", "배추김치"],
    ["흰밥", "북엇국", "소불고기", "오이무침", "두부조림", "배추김치"],
    ["잡곡밥", "콩나물국", "잡채", "시금치나물", "동그랑땡전", "깍두기"],
    ["잡곡밥", "된장국", "고등어조림", "오이무침", "멸치볶음", "배추김치"],
    ["흰밥", "미역국", "제육볶음", "도라지무침", "감자조림", "깍두기"],
    ["잡곡밥", "북엇국", "닭볶음탕", "콩나물무침", "어묵볶음", "배추김치"],
    ["떡국", "잡채", "동그랑땡전", "시금치나물", "계란찜", "배추김치"],
    ["잡곡밥", "소고기무국", "소불고기", "도라지무침", "두부조림", "깍두기"]
  ];
  var SIDE = [["우엉조림", "멸치볶음", "장조림"], ["어묵볶음", "감자조림", "도라지무침"], ["두부조림", "시금치나물", "배추김치"], ["장조림", "콩나물무침", "깍두기"]];
  var WINTER = [["사골곰탕"], ["팥죽"]];
  var SUB = [["누룽지", "두유", "김", "카스텔라"], ["누룽지", "두유", "멸치볶음", "바나나"], ["누룽지", "우유", "김", "떡"]];

  // 날짜 글자로 정해지는 0~1 값 (매번 같은 예시가 나와요)
  function rnd(s) {
    var x = 2166136261;
    for (var i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); }
    return ((x >>> 0) % 10000) / 10000;
  }
  function between(s, a, b) { return a + Math.floor(rnd(s) * (b - a + 1)); }

  function seed() {
    // 예시는 주소의 ?date= 와 상관없이 기준 오늘(체험 중이면 교육 기준일)로 넣어요
    var D = MealUI.date, today = D.ymd(TodayMeal.baseToday()), from = MealUI.fyStart(today);
    var menuTo = D.addDays(D.weekStart(today), 13), logTo = D.addDays(today, -1);
    var progs = MealUI.programs(), byKey = {};
    progs.forEach(function (p) { byKey[p.key] = p; });
    var stamp = MealStore.now();

    // 조리계획서
    var recipes = MealStore.data("recipes");
    RECIPES.forEach(function (r, i) {
      var id = "rcp-sample-" + i;
      recipes[id] = { id: id, name: r[0], key: MealStore.key(r[0]), ingredients: r[1].map(function (g) { return { name: g[0], amount: g[1], unit: g[2] }; }), steps: r[2], note: "", updatedAt: stamp };
    });

    // 식단 + 운영일지
    var menus = MealStore.data("menus"), logs = MealStore.data("logs");
    var names = ["김○○", "박○○", "하○○", "황○○", "백○○", "홍○○"];
    progs.forEach(function (p) {
      var k = p.key, n = 0;
      menus[k] = menus[k] || {};
      for (var d = from; d <= menuTo; d = D.addDays(d, 1)) {
        if (p.days.indexOf(D.dow(d)) < 0) continue;
        n++;
        var rec;
        if (k === "sidedish") rec = { items: SIDE[n % SIDE.length].slice(), kcal: null, winter: MealUI.inWinter(d) ? WINTER[n % 2].slice() : [] };
        else {
          var idx = Math.floor(D.diffDays(d, from) / 1) % LUNCH.length;
          rec = { items: LUNCH[idx].slice(), kcal: between(d, 620, 720), winter: [] };
        }
        rec.updatedAt = stamp;
        menus[k][d] = { lunch: rec };
        // 대체식: 다음 날이 대체식이 나가는 날(토요일·공휴일)이면 이날 나눠 드리는 대체식 식단도 적어요
        if (p.subDays && p.subDays.length && TodayMeal.mealType(k, D.addDays(d, 1)) === "sub") {
          menus[k][d].sub = { items: SUB[n % SUB.length].slice(), kcal: between(d + k + "sub", 420, 520), winter: [], updatedAt: stamp };
        }

        if (d > logTo) continue;
        // 식수는 예시 기관(경로식당 76명 · 도시락 18명 · 밑반찬 24명)에 맞춰요
        var log = null, base = d + k;
        if (k === "dining") log = { count: between(base, 68, 76), staffCook: "고○○, 송○○", staffServe: "자원봉사자 " + names[n % 6] + ", " + names[(n + 2) % 6] };
        else if (k === "paiddining") {
          var g = { "복지관 회원": between(base + "a", 180, 215), "유급방문": between(base + "b", 1, 5), "무급봉사자": between(base + "c", 1, 5), "직원(복지관)": between(base + "d", 6, 14) };
          log = { groups: g, count: Object.keys(g).reduce(function (s, x) { return s + g[x]; }, 0), staffCook: "고○○, 송○○, 정○○" };
        } else if (k === "sidedish") log = { count: between(base, 22, 24), volunteers: between(base + "v", 6, 12), staffCook: "고○○", staffServe: names.slice(0, 4).join(", ") + " 외", staffPack: "김○○, 박○○, 하○○" };
        else if (k === "lunchbox") log = { count: between(base, 17, 18), staffCook: "고○○, 송○○", staffServe: "배달 봉사자 " + names[n % 6] + " 외" };
        if (log) {
          log.savedAt = stamp;
          (logs[k] = logs[k] || {})[d] = log;
        }
      }
    });

    // 위생교육(매달 둘째 수요일) · 운영회의(매달 마지막 금요일) · 만족도 조사(5월, 10월)
    var events = MealStore.data("events");
    for (var m = MealUI.date.parse(from); MealUI.date.ymd(m) <= logTo; m.setMonth(m.getMonth() + 1)) {
      var first = MealUI.date.ymd(new Date(m.getFullYear(), m.getMonth(), 1));
      var wed = D.addDays(first, (2 - D.dow(first) + 7) % 7 + 7);
      if (wed <= logTo) events.push({ id: "evt-h-" + wed, kind: "hygiene", date: wed, title: "조리실 위생교육", people: 4, score: null, summary: "손 씻기, 교차오염 예방, 보존식 채취 방법" });
      var last = MealUI.date.ymd(new Date(m.getFullYear(), m.getMonth() + 1, 0));
      var fri = D.addDays(last, -((D.dow(last) - 4 + 7) % 7));
      if (fri <= logTo) events.push({ id: "evt-m-" + fri, kind: "meeting", date: fri, title: "급식 운영회의", people: 5, score: null, summary: "다음 달 식단 검토, 대체식 미수령 어르신 확인" });
    }
    [[from.slice(0, 4) + "-05-20", "상반기 만족도·기호도 조사", 55, 92], [from.slice(0, 4) + "-10-14", "하반기 만족도·기호도 조사", 54, 94]].forEach(function (s) {
      if (s[0] >= from && s[0] <= logTo) events.push({ id: "evt-s-" + s[0], kind: "survey", date: s[0], title: s[1], people: s[2], score: s[3], summary: "만족 " + s[3] + "%, 선호 메뉴: 소불고기·잡채" });
    });

    // 교육 이수
    var year = today.slice(0, 4);
    MealStore.data("education")[year] = {
      "김○○": { A: { date: year + "-03-12", hours: 6, place: "○○영양사협회" }, B: { date: year + "-04-08", hours: 3, place: "○○외식업협회" } },
      "고○○": { A: { date: "", hours: "", place: "" }, B: { date: year + "-04-08", hours: 3, place: "○○외식업협회" } },
      "송○○": { A: { date: "", hours: "", place: "" }, B: { date: year + "-05-13", hours: 3, place: "○○외식업협회" } }
    };

    // 지난 검수 기록: 날짜를 적었던 품목은 다음 검수에서 강조돼요
    var y1 = D.addDays(today, -2), y2 = D.addDays(today, -1);
    var insp = [
      { date: y1, vendor: "○○식자재", items: [
        { name: "두부", spec: "1kg", qty: 8, unit: "모", origin: "외국산(대두)", mfgDate: y1, expDate: D.addDays(y1, 10), temp: "4℃", status: "ok", note: "" },
        { name: "우유", spec: "200ml", qty: 40, unit: "개", origin: "국내산", mfgDate: "", expDate: D.addDays(y1, 9), temp: "3℃", status: "ok", note: "" },
        { name: "돼지고기(앞다리)", spec: "kg", qty: 15, unit: "kg", origin: "국내산", mfgDate: "", expDate: "", temp: "2℃", status: "ok", note: "" },
        { name: "양파", spec: "망", qty: 2, unit: "망", origin: "국내산", mfgDate: "", expDate: "", temp: "", status: "ok", note: "" }
      ] },
      { date: y2, vendor: "△△푸드", items: [
        { name: "사각어묵", spec: "1kg", qty: 4, unit: "봉", origin: "국내산", mfgDate: D.addDays(y2, -3), expDate: D.addDays(y2, 20), temp: "5℃", status: "ok", note: "" },
        { name: "계란", spec: "30구", qty: 6, unit: "판", origin: "국내산", mfgDate: "", expDate: D.addDays(y2, 25), temp: "", status: "ok", note: "" },
        { name: "콩나물", spec: "4kg", qty: 2, unit: "봉", origin: "국내산", mfgDate: "", expDate: "", temp: "", status: "warn", note: "일부 무름 — 교환 요청" }
      ] }
    ];
    var chain = Promise.resolve();
    insp.forEach(function (r) { chain = chain.then(function () { return MealStore.putInspection({ date: r.date, program: "dining", vendor: r.vendor, fileName: "", items: r.items }); }); });

    return chain.then(function () {
      return Promise.all(["recipes", "menus", "logs", "events", "education"].map(function (d) { return MealStore.save(d); }));
    }).then(function () { return MealStore.markSeeded(); });
  }

  global.MealSample = { seed: seed };
})(window);
