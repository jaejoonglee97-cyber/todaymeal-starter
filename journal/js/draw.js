/* 식사제공/운영일지 — PDF 화면 그리기와 칸 위에 글자·사진 찍기
 * 칸 위치는 PDF 좌표(pt, 왼쪽 위가 0,0)로 저장하고, 그릴 때 scale을 곱합니다.
 */
(function (J) {
  const U = J.util;
  const FONT = '"IBM Plex Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  const PAD = 3; // 칸 안쪽 여백 (pt)

  // ---- PDF 열기·그리기 (pdf.js) ----
  const docs = new Map();
  const pageCache = new Map();

  function loadDoc(id, bytes) {
    if (!docs.has(id)) {
      docs.set(id, pdfjsLib.getDocument({ data: new Uint8Array(bytes.slice(0)), isEvalSupported: false }).promise);
    }
    return docs.get(id);
  }

  async function pageSizes(bytes) {
    const doc = await pdfjsLib.getDocument({ data: new Uint8Array(bytes.slice(0)), isEvalSupported: false }).promise;
    const out = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const v = (await doc.getPage(i)).getViewport({ scale: 1 });
      out.push({ w: v.width, h: v.height });
    }
    doc.destroy();
    return out;
  }

  /* 올린 PDF를 엽니다. 내부 목차(xref)가 어긋난 파일은 pdf.js가 못 여는 경우가 있어,
   * 그때는 pdf-lib로 다시 저장해 고친 뒤 엽니다. → { bytes, pages, repaired }
   */
  async function openUpload(buf) {
    try {
      return { bytes: buf, pages: await pageSizes(buf), repaired: false };
    } catch (first) {
      const doc = await PDFLib.PDFDocument.load(buf.slice(0), { ignoreEncryption: true, throwOnInvalidObject: false, updateMetadata: false });
      const fixed = (await doc.save()).buffer;
      return { bytes: fixed, pages: await pageSizes(fixed), repaired: true };
    }
  }

  async function renderPage(id, bytes, index, scale) {
    const key = `${id}|${index}|${scale.toFixed(3)}`;
    if (pageCache.has(key)) return pageCache.get(key);
    const job = (async () => {
      const page = await (await loadDoc(id, bytes)).getPage(index + 1);
      const vp = page.getViewport({ scale });
      const c = document.createElement('canvas');
      c.width = Math.round(vp.width);
      c.height = Math.round(vp.height);
      await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      return c;
    })();
    pageCache.set(key, job);
    return job;
  }

  function forget(id) {
    docs.delete(id);
    for (const k of [...pageCache.keys()]) if (k.startsWith(id + '|')) pageCache.delete(k);
  }

  // ---- 글자 배치 ----
  function wrap(ctx, text, maxW) {
    const lines = [];
    for (const para of String(text).split('\n')) {
      let line = '';
      for (const tok of para.split(/(\s+)/)) {
        if (!tok) continue;
        if (ctx.measureText(line + tok).width <= maxW) { line += tok; continue; }
        if (line.trim()) { lines.push(line.trimEnd()); line = ''; }
        if (/^\s+$/.test(tok)) continue;
        // 한 낱말이 칸보다 길면 글자 단위로 자릅니다
        for (const ch of tok) {
          if (line && ctx.measureText(line + ch).width > maxW) { lines.push(line); line = ''; }
          line += ch;
        }
      }
      lines.push(line.trimEnd());
    }
    return lines;
  }

  // 칸에 맞을 때까지 글자를 줄이고, 최소 크기에서도 넘치면 overflow
  function layout(ctx, text, m, s) {
    const maxW = (m.w - PAD * 2) * s;
    const maxH = (m.h - PAD * 2) * s;
    const lineHeight = 1.35;
    const max = m.fontSize || 10;
    const min = Math.min(m.minFontSize || 7, max);
    for (let size = max; size >= min - 0.01; size -= 0.5) {
      ctx.font = `400 ${size * s}px ${FONT}`;
      const lines = wrap(ctx, text, maxW);
      const lh = size * s * lineHeight;
      if (lines.length * lh <= maxH + 0.5) return { lines, size, lh, overflow: false };
    }
    ctx.font = `400 ${min * s}px ${FONT}`;
    const lh = min * s * lineHeight;
    const all = wrap(ctx, text, maxW);
    const fit = Math.max(1, Math.floor(maxH / lh));
    const lines = all.slice(0, fit);
    lines[fit - 1] = '(별지에 이어서 적었어요)';
    return { lines, size: min, lh, overflow: true };
  }

  function drawText(ctx, text, m, s, color) {
    const L = layout(ctx, text, m, s);
    ctx.font = `400 ${L.size * s}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textBaseline = 'middle';
    const align = m.align || 'left';
    ctx.textAlign = align;
    const x = align === 'center' ? (m.x + m.w / 2) * s : align === 'right' ? (m.x + m.w - PAD) * s : (m.x + PAD) * s;
    const blockH = L.lines.length * L.lh;
    const top = (m.valign || 'middle') === 'top' || L.overflow
      ? (m.y + PAD) * s
      : (m.y + m.h / 2) * s - blockH / 2;
    L.lines.forEach((line, i) => ctx.fillText(line, x, top + L.lh * (i + 0.5)));
    return L;
  }

  // 사진 여러 장이면 칸을 가로로 나눕니다
  function slots(m, n) {
    const gap = 4;
    const w = (m.w - PAD * 2 - gap * (n - 1)) / n;
    return Array.from({ length: n }, (_, i) => ({ x: m.x + PAD + i * (w + gap), y: m.y + PAD, w, h: m.h - PAD * 2 }));
  }

  function contain(imgW, imgH, box) {
    const r = Math.min(box.w / imgW, box.h / imgH);
    const w = imgW * r, h = imgH * r;
    return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
  }

  const STATUS_COLOR = {
    ok: '--success-fg', edited: '--success-fg', manual: '--warn-fg', over: '--warn-fg',
    empty: '--danger-fg', rest: '--ink-muted', off: '--ink-muted', unlinked: '--line'
  };

  /* 한 쪽의 칸들을 그립니다.
   * resolved[m.id] = { kind, text, images:[HTMLImageElement], status }
   * opts.images: 사진도 그릴지 (PDF 만들 때는 사진을 따로 넣음)
   * opts.highlight: 칸 상태를 테두리로 표시 (미리보기)
   */
  function drawPage(ctx, s, mappings, resolved, opts) {
    const ink = U.cssVar('--ink');
    const overflow = [];
    const statuses = {};
    for (const m of mappings) {
      const r = resolved[m.id];
      if (!r) continue;
      let status = r.status;
      if (status !== 'off' && status !== 'unlinked') {
        if (r.kind === 'image') {
          if (opts.images && r.images.length) {
            slots(m, r.images.length).forEach((slot, i) => {
              const img = r.images[i];
              const f = contain(img.naturalWidth, img.naturalHeight, slot);
              ctx.drawImage(img, f.x * s, f.y * s, f.w * s, f.h * s);
            });
          }
        } else if (r.text) {
          const L = drawText(ctx, r.text, m, s, ink);
          if (L.overflow) {
            status = 'over';
            overflow.push({ mappingId: m.id, label: J.fields.label(m.fieldKey), text: r.text });
          }
        }
      }
      statuses[m.id] = status;
      if (opts.highlight) {
        ctx.save();
        ctx.strokeStyle = U.cssVar(STATUS_COLOR[status] || '--line');
        ctx.lineWidth = Math.max(1, s * (opts.selected === m.id ? 2 : 1));
        if (status === 'off' || status === 'unlinked' || status === 'rest') ctx.setLineDash([4 * s, 3 * s]);
        ctx.strokeRect(m.x * s + 1, m.y * s + 1, m.w * s - 2, m.h * s - 2);
        ctx.restore();
      }
    }
    return { overflow, statuses };
  }

  const imgCache = new Map();
  function loadImage(src) {
    if (!imgCache.has(src)) {
      imgCache.set(src, new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = src;
      }));
    }
    return imgCache.get(src);
  }

  J.draw = { FONT, PAD, loadDoc, pageSizes, openUpload, renderPage, forget, wrap, layout, drawText, drawPage, slots, contain, loadImage };
})(window.Journal);
