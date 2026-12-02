// Cấu hình khóa chỉ xem không được lệch khỏi mã nguồn app: khóa giao diện được phép ghi, tên CSDL, và mọi khóa nghiệp vụ phải bị chặn.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { READ_ONLY_CONFIG, installReadOnlyGuard } = require('../readonly-guard');

const src = (file) => fs.readFileSync(path.join(__dirname, '..', '..', 'app', 'src', file), 'utf8');
const constant = (file, name) => {
  const match = new RegExp(name + "\\s*=\\s*'([^']+)'").exec(src(file));
  assert(match, 'Không tìm thấy ' + name + ' trong ' + file);
  return match[1];
};

const theme = constant('components/theme-picker.js', 'THEME_STORAGE_KEY');
const logLevel = constant('services/logger.js', 'STORAGE_KEY');
const offlineDb = constant('services/offline-cache.js', 'DB_NAME');
const loanDb = constant('services/loan-store.js', 'DB_NAME');
assert.deepEqual([...READ_ONLY_CONFIG.allowLocalStorageKeys].sort(), [logLevel, theme].sort(), 'chỉ chủ đề màu và mức log được ghi');
assert.deepEqual(READ_ONLY_CONFIG.allowDatabases, [offlineDb], 'chỉ bộ nhớ đệm offline được ghi');
assert.notEqual(loanDb, offlineDb);
assert(!READ_ONLY_CONFIG.allowDatabases.includes(loanDb), 'CSDL khoản vay bị khóa');

// Mọi khóa dữ liệu của app và các khóa ghi trực tiếp khác đều nằm ngoài danh sách được phép.
const config = src('config/config.js');
const keys = [...config.slice(config.indexOf('STORAGE_KEYS')).split('}')[0].matchAll(/'(baocaongay_[a-z_]+)'/g)].map((m) => m[1]);
assert(keys.length >= 9, 'đọc được các khóa lưu trữ của app: ' + keys.length);
for (const key of [...keys, constant('components/tienvay-summary.js', 'LUYKE_KEY'), constant('services/backup-log.js', 'BACKUP_LOG_KEY')]) {
  assert(!READ_ONLY_CONFIG.allowLocalStorageKeys.includes(key), key + ' phải bị khóa với vai trò chỉ xem');
}

// Hàm khóa phải tự chứa để chuyển qua toString() (không tham chiếu biến ngoài của module).
const source = '(' + installReadOnlyGuard.toString() + ')';
assert.doesNotThrow(() => new Function('"use strict"; return ' + source + ';')());
assert(!/\brequire\b|\bmodule\b|\bREAD_ONLY_CONFIG\b/.test(installReadOnlyGuard.toString()), 'hàm khóa không phụ thuộc module');
console.log('PASS: cấu hình khóa chỉ xem khớp mã nguồn app (khóa giao diện, CSDL, khóa nghiệp vụ, hàm tự chứa).');
