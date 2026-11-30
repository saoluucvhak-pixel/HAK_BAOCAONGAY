// Danh mục không gian dữ liệu theo công ty: mặc định, ghi nhớ, tạo mới, kiểm tra thư mục.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createWorkspaces, folderName } = require('../workspaces');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-ws-'));
const root = path.join(tmp, 'local'), defaultData = path.join(tmp, 'roaming'), docs = path.join(tmp, 'docs');
fs.mkdirSync(defaultData, { recursive: true });
const ws = createWorkspaces({ rootDir: root, defaultDataDir: defaultData, documentsDir: docs });

// Máy chưa có danh mục: đúng một không gian mặc định, dùng chỗ cũ.
let state = ws.list();
assert.equal(state.items.length, 1);
assert.equal(state.items[0].id, 'default');
assert.equal(state.items[0].dataDir, defaultData);
assert.equal(state.items[0].licenseDir, root);

// Ghi nhớ không gian mặc định cùng thông tin công ty.
ws.remember(state.items[0], { TenCty: 'Công ty A', MST: '0100000001' });
state = ws.list();
assert.equal(state.items[0].name, 'Công ty A');
assert.equal(state.lastId, 'default');

// Tên thư mục gợi ý: có MST, bỏ ký tự cấm.
assert.equal(folderName('Cty "A"/B?', '0100.000.001'), '0100000001-Cty AB');
assert.equal(folderName('', ''), 'Cong-ty-moi');
assert.equal(ws.suggestFolder('Công ty B', '0200000002'), path.join(docs, 'HAK', 'BaoCaoNgay', '0200000002-Công ty B'));

// Kiểm tra thư mục.
assert.equal(ws.checkFolder('relative/dir').ok, false);
assert.equal(ws.checkFolder(defaultData).ok, false, 'không dùng thư mục của công ty đang có');
assert.equal(ws.checkFolder(root).ok, false);
const busy = path.join(tmp, 'busy'); fs.mkdirSync(busy); fs.writeFileSync(path.join(busy, 'x.txt'), '1');
assert.equal(ws.checkFolder(busy).ok, false, 'thư mục đã có file');
const asFile = path.join(tmp, 'file.txt'); fs.writeFileSync(asFile, '1');
assert.equal(ws.checkFolder(asFile).ok, false);
assert.equal(ws.checkFolder(path.parse(tmp).root).ok, false, 'ổ gốc');

// Tạo công ty mới: chép giấy phép, ghi danh mục, giữ nguyên công ty cũ.
const lic = path.join(tmp, 'pending.lic'); fs.writeFileSync(lic, 'LICENSE-B');
const target = path.join(docs, 'B');
const made = ws.create({ folder: target, licenseFile: lic, company: { TenCty: 'Công ty B', MST: '0200000002' } });
assert.equal(made.ok, true, made.error);
assert.equal(fs.readFileSync(path.join(target, 'license.haklic'), 'utf8'), 'LICENSE-B');
state = ws.list();
assert.equal(state.items.length, 2);
assert.equal(state.lastId, made.entry.id);
assert.deepEqual(state.items.map((i) => i.name), ['Công ty A', 'Công ty B']);
assert.equal(fs.existsSync(lic), true, 'file nguồn không bị xóa');

// Không tạo lần hai vào cùng thư mục.
assert.equal(ws.create({ folder: target, licenseFile: lic, company: {} }).ok, false);

// Thư mục bị rút (USB): đánh dấu missing, không xóa khỏi danh mục.
fs.rmSync(target, { recursive: true });
state = ws.list();
assert.equal(state.items.find((i) => i.name === 'Công ty B').missing, true);
assert.equal(state.items.find((i) => i.id === 'default').missing, false);

// File danh mục hỏng (chuẩn V3.3 §05): có bản last-known-good thì phục hồi; KHÔNG rơi về "default" âm thầm.
const registryFile = path.join(root, 'companies.json');
fs.writeFileSync(registryFile, '{hỏng');
state = ws.list();
assert.equal(state.error, undefined, 'phục hồi được từ bản dự phòng');
assert.deepEqual(state.items.map((i) => i.name), ['Công ty A', 'Công ty B']);
// Hỏng cả hai: báo lỗi, giữ nguyên file hỏng làm bằng chứng, không tạo danh mục trắng.
fs.writeFileSync(registryFile, '{hỏng');
fs.writeFileSync(path.join(root, 'companies.json.lkg'), '{hỏng');
state = ws.list();
assert.equal(state.error.code, 'RECOVERY_REQUIRED');
assert.equal(state.items.length, 0, 'không mở không gian mặc định khi danh mục hỏng');
assert.equal(fs.readFileSync(registryFile, 'utf8'), '{hỏng');

fs.rmSync(tmp, { recursive: true, force: true });
console.log('OK test-workspaces');
