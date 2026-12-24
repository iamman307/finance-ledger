
(function () {
'use strict';
const E = window.FinEngine;
const S = { db: null, loaded: { raw: false, cfg: false, ovr: false, manual: false, nw: false }, raw: [], config: null, ovr: [], manual: [], nw: {}, res: null,
  month: null, tab: 'home', q: '', filter: 'all', import: null, flowYear: null };
try { const t = localStorage.getItem('fin.tab'); if (t) S.tab = t; } catch (e) {}
// 主畫面圖示長按的捷徑：?go=quick｜camera｜recon｜list…
const GOQ = new URLSearchParams(location.search), GO = GOQ.get('go');
if (GO && ['home', 'flow', 'recon', 'list', 'assets', 'data'].includes(GO)) S.tab = GO;
if (GO) history.replaceState(null, '', location.pathname);

// ---------------------------------------------------------------- helpers
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n, d = 0) => (n == null || isNaN(n)) ? '—' : (Number(n) || 0).toLocaleString('zh-TW', { maximumFractionDigits: d, minimumFractionDigits: 0 }).replace(/^-(0(\.0+)?)$/, '$1'); // -0 和四捨五入後的 -0 都顯示成 0
const sgn = n => (n > 0 ? '+' : '') + fmt(n);
const pct = n => (n == null || !isFinite(n)) ? '—' : (n * 100).toFixed(1) + '%';
const wan = n => Math.abs(n) >= 10000 ? (n / 10000).toFixed(Math.abs(n) >= 100000 ? 0 : 1) + '萬' : fmt(n);
const mLabel = m => m ? `${m.slice(0, 4)}年${+m.slice(5)}月` : '';
// 分類的小圖示：清單一眼就能掃過去
const CAT_ICON = { 餐飲: '🍜', 住房: '🏠', 交通與車輛: '🛵', 日常生活: '🧻', 健康醫療: '💊', 保險與法定費用: '🛡️', 家庭責任: '👪', 數位生產力: '💻', 教育成長: '📚', 娛樂與個人享受: '🎮', 金融手續費: '🏦', 現金差額: '🪙', 收入: '💰' };
const SUB_ICON = { 飲料: '🧋', 食材: '🥬', '零食/點心': '🍪', 旅遊: '✈️', '美容/保養': '💆', 油資: '⛽' };
const TRIP_ICON = { 餐飲: '🍜', 交通: '🚃', 住宿: '🏨', 購物: '🛍️', 藥妝: '🧴', 門票娛樂: '🎡' };
const rowIcon = r => (r.type === 'Income' ? '💰' : r.type === 'Transfer' ? '🔁' : r.type === 'Investment' ? '📈' : r.type === 'Debt' ? '🏦' : (r.trip && (TRIP_ICON[r.tripCat] || '✈️')) || SUB_ICON[r.sub] || CAT_ICON[r.main] || '❔');
// 12/22 → 今天、昨天，其他寫日期（不同年加上年份）
const dayName = d => { const t = todayISO(); return d === t ? '今天' : d === E.util.addDays(t, -1) ? '昨天' : `${d.slice(0, 4) === t.slice(0, 4) ? '' : d.slice(0, 4) + '/'}${+d.slice(5, 7)}/${+d.slice(8)}`; };
const TYPE_ZH = { Expense: '支出', Income: '收入', Transfer: '轉帳', Investment: '投資', Debt: '負債', Adjustment: '調整', Pending: '待分類', Unknown: '未知' };
const hashId = (p, s) => p + '-' + E.util.hash(s) + E.util.hash(s.split('').reverse().join(''));
function toast(msg, btn) { // btn：{label, act, key}，例如剛記完可以馬上按「修改」
  const r = $('#toast-root'); r.innerHTML = `<div class="toast" role="status"><span>${esc(msg)}</span>${btn ? `<button type="button" data-act="${esc(btn.act)}" data-key="${esc(btn.key || '')}">${esc(btn.label)}</button>` : ''}</div>`;
  clearTimeout(toast.t); toast.t = setTimeout(() => r.innerHTML = '', Math.min(7000, Math.max(btn ? 5000 : 2600, String(msg).length * 130)));
}
const ICON = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19V9l8-5 8 5v10"/><path d="M9 19v-6h6v6"/></svg>',
  flow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/></svg>',
  recon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3 8-8"/><path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/></svg>',
  list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg>',
  assets: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h18v12H3z"/><path d="M16 13h2M3 7l3-3h12l3 3"/></svg>',
  data: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 17v3h16v-3"/></svg>',
};
const TABS = [['home', '總覽'], ['list', '明細'], ['flow', '收支'], ['recon', '對帳'], ['assets', '資產'], ['data', '匯入']];

// ---------------------------------------------------------------- 按著的時候不要重畫
// 手指按下去到放開之間，按鈕要是被重畫換掉，那一下就會沒反應。背景觸發的重畫（同步完成、離開輸入框、計時器）一律用 calm()，
// 會等這一下點完再做；使用者點擊直接造成的重畫照常馬上做。
const press = { on: false, t: 0, wait: new Map() };
const letGo = ms => { clearTimeout(press.t); press.t = setTimeout(() => { press.on = false; const fs = [...press.wait.values()]; press.wait.clear(); fs.forEach(f => f()); }, ms); };
for (const ev of ['pointerdown', 'mousedown']) document.addEventListener(ev, () => { press.on = true; letGo(1500); }, true); // 1.5 秒：長按或漏掉放開事件時不要一直等
document.addEventListener('pointerup', () => letGo(400), true); // 觸控：放開後才會補送 mousedown、click
for (const ev of ['mouseup', 'pointercancel']) document.addEventListener(ev, () => letGo(0), true);
document.addEventListener('click', () => { press.on = false; letGo(0); }, true);
function calm(key, f) { if (press.on) press.wait.set(key, f); else f(); }

// ---------------------------------------------------------------- data
const MC = m => E.monthConfig(S.config, m); // 這個月實際用的設定（含單月覆寫）
function recompute() {
  if (!S.config) { S.res = null; return; }
  try {
    S.res = E.compute({ files: S.raw, config: S.config, ovr: S.ovr, manual: S.manual });
  } catch (e) { console.error(e); S.res = null; S.err = e.message; }
  const months = monthsAvailable(), cur = todayISO().slice(0, 7);
  if (S.day && S.day.slice(0, 7) !== cur && S.month === S.day.slice(0, 7)) S.month = null; // 跨月了：原本在看「這個月」就跟著換
  S.day = todayISO();
  if (!S.month || !months.includes(S.month)) S.month = months.includes(cur) ? cur : months[months.length - 1] || null; // 預先記的未來帳不影響預設月份
}
function monthsAvailable() {
  const set = new Set();
  for (const f of S.raw) if (f.kind === 'app' || f.kind === 'bank') set.add(f.month);
  for (const m of S.manual) if (m.date) set.add(m.date.slice(0, 7));
  if (set.size) set.add(todayISO().slice(0, 7));
  return [...set].filter(Boolean).sort();
}
const todayISO = () => E.util.localDate(new Date());
// 版本號：從 index.html 載入 app.js 的 ?v= 讀（改版腳本會一起改），不用另外維護
const APP_VERSION = (() => { try { const el = document.querySelector('script[src*="app.js"]'); return el ? new URL(el.src, location.href).searchParams.get('v') : null; } catch (e) { return null; } })();
const GH_KEY = 'fin.gh';
function ghSettings() { try { return JSON.parse(localStorage.getItem(GH_KEY) || 'null'); } catch (e) { return null; } }
const STATUS_ZH = { loading: '更新中…', saving: '上傳中…', synced: '已同步', offline: '離線', error: '上傳失敗', auth: 'token 失效', idle: '' };
// 左上角的狀態：同步了沒、還有幾筆沒上傳
function showSync() {
  const n = S.db ? S.db.pendingOps().length : 0, st = S.syncState, wait = n ? `・${n} 筆待上傳` : '';
  $('#sync').textContent = st === 'offline' ? '離線' + (wait || '・顯示上次的資料') : (STATUS_ZH[st] || '') + (['error', 'auth'].includes(st) ? wait : '');
}
// 換新版要重新載入：開著視窗、正在打字、有沒儲存的內容就先不要，等關掉視窗或離開 App 時再換
const canReload = () => !document.querySelector('#sheet-root .sheet, .photoview') && !hasDrafts() && !(document.activeElement && document.activeElement.matches('input, select, textarea'));
function reloadSoon() {
  if (S.reloading) return;
  if (!canReload()) { S.reloadWait = true; return; }
  S.reloading = true; toast('已更新到新版，重新載入中…');
  setTimeout(() => { S.reloading = false; if (canReload()) location.reload(); else S.reloadWait = true; }, 900);
}
async function boot() {
  const gh = ghSettings();
  if (!gh || !gh.token) { renderSetup(); return; }
  const store = new window.GitStore(gh);
  S.db = store;
  store.onStatus = (st, detail) => {
    const was = S.syncState; S.syncState = st; S.syncDetail = detail || ''; showSync();
    if (S.res && was !== st && (S.tab === 'data' || was === 'auth' || st === 'auth')) calm('view', render); // 匯入頁的同步狀態、token 失效的提醒
    if (st === 'error') toast('上傳到 GitHub 失敗，帳先留在這台裝置：' + (detail || '') + '（到「匯入」頁可重試）');
    if (st !== 'synced' && store.pendingKept === false && !S.fullTold) { S.fullTold = true; toast('這台裝置的空間滿了，剛記的只暫存在這次開啟中：先不要關掉 App，等上面顯示「已同步」'); }
    if (st === 'synced') S.fullTold = false;
    if (st === 'offline' && !S.offlineTold) { S.offlineTold = true; toast('沒有網路：記的帳先存在手機，連上網路後會自動同步'); }
    if (st === 'synced') S.offlineTold = false;
    const fab = document.getElementById('fab'); if (fab) fab.dataset.state = st;
  };
  const isAuth = e => ['unauthenticated', 'not_found', 'public_repo', 'forbidden'].includes(e.code);
  // 這台裝置有上次的內容就先畫出來（馬上可以記帳），再到背景拿最新的
  const cached = await store.startFromCache().catch(() => false);
  if (!cached) { // 第一次用：要等下載完
    try { await store.checkAccess(); await store.load(); }
    catch (e) {
      if (isAuth(e)) { renderSetup(e.message); return; }
      $('#view').innerHTML = `<div class="panel empty"><b>連不上 GitHub</b><span class="sub">第一次使用要連網路下載帳本。${esc(e.message)}</span><button class="btn" data-act="reload">重試</button></div>`; return;
    }
  }
  store.restorePending();
  const docs = s => s.docs.map(d => ({ _id: d.id, ...d.data() }));
  store.collection('raw').onSnapshot(s => { S.raw = docs(s); S.loaded.raw = true; changed(); });
  store.doc('config/main').onSnapshot(s => { S.config = s.exists ? s.data() : null; S.loaded.cfg = true; changed(); });
  store.collection('ovr').onSnapshot(s => { S.ovr = docs(s); S.loaded.ovr = true; changed(); });
  store.collection('manual').onSnapshot(s => { S.manual = docs(s); S.loaded.manual = true; changed(); });
  store.collection('nw').onSnapshot(s => { S.nw = Object.fromEntries(docs(s).map(d => [d._id, d])); S.loaded.nw = true; changed(); });
  setTimeout(() => syncStocks(false), 1500);
  const sync = async () => {
    if (!store.mustVerify) { await store.retry().catch(() => {}); await store.refresh(); return; }
    try { await store.connect(); }
    catch (e) {
      if (isAuth(e)) store.setStatus('auth', e.message); // token 過期、repo 變公開：照樣能看能記，只是先不上傳
      else store.setStatus('offline', store.missing && store.missing.length ? `有 ${store.missing.length} 個舊月份沒存在這台裝置，數字可能不完整` : '顯示上次的資料，新記的先存在這台裝置');
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') { if (S.reloadWait && canReload()) location.reload(); return; }
    if (S.day && S.day !== todayISO()) { if (!$('#sheet-root .sheet')) S.month = null; changed(); } // 隔天再打開：回到這個月，「今天」的數字也要換
    sync(); syncStocks(false);
  });
  window.addEventListener('online', sync);
  setInterval(() => { if (document.visibilityState !== 'visible') return; if (S.day && S.day !== todayISO()) changed(); sync(); }, 90000);
  if (cached) { store.setStatus('loading'); sync(); } else store.retry().catch(() => {}); // 補傳上次沒傳完的照片
}
function renderSetup(err) {
  const gh = ghSettings() || {};
  const owner = gh.owner || (location.hostname.endsWith('.github.io') ? location.hostname.split('.')[0] : '');
  $('#sync').textContent = '尚未連線';
  $('#tabs').innerHTML = ''; $('#monthpick').hidden = true;
  S.html = null; S.shown = null;
  $('#view').innerHTML = `<h1 class="view">連接你的帳本資料</h1>
  <section class="panel"><header><h2>資料存在你的私人 GitHub repo</h2></header>
    <p class="sub" style="margin:0">這個網頁本身是公開的，但裡面沒有任何數字。你的帳本放在 Private repo，網頁用你的 token 讀寫；token 只存在這台裝置的瀏覽器裡。手機和電腦各設定一次。</p>
    ${setupForm(gh, owner, err)}
    <div style="display:flex;justify-content:flex-end"><button class="btn primary" data-act="ghsave">連線</button></div>
  </section>`;
}
// token 過期時：不用離開畫面，在視窗裡貼新的
function sheetToken(err) {
  const gh = ghSettings() || {};
  openSheet(`<h3>貼上新的 GitHub token</h3><div class="sub">帳本都還在 GitHub 和這台裝置上。換好 token 後會自動把還沒上傳的補傳上去。</div>
    ${setupForm(gh, gh.owner || '', err)}
    <div class="acts"><button class="btn" data-act="closesheet">取消</button><button class="btn primary" data-act="ghsave">連線</button></div>`);
}
const authBanner = () => (S.syncState !== 'auth' ? '' : `<div class="callout" style="display:grid;gap:6px;justify-items:start"><span><b>${esc(S.syncDetail)}</b></span><span>帳照樣可以記，先存在這台裝置${S.db.pendingOps().length ? `（${S.db.pendingOps().length} 筆還沒上傳）` : ''}，換好 token 會自動補傳。</span><button class="btn small" data-act="ghfix">貼新的 token</button></div>`);
function setupForm(gh, owner, err) {
  return `${err ? `<div class="callout">${esc(err)}</div>` : ''}
    <form class="form" id="ghform">
      <div class="fields2"><div class="field"><label for="gh-owner">GitHub 帳號</label><input id="gh-owner" name="owner" value="${esc(owner)}" autocapitalize="off"></div>
      <div class="field"><label for="gh-repo">資料 repo</label><input id="gh-repo" name="repo" value="${esc(gh.repo || 'finance-data')}" autocapitalize="off"></div></div>
      <div class="field"><label for="gh-token">Fine-grained token</label><input id="gh-token" name="token" type="password" autocomplete="off" placeholder="github_pat_…" value=""></div>
    </form>
    <details><summary>怎麼建立 token</summary><ol class="sub" style="margin:6px 0 0;padding-left:20px;display:grid;gap:4px">
      <li>GitHub → Settings → Developer settings → Personal access tokens → <b>Fine-grained tokens</b> → Generate new token</li>
      <li>Repository access 選 <b>Only select repositories</b>，只勾資料 repo</li>
      <li>Permissions → Repository permissions → <b>Contents：Read and write</b>（其他都不用）</li>
      <li>Expiration 可選一年；過期後 App 會提醒你貼新的，那段期間記的帳會先留在手機</li></ol></details>`;
}
// 剛存的東西馬上算進來（平常等下一個畫面更新，視窗要立刻回到上一層時用）
function freshen() { if (!Object.values(S.loaded).every(Boolean)) return; cancelAnimationFrame(pend); recompute(); render(); showSync(); }
let pend = 0;
function changed() {
  if (!Object.values(S.loaded).every(Boolean)) return;
  cancelAnimationFrame(pend);
  pend = requestAnimationFrame(() => {
    recompute(); calm('view', render); showSync();
    if (!S.goDone && S.res && incoming()) S.goDone = true;
    else if (!S.goDone && S.res && resumeDraft()) S.goDone = true;
    else if ((GO === 'quick' || GO === 'camera') && !S.goDone && S.res) { S.goDone = true; sheetQuick(); if (GO === 'camera') setTimeout(() => { const c = $('#q-cam'); if (c) c.click(); }, 300); }
    S.goDone = S.goDone || !!S.res;
  });
}
// 存檔：先套用並存進這台裝置（斷線、關掉 App 都不會掉），上傳在背景做；上傳失敗由 store.onStatus 提醒，之後自動補傳。
// 回傳 false 只有一種情況：內容不對，沒有存。
function queueWrite(op) {
  const fail = e => { toast('沒有儲存：' + (e.message || e.code)); return false; };
  try { op().catch(e => { if (['guard', 'invalid_argument'].includes(e.code)) fail(e); }); return true; } catch (e) { return fail(e); }
}
const write = (path, data) => queueWrite(() => S.db.doc(path).set(data));
const remove = path => queueWrite(() => S.db.doc(path).delete());
const saveConfig = patch => queueWrite(() => S.db.doc('config/main').update(patch));
// 一次改好幾筆（ops＝[路徑, 內容或 null（刪掉）]）。回傳 was＝每一筆原本的樣子，給「復原」用
const snap = paths => paths.map(p => [p, S.db.docs.has(p) ? S.db.docs.get(p) : null]);
function change(ops) { const was = snap(ops.map(o => o[0])); let ok = 0; for (const [p, data] of ops) if (data ? write(p, data) : remove(p)) ok++; return { ok, was }; }
// 做完可以馬上按「復原」。later：確定不復原才做的事（例如刪掉收據照片）
let undo = null;
function doneUndo(msg, was, later) {
  if (undo) undo.finish();
  const u = undo = { was, finish() { clearTimeout(u.t); if (undo === u) undo = null; if (later) later(); } }; u.t = setTimeout(u.finish, 9000);
  toast(msg, { label: '復原', act: 'undo' });
}
function runUndo() { const u = undo; if (!u) { toast('來不及復原了'); return; } clearTimeout(u.t); undo = null; for (const [p, data] of u.was) data ? write(p, data) : remove(p); reopen(); toast('已復原'); }
const TAP = { t: 0, x: 0, y: 0, el: null, swap: 0 }; // 上一次點的位置；swap＝畫面上次換掉的時間（見 doubleTap）
function confirmTwice(btn, msg) { if (btn.dataset.confirm) return true; btn.dataset.confirm = '1'; btn.textContent = msg; return false; }

// ---------------------------------------------------------------- derived
function monthState(m) {
  const r = S.res; if (!r) return null;
  const files = S.raw.filter(f => f.month === m);
  const appN = files.filter(f => f.kind === 'app').length;
  const mega = files.filter(f => f.kind === 'bank' && f.bank === '兆豐').length;
  const esun = files.filter(f => f.kind === 'bank' && f.bank === '玉山').length;
  const card = S.raw.some(f => f.kind === 'card' && f.month === m) || r.card.some(c => c.month === m);
  const pending = r.issues.filter(i => i.type === '銀行待分類' && i.month === m).length;
  const rc = r.recon.filter(x => x.month === m);
  const cardOpen = rc.filter(x => ['需人工確認', 'APP有卡無', '卡有APP無'].includes(x.status)).length;
  const bankExp = r.issues.filter(i => i.type === 'BANK支出待確認' && i.month === m).length;
  const appBad = r.issues.filter(i => ['APP資料異常', '未分類帳本', '設定錯誤'].includes(i.type) && i.month === m).length;
  const nw = S.nw[m];
  return { appN, mega, esun, card, pending, cardOpen, bankExp, appBad, nw, rc };
}
function openCount() {
  if (!S.res || !S.month) return 0;
  const st = monthState(S.month);
  return st.pending + st.cardOpen + st.bankExp + st.appBad;
}

// ---------------------------------------------------------------- render shell
// 同步、存檔都會整頁重畫。重畫時要保留：還沒儲存的輸入（依分頁＋月份記著，切走再回來也在）、展開的區塊、游標位置。
const drafts = {};
const viewKey = () => S.tab + '|' + S.month;
function isChanged(el) {
  if ('free' in el.dataset) return false; // 本來就不存的欄位（傳給對方的文字）
  if (el.type === 'checkbox' || el.type === 'radio') return el.checked !== el.defaultChecked;
  if (el.tagName === 'SELECT') return el.selectedIndex !== Math.max(0, [...el.options].findIndex(o => o.defaultSelected));
  return el.type !== 'file' && el.type !== 'hidden' && el.value !== el.defaultValue;
}
const detailsOf = v => { const n = new Map(); return [...v.querySelectorAll('details')].map(d => { const p = d.closest('.panel'), h = p && p.querySelector('h2'), s = d.querySelector('summary'); let k = (h ? h.textContent : '') + '|' + (s ? s.textContent : '').replace(/[\d,.]+/g, ''); const i = (n.get(k) || 0) + 1; n.set(k, i); return [k + '#' + i, d]; }); };
function keepView(v) {
  const a = document.activeElement, f = a && a.id && v.contains(a) ? a : null;
  if (S.shown) { const d = {}; for (const el of v.querySelectorAll('input[id], select[id], textarea[id]')) if (el.type !== 'search' && isChanged(el)) d[el.id] = el.type === 'checkbox' ? el.checked : el.value; drafts[S.shown] = d; }
  let sel = null; try { sel = f && f.selectionStart != null ? [f.selectionStart, f.selectionEnd] : null; } catch (e) { /* 日期、數字欄沒有游標 */ }
  const box = v.querySelector('.tablebox');
  return { shown: S.shown, focus: f && f.id, sel, open: new Map(detailsOf(v).map(([k, d]) => [k, d.open])), scroll: box ? box.scrollLeft : null };
}
function restoreView(v, was) {
  for (const [id, val] of Object.entries(drafts[S.shown] || {})) { const el = document.getElementById(id); if (!el || !v.contains(el)) continue; if (el.type === 'checkbox') el.checked = val; else el.value = val; }
  if (was.shown !== S.shown) return;
  for (const [k, d] of detailsOf(v)) if (was.open.has(k)) d.open = was.open.get(k);
  const box = v.querySelector('.tablebox'); if (box && was.scroll != null) box.scrollLeft = was.scroll;
  const el = was.focus && document.getElementById(was.focus);
  if (el && v.contains(el)) { el.focus({ preventScroll: true }); if (was.sel) try { el.setSelectionRange(...was.sel); } catch (e) { /* 同上 */ } }
}
const hasDrafts = () => { const v = $('#view'); return [...v.querySelectorAll('input[id], select[id], textarea[id]')].some(el => el.type !== 'search' && isChanged(el)) || Object.entries(drafts).some(([k, d]) => k !== S.shown && Object.keys(d).length); };
function render() {
  const months = monthsAvailable();
  const mp = $('#monthpick');
  mp.hidden = !months.length;
  const mi = months.indexOf(S.month); mp.querySelector('[data-act="mprev"]').disabled = mi <= 0; mp.querySelector('[data-act="mnext"]').disabled = mi < 0 || mi >= months.length - 1;
  $('#month-select').innerHTML = months.map(m => `<option value="${m}" ${m === S.month ? 'selected' : ''}>${mLabel(m)}</option>`).join('');
  const oc = openCount();
  $('#tabs').innerHTML = TABS.map(([k, l]) => `<button type="button" data-tab="${k}" ${S.tab === k ? 'aria-current="page"' : ''}>${ICON[k]}<span>${l}</span>${k === 'recon' && oc ? `<span class="badge">${oc}</span>` : ''}</button>`).join('');
  if (!document.getElementById('fab')) { const b = document.createElement('button'); b.id = 'fab'; b.type = 'button'; b.dataset.act = 'quick'; b.setAttribute('aria-label', '記一筆'); b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>'; document.body.appendChild(b); }
  const v = $('#view');
  if (S.composing && v.contains(document.activeElement)) { S.renderLater = true; return; } // 注音、拼音選字中：重畫會打斷輸入，等選完再畫
  const fn = { home: viewHome, flow: viewFlow, recon: viewRecon, list: viewList, assets: viewAssets, data: viewData }[S.tab] || viewHome;
  const html = authBanner() + (!S.config && S.tab !== 'data' ? emptySetup()
    : !S.res && S.tab !== 'data' ? `<div class="panel empty"><b>計算時發生錯誤</b><span class="sub">${esc(S.err || '')}</span></div>` : fn());
  const key = viewKey();
  if (html === S.html && key === S.shown) return; // 內容沒變就不重畫
  const was = keepView(v), moved = key !== S.shown;
  S.html = html; S.shown = key;
  v.classList.toggle('enter', moved); // 進場動畫只在換頁、換月份時播，同步時不閃
  v.innerHTML = html;
  if (S.tab === 'home' && S.res) bindChart();
  if (S.tab === 'flow' && moved) scrollTableToMonth();
  restoreView(v, was);
  markUnsaved();
}
// 月底快照：有改動還沒儲存時提醒
function markUnsaved() { const f = $('#nwform'), n = $('#nw-unsaved'); if (f && n) n.hidden = ![...f.elements].some(isChanged); }
// 收支頁的 12 個月表格：捲到目前選的月份（第一欄固定，所以扣掉它的寬度）
function scrollTableToMonth() {
  const box = document.querySelector('#view .tablebox'), th = box && box.querySelector('th.cur'), first = box && box.querySelector('th');
  if (!box || !th || !first) return;
  const fw = first.offsetWidth, vis = box.clientWidth - fw; // 目前月份放在可見範圍偏右，左邊留前幾個月
  box.scrollLeft = Math.max(0, th.offsetLeft - fw - (vis - th.offsetWidth) * 0.7);
}
// 右下角「＋」：往下捲或正在頁面上輸入時先藏起來，往上捲就出現（不擋住金額和輸入框）
function fabShow(on) { const b = document.getElementById('fab'); if (b) b.classList.toggle('away', !on); }
{
  let lastY = window.scrollY;
  window.addEventListener('scroll', () => {
    const y = window.scrollY, dy = y - lastY;
    if (Math.abs(dy) < 8) return;
    if (!(document.activeElement && document.activeElement.matches && document.activeElement.matches('#view input, #view select, #view textarea'))) fabShow(dy < 0 || y < 80);
    lastY = y;
  }, { passive: true });
  document.addEventListener('focusin', e => { if (e.target.closest && e.target.closest('#view') && e.target.matches('input, select, textarea')) fabShow(false); });
  document.addEventListener('focusout', e => { if (e.target.closest && e.target.closest('#view')) setTimeout(() => { const a = document.activeElement; if (!(a && a.closest && a.closest('#view') && a.matches('input, select, textarea'))) fabShow(true); }, 0); });
}
function emptySetup() {
  return `<div class="panel empty"><b>資料 repo 是空的</b><span class="sub">找不到 state.json。如果你有備份 JSON，可以到「匯入」頁還原。</span><button class="btn" data-tab="data">前往匯入</button></div>`;
}

// ---------------------------------------------------------------- HOME
// 這個月：先看還能花多少、有什麼要處理、最近記了什麼；過去的月份：先看收支結果和月結
function viewHome() {
  const m = S.month; if (!m) return `<div class="panel empty"><b>還沒有任何資料</b><span class="sub">到「匯入」選擇 D:\\Finance 資料夾。</span><button class="btn primary" data-tab="data">前往匯入</button></div>`;
  const st = monthState(m), today = todayISO(), cur = m === today.slice(0, 7), s = E.monthStats(S.res.ledger, m, S.config.debts || []);
  const hasRec = st.appN > 0 || S.manual.some(x => (x.date || '').startsWith(m)); // 舊的 APP 匯出檔，或直接在 App 裡記的
  const allOk = hasRec && st.mega && st.esun && st.card && !st.pending && !st.cardOpen && !st.appBad;
  const head = `<div style="display:flex;justify-content:space-between;align-items:flex-end;gap:10px;flex-wrap:wrap">
    <h1 class="view">${mLabel(m)}</h1>
    ${cur ? `<span class="pill acc">第 ${+today.slice(8)} 天／${E.util.monthDays(m)} 天</span>` : `<span class="pill ${allOk ? 'ok' : 'warn'}">${allOk ? '月結資料齊全' : '月結尚未完成'}</span>`}
  </div>`;
  const cats = `<section class="panel"><header><h2>${cur ? '本月' : mLabel(m)}支出結構</h2><span class="sub num">${fmt(s.expense)}</span></header>
      ${catBars(s, cur ? null : E.catShift(S.res.ledger, m))}
    </section>`;
  const chart = `<section class="panel"><header><h2>近 12 個月收入與生活消費</h2>
    <div class="legend"><span><i style="background:var(--income)"></i>收入</span><span><i style="background:var(--expense)"></i>生活消費</span></div></header>
    <div class="chart" id="trend">${trendSvg()}</div>
  </section>`;
  // 銀行明細要到下個月才匯入，這個月的收入和結餘還看不出來，先不放會嚇到人的負數
  const away = (t => !!t && !t.landedAt)(E.tripForDate(S.config, today)); // 人在國外：這趟的卡片放最上面
  if (cur) return `${head}
  ${away ? tripPanels() : ''}
  ${spendPanel(m)}
  <div class="grid2">${todoPanel()}${recentPanel()}</div>
  ${budgetPanel(m)}
  ${away ? '' : tripPanels()}
  <div class="grid2">${cats}${monthSoFar(m, s, st)}</div>
  ${chart}`;
  return `${head}
  ${monthKpis(s)}
  ${spendPanel(m)}
  ${budgetPanel(m)}
  <div class="grid2">${closePanel(m, st)}${cats}</div>
  ${chart}`;
}
function monthKpis(s) {
  const ex1 = s.oneOffIncome ? `含分紅／獎金 ${fmt(s.oneOffIncome)}` : '';
  const exBal = s.oneOffIncome ? `不含分紅／獎金 ${sgn(s.balance - s.oneOffIncome)}` : '';
  return `<div class="kpis">
    <div class="kpi"><span class="lbl">收入</span><span class="val">${fmt(s.income)}</span><span class="note">${ex1 || '本人＋家庭資金轉入'}</span></div>
    <div class="kpi"><span class="lbl">生活消費</span><span class="val">${fmt(s.expense)}</span><span class="note">必要 ${pct(s.expense ? s.essential / s.expense : 0)} · 固定 ${pct(s.expense ? s.fixed / s.expense : 0)}</span></div>
    <div class="kpi"><span class="lbl">生活結餘</span><span class="val ${s.balance < 0 ? 'negv' : ''}">${sgn(s.balance)}</span><span class="note">${exBal || '儲蓄率 ' + pct(s.savingsRate)}</span></div>
    <div class="kpi"><span class="lbl">扣掉貸款分期後</span><span class="val ${s.free < 0 ? 'negv' : ''}">${sgn(Math.round(s.free))}</span><span class="note">分期與貸款月付 ${fmt(Math.round(s.debtCash))}</span></div>
  </div>`;
}
function monthSoFar(m, s, st) {
  if (st.mega || st.esun) return `<div style="display:grid;gap:18px;align-content:start">${monthKpis(s)}${closePanel(m, st)}</div>`;
  const d = new Date(+m.slice(0, 4), +m.slice(5), 1), next = `${d.getMonth() + 1} 月`;
  return `<section class="panel"><header><h2>到目前為止</h2><span class="sub">${+m.slice(5)}/1～今天</span></header>
    <div class="kpis"><div class="kpi"><span class="lbl">生活消費</span><span class="val">${fmt(s.expense)}</span><span class="note">固定 ${fmt(s.fixed)}・變動 ${fmt(s.variable)}</span></div>
      <div class="kpi"><span class="lbl">收入</span><span class="val">${s.income ? fmt(s.income) : '—'}</span><span class="note">${s.income ? '手動記的；' : ''}${next}匯入銀行明細後才完整</span></div></div>
    ${(p => p && p.day > 2 ? `<div class="sub">變動支出比上個月同期${Math.abs(p.diff) < 100 ? '差不多' : `<b class="num" style="color:${p.diff > 0 ? 'var(--warn)' : 'var(--ok)'}">${p.diff > 0 ? '多' : '少'} ${fmt(Math.abs(p.diff))}</b>`}（${+p.prev.slice(5)}/1～${+p.prev.slice(5)}/${p.day} 花了 ${fmt(p.last)}，都不含旅行）。</div>` : '')(E.paceVsLast(S.res.ledger, m, todayISO()))}
    <details><summary>月結檢查（${next}帳單來了再做）</summary>${closeChecks(m, st)}</details></section>`;
}
function closePanel(m, st) { return `<section class="panel"><header><h2>月結檢查</h2><span class="sub">${mLabel(m)}</span></header>${closeChecks(m, st)}</section>`; }
function closeChecks(m, st) {
  const chk = (ok, label, detail, act) => `<div class="check"><span class="dot ${ok === true ? 'ok' : ok === 'warn' ? 'warn' : 'bad'}">${ok === true ? '✓' : '!'}</span><span>${label}<br><span class="sub">${detail}</span></span>${act || ''}</div>`;
  const miss = m === todayISO().slice(0, 7) ? 'warn' : false; // 這個月還沒過完，沒匯入是正常的
  const nwStatus = st.nw ? (st.nw.status === '已確認' ? true : 'warn') : miss;
  return `<div class="checks">
        ${chk(st.appN > 0 || S.manual.some(x => (x.date || '').startsWith(m)) || miss, '記帳紀錄', st.appN ? `${st.appN} 個舊 APP 帳本＋手動記的` : `手動記了 ${S.manual.filter(x => (x.date || '').startsWith(m)).length} 筆`, '')}
        ${chk(st.mega > 0 && st.esun > 0 || miss, '兆豐・玉山存款明細', `兆豐 ${st.mega} 檔・玉山 ${st.esun} 檔`, st.mega && st.esun ? '' : '<button class="linkbtn act" data-tab="data">匯入</button>')}
        ${chk(st.card ? true : 'warn', '玉山信用卡帳單', st.card ? '已匯入' : '下個月初帳單寄來後匯入', '')}
        ${chk(st.pending ? false : true, '銀行交易分類', st.pending ? `${st.pending} 筆待分類（會擋月結）` : '全部已分類', st.pending ? '<button class="linkbtn act" data-tab="recon">處理</button>' : '')}
        ${chk(st.cardOpen ? 'warn' : true, '信用卡對帳', st.cardOpen ? `${st.cardOpen} 筆待確認` : (st.card ? '全部配對完成' : '等待帳單'), st.cardOpen ? '<button class="linkbtn act" data-tab="recon">處理</button>' : '')}
        ${chk(nwStatus, '月底資產負債', st.nw ? `Net Worth ${fmt(nwTotals(st.nw).net)}・${esc(st.nw.status || '暫估')}` : '尚未填寫', '<button class="linkbtn act" data-tab="assets">' + (st.nw ? '查看' : '填寫') + '</button>')}
      </div>`;
}
// 要處理的：不管是哪個月的都列出來，點了直接到那個月那一頁；沒有就不佔位置
function todos() {
  const out = [], cur = todayISO().slice(0, 7), prev = E.util.addMonths(cur, -1), start = S.config.bankStart || '2026-08-01', mm = m => `${+m.slice(5)}月`;
  const pend = S.res.bank.filter(b => b.type === 'Pending' && b.dup === 0 && b.date >= start);
  if (pend.length) out.push(['銀行明細不知道是什麼', `${pend.length} 筆，會擋月結`, 'recon', pend[pend.length - 1].date.slice(0, 7)]);
  for (const m of [prev, cur]) {
    const st = monthState(m); if (st.card && st.cardOpen) out.push([`${mm(m)}信用卡對帳`, `${st.cardOpen} 筆待確認`, 'recon', m]);
    const au = E.auditMonth(S.res.ledger, m, S.ovr).length; if (au) out.push([`${mm(m)}可能記錯`, `${au} 筆`, 'recon', m]);
    const ev = (S.res.einv || []).filter(x => x.date.slice(0, 7) === m && ['帳上找不到', '待確認'].includes(x.status)).length; if (ev) out.push([`${mm(m)}載具發票對不上`, `${ev} 張`, 'recon', m]);
  }
  const bad = health(); if (bad.length) out.push([bad.length === 1 ? bad[0].title : `有 ${bad.length} 筆資料怪怪的`, bad.length === 1 ? '點進去處理' : bad.map(x => x.title).slice(0, 2).join('、'), '@health', cur]);
  if (S.nw[E.util.addMonths(prev, -1)] && !S.nw[prev]) out.push([`${mm(prev)}底的資產還沒填`, '數一下錢包，帶入建議值就好', 'assets', prev]);
  return out;
}
const health = () => E.healthCheck(S.config || {}, S.manual, S.ovr, S.res || {});
function sheetHealth() {
  const l = health(); if (!l.length) { toast('都處理好了'); closeSheet(); return; }
  const btn = x => (x.kind === 'cat' ? `<button class="btn small" data-act="editrow" data-key="${esc('M|' + x.id)}">改分類</button>` : x.kind === 'over' ? '<button class="btn small" data-act="gomonth" data-to="recon" data-m="">去對帳頁</button>'
    : `${x.kind === 'double' ? `<button class="btn small" data-act="editrow" data-key="${esc('M|' + x.id)}">看一下</button>` : ''}<button class="btn small danger" data-act="healthfix" data-k="${x.kind}" data-id="${esc(x.id ?? x.index)}">${x.kind === 'shell' ? '刪掉' : '刪掉多的那筆'}</button>`);
  openSheet(`<h3>資料健檢</h3><div class="list">${l.map(x => `<div class="row" style="cursor:default;grid-template-columns:1fr"><span class="t">${esc(x.title)}</span><span class="sub">${esc(x.text)}</span><span style="display:flex;gap:8px;padding-top:4px">${btn(x)}</span></div>`).join('')}</div>
    <div class="acts"><button class="btn" data-act="closesheet">關閉</button></div>`, sheetHealth);
}
function todoPanel() {
  const l = todos(); if (!l.length) return '';
  return `<section class="panel"><header><h2>要處理的</h2><span class="pill warn">${l.length} 項</span></header>
    <div class="list">${l.map(([t, n, tab, m]) => `<button type="button" class="row" data-act="gomonth" data-m="${m}" data-to="${tab}"><span><span class="t">${esc(t)}</span><span class="m">${esc(n)}</span></span><span class="a go">›</span></button>`).join('')}</div></section>`;
}
// 最近記的：剛記完回到首頁就看得到，打錯可以馬上點進去改
function recentPanel() {
  const by = new Map(S.res.app.filter(r => r.src === 'MANUAL').map(r => [r.manualId, r])), t = todayISO(), idOf = m => m.id || m._id;
  const rows = [...S.manual].filter(m => m.date && by.has(idOf(m))).sort((a, b) => String(b.createdAt || b.date).localeCompare(String(a.createdAt || a.date))).slice(0, 5).map(m => by.get(idOf(m)));
  if (!rows.length) return '';
  const mine = S.res.ledger.filter(r => r.date === t && r.type === 'Expense' && r.life === 1 && r.include === 1);
  return `<section class="panel"><header><h2>最近記的</h2><span class="sub num">${mine.length ? `今天 ${mine.length} 筆・${fmt(mine.reduce((a, r) => a + r.amount, 0))}` : '今天還沒記'}</span></header>
    <div class="list">${rows.map(r => `<button type="button" class="row ic" data-act="editrow" data-key="${esc(r.key)}"><span class="ico">${rowIcon(r)}</span><span><span class="t">${esc(r.desc || r.bill || '')}</span><span class="m"><span>${dayName(r.date)}</span><span>${esc([r.main, r.sub].filter(Boolean).join('・'))}</span></span></span><span class="a ${r.type === 'Income' ? 'pos' : ''}">${r.type === 'Income' ? '+' : ''}${fmt(r.amount)}</span></button>`).join('')}</div>
    <button class="linkbtn" data-act="alllist">看全部明細</button></section>`;
}
// ---------------------------------------------------------------- 代墊對象
function whoRow(n = '', a = '') { return `<div class="whorow"><input class="who-n" list="wholist" value="${esc(n)}" placeholder="名字" autocomplete="off"><input class="who-a" inputmode="decimal" value="${a}" placeholder="金額（空白＝平分）"><button type="button" class="whodel" data-act="whodel" aria-label="移除">✕</button></div>`; }
function whoEditor(id, people) {
  const rows = people && people.length ? people : [{ who: '', amt: null }];
  const names = whoAll().slice(0, 8);
  ensureWhoList();
  return `<div class="field whofield"><label>代墊對象</label><div class="whobox" id="${id}">${rows.map(p => whoRow(p.who || '', rows.length > 1 && p.amt != null ? Math.round(p.amt) : '')).join('')}</div>
    <div class="chips whonames">${names.map(n => `<button type="button" class="chip" data-act="whopick" data-n="${esc(n)}">${esc(n)}</button>`).join('')}<button type="button" class="chip" data-act="whoadd">＋再加一個人</button></div></div>`;
}
function ensureWhoList() {
  let dl = document.getElementById('wholist');
  if (!dl) { dl = document.createElement('datalist'); dl.id = 'wholist'; document.body.appendChild(dl); }
  dl.innerHTML = whoAll().map(n => `<option value="${esc(n)}">`).join('');
}
// 代墊對象的名單：這趟（或最近一趟）的旅伴排前面
function whoAll() {
  const t = Q.trip || E.tripList(S.config).filter(x => x.end >= dayBefore(45)).pop();
  return [...new Set([...E.tripMates(t).map(x => x.who), ...E.whoNames(S.res ? S.res.receivables : [])])];
}
function rowPeople(r) {
  const rv = S.res.receivables.find(x => x.key === r.key);
  if (rv) return rv.people.filter(p => !/^（/.test(p.who));
  return r.splitWith ? [{ who: E.whoName(r.splitWith), amt: null }] : [];
}
// 金額字串 → 台幣；有 ¥、円、₫、đ 或 VND 時用匯率換算，否則用 conv（例如旅行時整張單是外幣）
function moneyTwd(str, rate, conv, cur) {
  const raw = String(str ?? '').trim(); if (!raw) return null;
  const fx = E.FX_MARK.test(raw); const v = fx || conv ? E.fxAmount(raw, cur) : E.calcAmount(raw);
  if (v == null || isNaN(v)) return NaN;
  if (fx && rate) return Math.round(v * rate);
  return conv ? conv(v) : v;
}
// 讀代墊對象：回傳 {splits, splitWith, myShare} 或 {err}
function readWho(box, total, myShare, rate, conv, cur) {
  const rows = box ? [...box.querySelectorAll('.whorow')].map(el => ({ who: E.whoName(el.querySelector('.who-n').value), a: el.querySelector('.who-a').value })).filter(x => x.who) : [];
  if (!rows.length) return { splits: null, splitWith: null, myShare };
  for (const x of rows) { x.amt = x.a.trim() === '' ? null : moneyTwd(x.a, rate, conv, cur); if (x.amt != null && (isNaN(x.amt) || x.amt < 0)) return { err: `${x.who} 的金額看不懂` }; }
  const given = rows.filter(x => x.amt != null).reduce((a, x) => a + x.amt, 0), blanks = rows.filter(x => x.amt == null);
  if (myShare == null) {
    if (blanks.length) return { err: '填「我負擔金額」，或每個人各自的金額' };
    myShare = Math.round((total - given) * 100) / 100;
    if (myShare < -1) return { err: `代墊加起來 ${fmt(given)}，比總額 ${fmt(total)} 還多` };
    myShare = Math.max(0, myShare);
  } else {
    const rest = Math.round((total - myShare - given) * 100) / 100;
    if (blanks.length) { if (rest < 0) return { err: `我負擔＋代墊已經超過總額 ${fmt(total)}` }; for (const b of blanks) b.amt = Math.round(rest / blanks.length); }
    else if (Math.abs(rest) > 1) return { err: `金額對不上：總額 ${fmt(total)} − 我 ${fmt(myShare)} − 代墊 ${fmt(given)} ＝ ${rest > 0 ? '還差 ' : '多了 '}${fmt(Math.abs(rest))}` };
  }
  return { myShare, ...splitFields(rows.map(x => ({ who: x.who, amt: Math.round(x.amt) }))) };
}
const splitFields = splits => ({ splits, splitWith: splits.length === 1 ? splits[0].who : splits.map(x => `${x.who} ${fmt(x.amt)}`).join('；') });
function peopleList(list, ctx) {
  return `<div class="list">${list.filter(g => g.open > 0.5).map(g => `<button type="button" class="row" data-act="person" data-n="${esc(g.who)}" data-ctx="${esc(ctx || '')}"><span><span class="t">${esc(g.who)}</span><span class="m"><span>${g.count} 筆</span>${g.open < g.amt - 0.5 ? `<span>已收 ${fmt(g.amt - g.open)}</span>` : ''}</span></span><span class="a">${fmt(g.open)}</span></button>`).join('')}</div>`;
}
// 收過、還過的：記錯可以整組撤銷
function historyBlock(tripId) {
  const l = E.settleHistory(S.res, S.ovr).filter(x => !tripId || x.trips.includes(tripId)); if (!l.length) return '';
  const name = x => (x.who ? (x.who.length > 12 ? x.who.slice(0, 11) + '…' : x.who) : '對方');
  const text = x => [x.got ? `${name(x)} 還我 ${fmt(x.got)}` : x.paid ? `我還 ${name(x)} ${fmt(x.paid)}` : `跟 ${name(x)} 互抵 ${fmt(x.offset)}`, x.offset && (x.got || x.paid) ? `互抵 ${fmt(x.offset)}` : ''].filter(Boolean).join('＋');
  return `<details class="more"><summary>收過、還過的（${l.length} 次）</summary><div class="list">${capList(l, x => `<div class="row" style="cursor:default"><span><span class="t">${esc(text(x))}</span><span class="m">${x.at ? `<span>${dayName(E.util.localDate(x.at))} 記的</span>` : ''}<span>${esc(x.how.join('、'))}</span><span>${esc(x.items.slice(0, 2).map(i => i.desc.length > 14 ? i.desc.slice(0, 13) + '…' : i.desc).filter(Boolean).join('、'))}${x.items.length > 2 ? ` 等 ${x.items.length} 筆` : ''}</span></span></span><button type="button" class="btn small" data-act="settleundo" data-k="${esc(x.id)}">撤銷</button></div>`, 6)}</div></details>`;
}
// 收款（settle）或還款（paysettle）的一筆紀錄。同一筆轉帳分次對到同一筆代墊時，金額要加上去，不能蓋掉前一次
function settleOp(kind, key, who, txKey, amount, now) {
  const path = 'ovr/' + hashId(kind === 'settle' ? 's' : 'p', key + '>' + (who || '') + '>' + txKey), old = S.db.docs.get(path);
  return [path, { kind, [kind === 'settle' ? 'recvKey' : 'payKey']: key, who: who || null, txKey, amount: Math.round((amount + (old ? +old.amount || 0 : 0)) * 100) / 100, createdAt: now }];
}
// 朋友還的錢可能是哪一筆入帳。left＝這筆還沒對到的金額（一次轉帳還好幾筆時，同一筆可以分給好幾筆代墊）
function inflows(since, due) {
  const used = new Map(); for (const o of S.ovr) if (o.kind === 'settle') used.set(o.txKey, (used.get(o.txKey) || 0) + (+o.amount || 0));
  const appC = S.res.app.filter(a => a.date >= since && (a.bill === '代墊款回收' || a.rawType === '收入')).map(a => ({ key: a.key, date: a.date, amount: Math.abs(a.gross ?? a.amount), label: (a.desc || a.bill) + '・APP ' + (a.account || '') }));
  const bankC = S.res.bank.filter(b => b.dup === 0 && b.amount > 0 && b.date >= since && !b.settledBy && ['FriendPayment', 'UnclassifiedInflow', 'PartnerContribution'].includes(b.bankType)).map(b => ({ key: b.key, date: b.date, amount: b.amount, label: (b.cpName || b.cp || b.desc) + '・' + b.account + (b.msg ? '・' + b.msg : '') }));
  return [...appC, ...bankC].map(c => ({ ...c, left: Math.round((c.amount - (used.get(c.key) || 0)) * 100) / 100 })).filter(c => c.left > 0.5).sort((x, y) => Math.abs(x.left - due) - Math.abs(y.left - due) || y.date.localeCompare(x.date));
}
const inflowRow = (c, due, attrs) => `<button type="button" class="row" ${attrs}><span><span class="t">${esc(c.label)}</span><span class="m"><span>${c.date}</span>${Math.abs(c.left - due) <= 1 ? '<span class="pill ok">金額剛好</span>' : ''}${c.left < c.amount - 0.5 ? `<span>這筆 ${fmt(c.amount)}，還有 ${fmt(c.left)} 沒對到</span>` : ''}</span></span><span class="a pos">+${fmt(c.left)}</span></button>`;
const HOW_NOTE = '轉帳的先選上面那筆入帳；明細還沒匯入就按「轉帳了」，月結匯入後會自動對上。現金才按「給現金」，會算進錢包盤點。';
function sheetPerson(who, ctx) {
  const filt = r => r.open > 0.5 && (!ctx || r.trip === ctx);
  const g = E.peopleOwe(S.res.receivables, filt).find(x => x.who === who); if (!g || !(g.open > 0.5)) { toast(`${who} 沒有未收的了`); closeSheet(); return; }
  const items = g.items.filter(i => i.open > 0.5).sort((a, b) => a.recv.date.localeCompare(b.recv.date)), cands = inflows(items[0].recv.date, g.open).filter(c => c.left >= g.open * 0.4 && c.left <= g.open * 2.5).slice(0, 4); // 差太多的不列；要選別筆就點上面單筆
  const at = `data-act="settleall" data-n="${esc(who)}" data-ctx="${esc(ctx || '')}"`;
  openSheet(`<h3>${esc(who)} 要還我的</h3><div class="facts"><b class="num">NT$ ${fmt(g.open)}</b><span>${items.length} 筆${ctx ? '・這趟旅行' : ''}・點一筆可以單獨收</span><button type="button" class="linkbtn" style="justify-self:start" data-act="settletext" data-n="${esc(who)}" data-ctx="${esc(ctx || '')}">把明細傳給對方</button></div>
    <div class="list">${items.map(i => `<button type="button" class="row" data-act="settle" data-key="${esc(i.recv.key)}" data-w="${esc(who)}"><span><span class="t">${esc(i.recv.desc || '')}</span><span class="m"><span>${i.recv.date}</span>${i.recv.fx ? `<span>整筆 ${esc(i.recv.fx.cur)} ${fmt(i.recv.fx.amt)}</span>` : ''}${i.open < i.amt - 0.5 ? `<span>已收 ${fmt(i.amt - i.open)}</span>` : ''}</span></span><span class="a">${fmt(i.open)}</span></button>`).join('')}</div>
    <h3 class="mini">一次還清的話，是哪一筆？</h3>
    ${cands.length ? `<div class="list">${cands.map(c => inflowRow(c, g.open, `${at} data-how="bank" data-t="${esc(c.key)}" data-left="${c.left}"`)).join('')}</div>` : '<div class="sub">目前的銀行明細裡沒有金額相近的入帳。</div>'}
    <div class="sub">${HOW_NOTE}</div>
    <div class="acts"><button class="btn" data-act="closesheet">關閉</button><button class="btn" ${at} data-how="cash">全部給現金</button><button class="btn primary" ${at} data-how="wire">全部轉帳了</button></div>`, () => sheetPerson(who, ctx));
}
const tripOwed = t => E.peopleOwe(S.res.receivables, r => r.trip === t.id && r.open > 0.5).reduce((a, g) => a + (g.open > 0.5 ? g.open : 0), 0);
const tripIOwe = t => (S.res.payables || []).filter(p => p.trip === t.id && p.open > 0.5).reduce((a, p) => a + p.open, 0);
function tripPanels() {
  const today = todayISO();
  const list = E.tripList(S.config).filter(t => E.tripOnHome(t, today, tripOwed(t) + tripIOwe(t))), done = list.filter(t => t.end < today);
  // 已經回國、只剩錢沒結清的：一趟一行，點進去才看整張
  const left = done.length ? `<section class="panel"><header><h2>旅行還沒結清</h2></header><div class="list">${done.map(t => { const a = tripOwed(t), b = tripIOwe(t); return `<button type="button" class="row" data-act="tripview" data-id="${esc(t.id)}"><span><span class="t">✈️ ${esc(t.name || '旅行')}</span><span class="m"><span>${esc(t.start.slice(5).replace('-', '/'))}～${esc(t.end.slice(5).replace('-', '/'))}</span><span>${esc(E.peopleOwe(S.res.receivables, r => r.trip === t.id && r.open > 0.5).filter(g => g.open > 0.5).map(g => g.who).join('、'))}</span></span></span><span class="a">${a > 0.5 ? `<span class="pill warn">待收 ${fmt(Math.round(a))}</span>` : ''}${b > 0.5 ? ` <span class="pill warn">待付 ${fmt(Math.round(b))}</span>` : ''}</span></button>`; }).join('')}</div></section>` : '';
  return list.filter(t => t.end >= today).map(tripPanel).join('') + left;
}
// 跟旅伴結算：每個人一行，正數＝對方要給我，負數＝我要給對方
function tripNetBlock(t) {
  const list = E.tripNet(S.res, t).filter(n => Math.abs(n.net) > 0.5 || n.offset > 0.5);
  if (!list.length) return '';
  const line = n => n.net > 0.5 ? `${esc(n.who)} 要給你` : n.net < -0.5 ? `你要給 ${esc(n.who)}` : '互抵後兩清';
  return `<h3 class="mini">跟旅伴結算</h3><div class="list">${list.map(n => `<button type="button" class="row" data-act="netperson" data-n="${esc(n.who)}" data-id="${esc(t.id)}"><span><span class="t">${line(n)}</span><span class="m">${n.owesMe > 0.5 ? `<span>他欠你 ${fmt(n.owesMe)}</span>` : ''}${n.iOwe > 0.5 ? `<span>你欠他 ${fmt(n.iOwe)}</span>` : ''}</span></span><span class="a ${n.net < -0.5 ? '' : 'pos'}">${n.net < -0.5 ? '−' : ''}${fmt(Math.abs(Math.round(n.net)))}</span></button>`).join('')}</div>
    <div class="sub">已經扣掉互相欠的部分。點人名看明細、互抵或結清。</div>`;
}
// 旅行回顧：所有去過／排好的旅行
function tripReview() {
  const list = E.tripList(S.config).slice().reverse();
  const sym = E.curSym;
  const rows = list.map(t => { const sm = E.tripSummary(S.res.ledger, t) || { mine: 0, count: 0, by: {} }; const owed = tripOwed(t);
    const top = Object.entries(sm.by).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${esc(k)} ${wan(v)}`).join('・');
    const st = todayISO() < t.start ? '還沒出發' : todayISO() <= t.end ? '旅行中' : '';
    return `<button type="button" class="row" data-act="tripview" data-id="${esc(t.id)}"><span><span class="t">✈️ ${esc(t.name || '旅行')}</span><span class="m"><span>${esc(t.start.replace(/-/g, '/'))}～${esc(t.end.slice(5).replace('-', '/'))}・${E.tripDays(t)} 天</span>${t.cur && t.cur !== 'TWD' ? `<span>${esc(t.cur)}</span>` : '<span>國內</span>'}${st ? `<span class="pill acc">${st}</span>` : ''}${owed > 0.5 ? `<span class="pill warn">待收 ${fmt(Math.round(owed))}</span>` : ''}${tripIOwe(t) > 0.5 ? `<span class="pill warn">待付 ${fmt(Math.round(tripIOwe(t)))}</span>` : ''}${t.budget ? `<span class="pill ${sm.mine > t.budget ? 'bad' : 'ok'}">預算 ${wan(t.budget)}${sm.mine > t.budget ? `・超 ${wan(sm.mine - t.budget)}` : ''}</span>` : ''}${top ? `<span>${top}</span>` : ''}</span></span><span class="a">${fmt(sm.mine)}<br><span class="sub">${sm.count} 筆</span></span></button>`; }).join('');
  return `<section class="panel"><header><h2>旅行回顧</h2><button class="btn small" data-act="tripedit" data-id="">＋ 新增旅行</button></header>
    ${rows ? `<div class="list">${rows}</div><div class="sub">金額是我負擔的台幣（不含幫旅伴先付的）。點一趟看花費分類、要收的錢和全部明細。</div>` : '<div class="sub">還沒有旅行紀錄。出發前先按「＋ 新增旅行」，旅行期間記帳會自動切外幣、算進這趟。</div>'}</section>`;
}
function sheetTripView(id) {
  const t = E.tripById(S.config, id); if (!t) return;
  openSheet(`${tripPanel(t).replace('<section class="panel">', '<div class="inpanel">').replace(/<\/section>$/, '</div>')}${historyBlock(id)}<div class="acts"><button class="btn" data-act="closesheet">關閉</button></div>`, () => sheetTripView(id));
}
// 旅行預算：整趟上限（台幣、我負擔），旅行中顯示每天還能花多少；各類別上限另外標在分類長條上
function tripBudgetBlock(t, sm) {
  const b = E.tripBudget(t, sm, todayISO()); if (!b || !b.budget) return '';
  const sym = E.curSym(t.cur), fx = v => (t.cur && t.cur !== 'TWD' && t.rate ? `（≈ ${esc(sym)}${fmt(Math.round(v / t.rate))}）` : '');
  const r = b.ratio, cls = r > 1 ? 'var(--neg)' : r > 0.8 ? 'var(--warn)' : 'var(--income)';
  const pace = b.phase === 'during' ? Math.min(1, b.paceSpent / b.budget) : null;
  const line = b.phase === 'during'
    ? `還剩 NT$ ${fmt(Math.max(0, b.left))}，還有 ${b.daysLeft} 天（含今天），平均每天 ${fmt(Math.round(b.perDay))}${fx(b.perDay)}。${b.over ? `已經超過預算 ${fmt(-b.left)}。` : Math.abs(b.ahead) >= 1 ? (b.ahead > 0 ? `比進度多花 ${fmt(Math.round(b.ahead))}。` : `比進度少花 ${fmt(Math.round(-b.ahead))}。`) : ''}`
    : b.phase === 'before'
      ? `${b.pre > 0.5 ? `出發前已花 ${fmt(b.pre)}（機票、住宿這些），` : ''}${b.left >= 0 ? `旅行中平均每天可以花 ${fmt(Math.round(b.perDay))}${fx(b.perDay)}。` : `已經超過預算 ${fmt(-b.left)}。`}`
      : b.over ? `實際花了 ${fmt(b.spent)}，超過預算 ${fmt(-b.left)}。` : `實際花了 ${fmt(b.spent)}，比預算少 ${fmt(b.left)}。`;
  return `<div class="cats" style="margin:8px 0 4px"><div class="cat" style="grid-template-columns:7.5em 1fr 9.5em"><span>預算</span><span class="bar" style="position:relative"><i style="width:${Math.min(100, r * 100).toFixed(1)}%;background:${cls}"></i>${pace != null ? `<b style="position:absolute;top:-3px;bottom:-3px;left:${(pace * 100).toFixed(1)}%;width:2px;background:var(--ink-2)" title="照進度今天應該花到這裡"></b>` : ''}</span><span class="amt num">${fmt(b.spent)}<span class="sub">／${fmt(b.budget)}</span></span></div></div>
    <div class="sub">${line}${pace != null ? ' 直線是照預算今天應該花到的位置。' : ''}</div>`;
}
// 記一筆時：這趟預算（和選到的類別）還剩多少
function tripBudgetHint(t, cat) {
  const b = E.tripBudget(t, E.tripSummary(S.res.ledger, t), todayISO()); if (!b) return '';
  const c = cat && b.cats.find(x => x.cat === cat);
  const pill = (label, left) => `<span class="pill ${left < 0 ? 'bad' : 'ok'}">${esc(label)}${left < 0 ? '超過 ' + fmt(-left) : '還剩 ' + fmt(left)}</span>`;
  const parts = [b.budget ? pill('這趟預算', b.left) + (b.perDay != null && b.phase === 'during' ? ` <span class="sub">每天約 ${fmt(Math.round(b.perDay))}</span>` : '') : '', c ? pill(c.cat + '預算', c.left) : ''].filter(Boolean);
  return parts.length ? `<div class="qrow"><span class="qlbl">預算</span><div class="chips" style="align-items:center">${parts.join(' ')}</div></div>` : '';
}
// 0.00122699 這種看不出對不對，改說 1 台幣換多少
const rateText = t => (t.rate && t.rate < 0.05 ? `1 台幣 ≈ ${fmt(1 / t.rate, 1)} ${E.CUR_NAME[t.cur] || t.cur}` : `匯率 ${t.rate}`);
function tripPanel(t) {
  if (!t) return '';
  const sm = E.tripSummary(S.res.ledger, t); const active = E.tripActive(t, todayISO());
  const cats = Object.entries(sm.by).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...cats.map(c => Math.abs(c[1])));
  const sym = E.curSym(t.cur);
  return `<section class="panel"><header><h2>✈️ ${esc(t.name || '旅行')}</h2><span style="display:flex;gap:6px;align-items:center">${active ? '<span class="pill ok">旅行中</span>' : t.on ? '<span class="pill mute">已設定</span>' : ''}<button class="btn small" data-act="tripedit" data-id="${esc(t.id)}">設定</button></span></header>
    <div class="sub">${esc(t.start)} ～ ${esc(t.end)}${t.cur && t.cur !== 'TWD' ? '・' + esc(rateText(t)) : ''}${active && !t.landedAt ? '・記一筆會自動用' + esc(sym) + '輸入、算進這趟旅行' : ''}</div>
    ${E.tripMates(t).length ? `<div class="sub">${E.tripSize(t)} 個人：${esc(E.matesText(t))}</div>` : ''}
    ${active && todayISO() >= t.end ? (t.landedAt ? `<div class="sub">🛬 ${esc(new Date(t.landedAt).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }))} 已回國，之後記的帳算日常（需要時可在記帳時點「改回算進」）。<button class="linkbtn" data-act="tripunland" data-id="${esc(t.id)}">取消</button></div>` : `<div class="chips"><button type="button" class="chip" data-act="triplanded" data-id="${esc(t.id)}">🛬 我回台灣了（之後記的帳不算進旅行）</button></div>`) : ''}
    ${tripBudgetBlock(t, sm)}
    ${sm.count ? `<div class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(120px,1fr))"><div class="kpi"><span class="lbl">我負擔</span><span class="val">${fmt(sm.mine)}</span><span class="note">台幣</span></div>${sm.others > 0.5 ? `<div class="kpi"><span class="lbl">幫旅伴先付</span><span class="val">${fmt(sm.others)}</span><span class="note">回國後結清</span></div>` : ''}${sm.cashFx || t.cashStart || sm.borrowedFx ? (() => { const have = (+t.cashStart || 0) + sm.borrowedFx; return `<div class="kpi"><span class="lbl">${have ? esc(t.cashAccount || '現金') + '還剩' : '用掉' + esc(t.cashAccount || '現金')}</span><span class="val">${esc(sym)}${fmt(have ? have - sm.cashFx : sm.cashFx)}</span><span class="note">${have ? `${t.cashStart ? `帶出門 ${esc(sym)}${fmt(t.cashStart)}・` : ''}${sm.borrowedFx ? `借來 ${esc(sym)}${fmt(sm.borrowedFx)}・` : ''}已用 ${esc(sym)}${fmt(sm.cashFx)}` : '含幫旅伴付的'}</span></div>`; })() : ''}</div>
      <div class="cats">${cats.map(([k, v]) => { const cap = +((t.budgetBy || {})[k]) || 0; return cap > 0
        ? `<div class="cat" style="grid-template-columns:7.5em 1fr 9.5em"><span>${esc(k)}</span><span class="bar"><i style="width:${Math.min(100, v / cap * 100).toFixed(1)}%;background:${v > cap ? 'var(--neg)' : v > cap * 0.8 ? 'var(--warn)' : 'var(--income)'}"></i></span><span class="amt num">${fmt(v)}<span class="sub">／${fmt(cap)}</span></span></div>`
        : `<div class="cat"><span>${esc(k)}</span><span class="bar"><i style="width:${(Math.abs(v) / max * 100).toFixed(1)}%${v < 0 ? ';background:var(--income)' : ''}"></i></span><span class="amt num">${v < 0 ? '−' + fmt(-v) : fmt(v)}</span></div>`; }).join('')}${Object.entries(t.budgetBy || {}).filter(([k, cap]) => +cap > 0 && !(k in sm.by)).map(([k, cap]) => `<div class="cat" style="grid-template-columns:7.5em 1fr 9.5em"><span>${esc(k)}</span><span class="bar"><i style="width:0"></i></span><span class="amt num">0<span class="sub">／${fmt(+cap)}</span></span></div>`).join('')}</div>
      ${tripIOwe(t) > 0.5 || E.tripBorrow(t).length ? tripNetBlock(t) : (() => { const ppl = E.peopleOwe(S.res.receivables, r => r.trip === t.id && r.open > 0.5).filter(g => g.open > 0.5); return ppl.length ? `<h3 class="mini">要收的錢</h3>${peopleList(ppl, t.id)}<div class="sub">旅伴先付的帳（記一筆時「誰付的」選對方）也記進來的話，這裡會改成互抵後的淨額。</div>` : ''; })()}
      <button class="linkbtn" data-act="triprows" data-id="${esc(t.id)}">看全部 ${sm.count} 筆</button>
      <div class="sub">刷卡的會等信用卡帳單出來後自動對上，帳單上的實際台幣跟記帳時的差額會自動補上。</div>` : `<div class="sub">${active ? '旅行中記的每一筆都會出現在這裡。' : '出發後記帳會自動切成外幣、算進這趟旅行。'}${t.cashStart ? `${esc(t.cashAccount || '外幣現金')}帶出門 ${esc(sym)}${fmt(t.cashStart)}。` : ''}</div>`}
  </section>`;
}
function sheetTrip(id) {
  const t = (id && E.tripById(S.config, id)) || { name: '', start: todayISO(), end: todayISO(), cur: 'JPY', rate: 0.2041, cashAccount: '日幣現金', on: true };
  const isNew = !id || !E.tripById(S.config, id);
  const n = isNew ? 0 : (E.tripSummary(S.res.ledger, t) || {}).count || 0;
  openSheet(`<h3>${isNew ? '新增旅行' : '旅行設定'}</h3><div class="sub">旅行期間記一筆會直接輸入外幣、換成台幣，並算進「娛樂與個人享受・旅遊」，不占日常餐費和加菜額度。出發前買的機票、住宿也可以算進來。</div>
    <form class="form" id="tripform" data-id="${esc(isNew ? '' : t.id)}">
      <div class="fields2"><div class="field"><label for="t-name">名稱（地點）</label><input id="t-name" name="name" value="${esc(t.name || '')}" placeholder="例如：大阪"></div><div class="field"><label for="t-cur">幣別</label><select id="t-cur" name="cur">${opt([['JPY', '日幣 JPY'], ['USD', '美金 USD'], ['KRW', '韓元 KRW'], ['EUR', '歐元 EUR'], ['VND', '越南盾 VND'], ['TWD', '台幣（國內旅遊）']], t.cur)}</select></div></div>
      <div class="fields2"><div class="field"><label for="t-start">出發</label><input id="t-start" name="start" type="date" value="${esc(t.start)}"></div><div class="field"><label for="t-end">回國</label><input id="t-end" name="end" type="date" value="${esc(t.end)}"></div></div>
      <div class="fields2"><div class="field"><label for="t-rate">匯率（1 外幣＝幾台幣）</label><input id="t-rate" name="rate" inputmode="decimal" value="${t.rate}"></div><div class="field"><label for="t-cash">外幣現金帳戶</label><input id="t-cash" name="cashAccount" value="${esc(t.cashAccount || '')}"></div></div>
      <div class="sub" id="t-ratehint" style="margin-top:-4px"></div>
      <div class="field"><label for="t-cashstart">帶出門的外幣現金（可留空）</label><input id="t-cashstart" name="cashStart" inputmode="decimal" value="${t.cashStart ?? ''}" placeholder="卡片會顯示還剩多少；中途再換就打 100000+50000"></div>
      <div class="field"><label for="t-mates">一起去的人（分帳用，可留空）</label><input id="t-mates" name="mates" value="${esc(E.matesText(t))}" placeholder="例如：我 2、小美 2、阿哲、小華" autocomplete="off"><div class="sub">數字是那邊有幾個人一起算，一個人不用寫。記帳時按「大家平分」就會照人數分好。</div></div>
      <div class="field"><label for="t-budget">這趟預算（台幣，只算我負擔的，可留空）</label><input id="t-budget" name="budget" inputmode="numeric" value="${t.budget ?? ''}" placeholder="例如 120000，含出發前買的機票、住宿"></div>
      <details ${Object.values(t.budgetBy || {}).some(v => +v > 0) ? 'open' : ''}><summary>各類別預算（可只填幾個）</summary><div class="fields2" style="padding-top:6px">${E.TRIP_CATS.map(c => `<div class="field"><label for="t-bb-${esc(c)}">${esc(c)}</label><input id="t-bb-${esc(c)}" name="bb:${esc(c)}" inputmode="numeric" value="${(t.budgetBy || {})[c] ?? ''}"></div>`).join('')}</div></details>
      <div class="field"><label for="t-borrow">跟旅伴借的外幣現金（可留空）</label><input id="t-borrow" name="borrow" value="${esc(E.tripBorrow(t).filter(l => l.cur === t.cur).map(l => `${l.who} ${fmt(l.amt)}`).join('；'))}" placeholder="例如：小美 800000；阿哲 500000" autocomplete="off"><div class="sub">金額用這趟的幣別。會加進外幣現金餘額，也會算成你欠對方的錢，回國後在「跟旅伴結算」一起算。</div></div>
      <label style="display:flex;gap:8px;align-items:center;font-size:14px"><input type="checkbox" name="on" ${t.on ? 'checked' : ''}> 啟用（出發到回國期間自動切換）</label>
      <p class="sub" style="margin:0">改匯率只影響之後記的；已記的保留當時的匯率。刷卡的最後以信用卡帳單的台幣為準。</p>
    </form>
    <div class="acts">${!isNew && !n ? `<button class="btn danger" data-act="tripdel" data-id="${esc(t.id)}">刪除這趟</button>` : ''}<button class="btn" data-act="closesheet">取消</button><button class="btn primary" data-act="tripsave">儲存</button></div>`);
  // 換幣別時，外幣現金帳戶跟著換（還是預設名稱或空白才換）；匯率明顯不是這個幣別的就清掉
  const cashName = c => (E.CUR_NAME[c] ? E.CUR_NAME[c] + '現金' : '');
  const curSel = $('#t-cur'); let prev = curSel.value;
  curSel.addEventListener('change', () => {
    const c = curSel.value, cash = $('#t-cash'), rate = $('#t-rate');
    if (!cash.value.trim() || Object.keys(E.CUR_NAME).some(k => cash.value.trim() === cashName(k))) cash.value = cashName(c);
    const r = +String(rate.value).replace(/,/g, '');
    if (c === 'VND' ? r >= 0.01 : c === 'TWD' ? false : (prev === 'VND' && r > 0 && r < 0.01)) { rate.value = ''; rate.placeholder = c === 'VND' ? '例如 0.0012' : ''; }
    if (c === 'TWD') rate.value = '1';
    prev = c; hint();
  });
  // 匯率好不好打錯最難發現：直接換算給人看
  const hint = () => {
    const c = curSel.value, x = E.tripRate($('#t-rate').value, c), nm = E.CUR_NAME[c] || c, unit = c === 'VND' ? 100000 : c === 'KRW' ? 10000 : c === 'JPY' ? 1000 : 10;
    $('#t-ratehint').textContent = c === 'TWD' ? '' : !x ? `也可以反過來打 1 台幣換多少${nm}${c === 'VND' ? '（例如 815）' : c === 'JPY' ? '（例如 4.9）' : ''}，或換錢的「台幣/外幣」。`
      : `${fmt(unit)} ${nm} ≈ NT$ ${fmt(unit * x.rate, 1)}，1 台幣 ≈ ${fmt(1 / x.rate, 2)} ${nm}${x.ok ? '' : '。這個匯率怪怪的，再確認一下'}`;
  };
  $('#t-rate').addEventListener('input', hint); hint();
}
async function saveTrips(trips, msg) {
  if (!saveConfig({ trips, trip: null })) return false;
  closeSheet(); if (msg) toast(msg); return true;
}
async function saveTrip() {
  const form = $('#tripform'); const f = Object.fromEntries(new FormData(form)); const id = form.dataset.id;
  const rt = E.tripRate(f.rate, f.cur), rate = rt ? rt.rate : 0, cashStart = String(f.cashStart || '').trim() ? E.fxAmount(f.cashStart, f.cur) : null, party = E.parseMates(f.mates);
  if (!f.start || !f.end || f.end < f.start) { toast('回國日期要在出發之後'); return; }
  if (!(rate > 0) && f.cur !== 'TWD') { toast('匯率要大於 0'); return; }
  if (!rt.ok) { const e = '1 台幣 ≈ ' + fmt(1 / rate, 4) + ' ' + (E.CUR_NAME[f.cur] || f.cur); if (form.dataset.rateOk !== f.rate) { form.dataset.rateOk = f.rate; toast(`照這個匯率是 ${e}，不太對。確定的話再按一次儲存`); $('#t-rate').focus(); return; } }
  if (cashStart != null && !(cashStart >= 0)) { toast('帶出門的外幣現金看不懂，再檢查一下'); $('#t-cashstart').focus(); return; }
  const list = E.tripList(S.config).map(x => ({ ...x }));
  const old = list.find(x => x.id === id) || {};
  const others = list.filter(x => x.id !== id);
  const clash = others.find(x => f.start <= x.end && f.end >= x.start);
  if (clash) { toast(`日期和「${clash.name}」（${clash.start}～${clash.end}）重疊了`); return; }
  let nid = old.id || 't' + f.start.replace(/-/g, ''); while (!old.id && others.some(x => x.id === nid)) nid += 'b';
  const bw = E.parseBorrow(f.borrow, f.cur);
  if (bw.bad.length) { toast(`借的現金看不懂：「${bw.bad[0]}」，寫成「名字 金額」，多人用；分開`); return; }
  const oldBorrow = Array.isArray(old.borrow) ? old.borrow : [];
  const keepOther = oldBorrow.filter(l => l && l.cur && l.cur !== f.cur); // 別的幣別借的（畫面上沒列）照舊保留
  const borrow = [...keepOther, ...bw.list.map(l => { const o = oldBorrow.find(x => x && E.whoName(x.who) === l.who && +x.amt === l.amt); return o ? { ...o } : { ...l, cur: f.cur, rate: f.cur === 'TWD' ? 1 : rate }; })]; // 匯率記下來，之後改匯率不影響欠多少
  const num = v => { const n = E.calcAmount(String(v || '')); return n > 0 ? Math.round(n) : null; };
  const budgetBy = {}; for (const [k, v] of Object.entries(f)) if (k.startsWith('bb:') && num(v)) budgetBy[k.slice(3)] = num(v);
  const trip = { ...old, id: nid, name: (f.name || '').trim() || '旅行', start: f.start, end: f.end, cur: f.cur, rate: f.cur === 'TWD' ? 1 : rate, cashAccount: (f.cashAccount || '').trim() || null, cashStart: cashStart || null, heads: party.heads, mates: party.mates.length ? party.mates : null, budget: num(f.budget), budgetBy: Object.keys(budgetBy).length ? budgetBy : null, borrow: borrow.length ? borrow : null, on: !!f.on };
  await saveTrips([...others, trip].sort((a, b) => a.start.localeCompare(b.start)), old.id ? '旅行設定已儲存' : `已新增「${trip.name}」`);
}
function sheetTripRows(id) {
  const t = E.tripById(S.config, id); const sm = E.tripSummary(S.res.ledger, t); if (!sm) return;
  const rows = [...sm.rows].sort((a, b) => b.date.localeCompare(a.date));
  const nPh = r => r.src === 'MANUAL' ? photosOf(manualById(r.manualId)).length : 0;
  openSheet(`<h3>${esc(t.name)} 全部花費</h3><div class="sub">${esc(t.start)}～${esc(t.end)}・我負擔 NT$ ${fmt(sm.mine)}${sm.others > 0.5 ? `・幫旅伴先付 NT$ ${fmt(sm.others)}` : ''}</div>
    <div class="list">${rows.map(r => `<button type="button" class="row" data-act="editrow" data-key="${esc(r.key)}"><span><span class="t">${esc(r.desc || r.tripCat || r.bill || '')}</span><span class="m"><span>${r.date.slice(5).replace('-', '/')}</span><span class="pill mute">${esc(r.tripCat || r.bill || '')}</span><span>${esc(r.account || '')}</span>${r.fx ? `<span>${esc(r.fx.cur)} ${fmt(r.fx.amt)}</span>` : ''}${r.share != null ? `<span class="pill acc">總額 ${fmt(r.gross)}</span>` : ''}${nPh(r) ? `<span>📷 ${nPh(r)}</span>` : ''}</span></span><span class="a ${r.type === 'Income' ? 'pos' : ''}">${r.type === 'Income' ? '−' : ''}${fmt(r.amount)}</span></button>`).join('')}</div>
    <div class="acts"><button class="btn" data-act="closesheet">關閉</button></div>`, () => sheetTripRows(id));
}
function mealPlanBlock(m) {
  const plan = MC(m).mealPlan; const st = E.mealPlanStatus(S.res.ledger, plan, m, todayISO());
  if (!st) return '';
  const r = st.extraCap ? st.extra / st.extraCap : 0, cls = r > 1 ? 'var(--neg)' : r > 0.8 ? 'var(--warn)' : 'var(--income)';
  const cur = st.today != null;
  const dayFrac = st.elapsed / st.dim;
  return `<div class="mealplan"><div class="cats">
      ${cur ? `<div class="cat" style="grid-template-columns:7.5em 1fr 9.5em"><span>今天日常</span><span class="bar"><i style="width:${Math.min(100, st.today / st.daily * 100).toFixed(1)}%;background:${st.today > st.daily ? 'var(--warn)' : 'var(--income)'}"></i></span><span class="amt num">${fmt(st.today)}<span class="sub">／${fmt(st.daily)}</span></span></div>` : ''}
      <button type="button" class="cat linkbtn" style="color:inherit;font-weight:400;grid-template-columns:7.5em 1fr 9.5em" data-act="mealdays"><span>本月加菜</span><span class="bar" style="position:relative"><i style="width:${Math.min(100, r * 100).toFixed(1)}%;background:${cls}"></i>${cur ? `<b style="position:absolute;top:-3px;bottom:-3px;left:${(dayFrac * 100).toFixed(1)}%;width:2px;background:var(--ink-2)"></b>` : ''}</span><span class="amt num">${fmt(st.extra)}<span class="sub">／${fmt(st.extraCap)}</span></span></button></div>
    <div class="sub">日常每天上限 ${fmt(st.daily)}，超過的部分算加菜（${st.overDays} 天）。日常平均每天 ${fmt(Math.round((st.normal + st.allowance) / st.elapsed))}${st.allowance ? `，含${esc(plan.allowanceSub || '伴侶餐費')} ${fmt(st.allowance)}` : ''}。</div></div>`;
}
function sheetMealDays() {
  const plan = MC(S.month).mealPlan; const st = E.mealPlanStatus(S.res.ledger, plan, S.month, todayISO()); if (!st) return;
  const days = Object.entries(st.byDay).filter(([, v]) => v > st.daily).sort((a, b) => b[0].localeCompare(a[0]));
  const rowsOf = d => S.res.ledger.filter(r => r.date === d && E.isMealRow(r) && !E.isMealAllowance(r, plan));
  openSheet(`<h3>${mLabel(S.month)} 加菜的日子</h3><div class="sub">當天外食超過 ${fmt(st.daily)} 的部分算加菜。已用 ${fmt(st.extra)}／${fmt(st.extraCap)}。</div>
    <div class="list">${days.map(([d, v]) => `<div class="dayhead"><span>${+d.slice(5, 7)}/${+d.slice(8)}・當天 ${fmt(v)}・加菜 ${fmt(v - st.daily)}</span></div>${rowsOf(d).map(r => `<button type="button" class="row" data-act="editrow" data-key="${esc(r.key)}"><span><span class="t">${esc(r.desc || r.bill || '')}</span><span class="m"><span>${esc(r.sub || '')}</span></span></span><span class="a">${fmt(r.amount)}</span></button>`).join('')}`).join('') || '<div class="sub">這個月還沒有超過日常上限的日子 👍</div>'}</div>
    <div class="acts"><button class="btn" data-act="closesheet">關閉</button></div>`, sheetMealDays);
}
function spendPanel(m) {
  const x = E.spendPlan(S.res.ledger, MC(m), m, todayISO());
  if (!x) return `<section class="panel"><header><h2>這個月還能花多少</h2><button class="btn small" data-act="spendedit">設定</button></header><div class="sub">設定每月存錢目標、預估收入和固定支出，首頁就會顯示這個月還能花多少、每天還能花多少。</div></section>`;
  if (!x.cur && !x.past) return '';
  const r = x.pool > 0 ? x.spent / x.pool : 1, cls = x.left < 0 ? 'var(--neg)' : x.spent > x.pace * 1.05 ? 'var(--warn)' : 'var(--income)';
  const est = [!x.salary.actual && '薪資', !x.partner.actual && '女友'].filter(Boolean);
  const over = x.budgets - x.pool;
  const bar = `<div class="cat" style="grid-template-columns:7.5em 1fr 9.5em"><span>已花變動支出</span><span class="bar" style="position:relative"><i style="width:${Math.min(100, Math.max(0, r * 100)).toFixed(1)}%;background:${cls}"></i>${x.cur ? `<b style="position:absolute;top:-3px;bottom:-3px;left:${(x.day / x.dim * 100).toFixed(1)}%;width:2px;background:var(--ink-2)"></b>` : ''}</span><span class="amt num">${fmt(x.spent)}<span class="sub">／${fmt(x.pool)}</span></span></div>`;
  if (x.past) return `<section class="panel"><header><h2>${mLabel(m)} 存錢結果</h2><button class="btn small" data-act="spendinfo">明細</button></header>
    <div class="kpis" style="margin-bottom:10px"><div class="kpi"><span class="lbl">實際存下</span><span class="val ${x.saved < 0 ? 'negv' : ''}">${sgn(Math.round(x.saved))}</span><span class="note">目標 ${fmt(x.goal)}</span></div>
      <div class="kpi"><span class="lbl">${x.left >= 0 ? '比目標多存' : '比目標少存'}</span><span class="val ${x.left < 0 ? 'negv' : ''}">${fmt(Math.abs(Math.round(x.left)))}</span><span class="note">不含旅行、獎金</span></div></div>
    <div class="cats">${bar}</div></section>`;
  return `<section class="panel"><header><h2>這個月還能花</h2><span style="display:flex;gap:6px"><button class="btn small" data-act="spendinfo">明細</button><button class="btn small" data-act="spendedit">設定</button></span></header>
    <div class="kpis" style="margin-bottom:10px">
      <div class="kpi"><span class="lbl">本月還能花</span><span class="val ${x.left < 0 ? 'negv' : ''}">${fmt(Math.round(x.left))}</span><span class="note">已先扣存錢目標 ${fmt(x.goal)}</span></div>
      <div class="kpi"><span class="lbl">每天還能花</span><span class="val ${x.perDayToday < 0 ? 'negv' : ''}">${fmt(Math.floor(x.perDayToday))}</span><span class="note">剩 ${x.daysLeft} 天（含今天）・今天已花 ${fmt(x.todaySpent)}</span></div>
    </div>
    <div class="cats">${bar}</div>
    <div class="sub">收入 ${fmt(x.income)}${est.length ? `（${est.join('、')}還沒入帳，先用預估）` : ''} − 固定支出 ${fmt(x.fixed)} − 存錢目標 ${fmt(x.goal)} ＝ 本月可花 ${fmt(x.pool)}。直線是今天的位置。${x.excluded.trip ? ` 旅行 ${fmt(x.excluded.trip)} 另外算。` : ''}</div>
    ${(l => l.length ? `<div class="due"><span class="sub">固定支出還沒記到：</span>${l.map(x => `<button type="button" class="chip" data-act="fixedadd" data-n="${esc(x.name)}">＋ ${esc(x.name)} ${x.recent.length > 1 ? '約 ' : ''}${fmt(x.recent.length === 1 ? x.recent[0].gross ?? x.recent[0].amount : x.expected)}${x.day ? `<span class="sub">（通常 ${x.day} 號）</span>` : ''}</button>`).join('')}</div>` : '')(x.cur ? E.fixedPending(S.res.ledger, MC(m), m, todayISO()) : [])}
    ${over > 0 ? `<div class="sub" style="color:var(--warn)">⚠ 每月預算加起來 ${fmt(x.budgets)}，比本月可花多 ${fmt(over)}；預算全部用完就存不到目標。</div>` : ''}
  </section>`;
}
function sheetFixedPick(x) {
  openSheet(`<h3>${esc(x.name)}：要記哪一筆？</h3><div class="sub">近三個月記過的，點一筆帶進去，金額可以再改。</div>
    <div class="list">${x.recent.slice(0, 10).map(r => `<button type="button" class="row ic" data-act="fixeduse" data-n="${esc(x.name)}" data-key="${esc(r.key)}"><span class="ico">${rowIcon(r)}</span><span><span class="t">${esc(r.desc || r.sub || x.name)}</span><span class="m"><span>上次 ${+r.date.slice(5, 7)}/${+r.date.slice(8)}</span><span>${esc(r.account || '')}</span></span></span><span class="a">${fmt(r.gross ?? r.amount)}</span></button>`).join('')}</div>
    <div class="acts"><button class="btn" data-act="closesheet">取消</button><button class="btn" data-act="fixeduse" data-n="${esc(x.name)}">都不是，自己填</button></div>`);
}
function sheetSpendInfo() {
  const x = E.spendPlan(S.res.ledger, MC(S.month), S.month, todayISO()); if (!x) return;
  const line = (a, b, note) => `<div class="cat" style="grid-template-columns:1fr auto"><span>${a}${note ? `<br><span class="sub">${note}</span>` : ''}</span><span class="amt num">${b}</span></div>`;
  const top = Object.entries(x.variable.reduce((g, r) => { const k = r.main || '未分類'; g[k] = (g[k] || 0) + r.amount; return g; }, {})).sort((a, b) => b[1] - a[1]);
  openSheet(`<h3>${mLabel(S.month)} 還能花的算法</h3>
    <h3 class="mini">收入</h3><div class="cats">
      ${line('薪資', fmt(x.salary.amount), x.salary.actual ? `${x.salary.date.slice(5).replace('-', '/')} 實際入帳` : `預估（設定 ${fmt(x.salaryEst)}），入帳後換成實際`)}
      ${line('女友（家庭資金轉入）', fmt(x.partner.amount), x.partner.got ? `已轉入 ${fmt(x.partner.got)}${x.past ? '' : `，月中以實際和預估 ${fmt(x.partnerEst)} 較大的算`}` : `預估 ${fmt(x.partnerEst)}`)}</div>
    <h3 class="mini">固定支出（預估和實際取較大的）</h3><div class="cats">
      ${x.items.map(i => line(esc(i.name), fmt(i.counted), `預估 ${fmt(i.expected)}・已扣 ${fmt(i.actual)}${i.debt ? '（依貸款月付）' : ''}`)).join('')}
      ${line('<b>合計</b>', '<b>' + fmt(x.fixed) + '</b>')}</div>
    <h3 class="mini">變動支出（已花 ${fmt(x.spent)}／可花 ${fmt(x.pool)}）</h3><div class="cats">${top.map(([k, v]) => line(esc(k), fmt(v))).join('') || '<div class="sub">還沒有。</div>'}</div>
    <h3 class="mini">沒有算進來的</h3><div class="sub">
      旅行花費 ${fmt(x.excluded.trip)}（${x.excluded.tripN} 筆，另外看旅行面板）・薪資直接扣的 ${fmt(x.excluded.payroll)}（薪資已是實領）・獎金／分紅／其他收入 ${fmt(x.excluded.otherIncome)}（全部另外存）。
      代墊只算自己負擔的部分。</div>
    ${x.cardInst.length ? `<h3 class="mini">這個月卡費裡的分期（只是提醒，不重複扣）</h3><div class="cats">${x.cardInst.map(o => line(esc(o.x.desc), fmt(o.p.total), `第 ${o.p.k}/${o.x.n} 期・本金 ${fmt(o.p.principal)}＋利息 ${fmt(o.p.interest)}`)).join('')}${line('<b>合計</b>', '<b>' + fmt(x.cardInst.reduce((a, o) => a + o.p.total, 0)) + '</b>', '消費當月已全額算進花費；利息帳單出來後記成金融手續費。現金要留這筆繳卡費。')}</div>` : '<div class="sub">信用卡分期在消費那個月就全額算過，之後每期扣款不會重複算。</div>'}
    <div class="acts"><button class="btn" data-act="closesheet">關閉</button></div>`);
}
function sheetSpendPlan() {
  const p = S.config.monthPlan || { goal: 10000, salary: 77000, partner: 40000, fixed: [] };
  const mains = ['', ...E.MAIN_CATS];
  const debts = (S.config.debts || []).filter(d => E.debtStatus(d, todayISO().slice(0, 7)).active);
  const row = (b, i) => `<div class="panel" style="padding:12px;background:var(--paper)" data-frow="${i}">
    <div class="fields2"><div class="field"><label>名稱</label><input name="name" value="${esc(b.name || '')}"></div>
      <div class="field"><label>每月預估</label><input name="amount" inputmode="numeric" value="${b.debt ? '' : (b.amount ?? '')}" ${b.debt ? 'disabled placeholder="依貸款月付"' : ''}></div></div>
    <div class="fields2"><div class="field"><label>對應貸款</label><select name="debt"><option value="">（不是貸款）</option>${debts.map(d => `<option value="${esc(d.name)}" ${d.name === b.debt ? 'selected' : ''}>${esc(d.name)}（${fmt(Math.round(d.payment))}）</option>`).join('')}</select></div>
      <div class="field"><label>主分類</label><select name="main">${mains.map(m => `<option value="${esc(m)}" ${m === (b.main || '') ? 'selected' : ''}>${m || '（不限）'}</option>`).join('')}</select></div></div>
    <div class="fields2"><div class="field"><label>細項（逗號分隔）</label><input name="subs" value="${esc((b.subs || []).join(','))}"></div><div class="field"><label>描述關鍵字</label><input name="keywords" value="${esc(E.kwList(b.keywords).join('、'))}" placeholder="例如：電話、Claude"></div></div>
    <div style="display:flex;justify-content:flex-end"><button type="button" class="linkbtn" style="color:var(--neg)" data-act="spendrm">刪除</button></div></div>`;
  openSheet(`<h3>這個月還能花：設定</h3>
    <div class="sub">本月還能花 ＝ 收入 − 固定支出 − 存錢目標 − 已花的變動支出。獎金、分紅不算收入（另外存）；旅行花費不扣。</div>
    <form class="form" id="spendform">
      <div class="field"><label for="sp-goal">每月存錢目標</label><input id="sp-goal" name="goal" inputmode="numeric" value="${p.goal ?? ''}"></div>
      <div class="fields2"><div class="field"><label for="sp-sal">我的薪資預估（實領）</label><input id="sp-sal" name="salary" inputmode="numeric" value="${p.salary ?? ''}"></div>
        <div class="field"><label for="sp-par">女友每月轉入預估</label><input id="sp-par" name="partner" inputmode="numeric" value="${p.partner ?? ''}"></div></div>
    </form>
    <h3 class="mini">固定支出</h3><div class="sub">符合分類或關鍵字的帳算進這項，不算變動支出；每項以預估和實際較大的計。關鍵字用頓號、逗號或空格隔開，不分大小寫。</div>
    <div id="fixedrows" style="display:grid;gap:10px">${(p.fixed || []).map(row).join('')}</div>
    <button class="btn small" data-act="spendadd">＋ 新增固定支出</button>
    <div class="acts"><button class="btn" data-act="closesheet">取消</button><button class="btn primary" data-act="spendsave">儲存</button></div>`);
  S.fixedRow = row;
}
function readSpendPlan() {
  const list = s => String(s || '').split(/[,，、]/).map(x => x.trim()).filter(Boolean);
  const n = v => +String(v || '').replace(/,/g, '') || 0;
  const f = Object.fromEntries(new FormData($('#spendform')));
  const fixed = [...document.querySelectorAll('#fixedrows [data-frow]')].map(el => {
    const g = k => el.querySelector(`[name="${k}"]`).value;
    const b = { name: g('name').trim(), debt: g('debt') || undefined, amount: g('debt') ? undefined : n(g('amount')), main: g('main') || undefined, subs: list(g('subs')), keywords: E.kwList(g('keywords')) };
    Object.keys(b).forEach(k => (b[k] === undefined || (Array.isArray(b[k]) && !b[k].length)) && delete b[k]); return b;
  }).filter(b => b.name && (b.debt || b.amount > 0));
  return { ...(S.config.monthPlan || {}), goal: n(f.goal), salary: n(f.salary), partner: n(f.partner), fixed };
}
// 改預設時，把「舊的額度」補成過去月份的覆寫，過去月份就會保留當時的數字（只補還沒覆寫的項目）
const BUDGET_FROM = '2026-10';
function freezePast(next) {
  const all = JSON.parse(JSON.stringify(S.config.monthOverrides || {}));
  const curM = todayISO().slice(0, 7), from = S.config.budgetsFrom || BUDGET_FROM;
  const past = monthsAvailable().filter(x => x >= from && x < curM);
  const oldMp = S.config.mealPlan || {}, oldB = S.config.budgets || [], oldGoal = S.config.monthPlan ? S.config.monthPlan.goal : null;
  for (const m of past) {
    const o = all[m] || {};
    if (next.mealPlan) for (const k of ['daily', 'extra']) if (oldMp[k] != null && +next.mealPlan[k] !== +oldMp[k] && !(o.mealPlan && o.mealPlan[k] != null)) (o.mealPlan ||= {})[k] = +oldMp[k];
    if (next.budgets) for (const b of oldB) { const nb = next.budgets.find(x => x.name === b.name); if (nb && +nb.amount !== +b.amount && !(o.budgets && o.budgets[b.name] != null)) (o.budgets ||= {})[b.name] = +b.amount; }
    if (next.goal != null && oldGoal != null && +next.goal !== +oldGoal && o.goal == null) o.goal = +oldGoal;
    if (Object.keys(o).length) all[m] = o;
  }
  return all;
}
function sheetMonthOverride(m) {
  const o = (S.config.monthOverrides || {})[m] || {};
  const mp = S.config.mealPlan || {}, bs = S.config.budgets || [], goal = S.config.monthPlan ? S.config.monthPlan.goal : null;
  const val = (ov, def) => ov != null ? ov : (def ?? '');
  const f = (id, label, ov, def) => `<div class="field"><label for="${id}">${label}<span class="sub">（預設 ${def == null ? '—' : fmt(def)}）</span></label><input id="${id}" inputmode="numeric" value="${val(ov, def)}" data-def="${def ?? ''}"></div>`;
  openSheet(`<h3>只改 ${mLabel(m)} 的額度</h3>
    <div class="sub">只影響 ${mLabel(m)}，其他月份照預設。和預設一樣的不會存。要改分類規則、新增或刪除預算，請用「編輯預設」。</div>
    <form class="form" id="ovform">
      ${mp.daily ? `<div class="fields2">${f('ov-daily', '日常每天上限', o.mealPlan && o.mealPlan.daily, mp.daily)}${f('ov-extra', '每月加菜', o.mealPlan && o.mealPlan.extra, mp.extra)}</div>` : ''}
      ${bs.map((b, i) => f('ov-b' + i, esc(b.name), o.budgets && o.budgets[b.name], b.amount)).join('')}
      ${goal != null ? f('ov-goal', '存錢目標', o.goal, goal) : ''}
    </form>
    <div class="acts">${Object.keys(o).length ? '<button class="btn danger" data-act="monthovclear">清除調整</button>' : ''}<button class="btn" data-act="closesheet">取消</button><button class="btn primary" data-act="monthovsave" data-m="${m}">儲存</button></div>`);
}
async function saveMonthOverride(m, clear) {
  const all = { ...(S.config.monthOverrides || {}) };
  if (clear) delete all[m];
  else {
    const n = id => { const el = $('#' + id); if (!el) return null; const v = String(el.value).replace(/,/g, '').trim(); if (v === '') return null; const x = +v; return isNaN(x) ? NaN : x; };
    const same = (id) => { const el = $('#' + id); return !el || n(id) == null || String(n(id)) === String(+el.dataset.def); };
    const o = {};
    const bad = ['ov-daily', 'ov-extra', 'ov-goal', ...(S.config.budgets || []).map((_, i) => 'ov-b' + i)].find(id => Number.isNaN(n(id)));
    if (bad) { toast('有金額看不懂'); return; }
    const meal = {}; if (!same('ov-daily')) meal.daily = n('ov-daily'); if (!same('ov-extra')) meal.extra = n('ov-extra'); if (Object.keys(meal).length) o.mealPlan = meal;
    const b = {}; (S.config.budgets || []).forEach((x, i) => { if (!same('ov-b' + i)) b[x.name] = n('ov-b' + i); }); if (Object.keys(b).length) o.budgets = b;
    if (!same('ov-goal')) o.goal = n('ov-goal');
    if (Object.keys(o).length) all[m] = o; else delete all[m];
  }
  if (saveConfig({ monthOverrides: all })) { closeSheet(); toast(clear || !all[m] ? `${mLabel(m)} 改回預設` : `已儲存 ${mLabel(m)} 的調整`); }
}
function budgetPanel(m) {
  const bs = E.budgetStatus(S.res.ledger, MC(m).budgets || [], m);
  const diff = E.monthOverrideDiff(S.config, m);
  const cur = m === todayISO().slice(0, 7);
  const dayFrac = cur ? new Date().getDate() / new Date(+m.slice(0, 4), +m.slice(5), 0).getDate() : 1;
  if (!bs.length && !diff.length) return `<section class="panel"><header><h2>每月預算</h2><button class="btn small" data-act="budgetedit">設定預算</button></header>${mealPlanBlock(m)}<div class="sub">替餐飲、娛樂這些變動支出設一個月上限，首頁和記帳時都會顯示還剩多少。</div></section>`;
  return `<section class="panel"><header><h2>${cur ? '本月預算' : mLabel(m) + ' 預算'}</h2><span style="display:flex;gap:6px"><button class="btn small" data-act="monthov">${cur ? '只改本月' : '只改這個月'}</button><button class="btn small" data-act="budgetedit">編輯預設</button></span></header>
    ${diff.length ? `<div class="sub" style="margin-bottom:8px"><span class="pill acc">${cur ? '本月' : mLabel(m)}有調整</span> ${diff.map(x => `${esc(x.name)} ${fmt(x.from)}→${fmt(x.to)}`).join('・')}</div>` : ''}
    ${mealPlanBlock(m)}
    <div class="cats">${bs.map(b => { const r = b.ratio; const cls = r > 1 ? 'var(--neg)' : r > 0.8 ? 'var(--warn)' : 'var(--income)';
      return `<button type="button" class="cat linkbtn" style="color:inherit;font-weight:400;grid-template-columns:7.5em 1fr 9.5em" data-act="budgetlist" data-name="${esc(b.name)}"><span>${esc(b.name)}</span><span class="bar" style="position:relative"><i style="width:${Math.min(100, r * 100).toFixed(1)}%;background:${cls}"></i>${cur ? `<b style="position:absolute;top:-3px;bottom:-3px;left:${(dayFrac * 100).toFixed(1)}%;width:2px;background:var(--ink-2)" title="今天"></b>` : ''}</span><span class="amt num">${fmt(b.used)}<span class="sub">／${fmt(b.amount)}</span></span></button>`; }).join('')}</div>
    <div class="sub">${cur ? '直線是今天在這個月的位置，長條超過直線代表花得比進度快。' : ''}${bs.some(b => b.ratio > 1) ? ' 紅色＝已超過預算。' : ''}</div></section>`;
}
function budgetHint() {
  if (!Q.main) return '';
  const amt = amtOf$('#q-amt');
  const d = ($('#q-date') || {}).value || todayISO();
  const probe = { type: 'Expense', life: 1, include: 1, main: Q.main, sub: Q.sub, desc: ($('#q-desc') || {}).value || '' };
  const bs = E.budgetStatus(S.res.ledger, MC(d.slice(0, 7)).budgets || [], d.slice(0, 7)).filter(b => E.budgetMatch(b, probe));
  const plan = MC(d.slice(0, 7)).mealPlan;
  const mp = E.mealPlanProbe(E.mealPlanStatus(S.res.ledger, plan, d.slice(0, 7), todayISO()), plan, { ...probe, date: d, month: d.slice(0, 7), amount: amt, type: 'Expense', dup: 0 });
  const mealPill = !mp ? '' : mp.allowance ? `<span class="pill ok">${esc(plan.allowanceSub || '伴侶餐費')}：算日常，不算加菜</span>`
    : `<span class="pill ${mp.after > plan.daily ? 'warn' : 'ok'}">當天日常 ${fmt(mp.after)}／${fmt(plan.daily)}</span>${mp.add > 0 || mp.extraLeft < 0 ? ` <span class="pill ${mp.extraLeft < 0 ? 'bad' : mp.extraLeft < plan.extra * 0.2 ? 'warn' : 'ok'}">加菜 ${mp.add ? '用掉 ' + fmt(mp.add) + '，' : ''}本月剩 ${fmt(mp.extraLeft)}</span>` : ''}`;
  return mealPill + (mealPill && bs.length ? ' ' : '') + bs.map(b => { const left = b.left - amt; return `<span class="pill ${left < 0 ? 'bad' : left < b.amount * 0.2 ? 'warn' : 'ok'}">${esc(b.name)} ${amt ? '記下後' : ''}剩 ${fmt(left)}</span>`; }).join(' ');
}
function sheetBudget() {
  const bs = (S.config.budgets || []).map(b => ({ ...b }));
  const mains = ['', ...E.MAIN_CATS];
  const row = (b, i) => `<div class="panel" style="padding:12px;background:var(--paper)" data-row="${i}">
    <div class="fields2"><div class="field"><label>名稱</label><input name="name" value="${esc(b.name || '')}" placeholder="例如：餐飲"></div><div class="field"><label>每月上限</label><input name="amount" inputmode="numeric" value="${b.amount ?? ''}"></div></div>
    <div class="fields2"><div class="field"><label>主分類</label><select name="main">${mains.map(m => `<option value="${esc(m)}" ${m === (b.main || '') ? 'selected' : ''}>${m || '（不限，用細項／關鍵字）'}</option>`).join('')}</select></div><div class="field"><label>只算這些細項（逗號分隔）</label><input name="subs" value="${esc((b.subs || []).join(','))}"></div></div>
    <div class="fields2"><div class="field"><label>排除細項</label><input name="excludeSubs" value="${esc((b.excludeSubs || []).join(','))}"></div><div class="field"><label>描述關鍵字</label><input name="keywords" value="${esc(E.kwList(b.keywords).join('、'))}" placeholder="按摩、采耳"></div></div>
    <div style="display:flex;justify-content:flex-end"><button type="button" class="linkbtn" style="color:var(--neg)" data-act="budgetrm" data-i="${i}">刪除這個預算</button></div></div>`;
  const mp = S.config.mealPlan || {};
  openSheet(`<h3>每月預算</h3>
    <div class="panel" style="padding:12px;background:var(--paper)"><b>餐費額度</b><div class="sub">同一天外食合計在「日常上限」以內算日常，超過的部分從「每月加菜」扣。食材不算外食。</div>
      <div class="fields2"><div class="field"><label for="mp-daily">日常每天上限（兩人）</label><input id="mp-daily" inputmode="numeric" value="${mp.daily ?? ''}" placeholder="例如 800；留空＝不用"></div><div class="field"><label for="mp-extra">每月加菜額度</label><input id="mp-extra" inputmode="numeric" value="${mp.extra ?? ''}" placeholder="例如 6000"></div></div>
      <div class="field"><label for="mp-allow">伴侶餐費零用金的細項</label><input id="mp-allow" value="${esc(mp.allowanceSub || '伴侶餐費')}"></div></div>
    <div class="sub">同一筆可以同時算進兩個預算，例如「身體保養」也會算進「娛樂」。關鍵字用頓號、逗號或空格隔開，不分大小寫。</div>
    <div id="budgetrows" style="display:grid;gap:10px">${bs.map(row).join('')}</div>
    <button class="btn small" data-act="budgetadd">＋ 新增預算</button>
    <div class="acts"><button class="btn" data-act="closesheet">取消</button><button class="btn primary" data-act="budgetsave">儲存</button></div>`);
  S.budgetDraft = bs; S.budgetRow = row;
}
function readBudgetRows() {
  const list = s => String(s || '').split(/[,，、]/).map(x => x.trim()).filter(Boolean);
  return [...document.querySelectorAll('#budgetrows [data-row]')].map(el => {
    const g = n => el.querySelector(`[name="${n}"]`).value;
    const b = { name: g('name').trim(), amount: +String(g('amount')).replace(/,/g, '') || 0, main: g('main') || undefined, subs: list(g('subs')), excludeSubs: list(g('excludeSubs')), keywords: E.kwList(g('keywords')) };
    Object.keys(b).forEach(k => (b[k] === undefined || (Array.isArray(b[k]) && !b[k].length)) && delete b[k]); return b;
  }).filter(b => b.name && b.amount > 0);
}
function catBars(s, shift) { // shift：過完的月份才有，跟前 3 個月平均比
  const entries = Object.entries(s.cats).concat(Object.entries(s.otherCats)).filter(([, v]) => v !== 0).sort((a, b) => b[1] - a[1]);
  if (s.unclassified) entries.push(['未分類', s.unclassified]);
  if (!entries.length) return '<div class="sub">這個月沒有生活消費紀錄。</div>';
  const max = Math.max(...entries.map(e => e[1]), 1);
  const dif = k => { if (!shift) return ''; const x = shift[k]; if (!x) return '<span></span>'; const flat = Math.abs(x.diff) < Math.max(300, x.avg * 0.1); return `<span class="dif num${flat ? '' : x.diff > 0 ? ' up' : ' down'}">${flat ? '≈' : sgn(x.diff)}</span>`; };
  return `<div class="cats${shift ? ' d4' : ''}">${entries.map(([k, v]) => `<button type="button" class="cat linkbtn" style="color:inherit;font-weight:400" data-act="catfilter" data-cat="${esc(k)}"><span>${esc(k)}</span><span class="bar"><i style="width:${Math.max(0, v / max * 100).toFixed(1)}%"></i></span><span class="amt num">${fmt(v)}</span>${dif(k)}</button>`).join('')}</div>${shift ? '<div class="sub">最右邊是跟前 3 個月平均比；差不到一成寫「≈」。</div>' : ''}`;
}
function yearSeries() { // 到這個月為止的 12 個月；在看更早的月份就到那個月為止
  const cur = todayISO().slice(0, 7), end = S.month < E.util.addMonths(cur, -11) ? S.month : cur;
  return Array.from({ length: 12 }, (_, i) => { const m = E.util.addMonths(end, i - 11); const s = E.monthStats(S.res.ledger, m, S.config.debts || []); return { m, inc: s.income, exp: s.expense, has: s.count > 0 }; });
}
function niceMax(v) { const p = Math.pow(10, Math.floor(Math.log10(v || 1))); for (const k of [1, 2, 2.5, 5, 10]) if (k * p >= v) return k * p; return 10 * p; }
function trendSvg() {
  const data = yearSeries();
  const W = Math.max(320, Math.min(940, (document.querySelector('#view') || document.body).clientWidth - 34)), H = W < 500 ? 200 : 240, L = 40, R = 6, T = 12, B = 26;
  const top = Math.max(...data.map(d => Math.max(d.inc, d.exp)), 1);
  const p10 = Math.pow(10, Math.floor(Math.log10(top / 4))); const step = [1, 2, 5, 10].map(k => k * p10).find(v => v * 4 >= top) || 10 * p10;
  const nT = Math.ceil(top / step), max = step * nT;
  const x0 = i => L + i * (W - L - R) / 12;
  const bw = (W - L - R) / 12;
  const yv = v => T + (H - T - B) * (1 - Math.max(0, v) / max);
  let g = '';
  for (let k = 0; k <= nT; k++) { const v = step * k, yy = yv(v); g += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="var(--rule)" stroke-width="1"/><text x="${L - 6}" y="${yy + 4}" text-anchor="end" font-size="11" fill="var(--ink-3)" font-family="var(--f-num)">${wan(v)}</text>`; }
  const bars = data.map((d, i) => {
    const w = Math.max(3, Math.min(14, bw / 2 - 3)), cx = x0(i) + bw / 2;
    const cur = d.m === S.month;
    const r1 = d.has ? `<path d="${barPath(cx - w - 1, yv(d.inc), w, yv(0))}" fill="var(--income)"/>` : '';
    const r2 = d.has ? `<path d="${barPath(cx + 1, yv(d.exp), w, yv(0))}" fill="var(--expense)"/>` : '';
    return `<g>${cur ? `<rect x="${x0(i) + 1}" y="${T}" width="${bw - 2}" height="${H - T - B}" fill="var(--accent-soft)" rx="6"/>` : ''}${r1}${r2}
      <text x="${cx}" y="${H - 8}" text-anchor="middle" font-size="11" fill="${cur ? 'var(--accent)' : 'var(--ink-3)'}" font-weight="${cur ? 700 : 400}">${+d.m.slice(5)}月</text>${+d.m.slice(5) === 1 || !i ? `<text x="${cx}" y="${H + 3}" text-anchor="middle" font-size="9" fill="var(--ink-3)">${d.m.slice(0, 4)}</text>` : ''}
      <rect x="${x0(i)}" y="${T}" width="${bw}" height="${H - T - B}" fill="transparent" data-i="${i}" class="hit"/></g>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="近 12 個月收入與生活消費長條圖">${g}${bars}</svg><div class="tip" hidden></div>`;
}
function barPath(x, y, w, base) { const h = base - y; if (h <= 0) return ''; const r = Math.min(4, h, w / 2); return `M${x},${base}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${base}Z`; }
function bindChart() {
  const box = $('#trend'); if (!box) return;
  const tip = box.querySelector('.tip'); const data = yearSeries();
  box.querySelectorAll('.hit').forEach(h => {
    const show = () => {
      const d = data[+h.dataset.i]; if (!d.has) { tip.hidden = true; return; }
      const r = h.getBoundingClientRect(), b = box.getBoundingClientRect();
      tip.innerHTML = `<b>${mLabel(d.m)}</b>收入 <span class="num">${fmt(d.inc)}</span><br>生活消費 <span class="num">${fmt(d.exp)}</span><br>結餘 <span class="num">${sgn(d.inc - d.exp)}</span>`;
      tip.style.left = Math.min(Math.max(r.left - b.left + r.width / 2, 80), b.width - 80) + 'px'; tip.style.top = (r.top - b.top + 8) + 'px'; tip.hidden = false;
    };
    h.addEventListener('mouseenter', show); h.addEventListener('mouseleave', () => tip.hidden = true);
    h.addEventListener('click', () => { const d = data[+h.dataset.i]; if (d.has) { S.month = d.m; render(); } });
  });
}

// ---------------------------------------------------------------- FLOW
function viewFlow() {
  const y = S.flowYear || S.month.slice(0, 4);
  const years = [...new Set(monthsAvailable().map(m => m.slice(0, 4)))];
  const months = Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`);
  const st = months.map(m => E.monthStats(S.res.ledger, m, S.config.debts || []));
  const has = st.map(s => s.count > 0);
  const nHas = has.filter(Boolean).length || 1;
  const row = (label, f, cls = '', fmtf = fmt) => {
    const vals = st.map((s, i) => has[i] ? f(s) : null);
    const ytd = vals.reduce((a, v) => a + (v || 0), 0);
    return `<tr class="${cls}"><td>${label}</td>${vals.map((v, i) => `<td class="num ${months[i] === S.month ? 'cur' : ''} ${v === 0 || v == null ? 'z' : ''}">${v == null ? '' : fmtf(v)}</td>`).join('')}<td class="num">${fmtf === pct ? '' : fmtf(ytd)}</td><td class="num">${fmtf === pct ? '' : fmtf(ytd / nHas)}</td></tr>`;
  };
  const cats = E.MAIN_CATS;
  // 最後一個過完的月份（一月時是去年 12 月，拿去年底的資料推估今年）
  const lastActual = (() => { const cur = todayISO().slice(0, 7); const ms = monthsAvailable().filter(m => m < cur && m <= `${y}-12`); return ms[ms.length - 1] || E.util.addMonths(cur, -1); })();
  const pj = S.config.projection || {};
  const P = E.projectYear(S.res.ledger, S.config.debts || [], y, lastActual, { bonus: pj.bonus, monthlyIncome: pj.monthlyIncome });
  const rec = E.recurring(S.res.ledger, lastActual, S.config.debts || []);
  const recTotal = rec.reduce((a, x) => a + x.avg, 0);
  return `<div style="display:flex;justify-content:space-between;align-items:flex-end;gap:10px;flex-wrap:wrap"><h1 class="view">${y} 年收支</h1>
    <div class="chips">${years.map(yy => `<button class="chip" data-act="flowyear" data-y="${yy}" aria-pressed="${yy === y}">${yy}</button>`).join('')}</div></div>
  <div class="tablebox"><table class="ledger">
    <thead><tr><th>項目</th>${months.map(m => `<th class="${m === S.month ? 'cur' : ''}"><button class="linkbtn" style="color:inherit" data-act="setmonth" data-m="${m}">${+m.slice(5)}月</button></th>`).join('')}<th>YTD</th><th>月平均</th></tr></thead>
    <tbody>
      ${row('收入', s => s.income, 'total')}
      ${row('生活消費', s => s.expense, 'total')}
      ${cats.map(c => row(`<span class="ind">${c}</span>`, s => s.cats[c])).join('')}
      ${row('<span class="ind">其他</span>', s => Object.values(s.otherCats).reduce((a, v) => a + v, 0))}
      ${row('<span class="ind">未分類</span>', s => s.unclassified)}
      ${row('生活結餘', s => s.balance, 'total sep', v => sgn(v))}
      ${row('儲蓄率', s => s.income ? s.savingsRate : null, '', pct)}
      ${row('必要支出', s => s.essential, 'sep')}
      ${row('非必要支出', s => s.nonEssential)}
      ${row('固定支出', s => s.fixed)}
      ${row('變動支出', s => s.variable)}
      ${row('分期／貸款月付', s => Math.round(s.debtCash), 'sep')}
      ${row('扣掉貸款分期後', s => Math.round(s.free), 'total', v => sgn(v))}
      ${row('分紅／獎金', s => s.oneOffIncome, 'sep')}
      ${row('投資資金淨流', s => s.investFlow)}
    </tbody></table></div>
  <p class="sub">「其他」是手續費和現金差額。生活消費以消費發生日認列；繳卡費、自有帳戶互轉不算支出；投資買賣不算生活支出。點月份可切換報表月份。</p>
  <div class="grid2">
  <section class="panel"><header><h2>年度預估</h2><span class="pill ${P.surplus >= 0 ? 'ok' : 'bad'}">年底 ${sgn(Math.round(P.surplus))}</span></header>
    <div class="nwgrid" style="grid-template-columns:1fr auto auto;gap:6px 14px">
      <span class="sub"></span><span class="sub" style="text-align:right">已發生（${P.actualMonths} 個月）</span><span class="sub" style="text-align:right">預估（${P.restMonths} 個月）</span>
      <span>收入</span><span class="num" style="text-align:right">${fmt(P.act.income)}</span><span class="num" style="text-align:right">${fmt(Math.round(P.fc.income))}</span>
      <span>生活消費</span><span class="num" style="text-align:right">${fmt(Math.round(P.act.expense))}</span><span class="num" style="text-align:right">${fmt(Math.round(P.fc.expense))}</span>
      <span>貸款分期</span><span class="num" style="text-align:right">${fmt(Math.round(P.act.debt))}</span><span class="num" style="text-align:right">${fmt(Math.round(P.fc.debt))}</span>
      <b>結餘</b><b class="num" style="text-align:right">${sgn(Math.round(P.act.income - P.act.expense - P.act.debt))}</b><b class="num" style="text-align:right">${sgn(Math.round(P.fc.income - P.fc.expense - P.fc.debt))}</b>
    </div>
    <div class="sub">全年儲蓄率約 <b>${pct(P.rate)}</b>。預估月份用：每月固定收入 ${fmt(P.regInc)}${P.regIncAuto ? '（近 3 個月最低的一個月，保守估）' : '（你設定的）'}、生活消費 ${fmt(Math.round(P.exp))}（近 6 個月中位數），再加上你填的今年還會入帳的獎金。</div>
    <form class="fields2" id="pjform"><div class="field"><label for="pj-bonus">今年還會入帳的獎金／分紅</label><input id="pj-bonus" name="bonus" inputmode="numeric" value="${pj.bonus ?? ''}" placeholder="0"></div><div class="field"><label for="pj-inc">每月固定收入（留空自動）</label><input id="pj-inc" name="monthlyIncome" inputmode="numeric" value="${pj.monthlyIncome ?? ''}" placeholder="${fmt(P.regInc)}"></div></form>
    <div style="display:flex;justify-content:flex-end"><button class="btn small" data-act="pjsave">更新預估</button></div>
  </section>
  <section class="panel"><header><h2>每月固定／週期性支出</h2><span class="sub num">約 ${fmt(recTotal)}／月</span></header>
    <div class="list">${capList(rec, x => `<div class="row" style="cursor:default"><span><span class="t">${esc(x.desc || x.sub || x.main)}</span><span class="m"><span class="pill ${x.loan ? 'acc' : x.fixed === '固定' ? 'mute' : 'warn'}">${x.loan ? '貸款' : x.fixed === '固定' ? '固定' : '常態'}</span><span>${esc(x.main || '')}${x.sub && x.sub !== x.desc ? '・' + esc(x.sub) : ''}</span>${x.loan ? '' : `<span>近 4 個月有 ${x.months} 個月</span>`}${(x.names || []).length ? `<span>${esc(x.names.slice(0, 3).map(n => n.length > 14 ? n.slice(0, 13) + '…' : n).join('、'))}${x.names.length > 3 ? ` 等 ${x.names.length} 種` : ''}</span>` : ''}</span></span><span class="a">${fmt(x.avg)}</span></div>`, 8) || '<div class="sub">資料還不夠，至少需要 2～3 個月。</div>'}</div>
    <div class="sub">從最近 4 個月找出來的：標成「固定」的照細項合計，其他是每月金額差不多的。金額用中位數，某個月一次繳兩期也不會被放大。</div>
  </section>
  </div>
  ${tripReview()}`;
}

// ---------------------------------------------------------------- RECON
// 清單太長時只先顯示前幾筆，其餘收在「再看 N 筆」裡
function capList(items, render, n = 5) {
  if (items.length <= n + 2) return items.map(render).join('');
  return items.slice(0, n).map(render).join('') + `<details class="more"><summary>再看 ${items.length - n} 筆</summary>${items.slice(n).map(render).join('')}</details>`;
}
function viewRecon() {
  const m = S.month, r = S.res, st = monthState(m);
  const pend = r.bank.filter(b => b.type === 'Pending' && b.dup === 0 && b.date >= (S.config.bankStart || '2026-08-01')).sort((a, b) => b.date.localeCompare(a.date));
  const hist = r.bank.filter(b => b.type === 'Pending' && b.dup === 0 && b.date < (S.config.bankStart || '2026-08-01'));
  const rc = st.rc;
  const sug = rc.filter(x => x.status === '需人工確認');
  const appOnly = rc.filter(x => x.status === 'APP有卡無');
  const cardOnly = rc.filter(x => x.status === '卡有APP無');
  const matched = rc.filter(x => x.status === '成功配對').length;
  const ignored = rc.filter(x => x.status === '已忽略').length;
  const autoDone = ['手續費入帳', '點數折抵', '帳單期間外', '分期後續期', '待下期帳單'].map(k => [k, rc.filter(x => x.status === k)]).filter(([, v]) => v.length);
  const recv = r.receivables.filter(x => x.open > 0.5).sort((a, b) => a.date.localeCompare(b.date));
  const bexp = r.bank.filter(b => b.expMatch === '需人工確認' && b.date.slice(0, 7) === m);
  const appIss = r.issues.filter(i => ['APP資料異常', '未分類帳本', '設定錯誤', '未分類明細'].includes(i.type) && i.month === m);
  const bankRow = b => `<button type="button" class="row" data-act="editbank" data-key="${esc(b.key)}"><span><span class="t">${esc(b.desc)} ${esc(b.cp || b.note || '')}</span><span class="m"><span>${b.date}</span><span>${esc(b.account)}${b.acctNo ? '・' + esc(b.acctNo.slice(-4)) : ''}</span>${b.msg ? `<span>留言：${esc(b.msg)}</span>` : ''}</span></span><span class="a ${b.amount > 0 ? 'pos' : ''}">${sgn(b.amount)}</span></button>`;
  const side = (k, o, isCard) => o ? `<div class="side"><span class="k">${k}</span><span>${esc(isCard ? o.merchant : (o.desc || o.bill || ''))}</span><span class="sub num">${o.date}・${fmt(o.amount)}${isCard ? '' : '・' + esc(o.bill || '')}</span></div>` : `<div class="side"><span class="k">${k}</span><span class="sub">（沒有對應）</span></div>`;
  return `<h1 class="view">${mLabel(m)} 對帳</h1>
  ${auditSection(m)}
  ${einvSection(m)}
  <section class="panel"><header><h2>銀行待分類</h2><span class="pill ${pend.length ? 'bad' : 'ok'}">${pend.length ? pend.length + ' 筆，會擋月結' : '全部已分類'}</span></header>
    ${pend.length ? `<div class="list">${pend.map(bankRow).join('')}</div>` : '<div class="sub">銀行明細都已經有分類規則。</div>'}
    ${hist.length ? `<details><summary>BANK 啟用前的歷史待分類（${hist.length} 筆，不影響報表）</summary><div class="list">${hist.map(bankRow).join('')}</div></details>` : ''}
  </section>
  <section class="panel"><header><h2>信用卡對帳</h2><span class="sub">成功 ${matched} 筆${ignored ? `・已忽略 ${ignored}` : ''}</span></header>
    ${!st.card ? `<div class="callout">還沒有 ${mLabel(m)} 的玉山信用卡帳單。帳單寄來後到「匯入」選擇 xlsx 檔。</div>` : ''}
    ${autoDone.length ? `<details><summary>系統自動處理：${autoDone.map(([k, v]) => `${k} ${v.length}`).join('・')}</summary><div class="list">${autoDone.flatMap(([k, v]) => v.map(x => `<div class="row" style="cursor:default"><span><span class="t">${esc(x.card ? x.card.merchant : (x.app.desc || x.app.bill))}</span><span class="m"><span class="pill mute">${k}</span><span>${(x.card || x.app).date}</span></span></span><span class="a">${fmt((x.card || x.app).amount)}</span></div>`)).join('')}</div><div class="sub">手續費會自動算進生活消費（金融手續費）；點數折抵的消費淨額是 0；帳單期間外是不在任何一期帳單範圍內的 APP 紀錄；分期付款在第一期就以總額配對，之後各期不再重複算；待下期帳單是比最新一期帳單還晚的刷卡，等下個月帳單匯入後才會配對。</div></details>` : ''}
    ${sug.length ? `<div><div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap"><b>金額相同但有多個候選（${sug.length}）</b><button class="btn small primary" data-act="pairall">全部確認</button></div><div class="sub">系統依日期最接近先幫你配好，確認就好。</div>
      ${sug.map(x => `<div class="pair">${side('APP', x.app)}${side('信用卡', x.card, true)}<div class="acts"><button class="btn small primary" data-act="pairok" data-a="${esc(x.app.key)}" data-c="${esc(x.card.key)}">確認是同一筆</button><button class="btn small" data-act="pairpick" data-side="app" data-key="${esc(x.app.key)}">改配其他筆</button></div></div>`).join('')}</div>` : ''}
    ${appOnly.length ? `<div><b>APP 有、信用卡沒有（${appOnly.length}）</b><div class="sub">可能是金額記錯、記錯帳戶，或是上一期帳單的消費。</div>
      ${capList(appOnly, x => `<div class="pair one">${side('APP', x.app)}<div class="acts"><button class="btn small" data-act="pairpick" data-side="app" data-key="${esc(x.app.key)}">找對應的刷卡</button><button class="btn small" data-act="editrow" data-key="${esc(x.app.key)}">改帳戶</button></div></div>`)}</div>` : ''}
    ${cardOnly.length ? `<div><b>信用卡有、APP 沒有（${cardOnly.length}）</b><div class="sub">漏記的消費請到「明細」補記；手續費、折抵可直接忽略。</div>
      ${capList(cardOnly, x => `<div class="pair one">${side('信用卡', x.card, true)}<div class="acts"><button class="btn small" data-act="pairpick" data-side="card" data-key="${esc(x.card.key)}">找 APP 紀錄</button><button class="btn small" data-act="cardadd" data-key="${esc(x.card.key)}">補記</button><button class="btn small" data-act="ignore" data-key="${esc(x.card.key)}">忽略</button></div></div>`)}</div>` : ''}
    ${st.card && !sug.length && !appOnly.length && !cardOnly.length ? '<div class="sub">這個月的信用卡都對上了。</div>' : ''}
    ${(() => { const man = rc.filter(x => x.status === '成功配對' && ['人工確認', '多筆合併'].includes(x.how)); return man.length ? `<details><summary>你手動配對的（${man.length}），配錯可以取消</summary><div class="list">${man.map(x => { const o = S.ovr.find(v => v.kind === 'cardmatch' && v.cardKey === x.card.key); return `<div class="row" style="cursor:default"><span><span class="t">${esc(x.card.merchant)} ${fmt(x.card.amount)}</span><span class="m">${x.apps.map(a => esc(a.desc || a.bill) + ' ' + fmt(a.gross ?? a.amount)).join(' ＋ ')}${x.amountDiff ? `<span class="pill ${x.adjusted ? 'acc' : 'warn'}">差 ${sgn(x.amountDiff)}${x.adjusted ? ' 已補' : ''}</span>` : ''}</span></span>${o ? `<button class="btn small" data-act="unpair" data-id="${esc(o._id)}">取消配對</button>` : ''}</div>`; }).join('')}</div></details>` : ''; })()}
  </section>
  <section class="panel"><header><h2>代墊款未收回</h2><span class="pill ${recv.length ? 'warn' : 'ok'}">${recv.length ? '共 ' + fmt(recv.reduce((a, x) => a + x.open, 0)) : '沒有未收回'}</span></header>
    ${recv.length ? `${peopleList(E.peopleOwe(recv), '')}<details><summary>逐筆看（${recv.length} 筆）</summary><div class="list">${recv.map(x => `<button type="button" class="row" data-act="settle" data-key="${esc(x.key)}"><span><span class="t">${esc(x.desc || '')}${x.who ? '・' + esc(x.who) : ''}</span><span class="m"><span>${x.date}</span><span>總額 ${fmt(x.total)}・我負擔 ${fmt(x.share)}</span>${x.paid ? `<span>已收 ${fmt(x.paid)}</span>` : ''}</span></span><span class="a">${fmt(x.open)}</span></button>`).join('')}</div></details><div class="sub">點人名看他欠的每一筆、記錄還款，也可以把明細傳給對方。</div>`
      : '<div class="sub">在明細或補記時填「我負擔金額」，其餘會變成應收代墊款，不算你的消費。</div>'}
    ${historyBlock()}
  </section>
  ${bexp.length ? `<section class="panel"><header><h2>銀行支出待確認</h2><span class="pill warn">${bexp.length}</span></header><div class="sub">銀行有一筆支出，APP 有多筆同金額的紀錄，系統沒有自動補進總帳。若 APP 已記過就不用處理。</div><div class="list">${bexp.map(bankRow).join('')}</div></section>` : ''}
  ${appIss.length ? `<section class="panel"><header><h2>APP 資料檢查</h2><span class="pill warn">${appIss.length}</span></header><div class="list">${appIss.map(i => `<div class="row" style="cursor:default"><span><span class="t">${esc(i.type)}</span><span class="m">${esc(i.text)}${i.file ? '・' + esc(i.file) : ''}</span></span><span></span></div>`).join('')}</div></section>` : ''}`;
}

// ---------------------------------------------------------------- LIST
// 搜尋字：還在打的注音（ㄅ～ㄩ、聲調）先不算
const searchText = () => S.q.replace(/[ㄅ-ㄩˉˊˇˋ˙]+$/, '').trim().toLowerCase();
function renderListBody() { const b = $('#list-body'), c = $('#list-scope'); if (!b) return; b.innerHTML = listBody(); if (c) c.innerHTML = scopeChips(); S.html = null; }
const calOn = () => { try { return localStorage.getItem('fin.cal') !== '0'; } catch (e) { return true; } };
const isSpend = r => r.type === 'Expense' && r.life === 1 && r.include !== 0;
function viewList() {
  const m = S.month, on = calOn();
  const chips = [['all', '全部'], ['life', '生活消費'], ['income', '收入'], ['other', '轉帳・投資・負債']];
  const tag = S.filter.startsWith('cat:') ? S.filter.slice(4) : S.filter.startsWith('budget:') ? '預算：' + S.filter.slice(7) : '';
  return `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><h1 class="view">${mLabel(m)} 明細</h1><span style="display:flex;gap:8px"><button class="btn small" data-act="caltoggle" aria-pressed="${on}">${on ? '收起月曆' : '月曆'}</button><button class="btn small primary wide-only" data-act="addmanual">＋ 記一筆</button></span></div>
  ${on ? calendarPanel(m) : ''}
  <div class="toolbar"><input class="search" id="list-search" type="search" placeholder="搜尋描述、分類、品項、金額" value="${esc(S.q)}" aria-label="搜尋明細" enterkeyhint="search">
    <div class="chips" id="list-scope">${scopeChips()}</div>
    <div class="chips scrollx">${tag ? `<button class="chip" aria-pressed="true" data-act="filter" data-f="all">${esc(tag)} ✕</button>` : ''}${chips.map(([k, l]) => `<button class="chip" data-act="filter" data-f="${k}" aria-pressed="${S.filter === k}">${l}</button>`).join('')}</div></div>
  <section class="panel" id="list-body" style="padding-top:4px">${listBody()}</section>`;
}
// 有打搜尋字才出現：只找這個月，還是全部月份
function scopeChips() {
  if (!searchText()) return '';
  return [['month', `只看${+S.month.slice(5)}月`], ['all', '全部月份']].map(([k, l]) => `<button class="chip" data-act="scope" data-v="${k}" aria-pressed="${(S.scope || 'month') === k}">${l}</button>`).join('');
}
// 月曆：每天花多少，顏色越深花越多；沒有紀錄的日子點下去可以直接補記
function calendarPanel(m) {
  const by = {}, any = new Set(), today = todayISO(), dim = E.util.monthDays(m), first = new Date(+m.slice(0, 4), +m.slice(5) - 1, 1).getDay();
  for (const r of S.res.ledger) if (r.month === m && r.include !== 0 && ['APP', 'MANUAL', 'BANK'].includes(r.src)) { any.add(r.date); if (isSpend(r)) by[r.date] = (by[r.date] || 0) + r.amount; }
  const vals = Object.values(by).filter(v => v > 0).sort((x, y) => x - y), q = p => vals[Math.min(vals.length - 1, Math.floor(vals.length * p))] || 0, lv = v => (v <= 0 ? 0 : v <= q(.4) ? 1 : v <= q(.75) ? 2 : 3);
  const start = [...any].sort()[0]; let gaps = 0;
  const cells = Array.from({ length: dim }, (_, i) => {
    const d = `${m}-${String(i + 1).padStart(2, '0')}`, future = d > today, has = any.has(d), gap = !future && !has && start && d > start && d !== today; if (gap) gaps++;
    return `<button type="button" class="day l${has ? lv(by[d] || 0) : 0}${d === today ? ' now' : ''}${gap ? ' gap' : ''}" data-act="calday" data-d="${d}" data-has="${has ? 1 : ''}" ${future ? 'disabled' : ''} aria-label="${+d.slice(5, 7)} 月 ${i + 1} 日，${has ? `花了 ${fmt(by[d] || 0)}` : future ? '還沒到' : '沒有紀錄，點一下補記'}"><b>${i + 1}</b><span class="num">${has ? (by[d] ? short(by[d]) : '0') : gap ? '＋' : ''}</span></button>`;
  }).join('');
  return `<section class="panel cal"><div class="calgrid" aria-hidden="true">${[...'日一二三四五六'].map(w => `<i>${w}</i>`).join('')}</div><div class="calgrid">${'<span></span>'.repeat(first)}${cells}</div>
    <div class="sub">${gaps ? `有 ${gaps} 天沒有紀錄（標「＋」的），漏記的話點那天補上。` : '點日期跳到那天。'}</div></section>`;
}
const short = n => (Math.abs(n) >= 100000 ? Math.round(n / 10000) + '萬' : Math.abs(n) >= 10000 ? (n / 10000).toFixed(1) + '萬' : fmt(Math.round(n)));
function listBody() {
  const m = S.month, q = searchText(), all = !!q && S.scope === 'all', CAP = 300;
  let rows = all ? S.res.ledger.slice() : S.res.ledger.filter(r => r.month === m);
  const F = { all: () => true, life: r => r.type === 'Expense' && r.life === 1, income: r => r.type === 'Income', other: r => !(r.type === 'Expense' && r.life === 1) && r.type !== 'Income' };
  if (S.filter.startsWith('budget:')) { const b = (S.config.budgets || []).find(x => x.name === S.filter.slice(7)); rows = b ? rows.filter(r => E.budgetMatch(b, r)) : []; }
  else if (S.filter.startsWith('cat:')) { const c = S.filter.slice(4); rows = rows.filter(r => r.type === 'Expense' && r.life === 1 && (c === '未分類' ? !r.main : r.main === c)); }
  else rows = rows.filter(F[S.filter] || F.all);
  const byId = q ? new Map(S.manual.map(x => [x.id || x._id, x])) : null;
  const itemText = r => { const mm = r.src === 'MANUAL' && byId.get(r.manualId); return mm && mm.items ? mm.items.map(i => i[0] + ' ' + (i[3] || '')).join(' ') : ''; };
  const qNum = /^[\d,]+$/.test(q) ? q.replace(/,/g, '') : null; // 打 1,200 也找得到 1200
  if (q) rows = rows.filter(r => [r.desc, r.bill, r.main, r.sub, r.account, r.book, r.store, r.splitWith, String(r.amount), r.gross != null ? String(r.gross) : '', itemText(r)].join(' ').toLowerCase().includes(qNum || q));
  rows.sort((a, b) => b.date.localeCompare(a.date));
  const total = rows.reduce((t, r) => t + (isSpend(r) ? r.amount : 0), 0), income = rows.reduce((t, r) => t + (r.type === 'Income' && r.include !== 0 ? r.amount : 0), 0), n = rows.length;
  const groups = {}; for (const r of rows.slice(0, CAP)) (groups[r.date] ||= []).push(r);
  const wd = d => '日一二三四五六'[new Date(d + 'T00:00:00').getDay()];
  const withPhoto = new Set(S.manual.filter(x => photosOf(x).length).map(x => x.id || x._id));
  const tags = r => { const life = r.type === 'Expense' && r.life === 1; return [
    !r.main && life ? '<span class="pill warn">未分類</span>' : !life && r.type !== 'Income' ? `<span class="pill mute">${TYPE_ZH[r.type] || r.type}</span>` : '',
    r.src === 'BANK' ? '<span>銀行</span>' : r.src === 'APP' ? '<span>舊 APP</span>' : r.src === 'CARD' ? '<span>帳單</span>' : '', r.excluded ? `<span class="pill mute">${esc(r.excluded)}・不計入</span>` : '', r.store ? `<span>🏪 ${esc(r.store)}</span>` : '',
    r.src === 'MANUAL' && withPhoto.has(r.manualId) ? '<span title="有收據照片">📷</span>' : '', r.receipt === 'paper' ? '<span title="紙本發票，記得留著對獎">🧾 紙本</span>' : '', r.share != null ? `<span class="pill acc">代墊・總額 ${fmt(r.gross)}</span>` : '',
    r.src === 'PAYROLL' ? '<span>薪資扣款加回</span>' : '', r.provisional ? '<span class="pill mute" title="銀行明細匯入後，會換成明細裡的那筆">等銀行明細</span>' : '', r.edited ? '<span>已修改</span>' : ''].join(''); };
  const line = r => `<div class="swipe">${r.type === 'Expense' ? `<div class="swipe-acts"><button type="button" class="swipe-btn" data-act="copyrow" data-key="${esc(r.key)}" tabindex="-1">複製</button></div>` : ''}<button type="button" class="row ic swipe-fg" data-act="editrow" data-key="${esc(r.key)}"><span class="ico">${rowIcon(r)}</span><span><span class="t">${esc(r.desc || r.bill || r.main || '')}</span><span class="m">${r.main && r.type !== 'Income' ? `<span>${esc(r.main)}${r.sub ? '・' + esc(r.sub) : ''}</span>` : ''}<span>${esc(r.account || '')}</span>${tags(r)}</span></span><span class="a ${r.type === 'Income' ? 'pos' : ''}">${r.type === 'Income' ? '+' : ''}${fmt(r.amount)}</span></button></div>`;
  return `<div class="sub" style="padding-top:10px">${all ? '全部月份・' : ''}${n} 筆${total || !income ? `・生活消費 <span class="num">${fmt(total)}</span>` : ''}${income ? `・收入 <span class="num">${fmt(income)}</span>` : ''}</div>
  <div class="list">${Object.entries(groups).map(([d, rs]) => { const sum = rs.reduce((t, r) => t + (isSpend(r) ? r.amount : 0), 0); return `<div class="dayhead" id="day-${d}"><span>${dayName(d)}（${wd(d)}）</span><span class="num">${sum ? fmt(sum) : ''}</span></div>${rs.map(line).join('')}`; }).join('') || `<div class="empty sub">沒有符合的紀錄。${q && !all ? '<button class="btn small" data-act="scope" data-v="all">找全部月份</button>' : ''}</div>`}</div>
  ${n > CAP ? `<div class="sub" style="padding-top:8px">只列最近 ${CAP} 筆，多打幾個字可以縮小範圍。</div>` : ''}
  <div class="sub" style="padding-top:8px">往左滑一筆可以「複製」成今天的；月曆左右滑換月份，其他地方左右滑換分頁。</div>`;
}

// ---------------------------------------------------------------- ASSETS
const NW_FIELDS = [
  ['h', '現金與存款'], ['兆豐', '兆豐（薪轉＋數位帳戶）'], ['玉山', '玉山存款'], ['現金', '現金'], ['還款專戶-將來', '還款專戶（將來）'], ['緊急預備金', '緊急預備金／定存'], ['應收代墊款', '應收代墊款（朋友還沒還）'],
  ['h', '投資（月底市值）'], ['長期投資', '長期投資'], ['波段投資', '波段投資'],
  ['h', '負債（填正數，自動算成負值）'], ['信貸', '信貸剩餘本金'], ['信用卡未繳', '信用卡未繳'], ['0%分期', '0% 分期未到期'],
];
const LIAB = ['信貸', '信用卡未繳', '0%分期'];
function nwTotals(n) {
  let assets = 0, liab = 0;
  for (const [k] of NW_FIELDS) { if (k === 'h' || n[k] == null || n[k] === '') continue; const v = +n[k]; if (LIAB.includes(k)) liab += Math.abs(v); else assets += v; }
  return { assets, liab, net: assets - liab };
}
// 收回的日期：有對到銀行或 APP 那筆就用那天，其他用記錄的那天
const settleDate = st => { const hit = S.res.bank.find(b => b.key === st.txKey) || S.res.app.find(x => x.key === st.txKey); return hit ? hit.date : E.util.localDate(st.createdAt) || '0000'; };
function nwSuggest(m) {
  const bal = E.balances(S.raw, m), inv = E.latestInvest(S.raw), stmt = E.cardStatement(S.raw, m);
  const debts = (S.config.debts || []).map(d => ({ d, s: E.debtStatus(d, m) }));
  const sum = t => debts.filter(x => x.d.type === t).reduce((a, x) => a + x.s.balance, 0);
  const lt = inv ? inv.holdings.filter(h => h.account === '長期').reduce((a, h) => a + h.mvTwd, 0) : null;
  const sw = inv ? inv.holdings.filter(h => h.account !== '長期').reduce((a, h) => a + h.mvTwd, 0) + inv.external.reduce((a, h) => a + h.mvTwd, 0) : null;
  return {
    兆豐: bal['兆豐'] ? bal['兆豐'].total : null, 玉山: bal['玉山'] ? bal['玉山'].total : null, 長期投資: lt == null ? null : Math.round(lt), 波段投資: sw == null ? null : Math.round(sw),
    信貸: sum('信貸') || null, '0%分期': sum('0%分期') || null, 信用卡未繳: stmt ? stmt.statementTotal : null,
    應收代墊款: Math.round(S.res.receivables.filter(x => x.date <= m + '-31').reduce((a, x) => a + x.amount - x.settlements.filter(st => settleDate(st) <= m + '-31').reduce((t, st) => t + (+st.amount || 0), 0), 0)) || null,
    _hint: { 兆豐: bal['兆豐'] ? bal['兆豐'].parts.map(p => `…${p.acctNo.slice(-4)} ${fmt(p.bal)}（${p.date}）`).join('＋') : '', 玉山: bal['玉山'] ? `最後餘額 ${bal['玉山'].parts[0].date}` : '',
      長期投資: inv ? `${esc(String(inv.file).replace(/（.*$/, ''))} ${String(inv.asOf || '').slice(0, 10)} 市值` : '', 波段投資: inv ? `含 Binance ${fmt(inv.external.reduce((a, h) => a + h.mvTwd, 0))}；券商交割現金在兆豐數位帳戶，不重複計` : '',
      信貸: '依利率與已繳期數推算', 應收代墊款: '依明細裡填的代墊金額扣掉已收回', '0%分期': '依分期表推算', 信用卡未繳: stmt ? `${stmt.file} 本期應繳` : '' },
  };
}
function viewAssets() {
  const m = S.month, n = S.nw[m] || {}, sug = nwSuggest(m);
  // 這個月還沒填快照：上面的總數改看最近一次的，不要顯示成 0
  const last = S.nw[m] ? null : Object.keys(S.nw).filter(k => k < m).sort().pop() || null, t = nwTotals(S.nw[m] || (last && S.nw[last]) || {});
  const none = !S.nw[m] && !last, when = S.nw[m] ? '' : last ? `${+last.slice(5)}月底` : '尚未填寫';
  const inv = E.latestInvest(S.raw);
  const debts = S.config.debts || [];
  const hist = Object.values(S.nw).filter(x => x._id <= m).sort((a, b) => a._id.localeCompare(b._id));
  const em = E.emergencyMonths(S.res.ledger, S.nw, S.nw[m] ? m : last || m, S.config.debts || [], todayISO());
  const cc = E.cashCheck(S.res, S.nw, m, '現金', E.tripList(S.config));
  // 該填快照了（過完的月份還沒填，或這個月剩最後三天）就放最前面，平常放後面
  const today = todayISO(), due = !S.nw[m] && (m < today.slice(0, 7) || +today.slice(8) > E.util.monthDays(m) - 3);
  const pSnap = `<section class="panel"><header><h2>月底快照</h2>${due || S.nw[m] ? '' : '<span class="sub">月底最後幾天再填</span>'}<button class="btn small" data-act="nwfill">帶入建議值</button></header>
    <form class="nwgrid" id="nwform">
      ${NW_FIELDS.map(([k, l]) => k === 'h' ? `<div class="h">${l}</div>` : `<label for="nw-${k}">${l}</label><input id="nw-${k}" name="${k}" inputmode="numeric" value="${n[k] == null ? '' : LIAB.includes(k) ? Math.abs(n[k]) : n[k]}" placeholder="${sug[k] == null ? '' : fmt(sug[k])}">${sug._hint[k] ? `<div class="hint">建議 ${sug[k] == null ? '—' : fmt(sug[k])}：${esc(sug._hint[k])}</div>` : ''}`).join('')}
      <label for="nw-status">狀態</label><select id="nw-status" name="status" style="border:1px solid var(--rule-2);background:var(--paper);border-radius:8px;padding:7px 9px"><option ${n.status !== '已確認' ? 'selected' : ''}>暫估</option><option ${n.status === '已確認' ? 'selected' : ''}>已確認</option></select>
    </form>
    <div class="sheet-acts" style="display:flex;gap:10px;justify-content:flex-end;align-items:center"><span class="pill warn" id="nw-unsaved" hidden>有改動還沒儲存</span><button class="btn primary" data-act="nwsave">儲存 ${mLabel(m)} 快照</button></div>
  </section>`;
  const pCash = `<section class="panel"><header><h2>錢包盤點</h2>${cc.ready ? `<span class="pill ${Math.abs(cc.gap) < 300 ? 'ok' : 'warn'}">${Math.abs(cc.gap) < 300 ? '對得上' : '差 ' + fmt(cc.gap)}</span>` : ''}</header>
    <div class="nwgrid" style="grid-template-columns:1fr auto">
      <span>上月底錢包現金</span><span class="num">${cc.opening == null ? '未填' : fmt(cc.opening)}</span>
      <span>＋ 本月從銀行提領</span><span class="num">${fmt(cc.withdrawn)}</span>
      ${cc.cashIn ? `<span>＋ 朋友還的現金</span><span class="num">${fmt(cc.cashIn)}</span>` : ''}
      ${cc.cashOut ? `<span>− 用現金還旅伴</span><span class="num">${fmt(cc.cashOut)}</span>` : ''}
      ${cc.swaps.map(x => `<span>− 換成外幣（${esc(x.name)}）<button type="button" class="linkbtn" data-act="cashswap" data-id="${esc(x.id)}">取消</button></span><span class="num">${fmt(x.twd)}</span>`).join('')}
      <span>− 有記到的現金支出（${cc.rows} 筆）</span><span class="num">${fmt(cc.spent)}</span>
      <span>− 本月底錢包現金</span><span class="num">${cc.closing == null ? '未填' : fmt(cc.closing)}</span>
      <b>＝ 沒記到的現金</b><b class="num ${cc.ready && cc.gap > 300 ? 'negv' : ''}">${cc.ready ? fmt(cc.gap) : '—'}</b>
    </div>
    ${!cc.ready ? `<div class="sub">月底數一下錢包，把金額填在快照的「現金」欄並儲存。上個月底和這個月底都有填，就算得出這個月有多少現金沒記到。</div>`
      : cc.swapHint ? `<div class="sub">「${esc(cc.swapHint.name)}」帶的外幣現金大約是 ${fmt(cc.swapHint.twd)} 台幣。如果是拿錢包的現金去換的，扣掉就對了；那是換錢，不是花掉（旅行中花的會另外算）。</div><div style="display:flex;justify-content:flex-end"><button class="btn small" data-act="cashswap" data-id="${esc(cc.swapHint.id)}" data-m="${m}" data-amt="${cc.swapHint.twd}">是用現金換的</button></div>`
      : cc.gap > 300 ? `<div class="sub">可能是忘了記的小額消費。想不起來的話，可以把差額記成一筆「現金差額」算進消費。</div><div style="display:flex;justify-content:flex-end"><button class="btn small" data-act="cashgap" data-amt="${cc.gap}">把 ${fmt(cc.gap)} 記成現金差額</button></div>`
      : cc.gap < -300 ? '<div class="sub">錢包比預期多：可能有現金收入沒記，或有支出記重複／記錯帳戶。</div>' : '<div class="sub">現金收支對得上 👍</div>'}
  </section>`;
  const pDebt = `<section class="panel"><header><h2>分期與貸款</h2><button class="btn small" data-act="debtedit" data-i="-1">＋ 新增</button></header>
    ${(l => l.length ? `<div class="sub">進行中 ${l.length} 筆・每月付 <b class="num">${fmt(Math.round(l.reduce((a, s) => a + (s.payment || 0), 0)))}</b>・還欠 <b class="num">${fmt(Math.round(l.reduce((a, s) => a + s.balance, 0)))}</b></div>` : '')(debts.map(d => E.debtStatus(d, m)).filter(s => s.active))}
    ${(() => { const l = debts.map((d, i) => ({ d, i, s: E.debtStatus(d, m) })), row = ({ d, i, s }) => `<button type="button" class="row" data-act="debtedit" data-i="${i}"><span><span class="t">${esc(d.name)}</span><span class="m">${s.status === '進行中' ? '' : `<span class="pill mute">${s.status}</span>`}<span>${esc(d.type || '')}</span><span>月付 ${fmt(Math.round(s.payment || 0))}</span><span>${s.paid}/${d.n || '?'} 期</span>${s.end && s.status === '進行中' ? `<span>${esc(s.end.replace('-', '/'))} 結束</span>` : ''}</span></span><span class="a">${fmt(s.balance)}</span></button>`;
      const live = l.filter(x => x.s.status !== '已結清').sort((a, b) => b.s.balance - a.s.balance), done = l.filter(x => x.s.status === '已結清');
      return `<div class="list">${live.map(row).join('') || '<div class="sub">目前沒有進行中的分期或貸款。</div>'}</div>${done.length ? `<details class="more"><summary>已結清 ${done.length} 筆</summary><div class="list">${done.map(row).join('')}</div></details>` : ''}`; })()}
    ${(() => { const ci = (S.config.cardInstallments || []).map(x => ({ x, s: E.cardInstStatus(x, m) })).sort((a, b) => (b.s.active - a.s.active) || String(b.x.date).localeCompare(a.x.date)); if (!ci.length) return '';
      const due = ci.reduce((a, o) => a + (o.s.now ? o.s.now.total : 0), 0), bal = ci.reduce((a, o) => a + o.s.balance, 0), live = ci.filter(o => o.s.active), done = ci.filter(o => !o.s.active);
      const row = o => `<div class="row" style="cursor:default"><span><span class="t">${esc(o.x.desc)}</span><span class="m"><span>${esc(o.x.card || '')} ${o.x.n} 期・年利率 ${o.x.apr ?? 0}%</span><span>每期 ${fmt(o.s.perPeriod)}</span><span>${o.s.paid}/${o.x.n} 期</span>${o.s.end ? `<span>${+o.s.end.slice(5)}月帳單扣完</span>` : ''}${o.x.status && o.x.status !== '已核准' ? `<span class="pill warn">${esc(o.x.status)}</span>` : ''}</span></span><span class="a">${fmt(o.s.balance)}<br><span class="sub">原 ${fmt(o.x.amount)}</span></span></div>`;
      return `<h3 class="mini">信用卡分期</h3><div class="sub">${mLabel(m)}帳單合計 <b class="num">${fmt(due)}</b>・未扣本金 ${fmt(bal)}</div><div class="list">${live.map(row).join('')}</div>${done.length ? `<details class="more"><summary>已扣完 ${done.length} 筆</summary><div class="list">${done.map(row).join('')}</div></details>` : ''}
        <div class="sub">消費當月已全額算進花費，之後每期扣款不重複算；第 1 期算在消費隔月的帳單，實際以帳單為準。</div>`; })()}
  </section>`;
  const pInv = `<section class="panel"><header><h2>投資部位</h2>${stockLedgerLocal() ? '<button class="btn small" data-act="stocksync">從投資總帳同步</button>' : ''}</header>
    <div class="sub">${inv ? `來源：${esc(inv.file)}・行情 ${esc(String(inv.asOf || '').slice(0, 10))}${inv.syncedAt ? '・同步於 ' + esc(localTime(inv.syncedAt)) : ''}` : '尚未匯入'}${stockLedgerLocal() ? '' : '<br>這台裝置的瀏覽器沒有投資總帳資料；請在有用投資總帳（Stock Claude）的那台裝置打開家計帳簿，會自動同步。'}${stockBackupLine()}</div>
    ${inv ? (() => { const mv = [...inv.holdings, ...inv.external].reduce((a, h) => a + h.mvTwd, 0), un = inv.holdings.reduce((a, h) => a + h.mvTwd - h.costTwd, 0); return `<div class="kpis"><div class="kpi"><span class="lbl">市值合計</span><span class="val">${fmt(mv)}</span></div><div class="kpi"><span class="lbl">持股未實現損益</span><span class="val ${un < 0 ? 'negv' : 'pos'}">${sgn(un)}</span></div></div>`; })() : ''}
    ${inv ? `<div class="list">${inv.holdings.sort((a, b) => b.mvTwd - a.mvTwd).map(h => `<div class="row" style="cursor:default"><span><span class="t">${esc(h.ticker)} <span class="sub">${esc(h.account)}</span></span><span class="m">${fmt(h.qty, 4)} 股・成本 ${fmt(h.costTwd)}</span></span><span class="a">${fmt(h.mvTwd)}<br><span class="sub ${h.mvTwd - h.costTwd < 0 ? 'negv' : 'pos'}">${sgn(h.mvTwd - h.costTwd)}</span></span></div>`).join('')}
      ${inv.external.map(h => `<div class="row" style="cursor:default"><span><span class="t">${esc(h.ticker)} <span class="sub">${esc(h.venue || '')}</span></span><span class="m">${esc(String(h.asOf || '').slice(0, 10))}</span></span><span class="a">${fmt(h.mvTwd)}</span></div>`).join('')}</div>
      ${inv.brokerCashTwd != null ? `<div class="sub">交割戶餘額 ${fmt(inv.brokerCashTwd)}${inv.brokerCashAt ? '（' + esc(String(inv.brokerCashAt).slice(5, 10).replace('-', '/')) + '）' : ''}（已含在兆豐存款，不重複計）</div>` : ''}` : '<div class="sub">到「匯入」選擇投資總帳匯出的 JSON。</div>'}
  </section>`;
  const pTrend = hist.length > 1 ? `<section class="panel"><header><h2>Net Worth 走勢</h2></header>${netSvg(hist)}<div class="list">${[...hist].reverse().map((x, i, l) => { const v = nwTotals(x).net, p = l[i + 1] && nwTotals(l[i + 1]).net; return `<div class="row" style="cursor:default"><span>${mLabel(x._id)} <span class="sub">${esc(x.status || '')}</span></span><span class="a">${fmt(v)}${p != null ? `<br><span class="sub ${v - p < 0 ? 'negv' : 'pos'}">${sgn(v - p)}</span>` : ''}</span></div>`; }).join('')}</div></section>` : '';
  return `<h1 class="view">${mLabel(m)} 資產負債</h1>
  <div class="kpis">
    <div class="kpi"><span class="lbl">總資產</span><span class="val">${none ? '—' : fmt(t.assets)}</span><span class="note">${when}</span></div>
    <div class="kpi"><span class="lbl">總負債</span><span class="val negv">${none ? '—' : fmt(-t.liab)}</span><span class="note">${when}</span></div>
    <div class="kpi"><span class="lbl">Net Worth</span><span class="val ${t.net < 0 ? 'negv' : ''}">${none ? '—' : fmt(t.net)}</span><span class="note">${S.nw[m] ? esc(n.status || '暫估') : last ? `${when}・這個月還沒填` : when}</span></div>
    <div class="kpi"><span class="lbl">緊急預備金可撐</span><span class="val ${em.months != null && em.months < 3 ? 'negv' : ''}">${em.months == null ? '—' : em.months.toFixed(1) + ' 個月'}</span><span class="note">${em.need ? `(預備金 ${fmt(em.reserve)}＋還款專戶 ${fmt(em.loanReserve)}) ÷ 每月必要開銷 ${fmt(em.need)}（生活必要 ${fmt(em.avgEssential)}＋貸款分期 ${fmt(em.debt)}）${em.months != null && em.months < 3 ? '・建議至少 3～6 個月' : ''}` : '需要必要支出資料'}</span></div>
  </div>
  <div class="grid2">${(due ? [[pSnap, pCash], [pInv, pTrend, pDebt]] : [[pInv, pTrend], [pDebt, pSnap, pCash]]).map(c => `<div style="display:grid;gap:18px;align-content:start">${c.filter(Boolean).join('')}</div>`).join('')}</div>`;
}

// 淨資產走勢折線：標出 0 的位置，正負看得出來
function netSvg(hist) {
  const pts = hist.map(x => ({ m: x._id, v: nwTotals(x).net })), W = 340, H = 120, L = 6, R = 6, T = 16, B = 20;
  const lo = Math.min(0, ...pts.map(p => p.v)), hi = Math.max(0, ...pts.map(p => p.v)), span = hi - lo || 1;
  const x = i => L + (W - L - R) * (pts.length === 1 ? .5 : i / (pts.length - 1)), y = v => T + (H - T - B) * (1 - (v - lo) / span);
  const anchor = i => (i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle');
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="淨資產走勢，最近一次 ${fmt(pts[pts.length - 1].v)}"><line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" stroke="var(--rule-2)" stroke-dasharray="3 3"/><polyline points="${pts.map((p, i) => `${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>${pts.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="3.5" fill="var(--accent)" stroke="var(--sheet)" stroke-width="1.5"/>${pts.length <= 6 || i === 0 || i === pts.length - 1 ? `<text x="${x(i).toFixed(1)}" y="${(y(p.v) - 8).toFixed(1)}" text-anchor="${anchor(i)}" font-size="10" fill="var(--ink-2)" font-family="var(--f-num)">${wan(p.v)}</text>` : ''}${pts.length <= 12 || i % 3 === 0 ? `<text x="${x(i).toFixed(1)}" y="${H - 5}" text-anchor="${anchor(i)}" font-size="10" fill="var(--ink-3)">${+p.m.slice(5)}月</text>` : ''}`).join('')}</svg></div>`;
}
// ---------------------------------------------------------------- DATA / IMPORT
function viewData() {
  S.raw = S.raw || [];
  const by = {}; for (const f of S.raw) (by[f.kind] ||= []).push(f);
  const KZ = { app: '記帳 APP', bank: '銀行存款', card: '玉山信用卡', einvoice: '載具發票', invest: '投資 JSON' };
  const imp = S.import;
  const cp = S.ovr.filter(o => o.kind === 'cprule');
  return `<h1 class="view">匯入資料</h1>
  <section class="panel"><header><h2>月底匯入</h2><span class="sub">在電腦上操作</span></header>
    <div class="drop" id="drop">
      <b>選擇 D:\\Finance 資料夾</b>
      <span class="sub">會自動找出 APP_RAW、BANK_RAW、CARD_RAW、EINVOICE_RAW、INVEST_RAW 裡的檔案；沒變的檔案會略過。也可以只挑幾個檔案。</span>
      <div class="toolbar" style="justify-content:center"><label class="btn primary" for="pick-dir">選擇資料夾</label><label class="btn" for="pick-files">選擇檔案</label></div>
      <input id="pick-dir" type="file" webkitdirectory directory multiple hidden><input id="pick-files" type="file" multiple accept=".xlsx,.xls,.json,.csv" hidden>
    </div>
    ${imp ? importPanel(imp) : ''}
    <details><summary>檔名規則</summary><div class="sub" style="padding-top:6px;display:grid;gap:4px">
      <span>記帳 APP：<span class="mono">YYYY-MM_帳本.xlsx</span>（例：2026-10_餐飲.xlsx）</span>
      <span>兆豐：<span class="mono">YYYY-MM_兆豐.xlsx</span> 或 <span class="mono">YYYY-MM_兆豐_薪轉.xlsx</span></span>
      <span>玉山存款：<span class="mono">YYYY-MM_玉山.xlsx</span>，有密碼的檔案要先移除密碼</span>
      <span>玉山信用卡：<span class="mono">YYYY-MM_玉山unicard.xlsx</span>（月份＝帳單月份）</span>
      <span>載具發票：財政部電子發票平台「下載 CSV 檔」的檔案（檔名不限），同月份重新匯入會取代舊的</span>
      <span>投資：投資總帳匯出的 <span class="mono">stock-claude-YYYY-MM-DD.json</span>（舊版 stock-ledger-…json 也可），以最新一份為準</span>
    </div></details>
  </section>
  <section class="panel"><header><h2>已匯入的原始檔</h2><span class="sub">${S.raw.length} 檔</span></header>
    ${Object.entries(KZ).map(([k, l]) => by[k] ? `<details ${k === 'invest' ? 'open' : ''}><summary>${l}（${by[k].length}）</summary><div class="filelist">${by[k].sort((a, b) => b.file.localeCompare(a.file)).map(f => `<div class="f"><span>${esc(f.file)}${f.legacy ? ' <span class="pill mute">V2 舊 PDF</span>' : ''}</span><span class="sub num">${f.rows ? f.rows.length + ' 筆' : f.holdings ? f.holdings.length + ' 檔持股' : ''} <button class="linkbtn" style="color:var(--neg);margin-left:8px" data-act="delraw" data-id="${esc(f._id)}">刪除</button></span></div>`).join('')}</div></details>` : '').join('')}
  </section>
  <section class="panel"><header><h2>同步與備份</h2><span class="pill ${S.syncState === 'synced' ? 'ok' : S.syncState === 'error' ? 'bad' : 'warn'}">${STATUS_ZH[S.syncState] || '—'}</span></header>
    <div class="sub">資料 repo：<span class="mono">${esc((ghSettings() || {}).owner || '')}/${esc((ghSettings() || {}).repo || '')}</span>${S.syncDetail && S.syncState !== 'synced' ? '・' + esc(S.syncDetail) : ''}</div>
    <div class="toolbar"><button class="btn small" data-act="syncnow">立即同步</button><button class="btn small" data-act="backup">下載完整備份 JSON</button><label class="btn small" for="restore-file">從備份還原</label><input id="restore-file" type="file" accept=".json" hidden><button class="btn small danger" data-act="ghlogout">這台裝置登出</button></div>
    <div class="sub">家計帳簿 <span class="num">${esc(APP_VERSION || '—')}</span></div>
  </section>
  ${categoryPanel()}
  ${cp.length ? `<section class="panel"><header><h2>你新增的對手方規則</h2></header><div class="list">${cp.map(o => `<div class="row" style="cursor:default"><span><span class="t">${esc(o.name || o.cp)}</span><span class="m mono">${esc(o.cp)}・${TYPE_ZH[o.txType] || o.txType}</span></span><button class="linkbtn" style="color:var(--neg)" data-act="delovr" data-id="${esc(o._id)}">移除</button></div>`).join('')}</div></section>` : ''}`;
}
function categoryPanel() {
  const dm = S.config.detailMap || [];
  const mains = [...new Set([...E.MAIN_CATS, ...dm.map(d => d.main)])].filter(m => !['負債', '融資成本', '歷史調整', '收入', '轉帳', '投資', '投資收入'].includes(m));
  const subsOf = m => { const seen = new Map(); dm.forEach((d, i) => { if (d.main === m && d.sub && !seen.has(d.sub)) seen.set(d.sub, { ...d, i }); }); return [...seen.values()]; };
  return `<section class="panel"><header><h2>分類管理</h2><span class="sub">記帳時可選的細項</span></header>
    <div class="list">${mains.map(m => { const subs = subsOf(m); return `<details><summary>${esc(m)}（${subs.length}）</summary><div class="chips" style="padding:8px 0">${subs.map(d => `<span class="pill ${d.custom ? 'acc' : 'mute'}">${esc(d.sub)}<span class="sub">・${esc(d.essential || '—')}・${esc(d.fixed || '—')}</span>${d.custom ? `<button class="linkbtn" style="color:var(--neg);margin-left:4px" data-act="catdel" data-main="${esc(m)}" data-sub="${esc(d.sub)}" aria-label="刪除 ${esc(d.sub)}">✕</button>` : ''}</span>`).join('') || '<span class="sub">還沒有細項</span>'}</div></details>`; }).join('')}</div>
    <form class="form" id="catform"><div class="fields2"><div class="field"><label for="c-main">主分類</label><select id="c-main" name="main">${mains.map(m => `<option>${esc(m)}</option>`).join('')}</select></div><div class="field"><label for="c-sub">新的細項名稱</label><input id="c-sub" name="sub" placeholder="例如：寵物、咖啡"></div></div>
      <div class="fields2"><div class="field"><label for="c-ess">必要性</label><select id="c-ess" name="essential"><option>非必要</option><option>必要</option></select></div><div class="field"><label for="c-fix">固定／變動</label><select id="c-fix" name="fixed"><option>變動</option><option>固定</option></select></div></div></form>
    <div style="display:flex;justify-content:flex-end"><button class="btn small primary" data-act="catadd">新增細項</button></div>
    <div class="sub">灰色是從舊系統搬來的細項（舊資料還在用，不能刪）；綠色是你新增的。</div>
  </section>`;
}
function importPanel(imp) {
  const counts = imp.items.reduce((a, x) => (a[x.state] = (a[x.state] || 0) + 1, a), {});
  const todo = imp.items.filter(x => x.state === '新增' || x.state === '更新');
  const held = imp.items.filter(x => x.state === '不寫入' || x.state === '待確認');
  const pill = st => (st === '錯誤' || st === '不寫入' ? 'bad' : st === '待確認' ? 'warn' : st === '略過' ? 'mute' : 'acc');
  const nTxt = x => (x.n == null ? '' : '・' + (x.was != null && x.was !== x.n ? `${x.was} → ` : '') + x.n + ' 筆');
  return `<div class="panel" style="background:var(--paper)"><header><h2>${imp.busy ? '處理中…' : '檢查結果'}</h2><span class="sub">${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join('・')}</span></header>
    ${held.length ? `<div class="callout">有 ${held.length} 個檔案的解析結果看起來不對，這次先不寫入，帳簿裡原本的資料不會動。確認檔案沒問題再重新選一次；筆數變少但確定是對的，可以按「仍要寫入」。</div>` : ''}
    <div class="filelist">${imp.items.filter(x => x.state !== '未變更').map(x => `<div class="f"><span>${esc(x.name)}</span><span class="pill ${pill(x.state)}">${x.state}${nTxt(x)}</span>${x.err ? `<span class="e">${esc(x.err)}</span>` : ''}${x.state === '待確認' && !imp.busy ? `<button class="linkbtn" style="grid-column:1/-1;justify-self:end" data-act="impforce" data-id="${esc(x.id)}">仍要寫入</button>` : ''}</div>`).join('') || `<div class="sub">${imp.busy ? '正在讀檔…' : '所有檔案都和帳簿裡的一樣，不用更新。'}</div>`}</div>
    ${imp.busy && !imp.items.length ? '' : `<div class="toolbar" style="justify-content:flex-end"><button class="btn" data-act="impcancel">${todo.length ? '取消' : '關閉'}</button>${todo.length ? `<button class="btn primary" data-act="impgo" ${imp.busy ? 'disabled' : ''}>寫入 ${todo.length} 個檔案</button>` : ''}</div>`}</div>`;
}
async function handleFiles(list) {
  const files = [...list];
  S.import = { busy: true, items: [] }; render();
  const byId = new Map(S.raw.map(f => [f._id, f]));
  const items = [];
  for (const file of files) {
    const path = file.webkitRelativePath || file.name;
    const kind = E.detectKind(path);
    if (!kind) { if (/\.(xlsx?|json|pdf)$/i.test(file.name) && !/^~\$/.test(file.name)) items.push({ name: file.name, state: '略過', err: /\.pdf$/i.test(file.name) ? 'PDF 帳單已改用 xlsx，舊 PDF 資料已搬進帳簿' : '不在 APP_RAW / BANK_RAW / CARD_RAW / INVEST_RAW / EINVOICE_RAW 資料夾裡，或檔名不符規則' }); continue; }
    try {
      let doc;
      if (kind === 'invest') doc = E.parseInvestAny(file.name, JSON.parse(await file.text()));
      else if (kind === 'einvoice') { const buf = await file.arrayBuffer(); let text; try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (_) { text = new TextDecoder('big5').decode(buf); } doc = E.parseEinvoiceCSV(file.name, text); }
      else {
        const sheets = await E.readXlsx(await file.arrayBuffer());
        if (kind === 'app') doc = E.parseApp(file.name, (sheets.find(s => s[0] === 'Sheet1') || sheets[0])[1]);
        else if (kind === 'bank-mega') doc = E.parseBankMega(file.name, sheets);
        else if (kind === 'bank-esun') doc = E.parseBankEsun(file.name, sheets);
        else if (kind === 'card-esun') doc = E.parseCardEsun(file.name, sheets);
      }
      const id = E.fileDocId(doc.kind, doc.kind === 'einvoice' ? doc.file : file.name);
      const body = JSON.stringify(doc.rows || doc.holdings || doc);
      doc.hash = E.util.hash(body) + body.length.toString(36);
      const old = byId.get(id);
      let state = !old ? '新增' : old.hash === doc.hash ? '未變更' : '更新';
      const chk = E.importCheck(doc, old);
      if (state !== '未變更' && chk.block) state = '不寫入';
      else if (state !== '未變更' && chk.confirm) state = '待確認';
      const notes = [...new Set([...(doc.problems || []), ...chk.reasons])];
      items.push({ name: file.name, id, doc, state, n: doc.rows || doc.holdings ? chk.n : null, was: chk.was, err: notes.length ? notes.join('；') : null });
    } catch (e) {
      items.push({ name: file.name, state: '錯誤', err: e.message });
    }
  }
  items.sort((a, b) => a.name.localeCompare(b.name));
  S.import = { busy: false, items }; render();
}
async function runImport() {
  const byId = new Map(S.raw.map(f => [f._id, f]));
  // 寫入前再檢查一次：解析失敗的一律不寫；筆數大減的只有按過「仍要寫入」才寫
  const todo = S.import.items.filter(x => (x.state === '新增' || x.state === '更新') && (c => !c.block && (!c.confirm || x.forced))(E.importCheck(x.doc, byId.get(x.id))));
  const held = S.import.items.filter(x => ['新增', '更新', '不寫入', '待確認'].includes(x.state)).length - todo.length;
  S.import.busy = true; render();
  const now = new Date().toISOString();
  const results = await Promise.all(todo.map(x => { x.doc.importedAt = now; return S.db.doc('raw/' + x.id).set(x.doc).then(() => true, () => false); }));
  const ok = results.filter(Boolean).length, wait = todo.length - ok;
  S.import = null; toast((ok ? `已寫入 ${ok} 個檔案` : '') + (wait ? `${ok ? '，' : ''}${wait} 個還沒傳上去，先不要關掉這一頁，連上網路會自動補傳` : '') + (held ? `${ok || wait ? '，' : ''}${held} 個解析有問題沒有寫入` : '')); render();
}

async function restoreBackup(file) {
  let data; try { data = JSON.parse(await file.text()); } catch (e) { toast('不是有效的 JSON'); return; }
  const docs = data && data.docs; if (!docs || typeof docs !== 'object') { toast('這不是家計帳簿的備份檔'); return; }
  const paths = Object.keys(docs).filter(p => /^(raw|config|ovr|manual|nw)\/[^/]+$/.test(p) && (!p.startsWith('manual/') || window.GitStore.validManual(docs[p])));
  if (!paths.length) { toast('備份裡沒有資料'); return; }
  const n = k => paths.filter(p => p.startsWith(k + '/')).length, at = new Date(data.exportedAt || NaN);
  const diff = paths.filter(p => { const s = S.db.docs.get(p); return s && JSON.stringify(s) !== JSON.stringify(docs[p]); }).length, add = paths.filter(p => !S.db.docs.has(p)).length;
  S.restore = { docs, paths };
  openSheet(`<h3>從備份還原</h3><div class="facts"><span><b>${isNaN(at) ? '沒有寫備份時間' : esc(at.toLocaleString('sv-SE').slice(0, 16)) + ' 的備份'}</b></span><span>手動記的帳 ${n('manual')} 筆・分類和配對 ${n('ovr')} 筆・原始檔 ${n('raw')} 個・快照 ${n('nw')} 個月</span></div>
    <div class="callout">會把 <b>${diff}</b> 筆改回備份當時的樣子、補上 <b>${add}</b> 筆現在沒有的。備份之後才新增的帳會保留，不會刪掉。${diff + add ? '' : '內容和現在一樣，不用還原。'}</div>
    <div class="acts"><button class="btn" data-act="closesheet">取消</button><button class="btn primary" data-act="restorego" ${diff + add ? '' : 'disabled'}>還原</button></div>`);
}
async function runRestore() {
  const r = S.restore; if (!r) return; S.restore = null; closeSheet();
  toast(`還原 ${r.paths.length} 筆資料中…`);
  try { await Promise.all(r.paths.map(p => S.db.doc(p).set(r.docs[p]))); toast(`已還原 ${r.paths.length} 筆資料`); } catch (e) { toast('還原的資料先留在這台裝置，還沒傳上去：' + e.message); }
}

// ---------------------------------------------------------------- SHEETS (edit dialogs)
// 電腦上直接把游標放進第一格；手機不要，不然一打開設定鍵盤就跳出來蓋住半個畫面
const hasMouse = () => !!(window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches);
// again：這種清單視窗怎麼重開。從它點進別的視窗，關掉或存好後會回到它，捲到原本的位置
let sheetAgain = null; const sheetStack = [];
function openSheet(html, again) {
  if (sheetAgain) sheetStack.push({ again: sheetAgain, y: ($('#sheet-root .sheet') || {}).scrollTop || 0 });
  sheetAgain = again || null;
  $('#sheet-root').innerHTML = `<div class="scrim" data-act="closesheet"><div class="sheet" role="dialog" aria-modal="true" tabindex="-1">${html}</div></div>`;
  const f = (hasMouse() && $('#sheet-root .sheet input, #sheet-root .sheet select')) || $('#sheet-root .sheet'); if (f) f.focus({ preventScroll: true });
  sheetState();
}
// 開著視窗時：背景不跟著捲；Android 返回鍵（手勢）和 Esc 關掉最上面那層，而不是離開 App
let watcher = null;
const topLayer = () => document.querySelector('.photoview') || $('#sheet-root .sheet');
function sheetState() {
  TAP.swap = Date.now(); const on = !!topLayer(); document.documentElement.classList.toggle('sheet-open', on);
  if (!on) { if (watcher) { watcher.destroy(); watcher = null; } return; }
  if (watcher || !('CloseWatcher' in window)) return;
  try { watcher = new CloseWatcher(); watcher.onclose = () => { watcher = null; closeTop(); sheetState(); }; } catch (e) { watcher = null; }
}
function closeTop() { const pv = document.querySelector('.photoview'); if (pv) { pv.remove(); sheetState(); } else askClose(); }
// 手機鍵盤打開時：分頁列和「＋」先收起來，視窗用滿剩下的高度
{
  let full = window.innerHeight, w = window.innerWidth; const vv = window.visualViewport;
  const fit = () => {
    if (window.innerWidth !== w) { w = window.innerWidth; full = 0; } full = Math.max(full, window.innerHeight);
    const gap = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0, a = document.activeElement; // iPhone 的鍵盤不會縮小頁面，要自己讓出高度
    document.documentElement.style.setProperty('--kb', gap > 80 ? gap + 'px' : '0px');
    document.documentElement.classList.toggle('kb', !!a && a.matches && a.matches('input, select, textarea') && (gap > 80 || window.innerHeight < full * 0.78));
  };
  window.addEventListener('resize', fit); if (vv) vv.addEventListener('resize', fit); document.addEventListener('focusout', () => setTimeout(fit, 0));
}
function closeSheet() {
  if ($('#qform')) { clearDraft(); shared = { list: [], n: 0 }; }
  $('#sheet-root').innerHTML = ''; S.closeAsk = 0; sheetAgain = null;
  if (sheetStack.length) freshen();
  while (sheetStack.length && !$('#sheet-root .sheet')) { const up = sheetStack.pop(); up.again(); const el = $('#sheet-root .sheet'); if (el) el.scrollTop = up.y; } // 上一層已經沒東西可列（例如都結清了）就再往上
  sheetState(); if (S.reloadWait) reloadSoon();
}
// 清單視窗開著時資料變了（例如按「復原」）：重新算、重新開，捲在原本的位置
function reopen() { const f = sheetAgain; if (!f) return; const y = ($('#sheet-root .sheet') || {}).scrollTop || 0; freshen(); sheetAgain = null; f(); const el = $('#sheet-root .sheet'); if (el) el.scrollTop = y; }
function closeAll() { sheetStack.length = 0; closeSheet(); }
const sheetDirty = () => [...document.querySelectorAll('#sheet-root input, #sheet-root select, #sheet-root textarea')].some(isChanged) || !!($('#qform') && Q.photo);
// 點到視窗外面、按 Esc：有打東西的話先問一次，再點一次才關
function askClose(outside) { // 點外面＝全部關掉；返回鍵＝回上一層
  if (!$('#sheet-root .sheet')) return;
  if (sheetDirty() && Date.now() - (S.closeAsk || 0) > 5000) { S.closeAsk = Date.now(); toast('還沒儲存。要放棄的話，再點一次外面'); return; }
  if (outside) closeAll(); else closeSheet();
}
document.addEventListener('pointerdown', e => { S.downOn = e.target; }, true);
const opt = (vals, cur) => vals.map(v => Array.isArray(v) ? `<option value="${esc(v[0])}" ${v[0] === cur ? 'selected' : ''}>${esc(v[1])}</option>` : `<option ${v === cur ? 'selected' : ''}>${esc(v)}</option>`).join('');
function mainOptions() {
  const s = new Set(E.MAIN_CATS); for (const d of S.config.detailMap || []) s.add(d.main); ['負債', '融資成本', '歷史調整', '收入', '轉帳', '投資', '投資收入'].forEach(x => s.add(x)); return [...s];
}
function subOptions(main) { return [...new Set((S.config.detailMap || []).filter(d => d.main === main).map(d => d.sub))]; }
function accountOptions(cur) {
  const n = new Map(); for (const a of S.res.app) if (a.account && a.src === 'APP') n.set(a.account, (n.get(a.account) || 0) + 1);
  const list = [...n.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  for (const x of [S.config.cardAccount || '玉山 unicard', '現金', ...(S.config.payrollAccounts || ['薪資扣款'])]) if (!list.includes(x)) list.push(x);
  if (cur && !list.includes(cur)) list.unshift(cur);
  return list;
}
function accountField(id, name, cur, label) {
  return `<div class="field"><label for="${id}">${label}</label><select id="${id}" name="${name}" data-other="${id}-other">${accountOptions(cur).map(a => `<option ${a === cur ? 'selected' : ''}>${esc(a)}</option>`).join('')}<option value="__other">其他（自己輸入）…</option></select><input id="${id}-other" name="${name}Other" placeholder="輸入帳戶名稱" hidden></div>`;
}
const TX = [['Expense', '支出'], ['Income', '收入'], ['Transfer', '轉帳（自己的錢換位置）'], ['Investment', '投資'], ['Debt', '負債（借款／還本金）'], ['Adjustment', '調整']];

function sheetEditRow(key) {
  const r = S.res.ledger.find(x => x.key === key) || S.res.app.find(x => x.key === key);
  if (!r) return;
  if (r.src === 'BANK' && r.type !== 'Expense') return sheetEditBank(key);
  if (['PAYROLL', 'CARD'].includes(r.src)) { toast(r.src === 'PAYROLL' ? '這筆是薪資扣款自動加回的收入，改原本那筆支出就好' : '這筆是信用卡帳單自動入帳的'); return; }
  const o = S.ovr.find(x => x.kind === 'app' && x.key === key);
  const isManual = r.src === 'MANUAL', man = isManual ? manualById(r.manualId) : null, fx = man && man.fx && man.fx.cur && man.fx.cur !== 'TWD' ? man.fx : null;
  S.edit = { key, row: r, doc: man };
  openSheet(`<h3>${isManual ? '編輯手動紀錄' : '修改分類'}</h3>
    <div class="facts"><span><b>${esc(r.desc || r.bill || '')}</b></span><span class="num">${r.date}・${fmt(r.gross ?? r.amount)}${r.share != null ? `（我負擔 ${fmt(r.share)}）` : ''}${r.paidBy ? `（${esc(r.paidBy)} 先付，這是我那份）` : ''}・${esc(r.account || '')}</span><span class="sub">來源：${r.src === 'APP' ? 'APP ' + esc(r.file) + '・帳單「' + esc(r.bill || '') + '」' : r.src === 'BANK' ? '銀行明細（APP 沒有記的支出）' : '手動新增'}</span></div>
    <form class="form" id="rowform">
      ${isManual ? `<div class="fields2"><div class="field"><label for="f-date">日期</label><input id="f-date" name="date" type="date" value="${r.date}"></div><div class="field"><label for="f-amt">總金額${fx ? '（台幣）' : ''}</label><input id="f-amt" name="amount" inputmode="decimal" value="${r.gross ?? r.amount}"></div></div>${fx ? `<div class="field"><label for="f-fx">外幣金額（${esc(fx.cur)}・匯率 ${esc(fx.rate)}）</label><input id="f-fx" name="fxAmt" inputmode="decimal" value="${esc(fx.amt)}"><div class="sub">當初金額打錯就改這裡，台幣會自動換算。</div></div>` : ''}<div class="field"><label for="f-desc">描述</label><input id="f-desc" name="desc" value="${esc(r.desc || '')}"></div>${accountField('f-acct', 'account', r.account || '', '付款帳戶')}${receiptField('f-rcpt', r.receipt)}` : ''}
      ${!isManual && r.src === 'APP' ? accountField('f-acct', 'account', r.account || '', '付款帳戶') : ''}
      ${isManual ? manualPhotoBlock(manualById(r.manualId)) : ''}
      ${isManual && r.type === 'Expense' ? itemsEditor(manualById(r.manualId), r) : ''}
      ${E.tripList(S.config).length && ['APP', 'MANUAL'].includes(r.src) && r.type === 'Expense' ? `<div class="fields2"><div class="field"><label for="f-trip">算進旅行</label><select id="f-trip" name="trip">${opt([['', '（不算）'], ...E.tripList(S.config).slice().reverse().map(x => [x.id, `✈️ ${x.name || '旅行'}（${x.start.slice(0, 7).replace('-', '/')}）`])], r.trip || '')}</select></div><div class="field"><label for="f-tcat">旅行類別</label><select id="f-tcat" name="tripCat">${opt([['', '—'], ...E.TRIP_CATS.map(c => [c, c])], r.tripCat || '')}</select></div></div>` : ''}
      ${isManual && (r.paidBy || (r.type === 'Expense' && r.trip)) ? `<div class="field"><label for="f-paidby">誰先付的</label><input id="f-paidby" name="paidBy" list="wholist" value="${esc(r.paidBy || '')}" placeholder="我自己付的就留空" autocomplete="off"><div class="sub">填旅伴名字＝對方先付的：金額只填你那份，算成你欠對方（下面的代墊對象就不用填）。</div></div>` : ''}
      <div class="fields2"><div class="field"><label for="f-type">交易類型</label><select id="f-type" name="txType" ${r.src === 'BANK' ? 'disabled' : ''}>${opt(TX, r.type)}</select></div>
      <div class="field"><label for="f-life">算生活消費</label><select id="f-life" name="life">${opt([['1', '是'], ['0', '否']], String(r.life))}</select></div></div>
      <div class="fields2"><div class="field"><label for="f-main">主分類</label><select id="f-main" name="main"><option value="">（未分類）</option>${opt(mainOptions(), r.main || '')}</select></div>
      <div class="field"><label for="f-sub">次分類</label><input id="f-sub" name="sub" list="sublist" value="${esc(r.sub || '')}"><datalist id="sublist">${subOptions(r.main).map(s => `<option value="${esc(s)}">`).join('')}</datalist></div></div>
      <div class="fields2"><div class="field"><label for="f-share">我負擔金額${r.fx ? '（台幣）' : '（代墊時填）'}</label><input id="f-share" name="myShare" inputmode="decimal" value="${r.share ?? ''}" placeholder="全部是我的就留空"></div></div>
      ${whoEditor('f-who', rowPeople(r))}${r.fx ? (r.fx.cur === 'VND' ? '<div class="sub" style="margin-top:-6px">金額前面加 ₫ 就會用這筆的匯率換成台幣，例如 ₫450000。</div>' : '<div class="sub" style="margin-top:-6px">金額前面加 ¥ 就會用這筆的匯率換成台幣，例如 ¥4500。</div>') : ''}
      <div class="chips" ${isManual ? 'data-gross-from="f-amt"' : `data-gross="${r.gross ?? r.amount}"`}>${[['1/2', .5], ['1/3', 1 / 3], ['1/4', .25], ['2/4', .5], ['2/3', 2 / 3]].map(([l, f]) => `<button type="button" class="chip" data-act="sharefrac" data-f="${f}">我出 ${l}</button>`).join('')}${(x => (x && E.tripMates(x).length && !r.paidBy ? `<button type="button" class="chip" data-act="evenall" data-id="${esc(x.id)}">大家平分（${E.tripSize(x)} 人）</button>` : ''))(r.trip && E.tripById(S.config, r.trip))}</div>
      <div class="fields2"><div class="field"><label for="f-ess">必要性</label><select id="f-ess" name="essential">${opt([['', '—'], ['必要', '必要'], ['非必要', '非必要']], r.essential || '')}</select></div>
      <div class="field"><label for="f-fix">固定／變動</label><select id="f-fix" name="fixed">${opt([['', '—'], ['固定', '固定'], ['變動', '變動']], r.fixed || '')}</select></div></div>
    </form>
    ${r.src === 'APP' && r.excluded ? `<div class="callout">這筆已標記為「${esc(r.excluded)}」，不計入收支和預算。</div>` : ''}
    <div class="acts">${r.type === 'Expense' ? `<button class="btn" data-act="copyrow" data-key="${esc(key)}">複製成今天</button>` : ''}${r.src === 'APP' ? `<button class="btn" data-act="toggledup" data-key="${esc(key)}">${r.excluded ? '取消重複標記' : '標記為重複'}</button>` : ''}${isManual ? `<button class="btn danger" data-act="delmanual" data-id="${esc(r.manualId)}">刪除</button>` : o ? `<button class="btn" data-act="resetrow" data-id="${esc(o._id)}">還原成規則分類</button>` : ''}<button class="btn" data-act="closesheet">取消</button><button class="btn primary" data-act="saverow" data-key="${esc(key)}">儲存</button></div>`);
  if (isManual) bindManualPhoto(r.manualId);
  if (isManual) bindItems();
  if (isManual) bindAmount(fx);
  $('#f-main').addEventListener('change', e => { $('#sublist').innerHTML = subOptions(e.target.value).map(s => `<option value="${esc(s)}">`).join(''); const d = (S.config.detailMap || []).find(x => x.main === e.target.value); if (d && !$('#f-ess').value) $('#f-ess').value = d.essential || ''; });
}
// 改外幣金額 → 台幣跟著換算；改金額 → 品項合計、按品項分攤用新的總額算
function bindAmount(fx) {
  const amt = $('#f-amt'), f = $('#f-fx'), sync = () => {
    const box = $('#f-items'); if (!box) return; const twd = E.calcAmount(amt.value) || 0;
    box.dataset.gross = twd; box.dataset.total = f ? E.fxAmount(f.value, fx.cur) || 0 : twd; renderItemsSum();
  };
  if (f) f.addEventListener('input', () => { const v = E.fxAmount(f.value, fx.cur); if (v > 0) amt.value = Math.round(v * (+fx.rate || 0)); sync(); });
  amt.addEventListener('input', sync);
}
function receiptField(id, cur) {
  return `<div class="field"><label for="${id}">發票</label><select id="${id}" name="receipt">${opt([['', '（沒標）'], ...E.RECEIPTS.map(k => [k, RECEIPT_ZH[k] + '・' + RECEIPT_TIP[k]])], cur || '')}</select></div>`;
}
// ---------------------------------------------------------------- 品項清單（manual.items = [[品名, 數量, 單價, 歸屬人?], ...]，外幣帳用外幣）
const ME = '我';
function itemRow(it = []) {
  const [name = '', qty = 1, price = '', who = ''] = it;
  return `<div class="itemrow"><input class="it-n" value="${esc(name)}" placeholder="品名" aria-label="品名"><input class="it-q num" inputmode="decimal" value="${qty ?? 1}" aria-label="數量"><input class="it-p num" inputmode="decimal" value="${price === '' ? '' : price}" placeholder="單價" aria-label="單價"><input class="it-w" list="itemwho" value="${esc(who || '')}" placeholder="${ME}" aria-label="歸屬人"><button type="button" class="whodel" data-act="itemdel" aria-label="刪除這個品項">×</button></div>`;
}
function itemsEditor(m, r) {
  if (!m) return '';
  const cur = m.fx && m.fx.cur && m.fx.cur !== 'TWD' ? m.fx.cur : null;
  const names = [...new Set([ME, ...rowPeople(r).map(p => p.who), ...E.whoNames(S.res ? S.res.receivables : []).slice(0, 8)].filter(Boolean))];
  const items = m.items || [];
  return `<div class="field"><label>品項${cur ? `（金額用 ${esc(cur)}）` : ''}</label>
    <div class="itemhead"><span></span><span>數量</span><span>單價</span><span>歸屬（留空＝我）</span><span></span></div>
    <div id="f-items" data-cur="${esc(cur || '')}" data-total="${cur ? +m.fx.amt || 0 : +m.amount || 0}" data-gross="${+m.amount || 0}" data-rate="${cur ? +m.fx.rate || '' : ''}" data-paidby="${esc(m.paidBy || '')}">${items.map(itemRow).join('')}</div>
    <datalist id="itemwho">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <div class="chips"><button type="button" class="chip" data-act="itemadd">＋ 加品項</button>${items.length ? '' : '<span class="sub">沒有發票的帳也可以列品項；歸屬留空＝我的。</span>'}</div>
    <div class="sub" id="f-items-sum"></div></div>`;
}
function readItems() {
  const box = $('#f-items'); if (!box) return undefined;
  const cur = box.dataset.cur || null;
  const n = v => { const s = String(v || '').replace(/[$,]/g, ''); const x = cur || E.FX_MARK.test(s) ? E.fxAmount(s, cur) : E.calcAmount(s); return x == null || isNaN(x) ? null : x; };
  const out = [];
  for (const el of box.querySelectorAll('.itemrow')) {
    const name = el.querySelector('.it-n').value.trim(), qty = n(el.querySelector('.it-q').value), price = n(el.querySelector('.it-p').value);
    const who = E.whoName(el.querySelector('.it-w').value || '');
    if (!name && price == null) continue;
    if (price == null) return { err: `「${name}」的單價看不懂` };
    const row = [name || '（未命名）', qty == null ? 1 : qty, price];
    if (who && who !== ME) row.push(who);
    out.push(row);
  }
  return { items: out };
}
function itemGroups(items) {
  const g = new Map();
  for (const [, qty, price, who] of items) { const k = who || ME; g.set(k, (g.get(k) || 0) + (+qty || 0) * (+price || 0)); }
  return [...g];
}
function renderItemsSum() {
  const box = $('#f-items'), out = $('#f-items-sum'); if (!box || !out) return;
  const r = readItems(); if (r.err) { out.textContent = r.err; return; }
  if (!r.items.length) { out.textContent = ''; return; }
  const sym = box.dataset.cur ? (['JPY', 'VND'].includes(box.dataset.cur) ? E.curSym(box.dataset.cur) : box.dataset.cur + ' ') : '';
  const total = r.items.reduce((a, [, q, p]) => a + q * p, 0), bill = +box.dataset.total || 0;
  const groups = itemGroups(r.items);
  const diff = Math.round((bill - total) * 100) / 100;
  const others = groups.some(([k]) => k !== ME) && !box.dataset.paidby;
  out.innerHTML = `${r.items.length} 個品項合計 ${sym}${fmt(total, 2)}${bill ? (Math.abs(diff) < 1 ? '，和總金額一致 ✓' : `，<span style="color:var(--warn)">和總金額差 ${sym}${fmt(diff, 2)}</span>（折扣、稅或漏列）`) : ''}${groups.length > 1 || (groups[0] && groups[0][0] !== ME) ? `<br>依人：${groups.map(([k, v]) => `${esc(k)} ${sym}${fmt(v, 2)}`).join('・')}` : ''}${others ? `<br><button type="button" class="chip" data-act="itemsplit">按品項重算代墊</button> <span>會填好下面的我負擔金額和代墊對象，按儲存才寫入</span>` : ''}`;
}
function bindItems() {
  const box = $('#f-items'); if (!box) return;
  box.addEventListener('input', renderItemsSum); renderItemsSum();
}
const photosOf = m => !m ? [] : Array.isArray(m.photos) && m.photos.length ? m.photos.filter(Boolean) : m.photo ? [m.photo] : [];
function manualPhotoBlock(m) {
  if (!m) return '';
  const inv = m.inv ? { inv: m.inv, date: m.date, amount: +m.amount, seller: m.seller || '', items: (m.items || []).map(([name, qty, price]) => ({ name, qty, price })) } : null;
  const ph = photosOf(m);
  return `<div class="field" id="f-photo-field"><label>收據照片${ph.length > 1 ? `（${ph.length} 張）` : ''}</label><div class="qphoto-card" id="f-photo-card">
    <div class="qphotos">${ph.map((p, i) => `<span class="qthumb"><img alt="收據照片 ${i + 1}" data-act="viewphoto" data-path="${esc(p)}" data-mid="${esc(m.id || m._id)}" data-i="${i}"><button type="button" class="qthumb-del" data-act="photodel" data-mid="${esc(m.id || m._id)}" data-path="${esc(p)}" aria-label="刪除第 ${i + 1} 張照片">×</button></span>`).join('') || '<div class="qphoto-empty sub">還沒有照片</div>'}</div>
    <div class="qphoto-info">${inv ? invoiceSummary({ ...inv, items: [] }, { selfId: m.id }) : ''}<span><label class="linkbtn" for="f-photo-in">＋ 加照片</label><input id="f-photo-in" type="file" accept="image/*" multiple hidden></span><span id="f-photo-msg" class="sub">${ph.length ? '點照片放大；× 刪除那張。' : '可以一次選好幾張。'}</span></div></div></div>`;
}
function refreshManualPhoto(id) {
  const el = $('#f-photo-field'); if (!el) return;
  el.outerHTML = manualPhotoBlock(manualById(id)); bindManualPhoto(id);
}
function bindManualPhoto(id) {
  const m = manualById(id); if (!m) return;
  document.querySelectorAll('#f-photo-card img[data-path]').forEach(img => S.db.photoUrl(img.dataset.path).then(u => { img.src = u; }).catch(e => { img.replaceWith(Object.assign(document.createElement('span'), { className: 'qphoto-empty sub', textContent: e.message })); }));
  $('#f-photo-in').addEventListener('change', async e => {
    const files = [...e.target.files]; if (!files.length) return;
    const msg = $('#f-photo-msg'); msg.textContent = '處理中…';
    try {
      const cur = manualById(id) || m; const body = { ...cur }; delete body._id; // 同步中暫時找不到的話，用打開視窗時的那一筆當底
      const list = [...photosOf(cur)];
      for (const [k, file] of files.entries()) {
        msg.textContent = files.length > 1 ? `處理中…（${k + 1}/${files.length}）` : '處理中…';
        const r = await readReceipt(file);
        const path = `photos/${String(body.date).slice(0, 7)}/${body.id || id}-${Date.now().toString(36)}${k}.jpg`;
        await keepPhoto(path, r.photo.b64); list.push(path);
        if (r.invoice && !body.inv) {
          addInvoice(body, r.invoice);
          if (+r.invoice.amount !== +body.amount) toast(`發票金額 ${fmt(r.invoice.amount)} 跟這筆 ${fmt(body.amount)} 不一樣，要改的話直接改上面的總金額`);
        }
      }
      body.photos = list; delete body.photo;
      if (await write('manual/' + id, body)) { refreshManualPhoto(id); toast(files.length > 1 ? `已加上 ${files.length} 張照片` : '照片已加上'); }
    } catch (err) { msg.textContent = err.message || '照片處理失敗'; }
  });
}
async function saveRow(key) {
  const f = Object.fromEntries(new FormData($('#rowform')));
  if (f.account === '__other') f.account = (f.accountOther || '').trim();
  const kept = S.edit && S.edit.key === key ? S.edit : {};
  const r = S.res.ledger.find(x => x.key === key) || S.res.app.find(x => x.key === key) || kept.row;
  if (!r) { toast('找不到這筆，請關掉再打開一次'); return; }
  const detail = (S.config.detailMap || []).find(d => d.main === f.main && d.sub === f.sub);
  if (r.src === 'MANUAL') {
    const m = manualById(r.manualId) || kept.doc;
    if (!m) { toast('找不到這筆，請關掉再打開一次'); return; }
    const amount = E.calcAmount(f.amount);
    if (!f.date) { toast('請填日期'); $('#f-date').focus(); return; }
    if (amount == null || isNaN(amount)) { toast(amount == null ? '請填總金額' : '金額的算式看不懂，再檢查一下'); $('#f-amt').focus(); return; }
    const body = { ...m, date: f.date, amount, desc: f.desc, account: f.account, txType: f.txType, life: +f.life, myShare: f.myShare === '' ? null : E.calcAmount(f.myShare), splitWith: f.splitWith || null, main: f.main || null, sub: f.sub || null, essential: f.essential || detail?.essential || null, fixed: f.fixed || detail?.fixed || null, receipt: E.RECEIPTS.includes(f.receipt) ? f.receipt : null };
    if ('fxAmt' in f) { const v = E.fxAmount(f.fxAmt, m.fx.cur); if (!(v > 0)) { toast('外幣金額看不懂，再檢查一下'); return; } body.fx = { ...m.fx, amt: v }; }
    if ('trip' in f) { body.trip = f.trip || null; body.tripCat = f.trip ? (f.tripCat || body.tripCat || '其他') : null; }
    const paidBy = 'paidBy' in f ? E.whoName(f.paidBy || '') : (m.paidBy || '');
    if (paidBy && paidBy !== ME && body.txType === 'Expense') {
      // 從「我自己付」改成旅伴先付：有填我負擔金額的話，那就是我那份，原本的金額當整張單（paidTotal），不然整筆都會算成欠對方
      if (!m.paidBy && f.myShare !== '' && f.myShare != null) { const ms = moneyTwd(f.myShare, m.fx && +m.fx.rate); if (ms == null || isNaN(ms) || ms < 0 || ms > body.amount) { toast('我負擔金額要介於 0 和總金額之間'); return; } if (ms < body.amount) { if (body.fx) body.fx = { ...body.fx, amt: Math.round(body.fx.amt * ms / body.amount * 100) / 100 }; body.paidTotal = body.amount; body.amount = ms; } }
      Object.assign(body, { paidBy, myShare: null, splitWith: null, splits: null, account: '旅伴先付' }); // 旅伴先付：金額就是我那份，錢不是從我的帳戶出
    }
    else { delete body.paidBy; delete body.paidTotal;
      if (body.account === '旅伴先付') { toast('改成我自己付的話，選一下付款帳戶'); return; }
      const rate = m.fx && +m.fx.rate; const ms = f.myShare === '' ? null : moneyTwd(f.myShare, rate); if (ms != null && isNaN(ms)) { toast('我負擔金額看不懂'); return; }
      const w = readWho($('#f-who'), body.amount, ms, rate); if (w.err) { toast(w.err); return; } Object.assign(body, { myShare: w.myShare, splitWith: w.splitWith, splits: w.splits }); }
    if (body.myShare != null && (isNaN(body.myShare) || body.myShare < 0 || body.myShare > body.amount)) { toast(body.fx ? '我負擔金額是台幣，要介於 0 和總金額之間' : '我負擔金額要介於 0 和總金額之間'); return; }
    { const it = readItems(); if (it && it.err) { toast(it.err); return; } if (it) { if (it.items.length) body.items = it.items.slice(0, 80); else delete body.items; } }
    delete body._id;
    const w = change([['manual/' + r.manualId, body]]); if (w.ok) { closeSheet(); doneUndo('已儲存', w.was); }
    return;
  }
  const body = { kind: 'app', key, exclude: (S.ovr.find(x => x.kind === 'app' && x.key === key) || {}).exclude || null, account: f.account && f.account !== r.account ? f.account : (S.ovr.find(x => x.kind === 'app' && x.key === key) || {}).account || null, main: f.main || null, sub: f.sub || null, essential: f.essential || null, fixed: f.fixed || null, life: +f.life, myShare: f.myShare === '' || f.myShare == null ? null : E.calcAmount(f.myShare), splitWith: f.splitWith || null, updatedAt: new Date().toISOString() };
  if ('trip' in f) { body.trip = f.trip || null; body.tripCat = f.trip ? (f.tripCat || '其他') : null; } else { const po = S.ovr.find(x => x.kind === 'app' && x.key === key) || {}; body.trip = po.trip || null; body.tripCat = po.tripCat || null; }
  { const w = readWho($('#f-who'), r.gross ?? r.amount, body.myShare, null); if (w.err) { toast(w.err); return; } Object.assign(body, { myShare: w.myShare, splitWith: w.splitWith, splits: w.splits }); }
  if (body.myShare != null && (isNaN(body.myShare) || body.myShare < 0 || body.myShare > (r.gross ?? r.amount))) { toast('我負擔金額要介於 0 和總金額之間'); return; }
  if (f.txType) body.txType = f.txType;
  const w = change([['ovr/' + hashId('a', key), body]]); if (w.ok) { closeSheet(); doneUndo('分類已更新', w.was); }
}
function sheetEditBank(key) {
  const b = S.res.bank.find(x => x.key === key); if (!b) return;
  const o = S.ovr.find(x => x.kind === 'bank' && x.key === key);
  const types = Object.entries(S.config.bankTypes || {}).map(([k, v]) => [k, `${v.zh}（${TYPE_ZH[v.txType] || v.txType}）`]).concat([['OtherIncome', '其他收入（收入）'], ['Purchase', '消費（支出）'], ['LoanDisbursement', '貸款撥款（負債）']]);
  const uniq = [...new Map(types.map(t => [t[0], t])).values()];
  const defTx = Object.fromEntries(uniq.map(([k]) => [k, (S.config.bankTypes[k] || {}).txType || ({ OtherIncome: 'Income', Purchase: 'Expense', LoanDisbursement: 'Debt' })[k]]));
  openSheet(`<h3>銀行交易分類</h3>
    <div class="facts"><span><b class="num">${sgn(b.amount)}</b>・${b.date} ${b.time.replace(/(\d\d)(\d\d)(\d\d)/, '$1:$2:$3')}</span><span>${esc(b.account)}${b.acctNo ? '…' + esc(b.acctNo.slice(-4)) : ''}・${esc(b.desc)}</span>${b.cp ? `<span>對方帳號 <span class="mono">${esc(b.cp)}</span>${b.cpName ? '（' + esc(b.cpName) + '）' : ''}</span>` : ''}${b.note ? `<span>存摺備註：${esc(b.note)}</span>` : ''}${b.msg ? `<span>轉帳留言：${esc(b.msg)}</span>` : ''}<span class="sub">目前：${esc(b.rule)}・${TYPE_ZH[b.type] || b.type}</span></div>
    <form class="form" id="bankform">
      <div class="field"><label for="b-bt">這筆是什麼</label><select id="b-bt" name="bankType">${opt(uniq, b.bankType)}</select></div>
      <div class="fields2"><div class="field"><label for="b-tx">交易類型</label><select id="b-tx" name="txType">${opt(TX, b.type === 'Pending' ? (defTx[b.bankType] || 'Transfer') : b.type)}</select></div>
      <div class="field"><label for="b-own">收入歸屬</label><select id="b-own" name="owner">${opt([['', '—'], ['本人', '本人'], ['伴侶', '伴侶'], ['其他', '其他']], b.owner || '')}</select></div></div>
      <div class="field"><label for="b-memo">備註</label><input id="b-memo" name="memo" value="${esc((o && o.memo) || b.memo || '')}" placeholder="例如：聚餐代墊款返還"></div>
      ${b.cpKey ? `<label style="display:flex;gap:8px;align-items:center;font-size:14px"><input type="checkbox" name="rule" id="b-rule"> 以後這個對方帳號都這樣分類${b.cpName ? '' : '（可填對方名稱）'}</label><div class="field" id="b-namebox" hidden><label for="b-name">對方名稱</label><input id="b-name" name="name" value="${esc(b.cpName || '')}"></div>` : ''}
      <p class="sub" style="margin:0">轉帳＝錢在自己帳戶之間或代墊往來，不算收支；收入、投資、負債從 ${esc(S.config.bankStart)} 起以銀行為準。</p>
    </form>
    <div class="acts">${o ? `<button class="btn" data-act="resetrow" data-id="${esc(o._id)}">移除手動分類</button>` : ''}<button class="btn" data-act="closesheet">取消</button><button class="btn primary" data-act="savebank" data-key="${esc(key)}">儲存</button></div>`);
  $('#b-bt').addEventListener('change', e => { if (defTx[e.target.value]) $('#b-tx').value = defTx[e.target.value]; });
  const rb = $('#b-rule'); if (rb) rb.addEventListener('change', () => { $('#b-namebox').hidden = !rb.checked; });
}
async function saveBank(key) {
  const f = Object.fromEntries(new FormData($('#bankform')));
  const b = S.res.bank.find(x => x.key === key);
  if (f.rule && b.cpKey) {
    const body = { kind: 'cprule', cp: b.cp, name: f.name || b.cp, bankType: f.bankType, txType: f.txType, owner: f.owner || null, memo: f.memo || null, createdAt: new Date().toISOString() };
    if (await write('ovr/' + hashId('r', b.cpKey), body)) { closeSheet(); toast('已建立對手方規則'); }
    return;
  }
  const body = { kind: 'bank', key, bankType: f.bankType, txType: f.txType, owner: f.owner || null, memo: f.memo || null, updatedAt: new Date().toISOString() };
  if (await write('ovr/' + hashId('b', key), body)) { closeSheet(); toast('已分類'); }
}
function sheetPair(side, key, preKeys) {
  const r = S.res;
  const used = new Set(r.recon.filter(x => x.status === '成功配對').flatMap(x => [...(x.apps || []).map(a => a.key), x.card && x.card.key]));
  const cardAcct = E.util.normApp(S.config.cardAccount || '玉山 unicard');
  const amt = a => a.gross ?? a.amount;
  if (side === 'app') { // choose the card line, then refine on the card side
    const self = r.app.find(a => a.key === key); if (!self) return;
    const cands = r.card.filter(c => !used.has(c.key) && Math.abs(E.util.dayDiff(c.date, self.date)) <= 5)
      .map(c => ({ c, score: Math.abs(c.amount - amt(self)) / Math.max(1, amt(self)) + Math.abs(E.util.dayDiff(c.date, self.date)) * 0.02 })).sort((a, b) => a.score - b.score).slice(0, 12);
    openSheet(`<h3>找對應的刷卡紀錄</h3><div class="facts"><b>${esc(self.desc || self.bill)}</b><span class="num">${self.date}・${fmt(amt(self))}</span></div><div class="sub">選了刷卡紀錄後，下一步可以再勾其他同一次刷卡的 APP 紀錄（例如餐點＋飲料分開記）。</div>
      <div class="list">${cands.map(({ c }) => `<button type="button" class="row" data-act="pairpick" data-side="card" data-key="${esc(c.key)}" data-pre="${esc(key)}"><span><span class="t">${esc(c.merchant)}</span><span class="m">${c.date}${c.amount !== amt(self) ? `<span class="pill warn">差 ${sgn(c.amount - amt(self))}</span>` : ''}</span></span><span class="a">${fmt(c.amount)}</span></button>`).join('') || '<div class="sub">前後 5 天內沒有候選。若其實是付現或用別張卡，按「改帳戶」。</div>'}</div>
      <div class="acts"><button class="btn" data-act="editrow" data-key="${esc(key)}">改帳戶</button><button class="btn" data-act="ignore" data-key="${esc(key)}">忽略</button><button class="btn" data-act="closesheet">關閉</button></div>`);
    return;
  }
  const c = r.card.find(x => x.key === key); if (!c) return;
  const pre = new Set(preKeys || []);
  const cands = r.app.filter(a => a.include === 1 && a.type === 'Expense' && E.util.normApp(a.account) === cardAcct && (!used.has(a.key) || pre.has(a.key)) && Math.abs(E.util.dayDiff(a.date, c.date)) <= 5)
    .sort((a, b) => (pre.has(b.key) - pre.has(a.key)) || Math.abs(E.util.dayDiff(a.date, c.date)) - Math.abs(E.util.dayDiff(b.date, c.date)) || Math.abs(amt(a) - c.amount) - Math.abs(amt(b) - c.amount)).slice(0, 16);
  openSheet(`<h3>這筆刷卡對應哪些 APP 紀錄？</h3><div class="facts"><b>${esc(c.merchant)}</b><span class="num">${c.date}・帳單 ${fmt(c.amount)}</span></div>
    <form id="pairform" class="list">${cands.map(a => `<label class="row" style="grid-template-columns:auto 1fr auto;cursor:pointer"><input type="checkbox" name="k" value="${esc(a.key)}" data-amt="${amt(a)}" ${pre.has(a.key) ? 'checked' : ''}><span><span class="t">${esc(a.desc || a.bill)}</span><span class="m"><span>${a.date}・${esc(a.bill || '')}</span></span></span><span class="a">${fmt(amt(a))}</span></label>`).join('') || '<div class="sub">前後 5 天內沒有刷這張卡的 APP 紀錄，可以直接補記。</div>'}</form>
    <div class="facts" id="pairsum"></div>
    <label style="display:flex;gap:8px;align-items:center;font-size:14px" id="adjbox"><input type="checkbox" id="pair-adjust" checked> 差額以帳單為準，自動補一筆調整</label>
    <div class="acts"><button class="btn" data-act="cardadd" data-key="${esc(key)}">改成補記</button><button class="btn" data-act="closesheet">取消</button><button class="btn primary" data-act="pairmulti" data-c="${esc(key)}">配對</button></div>`);
  const upd = () => { const ch = [...document.querySelectorAll('#pairform input:checked')]; const sum = ch.reduce((t, i) => t + +i.dataset.amt, 0); const d = c.amount - sum;
    document.querySelectorAll('#pairform input').forEach(i => { const hit = !i.checked && ch.length && Math.abs(+i.dataset.amt - d) < 0.01; const lab = i.closest('label'); lab.style.background = hit ? 'var(--accent-soft)' : ''; let tag = lab.querySelector('.fillhint'); if (hit && !tag) { tag = document.createElement('span'); tag.className = 'pill acc fillhint'; tag.textContent = '剛好補足差額'; lab.querySelector('.m').appendChild(tag); } else if (!hit && tag) tag.remove(); });
    $('#pairsum').innerHTML = `已選 ${ch.length} 筆，合計 <b class="num">${fmt(sum)}</b>${ch.length ? (Math.abs(d) < 0.01 ? '・<span class="pos">金額相符</span>' : `・與帳單差 <b class="num">${sgn(d)}</b>`) : ''}`; $('#adjbox').hidden = !ch.length || Math.abs(d) < 0.01; };
  $('#pairform').addEventListener('change', upd); upd();
}
function sheetDebt(i) {
  const d = i >= 0 ? S.config.debts[i] : { name: '', type: '0%分期', principal: '', rate: 0, n: '', start: S.month, payment: '' };
  openSheet(`<h3>${i >= 0 ? '編輯' : '新增'}分期／貸款</h3><form class="form" id="debtform">
    <div class="fields2"><div class="field"><label for="d-name">名稱</label><input id="d-name" name="name" value="${esc(d.name)}"></div><div class="field"><label for="d-type">類型</label><select id="d-type" name="type">${opt(['0%分期', '信貸', '車貸', '其他'], d.type)}</select></div></div>
    <div class="fields2"><div class="field"><label for="d-p">原始本金</label><input id="d-p" name="principal" inputmode="numeric" value="${d.principal ?? ''}"></div><div class="field"><label for="d-r">年利率（%）</label><input id="d-r" name="rate" inputmode="decimal" value="${d.rate ? +(d.rate * 100).toFixed(4) : 0}"></div></div>
    <div class="fields2"><div class="field"><label for="d-n">總期數</label><input id="d-n" name="n" inputmode="numeric" value="${d.n ?? ''}"></div><div class="field"><label for="d-s">第一期月份</label><input id="d-s" name="start" type="month" value="${esc(d.start || '')}"></div></div>
    <div class="fields2"><div class="field"><label for="d-pay">每月應付（空白自動算）</label><input id="d-pay" name="payment" inputmode="decimal" value="${d.payment ?? ''}"></div><div class="field"><label for="d-bo">目前剩餘本金（銀行數字，選填）</label><input id="d-bo" name="balanceOverride" inputmode="numeric" value="${d.balanceOverride ?? ''}"></div></div>
  </form><div class="acts">${i >= 0 ? `<button class="btn danger" data-act="debtdel" data-i="${i}">刪除</button>` : ''}<button class="btn" data-act="closesheet">取消</button><button class="btn primary" data-act="debtsave" data-i="${i}">儲存</button></div>`);
}
async function saveDebt(i, del) {
  const debts = [...(S.config.debts || [])];
  if (del) debts.splice(i, 1);
  else {
    const f = Object.fromEntries(new FormData($('#debtform')));
    const num = v => v === '' || v == null ? undefined : +String(v).replace(/,/g, '');
    const d = { name: f.name || '未命名', type: f.type, principal: num(f.principal), rate: (num(f.rate) || 0) / 100, n: num(f.n), start: f.start || undefined, payment: num(f.payment), balanceOverride: num(f.balanceOverride) };
    Object.keys(d).forEach(k => d[k] === undefined && delete d[k]);
    if (i >= 0) debts[i] = d; else debts.push(d);
  }
  const was = snap(['config/main']); if (saveConfig({ debts })) { closeSheet(); del ? doneUndo('已刪除', was) : toast('已儲存'); }
}

// 跟一個旅伴結算：他欠我的、我欠他的、互抵和結清
function sheetNet(who, tripId) {
  const t = E.tripById(S.config, tripId); const n = t && E.tripNet(S.res, t).find(x => x.who === who);
  if (!n || (Math.abs(n.net) <= 0.5 && n.offset <= 0.5)) { toast(`跟 ${who} 已經結清了`); closeSheet(); return; }
  const fxNote = (i, whole) => i.fx && i.kind !== 'loan' ? `<span>${whole ? '整筆 ' : ''}${esc(i.fx.cur)} ${fmt(i.fx.amt)}</span>` : '';
  const head = n.net > 0.5 ? `${esc(who)} 要給你 NT$ ${fmt(Math.round(n.net))}` : n.net < -0.5 ? `你要給 ${esc(who)} NT$ ${fmt(Math.round(-n.net))}` : '互抵後剛好兩清';
  const left = Math.round(Math.abs(n.net));
  openSheet(`<h3>跟 ${esc(who)} 結算</h3><div class="facts"><b class="num">${head}</b><span>${esc(t.name || '旅行')}${n.offset > 0.5 ? `・雙方都有欠的 ${fmt(Math.round(n.offset))} 可以直接互抵` : ''}</span><button type="button" class="linkbtn" style="justify-self:start" data-act="settletext" data-n="${esc(who)}" data-ctx="${esc(tripId)}">把明細傳給對方</button></div>
    ${n.recv.length ? `<h3 class="mini">${esc(who)} 欠你（你先付的）</h3><div class="list">${n.recv.map(i => `<button type="button" class="row" data-act="settle" data-key="${esc(i.key)}" data-w="${esc(who)}"><span><span class="t">${esc(i.desc || '')}</span><span class="m"><span>${i.date}</span>${fxNote(i, true)}</span></span><span class="a pos">${fmt(i.open)}</span></button>`).join('')}</div>` : ''}
    ${n.pay.length ? `<h3 class="mini">你欠 ${esc(who)}（對方先付的、借的現金）</h3><div class="list">${n.pay.map(i => `<button type="button" class="row" data-act="paysettle" data-key="${esc(i.key)}"><span><span class="t">${esc(i.desc || '')}</span><span class="m"><span>${i.date}</span>${i.kind === 'loan' ? '<span>借現金</span>' : ''}${fxNote(i)}</span></span><span class="a">${fmt(i.open)}</span></button>`).join('')}</div>` : ''}
    <div class="sub">互抵＝雙方欠的部分直接抵掉，不用真的轉帳。轉帳結清的，銀行明細匯入後會自動對上，不會被算成消費或收入。</div>
    <div class="acts">${n.offset > 0.5 && left > 0.5 ? `<button class="btn" data-act="netoffset" data-n="${esc(who)}" data-id="${esc(t.id)}">只互抵 ${fmt(Math.round(n.offset))}</button>` : ''}${left > 0.5 ? `${[['cash', '現金'], ['bank', '轉帳']].map(([how, l]) => `<button class="btn ${how === 'bank' ? 'primary' : ''}" data-act="netclear" data-how="${how}" data-n="${esc(who)}" data-id="${esc(t.id)}">${l}結清 ${fmt(left)}</button>`).join('')}` : `<button class="btn primary" data-act="netoffset" data-n="${esc(who)}" data-id="${esc(t.id)}">互抵 ${fmt(Math.round(n.offset))}，結清</button>`}<button class="btn" data-act="closesheet">關閉</button></div>`, () => sheetNet(who, tripId));
}
// 傳給對方看的明細：先放在框裡，可以改完再複製或分享。在旅行裡＝兩邊都列、互抵後的金額；平常＝對方欠我的
function sheetSettleText(who, ctx) {
  const t = ctx && E.tripById(S.config, ctx), n = t && E.tripNet(S.res, t).find(x => x.who === who), g = E.peopleOwe(S.res.receivables, r => r.open > 0.5 && (!ctx || r.trip === ctx)).find(x => x.who === who);
  const recv = n ? n.recv.map(i => ({ date: i.date, desc: i.desc, amount: i.open })) : g ? g.items.filter(i => i.open > 0.5).map(i => ({ date: i.recv.date, desc: i.recv.desc, amount: i.open })) : [], pay = n ? n.pay.map(i => ({ date: i.date, desc: i.desc, amount: i.open })) : [];
  if (!recv.length && !pay.length) { toast(`跟 ${who} 已經結清了`); return; }
  const md = d => `${+d.slice(5, 7)}/${+d.slice(8)}`;
  openSheet(`<h3>傳給 ${esc(who)} 的明細</h3><div class="sub">可以先改再傳。描述裡括號內的備註沒有帶進來。</div>
    <div class="field"><label for="st-text">內容</label><textarea id="st-text" data-free rows="12" style="resize:vertical">${esc(E.settleText({ title: t ? `${t.name || '旅行'}（${md(t.start)}～${md(t.end)}）` : '代墊明細', recv, pay }))}</textarea></div>
    <div class="acts"><button class="btn" data-act="closesheet">關閉</button><button class="btn ${navigator.share ? '' : 'primary'}" data-act="textcopy">複製</button>${navigator.share ? '<button class="btn primary" data-act="textshare">分享</button>' : ''}</div>`);
}
// 寫互抵和結清：互抵的部分 txKey 用 offset:，剩下的現金用 cash:、轉帳用 bank:（同一次轉帳用同一個 key，明細匯入後才對得上總額）
function writeNet(who, tripId, clear, how) {
  const t = E.tripById(S.config, tripId); const n = t && E.tripNet(S.res, t).find(x => x.who === who); if (!n) return { ok: 0, was: [], total: 0 };
  const now = new Date().toISOString(), stamp = Date.now().toString(36);
  const plan = E.offsetPlan(n); const ops = [];
  const tx = 'offset:' + t.id + ':' + stamp;
  for (const x of plan.settles) ops.push(settleOp('settle', x.key, who, tx, x.amount, now));
  for (const x of plan.pays) ops.push(settleOp('paysettle', x.key, who, tx, x.amount, now));
  if (clear) {
    const used = new Map(); for (const x of [...plan.settles, ...plan.pays]) used.set(x.key, (used.get(x.key) || 0) + x.amount);
    const rest = (n.net > 0 ? n.recv : n.pay).map(i => ({ key: i.key, amount: Math.round((i.open - (used.get(i.key) || 0)) * 100) / 100 })).filter(i => i.amount > 0.004);
    rest.forEach((i, k) => ops.push(settleOp(n.net > 0 ? 'settle' : 'paysettle', i.key, who, how === 'bank' ? 'bank:' + stamp : 'cash:' + stamp + k, i.amount, now)));
  }
  return { ...change(ops), total: ops.length };
}
// 記錄還旅伴錢：可以選對應的轉帳／APP 紀錄，選了之後那筆不會被算成消費
function sheetPaySettle(key) {
  const p = (S.res.payables || []).find(x => x.key === key); if (!p) return;
  const used = new Set(S.ovr.filter(o => o.kind === 'paysettle' || o.kind === 'settle').map(o => o.txKey));
  const appC = S.res.app.filter(a => !used.has(a.key) && a.type === 'Expense' && !a.paidBy && a.date >= p.date && a.key !== p.key)
    .map(a => ({ key: a.key, date: a.date, amount: Math.abs(a.gross ?? a.amount), label: (a.desc || a.bill) + '・' + (a.src === 'MANUAL' ? '手動' : 'APP') + ' ' + (a.account || '') }));
  const bankC = S.res.bank.filter(b => !used.has(b.key) && b.dup === 0 && b.amount < 0 && b.date >= p.date && b.type !== 'Investment' && b.bankType !== 'InternalTransfer')
    .map(b => ({ key: b.key, date: b.date, amount: -b.amount, label: (b.cpName || b.cp || b.desc) + '・' + b.account + (b.msg ? '・' + b.msg : '') }));
  const cands = [...appC, ...bankC].sort((a, b) => Math.abs(a.amount - p.open) - Math.abs(b.amount - p.open) || a.date.localeCompare(b.date)).slice(0, 15);
  openSheet(`<h3>記錄還給 ${esc(p.who)}</h3><div class="facts"><b>${esc(p.desc || '')}</b><span class="num">${p.date}・還沒還 ${fmt(p.open)}</span></div>
    <div class="field"><label for="ps-amt">這次還的金額</label><input id="ps-amt" inputmode="decimal" value="${p.open}"></div>
    <div class="list">${cands.map(c => `<button type="button" class="row" data-act="paypick" data-p="${esc(key)}" data-t="${esc(c.key)}"><span><span class="t">${esc(c.label)}</span><span class="m">${c.date}</span></span><span class="a">−${fmt(c.amount)}</span></button>`).join('') || '<div class="sub">找不到之後的付款紀錄。</div>'}</div>
    <div class="sub">選了轉帳或 APP 紀錄後，那筆會改算成還款，不會再算一次消費。明細還沒匯入就按「轉帳了」，月結匯入後會自動對上。</div>
    <div class="acts"><button class="btn" data-act="closesheet">取消</button><button class="btn" data-act="paycash" data-p="${esc(key)}">給現金</button><button class="btn primary" data-act="paywire" data-p="${esc(key)}">轉帳了</button></div>`);
}
function sheetSettle(key, who) {
  const rv = S.res.receivables.find(x => x.key === key); if (!rv) return;
  const pp = who && rv.people.find(p => p.who === who); const due = pp ? pp.open : rv.open;
  const cands = inflows(rv.date, due).slice(0, 12), at = `data-r="${esc(key)}" data-w="${esc(pp ? pp.who : '')}"`;
  openSheet(`<h3>記錄收回代墊款</h3><div class="facts"><b>${esc(rv.desc)}・${esc(pp ? pp.who : rv.who)}</b><span class="num">${rv.date}・未收 ${fmt(due)}</span></div>
    <div class="field"><label for="st-amt">這次收回金額</label><input id="st-amt" inputmode="decimal" value="${due}"></div>
    <div class="list">${cands.map(c => inflowRow(c, due, `data-act="settlepick" ${at} data-t="${esc(c.key)}" data-left="${c.left}"`)).join('') || '<div class="sub">目前的銀行明細裡沒有可能的入帳。</div>'}</div>
    <div class="sub">${HOW_NOTE}</div>
    <div class="acts"><button class="btn" data-act="closesheet">取消</button><button class="btn" data-act="settlecash" ${at}>給現金</button><button class="btn primary" data-act="settlewire" ${at}>轉帳了</button></div>`);
}

// ---------------------------------------------------------------- STOCK LEDGER (same origin, read-only)
// 只讀不寫。新版 Stock Claude 優先，舊版 Stock Ledger 為備援。
const STOCK_KEYS = [['stock-claude:db', 'Stock Claude'], ['stock-ledger-v2-preloaded', 'Stock Ledger']];
function stockLedgerLocal() {
  for (const [key, label] of STOCK_KEYS) {
    try { const raw = localStorage.getItem(key); if (!raw) continue; const json = JSON.parse(raw);
      if (Array.isArray(json.trades) || Array.isArray(json.transactions)) return { json, label }; } catch (e) { /* 讀不到就換下一個 */ }
  }
  return null;
}
async function syncStockLedger(manual) {
  const hit = stockLedgerLocal();
  if (!hit) { if (manual) toast('這台裝置的瀏覽器裡找不到投資總帳資料'); return false; }
  const { json, label } = hit;
  const snap = E.parseInvestAny(label + '（本機同步）', json);
  if (!snap.asOf) snap.asOf = (json.meta || {}).lastQuoteSnapshot || new Date().toISOString();
  const body = JSON.stringify([snap.holdings, snap.external, snap.brokerCashTwd]);
  snap.hash = E.util.hash(body) + body.length.toString(36);
  const old = S.raw.find(f => f._id === 'invest.live');
  if (old && old.hash === snap.hash) { if (manual) toast('投資部位已是最新'); return false; }
  snap.syncedAt = new Date().toISOString();
  S.db.doc('raw/invest.live').set(snap).catch(() => {});
  toast('已從 ' + label + ' 同步投資部位'); return true;
}
// Stock Claude 的紀錄只存在這支手機。有改動時整份備份到私人資料 repo，那個檔可以直接匯入 Stock Claude。
// 只讀 'stock-claude:db'；報價金鑰在另一個 key，不要讀也不要上傳。
const SB_KEY = 'fin.stockBackup'; // { rev, at, repo }：上次備份的版本、時間、存到哪個資料 repo
const dataRepo = () => S.db.owner + '/' + S.db.repo;
const stockBackupInfo = () => { try { const x = JSON.parse(localStorage.getItem(SB_KEY) || 'null'); return x && x.repo === dataRepo() ? x : null; } catch (e) { return null; } }; // 換了資料 repo 就當作沒備份過
const localTime = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('sv-SE').slice(0, 16); };
const stockText = () => { try { return localStorage.getItem('stock-claude:db') || ''; } catch (e) { return ''; } };
let stockBackupBusy = false, stockBackupKept = null; // kept：這次沒有覆蓋資料 repo 那份的原因
// 資產頁那一行：沒備份成功也要看得出來，不能讓人以為有備份
function stockBackupLine() {
  const mine = E.stockBackup(stockText()), last = stockBackupInfo();
  if (!mine) return '';
  if (last && last.rev === mine.rev) return '<br>Stock Claude 已備份到資料 repo・' + esc(localTime(last.at));
  const k = stockBackupKept;
  if (k && k.why === 'newer') return '<br>資料 repo 的 Stock Claude 備份比這台新，沒有覆蓋';
  if (k && k.why === 'fewer') return `<br><span style="color:var(--warn)">這台的 Stock Claude 只有 ${mine.count} 筆紀錄，備份裡有 ${k.count} 筆，先不覆蓋。</span>手機資料剛被清掉的話，先把備份匯入 Stock Claude；確定這台才是對的：<button class="linkbtn" data-act="sbforce">用這台的覆蓋</button>`;
  return '<br>Stock Claude 有改動還沒備份' + (last ? '（上次 ' + esc(localTime(last.at)) + '）' : '');
}
async function backupStockClaude(force) {
  if (stockBackupBusy || !S.db) return;
  const text = stockText(), mine = E.stockBackup(text);
  if (!mine || mine.rev === (stockBackupInfo() || {}).rev) return;
  stockBackupBusy = true;
  try {
    let kept = null;
    const r = await S.db.putText('backup/stock-claude.json', text, `備份 Stock Claude：${mine.trades} 筆交易、${mine.events} 筆資金紀錄`, old => { kept = force === true ? null : E.stockBackupKeep(old, mine); return !!kept; });
    stockBackupKept = r === 'kept' ? kept : null;
    if (r !== 'kept') localStorage.setItem(SB_KEY, JSON.stringify({ rev: mine.rev, at: new Date().toISOString(), repo: dataRepo() }));
    if (S.tab === 'assets' && S.res) calm('view', render);
  } catch (e) { /* 離線或失敗：下次打開再試，資產頁會寫「還沒備份」 */ }
  finally { stockBackupBusy = false; }
}
// 同步持股失敗也要備份
const syncStocks = manual => syncStockLedger(manual).catch(e => { if (manual) toast('同步失敗：' + (e.message || e)); }).then(() => backupStockClaude()); // 不能直接傳函式：同步結果 true 會被當成「強制覆蓋」

// ---------------------------------------------------------------- RECEIPT PHOTO（拍照記帳：讀電子發票 QR、照片存進資料 repo）
const APP_V = ((document.querySelector('script[src*="app.js"]') || {}).src || '').split('v=')[1] || '';
let jsqrLoading = null;
function loadJsQR() {
  if (window.jsQR) return Promise.resolve(window.jsQR);
  return (jsqrLoading ||= new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = './jsQR.js?v=' + APP_V; sc.onload = () => ok(window.jsQR); sc.onerror = () => { jsqrLoading = null; no(new Error('QR 模組載入失敗')); }; document.head.appendChild(sc); }));
}
async function loadImage(file) {
  if (window.createImageBitmap) { try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { /* fall back to <img> */ } }
  return new Promise((ok, no) => { const img = new Image(); img.onload = () => ok(img); img.onerror = () => no(new Error('讀不到這張照片')); img.src = URL.createObjectURL(file); });
}
function drawScaled(img, max, crop) {
  const sx = crop ? crop.x : 0, sy = crop ? crop.y : 0, sw = crop ? crop.w : img.width, sh = crop ? crop.h : img.height;
  const k = Math.min(max / Math.max(sw, sh), crop ? 4 : 1);
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k));
  const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c;
}
async function scanQRs(img) {
  const found = new Map();
  const add = (text, bytes) => { const key = bytes && bytes.length ? Array.from(bytes, x => String.fromCharCode(x)).join('') : text; if (key && !found.has(key)) found.set(key, { text: text || key, bytes: bytes && bytes.length ? Array.from(bytes) : null }); };
  const hasLeft = () => [...found.keys()].some(t => /^[A-Z]{2}\d{15}/.test(t));
  const jsQR = await loadJsQR().catch(() => null);
  const readCanvas = c => { const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height); return jsQR ? jsQR(d.data, d.width, d.height) : null; };
  // Android Chrome：原生偵測找位置，再用 jsQR 讀原始位元組（Big5 品名才解得對）
  if ('BarcodeDetector' in window) {
    try {
      const codes = await new window.BarcodeDetector({ formats: ['qr_code'] }).detect(img);
      for (const code of codes) {
        const b = code.boundingBox, pad = Math.max(b.width, b.height) * 0.25;
        const crop = { x: Math.max(0, b.x - pad), y: Math.max(0, b.y - pad), w: Math.min(img.width, b.width + pad * 2), h: Math.min(img.height, b.height + pad * 2) };
        const r = jsQR ? readCanvas(drawScaled(img, 600, crop)) : null;
        if (r) add(r.data, r.binaryData); else add(code.rawValue, null);
      }
    } catch (e) { /* detector unsupported for this image */ }
  }
  if (!jsQR || hasLeft()) return [...found.values()];
  // 其他瀏覽器（iPhone Safari）：jsQR 一次找一個，找到就塗白再找下一個
  for (const max of [1400, 2400]) {
    const c = drawScaled(img, max), ctx = c.getContext('2d', { willReadFrequently: true });
    for (let n = 0; n < 4; n++) {
      const r = readCanvas(c); if (!r) break;
      add(r.data, r.binaryData);
      const L = r.location, xs = [L.topLeftCorner.x, L.topRightCorner.x, L.bottomLeftCorner.x, L.bottomRightCorner.x], ys = [L.topLeftCorner.y, L.topRightCorner.y, L.bottomLeftCorner.y, L.bottomRightCorner.y];
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), p = (x1 - x0) * 0.12;
      ctx.fillStyle = '#fff'; ctx.fillRect(x0 - p, y0 - p, x1 - x0 + 2 * p, y1 - y0 + 2 * p);
    }
    if (hasLeft() || max >= Math.max(img.width, img.height)) break;
  }
  // 兩個 QR Code 靠太近會互相干擾：左右各看一半
  if (!hasLeft()) for (const x of [0, 0.5, 0.25]) { const r = readCanvas(drawScaled(img, 1200, { x: img.width * x, y: 0, w: img.width / 2, h: img.height })); if (r) add(r.data, r.binaryData); }
  return [...found.values()];
}
function compressPhoto(img) {
  const c = drawScaled(img, 1600);
  let url = c.toDataURL('image/jpeg', 0.72);
  if (url.length > 900000) url = c.toDataURL('image/jpeg', 0.55);
  return { b64: url.split(',')[1], w: c.width, h: c.height };
}
async function readReceipt(file) {
  const img = await loadImage(file);
  const raws = await scanQRs(img).catch(() => []);
  const photo = compressPhoto(img);
  return { photo, invoice: E.parseInvoiceQR(E.decodeInvoiceQRs(raws)), qrCount: raws.length };
}
function manualById(id) { return S.manual.find(x => x.id === id || x._id === id); }
function invoiceSummary(p, opts = {}) {
  if (!p) return '';
  const dup = S.manual.find(m => m.inv === p.inv && m.id !== opts.selfId);
  return `<b>電子發票 ${esc(p.inv.slice(0, 2))}-${esc(p.inv.slice(2))}</b><span class="sub">${p.date}・總計 ${fmt(p.amount)}・賣方統編 ${esc(p.seller)}</span>
    ${dup ? `<span class="pill warn">這張發票 ${esc(dup.date)} 已經記過了</span>` : ''}
    ${p.items.length ? `<details><summary>${p.items.length} 個品項</summary><div class="qitems">${p.items.map(i => `<span>${esc(i.name)}</span><span class="num">${i.qty} × ${fmt(i.price)}</span>`).join('')}</div></details>` : ''}`;
}
function renderPhotoBox() {
  const box = $('#q-photo-box'); if (!box) return;
  if (!Q.photo) { box.innerHTML = ''; return; }
  const p = Q.invoice, hosts = photoHosts();
  box.innerHTML = `<div class="qphoto-card"><img src="data:image/jpeg;base64,${Q.photo.b64}" alt="收據照片" data-act="viewphoto" data-local="1"><div class="qphoto-info">
    ${p ? invoiceSummary(p) + (Q.sellerHit ? `<span class="sub">分類和帳戶照上次在這家（${esc(Q.sellerHit)}）</span>` : '') : `<b>沒讀到發票 QR Code</b><span class="sub">${Q.qrCount ? '有讀到 QR，但不是電子發票格式。' : ''}照片會跟這筆一起存。想自動帶入金額，可以重拍一次，讓左右兩個 QR Code 都清楚入鏡。</span>`}
    ${hosts.length ? `<span class="sub">已經記過的話，把照片加到那一筆：</span><span class="chips">${hosts.map(m => `<button type="button" class="chip" data-act="phototo" data-id="${esc(m._id)}">${esc(m.desc || m.main)} ${fmt(m.amount)}</button>`).join('')}</span>` : ''}
    <button type="button" class="linkbtn" data-act="qphotodel">移除照片</button></div></div>`;
}
async function handleQuickPhoto(file) {
  const box = $('#q-photo-box'); if (!file || !box) return;
  const turn = Q.reading = {}; box.innerHTML = '<div class="sub">辨識中…</div>';
  try {
    const r = await readReceipt(file); if (Q.reading !== turn) return; // 等的時候視窗關掉了，或已經換成下一筆
    Object.assign(Q, { photo: r.photo, invoice: r.invoice, qrCount: r.qrCount, sellerHit: null, dupOk: false });
    const p = r.invoice;
    if (p) {
      $('#q-amt').value = p.amount; renderDays(p.date);
      setQuickTrip(p.date, !!Q.cardKey); if (qCur()) { Q.cur = 'TWD'; renderFx(); } // 電子發票一定是台幣；日期變了，算不算旅行也要重看
      Q.receipt = 'paper'; Q.rcptTouched = true; renderReceiptBtn(); // 拍得到 QR Code 的電子發票證明聯＝紙本
      const prev = S.manual.filter(m => m.seller === p.seller && m.main).sort((a, b) => String(a.createdAt || a.date).localeCompare(String(b.createdAt || b.date))).pop();
      if (prev) { Q.main = prev.main; Q.sub = prev.sub || null; Q.picked = true; if (prev.account) { Q.account = prev.account; Q.touched = true; } Q.sellerHit = prev.desc || prev.main; }
      const d = $('#q-desc'); if (!d.value.trim()) d.value = E.invoiceDesc(p) || (prev && prev.desc) || '';
      guessFromDesc(); renderQuickCats();
    }
    renderPhotoBox();
  } catch (e) { if (Q.reading === turn) box.innerHTML = `<div class="sub">${esc(e.message || '照片處理失敗')}</div>`; }
  finally { if (Q.reading === turn) Q.reading = null; }
}
// 拍的可能是已經記過的帳：有讀到發票就找金額一樣、日期差三天內的；分享進來的照片列昨天到今天還沒有照片的
function photoHosts() {
  const p = Q.invoice, from = dayBefore(1);
  return S.manual.filter(m => (m.txType || 'Expense') === 'Expense' && !m.inv && (p ? +m.amount === +p.amount && Math.abs(E.util.dayDiff(m.date, p.date)) <= 3 : Q.fromShare && !photosOf(m).length && m.date >= from))
    .sort((a, b) => String(b.createdAt || b.date).localeCompare(String(a.createdAt || a.date))).slice(0, 3);
}
// 照片（和發票內容）加到已經記過的那筆，不另外記一筆
function photoTo(id) {
  const m = manualById(id), p = Q.invoice; if (!m || !Q.photo) return;
  const body = { ...m }, path = `photos/${String(m.date).slice(0, 7)}/${m.id || id}-${Date.now().toString(36)}.jpg`; delete body._id; delete body.photo;
  body.photos = [...photosOf(m), path]; if (p) addInvoice(body, p);
  if (!write('manual/' + id, body)) return;
  keepPhoto(path, Q.photo.b64); clearDraft();
  const more = shared.list.length > 0; if (more) nextShared(); else closeSheet();
  toast(`照片加到「${body.desc || body.main}」了`, more ? null : { label: '看那筆', act: 'editrow', key: 'M|' + id });
}
function addInvoice(body, p) {
  Object.assign(body, { inv: p.inv, seller: p.seller });
  if (!(body.items || []).length) body.items = p.items.slice(0, 40).map(i => [i.name, i.qty, i.price]);
  if ((!body.receipt || body.receipt === 'none') && (body.txType || 'Expense') === 'Expense') body.receipt = 'paper'; // 原本選「沒有發票」，但現在有了
}
async function keepPhoto(path, b64) { if (!(await S.db.queuePhoto(path, b64))) toast('這台裝置存不下照片，照片只暫存在這次開啟中，請保持 App 開著直到上傳完'); }
async function sheetPhoto(path, local, list) {
  const src = local && Q.photo ? 'data:image/jpeg;base64,' + Q.photo.b64 : null;
  const all = list && list.length ? list : [path]; let i = Math.max(0, all.indexOf(path));
  const root = document.createElement('div'); root.className = 'photoview';
  root.innerHTML = `<div class="photoview-bar"><span class="sub" data-pv="t">收據照片</span><span style="display:flex;gap:6px">${all.length > 1 ? '<button class="btn small" type="button" data-pv="prev" aria-label="上一張">‹</button><button class="btn small" type="button" data-pv="next" aria-label="下一張">›</button>' : ''}<button class="btn small" type="button" data-pv="close">關閉</button></span></div><div class="photoview-body"><div class="sub">載入中…</div></div>`;
  document.body.appendChild(root); sheetState();
  const show = async () => {
    root.querySelector('[data-pv="t"]').textContent = all.length > 1 ? `收據照片 ${i + 1}／${all.length}` : '收據照片';
    const body = root.querySelector('.photoview-body'); body.innerHTML = '<div class="sub">載入中…</div>';
    try { const url = src || await S.db.photoUrl(all[i]); body.innerHTML = `<img src="${url}" alt="收據照片 ${i + 1}">`; }
    catch (e) { body.innerHTML = `<div class="sub">${esc(e.message)}</div>`; }
  };
  root.addEventListener('click', e => { const b = e.target.closest('[data-pv]'); if (!b) return; const k = b.dataset.pv;
    if (k === 'close') closeTop(); else if (k === 'prev') { i = (i - 1 + all.length) % all.length; show(); } else if (k === 'next') { i = (i + 1) % all.length; show(); } });
  let x0 = null; root.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
  root.addEventListener('touchend', e => { if (x0 == null || all.length < 2) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 50) { i = (i + (dx < 0 ? 1 : -1) + all.length) % all.length; show(); } });
  show();
}

function auditSection(m) {
  const list = E.auditMonth(S.res.ledger, m, S.ovr); if (!list.length) return '';
  const L = new Map(S.res.ledger.map(r => [r.key, r]));
  const label = { dup: '可能重複', outlier: '金額怪怪的', nodesc: '沒寫描述' };
  return `<section class="panel"><header><h2>可能記錯</h2><span class="pill warn">${list.length} 筆</span></header>
    <div class="list">${list.map(x => { const r = L.get(x.key); if (!r) return ''; return `<div class="row" style="cursor:default"><span><span class="t">${esc(r.desc || r.bill || r.main || '')}</span><span class="m"><span class="pill warn">${label[x.kind]}</span><span>${r.date.slice(5).replace('-', '/')}</span><span>${esc(r.src === 'APP' ? '舊 APP' : '手動')}</span></span><span class="m">${esc(x.note)}</span></span><span class="a">${fmt(r.gross ?? r.amount)}<br><span style="display:inline-flex;gap:6px;margin-top:4px"><button class="btn small" data-act="editrow" data-key="${esc(r.key)}">查看</button><button class="btn small" data-act="auditok" data-key="${esc(r.key)}">沒問題</button></span></span></div>`; }).join('')}</div>
    <div class="sub">重複的：手動記的直接刪掉，舊 APP 的點進去按「標記為重複」。確認沒問題就按「沒問題」，之後不會再出現。</div></section>`;
}
// ---------------------------------------------------------------- 載具發票對帳
function einvItemsText(x, n = 3) {
  const names = (x.items || []).filter(i => i.amount !== 0 && !/^(折讓|服務費|清潔費)$/.test(i.name)).map(i => i.name);
  return names.length ? names.slice(0, n).join('、') + (names.length > n ? ` 等 ${names.length} 項` : '') : '';
}
function einvSection(m) {
  const all = S.res.einv || [];
  const hasFiles = S.raw.some(f => f.kind === 'einvoice');
  const ev = all.filter(x => x.date.slice(0, 7) === m);
  const btn = `<label class="btn small" for="einv-file">匯入 CSV</label><input id="einv-file" type="file" accept=".csv,text/csv,text/comma-separated-values" hidden>`;
  if (!hasFiles) return `<section class="panel"><header><h2>載具發票</h2>${btn}</header><div class="sub">在手機上到財政部電子發票平台「下載 CSV 檔」，回來按「匯入 CSV」選剛下載的檔案，就能抓出漏記的消費、幫已記的帳補上店名。</div></section>`;
  if (!ev.length) return `<section class="panel"><header><h2>載具發票</h2>${btn}</header><div class="sub">還沒有 ${mLabel(m)} 的載具發票資料。</div></section>`;
  const by = k => ev.filter(x => x.status === k);
  const ok = by('已對上'), sug = by('待確認'), miss = by('帳上找不到'), ign = by('已忽略');
  const L = new Map(S.res.ledger.map(r => [r.key, r]));
  const carrierMiss = (S.res.einvMissing || []).map(k => L.get(k)).filter(r => r && r.month === m);
  const paperN = S.res.ledger.filter(r => r.month === m && r.receipt === 'paper').length;
  const seller = new Map(); for (const x of miss) { const k = String(x.sellerId); if (!seller.has(k)) seller.set(k, []); seller.get(k).push(x); }
  const many = [...seller].filter(([, l]) => l.length > 1), skips = S.ovr.filter(o => o.kind === 'einvskip');
  const head = x => `<span class="t">${esc(x.store)}</span><span class="m"><span>${x.date.slice(5).replace('-', '/')}</span>${einvItemsText(x) ? `<span>${esc(einvItemsText(x))}</span>` : ''}</span>`;
  return `<section class="panel"><header><h2>載具發票</h2><span style="display:flex;gap:6px;align-items:center"><span class="pill ${miss.length + sug.length + carrierMiss.length ? 'warn' : 'ok'}">${miss.length + sug.length + carrierMiss.length ? `${miss.length + sug.length + carrierMiss.length} 筆要看` : '全部對上'}</span>${btn}</span></header>
    <div class="sub">資料到 ${esc((all[all.length - 1] || {}).date || '')}</div>
    <div class="sub">共 ${ev.length} 張・已對上 ${ok.length}${sug.length ? `・待確認 ${sug.length}` : ''}${miss.length ? `・帳上找不到 ${miss.length}` : ''}${ign.length ? `・已忽略 ${ign.length}` : ''}</div>
    ${sug.length ? `<h3 class="mini">金額差一點，是同一筆嗎？</h3><div class="pairs">${sug.map(x => { const r = L.get(x.suggest); return `<div class="pair"><div class="side"><span class="k">載具發票</span><span>${esc(x.store)}</span><span class="sub num">${x.date}・${fmt(x.total)}</span></div><div class="side"><span class="k">帳上</span><span>${esc(r.desc || r.bill || '')}</span><span class="sub num">${r.date}・${fmt(r.gross ?? r.amount)}・差 ${fmt(x.total - (r.gross ?? r.amount))}</span></div>${x.why ? `<div class="sub" style="grid-column:1/-1">${esc(x.why)}</div>` : ''}<div class="acts"><button class="btn small primary" data-act="einvlink" data-inv="${esc(x.inv)}" data-key="${esc(r.key)}">是同一筆</button>${x.fixable ? `<button class="btn small" data-act="einvfix" data-inv="${esc(x.inv)}" data-key="${esc(r.key)}">是，金額改成 ${fmt(x.total)}</button>` : ''}<button class="btn small" data-act="einvnot" data-inv="${esc(x.inv)}" data-key="${esc(r.key)}">不是</button></div></div>`; }).join('')}</div>` : ''}
    ${miss.length ? `<h3 class="mini">帳上找不到（可能漏記）</h3>${many.map(([id, l]) => `<div class="callout" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><span>${esc(l[0].store)}有 ${l.length} 張，共 ${fmt(l.reduce((a, x) => a + x.total, 0))}。跟生活花費無關的話，可以整家不用對。</span><button class="btn small" data-act="einvskip" data-id="${esc(id)}" data-n="${esc(l[0].store)}">這家都略過</button></div>`).join('')}<div class="list">${miss.map(x => `<div class="row" style="cursor:default"><span>${head(x)}</span><span class="a">${fmt(x.total)}<br><span style="display:inline-flex;gap:6px;margin-top:4px"><button class="btn small primary" data-act="einvadd" data-inv="${esc(x.inv)}">補記</button><button class="btn small" data-act="einvign" data-inv="${esc(x.inv)}">忽略</button></span></span></div>`).join('')}</div>
      <div class="sub">「忽略」用在不是你付的（例如別人用你的載具）、或已經用別的方式記過的。</div>` : ''}
    ${carrierMiss.length ? `<h3 class="mini">標了載具，雲端卻找不到</h3><div class="list">${carrierMiss.map(r => `<button type="button" class="row" data-act="editrow" data-key="${esc(r.key)}"><span><span class="t">${esc(r.desc || r.bill || r.main || '')}</span><span class="m"><span>${r.date.slice(5).replace('-', '/')}</span><span>${esc(r.account || '')}</span></span></span><span class="a">${fmt(r.gross ?? r.amount)}</span></button>`).join('')}</div>
      <div class="sub">可能結帳時忘了刷條碼、金額記錯，或其實拿的是紙本。點進去改金額，或把「發票」改成紙本／無發票。</div>${carrierMiss.length > 1 ? `<div><button class="btn small" data-act="carriernone" data-m="${m}">${carrierMiss.length} 筆都改成無發票</button></div>` : ''}` : ''}
    ${paperN ? `<div class="sub">這個月有 ${paperN} 張紙本發票，記得留著對獎 🧾</div>` : ''}
    ${ok.length ? `<details><summary>已對上 ${ok.length} 張（已幫這些帳補上店名）</summary><div class="list">${ok.map(x => { const r = L.get(x.match); return `<button type="button" class="row" data-act="editrow" data-key="${esc(x.match)}"><span>${head(x)}<span class="m"><span>← ${esc(r ? (r.desc || r.bill || '') : '')}${x.also ? ` 等 ${x.also.length + 1} 筆` : ''}</span>${x.how && x.how !== '金額日期相同' ? `<span>${esc(x.how)}${x.dayGap ? `（差 ${Math.abs(x.dayGap)} 天）` : ''}</span>` : ''}</span></span><span class="a">${fmt(x.total)}</span></button>`; }).join('')}</div></details>` : ''}
    ${ign.length ? `<details><summary>已忽略 ${ign.length} 張</summary><div class="list">${ign.map(x => `<div class="row" style="cursor:default"><span>${head(x)}</span><span class="a">${fmt(x.total)}<br>${x.skipped ? '<span class="sub">整家略過</span>' : `<button class="linkbtn" data-act="einvundo" data-inv="${esc(x.inv)}">還原</button>`}</span></div>`).join('')}</div>${skips.length ? `<div class="sub">整家略過：${skips.map(o => `${esc(o.seller || o.sellerId)} <button class="linkbtn" data-act="einvunskip" data-id="${esc(o._id)}">取消</button>`).join('、')}</div>` : ''}</details>` : ''}
  </section>`;
}
async function importEinvoiceFile(file) {
  try {
    const buf = await file.arrayBuffer(); let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (_) { text = new TextDecoder('big5').decode(buf); }
    const doc = E.parseEinvoiceCSV(file.name, text);
    const body = JSON.stringify(doc.rows); doc.hash = E.util.hash(body) + body.length.toString(36); doc.importedAt = new Date().toISOString();
    const id = E.fileDocId('einvoice', doc.file);
    const old = S.raw.find(f => f._id === id);
    if (old && old.hash === doc.hash) { toast('這份 CSV 已經匯入過了'); return; }
    const chk = E.importCheck(doc, old);
    if (chk.block || chk.confirm) { toast('這份 CSV 先不匯入：' + chk.reasons.join('；')); return; }
    if (await write('raw/' + id, doc)) {
      if (doc.month && monthsAvailable().includes(doc.month)) { S.month = doc.month; render(); }
      setTimeout(() => { const n = (S.res.einv || []).filter(x => x.date.slice(0, 7) === doc.month); toast(`已匯入 ${doc.rows.length} 張發票（${doc.from.slice(5)}～${doc.to.slice(5)}）・帳上找不到 ${n.filter(x => x.status === '帳上找不到').length} 張`); }, 400);
    }
  } catch (e) { toast(e.message || 'CSV 讀取失敗'); }
}
function einvQuick(inv) {
  const x = (S.res.einv || []).find(e => e.inv === inv); if (!x) return;
  // 同一家店之前對上的帳 → 沿用分類和帳戶
  const L = new Map(S.res.ledger.map(r => [r.key, r]));
  const prev = (S.res.einv || []).filter(e => e.sellerId === x.sellerId && e.match).map(e => L.get(e.match)).filter(r => r && r.main).pop()
    || S.manual.filter(m => m.seller === x.sellerId && m.main).pop();
  const items = einvItemsText(x, 2);
  sheetQuick({ amount: x.total, date: x.date, desc: x.store + (items ? ' ' + items : ''), main: prev ? prev.main : null, account: prev ? prev.account : null, einv: x, prevSub: prev ? prev.sub : null });
}
// ---------------------------------------------------------------- 手勢：整頁左右滑切換分頁、明細紀錄左滑出現「複製」
const qCur = () => (Q.trip && Q.cur && Q.cur !== 'TWD' ? Q.cur : null);
const qCalc = v => (qCur() ? E.fxAmount(v, qCur()) : E.calcAmount(v)); // 旅行時用外幣規則讀（越南盾 450.000＝45 萬）
const amtOf$ = sel => { const el = $(sel); const v = el ? qCalc(el.value) : null; return v == null || isNaN(v) ? 0 : v; };
const SW = { mode: null };
const SWIPE_W = 88;
const a0 = el => el && el.dataset ? el.dataset.act : null;
// 從別頁點進明細：套用篩選、清掉之前的搜尋字、從最上面看起
function openList(filter) { S.filter = filter; S.q = ''; S.scope = 'month'; if (S.tab === 'list') { render(); window.scrollTo({ top: 0 }); } else goTab('list'); }
function goTab(k, dir) {
  if (!k || k === S.tab) return; TAP.swap = Date.now();
  S.composing = false;
  S.tab = k; try { localStorage.setItem('fin.tab', k); } catch (_) {}
  closeAll(); render(); window.scrollTo({ top: 0 }); fabShow(true);
  const v = $('#view'); if (dir && v && v.animate) v.animate([{ transform: `translateX(${dir * 28}px)`, opacity: 0.35 }, { transform: 'none', opacity: 1 }], { duration: 180, easing: 'ease-out' });
}
function scrollsX(el) {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (n.scrollWidth > n.clientWidth + 2) { const ox = getComputedStyle(n).overflowX; if (ox === 'auto' || ox === 'scroll') return true; }
  }
  return false;
}
function closeSwipe(row) { row.classList.remove('open'); const fg = row.querySelector('.swipe-fg'); if (fg) fg.style.transform = ''; }
function openSwipe(row) { document.querySelectorAll('.swipe.open').forEach(r => r !== row && closeSwipe(r)); row.classList.add('open'); const fg = row.querySelector('.swipe-fg'); if (fg) fg.style.transform = ''; }
document.addEventListener('touchstart', e => {
  SW.mode = null;
  if (e.touches.length !== 1 || document.querySelector('#sheet-root .sheet') || document.querySelector('.photoview')) return;
  const t = e.touches[0], tgt = e.target;
  SW.x0 = t.clientX; SW.y0 = t.clientY; SW.t0 = Date.now(); SW.dx = 0; SW.mode = 'wait';
  SW.row = tgt.closest('.swipe'); if (SW.row && !SW.row.querySelector('.swipe-acts')) SW.row = null;
  const edge = t.clientX < 24 || t.clientX > window.innerWidth - 24; // 留給系統的返回手勢
  SW.cal = !!tgt.closest('.cal'); // 在月曆上左右滑＝換月份
  SW.pageOk = !edge && !!tgt.closest('#view') && !tgt.closest('input,select,textarea,[data-noswipe],.chart,table') && !scrollsX(tgt);
  document.querySelectorAll('.swipe.open').forEach(r => r !== SW.row && closeSwipe(r));
}, { passive: true });
document.addEventListener('touchmove', e => {
  if (!SW.mode) return;
  const t = e.touches[0], dx = t.clientX - SW.x0, dy = t.clientY - SW.y0;
  if (SW.mode === 'wait') {
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
    const horiz = Math.abs(dx) > Math.abs(dy) * 1.3;
    SW.mode = !horiz ? null : SW.row && (dx < 0 || SW.row.classList.contains('open')) ? 'row' : SW.pageOk ? 'page' : null;
    if (!SW.mode) return;
    if (SW.mode === 'row') SW.row.classList.add('dragging');
  }
  SW.dx = dx;
  if (SW.mode === 'row') {
    const base = SW.row.classList.contains('open') ? -SWIPE_W : 0;
    const x = Math.max(-SWIPE_W * 1.25, Math.min(0, base + dx));
    SW.row.querySelector('.swipe-fg').style.transform = `translateX(${x}px)`;
  }
}, { passive: true });
document.addEventListener('touchend', () => {
  if (SW.mode === 'row') {
    const row = SW.row; row.classList.remove('dragging');
    const final = (row.classList.contains('open') ? -SWIPE_W : 0) + SW.dx;
    if (final < -SWIPE_W / 2) openSwipe(row); else closeSwipe(row);
    SW.done = Date.now();
  } else if (SW.mode === 'page' && Math.abs(SW.dx) > 70 && Date.now() - SW.t0 < 700) {
    if (SW.cal) { const b = document.querySelector(`#monthpick [data-act="${SW.dx < 0 ? 'mnext' : 'mprev'}"]`); if (b && !b.disabled) b.click(); SW.done = Date.now(); SW.mode = null; return; }
    const i = TABS.findIndex(x => x[0] === S.tab), j = i + (SW.dx < 0 ? 1 : -1);
    if (TABS[j]) { goTab(TABS[j][0], SW.dx < 0 ? 1 : -1); SW.done = Date.now(); }
  }
  SW.mode = null;
}, { passive: true });
document.addEventListener('touchcancel', () => { if (SW.mode === 'row' && SW.row) { SW.row.classList.remove('dragging'); closeSwipe(SW.row); } SW.mode = null; }, { passive: true });
function copyRow(key) {
  const r = S.res.ledger.find(x => x.key === key) || S.res.app.find(x => x.key === key);
  if (!r || r.type !== 'Expense') { toast('只能複製支出'); return; }
  const m = r.src === 'MANUAL' ? manualById(r.manualId) : null;
  closeAll();
  sheetQuick({ amount: r.gross ?? r.amount, desc: r.desc || r.bill || '', main: E.MAIN_CATS.includes(r.main) ? r.main : null, prevSub: r.sub || null, account: r.account || null, receipt: m && m.receipt, date: todayISO(), fx: r.fx || null, tripCat: r.tripCat || null });
  toast('已帶入同樣的內容，日期是今天');
}

// ---------------------------------------------------------------- QUICK ENTRY
const Q = {};
const RECEIPT_ZH = { carrier: '📱 載具', paper: '🧾 紙本', none: '— 無發票' };
const RECEIPT_TIP = { carrier: '存在手機條碼，雲端查得到', paper: '拿了紙本，記得留著對獎', none: '沒有發票（轉帳、小吃攤、代墊…）' };
// 發票狀態的預設：同描述上次怎麼標就沿用；房租、孝親、保險、薪資扣款這類沒有發票；其他預設載具。使用者點過或拍到紙本就不再自動改。
const NO_RECEIPT_MAINS = ['住房', '家庭責任', '保險與法定費用'];
function guessReceipt() {
  if (Q.rcptTouched || Q.type !== 'Expense') return;
  let r = 'carrier';
  if (!(Q.invoice && Q.invoice.fromCarrier)) {
    const desc = (($('#q-desc') || {}).value || '').trim();
    const hit = desc ? S.manual.filter(m => (m.desc || '').trim() === desc && E.RECEIPTS.includes(m.receipt)).sort((a, b) => String(a.createdAt || a.date).localeCompare(String(b.createdAt || b.date))).pop() : null;
    if (hit) r = hit.receipt;
    else if (NO_RECEIPT_MAINS.includes(Q.main) || (S.config.payrollAccounts || []).includes(Q.account) || (S.config.mealPlan && Q.sub === (S.config.mealPlan.allowanceSub || '伴侶餐費'))) r = 'none';
  }
  if (r !== Q.receipt) { Q.receipt = r; renderReceiptBtn(); }
}
function renderReceiptBtn() {
  const b = $('#q-rcpt'); if (!b) return;
  b.textContent = RECEIPT_ZH[Q.receipt]; b.title = RECEIPT_TIP[Q.receipt] + '（點一下切換）'; b.setAttribute('aria-label', '發票：' + RECEIPT_TIP[Q.receipt] + '，點一下切換');
  b.hidden = Q.type !== 'Expense' || (Q.cur && Q.cur !== 'TWD');
}
function quickStats() {
  const since = E.util.addMonths(todayISO().slice(0, 7), -3) + '-01';
  const rows = S.res.app.filter(a => a.date >= since && a.type === 'Expense' && !a.paidBy && (a.desc || a.bill)); // 旅伴先付的不當常用帳戶或範本
  const tpl = new Map(), mainN = new Map(), acctN = new Map();
  for (const a of rows) {
    const fx = a.fx && a.fx.cur !== 'TWD' ? a.fx : null; // 外幣記的：範本用原本的外幣金額，只在同一趟旅行出現
    const desc = (a.desc || a.bill || '').trim(); const amt = fx ? +fx.amt : a.gross ?? a.amount;
    const k = [desc, amt, a.main, a.sub, a.account, fx ? fx.cur + a.trip + a.tripCat : ''].join('|');
    const t = tpl.get(k) || { desc, amount: amt, main: a.main, sub: a.sub, account: a.account, n: 0, last: '', ...(fx ? { cur: fx.cur, trip: a.trip, tripCat: a.tripCat } : {}) };
    t.n++; if (a.date > t.last) t.last = a.date; tpl.set(k, t);
    if (a.main) mainN.set(a.main, (mainN.get(a.main) || 0) + 1);
    if (a.account && !fx) acctN.set(a.account, (acctN.get(a.account) || 0) + 1); // 外幣現金只在旅行中列出來
  }
  const often = [...tpl.values()].filter(t => t.n >= 2 && t.main).sort((a, b) => b.n - a.n || b.last.localeCompare(a.last));
  const templates = often.filter(t => !t.cur).slice(0, 10), tripTpls = often.filter(t => t.cur && t.tripCat).slice(0, 10);
  const mains = [...new Set([...[...mainN.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]).filter(m => E.MAIN_CATS.includes(m)), ...E.MAIN_CATS])];
  const accts = [...acctN.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]).slice(0, 5);
  const byDesc = new Map(); for (const a of [...rows].sort((x, y) => x.date.localeCompare(y.date))) byDesc.set((a.desc || a.bill || '').trim(), a);
  // 最近兩個月最常用的「主分類＋細項」，點一下就選好
  const from = E.util.addDays(todayISO(), -60), combo = new Map(), subN = new Map();
  for (const a of rows) { if (a.trip || !a.main) continue; const k = a.main + '|' + (a.sub || ''); subN.set(k, (subN.get(k) || 0) + 1); if (a.sub && a.date >= from) combo.set(k, (combo.get(k) || 0) + 1); }
  const combos = [...combo].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k]) => { const [main, sub] = k.split('|'); return { main, sub }; });
  // 猜分類：看一年內記過的帳；旅行中另外猜旅行類別
  const year = E.util.addDays(todayISO(), -400), past = S.res.app.filter(a => a.type === 'Expense' && a.date >= year && !a.excluded && (a.desc || '').trim());
  const guess = E.catModel(past.filter(a => a.main && !a.trip && E.MAIN_CATS.includes(a.main))), tripGuess = E.catModel(past.filter(a => a.tripCat).map(a => ({ desc: a.desc, date: a.date, main: a.tripCat })));
  const tripDesc = new Map(past.filter(a => a.tripCat && E.TRIP_CATS.includes(a.tripCat)).sort((x, y) => x.date.localeCompare(y.date)).map(a => [a.desc.trim(), a.tripCat]));
  return { templates, tripTpls, mains, accts, byDesc, combos, subN, guess, tripGuess, tripDesc };
}
function sheetQuick(pre = {}) {
  Object.keys(Q).forEach(k => delete Q[k]);
  const st = quickStats(); Q.st = st;
  Object.assign(Q, { type: pre.type || 'Expense', main: pre.main || null, sub: pre.prevSub || null, account: pre.account || st.accts[0] || '現金', cardKey: pre.cardKey || null, touched: !!pre.account, picked: !!pre.main, receipt: 'carrier', draft: !pre.cardKey && !pre.einv });
  if (E.RECEIPTS.includes(pre.receipt)) { Q.receipt = pre.receipt; Q.rcptTouched = true; }
  setQuickTrip(pre.date || todayISO(), !!pre.cardKey, pre.desc || '');
  if (pre.tripId && !Q.trip && Q.tripSoon && Q.tripSoon.id === pre.tripId) { Q.trip = Q.tripSoon; Q.tripOff = false; Q.soonOn = true; } // 草稿：原本選了「算進○○（出發前買的）」
  if (Q.trip && qCur()) { // 旅行中帶入舊帳：同一種外幣就帶外幣金額和類別；台幣的（發票、平常的帳）切回台幣，不要把 140 台幣當成 ¥140
    if (pre.fx && pre.fx.cur === Q.cur) { pre = { ...pre, amount: pre.fx.amt }; Q.tripCat = pre.tripCat || null; }
    else if (pre.cur !== Q.cur && pre.amount != null) Q.cur = 'TWD';
  }
  if (pre.tripCat && Q.trip) Q.tripCat = pre.tripCat;
  if (Q.trip && Q.trip.id === pre.tripId) { Q.split = pre.split || null; Q.paidBy = pre.paidBy || null; }
  if (pre.einv) Q.invoice = { inv: pre.einv.inv, seller: pre.einv.sellerId, items: pre.einv.items.filter(i => i.amount !== 0).map(i => ({ name: i.name, qty: i.qty, price: i.price })), fromCarrier: true };
  openSheet(`<div class="qhead"><h3>${pre.cardKey ? '補記刷卡' : '記一筆'}</h3><div class="qcam"><button type="button" class="btn small" id="q-rcpt" data-act="qrcpt"></button><label class="btn small" for="q-cam">📷 拍收據</label><label class="btn small" for="q-pick">選照片</label>
      <input id="q-cam" type="file" accept="image/*" capture="environment" hidden><input id="q-pick" type="file" accept="image/*" hidden></div></div>
    <div id="q-photo-box"></div>
    ${pre.cardKey ? '' : '<div class="chips qtpl" id="q-tpl" hidden></div>'}
    <form class="form" id="qform" autocomplete="off">
      <div class="qamt"><button type="button" class="qcur" id="q-cur" data-act="qcur" aria-label="切換幣別">NT$</button><input id="q-amt" name="amount" inputmode="decimal" enterkeyhint="next" placeholder="0" value="${esc(pre.amount ?? '')}" aria-label="金額（可以打算式）" autocomplete="off"></div>
      <div class="qops">${[['+', '+'], ['−', '-'], ['×', '*'], ['÷', '/'], ['(', '('], [')', ')'], ['⌫', 'del']].map(([l, v]) => `<button type="button" class="chip" data-act="qop" data-v="${v}" aria-label="${v === 'del' ? '刪一格' : l}">${l}</button>`).join('')}<button type="button" class="chip" id="q-000" data-act="qop" data-v="000" aria-label="補三個零" hidden>000</button><span id="q-calc" class="num" hidden></span></div>
      <div id="q-fx" class="sub"></div>
      <div class="field"><input id="q-desc" name="desc" list="q-descs" enterkeyhint="done" placeholder="買了什麼（會幫你猜分類）" value="${esc(pre.desc || '')}" aria-label="描述"><datalist id="q-descs">${[...st.byDesc.keys()].slice(-200).reverse().map(d => `<option value="${esc(d)}">`).join('')}</datalist></div>
      <div id="q-cats"></div>
      <div id="q-days"></div>
      <div class="field" id="q-acct-box" hidden><label for="q-acct-sel">其他帳戶</label><select id="q-acct-sel">${accountOptions(Q.account).map(a => `<option ${a === Q.account ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></div>
      <div id="q-type"></div>
      <details id="q-more" ${pre.share != null || (pre.who || []).length ? 'open' : ''}><summary>代墊／分攤</summary><div class="field" style="padding-top:8px"><label for="m-share">我負擔金額</label><input id="m-share" name="myShare" inputmode="decimal" value="${esc(pre.share ?? '')}" placeholder="全部是我的就留空（可以只填下面每個人的金額）"></div>${whoEditor('q-who', [])}
        <div class="chips" data-gross-from="q-amt" style="padding-top:8px">${[['1/2', .5], ['1/3', 1 / 3], ['1/4', .25], ['2/4', .5]].map(([l, f]) => `<button type="button" class="chip" data-act="sharefrac" data-f="${f}">我出 ${l}</button>`).join('')}</div></details>
    </form>
    <div class="acts"><button class="btn" data-act="closesheet">取消</button>${pre.cardKey ? '' : '<button class="btn" data-act="qsave" data-again="1">記下並繼續</button>'}<button class="btn primary" data-act="qsave">記下來</button></div>`);
  if ((pre.who || []).length) $('#q-who').innerHTML = pre.who.map(w => whoRow(w.n, w.a)).join('');
  renderDays(pre.date || todayISO()); renderQuickCats(); renderReceiptBtn();
  if (pre.einv) $('#q-photo-box').innerHTML = `<div class="facts"><b>載具發票 ${esc(pre.einv.inv.slice(0, 2))}-${esc(pre.einv.inv.slice(2))}・${esc(pre.einv.seller)}</b><span class="sub">${esc(pre.einv.address || '')}</span>${einvItemsText(pre.einv, 99) ? `<span class="sub">${esc(einvItemsText(pre.einv, 99))}</span>` : ''}</div>`;
  for (const id of ['#q-cam', '#q-pick']) $(id).addEventListener('change', e => { handleQuickPhoto(e.target.files[0]); e.target.value = ''; });
  $('#q-amt').focus({ preventScroll: true });
  const amt = $('#q-amt'), desc = $('#q-desc');
  desc.addEventListener('change', () => { guessReceipt(); const hit = st.byDesc.get(desc.value.trim()); if (hit) { if (!Q.touched && hit.account && !tripOn()) Q.account = hit.account; if (!amt.value) { const cur = qCur(); if (!cur) amt.value = hit.gross ?? hit.amount; else if (hit.fx && hit.fx.cur === cur) amt.value = hit.fx.amt; } renderFx(); } calm('cats', () => { guessFromDesc(); renderQuickCats(); }); });
  let dt; desc.addEventListener('input', () => { clearTimeout(dt); dt = setTimeout(() => { if (guessFromDesc()) calm('cats', renderQuickCats); }, 250); });
  $('#q-acct-sel').addEventListener('change', e => { Q.account = e.target.value; Q.touched = true; renderQuickCats(); saveDraft(); });
  for (const el of [amt, desc]) el.addEventListener('input', () => { Q.sameOk = false; });
  let ht; amt.addEventListener('input', () => { renderFx(); clearTimeout(ht); ht = setTimeout(() => { const b = $('#q-budget'); if (b) b.innerHTML = quickBudget(); }, 250); }); // 只換預算那一行：整排重畫的話，剛好在點分類的那一下會沒反應
  // 鍵盤的「下一個」：金額 → 描述；描述按完成就收起鍵盤（電腦上直接存）。選字中的 Enter 不算
  amt.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); desc.focus(); } });
  desc.addEventListener('keydown', e => { if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return; e.preventDefault(); if (hasMouse()) saveQuick(false); else desc.blur(); });
  $('#qform').addEventListener('input', saveDraft);
  renderFx();
  if (pre.desc && !Q.picked) { guessFromDesc(); renderQuickCats(); }
}
// 還沒自己選過分類的話，照描述先幫忙選好（畫面標「猜的」）。回傳有沒有變
function guessFromDesc() {
  const d = ($('#q-desc') || {}).value || '', date = ($('#q-date') || {}).value || todayISO(), soon0 = Q.tripSoon;
  if (!Q.trip && !Q.cardKey) Q.tripSoon = E.tripSoonFor(S.config, date, d); // 很早就買的機票、訂房：看描述決定要不要問
  const asked = (soon0 && soon0.id) !== (Q.tripSoon && Q.tripSoon.id);
  if (Q.picked || Q.type !== 'Expense' || !Q.st) return asked;
  const was = [Q.main, Q.sub, Q.tripCat].join('|');
  if (tripOn()) { // 一模一樣的描述照上次 → 一看就知道的字 → 跟以前記過的比
    const same = Q.st.tripDesc.get(d.trim()), hint = same || E.tripCatHint(d), g = hint ? null : E.guessCat(Q.st.tripGuess, d, todayISO()); Q.tripCat = hint || (g ? g.main : null); Q.guessed = !!Q.tripCat;
  }
  else { const g = E.guessCat(Q.st.guess, d, todayISO()); Q.main = g ? g.main : null; Q.sub = g ? g.sub : null; Q.guessed = !!g; }
  return asked || [Q.main, Q.sub, Q.tripCat].join('|') !== was;
}
// 日期：今天、昨天、前天直接點，其他才開日曆
const dayBefore = n => E.util.addDays(todayISO(), -n);
function renderDays(date) {
  const box = $('#q-days'); if (!box) return;
  const near = [['今天', 0], ['昨天', 1], ['前天', 2]].map(([l, n]) => [l, dayBefore(n)]), other = !near.some(([, d]) => d === date);
  box.innerHTML = `<div class="qrow"><span class="qlbl">日期</span><div class="chips">${near.map(([l, d]) => `<button type="button" class="chip" data-act="qday" data-v="${d}" aria-pressed="${d === date}">${l}</button>`).join('')}<label class="chip qdate" data-on="${other}"><span>${other ? `${+date.slice(5, 7)}/${+date.slice(8)}${date.slice(0, 4) === todayISO().slice(0, 4) ? '' : `（${date.slice(0, 4)}）`}` : '其他…'}</span><input id="q-date" name="date" type="date" value="${esc(date)}" aria-label="其他日期"></label></div></div>`;
  const el = $('#q-date'); el.addEventListener('change', () => { if (el.value) pickDay(el.value); });
  el.addEventListener('click', () => { if (hasMouse()) try { el.showPicker(); } catch (e) { /* 不支援就用鍵盤打 */ } }); // 電腦上點文字不會自己打開日曆
}
function pickDay(date) { Q.sameOk = false; setQuickTrip(date, !!Q.cardKey); renderDays(date); guessFromDesc(); renderQuickCats(); saveDraft(); }

// ---------------- 記到一半的草稿：App 被系統關掉（切去拍照、看訊息）再回來還在
const DRAFT = 'fin.draft';
let draftT = 0;
function saveDraft() {
  clearTimeout(draftT);
  draftT = setTimeout(() => {
    const f = $('#qform'); if (!f || !Q.draft) return;
    const v = id => ($(id) || {}).value || '', who = [...document.querySelectorAll('#q-who .whorow')].map(r => ({ n: r.querySelector('.who-n').value, a: r.querySelector('.who-a').value })).filter(w => w.n || w.a);
    if (!v('#q-amt') && !v('#q-desc')) { clearDraft(); return; }
    try { localStorage.setItem(DRAFT, JSON.stringify({ at: Date.now(), amount: v('#q-amt'), cur: Q.cur || 'TWD', desc: v('#q-desc'), date: v('#q-date'), type: Q.type, main: Q.picked ? Q.main : null, prevSub: Q.picked ? Q.sub : null, tripCat: Q.tripCat || null, tripId: Q.trip ? Q.trip.id : null, split: Q.split || null, paidBy: Q.paidBy || null, account: Q.touched ? Q.account : null, receipt: Q.rcptTouched ? Q.receipt : null, share: v('#m-share') || null, who })); } catch (e) { /* 存不了就算了 */ }
  }, 200);
}
function clearDraft() { clearTimeout(draftT); try { localStorage.removeItem(DRAFT); } catch (e) { /* 同上 */ } }
// 從別的 App 分享過來（?go=share，內容由 sw.js 先收著），或用連結打開（?go=quick&amt=120&desc=店名&acct=帳戶&date=2030-05-01，或 &text=整段通知）。
// 只是先幫忙填好，一定要自己按「記下來」才會存
const SHARE_BOX = 'fl-share';
let shared = { list: [], n: 0 }; // 一次分享好幾張照片：一張記一筆，存好就接著下一張
function incoming() {
  if (GO === 'share') { openShared(); return true; }
  const p = k => (GOQ.get(k) || '').trim().slice(0, 500); if (GO !== 'quick' || !(p('amt') || p('desc') || p('text'))) return false;
  quickFrom({ amt: p('amt'), desc: p('desc').slice(0, 60), acct: p('acct'), date: p('date'), text: p('text') }); return true;
}
async function openShared() {
  let meta = null; const list = [];
  try {
    const c = await caches.open(SHARE_BOX), r = await c.match('./shared/meta'); meta = r && await r.json();
    for (let i = 0; meta && i < meta.n; i++) { const f = await c.match('./shared/' + i); if (f) list.push(await f.blob()); }
    await caches.delete(SHARE_BOX);
  } catch (e) { /* 讀不到就當作沒收到 */ }
  if (!meta || Date.now() - meta.at > 10 * 60e3) { sheetQuick(); toast('沒有收到分享的內容，再分享一次看看'); return; }
  shared = { list, n: list.length }; nextShared([meta.title, meta.text].filter(Boolean).join(' ').slice(0, 500));
}
function nextShared(text) {
  const first = shared.list.length === shared.n, file = shared.list.shift(), left = shared.list.length;
  if (!(first && !text && file && resumeDraft(file))) quickFrom({ text, file }); // 記到一半才去分享照片：接著原本那筆記
  if (shared.n > 1) $('#q-photo-box').insertAdjacentHTML('beforebegin', `<div class="facts"><span>分享了 ${shared.n} 張，這是第 ${shared.n - left} 張${left ? '。存好會接著下一張 <button type="button" class="linkbtn" data-act="shareskip">略過這張</button>' : ''}</span></div>`);
}
function quickFrom({ amt, desc, acct, date, text, file }) {
  const p = text ? E.parsePay(text, todayISO()) : {}, n = amt ? E.calcAmount(amt) : null, day = date && /^\d{4}-\d{2}-\d{2}$/.test(date) && E.util.addDays(date, 0) === date ? date : p.date;
  const account = acct && accountOptions().find(a => a === acct || a.includes(acct)) || (p.card ? S.config.cardAccount || '玉山 unicard' : null); // 對不上的帳戶名稱就用平常的
  sheetQuick({ amount: n > 0 ? n : p.amount, desc: desc || p.shop || '', ...(account ? { account } : {}), ...(day ? { date: day } : {}) });
  if (text) $('#q-photo-box').insertAdjacentHTML('beforebegin', `<div class="facts"><span class="sub">分享進來的內容</span><span>${esc(text.length > 120 ? text.slice(0, 119) + '…' : text)}</span></div>`);
  if (file) { Q.fromShare = true; handleQuickPhoto(file); }
}
// 半小時內的才接著記；更早的多半已經用別的方式記了
function resumeDraft(file) {
  let d = null; try { d = JSON.parse(localStorage.getItem(DRAFT) || 'null'); } catch (e) { /* 壞掉就丟掉 */ }
  if (!d || Date.now() - d.at > 30 * 60e3) { clearDraft(); return false; }
  sheetQuick(d); toast(file ? '剛才記到一半的還在，照片幫你附上了' : '剛才記到一半的還在，接著記就好'); if (file) handleQuickPhoto(file); return true;
}
// ---------------------------------------------------------------- 旅行模式（記帳時用外幣、算進旅遊）
function tripAccount(t) {
  const last = S.manual.filter(m => m.trip === t.id && m.date >= t.start && !m.paidBy && m.account && (m.txType || 'Expense') === 'Expense').sort((a, b) => String(a.createdAt || a.date).localeCompare(String(b.createdAt || b.date))).pop();
  return last ? last.account : t.cashStart && t.cashAccount || null;
}
// 分給誰：點旅伴加進來；那邊有兩個人的，再點一次變一個人，再點就拿掉。Q.split＝{ me: 我這邊幾個人, by: { 名字: 人數 } }，null＝都是我的
const splitNow = () => Q.split || { me: +(Q.trip && Q.trip.heads) || 1, by: {} };
const splitOn = () => { const s = splitNow(); return !!(tripOn() && Q.type === 'Expense' && (Object.keys(s.by).length || !s.me)); };
const splitPeople = () => Object.entries(splitNow().by).map(([who, n]) => ({ who, n }));
function splitRow() {
  const t = Q.trip, mates = E.tripMates(t), s = splitNow(), full = +t.heads || 1;
  if (!mates.length) return ''; // 還沒填旅伴：「誰付的」那一行有「＋ 旅伴分帳」
  const all = s.me === full && mates.every(x => s.by[x.who] === x.n), lab = (nm, n, max) => nm + (max > 1 ? ` ${n || max} 人` : '');
  return qRow('分給誰', chipBtn('qsplit', '__all', all, `大家平分（${E.tripSize(t)} 人）`) + chipBtn('qsplit', '__me', s.me > 0, lab('我', s.me, full)) + mates.map(x => chipBtn('qsplit', x.who, s.by[x.who] > 0, lab(x.who, s.by[x.who], x.n))).join(''))
    + `<div class="sub" id="q-splitsum">${splitSum()}</div>`;
}
function splitSum() {
  if (!splitOn()) return Q.paidBy ? `現在整筆都算你的份，會記成你欠 ${esc(Q.paidBy)}。有一起分的人就點一下。` : '';
  const s = splitNow(), a = amtOf$('#q-amt'), cur = qCur(), r = cur ? +Q.trip.rate : 1, x = E.headSplit(Math.round(a * r), s.me, splitPeople());
  if (!x) return '至少點一個人'; if (!a) return `分成 ${x.heads} 份，打好金額就會算`;
  const fx = n => (cur ? `${esc(E.curSym(cur))}${fmt(a * n / x.heads, E.ZERO_DEC.includes(cur) ? 0 : 2)}（NT$ ${fmt(Math.round(a * r * n / x.heads))}）` : `NT$ ${fmt(Math.round(a * n / x.heads))}`);
  return `每人 ${fx(1)}${s.me > 1 ? `，你這邊 ${fx(s.me)}` : s.me ? '' : '，沒有你的份'}。${Q.paidBy ? (s.me ? `記成你欠 ${esc(Q.paidBy)}。` : '') : `其他人要給你 NT$ ${fmt(x.people.reduce((n, p) => n + p.amt, 0))}。`} <button type="button" class="linkbtn" data-act="qsplit" data-v="__edit">金額不一樣，自己填</button>`;
}
function tapSplit(v) {
  const t = Q.trip, full = +t.heads || 1, s = splitNow(), mates = E.tripMates(t);
  if (v === '__set') {
    const p = E.parseMates(prompt('一起去的有誰？數字是那邊有幾個人一起算，一個人不用寫。\n例如：我 2、小美 2、阿哲、小華') || ''); if (!p.mates.length) return;
    if (!saveConfig({ trips: E.tripList(S.config).map(x => (x.id === t.id ? { ...x, heads: p.heads, mates: p.mates } : x)), trip: null })) return;
    Object.assign(t, p); Q.split = null; ensureWhoList();
  } else if (v === '__all') { const by = Object.fromEntries(mates.map(x => [x.who, x.n])), on = s.me === full && mates.every(x => s.by[x.who] === x.n); Q.split = on ? null : { me: full, by }; }
  else if (v === '__me') Q.split = { me: s.me > 0 ? s.me - 1 : full, by: s.by };
  else if (v === '__edit') { // 帶到下面自己改金額
    const a = amtOf$('#q-amt'), h = s.me + splitPeople().reduce((n, x) => n + x.n, 0), part = n => (a ? Math.round(a * n / h) : '');
    $('#m-share').value = part(s.me); $('#q-who').innerHTML = splitPeople().map(x => whoRow(x.who, part(x.n))).join('') || whoRow(); Q.split = null; $('#q-more').open = true;
  } else { const max = (mates.find(x => x.who === v) || {}).n || 1, n = s.by[v] || 0, by = { ...s.by }; if (n === 0) by[v] = max; else if (n > 1) by[v] = n - 1; else delete by[v]; Q.split = { me: s.me, by }; }
  if (splitOn()) { $('#m-share').value = ''; $('#q-who').innerHTML = whoRow(); $('#q-more').open = false; } // 跟下面自己填的只能用一種
  renderQuickCats(); saveDraft();
}
function setQuickTrip(date, isCard, desc = ($('#q-desc') || {}).value) {
  const t = isCard ? null : E.tripForDate(S.config, date);
  Q.tripSoon = !isCard && !t ? E.tripSoonFor(S.config, date, desc) : null; // 出發前買的也能算進這趟
  const on = !!t;
  if (on && !Q.trip) { Q.trip = t; Q.cur = t.cur || 'JPY'; Q.tripOff = false; Q.split = null; if (!Q.touched) Q.account = tripAccount(t) || Q.account; }
  if (on) Q.soonOn = false;
  if (!on && !(Q.soonOn && Q.trip && Q.tripSoon && Q.trip.id === Q.tripSoon.id)) { // 自己選「算進○○（出發前買的）」的才留著
    if (Q.trip && !Q.touched) Q.account = Q.st.accts[0] || '現金';
    Object.assign(Q, { trip: null, cur: 'TWD', split: null });
  }
  // 已按「我回台灣了」：之後記的同一天（或之後）預設不算旅行，但保留「改回算進」
  if (on && t.landedAt && date >= E.util.localDate(t.landedAt) && Date.now() >= Date.parse(t.landedAt)) { Q.trip = t; Q.tripOff = true; Q.cur = 'TWD'; }
  renderFx();
}
function tripOn() { return !!(Q.trip && !Q.tripOff); }
function renderFx() {
  const b = $('#q-cur'), box = $('#q-fx'); if (!b || !box) return;
  const foreign = Q.cur && Q.cur !== 'TWD';
  b.textContent = foreign ? E.curSym(Q.cur) : 'NT$';
  b.classList.toggle('on', !!foreign); b.disabled = !Q.trip;
  renderTemplates();
  const amt = amtOf$('#q-amt');
  const raw = ($('#q-amt') || {}).value || '', calcBox = $('#q-calc');
  if (calcBox) { const v = qCalc(raw); calcBox.textContent = E.isFormula(raw) ? (isNaN(v) ? '算式看不懂，再檢查一下' : '= ' + fmt(v)) : ''; calcBox.hidden = !E.isFormula(raw); }
  box.textContent = foreign ? (amt ? `≈ NT$ ${fmt(Math.round(amt * Q.trip.rate))}（${rateText(Q.trip)}）${Q.cur === 'VND' && amt < 1000 ? '・越南盾不到 1,000，確定沒少打 0？' : ''}` : `輸入${E.CUR_NAME[Q.cur] || Q.cur}金額，${rateText(Q.trip)}${E.ZERO_DEC.includes(Q.cur) ? '（450.000 會當成 450,000）' : ''}`) : '';
  box.hidden = !foreign; const zeros = ['VND', 'KRW'].includes(qCur()); $('#q-000').hidden = !zeros; // 零很多的幣別：括號讓位給「000」
  document.querySelectorAll('.qops [data-v="("], .qops [data-v=")"]').forEach(b => { b.hidden = zeros; });
  const sum = $('#q-splitsum'); if (sum) sum.innerHTML = splitSum();
  const sl = document.querySelector('label[for="m-share"]'); if (sl) sl.textContent = foreign ? `我負擔金額（${Q.cur}）` : '我負擔金額';
}
const quickBudget = () => { const h = budgetHint(); return h ? qRow('預算', h) : ''; };
const chipBtn = (act, v, on, label) => `<button type="button" class="chip" data-act="${act}" data-v="${esc(v)}" aria-pressed="${!!on}">${esc(label ?? v)}</button>`;
const qRow = (label, chips, note) => `<div class="qrow"><span class="qlbl">${esc(label)}${note ? `<i>${esc(note)}</i>` : ''}</span><div class="chips">${chips}</div></div>`;
function renderQuickCats() {
  const st = Q.st, box = $('#q-cats'), more = $('#q-more'); if (!box) return;
  more.hidden = false;
  const accts = [...new Set([Q.account, ...(tripOn() && Q.trip.cashAccount ? [Q.trip.cashAccount] : []), ...st.accts])].filter(Boolean).slice(0, 6);
  const acctRow = qRow('帳戶', accts.map(m => chipBtn('qacct', m, Q.account === m)).join('') + chipBtn('qacct', '__other', false, '其他…'));
  $('#q-type').innerHTML = Q.cardKey ? '' : qRow('類型', chipBtn('qtype', 'Expense', Q.type === 'Expense', '支出') + chipBtn('qtype', 'Income', Q.type === 'Income', tripOn() ? '收入／退稅' : '收入'));
  const guessed = Q.guessed && !Q.picked ? '猜的' : '';
  if (Q.type === 'Income') {
    const isubs = [...new Set([...(tripOn() ? ['退稅退款'] : []), ...subOptions('收入'), ...[...st.byDesc.values()].filter(a => a.main === '收入' && a.sub).map(a => a.sub)])].slice(0, 10);
    box.innerHTML = `${isubs.length ? qRow('細項', isubs.map(m => chipBtn('qsub', m, Q.sub === m)).join('')) : ''}
    ${acctRow}${tripOn() ? `<div class="sub">退稅、退款記在這裡：會從「${esc(Q.trip.name || '旅行')}」的花費扣掉；帳戶選${esc(Q.trip.cashAccount || '現金')}的話也會加回現金餘額。</div>` : ''}`;
    return;
  }
  if (tripOn()) {
    const own = E.tripMates(Q.trip).map(x => x.who), mates = [...new Set([...own, ...(Q.paidBy ? [Q.paidBy] : []), ...(own.length ? [] : [...(S.res.payables || []).map(p => p.who), ...E.whoNames(S.res.receivables)])])].filter(n => n && n !== ME).slice(0, Math.max(6, own.length + 1));
    box.innerHTML = `${qRow(Q.trip.name || '旅行', E.TRIP_CATS.map(c => chipBtn('qtcat', c, Q.tripCat === c)).join('') + '<button type="button" class="chip" data-act="qtoff">不算這趟旅行…</button>', guessed)}${tripBudgetHint(Q.trip, Q.tripCat)}
    ${qRow('誰付的', chipBtn('qpaid', '', !Q.paidBy, '我') + mates.map(n => chipBtn('qpaid', n, Q.paidBy === n)).join('') + chipBtn('qpaid', '__other', false, '其他…') + (own.length ? '' : chipBtn('qsplit', '__set', false, '＋ 旅伴分帳')))}
    ${splitRow()}
    ${Q.paidBy ? `<div class="sub">${esc(Q.paidBy)} 先付的：金額打整張單，只會記你那份。</div>` : acctRow}`;
    more.hidden = splitOn(); return;
  }
  // 還沒選：常用組合＋全部主分類；選好之後只留選到的，要換再點「換分類」
  const open = !Q.main || Q.catOpen, combos = st.combos || [];
  const subs = Q.main ? [...new Set([...subOptions(Q.main), ...[...st.byDesc.values()].filter(a => a.main === Q.main && a.sub).map(a => a.sub)])].filter(x => x !== '代墊款回收').sort((a, b) => (st.subN.get(Q.main + '|' + b) || 0) - (st.subN.get(Q.main + '|' + a) || 0)) : [];
  const soon = Q.tripSoon ? `<button type="button" class="chip" data-act="qtripsoon">✈️ 算進${esc(Q.tripSoon.name || '旅行')}（出發前買的）</button>` : '';
  box.innerHTML = `${open && combos.length ? qRow('常用', combos.map(c => `<button type="button" class="chip" data-act="qcombo" data-m="${esc(c.main)}" data-v="${esc(c.sub)}" aria-pressed="${Q.main === c.main && Q.sub === c.sub}">${esc(c.sub)}</button>`).join('')) : ''}
    ${open ? qRow('分類', st.mains.map(m => chipBtn('qmain', m, Q.main === m)).join('')) : qRow('分類', chipBtn('qmain', Q.main, true) + '<button type="button" class="chip" data-act="qcatopen">換分類…</button>', guessed)}
    ${subs.length ? qRow('細項', subs.map(m => chipBtn('qsub', m, Q.sub === m)).join('')) : ''}
    <div id="q-budget">${quickBudget()}</div>
    ${acctRow}
    ${Q.trip ? qRow('旅行', `<button type="button" class="chip" data-act="qtoff">改回算進${esc(Q.trip.name || '旅行')}</button>`) : soon ? qRow('旅行', soon) : ''}`;
  guessReceipt();
}
// 常用範本：平常用台幣的；旅行中用外幣時只列這趟用外幣記過的（台幣金額不能直接當外幣）
const quickTpls = () => (qCur() ? Q.st.tripTpls.filter(t => t.trip === Q.trip.id && t.cur === qCur()) : Q.st.templates);
function renderTemplates() {
  const box = $('#q-tpl'), key = qCur() ? Q.trip.id + qCur() : 'TWD'; if (!box || box.dataset.key === key) return; box.dataset.key = key; const list = quickTpls();
  box.hidden = !list.length; box.innerHTML = list.map((t, i) => `<button type="button" class="chip" data-act="qtpl" data-i="${i}">${esc(t.desc)} <span class="num">${t.cur ? esc(E.curSym(t.cur)) : ''}${fmt(t.amount, 2)}</span></button>`).join('');
}
function applyTemplate(i) {
  const t = quickTpls()[i]; if (!t) return;
  if (Q.type !== 'Expense') { Q.type = 'Expense'; renderReceiptBtn(); } // 範本都是支出
  $('#q-amt').value = t.amount; $('#q-desc').value = t.desc; Q.account = t.account; Q.touched = true;
  if (t.cur) Q.tripCat = t.tripCat; else { Q.main = t.main; Q.sub = t.sub; }
  Q.picked = true; Q.catOpen = false;
  renderFx(); renderQuickCats(); saveDraft();
}
function saveQuick(again) {
  if (Q.reading) { toast('照片還在辨識，好了再按一次'); return; }
  const f = Object.fromEntries(new FormData($('#qform')));
  const amount = qCalc(f.amount);
  if (amount == null || isNaN(amount) || !amount) { toast(isNaN(amount) ? '金額的算式看不懂，再檢查一下' : '先輸入金額'); $('#q-amt').focus(); return; }
  if (amount < 0) { toast('金額算出來是負的，再檢查一下'); return; }
  const trip = tripOn() && (Q.type === 'Expense' || Q.type === 'Income') ? Q.trip : null;
  if (trip && Q.type === 'Expense' && !Q.tripCat) { toast('選一個類別（餐飲、交通…）'); $('#q-cats').scrollIntoView({ block: 'nearest' }); return; }
  if (trip && Q.type === 'Expense') { Q.main = '娛樂與個人享受'; Q.sub = '旅遊'; }
  if (Q.type === 'Expense' && !Q.main) { toast('選一個分類'); $('#q-cats').scrollIntoView({ block: 'nearest' }); return; }
  const detail = (S.config.detailMap || []).find(d => d.main === Q.main && d.sub === Q.sub) || (S.config.detailMap || []).find(d => d.main === Q.main);
  let share = f.myShare === '' || f.myShare == null ? null : qCalc(f.myShare);
  if (share != null && (isNaN(share) || share < 0 || share > amount)) { toast('我負擔金額要介於 0 和總金額之間'); return; }
  const foreign = Q.trip && Q.cur && Q.cur !== 'TWD' ? { cur: Q.cur, amt: amount, rate: +Q.trip.rate } : null;
  const twd = foreign ? Math.round(amount * foreign.rate) : amount;
  if (foreign && share != null) share = Math.round(share * foreign.rate);
  const sp = trip && splitOn() ? E.headSplit(twd, splitNow().me, splitPeople()) : null;
  if (trip && splitOn()) { if (!sp) { toast('分給誰至少點一個人'); return; } share = sp.mine; }
  const paidBy = trip && Q.type === 'Expense' && Q.paidBy || null;
  const who = paidBy ? { myShare: share, splits: null, splitWith: null } : sp ? { myShare: sp.mine, ...splitFields(sp.people) } : readWho($('#q-who'), twd, share, foreign && foreign.rate, foreign ? v => Math.round(v * foreign.rate) : null, foreign && foreign.cur);
  if (who.err) { toast(who.err); return; }
  share = who.myShare;
  const id = 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const body = { id, date: f.date || todayISO(), amount: twd, desc: (f.desc || '').trim(), account: Q.account, txType: Q.type, life: Q.type === 'Expense' ? 1 : 0,
    main: Q.type === 'Expense' ? Q.main : (Q.main || '收入'), sub: Q.sub || null, essential: Q.type === 'Expense' ? (detail?.essential || null) : null, fixed: Q.type === 'Expense' ? (detail?.fixed || null) : null,
    myShare: share, splitWith: who.splitWith, splits: who.splits, cardKey: Q.cardKey || null, createdAt: new Date().toISOString(), via: 'quick' };
  if (foreign) body.fx = foreign;
  if (trip && Q.type === 'Expense') Object.assign(body, { trip: trip.id, tripCat: Q.tripCat, essential: '非必要', fixed: '變動' });
  if (paidBy) { // 旅伴先付：只記我那份，算成我欠對方
    const mine = share != null ? share : twd;
    if (!(mine > 0)) { toast('我負擔金額是 0 的話就不用記這筆'); return; }
    Object.assign(body, { amount: mine, myShare: null, splits: null, splitWith: null, paidBy, paidTotal: share != null ? twd : null, account: '旅伴先付' });
    if (foreign) body.fx = { ...foreign, amt: Math.round(foreign.amt * mine / twd * 100) / 100 };
  }
  if (trip && Q.type === 'Income') Object.assign(body, { trip: trip.id, tripCat: '退稅／退款', main: '收入', sub: Q.sub || '退稅退款' });
  if (!Q.sameOk && S.manual.some(m => m.date === body.date && +m.amount === +body.amount && (m.desc || '').trim() === body.desc)) { Q.sameOk = true; toast(`${body.date.slice(5).replace('-', '/')} 已經記過一筆「${body.desc || body.main} ${fmt(body.amount)}」，確定要再記一次就再按一次`); return; }
  const inv = Q.invoice;
  if (inv && !Q.dupOk && S.manual.some(m => m.inv === inv.inv)) { Q.dupOk = true; toast('這張發票已經記過了，確定要再記一次就再按一次'); return; }
  if (inv) Object.assign(body, { inv: inv.inv, seller: inv.seller, items: inv.items.slice(0, 40).map(i => [i.name, i.qty, i.price]), via: 'receipt' });
  if (Q.type === 'Expense') body.receipt = foreign || paidBy ? 'none' : (Q.receipt || 'carrier');
  if (Q.photo && S.db.queuePhoto) body.photos = [`photos/${body.date.slice(0, 7)}/${id}.jpg`];
  if (!write('manual/' + id, body)) return;
  if (body.photos) keepPhoto(body.photos[0], Q.photo.b64);
  clearDraft(); const more = shared.list.length > 0;
  toast(paidBy ? `已記下 ${body.desc || body.tripCat}：${paidBy} 先付，你那份 NT$ ${fmt(body.amount)}` : `已記下 ${body.desc || body.tripCat || body.main} ${foreign ? fmt(amount) + ' ' + foreign.cur + ' ≈ NT$ ' + fmt(twd) : fmt(amount)}${body.photos ? '（含照片）' : ''}`, again || more ? null : { label: '修改', act: 'editrow', key: 'M|' + id });
  if (more) nextShared();
  else if (again) { $('#q-amt').value = ''; $('#q-desc').value = ''; $('#m-share').value = ''; $('#q-who').innerHTML = whoRow(); $('#q-more').open = false; // 分攤也要清掉，不然會帶到下一筆
    Q.main = Q.type === 'Income' ? '收入' : null; Q.sub = null; Object.assign(Q, { photo: null, invoice: null, sellerHit: null, dupOk: false, sameOk: false, receipt: 'carrier', rcptTouched: false, tripCat: null, paidBy: null, split: null, picked: false, guessed: false, catOpen: false }); renderFx(); renderPhotoBox(); renderQuickCats(); renderReceiptBtn(); $('#q-amt').focus(); }
  else closeSheet();
}

// ---------------------------------------------------------------- events
// 連點兩下的第二下：第一下已經把畫面換掉（視窗開關、換分頁），第二下會點到原本在後面的東西，不理它。
// 「再按一次確認」也不能被連點兩下直接帶過
function doubleTap(e, el) {
  if (!e.detail) return false; // 鍵盤或程式觸發的
  const now = Date.now(), near = now - TAP.t < 400 && Math.hypot(e.clientX - TAP.x, e.clientY - TAP.y) < 30;
  if (near && (TAP.swap >= TAP.t || (el.dataset.confirm && TAP.el === el))) return true;
  Object.assign(TAP, { t: now, x: e.clientX, y: e.clientY, el }); return false;
}
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-tab],[data-act]'); if (!t) return;
  if (doubleTap(e, t)) { e.preventDefault(); return; }
  if (t.dataset.tab) { goTab(t.dataset.tab); return; }
  if (Date.now() - (SW.done || 0) < 400 && t.closest('.swipe')) return; // 剛滑完，不當成點擊
  if (a0(t) === 'editrow') { const sw = t.closest('.swipe.open'); if (sw) { closeSwipe(sw); return; } }
  const a = t.dataset.act, d = t.dataset;
  if (a === 'reload') { location.reload(); return; }
  if (a === 'closesheet') { if (t.tagName === 'BUTTON') closeSheet(); else if (e.target === t && S.downOn === t) askClose(true); return; } // 從視窗裡拖到外面放開，不算點外面
  const months = monthsAvailable();
  if (a === 'mprev' || a === 'mnext') { const i = months.indexOf(S.month) + (a === 'mprev' ? -1 : 1); if (months[i]) { S.month = months[i]; render(); } }
  else if (a === 'setmonth') { if (months.includes(d.m)) { S.month = d.m; render(); } }
  else if (a === 'flowyear') { S.flowYear = d.y; render(); }
  else if (a === 'catfilter') openList('cat:' + d.cat);
  else if (a === 'alllist') openList('all');
  else if (a === 'gomonth') { if (d.to === '@health') { sheetHealth(); return; } if (monthsAvailable().includes(d.m)) S.month = d.m; closeAll(); if (d.to === S.tab) render(); else goTab(d.to); }
  else if (a === 'healthfix') { // 刪之前再確認一次現在還是有問題的那筆（同步後順序可能變了）
    const x = health().find(x => x.kind === d.k && String(x.id ?? x.index) === d.id); if (!x) { reopen(); return; } if (!confirmTwice(t, '再按一次刪掉')) return;
    const m = x.kind === 'debt' ? null : manualById(x.id), ph = m ? photosOf(m) : [];
    const r = x.kind === 'debt' ? { was: snap(['config/main']), ok: saveConfig({ debts: S.config.debts.filter((_, i) => i !== x.index) }) } : change([['manual/' + (m._id || m.id), null]]);
    const drop = () => ph.forEach(p => S.db.deletePhoto(p).catch(() => {})); reopen(); if (!r.ok) return;
    if (x.kind === 'shell') { drop(); toast('已刪掉'); } else doneUndo('已刪掉', r.was, ph.length ? drop : null); // 空的那筆本來就存不回去，不給復原
  }
  else if (a === 'filter') { S.filter = d.f; render(); }
  else if (a === 'scope') { S.scope = d.v; renderListBody(); }
  else if (a === 'caltoggle') { try { localStorage.setItem('fin.cal', calOn() ? '0' : '1'); } catch (_) {} render(); }
  else if (a === 'calday') {
    if (!d.has) { sheetQuick({ date: d.d }); return; }
    if (S.filter !== 'all' || S.q) { S.filter = 'all'; S.q = ''; render(); }
    const el = document.getElementById('day-' + d.d); if (el) { const top = ($('header.top') || {}).offsetHeight || 0; window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - top - 6, behavior: 'smooth' }); fabShow(true); }
  }
  else if (a === 'editrow') { if (t.closest('.toast')) $('#toast-root').innerHTML = ''; sheetEditRow(d.key); }
  else if (a === 'editbank') sheetEditBank(d.key);
  else if (a === 'saverow') saveRow(d.key);
  else if (a === 'savebank') saveBank(d.key);
  else if (a === 'resetrow') { const r = change([['ovr/' + d.id, null]]); if (r.ok) { closeSheet(); doneUndo('已改回原本的', r.was); } }
  else if (a === 'undo') runUndo();
  else if (a === 'addmanual' || a === 'quick') sheetQuick();
  else if (a === 'qtpl') applyTemplate(+d.i);
  else if (a === 'qmain') { if (Q.main !== d.v) { Q.main = d.v; Q.sub = null; } Q.picked = true; Q.catOpen = false; renderQuickCats(); saveDraft(); }
  else if (a === 'qcombo') { Q.main = d.m; Q.sub = d.v; Q.picked = true; Q.catOpen = false; renderQuickCats(); saveDraft(); }
  else if (a === 'qcatopen') { Q.catOpen = true; renderQuickCats(); }
  else if (a === 'qsub') { Q.sub = Q.sub === d.v ? null : d.v; Q.picked = true; renderQuickCats(); saveDraft(); }
  else if (a === 'qacct') { if (d.v === '__other') { $('#q-acct-box').hidden = false; $('#q-acct-sel').focus(); } else { Q.account = d.v; Q.touched = true; renderQuickCats(); saveDraft(); } }
  else if (a === 'qday') pickDay(d.v);
  else if (a === 'qtype') { Q.type = d.v; Q.sub = d.v === 'Income' && tripOn() ? '退稅退款' : null; if (d.v === 'Income') Q.main = '收入'; else { Q.main = null; Q.picked = false; guessFromDesc(); } renderQuickCats(); renderReceiptBtn(); saveDraft(); }
  else if (a === 'qrcpt') { const R = E.RECEIPTS; Q.receipt = R[(R.indexOf(Q.receipt) + 1) % R.length]; Q.rcptTouched = true; renderReceiptBtn(); toast(RECEIPT_TIP[Q.receipt]); }
  else if (a === 'qsave') saveQuick(d.again === '1');
  else if (a === 'qsplit') tapSplit(d.v);
  else if (a === 'phototo') photoTo(d.id);
  else if (a === 'shareskip') { clearDraft(); nextShared(); }
  else if (a === 'qop') {
    const inp = $('#q-amt'); if (!inp) return;
    if (d.v === 'del') inp.value = inp.value.slice(0, -1);
    else if (d.v === '000') { const n = /[\d.]+$/.exec(inp.value); if (n) inp.value += /\./.test(n[0]) ? '.000' : '000'; } // 450.000 再補要變 450.000.000
    else { const v = inp.value; inp.value = /[+\-*/]$/.test(v) && /[+\-*/]/.test(d.v) ? v.slice(0, -1) + d.v : v + d.v; }
    inp.dispatchEvent(new Event('input')); inp.focus({ preventScroll: true });
  }
  else if (a === 'qcur') { if (Q.trip) { Q.cur = Q.cur === 'TWD' ? (Q.trip.cur || 'JPY') : 'TWD'; renderFx(); renderReceiptBtn(); } }
  else if (a === 'qtcat') { Q.tripCat = Q.tripCat === d.v ? null : d.v; Q.picked = true; renderQuickCats(); saveDraft(); }
  else if (a === 'qpaid') {
    let v = d.v; if (v === '__other') { v = E.whoName(prompt('誰先付的？（名字）') || ''); if (!v) return; }
    Q.paidBy = v && v !== ME ? v : null; renderQuickCats(); renderReceiptBtn();
  }
  else if (a === 'qtripsoon') { if (Q.tripSoon) { Q.trip = Q.tripSoon; Q.soonOn = true; Q.tripOff = false; Q.cur = 'TWD'; Q.picked = false; guessFromDesc(); renderFx(); renderQuickCats(); renderReceiptBtn(); } }
  else if (a === 'qtoff') { Q.tripOff = !Q.tripOff; Q.picked = false; guessFromDesc(); renderQuickCats(); renderReceiptBtn(); }
  else if (a === 'triplanded' || a === 'tripunland') {
    if (a === 'triplanded' && !confirmTwice(t, '再按一次：之後記的帳不算進旅行')) return;
    const list = E.tripList(S.config).map(x => x.id === d.id ? { ...x, landedAt: a === 'triplanded' ? new Date().toISOString() : null } : x); if (saveConfig({ trips: list, trip: null })) toast(a === 'triplanded' ? '歡迎回家！之後記的帳會算回日常' : '已取消，記帳會繼續算進旅行');
  }
  else if (a === 'tripedit') sheetTrip(d.id);
  else if (a === 'tripsave') saveTrip();
  else if (a === 'triprows') sheetTripRows(d.id);
  else if (a === 'tripview') sheetTripView(d.id);
  else if (a === 'tripdel') { if (!confirmTwice(t, '再按一次刪除')) return; await saveTrips(E.tripList(S.config).filter(x => x.id !== d.id), '已刪除'); }
  else if (a === 'toggledup') {
    const o = S.ovr.find(x => x.kind === 'app' && x.key === d.key);
    const body = { ...(o || { kind: 'app', key: d.key }), exclude: o && o.exclude ? null : '重複', updatedAt: new Date().toISOString() }; delete body._id;
    if (await write('ovr/' + hashId('a', d.key), body)) { closeSheet(); toast(body.exclude ? '已標記為重複，不再計入' : '已取消重複標記'); }
  }
  else if (a === 'copyrow') { document.querySelectorAll('.swipe.open').forEach(closeSwipe); copyRow(d.key); }
  else if (a === 'auditok') { if (await write('ovr/' + hashId('k', d.key), { kind: 'auditok', key: d.key, createdAt: new Date().toISOString() })) toast('好，這筆不會再列出來'); }
  else if (a === 'einvadd') einvQuick(d.inv);
  else if (a === 'einvign') { if (await write('ovr/' + hashId('e', d.inv), { kind: 'einv', inv: d.inv, action: 'ignore', createdAt: new Date().toISOString() })) toast('已忽略'); }
  else if (a === 'einvskip') { const r = change([['ovr/' + hashId('k', d.id), { kind: 'einvskip', sellerId: d.id, seller: d.n, createdAt: new Date().toISOString() }]]); if (r.ok) doneUndo(`${d.n}的發票以後都不用對`, r.was); }
  else if (a === 'einvunskip') { const r = change([['ovr/' + d.id, null]]); if (r.ok) doneUndo('這家的發票會再拿來對帳', r.was); }
  else if (a === 'einvfix') { // 帳上打錯金額：改成發票的金額，順便對上
    const x = (S.res.einv || []).find(e => e.inv === d.inv), row = S.res.app.find(r => r.key === d.key), m = row && manualById(row.manualId); if (!x || !m) return; const body = { ...m, amount: x.total }; delete body._id;
    const r = change([['manual/' + row.manualId, body], ['ovr/' + hashId('e', d.inv), { kind: 'einv', inv: d.inv, action: 'link', key: d.key, createdAt: new Date().toISOString() }]]); if (r.ok) doneUndo(`${m.desc || '這筆'}改成 ${fmt(x.total)}`, r.was);
  }
  else if (a === 'carriernone') {
    const L = new Map(S.res.ledger.map(r => [r.key, r])), rows = (S.res.einvMissing || []).map(k => L.get(k)).filter(r => r && r.month === d.m && manualById(r.manualId)); if (!rows.length || !confirmTwice(t, `再按一次，${rows.length} 筆都改成無發票`)) return;
    const r = change(rows.map(x => { const body = { ...manualById(x.manualId), receipt: 'none' }; delete body._id; return ['manual/' + x.manualId, body]; })); if (r.ok) doneUndo(`${r.ok} 筆改成無發票了`, r.was);
  }
  else if (a === 'einvundo') { const o = S.ovr.find(x => x.kind === 'einv' && x.inv === d.inv); if (o) doneUndo('已改回待處理', change([['ovr/' + o._id, null]]).was); }
  else if (a === 'einvlink') { if (await write('ovr/' + hashId('e', d.inv), { kind: 'einv', inv: d.inv, action: 'link', key: d.key, createdAt: new Date().toISOString() })) toast('已對上，帳上那筆會補上店名'); }
  else if (a === 'einvnot') { const o = S.ovr.find(x => x.kind === 'einv' && x.inv === d.inv); const keys = [...new Set([...(o && o.action === 'nosuggest' ? o.keys || [] : []), d.key])]; if (await write('ovr/' + hashId('e', d.inv), { kind: 'einv', inv: d.inv, action: 'nosuggest', keys, createdAt: new Date().toISOString() })) toast('好，這張改列帳上找不到'); }
  else if (a === 'qphotodel') { Object.assign(Q, { photo: null, invoice: null, sellerHit: null, rcptTouched: false }); renderPhotoBox(); guessReceipt(); }
  else if (a === 'viewphoto') sheetPhoto(d.path, d.local === '1', d.mid ? photosOf(manualById(d.mid)) : null);
  else if (a === 'photodel') {
    if (!confirmTwice(t, '刪除？')) return;
    const cur = manualById(d.mid); if (!cur) return; const body = { ...cur }; delete body._id;
    body.photos = photosOf(cur).filter(p => p !== d.path); delete body.photo; if (!body.photos.length) delete body.photos;
    if (await write('manual/' + d.mid, body)) { S.db.deletePhoto(d.path).catch(() => {}); refreshManualPhoto(d.mid); toast('照片已刪除'); }
  }
  else if (a === 'delmanual') { if (t.dataset.confirm) { const m = manualById(d.id), ph = photosOf(m), r = change([['manual/' + d.id, null]]); closeSheet(); if (r.ok) doneUndo(`已刪除 ${(m && m.desc) || '這筆'}`, r.was, ph.length ? () => ph.forEach(p => S.db.deletePhoto(p).catch(() => {})) : null); } else { t.dataset.confirm = '1'; t.textContent = '再按一次確認刪除'; } }
  else if (a === 'pairok' || a === 'pairset') { if (await write('ovr/' + hashId('p', d.a + '>' + d.c), { kind: 'cardmatch', appKey: d.a, cardKey: d.c, createdAt: new Date().toISOString() })) { closeSheet(); toast('已配對'); } }
  else if (a === 'pairpick') sheetPair(d.side, d.key, d.pre ? [d.pre] : null);
  else if (a === 'pairmulti') {
    const keys = [...document.querySelectorAll('#pairform input:checked')].map(i => i.value);
    if (!keys.length) { toast('至少選一筆 APP 紀錄'); return; }
    const adj = $('#pair-adjust'); const body = { kind: 'cardmatch', appKeys: keys, cardKey: d.c, adjust: !!(adj && adj.checked && !$('#adjbox').hidden), createdAt: new Date().toISOString() };
    if (await write('ovr/' + hashId('p', d.c), body)) { closeSheet(); toast(keys.length > 1 ? `已把 ${keys.length} 筆合併配對` : '已配對'); }
  }
  else if (a === 'unpair') { const r = change([['ovr/' + d.id, null]]); if (r.ok) doneUndo('已取消配對，兩邊回到待處理', r.was); }
  else if (a === 'pairall') {
    const sug = S.res.recon.filter(x => x.month === S.month && x.status === '需人工確認');
    const ok = await Promise.all(sug.map(x => write('ovr/' + hashId('p', x.card.key), { kind: 'cardmatch', appKeys: [x.app.key], cardKey: x.card.key, createdAt: new Date().toISOString() })));
    toast(`已確認 ${ok.filter(Boolean).length} 筆`);
  }
  else if (a === 'sharefrac') {
    const box = t.closest('.chips'), from = box.dataset.grossFrom;
    const gross = from === 'q-amt' ? amtOf$('#q-amt') : from ? E.calcAmount(($('#' + from) || {}).value) || 0 : +box.dataset.gross;
    const cents = from === 'q-amt' && qCur() && !E.ZERO_DEC.includes(qCur()) ? 100 : 1;
    const inp = $('#f-share') || $('#m-share'); if (inp && gross) inp.value = Math.round(gross * +d.f * cents) / cents;
  }
  else if (a === 'evenall') { // 編輯旅行的帳：照這趟的旅伴人數分好
    const trip = E.tripById(S.config, d.id), box = t.closest('.chips'), from = box.dataset.grossFrom, gross = from ? E.calcAmount(($('#' + from) || {}).value) || 0 : +box.dataset.gross;
    const x = gross > 0 && trip ? E.headSplit(gross, +trip.heads || 1, E.tripMates(trip)) : null; if (!x) { toast('先填總金額'); return; }
    $('#f-share').value = x.mine; $('#f-who').innerHTML = x.people.map(p => whoRow(p.who, p.amt)).join('');
  }
  else if (a === 'settle') sheetSettle(d.key, d.w || null);
  else if (a === 'person') sheetPerson(d.n, d.ctx || null);
  else if (a === 'settleundo') {
    const x = E.settleHistory(S.res, S.ovr).find(x => x.id === d.k); if (!x || !confirmTwice(t, '再按一次')) return;
    const r = change(x.ids.map(id => ['ovr/' + id, null])); reopen(); if (r.ok) doneUndo(`已撤銷，${x.ids.length} 筆改回還沒收付`, r.was);
  }
  else if (a === 'settletext') sheetSettleText(d.n, d.ctx || null);
  else if (a === 'textcopy' || a === 'textshare') {
    const text = $('#st-text').value;
    if (a === 'textshare') { navigator.share({ text }).catch(() => {}); return; } // 按取消也會走到 catch，不用提醒
    let ok = true; try { await navigator.clipboard.writeText(text); } catch (e) { const el = $('#st-text'); el.focus(); el.select(); ok = document.execCommand('copy'); }
    toast(ok ? '已複製，貼到 LINE 就可以' : '複製不了，請長按文字自己選取');
  }
  else if (a === 'netperson') sheetNet(d.n, d.id);
  else if (a === 'paysettle') sheetPaySettle(d.key);
  else if (a === 'netoffset' || a === 'netclear') {
    const tt = E.tripById(S.config, d.id); const n = tt && E.tripNet(S.res, tt).find(x => x.who === d.n); if (!n) return;
    const clear = a === 'netclear', left = Math.round(Math.abs(n.net));
    const msg = clear ? `再按一次確認：${n.offset > 0.5 ? `互抵 ${fmt(Math.round(n.offset))}，` : ''}${n.net > 0 ? `${d.n} 用${d.how === 'bank' ? '轉帳' : '現金'}給了你 ${fmt(left)}` : `你用${d.how === 'bank' ? '轉帳' : '現金'}給了 ${d.n} ${fmt(left)}`}` : `再按一次確認：跟 ${d.n} 互抵 ${fmt(Math.round(n.offset))}`;
    if (!confirmTwice(t, msg)) return;
    const r = writeNet(d.n, d.id, clear, d.how); if (!r.ok) return;
    closeSheet(); doneUndo(clear ? `跟 ${d.n} 結清了` : `跟 ${d.n} 互抵 ${fmt(Math.round(n.offset))}`, r.was);
  }
  else if (a === 'paypick' || a === 'paycash' || a === 'paywire') {
    const p = (S.res.payables || []).find(x => x.key === d.p); if (!p) return;
    const amt = E.calcAmount($('#ps-amt').value); if (!(amt > 0)) { toast('請填還的金額'); return; }
    const txKey = a === 'paypick' ? d.t : (a === 'paycash' ? 'cash:' : 'bank:') + Date.now().toString(36);
    const r = change([settleOp('paysettle', d.p, p.who, txKey, amt, new Date().toISOString())]); if (r.ok) { closeSheet(); doneUndo(`已記錄還給 ${p.who} ${fmt(amt)}`, r.was); }
  }
  else if (a === 'settleall') {
    const g = E.peopleOwe(S.res.receivables, r => r.open > 0.5 && (!d.ctx || r.trip === d.ctx)).find(x => x.who === d.n); if (!g) return;
    const its = g.items.filter(i => i.open > 0.5).sort((x, y) => x.recv.date.localeCompare(y.recv.date)), how = { bank: '這筆轉帳', wire: '轉帳', cash: '現金' }[d.how];
    let left = d.how === 'bank' ? +d.left : Infinity; const total = Math.min(g.open, left);
    if (!confirmTwice(t, `再按一次確認：${d.n} 用${how}還了 ${fmt(total)}${total < g.open - 0.5 ? `（還差 ${fmt(g.open - total)}）` : `（${its.length} 筆全部）`}`)) return;
    const now = new Date().toISOString(), stamp = Date.now().toString(36), ops = [];
    its.forEach((i, k) => { const amount = Math.round(Math.min(i.open, left) * 100) / 100; if (!(amount > 0.004)) return; left -= amount;
      ops.push(settleOp('settle', i.recv.key, d.n, d.how === 'bank' ? d.t : d.how === 'wire' ? 'bank:' + stamp : 'cash:' + stamp + k, amount, now)); });
    const r = change(ops); closeSheet(); if (r.ok) doneUndo(`已記錄 ${d.n} 還了 ${fmt(total)}（${r.ok} 筆）`, r.was);
  }
  else if (a === 'itemsplit') {
    const box = $('#f-items'); const r = readItems(); if (!box || !r) return;
    if (r.err) { toast(r.err); return; }
    const sp = E.itemSplit(r.items, +box.dataset.total, +box.dataset.gross, +box.dataset.rate || 1, ME);
    if (!sp) { toast('品項金額加起來是 0，先填單價'); return; }
    if (!sp.people.length) { toast('品項都沒有標別人，整筆都是你的'); return; }
    $('#f-share').value = sp.mine;
    $('#f-who').innerHTML = sp.people.map(p => whoRow(p.who, p.amt)).join('');
    const gap = Math.abs(sp.bill - sp.itemsTotal) >= 1;
    toast(`已按品項填好：我 ${fmt(sp.mine)}・${sp.people.map(p => `${p.who} ${fmt(p.amt)}`).join('・')}${gap ? '（沒標人的折扣、稅或對不上的差額，按比例分給每個人）' : ''}，按儲存才會寫入`);
  }
  else if (a === 'whoadd') { const box = t.closest('.whofield').querySelector('.whobox'); box.insertAdjacentHTML('beforeend', whoRow()); box.lastElementChild.querySelector('.who-n').focus(); }
  else if (a === 'whodel') { const box = t.closest('.whobox'); t.closest('.whorow').remove(); if (!box.querySelector('.whorow')) box.insertAdjacentHTML('beforeend', whoRow()); }
  else if (a === 'whopick') {
    const box = t.closest('.whofield').querySelector('.whobox');
    if ([...box.querySelectorAll('.who-n')].some(i => E.whoName(i.value) === d.n)) return;
    const empty = [...box.querySelectorAll('.who-n')].find(i => !i.value.trim());
    if (empty) empty.value = d.n; else box.insertAdjacentHTML('beforeend', whoRow(d.n));
  }
  else if (a === 'settlepick' || a === 'settlecash' || a === 'settlewire') {
    let amt = E.calcAmount($('#st-amt').value); if (!(amt > 0)) { toast('請填收回金額'); return; }
    if (a === 'settlepick') amt = Math.min(amt, +d.left); // 那筆轉帳還沒對到的只剩這麼多
    const txKey = a === 'settlepick' ? d.t : (a === 'settlecash' ? 'cash:' : 'bank:') + Date.now().toString(36);
    const r = change([settleOp('settle', d.r, d.w, txKey, amt, new Date().toISOString())]); if (r.ok) { closeSheet(); doneUndo(`已記錄收回 ${fmt(amt)}`, r.was); }
  }
  else if (a === 'ignore') { if (await write('ovr/' + hashId('i', d.key), { kind: 'cardignore', key: d.key, createdAt: new Date().toISOString() })) { closeSheet(); toast('已忽略'); } }
  else if (a === 'cardadd') { const c = S.res.card.find(x => x.key === d.key); if (c) sheetQuick({ date: c.date, amount: c.amount, desc: c.merchant, account: S.config.cardAccount || '玉山 unicard', cardKey: c.key }); }
  else if (a === 'nwfill') { const s = nwSuggest(S.month); for (const [k] of NW_FIELDS) { if (k === 'h' || s[k] == null) continue; const el = document.getElementById('nw-' + k); if (el && el.value === '') el.value = Math.round(s[k]); } toast('已帶入空白欄位的建議值'); }
  else if (a === 'nwsave') {
    const f = Object.fromEntries(new FormData($('#nwform'))); const body = { status: f.status, updatedAt: new Date().toISOString() };
    for (const [k] of NW_FIELDS) { if (k === 'h') continue; const v = String(f[k] || '').replace(/,/g, '').trim(); if (v !== '' && !isNaN(+v)) body[k] = LIAB.includes(k) ? -Math.abs(+v) : +v; }
    if (await write('nw/' + S.month, body)) toast('快照已儲存');
  }
  else if (a === 'debtedit') sheetDebt(+d.i);
  else if (a === 'debtsave') saveDebt(+d.i, false);
  else if (a === 'debtdel') { if (t.dataset.confirm) saveDebt(+d.i, true); else { t.dataset.confirm = '1'; t.textContent = '再按一次確認刪除'; } }
  else if (a === 'ghsave') {
    const f = Object.fromEntries(new FormData($('#ghform')));
    const cfg = { owner: f.owner.trim(), repo: f.repo.trim(), token: f.token.trim() || (ghSettings() || {}).token };
    if (!cfg.owner || !cfg.repo || !cfg.token) { toast('三個欄位都要填'); return; }
    t.disabled = true; t.textContent = '連線中…';
    try { await new window.GitStore(cfg).checkAccess(); try { localStorage.setItem(GH_KEY, JSON.stringify(cfg)); } catch (_) { toast('瀏覽器不允許儲存設定'); return; } location.reload(); }
    catch (err) { if (t.closest('.sheet')) sheetToken(err.message); else renderSetup(err.message); }
  }
  else if (a === 'ghfix') sheetToken();
  else if (a === 'ghlogout') { const left = S.db ? S.db.pendingOps().length : 0; if (t.dataset.confirm) { try { localStorage.removeItem(GH_KEY); clearDraft(); if (S.db) await S.db.cache.clear(); await caches.delete(SHARE_BOX); } catch (_) {} location.reload(); } else { t.dataset.confirm = '1'; t.textContent = left ? `還有 ${left} 筆沒上傳，再登入同一個 repo 會補傳。確認登出？` : '確認登出？（資料仍在 GitHub）'; } }
  else if (a === 'syncnow') { await S.db.retry(); await S.db.refresh(); toast(S.syncState === 'synced' && !S.db.dirty.size ? '已同步' : '還沒同步成功：' + (S.syncDetail || STATUS_ZH[S.syncState] || '請稍後再試')); }
  else if (a === 'backup') {
    const blob = new Blob([JSON.stringify({ app: 'finance-ledger', exportedAt: new Date().toISOString(), docs: S.db.exportAll() })], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const el = document.createElement('a'); el.href = url; el.download = `finance-backup-${todayISO()}.json`; document.body.appendChild(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  else if (a === 'catadd') {
    const f = Object.fromEntries(new FormData($('#catform'))); const sub = (f.sub || '').trim();
    if (!sub) { toast('請輸入細項名稱'); return; }
    const dm = [...(S.config.detailMap || [])];
    if (dm.some(d => d.main === f.main && d.sub === sub)) { toast('這個細項已經有了'); return; }
    dm.push({ main: f.main, sub, essential: f.essential, fixed: f.fixed, custom: true });
    if (saveConfig({ detailMap: dm })) { $('#c-sub').value = ''; toast(`已新增「${f.main}・${sub}」`); }
  }
  else if (a === 'catdel') {
    const used = S.res.app.some(r => r.main === d.main && r.sub === d.sub);
    if (used && !t.dataset.confirm) { t.dataset.confirm = '1'; toast('已有紀錄用這個細項，再按一次 ✕ 仍會刪除（舊紀錄保留原本的細項名稱）'); return; }
    const dm = (S.config.detailMap || []).filter(x => !(x.custom && x.main === d.main && x.sub === d.sub));
    if (saveConfig({ detailMap: dm })) toast('已刪除');
  }
  else if (a === 'cashswap') { // 換外幣的錢：記在那趟旅行，再按一次「取消」拿掉
    const trips = E.tripList(S.config).map(x => (x.id === d.id ? { ...x, cashPaid: d.m ? { month: d.m, twd: +d.amt } : null } : x)); if (saveConfig({ trips, trip: null })) toast(d.m ? '已從錢包扣掉換外幣的錢' : '已取消');
  }
  else if (a === 'cashgap') {
    const m = S.month; const last = new Date(+m.slice(0, 4), +m.slice(5), 0).getDate();
    const id = 'm' + Date.now().toString(36) + 'cash';
    const ok = write('manual/' + id, { id, date: `${m}-${String(last).padStart(2, '0')}`, amount: +d.amt, desc: '現金差額（錢包盤點）', account: '現金', txType: 'Expense', life: 1, main: '現金差額', sub: '未記帳現金', essential: '非必要', fixed: '變動', createdAt: new Date().toISOString(), via: 'cashcheck' });
    if (ok) toast(`已把 ${fmt(+d.amt)} 記成現金差額`);
  }
  else if (a === 'pjsave') {
    const f = Object.fromEntries(new FormData($('#pjform'))); const n = v => { const x = String(v || '').replace(/,/g, '').trim(); return x === '' || isNaN(+x) ? null : +x; };
    if (saveConfig({ projection: { bonus: n(f.bonus), monthlyIncome: n(f.monthlyIncome) } })) toast('已更新年度預估');
  }
  else if (a === 'itemadd') { $('#f-items').insertAdjacentHTML('beforeend', itemRow()); $('#f-items .itemrow:last-child .it-n').focus(); renderItemsSum(); }
  else if (a === 'itemdel') { t.closest('.itemrow').remove(); renderItemsSum(); }
  else if (a === 'spendinfo') sheetSpendInfo();
  else if (a === 'fixedadd' || a === 'fixeduse') { // 帶入上次那筆，改一下金額就能存；一項有好幾筆時先問是哪一筆
    const x = E.fixedPending(S.res.ledger, MC(S.month), S.month, todayISO()).find(x => x.name === d.n); if (!x) return;
    if (a === 'fixedadd' && x.recent.length > 1) { sheetFixedPick(x); return; }
    const r = a === 'fixeduse' ? x.recent.find(r => r.key === d.key) : x.recent[0]; closeAll();
    sheetQuick(r ? { amount: r.gross ?? r.amount, desc: r.desc || x.name, main: r.main, prevSub: r.sub, account: r.account || null, receipt: 'none' } : { main: x.main, prevSub: x.subs[0] || null, receipt: 'none' });
  }
  else if (a === 'spendedit') sheetSpendPlan();
  else if (a === 'spendadd') { const box = $('#fixedrows'); box.insertAdjacentHTML('beforeend', S.fixedRow({}, box.children.length)); }
  else if (a === 'spendrm') { t.closest('[data-frow]').remove(); }
  else if (a === 'spendsave') {
    const monthPlan = readSpendPlan();
    const monthOverrides = freezePast({ goal: monthPlan.goal });
    if (saveConfig({ monthPlan, monthOverrides })) { closeSheet(); toast('已儲存'); }
  }
  else if (a === 'monthov') sheetMonthOverride(S.month);
  else if (a === 'monthovsave') saveMonthOverride(d.m);
  else if (a === 'monthovclear') saveMonthOverride(S.month, true);
  else if (a === 'budgetedit') sheetBudget();
  else if (a === 'budgetlist') openList('budget:' + d.name);
  else if (a === 'budgetadd') { const box = $('#budgetrows'); const i = box.children.length; box.insertAdjacentHTML('beforeend', S.budgetRow({}, i)); }
  else if (a === 'budgetrm') { t.closest('[data-row]').remove(); }
  else if (a === 'budgetsave') {
    const budgets = readBudgetRows(); const num = id => +String(($(id) || {}).value || '').replace(/,/g, '') || 0;
    const daily = num('#mp-daily'), extra = num('#mp-extra'), allowanceSub = (($('#mp-allow') || {}).value || '').trim() || '伴侶餐費';
    const mealPlan = daily > 0 ? { ...(S.config.mealPlan || {}), daily, extra, allowanceSub, allowanceKeywords: [allowanceSub] } : null;
    const monthOverrides = freezePast({ budgets, mealPlan });
    if (saveConfig({ budgets, mealPlan, monthOverrides })) { closeSheet(); toast('預設已儲存（過去月份保留原本的額度）'); }
  }
  else if (a === 'mealdays') sheetMealDays();
  else if (a === 'stocksync') syncStocks(true);
  else if (a === 'sbforce') { if (confirmTwice(t, '再按一次：用這台的蓋掉備份')) backupStockClaude(true); }
  else if (a === 'restorego') runRestore();
  else if (a === 'impcancel') { S.import = null; render(); }
  else if (a === 'impforce') { const x = S.import && S.import.items.find(i => i.id === t.dataset.id && i.state === '待確認'); if (x && confirmTwice(t, '確定覆蓋？再按一次')) { x.state = '更新'; x.forced = true; render(); } }
  else if (a === 'impgo') runImport();
  else if (a === 'delraw') { if (t.dataset.confirm) { const r = change([['raw/' + d.id, null]]); if (r.ok) doneUndo('已刪除匯入的檔案', r.was); } else { t.dataset.confirm = '1'; t.textContent = '確認刪除？'; } }
  else if (a === 'delovr') { const r = change([['ovr/' + d.id, null]]); if (r.ok) doneUndo('已移除規則', r.was); }
});
document.addEventListener('change', e => {
  if (e.target.dataset && e.target.dataset.other) { const o = document.getElementById(e.target.dataset.other); if (o) { o.hidden = e.target.value !== '__other'; if (!o.hidden) o.focus(); } }
  if (e.target.id === 'month-select') { S.month = e.target.value; render(); }
  if (e.target.id === 'restore-file' && e.target.files[0]) { restoreBackup(e.target.files[0]); e.target.value = ''; }
  if (e.target.id === 'pick-dir' || e.target.id === 'pick-files') { if (e.target.files.length) handleFiles(e.target.files); }
  if (e.target.id === 'einv-file') { if (e.target.files[0]) importEinvoiceFile(e.target.files[0]); e.target.value = ''; }
});
document.addEventListener('input', e => {
  if (e.target.id === 'list-search') { S.q = e.target.value; renderListBody(); }
  else if (e.target.closest && e.target.closest('#nwform')) markUnsaved();
});
document.addEventListener('compositionstart', e => { if (e.target.closest && e.target.closest('#view')) S.composing = true; });
document.addEventListener('compositionend', e => {
  if (!S.composing) return; S.composing = false;
  if (e.target.id === 'list-search') { S.q = e.target.value; renderListBody(); }
  if (S.renderLater) { S.renderLater = false; render(); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !watcher) closeTop(); }); // 有 CloseWatcher 的瀏覽器由它處理
document.addEventListener('dragover', e => { const d = e.target.closest && e.target.closest('#drop'); if (d) { e.preventDefault(); d.classList.add('over'); } });
document.addEventListener('dragleave', e => { const d = e.target.closest && e.target.closest('#drop'); if (d) d.classList.remove('over'); });
document.addEventListener('drop', e => { const d = e.target.closest && e.target.closest('#drop'); if (d) { e.preventDefault(); d.classList.remove('over'); if (e.dataTransfer.files.length) handleFiles(e.dataTransfer.files); } });

if ('serviceWorker' in navigator) {
  const sw = navigator.serviceWorker; let had = !!sw.controller; // 還沒有＝第一次安裝，那一次 controllerchange 不是換新版
  // 問背景程式是哪一版：畫面已經是新版的話就不用再重新載入
  const swVersion = () => new Promise(ok => { const c = new MessageChannel(); c.port1.onmessage = e => ok(e.data); setTimeout(() => ok(null), 800); if (sw.controller) sw.controller.postMessage('version', [c.port2]); else ok(null); });
  sw.addEventListener('controllerchange', async () => { const first = !had; had = true; const v = await swVersion(); if (v ? v !== APP_VERSION : !first) reloadSoon(); });
  let checked = Date.now();
  const check = () => sw.register('./sw.js', { updateViaCache: 'none' }).then(reg => reg.update()).catch(() => {});
  check();
  // App 常常好幾天沒真的關掉：切回來時超過一小時沒檢查，就看一下有沒有新版
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - checked > 3600e3) { checked = Date.now(); check(); } });
}
boot();
// 網頁字型等畫面出來再載。放在 index.html 的 <head> 會擋住整頁：Google 那邊慢幾秒，App 就空白幾秒
requestAnimationFrame(() => setTimeout(() => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;500;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap'; document.head.appendChild(l); }, 0));
})();
