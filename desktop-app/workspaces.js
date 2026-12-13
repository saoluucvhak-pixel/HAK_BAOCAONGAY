// Lớp tương thích cho main.js: danh mục "không gian dữ liệu" theo công ty trên Registry v2 (registry.js).
// Không phụ thuộc Electron để kiểm thử riêng. Không bao giờ xóa dữ liệu.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createRegistry, RegistryError, normalizeMst, canonicalize, atomicWrite, isInside } = require('./registry');
const { createJournal } = require('./journal');
const { createRenewal } = require('./renewal');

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

function createWorkspaces({ rootDir, defaultDataDir, documentsDir = '', onPhase = () => {} }) {
  const legacy = () => ({ id: DEFAULT_ID, name: '', mst: '', dataDir: defaultDataDir, licenseDir: rootDir, lastOpened: '' });
  const registry = createRegistry({
    rootDir, productId: PRODUCT_ID,
    reserved: () => [{ id: DEFAULT_ID, dirs: [defaultDataDir, rootDir] }],
  });
  const journal = createJournal({ rootDir });
  const renewal = createRenewal({ journal, registry, onPhase });
  const digest = (data) => crypto.createHash('sha256').update(data).digest('hex');
  const sha256 = (file) => digest(fs.readFileSync(file));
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

  /**
   * Hoàn tác giao dịch tạo hồ sơ: chỉ xóa đúng những gì giao dịch này tạo ra (file trong allowlist có hash/định danh khớp,
   * thư mục do giao dịch tạo nếu rỗng). Không khớp → giữ nguyên và RECOVERY_REQUIRED, không bao giờ xóa dữ liệu lạ.
   */
  function rollbackCreate(op) {
    const { companyId, databaseId } = op.identity;
    const dataDir = op.target.dataDir;
    try {
      const real = canonicalize(dataDir);
      const others = registry.snapshot();
      for (const other of [...others.items, ...others.removed]) {
        if (other.id !== companyId && (isInside(real, other.dataDir) || isInside(other.dataDir, real))) { // so khớp không phân biệt hoa/thường trên Windows như registry
          throw new RegistryError('DATA_DIR_CONFLICT', 'Thư mục giao dịch trùng hồ sơ khác.');
        }
      }
      registry.discard(companyId, databaseId);
      let clean = true;
      const license = path.join(real, LICENSE_FILE), binding = path.join(real, BINDING_FILE);
      if (fs.existsSync(license)) {
        if (op.details.licenseSha256 && sha256(license) === op.details.licenseSha256) fs.rmSync(license, { force: true }); else clean = false;
      }
      if (fs.existsSync(binding)) {
        let own = false;
        try { own = JSON.parse(fs.readFileSync(binding, 'utf8')).databaseId === databaseId; } catch { /* không phải của giao dịch */ }
        if (own) fs.rmSync(binding, { force: true }); else clean = false;
      }
      if (op.target.createdDir && fs.existsSync(real) && !fs.readdirSync(real).length) fs.rmdirSync(real);
      if (!clean) { journal.close(op, 'RECOVERY_REQUIRED', 'Có file không phải của giao dịch trong thư mục dữ liệu; giữ nguyên.'); return 'recovery_required'; }
      journal.close(op, 'FAILED', 'rolled_back');
      return 'rolled_back';
    } catch (error) {
      journal.close(op, 'RECOVERY_REQUIRED', error.code || 'ROLLBACK_FAILED');
      return 'recovery_required';
    }
  }

  /** Tạo không gian mới theo giao dịch có journal. `licenseFile` được chép sang (không xóa ở đây). Trả { ok, entry, operationId }. */
  function create({ folder, licenseFile, company }) {
    const checked = checkFolder(folder);
    if (!checked.ok) return checked;
    let op;
    try {
      const mst = normalizeMst(String(company?.MST ?? ''));
      const snapshot = registry.snapshot();
      if (snapshot.items.some((item) => item.mst === mst) || snapshot.removed.some((gone) => gone.mst === mst)) {
        throw new RegistryError('DUPLICATE_MST', 'Mã số thuế ' + mst + ' đã có trong danh mục (hoặc đang chờ đăng ký lại).');
      }
      const companyId = 'co-' + crypto.randomUUID(), databaseId = crypto.randomUUID();
      op = journal.begin('CREATE_COMPANY', {
        identity: { companyId, databaseId, mst },
        target: { dataDir: checked.folder, createdDir: !fs.existsSync(checked.folder), files: [LICENSE_FILE, BINDING_FILE] },
        details: { licenseSha256: sha256(licenseFile) },
      });
      onPhase('PREPARED');
      fs.mkdirSync(checked.folder, { recursive: true });
      atomicWrite(path.join(checked.folder, LICENSE_FILE), fs.readFileSync(licenseFile));
      journal.advance(op, 'STAGED');
      onPhase('STAGED');
      atomicWrite(path.join(checked.folder, BINDING_FILE), JSON.stringify({
        format: 'hak-binding-v1', productId: PRODUCT_ID, mst, databaseId, schemaVersion: 1,
      }, null, 2));
      if (sha256(path.join(checked.folder, LICENSE_FILE)) !== op.details.licenseSha256) throw new RegistryError('DATA_CORRUPTED', 'Bản sao giấy phép không khớp.');
      journal.advance(op, 'VERIFIED');
      onPhase('VERIFIED');
      journal.advance(op, 'COMMITTING');
      onPhase('COMMITTING');
      const entry = registry.add({ id: companyId, databaseId, mst, ten: company?.TenCty ?? '', dataDir: checked.folder, licenseDir: checked.folder, operation: 'OPEN_EXISTING' });
      onPhase('REGISTRY_COMMITTED');
      registry.setLastUsed(entry.id);
      journal.advance(op, 'COMMITTED');
      onPhase('COMMITTED');
      return { ok: true, entry: toEntry(entry), operationId: op.operationId };
    } catch (error) {
      if (error && error.crash) throw error; // mô phỏng mất điện/crash trong test: không dọn, để recover() xử lý
      if (op) rollbackCreate(op);
      return failure(error);
    }
  }

  const findOp = (operationId) => journal.pending().ops.find((op) => op.operationId === operationId);

  /** Người gọi đã xác minh giấy phép ở thư mục mới: đóng giao dịch (CLEANED). */
  function confirmCreate(operationId) {
    const op = findOp(operationId);
    if (op && op.phase === 'COMMITTED') journal.advance(op, 'CLEANED');
  }

  /** Xác minh sau khi tạo thất bại: hoàn tác hồ sơ vừa tạo (không để lại tombstone, không chặn tạo lại cùng MST). */
  function abortCreate(operationId) {
    const op = findOp(operationId);
    return op ? rollbackCreate(op) : 'not_found';
  }

  /** Gỡ khỏi danh mục (tombstone, không xóa dữ liệu) theo giao dịch. Quyền bản cài/admin hồ sơ do trusted layer kiểm trước. */
  function removeCompany(id, { confirmMst } = {}) {
    const item = registry.snapshot().items.find((candidate) => candidate.id === id);
    if (!item) throw new RegistryError('RECOVERY_REQUIRED', 'Hồ sơ không có trong danh mục.');
    const op = journal.begin('REMOVE_COMPANY', { identity: { companyId: id, databaseId: item.databaseId, mst: item.mst }, target: { dataDir: item.dataDir } });
    try {
      journal.advance(op, 'COMMITTING');
      onPhase('COMMITTING');
      registry.remove(id, { confirmMst, operationId: op.operationId });
      onPhase('REGISTRY_COMMITTED');
      journal.advance(op, 'COMMITTED');
      journal.advance(op, 'CLEANED');
    } catch (error) {
      if (error && error.crash) throw error;
      journal.close(op, 'FAILED', error.code || 'FAILED');
      throw error;
    }
    return { operationId: op.operationId };
  }

  /** Đăng ký lại từ tombstone (đúng identity) theo giao dịch. */
  function reattachCompany(id) {
    const gone = registry.snapshot().removed.find((candidate) => candidate.id === id);
    if (!gone) throw new RegistryError('RECOVERY_REQUIRED', 'Không có tombstone này.');
    const op = journal.begin('REATTACH_COMPANY', { identity: { companyId: id, databaseId: gone.databaseId, mst: gone.mst }, target: { dataDir: gone.dataDir } });
    try {
      journal.advance(op, 'COMMITTING');
      onPhase('COMMITTING');
      const item = registry.reattach(id, { operationId: op.operationId });
      onPhase('REGISTRY_COMMITTED');
      journal.advance(op, 'COMMITTED');
      journal.advance(op, 'CLEANED');
      return toEntry(item);
    } catch (error) {
      if (error && error.crash) throw error;
      journal.close(op, 'FAILED', error.code || 'FAILED');
      throw error;
    }
  }

  /** Tìm lại thư mục dữ liệu bị di chuyển: CHỈ khi thư mục mới có file định danh (hak-binding.json) khớp đúng sản phẩm, databaseId và MST của hồ sơ; giao dịch có journal. */
  function relinkCompany(id, newFolder) {
    const item = registry.snapshot().items.find((candidate) => candidate.id === id);
    if (!item) throw new RegistryError('RECOVERY_REQUIRED', 'Hồ sơ không có trong danh mục.');
    const bound = verifyBinding({ ...item, dataDir: newFolder });
    if (!bound.ok) throw new RegistryError(bound.code || 'BINDING_INVALID', bound.safeMessage);
    if (bound.state !== 'verified') throw new RegistryError('BINDING_UNVERIFIED', 'Thư mục này chưa chứng minh được là dữ liệu của công ty (thiếu file định danh). Không dùng để tìm lại.');
    const op = journal.begin('RELINK_COMPANY', { identity: { companyId: id, databaseId: item.databaseId, mst: item.mst }, target: { from: item.dataDir, to: String(newFolder) } });
    try {
      journal.advance(op, 'COMMITTING');
      onPhase('COMMITTING');
      const updated = registry.relink(id, newFolder, { operationId: op.operationId });
      onPhase('REGISTRY_COMMITTED');
      journal.advance(op, 'COMMITTED');
      journal.advance(op, 'CLEANED');
      return toEntry(updated);
    } catch (error) {
      if (error && error.crash) throw error;
      journal.close(op, 'FAILED', error.code || 'FAILED');
      throw error;
    }
  }

  /**
   * Gắn MST của giấy phép cho dữ liệu legacy chưa có MST (đã qua bằng chứng + Install Admin): giao dịch có journal, chụp cấu hình cũ TRƯỚC khi đổi; lỗi/ngắt giữa chừng thì
   * lần mở sau hoàn nguyên đúng cấu hình cũ (hoặc hoàn tất nếu registry đã ghi MST).
   */
  function beginLegacyBind({ companyId, databaseId = '', mst, dataDir, evidence = '' }) {
    const config = path.join(dataDir, 'company-config.json');
    let original;
    try { original = fs.readFileSync(config); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    const op = journal.begin('BIND_LEGACY_MST', { identity: { companyId, databaseId, mst }, target: { dataDir },
      details: { evidence: String(evidence).slice(0, 400), configSha256: original ? digest(original) : '' } });
    if (original) {
      const files = journal.filesDir(op);
      fs.mkdirSync(files, { recursive: true });
      atomicWrite(path.join(files, 'company-config.json'), original);
    }
    journal.advance(op, 'STAGED');
    journal.advance(op, 'VERIFIED');
    journal.advance(op, 'COMMITTING');
    return op;
  }
  function finishLegacyBind(op) {
    journal.advance(op, 'COMMITTED');
    journal.advance(op, 'CLEANED');
    try { journal.clearFiles(op); } catch { /* đã CLEANED: lỗi dọn bản chụp không làm hỏng giao dịch đã hoàn tất (nếu ném lỗi, abort sẽ đóng nhầm giao dịch này là FAILED) */ }
  }
  function abortLegacyBind(op) {
    const item = registry.snapshot().items.find((candidate) => candidate.id === op.identity.companyId);
    return settleLegacyBind(op, item);
  }
  function restoreLegacyConfig(op, dataDir) {
    const snapshot = path.join(journal.filesDir(op), 'company-config.json');
    const config = path.join(dataDir, 'company-config.json');
    const expected = op.details.configSha256;
    let original;
    try { original = fs.readFileSync(snapshot); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (expected !== undefined && (original ? digest(original) : '') !== expected)
      throw new RegistryError('DATA_CORRUPTED', 'Ảnh chụp cấu hình cũ không khớp. Giữ nguyên dữ liệu để phục hồi.');
    if (original) atomicWrite(config, original);
    else fs.rmSync(config, { force: true });
  }
  function settleLegacyBind(op, item) {
    if (op.phase === 'CLEANED') return 'rolled_forward';   // đã hoàn tất: không bao giờ đóng lại thành FAILED hay hoàn nguyên cấu hình đã áp dụng
    if (item && item.mst === normalizeMst(String(op.identity.mst))) {
      if (op.phase === 'RECOVERY_REQUIRED') op.phase = 'COMMITTING';
      if (op.phase !== 'COMMITTED') journal.advance(op, 'COMMITTED');
      journal.advance(op, 'CLEANED', { note: 'roll_forward' });
      try { journal.clearFiles(op); } catch { /* cấu hình và danh mục đã commit */ }
      return 'rolled_forward';
    }
    const phase = op.phase === 'RECOVERY_REQUIRED' ? op.details.lastPhase : op.phase;
    // PREPARED/STAGED/VERIFIED chỉ ghi bản chụp. File sống chưa bị thay thế.
    if (phase === 'COMMITTING' || phase === 'COMMITTED') restoreLegacyConfig(op, item ? item.dataDir : defaultDataDir);
    journal.close(op, 'FAILED', 'not_applied');
    try { journal.clearFiles(op); } catch { /* rollback đã ghi bền */ }
    return 'rolled_back';
  }

  /**
   * Khôi phục giao dịch dở dang (gọi ở PREFLIGHT, trước khi đọc danh mục để chọn công ty).
   * Journal hỏng/không xử lý được → { ok:false, code:'RECOVERY_REQUIRED' } và app phải dừng (fail closed).
   */
  function recover() {
    let pending;
    try { pending = journal.pending(); } catch (error) { return { ok: false, code: error.code || 'RECOVERY_REQUIRED', safeMessage: error.safeMessage || 'Không đọc được journal giao dịch.' }; }
    if (pending.corrupt.length) {
      return { ok: false, code: 'RECOVERY_REQUIRED', safeMessage: 'Journal giao dịch bị hỏng (' + pending.corrupt.join(', ') + '). Dữ liệu được giữ nguyên.', corrupt: pending.corrupt };
    }
    const results = [];
    for (const op of pending.ops) {
      let outcome;
      try {
        const state = registry.snapshot();
        const { companyId, databaseId } = op.identity;
        if (op.type === 'CREATE_COMPANY') {
          const entry = state.items.find((item) => item.id === companyId && item.databaseId === databaseId);
          // Giao dịch từng bị đóng RECOVERY_REQUIRED: dùng pha cuối cùng trước đó để quyết định tiến/lùi.
          const phase = op.phase === 'RECOVERY_REQUIRED' ? op.details.lastPhase : op.phase;
          if (phase === 'COMMITTED' || (phase === 'COMMITTING' && entry)) {
            // Đã commit registry: tiến tới (xác minh giấy phép sẽ làm lại khi mở hồ sơ).
            if (op.phase === 'COMMITTING') journal.advance(op, 'COMMITTED');
            if (op.phase === 'RECOVERY_REQUIRED') op.phase = 'COMMITTED';
            journal.advance(op, 'CLEANED', { note: 'roll_forward' });
            outcome = 'rolled_forward';
          } else outcome = rollbackCreate(op);
        } else if (op.type === 'REMOVE_COMPANY') {
          const done = state.removed.some((gone) => gone.id === companyId && gone.operationId === op.operationId);
          if (done) { if (op.phase !== 'COMMITTED') journal.advance(op, 'COMMITTED'); journal.advance(op, 'CLEANED', { note: 'roll_forward' }); outcome = 'rolled_forward'; }
          else { journal.close(op, 'FAILED', 'not_applied'); outcome = 'rolled_back'; }
        } else if (op.type === 'RENEW_LICENSE') {
          outcome = renewal.recover(op); // giấy phép thật quyết định tiến hay lùi
        } else if (op.type === 'RELINK_COMPANY') {
          const done = state.items.some((item) => item.id === companyId && item.relinkedBy === op.operationId);
          if (done) { if (op.phase !== 'COMMITTED') journal.advance(op, 'COMMITTED'); journal.advance(op, 'CLEANED', { note: 'roll_forward' }); outcome = 'rolled_forward'; }
          else { journal.close(op, 'FAILED', 'not_applied'); outcome = 'rolled_back'; }
        } else if (op.type === 'BIND_LEGACY_MST') {
          // Đường dẫn lấy từ danh mục (đáng tin) hoặc thư mục dữ liệu mặc định, KHÔNG từ journal.
          const item = state.items.find((candidate) => candidate.id === companyId);
          outcome = settleLegacyBind(op, item);
        } else if (op.type === 'REATTACH_COMPANY') {
          const done = state.items.some((item) => item.id === companyId && item.reattachedBy === op.operationId);
          if (done) { if (op.phase !== 'COMMITTED') journal.advance(op, 'COMMITTED'); journal.advance(op, 'CLEANED', { note: 'roll_forward' }); outcome = 'rolled_forward'; }
          else { journal.close(op, 'FAILED', 'not_applied'); outcome = 'rolled_back'; }
        }
      } catch (error) {
        if (error && error.crash) throw error;
        try { journal.close(op, 'RECOVERY_REQUIRED', error.code || 'RECOVERY_FAILED'); } catch { /* giữ nguyên bằng chứng */ }
        outcome = 'recovery_required';
      }
      results.push({ operationId: op.operationId, type: op.type, outcome });
    }
    const stuck = results.filter((entry) => entry.outcome === 'recovery_required');
    if (stuck.length) return { ok: false, code: 'RECOVERY_REQUIRED', safeMessage: 'Có giao dịch dở dang chưa tự phục hồi được. Dữ liệu được giữ nguyên.', results };
    return { ok: true, results };
  }

  /**
   * Binding kho vật lý (Data Ownership): trước khi mở kho của hồ sơ, `hak-binding.json` trong thư mục dữ liệu phải khớp danh mục
   * (sản phẩm, databaseId, MST). Sai/hỏng ⇒ không mở (fail closed, giữ nguyên dữ liệu). Chưa có file (hồ sơ legacy/đăng ký ngoài) ⇒
   * 'unverified', vẫn mở nhưng được ghi nhận; hồ sơ mặc định (legacy) không có binding.
   */
  function verifyBinding(item) {
    if (!item || item.id === DEFAULT_ID) return { ok: true, state: 'legacy' };
    let text;
    try { text = fs.readFileSync(path.join(item.dataDir, BINDING_FILE), 'utf8'); }
    catch (error) {
      if (error.code === 'ENOENT') return { ok: true, state: 'unverified' };
      return { ok: false, code: 'BINDING_UNREADABLE', safeMessage: 'Không đọc được file định danh của kho dữ liệu công ty.' };
    }
    let binding;
    try { binding = JSON.parse(text); } catch { return { ok: false, code: 'BINDING_INVALID', safeMessage: 'File định danh của kho dữ liệu công ty bị hỏng.' }; }
    let boundMst = '', entryMst = '';
    try { boundMst = normalizeMst(String(binding.mst ?? '')); entryMst = item.mst ? normalizeMst(String(item.mst)) : ''; } catch { return { ok: false, code: 'BINDING_INVALID', safeMessage: 'Mã số thuế trong file định danh không hợp lệ.' }; }
    const valid = binding && typeof binding === 'object' && binding.format === 'hak-binding-v1' && binding.productId === PRODUCT_ID
      && Number.isInteger(binding.schemaVersion) && binding.schemaVersion >= 1 && binding.schemaVersion <= 1;
    if (!valid) return { ok: false, code: 'BINDING_INVALID', safeMessage: 'File định danh của kho dữ liệu công ty không hợp lệ hoặc thuộc phiên bản mới hơn.' };
    if (binding.databaseId !== item.databaseId || boundMst !== entryMst) {
      return { ok: false, code: 'BINDING_MISMATCH', safeMessage: 'Kho dữ liệu này không thuộc công ty đã chọn (sai mã định danh hoặc mã số thuế).' };
    }
    return { ok: true, state: 'verified' };
  }

  return { list, remember, assertCompatible, verifyBinding, setLast, recover, confirmCreate, abortCreate, removeCompany, reattachCompany, relinkCompany, beginLegacyBind, finishLegacyBind, abortLegacyBind, renewal, journal, suggestFolder, checkFolder, create, read, registry };
}

/**
 * Quyết định khi mở hồ sơ mà thư mục dữ liệu không còn (rút ổ/di chuyển, TC-18). Hàm THUẦN, không tạo/ghi gì: MISSING = dừng và báo DATA_DIR_MISSING, KHÔNG tạo dữ liệu trắng thay chỗ dữ liệu thật.
 * Chỉ khi đang thêm công ty mới thì tiến trình dùng thư mục mặc định (chỉ để lấy thư mục giấy phép). `exists` truyền vào để kiểm thử.
 */
function dataDirDecision({ dataDir, userDataDir, startWithNewWorkspace = false, exists = fs.existsSync }) {
  if (path.resolve(dataDir) === path.resolve(userDataDir)) return { action: 'USE', dataDir };
  if (exists(dataDir)) return { action: 'USE', dataDir };
  if (startWithNewWorkspace) return { action: 'USE_DEFAULT', dataDir: userDataDir };
  return { action: 'MISSING', code: 'DATA_DIR_MISSING', dataDir };
}

module.exports = { dataDirDecision, createWorkspaces, folderName, DEFAULT_ID, LICENSE_FILE, PRODUCT_ID, BINDING_FILE };
