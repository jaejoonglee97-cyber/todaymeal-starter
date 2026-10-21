/* meal/xls-read.js — 예전 엑셀(.xls, Excel 97–2003) 파일의 칸 글자를 읽어요 (XlsRead). 외부 라이브러리 없음.
 *
 *   XlsRead.read(arrayBuffer)   // → { sheets: [{ name, rows: [[칸, 칸, …], …] }] }   (칸: 글자 또는 숫자, 빈 칸은 "")
 *
 * 식자재 업체가 주는 검수서·거래명세서(.xls)를 읽으려고 만들었어요. 글자·숫자·날짜만 읽고 서식·그림은 읽지 않아요.
 * 파일 구조: OLE2 복합 문서 안의 'Workbook'(BIFF8) 또는 'Book'(BIFF5) 흐름 → 레코드를 차례로 읽어요.
 */
(function (global) {
  "use strict";

  var MAX_ROWS = 5000, MAX_COLS = 256;
  var END = 0xFFFFFFFE, FREE = 0xFFFFFFFF;

  function fail(msg) { throw new Error(msg || "예전 엑셀(.xls) 파일을 읽지 못했어요. 엑셀에서 ‘다른 이름으로 저장 → Excel 통합 문서(.xlsx)’로 바꿔 올려 주세요."); }

  /* ───────── OLE2 복합 문서 → 흐름(stream) ───────── */
  function ole(buf) {
    var v = new DataView(buf), b = new Uint8Array(buf);
    var sig = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];
    for (var i = 0; i < 8; i++) if (b[i] !== sig[i]) fail("예전 엑셀(.xls) 파일이 아니에요.");
    var ssz = 1 << v.getUint16(0x1E, true), msz = 1 << v.getUint16(0x20, true);
    var nFat = v.getUint32(0x2C, true), dirStart = v.getUint32(0x30, true), cutoff = v.getUint32(0x38, true);
    var miniFatStart = v.getUint32(0x3C, true), difStart = v.getUint32(0x44, true), nDif = v.getUint32(0x48, true);
    var off = function (s) { return 512 + s * ssz; };
    var sectorsTotal = Math.floor((buf.byteLength - 512) / ssz);
    // FAT 섹터 목록 (머리글 109개 + DIFAT 이어진 섹터)
    var fatSecs = [];
    for (i = 0; i < 109 && fatSecs.length < nFat; i++) fatSecs.push(v.getUint32(0x4C + i * 4, true));
    var d = difStart, guard = 0;
    while (fatSecs.length < nFat && d !== END && d !== FREE && d < sectorsTotal && guard++ < 10000) {
      for (i = 0; i < ssz / 4 - 1 && fatSecs.length < nFat; i++) fatSecs.push(v.getUint32(off(d) + i * 4, true));
      d = v.getUint32(off(d) + ssz - 4, true);
    }
    var fat = [];
    fatSecs.forEach(function (s) {
      if (s >= sectorsTotal) return;
      for (var k = 0; k < ssz / 4; k++) fat.push(v.getUint32(off(s) + k * 4, true));
    });
    function chain(start, table) {
      var out = [], s = start, n = 0;
      while (s !== END && s !== FREE && s < table.length && n++ < 100000) { out.push(s); s = table[s]; }
      return out;
    }
    function readBig(start, size) {
      var secs = chain(start, fat), out = new Uint8Array(secs.length * ssz);
      secs.forEach(function (s, k) { if (s < sectorsTotal) out.set(b.subarray(off(s), off(s) + ssz), k * ssz); });
      return size >= 0 ? out.subarray(0, Math.min(size, out.length)) : out;
    }
    // 디렉터리
    var dir = readBig(dirStart, -1), dv = new DataView(dir.buffer, dir.byteOffset, dir.byteLength), entries = [];
    for (var p = 0; p + 128 <= dir.length; p += 128) {
      var nameLen = dv.getUint16(p + 0x40, true), type = dir[p + 0x42];
      if (!type || nameLen < 2) continue;
      var name = "";
      for (var c = 0; c < nameLen / 2 - 1; c++) name += String.fromCharCode(dv.getUint16(p + c * 2, true));
      entries.push({ name: name, type: type, start: dv.getUint32(p + 0x74, true), size: dv.getUint32(p + 0x78, true) });
    }
    var root = entries.filter(function (e) { return e.type === 5; })[0];
    var miniFat = null, ministream = null;
    function stream(name) {
      var e = entries.filter(function (x) { return x.type === 2 && x.name.toLowerCase() === name.toLowerCase(); })[0];
      if (!e) return null;
      if (e.size >= cutoff || !root) return readBig(e.start, e.size);
      // 작은 흐름은 미니 섹터에 있어요
      if (!miniFat) {
        var mf = readBig(miniFatStart, -1), mv = new DataView(mf.buffer, mf.byteOffset, mf.byteLength);
        miniFat = [];
        for (var k = 0; k + 4 <= mf.length; k += 4) miniFat.push(mv.getUint32(k, true));
        ministream = readBig(root.start, root.size);
      }
      var secs = chain(e.start, miniFat), out = new Uint8Array(secs.length * msz);
      secs.forEach(function (s, k) { out.set(ministream.subarray(s * msz, s * msz + msz), k * msz); });
      return out.subarray(0, e.size);
    }
    return { stream: stream };
  }

  /* ───────── 숫자 ───────── */
  function rk(v) {
    var n;
    if (v & 0x02) n = v >> 2;
    else {
      var dv = new DataView(new ArrayBuffer(8));
      dv.setUint32(0, v & 0xFFFFFFFC, false); dv.setUint32(4, 0, false);
      n = dv.getFloat64(0, false);
    }
    return v & 0x01 ? n / 100 : n;
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function excelDate(serial, date1904) {
    var base = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
    var t = new Date(base + Math.round(serial * 86400) * 1000);
    var s = t.getUTCFullYear() + "-" + pad(t.getUTCMonth() + 1) + "-" + pad(t.getUTCDate());
    var hm = t.getUTCHours() * 60 + t.getUTCMinutes();
    return hm ? s + " " + pad(t.getUTCHours()) + ":" + pad(t.getUTCMinutes()) : s;
  }
  var DATE_FMT = { 14: 1, 15: 1, 16: 1, 17: 1, 18: 1, 19: 1, 20: 1, 21: 1, 22: 1, 45: 1, 46: 1, 47: 1, 27: 1, 30: 1, 31: 1, 36: 1, 50: 1, 57: 1 };
  function isDateFormat(code) {
    var s = String(code || "").replace(/"[^"]*"|\[[^\]]*\]|\\./g, "");
    return /[ymd]/i.test(s) && !/[#0?]/.test(s.replace(/[ymdhs]/gi, ""));
  }

  /* ───────── BIFF 레코드 → 시트 ───────── */
  function biff(data) {
    var dv = new DataView(data.buffer, data.byteOffset, data.byteLength), len = data.length;
    var recs = [];
    for (var p = 0; p + 4 <= len;) {
      var type = dv.getUint16(p, true), size = dv.getUint16(p + 2, true);
      if (p + 4 + size > len) break;
      recs.push({ type: type, off: p + 4, size: size, pos: p });
      p += 4 + size;
    }
    var biff8 = true, codepage = 1200, date1904 = false;
    var sst = [], xfs = [], fmts = {}, sheets = [];
    var latin = new TextDecoder("windows-1252"), cpDecoder = null;

    // 8비트 글자(BIFF5 또는 압축 문자열). BIFF8 압축 문자열은 Latin-1, BIFF5 는 기관 코드페이지(한글은 949).
    function bytes8(o, n) {
      if (!biff8 && codepage !== 1200 && codepage !== 1252) {
        if (!cpDecoder) { try { cpDecoder = new TextDecoder(codepage === 949 ? "euc-kr" : "windows-" + codepage); } catch (e) { cpDecoder = latin; } }
        return cpDecoder.decode(data.subarray(o, o + n));
      }
      return latin.decode(data.subarray(o, o + n));
    }
    function utf16(o, n) { var s = ""; for (var i = 0; i < n; i++) s += String.fromCharCode(dv.getUint16(o + i * 2, true)); return s; }

    // SST(공유 문자열): SST + 뒤따르는 CONTINUE 레코드를 한 줄로 이어 붙여 읽어요.
    // 글자가 CONTINUE 경계에서 끊기면 새 레코드 첫 바이트가 나머지 글자의 압축 여부(0=1바이트, 1=2바이트)예요.
    function readSst(i) {
      var parts = [data.subarray(recs[i].off + 8, recs[i].off + recs[i].size)];
      var total = dv.getUint32(recs[i].off + 4, true);
      for (var j = i + 1; j < recs.length && recs[j].type === 0x003C; j++) parts.push(data.subarray(recs[j].off, recs[j].off + recs[j].size));
      var size = parts.reduce(function (a, x) { return a + x.length; }, 0), flat = new Uint8Array(size), cuts = [], at = 0;
      parts.forEach(function (x, k) { if (k) cuts.push(at); flat.set(x, at); at += x.length; });
      var fv = new DataView(flat.buffer), pos = 0, ci = 0;
      var nextCut = function () { while (ci < cuts.length && cuts[ci] <= pos) ci++; return ci < cuts.length ? cuts[ci] : size; };
      for (var k = 0; k < total && pos + 3 <= size; k++) {
        var cch = fv.getUint16(pos, true), flags = flat[pos + 2]; pos += 3;
        var runs = 0, ext = 0;
        if (flags & 0x08) { runs = fv.getUint16(pos, true); pos += 2; }
        if (flags & 0x04) { ext = fv.getUint32(pos, true); pos += 4; }
        var hi = flags & 0x01, str = "", left = cch;
        while (left > 0 && pos < size) {
          var cut = nextCut(), room = cut - pos, take = Math.min(left, hi ? Math.floor(room / 2) : room);
          if (take > 0) {
            if (hi) { for (var c = 0; c < take; c++) str += String.fromCharCode(fv.getUint16(pos + c * 2, true)); }
            else str += latin.decode(flat.subarray(pos, pos + take));
            pos += take * (hi ? 2 : 1); left -= take;
          }
          if (left > 0 && pos === cut && cut < size) { hi = flat[pos] & 0x01; pos++; }
          else if (left > 0 && take === 0) break;
        }
        sst.push(str);
        pos += runs * 4 + ext;
      }
    }
    // 셀 안의 글자 (LABEL, STRING, 시트 이름)
    function xlString(o, lenBytes) {
      var n = lenBytes === 1 ? data[o] : dv.getUint16(o, true), q = o + lenBytes;
      if (!biff8) return bytes8(q, n);
      var flags = data[q]; q++;
      var runs = flags & 0x08 ? dv.getUint16(q, true) : 0; if (flags & 0x08) q += 2;
      if (flags & 0x04) q += 4;
      return flags & 0x01 ? utf16(q, n) : latin.decode(data.subarray(q, q + n));
    }

    // 1) 통합 문서 머리: 코드페이지, 날짜 체계, 서식, 시트 목록, 공유 문자열
    for (var i = 0; i < recs.length; i++) {
      var r = recs[i], o = r.off;
      if (r.type === 0x0809 && i === 0) biff8 = dv.getUint16(o, true) === 0x0600;
      else if (r.type === 0x0042) codepage = dv.getUint16(o, true);
      else if (r.type === 0x0022) date1904 = dv.getUint16(o, true) === 1;
      else if (r.type === 0x041E) fmts[dv.getUint16(o, true)] = biff8 ? xlString(o + 2, 2) : bytes8(o + 3, data[o + 2]);
      else if (r.type === 0x00E0) xfs.push(dv.getUint16(o + 2, true));
      else if (r.type === 0x0085) sheets.push({ name: biff8 ? xlString(o + 6, 1) : bytes8(o + 7, data[o + 6]), bof: dv.getUint32(o, true), hidden: data[o + 4] !== 0, kind: data[o + 5] });
      else if (r.type === 0x00FC) readSst(i);
    }
    function isDateXf(xf) {
      var f = xfs[xf];
      return f !== undefined && (DATE_FMT[f] || (fmts[f] !== undefined && isDateFormat(fmts[f])));
    }
    function num(n, xf) { return isDateXf(xf) && n > 0 && n < 2958466 ? excelDate(n, date1904) : n; }

    // 2) 시트마다 셀 읽기
    var out = [];
    sheets.forEach(function (sh) {
      if (sh.kind !== 0) return;   // 일반 워크시트만
      var start = -1;
      for (var k = 0; k < recs.length; k++) if (recs[k].pos === sh.bof) { start = k; break; }
      if (start < 0) return;
      var rows = [], lastFormula = null;
      var put = function (row, col, val) {
        if (row >= MAX_ROWS || col >= MAX_COLS) return;
        while (rows.length <= row) rows.push([]);
        var line = rows[row];
        while (line.length < col) line.push("");
        line[col] = val;
      };
      for (k = start + 1; k < recs.length; k++) {
        var rr = recs[k], q = rr.off, t = rr.type;
        if (t === 0x000A) break;   // 시트 끝
        if (t === 0x00FD) put(dv.getUint16(q, true), dv.getUint16(q + 2, true), sst[dv.getUint32(q + 6, true)] || "");
        else if (t === 0x0204) put(dv.getUint16(q, true), dv.getUint16(q + 2, true), xlString(q + 6, 2));
        else if (t === 0x00D6) put(dv.getUint16(q, true), dv.getUint16(q + 2, true), xlString(q + 6, 2));   // RSTRING
        else if (t === 0x0203) put(dv.getUint16(q, true), dv.getUint16(q + 2, true), num(dv.getFloat64(q + 6, true), dv.getUint16(q + 4, true)));
        else if (t === 0x027E) put(dv.getUint16(q, true), dv.getUint16(q + 2, true), num(rk(dv.getUint32(q + 6, true)), dv.getUint16(q + 4, true)));
        else if (t === 0x00BD) {
          var row = dv.getUint16(q, true), c0 = dv.getUint16(q + 2, true), cn = (rr.size - 6) / 6;
          for (var m = 0; m < cn; m++) put(row, c0 + m, num(rk(dv.getUint32(q + 4 + m * 6 + 2, true)), dv.getUint16(q + 4 + m * 6, true)));
        } else if (t === 0x0006) {
          var fr = dv.getUint16(q, true), fc = dv.getUint16(q + 2, true);
          if (dv.getUint16(q + 12, true) === 0xFFFF) {
            var kind = data[q + 6];
            if (kind === 0) lastFormula = { row: fr, col: fc };     // 글자 결과는 다음 STRING 레코드에
            else if (kind === 1) put(fr, fc, data[q + 8] ? "TRUE" : "FALSE");
            else put(fr, fc, "");
          } else put(fr, fc, num(dv.getFloat64(q + 6, true), dv.getUint16(q + 4, true)));
        } else if (t === 0x0207 && lastFormula) {
          put(lastFormula.row, lastFormula.col, xlString(q, 2)); lastFormula = null;
        } else if (t === 0x0205) {
          if (!data[q + 7]) put(dv.getUint16(q, true), dv.getUint16(q + 2, true), data[q + 6] ? "TRUE" : "FALSE");
        }
      }
      out.push({ name: sh.name, hidden: sh.hidden, rows: rows });
    });
    return out;
  }

  function read(buf) {
    var doc = ole(buf);
    var wb = doc.stream("Workbook") || doc.stream("Book");
    if (!wb) fail("엑셀 통합 문서를 찾지 못했어요. 파일이 깨졌거나 암호가 걸려 있을 수 있어요.");
    var sheets = biff(wb);
    if (!sheets.length) fail("엑셀 파일에 읽을 시트가 없어요.");
    return { sheets: sheets };
  }

  global.XlsRead = { read: read, _rk: rk, _excelDate: excelDate };
})(window);
