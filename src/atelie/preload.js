// Ponte da janela do Ateliê de Escrita (src/atelie/index.js).
// Os dados vêm todos de uma vez ao abrir e ficam numa cópia aqui: a página lê e grava como lia o
// localStorage no claude.ai (de forma síncrona); cada gravação segue para o processo principal.
// As cores do tema ativo também vêm ao abrir, e de novo a cada tema aplicado ("onTema").
const { contextBridge, ipcRenderer } = require('electron');

const dados = { ...(ipcRenderer.sendSync('atelie:dados') || {}) };
const tema = ipcRenderer.sendSync('atelie:tema');

contextBridge.exposeInMainWorld('atelie', {
  get: (k) => (Object.hasOwn(dados, k) ? dados[k] : null),
  set: (k, v) => { dados[k] = String(v); ipcRenderer.send('atelie:set', k, String(v)); },
  del: (k) => { delete dados[k]; ipcRenderer.send('atelie:set', k, null); },
  cmd: (nome, arg) => ipcRenderer.invoke('atelie:cmd', nome, arg),
  tema,
  onTema: (fn) => { ipcRenderer.on('atelie:tema', (_e, t) => fn(t)); },
  // A gravação em disco falhou (true) ou voltou a funcionar (false).
  onFalha: (fn) => { ipcRenderer.on('atelie:falha', (_e, f) => fn(!!f)); },
});
