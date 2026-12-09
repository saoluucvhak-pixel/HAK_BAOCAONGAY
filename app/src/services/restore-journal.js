// Giao dịch khôi phục dữ liệu có nhật ký bền cho kho trình duyệt (LocalStorage + IndexedDB khoản vay), BC-R08:
//   PRECHECK → STAGE (kiểm tra toàn bộ, chưa ghi) → SNAPSHOT (chụp trạng thái hiện tại, GHI BỀN trước mọi thay đổi) → COMMITTING → POSTCHECK → COMMITTED → CLEANUP,
//   lỗi ở bất kỳ pha nào sau SNAPSHOT → ROLLBACK từ ảnh chụp. Nhật ký nằm trong cơ sở dữ liệu IndexedDB RIÊNG (không phải kho nghiệp vụ), nên restore không ghi đè nó.
// Mở lại sau khi bị ngắt: nhật ký ở pha SNAPSHOT/COMMITTING → hoàn nguyên đúng trạng thái cũ; COMMITTED → dọn. Không hoàn nguyên được hoặc nhật ký hỏng → RECOVERY_REQUIRED (giữ
// nguyên nhật ký, KHÔNG tạo kho trắng). Điểm commit: ghi dấu COMMITTED sau POSTCHECK; gián đoạn trước dấu này thì trạng thái cũ được phục hồi trọn vẹn.
// Ảnh chụp lấy bằng API của app (không sao chép nóng hồ sơ Chromium đang ghi). Không đụng giấy phép/tài khoản/khóa (nằm ngoài trình duyệt).
import { logger } from './logger.js';

const DB_NAME = 'baocaongay-restore-journal';
const STORE = 'journal';
const KEY = 'current';

const OPEN_TIMEOUT_MS = 8000;
// Mở nhật ký có hạn chờ và xử lý onblocked (giống loan-store.js): không treo vô hạn khi tab khác giữ kết nối/nâng cấp phiên bản.
function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined' || !indexedDB) { reject(new Error('Trình duyệt không hỗ trợ nhật ký khôi phục (IndexedDB).')); return; }
    let settled = false;
    const fail = (error) => { if (!settled) { settled = true; clearTimeout(timer); reject(error); } };
    const timer = setTimeout(() => fail(new Error('Không mở được nhật ký khôi phục (quá thời gian chờ) — đóng bớt cửa sổ app rồi thử lại.')), OPEN_TIMEOUT_MS);
    let request;
    try { request = indexedDB.open(DB_NAME, 1); } catch (error) { fail(error); return; }
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => {
      const db = request.result;
      // Kết nối đến sau khi đã quá hạn/đã báo lỗi: đóng để không giữ khóa kho.
      if (settled) { try { db.close(); } catch { /* đã đóng */ } return; }
      settled = true; clearTimeout(timer);
      db.onversionchange = () => { try { db.close(); } catch { /* đã đóng */ } };
      resolve(db);
    };
    request.onerror = () => fail(request.error || new Error('Không mở được nhật ký khôi phục.'));
    request.onblocked = () => fail(new Error('Nhật ký khôi phục đang bị cửa sổ khác giữ — đóng bớt cửa sổ app rồi thử lại.'));
  });
}
async function withStore(mode, action) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      let result;
      const request = action(tx.objectStore(STORE));
      if (request) request.onsuccess = () => { result = request.result; };
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error || new Error('Lỗi nhật ký khôi phục.'));
      tx.onabort = () => reject(tx.error || new Error('Nhật ký khôi phục bị hủy.'));
    });
  } finally { db.close(); }
}
const writeEntry = (entry) => withStore('readwrite', (store) => store.put(entry, KEY));
const readEntry = () => withStore('readonly', (store) => store.get(KEY));
const clearEntry = () => withStore('readwrite', (store) => store.delete(KEY));

export class RestoreError extends Error {
  constructor(code, message, cause) { super(message); this.name = 'RestoreError'; this.code = code; if (cause) this.cause = cause; }
}

/**
 * Chạy một giao dịch khôi phục. `steps`: { stage(): dữ liệu đã kiểm tra, snapshot(): ảnh chụp trạng thái hiện tại, commit(staged), postcheck(staged), rollback(snapshot) }.
 * `at(phase)` chỉ để chèn lỗi khi kiểm thử. Trả về kết quả của commit; ném RestoreError{code} khi thất bại (trạng thái cũ đã được hoàn nguyên, hoặc code RECOVERY_REQUIRED).
 */
async function runRestoreUnlocked(steps, at = () => {}) {
  let pending;
  try { pending = await readEntry(); }
  catch (error) { throw new RestoreError('RECOVERY_REQUIRED', 'Không đọc được nhật ký khôi phục. Dữ liệu chưa thay đổi.', error); }
  if (pending !== undefined) throw new RestoreError('RECOVERY_REQUIRED', 'Còn giao dịch khôi phục dở dang. Hãy mở lại ứng dụng để phục hồi trước khi khôi phục tiếp.');
  at('PRECHECK');
  const staged = await steps.stage();   // kiểm tra TOÀN BỘ trước khi ghi bất cứ thứ gì
  at('STAGED');
  const snapshot = await steps.snapshot();
  try { await writeEntry({ phase: 'SNAPSHOT', startedAt: new Date().toISOString(), snapshot }); }
  catch (error) { throw new RestoreError('JOURNAL_WRITE_FAILED', 'Không lưu bền được ảnh chụp dữ liệu trước khi khôi phục. Dữ liệu chưa thay đổi.', error); }
  at('SNAPSHOT');
  let result;
  try {
    await writeEntry({ phase: 'COMMITTING', startedAt: new Date().toISOString(), snapshot });
  } catch (error) {
    // Chưa đụng dữ liệu. Nếu dọn thất bại, giữ SNAPSHOT để lần mở sau xử lý.
    try { await clearEntry(); } catch { /* giữ nguyên bản chụp */ }
    throw new RestoreError('JOURNAL_WRITE_FAILED', 'Không bắt đầu ghi được giao dịch khôi phục. Dữ liệu chưa thay đổi.', error);
  }
  try {
    at('COMMITTING');
    result = await steps.commit(staged);
    at('COMMITTED_DATA');
    await steps.postcheck(staged);
    at('POSTCHECK');
    await writeEntry({ phase: 'COMMITTED', startedAt: new Date().toISOString() });
  } catch (error) {
    if (error && error.simulatedCrash) throw error;   // mô phỏng mất điện: không chạy rollback, để lần mở sau phục hồi
    try {
      await steps.rollback(snapshot);
      await clearEntry();
    } catch (rollbackError) {
      throw new RestoreError('RECOVERY_REQUIRED', 'Khôi phục lỗi và không hoàn nguyên được. Nhật ký được giữ lại; hãy mở lại ứng dụng để phục hồi. ' + (rollbackError && rollbackError.message || ''), error);
    }
    throw error;
  }
  at('COMMITTED');
  // Chỉ còn dọn nhật ký. Dữ liệu đã qua đối chiếu và COMMITTED đã được ghi bền.
  try { await clearEntry(); } catch { /* giữ dấu COMMITTED để dọn khi mở lại */ }
  return result;
}

const LOCK_NAME = 'hak-restore-transaction';
/** Loại trừ lẫn nhau giữa các tiến trình/cửa sổ/tab cùng kho (Web Locks, khóa nhả khi tiến trình chết): hai khôi phục không bao giờ chạy cùng lúc. */
export async function runRestore(steps, at = () => {}) {
  if (typeof navigator === 'undefined' || !navigator.locks) {
    // Web Locks không có (vd. bản web đơn mở bằng file://, một số trình duyệt/ngữ cảnh không an toàn): KHÔNG chặn khôi phục.
    // Vẫn an toàn nhờ nhật ký bền: runRestoreUnlocked từ chối khi còn giao dịch dở (RECOVERY_REQUIRED) và hoàn nguyên khi lỗi.
    // Cảnh báo rõ để người dùng không mở khôi phục song song ở nhiều tab.
    return runWithoutLocks(steps, at);
  }
  let entered = false;
  try {
    return await navigator.locks.request(LOCK_NAME, { ifAvailable: true }, async (lock) => {
      entered = true;
      if (!lock) throw new RestoreError('RESTORE_BUSY', 'Đang có một khôi phục khác chạy trên kho dữ liệu này. Hãy chờ khôi phục đó xong rồi thử lại.');
      return runRestoreUnlocked(steps, at);
    });
  } catch (error) {
    // Mở trực tiếp file:// (Chromium) ném SecurityError NGAY khi xin khóa, trước khi callback chạy: coi như không có Web Locks.
    // Lỗi phát sinh TRONG callback (đã entered) luôn được ném lại nguyên vẹn.
    if (!entered && isLockUnavailableError(error)) return runWithoutLocks(steps, at);
    throw error;
  }
}
function isLockUnavailableError(error) { return !!error && (error.name === 'SecurityError' || error.name === 'NotSupportedError'); }
function runWithoutLocks(steps, at) {
  // Vẫn an toàn nhờ nhật ký bền: runRestoreUnlocked từ chối khi còn giao dịch dở (RECOVERY_REQUIRED) và hoàn nguyên khi lỗi.
  logger.warn('Trình duyệt không cấp Web Locks: khôi phục chạy không có khóa liên cửa sổ — chỉ mở MỘT cửa sổ app khi khôi phục.');
  at('NO_WEB_LOCKS');
  return runRestoreUnlocked(steps, at);
}

/** Gọi khi khởi động, TRƯỚC khi app đọc dữ liệu. Trả { state: 'none' | 'rolled_back' | 'cleaned' | 'recovery_required' }. */
export async function recoverRestore(steps) {
  if (typeof navigator === 'undefined' || !navigator.locks) return recoverRestoreUnlocked(steps);
  // Một khôi phục khác đang chạy (cửa sổ/tab khác): KHÔNG hoàn nguyên nhật ký đang được dùng.
  let entered = false;
  try {
    return await navigator.locks.request(LOCK_NAME, { ifAvailable: true }, async (lock) => { entered = true; return lock ? recoverRestoreUnlocked(steps) : { state: 'recovery_required', reason: 'restore-in-progress' }; });
  } catch (error) {
    if (!entered && isLockUnavailableError(error)) return recoverRestoreUnlocked(steps);   // file:// → SecurityError: không phải RECOVERY_REQUIRED sai khi khởi động
    throw error;
  }
}
async function recoverRestoreUnlocked(steps) {
  if (typeof indexedDB === 'undefined' || !indexedDB) return { state: 'journal-unavailable' };
  let entry;
  try { entry = await readEntry(); } catch { return { state: 'recovery_required', reason: 'journal-unreadable' }; }
  if (entry === undefined) return { state: 'none' };
  if (!entry || typeof entry !== 'object') return { state: 'recovery_required', reason: 'journal-corrupt' };
  if (entry.phase === 'COMMITTED') {
    try { await clearEntry(); return { state: 'cleaned' }; }
    catch { return { state: 'recovery_required', reason: 'journal-cleanup-failed' }; }
  }
  if ((entry.phase === 'SNAPSHOT' || entry.phase === 'COMMITTING') && entry.snapshot) {
    try { await steps.rollback(entry.snapshot); await clearEntry(); return { state: 'rolled_back' }; }
    catch (error) { return { state: 'recovery_required', reason: 'rollback-failed', message: error && error.message }; }
  }
  return { state: 'recovery_required', reason: 'journal-corrupt' };
}

export const JOURNAL_DB_NAME = DB_NAME;
