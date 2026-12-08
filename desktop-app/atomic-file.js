'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');

/** Ghi tệp trạng thái nhỏ an toàn khi sập: ghi tệp tạm cùng thư mục, fsync, rồi đổi tên thay thế (MoveFileEx một lệnh trên Windows). Lỗi thì xóa tệp tạm, tệp đích còn nguyên. */
function writeFileAtomic(file, text) {
  const temp = file + '.tmp-' + process.pid + '-' + crypto.randomBytes(4).toString('hex');
  let created = false;
  try {
    const fd = fs.openSync(temp, 'wx');
    created = true;
    try { fs.writeFileSync(fd, text, 'utf8'); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(temp, file);
    created = false;
  } finally {
    if (created) { try { fs.rmSync(temp, { force: true }); } catch { /* giữ lỗi ghi gốc */ } }
  }
}
module.exports = { writeFileAtomic };
