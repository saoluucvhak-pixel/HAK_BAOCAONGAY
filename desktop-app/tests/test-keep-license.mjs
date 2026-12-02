// `keep-license` (cập nhật không hỏi cấp lại) với nhiều công ty — chạy trên runner Windows CI bằng helper QA: mỗi thư mục giấy phép được kiểm RIÊNG, không dùng một giấy phép
// mặc định thay mặt mọi công ty; công ty hết hạn/hỏng không ép cả bản cài kích hoạt lại; không có giấy phép hợp lệ và danh mục trống/hỏng/mất thì phải kích hoạt.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createPrivateKey } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { packSetup, response } from './ed25519-fixtures.mjs';

if (process.env.GITHUB_ACTIONS !== 'true' || process.platform !== 'win32' || !process.env.HAK_QA_LICENSE_DIR) throw new Error('Chỉ dùng trên runner Windows của CI.');
const root = fileURLToPath(new URL('../', import.meta.url));
const helper = path.join(root, 'build', 'license-bin', 'HAK-License.exe');
const issuer = createPrivateKey(readFileSync(path.join(process.env.HAK_QA_LICENSE_DIR, 'issuer-qa.pem')));
const work = mkdtempSync(path.join(tmpdir(), 'hak-keep-'));
const run = (dir, args) => spawnSync(helper, args, { encoding: 'utf8', timeout: 60000, env: { ...process.env, HAK_WORKSPACE_DIR: dir } });
const company = { TenCty: 'Cong ty keep', DiaChi: 'Dak Lak', PhieuCan: 'https://docs.google.com/spreadsheets/d/e/k-PC/pub?output=csv', DNTT: 'https://docs.google.com/spreadsheets/d/e/k-DN/pub?output=csv' };
let counter = 0;
function dirWithLicense() {
  const dir = path.join(work, 'd' + (++counter));
  mkdirSync(dir, { recursive: true });
  const request = path.join(work, 'req' + counter + '.json');
  assert.equal(run(dir, ['prepare-install-qa', request]).status, 0);
  const { device } = JSON.parse(readFileSync(request, 'utf8'));
  const resp = path.join(work, 'resp' + counter + '.txt'), setup = path.join(work, 'setup' + counter + '.haksetup');
  writeFileSync(resp, response(issuer, device));
  writeFileSync(setup, JSON.stringify(packSetup(issuer, device, company)));
  const accepted = run(dir, ['accept-install-qa', setup, resp]);
  assert.equal(accepted.status, 0, accepted.stderr);
  return dir;
}
const emptyDir = () => { const dir = path.join(work, 'e' + (++counter)); mkdirSync(dir, { recursive: true }); return dir; };
const corrupt = (dir) => writeFileSync(path.join(dir, 'license.haklic'), 'khong-phai-giay-phep');
const registry = (dir, licenseDirs) => writeFileSync(path.join(dir, 'companies.json'), JSON.stringify({ items: licenseDirs.map((d, i) => ({ id: 'c' + i, licenseDir: d, dataDir: d })) }));
const keep = (dir) => run(dir, ['keep-license']).status;

try {
  assert.equal(keep(dirWithLicense()), 0, 'giấy phép mặc định hợp lệ → giữ');
  assert.equal(keep(emptyDir()), 1, 'chưa có gì → phải kích hoạt');
  { const d = dirWithLicense(); corrupt(d); assert.equal(keep(d), 1, 'giấy phép hỏng, không có danh mục → phải kích hoạt'); }
  { // Công ty mặc định hỏng/hết hạn nhưng công ty khác còn hợp lệ: không ép kích hoạt lại cả bản cài.
    const d = dirWithLicense(); const other = dirWithLicense(); corrupt(d); registry(d, [d, other]);
    assert.equal(keep(d), 0, 'công ty khác còn hạn → giữ');
  }
  { // Giấy phép nằm ở thư mục workspace khác đường dẫn mặc định, mặc định không có.
    const d = emptyDir(); const other = dirWithLicense(); registry(d, [other]);
    assert.equal(keep(d), 0, 'license ở workspace khác → giữ');
  }
  { // Mọi giấy phép đều hỏng nhưng danh mục đã có công ty: bản cài đã đăng ký, gia hạn từng công ty trong ứng dụng (không ép kích hoạt bộ cài).
    const d = dirWithLicense(); const other = dirWithLicense(); corrupt(d); corrupt(other); registry(d, [d, other]);
    assert.equal(keep(d), 0, 'đã đăng ký công ty → không ép kích hoạt cả bản cài');
  }
  { const d = dirWithLicense(); writeFileSync(path.join(d, 'companies.json'), '{rac'); assert.equal(keep(d), 0, 'danh mục hỏng nhưng giấy phép mặc định hợp lệ → giữ'); }
  { const d = emptyDir(); writeFileSync(path.join(d, 'companies.json'), '{rac'); assert.equal(keep(d), 1, 'danh mục hỏng + không giấy phép → kích hoạt'); }
  { const d = emptyDir(); registry(d, []); assert.equal(keep(d), 1, 'danh mục rỗng + không giấy phép → kích hoạt'); }
  { const d = dirWithLicense(); rmSync(path.join(d, 'license.haklic')); assert.equal(keep(d), 1, 'mất giấy phép, không có danh mục → kích hoạt'); }
  console.log('PASS: keep-license nhiều công ty — kiểm từng thư mục giấy phép, không dùng một giấy phép mặc định thay mặt, danh mục hỏng/mất/rỗng.');
} finally { rmSync(work, { recursive: true, force: true }); }
