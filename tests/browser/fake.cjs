// 瀏覽器測試用的假資料。人名、店名、金額全部是編的，不要從帳本抄。
'use strict';
const NOW = '2030-05-14T19:30:00+08:00'; // 測試裡的「現在」：星期二晚上

// 一筆手動記的帳
const row = (date, o = {}) => ({
  id: 'x' + Math.random().toString(36).slice(2, 9), date, amount: 100, desc: '假午餐', main: '餐飲', sub: '正餐', account: '現金',
  txType: 'Expense', life: 1, receipt: 'none', via: 'quick', createdAt: date + 'T04:00:00.000Z', ...o,
});
// 平常的底：五月 1～12 號每天一筆、四月八筆
const base = () => {
  const out = [];
  for (let k = 1; k <= 12; k++) out.push(row(`2030-05-${String(k).padStart(2, '0')}`, { id: 'a' + k, desc: k % 3 ? '假午餐' : '假飲料', sub: k % 3 ? '正餐' : '飲料', amount: 80 + k * 5, account: k % 2 ? '現金' : '玉山 unicard' }));
  for (let k = 1; k <= 8; k++) out.push(row(`2030-04-${String(k * 3).padStart(2, '0')}`, { id: 'b' + k, desc: '假晚餐' + k, amount: 200 + k }));
  return out;
};
// 幫小美先付的：每筆 300，我負擔 100，她欠 200
const owed = (n, o = {}) => Array.from({ length: n }, (_, i) => row(`2030-05-0${i + 1}`, { id: 's' + i, desc: `假代墊${i}`, amount: 300, myShare: 100, splitWith: '小美', splits: [{ who: '小美', amt: 200 }], ...o }));

const config = (o = {}) => ({
  version: 3, bankStart: '2030-01-01', cardAccount: '玉山 unicard', payrollAccounts: ['薪資扣款'],
  ownAccounts: [], cpRules: [], bankOverrides: [], specialRules: [], splits: [], trips: [],
  textRules: [
    { desc: '薪資', flow: 'Inflow', bankType: 'SalaryIncome', txType: 'Income' },
    { desc: '轉帳還款', flow: 'Inflow', bankType: 'FriendPayment', txType: 'Transfer' },
  ],
  bankTypes: {
    SalaryIncome: { zh: '薪資', txType: 'Income' }, FriendPayment: { zh: '代墊款返還', txType: 'Transfer' },
    UnclassifiedInflow: { zh: '待分類入帳', txType: 'Pending' },
  },
  appMap: [{ book: '餐飲', main: '餐飲', txType: 'Expense', life: 1 }],
  detailMap: [
    ['餐飲', '正餐', '必要', '變動'], ['餐飲', '飲料', '非必要', '變動'], ['餐飲', '食材', '必要', '變動'], ['交通與車輛', '油資', '必要', '變動'],
    ['娛樂與個人享受', '旅遊', '非必要', '變動'], ['住房', '房租', '必要', '固定'], ['數位生產力', '軟體/訂閱', '必要', '固定'],
  ].map(([main, sub, essential, fixed]) => ({ main, sub, essential, fixed })),
  debts: [
    { name: '假信貸', type: '信貸', principal: 100000, rate: 0.03, n: 60, start: '2029-06', payment: 1797 },
    { name: '舊手機', type: '0%分期', principal: 6000, rate: 0, n: 6, start: '2029-01', payment: 1000 },
  ],
  budgets: [{ name: '餐飲', main: '餐飲', amount: 9000 }, { name: '娛樂', main: '娛樂與個人享受', amount: 3000 }, { name: '食材', subs: ['食材'], amount: 1500 }],
  mealPlan: { daily: 500, extra: 2000 },
  monthPlan: {
    goal: 5000, salary: 40000, partner: 10000,
    fixed: [{ name: '房租', amount: 9000, main: '住房', subs: ['房租'] }, { name: '訂閱', amount: 500, main: '數位生產力', subs: ['軟體/訂閱'], keywords: ['雲端 影音'] }],
  },
  ...o,
});
const stateJson = ({ manual = base(), config: c = {}, ovr = {}, nw = {} } = {}) => JSON.stringify({ config: { main: config(c) }, ovr, manual: Object.fromEntries(manual.map(m => [m.id, m])), nw });

// 匯入過的明細（raw/YYYY-MM.json 裡的一個檔）
const bank = (month, rows) => ({ [`bank.${month}.x`]: {
  kind: 'bank', bank: '玉山', account: '玉山', acctNo: '00001111', file: `${month}_玉山.xlsx`, month, problems: [], hash: 'h',
  rows: rows.map(r => ({ time: '120000', post: null, out: 0, in: 0, fee: 0, bal: 1000, note: '', cp: '', msg: '', ...r })),
} });
const card = (month, rows) => ({ [`card.${month}.x`]: { kind: 'card', bank: '玉山', file: `${month}_玉山unicard.xlsx`, month, statementTotal: 1, problems: [], hash: 'h', rows: rows.map(r => ({ section: 'purchase', kind: 'purchase', ...r })) } });
const einvoice = (month, rows) => ({ [`einvoice.${month}.x`]: { kind: 'einvoice', file: `${month}_載具發票.csv`, month, from: `${month}-01`, to: `${month}-28`, rows: rows.map(([inv, date, total, store, items = []]) => ({
  inv, date, total, store, card: '', allowance: false, address: '', seller: store + '股份有限公司', sellerId: store, status: '開立已確認', items: items.map(([name, amount]) => ({ name, amount, qty: 1, price: amount })),
})) } });

const JPY = { id: 'jp', name: '假旅行', start: '2030-05-12', end: '2030-05-20', cur: 'JPY', rate: 0.2, cashAccount: '日幣現金', on: true };
const VND = { id: 'vn', name: '河內', start: '2030-05-12', end: '2030-05-16', cur: 'VND', rate: 0.00125, cashAccount: '越南盾現金', cashStart: 5000000, heads: 2, mates: [{ who: '小美', n: 2 }, { who: '阿哲', n: 1 }, { who: '小華', n: 1 }], on: true };

module.exports = { NOW, row, base, owed, config, stateJson, bank, card, einvoice, JPY, VND };
