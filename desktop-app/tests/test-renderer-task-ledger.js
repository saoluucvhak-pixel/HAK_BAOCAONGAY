'use strict';
// Hồi quy: tác vụ của TRANG đăng ký trong khoảng giữa "bắt đầu điều hướng" và "điều hướng được xác nhận" không được mồ côi (làm cổng thoát treo vĩnh viễn).
// Trước khi sửa: chỉ dọn ở did-start-navigation → tác vụ đăng ký sau đó (tài liệu cũ còn chạy) tồn tại mãi. Nay dọn thêm ở navigationCommitted.
const assert = require('assert'); const fs = require('fs'); const path = require('path');
const { createTaskRegistry } = require('../task-registry');
const { createRendererTaskLedger } = require('../renderer-task-ledger');

const tasks = createTaskRegistry();
const overdue = [];
const ledger = createRendererTaskLedger({ tasks, onOverdue: () => overdue.push(1) });

// Luồng bình thường: begin → có tác vụ; end → hết; end lặp không lỗi.
assert.strictEqual(ledger.begin(1, 7, 'indexeddb'), true); assert.strictEqual(tasks.count(), 1); assert.deepStrictEqual(tasks.names(), ['trang:indexeddb']);
assert.strictEqual(ledger.begin(1, 7, 'indexeddb'), false, 'trùng khóa bị bỏ qua');
assert.strictEqual(ledger.end(1, 7), true); assert.strictEqual(tasks.count(), 0); assert.strictEqual(ledger.end(1, 7), false);
// Đầu vào hỏng bị từ chối, không ném lỗi.
for (const bad of ['x', 1.5, null, undefined, NaN]) assert.strictEqual(ledger.begin(1, bad, 'fetch'), false);
assert.strictEqual(tasks.count(), 0);
// Giới hạn số tác vụ.
{ const small = createRendererTaskLedger({ tasks: createTaskRegistry(), limit: 2 }); for (let i = 1; i <= 5; i++) small.begin(9, i, 'fetch'); assert.ok(small.size() <= 3, 'chặn số tác vụ'); }
// Quá hạn: báo một lần.
ledger.begin(1, 11, 'fetch'); assert.strictEqual(ledger.overdue(1, 11), true); assert.strictEqual(ledger.overdue(1, 11), false); assert.strictEqual(overdue.length, 1); ledger.end(1, 11);

// KỊCH BẢN LỖI: tài liệu cũ đang chạy; điều hướng bắt đầu (dọn lần 1); tài liệu cũ vẫn mở giao dịch ghi; điều hướng được xác nhận.
ledger.begin(2, 1, 'indexeddb');                 // tác vụ hợp lệ của tài liệu cũ
ledger.navigationStarted(2);                      // did-start-navigation: dọn lần 1
assert.strictEqual(tasks.count(), 0);
ledger.begin(2, 2, 'indexeddb');                 // giao dịch mở SAU lần dọn 1, trước khi tài liệu cũ bị hủy → trước đây mồ côi
assert.strictEqual(tasks.count(), 1, 'đang đăng ký (tài liệu cũ vẫn chạy)');
ledger.navigationCommitted(2);                    // did-navigate: dọn lần 2 → hết tác vụ mồ côi
assert.strictEqual(tasks.count(), 0, 'sau khi điều hướng xác nhận không còn tác vụ của tài liệu cũ');
assert.deepStrictEqual(tasks.names(), []);
// Tài liệu mới bắt đầu tác vụ SAU xác nhận thì được giữ (không bị dọn nhầm), và id trùng với tài liệu cũ không va chạm.
assert.strictEqual(ledger.begin(2, 1, 'indexeddb'), true); assert.strictEqual(tasks.count(), 1);
// Điều hướng của cửa sổ khác không đụng tới cửa sổ này.
ledger.navigationCommitted(3); assert.strictEqual(tasks.count(), 1, 'chỉ dọn đúng webContents');
ledger.end(2, 1); assert.strictEqual(tasks.count(), 0);
// drain: sau khi dọn, cổng thoát không chờ tác vụ mồ côi.
(async () => {
  ledger.begin(4, 1, 'indexeddb'); ledger.navigationStarted(4); ledger.begin(4, 2, 'indexeddb'); ledger.navigationCommitted(4);
  const drained = await tasks.drain({ timeoutMs: 50 });
  assert.strictEqual(drained.drained, true, 'không còn tác vụ mồ côi chặn thoát');
  // Nối vào main.js: cả hai sự kiện điều hướng đều dọn sổ.
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert(/contents\.on\('did-start-navigation'[^\n]*dropRendererTasks\(contents\.id\)/.test(main), 'dọn ở did-start-navigation');
  assert(/contents\.on\('did-navigate', \(\) => rendererTasks\.navigationCommitted\(contents\.id\)\)/.test(main), 'dọn ở did-navigate');
  assert(/require\('\.\/renderer-task-ledger'\)/.test(main), 'main dùng renderer-task-ledger');
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert(pkg.build.files.includes('renderer-task-ledger.js'), 'module nằm trong danh sách đóng gói');
  console.log('PASS: sổ tác vụ trang — tác vụ đăng ký giữa bắt đầu và xác nhận điều hướng không mồ côi; cổng thoát không treo.');
})().catch((e) => { console.error(e); process.exit(1); });
