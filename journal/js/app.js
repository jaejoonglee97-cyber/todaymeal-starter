/* 식사제공/운영일지 — 화면 동작
 * 탭 3개: 일지 만들기 / 양식 관리 / 사진 올리기
 */
(function (J) {
  const U = J.util;
  const F = J.fields;
  const $ = (id) => document.getElementById(id);

  const S = {
    templates: [],
    tpl: null,
    mode: 'day',
    from: null,
    to: null,
    checked: new Set(),
    pages: [],
    pageIdx: 0,
    overrides: new Map(),
    selected: null,
    resolved: null,
    statuses: null,
    token: 0,
    busy: false
  };

  // ---------- 알림 ----------
  let toastTimer = null;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
  }

  // ---------- 탭 ----------
  const TABS = ['make', 'templates', 'photos'];
  function showTab(name) {
    if (!TABS.includes(name)) name = 'make';
    for (const t of TABS) {
      const btn = $(`tab-btn-${t}`);
      const on = t === name;
      btn.setAttribute('aria-selected', String(on));
      btn.tabIndex = on ? 0 : -1;
      $(`tab-${t}`).hidden = !on;
    }
    if (name === 'make') refreshPreview();
    if (name === 'templates') J.editor.render();
    if (name === 'photos') renderPhotos();
  }

  function bindTabs() {
    TABS.forEach((t, i) => {
      const btn = $(`tab-btn-${t}`);
      btn.addEventListener('click', () => showTab(t));
      btn.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        const next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
        showTab(next);
        $(`tab-btn-${next}`).focus();
      });
    });
  }

  // ---------- 양식 목록 ----------
  async function loadTemplates() {
    let list = (await J.store.all('templates')) || [];
    const sample = list.find((t) => t.id === 'sample');
    if (!sample || sample.sampleVersion !== J.sample.VERSION) {
      const s = await J.sample.build();
      s.sampleVersion = J.sample.VERSION;
      await J.store.put('templates', 'sample', s);
      list = [s].concat(list.filter((t) => t.id !== 'sample'));
    }
    list.sort((a, b) => (a.sample ? -1 : b.sample ? 1 : (b.updatedAt || '').localeCompare(a.updatedAt || '')));
    S.templates = list;
  }

  const unitText = (u) => (u === 'day_program' ? '하루 × 사업마다 1쪽' : '하루 1쪽 · 모든 사업');
  const linkedKeys = (tpl) => [...new Set(tpl.mappings.map((m) => m.fieldKey).filter(Boolean))];

  function fillTemplateSelect() {
    const sel = $('tpl-select');
    sel.replaceChildren(...S.templates.map((t) => U.el('option', { value: t.id, text: t.name })));
    if (S.tpl) sel.value = S.tpl.id;
  }

  async function selectTemplate(id) {
    S.tpl = S.templates.find((t) => t.id === id) || S.templates[0];
    $('tpl-select').value = S.tpl.id;
    S.overrides.clear();
    S.selected = null;
    S.pageIdx = 0;
    S.checked = new Set(linkedKeys(S.tpl));
    renderChecklist();
    await renderPresets();
    refresh();
  }

  // ---------- 출력할 항목 ----------
  function renderChecklist() {
    const box = $('checklist');
    box.replaceChildren();
    const keys = linkedKeys(S.tpl);
    if (!keys.length) {
      box.append(U.el('p', { class: 'hint', text: '이 양식에는 아직 연결한 칸이 없어요. 양식 관리에서 칸을 연결해 주세요.' }));
      return;
    }
    for (const g of F.GROUPS) {
      const ks = keys.filter((k) => (F.get(k) || {}).group === g);
      if (!ks.length) continue;
      const grp = U.el('div', { class: 'check-group' }, U.el('p', { class: 'label', text: g }));
      for (const k of ks) {
        const id = 'chk-' + k.replace(/[^a-z0-9]/gi, '_');
        const input = U.el('input', { type: 'checkbox', id, checked: S.checked.has(k) });
        input.addEventListener('change', () => {
          if (input.checked) S.checked.add(k); else S.checked.delete(k);
          $('preset-select').value = '';
          refreshPreview();
          updatePhotoAlert();
        });
        grp.append(U.el('label', { class: 'check', for: id }, input, F.label(k)));
      }
      box.append(grp);
    }
  }

  function setAllChecked(on) {
    S.checked = on ? new Set(linkedKeys(S.tpl)) : new Set();
    renderChecklist();
    $('preset-select').value = '';
    refreshPreview();
    updatePhotoAlert();
  }

  async function presetsFor(tpl) {
    return (await J.store.get('presets', tpl.id)) || [];
  }

  async function renderPresets() {
    const list = await presetsFor(S.tpl);
    const sel = $('preset-select');
    sel.replaceChildren(
      U.el('option', { value: '', text: '저장한 출력 설정 고르기' }),
      ...list.map((p, i) => U.el('option', { value: String(i), text: `${p.name} (${p.keys.length}개 항목)` }))
    );
    sel.disabled = !list.length;
  }

  async function applyPreset() {
    const v = $('preset-select').value;
    if (v === '') return;
    const p = (await presetsFor(S.tpl))[Number(v)];
    if (!p) return;
    const linked = new Set(linkedKeys(S.tpl));
    S.checked = new Set(p.keys.filter((k) => linked.has(k)));
    renderChecklist();
    $('preset-select').value = v;
    refreshPreview();
    updatePhotoAlert();
  }

  async function savePreset() {
    const name = $('preset-name').value.trim();
    if (!name) { toast('출력 설정 이름을 적어 주세요'); $('preset-name').focus(); return; }
    const list = (await presetsFor(S.tpl)).filter((p) => p.name !== name);
    list.push({ name, keys: [...S.checked] });
    await J.store.put('presets', S.tpl.id, list);
    $('preset-name').value = '';
    await renderPresets();
    $('preset-select').value = String(list.length - 1);
    toast(`'${name}' 출력 설정을 저장했어요`);
  }

  // ---------- 출력 기간 ----------
  function defaultDate() {
    let d = U.today();
    for (let i = 0; i < 10; i++) {
      if (J.data.operates('dining', d)) return d;
      d = U.addDays(d, -1);
    }
    return U.today();
  }

  function setMode(mode) {
    S.mode = mode;
    $(mode === 'day' ? 'mode-day' : 'mode-range').checked = true;
    $('date-to-wrap').hidden = mode === 'day';
    $('date-from-label').textContent = mode === 'day' ? '날짜' : '부터';
    if (mode === 'day') S.to = S.from;
  }

  function setRange(from, to) {
    S.from = from;
    S.to = S.mode === 'day' ? from : (to < from ? from : to);
    $('date-from').value = S.from;
    $('date-to').value = S.to;
    S.pageIdx = 0;
    S.overrides.clear();
    S.selected = null;
    refresh();
  }

  function quick(kind) {
    const t = U.today();
    if (kind === 'today') { setMode('day'); setRange(t, t); }
    if (kind === 'yesterday') { const y = U.addDays(t, -1); setMode('day'); setRange(y, y); }
    if (kind === 'week') {
      const w = U.weekday(t);
      const mon = U.addDays(t, -((w + 6) % 7));
      setMode('range'); setRange(mon, U.addDays(mon, 6));
    }
    if (kind === 'month') { setMode('range'); setRange(U.monthStart(t), U.monthEnd(t)); }
    if (kind === 'lastMonth') {
      const last = U.addDays(U.monthStart(t), -1);
      setMode('range'); setRange(U.monthStart(last), U.monthEnd(last));
    }
  }

  function refresh() {
    if (!S.tpl) return;
    S.pages = J.engine.pages(S.tpl, S.from, S.to);
    if (S.pageIdx >= S.pages.length) S.pageIdx = Math.max(0, S.pages.length - 1);
    const days = U.range(S.from, S.to).length;
    const opDays = new Set(S.pages.map((p) => p.date)).size;
    $('range-info').textContent = S.mode === 'day'
      ? (S.pages.length ? `${U.short(S.from)} · ${S.pages.length}쪽` : `${U.short(S.from)}은 운영하는 사업이 없어요`)
      : `${days}일 중 운영일 ${opDays}일 · ${S.pages.length}쪽을 PDF 하나로 만들어요`;
    $('btn-make').disabled = !S.pages.length;
    refreshPreview();
    updatePhotoAlert();
  }

  // ---------- 미리보기 ----------
  async function refreshPreview() {
    if (!S.tpl || $('tab-make').hidden) return;
    const token = ++S.token;
    const canvas = $('preview-canvas');
    const empty = $('preview-empty');
    if (!S.pages.length) {
      canvas.hidden = true;
      empty.hidden = false;
      empty.textContent = '고른 기간에는 이 양식으로 만들 쪽이 없어요. 날짜를 바꿔 보세요.';
      $('page-info').textContent = '0쪽';
      $('summary').replaceChildren();
      $('page-prev').disabled = $('page-next').disabled = true;
      showCell(null);
      return;
    }
    const pg = S.pages[S.pageIdx];
    const size = S.tpl.pages[pg.pageIndex];
    const stage = $('preview-stage');
    const cssW = Math.max(240, Math.min(stage.clientWidth - 24, 820));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const scale = (cssW / size.w) * dpr;

    const [base, resolved] = await Promise.all([
      J.draw.renderPage(S.tpl.id, S.tpl.pdf, pg.pageIndex, scale),
      J.engine.resolvePage(S.tpl, pg, S.checked, S.overrides)
    ]);
    if (token !== S.token) return;

    canvas.hidden = false;
    empty.hidden = true;
    canvas.width = base.width;
    canvas.height = base.height;
    canvas.style.width = cssW + 'px';
    const ctx = canvas.getContext('2d');
    ctx.drawImage(base, 0, 0);
    const maps = S.tpl.mappings.filter((m) => m.page === pg.pageIndex);
    const res = J.draw.drawPage(ctx, scale, maps, resolved, { images: true, highlight: true, selected: S.selected });
    S.resolved = resolved;
    S.statuses = res.statuses;

    const prog = pg.program ? ' · ' + F.program(pg.program).short : '';
    $('page-info').textContent = `${S.pageIdx + 1} / ${S.pages.length}쪽 · ${U.short(pg.date)}${prog}`;
    $('page-prev').disabled = S.pageIdx === 0;
    $('page-next').disabled = S.pageIdx >= S.pages.length - 1;

    const counts = {};
    for (const st of Object.values(res.statuses)) if (st !== 'unlinked') counts[st] = (counts[st] || 0) + 1;
    const order = ['ok', 'edited', 'manual', 'over', 'empty', 'rest', 'off'];
    $('summary').replaceChildren(...order.filter((k) => counts[k]).map((k) => {
      const [cls, txt] = J.engine.STATUS[k];
      return U.el('span', { class: `chip ${cls}` }, `${txt} ${counts[k]}`);
    }));
    showCell(S.selected && resolved[S.selected] ? S.selected : null);
  }

  function canvasHit(e) {
    if (!S.pages.length) return null;
    const pg = S.pages[S.pageIdx];
    const size = S.tpl.pages[pg.pageIndex];
    const rect = $('preview-canvas').getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * size.w;
    const y = ((e.clientY - rect.top) / rect.height) * size.h;
    const hits = S.tpl.mappings.filter((m) => m.page === pg.pageIndex && m.fieldKey && x >= m.x && x <= m.x + m.w && y >= m.y && y <= m.y + m.h);
    hits.sort((a, b) => a.w * a.h - b.w * b.h);
    return hits[0] || null;
  }

  function showCell(id) {
    const form = $('cell-form');
    if (!id) { form.hidden = true; $('cell-hint').hidden = false; return; }
    const m = S.tpl.mappings.find((x) => x.id === id);
    const r = S.resolved[id];
    const st = S.statuses[id] || r.status;
    const [cls, txt] = J.engine.STATUS[st];
    form.hidden = false;
    $('cell-hint').hidden = true;
    $('cell-label').textContent = F.label(m.fieldKey);
    const chip = $('cell-status');
    chip.className = `chip ${cls}`;
    chip.textContent = txt;
    const ta = $('cell-value');
    const editable = r.kind === 'text' && st !== 'off';
    ta.hidden = !editable;
    ta.previousElementSibling.hidden = !editable;
    $('cell-apply').hidden = $('cell-reset').hidden = !editable;
    let note = '';
    if (r.kind === 'image') note = r.example ? '예시 사진이에요. 사진 올리기에서 실제 사진으로 바꿀 수 있어요.' : '사진은 사진 올리기에서 바꿀 수 있어요.';
    if (st === 'off') note = '출력할 항목에서 빠져 있어서 빈칸으로 나가요.';
    if (st === 'over') note = '칸보다 글이 길어서 글자를 줄였어요. 그래도 넘친 글은 PDF 뒤에 별지로 붙어요.';
    if (st === 'empty' && r.kind === 'text') note = '시스템에 이날 기록이 없어요. 필요하면 직접 적어 주세요.';
    if (st === 'manual') note = '시스템에 없는 칸이라 직접 적어야 해요.';
    $('cell-hint').hidden = !note;
    $('cell-hint').textContent = note || '미리보기에서 칸을 누르면 여기에서 값을 고칠 수 있어요.';
    if (editable && document.activeElement !== ta) ta.value = r.text;
  }

  function applyCell(reset) {
    const pg = S.pages[S.pageIdx];
    const key = `${pg.key}|${S.selected}`;
    if (reset) S.overrides.delete(key);
    else S.overrides.set(key, $('cell-value').value);
    $('cell-value').blur();
    refreshPreview();
    toast(reset ? '원래 값으로 되돌렸어요' : '이 쪽에 적용했어요');
  }

  // ---------- 사진 빠진 날 알림 ----------
  let alertToken = 0;
  async function updatePhotoAlert() {
    const token = ++alertToken;
    const box = $('photo-alert');
    if (!S.tpl || !S.pages.length) { box.hidden = true; return; }
    const photoKeys = [...S.checked].filter((k) => k.startsWith('photo.'));
    if (!photoKeys.length) { box.hidden = true; return; }
    const missing = [];
    const seen = new Set();
    for (const pg of S.pages) {
      const progs = photoKeys.map((k) => (k === 'photo.@' ? pg.program : k.split('.')[1])).filter(Boolean);
      for (const p of progs) {
        const key = `${pg.date}|${p}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if ((await J.data.photoStatus(p, pg.date)) === 'none') missing.push({ date: pg.date, program: p });
      }
    }
    if (token !== alertToken) return;
    box.hidden = !missing.length;
    if (!missing.length) return;
    S.firstMissing = missing[0];
    $('photo-alert-kicker').textContent = `누락 알림 · ${U.short(missing[0].date)} ${F.program(missing[0].program).short}${missing.length > 1 ? ' 외' : ''}`;
    $('photo-alert-text').textContent = `사진이 빠진 칸이 ${missing.length}개 있어요. 그대로 만들면 사진 칸이 비어요.`;
  }

  // ---------- PDF 만들기 ----------
  async function makePdf() {
    if (S.busy || !S.pages.length) return;
    S.busy = true;
    const btn = $('btn-make');
    const status = $('make-status');
    btn.disabled = true;
    status.textContent = 'PDF를 만들고 있어요';
    try {
      const bytes = await J.output.build(S.tpl, S.pages, S.checked, S.overrides, (i, n) => {
        status.textContent = `PDF를 만들고 있어요 (${i} / ${n}쪽)`;
      });
      const range = S.to !== S.from ? `${S.from}~${S.to}` : S.from;
      const name = `${J.data.org().name}_${S.tpl.name}_${range}.pdf`.replace(/[\\/:*?"<>|]/g, '_');
      const r = await J.output.save(name, bytes);
      if (r === 'saved') status.textContent = `${S.pages.length}쪽짜리 PDF를 만들었어요. (${name})`;
      else if (r === 'declined') status.textContent = '내려받기를 취소했어요.';
      else status.textContent = '다른 내려받기 확인 창이 열려 있어요. 닫은 뒤 다시 눌러 주세요.';
    } catch (e) {
      console.error(e);
      status.textContent = `PDF를 만들지 못했어요. 양식 PDF가 열리는지 확인해 주세요. (${e.message || e})`;
    } finally {
      S.busy = false;
      btn.disabled = false;
    }
  }

  // ---------- 양식 관리 ----------
  function renderTplList() {
    const list = $('tpl-list');
    list.replaceChildren(...S.templates.map((t) => {
      const total = t.mappings.length;
      const linked = t.mappings.filter((m) => m.fieldKey).length;
      const del = !t.sample && U.el('button', { type: 'button', class: 'btn btn-line', text: '지우기' });
      if (del) {
        let armed = false;
        del.addEventListener('click', async () => {
          if (!armed) {
            armed = true;
            del.textContent = '한 번 더 누르면 지워져요';
            setTimeout(() => { armed = false; del.textContent = '지우기'; }, 4000);
            return;
          }
          await J.store.del('templates', t.id);
          await J.store.del('presets', t.id);
          J.draw.forget(t.id);
          S.templates = S.templates.filter((x) => x.id !== t.id);
          const cur = J.editor.isOpen() && J.editor.current();
          if (cur && cur.id === t.id) J.editor.close();
          fillTemplateSelect();
          if (S.tpl.id === t.id) selectTemplate(S.templates[0].id);
          renderTplList();
          toast(`'${t.name}' 양식을 지웠어요`);
        });
      }
      return U.el('article', { class: 'card tpl-card' },
        U.el('p', { class: 'card-title', text: t.name }),
        U.el('div', { class: 'meta' },
          t.sample ? U.el('span', { class: 'chip chip-warn', text: '시험용' }) : null,
          U.el('span', { class: 'chip chip-none', text: unitText(t.unit) }),
          U.el('span', { class: `chip ${linked === total && total ? 'chip-ok' : 'chip-warn'}`, text: `${total}칸 중 ${linked}칸 연결` })
        ),
        U.el('p', { class: 'hint', text: `${t.pages.length}쪽 · 사업: ${t.programs.map((p) => F.program(p).short).join(', ')}` }),
        U.el('div', { class: 'actions' },
          U.el('button', { type: 'button', class: 'btn btn-line', text: '칸 연결하기', onclick: () => J.editor.open(S.templates.find((x) => x.id === t.id)) }),
          U.el('button', {
            type: 'button', class: 'btn btn-line', text: '이 양식으로 만들기',
            onclick: async () => { await selectTemplate(t.id); showTab('make'); }
          }),
          del
        )
      );
    }));
  }

  async function uploadTemplate(file) {
    if (!file) return;
    try {
      const { bytes: buf, pages, repaired } = await J.draw.openUpload(await file.arrayBuffer());
      const tpl = {
        id: U.uid('tpl'),
        name: file.name.replace(/\.pdf$/i, ''),
        unit: 'day_all',
        programs: ['dining', 'sidedish', 'lunchbox'],
        pdf: buf,
        pages,
        mappings: [],
        updatedAt: new Date().toISOString()
      };
      await J.store.put('templates', tpl.id, tpl);
      S.templates.push(tpl);
      fillTemplateSelect();
      renderTplList();
      J.editor.open(tpl);
      toast(repaired ? '내부 구조가 어긋난 PDF라 고쳐서 열었어요. 이제 칸을 그려 항목을 연결해 주세요.' : '양식을 올렸어요. 이제 칸을 그려 항목을 연결해 주세요.');
    } catch (e) {
      console.error(e);
      toast('PDF를 열 수 없어요. 암호가 걸려 있지 않은 PDF인지 확인해 주세요.');
    }
  }

  async function saveTemplate(t) {
    await J.store.put('templates', t.id, t);
    S.templates = S.templates.map((x) => (x.id === t.id ? t : x));
    fillTemplateSelect();
    if (S.tpl && S.tpl.id === t.id) await selectTemplate(t.id);
    renderTplList();
    toast('양식을 저장했어요');
  }

  // ---------- 사진 올리기 ----------
  const P = { date: null, program: 'dining' };

  function initPhotos() {
    P.date = U.today();
    $('ph-date').value = P.date;
    $('ph-month').value = U.today().slice(0, 7);
    pickDefaultProgram();
    const sel = $('ph-bulk-program');
    F.PROGRAMS.forEach((p) => sel.append(U.el('option', { value: p.key, text: p.name })));
  }

  function pickDefaultProgram() {
    const op = F.PROGRAMS.find((p) => J.data.operates(p.key, P.date));
    P.program = op ? op.key : 'dining';
  }

  async function renderPhotos() {
    renderPhotoPrograms();
    await Promise.all([renderThumbs(), renderPhotoStatus(), renderMonth()]);
  }

  function renderPhotoPrograms() {
    $('ph-programs').replaceChildren(...F.PROGRAMS.map((p) => {
      const id = `ph-prog-${p.key}`;
      const input = U.el('input', { type: 'radio', name: 'ph-program', id, value: p.key, checked: P.program === p.key });
      input.addEventListener('change', () => { P.program = p.key; renderThumbs(); });
      const off = !J.data.operates(p.key, P.date);
      return U.el('label', { class: 'pill', for: id }, input, p.short + (off ? ' (운영 안 함)' : ''));
    }));
  }

  async function renderThumbs() {
    const list = await J.store.getPhotos(P.date, P.program);
    $('ph-thumbs').replaceChildren(...list.map((ph, i) => U.el('div', { class: 'thumb' },
      U.el('img', { src: ph.dataUrl, alt: `${F.program(P.program).short} 사진 ${i + 1}` }),
      U.el('button', {
        type: 'button', class: 'btn btn-dark', 'aria-label': `사진 ${i + 1} 지우기`,
        onclick: async () => { await J.store.removePhoto(P.date, P.program, ph.id); photosChanged('사진을 지웠어요'); }
      }, xIcon())
    )));
  }

  function xIcon() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '18'); svg.setAttribute('height', '18'); svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '2.2');
    svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', 'M6 6l12 12M18 6L6 18');
    svg.append(path);
    return svg;
  }

  const PHOTO_CHIP = {
    stored: ['chip-ok', '올림'],
    example: ['chip-none', '예시 사진'],
    none: ['chip-danger', '아직 없어요'],
    future: ['chip-none', '예정'],
    rest: ['chip-none', '운영 안 함']
  };

  async function renderPhotoStatus() {
    const items = [];
    for (const p of F.PROGRAMS) {
      const st = await J.data.photoStatus(p.key, P.date);
      const n = st === 'stored' ? (await J.store.getPhotos(P.date, p.key)).length : 0;
      const [cls, txt] = PHOTO_CHIP[st];
      items.push(U.el('li', {}, U.el('span', { text: p.name }), U.el('span', { class: `chip ${cls}`, text: n ? `${txt} ${n}장` : txt })));
    }
    $('ph-status').replaceChildren(...items);
  }

  async function renderMonth() {
    const month = $('ph-month').value || U.today().slice(0, 7);
    const dates = U.range(`${month}-01`, U.monthEnd(`${month}-01`));
    const head = U.el('tr', {}, U.el('th', { scope: 'col', text: '날짜' }), ...F.PROGRAMS.map((p) => U.el('th', { scope: 'col', text: p.short })));
    const rows = [];
    let missing = 0;
    for (const d of dates) {
      if (!F.PROGRAMS.some((p) => J.data.operates(p.key, d))) continue;
      const cells = [];
      for (const p of F.PROGRAMS) {
        const st = await J.data.photoStatus(p.key, d);
        if (st === 'rest') { cells.push(U.el('td', { class: 'hint', text: '-' })); continue; }
        const [cls, txt] = PHOTO_CHIP[st];
        const td = U.el('td', {}, U.el('span', { class: `chip ${cls}`, text: txt }));
        if (st === 'none') {
          missing++;
          td.append(' ', U.el('button', {
            type: 'button', class: 'btn btn-line btn-sm', text: '이날 올리기',
            'aria-label': `${U.short(d)} ${p.short} 사진 올리기`,
            onclick: () => { P.date = d; P.program = p.key; $('ph-date').value = d; renderPhotos(); $('ph-camera').closest('.card').scrollIntoView({ behavior: 'smooth' }); }
          }));
        }
        cells.push(td);
      }
      rows.push(U.el('tr', {}, U.el('th', { scope: 'row', text: U.short(d) }), ...cells));
    }
    $('ph-month-table').replaceChildren(U.el('thead', {}, head), U.el('tbody', {}, ...rows));
    $('ph-month-summary').textContent = missing ? `사진이 빠진 칸 ${missing}개` : '빠진 사진이 없어요';
  }

  async function uploadToday(files) {
    let n = 0;
    for (const f of files) {
      try {
        await J.store.addPhoto(P.date, P.program, await J.photos.prepare(f));
        n++;
      } catch (e) {
        toast(`${f.name}을 열 수 없어요`);
      }
    }
    if (n) photosChanged(`${F.program(P.program).short} 사진 ${n}장을 올렸어요`);
  }

  async function autoProgram(date) {
    const open = F.PROGRAMS.filter((p) => J.data.operates(p.key, date));
    const missing = [];
    for (const p of open) if ((await J.data.photoStatus(p.key, date)) !== 'stored') missing.push(p.key);
    if (missing.length === 1) return missing[0];
    if (open.length === 1) return open[0].key;
    return null;
  }

  async function uploadBulk(files) {
    const result = $('ph-bulk-result');
    result.replaceChildren();
    const fixed = $('ph-bulk-program').value;
    for (const f of files) {
      let ph;
      try { ph = await J.photos.prepare(f); } catch (e) {
        result.append(U.el('li', {}, U.el('span', { text: `${f.name}: 사진을 열 수 없어요` }), U.el('span', { class: 'chip chip-danger', text: '못 넣음' })));
        continue;
      }
      const date = ph.takenAt || ph.fileDate;
      const source = ph.takenAt ? '찍은 날짜' : '파일 날짜';
      const program = date ? (fixed !== 'auto' ? fixed : await autoProgram(date)) : null;
      if (date && program) {
        await J.store.addPhoto(date, program, ph);
        result.append(U.el('li', {},
          U.el('span', { text: `${U.short(date)} · ${F.program(program).short}에 넣었어요 (${source})` }),
          U.el('span', { class: 'chip chip-ok', text: '넣음' })));
      } else {
        result.append(manualPlaceRow(f.name, ph, date));
      }
    }
    photosChanged('사진을 넣었어요');
  }

  // 날짜나 사업을 정하지 못한 사진은 직접 고릅니다
  function manualPlaceRow(name, ph, date) {
    const id = U.uid('place');
    const dateIn = U.el('input', { type: 'date', class: 'input', id: `${id}-d`, value: date || '' });
    const progSel = U.el('select', { class: 'input', id: `${id}-p` }, ...F.PROGRAMS.map((p) => U.el('option', { value: p.key, text: p.short })));
    const li = U.el('li', {},
      U.el('span', { text: `${name}: ${date ? '넣을 사업을' : '날짜와 사업을'} 골라 주세요` }),
      U.el('label', { class: 'sr-only', for: `${id}-d`, text: '날짜' }), dateIn,
      U.el('label', { class: 'sr-only', for: `${id}-p`, text: '사업' }), progSel,
      U.el('button', {
        type: 'button', class: 'btn btn-dark btn-sm', text: '넣기',
        onclick: async () => {
          if (!dateIn.value) { toast('날짜를 골라 주세요'); return; }
          await J.store.addPhoto(dateIn.value, progSel.value, ph);
          li.replaceChildren(U.el('span', { text: `${U.short(dateIn.value)} · ${F.program(progSel.value).short}에 넣었어요` }), U.el('span', { class: 'chip chip-ok', text: '넣음' }));
          photosChanged('사진을 넣었어요');
        }
      })
    );
    return li;
  }

  function photosChanged(msg) {
    toast(msg);
    renderPhotos();
    updatePhotoAlert();
  }

  // ---------- 연결 ----------
  function bind() {
    bindTabs();
    $('tpl-select').addEventListener('change', (e) => selectTemplate(e.target.value));
    $('mode-day').addEventListener('change', () => { setMode('day'); setRange(S.from, S.from); });
    $('mode-range').addEventListener('change', () => { setMode('range'); setRange(S.from, S.to); });
    $('date-from').addEventListener('change', (e) => { if (e.target.value) setRange(e.target.value, S.mode === 'day' ? e.target.value : S.to); });
    $('date-to').addEventListener('change', (e) => { if (e.target.value) setRange(S.from, e.target.value); });
    document.querySelectorAll('[data-quick]').forEach((b) => b.addEventListener('click', () => quick(b.dataset.quick)));
    $('check-all').addEventListener('click', () => setAllChecked(true));
    $('check-none').addEventListener('click', () => setAllChecked(false));
    $('preset-select').addEventListener('change', applyPreset);
    $('preset-save').addEventListener('click', savePreset);
    $('page-prev').addEventListener('click', () => { S.pageIdx--; S.selected = null; refreshPreview(); });
    $('page-next').addEventListener('click', () => { S.pageIdx++; S.selected = null; refreshPreview(); });
    $('preview-canvas').addEventListener('click', (e) => {
      const m = canvasHit(e);
      S.selected = m ? m.id : null;
      refreshPreview();
      if (m && window.matchMedia('(max-width: 1100px)').matches) $('cell-editor').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    $('cell-apply').addEventListener('click', () => applyCell(false));
    $('cell-reset').addEventListener('click', () => applyCell(true));
    $('btn-make').addEventListener('click', makePdf);
    $('photo-alert-go').addEventListener('click', () => {
      if (S.firstMissing) $('ph-month').value = S.firstMissing.date.slice(0, 7);
      showTab('photos');
      $('ph-month').closest('.card').scrollIntoView({ behavior: 'smooth' });
    });

    $('tpl-upload').addEventListener('change', (e) => { uploadTemplate(e.target.files[0]); e.target.value = ''; });
    J.editor.init({ toast, isVisible: () => !$('tab-templates').hidden, onSave: saveTemplate });

    $('ph-date').addEventListener('change', (e) => { if (!e.target.value) return; P.date = e.target.value; pickDefaultProgram(); renderPhotos(); });
    $('ph-camera').addEventListener('change', (e) => { uploadToday([...e.target.files]); e.target.value = ''; });
    $('ph-album').addEventListener('change', (e) => { uploadToday([...e.target.files]); e.target.value = ''; });
    $('ph-bulk').addEventListener('change', (e) => { uploadBulk([...e.target.files]); e.target.value = ''; });
    $('ph-month').addEventListener('change', renderMonth);

    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => { refreshPreview(); J.editor.render(); }, 200);
    });
  }

  async function init() {
    if (!window.pdfjsLib || !window.PDFLib) {
      $('example-note').className = 'chip chip-danger';
      $('example-note').textContent = 'PDF 도구를 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.';
      return;
    }
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    $('example-note').hidden = !J.data.isExample;
    J.output.downloads();
    bind();
    try {
      await Promise.all([document.fonts.load(`400 12px ${J.draw.FONT}`), document.fonts.load(`700 12px ${J.draw.FONT}`)]);
    } catch (e) { /* 글꼴을 못 불러와도 기본 글꼴로 계속 */ }
    await loadTemplates();
    fillTemplateSelect();
    const d = defaultDate();
    setMode('day');
    S.from = S.to = d;
    $('date-from').value = $('date-to').value = d;
    initPhotos();
    await selectTemplate(S.templates[0].id);
    renderTplList();
    const hash = location.hash.replace('#', '');
    showTab(TABS.includes(hash) ? hash : 'make');
  }

  init();
})(window.Journal);
