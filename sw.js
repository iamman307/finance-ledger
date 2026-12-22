/* 家計帳簿 1.26.0 — app shell cache only; ledger data is never cached by the service worker. */
const CACHE = 'finance-ledger-1.26.0';
const ASSETS = ['./', './index.html', './engine.js?v=1.26.0', './store.js?v=1.26.0', './app.js?v=1.26.0', './manifest.webmanifest', './icon.svg', './icon-192.png', './jsQR.js?v=1.26.0'];
// 畫面用來確認自己是不是最新版（是的話就不用重新載入）
self.addEventListener('message', e => { if (e.data === 'version' && e.ports[0]) e.ports[0].postMessage(CACHE.replace('finance-ledger-', '')); });
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' })))).then(checkShell).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('finance-ledger-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return; // GitHub API, fonts, CDN: straight to network
  if (req.mode === 'navigate') { e.respondWith(openPage(req)); return; }
  e.respondWith(caches.match(req).then(r => r || fetch(req)));
});
// 剛發版時 CDN 可能還給舊的 index.html：版本對不起來就當作安裝失敗，下次打開再裝，不要存進去
async function checkShell() {
  const v = CACHE.replace('finance-ledger-', ''), r = await (await caches.open(CACHE)).match('./index.html');
  if (!r || !(await r.text()).includes('app.js?v=' + v)) { await caches.delete(CACHE); throw new Error('index.html 不是 ' + v); }
}
// 開啟頁面：先用網路上最新的；訊號差（超過 1.2 秒）或沒網路就先用存好的，不要讓人乾等
function openPage(req) {
  return new Promise(ok => {
    const shell = () => caches.match('./index.html'), t = setTimeout(() => shell().then(r => r && ok(r)), 1200);
    fetch(req).then(r => { clearTimeout(t); if (r.ok) ok(r); else shell().then(c => ok(c || r)); }, () => { clearTimeout(t); shell().then(c => ok(c || Response.error())); });
  });
}
