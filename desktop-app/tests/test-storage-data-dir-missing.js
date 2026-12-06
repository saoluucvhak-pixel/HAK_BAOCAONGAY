'use strict';
// STORAGE / TC-18: thư mục dữ liệu của hồ sơ biến mất (rút ổ). Quyết định (workspaces.dataDirDecision, hàm thuần dùng ở main.js): MISSING (DATA_DIR_MISSING), KHÔNG tạo dữ liệu trắng,
// không ghi gì; chỉ khi đang thêm công ty mới mới dùng thư mục mặc định; thư mục có mặt/trùng userData thì dùng nguyên. Kèm: danh mục và binding không tự tạo thư mục thiếu.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { dataDirDecision, createWorkspaces } = require('../workspaces');

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hak-dirmissing-')));
const userData = path.join(tmp, 'userData'); fs.mkdirSync(userData);
const snap = (d) => JSON.stringify(fs.readdirSync(d, { recursive: true }).sort());
const before = snap(tmp);

const gone = path.join(tmp, 'o-dia-rut', 'HAK', 'CongTyA');
assert.deepEqual(dataDirDecision({ dataDir: gone, userDataDir: userData }), { action: 'MISSING', code: 'DATA_DIR_MISSING', dataDir: gone });
assert.equal(fs.existsSync(path.dirname(gone)), false, 'không tạo thư mục (dữ liệu trắng) thay chỗ dữ liệu thật');
assert.equal(snap(tmp), before, 'quyết định không ghi gì vào đĩa');
assert.deepEqual(dataDirDecision({ dataDir: gone, userDataDir: userData, startWithNewWorkspace: true }), { action: 'USE_DEFAULT', dataDir: userData }, 'thêm công ty mới: dùng thư mục mặc định, không dùng hồ sơ mất');
assert.equal(dataDirDecision({ dataDir: userData, userDataDir: userData }).action, 'USE');
assert.equal(dataDirDecision({ dataDir: userData + path.sep, userDataDir: userData }).action, 'USE', 'trùng userData (khác dấu cuối): dùng nguyên');
const present = path.join(tmp, 'co-mat'); fs.mkdirSync(present);
assert.equal(dataDirDecision({ dataDir: present, userDataDir: userData }).action, 'USE');
// Quyết định luôn dựa vào hệ tệp thật: thư mục sau đó bị rút → MISSING; cắm lại → USE (không cần khởi tạo lại).
fs.rmSync(present, { recursive: true });
assert.equal(dataDirDecision({ dataDir: present, userDataDir: userData }).action, 'MISSING');
fs.mkdirSync(present);
assert.equal(dataDirDecision({ dataDir: present, userDataDir: userData }).action, 'USE');
fs.rmSync(present, { recursive: true });

// Công ty đã đăng ký có thư mục dữ liệu bị rút: verifyBinding không tạo thư mục; mở kho không được tạo dữ liệu trắng.
const root = path.join(tmp, 'local'), data = path.join(tmp, 'roaming'), docs = path.join(tmp, 'docs');
fs.mkdirSync(data);
const lic = path.join(tmp, 'p.lic'); fs.writeFileSync(lic, 'LIC');
const ws = createWorkspaces({ rootDir: root, defaultDataDir: data, documentsDir: docs });
const made = ws.create({ folder: path.join(docs, 'A'), licenseFile: lic, company: { TenCty: 'Cty A (gia)', MST: '0100000041' } });
ws.confirmCreate(made.operationId);
const item = ws.registry.snapshot().items[0];
fs.writeFileSync(path.join(item.dataDir, 'du-lieu.txt'), 'THAT');
const moved = item.dataDir + '-rut'; fs.renameSync(item.dataDir, moved);
const after = snap(tmp);
assert.equal(ws.verifyBinding(item).ok, true, 'binding không đọc được thư mục thiếu: không chặn nhầm bằng lỗi lạ');
assert.equal(dataDirDecision({ dataDir: item.dataDir, userDataDir: userData }).action, 'MISSING');
assert.equal(fs.existsSync(item.dataDir), false, 'thư mục dữ liệu của công ty không bị tạo lại trắng');
assert.equal(snap(tmp), after, 'không ghi gì khi thư mục dữ liệu vắng');
fs.renameSync(moved, item.dataDir);
assert.equal(fs.readFileSync(path.join(item.dataDir, 'du-lieu.txt'), 'utf8'), 'THAT', 'cắm lại: dữ liệu thật còn nguyên');
assert.equal(dataDirDecision({ dataDir: item.dataDir, userDataDir: userData }).action, 'USE');

// main.js dùng đúng hàm này (không còn nhánh tự tạo thư mục).
const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
assert.ok(main.includes('dataDirDecision(') && main.includes("decision.action === 'MISSING'") && main.includes('decision.code'), 'main.js dùng dataDirDecision');
const block = main.slice(main.indexOf('dataDirDecision('), main.indexOf('const TEMPLATE_HTML'));
assert.ok(!/mkdirSync/.test(block), 'nhánh dữ liệu thiếu không tạo thư mục');
console.log('PASS: STORAGE DATA_DIR_MISSING — dữ liệu vắng thì dừng, không tạo dữ liệu trắng, không ghi gì; thêm công ty mới dùng mặc định; cắm lại thì dữ liệu thật nguyên vẹn.');
fs.rmSync(tmp, { recursive: true, force: true });
