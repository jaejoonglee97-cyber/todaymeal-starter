/* meal/vendor-formats.js — 식자재 업체별 검수서·거래명세서 양식 (VendorFormats)
 *
 * 기관마다 1년 단위 입찰로 식자재 업체가 달라요. 기관 설정(입고·검수 → 업체 목록)에서 업체마다 '검수서 양식'을 고르면,
 * 입고·검수 화면이 그 업체 파일을 어떻게 올리는지 안내하고, 그 양식대로 읽어 검수표를 채우고, 그 양식 그대로 인쇄해요.
 *
 *   VendorFormats.register({
 *     key: "ourhome", name: "아워홈 검수서", vendor: "아워홈",
 *     accept: ".xls,.xlsx",                       // 올릴 수 있는 파일
 *     fileLabel: "아워홈 검수서 엑셀 파일 (.xls)",  // 첨부 안내 제목
 *     guide: ["…", "…"],                          // 첨부 안내 순서
 *     columns: ["상품명/규격 및 단위", …],          // 파일에 있는 칸 (안내용)
 *     detect: function (rows) { return 점수 },     // 표(2차원 배열)가 이 양식이면 3 이상
 *     parse: function (rows, opts) { return { vendor, date, site, items, warnings, headerFound } },
 *     print: function (inspection) { return [종이 HTML, …] }   // (선택) 업체 양식 그대로 인쇄
 *   });
 *
 * 새 업체 양식을 넣으면 settings/receiving.js 의 '검수서 양식' 고르기에도 한 줄 더해요.
 */
(function (global) {
  "use strict";

  var defs = [];

  function str(v) { return v === undefined || v === null ? "" : String(v); }
  function clean(v) { return str(v).replace(/[ 　]/g, " ").replace(/\s+/g, " ").trim(); }
  function key(v) { return str(v).replace(/[\s\n\r]+/g, ""); }
  function isNum(v) { return typeof v === "number" ? isFinite(v) : /^-?[\d,]+(\.\d+)?$/.test(clean(v)); }
  function toNum(v) { return typeof v === "number" ? v : Number(clean(v).replace(/,/g, "")); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function excelDate(n) {
    var t = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000);
    return t.getUTCFullYear() + "-" + pad(t.getUTCMonth() + 1) + "-" + pad(t.getUTCDate());
  }
  function toDate(v) {
    if (typeof v === "number" && v > 20000 && v < 80000) return excelDate(v);
    var m = /(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})/.exec(str(v));
    if (m) return m[1] + "-" + pad(Number(m[2])) + "-" + pad(Number(m[3]));
    m = /(?:^|\D)(\d{2})[-./](\d{1,2})[-./](\d{1,2})(?!\d)/.exec(str(v));
    return m ? "20" + m[1] + "-" + pad(Number(m[2])) + "-" + pad(Number(m[3])) : "";
  }
  // 적합·부적합 글자 → "ok" | "bad" | ""
  function okBad(v) {
    var s = key(v);
    if (!s) return "";
    if (/부적합|불량|미흡|^[x×✕✗]$/i.test(s)) return "bad";
    if (/적합|양호|^[o○◯✓√v]$/i.test(s)) return "ok";
    return "";
  }

  var api = {
    register: function (def) {
      if (!def || !def.key || !def.name) throw new Error("업체 양식에는 key 와 name 이 꼭 있어야 해요.");
      defs = defs.filter(function (d) { return d.key !== def.key; });
      defs.push(def);
    },
    list: function () { return defs.slice(); },
    get: function (k) { return defs.filter(function (d) { return d.key === k; })[0] || null; },
    // 업체 이름으로 양식 짐작 ("아워홈" → ourhome)
    guess: function (vendorName) {
      var n = key(vendorName).toLowerCase();
      if (!n) return "auto";
      for (var i = 0; i < defs.length; i++) {
        if ((defs[i].aliases || []).some(function (a) { return n.indexOf(key(a).toLowerCase()) >= 0; })) return defs[i].key;
      }
      return "auto";
    },
    // 표가 어느 양식인지: 점수 3 이상인 것 중 가장 높은 것
    detect: function (rows) {
      var best = null;
      defs.forEach(function (d) {
        var sc = d.detect ? d.detect(rows) : 0;
        if (sc >= 3 && (!best || sc > best.score)) best = { def: d, score: sc };
      });
      return best;
    },
    okBad: okBad
  };

  /* ═════════ 자동으로 찾기 (목록에 없는 업체) ═════════ */
  api.register({
    key: "auto",
    name: "자동으로 찾기",
    vendor: "",
    accept: ".xlsx,.xls,.csv,.pdf,image/*",
    fileLabel: "거래명세서·검수서 파일 (엑셀·CSV·PDF·사진)",
    guide: [
      "업체에서 받은 거래명세서나 검수서를 엑셀(.xlsx·.xls)·CSV·PDF로 올려요.",
      "종이로 받았으면 ‘카메라로 찍기’로 찍어 올려요.",
      "품목·규격·수량 같은 머리글 칸을 찾아 표를 채워요. 못 찾으면 ‘줄 추가’로 직접 적어요."
    ],
    columns: ["품목(품명)", "규격", "수량", "단위", "단가", "원산지", "제조일자·소비기한(있으면)"],
    detect: function () { return 0; }
    // parse 가 없으면 InvoiceParse.fromGrid (머리글 찾기)로 읽어요
  });

  /* ═════════ 아워홈 검수서 ═════════
   * 파일 모양 (아워홈에서 내려받은 .xls 그대로):
   *   맨 위 '검 수 서', (날짜 요일), 결재 담당·과장·부장, '사업장 : ○○'
   *   머리글: 상품명/규격 및 단위 | 발주량 | 포장상태 | 품질상태 | 온도(℃) | 제조일자 또는 소비기한 | 조치사항 | 단가 | 원산지
   *   품목은 두 줄: 1줄 '특이성 글자 + 상품명' (발주량·단가·원산지), 2줄 '단위(규격)'  예) PK.(M_21~25ea/450g_중국)
   *   아래: 검수시설·배송차량 청소 상태(양호·미흡·불량), 차량 온도, 온도기준, 특이성 설명, 검수일자·검수자
   */
  var OURHOME_MARKS = { A: "금지식재(급식)", B: "주의식재", C: "전처리식재", E: "친환경/품질인증", S: "간소화식재", P: "자사상품" };
  var OURHOME_COLS = [
    ["name", /상품명/], ["qty", /발주량/], ["pack", /포장/], ["quality", /품질/], ["temp", /온도/],
    ["dates", /제조일자|소비기한|유통기한/], ["note", /조치/], ["price", /단가/], ["origin", /원산지/], ["amount", /금액/]
  ];
  function ourhomeHeader(rows) {
    for (var r = 0; r < rows.length && r < 60; r++) {
      var line = rows[r] || [], col = {};
      line.forEach(function (v, c) {
        var t = key(v);
        if (!t) return;
        OURHOME_COLS.forEach(function (k) { if (col[k[0]] === undefined && k[1].test(t)) col[k[0]] = c; });
      });
      if (col.name !== undefined && col.qty !== undefined && (col.dates !== undefined || col.price !== undefined)) return { row: r, col: col };
    }
    return null;
  }
  // "B (원물)절단꽃게(냉동)" → { mark: "B", name: "(원물)절단꽃게(냉동)" }
  function splitMark(raw) {
    var m = /^\s*([A-Z])\s+(\S.*)$/.exec(str(raw));
    return m ? { mark: m[1], name: clean(m[2]) } : { mark: "", name: clean(raw) };
  }
  // "  PK.(M_21~25ea/450g_중국)" → { unit: "PK", spec: "M_21~25ea/450g_중국" },  "  KG" → { unit: "KG", spec: "" }
  function splitUnit(raw) {
    var s = clean(raw), i = s.indexOf("(");
    if (i < 0) return { unit: s.replace(/\.$/, ""), spec: "" };
    var unit = s.slice(0, i).replace(/\.$/, "").trim(), rest = s.slice(i + 1);
    return { unit: unit, spec: rest.replace(/\)\s*$/, "").trim() };
  }
  // 이미 적혀 있는 '제조일자 또는 소비기한' 칸 → 어느 쪽인지
  function datesOf(v) {
    var s = str(v), d = toDate(v);
    if (!d) return {};
    return /제조/.test(s) ? { mfgDate: d } : { expDate: d };
  }

  function ourhomeParse(rows, opts) {
    var o = opts || {}, head = ourhomeHeader(rows);
    if (!head) return null;
    var c = head.col, date = "", site = "", warnings = [];
    for (var r = 0; r < head.row; r++) {
      (rows[r] || []).forEach(function (v, i, line) {
        if (!date && toDate(v)) date = toDate(v);
        if (!site && /사업장/.test(str(v))) {
          var after = clean(str(v).replace(/.*사업장\s*:?/, ""));
          site = after || clean(line.slice(i + 1).filter(function (x) { return clean(x); })[0]);
        }
      });
    }
    var items = [], cur = null;
    for (r = head.row + 1; r < rows.length; r++) {
      var line = rows[r] || [], first = str(line[c.name]);
      var whole = line.map(str).join(" ");
      if (/검수시설|배송차량|온도기준|특이성|검수일자/.test(key(line[0]) + key(first)) || /검수일자/.test(whole)) break;
      if (!clean(first)) continue;
      var hasQty = c.qty !== undefined && isNum(line[c.qty]), hasPrice = c.price !== undefined && isNum(line[c.price]);
      if (hasQty || hasPrice) {
        var nm = splitMark(first);
        cur = {
          name: nm.name, mark: nm.mark, spec: "", unit: "",
          qty: hasQty ? toNum(line[c.qty]) : "", price: hasPrice ? toNum(line[c.price]) : "",
          amount: c.amount !== undefined && isNum(line[c.amount]) ? toNum(line[c.amount]) : "",
          origin: c.origin !== undefined ? clean(line[c.origin]) : "",
          temp: c.temp !== undefined ? clean(line[c.temp]) : "",
          pack: c.pack !== undefined ? okBad(line[c.pack]) : "",
          quality: c.quality !== undefined ? okBad(line[c.quality]) : "",
          note: c.note !== undefined ? clean(line[c.note]) : "",
          mfgDate: "", expDate: "", _spec: false
        };
        var dd = c.dates !== undefined ? datesOf(line[c.dates]) : {};
        if (dd.mfgDate) cur.mfgDate = dd.mfgDate;
        if (dd.expDate) cur.expDate = dd.expDate;
        if (cur.amount === "" && cur.qty !== "" && cur.price !== "") cur.amount = Math.round(cur.qty * cur.price);
        items.push(cur);
      } else if (cur && !cur._spec) {
        var u = splitUnit(first);
        cur.unit = u.unit; cur.spec = u.spec; cur._spec = true;
      } else {
        warnings.push((r + 1) + "번째 줄 ‘" + clean(first) + "’은 품목인지 알 수 없어서 넣지 않았어요.");
      }
    }
    items.forEach(function (it) { delete it._spec; });
    if (!items.length) warnings.push("아워홈 검수서 머리글은 찾았지만 품목 줄이 없어요.");
    if (!date && o.date) date = o.date;
    return { vendor: "아워홈", date: date, site: site, items: items, warnings: warnings, headerFound: true, format: "ourhome" };
  }

  // 아워홈 검수서 모양 그대로 인쇄 (품목 2줄씩, 한 장에 12개, 마지막 장에 검수시설·배송차량·기준)
  var OURHOME_PER_PAGE = 12;
  var GRADE = [["good", "양호"], ["fair", "미흡"], ["bad", "불량"]];
  function ourhomePrint(insp) {
    var U = global.MealUI, F = global.MealForms, h = U.h, D = U.date;
    var items = (insp.items || []).filter(function (it) { return it && clean(it.name); });
    var pages = F.chunk(items.length ? items : [null], OURHOME_PER_PAGE), ck = insp.checks || {};
    var widths = [39, 6, 7, 6, 7, 11, 8, 8, 11];
    var okText = function (v) { return v === "ok" ? "적합" : v === "bad" ? "<span class='red'>부적합</span>" : ""; };
    var dates = function (it) {
      var out = [];
      if (D.isDate(it.mfgDate)) out.push("제조 " + D.dot(it.mfgDate));
      if (D.isDate(it.expDate)) out.push("소비 " + D.dot(it.expDate));
      return out.join("<br>");
    };
    var grade = function (v) {
      return GRADE.map(function (g) { return (v === g[0] ? "■ " : "□ ") + g[1]; }).join("&nbsp;&nbsp;&nbsp;");
    };
    var tempNum = function (v) { var m = /-?\d+(\.\d+)?/.exec(str(v)); return m ? m[0] : ""; };
    var blankOr = function (v) { return v ? h(v) : "&nbsp;&nbsp;&nbsp;"; };
    var weekday = D.isDate(insp.date) ? D.weekday(insp.date) : "";
    var site = clean(insp.site) || U.orgName();
    return pages.map(function (chunk, pi) {
      var last = pi === pages.length - 1;
      var head = "<table class='ft vendor-head'>" + F.cols([30, 40, 30]) + "<tr>" +
        "<td class='no-border'></td><td class='no-border'><p class='form-title vendor-title'>검 수 서</p>" +
        "<p class='form-sub center'>( " + h(insp.date || "") + " &nbsp; " + h(weekday) + " )</p></td>" +
        "<td class='no-border right'>" + F.signBox(["담당", "과장", "부장"]) + "</td></tr></table>" +
        "<div class='form-head'><p class='form-sub'>사업장 : <b>" + h(site) + "</b></p><p class='form-sub'>업체 : " + h(insp.vendor || "아워홈") +
        (pages.length > 1 ? " · " + pages.length + "쪽 중 " + (pi + 1) + "쪽" : "") + "</p></div>";
      var body = chunk.map(function (it) {
        if (!it) return "<tr><td colspan='9' class='t-15'>품목이 없어요</td></tr>";
        var markTip = it.mark ? it.mark + " " : "";
        return "<tr><td class='left'>" + h(markTip + it.name) + "</td>" +
          "<td class='num' rowspan='2'>" + h(it.qty) + "</td>" +
          "<td rowspan='2'>" + okText(it.pack) + "</td><td rowspan='2'>" + okText(it.quality) + "</td>" +
          "<td class='num' rowspan='2'>" + h(tempNum(it.temp)) + "</td>" +
          "<td class='t-12' rowspan='2'>" + dates(it) + "</td>" +
          "<td class='left t-12' rowspan='2'>" + h(it.note || "") + "</td>" +
          "<td class='num' rowspan='2'>" + h(it.price === "" || it.price === undefined ? "" : U.num(it.price)) + "</td>" +
          "<td class='t-12' rowspan='2'>" + h(it.origin || "") + "</td></tr>" +
          "<tr><td class='left t-12'>&nbsp;&nbsp;" + h(it.unit ? it.unit + (it.spec ? "(" + it.spec + ")" : "") : it.spec || "") + "</td></tr>";
      }).join("");
      var table = "<table class='ft vendor-items'>" + F.cols(widths) +
        "<thead><tr><th>상품명/규격 및 단위</th><th>발주량</th><th>포장<br>상태</th><th>품질<br>상태</th><th>온도<br>(℃)</th><th>제조일자<br>또는<br>소비기한</th><th>조치사항</th><th>단가</th><th>원산지</th></tr></thead>" +
        "<tbody>" + body + "</tbody></table>";
      var foot = !last ? "" : "<table class='ft vendor-foot'>" + F.cols([12, 88]) +
        "<tr><th>검수시설</th><td class='left'>파렛트/검수대/검수장/중심온도계 등의 청소/소독관리상태 : &nbsp; " + grade(ck.facility) + "</td></tr>" +
        "<tr><th rowspan='2'>배송차량</th><td class='left'>차량내부 청소상태 : &nbsp; " + grade(ck.vehicle) + "</td></tr>" +
        "<tr><td class='left'>온도 : 냉장 <b>" + blankOr(tempNum(ck.vehicleChilled)) + "</b> ℃ , 냉동 <b>" + blankOr(tempNum(ck.vehicleFrozen)) + "</b> ℃ &nbsp; (냉장차량 10℃ 이하, 냉동차량 -18℃이하)</td></tr>" +
        "<tr><th>온도기준</th><td class='left'>냉장식품: 10℃ 이하, 냉동식품: -18℃이하, 녹은 흔적없이 냉동상태 유지</td></tr>" +
        "<tr><th>특이성</th><td class='left t-12'>A:금지식재(급식), B:주의식재, C:전처리식재, E:친환경/품질인증, S:간소화식재, P:자사상품</td></tr>" +
        "</table>" +
        "<div class='form-head vendor-sign'><p class='form-sub'>검수일자 : <b>" + h(insp.date || "") + "</b></p>" +
        "<p class='form-sub'>검수자 : <b>" + h(insp.inspector || "") + "</b> &nbsp; (서명)</p><p class='form-sub'>확인 : ____________</p></div>";
      // grade·okText·blankOr 는 정해진 글자(또는 h() 를 거친 값)만 넣어요
      return head + table + foot;
    });
  }

  api.register({
    key: "ourhome",
    name: "아워홈 검수서",
    vendor: "아워홈",
    aliases: ["아워홈", "ourhome"],
    accept: ".xls,.xlsx",
    fileLabel: "아워홈 검수서 엑셀 파일 (.xls)",
    guide: [
      "아워홈 주문 시스템에서 그날 ‘검수서’를 엑셀 파일로 내려받아요.",
      "내려받은 파일(.xls)을 고치지 말고 그대로 올려요.",
      "상품명·규격·발주량·단가·원산지가 채워지면, 품목마다 포장·품질 상태와 온도, 제조일자 또는 소비기한을 적어요.",
      "아래쪽에서 검수시설·배송차량 상태와 차량 온도를 고르면, 인쇄할 때 아워홈 검수서 모양 그대로 나와요."
    ],
    columns: ["상품명/규격 및 단위", "발주량", "포장상태", "품질상태", "온도(℃)", "제조일자 또는 소비기한", "조치사항", "단가", "원산지"],
    marks: OURHOME_MARKS,
    vehicle: { chilled: 10, frozen: -18 },
    detect: function (rows) {
      var sc = 0, top = rows.slice(0, 12).map(function (l) { return (l || []).map(key).join("|"); }).join("|");
      if (/검수서/.test(top)) sc += 1;
      if (/아워홈/.test(rows.map(function (l) { return (l || []).map(key).join(""); }).join(""))) sc += 1;
      var hd = ourhomeHeader(rows);
      if (hd) {
        sc += 2;
        if (hd.col.pack !== undefined && hd.col.quality !== undefined) sc += 1;
        if (hd.col.dates !== undefined) sc += 1;
      }
      return sc;
    },
    parse: ourhomeParse,
    print: ourhomePrint
  });

  global.VendorFormats = api;
})(window);
