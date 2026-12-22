// 瀏覽器測試的共用工具：真的 Chromium ＋ 假的 GitHub API，不會連到任何外部網站。
//   test('做什麼、應該怎樣', async () => { const t = await start({ manual: […] }); await t.open(); … });
// 每個 test 最後會自動檢查「頁面沒有錯誤」並關掉。寫法參考 entry.test.cjs。
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { AsyncLocalStorage } = require('async_hooks');
const F = require('./fake.cjs');
const ROOT = path.resolve(process.env.APP_ROOT || path.join(__dirname, '../..')), HOST = 'https://app.test', APP = HOST + '/finance-ledger/';
const MIME = { '.js': 'text/javascript', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/json' };
const sha = text => crypto.createHash('sha1').update(text).digest('hex');

const tests = [], scope = new AsyncLocalStorage(); // 幾個測試同時跑時，各自記得自己開了哪些頁面
let browser = null;
const test = (name, fn) => tests.push({ name, fn });

const show = v => (typeof v === 'string' ? `「${v}」` : JSON.stringify(v));
function eq(actual, expected, what = '') { if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`${what ? what + '：' : ''}應該是 ${show(expected)}，實際是 ${show(actual)}`); }
function ok(value, what) { if (!value) throw new Error(what); }

// 假的 GitHub：files 就是資料 repo 的內容。offline＝斷線、latency＝每個請求慢幾毫秒、fail(method, path)＝回傳想要的錯誤
function fakeGitHub(files) {
  const gh = { files: { ...files }, commits: [], offline: false, latency: 0, fail: null, isPrivate: true };
  gh.handle = async route => {
    if (gh.offline) return route.abort();
    if (gh.latency) await new Promise(r => setTimeout(r, gh.latency));
    const q = route.request(), m = new URL(q.url()).pathname.match(/^\/repos\/[^/]+\/[^/]+(?:\/contents\/(.*))?$/), p = m && m[1] ? decodeURIComponent(m[1]) : null, method = q.method();
    if (!m) return route.fulfill({ status: 404, json: {} });
    const bad = gh.fail && gh.fail(method, p); if (bad) return route.fulfill(bad);
    if (!p) return route.fulfill({ json: { private: gh.isPrivate, default_branch: 'main', permissions: { push: true } } });
    if (method === 'PUT') {
      const body = JSON.parse(q.postData());
      if (gh.files[p] != null && body.sha !== sha(gh.files[p])) return route.fulfill({ status: body.sha ? 409 : 422, json: { message: 'sha mismatch' } });
      gh.files[p] = Buffer.from(body.content, 'base64').toString(p.endsWith('.jpg') ? 'latin1' : 'utf8'); gh.commits.push(p);
      return route.fulfill({ json: { content: { sha: sha(gh.files[p]) } } });
    }
    if (method === 'DELETE') { delete gh.files[p]; gh.commits.push('刪除 ' + p); return route.fulfill({ json: {} }); }
    if (p === 'raw') return route.fulfill({ json: Object.keys(gh.files).filter(k => k.startsWith('raw/')).map(k => ({ type: 'file', name: k.slice(4), path: k, sha: sha(gh.files[k]) })) });
    if (gh.files[p] == null) return route.fulfill({ status: 404, json: {} });
    if (/raw$/.test(q.headers().accept || '')) return route.fulfill({ body: Buffer.from(gh.files[p], 'latin1'), contentType: 'image/jpeg' });
    return route.fulfill({ json: { path: p, sha: sha(gh.files[p]), encoding: 'base64', size: gh.files[p].length, content: Buffer.from(gh.files[p], 'utf8').toString('base64') } });
  };
  return gh;
}

// 開一個乾淨的手機畫面。o：{ manual, config, ovr, nw }＝state.json；raw＝五月的明細；files＝資料 repo 的其他檔案；
// now＝現在幾點（null＝用真的時間）；ls＝localStorage；width／dark／touch／latency；sw＝要用真的 service worker（見 offline.test.cjs）
async function start(o = {}) {
  const now = o.now === undefined ? F.NOW : o.now;
  const gh = fakeGitHub({ 'state.json': o.state || F.stateJson(o), ...(o.raw ? { 'raw/2030-05.json': JSON.stringify(o.raw) } : {}), ...(o.files || {}) }); gh.latency = o.latency || 0;
  const touch = o.touch !== false;
  const ctx = await browser.newContext({ viewport: { width: o.width || 390, height: o.height || 844 }, timezoneId: o.tz || 'Asia/Taipei', locale: 'zh-TW', hasTouch: touch, isMobile: touch, colorScheme: o.dark ? 'dark' : 'light', serviceWorkers: o.sw ? 'allow' : 'block' });
  const site = { root: ROOT };
  await ctx.route(HOST + '/**', r => {
    const f = path.join(site.root, new URL(r.request().url()).pathname.replace('/finance-ledger/', '') || 'index.html');
    return fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: MIME[path.extname(f)] || 'text/plain' }) : r.fulfill({ status: 404 });
  });
  await ctx.route('https://api.github.com/**', gh.handle);
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.fulfill({ body: '', contentType: 'text/css' }));
  await ctx.addInitScript(ls => {
    if (!localStorage.getItem('t.init')) { localStorage.setItem('t.init', '1'); localStorage.setItem('fin.gh', JSON.stringify({ token: 'fake', owner: 'o', repo: 'data1' })); for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v); }
    window.toasts = []; // 提示一下就消失，記下來比較好查
    const watch = () => { const r = document.getElementById('toast-root'); if (!r) return setTimeout(watch, 1); new MutationObserver(() => r.textContent && window.toasts.push(r.textContent)).observe(r, { childList: true, subtree: true }); }; watch();
  }, o.ls || {});
  const pg = await ctx.newPage(), errors = []; pg.setDefaultTimeout(12000);
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|status of (40[134]|409|422|5\d\d)/.test(m.text())) errors.push(m.text().slice(0, 200)); });
  if (now) await pg.clock.install({ time: new Date(now) });

  const t = { pg, ctx, gh, errors, site, app: APP };
  // 假時鐘往前走，再留一點真的時間給 IndexedDB 和網路
  t.tick = async (ms = 300) => { if (now) { await pg.clock.runFor(ms); await pg.waitForTimeout(50); } else await pg.waitForTimeout(ms); };
  t.until = async (fn, what = '等太久', tries = 60) => { for (let i = 0; i < tries; i++) { if (await fn()) return true; await t.tick(200); } throw new Error(what); };
  t.sync = () => pg.textContent('#sync').catch(() => '');
  t.synced = async () => { await t.tick(1200); await t.until(async () => /已同步/.test(await t.sync()), '一直沒有同步完：'); await t.tick(200); };
  t.open = async (q = '') => {
    await pg.goto(APP + q); await pg.waitForSelector('#fab, #ghform');
    for (let i = 0; i < 40 && !/已同步|離線|失效|失敗/.test(await t.sync()); i++) await t.tick(150);
    await t.tick(500);
  };
  t.tab = async k => { await pg.click(`#tabs [data-tab="${k}"]`); await t.tick(450); };
  t.month = async m => { await pg.selectOption('#month-select', m); await t.tick(300); };
  t.refresh = async () => { await pg.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await t.tick(1200); }; // 切出去再切回來
  t.state = () => JSON.parse(gh.files['state.json']);
  t.rows = () => Object.values(t.state().manual);
  t.find = desc => t.rows().find(m => m.desc === desc);
  t.ovr = kind => Object.values(t.state().ovr).filter(x => !kind || x.kind === kind);
  t.text = async (sel = '#view') => (await pg.locator(sel).first().textContent()).replace(/\s+/g, ' ').trim();
  t.count = sel => pg.locator(sel).count();
  t.value = sel => pg.inputValue(sel);
  t.toasts = () => pg.evaluate(() => window.toasts.splice(0).join('｜'));
  t.click = async (sel, wait = 300) => { await pg.locator(sel).first().click(); await t.tick(wait); };
  t.fill = async (sel, v, wait = 100) => { await pg.fill(sel, v); await t.tick(wait); };
  t.sure = async sel => { await t.click(sel, 500); await t.click(sel, 300); }; // 「再按一次確認」：連點保護要隔 0.4 秒以上
  t.close = async () => { await t.click('#sheet-root .btn[data-act="closesheet"]', 500); };
  t.undo = async () => { await t.click('.toast [data-act="undo"]', 100); await t.synced(); };
  // 記一筆：打開並填好。cat 可以給 '餐飲' 或 ['餐飲', '飲料']
  t.quick = async ({ amt, desc, cat, acct } = {}) => {
    await t.click('#fab'); await pg.waitForSelector('#q-amt');
    if (amt != null) await t.fill('#q-amt', String(amt)); if (desc != null) await t.fill('#q-desc', desc, 500);
    const [main, sub] = cat ? [].concat(cat) : [];
    if (main) { if (await t.count('#q-cats [data-act="qcatopen"]')) await t.click('#q-cats [data-act="qcatopen"]', 100); await t.click(`#q-cats [data-act="qmain"][data-v="${main}"]`, 100); if (sub) await t.click(`#q-cats [data-act="qsub"][data-v="${sub}"]`, 100); }
    if (acct) await t.click(`#q-cats [data-act="qacct"][data-v="${acct}"]`, 100);
  };
  t.save = async () => { await t.click('[data-act="qsave"]:not([data-again])', 100); if (await t.count('#qform')) throw new Error('沒有存：' + await t.text('#toast-root')); await t.synced(); };
  t.pressed = () => pg.evaluate(() => [...document.querySelectorAll('#q-cats [aria-pressed="true"]')].map(b => b.dataset.v || b.textContent));
  t.end = () => ctx.close();
  scope.getStore().push(t); return t;
}

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const image = (name = 'a.png') => ({ name, mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });

async function run(filter, workers) {
  let chromium; try { ({ chromium } = require('playwright')); } catch (e) { console.error('需要 playwright：npm i --no-save playwright && npx playwright install chromium'); return 1; }
  browser = await chromium.launch({ args: ['--disable-dev-shm-usage'] });
  const list = tests.filter(x => !filter || x.name.includes(filter) || x.file.includes(filter)), queue = [...list], failed = [], t0 = Date.now();
  const one = async x => {
    const mine = []; let err = null;
    try { await scope.run(mine, x.fn); for (const t of mine) if (t.errors.length) throw new Error('頁面有錯誤：' + t.errors[0]); } catch (e) { err = e; }
    if (err && process.env.SHOTS) for (const [i, t] of mine.entries()) await t.pg.screenshot({ path: path.join(process.env.SHOTS, `${x.name.replace(/[^\w\u4e00-\u9fff]+/g, '_').slice(0, 40)}_${i}.png`) }).catch(() => {});
    await Promise.all(mine.map(t => t.end().catch(() => {})));
    if (err) { failed.push(x); console.log(`✗ ${x.file}｜${x.name}\n    ${String(err.message).split('\n').slice(0, 2).join(' ').slice(0, 400)}`); } else console.log(`✓ ${x.file}｜${x.name}`);
  };
  await Promise.all(Array.from({ length: workers }, async () => { while (queue.length) await one(queue.shift()); }));
  await browser.close();
  console.log(`\n${list.length - failed.length}／${list.length} 通過（${Math.round((Date.now() - t0) / 1000)} 秒）`);
  return failed.length || !list.length ? 1 : 0;
}

module.exports = { test, eq, ok, start, run, tests, image, F, ROOT };
