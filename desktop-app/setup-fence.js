'use strict';
// Hàng rào Setup↔APP (TC-64): Setup giữ <root>/system/setup.lock = { pid, startMs } suốt lúc cập nhật. Lock còn hiệu lực khi tiến trình đó CÒN SỐNG và đúng thời điểm khởi chạy đã ghi
// (khác xa ⇒ pid bị tái sử dụng; tiến trình đã chết/Setup bị dừng cưỡng chế ⇒ hết hiệu lực). Lock hỏng/không đọc được ⇒ không chủ nào chứng minh được ⇒ không chặn.
const fs = require('node:fs');
const path = require('node:path');
const { processStartMs } = require('./registry');
const TOLERANCE_MS = 10000;
function isLive(root) {
  try {
    const lock = JSON.parse(fs.readFileSync(path.join(root, 'system', 'setup.lock'), 'utf8'));
    if (!Number.isInteger(lock.pid) || lock.pid <= 0 || !Number.isFinite(lock.startMs)) return false;
    try { process.kill(lock.pid, 0); } catch (error) { if (error.code !== 'EPERM') return false; }
    const actual = processStartMs(lock.pid);
    return actual !== null && Math.abs(actual - lock.startMs) <= TOLERANCE_MS;
  } catch { return false; }
}
module.exports = { isLive };
