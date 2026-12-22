// 首頁、明細、收支、資產
'use strict';
const { test, eq, ok, start, F } = require('./lib.cjs');
const heads = t => t.pg.evaluate(() => [...document.querySelectorAll('#view .panel h2')].map(x => x.textContent));

test('首頁：順序、點待處理會跳到對的地方', async () => {
  const t = await start({ raw: F.bank('2030-05', [{ date: '2030-05-03', desc: '不明轉出', out: 777 }]) }); await t.open(); eq((await heads(t)).slice(0, 4), ['這個月還能花', '要處理的', '最近記的', '本月預算']);
  await t.click('[data-act="gomonth"]:has-text("銀行明細不知道是什麼")'); eq([await t.text('h1.view'), await t.count('.row:has-text("不明轉出")')], ['2030年5月 對帳', 1]);
});

test('首頁：這個月銀行還沒匯入，不顯示嚇人的負數', async () => { const t = await start(); await t.open(); const s = await t.text(); eq([/生活結餘/.test(s), /匯入銀行明細後才完整/.test(s)], [false, true]); });

test('首頁：固定支出還沒記到會提醒，帶上次那筆進來', async () => {
  const t = await start({ manual: [...F.base(), F.row('2030-04-05', { desc: '假房租', main: '住房', sub: '房租', fixed: '固定', amount: 9000, account: '玉山' })] }); await t.open(); ok(/＋ 房租 9,000 ?（通常 5 號）/.test(await t.text('.due')), await t.text('.due'));
  await t.click('[data-act="fixedadd"]'); eq([await t.value('#q-amt'), await t.value('#q-desc'), await t.pressed()], ['9000', '假房租', ['住房', '房租', '玉山']]); await t.save(); eq(await t.count('.due :text("房租")'), 0, '記了就不提醒');
});

test('新的月份第一天就看得到；先記的未來帳不會讓畫面跳走', async () => {
  const t = await start({ now: '2030-06-01T08:00:00+08:00', manual: [...F.base(), F.row('2030-09-01', { desc: '假機票' })] }); await t.open(); eq([await t.value('#month-select'), /第 1 天／30 天/.test(await t.text())], ['2030-06', true]);
});

test('從首頁點分類、預算：明細回到最上面、不被之前的搜尋字擋住、換月份還是同一項', async () => {
  const t = await start(); await t.open(); await t.tab('list'); await t.fill('#list-search', '不存在的字', 400); await t.tab('home'); await t.pg.locator('[data-act="catfilter"]').first().scrollIntoViewIfNeeded(); await t.click('[data-act="catfilter"]');
  ok(await t.count('#view .list .row') > 0, '列表是空的'); ok(await t.pg.evaluate(() => scrollY) < 5, '沒有回到最上面'); await t.tab('home'); await t.click('[data-act="budgetlist"]:has-text("食材")'); await t.month('2030-04'); ok(/預算：食材/.test(await t.text('.toolbar')), await t.text('.toolbar'));
});

test('明細月曆：金額、漏記的日子、點了可以補記', async () => {
  const t = await start({ manual: F.base().filter(m => m.date !== '2030-05-06') }); await t.open(); await t.tab('list'); const cell = d => t.pg.evaluate(x => { const e = document.querySelector(`.day[data-d="${x}"]`); return [e.textContent, e.className.replace(/ l\d/, '')]; }, d);
  eq([await cell('2030-05-02'), await cell('2030-05-06'), await cell('2030-05-14')], [['290', 'day'], ['6＋', 'day gap'], ['14', 'day now']]); await t.click('.day[data-d="2030-05-06"]'); await t.fill('#q-amt', '45'); await t.fill('#q-desc', '假補記', 400); if (!(await t.pressed()).includes('餐飲')) await t.click('#q-cats [data-act="qmain"][data-v="餐飲"]'); await t.save(); eq([t.find('假補記').date, (await cell('2030-05-06'))[0]], ['2030-05-06', '645']);
});

test('明細搜尋：這個月沒有就找全部月份，打「1,200」也找得到', async () => {
  const t = await start({ manual: [...F.base(), F.row('2030-03-02', { desc: '假家電', amount: 1200 })] }); await t.open(); await t.tab('list'); await t.fill('#list-search', '假家電', 500); await t.click('.empty [data-act="scope"]'); ok(/全部月份・1 筆/.test(await t.text('#list-body')), await t.text('#list-body')); await t.fill('#list-search', '1,200', 500); eq(await t.count('#list-body .row:has-text("假家電")'), 1);
});

test('刪掉一筆可以復原；照片等確定不復原才刪', async () => {
  const P = 'photos/2030-05/x.jpg', t = await start({ manual: [...F.base(), F.row('2030-05-13', { id: 'ph', desc: '假有照片', amount: 120, photos: [P] })], files: { [P]: 'JPG' } }); await t.open(); await t.tab('list'); const del = async () => { await t.click('.row:has-text("假有照片")'); await t.sure('[data-act="delmanual"]'); await t.synced(); };
  await del(); eq([!!t.state().manual.ph, !!t.gh.files[P]], [false, true]); await t.undo(); await t.tick(10000); eq([!!t.state().manual.ph, !!t.gh.files[P]], [true, true], '復原後照片不能被刪掉'); await del(); await t.tick(10500); await t.tick(500); eq([!!t.state().manual.ph, !!t.gh.files[P]], [false, false]);
});

test('編輯時金額清空再存：不能把整筆弄不見', async () => {
  const t = await start(); await t.open(); await t.tab('list'); await t.click('.row:has-text("假飲料")'); const id = await t.pg.getAttribute('[data-act="delmanual"]', 'data-id'); await t.fill('#f-amt', ''); await t.click('[data-act="saverow"]'); await t.tick(1500); ok(t.state().manual[id].amount > 0, '金額不見了');
});

test('資產：月中投資在前、月底快照在前；還沒填的月份不顯示 0', async () => {
  const t = await start({ nw: { '2030-04': { 現金: 5000, status: '已確認' } } }); await t.open(); await t.tab('assets'); eq((await heads(t)).filter(x => ['投資部位', '月底快照'].includes(x)), ['投資部位', '月底快照']); ok(!/總資產 ?0$/.test(await t.text('.kpi')), await t.text('.kpi'));
  const u = await start({ now: '2030-05-29T20:00:00+08:00' }); await u.open(); await u.tab('assets'); eq((await heads(u))[0], '月底快照');
});

test('收支：一月的年度預估和固定支出不能是空的', async () => {
  const m = []; for (const ym of ['2029-07', '2029-08', '2029-09', '2029-10', '2029-11', '2029-12']) { for (let d = 1; d <= 3; d++) m.push(F.row(`${ym}-0${d}`, { amount: 3000 })); m.push(F.row(`${ym}-05`, { desc: '假房租', main: '住房', sub: '房租', fixed: '固定', amount: 9000 })); }
  const t = await start({ now: '2030-01-05T12:00:00+08:00', manual: [...m, F.row('2030-01-02')] }); await t.open(); await t.tab('flow'); const s = await t.text(); eq([/假房租|房租/.test(s), /預估（0 個月）/.test(s)], [true, false]);
});

for (const [name, o] of [['一般手機', {}], ['深色', { dark: true }], ['很窄的手機', { width: 320 }], ['電腦', { width: 1200, touch: false }]]) test(`每一頁走一遍（${name}）：打得開、不會左右超出、不會偷寫資料`, async () => {
  const t = await start({ ...o, manual: [...F.base(), ...F.owed(2), F.row('2030-05-13', { desc: '假機票', trip: 'jp', tripCat: '交通', amount: 3000, main: '娛樂與個人享受', sub: '旅遊' })], config: { trips: [F.JPY] }, raw: { ...F.bank('2030-05', [{ date: '2030-05-03', desc: '不明轉出', out: 777 }, { date: '2030-05-05', desc: '薪資', in: 40000 }]), ...F.card('2030-05', [{ date: '2030-05-02', merchant: '假商店', amount: 500 }]) }, nw: { '2030-04': { 現金: 5000 } } }); await t.open(); const n = t.gh.commits.length;
  const wide = () => t.pg.evaluate(() => { const W = document.documentElement.clientWidth; if (document.documentElement.scrollWidth > W + 1) return '整頁'; for (const e of document.querySelectorAll('#sheet-root .sheet *')) { const r = e.getBoundingClientRect(); if (r.width && r.right > W + 1 && !e.closest('.scrollx, .tablewrap, svg')) return e.className || e.tagName; } return null; });
  const safe = ['spendinfo', 'spendedit', 'tripedit', 'triprows', 'tripview', 'person', 'netperson', 'budgetedit', 'monthov', 'mealdays', 'editrow', 'editbank', 'pairpick', 'debtedit', 'settle', 'addmanual', 'daysheet', 'fixedadd'], seen = {};
  for (const m of ['2030-05', '2030-04']) { await t.month(m); for (const k of ['home', 'list', 'flow', 'recon', 'assets', 'data']) { await t.tab(k); eq(await wide(), null, `${m} ${k} 左右超出`);
    const acts = await t.pg.evaluate(() => { const out = {}; document.querySelectorAll('#view [data-act]').forEach((e, i) => { if (!(e.dataset.act in out) && e.offsetParent) out[e.dataset.act] = i; }); return out; });
    for (const a of Object.keys(acts)) { if (!safe.includes(a) || seen[a]) continue; seen[a] = 1; await t.pg.evaluate(i => document.querySelectorAll('#view [data-act]')[i].click(), acts[a]); await t.tick(200); eq(await t.count('#sheet-root .sheet'), 1, `「${a}」沒有打開視窗`); eq(await wide(), null, `「${a}」的視窗左右超出`); for (let i = 0; i < 3 && await t.count('#sheet-root .sheet'); i++) await t.pg.evaluate(() => (document.querySelector('#sheet-root .btn[data-act="closesheet"]') || document.querySelector('#sheet-root [data-act="closesheet"]')).click()); await t.tick(450); } } }
  ok(Object.keys(seen).length >= 10, '走到的視窗太少：' + Object.keys(seen)); eq(t.gh.commits.length, n, '只是看看，卻寫了資料');
});

test('Google 字型很慢也不會整頁空白', async () => {
  const t = await start({ now: null }); await t.pg.goto(t.app); await t.until(async () => /已同步/.test(await t.sync())); await t.tick(400); await t.ctx.route(/fonts\.googleapis\.com/, async r => { await new Promise(k => setTimeout(k, 6000)); r.fulfill({ body: '', contentType: 'text/css' }).catch(() => {}); });
  await t.pg.evaluate(() => { window.old = 1; }); const t0 = Date.now(); t.pg.goto(t.app, { waitUntil: 'commit' }).catch(() => {});
  await t.until(() => t.pg.evaluate(() => !window.old && !!document.querySelector('.panel') && performance.getEntriesByName('first-contentful-paint').length > 0).catch(() => false), '一直沒有畫面'); ok(Date.now() - t0 < 3000, `花了 ${Date.now() - t0} 毫秒才看到畫面`);
});
