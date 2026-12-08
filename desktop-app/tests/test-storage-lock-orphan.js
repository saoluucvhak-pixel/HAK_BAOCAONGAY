'use strict';
// STORAGE / BC-R01: khóa danh mục mồ côi do LỖI NHẢ KHÓA. Trước khi sửa: rmSync lỗi làm giao dịch (đã commit) ném lỗi, khóa còn lại mang pid+thời điểm
// khởi chạy của chính tiến trình sống nên mọi thao tác sau báo DATA_LOCKED đến khi khởi động lại. Nay: nhả khóa không ném lỗi, khóa mồ côi của chính mình được dọn.
// Khóa đang được giữ THẬT (kể cả bởi registry khác cùng tiến trình) và khóa của tiến trình khác vẫn không bị chiếm.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRegistry } = require('../registry');
const PRODUCT = 'com.hakgroup.baocaongay';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-lock-orphan-'));
const root = path.join(tmp, 'root'); fs.mkdirSync(root);
const lockFile = path.join(root, 'companies.json.lock');
const make = () => createRegistry({ rootDir: root, productId: PRODUCT, lockStaleMs: 60000, lockWaitMs: 300 });
const failRemoveLock = (times) => {
  const original = fs.rmSync; let left = times;
  fs.rmSync = function (target, ...rest) {
    if (String(target) === lockFile && left > 0) { left--; const e = new Error('EPERM: mô phỏng (antivirus giữ tệp)'); e.code = 'EPERM'; throw e; }
    return original.call(this, target, ...rest);
  };
  return () => { fs.rmSync = original; };
};
const company = (n) => { const dir = path.join(tmp, 'data-' + n); fs.mkdirSync(dir, { recursive: true }); return { mst: '010000000' + n, ten: 'Cong ty ' + n + ' (gia)', dataDir: dir }; };

(() => {
  // 1) Lỗi nhả khóa: giao dịch đã commit KHÔNG báo lỗi; khóa mồ côi còn lại mang pid của chính mình.
  const reg = make();
  const restore = failRemoveLock(1);
  let added;
  try { added = reg.add(company(1)); } finally { restore(); }
  assert.ok(added, 'giao dịch đã commit trả kết quả dù nhả khóa lỗi');
  assert.equal(fs.existsSync(lockFile), true, 'khóa mồ côi còn lại (mô phỏng đúng sự cố)');
  assert.equal(JSON.parse(fs.readFileSync(lockFile, 'utf8')).pid, process.pid, 'khóa mang pid của tiến trình SỐNG này');

  // 2) Thao tác sau KHÔNG báo DATA_LOCKED, không phải đợi hết hạn: dọn khóa mồ côi rồi chạy bình thường (ghi được, đọc lại thấy cả hai).
  const t0 = Date.now();
  reg.add(company(2));
  assert.ok(Date.now() - t0 < 250, 'không phải đợi hết lockWaitMs');
  assert.equal(fs.existsSync(lockFile), false, 'khóa đã được nhả sạch');
  assert.equal(make().snapshot().items.length, 2);
  assert.deepEqual(fs.readdirSync(root).filter((f) => f.includes('.own-') || f.includes('.stale-')), [], 'không để lại tệp tạm');

  // 3) Lỗi nhả khóa lặp lại nhiều lần liên tiếp vẫn không kẹt.
  for (let n = 3; n <= 5; n++) { const r = failRemoveLock(1); try { make().add(company(n)); } finally { r(); } }
  make().add(company(6));
  assert.equal(make().snapshot().items.length, 6);

  // 4) Khóa đang được GIỮ THẬT trong tiến trình (registry khác cùng tiến trình đang giữa giao dịch) KHÔNG bị coi là mồ côi.
  const a = make(), b = make();
  a.runLocked(() => {
    assert.throws(() => b.runLocked(() => 'khong-duoc-vao'), (e) => e.code === 'DATA_LOCKED', 'khóa đang giữ thật không bị chiếm');
    assert.equal(fs.existsSync(lockFile), true);
  });
  assert.equal(fs.existsSync(lockFile), false);

  // 5) Khóa mang pid của mình nhưng thời điểm khởi chạy lệch (pid tái sử dụng/khóa giả) hoặc của tiến trình khác còn sống: KHÔNG bị dọn như mồ côi.
  const foreign = JSON.stringify({ pid: process.ppid, start: Date.now() - 1000, nonce: 'aa' });
  fs.writeFileSync(lockFile, foreign);
  assert.throws(() => make().runLocked(() => 1), (e) => e.code === 'DATA_LOCKED', 'khóa của tiến trình khác còn sống không bị chiếm');
  assert.equal(fs.readFileSync(lockFile, 'utf8'), foreign, 'nội dung khóa người khác không đổi');
  fs.rmSync(lockFile);
  console.log('PASS: STORAGE lock orphan — nhả khóa lỗi không làm hỏng giao dịch, khóa mồ côi của chính mình được dọn, khóa giữ thật/của người khác không bị chiếm.');
})();
fs.rmSync(tmp, { recursive: true, force: true });
