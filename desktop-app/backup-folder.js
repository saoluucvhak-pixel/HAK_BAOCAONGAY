// Thư mục sao lưu của app desktop: chọn, nhớ, lưu file sao lưu và đọc lại để khôi phục từ nhật ký.
// Không phụ thuộc Electron (nhận `dialog` từ main.js) để kiểm thử được riêng. Dữ liệu từ giao diện luôn bị kiểm tra lại ở đây.
const fs = require('node:fs');
const path = require('node:path');

const MAX_BYTES = 100 * 1024 * 1024;
const NAME = /^BaoCaoNgay_Backup_(?:Nam_\d{4}_)?\d{4}-\d{2}-\d{2}\.json$/;
const NO_FOLDER = { ok: false, code: 'no-folder', error: 'Chưa chọn thư mục sao lưu.' };

/** Ghi file mới, không ghi đè: ghi vào file tạm rồi đưa vào tên đích. Đĩa đầy/rút USB giữa chừng chỉ để lại file tạm (đã dọn), không để lại file sao lưu cắt cụt mang tên hợp lệ. */
function writeNew(destination, data) {
  const temp = destination + '.tmp-' + process.pid + '-' + Date.now();
  try {
    const fd = fs.openSync(temp, 'wx');
    try { fs.writeSync(fd, data, 0, data.length); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    try { fs.linkSync(temp, destination); } // nguyên tử và không ghi đè: trùng tên báo EEXIST
    catch (error) {
      if (error.code === 'EEXIST') throw error;
      // Ổ không hỗ trợ liên kết cứng (FAT/exFAT của USB): đổi tên sau khi kiểm tra tên chưa có.
      if (fs.existsSync(destination)) { const exists = new Error('exists'); exists.code = 'EEXIST'; throw exists; }
      fs.renameSync(temp, destination);
    }
  } finally { fs.rmSync(temp, { force: true }); }
}

function createBackupFolder({ dialog, getWindow, userDataDir }) {
  const stateFile = path.join(userDataDir, 'backup-folder.json');

  function folder() {
    try {
      const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8')).folder;
      return typeof saved === 'string' && fs.statSync(saved).isDirectory() ? saved : '';
    } catch { return ''; }
  }

  async function choose() {
    const result = await dialog.showOpenDialog(getWindow(), {
      title: 'Chọn thư mục sao lưu',
      properties: ['openDirectory', 'createDirectory'],
      defaultPath: folder() || undefined,
    });
    if (!result || result.canceled || !result.filePaths?.length) return { ok: true, canceled: true };
    const selected = path.resolve(result.filePaths[0]);
    try {
      if (!fs.statSync(selected).isDirectory()) throw new Error('not a directory');
      fs.writeFileSync(stateFile, JSON.stringify({ folder: selected }), 'utf8');
    } catch {
      return { ok: false, error: 'Không dùng được thư mục này. Hãy chọn thư mục khác.' };
    }
    return { ok: true, folder: selected };
  }

  async function save(payload) {
    const { name, bytes } = payload && typeof payload === 'object' ? payload : {};
    if (typeof name !== 'string' || !NAME.test(name)) return { ok: false, error: 'Tên file sao lưu không hợp lệ.' };
    if (!(bytes instanceof Uint8Array) || bytes.length === 0) return { ok: false, error: 'Nội dung file không hợp lệ.' };
    if (bytes.length > MAX_BYTES) return { ok: false, error: 'File quá lớn (tối đa 100 MB).' };
    const directory = folder();
    if (!directory) return NO_FOLDER;
    const stem = name.slice(0, -'.json'.length);
    const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length);
    // Không bao giờ ghi đè: trùng tên thì thêm số.
    for (let copy = 1; copy <= 999; copy++) {
      const destination = path.join(directory, stem + (copy > 1 ? ' (' + copy + ')' : '') + '.json');
      if (path.dirname(destination) !== directory) return { ok: false, error: 'Tên file không hợp lệ.' };
      try {
        writeNew(destination, data);
        return { ok: true, destination };
      } catch (error) {
        if (error.code === 'EEXIST') continue;
        return { ok: false, error: 'Không ghi được file: ' + error.message };
      }
    }
    return { ok: false, error: 'Có quá nhiều file trùng tên trong thư mục này.' };
  }

  async function read(name) {
    // Tên có thể kèm số " (2)" do save() thêm vào.
    const plain = typeof name === 'string' ? name.replace(/ \(\d{1,3}\)\.json$/, '.json') : '';
    if (typeof name !== 'string' || !NAME.test(plain)) return { ok: false, error: 'Tên file sao lưu không hợp lệ.' };
    const directory = folder();
    if (!directory) return NO_FOLDER;
    const target = path.join(directory, name);
    if (path.dirname(target) !== directory) return { ok: false, error: 'Tên file không hợp lệ.' };
    try {
      const info = fs.statSync(target);
      if (!info.isFile()) return { ok: false, error: 'Đây không phải file sao lưu.' };
      if (info.size > MAX_BYTES) return { ok: false, error: 'File quá lớn (tối đa 100 MB).' };
      const text = fs.readFileSync(target, 'utf8');
      try { JSON.parse(text); } catch { return { ok: false, error: 'File sao lưu bị hỏng hoặc bị cắt cụt, không dùng để khôi phục.' }; }
      return { ok: true, text };
    } catch (error) {
      if (error.code === 'ENOENT') return { ok: false, code: 'missing', error: 'Không thấy file trong thư mục sao lưu hiện tại.' };
      return { ok: false, error: 'Không đọc được file: ' + error.message };
    }
  }

  return { choose, folder, save, read };
}

module.exports = { createBackupFolder };
