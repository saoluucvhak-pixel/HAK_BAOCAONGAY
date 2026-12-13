// The report is generated from the company profile accepted by the HAK verifier.
const { app, BrowserWindow, Menu, shell, ipcMain, dialog, safeStorage } = require('electron');
// [CHUẨN HAK — 2026-10-29] Ô chọn ngày (Từ ngày/Đến ngày) hiển thị dd/mm/yyyy như chuẩn HAK, bất kể
// Windows đang để ngôn ngữ gì — ô <input type="date"> theo ngôn ngữ của Chromium. Chỉ đổi hiển thị;
// giá trị bên trong vẫn là yyyy-mm-dd như trước.
app.commandLine.appendSwitch('lang', 'vi');
const path = require('path');
const fs = require('fs');
const { validateUrl } = require('./app/source-validator.js');
const { evaluateSessionCheck } = require('./session-check');
const { assess, describe, splitOldData, assessLegacyBinding } = require('./company-change');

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
    const p = path.normalize(fileURLToPath(value)), expected = path.normalize(REPORT_HTML);
    // Windows: đường dẫn không phân biệt hoa/thường (Chromium viết hoa ký tự ổ đĩa, người dùng có thể gõ "d:\...").
    return process.platform === 'win32' ? p.toLowerCase() === expected.toLowerCase() : p === expected;
  } catch (e) { return false; }
}

// ---- Không gian dữ liệu theo công ty: phải chọn xong TRƯỚC khi tính mọi đường dẫn trong userData. ----
const { createWorkspaces } = require('./workspaces');
const { createTaskRegistry, decideSwitch } = require('./task-registry');
// Dấu "đang ghi dữ liệu" cho bộ cài (TC-64): có tác vụ đang chạy thì ghi system/app-busy.json {pid}; hết tác vụ/thoát thì xóa. Bộ cài (install-guard) từ chối chạy khi tiến trình trong dấu còn sống.
function setBusyMarker(busy) {
  const file = path.join(workspaceRoot, 'system', 'app-busy.json');
  try {
    if (busy) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      // Ghi tệp tạm rồi đổi tên: bộ cài không bao giờ đọc phải nửa tệp.
      const temp = file + '.' + process.pid + '.tmp';
      fs.writeFileSync(temp, JSON.stringify({ pid: process.pid, startMs: Math.round(Date.now() - process.uptime() * 1000), since: new Date().toISOString() }));
      fs.renameSync(temp, file);
    } else {
      // Chỉ xóa dấu của CHÍNH tiến trình này: phiên thứ hai mở trùng (thoát ngay) hay phiên công ty khác không được xóa dấu của phiên đang ghi.
      let owner = null;
      try { owner = JSON.parse(fs.readFileSync(file, 'utf8')).pid; } catch { return; }
      if (owner !== process.pid) return;
      fs.rmSync(file, { force: true });
    }
  } catch { /* không ghi được dấu: không ảnh hưởng tác vụ (bộ cài vẫn kiểm journal và khóa) */ }
}
const tasks = createTaskRegistry({ onBusyChange: setBusyMarker });
let rendererFormDirty = false;
let rendererDirtyBoxes = '';
const checkLicenseOnly = process.argv.includes('--hak-check-license');
const workspaceRoot = path.join(process.env.LOCALAPPDATA || app.getPath('appData'), 'HAK', 'BaoCaoNgay');
// Hàng rào Setup↔APP (TC-64): khi Setup đang cập nhật (system/setup.lock do Setup giữ, tiến trình còn sống đúng thời điểm khởi chạy) APP không mở và không ghi gì; đang chạy thì đóng bình thường
// (drain) khi lock xuất hiện. Setup bị dừng cưỡng chế hoặc pid đổi chủ ⇒ lock hết hiệu lực.
const setupFenceLive = () => require('./setup-fence').isLive(workspaceRoot);
if (app.isPackaged && !process.argv.includes('--hak-check-license') && setupFenceLive()) {
  app.whenReady().then(() => {
    dialog.showMessageBox({ type: 'info', title: 'Đang cập nhật', message: 'Bộ cài đang cập nhật Báo cáo ngày.', detail: 'Hãy đợi bộ cài xong rồi mở lại ứng dụng. Dữ liệu không bị thay đổi.', buttons: ['Đã hiểu'], noLink: true }).finally(() => app.exit(34));
    setTimeout(() => app.exit(34), 6000);   // không chặn vô hạn (kể cả khi chạy tự động không có người bấm)
  });
  return;   // không nạp phần còn lại: không đọc/ghi dữ liệu khi Setup đang cập nhật
}

const workspaces = createWorkspaces({
  rootDir: workspaceRoot, defaultDataDir: app.getPath('userData'), documentsDir: app.getPath('documents'),
});
const WORKSPACE_ARG = '--hak-workspace=';
const NEW_WORKSPACE_ARG = '--hak-new-workspace';
let startWithNewWorkspace = false;
let launcherAction = '';   // 'RENEW:<id>' | 'REMOVE:<id>' | 'REREGISTER:<id>' | 'REMOVED' do màn chọn công ty chọn; thực hiện trong startApp

/** Kiểm tra trình trợ giúp đúng bản đóng gói (băm SHA-256) rồi trả đường dẫn. Khai báo hàm để dùng được trước các hằng bên dưới. */
function verifiedHelper() {
  const { createHash } = require('node:crypto');
  const reference = path.join(__dirname, 'app', 'license-verifier.json');
  const helper = path.join(process.resourcesPath, 'HAK-License-runtime.exe');
  const { sha256, cryptoSha256 } = JSON.parse(fs.readFileSync(reference, 'utf8'));
  const cryptoLibrary = path.join(process.resourcesPath, 'BouncyCastle.Cryptography.dll');
  for (const [file, digest] of [[helper, sha256], [cryptoLibrary, cryptoSha256]]) {
    if (createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== digest) {
      throw new Error('Công cụ xác minh giấy phép không khớp với bản đóng gói.');
    }
  }
  return helper;
}
const workspaceEnv = (workspace) => ({ ...process.env, HAK_WORKSPACE_DIR: workspace.licenseDir, HAK_COMPANY_ID: workspace.id, ...(workspace.databaseId ? { HAK_DATABASE_ID: workspace.databaseId } : {}) });
const b64Text = (stdout) => Buffer.from(String(stdout).trim(), 'base64').toString('utf8');

function hostWorkspace(items, lastId) {
  return items.find((item) => item.id === lastId && !item.missing) || items.find((item) => !item.missing) || items[0];
}

/** Chọn không gian dữ liệu của lần mở này. null = người dùng thoát. */
function pickWorkspaceSync() {
  // PREFLIGHT (V3.3 §06/§11): phục hồi giao dịch dở dang TRƯỚC khi đọc danh mục. Không phục hồi được → dừng, giữ nguyên dữ liệu.
  const recovery = workspaces.recover();
  if (!recovery.ok) {
    dialog.showErrorBox('Cần phục hồi giao dịch dở dang', recovery.safeMessage + '\n\nMã lỗi: ' + recovery.code +
      '\nDữ liệu công ty không bị thay đổi. Hãy liên hệ HAK để khôi phục, không xóa thư mục system/operations.');
    return null;
  }
  const { items, lastId, error } = workspaces.list();
  if (error) {
    // Danh mục công ty hỏng/không đọc được: KHÔNG mở không gian mặc định (tránh tạo dữ liệu trắng hoặc lẫn công ty).
    dialog.showErrorBox('Không mở được danh mục công ty', error.safeMessage + '\n\nMã lỗi: ' + error.code +
      '\nDữ liệu công ty không bị thay đổi. Hãy liên hệ HAK để khôi phục, không xóa file companies.json.');
    return null;
  }
  if (process.argv.includes(NEW_WORKSPACE_ARG)) { startWithNewWorkspace = true; return hostWorkspace(items, lastId); }
  const wanted = (process.argv.find((arg) => arg.startsWith(WORKSPACE_ARG)) || '').slice(WORKSPACE_ARG.length);
  const requested = wanted && items.find((item) => item.id === wanted && !item.missing);
  if (requested) return requested;
  // Tham số tường minh `--hak-workspace=last` (lối tắt/kiểm thử tự động): mở công ty dùng gần nhất, không hỏi. Mặc định (không tham số) luôn hiện màn chọn công ty.
  if (wanted === 'last') { const last = hostWorkspace(items, lastId); if (last && !last.missing) return last; }
  const host = hostWorkspace(items, lastId);
  // Chưa có hồ sơ nào (cài mới, chưa có dữ liệu): mở thẳng không gian mặc định. Đã có hồ sơ: LUÔN hiện màn chọn công ty (UX-01), chọn sẵn công ty gần nhất nhưng không tự mở.
  const hasProfiles = !(items.length === 1 && items[0].id === 'default' && !fs.existsSync(path.join(items[0].dataDir, 'company-config.json')));
  if (!hasProfiles) return host;
  const input = path.join(fs.mkdtempSync(path.join(app.getPath('temp'), 'hak-ws-')), 'choose.json');
  try {
    // Trạng thái giấy phép + chế độ của TẤT CẢ công ty trong MỘT lần chạy helper (không gọi lần lượt từng hồ sơ). Lỗi thì hiện "chưa có giấy phép hợp lệ", không chặn màn chọn.
    let status = new Map();
    try {
      const statusInput = path.join(path.dirname(input), 'status.json');
      fs.writeFileSync(statusInput, JSON.stringify({ items: items.filter((item) => !item.missing).map((item) => ({ id: item.id, licenseDir: item.licenseDir })) }), 'utf8');
      const out = require('node:child_process').execFileSync(verifiedHelper(), ['license-status', statusInput], { env: workspaceEnv(host), encoding: 'utf8', windowsHide: true, timeout: 30000 });
      for (const entry of JSON.parse(b64Text(out))) status.set(entry.id, entry);
    } catch { status = new Map(); }
    const shown = items.map((item) => {
      const found = status.get(item.id);
      return { ...item, licenseExpires: found && found.expires > 0 ? new Date(found.expires * 1000).toISOString() : '', mode: found ? found.mode : '' };
    });
    fs.writeFileSync(input, JSON.stringify({ items: shown, lastId }), 'utf8');
    const stdout = require('node:child_process').execFileSync(verifiedHelper(), ['choose-workspace', input],
      { env: workspaceEnv(host), encoding: 'utf8', windowsHide: false });
    const choice = b64Text(stdout);
    if (choice === 'NEW') { startWithNewWorkspace = true; return host; }
    if (choice === 'REMOVED' || /^(RENEW|REMOVE|RELINK):/.test(choice)) { launcherAction = choice; return host; }
    return items.find((item) => item.id === choice && !item.missing) || null;
  } catch (error) {
    if (error.status === 1) return null; // người dùng bấm Thoát
    dialog.showErrorBox('Không mở được màn hình chọn công ty', String(error.stderr || error.message));
    return null;
  } finally { fs.rmSync(path.dirname(input), { recursive: true, force: true }); }
}

let activeWorkspace = { id: 'default', name: '', mst: '', dataDir: app.getPath('userData'), licenseDir: workspaceRoot };
if (app.isPackaged && !checkLicenseOnly) {
  activeWorkspace = pickWorkspaceSync();
  if (!activeWorkspace) app.exit(0);
}
if (activeWorkspace && app.isPackaged && !checkLicenseOnly) {
  // Binding kho vật lý: kho phải thuộc đúng công ty (databaseId, MST, sản phẩm) TRƯỚC khi Chromium mở Local Storage/IndexedDB của nó.
  const bound = workspaces.verifyBinding(activeWorkspace);
  if (!bound.ok) {
    dialog.showErrorBox('Không mở được kho dữ liệu công ty', bound.safeMessage + '\n\nMã lỗi: ' + bound.code +
      '\nDữ liệu không bị thay đổi. Hãy chọn đúng công ty hoặc liên hệ HAK để kiểm tra thư mục dữ liệu.');
    app.exit(0);
    activeWorkspace = null;
  }
}
if (activeWorkspace) {
  // Ổ/thư mục dữ liệu của hồ sơ đã đăng ký đang mất kết nối (V3.3 §05, TC-18): KHÔNG tự tạo thư mục trắng thay chỗ dữ liệu thật (quyết định ở workspaces.dataDirDecision, có test riêng).
  const decision = require('./workspaces').dataDirDecision({ dataDir: activeWorkspace.dataDir, userDataDir: app.getPath('userData'), startWithNewWorkspace });
  if (decision.action === 'USE_DEFAULT') {
    // Chỉ đang thêm công ty mới: tiến trình này cần thư mục giấy phép của hồ sơ, không dùng dữ liệu của hồ sơ đó.
    activeWorkspace = { ...activeWorkspace, dataDir: decision.dataDir };
  } else if (decision.action === 'MISSING') {
    dialog.showErrorBox('Không tìm thấy dữ liệu của công ty', 'Thư mục dữ liệu của công ty chưa kết nối hoặc đã bị di chuyển:\n' + activeWorkspace.dataDir +
      '\n\nHãy cắm lại ổ đĩa hoặc đưa thư mục về đúng chỗ rồi mở lại ứng dụng. Ứng dụng không tạo dữ liệu trắng thay thế. (' + decision.code + ')');
    app.exit(0);
    activeWorkspace = null;
  }
  if (activeWorkspace && path.resolve(activeWorkspace.dataDir) !== path.resolve(app.getPath('userData'))) {
    app.setPath('userData', activeWorkspace.dataDir);
    app.setPath('sessionData', activeWorkspace.dataDir);
  }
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

const downloadSessions = new WeakSet();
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
  // vào Downloads. Gắn một lần cho mỗi phiên (createWindow có thể chạy lại sau "activate"/hủy thoát).
  const windowSession = mainWindow.webContents.session;
  if (!downloadSessions.has(windowSession)) {
    downloadSessions.add(windowSession);
    windowSession.on('will-download', (event, item) => {
      item.setSaveDialogOptions({ defaultPath: item.getFilename(), title: 'Lưu file báo cáo' });
    });
  }

  // Bấm nút X: đi qua cùng cổng thoát với menu Thoát (chờ tác vụ trang, hỏi form chưa lưu) KHI cửa sổ
  // còn sống. Trước đây cửa sổ bị hủy trước, tác vụ trang bị bỏ và câu hỏi form chưa lưu không hiện.
  mainWindow.on('close', (event) => {
    if (allowQuit || !app.isPackaged || (!tasks.count() && !rendererFormDirty)) return;
    event.preventDefault();
    app.quit();
  });

  mainWindow.on('closed', () => { mainWindow = null; });
}

// ---- Phân quyền ở trusted layer (V3.3 §08–§09): vai trò do main gán khi mở phiên, renderer không gửi role. ----
const { createAuthz } = require('./authz');
const { createAudit } = require('./audit');
const audit = createAudit({ dir: path.join(app.getPath('userData'), 'audit'), productId: 'com.hakgroup.baocaongay' });
// Quản trị bản cài (Install Admin): xác thực bằng tài khoản Windows đang chạy app (lệnh install-auth của trợ giúp C#, V3.3 §08).
// Không có cơ chế dự phòng/mật khẩu mặc định: hủy hoặc sai → từ chối.
const installAudit = createAudit({ dir: path.join(workspaceRoot, 'system', 'audit'), productId: 'com.hakgroup.baocaongay' });
const installAuthWithWindows = async ({ permission }) => {
  try { await runLicense('install-auth', [permission]); return true; } catch { return false; }
};
const authz = createAuthz({ audit, installAudit, installAuth: installAuthWithWindows });
let authSessionId = null;

let loginIdentity = null; // danh tính do lệnh login của trợ giúp in ra: { userId, username, role }
let authIdentity = null;  // danh tính của phiên đang mở (null ở chế độ một người sử dụng)
const IDENTITY_ROLES = new Set(['admin', 'entry', 'view']);
/** Đọc dòng JSON danh tính cuối cùng trong stdout của trợ giúp. Sai cấu trúc → null (không có phiên, mọi thao tác nhạy cảm bị từ chối). */
function parseIdentity(text) {
  const line = String(text || '').split(/\r?\n/).map((part) => part.trim()).filter(Boolean).pop();
  if (!line) return null;
  try {
    const value = JSON.parse(line);
    if (value && typeof value.userId === 'string' && /^[0-9a-f]{32}$/.test(value.userId) && IDENTITY_ROLES.has(value.role) && typeof value.username === 'string') {
      return { userId: value.userId, username: value.username, role: value.role, epoch: /^[0-9a-f]{16}$/.test(value.epoch || '') ? value.epoch : null };
    }
  } catch { /* không phải danh tính */ }
  return null;
}
/** Vai trò của phiên do trusted layer lấy từ kho tài khoản (không nhận từ renderer). Chế độ tài khoản mà không có danh tính hợp lệ → ném lỗi. */
function startAuthSession(mode, identity) {
  if (mode === 'account') {
    if (!identity) throw new Error('Không xác định được tài khoản đăng nhập.');
    authIdentity = identity;
    authSessionId = authz.openSession({ mode, role: identity.role, actorId: identity.userId, companyId: activeWorkspace.id });
  } else {
    authIdentity = null;
    authSessionId = authz.openSession({ mode, role: 'single', actorId: 'single', companyId: activeWorkspace.id });
  }
}
/** Mở phiên sau khi giấy phép + đăng nhập đã xác minh. Không xác định được chế độ → không có phiên → mọi thao tác bị từ chối. */
async function openAuthSession() {
  if (!app.isPackaged) return;
  try {
    const mode = (await runLicense('account-mode')).stdout.trim();
    if (mode !== 'account' && mode !== 'direct') throw new Error('Chế độ tài khoản không hợp lệ.');
    startAuthSession(mode, loginIdentity);
    try { audit.append({ action: 'COMPANY_OPENED', result: 'OK', mode, role: authIdentity ? authIdentity.role : 'single', actorId: authIdentity ? authIdentity.userId : 'single', companyId: activeWorkspace.id }); } catch { /* không chặn mở app */ }
  } catch (error) {
    authSessionId = null;
    dialog.showErrorBox('Không xác định được phiên đăng nhập', error.stderr?.trim() || error.message);
  }
}
/** Xác thực lại ĐÚNG tài khoản của phiên hiện tại (step-up): trợ giúp chỉ chấp nhận tên + mật khẩu của chính userId đó. */
const stepUpWithLogin = async () => {
  if (!authIdentity) return false;
  try { await runLicense('step-up', [authIdentity.userId]); return true; } catch { return false; }
};
/** Thu hồi phiên (V3.3 Nhóm A): sau khi mật khẩu của tài khoản đổi/đặt lại (hoặc tài khoản bị xóa/vô hiệu), phiên cũ — kể cả ở tiến trình khác — bị đóng tại trusted Main
 *  trước MỌI thao tác có quyền. Kiểm tra qua helper (không mở giao diện), gộp lời gọi đồng thời, tái dùng kết quả "còn hiệu lực" tối đa 1 giây. */
let sessionCheck = null;
let lastSessionFailure = 'CREDENTIAL_CHANGED';
async function sessionStillValid(sessionId) {
  if (!authIdentity || !authIdentity.epoch) return true;   // một người sử dụng / helper cũ không có dấu thế hệ
  if (sessionCheck?.sessionId === sessionId && Date.now() - sessionCheck.checkedAt < 1000) return true;
  if (sessionCheck?.sessionId !== sessionId || !sessionCheck.pending) {
    const identity = authIdentity;
    const check = { sessionId, checkedAt: 0, pending: null };
    sessionCheck = check;
    // FAIL-CLOSED: chỉ mã thoát 0 là hợp lệ; lỗi helper/hết thời gian không được coi là còn hiệu lực (xem session-check.js).
    check.pending = evaluateSessionCheck(runLicense, identity.userId, identity.epoch)
      .then((result) => { if (result.valid) check.checkedAt = Date.now(); else lastSessionFailure = result.reason; return result.valid; })
      .finally(() => { check.pending = null; });
  }
  return sessionCheck.pending;
}

async function checkSessionCredentials(sessionId, permission) {
  if (!sessionId || await sessionStillValid(sessionId) || authSessionId !== sessionId) return;
  const reason = lastSessionFailure === 'SESSION_CHECK_FAILED' ? 'SESSION_CHECK_FAILED' : 'CREDENTIAL_CHANGED';
  try { audit.append({ action: 'SESSION_REVOKED', result: 'DENIED', errorCode: reason, permission, actorId: authIdentity ? authIdentity.userId : undefined, companyId: activeWorkspace.id }); } catch { /* không đổi kết quả */ }
  closeAuthSession(reason);
  await lockRendererWrites(reason === 'SESSION_CHECK_FAILED'
    ? 'Không kiểm tra được trạng thái phiên đăng nhập nên ứng dụng khóa ghi và thao tác nhạy cảm. Hãy mở lại ứng dụng để đăng nhập.'
    : 'Mật khẩu, vai trò hoặc trạng thái tài khoản đã thay đổi. Hãy mở lại ứng dụng để đăng nhập.');
}

const authorizeNow = async (permission, continuation = false) => {
  const sessionId = authSessionId;
  await checkSessionCredentials(sessionId, permission);
  return authz.authorize(sessionId, permission, { stepUp: stepUpWithLogin, continuation });
};
const closeAuthSession = (reason) => { authz.revoke(reason); authSessionId = null; authIdentity = null; };

/** Bọc endpoint IPC: nguồn tin cậy → quyền (+step-up) → handler. `denied` giữ đúng kiểu giá trị trả về cũ của từng endpoint. */
function guarded(channel, permission, handler, denied = (reason) => ({ ok: false, error: reason }), { continuesTask = '' } = {}) {
  ipcMain.handle(channel, async (event, ...args) => {
    if (!app.isPackaged || !event?.senderFrame || !isTrustedAppUrl(event.senderFrame.url)) {
      try { audit.append({ action: 'PERMISSION_DENIED', result: 'DENIED', errorCode: 'UNTRUSTED_SENDER', permission }); } catch { /* không đổi kết quả */ }
      return denied('Nguồn yêu cầu không được phép.');
    }
    // Khi đang đóng tác vụ (draining), chỉ bước ghi của đúng tác vụ renderer đang chạy (continuesTask) được tiếp tục; việc mới vẫn bị từ chối.
    const decision = await authorizeNow(permission, !!continuesTask && tasks.names().includes(continuesTask));
    if (!decision.ok) return denied(decision.safeMessage);
    // Mỗi handler đang chạy là một tác vụ: đổi công ty chờ chúng xong (trừ chính yêu cầu đổi công ty).
    const end = channel === 'switch-company' ? () => {} : tasks.begin(channel);
    try { return await handler(event, ...args); } finally { end(); }
  });
}
ipcMain.on('hak-form-dirty', (event, dirty, boxes) => {
  if (app.isPackaged && event?.senderFrame && isTrustedAppUrl(event.senderFrame.url)) { rendererFormDirty = dirty === true; rendererDirtyBoxes = String(boxes || '').slice(0, 300); }
});

// Khóa ghi dữ liệu cho vai trò chỉ xem (view) và cho phiên không xác định: preload hỏi đồng bộ trước khi trang chạy.
const { installReadOnlyGuard, READ_ONLY_CONFIG } = require('./readonly-guard');
const { installTaskGuard } = require('./renderer-task-guard');
const TASK_GUARD_SOURCE = '(' + installTaskGuard.toString() + ')(window)';
const READ_ONLY_GUARD_SOURCE = '(' + installReadOnlyGuard.toString() + ')(window, ' + JSON.stringify(READ_ONLY_CONFIG) + ')';
ipcMain.on('hak-session-role', (event) => {
  const trusted = app.isPackaged && !!event?.senderFrame && isTrustedAppUrl(event.senderFrame.url);
  const session = trusted ? authz.current() : null;
  const role = session && session.state === 'active' ? session.role : 'none';
  // Bản chạy thử (không đóng gói) không có phiên đăng nhập: không khóa. Bản đóng gói: chỉ admin/entry/single được ghi.
  const readOnly = app.isPackaged ? !(role === 'admin' || role === 'entry' || role === 'single') : false;
  event.returnValue = { role, readOnly, guard: readOnly ? READ_ONLY_GUARD_SOURCE : '', taskGuard: trusted ? TASK_GUARD_SOURCE : '' };
});

// Tác vụ bất đồng bộ của trang (fetch, ghi IndexedDB, Web Worker, tác vụ nghiệp vụ) đăng ký vào cùng sổ tác vụ để đổi công ty chờ chúng xong.
// KHÔNG tự hết hạn: quá hạn chỉ đánh dấu QUÁ HẠN (vẫn chặn đổi công ty, người dùng chọn đợi tiếp hoặc hủy đổi). Chỉ kết thúc khi trang báo xong,
// hoặc trang đã đóng/tải lại (tác vụ không còn tồn tại) — không ép dừng tác vụ đang ghi.
const { createRendererTaskLedger } = require('./renderer-task-ledger');
const rendererTasks = createRendererTaskLedger({
  tasks,
  onOverdue: () => { try { audit.append({ action: 'TASK_OVERDUE', result: 'OK', companyId: activeWorkspace.id }); } catch { /* không đổi kết quả */ } },
});
const dropRendererTasks = (contentsId) => rendererTasks.drop(contentsId);
const trustedTaskSender = (event) => app.isPackaged && !!event?.senderFrame && isTrustedAppUrl(event.senderFrame.url);
ipcMain.on('hak-task-begin', (event, id, name) => {
  if (!trustedTaskSender(event)) return;
  rendererTasks.begin(event.sender.id, id, name);
});
ipcMain.on('hak-task-overdue', (event, id) => { rendererTasks.overdue(event.sender.id, id); });
ipcMain.on('hak-task-end', (event, id) => { rendererTasks.end(event.sender.id, id); });
app.on('will-quit', () => setBusyMarker(false));
app.on('web-contents-created', (_event, contents) => {
  contents.on('did-start-navigation', (_e, _url, _inPlace, isMainFrame) => { if (isMainFrame) dropRendererTasks(contents.id); });
  // Điều hướng được XÁC NHẬN: tác vụ của tài liệu cũ đăng ký sau lần dọn đầu (trang cũ còn chạy tới lúc này) không bao giờ kết thúc → dọn lần nữa (xem renderer-task-ledger.js).
  contents.on('did-navigate', () => rendererTasks.navigationCommitted(contents.id));
  contents.on('destroyed', () => dropRendererTasks(contents.id));
  // Trang bị sập (hết bộ nhớ khi nhập file lớn…): tác vụ và dấu "form chưa lưu" của trang cũ không bao giờ kết thúc → dọn, kẻo cổng thoát/đổi công ty hỏi mãi.
  contents.on('render-process-gone', () => {
    dropRendererTasks(contents.id);
    if (mainWindow && !mainWindow.isDestroyed() && contents === mainWindow.webContents) { rendererFormDirty = false; rendererDirtyBoxes = ''; }
  });
});

guarded('open-config', 'license.update', () => importCompanyFile());

// Thời gian chờ mỗi lần drain; có thể rút ngắn bằng biến môi trường (chỉ để kiểm thử), không kéo dài quá 60 giây.
const DRAIN_TIMEOUT_MS = Math.min(60000, Math.max(1, Number(process.env.HAK_DRAIN_TIMEOUT_MS) || 15000));
let switching = false; // chỉ một yêu cầu đổi công ty/đóng ứng dụng tại một thời điểm (D08)
let allowQuit = false;
/** Hộp thoại hỏi khi drain hết hạn hoặc còn form chưa lưu. */
function askSwitchQuestion(parent, subject) {
  return async ({ kind, active }) => {
    if (kind === 'tasks') {
      const answer = await dialog.showMessageBox(parent, {
        type: 'warning', title: 'Còn tác vụ đang chạy', message: 'Chưa thể ' + subject + ' vì còn tác vụ đang chạy.',
        detail: 'Đang chạy: ' + active.join(', ') + '.\nỨng dụng không ép dừng tác vụ. Chờ thêm hoặc hủy.',
        buttons: ['Chờ thêm', 'Hủy'], defaultId: 0, cancelId: 1, noLink: true,
      });
      return answer.response === 0 ? 'wait' : 'cancel';
    }
    const answer = await dialog.showMessageBox(parent, {
      type: 'warning', title: 'Có thay đổi chưa lưu', message: 'Biểu mẫu đang nhập chưa được lưu.',
      detail: 'Ở lại để lưu hoặc bỏ thay đổi chưa lưu rồi ' + subject + '.',
      buttons: ['Ở lại để lưu', 'Bỏ thay đổi và ' + subject], defaultId: 0, cancelId: 0, noLink: true,
    });
    return answer.response === 1 ? 'discard' : 'stay';
  };
}
/** Chạy `proceed` sau khi drain: phiên chuyển DRAINING (không nhận thao tác mới), hủy thì phiên trở lại hoạt động. */
async function drainThen(parent, subject, proceed, { checkDirty = true } = {}) {
  authz.drain();
  let verdict;
  try { verdict = await decideSwitch({ tasks, isDirty: () => checkDirty && rendererFormDirty, timeoutMs: DRAIN_TIMEOUT_MS, ask: askSwitchQuestion(parent, subject),
      abortReads: () => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('hak-task-abort'); }, abortGraceMs: Math.min(5000, DRAIN_TIMEOUT_MS) }); }
  catch (error) { authz.resume(); throw error; }
  if (!verdict.proceed) { authz.resume(); try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('hak-task-resume'); } catch { /* không đổi kết quả */ } return { ok: true, canceled: true, reason: verdict.reason }; }
  return proceed(verdict);
}
/** Đổi công ty an toàn: xác nhận, chặn việc mới, chờ tác vụ xong, hỏi nếu còn form chưa lưu, rồi mở lại ở màn chọn công ty. */
async function requestCompanySwitch() {
  if (switching) return { ok: true, canceled: true, reason: 'SWITCH_IN_PROGRESS' };
  switching = true;
  try {
    const parent = mainWindow || undefined;
    const confirmSwitch = await dialog.showMessageBox(parent, {
      type: 'question', title: 'Đổi công ty', message: 'Đóng công ty hiện tại và chọn công ty khác?',
      detail: 'Ứng dụng sẽ mở lại ở màn hình chọn công ty. Dữ liệu của công ty hiện tại được giữ nguyên.',
      buttons: ['Chọn công ty khác', 'Ở lại'], defaultId: 1, cancelId: 1, noLink: true,
    });
    if (confirmSwitch.response !== 0) return { ok: true, canceled: true };
    return await drainThen(parent, 'đổi công ty', (verdict) => {
      try { audit.append({ action: 'COMPANY_SWITCH_REQUESTED', result: 'OK', discardedUnsaved: !!verdict.discarded, companyId: activeWorkspace.id }); } catch { /* không đổi kết quả */ }
      relaunchInto('');
      return { ok: true };
    });
  } finally { switching = false; }
}
// Thoát ứng dụng (đóng cửa sổ, menu Thoát, cập nhật): cũng chờ tác vụ đang chạy; hết hạn thì hỏi, không ép dừng.
app.on('before-quit', (event) => {
  const hasWindow = !!mainWindow && !mainWindow.isDestroyed();
  if (allowQuit || !app.isPackaged || (!tasks.count() && !(hasWindow && rendererFormDirty))) return;
  event.preventDefault();
  if (process.env.HAK_QA_LOG_QUIT_GATE === '1') console.error('[before-quit] chờ: tác vụ=' + JSON.stringify(tasks.names()) + ' form-chưa-lưu=' + rendererFormDirty + ' khung=' + rendererDirtyBoxes);
  if (switching) return;
  switching = true;
  const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  drainThen(parent, 'thoát', () => { allowQuit = true; app.quit(); return { ok: true }; }, { checkDirty: !!parent })
    .then((result) => { if (result && result.canceled && BrowserWindow.getAllWindows().length === 0) createWindow(); }) // hủy thoát: không để ứng dụng chạy ngầm không cửa sổ
    .catch(() => {}).finally(() => { switching = false; });
});
guarded('switch-company', 'company.switch', () => requestCompanySwitch());

const { createForestryExport } = require('./forestry-export');
const forestryExport = createForestryExport({
  dialog, getWindow: () => mainWindow, userDataDir: app.getPath('userData'),
  validateFolder: (dir) => workspaces.registry.checkBackupFolder(activeWorkspace.id, dir, { persist: false }),
});
guarded('forestry-export-choose', 'report.export', () => forestryExport.choose());
guarded('forestry-export-folder', 'report.export', () => forestryExport.folder(), () => '');
guarded('forestry-export-save', 'report.export', (_event, payload) => forestryExport.save(payload));
const { createBackupFolder } = require('./backup-folder');
/** Định danh công ty đang mở để gắn vào/đối chiếu với bản sao lưu: sản phẩm, hồ sơ, MST chuẩn hóa (từ giấy phép đã xác minh), databaseId. */
function currentBackupIdentity() {
  const { normalizeMst } = require('./registry');
  let item = null;
  try { item = workspaces.read().items.find((entry) => entry.id === activeWorkspace.id) || null; } catch { /* danh mục không đọc được: không có định danh */ }
  let mst = '';
  try { mst = normalizeMst(String(authorizedProfile?.MST ?? item?.mst ?? '')); } catch { mst = ''; }
  return { productId: 'com.hakgroup.baocaongay', companyId: item?.id || activeWorkspace.id, name: String(authorizedProfile?.TenCty ?? item?.name ?? ''), mst, databaseId: item?.databaseId || '', appVersion: typeof app.getVersion === 'function' ? app.getVersion() : '' };
}
const backupFolder = createBackupFolder({
  dialog, getWindow: () => mainWindow, userDataDir: app.getPath('userData'), identity: currentBackupIdentity,
  installAuth: async () => (await authz.authorizeInstall('restore.untrusted-origin')).ok,
  // Khóa nguồn gốc sao lưu được bảo vệ bằng DPAPI (safeStorage) khi có; không có thì lưu dạng rõ (giới hạn đã nêu: không chống người có toàn quyền hệ điều hành).
  protect: (buf) => (safeStorage?.isEncryptionAvailable?.() ? safeStorage.encryptString(buf.toString('utf8')) : buf),
  unprotect: (buf) => (/^[0-9a-f]{64}$/.test(buf.toString('utf8')) ? buf : Buffer.from(safeStorage.decryptString(buf), 'utf8')),
  validateFolder: (dir, persist) => workspaces.registry.checkBackupFolder(activeWorkspace.id, dir, { persist: !!persist }),
  audit: (event) => audit.append({ ...event, companyId: activeWorkspace.id, role: authIdentity ? authIdentity.role : 'single', actorId: authIdentity ? authIdentity.userId : 'single' }),
});
guarded('backup-folder-choose', 'config.paths', () => backupFolder.choose());
// Di chuyển khóa nguồn gốc sao lưu giữa các máy: tệp mã hóa bằng mật khẩu, quyền như đổi thư mục/cấu hình (config.paths); không bao giờ thay khóa đang có.
async function promptSecret(title, message) {
  const dir = fs.mkdtempSync(path.join(app.getPath('temp'), 'hak-ps-'));
  try {
    const file = path.join(dir, 'p.json');
    fs.writeFileSync(file, JSON.stringify({ title, message, secret: true }), 'utf8');
    try { return b64Text((await runLicense('prompt-text', [file])).stdout); }
    catch (error) { if (error.code === 1 && !error.stderr?.trim()) return null; throw error; }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
guarded('backup-key-export', 'config.paths', async () => {
  const chosen = await dialog.showSaveDialog(mainWindow || undefined, { title: 'Lưu khóa nguồn gốc sao lưu', defaultPath: 'HAK-KhoaSaoLuu.hakbackupkey', filters: [{ name: 'Khóa sao lưu HAK', extensions: ['hakbackupkey'] }] });
  if (chosen.canceled || !chosen.filePath) return { ok: true, canceled: true };
  const password = await promptSecret('Mật khẩu bảo vệ khóa', 'Đặt mật khẩu (ít nhất 12 ký tự) để mã hóa tệp khóa. Giữ mật khẩu này an toàn: cần nó để nhập khóa trên máy khác.');
  if (password === null) return { ok: true, canceled: true };
  const again = await promptSecret('Nhập lại mật khẩu', 'Nhập lại mật khẩu vừa đặt.');
  if (again !== password) return { ok: false, error: 'Hai mật khẩu không khớp.' };
  return backupFolder.exportKey(chosen.filePath, password);
});
guarded('backup-key-import', 'config.paths', async () => {
  const chosen = await dialog.showOpenDialog(mainWindow || undefined, { title: 'Chọn tệp khóa nguồn gốc sao lưu', properties: ['openFile'], filters: [{ name: 'Khóa sao lưu HAK', extensions: ['hakbackupkey'] }] });
  if (chosen.canceled || !chosen.filePaths?.length) return { ok: true, canceled: true };
  const password = await promptSecret('Mật khẩu của tệp khóa', 'Nhập mật khẩu đã đặt khi xuất khóa.');
  if (password === null) return { ok: true, canceled: true };
  return backupFolder.importKey(chosen.filePaths[0], password);
});
guarded('backup-folder-get', 'report.view', () => backupFolder.folder(), () => '');
guarded('backup-folder-save', 'backup.run', (_event, payload) => backupFolder.save(payload), undefined, { continuesTask: 'trang:sao-luu' });
guarded('backup-folder-read', 'data.restore', (_event, name) => backupFolder.read(name));
// Ô "Khôi phục dữ liệu" chọn file trực tiếp trong trình duyệt: preload chặn sự kiện change rồi hỏi main đường dẫn thật của file có hợp lệ không.
guarded('hak-verify-restore-file', 'data.restore', (_event, filePath) => backupFolder.verifyPicked(filePath));

let configuringAccount = false;
async function accountAction(event, action) {
  if (!app.isPackaged || !mainWindow || event?.sender !== mainWindow.webContents ||
      !event.senderFrame || !isTrustedAppUrl(event.senderFrame.url)) {
    return { ok: false, error: 'Nguồn yêu cầu không được phép.' };
  }
  // Chỉ thao tác ĐỔI chế độ (mở hộp thoại) mới loại trừ lẫn nhau; đọc chế độ (không hộp thoại) chạy song song được, tránh lỗi giả khi giao diện và trusted layer cùng hỏi.
  if (action) {
    if (configuringAccount) return { ok: false, error: 'Đang mở cài đặt tài khoản.' };
    configuringAccount = true;
  }
  try {
    const { stdout } = await (action
      ? runLicense('configure-account', [action])
      : runLicense('account-mode'));
    const lines = stdout.trim().split(/\r?\n/);
    const mode = lines[0].trim();
    if (mode !== 'account' && mode !== 'direct') throw new Error('Không đọc được chế độ tài khoản.');
    return { ok: true, mode, identity: parseIdentity(lines.slice(1).join('\n')) }; // identity chỉ dùng nội bộ, không trả về renderer
  } catch (error) {
    if (action && error.code === 1 && !error.stderr?.trim()) return { ok: true, canceled: true };
    return { ok: false, error: error.stderr?.trim() || error.message };
  } finally {
    if (action) configuringAccount = false;
  }
}
const publicAccountResult = ({ identity, ...rest }) => rest;
guarded('account-mode', 'report.view', async (event) => publicAccountResult(await accountAction(event)));
guarded('configure-account', 'account.manage', async (event, action) => {
  if (action !== 'enable' && action !== 'disable') return { ok: false, error: 'Lựa chọn không hợp lệ.' };
  const result = await accountAction(event, action);
  // Đổi chế độ tài khoản làm đổi vai trò: phiên cũ hết hiệu lực, phiên mới theo chế độ vừa được xác thực/tạo.
  if (result.ok && !result.canceled && result.mode) { try { startAuthSession(result.mode, result.identity); } catch { closeAuthSession('MODE_CHANGED'); } }
  return publicAccountResult(result);
});

function validateCompanyConfig(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, error: 'Cấu hình gửi lên không hợp lệ.' };
  // Do not accept inherited values from untrusted renderer/IPC objects.
  const own = (key) => Object.prototype.hasOwnProperty.call(data, key) ? data[key] : undefined;
  // Sai kiểu (số, đối tượng, mảng, boolean) bị từ chối thay vì ép chuỗi ("[object Object]" không được thành tên công ty). null/undefined coi như để trống.
  for (const key of ['TenCty', 'MaHS', 'NhaMay', 'PhieuCan', 'DNTT', 'HDNCC', 'Hosokeo', 'XuatHang', 'XUATHANG', 'MST', 'SDT', 'DiaChi', 'DiaChiThuMua', 'NoiLap']) {
    const value = own(key);
    if (value !== undefined && value !== null && typeof value !== 'string') return { ok: false, error: 'Trường ' + key + ' phải là chuỗi.' };
  }
  const cfg = {
    TenCty: String(own('TenCty') || '').trim(),
    MaHS: String(own('MaHS') || '').trim(),
    NhaMay: String(own('NhaMay') || '').trim(),
    PhieuCan: String(own('PhieuCan') || '').trim(),
    DNTT: String(own('DNTT') || '').trim(),
    HDNCC: String(own('HDNCC') || '').trim(),
    Hosokeo: String(own('Hosokeo') || '').trim(),
    XuatHang: String(own('XuatHang') || own('XUATHANG') || '').trim(),
    MST: String(own('MST') || '').trim(),
    SDT: String(own('SDT') || '').trim(),
    DiaChi: String(own('DiaChi') || '').trim(),
    DiaChiThuMua: String(own('DiaChiThuMua') || '').trim()
  };
  // NoiLap (nơi lập chứng từ, mẫu 02/TNDN) là trường TÙY CHỌN, thêm sau: chỉ có mặt khi có giá trị — cấu hình/giấy phép cũ không đổi hình dạng.
  const noiLap = String(own('NoiLap') || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (noiLap) cfg.NoiLap = noiLap;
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
        ...(app.isPackaged ? [{ label: 'Đổi cấu hình công ty…', click: () => { menuOpenConfig(); } }] : []),
        ...(app.isPackaged ? [{ label: 'Quản lý người dùng…', click: manageUsers }] : []),
        ...(app.isPackaged ? [{ label: 'Chọn công ty khác…', click: () => { requestCompanySwitch().catch((error) => dialog.showErrorBox('Không đổi được công ty', error.message)); } }] : []),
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
const { randomBytes } = require('node:crypto');
const { promisify } = require('node:util');
const execLicense = promisify(execFile);

// Hộp thoại nhập chữ/chọn của helper chờ người dùng thao tác, nhưng không được treo vô hạn: quá HELPER_DIALOG_CAP_MS thì dừng tiến trình (như Hủy).
const HELPER_DIALOG_CAP_MS = 10 * 60 * 1000;
const INTERACTIVE_COMMAND = /^(enroll|login$|step-up$|manage-users$|install-auth$|configure-account$|choose-workspace$|new-workspace$|choose-removed$|prompt-text$)/;
const CAPPED_DIALOG_COMMAND = /^(choose-removed|prompt-text)$/;
const liveHelpers = new Set();
function stopLiveHelpers() {
  for (const child of liveHelpers) { try { child.kill(); } catch {} }
  liveHelpers.clear();
}
app.on('will-quit', stopLiveHelpers);
// app.exit() bỏ qua will-quit nên cần cả móc 'exit' của tiến trình. Đăng ký MỘT lần dù main.js được nạp lại (test nạp nhiều lần), tránh tích lũy listener.
{
  const HOOK = Symbol.for('hak.stopLiveHelpers');
  const sets = process[HOOK] || (process[HOOK] = []);
  sets.push(liveHelpers);
  if (sets.length === 1) process.on('exit', () => { for (const set of sets) for (const child of set) { try { child.kill(); } catch {} } });
}

function runLicense(command, args = [], workspace = activeWorkspace) {
  const helper = verifiedHelper();
  // Node's windowsHide also starts the child's first window hidden (SW_HIDE), so the
  // interactive WinForms dialogs must not use it or they wait invisibly for input.
  const interactive = INTERACTIVE_COMMAND.test(command);
  const timeout = CAPPED_DIALOG_COMMAND.test(command) ? HELPER_DIALOG_CAP_MS : (interactive ? 0 : 45000);
  const pending = execLicense(helper, [command, ...args], { windowsHide: !interactive, timeout, env: workspaceEnv(workspace) });
  const child = pending.child;
  if (child) { liveHelpers.add(child); const forget = () => liveHelpers.delete(child); pending.then(forget, forget); }
  return pending;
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

/** Hỏi người dùng bằng màn "Tạo dữ liệu công ty mới". Trả về thư mục đã chọn hoặc null (hủy). Không có lối "dùng dữ liệu hiện tại". */
async function askNewWorkspace(profile, result, otherCompany) {
  const dir = fs.mkdtempSync(path.join(app.getPath('temp'), 'hak-nw-'));
  const input = path.join(dir, 'new.json');
  try {
    fs.writeFileSync(input, JSON.stringify({
      name: profile.TenCty || '', mst: profile.MST || '', address: profile.DiaChi || '',
      suggested: workspaces.suggestFolder(profile.TenCty, profile.MST), otherCompany: !!otherCompany,
      current: result ? { name: result.oldName || '', mst: result.oldMst || '' } : null,
    }), 'utf8');
    // Lặp tới khi thư mục hợp lệ hoặc người dùng hủy: màn hình trả về đường dẫn, kiểm tra lại ở đây.
    for (;;) {
      let answer;
      try { answer = b64Text((await runLicense('new-workspace', [input])).stdout); }
      catch (error) { if (error.code === 1 && !error.stderr?.trim()) return null; throw error; }
      const checked = workspaces.checkFolder(answer);
      if (checked.ok) return checked.folder;
      await dialog.showMessageBox(mainWindow || undefined, { type: 'warning', title: 'Thư mục chưa dùng được', message: checked.error, buttons: ['Chọn lại'], noLink: true });
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

/** So giấy phép với thông tin công ty cũ trên máy. Trả về { proceed, newFolder } — proceed=false là người dùng hủy; newFolder = tạo không gian dữ liệu mới ở đó. */
async function confirmCompanyChange(profile) {
  let legacyBind = null;   // có giá trị khi dữ liệu legacy chưa có MST được phép gắn (đã qua bằng chứng + Install Admin)
  let oldConfig = readSavedConfig();
  if (oldConfig && oldConfig._unreadable) {
    showNotice({ type: 'warning', title: 'Không đọc được thông tin công ty cũ', message: 'Không đọc được thông tin công ty cũ',
      detail: 'File thông tin công ty đã lưu trên máy bị hỏng nên không so sánh được với giấy phép. Ứng dụng sẽ ghi lại từ giấy phép hiện tại. Dữ liệu bạn đã nhập không bị đổi.', buttons: ['Đã hiểu'], noLink: true });
    oldConfig = null;
  }
  const result = assess(oldConfig, profile);
  const info = describe(result);
  if (!info) return { proceed: true };
  if (result.kind === 'mst-added') {
    // Dữ liệu cũ chưa rõ MST: gán MST của giấy phép là đổi chủ sở hữu. Phải có BẰNG CHỨNG nguồn (preflight chỉ-đọc), rồi mới xác thực quản trị bản cài.
    let items = [];
    try { items = workspaces.read().items; } catch { /* danh mục không đọc được: coi như không có bằng chứng loại trừ, vẫn cần các bằng chứng khác */ }
    const preflight = assessLegacyBinding(oldConfig, profile, { registryItems: items, currentId: activeWorkspace.id });
    if (!preflight.ok) {
      try { audit.append({ action: 'LEGACY_MST_BIND_REFUSED', result: 'DENIED', errorCode: 'RECOVERY_REQUIRED', companyId: activeWorkspace.id }); } catch { /* không đổi kết quả */ }
      // Hiện thẳng và chờ người dùng bấm: ứng dụng sắp dừng trước khi tạo cửa sổ chính nên không thể xếp hàng qua showNotice (thông báo sẽ không bao giờ hiện).
      try {
        await dialog.showMessageBox({ type: 'warning', title: 'Chưa xác minh được dữ liệu cũ thuộc công ty nào', message: 'Chưa xác minh được dữ liệu cũ thuộc công ty nào',
          detail: 'Dữ liệu hiện có chưa ghi mã số thuế và chưa đủ bằng chứng để gắn với giấy phép này:\n• ' + preflight.reasons.join('\n• ') +
            '\n\nỨng dụng giữ nguyên dữ liệu cũ và không mở nó dưới giấy phép này. Hãy liên hệ HAK để xác minh (recovery_required).', buttons: ['Đã hiểu'], noLink: true });
      } catch { /* không hiện được hộp thoại cũng không đổi kết quả từ chối */ }
      return { proceed: false };
    }
    const bind = await authz.authorizeInstall('legacy.mst-bind');
    if (!bind.ok) return { proceed: false };
    try { audit.append({ action: 'LEGACY_MST_BIND_AUTHORIZED', result: 'OK', companyId: activeWorkspace.id, evidence: preflight.evidence.join('; ') }); } catch { /* không đổi kết quả */ }
    legacyBind = { evidence: preflight.evidence.join('; ') };
  }
  if (result.kind !== 'mst-changed') {
    // Chỉ để biết, không cần quyết định: không chặn việc mở app (hiện sau khi cửa sổ mở).
    showNotice({ type: 'info', title: info.title, message: info.title, detail: info.message, buttons: ['Đã hiểu'], noLink: true });
    return { proceed: true, legacyBind };
  }
  const answer = await askNewWorkspace(profile, result, true);
  if (answer === null) return { proceed: false };
  return { proceed: true, newFolder: answer, oldConfig };
}

// ---- Cảnh báo giấy phép sắp hết hạn (V3.3 §07.1): trước 30/15/7/3/1 ngày, tối đa một lần/ngày/hồ sơ ----
const { createExpiryWarner } = require('./expiry-warning');
async function warnIfExpiring() {
  if (!app.isPackaged || process.argv.includes('--hak-check-license')) return;
  try {
    const expiresAt = Number(String((await runLicense('expiry')).stdout).trim());
    const warner = createExpiryWarner({ file: path.join(app.getPath('userData'), 'expiry-warned.json') });
    const decision = warner.check(expiresAt);
    if (!decision.warn) return;
    const until = new Date(expiresAt * 1000).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
    showNotice({
      type: 'warning', title: 'Giấy phép sắp hết hạn', message: 'Giấy phép còn khoảng ' + decision.days + ' ngày (hết hạn ngày ' + until + ').',
      detail: 'Liên hệ HAK để được cấp giấy phép mới. Sau khi nhận file, chọn menu "Đổi cấu hình công ty…" để gia hạn. Khi hết hạn, ứng dụng không cho thêm hoặc sửa dữ liệu.',
      buttons: ['Đã hiểu'], noLink: true,
    });
    warner.record(decision.next);
  } catch { /* cảnh báo là phụ: không chặn mở ứng dụng */ }
}

// ---- Kiểm tra giấy phép/đồng hồ định kỳ TRONG phiên (V3.3 §06, §07.1; TC-47) ----
// Hết hạn hoặc đồng hồ bất thường giữa phiên: ngừng nhận ghi mới (khóa ghi ở trang + hạn chế quyền), chỉ còn gia hạn giấy phép và chọn công ty khác.
// Không mở lại nghiệp vụ bằng giấy phép không hợp lệ. Lỗi tạm thời (không chạy được trợ giúp, quá hạn chờ) không khóa; kiểm lại ở lần sau.
// Chu kỳ kiểm tra giấy phép giữa phiên: mặc định 5 phút; biến HAK_SESSION_CHECK_MS chỉ có thể RÚT NGẮN (5–300 giây) để kiểm thử, không bao giờ kéo dài.
const SESSION_CHECK_MS = Math.min(5 * 60 * 1000, Math.max(5000, Number(process.env.HAK_SESSION_CHECK_MS) || 5 * 60 * 1000));
// Khóa ghi nhưng vẫn xem/in/xuất báo cáo được (đúng lời nhắc "chỉ xem" trong hộp thoại) và gia hạn/đổi công ty.
const RENEWAL_PERMISSIONS = ['license.update', 'company.switch', 'report.view', 'report.export'];
let sessionLocked = false;
let lockReason = '';
let sessionTimer = null;

function startSessionWatch() {
  if (!app.isPackaged || process.argv.includes('--hak-check-license')) return;
  clearInterval(sessionTimer);
  sessionTimer = setInterval(() => { checkSessionLicense(); }, SESSION_CHECK_MS);
  if (sessionTimer && typeof sessionTimer.unref === 'function') sessionTimer.unref(); // không giữ tiến trình sống
}

async function checkSessionLicense() {
  const sessionId = authSessionId;
  if (!sessionId) return;
  await checkSessionCredentials(sessionId);
  if (authSessionId !== sessionId) return;
  // Đồng hồ bất thường tự hết khi giờ đúng trở lại; hết hạn giấy phép chỉ hết khi gia hạn (tryUnlockSession gọi sau khi gia hạn).
  // Khóa do đồng hồ hoặc do lỗi đọc giấy phép tạm thời tự mở lại khi kiểm tra đạt; hết hạn thật vẫn khóa cho tới khi `check` đạt (sau gia hạn).
  if (sessionLocked) { await tryUnlockSession(); return; }
  try { await runLicense('check'); return; } catch (first) {
    if (authSessionId !== sessionId) return;
    let error = first;
    let reason = '';
    if (error.code === CLOCK_ANOMALY_EXIT) reason = 'CLOCK_ANOMALY';
    else if (error.code === 1 && error.stderr?.trim()) {
      // Một lần lỗi có thể là tệp giấy phép đang bị khóa (diệt virus/đồng bộ): kiểm lại một lần trước khi khóa phiên.
      await new Promise((resolve) => setTimeout(resolve, 2000));
      if (authSessionId !== sessionId) return;
      try { await runLicense('check'); return; } catch (again) {
        if (again.code === CLOCK_ANOMALY_EXIT) reason = 'CLOCK_ANOMALY';
        else if (again.code === 1 && again.stderr?.trim()) { reason = 'LICENSE_INVALID'; error = again; }
      }
    }
    if (reason && authSessionId === sessionId) await lockSession(reason, error.stderr?.trim() || '');
  }
}

async function lockRendererWrites(message) {
  try {
    await mainWindow?.webContents.executeJavaScript('(' + installReadOnlyGuard.toString() + ')(window, ' +
      JSON.stringify({ ...READ_ONLY_CONFIG, message }) + ')');
  } catch { /* lần tải trang sau, preload sẽ nhận vai trò đã khóa */ }
}

async function lockSession(reason, detail) {
  const sessionId = authSessionId;
  if (!sessionId || sessionLocked) return;
  sessionLocked = true;
  lockReason = reason;
  authz.restrict(RENEWAL_PERMISSIONS);
  try {
    audit.append({ action: 'SESSION_LOCKED', result: 'LOCKED', errorCode: reason, companyId: activeWorkspace.id,
      role: authIdentity ? authIdentity.role : 'single', actorId: authIdentity ? authIdentity.userId : 'single' });
  } catch { /* khóa vẫn có hiệu lực dù không ghi được nhật ký */ }
  const clock = reason === 'CLOCK_ANOMALY';
  const message = clock ? 'Đồng hồ máy đang chạy lùi.' : 'Giấy phép không còn hợp lệ.';
  await lockRendererWrites(message + ' Không thể thay đổi dữ liệu.');
  if (authSessionId !== sessionId) return;
  const buttons = clock ? ['Đóng ứng dụng', 'Ở lại (chỉ xem)'] : ['Gia hạn giấy phép', 'Đóng ứng dụng', 'Ở lại (chỉ xem)'];
  const answer = await dialog.showMessageBox(mainWindow || undefined, {
    type: 'warning', title: clock ? 'Đồng hồ máy không đúng' : 'Giấy phép không còn hợp lệ', message,
    detail: (detail ? detail + '\n\n' : '') + (clock
      ? 'Hãy chỉnh lại ngày giờ Windows cho đúng rồi mở lại ứng dụng. Dữ liệu đã lưu được giữ nguyên; không thể thêm hoặc sửa dữ liệu lúc này.'
      : 'Dữ liệu đã lưu được giữ nguyên. Chưa thể thêm hoặc sửa dữ liệu cho tới khi giấy phép được gia hạn.'),
    buttons, defaultId: clock ? 1 : 2, cancelId: buttons.length - 1, noLink: true,
  });
  if (authSessionId !== sessionId) return;
  const chosen = buttons[answer?.response ?? buttons.length - 1];
  if (chosen === 'Đóng ứng dụng') { app.quit(); return; }
  if (chosen === 'Gia hạn giấy phép') {
    const decision = await authorizeNow('license.update');
    if (!decision.ok) { dialog.showErrorBox('Không được phép', decision.safeMessage); return; }
    await importCompanyFile();
  }
}

/** Sau khi gia hạn thành công: kiểm lại giấy phép + đồng hồ; hợp lệ thì mở lại phiên (cùng danh tính) và tải lại trang để bỏ khóa ghi. */
async function tryUnlockSession() {
  const sessionId = authSessionId;
  const identity = authIdentity;
  if (!sessionId || !sessionLocked) return;
  try { await runLicense('check'); } catch { return; } // vẫn chưa hợp lệ: giữ khóa
  await checkSessionCredentials(sessionId);
  if (authSessionId !== sessionId || !sessionLocked) return;
  sessionLocked = false;
  lockReason = '';
  try { startAuthSession(identity ? 'account' : 'direct', identity); } catch { closeAuthSession('UNLOCK_FAILED'); return; }
  try { audit.append({ action: 'SESSION_UNLOCKED', result: 'OK', companyId: activeWorkspace.id }); } catch { /* không chặn */ }
  mainWindow?.webContents.reload();
}

/** Quản lý người dùng của công ty đang mở: chỉ admin (step-up), danh tính hiện hành được đọc lại sau khi đóng cửa sổ. */
async function manageUsers() {
  if (!authIdentity) {
    dialog.showErrorBox('Quản lý người dùng', 'Chỉ dùng được khi đang đăng nhập bằng tài khoản. Bật đăng nhập trong Cấu hình → Cài đặt chung → Tài khoản đăng nhập.');
    return;
  }
  const decision = await authorizeNow('account.manage');
  if (!decision.ok) { dialog.showErrorBox('Không được phép', decision.safeMessage); return; }
  try {
    const next = parseIdentity((await runLicense('manage-users', [authIdentity.userId])).stdout);
    if (!next) {
      // Tài khoản của chính người đang dùng đã bị xóa/vô hiệu: phiên hết hiệu lực, quay lại màn chọn công ty.
      closeAuthSession('USER_REMOVED');
      dialog.showMessageBoxSync(mainWindow || undefined, { type: 'info', message: 'Tài khoản của bạn đã bị đổi trạng thái.', detail: 'Ứng dụng sẽ mở lại để đăng nhập.', buttons: ['Mở lại'] });
      relaunchInto('');
      return;
    }
    if (next.role !== authIdentity.role) {
      startAuthSession('account', next); // vai trò đổi: phiên mới với vai trò mới
      mainWindow?.webContents.reload();  // preload hỏi lại vai trò để cài hoặc bỏ khóa chỉ xem (form chưa lưu sẽ mất)
    }
  } catch (error) {
    if (error.code === 1 && !error.stderr?.trim()) return;
    dialog.showErrorBox('Không mở được quản lý người dùng', error.stderr?.trim() || error.message);
  }
}

function relaunchInto(id) {
  closeAuthSession('RELAUNCH'); // phiên hết hiệu lực khi đổi công ty/khởi động lại (V3.3 §08)
  const keep = process.argv.slice(1).filter((arg) => !arg.startsWith(WORKSPACE_ARG) && arg !== NEW_WORKSPACE_ARG);
  try {
    app.relaunch({ args: id ? keep.concat(WORKSPACE_ARG + id) : keep });
    allowQuit = true;
    app.quit();
  } catch (error) {
    // D10: đóng/mở lại lỗi ⇒ fail closed: phiên đã thu hồi, KHÔNG mở công ty khác, hướng dẫn đóng và mở lại ứng dụng.
    allowQuit = false;
    try { installAudit.append({ action: 'COMPANY_SWITCH_FAILED', result: 'FAILED', errorCode: 'RELAUNCH_FAILED', companyId: activeWorkspace && activeWorkspace.id }); } catch { /* không đổi kết quả */ }
    dialog.showErrorBox('Không đóng được công ty hiện tại', 'Ứng dụng không tự mở lại được.\n\nPhiên làm việc đã đóng và dữ liệu không bị thay đổi. Hãy đóng hẳn ứng dụng rồi mở lại. (RELAUNCH_FAILED)');
  }
}

/** Tạo không gian dữ liệu cho công ty mới từ giấy phép đã xác minh, kiểm lại ở đó rồi mở lại app vào đó. */
async function createWorkspaceFor(profile, folder, licenseFile, oldConfig) {
  // Không gian đang dùng phải có trong danh mục trước, để công ty cũ không biến mất khỏi màn chọn.
  workspaces.remember(activeWorkspace, oldConfig && !oldConfig._unreadable ? oldConfig : undefined);
  const made = workspaces.create({ folder, licenseFile, company: profile });
  if (!made.ok) throw new Error(made.error);
  try {
    const checked = readVerifiedProfile((await runLicense('check', [], made.entry)).stdout);
    if (checked.TenCty !== profile.TenCty) throw new Error('Giấy phép trong thư mục mới không khớp.');
  } catch (error) {
    workspaces.abortCreate(made.operationId); // hoàn tác đúng phần giao dịch đã tạo (hồ sơ, giấy phép, binding), không đụng file khác
    throw error;
  }
  workspaces.confirmCreate(made.operationId);
  workspaces.setLast(made.entry.id);
  return made.entry;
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

// Menu "Đổi cấu hình công ty…": cùng cổng quyền và cùng đăng ký tác vụ như IPC 'open-config' — đổi công ty/đóng app phải chờ bước này xong,
// và lỗi không còn bị nuốt (trước đây importCompanyFile() chạy ngoài tasks.begin, rejection không ai bắt).
async function menuOpenConfig() {
  let end = () => {};
  try {
    const decision = await authorizeNow('license.update');
    if (!decision.ok) { dialog.showErrorBox('Không được phép', decision.safeMessage); return; }
    end = tasks.begin('open-config');
    await importCompanyFile();
  } catch (error) {
    try { dialog.showErrorBox('Không đổi được cấu hình công ty', String(error?.message || 'Lỗi không xác định.').slice(0, 300)); } catch { /* không để lỗi hộp thoại che lỗi gốc */ }
  } finally {
    end();
  }
}

let importingCompanyFile = false;
async function importCompanyFile() {
  if (importingCompanyFile || !mainWindow) return { ok: false, error: 'Đang mở xác minh của HAK.' };
  importingCompanyFile = true;
  const session = randomBytes(16).toString('hex');
  try {
    let pending;
    try {
      pending = await runLicense('enroll-change', [session]);
    } catch (error) {
      if (error.code === 1) return { ok: true, canceled: true };
      throw error;
    }
    const next = readVerifiedProfile(pending.stdout);
    const decision = await confirmCompanyChange(next);
    if (!decision.proceed) return { ok: true, canceled: true };
    if (decision.newFolder) {
      // Tạo công ty mới là thao tác cấp bản cài (company.add): quản trị hồ sơ chỉ qua step-up mật khẩu hồ sơ thì chưa đủ.
      const installAllowed = await authz.authorizeInstall('company.add');
      if (!installAllowed.ok) {
        dialog.showErrorBox('Không được phép', installAllowed.safeMessage || 'Cần xác thực tài khoản Windows để thêm công ty.');
        return { ok: true, canceled: true };
      }
      await createWorkspaceFor(next, decision.newFolder, path.join(activeWorkspace.licenseDir, 'license.haklic.pending-' + session), decision.oldConfig);
      dialog.showMessageBoxSync(mainWindow, { type: 'info', message: 'Đã tạo dữ liệu cho ' + next.TenCty + '.', detail: 'Dữ liệu lưu tại:\n' + decision.newFolder + '\n\nỨng dụng sẽ mở lại vào công ty này. Dữ liệu công ty cũ vẫn còn nguyên và chọn lại được khi mở app.', buttons: ['Mở lại'] });
      relaunchInto(workspaces.read().lastId);
      return { ok: true };
    }
    // Gia hạn/cập nhật giấy phép của hồ sơ đang mở: giao dịch có journal (V3.3 §07/§11). Journal ghi hash giấy phép cũ/mới/cấu hình cũ và chụp
    // cấu hình cũ TRƯỚC khi đổi gì; crash giữa chừng thì lần mở sau để chính file giấy phép quyết định tiến hay lùi (workspaces.recover).
    const entry = workspaces.read().items.find((item) => item.id === activeWorkspace.id);
    if (!entry) throw new Error('Hồ sơ chưa có trong danh mục công ty nên chưa thể gia hạn. Hãy mở lại ứng dụng.');
    const op = workspaces.renewal.begin({ companyId: entry.id, session });
    let committed = false;
    let settledByAbort = false;
    try {
      workspaces.assertCompatible(activeWorkspace, next); // MST khác hồ sơ đang mở: từ chối TRƯỚC khi áp dụng/commit (V3.3 §07)
      workspaces.renewal.advance(op, 'VERIFIED');
      workspaces.renewal.advance(op, 'COMMITTING');
      applyProfile(next);
      try {
        await runLicense('commit-change', [session]);
      } catch (error) {
        // Trợ giúp có thể đã thay giấy phép rồi mới lỗi/quá hạn chờ: để chính file giấy phép quyết định (journal), đừng đoán.
        let outcome = '';
        try { outcome = workspaces.renewal.abort(op); } catch { /* journal giữ nguyên để khôi phục ở lần mở sau */ }
        settledByAbort = true;
        if (outcome !== 'rolled_forward') {
          try { applyProfile(authorizedProfile); }
          catch { mainWindow?.close(); }
          throw error;
        }
        // Giấy phép mới đã có hiệu lực: coi như gia hạn thành công, tiếp tục các bước sau commit.
      }
      committed = true;
      if (!settledByAbort) workspaces.renewal.committed(op); // giấy phép mới đã có hiệu lực
    } catch (error) {
      if (!committed && !settledByAbort) { try { workspaces.renewal.abort(op); } catch { /* journal giữ nguyên để khôi phục ở lần mở sau */ } }
      throw error;
    }
    authorizedProfile = next;
    workspaces.remember(activeWorkspace, next);
    await mainWindow?.loadFile(REPORT_HTML);
    if (!settledByAbort) { try { workspaces.renewal.finish(op); } catch { /* COMMITTED còn lại sẽ được dọn khi khởi động */ } }
    try { audit.append({ action: 'COMPANY_UPDATED_BY_LICENSE', result: 'OK', operationId: op.operationId, companyId: activeWorkspace.id, role: authIdentity ? authIdentity.role : 'single', actorId: authIdentity ? authIdentity.userId : 'single' }); } catch { /* không đảo ngược gia hạn đã commit */ }
    await tryUnlockSession(); // đang bị khóa vì hết hạn: gia hạn thành công thì mở lại
    return { ok: true };
  } catch (error) {
    const message = error.stderr?.trim() || error.message;
    dialog.showErrorBox('Không đổi được cấu hình công ty', message);
    return { ok: false, error: message };
  } finally {
    importingCompanyFile = false; // đặt trước: lỗi ở bước dọn dẹp không được làm kẹt menu
    try { await runLicense('discard-change', [session]); } catch { /* runLicense có thể ném đồng bộ */ }
  }
}

/** Từ màn "Chọn công ty" bấm "Thêm công ty mới…": kích hoạt giấy phép mới rồi tạo không gian dữ liệu riêng. */
async function addCompanyFromPicker() {
  const session = randomBytes(16).toString('hex');
  try {
    let pending;
    try { pending = await runLicense('enroll-change', [session]); }
    catch (error) { if (error.code === 1) { relaunchInto(''); return; } throw error; } // hủy: về lại màn chọn công ty
    const next = readVerifiedProfile(pending.stdout);
    const folder = await askNewWorkspace(next, null, false);
    if (folder === null) { relaunchInto(''); return; }
    const entry = await createWorkspaceFor(next, folder, path.join(activeWorkspace.licenseDir, 'license.haklic.pending-' + session), null);
    relaunchInto(entry.id);
  } catch (error) {
    dialog.showErrorBox('Không tạo được dữ liệu công ty mới', error.stderr?.trim() || error.message);
  } finally {
    try { await runLicense('discard-change', [session]); } catch { /* không che lỗi chính */ }
  }
}

/** Mã thoát của trợ giúp khi đồng hồ máy bị lùi so với mốc đã xác minh (ClockGuard). */
const CLOCK_ANOMALY_EXIT = 32;

async function authorizeInstalledApp() {
  let verified;
  const checkOnly = process.argv.includes('--hak-check-license');
  try {
    verified = await runLicense('check');
  } catch (error) {
    if (error.code === CLOCK_ANOMALY_EXIT) {
      // Đồng hồ máy bị lùi (V3.3 §07): KHÔNG chuyển sang kích hoạt lại giấy phép (giấy phép vẫn hợp lệ). Báo rõ và dừng; hết khóa khi giờ đúng.
      const text = error.stderr?.trim() || 'Đồng hồ máy đang chạy lùi. Hãy chỉnh lại ngày giờ Windows cho đúng rồi mở lại ứng dụng. (CLOCK_ANOMALY)';
      if (checkOnly) { console.error(text); app.exit(CLOCK_ANOMALY_EXIT); return false; }
      dialog.showErrorBox('Đồng hồ máy không đúng', text);
      return false;
    }
    if (checkOnly) {
      console.error(error.stderr?.trim() || error.message);
      app.exit(31);
      return false;
    }
    try {
      await runLicense('enroll');
      verified = await runLicense('check');
    } catch (failure) {
      if (failure.code === CLOCK_ANOMALY_EXIT) {
        dialog.showErrorBox('Đồng hồ máy không đúng', failure.stderr?.trim() || 'Đồng hồ máy đang chạy lùi. (CLOCK_ANOMALY)');
        return false;
      }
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
      loginIdentity = parseIdentity((await runLicense('login')).stdout);
    } catch (error) {
      if (error.code !== 1 || error.stderr?.trim())
        dialog.showErrorBox('Không thể đăng nhập', error.stderr?.trim() || error.message);
      return false;
    }
    const decision = await confirmCompanyChange(profile);
    if (!decision.proceed) return false;
    if (decision.newFolder) {
      // Giấy phép trên máy đã là của công ty mới (cài lại cho công ty khác): chuyển sang không gian mới,
      // gỡ khỏi chỗ cũ để công ty cũ phải kích hoạt lại bằng giấy phép của chính nó.
      const installAllowed = await authz.authorizeInstall('company.add');
      if (!installAllowed.ok) return false;
      const current = path.join(activeWorkspace.licenseDir, 'license.haklic');
      const entry = await createWorkspaceFor(profile, decision.newFolder, current, decision.oldConfig);
      fs.rmSync(current, { force: true });
      relaunchInto(entry.id);
      return false;
    }
    workspaces.assertCompatible(activeWorkspace, profile);
    // Gắn MST cho dữ liệu legacy là giao dịch có journal: chụp cấu hình cũ trước khi đổi; lỗi thì hoàn nguyên, ngắt giữa chừng thì lần mở sau phục hồi (workspaces.recover).
    const bindOp = decision.legacyBind ? workspaces.beginLegacyBind({ companyId: activeWorkspace.id, mst: profile.MST, dataDir: activeWorkspace.dataDir, evidence: decision.legacyBind.evidence }) : null;
    try {
      applyProfile(profile);
      authorizedProfile = profile;
      workspaces.remember(activeWorkspace, profile);
      if (bindOp) workspaces.finishLegacyBind(bindOp);
    } catch (error) {
      if (bindOp) { try { workspaces.abortLegacyBind(bindOp); } catch { /* journal giữ nguyên để phục hồi lần mở sau */ } }
      throw error;
    }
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

const b64Json = (text) => JSON.parse(Buffer.from(String(text).trim(), 'base64').toString('utf8'));
/** Hộp thoại nhập chữ của helper (không có phiên hồ sơ): trả chữ đã nhập hoặc null nếu hủy. */
async function promptText(title, message) {
  const dir = fs.mkdtempSync(path.join(app.getPath('temp'), 'hak-pt-'));
  try {
    const file = path.join(dir, 'p.json');
    fs.writeFileSync(file, JSON.stringify({ title, message }), 'utf8');
    try { return b64Text((await runLicense('prompt-text', [file])).stdout); }
    catch (error) { if (error.code === 1 && !error.stderr?.trim()) return null; throw error; }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
/**
 * Hành động từ màn chọn công ty. Mọi hành động cấp bản cài cần Install Admin (xác thực Windows); không mở dữ liệu nghiệp vụ; xong thì quay lại màn chọn công ty.
 *  - REMOVE: gỡ khỏi danh mục (tombstone), xác nhận bằng cách gõ lại đúng MST, KHÔNG xóa dữ liệu/giấy phép/tài khoản/sao lưu.
 *  - REMOVED: xem công ty đã gỡ, đăng ký lại (REREGISTER) với đúng identity (MST, databaseId, thư mục) và kiểm binding.
 *  - RENEW: nạp giấy phép mới cho đúng công ty; giấy phép của công ty KHÁC (MST khác) bị từ chối và giữ nguyên giấy phép cũ.
 */
async function runLauncherAction(action) {
  const report = (title, detail, type = 'info') => dialog.showMessageBox({ type, title, message: title, detail, buttons: ['Đã hiểu'], noLink: true });
  try {
    const [kind, id] = action.split(':');
    if (kind === 'REMOVED') {
      const removed = workspaces.registry.snapshot().removed.map((gone) => ({ id: gone.id, name: gone.ten, mst: gone.mst, dataDir: gone.dataDir, lastOpened: '', missing: false }));
      const dir = fs.mkdtempSync(path.join(app.getPath('temp'), 'hak-rm-'));
      let choice = null;
      try {
        const file = path.join(dir, 'removed.json');
        fs.writeFileSync(file, JSON.stringify({ items: removed, lastId: '' }), 'utf8');
        try { choice = b64Text((await runLicense('choose-removed', [file])).stdout); }
        catch (error) { if (!(error.code === 1 && !error.stderr?.trim())) throw error; }
      } finally { fs.rmSync(dir, { recursive: true, force: true }); }
      if (choice && /^REREGISTER:/.test(choice)) return runLauncherAction(choice);
      relaunchInto('');
      return;
    }
    const item = workspaces.registry.snapshot().items.find((entry) => entry.id === id);
    if (kind === 'REMOVE') {
      if (!item) throw new Error('Không thấy công ty này trong danh mục.');
      const allowed = await authz.authorizeInstall('company.remove');
      if (!allowed.ok) { relaunchInto(''); return; }
      const typed = await promptText('Gỡ công ty', 'Dữ liệu, giấy phép và sao lưu được giữ nguyên; chỉ gỡ khỏi danh sách. Gõ lại đúng mã số thuế "' + item.mst + '" của "' + item.ten + '" để xác nhận.');
      if (typed === null) { relaunchInto(''); return; }
      workspaces.removeCompany(id, { confirmMst: typed });
      try { installAudit.append({ action: 'COMPANY_REMOVED', result: 'OK', companyId: id }); } catch { /* không đổi kết quả */ }
      await report('Đã gỡ công ty', 'Công ty "' + item.ten + '" đã được gỡ khỏi danh sách. Dữ liệu vẫn còn nguyên và có thể đăng ký lại trong mục "Đã gỡ…".');
    } else if (kind === 'REREGISTER') {
      const allowed = await authz.authorizeInstall('company.remove');
      if (!allowed.ok) { relaunchInto(''); return; }
      const entry = workspaces.reattachCompany(id);
      const bound = workspaces.verifyBinding(entry);
      if (!bound.ok) {
        // Không kiểm được binding (sai thư mục/dữ liệu của công ty khác): hoàn lại trạng thái đã gỡ, không mở.
        try { workspaces.removeCompany(id, { confirmMst: entry.mst }); } catch { /* giữ nguyên nếu không hoàn lại được; vẫn báo lỗi */ }
        throw new Error(bound.safeMessage || 'Không đăng ký lại được vì dữ liệu không khớp.');
      }
      try { installAudit.append({ action: 'COMPANY_REREGISTERED', result: 'OK', companyId: id }); } catch { /* không đổi kết quả */ }
      await report('Đã đăng ký lại công ty', 'Công ty "' + entry.name + '" đã quay lại danh sách sau khi kiểm tra đúng mã số thuế, mã dữ liệu và thư mục.');
    } else if (kind === 'RELINK') {
      if (!item) throw new Error('Không thấy công ty này trong danh mục.');
      const allowed = await authz.authorizeInstall('config.paths');
      if (!allowed.ok) { relaunchInto(''); return; }
      const picked = await dialog.showOpenDialog({ title: 'Chọn thư mục dữ liệu mới của "' + item.ten + '"', properties: ['openDirectory'] });
      if (picked.canceled || !picked.filePaths?.length) { relaunchInto(''); return; }
      // Chỉ chấp nhận thư mục có file định danh khớp đúng sản phẩm, mã dữ liệu và MST của công ty; không khớp thì giữ nguyên danh mục.
      const entry = workspaces.relinkCompany(id, picked.filePaths[0]);
      try { installAudit.append({ action: 'COMPANY_RELINKED', result: 'OK', companyId: id }); } catch { /* không đổi kết quả */ }
      await report('Đã tìm lại thư mục dữ liệu', 'Công ty "' + entry.name + '" dùng thư mục:\n' + entry.dataDir);
    } else if (kind === 'RENEW') {
      if (!item) throw new Error('Không thấy công ty này trong danh mục.');
      const allowed = await authz.authorizeInstall('license.update');
      if (!allowed.ok) { relaunchInto(''); return; }
      // Giao dịch gia hạn có journal (cùng cơ chế gia hạn trong ứng dụng): giấy phép mới nằm ở file chờ, chỉ thay sau khi kiểm đúng MST/sản phẩm; lỗi thì giữ giấy phép cũ.
      const entry = workspaces.list().items.find((candidate) => candidate.id === id);
      const session = randomBytes(16).toString('hex');
      let pending;
      try { pending = await runLicense('enroll-change', [session], entry); }
      catch (error) { if (error.code === 1) { relaunchInto(''); return; } throw error; }
      try {
        const next = readVerifiedProfile(pending.stdout);
        const op = workspaces.renewal.begin({ companyId: id, session });
        try {
          workspaces.assertCompatible(entry, next);   // MST khác công ty này: từ chối trước khi thay giấy phép
          workspaces.renewal.advance(op, 'VERIFIED');
          workspaces.renewal.advance(op, 'COMMITTING');
          await runLicense('commit-change', [session], entry);
          workspaces.renewal.committed(op);
        } catch (error) { try { workspaces.renewal.abort(op); } catch { /* journal giữ nguyên để khôi phục ở lần mở sau */ } throw error; }
        try { workspaces.renewal.finish(op); } catch { /* COMMITTED còn lại sẽ được dọn khi khởi động */ }
      } finally { try { await runLicense('discard-change', [session], entry); } catch { /* không che lỗi chính */ } }
      // Ghi vào nhật ký của ĐÚNG công ty được gia hạn (không phải của công ty đang mở/launcher).
      try { createAudit({ dir: path.join(entry?.dataDir || item.dataDir, 'audit'), productId: 'com.hakgroup.baocaongay' }).append({ action: 'LICENSE_RENEWED', result: 'OK', companyId: id }); } catch { /* không đổi kết quả */ }
      await report('Đã gia hạn giấy phép', 'Giấy phép mới của "' + item.ten + '" đã được nạp.');
    }
  } catch (error) {
    await report('Không thực hiện được', error.safeMessage || error.stderr?.trim() || error.message, 'warning');
  }
  relaunchInto('');
}

async function startApp() {
  if (app.isPackaged && !process.argv.includes('--hak-check-license')) runPendingSplit(); // tự bắt mọi lỗi
  if (launcherAction) { await runLauncherAction(launcherAction); return; }
  if (startWithNewWorkspace) {
    // Thêm công ty là thao tác cấp bản cài: xác thực Windows trước khi hiện màn tạo (chưa có phiên hồ sơ).
    const allowed = await authz.authorizeInstall('company.add');
    if (!allowed.ok) { relaunchInto(''); return; }
    await addCompanyFromPicker(); app.quit(); return;
  }
  const authorized = app.isPackaged ? await authorizeInstalledApp() : true;
  if (!authorized) {
    app.quit();
    return;
  }
  await openAuthSession();
  startSessionWatch();
  if (app.isPackaged) { const fenceTimer = setInterval(() => { if (setupFenceLive()) { clearInterval(fenceTimer); app.quit(); } }, 1500); fenceTimer.unref?.(); }
  buildMenu();
  createWindow();
  if (pendingNotice) { const notice = pendingNotice; pendingNotice = null; showNotice(notice); }
  await warnIfExpiring();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}
if (app.isPackaged && !process.argv.includes('--hak-check-license') && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  const ready = app.whenReady().then(startApp);
  // Lỗi khởi động không được để lại tiến trình chạy ngầm không cửa sổ mà vẫn giữ khóa một-phiên.
  if (ready && typeof ready.catch === 'function') ready.catch((error) => {
    try { dialog.showErrorBox('Báo cáo ngày', 'Không khởi động được ứng dụng: ' + (error && error.message ? error.message : error)); } catch { /* chưa có giao diện */ }
    app.exit(1);
  });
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
