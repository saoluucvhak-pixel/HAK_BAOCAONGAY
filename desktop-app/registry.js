// Registry hồ sơ công ty v2 (HAK Group V3.3 §05). Không phụ thuộc Electron; không bao giờ xóa dữ liệu nghiệp vụ.
//  - companies.json: schemaVersion 2, productId, defaultId, lastUsedId, items[], removed[] (tombstone).
//  - Ghi atomic (temp cùng thư mục + fsync + rename), tuần tự hóa bằng khóa file, giữ bản last-known-good (.lkg).
//  - File hỏng: thử .lkg; không có bản tốt thì RECOVERY_REQUIRED và KHÔNG ghi đè, KHÔNG tạo registry rỗng.
//  - Migration từ workspaces.json (v1) idempotent, giữ nguyên file v1; MST không hợp lệ/trùng vào recovery, không sửa âm thầm.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SCHEMA_VERSION = 2;
const FILE = 'companies.json';
const LKG_FILE = 'companies.json.lkg';
const LOCK_FILE = 'companies.json.lock';
const V1_FILE = 'workspaces.json';
const LOCK_STALE_MS = 30000;

/** Thời điểm khởi chạy (ms epoch) của tiến trình `pid` theo hệ điều hành; null = không xác định (khi đó KHÔNG được phá khóa). */
function processStartMs(pid) {
  try {
    if (process.platform === 'linux') {
      const stat = fs.readFileSync('/proc/' + pid + '/stat', 'utf8');
      const ticks = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19]);   // trường 22: starttime (ticks từ lúc khởi động máy)
      const boot = Number(/^btime (\d+)/m.exec(fs.readFileSync('/proc/stat', 'utf8'))?.[1]);
      return Number.isFinite(ticks) && Number.isFinite(boot) ? boot * 1000 + ticks * 10 : null;
    }
    if (process.platform === 'win32') {
      const out = require('node:child_process').execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
        '[DateTimeOffset]::new((Get-Process -Id ' + Number(pid) + ' -ErrorAction Stop).StartTime.ToUniversalTime()).ToUnixTimeMilliseconds()'],
        { encoding: 'utf8', windowsHide: true, timeout: 15000 });
      const value = Number(String(out).trim());
      return Number.isFinite(value) ? value : null;
    }
  } catch { /* không đọc được: không xác định */ }
  return null;
}
const OWN_START_MS = Math.round(Date.now() - process.uptime() * 1000);
const START_TOLERANCE_MS = 10000;
const newToken = () => JSON.stringify({ pid: process.pid, start: OWN_START_MS, nonce: crypto.randomBytes(8).toString('hex') });
function parseToken(text) {
  try { const t = JSON.parse(text); if (Number.isInteger(t.pid) && t.pid > 0 && Number.isFinite(t.start) && typeof t.nonce === 'string') return t; } catch { /* định dạng cũ hoặc hỏng */ }
  const legacy = /^(\d+):/.exec(String(text));
  return legacy ? { pid: Number(legacy[1]), start: null, nonce: '' } : null;
}

/**
 * Khóa chỉ bị coi là bỏ rơi khi QUÁ HẠN và chủ khóa đã chắc chắn không còn: tiến trình không tồn tại, hoặc pid đang do một tiến trình KHÁC
 * (khởi chạy lệch thời điểm ghi trong khóa → pid bị tái sử dụng), hoặc nội dung khóa hỏng/rỗng (tiến trình chết giữa lúc tạo).
 * Không có "trần thời gian cứng": giao dịch kéo dài của tiến trình còn sống không bao giờ bị chiếm; không xác định được thì giữ khóa.
 */
function isStaleLock(target, staleMs = LOCK_STALE_MS) {
  const age = Date.now() - fs.statSync(target).mtimeMs;
  if (age <= staleMs) return false;
  let text = '';
  try { text = fs.readFileSync(target, 'utf8'); } catch (error) { return error.code === 'ENOENT' ? false : false; }
  const token = parseToken(text);
  if (!token) return true;
  try { process.kill(token.pid, 0); }
  catch (error) { if (error.code !== 'EPERM') return true; }   // ESRCH: đã chết; EPERM: còn sống (khác người dùng)
  if (token.start === null) return false;                       // khóa định dạng cũ, pid còn sống: không chứng minh được pid đã đổi chủ
  const actual = processStartMs(token.pid);
  return actual !== null && Math.abs(actual - token.start) > START_TOLERANCE_MS;
}
const LOCK_WAIT_MS = 3000;
/** Khóa danh mục đang được GIỮ THẬT trong tiến trình này (đường dẫn khóa). Khóa mang pid+thời điểm khởi chạy của CHÍNH MÌNH nhưng không nằm ở đây là khóa mồ côi do lỗi nhả khóa để lại. */
const ACTIVE_LOCKS = new Set();
function isOwnOrphanText(text, lockPath) {
  if (ACTIVE_LOCKS.has(lockPath)) return false;
  const token = parseToken(text);
  return !!token && token.pid === process.pid && token.start !== null && Math.abs(token.start - OWN_START_MS) <= START_TOLERANCE_MS;
}
const isWindows = process.platform === 'win32';

class RegistryError extends Error {
  constructor(code, safeMessage, extra = {}) {
    super(safeMessage);
    this.name = 'RegistryError';
    this.code = code;
    this.safeMessage = safeMessage;
    this.operationId = extra.operationId || '';
    this.retryable = !!extra.retryable;
  }
}

const clean = (value, max = 200) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const fold = (value) => (isWindows ? value.toLowerCase() : value);

/** 10 số, hoặc 10 số-3 số; chấp nhận 13 số liền. Từ chối kiểu số (mất số 0 đầu), ký tự lạ, dấu gạch sai. */
function normalizeMst(raw) {
  if (typeof raw !== 'string') throw new RegistryError('INVALID_MST', 'Mã số thuế phải là chuỗi ký tự.');
  const match = /^(\d{10})(?:-(\d{3})|(\d{3}))?$/.exec(raw.trim());
  if (!match) throw new RegistryError('INVALID_MST', 'Mã số thuế không đúng định dạng (10 số, 10 số-3 số hoặc 13 số liền).');
  const branch = match[2] || match[3];
  return branch ? match[1] + '-' + branch : match[1];
}

function isInside(child, parent) {
  const rel = path.relative(fold(parent), fold(child));
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
}

/**
 * Đường dẫn chuẩn tắc: tuyệt đối, không '..', không UNC, không đi qua symlink/junction/reparse point.
 * Phần chưa tồn tại được nối vào tổ tiên gần nhất đã tồn tại (đã realpath).
 */
function canonicalize(input, { allowUnc = false } = {}) {
  const invalid = (message) => new RegistryError('PATH_INVALID', message);
  if (typeof input !== 'string' || !input.trim() || input.includes('\0')) throw invalid('Đường dẫn không hợp lệ.');
  if (!path.isAbsolute(input)) throw invalid('Đường dẫn phải là đường dẫn tuyệt đối.');
  if (input.split(/[\\/]+/).includes('..')) throw invalid('Đường dẫn không được chứa "..".');
  if (isWindows && !allowUnc && /^[\\/]{2}/.test(input)) throw invalid('Chưa hỗ trợ thư mục mạng (UNC); hãy dùng ổ đĩa cục bộ.');
  const absolute = path.resolve(input);
  const rest = [];
  let probe = absolute;
  // lstat (không theo liên kết): symlink treo vẫn tính là tồn tại và sẽ bị realpath từ chối.
  const present = (target) => { try { fs.lstatSync(target); return true; } catch { return false; } };
  while (!present(probe)) {
    const parent = path.dirname(probe);
    if (parent === probe) break;
    rest.unshift(path.basename(probe));
    probe = parent;
  }
  let real;
  try { real = fs.realpathSync(probe); } catch { throw invalid('Không đọc được đường dẫn.'); }
  if (fold(real) !== fold(probe)) throw invalid('Đường dẫn đi qua liên kết (symlink/junction), chưa được hỗ trợ.');
  return path.join(real, ...rest);
}

function sleep(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }

/**
 * Đổi tên thay thế, thử lại ngắn khi Windows báo tệp đích đang bị giữ tạm (EPERM/EBUSY: phần mềm diệt
 * virus, bộ lập chỉ mục, OneDrive mở tệp vài chục ms). Lỗi khác ném ngay như trước.
 */
function renameRetry(from, to, attempts = 8) {
  for (let i = 0; ; i++) {
    try { fs.renameSync(from, to); return; } catch (error) {
      if (!['EPERM', 'EBUSY'].includes(error && error.code) || i >= attempts - 1) throw error;
      sleep(50 * (i + 1));
    }
  }
}

function atomicWrite(file, text) {
  const temp = file + '.tmp-' + process.pid + '-' + crypto.randomBytes(4).toString('hex');
  let created = false;
  try {
    const fd = fs.openSync(temp, 'wx');
    created = true;
    try { fs.writeFileSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    renameRetry(temp, file);
  } catch (error) {
    if (created) {
      try { fs.rmSync(temp, { force: true }); } catch { /* giữ lỗi ghi gốc */ }
    }
    throw error;
  }
}

const uuid = () => crypto.randomUUID();

function validateState(value, productId) {
  const bad = (why) => new RegistryError('DATA_CORRUPTED', 'File danh mục công ty không hợp lệ (' + why + ').');
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw bad('không phải đối tượng');
  if (!Number.isInteger(value.schemaVersion)) throw bad('thiếu schemaVersion');
  if (value.schemaVersion > SCHEMA_VERSION) throw new RegistryError('SCHEMA_INCOMPATIBLE', 'Danh mục công ty do bản app mới hơn tạo ra; hãy cập nhật ứng dụng. Không ghi để tránh mất dữ liệu.');
  if (value.schemaVersion !== SCHEMA_VERSION) throw bad('schemaVersion không được hỗ trợ');
  if (value.productId !== productId) throw new RegistryError('PRODUCT_MISMATCH', 'Danh mục công ty thuộc sản phẩm khác.');
  if (!Array.isArray(value.items) || !Array.isArray(value.removed)) throw bad('thiếu items/removed');
  const ids = new Set(), msts = new Set();
  const str = (v) => typeof v === 'string' && v.length > 0;
  for (const item of value.items) {
    if (!item || !str(item.id) || !str(item.dataDir) || !path.isAbsolute(item.dataDir) || !str(item.licenseDir) || !str(item.databaseId) ||
        typeof item.ten !== 'string' || !(item.mst === null || typeof item.mst === 'string') ||
        !(item.backupDir === null || (typeof item.backupDir === 'string' && path.isAbsolute(item.backupDir))) ||
        !['registered', 'recovery_required'].includes(item.lifecycle)) throw bad('mục công ty sai cấu trúc');
    if (ids.has(item.id)) throw bad('trùng id');
    ids.add(item.id);
    if (item.mst !== null) {
      if (msts.has(item.mst)) throw bad('trùng MST');
      msts.add(item.mst);
    }
  }
  for (const gone of value.removed) {
    if (!gone || !str(gone.id) || !str(gone.databaseId) || !str(gone.dataDir) || ids.has(gone.id)) throw bad('tombstone sai cấu trúc');
  }
  for (const key of ['defaultId', 'lastUsedId']) {
    if (!(value[key] === null || (typeof value[key] === 'string' && ids.has(value[key])))) throw bad(key + ' không trỏ tới hồ sơ');
  }
  return value;
}

const emptyState = (productId) => ({ schemaVersion: SCHEMA_VERSION, productId, defaultId: null, lastUsedId: null, items: [], removed: [] });

/** v1 (workspaces.json) → v2, thuần hàm. Không ghi file. */
function migrateV1(v1, productId, now) {
  const state = emptyState(productId);
  const seen = new Set();
  for (const old of Array.isArray(v1?.items) ? v1.items : []) {
    if (!old || typeof old.id !== 'string' || typeof old.dataDir !== 'string' || !path.isAbsolute(old.dataDir) || seen.has(old.id)) continue;
    seen.add(old.id);
    let mst = null, lifecycle = 'registered', note;
    if (clean(old.mst, 40)) {
      try { mst = normalizeMst(clean(old.mst, 40)); } catch { lifecycle = 'recovery_required'; note = 'INVALID_MST: ' + clean(old.mst, 40); }
      if (mst && state.items.some((item) => item.mst === mst)) { mst = null; lifecycle = 'recovery_required'; note = 'DUPLICATE_MST: ' + clean(old.mst, 40); }
    }
    state.items.push({
      id: old.id, mst, ten: clean(old.name), dataDir: old.dataDir, backupDir: null,
      licenseDir: typeof old.licenseDir === 'string' && path.isAbsolute(old.licenseDir) ? old.licenseDir : old.dataDir,
      databaseId: uuid(), createdAt: now, lastUsedAt: clean(old.lastOpened, 40) || null, lifecycle, bindingState: 'unverified',
      ...(note ? { note } : {}),
    });
  }
  const last = typeof v1?.lastId === 'string' ? v1.lastId : '';
  state.lastUsedId = state.items.some((item) => item.id === last) ? last : null;
  return state;
}

function createRegistry({ rootDir, productId, reserved = () => [], now = () => new Date(), lockStaleMs = LOCK_STALE_MS, lockWaitMs = LOCK_WAIT_MS }) {
  const file = path.join(rootDir, FILE), lkgFile = path.join(rootDir, LKG_FILE), lockFile = path.join(rootDir, LOCK_FILE), v1File = path.join(rootDir, V1_FILE);
  const stamp = () => now().toISOString();

  let heldToken = null;
  function acquire() {
    fs.mkdirSync(rootDir, { recursive: true });
    const deadline = Date.now() + lockWaitMs;
    const token = newToken();
    for (;;) {
      try {
        const fd = fs.openSync(lockFile, 'wx');
        try {
          try { fs.writeSync(fd, token); } finally { fs.closeSync(fd); }
        } catch (error) {
          try { fs.rmSync(lockFile, { force: true }); } catch { /* giữ lỗi ghi gốc */ }
          throw error;
        }
        heldToken = token;
        ACTIVE_LOCKS.add(lockFile);
        return;
      } catch (error) {
        if (error.code !== 'EEXIST') throw new RegistryError('DATA_LOCKED', 'Không tạo được khóa danh mục công ty.', { retryable: true });
        try {
          let text = null;
          try { text = fs.readFileSync(lockFile, 'utf8'); } catch { /* không đọc được: xét theo tuổi bên dưới */ }
          if (text !== null && isOwnOrphanText(text, lockFile)) {
            // Khóa mồ côi của CHÍNH tiến trình này (nhả khóa lần trước lỗi): không phải đợi quá hạn hay khởi động lại. Cùng cách chiếm an toàn: đổi tên riêng, kiểm lại nội dung, không xóa nếu đã đổi.
            const moved = lockFile + '.own-' + process.pid + '-' + crypto.randomBytes(4).toString('hex');
            fs.renameSync(lockFile, moved);
            if (fs.readFileSync(moved, 'utf8') === text) { fs.rmSync(moved, { force: true }); continue; }
            try { fs.linkSync(moved, lockFile); } catch { /* khóa mới đã được tạo lại: giữ nguyên bản của họ */ }
            fs.rmSync(moved, { force: true });
          } else if (isStaleLock(lockFile, lockStaleMs)) {
            // Chiếm khóa cũ bằng đổi tên sang tên riêng (chỉ MỘT tiến trình đổi tên thành công), rồi kiểm lại: nếu đã lỡ lấy
            // phải khóa mới của tiến trình khác thì trả lại, không xóa.
            const moved = lockFile + '.stale-' + process.pid + '-' + crypto.randomBytes(4).toString('hex');
            fs.renameSync(lockFile, moved);
            if (isStaleLock(moved, lockStaleMs)) { fs.rmSync(moved, { force: true }); continue; }
            try { fs.linkSync(moved, lockFile); } catch { /* khóa mới đã được tạo lại: giữ nguyên bản của họ */ }
            fs.rmSync(moved, { force: true });
          }
        } catch (statError) {
          if (statError.code === 'ENOENT') continue; // khóa vừa được nhả hoặc tiến trình khác vừa chiếm: thử lại ngay
        }
        if (Date.now() > deadline) throw new RegistryError('DATA_LOCKED', 'Danh mục công ty đang được tiến trình khác sử dụng.', { retryable: true });
        sleep(25);
      }
    }
  }
  /** Chỉ nhả khóa do chính mình giữ: giao dịch quá chậm (khóa bị coi là cũ và bị chiếm) không được xóa khóa của tiến trình khác. */
  function release() {
    const token = heldToken;
    heldToken = null;
    ACTIVE_LOCKS.delete(lockFile);
    try {
      if (token && fs.readFileSync(lockFile, 'utf8') !== token) return;
    } catch { return; }
    // Lỗi xóa không được làm hỏng kết quả giao dịch đã commit; khóa còn lại là khóa mồ côi của chính mình và sẽ được acquire sau dọn (isOwnOrphanText).
    try { fs.rmSync(lockFile, { force: true }); } catch { /* khóa mồ côi: dọn ở lần acquire sau */ }
  }

  const parse = (text) => validateState(JSON.parse(text), productId);
  function readIfPresent(target) {
    try { return fs.readFileSync(target, 'utf8'); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return null;
    }
  }
  const isCorrupt = (error) => error instanceof SyntaxError || error.code === 'DATA_CORRUPTED';

  /** Rào chắn (fencing): chỉ tiến trình CÒN GIỮ khóa mới được ghi; mất khóa thì dừng, không commit. */
  function assertOwned() {
    let current = null;
    try { current = fs.readFileSync(lockFile, 'utf8'); } catch { /* khóa không còn */ }
    if (!heldToken || current !== heldToken) throw new RegistryError('LOCK_LOST', 'Không còn giữ khóa danh mục công ty nên không ghi thay đổi. Hãy mở lại ứng dụng.', { retryable: true });
  }

  function save(state) {
    assertOwned();
    const text = JSON.stringify(state, null, 2);
    const previous = readIfPresent(file);
    if (previous !== null) {
      parse(previous);
      atomicWrite(lkgFile, previous);
    }
    atomicWrite(file, text);
  }

  /** Đọc (có phục hồi/migrate được ghi bền). Gọi trong khóa. */
  function load() {
    const current = readIfPresent(file);
    if (current !== null) {
      try { return { state: parse(current), recovered: false }; }
      catch (error) { if (!isCorrupt(error)) throw error; }
    }
    // File thiếu hoặc hỏng: bản last-known-good
    const previous = readIfPresent(lkgFile);
    if (previous !== null) {
      let good;
      try { good = parse(previous); }
      catch (error) { if (!isCorrupt(error)) throw error; }
      if (good) {
        assertOwned();
        if (current !== null) atomicWrite(file + '.corrupt-' + stamp().replace(/[:.]/g, ''), current);
        atomicWrite(file, previous);
        return { state: good, recovered: true };
      }
    }
    if (current !== null) throw new RegistryError('RECOVERY_REQUIRED', 'File danh mục công ty bị hỏng và không có bản sao tốt. Không tự tạo danh mục mới; cần khôi phục thủ công.');
    if (previous !== null) throw new RegistryError('RECOVERY_REQUIRED', 'Mất danh mục công ty và bản sao dự phòng cũng hỏng. Cần khôi phục thủ công.');
    const legacy = readIfPresent(v1File);
    if (legacy !== null) {
      let v1;
      try { v1 = JSON.parse(legacy); } catch { throw new RegistryError('RECOVERY_REQUIRED', 'Danh mục công ty phiên bản cũ bị hỏng. Không tự tạo danh mục mới.'); }
      if (!v1 || !Array.isArray(v1.items)) throw new RegistryError('RECOVERY_REQUIRED', 'Danh mục công ty phiên bản cũ không có danh sách hợp lệ.');
      const state = migrateV1(v1, productId, stamp());
      save(state);
      return { state, recovered: false, migrated: true };
    }
    return { state: emptyState(productId), recovered: false, fresh: true };
  }

  function transact(mutate) {
    acquire();
    try {
      const loaded = load();
      const before = JSON.stringify(loaded.state);
      const result = mutate(loaded.state);
      if (JSON.stringify(loaded.state) !== before) save(validateState(loaded.state, productId));
      return result;
    } finally { release(); }
  }

  const copy = (value) => JSON.parse(JSON.stringify(value));

  /** Kiểm tra thư mục theo thao tác; trả đường dẫn chuẩn tắc. Không ghi dữ liệu. */
  function validateDir(target, { operation = 'OPEN_EXISTING', ignoreId = '', state = null, forbid = [], allowUnc = false } = {}) {
    const dir = canonicalize(target, { allowUnc });
    if (path.dirname(dir) === dir) throw new RegistryError('DATA_DIR_CONFLICT', 'Không dùng được ổ đĩa gốc. Hãy chọn một thư mục con.');
    const claimed = [];
    const add = (owner, ...dirs) => { for (const d of dirs) if (typeof d === 'string' && d) claimed.push([owner, d]); };
    const snapshot = state || (() => { acquire(); try { return load().state; } finally { release(); } })();
    for (const item of snapshot.items) add(item.id, item.dataDir, item.backupDir, item.licenseDir);
    for (const gone of snapshot.removed) add(gone.id, gone.dataDir, gone.backupDir, gone.licenseDir);
    for (const entry of reserved()) add(entry.id, ...entry.dirs);
    for (const other of forbid) add('forbidden', other);
    for (const [owner, claimedDir] of claimed) {
      if (owner === ignoreId) continue;
      let other;
      try { other = canonicalize(claimedDir); } catch { other = path.resolve(claimedDir); }
      if (isInside(dir, other) || isInside(other, dir)) {
        throw new RegistryError('DATA_DIR_CONFLICT', 'Thư mục này trùng hoặc chồng lấn với dữ liệu của một công ty khác hoặc thư mục hệ thống.');
      }
    }
    if (operation === 'CREATE_NEW' && fs.existsSync(dir)) {
      if (!fs.statSync(dir).isDirectory()) throw new RegistryError('DATA_DIR_CONFLICT', 'Đường dẫn này là một file, không phải thư mục.');
      if (fs.readdirSync(dir).length) throw new RegistryError('DATA_DIR_CONFLICT', 'Thư mục này đã có file. Hãy chọn thư mục trống hoặc thư mục mới.');
    }
    return dir;
  }

  function checkBackupDir(dataDir, backupDir, state, ignoreId, allowUnc = false) {
    if (backupDir == null) return null;
    const backup = canonicalize(backupDir, { allowUnc });
    const data = canonicalize(dataDir);
    if (fold(backup) === fold(data) || isInside(data, backup)) throw new RegistryError('DATA_DIR_CONFLICT', 'Thư mục sao lưu không được trùng hoặc chứa thư mục dữ liệu.');
    // Mặc định <dataDir>/backups thuộc cùng hồ sơ: hợp lệ. Mọi chồng lấn khác trong cùng hồ sơ bị từ chối.
    if (isInside(backup, data) && fold(backup) !== fold(path.join(data, 'backups'))) throw new RegistryError('DATA_DIR_CONFLICT', 'Thư mục sao lưu nằm trong thư mục dữ liệu ngoài vị trí mặc định.');
    if (!isInside(backup, data)) validateDir(backup, { ignoreId, state, allowUnc });
    return backup;
  }

  function applyKnown(state, { id, ten, mst, dataDir, licenseDir }) {
      let item = state.items.find((candidate) => candidate.id === id);
      if (!item) {
        item = { id, mst: null, ten: '', dataDir: path.resolve(dataDir), backupDir: null, licenseDir: path.resolve(licenseDir || dataDir),
          databaseId: uuid(), createdAt: stamp(), lastUsedAt: null, lifecycle: 'registered', bindingState: 'unverified' };
        state.items.push(item);
      }
      if (typeof ten === 'string' && clean(ten)) item.ten = clean(ten);
      if (typeof mst === 'string' && clean(mst, 40)) {
        let key = null;
        try { key = normalizeMst(mst); } catch { item.lifecycle = 'recovery_required'; item.note = 'INVALID_MST: ' + clean(mst, 40); }
        if (key) {
          if (item.mst && item.mst !== key) throw new RegistryError('MST_MISMATCH', 'Giấy phép có MST khác MST đã đăng ký cho hồ sơ này.');
          const owner = state.items.find((other) => other.mst === key && other.id !== id) || state.removed.find((gone) => gone.mst === key);
          if (owner) throw new RegistryError('DUPLICATE_MST', 'Mã số thuế ' + key + ' đã thuộc hồ sơ khác.');
          item.mst = key;
          if (item.lifecycle === 'recovery_required' && /^INVALID_MST/.test(item.note || '')) { item.lifecycle = 'registered'; delete item.note; }
        }
      }
      item.lastUsedAt = stamp();
      state.lastUsedId = id;
      if (!state.defaultId) state.defaultId = id;
      return copy(item);
  }

  const api = {
    file, normalizeMst, canonicalize, RegistryError,

    snapshot() { return transact((state) => copy(state)); },

    /** Thêm hồ sơ mới. Từ chối MST sai/trùng (kể cả tombstone) và thư mục xung đột. */
    add({ id, databaseId, mst, ten, dataDir, backupDir = null, licenseDir, operation = 'CREATE_NEW', forbid = [] }) {
      const key = normalizeMst(mst);
      return transact((state) => {
        if (state.items.some((item) => item.mst === key) || state.removed.some((gone) => gone.mst === key)) {
          throw new RegistryError('DUPLICATE_MST', 'Mã số thuế ' + key + ' đã có trong danh mục (hoặc đang chờ đăng ký lại).');
        }
        const newId = id || 'co-' + uuid();
        if (state.items.some((item) => item.id === newId) || state.removed.some((gone) => gone.id === newId)) throw new RegistryError('DUPLICATE_MST', 'Mã hồ sơ đã tồn tại.');
        const data = validateDir(dataDir, { operation, state, forbid, ignoreId: newId });
        const license = licenseDir ? validateDir(licenseDir, { operation: 'OPEN_EXISTING', state, forbid, ignoreId: newId }) : data;
        const backup = checkBackupDir(data, backupDir, state, newId);
        const entry = {
          id: newId, mst: key, ten: clean(ten), dataDir: data, backupDir: backup, licenseDir: license, databaseId: databaseId || uuid(),
          createdAt: stamp(), lastUsedAt: null, lifecycle: 'registered', bindingState: 'verified',
        };
        state.items.push(entry);
        if (!state.defaultId) state.defaultId = newId;
        return copy(entry);
      });
    },

    /**
     * Ghi nhận hồ sơ legacy/đang dùng (đã xác minh giấy phép): thêm nếu chưa có, cập nhật tên/MST/lần dùng nếu có.
     * Không đổi MST đã đăng ký (MST_MISMATCH); MST không hợp lệ → recovery_required, giữ nguyên, không sửa âm thầm.
     */
    upsertKnown(args) { return transact((state) => applyKnown(state, args)); },

    /** Chạy thử đúng các kiểm tra của upsertKnown trên bản sao, không ghi. Gọi TRƯỚC mọi tác dụng phụ (áp license, commit). */
    checkKnown(args) { return transact((state) => { applyKnown(copy(state), args); }); },

    setLastUsed(id) {
      return transact((state) => {
        const item = state.items.find((candidate) => candidate.id === id);
        if (!item) throw new RegistryError('RECOVERY_REQUIRED', 'Hồ sơ không có trong danh mục.');
        item.lastUsedAt = stamp();
        state.lastUsedId = id;
      });
    },

    /** Gỡ khỏi danh mục: chuyển sang tombstone, không xóa dữ liệu. Quyền/xác thực do trusted layer kiểm trước. */
    remove(id, { confirmMst, operationId = uuid() } = {}) {
      return transact((state) => {
        const at = state.items.findIndex((candidate) => candidate.id === id);
        if (at < 0) throw new RegistryError('RECOVERY_REQUIRED', 'Hồ sơ không có trong danh mục.', { operationId });
        const item = state.items[at];
        if (!item.mst || normalizeMst(String(confirmMst ?? '')) !== item.mst) throw new RegistryError('MST_MISMATCH', 'Gõ đúng MST của hồ sơ để gỡ.', { operationId });
        state.items.splice(at, 1);
        state.removed.push({ id: item.id, mst: item.mst, ten: item.ten, databaseId: item.databaseId, dataDir: item.dataDir, backupDir: item.backupDir,
          licenseDir: item.licenseDir, createdAt: item.createdAt, removedAt: stamp(), operationId });
        for (const key of ['defaultId', 'lastUsedId']) if (state[key] === id) state[key] = null;
        return { operationId };
      });
    },

    /** Hoàn tác một hồ sơ vừa tạo dở (giao dịch lỗi/hủy): xóa MỤC khỏi danh mục, không tombstone, không đụng dữ liệu. Chỉ đúng databaseId. */
    discard(id, databaseId) {
      return transact((state) => {
        const at = state.items.findIndex((item) => item.id === id && item.databaseId === databaseId);
        if (at < 0) return false;
        state.items.splice(at, 1);
        for (const key of ['defaultId', 'lastUsedId']) if (state[key] === id) state[key] = null;
        return true;
      });
    },

    /** Đăng ký lại từ tombstone với đúng identity (MST, databaseId, đường dẫn). */
    reattach(id, { operationId = uuid() } = {}) {
      return transact((state) => {
        const at = state.removed.findIndex((gone) => gone.id === id);
        if (at < 0) throw new RegistryError('RECOVERY_REQUIRED', 'Không có tombstone này.');
        const gone = state.removed[at];
        if (state.items.some((item) => item.mst === gone.mst)) throw new RegistryError('DUPLICATE_MST', 'MST này đã được đăng ký bởi hồ sơ khác.');
        const item = { id: gone.id, mst: gone.mst, ten: gone.ten, dataDir: gone.dataDir, backupDir: gone.backupDir, licenseDir: gone.licenseDir,
          databaseId: gone.databaseId, createdAt: gone.createdAt, lastUsedAt: null, lifecycle: 'registered', bindingState: 'unverified', reattachedBy: operationId };
        state.removed.splice(at, 1);
        state.items.push(item);
        return copy(item);
      });
    },

    /**
     * Tìm lại thư mục dữ liệu đã bị di chuyển: đổi dataDir của hồ sơ sang thư mục mới (đã qua kiểm tra chồng lấn/đường dẫn). Giữ nguyên MST, databaseId, giấy phép, tài khoản.
     * Nếu thư mục giấy phép trùng thư mục dữ liệu cũ thì đi theo thư mục mới. Việc chứng minh thư mục mới đúng là dữ liệu của hồ sơ (binding) do lớp workspaces kiểm TRƯỚC khi gọi.
     */
    relink(id, newDir, { operationId = uuid() } = {}) {
      return transact((state) => {
        const item = state.items.find((candidate) => candidate.id === id);
        if (!item) throw new RegistryError('RECOVERY_REQUIRED', 'Hồ sơ không có trong danh mục.', { operationId });
        const dir = validateDir(newDir, { operation: 'OPEN_EXISTING', ignoreId: id, state });
        if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new RegistryError('PATH_INVALID', 'Thư mục mới không tồn tại.', { operationId });
        const licenseFollowsData = fold(item.licenseDir) === fold(item.dataDir);
        item.dataDir = dir;
        if (licenseFollowsData) item.licenseDir = dir;
        item.bindingState = 'unverified';
        item.relinkedBy = operationId;
        return copy(item);
      });
    },

    /** Kiểm tra lại ngay trước ghi/move/restore (giảm TOCTOU). Ném PATH_INVALID/DATA_DIR_CONFLICT nếu đường dẫn đã đổi bản chất. */
    revalidate(id) {
      const state = api.snapshot();
      const item = state.items.find((candidate) => candidate.id === id);
      if (!item) throw new RegistryError('RECOVERY_REQUIRED', 'Hồ sơ không có trong danh mục.');
      validateDir(item.dataDir, { operation: 'OPEN_EXISTING', ignoreId: id, state });
      return true;
    },

    /** Chạy `fn` trong khóa danh mục (dùng cho kiểm thử cạnh tranh nhiều tiến trình). */
    runLocked(fn) { return transact(() => fn()); },

    validateDir(target, options = {}) { return validateDir(target, options); },

    /**
     * Thư mục sao lưu do người dùng chọn cho hồ sơ `id` (TC-20/21): không trùng/chứa thư mục dữ liệu của chính hồ sơ (trừ <dataDir>/backups mặc định),
     * không chồng lấn dữ liệu/sao lưu/giấy phép của hồ sơ khác hoặc tombstone, không đi qua symlink/junction. Cho phép đường UNC (sao lưu ra NAS).
     * `persist`: ghi thư mục vào hồ sơ (backupDir) để các hồ sơ khác không chọn trùng.
     */
    checkBackupFolder(id, dir, { persist = false } = {}) {
      return transact((state) => {
        const item = state.items.find((candidate) => candidate.id === id);
        if (!item) throw new RegistryError('RECOVERY_REQUIRED', 'Hồ sơ không có trong danh mục.');
        const canonical = checkBackupDir(item.dataDir, dir, state, id, true);
        if (persist) item.backupDir = canonical;
        return canonical;
      });
    },
  };
  return api;
}

module.exports = { processStartMs, isStaleLock, atomicWrite, renameRetry, isInside, createRegistry, RegistryError, normalizeMst, canonicalize, migrateV1, validateState, SCHEMA_VERSION, FILE, LKG_FILE, V1_FILE };
