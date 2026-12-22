// 從別的 App 分享、用連結打開、收據照片
'use strict';
const fs = require('fs'), path = require('path');
const { test, eq, ok, start, image, F } = require('./lib.cjs');
const enc = encodeURIComponent, invoice = fs.readFileSync(path.join(__dirname, 'invoice.png')); // 假的電子發票：AB-12345678、2030/5/14、340 元、假便當＋假湯
const receipt = async t => { await t.until(() => t.count('.qphoto-card'), '照片沒有處理完'); };
// sw.js 收到分享後會放進這個 Cache（真的分享流程在 offline.test.cjs 測）
const share = (t, photos, text = '') => t.pg.evaluate(async ([ps, text]) => { const c = await caches.open('fl-share'); for (const [i, p] of ps.entries()) await c.put('./shared/' + i, new Response(Uint8Array.from(atob(p), x => x.charCodeAt(0)), { headers: { 'content-type': 'image/png' } })); await c.put('./shared/meta', new Response(JSON.stringify({ title: '', text, n: ps.length, at: Date.now() }))); }, [photos.map(b => b.toString('base64')), text]);

test('連結帶入金額、店名、日期、帳戶：只先填好，按了才存', async () => {
  const t = await start(); await t.open(`?go=quick&amt=120&desc=${enc('假午餐店')}&acct=unicard&date=2030-05-13`); eq([await t.value('#q-amt'), await t.value('#q-desc'), await t.pressed()], ['120', '假午餐店', ['餐飲', '正餐', '玉山 unicard']]); eq([t.find('假午餐店') || null, await t.pg.evaluate(() => location.search)], [null, ''], '不能自己存；重新整理也不能再跳出來'); await t.save(); eq(t.find('假午餐店').date, '2030-05-13');
});

test('整段刷卡通知：抓金額和店名', async () => {
  const t = await start(); await t.open(`?go=quick&text=${enc('您的假假信用卡末四碼0000於05/14 19:03消費NT$88元，商店：假超商-一號店')}`); eq([await t.value('#q-amt'), await t.value('#q-desc'), (await t.pressed()).includes('玉山 unicard')], ['88', '假超商-一號店', true]);
});

test('連結裡塞奇怪的東西：只會變成文字', async () => {
  const t = await start(); await t.open(`?go=quick&amt=${enc('<img src=x onerror=alert(1)>')}&desc=${enc('"><script>window.bad=1</script>')}&acct=${enc('<b>壞帳戶</b>')}&date=2030-02-31`); eq([await t.pg.evaluate(() => window.bad || 0), await t.value('#q-amt'), await t.count('#sheet-root script, #sheet-root img'), /壞帳戶/.test(await t.text('#sheet-root'))], [0, '', 0, false]);
});

test('分享兩張照片：一張一張記，讀得到發票就自動填', async () => {
  const t = await start(); await t.open(); await share(t, [image().buffer, invoice], '合計 $240'); await t.open('?go=share'); await receipt(t); ok(/分享了 2 張，這是第 1 張/.test(await t.text('#sheet-root')), await t.text('#sheet-root')); eq([await t.value('#q-amt'), await t.pg.evaluate(() => caches.has('fl-share'))], ['240', false]);
  await t.fill('#q-desc', '假分享的飯', 500); if (!(await t.pressed()).includes('餐飲')) await t.click('#q-cats [data-act="qmain"][data-v="餐飲"]'); await t.click('[data-act="qsave"]:not([data-again])'); ok(/這是第 2 張/.test(await t.text('#sheet-root')), '要接著第二張'); await receipt(t); eq([await t.value('#q-amt'), await t.value('#q-desc')], ['340', '假便當 等 2 項']);
  if (!(await t.pressed()).includes('餐飲')) await t.click('#q-cats [data-act="qmain"][data-v="餐飲"]'); await t.save(); const [a, b] = [t.find('假分享的飯'), t.rows().find(m => m.inv === 'AB12345678')]; await t.until(() => t.gh.files[a.photos[0]] && t.gh.files[b.photos[0]], '照片沒有上傳'); eq([a.amount, b.amount, b.receipt], [240, 340, 'paper']);
});

test('已經記過的帳：照片加到那一筆，不會多記', async () => {
  const t = await start({ manual: [...F.base(), F.row('2030-05-14', { id: 'z1', desc: '早上的便當', amount: 340 })] }); await t.open(); const n = t.rows().length; await share(t, [invoice]); await t.open('?go=share'); await receipt(t); eq(await t.pg.locator('[data-act="phototo"]').allTextContents(), ['早上的便當 340']); await t.click('[data-act="phototo"]'); await t.synced();
  const m = t.state().manual.z1; await t.until(() => t.gh.files[m.photos[0]], '照片沒有上傳'); eq([t.rows().length, m.inv, m.items.length, m.receipt], [n, 'AB12345678', 2, 'paper']);
});

test('記到一半去分享照片：接著原本那筆', async () => {
  const t = await start(); await t.open(); await t.quick({ amt: 77, desc: '假一半' }); await t.tick(400); await share(t, [image().buffer]); await t.open('?go=share'); await receipt(t); eq([await t.value('#q-amt'), await t.value('#q-desc'), await t.count('.qphoto-card')], ['77', '假一半', 1]);
});

test('照片還在辨識：不能存；關掉後結果不能跑到下一筆', async () => {
  const t = await start(); await t.open(); await t.quick({ amt: 66, desc: '假午餐' }); await t.pg.evaluate(() => { const real = window.createImageBitmap; window.createImageBitmap = (...a) => new Promise(k => { window.go = () => { window.createImageBitmap = real; k(real(...a)); }; }); });
  await t.pg.setInputFiles('#q-pick', { name: 'a.png', mimeType: 'image/png', buffer: invoice }); await t.tick(200); await t.toasts(); await t.click('[data-act="qsave"]:not([data-again])', 500); eq([await t.count('#qform'), /照片還在辨識/.test(await t.toasts())], [1, true]);
  await t.close(); await t.quick(); await t.pg.evaluate(() => window.go()); await t.pg.waitForTimeout(800); await t.tick(300); eq([await t.value('#q-amt'), await t.count('.qphoto-card')], ['', 0]);
});
