// Thư mục sao lưu của app desktop: chọn, nhớ, lưu file sao lưu (không ghi đè), đọc lại file để khôi phục từ nhật ký.
// Mọi dữ liệu từ giao diện bị kiểm tra lại ở đây. Chạy: node desktop-app/tests/test-backup-folder.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createBackupFolder } = require('../backup-folder.js');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-backup-folder-'));
const userData = path.join(tmp, 'userData');
const chosen = path.join(tmp, 'Sao luu');
fs.mkdirSync(userData);
fs.mkdirSync(chosen);

let picks = [];
const dialog = { showOpenDialog: async () => picks.shift() };
const make = () => createBackupFolder({ dialog, getWindow: () => null, userDataDir: userData });
const bytes = (text) => new TextEncoder().encode(text);
const NAME = 'BaoCaoNgay_Backup_2026-11-29.json';

(async () => {
  let api = make();
  assert.equal(api.folder(), '', 'chưa chọn thì thư mục rỗng');
  assert.deepEqual(await api.save({ name: NAME, bytes: bytes('{}') }), { ok: false, code: 'no-folder', error: 'Chưa chọn thư mục sao lưu.' });
  assert.deepEqual(await api.read(NAME), { ok: false, code: 'no-folder', error: 'Chưa chọn thư mục sao lưu.' });

  picks.push({ canceled: true, filePaths: [] });
  assert.deepEqual(await api.choose(), { ok: true, canceled: true }, 'hủy không phải lỗi');
  assert.equal(api.folder(), '');
  picks.push({ canceled: false, filePaths: [chosen] });
  assert.deepEqual(await api.choose(), { ok: true, folder: chosen });
  assert.equal(make().folder(), chosen, 'thư mục được nhớ cho lần mở app sau');

  // Lưu: nội dung nguyên vẹn, không ghi đè (thêm số), tên theo mẫu duy nhất.
  const first = await api.save({ name: NAME, bytes: bytes('{"a":1}') });
  assert.deepEqual(first, { ok: true, destination: path.join(chosen, NAME) });
  assert.equal(fs.readFileSync(first.destination, 'utf8'), '{"a":1}');
  const second = await api.save({ name: NAME, bytes: bytes('{"b":2}') });
  assert.equal(path.basename(second.destination), 'BaoCaoNgay_Backup_2026-11-29 (2).json', 'trùng tên thì thêm số, không ghi đè');
  assert.equal(fs.readFileSync(first.destination, 'utf8'), '{"a":1}', 'file đầu giữ nguyên');
  const yearly = await api.save({ name: 'BaoCaoNgay_Backup_Nam_2026_2026-11-29.json', bytes: bytes('{"y":1}') });
  assert.equal(yearly.ok, true, 'tên sao lưu theo năm hợp lệ');

  const badNames = ['../BaoCaoNgay_Backup_2026-11-29.json', 'BaoCaoNgay_Backup_2026-11-29.json\\..\\x', 'x.json', 'BaoCaoNgay_Backup_2026-13-45.exe',
    'BaoCaoNgay_Backup_2026-11-29.json.exe', 'C:\\Windows\\BaoCaoNgay_Backup_2026-11-29.json', '', null, 42, 'BaoCaoNgay_Backup_Nam_99_2026-11-29.json'];
  const before = fs.readdirSync(chosen).sort();
  for (const name of badNames) {
    const result = await api.save({ name, bytes: bytes('{}') });
    assert.equal(result.ok, false, 'từ chối tên: ' + JSON.stringify(name));
    assert.equal((await api.read(name)).ok, false, 'không đọc tên: ' + JSON.stringify(name));
  }
  assert.deepEqual(fs.readdirSync(chosen).sort(), before, 'không file nào được tạo từ tên xấu');
  assert.deepEqual(fs.readdirSync(tmp).sort(), ['Sao luu', 'userData'], 'không ghi ra ngoài thư mục đã chọn');
  assert.equal((await api.save({ name: NAME, bytes: 'chuỗi' })).ok, false, 'bytes phải là Uint8Array');
  assert.equal((await api.save({ name: NAME, bytes: new Uint8Array(0) })).ok, false, 'file rỗng');
  assert.equal((await api.save(null)).ok, false, 'không có dữ liệu');
  assert.equal((await api.save({ name: NAME, bytes: new Uint8Array(100 * 1024 * 1024 + 1) })).ok, false, 'quá 100 MB');

  // Đọc lại để khôi phục.
  assert.deepEqual(await api.read(NAME), { ok: true, text: '{"a":1}' });
  assert.deepEqual(await api.read('BaoCaoNgay_Backup_2030-01-01.json'), { ok: false, code: 'missing', error: 'Không thấy file trong thư mục sao lưu hiện tại.' });
  fs.writeFileSync(path.join(chosen, 'BaoCaoNgay_Backup_2029-01-01.json'), '{"data":{"a":');
  assert.equal((await api.read('BaoCaoNgay_Backup_2029-01-01.json')).ok, false, 'file cắt cụt không được đọc như bản sao lưu tốt');
  assert.deepEqual(fs.readdirSync(chosen).filter((n) => n.includes('.tmp-')), [], 'không để lại file tạm');
  fs.mkdirSync(path.join(chosen, 'BaoCaoNgay_Backup_2031-01-01.json'));
  assert.equal((await api.read('BaoCaoNgay_Backup_2031-01-01.json')).ok, false, 'thư mục trùng tên không phải file');
  fs.writeFileSync(path.join(chosen, 'BaoCaoNgay_Backup_2032-01-01.json'), Buffer.alloc(100 * 1024 * 1024 + 1));
  assert.equal((await api.read('BaoCaoNgay_Backup_2032-01-01.json')).ok, false, 'file quá lớn không đọc');

  // Thư mục đã nhớ bị xóa: coi như chưa chọn, báo mã no-folder để giao diện chọn lại.
  fs.rmSync(chosen, { recursive: true });
  assert.equal(make().folder(), '');
  assert.equal((await make().save({ name: NAME, bytes: bytes('{}') })).code, 'no-folder');

  const preload = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8');
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  for (const name of ['chooseBackupFolder', 'backupFolder', 'saveBackupFile', 'readBackupFile']) assert(preload.includes(name), 'preload mở ' + name);
  for (const channel of ['backup-folder-choose', 'backup-folder-get', 'backup-folder-save', 'backup-folder-read']) {
    assert(preload.includes(channel) && main.includes(channel), 'kênh ' + channel + ' có ở preload và main');
  }
  assert(main.includes("require('./backup-folder')"), 'main.js nạp backup-folder');
  const files = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).build.files;
  assert(files.includes('backup-folder.js'), 'backup-folder.js nằm trong build.files');
  console.log('PASS: thư mục sao lưu — chọn, nhớ, lưu không ghi đè, đọc lại, từ chối tên/dữ liệu xấu, nối preload/main/build.');
})().catch((error) => { console.error(error); process.exit(1); }).finally(() => fs.rmSync(tmp, { recursive: true, force: true }));
