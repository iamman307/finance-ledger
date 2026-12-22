// 匯入 Excel 和載具發票
'use strict';
const { test, eq, ok, start } = require('./lib.cjs'), { book, rows } = require('../make-xlsx.cjs');
const file = (name, data) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.isBuffer(data) ? data : Buffer.from(book([['Sheet1', rows(data)]])) });
const day = d => 47602 + d; // 2030-04-29 之後第幾天的 Excel 日期序號：day(2)＝2030-05-01
const APP = [['日期', '帳單', '金額', '類型', '成員', '帳戶', '帳本', '備註'], ...[2, 3, 4].map(d => [day(d), '餐飲', 90 + d, '支出', '自己', '現金', '日常', '假午餐'])];
const ESUN = [['帳號：0000111122223'], [null], ['交易日期', '交易時間', '摘要', '提', '存', '手續費', '餘額', '存摺備註', '對方銀行代碼/帳號', '轉帳留言'], ...[2, 3].map(d => [day(d), '09:08:01', '轉帳', null, 5000 + d, null, 90000, null, '004/0000999988887', '謝謝'])];
const CARD = [['玉山銀行信用卡帳單'], ['本期應繳總金額： TWD 3,210'], ['繳款幣別'], ['TWD 1,000 3,210 321'], ['本期消費明細'], ['卡號：0000-XXXX-XXXX-1234(正卡)'], ['05/03 05/05 假商店 TWD 1,210'], ['05/04 05/06 假旅館 JPY 10,000 TWD 2,000 S']];
const pick = async (t, files) => { await t.pg.setInputFiles('#pick-files', files); await t.until(() => t.count('#view h2:text-is("檢查結果")'), '沒有出現檢查結果'); await t.tick(300); return t.text('.panel:has(h2:text-is("檢查結果"))'); };

test('匯入帳單：寫進去；同樣的檔再選一次是「未變更」', async () => {
  const t = await start(), files = [file('2030-05_日常.xlsx', APP), file('2030-05_玉山.xlsx', ESUN), file('2030-06_玉山unicard.xlsx', CARD)]; await t.open(); await t.tab('data'); ok(/新增 3/.test(await pick(t, files)), '三個新檔');
  await t.click('[data-act="impgo"]'); await t.synced(); const raw = JSON.parse(t.gh.files['raw/2030-05.json']); eq(Object.values(raw).map(d => [d.kind, d.rows.length]).sort(), [['app', 3], ['bank', 2]]); eq(Object.values(raw).find(d => d.kind === 'app').rows[0].date, '2030-05-01');
  await t.open(); await t.tab('data'); const n = t.gh.commits.length, s = await pick(t, files); ok(/未變更 3/.test(s), s); eq(await t.count('[data-act="impgo"]:not([disabled])'), 0, '沒有東西要寫就不用出現按鈕'); eq(t.gh.commits.length, n);
});

test('讀不了的檔：各自說清楚，好的照樣匯入', async () => {
  const xls = Buffer.alloc(2048); xls.writeUInt32BE(0xD0CF11E0, 0); const locked = Buffer.from(xls); locked.write('EncryptedPackage', 640, 'utf16le');
  const t = await start(); await t.open(); await t.tab('data'); const s = await pick(t, [file('2030-05_日常.xlsx', APP), file('2030-05_兆豐.xlsx', locked), file('2030-05_玉山.xls', xls), file('2030-06_日常.xlsx', Buffer.from('<html></html>'))]);
  eq([/兆豐\.xlsx.{0,8}檔案有密碼/.test(s), /玉山\.xls.{0,8}這是舊版的 \.xls/.test(s), /2030-06_日常\.xlsx.{0,8}這不是 Excel/.test(s)], [true, true, true], s); await t.click('[data-act="impgo"]'); await t.synced(); eq(Object.keys(t.gh.files).filter(k => k.startsWith('raw/')), ['raw/2030-05.json']);
});
