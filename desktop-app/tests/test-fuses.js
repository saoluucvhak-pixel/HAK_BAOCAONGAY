// Cờ bảo mật Electron: cấu hình đóng gói tắt RunAsNode/--inspect; kiểm tra đóng gói bắt đúng cấu hình sai.
// Bản kiểm thử QA (Playwright) chỉ được bật --inspect. Chạy: node desktop-app/tests/test-fuses.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  const fuses = pkg.build.electronFuses;
  assert.equal(fuses.runAsNode, false, 'RunAsNode tắt');
  assert.equal(fuses.enableNodeCliInspectArguments, false, '--inspect tắt ở bản phát hành');
  assert.equal(fuses.enableNodeOptionsEnvironmentVariable, false);
  assert.equal(fuses.enableEmbeddedAsarIntegrityValidation, true);
  assert.equal(fuses.onlyLoadAppFromAsar, true);

  const { check } = await import('../scripts/verify-fuses.mjs');
  const good = { 0: 48, 2: 48, 3: 48, 4: 49, 5: 49 };
  assert.deepEqual(check(good), []);
  assert.deepEqual(check({ ...good, 3: 49 }, true), [], 'bản QA được bật --inspect');
  assert.equal(check({ ...good, 3: 49 }).length, 1, 'bản phát hành bật --inspect là lỗi');
  assert.equal(check({ ...good, 0: 49 }, true).length, 1, 'RunAsNode bật là lỗi cả ở bản QA');
  assert.equal(check({ ...good, 2: 49 }).length, 1);
  assert.equal(check({ ...good, 4: 48 }).length, 1);
  assert.equal(check({ ...good, 5: 48 }).length, 1);
  assert.equal(check({}).length, 5, 'thiếu thông tin là lỗi');

  const root = path.join(__dirname, '..', '..');
  const ci = fs.readFileSync(path.join(root, '.github', 'workflows', 'ci.yml'), 'utf8');
  assert(ci.includes('--config.electronFuses.enableNodeCliInspectArguments=true'), 'bản QA trong CI bật --inspect cho Playwright');
  assert(ci.includes('verify-fuses.mjs') && ci.includes('--qa'), 'CI kiểm tra cờ của bản QA');
  const release = fs.readFileSync(path.join(root, '.github', 'workflows', 'release-installer.yml'), 'utf8');
  assert(release.includes('verify-fuses.mjs') && !release.includes('--qa'), 'bản phát hành bị kiểm tra cờ nghiêm ngặt');
  console.log('PASS: cờ bảo mật Electron — cấu hình, kiểm tra đóng gói, nối CI và phát hành.');
})().catch((error) => { console.error(error); process.exit(1); });
