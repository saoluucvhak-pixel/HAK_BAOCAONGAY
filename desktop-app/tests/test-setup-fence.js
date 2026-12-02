'use strict';
// Hàng rào Setup↔APP phía APP (setup-fence.js) với tiến trình thật: sống đúng thời điểm khởi chạy → chặn; pid tái sử dụng (khác thời điểm khởi chạy), tiến trình đã chết (Setup bị dừng cưỡng chế),
// lock hỏng/thiếu trường/không có → không chặn. Không sửa/xóa lock.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { isLive } = require('../setup-fence');
const { processStartMs } = require('../registry');
(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hak-fence-'));
  fs.mkdirSync(path.join(root, 'system'));
  const lockFile = path.join(root, 'system', 'setup.lock');
  const write = (value) => fs.writeFileSync(lockFile, typeof value === 'string' ? value : JSON.stringify(value));
  assert.equal(isLive(root), false, 'không có lock');
  const setup = spawn(process.execPath, ['-e', 'setTimeout(()=>{},30000)'], { stdio: 'ignore' });
  await new Promise((resolve) => setTimeout(resolve, 300));
  const start = processStartMs(setup.pid);
  assert(start !== null, 'đọc được thời điểm khởi chạy của tiến trình');
  write({ pid: setup.pid, startMs: start });
  assert.equal(isLive(root), true, 'Setup còn sống đúng thời điểm khởi chạy: chặn');
  write({ pid: setup.pid, startMs: start - 3 * 3600 * 1000 });
  assert.equal(isLive(root), false, 'pid đã đổi chủ (khác thời điểm khởi chạy): không chặn');
  write({ pid: setup.pid, startMs: start });
  setup.kill('SIGKILL');   // Setup bị dừng cưỡng chế giữa chừng
  await new Promise((resolve) => setup.once('exit', resolve));
  assert.equal(isLive(root), false, 'Setup đã bị dừng: lock hết hiệu lực');
  for (const bad of ['{rac', '{}', JSON.stringify({ pid: 'x', startMs: 1 }), JSON.stringify({ pid: process.pid })]) { write(bad); assert.equal(isLive(root), false, 'lock không hợp lệ: ' + bad); }
  assert(fs.existsSync(lockFile), 'APP không xóa/sửa lock của Setup');
  fs.rmSync(root, { recursive: true, force: true });
  console.log('PASS: hàng rào Setup↔APP phía APP — sống đúng chủ chặn; pid tái sử dụng/Setup bị dừng/lock hỏng không chặn; không động tới lock.');
})().catch((error) => { console.error(error); process.exit(1); });
