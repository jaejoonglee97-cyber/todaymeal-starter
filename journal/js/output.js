/* 식사제공/운영일지 — PDF 만들기
 * 빈 양식 쪽을 그대로 복사하고, 그 위에 글자(고해상도 투명 그림)와 사진을 얹습니다.
 * 한글 글꼴을 PDF에 넣지 않아도 브라우저 글꼴로 글자가 깨지지 않습니다.
 */
(function (J) {
  const U = J.util;
  const TEXT_SCALE = 2.5; // 글자 그림 해상도 (1pt = 2.5px, 약 180dpi)

  async function build(tpl, pageList, checked, overrides, onProgress) {
    const { PDFDocument } = PDFLib;
    const src = await PDFDocument.load(tpl.pdf.slice(0));
    const out = await PDFDocument.create();
    const overflowAll = [];
    const embedded = new Map();

    const embedImage = async (srcUrl) => {
      if (!embedded.has(srcUrl)) {
        const bytes = U.dataUrlToBytes(srcUrl);
        embedded.set(srcUrl, srcUrl.startsWith('data:image/png') ? out.embedPng(bytes) : out.embedJpg(bytes));
      }
      return embedded.get(srcUrl);
    };

    for (let i = 0; i < pageList.length; i++) {
      const pg = pageList[i];
      const [copy] = await out.copyPages(src, [pg.pageIndex]);
      out.addPage(copy);
      const { width: W, height: H } = copy.getSize();
      const maps = tpl.mappings.filter((m) => m.page === pg.pageIndex);
      const resolved = await J.engine.resolvePage(tpl, pg, checked, overrides);

      const cv = document.createElement('canvas');
      cv.width = Math.ceil(W * TEXT_SCALE);
      cv.height = Math.ceil(H * TEXT_SCALE);
      const res = J.draw.drawPage(cv.getContext('2d'), TEXT_SCALE, maps, resolved, { images: false });
      res.overflow.forEach((o) => overflowAll.push(Object.assign({ date: pg.date, program: pg.program }, o)));
      const png = await out.embedPng(await U.canvasToBytes(cv, 'image/png'));
      copy.drawImage(png, { x: 0, y: 0, width: W, height: H });

      for (const m of maps) {
        const r = resolved[m.id];
        if (!r || r.kind !== 'image' || r.status === 'off' || !r.images.length) continue;
        const boxes = J.draw.slots(m, r.images.length);
        for (let k = 0; k < r.images.length; k++) {
          const img = await embedImage(r.images[k].src);
          const f = J.draw.contain(img.width, img.height, boxes[k]);
          copy.drawImage(img, { x: f.x, y: H - f.y - f.h, width: f.w, height: f.h });
        }
      }
      if (onProgress) onProgress(i + 1, pageList.length);
      await U.nextFrame();
    }

    if (overflowAll.length) await addContinuation(out, overflowAll);
    return out.save();
  }

  // 별지: 칸에 다 들어가지 않은 글을 뒤쪽에 이어서 적습니다
  async function addContinuation(out, items) {
    const W = 595.28, H = 841.89, S = TEXT_SCALE, M = 50;
    const ink = U.cssVar('--ink');
    let cv, ctx, y, page;

    const newPage = () => {
      if (cv) flush.push(cv);
      cv = document.createElement('canvas');
      cv.width = Math.ceil(W * S); cv.height = Math.ceil(H * S);
      ctx = cv.getContext('2d');
      ctx.fillStyle = ink;
      ctx.textBaseline = 'top';
      ctx.font = `700 ${15 * S}px ${J.draw.FONT}`;
      ctx.fillText('별지 · 칸에 다 들어가지 않은 내용', M * S, M * S);
      y = M + 30;
    };
    const flush = [];
    newPage();

    for (const it of items) {
      const where = `${U.short(it.date)}${it.program ? ' · ' + J.fields.program(it.program).short : ''} · ${it.label}`;
      ctx.font = `400 ${10 * S}px ${J.draw.FONT}`;
      const lines = J.draw.wrap(ctx, it.text, (W - M * 2) * S);
      const need = 18 + lines.length * 14 + 14;
      if (y + Math.min(need, 120) > H - M) newPage();
      ctx.font = `700 ${11 * S}px ${J.draw.FONT}`;
      ctx.fillText(where, M * S, y * S);
      y += 18;
      ctx.font = `400 ${10 * S}px ${J.draw.FONT}`;
      for (const line of lines) {
        if (y + 14 > H - M) { newPage(); ctx.font = `400 ${10 * S}px ${J.draw.FONT}`; }
        ctx.fillText(line, M * S, y * S);
        y += 14;
      }
      y += 14;
    }
    flush.push(cv);

    for (const c of flush) {
      page = out.addPage([W, H]);
      const png = await out.embedPng(await U.canvasToBytes(c, 'image/png'));
      page.drawImage(png, { x: 0, y: 0, width: W, height: H });
    }
  }

  // 내려받기: claude.ai 미리보기에서는 downloads 기능, 그 밖에서는 브라우저 내려받기 (PDF·JSON)
  let downloadsPromise = null;
  function downloads() {
    if (!downloadsPromise) {
      downloadsPromise = window.claude && typeof window.claude.use === 'function'
        ? window.claude.use('downloads').catch(() => null)
        : Promise.resolve(null);
    }
    return downloadsPromise;
  }

  async function save(filename, bytes, type) {
    const blob = new Blob([bytes], { type: type || 'application/pdf' });
    const dl = await downloads();
    if (dl) {
      try {
        await dl.save({ filename, data: blob });
        return 'saved';
      } catch (e) {
        if (e && e.code === 'declined') return 'declined';
        if (e && e.code === 'rate_limited') return 'busy';
        if (e && !['unavailable', 'not_granted', 'capability_disabled', 'capability_removed'].includes(e.code)) throw e;
      }
    }
    const url = URL.createObjectURL(blob);
    const a = U.el('a', { href: url, download: filename });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    return 'saved';
  }

  J.output = { build, save, downloads };
})(window.Journal);
