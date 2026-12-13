// Thư mục lưu báo cáo kiểm lâm của app desktop: chọn, nhớ và ghi file. Không phụ thuộc Electron
// (nhận `dialog` từ main.js) để kiểm thử được riêng. Dữ liệu từ giao diện luôn bị kiểm tra lại ở đây.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { writeFileAtomic } = require('./atomic-file');

const MAX_BYTES = 50 * 1024 * 1024;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const FORMATS = new Set(['docx', 'xlsx', 'pdf']);

function realDate(text) {
  if (typeof text !== 'string' || !DATE.test(text)) return false;
  const [year, month, day] = text.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

// Tệp tạm mồ côi: tiến trình bị giết (SIGKILL, mất điện, sập máy) giữa lúc ghi để lại `.BaoCaoKiemLam_<từ>_<đến>.<pid>.<8 hex>.part` (ẩn, không phải .pdf/.xlsx/.docx).
// Lần lưu sau dọn các tệp đó nếu tiến trình ghi nó không còn sống (hoặc tệp đã quá một ngày) và tệp không mới ghi trong 60 giây. Chỉ đụng tên đúng mẫu này.
const ORPHAN_PART = /^\.BaoCaoKiemLam_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.(\d+)\.[0-9a-f]{8}\.part$/;
function processAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; }
}
function sweepOrphanParts(directory, now = Date.now()) {
  let removed = 0;
  let names = [];
  try { names = fs.readdirSync(directory); } catch { return 0; }
  for (const name of names) {
    const match = ORPHAN_PART.exec(name);
    if (!match) continue;
    const pid = Number(match[1]);
    if (pid === process.pid) continue; // có thể là lần lưu đang chạy của chính tiến trình này
    try {
      const file = path.join(directory, name);
      const stat = fs.lstatSync(file);
      if (!stat.isFile()) continue;
      const age = now - stat.mtimeMs;
      if (age < 60_000) continue;
      if (processAlive(pid) && age < 24 * 3600_000) continue;
      fs.unlinkSync(file); removed++;
    } catch { /* dọn là cố gắng thêm, không làm hỏng lần lưu */ }
  }
  return removed;
}

function createForestryExport({ dialog, getWindow, userDataDir, validateFolder = null }) {
  const stateFile = path.join(userDataDir, 'forestry-export-folder.json');

  function folder() {
    try {
      const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8')).folder;
      return typeof saved === 'string' && fs.statSync(saved).isDirectory() ? saved : '';
    } catch { return ''; }
  }

  async function choose() {
    const result = await dialog.showOpenDialog(getWindow(), {
      title: 'Chọn thư mục lưu báo cáo kiểm lâm',
      properties: ['openDirectory', 'createDirectory'],
      defaultPath: folder() || undefined,
    });
    if (!result || result.canceled || !result.filePaths?.length) return { ok: true, canceled: true };
    let selected = path.resolve(result.filePaths[0]);
    if (validateFolder) {
      // Thư mục xuất không được chồng lấn dữ liệu của công ty nào (V3.3 §05: không dùng chung đường dẫn xuất chứa dữ liệu).
      try { selected = validateFolder(selected); } catch (error) {
        return { ok: false, code: error.code || 'DATA_DIR_CONFLICT', error: error.safeMessage || 'Không dùng được thư mục này. Hãy chọn thư mục khác.' };
      }
    }
    try {
      if (!fs.statSync(selected).isDirectory()) throw new Error('not a directory');
      writeFileAtomic(stateFile, JSON.stringify({ folder: selected }));
    } catch {
      return { ok: false, error: 'Không dùng được thư mục này. Hãy chọn thư mục khác.' };
    }
    return { ok: true, folder: selected };
  }

  async function save(payload) {
    const { from, to, format, bytes } = payload && typeof payload === 'object' ? payload : {};
    if (!realDate(from) || !realDate(to)) return { ok: false, error: 'Khoảng ngày không hợp lệ.' };
    if (!FORMATS.has(format)) return { ok: false, error: 'Định dạng file không được hỗ trợ.' };
    if (!(bytes instanceof Uint8Array) || bytes.length === 0) return { ok: false, error: 'Nội dung file không hợp lệ.' };
    if (bytes.length > MAX_BYTES) return { ok: false, error: 'File quá lớn (tối đa 50 MB).' };
    const directory = folder();
    if (!directory) return { ok: false, code: 'no-folder', error: 'Chưa chọn thư mục lưu.' };
    if (validateFolder) {
      // Kiểm lại ngay trước khi ghi (giảm TOCTOU): thư mục có thể đã bị thay bằng liên kết hoặc nay trùng dữ liệu công ty khác.
      try { validateFolder(directory); } catch (error) {
        return { ok: false, code: error.code || 'DATA_DIR_CONFLICT', error: (error.safeMessage || 'Thư mục lưu không còn hợp lệ.') + ' Hãy chọn lại thư mục lưu.' };
      }
    }
    sweepOrphanParts(directory);
    const base = 'BaoCaoKiemLam_' + from + '_' + to;
    const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length);
    // Không bao giờ ghi đè: cùng khoảng ngày nhưng khác nội dung (vd. mẫu 04/14 và mẫu 29) thì thêm số như trình duyệt.
    // Ghi ra tệp tạm (đuôi .part, không phải .pdf/.xlsx/.docx) rồi mới đặt tên chính thức: hết dung lượng, mất quyền ghi hay tiến trình bị tắt giữa chừng
    // chỉ để lại tệp tạm (được dọn ngay nếu tiến trình còn chạy), không bao giờ để lại một báo cáo cụt mang tên thật.
    const temporary = path.join(directory, '.' + base + '.' + process.pid + '.' + crypto.randomBytes(4).toString('hex') + '.part');
    try {
      fs.writeFileSync(temporary, data, { flag: 'wx' });
      try { const handle = fs.openSync(temporary, 'r+'); try { fs.fsyncSync(handle); } finally { fs.closeSync(handle); } } catch { /* đẩy xuống đĩa là cố gắng thêm, không bắt buộc */ }
      for (let copy = 1; copy <= 999; copy++) {
        const destination = path.join(directory, base + (copy > 1 ? ' (' + copy + ')' : '') + '.' + format);
        if (path.dirname(destination) !== directory) return { ok: false, error: 'Tên file không hợp lệ.' };
        try {
          fs.linkSync(temporary, destination); // nguyên tử và không ghi đè: đã có tên này thì EEXIST
          return { ok: true, destination };
        } catch (error) {
          if (error.code === 'EEXIST') continue;
          if (!['EPERM', 'ENOTSUP', 'EXDEV', 'EOPNOTSUPP', 'ENOSYS', 'EINVAL', 'EISDIR'].includes(error.code)) return { ok: false, error: 'Không ghi được file: ' + error.message };
          // Ổ không hỗ trợ liên kết cứng (FAT/exFAT báo EISDIR/EPERM, chia sẻ mạng): đổi tên tệp tạm, sau khi kiểm tên đích chưa có.
          if (fs.existsSync(destination)) continue;
          try { fs.renameSync(temporary, destination); return { ok: true, destination }; } catch (renameError) { return { ok: false, error: 'Không ghi được file: ' + renameError.message }; }
        }
      }
    } catch (error) {
      return { ok: false, error: 'Không ghi được file: ' + error.message };
    } finally {
      try { fs.unlinkSync(temporary); } catch { /* đã đổi tên hoặc chưa tạo */ }
    }
    return { ok: false, error: 'Có quá nhiều file trùng tên trong thư mục này.' };
  }

  return { choose, folder, save };
}

module.exports = { createForestryExport, sweepOrphanParts, MAX_BYTES };
