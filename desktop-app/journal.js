// Journal giao dịch (HAK Group V3.3 §11). Không phụ thuộc Electron; không chứa secret (chỉ định danh, đường dẫn, hash).
// Mỗi operation = một file system/operations/<operationId>.json, ghi atomic + fsync TRƯỚC mỗi tác dụng phụ.
// Pha: PREPARED → STAGED → VERIFIED → COMMITTING → COMMITTED → CLEANED. Kết thúc xấu: FAILED (đã rollback) hoặc RECOVERY_REQUIRED.
// File hỏng / quá giới hạn / sai cấu trúc → KHÔNG đọc ghi ngoài phạm vi, giữ làm bằng chứng, báo RECOVERY_REQUIRED (fail closed).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { RegistryError, atomicWrite } = require('./registry');

const PHASES = ['PREPARED', 'STAGED', 'VERIFIED', 'COMMITTING', 'COMMITTED', 'CLEANED'];
const TERMINAL = new Set(['CLEANED', 'FAILED']);
const TYPES = new Set(['CREATE_COMPANY', 'REMOVE_COMPANY', 'REATTACH_COMPANY', 'RENEW_LICENSE', 'RELINK_COMPANY', 'BIND_LEGACY_MST']);
const MAX_BYTES = 64 * 1024;
const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function createJournal({ rootDir, now = () => new Date() }) {
  const dir = path.join(rootDir, 'system', 'operations');
  const fileOf = (id) => path.join(dir, id + '.json');
  const stamp = () => now().toISOString();

  function write(op) {
    fs.mkdirSync(dir, { recursive: true });
    op.updatedAt = stamp();
    atomicWrite(fileOf(op.operationId), JSON.stringify(op, null, 2));
  }

  function validate(op, expectedId) {
    const ok = op && typeof op === 'object' && op.operationId === expectedId && ID_PATTERN.test(expectedId) && TYPES.has(op.type) &&
      (PHASES.includes(op.phase) || op.phase === 'FAILED' || op.phase === 'RECOVERY_REQUIRED') &&
      op.identity && typeof op.identity === 'object' && op.target && typeof op.target === 'object' && Array.isArray(op.history);
    if (!ok) throw new RegistryError('DATA_CORRUPTED', 'Journal giao dịch không hợp lệ.');
    return op;
  }

  /** Thư mục bản chụp của một giao dịch (cạnh file journal, không bị `pending()` đọc nhầm). Chỉ nhận operationId đúng dạng UUID. */
  const filesDir = (op) => {
    if (!op || !ID_PATTERN.test(String(op.operationId))) throw new RegistryError('DATA_CORRUPTED', 'operationId không hợp lệ.');
    return path.join(dir, op.operationId + '.d');
  };

  return {
    dir,
    filesDir,
    /** Xóa bản chụp của giao dịch đã kết thúc (giữ lại làm bằng chứng khi RECOVERY_REQUIRED). */
    clearFiles(op) { fs.rmSync(filesDir(op), { recursive: true, force: true }); },

    /** Ghi pha PREPARED bền trước mọi tác dụng phụ. */
    begin(type, { identity = {}, target = {}, details = {} } = {}) {
      if (!TYPES.has(type)) throw new RegistryError('MIGRATION_FAILED', 'Loại giao dịch không được hỗ trợ.');
      const op = {
        schemaVersion: 1, operationId: crypto.randomUUID(), type, phase: 'PREPARED', identity, target, details,
        createdAt: stamp(), updatedAt: stamp(), history: [{ phase: 'PREPARED', at: stamp() }],
      };
      write(op);
      return op;
    },

    /** Chuyển pha (chỉ tiến, không lùi). `patch` gộp vào details. */
    advance(op, phase, patch = {}) {
      const from = PHASES.indexOf(op.phase), to = PHASES.indexOf(phase);
      if (to < 0 || to <= from) throw new RegistryError('MIGRATION_FAILED', 'Chuyển pha journal không hợp lệ: ' + op.phase + ' → ' + phase);
      const next = { ...op, phase, details: { ...op.details, ...patch }, history: [...op.history, { phase, at: stamp() }] };
      write(next);
      Object.assign(op, next);
      return op;
    },

    /** Kết thúc không thành công: FAILED = đã hoàn tác sạch; RECOVERY_REQUIRED = cần xử lý thủ công. */
    close(op, state, note = '') {
      if (state !== 'FAILED' && state !== 'RECOVERY_REQUIRED') throw new RegistryError('MIGRATION_FAILED', 'Trạng thái đóng không hợp lệ.');
      const details = { ...op.details, note: String(note).slice(0, 300), lastPhase: op.phase === 'RECOVERY_REQUIRED' ? op.details.lastPhase : op.phase };
      const next = { ...op, phase: state, details, history: [...op.history, { phase: state, at: stamp() }] };
      write(next);
      Object.assign(op, next);
      return op;
    },

    /** Các giao dịch chưa kết thúc + file journal hỏng (giữ nguyên, không xóa). */
    pending() {
      const ops = [], corrupt = [];
      let names = [];
      try { names = fs.readdirSync(dir); } catch (error) { if (error.code !== 'ENOENT') throw new RegistryError('DATA_CORRUPTED', 'Không đọc được thư mục journal.'); }
      for (const name of names) {
        if (!name.endsWith('.json')) continue; // temp mồ côi của atomicWrite bị bỏ qua
        const file = path.join(dir, name);
        try {
          const stat = fs.lstatSync(file);
          if (!stat.isFile() || stat.size > MAX_BYTES) throw new Error('quá giới hạn/không phải file');
          const op = validate(JSON.parse(fs.readFileSync(file, 'utf8')), name.slice(0, -5));
          if (!TERMINAL.has(op.phase)) ops.push(op);
        } catch { corrupt.push(name); }
      }
      return { ops, corrupt };
    },
  };
}

module.exports = { createJournal, PHASES, MAX_BYTES };
