// Danh mục "không gian dữ liệu" theo công ty: mỗi công ty một thư mục chứa dữ liệu người dùng và giấy phép.
// Không phụ thuộc Electron để kiểm thử riêng. Không bao giờ xóa dữ liệu.
const fs = require('node:fs');
const path = require('node:path');

const REGISTRY = 'workspaces.json';
const LICENSE_FILE = 'license.haklic';
const DEFAULT_ID = 'default';

const clean = (value, max = 200) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const mstKey = (value) => String(value ?? '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();

/** Tên thư mục an toàn trên Windows, vẫn đọc được tiếng Việt. */
function folderName(name, mst) {
  const base = clean(name, 60).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').replace(/[. ]+$/g, '');
  const parts = [mstKey(mst), base].filter(Boolean);
  return parts.join('-') || 'Cong-ty-moi';
}

function sameDir(a, b) {
  const x = path.resolve(a), y = path.resolve(b);
  return process.platform === 'win32' ? x.toLowerCase() === y.toLowerCase() : x === y;
}

function createWorkspaces({ rootDir, defaultDataDir, documentsDir = '' }) {
  const registryFile = path.join(rootDir, REGISTRY);
  const legacy = () => ({ id: DEFAULT_ID, name: '', mst: '', dataDir: defaultDataDir, licenseDir: rootDir, lastOpened: '' });

  function read() {
    try {
      const value = JSON.parse(fs.readFileSync(registryFile, 'utf8'));
      const items = (Array.isArray(value.items) ? value.items : [])
        .filter((item) => item && typeof item.id === 'string' && typeof item.dataDir === 'string' && path.isAbsolute(item.dataDir))
        .map((item) => ({
          id: item.id, name: clean(item.name), mst: clean(item.mst, 40), dataDir: item.dataDir,
          licenseDir: typeof item.licenseDir === 'string' && path.isAbsolute(item.licenseDir) ? item.licenseDir : item.dataDir,
          lastOpened: clean(item.lastOpened, 40),
        }));
      return { items, lastId: typeof value.lastId === 'string' ? value.lastId : '' };
    } catch { return { items: [], lastId: '' }; }
  }

  function write(state) {
    fs.mkdirSync(rootDir, { recursive: true });
    const temp = registryFile + '.tmp-' + process.pid;
    fs.writeFileSync(temp, JSON.stringify({ version: 1, ...state }, null, 2), 'utf8');
    fs.renameSync(temp, registryFile);
  }

  /** Danh sách để hiện; máy chưa có danh mục thì có đúng một không gian mặc định (dữ liệu của bản cài cũ). */
  function list() {
    const state = read();
    const items = state.items.length ? state.items : [legacy()];
    return {
      lastId: state.lastId,
      items: items.map((item) => ({ ...item, missing: !fs.existsSync(item.dataDir) && item.id !== DEFAULT_ID })),
    };
  }

  /** Ghi nhận không gian đang dùng sau khi giấy phép đã được xác minh (thêm mới hoặc cập nhật tên/MST/lần mở). */
  function remember(entry, company = {}) {
    const state = read();
    const items = state.items.length ? state.items : [];
    const now = new Date().toISOString();
    const next = {
      id: entry.id, name: clean(company.TenCty ?? entry.name), mst: clean(company.MST ?? entry.mst, 40),
      dataDir: entry.dataDir, licenseDir: entry.licenseDir, lastOpened: now,
    };
    const at = items.findIndex((item) => item.id === entry.id);
    if (at >= 0) items[at] = next; else items.push(next);
    write({ items, lastId: next.id });
    return next;
  }

  function setLast(id) {
    const state = read();
    write({ items: state.items, lastId: id });
  }

  function suggestFolder(name, mst) {
    return path.join(documentsDir || rootDir, 'HAK', 'BaoCaoNgay', folderName(name, mst));
  }

  /** Kiểm tra thư mục do người dùng chọn cho công ty mới. Trả về { ok, folder } hoặc { ok:false, error }. */
  function checkFolder(folder) {
    if (typeof folder !== 'string' || !folder.trim() || !path.isAbsolute(folder)) return { ok: false, error: 'Hãy chọn một thư mục hợp lệ.' };
    const target = path.resolve(folder);
    if (path.dirname(target) === target) return { ok: false, error: 'Không dùng được ổ đĩa gốc. Hãy chọn một thư mục con.' };
    const known = read().items.concat([legacy()]);
    if (known.some((item) => sameDir(item.dataDir, target) || sameDir(item.licenseDir, target))) {
      return { ok: false, error: 'Thư mục này đang chứa dữ liệu của một công ty khác trong danh sách.' };
    }
    if (fs.existsSync(target)) {
      if (!fs.statSync(target).isDirectory()) return { ok: false, error: 'Đường dẫn này là một file, không phải thư mục.' };
      if (fs.readdirSync(target).length) return { ok: false, error: 'Thư mục này đã có file. Hãy chọn thư mục trống hoặc thư mục mới.' };
    }
    return { ok: true, folder: target };
  }

  /** Tạo không gian mới: thư mục + giấy phép đã xác minh. `licenseFile` được chép sang (không xóa ở đây). */
  function create({ folder, licenseFile, company }) {
    const checked = checkFolder(folder);
    if (!checked.ok) return checked;
    let created = false;
    try {
      if (!fs.existsSync(checked.folder)) { fs.mkdirSync(checked.folder, { recursive: true }); created = true; }
      fs.copyFileSync(licenseFile, path.join(checked.folder, LICENSE_FILE));
      const id = 'ws-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
      const entry = remember({ id, name: '', mst: '', dataDir: checked.folder, licenseDir: checked.folder }, company);
      return { ok: true, entry };
    } catch (error) {
      try { fs.rmSync(path.join(checked.folder, LICENSE_FILE), { force: true }); if (created) fs.rmdirSync(checked.folder); } catch { /* giữ nguyên nếu dọn không được */ }
      return { ok: false, error: 'Không tạo được thư mục dữ liệu: ' + error.message };
    }
  }

  return { list, remember, setLast, suggestFolder, checkFolder, create, read };
}

module.exports = { createWorkspaces, folderName, DEFAULT_ID, LICENSE_FILE };
