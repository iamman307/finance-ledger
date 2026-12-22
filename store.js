/* GitStore — keeps the ledger's data in a private GitHub repository.
   Layout in the data repo:
     state.json            { config:{main}, ovr:{id:doc}, manual:{id:doc}, nw:{id:doc} }   (small, edited often)
     raw/<YYYY-MM>.json    { <docId>: parsedFile, ... }                                    (imported source files)
     photos/<YYYY-MM>/<id>.jpg                                                             (receipt photos, binary)
   Exposes the subset of a document-store API the app uses:
     collection(name).onSnapshot(fn, err)   doc(path).onSnapshot/get/set/update/delete     */
(function (root) {
  'use strict';
  const API = 'https://api.github.com';
  const STATE_COLS = ['config', 'ovr', 'manual', 'nw'];

  function b64encode(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  function b64decode(b64) {
    const bin = atob(b64.replace(/\s/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  const cacheGet = k => { try { return JSON.parse(localStorage.getItem('fin.c.' + k) || 'null'); } catch (e) { return null; } };
  const cachePut = (k, v) => { try { localStorage.setItem('fin.c.' + k, JSON.stringify(v)); } catch (e) { /* quota: ignore, cache is optional */ } };
  const rawFileOf = id => { const seg = String(id).split('.')[1] || 'misc'; return 'raw/' + (/^\d{4}-\d{2}$/.test(seg) ? seg : seg === '-' ? 'invest' : 'misc') + '.json'; };

  // ---------------------------------------------------------------- 收據照片佇列（這台裝置）
  // 放 IndexedDB：容量比 localStorage（約 5 MB，大概 4～5 張照片）大很多，離線連拍不會掉照片。
  // 瀏覽器沒有 IndexedDB 或打不開時，退回舊的 localStorage 'fin.photoq'。
  // 舊版留在 localStorage 的照片第一次用到時搬進 IndexedDB，全部搬完才刪 localStorage 的那份。
  const PQ_DB = 'finance-ledger', PQ_STORE = 'photoq', PQ_LS = 'fin.photoq';
  const lsQueue = () => { try { return JSON.parse(localStorage.getItem(PQ_LS) || '{}'); } catch (e) { return {}; } };
  const lsSave = q => { try { if (Object.keys(q).length) localStorage.setItem(PQ_LS, JSON.stringify(q)); else localStorage.removeItem(PQ_LS); return true; } catch (e) { return false; } };
  function makePhotoQueue(idb) {
    let dbp = null;
    const open = () => dbp ||= new Promise((ok, no) => {
      if (!idb) { no(new Error('no indexedDB')); return; }
      let r; try { r = idb.open(PQ_DB, 1); } catch (e) { no(e); return; }
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(PQ_STORE)) r.result.createObjectStore(PQ_STORE); };
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('indexedDB blocked'));
    }).then(async db => {
      db.onversionchange = () => db.close(); db.onclose = () => { dbp = null; }; // 連線被瀏覽器關掉時，下次重新開
      const old = lsQueue(), keys = Object.keys(old);
      if (keys.length) {
        await tx(db, 'readwrite', st => { for (const k of keys) st.put(old[k], k); });
        const left = lsQueue(); for (const k of keys) if (left[k] === old[k]) delete left[k]; lsSave(left);
      }
      return db;
    });
    function tx(db, mode, fn) {
      return new Promise((ok, no) => {
        const t = db.transaction(PQ_STORE, mode); const out = fn(t.objectStore(PQ_STORE));
        t.oncomplete = () => ok(out && 'result' in out ? out.result : undefined); t.onerror = () => no(t.error); t.onabort = () => no(t.error || new Error('aborted'));
      });
    }
    const viaDb = (fn, fallback) => open().then(fn, () => fallback());
    return {
      all() {
        return viaDb(db => new Promise((ok, no) => {
          const t = db.transaction(PQ_STORE, 'readonly'), st = t.objectStore(PQ_STORE), k = st.getAllKeys(), v = st.getAll();
          t.oncomplete = () => ok(Object.fromEntries(k.result.map((key, i) => [key, v.result[i]]))); t.onerror = () => no(t.error);
        }), lsQueue);
      },
      get(path) { return viaDb(db => tx(db, 'readonly', st => st.get(path)), () => lsQueue()[path]); },
      put(path, b64) { return viaDb(db => tx(db, 'readwrite', st => { st.put(b64, path); }).then(() => true, () => false), () => { const q = lsQueue(); q[path] = b64; return lsSave(q); }); },
      del(path) { return viaDb(db => tx(db, 'readwrite', st => { st.delete(path); }), () => { const q = lsQueue(); if (path in q) { delete q[path]; lsSave(q); } }); },
    };
  }

  class StoreError extends Error { constructor(code, message) { super(message); this.code = code; } }

  class GitStore {
    constructor({ owner, repo, token, branch }) {
      this.owner = owner; this.repo = repo; this.token = token; this.branch = branch || 'main';
      this.docs = new Map();      // 'col/id' -> data
      this.files = new Map();     // repo path -> sha
      this.subs = new Set();
      this.dirty = new Map();     // repo path -> [{op, path, data}]
      this.timer = null; this.flushing = null;
      this.epoch = 0;             // 每次自己存檔成功就 +1：同步檢查途中變了，代表拿到的可能是存檔前的內容
      this.replaced = new Map();  // 'path|sha' -> 被自己的存檔換掉的時間（GitHub 剛存完偶爾還會回舊版本）
      this.status = 'idle'; this.onStatus = null;
    }
    setStatus(s, detail) { this.status = s; if (this.onStatus) this.onStatus(s, detail); }
    // opts.etag：快取鍵。有上次的 ETag 就帶 If-None-Match，304 時回 { notModified: true }；
    // 成功時回傳的物件帶 .etag，呼叫端處理完才用 commitEtag 記下來（沒套用成功就不記，下次會重新下載）
    async api(path, opts = {}) {
      const { etag: etagKey, ...fetchOpts } = opts;
      const prev = etagKey && !this.noEtag && (this.etags ||= new Map()).get(etagKey);
      const send = withTag => fetch(API + `/repos/${this.owner}/${this.repo}` + path, {
        ...fetchOpts, cache: 'no-store',
        headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + this.token, 'X-GitHub-Api-Version': '2022-11-28', ...(withTag ? { 'If-None-Match': prev } : {}), ...(opts.headers || {}) },
      });
      let res;
      try { res = await send(!!prev); }
      catch (e) { if (!prev) throw e; this.noEtag = true; res = await send(false); } // 萬一瀏覽器擋這個 header：之後都不帶，照舊整份下載
      if (res.status === 304 && prev) return { notModified: true };
      if (res.status === 404 && (!opts.method || opts.method === 'GET')) return null;
      if (!res.ok) {
        let msg = res.statusText; try { msg = (await res.json()).message || msg; } catch (e) {}
        const code = res.status === 401 ? 'unauthenticated' : res.status === 403 ? 'forbidden' : res.status === 409 || res.status === 422 ? 'conflict' : 'unavailable';
        throw new StoreError(code, `GitHub ${res.status}：${msg}`);
      }
      if (res.status === 204) return null;
      const out = await res.json();
      const tag = etagKey && res.headers && typeof res.headers.get === 'function' ? res.headers.get('ETag') : null;
      if (tag && out && typeof out === 'object') Object.defineProperty(out, 'etag', { value: tag });
      return out;
    }
    commitEtag(key, r) { if (r && r.etag) (this.etags ||= new Map()).set(key, r.etag); }
    async checkAccess() {
      const r = await this.api('');
      if (!r) throw new StoreError('not_found', '找不到這個 repo，或 token 沒有它的權限');
      if (!r.private) throw new StoreError('public_repo', `${this.owner}/${this.repo} 是公開 repo，帳本資料只能放在 Private repo`);
      if (r.permissions && !r.permissions.push) throw new StoreError('forbidden', 'token 沒有寫入權限（Contents 要選 Read and write）');
      this.branch = r.default_branch || this.branch;
      return r;
    }
    async readFile(path, knownSha) {
      const c = cacheGet(path);
      if (knownSha && c && c.sha === knownSha) return { sha: c.sha, text: c.text };
      const r = await this.api(`/contents/${path}?ref=${encodeURIComponent(this.branch)}`);
      if (!r) return null;
      const text = await this.textOf(r);
      cachePut(path, { sha: r.sha, text });
      return { sha: r.sha, text };
    }
    // contents API 對超過 1 MB 的檔案只回空的 content（encoding: none），要改用 blobs API 才拿得到內容
    async textOf(meta) {
      let text = null;
      if (meta.content && meta.encoding === 'base64') text = b64decode(meta.content);
      else if (meta.size > 0 || meta.content === '' || meta.encoding === 'none') { const blob = await this.api(`/git/blobs/${meta.sha}`); if (blob && blob.content != null) text = b64decode(blob.content); }
      else text = '';
      if (text == null || (!text.trim() && meta.size > 0)) throw new StoreError('unavailable', `${meta.path || '檔案'} 讀取不完整，請稍後再試`);
      return text;
    }
    ingest(path, text) {
      const data = JSON.parse(text || '{}');
      if (path === 'state.json') {
        if (data.config && data.config.main) this.stateSeen = true;
        for (const k of [...this.docs.keys()]) if (STATE_COLS.includes(k.split('/')[0])) this.docs.delete(k);
        for (const col of STATE_COLS) for (const [id, d] of Object.entries(data[col] || {})) this.docs.set(col + '/' + id, d);
      } else {
        for (const k of [...this.docs.keys()]) if (k.startsWith('raw/') && rawFileOf(k.slice(4)) === path) this.docs.delete(k);
        for (const [id, d] of Object.entries(data)) this.docs.set('raw/' + id, d);
      }
    }
    async load() {
      this.setStatus('loading');
      const list = (await this.api(`/contents/raw?ref=${encodeURIComponent(this.branch)}`)) || [];
      const want = list.filter(f => f.type === 'file' && f.name.endsWith('.json'));
      const stateMeta = await this.api(`/contents/state.json?ref=${encodeURIComponent(this.branch)}`);
      const jobs = want.map(async f => { const r = await this.readFile(f.path, f.sha); if (r) { this.files.set(f.path, r.sha); this.ingest(f.path, r.text); } });
      if (stateMeta) { const text = await this.textOf(stateMeta); this.files.set('state.json', stateMeta.sha); this.ingest('state.json', text); cachePut('state.json', { sha: stateMeta.sha, text }); }
      for (let i = 0; i < jobs.length; i += 6) await Promise.all(jobs.slice(i, i + 6));
      this.setStatus('synced');
      this.emit();
    }
    loadFromCache() { // offline fallback
      let n = 0;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i); if (!k || !k.startsWith('fin.c.')) continue;
        const path = k.slice(6), c = cacheGet(path); if (c) { this.ingest(path, c.text); this.files.set(path, c.sha); n++; }
      }
      this.emit(); return n;
    }
    async refresh() { // pick up edits made on another device
      const epoch = this.epoch;
      const busy = () => this.dirty.size > 0 || !!this.flushing || this.epoch !== epoch;
      if (busy()) return;
      // 自己剛存過的檔案，一分鐘內又讀到存檔前的版本＝GitHub 還沒更新完，不是別台裝置改的。套用的話，剛記的帳會從畫面上消失
      const old = (path, sha) => Date.now() - (this.replaced.get(path + '|' + sha) || 0) < 60000;
      let sawOld = false;
      try {
        // 帶 If-None-Match：沒變的話 GitHub 回 304，不用重新下載整份（也不算 rate limit）
        const meta = await this.api(`/contents/state.json?ref=${encodeURIComponent(this.branch)}`, { etag: 'state.json' });
        let changed = false;
        if (busy()) return;
        if (meta && !meta.notModified && old('state.json', meta.sha)) sawOld = true;
        else if (meta && !meta.notModified && meta.sha !== this.files.get('state.json')) {
          const text = await this.textOf(meta);
          // 等網路的這段時間記了新的帳：這次先不套用，存完之後下一次 refresh 再拿（不然會把剛記的蓋掉）
          if (busy()) return;
          this.files.set('state.json', meta.sha); this.ingest('state.json', text); cachePut('state.json', { sha: meta.sha, text }); changed = true;
        }
        if (meta && !meta.notModified && !sawOld) this.commitEtag('state.json', meta);
        const list = await this.api(`/contents/raw?ref=${encodeURIComponent(this.branch)}`, { etag: 'raw/' });
        let oldList = false;
        if (list && !list.notModified) for (const f of list) if (f.type === 'file' && f.sha !== this.files.get(f.path)) {
          if (old(f.path, f.sha)) { oldList = true; continue; }
          const r = await this.readFile(f.path, f.sha);
          if (busy()) { if (changed) this.emit(); return; }
          if (r) { this.files.set(f.path, r.sha); this.ingest(f.path, r.text); changed = true; }
        }
        if (list && !list.notModified && !oldList) this.commitEtag('raw/', list);
        this.setStatus('synced');
        if (changed) this.emit();
      } catch (e) { this.setStatus('offline', e.message); }
    }
    emit() { for (const s of this.subs) { try { s(); } catch (e) { console.error(e); } } }
    snapshotOf(path) { const d = this.docs.get(path); return { id: path.split('/').pop(), exists: d !== undefined, data: () => d, metadata: { fromCache: false, hasPendingWrites: this.dirty.size > 0 } }; }
    collection(name) {
      const self = this;
      return {
        path: name,
        onSnapshot(next) {
          const run = () => { const docs = [...self.docs.keys()].filter(k => k.startsWith(name + '/') && k.split('/').length === 2).sort().map(k => self.snapshotOf(k)); next({ docs, size: docs.length, empty: !docs.length, docChanges: () => [], metadata: {} }); };
          self.subs.add(run); setTimeout(run, 0); return () => self.subs.delete(run);
        },
        doc(id) { return self.doc(name + '/' + id); },
      };
    }
    doc(path) {
      const self = this;
      return {
        id: path.split('/').pop(), path,
        onSnapshot(next) { const run = () => next(self.snapshotOf(path)); self.subs.add(run); setTimeout(run, 0); return () => self.subs.delete(run); },
        async get() { return self.snapshotOf(path); },
        set(data) { return self.write('set', path, JSON.parse(JSON.stringify(data))); },
        update(data) { if (!self.docs.has(path)) return Promise.reject(new StoreError('invalid_argument', '文件不存在')); return self.write('set', path, { ...self.docs.get(path), ...JSON.parse(JSON.stringify(data)) }); },
        delete() { return self.write('delete', path); },
      };
    }
    fileOf(path) { const [col, id] = path.split('/'); return col === 'raw' ? rawFileOf(id) : 'state.json'; }
    write(op, path, data) {
      // 最後一道防線：手動記的帳一定要有日期和金額，不然會把原本好好的一筆蓋成空殼
      if (op === 'set' && path.startsWith('manual/') && !GitStore.validManual(data)) throw new StoreError('invalid', '這筆缺少日期或金額，沒有儲存');
      if (op === 'set') this.docs.set(path, data); else this.docs.delete(path);
      const file = this.fileOf(path);
      if (!this.dirty.has(file)) this.dirty.set(file, []);
      this.dirty.get(file).push({ op, path, data });
      this.persistPending();
      this.emit();
      this.setStatus('saving');
      return new Promise((resolve, reject) => {
        (this.waiters ||= []).push({ resolve, reject });
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.flush(), 700);
      });
    }
    static validManual(d) { return !!(d && /^\d{4}-\d{2}-\d{2}$/.test(d.date || '') && typeof d.amount === 'number' && isFinite(d.amount)); }
    // 把還沒存上 GitHub 的編輯（送出中的 inflight＋排隊中的 dirty）重新套到 docs 上，舊的先、新的後
    replayPending(file) {
      const ops = [...(this.inflight || []), ...(this.dirty.get(file) || [])].filter(o => this.fileOf(o.path) === file);
      for (const o of ops) { if (o.op === 'set') this.docs.set(o.path, o.data); else this.docs.delete(o.path); }
    }
    // 還沒上傳的編輯存在這台裝置，依資料 repo 分開放：登出換 repo 時不會跑進別的帳本。
    // pendingKept＝false 代表這台裝置存不下（空間滿了），只在記憶體裡，關掉 App 會掉
    get pendingKey() { return `fin.pending:${this.owner}/${this.repo}`; }
    pendingOps() { return [...(this.inflight || []), ...[...this.dirty.values()].flat()]; }
    persistPending() {
      try {
        const all = this.pendingOps();
        if (all.length) localStorage.setItem(this.pendingKey, JSON.stringify(all)); else localStorage.removeItem(this.pendingKey);
        this.pendingKept = true;
      } catch (e) { this.pendingKept = false; }
    }
    restorePending() {
      const read = k => { try { const x = JSON.parse(localStorage.getItem(k) || '[]'); return Array.isArray(x) ? x : []; } catch (e) { return []; } };
      const old = read('fin.pending'); // 1.24.5 以前沒有分 repo，更新後第一次打開還是同一個 repo
      const ops = [...old, ...read(this.pendingKey)].filter(o => o && (o.op !== 'set' || !String(o.path).startsWith('manual/') || GitStore.validManual(o.data)));
      if (old.length) { try { localStorage.setItem(this.pendingKey, JSON.stringify(ops)); localStorage.removeItem('fin.pending'); } catch (e) { /* 下次再搬 */ } }
      if (!ops.length) return 0;
      for (const o of ops) {
        if (o.op === 'set') this.docs.set(o.path, o.data); else this.docs.delete(o.path);
        const file = this.fileOf(o.path); if (!this.dirty.has(file)) this.dirty.set(file, []); this.dirty.get(file).push(o);
      }
      this.emit(); clearTimeout(this.timer); this.timer = setTimeout(() => this.flush().catch(() => {}), 300);
      return ops.length;
    }
    serialize(file) {
      if (file === 'state.json') {
        const out = {}; for (const c of STATE_COLS) out[c] = {};
        for (const [k, d] of this.docs) { const [col, id] = k.split('/'); if (STATE_COLS.includes(col)) out[col][id] = d; }
        return JSON.stringify(out, null, 1);
      }
      const out = {};
      for (const [k, d] of [...this.docs].sort((a, b) => a[0].localeCompare(b[0]))) if (k.startsWith('raw/') && rawFileOf(k.slice(4)) === file) out[k.slice(4)] = d;
      return JSON.stringify(out);
    }
    async flush() {
      if (this.flushing) { await this.flushing; if (this.dirty.size) return this.flush(); return; }
      const waiters = this.waiters || []; this.waiters = [];
      const batch = this.dirty; this.dirty = new Map();
      this.inflight = [...batch.values()].flat();
      this.flushing = (async () => {
        for (const [file, ops] of batch) {
          for (let attempt = 0; attempt < 4; attempt++) {
            const isEmptyRaw = file !== 'state.json' && this.serialize(file) === '{}';
            try {
              const sha = this.files.get(file);
              if (isEmptyRaw) {
                if (sha) await this.api(`/contents/${file}`, { method: 'DELETE', body: JSON.stringify({ message: `刪除 ${file}`, sha, branch: this.branch }) });
                this.files.delete(file); try { localStorage.removeItem('fin.c.' + file); } catch (e) {}
              } else {
                // 保險：曾經讀到過設定，現在卻要寫出沒有設定的 state.json，代表記憶體裡的資料不完整，拒絕覆蓋
                if (file === 'state.json' && this.stateSeen && !this.docs.has('config/main')) throw new StoreError('guard', '資料看起來不完整，為了不覆蓋 GitHub 上的帳，這次沒有儲存。請重新整理後再試');
                const text = this.serialize(file);
                const body = { message: `${file === 'state.json' ? '更新設定與編輯' : '匯入 ' + file}`, content: b64encode(text), branch: this.branch };
                if (sha) body.sha = sha;
                const r = await this.api(`/contents/${file}`, { method: 'PUT', body: JSON.stringify(body) });
                if (sha && sha !== r.content.sha) this.replaced.set(file + '|' + sha, Date.now());
                this.replaced.delete(file + '|' + r.content.sha);
                this.files.set(file, r.content.sha); cachePut(file, { sha: r.content.sha, text });
              }
              this.epoch++;
              break;
            } catch (e) {
              if (e.code !== 'conflict' || attempt === 3) {
                // keep unsaved edits queued so the next write (or retry()) sends them again
                for (const [f, o] of batch) { if (!this.dirty.has(f)) this.dirty.set(f, []); this.dirty.get(f).unshift(...o); }
                this.inflight = []; this.persistPending();
                if (e.code) this.setStatus('error', e.message); else this.setStatus('offline', '沒有網路，已先存在這台裝置，連上網路後自動同步');
                waiters.forEach(w => w.reject(e)); this.flushing = null; return;
              }
              // someone else (the other device) changed this file: reload it and replay our edits on top
              if (attempt) await new Promise(k => setTimeout(k, 400 * attempt)); // 剛存完的內容 GitHub 可能還沒更新，隔一下再讀
              const r = await this.readFile(file, null);
              if (r) { this.files.set(file, r.sha); this.ingest(file, r.text); } else this.files.delete(file);
              this.replayPending(file); // 這一批，加上重新讀檔期間又記的（在 this.dirty），都要重新套回去
            }
          }
        }
        this.inflight = []; this.persistPending();
        this.setStatus(this.dirty.size ? 'saving' : 'synced');
        waiters.forEach(w => w.resolve());
        this.flushing = null;
        this.emit();
      })();
      return this.flushing;
    }
    // ---------------------------------------------------------------- receipt photos (binary files)
    // Photos queue on this device first (IndexedDB, see makePhotoQueue), so taking a picture never waits on the network.
    get photoq() { return this._pq ||= makePhotoQueue(typeof indexedDB !== 'undefined' ? indexedDB : null); }
    // 回傳 true＝已存在這台裝置（關掉 App 也不會掉）；false＝只在記憶體裡，要保持開著直到上傳完
    async queuePhoto(path, b64) {
      (this.memPhotos ||= {})[path] = b64;
      if (!this.askedPersist && typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) { this.askedPersist = true; navigator.storage.persist().catch(() => {}); }
      let kept = false; try { kept = await this.photoq.put(path, b64); } catch (e) { kept = false; }
      this.flushPhotos().catch(() => {});
      return kept;
    }
    async flushPhotos() {
      if (this.photoFlushing) { this.photoAgain = true; return this.photoFlushing; } // 正在傳：傳完再看一次有沒有新拍的
      this.photoFlushing = (async () => {
        const skip = new Set(); // 這一輪傳不上去的，下次再試，不要擋住後面的
        if (this.dirty.size) await this.flush(); // 帳比照片重要，先存帳
        do {
          this.photoAgain = false;
          let saved = {}; try { saved = await this.photoq.all(); } catch (e) {}
          const q = { ...(this.memPhotos || {}), ...saved };
          for (const [path, b64] of Object.entries(q)) {
            if (skip.has(path)) continue;
            try { await this.putPhoto(path, b64); }
            catch (e) { if (e.code !== 'conflict') return; skip.add(path); continue; } // 沒網路或 token 有問題：全部等下次
            await this.photoq.del(path).catch(() => {});
            if (this.memPhotos) delete this.memPhotos[path];
          }
        } while (this.photoAgain);
      })();
      try { await this.photoFlushing; } finally { this.photoFlushing = null; }
    }
    // 照片和帳同時存會撞在一起（GitHub 回 409）：先讓帳存完，撞到就隔一下再試
    async putPhoto(path, b64) {
      for (let attempt = 0; ; attempt++) {
        if (this.flushing) await this.flushing.catch(() => {});
        const exists = await this.api(`/contents/${path}?ref=${encodeURIComponent(this.branch)}`);
        if (exists) return;
        try { await this.api(`/contents/${path}`, { method: 'PUT', body: JSON.stringify({ message: `收據照片 ${path.split('/').pop()}`, content: b64, branch: this.branch }) }); return; }
        catch (e) { if (e.code !== 'conflict' || attempt >= 3) throw e; await new Promise(k => setTimeout(k, 300 * (attempt + 1))); }
      }
    }
    // 直接寫一個文字檔（目前是 Stock Claude 備份）：不進 docs、不佔本機快取，啟動時也不會下載。
    // keep(遠端內容) 回 true 就保留遠端那份。回傳 'saved'｜'same'｜'kept'；連不上就丟出錯誤，由呼叫端下次再試。
    async putText(path, text, message, keep) {
      for (let attempt = 0; ; attempt++) {
        if (this.dirty.size || this.flushing) await this.flush(); // 先讓記帳的存檔走完，避免兩個 commit 撞在一起
        const meta = await this.api(`/contents/${path}?ref=${encodeURIComponent(this.branch)}`);
        const old = meta ? await this.textOf(meta) : null;
        if (old === text) return 'same';
        if (old != null && keep && keep(old)) return 'kept';
        try {
          await this.api(`/contents/${path}`, { method: 'PUT', body: JSON.stringify({ message, content: b64encode(text), branch: this.branch, ...(meta ? { sha: meta.sha } : {}) }) });
          return 'saved';
        } catch (e) { if (e.code !== 'conflict' || attempt >= 2) throw e; await new Promise(k => setTimeout(k, 300 * (attempt + 1))); } // 同時有別的存檔：重讀 sha 再試
      }
    }
    async pendingPhotos() { let saved = {}; try { saved = await this.photoq.all(); } catch (e) {} return Object.keys({ ...(this.memPhotos || {}), ...saved }).length; }
    async photoUrl(path) {
      try { return await this.readPhoto(path); } catch (e) { throw e.code ? e : new StoreError('offline', '沒有網路，之前上傳的照片暫時看不到'); }
    }
    async readPhoto(path) {
      this.photoUrls ||= new Map();
      if (this.photoUrls.has(path)) return this.photoUrls.get(path);
      let local = (this.memPhotos || {})[path];
      if (!local) { try { local = await this.photoq.get(path); } catch (e) {} }
      let url;
      if (local) url = 'data:image/jpeg;base64,' + local;
      else {
        const res = await fetch(API + `/repos/${this.owner}/${this.repo}/contents/${path}?ref=${encodeURIComponent(this.branch)}`, { cache: 'no-store', headers: { Accept: 'application/vnd.github.raw', Authorization: 'Bearer ' + this.token, 'X-GitHub-Api-Version': '2022-11-28' } });
        if (!res.ok) throw new StoreError(res.status === 404 ? 'not_found' : 'unavailable', res.status === 404 ? '照片還沒同步上來' : `GitHub ${res.status}`);
        url = URL.createObjectURL(await res.blob());
      }
      this.photoUrls.set(path, url);
      return url;
    }
    async deletePhoto(path) {
      await this.photoq.del(path).catch(() => {});
      if (this.memPhotos) delete this.memPhotos[path];
      if (this.dirty.size || this.flushing) await this.flush(); // 先把「這筆不再有這張照片」存好，再刪檔案
      for (let attempt = 0; ; attempt++) {
        const meta = await this.api(`/contents/${path}?ref=${encodeURIComponent(this.branch)}`);
        if (!meta || !meta.sha) return;
        try { await this.api(`/contents/${path}`, { method: 'DELETE', body: JSON.stringify({ message: `刪除照片 ${path.split('/').pop()}`, sha: meta.sha, branch: this.branch }) }); return; }
        catch (e) { if (e.code !== 'conflict' || attempt >= 3) throw e; await new Promise(k => setTimeout(k, 300 * (attempt + 1))); }
      }
    }
    retry() { this.flushPhotos().catch(() => {}); if (this.dirty.size) return this.flush(); return Promise.resolve(); }
    exportAll() { return Object.fromEntries(this.docs); }
  }
  root.GitStore = GitStore;
})(typeof window !== 'undefined' ? window : globalThis);
