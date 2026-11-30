const { contextBridge, ipcRenderer } = require('electron');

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
