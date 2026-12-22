// 讀 Excel：自己組 .xlsx（就是一包壓縮的 XML），不用任何套件。全部假資料。
const assert = require('assert'), zlib = require('zlib'), E = require('../engine.js');
// 最小的 zip：entries＝[[路徑, 內容, { store, name }]]
function zip(entries) {
  const parts = [], dir = []; let off = 0;
  for (const [name, text, o = {}] of entries) {
    const nm = Buffer.from(name), raw = Buffer.isBuffer(text) ? text : Buffer.from(text), data = o.store ? raw : zlib.deflateRawSync(raw), h = Buffer.alloc(30), c = Buffer.alloc(46), m = o.store ? 0 : 8;
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(m, 8); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(nm.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(m, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(nm.length, 28); c.writeUInt32LE(off, 42);
    parts.push(h, nm, data); dir.push(c, nm); off += 30 + nm.length + data.length;
  }
  const d = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(entries.length, 8); e.writeUInt16LE(entries.length, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(off, 16);
  const b = Buffer.concat([...parts, d, e]); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
}
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const book = (sheets, { sst, target = i => `worksheets/sheet${i + 1}.xml`, extra = [], opt } = {}) => zip([
  ['_rels/.rels', `<Relationships><Relationship Id="r1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
  ['xl/workbook.xml', `<workbook xmlns:r="${R}"><sheets>${sheets.map(([n], i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
  ['xl/_rels/workbook.xml.rels', `<Relationships>${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="${R}/${s[2] || 'worksheet'}" Target="${target(i)}"/>`).join('')}<Relationship Id="s" Type="${R}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`],
  ['xl/sharedStrings.xml', `<sst>${sst || ''}</sst>`],
  ...sheets.map(([, xml], i) => [`xl/worksheets/sheet${i + 1}.xml`, xml, opt]), ...extra]);
const sheet = (rows, dim) => `<worksheet>${dim ? `<dimension ref="${dim}"/>` : ''}<sheetData>${rows}</sheetData></worksheet>`;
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
    const H = ['日期', '帳單', '金額', '類型', '成員', '帳戶', '帳本', '備註'], row = (n, cells) => `<row r="${n}">${cells.map((v, i) => `<c r="${'ABCDEFGH'[i]}${n}"${typeof v === 'number' ? `><v>${v}</v>` : ` t="inlineStr"><is><t>${v}</t></is>`}</c>`).join('')}</row>`;
    const sheets = await E.readXlsx(book([['Sheet1', sheet(row(1, H) + row(2, [47603, '餐飲', 120.5, '支出', '自己', '現金', '日常', '假午餐']))]]));
    assert.deepStrictEqual(E.parseApp('2030-05_日常.xlsx', sheets[0][1]).rows, [{ date: '2030-04-30', bill: '餐飲', amount: 120.5, type: '支出', member: '自己', account: '現金', ledger: '日常', note: '假午餐' }]);
  }
  console.log('xlsx ok');
})().catch(e => { console.error(e); process.exit(1); });
