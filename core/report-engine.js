/* report-engine.js — 양식 정의(form)와 자료(rows)로 엑셀 시트와 화면 미리 보기를 함께 만듭니다.
 *
 * 기관마다 다른 엑셀 양식은 코드를 고치지 않고 orgs/<기관>.js 의 양식 정의만 바꿔서 맞춥니다.
 *
 * 양식 정의 예:
 *   {
 *     name: "구청 보고양식",                 // 화면 탭 이름
 *     sheet: "구청보고",                     // 엑셀 시트 이름
 *     file: "{기관명}_구청보고_{기간}",       // 따로 받을 때 파일 이름
 *     source: "payments",                    // 쓸 자료 (화면 모듈이 정함)
 *     title: "{연도}년 {분기}분기 지출 내역",
 *     info: ["기관명: {기관명}", "기간: {기간}"],   // 제목 아래 줄들
 *     sign: ["담당", "팀장", "관장"],          // 결재란 (오른쪽 위). 없으면 생략
 *     columns: [
 *       { header: "번호", type: "no", width: 6 },
 *       { header: "지급일", field: "paidDate", width: 14 },
 *       { header: "지급 금액", field: "paidAmount", type: "won", sum: true },
 *       { header: "집행률", type: "pct", value: function (row) {...}, total: function (sums) {...} }
 *     ],
 *     groupBy: "programName", subtotal: "{값} 소계",   // 묶어서 소계 (생략 가능)
 *     total: "합계",                         // 맨 아래 합계 줄 이름 (false 면 없음)
 *     footer: ["위와 같이 보고합니다.", "{작성일}"]  // 표 아래 줄들
 *   }
 *
 * 열 정의:
 *   field: 자료의 항목 이름, 또는 value: function(row, ctx) 로 직접 계산
 *   type:  "text"(기본) | "won"(원, 천 단위 쉼표) | "num" | "pct"(소수 1자리 %) | "no"(일련번호)
 *   sum:   true 면 소계·합계 줄에서 더함
 *   total: function(sums) 소계·합계 줄 값을 직접 계산 (sums 는 field 이름별 합)
 */
(function (global) {
  "use strict";

  var fill = function (t, vars) { return global.TodayMeal ? global.TodayMeal.fill(t, vars) : String(t); };
  var isNumType = function (t) { return t === "won" || t === "num" || t === "pct" || t === "no"; };

  function cellValue(col, row, ctx, index) {
    if (col.type === "no") return index + 1;
    if (typeof col.value === "function") return col.value(row, ctx);
    var v = col.field ? row[col.field] : "";
    return v === null || v === undefined ? "" : v;
  }

  function sumRows(cols, list, ctx) {
    var sums = {};
    cols.forEach(function (c) {
      if (c.sum && c.field) sums[c.field] = list.reduce(function (s, r) { return s + (Number(r[c.field]) || 0); }, 0);
    });
    return sums;
  }

  function aggregateCells(cols, label, sums) {
    // 첫 번째 합계 칸 앞까지는 이름 칸으로 합침
    var firstNum = cols.findIndex(function (c) { return c.sum || typeof c.total === "function"; });
    if (firstNum < 1) firstNum = 1;
    return {
      span: firstNum,
      cells: cols.map(function (c, i) {
        if (i === 0) return label;
        if (i < firstNum) return "";
        if (typeof c.total === "function") return c.total(sums);
        if (c.sum && c.field) return sums[c.field];
        return "";
      })
    };
  }

  function groupRows(form, rows, ctx) {
    if (!form.groupBy) return [{ key: null, rows: rows }];
    var order = (ctx.groupOrder && ctx.groupOrder[form.groupBy]) || [];
    var groups = [], byKey = {};
    rows.forEach(function (r) {
      var k = r[form.groupBy];
      if (!byKey[k]) { byKey[k] = { key: k, rows: [] }; groups.push(byKey[k]); }
      byKey[k].rows.push(r);
    });
    if (order.length) {
      groups.sort(function (a, b) {
        var ia = order.indexOf(a.key), ib = order.indexOf(b.key);
        return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
      });
    }
    return groups;
  }

  /* 결과:
   *   sheet: XlsxLite 에 넘길 시트
   *   view:  화면 표 { title, info[], headers[], body[{kind, cells[{v, type}], row}], footer[] }
   */
  function build(form, rows, ctx) {
    ctx = ctx || {};
    var vars = ctx.vars || {};
    var cols = form.columns || [];
    var n = Math.max(cols.length, 1);
    var last = XlsxLite.colName(n - 1);
    var out = [], merges = [], heights = {};
    var view = { title: fill(form.title || form.name || "", vars), info: [], headers: [], body: [], footer: [] };

    var addRow = function (cells) { out.push(cells); return out.length; }; // 1부터 센 줄 번호
    var mergeAcross = function (r, from, to) { if (to > from) merges.push(XlsxLite.colName(from) + r + ":" + XlsxLite.colName(to) + r); };

    // 결재란 (오른쪽 위)
    if (form.sign && form.sign.length) {
      var k = form.sign.length, start = Math.max(0, n - k);
      var lab = [], box = [];
      for (var i = 0; i < n; i++) { lab.push(""); box.push(""); }
      form.sign.forEach(function (s, j) { lab[start + j] = { v: s, s: "sign" }; box[start + j] = { v: "", s: "sign" }; });
      addRow(lab);
      heights[addRow(box) - 1] = 42;
      addRow([]);
      view.sign = form.sign.slice();
    }

    // 제목·안내 줄
    var r = addRow([{ v: view.title, s: "title" }]);
    mergeAcross(r, 0, n - 1);
    heights[r - 1] = 30;
    (form.info || []).forEach(function (t) {
      var line = fill(t, vars);
      view.info.push(line);
      mergeAcross(addRow([line]), 0, n - 1);
    });
    addRow([]);

    // 열 이름
    view.headers = cols.map(function (c) { return { v: c.header, type: c.type || "text" }; });
    heights[addRow(cols.map(function (c) { return { v: c.header, s: "head" }; })) - 1] = 30;

    var styleFor = function (c, agg) {
      if (c.type === "pct") return agg ? "pct-total" : "pct";
      return agg ? "total" : "cell";
    };
    var pushAgg = function (label, list, kind) {
      var sums = sumRows(cols, list, ctx);
      var a = aggregateCells(cols, label, sums);
      var rr = addRow(a.cells.map(function (v, i) { return { v: v, s: styleFor(cols[i], true) }; }));
      mergeAcross(rr, 0, a.span - 1);
      view.body.push({ kind: kind, span: a.span, cells: a.cells.map(function (v, i) { return { v: v, type: cols[i].type || "text" }; }) });
    };

    // 자료 줄 (+ 소계)
    var no = 0;
    groupRows(form, rows, ctx).forEach(function (g) {
      g.rows.forEach(function (row) {
        var cells = cols.map(function (c) { return cellValue(c, row, ctx, no); });
        no++;
        addRow(cells.map(function (v, i) { return { v: v, s: styleFor(cols[i], false) }; }));
        view.body.push({ kind: "data", row: row, cells: cells.map(function (v, i) { return { v: v, type: cols[i].type || "text" }; }) });
      });
      if (form.groupBy && g.rows.length) pushAgg(fill(form.subtotal || "{값} 소계", { "값": g.key }), g.rows, "subtotal");
    });
    if (form.total !== false && rows.length) pushAgg(form.total || "합계", rows, "total");

    // 아래 줄들
    if (form.footer && form.footer.length) {
      addRow([]);
      form.footer.forEach(function (t) {
        var line = fill(t, vars);
        view.footer.push(line);
        mergeAcross(addRow([line]), 0, n - 1);
      });
    }

    return {
      view: view,
      sheet: {
        name: fill(form.sheet || form.name || "Sheet", vars),
        rows: out,
        cols: cols.map(function (c) { return c.width || (isNumType(c.type) ? 14 : 16); }),
        merges: merges,
        heights: heights
      }
    };
  }

  global.ReportEngine = { build: build, isNumType: isNumType };
})(window);
