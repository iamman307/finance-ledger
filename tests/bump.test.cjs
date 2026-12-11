// scripts/bump.cjs：改版本號的小腳本。只用假的檔案內容測，不寫任何檔案。
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const B = require('../scripts/bump.cjs');

const html = v => `<head>\n<script src="./engine.js?v=${v}"></script>\n<script src="./store.js?v=${v}"></script>\n<script src="./app.js?v=${v}"></script>\n<script src="./vendor/xlsx.full.min.js?v=0.18.5"></script>\n</head>`;
const sw = (v, q = v) => `/* 家計帳簿 ${v} — app shell cache only. */\nconst CACHE = 'finance-ledger-${v}';\nconst ASSETS = ['./', './index.html', './engine.js?v=${v}', './store.js?v=${v}', './app.js?v=${v}', './icon.svg', './jsQR.js?v=${q}'];\n`;

// --- 下一個版本
assert.strictEqual(B.nextVersion('1.24.0', 'patch'), '1.24.1');
assert.strictEqual(B.nextVersion('1.24.3', 'minor'), '1.25.0');
assert.strictEqual(B.nextVersion('1.24.3', 'major'), '2.0.0');
assert.strictEqual(B.nextVersion('1.24.0', '1.30.2'), '1.30.2');
assert.throws(() => B.nextVersion('1.24.0', 'v1.25'), /x\.y\.z/);
assert.ok(B.cmp('1.10.0', '1.9.9') > 0, '要用數字比，不是字串比');
assert.strictEqual(B.cmp('1.24.0', '1.24.0'), 0);

// --- 找版本號：9 處都要找到、而且一致
assert.strictEqual(B.findVersions({ 'index.html': html('1.24.0'), 'sw.js': sw('1.24.0') }), '1.24.0');
assert.throws(() => B.findVersions({ 'index.html': html('1.24.0'), 'sw.js': sw('1.24.0', '1.23.0') }), /不一致[\s\S]*1\.23\.0（sw\.js 的 ASSETS）/, 'jsQR 忘了改要抓到');
assert.throws(() => B.findVersions({ 'index.html': html('1.24.0').replace(/<script src="\.\/store[^\n]*\n/, ''), 'sw.js': sw('1.24.0') }), /應該有 3 處，找到 2 處/);

// --- 取代：只動自己的版本號，xlsx 的 ?v=0.18.5 和其他內容不動
{
  const out = B.replaceVersions({ 'index.html': html('1.24.0'), 'sw.js': sw('1.24.0') }, '1.25.0');
  assert.strictEqual(out['index.html'], html('1.25.0'));
  assert.ok(out['index.html'].includes('xlsx.full.min.js?v=0.18.5'));
  assert.strictEqual(out['sw.js'], sw('1.25.0'));
  assert.strictEqual(B.findVersions(out), '1.25.0');
}

// --- CHANGELOG：最上面插入空段落；已經有就不重複插
{
  const log = '# Changelog\n\n## 1.24.0 — 2030-01-02\n- 舊的改變。\n';
  const next = B.addChangelogHeading(log, '1.25.0', '2030-01-05');
  assert.strictEqual(next, '# Changelog\n\n## 1.25.0 — 2030-01-05\n- \n\n## 1.24.0 — 2030-01-02\n- 舊的改變。\n');
  assert.strictEqual(B.addChangelogHeading(next, '1.25.0', '2030-01-06'), next, '重跑不會多插一段');
  assert.deepStrictEqual(B.topHeading(next), ['1.25.0', '2030-01-05']);
  assert.strictEqual(B.topSectionEmpty(next), true, '還沒寫內容');
  assert.strictEqual(B.topSectionEmpty(next.replace('- \n', '- 小美可以記越南盾 ₫400.000。\n')), false);
  assert.strictEqual(B.topSectionEmpty(log), false);
  assert.strictEqual(B.addChangelogHeading('# Changelog\n', '0.1.0', '2030-01-01'), '# Changelog\n\n## 0.1.0 — 2030-01-01\n- \n');
}

// --- repo 裡真正的 index.html／sw.js 要認得出來（將來改了檔案格式，這裡會先失敗）
{
  const root = path.resolve(__dirname, '..');
  const files = { 'index.html': fs.readFileSync(path.join(root, 'index.html'), 'utf8'), 'sw.js': fs.readFileSync(path.join(root, 'sw.js'), 'utf8') };
  const cur = B.findVersions(files);
  assert.deepStrictEqual(B.topHeading(fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'))[0], cur, 'CHANGELOG 最上面要是目前的版本');
}

console.log('bump ok');
