// Hồi quy: menu "Đổi cấu hình công ty…" phải qua authorizeNow, bọc tasks.begin('open-config') bằng try/finally và hiện lỗi.
const assert = require('assert'); const fs = require('fs'); const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
const item = src.match(/label: 'Đổi cấu hình công ty…'[^\n]*/);
assert(item, 'còn mục menu Đổi cấu hình công ty');
assert(/menuOpenConfig\(\)/.test(item[0]), 'menu gọi menuOpenConfig, không gọi importCompanyFile trực tiếp');
assert(!/importCompanyFile\(\)/.test(item[0]), 'menu không gọi trần importCompanyFile()');
const fn = src.match(/async function menuOpenConfig\(\) \{[\s\S]*?\n\}\n/);
assert(fn, 'có hàm menuOpenConfig');
const body = fn[0];
assert(/authorizeNow\('license\.update'\)/.test(body), 'kiểm quyền license.update');
assert(/tasks\.begin\('open-config'\)/.test(body), 'đăng ký tác vụ open-config');
assert(/await importCompanyFile\(\)/.test(body), 'chờ importCompanyFile hoàn tất');
assert(/catch \(error\)[\s\S]*dialog\.showErrorBox/.test(body), 'lỗi hiện qua showErrorBox');
assert(/finally \{\s*end\(\);/.test(body), 'luôn end() trong finally');
// Chạy hành vi thật bằng cách dựng lại hàm với các phụ thuộc giả.
const make = new Function('authorizeNow', 'dialog', 'tasks', 'importCompanyFile', body + '; return menuOpenConfig;');
(async () => {
  const log = [];
  const tasks = { begin: (n) => { log.push('begin:' + n); return () => log.push('end'); } };
  const dialog = { showErrorBox: (t) => log.push('dlg:' + t) };
  await make(async () => ({ ok: true }), dialog, tasks, async () => { throw new Error('boom'); })();
  assert.deepStrictEqual(log, ['begin:open-config', 'dlg:Không đổi được cấu hình công ty', 'end'], 'lỗi: vẫn end, có hộp thoại');
  log.length = 0;
  await make(async () => ({ ok: false, safeMessage: 'x' }), dialog, tasks, async () => { log.push('imp'); })();
  assert.deepStrictEqual(log, ['dlg:Không được phép'], 'bị từ chối: không đăng ký tác vụ, không import');
  log.length = 0;
  await make(async () => ({ ok: true }), dialog, tasks, async () => { log.push('imp'); })();
  assert.deepStrictEqual(log, ['begin:open-config', 'imp', 'end']);
  console.log('PASS: menu Đổi cấu hình công ty — tasks.begin + try/finally + hộp thoại lỗi.');
})().catch((e) => { console.error(e); process.exit(1); });
