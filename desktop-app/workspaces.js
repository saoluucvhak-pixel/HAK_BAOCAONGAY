// Lớp tương thích cho main.js: danh mục "không gian dữ liệu" theo công ty trên Registry v2 (registry.js).
// Không phụ thuộc Electron để kiểm thử riêng. Không bao giờ xóa dữ liệu.
const fs = require('node:fs');
const path = require('node:path');
const { createRegistry, RegistryError } = require('./registry');

const LICENSE_FILE = 'license.haklic';
const DEFAULT_ID = 'default';

const clean = (value, max = 200) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const PRODUCT_ID = 'com.hakgroup.baocaongay';
const BINDING_FILE = 'hak-binding.json';
const mstKey = (value) => String(value ?? '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();

/** Tên thư mục an toàn trên Windows, vẫn đọc được tiếng Việt. */
function folderName(name, mst) {
  const base = clean(name, 60).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').replace(/[. ]+$/g, '');
  const parts = [mstKey(mst), base].filter(Boolean);
  return parts.join('-') || 'Cong-ty-moi';
}

function createWorkspaces({ rootDir, defaultDataDir, documentsDir = '' }) {
  const legacy = () => ({ id: DEFAULT_ID, name: '', mst: '', dataDir: defaultDataDir, licenseDir: rootDir, lastOpened: '' });
  const registry = createRegistry({
    rootDir, productId: PRODUCT_ID,
    reserved: () => [{ id: DEFAULT_ID, dirs: [defaultDataDir, rootDir] }],
  });
  const toEntry = (item) => ({
    id: item.id, name: item.ten, mst: item.mst || '', dataDir: item.dataDir, licenseDir: item.licenseDir, backupDir: item.backupDir || '',
    databaseId: item.databaseId, lifecycle: item.lifecycle, lastOpened: item.lastUsedAt || '',
  });
  const failure = (error) => (error instanceof RegistryError
    ? { ok: false, error: error.safeMessage, code: error.code }
    : { ok: false, error: 'Không ghi được danh mục công ty: ' + error.message });

  /** Danh sách để hiện. Danh mục hỏng/không đọc được: KHÔNG rơi về mặc định (không tạo danh mục trắng), trả `error`. */
  function list() {
    let state;
    try { state = registry.snapshot(); } catch (error) {
      if (!(error instanceof RegistryError)) throw error;
      return { lastId: '', items: [], error: { code: error.code, safeMessage: error.safeMessage, retryable: error.retryable } };
    }
    const items = state.items.length ? state.items.map(toEntry) : [legacy()];
    return {
      lastId: state.lastUsedId || '',
      items: items.map((item) => ({ ...item, missing: !fs.existsSync(item.dataDir) && item.id !== DEFAULT_ID })),
    };
  }

  /** Dạng thô để main.js đọc lastId; ném RegistryError nếu danh mục không đọc được. */
  function read() {
    const state = registry.snapshot();
    return { items: state.items.map(toEntry), lastId: state.lastUsedId || '' };
  }

  /** Ghi nhận không gian đang dùng sau khi giấy phép đã được xác minh (thêm mới hoặc cập nhật tên/MST/lần mở). */
  function remember(entry, company = {}) {
    return toEntry(registry.upsertKnown({
      id: entry.id, ten: company.TenCty ?? entry.name, mst: company.MST ?? entry.mst, dataDir: entry.dataDir, licenseDir: entry.licenseDir,
    }));
  }

  /** Kiểm tra giấy phép/công ty có hợp lệ với hồ sơ đã đăng ký (MST_MISMATCH, DUPLICATE_MST) trước khi áp dụng. Ném RegistryError. */
  function assertCompatible(entry, company = {}) {
    registry.checkKnown({ id: entry.id, ten: company.TenCty ?? entry.name, mst: company.MST ?? entry.mst, dataDir: entry.dataDir, licenseDir: entry.licenseDir });
  }

  function setLast(id) { registry.setLastUsed(id); }

  function suggestFolder(name, mst) {
    return path.join(documentsDir || rootDir, 'HAK', 'BaoCaoNgay', folderName(name, mst));
  }

  /** Kiểm tra thư mục do người dùng chọn cho công ty mới. Trả về { ok, folder } hoặc { ok:false, error }. */
  function checkFolder(folder) {
    try { return { ok: true, folder: registry.validateDir(folder, { operation: 'CREATE_NEW' }) }; } catch (error) {
      if (error instanceof RegistryError && error.code === 'PATH_INVALID') return { ok: false, error: 'Hãy chọn một thư mục hợp lệ. ' + error.safeMessage, code: error.code };
      return failure(error);
    }
  }

  /** Tạo không gian mới: thư mục + giấy phép đã xác minh + binding. `licenseFile` được chép sang (không xóa ở đây). */
  function create({ folder, licenseFile, company }) {
    const checked = checkFolder(folder);
    if (!checked.ok) return checked;
    let created = false;
    try {
      if (!fs.existsSync(checked.folder)) { fs.mkdirSync(checked.folder, { recursive: true }); created = true; }
      fs.copyFileSync(licenseFile, path.join(checked.folder, LICENSE_FILE));
      const entry = registry.add({ mst: String(company?.MST ?? ''), ten: company?.TenCty ?? '', dataDir: checked.folder, licenseDir: checked.folder, operation: 'OPEN_EXISTING' });
      try {
        fs.writeFileSync(path.join(checked.folder, BINDING_FILE), JSON.stringify({
          format: 'hak-binding-v1', productId: PRODUCT_ID, mst: entry.mst, databaseId: entry.databaseId, schemaVersion: 1,
        }, null, 2), 'utf8');
      } catch (error) {
        // Binding không ghi được thì không để hồ sơ nửa vời trong danh mục.
        registry.remove(entry.id, { confirmMst: entry.mst });
        throw error;
      }
      registry.setLastUsed(entry.id);
      return { ok: true, entry: toEntry(entry) };
    } catch (error) {
      try { fs.rmSync(path.join(checked.folder, LICENSE_FILE), { force: true }); fs.rmSync(path.join(checked.folder, BINDING_FILE), { force: true }); if (created) fs.rmdirSync(checked.folder); } catch { /* giữ nguyên nếu dọn không được */ }
      return failure(error);
    }
  }

  return { list, remember, assertCompatible, setLast, suggestFolder, checkFolder, create, read, registry };
}

module.exports = { createWorkspaces, folderName, DEFAULT_ID, LICENSE_FILE, PRODUCT_ID, BINDING_FILE };
