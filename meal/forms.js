/* meal/forms.js — 인쇄 양식 목록 (MealForms)
 *
 * 각 화면 담당은 meal/forms-<이름>.js 에서 자기 양식을 등록하고, 인쇄 화면(print.html)은 등록된 양식을 모두 보여 줘요.
 *
 *   MealForms.register({
 *     key: "weekly-menu",            // 양식 약속어 (영문 kebab-case)
 *     name: "주간 식단표",
 *     group: "식단",                  // 인쇄 화면에서 묶어 보일 이름: 식단 · 입고 · 운영일지
 *     orientation: "portrait",       // "portrait" A4 세로 | "landscape" A4 가로
 *     params: ["programs", "week"],  // 인쇄 화면이 보여 줄 고르기 칸 (아래 ctx 참고)
 *     desc: "한 주 식단을 기관 서식대로 뽑아요.",
 *     pages: function (ctx) { return ["<h1 class='form-title'>…</h1><table class='ft'>…</table>", …]; }
 *       // 종이 한 장마다 HTML 한 덩어리. Promise 를 돌려줘도 돼요 (사진처럼 늦게 읽는 경우).
 *       // 종이 방향을 장마다 바꾸려면 { html, orientation } 을 돌려줘요.
 *   });
 *
 * ctx (인쇄 화면이 채워 줘요. params 에 적은 것만 의미가 있어요)
 *   program  : "dining"                 하나 고르는 사업          ← params "program"
 *   programs : ["dining", "sidedish"]   여러 개 고르는 사업       ← params "programs"
 *   week     : "2026-10-12"             그 주 월요일              ← params "week"
 *   date     : "2026-10-15"             하루                      ← params "date"
 *   from, to : "2026-10-01", "2026-10-15" 기간                    ← params "range"
 *   meal     : "lunch"                  끼니                      ← params "meal"
 *
 *   MealForms.render("weekly-menu", ctx).then(function (html) { box.innerHTML = html; });  // .sheet 들
 */
(function (global) {
  "use strict";

  var defs = [];
  var h = function (s) { return global.MealUI ? MealUI.h(s) : String(s); };

  function sheet(html, orientation, pageNo) {
    return "<section class='sheet" + (orientation === "landscape" ? " is-landscape" : "") + "'><div class='sheet-body'>" + html + "</div>" +
      (pageNo ? "<span class='sheet-page-no'>" + h(pageNo) + "</span>" : "") + "</section>";
  }

  var api = {
    register: function (def) {
      if (!def || !def.key || !def.name || typeof def.pages !== "function") throw new Error("양식에는 key, name, pages 가 꼭 있어야 해요.");
      defs = defs.filter(function (d) { return d.key !== def.key; });
      defs.push(def);
    },
    list: function () { return defs.slice(); },
    get: function (key) { return defs.filter(function (d) { return d.key === key; })[0] || null; },
    sheet: sheet,
    // 양식 하나를 종이(.sheet) HTML 로 → Promise<string>
    render: function (key, ctx) {
      var def = api.get(key);
      if (!def) return Promise.reject(new Error("없는 양식이에요: " + key));
      // 양식이 바로 오류를 내도(throw) Promise 거절로 바꿔서, 다른 양식은 계속 그려지게 해요
      return new Promise(function (res) { res(def.pages(ctx || {})); }).then(function (pages) {
        var list = pages || [];
        return list.map(function (p, i) {
          var html = typeof p === "string" ? p : p.html, ori = typeof p === "string" ? def.orientation : p.orientation || def.orientation;
          return sheet(html, ori, list.length > 1 ? (i + 1) + " / " + list.length : "");
        }).join("");
      });
    },
    // 엑셀 열 너비(글자 수) → <colgroup> (비율로 바꿔서 종이 폭에 맞춰요)
    cols: function (widths) {
      var px = widths.map(function (w) { return Math.max(1, Number(w) || 8.43) * 7 + 5; });
      var sum = px.reduce(function (a, b) { return a + b; }, 0);
      return "<colgroup>" + px.map(function (p) { return "<col style='width:" + (p / sum * 100).toFixed(3) + "%'>"; }).join("") + "</colgroup>";
    },
    // 결재란: 칸 이름은 기관 설정 → 운영일지 → 결재란 팀 (없으면 담당·팀장·관장)
    signBox: function (steps) {
      var s = steps || (global.MealUI ? MealUI.signSteps() : ["담당", "팀장", "관장"]);
      return "<table class='sign-box'><tr><th class='sign-head' rowspan='2'>결재</th>" +
        s.map(function (t) { return "<th>" + h(t) + "</th>"; }).join("") + "</tr><tr>" +
        s.map(function () { return "<td></td>"; }).join("") + "</tr></table>";
    },
    // 한 장에 n 개씩 나누기
    chunk: function (list, n) {
      var out = [];
      for (var i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
      return out;
    }
  };

  global.MealForms = api;
})(window);
