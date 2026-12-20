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

const PROTO = '../../docs/recovery-protocol-draft/hakr1-prototype.mjs';
const { createRequest, verifyGrant, newStore, canonicalize, RecoveryError, CAPABILITIES } = await import(PROTO);
const MACHINE = randomBytes(16).toString('base64url'), INSTALL = randomBytes(16).toString('base64url');
const DATABASE = '11111111-2222-4333-8444-555555555555', RMST = '0401000001', COMPANY = 'co-11111111-2222-4333-8444-666666666666';
const ACCOUNT = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
const scopeOf = () => ({ kind: 'COMPANY_ADMIN', accountId: ACCOUNT, companyId: COMPANY, databaseId: DATABASE, mst: RMST });
/** Yêu cầu HAKR1 hợp lệ do prototype tạo (và lưu yêu cầu chờ trong `store`); `change(request)` sửa tùy ý để tạo biến thể sai. */
function recoveryRequest(store, { change, product = 'com.hakgroup.baocaongay', now = Math.floor(Date.now() / 1000), scope = scopeOf() } = {}) {
  const made = createRequest({ product, machine: MACHINE, installationId: INSTALL, scope, now, store });
  if (!change) return made;
  const request = JSON.parse(JSON.stringify(made.request));
  change(request);
  const text = canonicalize(request);
  return { ...made, wire: 'HAKR1.' + Buffer.from(text).toString('base64url') };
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
  await page.goto(pathToFileURL(path.resolve(new URL(source).pathname)).href + '?recoveryDraft=test');

  // Issuer mặc định (không cờ kiểm thử): Recovery chưa được phê duyệt nên mọi yêu cầu khôi phục bị từ chối, không ký.
  {
    const plain = await context.newPage();
    await plain.goto(pathToFileURL(path.resolve(new URL(source).pathname)).href);
    await plain.locator('#recoveryRequest').fill('HAKR1.' + 'A'.repeat(40));
    await plain.locator('#recoveryChannel').selectOption('phone');
    await plain.locator('#recoveryReason').fill('x');
    await plain.locator('#recoveryVerified').check();
    await plain.locator('#recoveryIssue').click();
    await plain.waitForFunction(() => document.querySelector('#recoveryStatus').classList.contains('error'));
    assert.match(await plain.locator('#recoveryStatus').textContent(), /chưa được phê duyệt/);
    assert.equal(await plain.locator('#recoveryReply').inputValue(), '');
    await plain.close();
  }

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
  // 5 app thêm vào danh mục ngày 20/12/2026 (chủ dự án xác nhận) cũng được cấp.
  for (const app of ['com.hakgroup.khodamkeo', 'com.hakgroup.luongoffline', 'com.hakgroup.dgvc', 'com.hakgroup.vccost', 'com.hakgroup.hakqn']) {
    const request = newRequest(app);
    assert.equal(openCompany(await issue(page, request), publicKey, request).TenCty, company.TenCty, app);
  }

  // Khôi phục quản trị Recovery V1.0: tab riêng, xác minh người yêu cầu, nhập lại mật khẩu khóa, sổ bền, hạn 15 phút, một mã chỉ cấp một lần.
  const store = newStore({ [ACCOUNT]: { hash: 'x' } }, { sha256: 'x' });
  const env = { product: 'com.hakgroup.baocaongay', machine: MACHINE, installationId: INSTALL, companyId: COMPANY, mst: RMST, database: DATABASE, accountActive: (id) => id === ACCOUNT };
  const codeOf = (fn) => { try { fn(); } catch (error) { return error instanceof RecoveryError ? error.code : 'OTHER:' + error.message; } return 'NO_ERROR'; };
  const verifiedFields = async (reason = 'Đã gọi điện xác minh qua số đã đăng ký') => {
    await page.locator('#recoveryChannel').selectOption('phone');
    await page.locator('#recoveryReason').fill(reason);
    await page.locator('#recoveryVerified').check();
  };
  const recoveryRefused = async (request, pattern, { verify = true } = {}) => {
    await page.evaluate(() => { const status = document.querySelector('#recoveryStatus'); status.textContent = ''; status.classList.remove('error'); });
    await page.locator('#recoveryRequest').fill(request.wire);
    if (verify) await verifiedFields();
    await page.locator('#recoveryIssue').click();
    await page.waitForFunction(() => document.querySelector('#recoveryStatus').classList.contains('error'));
    assert.match(await page.locator('#recoveryStatus').textContent(), pattern);
    assert.equal(await page.locator('#recoveryReply').inputValue(), '', 'Bị từ chối thì không được lộ mã phản hồi.');
  };
  const reset = recoveryRequest(store);
  await page.locator('#recoveryRequest').fill(reset.wire);
  assert.match(await page.locator('#recoverySummary').textContent(), /^Đặt lại mật khẩu quản trị \(COMPANY_ADMIN\) · tài khoản a1b2c3d4e5f60718293a4b5c6d7e8f90 · công ty co-11111111-2222-4333-8444-666666666666 · MST 0401000001/);
  // Chưa xác minh người yêu cầu (thiếu kênh/lý do/xác nhận) ⇒ không ký.
  await page.locator('#recoveryIssue').click();
  await page.waitForFunction(() => document.querySelector('#recoveryStatus').classList.contains('error'));
  assert.match(await page.locator('#recoveryStatus').textContent(), /Chưa xác nhận đã xác minh người yêu cầu/);
  assert.equal(await page.locator('#recoveryReply').inputValue(), '');
  await verifiedFields();
  await page.locator('#recoveryIssue').click();
  await page.waitForFunction(() => document.querySelector('#recoveryStatus').classList.contains('error'));
  assert.match(await page.locator('#recoveryStatus').textContent(), /Nhập mật khẩu mở khóa/, 'Khôi phục phải bắt nhập lại mật khẩu dù khóa đang mở.');
  assert.equal(await page.locator('#recoveryReply').inputValue(), '');
  await page.locator('#unlockIssuerPassword').fill(password);
  const [grantFile] = await Promise.all([page.waitForEvent('download'), page.locator('#recoveryIssue').click()]);
  assert.equal(grantFile.suggestedFilename(), 'HAK-PhucHoi.hakra1');
  const grantWire = await page.locator('#recoveryReply').inputValue();
  assert.match(grantWire, /^HAKRA1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{86}$/);
  assert.equal(await readFile(await grantFile.path(), 'utf8'), grantWire, 'Tệp .hakra1 trùng mã phản hồi.');
  // Phản hồi do TRÌNH DUYỆT cấp phải qua bộ kiểm tra theo đặc tả (prototype Node, cùng quy tắc với bộ kiểm tra C#).
  const verifyAt = (wire, extra = {}) => verifyGrant({ publicKey, now: Math.floor(Date.now() / 1000), store, env: { ...env, ...extra }, expected: { kinds: CAPABILITIES['com.hakgroup.baocaongay'] } }, wire);
  const { grant, grantExpiresAt } = verifyAt(grantWire);
  assert.equal(grant.purpose, 'RESET_ADMIN_PASSWORD');
  assert.equal(grant.scope.kind, 'COMPANY_ADMIN');
  assert.equal(grant.scope.accountId, ACCOUNT);
  assert.equal(grant.scope.mst, RMST);
  assert.equal(grant.expiresAt - grant.issuedAt, 900, 'Hạn 15 phút do issuer ký.');
  assert(grantExpiresAt - Math.floor(Date.now() / 1000) <= 300, 'Quyền đặt lại tối đa 5 phút.');
  assert.equal(grant.requestHash, reset.requestHash);
  assert.match(grant.responseId, /^[A-Za-z0-9_-]{22}$/);
  assert.equal(codeOf(() => verifyAt(grantWire, { mst: '0401000002' })), 'MST_MISMATCH');
  assert.equal(await page.locator('#unlockIssuerPassword').isVisible(), true, 'Sau khi ký khôi phục phải khóa lại.');
  await page.locator('#unlockIssuerPassword').fill(password);
  await recoveryRefused(reset, /đã được cấp một lần/);
  const now = Math.floor(Date.now() / 1000);
  await recoveryRefused(recoveryRequest(store, { now: now - 86400 - 61 }), /quá 24 giờ/);
  await recoveryRefused(recoveryRequest(store, { now: now + 600 }), /quá 24 giờ/);
  await recoveryRefused(recoveryRequest(store, { change: (r) => { r.purpose = 'root_reset'; } }), /Mục đích yêu cầu không được hỗ trợ/);
  await recoveryRefused(recoveryRequest(store, { change: (r) => { r.purpose = '__proto__'; } }), /Mục đích yêu cầu không được hỗ trợ/);
  await recoveryRefused(recoveryRequest(store, { product: 'com.hakgroup.xuathang' }), /Phạm vi khôi phục không được ứng dụng này hỗ trợ/);
  await recoveryRefused(recoveryRequest(store, { change: (r) => { r.extra = 'x'; } }), /trường thừa/);
  await recoveryRefused(recoveryRequest(store, { change: (r) => { r.v = 2; } }), /sai loại/);
  await recoveryRefused(recoveryRequest(store, { change: (r) => { r.type = 'recovery-response'; } }), /sai loại/);
  await recoveryRefused(recoveryRequest(store, { change: (r) => { delete r.scope.mst; } }), /Phạm vi yêu cầu/);
  await recoveryRefused(recoveryRequest(store, { change: (r) => { r.scope.sidHash = 'x'; } }), /Phạm vi yêu cầu/);
  await recoveryRefused(recoveryRequest(store, { change: (r) => { r.scope.mst = '123'; } }), /MST trong yêu cầu/);
  await recoveryRefused(recoveryRequest(store, { change: (r) => { r.machine = 'abc'; } }), /Dữ liệu HAK không hợp lệ/);
  await recoveryRefused(recoveryRequest(store, { change: (r) => { r.expiresAt = r.createdAt + 60; } }), /đúng 24 giờ/);
  // INSTALL_ADMIN không được hỗ trợ cho Báo cáo ngày (Install Admin dùng Windows Authentication): khả năng của sản phẩm chặn.
  await recoveryRefused(recoveryRequest(store, { scope: { kind: 'INSTALL_ADMIN', accountId: ACCOUNT } }), /Phạm vi khôi phục không được ứng dụng này hỗ trợ/);
  // Không ở dạng chuẩn tắc (khoảng trắng) → từ chối.
  const loose = recoveryRequest(store);
  await recoveryRefused({ wire: 'HAKR1.' + Buffer.from(JSON.stringify(loose.request, null, 1)).toString('base64url') }, /chuẩn tắc/);
  // Yêu cầu khôi phục dán nhầm vào ô cấp phép HAK4 → từ chối, không ký bằng đường kích hoạt.
  await refused(page, recoveryRequest(store), /mục "Khôi phục quản trị"/);
  // Yêu cầu HAK4 mang trường khôi phục (thiết kế tạm đã gỡ) → từ chối.
  const hak4 = newRequest();
  const hak4Body = { ...JSON.parse(Buffer.from(hak4.wire.slice(5), 'base64url')), purpose: 'COMPANY_ADMIN_RESET', id: 'x', createdAt: now, scope: 'hak' };
  await refused(page, { wire: 'HAK4.' + Buffer.from(JSON.stringify(hak4Body)).toString('base64url') }, /trường lạ/);
  await page.locator('summary').filter({ hasText: /^Sao lưu danh sách công ty$/ }).click();
  const [ledgerFile] = await Promise.all([page.waitForEvent('download'), page.locator('#exportLedger').click()]);
  assert.equal(ledgerFile.suggestedFilename(), 'HAK-SoPhatHanh.json');
  const ledger = JSON.parse(await readFile(await ledgerFile.path(), 'utf8')).entries;
  const recovered = ledger.filter((entry) => entry.purpose === 'RESET_ADMIN_PASSWORD');
  assert.equal(recovered.length, 1, 'Chỉ lần cấp thành công được ghi sổ.');
  assert.equal(recovered[0].reason, 'Đã gọi điện xác minh qua số đã đăng ký', 'Sổ ghi lý do xác minh.');
  assert.equal(recovered[0].channel, 'phone');
  assert.equal(recovered[0].responseId, grant.responseId, 'Sổ ghi responseId.');
  assert(ledger.some((entry) => entry.purpose === 'ACTIVATION'));
  assert(!JSON.stringify(ledger).includes('secret') && !JSON.stringify(ledger).includes(password) && !JSON.stringify(ledger).includes(grantWire), 'Sổ không chứa bí mật hay mã phản hồi.');

  // Mã yêu cầu không phải của HAK.
  await refused(page, newRequest('com.example.khac'), /không thuộc HAK/);

  console.log('PASS: issuer chính thức (MoiApp) khôi phục khóa HAK, cấp HAK4→HAKA4 + .haksetup v4 mở được đúng máy, khôi phục có mục đích (nhập lại mật khẩu, một lần, 15 phút), từ chối sai máy/bị sửa/thiếu thông tin/app ngoài HAK hoặc ngoài danh mục.');
} finally {
  await browser.close();
  await rm(temp, { recursive: true, force: true });
}
