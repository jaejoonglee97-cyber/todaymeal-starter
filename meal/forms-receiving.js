/* meal/forms-receiving.js — 입고 인쇄 양식 2가지 (입고·검수 화면 담당)
 *
 *   receiving-photos  입고 물품 사진   A4 세로, 한 장에 6장(2열 × 3행). 사진이 많으면 쪽이 저절로 늘어나요 (6장마다 1쪽).
 *   inspection-sheet  식재료 검수 기록  A4 세로, 그날 검수를 모두. 한 장에 약 25줄씩 나눠요.
 *                     업체 검수서 양식으로 읽은 검수(예: 아워홈)는 그 업체 검수서 모양 그대로 뽑아요 (meal/vendor-formats.js).
 *
 * 인쇄 화면(print.html)이 MealForms.render(key, ctx) 로 불러요. 끈 사업의 기록은 나오지 않아요.
 */
(function (global) {
  "use strict";

  var U = global.MealUI, S = global.MealStore, F = global.MealForms;
  var h = U.h, D = U.date;
  var PER_PAGE = 6;          // A4 6분할
  var ROWS_PER_PAGE = 25;    // 검수 기록 한 장에 들어가는 품목 줄 (긴 글은 1줄보다 무겁게 세요)
  var PAGE_UNITS = 31;       // 머리 아래 쓸 수 있는 높이 (품목 줄 1개 = 1)
  var SECTION_UNITS = 4;     // 검수 1건의 제목·표 머리·검수자 줄
  var STATUS_TEXT = { ok: "적합", warn: "확인 필요", bad: "부적합", danger: "부적합", fail: "부적합" };

  function onPrograms() {
    var map = {};
    U.programs().forEach(function (p) { map[p.key] = p; });
    return map;
  }
  // 사진을 미리 받아 둬야 인쇄할 때 빈칸이 안 생겨요 (늦어도 5초 뒤에는 넘어가요)
  function preload(url) {
    return new Promise(function (res) {
      if (!url) { res(""); return; }
      var img = new Image(), done = false;
      var end = function (v) { if (!done) { done = true; res(v); } };
      img.onload = function () { end(url); };
      img.onerror = function () { end(""); };
      setTimeout(function () { end(url); }, 5000);
      img.src = url;
    });
  }
  function timeOf(at) { return /T\d{2}:\d{2}/.test(String(at || "")) ? String(at).slice(11, 16) : ""; }

  /* ───────── 1. 입고 물품 사진 ───────── */
  function photoPage(prog, date, chunk, k, n, startNo) {
    var figs = [];
    for (var i = 0; i < PER_PAGE; i++) {
      var p = chunk[i];
      if (!p) { figs.push("<figure aria-hidden='true'><div class='photo-box'></div><figcaption>&nbsp;</figcaption></figure>"); continue; }
      var label = String(p.note || "").trim() || String(p.name || "").trim() || "사진 " + (startNo + i);
      var cap = label + (timeOf(p.at) ? " · " + timeOf(p.at) : "");
      figs.push("<figure><div class='photo-box'>" +
        (p.url ? "<img src='" + h(p.url) + "' alt='" + h("입고 물품 사진: " + label) + "'>" : "<span class='form-note'>사진을 불러오지 못했어요</span>") +
        "</div><figcaption>" + h(cap) + "</figcaption></figure>");
    }
    return "<div class='form-head'><p class='form-sub'>" + h(U.orgName()) + "</p><p class='form-sub'>" + n + "쪽 중 " + k + "쪽</p></div>" +
      "<h1 class='form-title'>입고 물품 사진</h1>" +
      "<div class='form-head'><p class='form-sub'>사업: <b>" + h(prog.name) + "</b></p><p class='form-sub'>입고일: " + h(D.full(date)) + "</p></div>" +
      "<div class='photo-six'>" + figs.join("") + "</div>";
  }
  function emptyPhotoPage(date, progName) {
    return "<div class='form-head'><p class='form-sub'>" + h(U.orgName()) + "</p><p class='form-sub'>1쪽 중 1쪽</p></div>" +
      "<h1 class='form-title'>입고 물품 사진</h1>" +
      "<div class='form-head'><p class='form-sub'>사업: <b>" + h(progName || "모든 사업") + "</b></p><p class='form-sub'>입고일: " + h(D.full(date)) + "</p></div>" +
      "<table class='ft fill'><tr><td class='t-17'>등록된 사진이 없어요</td></tr></table>";
  }

  F.register({
    key: "receiving-photos",
    name: "입고 물품 사진",
    group: "입고",
    orientation: "portrait",
    params: ["program", "date"],
    desc: "그날 입고 물품 사진을 A4 한 장에 6장씩(2×3) 뽑아요. 사진이 많으면 쪽이 저절로 늘어나요.",
    pages: function (ctx) {
      var c = ctx || {}, date = D.isDate(c.date) ? c.date : U.today();
      return S.load().then(function () {
        var on = onPrograms();
        // 사업을 고르지 않으면 켜 둔 사업을 모두 (사업마다 새 쪽에서 시작해요)
        var progs = c.program ? (on[c.program] ? [on[c.program]] : []) : U.programs();
        var sections = progs.map(function (p) {
          return { prog: p, photos: S.photos({ kind: "receiving", program: p.key, date: date }) };
        }).filter(function (s) { return s.photos.length; });
        if (!sections.length) return [emptyPhotoPage(date, c.program ? (on[c.program] ? on[c.program].name : "") : "")];
        var jobs = [];
        sections.forEach(function (s) {
          s.photos.forEach(function (p) {
            jobs.push(S.photoUrl(p.id).then(preload).then(function (url) { p.url = url; }));
          });
        });
        return Promise.all(jobs).then(function () {
          var pages = [];
          sections.forEach(function (s) {
            var list = s.photos.map(function (p) { return { note: p.note, name: p.name, at: p.at, url: p.url }; });
            var chunks = F.chunk(list, PER_PAGE);
            chunks.forEach(function (chunk, i) { pages.push(photoPage(s.prog, date, chunk, i + 1, chunks.length, i * PER_PAGE + 1)); });
          });
          return pages;
        });
      });
    }
  });

  /* ───────── 2. 식재료 검수 기록 ───────── */
  // 열 너비(엑셀 글자 수 기준): 품목 | 규격 | 수량 | 원산지 | 제조일자 | 소비기한 | 온도 | 상태 | 비고
  var WIDTHS = [16, 8, 8, 10, 9, 9, 6, 8, 14];
  var SUM_W = WIDTHS.reduce(function (a, b) { return a + b; }, 0);
  // 한 칸에 몇 줄로 나올지 어림해서 무게를 매겨요 (긴 품목명·비고는 두 줄)
  function lineCount(text, w) {
    var s = String(text || ""), units = 0;
    for (var i = 0; i < s.length; i++) units += s.charCodeAt(i) > 0x2e7f ? 1 : 0.55;
    var cap = Math.max(2, (190 * w / SUM_W - 3) / 3.6);
    return Math.max(1, Math.ceil(units / cap));
  }
  function qtyText(it) {
    var q = it.qty === 0 || it.qty ? String(it.qty) : "";
    return (q + (it.unit ? " " + it.unit : "")).trim();
  }
  function shortDate(s) { return D.isDate(s) ? D.dot(s) : String(s || ""); }
  function itemCells(it) {
    var keep = { chilled: "냉장", meat: "냉장", frozen: "냉동", room: "실온" }[it.storage];
    return [it.name, it.spec, qtyText(it), it.origin, shortDate(it.mfgDate), shortDate(it.expDate), (it.temp || "") + (keep ? (it.temp ? " " : "") + keep : ""), STATUS_TEXT[it.status] || "", it.note];
  }
  function rowWeight(it) {
    var cells = itemCells(it), lines = 1;
    cells.forEach(function (t, i) { lines = Math.max(lines, lineCount(t, WIDTHS[i])); });
    return 1 + 0.7 * (lines - 1);
  }
  function itemRow(it) {
    var c = itemCells(it), bad = it.status === "bad" || it.status === "danger" || it.status === "fail";
    return "<tr><td class='left'>" + h(c[0]) + "</td><td>" + h(c[1]) + "</td><td class='num'>" + h(c[2]) + "</td><td>" + h(c[3]) + "</td>" +
      "<td class='num'>" + h(c[4]) + "</td><td class='num'>" + h(c[5]) + "</td><td>" + h(c[6]) + "</td>" +
      "<td" + (bad ? " class='red'" : it.status === "warn" ? " class='bold'" : "") + ">" + h(c[7]) + "</td><td class='left'>" + h(c[8]) + "</td></tr>";
  }
  function tableHtml(rows) {
    return "<table class='ft'>" + F.cols(WIDTHS) +
      "<thead><tr><th>품목</th><th>규격</th><th>수량</th><th>원산지</th><th>제조일자</th><th>소비기한</th><th>온도</th><th>상태</th><th>비고</th></tr></thead>" +
      "<tbody>" + rows + "</tbody></table>";
  }
  function sheetHead(date, first, total) {
    var head = "<div class='form-head'><div><p class='form-sub'>" + h(U.orgName()) + "</p><h1 class='form-title'>식재료 검수 기록</h1></div>" +
      (first ? F.signBox() : "") + "</div>";
    return head + "<div class='form-head'><p class='form-sub'>검수일: <b>" + h(D.full(date)) + "</b></p><p class='form-sub'>" + h(total) + "</p></div>";
  }
  function signLine(insp) {
    var who = String(insp.inspector || "").trim();
    return "<div class='form-head'><p class='form-note'>상태: 적합 · 확인 필요 · 부적합</p>" +
      "<p class='form-sub'>검수자 <b>" + (who ? h(who) : "____________") + "</b> (서명)</p></div>";
  }

  F.register({
    key: "inspection-sheet",
    name: "식재료 검수 기록",
    group: "입고",
    orientation: "portrait",
    params: ["date"],
    desc: "그날 거래내역서 검수를 품목·규격·수량·원산지·제조일자·소비기한·온도·상태로 뽑아요.",
    pages: function (ctx) {
      var c = ctx || {}, date = D.isDate(c.date) ? c.date : U.today();
      return S.load().then(function () {
        var on = onPrograms(), order = {};
        U.programs().forEach(function (p, i) { order[p.key] = i; });
        var all = S.inspections().filter(function (x) { return x.date === date && on[x.program]; })
          .sort(function (a, b) { return (order[a.program] - order[b.program]) || String(a.vendor || "").localeCompare(String(b.vendor || ""), "ko"); });
        // 업체 양식으로 인쇄할 검수는 따로 떼어 그 양식대로 뽑아요
        var VF = global.VendorFormats, vendorPages = [];
        var list = all.filter(function (x) {
          var fmt = VF && x.format && x.format !== "auto" ? VF.get(x.format) : null;
          if (fmt && fmt.print) { vendorPages = vendorPages.concat(fmt.print(x)); return false; }
          return true;
        });
        if (vendorPages.length && !list.length) return vendorPages;
        var itemTotal = list.reduce(function (s, x) { return s + (x.items || []).filter(function (it) { return it && String(it.name || "").trim(); }).length; }, 0);
        var total = "검수 " + list.length + "건 · 품목 " + itemTotal + "개";
        if (!list.length) {
          return [sheetHead(date, true, total) + "<table class='ft fill'><tr><td class='t-17'>이 날 검수 기록이 없어요</td></tr></table>"];
        }
        var pages = [], cur = null;
        var newPage = function () { cur = { parts: [], used: 0, rows: 0 }; pages.push(cur); };
        var roomOf = function () { return Math.min(PAGE_UNITS - cur.used - SECTION_UNITS, ROWS_PER_PAGE - cur.rows); };
        list.forEach(function (insp, n) {
          var items = (insp.items || []).filter(function (it) { return it && String(it.name || "").trim(); });
          var title = (n + 1) + ". " + (on[insp.program] ? on[insp.program].name : "") + " · " + (insp.vendor || "업체 미기재") + " · 품목 " + items.length + "개";
          var k = 0, cont = false;
          do {
            if (!cur || roomOf() < 1) newPage();
            // 짧은 검수(6줄 이하)는 쪽 사이에서 나누지 않고 새 쪽에서 시작해요
            var left = items.slice(k).reduce(function (s, it) { return s + rowWeight(it); }, 0);
            if (cur.used > 0 && left > roomOf() && left <= 6) newPage();
            var room = roomOf(), rows = "", w = 0;
            while (k < items.length) {
              var rw = rowWeight(items[k]);
              if (w > 0 && w + rw > room) break;
              rows += itemRow(items[k]); w += rw; k++;
            }
            if (!items.length) { rows = "<tr><td colspan='9'>적은 품목이 없어요</td></tr>"; w = 1; }
            cur.parts.push("<p class='form-sub bold'>" + h(title + (cont ? " (이어서)" : "")) + "</p>" + tableHtml(rows) + (k >= items.length ? signLine(insp) : ""));
            cur.used += SECTION_UNITS + w;
            cur.rows += w;
            cont = true;
          } while (k < items.length);
        });
        return vendorPages.concat(pages.map(function (p, i) { return sheetHead(date, i === 0, total) + p.parts.join(""); }));
      });
    }
  });
})(window);
