// 同步、離線、權限：帳不能不見、不能寫到別的地方
'use strict';
const { test, eq, ok, start, image, F } = require('./lib.cjs');
const crypto = require('crypto');

test('沒網路也能記，連上後自己補傳', async () => {
  const t = await start(); await t.open(); t.gh.offline = true;
  await t.quick({ amt: 45, desc: '假離線', cat: '餐飲' }); await t.click('[data-act="qsave"]:not([data-again])', 1500); ok(/離線・1 筆待上傳/.test(await t.sync()), await t.sync());
  await t.open(); await t.tab('list'); ok(/假離線/.test(await t.text()), '關掉重開還要在');
  t.gh.offline = false; await t.pg.evaluate(() => window.dispatchEvent(new Event('online'))); await t.synced(); eq(t.find('假離線').amount, 45);
});

test('離線時改一筆帳：算存好、視窗關掉，不能說失敗', async () => {
  const t = await start(); await t.open(); await t.tab('list'); await t.click('.row:has-text("假飲料")'); t.gh.offline = true;
  await t.fill('#f-desc', '假改過'); await t.toasts(); await t.click('[data-act="saverow"]', 1500); eq(await t.count('#rowform'), 0); ok(!/失敗/.test(await t.toasts()), '不能說失敗');
});

test('沒網路按「立即同步」不能說已同步', async () => {
  const t = await start(); await t.open(); await t.tab('data'); t.gh.offline = true; await t.toasts(); await t.click('[data-act="syncnow"]', 1500); ok(!/已同步/.test(await t.toasts()), '沒網路卻說已同步');
});

test('網路很慢：先看到上次的帳，不用等', async () => {
  const t = await start({ now: null }); await t.pg.goto(t.app); await t.until(async () => /已同步/.test(await t.sync())); await t.tick(400);
  t.gh.latency = 2500; const t0 = Date.now(); await t.pg.goto(t.app); await t.pg.waitForSelector('#fab'); ok(Date.now() - t0 < 2000, `花了 ${Date.now() - t0} 毫秒`); ok(/更新中/.test(await t.sync()), await t.sync());
});

test('兩台裝置同時改：兩邊記的都要在', async () => {
  const t = await start(); await t.open(); const s = t.state(); s.manual.other = F.row('2030-05-14', { id: 'other', desc: '假另一台記的' }); t.gh.files['state.json'] = JSON.stringify(s);
  await t.quick({ amt: 30, desc: '假這台記的', cat: '餐飲' }); await t.save(); eq([!!t.find('假另一台記的'), !!t.find('假這台記的')], [true, true]);
  await t.tab('list'); ok(/假另一台記的/.test(await t.text()), '畫面也要看到另一台記的');
});

test('GitHub 回舊內容時加照片：不能把整筆帳蓋成只剩照片', async () => {
  const t = await start(); await t.open(); const old = t.gh.files['state.json']; await t.quick({ amt: 130, desc: '假便當', cat: '餐飲' }); await t.save(); await t.tab('list'); await t.click('.row:has-text("假便當")');
  let used = 0; t.gh.fail = (m, p) => (m === 'GET' && p === 'state.json' && used++ < 1 ? { json: { path: p, sha: crypto.createHash('sha1').update(old).digest('hex'), encoding: 'base64', size: old.length, content: Buffer.from(old).toString('base64') } } : null);
  await t.refresh(); await t.pg.setInputFiles('#f-photo-in', image()); await t.until(async () => t.rows().some(m => (m.photos || []).length), '照片沒有存'); const m = t.rows().find(x => (x.photos || []).length); eq([m.amount, m.desc], [130, '假便當']);
});

test('token 過期：帳照看、照記，換好 token 就補傳', async () => {
  const t = await start(); await t.open(); t.gh.fail = () => ({ status: 401, json: { message: 'Bad credentials' } }); await t.open();
  ok(/token 過期或失效/.test(await t.text()), '要提醒'); await t.quick({ amt: 67, desc: '假過期', cat: '餐飲' }); await t.click('[data-act="qsave"]:not([data-again])', 1500); ok(/1 筆待上傳/.test(await t.sync()), await t.sync());
  await t.click('[data-act="ghfix"]'); await t.fill('#gh-token', 'new-token'); t.gh.fail = null; await t.click('[data-act="ghsave"]', 500); await t.synced(); eq(t.find('假過期').amount, 67); eq(await t.count('[data-act="ghfix"]'), 0);
});

test('資料 repo 變成公開：不准寫上去', async () => {
  const t = await start(); await t.open(); t.gh.isPrivate = false; const n = t.gh.commits.length; await t.open(); if (await t.count('#fab')) { await t.quick({ amt: 9, desc: '假公開', cat: '餐飲' }); await t.click('[data-act="qsave"]:not([data-again])', 3000); }
  eq(t.gh.commits.length, n, '寫入次數');
});

test('登出：這台不留帳；沒傳完的不會跑進別的 repo', async () => {
  const t = await start(); await t.open(); t.gh.offline = true; await t.quick({ amt: 55, desc: '假沒傳完', cat: '餐飲' }); await t.click('[data-act="qsave"]:not([data-again])', 1500); t.gh.offline = false;
  await t.pg.evaluate(() => localStorage.setItem('fin.gh', JSON.stringify({ token: 'x', owner: 'o', repo: 'data2' }))); t.gh.files['state.json'] = F.stateJson({ manual: [] }); await t.open(); await t.tick(2500); eq(t.rows().length, 0, '別的 repo 裡的帳');
  await t.tab('data'); await t.sure('[data-act="ghlogout"]'); await t.until(() => t.count('#ghform'), '沒有回到設定畫面');
  eq(await t.pg.evaluate(() => new Promise(r => { const q = indexedDB.open('finance-ledger-cache', 1); q.onsuccess = () => { const k = q.result.transaction('files').objectStore('files').getAllKeys(); k.onsuccess = () => r(k.result.length); }; })), 0, '裝置上留下的檔案');
});

test('切回來更新時：打到一半的數字、注音、按下去的那一下都不能被打斷', async () => {
  const t = await start(); await t.open(); const other = () => { const s = t.state(); s.manual['z' + Date.now()] = F.row('2030-05-13'); t.gh.files['state.json'] = JSON.stringify(s); };
  await t.tab('assets'); await t.pg.fill('#nw-現金', '12345'); other(); await t.refresh(); eq(await t.value('#nw-現金'), '12345');
  await t.tab('list'); await t.pg.click('#list-search'); await t.pg.evaluate(() => { window.el = document.querySelector('#list-search'); }); const c = await t.ctx.newCDPSession(t.pg);
  for (const text of ['ㄈ', 'ㄈㄢ']) { await c.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length }); await t.tick(60); } eq(await t.pg.evaluate(() => window.el === document.querySelector('#list-search')), true, '選字時輸入框不能重畫'); await c.send('Input.imeSetComposition', { text: '', selectionStart: 0, selectionEnd: 0 }); await t.fill('#list-search', '', 400);
  other(); const b = await t.pg.locator('.row:has-text("假飲料")').first().boundingBox(); await t.pg.mouse.move(b.x + 60, b.y + 20); await t.pg.mouse.down(); await t.refresh(); await t.pg.mouse.up(); await t.tick(300); eq(await t.count('#rowform'), 1, '按著的時候剛好更新，放開還是要打開那筆');
});

test('從備份還原要先確認', async () => {
  const t = await start(); await t.open(); await t.tab('data'); const n = t.gh.commits.length, doc = { app: 'finance-ledger', exportedAt: '2030-01-01T00:00:00Z', docs: { 'manual/a1': F.row('2030-05-01', { id: 'a1', amount: 1 }) } };
  await t.pg.setInputFiles('#restore-file', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(doc)) }); await t.tick(2000); eq(t.gh.commits.length, n, '還沒確認就寫入');
});

test('跨過半夜切回來：今天要跟著換', async () => {
  const t = await start({ now: '2030-05-14T23:50:00+08:00' }); await t.open(); await t.pg.clock.setSystemTime(new Date('2030-05-15T09:00:00+08:00')); await t.refresh(); ok(/剩 17 天/.test(await t.text()), '還停在昨天');
});

test('Stock Claude 備份：有改才存、舊的不蓋新的、不讀金鑰', async () => {
  const db = (n, at) => JSON.stringify({ schema: 'stock-claude', trades: Array.from({ length: n }, (_, i) => ({ id: 't' + i, date: '2030-01-02', bucket: 'long', ticker: 'AAA', currency: 'USD', side: 'BUY', qty: 1, price: 10, fee: 0, fx: 30 })), cashEvents: [], meta: { updatedAt: at } });
  const t = await start({ ls: { 'stock-claude:finnhub-key': 'SECRET-KEY', 'stock-claude:db': db(12, '2030-05-10T10:00:00+08:00') } }), set = x => t.pg.evaluate(v => localStorage.setItem('stock-claude:db', v), x), n = () => t.gh.commits.filter(p => p.startsWith('backup/')).length;
  await t.open(); await t.until(() => n() === 1, '第一次打開沒有備份'); eq(JSON.stringify(t.gh.files).includes('SECRET-KEY'), false, '報價金鑰'); await t.open(); await t.tick(2500); eq(n(), 1, '沒改就不多存');
  await set(db(13, '2030-05-11T10:00:00+08:00')); await t.refresh(); await t.until(() => n() === 2, '有改卻沒有備份'); await set(db(14, '2030-05-01T10:00:00+08:00')); await t.refresh(); await t.tick(2500); eq(n(), 2, '這台比較舊，不能蓋掉');
  await set(db(1, '2030-05-14T10:00:00+08:00')); await t.refresh(); await t.tick(2500); eq(n(), 2, '突然只剩一筆，不能蓋掉');
});
