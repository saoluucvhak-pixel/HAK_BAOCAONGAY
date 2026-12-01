// Issuer chính thức: desktop-app/licensing/HAK-CapPhep-MoiApp.html (người dùng chọn). Chạy bằng Chromium thật, offline.
// Chứng minh: khóa khôi phục từ .hakkey, cấp HAK4→HAKA4 + .haksetup v4 mà bên nhận (cùng giao thức với HAK-License.exe)
// mở được bằng khóa công khai; sai máy / bị sửa bị từ chối; app ngoài danh mục không được ký.
import assert from 'node:assert/strict';
import { createCipheriv, generateKeyPairSync, pbkdf2Sync, randomBytes, verify } from 'node:crypto';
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

function purposedRequest(changes = {}, app = undefined) {
  const base = newRequest(app);
  const body = JSON.parse(Buffer.from(base.wire.slice(5), 'base64url'));
  const merged = { ...body, purpose: 'COMPANY_ADMIN_RESET', id: randomBytes(16).toString('base64url'),
    createdAt: Math.floor(Date.now() / 1000), scope: 'hak', ...changes };
  for (const key of Object.keys(merged)) if (merged[key] === undefined) delete merged[key];
  return { ...base, wire: 'HAK4.' + Buffer.from(JSON.stringify(merged)).toString('base64url') };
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

  // Yêu cầu khôi phục có mục đích (đặt lại mật khẩu quản trị): hiển thị rõ, bắt nhập lại mật khẩu khóa, một mã chỉ cấp một lần, hạn 15 phút.
  const reset = purposedRequest();
  await page.locator('#requestCode').fill(reset.wire);
  assert.match(await page.locator('#requestSummary').textContent(), /^ĐẶT LẠI MẬT KHẨU QUẢN TRỊ · tài khoản hak/);
  await page.getByRole('button', { name: 'Tạo mã và file HAK', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('#issueStatus').classList.contains('error'));
  assert.match(await page.locator('#issueStatus').textContent(), /Nhập mật khẩu mở khóa/, 'Khôi phục phải bắt nhập lại mật khẩu dù khóa đang mở.');
  assert.equal(await page.locator('#replyCode').inputValue(), '');
  await page.locator('#unlockIssuerPassword').fill(password);
  const resetFile = await issue(page, reset);
  assert.equal(openCompany(resetFile, publicKey, reset).TenCty, company.TenCty);
  assert.equal(await page.locator('#unlockIssuerPassword').isVisible(), true, 'Sau khi ký khôi phục phải khóa lại.');
  await page.locator('#unlockIssuerPassword').fill(password);
  await refused(page, reset, /đã được cấp một lần/);
  const now = Math.floor(Date.now() / 1000);
  await refused(page, purposedRequest({ createdAt: now - 901 }), /quá 15 phút/);
  await refused(page, purposedRequest({ createdAt: now + 600 }), /quá 15 phút/);
  await refused(page, purposedRequest({ purpose: 'OTHER_ADMIN_RESET' }), /Mục đích yêu cầu không được hỗ trợ/);
  await refused(page, purposedRequest({ purpose: '__proto__' }), /Mục đích yêu cầu không được hỗ trợ/);
  await refused(page, purposedRequest({ purpose: 'toString' }), /Mục đích yêu cầu không được hỗ trợ/);
  // Quản trị cài đặt đặt lại mật khẩu quản trị: hiển thị khác hẳn, cũng nhập lại mật khẩu khóa và chỉ cấp một lần.
  const installReset = purposedRequest({ purpose: 'INSTALL_ADMIN_RESET' });
  await page.locator('#requestCode').fill(installReset.wire);
  assert.match(await page.locator('#requestSummary').textContent(), /^QUẢN TRỊ CÀI ĐẶT ĐẶT LẠI MẬT KHẨU QUẢN TRỊ · tài khoản hak/);
  await page.locator('#unlockIssuerPassword').fill(''); // ô mật khẩu còn dữ liệu từ bước trước: phải trống để kiểm tra đòi nhập lại
  await page.evaluate(() => { const status = document.querySelector('#issueStatus'); status.textContent = ''; status.classList.remove('error'); });
  await page.getByRole('button', { name: 'Tạo mã và file HAK', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('#issueStatus').classList.contains('error'));
  assert.match(await page.locator('#issueStatus').textContent(), /Nhập mật khẩu mở khóa/);
  await page.locator('#unlockIssuerPassword').fill(password);
  assert.equal(openCompany(await issue(page, installReset), publicKey, installReset).TenCty, company.TenCty);
  await page.locator('#unlockIssuerPassword').fill(password);
  await refused(page, installReset, /đã được cấp một lần/);
  await refused(page, purposedRequest({}, 'com.hakgroup.xuathang'), /Mục đích yêu cầu không được hỗ trợ/);
  await refused(page, purposedRequest({ id: 'x' }), /thiếu mã yêu cầu/);
  await refused(page, purposedRequest({ scope: '' }), /thiếu mã yêu cầu/);
  await refused(page, purposedRequest({ purpose: undefined }), /thiếu mục đích/);
  await page.locator('summary').filter({ hasText: /^Sao lưu danh sách công ty$/ }).click();
  const [ledgerFile] = await Promise.all([page.waitForEvent('download'), page.locator('#exportLedger').click()]);
  assert.equal(ledgerFile.suggestedFilename(), 'HAK-SoPhatHanh.json');
  const ledger = JSON.parse(await readFile(await ledgerFile.path(), 'utf8')).entries;
  assert.equal(ledger.filter((entry) => entry.purpose === 'COMPANY_ADMIN_RESET').length, 1, 'Chỉ lần cấp thành công được ghi sổ.');
  assert.equal(ledger.filter((entry) => entry.purpose === 'INSTALL_ADMIN_RESET').length, 1);
  assert(ledger.some((entry) => entry.purpose === 'ACTIVATION'));
  assert(!JSON.stringify(ledger).includes('secret') && !JSON.stringify(ledger).includes(password), 'Sổ không chứa bí mật.');

  // Mã yêu cầu không phải của HAK.
  await refused(page, newRequest('com.example.khac'), /không thuộc HAK/);

  console.log('PASS: issuer chính thức (MoiApp) khôi phục khóa HAK, cấp HAK4→HAKA4 + .haksetup v4 mở được đúng máy, khôi phục có mục đích (nhập lại mật khẩu, một lần, 15 phút), từ chối sai máy/bị sửa/thiếu thông tin/app ngoài HAK hoặc ngoài danh mục.');
} finally {
  await browser.close();
  await rm(temp, { recursive: true, force: true });
}
