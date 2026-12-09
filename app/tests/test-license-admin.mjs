import assert from 'node:assert/strict';
import { createCipheriv, generateKeyPairSync, pbkdf2Sync, randomBytes, verify } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchChromium } from './browser-launcher.mjs';
import { newRequest, openCompany } from '../../desktop-app/tests/ed25519-fixtures.mjs';

const source = new URL('../../desktop-app/licensing/HAK-CapPhep.html', import.meta.url);
const html = await readFile(source, 'utf8');
const officialJwk = JSON.parse(await readFile(new URL('HAK-PublicKey.jwk', source), 'utf8'));
const issuerMeta = /(<meta name="hak-issuer-key" content=")([A-Za-z0-9_-]{43})(">)/;
assert.equal(html.match(issuerMeta)?.[2], officialJwk.x);
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const jwk = publicKey.export({ format: 'jwk' });
const password = randomBytes(16).toString('hex');
const url = 'https://docs.google.com/spreadsheets/d/e/HAK_TEST/pub?output=csv';
function makeBackup() {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', pbkdf2Sync(password, salt, 600000, 32, 'sha256'), iv);
  cipher.setAAD(Buffer.from(jwk.x));
  const encrypted = Buffer.concat([cipher.update(privateKey.export({ format: 'der', type: 'pkcs8' })), cipher.final(), cipher.getAuthTag()]);
  return Buffer.from(JSON.stringify({
    format: 'hak-ed25519-issuer-v1', publicKey: jwk,
    salt: salt.toString('base64url'), iv: iv.toString('base64url'), encrypted: encrypted.toString('base64url')
  }));
}
const backup = makeBackup();

async function selectBackup(page, pass, buffer = backup, name = 'HAK-KhoaChung.hakkey') {
  await page.locator('#restoreIssuer').setInputFiles({
    name, mimeType: 'application/json', buffer
  });
  await page.locator('#restoreIssuerPassword').fill(pass);
  await page.getByRole('button', { name: 'Phục hồi cấp phép', exact: true }).click();
}

async function download(page, name, expected) {
  const [file] = await Promise.all([
    page.waitForEvent('download'), page.getByRole('button', { name, exact: true }).click()
  ]);
  assert.equal(file.suggestedFilename(), expected);
  return readFile(await file.path());
}
async function issue(page, request, publicKey) {
  await page.locator('#requestCode').fill(request.wire);
  await page.getByRole('button', { name: 'Tạo mã và file HAK' }).click();
  const file = await download(page, 'Tải file .haksetup', 'HAK-CaiDat.haksetup');
  const code = await page.locator('#replyCode').inputValue();
  assert.match(code, /^HAKA4\.[A-Za-z0-9_-]{86}$/);
  assert(verify(null, Buffer.from('hak-unlock-v4\n' + request.wire), publicKey, Buffer.from(code.slice(6), 'base64url')));
  return file;
}

const browser = await launchChromium();
const temp = await mkdtemp(path.join(tmpdir(), 'hak-license-admin-'));
try {
  const localHtml = path.join(temp, 'HAK-CapPhep.html');
  await writeFile(localHtml, html.replace(issuerMeta, (_, start, __, end) => start + jwk.x + end));
  const location = pathToFileURL(localHtml).href;
  const context = await browser.newContext({ offline: true, acceptDownloads: true });
  const official = await context.newPage();
  await official.goto(source.href);
  assert(await official.locator('#issueButton').isDisabled());
  await official.locator('#issuerDetails > summary').click();
  await selectBackup(official, password);
  await official.waitForFunction(() => document.querySelector('#restoreStatus').textContent.includes('không khớp'));
  assert(await official.locator('#issueButton').isDisabled());
  assert(!(await official.locator('#replyPanel').isVisible()));
  await official.close();

  const page = await context.newPage();
  await page.goto(location);
  const guide = page.locator('#issuerGuide');
  await guide.locator('summary').click();
  assert(await guide.getByRole('heading', { name: 'Cấp phép cho từng lần cài' }).isVisible());
  await page.locator('#integrationGuide > summary').click();
  const sharedPublicKeyUrl = 'https://raw.githubusercontent.com/saoluucvhak-pixel/HAK_AI_AGENT_CONTROL_CENTER/main/config/licensing/HAK-PublicKey.jwk';
  assert.equal(await page.getByRole('link', { name: 'Tải HAK-PublicKey.jwk chính thức' }).getAttribute('href'), sharedPublicKeyUrl);
  assert(await page.getByRole('link', { name: 'Xem mã giao thức v4' }).isVisible());
  await page.getByText('Prompt cho agent tích hợp app mới', { exact: true }).click();
  const agentPrompt = await page.getByLabel('Prompt tích hợp cấp phép HAK v4').inputValue();
  assert(agentPrompt.includes('[URL_GITHUB_APP_MUC_TIEU]'));
  assert(agentPrompt.includes(sharedPublicKeyUrl));
  assert.equal(await page.locator('#promptPublicKeyLink').getAttribute('href'), sharedPublicKeyUrl);
  assert(agentPrompt.includes(await page.locator('#promptProtocolLink').getAttribute('href')));
  assert(agentPrompt.includes('tự viết bộ tạo yêu cầu'));
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Sao chép prompt', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('#agentPromptStatus').textContent === 'Đã sao chép prompt.');
  const copiedPrompt = await page.evaluate(() => navigator.clipboard.readText());
  assert.equal(copiedPrompt.replace(/\r\n/g, '\n'), agentPrompt.replace(/\r\n/g, '\n'));
  await page.locator('#issuerDetails > summary').click();
  await selectBackup(page, password);
  await page.waitForFunction(() => document.querySelector('#issuerStatus').textContent.includes('đã mở'));
  const recoveryFilename = 'HAK-PhucHoiCapPhep.hakkey';
  assert.equal(await page.locator('#recoveryFileHelp code').textContent(), recoveryFilename);
  const downloadedBackup = await download(page, 'Tạo bản sao phục hồi cấp phép', recoveryFilename);
  assert.deepEqual(JSON.parse(downloadedBackup), JSON.parse(backup));
  assert.equal(await page.locator('#verificationFileHelp code').textContent(), 'HAK-PublicKey.jwk');
  const downloadedJwk = JSON.parse(await download(page, 'Tải khóa xác minh HAK', 'HAK-PublicKey.jwk'));
  assert.deepEqual(downloadedJwk, jwk);
  const recipient = newRequest();

  await page.locator('#requestCode').fill(recipient.wire);
  assert.match(await page.locator('#requestSummary').textContent(), /^Báo cáo ngày · Mã app com\.hakgroup\.baocaongay/);
  await page.getByRole('button', { name: 'Thêm công ty' }).click();
  await page.locator('#TenCty').fill('Công ty Thử nghiệm');
  await page.locator('#DiaChi').fill('Đắk Lắk');
  await page.locator('#PhieuCan').fill('https://docs.google.com/spreadsheets/d/HAK_TEST/edit?resourcekey=KEY_TEST#gid=123');
  await page.locator('#DNTT').fill(url);
  const shipping = 'https://docs.google.com/spreadsheets/d/HAK_SHIPPING/edit';
  await page.locator('#XuatHang').fill(shipping);
  await page.getByRole('button', { name: 'Lưu công ty' }).click();
  await page.getByRole('button', { name: 'Thêm công ty' }).click();
  await page.locator('#TenCty').fill('Công ty thứ hai');
  await page.locator('#PhieuCan').fill(url.replace('HAK_TEST', 'HAK_SECOND'));
  await page.locator('#DNTT').fill(url);
  await page.getByRole('button', { name: 'Lưu công ty' }).click();
  await page.locator('#savedCompany').selectOption({ label: 'Công ty Thử nghiệm' });

  const file = await issue(page, recipient, publicKey);
  const company = openCompany(file, publicKey, recipient);
  assert.equal(company.TenCty, 'Công ty Thử nghiệm');
  assert.equal(company.DiaChi, 'Đắk Lắk');
  const exported = 'https://docs.google.com/spreadsheets/d/HAK_TEST/export?format=csv&gid=123&resourcekey=KEY_TEST';
  assert.equal(company.PhieuCan, exported);
  assert.equal(company.XuatHang, shipping);
  assert(!file.includes(Buffer.from(exported)));
  assert(!file.includes(Buffer.from(url)));
  assert.throws(() => openCompany(file, publicKey, newRequest()), /Wrong recipient/);
  const envelope = JSON.parse(file);
  const altered = { ...envelope, body: (envelope.body[0] === 'A' ? 'B' : 'A') + envelope.body.slice(1) };
  assert.throws(() => openCompany(JSON.stringify(altered), publicKey, recipient), /Invalid signature/);
  await page.locator('#requestCode').fill(newRequest().wire);
  assert(!(await page.locator('#copyReply').isVisible()));
  assert(!(await page.locator('#downloadSetup').isVisible()));
  assert.equal(await page.locator('#replyCode').inputValue(), '');
  await page.locator('summary').filter({ hasText: /^Sao lưu và nạp danh sách công ty$/ }).click();
  const profiles = await download(page, 'Tải bản sao danh sách', 'HAK-DanhSachCongTy.json');

  // Restore the single HAK key and the company list in a fresh offline browser.
  const recovered = await (await browser.newContext({ offline: true, acceptDownloads: true })).newPage();
  await recovered.clock.install();
  await recovered.goto(location);
  await recovered.locator('#issuerDetails > summary').click();
  await selectBackup(recovered, 'wrong-password');
  await recovered.waitForFunction(() => document.querySelector('#restoreStatus').textContent.includes('Sai mật khẩu'));
  await selectBackup(recovered, password, downloadedBackup, recoveryFilename);
  await recovered.waitForFunction(() => document.querySelector('#issuerStatus').textContent.includes('đã mở'));
  await recovered.locator('summary').filter({ hasText: /^Sao lưu và nạp danh sách công ty$/ }).click();
  await recovered.locator('#importCompanies').setInputFiles({
    name: 'HAK-DanhSachCongTy.json', mimeType: 'application/json', buffer: profiles
  });
  const anotherReport = newRequest();
  await recovered.locator('#requestCode').fill(anotherReport.wire);
  await recovered.locator('#savedCompany').selectOption({ label: 'Công ty thứ hai' });
  const restoredProfile = await issue(recovered, anotherReport, publicKey);
  assert.equal(openCompany(restoredProfile, publicKey, anotherReport).TenCty, 'Công ty thứ hai');

  // A maintainer can download, fill, and import the exact template displayed on the page.
  const templateName = 'HAK-MauDanhSachCongTy.json';
  await recovered.getByText('Xem cấu trúc JSON và cách điền', { exact: true }).click();
  const sample = await download(recovered, 'Tải mẫu JSON để điền', templateName);
  const template = JSON.parse(sample);
  assert.equal(await recovered.locator('#companyTemplatePreview').textContent(), sample.toString());
  assert.equal(template.format, 'hak-company-profiles-v1');
  assert.equal(template.companies.length, 1);
  const companyInput = recovered.locator('#importCompanies');
  await companyInput.setInputFiles({ name: templateName, mimeType: 'application/json', buffer: Buffer.from('{') });
  await recovered.waitForFunction(() => document.querySelector('#companyBackupStatus').textContent.includes('chưa đúng cú pháp JSON'));
  await companyInput.setInputFiles({ name: templateName, mimeType: 'application/json', buffer: sample });
  await recovered.waitForFunction(() => document.querySelector('#companyBackupStatus').textContent.includes('Nhập tên công ty'));
  template.companies.push({ ...template.companies[0], TenCty: 'Công ty thứ hai', PhieuCan: url, DNTT: url });
  Object.assign(template.companies[0], { TenCty: 'Công ty nhập từ mẫu', PhieuCan: url, DNTT: url });
  await companyInput.setInputFiles({ name: templateName, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(template)) });
  await recovered.waitForFunction(() => document.querySelector('#companyBackupStatus').textContent.includes('Đã thêm 1 công ty'));
  assert(await recovered.locator('#savedCompany option').filter({ hasText: 'Công ty nhập từ mẫu' }).count());
  const merged = JSON.parse(await download(recovered, 'Tải bản sao danh sách', 'HAK-DanhSachCongTy.json'));
  assert.equal(merged.companies.find((entry) => entry.TenCty === 'Công ty thứ hai').PhieuCan, url.replace('HAK_TEST', 'HAK_SECOND'));

  const anotherApp = newRequest('com.hakgroup.quan-ly-kho');
  const newFile = await issue(recovered, anotherApp, publicKey);
  assert.match(await recovered.locator('#requestSummary').textContent(), /Ứng dụng chưa có tên hiển thị · Mã app com\.hakgroup\.quan-ly-kho/);
  assert(!(await recovered.locator('#companyChooser').isVisible()));
  assert.deepEqual(openCompany(newFile, publicKey, anotherApp), {});
  assert.throws(() => openCompany(newFile, publicKey, recipient), /Wrong recipient/);
  await recovered.getByRole('button', { name: 'Khóa phiên làm việc' }).click();
  assert(!(await recovered.locator('#replyPanel').isVisible()));
  assert(await recovered.locator('#unlockIssuerPassword').isVisible());
  await recovered.locator('#issueButton').click();
  await recovered.waitForFunction(() => document.querySelector('#issueStatus').textContent.includes('Nhập mật khẩu'));
  await recovered.locator('#unlockIssuerPassword').fill(password);
  await issue(recovered, anotherApp, publicKey);

  await recovered.clock.fastForward(14 * 60_000);
  await recovered.keyboard.press('Shift');
  await recovered.clock.fastForward(14 * 60_000);
  assert(await recovered.locator('#replyPanel').isVisible());
  await recovered.clock.fastForward(60_000);
  assert(!(await recovered.locator('#replyPanel').isVisible()));
  assert(await recovered.locator('#unlockIssuerPassword').isVisible());
  assert.match(await recovered.locator('#issuerStatus').textContent(), /tự khóa sau 15 phút/);

  // A lock during decryption must prevent the old operation from reopening the session.
  await recovered.evaluate(() => {
    const original = SubtleCrypto.prototype.decrypt;
    SubtleCrypto.prototype.decrypt = async function (...args) {
      SubtleCrypto.prototype.decrypt = original;
      await new Promise((resolve) => { window.hakReleaseDecrypt = resolve; });
      return original.apply(this, args);
    };
  });
  await recovered.locator('#unlockIssuerPassword').fill(password);
  await recovered.locator('#issueButton').click();
  await recovered.waitForFunction(() => typeof window.hakReleaseDecrypt === 'function');
  await recovered.getByRole('button', { name: 'Khóa phiên làm việc' }).click();
  await recovered.evaluate(() => window.hakReleaseDecrypt());
  await recovered.waitForFunction(() => !document.querySelector('#issueButton').disabled);
  assert(!(await recovered.locator('#replyPanel').isVisible()));
  assert(await recovered.locator('#unlockIssuerPassword').isVisible());

  await recovered.locator('#unlockIssuerPassword').fill(password);
  await issue(recovered, anotherApp, publicKey);
  await recovered.evaluate(() => {
    localStorage.setItem('unrelated-storage', 'keep');
    const original = File.prototype.text;
    File.prototype.text = async function (...args) {
      File.prototype.text = original;
      await new Promise((resolve) => { window.hakReleaseImport = resolve; });
      return original.apply(this, args);
    };
  });
  await companyInput.setInputFiles({ name: templateName, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(template)) });
  await recovered.waitForFunction(() => typeof window.hakReleaseImport === 'function');
  await recovered.getByRole('button', { name: 'Xóa sạch dữ liệu trên máy này' }).click();
  await recovered.evaluate(() => window.hakReleaseImport());
  await recovered.waitForFunction(() => document.querySelector('#restoreStatus').textContent.includes('Đã xóa khóa HAK'));
  assert.deepEqual(await recovered.evaluate(() => [localStorage.getItem('hak-ed25519-issuer-v1'),
    localStorage.getItem('hak-company-profiles-v1'), localStorage.getItem('unrelated-storage')]), [null, null, 'keep']);
  assert(await recovered.locator('#issueButton').isDisabled());
  assert(!(await recovered.locator('#replyPanel').isVisible()));
  assert.equal(await recovered.locator('#savedCompany option').count(), 1);
  await recovered.reload();
  assert(await recovered.locator('#issueButton').isDisabled());
  assert.equal(await recovered.locator('#savedCompany option').count(), 1);

  console.log('PASS: one offline issuer, encrypted key recovery, multiple apps and device-specific encrypted profiles.');
} finally {
  await browser.close();
  await rm(temp, { recursive: true, force: true });
}
