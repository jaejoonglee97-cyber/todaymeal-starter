/* meal/invoice-parse.js — 거래내역서(엑셀·CSV·PDF·사진)에서 품목 줄을 읽어요 (InvoiceParse)
 *
 *   InvoiceParse.parse(file, { date: "2026-10-15", exclude: ["○○노인복지관"], format: "ourhome" }).then(function (r) {
 *     r.kind      // "xlsx" | "xls" | "csv" | "pdf" | "image"
 *     r.format    // 읽은 업체 양식 (meal/vendor-formats.js). opts.format 으로 고른 양식을 먼저 써 보고,
 *                 // 아니면 아는 업체 양식인지 알아보고, 그래도 아니면 머리글을 찾아 읽어요 ("auto")
 *     r.vendor    // 업체명 (공급자·상호·업체명 옆 칸, 없으면 파일 이름)
 *     r.date      // 거래일·납품일·일자 칸, 없으면 opts.date
 *     r.items     // [{ name, spec, qty, unit, price, amount, origin, mfgDate, expDate }]
 *     r.warnings  // 사람이 읽을 안내 글 (해요체)
 *     r.needsOcr  // 글자가 없는 사진·스캔 PDF 이면 true → InvoiceParse.ocr(file) 로 읽어 볼 수 있어요
 *   });
 *
 *   InvoiceParse.fromGrid([["품목", "규격", "수량"], ["두부", "1kg", "8"]], { date: "2026-10-15" })  // 표(2차원 배열)에서 바로 — 시험하기 쉬워요
 *   InvoiceParse.parseCsv("품목,수량\n두부,8")   → [["품목","수량"],["두부","8"]]
 *   InvoiceParse.normDate("2026.10.15")          → "2026-10-15"
 *
 * 외부 도구는 필요할 때만 불러요: PDF → pdf.js (저장소의 vendor/pdfjs, 없으면 cdnjs), 사진 글자 읽기 → tesseract.js (jsdelivr)
 * 엑셀은 core/xlsx-read.js 와 같은 방법(ZIP 목록 + DecompressionStream)으로 직접 읽어요. 거래내역서는 길어서 칸 수 제한을 크게 뒀어요.
 * 예전 엑셀(.xls)은 meal/xls-read.js 로 읽어요. 이름만 .xls 이고 속은 .xlsx·HTML 표인 파일도 읽어요.
 */
(function (global) {
  "use strict";

  // PDF 읽기 도구: 기관 인터넷이 외부 CDN 을 막아도 되도록 저장소에 함께 둔 파일(vendor/pdfjs)을 먼저 쓰고, 없으면 cdnjs 에서 불러요.
  var PDFJS_SOURCES = [
    { lib: "vendor/pdfjs/pdf.min.js", worker: "vendor/pdfjs/pdf.worker.min.js", cmaps: "vendor/pdfjs/cmaps/" },
    { lib: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
      worker: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js",
      cmaps: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/cmaps/" }
  ];
  var PDFJS_URL = PDFJS_SOURCES[1].lib, PDFJS_WORKER = PDFJS_SOURCES[1].worker;
  var pdfCmaps = "";
  var TESSERACT_URL = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
  var MAX_ROWS = 3000, MAX_COLS = 80, MAX_PDF_PAGES = 20, MAX_OCR_PAGES = 3;
  var FIELDS = ["name", "spec", "qty", "unit", "price", "amount", "origin", "mfgDate", "expDate"];

  /* ───────── 글자 다듬기 ───────── */
  function str(v) { return v === undefined || v === null ? "" : String(v); }
  function clean(v) { return str(v).replace(/[\u00a0\u3000]/g, " ").replace(/\s+/g, " ").trim(); }
  // 머리글 비교용: 빈칸·괄호·기호를 빼요 ("소비(유통) 기한" → "소비유통기한")
  function norm(v) { return clean(v).replace(/[\s()[\]{}<>.,:：·*※#'"_\-/]/g, "").toLowerCase(); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }

  /* ───────── 숫자 ───────── */
  function toNum(v) {
    var s = clean(v).replace(/[,\s원₩]/g, "");
    return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
  }
  // 엑셀 숫자 글자 다듬기: "1.1000000000000001" → "1.1"
  function fmtNum(s) {
    var n = Number(s);
    if (!isFinite(n)) return str(s);
    return String(Number(n.toPrecision(12)));
  }

  /* ───────── 날짜 ───────── */
  function ymd(y, m, d) {
    y = Number(y); m = Number(m); d = Number(d);
    if (y < 100) y += 2000;
    if (!(y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return "";
    var t = new Date(y, m - 1, d);
    if (t.getMonth() !== m - 1) return "";
    return y + "-" + pad(m) + "-" + pad(d);
  }
  // 엑셀 날짜 숫자(1900 날짜 체계) → 'YYYY-MM-DD'
  function excelDate(serial) {
    var n = Math.floor(Number(serial));
    if (!(n > 0)) return "";
    var t = new Date(Date.UTC(1899, 11, 30) + n * 86400000);
    return t.getUTCFullYear() + "-" + pad(t.getUTCMonth() + 1) + "-" + pad(t.getUTCDate());
  }
  // 여러 모양의 날짜 글자 → 'YYYY-MM-DD' (모르면 ""). opts.year 가 있으면 "10/15" 처럼 연도 없는 날짜도 읽어요.
  function normDate(v, opts) {
    var s = clean(v), m;
    if (!s) return "";
    if (/^\d+(\.0+)?$/.test(s)) {
      if (/^\d{8}$/.test(s)) return ymd(s.slice(0, 4), s.slice(4, 6), s.slice(6, 8));
      if (/^\d{6}$/.test(s)) return ymd(s.slice(0, 2), s.slice(2, 4), s.slice(4, 6));
      var n = Number(s);
      return n >= 20000 && n < 80000 ? excelDate(n) : "";
    }
    if ((m = /(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})/.exec(s))) return ymd(m[1], m[2], m[3]);
    if ((m = /(?:^|\D)(\d{2})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})(?!\d)/.exec(s))) return ymd(m[1], m[2], m[3]);
    if (opts && opts.year && (m = /(?:^|\D)(\d{1,2})\s*(?:[-./]|월)\s*(\d{1,2})(?!\d)/.exec(s))) return ymd(opts.year, m[1], m[2]);
    return "";
  }

  /* ───────── 머리글 찾기 ───────── */
  // 머리글 칸 글자 → 품목 칸 이름 ("" 이면 모르는 칸)
  function headerField(text) {
    var t = norm(text);
    if (!t || t.length > 14) return "";
    if (/코드|번호|^no$|^no\d|순번|연번|바코드/.test(t)) return "";
    if (/원산지/.test(t)) return "origin";
    if (/제조일|생산일|제조년월일|포장일/.test(t)) return "mfgDate";
    if (/소비기한|유통기한|유효기한|사용기한|소비유통|유통소비/.test(t)) return "expDate";
    if (/품목|품명|상품명|제품명|물품명|식재료|자재명|^상품$|^제품$|^품$/.test(t)) return "name";
    if (/규격|용량|중량|사양|포장단위/.test(t)) return "spec";
    if (/수량/.test(t)) return "qty";
    if (/단가/.test(t)) return "price";
    if (/단위/.test(t)) return "unit";
    if (/공급가액|금액|공급가|^합계$|^계$/.test(t)) return "amount";
    return "";
  }
  // 이 줄이 머리글이면 { 칸이름: 열 번호 } 를, 아니면 null 을 돌려줘요
  function detectHeader(cells) {
    var cols = {}, n = 0;
    (cells || []).forEach(function (c, i) {
      var f = headerField(c);
      if (f && cols[f] === undefined) { cols[f] = i; n++; }
    });
    if (cols.name === undefined) return null;
    var others = ["spec", "qty", "unit", "price", "amount"].filter(function (f) { return cols[f] !== undefined; }).length;
    return others >= 1 && n >= 2 ? cols : null;
  }
  function findHeader(rows) {
    for (var r = 0; r < rows.length; r++) {
      var cols = detectHeader(rows[r]);
      if (cols) return { index: r, cols: cols };
    }
    return null;
  }

  function isEmptyRow(row) { return !row || !row.some(function (c) { return clean(c) !== ""; }); }
  // 합계·소계·이하여백 줄에서 품목 읽기를 멈춰요
  function isStopRow(row) {
    var seen = 0;
    for (var i = 0; i < row.length && seen < 3; i++) {
      var t = norm(row[i]);
      if (!t) continue;
      seen++;
      if (/^(합계|소계|총계|총합계|계|합|총액|합계금액|총합|누계)$/.test(t) || /^(합계|소계|총계)/.test(t) || /이하여백|이하빈칸/.test(t)) return true;
    }
    return false;
  }

  /* ───────── 업체명·거래일 찾기 ───────── */
  var VENDOR_LABEL = /^(상호|상호명|상호법인명|법인명|법인명상호|업체명|업체|공급자상호|공급자명|공급업체|공급업체명|납품업체|납품업체명|판매처|판매자|공급처)$/;
  var DATE_LABEL = /^(거래일|거래일자|거래일시|납품일|납품일자|납품일시|일자|날짜|작성일|작성일자|발행일|발행일자|입고일|입고일자|출고일|출고일자|배송일|배송일자|납기일)$/;
  var OTHER_LABEL = /^(등록번호|사업자등록번호|사업자번호|성명|대표|대표자|대표자명|주소|사업장|사업장주소|업태|종목|전화|전화번호|연락처|팩스|fax|tel|공급자|공급받는자|담당|담당자|인|상호|법인명|업체명)$/;

  // 라벨 칸(r, c)의 값: "상호: ○○식자재" 처럼 한 칸에 있거나, 오른쪽(없으면 아래) 칸에 있어요
  function labelValue(rows, r, c, accept) {
    var own = clean(rows[r][c]), m = /^[^:：]+[:：]\s*(.+)$/.exec(own);
    if (m && accept(m[1])) return clean(m[1]);
    for (var j = c + 1; j < rows[r].length && j <= c + 6; j++) {
      var v = clean(rows[r][j]);
      if (!v) continue;
      if (OTHER_LABEL.test(norm(v)) || VENDOR_LABEL.test(norm(v)) || DATE_LABEL.test(norm(v))) break;
      if (accept(v)) return v;
      break;
    }
    var below = rows[r + 1] && clean(rows[r + 1][c]);
    if (below && !OTHER_LABEL.test(norm(below)) && accept(below)) return below;
    return "";
  }
  function labelOf(cell) {
    var t = clean(cell), head = t.split(/[:：]/)[0];
    return norm(head);
  }
  function findVendor(rows, until, exclude) {
    var sellers = [], buyers = [], cands = [];
    var ex = (exclude || []).map(norm).filter(Boolean);
    var okValue = function (v) {
      var k = norm(v);
      if (!k || k.length < 2 || /^\d[\d-]*$/.test(k)) return false;
      return !ex.some(function (e) { return k.indexOf(e) >= 0 || e.indexOf(k) >= 0; });
    };
    for (var r = 0; r < Math.min(until, rows.length); r++) {
      for (var c = 0; c < rows[r].length; c++) {
        var full = norm(rows[r][c]);
        if (!full) continue;
        if (/공급받는|받는자|매입자|구매자/.test(full)) buyers.push([r, c]);
        else if (/^공급자/.test(full)) sellers.push([r, c]);
        var lab = labelOf(rows[r][c]);
        if (VENDOR_LABEL.test(lab) || /^공급자[:：]/.test(clean(rows[r][c]).replace(/\s/g, ""))) {
          var v = labelValue(rows, r, c, okValue);
          if (v) cands.push({ r: r, c: c, v: v });
        }
      }
    }
    var dist = function (list, x) {
      return list.reduce(function (best, p) { return Math.min(best, Math.abs(p[0] - x.r) + Math.abs(p[1] - x.c)); }, Infinity);
    };
    var good = cands.filter(function (x) { return !buyers.length || dist(sellers, x) <= dist(buyers, x); });
    var pick = (good[0] || null);
    return pick ? pick.v.replace(/\s*\(\s*인\s*\)\s*$|\s+인$/, "").trim() : "";
  }
  function findDate(rows, until, opts) {
    for (var r = 0; r < Math.min(until, rows.length); r++) {
      for (var c = 0; c < rows[r].length; c++) {
        var lab = labelOf(rows[r][c]);
        if (!DATE_LABEL.test(lab)) continue;
        var got = "";
        labelValue(rows, r, c, function (v) { got = normDate(v, opts); return !!got; });
        if (got) return got;
      }
    }
    return "";
  }

  /* ───────── 표 → 품목 ───────── */
  function splitQty(it) {
    if (typeof it.qty === "number" || !it.qty) return;
    var m = /^(-?[\d.,]+)\s*([^\d\s.,].*)$/.exec(it.qty);
    if (m && !isNaN(toNum(m[1]))) { it.qty = toNum(m[1]); if (!it.unit) it.unit = m[2].trim(); }
  }
  function rowToItem(row, cols, opts) {
    var get = function (f) { return cols[f] === undefined ? "" : clean(row[cols[f]]); };
    var it = {};
    FIELDS.forEach(function (f) { it[f] = get(f); });
    ["qty", "price", "amount"].forEach(function (f) {
      var n = toNum(it[f]);
      if (!isNaN(n)) it[f] = n;
    });
    splitQty(it);
    ["mfgDate", "expDate"].forEach(function (f) { it[f] = normDate(it[f], opts); });
    return it;
  }

  /* 2차원 표(엑셀·CSV·PDF 줄)에서 업체·날짜·품목을 읽어요.
   * opts: { date: 'YYYY-MM-DD'(못 찾으면 쓸 날짜), fileName, exclude: [우리 기관 이름 …], loose: true(PDF·사진처럼 흐트러진 표) } */
  function fromGrid(rows, opts) {
    var o = opts || {};
    var grid = (rows || []).map(function (r) { return (r || []).map(function (c) { return clean(c); }); });
    var year = (o.date || "").slice(0, 4);
    var dOpts = { year: year };
    var head = findHeader(grid), warnings = [];
    var until = head ? head.index : Math.min(grid.length, 40);
    var vendor = findVendor(grid, until, o.exclude) || (head ? findVendor(grid, grid.length, o.exclude) : "");
    var date = findDate(grid, until, dOpts);
    if (date) dOpts.year = date.slice(0, 4);
    var items = [];
    if (head) {
      var started = false;
      for (var r = head.index + 1; r < grid.length; r++) {
        var row = grid[r];
        if (isEmptyRow(row)) { if (started) break; continue; }
        if (isStopRow(row)) break;
        if (detectHeader(row)) continue;              // 쪽마다 다시 나오는 머리글
        var it = rowToItem(row, head.cols, dOpts);
        if (!it.name) continue;
        if (o.loose) {
          if (/^[\d\s.,-]+$/.test(it.name)) continue;
          if (!(it.spec || it.qty !== "" || it.unit || it.price !== "" || it.amount !== "")) continue;
        }
        started = true;
        items.push(it);
      }
      if (!items.length) warnings.push("머리글 아래에서 품목 줄을 찾지 못했어요. ‘줄 추가’로 직접 적어 주세요.");
    } else {
      warnings.push("품목·규격·수량 같은 머리글 칸을 찾지 못했어요. ‘줄 추가’로 직접 적어 주세요.");
    }
    if (!vendor) {
      vendor = String(o.fileName || "").replace(/\.[^.]+$/, "").trim();
      if (vendor) warnings.push("업체명을 찾지 못해서 파일 이름을 넣었어요. 업체명을 확인해 주세요.");
    }
    if (!date) date = o.date || "";
    return { vendor: vendor, date: date, items: items, warnings: warnings, headerFound: !!head };
  }

  /* ───────── CSV ───────── */
  function sniffDelim(text) {
    var sample = text.slice(0, 4000), best = ",", bestN = 0;
    [",", "\t", ";"].forEach(function (d) {
      var n = 0, q = false;
      for (var i = 0; i < sample.length; i++) {
        var ch = sample.charAt(i);
        if (ch === "\"") q = !q;
        else if (!q && ch === d) n++;
      }
      if (n > bestN) { best = d; bestN = n; }
    });
    return best;
  }
  // 따옴표("…, …"), 따옴표 두 번(""), 칸 안 줄바꿈을 지켜서 나눠요
  function parseCsv(text, delim) {
    var s = str(text).replace(/^\uFEFF/, ""), d = delim || sniffDelim(s);
    var rows = [], row = [], field = "", q = false, i = 0, ch;
    while (i < s.length) {
      ch = s.charAt(i);
      if (q) {
        if (ch === "\"") {
          if (s.charAt(i + 1) === "\"") { field += "\""; i += 2; continue; }
          q = false; i++; continue;
        }
        field += ch; i++; continue;
      }
      if (ch === "\"" && field === "") { q = true; i++; continue; }
      if (ch === d) { row.push(field); field = ""; i++; continue; }
      if (ch === "\r" || ch === "\n") {
        if (ch === "\r" && s.charAt(i + 1) === "\n") i++;
        row.push(field); rows.push(row); row = []; field = ""; i++; continue;
      }
      field += ch; i++;
    }
    if (field !== "" || row.length) { row.push(field); rows.push(row); }
    return rows;
  }
  // 글자 풀기: UTF-8 이 아니면 EUC-KR(한국 엑셀이 저장한 CSV)로 읽어요
  function decodeText(buf) {
    var b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    if (b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF) return new TextDecoder("utf-8").decode(b.subarray(3));
    if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder("utf-16le").decode(b.subarray(2));
    if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder("utf-16be").decode(b.subarray(2));
    try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch (e) { /* EUC-KR 로 다시 */ }
    try { return new TextDecoder("euc-kr").decode(b); } catch (e2) {
      throw new Error("글자 모양(인코딩)을 알 수 없어요. 엑셀에서 ‘CSV UTF-8’로 저장해 다시 올려 주세요.");
    }
  }

  /* ───────── 엑셀(.xlsx) ───────── */
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
  function listZip(bytes) {
    var end = -1;
    for (var i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
      if (u32(bytes, i) === 0x06054b50) { end = i; break; }
    }
    if (end < 0) throw new Error("엑셀 파일(.xlsx)이 아니에요.");
    var count = u16(bytes, end + 10), off = u32(bytes, end + 16), out = {}, dec = new TextDecoder();
    for (var n = 0; n < count && off + 46 <= bytes.length; n++) {
      if (u32(bytes, off) !== 0x02014b50) break;
      var nameLen = u16(bytes, off + 28), extraLen = u16(bytes, off + 30), commentLen = u16(bytes, off + 32);
      var name = dec.decode(bytes.subarray(off + 46, off + 46 + nameLen));
      out[name] = { method: u16(bytes, off + 10), size: u32(bytes, off + 20), local: u32(bytes, off + 42) };
      off += 46 + nameLen + extraLen + commentLen;
    }
    return out;
  }
  function readEntry(bytes, e) {
    var start = e.local + 30 + u16(bytes, e.local + 26) + u16(bytes, e.local + 28);
    var data = bytes.subarray(start, start + e.size);
    if (e.method === 0) return Promise.resolve(new TextDecoder().decode(data));
    if (e.method !== 8) return Promise.reject(new Error("읽을 수 없는 압축 방식이에요."));
    if (typeof DecompressionStream === "undefined") return Promise.reject(new Error("이 브라우저에서는 엑셀 파일을 읽을 수 없어요. 크롬이나 엣지 최신 버전을 써 주세요."));
    var stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Response(stream).text();
  }
  function xml(text) { return new DOMParser().parseFromString(text, "application/xml"); }
  function all(node, tag) { return Array.prototype.slice.call(node.getElementsByTagNameNS("*", tag)); }
  function kids(node, tag) {
    return Array.prototype.filter.call(node.childNodes, function (k) { return k.nodeType === 1 && k.localName === tag; });
  }
  function unescapeX(s) { return s.replace(/_x([0-9A-Fa-f]{4})_/g, function (m, hx) { return String.fromCharCode(parseInt(hx, 16)); }); }
  // 글자 묶음(<si>, <is>)의 글자: 읽는 법 표시(<rPh>)는 빼요
  function richText(node) {
    return unescapeX(all(node, "t").filter(function (t) { return !t.parentNode || t.parentNode.localName !== "rPh"; })
      .map(function (t) { return t.textContent; }).join(""));
  }
  function colIndex(letters) {
    var n = 0;
    for (var i = 0; i < letters.length; i++) n = n * 26 + (letters.charCodeAt(i) - 64);
    return n - 1;
  }
  function cellValue(c, shared) {
    var t = c.getAttribute("t"), v = kids(c, "v")[0], raw = v ? v.textContent : "";
    if (t === "s") return raw === "" ? "" : str(shared[Number(raw)]);
    if (t === "inlineStr") { var is = kids(c, "is")[0]; return is ? richText(is) : ""; }
    if (t === "str") return unescapeX(raw);
    if (t === "b") return raw === "1" ? "TRUE" : raw === "0" ? "FALSE" : "";
    if (t === "e") return "";
    if (t === "d") return raw;
    return raw === "" ? "" : fmtNum(raw);
  }
  function sheetRows(text, shared) {
    var doc = xml(text), out = [], lastR = -1;
    all(doc, "row").forEach(function (rowEl) {
      var ra = rowEl.getAttribute("r"), r = ra ? Number(ra) - 1 : lastR + 1;
      lastR = r;
      if (r < 0 || r >= MAX_ROWS) return;
      var lastC = -1;
      kids(rowEl, "c").forEach(function (c) {
        var ref = c.getAttribute("r"), col = ref ? colIndex(ref.replace(/[^A-Z]/g, "")) : lastC + 1;
        lastC = col;
        if (col < 0 || col >= MAX_COLS) return;
        var val = cellValue(c, shared);
        if (val === "") return;
        (out[r] = out[r] || [])[col] = val;
      });
    });
    var width = out.reduce(function (w, row) { return Math.max(w, row ? row.length : 0); }, 0);
    var rows = [];
    for (var i = 0; i < out.length; i++) {
      var row = [];
      for (var j = 0; j < width; j++) row.push(out[i] && out[i][j] !== undefined ? out[i][j] : "");
      rows.push(row);
    }
    return rows;
  }
  // .xlsx → Promise<[{ name, rows }]> (시트마다 2차원 표)
  function readXlsx(buf) {
    var bytes = new Uint8Array(buf);
    if (bytes[0] !== 0x50 || bytes[1] !== 0x4B) return Promise.reject(new Error("엑셀 파일(.xlsx)이 아니에요."));
    var files;
    try { files = listZip(bytes); } catch (e) { return Promise.reject(e); }
    var get = function (p) { return files[p] ? readEntry(bytes, files[p]) : Promise.resolve(""); };
    return Promise.all([get("xl/workbook.xml"), get("xl/_rels/workbook.xml.rels"), get("xl/sharedStrings.xml")]).then(function (r) {
      if (!r[0]) throw new Error("엑셀 파일(.xlsx)이 아니에요.");
      var shared = r[2] ? all(xml(r[2]), "si").map(richText) : [];
      var rels = {};
      if (r[1]) all(xml(r[1]), "Relationship").forEach(function (x) {
        var target = (x.getAttribute("Target") || "").replace(/^\//, "");
        rels[x.getAttribute("Id")] = target.indexOf("xl/") === 0 ? target : "xl/" + target;
      });
      var sheets = all(xml(r[0]), "sheet").map(function (s) {
        var rid = s.getAttribute("r:id") || s.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
        return { name: s.getAttribute("name"), path: rels[rid] || "" };
      }).filter(function (s) { return s.path && files[s.path]; });
      if (!sheets.length && files["xl/worksheets/sheet1.xml"]) sheets = [{ name: "Sheet1", path: "xl/worksheets/sheet1.xml" }];
      return Promise.all(sheets.map(function (s) {
        return get(s.path).then(function (t) { return { name: s.name, rows: sheetRows(t, shared) }; });
      }));
    });
  }

  /* ───────── 외부 도구 불러오기 ───────── */
  var scripts = {};
  function loadScript(url) {
    if (scripts[url]) return scripts[url];
    scripts[url] = new Promise(function (res, rej) {
      var s = document.createElement("script");
      s.src = url; s.async = true; s.crossOrigin = "anonymous";
      s.onload = function () { res(); };
      s.onerror = function () { delete scripts[url]; s.remove(); rej(new Error("도구를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.")); };
      document.head.appendChild(s);
    });
    return scripts[url];
  }
  function abs(url) { return new URL(url, global.location.href).href; }
  var pdfReady = null;
  // 저장소 파일 → cdnjs 순서로 불러 봐요
  function pdfLib() {
    if (pdfReady) return pdfReady;
    var tryAt = function (i) {
      if (i >= PDFJS_SOURCES.length) return Promise.reject(new Error("PDF 읽기 도구(pdf.js)를 불러오지 못했어요. 인터넷 연결을 확인하거나 엑셀·CSV 파일로 올려 주세요."));
      var src = PDFJS_SOURCES[i];
      return loadScript(abs(src.lib)).then(function () {
        var lib = global.pdfjsLib || global["pdfjs-dist/build/pdf"];
        if (!lib) throw new Error("no-lib");
        lib.GlobalWorkerOptions.workerSrc = abs(src.worker);
        pdfCmaps = abs(src.cmaps);
        return lib;
      }).catch(function () { return tryAt(i + 1); });
    };
    pdfReady = tryAt(0).catch(function (e) { pdfReady = null; throw e; });
    return pdfReady;
  }
  function openPdf(buf) {
    return pdfLib().then(function (lib) {
      // cMapUrl: 한글 글꼴(CID) PDF 의 글자를 바르게 읽으려면 필요해요
      return lib.getDocument({ data: new Uint8Array(buf.slice(0)), cMapUrl: pdfCmaps, cMapPacked: true }).promise;
    });
  }

  /* ───────── 글자 조각(x 위치가 있는) → 줄과 칸 ───────── */
  // pieces: [{ text, x0, x1, y, h }] (y 는 위에서 아래로 커지는 값) → [{ cells: [{ text, x0, x1 }] }]
  function piecesToLines(pieces) {
    var list = pieces.filter(function (p) { return clean(p.text); }).sort(function (a, b) { return a.y - b.y || a.x0 - b.x0; });
    var lines = [];
    list.forEach(function (p) {
      var tol = Math.max(2, (p.h || 10) * 0.5), line = lines[lines.length - 1];
      if (line && Math.abs(line.y - p.y) <= tol) line.items.push(p);
      else lines.push({ y: p.y, items: [p] });
    });
    return lines.map(function (line) {
      var items = line.items.sort(function (a, b) { return a.x0 - b.x0; }), cells = [], cur = null;
      items.forEach(function (p) {
        var len = Math.max(1, clean(p.text).length), cw = Math.max(1, (p.x1 - p.x0) / len), gapMin = Math.max(cw * 1.4, (p.h || 10) * 0.9);
        if (cur && p.x0 - cur.x1 <= gapMin) {
          cur.text += (p.x0 - cur.x1 > cw * 0.25 ? " " : "") + clean(p.text);
          cur.x1 = Math.max(cur.x1, p.x1);
        } else {
          cur = { text: clean(p.text), x0: p.x0, x1: p.x1 };
          cells.push(cur);
        }
      });
      return { cells: cells };
    });
  }
  // 줄들을 머리글 칸 위치에 맞춰 2차원 표로: 머리글 아래 줄의 글자는 가장 많이 겹치는 머리글 칸에 넣어요
  function linesToGrid(lines) {
    var at = -1, cols = null;
    for (var i = 0; i < lines.length; i++) {
      if (detectHeader(lines[i].cells.map(function (c) { return c.text; }))) { at = i; break; }
    }
    if (at < 0) return lines.map(function (l) { return l.cells.map(function (c) { return c.text; }); });
    var hc = lines[at].cells, centers = hc.map(function (c) { return (c.x0 + c.x1) / 2; });
    cols = hc.map(function (c, k) {
      return { from: k === 0 ? -Infinity : (centers[k - 1] + centers[k]) / 2, to: k === hc.length - 1 ? Infinity : (centers[k] + centers[k + 1]) / 2 };
    });
    var grid = [];
    lines.forEach(function (l, i) {
      if (i <= at) { grid.push(l.cells.map(function (c) { return c.text; })); return; }
      var row = hc.map(function () { return ""; });
      l.cells.forEach(function (c) {
        var best = 0, bestV = -Infinity;
        cols.forEach(function (col, k) {
          var a = Math.max(c.x0, col.from), b = Math.min(c.x1, col.to), v = b - a;
          if (v <= 0) v = -Math.min(Math.abs(c.x0 - col.to), Math.abs(c.x1 - col.from));
          if (v > bestV) { bestV = v; best = k; }
        });
        row[best] = row[best] ? row[best] + " " + c.text : c.text;
      });
      grid.push(row);
    });
    return grid;
  }

  /* ───────── PDF ───────── */
  function pdfPieces(doc) {
    var n = Math.min(doc.numPages, MAX_PDF_PAGES), chain = Promise.resolve(), out = [], offset = 0;
    for (var p = 1; p <= n; p++) (function (pn) {
      chain = chain.then(function () { return doc.getPage(pn); }).then(function (page) {
        var vp = page.getViewport({ scale: 1 });
        return page.getTextContent().then(function (tc) {
          tc.items.forEach(function (it) {
            if (!it.str || !clean(it.str)) return;
            var tr = it.transform, hgt = it.height || Math.abs(tr[3]) || 10;
            out.push({ text: it.str, x0: tr[4], x1: tr[4] + (it.width || 0), y: offset + (vp.height - tr[5]), h: hgt });
          });
          offset += vp.height + 50;
        });
      });
    })(p);
    return chain.then(function () { return out; });
  }
  function readPdf(buf) {
    return openPdf(buf).then(function (doc) {
      return pdfPieces(doc).then(function (pieces) { return { doc: doc, pieces: pieces }; });
    });
  }

  /* ───────── 사진 글자 읽기 (시험 기능) ───────── */
  var OCR_STEP = {
    "loading tesseract core": "도구 준비", "initializing tesseract": "도구 준비", "initialized tesseract": "도구 준비",
    "loading language traineddata": "글자 사전 받는 중", "loaded language traineddata": "글자 사전 준비",
    "initializing api": "도구 준비", "initialized api": "도구 준비", "recognizing text": "글자 읽는 중"
  };
  function ocrLines(data) {
    var lines = data.lines;
    if ((!lines || !lines.length) && data.blocks) {
      lines = [];
      (data.blocks || []).forEach(function (b) { (b.paragraphs || []).forEach(function (p) { (p.lines || []).forEach(function (l) { lines.push(l); }); }); });
    }
    if (lines && lines.length) {
      // 표 칸이 따로따로 읽혀도 낱말 위치(y)로 같은 줄을 다시 모아요
      var pieces = [];
      lines.forEach(function (l) {
        (l.words || []).forEach(function (w) {
          if (!w.bbox || !clean(w.text) || /^[|[\]{}()_\-=~.,:;'"`]+$/.test(clean(w.text))) return;
          pieces.push({ text: w.text, x0: w.bbox.x0, x1: w.bbox.x1, y: (w.bbox.y0 + w.bbox.y1) / 2, h: Math.max(8, w.bbox.y1 - w.bbox.y0) });
        });
      });
      if (pieces.length) return piecesToLines(pieces);
    }
    return str(data.text).split(/\r?\n/).filter(function (t) { return clean(t); }).map(function (t) {
      return { cells: t.split(/\s{2,}|\t/).map(function (x, i) { return { text: x, x0: i * 100, x1: i * 100 + 90 }; }) };
    });
  }
  // 머리글을 못 찾았을 때: 줄마다 앞 글자는 품목, 첫 숫자는 수량으로 어림해요
  function fromLines(lines) {
    var items = [];
    lines.forEach(function (l) {
      var t = clean(l.cells ? l.cells.map(function (c) { return c.text; }).join(" ") : l);
      var m = /^([^\d]{2,}?)\s+(\d[\d.,]*)\s*([^\d\s.,]{1,4})?/.exec(t);
      if (!m || isStopRow([m[1]])) return;
      // 앞뒤의 표 선(|, [ 등)만 떼요 (\W 는 한글까지 지워서 쓰지 않아요)
      var name = clean(m[1]).replace(/^[\s|[\]{}()<>:;,.'"`~!@#$%^&*_=+\\/-]+|[\s|[\]{}()<>:;,.'"`~!@#$%^&*_=+\\/-]+$/g, "");
      if (name.length < 2) return;
      items.push({ name: name, spec: "", qty: toNum(m[2]), unit: m[3] || "", price: "", amount: "", origin: "", mfgDate: "", expDate: "" });
    });
    return items;
  }
  /* 사진(또는 글자 없는 PDF)을 tesseract.js 로 읽어요 → Promise<parse 결과와 같은 모양>
   * onProgress(퍼센트, 단계 글자) */
  function ocr(file, opts, onProgress) {
    var o = opts || {}, say = onProgress || function () {};
    var isPdf = kindOf(file) === "pdf";
    say(0, "도구 불러오는 중");
    return loadScript(TESSERACT_URL).then(function () {
      if (!global.Tesseract || !Tesseract.createWorker) throw new Error("사진 글자 읽기 도구를 불러오지 못했어요.");
      return Tesseract.createWorker("kor+eng", 1, {
        logger: function (m) { if (m && m.status) say(Math.round((m.progress || 0) * 100), OCR_STEP[m.status] || "준비 중"); }
      }).then(function (worker) {
        // 표처럼 흩어진 글자를 읽는 방식(11)으로 읽고, 줄은 아래에서 위치로 다시 모아요
        return worker.setParameters({ tessedit_pageseg_mode: "11", preserve_interword_spaces: "1" }).then(function () { return worker; });
      });
    }, function () {
      throw new Error("사진 글자 읽기 도구(tesseract.js)를 불러오지 못했어요. 인터넷 연결을 확인하거나 ‘줄 추가’로 직접 적어 주세요.");
    }).then(function (worker) {
      var images = isPdf ? pdfImages(file) : Promise.resolve([file]);
      return images.then(function (list) {
        var lines = [], chain = Promise.resolve();
        list.forEach(function (img) {
          chain = chain.then(function () { return worker.recognize(img); }).then(function (res) { lines = lines.concat(ocrLines(res.data || {})); });
        });
        return chain.then(function () { return lines; });
      }).then(function (lines) {
        worker.terminate();
        return lines;
      }, function (e) { worker.terminate(); throw e; });
    }).then(function (lines) {
      var r = fromGrid(linesToGrid(lines), { date: o.date, fileName: file.name, exclude: o.exclude, loose: true });
      if (!r.items.length) {
        var guess = fromLines(lines);
        if (guess.length) {
          r.items = guess;
          r.warnings = ["머리글을 찾지 못해서 줄마다 품목과 수량을 어림했어요."];
        }
      }
      r.warnings.unshift("사진에서 읽은 글자는 틀릴 수 있어요. 품목·수량·날짜를 꼭 확인해 주세요.");
      r.kind = isPdf ? "pdf" : "image";
      r.fileName = file.name;
      r.needsOcr = false;
      say(100, "다 읽었어요");
      return r;
    });
  }
  // 글자 없는 PDF → 쪽마다 그림(canvas)
  function pdfImages(file) {
    return file.arrayBuffer().then(openPdf).then(function (doc) {
      var n = Math.min(doc.numPages, MAX_OCR_PAGES), out = [], chain = Promise.resolve();
      for (var p = 1; p <= n; p++) (function (pn) {
        chain = chain.then(function () { return doc.getPage(pn); }).then(function (page) {
          var vp = page.getViewport({ scale: 2 }), c = document.createElement("canvas");
          c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
          return page.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise.then(function () { out.push(c); });
        });
      })(p);
      return chain.then(function () { return out; });
    });
  }

  /* ───────── 파일 종류 ───────── */
  function kindOf(file) {
    var n = String(file && file.name || "").toLowerCase(), t = String(file && file.type || "").toLowerCase();
    if (/\.xlsx$|\.xlsm$/.test(n) || t.indexOf("spreadsheetml") >= 0) return "xlsx";
    if (/\.xls$/.test(n) || t === "application/vnd.ms-excel" && !/\.csv$/.test(n)) return "xls";
    if (/\.(csv|tsv|txt)$/.test(n) || t === "text/csv" || t === "text/plain") return "csv";
    if (/\.pdf$/.test(n) || t === "application/pdf") return "pdf";
    if (/^image\//.test(t) || /\.(jpe?g|png|gif|webp|bmp|heic|heif)$/.test(n)) return "image";
    return "";
  }

  /* ───────── 엑셀(.xlsx·.xls) 시트들 ───────── */
  // 이름은 .xls 인데 속은 .xlsx(ZIP)나 HTML 표인 파일도 있어서, 앞부분 글자를 보고 골라 읽어요
  function readSheets(buf, kind) {
    var b = new Uint8Array(buf);
    if (b[0] === 0x50 && b[1] === 0x4B) return readXlsx(buf);
    if (b[0] === 0xD0 && b[1] === 0xCF) {
      if (!global.XlsRead) return Promise.reject(new Error("예전 엑셀(.xls) 읽기 도구가 없어요. 화면을 새로 고쳐 주세요."));
      try { return Promise.resolve(global.XlsRead.read(buf).sheets.filter(function (s) { return !s.hidden; })); } catch (e) { return Promise.reject(e); }
    }
    var head = decodeText(buf.slice(0, Math.min(buf.byteLength, 2048))).replace(/^\ufeff/, "").trim().toLowerCase();
    if (head.charAt(0) === "<") return Promise.resolve(htmlSheets(decodeText(buf)));
    return Promise.reject(new Error(kind === "xls" ? "예전 엑셀(.xls) 파일이 아니에요. 업체에서 받은 파일을 그대로 올려 주세요." : "엑셀 파일(.xlsx)이 아니에요."));
  }
  // HTML 표 → 시트 (표마다 하나)
  function htmlSheets(text) {
    var doc = new DOMParser().parseFromString(text, "text/html");
    return Array.prototype.slice.call(doc.querySelectorAll("table")).map(function (t, i) {
      return { name: "표 " + (i + 1), rows: Array.prototype.slice.call(t.rows).map(function (tr) {
        return Array.prototype.slice.call(tr.cells).map(function (td) { return clean(td.textContent); });
      }) };
    });
  }
  // 시트들 → 결과: 고른 업체 양식 → (아니면) 알아본 업체 양식 → (아니면) 머리글 찾기
  function fromSheets(sheets, base, formatKey) {
    var VF = global.VendorFormats, want = VF && formatKey && formatKey !== "auto" ? VF.get(formatKey) : null, i, r;
    if (want && want.parse) {
      for (i = 0; i < sheets.length; i++) {
        r = want.parse(sheets[i].rows, base);
        if (r && r.items.length) return r;
      }
    }
    if (VF) {
      for (i = 0; i < sheets.length; i++) {
        var d = VF.detect(sheets[i].rows);
        if (!d || !d.def.parse || (want && d.def.key === want.key)) continue;
        r = d.def.parse(sheets[i].rows, base);
        if (r && r.items.length) {
          if (want) r.warnings.unshift("고른 업체(" + want.vendor + ")의 " + want.name + "가 아니라 " + d.def.name + " 양식이에요. 업체를 다시 확인해 주세요.");
          return r;
        }
      }
    }
    var results = sheets.map(function (s) { return fromGrid(s.rows, base); });
    var pick = results.filter(function (x) { return x.items.length; })[0] || results.filter(function (x) { return x.headerFound; })[0] || results[0];
    pick.format = "auto";
    if (want) pick.warnings.unshift(want.name + " 양식이 아니에요. " + want.vendor + "에서 받은 " + want.fileLabel + "인지 확인해 주세요." + (pick.items.length ? " 일반 거래명세서로 읽었어요." : ""));
    return pick;
  }

  /* 파일 하나 읽기 → Promise<{ kind, fileName, vendor, date, items, warnings, needsOcr, headerFound }>
   * opts: { date: 못 찾으면 쓸 날짜, exclude: [우리 기관 이름 …] } */
  function parse(file, opts) {
    var o = opts || {}, kind = kindOf(file);
    var base = { date: o.date, fileName: file && file.name, exclude: o.exclude };
    var done = function (r, extra) {
      r.kind = kind; r.fileName = file.name; r.needsOcr = false;
      Object.keys(extra || {}).forEach(function (k) { r[k] = extra[k]; });
      return r;
    };
    if (!file) return Promise.reject(new Error("파일이 없어요."));
    if (!kind) return Promise.reject(new Error("읽을 수 없는 파일이에요. 엑셀(.xlsx·.xls)·CSV·PDF·사진만 올릴 수 있어요."));
    if (kind === "image") {
      return Promise.resolve(done({ vendor: "", date: o.date || "", items: [], headerFound: false,
        warnings: ["사진은 글자를 바로 읽을 수 없어요. ‘사진 글자 읽기’를 눌러 보거나 ‘줄 추가’로 직접 적어 주세요."] }, { needsOcr: true }));
    }
    return file.arrayBuffer().then(function (buf) {
      if (kind === "csv") return done(fromSheets([{ rows: parseCsv(decodeText(buf)) }], base, o.format));
      if (kind === "xlsx" || kind === "xls") {
        return readSheets(buf, kind).then(function (sheets) {
          if (!sheets.length) throw new Error("엑셀 파일에 시트가 없어요.");
          return done(fromSheets(sheets, base, o.format));
        });
      }
      // PDF: 글자가 있으면 줄·칸으로 나눠 읽고, 없으면(스캔) 사진 글자 읽기를 권해요
      return readPdf(buf).then(function (got) {
        if (!got.pieces.length) {
          return done({ vendor: "", date: o.date || "", items: [], headerFound: false,
            warnings: ["글자가 없는 PDF예요(스캔한 문서). ‘사진 글자 읽기’를 눌러 보거나 ‘줄 추가’로 직접 적어 주세요."] }, { needsOcr: true });
        }
        var r = fromGrid(linesToGrid(piecesToLines(got.pieces)), { date: o.date, fileName: file.name, exclude: o.exclude, loose: true });
        if (got.doc.numPages > MAX_PDF_PAGES) r.warnings.push("앞쪽 " + MAX_PDF_PAGES + "쪽까지만 읽었어요.");
        return done(r);
      });
    });
  }

  global.InvoiceParse = {
    parse: parse, ocr: ocr, kindOf: kindOf,
    fromGrid: fromGrid, parseCsv: parseCsv, decodeText: decodeText, readXlsx: readXlsx,
    piecesToLines: piecesToLines, linesToGrid: linesToGrid, fromLines: fromLines,
    headerField: headerField, detectHeader: detectHeader, normDate: normDate, excelDate: excelDate, toNum: toNum,
    loadScript: loadScript, FIELDS: FIELDS, PDFJS_URL: PDFJS_URL, PDFJS_WORKER: PDFJS_WORKER, TESSERACT_URL: TESSERACT_URL
  };
})(window);
