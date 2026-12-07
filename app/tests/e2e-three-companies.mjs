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
import XLSX from 'xlsx';
import { packSetup, response } from '../../desktop-app/tests/ed25519-fixtures.mjs';
import { checkBusinessScope } from './e2e-business-workspaces.mjs';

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
const baseEnv = { ...process.env, LOCALAPPDATA: local, APPDATA: roaming, HAK_QA_INSTALL_AUTH: 'allow', HAK_DRAIN_TIMEOUT_MS: '2000', HAK_QA_LOG_QUIT_GATE: '1' };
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

// Trang vừa mở có thể chưa gắn xong trình xử lý tab: bấm lại cho đến khi tab cấu hình hiện (nút sao lưu nhìn thấy được).
async function openConfigTab(page) {
  for (let attempt = 1; attempt <= 5; attempt++) {
    await page.locator('[data-target="cauhinh"]').click();
    if (await page.locator('#btnBackupData').isVisible()) return;
    await page.waitForTimeout(1000);
  }
  await page.locator('#btnBackupData').waitFor({ state: 'visible', timeout: 10_000 });
}
// Như openConfigTab: trang vừa mở có thể chưa gắn xong trình xử lý tab, nên bấm lại cho đến khi tab khoản vay hiện.
async function openLoanTab(page) {
  for (let attempt = 1; attempt <= 5; attempt++) {
    await page.locator('[data-target="nganhang"]').click();
    await page.locator('[data-rtab="khoanvay"]').click({ timeout: 3_000 }).catch(() => null);
    if (await page.locator('#btnLoanAdd').isVisible()) return;
    await page.waitForTimeout(1000);
  }
  await page.locator('#btnLoanAdd').waitFor({ state: 'visible', timeout: 10_000 });
}
// 2) A → B → C → A trên Electron thật.
const step = (message) => console.log('[e2e ' + new Date().toISOString().slice(11, 19) + '] ' + message);
// Đóng ứng dụng có hạn 60 giây: treo khi đóng (cổng before-quit chờ tác vụ/hộp thoại) phải báo rõ chứ không đợi hết thời gian của cả bước.
async function closeApp(electron, label) {
  step('đóng ' + label);
  let openBoxes = 'không đọc được';
  try {
    openBoxes = await (await electron.firstWindow()).evaluate(() => JSON.stringify([...document.querySelectorAll('dialog[open], [role="dialog"], .modalOverlay.active')]
      .map((box) => box.tagName + '#' + box.id + '.' + box.className)));
  } catch { /* cửa sổ đã đóng */ }
  step('khung nhập còn mở trước khi đóng: ' + openBoxes);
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
const offlineCache = (page, action, owner, requestedUrl = SHARED_URL) => page.evaluate(async ({ action, owner, url }) => {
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
}, { action, owner, url: requestedUrl });

// TC-41 packaged-code regression: validate the function from the actual installed app.asar,
// not a copy from the checkout. This is a packaged-code check; UI import/IPC is separately scoped.
async function verifyPackagedCompanyConfig(electron) {
  const result = await electron.evaluate(({ app }) => {
    const fs = require('node:fs');
    const path = require('node:path');
    const vm = require('node:vm');
    const appPath = app.getAppPath();
    if (!appPath.toLowerCase().endsWith('.asar')) throw new Error('TC-41 yêu cầu app.asar đóng gói: ' + appPath);
    const source = fs.readFileSync(path.join(appPath, 'main.js'), 'utf8');
    const start = source.indexOf('function validateCompanyConfig(');
    const end = source.indexOf('function persistCompanyConfig(', start);
    if (start < 0 || end <= start) throw new Error('TC-41: không tìm thấy bộ kiểm tra trong app.asar');
    const { validateUrl } = require(path.join(appPath, 'app', 'source-validator.js'));
    const context = { validateUrl, validate: null };
    vm.createContext(context);
    vm.runInContext(source.slice(start, end) + '\\nvalidate = validateCompanyConfig;', context);
    const sheet = (part) => 'https://docs.google.com/spreadsheets/d/e/' + part + '/pub?output=csv';
    const base = { TenCty: 'Công ty QA', PhieuCan: sheet('pc'), DNTT: sheet('tt') };
    const missingName = Object.assign(Object.create({ TenCty: 'GIẢ MẠO' }), { PhieuCan: base.PhieuCan, DNTT: base.DNTT });
    const inheritedExtra = Object.assign(Object.create({ MST: 'MST-KẾ-THỪA' }), base);
    const denied = context.validate(missingName);
    const accepted = context.validate(inheritedExtra);
    return {
      packaged: appPath,
      rejectsInheritedRequired: denied.ok === false && !denied.config,
      ignoresInheritedOptional: accepted.ok === true && accepted.config.MST === '',
      regularAccepted: context.validate(base).ok === true
    };
  });
  assert.equal(result.rejectsInheritedRequired, true, 'TC-41 app.asar: không cho kế thừa trường bắt buộc');
  assert.equal(result.ignoresInheritedOptional, true, 'TC-41 app.asar: không nhận MST kế thừa');
  assert.equal(result.regularAccepted, true, 'TC-41 app.asar: cấu hình hợp lệ vẫn được nhận');
  step('TC-41 kiểm tra hàm mã đóng gói trên Electron thật: PASS');
}

const seen = [];
const businessBaselines = new Map();
for (const [step, key] of ['A', 'B', 'C', 'A'].entries()) {
  const company = COMPANIES.find((item) => item.key === key);
  const { electron, page, info } = await open(company);
  try {
    const folder = path.join(docs, key);
    if (step === 0) await verifyPackagedCompanyConfig(electron);
    assert.equal(path.resolve(info.userData).toLowerCase(), folder.toLowerCase(), key + ': userData phải là thư mục riêng của công ty');
    assert.equal(path.resolve(info.sessionData).toLowerCase(), folder.toLowerCase(), key + ': sessionData phải là thư mục riêng của công ty');
    const config = JSON.parse(readFileSync(path.join(folder, 'company-config.json'), 'utf8'));
    assert.equal(config.TenCty, company.TenCty, key + ': cấu hình công ty đúng giấy phép');
    assert.equal(String(config.MST || '').replace(/\D/g, ''), company.MST.replace(/\D/g, ''));
    assert.equal(config.PhieuCan, company.PhieuCan);
    assert.equal(config.DNTT, company.DNTT);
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
    const baseline = businessBaselines.get(key);
    const snapshot = await checkBusinessScope(page, company, { baseline, otherCompanies: COMPANIES });
    if (!baseline) businessBaselines.set(key, snapshot);
    seen.push(key + ' → userData ' + path.basename(info.userData));
  } finally { await closeApp(electron, 'cuối bước'); }
}
// Dữ liệu từng công ty vẫn ở đúng thư mục sau cả chuỗi chuyển đổi: B và C không bị ghi đè bởi A.
for (const key of ['B', 'C']) {
  const company = COMPANIES.find((item) => item.key === key);
  const { electron, page } = await open(company);
  try {
    assert.equal(await page.evaluate(() => localStorage.getItem('hak-e2e-owner')), key, key + ': dữ liệu giữ nguyên sau chuỗi A→B→C→A');
    assert.equal(await idb(page, 'get'), key);
    await checkBusinessScope(page, company, { baseline: businessBaselines.get(key), otherCompanies: COMPANIES });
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
    await openConfigTab(page);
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
    await openConfigTab(page);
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
    await openConfigTab(page);
    await page.locator('#btnRestoreDataInput').setInputFiles(backupA);
    await page.waitForFunction(() => /Đã khôi phục|Không khôi phục được/.test(document.querySelector('#backupRestoreStatus')?.textContent || ''));
    assert.match(await page.locator('#backupRestoreStatus').textContent(), /Đã khôi phục/, 'khôi phục đúng công ty A phải được chấp nhận');
  } finally { await closeApp(electron, 'cuối bước'); }
}
// 3b) TC-12/TC-34 trên Electron thật: bản sao lưu KHÁC SẢN PHẨM, bị SỬA NỘI DUNG (cùng kích thước) và có SCHEMA MỚI HƠN đều bị chặn TRƯỚC khi thay dữ liệu.
// Mỗi biến thể là bản sao của bản sao lưu hợp lệ của A (cùng tên tệp, manifest sửa tương ứng) chọn qua ô "Khôi phục dữ liệu"; dữ liệu đang có của A phải còn nguyên.
{
  const variant = (label, edit) => {
    const folder = path.join(tmp, 'bien-the-' + label);
    mkdirSync(folder, { recursive: true });
    const file = path.join(folder, path.basename(backupA));
    const edited = edit(readFileSync(backupA), JSON.parse(readFileSync(backupA + '.manifest.json', 'utf8')));
    writeFileSync(file, edited.body);
    writeFileSync(file + '.manifest.json', JSON.stringify(edited.manifest));
    return file;
  };
  const variants = [
    ['khác sản phẩm (TC-12)', variant('san-pham', (body, manifest) => ({ body, manifest: { ...manifest, productId: 'com.hakgroup.khac' } }))],
    ['nội dung bị sửa, cùng kích thước (TC-34)', variant('noi-dung', (body, manifest) => {
      const text = body.toString('utf8');
      const at = text.search(/[a-pr-z]{4}/);
      assert(at >= 0, 'tệp sao lưu phải có chuỗi chữ thường để sửa');
      const edited = Buffer.from(text.slice(0, at) + 'qqqq' + text.slice(at + 4), 'utf8');
      assert.equal(edited.length, body.length); assert.notDeepEqual(edited, body);
      return { body: edited, manifest };
    })],
    ['schema sao lưu mới hơn (TC-34)', variant('schema', (body, manifest) => ({ body, manifest: { ...manifest, backupFormatVersion: 3 } }))],
  ];
  const { electron, page } = await open(COMPANIES[0]);
  try {
    await openConfigTab(page);
    await electron.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 0 }); });   // mọi hộp xác nhận: chọn Hủy
    await page.evaluate(() => localStorage.setItem('hak-e2e-marker', 'truoc-khi-thu-khoi-phuc-xau'));
    for (const [label, file] of variants) {
      await page.evaluate(() => { document.querySelector('#backupRestoreStatus').textContent = ''; });
      await page.locator('#btnRestoreDataInput').setInputFiles(file);
      await page.waitForFunction(() => /Không khôi phục được|Đã khôi phục/.test(document.querySelector('#backupRestoreStatus')?.textContent || ''));
      const status = await page.locator('#backupRestoreStatus').textContent();
      assert.match(status, /Không khôi phục được/, label + ': phải bị chặn. Trang báo: ' + status.slice(0, 300));
      assert.doesNotMatch(status, /Đã khôi phục/, label);
      assert.equal(await page.evaluate(() => localStorage.getItem('hak-e2e-marker')), 'truoc-khi-thu-khoi-phuc-xau', label + ': bị chặn trước khi thay dữ liệu, dữ liệu đang có của A không đổi');
      assert.equal(await page.evaluate(() => localStorage.getItem('hak-e2e-owner')), 'A', label + ': dữ liệu A còn nguyên');
    }
    await page.evaluate(() => localStorage.removeItem('hak-e2e-marker'));
  } finally { await closeApp(electron, 'cuối bước'); }
  seen.push('khôi phục bản sao lưu khác sản phẩm / sửa nội dung / schema mới hơn bị chặn trước khi thay dữ liệu (TC-12, TC-34)');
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
    await openLoanTab(page);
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
// 5) Xác nhận Main đợi từng tác vụ thật của renderer, rồi cho tác vụ kết thúc và kiểm dữ liệu.
{
  const { electron, page } = await open(COMPANIES[2]);
  try {
    await electron.evaluate(({ dialog }) => {
      globalThis.hakDrainDetails = [];
      dialog.showMessageBox = async (_parent, options) => {
        if (options.title === 'Còn tác vụ đang chạy') globalThis.hakDrainDetails.push(options.detail);
        return { response: options.title === 'Đổi công ty' ? 0 : 1 };
      };
    });
    const switchWhileBusy = async (name) => {
      const decision = await page.evaluate(() => window.api.switchCompany());
      assert.equal(decision.reason, 'TASKS_RUNNING', name + ': ' + JSON.stringify(decision));
      const details = await electron.evaluate(() => globalThis.hakDrainDetails.splice(0));
      assert(details.some((detail) => detail.includes('trang:' + name)), name + ': Main phải chờ chính tác vụ này: ' + details.join(' '));
    };

    // Giao dịch ghi thật: mỗi callback IndexedDB nối một request để giữ giao dịch sống.
    await page.evaluate(() => {
      window.hakHoldIdb = true;
      window.hakIdbResult = new Promise((resolve, reject) => {
        const openDb = indexedDB.open('hak-e2e-drain', 1);
        openDb.onupgradeneeded = () => openDb.result.createObjectStore('kv');
        openDb.onerror = () => reject(openDb.error);
        openDb.onsuccess = () => {
          const db = openDb.result, tx = db.transaction('kv', 'readwrite');
          const store = tx.objectStore('kv');
          tx.oncomplete = () => { db.close(); resolve('complete'); };
          tx.onabort = () => { db.close(); reject(tx.error); };
          store.put('ghi-cua-C', 'owner');
          const keepAlive = () => {
            if (window.hakHoldIdb) store.get('owner').onsuccess = keepAlive;
          };
          keepAlive();
          window.hakIdbReady = true;
        };
      });
    });
    await page.waitForFunction(() => window.hakIdbReady);
    await switchWhileBusy('indexeddb');
    assert.equal(await page.evaluate(async () => { window.hakHoldIdb = false; return window.hakIdbResult; }), 'complete');
    const recorded = await page.evaluate(() => new Promise((resolve, reject) => {
      const db = indexedDB.open('hak-e2e-drain');
      db.onerror = () => reject(db.error);
      db.onsuccess = () => {
        const read = db.result.transaction('kv').objectStore('kv').get('owner');
        read.onerror = () => { db.result.close(); reject(read.error); };
        read.onsuccess = () => { db.result.close(); resolve(read.result); };
      };
    }));
    assert.equal(recorded, 'ghi-cua-C', 'hủy đổi: giao dịch cũ hoàn thành đúng dữ liệu của C');

    // Worker thật: phản hồi tiến độ giữ tên tác vụ; chỉ phản hồi cuối đúng id mới giải phóng.
    await page.evaluate(() => {
      const code = 'onmessage = ({data}) => {' +
        'postMessage({id:data.id,done:false});' +
        'data.port.onmessage = () => { postMessage({id:data.id,done:true,value:135}); data.port.close(); };' +
        '};';
      const url = URL.createObjectURL(new Blob([code], { type: 'application/javascript' }));
      const worker = new Worker(url), channel = new MessageChannel();
      window.hakReleaseWorker = () => channel.port1.postMessage('finish');
      window.hakWorkerResult = new Promise((resolve, reject) => {
        worker.onerror = reject;
        worker.onmessage = (event) => {
          if (!event.data.done) { window.hakWorkerReady = true; return; }
          channel.port1.close();
          worker.terminate();
          URL.revokeObjectURL(url);
          resolve(event.data.value);
        };
      });
      worker.postMessage({ id: 'held-worker', port: channel.port2 }, [channel.port2]);
    });
    await page.waitForFunction(() => window.hakWorkerReady);
    await switchWhileBusy('worker');
    assert.equal(await page.evaluate(() => { window.hakReleaseWorker(); return window.hakWorkerResult; }), 135);

    // Bấm đúng nút nhập/xuất. Giữ điểm bất đồng bộ đầu vào/ra để thời điểm kiểm tra không phụ thuộc tốc độ runner.
    await openLoanTab(page);
    await page.evaluate(() => {
      const original = File.prototype.arrayBuffer;
      File.prototype.arrayBuffer = function (...args) {
        File.prototype.arrayBuffer = original;
        return new Promise((resolve) => { window.hakReleaseExcelRead = resolve; }).then(() => original.apply(this, args));
      };
    });
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
      ['Ngày hạch toán', 'Ngày chứng từ', 'Tổng tiền vay'], ['12/01/2026', 'PC-271', 7654321]
    ]), 'TH_VAY');
    await page.locator('#tienVayFileInput').setInputFiles({
      name: 'drain.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' })
    });
    await page.waitForFunction(() => typeof window.hakReleaseExcelRead === 'function');
    await switchWhileBusy('nhap-excel');
    await page.evaluate(() => window.hakReleaseExcelRead());
    await page.locator('#btnLoanImportAppend').click();
    await page.waitForFunction(() => document.querySelector('#loanStatus').textContent.includes('Đã thêm'));
    await page.evaluate(() => {
      const original = window.requestAnimationFrame;
      window.requestAnimationFrame = function (callback) {
        window.requestAnimationFrame = original;
        window.hakReleaseExcelWrite = () => original.call(window, callback);
        return 0;
      };
      const schedule = window.setTimeout;
      // Giữ cả RAF và timer dự phòng của khung tiến độ đầu tiên trong đúng thao tác này.
      window.setTimeout = function (callback, timeout, ...args) {
        if (timeout !== 100) return schedule.call(window, callback, timeout, ...args);
        window.setTimeout = schedule;
        return 0;
      };
    });
    // Main hiện hộp thoại "Lưu file" cho mọi lần tải: đặt đường dẫn lưu ngay ở phiên Electron để không có hộp thoại gốc và Playwright không phải chờ sự kiện download.
    const exportedFile = path.join(tmp, 'drain-export.xlsx');
    await electron.evaluate(({ BrowserWindow }, destination) => {
      globalThis.hakExportDone = new Promise((resolve) => {
        BrowserWindow.getAllWindows()[0].webContents.session.prependOnceListener('will-download', (_event, item) => {
          item.setSavePath(destination);
          item.once('done', (_done, status) => resolve(status));
        });
      });
    }, exportedFile);
    await page.locator('#btnLoanExport').click();
    await page.waitForFunction(() => typeof window.hakReleaseExcelWrite === 'function');
    await switchWhileBusy('xuat-file');
    await page.evaluate(() => window.hakReleaseExcelWrite());
    assert.equal(await electron.evaluate(() => Promise.race([globalThis.hakExportDone, new Promise((resolve) => { setTimeout(() => resolve('timeout'), 30_000).unref(); })])), 'completed', 'Tệp Excel xuất ra phải được lưu xong');
    const sheet = XLSX.read(readFileSync(exportedFile), { type: 'buffer' }).Sheets.TH_VAY;
    // Công ty C đã có khoản vay tạo ở bước kiểm tra nghiệp vụ (50.000.000 + 2 x 20.000.000 = 90.000.000); dòng nhập thêm nằm cạnh nó, không thay nó.
    const amounts = XLSX.utils.sheet_to_json(sheet, { header: 1 }).slice(1).map((row) => row[2]).filter((value) => typeof value === 'number');
    assert(amounts.includes(7654321), 'dòng khoản vay vừa nhập có trong file xuất: ' + JSON.stringify(amounts));
    assert(amounts.includes(90000000), 'khoản vay có sẵn của công ty vẫn còn trong file xuất: ' + JSON.stringify(amounts));
    assert(amounts.includes(97654321), 'tổng tiền vay trong file xuất bằng tổng hai dòng: ' + JSON.stringify(amounts));
  } finally { await closeApp(electron, 'kết thúc kiểm tra IndexedDB/Worker/Excel'); }
  seen.push('IndexedDB, Worker, đọc/xuất Excel: Main chờ đúng tác vụ, hủy đổi an toàn và dữ liệu hoàn thành chính xác');
}

// 6) Lần tải Sheets của A hết hạn chờ khi đổi công ty. Main hủy đọc, đóng A thực sự,
// và phản hồi thử gửi muộn không được xuất hiện trong cache của B.
{
  const company = COMPANIES[0];
  const { electron, page } = await open(company);
  const appProcess = electron.process(); // lấy khi app còn sống: sau khi app tự thoát, electron.process() của Playwright không còn dùng được
  const relaunched = path.join(tmp, 'relaunch-sheets.json');
  let deliver;
  const delayed = new Promise((resolve) => { deliver = resolve; });
  let observed;
  const started = new Promise((resolve) => { observed = resolve; });
  try {
    await electron.evaluate(({ app, dialog }, filename) => {
      // Không chạy launcher rời khỏi Playwright: ghi nhận lệnh production đã gọi rồi ứng dụng vẫn tự thoát.
      app.relaunch = (options) => process.getBuiltinModule('fs').writeFileSync(filename, JSON.stringify(options));
      dialog.showMessageBox = async (_parent, options) => ({ response: options.title === 'Đổi công ty' ? 0 : 1 });
    }, relaunched);
    await page.waitForFunction(() => !document.querySelector('#btnReload').disabled);
    await page.context().route('https://docs.google.com/**', async (route) => {
      if (route.request().url() === company.PhieuCan) {
        observed();
        await delayed;
        await route.fulfill({ status: 200, contentType: 'text/csv', body: 'So_CT\nCẬP-NHẬT-MUỘN-A\n' }).catch(() => {});
        return;
      }
      await route.fulfill({ status: 200, contentType: 'text/csv', body: 'Số CT\n' });
    });
    // Nút cập nhật bị khóa khi trang đã tự bắt đầu tải (chính lần tải đó đang chờ phản hồi của A): không cần bấm thêm, chỉ cần có yêu cầu tới A.
    await page.locator('#btnReload').click({ timeout: 3_000 }).catch(() => null);
    await Promise.race([started, new Promise((_resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Không nhận được yêu cầu Google Sheets của A.')), 15_000);
      timer.unref();
    })]);
    const exited = new Promise((resolve) => appProcess.once('exit', resolve));
    void page.evaluate(() => window.api.switchCompany()).catch(() => null);
    const code = await Promise.race([exited, new Promise((resolve) => {
      const timer = setTimeout(() => resolve('timeout'), 20_000);
      timer.unref();
    })]);
    assert.equal(code, 0, 'hủy đọc Sheets để đổi công ty, APP cũ phải tự thoát bình thường');
    assert(existsSync(relaunched), 'đã yêu cầu mở màn chọn công ty');
    assert(!JSON.parse(readFileSync(relaunched, 'utf8')).args.some((arg) => arg.startsWith('--hak-workspace=')));
  } finally {
    deliver();
    if (appProcess.exitCode === null) await closeApp(electron, 'kết thúc kiểm tra tải Sheets');
  }
  const next = await open(COMPANIES[1]);
  try {
    assert.equal(await offlineCache(next.page, 'get', '', company.PhieuCan), null, 'B không nhận phản hồi cũ của A');
    assert.equal(await offlineCache(next.page, 'get'), 'csv-cua-B', 'cache có sẵn của B giữ nguyên');
  } finally { await closeApp(next.electron, 'kết thúc kiểm tra cách ly Sheets'); }
  seen.push('đọc Google Sheets đang chờ được hủy khi đổi công ty, APP A thoát và phản hồi muộn không sang B');
}
rmSync(tmp, { recursive: true, force: true });
console.log('PASS: E2E 3 công ty trên Electron thật (A→B→C→A, relaunch), userData/sessionData/giấy phép/Local Storage/IndexedDB riêng; sao lưu của A bị chặn ở B, khôi phục đúng A được:\n- ' + seen.join('\n- '));
