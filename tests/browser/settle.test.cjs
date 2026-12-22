// 代墊、還款、互抵
'use strict';
const { test, eq, ok, start, F } = require('./lib.cjs');
const mei = async t => { await t.tab('recon'); await t.click('#view [data-act="person"]:has-text("小美")'); };
const all = how => `#sheet-root [data-act="settleall"][data-how="${how}"]`;

test('一次收現金：三筆一起記、只存一次；可以復原，也可以事後整組撤銷', async () => {
  const t = await start({ manual: [...F.base(), ...F.owed(3)] }); await t.open(); await mei(t); const n = t.gh.commits.length;
  await t.sure(all('cash')); await t.synced(); eq([t.ovr('settle').length, t.gh.commits.length - n], [3, 1]); await t.undo(); eq(t.ovr('settle').length, 0, '復原'); ok(/600/.test(await t.text('#view [data-act="person"]')), '又欠 600');
  await mei(t); await t.sure(all('cash')); await t.synced(); await t.tick(10000); await t.click('.panel:has(h2:text-is("代墊款未收回")) summary:has-text("收過、還過的")');
  ok((await t.text('.row:has([data-act="settleundo"])')).includes('小美 還我 600'), '歷史要寫誰還了多少'); await t.sure('[data-act="settleundo"]'); await t.synced(); eq(t.ovr('settle').length, 0, '撤銷'); await t.undo(); eq(t.ovr('settle').length, 3, '撤銷也能反悔');
});

test('朋友一次轉帳還好幾筆：錢不夠時先還舊的，最後一筆還一半', async () => {
  const t = await start({ manual: [...F.base(), ...F.owed(3)], raw: F.bank('2030-05', [{ date: '2030-05-10', desc: '不明入帳', in: 500, cp: '小美' }]) }); await t.open(); await mei(t); await t.toasts();
  await t.click(all('bank'), 500); ok(/還了 500（還差 100）/.test(await t.text('#sheet-root') + await t.toasts()), '要先講清楚還差多少'); await t.click(all('bank')); await t.synced();
  const s = t.ovr('settle'); eq([s.map(x => x.amount).sort((a, b) => b - a), new Set(s.map(x => x.txKey)).size], [[200, 200, 100], 1]); await t.tab('recon'); eq(await t.count('.row:has-text("不明入帳")'), 0, '那筆入帳不再是待分類');
});

test('先記「轉帳了」，之後匯入明細自己對上', async () => {
  const t = await start({ manual: [...F.base(), ...F.owed(3)] }); await t.open(); await mei(t); await t.sure(all('wire')); await t.synced(); eq(new Set(t.ovr('settle').map(x => x.txKey)).size, 1, '同一次轉帳用同一個戳記');
  t.gh.files['raw/2030-05.json'] = JSON.stringify(F.bank('2030-05', [{ date: '2030-05-15', desc: '不明入帳', in: 600 }, { date: '2030-05-15', desc: '別的入帳', in: 610 }])); await t.open(); await t.tab('recon'); eq([await t.count('.row:has-text("不明入帳")'), await t.count('.row:has-text("別的入帳")')], [0, 1]);
});

test('單筆收回可以打「1,200」', async () => {
  const t = await start({ manual: [...F.base(), ...F.owed(1, { amount: 2000, myShare: 500, splits: [{ who: '小美', amt: 1500 }] })] }); await t.open(); await mei(t); await t.tick(200); await t.click('#sheet-root [data-act="settle"]'); await t.fill('#st-amt', '1,200'); await t.click('[data-act="settlecash"]'); await t.synced(); eq(t.ovr('settle').map(x => x.amount), [1200]);
});

test('明細可以傳給對方：備註不會帶出去', async () => {
  const t = await start({ manual: [...F.base(), ...F.owed(2).map((m, i) => ({ ...m, desc: `假代墊${i}（刷我的卡）` }))] }); await t.open(); await mei(t); await t.click('#sheet-root [data-act="settletext"]'); eq(await t.value('#st-text'), '代墊明細\n\n5/1 假代墊0 200\n5/2 假代墊1 200\n\n你要給我 400 元');
});

test('旅行兩邊互抵、剩下的轉帳結清', async () => {
  const trip = { ...F.JPY, start: '2030-04-20', end: '2030-04-25' }, m = [F.row('2030-04-21', { id: 'p1', desc: '假晚餐', amount: 250, paidBy: '阿哲', paidTotal: 500, account: '旅伴先付', trip: 'jp', tripCat: '餐飲' }), F.row('2030-04-22', { id: 'p2', desc: '假門票', amount: 1000, myShare: 500, splitWith: '阿哲', splits: [{ who: '阿哲', amt: 500 }], trip: 'jp', tripCat: '門票娛樂' })];
  const t = await start({ manual: [...F.base(), ...m], config: { trips: [trip] } }); await t.open(); await t.click('#view [data-act="tripview"]'); await t.click('#sheet-root [data-act="netperson"]'); const b = '#sheet-root [data-act="netclear"][data-how="bank"]'; eq(await t.text(b), '轉帳結清 250'); await t.sure(b); await t.synced();
  const o = t.ovr(); eq([o.filter(x => /^offset:/.test(x.txKey)).length >= 2, o.filter(x => /^bank:/.test(x.txKey)).map(x => x.amount)], [true, [250]]); await t.pg.keyboard.press('Escape'); await t.tick(500); await t.pg.keyboard.press('Escape'); await t.tick(500); eq(await t.count('#view [data-act="tripview"]'), 0, '都結清了，首頁就不再出現');
});
