// 記一筆
'use strict';
const { test, eq, ok, start, F } = require('./lib.cjs');

test('記一筆：存上去、首頁看得到、馬上可以改', async () => {
  const t = await start(); await t.open();
  await t.quick({ amt: 66, desc: '假豆漿', cat: ['餐飲', '飲料'], acct: '現金' }); await t.save();
  const m = t.find('假豆漿'); eq([m.amount, m.date, m.main, m.sub, m.account], [66, '2030-05-14', '餐飲', '飲料', '現金']);
  ok(/假豆漿/.test(await t.text('.panel:has(h2:text-is("最近記的"))')), '首頁的「最近記的」要看得到');
  await t.quick({ amt: 70, desc: '假紅茶', cat: '餐飲' }); await t.click('[data-act="qsave"]:not([data-again])', 100);
  await t.click('.toast [data-act="editrow"]'); eq(await t.value('#f-desc'), '假紅茶', '按「修改」打開的是剛記的那筆');
});

test('金額可以打算式、打錯會擋', async () => {
  const t = await start(); await t.open();
  await t.quick({ amt: '1,200+30*2', desc: '假算式', cat: '餐飲' }); eq(await t.text('#q-calc'), '= 1,260'); await t.save(); eq(t.find('假算式').amount, 1260);
  await t.quick({ amt: '12+', desc: '假壞的', cat: '餐飲' }); await t.toasts(); await t.click('[data-act="qsave"]:not([data-again])');
  ok(/看不懂/.test(await t.toasts()), '要說算式看不懂'); eq(await t.count('#qform'), 1, '視窗不能關掉');
});

test('從描述猜分類；自己選過就不再改', async () => {
  const eat = [1, 2, 3, 4].map(i => F.row(`2030-05-0${i}`, { desc: '假滷肉飯', amount: 50 + i })), ride = [1, 2, 3, 4].map(i => F.row(`2030-05-0${i}`, { desc: '假機車加油', main: '交通與車輛', sub: '油資', amount: 100 + i }));
  const t = await start({ manual: [...F.base(), ...eat, ...ride] }); await t.open();
  await t.quick({ amt: 95, desc: '假雞腿飯' }); eq((await t.pressed()).slice(0, 2), ['餐飲', '正餐'], '沒記過的也猜得到'); eq(await t.text('.qlbl i'), '猜的');
  await t.click('[data-act="qcatopen"]'); await t.click('#q-cats [data-act="qmain"][data-v="娛樂與個人享受"]'); await t.fill('#q-desc', '假雞腿飯 加油', 500);
  eq((await t.pressed())[0], '娛樂與個人享受', '自己選過的不能蓋掉'); await t.save(); eq(t.find('假雞腿飯 加油').main, '娛樂與個人享受');
});

test('描述選好之後馬上點分類，第一下就要有反應', async () => {
  const t = await start(); await t.open(); await t.quick({ amt: 99 });
  await t.pg.click('#q-desc'); await t.pg.keyboard.type('假飲料'); await t.tick(50); await t.pg.click('#q-cats [data-act="qmain"][data-v="交通與車輛"]'); await t.tick(100);
  eq((await t.pressed())[0], '交通與車輛');
});

test('昨天、其他日期', async () => {
  const t = await start(); await t.open();
  await t.quick({ amt: 10, desc: '假昨天', cat: '餐飲' }); await t.click('[data-act="qday"][data-v="2030-05-13"]'); await t.save(); eq(t.find('假昨天').date, '2030-05-13');
  await t.quick({ amt: 10, desc: '假上週', cat: '餐飲' }); await t.pg.evaluate(() => { const e = document.querySelector('#q-date'); e.value = '2030-05-07'; e.dispatchEvent(new Event('change')); }); await t.tick(200);
  eq(await t.text('.qdate'), '5/7'); await t.save(); eq(t.find('假上週').date, '2030-05-07');
});

test('記到一半 App 被關掉：再打開接著記', async () => {
  const t = await start(); await t.open(); await t.quick({ amt: 88, desc: '假記到一半', cat: '餐飲' }); await t.click('[data-act="qday"][data-v="2030-05-12"]', 600);
  await t.open(); eq([await t.value('#q-amt'), await t.value('#q-desc')], ['88', '假記到一半']); await t.save();
  eq([t.find('假記到一半').date, await t.pg.evaluate(() => localStorage.getItem('fin.draft'))], ['2030-05-12', null], '日期也要記得，存好就清掉草稿');
});

test('打到一半點到外面或按返回：先問一次', async () => {
  const t = await start(); await t.open(); await t.quick({ amt: 888, desc: '假一半' });
  await t.pg.mouse.click(195, 20); await t.tick(200); eq(await t.count('#qform'), 1, '點外面不能直接關'); ok(/還沒儲存/.test(await t.toasts()), '要說還沒儲存');
  await t.tick(6000); await t.pg.keyboard.press('Escape'); await t.tick(200); eq(await t.count('#qform'), 1); await t.pg.keyboard.press('Escape'); await t.tick(400); eq(await t.count('#qform'), 0, '再按一次才關');
});

test('記下並繼續：上一筆的分攤、分類不會帶到下一筆', async () => {
  const t = await start(); await t.open(); await t.quick({ amt: 1000, desc: '假聚餐', cat: '餐飲' });
  await t.click('#q-more summary'); await t.fill('#m-share', '500'); await t.fill('#q-who .who-n', '小美'); await t.click('[data-act="qsave"][data-again]', 500);
  eq(await t.pressed(), ['現金'], '分類要重新選'); await t.fill('#q-amt', '2000'); await t.fill('#q-desc', '假下一筆', 500); if (!(await t.pressed()).includes('餐飲')) await t.click('#q-cats [data-act="qmain"][data-v="餐飲"]');
  await t.save(); eq([t.find('假聚餐').myShare, t.find('假聚餐').splits, t.find('假下一筆').myShare, t.find('假下一筆').splits], [500, [{ who: '小美', amt: 500 }], null, null]);
});

test('同一天同金額同描述：先提醒，再按一次才存第二筆', async () => {
  const t = await start({ manual: [...F.base(), F.row('2030-05-14', { id: 'one', desc: '假咖啡', amount: 60 })] }); await t.open();
  await t.quick({ amt: 60, desc: '假咖啡', cat: '餐飲' }); await t.toasts(); await t.click('[data-act="qsave"]:not([data-again])', 500); ok(/已經記過一筆/.test(await t.toasts()), '要提醒'); eq(await t.count('#qform'), 1);
  await t.save(); eq(t.rows().filter(m => m.desc === '假咖啡').length, 2);
});

test('記收入：現金收入明細看得到；常用範本會切回支出', async () => {
  const twice = [2, 3].map(d => F.row(`2030-05-0${d}`, { desc: '假固定早餐', amount: 77 })), t = await start({ manual: [...F.base(), ...twice] }); await t.open();
  await t.quick(); await t.click('[data-act="qtype"][data-v="Income"]'); await t.fill('#q-amt', '1500'); await t.fill('#q-desc', '假賣二手'); await t.click('#q-cats [data-act="qacct"][data-v="現金"]'); await t.save();
  await t.tab('list'); ok(/假賣二手/.test(await t.text()), '明細裡要有');
  await t.quick(); await t.click('[data-act="qtype"][data-v="Income"]'); await t.click('[data-act="qtpl"]:has-text("假固定早餐")'); await t.save();
  eq(t.rows().filter(m => m.desc === '假固定早餐').map(m => m.txType), ['Expense', 'Expense', 'Expense'], '範本都是支出');
});

test('連點兩下：只存一筆，也不會點到後面的東西', async () => {
  const t = await start({ latency: 200 }); await t.open(); await t.quick({ amt: 77, desc: '假連點', cat: '餐飲' });
  const b = await t.pg.locator('[data-act="qsave"]:not([data-again])').boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
  await t.pg.touchscreen.tap(x, y); await t.pg.clock.runFor(120); await t.pg.touchscreen.tap(x, y); await t.synced();
  eq(t.rows().filter(m => m.desc === '假連點').length, 1); eq([await t.text('h1.view'), await t.count('.sheet')], ['2030年5月', 0], '還在首頁、沒有打開別的');
});
