const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  openConfig: () => ipcRenderer.invoke('open-config'),
  getAccountMode: () => ipcRenderer.invoke('account-mode'),
  configureAccount: (action) => ipcRenderer.invoke('configure-account', action),
  chooseForestryExportFolder: () => ipcRenderer.invoke('forestry-export-choose'),
  forestryExportFolder: () => ipcRenderer.invoke('forestry-export-folder'),
  saveForestryExport: (payload) => ipcRenderer.invoke('forestry-export-save', payload)
});
