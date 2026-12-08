import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readdir, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron } from 'playwright';
import { compareBackups } from '../../desktop-app/tests/compare-backups.mjs';
import { genDNTT, genHDNCC, genHosokeo, genPhieuCan, toCSV } from './fixtures.mjs';

const [legacy, candidate] = process.argv.slice(2);
const { version: expectedVersion } = JSON.parse(await readFile(new URL('../../desktop-app/package.json', import.meta.url), 'utf8'));
assert(process.env.GITHUB_ACTIONS === 'true' && process.platform === 'win32' && legacy && candidate,
  'Chạy trên runner Windows tạm thời với hai đường dẫn bộ cài.');
// Keep the failure available in GitHub's check annotations as well as the runner log.
process.on('uncaughtExceptionMonitor', (error) => {
  const details = (error.stack || String(error)).replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
  console.error('::error::' + details);
});
const legacyHash = '0a01f0fac4613f9522fc221da255b2b989be29ba8375c4bc359ef7c53d508d05';
assert.equal(createHash('sha256').update(await readFile(legacy)).digest('hex'), legacyHash);

const dir = await mkdtemp(path.join(tmpdir(), 'hak-upgrade-'));
const installDir = path.join(dir, 'installed');
const profile = path.join(dir, 'profile');
const installerScript = fileURLToPath(new URL('../../desktop-app/tests/install-for-test.ps1', import.meta.url));
const company = 'HAK Windows QA';
const csvRows = genPhieuCan(3).map((row) => ({
  ...row, 'Ngày cân 1': '15/6/2026', 'Ngày cân 2': '15/6/2026',
  'Thành tiền': '1200000', 'KL hàng (KG)': '1000'
}));
const payments = genDNTT(csvRows, 2).map((row) => ({
  ...row, 'Ngày thanh toán': '16/6/2026', 'Thành tiền': '500000'
}));
const sources = { PhieuCan: csvRows, DNTT: payments, HDNCC: genHDNCC(payments), Hosokeo: genHosokeo(2) };
const sheets = Object.fromEntries(Object.entries(sources).map(([key, rows]) => [
  `https://docs.google.com/spreadsheets/d/e/hak-windows-qa-${key}/pub?output=csv`, toCSV(rows)
]));

function install(file, expected = 0) {
  const run = () => spawnSync('powershell.exe', ['-NoProfile', '-File', installerScript, path.resolve(file), installDir],
    { stdio: 'inherit', timeout: 180_000 });
  const result = run();
  if (file === legacy && (result.status >>> 0) === 0xc0000005) return false;
  if (result.error) throw result.error;
  if (Array.isArray(expected)) {
    assert(expected.includes(result.status), 'NSIS exit ' + result.status + ' for ' + path.basename(file) + ', expected ' + expected.join('/'));
  } else {
    assert.equal(result.status, expected, 'NSIS exit code for ' + path.basename(file));
  }
  return true;
}

// NSIS 1.0.0 sometimes crashes on the current hosted Windows image. Its verified payload
// still provides the original app binary and data format for testing the new installer.
async function extractLegacy() {
  console.warn('Legacy NSIS crashed; using its verified application archive to seed the old profile.');
  const sevenZip = path.join(process.env.ProgramFiles, '7-Zip', '7z.exe');
  const payloadDir = path.join(dir, 'legacy-nsis');
  await mkdir(payloadDir);
  function extract(archive, output) {
    const result = spawnSync(sevenZip, ['x', '-y', '-o' + output, archive], { encoding: 'utf8', timeout: 120_000 });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, result.stderr || result.stdout);
  }
  extract(legacy, payloadDir);
  const bundles = (await readdir(payloadDir, { recursive: true })).filter((file) => /app-64\.7z$/i.test(file));
  assert.equal(bundles.length, 1, 'Không tìm thấy gói ứng dụng x64 trong NSIS 1.0.0.');
  extract(path.join(payloadDir, bundles[0]), installDir);
}

async function installedExecutable() {
  const names = (await readdir(installDir)).filter((name) => /\.exe$/i.test(name) && !/^(uninstall|hak-license\.exe)/i.test(name));
  assert.equal(names.length, 1, 'Ứng dụng đã cài phải có đúng một file chạy chính.');
  return path.join(installDir, names[0]);
}

function verifyRun(executable, expected) {
  const result = spawnSync(executable, ['--hak-check-license'], {
    windowsHide: true, timeout: 60_000, encoding: 'utf8'
  });
  if (result.error) throw result.error;
  assert.equal(result.status, expected, 'Electron license verification: ' + (result.stderr || result.stdout));
}

// installAuth: kết quả xác thực quản trị bản cài mà bản dựng QA trả về thay cho hộp thoại mật khẩu Windows ('allow' hoặc 'deny').
async function openInstalled(offline, userProfile = profile, installAuth = 'allow', login) {
  const electron = await _electron.launch({
    executablePath: await installedExecutable(),
    args: ['--hak-workspace=last', '--user-data-dir=' + userProfile, '--host-resolver-rules=MAP docs.google.com ~NOTFOUND'],
    env: { ...process.env, HAK_QA_INSTALL_AUTH: installAuth,
      ...(login && { HAK_QA_LOGIN_USER: login.username, HAK_QA_LOGIN_PASSWORD: login.password }) },
    timeout: 60_000
  });
  try {
    const page = await electron.firstWindow();
    page.setDefaultTimeout(30_000);
    page.on('pageerror', (error) => console.log('[pageerror] ' + error.message));
    page.on('console', (message) => { if (message.type() === 'error') console.log('[console.error] ' + message.text()); });
    await page.context().route('https://docs.google.com/**', (route) => {
      const body = sheets[route.request().url()];
      return offline || body === undefined ? route.abort('internetdisconnected')
        : route.fulfill({ status: 200, contentType: 'text/csv; charset=utf-8', body });
    });
    const appInfo = await electron.evaluate(({ app }) => ({ version: app.getVersion(), userData: app.getPath('userData') }));
    return { electron, page, appInfo };
  } catch (error) {
    await electron.close();
    throw error;
  }
}

async function waitForReport(page, offline) {
  await page.waitForFunction((cached) => {
    const text = document.querySelector('#statusText')?.textContent || '';
    return text.includes('Đã tải 3 phiếu cân') && text.includes('DỮ LIỆU OFFLINE') === cached
      && document.querySelector('#tbl-nhapkeo tfoot');
  }, offline, { timeout: 60_000 });
}

async function seedOldVersion(page) {
  await page.locator('#fTenCty').fill(company);
  await page.locator('#fMaHS').fill('4401220088');
  await page.locator('#fNhaMay').fill('HAK-QA');
  for (const [index, key] of Object.keys(sources).entries()) {
    await page.locator('#f' + key).fill(Object.keys(sheets)[index]);
  }
  await page.locator('#btnSave').click();
  await waitForReport(page, false);
  await seedLoans(page);
}

async function seedLoans(page) {
  await page.locator('[data-target="nganhang"]').click();
  await page.locator('[data-rtab="khoanvay"]').click();
  await page.locator('#btnLoanAdd').click();
  await page.locator('#loan_ngayHachToan').fill('15/06/2026');
  await page.locator('#loan_tongTienVay').fill('200000000');
  await page.locator('#btnLoanSave').click();
  await page.waitForFunction(() => document.querySelector('#loanSummary').textContent.includes('1 khoản vay'));
  await page.locator('[data-rtab="tienvay"]').click();
  await page.locator('#tvOpening summary').click();
  await page.locator('#tvOpNgay').fill('01/06/2026');
  await page.locator('#tvOpTien').fill('3000000');
  await page.locator('#btnTvOpSave').click();
  await page.waitForFunction(() => document.querySelector('#tvOpCurrent').textContent.includes('3.000.000'));
}

async function snapshot(page, includeRows = false) {
  await page.locator('#fFrom').fill('2026-06-01');
  await page.locator('#fTo').fill('2026-06-30');
  await page.locator('#btnLapBC').click();
  return page.evaluate((withRows) => Object.fromEntries(['nhapkeo', 'congno', 'tienvay'].map((key) => {
    const table = document.querySelector(`#tbl-${key}`);
    const totals = [...table.querySelectorAll('tfoot td')].map((cell) => cell.textContent.trim());
    const rows = [...table.querySelectorAll('tbody tr')].map((row) =>
      [...row.cells].map((cell) => cell.textContent.trim()));
    return [key, withRows ? { rows, totals } : totals];
  })), includeRows);
}

async function saveBackup(electron, page, filename) {
  await page.locator('[data-target="cauhinh"]').click();
  await electron.evaluate(({ BrowserWindow }, destination) => {
    globalThis.hakBackupComplete = new Promise((resolve) => {
      BrowserWindow.getAllWindows()[0].webContents.session.prependOnceListener('will-download', (_event, item) => {
        item.setSavePath(destination);
        item.once('done', (_event, status) => resolve(status));
      });
    });
  }, filename);
  await page.locator('#btnBackupData').click();
  assert.equal(await electron.evaluate(() => Promise.race([
    globalThis.hakBackupComplete,
    new Promise((resolve) => {
      const timer = setTimeout(() => resolve('timeout'), 30_000);
      timer.unref();
    })
  ])), 'completed');
  return JSON.parse(await readFile(filename, 'utf8')).khoanVay;
}

console.log('Cài bộ cài 1.0.0 và tạo dữ liệu qua giao diện.');
if (!install(legacy)) await extractLegacy();
const old = await openInstalled(false);
const oldBackup = path.join(dir, 'old-backup.json');
let original;
try {
  assert.equal(old.appInfo.version, '1.0.0');
  await seedOldVersion(old.page);
  original = { totals: await snapshot(old.page), loans: await saveBackup(old.electron, old.page, oldBackup) };
  assert(original.totals.nhapkeo.includes('3.600.000'));
  assert(original.totals.tienvay.includes('200.000.000'));
  assert.equal(original.loans.rows.length, 1);
  assert.deepEqual(original.loans.soDuDauSo, { ngay: '2026-06-01', soTien: 3000000 });
} finally {
  await old.electron.close();
}

const licenses = process.env.HAK_QA_LICENSE_DIR;
assert(licenses, 'Thiếu bộ fixture cấp phép.');
const besideKit = path.join(path.dirname(candidate), 'HAK-CaiDat.haksetup');
const besideCode = path.join(path.dirname(candidate), 'HAK-PhanHoi.txt');
const prepare = fileURLToPath(new URL('../../desktop-app/tests/prepare-license-fixtures.mjs', import.meta.url));
const requestFile = path.join(licenses, 'device.hakreq');
async function stageApproval() {
  const result = spawnSync(process.execPath, [prepare], { stdio: 'inherit', timeout: 60_000 });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, 'Tạo yêu cầu ngẫu nhiên cho lần cài thử.');
  await copyFile(path.join(licenses, 'approved-response.txt'), besideCode);
}

console.log('Từ chối cài khi thiếu phản hồi hoặc phản hồi lỗi.');
install(candidate, 31);
await stageApproval();
install(candidate, 31); // A correct reply without an encrypted file is insufficient.
await stageApproval();
await copyFile(path.join(licenses, 'approved.haksetup'), besideKit);
await unlink(besideCode);
install(candidate, 31); // A correct file without the reply is insufficient.
for (const kind of ['wrong-device', 'tampered', 'expired']) {
  await stageApproval();
  await copyFile(path.join(licenses, kind + '.haklic'), besideKit);
  install(candidate, 31);
}

console.log('Cài đè cùng thư mục và mở báo cáo ở chế độ offline.');
await stageApproval();
const previousRequest = JSON.parse(await readFile(requestFile, 'utf8')).device;
await copyFile(path.join(licenses, 'approved-upgrade.haksetup'), besideKit);
install(candidate);
// UX-01 §7: cập nhật thông thường GIỮ giấy phép đang hợp lệ, không đòi cấp lại (phản hồi cũ không cần dùng).
const licensePath = path.join(process.env.LOCALAPPDATA, 'HAK', 'BaoCaoNgay', 'license.haklic');
const keptLicense = await readFile(licensePath);
install(candidate);
assert.deepEqual(await readFile(licensePath), keptLicense, 'Cập nhật không được đổi giấy phép hợp lệ.');
verifyRun(await installedExecutable(), 0);
// Khi KHÔNG còn giấy phép hợp lệ thì cổng cài đặt áp dụng đầy đủ: phản hồi cũ không dùng lại được.
await unlink(licensePath);
install(candidate, 31);
await stageApproval();
assert.notEqual(JSON.parse(await readFile(requestFile, 'utf8')).device, previousRequest);
install(candidate, 31); // The previous approval fails for the new request on the same machine.
await stageApproval();
await copyFile(path.join(licenses, 'approved-upgrade.haksetup'), besideKit);
install(candidate); // phục hồi giấy phép hợp lệ bằng phê duyệt mới
const registeredExe = await installedExecutable();
verifyRun(registeredExe, 0);
const verifier = path.join(installDir, 'resources', 'HAK-License-runtime.exe');
const mismatchedMachine = spawnSync(verifier, ['check-other-machine-qa'], { encoding: 'utf8', timeout: 60_000 });
if (mismatchedMachine.error) throw mismatchedMachine.error;
assert.equal(mismatchedMachine.status, 31);
assert.match(mismatchedMachine.stderr, /HAK-DEVICE-MISMATCH/);
const upgraded = await openInstalled(true);
try {
  assert.equal(upgraded.appInfo.version, expectedVersion);
  assert.equal(upgraded.appInfo.userData, old.appInfo.userData);
  await upgraded.page.reload();
  await waitForReport(upgraded.page, true);
  assert.equal(await upgraded.page.locator('#btnPrecisionSettings').count(), 1, 'Phải dùng mẫu báo cáo mới.');
  const config = JSON.parse(await readFile(path.join(upgraded.appInfo.userData, 'company-config.json'), 'utf8'));
  assert.equal(config.TenCty, company);
  assert.equal(config.PhieuCan, Object.keys(sheets)[0]);
  assert.equal(config.MaHS, '4401220088');
  assert.equal(config.NhaMay, 'HAK-QA');
  assert.deepEqual(await snapshot(upgraded.page), original.totals);
  assert.deepEqual(await saveBackup(upgraded.electron, upgraded.page, path.join(dir, 'after-upgrade.json')), original.loans);
  // Xóa kho thử nghiệm tại renderer rồi khôi phục qua chính ô nhập bản sao cũ.
  await upgraded.electron.evaluate(async ({ BrowserWindow }) => {
    await BrowserWindow.getAllWindows()[0].webContents.session.clearStorageData({ storages: ['indexdb'] });
  });
} finally {
  await upgraded.electron.close();
}

console.log('Khôi phục bản sao 1.0.0 trên kho khoản vay trống.');
const restored = await openInstalled(false);
try {
  await restored.page.reload();
  await waitForReport(restored.page, false);
  await restored.page.locator('[data-target="nganhang"]').click();
  await restored.page.locator('[data-rtab="khoanvay"]').click();
  await restored.page.waitForFunction(() => document.querySelector('#loanSummary').textContent.includes('0 khoản vay'));
  await restored.page.locator('[data-target="cauhinh"]').click();
  // Bản sao lưu do bản 1.0.0 tạo không có manifest định danh: cổng khôi phục (preload → main) chỉ cho đi tiếp sau khi quản trị bản cài được xác thực
  // (QA trả 'allow') VÀ người dùng bấm xác nhận rõ ràng. Hộp thoại gốc của Electron được thay bằng bản ghi để kiểm tra nội dung và chọn "Tôi chắc chắn".
  await restored.electron.evaluate(({ dialog }) => {
    globalThis.__hakDialogs = [];
    dialog.showMessageBox = async (_window, options) => {
      globalThis.__hakDialogs.push({ title: options.title, buttons: options.buttons, defaultId: options.defaultId });
      return { response: 1 };
    };
  });
  await restored.page.locator('#btnRestoreDataInput').setInputFiles(oldBackup);
  await restored.page.waitForFunction(() => document.querySelector('#backupRestoreStatus').textContent.includes('Đã khôi phục'));
  const confirmations = await restored.electron.evaluate(() => globalThis.__hakDialogs);
  assert.equal(confirmations.length, 1, 'Bản sao lưu cũ phải được xác nhận rõ ràng đúng một lần.');
  assert.deepEqual(confirmations[0].buttons, ['Hủy', 'Tôi chắc chắn, tiếp tục']);
  assert.equal(confirmations[0].defaultId, 0, 'Mặc định của hộp xác nhận là Hủy.');
  const loanData = await saveBackup(restored.electron, restored.page, path.join(dir, 'after-restore.json'));
  assert.deepEqual(loanData.soDuDauSo, original.loans.soDuDauSo);
  const loanValues = (rows) => rows.map(({ ngayHachToan, ngayChungTu, tongTienVay }) => ({ ngayHachToan, ngayChungTu, tongTienVay }));
  assert.deepEqual(loanValues(loanData.rows), loanValues(original.loans.rows));
  assert.deepEqual(await snapshot(restored.page), original.totals);
} finally {
  await restored.electron.close();
}

console.log('Khôi phục bị chặn khi xác thực quản trị bản cài không thành công.');
const refused = await openInstalled(false, profile, 'deny');
try {
  await refused.page.reload();
  await waitForReport(refused.page, false);
  await refused.page.locator('[data-target="cauhinh"]').click();
  await refused.electron.evaluate(({ dialog }) => {
    globalThis.__hakDialogs = [];
    dialog.showMessageBox = async (_window, options) => { globalThis.__hakDialogs.push(options.title); return { response: 1 }; };
  });
  await refused.page.locator('#btnRestoreDataInput').setInputFiles(oldBackup);
  await refused.page.waitForFunction(() => document.querySelector('#backupRestoreStatus').textContent.includes('Không khôi phục được'));
  assert.doesNotMatch(await refused.page.locator('#backupRestoreStatus').textContent(), /Đã khôi phục/);
  assert.deepEqual(await refused.electron.evaluate(() => globalThis.__hakDialogs), [], 'Bị từ chối trước khi hỏi xác nhận bản cũ.');
} finally {
  await refused.electron.close();
}

verifyRun(registeredExe, 0);
await unlink(licensePath);
verifyRun(registeredExe, 31);
await stageApproval();
await copyFile(path.join(licenses, 'tampered.haksetup'), besideKit);
install(candidate, 31);
await stageApproval();
await copyFile(path.join(licenses, 'approved.haksetup'), besideKit);
install(candidate);
verifyRun(await installedExecutable(), 0);
{
  const before = await readFile(licensePath);
  install(candidate); // giấy phép đang hợp lệ: cập nhật giữ nguyên, không cần phê duyệt mới
  assert.deepEqual(await readFile(licensePath), before, 'Cập nhật giữ nguyên giấy phép hợp lệ.');
}
const repairProfile = path.join(dir, 'company-file-profile');
const configured = await openInstalled(false, repairProfile);
const companyConfigPath = path.join(configured.appInfo.userData, 'company-config.json');
try {
  const config = JSON.parse(await readFile(companyConfigPath, 'utf8'));
  assert.equal(config.TenCty, 'Công ty HAK QA');
  assert.equal(config.DiaChi, 'Đắk Lắk');
  assert.equal(config.PhieuCan, Object.keys(sheets)[0]);
  assert.equal(config.DNTT, Object.keys(sheets)[1]);
  assert.equal(config.HDNCC, '');
  assert.equal(config.XuatHang, 'https://docs.google.com/spreadsheets/d/hak-windows-qa-XuatHang/edit');
  assert(configured.page.url().endsWith('/report.html'));
  // Sẵn sàng theo TRẠNG THÁI, không theo chữ có sẵn trong HTML tĩnh: bộ nghe điều hướng (legacy-app.js, gắn trước initManagedCompanySettings) đã gắn xong khi khối thẻ Cấu hình được bỏ thuộc tính hidden.
  // Trước đây chỉ chờ có phần tử [role=tab] (có sẵn trong HTML tĩnh) nên có thể bấm Cấu hình khi chưa gắn bộ nghe và hết 30 giây chờ thẻ 'Thông tin công ty'.
  await configured.page.waitForFunction(() => document.querySelector('#configurationTabs')?.hidden === false, null, { timeout: 60_000 });
  console.log('[configured] ' + (await configured.page.evaluate(() => document.body.innerText.slice(0, 200).replace(/\s+/g, ' '))));
  await configured.page.locator('[data-target="cauhinh"]').click();
  await configured.page.getByRole('tab', { name: 'Thông tin công ty' }).click();
  const companyTab = configured.page.getByRole('tabpanel', { name: 'Thông tin công ty' });
  assert.match(await companyTab.innerText(), /Công ty HAK QA/);
  assert.doesNotMatch(await companyTab.innerText(), /docs\.google\.com/);
  assert.equal(await companyTab.locator('input, select, textarea').count(), 0);
} finally {
  await configured.electron.close();
}
// §14: gỡ cài đặt chỉ gỡ chương trình, KHÔNG xóa dữ liệu người dùng và giấy phép (xóa dữ liệu là thao tác riêng có xác nhận, ngoài bộ cài).
{
  const userDataBefore = (await readdir(profile, { recursive: true })).sort();
  assert(userDataBefore.length > 0, 'Thư mục dữ liệu người dùng phải có nội dung trước khi gỡ.');
  const configBefore = await readFile(companyConfigPath, 'utf8');
  assert(existsSync(licensePath), 'Giấy phép phải có trước khi gỡ.');
  const mainExe = await installedExecutable();
  const uninstaller = (await readdir(installDir)).find((name) => /^uninstall.*\.exe$/i.test(name));
  assert(uninstaller, 'Bộ cài phải tạo trình gỡ cài đặt.');
  // _?= : chạy ngay trong thư mục cài và chờ xong (không tự sao chép ra thư mục tạm rồi thoát sớm).
  const removal = spawnSync(path.join(installDir, uninstaller), ['/S', '_?=' + installDir], { timeout: 180_000, encoding: 'utf8' });
  if (removal.error) throw removal.error;
  assert.equal(removal.status, 0, 'Trình gỡ cài đặt phải thoát mã 0: ' + (removal.stderr || removal.stdout));
  assert(!existsSync(mainExe), 'Tệp chạy chính phải bị gỡ.');
  assert.deepEqual((await readdir(profile, { recursive: true })).sort(), userDataBefore, 'Gỡ cài đặt không được xóa hay đổi dữ liệu người dùng.');
  assert.equal(await readFile(companyConfigPath, 'utf8'), configBefore, 'Cấu hình công ty giữ nguyên.');
  assert(existsSync(licensePath), 'Gỡ cài đặt không được xóa giấy phép.');
  console.log('Gỡ cài đặt giữ nguyên dữ liệu người dùng và giấy phép.');
  // Cài lại sau khi gỡ: mỗi lần cài vẫn cần phê duyệt mới (cổng cài đặt theo yêu cầu ngẫu nhiên), nhưng dữ liệu và giấy phép cũ được dùng lại.
  const licenseBeforeReinstall = await readFile(licensePath);
  install(candidate); // giấy phép còn hợp lệ: cài lại giữ nguyên, không hỏi cấp lại
  assert.deepEqual(await readFile(licensePath), licenseBeforeReinstall, 'Cài lại giữ nguyên giấy phép hợp lệ.');
  verifyRun(await installedExecutable(), 0);
  assert.equal(await readFile(companyConfigPath, 'utf8'), configBefore, 'Cài lại không được ghi đè cấu hình công ty đã có.');
  assert(existsSync(licensePath), 'Giấy phép còn sau khi cài lại.');
  for (const entry of userDataBefore) assert(existsSync(path.join(profile, entry)), 'Dữ liệu người dùng còn sau khi cài lại: ' + entry);
  console.log('Cài lại sau khi gỡ: giữ giấy phép hợp lệ, dữ liệu và cấu hình.');
}

async function sha256(file) {
  return createHash('sha256').update(await readFile(file)).digest('hex');
}

async function dataHashes(profilePath, files) {
  const entries = await readdir(profilePath, { recursive: true, withFileTypes: true });
  const dataFiles = entries.filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
    .filter((file) => /^(IndexedDB|Local Storage)[\\/]/.test(path.relative(profilePath, file)));
  for (const store of ['IndexedDB', 'Local Storage']) {
    assert(dataFiles.some((file) => path.relative(profilePath, file).split(path.sep)[0] === store), 'Repair: thiếu tệp từ ' + store);
  }
  const digests = {};
  for (const file of [...files, ...dataFiles]) digests[file] = await sha256(file);
  return digests;
}

async function interruptBeforeCopy(file, fence) {
  assert(!existsSync(fence), 'Setup trước đó đã nhả hàng rào.');
  const setup = spawn(file, ['/D=' + installDir], { stdio: 'ignore' });
  const outcome = new Promise((resolve) => {
    setup.once('error', (error) => resolve({ error }));
    setup.once('exit', (code) => resolve({ code }));
  });
  try {
    if (!setup.pid) throw (await outcome).error;
    const deadline = Date.now() + 30_000;
    let holdingFence = false;
    while (Date.now() < deadline && setup.pid && setup.exitCode === null && setup.signalCode === null) {
      try {
        const owner = JSON.parse(await readFile(fence, 'utf8'));
        if (owner.pid === setup.pid) { holdingFence = true; break; }
      } catch (error) {
        // The helper writes with FileShare.None and can still hold the file when polling.
        if (!['ENOENT', 'EBUSY', 'EACCES', 'EPERM'].includes(error.code)) throw error;
      }
      await delay(100);
    }
    assert(holdingFence, 'Phải quan sát hàng rào của Setup thật trước khi dừng.');
    // Electron-builder's single-instance mutex runs before our install-guard and can abort first.
    install(file, [1, 2, 33, 34]);
    assert.equal(JSON.parse(await readFile(fence, 'utf8')).pid, setup.pid,
      'Setup thứ hai bị từ chối và giữ nguyên hàng rào của Setup thứ nhất.');
    assert(setup.kill(), 'Phải dừng được Setup tương tác.');
    const exit = await outcome;
    if (exit.error) throw exit.error;
    assert(exit.code !== 0, 'Setup bị dừng không được báo cài thành công.');
  } finally {
    if (setup.pid && setup.exitCode === null && setup.signalCode === null && !setup.killed) setup.kill();
    await outcome;
  }
}

// Dừng Setup (im lặng, /S) NGAY KHI nó bắt đầu ghi/thay tệp chương trình trong thư mục cài: quan sát thấy tệp có mtime sau lúc khởi chạy rồi TerminateProcess.
// Không chấp nhận Setup chạy xong trước khi dừng (không bắt được giai đoạn chép ⇒ thất bại, không che lỗi).
async function interruptDuringCopy(file) {
  const started = Date.now();
  const setup = spawn(file, ['/S', '/D=' + installDir], { stdio: 'ignore' });
  const outcome = new Promise((resolve) => {
    setup.once('error', (error) => resolve({ error }));
    setup.once('exit', (code) => resolve({ code }));
  });
  let touched = '';
  try {
    if (!setup.pid) throw (await outcome).error;
    const deadline = Date.now() + 120_000;
    while (!touched && Date.now() < deadline && setup.exitCode === null && setup.signalCode === null) {
      try {
        for (const entry of await readdir(installDir, { recursive: true, withFileTypes: true })) {
          if (!entry.isFile()) continue;
          const full = path.join(entry.parentPath, entry.name);
          if ((await stat(full)).mtimeMs > started) { touched = path.relative(installDir, full); break; }
        }
      } catch (error) {
        if (!['ENOENT', 'EBUSY', 'EACCES', 'EPERM'].includes(error.code)) throw error;
      }
      if (!touched) await delay(5);
    }
    assert(touched, 'Phải quan sát Setup đang ghi tệp chương trình trước khi dừng (Setup đã thoát/hết giờ trước đó).');
    assert(setup.kill(), 'Phải dừng được Setup đang chép tệp.');
    const exit = await outcome;
    if (exit.error) throw exit.error;
    assert(exit.code !== 0, 'Setup bị dừng giữa lúc chép không được báo cài thành công.');
  } finally {
    if (setup.pid && setup.exitCode === null && setup.signalCode === null && !setup.killed) setup.kill();
    await outcome;
  }
  return touched;
}

console.log('Repair: tạo dữ liệu, sao lưu và đăng nhập trong bản cài cần sửa.');
const accountPath = path.join(path.dirname(licensePath), 'account.hakaccount');
const repairLogin = { username: 'repair-admin', password: 'Repair-QA-pass-271' };
const enableRepairLogin = spawnSync(verifier, ['enable-account-qa', repairLogin.username, repairLogin.password], {
  env: { ...process.env, HAK_WORKSPACE_DIR: path.dirname(licensePath) }, encoding: 'utf8', timeout: 60_000
});
if (enableRepairLogin.error) throw enableRepairLogin.error;
assert.equal(enableRepairLogin.status, 0, 'Khởi tạo tài khoản QA cho Repair: ' + enableRepairLogin.stderr);
const beforeRepair = await openInstalled(false, repairProfile, 'allow', repairLogin);
const repairBackup = path.join(dir, 'before-repair.json');
let repairNumbers;
try {
  await beforeRepair.page.reload();
  await waitForReport(beforeRepair.page, false);
  assert.equal((await beforeRepair.page.evaluate(() => window.api.getAccountMode())).mode, 'account');
  // A registered workspace can override the CLI profile. The legacy workspace already contains the restored seed.
  if (beforeRepair.appInfo.userData !== restored.appInfo.userData) await seedLoans(beforeRepair.page);
  repairNumbers = await snapshot(beforeRepair.page, true);
  assert(repairNumbers.nhapkeo.rows.length > 0 && repairNumbers.nhapkeo.totals.includes('3.600.000'));
  assert(repairNumbers.tienvay.rows.length > 0 && repairNumbers.tienvay.totals.includes('200.000.000'));
  await saveBackup(beforeRepair.electron, beforeRepair.page, repairBackup);
} finally {
  await beforeRepair.electron.close();
}
const repairDataDir = beforeRepair.appInfo.userData;
const durableFiles = [licensePath, accountPath, companyConfigPath, repairBackup, oldBackup];
const beforeRepairHashes = await dataHashes(repairDataDir, durableFiles);
const asar = path.join(installDir, 'resources', 'app.asar');
const programBefore = { asar: await sha256(asar), exe: await sha256(await installedExecutable()) };
const fence = path.join(path.dirname(licensePath), 'system', 'setup.lock');

// The real interactive Setup waits for user input before copying the application. Stop that process once it owns the fence.
await interruptBeforeCopy(candidate, fence);
assert.deepEqual(await dataHashes(repairDataDir, durableFiles), beforeRepairHashes,
  'Setup bị dừng trước khi chép chương trình phải giữ mã băm dữ liệu, cấu hình, tài khoản, giấy phép và bản sao.');
assert.equal(await sha256(asar), programBefore.asar, 'Setup bị dừng không làm đổi gói ứng dụng.');
assert.equal(await sha256(await installedExecutable()), programBefore.exe, 'Setup bị dừng không làm đổi tệp chạy chính.');
console.log('Setup thật thứ hai bị từ chối; dừng Setup thứ nhất trước khi chép vẫn giữ SHA-256 dữ liệu và chương trình.');

const asarGood = await readFile(asar);
await writeFile(asar, asarGood.subarray(0, 512)); // Repair cùng phiên bản qua đúng bộ cài sau khi tệp chương trình bị cắt cụt.
assert.notEqual(await sha256(asar), programBefore.asar);
install(candidate);
assert(!existsSync(fence), 'Setup sau khi chạy lại phải nhả hàng rào của phiên bị dừng.');
assert.equal(await sha256(asar), programBefore.asar, 'Repair phải phục hồi mã băm chính xác của app.asar.');
assert.equal(await sha256(await installedExecutable()), programBefore.exe, 'Repair không làm đổi tệp chạy chính.');
assert.deepEqual(await dataHashes(repairDataDir, durableFiles), beforeRepairHashes,
  'Repair giữ SHA-256 của giấy phép, tài khoản, cấu hình, dữ liệu trình duyệt và từng bản sao lưu.');
verifyRun(await installedExecutable(), 0);
const afterRepair = await openInstalled(true, repairProfile, 'allow', repairLogin);
try {
  assert.equal(afterRepair.appInfo.version, expectedVersion);
  assert.equal(afterRepair.appInfo.userData, repairDataDir);
  assert(afterRepair.page.url().endsWith('/report.html'));
  await afterRepair.page.reload();
  await waitForReport(afterRepair.page, true);
  assert.equal((await afterRepair.page.evaluate(() => window.api.getAccountMode())).mode, 'account');
  assert.deepEqual(await snapshot(afterRepair.page, true), repairNumbers,
    'Repair giữ nguyên từng dòng và tổng cộng của Nhập keo, Công nợ và Tiền vay.');
  const backupAfter = path.join(dir, 'after-repair.json');
  await saveBackup(afterRepair.electron, afterRepair.page, backupAfter);
  const before = JSON.parse(await readFile(repairBackup, 'utf8'));
  const after = JSON.parse(await readFile(backupAfter, 'utf8'));
  assert.equal(before.khoanVay.rows.length, 1);
  assert.deepEqual(before.khoanVay.soDuDauSo, { ngay: '2026-06-01', soTien: 3000000 });
  const comparison = compareBackups(before, after, { allow: ['exportedAt'] });
  assert(comparison.identical, 'Repair làm đổi nội dung bản sao lưu: ' + JSON.stringify(comparison.differences));
  assert.equal(await sha256(repairBackup), beforeRepairHashes[repairBackup], 'Bản sao trước Repair giữ nguyên từng byte.');
} finally {
  await afterRepair.electron.close();
}
console.log('Repair: ứng dụng mở lại với tài khoản và giấy phép cũ; dữ liệu, sao lưu, từng dòng và tổng nghiệp vụ khớp.');

// Setup bị dừng GIỮA LÚC chép/thay tệp chương trình: dữ liệu, tài khoản, giấy phép, cấu hình, sao lưu giữ nguyên mã băm; chương trình có thể hỏng nửa chừng
// (ghi nhận trạng thái, không khẳng định ứng dụng chạy được khi chưa chạy lại Setup); chạy lại Setup phục hồi chương trình và ứng dụng mở lại đúng dữ liệu.
// Giới hạn đã biết: không có tự quay lại chương trình cũ (không customUnInstall); khôi phục = chạy lại cùng bộ cài.
{
  // Mốc mới: ứng dụng vừa mở/đóng sau Repair nên Chromium có thể đã ghi lại tệp nội bộ; mốc lấy khi ứng dụng đã đóng, ngay trước khi ngắt Setup.
  const beforeInterruptHashes = await dataHashes(repairDataDir, durableFiles);
  const hashDiff = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]);
  const touched = await interruptDuringCopy(candidate);
  console.log('Setup bị dừng giữa lúc chép; tệp đang bị ghi: ' + touched);
  const afterInterruptHashes = await dataHashes(repairDataDir, durableFiles);
  assert.deepEqual(hashDiff(beforeInterruptHashes, afterInterruptHashes), [],
    'Setup bị dừng giữa lúc chép phải giữ mã băm giấy phép, tài khoản, cấu hình, dữ liệu và bản sao lưu; tệp khác: ' + hashDiff(beforeInterruptHashes, afterInterruptHashes).join(' | '));
  const half = { asar: await sha256(asar).catch(() => 'MAT'), exe: await sha256(await installedExecutable()).catch(() => 'MAT') };
  console.log('Trạng thái chương trình sau gián đoạn: app.asar ' + (half.asar === programBefore.asar ? 'nguyên vẹn' : 'khác bản trước') +
    ', tệp chạy chính ' + (half.exe === programBefore.exe ? 'nguyên vẹn' : 'khác bản trước') + ' (cùng bộ cài nên có thể trùng mã băm nếu ghi chưa đổi nội dung).');
  const probe = spawnSync(await installedExecutable(), ['--hak-check-license'], { windowsHide: true, timeout: 60_000, encoding: 'utf8' });
  console.log('Khởi động kiểm tra giấy phép ngay sau gián đoạn (chỉ ghi nhận): mã ' + (probe.error ? 'lỗi ' + probe.error.code : probe.status));
  install(candidate); // chạy lại Setup: hàng rào của tiến trình đã chết phải được bỏ qua
  assert(!existsSync(fence), 'Setup chạy lại sau gián đoạn phải nhả hàng rào.');
  assert.equal(await sha256(asar), programBefore.asar, 'Chạy lại Setup phải phục hồi chính xác app.asar.');
  assert.equal(await sha256(await installedExecutable()), programBefore.exe, 'Chạy lại Setup phải phục hồi tệp chạy chính.');
  const afterRerunHashes = await dataHashes(repairDataDir, durableFiles);
  assert.deepEqual(hashDiff(beforeInterruptHashes, afterRerunHashes), [],
    'Sau khi chạy lại Setup, dữ liệu/tài khoản/giấy phép/cấu hình/sao lưu vẫn giữ mã băm; tệp khác: ' + hashDiff(beforeInterruptHashes, afterRerunHashes).join(' | '));
  verifyRun(await installedExecutable(), 0);
  const afterInterrupt = await openInstalled(true, repairProfile, 'allow', repairLogin);
  try {
    assert.equal(afterInterrupt.appInfo.version, expectedVersion);
    assert.equal(afterInterrupt.appInfo.userData, repairDataDir);
    await afterInterrupt.page.reload();
    await waitForReport(afterInterrupt.page, true);
    assert.equal((await afterInterrupt.page.evaluate(() => window.api.getAccountMode())).mode, 'account');
    assert.deepEqual(await snapshot(afterInterrupt.page, true), repairNumbers, 'Sau gián đoạn và chạy lại Setup, từng dòng/tổng nghiệp vụ không đổi.');
  } finally {
    await afterInterrupt.electron.close();
  }
  console.log('Setup bị dừng giữa lúc chép: dữ liệu/giấy phép/tài khoản/sao lưu giữ mã băm; chạy lại Setup phục hồi chương trình, ứng dụng mở lại khớp dữ liệu.');
}

// Cài lại ĐÈ lên bản cài nguyên vẹn: cùng một EXE chạy im lặng (/S) HAI lần liên tiếp, không hỏng tệp nào trước đó (khác Repair ở trên, nơi app.asar bị cắt cụt).
// Giữ nguyên: databaseId/danh mục công ty, dữ liệu nghiệp vụ (IndexedDB, Local Storage), tài khoản, giấy phép, cấu hình, bản sao lưu, mốc đồng hồ, mục gỡ cài đặt trong sổ đăng ký
// và chính chương trình đã cài. Chỉ thêm kiểm tra: không nới hay đổi bất kỳ khẳng định nào ở trên.
console.log('Cài lại đè (cùng EXE, im lặng, hai lần) lên bản cài nguyên vẹn: dữ liệu, tài khoản, giấy phép, sao lưu, danh mục, sổ đăng ký.');
{
  const rootDir = path.join(process.env.LOCALAPPDATA, 'HAK', 'BaoCaoNgay');
  // Toàn bộ cây dữ liệu của hồ sơ đang dùng (trừ nhật ký/audit và thư mục hàng rào `system`, nơi Setup được phép ghi tạm). Ứng dụng đã đóng nên không còn ai ghi.
  async function treeDigest(dir) {
    const digests = {};
    async function visit(current) {
      for (const item of await readdir(current, { withFileTypes: true })) {
        const full = path.join(current, item.name);
        const relative = path.relative(dir, full);
        const first = relative.split(path.sep)[0];
        if (/^system$/i.test(first) || /^audit$/i.test(first) || /\.log$/i.test(item.name) || /audit/i.test(item.name)) continue;
        if (item.isDirectory()) await visit(full);
        else if (item.isFile()) digests[relative] = await sha256(full);
      }
    }
    await visit(dir);
    return digests;
  }
  async function stableTree(dir) {
    // Chờ tiến trình Chromium vừa đóng ghi nốt (nếu còn): hai lần chụp liên tiếp phải giống nhau mới coi là mốc ổn định.
    let previous = await treeDigest(dir);
    for (let attempt = 0; attempt < 10; attempt++) {
      await delay(1000);
      const next = await treeDigest(dir);
      if (JSON.stringify(next) === JSON.stringify(previous)) return next;
      previous = next;
    }
    throw new Error('Cây dữ liệu không ổn định sau khi đóng ứng dụng (còn tiến trình ghi): không thể lấy mốc so sánh.');
  }
  function diff(before, after) {
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
    return keys.filter((key) => before[key] !== after[key]).map((key) => (key in after ? (key in before ? 'ĐỔI ' : 'THÊM ') : 'MẤT ') + key);
  }
  function uninstallEntries() {
    // Với -Command, PowerShell ghép mọi đối số sau đó vào câu lệnh (không có $args): nhúng đường dẫn vào chuỗi, nhân đôi dấu nháy đơn.
    const command = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; $loc='" + installDir.replaceAll("'", "''") + "'.TrimEnd('\\'); "
      + "foreach($key in 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall','HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall'){ if(Test-Path $key){ "
      + "Get-ChildItem $key | ForEach-Object { $p=Get-ItemProperty $_.PSPath; $us=[string]$p.UninstallString; $il=[string]$p.InstallLocation; "
      + "if(($il -and $il.TrimEnd('\\') -ieq $loc) -or ($us -and $us.ToLower().Contains($loc.ToLower()))){ "
      + "'{0}|{1}|{2}|{3}|{4}' -f $key,$_.PSChildName,$p.DisplayVersion,$il,$us } } } }";
    const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { encoding: 'utf8', timeout: 60_000 });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, 'Đọc mục gỡ cài đặt trong sổ đăng ký: ' + result.stderr);
    return result.stdout.split(/\r?\n/).filter(Boolean).sort();
  }
  async function companyIdentity() {
    // databaseId của từng hồ sơ: trong danh mục công ty (companies.json, nếu đã có) và trong hak-binding.json của thư mục dữ liệu.
    const identity = {};
    for (const [label, file] of [['registry', path.join(rootDir, 'companies.json')], ['binding', path.join(repairDataDir, 'hak-binding.json')],
      ['binding-root', path.join(rootDir, 'hak-binding.json')]]) {
      if (!existsSync(file)) { identity[label] = null; continue; }
      const parsed = JSON.parse(await readFile(file, 'utf8'));
      identity[label] = label === 'registry' ? (parsed.items || []).map((item) => ({ id: item.id, databaseId: item.databaseId, mst: item.mst })) : { databaseId: parsed.databaseId, mst: parsed.mst };
    }
    return identity;
  }
  const rootFiles = ['companies.json', 'companies.json.lkg', 'workspaces.json', 'license.haklic', 'account.hakaccount', 'company-config.json', path.join('license', 'clock.json')]
    .map((name) => path.join(rootDir, name));
  async function rootDigest() {
    const digests = {};
    for (const file of rootFiles) digests[path.relative(rootDir, file)] = existsSync(file) ? await sha256(file) : null;
    return digests;
  }
  const afterRepairBackup = path.join(dir, 'after-repair.json');
  const keep = [...durableFiles, afterRepairBackup];
  const baseline = {
    tree: await stableTree(repairDataDir),
    durable: await dataHashes(repairDataDir, keep),
    root: await rootDigest(),
    identity: await companyIdentity(),
    entries: uninstallEntries(),
    program: { asar: await sha256(asar), exe: await sha256(await installedExecutable()) }
  };
  assert(baseline.entries.length >= 1, 'Bản cài phải có mục gỡ cài đặt trong sổ đăng ký trỏ tới thư mục cài (đường dẫn: ' + installDir + ').');
  assert(baseline.root['license.haklic'], 'Phải có giấy phép trước khi cài lại.');
  assert.equal(baseline.program.asar, programBefore.asar, 'Mốc chương trình trước khi cài lại bằng mốc đã Repair.');
  console.log('[cài lại đè] mốc: ' + Object.keys(baseline.tree).length + ' tệp dữ liệu, ' + baseline.entries.length + ' mục sổ đăng ký, danh mục/định danh: ' + JSON.stringify(baseline.identity));

  for (const round of [1, 2]) {
    install(candidate);   // cùng EXE, /S, mã thoát 0; giấy phép đang hợp lệ nên không cần phê duyệt mới
    assert(!existsSync(fence), 'Cài lại đè lần ' + round + ' phải nhả hàng rào Setup.');
    const label = 'Cài lại đè lần ' + round;
    assert.deepEqual(await rootDigest(), baseline.root, label + ' giữ SHA-256 giấy phép, tài khoản, cấu hình, danh mục công ty, mốc đồng hồ.');
    assert.deepEqual(await companyIdentity(), baseline.identity, label + ' giữ databaseId/MST của từng hồ sơ.');
    assert.deepEqual(await dataHashes(repairDataDir, keep), baseline.durable, label + ' giữ SHA-256 dữ liệu trình duyệt, giấy phép, tài khoản, cấu hình và từng bản sao lưu.');
    const tree = await treeDigest(repairDataDir);
    assert.deepEqual(diff(baseline.tree, tree), [], label + ' không được thêm/mất/đổi tệp nào trong thư mục dữ liệu.');
    assert.deepEqual(uninstallEntries(), baseline.entries, label + ' giữ nguyên mục gỡ cài đặt (phiên bản, thư mục, trình gỡ).');
    assert.equal(await sha256(asar), baseline.program.asar, label + ' cho ra cùng app.asar.');
    assert.equal(await sha256(await installedExecutable()), baseline.program.exe, label + ' cho ra cùng tệp chạy chính.');
    // Không chạy --hak-check-license trong vòng lặp: lệnh đó ghi mốc đồng hồ và làm đổi clock.json, che mất việc kiểm Setup lần sau.
  }
  verifyRun(await installedExecutable(), 0);
  // Mở lại ứng dụng thật: cùng tài khoản đăng nhập, từng dòng/tổng nghiệp vụ và nội dung sao lưu khớp với trước Repair.
  const reinstalled = await openInstalled(true, repairProfile, 'allow', repairLogin);
  try {
    assert.equal(reinstalled.appInfo.version, expectedVersion);
    assert.equal(reinstalled.appInfo.userData, repairDataDir, 'Cài lại đè không đổi thư mục dữ liệu đang dùng.');
    await reinstalled.page.reload();
    await waitForReport(reinstalled.page, true);
    assert.equal((await reinstalled.page.evaluate(() => window.api.getAccountMode())).mode, 'account');
    assert.deepEqual(await snapshot(reinstalled.page, true), repairNumbers, 'Cài lại đè giữ nguyên từng dòng và tổng cộng của Nhập keo, Công nợ và Tiền vay.');
    const backupReinstalled = path.join(dir, 'after-reinstall.json');
    await saveBackup(reinstalled.electron, reinstalled.page, backupReinstalled);
    const comparison = compareBackups(JSON.parse(await readFile(repairBackup, 'utf8')), JSON.parse(await readFile(backupReinstalled, 'utf8')), { allow: ['exportedAt'] });
    assert(comparison.identical, 'Cài lại đè làm đổi nội dung bản sao lưu: ' + JSON.stringify(comparison.differences));
    for (const file of keep) assert.equal(await sha256(file), baseline.durable[file], 'Bản sao lưu cũ giữ nguyên từng byte: ' + path.basename(file));
  } finally {
    await reinstalled.electron.close();
  }
  console.log('Cài lại đè hai lần: giữ databaseId, dữ liệu nghiệp vụ, tài khoản, giấy phép, bản sao lưu, danh mục, mốc đồng hồ, sổ đăng ký; ứng dụng mở lại khớp từng dòng.');
}

// TC-64: bộ cài KHÔNG chạy khi còn giao dịch dữ liệu chưa kết thúc; không xóa journal; khi xong thì cài được.
{
  const operations = path.join(process.env.LOCALAPPDATA, 'HAK', 'BaoCaoNgay', 'system', 'operations');
  await mkdir(operations, { recursive: true });
  const pending = path.join(operations, 'tc64-pending.json');
  await writeFile(pending, JSON.stringify({ phase: 'COMMITTING' }));
  const licenseBefore = await readFile(licensePath);
  install(candidate, 33);
  assert.equal(await readFile(pending, 'utf8'), JSON.stringify({ phase: 'COMMITTING' }), 'bộ cài không xóa/sửa journal chưa kết thúc');
  assert.deepEqual(await readFile(licensePath), licenseBefore, 'bộ cài bị chặn không đổi giấy phép');
  await unlink(pending);
  // Setup khác đang giữ hàng rào: Setup này bị chặn, không đụng dữ liệu; chủ bị dừng cưỡng chế thì không chặn mãi.
  const other = spawn(process.execPath, ['-e', 'setTimeout(()=>{},120000)'], { stdio: 'ignore' });
  await new Promise((resolve) => setTimeout(resolve, 500));
  const fenceFile = path.join(process.env.LOCALAPPDATA, 'HAK', 'BaoCaoNgay', 'system', 'setup.lock');
  const start = spawnSync(process.execPath, ['-e', "const {processStartMs}=require(process.argv[1]);console.log(processStartMs(Number(process.argv[2])))", path.join(process.cwd(), 'desktop-app', 'registry.js'), String(other.pid)], { encoding: 'utf8' });
  await writeFile(fenceFile, JSON.stringify({ pid: other.pid, startMs: Number(start.stdout.trim()) }));
  install(candidate, 33);
  assert.deepEqual(await readFile(licensePath), licenseBefore, 'Setup bị chặn bởi hàng rào không đổi giấy phép');
  other.kill('SIGKILL');
  await new Promise((resolve) => other.once('exit', resolve));
  install(candidate);
  assert.equal(existsSync(fenceFile), false, 'Setup xong đã nhả hàng rào');
  console.log('Cổng cài đặt: bị chặn khi còn giao dịch dữ liệu, cài lại được khi đã xong.');
}
console.log('PASS: NSIS từ chối phản hồi cũ cùng máy, nạp cấu hình đã ký, nâng cấp, khôi phục dữ liệu và gỡ cài đặt giữ dữ liệu.');
