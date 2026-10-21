/* 식사제공/운영일지 — 칸 연결 편집기
 * 빈 양식 PDF 위에 칸을 그리고 항목을 연결합니다. 일지 화면(index.html)과 양식 테스트(test.html)가 함께 씁니다.
 * 화면에 ed-* id를 가진 편집기 마크업이 있어야 합니다.
 */
(function (J) {
  const U = J.util;
  const F = J.fields;
  const $ = (id) => document.getElementById(id);
  let opts = {};
  const E = { tpl: null, page: 0, sel: null, cssScale: 1, drag: null };

  function open(t) {
    E.tpl = Object.assign({}, t, { mappings: t.mappings.map((m) => Object.assign({}, m)), programs: [...t.programs] });
    E.page = 0;
    E.sel = null;
    $('tpl-editor').hidden = false;
    $('ed-name').value = E.tpl.name;
    $('ed-unit').value = E.tpl.unit;
    renderEdPrograms();
    fillFieldSelect();
    renderEditorPage();
    fillForm();
    if (opts.scroll !== false) $('tpl-editor').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function close() {
    E.tpl = null;
    $('tpl-editor').hidden = true;
  }

  function renderEdPrograms() {
    $('ed-programs').replaceChildren(...F.PROGRAMS.map((p) => {
      const id = `ed-prog-${p.key}`;
      const input = U.el('input', { type: 'checkbox', id, value: p.key, checked: E.tpl.programs.includes(p.key) });
      return U.el('label', { class: 'pill', for: id }, input, p.name);
    }));
  }

  function fillFieldSelect() {
    const sel = $('ed-field');
    const showCur = $('ed-unit').value === 'day_program';
    const groups = F.GROUPS.map((g) => {
      const items = F.CATALOG.filter((f) => f.group === g && (showCur || !f.cur));
      return U.el('optgroup', { label: g }, ...items.map((f) => U.el('option', { value: f.key, text: f.label })));
    });
    sel.replaceChildren(U.el('option', { value: '', text: '항목 고르기' }), ...groups);
  }

  async function renderEditorPage() {
    if (!E.tpl || (opts.isVisible && !opts.isVisible())) return;
    const size = E.tpl.pages[E.page];
    const wrap = $('ed-stage').parentElement;
    const cssW = Math.max(240, Math.min(wrap.clientWidth, 760));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const scale = (cssW / size.w) * dpr;
    E.cssScale = cssW / size.w;
    const base = await J.draw.renderPage(E.tpl.id, E.tpl.pdf, E.page, scale);
    const c = $('ed-canvas');
    c.width = base.width;
    c.height = base.height;
    c.style.width = cssW + 'px';
    c.style.height = size.h * E.cssScale + 'px';
    c.getContext('2d').drawImage(base, 0, 0);
    $('ed-stage').style.width = cssW + 'px';
    $('ed-page-info').textContent = `${E.page + 1} / ${E.tpl.pages.length}쪽`;
    $('ed-prev').disabled = E.page === 0;
    $('ed-next').disabled = E.page >= E.tpl.pages.length - 1;
    renderBoxes();
  }

  function renderBoxes() {
    const k = E.cssScale;
    const layer = $('ed-boxes');
    layer.replaceChildren(...E.tpl.mappings.filter((m) => m.page === E.page).map((m) => {
      const cls = ['box', m.fieldKey ? 'linked' : '', E.sel === m.id ? 'selected' : ''].join(' ').trim();
      const b = U.el('div', { class: cls, dataset: { id: m.id } },
        U.el('span', { class: 'box-label', text: m.fieldKey ? F.label(m.fieldKey) : '연결 안 됨' }),
        U.el('span', { class: 'box-handle', dataset: { handle: '1' } })
      );
      Object.assign(b.style, { left: m.x * k + 'px', top: m.y * k + 'px', width: m.w * k + 'px', height: m.h * k + 'px' });
      return b;
    }));
    if (E.ghost) layer.append(E.ghost);
    const total = E.tpl.mappings.length;
    const linked = E.tpl.mappings.filter((m) => m.fieldKey).length;
    $('ed-count').textContent = `이 양식 ${total}칸 중 ${linked}칸 연결됨`;
    if (opts.onChange && !E.drag) opts.onChange(E.tpl);
  }

  function toPt(e) {
    const r = $('ed-boxes').getBoundingClientRect();
    const size = E.tpl.pages[E.page];
    return {
      x: Math.min(size.w, Math.max(0, (e.clientX - r.left) / E.cssScale)),
      y: Math.min(size.h, Math.max(0, (e.clientY - r.top) / E.cssScale))
    };
  }

  const round = (n) => Math.round(n * 2) / 2;

  function bindEditorStage() {
    const layer = $('ed-boxes');
    layer.addEventListener('pointerdown', (e) => {
      if (!E.tpl) return;
      const pt = toPt(e);
      const boxEl = e.target.closest('.box');
      layer.setPointerCapture(e.pointerId);
      if (boxEl) {
        const m = E.tpl.mappings.find((x) => x.id === boxEl.dataset.id);
        E.sel = m.id;
        E.drag = { type: e.target.dataset.handle ? 'resize' : 'move', m, start: pt, orig: { x: m.x, y: m.y, w: m.w, h: m.h } };
        fillForm();
        renderBoxes();
      } else {
        E.drag = { type: 'draw', start: pt };
        E.ghost = U.el('div', { class: 'box selected' });
      }
      $('ed-stage').focus({ preventScroll: true });
    });
    layer.addEventListener('pointermove', (e) => {
      const d = E.drag;
      if (!d) return;
      const pt = toPt(e);
      const dx = pt.x - d.start.x, dy = pt.y - d.start.y;
      const size = E.tpl.pages[E.page];
      if (d.type === 'move') {
        d.m.x = round(Math.min(size.w - d.m.w, Math.max(0, d.orig.x + dx)));
        d.m.y = round(Math.min(size.h - d.m.h, Math.max(0, d.orig.y + dy)));
      } else if (d.type === 'resize') {
        d.m.w = round(Math.max(8, Math.min(size.w - d.m.x, d.orig.w + dx)));
        d.m.h = round(Math.max(8, Math.min(size.h - d.m.y, d.orig.h + dy)));
      } else {
        const k = E.cssScale;
        Object.assign(E.ghost.style, {
          left: Math.min(pt.x, d.start.x) * k + 'px', top: Math.min(pt.y, d.start.y) * k + 'px',
          width: Math.abs(dx) * k + 'px', height: Math.abs(dy) * k + 'px'
        });
      }
      renderBoxes();
      if (d.type !== 'draw') fillFormNumbers();
    });
    const end = (e) => {
      const d = E.drag;
      if (!d) return;
      E.drag = null;
      if (d.type !== 'draw') renderBoxes();
      if (d.type === 'draw') {
        E.ghost = null;
        const pt = toPt(e);
        const w = Math.abs(pt.x - d.start.x), h = Math.abs(pt.y - d.start.y);
        if (w >= 8 && h >= 8) {
          const m = {
            id: U.uid('m'), page: E.page,
            x: round(Math.min(pt.x, d.start.x)), y: round(Math.min(pt.y, d.start.y)), w: round(w), h: round(h),
            fieldKey: '', fontSize: 10, minFontSize: 7, align: 'left', valign: 'middle', format: ''
          };
          E.tpl.mappings.push(m);
          E.sel = m.id;
        } else {
          E.sel = null;
        }
        renderBoxes();
        fillForm();
        if (E.sel) $('ed-field').focus();
      }
    };
    layer.addEventListener('pointerup', end);
    layer.addEventListener('pointercancel', end);

    $('ed-stage').addEventListener('keydown', (e) => {
      const m = E.tpl && E.tpl.mappings.find((x) => x.id === E.sel);
      if (!m) return;
      const step = e.shiftKey ? 5 : 1;
      const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (moves[e.key]) {
        e.preventDefault();
        m.x = Math.max(0, m.x + moves[e.key][0]);
        m.y = Math.max(0, m.y + moves[e.key][1]);
        renderBoxes();
        fillFormNumbers();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelected();
      }
    });
  }

  function selectedMapping() {
    return E.tpl && E.tpl.mappings.find((m) => m.id === E.sel);
  }

  function fillFormNumbers() {
    const m = selectedMapping();
    if (!m) return;
    $('ed-x').value = m.x; $('ed-y').value = m.y; $('ed-w').value = m.w; $('ed-h').value = m.h;
  }

  function fillFormat(m) {
    const opts = F.formatsFor(m.fieldKey);
    $('ed-format-wrap').hidden = !opts;
    if (!opts) return;
    $('ed-format').replaceChildren(...opts.map(([v, t]) => U.el('option', { value: v, text: t })));
    $('ed-format').value = opts.some(([v]) => v === m.format) ? m.format : opts[0][0];
  }

  function fillForm() {
    const m = selectedMapping();
    $('ed-form').hidden = !m;
    $('ed-hint').hidden = !!m;
    if (!m) return;
    $('ed-field').value = m.fieldKey;
    fillFormat(m);
    $('ed-font').value = m.fontSize;
    $('ed-minfont').value = m.minFontSize;
    $('ed-align').value = m.align;
    $('ed-valign').value = m.valign;
    fillFormNumbers();
  }

  function deleteSelected() {
    if (!E.sel) return;
    E.tpl.mappings = E.tpl.mappings.filter((m) => m.id !== E.sel);
    E.sel = null;
    renderBoxes();
    fillForm();
  }

  function bindEditorForm() {
    $('ed-field').addEventListener('change', () => {
      const m = selectedMapping();
      if (!m) return;
      m.fieldKey = $('ed-field').value;
      const f = F.get(m.fieldKey);
      m.format = F.formatsFor(m.fieldKey) ? F.formatsFor(m.fieldKey)[0][0] : '';
      if (f && f.fmt === 'number') m.align = 'center';
      fillForm();
      renderBoxes();
    });
    $('ed-format').addEventListener('change', () => { const m = selectedMapping(); if (m) { m.format = $('ed-format').value; renderBoxes(); } });
    const num = (id, prop, min) => $(id).addEventListener('change', () => {
      const m = selectedMapping();
      const v = parseFloat($(id).value);
      if (!m || Number.isNaN(v)) return;
      m[prop] = Math.max(min, v);
      if (prop === 'minFontSize' && m.minFontSize > m.fontSize) m.minFontSize = m.fontSize;
      renderBoxes();
      fillFormNumbers();
    });
    num('ed-font', 'fontSize', 5);
    num('ed-minfont', 'minFontSize', 5);
    num('ed-x', 'x', 0);
    num('ed-y', 'y', 0);
    num('ed-w', 'w', 8);
    num('ed-h', 'h', 8);
    $('ed-align').addEventListener('change', () => { const m = selectedMapping(); if (m) { m.align = $('ed-align').value; renderBoxes(); } });
    $('ed-valign').addEventListener('change', () => { const m = selectedMapping(); if (m) { m.valign = $('ed-valign').value; renderBoxes(); } });
    $('ed-delete').addEventListener('click', deleteSelected);
    $('ed-unit').addEventListener('change', () => { fillFieldSelect(); if (E.tpl) { E.tpl.unit = $('ed-unit').value; renderBoxes(); } });
    $('ed-programs').addEventListener('change', () => { if (E.tpl) { E.tpl.programs = readPrograms(); renderBoxes(); } });
    $('ed-prev').addEventListener('click', () => { E.page--; E.sel = null; fillForm(); renderEditorPage(); });
    $('ed-next').addEventListener('click', () => { E.page++; E.sel = null; fillForm(); renderEditorPage(); });
    $('ed-close').addEventListener('click', () => { close(); if (opts.onClose) opts.onClose(); });
    $('ed-save').addEventListener('click', save);
  }

  function readPrograms() {
    return F.PROGRAMS.map((p) => p.key).filter((k) => $(`ed-prog-${k}`).checked);
  }

  // 지금 편집 중인 양식 (이름·작성 단위·사업 칸 값까지 반영)
  function current() {
    if (!E.tpl) return null;
    E.tpl.name = $('ed-name').value.trim() || '이름 없는 양식';
    E.tpl.unit = $('ed-unit').value;
    const programs = readPrograms();
    if (programs.length) E.tpl.programs = programs;
    return E.tpl;
  }

  async function save() {
    if (!readPrograms().length) { opts.toast('들어가는 사업을 하나 이상 골라 주세요'); return; }
    const t = Object.assign({}, current(), { updatedAt: new Date().toISOString() });
    t.mappings = t.mappings.map((m) => Object.assign({}, m));
    await opts.onSave(t);
  }

  // 칸 설정을 바꿔 끼웁니다 (칸 설정 불러오기)
  function replaceMappings(mappings) {
    if (!E.tpl) return;
    E.tpl.mappings = mappings.map((m) => Object.assign({}, m));
    E.sel = null;
    E.page = 0;
    fillForm();
    renderEditorPage();
  }

  function init(o) {
    opts = o || {};
    bindEditorStage();
    bindEditorForm();
  }

  J.editor = { init, open, close, current, replaceMappings, render: renderEditorPage, isOpen: () => !!E.tpl };

})(window.Journal);
