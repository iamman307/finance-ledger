// 裝在主畫面的樣子：真的 service worker（localhost）。離線打得開、新版自己換、Android 分享
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const { test, eq, ok, F, ROOT, start, image } = require('./lib.cjs');
const real = /finance-ledger-([\d.]+)'/.exec(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8'))[1];
const MIME = { '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/json' };

// 可以改版本號、變慢、斷線的網站
async function site() {
  const w = { ver: real, delay: 0, down: false, hits: [], stale: null };
  const srv = http.createServer(async (q, r) => {
    const p = new URL(q.url, 'http://x').pathname.replace('/finance-ledger/', '') || 'index.html'; w.hits.push(p);
    if (w.down) return q.socket.destroy(); if (w.delay) await new Promise(k => setTimeout(k, w.delay));
    if (p === '/other.html') { r.writeHead(200, { 'content-type': MIME['.html'] }); return r.end('<form method="post" enctype="multipart/form-data" action="/finance-ledger/share"><input name="title"><input name="text"><input type="file" name="photo" id="f" multiple><button>送出</button></form>'); }
    const f = path.join(ROOT, p); if (p.startsWith('/') || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    let body = fs.readFileSync(f); if (/^(index\.html|sw\.js)$/.test(p)) body = body.toString().split(real).join(p === 'index.html' && w.stale ? w.stale : w.ver);
    r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'text/plain', 'cache-control': 'max-age=0' }); r.end(body);
  });
  await new Promise(k => srv.listen(0, '127.0.0.1', k)); w.url = `http://localhost:${srv.address().port}/finance-ledger/`; w.close = () => srv.close(); return w;
}
// once＝第一次打開之後就一直沒關（還沒被 service worker 接手過）
async function installed(fn, once) {
  const w = await site(), t = await start({ now: null, sw: true }), pg = t.pg; // 用真的時間，瀏覽器才會自己換新版
  const ver = () => pg.evaluate(() => new URL(document.querySelector('script[src*="app.js"]').src).searchParams.get('v')).catch(() => ''), cached = () => pg.evaluate(async () => (await caches.keys()).filter(k => k.startsWith('finance-ledger-')).join()).catch(() => '');
  const go = async () => { const t0 = Date.now(); await pg.goto(w.url, { waitUntil: 'commit' }); await pg.waitForSelector('#fab', { timeout: 20000 }); return Date.now() - t0; };
  try { await go(); await t.until(async () => (await cached()) === 'finance-ledger-' + real, '離線程式沒有裝好', 100); if (!once) await go(); await t.tick(500); await fn({ w, t, pg, ver, cached, go }); } finally { w.down = false; w.close(); }
}

test('網站連不上、訊號很差：照樣馬上打開', () => installed(async ({ w, go }) => {
  w.down = true; let ms = await go(); ok(ms < 3000, `連不上時花了 ${ms} 毫秒`); w.down = false; w.delay = 5000; ms = await go(); ok(ms < 3000, `很慢時花了 ${ms} 毫秒`);
}));

test('發新版：先開原本的，裝好自己換，而且只重新載入一次', () => installed(async ({ w, t, pg, ver, cached, go }) => {
  await pg.evaluate(() => sessionStorage.setItem('n', 0)); await t.ctx.addInitScript(() => sessionStorage.setItem('n', +(sessionStorage.getItem('n') || 0) + 1)); w.ver = '9.0.1'; await go(); eq(await ver(), real, '一開始'); await t.until(async () => (await ver()) === '9.0.1', '沒有換成新版', 100); await t.tick(2500); eq([await cached(), await pg.evaluate(() => +sessionStorage.getItem('n'))], ['finance-ledger-9.0.1', 2], '開一次＋換一次');
}));

test('第一次打開後一直沒關：之後發新版也會自己換', () => installed(async ({ w, t, pg, ver }) => {
  eq(await ver(), real); w.ver = '9.0.3'; await pg.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); }); await t.until(async () => (await ver()) === '9.0.3', '沒有換成新版', 60);
}, true));

test('正在記帳時有新版：等記完才換；CDN 給到舊首頁時不裝', () => installed(async ({ w, t, pg, ver, cached }) => {
  const check = () => pg.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update().catch(() => {}); }); w.ver = '9.0.2'; w.stale = real; await check(); await t.tick(2500); eq(await cached(), 'finance-ledger-' + real, '檔案版本不一致就先不裝'); w.stale = null;
  await pg.click('#fab'); await pg.fill('#q-amt', '123'); await pg.fill('#q-desc', '打到一半'); await check(); await t.until(async () => (await cached()) === 'finance-ledger-9.0.2', '新版沒有裝好', 100); await t.tick(2000); eq([await ver(), await pg.inputValue('#q-amt')], [real, '123'], '正在打字不能重新載入');
  if (!(await t.pressed()).includes('餐飲')) await pg.click('#q-cats [data-act="qmain"][data-v="餐飲"]'); await pg.click('[data-act="qsave"]:not([data-again])'); await t.until(async () => (await ver()) === '9.0.2', '記完沒有換新版', 60); eq(t.find('打到一半').amount, 123);
}));

test('Android 分享：照片和文字進到記一筆，不會送到網站；沒網路也可以', () => installed(async ({ w, t, pg }) => {
  const send = async (text, files = []) => { await pg.goto(w.url.replace('/finance-ledger/', '/other.html')); await pg.fill('[name=text]', text); if (files.length) await pg.setInputFiles('#f', files); w.hits = []; await Promise.all([pg.waitForURL(/finance-ledger/), pg.click('button')]); await pg.waitForSelector('#qform'); await t.tick(1200); };
  await send('假午餐店 合計 $320', [image('a.png'), image('b.png')]); eq([await pg.inputValue('#q-amt'), await t.count('.qphoto-card'), w.hits.includes('share')], ['320', 1, false]); ok(/分享了 2 張/.test(await t.text('#sheet-root')), '要說有幾張'); await pg.click('#sheet-root .btn[data-act="closesheet"]'); await t.tick(500);
  await send('您在 假商店 消費 NT$ 45'); eq([await pg.inputValue('#q-amt'), await pg.inputValue('#q-desc')], ['45', '假商店']); await pg.click('#sheet-root .btn[data-act="closesheet"]'); await t.tick(500);
  await pg.goto(w.url.replace('/finance-ledger/', '/other.html')); w.down = true; await pg.fill('[name=text]', '離線 $12'); await Promise.all([pg.waitForURL(/finance-ledger/), pg.click('button')]); await pg.waitForSelector('#qform'); await t.tick(800); eq(await pg.inputValue('#q-amt'), '12');
}));
void F;
