#!/usr/bin/env node
// 改版本號：一次改 index.html（三個 script 的 ?v=）和 sw.js（註解、CACHE、ASSETS 含 jsQR.js?v=），
// 在 CHANGELOG.md 最上面插入空的段落標題，然後跑全部測試與 node --check。
//
//   node scripts/bump.cjs 1.25.0      指定版本
//   node scripts/bump.cjs patch       1.24.0 → 1.24.1（minor → 1.25.0，major → 2.0.0）
//   node scripts/bump.cjs --check     只檢查：每個檔案的版本號一致、CHANGELOG 最上面就是這個版本
//
// 其他選項：--dry-run（只顯示會改什麼，不寫檔、不跑測試）、--no-test（不跑測試）、--date YYYY-MM-DD
// 日期預設是台灣時間的今天。
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const VER = String.raw`\d+\.\d+\.\d+`;

// 每個檔案裡「版本號出現的地方」：一定要找得到 count 個，而且全部同一個版本，才會動手改
const SPOTS = [
  { file: 'index.html', label: 'index.html 的 <script ?v=>', re: new RegExp(String.raw`(<script src="\./(?:engine|store|app)\.js\?v=)(${VER})(">)`, 'g'), count: 3 },
  { file: 'sw.js', label: 'sw.js 第一行註解', re: new RegExp(String.raw`(/\* 家計帳簿 )(${VER})( )`, 'g'), count: 1 },
  { file: 'sw.js', label: 'sw.js 的 CACHE', re: new RegExp(String.raw`(const CACHE = 'finance-ledger-)(${VER})(')`, 'g'), count: 1 },
  { file: 'sw.js', label: 'sw.js 的 ASSETS', re: new RegExp(String.raw`('\./(?:engine|store|app|jsQR)\.js\?v=)(${VER})(')`, 'g'), count: 4 },
];

const parse = v => (/^\d+\.\d+\.\d+$/.test(v) ? v.split('.').map(Number) : null);
const cmp = (a, b) => { const x = parse(a), y = parse(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };

function nextVersion(cur, arg) {
  const [ma, mi, pa] = parse(cur);
  if (arg === 'patch') return `${ma}.${mi}.${pa + 1}`;
  if (arg === 'minor') return `${ma}.${mi + 1}.0`;
  if (arg === 'major') return `${ma + 1}.0.0`;
  if (!parse(arg)) throw new Error(`版本號要寫成 x.y.z 或 patch／minor／major，收到「${arg}」`);
  return arg;
}

// files: { 'index.html': text, 'sw.js': text } → 每處找到的版本號；數量不對或版本不一致就丟錯
function findVersions(files) {
  const found = [], problems = [];
  for (const s of SPOTS) {
    const hits = [...(files[s.file] || '').matchAll(s.re)].map(m => m[2]);
    if (hits.length !== s.count) problems.push(`${s.label}：應該有 ${s.count} 處，找到 ${hits.length} 處`);
    hits.forEach(v => found.push({ label: s.label, v }));
  }
  const vs = [...new Set(found.map(f => f.v))];
  if (vs.length > 1) problems.push('版本號不一致：' + vs.map(v => `${v}（${found.filter(f => f.v === v).map(f => f.label).join('、')}）`).join('；'));
  if (problems.length) throw new Error(problems.join('\n'));
  return vs[0];
}

function replaceVersions(files, to) {
  const out = { ...files };
  for (const s of SPOTS) out[s.file] = out[s.file].replace(s.re, (_, a, _v, b) => a + to + b);
  return out;
}

const topHeading = changelog => (changelog.match(new RegExp(String.raw`^## (${VER}) — (\d{4}-\d{2}-\d{2})`, 'm')) || []).slice(1, 3);

// 最上面那段還有 bump 插入的空項目「- 」（還沒寫內容）
const topSectionEmpty = changelog => {
  const at = changelog.search(/^## /m); if (at < 0) return false;
  const rest = changelog.slice(at).split('\n').slice(1), end = rest.findIndex(l => /^## /.test(l));
  return (end < 0 ? rest : rest.slice(0, end)).some(l => /^-\s*$/.test(l));
};

// 在 CHANGELOG 第一個「## 」段落前面插入新的空段落；已經有這個版本的段落就不動
function addChangelogHeading(changelog, version, date) {
  if (new RegExp(String.raw`^## ${version.replace(/\./g, '\\.')} — `, 'm').test(changelog)) return changelog;
  const heading = `## ${version} — ${date}\n- \n\n`;
  const at = changelog.search(/^## /m);
  if (at < 0) return changelog.replace(/\s*$/, '\n\n') + heading.replace(/\n+$/, '\n');
  return changelog.slice(0, at) + heading + changelog.slice(at);
}

const taipeiToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

function runChecks(root) {
  const node = process.execPath;
  const tests = fs.readdirSync(path.join(root, 'tests')).filter(f => f.endsWith('.test.cjs')).sort().map(f => ['tests/' + f]);
  const cmds = [...tests, ...['engine.js', 'store.js', 'app.js', 'sw.js'].map(f => ['--check', f]), ['-e', "JSON.parse(require('fs').readFileSync('manifest.webmanifest', 'utf8'))"]];
  let ok = true;
  for (const args of cmds) {
    const r = spawnSync(node, args, { cwd: root, encoding: 'utf8' });
    const pass = r.status === 0;
    ok = ok && pass;
    console.log(`${pass ? '✓' : '✗'} ${args[0] === '-e' ? 'manifest.webmanifest 是正確的 JSON' : 'node ' + args.join(' ')}`);
    if (!pass) process.stdout.write((r.stdout || '') + (r.stderr || ''));
  }
  return ok;
}

function main(argv) {
  const opts = { dryRun: false, test: true, check: false, date: null, version: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--no-test') opts.test = false;
    else if (a === '--check') opts.check = true;
    else if (a === '--date') opts.date = argv[++i];
    else if (a === '-h' || a === '--help') { console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(1, 11).map(l => l.replace(/^\/\/ ?/, '')).join('\n')); return 0; }
    else if (!a.startsWith('-') && !opts.version) opts.version = a;
    else throw new Error(`看不懂的參數：${a}`);
  }
  const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const files = { 'index.html': read('index.html'), 'sw.js': read('sw.js') };
  const changelog = read('CHANGELOG.md');
  const cur = findVersions(files);

  if (opts.check) {
    const [top] = topHeading(changelog);
    if (top !== cur) throw new Error(`CHANGELOG 最上面是 ${top || '（沒有段落）'}，程式是 ${cur}`);
    if (topSectionEmpty(changelog)) throw new Error(`CHANGELOG ${cur} 那段還是空的「- 」，請寫上使用者會看到的改變`);
    console.log(`版本號一致：${cur}（CHANGELOG 也是）`);
    return opts.test && !runChecks(ROOT) ? 1 : 0;
  }

  if (!opts.version) throw new Error('要給版本號，例如：node scripts/bump.cjs 1.25.0（或 patch／minor／major）');
  const to = nextVersion(cur, opts.version);
  if (cmp(to, cur) <= 0) throw new Error(`新版本 ${to} 要比現在的 ${cur} 大`);
  const date = opts.date || taipeiToday();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`日期要寫成 YYYY-MM-DD，收到「${date}」`);

  const next = replaceVersions(files, to);
  const nextLog = addChangelogHeading(changelog, to, date);
  console.log(`${cur} → ${to}（${date}）`);
  for (const s of SPOTS) console.log(`  ${s.label}：${s.count} 處`);
  console.log(nextLog === changelog ? `  CHANGELOG.md：已經有 ${to} 的段落，不動` : `  CHANGELOG.md：最上面加「## ${to} — ${date}」`);
  if (opts.dryRun) { console.log('（--dry-run：沒有寫檔）'); return 0; }

  for (const f of Object.keys(next)) if (next[f] !== files[f]) fs.writeFileSync(path.join(ROOT, f), next[f]);
  if (nextLog !== changelog) fs.writeFileSync(path.join(ROOT, 'CHANGELOG.md'), nextLog);
  if (!opts.test) return 0;
  if (!runChecks(ROOT)) { console.log('\n版本號已經改好，但有測試沒過，請修好再開 PR。'); return 1; }
  console.log('\n全部通過。記得把 CHANGELOG.md 最上面那段的「- 」補上使用者會看到的改變。');
  return 0;
}

module.exports = { SPOTS, nextVersion, findVersions, replaceVersions, addChangelogHeading, topHeading, topSectionEmpty, cmp };

if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (e) { console.error('✗ ' + e.message); process.exitCode = 1; }
}
