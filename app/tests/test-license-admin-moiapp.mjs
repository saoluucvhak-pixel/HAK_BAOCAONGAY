// Issuer chính thức: desktop-app/licensing/HAK-CapPhep-MoiApp.html (người dùng chọn). Chạy bằng Chromium thật, offline.
// Chứng minh: khóa khôi phục từ .hakkey, cấp HAK4→HAKA4 + .haksetup v4 mà bên nhận (cùng giao thức với HAK-License.exe)
// mở được bằng khóa công khai; sai máy / bị sửa bị từ chối; app ngoài danh mục không được ký.
import assert from 'node:assert/strict';
import { createCipheriv, createHash, generateKeyPairSync, pbkdf2Sync, randomBytes, verify } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchChromium } from './browser-launcher.mjs';
import { newRequest, openCompany } from '../../desktop-app/tests/ed25519-fixtures.mjs';

const source = new URL('../../desktop-app/licensing/HAK-CapPhep-MoiApp.html', import.meta.url);
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const jwk = publicKey.export({ format: 'jwk' });
const password = randomBytes(16).toString('hex');
const sheet = (name) => 'https://docs.google.com/spreadsheets/d/e/' + name + '/pub?output=csv';
const salt = randomBytes(16);
const iv = randomBytes(12);
const cipher = createCipheriv('aes-256-gcm', pbkdf2Sync(password, salt, 600000, 32, 'sha256'), iv);
cipher.setAAD(Buffer.from(jwk.x));
const encrypted = Buffer.concat([cipher.update(privateKey.export({ format: 'der', type: 'pkcs8' })), cipher.final(), cipher.getAuthTag()]);
const backup = Buffer.from(JSON.stringify({
  format: 'hak-ed25519-issuer-v1', publicKey: jwk,
  salt: salt.toString('base64url'), iv: iv.toString('base64url'), encrypted: encrypted.toString('base64url')
}));
const company = {
  TenCty: 'Công ty Thử nghiệm', DiaChi: 'Đắk Lắk', MST: '0401447476', SDT: '0255 3 888 888', DiaChiThuMua: 'Krông Pắc',
  MaHS: '4401220090', PhieuCan: sheet('PHIEUCAN'), DNTT: sheet('DNTT')
};

const PROTO = '../../docs/recovery-protocol-draft/hakr1-prototype.mjs';
const { createRequest, verifyGrant, newStore, canonicalize, RecoveryError } = await import(PROTO);
const MACHINE = randomBytes(16).toString('base64url'), INSTALL = randomBytes(16).toString('base64url');
const DATABASE = '11111111-2222-4333-8444-555555555555', RMST = '0401000001';
const SID_HASH = createHash('sha256').update('S-1-5-21-test-1001').digest('base64url');
const scopeOf = (purpose, account = 'hak') => (purpose === 'install_admin' ? { account, database: DATABASE, mst: RMST, sidHash: SID_HASH } : { account, database: DATABASE, mst: RMST });
/** Yêu cầu HAKR1Q hợp lệ do prototype tạo (và lưu yêu cầu chờ trong `store`); `change(request)` sửa tùy ý để tạo biến thể sai. */
function recoveryRequest(store, purpose = 'company_admin', { change, product = 'com.hakgroup.baocaongay', now = Math.floor(Date.now() / 1000) } = {}) {
  const made = createRequest({ product, purpose, machine: MACHINE, install: INSTALL, scope: scopeOf(purpose), now, store });
  if (!change) return made;
  const request = JSON.parse(JSON.stringify(made.request));
  change(request);
  const text = canonicalize(request);
  return { ...made, wire: 'HAKR1Q.' + Buffer.from(text).toString('base64url') };
}
async function fillCompany(page, values) {
  await page.getByRole('button', { name: 'Thêm công ty', exact: true }).click();
  for (const [field, value] of Object.entries(values)) await page.locator('#' + field).fill(value);
}
async function issue(page, request) {
  await page.locator('#requestCode').fill(request.wire);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Tạo mã và file HAK', exact: true }).click()]);
  assert.equal(file.suggestedFilename(), 'HAK-CaiDat.haksetup');
  const reply = await page.locator('#replyCode').inputValue();
  assert.match(reply, /^HAKA4\.[A-Za-z0-9_-]{86}$/);
  assert(verify(null, Buffer.from('hak-unlock-v4\n' + request.wire), publicKey, Buffer.from(reply.slice(6), 'base64url')), 'mã trả lời phải ký đúng');
  return readFile(await file.path());
}
async function refused(page, request, pattern) {
  await page.evaluate(() => { const status = document.querySelector('#issueStatus'); status.textContent = ''; status.classList.remove('error'); });
  await page.locator('#requestCode').fill(request.wire);
  await page.getByRole('button', { name: 'Tạo mã và file HAK', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('#issueStatus').classList.contains('error'));
  assert.match(await page.locator('#issueStatus').textContent(), pattern);
  assert.equal(await page.locator('#replyCode').inputValue(), '', 'Bị từ chối thì không được lộ mã trả lời.');
}

const browser = await launchChromium();
const temp = await mkdtemp(path.join(tmpdir(), 'hak-moiapp-'));
try {
  const context = await browser.newContext({ offline: true, acceptDownloads: true });
  const page = await context.newPage();
  await page.goto(pathToFileURL(path.resolve(new URL(source).pathname)).href);

  // Khóa: sai mật khẩu bị từ chối, đúng mật khẩu khôi phục và khóa công khai khớp khóa HAK.
  await page.locator('#issuerDetails > summary').click();
  await page.locator('#restoreIssuer').setInputFiles({ name: 'HAK-KhoaChung.hakkey', mimeType: 'application/json', buffer: backup });
  await page.locator('#restoreIssuerPassword').fill('sai-mat-khau');
  await page.getByRole('button', { name: 'Khôi phục khóa', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('#issuerStatus').classList.contains('error'));
  assert.match(await page.locator('#issuerStatus').textContent(), /Sai mật khẩu/);
  await page.locator('#restoreIssuerPassword').fill(password);
  await page.getByRole('button', { name: 'Khôi phục khóa', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('#issuerStatus').textContent.includes('đã mở'));
  const [keyFile] = await Promise.all([page.waitForEvent('download'), page.locator('#exportVerificationKey').click()]);
  assert.deepEqual(JSON.parse(await readFile(await keyFile.path(), 'utf8')), jwk, 'Khóa công khai xuất ra phải đúng khóa HAK đã khôi phục.');

  // Cấp cho Báo cáo ngày: bên nhận mở được, đúng thông tin; sai máy và bị sửa đều bị từ chối.
  const recipient = newRequest();
  await fillCompany(page, company);
  await page.locator('#saveCompany').click();
  await page.waitForFunction(() => document.querySelector('#issueStatus').textContent.includes('Đã lưu'));
  const file = await issue(page, recipient);
  const opened = openCompany(file, publicKey, recipient);
  assert.equal(opened.TenCty, company.TenCty);
  assert.equal(opened.MST, '0401447476');
  assert.equal(opened.MaHS, '4401220090');
  assert.throws(() => openCompany(file, publicKey, newRequest()), /Wrong recipient/);
  const envelope = JSON.parse(file);
  const altered = { ...envelope, body: (envelope.body[0] === 'A' ? 'B' : 'A') + envelope.body.slice(1) };
  assert.throws(() => openCompany(JSON.stringify(altered), publicKey, recipient), /Invalid signature/);
  assert.throws(() => openCompany(file, generateKeyPairSync('ed25519').publicKey, recipient), /Invalid signature/);

  // Thiếu thông tin bắt buộc (mục 07): không ký, không lộ mã trả lời.
  for (const [field, pattern] of [['MST', /Mã số thuế/], ['MaHS', /Mã HS/], ['SDT', /Số điện thoại/]]) {
    await page.locator('#' + field).fill('');
    await refused(page, newRequest(), pattern);
    await page.locator('#' + field).fill(company[field]);
  }
  await page.locator('#MST').fill('123');
  await refused(page, newRequest(), /Mã số thuế không đúng định dạng/);
  await page.locator('#MST').fill(company.MST);

  // App HAK nhưng ngoài danh mục: không ký; app trong danh mục (Xuất hàng) vẫn được cấp.
  await refused(page, newRequest('com.hakgroup.quan-ly-kho'), /chưa nằm trong danh mục/);
  const shipping = newRequest('com.hakgroup.xuathang');
  assert.equal(openCompany(await issue(page, shipping), publicKey, shipping).TenCty, company.TenCty);

  // Khôi phục mật khẩu HAKR1: hiển thị rõ mục đích/tài khoản/MST, bắt nhập lại mật khẩu khóa, một mã chỉ cấp một lần, hạn 15 phút.
  const store = newStore({ hak: { hash: 'x' } }, { sha256: 'x' });
  const env = { product: 'com.hakgroup.baocaongay', machine: MACHINE, install: INSTALL, mst: RMST, database: DATABASE, sidHash: SID_HASH, accountExists: (name) => name === 'hak' };
  const codeOf = (fn) => { try { fn(); } catch (error) { return error instanceof RecoveryError ? error.code : 'OTHER:' + error.message; } return 'NO_ERROR'; };
  const reset = recoveryRequest(store, 'company_admin');
  await page.locator('#requestCode').fill(reset.wire);
  assert.match(await page.locator('#requestSummary').textContent(), /^ĐẶT LẠI MẬT KHẨU QUẢN TRỊ · tài khoản hak · MST 0401000001/);
  assert(!(await page.locator('#companyChooser').isVisible()), 'Khôi phục không cần thông tin công ty.');
  await page.getByRole('button', { name: 'Tạo mã và file HAK', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('#issueStatus').classList.contains('error'));
  assert.match(await page.locator('#issueStatus').textContent(), /Nhập mật khẩu mở khóa/, 'Khôi phục phải bắt nhập lại mật khẩu dù khóa đang mở.');
  assert.equal(await page.locator('#replyCode').inputValue(), '');
  await page.locator('#unlockIssuerPassword').fill(password);
  const [grantFile] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Tạo mã và file HAK', exact: true }).click()]);
  assert.equal(grantFile.suggestedFilename(), 'HAK-PhucHoi.hakr1');
  const grantWire = await page.locator('#replyCode').inputValue();
  assert.match(grantWire, /^HAKR1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{86}$/);
  assert.equal(await readFile(await grantFile.path(), 'utf8'), grantWire, 'Tệp .hakr1 trùng mã phản hồi.');
  // Phản hồi do TRÌNH DUYỆT cấp phải qua bộ kiểm tra theo đặc tả (prototype Node, cùng quy tắc với bộ kiểm tra C#).
  const verifyAt = (wire, purpose, extra = {}) => verifyGrant({ publicKey, now: Math.floor(Date.now() / 1000), store, env: { ...env, ...extra }, expected: { purpose } }, wire);
  const grant = verifyAt(grantWire, 'company_admin');
  assert.equal(grant.purpose, 'company_admin');
  assert.equal(grant.scope.account, 'hak');
  assert.equal(grant.scope.mst, RMST);
  assert.equal(grant.expiresAt - grant.issuedAt, 900, 'Hạn 15 phút do issuer ký.');
  assert.equal(grant.requestHash, reset.requestHash);
  assert.equal(codeOf(() => verifyAt(grantWire, 'install_admin')), 'PURPOSE_MISMATCH', 'Không dùng chéo mục đích.');
  assert.equal(codeOf(() => verifyAt(grantWire, 'company_admin', { mst: '0401000002' })), 'MST_MISMATCH');
  assert.equal(await page.locator('#unlockIssuerPassword').isVisible(), true, 'Sau khi ký khôi phục phải khóa lại.');
  await page.locator('#unlockIssuerPassword').fill(password);
  await refused(page, reset, /đã được cấp một lần/);
  const now = Math.floor(Date.now() / 1000);
  await refused(page, recoveryRequest(store, 'company_admin', { now: now - 901 }), /quá 15 phút/);
  await refused(page, recoveryRequest(store, 'company_admin', { now: now + 600 }), /quá 15 phút/);
  await refused(page, recoveryRequest(store, 'company_admin', { change: (r) => { r.purpose = 'root_reset'; } }), /Mục đích yêu cầu không được hỗ trợ/);
  await refused(page, recoveryRequest(store, 'company_admin', { change: (r) => { r.purpose = '__proto__'; } }), /Mục đích yêu cầu không được hỗ trợ/);
  await refused(page, recoveryRequest(store, 'company_admin', { change: (r) => { r.purpose = 'toString'; } }), /Mục đích yêu cầu không được hỗ trợ/);
  await refused(page, recoveryRequest(store, 'company_admin', { product: 'com.hakgroup.xuathang' }), /Mục đích yêu cầu không được hỗ trợ/);
  await refused(page, recoveryRequest(store, 'company_admin', { change: (r) => { r.extra = 'x'; } }), /trường thừa/);
  await refused(page, recoveryRequest(store, 'company_admin', { change: (r) => { r.v = 2; } }), /sai loại/);
  await refused(page, recoveryRequest(store, 'company_admin', { change: (r) => { r.type = 'recovery-grant'; } }), /sai loại/);
  await refused(page, recoveryRequest(store, 'company_admin', { change: (r) => { delete r.scope.mst; } }), /Phạm vi yêu cầu/);
  await refused(page, recoveryRequest(store, 'company_admin', { change: (r) => { r.scope.sidHash = SID_HASH; } }), /Phạm vi yêu cầu/);
  await refused(page, recoveryRequest(store, 'company_admin', { change: (r) => { r.scope.mst = '123'; } }), /MST trong yêu cầu/);
  await refused(page, recoveryRequest(store, 'company_admin', { change: (r) => { r.machine = 'abc'; } }), /Dữ liệu HAK không hợp lệ/);
  // Không ở dạng chuẩn tắc (khoảng trắng) → từ chối.
  const loose = recoveryRequest(store, 'company_admin');
  await refused(page, { wire: 'HAKR1Q.' + Buffer.from(JSON.stringify(loose.request, null, 1)).toString('base64url') }, /chuẩn tắc/);
  // Yêu cầu HAK4 mang trường khôi phục (thiết kế tạm đã gỡ) → từ chối.
  const hak4 = newRequest();
  const hak4Body = { ...JSON.parse(Buffer.from(hak4.wire.slice(5), 'base64url')), purpose: 'COMPANY_ADMIN_RESET', id: 'x', createdAt: now, scope: 'hak' };
  await refused(page, { wire: 'HAK4.' + Buffer.from(JSON.stringify(hak4Body)).toString('base64url') }, /trường lạ/);
  // Quản trị cài đặt: hiển thị khác hẳn, cũng nhập lại mật khẩu khóa và chỉ cấp một lần.
  const installReset = recoveryRequest(store, 'install_admin');
  await page.locator('#requestCode').fill(installReset.wire);
  assert.match(await page.locator('#requestSummary').textContent(), /^QUẢN TRỊ CÀI ĐẶT ĐẶT LẠI MẬT KHẨU QUẢN TRỊ · tài khoản hak · MST 0401000001/);
  await page.locator('#unlockIssuerPassword').fill('');
  await page.getByRole('button', { name: 'Tạo mã và file HAK', exact: true }).click();
  await page.waitForFunction(() => /Nhập mật khẩu mở khóa/.test(document.querySelector('#issueStatus').textContent));
  await page.locator('#unlockIssuerPassword').fill(password);
  await page.getByRole('button', { name: 'Tạo mã và file HAK', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('#replyCode').value.startsWith('HAKR1.'));
  const installWire = await page.locator('#replyCode').inputValue();
  assert.equal(verifyAt(installWire, 'install_admin').scope.sidHash, SID_HASH);
  assert.equal(codeOf(() => verifyAt(installWire, 'install_admin', { sidHash: createHash('sha256').update('S-khac').digest('base64url') })), 'SID_MISMATCH');
  assert.equal(codeOf(() => verifyAt(installWire, 'company_admin')), 'PURPOSE_MISMATCH');
  await page.locator('#unlockIssuerPassword').fill(password);
  await refused(page, installReset, /đã được cấp một lần/);
  await page.locator('summary').filter({ hasText: /^Sao lưu danh sách công ty$/ }).click();
  const [ledgerFile] = await Promise.all([page.waitForEvent('download'), page.locator('#exportLedger').click()]);
  assert.equal(ledgerFile.suggestedFilename(), 'HAK-SoPhatHanh.json');
  const ledger = JSON.parse(await readFile(await ledgerFile.path(), 'utf8')).entries;
  assert.equal(ledger.filter((entry) => entry.purpose === 'company_admin').length, 1, 'Chỉ lần cấp thành công được ghi sổ.');
  assert.equal(ledger.filter((entry) => entry.purpose === 'install_admin').length, 1);
  assert(ledger.some((entry) => entry.purpose === 'ACTIVATION'));
  assert(!JSON.stringify(ledger).includes('secret') && !JSON.stringify(ledger).includes(password), 'Sổ không chứa bí mật.');

  // Mã yêu cầu không phải của HAK.
  await refused(page, newRequest('com.example.khac'), /không thuộc HAK/);

  console.log('PASS: issuer chính thức (MoiApp) khôi phục khóa HAK, cấp HAK4→HAKA4 + .haksetup v4 mở được đúng máy, khôi phục có mục đích (nhập lại mật khẩu, một lần, 15 phút), từ chối sai máy/bị sửa/thiếu thông tin/app ngoài HAK hoặc ngoài danh mục.');
} finally {
  await browser.close();
  await rm(temp, { recursive: true, force: true });
}
