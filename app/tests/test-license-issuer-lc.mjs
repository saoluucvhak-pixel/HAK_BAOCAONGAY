// Kiểm tra phía ISSUER chính thức (desktop-app/licensing/HAK-CapPhep-MoiApp.html) cho các tiêu chí LC còn PARTIAL/NOT_RUN:
// LC-02/03 (HAK4 sai encoding/độ dài/product → không ký), LC-05 (MST), LC-09 (import lại), LC-10 (thiếu trường), LC-12 (URL Sheets),
// LC-13 (hạn theo giờ Việt Nam), LC-25 (reload cần mật khẩu), LC-28 (restore .hakkey), LC-29 (không tự sinh khóa mới),
// LC-30 (lỗi ghi sổ không báo thành công), LC-31 (nhiều tab), LC-32 (sao lưu danh mục), LC-34 (không thực thi nội dung nhập, không tải mạng),
// LC-40 (Chromium: Web Crypto, reload, mất storage). Chromium thật, offline, khóa thử do test sinh (không phải khóa HAK).
import assert from 'node:assert/strict';
import { createCipheriv, generateKeyPairSync, pbkdf2Sync, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launchChromium } from './browser-launcher.mjs';
import { newRequest, openCompany } from '../../desktop-app/tests/ed25519-fixtures.mjs';

const sourcePath = path.resolve(fileURLToPath(new URL('../../desktop-app/licensing/HAK-CapPhep-MoiApp.html', import.meta.url)));
const pageUrl = pathToFileURL(sourcePath).href;
const html = await readFile(sourcePath, 'utf8');
const VAULT = 'hak-ed25519-issuer-v1', LEDGER = 'hak-issue-ledger-v1', PROFILES = 'hak-company-profiles-v1';
const sheet = (name) => 'https://docs.google.com/spreadsheets/d/e/' + name + '/pub?output=csv';
const company = {
  TenCty: 'Công ty Thử nghiệm', DiaChi: 'Đắk Lắk', MST: '0401447476', SDT: '0255 3 888 888', DiaChiThuMua: 'Krông Pắc',
  MaHS: '4401220090', PhieuCan: sheet('PHIEUCAN'), DNTT: sheet('DNTT')
};

function makeVault(password, { publicOf, aadOf, mutate } = {}) {
  const pair = generateKeyPairSync('ed25519');
  const jwk = (publicOf ?? pair.publicKey).export({ format: 'jwk' });
  const salt = randomBytes(16), iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', pbkdf2Sync(password, salt, 600000, 32, 'sha256'), iv);
  cipher.setAAD(Buffer.from(aadOf ?? jwk.x));
  const encrypted = Buffer.concat([cipher.update(pair.privateKey.export({ format: 'der', type: 'pkcs8' })), cipher.final(), cipher.getAuthTag()]);
  const vault = { format: VAULT, publicKey: jwk, salt: salt.toString('base64url'), iv: iv.toString('base64url'), encrypted: encrypted.toString('base64url') };
  if (mutate) mutate(vault);
  return { pair, jwk, vault };
}
const buffer = (value) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value));

const browser = await launchChromium();
const contexts = [];
async function newContext() {
  const context = await browser.newContext({ offline: true, acceptDownloads: true });
  context.external = [];
  context.on('request', (request) => { if (!/^(file|data|blob|about):/.test(request.url())) context.external.push(request.url()); });
  contexts.push(context);
  return context;
}
async function open(context) {
  const page = await context.newPage();
  page.downloads = 0;
  page.on('download', () => { page.downloads++; });
  page.errors = [];
  page.on('pageerror', (error) => page.errors.push(error.message));
  await page.goto(pageUrl);
  return page;
}
const stored = (page, key) => page.evaluate((k) => localStorage.getItem(k), key);
async function restoreKey(page, backup, password) {
  if (!(await page.evaluate(() => document.querySelector('#issuerDetails').open))) await page.locator('#issuerDetails > summary').click();
  await page.locator('#restoreIssuer').setInputFiles({ name: 'HAK-KhoaChung.hakkey', mimeType: 'application/json', buffer: buffer(backup) });
  await page.locator('#restoreIssuerPassword').fill(password);
  await page.getByRole('button', { name: 'Khôi phục khóa', exact: true }).click();
}
async function restoreOk(page, backup, password) {
  await restoreKey(page, backup, password);
  await page.waitForFunction(() => document.querySelector('#issuerStatus').textContent.includes('đã mở'));
}
async function fillCompany(page, values = company) {
  await page.getByRole('button', { name: 'Thêm công ty', exact: true }).click();
  for (const [field, value] of Object.entries(values)) await page.locator('#' + field).fill(value);
}
async function saveCompany(page, name) {
  await page.locator('#saveCompany').click();
  await page.waitForFunction((text) => document.querySelector('#issueStatus').textContent.includes(text), name ?? 'Đã lưu');
}
async function setStatus(page, selector, text = '') {
  await page.evaluate(([s, t]) => { const status = document.querySelector(s); status.textContent = t; status.classList.remove('error'); }, [selector, text]);
}
/** Cấp: trả về nội dung .haksetup. */
async function issue(page, request) {
  await page.locator('#requestCode').fill(request.wire);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Tạo mã và file HAK', exact: true }).click()]);
  assert.equal(file.suggestedFilename(), 'HAK-CaiDat.haksetup');
  assert.match(await page.locator('#replyCode').inputValue(), /^HAKA4\.[A-Za-z0-9_-]{86}$/);
  return readFile(await file.path());
}
/** Bị từ chối: có thông báo lỗi khớp mẫu, không lộ mã trả lời, không tải file. */
async function refused(page, request, pattern, why = '') {
  await setStatus(page, '#issueStatus');
  const before = page.downloads;
  await page.locator('#requestCode').fill(request.wire ?? request);
  await page.getByRole('button', { name: 'Tạo mã và file HAK', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('#issueStatus').classList.contains('error'));
  assert.match(await page.locator('#issueStatus').textContent(), pattern, why);
  assert.equal(await page.locator('#replyCode').inputValue(), '', 'Bị từ chối thì không được lộ mã trả lời. ' + why);
  await page.waitForTimeout(30);
  assert.equal(page.downloads, before, 'Bị từ chối thì không được tải file. ' + why);
}
const results = [];
const note = (id, text) => results.push(id + ': ' + text);

try {
  // ---- LC-29, LC-25, LC-40: không tự sinh khóa; reload/mất storage cần mật khẩu hoặc nạp lại ----
  {
    const context = await newContext();
    const page = await open(context);
    assert.equal(await page.evaluate(() => Boolean(crypto.subtle)), true, 'Chromium có Web Crypto (LC-40)');
    assert.equal(await page.evaluate(async () => { try { await crypto.subtle.generateKey('Ed25519', false, ['sign']); return true; } catch { return false; } }), true);
    assert.equal(await stored(page, VAULT), null, 'Mở trang lần đầu không được tạo khóa.');
    await fillCompany(page);
    await saveCompany(page);
    await refused(page, newRequest(), /Tạo khóa chung HAK hoặc nạp bản sao/, 'chưa có khóa');
    assert.equal(await stored(page, VAULT), null, 'Cấp phép khi chưa có khóa không được sinh khóa âm thầm.');

    // Tab thứ hai mở khi chưa có khóa; tab đầu tạo khóa; tab hai không được ghi đè khóa đã có (LC-31/LC-29).
    const second = await open(context);
    await page.locator('#issuerDetails > summary').click();
    await page.locator('#newIssuerPassword').fill('mat-khau-ngan');
    await page.locator('#repeatIssuerPassword').fill('khac-mat-khau-nhe');
    await page.getByRole('button', { name: 'Tạo khóa chung', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('#issuerStatus').classList.contains('error'));
    assert.equal(await stored(page, VAULT), null, 'Mật khẩu ngắn/không khớp: không tạo khóa.');
    const password = randomBytes(12).toString('hex');
    await page.locator('#newIssuerPassword').fill(password);
    await page.locator('#repeatIssuerPassword').fill(password);
    const [created] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Tạo khóa chung', exact: true }).click()]);
    assert.equal(created.suggestedFilename(), 'HAK-KhoaChung.hakkey');
    const vaultA = await stored(page, VAULT);
    assert(vaultA);
    await second.locator('#issuerDetails > summary').click();
    const other = randomBytes(12).toString('hex');
    await second.locator('#newIssuerPassword').fill(other);
    await second.locator('#repeatIssuerPassword').fill(other);
    await second.getByRole('button', { name: 'Tạo khóa chung', exact: true }).click();
    await second.waitForFunction(() => document.querySelector('#issuerStatus').classList.contains('error'));
    assert.match(await second.locator('#issuerStatus').textContent(), /Máy đã lưu khóa HAK/);
    assert.equal(await stored(second, VAULT), vaultA, 'Tab thứ hai không được ghi đè khóa đã có.');
    await second.close();

    // Reload: khóa còn trong storage nhưng phải nhập lại mật khẩu mới ký được (LC-25).
    await page.reload();
    assert.equal(await stored(page, VAULT), vaultA);
    assert.equal(await page.locator('#unlockIssuerLabel').isVisible(), true, 'Sau reload phải đòi mật khẩu mở khóa.');
    await page.locator('#expiry').fill(await page.evaluate(() => new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)));
    await fillCompany(page);
    await refused(page, newRequest(), /Nhập mật khẩu mở khóa/, 'sau reload, không mật khẩu');
    await page.locator('#unlockIssuerPassword').fill('sai-mat-khau-12345');
    await refused(page, newRequest(), /Sai mật khẩu/, 'sau reload, sai mật khẩu');
    await page.locator('#unlockIssuerPassword').fill(password);
    await issue(page, newRequest());
    assert.equal(await page.locator('#unlockIssuerLabel').isVisible(), false, 'Đúng mật khẩu: khóa mở trong phiên.');
    note('LC-25', 'reload → vault còn nhưng phải nhập lại mật khẩu (thiếu: không có nút khóa tay và không có tự khóa theo thời gian trong HTML)');

    // Mất storage: không có khóa mới nào được sinh; cấp phép bị từ chối cho đến khi nạp lại .hakkey (LC-29).
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.waitForTimeout(100);
    assert.equal(await stored(page, VAULT), null, 'Mất storage + reload: không được tự sinh khóa mới.');
    assert.equal(await page.locator('#initializeIssuer').isVisible() || await page.locator('#issuerDetails').isVisible(), true);
    assert.equal(await page.evaluate(() => document.querySelector('#issuerDetails').open), false, 'Không tự mở/tạo khóa.');
    await fillCompany(page);
    await refused(page, newRequest(), /Tạo khóa chung HAK hoặc nạp bản sao/, 'mất storage');
    assert.equal(await stored(page, VAULT), null);
    assert.deepEqual(page.errors, []);
    note('LC-29', 'chưa có khóa / mất storage: cấp phép bị từ chối, không có khóa nào được sinh, tab thứ hai không ghi đè khóa');
    note('LC-40', 'Chromium (Playwright, Linux): Web Crypto Ed25519/X25519, reload và mất storage; chưa chạy Edge/Chrome cài trên Windows');
  }

  // ---- LC-28: restore .hakkey ----
  {
    const context = await newContext();
    const page = await open(context);
    const password = randomBytes(12).toString('hex');
    const good = makeVault(password);
    const other = makeVault(randomBytes(12).toString('hex'));
    const bad = [
      ['sai mật khẩu', good.vault, 'sai-mat-khau-12345', /Sai mật khẩu/],
      ['khóa công khai bị thay (AAD)', { ...good.vault, publicKey: other.jwk }, password, /Sai mật khẩu/],
      ['khóa công khai khớp AAD nhưng không khớp khóa riêng', makeVault(password, { publicOf: other.pair.publicKey }).vault, password, /Sai mật khẩu/],
      ['ciphertext bị lật bit', { ...good.vault, encrypted: (good.vault.encrypted[0] === 'A' ? 'B' : 'A') + good.vault.encrypted.slice(1) }, password, /Sai mật khẩu/],
      ['ciphertext bị cắt', { ...good.vault, encrypted: good.vault.encrypted.slice(0, -8) }, password, /Sai mật khẩu|không hợp lệ/],
      ['sai định dạng', { ...good.vault, format: 'hak-ed25519-issuer-v2' }, password, /không hợp lệ/],
      ['lộ khóa riêng trong publicKey', { ...good.vault, publicKey: { ...good.jwk, d: 'AAAA' } }, password, /không hợp lệ/],
      ['salt sai độ dài', { ...good.vault, salt: 'AAAA' }, password, /không hợp lệ/],
      ['iv sai độ dài', { ...good.vault, iv: 'AAAA' }, password, /không hợp lệ/],
      ['không phải JSON', 'không phải json', password, /./],
      ['quá 8 KB', { ...good.vault, padding: 'x'.repeat(9000) }, password, /Chỉ nạp bản sao hợp lệ/]
    ];
    for (const [name, backup, pw, pattern] of bad) {
      await restoreKey(page, backup, pw);
      await page.waitForFunction(() => document.querySelector('#issuerStatus').classList.contains('error'));
      assert.match(await page.locator('#issuerStatus').textContent(), pattern, name);
      assert.equal(await stored(page, VAULT), null, name + ': không được lưu khóa nào.');
      await setStatus(page, '#issuerStatus');
    }
    await restoreOk(page, good.vault, password);
    assert.deepEqual(JSON.parse(await stored(page, VAULT)), good.vault, 'Khôi phục hợp lệ lưu đúng bản sao.');
    assert.equal(await page.locator('#restoreIssuerForm').isHidden(), true, 'Đã có khóa: không còn form khôi phục để ghi đè.');
    await page.reload();
    assert.deepEqual(JSON.parse(await stored(page, VAULT)), good.vault);
    note('LC-28', 'restore hợp lệ OK; 11 biến thể sai (mật khẩu, khóa công khai, AAD, bit, cắt, định dạng, d, salt, iv, không JSON, >8 KB) bị chặn và không ghi vault; đã có khóa thì không còn form khôi phục');
  }

  // ---- Các bước dùng chung: một issuer đã mở ----
  const password = randomBytes(12).toString('hex');
  const { pair, vault } = makeVault(password);
  const issuerContext = await newContext();
  const page = await open(issuerContext);
  await restoreOk(page, vault, password);
  await fillCompany(page);
  await saveCompany(page);

  // ---- LC-02/03: HAK4 sai encoding/độ dài/product → không ký ----
  {
    const base = JSON.parse(Buffer.from(newRequest().wire.slice(5), 'base64url'));
    const wire = (body, raw) => ({ wire: 'HAK4.' + (raw ?? Buffer.from(JSON.stringify(body)).toString('base64url')) });
    await refused(page, wire({ ...base, machine: Buffer.alloc(15).toString('base64url') }), /không hợp lệ/, 'machine 15 byte');
    await refused(page, wire({ ...base, nonce: Buffer.alloc(17).toString('base64url') }), /không hợp lệ/, 'nonce 17 byte');
    await refused(page, wire({ ...base, key: Buffer.alloc(31).toString('base64url') }), /không hợp lệ/, 'key 31 byte');
    await refused(page, wire({ ...base, machine: '***' }), /không hợp lệ/, 'machine sai base64url');
    await refused(page, wire(null, Buffer.from([0xff, 0xfe, 0xfd]).toString('base64url')), /./, 'UTF-8 hỏng');
    await refused(page, wire(null, Buffer.from('không phải json').toString('base64url')), /./, 'không phải JSON');
    await refused(page, wire({ ...base, pad: 'x'.repeat(1200) }), /Dán mã yêu cầu HAK4/, 'vượt 1024 ký tự');
    await refused(page, { wire: 'HAK3.' + newRequest().wire.slice(5) }, /Dán mã yêu cầu HAK4/, 'sai tiền tố');
    await refused(page, wire({ ...base, product: 'com.hakgroup.quan-ly-kho' }), /chưa nằm trong danh mục/, 'product ngoài danh mục');
    await refused(page, wire({ ...base, product: 'com.example.baocaongay' }), /không thuộc HAK/, 'product ngoài HAK');
    await refused(page, wire({ ...base, product: 'com.hakgroup.BAOCAONGAY' }), /không thuộc HAK/, 'product sai chữ hoa');
    await refused(page, wire({ ...base, product: undefined }), /không thuộc HAK/, 'thiếu product');
    note('LC-02/LC-03', 'issuer không ký HAK4 sai độ dài machine/nonce/key, sai base64url, UTF-8 hỏng, không JSON, >1024 ký tự, sai tiền tố, product ngoài danh mục/ngoài HAK/sai dạng/thiếu');
  }

  // ---- LC-05: MST canonical ----
  {
    const cases = [['0401447476', '0401447476'], ['0401447476-001', '0401447476-001'], ['0401447476001', '0401447476-001'],
      [' 0401 447 476 ', '0401447476'], ['0012345678', '0012345678'], ['0012345678.001', '0012345678-001']];
    for (const [input, expected] of cases) {
      await page.locator('#MST').fill(input);
      const recipient = newRequest();
      assert.equal(openCompany(await issue(page, recipient), pair.publicKey, recipient).MST, expected, 'MST ' + input);
    }
    for (const bad of ['123456789', '04014474760', '0401447476-01', '0401447476/001', 'abcdefghij', '04014474760011', '０４０１４４７４７６']) {
      await page.locator('#MST').fill(bad);
      await refused(page, newRequest(), /Mã số thuế không đúng định dạng/, 'MST ' + bad);
    }
    await page.locator('#MST').fill(company.MST);
    note('LC-05', 'issuer: 10 số, 10-3, 13 số liền, khoảng trắng/chấm được chuẩn hóa; số 0 đầu giữ nguyên; 9/11/14 số, chữ, "/", số full-width bị từ chối (giá trị đọc lại từ .haksetup đã giải mã)');
  }

  // ---- LC-10: thiếu trường bắt buộc ----
  {
    for (const [field, pattern] of [['TenCty', /Nhập tên công ty/], ['DiaChi', /Nhập Địa chỉ công ty/], ['SDT', /Nhập Số điện thoại/], ['DiaChiThuMua', /Nhập Địa chỉ thu mua/],
      ['MaHS', /Nhập Mã HS/], ['MST', /Nhập Mã số thuế/], ['PhieuCan', /Link Google Sheets phiếu cân|Nhập liên kết Google Sheets/], ['DNTT', /Nhập liên kết Google Sheets/]]) {
      await page.locator('#' + field).fill('');
      await refused(page, newRequest(), pattern, 'thiếu ' + field);
      await page.locator('#' + field).fill(company[field]);
    }
    await page.locator('#SDT').fill('123');
    await refused(page, newRequest(), /Số điện thoại không hợp lệ/, 'SDT ngắn');
    await page.locator('#SDT').fill(company.SDT);
    await page.locator('#MaHS').fill('44012200');
    await refused(page, newRequest(), /Mã HS không đúng định dạng/, 'MaHS 8 số');
    await page.locator('#MaHS').fill(company.MaHS);
    // Ứng dụng khác (Xuất hàng) không bắt buộc Địa chỉ thu mua / Sheets, nhưng vẫn cần tên, MST, MaHS.
    await page.locator('#DiaChiThuMua').fill('');
    const shipping = newRequest('com.hakgroup.xuathang');
    assert.equal(openCompany(await issue(page, shipping), pair.publicKey, shipping).TenCty, company.TenCty);
    await page.locator('#DiaChiThuMua').fill(company.DiaChiThuMua);
    note('LC-10', 'issuer: thiếu tên, địa chỉ, MST, SDT (và quá ngắn), Địa chỉ thu mua, MaHS (và sai độ dài), Phiếu cân, DNTT đều bị từ chối, không ký');
  }

  // ---- LC-12: URL Google Sheets ----
  {
    const bad = {
      'http (sai scheme)': 'http://docs.google.com/spreadsheets/d/e/X/pub?output=csv',
      'sai host': 'https://evil.example/spreadsheets/d/e/X/pub?output=csv',
      'host giả bằng @': 'https://docs.google.com@evil.example/spreadsheets/d/e/X/pub?output=csv',
      'có user:pass': 'https://user:pw@docs.google.com/spreadsheets/d/e/X/pub?output=csv',
      'ký tự nguy hiểm': 'https://docs.google.com/spreadsheets/d/e/X/pub?output=csv&a=\'x',
      'sai path (document)': 'https://docs.google.com/document/d/X/edit',
      'pub không output=csv': 'https://docs.google.com/spreadsheets/d/e/X/pub?output=html',
      'edit thiếu gid': 'https://docs.google.com/spreadsheets/d/X/edit',
      'gid không phải số': 'https://docs.google.com/spreadsheets/d/X/edit#gid=abc',
      'không phải URL': 'khong-phai-url'
    };
    for (const [name, url] of Object.entries(bad)) {
      await page.locator('#PhieuCan').fill(url);
      await refused(page, newRequest(), /Chỉ dùng liên kết Google Sheets|Dùng link Google Sheets|gid|Nhập liên kết Google Sheets/, name);
    }
    await page.locator('#PhieuCan').fill('https://docs.google.com/spreadsheets/d/ABC_123/edit#gid=456');
    const recipient = newRequest();
    assert.equal(openCompany(await issue(page, recipient), pair.publicKey, recipient).PhieuCan, 'https://docs.google.com/spreadsheets/d/ABC_123/export?format=csv&gid=456',
      'Link /edit#gid được đổi thành link xuất CSV đúng tab.');
    await page.locator('#PhieuCan').fill(company.PhieuCan);
    note('LC-12', 'issuer: sai scheme/host/userinfo/ký tự nguy hiểm/path/output/thiếu gid/gid không số đều bị từ chối; /edit#gid=456 → export?format=csv&gid=456');
  }

  // ---- LC-13: hạn theo giờ Việt Nam ----
  {
    const vnDay = (offsetDays) => new Date(Date.now() + 7 * 3600000 + offsetDays * 86400000).toISOString().slice(0, 10);
    const setExpiry = (value) => page.evaluate((v) => { document.querySelector('#expiry').value = v; }, value);
    await setExpiry(vnDay(-1));
    await refused(page, newRequest(), /Ngày hết hạn phải ở trong tương lai/, 'hôm qua');
    await setExpiry('2020-01-01');
    await refused(page, newRequest(), /Ngày hết hạn phải ở trong tương lai/, '2020');
    for (const offset of [0, 1, 400]) {
      const day = vnDay(offset);
      await setExpiry(day);
      const recipient = newRequest();
      const file = JSON.parse(await issue(page, recipient));
      const body = JSON.parse(Buffer.from(file.body, 'base64url'));
      assert.equal(body.expiresAt, Date.parse(day + 'T23:59:59+07:00') / 1000, 'hết hạn 23:59:59 giờ Việt Nam của ngày ' + day);
      assert(body.expiresAt > body.issuedAt && Math.abs(body.issuedAt - Date.now() / 1000) < 120);
    }
    note('LC-13', 'issuer: hôm qua/2020 bị từ chối; hôm nay/ngày mai/+400 ngày được cấp với expiresAt = 23:59:59 +07:00 của ngày chọn (đọc từ .haksetup); verifier C#: expired.haklic bị từ chối (windows-installer-upgrade.mjs, mã 31)');
  }

  // ---- LC-06/07/08: tên công ty, đổi tên giữ sổ ----
  {
    await page.evaluate(() => { document.querySelector('#expiry').value = new Date(Date.now() + 7 * 3600000 + 30 * 86400000).toISOString().slice(0, 10); });
    await page.getByRole('button', { name: 'Thêm công ty', exact: true }).click();
    for (const [field, value] of Object.entries({ ...company, TenCty: 'công ty thử nghiệm' })) await page.locator('#' + field).fill(value);
    await page.locator('#saveCompany').click();
    await page.waitForFunction(() => document.querySelector('#issueStatus').classList.contains('error'));
    assert.match(await page.locator('#issueStatus').textContent(), /Tên này đã có trong danh sách/, 'Trùng tên (không phân biệt hoa/thường) bị chặn.');
    // Đổi tên cùng MST: chọn công ty cũ, đổi tên, lưu → danh sách còn một bản ghi, sổ phát hành giữ lịch sử tên cũ.
    await page.locator('#savedCompany').selectOption({ label: 'Công ty Thử nghiệm' });
    await page.locator('#TenCty').fill('Công ty Thử nghiệm (đổi tên)');
    await page.locator('#saveCompany').click();
    await page.waitForFunction(() => document.querySelector('#issueStatus').textContent.includes('đổi tên'));
    const list = JSON.parse(await stored(page, PROFILES)).companies;
    assert.deepEqual(list.map((entry) => entry.TenCty), ['Công ty Thử nghiệm (đổi tên)']);
    assert.equal(list[0].MST, company.MST);
    const recipient = newRequest();
    assert.equal(openCompany(await issue(page, recipient), pair.publicKey, recipient).TenCty, 'Công ty Thử nghiệm (đổi tên)');
    const ledger = JSON.parse(await stored(page, LEDGER));
    assert(ledger.some((entry) => entry.company === 'Công ty Thử nghiệm' && entry.mst === company.MST), 'Lịch sử với tên cũ còn nguyên.');
    assert(ledger.some((entry) => entry.company === 'Công ty Thử nghiệm (đổi tên)' && entry.mst === company.MST), 'Lần cấp mới ghi tên mới cùng MST.');
    await page.locator('#TenCty').fill(company.TenCty);
    await page.locator('#saveCompany').click();
    await page.waitForFunction(() => document.querySelector('#issueStatus').textContent.includes('Đã lưu Công ty Thử nghiệm.'));
    note('LC-08', 'issuer: đổi tên cùng MST giữ một hồ sơ, sổ phát hành giữ cả tên cũ lẫn tên mới theo MST; trùng tên (không phân biệt hoa/thường) bị chặn');
  }

  // ---- LC-30: lỗi ghi sổ không báo thành công ----
  {
    const entries = async () => JSON.parse(await stored(page, LEDGER)).length;
    const before = await entries();
    await page.evaluate((key) => {
      window.__setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) { if (name === key) throw new DOMException('quota', 'QuotaExceededError'); return window.__setItem.call(this, name, value); };
    }, LEDGER);
    await refused(page, newRequest(), /quota|đầy|QuotaExceeded|./, 'lỗi ghi sổ');
    assert.equal(await entries(), before, 'Lỗi ghi sổ: sổ không đổi.');
    assert.equal(await page.locator('#replyPanel').isHidden(), true, 'Lỗi ghi sổ: không hiện mã trả lời.');
    assert.doesNotMatch(await page.locator('#issueStatus').textContent(), /Đã cấp cho/, 'Lỗi ghi sổ: không báo thành công.');
    await page.evaluate(() => { Storage.prototype.setItem = window.__setItem; });
    await issue(page, newRequest());
    assert.equal(await entries(), before + 1, 'Hết lỗi: ghi sổ lại và cấp được.');
    // Cấp bị từ chối không ghi sổ.
    await page.locator('#MST').fill('1');
    await refused(page, newRequest(), /Mã số thuế/, 'MST sai');
    await page.locator('#MST').fill(company.MST);
    assert.equal(await entries(), before + 1, 'Chỉ lần cấp thành công được ghi sổ.');
    note('LC-30', 'issuer: ghi sổ (localStorage) ném lỗi → không hiện mã, không tải file, không báo "Đã cấp", sổ không đổi; ghi sổ xảy ra TRƯỚC khi trả mã. Sổ vẫn là danh sách localStorage, chưa là journal giao dịch');
  }

  // ---- LC-31: hai tab cùng cấp phép đồng thời, lưu công ty xen kẽ ----
  {
    const tabB = await open(issuerContext);
    const base = JSON.parse(await stored(page, LEDGER)).length;
    await tabB.locator('#unlockIssuerPassword').fill(password);
    await tabB.getByRole('button', { name: 'Thêm công ty', exact: true }).click();
    for (const [field, value] of Object.entries({ ...company, TenCty: 'Công ty Tab B', MST: '0100000001' })) await tabB.locator('#' + field).fill(value);
    await saveCompany(tabB, 'Công ty Tab B');
    await page.locator('#newCompany').click();
    for (const [field, value] of Object.entries({ ...company, TenCty: 'Công ty Tab A', MST: '0100000002' })) await page.locator('#' + field).fill(value);
    await saveCompany(page, 'Công ty Tab A');
    const names = JSON.parse(await stored(page, PROFILES)).companies.map((entry) => entry.TenCty).sort();
    assert.deepEqual(names, ['Công ty Thử nghiệm', 'Công ty Tab A', 'Công ty Tab B'].sort(), 'Lưu xen kẽ hai tab không mất công ty nào.');
    const [requestA, requestB] = [newRequest(), newRequest()];
    await page.locator('#requestCode').fill(requestA.wire);
    await tabB.locator('#requestCode').fill(requestB.wire);
    await Promise.all([
      Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Tạo mã và file HAK', exact: true }).click()]),
      Promise.all([tabB.waitForEvent('download'), tabB.getByRole('button', { name: 'Tạo mã và file HAK', exact: true }).click()])
    ]);
    const ledger = JSON.parse(await stored(page, LEDGER));
    assert.equal(ledger.length, base + 2, 'Hai lần cấp đồng thời từ hai tab: sổ có đủ hai dòng.');
    const nonces = (request) => JSON.parse(Buffer.from(request.wire.slice(5), 'base64url')).nonce;
    assert(ledger.some((entry) => entry.id === nonces(requestA)) && ledger.some((entry) => entry.id === nonces(requestB)));
    assert.equal(await stored(tabB, VAULT), await stored(page, VAULT), 'Khóa không đổi.');
    await tabB.close();
    note('LC-31', 'Chromium, hai tab cùng origin: lưu công ty xen kẽ không mất bản ghi; hai lần cấp đồng thời đều vào sổ; tab thứ hai không ghi đè khóa. Giới hạn: đọc-sửa-ghi localStorage đồng bộ, không có khóa liên tab/BroadcastChannel; chưa thử nhiều trình duyệt/tiến trình');
  }

  // ---- LC-09, LC-32: sao lưu/import danh mục không đổi khóa, không nhân bản; file hỏng không ghi đè ----
  {
    await page.locator('summary').filter({ hasText: /^Sao lưu danh sách công ty$/ }).click();
    const [listFile] = await Promise.all([page.waitForEvent('download'), page.locator('#exportCompanies').click()]);
    const listText = await readFile(await listFile.path(), 'utf8');
    const [ledgerFile] = await Promise.all([page.waitForEvent('download'), page.locator('#exportLedger').click()]);
    const ledgerText = await readFile(await ledgerFile.path(), 'utf8');
    assert.equal(JSON.parse(ledgerText).entries.length, JSON.parse(await stored(page, LEDGER)).length);
    assert(!ledgerText.includes(password) && !listText.includes(password) && !ledgerText.includes(vault.encrypted) && !listText.includes(vault.encrypted), 'Xuất danh mục/sổ không chứa khóa hay mật khẩu.');
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('input[type=file]')].map((input) => input.id).sort()), ['importCompanies', 'restoreIssuer'],
      'Chỉ có nhập danh sách công ty và khôi phục khóa; không có nhập sổ phát hành.');

    // HTML mới (storage trống): nhập danh sách → có công ty, vẫn không có khóa.
    const fresh = await open(await newContext());
    await fresh.locator('summary').filter({ hasText: /^Sao lưu danh sách công ty$/ }).click();
    await fresh.locator('#importCompanies').setInputFiles({ name: 'HAK-DanhSachCongTy.json', mimeType: 'application/json', buffer: Buffer.from(listText) });
    await fresh.waitForFunction(() => document.querySelector('#issueStatus').textContent.includes('Đã thêm'));
    assert.match(await fresh.locator('#issueStatus').textContent(), /Đã thêm 3 công ty/);
    assert.equal(await stored(fresh, VAULT), null, 'Nhập danh sách không sinh/đổi khóa.');
    assert.equal(await stored(fresh, LEDGER), null, 'Nhập danh sách không khôi phục sổ phát hành (giới hạn).');
    // Nhập lại cùng file: không nhân bản (LC-09).
    const snapshot = await stored(fresh, PROFILES);
    await fresh.locator('#importCompanies').setInputFiles({ name: 'again.json', mimeType: 'application/json', buffer: Buffer.from(listText) });
    await fresh.waitForFunction(() => document.querySelector('#issueStatus').textContent.includes('Đã thêm 0'));
    assert.equal(await stored(fresh, PROFILES), snapshot, 'Nhập lại cùng file không đổi danh sách.');
    // File hỏng/vượt giới hạn/không hợp lệ: không ghi đè (LC-09).
    const parsed = JSON.parse(listText);
    const oversized = Buffer.concat([Buffer.from(listText), Buffer.alloc(5 * 1024 * 1024, 0x20)]);
    const badFiles = {
      'không phải JSON': Buffer.from('{hỏng'),
      'sai format': buffer({ ...parsed, format: 'khac' }),
      'trùng tên trong file': buffer({ ...parsed, companies: [...parsed.companies, parsed.companies[0]] }),
      'công ty thiếu tên': buffer({ ...parsed, companies: [{ ...parsed.companies[0], TenCty: '' }] }),
      'URL Sheets sai trong file': buffer({ ...parsed, companies: [{ ...parsed.companies[0], TenCty: 'Mới', HDNCC: 'http://evil.example/x' }] }),
      'trường không phải chuỗi': buffer({ ...parsed, companies: [{ ...parsed.companies[0], TenCty: 'Mới', MST: { a: 1 } }] }),
      'vượt 5 MB': oversized
    };
    for (const [name, content] of Object.entries(badFiles)) {
      await setStatus(fresh, '#issueStatus');
      await fresh.locator('#importCompanies').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: content });
      await fresh.waitForFunction(() => document.querySelector('#issueStatus').classList.contains('error'));
      assert.equal(await stored(fresh, PROFILES), snapshot, name + ': không được ghi đè danh sách.');
    }
    // Import vào HTML đã có khóa và công ty trùng tên khác dữ liệu: giữ dữ liệu đang lưu, khóa không đổi.
    const keep = await open(await newContext());
    const keeper = makeVault(password);
    await restoreOk(keep, keeper.vault, password);
    await keep.evaluate((payload) => localStorage.setItem('hak-company-profiles-v1', payload), JSON.stringify({ format: PROFILES, companies: [{ ...parsed.companies[0], DiaChi: 'Địa chỉ riêng' }] }));
    await keep.reload();
    const keptVault = await stored(keep, VAULT);
    await keep.locator('summary').filter({ hasText: /^Sao lưu danh sách công ty$/ }).click();
    await keep.locator('#importCompanies').setInputFiles({ name: 'HAK-DanhSachCongTy.json', mimeType: 'application/json', buffer: Buffer.from(listText) });
    await keep.waitForFunction(() => document.querySelector('#issueStatus').textContent.includes('Đã thêm'));
    const merged = JSON.parse(await stored(keep, PROFILES)).companies;
    assert.equal(merged.length, 3);
    assert.equal(merged.find((entry) => entry.TenCty === parsed.companies[0].TenCty).DiaChi, 'Địa chỉ riêng', 'Công ty trùng tên giữ dữ liệu đang lưu.');
    assert.equal(await stored(keep, VAULT), keptVault, 'Nhập danh sách không đổi khóa.');
    note('LC-09', 'issuer: nhập lại cùng file không nhân bản (thêm 0); JSON hỏng, sai format, trùng tên, thiếu tên, URL sai, kiểu sai, >5 MB đều không ghi đè danh sách');
    note('LC-32', 'issuer: xuất/nhập danh sách công ty không đổi/không sinh khóa, công ty trùng tên giữ dữ liệu cũ, xuất không chứa khóa/mật khẩu. GIỚI HẠN: sổ phát hành chỉ xuất được, không có chức năng nhập lại → chuyển HTML/máy thì lịch sử chỉ còn ở file đã tải');
  }

  // ---- LC-34: không thực thi nội dung nhập, không tải script/mạng ----
  {
    const payload = '<img src=x onerror="window.__pwned=1">';
    const target = await open(await newContext());
    const profile = { ...company, TenCty: payload, DiaChi: '<script>window.__pwned=2</script>' };
    await target.locator('summary').filter({ hasText: /^Sao lưu danh sách công ty$/ }).click();
    await target.locator('#importCompanies').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: buffer({ format: PROFILES, companies: [profile] }) });
    await target.waitForFunction(() => document.querySelector('#issueStatus').textContent.includes('Đã thêm 1'));
    await target.locator('#savedCompany').selectOption({ index: 1 });
    await target.locator('#requestCode').fill('HAK4.' + Buffer.from(JSON.stringify({ product: payload })).toString('base64url'));
    await target.locator('#requestCode').fill('HAKR1.' + Buffer.from(payload).toString('base64url'));
    await target.waitForTimeout(100);
    assert.equal(await target.evaluate(() => window.__pwned), undefined, 'Nội dung nhập không được thực thi.');
    assert.equal(await target.evaluate(() => document.querySelectorAll('img, iframe, object, embed').length), 0, 'Không có phần tử nguy hiểm trong DOM.');
    assert.equal(await target.locator('#TenCty').inputValue(), payload, 'Hiển thị đúng như văn bản.');
    assert.equal(await target.evaluate(() => document.querySelector('#savedCompany').selectedOptions[0].textContent), payload);
    assert.deepEqual(target.errors, []);
    assert.deepEqual(issuerContext.external, [], 'Issuer không gọi mạng.');
    assert.deepEqual(contexts.flatMap((context) => context.external), [], 'Không context nào gọi mạng.');
    for (const forbidden of [/innerHTML|outerHTML|insertAdjacentHTML|document\.write/, /\beval\s*\(|new Function\s*\(|setTimeout\s*\(\s*['"`]/, /<script[^>]+\bsrc=/i, /<link\b|<iframe\b|<img\b|<object\b|<embed\b/i,
      /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|\bimport\s*\(/]) assert.doesNotMatch(html, forbidden, String(forbidden));
    // LC-41: không tuyên bố thu hồi/vô hiệu tức thì (issuer không có chức năng thu hồi; hướng dẫn nêu giới hạn offline).
    assert.doesNotMatch(html, /thu hồi|vô hiệu|revoke(?!ObjectURL)/i, 'Issuer không có/tuyên bố thu hồi giấy phép.');
    assert.match(await readFile(new URL('../../USER_GUIDE.md', import.meta.url), 'utf8'), /Không thu hồi giấy phép tức thời trên máy đang offline/);
    note('LC-41', 'issuer không có chức năng/câu chữ thu hồi hay vô hiệu; USER_GUIDE.md §6 nêu "Không thu hồi giấy phép tức thời trên máy đang offline"');
    note('LC-34', 'issuer: tên/địa chỉ chứa <img onerror>/<script> chỉ hiển thị như văn bản (không thực thi, không tạo phần tử), không có yêu cầu mạng nào, mã HTML không dùng innerHTML/eval/fetch/script ngoài');
  }

  console.log(results.join('\n'));
  console.log('PASS: issuer MoiApp — MST, trường bắt buộc, URL Sheets, hạn giờ VN, HAK4 sai dạng, khóa (không tự sinh, reload, restore), sổ lỗi ghi, hai tab, sao lưu/nhập danh mục, nội dung nhập không thực thi.');
} finally {
  await browser.close();
}
