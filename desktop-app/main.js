// The report is generated from the company profile accepted by the HAK verifier.
const { app, BrowserWindow, Menu, shell, ipcMain, dialog } = require('electron');
// [CHUẨN HAK — 2026-10-29] Ô chọn ngày (Từ ngày/Đến ngày) hiển thị dd/mm/yyyy như chuẩn HAK, bất kể
// Windows đang để ngôn ngữ gì — ô <input type="date"> theo ngôn ngữ của Chromium. Chỉ đổi hiển thị;
// giá trị bên trong vẫn là yyyy-mm-dd như trước.
app.commandLine.appendSwitch('lang', 'vi');
const path = require('path');
const fs = require('fs');
const { validateUrl } = require('./app/source-validator.js');
const { assess, describe, splitOldData } = require('./company-change');

let mainWindow = null;
let authorizedProfile = null;

/** Chỉ cho phép mở liên kết web thông thường, tránh file:, javascript:, custom protocols. */
function openSafeExternalUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
    if (!url.hostname || url.username || url.password) return false;
    Promise.resolve(shell.openExternal(url.toString())).catch(() => {});
    return true;
  } catch (e) { return false; }
}

/** Check the report URL before allowing its configuration action. */
function isTrustedAppUrl(value) {
  try {
    if (typeof value !== 'string' || !value.startsWith('file:')) return false;
    const { fileURLToPath } = require('url');
    const p = path.normalize(fileURLToPath(value));
    return p === path.normalize(REPORT_HTML);
  } catch (e) { return false; }
}

const TEMPLATE_HTML = path.join(__dirname, 'app', 'index.html');
const CONFIG_JSON = path.join(app.getPath('userData'), 'company-config.json');
const REPORT_HTML = path.join(app.getPath('userData'), 'report.html');

// Khối JSON giữ nguyên qua các phiên bản bundler; không sửa trực tiếp mã JavaScript đã minify.
const COMPANY_TEMPLATE = '<script id="hak-company-config" type="application/json">{}</script>';

function buildReportHtml(cfg, dest = REPORT_HTML) {
  const html = fs.readFileSync(TEMPLATE_HTML, 'utf8');
  if (!html.includes(COMPANY_TEMPLATE)) throw new Error('Không tìm thấy khối cấu hình công ty trong file mẫu.');
  const json = JSON.stringify(cfg).replace(/</g, '\\u003c');
  fs.writeFileSync(dest, html.replace(COMPANY_TEMPLATE, () => COMPANY_TEMPLATE.replace('{}', () => json)), 'utf8');
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    title: 'Báo cáo ngày',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'preload.js')
    },
    autoHideMenuBar: true
  });

  mainWindow.loadFile(app.isPackaged ? REPORT_HTML : TEMPLATE_HTML);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openSafeExternalUrl(url);
    return { action: 'deny' };
  });
  // Không cho điều hướng cửa sổ chính tới website bên ngoài rồi dùng preload của app.
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isTrustedAppUrl(url) && (app.isPackaged || url !== require('url').pathToFileURL(TEMPLATE_HTML).href)) event.preventDefault();
  });

  // [Tinh chỉnh #1] Hộp thoại "Lưu file" khi xuất Excel/PDF/sao lưu JSON — thay vì âm thầm lưu
  // vào Downloads.
  mainWindow.webContents.session.on('will-download', (event, item) => {
    item.setSaveDialogOptions({ defaultPath: item.getFilename(), title: 'Lưu file báo cáo' });
  });

  mainWindow.on('closed', () => { mainWindow = null; });
}

ipcMain.handle('open-config', (event) => {
  if (!app.isPackaged || !event?.senderFrame || !isTrustedAppUrl(event.senderFrame.url)) {
    return { ok: false, error: 'Nguồn yêu cầu không được phép.' };
  }
  return importCompanyFile();
});

const { createForestryExport } = require('./forestry-export');
const forestryExport = createForestryExport({ dialog, getWindow: () => mainWindow, userDataDir: app.getPath('userData') });
function trustedSender(event) {
  return app.isPackaged && !!event?.senderFrame && isTrustedAppUrl(event.senderFrame.url);
}
ipcMain.handle('forestry-export-choose', (event) => trustedSender(event)
  ? forestryExport.choose() : { ok: false, error: 'Nguồn yêu cầu không được phép.' });
ipcMain.handle('forestry-export-folder', (event) => trustedSender(event) ? forestryExport.folder() : '');
ipcMain.handle('forestry-export-save', (event, payload) => trustedSender(event)
  ? forestryExport.save(payload) : { ok: false, error: 'Nguồn yêu cầu không được phép.' });
const { createBackupFolder } = require('./backup-folder');
const backupFolder = createBackupFolder({ dialog, getWindow: () => mainWindow, userDataDir: app.getPath('userData') });
const denied = { ok: false, error: 'Nguồn yêu cầu không được phép.' };
ipcMain.handle('backup-folder-choose', (event) => trustedSender(event) ? backupFolder.choose() : denied);
ipcMain.handle('backup-folder-get', (event) => trustedSender(event) ? backupFolder.folder() : '');
ipcMain.handle('backup-folder-save', (event, payload) => trustedSender(event) ? backupFolder.save(payload) : denied);
ipcMain.handle('backup-folder-read', (event, name) => trustedSender(event) ? backupFolder.read(name) : denied);

let configuringAccount = false;
async function accountAction(event, action) {
  if (!app.isPackaged || !mainWindow || event?.sender !== mainWindow.webContents ||
      !event.senderFrame || !isTrustedAppUrl(event.senderFrame.url)) {
    return { ok: false, error: 'Nguồn yêu cầu không được phép.' };
  }
  if (configuringAccount) return { ok: false, error: 'Đang mở cài đặt tài khoản.' };
  configuringAccount = true;
  try {
    const { stdout } = await (action
      ? runLicense('configure-account', [action])
      : runLicense('account-mode'));
    const mode = stdout.trim();
    if (mode !== 'account' && mode !== 'direct') throw new Error('Không đọc được chế độ tài khoản.');
    return { ok: true, mode };
  } catch (error) {
    if (action && error.code === 1 && !error.stderr?.trim()) return { ok: true, canceled: true };
    return { ok: false, error: error.stderr?.trim() || error.message };
  } finally {
    configuringAccount = false;
  }
}
ipcMain.handle('account-mode', (event) => accountAction(event));
ipcMain.handle('configure-account', (event, action) => {
  if (action !== 'enable' && action !== 'disable') return { ok: false, error: 'Lựa chọn không hợp lệ.' };
  return accountAction(event, action);
});

function validateCompanyConfig(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, error: 'Cấu hình gửi lên không hợp lệ.' };
  const cfg = {
    TenCty: String(data.TenCty || '').trim(),
    MaHS: String(data.MaHS || '').trim(),
    NhaMay: String(data.NhaMay || '').trim(),
    PhieuCan: String(data.PhieuCan || '').trim(),
    DNTT: String(data.DNTT || '').trim(),
    HDNCC: String(data.HDNCC || '').trim(),
    Hosokeo: String(data.Hosokeo || '').trim(),
    XuatHang: String(data.XuatHang || data.XUATHANG || '').trim(),
    MST: String(data.MST || '').trim(),
    SDT: String(data.SDT || '').trim(),
    DiaChi: String(data.DiaChi || '').trim(),
    DiaChiThuMua: String(data.DiaChiThuMua || '').trim()
  };
  if (!cfg.TenCty) return { ok: false, error: 'Cần nhập Tên công ty.' };
  if (!cfg.PhieuCan) return { ok: false, error: 'Cần nhập link Google Sheet "Phiếu cân" (bắt buộc).' };
  if (!cfg.DNTT) return { ok: false, error: 'Cần nhập link Google Sheet "Đề nghị thanh toán" (bắt buộc).' };
  // Kiểm tra lần nữa tại main process: không tin tưởng dữ liệu renderer gửi qua IPC.
  for (const key of ['PhieuCan', 'DNTT', 'HDNCC', 'Hosokeo']) {
    if (!cfg[key]) continue; // Các nguồn tùy chọn được phép để trống.
    const error = validateUrl(cfg[key]);
    if (error) return { ok: false, error: key + ': ' + error };
  }
  if (cfg.XuatHang) {
    const error = validateUrl(cfg.XuatHang, true);
    if (error) return { ok: false, error: 'XuatHang: ' + error };
  }

  return { ok: true, config: cfg };
}

function persistCompanyConfig(cfg) {
  // Dựng 2 file mới trước khi thay bất kỳ cấu hình đang chạy nào.
  // Nếu bước ghi/đổi tên thất bại, trả lại nguyên trạng từ snapshot.
  const tempReport = REPORT_HTML + '.pending';
  const tempConfig = CONFIG_JSON + '.pending';
  let previousReport = null, previousConfig = null;
  let reportReplaced = false, configReplaced = false;
  try {
    previousReport = fs.existsSync(REPORT_HTML) ? fs.readFileSync(REPORT_HTML) : null;
    previousConfig = fs.existsSync(CONFIG_JSON) ? fs.readFileSync(CONFIG_JSON) : null;
    buildReportHtml(cfg, tempReport);
    fs.writeFileSync(tempConfig, JSON.stringify(cfg, null, 2), 'utf8');
    fs.renameSync(tempReport, REPORT_HTML);
    reportReplaced = true;
    fs.renameSync(tempConfig, CONFIG_JSON);
    configReplaced = true;
  } catch (e) {
    let rollbackFailed = false;
    try {
      if (reportReplaced) {
        if (previousReport) fs.writeFileSync(REPORT_HTML, previousReport);
        else fs.rmSync(REPORT_HTML, { force: true });
      }
      if (configReplaced) {
        if (previousConfig) fs.writeFileSync(CONFIG_JSON, previousConfig);
        else fs.rmSync(CONFIG_JSON, { force: true });
      }
    } catch (rollbackError) { rollbackFailed = true; }
    for (const tmp of [tempReport, tempConfig]) {
      try { fs.rmSync(tmp, { force: true }); } catch (cleanupError) { /* không che lỗi chính */ }
    }
    return { ok: false, error: e.message +
      (rollbackFailed ? ' — CẢNH BÁO: không thể hoàn nguyên đầy đủ, cần kiểm tra bộ nhớ.' : ' — cấu hình cũ đã được giữ lại.') };
  }

  return { ok: true };
}

function buildMenu() {
  const template = [
    {
      label: 'Báo cáo ngày',
      submenu: [
        { label: 'In...', accelerator: 'CmdOrCtrl+P', click: () => mainWindow && mainWindow.webContents.print({ silent: false }) },
        { label: 'Tải lại', accelerator: 'CmdOrCtrl+R', click: () => mainWindow && mainWindow.reload() },
        { type: 'separator' },
        ...(!app.isPackaged ? [{ label: 'Công cụ hỗ trợ (DevTools)', accelerator: 'CmdOrCtrl+Shift+I', click: () => mainWindow && mainWindow.webContents.toggleDevTools() }] : []),
        ...(app.isPackaged ? [{ label: 'Đổi cấu hình công ty…', click: importCompanyFile }] : []),
        { role: 'quit', label: 'Thoát' }
      ]
    },
    {
      label: 'Chỉnh sửa',
      submenu: [
        { role: 'undo', label: 'Hoàn tác' }, { role: 'redo', label: 'Làm lại' }, { type: 'separator' },
        { role: 'cut', label: 'Cắt' }, { role: 'copy', label: 'Sao chép' }, { role: 'paste', label: 'Dán' },
        { role: 'selectAll', label: 'Chọn tất cả' }
      ]
    },
    {
      label: 'Xem',
      submenu: [
        { role: 'zoomIn', label: 'Phóng to' }, { role: 'zoomOut', label: 'Thu nhỏ' }, { role: 'resetZoom', label: 'Cỡ chữ mặc định' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Toàn màn hình' }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

const { execFile } = require('node:child_process');
const { createHash, randomBytes } = require('node:crypto');
const { promisify } = require('node:util');
const execLicense = promisify(execFile);

function runLicense(command, args = []) {
  const reference = path.join(__dirname, 'app', 'license-verifier.json');
  const helper = path.join(process.resourcesPath, 'HAK-License-runtime.exe');
  const { sha256, cryptoSha256 } = JSON.parse(fs.readFileSync(reference, 'utf8'));
  const cryptoLibrary = path.join(process.resourcesPath, 'BouncyCastle.Cryptography.dll');
  for (const [file, digest] of [[helper, sha256], [cryptoLibrary, cryptoSha256]]) {
    if (createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== digest) {
      throw new Error('Công cụ xác minh giấy phép không khớp với bản đóng gói.');
    }
  }
  // Node's windowsHide also starts the child's first window hidden (SW_HIDE), so the
  // interactive WinForms dialogs must not use it or they wait invisibly for input.
  const interactive = /^(enroll|login$|configure-account$)/.test(command);
  return execLicense(helper, [command, ...args], { windowsHide: !interactive, timeout: interactive ? 0 : 45000 });
}

function readVerifiedProfile(stdout) {
  if (!stdout.trim()) throw new Error('Cần file cấu hình công ty do HAK cấp.');
  const result = validateCompanyConfig(JSON.parse(Buffer.from(stdout.trim(), 'base64').toString('utf8')));
  if (!result.ok) throw new Error(result.error);
  return { ...result.config, _hakCompanyProfile: true };
}

function applyProfile(config) {
  const saved = persistCompanyConfig(config);
  if (!saved.ok) throw new Error(saved.error);
}

const PENDING_SPLIT = path.join(app.getPath('userData'), 'pending-split.json');

let pendingNotice = null;
function showNotice(options) {
  if (!mainWindow) { pendingNotice = options; return; } // mở app: chờ cửa sổ
  Promise.resolve(dialog.showMessageBox(options)).catch(() => {}); // không gắn vào cửa sổ chính: không khóa thao tác
}

/** null = chưa có file (cài lần đầu); { _unreadable: true } = có file nhưng hỏng/không đọc được. */
function readSavedConfig() {
  let text;
  try { text = fs.readFileSync(CONFIG_JSON, 'utf8'); } catch (error) { return error.code === 'ENOENT' ? null : { _unreadable: true }; }
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : { _unreadable: true };
  } catch { return { _unreadable: true }; }
}

/** So giấy phép với thông tin công ty cũ trên máy. Trả về { proceed, splitAfter, oldConfig } — proceed=false là người dùng hủy. */
async function confirmCompanyChange(profile, canSplitNow) {
  let oldConfig = readSavedConfig();
  if (oldConfig && oldConfig._unreadable) {
    showNotice({ type: 'warning', title: 'Không đọc được thông tin công ty cũ', message: 'Không đọc được thông tin công ty cũ',
      detail: 'File thông tin công ty đã lưu trên máy bị hỏng nên không so sánh được với giấy phép. Ứng dụng sẽ ghi lại từ giấy phép hiện tại. Dữ liệu bạn đã nhập không bị đổi.', buttons: ['Đã hiểu'], noLink: true });
    oldConfig = null;
  }
  const result = assess(oldConfig, profile);
  const info = describe(result);
  if (!info) return { proceed: true };
  if (result.kind !== 'mst-changed') {
    // Chỉ để biết, không cần quyết định: không chặn việc mở app (hiện sau khi cửa sổ mở).
    showNotice({ type: 'info', title: info.title, message: info.title, detail: info.message, buttons: ['Đã hiểu'], noLink: true });
    return { proceed: true };
  }
  const choice = await dialog.showMessageBox(mainWindow || undefined, {
    type: 'warning', title: info.title, message: info.title, detail: info.message, noLink: true,
    buttons: ['Tách dữ liệu cũ và tiếp tục', 'Giữ dữ liệu cũ và tiếp tục', 'Hủy (lần mở sau sẽ hỏi lại)'], defaultId: 1, cancelId: 2, // mặc định là nút an toàn: Enter nhầm không tách dữ liệu
  });
  if (choice.response === 2) return { proceed: false };
  if (choice.response === 1) return { proceed: true };
  if (!canSplitNow) return { proceed: true, splitAfter: true, oldConfig }; // cửa sổ đang mở: tách ở lần khởi động lại
  const split = splitOldData(app.getPath('userData'), { mst: result.oldMst, config: oldConfig });
  if (!split.ok) {
    dialog.showErrorBox('Không tách được dữ liệu cũ', split.error);
    return { proceed: false };
  }
  return { proceed: true };
}

/** Việc tách đã hẹn từ lần đổi cấu hình trước: làm ngay khi khởi động, trước khi mở cửa sổ. */
function runPendingSplit() {
  try {
    let pending;
    try { pending = JSON.parse(fs.readFileSync(PENDING_SPLIT, 'utf8')); } catch (error) {
      if (error.code !== 'ENOENT') fs.rmSync(PENDING_SPLIT, { force: true }); // lời hẹn hỏng: bỏ, không để lặp mãi
      return;
    }
    const split = splitOldData(app.getPath('userData'), {
      mst: String(pending.mst || ''), config: pending.oldConfig || null, folder: typeof pending.folder === 'string' ? pending.folder : '',
    });
    if (split.ok) { fs.rmSync(PENDING_SPLIT, { force: true }); return; }
    // Lỗi giữa chừng (ví dụ file đang bị khóa): nhớ thư mục đang dở để lần sau tách tiếp vào đúng chỗ đó.
    if (split.folder) fs.writeFileSync(PENDING_SPLIT, JSON.stringify({ ...pending, folder: split.folder }), 'utf8');
    dialog.showErrorBox('Không tách được dữ liệu cũ', split.error + (split.moved.length
      ? '\nĐã chuyển một phần dữ liệu cũ sang "' + split.folder + '"; lần mở sau ứng dụng sẽ tách tiếp.'
      : '\nDữ liệu cũ vẫn còn nguyên và đang được dùng.'));
  } catch (error) {
    try { dialog.showErrorBox('Không tách được dữ liệu cũ', error.message); } catch { /* không để lỗi này chặn mở app */ }
  }
}

let importingCompanyFile = false;
async function importCompanyFile() {
  if (importingCompanyFile || !mainWindow) return { ok: false, error: 'Đang mở xác minh của HAK.' };
  importingCompanyFile = true;
  const session = randomBytes(16).toString('hex');
  let wrotePending = false;
  try {
    let pending;
    try {
      pending = await runLicense('enroll-change', [session]);
    } catch (error) {
      if (error.code === 1) return { ok: true, canceled: true };
      throw error;
    }
    const next = readVerifiedProfile(pending.stdout);
    const decision = await confirmCompanyChange(next, false);
    if (!decision.proceed) return { ok: true, canceled: true };
    // Ghi lời hẹn tách TRƯỚC khi đổi cấu hình (lỗi ghi thì chưa đổi gì); mọi lỗi sau đó phải xóa lời hẹn.
    if (decision.splitAfter) { wrotePending = true; fs.writeFileSync(PENDING_SPLIT, JSON.stringify({ mst: assess(decision.oldConfig, next).oldMst, oldConfig: decision.oldConfig }), 'utf8'); }
    applyProfile(next);
    try {
      await runLicense('commit-change', [session]);
    } catch (error) {
      try { applyProfile(authorizedProfile); }
      catch { mainWindow?.close(); }
      throw error;
    }
    authorizedProfile = next;
    wrotePending = false; // đổi thành công: lời hẹn có hiệu lực ở lần khởi động tới
    if (decision.splitAfter) {
      dialog.showMessageBoxSync(mainWindow, { type: 'info', message: 'Đã đổi cấu hình công ty.', detail: 'Ứng dụng sẽ khởi động lại để tách dữ liệu cũ sang thư mục riêng.', buttons: ['Khởi động lại'] });
      app.relaunch();
      app.quit();
      return { ok: true };
    }
    await mainWindow?.loadFile(REPORT_HTML);
    return { ok: true };
  } catch (error) {
    if (wrotePending) { try { fs.rmSync(PENDING_SPLIT, { force: true }); } catch { /* bỏ qua */ } } // cấu hình không đổi thì không được tách
    const message = error.stderr?.trim() || error.message;
    dialog.showErrorBox('Không đổi được cấu hình công ty', message);
    return { ok: false, error: message };
  } finally {
    importingCompanyFile = false; // đặt trước: lỗi ở bước dọn dẹp không được làm kẹt menu
    try { await runLicense('discard-change', [session]); } catch { /* runLicense có thể ném đồng bộ */ }
  }
}

async function authorizeInstalledApp() {
  let verified;
  const checkOnly = process.argv.includes('--hak-check-license');
  try {
    verified = await runLicense('check');
  } catch (error) {
    if (checkOnly) {
      console.error(error.stderr?.trim() || error.message);
      app.exit(31);
      return false;
    }
    try {
      await runLicense('enroll');
      verified = await runLicense('check');
    } catch (failure) {
      if (failure.code !== 1) {
        dialog.showErrorBox('Không mở được màn hình kích hoạt HAK', failure.stderr?.trim() || failure.message);
      }
      return false;
    }
  }
  try {
    const profile = readVerifiedProfile(verified.stdout);
    if (checkOnly) {
      app.exit(0);
      return false;
    }
    try {
      await runLicense('login');
    } catch (error) {
      if (error.code !== 1 || error.stderr?.trim())
        dialog.showErrorBox('Không thể đăng nhập', error.stderr?.trim() || error.message);
      return false;
    }
    const decision = await confirmCompanyChange(profile, true);
    if (!decision.proceed) return false;
    applyProfile(profile);
    authorizedProfile = profile;
    return true;
  } catch (error) {
    if (checkOnly) {
      app.exit(31);
    } else {
      dialog.showErrorBox('Không lưu được cấu hình công ty', error.message);
    }
    return false;
  }
}

async function startApp() {
  if (app.isPackaged && !process.argv.includes('--hak-check-license')) runPendingSplit(); // tự bắt mọi lỗi
  const authorized = app.isPackaged ? await authorizeInstalledApp() : true;
  if (!authorized) {
    app.quit();
    return;
  }
  buildMenu();
  createWindow();
  if (pendingNotice) { const notice = pendingNotice; pendingNotice = null; showNotice(notice); }
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}
if (app.isPackaged && !process.argv.includes('--hak-check-license') && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.whenReady().then(startApp);
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('web-contents-created', (_event, contents) => {
  contents.setWindowOpenHandler(({ url }) => { openSafeExternalUrl(url); return { action: 'deny' }; });
});
