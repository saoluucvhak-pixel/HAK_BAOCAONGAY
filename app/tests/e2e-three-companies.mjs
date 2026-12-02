// E2E ba công ty trên Electron THẬT (bản đóng gói QA) và helper C# thật, trên runner Windows của CI.
// Kịch bản A → B → C → A: mỗi công ty một thư mục userData riêng, giấy phép riêng (khóa giả lập của CI, MST khác nhau),
// dữ liệu Local Storage và IndexedDB ghi ở công ty này không thấy được ở công ty khác, quay lại A vẫn còn nguyên.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createPrivateKey } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron } from 'playwright';
import { packSetup, response } from '../../desktop-app/tests/ed25519-fixtures.mjs';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('../../desktop-app/', import.meta.url));
const qaDir = process.env.HAK_QA_LICENSE_DIR;
if (process.env.GITHUB_ACTIONS !== 'true' || process.platform !== 'win32' || !qaDir) throw new Error('Chỉ chạy trên runner Windows của CI.');
const { createWorkspaces } = require(path.join(root, 'workspaces.js'));
const helper = path.join(root, 'build', 'license-bin', 'HAK-License.exe');
const unpacked = path.join(root, 'release', 'win-unpacked');
const exe = path.join(unpacked, readdirSync(unpacked).find((name) => /\.exe$/i.test(name) && !/^(uninstall|hak-license)/i.test(name)));
const issuer = createPrivateKey(readFileSync(path.join(qaDir, 'issuer-qa.pem')));

const tmp = mkdtempSync(path.join(tmpdir(), 'hak-e2e3-'));
const local = path.join(tmp, 'local'), roaming = path.join(tmp, 'roaming'), docs = path.join(tmp, 'docs');
const rootDir = path.join(local, 'HAK', 'BaoCaoNgay');
for (const dir of [local, roaming, docs, rootDir]) mkdirSync(dir, { recursive: true });
const baseEnv = { ...process.env, LOCALAPPDATA: local, APPDATA: roaming, HAK_QA_INSTALL_AUTH: 'allow', HAK_DRAIN_TIMEOUT_MS: '2000' };
const sheet = (key, name) => 'https://docs.google.com/spreadsheets/d/e/e2e3-' + key + '-' + name + '/pub?output=csv';
const COMPANIES = ['A', 'B', 'C'].map((key, index) => ({
  key, TenCty: 'Công ty E2E ' + key, DiaChi: 'Đắk Lắk', MST: '040100000' + (index + 1), SDT: '0255 3 888 88' + index,
  DiaChiThuMua: 'Krông Pắc', MaHS: '440122009' + index, PhieuCan: sheet(key, 'pc'), DNTT: sheet(key, 'dntt')
}));
const run = (args, env) => {
  const result = spawnSync(helper, args, { encoding: 'utf8', timeout: 60_000, env });
  assert.equal(result.status, 0, args[0] + ': ' + result.stderr + result.stdout);
};

// 1) Ba giấy phép thật (helper C# QA xác minh) rồi đăng ký ba hồ sơ bằng đúng mô-đun workspaces của ứng dụng.
const ws = createWorkspaces({ rootDir, defaultDataDir: roaming, documentsDir: docs });
const ids = {};
for (const company of COMPANIES) {
  const staging = path.join(tmp, 'staging-' + company.key);
  mkdirSync(staging);
  const env = { ...baseEnv, HAK_WORKSPACE_DIR: staging };
  run(['prepare-install-qa', path.join(staging, 'device.json')], env);
  const { device } = JSON.parse(readFileSync(path.join(staging, 'device.json'), 'utf8'));
  const now = Math.floor(Date.now() / 1000);
  const { MST, TenCty, DiaChi, SDT, DiaChiThuMua, MaHS, PhieuCan, DNTT } = company;
  writeFileSync(path.join(staging, 'a.haksetup'), JSON.stringify(packSetup(issuer, device, { TenCty, DiaChi, MST, SDT, DiaChiThuMua, MaHS, PhieuCan, DNTT }, { issuedAt: now - 60, expiresAt: now + 365 * 86400 })));
  writeFileSync(path.join(staging, 'a.txt'), response(issuer, device));
  run(['accept-install-qa', path.join(staging, 'a.haksetup'), path.join(staging, 'a.txt')], env);
  assert(existsSync(path.join(staging, 'license.haklic')), company.key + ': helper phải ghi giấy phép');
  const made = ws.create({ folder: path.join(docs, company.key), licenseFile: path.join(staging, 'license.haklic'), company });
  assert.equal(made.ok, true, company.key + ': ' + made.error);
  ws.confirmCreate(made.operationId);
  for (const extra of readdirSync(staging).filter((name) => /^account/i.test(name))) cpSync(path.join(staging, extra), path.join(docs, company.key, extra));
  ids[company.key] = made.entry;
}
assert.equal(new Set(Object.values(ids).map((entry) => entry.dataDir)).size, 3);

// 2) A → B → C → A trên Electron thật.
const step = (message) => console.log('[e2e ' + new Date().toISOString().slice(11, 19) + '] ' + message);
// Đóng ứng dụng có hạn 60 giây: treo khi đóng (cổng before-quit chờ tác vụ/hộp thoại) phải báo rõ chứ không đợi hết thời gian của cả bước.
async function closeApp(electron, label) {
  step('đóng ' + label);
  const outcome = await Promise.race([electron.close().then(() => 'closed'), new Promise((resolve) => setTimeout(() => resolve('timeout'), 60_000))]);
  if (outcome === 'timeout') { spawnSync('taskkill', ['/F', '/IM', path.basename(exe)], { stdio: 'ignore' }); throw new Error('Ứng dụng không đóng được trong 60 giây (' + label + '): cổng before-quit đang chờ tác vụ hoặc hộp thoại.'); }
}
async function open(company) {
  step('mở ' + company.key);
  const electron = await _electron.launch({ executablePath: exe, args: ['--hak-workspace=' + ids[company.key].id], env: baseEnv, timeout: 90_000 });
  electron.process().stderr?.on('data', (chunk) => process.stdout.write('[main stderr] ' + chunk));
  const page = await electron.firstWindow();
  page.setDefaultTimeout(30_000);
  await page.context().route('https://docs.google.com/**', (route) => route.abort('internetdisconnected'));
  await page.waitForLoadState('domcontentloaded');
  const info = await electron.evaluate(({ app }) => ({ userData: app.getPath('userData'), sessionData: app.getPath('sessionData') }));
  return { electron, page, info };
}
const idb = (page, action, value) => page.evaluate(async ({ action, value }) => {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('hak-e2e', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('kv');
    request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
  });
  const result = await new Promise((resolve, reject) => {
    const store = db.transaction('kv', action === 'put' ? 'readwrite' : 'readonly').objectStore('kv');
    const request = action === 'put' ? store.put(value, 'owner') : store.get('owner');
    request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
  });
  db.close();
  return result ?? null;
}, { action, value });

// BC-27: bộ nhớ offline (IndexedDB 'baocaongay-offline', khóa theo URL) của công ty này KHÔNG được trả dữ liệu do công ty khác lưu, kể cả khi hai công ty dùng cùng URL Sheet.
const SHARED_URL = 'https://docs.google.com/spreadsheets/d/e/e2e3-shared/pub?output=csv';
const offlineCache = (page, action, owner) => page.evaluate(async ({ action, owner, url }) => {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('baocaongay-offline', 1);
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains('sheets')) request.result.createObjectStore('sheets', { keyPath: 'url' }); };
    request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
  });
  const result = await new Promise((resolve, reject) => {
    const store = db.transaction('sheets', action === 'put' ? 'readwrite' : 'readonly').objectStore('sheets');
    const request = action === 'put' ? store.put({ url, name: 'chung', text: 'csv-cua-' + owner, savedAt: new Date().toISOString(), schema: 1 }) : store.get(url);
    request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
  });
  db.close();
  return action === 'get' ? (result ? result.text : null) : true;
}, { action, owner, url: SHARED_URL });

const seen = [];
for (const [step, key] of ['A', 'B', 'C', 'A'].entries()) {
  const company = COMPANIES.find((item) => item.key === key);
  const { electron, page, info } = await open(company);
  try {
    const folder = path.join(docs, key);
    assert.equal(path.resolve(info.userData).toLowerCase(), folder.toLowerCase(), key + ': userData phải là thư mục riêng của công ty');
    assert.equal(path.resolve(info.sessionData).toLowerCase(), folder.toLowerCase(), key + ': sessionData phải là thư mục riêng của công ty');
    const config = JSON.parse(readFileSync(path.join(folder, 'company-config.json'), 'utf8'));
    assert.equal(config.TenCty, company.TenCty, key + ': cấu hình công ty đúng giấy phép');
    assert.equal(String(config.MST || '').replace(/\D/g, ''), company.MST.replace(/\D/g, ''));
    const local = await page.evaluate(() => localStorage.getItem('hak-e2e-owner'));
    const stored = await idb(page, 'get');
    if (step < 3) {
      assert.equal(local, null, key + ': Local Storage phải trống (không thấy dữ liệu công ty khác)');
      assert.equal(stored, null, key + ': IndexedDB phải trống (không thấy dữ liệu công ty khác)');
      await page.evaluate((owner) => localStorage.setItem('hak-e2e-owner', owner), key);
      await idb(page, 'put', key);
      assert.equal(await offlineCache(page, 'get'), null, key + ': bộ nhớ offline không có dữ liệu của công ty khác (BC-27)');
      await offlineCache(page, 'put', key);
      assert.equal(await offlineCache(page, 'get'), 'csv-cua-' + key);
    } else {
      assert.equal(local, 'A', 'Quay lại A: Local Storage còn nguyên');
      assert.equal(stored, 'A', 'Quay lại A: IndexedDB còn nguyên');
      assert.equal(await offlineCache(page, 'get'), 'csv-cua-A', 'Quay lại A: bộ nhớ offline của A còn nguyên và không bị B/C ghi đè (BC-27)');
    }
    seen.push(key + ' → userData ' + path.basename(info.userData));
  } finally { await closeApp(electron, 'cuối bước'); }
}
// Dữ liệu từng công ty vẫn ở đúng thư mục sau cả chuỗi chuyển đổi: B và C không bị ghi đè bởi A.
for (const key of ['B', 'C']) {
  const { electron, page } = await open(COMPANIES.find((item) => item.key === key));
  try {
    assert.equal(await page.evaluate(() => localStorage.getItem('hak-e2e-owner')), key, key + ': dữ liệu giữ nguyên sau chuỗi A→B→C→A');
    assert.equal(await idb(page, 'get'), key);
  } finally { await closeApp(electron, 'cuối bước'); }
}
// 3) Sao lưu/khôi phục chéo công ty trên Electron thật (TC-11/12/34): bản sao lưu của A bị chặn khi khôi phục vào B; vào đúng A thì được.
// Thư mục sao lưu của A được đăng ký trong danh mục (như người dùng đã chọn); ứng dụng ghi file + manifest định danh vào đó.
mkdirSync(path.join(docs, 'backup-A'), { recursive: true });
ws.registry.checkBackupFolder(ids.A.id, path.join(docs, 'backup-A'), { persist: true });
writeFileSync(path.join(docs, 'A', 'backup-folder.json'), JSON.stringify({ folder: path.join(docs, 'backup-A') }));   // như khi người dùng chọn thư mục trong ứng dụng
let backupA = '';
{
  const { electron, page } = await open(COMPANIES[0]);
  try {
    await page.locator('[data-target="cauhinh"]').click();
    await page.locator('#btnBackupData').click();
    await page.waitForFunction(() => /^(Đã|Lỗi)/.test(document.querySelector('#backupRestoreStatus')?.textContent || ''));
    const text = await page.locator('#backupRestoreStatus').textContent();
    const found = text.match(/Đã lưu file sao lưu "([^"]+)"/);
    assert(found, 'sao lưu phải lưu vào thư mục sao lưu của A. Trang báo: ' + text.slice(0, 400));
    backupA = found[1];
  } finally { await closeApp(electron, 'cuối bước'); }
  assert(existsSync(backupA) && existsSync(backupA + '.manifest.json'), 'có file sao lưu và manifest định danh');
  const manifest = JSON.parse(readFileSync(backupA + '.manifest.json', 'utf8'));
  assert.equal(manifest.productId, 'com.hakgroup.baocaongay');
  assert(JSON.stringify(manifest).includes(ids.A.databaseId) || JSON.stringify(manifest).includes(COMPANIES[0].MST.replace(/\D/g, '')), 'manifest mang định danh công ty A');
}
{
  const { electron, page } = await open(COMPANIES[1]);
  try {
    await page.locator('[data-target="cauhinh"]').click();
    await electron.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 0 }); });   // mọi hộp xác nhận: chọn Hủy
    await page.locator('#btnRestoreDataInput').setInputFiles(backupA);
    await page.waitForFunction(() => /Không khôi phục được/.test(document.querySelector('#backupRestoreStatus')?.textContent || ''));
    assert.doesNotMatch(await page.locator('#backupRestoreStatus').textContent(), /Đã khôi phục/);
    assert.equal(await page.evaluate(() => localStorage.getItem('hak-e2e-owner')), 'B', 'khôi phục chéo bị chặn: dữ liệu B không đổi');
  } finally { await closeApp(electron, 'cuối bước'); }
}
{
  const { electron, page } = await open(COMPANIES[0]);
  try {
    await page.locator('[data-target="cauhinh"]').click();
    await page.locator('#btnRestoreDataInput').setInputFiles(backupA);
    await page.waitForFunction(() => /Đã khôi phục|Không khôi phục được/.test(document.querySelector('#backupRestoreStatus')?.textContent || ''));
    assert.match(await page.locator('#backupRestoreStatus').textContent(), /Đã khôi phục/, 'khôi phục đúng công ty A phải được chấp nhận');
  } finally { await closeApp(electron, 'cuối bước'); }
}
// 4) Task drain trên Electron thật (HAK_TASK_DRAIN_STANDARD D02/D06): form nhập dở và tác vụ đang chạy chặn việc đổi công ty.
{
  const { electron, page } = await open(COMPANIES[2]);
  const answers = [];
  try {
    await electron.evaluate(({ dialog }) => {
      globalThis.__hakAsked = []; globalThis.__hakAnswer = {};
      dialog.showMessageBox = async (_window, options) => {
        globalThis.__hakAsked.push(options.title);
        const answer = globalThis.__hakAnswer[options.title];
        return { response: answer === undefined ? 1 : answer };
      };
    });
    const answer = (title, response) => electron.evaluate((_electron, args) => { globalThis.__hakAnswer[args.title] = args.response; }, { title, response });
    const asked = () => electron.evaluate(() => globalThis.__hakAsked.splice(0));
    // D02: gõ dở vào biểu mẫu khoản vay → hỏi; "Ở lại để lưu" (0) không đổi; dữ liệu đang nhập còn nguyên.
    await page.locator('[data-target="nganhang"]').click();
    await page.locator('[data-rtab="khoanvay"]').click();
    await page.locator('#btnLoanAdd').click();
    await page.locator('#loan_tongTienVay').click();
    await page.keyboard.type('12345');   // phím thật (sự kiện tin cậy); fill() chỉ phát sự kiện giả lập
    await answer('Đổi công ty', 0); await answer('Có thay đổi chưa lưu', 0);
    const stayed = await page.evaluate(() => window.api.switchCompany());
    assert.equal(stayed.canceled, true, 'switchCompany trả: ' + JSON.stringify(stayed));
    assert.equal(stayed.reason, 'UNSAVED_CHANGES');
    assert.deepEqual(await asked(), ['Đổi công ty', 'Có thay đổi chưa lưu']);
    assert.equal((await page.locator('#loan_tongTienVay').inputValue()).replace(/\D/g, ''), '12345', 'Ở lại: dữ liệu đang nhập không mất');
    answers.push('D02 form chưa lưu → ở lại: không đổi công ty, dữ liệu nhập còn nguyên');
    // D06: tác vụ đang chạy (cửa sổ xác minh giấy phép của helper C# thật) → drain hết hạn → hỏi → Hủy: không đổi, không ép thoát.
    await page.locator('#btnLoanCancel, [data-close], .modalActions button.secondary').first().click().catch(() => {});
    await page.reload();
    await page.waitForLoadState('domcontentloaded');
    const longTask = page.evaluate(() => window.api.openConfig()).catch(() => null);
    await new Promise((resolve) => setTimeout(resolve, 2500));
    await answer('Đổi công ty', 0); await answer('Còn tác vụ đang chạy', 1);
    const started = Date.now();
    const blocked = await page.evaluate(() => window.api.switchCompany());
    assert.equal(blocked.canceled, true, 'switchCompany trả: ' + JSON.stringify(blocked));
    assert.equal(blocked.reason, 'TASKS_RUNNING');
    assert(Date.now() - started >= 1500, 'phải chờ drain trước khi hỏi');
    assert((await asked()).includes('Còn tác vụ đang chạy'));
    const stillAlive = await page.evaluate(() => window.api.backupFolder());
    assert.equal(typeof stillAlive, 'string', 'Hủy: ứng dụng vẫn hoạt động, không bị ép thoát');
    answers.push('D06 tác vụ đang chạy → drain hết hạn → hỏi → Hủy: không đổi công ty, không ép thoát');
    void longTask;
  } finally {
    // Tác vụ đang chạy (cửa sổ helper) chặn thoát đúng như thiết kế: kết thúc helper trước để ứng dụng đóng được.
    spawnSync('taskkill', ['/F', '/IM', 'HAK-License-runtime.exe'], { stdio: 'ignore' });
    await Promise.race([electron.close(), new Promise((resolve) => setTimeout(resolve, 20_000))]);
    spawnSync('taskkill', ['/F', '/IM', path.basename(exe)], { stdio: 'ignore' });
  }
  seen.push(...answers);
}
rmSync(tmp, { recursive: true, force: true });
console.log('PASS: E2E 3 công ty trên Electron thật (A→B→C→A, relaunch), userData/sessionData/giấy phép/Local Storage/IndexedDB riêng; sao lưu của A bị chặn ở B, khôi phục đúng A được:\n- ' + seen.join('\n- '));
