// License Center V2.0 RC1 (HTML ứng viên, bản sao nguyên văn tại fixtures/license-center-rc1) ↔ verifier C# THẬT (HAK-License.exe bản QA).
// Chỉ dùng khóa giả lập do CI sinh (issuer-qa.pem). Không thay issuer production, không dùng khóa thật.
// Chạy trên runner Windows của CI: node desktop-app/tests/test-license-center-rc1.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createCipheriv, createPrivateKey, createPublicKey, generateKeyPairSync, pbkdf2Sync, randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launchChromium } from '../../app/tests/browser-launcher.mjs';
import { newRequest } from './ed25519-fixtures.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const qaDir = process.env.HAK_QA_LICENSE_DIR;
if (process.env.GITHUB_ACTIONS !== 'true' || process.platform !== 'win32' || !qaDir)
  throw new Error('Chỉ dùng để thử trên runner Windows của CI.');
const helper = path.join(root, 'build', 'license-bin', 'HAK-License.exe');
const rc1 = pathToFileURL(fileURLToPath(new URL('./fixtures/license-center-rc1/HAK_LICENSE_CENTER_V2.0_RC1.html', import.meta.url))).href;
const dataDir = path.join(process.env.LOCALAPPDATA, 'HAK', 'BaoCaoNgay');
const work = mkdtempSync(path.join(tmpdir(), 'hak-rc1-'));
const keep = path.join(work, 'keep');
mkdirSync(dataDir, { recursive: true });
if (existsSync(dataDir)) cpSync(dataDir, keep, { recursive: true });   // giữ trạng thái của các bước khác trong job
const password = 'rc1-test-password-123';
const run = (args) => spawnSync(helper, args, { encoding: 'utf8', timeout: 60_000 });
const sheet = (name) => 'https://docs.google.com/spreadsheets/d/e/rc1-' + name + '/pub?output=csv';
const company = { TenCty: 'Công ty RC1 Thử', DiaChi: 'Đắk Lắk', MST: '0401447476', SDT: '0255 3 888 888', DiaChiThuMua: 'Krông Pắc', MaHS: '4401220090', PhieuCan: sheet('pc'), DNTT: sheet('dntt') };

function vaultOf(privateKey) {
  const jwk = createPublicKey(privateKey).export({ format: 'jwk' });
  const salt = randomBytes(16), iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', pbkdf2Sync(password, salt, 600000, 32, 'sha256'), iv);
  cipher.setAAD(Buffer.from(jwk.x));
  const encrypted = Buffer.concat([cipher.update(privateKey.export({ format: 'der', type: 'pkcs8' })), cipher.final(), cipher.getAuthTag()]);
  return { format: 'hak-ed25519-issuer-v1', publicKey: { kty: jwk.kty, crv: jwk.crv, x: jwk.x }, salt: salt.toString('base64url'), iv: iv.toString('base64url'), encrypted: encrypted.toString('base64url') };
}
async function openIssuer(browser, privateKey) {
  const context = await browser.newContext({ offline: true, acceptDownloads: true });
  const page = await context.newPage();
  await page.goto(rc1);
  await page.evaluate((vault) => localStorage.setItem('hak-ed25519-issuer-v1', JSON.stringify(vault)), vaultOf(privateKey));
  await page.reload();
  return { context, page };
}
/** Cấp bằng RC1; trả về { reply, setupFile } hoặc { error } khi issuer từ chối. */
async function issue(page, wire, { days = 30, fill = company } = {}) {
  await page.evaluate(() => { const status = document.querySelector('#issueStatus'); status.textContent = ''; status.classList.remove('error'); });
  await page.locator('#requestCode').fill(wire);
  await page.getByRole('button', { name: 'Thêm công ty', exact: true }).click();
  for (const [field, value] of Object.entries(fill)) await page.locator('#' + field).fill(value);
  await page.locator('#expiry').fill(new Date(Date.now() + days * 86400_000).toISOString().slice(0, 10));
  await page.locator('#issueKind').selectOption('activation');
  await page.locator('#issueNote').fill('kiểm thử RC1 với khóa giả lập');
  await page.locator('#issueConfirm').check();
  await page.locator('#unlockIssuerPassword').fill(password);
  const waiting = Promise.race([
    page.waitForEvent('download', { timeout: 20_000 }).then((file) => ({ file }), () => ({ timeout: true })),
    page.waitForFunction(() => document.querySelector('#issueStatus').classList.contains('error'), null, { timeout: 20_000 }).then(() => ({ error: true }), () => ({ timeout: true }))
  ]);
  await page.getByRole('button', { name: 'Tạo mã và file HAK', exact: true }).click();
  const outcome = await waiting;
  assert(!outcome.timeout, 'RC1 không phản hồi (không tải file, không báo lỗi)');
  if (outcome.error) return { error: await page.locator('#issueStatus').textContent() };
  return { reply: await page.locator('#replyCode').inputValue(), setup: readFileSync(await outcome.file.path()) };
}
function acceptWith(device, reply, setup) {
  const setupFile = path.join(work, 'rc1.haksetup'), replyFile = path.join(work, 'rc1-reply.txt');
  writeFileSync(setupFile, setup); writeFileSync(replyFile, reply);
  return run(['accept-install-qa', setupFile, replyFile]);
}
function fresh() {
  const file = path.join(work, 'device.hakreq');
  const result = run(['prepare-install-qa', file]);
  assert.equal(result.status, 0, 'prepare-install-qa: ' + result.stderr);
  return JSON.parse(readFileSync(file, 'utf8')).device;
}

const browser = await launchChromium();
const results = [];
try {
  const issuerKey = createPrivateKey(readFileSync(path.join(qaDir, 'issuer-qa.pem')));
  const { page } = await openIssuer(browser, issuerKey);

  // 1) Kích hoạt hợp lệ: RC1 → HAKA4 + .haksetup v4 → verifier C# chấp nhận.
  let device = fresh();
  let made = await issue(page, device);
  assert(!made.error, 'RC1 phải cấp được: ' + made.error);
  assert.match(made.reply, /^HAKA4\.[A-Za-z0-9_-]{86}$/);
  let accepted = acceptWith(device, made.reply, made.setup);
  assert.equal(accepted.status, 0, 'verifier C# phải chấp nhận cấp phép của RC1: ' + accepted.stderr + accepted.stdout);
  results.push('activation hợp lệ: PASS');

  // 2) Sai máy: RC1 cấp cho một thiết bị khác, máy này phải từ chối.
  device = fresh();
  const other = newRequest();
  made = await issue(page, other.wire);
  assert(!made.error, made.error);
  assert.notEqual(acceptWith(device, made.reply, made.setup).status, 0, 'cấp phép cho máy khác phải bị từ chối');
  results.push('sai máy: PASS');

  // 3) Sai khóa: issuer khác khóa HAK ghim trong helper.
  device = fresh();
  const stranger = await openIssuer(browser, generateKeyPairSync('ed25519').privateKey);
  made = await issue(stranger.page, device);
  assert(!made.error, made.error);
  assert.notEqual(acceptWith(device, made.reply, made.setup).status, 0, 'khóa lạ phải bị từ chối');
  await stranger.context.close();
  results.push('sai khóa: PASS');

  // 4) Setup bị sửa 1 ký tự.
  device = fresh();
  made = await issue(page, device);
  assert(!made.error, made.error);
  const text = JSON.parse(made.setup.toString('utf8'));
  text.body = (text.body[0] === 'A' ? 'B' : 'A') + text.body.slice(1);
  assert.notEqual(acceptWith(device, made.reply, Buffer.from(JSON.stringify(text))).status, 0, 'file bị sửa phải bị từ chối');
  results.push('setup bị sửa: PASS');

  // 5) Hết hạn: RC1 từ chối cấp ngày quá khứ, hoặc nếu cấp thì verifier từ chối.
  device = fresh();
  made = await issue(page, device, { days: -2 });
  if (made.error) results.push('hết hạn: PASS (issuer RC1 từ chối ngày quá khứ: ' + made.error.trim().slice(0, 80) + ')');
  else { assert.notEqual(acceptWith(device, made.reply, made.setup).status, 0, 'giấy phép hết hạn phải bị từ chối'); results.push('hết hạn: PASS (verifier từ chối)'); }

  // 6) Ứng dụng ngoài danh mục: RC1 phải từ chối.
  made = await issue(page, newRequest('com.example.khac').wire);
  assert(made.error, 'RC1 phải từ chối sản phẩm ngoài danh mục');
  results.push('sản phẩm ngoài danh mục: PASS');

  // 7) HAKR1Q: RC1 chặn (BLOCKED), không ký phản hồi khôi phục.
  made = await issue(page, 'HAKR1Q.' + 'A'.repeat(40));
  assert(made.error, 'RC1 không được ký HAKR1');
  results.push('HAKR1Q bị chặn: PASS');
  console.log('PASS: License Center V2.0 RC1 ↔ verifier C# (khóa giả lập)\n- ' + results.join('\n- '));
} finally {
  await browser.close();
  rmSync(dataDir, { recursive: true, force: true });
  if (existsSync(keep)) cpSync(keep, dataDir, { recursive: true });
  rmSync(work, { recursive: true, force: true });
}
