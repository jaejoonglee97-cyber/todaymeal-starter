/* 식사제공/운영일지 — 사진 처리 (줄이기, 찍은 날짜 읽기) */
(function (J) {
  const MAX_SIDE = 1280;

  // JPEG 사진 정보(EXIF)에서 찍은 날짜를 읽습니다. 없으면 null
  function exifDate(buf) {
    try {
      const v = new DataView(buf);
      if (v.getUint16(0) !== 0xffd8) return null;
      let o = 2;
      while (o + 4 < v.byteLength) {
        const marker = v.getUint16(o);
        const len = v.getUint16(o + 2);
        if (marker === 0xffe1 && v.getUint32(o + 4) === 0x45786966) {
          const t = o + 10;
          const le = v.getUint16(t) === 0x4949;
          const g16 = (p) => v.getUint16(p, le);
          const g32 = (p) => v.getUint32(p, le);
          const find = (ifd, tag) => {
            const n = g16(t + ifd);
            for (let i = 0; i < n; i++) {
              const e = t + ifd + 2 + i * 12;
              if (g16(e) === tag) return e;
            }
            return null;
          };
          const readAscii = (e) => {
            const off = g32(e + 8);
            let s = '';
            for (let i = 0; i < 19; i++) s += String.fromCharCode(v.getUint8(t + off + i));
            const m = s.match(/^(\d{4}):(\d{2}):(\d{2})/);
            return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
          };
          const ifd0 = g32(t + 4);
          const exifPtr = find(ifd0, 0x8769);
          if (exifPtr !== null) {
            const sub = g32(exifPtr + 8);
            const e = find(sub, 0x9003) ?? find(sub, 0x9004);
            if (e !== null) return readAscii(e);
          }
          const e0 = find(ifd0, 0x0132);
          return e0 !== null ? readAscii(e0) : null;
        }
        if ((marker & 0xff00) !== 0xff00) break;
        o += 2 + len;
      }
    } catch (e) { /* 날짜를 못 읽으면 null */ }
    return null;
  }

  function loadFileImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('사진을 열 수 없어요')); };
      img.src = url;
    });
  }

  // 올린 사진을 긴 변 1280px JPEG로 줄이고, 찍은 날짜를 함께 돌려줍니다
  async function prepare(file) {
    const buf = await file.arrayBuffer();
    const taken = exifDate(buf);
    const img = await loadFileImage(file);
    const r = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * r);
    c.height = Math.round(img.naturalHeight * r);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return {
      id: J.util.uid('ph'),
      dataUrl: c.toDataURL('image/jpeg', 0.85),
      takenAt: taken,
      fileDate: file.lastModified ? J.util.iso(new Date(file.lastModified)) : null,
      uploadedAt: new Date().toISOString()
    };
  }

  J.photos = { exifDate, prepare };
})(window.Journal);
