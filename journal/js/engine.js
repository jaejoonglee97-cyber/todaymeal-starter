/* 식사제공/운영일지 — 쪽 만들기와 칸 값 채우기
 * 양식(template) + 출력 기간 → 쪽 목록 → 쪽마다 칸 값
 */
(function (J) {
  const U = J.util;
  const F = J.fields;

  /* 출력 기간 안의 쪽 목록
   * day_all     : 운영하는 사업이 하나라도 있는 날마다 양식 전체 쪽
   * day_program : 사업 순서대로, 그 사업 운영일마다 양식 전체 쪽
   */
  function pages(tpl, from, to) {
    const out = [];
    const dates = U.range(from, to);
    const pageCount = tpl.pages.length;
    const push = (date, program) => {
      for (let i = 0; i < pageCount; i++) out.push({ date, program, pageIndex: i, key: `${date}|${program || ''}|${i}` });
    };
    if (tpl.unit === 'day_program') {
      for (const p of tpl.programs) for (const d of dates) if (J.data.operates(p, d)) push(d, p);
    } else {
      for (const d of dates) if (tpl.programs.some((p) => J.data.operates(p, d))) push(d, null);
    }
    return out;
  }

  const text = (t, status) => ({ kind: 'text', text: t, images: [], status: status || (t ? 'ok' : 'empty') });
  const rest = (kind) => ({ kind: kind || 'text', text: '', images: [], status: 'rest' });

  async function resolveField(m, page, tpl) {
    const key = m.fieldKey;
    const D = J.data;
    const date = page.date;
    const parts = key.split('.');
    const prog = (p) => (p === '@' ? page.program : p);
    const operatingPrograms = tpl.programs.filter((p) => D.operates(p, date));

    if (key === 'manual') return text('', 'manual');

    switch (parts[0]) {
      case 'org':
        return text(D.org().name);

      case 'journal': {
        const d = U.parse(date);
        if (parts[1] === 'date') return text(F.fmtDate(date, m.format || 'long'));
        if (parts[1] === 'weekday') return text(U.WD[d.getDay()] + '요일');
        if (parts[1] === 'month') return text(`${d.getMonth() + 1}월`);
        if (parts[1] === 'programMark') {
          const on = (p) => (tpl.unit === 'day_program' ? p === page.program : D.operates(p, date));
          const name = (p) => (m.format === 'squareShort' ? F.program(p).short : F.program(p).name);
          const sep = m.format === 'squareShort' ? ' ' : ', ';
          return text(tpl.programs.map((p) => `${on(p) ? '■' : '□'}${name(p)}`).join(sep));
        }
        if (parts[1] === 'notes') return text(D.notes(date));
        if (parts[1] === 'issues') return text(D.issues(date));
        break;
      }

      case 'mark': {
        const p = prog(parts[1]);
        const on = tpl.unit === 'day_program' ? p === page.program : D.operates(p, date);
        if (m.format === 'ox') return text(on ? 'O' : 'X');
        return text(on ? '( ○ )' : '( - )');
      }

      case 'meal': {
        const p = prog(parts[1]);
        const t = parts[2];
        const style = m.format || 'comma';
        if (p === 'sum') {
          const n = tpl.programs.reduce((acc, q) => acc + D.mealStats(q, date)[t], 0);
          return text(F.fmtNumber(n, style));
        }
        const n = D.mealStats(p, date)[t];
        return text(F.fmtNumber(n, style), t === 'today' && !D.operates(p, date) ? 'rest' : 'ok');
      }

      case 'menu': {
        const p = prog(parts[1]);
        if (!D.operates(p, date)) return rest();
        return text(D.menu(p, date).join(m.format === 'newline' ? '\n' : ', '));
      }

      case 'photo': {
        const p = prog(parts[1]);
        if (!D.operates(p, date)) return rest('image');
        const list = await D.photos(p, date);
        const images = await Promise.all(list.map((ph) => J.draw.loadImage(ph.src)));
        return { kind: 'image', text: '', images, example: list.some((ph) => ph.example), status: images.length ? 'ok' : 'empty' };
      }

      case 'staff': {
        if (parts[1] === 'sum') {
          if (!operatingPrograms.length) return rest();
          return text(operatingPrograms.map((p) => `[${F.program(p).short}] ` + D.staff(p).join('  ')).join('\n'));
        }
        const p = prog(parts[1]);
        if (!D.operates(p, date)) return rest();
        return text(D.staff(p).join('\n'));
      }

      case 'absence': {
        const kind = parts[1] === '@' ? (page.program === 'dining' ? 'dining' : 'delivery') : parts[1];
        const open = kind === 'dining' ? D.operates('dining', date) : D.operates('sidedish', date) || D.operates('lunchbox', date);
        if (!open) return rest();
        return text(D.absence(kind, date).join('\n'));
      }
    }
    return text('');
  }

  /* 한 쪽의 칸 값
   * checked: 출력하기로 고른 항목 키(Set) / overrides: 미리보기에서 고친 값(Map "쪽키|칸id" → 글자)
   */
  async function resolvePage(tpl, page, checked, overrides) {
    const out = {};
    for (const m of tpl.mappings) {
      if (m.page !== page.pageIndex) continue;
      const kind = (F.get(m.fieldKey) || {}).kind || 'text';
      if (!m.fieldKey) { out[m.id] = { kind, text: '', images: [], status: 'unlinked' }; continue; }
      if (!checked.has(m.fieldKey)) { out[m.id] = { kind, text: '', images: [], status: 'off' }; continue; }
      const v = await resolveField(m, page, tpl);
      const ov = overrides.get(`${page.key}|${m.id}`);
      if (ov !== undefined && v.kind === 'text') {
        v.auto = v.text;
        v.text = ov;
        v.status = ov ? 'edited' : (m.fieldKey === 'manual' ? 'manual' : 'empty');
      }
      out[m.id] = v;
    }
    return out;
  }

  const STATUS = {
    ok: ['chip-ok', '자동 입력'],
    edited: ['chip-ok', '고침'],
    manual: ['chip-warn', '직접 입력 필요'],
    over: ['chip-warn', '글자 넘침'],
    empty: ['chip-danger', '기록 없음'],
    rest: ['chip-none', '운영 안 함'],
    off: ['chip-none', '출력 안 함'],
    unlinked: ['chip-none', '연결 안 됨']
  };

  J.engine = { pages, resolvePage, STATUS };
})(window.Journal);
