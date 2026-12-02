/**
 * Thẻ "Thư mục sao lưu" + "Nhật ký sao lưu và khôi phục" ở Cấu hình.
 * Bản desktop: chọn thư mục, sao lưu lưu thẳng vào đó, bấm "Khôi phục" ở dòng nhật ký để đọc lại đúng file.
 * Bản web: trình duyệt không cho đọc file theo đường dẫn nên chỉ ghi nhật ký; muốn khôi phục phải chọn lại file.
 * @module components/backup-log
 */
import { $, esc } from '../utils/dom-utils.js';
import { getBackupLog, clearBackupLog } from '../services/backup-log.js';
import { restoreData } from '../services/backup-restore.js';

const api = () => (typeof window !== 'undefined' ? window.api : null);
export const hasBackupFolder = () => typeof api()?.saveBackupFile === 'function';

function stamp(iso) {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return Number.isNaN(d.getTime()) ? iso : p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

export async function renderBackupLog() {
  const box = $('#backupLogList');
  if (!box) return;
  const desktop = hasBackupFolder();
  const rows = getBackupLog();
  if (!rows.length) { box.innerHTML = '<p class="loanSourceNote">Chưa có lần sao lưu hay khôi phục nào.</p>'; return; }
  box.innerHTML = '<div class="tableWrap"><table><caption class="sr-only">Nhật ký sao lưu và khôi phục</caption><thead><tr><th>Thời điểm</th><th>Việc</th><th>File</th><th>Kết quả</th><th>Thao tác</th></tr></thead><tbody>' +
    rows.map((r, i) => '<tr><td>' + esc(stamp(r.at)) + '</td><td>' + (r.type === 'backup' ? 'Sao lưu' : 'Khôi phục') + '</td><td>' + esc(r.file || '(không tạo được file)') +
      (r.year ? ' (năm ' + esc(r.year) + ')' : '') + '</td><td>' + (r.ok ? 'Thành công' : 'Lỗi') + (r.detail ? ': ' + esc(r.detail) : '') + '</td><td>' +
      (desktop && r.type === 'backup' && r.ok && r.saved
        ? '<button class="btn small" type="button" data-log-restore="' + i + '">Khôi phục</button>' : '') + '</td></tr>').join('') +
    '</tbody></table></div>';
  box.querySelectorAll('[data-log-restore]').forEach((btn) => {
    let armed = false;
    btn.addEventListener('click', async () => {
      const row = rows[Number(btn.dataset.logRestore)];
      if (!armed) { armed = true; btn.textContent = 'Bấm lần nữa để khôi phục'; const s = $('#backupRestoreStatus'); if (s) s.textContent = 'Khôi phục sẽ ghi đè dữ liệu hiện tại. Bấm lần nữa trong 5 giây để xác nhận.'; setTimeout(() => { armed = false; btn.textContent = 'Khôi phục'; }, 5000); return; }
      armed = false; btn.disabled = true;
      await restoreFromLog(row.file);
      btn.disabled = false; btn.textContent = 'Khôi phục';
    });
  });
}

/** Đọc lại file đã lưu trong thư mục sao lưu rồi khôi phục như khi chọn file bằng tay. */
export async function restoreFromLog(name) {
  const status = $('#backupRestoreStatus');
  if (status) status.textContent = 'Đang đọc file từ thư mục sao lưu...';
  let result;
  try { result = await api().readBackupFile(name); } catch (error) { result = { ok: false, error: error.message }; }
  if (!result?.ok) {
    if (status) status.textContent = 'Không khôi phục được từ nhật ký: ' + (result?.error || 'lỗi không rõ') +
      (result?.code === 'missing' || result?.code === 'no-folder' ? ' Hãy chọn đúng thư mục sao lưu hoặc dùng nút "Khôi phục dữ liệu" để chọn file.' : '');
    return false;
  }
  return restoreData(new File([result.text], name, { type: 'application/json' }));
}

async function showFolder() {
  const out = $('#backupFolderPath');
  if (!out) return;
  const folder = await api().backupFolder();
  out.textContent = folder || 'Chưa chọn — file sao lưu sẽ tải về thư mục Tải xuống của máy.';
}

export function initBackupLog() {
  const desktop = hasBackupFolder();
  document.querySelectorAll('[data-desktop-only="backup"]').forEach((el) => { el.hidden = !desktop; });
  const web = $('#backupLogWebNote');
  if (web) web.hidden = desktop;
  if (desktop) {
    showFolder();
    $('#btnChooseBackupFolder')?.addEventListener('click', async () => {
      const result = await api().chooseBackupFolder();
      const status = $('#backupRestoreStatus');
      if (result && !result.ok && status) status.textContent = result.error;
      await showFolder();
    });
    // Di chuyển khóa nguồn gốc sao lưu sang máy khác (tệp mã hóa bằng mật khẩu); nhập chỉ khi máy này chưa có khóa.
    for (const [id, method, done] of [['#btnExportBackupKey', 'exportBackupKey', 'Đã lưu tệp khóa sao lưu (mã hóa bằng mật khẩu).'], ['#btnImportBackupKey', 'importBackupKey', 'Đã nhập khóa sao lưu.']]) {
      $(id)?.addEventListener('click', async () => {
        const status = $('#backupRestoreStatus');
        try {
          const result = await api()[method]();
          if (status && result && !result.canceled) status.textContent = result.ok ? done : (result.error || 'Không thực hiện được.');
        } catch (error) { if (status) status.textContent = 'Không thực hiện được: ' + error.message; }
      });
    }
  }
  $('#btnClearBackupLog')?.addEventListener('click', () => {
    const btn = $('#btnClearBackupLog');
    if (btn.dataset.armed !== '1') {
      btn.dataset.armed = '1'; btn.textContent = 'Bấm lần nữa để xóa nhật ký';
      setTimeout(() => { btn.dataset.armed = ''; btn.textContent = 'Xóa nhật ký'; }, 5000);
      return;
    }
    btn.dataset.armed = ''; btn.textContent = 'Xóa nhật ký';
    clearBackupLog(); renderBackupLog();
  });
  document.addEventListener('backup-log:changed', renderBackupLog);
  renderBackupLog();
}
