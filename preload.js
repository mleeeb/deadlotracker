const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  state: () => ipcRenderer.invoke('state'),
  setAccount: v => ipcRenderer.invoke('setAccount', v),
  refresh: () => ipcRenderer.invoke('refresh'),
  summary: m => ipcRenderer.invoke('summary', m),
  hero: (id, m) => ipcRenderer.invoke('hero', id, m),
  profile: m => ipcRenderer.invoke('profile', m),
  match: id => ipcRenderer.invoke('match', id),
  items: m => ipcRenderer.invoke('items', m),
  itemInfo: () => ipcRenderer.invoke('itemInfo'),
  addMatches: t => ipcRenderer.invoke('addMatches', t),
  pickCache: () => ipcRenderer.invoke('pickCache'),
  openExternal: u => ipcRenderer.invoke('openExternal', u),
  onProgress: cb => ipcRenderer.on('progress', (_, t) => cb(t)),
});
