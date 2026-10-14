/* xlsx-read.js — 올린 엑셀(.xlsx) 파일에서 시트 모양(칸 글자, 병합)을 읽습니다. 외부 라이브러리 없음.
 *
 *   XlsxRead.read(file).then(function (book) {
 *     book.sheets[0]  // { name, rows, cols, cells: { "A1": "글자", ... }, merges: ["A1:G1", ...] }
 *   });
 *
 * 서식(글꼴·색·테두리)은 읽지 않고 글자와 병합만 읽습니다. 화면에 양식 모양을 보여 주는 용도입니다.
 */
(function (global) {
  "use strict";

  var MAX_ROWS = 60, MAX_COLS = 20;

  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }

  // ZIP 목록 읽기 (중앙 디렉터리 기준)
  function listZip(bytes) {
    var end = -1;
    for (var i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
      if (u32(bytes, i) === 0x06054b50) { end = i; break; }
    }
    if (end < 0) throw new Error("엑셀 파일(.xlsx)이 아니에요.");
    var count = u16(bytes, end + 10), off = u32(bytes, end + 16), out = {};
    var dec = new TextDecoder();
    for (var n = 0; n < count; n++) {
      var method = u16(bytes, off + 10), size = u32(bytes, off + 20);
      var nameLen = u16(bytes, off + 28), extraLen = u16(bytes, off + 30), commentLen = u16(bytes, off + 32);
      var local = u32(bytes, off + 42);
      var name = dec.decode(bytes.subarray(off + 46, off + 46 + nameLen));
      out[name] = { method: method, size: size, local: local };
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
  function all(doc, tag) { return Array.prototype.slice.call(doc.getElementsByTagNameNS("*", tag)); }
  function textOf(node) { return all(node, "t").map(function (t) { return t.textContent; }).join(""); }

  function colIndex(letters) {
    var n = 0;
    for (var i = 0; i < letters.length; i++) n = n * 26 + (letters.charCodeAt(i) - 64);
    return n - 1;
  }
  function splitRef(ref) {
    var m = /^([A-Z]+)(\d+)$/.exec(ref);
    return m ? { c: colIndex(m[1]), r: Number(m[2]) - 1 } : null;
  }

  function parseSheet(text, shared, name) {
    var doc = xml(text), cells = {}, maxR = 0, maxC = 0;
    all(doc, "c").forEach(function (c) {
      var ref = c.getAttribute("r"), pos = splitRef(ref || "");
      if (!pos || pos.r >= MAX_ROWS || pos.c >= MAX_COLS) return;
      var t = c.getAttribute("t"), v = all(c, "v")[0], val = "";
      if (t === "s" && v) val = shared[Number(v.textContent)] || "";
      else if (t === "inlineStr") val = textOf(c);
      else if (v) val = v.textContent;
      if (val === "") return;
      cells[ref] = val;
      maxR = Math.max(maxR, pos.r + 1); maxC = Math.max(maxC, pos.c + 1);
    });
    var merges = all(doc, "mergeCell").map(function (m) { return m.getAttribute("ref"); }).filter(function (ref) {
      var a = splitRef(ref.split(":")[0]);
      return a && a.r < MAX_ROWS && a.c < MAX_COLS;
    });
    merges.forEach(function (ref) {
      var b = splitRef(ref.split(":")[1] || ref);
      if (b) { maxR = Math.max(maxR, Math.min(b.r + 1, MAX_ROWS)); maxC = Math.max(maxC, Math.min(b.c + 1, MAX_COLS)); }
    });
    return { name: name, rows: Math.max(maxR, 1), cols: Math.max(maxC, 1), cells: cells, merges: merges };
  }

  function read(file) {
    return file.arrayBuffer().then(function (buf) {
      var bytes = new Uint8Array(buf), files = listZip(bytes);
      var get = function (p) { return files[p] ? readEntry(bytes, files[p]) : Promise.resolve(""); };
      return Promise.all([get("xl/workbook.xml"), get("xl/_rels/workbook.xml.rels"), get("xl/sharedStrings.xml")]).then(function (r) {
        if (!r[0]) throw new Error("엑셀 파일(.xlsx)이 아니에요.");
        var shared = r[2] ? all(xml(r[2]), "si").map(textOf) : [];
        var rels = {};
        all(xml(r[1]), "Relationship").forEach(function (x) {
          var target = x.getAttribute("Target").replace(/^\//, "");
          rels[x.getAttribute("Id")] = target.indexOf("xl/") === 0 ? target : "xl/" + target;
        });
        var sheets = all(xml(r[0]), "sheet").map(function (s) {
          var rid = s.getAttribute("r:id") || s.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
          return { name: s.getAttribute("name"), path: rels[rid] };
        });
        return Promise.all(sheets.map(function (s) { return get(s.path).then(function (t) { return parseSheet(t, shared, s.name); }); }))
          .then(function (parsed) { return { sheets: parsed }; });
      });
    });
  }

  global.XlsxRead = { read: read, splitRef: splitRef, colIndex: colIndex };
})(window);
