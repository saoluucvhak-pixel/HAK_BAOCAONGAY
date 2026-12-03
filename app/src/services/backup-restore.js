/**
 * [DATA_SERVICE] Nối `StorageService.exportAll()/importAll()` (đã có sẵn từ Phase 1) vào UI —
 * nút "💾 Sao lưu dữ liệu" / "📂 Khôi phục dữ liệu" ở tab "Cấu hình". Tính năng bổ sung theo
 * yêu cầu người dùng, hoàn thiện nốt phần StorageService còn dang dở.
 *
 * CHỈ sao lưu/khôi phục dữ liệu người dùng TỰ NHẬP (danh mục Đại lý/Hỗ trợ, thông tin ngân
 * hàng/WO đã lưu) — KHÔNG đụng tới dữ liệu tải từ Google Sheet (luôn tải lại từ nguồn, không có
 * gì để "khôi phục").
 * @module services/backup-restore
 */
import { displayDecimal } from '../utils/display-format.js';
import { eventBus } from '../utils/event-bus.js';
import { loadPrecisionSettings } from '../utils/hak-format.js';
import { $, downloadBlob } from '../utils/dom-utils.js';
import { loadDM } from '../store/state.js';
import { storageService } from './storage-service.js';
import { logger } from './logger.js';
import { pushUndoSnapshot } from '../store/app-state.js';
import { refreshReport } from '../store/report-runtime.js';
import { renderDMTables } from '../components/dm-tables.js';
import { CONFIG } from '../config/config.js';
import { isForestryHistoryEntry } from './forestry-history.js';
import { exportLoans, restoreLoans, restoreLoansForYear, snapshotLoanStores, restoreLoanStores, validateLoanBackup } from './loan-store.js';
import { runRestore, recoverRestore, RestoreError } from './restore-journal.js';
import { reloadOpening } from '../components/tienvay-summary.js';
import { reloadLoans } from '../components/loan-editor.js';
import { addBackupLog } from './backup-log.js';
import { trackTask } from '../utils/track-task.js';

const logChanged = () => document.dispatchEvent(new Event('backup-log:changed'));
function note(entry) { addBackupLog(entry); logChanged(); }

function pad2(n) { return (n < 10 ? '0' : '') + n; }

const validYear = year => typeof year === 'string' && /^\d{4}$/.test(year) && Number(year) >= 1900;
const belongsToYear = (date, year) => typeof date === 'string' && date.startsWith(year + '-');

export function filterBackupYear(backup, year) {
  if (!validYear(year)) throw new Error('Nhập năm hợp lệ (4 chữ số).');
  const history = backup.data.forestryHistory;
  const out = {
    appVersion: backup.appVersion, exportedAt: backup.exportedAt, year,
    data: { forestryHistory: Array.isArray(history) ? history.filter(row => belongsToYear(row?.to, year)) : [] },
  };
  if (backup.khoanVay) out.khoanVay = {
    schema: backup.khoanVay.schema,
    rows: backup.khoanVay.rows.filter(row => belongsToYear(row?.ngayHachToan, year)),
  };
  return out;
}

function mergeYearlyHistory(backup) {
  const { year, data } = backup;
  if (!validYear(year) || Object.keys(data).some(key => key !== 'forestryHistory') ||
      !Array.isArray(data.forestryHistory) ||
      !data.forestryHistory.every(row => isForestryHistoryEntry(row) && belongsToYear(row.to, year))) {
    throw new Error('File sao lưu theo năm không hợp lệ.');
  }
  const current = storageService.get(CONFIG.STORAGE_KEYS.forestryHistory, []);
  if (!Array.isArray(current) || !current.every(isForestryHistoryEntry)) {
    throw new Error('Lịch sử hiện tại có mục không hợp lệ. Chưa thay đổi dữ liệu.');
  }
  const identity = row => JSON.stringify([row.createdAt, row.company, row.source, row.intake, row.from, row.to, row.selected]);
  const merged = new Map(current.map(row => [identity(row), row]));
  for (const row of data.forestryHistory) merged.set(identity(row), row);
  return [...merged.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Xuất toàn bộ dữ liệu người dùng đã lưu ra 1 file JSON, tải xuống ngay. */
export function backupData(...args) { return trackTask('sao-luu', () => backupDataImpl(...args)); }
async function backupDataImpl() {
  var status = $('#backupRestoreStatus');
  try {
    var backup = storageService.exportAll();
    const yearInput = $('#backupYear');
    if (yearInput && !yearInput.reportValidity()) return;
    const year = yearInput?.value;
    // [2026-10-29] Kèm toàn bộ "Cập nhật khoản vay" (kho IndexedDB riêng) — không có thì file sao
    // lưu thiếu đúng phần dữ liệu người dùng tự nhập nhiều nhất.
    // [SỬA — rà soát 30/10] Không đọc được kho khoản vay (máy chặn IndexedDB, kho lỗi…) KHÔNG được làm hỏng
    // cả bản sao lưu (trước khi có khoản vay, sao lưu Danh mục/Cấu hình luôn chạy được): vẫn tải file
    // nhưng KHÔNG có trường khoanVay (khôi phục file này sẽ giữ nguyên khoản vay đang có) và báo rõ.
    var loanErr = '';
    try { backup.khoanVay = await exportLoans(); }
    catch (le) { loanErr = (le && le.message) || String(le); logger.error('[backup-restore] Không đọc được khoản vay khi sao lưu', loanErr); }
    if (year) backup = filterBackupYear(backup, year);
    var json = JSON.stringify(backup, null, 2);
    var blob = new Blob([json], { type: 'application/json' });
    var d = new Date();
    var filename = 'BaoCaoNgay_Backup_' + (year ? 'Nam_' + year + '_' : '') + d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + '.json';
    // Bản desktop đã chọn thư mục sao lưu: lưu thẳng vào đó (không ghi đè). Chưa chọn hoặc lỗi thì tải xuống như bản web.
    var savedPath = '', saveNote = '';
    if (typeof window.api?.saveBackupFile === 'function') {
      var saved;
      try { saved = await window.api.saveBackupFile({ name: filename, bytes: new Uint8Array(await blob.arrayBuffer()) }); }
      catch (se) { saved = { ok: false, error: (se && se.message) || String(se) }; }
      if (saved && saved.ok) { savedPath = saved.destination; filename = saved.destination.split(/[\\/]/).pop(); }
      else if (saved && saved.code !== 'no-folder') saveNote = ' Không lưu được vào thư mục sao lưu (' + saved.error + '), đã tải xuống thay thế.';
    }
    if (!savedPath) downloadBlob(blob, filename);
    note({ type: 'backup', file: filename, ok: true, saved: !!savedPath, year: year,
      detail: savedPath ? 'Lưu vào ' + savedPath : 'Tải xuống' });
    if (status) status.textContent = (savedPath ? 'Đã lưu file sao lưu "' + savedPath + '"' : 'Đã tải file sao lưu "' + filename + '"') + saveNote + (backup.khoanVay
      ? ' (gồm ' + displayDecimal(backup.khoanVay.rows.length, 3) + ' dòng khoản vay).'
      : '. CHÚ Ý: file này KHÔNG có khoản vay — không đọc được dữ liệu khoản vay trên máy (' + loanErr + ').');
    logger.info('[backup-restore] Đã xuất file sao lưu', filename);
  } catch (e) {
    if (status) status.textContent = 'Lỗi tạo file sao lưu: ' + e.message;
    note({ type: 'backup', file: '', ok: false, detail: e.message });
    logger.error('[backup-restore] Lỗi xuất file sao lưu', e.message);
  }
}

/**
 * Đọc 1 file JSON đã xuất trước đó (bằng `backupData()`) và ghi đè lại dữ liệu đã lưu.
 * @param {File} file
 */
export function restoreData(file) { return trackTask('khoi-phuc', () => restoreDataImpl(file)); }
async function restoreDataImpl(file) {
  var ok = await restoreDataCore(file);
  note({ type: 'restore', file: (file && file.name) || '', ok: ok.ok, detail: ok.ok ? ok.detail : ok.error });
  return ok.ok;
}

async function restoreDataCore(file) {
  var status = $('#backupRestoreStatus');
  if (status) status.textContent = 'Đang đọc file...';
  try {
    var text = await file.text();
    var backup = JSON.parse(text);
    if (!backup || !backup.data || typeof backup.data !== 'object' || Array.isArray(backup.data)) {
      throw new Error('File không đúng định dạng sao lưu (thiếu trường "data" hợp lệ).');
    }
    if (backup.khoanVay && (!Array.isArray(backup.khoanVay.rows) || ![1, 2, 3].includes(backup.khoanVay.schema))) {
      throw new Error('Phần khoản vay của file sao lưu không hợp lệ — chưa thay đổi dữ liệu.');
    }
    const yearly = Object.hasOwn(backup, 'year');
    // Giao dịch có nhật ký bền: SNAPSHOT (ghi bền) → COMMIT → POSTCHECK → COMMITTED; lỗi/ngắt ở giữa thì hoàn nguyên đúng trạng thái cũ (restore-journal.js).
    let result = null, n = 0;
    await runRestore({
      stage: async () => {
        if (backup.khoanVay) validateLoanBackup(backup.khoanVay, yearly ? backup.year : undefined);
        if (yearly) backup.data.forestryHistory = mergeYearlyHistory(backup);
        return backup;
      },
      snapshot: async () => ({ raw: storageService.snapshotRaw(), loans: backup.khoanVay ? await snapshotLoanStores() : null }),
      commit: async () => {
        result = storageService.importAll(backup);
        if (!result.ok && result.invalid) throw new Error('File sao lưu có mục sai định dạng (' + result.invalid.join(', ') + '). Chưa thay đổi dữ liệu.');
        if (!result.ok) throw new Error(result.rollbackFailed
          ? 'Không thể ghi và hoàn nguyên dữ liệu. Cần kiểm tra bộ nhớ trình duyệt và bản sao lưu trước khi tiếp tục.'
          : 'Không thể ghi dữ liệu khôi phục vào bộ nhớ (đầy dung lượng hoặc bị chặn). Dữ liệu cũ đã được giữ lại.');
        // File sao lưu cũ (trước 29/10/2026) không có "khoanVay" ⇒ GIỮ NGUYÊN khoản vay đang có, không xoá.
        if (backup.khoanVay) {
          try { n = yearly ? await restoreLoansForYear(backup.khoanVay, backup.year) : await restoreLoans(backup.khoanVay); }
          catch (loanError) { throw new Error('Không thể khôi phục khoản vay: ' + loanError.message + ' Dữ liệu cũ được hoàn nguyên.'); }
        }
      },
      postcheck: async () => {
        if (!result || !Array.isArray(result.restoredKeys)) throw new Error('Kết quả khôi phục không hợp lệ.');
        if (backup.khoanVay) {
          const after = await exportLoans();   // kho khoản vay phải đọc lại được sau khi ghi
          if (!after || !Array.isArray(after.rows)) throw new Error('Không đọc lại được kho khoản vay sau khôi phục.');
          if (backup.khoanVay.schema === 3) {
            const restored = new Map(after.rows.map(row => [row.id, JSON.stringify(row)]));
            const expected = backup.khoanVay.rows;
            if ((!yearly && restored.size !== expected.length) ||
                expected.some(row => restored.get(row.id) !== JSON.stringify(row))) {
              throw new Error('Khoản vay đọc lại không khớp từng dòng trong bản sao lưu.');
            }
          }
        }
      },
      rollback: async (snapshot) => {
        if (!storageService.restoreRaw(snapshot.raw)) throw new Error('Không hoàn nguyên được danh mục/cấu hình.');
        if (snapshot.loans) await restoreLoanStores(snapshot.loans);
      },
    });
    pushUndoSnapshot(); // STATE vẫn là dữ liệu trước khi khôi phục; chỉ đẩy khi giao dịch đã commit
    var loanNote = '';
    if (backup.khoanVay) {
      await reloadLoans();
      await reloadOpening();
      loanNote = ' Khoản vay: ' + displayDecimal(n, 3) + ' khoản.';
    }

    // Nạp lại STATE từ dữ liệu vừa khôi phục + vẽ lại UI liên quan — đúng những gì boot() làm
    // lúc khởi động, chỉ khác là chạy lại giữa chừng thay vì lúc tải trang.
    loadPrecisionSettings();
    eventBus.emit('precision:change');
    loadDM();
    renderDMTables();
    refreshReport();

    if (status) status.textContent = (yearly ? 'Đã gộp dữ liệu năm ' + backup.year + '. ' : '') + 'Đã khôi phục ' + result.restoredKeys.length + ' mục dữ liệu từ "' + file.name + '".' + loanNote + ' (Danh mục có thể bấm "Hoàn tác" nếu khôi phục nhầm.)';
    logger.info('[backup-restore] Đã khôi phục', result.restoredKeys.join(', '), 'từ', file.name);
    return { ok: true, detail: (yearly ? 'Gộp năm ' + backup.year + ', ' : '') + result.restoredKeys.length + ' mục' };
  } catch (e) {
    if (status) status.textContent = 'Lỗi khôi phục: ' + e.message;
    logger.error('[backup-restore] Lỗi khôi phục file', file && file.name, e.message);
    return { ok: false, error: e.message };
  }
}

/** Khi khởi động, TRƯỚC khi app đọc dữ liệu: phục hồi giao dịch khôi phục dở dang (xem restore-journal.js). */
export function recoverInterruptedRestore() {
  return recoverRestore({ rollback: async (snapshot) => {
    if (!storageService.restoreRaw(snapshot.raw)) throw new Error('Không hoàn nguyên được danh mục/cấu hình.');
    if (snapshot.loans) await restoreLoanStores(snapshot.loans);
  } });
}
export { RestoreError };
