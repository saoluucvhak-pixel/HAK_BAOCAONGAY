// So sánh thông tin công ty trong giấy phép HAK với thông tin công ty cũ đang lưu trên máy, và tách dữ liệu cũ
// khi người dùng cài cho công ty khác. Không phụ thuộc Electron để kiểm thử được riêng. Không bao giờ xóa dữ liệu.
const fs = require('node:fs');
const path = require('node:path');

const FIELDS = [['TenCty', 'Tên công ty'], ['DiaChi', 'Địa chỉ'], ['SDT', 'Số điện thoại']];
// Nơi trình duyệt nhúng của app giữ dữ liệu người dùng nhập (danh mục, ngân hàng/WO, lịch sử kiểm lâm, khoản vay).
const DATA_FOLDERS = ['Local Storage', 'IndexedDB'];

const text = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
const normalizeMst = (value) => String(value ?? '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
// MST đầy đủ (Registry V2): 10 số, 10 số-3 số hoặc 13 số liền → chuẩn tắc "10" hoặc "10-3". Trụ sở và chi nhánh là HAI công ty dữ liệu khác nhau:
// không so 10 số đầu để cấp quyền sở hữu dữ liệu. MST sai định dạng coi là khác (fail closed).
function fullMst(value) {
  const match = /^(\d{10})(\d{3})?$/.exec(normalizeMst(value));
  return match ? match[1] + (match[2] ? '-' + match[2] : '') : null;
}

function assess(previous, next) {
  const old = previous && typeof previous === 'object' ? previous : {};
  if (!text(old.TenCty) && !normalizeMst(old.MST)) return { kind: 'first', changes: [] };
  const result = {
    kind: 'same', changes: [], oldMst: text(old.MST), newMst: text(next?.MST),
    oldName: text(old.TenCty), newName: text(next?.TenCty),
  };
  const oldRaw = normalizeMst(old.MST), newRaw = normalizeMst(next?.MST);
  if (oldRaw !== newRaw) {
    const oldKey = fullMst(old.MST), newKey = fullMst(next?.MST);
    if (!oldRaw) {
      // Dữ liệu cũ chưa có MST: chỉ là gán MST (cần xác thực quản trị bản cài), không tự gán nếu tên công ty khác.
      result.kind = result.oldName && result.newName && result.oldName.toLowerCase() !== result.newName.toLowerCase() ? 'mst-changed' : 'mst-added';
    } else if (!newRaw || !oldKey || !newKey || oldKey !== newKey) result.kind = 'mst-changed';
  }
  if (result.kind === 'same' && fullMst(old.MST) && fullMst(old.MST) === fullMst(next?.MST)) { /* cùng MST đầy đủ, khác cách viết */ }
  for (const [field, label] of FIELDS) {
    if (text(old[field]) !== text(next?.[field])) result.changes.push({ field, label, old: text(old[field]), new: text(next?.[field]) });
  }
  if (result.kind === 'same' && result.changes.length) result.kind = 'details-changed';
  return result;
}

function describe(result) {
  const shown = (value) => value || '(trống)';
  if (result.kind === 'mst-changed') return {
    kind: result.kind, title: 'Giấy phép thuộc công ty khác với dữ liệu hiện tại',
    message: 'Dữ liệu hiện tại thuộc "' + shown(result.oldName) + '" (MST ' + shown(result.oldMst) + ').\n' +
      'Giấy phép mới cấp cho "' + shown(result.newName) + '" (MST ' + shown(result.newMst) + ').\n\n' +
      'Nếu cài cho công ty mới, nên tách dữ liệu cũ ra thư mục riêng để không lẫn sang công ty này. Dữ liệu cũ không xóa, vẫn nằm trong thư mục "Du-lieu-cu".',
  };
  if (result.kind === 'mst-added') return {
    kind: result.kind, title: 'Dữ liệu hiện tại chưa có mã số thuế',
    message: 'Dữ liệu hiện tại chưa có mã số thuế. Ứng dụng sẽ ghi mã số thuế ' + shown(result.newMst) + ' từ giấy phép của "' + shown(result.newName) + '".',
  };
  if (result.kind === 'details-changed') return {
    kind: result.kind, title: 'Thông tin công ty trong giấy phép đã thay đổi',
    message: (result.newMst ? 'Cùng mã số thuế ' + result.newMst + ' nhưng thông' : 'Thông') + ' tin trong giấy phép khác dữ liệu cũ. Ứng dụng sẽ cập nhật:\n' +
      result.changes.map((c) => '• ' + c.label + ': ' + shown(c.old) + ' → ' + shown(c.new)).join('\n'),
  };
  return null;
}

function stampOf(now) {
  const iso = now.toISOString(); // UTC: tên thư mục không đổi theo múi giờ máy
  return iso.slice(0, 10).replaceAll('-', '') + '-' + iso.slice(11, 19).replaceAll(':', '');
}

/** Chuyển dữ liệu người dùng cũ sang Du-lieu-cu/<ngày-giờ>-<MST>. Không xóa gì, không đụng tài khoản đăng nhập. */
function splitOldData(userDataDir, { mst = '', now = new Date(), config = null, folder: resume = '' } = {}) {
  const present = DATA_FOLDERS.filter((name) => fs.existsSync(path.join(userDataDir, name)));
  if (!present.length) return { ok: true, moved: [], folder: '' };
  const root = path.join(userDataDir, 'Du-lieu-cu');
  const base = stampOf(now) + '-' + (String(mst).replace(/[^0-9A-Za-z]/g, '') || 'khong-MST');
  let folder = path.join(root, base);
  // Tiếp tục một lần tách dở dang: dùng lại đúng thư mục đó (chỉ khi nằm trong Du-lieu-cu), không tạo thư mục thứ hai.
  if (resume && path.dirname(path.resolve(resume)) === root && fs.existsSync(resume)) folder = path.resolve(resume);
  else for (let n = 2; fs.existsSync(folder); n++) folder = path.join(root, base + '-' + n);
  const moved = [];
  try {
    fs.mkdirSync(folder, { recursive: true });
    // Bản sao cấu hình công ty cũ: lấy từ tham số (đã đổi sang công ty mới) hoặc sao chép file hiện tại.
    const current = path.join(userDataDir, 'company-config.json');
    if (config) fs.writeFileSync(path.join(folder, 'company-config.json'), JSON.stringify(config, null, 2), 'utf8');
    else if (fs.existsSync(current)) fs.copyFileSync(current, path.join(folder, 'company-config.json'));
    for (const name of present) {
      fs.renameSync(path.join(userDataDir, name), path.join(folder, name));
      moved.push(name);
    }
  } catch (error) {
    return { ok: false, moved, folder, error: 'Không tách được dữ liệu cũ: ' + error.message };
  }
  return { ok: true, moved, folder };
}

module.exports = { assess, describe, splitOldData, normalizeMst, fullMst };
