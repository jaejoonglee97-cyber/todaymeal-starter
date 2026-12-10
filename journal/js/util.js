/* 식사제공/운영일지 — 공통 도구 (날짜, 예시 데이터용 난수, DOM 만들기) */
window.Journal = window.Journal || {};

(function (J) {
  const WD = ['일', '월', '화', '수', '목', '금', '토'];

  const U = {
    WD,

    parse(s) {
      const [y, m, d] = s.split('-').map(Number);
      return new Date(y, m - 1, d);
    },

    iso(dt) {
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    },

    addDays(s, n) {
      const d = U.parse(s);
      d.setDate(d.getDate() + n);
      return U.iso(d);
    },

    range(from, to) {
      const out = [];
      for (let c = from; c <= to; c = U.addDays(c, 1)) out.push(c);
      return out;
    },

    weekday(s) {
      return U.parse(s).getDay();
    },

    today() {
      return U.iso(window.TodayMeal ? TodayMeal.today() : new Date());   // 체험 중이면 교육 기준일
    },

    monthStart(s) {
      return s.slice(0, 8) + '01';
    },

    monthEnd(s) {
      const d = U.parse(U.monthStart(s));
      d.setMonth(d.getMonth() + 1);
      d.setDate(0);
      return U.iso(d);
    },

    short(s) {
      const d = U.parse(s);
      return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WD[d.getDay()]})`;
    },

    hash(str) {
      let h = 2166136261;
      for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return h >>> 0;
    },

    // 같은 seed면 언제나 같은 값이 나오는 난수 (예시 데이터용)
    rand(seed) {
      let x = U.hash(seed) || 1;
      return () => {
        x ^= x << 13; x >>>= 0;
        x ^= x >>> 17;
        x ^= x << 5; x >>>= 0;
        return x / 4294967296;
      };
    },

    pick(r, arr) {
      return arr[Math.floor(r() * arr.length)];
    },

    uid(prefix) {
      return `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
    },

    // el('button', {class: 'btn', onclick: fn}, '글자', childNode)
    el(tag, attrs, ...kids) {
      const n = document.createElement(tag);
      for (const [k, v] of Object.entries(attrs || {})) {
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
        else if (k === 'dataset') Object.assign(n.dataset, v);
        else if (v === true) n.setAttribute(k, '');
        else n.setAttribute(k, v);
      }
      for (const kid of kids.flat()) {
        if (kid === null || kid === undefined || kid === false) continue;
        n.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
      }
      return n;
    },

    cssVar(name) {
      return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    },

    nextFrame() {
      return new Promise((r) => requestAnimationFrame(() => r()));
    },

    dataUrlToBytes(url) {
      const b64 = url.slice(url.indexOf(',') + 1);
      const bin = atob(b64);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    },

    canvasToBytes(canvas, type) {
      return new Promise((resolve) => {
        canvas.toBlob(async (blob) => resolve(new Uint8Array(await blob.arrayBuffer())), type);
      });
    }
  };

  J.util = U;
})(window.Journal);
