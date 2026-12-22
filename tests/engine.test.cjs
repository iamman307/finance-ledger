// Synthetic records only — never put real ledger data in this public repository.
const assert = require('assert');
const E = require('../engine.js');

// --- parsers
const app = E.parseApp('2030-01_餐飲.xlsx', [
  ['日期', '帳單', '金額', '類型', '成員', '帳戶', '帳本', '備註'], [null, null, null, null, null, null, null, null],
  ['2030-01-05', '正餐', 120, '支出', '自己', '測試卡', '餐飲', '便當'],
  ['2030-01-06', '代墊款回收', 50, '收入', '自己', '現金', '餐飲', '朋友還錢'],
  ['2030-02-01', '正餐', 99, '支出', '自己', '現金', '餐飲', '跨月'],
  ['2030-01-01 to 2030-01-31', null, null, null, null, null, null, null],
]);
assert.strictEqual(app.month, '2030-01'); assert.strictEqual(app.book, '餐飲'); assert.strictEqual(app.rows.length, 4);

const esun = E.parseBankEsun('2030-01_測試.xlsx', [['s', [
  ['帳號', '000111222333 臺幣綜存'], [],
  ['交易日期', '交易時間', '摘要', '提', '手續費', '存', '帳戶餘額', '存摺備註', '銀行代號/帳號', '轉帳留言'],
  ['*2030/01/10', '10:00:00', 'ＡＴＭ跨行轉', null, 15, '1,000', '5,000', '他行', '999/0000000000123456', null],
  ['2030/01/11', 0.5, '薪資', null, null, 30000, 35000, '公司', null, null],
  ['提醒您'],
]]]);
assert.strictEqual(esun.rows.length, 2);
assert.strictEqual(esun.rows[0].in, 1000); assert.strictEqual(esun.rows[0].fee, 15); assert.strictEqual(esun.rows[1].time, '120000');

const card = E.parseCardEsun('2030-12_測試unicard.xlsx', [['s', [
  ['本期消費明細:'], ['卡號:1234-XXXX-XXXX-9999(測試-正卡)'],
  ['12/30 01/02 測試商店 TWD 120 S'], ['01/02 01/04 海外商店 US 01/03 USD 10 TWD 320'], ['使用點數折抵'],
  ['本期應繳總金額: TWD 440'],
]]]);
assert.deepStrictEqual(card.rows.map(r => [r.date, r.amount]), [['2030-12-30', 120], ['2031-01-02', 320]]);
assert.strictEqual(card.statementTotal, 440);

// --- ledger
const config = {
  bankStart: '2030-01-08', cardAccount: '測試卡',
  ownAccounts: [{ cp: '999/123456', name: '自己的帳戶' }], cpRules: [],
  textRules: [{ desc: '薪資', flow: 'Inflow', bankType: 'SalaryIncome', txType: 'Income' }],
  bankOverrides: [], appMap: [{ book: '餐飲', main: '餐飲', txType: 'Expense', life: 1 }],
  detailMap: [{ main: '餐飲', sub: '正餐', essential: '必要', fixed: '變動', old: '正餐' }],
  specialRules: [{ book: '餐飲', ledger: '餐飲', bill: '代墊款回收', type: '收入', main: '餐飲', txType: 'Expense', life: 1 }],
  splits: [], debts: [{ name: '測試貸款', type: '信貸', principal: 120000, rate: 0.12, n: 12, start: '2030-01' }],
};
const files = [app, esun, { kind: 'card', file: 'c', month: '2030-01', rows: [{ date: '2030-01-06', merchant: 'A', amount: 120 }] }];
const res = E.compute({ files, config, ovr: [], manual: [] });
const s = E.monthStats(res.ledger, '2030-01', config.debts);
assert.strictEqual(s.income, 30000, 'salary from bank counts as income');
assert.strictEqual(s.expense, 70, 'expense 120 minus 50 reimbursement');
assert.strictEqual(res.bank.find(b => b.amount === 1000).type, 'Transfer', 'own account transfer');
assert.strictEqual(res.recon.filter(x => x.status === '成功配對').length, 1, 'card auto-match within 2 days');
assert.ok(res.issues.some(i => i.type === 'APP資料異常'), 'out-of-month row is flagged');
const d = E.debtStatus(config.debts[0], '2030-12');
assert.ok(Math.abs(d.payment - 10661.85) < 0.1 && d.balance === 0, 'amortised loan');

// --- 代墊 (share) + settlement, payroll deduction, multi-match with adjustment, card fees and points
const manual = [
  { id: 'm1', date: '2030-01-09', amount: 4000, desc: '旅館 4 人', account: '測試卡', txType: 'Expense', main: '餐飲', myShare: 2000, splitWith: '朋友' },
  { id: 'm2', date: '2030-01-10', amount: 300, desc: '公司訂餐', account: '薪資扣款', txType: 'Expense', main: '餐飲' },
];
const cardF = { kind: 'card', file: 'c2', month: '2030-01', rows: [
  { date: '2030-01-05', merchant: 'A', amount: 120 }, { date: '2030-01-09', merchant: '旅館', amount: 4000 },
  { date: '2030-01-12', merchant: '國外交易服務費', amount: 30, kind: 'fee' }, { date: '2030-01-12', merchant: '電信', amount: 99, points: 99 },
] };
const appF = E.parseApp('2030-01_餐飲.xlsx', [['日期', '帳單', '金額', '類型', '成員', '帳戶', '帳本', '備註'],
  ['2030-01-05', '正餐', 120, '支出', '自己', '測試卡', '餐飲', '便當'], ['2030-01-20', '代墊款回收', 2000, '收入', '自己', '現金', '餐飲', '朋友還旅館'],
  ['2030-01-14', '正餐', 60, '支出', '自己', '測試卡', '餐飲', '飯'], ['2030-01-14', '飲料', 41, '支出', '自己', '測試卡', '餐飲', '茶']]);
cardF.rows.push({ date: '2030-01-14', merchant: '餐廳', amount: 100 });
const repay = appF.rows.length && E.compute({ files: [appF, cardF], config: { ...config, cardFeeStart: '2030-01' }, ovr: [], manual }).app.find(a => a.bill === '代墊款回收').key;
const twoApps = E.compute({ files: [appF, cardF], config: { ...config, cardFeeStart: '2030-01' }, ovr: [], manual }).app.filter(a => a.date === '2030-01-14').map(a => a.key);
const res2 = E.compute({ files: [appF, cardF], config: { ...config, cardFeeStart: '2030-01' }, manual, ovr: [
  { kind: 'settle', recvKey: 'M|m1', txKey: repay, amount: 2000 },
  { kind: 'cardmatch', appKeys: twoApps, cardKey: res => res, adjust: true },
] });
const s2 = E.monthStats(res2.ledger, '2030-01', []);
assert.strictEqual(res2.receivables[0].amount, 2000); assert.strictEqual(res2.receivables[0].open, 0, 'repayment settles receivable');
assert.strictEqual(s2.income, 300, 'payroll deduction added back as income');
assert.ok(res2.recon.some(x => x.status === '手續費入帳') && res2.recon.some(x => x.status === '點數折抵'));
// expense = 120 + my share 2000 + 300 meal + 101 (60+41) + 30 fee ; repayment no longer reduces expense
const card100 = res2.card.find(c => c.amount === 100).key;
const res3 = E.compute({ files: [appF, cardF], config: { ...config, cardFeeStart: '2030-01' }, manual, ovr: [{ kind: 'settle', recvKey: 'M|m1', txKey: repay, amount: 2000 }, { kind: 'cardmatch', appKeys: twoApps, cardKey: card100, adjust: true }] });
const s3 = E.monthStats(res3.ledger, '2030-01', []);
assert.strictEqual(s3.expense, 120 + 2000 + 300 + 101 - 1 + 30, 'multi-match adjustment of -1 applied');
assert.ok(res3.recon.some(x => x.how === '多筆合併'));
// Stock Claude snapshot: buckets, partial sell cost, fx, binance/bank latest
{
  const sc = E.parseInvestAny('sc', { schema: 'stock-claude', version: 1, fx: { USDTWD: { rate: 30 } }, meta: { updatedAt: '2030-01-02T00:00:00+08:00' },
    quotes: { AAA: { price: 20, asOf: '2030-01-03T00:00:00+08:00' }, '1234': { price: 50 } },
    trades: [
      { date: '2030-01-01', bucket: 'long', ticker: 'AAA', currency: 'USD', side: 'BUY', qty: 10, price: 10, fee: 0, tax: 0, fx: 31 },
      { date: '2030-01-02', bucket: 'long', ticker: 'AAA', currency: 'USD', side: 'SELL', qty: 5, price: 12, fee: 0, tax: 0, fx: 31 },
      { date: '2030-01-01', bucket: 'swing', ticker: '1234', market: 'TW', currency: 'TWD', side: 'BUY', qty: 1000, price: 40, fee: 57, tax: 0, fx: 1 },
      { date: '2030-01-01', bucket: 'swing', ticker: 'ZZZ', currency: 'USD', side: 'BUY', qty: 1, price: 5, fee: 0, tax: 0, fx: 31 },
      { date: '2030-01-02', bucket: 'swing', ticker: 'ZZZ', currency: 'USD', side: 'SELL', qty: 1, price: 6, fee: 0, tax: 0, fx: 31 }],
    binance: { snapshots: [{ date: '2030-01-01', totalTwd: 100 }, { date: '2030-01-02', totalTwd: 200 }] },
    bank: { snapshots: [{ date: '2030-01-02', balance: 999 }, { date: '2030-01-01', balance: 1 }] } });
  const a = sc.holdings.find(h => h.ticker === 'AAA'), tw = sc.holdings.find(h => h.ticker === '1234');
  assert.strictEqual(sc.holdings.length, 2, 'closed position dropped');
  assert.strictEqual(a.account, '長期'); assert.strictEqual(a.costTwd, 1550); assert.strictEqual(a.mvTwd, 3000);
  assert.strictEqual(tw.account, '波段'); assert.strictEqual(tw.costTwd, 40057); assert.strictEqual(tw.mvTwd, 50000);
  assert.strictEqual(sc.external[0].mvTwd, 200); assert.strictEqual(sc.brokerCashTwd, 999);
  assert.strictEqual(sc.asOf, '2030-01-02T16:00:00.000Z');
  assert.strictEqual(E.detectKind('stock-claude-2030-01-03.json'), 'invest');
}
// 電子發票 QR：左碼＋右碼、Big5 品名、Base64 品名
{
  const head = 'AB11223344' + '1151017' + '1234' + '00000064' + '00000069' + '00000000' + '12345678' + 'ydXZt4LAN1UHN/j1juVcRA==';
  assert.strictEqual(head.length, 77);
  const p = E.parseInvoiceQR([head + ':**********:2:3:1:拿鐵:1:65:麵包:1:40', '**:茶葉蛋:2:12']);
  assert.strictEqual(p.inv, 'AB11223344'); assert.strictEqual(p.date, '2026-10-17'); assert.strictEqual(p.amount, 105); assert.strictEqual(p.untaxed, 100);
  assert.strictEqual(p.seller, '12345678'); assert.strictEqual(p.buyer, null); assert.deepStrictEqual(p.items.map(i => i.name), ['拿鐵', '麵包', '茶葉蛋']);
  assert.strictEqual(E.invoiceDesc(p), '拿鐵 等 3 項');
  const big5 = Buffer.concat([Buffer.from(head + ':**********:1:1:0:'), Buffer.from([0xa9, 0x40, 0xb0, 0xd8]), Buffer.from(':1:65')]);
  assert.strictEqual(E.parseInvoiceQR(E.decodeInvoiceQRs([{ bytes: [...big5] }])).items[0].name, '咖啡');
  const b64 = E.parseInvoiceQR([head + ':**********:1:1:2:' + Buffer.from('便當').toString('base64') + ':1:105']);
  assert.strictEqual(b64.items[0].name, '便當');
  assert.strictEqual(E.parseInvoiceQR(['https://example.com']), null);
  assert.strictEqual(E.parseInvoiceQR([head.replace('1151017', '1151399')]), null);
}
// 載具發票 CSV：分組加總、折讓、註腳、配對（同日、網購晚開、金額接近）
{
  const csv = '\uFEFF載具自訂名稱,發票日期,發票號碼,發票金額,發票狀態,折讓,賣方統一編號,賣方名稱,賣方地址,買方統編,消費明細_數量,消費明細_單價,消費明細_金額,消費明細_品名\n' +
    '手機條碼,20300105,AA00000001,100,開立已確認,否,11111111,全聯實業股份有限公司竹北分公司,"竹北市,中正路",,1,100,100,豆漿\n' +
    '手機條碼,20300105,AA00000001,-10,開立已確認,否,11111111,全聯實業股份有限公司竹北分公司,"竹北市,中正路",,1,-10,-10,折讓\n' +
    '手機條碼,20300110,AA00000002,500,開立已確認,否,22222222,明豪企業有限公司,高雄,,1,500,500,口罩\n' +
    '手機條碼,20300112,AA00000003,1186,開立已確認,否,33333333,五味瓶美食股份有限公司,竹北,,1,1186,1186,鍋\n' +
    '手機條碼,20300115,AA00000004,77,開立已確認,否,44444444,凱竹商行,竹北,,1,77,77,綠茶\n' +
    '捐贈或作廢之發票，字軌號碼均會隱末3碼\n';
  const doc = E.parseEinvoiceCSV('123_456.csv', csv);
  assert.strictEqual(doc.file, '2030-01_載具發票.csv'); assert.strictEqual(doc.rows.length, 4);
  assert.strictEqual(doc.rows[0].total, 90); assert.strictEqual(doc.rows[0].store, '全聯'); assert.strictEqual(doc.rows[0].address, '竹北市,中正路');
  assert.strictEqual(E.detectKind('7262032_20261017015440.csv'), 'einvoice');
  const ef = { ...doc, _id: 'einvoice.2030-01.x' };
  const app = E.parseApp('2030-01_餐飲.xlsx', [['日期', '帳單', '金額', '類型', '成員', '帳戶', '帳本', '備註'],
    ['2030-01-06', '正餐', 90, '支出', '自己', '現金', '餐飲', '全聯'], ['2030-01-07', '正餐', 500, '支出', '自己', '現金', '餐飲', '口罩'], ['2030-01-12', '正餐', 1174, '支出', '自己', '現金', '餐飲', '火鍋']]);
  const r = E.compute({ files: [app, ef], config, ovr: [], manual: [] });
  const st = Object.fromEntries(r.einv.map(x => [x.inv, x.status]));
  assert.strictEqual(st.AA00000004, '帳上找不到');
  {
    assert.strictEqual(st.AA00000001, '已對上');
    assert.strictEqual(st.AA00000002, '已對上', 'online order 3 days late, unique amount');
    assert.strictEqual(st.AA00000003, '待確認');
    const sug = r.einv.find(x => x.inv === 'AA00000003').suggest;
    const r2 = E.compute({ files: [app, ef], config, ovr: [{ kind: 'einv', inv: 'AA00000003', action: 'link', key: sug }, { kind: 'einv', inv: 'AA00000004', action: 'ignore' }], manual: [] });
    assert.strictEqual(r2.einv.find(x => x.inv === 'AA00000003').status, '已對上'); assert.strictEqual(r2.einv.find(x => x.inv === 'AA00000004').status, '已忽略');
    assert.strictEqual(r2.ledger.find(x => x.key === sug).store, '五味瓶美食');
  }
  const r3 = E.compute({ files: [ef], config, ovr: [], manual: [{ id: 'm9', date: '2030-01-20', amount: 77, desc: 'x', main: '餐飲', inv: 'AA00000004' }] });
  assert.strictEqual(r3.einv.find(x => x.inv === 'AA00000004').status, '已對上', 'same invoice number links even with date gap');
  assert.strictEqual(r.app.length, 3, 'test app rows parsed');
}
// 發票狀態：紙本／無發票不拿來猜配對；標載具但雲端沒有的會被列出
{
  const csv2 = '\uFEFF載具自訂名稱,發票日期,發票號碼,發票金額,發票狀態,折讓,賣方統一編號,賣方名稱,賣方地址,買方統編,消費明細_數量,消費明細_單價,消費明細_金額,消費明細_品名\n' +
    '手機條碼,20300301,BB00000001,120,開立已確認,否,55555555,早餐店,竹北,,1,120,120,蛋餅\n' +
    '手機條碼,20300320,BB00000002,60,開立已確認,否,66666666,飲料店,竹北,,1,60,60,紅茶\n';
  const f2 = { ...E.parseEinvoiceCSV('x.csv', csv2), _id: 'einvoice.2030-03.x' };
  const mk = (id, date, amount, receipt) => ({ id, date, amount, desc: id, main: '餐飲', receipt });
  // 紙本那筆同金額同天，不能搶走載具發票；載具那筆才是對上的
  const r = E.compute({ files: [f2], config, ovr: [], manual: [mk('paper1', '2030-03-01', 120, 'paper'), mk('car1', '2030-03-02', 120, 'carrier')] });
  const x = r.einv.find(e => e.inv === 'BB00000001');
  assert.strictEqual(x.status, '已對上'); assert.strictEqual(x.match, 'M|car1', 'paper-marked row is not used for carrier matching');
  // 只有紙本那筆時，發票列為帳上找不到（不會被紙本誤配）
  const r2 = E.compute({ files: [f2], config, ovr: [], manual: [mk('paper1', '2030-03-01', 120, 'paper'), mk('none1', '2030-03-01', 120, 'none')] });
  assert.strictEqual(r2.einv.find(e => e.inv === 'BB00000001').status, '帳上找不到');
  // 反向：標載具但雲端沒有 → 列出；CSV 最後一天前 3 天內的先不列；紙本、未標記的不列
  const r3 = E.compute({ files: [f2], config, ovr: [], manual: [mk('c-old', '2030-03-10', 999, 'carrier'), mk('c-new', '2030-03-18', 888, 'carrier'), mk('p', '2030-03-10', 777, 'paper'), mk('legacy', '2030-03-10', 666)] });
  assert.deepStrictEqual(r3.einvMissing, ['M|c-old']);
  assert.strictEqual(r3.app.find(a => a.key === 'M|legacy').receipt, null, 'old records without the field stay unmarked');
}
// 標記重複：不計入收支、預算、卡片對帳
{
  const k = res2.app.find(a => a.date === '2030-01-05' && a.src === 'APP').key;
  const before = E.monthStats(res2.ledger, '2030-01', []).expense;
  const r4 = E.compute({ files: [appF, cardF], config: { ...config, cardFeeStart: '2030-01' }, manual, ovr: [{ kind: 'app', key: k, exclude: '重複' }] });
  assert.strictEqual(r4.app.find(a => a.key === k).include, 0);
  assert.ok(E.monthStats(r4.ledger, '2030-01', []).expense < E.monthStats(E.compute({ files: [appF, cardF], config: { ...config, cardFeeStart: '2030-01' }, manual, ovr: [] }).ledger, '2030-01', []).expense, 'excluded row drops out of expense');
  void before;
}
// 餐費額度：單日超過日常上限的部分算加菜；零用金算日常；食材不算
{
  const plan = { daily: 800, extra: 6000, allowanceSub: '青穎餐費' };
  const L = [
    { date: '2030-05-01', month: '2030-05', type: 'Expense', life: 1, include: 1, dup: 0, main: '餐飲', sub: '正餐', desc: '早餐', amount: 200 },
    { date: '2030-05-01', month: '2030-05', type: 'Expense', life: 1, include: 1, dup: 0, main: '餐飲', sub: '正餐', desc: '火鍋', amount: 1800 },
    { date: '2030-05-02', month: '2030-05', type: 'Expense', life: 1, include: 1, dup: 0, main: '餐飲', sub: '正餐', desc: '便當', amount: 500 },
    { date: '2030-05-02', month: '2030-05', type: 'Expense', life: 1, include: 1, dup: 0, main: '餐飲', sub: '食材', desc: 'costco', amount: 3000 },
    { date: '2030-05-03', month: '2030-05', type: 'Expense', life: 1, include: 1, dup: 0, main: '餐飲', sub: null, desc: '青穎餐費', amount: 1000 },
  ];
  const st = E.mealPlanStatus(L, plan, '2030-05', '2030-05-02');
  assert.strictEqual(st.extra, 1200); assert.strictEqual(st.normal, 1300); assert.strictEqual(st.allowance, 1000); assert.strictEqual(st.today, 500);
  assert.strictEqual(st.extraLeft, 4800);
  const p1 = E.mealPlanProbe(st, plan, { date: '2030-05-02', type: 'Expense', life: 1, include: 1, main: '餐飲', sub: '正餐', desc: '晚餐', amount: 600 });
  assert.strictEqual(p1.after, 1100); assert.strictEqual(p1.add, 300); assert.strictEqual(p1.extraLeft, 4500);
  assert.ok(E.mealPlanProbe(st, plan, { date: '2030-05-02', type: 'Expense', life: 1, include: 1, main: '餐飲', sub: '青穎餐費', desc: '', amount: 1000 }).allowance);
  assert.strictEqual(E.mealPlanStatus(L, null, '2030-05', '2030-05-02'), null);
}
// 旅行：外幣記帳＋刷卡依原幣自動配對、差額補上；彙總
{
  const trip = { id: 't1', name: '日本', start: '2030-06-01', end: '2030-06-05', cur: 'JPY', rate: 0.2, cashAccount: '日幣現金', on: true };
  const manual = [
    { id: 'j1', date: '2030-06-02', amount: 200, fx: { cur: 'JPY', amt: 1000, rate: 0.2 }, desc: '拉麵', account: '測試卡', txType: 'Expense', main: '娛樂與個人享受', sub: '旅遊', trip: 't1', tripCat: '餐飲' },
    { id: 'j2', date: '2030-06-03', amount: 400, fx: { cur: 'JPY', amt: 2000, rate: 0.2 }, myShare: 200, desc: '車票4人', account: '日幣現金', txType: 'Expense', main: '娛樂與個人享受', sub: '旅遊', trip: 't1', tripCat: '交通' },
  ];
  const cardJ = { kind: 'card', file: 'cj', month: '2030-06', rows: [{ date: '2030-06-04', merchant: 'RAMEN TOKYO', amount: 212, origCur: 'JPY', origAmt: 1000 }, { date: '2030-06-04', merchant: '國外交易服務費', amount: 3, kind: 'fee' }] };
  const r = E.compute({ files: [cardJ], config: { ...config, cardFeeStart: '2030-01' }, ovr: [], manual });
  const rc = r.recon.find(x => x.how === '外幣刷卡');
  assert.ok(rc, 'foreign card charge auto-matched by original amount'); assert.strictEqual(rc.amountDiff, 12);
  assert.ok(r.ledger.some(x => x.matchStatus === '匯率差額' && x.amount === 12 && x.trip === 't1'));
  const sm = E.tripSummary(r.ledger, trip);
  assert.strictEqual(sm.mine, 200 + 12 + 200 + 3); assert.strictEqual(sm.others, 200); assert.strictEqual(sm.cashFx, 2000);
  assert.strictEqual(sm.by['餐飲'], 212); assert.strictEqual(sm.by['手續費'], 3);
  assert.ok(E.tripActive(trip, '2030-06-05') && !E.tripActive(trip, '2030-06-06'));
}
// 可能記錯：同日同金額同描述、金額差 5 倍、沒描述的大額
{
  const mk = (k, date, desc, amount, src = 'MANUAL') => ({ key: k, src, date, month: date.slice(0, 7), desc, amount, type: 'Expense', include: 1 });
  const L = [mk('a', '2030-07-01', '燻雞', 100), mk('b', '2030-07-02', '燻雞', 100), mk('c', '2030-07-03', '燻雞', 100), mk('d', '2030-07-04', '燻雞', 1000),
    mk('e', '2030-07-05', '高鐵', 640), mk('f', '2030-07-05', '高鐵', 640), mk('g', '2030-07-06', '', 1620)];
  const r = E.auditMonth(L, '2030-07', []);
  assert.deepStrictEqual(r.map(x => x.kind + ':' + x.key).sort(), ['dup:f', 'nodesc:g', 'outlier:d']);
  assert.strictEqual(E.auditMonth(L, '2030-07', [{ kind: 'auditok', key: 'f' }]).length, 2);
}
// 出發前買的、舊 APP 紀錄也能算進旅行
{
  const trip = { id: 't9', name: '日本', start: '2030-08-10', end: '2030-08-15', cur: 'JPY', rate: 0.2, on: true };
  const appT = E.parseApp('2030-08_餐飲.xlsx', [['日期', '帳單', '金額', '類型', '成員', '帳戶', '帳本', '備註'], ['2030-08-01', '正餐', 300, '支出', '自己', '現金', '餐飲', '藥妝先買']]);
  const k = E.compute({ files: [appT], config, ovr: [], manual: [] }).app[0].key;
  const r = E.compute({ files: [appT], config, ovr: [{ kind: 'app', key: k, trip: 't9', tripCat: '藥妝' }], manual: [{ id: 'p1', date: '2030-07-20', amount: 5000, desc: '機票', main: '娛樂與個人享受', sub: '旅遊', trip: 't9', tripCat: '交通' }] });
  const sm = E.tripSummary(r.ledger, trip);
  assert.strictEqual(sm.mine, 5300); assert.strictEqual(sm.by['藥妝'], 300); assert.strictEqual(sm.by['交通'], 5000);
  assert.strictEqual(E.util.addDays('2030-08-10', -120), '2030-04-12');
}
// 金額欄的四則運算
{
  const c = E.calcAmount;
  assert.strictEqual(c('1200+800'), 2000); assert.strictEqual(c('6400÷4'), 1600); assert.strictEqual(c('3×250'), 750);
  assert.strictEqual(c('(500+300)*2'), 1600); assert.strictEqual(c('1,200'), 1200); assert.strictEqual(c('100-30'), 70);
  assert.strictEqual(c('10/3'), 3.33); assert.strictEqual(c(''), null); assert.ok(isNaN(c('12+')) && isNaN(c('abc')) && isNaN(c('1/0')));
  assert.strictEqual(c('1200='), 1200); assert.ok(E.isFormula('1+2') && !E.isFormula('-5') && !E.isFormula('120'));
}
{ // 代墊對象：解析、每人收回
  const P = (t, a, r) => E.parseWho(t, a, r).map(x => [x.who, x.amt]);
  assert.deepStrictEqual(P('旅伴：彤新', 500), [['彤新', 500]]);
  assert.deepStrictEqual(P('旅伴：青穎媽媽2139；彤新3792', 5931), [['青穎媽媽', 2139], ['彤新', 3792]]);
  assert.deepStrictEqual(P('彤新2323（¥11382）；青穎媽媽1221（¥5984）', 3544), [['彤新', 2323], ['青穎媽媽', 1221]]);
  assert.deepStrictEqual(P('朋友 2,000', 2000), [['朋友', 2000]]);
  assert.deepStrictEqual(P('租車公司（訂錯，待退款）', 2028), [['租車公司', 2028]]);
  assert.deepStrictEqual(P('彤新4500¥；表哥', 1263, 0.2041), [['彤新', 918], ['表哥', 345]]);
  assert.deepStrictEqual(P('阿明、小美', 1000), [['阿明', 500], ['小美', 500]]);
  const pp = E.recvPeople([{ who: 'A', amt: 300 }, { who: 'B', amt: 700 }], null, 1000, null, [{ who: 'B', amount: 700 }, { amount: 100 }]);
  assert.deepStrictEqual(pp.map(p => [p.who, p.open]), [['A', 270], ['B', -70]]);
  const rv = [{ key: 'x', trip: 't', open: 1000, people: E.recvPeople(null, 'A 600；B', 1000, null, []) }, { key: 'y', trip: null, open: 50, people: E.recvPeople(null, 'B', 50, null, []) }];
  const g = E.peopleOwe(rv); assert.deepStrictEqual(g.map(x => [x.who, x.open, x.count]), [['A', 600, 1], ['B', 450, 2]]);
  assert.deepStrictEqual(E.peopleOwe(rv, r => r.trip === 't').map(x => x.who), ['A', 'B']);
}
{ // 旅行退稅
  const trip = { id: 't1', start: '2026-10-28', end: '2026-11-02', cashAccount: '日幣現金' };
  const L = [{ include: 1, type: 'Expense', trip: 't1', amount: 1000, gross: 1000, tripCat: '藥妝', account: '卡', fx: { amt: 5000 } },
    { include: 1, type: 'Income', trip: 't1', amount: 100, gross: 100, account: '日幣現金', fx: { amt: 490 } }];
  const sm = E.tripSummary(L, trip);
  assert.strictEqual(sm.mine, 900); assert.strictEqual(sm.refund, 100); assert.strictEqual(sm.cashFx, -490); assert.strictEqual(sm.by['退稅／退款'], -100); assert.strictEqual(sm.count, 2);
}
console.log('engine tests passed');

// --- 本月還能花
{
  const L = [
    { month: '2030-03', date: '2030-03-05', include: 1, dup: 0, type: 'Income', src: 'BANK', bill: 'SalaryIncome', amount: 70000 },
    { month: '2030-03', date: '2030-03-20', include: 1, dup: 0, type: 'Income', src: 'BANK', bill: 'SalaryIncome', amount: 30000 },
    { month: '2030-03', date: '2030-03-06', include: 1, dup: 0, type: 'Income', src: 'BANK', bill: 'PartnerContribution', amount: 30000 },
    { month: '2030-03', date: '2030-03-06', include: 1, dup: 0, type: 'Expense', life: 1, main: '住房', sub: '房租', amount: 15000, desc: '' },
    { month: '2030-03', date: '2030-03-07', include: 1, dup: 0, type: 'Expense', life: 1, main: '餐飲', sub: '正餐', amount: 1000, desc: '' },
    { month: '2030-03', date: '2030-03-10', include: 1, dup: 0, type: 'Expense', life: 1, main: '餐飲', sub: '正餐', amount: 500, desc: '', trip: 't1' },
    { month: '2030-03', date: '2030-03-05', include: 1, dup: 0, type: 'Expense', life: 1, main: '保險與法定費用', sub: '勞健保', amount: 2000, desc: '' },
    { month: '2030-03', date: '2030-03-10', include: 1, dup: 0, type: 'Expense', life: 1, main: '交通與車輛', sub: '車輛購置', amount: 8000, desc: '兩個月車貸' },
  ];
  const cfg = { debts: [{ name: '車', type: '0%分期', principal: 40000, n: 10, start: '2030-01', payment: 4000 }], budgets: [{ name: 'x', amount: 50000 }],
    monthPlan: { goal: 10000, salary: 65000, partner: 40000, fixed: [{ name: '房租', amount: 16000, subs: ['房租'] }, { name: '車', debt: '車', subs: ['車輛購置'] }] } };
  const x = E.spendPlan(L, cfg, '2030-03', '2030-03-11');
  assert.strictEqual(x.salary.amount, 70000);           // 第一筆薪資才算，第二筆當其他收入
  assert.strictEqual(x.excluded.otherIncome, 30000);
  assert.strictEqual(x.partner.amount, 40000);          // 月中：實際 30000 < 預估 40000 → 用預估
  assert.strictEqual(x.fixed, 16000 + 8000);            // 房租取預估、車貸取實際
  assert.strictEqual(x.spent, 1000);                    // 旅行、勞健保不算
  assert.strictEqual(x.pool, 110000 - 24000 - 10000);
  assert.strictEqual(x.left, 76000 - 1000);
  assert.strictEqual(x.daysLeft, 21);
  const past = E.spendPlan(L, cfg, '2030-03', '2030-04-02');
  assert.strictEqual(past.partner.amount, 30000);       // 月底後用實際
  const est = E.spendPlan([], cfg, '2030-03', '2030-03-01');
  assert.strictEqual(est.income, 105000); assert.strictEqual(est.fixed, 20000);
  assert.strictEqual(E.spendPlan(L, {}, '2030-03', '2030-03-11'), null);
}
console.log('spendPlan ok');
{
  const x = { date: '2030-10-17', amount: 10000, n: 3, interest: 100 };
  const sch = E.cardInstSchedule(x);
  assert.deepStrictEqual(sch.map(p => [p.month, p.principal, p.interest]), [['2030-11', 3333, 33], ['2030-12', 3333, 33], ['2031-01', 3334, 34]]);
  const st = E.cardInstStatus(x, '2030-12');
  assert.strictEqual(st.paid, 1); assert.strictEqual(st.remainingN, 2); assert.strictEqual(st.balance, 6667); assert.strictEqual(st.now.total, 3366);
  assert.strictEqual(E.cardInstStatus(x, '2031-02').status, '已結清');
  assert.strictEqual(E.cardInstForMonth([x], '2030-11').length, 1);
}
console.log('cardInst ok');
{
  const cfg = { mealPlan: { daily: 800, extra: 6000, allowanceSub: 'x' }, budgets: [{ name: '餐飲', main: '餐飲', amount: 25000 }, { name: '娛樂', amount: 15000 }], monthPlan: { goal: 10000, fixed: [] },
    monthOverrides: { '2030-11': { mealPlan: { extra: 5000 }, budgets: { '娛樂': 8000 }, goal: 12000 } } };
  const c = E.monthConfig(cfg, '2030-11');
  assert.strictEqual(c.mealPlan.extra, 5000); assert.strictEqual(c.mealPlan.daily, 800); assert.strictEqual(c.mealPlan.allowanceSub, 'x');
  assert.deepStrictEqual(c.budgets.map(b => b.amount), [25000, 8000]); assert.strictEqual(c.budgets[1].main, undefined);
  assert.strictEqual(c.monthPlan.goal, 12000);
  assert.strictEqual(E.monthConfig(cfg, '2030-12'), cfg);
  assert.strictEqual(cfg.mealPlan.extra, 6000);  // 不改到預設
  assert.deepStrictEqual(E.monthOverrideDiff(cfg, '2030-11').map(d => d.name), ['加菜', '娛樂', '存錢目標']);
}
console.log('monthConfig ok');
{
  const a = { id: 'ta', name: 'A', start: '2030-03-01', end: '2030-03-05', on: true }, b = { id: 'tb', name: 'B', start: '2030-08-10', end: '2030-08-12', on: true };
  assert.deepStrictEqual(E.tripList({ trips: [b, a] }).map(t => t.id), ['ta', 'tb']);
  assert.deepStrictEqual(E.tripList({ trip: a }).map(t => t.id), ['ta']);
  assert.strictEqual(E.tripForDate({ trips: [a, b] }, '2030-08-11').id, 'tb');
  assert.strictEqual(E.tripForDate({ trips: [a, b] }, '2030-06-01'), null);
  assert.strictEqual(E.tripSoonFor({ trips: [a, b] }, '2030-06-01').id, 'tb');
  assert.strictEqual(E.tripSoonFor({ trips: [a, b] }, '2030-01-01').id, 'ta');
  assert.strictEqual(E.tripDays(a), 5);
  assert.strictEqual(E.tripOnHome(a, '2030-03-10', 0), false); assert.strictEqual(E.tripOnHome(a, '2030-03-10', 100), true); assert.strictEqual(E.tripOnHome(b, '2030-03-10', 0), true);
}
console.log('trips ok');
{
  const P = (t, a, r) => E.parseWho(t, a, r).map(x => [x.who, x.amt]);
  assert.deepStrictEqual(P('A ₫400000；B ₫400000', 1000, 0.00125), [['A', 500], ['B', 500]]);
  assert.deepStrictEqual(P('A 400000đ；B', 1000, 0.00125), [['A', 500], ['B', 500]]);
  assert.deepStrictEqual(P('A VND 400000；B 200', 700, 0.00125), [['A', 500], ['B', 200]]);
  assert.deepStrictEqual(P('A ¥1000；B 300', 500, 0.2), [['A', 200], ['B', 300]]);
  assert.strictEqual(E.curSym('VND'), '₫'); assert.strictEqual(E.curSym('JPY'), '¥'); assert.strictEqual(E.curSym('THB'), 'THB');
  assert.ok(E.FX_MARK.test('₫450000') && E.FX_MARK.test('450000đ') && !E.FX_MARK.test('450000'));
}
console.log('vnd ok');
{
  assert.strictEqual(E.thousandDots('450.000'), '450000'); assert.strictEqual(E.thousandDots('1.250.000'), '1250000');
  assert.strictEqual(E.thousandDots('45.5'), '45.5'); assert.strictEqual(E.thousandDots('450.000+120.000'), '450000+120000');
  assert.strictEqual(E.fxAmount('450.000', 'VND'), 450000); assert.strictEqual(E.fxAmount('₫1.250.000', 'VND'), 1250000);
  assert.strictEqual(E.fxAmount('450.000đ'), 450000); assert.strictEqual(E.fxAmount('vnd 450000'), 450000);
  assert.strictEqual(E.fxAmount('12.5', 'USD'), 12.5); assert.strictEqual(E.fxAmount('1.500', 'JPY'), 1500);
  const P = (t, a, r) => E.parseWho(t, a, r).map(x => [x.who, x.amt]);
  assert.deepStrictEqual(P('A 400.000đ；B', 1000, 0.00125), [['A', 500], ['B', 500]]);
  assert.deepStrictEqual(P('A ₫400.000；B ₫400.000', 1000, 0.00125), [['A', 500], ['B', 500]]);
  assert.deepStrictEqual(P('A vnd 400000；B', 1000, 0.00125), [['A', 500], ['B', 500]]);
  assert.deepStrictEqual(P('A 1.500；B', 2000, null), [['A', 2], ['B', 1998]]); // 沒有外幣記號的點照舊是小數
}
console.log('vnd thousand-dots ok');
{ // 匯入防呆：解析失敗或筆數大減時不寫入
  const rows = n => Array.from({ length: n }, (_, i) => ({ date: '2030-10-' + String(1 + (i % 28)).padStart(2, '0'), amount: 100 + i }));
  const old = { kind: 'card', rows: rows(154) };
  let c = E.importCheck({ kind: 'card', rows: [], problems: ['沒有解析到任何交易，請確認是玉山信用卡帳單 xlsx'] }, old);
  assert.ok(c.block && !c.confirm); assert.ok(c.reasons.some(r => r.includes('154')));
  c = E.importCheck({ kind: 'bank', rows: [], problems: [] }, { kind: 'bank', rows: rows(40) }); // 表頭對了但日期格式變了：0 筆
  assert.ok(c.block); assert.strictEqual(c.was, 40);
  c = E.importCheck({ kind: 'bank', rows: [], problems: [] }, null); assert.ok(c.block); // 新檔案 0 筆也不寫
  c = E.importCheck({ kind: 'card', rows: rows(30), problems: [] }, old); assert.ok(!c.block && c.confirm); // 154 → 30
  c = E.importCheck({ kind: 'card', rows: rows(150), problems: [] }, old); assert.ok(!c.block && !c.confirm); // 小幅變動照寫
  c = E.importCheck({ kind: 'card', rows: rows(3), problems: [] }, { kind: 'card', rows: rows(6) }); assert.ok(!c.confirm); // 原本很少筆不擋
  const appDoc = { kind: 'app', rows: [...rows(2), ...Array.from({ length: 5 }, () => ({ date: '2030-10-01', amount: null }))], problems: [] };
  c = E.importCheck(appDoc, null); assert.ok(c.block); assert.strictEqual(c.n, 2); // 金額欄讀不到
  c = E.importCheck(app, null); assert.ok(!c.block); assert.strictEqual(c.n, 3); // 正常 APP 檔的期間註腳列不算壞
  c = E.importCheck({ kind: 'invest', holdings: [], external: [] }, { kind: 'invest', holdings: [{}, {}] }); assert.ok(c.block);
  c = E.importCheck({ kind: 'invest', holdings: [{}], external: [] }, null); assert.ok(!c.block);
}
console.log('import guard ok');
{ // 旅行預算
  const t = { id: 'tv', start: '2031-05-13', end: '2031-05-18', budget: 60000, budgetBy: { 餐飲: 12000, 購物: 0 } };
  const rows = [
    { date: '2031-02-01', type: 'Expense', amount: 15000, tripCat: '交通' }, // 機票，出發前買的
    { date: '2031-05-13', type: 'Expense', amount: 3000, tripCat: '餐飲' },
    { date: '2031-05-14', type: 'Expense', amount: 9000, tripCat: '餐飲' },
    { date: '2031-05-14', type: 'Expense', amount: 6000, tripCat: '購物' },
  ];
  const sm = { rows, mine: 33000, by: { 交通: 15000, 餐飲: 12000, 購物: 6000 } };
  assert.strictEqual(E.tripBudget({ ...t, budget: 0, budgetBy: {} }, sm, '2031-05-14'), null); // 沒設預算：不顯示
  let b = E.tripBudget(t, sm, '2031-05-15');
  assert.strictEqual(b.phase, 'during'); assert.strictEqual(b.pre, 15000); assert.strictEqual(b.left, 27000);
  assert.strictEqual(b.daysLeft, 4); assert.strictEqual(b.perDay, 6750); // 27000 ÷ 4 天（含今天）
  assert.strictEqual(b.paceSpent, 15000 + 45000 * 3 / 6); assert.strictEqual(b.ahead, 33000 - 37500);
  assert.deepStrictEqual(b.cats.map(c => [c.cat, c.left]), [['餐飲', 0]]); // 0 的類別不算有設
  b = E.tripBudget(t, sm, '2031-04-01'); assert.strictEqual(b.phase, 'before'); assert.strictEqual(b.perDay, 4500); assert.strictEqual(b.ahead, null);
  b = E.tripBudget(t, { ...sm, mine: 71000 }, '2031-05-20'); assert.strictEqual(b.phase, 'after'); assert.ok(b.over); assert.strictEqual(b.left, -11000); assert.strictEqual(b.perDay, null);
  b = E.tripBudget({ ...t, budget: null }, sm, '2031-05-15'); assert.strictEqual(b.budget, null); assert.strictEqual(b.cats.length, 1); // 只設類別預算也可以
  const refund = [...rows, { date: '2031-05-16', type: 'Income', amount: 1000, tripCat: '退稅／退款' }];
  assert.strictEqual(E.tripBudget(t, { rows: refund, mine: 32000, by: sm.by }, '2031-05-16').left, 28000);
}
console.log('trip budget ok');
{
  // 旅伴互相代墊：我先付的（應收）、旅伴先付的（應付）、跟旅伴借的現金，算出每個人的淨額
  const trip = { id: 'tv', name: '測試旅行', start: '2031-05-13', end: '2031-05-18', cur: 'VND', rate: 0.00125, cashAccount: '越南盾現金', on: true,
    borrow: [{ who: '小美', amt: 800000 }] };
  const man = [
    { id: 'n1', date: '2031-05-13', amount: 4000, myShare: 1000, splits: [{ who: '小美', amt: 1000 }, { who: '阿哲', amt: 1000 }, { who: '阿哲女友', amt: 1000 }], desc: '機場接送', txType: 'Expense', main: '娛樂與個人享受', trip: 'tv', tripCat: '交通', account: '現金' },
    { id: 'n2', date: '2031-05-14', amount: 500, paidBy: '旅伴：阿哲', paidTotal: 2000, desc: '晚餐', txType: 'Expense', main: '娛樂與個人享受', trip: 'tv', tripCat: '餐飲', account: '旅伴先付', fx: { cur: 'VND', amt: 400000, rate: 0.00125 } },
    { id: 'n3', date: '2031-05-15', amount: 300, paidBy: '小美', desc: '咖啡', txType: 'Expense', main: '娛樂與個人享受', trip: 'tv', tripCat: '餐飲', account: '旅伴先付' },
  ];
  const cfgT = { ...config, trips: [trip] };
  const r1 = E.compute({ files: [], config: cfgT, ovr: [], manual: man });
  assert.strictEqual(r1.ledger.find(r => r.key === 'M|n2').amount, 500, '旅伴先付：我的消費是我那份');
  assert.strictEqual(r1.ledger.find(r => r.key === 'M|n2').gross, 500, '旅伴先付：不算我幫別人付');
  assert.ok(!r1.receivables.some(r => r.key === 'M|n2'), '旅伴先付不會變成應收');
  assert.deepStrictEqual(r1.payables.map(p => [p.who, p.amount, p.open, p.kind]), [['阿哲', 500, 500, 'paid'], ['小美', 300, 300, 'paid'], ['小美', 1000, 1000, 'loan']]);
  const sm = E.tripSummary(r1.ledger, trip);
  assert.strictEqual(sm.mine, 1800); assert.strictEqual(sm.others, 3000); assert.strictEqual(sm.borrowedFx, 800000);
  const net = Object.fromEntries(E.tripNet(r1, trip).map(n => [n.who, [n.owesMe, n.iOwe, n.net]]));
  assert.deepStrictEqual(net, { 小美: [1000, 1300, -300], 阿哲: [1000, 500, 500], 阿哲女友: [1000, 0, 1000] });
  // 互抵：小美欠我 1000、我欠小美 1300 → 互抵 1000，剩我欠 300
  const nm = E.tripNet(r1, trip).find(n => n.who === '小美');
  const plan = E.offsetPlan(nm);
  assert.strictEqual(plan.amount, 1000);
  assert.deepStrictEqual(plan.settles, [{ key: 'M|n1', amount: 1000 }]);
  assert.deepStrictEqual(plan.pays, [{ key: 'LOAN|tv|0|小美', amount: 1000 }]); // 從最早的一筆開始沖（借款記在出發日）
  const tx = 'offset:tv:1';
  const ovr = [...plan.settles.map(x => ({ kind: 'settle', recvKey: x.key, who: '小美', txKey: tx, amount: x.amount })), ...plan.pays.map(x => ({ kind: 'paysettle', payKey: x.key, who: '小美', txKey: tx, amount: x.amount }))];
  const r2 = E.compute({ files: [], config: cfgT, ovr, manual: man });
  const n2 = E.tripNet(r2, trip).find(n => n.who === '小美');
  assert.deepStrictEqual([n2.owesMe, n2.iOwe, n2.net], [0, 300, -300]);
  assert.strictEqual(E.offsetPlan(n2).amount, 0, '只剩單向就不用互抵');
  assert.strictEqual(E.tripNet(r2, trip).find(n => n.who === '阿哲').net, 500, '其他人不受影響');
  // 用現金還小美 300：錢包檢查要算成現金流出
  const r3 = E.compute({ files: [], config: cfgT, manual: man, ovr: [...ovr, { kind: 'paysettle', payKey: 'M|n3', who: '小美', txKey: 'cash:x', amount: 300, createdAt: '2031-05-20T10:00:00Z' }] });
  assert.ok(!E.tripNet(r3, trip).some(n => n.who === '小美'), '結清後就不列');
  assert.strictEqual(E.cashCheck(r3, {}, '2031-05').cashOut, 300);
  // 還錢那筆有記在帳上（例如 APP 記了「還小美」）：選它當付款紀錄後，那筆不再算成消費
  const back = { id: 'n4', date: '2031-05-20', amount: 300, desc: '還小美', txType: 'Expense', main: '其他', account: '現金' };
  const r4 = E.compute({ files: [], config: cfgT, manual: [...man, back], ovr: [...ovr, { kind: 'paysettle', payKey: 'M|n3', who: '小美', txKey: 'M|n4', amount: 300 }] });
  assert.strictEqual(r4.app.find(a => a.key === 'M|n4').type, 'Transfer');
  assert.strictEqual(r4.payables.find(p => p.key === 'M|n3').open, 0);
  // 借款輸入
  assert.deepStrictEqual(E.parseBorrow('小美 ₫800.000；阿哲 1,000,000\n阿哲女友 500000', 'VND').list, [{ who: '小美', amt: 800000 }, { who: '阿哲', amt: 1000000 }, { who: '阿哲女友', amt: 500000 }]);
  assert.deepStrictEqual(E.parseBorrow('小美；阿哲 ¥3000', 'JPY'), { list: [{ who: '阿哲', amt: 3000 }], bad: ['小美'] });
  assert.deepStrictEqual(E.tripBorrow({ ...trip, borrow: [{ who: 'X', amt: 1000, twd: 2 }, { who: '', amt: 5 }] }).map(l => [l.who, l.twd]), [['X', 2]]);
  assert.deepStrictEqual(E.tripBorrow({ ...trip, borrow: undefined, loans: [{ who: 'X', amt: 1 }] }), [], '舊的 loans 欄位不讀');
}
console.log('trip net settle ok');
{
  // 依品項分帳：沒標人的是我的；折扣、稅按比例分
  const items = [['河粉', 2, 60000, ''], ['春捲', 1, 80000, '小美'], ['啤酒', 2, 30000, '阿哲'], ['咖啡', 1, 40000, '小美'], ['折扣', 1, -20000]];
  const r = E.itemSplit(items, 280000, 350, 0.00125, '我'); // 品項 300,000，折扣後帳單 280,000
  assert.strictEqual(r.itemsTotal, 300000);
  assert.deepStrictEqual(r.fx, [{ who: '小美', amt: 112000 }, { who: '阿哲', amt: 56000 }]);
  assert.deepStrictEqual(r.people, [{ who: '小美', amt: 140 }, { who: '阿哲', amt: 70 }]);
  assert.strictEqual(r.mine, 140);
  const odd = E.itemSplit([['A', 1, 333, 'X'], ['B', 1, 333, 'Y'], ['C', 1, 334]], 1000, 1001, 1);
  assert.strictEqual(odd.mine + odd.people.reduce((a, x) => a + x.amt, 0), 1001, '四捨五入的差算我的，總額不變');
  const t = E.itemSplit([['A', 1, 100, '旅伴：小美'], ['B', 3, 50]], 250, 250, 1);
  assert.deepStrictEqual([t.mine, t.people], [150, [{ who: '小美', amt: 100 }]]);
  assert.deepStrictEqual(E.itemSplit([['A', 1, 100], ['B', 1, 50]], 150, 150, 1).people, [], '都沒標人＝全部是我的');
  assert.strictEqual(E.itemSplit([], 150, 150, 1), null);
}
console.log('item split ok');
// 載具發票配對（加索引後）：金額差 0.5 的邊界、日期視窗、同分時先手動再 APP
{
  const inv = (no, date, total) => ({ inv: no, date, total, status: '', items: [], seller: 's', store: 's' });
  const f = { kind: 'einvoice', file: 'e', rows: [inv('CC00000001', '2030-04-10', 120), inv('CC00000002', '2030-04-10', 200), inv('CC00000003', '2030-04-20', 77), inv('CC00000004', '2030-04-25', 300)], from: '2030-04-01', to: '2030-04-30' };
  const mk = (id, date, amount) => ({ id, date, amount, desc: id, main: '餐飲', receipt: 'carrier' });
  const r = E.compute({ files: [f], config: {}, ovr: [], manual: [mk('a', '2030-04-11', 120.49), mk('b', '2030-04-10', 200.5), mk('c', '2030-04-26', 77), mk('d', '2030-04-26', 310), mk('e', '2030-04-27', 305)] });
  const g = n => r.einv.find(x => x.inv === n);
  assert.deepStrictEqual([g('CC00000001').status, g('CC00000001').match], ['已對上', 'M|a'], '差 0.49 元算同金額');
  assert.deepStrictEqual([g('CC00000002').status, g('CC00000002').suggest], ['待確認', 'M|b'], '差 0.5 元不算同金額，列待確認');
  assert.deepStrictEqual([g('CC00000003').status, g('CC00000003').how], ['已對上', '金額相同'], '6 天內唯一一筆');
  assert.deepStrictEqual([g('CC00000004').status, g('CC00000004').suggest], ['待確認', 'M|d'], '金額接近、1 天內，挑金額最接近的');
}
console.log('einvoice index ok');
// 載具 CSV 數量、單價空白：數量當 1、單價當 0（不是 0 個）
{
  const csv = '\uFEFF載具自訂名稱,發票日期,發票號碼,發票金額,發票狀態,折讓,賣方統一編號,賣方名稱,賣方地址,買方統編,消費明細_數量,消費明細_單價,消費明細_金額,消費明細_品名\n' +
    '手機條碼,20300105,AA00000009,100,開立已確認,否,11111111,測試店,竹北,,,,100,豆漿\n';
  const it = E.parseEinvoiceCSV('x.csv', csv).rows[0].items[0];
  assert.deepStrictEqual([it.qty, it.price, it.amount], [1, 0, 100]);
}
console.log('einvoice blanks ok');

// ---- 手動記的收入：現金的一直算；存進銀行的在那個月明細匯入前先算，匯入後換成銀行那筆，不重複
{
  const cfg = { bankStart: '2030-01-01', cardAccount: '玉山 unicard', textRules: [{ desc: '薪資', flow: 'Inflow', bankType: 'SalaryIncome', txType: 'Income' }] };
  const inc = (id, account, date, amount) => ({ id, date, amount, desc: id, account, txType: 'Income', main: '收入' });
  const manual = [inc('cash', '現金', '2030-05-03', 1500), inc('salary', '玉山', '2030-05-05', 40000), inc('next', '玉山', '2030-06-05', 40000)];
  const bank = { kind: 'bank', account: '玉山', acctNo: '1', file: '2030-05_玉山.xlsx', month: '2030-05', rows: [{ date: '2030-05-05', time: '090000', desc: '薪資', in: 40000, out: 0 }] };
  const inLedger = files => E.compute({ files, config: cfg, ovr: [], manual }).ledger.filter(r => r.type === 'Income').map(r => r.src + ':' + (r.manualId || r.bill)).sort();
  assert.deepStrictEqual(inLedger([]), ['MANUAL:cash', 'MANUAL:next', 'MANUAL:salary']);
  assert.deepStrictEqual(inLedger([bank]), ['BANK:SalaryIncome', 'MANUAL:cash', 'MANUAL:next'], '五月明細匯入後，手動的五月薪水換成銀行那筆');
}
// ---- 一月：用去年底的資料推估今年，不能整個空掉
{
  const L = []; for (const m of ['2029-10', '2029-11', '2029-12']) L.push({ month: m, date: m + '-05', include: 1, dup: 0, type: 'Expense', life: 1, amount: 9000, main: '住房', sub: '房租', desc: '房租', fixed: '固定' }, { month: m, date: m + '-06', include: 1, dup: 0, type: 'Income', bill: 'SalaryIncome', src: 'BANK', amount: 40000 });
  L.push({ month: '2030-01', date: '2030-01-02', include: 1, dup: 0, type: 'Expense', life: 1, amount: 100 });
  const p = E.projectYear(L, [], '2030', '2029-12');
  assert.deepStrictEqual([p.actualMonths, p.restMonths, p.regInc, p.exp], [0, 12, 40000, 9000]);
  assert.strictEqual(E.recurring(L, '2029-12', []).length, 1);
}
// ---- 固定支出換了寫法（# → 房租）還是同一項，不能算兩次
{
  const row = (m, sub, desc, amount, fixed) => ({ month: m, date: m + '-05', include: 1, dup: 0, type: 'Expense', life: 1, amount, main: '住房', sub, desc, fixed });
  const L = [row('2030-01', '房租', '#', 9000, '固定'), row('2030-02', '房租', '#', 9000, '固定'), row('2030-03', '房租', '房租', 9000, '固定'), row('2030-04', '房租', '房租三月', 9000, '固定'),
    row('2030-02', '修繕', '換燈', 300, '變動'), row('2030-03', '修繕', '換燈', 310, '變動'), row('2030-04', '修繕', '換燈', 320, '變動'), row('2030-04', '修繕', '油漆', 5000, '變動')];
  const r = E.recurring(L, '2030-04', []);
  assert.deepStrictEqual(r.map(x => [x.desc, x.avg, x.months]), [['房租', 9000, 4], ['換燈', 310, 3]]);
  assert.deepStrictEqual(r[0].names, ['房租三月'], '不同寫法列在旁邊，符號和細項本身的名字不列');
}
// ---- 關鍵字：空格、頓號、加號都是分隔，不分大小寫
{
  assert.deepStrictEqual(E.kwList(['電話 Claude irent', '富邦+媽媽代墊']), ['電話', 'Claude', 'irent', '富邦', '媽媽代墊']);
  assert.deepStrictEqual(E.kwList('按摩、采耳, 美甲'), ['按摩', '采耳', '美甲']); assert.deepStrictEqual(E.kwList(null), []);
  const row = { type: 'Expense', life: 1, include: 1, desc: 'CLAUDE 月費', main: '日常生活' };
  assert.strictEqual(E.budgetMatch({ main: '數位生產力', keywords: ['電話 Claude irent'] }, row), true); assert.strictEqual(E.budgetMatch({ main: '數位生產力', keywords: ['電話'] }, row), false);
}
// ---- 緊急預備金：這個月還沒過完就不拿來平均
{
  const r = (m, amount) => ({ month: m, include: 1, type: 'Expense', life: 1, essential: '必要', amount });
  const L = [r('2030-03', 30000), r('2030-04', 30000), r('2030-05', 3000)], nw = { '2030-05': { 緊急預備金: 60000 } };
  assert.strictEqual(E.emergencyMonths(L, nw, '2030-05', [], '2030-05-04').avgEssential, 30000);
  assert.strictEqual(E.emergencyMonths(L, nw, '2030-05', [], '2030-06-01').avgEssential, 21000, '過完的月份照算');
}
// ---- 存檔時間（UTC）換成當地日期
assert.strictEqual(E.util.localDate(new Date(2030, 4, 1, 0, 30)), '2030-05-01'); assert.strictEqual(E.util.localDate('不是時間'), ''); assert.strictEqual(E.util.localDate(null), '');
console.log('bugfix round 2026-12 ok');

// ---- Stock Claude 備份：有沒有改看 updatedAt；看不懂或空的不備份；比較新、筆數少很多時保留原本那份
{
  const mk = (n, o = {}) => JSON.stringify({ schema: 'stock-claude', version: 1, trades: Array.from({ length: n }, (_, i) => ({ id: 't' + i, ticker: 'AAA', qty: 1 })), cashEvents: [], plans: [{ id: 'p', high: o.high || 100 }], quotes: { AAA: { price: o.price || 1 } }, meta: { updatedAt: o.at === undefined ? '2030-01-10T10:00:00+08:00' : o.at, lastExportAt: o.exp } });
  const a = E.stockBackup(mk(12));
  assert.deepStrictEqual([a.trades, a.events, a.count], [12, 0, 12]);
  assert.strictEqual(E.stockBackup(mk(12, { price: 9, high: 130, exp: 'x' })).rev, a.rev, '報價、近期高點、匯出時間變了不算有改');
  assert.notStrictEqual(E.stockBackup(mk(12, { at: '2030-01-11T10:00:00+08:00' })).rev, a.rev);
  assert.notStrictEqual(E.stockBackup(mk(12, { at: null })).rev, E.stockBackup(mk(13, { at: null })).rev, '沒有 updatedAt 就比整份內容');
  for (const bad of ['', '{', 'null', '[]', mk(0), JSON.stringify({ schema: 'other', trades: [1], cashEvents: [] }), JSON.stringify({ schema: 'stock-claude', trades: [1] })]) assert.strictEqual(E.stockBackup(bad), null);
  const why = (remote, mine) => (E.stockBackupKeep(remote, E.stockBackup(mine)) || {}).why || null;
  assert.strictEqual(why(mk(12, { at: '2030-02-01T00:00:00+08:00' }), mk(12)), 'newer');
  assert.strictEqual(why(mk(12), mk(12)), null); assert.strictEqual(why('壞掉', mk(12)), null);
  assert.strictEqual(why(mk(12), mk(2, { at: '2030-02-01T00:00:00+08:00' })), 'fewer', '手機資料被清掉後重新記的，不能蓋掉完整備份');
  assert.strictEqual(why(mk(12), mk(7, { at: '2030-02-01T00:00:00+08:00' })), null); assert.strictEqual(why(mk(4), mk(1, { at: '2030-02-01T00:00:00+08:00' })), null, '本來就沒幾筆的不擋');
}
console.log('stock backup ok');

// ---- 從描述猜分類
{
  const row = (desc, main, sub, date = '2030-05-01') => ({ desc, main, sub, date });
  const m = E.catModel([row('午餐 滷肉飯', '餐飲', '正餐'), row('雞腿飯', '餐飲', '正餐'), row('無糖綠茶', '餐飲', '飲料'), row('Uber 飲料', '餐飲', '飲料'), row('機車加油', '交通與車輛', '油資'), row('加油 95', '交通與車輛', '油資'), row('衛生紙', '日常生活', '日用品'), row('牙膏 衛生紙', '日常生活', '日用品')]);
  const g = d => { const x = E.guessCat(m, d, '2030-05-10'); return x && [x.main, x.sub]; };
  assert.deepStrictEqual(g('豬扒飯'), ['餐飲', '正餐'], '沒記過也能從「飯」猜'); assert.deepStrictEqual(g('加油'), ['交通與車輛', '油資']); assert.deepStrictEqual(g('ｕｂｅｒ 飲料'), ['餐飲', '飲料'], '全形也認得');
  assert.deepStrictEqual(g('衛生紙×3'), ['日常生活', '日用品']); assert.strictEqual(g('電影票'), null, '完全沒線索就不猜'); assert.strictEqual(g(''), null); assert.strictEqual(E.guessCat(E.catModel([]), '飯', '2030-05-10'), null);
  const moved = E.catModel([row('月費', '日常生活', null, '2028-01-01'), row('月費', '日常生活', null, '2028-02-01'), row('月費', '數位生產力', '軟體/訂閱', '2030-05-01')]); assert.strictEqual(E.guessCat(moved, '月費', '2030-05-10').main, '數位生產力', '改過分類的話，以最近的為準');
}
console.log('guess category ok');

// ---- 代墊收回對銀行：選了轉帳就不用再分類；先記「轉帳了」的，明細匯入後自動對上；還旅伴的轉帳不算消費
{
  const cfg = { bankStart: '2030-01-01', trips: [{ id: 'tx', name: '旅行', start: '2030-05-01', end: '2030-05-03', cur: 'JPY', rate: 0.2 }] };
  const m = (id, amount, my) => ({ id, date: '2030-05-02', amount, myShare: my, desc: id, main: '餐飲', account: '現金', txType: 'Expense', splits: [{ who: '小美', amt: amount - my }] });
  const manual = [m('a', 300, 100), m('b', 500, 100), { id: 'c', date: '2030-05-02', amount: 400, desc: 'c', main: '餐飲', account: '旅伴先付', txType: 'Expense', paidBy: '阿哲', trip: 'tx' }];
  const bank = rows => ({ kind: 'bank', account: '玉山', acctNo: '1', file: '2030-05_玉山.xlsx', month: '2030-05', rows: rows.map((r, i) => ({ time: '09000' + i, desc: '轉帳', in: 0, out: 0, ...r })) });
  const run = (ovr, rows) => E.compute({ files: [bank(rows)], config: cfg, ovr, manual });
  const later = id => ({ kind: 'settle', recvKey: 'M|' + id, who: '小美', txKey: 'bank:x1', amount: id === 'a' ? 200 : 400, createdAt: '2030-05-06T04:00:00Z' });
  let r = run([later('a'), later('b')], [{ date: '2030-05-05', in: 600 }]);
  assert.deepStrictEqual([r.bank[0].type, r.bank[0].bankType, r.issues.length], ['Transfer', 'FriendPayment', 0], '兩筆合計 600 對到同一筆轉帳，不用再分類'); assert.ok(r.receivables.every(x => x.open === 0));
  r = run([later('a'), later('b')], [{ date: '2030-05-05', in: 600 }, { date: '2030-05-07', in: 600 }]); assert.strictEqual(r.issues.filter(i => i.type === '銀行待分類').length, 2, '有兩筆一樣的就不猜');
  r = run([later('a'), later('b')], [{ date: '2030-06-05', in: 600 }]); assert.strictEqual(r.bank[0].type, 'Pending', '差太多天不算');
  r = run([], [{ date: '2030-05-05', in: 600 }]); const key = r.bank[0].key; r = run([{ ...later('a'), txKey: key }], [{ date: '2030-05-05', in: 600 }]); assert.strictEqual(r.bank[0].type, 'Transfer', '直接選了那筆轉帳');
  const pay = { kind: 'paysettle', payKey: 'M|c', who: '阿哲', txKey: 'bank:y1', amount: 400, createdAt: '2030-05-06T04:00:00Z' };
  r = run([pay], [{ date: '2030-05-06', out: 400 }]); assert.strictEqual(r.bank[0].type, 'Transfer'); assert.ok(!r.ledger.some(x => x.src === 'BANK'), '還旅伴的轉帳不會再算一次消費'); assert.strictEqual(r.payables[0].open, 0);
  assert.strictEqual(E.cashCheck(run([later('a')], []), {}, '2030-05', '現金').cashIn, 0, '轉帳不算進錢包現金');
}
// ---- 還沒記到的固定支出
{
  const cfg = { monthPlan: { goal: 0, salary: 1, partner: 0, fixed: [{ name: '房租', amount: 9000, main: '住房', subs: ['房租'] }, { name: '訂閱', amount: 300, subs: ['軟體/訂閱'] }, { name: '新項目', amount: 100, subs: ['沒記過'] }, { name: '車貸', debt: '車貸' }] }, debts: [{ name: '車貸', type: '車貸', principal: 100, rate: 0, n: 10, start: '2030-01', payment: 10 }] };
  const row = (date, sub, main, amount) => ({ date, month: date.slice(0, 7), include: 1, dup: 0, type: 'Expense', life: 1, main, sub, amount, desc: sub });
  const L = [row('2030-03-05', '房租', '住房', 9000), row('2030-04-05', '房租', '住房', 9000), row('2030-03-20', '軟體/訂閱', '數位生產力', 300), row('2030-04-20', '軟體/訂閱', '數位生產力', 300)];
  const names = (day, extra = []) => E.fixedPending([...L, ...extra], cfg, '2030-05', '2030-05-' + day).map(x => x.name);
  assert.deepStrictEqual(names('01'), []); assert.deepStrictEqual(names('04'), ['房租']); assert.deepStrictEqual(names('19'), ['房租', '訂閱']); assert.deepStrictEqual(names('25'), ['房租', '訂閱', '新項目']);
  assert.deepStrictEqual(names('25', [row('2030-05-05', '房租', '住房', 9000)]), ['訂閱', '新項目'], '記了就不列');
  const x = E.fixedPending(L, cfg, '2030-05', '2030-05-10')[0]; assert.deepStrictEqual([x.day, x.last.amount], [5, 9000]);
  assert.deepStrictEqual(x.recent.map(r => r.desc), [x.last.desc], '同一個寫法只列最近一次');
}
{ // 收過、還過的：同一次記的併成一組
  const at = '2030-05-10T04:00:00.000Z', res = { app: [], card: [], receivables: [{ key: 'r1', who: '小美', desc: '晚餐', trip: 'tx' }, { key: 'r2', who: '小美', desc: '門票', trip: 'tx' }], payables: [{ key: 'p1', who: '小美', desc: '計程車', trip: 'tx' }],
    bank: [{ key: 'B1', date: '2030-05-11', settledBy: 'bank:x' }] };
  const ovr = [{ _id: '1', kind: 'settle', recvKey: 'r1', who: '小美', txKey: 'offset:tx:a', amount: 200, createdAt: at }, { _id: '2', kind: 'paysettle', payKey: 'p1', who: '小美', txKey: 'offset:tx:a', amount: 200, createdAt: at }, { _id: '3', kind: 'settle', recvKey: 'r2', who: '小美', txKey: 'bank:x', amount: 300, createdAt: at },
    { _id: '4', kind: 'settle', recvKey: 'r1', txKey: 'cash:z', amount: 50, createdAt: '2030-05-12T04:00:00.000Z' }, { _id: '5', kind: 'cardmatch' }];
  const h = E.settleHistory(res, ovr); assert.deepStrictEqual(h.map(x => [x.who, x.got, x.paid, x.offset, x.ids, x.how]), [['小美', 50, 0, 0, ['4'], ['現金']], ['小美', 300, 0, 200, ['1', '2', '3'], ['互抵', '轉帳（5/11 那筆）']]]);
  assert.deepStrictEqual(h[1].trips, ['tx']);
}
{ // 傳給對方的明細：括號內的備註不帶出去
  const A = [{ date: '2030-05-02', desc: '門票（刷我的卡（含手續費））', amount: 1200 }, { date: '2030-05-01', desc: '晚餐', amount: 300.4 }], B = [{ date: '2030-05-03', desc: '計程車', amount: 500 }];
  assert.strictEqual(E.settleText({ title: '假旅行', recv: A }), '假旅行\n\n5/1 晚餐 300\n5/2 門票 1,200\n\n你要給我 1,500 元');
  assert.ok(E.settleText({ title: 'x', recv: A, pay: B }).endsWith('小計 500\n\n互抵後你要給我 1,000 元')); assert.ok(E.settleText({ title: 'x', recv: B, pay: B }).endsWith('互抵後剛好兩清')); assert.ok(E.settleText({ title: 'x', pay: B }).endsWith('我要給你 500 元'));
}
{ // 跟上個月同期、跟前三個月平均比
  const r = (date, amount, o = {}) => ({ date, month: date.slice(0, 7), type: 'Expense', life: 1, include: 1, main: '餐飲', fixed: '變動', amount, ...o });
  const L = [r('2030-03-31', 100), r('2030-02-10', 40), r('2030-02-28', 60), r('2030-03-05', 5000, { fixed: '固定' }), r('2030-03-06', 7000, { trip: 'tx' }), r('2030-01-10', 200)];
  assert.deepStrictEqual(E.paceVsLast(L, '2030-03', '2030-03-31'), { cur: 100, last: 100, diff: 0, prev: '2030-02', day: 28 }); assert.strictEqual(E.paceVsLast(L, '2030-02', '2030-03-31'), null, '只看這個月');
  assert.deepStrictEqual(E.catShift(L, '2030-03').餐飲, { cur: 12100, avg: 150, diff: 11950 }); assert.strictEqual(E.catShift(L, '2030-02'), null, '前面只有一個月有帳，不比');
}
console.log('history, text & compare ok');
{ // 載具發票：標了無發票、刷卡折一兩塊、拆單、合併、整家略過、差一點的原因
  const cfg = { bankStart: '2030-01-01', detailMap: [['餐飲', '正餐'], ['餐飲', '食材'], ['日常生活', '日用品']].map(([main, sub]) => ({ main, sub, essential: '必要', fixed: '變動' })), appMap: [], bankTypes: {}, textRules: [], cpRules: [], bankOverrides: [], specialRules: [], splits: [], ownAccounts: [], cardAccount: '玉山 unicard' };
  let n = 0; const M = (date, amount, desc, o = {}) => ({ id: 'm' + ++n, date, amount, desc, main: '餐飲', sub: '正餐', account: '現金', txType: 'Expense', life: 1, receipt: 'carrier', ...o });
  const V = (inv, date, total, store, items = [], o = {}) => ({ inv, date, total, store, seller: store + '股份有限公司', sellerId: store, status: '開立已確認', items: items.map(([name, amount]) => ({ name, amount })), ...o });
  const run = (manual, rows, ovr = [], extra = []) => { const r = E.compute({ files: [{ kind: 'einvoice', file: 'x', from: '2030-05-01', to: '2030-05-31', rows }, ...extra], config: cfg, ovr, manual }); return Object.fromEntries(r.einv.map(x => [x.inv, x])); };
  const d = '2030-05-10';
  { const m = [M(d, 1500, '假鐵鍋飯', { receipt: 'none' }), M(d, 1530, '假香皂'), M(d, 100, '別的東西', { receipt: 'none' })]; const r = run(m, [V('A', d, 1500, '極品鐵鍋飯'), V('B', d, 100, '某某超商')]);
    assert.deepStrictEqual([r.A.status, r.A.match, r.A.how], ['已對上', 'M|' + m[0].id, '金額和店名相同']); assert.strictEqual(r.B.status, '帳上找不到', '只有金額一樣、店名對不上：可能是另一筆漏記，不能自動對掉'); }
  { const m = [M('2030-05-12', 800, '蝦蝦購物 襪子+毛巾', { receipt: 'none' })]; const r = run(m, [V('A', d, 350, '蝦蝦購物'), V('B', d, 450, '蝦蝦購物'), V('C', d, 60, '蝦蝦購物')].slice(0, 2)); assert.deepStrictEqual([r.A.match, r.B.match, r.A.how], ['M|' + m[0].id, 'M|' + m[0].id, '2 張合起來相同']); }
  { const m = [M(d, 500, '全全超市 食材', { sub: '食材' }), M(d, 230, '全全超市 抹布', { main: '日常生活', sub: '日用品' }), M(d, 88, '全全超市 茶')]; const r = run(m, [V('A', d, 730, '全全超市')]); assert.deepStrictEqual([r.A.status, r.A.match, r.A.also, r.A.how], ['已對上', 'M|' + m[0].id, ['M|' + m[1].id], '2 筆帳合起來相同']); }
  { const m = [M(d, 630, '全全超市食材'), M('2030-05-20', 200, '假早餐')]; const r = run(m, [V('A', d, 730, '全全超市'), V('F', '2030-05-20', 50, '外送平台', [['外送費 xx', 30], ['平台費', 20]])]);
    assert.deepStrictEqual([r.A.status, r.A.suggest, r.A.why, r.A.fixable], ['待確認', 'M|' + m[0].id, '只差一個數字，可能打錯', true]); assert.deepStrictEqual([r.F.status, r.F.suggest, r.F.fixable], ['待確認', 'M|' + m[1].id, false]); assert.ok(/外送費/.test(r.F.why)); }
  { const rows = [V('A', d, 40, '假交易所', [['交易處理費', 40]]), V('B', d, 90, '假交易所')], skip = { _id: 'k', kind: 'einvskip', sellerId: '假交易所' }; const a = run([], rows), b = run([M(d, 90, '假交易所')], rows, [skip, { _id: 'e', kind: 'einv', inv: 'B', action: 'link', key: 'M|m' + (n) }]);
    assert.deepStrictEqual([a.A.status, a.B.status], ['帳上找不到', '帳上找不到']); assert.deepStrictEqual([b.A.status, b.A.skipped], ['已忽略', true]); assert.strictEqual(b.B.status, '已對上', '手動對過的不受整家略過影響'); }
  { const card = { kind: 'card', bank: '玉山', file: '2030-06_玉山unicard.xlsx', month: '2030-06', statementTotal: 58, rows: [{ date: d, post: d, merchant: '假超商', amount: 58, origCur: 'TWD', origAmt: 58, last4: '0000', section: 'purchase', flag: '', installment: null, kind: 'purchase' }] };
    const m = [M(d, 60, '假飯糰', { account: '玉山 unicard' })], pre = E.compute({ files: [card], config: cfg, ovr: [], manual: m }); const r = run(m, [V('A', d, 58, '某某超商')], [{ _id: 'p', kind: 'cardmatch', appKeys: ['M|' + m[0].id], cardKey: pre.card[0].key, adjust: true }], [card]); assert.deepStrictEqual([r.A.status, r.A.how], ['已對上', '跟刷卡帳單的金額相同']); }
}
{ // 資料健檢
  const at = s => `2030-05-10T04:00:${s}.000Z`, m = (id, o) => ({ id, date: '2030-05-10', amount: 100, desc: '假午餐', account: '現金', main: '餐飲', createdAt: at('00'), ...o });
  const debt = { name: '假手機', principal: 6000, n: 3, start: '2030-05', type: '0%分期' }, cfg = { detailMap: [{ main: '餐飲', sub: '正餐' }], debts: [debt, { ...debt, principal: 7000 }, { ...debt }] };
  const man = [m('a'), m('b', { createdAt: at('03') }), m('c', { desc: '假晚餐' }), m('d', { desc: '假晚餐', createdAt: '2030-05-10T09:00:00.000Z' }), m('e', { desc: '整批' }), m('f', { desc: '整批' }), { _id: 'g', photos: ['photos/x.jpg'] }, m('h', { main: '交通啊' }), m('i', { main: '收入', txType: 'Income' })];
  const r = E.healthCheck(cfg, man, [], { receivables: [{ key: 'r', desc: '門票', open: -50 }, { key: 's', desc: '水', open: 0 }] });
  assert.deepStrictEqual(r.map(x => [x.kind, x.id ?? x.index ?? x.key]), [['shell', 'g'], ['debt', 2], ['double', 'b'], ['over', 'r'], ['cat', 'h']]); assert.ok(/只剩 1 張照片/.test(r[0].text) && /隔 3 秒/.test(r[2].text));
  assert.deepStrictEqual(E.healthCheck({}, [m('a')], [], {}), []);
}
console.log('einvoice & health ok');
{ // 從通知文字抓金額、店名、日期：抓不準就留空
  const p = s => { const r = E.parsePay(s, '2030-05-14'); return [r.amount, r.shop, r.date, r.card]; };
  assert.deepStrictEqual(p('您的假假信用卡末四碼0000於05/14 19:03消費NT$120元，商店：假超商-一號店'), [120, '假超商-一號店', '2030-05-14', true]);
  assert.deepStrictEqual(p('【假銀行】您於 假假福利中心 刷卡 1,234 元，可用額度 NT$88,000'), [1234, '假假福利中心', null, true]);
  assert.deepStrictEqual(p('２０３０／０５／１２ 於 85假咖啡 消費 ＮＴ＄ 75.00'), [75, '85假咖啡', '2030-05-12', false], '全形也要會讀');
  assert.deepStrictEqual(p('訂單成立 雞腿飯 $100 飲料 $50 運費 $30 合計 $180'), [180, null, null, false]);
  assert.deepStrictEqual(p('A $100 B $50'), [null, null, null, false], '不知道是哪個就不填'); assert.deepStrictEqual(p('餘額 3,000 元，恭喜獲得回饋 NT$50'), [null, null, null, false]);
  assert.strictEqual(p('12/31 消費金額:2,500')[2], null, '太久以前的日期不採用'); assert.deepStrictEqual(p(''), [null, null, null, false]);
  assert.deepStrictEqual(p('您在「假全店」消費 NT$59'), [59, '假全店', null, false], '引號拿掉'); assert.strictEqual(p('您在 假商店 消費 NT$ 45')[1], '假商店'); assert.strictEqual(p('NT$ 45 特約商店 假超市')[1], '假超市'); assert.deepStrictEqual(p('消費 USD 12.50 (約 NT$ 400)')[0], 400);
  for (const s of ['US$ 12.50', '日幣 1,200 元', '餘額 3000', 'https://example.com/a1', '回饋 5%']) assert.strictEqual(p(s)[0], null, s + '：外幣、餘額不是台幣花費');
  assert.deepStrictEqual(p('假午餐 120').slice(0, 2), [120, '假午餐']); assert.deepStrictEqual(p('250 假計程車').slice(0, 2), [250, '假計程車']); assert.strictEqual(p('02/30 消費 NT$10，05/12')[2], '2030-05-12', '不存在的日期跳過');
}
console.log('share text ok');
{ // 旅伴人數平分、匯率、旅行類別、很早就買的機票、換外幣不算花掉
  assert.deepStrictEqual(E.parseMates('我 2、小美 2，阿哲；小華x2人, Max'), { heads: 2, mates: [{ who: '小美', n: 2 }, { who: '阿哲', n: 1 }, { who: '小華', n: 2 }, { who: 'Max', n: 1 }] });
  assert.deepStrictEqual(E.parseMates(''), { heads: 1, mates: [] }); assert.deepStrictEqual(E.parseMates('小美、小美 3').mates, [{ who: '小美', n: 3 }], '重複的名字只留一個');
  const trip = { ...E.parseMates('我 2、小美 2、阿哲、小華') }; assert.strictEqual(E.matesText(trip), '我 2、小美 2、阿哲、小華'); assert.strictEqual(E.tripSize(trip), 6); assert.strictEqual(E.matesText({}), ''); assert.strictEqual(E.tripSize(null), 1);
  for (const [total, me, mates] of [[1000, 2, trip.mates], [100, 1, trip.mates], [2209, 2, trip.mates], [1, 1, trip.mates], [100, 0, trip.mates]]) { const x = E.headSplit(total, me, mates); assert.strictEqual(x.mine + x.people.reduce((a, p) => a + p.amt, 0), total, `${total} 分完要剛好`); if (!me) assert.strictEqual(x.mine, 0); }
  assert.deepStrictEqual(E.headSplit(1000, 2, trip.mates).people.map(p => p.amt), [333, 167, 167]); assert.strictEqual(E.headSplit(1125, 2, trip.mates).mine, 375, '我的份剛好整數就不要被別人的零頭影響');
  assert.deepStrictEqual([E.headSplit(99.5, 1, [{ who: 'a', n: 1 }]).mine, E.headSplit(99.5, 1, [{ who: 'a', n: 1 }]).people[0].amt], [50.5, 49], '有小數也要剛好分完'); assert.strictEqual(E.headSplit(100, 0, []), null);
  const rate = (t, c) => { const x = E.tripRate(t, c); return x && [x.rate, x.ok]; };
  assert.deepStrictEqual(rate('0.00123', 'VND'), [0.00123, true]); assert.deepStrictEqual(rate('815', 'VND'), [0.00122699, true], '1 台幣換 815 盾'); assert.deepStrictEqual(rate('6,150/5,000,000', 'VND'), [0.00123, true]); assert.deepStrictEqual(rate('４.９', 'JPY'), [0.204082, true]); assert.deepStrictEqual(rate('32.1', 'USD'), [32.1, true]);
  assert.strictEqual(rate('12', 'VND')[1], false, '怎麼看都不對的要提醒'); assert.strictEqual(E.tripRate('abc', 'VND'), null); assert.strictEqual(E.tripRate('0', 'JPY'), null); assert.deepStrictEqual(rate('', 'TWD'), [1, true]);
  for (const [d, c] of [['機票', '交通'], ['Grab 去機場', '交通'], ['飯店', '住宿'], ['飯店早餐', '餐飲'], ['越南河粉', '餐飲'], ['樂園門票', '門票娛樂'], ['按摩', '門票娛樂'], ['手工燈籠', '購物'], ['防曬', '藥妝'], ['eSIM', '其他'], ['小費', '其他'], ['假的東西', null]]) assert.strictEqual(E.tripCatHint(d), c, d);
  const far = { trips: [{ id: 'v', name: '河內', on: true, start: '2030-12-01', end: '2030-12-06' }] };
  assert.strictEqual(E.tripSoonFor(far, '2030-05-01', '假午餐'), null); assert.strictEqual(E.tripSoonFor(far, '2030-05-01', '機票').id, 'v'); assert.strictEqual(E.tripSoonFor(far, '2030-05-01', '河內訂金').id, 'v'); assert.strictEqual(E.tripSoonFor(far, '2029-10-01', '機票'), null, '一年以前的不問'); assert.strictEqual(E.tripSoonFor(far, '2030-10-01').id, 'v');
  const res = { bank: [{ date: '2030-11-05', dup: 0, bankType: 'CashWithdrawal', amount: -10000 }], ledger: [], receivables: [], payables: [] }, nw = { '2030-10': { 現金: 1000 }, '2030-11': { 現金: 4800 } }, tr = { ...far.trips[0], cur: 'VND', rate: 0.00123, cashStart: 5000000 };
  let cc = E.cashCheck(res, nw, '2030-11', '現金', [tr]); assert.deepStrictEqual([cc.gap, cc.swapHint], [6200, { id: 'v', name: '河內', twd: 6150 }], '差的錢剛好是換外幣的');
  cc = E.cashCheck(res, nw, '2030-11', '現金', [{ ...tr, cashPaid: { month: '2030-11', twd: 6150 } }]); assert.deepStrictEqual([cc.gap, cc.swapHint, cc.swaps.length], [50, null, 1]);
  assert.strictEqual(E.cashCheck(res, nw, '2030-11', '現金', [{ ...tr, start: '2031-06-01', end: '2031-06-05' }]).swapHint, null, '半年後的旅行不相干'); assert.strictEqual(E.cashCheck(res, nw, '2030-11', '現金').gap, 6200);
}
console.log('trip party ok');
console.log('settle & fixed ok');
