// RC-56/57: CHÍNH tệp HTML License Center V2.0 RC2 Recovery QA (fixture nguyên văn, commit 42a17a4 của HAK_APP_FSC) chạy trong Chromium thật tạo khóa QA riêng, cấp HAKRA1 cho yêu cầu
// HAKR1 do helper C# thật tạo; khóa công khai QA chỉ được ghim vào verifier bản QA (HAK_QA_RECOVERY_PUBLIC_KEY). Không dùng khóa production, không dùng issuer mô phỏng.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { launchChromium } from './browser-launcher.mjs';

if (process.env.GITHUB_ACTIONS !== 'true' || process.platform !== 'win32' || !process.env.HAK_QA_LICENSE_DIR) throw new Error('Chỉ dùng trên runner Windows của CI.');
const helper = fileURLToPath(new URL('../../desktop-app/build/license-bin/HAK-License.exe', import.meta.url));
const rc2 = pathToFileURL(fileURLToPath(new URL('../../desktop-app/tests/fixtures/license-center-rc2/HAK_LICENSE_CENTER_V2.0_RC2_RECOVERY_QA.html', import.meta.url))).href + '#recovery';
const work = mkdtempSync(path.join(tmpdir(), 'hak-rc2-'));
const baseEnv = { ...process.env, HAK_WORKSPACE_DIR: path.join(work, 'ws'), HAK_DATABASE_ID: '11111111-2222-4333-8444-555555555555', HAK_COMPANY_ID: 'co-11111111-2222-4333-8444-666666666666', HAK_QA_COMPANY_MST: '0401000001' };
delete baseEnv.HAK_QA_RECOVERY_PUBLIC_KEY;
let qaKey = '';
const run = (args, extra = {}) => spawnSync(helper, args, { encoding: 'utf8', timeout: 60000, env: { ...baseEnv, ...(qaKey ? { HAK_QA_RECOVERY_PUBLIC_KEY: qaKey } : {}), ...extra } });
const ok = (args, label, extra) => { const r = run(args, extra); assert.equal(r.status, 0, label + ': ' + r.stderr + r.stdout); return r; };
const PASSWORD = 'rc2-qa-vault-pass-123';
const browser = await launchChromium();
try {
  const page = await (await browser.newContext({ offline: true, acceptDownloads: true })).newPage();
  await page.goto(rc2);
  await page.waitForSelector('#rqKeyForm');
  // 1) RC2 tự tạo khóa QA riêng; khóa công khai QA được xuất và chỉ ghim vào verifier QA.
  await page.locator('#rqNew').fill(PASSWORD); await page.locator('#rqRepeat').fill(PASSWORD);
  await page.locator('#rqKeyForm button[type=submit]').click();
  await page.waitForFunction(() => document.querySelector('#rqKeyStatus').textContent.includes('Khóa QA đã tạo:'));
  const [keyDownload] = await Promise.all([page.waitForEvent('download'), page.locator('#rqPublic').click()]);
  const jwk = JSON.parse(readFileSync(await keyDownload.path(), 'utf8'));
  assert.equal(jwk.crv, 'Ed25519'); assert(!('d' in jwk), 'chỉ xuất khóa công khai');
  assert.notEqual(jwk.x, 'aS9Vy_CfraLPjzI_TEcJWjDoccAnhxdN_E54iPQOE_E', 'khóa QA khác khóa production');
  qaKey = jwk.x;

  // 2) Yêu cầu do C# tạo → RC2 kiểm tra, xác minh người xin, cấp HAKRA1 → C# chấp nhận.
  ok(['enable-account-qa', 'HAK', 'Old-password-1'], 'tạo tài khoản');
  const issue = async (wire) => {
    await page.locator('#rqWire').fill(wire);
    await page.locator('#rqInspect').click();
    await page.waitForFunction(() => document.querySelector('#rqDetails').textContent.includes('Thông tin tự khai'));
    await page.locator('#rqChannel').selectOption({ index: 1 });
    await page.locator('#rqOperator').fill('CI QA'); await page.locator('#rqReason').fill('RC2 kiểm thử với khóa QA');
    await page.locator('#rqVerified').check(); await page.locator('#rqPassword').fill(PASSWORD);
    await page.locator('#rqSign').click();
    await page.waitForFunction(() => !document.querySelector('#rqResult').hidden || document.querySelector('#rqStatus').classList.contains('error'));
    return (await page.locator('#rqReply').inputValue()).trim();
  };
  const requestFile = path.join(work, 'request.txt');
  ok(['prepare-reset-qa', requestFile, 'COMPANY_ADMIN'], 'yêu cầu HAKR1 do C# tạo');
  const wire = readFileSync(requestFile, 'utf8').trim();
  const details = (async () => { await page.locator('#rqWire').fill(wire); await page.locator('#rqInspect').click(); await page.waitForFunction(() => document.querySelector('#rqDetails').textContent.includes('COMPANY_ADMIN')); return page.locator('#rqDetails').textContent(); })();
  assert.match(await details, /Báo cáo ngày/);
  const grant = await issue(wire);
  assert.match(grant, /^HAKRA1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{86}$/, 'RC2 cấp HAKRA1');
  const grantFile = path.join(work, 'grant.hakra1'); writeFileSync(grantFile, grant);

  // 3) Verifier C# từ chối: không ghim khóa QA (khóa lạ), sai MST, bị sửa, quá lớn; chấp nhận đúng; dùng lại bị từ chối.
  assert.notEqual(spawnSync(helper, ['accept-reset-qa', grantFile, 'Rc2-password-9', 'COMPANY_ADMIN'], { encoding: 'utf8', timeout: 60000, env: baseEnv }).status, 0, 'verifier không ghim khóa RC2 phải từ chối');
  assert.notEqual(run(['accept-reset-qa', grantFile, 'Rc2-password-9', 'COMPANY_ADMIN'], { HAK_QA_COMPANY_MST: '0401000002' }).status, 0, 'sai MST');
  const [head, body, signature] = grant.split('.');
  const tampered = path.join(work, 'tampered.hakra1'); writeFileSync(tampered, [head, (body[0] === 'A' ? 'B' : 'A') + body.slice(1), signature].join('.'));
  assert.notEqual(run(['accept-reset-qa', tampered, 'Rc2-password-9', 'COMPANY_ADMIN']).status, 0, 'bị sửa');
  const oversize = path.join(work, 'oversize.hakra1'); writeFileSync(oversize, 'HAKRA1.' + 'A'.repeat(20000) + '.' + signature);
  assert.notEqual(run(['accept-reset-qa', oversize, 'Rc2-password-9', 'COMPANY_ADMIN']).status, 0, 'RC-10: mã vượt giới hạn');
  ok(['login-qa', 'HAK', 'Old-password-1'], 'sau khi bị từ chối mật khẩu cũ vẫn dùng được');
  ok(['accept-reset-qa', grantFile, 'Rc2-password-9', 'COMPANY_ADMIN'], 'C# chấp nhận phản hồi do RC2 cấp');
  ok(['login-qa', 'HAK', 'Rc2-password-9'], 'mật khẩu mới có hiệu lực');
  assert.notEqual(run(['login-qa', 'HAK', 'Old-password-1']).status, 0, 'mật khẩu cũ hết hiệu lực');
  assert.notEqual(run(['accept-reset-qa', grantFile, 'Lai-password-8', 'COMPANY_ADMIN']).status, 0, 'phản hồi đã dùng không dùng lại được');

  // 4) Issuer: một yêu cầu chỉ cấp một lần (sổ QA); APP chưa có adapter bị từ chối (capability); mã vượt giới hạn bị chặn.
  await page.locator('#rqWire').fill(wire);
  await page.locator('#rqInspect').click();
  await page.waitForFunction(() => document.querySelector('#rqDetails').textContent.includes('Thông tin tự khai'));
  await page.locator('#rqChannel').selectOption({ index: 1 }); await page.locator('#rqOperator').fill('CI QA'); await page.locator('#rqReason').fill('lần hai');
  await page.locator('#rqVerified').check(); await page.locator('#rqPassword').fill(PASSWORD); await page.locator('#rqSign').click();
  await page.waitForFunction(() => document.querySelector('#rqStatus').classList.contains('error'));
  assert.match(await page.locator('#rqStatus').textContent(), /đã cấp/, 'RC2: một yêu cầu chỉ cấp một lần');
  assert.equal(await page.locator('#rqReply').inputValue(), '');
  const unknown = 'HAKR1.' + Buffer.from('{"product":"com.hakgroup.khac","v":1}').toString('base64url');
  await page.locator('#rqWire').fill(unknown); await page.locator('#rqInspect').click();
  await page.waitForFunction(() => document.querySelector('#rqStatus').classList.contains('error'));
  assert.match(await page.locator('#rqStatus').textContent(), /adapter/, 'RC-56: APP chưa có adapter bị từ chối');
  await page.evaluate(() => { document.querySelector('#rqWire').value = 'HAKR1.' + 'A'.repeat(2100); });
  await page.locator('#rqInspect').click();
  await page.waitForFunction(() => document.querySelector('#rqStatus').classList.contains('error'));
  assert.match(await page.locator('#rqStatus').textContent(), /không hợp lệ/, 'RC-10: yêu cầu vượt giới hạn bị chặn ở issuer');
  const [ledgerDownload] = await Promise.all([page.waitForEvent('download'), page.locator('#rqExport').click()]);
  const ledger = JSON.parse(readFileSync(await ledgerDownload.path(), 'utf8'));
  assert.equal(ledger.entries.length, 1, 'sổ khôi phục QA ghi đúng một lần phát hành');
  console.log('PASS: RC-56/57 — License Center V2.0 RC2 (HTML thật) → HAKRA1 → verifier C# thật (khóa QA ghim riêng): chấp nhận; từ chối khóa lạ/sai MST/bị sửa/vượt giới hạn/dùng lại; capability và sổ QA.');
} finally {
  await browser.close();
  rmSync(work, { recursive: true, force: true });
}
