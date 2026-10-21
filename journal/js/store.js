/* 식사제공/운영일지 — 브라우저 저장소 (IndexedDB)
 * 공용 DB가 연결되기 전까지 양식·사진·출력 설정을 이 브라우저에만 저장합니다.
 * IndexedDB를 쓸 수 없는 창(사생활 보호 모드 등)에서는 화면을 닫을 때까지만 기억합니다.
 */
(function (J) {
  const DB_NAME = 'onul-journal';
  const STORES = ['templates', 'photos', 'presets'];
  const mem = { templates: new Map(), photos: new Map(), presets: new Map() };
  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          for (const s of STORES) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch (e) {
        resolve(null);
      }
    });
    return dbPromise;
  }

  function run(db, store, mode, fn) {
    return new Promise((resolve) => {
      try {
        const req = fn(db.transaction(store, mode).objectStore(store));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(undefined);
      } catch (e) {
        resolve(undefined);
      }
    });
  }

  const store = {
    async get(name, key) {
      const db = await open();
      if (!db) return mem[name].get(key);
      return run(db, name, 'readonly', (s) => s.get(key));
    },

    async put(name, key, value) {
      const db = await open();
      if (!db) { mem[name].set(key, value); return; }
      const ok = await run(db, name, 'readwrite', (s) => s.put(value, key));
      if (ok === undefined) mem[name].set(key, value);
    },

    async del(name, key) {
      const db = await open();
      mem[name].delete(key);
      if (db) await run(db, name, 'readwrite', (s) => s.delete(key));
    },

    async all(name) {
      const db = await open();
      const fromDb = db ? (await run(db, name, 'readonly', (s) => s.getAll())) || [] : [];
      return fromDb.concat([...mem[name].values()]);
    },

    // 사진: "날짜|사업" 하나에 여러 장
    photoKey: (date, program) => `${date}|${program}`,

    async getPhotos(date, program) {
      return (await store.get('photos', store.photoKey(date, program))) || [];
    },

    async addPhoto(date, program, photo) {
      const list = await store.getPhotos(date, program);
      list.push(photo);
      await store.put('photos', store.photoKey(date, program), list);
    },

    async removePhoto(date, program, id) {
      const list = (await store.getPhotos(date, program)).filter((p) => p.id !== id);
      if (list.length) await store.put('photos', store.photoKey(date, program), list);
      else await store.del('photos', store.photoKey(date, program));
    }
  };

  J.store = store;
})(window.Journal);
