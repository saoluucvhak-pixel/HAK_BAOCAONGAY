'use strict';
// Rà soát bề mặt tin cậy (BC-R11): mọi kênh IPC có tên và phân quyền; renderer chỉ gọi kênh đã được bảo vệ; ma trận quyền giữ các bất biến (Entry/View không chạm cấu hình/tài khoản/giấy phép/công ty,
// View không ghi, Install Admin chỉ là bước xác thực — không mở phiên, không cấp quyền đọc dữ liệu công ty).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createAuthz } = require('../authz');
const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
const preload = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8');
const authzSource = fs.readFileSync(path.join(__dirname, '..', 'authz.js'), 'utf8');

// 1) Mọi ipcMain.handle trong main.js nằm DUY NHẤT trong hàm guarded(); mọi kênh còn lại là ipcMain.on có kiểm tra nguồn tin cậy hoặc chỉ đọc.
const rawHandles = [...main.matchAll(/ipcMain\.handle\(/g)].length;
assert.equal(rawHandles, 1, 'chỉ một ipcMain.handle (bên trong guarded)');
const guardedChannels = new Map([...main.matchAll(/^guarded\('([a-z-]+)', '([a-z.\-]+)'/gm)].map((m) => [m[1], m[2]]));
assert(guardedChannels.size >= 12, 'có các kênh guarded: ' + [...guardedChannels.keys()].join(', '));
const matrix = createAuthz().matrix;
for (const [channel, permission] of guardedChannels) assert(matrix[permission], 'kênh ' + channel + ' dùng quyền không có trong ma trận: ' + permission);
// guarded() kiểm tra nguồn tin cậy, quyền, và đăng ký tác vụ.
const guardedBody = main.slice(main.indexOf('function guarded('), main.indexOf('ipcMain.on(\'hak-form-dirty\''));
for (const required of ['app.isPackaged', 'senderFrame', 'isTrustedAppUrl', 'authorizeNow(permission, ', 'tasks.begin(channel)']) assert(guardedBody.includes(required), 'guarded phải có: ' + required);

// 2) Renderer chỉ gọi các kênh invoke đã guarded; kênh send chỉ là tín hiệu (form-dirty, tác vụ) do main kiểm tra nguồn.
const invoked = [...preload.matchAll(/ipcRenderer\.invoke\('([a-z-]+)'/g)].map((m) => m[1]);
for (const channel of invoked) assert(guardedChannels.has(channel), 'preload gọi kênh không được guard: ' + channel);
const sends = new Set([...preload.matchAll(/ipcRenderer\.send\('([a-z-]+)'/g)].map((m) => m[1]));
assert.deepEqual([...sends].sort(), ['hak-form-dirty', 'hak-task-begin', 'hak-task-end', 'hak-task-overdue']);
for (const channel of sends) {
  const handler = main.slice(main.indexOf("ipcMain.on('" + channel + "'"));
  assert(/trustedTaskSender\(event\)|isTrustedAppUrl\(event\.senderFrame\.url\)|const finish|rendererTasks\.get|rendererTasks\.(?:begin|end|overdue)\(event\.sender\.id/.test(handler.slice(0, 500)), 'kênh send ' + channel + ' phải kiểm tra nguồn/chỉ thao tác trên dữ liệu của chính nó');
}
// Renderer không được gọi đường lưu license/tài khoản trực tiếp: preload không mở kênh nào ngoài danh sách trên.
assert(!/exposeInMainWorld\('(?!api|hakTask)/.test(preload), 'preload chỉ mở api và hakTask');

// 3) Bất biến của ma trận quyền.
const rolesDenied = ['config.paths', 'data.restore', 'period.close', 'license.update', 'account.manage', 'company.add', 'company.remove', 'restore.untrusted-origin', 'legacy.mst-bind'];
for (const permission of rolesDenied) {
  assert.equal(matrix[permission].entry, false, 'Entry không được ' + permission);
  assert.equal(matrix[permission].view, false, 'View không được ' + permission);
  if (permission !== 'period.close') assert.notEqual(matrix[permission].admin, true, 'Admin công ty không mặc nhiên được ' + permission + ' (phải step-up/Install Admin)');   // period.close: admin được theo bảng §08
}
for (const permission of ['data.write', 'backup.run']) assert.equal(matrix[permission].view, false, 'View không ghi: ' + permission);
for (const permission of ['company.add', 'company.remove', 'restore.untrusted-origin', 'legacy.mst-bind']) {
  assert.equal(matrix[permission].admin, 'INSTALL_AUTH', 'thao tác cấp bản cài cần Install Admin kể cả với admin công ty: ' + permission);
  assert.equal(matrix[permission].single, 'INSTALL_AUTH');
}
assert(!/'company\.switch':\s*\{[^}]*(STEP_UP|INSTALL_AUTH)/.test(authzSource), 'đổi công ty không đòi xác thực quản trị (UX-01)');
assert.deepEqual(Object.values(matrix['company.switch']), [true, true, true, true]);
assert.deepEqual(Object.values(matrix['report.view']), [true, true, true, true]);

// 3b) Launcher (UX-01): luôn hiện màn chọn công ty khi đã có hồ sơ, không tự mở công ty gần nhất, không xác thực Install Admin chỉ để chọn/đổi; hành động cấp bản cài cần Install Admin.
assert(!/items\.length === 1 && !items\[0\]\.missing\) return items\[0\]/.test(main), 'không còn lối tắt tự mở khi chỉ có một công ty');
assert(main.includes("'license-status'") && (main.match(/'license-status'/g) || []).length === 1, 'trạng thái giấy phép của mọi công ty lấy bằng MỘT lần chạy helper');
assert(/wanted === 'last'/.test(main), 'mở công ty gần nhất chỉ khi có tham số tường minh');
const launcher = main.slice(main.indexOf('async function runLauncherAction'), main.indexOf('async function startApp'));
for (const required of ["authorizeInstall('company.remove')", "authorizeInstall('license.update')", "authorizeInstall('config.paths')", 'workspaces.relinkCompany(id', 'confirmMst: typed', 'workspaces.reattachCompany(id)', 'workspaces.verifyBinding(entry)', "workspaces.renewal.begin", 'workspaces.assertCompatible(entry, next)']) assert(launcher.includes(required), 'hành động Launcher phải có: ' + required);
assert(!/authorizeInstall\('company\.switch'\)/.test(main), 'đổi/chọn công ty không đòi Install Admin');
const picker = main.slice(main.indexOf('function pickWorkspaceSync'), main.indexOf("let activeWorkspace = {"));
assert(!picker.includes('authorizeInstall'), 'màn chọn công ty không xác thực Install Admin chỉ để chọn');

// 4) Install Admin chỉ xác thực thao tác: không mở phiên, không cấp quyền đọc/ghi dữ liệu công ty, và bị từ chối với quyền không phải INSTALL_AUTH.
(async () => {
  const audit = [];
  const authz = createAuthz({ audit: { append: (e) => audit.push(e) }, installAuth: async () => true });
  assert.equal(authz.current(), null);
  const ok = await authz.authorizeInstall('company.add');
  assert.equal(ok.ok, true); assert.equal(ok.via, 'INSTALL_AUTH');
  assert.equal(authz.current(), null, 'Install Admin không mở phiên hồ sơ');
  assert.equal(authz.can('bất-kỳ', 'report.view'), false, 'Install Admin không cấp quyền đọc dữ liệu');
  for (const permission of ['report.view', 'data.write', 'backup.run', 'company.switch']) {
    const denied = await authz.authorizeInstall(permission);
    assert.equal(denied.ok, false, permission + ' không thuộc cấp bản cài');
  }
  // Phiên Entry/View: mọi quyền nhạy cảm bị từ chối kể cả khi installAuth luôn đúng.
  for (const role of ['entry', 'view']) {
    const sessionAuthz = createAuthz({ audit: { append: () => {} }, installAuth: async () => true });
    const id = sessionAuthz.openSession({ mode: 'account', role, actorId: 'u', companyId: 'c' });
    for (const permission of rolesDenied) assert.equal((await sessionAuthz.authorize(id, permission, { stepUp: async () => true })).ok, false, role + ' bị từ chối ' + permission);
  }
  // Admin công ty không có Install Admin mặc nhiên: cần xác thực quản trị bản cài mỗi lần (không dùng lại ngoài thời hạn ngắn).
  const noInstall = createAuthz({ audit: { append: () => {} } });
  const adminId = noInstall.openSession({ mode: 'account', role: 'admin', actorId: 'a', companyId: 'c' });
  assert.equal((await noInstall.authorize(adminId, 'company.add')).ok, false, 'admin công ty không mặc nhiên là Install Admin');
  console.log('PASS: bề mặt tin cậy — kênh IPC được guard, renderer chỉ gọi kênh guarded, ma trận Entry/View/Admin/Install Admin giữ bất biến.');
})().catch((error) => { console.error(error); process.exit(1); });
