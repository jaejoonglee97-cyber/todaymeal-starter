/* 식사제공/운영일지 — 양식 테스트 화면 (test.html)
 * 빈 양식 PDF를 올려 칸을 연결하고, 예시 데이터로 채운 결과와 점검 결과를 보여 줍니다.
 */
(function (J) {
  const U = J.util;
  const F = J.fields;
  const $ = (id) => document.getElementById(id);

  const T = { from: null, to: null, long: false, outline: true, pages: [], pageIdx: 0, token: 0, checkToken: 0, busy: false };
  const FILE_FORMAT = 'onul-journal-template';

  const LONG_TEXT = '긴 글 시험: 칸보다 긴 글이 들어오면 글자를 조금씩 줄이고, 최소 크기에서도 넘치면 PDF 뒤에 별지로 이어서 적어요. '
    .repeat(3) + '\n줄바꿈이 있는 글도 이렇게 들어가요.';

  // ---------- 알림 ----------
  let toastTimer = null;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
  }

  const tpl = () => (J.editor.isOpen() ? J.editor.current() : null);
  const linkedKeys = (t) => new Set(t.mappings.map((m) => m.fieldKey).filter(Boolean));

  // 숫자·날짜·표시 칸은 긴 글 시험에서 뺍니다
  function isLongTarget(m) {
    const f = F.get(m.fieldKey);
    return f && f.kind === 'text' && !['number', 'date', 'mark', 'circle'].includes(f.fmt) && m.fieldKey !== 'org.name';
  }

  function overridesFor(t, pages) {
    const map = new Map();
    if (!T.long) return map;
    for (const pg of pages) {
      for (const m of t.mappings) if (m.page === pg.pageIndex && isLongTarget(m)) map.set(`${pg.key}|${m.id}`, LONG_TEXT);
    }
    return map;
  }

  // ---------- 1단계: 양식 올리기 ----------
  function openTemplate(t, info) {
    J.editor.open(t);
    $('t-step2-empty').hidden = true;
    $('t-step3-empty').hidden = true;
    $('t-step3').hidden = false;
    $('t-file-info').textContent = info;
    T.pageIdx = 0;
    refresh();
  }

  async function uploadPdf(file) {
    if (!file) return;
    try {
      const { bytes: buf, pages, repaired } = await J.draw.openUpload(await file.arrayBuffer());
      const t = {
        id: U.uid('tpl'),
        name: file.name.replace(/\.pdf$/i, ''),
        unit: 'day_all',
        programs: F.PROGRAMS.map((p) => p.key),
        pdf: buf,
        pages,
        mappings: [],
        updatedAt: new Date().toISOString()
      };
      const kb = Math.round(file.size / 1024);
      const fixNote = repaired ? ' 내부 구조가 어긋난 PDF라 고쳐서 열었어요.' : '';
      openTemplate(t, `${file.name} · ${pages.length}쪽 · ${kb.toLocaleString('ko-KR')}KB.${fixNote} 2단계에서 빈 곳을 끌어 칸을 그려 주세요.`);
      toast('양식을 올렸어요');
    } catch (e) {
      console.error(e);
      toast('PDF를 열 수 없어요. 암호가 걸려 있지 않은 PDF인지 확인해 주세요.');
    }
  }

  async function useSample() {
    const s = await J.sample.build();
    s.id = U.uid('tpl');
    s.sample = false;
    s.name = '시험용 운영일지 (테스트)';
    openTemplate(s, '시험용 양식을 열었어요. 칸이 미리 연결되어 있어요.');
  }

  async function importJson(file) {
    if (!file) return;
    const cur = tpl();
    if (!cur) { toast('먼저 빈 양식 PDF를 올려 주세요'); return; }
    try {
      const data = JSON.parse(await file.text());
      if (data.format !== FILE_FORMAT || !Array.isArray(data.mappings)) throw new Error('format');
      const pageCount = cur.pages.length;
      const mappings = data.mappings.filter((m) => m.page < pageCount).map((m) => Object.assign({}, m, { id: m.id || U.uid('m') }));
      const dropped = data.mappings.length - mappings.length;
      const t = Object.assign({}, cur, {
        name: data.name || cur.name,
        unit: data.unit === 'day_program' ? 'day_program' : 'day_all',
        programs: Array.isArray(data.programs) && data.programs.length ? data.programs.filter((p) => F.program(p)) : cur.programs,
        mappings
      });
      J.editor.open(t);
      refresh();
      toast(dropped ? `칸 설정을 불러왔어요. 양식 쪽 수가 달라서 ${dropped}칸은 뺐어요.` : `칸 ${mappings.length}개를 불러왔어요`);
    } catch (e) {
      toast('칸 설정 파일을 읽을 수 없어요. 이 화면에서 내보낸 JSON 파일인지 확인해 주세요.');
    }
  }

  async function exportJson() {
    const t = tpl();
    if (!t) return;
    const data = { format: FILE_FORMAT, version: 1, name: t.name, unit: t.unit, programs: t.programs, pages: t.pages, mappings: t.mappings };
    const bytes = new TextEncoder().encode(JSON.stringify(data, null, 2));
    const r = await J.output.save(`${t.name}_칸설정.json`.replace(/[\\/:*?"<>|]/g, '_'), bytes, 'application/json');
    if (r === 'saved') toast('칸 설정을 내보냈어요');
  }

  // ---------- 3단계: 채워 보기 ----------
  function refresh() {
    const t = tpl();
    if (!t) return;
    if (T.to < T.from) { T.to = T.from; $('t-to').value = T.to; }
    T.pages = J.engine.pages(t, T.from, T.to);
    if (T.pageIdx >= T.pages.length) T.pageIdx = Math.max(0, T.pages.length - 1);
    $('t-range-info').textContent = T.pages.length
      ? `운영일 ${new Set(T.pages.map((p) => p.date)).size}일 · ${T.pages.length}쪽`
      : '고른 기간에는 이 양식으로 만들 쪽이 없어요. 날짜나 사업을 바꿔 보세요.';
    $('t-make').disabled = !T.pages.length;
    renderPreview();
    runChecks();
  }

  async function renderPreview() {
    const t = tpl();
    const token = ++T.token;
    const canvas = $('t-canvas');
    if (!t || !T.pages.length) {
      canvas.hidden = true;
      $('t-empty').hidden = false;
      $('t-empty').textContent = '만들 쪽이 없어요.';
      $('t-page-info').textContent = '0쪽';
      $('t-summary').replaceChildren();
      $('t-prev').disabled = $('t-next').disabled = true;
      return;
    }
    const pg = T.pages[T.pageIdx];
    const size = t.pages[pg.pageIndex];
    const cssW = Math.max(240, Math.min($('t-stage').clientWidth - 24, 820));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const scale = (cssW / size.w) * dpr;
    const [base, resolved] = await Promise.all([
      J.draw.renderPage(t.id, t.pdf, pg.pageIndex, scale),
      J.engine.resolvePage(t, pg, linkedKeys(t), overridesFor(t, [pg]))
    ]);
    if (token !== T.token) return;
    canvas.hidden = false;
    $('t-empty').hidden = true;
    canvas.width = base.width;
    canvas.height = base.height;
    canvas.style.width = cssW + 'px';
    const ctx = canvas.getContext('2d');
    ctx.drawImage(base, 0, 0);
    const maps = t.mappings.filter((m) => m.page === pg.pageIndex);
    const res = J.draw.drawPage(ctx, scale, maps, resolved, { images: true, highlight: T.outline });

    const prog = pg.program ? ' · ' + F.program(pg.program).short : '';
    $('t-page-info').textContent = `${T.pageIdx + 1} / ${T.pages.length}쪽 · ${U.short(pg.date)}${prog}`;
    $('t-prev').disabled = T.pageIdx === 0;
    $('t-next').disabled = T.pageIdx >= T.pages.length - 1;
    const counts = {};
    for (const st of Object.values(res.statuses)) counts[st] = (counts[st] || 0) + 1;
    const order = ['ok', 'edited', 'manual', 'over', 'empty', 'rest', 'unlinked'];
    $('t-summary').replaceChildren(...order.filter((k) => counts[k]).map((k) => {
      const [cls, txt] = J.engine.STATUS[k];
      return U.el('span', { class: `chip ${cls}` }, `${k === 'edited' ? '긴 글' : txt} ${counts[k]}`);
    }));
  }

  // ---------- 점검 ----------
  const area = (a) => a.w * a.h;
  function overlap(a, b) {
    const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    return w > 0 && h > 0 ? w * h : 0;
  }
  const where = (m, t) => (t.pages.length > 1 ? `${m.page + 1}쪽 ` : '') + (m.fieldKey ? F.label(m.fieldKey) : '연결 안 된 칸');

  async function runChecks() {
    const t = tpl();
    if (!t) return;
    const token = ++T.checkToken;
    const items = []; // [chip class, chip text, 설명]

    if (!t.mappings.length) items.push(['chip-danger', '칸 없음', '아직 그린 칸이 없어요. 2단계에서 빈 곳을 끌어 칸을 그려 주세요.']);
    const unlinked = t.mappings.filter((m) => !m.fieldKey);
    if (unlinked.length) items.push(['chip-warn', `연결 안 됨 ${unlinked.length}칸`, '항목을 고르지 않은 칸은 출력할 때 비어 있어요.']);

    for (const m of t.mappings) {
      const size = t.pages[m.page];
      if (m.x < 0 || m.y < 0 || m.x + m.w > size.w + 0.5 || m.y + m.h > size.h + 0.5) {
        items.push(['chip-danger', '양식 밖', `${where(m, t)} 칸이 양식 바깥으로 나가 있어요.`]);
      }
      const f = F.get(m.fieldKey);
      if (f && f.kind === 'image' && (m.w < 40 || m.h < 40)) {
        items.push(['chip-warn', '사진 칸 작음', `${where(m, t)} 칸이 작아서 사진이 잘 안 보일 수 있어요. (너비·높이 40pt 이상 권장)`]);
      }
      if (f && f.kind === 'text' && m.h < (m.fontSize || 10) * 1.35 + 6) {
        items.push(['chip-warn', '칸이 낮음', `${where(m, t)} 칸 높이에 비해 글자 크기가 커서 글자가 작아져요. 글자 크기를 줄이거나 칸을 높여 주세요.`]);
      }
    }

    for (let i = 0; i < t.mappings.length; i++) {
      for (let k = i + 1; k < t.mappings.length; k++) {
        const a = t.mappings[i], b = t.mappings[k];
        if (a.page !== b.page) continue;
        if (overlap(a, b) > 0.2 * Math.min(area(a), area(b))) {
          items.push(['chip-warn', '칸 겹침', `${where(a, t)} 칸과 ${F.label(b.fieldKey) || '연결 안 된 칸'} 칸이 겹쳐서 글자가 포개질 수 있어요.`]);
        }
      }
    }

    const seen = new Map();
    for (const m of t.mappings) {
      if (!m.fieldKey || m.fieldKey === 'manual') continue;
      const key = `${m.page}|${m.fieldKey}`;
      seen.set(key, (seen.get(key) || 0) + 1);
    }
    for (const [key, n] of seen) {
      if (n > 1) items.push(['chip-none', '같은 항목', `${F.label(key.split('|')[1])} 항목이 한 쪽에 ${n}칸 연결돼 있어요. 일부러 그런 게 아니면 확인해 주세요.`]);
    }

    // 고른 기간의 쪽마다 글자 넘침 확인 (최대 62쪽)
    const over = new Map();
    const pages = T.pages.slice(0, 62);
    const cv = document.createElement('canvas');
    for (const pg of pages) {
      const size = t.pages[pg.pageIndex];
      cv.width = Math.ceil(size.w);
      cv.height = Math.ceil(size.h);
      const maps = t.mappings.filter((m) => m.page === pg.pageIndex);
      const resolved = await J.engine.resolvePage(t, pg, linkedKeys(t), overridesFor(t, [pg]));
      if (token !== T.checkToken) return;
      const res = J.draw.drawPage(cv.getContext('2d'), 1, maps, resolved, { images: false });
      for (const o of res.overflow) {
        const e = over.get(o.mappingId) || { label: o.label, dates: [] };
        e.dates.push(pg.date);
        over.set(o.mappingId, e);
      }
    }
    for (const e of over.values()) {
      const more = e.dates.length > 1 ? ` 외 ${e.dates.length - 1}일` : '';
      items.push(['chip-warn', '글자 넘침', `${e.label}: ${U.short(e.dates[0])}${more}. 넘친 글은 PDF 뒤에 별지로 나가요.`]);
    }

    if (!items.length) items.push(['chip-ok', '문제 없음', `고른 기간 ${pages.length}쪽에서 문제를 찾지 못했어요.`]);
    $('t-checks').replaceChildren(...items.map(([cls, chip, text]) => U.el('li', {}, U.el('span', { class: `chip ${cls}`, text: chip }), U.el('p', { text }))));
  }

  // ---------- PDF ----------
  async function makePdf() {
    const t = tpl();
    if (!t || T.busy || !T.pages.length) return;
    T.busy = true;
    $('t-make').disabled = true;
    const status = $('t-status');
    try {
      const bytes = await J.output.build(t, T.pages, linkedKeys(t), overridesFor(t, T.pages), (i, n) => {
        status.textContent = `PDF를 만들고 있어요 (${i} / ${n}쪽)`;
      });
      const range = T.to !== T.from ? `${T.from}~${T.to}` : T.from;
      const r = await J.output.save(`테스트_${t.name}_${range}.pdf`.replace(/[\\/:*?"<>|]/g, '_'), bytes);
      status.textContent = r === 'saved' ? `테스트 PDF ${T.pages.length}쪽을 만들었어요.` : r === 'declined' ? '내려받기를 취소했어요.' : '다른 내려받기 확인 창이 열려 있어요. 닫은 뒤 다시 눌러 주세요.';
    } catch (e) {
      console.error(e);
      status.textContent = `PDF를 만들지 못했어요. (${e.message || e})`;
    } finally {
      T.busy = false;
      $('t-make').disabled = !T.pages.length;
    }
  }

  // ---------- 연결 ----------
  function defaultDate() {
    let d = U.today();
    for (let i = 0; i < 10 && !J.data.operates('dining', d); i++) d = U.addDays(d, -1);
    return d;
  }

  function bind() {
    let changeTimer = null;
    J.editor.init({
      toast,
      scroll: false,
      onChange: () => { clearTimeout(changeTimer); changeTimer = setTimeout(refresh, 300); },
      onSave: async (t) => {
        await J.store.put('templates', t.id, t);
        toast('양식 목록에 저장했어요. 식사제공/운영일지 화면에서 고를 수 있어요.');
      }
    });
    $('t-upload').addEventListener('change', (e) => { uploadPdf(e.target.files[0]); e.target.value = ''; });
    $('t-sample').addEventListener('click', useSample);
    $('t-import').addEventListener('change', (e) => { importJson(e.target.files[0]); e.target.value = ''; });
    $('t-export').addEventListener('click', exportJson);
    $('t-from').addEventListener('change', (e) => { if (e.target.value) { T.from = e.target.value; T.pageIdx = 0; refresh(); } });
    $('t-to').addEventListener('change', (e) => { if (e.target.value) { T.to = e.target.value; T.pageIdx = 0; refresh(); } });
    $('t-long').addEventListener('change', (e) => { T.long = e.target.checked; refresh(); });
    $('t-outline').addEventListener('change', (e) => { T.outline = e.target.checked; renderPreview(); });
    $('t-prev').addEventListener('click', () => { T.pageIdx--; renderPreview(); });
    $('t-next').addEventListener('click', () => { T.pageIdx++; renderPreview(); });
    $('t-make').addEventListener('click', makePdf);
    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => { J.editor.render(); renderPreview(); }, 200);
    });
  }

  async function init() {
    if (!window.pdfjsLib || !window.PDFLib) {
      $('example-note').className = 'chip chip-danger';
      $('example-note').textContent = 'PDF 도구를 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.';
      return;
    }
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    J.output.downloads();
    bind();
    T.from = T.to = defaultDate();
    $('t-from').value = T.from;
    $('t-to').value = T.to;
    try {
      await Promise.all([document.fonts.load(`400 12px ${J.draw.FONT}`), document.fonts.load(`700 12px ${J.draw.FONT}`)]);
    } catch (e) { /* 기본 글꼴로 계속 */ }
  }

  init();
})(window.Journal);
