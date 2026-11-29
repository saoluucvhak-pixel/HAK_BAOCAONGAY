/**
 * Nhật ký sao lưu và khôi phục: mỗi lần sao lưu hoặc khôi phục (thành công hay lỗi) ghi một dòng.
 * Lưu ở khóa riêng, NẰM NGOÀI CONFIG.STORAGE_KEYS: nhờ vậy không bị đưa vào file sao lưu và không bị
 * ghi đè khi khôi phục (khôi phục xong nhật ký vẫn còn, kèm dòng khôi phục vừa làm).
 * @module services/backup-log
 */
export const BACKUP_LOG_KEY = 'baocaongay_backup_log';
export const BACKUP_LOG_MAX = 100;

function read() {
  try {
    const list = JSON.parse(localStorage.getItem(BACKUP_LOG_KEY) || '[]');
    return Array.isArray(list) ? list.filter(isEntry) : [];
  } catch { return []; }
}

function isEntry(e) {
  return !!e && typeof e === 'object' && typeof e.at === 'string' && (e.type === 'backup' || e.type === 'restore')
    && typeof e.file === 'string' && typeof e.ok === 'boolean';
}

/** Mới nhất trước. */
export function getBackupLog() { return read().sort((a, b) => b.at.localeCompare(a.at)); }

/**
 * @param {{type:'backup'|'restore', file:string, ok:boolean, detail?:string, saved?:boolean, year?:string}} entry
 * `saved` = true khi file nằm trong thư mục sao lưu (có thể khôi phục lại từ nhật ký trên bản desktop).
 */
export function addBackupLog(entry) {
  const row = {
    at: new Date().toISOString(), type: entry.type, file: String(entry.file || ''), ok: !!entry.ok,
    detail: String(entry.detail || '').slice(0, 300), saved: !!entry.saved, year: entry.year ? String(entry.year) : '',
  };
  if (!isEntry(row)) return null;
  try {
    const list = read();
    list.push(row);
    localStorage.setItem(BACKUP_LOG_KEY, JSON.stringify(list.sort((a, b) => a.at.localeCompare(b.at)).slice(-BACKUP_LOG_MAX)));
  } catch { return null; } // đầy bộ nhớ hoặc bị chặn: nhật ký là phụ, không được làm hỏng sao lưu
  return row;
}

export function clearBackupLog() { try { localStorage.removeItem(BACKUP_LOG_KEY); } catch { /* bỏ qua */ } }
