// Giao dịch gia hạn/cập nhật giấy phép của MỘT hồ sơ (HAK Group V3.3 §07, §11; TC-14/TC-46). Không phụ thuộc Electron.
// Trạng thái liên quan: file giấy phép (license.haklic), cấu hình công ty dẫn xuất (company-config.json), file chờ (license.haklic.pending-<session>),
// metadata hồ sơ trong registry. Giấy phép là NGUỒN SỰ THẬT: quyết định tiến/lùi khi khôi phục dựa trên SHA-256 của file giấy phép thật,
// không dựa vào tên pha. Chỉ xóa file chờ khi hash khớp đúng file đã ghi trong journal; không đụng thứ gì không khớp.
//   PREPARED (đã ghi hash giấy phép cũ/chờ/cấu hình cũ) → STAGED (chụp cấu hình cũ) → VERIFIED (cùng MST/sản phẩm đã kiểm) →
//   COMMITTING (ghi cấu hình mới + thay giấy phép) → COMMITTED (giấy phép mới đã có hiệu lực) → CLEANED (dọn file chờ + bản chụp, audit).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { RegistryError, atomicWrite } = require('./registry');
const { PHASES } = require('./journal');

const SESSION = /^[0-9a-f]{32}$/;
const sha = (file) => {
  try { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'EISDIR') return '';
    throw error;
  }
};

function createRenewal({ journal, registry, onPhase = () => {} }) {
  const itemOf = (companyId, databaseId) => registry.snapshot().items.find((item) => item.id === companyId && (!databaseId || item.databaseId === databaseId)) || null;
  // Đường dẫn LẤY TỪ REGISTRY (đáng tin), không từ journal. `session` phải đúng 32 ký tự hex nên không thể chứa dấu phân cách đường dẫn.
  const pathsOf = (item, session) => ({
    license: path.join(item.licenseDir, 'license.haklic'),
    pending: path.join(item.licenseDir, 'license.haklic.pending-' + session),
    config: path.join(item.dataDir, 'company-config.json'),
  });
  const snapshotOf = (op) => path.join(journal.filesDir(op), 'company-config.json');
  const reach = (op, phase) => { if (PHASES.indexOf(op.phase) < PHASES.indexOf(phase)) { journal.advance(op, phase); onPhase('RENEW:' + phase); } return op; };

  /** Ghi PREPARED (kèm hash) rồi chụp cấu hình cũ (STAGED). Không đụng giấy phép. */
  function begin({ companyId, session }) {
    if (!SESSION.test(String(session))) throw new RegistryError('MIGRATION_FAILED', 'Mã phiên gia hạn không hợp lệ.');
    const item = itemOf(companyId);
    if (!item) throw new RegistryError('RECOVERY_REQUIRED', 'Hồ sơ chưa có trong danh mục công ty nên chưa thể gia hạn.');
    const p = pathsOf(item, session);
    const pendingSha = sha(p.pending);
    if (!pendingSha) throw new RegistryError('MIGRATION_FAILED', 'Chưa có giấy phép mới đang chờ để gia hạn.');
    const op = journal.begin('RENEW_LICENSE', {
      identity: { companyId: item.id, databaseId: item.databaseId, mst: item.mst || '' },
      target: { session },
      details: { prevLicenseSha: sha(p.license), pendingSha, prevConfigSha: sha(p.config) },
    });
    onPhase('RENEW:PREPARED');
    if (op.details.prevConfigSha) {
      fs.mkdirSync(journal.filesDir(op), { recursive: true });
      atomicWrite(snapshotOf(op), fs.readFileSync(p.config));
      if (sha(snapshotOf(op)) !== op.details.prevConfigSha) throw new RegistryError('DATA_CORRUPTED', 'Bản chụp cấu hình công ty không khớp.');
    }
    return reach(op, 'STAGED');
  }

  /** Hoàn nguyên cấu hình cũ trước khi dọn file chờ. Lỗi ghi giữ bản chụp cho lần phục hồi sau. */
  function restoreFiles(op, item) {
    const p = pathsOf(item, op.target.session);
    const want = op.details.prevConfigSha;
    const phase = op.phase === 'RECOVERY_REQUIRED' ? op.details.lastPhase : op.phase;
    if ((phase === 'COMMITTING' || phase === 'COMMITTED') && sha(p.config) !== want) {
      if (want) {
        const original = fs.readFileSync(snapshotOf(op));
        if (crypto.createHash('sha256').update(original).digest('hex') !== want)
          throw new RegistryError('DATA_CORRUPTED', 'Ảnh chụp cấu hình trước gia hạn không khớp.');
        atomicWrite(p.config, original);
      } else {
        fs.rmSync(p.config, { force: true });
      }
    }
    if (sha(p.pending) && sha(p.pending) === op.details.pendingSha) fs.rmSync(p.pending, { force: true });
  }

  /**
   * Quyết định theo file giấy phép thật: đã là giấy phép mới → tiến (COMMITTED → CLEANED); vẫn là giấy phép cũ → lùi (hoàn nguyên cấu hình,
   * dọn file chờ, FAILED); không khớp cái nào (bị sửa/mất) → RECOVERY_REQUIRED, không đụng gì. Dùng cho cả lỗi trong phiên lẫn khôi phục khi khởi động.
   */
  function settle(op) {
    const { companyId, databaseId } = op.identity;
    const item = itemOf(companyId, databaseId);
    if (!item || !SESSION.test(String(op.target.session))) {
      journal.close(op, 'RECOVERY_REQUIRED', 'identity');
      return 'recovery_required';
    }
    let current;
    try { current = sha(pathsOf(item, op.target.session).license); } catch {
      journal.close(op, 'RECOVERY_REQUIRED', 'license-unreadable');
      return 'recovery_required';
    }
    const { prevLicenseSha, pendingSha } = op.details;
    if (current && current === pendingSha && current !== prevLicenseSha) {
      const p = pathsOf(item, op.target.session);
      if (sha(p.pending) === pendingSha) fs.rmSync(p.pending, { force: true });
      if (op.phase === 'RECOVERY_REQUIRED') op.phase = 'COMMITTING';
      reach(op, 'COMMITTED');
      journal.advance(op, 'CLEANED', { note: 'roll_forward' });
      journal.clearFiles(op);
      return 'rolled_forward';
    }
    if (current === prevLicenseSha) {
      try { restoreFiles(op, item); }
      catch (error) {
        journal.close(op, 'RECOVERY_REQUIRED', error.code || 'config-not-restored');
        return 'recovery_required';
      }
      journal.close(op, 'FAILED', 'rolled_back');
      try { journal.clearFiles(op); } catch { /* rollback đã ghi bền */ }
      return 'rolled_back';
    }
    journal.close(op, 'RECOVERY_REQUIRED', 'license-unexpected');
    return 'recovery_required';
  }

  return {
    begin,
    advance: (op, phase) => reach(op, phase),
    /** Giấy phép mới đã thay thế thành công: chuyển COMMITTED (chưa dọn) — gọi ngay sau khi lệnh thay file trả về. */
    committed: (op) => reach(op, 'COMMITTED'),
    /** Hoàn tất: dọn bản chụp, CLEANED. Chỉ sau COMMITTED. */
    finish(op) {
      if (op.phase !== 'COMMITTED') throw new RegistryError('MIGRATION_FAILED', 'Chưa COMMITTED nên chưa thể hoàn tất.');
      journal.advance(op, 'CLEANED');
      onPhase('RENEW:CLEANED');
      journal.clearFiles(op);
    },
    /** Lỗi trong phiên: để chính file giấy phép quyết định tiến hay lùi. */
    abort: (op) => settle(op),
    recover: (op) => settle(op),
  };
}

module.exports = { createRenewal };
