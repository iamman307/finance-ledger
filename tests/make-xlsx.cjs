// 測試用：自己組 .xlsx（就是一包壓縮的 XML），不用任何套件
const zlib = require('zlib');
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
// 一般的二維陣列 → 工作表（數字存數字，其他存文字，null 是空格）
const esc = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const rows = data => sheet(data.map((cells, y) => `<row r="${y + 1}">${cells.map((v, x) => (v == null ? '' : `<c r="${String.fromCharCode(65 + x)}${y + 1}"${typeof v === 'number' ? `><v>${v}</v>` : ` t="inlineStr"><is><t>${esc(v)}</t></is>`}</c>`)).join('')}</row>`).join(''));
module.exports = { zip, book, sheet, rows };
