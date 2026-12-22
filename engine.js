/* Finance V3 engine — parsers + ledger rules (ported from Finance V2 Power Query / VBA).
   Works in the browser (window.FinEngine) and in Node (module.exports). */
(function (root) {
  'use strict';
  const E = {};

  // ---------------------------------------------------------------- utils
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  const isBlank = v => v == null || (typeof v === 'string' && v.trim() === '');
  const txt = v => (v == null ? '' : String(v));
  function serialToISO(n) {
    const d = new Date(Math.round((Math.floor(n) - 25569) * 86400000));
    return d.toISOString().slice(0, 10);
  }
  function toISODate(v) {
    if (isBlank(v)) return null;
    if (typeof v === 'number' && isFinite(v)) return v > 20000 && v < 80000 ? serialToISO(v) : null;
    const s = String(v).replace(/\*/g, '').trim();
    const m = s.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})/);
    if (!m) return null;
    const mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return `${m[1]}-${pad(mo)}-${pad(d)}`;
  }
  function toHHMMSS(v) {
    if (isBlank(v)) return null;
    if (typeof v === 'number') {
      let secs = Math.round((v - Math.floor(v)) * 86400);
      if (secs >= 86400) secs = 86399;
      return pad(Math.floor(secs / 3600)) + pad(Math.floor(secs / 60) % 60) + pad(secs % 60);
    }
    const m = String(v).trim().match(/(\d{1,2}):(\d{2}):(\d{2})/);
    return m ? pad(+m[1]) + m[2] + m[3] : null;
  }
  function toNum(v) {
    if (v == null) return 0;
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    const s = String(v).replace(/,/g, '').trim();
    if (s === '') return 0;
    const n = Number(s);
    return isFinite(n) ? n : 0;
  }
  function toNumOrNull(v) {
    if (isBlank(v)) return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    const n = Number(String(v).replace(/,/g, '').trim());
    return isFinite(n) ? n : null;
  }
  const numText = n => (n == null ? '' : Number.isInteger(n) ? String(n) : String(+n.toFixed(10)));
  const ymd = iso => (iso ? iso.replace(/-/g, '') : '');
  const ym = iso => (iso ? iso.slice(0, 7) : null);
  function dayDiff(a, b) { return Math.round((Date.parse(a) - Date.parse(b)) / 86400000); }
  function addMonths(ymStr, k) {
    let [y, m] = ymStr.split('-').map(Number);
    m += k; y += Math.floor((m - 1) / 12); m = ((m - 1) % 12 + 12) % 12 + 1;
    return `${y}-${pad(m)}`;
  }
  function monthsBetween(a, b) { // b - a in months, ymStr
    const [y1, m1] = a.split('-').map(Number), [y2, m2] = b.split('-').map(Number);
    return (y2 - y1) * 12 + (m2 - m1);
  }
  function hash(s) { // FNV-1a 32-bit -> base36
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(36);
  }
  // APP key normalisation (DB_APP.NormalizeText)
  const normApp = x => (x == null ? '' : String(x).trim().replace(/ /g, '').replace(/　/g, '').toLowerCase());
  // BANK key normalisation (DB_BANK.NormalizeText)
  function normBank(x) {
    if (x == null) return null;
    let s = String(x).replace(/[\u0000-\u001f\u007f]/g, '');
    s = s.replace(/[ 　 ​﻿]/g, '').trim().toLowerCase();
    return s === '' ? null : s;
  }
  function normCounterparty(x) {
    if (isBlank(x)) return null;
    return String(x).trim().replace(/-/g, '/');
  }
  function cpMatchKey(x) {
    const s = normCounterparty(x);
    if (!s || !s.includes('/')) return null;
    const i = s.indexOf('/');
    const bank = s.slice(0, i);
    let acct = s.slice(i + 1).replace(/^0+/, '');
    if (acct === '') acct = '0';
    return bank && acct ? bank + '/' + acct : null;
  }
  // 時間 → 這台裝置所在地的日期（存檔時間是 UTC，直接切字串在台灣早上 8 點前會差一天）
  function localDate(t) { const d = t instanceof Date ? t : new Date(t || NaN); return isNaN(d) ? '' : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
  E.util = { localDate, monthDays: m => new Date(+m.slice(0, 4), +m.slice(5), 0).getDate(), toISODate, toHHMMSS, toNum, numText, hash, addMonths, monthsBetween, dayDiff, normApp, normBank, cpMatchKey };

  // ------------------------------------------------------------ file kinds
  // Classify a file by its folder path / name.
  E.detectKind = function (path) {
    const p = path.replace(/\\/g, '/');
    const name = p.split('/').pop();
    if (/^~\$|^～＄/.test(name)) return null;
    if (!p.includes('/')) { // bare file name (picked individually)
      if (/^stock-(ledger|claude)-.*\.json$/i.test(name)) return 'invest';
      if (/\.csv$/i.test(name)) return 'einvoice';
      if (!/^\d{4}-\d{2}_.+\.xlsx?$/i.test(name)) return null;
      if (/unicard|信用卡/i.test(name)) return 'card-esun';
      if (/^\d{4}-\d{2}_兆豐/.test(name)) return 'bank-mega';
      if (/^\d{4}-\d{2}_玉山/.test(name)) return 'bank-esun';
      return 'app';
    }
    if (/APP_RAW\//i.test(p) && /\.xlsx?$/i.test(name)) return 'app';
    if (/BANK_RAW\/兆豐\//.test(p) && /\.xlsx?$/i.test(name)) return 'bank-mega';
    if (/BANK_RAW\/玉山\//.test(p) && /\.xlsx?$/i.test(name)) return 'bank-esun';
    if (/CARD_RAW\/玉山\//.test(p) && /\.xlsx?$/i.test(name)) return 'card-esun';
    if (/INVEST_RAW\/APP\//i.test(p) && /^stock-(ledger|claude)-.*\.json$/i.test(name)) return 'invest';
    if (/EINVOICE_RAW\//i.test(p) && /\.csv$/i.test(name)) return 'einvoice';
    return null;
  };
  E.fileDocId = (kind, name) => `${kind}.${name.slice(0, 7).replace(/[^0-9-]/g, '')}.${hash(kind + '|' + name)}`;

  // ------------------------------------------------------------ parsers
  // rows: 2D array (sheet_to_json header:1, raw:true)
  // ------------------------------------------------------------ 讀 Excel（.xlsx）
  // 回傳 [[工作表名稱, [[第一列的每一格], …]], …]，只要原始值：數字（日期是 Excel 的序號）、文字、是非；空格和錯誤是 null，
  // 公式取存檔時算好的結果。.xlsx 就是一包壓縮的 XML，用瀏覽器內建的解壓縮來讀，不用另外的元件（1.30.0 以前用 SheetJS 0.18.5，有已知漏洞）。
  const XLSX_MAX = 80e6; // 解壓縮後的上限，避免壞掉或惡意的檔案吃光記憶體
  function zipIndex(buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), at = new Map();
    if (u8.length > 8 && dv.getUint32(0) === 0xD0CF11E0) { // 舊格式的容器：有密碼的 .xlsx 或以前的 .xls
      const name = [...'EncryptedPackage'].flatMap(c => [c.charCodeAt(0), 0]);
      for (let i = 512; i + name.length < u8.length; i += 128) if (name.every((b, k) => u8[i + k] === b)) throw new Error('檔案有密碼保護，請在 Excel 移除密碼後另存再匯入');
      throw new Error('這是舊版的 .xls，請在 Excel 另存成 .xlsx 再匯入');
    }
    let e = u8.length - 22; const stop = Math.max(0, e - 65535);
    while (e >= stop && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < stop) throw new Error('這不是 Excel 的 .xlsx 檔，或檔案不完整');
    let p = dv.getUint32(e + 16, true);
    for (let i = dv.getUint16(e + 10, true); i > 0; i--) {
      if (p + 46 > u8.length || dv.getUint32(p, true) !== 0x02014b50) throw new Error('檔案不完整，請重新下載或另存一次');
      const nl = dv.getUint16(p + 28, true), name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl)).replace(/\\/g, '/').replace(/^\//, '');
      if (!at.has(name.toLowerCase())) at.set(name.toLowerCase(), { method: dv.getUint16(p + 10, true), size: dv.getUint32(p + 20, true), off: dv.getUint32(p + 42, true) });
      p += 46 + nl + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
    }
    return { u8, dv, at, left: XLSX_MAX };
  }
  async function zipText(z, path) {
    const f = z.at.get(path.toLowerCase()); if (!f) return null;
    const start = f.off + 30 + z.dv.getUint16(f.off + 26, true) + z.dv.getUint16(f.off + 28, true), data = z.u8.subarray(start, start + f.size);
    let out = data;
    if (f.method === 8) {
      const rd = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = []; let n = 0;
      for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > z.left) { rd.cancel().catch(() => {}); throw new Error('檔案太大，沒有匯入'); } parts.push(value); }
      out = new Uint8Array(n); n = 0; for (const x of parts) { out.set(x, n); n += x.length; }
    } else if (f.method !== 0) throw new Error('不支援這個檔案的壓縮方式，請在 Excel 另存一次再匯入');
    z.left -= out.length; if (z.left < 0) throw new Error('檔案太大，沒有匯入');
    const enc = out[0] === 0xFF && out[1] === 0xFE ? 'utf-16le' : out[0] === 0xFE && out[1] === 0xFF ? 'utf-16be' : 'utf-8';
    return new TextDecoder(enc).decode(out);
  }
  const XML_ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const xmlText = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>|&(?:#(\d+)|#[xX]([\da-fA-F]+)|(\w+));/g, (m, cd, dec, hex, name) => {
    if (cd != null) return cd; const c = dec ? +dec : hex ? parseInt(hex, 16) : null; if (c != null) return c <= 0x10FFFF ? String.fromCodePoint(c) : ''; return Object.hasOwn(XML_ENT, name) ? XML_ENT[name] : m;
  }).replace(/_x([\da-fA-F]{4})_/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
  // 標籤的屬性。用 Map：檔案裡的名字不會動到物件本身的東西
  const xmlAttrs = s => { const o = new Map(); for (const m of s.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) { o.set(m[1], xmlText(m[2] ?? m[3])); o.set(m[1].replace(/^.*:/, ''), xmlText(m[2] ?? m[3])); } return o; };
  const xmlTags = (xml, name) => xml.matchAll(new RegExp(`<(?:\\w+:)?${name}(?=[\\s/>])([^>]*?)(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${name}\\s*>)`, 'g'));
  // 一段文字：<t> 接起來；<rPh> 是日文注音，不要
  const xmlRich = s => { let out = ''; for (const m of xmlTags(s.replace(/<(?:\w+:)?rPh[\s>][\s\S]*?<\/(?:\w+:)?rPh\s*>/g, ''), 't')) out += xmlText(m[2] || ''); return out; };
  const colOf = ref => { let c = 0; for (const ch of ref) { const k = ch.charCodeAt(0) & 31; if (ch < 'A') break; c = c * 26 + k; } return c - 1; };
  function sheetRows(xml, strings) {
    const body = /<(?:\w+:)?sheetData(?=[\s>])[^>]*>([\s\S]*?)<\/(?:\w+:)?sheetData\s*>/.exec(xml), dim = /<(?:\w+:)?dimension\s[^>]*?ref=["']([A-Z]+)(\d+):/.exec(xml); // 只寫一格（A1）的範圍不可信，用實際有內容的格子算
    const cells = []; let r = -1, r0 = dim ? +dim[2] - 1 : Infinity, c0 = dim ? colOf(dim[1]) : Infinity, r1 = -1, c1 = -1;
    for (const row of body ? xmlTags(body[1], 'row') : []) {
      const rn = +(xmlAttrs(row[1]).get('r') || 0); r = rn > 0 ? rn - 1 : r + 1; let c = -1;
      for (const cell of xmlTags(row[2] || '', 'c')) {
        const a = xmlAttrs(cell[1]), ref = a.get('r'), t = a.get('t') || 'n', inner = cell[2] || '', raw = /<(?:\w+:)?v(?=[\s>])[^>]*>([\s\S]*?)<\/(?:\w+:)?v\s*>/.exec(inner); c = ref ? colOf(ref) : c + 1;
        let v = raw ? xmlText(raw[1]) : null;
        if (t === 's') v = v == null ? null : strings[parseInt(v, 10)] ?? null;
        else if (t === 'str') v = v ?? '';
        else if (t === 'inlineStr') { const is = xmlTags(inner, 'is').next().value; v = is ? xmlRich(is[2] || '') : ''; }
        else if (t === 'b') v = v == null ? null : v === '1' || v === 'true';
        else if (t === 'd') { const ms = v ? Date.parse(/[zZ]$|[+-]\d\d:\d\d$/.test(v) ? v : v + (v.includes('T') ? 'Z' : 'T00:00:00Z')) : NaN; v = isNaN(ms) ? null : ms / 864e5 + 25569; }
        else if (t === 'n') { v = v == null || v.trim() === '' ? null : parseFloat(v); if (v != null && isNaN(v)) v = null; }
        else v = null; // e：#N/A 這類錯誤
        if (v == null) continue;
        if (r > 1048575 || c > 16383 || c < 0) throw new Error('檔案內容不對，請在 Excel 另存一次再匯入');
        cells.push([r, c, v]); r0 = Math.min(r0, r); c0 = Math.min(c0, c); r1 = Math.max(r1, r); c1 = Math.max(c1, c);
      }
    }
    if (!cells.length) return [];
    if ((r1 - r0 + 1) * (c1 - c0 + 1) > 5e6) throw new Error('表格太大，沒有匯入');
    const rows = Array.from({ length: r1 - r0 + 1 }, () => new Array(c1 - c0 + 1).fill(null));
    for (const [y, x, v] of cells) rows[y - r0][x - c0] = v;
    return rows;
  }
  E.readXlsx = async function (buf) {
    if (typeof DecompressionStream === 'undefined') throw new Error('這個瀏覽器太舊，請更新 Chrome 再匯入');
    const z = zipIndex(buf);
    const rels = async (path, dir) => { const m = new Map(); for (const [, a] of ((await zipText(z, path)) || '').matchAll(/<(?:\w+:)?Relationship\s([^>]*)>/g)) { const x = xmlAttrs(a), t = x.get('Target') || ''; m.set(x.get('Id'), { type: (x.get('Type') || '').split('/').pop(), path: (t.startsWith('/') ? t.slice(1) : dir + t).split('/').reduce((o, k) => (k === '..' ? o.slice(0, -1) : k === '.' ? o : [...o, k]), []).join('/') }); } return m; };
    const wbPath = ([...(await rels('_rels/.rels', '')).values()].find(x => x.type === 'officeDocument') || { path: 'xl/workbook.xml' }).path, wb = await zipText(z, wbPath);
    if (wb == null) throw new Error('這不是 Excel 的 .xlsx 檔');
    const dir = wbPath.slice(0, wbPath.lastIndexOf('/') + 1), rel = await rels(dir + '_rels/' + wbPath.slice(dir.length) + '.rels', dir);
    const sst = [...rel.values()].find(x => x.type === 'sharedStrings'), strings = [];
    for (const m of xmlTags((sst && await zipText(z, sst.path)) || '', 'si')) strings.push(xmlRich(m[2] || ''));
    const out = [];
    for (const [, a] of wb.matchAll(/<(?:\w+:)?sheet\s([^>]*)>/g)) {
      const x = xmlAttrs(a), f = rel.get(x.get('r:id') || x.get('id')); if (!f || f.type !== 'worksheet') continue; // 圖表頁沒有格子
      const xml = await zipText(z, f.path); out.push([x.get('name') || '', xml == null ? [] : sheetRows(xml, strings)]);
    }
    if (!out.length) throw new Error('這個 Excel 檔裡沒有工作表');
    return out;
  };

  E.parseApp = function (fileName, rows) {
    const base = fileName.replace(/\.xlsx?$/i, '');
    const problems = [];
    if (!/^\d{4}-\d{2}_.+/.test(base)) throw new Error('APP 檔名必須是 YYYY-MM_帳本.xlsx：' + fileName);
    const month = base.slice(0, 7), book = base.slice(8).trim();
    const ALIAS = { 紀錄: '帳單', 記錄: '帳單', 分類: '帳單' };
    const hdr = (rows[0] || []).map(h => { const x = txt(h).trim(); return ALIAS[x] && !(rows[0] || []).some(y => txt(y).trim() === ALIAS[x]) ? ALIAS[x] : x; });
    const col = n => hdr.indexOf(n);
    const need = ['日期', '帳單', '金額', '類型', '成員', '帳戶', '帳本', '備註'];
    const miss = need.filter(n => col(n) < 0);
    if (miss.length) throw new Error(`APP 欄位不完整（缺 ${miss.join('、')}）：${fileName}`);
    const out = [];
    for (let r = 1; r < rows.length; r++) {
      const row = rows[r] || [];
      if (row.every(isBlank)) continue;
      const g = n => row[col(n)];
      const note = isBlank(g('備註')) ? null : txt(g('備註'));
      out.push({
        date: toISODate(g('日期')), bill: isBlank(g('帳單')) ? null : txt(g('帳單')),
        amount: toNumOrNull(g('金額')), type: isBlank(g('類型')) ? null : txt(g('類型')),
        member: isBlank(g('成員')) ? null : txt(g('成員')), account: isBlank(g('帳戶')) ? null : txt(g('帳戶')),
        ledger: isBlank(g('帳本')) ? null : txt(g('帳本')), note,
      });
    }
    return { kind: 'app', file: fileName, month, book, rows: out, problems };
  };

  function findHeader(sheets, firstCell, maxRow = 40) {
    for (const [name, rows] of sheets) {
      for (let r = 0; r < Math.min(maxRow, rows.length); r++) {
        if (txt((rows[r] || [])[0]).trim() === firstCell) return { name, rows, r };
      }
    }
    return null;
  }
  function headerValue(rows, upto, label) {
    for (let r = 0; r < upto; r++) {
      const row = rows[r] || [];
      const c0 = txt(row[0]).trim();
      if (c0 === label) return txt(row[1]).trim();
      if (c0.startsWith(label)) return c0.slice(label.length).replace(/^[\s:：]+/, '').trim();
    }
    return '';
  }

  // sheets: array of [sheetName, rows]
  E.parseBankMega = function (fileName, sheets) {
    if (!/^\d{4}-\d{2}/.test(fileName)) throw new Error('BANK 檔名必須以 YYYY-MM 開頭：' + fileName);
    const h = findHeader(sheets, '交易時間');
    if (!h) throw new Error('兆豐找不到「交易時間」表頭：' + fileName);
    const hdr = h.rows[h.r].map(x => txt(x).trim());
    const c = n => hdr.indexOf(n);
    const ci = { t: c('交易時間'), post: c('銀行帳務日'), desc: c('交易項目'), out: c('支出'), inn: c('收入'), bal: c('帳戶餘額'), note: c('存摺備註'), helper: c('記帳小幫手') };
    if (ci.out < 0 || ci.inn < 0) throw new Error('兆豐表頭缺少「支出/收入」：' + fileName);
    const acctNo = (headerValue(h.rows, h.r, '帳號').match(/\d{8,}/) || [''])[0];
    const out = [];
    for (let r = h.r + 1; r < h.rows.length; r++) {
      const row = h.rows[r] || [];
      const s = txt(row[ci.t]).replace(/\*/g, '').trim();
      const m = s.match(/^(\d{4})\/(\d{2})\/(\d{2})\s+(\d{2}):(\d{2}):(\d{2})/);
      if (!m) break;
      const note = txt(row[ci.note]);
      const x = note.trim();
      const cp = (x.length >= 5 && /^\d{3}$/.test(x.slice(0, 3)) && (x[3] === '-' || x[3] === '/')) ? x.slice(0, 3) + '/' + x.slice(4) : '';
      out.push({
        date: `${m[1]}-${m[2]}-${m[3]}`, time: m[4] + m[5] + m[6], post: toISODate(row[ci.post]),
        desc: txt(row[ci.desc]), out: toNum(row[ci.out]), in: toNum(row[ci.inn]), fee: 0,
        bal: toNumOrNull(row[ci.bal]), note, cp, msg: ci.helper >= 0 ? txt(row[ci.helper]) : '',
      });
    }
    return { kind: 'bank', bank: '兆豐', account: '兆豐', acctNo, file: fileName, month: fileName.slice(0, 7), rows: out, problems: [] };
  };

  E.parseBankEsun = function (fileName, sheets) {
    if (!/^\d{4}-\d{2}/.test(fileName)) throw new Error('BANK 檔名必須以 YYYY-MM 開頭：' + fileName);
    const h = findHeader(sheets, '交易日期');
    if (!h) throw new Error('玉山找不到「交易日期」表頭：' + fileName);
    const hdr = h.rows[h.r].map(x => txt(x).trim());
    const find = (...names) => { for (const n of names) { const i = hdr.indexOf(n); if (i >= 0) return i; } return -1; };
    const ci = {
      d: find('交易日期'), t: find('交易時間'), desc: find('摘要'), out: find('提', '提款', '支出'), inn: find('存', '存款', '存入'),
      fee: find('手續費'), bal: find('帳戶餘額', '餘額'), note: find('存摺備註', '備註'),
      cp: find('對方銀行代碼/帳號', '銀行代號/帳號', '對方銀行/帳號', '對方帳號'), msg: find('轉帳留言'),
    };
    const missing = Object.entries({ 交易時間: ci.t, 摘要: ci.desc, 提: ci.out, 存: ci.inn }).filter(([, v]) => v < 0).map(([k]) => k);
    if (missing.length) throw new Error(`玉山表頭缺少：${missing.join('、')}（${fileName}）`);
    const acctNo = (headerValue(h.rows, h.r, '帳號').match(/\d{8,}/) || [''])[0];
    const g = (row, i) => (i >= 0 ? row[i] : null);
    const out = [];
    for (let r = h.r + 1; r < h.rows.length; r++) {
      const row = h.rows[r] || [];
      const date = toISODate(row[ci.d]);
      if (!date) break;
      out.push({
        date, time: toHHMMSS(row[ci.t]), post: null, desc: txt(g(row, ci.desc)),
        out: toNum(g(row, ci.out)), in: toNum(g(row, ci.inn)), fee: toNum(g(row, ci.fee)),
        bal: toNumOrNull(g(row, ci.bal)), note: txt(g(row, ci.note)), cp: txt(g(row, ci.cp)), msg: txt(g(row, ci.msg)),
      });
    }
    return { kind: 'bank', bank: '玉山', account: '玉山', acctNo, file: fileName, month: fileName.slice(0, 7), rows: out, problems: [] };
  };

  // E.SUN credit-card statement exported as xlsx (one text column, 2026-09 format onwards)
  E.parseCardEsun = function (fileName, sheets) {
    if (!/^\d{4}-\d{2}/.test(fileName)) throw new Error('信用卡檔名必須以 YYYY-MM 開頭：' + fileName);
    const stmt = fileName.slice(0, 7);
    const [sy, sm] = stmt.split('-').map(Number);
    const lines = [];
    for (const [, rows] of sheets) for (const row of rows) {
      const s = (row || []).filter(v => !isBlank(v)).map(v => txt(v).trim()).join(' ').trim();
      if (s) lines.push(s);
    }
    let section = 'head', last4 = '', total = null, due = null, minDue = null;
    const out = [], problems = [];
    const lineRe = /^(\d{2})\/(\d{2})\s+(\d{2})\/(\d{2})\s+(.+)$/;
    for (let i = 0; i < lines.length; i++) {
      const s = lines[i];
      if (/^繳款幣別/.test(s) && lines[i + 1]) {
        const nums = (lines[i + 1].match(/-?[\d,]+(?:\.\d+)?/g) || []).map(toNum);
        if (nums.length >= 4) { due = nums[2]; minDue = nums[3]; }
      }
      if (/本期費用明細/.test(s)) { section = 'fee'; continue; }
      if (/本期消費明細/.test(s)) { section = 'purchase'; continue; }
      const mt = s.match(/本期應繳總金額[:：]\s*TWD\s*(-?[\d,]+)/); if (mt) { total = toNum(mt[1]); continue; }
      const mc = s.match(/卡號[:：]\s*[\dX-]*?(\d{4})\(/); if (mc) { last4 = mc[1]; continue; }
      const m = s.match(lineRe);
      if (!m) continue;
      let rest = m[5];
      const pt = rest.match(/使用\s*e\s*point\s*([\d,]+)\s*點折現金\s*([\d,]+)\s*元/i);
      if (pt) { if (out.length) out[out.length - 1].points = toNum(pt[2]); continue; }
      if (/感謝您|自動轉帳繳款|繳款/.test(rest) && section === 'head') continue; // payment line
      const flag = (rest.match(/\s([SGA])$/) || [])[1] || '';
      if (flag) rest = rest.replace(/\s[SGA]$/, '');
      const amts = [...rest.matchAll(/\b([A-Z]{3})\s+(-?[\d,]+(?:\.\d+)?)/g)];
      const twd = amts.filter(a => a[1] === 'TWD');
      if (!twd.length) continue; // e.g. 使用e point折現金 (informational)
      const billing = toNum(twd[twd.length - 1][2]);
      const first = amts[0];
      let merchant = rest.slice(0, first.index).trim();
      merchant = merchant.replace(/\s\d{2}\/\d{2}$/, '').trim(); // foreign conversion date
      let origCur = first[1], origAmt = toNum(first[2]);
      const inst = merchant.match(/分(\d+)期之第(\d+)期/);
      const mon = +m[1], day = +m[2];
      let y = sy;
      if (mon - sm > 6) y = sy - 1; else if (sm - mon > 6) y = sy + 1;
      out.push({
        date: `${y}-${pad(mon)}-${pad(day)}`, post: `${y}-${m[3]}-${m[4]}`, merchant, amount: billing,
        origCur, origAmt, last4, section, flag, installment: inst ? `${inst[2]}/${inst[1]}` : null,
        kind: section === 'fee' && /e\s*point|折抵/i.test(merchant) ? 'points-credit' : /國外交易服務費|手續費|年費|循環利息|違約金/.test(merchant) ? 'fee' : 'purchase',
      });
    }
    if (!out.length) problems.push('沒有解析到任何交易，請確認是玉山信用卡帳單 xlsx');
    return { kind: 'card', bank: '玉山', file: fileName, month: stmt, statementTotal: total ?? due, minDue, rows: out, problems };
  };

  // Stock Ledger JSON -> compact snapshot
  E.parseInvest = function (fileName, json) {
    const quotes = json.quotes || {};
    const tx = [...(json.transactions || [])].sort((a, b) => txt(a.date).localeCompare(txt(b.date)));
    const pos = new Map();
    for (const t of tx) {
      const k = t.account + '|' + t.ticker;
      const p = pos.get(k) || { account: t.account, ticker: t.ticker, asset: t.asset, currency: t.currency || 'TWD', qty: 0, costBase: 0, costTwd: 0 };
      const fx = +t.fx || 1, q = +t.qty || 0, px = +t.price || 0, fee = (+t.fee || 0) + (+t.tax || 0);
      if (t.side === 'BUY' || t.side === 'INIT') { p.qty += q; p.costBase += q * px + (t.side === 'BUY' ? fee : 0); p.costTwd += (q * px + (t.side === 'BUY' ? fee : 0)) * fx; }
      else if (t.side === 'SELL' && p.qty > 0) { const f = Math.min(1, q / p.qty); p.costBase *= 1 - f; p.costTwd *= 1 - f; p.qty -= q; }
      pos.set(k, p);
    }
    const holdings = [];
    for (const p of pos.values()) {
      if (Math.abs(p.qty) < 1e-9) continue;
      const qt = quotes[p.ticker] || {};
      const price = +qt.price || 0, fx = p.currency === 'TWD' ? 1 : (+qt.fx || +(json.meta || {}).currentUsdTwd || 1);
      const mvTwd = p.qty * price * fx;
      holdings.push({ account: p.account, ticker: p.ticker, asset: p.asset, currency: p.currency, qty: +p.qty.toFixed(6), price, fx, costTwd: Math.round(p.costTwd), mvTwd: Math.round(mvTwd), quoteAt: qt.updated || null });
    }
    const external = (json.externalHoldings || []).map(h => ({ ticker: h.ticker, venue: h.venue, asOf: h.asOf, mvTwd: Math.round(+h.marketValueTwd || 0), unrealizedTwd: h.unrealizedTwd == null ? null : Math.round(h.unrealizedTwd) }));
    const sc = (json.meta || {}).securitiesCash || {};
    return {
      kind: 'invest', file: fileName, asOf: (json.meta || {}).lastQuoteSnapshot || null, appVersion: (json.meta || {}).appVersion || null,
      usdTwd: (json.meta || {}).currentUsdTwd || null, holdings, external,
      brokerCashTwd: sc.enabled ? Math.round(+sc.accountBalanceTwd || 0) : null, cashPlan: json.cash || null,
      closedTrades: (json.manualTrades || []).length,
    };
  };

  // Stock Claude（新版投資總帳，schema "stock-claude"）→ 同一種持股快照
  E.parseStockClaude = function (fileName, json) {
    const quotes = json.quotes || {};
    const usd = +(((json.fx || {}).USDTWD || {}).rate) || 1;
    const acct = b => (b === 'long' ? '長期' : '波段');
    const tx = [...(json.trades || [])].sort((a, b) => txt(a.date).localeCompare(txt(b.date)));
    const pos = new Map();
    for (const t of tx) {
      const k = acct(t.bucket) + '|' + t.ticker;
      const cur = t.currency || (t.market === 'TW' ? 'TWD' : 'USD');
      const p = pos.get(k) || { account: acct(t.bucket), ticker: t.ticker, name: t.name || '', asset: t.market === 'TW' ? '台股' : '美股', currency: cur, qty: 0, costBase: 0, costTwd: 0 };
      const fx = cur === 'TWD' ? 1 : (+t.fx || usd), q = +t.qty || 0, px = +t.price || 0, fee = (+t.fee || 0) + (+t.tax || 0);
      if (t.side === 'BUY' || t.side === 'INIT') { const c = q * px + (t.side === 'BUY' ? fee : 0); p.qty += q; p.costBase += c; p.costTwd += c * fx; }
      else if (t.side === 'SELL' && p.qty > 0) { const f = Math.min(1, q / p.qty); p.costBase *= 1 - f; p.costTwd *= 1 - f; p.qty -= q; }
      pos.set(k, p);
    }
    const holdings = []; let asOf = (json.meta || {}).updatedAt || null;
    for (const p of pos.values()) {
      if (Math.abs(p.qty) < 1e-9) continue;
      const qt = quotes[p.ticker] || {};
      const price = +qt.price || 0, fx = p.currency === 'TWD' ? 1 : usd;
      if (qt.asOf && (!asOf || new Date(qt.asOf) > new Date(asOf))) asOf = qt.asOf;
      holdings.push({ account: p.account, ticker: p.ticker, name: p.name, asset: p.asset, currency: p.currency, qty: +p.qty.toFixed(6), price, fx, costTwd: Math.round(p.costTwd), mvTwd: Math.round(p.qty * price * fx), quoteAt: qt.asOf || null });
    }
    const last = arr => [...(arr || [])].sort((a, b) => txt(a.date).localeCompare(txt(b.date))).pop() || null;
    const bn = last((json.binance || {}).snapshots), bk = last((json.bank || {}).snapshots);
    const external = bn ? [{ ticker: 'Binance', venue: '幣安', asOf: bn.date, mvTwd: Math.round(+bn.totalTwd || 0), unrealizedTwd: null }] : [];
    return {
      kind: 'invest', file: fileName, schema: 'stock-claude', asOf: asOf ? new Date(asOf).toISOString() : null, appVersion: 'stock-claude v' + (json.version || 1),
      usdTwd: usd, holdings, external, brokerCashTwd: bk ? Math.round(+bk.balance || 0) : null, brokerCashAt: bk ? bk.date : null,
      cashPlan: json.reserve || null, closedTrades: tx.filter(t => t.side === 'SELL').length,
    };
  };
  E.parseInvestAny = (fileName, json) => (json && (json.schema === 'stock-claude' || Array.isArray(json.trades)) ? E.parseStockClaude(fileName, json) : E.parseInvest(fileName, json));

  // Stock Claude 整份紀錄的備份：有改才存到資料 repo 的 backup/stock-claude.json（見 app.js backupStockClaude）。
  // 有沒有改看 meta.updatedAt：Stock Claude 只在編輯、匯入、還原時更新它；報價、匯率、資產走勢、加碼計畫的近期高點自己變動時不會動。
  // 空的或看不懂的回 null，不備份。
  E.stockBackup = text => {
    let j; try { j = JSON.parse(text); } catch (e) { return null; }
    if (!j || j.schema !== 'stock-claude' || !Array.isArray(j.trades) || !Array.isArray(j.cashEvents) || !(j.trades.length + j.cashEvents.length)) return null;
    const updatedAt = txt((j.meta || {}).updatedAt);
    return { rev: updatedAt || hash(text), updatedAt, trades: j.trades.length, events: j.cashEvents.length, count: j.trades.length + j.cashEvents.length };
  };
  // 要不要保留 repo 上原本那份：'newer'＝那份比較新（這台留著舊資料）；'fewer'＝這台的筆數少一半以上（多半是手機資料被清掉後重新開始記）
  E.stockBackupKeep = (remoteText, mine) => {
    const r = E.stockBackup(remoteText); if (!r || !mine) return null;
    if (Date.parse(r.updatedAt) > Date.parse(mine.updatedAt)) return { why: 'newer', count: r.count };
    if (r.count >= 10 && mine.count < r.count / 2) return { why: 'fewer', count: r.count };
    return null;
  };

  // ------------------------------------------------------------ 財政部載具發票明細 CSV（電子發票整合服務平台「下載 CSV 檔」）
  function parseCSV(text) {
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cur); cur = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
      else cur += c;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows;
  }
  E.shortStore = function (name) {
    const n = txt(name).trim();
    const brands = [[/^統一超商/, '7-ELEVEN'], [/^全家便利商店/, '全家'], [/^萊爾富/, '萊爾富'], [/^來來超商|^OK/, 'OK超商'], [/^和德昌/, '麥當勞'], [/^台灣屈臣氏/, '屈臣氏'], [/^全聯/, '全聯'], [/^好市多/, '好市多'], [/^富達零售/, '富達零售'], [/^宜得利/, '宜得利'], [/^酷澎/, '酷澎']];
    for (const [re, b] of brands) if (re.test(n)) return b;
    const cut = n.replace(/(股份)?有限公司.*$/, '').replace(/(實業|國際|企業)$/, '');
    return cut || n;
  };
  E.parseEinvoiceCSV = function (fileName, text) {
    const rows = parseCSV(String(text).replace(/^﻿/, ''));
    const head = (rows[0] || []).map(h => h.trim());
    const col = n => head.indexOf(n);
    const need = ['發票日期', '發票號碼', '賣方名稱', '消費明細_金額'];
    if (need.some(n => col(n) < 0)) throw new Error('看起來不是財政部的載具發票明細 CSV（缺少：' + need.filter(n => col(n) < 0).join('、') + '）');
    const C = { card: col('載具自訂名稱'), date: col('發票日期'), inv: col('發票號碼'), status: col('發票狀態'), allow: col('折讓'), sid: col('賣方統一編號'), sname: col('賣方名稱'), addr: col('賣方地址'), qty: col('消費明細_數量'), price: col('消費明細_單價'), amt: col('消費明細_金額'), item: col('消費明細_品名') };
    const map = new Map(); const problems = [];
    for (const r of rows.slice(1)) {
      const inv = txt(r[C.inv]).trim(), d = txt(r[C.date]).trim();
      if (!/^[A-Z]{2}\d{5,8}/.test(inv) || !/^\d{8}$/.test(d)) continue; // 註腳說明列
      const date = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
      let x = map.get(inv);
      if (!x) { x = { inv, date, card: txt(r[C.card]).trim(), status: txt(r[C.status]).trim(), allowance: txt(r[C.allow]).trim() === '是', sellerId: txt(r[C.sid]).trim(), seller: txt(r[C.sname]).trim(), address: C.addr >= 0 ? txt(r[C.addr]).trim() : '', total: 0, items: [] }; map.set(inv, x); }
      const amt = toNum(r[C.amt]) || 0;
      x.total += amt;
      x.items.push({ name: txt(r[C.item]).trim(), qty: toNumOrNull(r[C.qty]) ?? 1, price: toNumOrNull(r[C.price]) ?? 0, amount: amt });
    }
    const invoices = [...map.values()].map(x => ({ ...x, total: Math.round(x.total * 100) / 100, store: E.shortStore(x.seller) })).sort((a, b) => a.date.localeCompare(b.date) || a.inv.localeCompare(b.inv));
    if (!invoices.length) problems.push('檔案裡沒有發票');
    const months = [...new Set(invoices.map(x => x.date.slice(0, 7)))].sort();
    const month = months[months.length - 1] || null;
    return { kind: 'einvoice', file: (month || 'unknown') + '_載具發票.csv', source: fileName, month, months, from: invoices[0] ? invoices[0].date : null, to: invoices.length ? invoices[invoices.length - 1].date : null, rows: invoices, problems };
  };

  // ------------------------------------------------------------ 匯入防呆：解析結果看起來壞掉時不寫入
  // 有效筆數：APP 要有日期和金額；其他種類的 parser 只會放進讀得懂的列。投資快照看持股＋外部資產。
  E.importCount = function (doc) {
    if (!doc) return { ok: 0, bad: 0 };
    if (Array.isArray(doc.rows)) {
      if (doc.kind !== 'app') return { ok: doc.rows.length, bad: 0 };
      const ok = doc.rows.filter(r => r && r.date && r.amount != null).length;
      return { ok, bad: doc.rows.length - ok };
    }
    if (Array.isArray(doc.holdings)) return { ok: doc.holdings.length + (doc.external || []).length, bad: 0 };
    return { ok: 0, bad: 0 };
  };
  // doc：這次解析出來的；old：帳簿裡同一個檔案（沒有就 null）。
  // block＝一定不寫（解析失敗）；confirm＝筆數比上次少很多，要使用者確認才寫。
  E.IMPORT_DROP = 0.5;
  E.importCheck = function (doc, old) {
    const reasons = [];
    const now = E.importCount(doc), before = old ? E.importCount(old) : null;
    for (const p of (doc && doc.problems) || []) reasons.push(p);
    if (!now.ok) reasons.push(before && before.ok ? `解析到 0 筆（帳簿裡原本有 ${before.ok} 筆）` : '解析到 0 筆');
    else if (doc.kind === 'app' && now.bad > now.ok) reasons.push(`有 ${now.bad} 列讀不到日期或金額（讀得到的只有 ${now.ok} 列），欄位格式可能變了`);
    if (reasons.length) return { block: true, confirm: false, reasons: [...new Set(reasons)], n: now.ok, was: before ? before.ok : null };
    if (before && before.ok >= 10 && now.ok < before.ok * E.IMPORT_DROP) {
      return { block: false, confirm: true, reasons: [`只解析到 ${now.ok} 筆，帳簿裡原本有 ${before.ok} 筆，少了一半以上`], n: now.ok, was: before.ok };
    }
    return { block: false, confirm: false, reasons: [], n: now.ok, was: before ? before.ok : null };
  };

  // ------------------------------------------------------------ config from V2 tables
  E.configFromV2 = function (t) {
    const clean = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== ''));
    const stripFile = key => { const p = String(key).split('|'); return p[0] === 'BANK' ? p.slice(2).join('|') : key; };
    return {
      version: 3, bankStart: '2026-08-01',
      ownAccounts: t.tbl_MAP_自有帳戶.map(r => ({ cp: r.Counterparty, name: r.Own_Account_Name })),
      cpRules: t['tbl_MAP_BANK_對手方規則'].map(r => clean({ cp: r.Counterparty_Key, name: r['對手方名稱'], bankType: r.Rule_Bank_Type, txType: r.Rule_Transaction_Type, owner: r.Income_Owner, memo: r['備註'] })),
      textRules: t['tbl_MAP_BANK_交易規則'].map(r => clean({ desc: r.Bank_Description, note: r['Bank note'], flow: r.Flow_Direction, bankType: r.Rule_Bank_Type, txType: r.Rule_Transaction_Type, memo: r['備註'] })),
      bankOverrides: t['tbl_MAP_BANK_手動覆寫'].map(r => clean({ key: stripFile(r.Bank_Transaction_Key), bankType: r.Override_Bank_Type, txType: r.Override_Transaction_Type, owner: r.Override_Income_Owner, memo: r['備註'], ledgerInclude: r.Override_Ledger_Include ? 1 : undefined })),
      appMap: t['tbl_MAP_分類'].map(r => clean({ book: r['來源帳本'], main: r['正式帳本'], position: r['帳本定位'], txType: r.Transaction_Type, life: r['是否算生活支出'] })),
      detailMap: t['tbl_MAP_明細分類'].map(r => clean({ main: r['主分類'], sub: r['次分類'], essential: r['必要性預設'], fixed: r['固定/變動預設'], old: r['舊APP分類'], memo: r['備註'] })),
      specialRules: t['tbl_MAP_APP_歷史特殊規則'].map(r => clean({ book: r['來源帳本'], ledger: r['帳本'], bill: r['帳單'], type: r['類型'], keyword: r['備註關鍵字'], main: r['正式帳本'], txType: r['Transaction_Type覆寫'], life: r['是否算生活支出'], memo: r['備註'], sub: r['次分類覆寫'], essential: r['必要性覆寫'], fixed: r['固定/變動覆寫'] })),
      splits: t['tbl_MAP_APP_歷史拆分'].map(r => clean({ file: r['來源檔案'], date: r['日期'], bill: r['原始帳單'], amount: r['原始金額'], keyword: r['備註關鍵字'], seq: r['拆分序號'], splitAmount: r['拆分金額'], txType: r.Transaction_Type, main: r['正式帳本'], sub: r['次分類'], life: r['是否算生活支出'], essential: r['必要性'], fixed: r['固定/變動'], memo: r['備註'] })),
      debts: t['tbl_負債分期'].map(r => r['類型'] === '信貸' ? clean({ name: '信貸', type: '信貸', principal: r['原始本金'], rate: r['年利率'], n: r['總期數'], start: '2026-09', payment: 19113 }) : clean({ name: r['項目名稱'], type: r['類型'], principal: r['原始本金'], rate: r['年利率'], n: r['總期數'], start: r['開始月份'] ? String(r['開始月份']).slice(0, 7) : null, payment: r['類型'] === '信貸' ? undefined : r['每月應付'], balanceOverride: r['目前本金覆寫'] })),
      bankTypes: Object.fromEntries(t.tbl_DICT_Bank_Type.map(r => [r.Bank_Type, { zh: r['中文意義'], txType: r['建議 Transaction_Type'], use: r['用途'] }])),
      cardAccount: '玉山 unicard',
    };
  };

  // ------------------------------------------------------------ debts
  E.debtStatus = function (d, reportYM) {
    const r = (+d.rate || 0) / 12, n = +d.n || 0, P = +d.principal || 0;
    let pay = d.payment != null && d.payment !== '' ? +d.payment : null;
    if (pay == null && n > 0) pay = r > 0 ? P * r / (1 - Math.pow(1 + r, -n)) : P / n;
    const start = d.start;
    const end = start && n ? addMonths(start, n - 1) : null;
    let paid = 0;
    if (start && n) paid = Math.max(0, Math.min(n, monthsBetween(start, reportYM) + 1));
    let bal;
    if (d.balanceOverride != null && d.balanceOverride !== '') bal = +d.balanceOverride;
    else if (r > 0) bal = P * Math.pow(1 + r, paid) - pay * (Math.pow(1 + r, paid) - 1) / r;
    else bal = n ? P * (n - paid) / n : P;
    const active = start && end && start <= reportYM && reportYM <= end;
    return { payment: pay, end, paid, remainingN: n - paid, balance: Math.max(0, Math.round(bal)), active, status: paid >= n ? '已結清' : (start > reportYM ? '未開始' : '進行中') };
  };
  E.debtCashForMonth = (debts, m) => debts.reduce((s, d) => { const st = E.debtStatus(d, m); return s + (st.active ? st.payment : 0); }, 0);

  // ------------------------------------------------------------ main compute
  // state: { files:[parsed docs], config, ovr:[{kind,...}], manual:[...] }
  E.compute = function (state) {
    const cfg = state.config;
    const ovr = state.ovr || [];
    const issues = [];
    const files = state.files || [];

    // ======================= APP =======================
    const appFiles = files.filter(f => f.kind === 'app').sort((a, b) => a.file.localeCompare(b.file));
    const splitMap = new Map();
    for (const s of cfg.splits || []) {
      const k = [normApp(s.file), ymd(s.date), normApp(s.bill), numText(+s.amount)].join('|');
      if (!splitMap.has(k)) splitMap.set(k, []);
      splitMap.get(k).push(s);
    }
    const appMap = new Map((cfg.appMap || []).map(r => [r.book, r]));
    const special = (cfg.specialRules || []).map(r => ({ ...r, _key: [normApp(r.book), normApp(r.ledger), normApp(r.bill), normApp(r.type)].join('|'), _kw: normApp(r.keyword) }));
    const detail = new Map();
    for (const d of cfg.detailMap || []) if (d.old) { const k = d.main + '|' + d.old; if (!detail.has(k)) detail.set(k, d); }
    const appOvr = new Map(ovr.filter(o => o.kind === 'app').map(o => [o.key, o]));
    const rawTypeMap = { 支出: 'Expense', 收入: 'Income', 轉帳: 'Transfer', 傳帳: 'Transfer' };

    const app = [];
    const seenAppKey = new Map();
    for (const f of appFiles) {
      for (const r of f.rows) {
        if (!r.date && r.amount == null) continue; // footer line such as "2026-01-01 to 2026-01-31"
        if (!r.date || r.amount == null) { issues.push({ type: 'APP資料異常', month: f.month, file: f.file, text: `缺日期或金額：${r.bill || ''} ${r.note || ''}`, sev: 2 }); continue; }
        if (ym(r.date) !== f.month) { issues.push({ type: 'APP資料異常', month: f.month, file: f.file, text: `日期 ${r.date} 不在檔案月份 ${f.month}（已排除）：${r.bill || ''} ${r.amount}`, sev: 2 }); continue; }
        const baseKey = ['A', f.book, r.date, numText(r.amount), r.account || '', r.type || '', r.bill || '', r.note || ''].join('|');
        const occ = (seenAppKey.get(baseKey) || 0) + 1; seenAppKey.set(baseKey, occ);
        const key = occ > 1 ? baseKey + '#' + occ : baseKey;
        const noteN = normApp(r.note);
        // split
        const sk = [normApp(f.file), ymd(r.date), normApp(r.bill), numText(r.amount)].join('|');
        const splits = (splitMap.get(sk) || []).filter(s => !normApp(s.keyword) || noteN.includes(normApp(s.keyword))).sort((a, b) => a.seq - b.seq);
        if (splits.length) {
          const sum = splits.reduce((s, x) => s + (+x.splitAmount), 0);
          if (Math.abs(sum - r.amount) > 1e-6) issues.push({ type: '設定錯誤', month: f.month, file: f.file, text: `拆分金額不守恆：${r.date} ${r.bill} ${r.amount} ≠ ${sum}`, sev: 3 });
        }
        const gen = appMap.get(f.book) || null;
        const spKey = [normApp(f.book), normApp(r.ledger), normApp(r.bill), normApp(r.type)].join('|');
        const sp = special.filter(s => s._key === spKey && (!s._kw || noteN.includes(s._kw))).sort((a, b) => b._kw.length - a._kw.length)[0] || null;
        const parts = splits.length ? splits.map(s => ({ s })) : [{ s: null }];
        for (const { s } of parts) {
          const has = v => v != null && String(v).trim() !== '';
          let main = s ? s.main : (sp && has(sp.main) ? sp.main : gen ? gen.main : null);
          const rawMapped = rawTypeMap[(r.type || '').trim()] || '';
          let type;
          if (s && has(s.txType)) type = s.txType;
          else if (sp && has(sp.txType)) type = sp.txType;
          else if (gen && ['Investment', 'Debt', 'Adjustment'].includes(gen.txType)) type = gen.txType;
          else if (rawMapped) type = rawMapped;
          else if (gen && has(gen.txType)) type = gen.txType;
          else type = 'Unknown';
          let lifeMap = s ? s.life : (sp && sp.life != null ? sp.life : gen ? gen.life : null);
          const det = detail.get(main + '|' + r.bill) || null;
          let sub = s ? (s.sub ?? null) : (sp && has(sp.sub) ? sp.sub : det ? det.sub : null);
          let essential = s ? (s.essential ?? null) : (sp && has(sp.essential) ? sp.essential : det ? det.essential : null);
          let fixed = s ? (s.fixed ?? null) : (sp && has(sp.fixed) ? sp.fixed : det ? det.fixed : null);
          let amount = s ? +s.splitAmount : (type === 'Expense' && r.type === '收入' ? -Math.abs(r.amount) : r.amount);
          let note = s ? (s.memo ?? null) : (sp && has(sp.memo) ? sp.memo : null);
          const k = s ? key + '|S' + s.seq : key;
          const o = appOvr.get(k);
          let edited = false;
          if (o) {
            edited = true;
            if (has(o.main)) main = o.main;
            if (has(o.txType)) type = o.txType;
            if (o.life != null) lifeMap = o.life;
            if (o.sub !== undefined) sub = o.sub;
            if (o.essential !== undefined) essential = o.essential;
            if (o.fixed !== undefined) fixed = o.fixed;
            if (has(o.memo)) note = o.memo;
          }
          const share = o && o.myShare != null && o.myShare !== '' ? +o.myShare : null;
          const account = o && has(o.account) ? o.account : r.account;
          const life = type === 'Expense' && +lifeMap === 1 ? 1 : 0;
          app.push({
            key: k, src: 'APP', date: r.date, month: f.month, book: f.book, file: f.file, bill: r.bill, desc: r.note, amount: share != null ? share : amount, gross: amount,
            account, member: r.member, rawType: r.type, ledger: r.ledger, type, life, main, sub, essential, fixed, note,
            split: s ? s.seq : null, include: o && o.exclude ? 0 : 1, excluded: o && o.exclude ? o.exclude : null, dup: 0, edited, unmappedBook: !gen && !sp && !s, trip: o && o.trip || null, tripCat: o && o.tripCat || null,
            share, splitWith: o ? o.splitWith || null : null, splits: o && Array.isArray(o.splits) ? o.splits : null,
          });
        }
      }
    }
    // manual transactions (entered on phone) behave like APP rows
    for (const m of state.manual || []) {
      if (!m.date || m.amount == null) continue;
      const type = m.txType || 'Expense';
      const paidBy = type === 'Expense' && E.whoName(m.paidBy || '') || null; // 旅伴先付：amount 是我那份，錢由對方出
      const share = !paidBy && m.myShare != null && m.myShare !== '' ? +m.myShare : null;
      app.push({
        key: 'M|' + m.id, src: 'MANUAL', date: m.date, month: ym(m.date), book: '手動', file: '手動新增', bill: m.sub || m.main || '', desc: m.desc || '',
        amount: share != null ? share : +m.amount, gross: +m.amount, share, splitWith: m.splitWith || null, splits: Array.isArray(m.splits) ? m.splits : null, cardKey: m.cardKey || null, account: m.account || '', member: '自己', rawType: '', ledger: '', type, life: type === 'Expense' && m.life !== 0 ? 1 : 0,
        main: m.main || null, sub: m.sub || null, essential: m.essential || null, fixed: m.fixed || null, note: m.memo || null, split: null, include: 1, dup: 0, edited: false, manualId: m.id, inv: m.inv || null, receipt: E.RECEIPTS.includes(m.receipt) ? m.receipt : null, fx: m.fx || null, trip: m.trip || null, tripCat: m.tripCat || null,
        ...(paidBy ? { paidBy, paidTotal: m.paidTotal != null ? +m.paidTotal : null, splitWith: null, splits: null } : {}),
      });
    }
    const settles = ovr.filter(o => o.kind === 'settle');
    const settledTx = new Map(); for (const st of settles) settledTx.set(st.txKey, st);
    for (const a of app) if (settledTx.has(a.key)) { a.type = 'Transfer'; a.life = 0; a.settlement = true; a.main = a.main || '代墊款回收'; }
    // 還旅伴錢：選了 APP 那筆的話，那筆改成轉帳，不再算成消費（銀行那筆在下面排除）
    const paySettles = ovr.filter(o => o.kind === 'paysettle');
    const paidTx = new Set(paySettles.map(st => st.txKey));
    for (const a of app) if (paidTx.has(a.key) && a.type === 'Expense') { a.type = 'Transfer'; a.life = 0; a.settlement = true; a.main = a.main || '還旅伴代墊'; }
    app.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
    app.forEach((r, i) => { r.id = 'APP-' + ymd(r.date) + '-' + pad(i + 1, 4); });

    // ======================= BANK =======================
    const bankFiles = files.filter(f => f.kind === 'bank').sort((a, b) => a.file.localeCompare(b.file));
    const own = new Map(); for (const o of cfg.ownAccounts || []) { const k = cpMatchKey(o.cp); if (k) own.set(k, o.name); }
    const cpr = new Map(); for (const c of [...(cfg.cpRules || []), ...ovr.filter(o => o.kind === 'cprule')]) { const k = cpMatchKey(c.cp); if (k) cpr.set(k, c); }
    const textSpecific = new Map(), textGeneric = new Map();
    for (const t of cfg.textRules || []) {
      const d = normBank(t.desc), n = normBank(t.note);
      if (!d) continue;
      if (n) textSpecific.set(d + '|' + n + '|' + t.flow, t); else textGeneric.set(d + '|' + t.flow, t);
    }
    const bankOvr = new Map((cfg.bankOverrides || []).map(o => [o.key, o]));
    for (const o of ovr.filter(o => o.kind === 'bank')) bankOvr.set(o.key, { ...bankOvr.get(o.key), ...o });

    const bank = [];
    for (const f of bankFiles) {
      const occ = new Map();
      for (const r of f.rows) {
        if (!r.date || !r.time) continue;
        const amount = (+r.in || 0) - (+r.out || 0);
        const flow = amount > 0 ? 'Inflow' : amount < 0 ? 'Outflow' : 'Zero';
        const cp = normCounterparty(r.cp);
        let cpKey = cpMatchKey(cp);
        const noteT = (r.note || '').trim();
        if (!cpKey && f.account === '兆豐' && /^\d{8,16}$/.test(noteT)) cpKey = cpMatchKey('017/' + noteT);
        const descKey = normBank(r.desc), noteKey = normBank(r.note);
        const dupBase = [f.account, ymd(r.date), r.time, numText(amount), r.desc || ''].concat(cp ? [cp] : []).join('|');
        const n = (occ.get(dupBase) || 0) + 1; occ.set(dupBase, n);
        const dupKey = n > 1 ? dupBase + '#' + n : dupBase;
        bank.push({
          src: 'BANK', file: f.file, account: f.account, acctNo: f.acctNo, date: r.date, time: r.time, post: r.post, desc: r.desc, note: r.note, msg: r.msg,
          amount, fee: r.fee || 0, bal: r.bal, flow, cp, cpKey, descKey, noteKey, key: dupKey,
          srcMonthMatch: f.file.slice(0, 7) === ym(r.date) ? 1 : 0,
        });
      }
    }
    bank.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.account.localeCompare(b.account) || a.file.localeCompare(b.file));
    bank.forEach((r, i) => { r.id = 'BANK-' + ymd(r.date) + '-' + pad(i + 1, 4); });
    // duplicates
    const groups = new Map();
    for (const r of bank) { if (!groups.has(r.key)) groups.set(r.key, []); groups.get(r.key).push(r); }
    for (const g of groups.values()) {
      const ranked = [...g].sort((a, b) => b.srcMonthMatch - a.srcMonthMatch || a.file.localeCompare(b.file) || a.id.localeCompare(b.id));
      for (const r of g) { r.dupCount = g.length > 1 ? g.length : null; r.dup = g.length > 1 && r !== ranked[0] ? 1 : 0; }
    }
    for (const r of bank) {
      const o = bankOvr.get(r.key);
      const ownName = r.cpKey ? own.get(r.cpKey) : null;
      const c = r.cpKey ? cpr.get(r.cpKey) : null;
      const ts = r.descKey && r.noteKey ? textSpecific.get(r.descKey + '|' + r.noteKey + '|' + r.flow) : null;
      const tg = r.descKey ? textGeneric.get(r.descKey + '|' + r.flow) : null;
      const pick = f => (o && o[f === 'bankType' ? 'bankType' : 'txType']) || null;
      r.ownName = ownName || null;
      r.cpName = c ? c.name : null;
      r.bankType = (o && o.bankType) || (ownName ? 'InternalTransfer' : null) || (c && c.bankType) || (ts && ts.bankType) || (tg && tg.bankType) || (r.flow === 'Inflow' ? 'UnclassifiedInflow' : 'UnclassifiedOutflow');
      r.type = (o && o.txType) || (ownName ? 'Transfer' : null) || (c && c.txType) || (ts && ts.txType) || (tg && tg.txType) || 'Pending';
      r.owner = (o && o.owner) || (c && c.owner) || (r.type === 'Income' ? '本人' : null);
      r.rule = o ? '手動覆寫' : ownName ? '自有帳戶' : c ? '對手方規則' : ts ? '文字規則' : tg ? '文字規則' : '待分類';
      r.memo = (o && o.memo) || (c && c.memo) || (ts && ts.memo) || (tg && tg.memo) || null;
      r.ledgerInclude = o && +o.ledgerInclude === 1 ? 1 : 0;
      r.include = r.type === 'Pending' || r.dup === 1 ? 0 : 1;
      void pick;
    }
    // 代墊收回、還旅伴的錢對到銀行：
    // 1) 直接選了某筆轉帳（txKey＝銀行那筆的 key）；2) 記帳當下明細還沒匯入，先記「轉帳了」（txKey＝bank:…），
    //    匯入後找金額一樣（差 1 元內）、前後 10 天內唯一的一筆對上。對到的如果還是待分類，就不用再分類一次。
    const bankByKey = new Map(bank.filter(b => b.dup === 0).map(b => [b.key, b]));
    const pairBank = (list, dir) => {
      const g = new Map(), used = new Set(list.map(st => st.txKey));
      for (const st of list) if (String(st.txKey).startsWith('bank:')) { const x = g.get(st.txKey) || { sum: 0, date: localDate(st.createdAt) }; x.sum += +st.amount || 0; g.set(st.txKey, x); }
      const hits = [...used].map(k => bankByKey.get(k)).filter(Boolean);
      for (const [tx, x] of g) {
        const c = [...bankByKey.values()].filter(b => b.amount * dir > 0 && !used.has(b.key) && ['FriendPayment', 'UnclassifiedInflow', 'UnclassifiedOutflow'].includes(b.bankType) && Math.abs(Math.abs(b.amount) - x.sum) <= 1 && Math.abs(dayDiff(b.date, x.date)) <= 10);
        if (c.length === 1) { used.add(c[0].key); c[0].settledBy = tx; hits.push(c[0]); }
      }
      for (const b of hits) if (b.type === 'Pending') { b.bankType = 'FriendPayment'; b.type = 'Transfer'; b.rule = dir > 0 ? '代墊收回' : '還旅伴'; b.include = 1; }
      return hits;
    };
    pairBank(settles, 1);
    for (const b of pairBank(paySettles, -1)) paidTx.add(b.key); // 還旅伴的轉帳不能再算成消費

    // ======================= LEDGER =======================
    const start = cfg.bankStart || '2026-08-01';
    const ledger = [];
    // 手動記的收入：存進銀行帳戶的以銀行明細為準，那個月的明細匯入前先算進來（provisional），匯入後換成銀行那筆，不會重複；
    // 現金、其他帳戶（銀行看不到）的一直保留
    const bankNames = [...new Set(bankFiles.map(f => normApp(f.account)).filter(Boolean))], bankSeen = new Set(bankFiles.map(f => normApp(f.account) + '|' + f.month));
    const bankOf = r => { const a = normApp(r.account); return a === normApp(cfg.cardAccount || '玉山 unicard') ? null : bankNames.find(n => a.includes(n)) || null; };
    for (const r of app) if (r.src === 'MANUAL' && r.type === 'Income' && !r.trip && r.date >= start) { const b = bankOf(r); r.keepIncome = !b || !bankSeen.has(b + '|' + r.month); if (b && r.keepIncome) r.provisional = true; }
    for (const r of app) {
      const keep = r.date < start || !['Income', 'Debt', 'Investment'].includes(r.type) ||
        (r.type === 'Debt' && r.main === '負債' && ['信貸本金', '機車貸款本金'].includes(r.sub)) ||
        (r.type === 'Income' && r.trip && r.src === 'MANUAL') || r.keepIncome; // 旅行中的現金退稅：銀行看不到，保留手動紀錄
      if (keep) ledger.push({ ...r, matchStatus: '未對帳' });
    }
    for (const r of bank) {
      if (r.include !== 1 || r.dup !== 0 || r.type === 'Pending') continue;
      if (!['Income', 'Debt', 'Investment'].includes(r.type)) continue;
      if (!(r.date >= start || r.ledgerInclude === 1)) continue;
      ledger.push({
        key: r.key, id: r.id, src: 'BANK', date: r.date, month: ym(r.date), book: r.account, bill: r.bankType,
        desc: r.memo || r.cpName || (r.cp ? r.cp : (r.note || '').trim() || r.desc), amount: Math.abs(r.amount), account: r.account,
        member: r.owner === '本人' ? '自己' : r.owner === '伴侶' ? '伴侶' : null, rawType: r.flow, type: r.type,
        main: r.type === 'Income' ? '收入' : null, sub: null, essential: null, fixed: null, life: 0, include: 1, dup: 0,
        matchStatus: r.date < start ? 'BANK歷史手動補入' : '不適用', note: r.note, flow: r.flow, bankType: r.bankType,
      });
    }
    // BANK expense not recorded in APP
    const appExp = app.filter(a => a.include === 1 && a.dup === 0 && a.type === 'Expense' && !a.paidBy); // 旅伴先付的不會出現在我的銀行
    const byAmt = new Map();
    for (const a of appExp) { const k = Math.round(Math.abs(a.gross ?? a.amount) * 100) / 100; if (!byAmt.has(k)) byAmt.set(k, []); byAmt.get(k).push(a); }
    const bankExp = bank.filter(b => b.include === 1 && b.dup === 0 && b.type === 'Expense' && !paidTx.has(b.key));
    const cand = [];
    for (const b of bankExp) {
      const k = Math.round(Math.abs(b.amount) * 100) / 100;
      for (const a of byAmt.get(k) || []) if (Math.abs(dayDiff(b.date, a.date)) <= 2) cand.push({ b, a });
    }
    const bCnt = new Map(), aCnt = new Map();
    for (const c of cand) { bCnt.set(c.b, (bCnt.get(c.b) || 0) + 1); aCnt.set(c.a, (aCnt.get(c.a) || 0) + 1); }
    for (const b of bankExp) {
      const n = bCnt.get(b) || 0;
      const auto = cand.find(c => c.b === b && bCnt.get(c.b) === 1 && aCnt.get(c.a) === 1);
      b.expMatch = n === 0 ? '無APP候選' : auto ? '自動配對' : '需人工確認';
      b.expMatchApp = auto ? auto.a.key : null;
      b.expCandidates = cand.filter(c => c.b === b).map(c => c.a.key);
      if (b.expMatch === '無APP候選') {
        const pc = b.bankType === 'PersonalCarePayment';
        ledger.push({
          key: b.key, id: b.id, src: 'BANK', date: b.date, month: ym(b.date), book: b.account, bill: b.bankType,
          desc: pc ? '掏耳／美容保養' : b.memo || b.cp || b.desc, amount: Math.abs(b.amount), account: b.account, member: '自己',
          rawType: b.flow, type: 'Expense', main: pc ? '娛樂與個人享受' : null, sub: pc ? '美容/保養' : null, essential: pc ? '非必要' : null, fixed: pc ? '變動' : null,
          life: 1, include: 1, dup: 0, matchStatus: '無APP候選', note: 'BANK 支出：APP 無對應紀錄，自動補入總帳', bankType: b.bankType,
        });
      } else if (b.expMatch === '需人工確認') {
        issues.push({ type: 'BANK支出待確認', month: ym(b.date), ref: b.key, text: `${b.date} ${b.account} ${b.amount}：APP 有多筆同金額候選，未自動補入`, sev: 1 });
      }
    }
    // BANK-expense overrides for main category (ovr kind 'app' also applies to bank-expense ledger rows by key)
    for (const l of ledger) {
      if (l.src !== 'BANK') continue;
      const o = appOvr.get(l.key);
      if (!o) continue;
      if (o.main) l.main = o.main; if (o.sub !== undefined) l.sub = o.sub;
      if (o.essential !== undefined) l.essential = o.essential; if (o.fixed !== undefined) l.fixed = o.fixed;
      if (o.life != null && l.type === 'Expense') l.life = +o.life; l.edited = true;
    }
    // company meals etc. deducted from salary: the bank shows net pay, so add the deduction back as income
    const payroll = new Set((cfg.payrollAccounts || ['薪資扣款']).map(normApp));
    for (const r of [...ledger]) {
      const ruleHit = (cfg.payrollRules || []).some(x => (!x.sub || x.sub === r.sub) && (!x.desc || (r.desc || '').includes(x.desc)) && (x.sub || x.desc));
      if (r.type !== 'Expense' || !(payroll.has(normApp(r.account)) || ruleHit) || r.date < (cfg.payrollStart || start)) continue;
      ledger.push({ key: 'PAY|' + r.key, id: 'PAY-' + r.id, src: 'PAYROLL', date: r.date, month: r.month, book: '薪資', bill: 'PayrollDeduction',
        desc: '薪資已扣：' + (r.desc || r.bill || ''), amount: r.gross ?? r.amount, account: r.account, member: '自己', rawType: '', type: 'Income',
        main: '收入', sub: '薪資扣款加回', essential: null, fixed: null, life: 0, include: 1, dup: 0, matchStatus: '不適用', note: '公司從薪水直接扣款，加回收入以呈現實際薪資' });
    }
    ledger.sort((a, b) => a.date.localeCompare(b.date) || String(a.id).localeCompare(String(b.id)));

    // ======================= RECEIVABLES (代墊款) =======================
    const receivables = [];
    for (const r of ledger) {
      if (r.share == null || r.gross == null) continue;
      const amt = Math.round((r.gross - r.share) * 100) / 100;
      if (amt <= 0) continue;
      const paid = settles.filter(st => st.recvKey === r.key).reduce((a, st) => a + (+st.amount || 0), 0);
      const sts = settles.filter(st => st.recvKey === r.key);
      receivables.push({ key: r.key, date: r.date, month: r.month, desc: r.desc || r.bill, who: r.splitWith || '', total: r.gross, share: r.share, amount: amt, paid, open: Math.round((amt - paid) * 100) / 100,
        settlements: sts, trip: r.trip || null, fx: r.fx || null, people: E.recvPeople(r.splits, r.splitWith, amt, r.fx && +r.fx.rate, sts) });
    }
    // ======================= PAYABLES（我欠旅伴的）=======================
    const payables = [];
    const addPay = (p) => {
      const sts = paySettles.filter(st => st.payKey === p.key);
      const paid = sts.reduce((a, st) => a + (+st.amount || 0), 0);
      payables.push({ ...p, paid: Math.round(paid * 100) / 100, open: Math.round((p.amount - paid) * 100) / 100, settlements: sts });
    };
    for (const r of ledger) if (r.paidBy && r.type === 'Expense' && r.include === 1 && r.amount > 0) addPay({ key: r.key, kind: 'paid', date: r.date, desc: r.desc || r.bill, who: r.paidBy, amount: Math.round(r.amount * 100) / 100, trip: r.trip || null, fx: r.fx || null });
    for (const t of E.tripList(cfg)) for (const [i, l] of E.tripBorrow(t).entries()) {
      addPay({ key: 'LOAN|' + t.id + '|' + i + '|' + l.who, kind: 'loan', date: l.date || t.start, desc: `借${E.CUR_NAME[l.cur] || l.cur}現金 ${E.curSym(l.cur)}${Math.round(l.amt).toLocaleString('en-US')}`, who: l.who, amount: l.twd, trip: t.id, fx: l.cur !== 'TWD' ? { cur: l.cur, amt: l.amt, rate: l.rate } : null });
    }

    // ======================= CARD RECON =======================
    const cardFiles = files.filter(f => f.kind === 'card').sort((a, b) => a.file.localeCompare(b.file));
    const card = [];
    const seenCard = new Set();
    for (const f of cardFiles) {
      const occ = new Map();
      for (const r of f.rows) {
        if (!r.date || r.amount == null) continue;
        const base = ['C', r.date, numText(r.amount), normApp(r.merchant)].join('|');
        const n = (occ.get(base) || 0) + 1; occ.set(base, n);
        const key = n > 1 ? base + '#' + n : base;
        if (seenCard.has(key)) continue; // same purchase in two exports
        seenCard.add(key);
        const inst = r.installment ? String(r.installment).split('/').map(Number) : null;
        card.push({ key, file: f.file, date: r.date, month: ym(r.date), merchant: r.merchant, amount: r.amount,
          matchAmount: inst && inst[0] === 1 && r.origCur === 'TWD' && r.origAmt ? r.origAmt : r.amount, instPeriod: inst ? inst[0] : null, status: r.status || null, section: r.section || 'purchase', kind: r.kind || (/國外交易服務費|手續費|年費|循環利息|違約金/.test(r.merchant || '') ? 'fee' : (r.amount < 0 && /e\s*point|折抵/i.test(r.merchant || '')) ? 'points-credit' : 'purchase'), points: r.points || null, installment: r.installment || null, origCur: r.origCur || null, origAmt: r.origAmt ?? null });
      }
    }
    card.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
    const cardAcct = normApp(cfg.cardAccount || '玉山 unicard');
    const appCard = app.filter(a => a.include === 1 && a.type === 'Expense' && normApp(a.account) === cardAcct);
    const amtOf = a => a.gross ?? a.amount;
    const manualPairs = ovr.filter(o => o.kind === 'cardmatch');
    const ignored = new Map(ovr.filter(o => o.kind === 'cardignore').map(o => [o.key, o]));
    const pairedApp = new Map(), pairedCard = new Map();
    const appByKey = new Map(appCard.map(a => [a.key, a])), cardByKey = new Map(card.map(c => [c.key, c]));
    const recon = [];
    // manual decisions (one card charge may cover several APP entries)
    for (const p of manualPairs) {
      const keys = p.appKeys || (p.appKey ? [p.appKey] : []);
      const as = keys.map(k => appByKey.get(k)).filter(Boolean), c = cardByKey.get(p.cardKey);
      if (!c || !as.length || pairedCard.has(c.key) || as.some(a => pairedApp.has(a.key))) continue;
      as.forEach(a => pairedApp.set(a.key, c.key)); pairedCard.set(c.key, keys);
      const diff = Math.round(((c.matchAmount ?? c.amount) - as.reduce((t, a) => t + amtOf(a), 0)) * 100) / 100;
      recon.push({ status: '成功配對', how: as.length > 1 ? '多筆合併' : '人工確認', app: as[0], apps: as, card: c, amountDiff: diff, adjusted: !!p.adjust });
      if (p.adjust && diff) {
        const a = as[0];
        ledger.push({ key: 'ADJ|' + c.key, id: 'ADJ-' + ymd(c.date), src: 'CARD', date: a.date, month: a.month, book: '信用卡', bill: '金額差額',
          desc: `帳單差額：${c.merchant}（帳單 ${c.amount}）`, amount: diff, account: a.account, member: '自己', rawType: '', type: 'Expense',
          main: a.main, sub: a.sub, essential: a.essential, fixed: a.fixed, life: a.life, include: 1, dup: 0, matchStatus: '帳單差額', note: 'APP 金額與信用卡帳單不同，補上差額' });
      }
    }
    // manual rows created from a card line ("補記") are paired to that line
    for (const a of appCard) if (a.cardKey && cardByKey.has(a.cardKey) && !pairedCard.has(a.cardKey) && !pairedApp.has(a.key)) {
      pairedApp.set(a.key, a.cardKey); pairedCard.set(a.cardKey, [a.key]);
      recon.push({ status: '成功配對', how: '補記', app: a, apps: [a], card: cardByKey.get(a.cardKey) });
    }
    const cardByAmt = new Map();
    for (const c of card) { const k = c.matchAmount ?? c.amount; if (!cardByAmt.has(k)) cardByAmt.set(k, []); cardByAmt.get(k).push(c); }
    const cc = [];
    for (const a of appCard) {
      if (pairedApp.has(a.key)) continue;
      for (const c of cardByAmt.get(amtOf(a)) || []) if (!pairedCard.has(c.key) && Math.abs(dayDiff(c.date, a.date)) <= 2) cc.push({ a, c, d: dayDiff(c.date, a.date) });
    }
    const ac = new Map(), cn = new Map();
    for (const x of cc) { ac.set(x.a.key, (ac.get(x.a.key) || 0) + 1); cn.set(x.c.key, (cn.get(x.c.key) || 0) + 1); }
    const autoA = new Set(), autoC = new Set();
    for (const x of cc) if (ac.get(x.a.key) === 1 && cn.get(x.c.key) === 1) { recon.push({ status: '成功配對', how: '自動', app: x.a, apps: [x.a], card: x.c, diff: x.d }); autoA.add(x.a.key); autoC.add(x.c.key); }
    // 國外刷卡：APP 用外幣×預估匯率記，帳單是實際台幣（含匯差）。先比帳單上的原幣金額，再退一步比台幣差 4% 內；日期差 4 天內且唯一才自動配對，差額補進帳
    for (const strict of [true, false]) for (const a of appCard) {
      if (!a.fx || pairedApp.has(a.key) || autoA.has(a.key)) continue;
      const cs = card.filter(c => !pairedCard.has(c.key) && !autoC.has(c.key) && c.kind === 'purchase' && Math.abs(dayDiff(c.date, a.date)) <= 4 &&
        (strict ? (c.origCur === a.fx.cur && c.origAmt != null && Math.abs(+c.origAmt - +a.fx.amt) < 0.5) : Math.abs((c.matchAmount ?? c.amount) - amtOf(a)) <= Math.max(5, amtOf(a) * 0.04)));
      if (cs.length !== 1) continue;
      const c = cs[0]; autoA.add(a.key); autoC.add(c.key);
      const diff = Math.round(((c.matchAmount ?? c.amount) - amtOf(a)) * 100) / 100;
      recon.push({ status: '成功配對', how: '外幣刷卡', app: a, apps: [a], card: c, diff: dayDiff(c.date, a.date), amountDiff: diff, adjusted: !!diff });
      if (diff) ledger.push({ key: 'ADJ|' + c.key, id: 'ADJ-' + ymd(c.date), src: 'CARD', date: a.date, month: a.month, book: '信用卡', bill: '匯率差額',
        desc: `匯率差額：${c.merchant}（帳單 ${c.amount}）`, amount: diff, account: a.account, member: '自己', rawType: '', type: 'Expense',
        main: a.main, sub: a.sub, essential: a.essential, fixed: a.fixed, life: a.life, include: 1, dup: 0, matchStatus: '匯率差額', trip: a.trip || null, tripCat: a.tripCat || null, note: '外幣刷卡的帳單台幣金額和記帳時的預估匯率不同，補上差額' });
    }
    const amb = cc.filter(x => !autoA.has(x.a.key) && !autoC.has(x.c.key)).sort((p, q) => Math.abs(p.d) - Math.abs(q.d) || p.a.date.localeCompare(q.a.date));
    const sugA = new Set(), sugC = new Set();
    for (const x of amb) {
      if (sugA.has(x.a.key) || sugC.has(x.c.key)) continue;
      sugA.add(x.a.key); sugC.add(x.c.key);
      recon.push({ status: '需人工確認', how: '建議配對', app: x.a, apps: [x.a], card: x.c, diff: x.d });
    }
    // statement coverage: APP card rows dated between two exports' coverage are outside every statement
    const covers = cardFiles.map(f => { const ds = f.rows.filter(r => (r.section || 'purchase') === 'purchase').map(r => r.date).filter(Boolean).sort(); return ds.length ? [ds[0], ds[ds.length - 1]] : null; }).filter(Boolean).sort((a, b) => a[0].localeCompare(b[0]));
    const inGap = d => { if (!covers.length || d < covers[0][0] || d > covers[covers.length - 1][1]) return false; return !covers.some(([a, b]) => d >= a && d <= b); };
    const cardFeeStart = cfg.cardFeeStart || '2026-09';
    for (const a of appCard) if (!pairedApp.has(a.key) && !autoA.has(a.key) && !sugA.has(a.key)) {
      const after = covers.length && a.date > covers[covers.length - 1][1];
      recon.push({ status: ignored.has(a.key) ? '已忽略' : inGap(a.date) ? '帳單期間外' : after ? '待下期帳單' : 'APP有卡無', app: a, apps: [a], card: null });
    }
    for (const c of card) if (!pairedCard.has(c.key) && !autoC.has(c.key) && !sugC.has(c.key)) {
      let status = ignored.has(c.key) ? '已忽略' : '卡有APP無';
      if (status === '卡有APP無') {
        if (c.kind === 'points-credit' || (c.points && c.points >= c.amount)) status = '點數折抵';
        else if (c.instPeriod && c.instPeriod > 1) status = '分期後續期';
        else if (c.kind === 'fee' && c.month >= cardFeeStart) {
          status = '手續費入帳';
          ledger.push({ key: 'FEE|' + c.key, id: 'FEE-' + ymd(c.date), src: 'CARD', date: c.date, month: c.month, book: '信用卡', bill: '刷卡手續費',
            desc: c.merchant, amount: c.amount, account: cfg.cardAccount || '玉山 unicard', member: '自己', rawType: '', type: 'Expense',
            main: '金融手續費', sub: c.merchant.includes('國外') ? '海外交易手續費' : '手續費', essential: '非必要', fixed: '變動', life: 1, include: 1, dup: 0, matchStatus: '帳單自動入帳', note: '信用卡帳單上的手續費，APP 通常不會記' });
        }
      }
      recon.push({ status, app: null, apps: [], card: c });
    }
    ledger.sort((a, b) => a.date.localeCompare(b.date) || String(a.id).localeCompare(String(b.id)));
    for (const x of recon) x.month = x.app ? x.app.month : x.card.month;
    const cardMonths = new Set(card.map(c => c.month));

    // ======================= 載具發票 vs 帳 =======================
    const einvByNo = new Map();
    for (const f of files.filter(f => f.kind === 'einvoice').sort((a, b) => String(a.importedAt || a.file).localeCompare(String(b.importedAt || b.file))))
      for (const x of f.rows || []) einvByNo.set(x.inv, x);
    const einvOvr = new Map(ovr.filter(o => o.kind === 'einv').map(o => [o.inv, o]));
    const skipSeller = new Set(ovr.filter(o => o.kind === 'einvskip').map(o => String(o.sellerId))); // 整家略過（例如交易所的手續費發票）
    const einv = [];
    const usedEinv = new Set();
    const poolAll = ledger.filter(r => r.type === 'Expense' && r.include === 1 && ['APP', 'MANUAL', 'BANK'].includes(r.src));
    // 標了「紙本」或「無發票」的手動紀錄不會出現在載具 CSV，不拿來猜配對（避免同金額誤配、把真正漏記的蓋掉）
    const pool = poolAll.filter(r => r.receipt !== 'paper' && r.receipt !== 'none');
    const byInvManual = new Map(poolAll.filter(r => r.src === 'MANUAL' && r.inv).map(r => [r.inv, r]));
    const srcRank = { MANUAL: 0, APP: 1, BANK: 2 };
    const einvAmt = r => r.gross ?? r.amount;
    // 刷卡時折了一兩塊的，帳上記原價、帳單是實際金額：兩個都可以拿來對發票
    const paidBy1 = new Map(); for (const x of recon) if (x.status === '成功配對' && x.card && (x.apps || []).length === 1) paidBy1.set(x.apps[0].key, x.card.amount);
    const amtsOf = r => { const a = einvAmt(r), p = paidBy1.get(r.key); return p != null && Math.abs(p - a) >= 0.5 ? [a, p] : [a]; };
    const hitAmt = (r, total) => amtsOf(r).findIndex(a => Math.abs(a - total) < 0.5); // 0＝帳上金額、1＝帳單金額、-1＝都不是
    const live = [...einvByNo.values()].sort((a, b) => a.date.localeCompare(b.date)).map(x => {
      const o = einvOvr.get(x.inv);
      const item = { ...x, match: null, suggest: null, status: '帳上找不到', dayGap: null };
      if (/作廢/.test(x.status)) item.status = '已作廢';
      else if (!(x.total > 0)) item.status = '金額為 0';
      else if (o && o.action === 'ignore') item.status = '已忽略';
      else if (!(o && o.action === 'link') && skipSeller.has(String(x.sellerId))) { item.status = '已忽略'; item.skipped = true; }
      einv.push(item); return item;
    }).filter(i => i.status === '帳上找不到');
    // 效能：帳和發票都先換成「第幾天」，帳依金額（元）和日期建索引，不用每張發票掃一次整個帳
    const dnCache = new Map();
    const dn = d => { let v = dnCache.get(d); if (v === undefined) { v = Math.round(Date.parse(d) / 864e5); dnCache.set(d, v); } return v; };
    const poolIdx = new Map(pool.map((r, i) => [r, i]));
    const byYuan = new Map(), byDay = new Map();
    for (const r of pool) {
      for (const y of new Set(amtsOf(r).map(Math.round))) { if (!byYuan.has(y)) byYuan.set(y, []); byYuan.get(y).push(r); }
      const d = dn(r.date); if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(r);
    }
    const allByDay = new Map(); for (const r of poolAll) { const d = dn(r.date); if (!allByDay.has(d)) allByDay.set(d, []); allByDay.get(d).push(r); }
    const days = (from, to) => { const out = []; for (let k = from; k <= to; k++) { const l = allByDay.get(k); if (l) out.push(...l); } return out; };
    const near = (map, c, w) => { const out = []; for (let k = c - w; k <= c + w; k++) { const l = map.get(k); if (l) out.push(...l); } return [...new Set(out)].sort((a, b) => poolIdx.get(a) - poolIdx.get(b)); };
    const poolByKey = new Map(); for (const r of poolAll) if (!poolByKey.has(r.key)) poolByKey.set(r.key, r);
    const take = (item, hit, how) => { usedEinv.add(hit.key); item.match = hit.key; item.status = '已對上'; item.how = how; item.dayGap = dayDiff(hit.date, item.date); hit.store = item.store; hit.einv = item.inv; };
    // 1) 手動連結、同一張發票號碼
    for (const item of live) {
      const o = einvOvr.get(item.inv);
      const linked = o && o.action === 'link' ? poolByKey.get(o.key) : null;
      const hit = (linked && !usedEinv.has(linked.key) && linked) || byInvManual.get(item.inv);
      if (hit) take(item, hit, o && o.action === 'link' ? '手動確認' : '同一張發票');
    }
    // 2) 金額相同、日期差 2 天內；3) 金額相同、7 天內且只有一筆（網購常晚開發票）
    for (const [win, uniqueOnly] of [[2, false], [7, true]]) {
      for (const item of live) {
        if (item.match) continue;
        const di = dn(item.date);
        const cands = near(byYuan, Math.round(item.total), 1).filter(r => !usedEinv.has(r.key) && hitAmt(r, item.total) >= 0 && Math.abs(dn(r.date) - di) <= win);
        if (uniqueOnly && cands.length !== 1) continue;
        cands.sort((a, b) => hitAmt(a, item.total) - hitAmt(b, item.total) || Math.abs(dn(a.date) - di) - Math.abs(dn(b.date) - di) || srcRank[a.src] - srcRank[b.src]);
        if (cands[0]) take(item, cands[0], hitAmt(cands[0], item.total) === 1 ? '跟刷卡帳單的金額相同' : win === 2 ? '金額日期相同' : '金額相同');
      }
      if (uniqueOnly) break;
      // 標了「無發票／紙本」但雲端其實有：同金額、2 天內、店名也對得上才算（只有金額一樣的話，可能是另一筆漏記）
      for (const item of live) {
        if (item.match) continue;
        const cands = days(dn(item.date) - 2, dn(item.date) + 2).filter(r => (r.receipt === 'none' || r.receipt === 'paper') && !usedEinv.has(r.key) && hitAmt(r, item.total) >= 0 && sameShop(r, item));
        cands.sort((a, b) => Math.abs(dn(a.date) - dn(item.date)) - Math.abs(dn(b.date) - dn(item.date)));
        if (cands[0]) take(item, cands[0], '金額和店名相同');
      }
      // 一筆帳拆成好幾張發票（網購分開出貨）：同一家、前後 1 天的發票加起來剛好等於一筆帳
      const bySeller = new Map(); for (const item of live) if (!item.match) { const k = String(item.sellerId); if (!bySeller.has(k)) bySeller.set(k, []); bySeller.get(k).push(item); }
      for (const l of bySeller.values()) for (const first of l) {
        const g = l.filter(x => !x.match && dn(x.date) - dn(first.date) >= 0 && dn(x.date) - dn(first.date) <= 1); if (first.match || g.length < 2 || g.length > 6) continue;
        const sum = g.reduce((a, x) => a + x.total, 0), cands = days(dn(first.date) - 1, dn(first.date) + 7).filter(r => !usedEinv.has(r.key) && hitAmt(r, sum) >= 0 && sameShop(r, first));
        if (cands.length === 1) for (const x of g) take(x, cands[0], `${g.length} 張合起來相同`);
      }
      // 一張發票拆成好幾筆帳（同一張收據分成食材、日用品）：當天店名都對得上的 2～4 筆，加起來剛好等於發票，而且只有一種組合
      for (const item of live) {
        if (item.match) continue;
        const l = days(dn(item.date), dn(item.date)).filter(r => !usedEinv.has(r.key) && einvAmt(r) > 0 && einvAmt(r) < item.total && sameShop(r, { store: item.store, seller: item.seller })); if (l.length < 2 || l.length > 10) continue;
        const sets = []; for (let b = 1; b < 1 << l.length && sets.length < 2; b++) { const pick = l.filter((_, i) => b >> i & 1); if (pick.length >= 2 && pick.length <= 4 && Math.abs(pick.reduce((a, r) => a + einvAmt(r), 0) - item.total) < 0.5) sets.push(pick); }
        if (sets.length === 1) { for (const r of sets[0].slice(1)) { usedEinv.add(r.key); r.store = item.store; r.einv = item.inv; } take(item, sets[0][0], `${sets[0].length} 筆帳合起來相同`); item.also = sets[0].slice(1).map(r => r.key); }
      }
    }
    // 4) 差一點的列為待確認，附上可能的原因。店名對得上的放寬到差 150 元或 25%
    const fee = item => (item.items || []).length > 0 && item.items.every(i => !(i.amount > 0) || /外送費|平台費|服務費|運費/.test(i.name));
    const oneDigit = (a, b) => { const x = String(Math.round(a)), y = String(Math.round(b)); return x.length === y.length && x.length >= 3 && [...x].filter((c, i) => c !== y[i]).length === 1; };
    for (const item of live) {
      if (item.match) continue;
      const o = einvOvr.get(item.inv);
      const rejected = new Set(o && o.action === 'nosuggest' ? o.keys || [] : []);
      const di = dn(item.date), cands = [];
      for (const r of days(di - 1, di + 1)) {
        if (usedEinv.has(r.key) || rejected.has(r.key)) continue;
        const diff = item.total - einvAmt(r), gap = Math.abs(diff), shop = sameShop(r, item), open = r.receipt !== 'paper' && r.receipt !== 'none', same = r.date === item.date;
        const why = fee(item) && same && r.main === '餐飲' && diff < 0 && open ? 'fee' : gap <= Math.max(20, item.total * 0.05) && (open || shop) ? 'near' : shop && gap <= Math.max(150, item.total * 0.25) ? 'shop' : open && same && oneDigit(item.total, einvAmt(r)) ? 'digit' : null;
        if (why) cands.push({ r, gap, shop, why });
      }
      cands.sort((x, y) => y.shop - x.shop || (x.why === 'digit') - (y.why === 'digit') || x.gap - y.gap || Math.abs(dn(x.r.date) - di) - Math.abs(dn(y.r.date) - di));
      const c = cands[0]; if (!c) continue;
      item.suggest = c.r.key; item.status = '待確認';
      const billed = paidBy1.has(c.r.key) && Math.abs(paidBy1.get(c.r.key) - einvAmt(c.r)) < 0.5; // 帳單證明帳上金額沒記錯
      item.why = c.why === 'fee' ? '這張只有外送費，應該已經包含在這筆裡' : billed && item.total > einvAmt(c.r) ? '刷卡金額是對的，可能用點數或折價券折掉了' : oneDigit(item.total, einvAmt(c.r)) ? '只差一個數字，可能打錯' : null;
      item.fixable = !billed && c.why !== 'fee' && c.r.src === 'MANUAL' && !c.r.fx && c.r.share == null;
    }

    // 5) 反向：標了「載具」的手動紀錄，在 CSV 涵蓋的日期內卻沒有對上的發票（可能忘了刷條碼，或其實拿了紙本）
    const einvRanges = files.filter(f => f.kind === 'einvoice' && f.from && f.to).map(f => [f.from, f.to]);
    const einvMissing = poolAll.filter(r => r.src === 'MANUAL' && r.receipt === 'carrier' && !usedEinv.has(r.key) && !r.einv
      && einvRanges.some(([a, b]) => r.date >= a && dayDiff(b, r.date) >= E.EINV_GRACE_DAYS)).map(r => r.key);

    // ======================= ISSUES =======================
    for (const a of app) if (a.unmappedBook) issues.push({ type: '未分類帳本', month: a.month, ref: a.key, text: `帳本「${a.book}」沒有對照到正式帳本`, sev: 3 });
    for (const a of app) if (a.type === 'Expense' && a.life === 1 && !a.main) issues.push({ type: '未分類明細', month: a.month, ref: a.key, text: `${a.date} ${a.bill} ${a.amount}`, sev: 1 });
    for (const b of bank) if (b.type === 'Pending' && b.dup === 0) issues.push({ type: b.date >= start ? '銀行待分類' : '歷史銀行待分類', month: ym(b.date), ref: b.key, text: `${b.date} ${b.account} ${b.amount > 0 ? '+' : ''}${b.amount} ${b.desc} ${b.cp || b.note || ''}`, sev: b.date >= start ? 3 : 0 });

    return { app, bank, ledger, card, recon, receivables, payables, einv, einvMissing, cardMonths: [...cardMonths].sort(), issues };
  };

  // ------------------------------------------------------------ stats
  // 發票狀態：carrier＝存載具（雲端應該查得到）、paper＝紙本、none＝沒有發票
  E.RECEIPTS = ['carrier', 'paper', 'none'];
  // 載具 CSV 的最後一天之前這麼多天的「載具」紀錄還沒對上才提醒（店家上傳有時差）
  E.EINV_GRACE_DAYS = 3;
  E.MAIN_CATS = ['餐飲', '住房', '交通與車輛', '日常生活', '健康醫療', '保險與法定費用', '家庭責任', '數位生產力', '教育成長', '娛樂與個人享受'];
  E.monthStats = function (ledger, m, debts) {
    const rows = ledger.filter(r => r.month === m && r.include === 1 && r.dup === 0);
    const sum = f => rows.filter(f).reduce((s, r) => s + r.amount, 0);
    const life = r => r.type === 'Expense' && r.life === 1;
    const income = sum(r => r.type === 'Income');
    const expense = sum(life);
    const cats = {};
    for (const c of E.MAIN_CATS) cats[c] = sum(r => life(r) && r.main === c);
    const unclassified = sum(r => life(r) && !r.main);
    const otherCats = {};
    for (const r of rows) if (life(r) && r.main && !E.MAIN_CATS.includes(r.main)) otherCats[r.main] = (otherCats[r.main] || 0) + r.amount;
    const debtCash = debts ? E.debtCashForMonth(debts, m) : 0;
    const oneOff = sum(r => r.type === 'Income' && r.src === 'BANK' && ['OtherIncome', 'Bonus'].includes(r.bill));
    return {
      month: m, income, expense, balance: income - expense, savingsRate: income ? (income - expense) / income : 0,
      essential: sum(r => life(r) && r.essential === '必要'), nonEssential: sum(r => life(r) && r.essential === '非必要'),
      fixed: sum(r => life(r) && r.fixed === '固定'), variable: sum(r => life(r) && r.fixed === '變動'),
      cats, otherCats, unclassified, debtCash, free: income - expense - debtCash, oneOffIncome: oneOff,
      investFlow: sum(r => r.type === 'Investment'), count: rows.length,
    };
  };

  // last known balance per bank account (sum of sub-accounts) as of month end
  E.balances = function (files, m) {
    const end = m + '-31';
    const last = new Map();
    for (const f of files) {
      if (f.kind !== 'bank') continue;
      for (const r of f.rows) {
        if (r.bal == null || !r.date || r.date > end) continue;
        const k = f.account + '|' + (f.acctNo || '');
        const stamp = r.date + (r.time || '');
        const cur = last.get(k);
        if (!cur || stamp >= cur.stamp) last.set(k, { stamp, bal: r.bal, account: f.account, acctNo: f.acctNo, date: r.date });
      }
    }
    const out = {};
    for (const v of last.values()) { (out[v.account] ||= { total: 0, parts: [] }); out[v.account].total += v.bal; out[v.account].parts.push(v); }
    return out;
  };
  // wallet check: opening cash + ATM withdrawals + cash repayments − recorded cash spending − closing cash
  E.cashCheck = function (res, nw, m, cashAccount, trips) {
    const acct = normApp(cashAccount || '現金');
    const prev = addMonths(m, -1);
    const num = v => (v == null || v === '' ? null : +v);
    const opening = nw[prev] ? num(nw[prev]['現金']) : null, closing = nw[m] ? num(nw[m]['現金']) : null;
    const withdrawn = res.bank.filter(b => ym(b.date) === m && b.dup === 0 && b.bankType === 'CashWithdrawal' && b.amount < 0).reduce((a, b) => a - b.amount, 0);
    const spentRows = res.ledger.filter(r => r.month === m && r.include === 1 && normApp(r.account) === acct && (r.type === 'Expense' || r.type === 'Investment' || r.type === 'Transfer') && r.src !== 'PAYROLL');
    const spent = spentRows.reduce((a, r) => a + (r.gross ?? r.amount), 0);
    const cashOf = list => list.filter(st => String(st.txKey).startsWith('cash:') && localDate(st.createdAt).slice(0, 7) === m).reduce((a, st) => a + (+st.amount || 0), 0);
    const cashIn = cashOf(res.receivables.flatMap(x => x.settlements));
    const cashOut = cashOf((res.payables || []).flatMap(x => x.settlements)); // 用現金還旅伴
    // 換成外幣帶出國的（trip.cashPaid）：不是花掉，旅行中花的外幣會另外算
    const swaps = (trips || []).filter(t => t.cashPaid && t.cashPaid.month === m && +t.cashPaid.twd > 0).map(t => ({ id: t.id, name: t.name || '旅行', twd: +t.cashPaid.twd })), swapped = swaps.reduce((a, x) => a + x.twd, 0);
    const ready = opening != null && closing != null, gap = ready ? Math.round(opening + withdrawn + cashIn - cashOut - spent - swapped - closing) : null;
    // 差很多，而且剛好這陣子有帶外幣現金出國：很可能是拿現金去換的，不要當成忘了記的花費
    const swapHint = gap > 300 ? (trips || []).map(t => ({ id: t.id, name: t.name || '旅行', twd: Math.round((+t.cashStart || 0) * (+t.rate || 0)), t })).find(x => x.twd > 300 && !x.t.cashPaid && x.t.cur !== 'TWD' && m <= ym(x.t.end) && m >= addMonths(ym(x.t.start), -2) && gap >= x.twd * 0.7) : null;
    return { month: m, opening, closing, withdrawn, spent, cashIn, cashOut, swaps, swapHint: swapHint ? { id: swapHint.id, name: swapHint.name, twd: swapHint.twd } : null, rows: spentRows.length, gap, ready };
  };
  E.emergencyMonths = function (ledger, nw, m, debts, today) {
    // 還沒過完的這個月不拿來平均（才過幾天，花費會低估）
    const from = today && today.slice(0, 7) === m && ledger.some(r => r.month < m) ? addMonths(m, -1) : m;
    const months = []; for (let k = 1; k <= 6; k++) months.push(addMonths(from, -k + 1));
    const ess = months.map(x => ledger.filter(r => r.month === x && r.include === 1 && r.type === 'Expense' && r.life === 1 && r.essential === '必要').reduce((a, r) => a + r.amount, 0)).filter(v => v > 0);
    const avg = ess.length ? ess.reduce((a, v) => a + v, 0) / ess.length : 0;
    const debt = debts ? E.debtCashForMonth(debts, m) : 0;
    const n = nw[m] || {}; const v = k => (n[k] != null && n[k] !== '' ? +n[k] : 0);
    const fund = nw[m] ? v('緊急預備金') + v('還款專戶-將來') : null;
    const need = avg + debt;
    return { avgEssential: Math.round(avg), debt: Math.round(debt), need: Math.round(need), fund, reserve: v('緊急預備金'), loanReserve: v('還款專戶-將來'), months: fund != null && need ? fund / need : null, basis: ess.length };
  };
  const ONE_OFF_BILLS = ['OtherIncome', 'Bonus', '獎金', '回饋金', '理財投資', '未知收入（帳不對）'];
  E.regularIncome = (ledger, m) => ledger.filter(r => r.month === m && r.include === 1 && r.type === 'Income' && !ONE_OFF_BILLS.includes(r.bill)).reduce((a, r) => a + r.amount, 0);
  const median = a => { const b = [...a].sort((x, y) => x - y); const n = b.length; return n ? (n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2) : 0; };
  E.projectYear = function (ledger, debts, year, lastActual, opts = {}) {
    const months = Array.from({ length: 12 }, (_, i) => `${year}-${pad(i + 1)}`);
    const actual = months.filter(m => m <= lastActual && ledger.some(r => r.month === m));
    const st = actual.map(m => E.monthStats(ledger, m, debts));
    const look = k => { const out = []; for (let i = 0; i < k; i++) out.push(addMonths(lastActual, -i)); return out; };
    const recent = look(3).map(m => E.regularIncome(ledger, m)).filter(v => v > 0);
    const regInc = opts.monthlyIncome ? +opts.monthlyIncome : (recent.length ? Math.min(...recent) : 0);
    const exp = median(look(6).map(m => E.monthStats(ledger, m, debts).expense).filter(v => v > 0));
    const rest = months.filter(m => m > lastActual);
    const restDebt = rest.reduce((a, m) => a + E.debtCashForMonth(debts, m), 0);
    const bonus = +opts.bonus || 0;
    const act = { income: st.reduce((a, s) => a + s.income, 0), expense: st.reduce((a, s) => a + s.expense, 0), debt: st.reduce((a, s) => a + s.debtCash, 0) };
    const fc = { income: regInc * rest.length + bonus, expense: exp * rest.length, debt: restDebt };
    const income = act.income + fc.income, expense = act.expense + fc.expense, debt = act.debt + fc.debt;
    return { year, actualMonths: actual.length, restMonths: rest.length, regInc, regIncAuto: !opts.monthlyIncome, exp, bonus, act, fc, income, expense, debt, surplus: income - expense - debt, rate: income ? (income - expense - debt) / income : 0 };
  };
  // 近 4 個月的固定／週期性支出。標成「固定」的照細項合計（房租、孝親、保險…），不看描述：
  // 同一筆換了寫法（舊 APP 記「#」、後來記「房租」）會被當成兩項、金額算兩次。其他的看描述，三個月以上金額差不多才算。
  E.recurring = function (ledger, lastActual, debts) {
    const months = [0, 1, 2, 3].map(i => addMonths(lastActual, -i));
    const rows = ledger.filter(r => months.includes(r.month) && r.include === 1 && r.type === 'Expense' && r.life === 1);
    const g = new Map(), named = d => /[a-z0-9\u4e00-\u9fff]/i.test(d);
    for (const r of [...rows].sort((a, b) => b.date.localeCompare(a.date))) {
      const fixed = r.fixed === '固定', desc = txt(r.desc || r.bill), name = normApp(desc).slice(0, 12), k = [r.main, r.sub, fixed ? '固定' : name].join('|');
      const x = g.get(k) || { main: r.main, sub: r.sub, desc: fixed ? r.sub || r.main : desc, fixed: r.fixed, byMonth: {}, account: r.account, names: [] };
      x.byMonth[r.month] = (x.byMonth[r.month] || 0) + r.amount; g.set(k, x);
      if (fixed && named(desc) && desc !== x.desc && !x.names.some(n => normApp(n).slice(0, 12) === name)) x.names.push(desc); // 新的在前面
    }
    const out = [];
    for (const x of g.values()) {
      const vals = Object.values(x.byMonth); const n = vals.length; const avg = vals.reduce((a, v) => a + v, 0) / 4;
      const stable = Math.max(...vals) <= Math.min(...vals) * 1.35;
      if ((x.fixed === '固定' && n >= 2) || (n >= 3 && stable && Math.min(...vals) >= 50)) out.push({ ...x, months: n, avg: Math.round(median(vals)), monthly: Math.round(avg) });
    }
    const loans = (debts || []).map(d => ({ d, s: E.debtStatus(d, lastActual) })).filter(x => x.s.active).map(x => ({ main: '貸款分期', sub: x.d.type, desc: x.d.name, months: 4, avg: Math.round(x.s.payment), monthly: Math.round(x.s.payment), loan: true }))
    return [...out, ...loans].sort((a, b) => b.avg - a.avg);
  };
  // monthly budgets: { name, main?, subs?[], excludeSubs?[], keywords?[], amount }
  // 關鍵字：頓號、逗號、空格、加號都當分隔（「電話 Claude」＝兩個關鍵字）
  E.kwList = v => (Array.isArray(v) ? v : [v]).flatMap(k => txt(k).split(/[,，、;；\s＋+]+/)).filter(Boolean);
  E.budgetMatch = (b, r) => {
    if (r.type !== 'Expense' || r.life !== 1 || r.include !== 1) return false;
    const kw = E.kwList(b.keywords || []).map(k => k.toLowerCase());
    const text = ((r.desc || '') + ' ' + (r.bill || '') + ' ' + (r.sub || '')).toLowerCase();
    const kwHit = kw.length && kw.some(k => text.includes(k));
    if (b.main && r.main !== b.main && !kwHit) return false;
    if ((b.excludeSubs || []).includes(r.sub)) return false;
    if ((b.subs || []).length || kw.length) return (b.subs || []).includes(r.sub) || !!kwHit;
    return true;
  };
  E.budgetStatus = function (ledger, budgets, m) {
    const rows = ledger.filter(r => r.month === m);
    return (budgets || []).filter(b => +b.amount > 0).map(b => {
      const hits = rows.filter(r => E.budgetMatch(b, r));
      const used = hits.reduce((a, r) => a + r.amount, 0);
      return { ...b, used, left: +b.amount - used, ratio: used / +b.amount, count: hits.length };
    });
  };
  // ------------------------------------------------------------ 餐費額度：日常每天上限＋每月加菜額度
  // 同一天外食合計在 daily 以內＝日常；超過的部分＝加菜，從 extra 扣。給伴侶的餐費零用金算日常、不算加菜，也不拿來比單日。
  E.MEAL_EXCLUDE_SUBS = ['食材', '代墊款回收'];
  E.isMealRow = r => r.type === 'Expense' && r.life === 1 && r.include === 1 && r.dup !== 1 && r.main === '餐飲' && !E.MEAL_EXCLUDE_SUBS.includes(r.sub);
  E.isMealAllowance = (r, plan) => !!plan && (r.sub === (plan.allowanceSub || '青穎餐費') || (plan.allowanceKeywords || [plan.allowanceSub || '青穎餐費']).some(k => k && txt(r.desc).includes(k)));
  E.mealPlanStatus = function (ledger, plan, m, today) {
    if (!plan || !(+plan.daily > 0)) return null;
    const daily = +plan.daily, extraCap = +plan.extra || 0;
    const byDay = {}; let allowance = 0;
    for (const r of ledger) {
      if (r.month !== m || !E.isMealRow(r)) continue;
      if (E.isMealAllowance(r, plan)) { allowance += r.amount; continue; }
      byDay[r.date] = (byDay[r.date] || 0) + r.amount;
    }
    let normal = 0, extra = 0;
    for (const v of Object.values(byDay)) { normal += Math.min(v, daily); extra += Math.max(0, v - daily); }
    const dim = new Date(+m.slice(0, 4), +m.slice(5), 0).getDate();
    const elapsed = today && today.slice(0, 7) === m ? +today.slice(8, 10) : dim;
    return { daily, extraCap, byDay, normal, extra, allowance, extraLeft: extraCap - extra, dim, elapsed, normalCap: daily * dim,
      today: today && today.slice(0, 7) === m ? (byDay[today] || 0) : null, overDays: Object.values(byDay).filter(v => v > daily).length };
  };
  // 記帳前試算：這筆記下去，當天會到多少、加菜多用多少
  E.mealPlanProbe = function (st, plan, row) {
    if (!st || !E.isMealRow(row)) return null;
    if (E.isMealAllowance(row, plan)) return { allowance: true };
    const before = st.byDay[row.date] || 0, after = before + row.amount;
    const add = Math.max(0, after - st.daily) - Math.max(0, before - st.daily);
    return { before, after, add, extraLeft: st.extraLeft - add };
  };

  // ------------------------------------------------------------ 單月覆寫：config.main.monthOverrides = { 'YYYY-MM': { mealPlan:{daily?, extra?}, budgets:{名稱: 金額}, goal? } }
  // 只覆寫金額；預算的分類規則、固定支出清單都用預設。回傳這個月實際要用的設定。
  E.monthConfig = function (cfg, m) {
    const o = cfg && cfg.monthOverrides && cfg.monthOverrides[m];
    if (!o) return cfg;
    const out = { ...cfg, _override: o };
    if (o.mealPlan && cfg.mealPlan) { out.mealPlan = { ...cfg.mealPlan }; for (const k of ['daily', 'extra']) if (o.mealPlan[k] != null) out.mealPlan[k] = +o.mealPlan[k]; }
    if (o.budgets) out.budgets = (cfg.budgets || []).map(b => o.budgets[b.name] != null ? { ...b, amount: +o.budgets[b.name], base: b.amount } : b);
    if (o.goal != null && cfg.monthPlan) out.monthPlan = { ...cfg.monthPlan, goal: +o.goal };
    return out;
  };
  // 和預設不同的項目（給畫面顯示「本月有調整」）
  E.monthOverrideDiff = function (cfg, m) {
    const o = cfg && cfg.monthOverrides && cfg.monthOverrides[m]; if (!o) return [];
    const d = [];
    const mp = cfg.mealPlan || {};
    if (o.mealPlan) for (const [k, l] of [['daily', '日常每天'], ['extra', '加菜']]) if (o.mealPlan[k] != null && +o.mealPlan[k] !== +mp[k]) d.push({ name: l, from: mp[k], to: +o.mealPlan[k] });
    for (const b of cfg.budgets || []) if (o.budgets && o.budgets[b.name] != null && +o.budgets[b.name] !== +b.amount) d.push({ name: b.name, from: b.amount, to: +o.budgets[b.name] });
    if (o.goal != null && cfg.monthPlan && +o.goal !== +cfg.monthPlan.goal) d.push({ name: '存錢目標', from: cfg.monthPlan.goal, to: +o.goal });
    return d;
  };

  // ------------------------------------------------------------ 信用卡分期（config.main.cardInstallments）
  // 消費當月已全額算進花費；第 k 期在消費月份後第 k 個月的帳單扣（玉山帳單隔月 7 號出）。利息平均分到每期。
  E.cardInstSchedule = function (x) {
    const n = Math.max(1, +x.n || 1), amt = +x.amount || 0, int = +x.interest || 0, m0 = String(x.date || '').slice(0, 7);
    const base = Math.floor(amt / n), ib = Math.floor(int / n);
    return Array.from({ length: n }, (_, i) => ({ k: i + 1, month: m0 ? addMonths(m0, (+x.firstOffset || 1) + i) : null,
      principal: i === n - 1 ? amt - base * (n - 1) : base, interest: i === n - 1 ? int - ib * (n - 1) : ib }))
      .map(p => ({ ...p, total: p.principal + p.interest }));
  };
  E.cardInstStatus = function (x, m) {
    const sch = E.cardInstSchedule(x); const paid = sch.filter(p => p.month && p.month < m).length;
    const now = sch.find(p => p.month === m) || null;
    const remaining = sch.filter(p => p.month && p.month >= m);
    return { schedule: sch, paid, now, remainingN: remaining.length, balance: remaining.reduce((a, p) => a + p.principal, 0),
      end: sch[sch.length - 1].month, perPeriod: sch[0].total, active: remaining.length > 0, status: remaining.length ? '進行中' : '已結清' };
  };
  E.cardInstForMonth = (list, m) => (list || []).map(x => ({ x, p: E.cardInstSchedule(x).find(p => p.month === m) })).filter(o => o.p);

  // ------------------------------------------------------------ 本月還能花：收入 − 固定支出 − 存錢目標 − 已花的變動支出
  // monthPlan: { goal, salary, partner, fixed:[{name, amount, main?, subs?, keywords?, debt?}], payrollSubs?, payrollKeywords? }
  // 收入只算薪資（每月第一筆薪資入帳，沒有就用預估）＋家庭資金轉入（月中取實際與預估較大者，月底後用實際）。獎金、分紅、其他收入都不算。
  // 薪資是實領，所以薪資直接扣掉的（勞健保、福利金、公司預扣的餐費）不再算支出。旅行花費另外算，不扣。
  E.spendPlan = function (ledger, cfg, m, today) {
    const p = cfg && cfg.monthPlan; if (!p) return null;
    const dim = new Date(+m.slice(0, 4), +m.slice(5), 0).getDate();
    const cur = !!today && today.slice(0, 7) === m, past = !today || today.slice(0, 7) > m;
    const day = cur ? +today.slice(8, 10) : past ? dim : 0;
    const rows = ledger.filter(r => r.month === m && r.include === 1 && r.dup !== 1);
    const inc = rows.filter(r => r.type === 'Income');
    const sal = inc.filter(r => r.bill === 'SalaryIncome' && r.src === 'BANK').sort((a, b) => a.date.localeCompare(b.date));
    const salaryEst = +p.salary || 0, partnerEst = +p.partner || 0;
    const salary = sal.length ? { amount: sal[0].amount, actual: true, date: sal[0].date } : { amount: salaryEst, actual: false };
    const pRows = inc.filter(r => r.bill === 'PartnerContribution');
    const pAct = pRows.reduce((a, r) => a + r.amount, 0);
    const partner = past && pRows.length ? { amount: pAct, actual: true, got: pAct } : { amount: Math.max(pAct, partnerEst), actual: pAct >= partnerEst && pAct > 0, got: pAct };
    const otherIncome = inc.filter(r => !(r.bill === 'SalaryIncome' && r.src === 'BANK' && r === sal[0]) && r.bill !== 'PartnerContribution' && r.src !== 'PAYROLL' && !r.trip);
    const payAcc = cfg.payrollAccounts || [];
    const paySubs = p.payrollSubs || ['勞健保'], payKw = p.payrollKeywords || ['福利金'];
    const isPayroll = r => payAcc.includes(r.account) || paySubs.includes(r.sub) || payKw.some(k => k && txt(r.desc).includes(k));
    const exp = rows.filter(r => r.type === 'Expense' && r.life === 1);
    const trip = exp.filter(r => r.trip), payroll = exp.filter(r => !r.trip && isPayroll(r));
    const items = (p.fixed || []).map(x => {
      let amount = +x.amount || 0, active = true;
      if (x.debt) { const d = (cfg.debts || []).find(d => d.name === x.debt); const st = d ? E.debtStatus(d, m) : null; active = !!(st && st.active); amount = active ? Math.round(st.payment) : 0; }
      return { ...x, expected: amount, active, actual: 0, rows: [] };
    }).filter(x => x.active);
    const variable = [];
    for (const r of exp) {
      if (r.trip || isPayroll(r)) continue;
      const it = items.find(x => (x.main || (x.subs || []).length || (x.keywords || []).length) && E.budgetMatch(x, r));
      if (it) { it.actual += r.amount; it.rows.push(r); } else variable.push(r);
    }
    for (const x of items) x.counted = Math.max(x.expected, x.actual);
    const income = salary.amount + partner.amount;
    const fixed = items.reduce((a, x) => a + x.counted, 0);
    const goal = +p.goal || 0;
    const pool = income - fixed - goal;
    const spent = variable.reduce((a, r) => a + r.amount, 0);
    const left = pool - spent;
    const daysLeft = cur ? dim - day + 1 : 0;
    const todaySpent = cur ? variable.filter(r => r.date === today).reduce((a, r) => a + r.amount, 0) : 0;
    const sum = a => a.reduce((s, r) => s + r.amount, 0);
    const budgets = (cfg.budgets || []).filter(b => +b.amount > 0).reduce((a, b) => a + +b.amount, 0);
    return { month: m, dim, day, cur, past, goal, salary, partner, salaryEst, partnerEst, income, items, fixed, pool, spent, left,
      daysLeft, perDay: daysLeft ? left / daysLeft : null, perDayStart: pool / dim, todaySpent, pace: pool * day / dim,
      // 用「昨天為止」的花費算每天還能花，今天花的不會讓今天的額度跟著變
      perDayToday: daysLeft ? (left + todaySpent) / daysLeft : null,
      saved: goal + left, variable, budgets, cardInst: E.cardInstForMonth(cfg.cardInstallments, m),
      excluded: { trip: sum(trip), tripN: trip.length, payroll: sum(payroll), payrollN: payroll.length, otherIncome: sum(otherIncome), otherIncomeRows: otherIncome } };
  };

  // ------------------------------------------------------------ 這個月還沒記到的固定支出
  // 看前 6 個月同一項通常幾號付：快到了（或過了）還沒有紀錄才列出來。貸款分期自動扣款，不列。
  E.fixedPending = function (ledger, cfg, m, today) {
    const p = E.spendPlan(ledger, cfg, m, today); if (!p || !p.cur) return [];
    const since = addMonths(m, -6), out = [];
    for (const x of p.items) {
      if (x.debt || x.actual > 0 || !(x.expected > 0) || !(x.main || (x.subs || []).length || (x.keywords || []).length)) continue;
      const past = ledger.filter(r => r.month >= since && r.month < m && !r.trip && E.budgetMatch(x, r)).sort((a, b) => a.date.localeCompare(b.date));
      const last = past[past.length - 1] || null, day = past.length ? median(past.map(r => +r.date.slice(8))) : null;
      // 一項裡面可能有好幾筆（保險＝兩張保單、訂閱＝好幾個），列出近三個月各自最後一次的樣子
      const seen = new Set(), recent = past.slice().reverse().filter(r => { const k = normApp(r.desc || r.bill || ''); if (r.month < addMonths(m, -3) || seen.has(k)) return false; seen.add(k); return true; });
      if (day != null ? p.day < day - 2 : p.day < 20) continue;
      out.push({ name: x.name, main: x.main || null, subs: x.subs || [], expected: x.expected, day: day == null ? null : Math.round(day), last, recent });
    }
    return out;
  };

  // ------------------------------------------------------------ 收過、還過的代墊
  // 同一次記的（同一個時間、同一個人）併成一組，記錯可以整組撤銷。how：現金、轉帳（對到哪天的明細）、互抵
  E.settleHistory = function (res, ovr) {
    const recv = new Map(res.receivables.map(r => [r.key, r])), pay = new Map((res.payables || []).map(p => [p.key, p]));
    const bank = new Map(res.bank.map(b => [b.key, b])), app = new Map([...res.app, ...(res.card || [])].map(a => [a.key, a])), wired = new Map(res.bank.filter(b => b.settledBy).map(b => [b.settledBy, b])), g = new Map();
    const md = d => `${+d.slice(5, 7)}/${+d.slice(8)}`;
    for (const o of ovr) {
      if (o.kind !== 'settle' && o.kind !== 'paysettle') continue;
      const mine = o.kind === 'settle', src = mine ? recv.get(o.recvKey) : pay.get(o.payKey), who = o.who || (src && src.who) || '', tx = txt(o.txKey), amt = +o.amount || 0, k = (o.createdAt || o._id) + '|' + who;
      const x = g.get(k) || { id: k, at: o.createdAt || '', who, ids: [], got: 0, paid: 0, offR: 0, offP: 0, items: [], how: [], trips: [] }; g.set(k, x);
      x.ids.push(o._id); x.items.push({ desc: src ? src.desc || '' : '', amount: amt, mine });
      if (src && src.trip && !x.trips.includes(src.trip)) x.trips.push(src.trip);
      const off = tx.startsWith('offset:'); x[off ? (mine ? 'offR' : 'offP') : mine ? 'got' : 'paid'] += amt;
      const hit = bank.get(tx) || wired.get(tx) || app.get(tx);
      const how = off ? '互抵' : tx.startsWith('cash:') ? '現金' : hit ? `轉帳（${md(hit.date)} 那筆）` : tx.startsWith('bank:') ? '轉帳（等銀行明細）' : '其他紀錄';
      if (!x.how.includes(how)) x.how.push(how);
    }
    const r2 = n => Math.round(n * 100) / 100;
    return [...g.values()].map(({ offR, offP, ...x }) => ({ ...x, got: r2(x.got), paid: r2(x.paid), offset: r2(Math.max(offR, offP)) })).sort((a, b) => b.at.localeCompare(a.at));
  };
  // 傳給對方看的明細。recv：我先付的；pay：對方先付的；[{ date, desc, amount }]。描述裡括號內的備註不帶出去
  E.settleText = function ({ title, recv = [], pay = [] }) {
    const n = v => Math.round(v).toLocaleString('en-US'), sum = l => l.reduce((a, x) => a + x.amount, 0);
    const clean = d => { let s = txt(d), p; do { p = s; s = s.replace(/[（(][^（）()]*[）)]/g, ''); } while (s !== p); s = s.replace(/\s+/g, ' ').trim() || txt(d); return s.length > 30 ? s.slice(0, 29) + '…' : s; };
    const lines = l => l.slice().sort((a, b) => a.date.localeCompare(b.date)).map(x => `${+x.date.slice(5, 7)}/${+x.date.slice(8)} ${clean(x.desc)} ${n(x.amount)}`);
    const out = [title, ''], net = sum(recv) - sum(pay);
    if (recv.length && pay.length) out.push('我先付的：', ...lines(recv), `小計 ${n(sum(recv))}`, '', '你先付的：', ...lines(pay), `小計 ${n(sum(pay))}`, '', Math.abs(net) < 0.5 ? '互抵後剛好兩清' : `互抵後${net > 0 ? '你要給我' : '我要給你'} ${n(Math.abs(net))} 元`);
    else out.push(...lines(recv.length ? recv : pay), '', `${recv.length ? '你要給我' : '我要給你'} ${n(Math.abs(net))} 元`);
    return out.join('\n');
  };

  // ------------------------------------------------------------ 資料健檢：找出不正常的紀錄，畫面上可以一鍵處理
  // 只抓「幾乎一定有問題」的，正常的帳不要一直來煩人
  E.healthCheck = function (config, manual, ovr, res) {
    const out = [], idOf = m => m.id || m._id, money = n => Math.round(n).toLocaleString('en-US');
    for (const m of manual) if (!/^\d{4}-\d{2}-\d{2}$/.test(m.date || '') || typeof m.amount !== 'number') out.push({ kind: 'shell', id: idOf(m), title: '有一筆紀錄是空的', text: `沒有${m.date ? '' : '日期'}${m.date || typeof m.amount === 'number' ? '' : '和'}${typeof m.amount === 'number' ? '' : '金額'}${(m.photos || []).length ? `，只剩 ${m.photos.length} 張照片` : ''}。不影響任何數字，可以刪掉。` });
    // 分期存了兩次：名稱、金額、期數、開始月份都一樣
    const seen = new Map();
    (config.debts || []).forEach((d, i) => { const k = [d.name, d.principal, d.n, d.start, d.type].join('|'); if (seen.has(k)) out.push({ kind: 'debt', index: i, title: `分期「${d.name}」有兩筆一模一樣的`, text: `${money(d.principal || 0)} 元、${d.n || '?'} 期、${d.start || ''} 開始。如果只有一筆是真的，刪掉多的那筆。` }); else seen.set(k, i); });
    // 同一筆帳記了兩次：內容一樣，而且一分鐘內連續存的（同一時間整批匯入的不算）
    const g = new Map();
    for (const m of manual) if (m.date && m.createdAt) { const k = [m.date, m.amount, txt(m.desc), m.account, m.txType, m.main].join('|'); if (!g.has(k)) g.set(k, []); g.get(k).push(m); }
    for (const l of g.values()) { l.sort((a, b) => a.createdAt.localeCompare(b.createdAt)); for (let i = 1; i < l.length; i++) { const gap = Date.parse(l[i].createdAt) - Date.parse(l[i - 1].createdAt); if (gap > 0 && gap < 60000) out.push({ kind: 'double', id: idOf(l[i]), title: `「${l[i].desc || l[i].main || '這筆'}」${money(l[i].amount)} 可能記了兩次`, text: `${l[i].date}，兩筆只隔 ${Math.max(1, Math.round(gap / 1000))} 秒存的。` }); } }
    // 收回的比代墊的多
    for (const r of [...(res.receivables || []), ...(res.payables || [])]) if (r.open < -0.5) out.push({ kind: 'over', key: r.key, title: `「${r.desc || ''}」收付超過了`, text: `多記了 ${money(-r.open)}。到對帳頁「收過、還過的」撤銷多的那次。` });
    // 主分類打錯或已經不存在，圖表會多出一個怪分類
    const mains = new Set([...E.MAIN_CATS, '金融手續費', '現金差額', '收入', '負債', '投資', '轉帳', ...(config.detailMap || []).map(d => d.main)]);
    for (const m of manual) if (m.date && (m.txType || 'Expense') === 'Expense' && m.main && !mains.has(m.main)) out.push({ kind: 'cat', id: idOf(m), title: `「${m.desc || ''}」的分類「${m.main}」不在清單裡`, text: `${m.date}、${money(m.amount)} 元。改一下分類，圖表才不會多出一個怪分類。` });
    return out;
  };

  // ------------------------------------------------------------ 跟以前比
  // 變動支出跟上個月同一天為止比（旅行另外算，不然出國那個月會差很多）
  E.paceVsLast = function (ledger, m, today) {
    const day = +today.slice(8), prev = addMonths(m, -1), pd = Math.min(day, E.util.monthDays(prev));
    const sum = (mm, d) => ledger.reduce((a, r) => a + (r.month === mm && +r.date.slice(8) <= d && r.type === 'Expense' && r.life === 1 && r.include === 1 && r.fixed !== '固定' && !r.trip ? r.amount : 0), 0);
    if (today.slice(0, 7) !== m || !ledger.some(r => r.month === prev && r.type === 'Expense' && r.include === 1)) return null;
    const cur = sum(m, day), last = sum(prev, pd); return { cur, last, diff: cur - last, prev, day: pd };
  };
  // 每個主分類跟前 n 個月平均差多少。那幾個月至少要有兩個月有帳
  E.catShift = function (ledger, m, n = 3) {
    const months = Array.from({ length: n }, (_, i) => addMonths(m, -i - 1)), has = new Set(), cur = {}, avg = {};
    for (const r of ledger) if (r.type === 'Expense' && r.life === 1 && r.include === 1 && r.main) { if (r.month === m) cur[r.main] = (cur[r.main] || 0) + r.amount; else if (months.includes(r.month)) { has.add(r.month); avg[r.main] = (avg[r.main] || 0) + r.amount; } }
    if (has.size < 2) return null;
    const out = {}; for (const k of new Set([...Object.keys(cur), ...Object.keys(avg)])) { const a = (avg[k] || 0) / has.size; out[k] = { cur: cur[k] || 0, avg: Math.round(a), diff: Math.round((cur[k] || 0) - a) }; } return out;
  };

  // ------------------------------------------------------------ 從描述猜分類
  // 拿以前記過的帳比字：完整的詞、兩個字一組、最後一個字（飯、麵、茶…）。越少見的字越有參考價值，越近期的帳分量越重。
  // 只是先幫忙選好，畫面會標「猜的」；把握不夠就不猜。
  const halfWidth = s => txt(s).toLowerCase().replace(/[\uff01-\uff5e]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
  // 旅行類別：機票、河粉這種一看就知道的先用這張表（越上面越優先）；看不出來才去比以前記過的
  const TRIP_WORDS = [
    ['其他', /小費|換匯|換錢|手續費|網卡|e?sim卡?$|esim|wifi|漫遊|保險|旅平險|不便險|簽證|visa|洗衣|寄物|置物|寄放|郵資|郵票/],
    ['藥妝', /藥|防曬|面膜|保養品|化妝|護手霜|香水|牙膏/],
    ['購物', /伴手禮|紀念品|名產|土產|禮物|咖啡豆|咖啡粉|茶葉|果乾|衣服|褲|裙|鞋|包包|帽|奧黛|燈籠|免稅|百貨|商場|市集|市場|超市|玩具|扭蛋|公仔|磁鐵|明信片/],
    ['餐飲', /早餐|早午餐|午餐|晚餐|宵夜|下午茶/],
    ['門票娛樂', /門票|票券|套票|樂園|入場|體驗|按摩|spa|足浴|腳底|泡湯|溫泉|遊船|竹籃船|籃子船|表演|導覽|一日遊|半日遊|博物館|展覽|纜車|酒吧|夜店|ktv|浮潛|潛水|衝浪|課程/],
    ['住宿', /飯店|酒店|旅館|旅店|民宿|住宿|hotel|hostel|airbnb|villa|resort|度假村|agoda|booking|房費|城市稅/],
    ['交通', /機票|航空|高鐵|火車|新幹線|地鐵|捷運|電車|公車|巴士|客運|計程車|taxi|grab|uber|包車|叫車|接送|租車|租機車|摩托車|加油|停車|過路費|渡輪|行李|托運|車票|車資/],
    ['餐飲', /餐|飯|麵|粥|湯|鍋|河粉|米線|pho|banh|三明治|漢堡|披薩|壽司|燒烤|烤肉|海鮮|蝦|蟹|魚|牛排|雞|鴨|咖啡|coffee|cafe|茶|飲料|啤酒|酒|果汁|椰子|水果|冰|甜點|蛋糕|點心|零食|小吃|超商|便利商店|全家|7-?11|circle ?k|^水$|礦泉水/],
  ];
  E.tripCatHint = d => { const s = halfWidth(d).trim(), f = TRIP_WORDS.find(([, re]) => re.test(s)); return f ? f[0] : null; };
  // 從刷卡通知、訂單訊息這類文字抓出金額、店名、日期。只拿來先幫忙填表單，抓不準就留空，不要亂猜
  const PAY_AMT = /(?:NT\$|NTD|TWD|\$|新?[台臺]幣)\s*:?\s*([\d,]+(?:\.\d{1,2})?)|([\d,]+(?:\.\d{1,2})?)\s*元|(?:金額|消費|總計|合計|實付)\s*:?\s*([\d,]+(?:\.\d{1,2})?)(?![\d\/.:月年日-])/gi;
  E.parsePay = function (text, today) {
    const s = txt(text).normalize('NFKC').replace(/\s+/g, ' ').trim(), out = { amount: null, shop: null, date: null, card: /信用卡|刷卡|簽帳|unicard|末四碼|末4碼|卡號/i.test(s) };
    const num = v => { const n = Number(v.replace(/,/g, '')); return n > 0 && n < 1e7 ? n : null; }, hits = []; // [把握, 金額]
    for (const m of s.matchAll(PAY_AMT)) {
      const v = num(m[1] || m[2] || m[3]), pre = s.slice(Math.max(0, m.index - 8), m.index) + (m[3] ? m[0] : '');
      if (v == null || /(?:美金|美元|日[幣圓元]|韓[幣元]|泰銖|越南盾|港[幣元]|人民幣|歐元|英鎊|USD|JPY|KRW|THB|VND|HKD|CNY|EUR|GBP|US|HK)\s*:?\s*$/i.test(s.slice(0, m.index))) continue; // 外幣金額不要當成台幣
      hits.push([(m[3] ? 1 : 2) + (/實付|實際|應付|總計|合計|消費|刷卡|交易金額|扣款/.test(pre) ? 2 : 0) - (/餘額|額度|可用|折扣|折抵|優惠|回饋|運費|點數|紅利/.test(pre) ? 3 : 0), v]);
    }
    const top = Math.max(0, ...hits.map(h => h[0])), best = [...new Set(hits.filter(h => h[0] === top).map(h => h[1]))]; if (best.length === 1 && top > 0) out.amount = best[0];
    const shop = /(?:商店|特店|店家|商家|店名)(?:名稱)?\s*(?::\s*|(?=[「『"]))([^\s,，。;；()\[\]]{2,24})/.exec(s) || /(?:^|[\s,，。;；])(?:特約|消費)?(?:商店|特店|店家|商家|店名)(?:名稱)?\s+([^\s,，。;；()\[\]]{2,24})/.exec(s) || /(?:於|在)\s*([^\s,，。:]{2,20}?)\s*(?:消費|刷卡|付款|交易|支付)/.exec(s);
    const name = shop && shop[1].replace(/^[「『"'“]+|[」』"'”]+$/g, ''); if (name && /[a-z\u4e00-\u9fff]/i.test(name) && !/^\d{1,2}[\/月]|^(?:消費|刷卡|付款|交易|支付)/.test(name)) out.shop = name;
    for (const d of s.matchAll(/(?<!\d)(?:(\d{4})[\/.年-])?(\d{1,2})[\/月-](\d{1,2})日?(?!\d)/g)) {
      if (!(+d[2] >= 1 && +d[2] <= 12 && +d[3] >= 1)) continue;
      const iso = y => `${y}-${pad(+d[2])}-${pad(+d[3])}`, y = d[1] || (iso(today.slice(0, 4)) > today ? today.slice(0, 4) - 1 : today.slice(0, 4)), v = iso(y), back = dayDiff(today, v);
      if (E.util.addDays(v, 0) === v && back >= 0 && back <= 60) { out.date = v; break; }
    }
    const short = !hits.length && s.length <= 30 && (/^([^\d\s]\D{0,20}?)\s*([\d,]+(?:\.\d{1,2})?)$/.exec(s) || /^([\d,]+(?:\.\d{1,2})?)\s*([^\d\s]\D{0,20})$/.exec(s)); // 「午餐 120」這種短句
    if (short) { const k = /^\d/.test(short[1]) ? [short[1], short[2]] : [short[2], short[1]]; if (!/[$¥€£₩%\/#]|餘額|額度|點|回饋|編號|訂單|電話|[A-Z]{3}/.test(k[1])) { out.amount = num(k[0]); if (out.amount) out.shop = k[1].replace(/[\s:=]+$/, ''); } }
    return out;
  };
  // 帳上的描述和發票有沒有同一個店名或品名：連續兩個中文字，或三個以上的英文字母。公司名稱裡的「股份有限公司」不算
  const SHOP_STOP = /股份|有限|分公司|公司|企業|實業|國際|商行|新加坡商|台灣|臺灣|新竹|竹北|門市|營業處/g;
  function shopGrams(s) {
    const out = new Set(); for (const run of halfWidth(s).replace(SHOP_STOP, ' ').match(/[a-z]{3,}|[\u4e00-\u9fff]{2,}/g) || []) { if (/[a-z]/.test(run)) out.add(run); else for (let i = 0; i + 1 < run.length; i++) out.add(run.slice(i, i + 2)); } return out;
  }
  function sameShop(r, x) { const g = shopGrams(`${r.desc || ''} ${r.bill && r.bill !== r.main && r.bill !== r.sub ? r.bill : ''}`); if (!g.size) return false; for (const k of shopGrams([x.store, x.seller, ...(x.items || []).map(i => i.name)].join(' '))) if (g.has(k)) return true; return false; }
  function descFeatures(desc) {
    const f = new Map(), add = (k, w) => f.set(k, Math.max(f.get(k) || 0, w));
    for (const run of halfWidth(desc).match(/[a-z]{2,}|[\u4e00-\u9fff]+/g) || []) {
      if (/[a-z]/.test(run)) { add('w:' + run, 2); continue; }
      if (run.length >= 2) add('t:' + run, 3);
      for (let i = 0; i + 1 < run.length; i++) add('b:' + run.slice(i, i + 2), 1);
      add('l:' + run.slice(-1), 0.6);
    }
    return f;
  }
  // rows：[{desc, date, main, sub}]，先整理成索引，打字時才不會卡
  E.catModel = function (rows) {
    const list = [], idx = new Map(), exact = new Map();
    for (const r of rows) {
      const d = halfWidth(r.desc).trim(); if (!d || !r.main) continue;
      const i = list.push({ main: r.main, sub: r.sub || '', day: Date.parse(r.date) / 864e5 }) - 1;
      if (!exact.has(d)) exact.set(d, []); exact.get(d).push(i);
      for (const k of descFeatures(d).keys()) { if (!idx.has(k)) idx.set(k, []); idx.get(k).push(i); }
    }
    return { list, idx, exact };
  };
  // 回傳 {main, sub（不確定就 null）, conf} 或 null
  E.guessCat = function (model, desc, today) {
    const d = halfWidth(desc).trim(); if (!d || !model || !model.list.length) return null;
    const N = model.list.length, score = new Map();
    for (const [k, w] of descFeatures(d)) { const hit = model.idx.get(k); if (hit) { const v = w * Math.log(1 + N / hit.length); for (const i of hit) score.set(i, (score.get(i) || 0) + v); } }
    for (const i of model.exact.get(d) || []) score.set(i, 60); // 一模一樣的描述最準
    const now = Date.parse(today) / 864e5, mains = new Map(), subs = new Map(); let total = 0;
    for (const [i, raw] of score) {
      const r = model.list[i], v = raw * raw * Math.pow(0.5, Math.max(0, now - r.day) / 120);
      mains.set(r.main, (mains.get(r.main) || 0) + v); const s = r.main + '|' + r.sub; subs.set(s, (subs.get(s) || 0) + v); total += v;
    }
    const top = m => [...m].sort((a, b) => b[1] - a[1])[0];
    const best = top(mains); if (!best || best[1] / total < 0.65) return null;
    const s = top(new Map([...subs].filter(([k]) => k.startsWith(best[0] + '|'))));
    return { main: best[0], sub: s[1] / best[1] >= 0.6 ? s[0].slice(best[0].length + 1) || null : null, conf: best[1] / total };
  };

  // ------------------------------------------------------------ 可能記錯的紀錄（同日同金額同描述、金額跟平常差很多、沒有描述）
  E.auditMonth = function (ledger, m, ovr) {
    const okKeys = new Set((ovr || []).filter(o => o.kind === 'auditok').map(o => o.key));
    const amt = r => r.gross ?? r.amount;
    const all = ledger.filter(r => r.include === 1 && r.type === 'Expense' && ['APP', 'MANUAL'].includes(r.src));
    const rows = all.filter(r => r.month === m && !okKeys.has(r.key));
    const out = [];
    const g = new Map();
    for (const r of rows) { const k = [r.date, amt(r), txt(r.desc).trim()].join('|'); if (!g.has(k)) g.set(k, []); g.get(k).push(r); }
    for (const list of g.values()) if (list.length > 1 && amt(list[0]) > 0) list.slice(1).forEach(r => out.push({ key: r.key, kind: 'dup', note: `同一天有 ${list.length} 筆一樣的（${amt(r)}）` }));
    const hist = new Map();
    for (const r of all) { const d = txt(r.desc).trim(); if (!d) continue; if (!hist.has(d)) hist.set(d, []); hist.get(d).push(amt(r)); }
    for (const r of rows) {
      const v = (hist.get(txt(r.desc).trim()) || []).filter(x => x > 0).sort((a, b) => a - b);
      if (v.length < 4) continue;
      const med = v[Math.floor(v.length / 2)], a = amt(r);
      if (a > 0 && (a >= med * 5 || a * 5 <= med)) out.push({ key: r.key, kind: 'outlier', note: `平常大約 ${med}，這筆 ${a}，是不是多打或少打一個 0？` });
    }
    for (const r of rows) if (r.src === 'MANUAL' && !txt(r.desc).trim() && amt(r) >= 1000) out.push({ key: r.key, kind: 'nodesc', note: '金額不小但沒有描述，之後回頭看會不知道是什麼' });
    return out;
  };

  // ------------------------------------------------------------ 金額欄的四則運算：1200+800、6400/4、3×250、(500+300)*2；不用 eval
  E.calcAmount = function (input) {
    const src = txt(input).replace(/[,，\s]/g, '').replace(/[×xX＊]/g, '*').replace(/[÷／]/g, '/').replace(/[＋]/g, '+').replace(/[－−–]/g, '-').replace(/[（]/g, '(').replace(/[）]/g, ')').replace(/[＝=]+$/, '');
    if (!src) return null;
    if (/^-?\d+(\.\d+)?$/.test(src)) return +src;
    if (!/^[\d.+\-*/()]+$/.test(src)) return NaN;
    let i = 0;
    const peek = () => src[i];
    const num = () => { const m = src.slice(i).match(/^\d+(\.\d+)?|^\.\d+/); if (!m) throw 0; i += m[0].length; return +m[0]; };
    const factor = () => { if (peek() === '-') { i++; return -factor(); } if (peek() === '+') { i++; return factor(); } if (peek() === '(') { i++; const v = expr(); if (peek() !== ')') throw 0; i++; return v; } return num(); };
    const term = () => { let v = factor(); while (peek() === '*' || peek() === '/') { const op = src[i++]; const r = factor(); v = op === '*' ? v * r : v / r; } return v; };
    const expr = () => { let v = term(); while (peek() === '+' || peek() === '-') { const op = src[i++]; const r = term(); v = op === '+' ? v + r : v - r; } return v; };
    try { const v = expr(); if (i !== src.length || !isFinite(v)) return NaN; return Math.round(v * 100) / 100; } catch (e) { return NaN; }
  };
  E.isFormula = v => /[+\-*/×÷()（）＋－]/.test(txt(v).replace(/^-/, ''));

  // ------------------------------------------------------------ 旅行：外幣記帳的彙總
  // 幣別符號；外幣金額可以用這些記號標示（越南盾常寫 ₫、đ 或 VND）
  E.CUR_SYM = { JPY: '¥', USD: 'US$', KRW: '₩', EUR: '€', VND: '₫' };
  E.curSym = c => E.CUR_SYM[c] || c || '';
  E.FX_MARK = /[¥￥円₫đ]|VND/i;
  E.FX_MARK_G = /[¥￥円₫đ]|VND/gi;
  E.CUR_NAME = { JPY: '日幣', VND: '越南盾', USD: '美金', KRW: '韓元', EUR: '歐元' };
  // 沒有小數的幣別：收據常用「點」當千分位（越南 450.000₫＝45 萬），這些幣別的 450.000 要當 450000
  E.ZERO_DEC = ['JPY', 'VND', 'KRW'];
  E.thousandDots = v => String(v ?? '').replace(/\d+(?:\.\d+)+/g, t => /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t);
  // 外幣金額字串 → 數字（拿掉幣別記號；沒有小數的幣別把點當千分位）
  E.fxAmount = (v, cur) => { const raw = String(v ?? '').replace(E.FX_MARK_G, ''); return E.calcAmount(E.ZERO_DEC.includes(cur) || E.FX_MARK.test(String(v ?? '')) ? E.thousandDots(raw) : raw); };
  E.TRIP_CATS = ['餐飲', '交通', '住宿', '購物', '藥妝', '門票娛樂', '其他'];
  E.tripActive = (trip, date) => !!(trip && trip.on && date && date >= trip.start && date <= trip.end);
  // 多趟旅行：config.main.trips（舊資料只有 config.main.trip 也能讀）
  E.tripList = cfg => { const l = cfg && Array.isArray(cfg.trips) && cfg.trips.length ? cfg.trips : cfg && cfg.trip ? [cfg.trip] : []; return [...l].filter(Boolean).sort((a, b) => String(a.start).localeCompare(String(b.start))); };
  E.tripById = (cfg, id) => E.tripList(cfg).find(t => t.id === id) || null;
  E.tripForDate = (cfg, date) => E.tripList(cfg).filter(t => E.tripActive(t, date)).pop() || null;
  // 出發前 120 天內買的可以算進這趟（例如機票、住宿）：取最近一趟還沒出發的
  // 更早買的（一年內）：描述看得出是機票、訂房這類，或寫了地名才問
  const TRIP_PRE = /機票|航空|訂房|住宿|飯店|酒店|民宿|旅館|hotel|airbnb|agoda|booking|trip\.com|klook|kkday|簽證|旅平險|旅遊險|不便險|自由行|行程/i;
  E.tripSoonFor = (cfg, date, desc) => E.tripList(cfg).find(t => t.on && date < t.start && (date >= addDays(t.start, -120) || (date >= addDays(t.start, -365) && !!desc && (TRIP_PRE.test(desc) || (!!t.name && txt(desc).includes(t.name)))))) || null;
  // 旅伴：設定寫「我 2、小美 2、阿哲」，數字是那邊有幾個人一起算（一個人就不用寫）。heads＝我這邊幾個人
  E.parseMates = function (text) {
    const out = { heads: 1, mates: [] };
    for (const p of txt(text).split(/[、,，;；\/\n]+/)) {
      const m = /^(.*?)(?:\s*[x×*＊]?\s*(\d{1,2})\s*(?:個?人)?)?$/i.exec(p.trim()), who = E.whoName(m[1]), n = Math.max(1, +m[2] || 1); if (!who) continue;
      if (/^我(們|這邊)?$/.test(who)) { out.heads = n; continue; }
      const had = out.mates.find(x => x.who === who); if (had) had.n = n; else out.mates.push({ who, n });
    }
    return out;
  };
  E.tripMates = t => (t && Array.isArray(t.mates) ? t.mates : []).filter(x => x && E.whoName(x.who)).map(x => ({ who: E.whoName(x.who), n: Math.max(1, +x.n || 1) }));
  E.matesText = t => { const l = E.tripMates(t), h = +(t && t.heads) || 1, one = (w, n) => w + (n > 1 ? ' ' + n : ''); return l.length ? [one('我', h), ...l.map(x => one(x.who, x.n))].join('、') : ''; };
  E.tripSize = t => (+(t && t.heads) || 1) + E.tripMates(t).reduce((a, x) => a + x.n, 0);
  // 照人數分：me＝我這邊幾個人，mates＝[{who, n}]。先都捨去小數，剩下的零頭從差最多的人開始各補 1，加起來一定等於總額
  E.headSplit = function (total, me, mates) {
    const list = [...(me > 0 ? [{ n: +me }] : []), ...(mates || []).filter(x => x.n > 0)], heads = list.reduce((a, x) => a + x.n, 0); if (!(heads > 0)) return null;
    const raw = list.map(x => total * x.n / heads), amt = raw.map(Math.floor); let left = Math.round((total - amt.reduce((a, v) => a + v, 0)) * 100) / 100;
    for (const i of raw.map((v, i) => i).sort((a, b) => (raw[b] - amt[b]) - (raw[a] - amt[a]) || a - b)) { if (left < 1) break; amt[i]++; left--; }
    amt[0] = Math.round((amt[0] + left) * 100) / 100; const mine = me > 0 ? amt.shift() : 0; if (me > 0) list.shift();
    return { heads, mine, people: list.map((x, i) => ({ who: x.who, amt: amt[i] })), each: total / heads };
  };
  // 匯率：可以打「1 外幣＝幾台幣」，也可以反過來打「1 台幣＝幾外幣」（越南盾 815、日幣 4.9 比較好記），或換錢的「台幣÷外幣」。ok＝在合理範圍
  const RATE_OK = { VND: [0.0005, 0.005], KRW: [0.01, 0.05], JPY: [0.1, 0.5], USD: [20, 50], EUR: [20, 60] };
  E.tripRate = function (text, cur) {
    if (cur === 'TWD') return { rate: 1, ok: true };
    const m = /^(\d*\.?\d+)(?:[\/÷](\d*\.?\d+))?$/.exec(txt(text).normalize('NFKC').replace(/[,\s]/g, '')), v = m ? (m[2] ? m[1] / m[2] : +m[1]) : 0; if (!(v > 0) || !isFinite(v)) return null;
    const [lo, hi] = RATE_OK[cur] || [0, Infinity], fits = x => x >= lo && x <= hi, flip = !fits(v) && fits(1 / v), r = flip ? 1 / v : v;
    return { rate: +r.toPrecision(6), ok: fits(r), flip };
  };
  E.tripDays = t => t && t.start && t.end ? Math.round((Date.parse(t.end) - Date.parse(t.start)) / 864e5) + 1 : null;
  // 首頁要不要顯示：還沒出發、旅行中、或回國後還有錢沒收齊
  E.tripOnHome = (t, today, openOwed) => !!t && ((t.on && today <= t.end) || openOwed > 0.5);
  E.tripSummary = function (ledger, trip) {
    if (!trip) return null;
    const inTrip = r => r.include === 1 && r.type === 'Expense' && (r.trip === trip.id ||
      (r.src === 'CARD' && String(r.key).startsWith('FEE|') && /國外|海外/.test((r.sub || '') + (r.desc || '')) && r.date >= trip.start && r.date <= addDays(trip.end, 3)));
    const rows = ledger.filter(inTrip);
    const by = {}, byAcct = {}; let mine = 0, gross = 0, fxAmt = 0, cashFx = 0;
    for (const r of rows) {
      const cat = r.tripCat || (String(r.key).startsWith('FEE|') ? '手續費' : '其他');
      by[cat] = (by[cat] || 0) + r.amount; mine += r.amount; gross += (r.gross ?? r.amount);
      byAcct[r.account || '—'] = (byAcct[r.account || '—'] || 0) + (r.gross ?? r.amount);
      if (r.fx) { fxAmt += +r.fx.amt || 0; if (trip.cashAccount && r.account === trip.cashAccount && !r.paidBy) cashFx += +r.fx.amt || 0; }
    }
    // 退稅／退款：算進這趟旅行的收入，從花費扣掉；進外幣現金的加回現金
    const refunds = ledger.filter(r => r.include === 1 && r.type === 'Income' && r.trip === trip.id);
    let refund = 0;
    for (const r of refunds) {
      refund += r.amount; mine -= r.amount; gross -= (r.gross ?? r.amount);
      by['退稅／退款'] = (by['退稅／退款'] || 0) - r.amount;
      if (r.fx && trip.cashAccount && r.account === trip.cashAccount) cashFx -= +r.fx.amt || 0;
    }
    const borrowedFx = E.tripBorrow(trip).filter(l => l.cur === trip.cur).reduce((a, l) => a + l.amt, 0);
    return { rows: rows.concat(refunds), mine, gross, others: gross - mine, by, byAcct, fxAmt, cashFx, refund, borrowedFx, count: rows.length + refunds.length };
  };
  // 旅途中跟旅伴借的現金：trip.borrow = [{who, amt（外幣）, cur?, date?, twd?}]
  // 舊資料的 trip.loans 不讀（日本行已經手動結清過，讀進來會變成新的欠款）
  E.tripBorrow = function (trip) {
    if (!trip || !Array.isArray(trip.borrow)) return [];
    const rate = +trip.rate || 0;
    return trip.borrow.map(l => {
      const who = E.whoName(l && l.who || ''), amt = +(l && l.amt);
      if (!who || !(amt > 0)) return null;
      const cur = l.cur || trip.cur || 'TWD', r = cur === 'TWD' ? 1 : +l.rate || rate;
      return { who, amt, cur, rate: r, date: l.date || null, twd: l.twd != null && +l.twd > 0 ? Math.round(+l.twd) : Math.round(amt * r) };
    }).filter(Boolean);
  };
  // 「A ¥10000；B 5,000」→ [{who:'A', amt:10000}, …]（金額是這趟的外幣）
  E.parseBorrow = function (text, cur) {
    const out = [], bad = [];
    for (const part of String(text || '').split(/[；;\n]+/)) {
      const p = part.trim(); if (!p) continue;
      const m = p.match(/^(.*?)\s*(?:NT\$|¥|￥|₫|\$)?\s*(\d[\d,.]*)\s*(?:円|元|đ|VND|JPY)?\s*$/i);
      const who = m && E.whoName(m[1]);
      const amt = m ? E.fxAmount(m[2], cur) : null; // 日幣、越南盾沒有小數：1.000.000 也當一百萬
      if (!who || !(amt > 0)) { bad.push(p); continue; }
      out.push({ who, amt });
    }
    return { list: out, bad };
  };
  // 一趟旅行跟每個旅伴的淨額：正數＝對方要給我，負數＝我要給對方
  E.tripNet = function (res, trip) {
    if (!trip || !res) return [];
    const m = new Map();
    const g = who => { if (!m.has(who)) m.set(who, { who, owesMe: 0, iOwe: 0, recv: [], pay: [] }); return m.get(who); };
    for (const r of res.receivables || []) {
      if (r.trip !== trip.id) continue;
      for (const p of r.people || []) if (p.open > 0.5) { const x = g(p.who); x.owesMe += p.open; x.recv.push({ key: r.key, date: r.date, desc: r.desc, open: p.open, fx: r.fx }); }
    }
    for (const p of res.payables || []) if (p.trip === trip.id && p.open > 0.5) { const x = g(p.who); x.iOwe += p.open; x.pay.push({ key: p.key, date: p.date, desc: p.desc, open: p.open, fx: p.fx, kind: p.kind }); }
    const r2 = v => Math.round(v * 100) / 100;
    return [...m.values()].map(x => ({ ...x, owesMe: r2(x.owesMe), iOwe: r2(x.iOwe), net: r2(x.owesMe - x.iOwe), offset: r2(Math.min(x.owesMe, x.iOwe)),
      recv: x.recv.sort((a, b) => a.date.localeCompare(b.date)), pay: x.pay.sort((a, b) => a.date.localeCompare(b.date)) }))
      .sort((a, b) => Math.abs(b.net) - Math.abs(a.net) || a.who.localeCompare(b.who));
  };
  // 互抵：雙方都欠的部分，從最早的一筆開始沖。回傳要寫的收回（settle）和付款（paysettle）
  E.offsetPlan = function (n) {
    const amount = n ? Math.min(n.owesMe, n.iOwe) : 0;
    const take = (items, total) => { const out = []; let left = total;
      for (const i of items) { if (left < 0.005) break; const a = Math.round(Math.min(i.open, left) * 100) / 100; if (a > 0) { out.push({ key: i.key, amount: a }); left -= a; } }
      return out; };
    if (!(amount > 0.5)) return { amount: 0, settles: [], pays: [] };
    return { amount: Math.round(amount * 100) / 100, settles: take(n.recv, amount), pays: take(n.pay, amount) };
  };
  // ------------------------------------------------------------ 旅行預算（台幣，只算我負擔的部分，退稅已扣掉）
  // trip.budget：整趟上限；trip.budgetBy：{ 餐飲: 15000, … } 各類別上限（可只設幾個）。
  // 出發前買的（機票、住宿）也算進預算；旅行中依剩下的天數算「每天還能花」。
  E.tripBudget = function (trip, sm, today) {
    const budget = +(trip && trip.budget) || 0;
    const by = trip && trip.budgetBy && typeof trip.budgetBy === 'object' ? trip.budgetBy : {};
    const catKeys = Object.keys(by).filter(k => +by[k] > 0);
    if (!trip || (!budget && !catKeys.length)) return null;
    sm = sm || { rows: [], mine: 0, by: {} };
    const pre = sm.rows.filter(r => r.date < trip.start).reduce((a, r) => a + (r.type === 'Income' ? -r.amount : r.amount), 0);
    const spent = sm.mine, days = E.tripDays(trip) || 1;
    const phase = !today || today < trip.start ? 'before' : today > trip.end ? 'after' : 'during';
    const daysLeft = phase === 'during' ? Math.round((Date.parse(trip.end) - Date.parse(today)) / 864e5) + 1 : phase === 'before' ? days : 0;
    const left = budget ? budget - spent : null;
    // 照進度：出發前花的照算，旅行中的部分平均分到每一天；到今天（含）應該花掉多少
    const elapsed = phase === 'during' ? days - daysLeft + 1 : phase === 'after' ? days : 0;
    const paceSpent = budget ? Math.max(pre, 0) + Math.max(0, budget - Math.max(pre, 0)) * elapsed / days : null;
    const cats = catKeys.map(k => { const cap = +by[k], used = sm.by[k] || 0; return { cat: k, budget: cap, spent: used, left: cap - used, ratio: used / cap }; })
      .sort((a, b) => b.ratio - a.ratio);
    return {
      budget: budget || null, spent, left, ratio: budget ? spent / budget : null, over: budget ? spent > budget : false,
      pre, phase, days, daysLeft, elapsed, perDay: budget && phase !== 'after' && daysLeft ? Math.max(0, left) / daysLeft : null,
      paceSpent, ahead: budget && phase === 'during' ? spent - paceSpent : null, cats,
    };
  };
  // 依品項分帳：items = [[品名, 數量, 單價, 歸屬人?], …]（外幣帳用外幣）。
  // 沒標歸屬人的算我；品項加總跟帳單總額的差（折扣、稅、服務費）按比例分給每個人。
  // 回傳台幣：{mine, people:[{who, amt}], fx:[{who, amt}]（外幣）, itemsTotal, bill, factor}
  E.itemSplit = function (items, bill, grossTwd, rate, me) {
    me = me || '我'; rate = +rate || 1;
    const g = new Map();
    for (const it of items || []) {
      if (!Array.isArray(it)) continue;
      const v = (+it[1] || 0) * (+it[2] || 0), who = E.whoName(it[3] || '') || me;
      if (!v) continue;
      if (v < 0 && who === me) continue; // 沒標人的折扣行：按比例分（下面的 factor）
      g.set(who, (g.get(who) || 0) + v);
    }
    const itemsTotal = [...g.values()].reduce((a, v) => a + v, 0);
    if (!(itemsTotal > 0) || !(+bill > 0)) return null;
    const factor = +bill / itemsTotal;
    const fx = [...g].filter(([w]) => w !== me).map(([who, v]) => ({ who, amt: Math.round(v * factor * 100) / 100 }));
    const people = fx.map(x => ({ who: x.who, amt: Math.round(x.amt * rate) })).filter(x => x.amt > 0);
    const others = people.reduce((a, x) => a + x.amt, 0);
    return { mine: Math.max(0, Math.round((+grossTwd - others) * 100) / 100), people, fx, itemsTotal: Math.round(itemsTotal * 100) / 100, bill: +bill, factor };
  };
  // ------------------------------------------------------------ 代墊對象（每人要收多少）
  E.whoName = s => txt(s).replace(/^(旅伴|代墊|朋友)\s*[：:]\s*/, '').replace(/\s+/g, ' ').trim();
  E.parseWho = function (text, amount, rate) {
    const s = E.whoName(text);
    if (!s) return [];
    const parts = []; let cur = '', depth = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '（' || c === '(') depth++; else if ((c === '）' || c === ')') && depth) depth--;
      const sep = !depth && (/[；;、\/＋+]/.test(c) || (/[,，]/.test(c) && !(/\d/.test(s[i - 1] || '') && /\d/.test(s[i + 1] || ''))));
      if (sep) { parts.push(cur); cur = ''; } else cur += c;
    }
    parts.push(cur);
    const out = parts.map(x => x.replace(/[（(][^)）]*[)）]?/g, '').trim()).filter(x => x && !/^已(收回|結清)$/.test(x)).map(p => {
      if (/\d\s*人/.test(p)) return { who: p, amt: null };
      if (E.FX_MARK.test(p)) p = E.thousandDots(p); // ¥、₫ 都是沒有小數的幣別
      const m = p.match(/^(.*?)\s*(?:NT\$)?\s*(¥|￥|円|₫|VND)?\s*(\d[\d,]*(?:\.\d+)?)\s*(¥|￥|円|₫|đ|VND|元)?/i);
      if (!m) return { who: p, amt: null };
      let v = +m[3].replace(/,/g, '');
      if ((m[2] || E.FX_MARK.test(m[4] || '')) && rate) v = v * rate;
      return { who: m[1].trim() || '（未指名）', amt: Math.round(v) };
    });
    return E.fillWho(out, amount);
  };
  E.fillWho = function (list, amount) {
    const out = list.map(x => ({ who: E.whoName(x.who) || '（未指名）', amt: x.amt == null || x.amt === '' || isNaN(+x.amt) ? null : +x.amt }));
    if (!out.length) return out;
    const given = out.filter(x => x.amt != null).reduce((a, x) => a + x.amt, 0), blanks = out.filter(x => x.amt == null);
    if (blanks.length) { const each = Math.max(0, amount - given) / blanks.length; for (const b of blanks) b.amt = Math.round(each * 100) / 100; }
    else if (out.length === 1) out[0].amt = amount;
    else {
      const diff = Math.round((amount - given) * 100) / 100;
      if (diff > 2) out.push({ who: '（未分配）', amt: diff });
      else if (diff < -2 && given > 0) for (const x of out) x.amt = Math.round(x.amt * amount / given * 100) / 100;
    }
    return out.filter(x => x.amt > 0.004);
  };
  E.recvPeople = function (splits, splitWith, amount, rate, sts) {
    const ppl = Array.isArray(splits) && splits.length ? E.fillWho(splits, amount) : E.parseWho(splitWith, amount, rate);
    if (!ppl.length) ppl.push({ who: '（未指名）', amt: amount });
    const tot = ppl.reduce((a, x) => a + x.amt, 0) || 1;
    for (const p of ppl) p.paid = 0;
    for (const st of sts || []) {
      const who = st.who ? E.whoName(st.who) : null, t = who && ppl.find(p => p.who === who);
      if (t) t.paid += +st.amount || 0;
      else for (const p of ppl) p.paid += (+st.amount || 0) * p.amt / tot;
    }
    for (const p of ppl) { p.paid = Math.round(p.paid * 100) / 100; p.open = Math.round((p.amt - p.paid) * 100) / 100; }
    return ppl;
  };
  // 依人彙總應收：[{who, amt, open, count, items:[{recv, amt, open}]}]
  E.peopleOwe = function (receivables, filter) {
    const m = new Map();
    for (const r of receivables || []) {
      if (filter && !filter(r)) continue;
      for (const p of r.people || []) {
        const g = m.get(p.who) || { who: p.who, amt: 0, open: 0, count: 0, items: [] };
        g.amt += p.amt; g.open += p.open; g.count++; g.items.push({ recv: r, amt: p.amt, open: p.open });
        m.set(p.who, g);
      }
    }
    return [...m.values()].map(g => ({ ...g, amt: Math.round(g.amt), open: Math.round(g.open * 100) / 100 })).sort((a, b) => b.open - a.open);
  };
  E.whoNames = function (receivables) {
    const c = new Map();
    for (const r of receivables || []) for (const p of r.people || []) if (!/^[（已]/.test(p.who) && !/\d\s*人/.test(p.who)) c.set(p.who, (c.get(p.who) || 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]);
  };
  function addDays(d, n) { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
  E.util.addDays = addDays;

  // ------------------------------------------------------------ 電子發票證明聯 QR（財政部規格）
  // 左碼：字軌10 日期7(民國) 隨機碼4 銷售額8(hex) 總計8(hex) 買方統編8 賣方統編8 驗證24，之後 ":自行使用區:本碼品目數:總品目數:編碼:品名:數量:單價…"
  // 右碼：以 "**" 開頭，接續品目。編碼 0=Big5 1=UTF-8 2=Base64(UTF-8)
  const INV_RE = /^([A-Z]{2}\d{8})(\d{7})(\d{4})([0-9a-fA-F]{8})([0-9a-fA-F]{8})(\d{8})(\d{8})/;
  const latin1 = bytes => Array.from(bytes, b => String.fromCharCode(b)).join('');
  E.decodeInvoiceQRs = function (raws, Decoder) {
    Decoder = Decoder || (typeof TextDecoder !== 'undefined' ? TextDecoder : null);
    const asText = r => (r.bytes && r.bytes.length ? latin1(r.bytes) : txt(r.text));
    let enc = null;
    for (const r of raws) { const t = asText(r); if (INV_RE.test(t)) { const f = t.slice(77).split(':'); enc = f[4]; break; } }
    const name = enc === '0' ? 'big5' : 'utf-8';
    return raws.map(r => {
      if (!(r.bytes && r.bytes.length) || !Decoder) return txt(r.text);
      try { return new Decoder(name).decode(new Uint8Array(r.bytes)); } catch (e) { return txt(r.text) || latin1(r.bytes); }
    });
  };
  E.parseInvoiceQR = function (texts) {
    const list = (texts || []).map(t => txt(t).trim()).filter(Boolean);
    const left = list.find(t => INV_RE.test(t));
    if (!left) return null;
    const m = left.match(INV_RE);
    const y = +m[2].slice(0, 3) + 1911, mo = m[2].slice(3, 5), d = m[2].slice(5, 7);
    const date = `${y}-${mo}-${d}`;
    const amount = parseInt(m[5], 16), untaxed = parseInt(m[4], 16);
    if (!(+mo >= 1 && +mo <= 12 && +d >= 1 && +d <= 31) || !(amount >= 0)) return null;
    const f = left.slice(77).split(':');
    const enc = f[4] || '1';
    const fields = f.slice(5);
    const right = list.find(t => t.startsWith('**'));
    if (right) fields.push(...right.slice(2).split(':').filter((x, i) => !(i === 0 && x === '')));
    const dec = v => { if (enc !== '2') return v; try { const bin = (typeof atob === 'function' ? atob(v) : Buffer.from(v, 'base64').toString('latin1')); return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))); } catch (e) { return v; } };
    const items = [];
    for (let i = 0; i < fields.length; i += 3) {
      const nm = (fields[i] || '').trim(); if (!nm || /^\*+$/.test(nm)) continue;
      items.push({ name: dec(nm), qty: +fields[i + 1] || 1, price: +fields[i + 2] || 0 });
    }
    return { inv: m[1], date, random: m[3], amount, untaxed, buyer: m[6] === '00000000' ? null : m[6], seller: m[7], items, itemCount: +f[3] || items.length };
  };
  E.invoiceDesc = function (p) {
    if (!p) return '';
    const names = p.items.map(i => i.name).filter(Boolean);
    if (!names.length) return '';
    return names.length === 1 ? names[0] : `${names[0]} 等 ${Math.max(names.length, p.itemCount || 0)} 項`;
  };

  E.latestInvest = files => files.filter(f => f.kind === 'invest').sort((a, b) => String(b.asOf || b.file).localeCompare(String(a.asOf || a.file)))[0] || null;
  E.cardStatement = (files, m) => files.filter(f => f.kind === 'card' && f.month === m && f.statementTotal != null)[0] || null;

  if (typeof module !== 'undefined' && module.exports) module.exports = E; else root.FinEngine = E;
})(typeof window !== 'undefined' ? window : globalThis);
