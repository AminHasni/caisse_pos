'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronDesktop', {
  isElectron: true,
  platform: process.platform,
  toggleFullscreen: () => ipcRenderer.invoke('desktop:toggle-fullscreen'),
  getAppInfo: () => ipcRenderer.invoke('desktop:get-info'),
  getTerminalBinding: () => ipcRenderer.invoke('desktop:get-terminal-binding'),
  dispatchEscPos: (payload) => ipcRenderer.invoke('desktop:dispatch-escpos', payload),
  apiLogin: (credentials) => ipcRenderer.invoke('api:login', credentials),
  apiRestoreSession: () => ipcRenderer.invoke('api:restore-session'),
  apiBootstrap: (credentials, setupToken) => ipcRenderer.invoke('api:bootstrap', credentials, setupToken),
  apiRequest: (path, options) => ipcRenderer.invoke('api:request', path, options),
  apiLogout: () => ipcRenderer.invoke('api:logout'),
});
