const { contextBridge, ipcRenderer, webFrame } = require('electron');

// Vai trò chỉ xem (hoặc phiên không xác định): main process gửi mã khóa ghi dữ liệu, chạy ở trang TRƯỚC mọi script của app.
// Hỏi đồng bộ để khóa có hiệu lực trước khi app mở IndexedDB/localStorage. Không trả lời được → không có mã khóa (xem HAK_PROGRESS).
try {
  const session = ipcRenderer.sendSync('hak-session-role');
  if (session && session.readOnly === true && typeof session.guard === 'string' && session.guard) webFrame.executeJavaScript(session.guard);
} catch { /* main không trả lời: không có phiên hợp lệ để áp dụng */ }

contextBridge.exposeInMainWorld('api', {
  openConfig: () => ipcRenderer.invoke('open-config'),
  switchCompany: () => ipcRenderer.invoke('switch-company'),
  getAccountMode: () => ipcRenderer.invoke('account-mode'),
  configureAccount: (action) => ipcRenderer.invoke('configure-account', action),
  chooseForestryExportFolder: () => ipcRenderer.invoke('forestry-export-choose'),
  forestryExportFolder: () => ipcRenderer.invoke('forestry-export-folder'),
  saveForestryExport: (payload) => ipcRenderer.invoke('forestry-export-save', payload),
  chooseBackupFolder: () => ipcRenderer.invoke('backup-folder-choose'),
  backupFolder: () => ipcRenderer.invoke('backup-folder-get'),
  saveBackupFile: (payload) => ipcRenderer.invoke('backup-folder-save', payload),
  readBackupFile: (name) => ipcRenderer.invoke('backup-folder-read', name)
});
