// ============================================================
// Agent Orchestrator — Little Bus Preload
// Progress comes in; the page can only ask to open the main window or to go
// away. It has no way to name a session, read output, or start anything.
// ============================================================
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('littleBus', {
  current: () => ipcRenderer.invoke('little-bus:current'),
  onProgress: (listener) => {
    ipcRenderer.on('little-bus:progress', (_event, progress) => listener(progress));
  },
  open: () => { ipcRenderer.invoke('little-bus:open').catch(() => {}); },
  dismiss: () => { ipcRenderer.invoke('little-bus:dismiss').catch(() => {}); },
});
