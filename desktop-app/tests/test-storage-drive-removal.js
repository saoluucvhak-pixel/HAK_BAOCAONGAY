'use strict';
// Rà soát nhóm A (docs/evidence/audit-A.md) — TC-18 với Ổ ĐĨA BIẾN MẤT THẬT (Windows CI): test-storage-vhd.ps1 gắn một VHD NTFS, chạy pha `prepare` (tạo hồ sơ công ty trên ổ đó),
// THÁO ổ (diskpart detach vdisk), chạy pha `missing`, GẮN lại ổ rồi chạy pha `back`. Các pha là tiến trình Node riêng (như khởi động lại ứng dụng).
//   missing: danh mục vẫn giữ hồ sơ, list() báo missing, dataDirDecision = MISSING/DATA_DIR_MISSING, không tạo dữ liệu trắng ở bất kỳ đâu (kể cả thư mục mặc định/ổ cũ),
//            không có giao dịch treo, danh mục không đổi byte; thêm công ty mới thì vẫn dùng thư mục mặc định (không chặn việc dùng ứng dụng).
//   back:    cùng dữ liệu nguyên từng byte, missing=false, binding verified, không cần khởi tạo lại.
// Dùng: node test-storage-drive-removal.js <prepare|missing|back> <thư mục gốc ổ, ví dụ Y:\> <thư mục trạng thái>
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { createWorkspaces, dataDirDecision } = require('../workspaces');

const [phase, volume, stateDir] = process.argv.slice(2);
assert.ok(['prepare', 'missing', 'back'].includes(phase) && volume && stateDir, 'Cách dùng: <prepare|missing|back> <ổ> <thư mục trạng thái>');
const root = path.join(stateDir, 'local'), defaultData = path.join(stateDir, 'roaming'), docs = path.join(stateDir, 'docs');
const open = () => createWorkspaces({ rootDir: root, defaultDataDir: defaultData, documentsDir: docs });
const stateFile = path.join(stateDir, 'state.json');
const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const listing = (dir) => JSON.stringify(fs.readdirSync(dir, { recursive: true }).map(String).sort());

if (phase === 'prepare') {
  fs.mkdirSync(defaultData, { recursive: true });
  const license = path.join(stateDir, 'p.lic'); fs.writeFileSync(license, 'GIAY-PHEP-THAT');
  const folder = path.join(volume, 'hak-removal', 'CongTyA');
  const ws = open();
  const made = ws.create({ folder, licenseFile: license, company: { TenCty: 'Cty rut o (gia)', MST: '0100000081' } });
  assert.equal(made.ok, true, made.error);
  ws.confirmCreate(made.operationId);
  fs.writeFileSync(path.join(folder, 'du-lieu.txt'), 'DU-LIEU-THAT-TREN-O-RUT');
  const state = { id: made.entry.id, folder, data: sha(path.join(folder, 'du-lieu.txt')), license: sha(path.join(folder, 'license.haklic')), binding: sha(path.join(folder, 'hak-binding.json')),
    registry: sha(path.join(root, 'companies.json')) };
  fs.writeFileSync(stateFile, JSON.stringify(state));
  assert.equal(ws.list().items.find((i) => i.id === state.id).missing, false, 'khi ổ còn: không missing');
  console.log('prepare: hồ sơ ' + state.id + ' tạo trên ' + folder);
} else {
  const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  const ws = open();
  const item = ws.list().items.find((i) => i.id === state.id);
  assert.ok(item, 'hồ sơ vẫn trong danh mục');
  if (phase === 'missing') {
    assert.equal(fs.existsSync(volume), false, 'ổ đã bị tháo thật: ' + volume);
    assert.equal(item.missing, true, 'list() phải báo missing khi ổ biến mất');
    assert.deepEqual(dataDirDecision({ dataDir: item.dataDir, userDataDir: defaultData }), { action: 'MISSING', code: 'DATA_DIR_MISSING', dataDir: item.dataDir }, 'dừng và báo DATA_DIR_MISSING');
    assert.equal(fs.existsSync(item.dataDir), false, 'không tạo dữ liệu trắng thay chỗ');
    assert.equal(fs.existsSync(volume), false, 'không có gì tạo lại ổ/thư mục gốc');
    assert.equal(sha(path.join(root, 'companies.json')), state.registry, 'danh mục không đổi byte khi ổ vắng');
    assert.deepEqual(ws.recover(), { ok: true, results: [] }, 'không có giao dịch treo');
    assert.equal(listing(defaultData), '[]', 'không tạo dữ liệu trắng ở thư mục mặc định');
    assert.equal(dataDirDecision({ dataDir: item.dataDir, userDataDir: defaultData, startWithNewWorkspace: true }).action, 'USE_DEFAULT', 'thêm công ty mới vẫn dùng được thư mục mặc định');
    console.log('missing: ổ bị tháo; hồ sơ giữ trong danh mục, báo DATA_DIR_MISSING, không tạo dữ liệu trắng, danh mục nguyên byte');
  } else {
    assert.equal(fs.existsSync(state.folder), true, 'ổ đã gắn lại: thư mục dữ liệu có mặt');
    assert.equal(item.missing, false, 'gắn lại: hết missing');
    assert.equal(dataDirDecision({ dataDir: item.dataDir, userDataDir: defaultData }).action, 'USE');
    assert.equal(sha(path.join(state.folder, 'du-lieu.txt')), state.data, 'dữ liệu nguyên từng byte sau khi rút/cắm lại ổ');
    assert.equal(sha(path.join(state.folder, 'license.haklic')), state.license, 'giấy phép nguyên byte');
    assert.equal(sha(path.join(state.folder, 'hak-binding.json')), state.binding, 'binding nguyên byte');
    assert.deepEqual(ws.verifyBinding(item), { ok: true, state: 'verified' });
    assert.equal(sha(path.join(root, 'companies.json')), state.registry, 'danh mục nguyên byte');
    console.log('back: gắn lại ổ — dữ liệu, giấy phép, binding và danh mục nguyên byte; mở lại được không cần khởi tạo');
  }
}
