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
// Đo thời gian từng pha (TC-65): mỗi dòng ghi thời gian tích lũy và thời gian kể từ dòng trước; cuối bài in 10 pha tốn nhiều thời gian nhất.
const startedAt = Date.now();
let lastAt = startedAt;
const phases = [];
const step = (message) => {
  const now = Date.now();
  phases.push({ ms: now - lastAt, message });
  console.log('[e2e ' + new Date(now).toISOString().slice(11, 19) + ' +' + ((now - startedAt) / 1000).toFixed(1) + 's Δ' + ((now - lastAt) / 1000).toFixed(1) + 's] ' + message);
  lastAt = now;
};
// Dọn tiến trình ứng dụng/helper còn sót (kể cả khi bài lỗi giữa chừng) để không làm treo bước kế tiếp của job.
process.on('exit', () => {
  const slow = [...phases].sort((a, b) => b.ms - a.ms).slice(0, 10).map((phase) => (phase.ms / 1000).toFixed(1) + 's  ' + phase.message);
  console.log('[e2e] tổng ' + ((Date.now() - startedAt) / 1000).toFixed(1) + 's; 10 pha lâu nhất:\n  ' + slow.join('\n  '));
  for (const image of [path.basename(exe), 'HAK-License.exe']) spawnSync('taskkill', ['/F', '/T', '/IM', image], { stdio: 'ignore' });
});
// Đóng ứng dụng có hạn 60 giây: treo khi đóng (cổng before-quit chờ tác vụ/hộp thoại) phải báo rõ chứ không đợi hết thời gian của cả bước.
async function closeApp(electron, label) {
  step('đóng ' + label);
  let openBoxes = 'không đọc được';
  try {
    openBoxes = await (await electron.firstWindow()).evaluate(() => JSON.stringify([...document.querySelectorAll('dialog[open], [role="dialog"], .modalOverlay.active')]
      .map((box) => box.tagName + '#' + box.id + '.' + box.className)));
  } catch { /* cửa sổ đã đóng */ }
  step('khung nhập còn mở trước khi đóng: ' + openBoxes);
  // Cổng before-quit hỏi "Còn tác vụ đang chạy" khi một tác vụ nền của renderer (ví dụ giao dịch IndexedDB lúc khởi động) chưa xong đúng lúc đóng; không có người trả lời hộp native nên chọn "Chờ thêm" (nút 0)
  // và ghi lại tác vụ nào. Giới hạn 60 giây bên dưới vẫn áp dụng: tác vụ treo thật vẫn làm bài lỗi.
  await electron.evaluate(({ dialog }) => { globalThis.__closeBusy = []; dialog.showMessageBox = async (_parent, options) => { if (options.title === 'Còn tác vụ đang chạy') { globalThis.__closeBusy.push(options.detail); return { response: 0 }; } return { response: 1 }; }; }).catch(() => null);
  const outcome = await Promise.race([electron.close().then(() => 'closed'), new Promise((resolve) => setTimeout(() => resolve('timeout'), 60_000))]);
  if (outcome === 'closed') step('đóng xong ' + label);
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
    // Tiến trình chính của Playwright không có `require`; dùng getBuiltinModule (Node ≥ 22.3) và createRequire gắn với app.asar.
    const fs = process.getBuiltinModule('fs');
    const path = process.getBuiltinModule('path');
    const vm = process.getBuiltinModule('vm');
    const appPath = app.getAppPath();
    if (!appPath.toLowerCase().endsWith('.asar')) throw new Error('TC-41 yêu cầu app.asar đóng gói: ' + appPath);
    const source = fs.readFileSync(path.join(appPath, 'main.js'), 'utf8');
    const start = source.indexOf('function validateCompanyConfig(');
    const end = source.indexOf('function persistCompanyConfig(', start);
    if (start < 0 || end <= start) throw new Error('TC-41: không tìm thấy bộ kiểm tra trong app.asar');
    const { validateUrl } = process.getBuiltinModule('module').createRequire(path.join(appPath, 'main.js'))(path.join(appPath, 'app', 'source-validator.js'));
    const context = { validateUrl, validate: null };
    vm.createContext(context);
    vm.runInContext(source.slice(start, end) + '\nvalidate = validateCompanyConfig;', context);
    const sheet = (part) => 'https://docs.google.com/spreadsheets/d/e/' + part + '/pub?output=csv';
    const base = { TenCty: 'Công ty QA', PhieuCan: sheet('pc'), DNTT: sheet('tt') };
    const missingName = Object.assign(Object.create({ TenCty: 'GIẢ MẠO' }), { PhieuCan: base.PhieuCan, DNTT: base.DNTT });
    const inheritedExtra = Object.assign(Object.create({ MST: 'MST-KẾ-THỪA' }), base);
    const denied = context.validate(missingName);
    const accepted = context.validate(inheritedExtra);
    const wrongTypes = [123, 0, true, {}, [], ['x']];
    const matrix = { rejected: [], accepted: [] };
    const check = (label, data, expectOk) => { const out = context.validate(data); (out.ok === expectOk ? matrix.accepted : matrix.rejected).push(label + (out.ok ? '' : ' :: ' + out.error)); return out; };
    // rejected = kết quả KHÁC kỳ vọng; accepted = đúng kỳ vọng.
    for (const bad of [null, undefined, 'x', 42, []]) check('đầu vào ' + JSON.stringify(bad), bad, false);
    for (const key of ['TenCty', 'PhieuCan', 'DNTT']) {
      const without = { ...base }; delete without[key];
      check(key + ' thiếu', without, false);
      for (const [label, value] of [['rỗng', ''], ['khoảng trắng', '   '], ['null', null], ['undefined', undefined]]) check(key + ' ' + label, { ...base, [key]: value }, false);
      for (const wrong of wrongTypes) check(key + ' sai kiểu ' + JSON.stringify(wrong), { ...base, [key]: wrong }, false);
      check(key + ' kế thừa prototype', Object.assign(Object.create({ [key]: base[key] }), without), false);
    }
    for (const bad of ['http://docs.google.com/spreadsheets/d/e/x/pub?output=csv', 'https://docs.google.com.evil.example/spreadsheets/d/e/x/pub?output=csv', 'https://docs.google.com@evil.example/spreadsheets/d/e/x/pub?output=csv', 'https://docs.google.com/spreadsheets/d/e/x/pub?gid=abc&output=csv', 'https://docs.google.com/spreadsheets/d/e/x/pub', 'javascript:alert(1)'])
      for (const key of ['PhieuCan', 'DNTT', 'HDNCC', 'Hosokeo']) check(key + ' URL sai ' + bad, { ...base, [key]: bad }, false);
    for (const key of ['MaHS', 'MST', 'SDT', 'DiaChi', 'DiaChiThuMua', 'HDNCC', 'Hosokeo', 'XuatHang']) for (const wrong of wrongTypes) check(key + ' sai kiểu ' + JSON.stringify(wrong), { ...base, [key]: wrong }, false);
    const good = check('hợp lệ tối thiểu', base, true);
    check('hợp lệ đủ trường', { ...base, MST: '0401000001', SDT: '0255', DiaChi: 'x', DiaChiThuMua: 'y', MaHS: 'z', HDNCC: sheet('hd'), Hosokeo: sheet('hs') }, true);
    check('hợp lệ, URL cắt khoảng trắng', { ...base, PhieuCan: '  ' + base.PhieuCan + ' ' }, true);
    const persistCalls = (source.match(/persistCompanyConfig\(/g) || []).length;
    return {
      matrix, persistCalls, trimmedOk: good.config.PhieuCan === base.PhieuCan,
      packaged: appPath,
      rejectsInheritedRequired: denied.ok === false && !denied.config,
      ignoresInheritedOptional: accepted.ok === true && accepted.config.MST === '',
      regularAccepted: context.validate(base).ok === true
    };
  });
  assert.equal(result.rejectsInheritedRequired, true, 'TC-41 app.asar: không cho kế thừa trường bắt buộc');
  assert.equal(result.ignoresInheritedOptional, true, 'TC-41 app.asar: không nhận MST kế thừa');
  assert.equal(result.regularAccepted, true, 'TC-41 app.asar: cấu hình hợp lệ vẫn được nhận');
  assert.deepEqual(result.matrix.rejected, [], 'TC-41 app.asar: mọi ca sai/thiếu/kế thừa/sai kiểu phải bị từ chối, ca hợp lệ phải được nhận: ' + result.matrix.rejected.join(' | '));
  assert(result.matrix.accepted.length >= 100, 'TC-41 app.asar: số ca đã chạy: ' + result.matrix.accepted.length);
  assert.equal(result.persistCalls, 2, 'TC-41 app.asar: persistCompanyConfig chỉ có định nghĩa và MỘT nơi gọi (applyProfile), không có đường ghi khác');
  step('TC-41 kiểm tra hàm mã đóng gói trên Electron thật: PASS');
}

// TC-41 qua IPC/UI thật: bề mặt window.api của bản đóng gói không có đường nhận cấu hình công ty từ renderer; gửi dữ liệu giả mạo vào mọi hàm có tham số
// thì company-config.json và report.html (băm) không đổi, không có tệp mới trong thư mục dữ liệu.
async function verifyConfigIpcSurface(electron, page, folder) {
  const { createHash } = await import('node:crypto');
  const digest = (file) => (existsSync(file) ? createHash('sha256').update(readFileSync(file)).digest('hex') : null);
  // Chỉ tệp ở cấp trên cùng: thư mục bộ nhớ của Chromium (IndexedDB, Cache…) do renderer tự tạo khi chạy, không phải cấu hình; tệp cấu hình/giấy phép/tài khoản phải không đổi.
  // 'Local State' (và tệp tạm .tmp của nó) do Chromium tự ghi bất đồng bộ trong thư mục profile, có thể xuất hiện giữa hai lần chụp (đã gây đỏ giả ở CI: hash cấu hình/báo cáo giống hệt, chỉ khác tệp này); không phải dữ liệu của app nên không tính vào so sánh.
  const CHROMIUM_RUNTIME = /^Local State(\.tmp|~RF[0-9a-f]+\.TMP)?$/i;
  const listing = () => readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isFile() && !CHROMIUM_RUNTIME.test(entry.name)).map((entry) => entry.name).sort().join('|');
  const files = ['company-config.json', 'report.html'].map((name) => path.join(folder, name));
  const before = { hashes: files.map(digest), listing: listing() };
  const surface = await page.evaluate(() => ({ api: Object.keys(window.api || {}).sort(), leaks: ['require', 'ipcRenderer', 'electron', 'process'].filter((name) => typeof window[name] !== 'undefined') }));
  assert.deepEqual(surface.api, ['backupFolder', 'chooseBackupFolder', 'chooseForestryExportFolder', 'configureAccount', 'exportBackupKey', 'forestryExportFolder', 'getAccountMode', 'importBackupKey', 'openConfig', 'readBackupFile', 'saveBackupFile', 'saveForestryExport', 'switchCompany'], 'window.api: bề mặt đóng gói đúng danh sách đã rà soát, không có hàm nhận cấu hình công ty (hàm mới phải qua rà soát TC-41)');
  assert.deepEqual(surface.leaks, [], 'renderer không có require/ipcRenderer/electron/process');
  const forged = { _hakCompanyProfile: true, TenCty: 'GIẢ MẠO', MST: '0999999999', PhieuCan: 'https://evil.example/x', DNTT: 'https://evil.example/y', __proto__: { TenCty: 'KẾ THỪA' } };
  const outcomes = await page.evaluate(async (payload) => {
    const out = {};
    for (const [name, args] of [['saveBackupFile', [payload]], ['readBackupFile', [payload]], ['saveForestryExport', [payload]], ['configureAccount', [payload]], ['getAccountMode', [payload]], ['backupFolder', [payload]], ['forestryExportFolder', [payload]]]) {
      try { const result = await window.api[name](...args); out[name] = result && typeof result === 'object' ? { ok: result.ok } : typeof result; } catch { out[name] = 'throw'; }
    }
    // Kênh IPC thô: không có ipcRenderer, nên không thể gửi thẳng 'open-config' kèm cấu hình.
    out.rawIpc = typeof window.ipcRenderer === 'undefined' && typeof window.require === 'undefined';
    return out;
  }, forged);
  for (const name of ['saveBackupFile', 'readBackupFile', 'saveForestryExport', 'configureAccount']) assert.notEqual(outcomes[name] && outcomes[name].ok, true, name + ': dữ liệu giả mạo không được chấp nhận: ' + JSON.stringify(outcomes[name]));
  assert.equal(outcomes.rawIpc, true);
  await new Promise((resolve) => setTimeout(resolve, 1000));
  assert.deepEqual({ hashes: files.map(digest), listing: listing() }, before, 'sau khi gửi dữ liệu giả mạo: cấu hình công ty, báo cáo và danh sách tệp không đổi');
  const saved = JSON.parse(readFileSync(files[0], 'utf8'));
  assert.notEqual(saved.TenCty, 'GIẢ MẠO');
  step('TC-41 bề mặt IPC đóng gói: không có đường nhận cấu hình, dữ liệu giả mạo không đổi tệp');
}

const seen = [];
const businessBaselines = new Map();
for (const [step, key] of ['A', 'B', 'C', 'A'].entries()) {
  const company = COMPANIES.find((item) => item.key === key);
  const { electron, page, info } = await open(company);
  try {
    const folder = path.join(docs, key);
    if (step === 0) { await verifyPackagedCompanyConfig(electron); await verifyConfigIpcSurface(electron, page, folder); }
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

// 7) TC-65 — chuyển công ty khi đang có thao tác nghiệp vụ (ứng dụng đóng gói, 3 công ty A/B/C): đang ghi, bản nháp chưa lưu, đang sao lưu.
// Đối chiếu dữ liệu thật (IndexedDB đọc lại sau khởi động lại, tệp sao lưu + manifest, băm giấy phép/cấu hình, journal), không chỉ thông báo trên giao diện.
{
  const { createHash } = await import('node:crypto');
  const sha = (file) => (existsSync(file) ? createHash('sha256').update(readFileSync(file)).digest('hex') : null);
  const identity = (key) => ({ license: sha(path.join(docs, key, 'license.haklic')) ?? sha(path.join(ids[key].licenseDir, 'license.haklic')), config: sha(path.join(docs, key, 'company-config.json')), databaseId: ids[key].databaseId });
  const before = { A: identity('A'), B: identity('B'), C: identity('C') };
  for (const key of ['A', 'B', 'C']) assert(before[key].databaseId, key + ': có databaseId');
  const stubbed = async (company, tag) => {
    const handle = await open(company);
    const relaunched = path.join(tmp, 'relaunch-tc65-' + tag + '.json');
    handle.relaunched = relaunched;
    handle.appProcess = handle.electron.process();
    await handle.electron.evaluate(({ app, dialog }, file) => {
      globalThis.__asked = []; globalThis.__busyDetails = []; globalThis.__answers = { 'Đổi công ty': 0, 'Còn tác vụ đang chạy': 1, 'Có thay đổi chưa lưu': 0 }; globalThis.__sawBusy = false;
      app.relaunch = (options) => process.getBuiltinModule('fs').writeFileSync(file, JSON.stringify(options));
      dialog.showMessageBox = async (_parent, options) => {
        globalThis.__asked.push(options.title);
        if (options.title === 'Còn tác vụ đang chạy') { globalThis.__sawBusy = true; globalThis.__busyDetails.push(options.detail); }
        const answer = globalThis.__answers[options.title];
        return { response: answer === undefined ? 1 : answer };
      };
    }, relaunched);
    handle.answer = (title, response) => handle.electron.evaluate((_e, a) => { globalThis.__answers[a.title] = a.response; }, { title, response });
    return handle;
  };
  const exited = (handle, ms = 30_000) => Promise.race([new Promise((resolve) => { if (handle.appProcess.exitCode !== null) resolve(handle.appProcess.exitCode); else handle.appProcess.once('exit', resolve); }), new Promise((resolve) => setTimeout(() => resolve('timeout'), ms))]);
  const killApp = (handle) => { try { process.kill(handle.appProcess.pid, 'SIGKILL'); } catch { /* đã thoát */ } spawnSync('taskkill', ['/F', '/IM', path.basename(exe)], { stdio: 'ignore' }); spawnSync('taskkill', ['/F', '/IM', 'HAK-License-runtime.exe'], { stdio: 'ignore' }); };
  const recoverClean = () => { const result = createWorkspaces({ rootDir, defaultDataDir: roaming, documentsDir: docs }).recover(); assert.equal(result.ok, true, 'journal sau khởi động lại sạch: ' + JSON.stringify(result)); assert.deepEqual(result.results, [], 'không có giao dịch dở dang'); };
  const readDb = (page, name) => page.evaluate((dbName) => new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('kv')) { db.close(); resolve(null); return; }
      const get = db.transaction('kv').objectStore('kv').get('owner');
      get.onsuccess = () => { db.close(); resolve(get.result ?? null); };
      get.onerror = () => { db.close(); reject(get.error); };
    };
  }), name);
  const countAll = (page, dbName) => page.evaluate((name) => new Promise((resolve, reject) => {
    const request = indexedDB.open(name);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result, stores = [...db.objectStoreNames];
      if (!stores.length) { db.close(); resolve(0); return; }
      const tx = db.transaction(stores); let total = 0, left = stores.length;
      for (const store of stores) { const count = tx.objectStore(store).count(); count.onsuccess = () => { total += count.result; if (--left === 0) { db.close(); resolve(total); } }; count.onerror = () => reject(count.error); }
    };
  }), dbName);

  // --- Nhóm A: đang GHI dữ liệu (giao dịch IndexedDB đang mở) rồi yêu cầu chuyển sang công ty khác. ---
  {
    const a = await stubbed(COMPANIES[0], 'write');
    try {
      await a.page.evaluate(() => {
        window.hakHoldIdb = true;
        window.hakIdbResult = new Promise((resolve, reject) => {
          const openDb = indexedDB.open('hak-tc65-write', 1);
          openDb.onupgradeneeded = () => openDb.result.createObjectStore('kv');
          openDb.onerror = () => reject(openDb.error);
          openDb.onsuccess = () => {
            const db = openDb.result, tx = db.transaction('kv', 'readwrite'), store = tx.objectStore('kv');
            tx.oncomplete = () => { db.close(); resolve('complete'); };
            tx.onabort = () => { db.close(); reject(tx.error); };
            store.put('ghi-cua-A', 'owner');
            const keepAlive = () => { if (window.hakHoldIdb) store.get('owner').onsuccess = keepAlive; };
            keepAlive(); window.hakIdbReady = true;
          };
        });
      });
      await a.page.waitForFunction(() => window.hakIdbReady);
      // Hủy: không chuyển, không ép dừng, giao dịch vẫn sống.
      const refused = await a.page.evaluate(() => window.api.switchCompany());
      assert.equal(refused.canceled, true); assert.equal(refused.reason, 'TASKS_RUNNING', 'đang ghi: không chuyển công ty khi tác vụ chưa xong: ' + JSON.stringify(refused));
      assert(!existsSync(a.relaunched), 'Hủy: ứng dụng không được mở lại sang công ty khác');
      assert((await a.electron.evaluate(() => globalThis.__busyDetails)).some((detail) => detail.includes('trang:indexeddb')), 'Main chờ đúng giao dịch ghi IndexedDB');
      // Chờ thêm: giao dịch kết thúc → việc chuyển công ty mới tiếp tục (hoàn thành an toàn).
      await a.answer('Còn tác vụ đang chạy', 0);
      await a.electron.evaluate(() => { globalThis.__sawBusy = false; });
      void a.page.evaluate(() => window.api.switchCompany()).catch(() => null);
      await a.electron.evaluate(() => new Promise((resolve) => { const timer = setInterval(() => { if (globalThis.__sawBusy) { clearInterval(timer); resolve(); } }, 100); }));
      assert(!existsSync(a.relaunched), 'còn đang ghi: chưa chuyển');
      assert.equal(await a.page.evaluate(async () => { window.hakHoldIdb = false; return window.hakIdbResult; }), 'complete', 'giao dịch ghi hoàn thành');
      assert.equal(await exited(a), 0, 'sau khi ghi xong, ứng dụng A thoát bình thường để chuyển công ty');
      assert(existsSync(a.relaunched), 'đã yêu cầu mở lại ở màn chọn công ty');
      assert(!JSON.parse(readFileSync(a.relaunched, 'utf8')).args.some((arg) => arg.startsWith('--hak-workspace=')));
    } finally { killApp(a); }
    recoverClean();
    for (const [index, key] of ['A', 'B', 'C'].entries()) {
      const { electron, page } = await open(COMPANIES[index]);
      try {
        const value = await readDb(page, 'hak-tc65-write');
        if (key === 'A') assert.equal(value, 'ghi-cua-A', 'A sau khởi động lại: dữ liệu đã ghi còn nguyên');
        else assert.equal(value, null, key + ': không thấy dữ liệu A đã ghi (không ghi chéo công ty)');
        assert.equal(await page.evaluate(() => Object.keys(localStorage).filter((name) => /tc65/.test(name)).length), 0, key + ': không có khóa tc65 trong Local Storage');
      } finally { await closeApp(electron, 'TC-65 nhóm A ' + key); }
    }
    seen.push('TC-65 nhóm A: đang ghi → Hủy giữ nguyên, Chờ thêm → hoàn thành rồi mới chuyển; dữ liệu chỉ ở A, B/C không thấy; journal sạch');
  }

  // --- Nhóm B: BẢN NHÁP chưa lưu. ---
  {
    const a = await stubbed(COMPANIES[0], 'draft');
    let beforeCount;
    try {
      await openLoanTab(a.page);
      beforeCount = await countAll(a.page, 'baocaongay-khoanvay');
      await a.page.locator('#btnLoanAdd').click();
      await a.page.locator('#loan_tongTienVay').click();
      await a.page.keyboard.type('98765');
      await a.answer('Có thay đổi chưa lưu', 0);   // Ở lại để lưu
      const stay = await a.page.evaluate(() => window.api.switchCompany());
      assert.equal(stay.reason, 'UNSAVED_CHANGES'); assert.equal(stay.canceled, true);
      assert(!existsSync(a.relaunched), 'Ở lại: không chuyển');
      assert.equal((await a.page.locator('#loan_tongTienVay').inputValue()).replace(/\D/g, ''), '98765', 'Hủy chuyển: bản nháp còn nguyên');
      // Chính sách: "Bỏ thay đổi và đổi công ty" mới bỏ bản nháp; bản nháp chưa lưu KHÔNG được ghi sang kho dữ liệu của bất kỳ công ty nào.
      await a.answer('Có thay đổi chưa lưu', 1);
      void a.page.evaluate(() => window.api.switchCompany()).catch(() => null);
      assert.equal(await exited(a), 0, 'bỏ bản nháp theo chính sách: A thoát bình thường');
      assert(existsSync(a.relaunched));
    } finally { killApp(a); }
    recoverClean();
    for (const [index, key] of ['A', 'B', 'C'].entries()) {
      const { electron, page } = await open(COMPANIES[index]);
      try {
        await openLoanTab(page);
        if (key === 'A') assert.equal(await countAll(page, 'baocaongay-khoanvay'), beforeCount, 'A: bản nháp bị bỏ không được lưu thành dòng khoản vay');
        const leaked = await page.evaluate(() => JSON.stringify(Object.entries(localStorage)).includes('98765') || document.body.innerText.includes('98765'));
        assert.equal(leaked, false, key + ': không thấy bản nháp của A (giao diện và Local Storage)');
      } finally { await closeApp(electron, 'TC-65 nhóm B ' + key); }
    }
    seen.push('TC-65 nhóm B: bản nháp chưa lưu → Ở lại giữ nguyên; Bỏ thay đổi theo chính sách → không lưu, A/B/C không thấy bản nháp');
  }

  // --- Nhóm C: ĐANG SAO LƯU. ---
  {
    const backupDir = path.join(docs, 'backup-A');
    const listing = () => readdirSync(backupDir).sort();
    const baseline = listing();
    const holdBackup = (page) => page.evaluate(() => {
      const original = Blob.prototype.arrayBuffer;
      Blob.prototype.arrayBuffer = function (...args) { Blob.prototype.arrayBuffer = original; return new Promise((resolve) => { window.hakReleaseBackup = resolve; }).then(() => original.apply(this, args)); };
    });
    const startBackup = async (a, year) => {
      await openConfigTab(a.page);
      await a.page.locator('#backupYear').fill(year);
      await holdBackup(a.page);
      void a.page.locator('#btnBackupData').click();
      await a.page.waitForFunction(() => typeof window.hakReleaseBackup === 'function');
    };
    // C1: đang sao lưu → chuyển bị chặn (Hủy); chưa có tệp nào (không có bản sao lưu "hoàn thành giả").
    let created;
    {
      const a = await stubbed(COMPANIES[0], 'backup');
      try {
        await startBackup(a, '2031');
        const refused = await a.page.evaluate(() => window.api.switchCompany());
        assert.equal(refused.reason, 'TASKS_RUNNING', 'đang sao lưu: bị cổng tác vụ chặn: ' + JSON.stringify(refused));
        assert((await a.electron.evaluate(() => globalThis.__busyDetails)).some((detail) => detail.includes('trang:sao-luu')), 'Main chờ đúng tác vụ sao lưu');
        assert.deepEqual(listing(), baseline, 'chưa có tệp sao lưu/manifest/tệp tạm khi sao lưu chưa xong');
        assert(!existsSync(a.relaunched));
        // C2: Chờ thêm → sao lưu xong rồi mới chuyển.
        await a.answer('Còn tác vụ đang chạy', 0);
        await a.electron.evaluate(() => { globalThis.__sawBusy = false; });
        void a.page.evaluate(() => window.api.switchCompany()).catch(() => null);
        await a.electron.evaluate(() => new Promise((resolve) => { const timer = setInterval(() => { if (globalThis.__sawBusy) { clearInterval(timer); resolve(); } }, 100); }));
        assert.deepEqual(listing(), baseline, 'vẫn chưa có tệp khi tác vụ còn chạy');
        await a.page.evaluate(() => window.hakReleaseBackup());
        // Chờ tệp sao lưu xuất hiện (ghi tệp nằm trong tác vụ đang chờ) trước khi chờ A thoát; ghi lại trạng thái giao diện để chẩn đoán.
        for (let waited = 0; waited < 20_000 && listing().length === baseline.length; waited += 250) await new Promise((resolve) => setTimeout(resolve, 250));
        step('sau khi nhả sao lưu: ' + JSON.stringify({ added: listing().filter((name) => !baseline.includes(name)), status: await a.page.locator('#backupRestoreStatus').textContent({ timeout: 2000 }).catch(() => 'không đọc được') }));
        assert.equal(await exited(a), 0, 'sao lưu xong → A thoát để chuyển công ty');
      } finally { killApp(a); }
      const added = listing().filter((name) => !baseline.includes(name));
      created = added.find((name) => /\.json$/.test(name) && !/manifest/.test(name));
      assert(created && added.includes(created + '.manifest.json') && added.length === 2, 'có đúng một tệp sao lưu và một manifest, không tệp tạm: ' + added.join(', '));
      const manifestText = readFileSync(path.join(backupDir, created + '.manifest.json'), 'utf8');
      const manifest = JSON.parse(manifestText);
      assert.equal(manifest.productId, 'com.hakgroup.baocaongay');
      assert.equal(manifest.databaseId, ids.A.databaseId, 'manifest mang đúng databaseId của A');
      assert.equal(manifest.companyId, ids.A.id, 'manifest mang đúng companyId của A');
      assert.equal(String(manifest.mst).replace(/\D/g, ''), COMPANIES[0].MST.replace(/\D/g, ''), 'manifest mang đúng MST của A');
      for (const other of ['B', 'C']) assert(!manifestText.includes(ids[other].databaseId) && !manifestText.includes(ids[other].id), 'manifest không mang định danh ' + other);
      const body = readFileSync(path.join(backupDir, created));
      assert.equal(manifest.files[0].sha256, createHash('sha256').update(body).digest('hex'), 'băm trong manifest khớp tệp sao lưu');
      assert.equal(manifest.files[0].size, body.length, 'kích thước trong manifest khớp');
      assert.equal(manifest.backupType, 'yearly');
      recoverClean();
    }
    // B và C không dùng được bản sao lưu của A: thư mục sao lưu riêng, đọc/khôi phục tệp của A bị từ chối.
    for (const [index, key] of [[1, 'B'], [2, 'C']]) {
      const { electron, page } = await open(COMPANIES[index]);
      try {
        assert.notEqual(await page.evaluate(() => window.api.backupFolder()), backupDir, key + ': không dùng thư mục sao lưu của A');
        assert.notEqual((await page.evaluate((name) => window.api.readBackupFile(name), created)).ok, true, key + ': không đọc được bản sao lưu của A');
        assert.deepEqual(listing().filter((name) => !baseline.includes(name)).length, 2, key + ': không làm đổi thư mục sao lưu của A');
      } finally { await closeApp(electron, 'TC-65 nhóm C ' + key); }
    }
    // C3: sao lưu LỖI GIỮA CHỪNG (ứng dụng bị kill khi đang sao lưu): không có tệp dở, khởi động lại bình thường, dữ liệu A còn nguyên.
    {
      const mid = listing();
      const a = await stubbed(COMPANIES[0], 'backup-kill');
      try {
        await a.page.evaluate(() => localStorage.setItem('hak-tc65-marker', 'du-lieu-A'));
        // Chromium xả Local Storage xuống đĩa chậm (~5 giây): chờ xả xong để phép thử đo ảnh hưởng của việc kill GIỮA SAO LƯU, không đo độ trễ ghi của nền tảng (giới hạn đã ghi nhận: kill trong 5 giây sau khi ghi Local Storage có thể mất giá trị đó).
        await a.page.waitForTimeout(7000);
        await startBackup(a, '2032');
        killApp(a);
      } finally { killApp(a); }
      assert.deepEqual(listing(), mid, 'kill giữa chừng: không có tệp sao lưu, manifest hoặc tệp tạm dở dang');
      recoverClean();
      const { electron, page } = await open(COMPANIES[0]);
      try {
        assert.equal(await page.evaluate(() => localStorage.getItem('hak-tc65-marker')), 'du-lieu-A', 'dữ liệu A còn nguyên sau khi sao lưu bị gián đoạn');
        await openConfigTab(page);
        await page.locator('#backupYear').fill('2032');
        await page.locator('#btnBackupData').click();
        await page.waitForFunction(() => /^(Đã|Lỗi)/.test(document.querySelector('#backupRestoreStatus')?.textContent || ''));
        assert.match(await page.locator('#backupRestoreStatus').textContent(), /Đã lưu file sao lưu/, 'sau gián đoạn, sao lưu chạy lại thành công');
      } finally { await closeApp(electron, 'TC-65 nhóm C sau kill'); }
    }
    seen.push('TC-65 nhóm C: đang sao lưu → cổng tác vụ chặn, chưa có tệp; Chờ thêm → tệp+manifest đúng A; B/C không dùng được; kill giữa chừng không để tệp dở, chạy lại thành công');
  }
  // --- Nhóm D (TC-65): khôi phục ĐANG ĐỌC file, không được đổi công ty giữa giao dịch. ---
  {
    const a = await stubbed(COMPANIES[0], 'restore');
    try {
      await openConfigTab(a.page);
      await a.page.evaluate(() => {
        const original = File.prototype.text;
        File.prototype.text = function (...args) {
          File.prototype.text = original;
          return new Promise((resolve) => { window.hakReleaseRestore = resolve; }).then(() => original.apply(this, args));
        };
      });
      await a.page.locator('#btnRestoreDataInput').setInputFiles(backupA);
      await a.page.waitForFunction(() => typeof window.hakReleaseRestore === 'function');
      const denied = await a.page.evaluate(() => window.api.switchCompany());
      assert.equal(denied.canceled, true, 'TC-65 restore: chuyển công ty bị hủy khi tác vụ đang chạy');
      assert.equal(denied.reason, 'TASKS_RUNNING');
      assert((await a.electron.evaluate(() => globalThis.__busyDetails)).some((v) => v.includes('trang:khoi-phuc')), 'Main nhận diện tác vụ khôi phục đang chạy');
      assert(!existsSync(a.relaunched), 'chưa mở công ty khác trong khi restore chờ đọc file');
      await a.page.evaluate(() => window.hakReleaseRestore());
      await a.page.waitForFunction(() => /Đã khôi phục|Không khôi phục được/.test(document.querySelector('#backupRestoreStatus')?.textContent || ''), null, { timeout: 30_000 });
      assert.match(await a.page.locator('#backupRestoreStatus').textContent(), /Đã khôi phục/, 'giải phóng tác vụ restore: khôi phục công ty A thành công');
      assert(!existsSync(a.relaunched), 'hủy chuyển công ty không tự mở lại sau khi restore');
    } finally { killApp(a); }
    recoverClean();
    seen.push('TC-65 nhóm D: đang khôi phục → hủy chuyển, chờ tác vụ xong; không tự chuyển công ty');
  }
  // Danh tính, giấy phép, cấu hình của cả ba công ty không đổi sau toàn bộ kịch bản.
  assert.deepEqual({ A: identity('A'), B: identity('B'), C: identity('C') }, before, 'TC-65: giấy phép, cấu hình và databaseId của A/B/C không đổi');
}

rmSync(tmp, { recursive: true, force: true });
console.log('PASS: E2E 3 công ty trên Electron thật (A→B→C→A, relaunch), userData/sessionData/giấy phép/Local Storage/IndexedDB riêng; sao lưu của A bị chặn ở B, khôi phục đúng A được:\n- ' + seen.join('\n- '));
