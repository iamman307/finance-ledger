// 旅行：外幣、分帳、出發前後
'use strict';
const { test, eq, ok, start, F } = require('./lib.cjs');
const away = (o = {}) => start({ now: '2030-05-14T12:30:00+07:00', tz: 'Asia/Ho_Chi_Minh', config: { trips: [F.VND] }, ...o });
const tap = (t, act, v) => t.click(`#q-cats [data-act="${act}"][data-v="${v}"]`, 400);

test('新增旅行：匯率可以反過來打、現金可以有點、旅伴寫人數', async () => {
  const t = await start({ now: '2030-02-20T20:00:00+08:00' }); await t.open(); await t.tab('flow'); await t.click('[data-act="tripedit"][data-id=""]'); await t.fill('#t-name', '河內'); await t.pg.selectOption('#t-cur', 'VND'); await t.fill('#t-start', '2030-05-12'); await t.fill('#t-end', '2030-05-16');
  await t.fill('#t-rate', '12'); await t.toasts(); await t.click('[data-act="tripsave"]'); eq([await t.count('#tripform'), /不太對/.test(await t.toasts())], [1, true], '離譜的匯率先擋一次');
  await t.fill('#t-rate', '800'); eq(await t.text('#t-ratehint'), '100,000 越南盾 ≈ NT$ 125，1 台幣 ≈ 800 越南盾'); await t.fill('#t-cashstart', '5.000.000'); await t.fill('#t-mates', '我 2、小美 2、阿哲、小華'); await t.tick(500); await t.click('[data-act="tripsave"]'); await t.synced();
  const x = t.state().config.main.trips[0]; eq([x.rate, x.cashStart, x.heads, x.mates], [0.00125, 5000000, 2, F.VND.mates]);
});

test('出發前買的：機票會問要不要算進那趟，六張票照人數分', async () => {
  const t = await start({ now: '2030-02-20T20:00:00+08:00', config: { trips: [F.VND] } }); await t.open(); await t.quick({ amt: 54000, desc: '機票' }); await t.click('[data-act="qtripsoon"]', 500); await tap(t, 'qsplit', '__all'); await t.save();
  const m = t.find('機票'); eq([m.amount, m.myShare, m.splits.map(x => x.amt), m.trip, m.tripCat, m.fx || null], [54000, 18000, [18000, 9000, 9000], 'vn', '交通', null]);
  const u = await start({ now: '2029-11-20T20:00:00+08:00', config: { trips: [F.VND] } }); await u.open(); await u.quick({ amt: 100, desc: '假午餐' }); eq(await u.count('[data-act="qtripsoon"]'), 0, '半年前的一般花費不要一直問'); await u.fill('#q-desc', '河內飯店訂金', 500); eq(await u.count('[data-act="qtripsoon"]'), 1);
});

test('旅行中：自動外幣、猜類別、000 鍵、首頁先看這趟', async () => {
  const t = await away(); await t.open(); eq(await t.text('#view .panel h2'), '✈️ 河內'); await t.quick({ amt: 450 }); ok(/不到 1,000/.test(await t.text('#q-fx')), '少打零要提醒'); await t.click('#q-000'); eq(await t.value('#q-amt'), '450000'); await t.fill('#q-amt', '450.000'); await t.fill('#q-desc', '河粉', 500);
  eq(await t.pressed(), ['餐飲', '我', '__me', '越南盾現金'], '河粉是餐飲、先選外幣現金'); await t.save(); const m = t.find('河粉'); eq([m.amount, m.fx, m.date, m.myShare], [563, { cur: 'VND', amt: 450000, rate: 0.00125 }, '2030-05-14', null]);
});

test('大家平分、旅伴先付、只有幾個人有份', async () => {
  const t = await away(); await t.open(); await t.quick({ amt: '1.800.000', desc: '海鮮' }); await tap(t, 'qsplit', '__all'); eq(await t.text('#q-splitsum'), '每人 ₫300,000（NT$ 375），你這邊 ₫600,000（NT$ 750）。其他人要給你 NT$ 1,500。 金額不一樣，自己填'); await t.save(); eq([t.find('海鮮').myShare, t.find('海鮮').splits.map(x => x.amt)], [750, [750, 375, 375]]);
  await t.quick({ amt: '900.000', desc: '包車' }); await tap(t, 'qpaid', '阿哲'); await tap(t, 'qsplit', '__all'); await t.save(); const m = t.find('包車'); eq([m.amount, m.paidBy, m.paidTotal, m.account, m.fx.amt, m.splits], [375, '阿哲', 1125, '旅伴先付', 300000, null]);
  await t.quick({ amt: '200.000', desc: '咖啡' }); await tap(t, 'qsplit', '小美'); await tap(t, 'qsplit', '小美'); await tap(t, 'qsplit', '__me'); await t.save(); eq([t.find('咖啡').myShare, t.find('咖啡').splits], [125, [{ who: '小美', amt: 125 }]], '兩邊各一個人');
  await t.tab('home'); ok(/互抵後兩清/.test(await t.text('[data-act="netperson"][data-n="阿哲"]')), '阿哲欠我 375、我欠他 375：' + await t.text('[data-act="netperson"][data-n="阿哲"]'));
});

test('分帳：改成自己填、當場加旅伴、草稿、下一筆不會帶過去', async () => {
  const t = await away({ config: { trips: [{ ...F.VND, mates: null, heads: 1 }] } }); t.pg.on('dialog', d => d.accept('我 2、小美 2、阿哲、小華')); await t.open(); await t.quick({ amt: '600.000', desc: '按摩' }); await tap(t, 'qsplit', '__set'); eq([await t.value('#q-amt'), t.pg.isClosed()], ['600.000', false], '填旅伴時打好的金額要還在'); await tap(t, 'qsplit', '__all');
  await t.click('#q-splitsum [data-v="__edit"]', 400); eq(await t.value('#m-share'), '200000', '先帶平分的數字'); await t.fill('#m-share', '300000'); await t.pg.evaluate(() => { document.querySelector('#q-who .who-a').value = '100000'; }); await t.save(); eq([t.find('按摩').myShare, t.find('按摩').splits.map(x => x.amt)], [375, [125, 125, 125]]);
  await t.quick({ amt: '120.000', desc: '點心' }); await tap(t, 'qpaid', '小美'); await tap(t, 'qsplit', '__all'); await t.tick(500); await t.open(); eq([await t.value('#q-amt'), (await t.pressed()).slice(1)], ['120.000', ['小美', '__all', '__me', '小美', '阿哲', '小華']], '草稿'); await t.close();
  await t.quick({ amt: '100.000', desc: '假冰' }); await tap(t, 'qsplit', '__all'); await t.click('[data-act="qsave"][data-again]', 500); eq((await t.pressed()).filter(x => /all|小|阿/.test(x)), [], '下一筆從頭開始');
});

test('改成出發前的日期、或不算這趟：回到台幣，分攤不能留著', async () => {
  const t = await away(); await t.open(); await t.quick({ amt: '100.000', desc: '假午餐' }); await tap(t, 'qsplit', '__all'); await t.pg.fill('#q-date', '2030-05-10'); await t.tick(500); eq([await t.text('#q-cur'), await t.count('#q-splitsum'), await t.pg.isVisible('#q-more')], ['NT$', 0, true]); await t.close();
  await t.quick({ amt: 90, desc: '假台灣的' }); await tap(t, 'qsplit', '__all'); await t.click('[data-act="qtoff"]', 400); eq([await t.count('#q-splitsum'), await t.pg.isVisible('#q-more')], [0, true]);
});

test('旅行中點平常的範本、複製舊帳：台幣不能被當成外幣', async () => {
  const twice = [2, 3].map(d => F.row(`2030-05-0${d}`, { desc: '假固定早餐', amount: 77 })), t = await start({ manual: [...F.base(), ...twice], config: { trips: [F.JPY] } }); await t.open(); await t.quick(); eq(await t.count('[data-act="qtpl"]:has-text("假固定早餐")'), 0, '外幣時不列台幣的範本'); await t.close();
  await t.tab('list'); await t.click('.row:has-text("假飲料")'); await t.click('#sheet-root [data-act="copyrow"]'); eq(await t.text('#q-cur'), 'NT$');
});

test('外幣金額記錯可以改，台幣自己換算；事後也能按平分', async () => {
  const t = await away({ manual: [F.row('2030-05-14', { id: 'fx', desc: '計程車', amount: 375, fx: { cur: 'VND', amt: 300000, rate: 0.00125 }, trip: 'vn', tripCat: '交通', account: '越南盾現金', main: '娛樂與個人享受', sub: '旅遊' })] }); await t.open(); await t.tab('list'); await t.click('.row:has-text("計程車")');
  await t.fill('#f-fx', '600000'); eq(await t.value('#f-amt'), '750'); await t.click('[data-act="evenall"]'); await t.click('[data-act="saverow"]'); await t.synced(); const m = t.state().manual.fx; eq([m.amount, m.fx.amt, m.myShare, m.splits.map(x => x.amt)], [750, 600000, 250, [250, 125, 125]]);
});

test('回國後：首頁縮成一行，視窗一層一層回去', async () => {
  const trip = { ...F.JPY, start: '2030-04-20', end: '2030-04-25' }, t = await start({ manual: [...F.base(), ...F.owed(3, { trip: 'jp', tripCat: '餐飲' })], config: { trips: [trip] } }); await t.open(); eq(await t.count('#view [data-act="tripview"]:has-text("待收 600")'), 1);
  const title = () => t.pg.evaluate(() => (document.querySelector('#sheet-root h3') || {}).textContent || null); await t.click('#view [data-act="tripview"]'); const a = await title(); await t.click('#sheet-root [data-act="person"]'); const b = await title(); await t.click('#sheet-root [data-act="settle"]'); await t.close(); eq(await title(), b); await t.pg.keyboard.press('Escape'); await t.tick(500); eq(await title(), a); await t.close(); eq(await t.count('.sheet'), 0);
});
