import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron } from 'playwright';
import { compareBackups } from '../../desktop-app/tests/compare-backups.mjs';
import { genDNTT, genHDNCC, genHosokeo, genPhieuCan, toCSV } from './fixtures.mjs';
import { expectedAfterUpgrade, expectedFixtureTons } from './approved-report-changes.mjs';

// Nâng cấp từ nguồn production 2.6.1 (dựng QA với khóa thử, CÙNG khóa với candidate) lên candidate: cài mới có giấy phép, tạo dữ liệu qua giao diện,
// cài đè candidate, đối chiếu dữ liệu/giấy phép/cấu hình. Đây là nguồn QA tương đương, KHÔNG phải bộ cài production đã ký bằng khóa HAK thật.
const [base, candidate] = process.argv.slice(2);
const { version: expectedVersion } = JSON.parse(await readFile(new URL('../../desktop-app/package.json', import.meta.url), 'utf8'));
const { version: baseVersion } = JSON.parse(await readFile(new URL('../../base/desktop-app/package.json', import.meta.url), 'utf8'));
assert(process.env.GITHUB_ACTIONS === 'true' && process.platform === 'win32' && base && candidate, 'Chạy trên runner Windows tạm thời với hai đường dẫn bộ cài.');
assert.equal(baseVersion, '2.6.1', 'Nguồn nền phải là 2.6.1.');
process.on('uncaughtExceptionMonitor', (error) => {
  const details = (error.stack || String(error)).replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
  console.error('::error::' + details);
});
const dir = await mkdtemp(path.join(tmpdir(), 'hak-upgrade-'));
const installDir = path.join(dir, 'installed');
const profile = path.join(dir, 'profile');
const installerScript = fileURLToPath(new URL('../../desktop-app/tests/install-for-test.ps1', import.meta.url));
const company = 'Công ty HAK QA';
const csvRows = genPhieuCan(3).map((row) => ({
  ...row, 'Ngày cân 1': '15/6/2026', 'Ngày cân 2': '15/6/2026',
  'Thành tiền': '1200000', 'KL hàng (KG)': '1000'
}));
const payments = genDNTT(csvRows, 2).map((row) => ({
  ...row, 'Ngày thanh toán': '16/6/2026', 'Thành tiền': '500000'
}));
const forests = genHosokeo(2).map((row, index) => ({
  ...row, 'Ngày nhập': '15/6/2026', 'Khối lượng (Tấn)': ['12.250', '7.125'][index],
  'Đơn giá': '1000000', 'Thanh toán': ['12250000', '7125000'][index]
}));
const sources = { PhieuCan: csvRows, DNTT: payments, HDNCC: genHDNCC(payments), Hosokeo: forests };
const sheets = Object.fromEntries(Object.entries(sources).map(([key, rows]) => [
  `https://docs.google.com/spreadsheets/d/e/hak-windows-qa-${key}/pub?output=csv`, toCSV(rows)
]));

function install(file, expected = 0) {
  const result = spawnSync('powershell.exe', ['-NoProfile', '-File', installerScript, path.resolve(file), installDir], { stdio: 'inherit', timeout: 180_000 });
  if (result.error) throw result.error;
  assert.equal(result.status, expected, 'NSIS exit code for ' + path.basename(file));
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
async function openInstalled(offline, userProfile = profile, installAuth = 'allow') {
  const electron = await _electron.launch({
    executablePath: await installedExecutable(),
    args: ['--hak-workspace=last', '--user-data-dir=' + userProfile, '--host-resolver-rules=MAP docs.google.com ~NOTFOUND'],
    env: { ...process.env, HAK_QA_INSTALL_AUTH: installAuth },
    timeout: 60_000
  });
  try {
    const page = await electron.firstWindow();
    page.setDefaultTimeout(30_000);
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

async function seedData(page) {
  await waitForReport(page, false);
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


async function snapshot(page) {
  await page.locator('#fFrom').fill('2026-06-01');
  await page.locator('#fTo').fill('2026-06-30');
  await page.locator('#btnLapBC').click();
  return page.evaluate(() => {
    const tables = ['nhapkeo', 'xecho', 'thanhtoan', 'congno', 'hotro', 'trogia', 'tonghoptro', 'hoahong',
      'tonghop', 'bklsct', 'bklsth', 'tautonghop', 'tienvay', 'thtt', 'tndn', 'pnk'];
    const text = (table, selector) => [...table.querySelectorAll(selector)].map((row) =>
      [...row.cells].map((cell) => cell.textContent.trim()));
    return Object.fromEntries(tables.map((key) => {
      const table = document.querySelector(`#tbl-${key}`);
      if (!table?.tHead) throw new Error('Missing rendered report table ' + key);
      return [key, { head: text(table, 'thead tr'), rows: text(table, 'tbody tr'), totals: text(table, 'tfoot tr') }];
    }));
  });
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


const licenses = process.env.HAK_QA_LICENSE_DIR;
assert(licenses, 'Thiếu bộ fixture cấp phép.');
const prepare = fileURLToPath(new URL('../../desktop-app/tests/prepare-license-fixtures.mjs', import.meta.url));
async function stageApproval(installerFile) {
  const result = spawnSync(process.execPath, [prepare], { stdio: 'inherit', timeout: 60_000 });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, 'Tạo yêu cầu ngẫu nhiên cho lần cài.');
  await copyFile(path.join(licenses, 'approved-response.txt'), path.join(path.dirname(installerFile), 'HAK-PhanHoi.txt'));
  await copyFile(path.join(licenses, 'approved-forestry.haksetup'), path.join(path.dirname(installerFile), 'HAK-CaiDat.haksetup'));
}

console.log('Cài nguồn production 2.6.1 (QA, khóa thử) có giấy phép và tạo dữ liệu qua giao diện.');
await stageApproval(base);
install(base);
const before = await openInstalled(false);
let original, backupBefore;
try {
  assert.equal(before.appInfo.version, '2.6.1');
  await seedData(before.page);
  original = { reports: await snapshot(before.page), loans: await saveBackup(before.electron, before.page, path.join(dir, 'before.json')) };
  backupBefore = JSON.parse(await readFile(path.join(dir, 'before.json'), 'utf8'));
  assert.equal(original.reports.nhapkeo.rows.length, 3, 'Ba phiếu cân thực sự có mặt trong báo cáo.');
  assert.equal(original.reports.bklsct.rows.length, 2, 'Hai hồ sơ lâm sản thực sự có mặt trong báo cáo. Dòng thực tế: ' + JSON.stringify(original.reports.bklsct.rows) + ' | trạng thái: ' + await before.page.locator('#statusText').textContent());
  for (const amount of ['12.250.000', '7.125.000']) {
    assert(original.reports.bklsct.rows.some((row) => row.includes(amount)), 'Từng dòng hồ sơ phải mang giá trị fixture: ' + amount);
  }
  assert(original.reports.bklsct.totals.flat().includes('19.375.000'));
  assert(original.reports.nhapkeo.totals.flat().includes('3.600.000'));
  assert(original.reports.tienvay.totals.flat().includes('200.000.000'));
  assert.equal(original.loans.rows.length, 1);
} finally {
  await before.electron.close();
}
const configBefore = JSON.parse(await readFile(path.join(before.appInfo.userData, 'company-config.json'), 'utf8'));

console.log('Cài đè candidate lên bản 2.6.1: giữ dữ liệu, tài khoản, giấy phép, cấu hình.');
await stageApproval(candidate);
const licenseFile = path.join(process.env.LOCALAPPDATA, 'HAK', 'BaoCaoNgay', 'license.haklic');
const licenseBefore = await readFile(licenseFile);
install(candidate);
assert.deepEqual(await readFile(licenseFile), licenseBefore, 'UX-01 §7: nâng cấp thông thường giữ nguyên giấy phép hợp lệ, không cấp lại.');
verifyRun(await installedExecutable(), 0);
const after = await openInstalled(true);
try {
  assert.equal(after.appInfo.version, expectedVersion);
  assert.equal(after.appInfo.userData, before.appInfo.userData, 'userData giữ nguyên sau nâng cấp.');
  await after.page.reload();
  await waitForReport(after.page, true);
  const configAfter = JSON.parse(await readFile(path.join(after.appInfo.userData, 'company-config.json'), 'utf8'));
  assert.equal(configAfter.TenCty, company);
  assert.deepEqual(configAfter, configBefore, 'MST và tất cả nguồn dữ liệu/cấu hình giữ nguyên sau nâng cấp.');
  const reportsAfter = await snapshot(after.page);
  // Bản trước được chuyển đổi đúng theo các sửa chủ repo đã duyệt 13/12/2026 (xem approved-report-changes.mjs) rồi so nguyên vẹn.
  for (const [key, report] of Object.entries(original.reports)) {
    assert.deepEqual(reportsAfter[key], expectedFixtureTons(key, expectedAfterUpgrade(key, report)), key + ': tiêu đề, từng dòng và tổng cộng trước/sau nâng cấp.');
  }
  assert.deepEqual(await saveBackup(after.electron, after.page, path.join(dir, 'after.json')), original.loans, 'Khoản vay trước/sau khớp.');
  const backupAfter = JSON.parse(await readFile(path.join(dir, 'after.json'), 'utf8'));
  // So sánh toàn bộ sao lưu theo khóa dữ liệu: in mọi khác biệt (siêu dữ liệu như thời điểm sao lưu được phép khác); khóa dữ liệu người dùng phải khớp.
  const result = compareBackups(backupBefore, backupAfter, { allow: ['exportedAt', 'appVersion'] });
  assert.deepEqual(result.differences, [], 'Tất cả khóa nghiệp vụ trong file sao lưu phải khớp trước/sau.');
  assert.deepEqual(backupAfter.data, backupBefore.data, 'Mọi hồ sơ và danh mục sao lưu phải khớp chính xác từng trường.');
} finally {
  await after.electron.close();
}
console.log('PASS: nâng cấp từ nguồn production 2.6.1 (QA tương đương) lên candidate: dữ liệu, số liệu báo cáo, khoản vay, giấy phép và cấu hình được giữ nguyên.');
