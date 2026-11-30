const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const Module = require('node:module');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-managed-report-'));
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
fs.copyFileSync(path.join(__dirname, '..', 'workspaces.js'), path.join(appDir, 'workspaces.js'));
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
let released = 0;
let acceptedIncoming = 0;
let incomingProfile = null;
let incomingFile = '';
const chooserCalls = [];
let newWorkspaceAnswer = null;
const relaunched = [];
const handlers = {};
const switches = {};
const electron = {
  app: {
    isPackaged: true, requestSingleInstanceLock: () => true, getPath: () => tmp,
    whenReady: () => ({ then: (callback) => { ready = callback; } }),
    on() {}, releaseSingleInstanceLock() { released++; }, quit() { quits++; }, relaunch(options) { relaunched.push(options); },
    commandLine: { appendSwitch: (key, value) => { switches[key] = value; } }
  },
  BrowserWindow: Object.assign(function () {
    this.loadFile = (file) => { loaded.push(file); return Promise.resolve(); };
    this.webContents = {
      setWindowOpenHandler(fn) { openWindow = fn; },
      on(name, fn) { if (name === 'will-navigate') navigation = fn; },
      session: { on() {} }
    };
    reportContents = this.webContents;
    this.on = () => {};
  }, { getAllWindows: () => [] }),
  Menu: { setApplicationMenu() {}, buildFromTemplate: () => ({}) },
  dialog: {
    showErrorBox: (_title, message) => { showError = message; },
    showMessageBox: async (...args) => { notices.push(args[args.length - 1]); return { response: 0 }; },
  },
  shell: { openExternal(url) { external.push(url); return Promise.resolve(); } },
  ipcMain: { handle: (name, fn) => { handlers[name] = fn; } }
};
const encode = (company) => Buffer.from(JSON.stringify(company)).toString('base64');
const originalLoad = Module._load;
Module._load = function (name) {
  if (name === 'electron') return electron;
  if (name === 'node:child_process') return {
    execFileSync(_file, [command]) { chooserCalls.push(command); return Buffer.from('default').toString('base64'); },
    execFile(_file, [command, id], _options, callback) {
      commands.push({ command, id });
      switch (command) {
        case 'check': {
          // Giấy phép nằm trong thư mục của không gian được chọn (HAK_WORKSPACE_DIR): mỗi thư mục trả đúng công ty của nó.
          const file = path.join(_options.env.HAK_WORKSPACE_DIR, 'license.haklic');
          const own = fs.existsSync(file) && fs.readFileSync(file, 'utf8') === 'GIAY-PHEP-CHO' ? incomingProfile : active;
          callback(null, { stdout: own ? encode(own) : '' });
          return;
        }
        case 'login':
          if (!allowLogin) {
            callback(Object.assign(new Error('Login canceled'), { code: 1 }));
            return;
          }
          break;
        case 'account-mode':
          callback(null, { stdout: accountMode });
          return;
        case 'configure-account':
          accountMode = id === 'enable' ? 'account' : 'direct';
          callback(null, { stdout: accountMode });
          return;
        case 'new-workspace':
          if (newWorkspaceAnswer === null) callback(Object.assign(new Error('Canceled'), { code: 1 }));
          else callback(null, { stdout: Buffer.from(newWorkspaceAnswer).toString('base64') });
          return;
        case 'check-incoming':
          callback(null, { stdout: encode(incomingProfile) });
          return;
        case 'accept-incoming':
          acceptedIncoming++;
          active = incomingProfile; // giấy phép chờ trở thành giấy phép đang dùng
          fs.rmSync(incomingFile, { force: true });
          callback(null, { stdout: '' });
          return;
        case 'enroll-change':
          if (pending) callback(null, { stdout: encode(pending) });
          else callback(Object.assign(new Error('Canceled'), { code: 1 }));
          return;
        case 'commit-change':
          if (failCommit) {
            callback(new Error('Commit failed'));
            return;
          }
          active = pending;
          break;
        case 'discard-change':
          pending = null;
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
  delete require.cache[require.resolve(main)];
  require(main);
  loaded = [];
  await ready();
}

async function run() {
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
  await start();
  assert.equal(switches.lang, 'vi');
  assert.deepEqual(loaded, [report]);
  assert.equal(handlers['save-config'], undefined);
  assert.equal(handlers['get-config'], undefined);

  // A replacement of the local projections is discarded on reopening.
  fs.writeFileSync(config, JSON.stringify({ TenCty: profile.TenCty, DiaChi: 'Địa chỉ tự sửa' }));
  fs.writeFileSync(report, '<html>Địa chỉ tự sửa</html>');
  fs.writeFileSync(template, html.replace('</body>', '<!--NEW-TEMPLATE--></body>'));
  notices.length = 0;
  await start();
  assert.equal(notices.length, 1, 'thông tin công ty đổi: phải báo người dùng một lần');
  assert.match(notices[0].detail, /Địa chỉ: Địa chỉ tự sửa → /);
  assert.equal(JSON.parse(fs.readFileSync(config, 'utf8')).DiaChi, profile.DiaChi);
  assert(fs.readFileSync(report, 'utf8').includes('NEW-TEMPLATE'));

  // Giấy phép của công ty khác (MST khác): hiện màn "Tạo dữ liệu công ty mới" (trợ giúp C#), không còn hộp thoại tách dữ liệu.
  const registryFile = path.join(tmp, 'HAK', 'BaoCaoNgay', 'workspaces.json');
  const licenseFile = path.join(tmp, 'HAK', 'BaoCaoNgay', 'license.haklic');
  fs.writeFileSync(config, JSON.stringify({ TenCty: 'Công ty Cũ', MST: '0400000001' }));
  fs.mkdirSync(path.join(tmp, 'Local Storage'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'Local Storage', 'du-lieu'), 'cong ty cu');
  fs.writeFileSync(licenseFile, 'GIAY-PHEP-CONG-TY-MOI');

  // a) "Dùng dữ liệu hiện tại": mở bình thường, không di chuyển gì.
  newWorkspaceAnswer = 'KEEP';
  notices.length = 0; commands.length = 0;
  await start();
  assert.deepEqual(loaded, [report]);
  assert.equal(notices.length, 0);
  assert.equal(commands.find((step) => step.command === 'new-workspace').command, 'new-workspace');
  assert.equal(fs.readFileSync(path.join(tmp, 'Local Storage', 'du-lieu'), 'utf8'), 'cong ty cu', 'dữ liệu cũ nằm nguyên chỗ');
  assert.equal(fs.existsSync(path.join(tmp, 'Du-lieu-cu')), false);

  // b) Hủy: không mở app, không đổi gì.
  fs.writeFileSync(config, JSON.stringify({ TenCty: 'Công ty Cũ', MST: '0400000001' }));
  newWorkspaceAnswer = null;
  const quitsBefore = quits;
  await start();
  assert.deepEqual(loaded, []);
  assert.equal(quits, quitsBefore + 1);

  // c) Tạo dữ liệu mới ở thư mục chọn: giấy phép chuyển sang thư mục mới, công ty cũ vẫn trong danh mục, app mở lại vào công ty mới.
  const created = path.join(tmp, 'Du-lieu-moi');
  newWorkspaceAnswer = created;
  relaunched.length = 0;
  await start();
  assert.deepEqual(loaded, [], 'chưa mở báo cáo: app khởi động lại vào công ty mới');
  assert.equal(fs.readFileSync(path.join(created, 'license.haklic'), 'utf8'), 'GIAY-PHEP-CONG-TY-MOI');
  assert.equal(fs.existsSync(licenseFile), false, 'giấy phép công ty mới được gỡ khỏi chỗ của công ty cũ');
  assert.equal(fs.readFileSync(path.join(tmp, 'Local Storage', 'du-lieu'), 'utf8'), 'cong ty cu', 'dữ liệu công ty cũ không bị đụng');
  const registry = JSON.parse(fs.readFileSync(registryFile, 'utf8'));
  assert.equal(registry.items.length, 2);
  assert.deepEqual(registry.items.map((item) => item.name), ['Công ty Cũ', profile.TenCty]);
  assert.equal(registry.lastId, registry.items[1].id);
  assert.equal(relaunched[0].args.at(-1), '--hak-workspace=' + registry.items[1].id);
  fs.rmSync(registryFile); // các bước sau chạy như máy chỉ có một công ty
  fs.rmSync(created, { recursive: true });

  // Bộ cài gặp giấy phép của công ty KHÁC: không ghi đè giấy phép đang dùng, để chờ ở .incoming; mở app lần đầu mới hỏi.
  incomingFile = licenseFile + '.incoming';
  const oldCompany = { TenCty: 'Công ty Thử nghiệm', MST: '0100000001' };
  const otherCompany = { ...profile, TenCty: 'Công ty Khác', MST: '0300000009' };
  const stageIncoming = (company) => {
    incomingProfile = company;
    fs.writeFileSync(config, JSON.stringify(oldCompany));
    fs.writeFileSync(licenseFile, 'GIAY-PHEP-CU');
    fs.writeFileSync(incomingFile, 'GIAY-PHEP-CHO');
    acceptedIncoming = 0; relaunched.length = 0; loaded = [];
  };
  // d1) Khác công ty, chọn thư mục mới: giấy phép cũ NGUYÊN, giấy phép chờ chuyển sang thư mục mới.
  stageIncoming(otherCompany);
  const madeDir = path.join(tmp, 'Cong-ty-khac');
  newWorkspaceAnswer = madeDir;
  await start();
  assert.deepEqual(loaded, []);
  assert.equal(fs.readFileSync(licenseFile, 'utf8'), 'GIAY-PHEP-CU', 'giấy phép của công ty hiện tại không bị ghi đè');
  assert.equal(fs.existsSync(path.join(madeDir, 'license.haklic')), true, 'lỗi: ' + showError);
  assert.equal(fs.readFileSync(path.join(madeDir, 'license.haklic'), 'utf8'), 'GIAY-PHEP-CHO');
  assert.equal(fs.existsSync(incomingFile), false);
  assert.equal(acceptedIncoming, 0);
  assert.equal(JSON.parse(fs.readFileSync(config, 'utf8')).TenCty, oldCompany.TenCty, 'thông tin công ty cũ không bị đổi');
  assert.equal(relaunched.length, 1);
  fs.rmSync(registryFile, { force: true }); fs.rmSync(madeDir, { recursive: true, force: true });
  // d2) Khác công ty, chọn "Dùng dữ liệu hiện tại": mới nhận giấy phép chờ (người dùng đã chủ động chọn).
  stageIncoming(otherCompany);
  newWorkspaceAnswer = 'KEEP';
  await start();
  assert.equal(acceptedIncoming, 1);
  assert.deepEqual(loaded, [report]);
  // d3) Khác công ty, hủy: giấy phép chờ còn đó, giấy phép cũ nguyên, không mở app.
  stageIncoming(otherCompany);
  newWorkspaceAnswer = null;
  await start();
  assert.deepEqual(loaded, []);
  assert.equal(acceptedIncoming, 0);
  assert.equal(fs.existsSync(incomingFile), true, 'còn chờ, lần mở sau hỏi lại');
  assert.equal(fs.readFileSync(licenseFile, 'utf8'), 'GIAY-PHEP-CU');
  // d4) Cùng công ty: nhận như thường, không hỏi.
  stageIncoming({ ...profile, TenCty: oldCompany.TenCty, MST: oldCompany.MST });
  newWorkspaceAnswer = null;
  commands.length = 0;
  await start();
  assert.equal(acceptedIncoming, 1);
  assert(!commands.some((step) => step.command === 'new-workspace'));
  fs.rmSync(incomingFile, { force: true });
  active = profile;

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

  const trusted = { sender: reportContents, senderFrame: { url: pathToFileURL(report).href } };
  const untrusted = { senderFrame: { url: 'https://untrusted.example/' } };
  assert.equal((await handlers['account-mode'](untrusted)).ok, false);
  assert.equal((await handlers['configure-account'](trusted, 'unexpected')).ok, false);
  assert.deepEqual(await handlers['account-mode'](trusted), { ok: true, mode: 'direct' });
  assert.deepEqual(await handlers['configure-account'](trusted, 'enable'), { ok: true, mode: 'account' });
  assert.deepEqual(await handlers['configure-account'](trusted, 'disable'), { ok: true, mode: 'direct' });

  // Đổi công ty ngay trong app: chỉ từ báo cáo tin cậy; xác nhận rồi mở lại ở màn chọn công ty (không kèm mã công ty).
  assert.equal((await handlers['switch-company'](untrusted)).ok, false);
  relaunched.length = 0;
  assert.deepEqual(await handlers['switch-company'](trusted), { ok: true });
  assert.equal(relaunched.length, 1);
  assert(!relaunched[0].args.some((arg) => arg.startsWith('--hak-workspace=')), 'mở lại không chỉ định công ty');
  assert(relaunched[0].args.includes('--hak-choose-workspace'), 'đổi công ty chủ động luôn hiện màn chọn, kể cả khi mới có một công ty');
  assert(released >= 1, 'nhả khóa một cửa sổ trước khi mở lại');

  const before = commands.length;
  assert.equal((await handlers['open-config'](untrusted)).ok, false);
  assert.equal(commands.length, before);
  assert.deepEqual(await handlers['open-config'](trusted), { ok: true, canceled: true });
  assert.equal(commands[before].command, 'enroll-change');

  pending = { ...profile, PhieuCan: 'http://localhost/private' };
  assert.equal((await handlers['open-config'](trusted)).ok, false);
  assert.equal(JSON.parse(fs.readFileSync(config, 'utf8')).PhieuCan, profile.PhieuCan);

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
  // Đổi công ty chủ động khi máy mới có MỘT công ty: vẫn hiện màn chọn (mở lại với cờ), chọn xong thì vào công ty đó.
  chooserCalls.length = 0;
  await start();
  assert.deepEqual(chooserCalls, [], 'mở bình thường với một công ty: vào thẳng, không hỏi');
  process.argv.push('--hak-choose-workspace');
  try {
    await start();
  } finally { process.argv.pop(); }
  assert.deepEqual(chooserCalls, ['choose-workspace'], 'đổi công ty: hiện màn chọn dù chỉ có một công ty');
  assert.deepEqual(loaded, [report], 'chọn công ty xong thì mở báo cáo của công ty đó');
  console.log('PASS: login gate, trusted account settings, managed profiles and rollback.');
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => {
  Module._load = originalLoad;
  fs.rmSync(tmp, { recursive: true, force: true });
});
