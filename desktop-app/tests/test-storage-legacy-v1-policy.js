// CHÍNH SÁCH BACKUP LEGACY V1 (chủ sở hữu chốt): không loại bỏ khả năng khôi phục V1 hợp lệ, nhưng KHÔNG coi V1 có checksum là đã xác minh nguồn gốc.
// Mọi V1 qua hộp xác nhận + Install Admin, kể cả kho chưa từng tạo V2. Xác thực quản trị KHÔNG thay kiểm tra định danh (sản phẩm/MST/databaseId).
// Giới hạn đã biết (không giả vờ chống): không có trust anchor độc lập nên người có toàn quyền hệ điều hành (xóa khóa, sửa cả hai phía) vượt được.
// Mỗi ca có ID LV1-xx; một ca lỗi không làm mất ca khác; kết quả JSON ở checkpoint.
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto');
const { createBackupFolder } = require('../backup-folder');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-lv1-'));
const sha = (d) => crypto.createHash('sha256').update(d).digest('hex');
const NAME = 'BaoCaoNgay_Backup_2026-12-01.json', BODY = '{"data":{"x":1}}';
let who = { productId: 'com.hakgroup.baocaongay', companyId: 'co-1', mst: '0100000001', databaseId: 'db-A', appVersion: '2.6.1', name: 'Cong ty A (gia)' };
let answers = [], authAnswer = true, authThrows = false; const authAsked = [], events = [];
const dialog = { showOpenDialog: async () => ({ canceled: false, filePaths: [dir0()] }), showMessageBox: async () => ({ response: answers.shift() ?? 0 }) };
let backupDir; function dir0() { return backupDir; }
const mk = (userData) => createBackupFolder({ dialog, getWindow: () => null, userDataDir: userData, identity: () => who, audit: (e) => events.push(e),
  installAuth: async (k) => { authAsked.push(k); if (authThrows) throw new Error('cancel'); return authAnswer; } });
const newDirs = (tag) => { backupDir = fs.mkdtempSync(path.join(tmp, tag + '-bk-')); const ud = fs.mkdtempSync(path.join(tmp, tag + '-ud-')); return ud; };
const writeV1 = (data = BODY, over = {}) => {
  fs.writeFileSync(path.join(backupDir, NAME), data);
  const m = { backupFormatVersion: 1, schemaVersion: 1, scope: 'company-data', productId: who.productId, companyId: who.companyId, mst: who.mst, databaseId: who.databaseId, appVersion: '2.7.0',
    createdAt: '2026-12-01T00:00:00.000Z', backupType: 'manual', files: [{ path: NAME, size: Buffer.byteLength(data), sha256: sha(data) }], ...over };
  fs.writeFileSync(path.join(backupDir, NAME + '.manifest.json'), JSON.stringify(m));
  return m;
};
const reset = () => { answers = []; authAnswer = true; authThrows = false; authAsked.length = 0; events.length = 0; who = { ...who, mst: '0100000001', databaseId: 'db-A', productId: 'com.hakgroup.baocaongay' }; };
const results = [];
async function ca(id, title, fn) {
  const started = Date.now();
  try { reset(); await Promise.race([fn(), new Promise((_, rej) => setTimeout(() => rej(new Error('TIMEOUT 20s')), 20000))]); results.push({ id, title, status: 'PASS', ms: Date.now() - started }); }
  catch (error) { results.push({ id, title, status: 'FAIL', error: String(error.message).slice(0, 300), ms: Date.now() - started }); }
}

(async () => {
  await ca('LV1-01', 'V1 hợp lệ, kho CHƯA từng có V2: phải xác nhận + Install Admin rồi khôi phục được', async () => {
    const ud = newDirs('a'); const api = mk(ud); await api.choose(); writeV1();
    const cancelled = await api.read(NAME);
    assert.equal(cancelled.code, 'OPERATION_CANCELLED'); assert.equal(cancelled.text, undefined); assert.deepEqual(authAsked, []);
    answers = [1];
    const ok = await api.read(NAME);
    assert.equal(ok.ok, true); assert.equal(ok.text, BODY); assert.deepEqual(authAsked, ['LEGACY']);
    assert(events.some((e) => e.action === 'LEGACY_V1_BACKUP_ACCEPTED'));
    assert.equal(fs.existsSync(path.join(ud, 'backup-provenance.key')), false, 'khôi phục không tự tạo khóa');
  });
  await ca('LV1-02', 'verifyPicked (đường chọn file) cũng không tự nhận V1 kho chưa từng có V2', async () => {
    const ud = newDirs('b'); const api = mk(ud); await api.choose(); writeV1();
    assert.equal((await api.verifyPicked(path.join(backupDir, NAME))).code, 'OPERATION_CANCELLED');
    answers = [1]; assert.deepEqual(await api.verifyPicked(path.join(backupDir, NAME)), { ok: true, verified: false });
    assert.deepEqual(authAsked, ['LEGACY']);
  });
  await ca('LV1-03', 'V1 giả (dữ liệu bị thay, hash tính lại) kho chưa từng có V2: không qua nếu không xác nhận; chặn khi xác thực sai', async () => {
    const ud = newDirs('c'); const api = mk(ud); await api.choose(); writeV1('{"gia-mao":1}');
    assert.equal((await api.read(NAME)).code, 'OPERATION_CANCELLED');
    answers = [1]; authAnswer = false;
    const r = await api.read(NAME); assert.equal(r.code, 'AUTH_REQUIRED'); assert.equal(r.text, undefined);
    // Dữ liệu bị đổi mà hash KHÔNG tính lại: phát hiện hỏng.
    const m = writeV1(); fs.writeFileSync(path.join(backupDir, NAME), '{"khac":1}'); answers = [1]; authAnswer = true;
    assert.equal((await api.read(NAME)).code, 'BACKUP_INVALID');
    assert(m);
  });
  await ca('LV1-04', 'V2 bị hạ xuống V1 (kho đã có khóa): xác nhận + Install Admin, không tự nhận', async () => {
    const ud = newDirs('d'); const api = mk(ud); await api.choose();
    const s = await api.save({ name: NAME, bytes: Buffer.from(BODY) }); assert.equal(s.ok, true);
    const mp = s.destination + '.manifest.json', m = JSON.parse(fs.readFileSync(mp, 'utf8')); m.backupFormatVersion = 1; delete m.provenance; fs.writeFileSync(mp, JSON.stringify(m));
    assert.equal((await api.read(path.basename(s.destination))).code, 'OPERATION_CANCELLED');
    answers = [1]; authAnswer = false; assert.equal((await api.read(path.basename(s.destination))).code, 'AUTH_REQUIRED');
    answers = [1]; authAnswer = true; assert.equal((await api.read(path.basename(s.destination))).ok, true);
    assert(events.some((e) => e.action === 'DOWNGRADED_BACKUP_ACCEPTED'));
  });
  await ca('LV1-05', 'V2 bị sửa dữ liệu (giữ provenance): từ chối, kể cả khi xác nhận + Install Admin', async () => {
    const ud = newDirs('e'); const api = mk(ud); await api.choose();
    const s = await api.save({ name: NAME, bytes: Buffer.from(BODY) }); const nm = path.basename(s.destination);
    fs.writeFileSync(s.destination, '{"sua":1}'); answers = [1, 1]; authAnswer = true;
    assert.equal((await api.read(nm)).code, 'BACKUP_INVALID'); assert.deepEqual(authAsked, []);
    const m = JSON.parse(fs.readFileSync(s.destination + '.manifest.json', 'utf8')); m.files[0].sha256 = sha('{"sua":1}'); m.files[0].size = 9; fs.writeFileSync(s.destination + '.manifest.json', JSON.stringify(m));
    assert.equal((await api.read(nm)).code, 'BACKUP_INVALID', 'hash tính lại nhưng mac sai');
  });
  await ca('LV1-06', 'Khóa provenance thiếu/hỏng: V1 vẫn chỉ qua luồng legacy; V2 cũ không tự nhận', async () => {
    const ud = newDirs('f'); const api = mk(ud); await api.choose();
    const s = await api.save({ name: NAME, bytes: Buffer.from(BODY) }); const nm = path.basename(s.destination);
    const key = path.join(ud, 'backup-provenance.key'), good = fs.readFileSync(key, 'utf8');
    // V2 + khóa hỏng: nguồn gốc ngoài kho, cùng databaseId cần Install Admin.
    fs.writeFileSync(key, '{hỏng'); answers = []; authAnswer = false;
    assert.equal((await api.read(nm)).code, 'AUTH_REQUIRED'); assert.deepEqual(authAsked, ['FOREIGN']);
    // V2 + khóa thiếu: cũng vậy.
    fs.rmSync(key); authAsked.length = 0; assert.equal((await api.read(nm)).code, 'AUTH_REQUIRED'); assert.deepEqual(authAsked, ['FOREIGN']);
    // V1 + khóa hỏng.
    const v1 = path.join(backupDir, 'BaoCaoNgay_Backup_2026-12-02.json'); fs.writeFileSync(v1, BODY);
    fs.writeFileSync(v1 + '.manifest.json', JSON.stringify({ backupFormatVersion: 1, productId: who.productId, mst: who.mst, databaseId: who.databaseId, files: [{ path: path.basename(v1), size: BODY.length, sha256: sha(BODY) }] }));
    fs.writeFileSync(key, '{hỏng'); authAsked.length = 0; answers = [];
    assert.equal((await api.read(path.basename(v1))).code, 'OPERATION_CANCELLED');
    answers = [1]; authAnswer = true; assert.equal((await api.read(path.basename(v1))).ok, true);
    fs.writeFileSync(key, good);
  });
  await ca('LV1-07', 'Cùng MST khác databaseId: V1 cần xác nhận + Install Admin + xác nhận THAY THẾ', async () => {
    const ud = newDirs('g'); const api = mk(ud); await api.choose(); writeV1(BODY, { databaseId: 'db-CU' });
    answers = [1, 0]; assert.equal((await api.read(NAME)).code, 'OPERATION_CANCELLED'); assert.deepEqual(authAsked, ['LEGACY']);
    answers = [1, 1]; assert.equal((await api.read(NAME)).ok, true);
    assert(events.some((e) => e.action === 'RESTORE_REPLACE_CONFIRMED'));
  });
  await ca('LV1-08', 'Khác công ty (MST) hoặc khác sản phẩm: từ chối trước xác nhận/xác thực; xác thực không thay định danh', async () => {
    const ud = newDirs('h'); const api = mk(ud); await api.choose(); writeV1(BODY, { mst: '0100000002' });
    answers = [1, 1]; authAnswer = true;
    assert.equal((await api.read(NAME)).code, 'MST_MISMATCH'); assert.equal((await api.verifyPicked(path.join(backupDir, NAME))).code, 'MST_MISMATCH');
    assert.deepEqual(authAsked, []);
    writeV1(BODY, { productId: 'com.hakgroup.khac' });
    assert.equal((await api.read(NAME)).code, 'PRODUCT_MISMATCH'); assert.deepEqual(authAsked, []);
  });
  await ca('LV1-09', 'Hủy xác thực / xác thực ném lỗi / không có hàm xác thực: từ chối, không trả dữ liệu', async () => {
    const ud = newDirs('i'); const api = mk(ud); await api.choose(); writeV1();
    answers = [1]; authThrows = true; const r = await api.read(NAME); assert.equal(r.code, 'AUTH_REQUIRED'); assert.equal(r.text, undefined);
    authThrows = false;
    const none = createBackupFolder({ dialog, getWindow: () => null, userDataDir: ud, identity: () => who, audit: () => {} });
    answers = [1]; assert.equal((await none.read(NAME)).code, 'AUTH_REQUIRED', 'thiếu installAuth: fail closed');
  });
  await ca('LV1-10', 'Xác thực sai rồi xác thực đúng: lần sau khôi phục được, không để trạng thái lệch', async () => {
    const ud = newDirs('j'); const api = mk(ud); await api.choose(); writeV1();
    answers = [1]; authAnswer = false; assert.equal((await api.read(NAME)).code, 'AUTH_REQUIRED');
    assert.equal(fs.readFileSync(path.join(backupDir, NAME), 'utf8'), BODY, 'không đụng file khi bị từ chối');
    answers = [1]; authAnswer = true; assert.equal((await api.read(NAME)).ok, true);
  });
  await ca('LV1-11', 'Manifest V2 hợp lệ do kho này tạo vẫn khôi phục thẳng không hỏi (không hồi quy)', async () => {
    const ud = newDirs('k'); const api = mk(ud); await api.choose();
    const s = await api.save({ name: NAME, bytes: Buffer.from(BODY) });
    assert.deepEqual(await api.read(path.basename(s.destination)), { ok: true, text: BODY, verified: true }); assert.deepEqual(authAsked, []);
  });
  console.log('CHECKPOINT ' + JSON.stringify(results));
  const failed = results.filter((r) => r.status !== 'PASS');
  for (const r of results) console.log(r.status + ' ' + r.id + ' ' + r.title + (r.error ? ' :: ' + r.error : ''));
  if (failed.length) process.exit(1);
  console.log('PASS: chính sách legacy V1 — ' + results.length + ' ca.');
})().finally(() => fs.rmSync(tmp, { recursive: true, force: true }));
