// Registry v2 (V3.3 §05): MST, trùng MST, tombstone, atomic/LKG, hỏng, schema, migration v1, đường dẫn, khóa ghi.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRegistry, normalizeMst, canonicalize, SCHEMA_VERSION } = require('../registry');

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hak-reg-')));
const PRODUCT = 'com.hakgroup.baocaongay';
let n = 0;
const fresh = (options = {}) => {
  const root = path.join(tmp, 'root' + ++n);
  return { root, reg: createRegistry({ rootDir: root, productId: PRODUCT, ...options }), file: path.join(root, 'companies.json') };
};
const throwsCode = (fn, code) => assert.throws(fn, (error) => error.code === code, 'phải ném ' + code);
const throwsAny = (fn, codes) => assert.throws(fn, (error) => codes.includes(error.code), 'phải ném một trong ' + codes.join('/'));
const dir = (name) => path.join(tmp, 'data', name + ++n);

// ---- TC-03: MST ----
assert.equal(normalizeMst('0401447476'), '0401447476');
assert.equal(normalizeMst(' 0401447476-001 '), '0401447476-001');
assert.equal(normalizeMst('0401447476001'), '0401447476-001', '13 số liền → 10-3');
for (const bad of ['040144747', '0401447476-01', '0401447476/001', '04014474760011', '../0401447476', 'abc', '', '0401447476 001']) throwsCode(() => normalizeMst(bad), 'INVALID_MST');
throwsCode(() => normalizeMst(401447476), 'INVALID_MST'); // kiểu số mất số 0 đầu

// ---- Thêm hồ sơ, DUPLICATE_MST (cả 10-3 và 13 số), schema ----
{
  const { reg, file } = fresh();
  const a = reg.add({ mst: '0100000001', ten: 'A', dataDir: dir('a') });
  assert.equal(a.mst, '0100000001');
  assert.match(a.databaseId, /^[0-9a-f-]{36}$/);
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(saved.schemaVersion, SCHEMA_VERSION);
  assert.equal(saved.productId, PRODUCT);
  assert.equal(saved.defaultId, a.id);
  reg.add({ mst: '0100000001-001', ten: 'A chi nhánh', dataDir: dir('a1') });
  throwsCode(() => reg.add({ mst: '0100000001001', ten: 'trùng', dataDir: dir('x') }), 'DUPLICATE_MST');
  throwsCode(() => reg.add({ mst: '0100000001', ten: 'trùng', dataDir: dir('x') }), 'DUPLICATE_MST');
  throwsCode(() => reg.add({ mst: 'xx', ten: 'sai', dataDir: dir('x') }), 'INVALID_MST');
  assert.equal(reg.snapshot().items.length, 2, 'lỗi không để lại hồ sơ dở');
}

// ---- Gỡ → tombstone → trùng MST; đăng ký lại đúng identity ----
{
  const { reg } = fresh();
  const a = reg.add({ mst: '0100000002', ten: 'B', dataDir: dir('b') });
  throwsCode(() => reg.remove(a.id, { confirmMst: '0999999999' }), 'MST_MISMATCH');
  assert.equal(reg.snapshot().items.length, 1, 'gõ sai MST không gỡ');
  fs.mkdirSync(a.dataDir, { recursive: true }); fs.writeFileSync(path.join(a.dataDir, 'du-lieu.txt'), 'giữ');
  reg.remove(a.id, { confirmMst: '0100000002' });
  let state = reg.snapshot();
  assert.equal(state.items.length, 0);
  assert.equal(state.removed[0].databaseId, a.databaseId);
  assert.equal(fs.readFileSync(path.join(a.dataDir, 'du-lieu.txt'), 'utf8'), 'giữ', 'gỡ không xóa dữ liệu');
  throwsCode(() => reg.add({ mst: '0100000002', ten: 'B2', dataDir: dir('b2') }), 'DUPLICATE_MST');
  throwsCode(() => reg.add({ mst: '0100000003', ten: 'C', dataDir: a.dataDir }), 'DATA_DIR_CONFLICT'); // đường dẫn tombstone không cấp lại
  const back = reg.reattach(a.id);
  assert.equal(back.databaseId, a.databaseId, 'giữ nguyên databaseId');
  assert.equal(back.dataDir, a.dataDir);
  state = reg.snapshot();
  assert.deepEqual([state.items.length, state.removed.length], [1, 0]);
}

// ---- TC-39: file hỏng → LKG; hỏng cả hai → RECOVERY_REQUIRED và KHÔNG ghi đè ----
{
  const { reg, file, root } = fresh();
  reg.add({ mst: '0100000004', ten: 'D', dataDir: dir('d') });
  reg.add({ mst: '0100000005', ten: 'E', dataDir: dir('e') }); // lần ghi thứ hai tạo LKG chứa D
  fs.writeFileSync(file, '{"schemaVersion":2,');
  const state = reg.snapshot();
  assert.ok(state.items.length >= 1, 'phục hồi từ bản dự phòng');
  assert.ok(fs.readdirSync(root).some((f) => f.startsWith('companies.json.corrupt-')), 'giữ bằng chứng file hỏng');
  fs.writeFileSync(file, 'rác');
  fs.writeFileSync(path.join(root, 'companies.json.lkg'), 'rác');
  throwsCode(() => reg.snapshot(), 'RECOVERY_REQUIRED');
  throwsCode(() => reg.add({ mst: '0100000006', ten: 'F', dataDir: dir('f') }), 'RECOVERY_REQUIRED');
  assert.equal(fs.readFileSync(file, 'utf8'), 'rác', 'không ghi đè/không tạo registry rỗng');
}

// ---- File mất nhưng còn LKG → khôi phục; mất hẳn (cài mới) → rỗng hợp lệ ----
{
  const { reg, file } = fresh();
  assert.equal(reg.snapshot().items.length, 0);
  assert.equal(fs.existsSync(file), false, 'cài mới chỉ đọc không tạo file');
  reg.add({ mst: '0100000007', ten: 'G', dataDir: dir('g') });
  reg.add({ mst: '0100000008', ten: 'H', dataDir: dir('h') });
  fs.rmSync(file);
  assert.ok(reg.snapshot().items.length >= 1);
}

// ---- Schema mới hơn / product khác: từ chối, không ghi ----
{
  const { reg, file, root } = fresh();
  fs.mkdirSync(root, { recursive: true });
  const newer = JSON.stringify({ schemaVersion: 3, productId: PRODUCT, items: [], removed: [] });
  fs.writeFileSync(file, newer);
  throwsCode(() => reg.snapshot(), 'SCHEMA_INCOMPATIBLE');
  throwsCode(() => reg.add({ mst: '0100000009', ten: 'I', dataDir: dir('i') }), 'SCHEMA_INCOMPATIBLE');
  assert.equal(fs.readFileSync(file, 'utf8'), newer);
  fs.writeFileSync(file, JSON.stringify({ schemaVersion: 2, productId: 'com.hakgroup.khac', defaultId: null, lastUsedId: null, items: [], removed: [] }));
  throwsCode(() => reg.snapshot(), 'PRODUCT_MISMATCH');
}

// ---- TC-15: migration v1 lặp lại không nhân bản; MST sai/trùng vào recovery; giữ file v1 ----
{
  const { reg, root, file } = fresh();
  fs.mkdirSync(root, { recursive: true });
  const v1 = {
    version: 1, lastId: 'ws-2',
    items: [
      { id: 'default', name: 'Cty 1', mst: '0100000010', dataDir: dir('v1a'), licenseDir: root, lastOpened: '2026-01-01T00:00:00.000Z' },
      { id: 'ws-2', name: 'Cty 2', mst: '0100000010', dataDir: dir('v1b'), licenseDir: dir('v1b'), lastOpened: '' },
      { id: 'ws-3', name: 'Cty 3', mst: '12345', dataDir: dir('v1c'), licenseDir: dir('v1c'), lastOpened: '' },
      { id: 'ws-4', name: 'Cty 4', mst: '', dataDir: dir('v1d'), licenseDir: dir('v1d'), lastOpened: '' },
    ],
  };
  const v1Text = JSON.stringify(v1);
  fs.writeFileSync(path.join(root, 'workspaces.json'), v1Text);
  const first = reg.snapshot();
  assert.equal(first.items.length, 4, 'không mất hồ sơ');
  assert.equal(first.items[0].mst, '0100000010');
  assert.equal(first.items[1].lifecycle, 'recovery_required');
  assert.match(first.items[1].note, /^DUPLICATE_MST/);
  assert.equal(first.items[2].lifecycle, 'recovery_required');
  assert.match(first.items[2].note, /^INVALID_MST/);
  assert.equal(first.items[3].mst, null);
  assert.equal(first.items[3].lifecycle, 'registered', 'chưa có MST không phải lỗi, không tự gán');
  assert.equal(first.lastUsedId, 'ws-2');
  assert.equal(fs.readFileSync(path.join(root, 'workspaces.json'), 'utf8'), v1Text, 'giữ nguyên file v1');
  const ids = first.items.map((i) => i.databaseId);
  const second = createRegistry({ rootDir: root, productId: PRODUCT }).snapshot();
  assert.deepEqual(second.items.map((i) => i.databaseId), ids, 'chạy lại không đổi/không nhân bản');
  fs.rmSync(file); fs.rmSync(path.join(root, 'companies.json.lkg'), { force: true });
  assert.equal(createRegistry({ rootDir: root, productId: PRODUCT }).snapshot().items.length, 4, 'migrate lại từ v1 vẫn đủ hồ sơ');
}

// ---- upsertKnown: MST_MISMATCH, DUPLICATE_MST, MST sai vào recovery ----
{
  const { reg } = fresh();
  const dataDir = dir('u');
  reg.upsertKnown({ id: 'default', ten: 'U', mst: '', dataDir, licenseDir: dataDir });
  reg.upsertKnown({ id: 'default', ten: 'U', mst: '0100000011', dataDir, licenseDir: dataDir });
  throwsCode(() => reg.upsertKnown({ id: 'default', ten: 'U', mst: '0100000012', dataDir, licenseDir: dataDir }), 'MST_MISMATCH');
  const other = dir('u2');
  throwsCode(() => reg.upsertKnown({ id: 'x', ten: 'X', mst: '0100000011', dataDir: other, licenseDir: other }), 'DUPLICATE_MST');
  assert.equal(reg.snapshot().items.length, 1);
  reg.upsertKnown({ id: 'y', ten: 'Y', mst: 'sai', dataDir: other, licenseDir: other });
  const y = reg.snapshot().items.find((i) => i.id === 'y');
  assert.equal(y.lifecycle, 'recovery_required');
  assert.equal(y.mst, null, 'không sửa âm thầm');
}

// ---- TC-20/21: đường dẫn ----
{
  const { reg } = fresh({ reserved: () => [{ id: 'default', dirs: [path.join(tmp, 'sys')] }] });
  const base = dir('p');
  reg.add({ mst: '0100000020', ten: 'P', dataDir: base });
  throwsCode(() => reg.add({ mst: '0100000021', ten: 'Q', dataDir: path.join(base, 'con') }), 'DATA_DIR_CONFLICT');
  throwsCode(() => reg.add({ mst: '0100000021', ten: 'Q', dataDir: path.dirname(base) }), 'DATA_DIR_CONFLICT');
  throwsCode(() => reg.add({ mst: '0100000021', ten: 'Q', dataDir: base }), 'DATA_DIR_CONFLICT');
  throwsCode(() => reg.add({ mst: '0100000021', ten: 'Q', dataDir: path.join(tmp, 'sys', 'z') }), 'DATA_DIR_CONFLICT');
  throwsCode(() => reg.add({ mst: '0100000021', ten: 'Q', dataDir: path.parse(tmp).root }), 'DATA_DIR_CONFLICT');
  throwsCode(() => reg.add({ mst: '0100000021', ten: 'Q', dataDir: base + path.sep + '..' + path.sep + 'q' }), 'PATH_INVALID');
  throwsCode(() => reg.add({ mst: '0100000021', ten: 'Q', dataDir: 'tuong-doi/q' }), 'PATH_INVALID');
  throwsCode(() => reg.add({ mst: '0100000021', ten: 'Q', dataDir: base + '\0x' }), 'PATH_INVALID');
  if (process.platform !== 'win32') {
    const link = path.join(tmp, 'link' + ++n);
    fs.symlinkSync(base, link);
    throwsCode(() => reg.add({ mst: '0100000021', ten: 'Q', dataDir: path.join(link, 'x') }), 'PATH_INVALID');
    throwsCode(() => canonicalize(link), 'PATH_INVALID');
  } else {
    throwsCode(() => canonicalize('\\\\server\\share\\x'), 'PATH_INVALID');
  }
  // backup: mặc định <data>/backups hợp lệ; trùng/chứa data hoặc nằm trong data ngoài mặc định thì từ chối; backup ngoài chồng hồ sơ khác thì từ chối.
  const d2 = dir('p');
  const ok = reg.add({ mst: '0100000022', ten: 'R', dataDir: d2, backupDir: path.join(d2, 'backups') });
  assert.equal(ok.backupDir, path.join(d2, 'backups'));
  const d3 = dir('p');
  throwsCode(() => reg.add({ mst: '0100000023', ten: 'S', dataDir: d3, backupDir: d3 }), 'DATA_DIR_CONFLICT');
  throwsCode(() => reg.add({ mst: '0100000023', ten: 'S', dataDir: d3, backupDir: path.join(d3, 'khac') }), 'DATA_DIR_CONFLICT');
  throwsCode(() => reg.add({ mst: '0100000023', ten: 'S', dataDir: d3, backupDir: base }), 'DATA_DIR_CONFLICT');
  // Kiểm lại ngay trước ghi: thư mục bị thay bằng symlink sau khi đăng ký → từ chối.
  if (process.platform !== 'win32') {
    const swapped = reg.snapshot().items.find((i) => i.dataDir === d2);
    assert.equal(reg.revalidate(swapped.id), true);
    fs.rmSync(d2, { recursive: true, force: true });
    fs.symlinkSync(base, d2);
    throwsCode(() => reg.revalidate(swapped.id), 'PATH_INVALID');
  }
}

// ---- TC-20/21: thư mục sao lưu do người dùng chọn ----
{
  const { reg } = fresh({ reserved: () => [{ id: 'default', dirs: [path.join(tmp, 'sys')] }] });
  const a = reg.add({ mst: '0100000060', ten: 'A', dataDir: dir('bk') });
  const b = reg.add({ mst: '0100000061', ten: 'B', dataDir: dir('bk') });
  fs.mkdirSync(a.dataDir, { recursive: true }); fs.mkdirSync(b.dataDir, { recursive: true });
  const own = path.join(a.dataDir, 'backups');
  assert.equal(reg.checkBackupFolder(a.id, own, { persist: true }), own, '<dataDir>/backups mặc định của chính hồ sơ hợp lệ');
  assert.equal(reg.snapshot().items.find((i) => i.id === a.id).backupDir, own, 'đã ghi vào hồ sơ');
  throwsCode(() => reg.checkBackupFolder(a.id, a.dataDir), 'DATA_DIR_CONFLICT');                            // trùng thư mục dữ liệu
  throwsCode(() => reg.checkBackupFolder(a.id, path.dirname(a.dataDir)), 'DATA_DIR_CONFLICT');              // chứa thư mục dữ liệu
  throwsCode(() => reg.checkBackupFolder(a.id, path.join(a.dataDir, 'khac')), 'DATA_DIR_CONFLICT');         // nằm trong dữ liệu, ngoài mặc định
  throwsCode(() => reg.checkBackupFolder(b.id, path.join(a.dataDir, 'backups')), 'DATA_DIR_CONFLICT');      // B chọn đúng thư mục sao lưu của A
  throwsCode(() => reg.checkBackupFolder(b.id, path.join(a.dataDir, 'x')), 'DATA_DIR_CONFLICT');            // B chọn trong dữ liệu của A
  throwsCode(() => reg.checkBackupFolder(b.id, path.join(tmp, 'sys', 'z')), 'DATA_DIR_CONFLICT');           // thư mục hệ thống/ứng dụng
  throwsCode(() => reg.checkBackupFolder(b.id, 'tuong-doi'), 'PATH_INVALID');
  throwsCode(() => reg.checkBackupFolder(b.id, b.dataDir + path.sep + '..' + path.sep + 'x'), 'PATH_INVALID');
  throwsCode(() => reg.checkBackupFolder('khong-co', own), 'RECOVERY_REQUIRED');
  const outside = path.join(tmp, 'ngoai-sao-luu' + ++n);
  assert.equal(reg.checkBackupFolder(b.id, outside, { persist: true }), outside, 'thư mục riêng ngoài mọi hồ sơ hợp lệ');
  throwsCode(() => reg.checkBackupFolder(a.id, outside), 'DATA_DIR_CONFLICT');                              // A không dùng chung với B
  throwsCode(() => reg.checkBackupFolder(a.id, path.join(outside, 'con')), 'DATA_DIR_CONFLICT');
  assert.equal(reg.snapshot().items.find((i) => i.id === b.id).backupDir, outside);
  if (process.platform !== 'win32') {
    const link = path.join(tmp, 'link-sao-luu' + ++n);
    fs.mkdirSync(outside, { recursive: true });
    fs.symlinkSync(outside, link);
    throwsCode(() => reg.checkBackupFolder(a.id, link), 'PATH_INVALID');                                    // symlink/junction
  } else {
    // UNC: dữ liệu công ty không được ở thư mục mạng; thư mục sao lưu được phép nhưng phải đọc được thật (máy chủ không tồn tại → từ chối, không đoán).
    const unc = '\\\\server-khong-ton-tai\\share\\sao-luu';
    assert.throws(() => canonicalize(unc), (error) => error.code === 'PATH_INVALID' && /UNC/.test(error.message), 'không cho UNC làm thư mục dữ liệu');
    assert.throws(() => canonicalize(unc, { allowUnc: true }), (error) => error.code === 'PATH_INVALID' && /Không đọc được/.test(error.message), 'UNC sao lưu không xác minh được thì fail closed');
    throwsCode(() => reg.checkBackupFolder(b.id, unc), 'PATH_INVALID');
  }
  // Gỡ A: tombstone giữ đường dẫn sao lưu, B không được chọn trùng.
  reg.remove(a.id, { confirmMst: '0100000060' });
  throwsCode(() => reg.checkBackupFolder(b.id, own), 'DATA_DIR_CONFLICT');
}

// ---- CREATE_NEW: thư mục có file bị từ chối ----
{
  const { reg } = fresh();
  const busy = dir('busy');
  fs.mkdirSync(busy, { recursive: true }); fs.writeFileSync(path.join(busy, 'x'), '1');
  throwsCode(() => reg.add({ mst: '0100000030', ten: 'T', dataDir: busy }), 'DATA_DIR_CONFLICT');
  assert.equal(reg.add({ mst: '0100000030', ten: 'T', dataDir: busy, operation: 'ATTACH_EXISTING' }).mst, '0100000030');
}

// ---- Khóa ghi: khóa đang giữ → DATA_LOCKED, không hỏng file; khóa cũ bị bỏ qua; temp mồ côi không gây hại ----
{
  const { reg, root, file } = fresh();
  reg.add({ mst: '0100000040', ten: 'L', dataDir: dir('l') });
  const before = fs.readFileSync(file, 'utf8');
  const lock = path.join(root, 'companies.json.lock');
  fs.writeFileSync(lock, '1');
  throwsCode(() => reg.add({ mst: '0100000041', ten: 'M', dataDir: dir('m') }), 'DATA_LOCKED');
  assert.equal(fs.readFileSync(file, 'utf8'), before);
  // BC-SEC03: giao dịch dài của tiến trình CÒN SỐNG không bị chiếm khóa dù quá 30 giây; chỉ khi tiến trình giữ khóa đã chết (hoặc quá 10 phút).
  fs.writeFileSync(lock, process.pid + ':song');
  const old = new Date(Date.now() - 60000);
  fs.utimesSync(lock, old, old);
  throwsCode(() => reg.add({ mst: '0100000041', ten: 'M', dataDir: dir('m') }), 'DATA_LOCKED');
  assert.equal(fs.readFileSync(lock, 'utf8'), process.pid + ':song', 'khóa của tiến trình còn sống giữ nguyên');
  fs.writeFileSync(lock, '2147483646:da-chet');   // pid không tồn tại
  fs.utimesSync(lock, old, old);
  reg.add({ mst: '0100000041', ten: 'M', dataDir: dir('m') });
  assert.equal(fs.existsSync(lock), false, 'giải phóng khóa');
  // Không có trần thời gian cứng (BC-R01): chủ khóa còn sống không bị chiếm dù khóa đã cũ hàng giờ.
  fs.writeFileSync(lock, process.pid + ':song-lau');
  const ancient = new Date(Date.now() - 3 * 3600 * 1000);
  fs.utimesSync(lock, ancient, ancient);
  throwsCode(() => reg.add({ mst: '0100000043', ten: 'Q', dataDir: dir('q') }), 'DATA_LOCKED');
  assert.equal(fs.readFileSync(lock, 'utf8'), process.pid + ':song-lau');
  fs.rmSync(lock);
  fs.writeFileSync(file + '.tmp-999-dead', '{dở dang'); // crash giữa chừng khi ghi temp
  assert.equal(reg.snapshot().items.length, 2, 'temp mồ côi không ảnh hưởng');
}

// ---- Chỉ nhả khóa do chính mình giữ: giao dịch chậm bị chiếm khóa thì khóa của tiến trình khác phải còn nguyên ----
{
  let lockPath = '';
  const { reg, root } = fresh({ reserved: () => {
    // Giữa giao dịch, tiến trình khác coi khóa là cũ và chiếm khóa (tệp khóa nay mang mã của họ).
    fs.writeFileSync(lockPath, '4242:tien-trinh-khac');
    return [];
  } });
  lockPath = path.join(root, 'companies.json.lock');
  throwsCode(() => reg.add({ mst: '0100000060', ten: 'P', dataDir: dir('p') }), 'LOCK_LOST');   // mất khóa: không được commit
  assert.equal(fs.existsSync(path.join(root, 'companies.json')), false, 'không ghi danh mục khi đã mất khóa');
  assert.equal(fs.existsSync(lockPath), true, 'không xóa khóa của tiến trình khác');
  assert.equal(fs.readFileSync(lockPath, 'utf8'), '4242:tien-trinh-khac');
  fs.rmSync(lockPath);
}

// ---- Khóa giải phóng cả khi thao tác lỗi ----
{
  const { reg, root } = fresh();
  throwsCode(() => reg.add({ mst: 'sai', ten: 'N', dataDir: dir('n') }), 'INVALID_MST');
  throwsCode(() => reg.remove('khong-co', { confirmMst: '0100000050' }), 'RECOVERY_REQUIRED');
  assert.equal(fs.existsSync(path.join(root, 'companies.json.lock')), false);
}

// ---- TC-21 (CHỈ chạy trên Windows thật: job desktop-windows-tests/desktop-storage-windows): junction và phân biệt hoa/thường ----
// Trên Linux khối này bị bỏ qua; ghi nhận ở docs/evidence/audit-A.md là bằng chứng Windows CHƯA chạy cho tới khi CI Windows xanh trên SHA chứa khối này.
if (process.platform === 'win32') {
  const { reg } = fresh();
  const base = dir('jn');
  fs.mkdirSync(base, { recursive: true });
  const first = reg.add({ mst: '0100000070', ten: 'J', dataDir: base });
  // Junction (reparse point) trỏ vào thư mục dữ liệu: không đi qua được, kể cả đường dẫn con chưa tồn tại.
  const junction = path.join(tmp, 'junction' + ++n);
  fs.symlinkSync(base, junction, 'junction');
  throwsCode(() => canonicalize(junction), 'PATH_INVALID');
  throwsCode(() => reg.add({ mst: '0100000071', ten: 'K', dataDir: path.join(junction, 'x') }), 'PATH_INVALID');
  throwsCode(() => reg.checkBackupFolder(first.id, junction), 'PATH_INVALID');
  // Junction treo (đích đã bị xóa) vẫn bị từ chối.
  const gone = dir('gone');
  fs.mkdirSync(gone);
  const hanging = path.join(tmp, 'junction-treo' + ++n);
  fs.symlinkSync(gone, hanging, 'junction');
  fs.rmdirSync(gone);
  throwsCode(() => canonicalize(hanging), 'PATH_INVALID');
  // Thư mục dữ liệu đã đăng ký bị thay bằng junction sau đó: kiểm lại trước ghi phải từ chối.
  const swapDir = dir('swap');
  const swapped = reg.add({ mst: '0100000072', ten: 'S', dataDir: swapDir });
  fs.mkdirSync(swapDir, { recursive: true });
  assert.equal(reg.revalidate(swapped.id), true);
  fs.rmSync(swapDir, { recursive: true, force: true });
  fs.symlinkSync(base, swapDir, 'junction');
  throwsCode(() => reg.revalidate(swapped.id), 'PATH_INVALID');
  // Phân biệt hoa/thường (Windows thật: cách viết khác hoa/thường bị từ chối — DATA_DIR_CONFLICT hoặc PATH_INVALID; điều quan trọng là KHÔNG được chấp nhận): Windows không phân biệt, cùng một thư mục viết khác hoa/thường vẫn là trùng/chồng lấn.
  const upper = base.toUpperCase();
  assert.notEqual(upper, base, 'đường dẫn thử phải khác về hoa/thường');
  assert.equal(fs.existsSync(upper), true, 'Windows phải coi hai cách viết là cùng một thư mục');
  throwsAny(() => reg.add({ mst: '0100000073', ten: 'U', dataDir: upper }), ['DATA_DIR_CONFLICT', 'PATH_INVALID']);
  throwsAny(() => reg.add({ mst: '0100000073', ten: 'U', dataDir: path.join(upper, 'CON-MOI') }), ['DATA_DIR_CONFLICT', 'PATH_INVALID']);
  throwsAny(() => reg.checkBackupFolder(swapped.id, path.join(base.toLowerCase(), 'sao-luu')), ['DATA_DIR_CONFLICT', 'PATH_INVALID']);
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log('PASS: registry v2 — MST, trùng MST, tombstone, LKG, hỏng/schema, migration v1, đường dẫn, khóa ghi.');
