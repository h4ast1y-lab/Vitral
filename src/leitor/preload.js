// Ponte da janela do Leitor de PDF: só manda comandos da lista do src/leitor/index.js.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const CANAIS = ['leitor:tema', 'leitor:abrir', 'leitor:fechar', 'leitor:janela'];

contextBridge.exposeInMainWorld('leitor', {
  cmd: (name, arg) => ipcRenderer.invoke('leitor:cmd', name, arg),
  on: (canal, fn) => {
    if (CANAIS.includes(`leitor:${canal}`)) ipcRenderer.on(`leitor:${canal}`, (_e, dado) => fn(dado));
  },
  // Caminho de um arquivo arrastado para a janela.
  caminhoDe: (file) => {
    try { return webUtils.getPathForFile(file) || null; } catch { return null; }
  },
});
