'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('sv', {
  call: async (name, ...args) => {
    const r = await ipcRenderer.invoke('api', name, args);
    if (r.error) throw new Error(r.error);
    return r.value;
  },
  on: (fn) => ipcRenderer.on('event', (_e, m) => fn(m)),
  pathOf: (file) => webUtils.getPathForFile(file),
});
