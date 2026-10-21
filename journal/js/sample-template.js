/* 식사제공/운영일지 — 시험용 빈 양식
 * 기관의 빈 양식 PDF를 받기 전까지 개발·시연에 쓰는 양식입니다. 실제 기관 양식이 아닙니다.
 * 표 선은 PDF 선으로, 한글 제목 글자는 그림으로 넣고, 칸 연결도 미리 해 둡니다.
 */
(function (J) {
  const W = 595.28, H = 841.89;
  const L = 40, R = 555, LABEL_W = 90, VX = L + LABEL_W, VW = R - VX;

  // 칸: label = 미리 찍힌 글자 / field = 연결할 항목 (빈 칸)
  function cells() {
    const c = [];
    const label = (x, y, w, h, text, fill) => c.push({ x, y, w, h, label: text, fill });
    const field = (x, y, w, h, fieldKey, opt) => c.push(Object.assign({ x, y, w, h, fieldKey }, opt));

    label(L, 95, LABEL_W, 26, '일   시', true);
    field(VX, 95, VW, 26, 'journal.date', { align: 'center', format: 'spaced', fontSize: 11 });

    label(L, 121, LABEL_W, 110, '현   황', true);
    const cols = [[VX, 105, '구 분'], [VX + 105, 107, '금일실적'], [VX + 212, 107, '금월실적'], [VX + 319, 106, '실적누계']];
    cols.forEach(([x, w, t]) => label(x, 121, w, 22, t, true));
    [['dining', '경로식당'], ['sidedish', '밑반찬배달'], ['lunchbox', '도시락배달'], ['sum', '합   계']].forEach(([p, name], i) => {
      const y = 143 + i * 22;
      label(cols[0][0], y, cols[0][1], 22, name, p === 'sum');
      ['today', 'month', 'total'].forEach((t, k) => field(cols[k + 1][0], y, cols[k + 1][1], 22, `meal.${p}.${t}`, { align: 'center', fontSize: 10.5 }));
    });

    label(L, 231, LABEL_W, 66, '금일메뉴', true);
    [['dining', '경로식당'], ['sidedish', '밑반찬'], ['lunchbox', '도시락']].forEach(([p, name], i) => {
      const y = 231 + i * 22;
      label(VX, y, 75, 22, name);
      field(VX + 75, y, VW - 75, 22, `menu.${p}`, { fontSize: 9.5, minFontSize: 7 });
    });

    label(L, 297, LABEL_W, 150, '메뉴 사진', true);
    const colW = VW / 3;
    [['dining', '경로식당'], ['sidedish', '밑반찬'], ['lunchbox', '도시락']].forEach(([p, name], i) => {
      label(VX + i * colW, 297, colW, 16, name);
      field(VX + i * colW, 313, colW, 134, `photo.${p}`);
    });

    label(L, 447, LABEL_W, 80, '수행인력\n현   황', true);
    field(VX, 447, VW, 80, 'staff.sum', { valign: 'top', fontSize: 9, minFontSize: 6.5 });

    label(L, 527, LABEL_W, 80, '미이용·\n미수령 사유', true);
    label(VX, 527, VW / 2, 16, '경로식당 미이용');
    label(VX + VW / 2, 527, VW / 2, 16, '도시락·밑반찬 미수령');
    field(VX, 543, VW / 2, 64, 'absence.dining', { valign: 'top', fontSize: 9, minFontSize: 6.5 });
    field(VX + VW / 2, 543, VW / 2, 64, 'absence.delivery', { valign: 'top', fontSize: 9, minFontSize: 6.5 });

    label(L, 607, LABEL_W, 120, '운영사항', true);
    field(VX, 607, VW, 120, 'journal.notes', { valign: 'top', fontSize: 9.5, minFontSize: 7.5 });

    label(L, 727, LABEL_W, 50, '기타사항', true);
    field(VX, 727, VW, 50, 'manual', { valign: 'top', fontSize: 9.5 });
    return c;
  }

  async function build() {
    const { PDFDocument, rgb } = PDFLib;
    const doc = await PDFDocument.create();
    const page = doc.addPage([W, H]);
    const all = cells();
    const tok = (name) => {
      const h = J.util.cssVar(name).replace('#', '');
      return rgb(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255);
    };

    // 표 선 (PDF 선)
    for (const c of all) {
      page.drawRectangle({
        x: c.x, y: H - c.y - c.h, width: c.w, height: c.h,
        borderColor: tok('--ink'), borderWidth: 0.7,
        color: c.fill ? tok('--cream-100') : undefined
      });
    }

    // 한글 글자 (그림)
    await document.fonts.load(`700 20px ${J.draw.FONT}`);
    await document.fonts.load(`400 10px ${J.draw.FONT}`);
    const S = 3;
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(W * S); cv.height = Math.ceil(H * S);
    const x = cv.getContext('2d');
    x.fillStyle = J.util.cssVar('--ink');
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.font = `700 ${20 * S}px ${J.draw.FONT}`;
    x.fillText('급식지원 사업 운영일지', (W / 2) * S, 44 * S);
    x.font = `400 ${8 * S}px ${J.draw.FONT}`;
    x.textAlign = 'left';
    x.fillText('시험용 양식 · 실제 기관 양식이 아니에요', L * S, 77 * S);
    x.textAlign = 'center';
    for (const c of all.filter((c) => c.label)) {
      const small = c.h <= 16;
      x.font = `${c.fill ? 700 : 500} ${(small ? 8 : 9.5) * S}px ${J.draw.FONT}`;
      const lines = c.label.split('\n');
      const lh = (small ? 9 : 12) * S;
      lines.forEach((line, i) => x.fillText(line, (c.x + c.w / 2) * S, (c.y + c.h / 2) * S + (i - (lines.length - 1) / 2) * lh));
    }
    const png = await doc.embedPng(await J.util.canvasToBytes(cv, 'image/png'));
    page.drawImage(png, { x: 0, y: 0, width: W, height: H });
    const pdf = (await doc.save()).buffer;

    const mappings = all.filter((c) => c.fieldKey).map((c, i) => ({
      id: `m${i + 1}`,
      page: 0,
      x: c.x, y: c.y, w: c.w, h: c.h,
      fieldKey: c.fieldKey,
      fontSize: c.fontSize || 10,
      minFontSize: c.minFontSize || 7,
      align: c.align || 'left',
      valign: c.valign || 'middle',
      format: c.format || ''
    }));
    // 칸 밖 위치: 사업 표시, 바닥글 기관명
    mappings.push({ id: 'm-mark', page: 0, x: 255, y: 68, w: 300, h: 20, fieldKey: 'journal.programMark', fontSize: 10.5, minFontSize: 8, align: 'right', valign: 'middle', format: 'square' });
    mappings.push({ id: 'm-org', page: 0, x: 300, y: 782, w: 255, h: 18, fieldKey: 'org.name', fontSize: 9.5, minFontSize: 8, align: 'right', valign: 'middle', format: '' });

    return {
      id: 'sample',
      sample: true,
      name: '시험용 운영일지 (하루 1쪽, 모든 사업)',
      unit: 'day_all',
      programs: ['dining', 'sidedish', 'lunchbox'],
      pdf,
      pages: [{ w: W, h: H }],
      mappings,
      updatedAt: new Date().toISOString()
    };
  }

  J.sample = { build, VERSION: 1 };
})(window.Journal);
