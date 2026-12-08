'use strict';
// STORAGE: chèn lỗi hệ tệp (ENOSPC/EIO/EACCES/EPERM) vào từng pha GHI MANIFEST và KHÓA NGUỒN GỐC của backup-folder, lỗi ĐỌC khi khôi phục,
// khóa hỏng không bị thay âm thầm, backup sai công ty không ghi chéo. Dữ liệu giả hoàn toàn (MST/databaseId bịa).
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createBackupFolder } = require('../backup-folder.js');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-bkfault-'));
const userData = path.join(tmp, 'userData'), dir = path.join(tmp, 'Sao luu');
fs.mkdirSync(userData); fs.mkdirSync(dir);
let who = { productId: 'com.hakgroup.baocaongay', companyId: 'co-A', name: 'Cong ty A (gia)', mst: '0100000001', databaseId: 'db-A', appVersion: '2.7.0' };
const dialog = { showOpenDialog: async () => ({ canceled: false, filePaths: [dir] }), showMessageBox: async () => ({ response: 0 }) };
const events = [];
const make = (extra = {}) => createBackupFolder({ dialog, getWindow: () => null, userDataDir: userData, identity: () => who, audit: (e) => events.push(e), installAuth: async () => false, ...extra });
const bytes = (t) => new TextEncoder().encode(t);
const snap = (d) => Object.fromEntries(fs.readdirSync(d).sort().map((n) => [n, fs.readFileSync(path.join(d, n), 'utf8')]));
const inject = (method, code, only) => {
  const original = fs[method];
  fs[method] = function (...args) { if (only && !only(args)) return original.apply(this, args); const e = new Error(code + ': mô phỏng'); e.code = code; throw e; };
  return () => { fs[method] = original; };
};
const NAME = 'BaoCaoNgay_Backup_2026-12-01.json', NEW = 'BaoCaoNgay_Backup_2026-12-02.json';
const hits = (needle) => (args) => String(args[0]).includes(needle);

(async () => {
  const api = make();
  await api.choose();
  const base = await api.save({ name: NAME, bytes: bytes('{"cu":1}') });
  assert.equal(base.ok, true);
  const before = snap(dir), keyBefore = fs.readFileSync(path.join(userData, 'backup-provenance.key'), 'utf8');

  // 1) Lỗi ở từng bước ghi MANIFEST (tên đích kết thúc .manifest.json): không báo thành công, không file mồ côi/tạm, bản cũ giữ nguyên.
  const manifestOnly = (index) => (args) => String(args[index]).includes('2026-12-02.json.manifest.json');
  let n = 0;
  for (const [method, code, only] of [
    ['openSync', 'EACCES', manifestOnly(0)], ['writeSync', 'ENOSPC', null], ['fsyncSync', 'EIO', null], ['renameSync', 'EIO', manifestOnly(1)],
  ]) {
    // Với writeSync/fsyncSync: chỉ lỗi từ lần gọi thứ 2 (manifest) trở đi, để dữ liệu sao lưu đã ghi trước đó (đúng kịch bản "đĩa đầy giữa chừng").
    const restore = inject(method, code, method === 'writeSync' || method === 'fsyncSync' ? (() => { let c = 0; return () => ++c >= 2; })() : only);
    const restoreLink = method === 'renameSync' ? inject('linkSync', 'EPERM', manifestOnly(1)) : () => {};   // ổ không hỗ trợ liên kết cứng → đường đổi tên
    let result;
    try { result = await api.save({ name: NEW, bytes: bytes('{"moi":1}') }); } catch (error) { result = { thrown: true }; } finally { restoreLink(); restore(); }
    assert.ok(result.thrown || result.ok === false, method + '/' + code + ': không báo lưu thành công khi ghi manifest lỗi');
    assert.deepEqual(snap(dir), before, method + '/' + code + ': không để lại file sao lưu mồ côi/file tạm/manifest dở; bản cũ giữ nguyên');
    n++;
  }
  assert.equal(fs.readFileSync(path.join(userData, 'backup-provenance.key'), 'utf8'), keyBefore, 'khóa nguồn gốc không bị đổi khi ghi lỗi');
  const ok = await api.save({ name: NEW, bytes: bytes('{"moi":1}') });
  assert.equal(ok.ok, true, 'hết lỗi: lưu lại bình thường');
  fs.rmSync(ok.destination); fs.rmSync(ok.destination + '.manifest.json');

  // 2) Lỗi tạo KHÓA nguồn gốc lần đầu (kho mới): không tự tạo khóa dở, không để lại file sao lưu; sau đó tạo bình thường.
  {
    const fresh = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-bkfault-ud-')), freshDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-bkfault-d-'));
    const f = createBackupFolder({ dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [freshDir] }), showMessageBox: async () => ({ response: 0 }) },
      getWindow: () => null, userDataDir: fresh, identity: () => who, audit: () => {}, installAuth: async () => false });
    await f.choose();
    const restore = inject('openSync', 'ENOSPC', hits('backup-provenance.key'));
    let r; try { r = await f.save({ name: NAME, bytes: bytes('{"a":1}') }); } finally { restore(); }
    assert.equal(r.ok, false, 'không tạo được khóa: sao lưu thất bại (fail closed)');
    assert.deepEqual(fs.readdirSync(freshDir), [], 'không để lại file sao lưu không có manifest');
    assert.equal(fs.readdirSync(fresh).filter((x) => x.startsWith('backup-provenance')).length, 0, 'không để lại khóa/tạm dở');
    assert.equal((await f.save({ name: NAME, bytes: bytes('{"a":1}') })).ok, true, 'lần sau tạo khóa và lưu được');
    fs.rmSync(fresh, { recursive: true, force: true }); fs.rmSync(freshDir, { recursive: true, force: true });
  }

  // 3) Khóa HỎNG: không bị thay âm thầm bằng khóa mới; sao lưu mới bị từ chối và không để lại file; bản cũ không còn xác minh nguồn gốc (không "verified").
  {
    const keyFile = path.join(userData, 'backup-provenance.key');
    fs.writeFileSync(keyFile, '{hỏng');
    const r = await api.save({ name: NEW, bytes: bytes('{"x":1}') });
    assert.equal(r.ok, false); assert.match(r.error, /BACKUP_KEY_UNAVAILABLE/);
    assert.equal(fs.readFileSync(keyFile, 'utf8'), '{hỏng', 'khóa hỏng giữ nguyên làm bằng chứng, không tự thay');
    assert.deepEqual(snap(dir), before, 'không file mồ côi');
    const rd = await api.read(path.basename(base.destination));
    assert.notEqual(rd.verified, true, 'khóa hỏng: bản cũ không được coi là đã xác minh nguồn gốc');
    fs.writeFileSync(keyFile, keyBefore);
  }

  // 4) Lỗi ĐỌC khi khôi phục (EIO/EACCES trên file sao lưu hoặc manifest): trả lỗi có kiểm soát, không ném, không trả nội dung.
  for (const [target, code] of [[NAME, 'EIO'], [NAME + '.manifest.json', 'EACCES']]) {
    const restore = inject('readFileSync', code, (a) => String(a[0]).endsWith(target) && !String(a[0]).includes('backup-provenance'));
    let r; try { r = await api.read(NAME); } catch (error) { r = { thrown: error.message }; } finally { restore(); }
    assert.ok(!r.thrown, 'lỗi đọc ' + target + ' không được ném ra ngoài');
    assert.equal(r.ok, false, 'lỗi đọc ' + target + ': không khôi phục'); assert.equal(r.text, undefined, 'không lộ nội dung');
  }
  assert.equal((await api.read(NAME)).ok, true, 'hết lỗi đọc: khôi phục bình thường');

  // 5) Backup sai công ty / khác databaseId / bị đổi: không ghi chéo; thư mục sao lưu và dữ liệu của công ty đang mở không đổi.
  {
    const snapDirBefore = snap(dir);
    who = { ...who, companyId: 'co-B', mst: '0100000002', databaseId: 'db-B', name: 'Cong ty B (gia)' };
    const r = await api.read(NAME);
    assert.equal(r.ok, false); assert.equal(r.code, 'MST_MISMATCH'); assert.equal(r.text, undefined);
    assert.deepEqual(snap(dir), snapDirBefore, 'đọc backup công ty khác không ghi gì vào thư mục');
    const savedB = await api.save({ name: 'BaoCaoNgay_Backup_2026-12-03.json', bytes: bytes('{"b":1}') });
    const mb = JSON.parse(fs.readFileSync(savedB.destination + '.manifest.json', 'utf8'));
    assert.deepEqual([mb.mst, mb.databaseId, mb.companyId], ['0100000002', 'db-B', 'co-B'], 'backup của B mang định danh B, không mang của A');
    who = { ...who, companyId: 'co-A', mst: '0100000001', databaseId: 'db-A' };
    assert.equal((await api.read(path.basename(savedB.destination))).code, 'MST_MISMATCH', 'A không đọc được backup của B');
  }

  // 6) CHỐNG HẠ CẤP v2->v1 (hồi quy của lỗi cũ). Kịch bản tấn công: người chỉ có quyền ghi thư mục sao lưu sửa dữ liệu, tính lại sha256/size, hạ về v1, xóa provenance.
  //    Trước khi sửa: read().ok === true (nhận là "legacy-manifest", không cần Install Admin). Nay: kho đã có khóa v2 -> không tự nhận.
  {
    const nm = 'BaoCaoNgay_Backup_2026-12-04.json';
    const s = await api.save({ name: nm, bytes: bytes('{"that":1}') });
    const evil = '{"gia-mao":1}';
    fs.writeFileSync(s.destination, evil);
    const m = JSON.parse(fs.readFileSync(s.destination + '.manifest.json', 'utf8'));
    m.files[0].size = Buffer.byteLength(evil); m.files[0].sha256 = crypto.createHash('sha256').update(evil).digest('hex');
    fs.writeFileSync(s.destination + '.manifest.json', JSON.stringify(m));
    assert.equal((await api.read(nm)).code, 'BACKUP_INVALID', 'v2 giữ nguyên provenance mà đổi dữ liệu: bị từ chối');
    m.backupFormatVersion = 1; delete m.provenance;
    fs.writeFileSync(s.destination + '.manifest.json', JSON.stringify(m));
    const r = await api.read(nm);
    assert.equal(r.ok, false, 'hạ cấp v2->v1 không còn được nhận tự động');
    assert.equal(r.text, undefined, 'không trả nội dung bản bị sửa');
    assert.equal(r.code, 'OPERATION_CANCELLED', 'chỉ đến được hộp xác nhận (mặc định Hủy), không tự qua');
    // Có bấm xác nhận mà không có Install Admin: vẫn từ chối.
    const asked = [];
    const confirming = make({ dialog: { ...dialog, showMessageBox: async () => ({ response: 1 }) }, installAuth: async (k) => { asked.push(k); return false; } });
    assert.equal((await confirming.read(nm)).code, 'AUTH_REQUIRED', 'người dùng xác nhận nhưng không phải Install Admin: từ chối');
    assert.deepEqual(asked, ['LEGACY']);
    // Đường chọn file trực tiếp cũng không bỏ qua.
    assert.equal((await api.verifyPicked(s.destination)).ok, false, 'verifyPicked cũng không nhận bản hạ cấp');
    // Chỉ khi có xác nhận + Install Admin (bản v1 thật của 2.7.0 trong kho đã dùng v2) mới khôi phục được.
    const admin = make({ dialog: { ...dialog, showMessageBox: async () => ({ response: 1 }) }, installAuth: async () => true });
    assert.equal((await admin.read(nm)).ok, true, 'bản cũ thật vẫn khôi phục được qua xác nhận + Install Admin');
    // Xóa/giả khóa trong thư mục sao lưu không có tác dụng: dấu nằm ở userData. Khóa hỏng cũng không mở đường hạ cấp.
    const keyFile = path.join(userData, 'backup-provenance.key'), goodKey = fs.readFileSync(keyFile, 'utf8');
    fs.writeFileSync(keyFile, '{hỏng');
    assert.equal((await api.read(nm)).ok, false, 'khóa hỏng: vẫn không nhận bản hạ cấp');
    fs.writeFileSync(keyFile, goodKey);
  }
  // 6b) Kho CHƯA từng tạo v2 (không có khóa): CHÍNH SÁCH LEGACY V1 — v1 không tự nhận nữa; phải xác nhận + Install Admin (test cũ khẳng định tự đọc được; đổi theo quyết định chủ sở hữu).
  {
    const fresh = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-bkfault-ud6-'));
    const legacy = createBackupFolder({ dialog, getWindow: () => null, userDataDir: fresh, identity: () => who, audit: () => {}, installAuth: async () => false });
    await legacy.choose();
    const nm = 'BaoCaoNgay_Backup_2026-12-04.json';
    const m = JSON.parse(fs.readFileSync(path.join(dir, nm + '.manifest.json'), 'utf8'));
    assert.equal(m.backupFormatVersion, 1);
    assert.equal(fs.existsSync(path.join(fresh, 'backup-provenance.key')), false);
    const noAuth = await legacy.read(nm);
    assert.equal(noAuth.ok, false, 'kho chưa từng có v2: v1 không còn tự nhận'); assert.equal(noAuth.text, undefined);
    assert.equal(noAuth.code, 'OPERATION_CANCELLED', 'chỉ đến hộp xác nhận (mặc định Hủy)');
    const asked6 = [];
    const approved = createBackupFolder({ dialog: { ...dialog, showMessageBox: async () => ({ response: 1 }) }, getWindow: () => null, userDataDir: fresh, identity: () => who, audit: () => {}, installAuth: async (k) => { asked6.push(k); return true; } });
    await approved.choose();
    assert.equal((await approved.read(nm)).ok, true, 'xác nhận + Install Admin thì v1 hợp lệ khôi phục được');
    assert.deepEqual(asked6, ['LEGACY']);
    fs.rmSync(fresh, { recursive: true, force: true });
  }
  console.log('PASS: STORAGE backup faults — ' + n + ' lỗi ghi manifest, lỗi tạo khóa, khóa hỏng, lỗi đọc, sai công ty không ghi chéo.');
})().catch((e) => { console.error(e); process.exit(1); }).finally(() => fs.rmSync(tmp, { recursive: true, force: true }));
