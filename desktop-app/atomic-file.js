'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');

function sleep(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }
/** Đổi tên thay thế; thử lại ngắn khi Windows báo tệp đích đang bị giữ tạm (EPERM/EBUSY), lỗi khác ném ngay. */
function renameRetry(from, to, attempts = 8) {
  for (let i = 0; ; i++) {
    try { fs.renameSync(from, to); return; } catch (error) {
      if (!['EPERM', 'EBUSY'].includes(error && error.code) || i >= attempts - 1) throw error;
      sleep(50 * (i + 1));
    }
  }
}

/** Ghi tệp trạng thái nhỏ an toàn khi sập: ghi tệp tạm cùng thư mục, fsync, rồi đổi tên thay thế (MoveFileEx một lệnh trên Windows). Lỗi thì xóa tệp tạm, tệp đích còn nguyên. */
function writeFileAtomic(file, text) {
  const temp = file + '.tmp-' + process.pid + '-' + crypto.randomBytes(4).toString('hex');
  let created = false;
  try {
    const fd = fs.openSync(temp, 'wx');
    created = true;
    try { fs.writeFileSync(fd, text, 'utf8'); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    renameRetry(temp, file);
    created = false;
  } finally {
    if (created) { try { fs.rmSync(temp, { force: true }); } catch { /* giữ lỗi ghi gốc */ } }
  }
}
module.exports = { writeFileAtomic };
