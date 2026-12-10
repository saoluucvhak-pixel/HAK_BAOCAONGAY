const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const Module = require('node:module');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-managed-report-'));
process.env.HAK_DRAIN_TIMEOUT_MS = '50'; // drain hết hạn nhanh để kiểm thử
process.env.LOCALAPPDATA = tmp; // sổ danh mục công ty và giấy phép thử nằm trong thư mục tạm, không đụng máy thật
fs.mkdirSync(path.join(tmp, 'HAK', 'BaoCaoNgay'), { recursive: true });
const appDir = path.join(tmp, 'appdir');
const template = path.join(appDir, 'app', 'index.html');
const report = path.join(tmp, 'report.html');
const config = path.join(tmp, 'company-config.json');
const main = path.join(appDir, 'main.js');
fs.mkdirSync(path.dirname(template), { recursive: true });
fs.copyFileSync(path.join(__dirname, '..', 'main.js'), main);
fs.copyFileSync(path.join(__dirname, '..', 'forestry-export.js'), path.join(appDir, 'forestry-export.js'));
fs.copyFileSync(path.join(__dirname, '..', 'company-change.js'), path.join(appDir, 'company-change.js'));
fs.copyFileSync(path.join(__dirname, '..', 'backup-folder.js'), path.join(appDir, 'backup-folder.js'));
fs.copyFileSync(path.join(__dirname, '..', 'atomic-file.js'), path.join(appDir, 'atomic-file.js'));
fs.copyFileSync(path.join(__dirname, '..', 'session-check.js'), path.join(appDir, 'session-check.js'));
fs.copyFileSync(path.join(__dirname, '..', 'renderer-task-ledger.js'), path.join(appDir, 'renderer-task-ledger.js'));
fs.copyFileSync(path.join(__dirname, '..', 'workspaces.js'), path.join(appDir, 'workspaces.js'));
fs.copyFileSync(path.join(__dirname, '..', 'registry.js'), path.join(appDir, 'registry.js'));
fs.copyFileSync(path.join(__dirname, '..', 'journal.js'), path.join(appDir, 'journal.js'));
for (const name of ['authz.js', 'audit.js', 'readonly-guard.js', 'renderer-task-guard.js', 'renewal.js', 'expiry-warning.js', 'task-registry.js', 'setup-fence.js']) fs.copyFileSync(path.join(__dirname, '..', name), path.join(appDir, name));
fs.copyFileSync(path.join(__dirname, '..', 'app', 'source-validator.js'), path.join(appDir, 'app', 'source-validator.js'));
const html = fs.readFileSync(path.join(__dirname, '..', 'app', 'index.html'), 'utf8');
fs.writeFileSync(template, html);
process.resourcesPath = tmp;
const helper = 'test license helper';
fs.writeFileSync(path.join(tmp, 'HAK-License-runtime.exe'), helper);
const cryptoLibrary = 'test crypto library';
fs.writeFileSync(path.join(tmp, 'BouncyCastle.Cryptography.dll'), cryptoLibrary);
fs.writeFileSync(path.join(appDir, 'app', 'license-verifier.json'), JSON.stringify({
  sha256: createHash('sha256').update(helper).digest('hex'),
  cryptoSha256: createHash('sha256').update(cryptoLibrary).digest('hex')
}));

const profile = {
  TenCty: 'Công ty Thử nghiệm', DiaChi: 'Đắk Lắk',
  PhieuCan: 'https://docs.google.com/spreadsheets/d/e/TEST_PC/pub?output=csv',
  DNTT: 'https://docs.google.com/spreadsheets/d/e/TEST_DN/pub?output=csv'
};
let active = null;
let pending = null;
let failCommit = false;
let allowLogin = true;
let accountMode = 'direct';
let reportContents;
let loaded = [];
let commands = [];
let ready;
let showError;
let navigation;
let openWindow;
let external = [];
let quits = 0;
const exits = [];
const setPaths = {};
let newWorkspaceAnswer = null;
let lastNewWorkspaceInput = null;
let installAuthAnswer = true;
const installAuthDenied = new Set(); // mục đích bị từ chối riêng (các mục đích khác vẫn qua)
let clockAnomaly = false;
let enrollDelayMs = 0; // làm chậm lệnh enroll-change để hai lần gia hạn thật sự chồng lên nhau
let licenseDaysLeft = 400; // số ngày còn lại mà lệnh expiry giả lập trả về
let holdLicenseCheck = false;
let pendingLicenseCheck;
let accountRevoked = false;
let checkFailure = null; // lỗi giả lập của lệnh check (kiểm tra định kỳ trong phiên)
let messageBoxResponse = 0;
let messageBoxHook = null;
let relaunchFails = false;
const appHandlers = {};
let accountIdentity = { userId: 'a'.repeat(32), username: 'HAK', role: 'admin' };
let loginOutput = null; // ghi đè stdout của lệnh login (dùng thử danh tính hỏng)
let stepUpAnswer = true;
const stepUpAsked = [];
const identityLine = (value) => JSON.stringify(value) + '\n';
const installAuthAsked = [];
const relaunched = [];
const handlers = {};
const syncHandlers = {};
const pageScripts = [];
let reloads = 0;
const intervals = [];
const sessionRole = (event) => { const e = { ...event }; syncHandlers['hak-session-role'](e); return e.returnValue; };
const switches = {};
const electron = {
  app: {
    isPackaged: true, requestSingleInstanceLock: () => true, getPath: () => tmp,
    whenReady: () => ({ then: (callback) => { ready = callback; } }),
    on(name, fn) { appHandlers[name] = fn; }, quit() { quits++; }, exit(code) { exits.push(code); }, setPath(name, value) { setPaths[name] = value; }, relaunch(options) { if (relaunchFails) throw new Error('relaunch hỏng'); relaunched.push(options); },
    commandLine: { appendSwitch: (key, value) => { switches[key] = value; } }
  },
  BrowserWindow: Object.assign(function () {
    this.isDestroyed = () => false;
    this.loadFile = (file) => { loaded.push(file); return Promise.resolve(); };
    this.webContents = {
      setWindowOpenHandler(fn) { openWindow = fn; },
      executeJavaScript: async (code) => { pageScripts.push(code); },
      reload() { reloads++; },
      on(name, fn) { if (name === 'will-navigate') navigation = fn; },
      session: { on() {} }
    };
    reportContents = this.webContents;
    this.on = () => {};
  }, { getAllWindows: () => [] }),
  Menu: { setApplicationMenu() {}, buildFromTemplate: () => ({}) },
  dialog: {
    showErrorBox: (_title, message) => { showError = message; },
    showMessageBox: async (...args) => { notices.push(args[args.length - 1]); if (messageBoxHook) return messageBoxHook(args[args.length - 1]); return { response: messageBoxResponse }; },
  },
  shell: { openExternal(url) { external.push(url); return Promise.resolve(); } },
  ipcMain: { handle: (name, fn) => { handlers[name] = fn; }, on: (name, fn) => { syncHandlers[name] = fn; } }
};
process.argv.push('--hak-workspace=last');   // tường minh: bỏ qua màn chọn công ty (mặc định luôn hiện)
const encode = (company) => Buffer.from(JSON.stringify(company)).toString('base64');
const originalLoad = Module._load;
Module._load = function (name) {
  if (name === 'electron') return electron;
  if (name === 'node:child_process') return {
    execFile(_file, [command, id], options, callback) {
      const workspaceDir = options && options.env && options.env.HAK_WORKSPACE_DIR; // thư mục giấy phép của hồ sơ đang mở
      const pendingFile = workspaceDir && /^[0-9a-f]{32}$/.test(String(id)) ? path.join(workspaceDir, 'license.haklic.pending-' + id) : '';
      commands.push({ command, id });
      switch (command) {
        case 'check':
          if (holdLicenseCheck) {
            holdLicenseCheck = false;
            pendingLicenseCheck = () => callback(null, { stdout: encode(active) });
            return;
          }
          if (checkFailure) {
            callback(Object.assign(new Error('Command failed'), checkFailure));
            return;
          }
          if (clockAnomaly) {
            callback(Object.assign(new Error('Command failed'), { code: 32, stderr: 'Đồng hồ máy đang chạy lùi so với lần kiểm tra trước. (CLOCK_ANOMALY)' }));
            return;
          }
          callback(null, { stdout: active ? encode(active) : '' });
          return;
        case 'session-check':
          if (accountRevoked) callback(Object.assign(new Error('Credential changed'), { code: 1 }));
          else callback(null, { stdout: '' });
          return;
        case 'login':
          if (!allowLogin) {
            callback(Object.assign(new Error('Login canceled'), { code: 1 }));
            return;
          }
          callback(null, { stdout: loginOutput !== null ? loginOutput : (accountMode === 'account' ? identityLine(accountIdentity) : '') });
          return;
        case 'step-up':
          stepUpAsked.push(id);
          if (stepUpAnswer) callback(null, { stdout: '' }); else callback(Object.assign(new Error('Canceled'), { code: 1 }));
          return;
        case 'account-mode':
          callback(null, { stdout: accountMode });
          return;
        case 'configure-account':
          accountMode = id === 'enable' ? 'account' : 'direct';
          callback(null, { stdout: accountMode + (accountMode === 'account' ? '\n' + identityLine(accountIdentity) : '') });
          return;
        case 'expiry':
          callback(null, { stdout: String(Math.floor(Date.now() / 1000) + licenseDaysLeft * 86400 - 3600) + '\n' });
          return;
        case 'install-auth':
          installAuthAsked.push(id);
          if (installAuthAnswer && !installAuthDenied.has(id)) callback(null, { stdout: '' }); else callback(Object.assign(new Error('Canceled'), { code: 1 }));
          return;
        case 'new-workspace':
          try { lastNewWorkspaceInput = JSON.parse(fs.readFileSync(id, 'utf8')); } catch { lastNewWorkspaceInput = null; }
          if (newWorkspaceAnswer === null) callback(Object.assign(new Error('Canceled'), { code: 1 }));
          else callback(null, { stdout: Buffer.from(newWorkspaceAnswer).toString('base64') });
          return;
        case 'enroll-change':
          if (enrollDelayMs) {
            const wait = enrollDelayMs;
            setTimeout(() => callback(Object.assign(new Error('Canceled'), { code: 1 })), wait);
            return;
          }
          if (pending) {
            if (pendingFile) { fs.mkdirSync(workspaceDir, { recursive: true }); fs.writeFileSync(pendingFile, 'GIAY-PHEP-CHO-' + id); } // như trợ giúp thật: file chờ cạnh giấy phép
            callback(null, { stdout: encode(pending) });
          } else callback(Object.assign(new Error('Canceled'), { code: 1 }));
          return;
        case 'commit-change':
          if (failCommit) {
            callback(new Error('Commit failed'));
            return;
          }
          active = pending;
          if (pendingFile && fs.existsSync(pendingFile)) fs.renameSync(pendingFile, path.join(workspaceDir, 'license.haklic')); // ReplaceFile của trợ giúp
          break;
        case 'discard-change':
          pending = null;
          if (pendingFile) fs.rmSync(pendingFile, { force: true });
          break;
        default:
          callback(Object.assign(new Error('Unexpected command: ' + command), { code: 1 }));
          return;
      }
      callback(null, { stdout: '' });
    }
  };
  return originalLoad.apply(this, arguments);
};

const notices = [];

async function start() {
  intervals.length = 0;
  global.setInterval = (fn, ms) => { intervals.push({ fn, ms }); return { unref() {} }; }; // bộ kiểm tra định kỳ trong phiên: test tự gọi
  delete require.cache[require.resolve(main)];
  require(main);
  loaded = [];
  await ready();
}

async function run() {
  // TC-18 (V3.3 §05): hồ sơ đã đăng ký nằm ở ổ chưa kết nối → KHÔNG tự tạo thư mục trắng thay chỗ dữ liệu thật.
  {
    const { createWorkspaces } = require('../workspaces');
    const registryRoot = path.join(tmp, 'HAK', 'BaoCaoNgay');
    const api = createWorkspaces({ rootDir: registryRoot, defaultDataDir: tmp, documentsDir: path.join(tmp, 'docs') });
    const seed = path.join(tmp, 'seed.lic'); fs.writeFileSync(seed, 'X');
    const gone = tmp + '-O-ngoai';
    const made = api.create({ folder: gone, licenseFile: seed, company: { TenCty: 'Cty ngoài', MST: '0100000077' } });
    assert.equal(made.ok, true, made.error);
    api.confirmCreate(made.operationId);
    fs.rmSync(gone, { recursive: true }); // rút ổ ngoài
    assert.equal(api.list().items[0].missing, true, 'registry đánh dấu mất kết nối');
    process.argv.push('--hak-new-workspace'); // đường duy nhất có thể chọn nhầm hồ sơ đang mất kết nối làm "chủ nhà"
    try { await start(); } finally { process.argv.pop(); }
    assert.equal(fs.existsSync(gone), false, 'không tự tạo thư mục trắng tại chỗ dữ liệu bị mất');
    assert.equal(setPaths.userData, undefined, 'không chuyển userData sang thư mục đã mất');
    assert.equal(api.registry.snapshot().items.length, 1, 'hồ sơ vẫn nằm trong danh mục, không bị xóa');
    fs.rmSync(registryRoot, { recursive: true, force: true });
    for (const key of Object.keys(setPaths)) delete setPaths[key];
    quits = 0; showError = ''; exits.length = 0; commands.length = 0; notices.length = 0; relaunched.length = 0; installAuthAsked.length = 0; loaded = [];
  }
  await start();
  assert.deepEqual(loaded, [], 'Ứng dụng cần cấu hình xác minh để mở');
  assert.match(showError, /Cần file cấu hình/);
  assert.equal(quits, 1);

  active = profile;
  allowLogin = false;
  await start();
  assert.deepEqual(loaded, [], 'Hủy đăng nhập không được mở báo cáo');
  assert.equal(quits, 2);
  allowLogin = true;
  // Đồng hồ máy bị lùi: báo lỗi đồng hồ, không mở báo cáo, không đòi kích hoạt lại giấy phép, không hỏi đăng nhập.
  clockAnomaly = true;
  showError = ''; commands.length = 0;
  const quitsBeforeClock = quits;
  await start();
  assert.deepEqual(loaded, [], 'đồng hồ lùi: không mở báo cáo');
  assert.match(showError, /CLOCK_ANOMALY/);
  assert.equal(quits, quitsBeforeClock + 1);
  assert.deepEqual(commands.map((step) => step.command), ['check'], 'không enroll, không login khi đồng hồ lùi');
  clockAnomaly = false;
  showError = '';
  await start();
  assert.equal(switches.lang, 'vi');
  assert.deepEqual(loaded, [report]);
  assert.equal(handlers['save-config'], undefined);
  assert.equal(handlers['get-config'], undefined);

  // A replacement of the local projections is discarded on reopening.
  fs.writeFileSync(config, JSON.stringify({ TenCty: 'Tên tự sửa' }));
  fs.writeFileSync(report, '<html>Tên tự sửa</html>');
  fs.writeFileSync(template, html.replace('</body>', '<!--NEW-TEMPLATE--></body>'));
  notices.length = 0;
  await start();
  assert.equal(notices.length, 1, 'thông tin công ty đổi: phải báo người dùng một lần');
  assert.match(notices[0].detail, /Tên công ty: Tên tự sửa → /);
  assert.equal(JSON.parse(fs.readFileSync(config, 'utf8')).TenCty, profile.TenCty);
  assert(fs.readFileSync(report, 'utf8').includes('NEW-TEMPLATE'));

  // Giấy phép của công ty khác (MST khác): hiện màn "Tạo dữ liệu công ty mới" (trợ giúp C#), không còn hộp thoại tách dữ liệu.
  profile.MST = '0400000002'; // giấy phép thật luôn có MST; registry v2 từ chối MST thiếu/sai khi tạo hồ sơ
  const registryFile = path.join(tmp, 'HAK', 'BaoCaoNgay', 'companies.json');
  const licenseFile = path.join(tmp, 'HAK', 'BaoCaoNgay', 'license.haklic');
  fs.writeFileSync(config, JSON.stringify({ TenCty: 'Công ty Cũ', MST: '0400000001' }));
  fs.mkdirSync(path.join(tmp, 'Local Storage'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'Local Storage', 'du-lieu'), 'cong ty cu');
  fs.writeFileSync(licenseFile, 'GIAY-PHEP-CONG-TY-MOI');

  // a) Giấy phép MST khác: màn hình chỉ cho TẠO dữ liệu mới hoặc Hủy, không còn lối "Dùng dữ liệu hiện tại" (V3.3 §07/§14).
  newWorkspaceAnswer = null;
  notices.length = 0; commands.length = 0; showError = '';
  const quitsA = quits;
  await start();
  assert.equal(lastNewWorkspaceInput.otherCompany, true);
  assert.equal('allowKeep' in lastNewWorkspaceInput, false, 'không còn tùy chọn giữ dữ liệu cũ');
  assert.deepEqual(loaded, [], 'không mở báo cáo bằng giấy phép của công ty khác');
  assert.equal(JSON.parse(fs.readFileSync(config, 'utf8')).MST, '0400000001', 'cấu hình công ty cũ không bị ghi đè');
  assert.equal(fs.readFileSync(path.join(tmp, 'Local Storage', 'du-lieu'), 'utf8'), 'cong ty cu', 'dữ liệu cũ nằm nguyên chỗ');
  assert.equal(fs.existsSync(path.join(tmp, 'Du-lieu-cu')), false);
  assert.equal(quits, quitsA + 1, 'hủy: không mở app');
  showError = '';

  // b) Hủy: không mở app, không đổi gì.
  fs.writeFileSync(config, JSON.stringify({ TenCty: 'Công ty Cũ', MST: '0400000001' }));
  newWorkspaceAnswer = null;
  const quitsBefore = quits;
  await start();
  assert.deepEqual(loaded, []);
  assert.equal(quits, quitsBefore + 1);

  // b2) Tạo công ty mới cần xác thực quản trị bản cài (company.add): bị từ chối thì không tạo thư mục, không đổi danh mục.
  {
    const denied = tmp + '-Du-lieu-bi-tu-choi';
    newWorkspaceAnswer = denied;
    installAuthAnswer = false; installAuthAsked.length = 0;
    const registryBefore = fs.existsSync(registryFile) ? fs.readFileSync(registryFile, 'utf8') : '';
    await start();
    installAuthAnswer = true;
    assert.deepEqual(installAuthAsked, ['company.add'], 'phải hỏi xác thực Windows cho company.add');
    assert.equal(fs.existsSync(denied), false, 'bị từ chối: không tạo thư mục dữ liệu');
    assert.equal(fs.existsSync(registryFile) ? fs.readFileSync(registryFile, 'utf8') : '', registryBefore, 'danh mục không đổi');
    assert.equal(fs.existsSync(licenseFile), true, 'giấy phép chưa bị chuyển đi');
    showError = '';
  }

  // c) Tạo dữ liệu mới ở thư mục chọn: giấy phép chuyển sang thư mục mới, công ty cũ vẫn trong danh mục, app mở lại vào công ty mới.
  // Ngang hàng với userData mặc định (tmp), không lồng bên trong: chuẩn V3.3 §05 cấm chồng lấn thư mục giữa các hồ sơ.
  const created = tmp + '-Du-lieu-moi';
  newWorkspaceAnswer = created;
  relaunched.length = 0;
  await start();
  assert.equal(showError, '', 'lỗi hiện ra: ' + showError);
  assert.deepEqual(loaded, [], 'chưa mở báo cáo: app khởi động lại vào công ty mới');
  assert.equal(fs.readFileSync(path.join(created, 'license.haklic'), 'utf8'), 'GIAY-PHEP-CONG-TY-MOI');
  assert.equal(fs.existsSync(licenseFile), false, 'giấy phép công ty mới được gỡ khỏi chỗ của công ty cũ');
  assert.equal(fs.readFileSync(path.join(tmp, 'Local Storage', 'du-lieu'), 'utf8'), 'cong ty cu', 'dữ liệu công ty cũ không bị đụng');
  const registry = JSON.parse(fs.readFileSync(registryFile, 'utf8'));
  assert.equal(registry.schemaVersion, 2);
  assert.equal(registry.items.length, 2);
  assert.deepEqual(registry.items.map((item) => item.ten), ['Công ty Cũ', profile.TenCty]);
  assert.deepEqual(registry.items.map((item) => item.mst), ['0400000001', '0400000002']);
  assert.equal(registry.lastUsedId, registry.items[1].id);
  assert.equal(JSON.parse(fs.readFileSync(path.join(created, 'hak-binding.json'), 'utf8')).databaseId, registry.items[1].databaseId, 'binding khớp registry');
  assert.equal(relaunched[0].args.at(-1), '--hak-workspace=' + registry.items[1].id);
  fs.rmSync(registryFile); fs.rmSync(registryFile + '.lkg', { force: true }); // các bước sau chạy như máy chỉ có một công ty
  delete profile.MST;
  fs.rmSync(created, { recursive: true });

  // company-config.json hỏng: không coi là cài lần đầu, phải báo người dùng và ghi lại từ giấy phép.
  fs.writeFileSync(config, '{hong');
  notices.length = 0;
  await start();
  assert.equal(notices.length, 1);
  assert.match(notices[0].detail, /bị hỏng/);
  assert.equal(JSON.parse(fs.readFileSync(config, 'utf8')).TenCty, profile.TenCty, 'cấu hình được ghi lại từ giấy phép');

  // Lời hẹn tách hỏng không được làm kẹt việc mở app và phải được bỏ đi.
  fs.writeFileSync(path.join(tmp, 'pending-split.json'), '{hong');
  await start();
  assert.equal(fs.existsSync(path.join(tmp, 'pending-split.json')), false);

  // TC-36 (rà soát nhóm A): dữ liệu cũ CHƯA có MST và chỉ trùng tên (không có bằng chứng thứ hai): KHÔNG tự gán MST của giấy phép, KHÔNG mở báo cáo,
  // giữ nguyên dữ liệu cũ, ghi audit LEGACY_MST_BIND_REFUSED/RECOVERY_REQUIRED và không hỏi xác thực gán MST (preflight chỉ đọc chạy trước).
  // Người dùng PHẢI thấy giải thích "recovery_required" trước khi ứng dụng dừng (lỗi đã sửa: trước đây thông báo chỉ được xếp hàng chờ cửa sổ chính, mà ứng dụng thoát trước khi tạo cửa sổ).
  {
    const auditDir = path.join(tmp, 'audit');
    const refusals = () => fs.readdirSync(auditDir).map((name) => fs.readFileSync(path.join(auditDir, name), 'utf8')).join('')
      .split('\n').filter((line) => line.includes('LEGACY_MST_BIND_REFUSED') && line.includes('RECOVERY_REQUIRED')).length;
    profile.MST = '0400000002';
    fs.writeFileSync(config, JSON.stringify({ TenCty: profile.TenCty, MST: '' }));
    const savedLocal = fs.readFileSync(path.join(tmp, 'Local Storage', 'du-lieu'), 'utf8');
    installAuthAsked.length = 0;
    notices.length = 0;
    const quitsBefore = quits, refusedBefore = refusals();
    await start();
    const explained = notices.filter((n) => n && /recovery_required/.test(String(n.detail || '')) && /Chưa xác minh được dữ liệu cũ/.test(String(n.title || '')));
    assert.equal(explained.length, 1, 'người dùng thấy đúng một thông báo giải thích recovery_required trước khi ứng dụng dừng');
    assert.deepEqual(explained[0].buttons, ['Đã hiểu']);
    assert.deepEqual(loaded, [], 'không mở báo cáo dưới giấy phép chưa xác minh được dữ liệu');
    assert.equal(quits, quitsBefore + 1, 'ứng dụng dừng, không tiếp tục mở');
    assert.equal(refusals(), refusedBefore + 1, 'từ chối gán MST được ghi audit LEGACY_MST_BIND_REFUSED/RECOVERY_REQUIRED');
    assert.deepEqual(installAuthAsked, [], 'chưa đủ bằng chứng nên không xin xác thực gán MST (legacy.mst-bind)');
    assert.equal(JSON.parse(fs.readFileSync(config, 'utf8')).MST, '', 'KHÔNG tự gán MST vào dữ liệu cũ');
    assert.equal(fs.readFileSync(path.join(tmp, 'Local Storage', 'du-lieu'), 'utf8'), savedLocal, 'dữ liệu cũ không đổi');
    delete profile.MST;
    fs.writeFileSync(config, JSON.stringify(profile));   // trả về trạng thái như sau khi ghi từ giấy phép, rồi mở lại bình thường cho các bước sau
    notices.length = 0;
    await start();
    assert.equal(JSON.parse(fs.readFileSync(config, 'utf8')).TenCty, profile.TenCty);
  }

  let trusted = { sender: reportContents, senderFrame: { url: pathToFileURL(report).href } };
  const refreshTrusted = () => { trusted = { sender: reportContents, senderFrame: { url: pathToFileURL(report).href } }; };
  const untrusted = { senderFrame: { url: 'https://untrusted.example/' } };
  assert.equal((await handlers['account-mode'](untrusted)).ok, false);
  assert.equal((await handlers['configure-account'](trusted, 'unexpected')).ok, false);
  assert.deepEqual(await handlers['account-mode'](trusted), { ok: true, mode: 'direct' });
  assert.deepEqual(await handlers['configure-account'](trusted, 'enable'), { ok: true, mode: 'account' });
  assert.deepEqual(await handlers['configure-account'](trusted, 'disable'), { ok: true, mode: 'direct' });

  // Vai trò thật của phiên lấy từ danh tính do trợ giúp in ra (V3.3 §08); renderer không có đường chọn vai trò.
  accountMode = 'account';
  const denies = (result) => result.ok === false && /không có quyền/.test(result.error || '');
  accountIdentity = { userId: 'b'.repeat(32), username: 'Xem', role: 'view' };
  await start();
  refreshTrusted();
  assert.equal((await handlers['account-mode'](trusted)).mode, 'account', 'view được xem');
  assert.equal(denies(await handlers['backup-folder-save'](trusted, {})), true, 'view không sao lưu');
  assert.equal(denies(await handlers['backup-folder-choose'](trusted)), true, 'view không đổi thư mục sao lưu');
  assert.equal(denies(await handlers['hak-verify-restore-file'](trusted, '/tmp/x.json')), true, 'view không khôi phục bằng chọn file');
  assert.equal(denies(await handlers['open-config'](trusted)), true, 'view không cập nhật giấy phép');
  assert.equal(denies(await handlers['configure-account'](trusted, 'disable')), true, 'view không quản lý tài khoản');
  assert.deepEqual(await handlers['account-mode'](trusted), { ok: true, mode: 'account' }, 'identity không lộ cho renderer');
  // Khóa ghi dữ liệu trên giao diện: chỉ vai trò view nhận mã khóa; nguồn không tin cậy cũng bị coi là chỉ xem.
  const viewSession = sessionRole(trusted);
  assert.equal(viewSession.role, 'view');
  assert.equal(viewSession.readOnly, true);
  assert.match(viewSession.guard, /^\(function installReadOnlyGuard\(win, cfg\)/);
  assert.match(viewSession.guard, /"allowDatabases":\["baocaongay-offline"\]/);
  assert.equal(sessionRole(untrusted).readOnly, true, 'nguồn không tin cậy: chỉ xem');
  assert.equal(sessionRole(untrusted).role, 'none');

  accountIdentity = { userId: 'c'.repeat(32), username: 'NhapLieu', role: 'entry' };
  await start();
  refreshTrusted();
  assert.equal(denies(await handlers['backup-folder-save'](trusted, {})), false, 'entry được sao lưu');
  assert.equal(denies(await handlers['backup-folder-read'](trusted, 'x')), true, 'entry không khôi phục');
  assert.equal(denies(await handlers['hak-verify-restore-file'](trusted, '/tmp/x.json')), true, 'entry không khôi phục bằng chọn file');
  assert.equal((await handlers['hak-verify-restore-file'](untrusted, '/tmp/x.json')).ok, false, 'nguồn không tin cậy bị từ chối');
  assert.equal(denies(await handlers['open-config'](trusted)), true, 'entry không cập nhật giấy phép');
  {
    const entry = sessionRole(trusted);
    assert.deepEqual({ role: entry.role, readOnly: entry.readOnly, guard: entry.guard }, { role: 'entry', readOnly: false, guard: '' }, 'entry được ghi dữ liệu nghiệp vụ');
    assert.match(entry.taskGuard, /installTaskGuard/, 'phiên tin cậy nhận guard theo dõi tác vụ trang');
    assert.equal(sessionRole(untrusted).taskGuard, '', 'nguồn không tin cậy không nhận guard');
    // Đăng ký/kết thúc tác vụ trang: kênh có mặt và chịu được nguồn lạ, id hỏng, kết thúc lặp (không ném lỗi).
    assert.equal(typeof syncHandlers['hak-task-begin'], 'function'); assert.equal(typeof syncHandlers['hak-task-end'], 'function');
    syncHandlers['hak-task-begin']({ senderFrame: untrusted.senderFrame, sender: { id: 1 } }, 1, 'fetch');
    syncHandlers['hak-task-begin']({ senderFrame: trusted.senderFrame, sender: { id: 1 } }, 'x', 'fetch');
    syncHandlers['hak-task-begin']({ senderFrame: trusted.senderFrame, sender: { id: 1 } }, 7, 'fetch');
    syncHandlers['hak-task-end']({ sender: { id: 1 } }, 7);
    syncHandlers['hak-task-end']({ sender: { id: 1 } }, 7);
  }

  accountIdentity = { userId: 'd'.repeat(32), username: 'QuanTri', role: 'admin' };
  await start();
  refreshTrusted();
  pending = null;
  stepUpAsked.length = 0; stepUpAnswer = false;
  const noStepUp = await handlers['open-config'](trusted);
  assert.equal(noStepUp.ok, false);
  assert.match(noStepUp.error, /xác thực lại/);
  assert.deepEqual(stepUpAsked, ['d'.repeat(32)], 'step-up đúng tài khoản của phiên');
  stepUpAnswer = true;
  assert.equal(sessionRole(trusted).readOnly, false, 'admin được ghi');
  assert.deepEqual(await handlers['open-config'](trusted), { ok: true, canceled: true });
  assert.equal(stepUpAsked.length, 2);
  assert.deepEqual(await handlers['open-config'](trusted), { ok: true, canceled: true });
  assert.equal(stepUpAsked.length, 2, 'trong hạn không hỏi lại');

  // Danh tính hỏng ở chế độ tài khoản: không có phiên, mọi thao tác nhạy cảm bị từ chối.
  loginOutput = 'khong phai danh tinh\n';
  showError = '';
  await start();
  refreshTrusted();
  assert.match(showError, /tài khoản đăng nhập/);
  assert.equal((await handlers['account-mode'](trusted)).ok, false);
  assert.equal(sessionRole(trusted).readOnly, true, 'không có phiên hợp lệ: coi như chỉ xem, không mở khóa');
  loginOutput = null;
  accountMode = 'direct';
  accountIdentity = { userId: 'a'.repeat(32), username: 'HAK', role: 'admin' };
  await start();
  refreshTrusted();

  // Cảnh báo giấy phép sắp hết hạn (V3.3 §07.1): báo khi vào ngưỡng mới, một lần/ngày, không nhắc lặp, không chặn mở ứng dụng.
  {
    const warned = path.join(tmp, 'expiry-warned.json');
    const expiryNotices = () => notices.filter((notice) => notice.title === 'Giấy phép sắp hết hạn');
    fs.rmSync(warned, { force: true });
    licenseDaysLeft = 400;
    await start();
    assert.equal(expiryNotices().length, 0, 'còn xa hạn: không báo');
    licenseDaysLeft = 6; // vào ngưỡng 7 ngày
    notices.length = 0; loaded = [];
    await start();
    assert.equal(expiryNotices().length, 1, 'vào ngưỡng 7 ngày: báo đúng một lần');
    assert.match(expiryNotices()[0].message, /còn khoảng [67] ngày/);
    assert.deepEqual(loaded, [report], 'cảnh báo không chặn mở báo cáo');
    assert.equal(JSON.parse(fs.readFileSync(warned, 'utf8')).bucket, 7);
    notices.length = 0;
    await start();
    assert.equal(expiryNotices().length, 0, 'cùng ngày/cùng ngưỡng: không báo lại');
    licenseDaysLeft = 400;
    fs.rmSync(warned, { force: true });
    notices.length = 0;
  }

  // Kiểm tra giấy phép/đồng hồ định kỳ TRONG phiên (V3.3 §06/§07.1, TC-47).
  assert.equal(intervals.length, 2, 'bộ kiểm tra định kỳ trong phiên + bộ theo dõi hàng rào Setup');
  assert.equal(intervals[0].ms, 5 * 60 * 1000);
  assert.equal(intervals[1].ms, 1500, 'theo dõi hàng rào Setup mỗi 1,5 giây');
  // Lỗi giấy phép có thông báo được kiểm lại một lần sau 2 giây (tệp có thể đang bị khóa tạm) trước khi khóa phiên.
  const tick = async () => { intervals[0].fn(); await new Promise((resolve) => setTimeout(resolve, checkFailure && checkFailure.code === 1 && checkFailure.stderr ? 2400 : 60)); };
  const writeDenied = async () => { const r = await handlers['backup-folder-save'](trusted, {}); return r.ok === false && /Giấy phép không còn hợp lệ/.test(r.error || ''); };
  // a) Lỗi tạm thời (không chạy được trợ giúp, quá hạn chờ, lỗi không kèm thông báo) KHÔNG khóa.
  for (const transient of [{ code: 'ETIMEDOUT', killed: true }, { code: 1, stderr: '' }, { code: 'ENOENT' }]) {
    checkFailure = transient;
    await tick();
    assert.equal(await writeDenied(), false, 'lỗi tạm thời không được khóa phiên: ' + JSON.stringify(transient));
    assert.equal(sessionRole(trusted).readOnly, false);
  }
  // b) Giấy phép hết hạn giữa phiên: ngừng ghi mới, chỉ còn gia hạn/chọn công ty, dữ liệu không đổi, người dùng được báo.
  checkFailure = { code: 1, stderr: 'Giấy phép đã hết hạn hoặc chưa có hiệu lực.' };
  messageBoxResponse = 2; // "Ở lại (chỉ xem)"
  const noticesBefore = notices.length, scriptsBefore = pageScripts.length;
  await tick();
  assert.equal(notices.length, noticesBefore + 1, 'báo người dùng đúng một lần');
  assert.deepEqual(notices.at(-1).buttons, ['Gia hạn giấy phép', 'Đóng ứng dụng', 'Ở lại (chỉ xem)']);
  assert.equal(notices.at(-1).defaultId, 2, 'mặc định là Ở lại, không tự đóng/gia hạn');
  assert.equal(pageScripts.length, scriptsBefore + 1, 'khóa ghi được cài vào trang đang mở');
  assert.match(pageScripts.at(-1), /installReadOnlyGuard/);
  assert.match(pageScripts.at(-1), /Giấy phép không còn hợp lệ/);
  assert.equal(await writeDenied(), true, 'ghi/sao lưu bị từ chối');
  assert.equal((await handlers['account-mode'](trusted)).ok, false, 'không mở nghiệp vụ bằng giấy phép không hợp lệ');
  assert.equal(sessionRole(trusted).readOnly, true, 'tải lại trang vẫn nhận khóa');
  await tick();
  assert.equal(notices.length, noticesBefore + 1, 'kiểm tra lại không báo lần nữa');
  // c) Gia hạn thành công: kiểm lại hợp lệ → mở lại phiên và tải lại trang.
  checkFailure = null;
  pending = { ...profile };
  active = profile;
  const reloadsBefore = reloads;
  assert.deepEqual(await handlers['open-config'](trusted), { ok: true }, 'vẫn gia hạn được khi bị khóa');
  assert.equal(reloads, reloadsBefore + 1, 'tải lại trang để bỏ khóa ghi');
  assert.equal(await writeDenied(), false, 'ghi được lại sau khi gia hạn');
  assert.equal(sessionRole(trusted).readOnly, false);
  // d) Đồng hồ lùi giữa phiên: khóa; tự mở khi giờ đúng trở lại (không cần gia hạn).
  checkFailure = { code: 32, stderr: 'Đồng hồ máy đang chạy lùi. (CLOCK_ANOMALY)' };
  messageBoxResponse = 1; // "Ở lại (chỉ xem)" (hộp thoại đồng hồ chỉ có 2 nút)
  await tick();
  assert.deepEqual(notices.at(-1).buttons, ['Đóng ứng dụng', 'Ở lại (chỉ xem)']);
  assert.equal(await writeDenied(), true);
  checkFailure = null;
  const reloadsClock = reloads;
  await tick();
  assert.equal(reloads, reloadsClock + 1, 'giờ đúng trở lại: tự mở lại, tải lại trang');
  assert.equal(await writeDenied(), false);
  // Không để kết quả kiểm giấy phép đến muộn mở lại phiên đã bị thu hồi.
  accountMode = 'account';
  const identityBeforeRace = accountIdentity;
  accountIdentity = { ...accountIdentity, epoch: 'a'.repeat(16) };
  await start(); refreshTrusted();
  checkFailure = { code: 32, stderr: 'CLOCK_ANOMALY' };
  await tick();
  assert.equal(sessionRole(trusted).readOnly, true);
  checkFailure = null;
  holdLicenseCheck = true;
  await tick();
  assert.equal(typeof pendingLicenseCheck, 'function');
  const reloadsBeforeRevocation = reloads;
  accountRevoked = true;
  await new Promise((resolve) => setTimeout(resolve, 1050));
  assert.equal((await handlers['account-mode'](trusted)).ok, false);
  pendingLicenseCheck();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(reloads, reloadsBeforeRevocation, 'kết quả cũ không được tải lại để bỏ khóa');
  assert.equal(sessionRole(trusted).readOnly, true, 'phiên đã thu hồi phải giữ quyền chỉ đọc');
  accountRevoked = false;
  accountIdentity = identityBeforeRace;
  accountMode = 'direct';
  await start(); refreshTrusted();

  // e) Chọn "Đóng ứng dụng" khi hết hạn: thoát.
  checkFailure = { code: 1, stderr: 'Giấy phép đã hết hạn hoặc chưa có hiệu lực.' };
  messageBoxResponse = 1; // "Đóng ứng dụng"
  const quitsBeforeClose = quits;
  await tick();
  assert.equal(quits, quitsBeforeClose + 1, 'đóng ứng dụng theo lựa chọn của người dùng');
  checkFailure = null;
  messageBoxResponse = 0;
  await start();
  refreshTrusted();
  showError = '';

  // Đổi công ty ngay trong app: chỉ từ báo cáo tin cậy; xác nhận rồi mở lại ở màn chọn công ty (không kèm mã công ty).
  assert.equal((await handlers['switch-company'](untrusted)).ok, false);
  relaunched.length = 0;
  assert.deepEqual(await handlers['switch-company'](trusted), { ok: true });
  assert.equal(relaunched.length, 1);
  assert(!relaunched[0].args.some((arg) => arg.startsWith('--hak-workspace=')), 'mở lại không chỉ định công ty nên hiện màn chọn');

  // Form chưa lưu (TC-17): hỏi trước khi đổi công ty. "Ở lại" (nút 0) → không mở lại; "Bỏ thay đổi" (nút 1) → mở lại. Nguồn lạ không đổi được trạng thái.
  await start(); refreshTrusted();   // đổi công ty ở trên đã thu hồi phiên
  syncHandlers['hak-form-dirty']({ senderFrame: { url: 'https://example.org/' } }, true);
  relaunched.length = 0;
  messageBoxResponse = 0;   // nút 0 ở cả hai hộp thoại: xác nhận đổi công ty; rồi (nếu có) "Ở lại để lưu"
  assert.deepEqual(await handlers['switch-company'](trusted), { ok: true }, 'nguồn lạ báo form bẩn không làm đổi hành vi');
  assert.equal(relaunched.length, 1);
  await start(); refreshTrusted();   // đổi công ty đã thu hồi phiên: mở lại phiên như sau khởi động
  syncHandlers['hak-form-dirty']({ senderFrame: { url: trusted.senderFrame.url } }, true);
  relaunched.length = 0;
  const stayed = await handlers['switch-company'](trusted);
  assert.equal(stayed.canceled, true, 'form chưa lưu + "Ở lại để lưu": không đổi công ty');
  assert.equal(stayed.reason, 'UNSAVED_CHANGES');
  assert.equal(relaunched.length, 0);
  messageBoxResponse = 0;
  syncHandlers['hak-form-dirty']({ senderFrame: { url: trusted.senderFrame.url } }, false);
  assert.deepEqual(await handlers['switch-company'](trusted), { ok: true }, 'form đã sạch: đổi bình thường');
  assert.equal(relaunched.length, 1);

  // ---- Task drain theo HAK_TASK_DRAIN_STANDARD (D03/D05/D06/D08/D11) ----
  const bothDialogs = [];
  await start(); refreshTrusted();
  enrollDelayMs = 400;                                      // open-config = tác vụ đang chạy khoảng 400 ms
  const running = handlers['open-config'](trusted);
  await new Promise((resolve) => setImmediate(resolve));
  // D06 + D08: drain hết hạn → hỏi; trong lúc drain không nhận thao tác mới; yêu cầu đổi công ty thứ hai bị từ chối; chọn Hủy → không đổi.
  let secondSwitch = null, deniedDuring = null;
  relaunched.length = 0;
  messageBoxHook = async (options) => {
    bothDialogs.push(options.title);
    if (options.title === 'Đổi công ty') return { response: 0 };
    secondSwitch = await handlers['switch-company'](trusted);
    deniedDuring = await handlers['forestry-export-save'](trusted, { payload: 'x' });
    return { response: 1 };                                 // Hủy
  };
  const hung = await handlers['switch-company'](trusted);
  assert.equal(hung.canceled, true); assert.equal(hung.reason, 'TASKS_RUNNING');
  assert.equal(relaunched.length, 0, 'tác vụ còn chạy + Hủy: không đổi công ty, không ép thoát');
  assert.equal(deniedDuring.ok, false);
  assert.match(String(deniedDuring.error), /đóng tác vụ|SESSION_DRAINING|không nhận thao tác mới/, 'đang drain: không nhận thao tác mới');
  assert.equal(secondSwitch && secondSwitch.ok, false, 'đổi công ty thứ hai trong lúc drain bị từ chối');
  assert(bothDialogs.includes('Còn tác vụ đang chạy'));
  await running;
  const afterCancel = await handlers['forestry-export-save'](trusted, { payload: 'x' });
  assert.doesNotMatch(String(afterCancel.error), /đóng tác vụ|không nhận thao tác mới/, 'Hủy: phiên trở lại hoạt động');
  // D03/D05: chọn "Chờ thêm" → tác vụ xong → mới đổi công ty.
  enrollDelayMs = 400;
  const running2 = handlers['open-config'](trusted);
  await new Promise((resolve) => setImmediate(resolve));
  let waits = 0;
  messageBoxHook = async (options) => {
    if (options.title === 'Đổi công ty') return { response: 0 };
    waits++; return { response: 0 };                        // Chờ thêm
  };
  relaunched.length = 0;
  assert.deepEqual(await handlers['switch-company'](trusted), { ok: true });
  assert(waits >= 1, 'đã hỏi chờ thêm ít nhất một lần');
  assert.equal(relaunched.length, 1, 'tác vụ xong rồi mới đổi công ty');
  await running2;
  // D08: hai yêu cầu đổi công ty đồng thời — chỉ một được xử lý.
  await start(); refreshTrusted();
  enrollDelayMs = 0;
  let releaseConfirm; const confirmGate = new Promise((resolve) => { releaseConfirm = resolve; });
  messageBoxHook = async () => { await confirmGate; return { response: 1 }; };
  const first = handlers['switch-company'](trusted);
  await new Promise((resolve) => setImmediate(resolve));
  const parallelSwitch = await handlers['switch-company'](trusted);
  assert.equal(parallelSwitch.reason, 'SWITCH_IN_PROGRESS');
  releaseConfirm(); await first;
  messageBoxHook = null; messageBoxResponse = 0;
  // D11: thoát ứng dụng khi còn tác vụ → hoãn và hỏi; không còn tác vụ thì thoát bình thường.
  await start(); refreshTrusted();
  enrollDelayMs = 400;
  const running3 = handlers['open-config'](trusted);
  await new Promise((resolve) => setImmediate(resolve));
  let quitPrevented = 0;
  messageBoxHook = async () => ({ response: 1 });           // Hủy thoát
  appHandlers['before-quit']({ preventDefault() { quitPrevented++; } });
  assert.equal(quitPrevented, 1, 'còn tác vụ: before-quit bị hoãn');
  await running3;
  await new Promise((resolve) => setTimeout(resolve, 20));
  messageBoxHook = null;
  appHandlers['before-quit']({ preventDefault() { quitPrevented++; } });
  assert.equal(quitPrevented, 1, 'hết tác vụ: thoát bình thường');
  enrollDelayMs = 0;
  messageBoxResponse = 0;
  assert.deepEqual(await handlers['switch-company'](trusted), { ok: true }, 'không còn tác vụ: đổi công ty bình thường');

  // D10: mở lại lỗi ⇒ fail closed: không chuyển sang công ty khác, có thông báo, phiên đã đóng.
  await start(); refreshTrusted();
  relaunchFails = true; relaunched.length = 0; showError = '';
  messageBoxResponse = 0;
  await handlers['switch-company'](trusted);
  relaunchFails = false;
  assert.equal(relaunched.length, 0, 'mở lại lỗi: không mở công ty khác');
  assert.match(showError, /RELAUNCH_FAILED/, 'có hướng dẫn đóng và mở lại');
  assert.equal((await handlers['forestry-export-save'](trusted, { payload: 'x' })).ok, false, 'phiên đã đóng (fail closed)');
  await start(); refreshTrusted();
  assert.deepEqual(await handlers['switch-company'](trusted), { ok: true });

  // Phiên hết hiệu lực khi đổi công ty (V3.3 §08): thao tác nhạy cảm bị từ chối cho tới khi app khởi động lại và xác thực.
  const afterSwitch = await handlers['open-config'](trusted);
  assert.equal(afterSwitch.ok, false);
  assert.match(afterSwitch.error, /đăng nhập/);
  await start();

  const before = commands.length;
  assert.equal((await handlers['open-config'](untrusted)).ok, false);
  assert.equal(commands.length, before);
  // Chế độ một người sử dụng: cập nhật giấy phép cần xác thực quản trị bản cài bằng Windows TRƯỚC khi mở bước nhập giấy phép.
  installAuthAsked.length = 0;
  installAuthAnswer = false;
  const refused = await handlers['open-config'](trusted);
  assert.equal(refused.ok, false);
  assert.match(refused.error, /xác thực/);
  assert.equal(commands.length, before + 1, 'bị từ chối: chỉ có lệnh install-auth, không mở bước nhập giấy phép');
  assert.equal(commands[before].command, 'install-auth');
  assert.deepEqual(installAuthAsked, ['license.update']);
  assert.equal((await handlers['backup-folder-choose'](trusted)).ok, false, 'đổi thư mục sao lưu cũng cần xác thực');
  assert.equal((await handlers['backup-folder-read'](trusted, 'x')).ok, false, 'đọc bản sao lưu để khôi phục cũng cần xác thực');
  assert.deepEqual(installAuthAsked, ['license.update', 'config.paths', 'data.restore']);
  installAuthAnswer = true;
  const mark = commands.length;
  assert.deepEqual(await handlers['open-config'](trusted), { ok: true, canceled: true });
  assert.equal(commands[mark].command, 'install-auth');
  assert.equal(commands[mark + 1].command, 'enroll-change');

  // Giấy phép của công ty KHÁC nhập qua menu "Đổi cấu hình công ty…": tạo công ty mới là company.add, cần xác thực Windows riêng;
  // quản trị hồ sơ chỉ qua step-up mật khẩu hồ sơ thì chưa đủ để tạo công ty mới.
  {
    const savedConfig = fs.readFileSync(config, 'utf8');
    fs.writeFileSync(config, JSON.stringify({ TenCty: 'Công ty Cũ', MST: '0400000001' }));
    pending = { ...profile, MST: '0400000099', TenCty: 'Công ty Khác' };
    const denied = tmp + '-Du-lieu-menu-bi-tu-choi';
    newWorkspaceAnswer = denied;
    installAuthDenied.add('company.add'); installAuthAsked.length = 0;
    const result = await handlers['open-config'](trusted);
    installAuthDenied.delete('company.add');
    assert.deepEqual(result, { ok: true, canceled: true });
    assert.deepEqual(installAuthAsked, ['company.add'], 'quản trị hồ sơ chỉ qua step-up mật khẩu hồ sơ vẫn phải xác thực Windows cho company.add');
    assert.equal(fs.existsSync(denied), false, 'bị từ chối company.add: không tạo thư mục dữ liệu');
    assert.equal(JSON.parse(fs.readFileSync(config, 'utf8')).MST, '0400000001', 'cấu hình công ty cũ không đổi');
    newWorkspaceAnswer = null; pending = null;
    fs.writeFileSync(config, savedConfig);
  }

  // TC-60: hai lần gia hạn đồng thời — chỉ một giao dịch được chạy, lần kia bị từ chối rõ ràng, không commit chồng nhau.
  enrollDelayMs = 150;
  commands.length = 0;
  const concurrent = await Promise.all([handlers['open-config'](trusted), handlers['open-config'](trusted)]);
  enrollDelayMs = 0;
  assert.equal(commands.filter((step) => step.command === 'enroll-change').length, 1, 'chỉ một lần mở xác minh');
  assert.deepEqual(concurrent.map((result) => result.ok).sort(), [false, true]);
  assert.match(concurrent.find((result) => result.ok === false).error, /Đang mở xác minh/);
  assert.equal(commands.filter((step) => step.command === 'commit-change').length, 0, 'không có commit nào');
  assert.deepEqual(await handlers['open-config'](trusted), { ok: true, canceled: true }, 'sau đó gia hạn bình thường lại được (cờ chặn đã nhả)');

  pending = { ...profile, PhieuCan: 'http://localhost/private' };
  assert.equal((await handlers['open-config'](trusted)).ok, false);
  assert.equal(JSON.parse(fs.readFileSync(config, 'utf8')).PhieuCan, profile.PhieuCan);

  const savedConfigBefore = fs.readFileSync(config, 'utf8');
  // LC-10: giấy phép thiếu trường bắt buộc (tên, phiếu cân, đề nghị thanh toán) bị main từ chối; cấu hình cũ giữ nguyên.
  for (const [field, pattern] of [['TenCty', /Tên công ty/], ['PhieuCan', /Phiếu cân/], ['DNTT', /Đề nghị thanh toán/]]) {
    pending = { ...profile, [field]: '   ' };
    const rejected = await handlers['open-config'](trusted);
    assert.equal(rejected.ok, false, 'thiếu ' + field + ' phải bị từ chối');
    assert.match(rejected.error, pattern, 'thông báo cho ' + field);
    assert.deepEqual(JSON.parse(fs.readFileSync(config, 'utf8')), JSON.parse(savedConfigBefore), 'thiếu ' + field + ': cấu hình cũ không đổi');
  }

  pending = { ...profile, DiaChi: 'Địa chỉ mới' };
  failCommit = true;
  assert.equal((await handlers['open-config'](trusted)).ok, false);
  assert.equal(JSON.parse(fs.readFileSync(config, 'utf8')).DiaChi, profile.DiaChi);

  pending = { ...profile, DiaChi: 'Địa chỉ đã duyệt' };
  failCommit = false;
  assert.equal((await handlers['open-config'](trusted)).ok, true);
  assert.equal(JSON.parse(fs.readFileSync(config, 'utf8')).DiaChi, 'Địa chỉ đã duyệt');
  assert.equal(loaded.at(-1), report);
  const commit = commands.findLast((step) => step.command === 'commit-change');
  const enrollment = commands.findLast((step) => step.command === 'enroll-change');
  assert.equal(commit.id, enrollment.id);
  // Gia hạn theo giao dịch có journal: lỗi commit → FAILED (giữ giấy phép cũ, không còn file chờ); thành công → CLEANED + audit.
  const journalDir = path.join(tmp, 'HAK', 'BaoCaoNgay', 'system', 'operations');
  const renewalOps = fs.readdirSync(journalDir).filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(fs.readFileSync(path.join(journalDir, name), 'utf8'))).filter((op) => op.type === 'RENEW_LICENSE')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  assert(renewalOps.length >= 3, 'mỗi lần gia hạn đã bắt đầu đều có journal');
  assert.equal(renewalOps.at(-2).phase, 'FAILED', 'commit lỗi: giao dịch kết thúc FAILED');
  assert.match(renewalOps.at(-2).details.note, /^rolled_back/);
  assert.equal(renewalOps.at(-1).phase, 'CLEANED', 'gia hạn thành công: CLEANED');
  assert.deepEqual(renewalOps.filter((op) => !['CLEANED', 'FAILED'].includes(op.phase)), [], 'không còn giao dịch dang dở');
  assert.deepEqual(fs.readdirSync(path.join(tmp, 'HAK', 'BaoCaoNgay')).filter((name) => name.includes('.pending-')), [], 'không còn file chờ mồ côi');
  assert.deepEqual(fs.readdirSync(journalDir).filter((name) => name.endsWith('.d')), [], 'bản chụp được dọn');

  for (const url of ['javascript:alert(1)', 'file:///etc/passwd', 'customapp://payload']) {
    assert.equal(openWindow({ url }).action, 'deny');
  }
  assert.deepEqual(external, []);
  openWindow({ url: 'https://example.org/help' });
  assert.deepEqual(external, ['https://example.org/help']);
  let prevented = 0;
  const event = { preventDefault() { prevented++; } };
  navigation(event, 'https://example.org/foreign');
  navigation(event, 'file:///tmp/untrusted.html');
  navigation(event, trusted.senderFrame.url);
  assert.equal(prevented, 2);
  console.log('PASS: login gate, trusted account settings, managed profiles and rollback.');
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => {
  Module._load = originalLoad;
  // Audit theo hồ sơ ghi qua đường IPC thật: từ chối (phiên đã thu hồi, nguồn lạ) và thao tác nhạy cảm đã được cho phép.
  const auditDir = path.join(tmp, 'audit');
  const auditText = fs.readdirSync(auditDir).map((name) => fs.readFileSync(path.join(auditDir, name), 'utf8')).join('');
  const auditEvents = auditText.trim().split('\n').map((line) => JSON.parse(line));
  assert(auditEvents.some((e) => e.action === 'COMPANY_OPENED'));
  assert(auditEvents.some((e) => e.action === 'COMPANY_UPDATED_BY_LICENSE' && /^[0-9a-f-]{36}$/.test(e.operationId || '')), 'gia hạn được ghi audit kèm mã giao dịch');
  assert(auditEvents.some((e) => e.action === 'SESSION_LOCKED' && e.errorCode === 'LICENSE_INVALID'), 'khóa vì hết hạn được ghi nhận');
  assert(auditEvents.some((e) => e.action === 'SESSION_LOCKED' && e.errorCode === 'CLOCK_ANOMALY'), 'khóa vì đồng hồ được ghi nhận');
  assert(auditEvents.some((e) => e.action === 'SESSION_UNLOCKED'), 'mở lại được ghi nhận');
  assert(auditEvents.some((e) => e.action === 'PERMISSION_DENIED' && e.errorCode === 'UNTRUSTED_SENDER'));
  assert(auditEvents.some((e) => e.action === 'PERMISSION_DENIED' && e.errorCode === 'AUTH_REQUIRED' && e.permission === 'license.update'), 'từ chối sau khi phiên bị thu hồi');
  assert(auditEvents.some((e) => e.action === 'SENSITIVE_OPERATION_AUTHORIZED' && e.permission === 'license.update' && e.result === 'INSTALL_AUTH'));
  assert(auditEvents.some((e) => e.action === 'PERMISSION_DENIED' && e.errorCode === 'INSTALL_AUTH_FAILED' && e.permission === 'config.paths'), 'xác thực Windows bị hủy được ghi nhận');
  assert.equal(/matkhau|password|PHIEU|docs\.google/i.test(auditText), false, 'audit không chứa secret/URL');
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(tmp + '-Du-lieu-moi', { recursive: true, force: true });
});
