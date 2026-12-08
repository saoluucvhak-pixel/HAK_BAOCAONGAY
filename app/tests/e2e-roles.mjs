// E2E vai trò trên Electron THẬT (bản đóng gói QA) + helper C# thật, runner Windows CI: Single (không đăng nhập) và Account với admin/Entry/View đăng nhập qua Authenticate thật
// (biến HAK_QA_LOGIN_* chỉ có ở bản QA). Kiểm quyền ở trusted layer (IPC) và khóa ghi lưu trữ của View, đổi công ty KHÔNG đòi xác thực quản trị bản cài (UX-01).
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
import { issueGrant } from '../../docs/recovery-protocol-draft/hakr1-prototype.mjs';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('../../desktop-app/', import.meta.url));
const qaDir = process.env.HAK_QA_LICENSE_DIR;
if (process.env.GITHUB_ACTIONS !== 'true' || process.platform !== 'win32' || !qaDir) throw new Error('Chỉ chạy trên runner Windows của CI.');
const { createWorkspaces } = require(path.join(root, 'workspaces.js'));
const helper = path.join(root, 'build', 'license-bin', 'HAK-License.exe');
const unpacked = path.join(root, 'release', 'win-unpacked');
const exe = path.join(unpacked, readdirSync(unpacked).find((name) => /\.exe$/i.test(name) && !/^(uninstall|hak-license)/i.test(name)));
const issuer = createPrivateKey(readFileSync(path.join(qaDir, 'issuer-qa.pem')));
const step = (message) => console.log('[roles ' + new Date().toISOString().slice(11, 19) + '] ' + message);

const tmp = mkdtempSync(path.join(tmpdir(), 'hak-roles-'));
const local = path.join(tmp, 'local'), roaming = path.join(tmp, 'roaming'), docs = path.join(tmp, 'docs');
const rootDir = path.join(local, 'HAK', 'BaoCaoNgay');
for (const dir of [local, roaming, docs, rootDir]) mkdirSync(dir, { recursive: true });
const baseEnv = { ...process.env, LOCALAPPDATA: local, APPDATA: roaming, HAK_QA_INSTALL_AUTH: 'allow', HAK_DRAIN_TIMEOUT_MS: '2000', HAK_SESSION_CHECK_MS: '5000' };
delete baseEnv.HAK_QA_LOGIN_USER; delete baseEnv.HAK_QA_LOGIN_PASSWORD;
const COMPANIES = [
  { key: 'S', TenCty: 'Công ty Single', MST: '0401000011', SDT: '0255 3 888 881', MaHS: '4401220091', account: false },
  { key: 'M', TenCty: 'Công ty Account', MST: '0401000012', SDT: '0255 3 888 882', MaHS: '4401220092', account: true },
].map((c) => ({ ...c, DiaChi: 'Đắk Lắk', DiaChiThuMua: 'Krông Pắc', PhieuCan: 'https://docs.google.com/spreadsheets/d/e/roles-' + c.key + '-pc/pub?output=csv', DNTT: 'https://docs.google.com/spreadsheets/d/e/roles-' + c.key + '-dn/pub?output=csv' }));
const EXPIRING = { key: 'E', TenCty: 'Công ty Hết hạn', MST: '0401000013', SDT: '0255 3 888 883', MaHS: '4401220093', account: false, ttl: 150, DiaChi: 'Đắk Lắk', DiaChiThuMua: 'Krông Pắc', PhieuCan: 'https://docs.google.com/spreadsheets/d/e/roles-E-pc/pub?output=csv', DNTT: 'https://docs.google.com/spreadsheets/d/e/roles-E-dntt/pub?output=csv' };
const run = (args, env) => { const r = spawnSync(helper, args, { encoding: 'utf8', timeout: 60_000, env }); assert.equal(r.status, 0, args[0] + ': ' + r.stderr + r.stdout); };

const ws = createWorkspaces({ rootDir, defaultDataDir: roaming, documentsDir: docs });
const ids = {};
function provision(company) {
  const staging = path.join(tmp, 'staging-' + company.key);
  mkdirSync(staging);
  const env = { ...baseEnv, HAK_WORKSPACE_DIR: staging };
  run(['prepare-install-qa', path.join(staging, 'device.json')], env);
  const { device } = JSON.parse(readFileSync(path.join(staging, 'device.json'), 'utf8'));
  const now = Math.floor(Date.now() / 1000);
  const { MST, TenCty, DiaChi, SDT, DiaChiThuMua, MaHS, PhieuCan, DNTT } = company;
  writeFileSync(path.join(staging, 'a.haksetup'), JSON.stringify(packSetup(issuer, device, { TenCty, DiaChi, MST, SDT, DiaChiThuMua, MaHS, PhieuCan, DNTT }, { issuedAt: now - 60, expiresAt: now + (company.ttl || 365 * 86400) })));
  writeFileSync(path.join(staging, 'a.txt'), response(issuer, device));
  run(['accept-install-qa', path.join(staging, 'a.haksetup'), path.join(staging, 'a.txt')], env);
  if (company.account) {
    run(['enable-account-qa', 'quantri', 'Quan-tri-pass-1'], env);
    run(['add-user-qa', 'nhaplieu', 'Nhap-lieu-pass-1', 'entry'], env);
    run(['add-user-qa', 'xemthoi', 'Xem-thoi-pass-1', 'view'], env);
  }
  const made = ws.create({ folder: path.join(docs, company.key), licenseFile: path.join(staging, 'license.haklic'), company });
  assert.equal(made.ok, true, company.key + ': ' + made.error);
  ws.confirmCreate(made.operationId);
  for (const extra of readdirSync(staging).filter((name) => /^account/i.test(name) || name === 'auth-audit.log')) cpSync(path.join(staging, extra), path.join(docs, company.key, extra));
  ids[company.key] = made.entry;
}
for (const company of COMPANIES) provision(company);

async function open(key, { user = '', password = '', installAuth = 'allow' } = {}) {
  step('mở ' + key + (user ? ' bằng ' + user : ' (Single)'));
  const env = { ...baseEnv, HAK_QA_INSTALL_AUTH: installAuth };
  if (user) { env.HAK_QA_LOGIN_USER = user; env.HAK_QA_LOGIN_PASSWORD = password; }
  const electron = await _electron.launch({ executablePath: exe, args: ['--hak-workspace=' + ids[key].id], env, timeout: 90_000 });
  electron.process().stderr?.on('data', (chunk) => process.stdout.write('[main stderr] ' + chunk));
  const page = await electron.firstWindow();
  page.setDefaultTimeout(30_000);
  await page.context().route('https://docs.google.com/**', (route) => route.abort('internetdisconnected'));
  await page.waitForLoadState('domcontentloaded');
  await electron.evaluate(({ dialog }) => { globalThis.__asked = []; dialog.showMessageBox = async (_w, options) => { globalThis.__asked.push(options.title); return { response: /Giấy phép không còn hợp lệ/.test(options.title || '') ? options.buttons.length - 1 : 1 }; }; dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] }); dialog.showSaveDialog = async () => ({ canceled: true }); });   // mọi hộp xác nhận: chọn nút thứ hai (Ở lại/Hủy)
  return { electron, page };
}
async function close(electron) {
  const outcome = await Promise.race([electron.close().then(() => 'closed'), new Promise((resolve) => setTimeout(() => resolve('timeout'), 60_000))]);
  if (outcome === 'timeout') { spawnSync('taskkill', ['/F', '/IM', path.basename(exe)], { stdio: 'ignore' }); throw new Error('Không đóng được ứng dụng trong 60 giây.'); }
}
const denied = (result) => result && result.ok === false;
const writeStorage = (page) => page.evaluate(async () => {
  const out = {};
  try { localStorage.setItem('baocaongay_dmdl', '[]'); out.local = 'ok'; } catch (error) { out.local = error.name; }
  try {
    await new Promise((resolve, reject) => { const r = indexedDB.open('hak-roles-business', 1); r.onupgradeneeded = () => { try { r.result.createObjectStore('x'); } catch { /* đã có */ } }; r.onsuccess = () => { try { const tx = r.result.transaction(r.result.objectStoreNames[0], 'readwrite'); tx.objectStore(r.result.objectStoreNames[0]).put(1, 'k'); tx.oncomplete = () => { r.result.close(); resolve(); }; tx.onerror = () => reject(tx.error); } catch (error) { reject(error); } }; r.onerror = () => reject(r.error); });
    out.idb = 'ok';
  } catch (error) { out.idb = error.name; }
  return out;
});

// 1) Single: không đăng nhập; chế độ direct; đổi công ty KHÔNG đòi Install Admin (ngay cả khi xác thực quản trị bị từ chối); thao tác cấp bản cài (đổi thư mục) thì có.
{
  const { electron, page } = await open('S', { installAuth: 'deny' });
  try {
    assert.equal((await page.evaluate(() => window.api.getAccountMode())).mode, 'direct', 'Single: chế độ direct');
    const stay = await page.evaluate(() => window.api.switchCompany());
    assert.equal(stay.canceled, true, 'đổi công ty hỏi xác nhận (đã chọn Ở lại) và KHÔNG đòi Install Admin: ' + JSON.stringify(stay));
    assert.notEqual(stay.reason, 'AUTH_REQUIRED');
    assert(denied(await page.evaluate(() => window.api.chooseBackupFolder())), 'Single: đổi thư mục sao lưu cần Install Admin (bị từ chối khi xác thực thất bại)');
    const writes = await writeStorage(page);
    assert.equal(writes.local, 'ok', 'Single ghi được dữ liệu nghiệp vụ');
  } finally { await close(electron); }
}
{
  const { electron, page } = await open('S', { installAuth: 'allow' });
  try {
    const picked = await page.evaluate(() => window.api.chooseBackupFolder());
    assert.equal(picked.ok, true, 'Single + Install Admin đúng: qua cổng xác thực (hộp chọn thư mục được thay bằng Hủy): ' + JSON.stringify(picked));
    assert.equal(picked.canceled, true);
  } finally { await close(electron); }
}
// 1b) Hàng rào Setup↔APP (TC-64) trên Electron thật: lock của Setup còn sống ⇒ APP không mở (mã 34) và không đổi dữ liệu; APP đang chạy gặp lock ⇒ tự đóng bình thường; lock hết hiệu lực ⇒ mở lại được.
{
  const { processStartMs } = require(path.join(root, 'registry.js'));
  const lockFile = path.join(rootDir, 'system', 'setup.lock');
  mkdirSync(path.dirname(lockFile), { recursive: true });
  const fakeSetup = spawnSync(process.execPath, ['-e', ''], {});   // đảm bảo node chạy được
  assert.equal(fakeSetup.status, 0);
  const { spawn } = await import('node:child_process');
  const holder = spawn(process.execPath, ['-e', 'setTimeout(()=>{},120000)'], { stdio: 'ignore' });
  await new Promise((resolve) => setTimeout(resolve, 500));
  writeFileSync(lockFile, JSON.stringify({ pid: holder.pid, startMs: processStartMs(holder.pid) }));
  const dataBefore = readFileSync(path.join(docs, 'S', 'company-config.json'), 'utf8');
  const blocked = spawnSync(exe, ['--hak-workspace=' + ids.S.id], { env: baseEnv, timeout: 45_000, encoding: 'utf8' });
  assert.equal(blocked.status, 34, 'APP không mở khi Setup đang cập nhật (mã 34): ' + blocked.status + blocked.stderr);
  assert.equal(readFileSync(path.join(docs, 'S', 'company-config.json'), 'utf8'), dataBefore, 'APP bị chặn không đổi dữ liệu');
  rmSync(lockFile);
  const { electron } = await open('S', { installAuth: 'allow' });
  try {
    const exited = new Promise((resolve) => electron.process().once('exit', (code) => resolve(code)));
    writeFileSync(lockFile, JSON.stringify({ pid: holder.pid, startMs: processStartMs(holder.pid) }));
    const code = await Promise.race([exited, new Promise((resolve) => setTimeout(() => resolve('timeout'), 40_000))]);
    assert.notEqual(code, 'timeout', 'APP đang chạy phải tự đóng khi Setup giành hàng rào');
  } finally { rmSync(lockFile, { force: true }); holder.kill('SIGKILL'); spawnSync('taskkill', ['/F', '/IM', path.basename(exe)], { stdio: 'ignore' }); }
  step('hàng rào Setup đạt');
}
// 2) Account: ba vai trò đăng nhập thật.
for (const [user, password, role] of [['quantri', 'Quan-tri-pass-1', 'admin'], ['nhaplieu', 'Nhap-lieu-pass-1', 'entry'], ['xemthoi', 'Xem-thoi-pass-1', 'view']]) {
  const { electron, page } = await open('M', { user, password });
  try {
    const modeResult = await page.evaluate(() => window.api.getAccountMode());
    assert.equal(modeResult.mode, 'account', role + ': chế độ account. Kết quả: ' + JSON.stringify(modeResult));
    const writes = await writeStorage(page);
    if (role === 'view') { assert.equal(writes.local, 'NotAllowedError', 'View: khóa ghi localStorage'); assert.notEqual(writes.idb, 'ok', 'View: khóa ghi IndexedDB'); }
    else assert.equal(writes.local, 'ok', role + ': ghi được dữ liệu nghiệp vụ');
    // Cấu hình/khôi phục/giấy phép/tài khoản: Entry và View bị từ chối ở trusted layer; Admin cần step-up (không kiểm ở đây vì step-up là hộp thoại Windows).
    if (role !== 'admin') {
      for (const call of ['chooseBackupFolder', 'openConfig', 'importBackupKey', 'exportBackupKey']) assert(denied(await page.evaluate((name) => window.api[name](), call)), role + ': ' + call + ' bị từ chối');
      assert(denied(await page.evaluate(() => window.api.readBackupFile('BaoCaoNgay_Backup_2026-01-01.json'))), role + ': khôi phục từ thư mục bị từ chối');
      assert(denied(await page.evaluate(() => window.api.configureAccount('disable'))), role + ': quản lý tài khoản bị từ chối');
    }
    if (role === 'view') assert(denied(await page.evaluate(() => window.api.saveBackupFile({ name: 'BaoCaoNgay_Backup_2026-01-01.json', bytes: new Uint8Array([123, 125]) }))), 'View: không sao lưu');
    // Mọi vai trò đổi công ty được mà không đòi Install Admin.
    const stay = await page.evaluate(() => window.api.switchCompany());
    assert.equal(stay.canceled, true); assert.notEqual(stay.reason, 'AUTH_REQUIRED', role + ': đổi công ty không đòi xác thực quản trị bản cài');
    step(role + ' đạt');
  } finally { await close(electron); }
}

// 4) Thu hồi phiên Electron ĐANG CHẠY (V3.3 Nhóm A): đặt lại mật khẩu quản trị bằng Recovery QA (HAKRA1 cấp bằng khóa thử) khi APP đang mở ⇒ phiên cũ bị đóng ở trusted Main.
{
  const { electron, page } = await open('M', { user: 'quantri', password: 'Quan-tri-pass-1' });
  try {
    assert.equal((await page.evaluate(() => window.api.getAccountMode())).mode, 'account', 'trước reset: phiên admin hoạt động');
    assert.deepEqual(await writeStorage(page), { local: 'ok', idb: 'ok' });
    const original = await page.evaluate(() => localStorage.getItem('baocaongay_dmdl'));
    // TC-65 (phiên + tác vụ đang ghi): giữ MỘT giao dịch ghi IndexedDB đang mở, yêu cầu đổi công ty (phải bị chặn TASKS_RUNNING, không relaunch),
    // rồi thu hồi phiên bằng đổi mật khẩu quản trị. Phiên cũ không được dùng lại, tác vụ cũ không ghi sang công ty khác, bản nháp/cache không rò, audit ghi thu hồi.
    const relaunchFile = path.join(tmp, 'relaunch-session-revoke.json');
    await electron.evaluate(({ app, dialog }, file) => {
      globalThis.__busy = [];
      app.relaunch = (options) => process.getBuiltinModule('fs').writeFileSync(file, JSON.stringify(options));
      dialog.showMessageBox = async (_parent, options) => {
        if (options.title === 'Còn tác vụ đang chạy') { globalThis.__busy.push(options.detail); return { response: 1 }; }   // Hủy đổi công ty
        return { response: options.title === 'Đổi công ty' ? 0 : 1 };
      };
    }, relaunchFile);
    await page.evaluate(() => {
      localStorage.setItem('hak-tc65-draft', 'ban-nhap-cua-M');
      window.hakHoldIdb = true;
      window.hakIdbResult = new Promise((resolve) => {
        const openDb = indexedDB.open('hak-tc65-session', 1);
        openDb.onupgradeneeded = () => openDb.result.createObjectStore('kv');
        openDb.onerror = () => resolve('open-error:' + openDb.error?.name);
        openDb.onsuccess = () => {
          const db = openDb.result, tx = db.transaction('kv', 'readwrite'), store = tx.objectStore('kv');
          tx.oncomplete = () => { db.close(); resolve('complete'); };
          tx.onabort = () => { db.close(); resolve('abort:' + (tx.error?.name || 'khong-ro')); };
          store.put('ghi-cua-phien-cu', 'owner');
          const keepAlive = () => { if (window.hakHoldIdb) store.get('owner').onsuccess = keepAlive; };
          keepAlive(); window.hakIdbReady = true;
        };
      });
    });
    await page.waitForFunction(() => window.hakIdbReady);
    const refusedSwitch = await page.evaluate(() => window.api.switchCompany());
    assert.equal(refusedSwitch.canceled, true); assert.equal(refusedSwitch.reason, 'TASKS_RUNNING', 'đang ghi: không chuyển công ty: ' + JSON.stringify(refusedSwitch));
    assert((await electron.evaluate(() => globalThis.__busy)).some((detail) => detail.includes('trang:indexeddb')), 'Main chờ đúng giao dịch ghi IndexedDB');
    assert(!existsSync(relaunchFile), 'không mở lại sang công ty khác khi tác vụ chưa xong');
    const recovery = { ...baseEnv, HAK_WORKSPACE_DIR: ids.M.licenseDir, HAK_COMPANY_ID: ids.M.id, HAK_DATABASE_ID: ids.M.databaseId, HAK_QA_COMPANY_MST: '0401000012' };
    const requestFile = path.join(tmp, 'revoke-request.txt'), grantFile = path.join(tmp, 'revoke-grant.txt');
    run(['prepare-reset-qa', requestFile, 'COMPANY_ADMIN'], recovery);
    const grant = issueGrant({ privateKey: issuer, now: Math.floor(Date.now() / 1000), ledger: new Map(), approvedProducts: ['com.hakgroup.baocaongay'], requester: { verified: true, reason: 'CI: kiểm thử thu hồi phiên', channel: 'ci' } }, readFileSync(requestFile, 'utf8'));
    writeFileSync(grantFile, grant);
    run(['accept-reset-qa', grantFile, 'Moi-pass-9-xx', 'COMPANY_ADMIN'], recovery);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const after = await page.evaluate(() => window.api.getAccountMode());
    assert.equal(after.ok, false, 'sau reset: phiên cũ bị thu hồi, thao tác có quyền bị từ chối ở Main: ' + JSON.stringify(after));
    assert(denied(await page.evaluate(() => window.api.switchCompany())), 'sau reset: đổi công ty bằng phiên cũ cũng bị từ chối');
    assert.deepEqual(await writeStorage(page), { local: 'NotAllowedError', idb: 'NotAllowedError' }, 'renderer đang mở phải khóa ghi cả Local Storage và IndexedDB');
    assert.equal(await page.evaluate(() => localStorage.getItem('baocaongay_dmdl')), original, 'bản ghi đã lưu trong phiên cũ giữ nguyên');
    // Phiên đã thu hồi: mọi kênh có quyền (kể cả sao lưu/cấu hình tài khoản/đổi công ty) bị từ chối ở Main; không relaunch; tác vụ cũ không ghi sang công ty khác.
    for (const [name, args] of [['saveBackupFile', [{ name: 'x.json', bytes: new Uint8Array([1]) }]], ['configureAccount', []], ['switchCompany', []], ['chooseBackupFolder', []]]) {
      assert(denied(await page.evaluate(([fn, a]) => window.api[fn](...a), [name, args])), 'phiên đã thu hồi: ' + name + ' bị từ chối');
    }
    assert(!existsSync(relaunchFile), 'phiên đã thu hồi: không relaunch sang công ty khác');
    await page.evaluate(() => { window.hakHoldIdb = false; });
    const heldOutcome = await page.evaluate(() => Promise.race([window.hakIdbResult, new Promise((resolve) => setTimeout(() => resolve('timeout'), 10000))]));
    assert.match(heldOutcome, /^(complete|abort:.*)$/, 'giao dịch ghi đang giữ kết thúc rõ ràng (hoàn tất hoặc bị hủy), không treo: ' + heldOutcome);
    step('TC-65 phiên + tác vụ đang ghi: chặn đổi công ty, thu hồi phiên, kênh có quyền bị từ chối; giao dịch cũ: ' + heldOutcome);
    await page.reload();
    await page.waitForLoadState('domcontentloaded');
    assert.deepEqual(await writeStorage(page), { local: 'NotAllowedError', idb: 'NotAllowedError' }, 'tải lại trang vẫn không cấp quyền ghi cho phiên đã thu hồi');
    step('thu hồi phiên đang chạy và khóa ghi renderer đạt');
  } finally { await close(electron); }
  // Nhật ký audit của công ty M ghi việc thu hồi phiên (và không có sự kiện nào mang định danh công ty khác).
  const auditDir = path.join(docs, 'M', 'audit');
  const auditText = readdirSync(auditDir).filter((name) => /\.jsonl$/.test(name)).map((name) => readFileSync(path.join(auditDir, name), 'utf8')).join('\n');
  assert(/SESSION_REVOKED/.test(auditText), 'audit của M có SESSION_REVOKED');
  const foreign = auditText.split('\n').filter(Boolean).map((line) => JSON.parse(line)).filter((entry) => entry.companyId && entry.companyId !== ids.M.id);
  assert.deepEqual(foreign, [], 'audit của M không chứa sự kiện của công ty khác');
  // Công ty S không thấy dữ liệu/bản nháp/giao dịch của phiên cũ ở M.
  const probe = await open('S');
  try {
    const seen = await probe.page.evaluate(async () => ({ draft: localStorage.getItem('hak-tc65-draft'), dbs: (await indexedDB.databases()).map((db) => db.name) }));
    assert.equal(seen.draft, null, 'S không thấy bản nháp của M');
    assert(!seen.dbs.includes('hak-tc65-session'), 'S không có kho IndexedDB của phiên cũ ở M: ' + seen.dbs.join(','));
  } finally { await close(probe.electron); }
}
{
  const { electron, page } = await open('M', { user: 'quantri', password: 'Moi-pass-9-xx' });
  try { assert.equal((await page.evaluate(() => window.api.getAccountMode())).mode, 'account', 'đăng nhập mới bằng mật khẩu mới có phiên hợp lệ'); } finally { await close(electron); }
  const old = spawnSync(helper, ['login'], { encoding: 'utf8', timeout: 30_000, env: { ...baseEnv, HAK_QA_LOGIN_USER: 'quantri', HAK_QA_LOGIN_PASSWORD: 'Quan-tri-pass-1', HAK_WORKSPACE_DIR: ids.M.licenseDir } });
  assert.notEqual(old.status, 0, 'mật khẩu cũ không còn đăng nhập được');
  step('đăng nhập mật khẩu mới/cũ đạt');
}
// 5) Giấy phép HẾT HẠN GIỮA PHIÊN: phiên đang mở bị khóa ghi (chỉ xem/gia hạn); dữ liệu đã lưu được giữ nguyên; không báo thành công giả.
{
  provision(EXPIRING);
  const { electron, page } = await open('E');
  try {
    const before = await writeStorage(page);
    assert.equal(before.local, 'ok', 'trước hạn: ghi được dữ liệu');
    await page.evaluate(() => localStorage.setItem('hak-roles-saved', 'du-lieu-da-luu'));
    step('chờ giấy phép hết hạn giữa phiên');
    const deadline = Date.now() + 240_000;
    let blocked = false;
    while (Date.now() < deadline && !blocked) {
      await new Promise((resolve) => setTimeout(resolve, 5000));
      blocked = (await writeStorage(page)).local === 'NotAllowedError';
    }
    assert.equal(blocked, true, 'sau khi hết hạn: ghi dữ liệu mới bị chặn (khóa chỉ xem)');
    assert.deepEqual(await writeStorage(page), { local: 'NotAllowedError', idb: 'NotAllowedError' });
    await page.reload();
    await page.waitForLoadState('domcontentloaded');
    assert.deepEqual(await writeStorage(page), { local: 'NotAllowedError', idb: 'NotAllowedError' }, 'tải lại trang không gỡ khóa ghi khi giấy phép hết hạn');
    assert.equal(await page.evaluate(() => localStorage.getItem('hak-roles-saved')), 'du-lieu-da-luu', 'dữ liệu đã lưu trước hạn được giữ nguyên, vẫn đọc được');
    assert((await electron.evaluate(() => globalThis.__asked)).some((title) => /Giấy phép không còn hợp lệ/.test(title)), 'hộp thoại hết hạn được hiển thị');
    const mode = await page.evaluate(() => window.api.getAccountMode());
    assert.equal(mode.ok, true, 'xem báo cáo vẫn được (report.view nằm trong quyền chỉ xem)');
    step('hết hạn giữa phiên đạt');
  } finally { await close(electron); }
}
// 5b) TC-04: khi công ty E đã HẾT HẠN (khóa ghi ở bước 5), các công ty khác của cùng bản cài vẫn chạy bình thường: mỗi công ty một tiến trình/giấy phép riêng.
{
  const { electron, page } = await open('S');
  try {
    assert.equal((await page.evaluate(() => window.api.getAccountMode())).mode, 'direct', 'Single sau khi E hết hạn: vẫn chế độ direct');
    assert.deepEqual(await writeStorage(page), { local: 'ok', idb: 'ok' }, 'Single (còn hạn) ghi được dữ liệu khi công ty E đã hết hạn');
    assert.equal((await electron.evaluate(() => globalThis.__asked)).some((title) => /Giấy phép không còn hợp lệ/.test(title)), false, 'công ty còn hạn không hiện hộp thoại hết hạn của công ty khác');
  } finally { await close(electron); }
}
{
  const { electron, page } = await open('M', { user: 'quantri', password: 'Moi-pass-9-xx' });
  try {
    assert.equal((await page.evaluate(() => window.api.getAccountMode())).mode, 'account', 'Account sau khi E hết hạn: đăng nhập được');
    assert.deepEqual(await writeStorage(page), { local: 'ok', idb: 'ok' }, 'Account (còn hạn) ghi được dữ liệu khi công ty E đã hết hạn');
    step('công ty khác chạy bình thường khi E đã hết hạn (TC-04)');
  } finally { await close(electron); }
}
// 5b2) TC-04/LC-35 (chuỗi E → S → M → E): băm giấy phép/cấu hình/databaseId của S, M không đổi khi E hết hạn; mở lại E sau khi dùng S, M vẫn khóa ghi (không khôi phục quyền); dữ liệu E không rò sang công ty khác.
{
  const { createHash } = await import('node:crypto');
  const { existsSync } = await import('node:fs');
  const sha = (file) => (existsSync(file) ? createHash('sha256').update(readFileSync(file)).digest('hex') : null);
  const snap = (key) => ({ license: sha(path.join(ids[key].licenseDir, 'license.haklic')), config: sha(path.join(ids[key].dataDir, 'company-config.json')), databaseId: ids[key].databaseId });
  const beforeSM = { S: snap('S'), M: snap('M') };
  for (const key of ['S', 'M']) { assert(beforeSM[key].license, key + ': có giấy phép'); assert(beforeSM[key].databaseId, key + ': có databaseId'); }
  const seen = {};
  for (const [key, login] of [['S', {}], ['M', { user: 'quantri', password: 'Moi-pass-9-xx' }]]) {
    const { electron, page } = await open(key, login);
    try {
      seen[key] = await page.evaluate(() => ({ saved: localStorage.getItem('hak-roles-saved'), keys: Object.keys(localStorage) }));
      assert.equal(seen[key].saved, null, key + ': không thấy dữ liệu đã lưu của công ty E (không rò dữ liệu/cache)');
      assert.deepEqual(await writeStorage(page), { local: 'ok', idb: 'ok' }, key + ': ghi được khi E hết hạn');
    } finally { await close(electron); }
  }
  {
    // Giấy phép của E đã hết hạn: mở lại ở lần khởi động mới thì `check` thất bại → ứng dụng KHÔNG mở cửa sổ làm việc, chuyển sang kích hoạt lại (không khôi phục quyền ghi).
    const eLicense = sha(path.join(ids.E.licenseDir, 'license.haklic')), eConfig = sha(path.join(ids.E.dataDir, 'company-config.json'));
    const electron = await _electron.launch({ executablePath: exe, args: ['--hak-workspace=' + ids.E.id], env: { ...baseEnv, HAK_QA_INSTALL_AUTH: 'allow' }, timeout: 90_000 });
    let windowOpened = true;
    try { await electron.firstWindow({ timeout: 25_000 }); } catch { windowOpened = false; }
    const helperUp = spawnSync('tasklist', ['/FI', 'IMAGENAME eq HAK-License-runtime.exe'], { encoding: 'utf8' }).stdout.includes('HAK-License-runtime.exe');
    spawnSync('taskkill', ['/F', '/T', '/IM', 'HAK-License-runtime.exe'], { stdio: 'ignore' });
    spawnSync('taskkill', ['/F', '/T', '/IM', path.basename(exe)], { stdio: 'ignore' });
    assert.equal(windowOpened, false, 'E hết hạn mở lại: KHÔNG có cửa sổ làm việc, không lấy lại quyền ghi');
    assert.equal(helperUp, true, 'E hết hạn mở lại: chuyển sang màn kích hoạt lại (trợ giúp C# chạy)');
    assert.equal(sha(path.join(ids.E.licenseDir, 'license.haklic')), eLicense, 'giấy phép E không bị đổi khi mở lại');
    assert.equal(sha(path.join(ids.E.dataDir, 'company-config.json')), eConfig, 'cấu hình E không đổi');
  }
  assert.deepEqual({ S: snap('S'), M: snap('M') }, beforeSM, 'giấy phép, cấu hình và databaseId của công ty khác không đổi sau khi E hết hạn và mở lại');
  step('E→S→M→E: E vẫn khóa, S/M nguyên vẹn, không rò dữ liệu (TC-04, LC-35)');
}
// 5c) TC-65 (phần vai trò): chuỗi S → M(View) → S → M(Admin) → S → M(Entry), mỗi lần một tiến trình Electron mới: dữ liệu theo công ty, quyền theo vai trò, không rò sang nhau.
{
  const MARK = 'hak-roles-chuoi';
  const pids = [];
  const mark = (page) => page.evaluate((key) => localStorage.getItem(key), MARK);
  const turn = async (key, login, check) => {
    const { electron, page } = await open(key, login);
    try { pids.push(electron.process().pid); await check(page); } finally { await close(electron); }
  };
  await turn('S', {}, async (page) => {
    assert.equal(await mark(page), null, 'S lần đầu: chưa có dấu');
    await page.evaluate((key) => localStorage.setItem(key, 'cua-S'), MARK);
  });
  await turn('M', { user: 'xemthoi', password: 'Xem-thoi-pass-1' }, async (page) => {
    assert.equal((await page.evaluate(() => window.api.getAccountMode())).mode, 'account');
    assert.equal(await mark(page), null, 'M(View) không thấy dữ liệu của S');
    assert.equal((await writeStorage(page)).local, 'NotAllowedError', 'M(View) bị khóa ghi dù S (Single) ghi được');
  });
  await turn('S', {}, async (page) => {
    assert.equal((await page.evaluate(() => window.api.getAccountMode())).mode, 'direct', 'S quay lại: vẫn Single, không mang vai trò View của M');
    assert.equal(await mark(page), 'cua-S', 'S quay lại: dữ liệu còn nguyên');
    assert.equal((await writeStorage(page)).local, 'ok', 'S quay lại: ghi được (không mang khóa ghi của View)');
  });
  await turn('M', { user: 'quantri', password: 'Moi-pass-9-xx' }, async (page) => {
    assert.equal(await mark(page), null, 'M(Admin) không thấy dữ liệu của S');
    await page.evaluate((key) => localStorage.setItem(key, 'cua-M'), MARK);
  });
  await turn('S', {}, async (page) => {
    assert.equal(await mark(page), 'cua-S', 'S quay lại lần hai: không bị M ghi đè');
  });
  await turn('M', { user: 'nhaplieu', password: 'Nhap-lieu-pass-1' }, async (page) => {
    assert.equal(await mark(page), 'cua-M', 'M(Entry): cùng công ty M nên thấy dữ liệu Admin đã ghi');
    assert.equal((await writeStorage(page)).local, 'ok', 'M(Entry) ghi được');
    assert(denied(await page.evaluate(() => window.api.chooseBackupFolder())), 'M(Entry) vẫn bị từ chối đổi thư mục sao lưu (quyền theo vai trò, không theo lần mở trước)');
  });
  assert.equal(new Set(pids).size, pids.length, 'mỗi lượt là một tiến trình Electron mới (PID khác nhau): ' + pids.join(','));
  step('chuỗi S→M(View)→S→M(Admin)→S→M(Entry) đạt (TC-65)');
}
// 3) Đăng nhập sai không vào được.
{
  step('đăng nhập sai');
  const env = { ...baseEnv, HAK_QA_LOGIN_USER: 'quantri', HAK_QA_LOGIN_PASSWORD: 'sai-mat-khau-1' };
  const check = spawnSync(helper, ['login'], { encoding: 'utf8', timeout: 30_000, env: { ...env, HAK_WORKSPACE_DIR: path.join(docs, 'M') } });
  assert.notEqual(check.status, 0, 'đăng nhập sai bị từ chối');
}
rmSync(tmp, { recursive: true, force: true });
console.log('PASS: E2E vai trò trên Electron thật — Single, Admin/Entry/View đăng nhập thật; quyền trusted layer, khóa ghi View, đổi công ty không đòi Install Admin.');
