// Audit theo hồ sơ/bản cài (HAK Group V3.3 §09). Không phụ thuộc Electron.
// Chỉ ghi các trường trong danh sách cho phép (không mật khẩu, token, payload giấy phép, dữ liệu nghiệp vụ, văn bản tự do).
// Append-only: không tự xóa/ghi đè; quay file theo tháng và theo dung lượng. Ghi không được → ném lỗi để thao tác bắt buộc-audit không commit.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SCHEMA_VERSION = 1;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const FIELDS = ['action', 'result', 'errorCode', 'permission', 'role', 'actorId', 'companyId', 'operationId', 'mode'];
const CODE = /^[A-Za-z0-9_.:-]{1,64}$/;

function createAudit({ dir, productId, now = () => new Date() }) {
  function fileFor(stamp) {
    const month = stamp.slice(0, 7).replace('-', '');
    for (let part = 0; ; part++) {
      const file = path.join(dir, 'audit-' + month + (part ? '.' + part : '') + '.jsonl');
      let size = 0;
      try { size = fs.statSync(file).size; } catch { return file; }
      if (size < MAX_FILE_BYTES) return file;
    }
  }

  return {
    dir,
    /** Ghi một sự kiện. Giá trị không khớp mẫu mã (CODE) bị thay bằng 'INVALID', không bao giờ ghi nguyên văn dữ liệu lạ. */
    append(event) {
      const stamp = now().toISOString();
      const entry = { version: SCHEMA_VERSION, eventId: crypto.randomUUID(), ts: stamp, productId };
      for (const field of FIELDS) {
        if (event[field] === undefined || event[field] === null) continue;
        const value = String(event[field]);
        entry[field] = CODE.test(value) ? value : 'INVALID';
      }
      if (!entry.action) throw new Error('Sự kiện audit thiếu action.');
      fs.mkdirSync(dir, { recursive: true });
      const fd = fs.openSync(fileFor(stamp), 'a');
      try { fs.writeSync(fd, JSON.stringify(entry) + '\n'); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      return entry;
    },
    /** Đọc lại để kiểm thử/hiển thị; dòng hỏng bị bỏ qua nhưng đếm lại. */
    read() {
      const events = []; let bad = 0;
      let names = [];
      try { names = fs.readdirSync(dir).filter((n) => /^audit-\d{6}(\.\d+)?\.jsonl$/.test(n)).sort(); } catch { return { events, bad }; }
      for (const name of names) {
        for (const line of fs.readFileSync(path.join(dir, name), 'utf8').split('\n')) {
          if (!line) continue;
          try { events.push(JSON.parse(line)); } catch { bad++; }
        }
      }
      return { events, bad };
    },
  };
}

module.exports = { createAudit, SCHEMA_VERSION, FIELDS };
