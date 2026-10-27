/* xlsx-lite.js — 외부 라이브러리 없이 .xlsx 파일을 만드는 작은 도구 (인터넷이 막힌 PC에서도 동작).
 *
 * 사용법:
 *   XlsxLite.download("파일이름.xlsx", [{
 *     name: "시트이름",
 *     rows: [[{ v: "제목", s: "title" }], ["경로식당", 1200000]],
 *     cols: [20, 14],             // 칸 너비(글자 수), 생략 가능
 *     merges: ["A1:F1"],          // 셀 병합, 생략 가능
 *     heights: { 10: 36 },        // 줄 높이(0부터 센 줄 번호: 포인트), 생략 가능
 *     header: 1                   // 맨 위 몇 줄을 굵게 할지 (스타일 없는 칸만). 생략하면 0
 *   }]);
 *
 * 칸 값: 글자·숫자를 그대로 넣거나 { v: 값, s: 스타일 } 로 넣습니다.
 *   스타일: "title"(큰 제목) "head"(열 이름) "cell"(테두리 칸) "total"(테두리+굵게)
 *           "pct" / "pct-total"(소수 1자리) "sign"(결재란) "bold"
 *   예전 방식 { v: 값, b: true } 는 "bold"와 같습니다.
 */
(function (global) {
  "use strict";

  var CRC_TABLE = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    var c = 0xffffffff;
    for (var i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  // 압축하지 않는(store) ZIP 만들기
  function zip(files) {
    var enc = new TextEncoder();
    var locals = [], centrals = [], offset = 0;
    files.forEach(function (f) {
      var name = enc.encode(f.name);
      var data = enc.encode(f.data);
      var crc = crc32(data);
      var lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true);
      lh.setUint16(4, 20, true);
      lh.setUint16(6, 0x0800, true); // 파일 이름 UTF-8
      lh.setUint16(12, 0x21, true);  // 1980-01-01
      lh.setUint32(14, crc, true);
      lh.setUint32(18, data.length, true);
      lh.setUint32(22, data.length, true);
      lh.setUint16(26, name.length, true);
      locals.push(new Uint8Array(lh.buffer), name, data);

      var ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true);
      ch.setUint16(4, 20, true);
      ch.setUint16(6, 20, true);
      ch.setUint16(8, 0x0800, true);
      ch.setUint16(14, 0x21, true);
      ch.setUint32(16, crc, true);
      ch.setUint32(20, data.length, true);
      ch.setUint32(24, data.length, true);
      ch.setUint16(28, name.length, true);
      ch.setUint32(42, offset, true);
      centrals.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + data.length;
    });
    var cdSize = centrals.reduce(function (s, a) { return s + a.length; }, 0);
    var end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true);
    end.setUint32(16, offset, true);
    return new Blob(locals.concat(centrals, [new Uint8Array(end.buffer)]), {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    });
  }

  function esc(s) {
    return String(s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
  }

  function colName(i) {
    var s = "";
    for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
    return s;
  }

  /* 스타일 표 (cellXfs 순서)
   * 글꼴: 0 기본, 1 굵게, 2 큰 제목 / 테두리: 0 없음, 1 가는 선
   * 숫자 서식: 0 일반, 3 #,##0, 164 0.0
   */
  var XF = [
    { font: 0, border: 0, num: 0 },                          // 0 기본
    { font: 1, border: 0, num: 0 },                          // 1 bold
    { font: 0, border: 0, num: 3 },                          // 2 숫자
    { font: 1, border: 0, num: 3 },                          // 3 굵은 숫자
    { font: 2, border: 0, num: 0, align: "center" },         // 4 title
    { font: 1, border: 1, num: 0, align: "center", wrap: 1 },// 5 head
    { font: 0, border: 1, num: 0, wrap: 1 },                 // 6 cell 글자
    { font: 0, border: 1, num: 3 },                          // 7 cell 숫자
    { font: 1, border: 1, num: 0 },                          // 8 total 글자
    { font: 1, border: 1, num: 3 },                          // 9 total 숫자
    { font: 0, border: 1, num: 164 },                        // 10 pct
    { font: 1, border: 1, num: 164 },                        // 11 pct-total
    { font: 1, border: 1, num: 0, align: "center", valign: "center" } // 12 sign
  ];
  function xfIndex(style, isNum) {
    switch (style) {
      case "title": return 4;
      case "head": return 5;
      case "cell": return isNum ? 7 : 6;
      case "total": return isNum ? 9 : 8;
      case "pct": return 10;
      case "pct-total": return 11;
      case "sign": return 12;
      case "bold": return isNum ? 3 : 1;
      default: return isNum ? 2 : 0;
    }
  }

  function cellXml(ref, cell, headerRow) {
    var v = cell, s = headerRow ? "bold" : "";
    if (cell !== null && typeof cell === "object") {
      v = cell.v;
      s = cell.s || (cell.b ? "bold" : s);
    }
    var isNum = typeof v === "number" && isFinite(v);
    var xf = xfIndex(s, isNum);
    var sAttr = xf ? ' s="' + xf + '"' : "";
    if (v === null || v === undefined || v === "") return xf ? '<c r="' + ref + '"' + sAttr + "/>" : "";
    if (isNum) return '<c r="' + ref + '"' + sAttr + "><v>" + v + "</v></c>";
    return '<c r="' + ref + '" t="inlineStr"' + sAttr + '><is><t xml:space="preserve">' + esc(v) + "</t></is></c>";
  }

  function sheetXml(sheet) {
    var header = sheet.header || 0;
    var heights = sheet.heights || {};
    var cols = sheet.cols && sheet.cols.length
      ? "<cols>" + sheet.cols.map(function (w, i) {
          return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>';
        }).join("") + "</cols>"
      : "";
    var rows = sheet.rows.map(function (row, r) {
      var ht = heights[r] ? ' ht="' + heights[r] + '" customHeight="1"' : "";
      return '<row r="' + (r + 1) + '"' + ht + ">" + (row || []).map(function (cell, c) {
        return cellXml(colName(c) + (r + 1), cell, r < header);
      }).join("") + "</row>";
    }).join("");
    var merges = sheet.merges && sheet.merges.length
      ? '<mergeCells count="' + sheet.merges.length + '">' + sheet.merges.map(function (m) { return '<mergeCell ref="' + m + '"/>'; }).join("") + "</mergeCells>"
      : "";
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      cols + "<sheetData>" + rows + "</sheetData>" + merges + "</worksheet>";
  }

  function stylesXml() {
    var border = '<border><left style="thin"><color auto="1"/></left><right style="thin"><color auto="1"/></right>' +
      '<top style="thin"><color auto="1"/></top><bottom style="thin"><color auto="1"/></bottom><diagonal/></border>';
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<numFmts count="1"><numFmt numFmtId="164" formatCode="0.0"/></numFmts>' +
      '<fonts count="3"><font><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="16"/><name val="맑은 고딕"/></font></fonts>' +
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
      '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>' + border + "</borders>" +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="' + XF.length + '">' + XF.map(function (x) {
        var al = x.align || x.valign || x.wrap
          ? '<alignment' + (x.align ? ' horizontal="' + x.align + '"' : "") + ' vertical="' + (x.valign || "center") + '"' + (x.wrap ? ' wrapText="1"' : "") + "/>"
          : "";
        return '<xf numFmtId="' + x.num + '" fontId="' + x.font + '" fillId="0" borderId="' + x.border + '" xfId="0"' +
          (x.num ? ' applyNumberFormat="1"' : "") + (x.font ? ' applyFont="1"' : "") + (x.border ? ' applyBorder="1"' : "") +
          (al ? ' applyAlignment="1">' + al + "</xf>" : "/>");
      }).join("") + "</cellXfs>" +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  }

  function build(sheets) {
    var used = {};
    var names = sheets.map(function (s, i) {
      var n = String(s.name || "Sheet" + (i + 1)).replace(/[\\\/\?\*\[\]:]/g, " ").slice(0, 31);
      while (used[n]) n = n.slice(0, 28) + "_" + i;
      used[n] = true;
      return n;
    });
    var files = [
      { name: "[Content_Types].xml", data:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        sheets.map(function (_, i) {
          return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>';
        }).join("") + "</Types>" },
      { name: "_rels/.rels", data:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        "</Relationships>" },
      { name: "xl/workbook.xml", data:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
        names.map(function (n, i) { return '<sheet name="' + esc(n) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join("") +
        "</sheets></workbook>" },
      { name: "xl/_rels/workbook.xml.rels", data:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        sheets.map(function (_, i) {
          return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>';
        }).join("") +
        '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        "</Relationships>" },
      { name: "xl/styles.xml", data: stylesXml() }
    ];
    sheets.forEach(function (s, i) { files.push({ name: "xl/worksheets/sheet" + (i + 1) + ".xml", data: sheetXml(s) }); });
    return zip(files);
  }

  function download(filename, sheets) {
    var url = URL.createObjectURL(build(sheets));
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  global.XlsxLite = { build: build, download: download, colName: colName };
})(window);
