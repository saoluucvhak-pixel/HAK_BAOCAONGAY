const { contextBridge, ipcRenderer, webFrame, webUtils } = require('electron');

// Vai trò chỉ xem (hoặc phiên không xác định): main process gửi mã khóa ghi dữ liệu, chạy ở trang TRƯỚC mọi script của app.
// Hỏi đồng bộ để khóa có hiệu lực trước khi app mở IndexedDB/localStorage. Không trả lời được → không có mã khóa (xem HAK_PROGRESS).
try {
  const session = ipcRenderer.sendSync('hak-session-role');
  if (session && session.readOnly === true && typeof session.guard === 'string' && session.guard) webFrame.executeJavaScript(session.guard);
  if (session && typeof session.taskGuard === 'string' && session.taskGuard) webFrame.executeJavaScript(session.taskGuard);
} catch { /* main không trả lời: không có phiên hợp lệ để áp dụng */ }

/**
 * Cổng khôi phục bằng chọn file (V3.3 §10): app web đọc file người dùng chọn ngay trong trình duyệt nên main không đứng giữa được.
 * Bộ nghe ở pha CAPTURE của document chạy TRƯỚC bộ nghe của app: giữ sự kiện `change`, lấy đường dẫn thật của file, nhờ main xác minh
 * (sản phẩm/MST/databaseId/toàn vẹn/manifest + quyền khôi phục); hợp lệ mới phát lại đúng sự kiện đó cho app. Lỗi/không trả lời → không khôi phục.
 * Hàm nhận phụ thuộc qua tham số để kiểm thử bằng Chromium thật với Electron giả.
 */
function installRestoreGate(doc, deps) {
  const passed = new WeakSet();
  let latest = null; // file của lần kiểm tra mới nhất: kết quả của lần cũ không được phát lại cho file khác
  const say = (text) => { const el = doc.getElementById('backupRestoreStatus'); if (el) el.textContent = text; };
  doc.addEventListener('change', (event) => {
    const input = event.target;
    if (!input || input.tagName !== 'INPUT' || input.type !== 'file' || input.id !== 'btnRestoreDataInput') return;
    if (passed.has(input)) { passed.delete(input); return; } // lần phát lại sau khi main đã xác minh
    event.stopImmediatePropagation();
    const file = input.files && input.files[0];
    if (!file) return;
    latest = file;
    say('Đang kiểm tra file sao lưu...');
    let filePath = '';
    try { filePath = deps.getPath(file); } catch { filePath = ''; }
    Promise.resolve().then(() => deps.verify(filePath)).then((verdict) => {
      if (latest !== file || !input.files || input.files[0] !== file) return; // đã chọn file khác: lần kiểm tra mới nhất tự xử lý
      if (verdict && verdict.ok === true) {
        passed.add(input);
        input.dispatchEvent(new Event('change', { bubbles: true }));
        return;
      }
      input.value = '';
      say('Không khôi phục được: ' + ((verdict && verdict.error) || 'không xác minh được file sao lưu.'));
    }, () => {
      if (latest !== file) return;
      input.value = '';
      say('Không khôi phục được: không xác minh được file sao lưu.');
    });
  }, true);
}
installRestoreGate(document, {
  getPath: (file) => webUtils.getPathForFile(file),
  verify: (filePath) => ipcRenderer.invoke('hak-verify-restore-file', filePath),
});

// Theo dõi "form chưa lưu" (V3.3 §12, TC-17): gõ (phím thật) vào ô nằm trong form/hộp thoại thì chưa lưu cho đến khi submit/reset/đóng hộp thoại.
// Ô lọc/tìm kiếm ngoài form/dialog không tính; sự kiện giả lập (isTrusted=false) bị bỏ qua. Preload chạy sandbox nên không require được tệp khác.
function installFormDirtyTracker(doc, report) {
  const dirty = new Set();
  let last = false;
  // Chỉ khung còn mở mới giữ trạng thái "chưa lưu": khung đã đóng (hoặc rời DOM) mà chưa có thay đổi thuộc tính để dọn thì không được chặn việc đóng ứng dụng.
  const publish = () => { for (const box of [...dirty]) if (!isOpen(box)) dirty.delete(box); const now = dirty.size > 0; if (now !== last) { last = now; try { report(now, [...dirty].map((box) => box.tagName + '#' + box.id + '.' + box.className + (box.isConnected === false ? ' (rời DOM)' : '')).join(',').slice(0, 300)); } catch { /* main không trả lời: bỏ qua */ } } };
  // Khung nhập: <dialog> hoặc lớp phủ hộp thoại của ứng dụng (form cài đặt nội tuyến không tính: không có thao tác "lưu" riêng) (div role="dialog" / .modalOverlay, mở khi có class "active").
  const holder = (node) => (node && node.closest ? node.closest('dialog, [role="dialog"], .modalOverlay') : null);
  const isOpen = (box) => box.isConnected !== false && (box.tagName === 'DIALOG' ? box.open === true : !(box.classList && box.classList.contains('modalOverlay')) || box.classList.contains('active'));
  const prune = () => { if (!dirty.size) return; for (const box of [...dirty]) if (!isOpen(box)) dirty.delete(box); publish(); };
  doc.addEventListener('input', (event) => {
    if (!event.isTrusted) return;
    const box = holder(event.target);
    if (box) { dirty.add(box); publish(); }
  }, true);
  const clear = (event) => { const box = holder(event.target) || event.target; if (dirty.delete(box)) publish(); };
  doc.addEventListener('submit', clear, true);
  doc.addEventListener('reset', clear, true);
  doc.addEventListener('close', clear, true);
  // Hộp thoại đóng bằng cách đổi class/thuộc tính (nút Lưu/Huỷ của ứng dụng): kiểm lại khung còn mở không.
  // Preload chạy trước khi trang có phần tử gốc: nếu chưa có thì gắn bộ quan sát khi tài liệu đã nạp (không thì khung đóng bằng class không bao giờ được dọn).
  if (typeof MutationObserver === 'function') {
    const arm = () => { if (doc.documentElement) new MutationObserver(prune).observe(doc.documentElement, { attributes: true, attributeFilter: ['class', 'open'], childList: true, subtree: true }); };
    if (doc.documentElement) arm(); else doc.addEventListener('DOMContentLoaded', arm, { once: true });
  }
  // Dự phòng không phụ thuộc bộ quan sát: sau mỗi cú nhấp/phím, kiểm lại khung còn mở không (nút Lưu/Hủy/Esc đóng khung bằng class).
  for (const type of ['click', 'keydown', 'keyup']) doc.addEventListener(type, () => { if (dirty.size) setTimeout(prune, 0); }, true);
  // Tải lại/điều hướng trang: biểu mẫu cũ không còn, trạng thái "chưa lưu" cũng hết.
  if (doc.defaultView && doc.defaultView.addEventListener) doc.defaultView.addEventListener('pagehide', () => { dirty.clear(); publish(); });
  return { isDirty: () => dirty.size > 0 };
}

// Form chưa lưu: báo cho main (đổi công ty phải hỏi trước khi bỏ). Chỉ gửi khi trạng thái đổi.
installFormDirtyTracker(document, (dirty, boxes) => ipcRenderer.send('hak-form-dirty', dirty === true, String(boxes || '')));

// Main yêu cầu hủy các tác vụ ĐỌC của trang khi đóng/đổi công ty (hoặc nối lại khi người dùng ở lại).
ipcRenderer.on('hak-task-abort', () => { webFrame.executeJavaScript('window.__hakAbortReads && window.__hakAbortReads()').catch(() => {}); });
ipcRenderer.on('hak-task-resume', () => { webFrame.executeJavaScript('window.__hakResumeReads && window.__hakResumeReads()').catch(() => {}); });
let taskSequence = 0;
contextBridge.exposeInMainWorld('hakTask', {
  begin: (name) => { const id = ++taskSequence; ipcRenderer.send('hak-task-begin', id, String(name).slice(0, 30)); return id; },
  overdue: (id) => { if (Number.isInteger(id)) ipcRenderer.send('hak-task-overdue', id); },
  end: (id) => { if (Number.isInteger(id)) ipcRenderer.send('hak-task-end', id); }
});
contextBridge.exposeInMainWorld('api', {
  openConfig: () => ipcRenderer.invoke('open-config'),
  switchCompany: () => ipcRenderer.invoke('switch-company'),
  getAccountMode: () => ipcRenderer.invoke('account-mode'),
  configureAccount: (action) => ipcRenderer.invoke('configure-account', action),
  chooseForestryExportFolder: () => ipcRenderer.invoke('forestry-export-choose'),
  forestryExportFolder: () => ipcRenderer.invoke('forestry-export-folder'),
  saveForestryExport: (payload) => ipcRenderer.invoke('forestry-export-save', payload),
  chooseBackupFolder: () => ipcRenderer.invoke('backup-folder-choose'),
  exportBackupKey: () => ipcRenderer.invoke('backup-key-export'),
  importBackupKey: () => ipcRenderer.invoke('backup-key-import'),
  backupFolder: () => ipcRenderer.invoke('backup-folder-get'),
  saveBackupFile: (payload) => ipcRenderer.invoke('backup-folder-save', payload),
  readBackupFile: (name) => ipcRenderer.invoke('backup-folder-read', name)
});
