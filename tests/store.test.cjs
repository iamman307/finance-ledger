// GitStore：大檔案讀取與「不完整資料不覆蓋」保險。用假的 fetch / localStorage 跑。
const assert = require('assert');
const mem = new Map();
let LS_QUOTA = Infinity; // 模擬手機瀏覽器 localStorage 約 5 MB 的上限
const lsUsed = () => [...mem].reduce((a, [k, v]) => a + k.length + v.length, 0);
globalThis.localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { const prev = mem.get(k); mem.set(k, String(v)); if (lsUsed() > LS_QUOTA) { if (prev == null) mem.delete(k); else mem.set(k, prev); throw new Error('QuotaExceededError'); } }, removeItem: k => mem.delete(k), key: i => [...mem.keys()][i], get length() { return mem.size; } };

// 最小的 IndexedDB 替身：只實作照片佇列用到的部分（open / objectStore put get delete getAll getAllKeys）
function fakeIndexedDB() {
  const dbs = new Map();
  const later = f => setTimeout(f, 0);
  return {
    dbs,
    open(name) {
      const r = {};
      later(() => {
        const fresh = !dbs.has(name); if (fresh) dbs.set(name, new Map());
        const stores = dbs.get(name);
        const db = {
          objectStoreNames: { contains: n => stores.has(n) },
          createObjectStore(n) { stores.set(n, new Map()); },
          transaction(n) {
            const data = stores.get(n), t = {}, ops = [];
            const req = f => { const q = {}; ops.push(() => { q.result = f(); }); return q; };
            t.objectStore = () => ({ put: (v, k) => req(() => (data.set(k, v), k)), get: k => req(() => data.get(k)), delete: k => req(() => { data.delete(k); }), getAll: () => req(() => [...data.keys()].sort().map(k => data.get(k))), getAllKeys: () => req(() => [...data.keys()].sort()) });
            later(() => { ops.forEach(f => f()); t.oncomplete && t.oncomplete(); });
            return t;
          },
        };
        r.result = db; if (fresh && r.onupgradeneeded) r.onupgradeneeded(); r.onsuccess && r.onsuccess();
      });
      return r;
    },
  };
}
require('../store.js');
const b64 = s => Buffer.from(s, 'utf8').toString('base64');
const STATE = JSON.stringify({ config: { main: { budgets: [] } }, ovr: {}, manual: { m1: { date: '2026-11-01', amount: 100, desc: '午餐' } }, nw: {} });

function fakeGitHub({ big, blobBroken }) {
  const puts = [];
  globalThis.fetch = async (url, opts = {}) => {
    const p = url.replace('https://api.github.com/repos/o/r', '').split('?')[0];
    const json = (status, body) => ({ ok: status < 400, status, statusText: String(status), json: async () => body });
    if ((opts.method || 'GET') === 'PUT') { puts.push({ p, text: Buffer.from(JSON.parse(opts.body).content, 'base64').toString('utf8') }); return json(200, { content: { sha: 'new' } }); }
    if (p === '/contents/raw') return json(200, []);
    if (p === '/contents/state.json') return json(200, big ? { path: 'state.json', sha: 's1', size: STATE.length, content: '', encoding: 'none' } : { path: 'state.json', sha: 's1', size: STATE.length, content: b64(STATE), encoding: 'base64' });
    if (p === '/git/blobs/s1') return blobBroken ? json(500, { message: 'boom' }) : json(200, { content: b64(STATE), encoding: 'base64' });
    return json(404, {});
  };
  return puts;
}
const flushNow = async s => { clearTimeout(s.timer); await s.flush(); };

(async () => {
  { // 一般大小：照常讀
    mem.clear(); fakeGitHub({});
    const s = new GitStore({ owner: 'o', repo: 'r', token: 't' }); await s.load();
    assert.strictEqual(s.docs.get('manual/m1').desc, '午餐'); assert.ok(s.docs.has('config/main'));
  }
  { // 超過 1 MB（content 是空的）：改用 blobs 讀到完整內容
    mem.clear(); fakeGitHub({ big: true });
    const s = new GitStore({ owner: 'o', repo: 'r', token: 't' }); await s.load();
    assert.strictEqual(s.docs.get('manual/m1').amount, 100); assert.ok(s.docs.has('config/main'));
    await s.refresh(); assert.ok(s.docs.has('config/main'));
  }
  { // 讀不到完整內容：load 要失敗，不能當成空帳本
    mem.clear(); fakeGitHub({ big: true, blobBroken: true });
    const s = new GitStore({ owner: 'o', repo: 'r', token: 't' });
    await assert.rejects(() => s.load()); assert.strictEqual(s.docs.size, 0);
  }
  { // 保險：設定不見時拒絕寫出 state.json；正常時照常寫
    mem.clear(); const puts = fakeGitHub({});
    const s = new GitStore({ owner: 'o', repo: 'r', token: 't' }); await s.load();
    const ok = s.doc('manual/m2').set({ date: '2026-11-02', amount: 50 }); await flushNow(s); await ok;
    assert.strictEqual(puts.length, 1); assert.ok(JSON.parse(puts[0].text).config.main);
    s.docs.delete('config/main'); // 模擬記憶體資料壞掉
    const bad = s.doc('manual/m3').set({ date: '2026-11-03', amount: 70 }); bad.catch(() => {}); await flushNow(s);
    await assert.rejects(() => bad, e => e.code === 'guard');
    assert.strictEqual(puts.length, 1, '不完整的資料不能寫回 GitHub');
    assert.ok(JSON.parse(mem.get('fin.pending:o/r')).some(o => o.path === 'manual/m3'), '沒存成功的編輯要留在這台裝置');
  }
  { // 全新的 repo（還沒有 state.json）：可以正常建立
    mem.clear(); const puts = fakeGitHub({});
    const orig = globalThis.fetch;
    globalThis.fetch = async (url, opts = {}) => (url.includes('/contents/state.json') && (opts.method || 'GET') === 'GET') ? { ok: false, status: 404, statusText: '404', json: async () => ({}) } : orig(url, opts);
    const s = new GitStore({ owner: 'o', repo: 'r', token: 't' }); await s.load();
    const p = s.doc('config/main').set({ budgets: [] }); await flushNow(s); await p;
    assert.strictEqual(puts.length, 1);
  }
  // ---- 同步途中記帳不能掉：可控制的假 GitHub（GET state.json 可以卡住，PUT 檢查 sha，有 ETag）
  function slowGitHub() {
    const g = { remote: JSON.parse(STATE), sha: 1, gate: null, puts: 0, gets: 0, inm: [] };
    const json = (status, body, etag) => ({ ok: status < 400, status, statusText: String(status), headers: { get: k => (k === 'ETag' ? etag || null : null) }, json: async () => body });
    globalThis.fetch = async (url, opts = {}) => {
      const p = url.replace('https://api.github.com/repos/o/r', '').split('?')[0];
      const m = opts.method || 'GET', tag = '"s' + g.sha + '"', inm = (opts.headers || {})['If-None-Match'];
      if (p === '/contents/raw') return json(200, []);
      if (p === '/contents/state.json' && m === 'GET') {
        g.gets++; g.inm.push(inm || null);
        if (g.gate) await g.gate;
        if (inm === tag) return json(304, null);
        return json(200, { path: 'state.json', sha: 's' + g.sha, size: 10, encoding: 'base64', content: b64(JSON.stringify(g.remote)) }, tag);
      }
      if (p === '/contents/state.json' && m === 'PUT') {
        const b = JSON.parse(opts.body);
        if (b.sha !== 's' + g.sha) return json(409, { message: 'sha mismatch' });
        g.remote = JSON.parse(Buffer.from(b.content, 'base64').toString('utf8')); g.sha++; g.puts++;
        return json(200, { content: { sha: 's' + g.sha } });
      }
      return json(404, {});
    };
    g.hold = () => { let open; g.gate = new Promise(r => { open = r; }); return () => { g.gate = null; open(); }; };
    g.otherDevice = (id, d) => { g.remote.manual[id] = d; g.sha++; };
    return g;
  }
  const tick = ms => new Promise(r => setTimeout(r, ms));
  { // refresh 等網路時記了一筆：refresh 回來不能把它蓋掉，存檔後 GitHub 上要有
    mem.clear(); const g = slowGitHub();
    const s = new GitStore({ owner: 'o', repo: 'r', token: 't' }); await s.load();
    g.otherDevice('fromPhone', { date: '2026-11-05', amount: 30 });
    const release = g.hold();
    const rp = s.refresh(); await tick(5);
    const w = s.doc('manual/new').set({ date: '2026-11-06', amount: 80 });
    release(); await rp;
    assert.ok(s.docs.has('manual/new'), 'refresh 不能蓋掉剛記的');
    await flushNow(s); await w;
    assert.ok(g.remote.manual.new, '剛記的要存上 GitHub');
    assert.ok(g.remote.manual.fromPhone, '另一台裝置記的也要保留');
    await s.refresh(); assert.ok(s.docs.has('manual/fromPhone'));
  }
  { // 存檔順利時畫面只要更新一次（記下的當下）；撞到別台裝置、重新讀過檔才再更新
    mem.clear(); const g = slowGitHub();
    const s = new GitStore({ owner: 'o', repo: 'r', token: 't' }); await s.load(); let n = 0; s.subs.add(() => n++);
    const a = s.doc('manual/a').set({ date: '2026-11-06', amount: 1 }); await flushNow(s); await a; assert.strictEqual(n, 1, '上傳完不用整本再算一次');
    g.otherDevice('fromPhone', { date: '2026-11-05', amount: 30 }); n = 0;
    const b = s.doc('manual/b').set({ date: '2026-11-06', amount: 2 }); await flushNow(s); await b; assert.strictEqual(n, 2); assert.ok(s.docs.has('manual/fromPhone'), '另一台記的也要出現');
  }
  { // 存檔撞到另一台裝置（409）→ 重新讀檔期間又記一筆：兩筆都要存上去
    mem.clear(); const g = slowGitHub();
    const s = new GitStore({ owner: 'o', repo: 'r', token: 't' }); await s.load();
    g.otherDevice('fromPhone', { date: '2026-11-05', amount: 30 });
    const release = g.hold();
    const w1 = s.doc('manual/first').set({ date: '2026-11-06', amount: 1 });
    clearTimeout(s.timer); const fp = s.flush(); await tick(5); // PUT 409，正在等重新讀檔
    const w2 = s.doc('manual/second').set({ date: '2026-11-06', amount: 2 });
    release(); await fp; await w1;
    assert.ok(s.docs.has('manual/second'), '重新讀檔不能蓋掉期間記的');
    await flushNow(s); await w2;
    for (const k of ['first', 'second', 'fromPhone']) assert.ok(g.remote.manual[k], `GitHub 上要有 ${k}`);
  }
  { // ETag：沒變時 refresh 收到 304，不重新套用；變了照常更新
    mem.clear(); const g = slowGitHub();
    const s = new GitStore({ owner: 'o', repo: 'r', token: 't' }); await s.load();
    await s.refresh(); // 第一次拿到 ETag
    let emits = 0; s.subs.add(() => emits++);
    await s.refresh();
    assert.strictEqual(g.inm[g.inm.length - 1], '"s1"', '要帶 If-None-Match');
    assert.strictEqual(emits, 0, '304 不用重算畫面');
    g.otherDevice('x', { date: '2026-11-07', amount: 9 });
    await s.refresh(); assert.ok(s.docs.has('manual/x')); assert.strictEqual(emits, 1);
  }
  { // refresh 拿到新內容但期間記了帳而放棄：ETag 不能記下來，下次還要重新下載
    mem.clear(); const g = slowGitHub();
    const s = new GitStore({ owner: 'o', repo: 'r', token: 't' }); await s.load();
    await s.refresh();
    g.otherDevice('y', { date: '2026-11-08', amount: 5 });
    const release = g.hold(); const rp = s.refresh(); await tick(5);
    const w = s.doc('manual/z').set({ date: '2026-11-08', amount: 6 }); release(); await rp;
    await flushNow(s); await w;
    await s.refresh();
    assert.ok(s.docs.has('manual/y') && s.docs.has('manual/z'));
  }
  { // 收據照片：離線連拍 12 張（每張約 0.9 MB），全部存在 IndexedDB，重開 App 還在，連上網路後全部上傳
    mem.clear(); LS_QUOTA = 5e6; globalThis.indexedDB = fakeIndexedDB();
    const photo = i => String(i).padStart(2, '0') + 'x'.repeat(900000);
    let online = false; const puts = [];
    globalThis.fetch = async (url, opts = {}) => {
      if (!online) throw new TypeError('Failed to fetch');
      const p = url.replace('https://api.github.com/repos/o/r', '').split('?')[0];
      if ((opts.method || 'GET') === 'PUT') { puts.push(p); return { ok: true, status: 201, json: async () => ({ content: { sha: 'x' } }) }; }
      return { ok: false, status: 404, statusText: '404', json: async () => ({}) };
    };
    const s = new GitStore({ owner: 'o', repo: 'r', token: 't' });
    for (let i = 0; i < 12; i++) assert.strictEqual(await s.queuePhoto(`photos/2031-05/p${i}.jpg`, photo(i)), true, `第 ${i + 1} 張要存得下`);
    await s.flushPhotos();
    assert.strictEqual(mem.get('fin.photoq'), undefined, '照片不再放 localStorage');
    const s2 = new GitStore({ owner: 'o', repo: 'r', token: 't' }); // 模擬關掉 App 再打開
    assert.strictEqual(await s2.pendingPhotos(), 12);
    assert.ok((await s2.photoUrl('photos/2031-05/p3.jpg')).startsWith('data:image/jpeg;base64,03'), '離線也看得到照片');
    online = true; await s2.flushPhotos();
    assert.strictEqual(puts.length, 12); assert.strictEqual(await s2.pendingPhotos(), 0);
  }
  { // 舊版留在 localStorage 的照片：搬進 IndexedDB，搬完刪掉 localStorage 那份，之後照常上傳
    mem.clear(); LS_QUOTA = Infinity; globalThis.indexedDB = fakeIndexedDB();
    mem.set('fin.photoq', JSON.stringify({ 'photos/2031-05/a.jpg': 'AAA', 'photos/2031-05/b.jpg': 'BBB' }));
    globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
    const s = new GitStore({ owner: 'o', repo: 'r', token: 't' });
    assert.strictEqual(await s.pendingPhotos(), 2);
    assert.strictEqual(mem.get('fin.photoq'), undefined);
    assert.strictEqual(await s.photoq.get('photos/2031-05/b.jpg'), 'BBB');
  }
  { // 沒有 IndexedDB 的瀏覽器：退回 localStorage，存不下時 queuePhoto 回 false（App 會提醒保持開著）
    mem.clear(); LS_QUOTA = 5e6; delete globalThis.indexedDB;
    globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
    const s = new GitStore({ owner: 'o', repo: 'r', token: 't' });
    const kept = []; for (let i = 0; i < 7; i++) kept.push(await s.queuePhoto(`photos/2031-05/q${i}.jpg`, 'y'.repeat(900000)));
    assert.deepStrictEqual(kept, [true, true, true, true, true, false, false]);
    assert.strictEqual(await s.pendingPhotos(), 7, '存不下的照片還留在記憶體裡等上傳');
    LS_QUOTA = Infinity;
  }
  // ---- GitHub 回舊內容時，剛記的帳不能從畫面上消失（2026-12 真的發生過：加照片時整筆被蓋成只剩照片）
  { // 同步檢查比存檔早送出、比存檔晚回來：回來的是存檔前的內容，要丟掉
    mem.clear(); const g = slowGitHub();
    const s = new GitStore({ owner: 'o', repo: 'r', token: 't' }); await s.load();
    const orig = globalThis.fetch; let release; const gate = new Promise(r => { release = r; }); let held = false;
    globalThis.fetch = async (url, opts = {}) => {
      if (!held && url.includes('/contents/state.json') && (opts.method || 'GET') === 'GET') { held = true; const r = await orig(url, { ...opts, headers: {} }); const body = await r.json(); await gate; return { ...r, json: async () => body }; }
      return orig(url, opts);
    };
    const rp = s.refresh(); await tick(5);
    const w = s.doc('manual/new').set({ date: '2026-11-06', amount: 80 }); await flushNow(s); await w;
    release(); await rp;
    assert.ok(s.docs.has('manual/new'), '存檔後才回來的舊內容不能套用');
    assert.strictEqual(s.files.get('state.json'), 's' + g.sha, 'sha 要維持最新的');
  }
  { // 存檔後馬上同步，GitHub 還回舊版本：先不理它；真的是別台裝置改的照常套用
    mem.clear(); const g = slowGitHub();
    const s = new GitStore({ owner: 'o', repo: 'r', token: 't' }); await s.load();
    const old = { remote: JSON.parse(JSON.stringify(g.remote)), sha: g.sha };
    const w = s.doc('manual/new').set({ date: '2026-11-06', amount: 80 }); await flushNow(s); await w;
    const now = { remote: g.remote, sha: g.sha }; Object.assign(g, old); // GitHub 暫時回舊的
    await s.refresh(); assert.ok(s.docs.has('manual/new'), '舊版本不能蓋掉剛記的');
    Object.assign(g, now); g.otherDevice('fromPhone', { date: '2026-11-07', amount: 9 });
    await s.refresh(); assert.ok(s.docs.has('manual/fromPhone') && s.docs.has('manual/new'), '別台裝置改的要拿到');
  }
  { // 手動記的帳沒有日期或金額就不寫，不會把原本的蓋成空殼
    mem.clear(); fakeGitHub({});
    const s = new GitStore({ owner: 'o', repo: 'r', token: 't' }); await s.load();
    for (const bad of [{ photos: ['x.jpg'] }, { date: '2026-11-01', amount: null }, { date: '', amount: 5 }, { date: '2026-11-01', amount: NaN }]) assert.throws(() => s.doc('manual/m1').set(bad), e => e.code === 'invalid');
    assert.strictEqual(s.docs.get('manual/m1').desc, '午餐'); assert.strictEqual(s.dirty.size, 0);
  }
  { // 還沒上傳的編輯跟著資料 repo 走：換 repo 不會跑進去，換回來還在；舊版沒分 repo 的會搬過來
    mem.clear(); globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
    const a = new GitStore({ owner: 'o', repo: 'r', token: 't' }); a.doc('manual/off').set({ date: '2026-11-08', amount: 5 }).catch(() => {}); await flushNow(a);
    const b = new GitStore({ owner: 'o', repo: 'other', token: 't' }); assert.strictEqual(b.restorePending(), 0); assert.ok(!b.docs.has('manual/off'));
    const a2 = new GitStore({ owner: 'o', repo: 'r', token: 't' }); assert.strictEqual(a2.restorePending(), 1); assert.ok(a2.docs.has('manual/off')); clearTimeout(a2.timer);
    mem.clear(); mem.set('fin.pending', JSON.stringify([{ op: 'set', path: 'manual/legacy', data: { date: '2026-11-09', amount: 6 } }]));
    const c = new GitStore({ owner: 'o', repo: 'r', token: 't' }); assert.strictEqual(c.restorePending(), 1); clearTimeout(c.timer);
    assert.ok(c.docs.has('manual/legacy')); assert.ok(!mem.has('fin.pending') && mem.has('fin.pending:o/r'));
  }
  { // 這台裝置存不下還沒上傳的編輯：要標記出來（App 會提醒不要關掉）
    mem.clear(); LS_QUOTA = 200; globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
    const s = new GitStore({ owner: 'o', repo: 'r', token: 't' }); s.doc('manual/big').set({ date: '2026-11-08', amount: 5, desc: '長'.repeat(500) }).catch(() => {}); await flushNow(s);
    assert.strictEqual(s.pendingKept, false); LS_QUOTA = Infinity;
    s.persistPending(); assert.strictEqual(s.pendingKept, true);
  }
  { // 照片：正在上傳時又拍的也要送出去；跟別的存檔撞到（409）會再試，一張傳不上去不擋住後面的
    mem.clear(); globalThis.indexedDB = fakeIndexedDB(); const puts = []; let clash = 2, open; const gate = new Promise(r => { open = r; });
    globalThis.fetch = async (url, opts = {}) => {
      const p = decodeURIComponent(url.replace('https://api.github.com/repos/o/r/contents/', '').split('?')[0]), json = (status, body) => ({ ok: status < 400, status, statusText: String(status), json: async () => body });
      if ((opts.method || 'GET') !== 'PUT') return json(404, {});
      if (p === 'photos/a.jpg') await gate;
      if (p === 'photos/bad.jpg') return json(422, { message: 'nope' });
      if (p === 'photos/b.jpg' && clash-- > 0) return json(409, { message: 'conflict' });
      puts.push(p); return json(201, {});
    };
    const s = new GitStore({ owner: 'o', repo: 'r', token: 't' });
    await s.queuePhoto('photos/a.jpg', 'A'); await s.queuePhoto('photos/bad.jpg', 'X'); await s.queuePhoto('photos/b.jpg', 'B');
    open(); await s.photoFlushing;
    assert.deepStrictEqual(puts, ['photos/a.jpg', 'photos/b.jpg']); assert.strictEqual(await s.pendingPhotos(), 1, '傳不上去的那張留著下次再試');
    delete globalThis.indexedDB;
  }
  // ---- putText：直接寫一個檔（Stock Claude 備份）
  {
    const gh = (init, opt = {}) => { const g = { file: init, puts: [], gets: 0, conflicts: opt.conflicts || 0 };
      globalThis.fetch = async (url, o = {}) => {
        if (opt.offline) throw new TypeError('Failed to fetch');
        const json = (status, b) => ({ ok: status < 400, status, statusText: String(status), json: async () => b });
        if ((o.method || 'GET') === 'GET') { g.gets++; return g.file == null ? json(404, {}) : json(200, { path: 'backup/x.json', sha: 'sha' + g.gets, size: g.file.length, content: b64(g.file), encoding: 'base64' }); }
        const b = JSON.parse(o.body); if (g.conflicts-- > 0) return json(409, { message: 'conflict' });
        g.puts.push(b); g.file = Buffer.from(b.content, 'base64').toString('utf8'); return json(200, { content: { sha: 'n' } });
      }; return g; };
    const S = () => new GitStore({ owner: 'o', repo: 'r', token: 't' }), put = (keep) => S().putText('backup/x.json', '新', 'm', keep);
    mem.clear(); let g = gh(null); assert.strictEqual(await put(), 'saved'); assert.strictEqual(g.puts[0].sha, undefined, '第一次新增不帶 sha'); assert.strictEqual(g.file, '新');
    g = gh('新'); assert.strictEqual(await put(), 'same'); assert.strictEqual(g.puts.length, 0, '一樣就不寫');
    g = gh('舊'); assert.strictEqual(await put(), 'saved'); assert.strictEqual(g.puts[0].sha, 'sha1');
    g = gh('舊', { conflicts: 1 }); assert.strictEqual(await put(), 'saved'); assert.strictEqual(g.puts[0].sha, 'sha2', '撞到就重讀 sha 再試');
    g = gh('舊', { conflicts: 9 }); await assert.rejects(put(), e => e.code === 'conflict'); assert.strictEqual(g.gets, 3);
    g = gh('舊'); assert.strictEqual(await put(old => old === '舊'), 'kept'); assert.strictEqual(g.puts.length, 0);
    gh(null, { offline: true }); await assert.rejects(put(), TypeError);
    gh(null); const s = S(); await s.putText('backup/x.json', '新', 'm'); assert.ok(![...s.docs.keys()].some(k => k.includes('backup')) && ![...mem.keys()].some(k => k.startsWith('fin.c.')), '不進 docs、不佔快取');
  }
  // ---- 先用快取開起來，再連線
  const boot = async (o = {}) => { const s = new GitStore({ owner: 'o', repo: o.repo || 'r', token: 't' }); return [s, await s.startFromCache()]; };
  for (const idb of [true, false]) { // IndexedDB 和退回 localStorage 兩種都要能用
    mem.clear(); if (idb) globalThis.indexedDB = fakeIndexedDB(); else delete globalThis.indexedDB;
    const g = slowGitHub(), slow = globalThis.fetch; let access = 'ok', gets = 0;
    globalThis.fetch = async (url, opts = {}) => {
      const p = url.replace('https://api.github.com/repos/o/r', '').split('?')[0], json = (status, body) => ({ ok: status < 400, status, statusText: String(status), headers: { get: () => null }, json: async () => body });
      if (access === 'off') throw new TypeError('Failed to fetch');
      if (p === '') return access === '401' ? json(401, { message: 'Bad credentials' }) : json(200, { private: access !== 'public', default_branch: 'main', permissions: { push: true } });
      if (access === '401') return json(401, { message: 'Bad credentials' });
      gets++; return slow(url, opts);
    };
    { const [s, ok] = await boot(); assert.strictEqual(ok, false, '第一次沒有快取'); await s.checkAccess(); await s.load(); const w = s.doc('manual/c1').set({ date: '2026-11-10', amount: 7 }); await flushNow(s); await w; await s.refresh(); await tick(5); }
    { const [s, ok] = await boot(); assert.ok(ok && s.docs.has('manual/m1') && s.docs.has('manual/c1'), '沒連線就有上次的內容'); assert.strictEqual((await boot({ repo: 'other' }))[1], false, '別的 repo 讀不到');
      const n = g.gets; await s.connect(); assert.strictEqual(s.status, 'synced'); assert.strictEqual(g.inm[n], '"s' + g.sha + '"', '沒變的話帶 ETag 問，不用重新下載');
      g.otherDevice('fromPhone', { date: '2026-11-11', amount: 3 }); await s.refresh(); assert.ok(s.docs.has('manual/fromPhone')); await tick(5); }
    { access = 'off'; const [s, ok] = await boot(); assert.ok(ok && s.docs.has('manual/fromPhone')); s.doc('manual/off1').set({ date: '2026-11-12', amount: 4 }).catch(() => {}); await flushNow(s); assert.strictEqual(s.status, 'offline'); await assert.rejects(s.connect()); assert.strictEqual(s.pendingOps().length, 1);
      access = 'ok'; await s.connect(); assert.ok(g.remote.manual.off1, '連上後補傳'); assert.strictEqual(s.pendingOps().length, 0); await tick(5); }
    { access = '401'; const [s] = await boot(), before = g.puts; s.doc('manual/exp').set({ date: '2026-11-13', amount: 5 }).catch(() => {}); await flushNow(s); assert.strictEqual(s.status, 'auth'); assert.strictEqual(g.puts, before);
      const [s2] = await boot(); assert.strictEqual(s2.restorePending(), 1, 'token 過期時記的帳還在'); clearTimeout(s2.timer); access = 'ok'; await s2.connect(); assert.ok(g.remote.manual.exp, '換好 token 後補傳'); await tick(5); }
    { access = 'public'; const [s] = await boot(), before = g.puts; s.doc('manual/pub').set({ date: '2026-11-14', amount: 6 }).catch(() => {}); await flushNow(s); assert.strictEqual(g.puts, before, 'repo 變公開就不准寫'); await assert.rejects(s.connect(), e => e.code === 'public_repo'); }
    if (!idb) assert.ok([...mem.keys()].some(k => k.startsWith('fin.c.')));
  }
  { // 舊版放在 localStorage 的快取：搬進 IndexedDB，把 localStorage 的空間還出來（跟 Stock Claude 共用）
    mem.clear(); globalThis.indexedDB = fakeIndexedDB(); mem.set('fin.c.state.json', JSON.stringify({ sha: 's9', text: STATE })); mem.set('fin.c.raw/2026-11.json', JSON.stringify({ sha: 'r1', text: '{}' })); mem.set('stock-claude:db', 'X');
    const [s, ok] = await boot(); assert.ok(ok && s.files.get('state.json') === 's9' && s.files.get('raw/2026-11.json') === 'r1');
    assert.deepStrictEqual([...mem.keys()], ['stock-claude:db'], '別的 App 的資料不能動');
  }
  { // 離線時少了某個舊月份要看得出來；別台裝置刪掉的原始檔這裡也拿掉；壞掉的快取不能讓 App 打不開
    mem.clear(); globalThis.indexedDB = fakeIndexedDB(); const raw = { '2026-10': '{"app.2026-10.a":{"kind":"app","month":"2026-10","rows":[]}}', '2026-11': '{"app.2026-11.a":{"kind":"app","month":"2026-11","rows":[]}}' };
    globalThis.fetch = async (url, opts = {}) => { const p = url.replace('https://api.github.com/repos/o/r', '').split('?')[0], json = (status, body) => ({ ok: status < 400, status, statusText: String(status), headers: { get: () => null }, json: async () => body });
      if (p === '') return json(200, { private: true, default_branch: 'main', permissions: { push: true } });
      if (p === '/contents/raw') return json(200, Object.keys(raw).map(m => ({ type: 'file', name: m + '.json', path: 'raw/' + m + '.json', sha: 'x' + m })));
      if (p === '/contents/state.json') return json(200, { path: 'state.json', sha: 's1', size: 9, content: b64(STATE), encoding: 'base64' });
      const m = p.match(/raw\/(.*)\.json/); return m && raw[m[1]] ? json(200, { path: p.slice(10), sha: 'x' + m[1], size: 9, content: b64(raw[m[1]]), encoding: 'base64' }) : json(404, {}); };
    const [s] = await boot(); await s.checkAccess(); await s.load(); await tick(5);
    await s.cache.del('raw/2026-10.json'); const [a] = await boot(); assert.deepStrictEqual(a.missing, ['raw/2026-10.json']); await a.connect(); assert.deepStrictEqual([a.missing, a.docs.has('raw/app.2026-10.a')], [[], true], '連線後補齊'); await tick(5);
    delete raw['2026-10']; const [b] = await boot(); assert.ok(b.docs.has('raw/app.2026-10.a')); await b.connect(); assert.ok(!b.docs.has('raw/app.2026-10.a') && b.docs.has('raw/app.2026-11.a')); await tick(5);
    await b.cache.put('raw/2026-11.json', { sha: 'bad', text: '{壞掉' }); const [c, ok] = await boot(); assert.ok(ok && c.docs.has('config/main'));
    await c.cache.put('state.json', { sha: 'bad', text: '{壞掉' }); await tick(5); assert.strictEqual((await boot())[1], false, '主檔壞掉就重新下載');
    { const other = new GitStore({ owner: 'o', repo: '別的', token: 't' }); await other.cache.put('state.json', { sha: 'z', text: STATE }); assert.ok(await other.cache.get('state.json')); await c.cache.clear(); assert.deepStrictEqual([(await c.cache.all()).size, await other.cache.get('state.json') || null], [0, null], '登出要把每個 repo 的暫存都清掉'); }
  }
  { // 被「資料不完整」保險擋下之後，再存一次不能卡死（以前會無窮迴圈）
    mem.clear(); delete globalThis.indexedDB; fakeGitHub({}); const s = new GitStore({ owner: 'o', repo: 'r', token: 't' }); await s.load(); s.docs.delete('config/main');
    s.doc('manual/g1').set({ date: '2026-11-03', amount: 70 }).catch(() => {}); await flushNow(s); assert.strictEqual(s.flushing, null);
    s.doc('manual/g2').set({ date: '2026-11-03', amount: 71 }).catch(() => {}); await flushNow(s); assert.strictEqual(s.status, 'error');
  }
  console.log('store tests passed');
})().catch(e => { console.error(e); process.exit(1); });
