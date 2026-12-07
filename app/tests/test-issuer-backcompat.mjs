// LC-01 / RC-55: tương thích ngược. Bộ phát hành (issuer) LỊCH SỬ — bản sao nguyên văn từ tag 2.6.0 và 2.6.1-19 (desktop-app/tests/fixtures/historical-issuer, có băm và commit) —
// được điều khiển bằng Chromium thật để cấp HAKA4 + .haksetup cho một mã HAK4, rồi đầu ra được bộ xác minh HIỆN HÀNH kiểm:
//  (1) bản tham chiếu Node: chữ ký HAKA4 đúng, .haksetup mở đúng người nhận và đúng dữ liệu công ty;
//  (2) trên runner Windows của CI: HAK-License.exe (C#) hiện hành nhận giấy phép (khóa phát hành của CI = khóa thử, nạp vào issuer lịch sử bằng bản sao .hakkey).
// Issuer 2.6.1-27.1/2.7.0 (trùng bản hiện hành) ghim khóa công khai HAK chính thức, không nạp được khóa thử: chỉ cấp được bằng khóa production → phần còn lại của LC-01.
// Giới hạn đã nêu: đây là MÃ issuer lịch sử + khóa thử, KHÔNG phải vector ký bằng khóa HAK production.
import assert from 'node:assert/strict';
import { createCipheriv, createHash, createPrivateKey, createPublicKey, generateKeyPairSync, pbkdf2Sync, randomBytes, verify } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launchChromium } from './browser-launcher.mjs';
import { newRequest, openCompany } from '../../desktop-app/tests/ed25519-fixtures.mjs';

const dir = fileURLToPath(new URL('../../desktop-app/tests/fixtures/historical-issuer/', import.meta.url));
const SHA = {
  'installer-v2.6.0-16.1': 'dfc6bc3b487060627663c19e97d4e1df91129817e4734c7f02f61996eec59880',
  'installer-v2.6.1-19.1': 'd064dcfd6ae2b1d01cf512d22feb14e94f16923d03a8bb75a508f2f2a6f05127',
};
const sheet = (name) => 'https://docs.google.com/spreadsheets/d/e/' + name + '/pub?output=csv';
const company = { TenCty: 'Công ty Tương thích', DiaChi: 'Đắk Lắk', MST: '0401447476', SDT: '0255 3 888 888', DiaChiThuMua: 'Krông Pắc', MaHS: '4401220090', PhieuCan: sheet('BC-PC'), DNTT: sheet('BC-DN') };
const onWindowsCi = process.env.GITHUB_ACTIONS === 'true' && process.platform === 'win32' && !!process.env.HAK_QA_LICENSE_DIR;
const qaPem = onWindowsCi ? createPrivateKey(readFileSync(path.join(process.env.HAK_QA_LICENSE_DIR, 'issuer-qa.pem'))) : null;
const helper = path.resolve(fileURLToPath(new URL('../../desktop-app/build/license-bin/HAK-License.exe', import.meta.url)));

function vaultFor(privateKey, password) {
  const jwk = createPublicKey(privateKey).export({ format: 'jwk' });
  const salt = randomBytes(16), iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', pbkdf2Sync(password, salt, 600000, 32, 'sha256'), iv);
  cipher.setAAD(Buffer.from(jwk.x));
  const encrypted = Buffer.concat([cipher.update(privateKey.export({ format: 'der', type: 'pkcs8' })), cipher.final(), cipher.getAuthTag()]);
  return { format: 'hak-ed25519-issuer-v1', publicKey: jwk, salt: salt.toString('base64url'), iv: iv.toString('base64url'), encrypted: encrypted.toString('base64url') };
}

const browser = await launchChromium();
const results = [];
try {
  for (const tag of Object.keys(SHA)) {
    const file = path.join(dir, tag + '.HAK-CapPhep.html');
    const html = readFileSync(file);
    assert.equal(createHash('sha256').update(html).digest('hex'), SHA[tag], tag + ': bản sao issuer lịch sử bị sửa so với tag');
    const tagCheck = spawnSync('git', ['show', tag + ':desktop-app/licensing/HAK-CapPhep.html'], { encoding: 'buffer', maxBuffer: 1 << 26 });
    if (tagCheck.status === 0) assert.equal(createHash('sha256').update(tagCheck.stdout).digest('hex'), SHA[tag], tag + ': khác nội dung tag trong git');
    const password = randomBytes(12).toString('hex');

    for (const mode of onWindowsCi ? ['reference', 'helper'] : ['reference']) {
      const context = await browser.newContext({ offline: true, acceptDownloads: true });
      const page = await context.newPage();
      const errors = []; page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(pathToFileURL(file).href);
      const signingKey = mode === 'helper' ? qaPem : generateKeyPairSync('ed25519').privateKey;
      // Mọi phiên bản đều nạp khóa bằng bản sao .hakkey (2.7.0 không còn tự tạo khóa); định dạng vault không đổi từ 2.6.0.
      if (!(await page.evaluate(() => document.querySelector('#issuerDetails').open))) await page.locator('#issuerDetails > summary').click();
      await page.locator('#restoreIssuer').setInputFiles({ name: 'HAK-KhoaChung.hakkey', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(vaultFor(signingKey, password))) });
      await page.locator('#restoreIssuerPassword').fill(password);
      await page.getByRole('button', { name: /^(Khôi phục khóa|Phục hồi cấp phép)$/ }).click();
      const issuerPublicX = createPublicKey(signingKey).export({ format: 'jwk' }).x;
      let request, wire;
      if (mode === 'helper') {
        const work = mkdtempSync(path.join(tmpdir(), 'hak-backcompat-'));
        const device = path.join(work, 'device.json');
        const prepared = spawnSync(helper, ['prepare-install-qa', device], { encoding: 'utf8', env: { ...process.env, HAK_WORKSPACE_DIR: work } });
        assert.equal(prepared.status, 0, prepared.stderr + prepared.stdout);
        wire = JSON.parse(readFileSync(device, 'utf8')).device;
        request = { work };
      } else { const made = newRequest(); wire = made.wire; request = made; }
      await page.waitForFunction(() => document.querySelector('#issuerStatus').textContent.includes('đã mở'), null, { timeout: 15_000 });
      if (process.env.HAK_BACKCOMPAT_DEBUG) console.log(tag, mode, 'status:', (await page.locator('#issuerStatus').textContent()).slice(0, 100), '| restore:', (await page.locator('#restoreStatus').textContent().catch(() => '')).slice(0, 100), '| unlock visible:', await page.locator('#unlockIssuerPassword').isVisible().catch(() => false));
      await page.getByRole('button', { name: 'Thêm công ty', exact: true }).click();
      for (const [field, value] of Object.entries(company)) await page.locator('#' + field).fill(value);
      await page.locator('#saveCompany').click();
      await page.waitForFunction(() => /Đã lưu/.test(document.querySelector('#issueStatus').textContent));
      await page.locator('#expiry').fill(new Date(Date.now() + 200 * 86400_000).toISOString().slice(0, 10));
      await page.locator('#requestCode').fill(wire);
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Tạo mã và file HAK', exact: true }).click()]);
      const setupText = await readFile(await download.path(), 'utf8');
      const reply = await page.locator('#replyCode').inputValue();
      assert.match(reply, /^HAKA4\.[A-Za-z0-9_-]{86}$/, tag + ' ' + mode + ': mã HAKA4 đúng định dạng');
      assert.deepEqual(errors, [], tag + ': trang issuer không lỗi');
      const issuerKey = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: issuerPublicX }, format: 'jwk' });
      if (mode === 'reference') {
        assert.equal(verify(null, Buffer.from('hak-unlock-v4\n' + wire), issuerKey, Buffer.from(reply.slice(6), 'base64url')), true, tag + ': HAKA4 của issuer lịch sử qua bộ xác minh hiện hành');
        const opened = openCompany(setupText, issuerKey, request);
        for (const key of Object.keys(company)) assert.equal(opened[key], company[key], tag + ': .haksetup mang đúng ' + key);
        // Phản hồi sai: đổi một ký tự → bị từ chối (đối chứng âm).
        const flipped = Buffer.from(reply.slice(6), 'base64url'); flipped[0] ^= 0x01;
        assert.equal(verify(null, Buffer.from('hak-unlock-v4\n' + wire), issuerKey, flipped), false, tag + ': HAKA4 sai bị từ chối');
      } else {
        const work = request.work;
        writeFileSync(path.join(work, 'issued.haksetup'), setupText);
        writeFileSync(path.join(work, 'issued.txt'), reply);
        const accepted = spawnSync(helper, ['accept-install-qa', path.join(work, 'issued.haksetup'), path.join(work, 'issued.txt')], { encoding: 'utf8', env: { ...process.env, HAK_WORKSPACE_DIR: work } });
        assert.equal(accepted.status, 0, tag + ': HAK-License.exe hiện hành phải nhận giấy phép do issuer lịch sử cấp: ' + accepted.stderr + accepted.stdout);
        assert(existsSync(path.join(work, 'license.haklic')), tag + ': có license.haklic');
        const checked = spawnSync(helper, ['check'], { encoding: 'utf8', env: { ...process.env, HAK_WORKSPACE_DIR: work } });
        assert.equal(checked.status, 0, tag + ': giấy phép hợp lệ khi kiểm tra: ' + checked.stderr);
        rmSync(work, { recursive: true, force: true });
      }
      results.push(tag + '/' + mode);
      await context.close();
    }
  }
  console.log('PASS: issuer lịch sử (' + results.join(', ') + ') → bộ xác minh hiện hành chấp nhận HAKA4 và .haksetup; HAKA4 sai bị từ chối. (Khóa thử, không phải vector production.)');
} finally { await browser.close(); }
