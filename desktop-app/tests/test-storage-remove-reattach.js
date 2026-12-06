'use strict';
// Rà soát nhóm A (docs/evidence/audit-A.md) — TC-02, TC-22, TC-23 ở tầng workspaces/registry/journal THẬT (hệ tệp thật, không mock hàm kiểm tra).
//  TC-02: giấy phép/phản hồi của công ty B nạp vào hồ sơ A (đúng đường Launcher "Gia hạn": renewal.begin → assertCompatible → abort):
//         bị từ chối bằng MST_MISMATCH TRƯỚC khi thay giấy phép; giấy phép, cấu hình, sổ đăng ký của A và B nguyên từng byte; không còn file chờ/giao dịch dở.
//  TC-22: gỡ hồ sơ (removeCompany = đường REMOVE của Launcher): dữ liệu, tài khoản (account.hakaccount, auth-audit.log), giấy phép, thư mục và file sao lưu
//         được giữ NGUYÊN TỪNG BYTE; tombstone giữ identity + ba đường dẫn; công ty còn lại không bị ảnh hưởng; gõ sai MST không gỡ.
//  TC-23: đăng ký lại (reattachCompany = đường REREGISTER): đúng databaseId/MST/đường dẫn như cũ, tệp tài khoản/giấy phép/sao lưu không đổi byte (không reset auth),
//         verifyBinding (cổng trước khi mở) đạt; thư mục bị thay bằng dữ liệu của công ty khác → verifyBinding từ chối (main.js hoàn lại trạng thái đã gỡ).
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createWorkspaces } = require('../workspaces');

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hak-rmre-')));
const base = path.join(tmp, 'case');
const root = path.join(base, 'local'), defaultData = path.join(base, 'roaming'), docs = path.join(base, 'docs');
fs.mkdirSync(defaultData, { recursive: true });
const open = () => createWorkspaces({ rootDir: root, defaultDataDir: defaultData, documentsDir: docs });
const ws = open();
const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
/** Băm mọi tệp dưới thư mục (đường dẫn tương đối → sha256). */
function tree(dir) {
  const out = {};
  const walk = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full); else out[path.relative(dir, full)] = sha(full);
    }
  };
  walk(dir);
  return out;
}
const journalOps = () => fs.readdirSync(ws.journal.dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(ws.journal.dir, f), 'utf8')));

function makeCompany(key, mst) {
  const license = path.join(base, 'pending-' + key + '.lic');
  fs.writeFileSync(license, 'GIAY-PHEP-' + key);
  const dir = path.join(docs, key);
  const made = ws.create({ folder: dir, licenseFile: license, company: { TenCty: 'Cong ty ' + key, MST: mst } });
  assert.equal(made.ok, true, made.error);
  ws.confirmCreate(made.operationId);
  // Dữ liệu nghiệp vụ, cấu hình, tài khoản (Account mode) và nhật ký xác thực của công ty — những thứ gỡ/đăng ký lại KHÔNG được đụng.
  fs.writeFileSync(path.join(dir, 'du-lieu.txt'), 'DU-LIEU-' + key);
  fs.writeFileSync(path.join(dir, 'company-config.json'), JSON.stringify({ TenCty: 'Cong ty ' + key, MST: mst }));
  fs.writeFileSync(path.join(dir, 'account.hakaccount'), 'TAI-KHOAN-' + key);
  fs.writeFileSync(path.join(dir, 'auth-audit.log'), 'NHAT-KY-XAC-THUC-' + key + '\n');
  // Thư mục sao lưu đã đăng ký cho hồ sơ + một bản sao lưu và manifest.
  const backup = path.join(docs, 'sao-luu-' + key);
  fs.mkdirSync(backup, { recursive: true });
  ws.registry.checkBackupFolder(made.entry.id, backup, { persist: true });
  fs.writeFileSync(path.join(backup, 'BaoCaoNgay_Backup_2026-12-01.json'), '{"du-lieu":"' + key + '"}');
  fs.writeFileSync(path.join(backup, 'BaoCaoNgay_Backup_2026-12-01.json.manifest.json'), '{"companyId":"' + made.entry.id + '"}');
  return { key, mst, dir, backup, entry: made.entry, license: path.join(dir, 'license.haklic') };
}
const A = makeCompany('A', '0100000041');
const B = makeCompany('B', '0100000042');
const registryFile = path.join(root, 'companies.json');
const snapshotAll = () => ({ A: tree(A.dir), B: tree(B.dir), backupA: tree(A.backup), backupB: tree(B.backup), registry: sha(registryFile) });

// ======== TC-02: giấy phép của B nạp vào hồ sơ A ========
{
  const entryA = ws.list().items.find((i) => i.id === A.entry.id);
  const before = snapshotAll();
  const opsBefore = journalOps().length;
  const pendingFile = A.license + '.pending-' + 'ab'.repeat(16);
  fs.writeFileSync(pendingFile, 'GIAY-PHEP-B-NAP-VAO-A');   // helper C# đã giải mã phản hồi của B ra file chờ (đúng chỗ main.js dùng)
  const withPending = tree(A.dir);
  // Đúng thứ tự của runLauncherAction('RENEW'): renewal.begin → assertCompatible → (từ chối) → renewal.abort.
  const op = ws.renewal.begin({ companyId: A.entry.id, session: 'ab'.repeat(16) });
  assert.throws(() => ws.assertCompatible(entryA, { TenCty: 'Cong ty B', MST: B.mst }), (e) => e.code === 'MST_MISMATCH', 'giấy phép của B nạp vào A phải bị từ chối MST_MISMATCH');
  assert.equal(ws.renewal.abort(op), 'rolled_back');
  assert.equal(fs.existsSync(pendingFile), false, 'abort đã dọn file chờ (main.js còn gọi discard-change để chắc chắn)');
  assert.deepEqual(snapshotAll(), before, 'A, B, sao lưu và sổ đăng ký nguyên từng byte sau khi từ chối');
  assert.equal(fs.readFileSync(A.license, 'utf8'), 'GIAY-PHEP-A', 'giấy phép cũ của A nguyên vẹn');
  assert.notDeepEqual(withPending, before.A, 'đối chứng: thư mục A đã có file chờ trước khi dọn');
  assert.deepEqual(fs.readdirSync(A.dir).filter((n) => n.includes('.pending-')), [], 'không còn file chờ');
  const ops = journalOps();
  assert.equal(ops.length, opsBefore + 1);
  // Không dùng ops.at(-1): thứ tự đọc thư mục không theo thời gian. Mọi giao dịch (kể cả giao dịch gia hạn vừa bị hủy) phải ở trạng thái cuối, không treo.
  assert.ok(ops.every((o) => ['FAILED', 'CLEANED'].includes(o.phase)), 'giao dịch kết thúc ở trạng thái cuối (FAILED hoặc CLEANED), không treo: ' + ops.map((o) => o.type + ':' + o.phase).join(', '));
  assert.deepEqual(ws.recover(), { ok: true, results: [] }, 'không còn gì để phục hồi');
  // Đối chứng dương: đúng MST của A thì đi tiếp được; MST đã thuộc B bị từ chối cả khi mang tên A.
  assert.doesNotThrow(() => ws.assertCompatible(entryA, { TenCty: 'Cong ty A moi ten', MST: A.mst }));
  assert.throws(() => ws.assertCompatible(entryA, { MST: B.mst }), (e) => ['MST_MISMATCH', 'DUPLICATE_MST'].includes(e.code));
  assert.deepEqual(snapshotAll(), before, 'đối chứng dương không ghi gì');
}

// ======== TC-22: gỡ hồ sơ ========
const goneBefore = { A: tree(A.dir), backupA: tree(A.backup), B: tree(B.dir), backupB: tree(B.backup) };
{
  const registered = ws.registry.snapshot().items.find((i) => i.id === A.entry.id);
  assert.ok(registered.backupDir, 'hồ sơ A có thư mục sao lưu đã đăng ký');
  assert.throws(() => ws.removeCompany(A.entry.id, { confirmMst: '0999999999' }), (e) => e.code === 'MST_MISMATCH');
  assert.throws(() => ws.removeCompany(A.entry.id), (e) => ['MST_MISMATCH', 'INVALID_MST'].includes(e.code), 'không gõ MST: không gỡ');
  assert.equal(ws.registry.snapshot().items.some((i) => i.id === A.entry.id), true, 'sai MST: A còn trong danh mục');
  ws.removeCompany(A.entry.id, { confirmMst: '0100000041' });
  const state = ws.registry.snapshot();
  assert.equal(state.items.some((i) => i.id === A.entry.id), false);
  const tomb = state.removed.find((g) => g.id === A.entry.id);
  assert.ok(tomb);
  assert.deepEqual([tomb.mst, tomb.databaseId, tomb.dataDir, tomb.backupDir, tomb.licenseDir],
    [registered.mst, registered.databaseId, registered.dataDir, registered.backupDir, registered.licenseDir], 'tombstone giữ identity và đường dẫn dữ liệu/sao lưu/giấy phép');
  assert.deepEqual(tree(A.dir), goneBefore.A, 'dữ liệu + tài khoản + giấy phép + nhật ký xác thực của A nguyên từng byte sau khi gỡ');
  assert.deepEqual(tree(A.backup), goneBefore.backupA, 'sao lưu của A nguyên từng byte');
  assert.deepEqual(tree(B.dir), goneBefore.B, 'B không bị ảnh hưởng');
  assert.deepEqual(tree(B.backup), goneBefore.backupB);
  assert.equal(ws.list().items.some((i) => i.id === A.entry.id), false, 'màn chọn công ty không còn A');
  assert.equal(ws.list().items.find((i) => i.id === B.entry.id).mst, B.mst);
  // Không cho tạo lại cùng MST hay chiếm thư mục của tombstone.
  const again = ws.create({ folder: path.join(docs, 'A2'), licenseFile: B.license, company: { TenCty: 'Cong ty A', MST: A.mst } });
  assert.equal(again.code, 'DUPLICATE_MST');
  assert.equal(fs.existsSync(path.join(docs, 'A2')), false, 'từ chối trước khi tạo thư mục');
  // journalOps() đọc theo thứ tự thư mục, không theo thời gian: không dùng .at(-1). Giao dịch gỡ của A phải kết thúc CLEANED; mọi giao dịch gỡ khác (nếu có, ví dụ lần bị từ chối) phải ở trạng thái cuối, không treo.
  const removals = journalOps().filter((o) => o.type === 'REMOVE_COMPANY' && o.identity && o.identity.companyId === A.entry.id);
  assert.equal(removals.filter((o) => o.phase === 'CLEANED').length, 1, 'đúng một giao dịch gỡ A kết thúc CLEANED');
  assert.ok(removals.every((o) => ['CLEANED', 'FAILED'].includes(o.phase)), 'không giao dịch gỡ nào bị treo giữa chừng');
}

// ======== TC-23: đăng ký lại ========
{
  const tomb = ws.registry.snapshot().removed.find((g) => g.id === A.entry.id);
  const back = ws.reattachCompany(A.entry.id);
  assert.equal(back.id, A.entry.id);
  const item = ws.registry.snapshot().items.find((i) => i.id === A.entry.id);
  assert.deepEqual([item.mst, item.databaseId, item.dataDir, item.backupDir, item.licenseDir],
    [tomb.mst, tomb.databaseId, tomb.dataDir, tomb.backupDir, tomb.licenseDir], 'đúng identity và đường dẫn như trước khi gỡ');
  assert.equal(ws.registry.snapshot().removed.some((g) => g.id === A.entry.id), false);
  assert.deepEqual(ws.verifyBinding(ws.list().items.find((i) => i.id === A.entry.id)), { ok: true, state: 'verified' }, 'cổng binding trước khi mở đạt');
  assert.deepEqual(tree(A.dir), goneBefore.A, 'tài khoản/giấy phép/nhật ký xác thực của A KHÔNG bị reset sau đăng ký lại');
  assert.deepEqual(tree(A.backup), goneBefore.backupA, 'sao lưu của A nguyên từng byte');
  assert.deepEqual(tree(B.dir), goneBefore.B);
  const reattaches = journalOps().filter((o) => o.type === 'REATTACH_COMPANY' && o.identity && o.identity.companyId === A.entry.id);
  assert.equal(reattaches.filter((o) => o.phase === 'CLEANED').length, 1, 'đúng một giao dịch đăng ký lại A kết thúc CLEANED');
  assert.ok(reattaches.every((o) => ['CLEANED', 'FAILED'].includes(o.phase)), 'không giao dịch đăng ký lại nào bị treo');
  assert.throws(() => ws.reattachCompany(A.entry.id), (e) => e.code === 'RECOVERY_REQUIRED', 'không có tombstone thì không đăng ký lại');

  // Thư mục dữ liệu bị thay bằng dữ liệu của công ty KHÁC trong lúc đã gỡ: reattach vào sổ được nhưng verifyBinding từ chối (main.js hoàn lại tombstone, không mở).
  ws.removeCompany(A.entry.id, { confirmMst: '0100000041' });
  const bindingFile = path.join(A.dir, 'hak-binding.json');
  const original = fs.readFileSync(bindingFile, 'utf8');
  fs.copyFileSync(path.join(B.dir, 'hak-binding.json'), bindingFile);   // dữ liệu của B đặt vào thư mục của A
  const entry = ws.reattachCompany(A.entry.id);
  const bound = ws.verifyBinding(entry);
  assert.equal(bound.ok, false, 'dữ liệu của công ty khác: binding không khớp');
  assert.equal(bound.code, 'BINDING_MISMATCH');
  ws.removeCompany(A.entry.id, { confirmMst: entry.mst });   // đúng thao tác hoàn lại của main.js
  assert.equal(ws.registry.snapshot().removed.some((g) => g.id === A.entry.id), true, 'đã hoàn lại trạng thái đã gỡ');
  fs.writeFileSync(bindingFile, original);
  const restored = ws.reattachCompany(A.entry.id);
  assert.equal(ws.verifyBinding(restored).ok, true, 'trả đúng binding thì đăng ký lại và mở được');
  assert.deepEqual(tree(A.dir), goneBefore.A, 'sau cả chu trình: A nguyên từng byte');
}

// Khởi động lại (đối tượng mới): trạng thái bền và không còn việc dở.
{
  const again = open();
  assert.deepEqual(again.recover(), { ok: true, results: [] });
  assert.deepEqual(again.registry.snapshot().items.map((i) => i.id).sort(), [A.entry.id, B.entry.id].sort());
  assert.deepEqual(again.registry.snapshot().removed, []);
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log('PASS: TC-02/22/23 — giấy phép B nạp vào A bị từ chối trước ghi (giữ nguyên từng byte); gỡ hồ sơ giữ nguyên dữ liệu/tài khoản/giấy phép/sao lưu; đăng ký lại đúng identity, không reset auth, từ chối dữ liệu công ty khác.');
