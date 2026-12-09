'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('fourwritingDesktop', Object.freeze({
  isElectron: true,
  getRuntimeInfo: () => ipcRenderer.invoke('desktop:runtime-info'),
  pickCloudFolder: () => ipcRenderer.invoke('desktop:pick-cloud-folder'),
  checkTinyTex: () => ipcRenderer.invoke('desktop:check-tinytex'),
  installTinyTex: () => ipcRenderer.invoke('desktop:install-tinytex'),
  openExternalSafe: (url) => ipcRenderer.invoke('desktop:open-external', String(url || '')),
}));
