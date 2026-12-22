#!/usr/bin/env node
// 跑瀏覽器測試（真的 Chromium、假的 GitHub，不會連到外部）
//   node tests/browser/run.cjs            全部
//   node tests/browser/run.cjs 旅行       只跑名稱或檔名有「旅行」的
//   SHOTS=/tmp node tests/browser/run.cjs        沒過的存截圖
//   APP_ROOT=../舊版 node tests/browser/run.cjs   拿別的版本來跑，看測試抓不抓得到舊的問題
// 第一次要先裝：npm i --no-save playwright && npx playwright install chromium
'use strict';
const fs = require('fs'), path = require('path'), lib = require('./lib.cjs');
for (const f of fs.readdirSync(__dirname).filter(f => f.endsWith('.test.cjs')).sort()) { const n = lib.tests.length; require(path.join(__dirname, f)); for (const x of lib.tests.slice(n)) x.file = f.replace('.test.cjs', ''); }
lib.run(process.argv[2], +process.env.WORKERS || 2).then(code => process.exit(code), e => { console.error(e); process.exit(1); });
