// Ponte da janela "Navegador do Vitral": só manda comandos da lista do src/browser/index.js.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('navegador', {
  cmd: (name, arg) => ipcRenderer.invoke('navegador:cmd', name, arg),
  onState: (fn) => ipcRenderer.on('navegador:state', (_e, s) => fn(s)),
  onTheme: (fn) => ipcRenderer.on('navegador:theme', (_e, t) => fn(t)),
  onBackground: (fn) => ipcRenderer.on('navegador:background', (_e, img) => fn(img)),
});
