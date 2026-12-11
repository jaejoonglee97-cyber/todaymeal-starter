/* meal/forms-menu.js — 식단 인쇄 양식 4가지 (주간 식단표 · 주방 식단 게시용 · 조리계획서 · 보존식 라벨)
 *
 * 기관 엑셀 서식(주간식단표·주방식단·조리계획서·보존식 시트)의 행·열 구조를 그대로 옮겼어요.
 * 인쇄 화면(print.html)과 식단 작성 화면(meals.html)이 이 파일을 불러요.
 * 켜 둔 사업만 나오고, 식단이 비어 있어도 빈 칸으로 그려요 (오류 없이).
 *
 * 식단 화면도 함께 쓰는 작은 도구 (MealMenu)
 *   MealMenu.perOne({ amount: 70, unit: "g" })        → "70g"
 *   MealMenu.total({ amount: 70, unit: "g" }, 120)    → "8.4kg"   (g·ml 은 1,000 이 넘으면 kg·L)
 *   MealMenu.steps("씻어요.\n끓여요.")                 → ["씻어요.", "끓여요."]
 *   MealMenu.dayItems(rec)                            → [{ name, winter }]  (동절기 특식까지)
 */
(function (global) {
  "use strict";

  var h = function (s) { return MealUI.h(s); };
  // 빈 칸도 한 줄 높이를 지켜요 (빈 줄이 납작해지지 않게)
  var cell = function (s) { var v = h(s); return v === "" ? "&nbsp;" : v; };
  var D = function () { return MealUI.date; };

  /* ───────── 양 글자 ───────── */
  function fmt(n, digits) {
    var f = Math.pow(10, digits), v = Math.round(n * f) / f;
    return v.toLocaleString("ko-KR", { maximumFractionDigits: digits });
  }
  function hasAmount(g) { return g && g.amount !== "" && g.amount !== null && g.amount !== undefined && isFinite(Number(g.amount)); }
  // 1인량: 70g, 0.5개
  function perOne(g) { return hasAmount(g) ? fmt(Number(g.amount), 2) + (g.unit || "") : ""; }
  // 총량 = 1인량 × 인원. g·ml 은 1,000 이 넘으면 kg·L 로 바꾸고 알맞게 반올림해요.
  function total(g, people) {
    var n = Number(people) || 0;
    if (!hasAmount(g) || n <= 0) return "";
    var v = Number(g.amount) * n, unit = g.unit || "";
    if (unit === "g" && v >= 1000) { v = v / 1000; unit = "kg"; }
    else if (unit === "ml" && v >= 1000) { v = v / 1000; unit = "L"; }
    var digits = unit === "kg" || unit === "L" ? (v >= 100 ? 0 : v >= 10 ? 1 : 2) : (v >= 10 ? 0 : 1);
    return fmt(v, digits) + unit;
  }
  // 조리방법: 한 줄에 한 단계 (앞에 붙은 "1." 같은 번호는 빼요)
  function steps(text) {
    return String(text || "").split(/\r?\n+/).map(function (s) { return s.replace(/^\s*\d+\s*[.)]\s*/, "").trim(); }).filter(Boolean);
  }
  // 그날 메뉴 + 동절기 특식 → [{ name, winter }]
  function dayItems(rec) {
    var out = [];
    ((rec && rec.items) || []).forEach(function (x) { var s = String(x || "").trim(); if (s) out.push({ name: s, winter: false }); });
    ((rec && rec.winter) || []).forEach(function (x) { var s = String(x || "").trim(); if (s) out.push({ name: s, winter: true }); });
    return out;
  }

  /* ───────── 읽기 (저장소를 아직 못 읽었어도 빈 칸으로) ───────── */
  function menu(program, date, meal) { try { return MealStore.getMenu(program, date, meal); } catch (e) { return null; } }
  function plan(program, date) { try { return MealStore.getPlan(program, date); } catch (e) { return null; } }
  function recipe(name) { try { return MealStore.findRecipe(name); } catch (e) { return null; } }
  function itemsOf(rec) { return ((rec && rec.items) || []).map(function (x) { return String(x || "").trim(); }); }
  function winterOf(rec) { return ((rec && rec.winter) || []).map(function (x) { return String(x || "").trim(); }).filter(Boolean); }
  function lastFilled(list) { var n = list.length; while (n && !list[n - 1]) n--; return n; }

  /* ───────── ctx 고르기 ───────── */
  function onKeys() { return MealUI.programs().map(function (p) { return p.key; }); }
  // 여러 사업: 켜 둔 사업만, 비었으면 켜 둔 사업 모두
  function pickPrograms(v) {
    var on = onKeys(), want = Array.isArray(v) ? v : String(v || "").split(",");
    var out = [];
    want.forEach(function (k) { k = String(k || "").trim(); if (k && on.indexOf(k) >= 0 && out.indexOf(k) < 0) out.push(k); });
    return out.length ? out : on;
  }
  function pickProgram(v) { var on = onKeys(); return on.indexOf(v) >= 0 ? v : (on[0] || ""); }
  function pickWeek(ctx) {
    var d = D(), w = ctx && ctx.week, base = d.isDate(w) ? w : (ctx && d.isDate(ctx.date) ? ctx.date : MealUI.today());
    return d.weekStart(base);
  }
  function pickMeal(ctx) {
    var list = MealUI.meals(ctx && ctx.program), want = ctx && ctx.meal;
    for (var i = 0; i < list.length; i++) if (list[i][0] === want) return list[i];
    for (i = 0; i < list.length; i++) if (list[i][0] === "lunch") return list[i];
    return list[0];
  }
  function daysOf(key) { var p = MealUI.program(key); return p ? p.days : [0, 1, 2, 3, 4]; }
  // 고른 사업들의 운영 요일을 합친 날짜 (없으면 월~금)
  function unionDates(week, keys) {
    var set = [];
    keys.forEach(function (k) { daysOf(k).forEach(function (i) { if (set.indexOf(Number(i)) < 0) set.push(Number(i)); }); });
    set.sort(function (a, b) { return a - b; });
    return D().weekDates(week, set.length ? set : [0, 1, 2, 3, 4]);
  }
  function rangeText(dates) {
    if (!dates.length) return "";
    return dates.length === 1 ? D().md(dates[0]) : D().md(dates[0]) + " – " + D().md(dates[dates.length - 1]);
  }
  function emptyPage(title, msg) {
    return "<h1 class='form-title is-big'>" + h(title) + "</h1><p class='form-sub'>" + h(msg) + "</p>";
  }
  // 표가 남은 종이를 채우게 해요 (배치만)
  var FILL = " style='height:100%'";

  /* ═════════ 1. 주간 식단표 (A4 세로) ═════════ */
  MealForms.register({
    key: "weekly-menu",
    name: "주간 식단표",
    group: "식단",
    orientation: "portrait",
    params: ["programs", "week"],
    desc: "첫 사업의 끼니별 메뉴·열량과, 함께 고른 다른 사업의 줄을 한 장에 뽑아요.",
    pages: function (ctx) {
      var keys = pickPrograms(ctx && ctx.programs);
      if (!keys.length) return [emptyPage("주간 식단표", "운영하는 사업이 없어요. 기관 설정에서 사업을 켜 주세요.")];
      var week = pickWeek(ctx), dates = unionDates(week, keys), first = keys[0], rest = keys.slice(1);
      var slots = MealUI.slots(), meals = MealUI.meals(first), body = "";

      // 첫 사업: 끼니마다 메뉴 줄 + 열량 줄
      meals.forEach(function (m) {
        var recs = dates.map(function (d) { return menu(first, d, m[0]); });
        var n = slots;
        recs.forEach(function (r) { n = Math.max(n, lastFilled(itemsOf(r))); });
        for (var i = 0; i < n; i++) {
          body += "<tr>" + (i === 0 ? "<th rowspan='" + n + "' class='t-17'>" + h(m[1]) + "</th>" : "") +
            recs.map(function (r) { return "<td class='t-15'>" + cell(itemsOf(r)[i]) + "</td>"; }).join("") + "</tr>";
        }
        body += "<tr><th class='t-15'>열량</th>" + recs.map(function (r) {
          return "<td>" + (r && Number(r.kcal) > 0 ? h(MealUI.num(r.kcal) + "kcal") : "") + "</td>";
        }).join("") + "</tr>";
        if (recs.some(function (r) { return winterOf(r).length; })) {
          body += "<tr><th class='t-15'>동절기 특식</th>" + recs.map(function (r) { return "<td class='pre'>" + h(winterOf(r).join("\n")) + "</td>"; }).join("") + "</tr>";
        }
      });

      // 다른 사업: 사업 이름 줄에 그날 메뉴를 줄바꿈으로
      rest.forEach(function (k) {
        body += "<tr><th class='t-15'>" + h(MealUI.programName(k)) + "</th>" + dates.map(function (d) {
          var withMeal = meals.filter(function (m) { return dayItems(menu(k, d, m[0])).length; });
          var lines = [];
          withMeal.forEach(function (m) {
            var items = dayItems(menu(k, d, m[0])).map(function (x) { return x.name + (x.winter ? " (동절기)" : ""); });
            lines.push((withMeal.length > 1 ? m[1] + ": " : "") + items.join("\n"));
          });
          return "<td class='pre'>" + cell(lines.join("\n")) + "</td>";
        }).join("") + "</tr>";
      });

      var widths = [10.8].concat(dates.map(function () { return 29.8; }));
      var head = "<tr><th class='t-15'>구분</th>" + dates.map(function (d) {
        return "<th class='t-15'>" + h(D().slash(d) + "(" + D().weekday(d) + ")") + "</th>";
      }).join("") + "</tr>";
      var dietitian = MealUI.setting("meals.dietitian") || "", note = MealUI.setting("meals.originNote") || "";

      return ["<h1 class='form-title is-big'>주간 식단표</h1>" +
        "<div class='form-head'><div>" +
          "<p class='form-sub bold'>▶ 날짜: " + h(rangeText(dates)) + "</p>" +
          "<p class='form-sub bold'>▶ 영양사: " + h(dietitian) + "</p>" +
        "</div><p class='form-sub'>" + h(MealUI.orgName()) + "</p></div>" +
        "<div class='fill'><table class='ft'" + FILL + ">" + MealForms.cols(widths) + "<thead>" + head + "</thead><tbody>" + body + "</tbody></table></div>" +
        (note ? "<p class='form-note'>" + h(note) + "</p>" : "")];
    }
  });

  /* ═════════ 2. 주방 식단 게시용 (A4 가로, 큰 글씨) ═════════ */
  MealForms.register({
    key: "kitchen-menu",
    name: "주방 식단 게시용",
    group: "식단",
    orientation: "landscape",
    params: ["program", "week", "meal"],
    desc: "주방 벽에 붙일 한 주 식단을 큰 글씨로 뽑아요.",
    pages: function (ctx) {
      var key = pickProgram(ctx && ctx.program);
      if (!key) return [emptyPage("<주간 식단표>", "운영하는 사업이 없어요. 기관 설정에서 사업을 켜 주세요.")];
      var week = pickWeek(ctx), meal = pickMeal(ctx), dates = D().weekDates(week, daysOf(key));
      var recs = dates.map(function (d) { return menu(key, d, meal[0]); });
      var n = MealUI.slots();
      recs.forEach(function (r) { n = Math.max(n, lastFilled(itemsOf(r))); });
      var big = dates.length > 5 || n > 7 ? "t-24" : "t-27";

      var head = "<tr><th class='t-24'>구분</th>" + dates.map(function (d) {
        return "<th class='t-27'>" + h(D().md(d)) + "<br><span class='t-17'>(" + h(D().weekday(d)) + ")</span></th>";
      }).join("") + "</tr>";
      var body = "";
      for (var i = 0; i < n; i++) {
        body += "<tr>" + (i === 0 ? "<th rowspan='" + n + "' class='vertical t-34'>" + h(meal[1]) + "</th>" : "") +
          recs.map(function (r) { return "<td class='" + big + " bold'>" + cell(itemsOf(r)[i]) + "</td>"; }).join("") + "</tr>";
      }
      if (recs.some(function (r) { return winterOf(r).length; })) {
        body += "<tr><th class='t-17'>동절기</th>" + recs.map(function (r) { return "<td class='t-24 bold pre'>" + h(winterOf(r).join("\n")) + "</td>"; }).join("") + "</tr>";
      }
      var widths = [12].concat(dates.map(function () { return 30; }));
      return ["<h1 class='form-title is-big'>&lt;주간 식단표&gt;</h1>" +
        "<div class='form-head'><p class='form-sub bold'>" + h(MealUI.programName(key) + " · " + meal[1]) + "</p><p class='form-sub'>" + h(rangeText(dates)) + "</p></div>" +
        "<div class='fill'><table class='ft'" + FILL + ">" + MealForms.cols(widths) + "<thead>" + head + "</thead><tbody>" + body + "</tbody></table></div>"];
    }
  });

  /* ═════════ 3. 조리계획서 (A4 세로, 운영일마다 한 장) ═════════ */
  var PLAN_ROWS = 8;   // 한 장에 넣는 메뉴 수 (넘치면 다음 장)
  MealForms.register({
    key: "cooking-plan",
    name: "조리계획서",
    group: "식단",
    orientation: "portrait",
    params: ["program", "week"],
    desc: "운영일마다 메뉴별 재료·1인량(총량)·조리 방법을 한 장씩 뽑아요.",
    pages: function (ctx) {
      var key = pickProgram(ctx && ctx.program);
      if (!key) return [emptyPage("조리계획서", "운영하는 사업이 없어요. 기관 설정에서 사업을 켜 주세요.")];
      var p = MealUI.program(key), week = pickWeek(ctx), dates = D().weekDates(week, daysOf(key)), meals = MealUI.meals(key);
      var pages = [];

      dates.forEach(function (d) {
        var groups = meals.map(function (m) { return { meal: m, items: dayItems(menu(key, d, m[0])) }; })
          .filter(function (g) { return g.items.length; });
        if (!groups.length) return;
        var pl = plan(key, d), people = pl && Number(pl.servings) > 0 ? Number(pl.servings) : (p ? p.capacity : 0);
        var rows = [];
        groups.forEach(function (g) {
          if (meals.length > 1) rows.push("<tr><th colspan='3' class='t-15'>" + h(g.meal[1]) + "</th></tr>");
          g.items.forEach(function (it) { rows.push(itemRow(it, people)); });
        });
        var top = "<h1 class='form-title is-big'>조리계획서</h1>" +
          "<table class='ft'>" + MealForms.cols([10, 34, 9, 16, 12, 19]) + "<tr>" +
            "<th>날짜</th><td class='t-15 bold'>" + h(D().full(d)) + "</td>" +
            "<th>사업</th><td class='t-15'>" + h(MealUI.programName(key)) + "</td>" +
            "<th>계획 인원</th><td class='t-24 bold'>" + h("총 " + MealUI.num(people) + "명") + "</td></tr></table>";
        var head = "<thead><tr><th class='t-15'>식단명</th><th class='t-15'>재료 및 1인량(총량)</th><th class='t-15'>조리 방법</th></tr></thead>";
        MealForms.chunk(rows, PLAN_ROWS).forEach(function (part) {
          pages.push(top + "<table class='ft'>" + MealForms.cols([42.4, 100, 140]) + head + "<tbody>" + part.join("") + "</tbody></table>");
        });
      });

      if (!pages.length) pages.push(emptyPage("조리계획서", MealUI.programName(key) + " " + rangeText(dates) + " 식단이 아직 없어요. 식단 작성 화면에서 먼저 식단을 적어 주세요."));
      return pages;

      function itemRow(it, people) {
        var name = "<td class='t-17 bold'>" + h(it.name) + (it.winter ? "<br><span class='t-12'>(동절기)</span>" : "") + "</td>";
        var r = recipe(it.name);
        if (!r) return "<tr>" + name + "<td colspan='2' class='muted-cell'>조리계획서 없음</td></tr>";
        var ing = (r.ingredients || []).map(function (g) {
          var t = total(g, people);
          return h(g.name) + " " + h(perOne(g)) + (t ? " (" + h(t) + ")" : "");
        }).join("<br>");
        var st = steps(r.steps).map(function (s, i) { return (i + 1) + ". " + h(s); }).join("<br>");
        if (r.note) st += (st ? "<br>" : "") + "※ " + h(r.note);
        return "<tr>" + name + "<td class='left top'>" + ing + "</td><td class='left top'>" + st + "</td></tr>";
      }
    }
  });

  /* ═════════ 4. 보존식 라벨 (A4 가로, 한 장에 사업 2줄) ═════════ */
  var LABELS_PER_ROW = 5;
  MealForms.register({
    key: "sample-label",
    name: "보존식 라벨",
    group: "식단",
    orientation: "landscape",
    params: ["programs", "week", "meal"],
    desc: "운영일마다 보존식 용기에 붙일 라벨(채취자·폐기일)을 사업별로 뽑아요.",
    pages: function (ctx) {
      var keys = pickPrograms(ctx && ctx.programs);
      if (!keys.length) return [emptyPage("보존식 라벨", "운영하는 사업이 없어요. 기관 설정에서 사업을 켜 주세요.")];
      var week = pickWeek(ctx), meal = pickMeal(ctx), slots = MealUI.slots();
      var collector = MealUI.setting("meals.collector") || "", dispose = MealUI.disposeDays();
      var widths = [];
      for (var i = 0; i < LABELS_PER_ROW; i++) widths.push(4.1, 20);
      var cols = MealForms.cols(widths);

      // 사업마다 라벨 줄(5장씩) 묶음
      var bands = keys.map(function (k) {
        var dates = D().weekDates(week, daysOf(k));
        return { key: k, rows: MealForms.chunk(dates, LABELS_PER_ROW) };
      });

      function labelTable(key, dates) {
        var recs = dates.map(function (d) { return menu(key, d, meal[0]); });
        var lists = recs.map(function (r) { return itemsOf(r).filter(Boolean).concat(winterOf(r)); });
        // 메뉴가 칸보다 많은 날도 빠짐없이 적어요
        var rows = slots;
        lists.forEach(function (l) { rows = Math.max(rows, l.length); });
        var blank = LABELS_PER_ROW - dates.length;
        var gap = blank > 0 ? "<td colspan='" + blank * 2 + "' rowspan='" + (rows + 3) + "' class='no-border'></td>" : "";
        var html = "<tr>" + dates.map(function (d) {
          return "<th rowspan='" + (rows + 1) + "' class='vertical t-17'>" + h(meal[1]) + "</th><td class='t-17 bold'>" + h(D().md(d)) + "</td>";
        }).join("") + gap + "</tr>";
        for (var s = 0; s < rows; s++) {
          html += "<tr>" + lists.map(function (list) { return "<td class='t-15'>" + cell(list[s]) + "</td>"; }).join("") + "</tr>";
        }
        html += "<tr>" + dates.map(function () { return "<td class='t-12'>채취</td><td class='t-15'>" + h(collector) + "</td>"; }).join("") + "</tr>";
        html += "<tr>" + dates.map(function (d) {
          return "<td class='t-12 red'>폐기</td><td class='t-15 red'>" + h(D().md(D().addDays(d, dispose))) + "</td>";
        }).join("") + "</tr>";
        return "<table class='ft'" + FILL + ">" + cols + "<tbody>" + html + "</tbody></table>";
      }

      // 한 장에 라벨 줄 2개까지 (사업 2개, 또는 운영일이 많은 사업 1개)
      var pages = [], cur = [], used = 0;
      bands.forEach(function (b) {
        var need = Math.max(1, b.rows.length);
        if (used && used + need > 2) { pages.push(cur); cur = []; used = 0; }
        cur.push(b); used += need;
      });
      if (cur.length) pages.push(cur);

      return pages.map(function (list) {
        return list.map(function (b) {
          var caption = "<p class='form-sub bold'>" + h(MealUI.programName(b.key) + " · " + meal[1] + " 보존식") + "</p>";
          var tables = b.rows.length ? b.rows.map(function (dates) {
            return "<div style='flex:1 1 0;min-height:0'>" + labelTable(b.key, dates) + "</div>";
          }).join("") : "<p class='form-sub'>이번 주 운영일이 없어요.</p>";
          return "<div style='display:flex;flex-direction:column;gap:2mm;flex:" + Math.max(1, b.rows.length) + " 1 0;min-height:0'>" + caption + tables + "</div>";
        }).join("");
      });
    }
  });

  global.MealMenu = { perOne: perOne, total: total, steps: steps, dayItems: dayItems };
})(window);
