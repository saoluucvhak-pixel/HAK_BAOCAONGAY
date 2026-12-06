// RC-56/57: CHÍNH tệp HTML License Center V2.0 RC2 Recovery QA (fixture nguyên văn, commit 42a17a4 của HAK_APP_FSC) chạy trong Chromium thật tạo khóa QA riêng, cấp HAKRA1 cho yêu cầu
// HAKR1 do helper C# thật tạo; khóa công khai QA chỉ được ghim vào verifier bản QA (HAK_QA_RECOVERY_PUBLIC_KEY). Không dùng khóa production, không dùng issuer mô phỏng.
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createPrivateKey } from 'node:crypto';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { _electron } from 'playwright';
import { launchChromium } from './browser-launcher.mjs';
import { packSetup, response } from '../../desktop-app/tests/ed25519-fixtures.mjs';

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
const phase = (message) => console.log('[RC2 QA ' + new Date().toISOString() + '] ' + message);
function stopTree(processId) {
  if (!processId) return;
  spawnSync('taskkill', ['/PID', String(processId), '/T', '/F'], { timeout: 10_000, stdio: 'ignore' });
}
async function closeElectron(electron) {
  const timeout = new AbortController();
  try {
    await Promise.race([
      electron.close(),
      delay(12_000, undefined, { signal: timeout.signal }).then(() => { throw new Error('Electron chưa đóng sau 12 giây.'); }),
    ]);
  } catch (error) {
    phase('Buộc dừng cây Electron QA sau lỗi đóng ứng dụng: ' + error.message);
    stopTree(electron.process().pid);
    throw error;
  } finally {
    timeout.abort();
  }
}
phase('Mở trình duyệt ngoại tuyến với HTML FSC đã ghim.');
const browser = await launchChromium();
try {
  const page = await (await browser.newContext({ offline: true, acceptDownloads: true })).newPage();
  page.setDefaultTimeout(20_000);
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
  phase('Khóa QA đã tạo. Chạy giao dịch RC2 ↔ helper C# thật.');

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
  // 5) Các ca lỗi của issuer RC2 (không được lộ mã phản hồi; không ghi nhận phát hành khi thất bại).
  phase('Kiểm tra cách issuer xử lý lỗi, hủy và hai tab cạnh tranh.');
  const LEDGER = 'hak-recovery-qa-ledger-v1';
  const freshWire = (label) => { const file = path.join(work, 'req-' + label + '.txt'); ok(['prepare-reset-qa', file, 'COMPANY_ADMIN'], 'yêu cầu ' + label); return readFileSync(file, 'utf8').trim(); };
  const prepareForm = async (target, wireText, { verified = true, password = PASSWORD } = {}) => {
    await target.locator('#rqWire').fill(wireText);
    await target.locator('#rqInspect').click();
    await target.waitForFunction(() => document.querySelector('#rqDetails').textContent.includes('Thông tin tự khai'));
    await target.locator('#rqChannel').selectOption({ index: 1 }); await target.locator('#rqOperator').fill('CI QA'); await target.locator('#rqReason').fill('ca lỗi RC2');
    if (verified) await target.locator('#rqVerified').check();
    await target.locator('#rqPassword').fill(password);
  };
  const expectRefused = async (target, pattern, label) => {
    await target.waitForFunction(() => document.querySelector('#rqStatus').classList.contains('error'));
    if (pattern) assert.match(await target.locator('#rqStatus').textContent(), pattern, label);
    assert.equal(await target.locator('#rqReply').inputValue(), '', label + ': không lộ mã phản hồi');
  };
  const ledgerSize = () => page.evaluate((key) => (JSON.parse(localStorage.getItem(key) || '[]')).length, LEDGER);
  const before = await ledgerSize();
  // 5a) Sai mật khẩu kho khóa QA.
  await prepareForm(page, freshWire('sai-mat-khau'), { password: 'sai-mat-khau-kho-khoa' });
  await page.locator('#rqSign').click(); await expectRefused(page, null, 'sai mật khẩu kho khóa');
  assert.equal(await ledgerSize(), before, 'sai mật khẩu: không ghi sổ');
  // 5b) Chưa xác minh người yêu cầu (hộp xác nhận bắt buộc): không ký.
  await prepareForm(page, freshWire('chua-xac-minh'), { verified: false });
  await page.locator('#rqSign').click();
  await page.waitForTimeout(500);
  assert.equal(await page.locator('#rqReply').inputValue(), '', 'chưa xác minh người yêu cầu: không có mã phản hồi'); assert.equal(await ledgerSize(), before);
  // 5c) Ghi sổ thất bại (localStorage từ chối ghi khóa sổ): không phát hành, không lộ mã.
  await prepareForm(page, freshWire('ghi-so-loi'));
  await page.evaluate((key) => { const native = Storage.prototype.setItem; window.__nativeSetItem = native; Storage.prototype.setItem = function (name, value) { if (name === key) throw new DOMException('QuotaExceededError', 'QuotaExceededError'); return native.call(this, name, value); }; }, LEDGER);
  await page.locator('#rqSign').click(); await expectRefused(page, null, 'ghi sổ thất bại');
  await page.evaluate(() => { Storage.prototype.setItem = window.__nativeSetItem; });
  assert.equal(await ledgerSize(), before, 'ghi sổ lỗi: sổ không đổi');
  // 5d) Sổ phát hành hỏng: từ chối ký cho tới khi xử lý; sổ gốc được trả lại sau thử nghiệm.
  const goodLedger = await page.evaluate((key) => localStorage.getItem(key), LEDGER);
  await page.evaluate((key) => localStorage.setItem(key, '{hong'), LEDGER);
  await prepareForm(page, freshWire('so-hong'));
  await page.locator('#rqSign').click(); await expectRefused(page, null, 'sổ hỏng'); assert.notEqual((await page.locator('#rqStatus').textContent()).trim(), '', 'sổ hỏng: có thông báo lỗi');
  // 5e) Đồng hồ lùi: có bản ghi sổ "từ tương lai" → từ chối.
  const future = Math.floor(Date.now() / 1000) + 7200;
  await page.evaluate(([key, issuedAt]) => localStorage.setItem(key, JSON.stringify([{ product: 'com.hakgroup.baocaongay', id: 'tuong-lai', responseId: 'r', hash: 'h', keyRef: 'k', issuedAt, expiresAt: issuedAt + 900, state: 'generated', scope: 'COMPANY_ADMIN', mst: '0401000001' }])), [LEDGER, future]);
  await prepareForm(page, freshWire('dong-ho-lui'));
  await page.locator('#rqSign').click(); await expectRefused(page, /Đồng hồ lùi/, 'đồng hồ lùi');
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [LEDGER, goodLedger]);
  // 5f) Hủy: nút "Xóa mã khỏi màn hình" xóa mã; mã không còn trên màn hình; yêu cầu mới vẫn cấp được.
  const cancelWire = freshWire('huy');
  await prepareForm(page, cancelWire);
  await page.locator('#rqSign').click();
  await page.waitForFunction(() => !document.querySelector('#rqResult').hidden);
  assert.match(await page.locator('#rqReply').inputValue(), /^HAKRA1\./);
  await page.locator('#rqClear').click();
  assert.equal(await page.locator('#rqReply').inputValue(), '', 'Hủy: mã đã xóa khỏi màn hình');
  // 5g) Hai tab ký ĐỒNG THỜI cùng một yêu cầu: đúng một tab được cấp (Web Locks + sổ), tab kia bị từ chối.
  const raced = freshWire('hai-tab');
  const second = await page.context().newPage();
  await second.goto(rc2); await second.waitForSelector('#rqWire', { state: 'visible' });
  await prepareForm(page, raced); await prepareForm(second, raced);
  await Promise.all([page.locator('#rqSign').click(), second.locator('#rqSign').click()]);
  await Promise.all([page, second].map((tab) => tab.waitForFunction(() => !document.querySelector('#rqResult').hidden || document.querySelector('#rqStatus').classList.contains('error'))));
  const replies = (await Promise.all([page, second].map((tab) => tab.locator('#rqReply').inputValue()))).filter(Boolean);
  assert.equal(replies.length, 1, 'hai tab ký đồng thời: đúng một mã phản hồi được cấp');
  const raceFile = path.join(work, 'race.hakra1'); writeFileSync(raceFile, replies[0]);
  ok(['accept-reset-qa', raceFile, 'Race-password-7', 'COMPANY_ADMIN'], 'mã duy nhất do hai tab tạo ra dùng được');
  await second.close();
  const [ledgerDownload] = await Promise.all([page.waitForEvent('download'), page.locator('#rqExport').click()]);
  const ledger = JSON.parse(readFileSync(await ledgerDownload.path(), 'utf8'));
  assert.equal(ledger.entries.length, 3, 'sổ khôi phục QA: yêu cầu đầu + yêu cầu "Hủy" + yêu cầu hai tab (mỗi yêu cầu đúng một lần)');
  console.log('PASS: RC-56/57 — License Center V2.0 RC2 (HTML thật) → HAKRA1 → verifier C# thật (khóa QA ghim riêng): chấp nhận; từ chối khóa lạ/sai MST/bị sửa/vượt giới hạn/dùng lại; capability và sổ QA.');
  // 6) Electron QA thật → UIA Quên mật khẩu → RC2 thật → UIA reset và vào báo cáo.
  // Bản đóng gói chỉ dùng activation fixture HAK4, còn yêu cầu/phản hồi Recovery
  // đi đúng qua các hộp thoại sản phẩm. Không truyền mật khẩu đăng nhập qua env.
  phase('Chuẩn bị giấy phép và hồ sơ cho Electron QA thật.');
  const desktop = fileURLToPath(new URL('../../desktop-app/', import.meta.url));
  const repo = path.dirname(desktop);
  const { createWorkspaces } = createRequire(import.meta.url)(path.join(desktop, 'workspaces.js'));
  const unpacked = path.join(desktop, 'release', 'win-unpacked');
  const installedExe = readdirSync(unpacked).find((name) => /\.exe$/i.test(name) && !/^(uninstall|hak-license)/i.test(name));
  assert(installedExe, 'thiếu Electron đã đóng gói QA');
  const local = path.join(work, 'local'), roaming = path.join(work, 'roaming'), docs = path.join(work, 'docs'), staging = path.join(work, 'staging');
  const rootDir = path.join(local, 'HAK', 'BaoCaoNgay');
  for (const dir of [rootDir, roaming, docs, staging]) mkdirSync(dir, { recursive: true });
  const appEnv = { ...process.env, LOCALAPPDATA: local, APPDATA: roaming, HAK_QA_INSTALL_AUTH: 'allow', HAK_QA_RECOVERY_PUBLIC_KEY: qaKey, HAK_DRAIN_TIMEOUT_MS: '2000', HAK_QA_LOG_QUIT_GATE: '1' };
  delete appEnv.HAK_QA_LOGIN_USER;
  delete appEnv.HAK_QA_LOGIN_PASSWORD;
  const activationEnv = { HAK_WORKSPACE_DIR: staging };
  const deviceFile = path.join(staging, 'device.json');
  ok(['prepare-install-qa', deviceFile], 'chuẩn bị giấy phép QA cho APP', activationEnv);
  const { device } = JSON.parse(readFileSync(deviceFile, 'utf8'));
  const activationKey = createPrivateKey(readFileSync(path.join(process.env.HAK_QA_LICENSE_DIR, 'issuer-qa.pem')));
  const company = {
    TenCty: 'Báo cáo QA RC2', MST: '0401000003', DiaChi: 'QA', SDT: '02553888888',
    PhieuCan: 'https://docs.google.com/spreadsheets/d/e/rc2-qa-pc/pub?output=csv',
    DNTT: 'https://docs.google.com/spreadsheets/d/e/rc2-qa-dn/pub?output=csv',
  };
  const setupFile = path.join(staging, 'qa.haksetup'), setupReply = path.join(staging, 'qa.txt');
  writeFileSync(setupFile, JSON.stringify(packSetup(activationKey, device, company)));
  writeFileSync(setupReply, response(activationKey, device));
  ok(['accept-install-qa', setupFile, setupReply], 'nạp giấy phép QA cho APP', activationEnv);
  ok(['enable-account-qa', 'HAK', 'Old-password-1'], 'tạo tài khoản QA cho APP', activationEnv);
  const ws = createWorkspaces({ rootDir, defaultDataDir: roaming, documentsDir: docs });
  const folder = path.join(docs, 'company');
  const made = ws.create({ folder, licenseFile: path.join(staging, 'license.haklic'), company });
  assert.equal(made.ok, true, made.error);
  ws.confirmCreate(made.operationId);
  cpSync(path.join(staging, 'account.hakaccount'), path.join(folder, 'account.hakaccount'));
  const license = path.join(made.entry.licenseDir, 'license.haklic');
  const licenseBefore = readFileSync(license);
  phase('Khởi động Electron.');
  const electron = await _electron.launch({ executablePath: path.join(unpacked, installedExe), args: ['--hak-workspace=' + made.entry.id, '--host-resolver-rules=MAP docs.google.com ~NOTFOUND'], env: appEnv, timeout: 60_000 });
  const exchangeAbort = new AbortController();
  let automation;
  let completed = false;
  let closeFailure = null;
  try {
    // Lấy PID từ main Electron thay vì PID của wrapper mà Playwright có thể khởi chạy.
    const appPid = await electron.evaluate(() => process.pid);
    phase('Đợi UI Automation mở Quên mật khẩu. PID Electron ' + appPid + '.');
    automation = spawn('pwsh', ['-NoProfile', '-STA', '-File', path.join(desktop, 'tests', 'test-dialogs-ui.ps1'),
      '-ElectronPid', String(appPid), '-Rc2ExchangeDir', work], {
      cwd: repo, env: appEnv, stdio: ['ignore', 'inherit', 'inherit'],
    });
    const uiaDeadline = new AbortController();
    const uia = Promise.race([
      new Promise((resolve, reject) => {
        automation.once('error', reject);
        automation.once('exit', (code) => code === 0 ? resolve() : reject(new Error('UIA RC2 thoát với mã ' + code)));
      }),
      delay(150_000, undefined, { signal: uiaDeadline.signal }).then(() => {
        throw new Error('UIA RC2 không hoàn thành sau 150 giây.');
      }),
    ]).finally(() => uiaDeadline.abort());
    const exchange = async () => {
      const request = path.join(work, 'ui-request.txt');
      const deadline = Date.now() + 80_000;
      while (!existsSync(request) && Date.now() < deadline) await delay(250, undefined, { signal: exchangeAbort.signal });
      assert(existsSync(request), 'cửa sổ Recovery của APP chưa tạo yêu cầu QA');
      const wire = readFileSync(request, 'utf8').trim();
      assert.match(wire, /^HAKR1\./);
      const payload = JSON.parse(Buffer.from(wire.slice(6), 'base64url').toString('utf8'));
      assert.equal(payload.product, 'com.hakgroup.baocaongay');
      assert.equal(payload.scope.kind, 'COMPANY_ADMIN');
      assert.equal(payload.scope.mst, company.MST);
      assert.equal(payload.scope.databaseId, made.entry.databaseId);
      phase('Nhận yêu cầu từ cửa sổ APP và chuyển sang RC2.');
      const issued = await issue(wire);
      assert.match(issued, /^HAKRA1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{86}$/);
      const tempGrant = path.join(work, 'ui-grant.tmp');
      writeFileSync(tempGrant, issued);
      exchangeAbort.signal.throwIfAborted();
      renameSync(tempGrant, path.join(work, 'ui-grant.txt'));
      phase('Đã chuyển phản hồi QA về cửa sổ APP.');
    };
    await Promise.all([uia, exchange()]);
    phase('UIA xác nhận đăng nhập lại. Kiểm tra cửa sổ báo cáo và dữ liệu.');
    const reportPage = await electron.firstWindow({ timeout: 30_000 });
    await reportPage.waitForLoadState('domcontentloaded');
    const mode = await reportPage.evaluate(() => window.api.getAccountMode());
    assert.equal(mode.mode, 'account', 'APP đã mở dữ liệu sau khi đăng nhập lại');
    const config = JSON.parse(readFileSync(path.join(folder, 'company-config.json'), 'utf8'));
    assert.equal(config.TenCty, company.TenCty);
    assert.equal(config.MST, company.MST);
    assert.deepEqual(readFileSync(license), licenseBefore, 'Recovery giữ nguyên giấy phép');
    assert.match(readFileSync(path.join(made.entry.licenseDir, 'auth-audit.log'), 'utf8'), /RECOVERY_RESET_COMMITTED/);
    completed = true;
    console.log('PASS: APP Electron QA thật → Quên mật khẩu UIA → License Center RC2 FSC → UIA reset → APP mở dữ liệu; giấy phép nguyên vẹn.');
  } finally {
    exchangeAbort.abort();
    if (automation?.exitCode === null && automation.signalCode === null) stopTree(automation.pid);
    try { await closeElectron(electron); } catch (error) { closeFailure = error; }
  }
  if (completed && closeFailure) throw closeFailure; // không ném trong finally; lỗi đóng chỉ tính khi kịch bản đã hoàn tất
} finally {
  await browser.close();
  rmSync(work, { recursive: true, force: true });
}
