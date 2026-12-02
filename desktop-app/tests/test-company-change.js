// So sánh thông tin công ty trong giấy phép HAK với thông tin công ty cũ đang lưu, và tách dữ liệu cũ (không xóa).
// Chạy: node desktop-app/tests/test-company-change.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { assess, describe, splitOldData, normalizeMst, fullMst, assessLegacyBinding } = require('../company-change.js');

const A = { TenCty: 'Công ty A', MST: '0401234567', DiaChi: '1 Lê Lợi', SDT: '0905000111' };

// --- assess
assert.equal(assess(null, A).kind, 'first', 'chưa có cấu hình cũ: cài lần đầu, không cảnh báo');
assert.equal(assess({}, A).kind, 'first', 'cấu hình cũ rỗng như chưa có');
assert.equal(assess(A, { ...A }).kind, 'same');
assert.equal(assess(A, { ...A, TenCty: '  Công ty A  ', DiaChi: '1  Lê Lợi' }).kind, 'same', 'khác khoảng trắng không tính');
assert.equal(assess(A, { ...A, MST: '0401-234 567' }).kind, 'mst-changed', 'MST sai định dạng (dấu cách/gạch sai chỗ) không được coi là cùng MST: fail closed');
for (const bad of ['0401.234.567', '0401234567 001', '0401234567-01', '0401234567--001', '040123456', '04012345678', ' ', 'abcdefghij', '0401234567-0011']) {
  if (bad.trim()) assert.equal(assess(A, { ...A, MST: bad }).kind, 'mst-changed', 'MST mới sai định dạng: ' + bad);
  assert.equal(fullMst(bad), null, 'fullMst nghiêm ngặt: ' + bad);
  if (bad.trim()) assert.equal(assess({ ...A, MST: bad }, { ...A, MST: bad }).kind, 'mst-changed', 'cả cũ và mới cùng sai định dạng vẫn không được bỏ qua: ' + bad);
}
assert.equal(fullMst('0401234567'), '0401234567'); assert.equal(fullMst('0401234567001'), '0401234567-001'); assert.equal(fullMst('0401234567-001'), '0401234567-001'); assert.equal(fullMst(' 0401234567 '), '0401234567', 'chỉ cắt khoảng trắng hai đầu');
assert.equal(fullMst('0012345678'), '0012345678', 'bảo toàn số 0 đầu'); assert.equal(fullMst(401234567), null, 'phải là chuỗi');
assert.equal(normalizeMst(' 0401.234.567-001 '), '0401234567001');
assert.equal(normalizeMst('ab12'), 'AB12', 'không phân biệt hoa thường');
const branch = assess(A, { ...A, MST: '0401234567-001' });
assert.equal(branch.kind, 'mst-changed', 'chi nhánh (khác MST đầy đủ) KHÔNG cùng chủ sở hữu dữ liệu với trụ sở: phải tạo hồ sơ riêng');
assert.equal(assess({ ...A, MST: '0401234567001' }, { ...A, MST: '0401234567-001' }).kind, 'same', '13 số liền và dạng 10-3 là cùng MST đầy đủ');
assert.equal(assess({ ...A, MST: '0401234567-001' }, { ...A, MST: '0401234567' }).kind, 'mst-changed', 'chi nhánh khác trụ sở theo cả hai chiều');
assert.equal(assess({ ...A, MST: '0401234567-001' }, { ...A, MST: '0401234567-002' }).kind, 'mst-changed', 'hai chi nhánh khác nhau');
assert.equal(assess(A, { ...A, MST: '04012345' }).kind, 'mst-changed', 'MST sai định dạng: fail closed');
assert.equal(fullMst('0401 234 567-001'), null, 'khoảng trắng giữa các chữ số không hợp lệ'); assert.equal(fullMst('0401234'), null);
assert.equal(assess({ TenCty: 'Công ty A' }, { ...A, TenCty: 'Công ty B' }).kind, 'mst-changed', 'cũ chưa có MST nhưng tên công ty khác hẳn: cho tách');

const other = assess(A, { ...A, TenCty: 'Công ty B', MST: '0309999999' });
assert.equal(other.kind, 'mst-changed');
assert.equal(other.oldMst, '0401234567'); assert.equal(other.newMst, '0309999999');
assert.equal(other.oldName, 'Công ty A'); assert.equal(other.newName, 'Công ty B');

assert.equal(assess({ ...A, MST: '' }, A).kind, 'mst-added', 'dữ liệu chưa có MST, giấy phép có');
assert.equal(assess(A, { ...A, MST: '' }).kind, 'mst-changed', 'giấy phép bỏ MST là khác công ty, phải báo');
assert.equal(assess({ ...A, MST: '' }, { ...A, MST: '' }).kind, 'same');

const changed = assess(A, { ...A, TenCty: 'Công ty A mới', SDT: '0905999888' });
assert.equal(changed.kind, 'details-changed');
assert.deepEqual(changed.changes, [
  { field: 'TenCty', label: 'Tên công ty', old: 'Công ty A', new: 'Công ty A mới' },
  { field: 'SDT', label: 'Số điện thoại', old: '0905000111', new: '0905999888' },
]);
assert.equal(assess({ ...A, MST: '' }, { ...A, MST: '0401234567', DiaChi: '2 Hai Bà Trưng' }).kind, 'mst-added', 'thêm MST được ưu tiên báo trước');

// --- describe: nội dung hiện cho người dùng
assert.equal(describe(assess(null, A)), null);
assert.equal(describe(assess(A, A)), null);
const d1 = describe(other);
assert(d1.message.includes('Công ty A') && d1.message.includes('0401234567') && d1.message.includes('Công ty B') && d1.message.includes('0309999999'));
assert(/không xóa/i.test(d1.message), 'nói rõ không xóa dữ liệu');
assert(describe(assess({ ...A, MST: '' }, A)).message.includes('0401234567'), 'nêu MST sẽ được ghi');
const d3 = describe(changed);
assert(d3.message.includes('Công ty A mới') && d3.message.includes('0905999888') && d3.message.includes('Số điện thoại'));

// --- assessLegacyBinding (BC-R05): bằng chứng nguồn trước khi gán MST cho dữ liệu cũ
{
  const oldCfg = { TenCty: 'Công ty A', DiaChi: '1 Lê Lợi', SDT: '0905000111' };
  const good = assessLegacyBinding(oldCfg, A);
  assert.equal(good.ok, true); assert(good.evidence.length >= 2); assert.equal(good.mst, '0401234567');
  assert.equal(assessLegacyBinding({ TenCty: 'Công ty A' }, A).ok, false, 'chỉ trùng tên: chưa đủ bằng chứng');
  assert.equal(assessLegacyBinding({ ...oldCfg, TenCty: 'Công ty B' }, A).ok, false, 'khác tên');
  assert.equal(assessLegacyBinding(oldCfg, { ...A, MST: '0401.234.567' }).ok, false, 'MST giấy phép sai định dạng');
  assert.equal(assessLegacyBinding(oldCfg, A, { registryItems: [{ id: 'khac', mst: '0401234567' }], currentId: 'cur' }).ok, false, 'MST đã thuộc hồ sơ khác');
  assert.equal(assessLegacyBinding(oldCfg, A, { registryItems: [{ id: 'cur', mst: '' }], currentId: 'cur' }).ok, true);
  assert.equal(assessLegacyBinding(null, A).ok, false);
}

// --- splitOldData
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-split-'));
try {
  const ud = path.join(tmp, 'userData');
  fs.mkdirSync(path.join(ud, 'Local Storage', 'leveldb'), { recursive: true });
  fs.writeFileSync(path.join(ud, 'Local Storage', 'leveldb', '000003.log'), 'du lieu cong ty A');
  fs.mkdirSync(path.join(ud, 'IndexedDB', 'file__0.indexeddb.leveldb'), { recursive: true });
  fs.writeFileSync(path.join(ud, 'IndexedDB', 'file__0.indexeddb.leveldb', 'x'), 'khoan vay');
  fs.writeFileSync(path.join(ud, 'company-config.json'), JSON.stringify(A));
  fs.writeFileSync(path.join(ud, 'account.hakaccount'), 'tai khoan');
  fs.mkdirSync(path.join(ud, 'Cache'));

  const when = new Date('2026-11-29T10:20:30Z');
  const result = splitOldData(ud, { mst: '0401234567', now: when });
  assert.equal(result.ok, true);
  assert.deepEqual(result.moved.sort(), ['IndexedDB', 'Local Storage']);
  assert.equal(fs.existsSync(path.join(ud, 'Local Storage')), false, 'dữ liệu cũ đã được tách khỏi chỗ app đọc');
  assert.equal(fs.existsSync(path.join(ud, 'IndexedDB')), false);
  assert(fs.existsSync(path.join(ud, 'Cache')), 'không đụng thư mục khác');
  assert(fs.existsSync(path.join(ud, 'account.hakaccount')), 'không đụng tài khoản');
  assert.equal(path.dirname(result.folder), path.join(ud, 'Du-lieu-cu'));
  assert.match(path.basename(result.folder), /^20261129-\d{6}-0401234567$/);
  assert.equal(fs.readFileSync(path.join(result.folder, 'Local Storage', 'leveldb', '000003.log'), 'utf8'), 'du lieu cong ty A', 'dữ liệu cũ còn nguyên');
  assert.equal(JSON.parse(fs.readFileSync(path.join(result.folder, 'company-config.json'), 'utf8')).MST, '0401234567', 'kèm bản sao cấu hình công ty cũ');
  assert(fs.existsSync(path.join(ud, 'company-config.json')), 'cấu hình hiện tại chỉ được sao chép, không bị di chuyển');

  // Không có gì để tách: không tạo thư mục rỗng.
  const empty = splitOldData(path.join(tmp, 'rong'), { mst: '', now: when });
  assert.deepEqual(empty, { ok: true, moved: [], folder: '' });
  // Gọi lần hai cùng giây: không ghi đè thư mục trước.
  fs.mkdirSync(path.join(ud, 'Local Storage'));
  fs.writeFileSync(path.join(ud, 'Local Storage', 'moi'), 'lan 2');
  const again = splitOldData(ud, { mst: '0401234567', now: when });
  assert.equal(again.ok, true);
  assert.notEqual(again.folder, result.folder);
  assert.equal(fs.readFileSync(path.join(result.folder, 'Local Storage', 'leveldb', '000003.log'), 'utf8'), 'du lieu cong ty A', 'lần tách trước không bị đụng');
  // Tiếp tục lần tách dở dang: cùng thư mục, không tạo thư mục thứ hai; thư mục ngoài Du-lieu-cu bị bỏ qua.
  const resumeDir = path.join(ud, 'Du-lieu-cu', 'dang-do');
  fs.mkdirSync(resumeDir, { recursive: true });
  fs.mkdirSync(path.join(ud, 'IndexedDB'));
  fs.writeFileSync(path.join(ud, 'IndexedDB', 'tiep'), 'phan con lai');
  const resumed = splitOldData(ud, { mst: '0401234567', now: when, folder: resumeDir });
  assert.equal(resumed.folder, resumeDir);
  assert.equal(fs.readFileSync(path.join(resumeDir, 'IndexedDB', 'tiep'), 'utf8'), 'phan con lai');
  fs.mkdirSync(path.join(ud, 'IndexedDB'));
  const outside = splitOldData(ud, { mst: '0401234567', now: when, folder: path.join(tmp, 'ngoai') });
  assert.notEqual(outside.folder, path.join(tmp, 'ngoai'), 'không dùng thư mục ngoài Du-lieu-cu');
  assert.equal(path.dirname(outside.folder), path.join(ud, 'Du-lieu-cu'));
  // MST lạ không thể thoát khỏi thư mục Du-lieu-cu.
  fs.mkdirSync(path.join(ud, 'Local Storage'));
  const evil = splitOldData(ud, { mst: '..\\..\\x', now: when });
  assert.equal(path.dirname(evil.folder), path.join(ud, 'Du-lieu-cu'));
  assert(!path.basename(evil.folder).includes('..'));
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }

// --- nối vào main.js và gói bộ cài
const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
assert(main.includes("require('./company-change')"), 'main.js nạp company-change');
assert(main.includes('assess(') && main.includes('splitOldData('), 'main.js dùng assess và splitOldData');
const files = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).build.files;
assert(files.includes('company-change.js'), 'company-change.js nằm trong build.files');
console.log('PASS: đổi công ty — so sánh MST/thông tin, nội dung cảnh báo, tách dữ liệu cũ không xóa, nối main/build.');
