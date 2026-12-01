// Cấu hình bảo mật tĩnh (V3.3 §09, TC-46, TC-61): CSP chặn iframe/đối tượng/mạng lạ, cửa sổ chính cô lập, phạm vi gói sao lưu không chứa trạng thái bảo mật.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), 'utf8');

// ---- CSP của cả bản web và bản nhúng vào Electron ----
for (const file of [['app', 'index.html'], ['desktop-app', 'app', 'index.html']]) {
  const html = read(...file);
  const csp = /Content-Security-Policy" content="([^"]*)"/.exec(html);
  assert(csp, 'có CSP trong ' + file.join('/'));
  const policy = Object.fromEntries(csp[1].split(';').map((part) => part.trim()).filter(Boolean).map((part) => { const [name, ...values] = part.split(/\s+/); return [name, values]; }));
  for (const directive of ['default-src', 'frame-src', 'object-src', 'base-uri', 'form-action']) {
    assert.deepEqual(policy[directive], ["'none'"], directive + " phải là 'none' (iframe/đối tượng/điều hướng form bị cấm): " + file.join('/'));
  }
  for (const [name, values] of Object.entries(policy)) {
    for (const value of values) assert(!/^(\*|https?:|http:\/\/\*|ws:|wss:)$/.test(value), 'không cho nguồn rộng ' + value + ' trong ' + name);
  }
  assert.deepEqual(policy['connect-src'].filter((value) => /^https?:/.test(value)).sort(), ['https://*.googleusercontent.com', 'https://docs.google.com'], 'chỉ Google Sheets được kết nối ra ngoài');
}

// ---- Cửa sổ chính cô lập ----
const main = read('desktop-app', 'main.js');
for (const flag of ['contextIsolation: true', 'nodeIntegration: false', 'sandbox: true']) assert(main.includes(flag), 'main.js đặt ' + flag);
assert(!/webSecurity:\s*false|allowRunningInsecureContent:\s*true|nodeIntegrationInWorker:\s*true/.test(main), 'không tắt các lớp bảo vệ của trình duyệt nhúng');

// ---- Phạm vi gói sao lưu: chỉ dữ liệu nghiệp vụ + khoản vay, không có giấy phép/tài khoản/đồng hồ/token (TC-46) ----
const config = read('app', 'src', 'config', 'config.js');
const block = config.slice(config.indexOf('STORAGE_KEYS')).split('}')[0];
const keys = [...block.matchAll(/'(baocaongay_[a-z_]+)'/g)].map((match) => match[1]);
assert(keys.length >= 9, 'đọc được các khóa sao lưu: ' + keys.length);
for (const key of keys) assert(!/license|licen|auth|account|clock|token|password|secret|session|credential/i.test(key), 'khóa sao lưu không được chứa trạng thái bảo mật: ' + key);
const restore = read('app', 'src', 'services', 'backup-restore.js');
assert(!/localStorage\.(setItem|removeItem|clear)/.test(restore), 'khôi phục chỉ ghi qua storageService theo danh sách khóa, không ghi tay vào localStorage');
assert(/storageService\.importAll\(/.test(restore), 'khôi phục đi qua storageService.importAll (chỉ các khóa trong danh sách)');
// Tệp bảo mật nằm ngoài vùng dữ liệu trình duyệt: giấy phép/tài khoản/đồng hồ do trợ giúp C# quản lý, không có đường nào đưa chúng vào gói sao lưu.
const backupFolder = read('desktop-app', 'backup-folder.js');
assert(!/license\.haklic|account\.hakaccount|clock\.json/.test(backupFolder), 'thư mục sao lưu không đụng tệp giấy phép/tài khoản/đồng hồ');
// ---- TC-45: MST của đơn vị chủ KHÔNG được dùng để lọc/đối chiếu dữ liệu phiếu cân (MST đối tác khác chủ vẫn hợp lệ) ----
// Hiện chỉ dùng làm giá trị điền sẵn của biểu mẫu ngân hàng/WO (config.js, bank-forms.js, wo-form.js); cột dữ liệu không có MST.
// Nếu sau này có mã dùng MST chủ ở nơi khác (ví dụ lọc hoặc kiểm phiếu cân), test này lỗi để phải xem lại theo V3.3 §07 (không áp MST chủ lên MST đối tác).
const src = path.join(root, 'app', 'src');
const users = [];
(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.js$/.test(entry.name) && !/pdf-fonts\.js$/.test(entry.name) && /maSoThue|\.MST\b|['"]MST['"]/.test(fs.readFileSync(full, 'utf8'))) users.push(path.relative(src, full).split(path.sep).join('/'));
  }
})(src);
assert.deepEqual(users.sort(), ['config/config.js', 'services/export/bank-forms.js', 'services/export/wo-form.js'], 'MST chủ chỉ xuất hiện ở cấu hình và biểu mẫu điền sẵn: ' + users.join(', '));
const columns = read('app', 'src', 'constants', 'columns.js');
assert(!/mst|mã số thuế|ma so thue/i.test(columns), 'cột dữ liệu phiếu cân không có MST nên không có gì để đối chiếu với MST chủ');
// NSIS: cảnh báo của trình dựng bộ cài là lỗi (-WX); mọi tệp chạy ở main phải nằm trong gói (task-registry.js nằm trong "files").
const builder = JSON.parse(read('desktop-app', 'package.json')).build;
assert.equal(builder.nsis.warningsAsErrors, true, 'NSIS phải coi cảnh báo là lỗi');
for (const name of ['main.js', 'preload.js', 'task-registry.js', 'journal.js', 'registry.js', 'workspaces.js', 'authz.js', 'audit.js']) {
  assert(builder.files.includes(name), name + ' phải có trong gói đóng gói');
}
console.log('PASS: cấu hình bảo mật tĩnh — CSP cấm iframe/đối tượng/nguồn rộng, cửa sổ chính cô lập, gói sao lưu không chứa trạng thái bảo mật.');
