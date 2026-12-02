// RC-57: HTML cấp phép chính thức (HAK-CapPhep-MoiApp.html, Chromium thật) cấp phản hồi HAKRA1 bằng KHÓA THỬ CỦA CI → bộ kiểm tra C# thật (HAK-License.exe bản QA) chấp nhận
// và đổi mật khẩu; sai MST / bị sửa / dùng lại bị từ chối. Chỉ chạy trên runner Windows của CI (cần helper QA + khóa thử issuer-qa.pem).
import assert from 'node:assert/strict';
import { createCipheriv, createPrivateKey, createPublicKey, pbkdf2Sync, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { launchChromium } from './browser-launcher.mjs';

if (process.env.GITHUB_ACTIONS !== 'true' || process.platform !== 'win32' || !process.env.HAK_QA_LICENSE_DIR) throw new Error('Chỉ dùng trên runner Windows của CI.');
const helper = fileURLToPath(new URL('../../desktop-app/build/license-bin/HAK-License.exe', import.meta.url));
const source = new URL('../../desktop-app/licensing/HAK-CapPhep-MoiApp.html', import.meta.url);
const qaKey = createPrivateKey(readFileSync(path.join(process.env.HAK_QA_LICENSE_DIR, 'issuer-qa.pem')));
const jwk = createPublicKey(qaKey).export({ format: 'jwk' });
const password = randomBytes(16).toString('hex');
const salt = randomBytes(16), iv = randomBytes(12);
const cipher = createCipheriv('aes-256-gcm', pbkdf2Sync(password, salt, 600000, 32, 'sha256'), iv);
cipher.setAAD(Buffer.from(jwk.x));
const encrypted = Buffer.concat([cipher.update(qaKey.export({ format: 'der', type: 'pkcs8' })), cipher.final(), cipher.getAuthTag()]);
const vault = Buffer.from(JSON.stringify({ format: 'hak-ed25519-issuer-v1', publicKey: jwk, salt: salt.toString('base64url'), iv: iv.toString('base64url'), encrypted: encrypted.toString('base64url') }));

const work = mkdtempSync(path.join(tmpdir(), 'hak-moiapp-rc57-'));
const env = { ...process.env, HAK_WORKSPACE_DIR: path.join(work, 'ws'), HAK_DATABASE_ID: '11111111-2222-4333-8444-555555555555', HAK_COMPANY_ID: 'co-11111111-2222-4333-8444-666666666666', HAK_QA_COMPANY_MST: '0401000001' };
const helperRun = (args, extra = {}) => spawnSync(helper, args, { encoding: 'utf8', timeout: 60000, env: { ...env, ...extra } });
const ok = (args, label, extra) => { const r = helperRun(args, extra); assert.equal(r.status, 0, label + ': ' + r.stderr + r.stdout); return r; };
const browser = await launchChromium();
try {
  ok(['enable-account-qa', 'HAK', 'Old-password-1'], 'tạo tài khoản');
  ok(['login-qa', 'HAK', 'Old-password-1'], 'đăng nhập cũ');
  const requestFile = path.join(work, 'request.txt');
  ok(['prepare-reset-qa', requestFile, 'COMPANY_ADMIN'], 'yêu cầu HAKR1 do C# tạo');
  const wire = readFileSync(requestFile, 'utf8').trim();
  assert.match(wire, /^HAKR1\./);

  const page = await (await browser.newContext({ offline: true, acceptDownloads: true })).newPage();
  await page.goto(pathToFileURL(fileURLToPath(source)).href + '?recoveryDraft=test');
  await page.locator('#issuerDetails > summary').click();
  await page.locator('#restoreIssuer').setInputFiles({ name: 'HAK-KhoaChung.hakkey', mimeType: 'application/json', buffer: vault });
  await page.locator('#restoreIssuerPassword').fill(password);
  await page.getByRole('button', { name: 'Khôi phục khóa', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('#issuerStatus').textContent.includes('đã mở'));
  await page.locator('#recoveryRequest').fill(wire);
  await page.locator('#recoveryChannel').selectOption('phone');
  await page.locator('#recoveryReason').fill('CI RC-57: người yêu cầu đã xác minh (kiểm thử)');
  await page.locator('#recoveryVerified').check();
  // Khôi phục luôn bắt nhập lại mật khẩu khóa dù khóa đang mở: lần bấm đầu bị từ chối và hiện ô mật khẩu.
  await page.locator('#recoveryIssue').click();
  await page.waitForFunction(() => document.querySelector('#recoveryStatus').classList.contains('error'));
  await page.locator('#unlockIssuerPassword').fill(password);
  await Promise.all([page.waitForEvent('download'), page.locator('#recoveryIssue').click()]);
  const grant = (await page.locator('#recoveryReply').inputValue()).trim();
  assert.match(grant, /^HAKRA1\./);
  const grantFile = path.join(work, 'grant.hakra1');
  writeFileSync(grantFile, grant);

  // Bộ kiểm tra C# từ chối biến thể sai và KHÔNG đổi mật khẩu; rồi chấp nhận phản hồi do MoiApp cấp.
  const [head, body, signature] = grant.split('.');
  const tampered = path.join(work, 'tampered.hakra1');
  writeFileSync(tampered, [head, (body[0] === 'A' ? 'B' : 'A') + body.slice(1), signature].join('.'));
  assert.notEqual(helperRun(['accept-reset-qa', tampered, 'Moi-password-9', 'COMPANY_ADMIN']).status, 0, 'phản hồi bị sửa');
  assert.notEqual(helperRun(['accept-reset-qa', grantFile, 'Moi-password-9', 'COMPANY_ADMIN'], { HAK_QA_COMPANY_MST: '0401000002' }).status, 0, 'sai MST');
  ok(['login-qa', 'HAK', 'Old-password-1'], 'sau khi bị từ chối mật khẩu cũ vẫn dùng được');
  ok(['accept-reset-qa', grantFile, 'Moi-password-9', 'COMPANY_ADMIN'], 'C# chấp nhận phản hồi do MoiApp cấp');
  ok(['login-qa', 'HAK', 'Moi-password-9'], 'mật khẩu mới có hiệu lực');
  assert.notEqual(helperRun(['login-qa', 'HAK', 'Old-password-1']).status, 0, 'mật khẩu cũ hết hiệu lực');
  assert.notEqual(helperRun(['accept-reset-qa', grantFile, 'Lai-password-8', 'COMPANY_ADMIN']).status, 0, 'phản hồi đã dùng không dùng lại được');
  console.log('PASS: RC-57 — HTML cấp phép chính thức → HAKRA1 → bộ kiểm tra C# thật (khóa thử): chấp nhận, từ chối sửa/sai MST/dùng lại.');
} finally {
  await browser.close();
  rmSync(work, { recursive: true, force: true });
}
