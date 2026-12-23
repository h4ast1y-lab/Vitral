// Janela do editor de temas (vitral://app/index.html). Fechar só esconde: o Vitral continua na
// bandeja, desenhando a área de trabalho.
const fs = require('fs');
const { BrowserWindow } = require('electron');
const { pageUrl } = require('./protocols');
const { brandWindow } = require('./identity');

function createEditor({ preload, icon, isQuitting }) {
  let win = null;
  const alive = () => !!win && !win.isDestroyed();

  function create() {
    win = new BrowserWindow({
      width: 1240,
      height: 800,
      minWidth: 1020,
      minHeight: 640,
      show: false,
      title: 'Vitral',
      backgroundColor: '#00000000',
      backgroundMaterial: 'acrylic',
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: '#00000000', symbolColor: '#e8e6f0', height: 44 },
      ...(fs.existsSync(icon) ? { icon } : {}),
      webPreferences: { preload, contextIsolation: true, sandbox: true },
    });
    brandWindow(win);
    win.loadURL(pageUrl('index.html'));
    win.once('ready-to-show', () => win.show());
    // Arrastar um arquivo para a janela não pode trocar o editor por ele.
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 3) console.log('[editor]', e.message); });
    win.on('close', (e) => {
      if (!isQuitting()) { e.preventDefault(); win.hide(); }
    });
    win.on('closed', () => { win = null; });
  }

  function show() {
    if (!alive()) return create();
    if (win.isMinimized()) win.restore(); // show() sozinho não tira a janela da barra de tarefas
    win.show();
    win.focus();
  }

  // Abre o editor numa aba: { tab, action, boxId }. Recém-criado (o Vitral abriu escondido, com o
  // Windows), o editor ainda está carregando: o pedido espera a página.
  function openTab(request) {
    show();
    const send = () => { if (alive()) win.webContents.send('open-tab', request); };
    if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send);
    else send();
  }

  return {
    create,
    show,
    openTab,
    send: (channel, payload) => { if (alive()) win.webContents.send(channel, payload); },
    isSender: (e) => alive() && e.sender === win.webContents,
    // Janela-mãe dos diálogos (só quando está à vista).
    parent: () => (alive() && win.isVisible() ? win : null),
  };
}

module.exports = { createEditor };
