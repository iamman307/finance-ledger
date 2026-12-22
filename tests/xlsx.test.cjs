// 讀 Excel：自己組 .xlsx（就是一包壓縮的 XML），不用任何套件。全部假資料。
const assert = require('assert'), E = require('../engine.js'), { zip, book, sheet, rows } = require('./make-xlsx.cjs');
const bad = (b, re, m) => assert.rejects(() => E.readXlsx(b), e => re.test(e.message), m);

(async () => {
  { // 各種格子
    const sst = '<si><t>早餐</t></si><si><r><t>牛肉</t></r><r><rPr><b/></rPr><t xml:space="preserve"> 麵</t></r><rPh sb="0" eb="1"><t>ㄋㄧㄡ</t></rPh></si><si><t/></si><si><t>A&amp;B &lt;1&gt; &#x1F35C;_x000D_</t></si>';
    const xml = sheet(`<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c></row>
      <row r="3"><c r="A3"><v>45000.5</v></c><c r="B3" s="1"/><c r="C3" t="n"><v>-1.5E3</v></c><c r="D3" t="b"><v>1</v></c><c r="E3" t="e"><v>#N/A</v></c><c r="F3" t="str"><f>A1&amp;"x"</f><v>早餐x</v></c><c r="G3" t='inlineStr'><is><t>行內</t></is></c><c r="H3" t="d"><v>2030-05-01T12:00:00</v></c></row>
      <row><c><v>7</v></c><c><v>8</v></c></row>`);
    const [[name, rows]] = await E.readXlsx(book([['明細 &quot;1&quot; &amp; 2', xml]], { sst }));
    assert.strictEqual(name, '明細 "1" & 2');
    assert.deepStrictEqual(rows, [['早餐', '牛肉 麵', '', 'A&B <1> 🍜\r', null, null, null, null], Array(8).fill(null), [45000.5, null, -1500, true, null, '早餐x', '行內', 47604.5], [7, 8, null, null, null, null, null, null]]);
  }
  { // 範圍：有寫起點就照它（前面留空格），只寫一格 A1 的不可信；標籤有前綴、內容沒壓縮、路徑是絕對的也要會讀
    const c = '<row r="4"><c r="C4"><v>1</v></c></row>';
    const got = async (dim, o) => (await E.readXlsx(book([['s', sheet(c, dim)]], o)))[0][1];
    assert.deepStrictEqual(await got('B3:C4'), [[null, null], [null, 1]]); assert.deepStrictEqual(await got('A1'), [[1]]); assert.deepStrictEqual(await got(null, { opt: { store: true } }), [[1]]); assert.deepStrictEqual(await got(null, { target: i => `/xl/worksheets/sheet${i + 1}.xml` }), [[1]]);
    const x = '<x:worksheet><x:sheetData><x:row r="1"><x:c r="A1" t="inlineStr"><x:is><x:t>前綴</x:t></x:is></x:c></x:row></x:sheetData></x:worksheet>';
    assert.deepStrictEqual((await E.readXlsx(book([['s', x], ['圖', '<chartsheet/>', 'chartsheet'], ['空', '<worksheet><sheetData/></worksheet>']]))), [['s', [['前綴']]], ['空', []]]);
  }
  { // 檔案裡的名字不會動到程式本身（舊元件的漏洞就是這種）
    const r = await E.readXlsx(book([['__proto__', sheet('<row r="1" __proto__="x" constructor="y"><c r="A1" __proto__="z" t="s"><v>0</v></c></row>')]], { sst: '<si><t>&__proto__;&constructor;</t></si>' }));
    assert.deepStrictEqual(r, [['__proto__', [['&__proto__;&constructor;']]]]); assert.strictEqual({}.x, undefined); assert.strictEqual(Object.keys(Object.prototype).length, 0);
  }
  { // 讀不了的要講人話
    const cfb = Buffer.alloc(2048); cfb.writeUInt32BE(0xD0CF11E0, 0); const enc = Buffer.from(cfb); enc.write('EncryptedPackage', 640, 'utf16le'); const ab = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
    await bad(ab(enc), /密碼/); await bad(ab(cfb), /舊版的 \.xls/); await bad(ab(Buffer.from('日期,金額\n')), /不是 Excel/); const ok = book([['s', sheet('')]]); await bad(ok.slice(0, ok.byteLength - 60), /不是 Excel|不完整/);
    await bad(zip([['a.txt', 'x']]), /不是 Excel/); await bad(book([['圖', '<chartsheet/>', 'chartsheet']]), /沒有工作表/);
    await bad(book([['s', Buffer.alloc(90e6, 32)]]), /太大/, '解壓縮後超過上限要停下來'); await bad(book([['s', sheet('<row r="1"><c r="A1"><v>1</v></c></row><row r="1048576"><c r="XFD1048576"><v>1</v></c></row>')]]), /太大/);
  }
  { // 整條路：日期是序號、金額是數字的記帳檔
    const H = ['日期', '帳單', '金額', '類型', '成員', '帳戶', '帳本', '備註'];
    const sheets = await E.readXlsx(book([['Sheet1', rows([H, [47603, '餐飲', 120.5, '支出', '自己', '現金', '日常', '假午餐']])]]));
    assert.deepStrictEqual(E.parseApp('2030-05_日常.xlsx', sheets[0][1]).rows, [{ date: '2030-04-30', bill: '餐飲', amount: 120.5, type: '支出', member: '自己', account: '現金', ledger: '日常', note: '假午餐' }]);
  }
  console.log('xlsx ok');
})().catch(e => { console.error(e); process.exit(1); });
