// Giao dịch khôi phục dữ liệu có nhật ký bền cho kho trình duyệt (LocalStorage + IndexedDB khoản vay), BC-R08:
//   PRECHECK → STAGE (kiểm tra toàn bộ, chưa ghi) → SNAPSHOT (chụp trạng thái hiện tại, GHI BỀN trước mọi thay đổi) → COMMITTING → POSTCHECK → COMMITTED → CLEANUP,
//   lỗi ở bất kỳ pha nào sau SNAPSHOT → ROLLBACK từ ảnh chụp. Nhật ký nằm trong cơ sở dữ liệu IndexedDB RIÊNG (không phải kho nghiệp vụ), nên restore không ghi đè nó.
// Mở lại sau khi bị ngắt: nhật ký ở pha SNAPSHOT/COMMITTING → hoàn nguyên đúng trạng thái cũ; COMMITTED → dọn. Không hoàn nguyên được hoặc nhật ký hỏng → RECOVERY_REQUIRED (giữ
// nguyên nhật ký, KHÔNG tạo kho trắng). Điểm commit: ghi dấu COMMITTED sau POSTCHECK; gián đoạn trước dấu này thì trạng thái cũ được phục hồi trọn vẹn.
// Ảnh chụp lấy bằng API của app (không sao chép nóng hồ sơ Chromium đang ghi). Không đụng giấy phép/tài khoản/khóa (nằm ngoài trình duyệt).
const DB_NAME = 'baocaongay-restore-journal';
const STORE = 'journal';
const KEY = 'current';

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Không mở được nhật ký khôi phục.'));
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
  const pending = await readEntry().catch(() => undefined);
  if (pending) throw new RestoreError('RECOVERY_REQUIRED', 'Còn giao dịch khôi phục dở dang. Hãy mở lại ứng dụng để phục hồi trước khi khôi phục tiếp.');
  at('PRECHECK');
  const staged = await steps.stage();   // kiểm tra TOÀN BỘ trước khi ghi bất cứ thứ gì
  at('STAGED');
  const snapshot = await steps.snapshot();
  // Nhật ký bền trước mọi thay đổi. Môi trường không có IndexedDB (nhật ký không ghi được): vẫn chạy nhưng KHÔNG có bảo vệ khi bị ngắt đột ngột (vẫn hoàn nguyên khi lỗi trong phiên).
  const durable = await writeEntry({ phase: 'SNAPSHOT', startedAt: new Date().toISOString(), snapshot }).then(() => true, () => false);
  const journal = (entry) => (durable ? writeEntry(entry) : Promise.resolve());
  at('SNAPSHOT');
  try {
    await journal({ phase: 'COMMITTING', startedAt: new Date().toISOString(), snapshot });
    at('COMMITTING');
    const result = await steps.commit(staged);
    at('COMMITTED_DATA');
    await steps.postcheck(staged);
    at('POSTCHECK');
    await journal({ phase: 'COMMITTED', startedAt: new Date().toISOString() });   // điểm commit
    at('COMMITTED');
    if (durable) await clearEntry();                                                            // CLEANUP
    return result;
  } catch (error) {
    if (error && error.simulatedCrash) throw error;   // mô phỏng mất điện: không chạy rollback, để lần mở sau phục hồi
    try {
      await steps.rollback(snapshot);
      if (durable) await clearEntry();
    } catch (rollbackError) {
      throw new RestoreError('RECOVERY_REQUIRED', 'Khôi phục lỗi và không hoàn nguyên được. Nhật ký được giữ lại; hãy mở lại ứng dụng để phục hồi. ' + (rollbackError && rollbackError.message || ''), error);
    }
    throw error;
  }
}

const LOCK_NAME = 'hak-restore-transaction';
/** Loại trừ lẫn nhau giữa các tiến trình/cửa sổ/tab cùng kho (Web Locks, khóa nhả khi tiến trình chết): hai khôi phục không bao giờ chạy cùng lúc. */
export async function runRestore(steps, at = () => {}) {
  if (typeof navigator === 'undefined' || !navigator.locks) return runRestoreUnlocked(steps, at);
  return navigator.locks.request(LOCK_NAME, { ifAvailable: true }, async (lock) => {
    if (!lock) throw new RestoreError('RESTORE_BUSY', 'Đang có một khôi phục khác chạy trên kho dữ liệu này. Hãy chờ khôi phục đó xong rồi thử lại.');
    return runRestoreUnlocked(steps, at);
  });
}

/** Gọi khi khởi động, TRƯỚC khi app đọc dữ liệu. Trả { state: 'none' | 'rolled_back' | 'cleaned' | 'recovery_required' }. */
export async function recoverRestore(steps) {
  if (typeof navigator === 'undefined' || !navigator.locks) return recoverRestoreUnlocked(steps);
  // Một khôi phục khác đang chạy (cửa sổ/tab khác): KHÔNG hoàn nguyên nhật ký đang được dùng.
  return navigator.locks.request(LOCK_NAME, { ifAvailable: true }, async (lock) => (lock ? recoverRestoreUnlocked(steps) : { state: 'recovery_required', reason: 'restore-in-progress' }));
}
async function recoverRestoreUnlocked(steps) {
  let entry;
  try { entry = await readEntry(); } catch { return { state: 'recovery_required', reason: 'journal-unreadable' }; }
  if (entry === undefined) return { state: 'none' };
  if (!entry || typeof entry !== 'object') return { state: 'recovery_required', reason: 'journal-corrupt' };
  if (entry.phase === 'COMMITTED') { try { await clearEntry(); } catch { /* dọn lại lần sau */ } return { state: 'cleaned' }; }
  if ((entry.phase === 'SNAPSHOT' || entry.phase === 'COMMITTING') && entry.snapshot) {
    try { await steps.rollback(entry.snapshot); await clearEntry(); return { state: 'rolled_back' }; }
    catch (error) { return { state: 'recovery_required', reason: 'rollback-failed', message: error && error.message }; }
  }
  return { state: 'recovery_required', reason: 'journal-corrupt' };
}

export const JOURNAL_DB_NAME = DB_NAME;
