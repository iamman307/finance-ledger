// 對帳：發票、信用卡、錢包、資料健檢
'use strict';
const { test, eq, ok, start, F } = require('./lib.cjs');
const inv = t => t.text('.panel:has(h2:text-is("載具發票"))');

test('載具發票：打錯金額可以一鍵改，也能復原', async () => {
  const m = [...F.base(), F.row('2030-05-10', { id: 'q1', desc: '全全超市食材', amount: 630, receipt: 'carrier' })];
  const t = await start({ now: '2030-05-20T19:30:00+08:00', manual: m, raw: F.einvoice('2030-05', [['AA1', '2030-05-10', 730, '全全超市']]) }); await t.open(); await t.tab('recon'); ok(/只差一個數字，可能打錯/.test(await inv(t)), '要說可能的原因');
  await t.click('[data-act="einvfix"]'); await t.synced(); eq([t.state().manual.q1.amount, t.ovr('einv').map(o => o.action)], [730, ['link']]); ok(/已對上 1/.test(await inv(t)), '改完就對上'); await t.undo(); eq([t.state().manual.q1.amount, t.ovr('einv').length], [630, 0], '金額和配對都要退回');
});

test('載具發票：跟生活無關的那家整家略過，可以取消', async () => {
  const t = await start({ now: '2030-05-20T19:30:00+08:00', raw: F.einvoice('2030-05', [['BB1', '2030-05-10', 40, '假交易所', [['處理費', 40]]], ['BB2', '2030-05-11', 90, '假交易所', [['處理費', 90]]]]) }); await t.open(); await t.tab('recon');
  await t.click('[data-act="einvskip"]'); await t.synced(); ok(/已忽略 2/.test(await inv(t)), await inv(t)); await t.click('summary:has-text("已忽略")'); await t.click('[data-act="einvunskip"]'); await t.synced(); ok(/帳上找不到 2/.test(await inv(t)), await inv(t));
});

test('標了載具但雲端沒有的：一次改成無發票', async () => {
  const m = [...F.base(), F.row('2030-05-03', { id: 'q2', desc: '假路邊攤', amount: 70, receipt: 'carrier' }), F.row('2030-05-04', { id: 'q3', desc: '假小攤', amount: 60, receipt: 'carrier' })];
  const t = await start({ now: '2030-05-20T19:30:00+08:00', manual: m, raw: F.einvoice('2030-05', [['CC1', '2030-05-10', 999, '某某商店']]) }); await t.open(); await t.tab('recon'); await t.sure('[data-act="carriernone"]'); await t.synced(); const r = () => [t.state().manual.q2.receipt, t.state().manual.q3.receipt]; eq(r(), ['none', 'none']); await t.undo(); eq(r(), ['carrier', 'carrier']);
});

test('展開「再看 N 筆」後處理一筆，不會又收起來', async () => {
  const t = await start({ raw: F.card('2030-05', Array.from({ length: 12 }, (_, i) => ({ date: `2030-05-${String(i + 1).padStart(2, '0')}`, merchant: '假商店' + i, amount: 1000 + i }))) }); await t.open(); await t.tab('recon');
  await t.click('details.more > summary'); await t.click('details.more [data-act="ignore"]'); await t.synced(); eq(await t.pg.evaluate(() => { const d = document.querySelector('details.more'); return !!d && d.open; }), true);
});

test('錢包盤點：拿現金換外幣不算花掉', async () => {
  const card = d => F.row(d, { account: '玉山 unicard' }), t = await start({ now: '2030-05-31T20:00:00+08:00', manual: [card('2030-04-02'), card('2030-05-02')], nw: { '2030-04': { 現金: 8000 }, '2030-05': { 現金: 1500 } }, config: { trips: [F.VND] } });
  await t.open(); await t.tab('assets'); const p = () => t.text('.panel:has(h2:text-is("錢包盤點"))'); eq([await t.count('[data-act="cashswap"]'), await t.count('[data-act="cashgap"]')], [1, 0], '先問是不是換外幣，不要叫人記成花費');
  await t.click('[data-act="cashswap"]'); await t.synced(); eq(t.state().config.main.trips[0].cashPaid, { month: '2030-05', twd: 6250 }); ok(/沒記到的現金 ?250/.test(await p()), await p()); await t.click('[data-act="cashswap"]'); await t.synced(); eq(t.state().config.main.trips[0].cashPaid, null, '可以取消');
});

test('資料健檢：空的、重複的、分類打錯的，一項一項處理完就消失', async () => {
  const st = JSON.parse(F.stateJson({ manual: [...F.base(), F.row('2030-05-08', { id: 'd1', desc: '假宵夜', amount: 88, createdAt: '2030-05-08T14:00:00.000Z' }), F.row('2030-05-08', { id: 'd2', desc: '假宵夜', amount: 88, createdAt: '2030-05-08T14:00:04.000Z' }), F.row('2030-05-09', { id: 'cc', desc: '假車票', main: '交通啊', sub: null })] }));
  st.manual.shell = { photos: ['photos/undefin/x.jpg'] }; st.config.main.debts.push({ ...st.config.main.debts[0] });
  const t = await start({ state: JSON.stringify(st), files: { 'photos/undefin/x.jpg': 'J' } }); await t.open(); await t.click('[data-act="gomonth"][data-to="@health"]'); eq(await t.count('#sheet-root .row'), 4);
  await t.sure('[data-act="healthfix"][data-k="shell"]'); await t.synced(); eq([!!t.state().manual.shell, !!t.gh.files['photos/undefin/x.jpg']], [false, false], '空的紀錄和照片');
  await t.tick(300); await t.sure('[data-act="healthfix"][data-k="debt"]'); await t.synced(); eq(t.state().config.main.debts.map(d => d.name), ['假信貸', '舊手機']); await t.undo(); eq(t.state().config.main.debts.length, 3, '可以復原'); await t.sure('[data-act="healthfix"][data-k="debt"]'); await t.synced();
  await t.tick(300); await t.sure('[data-act="healthfix"][data-k="double"]'); await t.synced(); eq([!!t.state().manual.d1, !!t.state().manual.d2], [true, false], '刪後存的那筆');
  await t.click('#sheet-root [data-act="editrow"]'); await t.pg.selectOption('#rowform [name="main"]', '餐飲'); await t.click('[data-act="saverow"]'); await t.synced(); eq([await t.count('.sheet'), await t.count('[data-to="@health"]')], [0, 0], '都處理完就不再提醒');
});

test('分類打錯的帳：打開編輯沒換分類就存，不會被悄悄清空', async () => {
  const t = await start({ manual: [...F.base(), F.row('2030-05-09', { id: 'cc2', desc: '假車票二', main: '交通啊', sub: null, amount: 55 })] }); await t.open();
  await t.click('[data-act="gomonth"][data-to="@health"]'); await t.click('#sheet-root [data-act="editrow"]'); eq(await t.value('#f-main'), '交通啊', '打開時要看得到本來選的，不能是空白');
  await t.fill('#f-desc', '假車票二改描述'); await t.click('[data-act="saverow"]'); await t.synced();
  eq(t.state().manual.cc2.main, '交通啊', '沒動到分類，存的時候不能不見');
});
