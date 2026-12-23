// A gravação do Ateliê (src/atelie/index.js), com um Electron de mentira: os dados vão para uma pasta temporária.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const { EventEmitter } = require('events');

test('ateliê: se o disco recusa, avisa a página e tenta de novo até gravar', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(console, 'error', () => {});
  const enviados = [];
  const canais = {};
  let win;
  class Janela extends EventEmitter {
    constructor() {
      super();
      this.webContents = Object.assign(new EventEmitter(), { send: (...a) => enviados.push(a), setWindowOpenHandler() {}, session: { setSpellCheckerLanguages() {} } });
      win = this;
    }
    isDestroyed() { return false; }
    setMenu() {} loadURL() {}
  }
  const electron = {
    BrowserWindow: Janela, dialog: {}, Menu: {}, app: {}, protocol: {}, net: {},
    ipcMain: { handle() {}, on: (c, fn) => { canais[c] = fn; } },
    screen: { getCursorScreenPoint: () => ({ x: 0, y: 0 }), getDisplayNearestPoint: () => ({ workArea: { width: 1920, height: 1040 } }) },
  };
  const load = Module._load;
  Module._load = function (id, ...r) {
    if (id === 'electron') return electron;
    if (/app\/identity$/.test(id)) return { brandWindow() {} };
    return load.call(this, id, ...r);
  };
  let createAtelie;
  try { ({ createAtelie } = require('../src/atelie')); } finally { Module._load = load; }

  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'vitral-atelie-'));
  const dataDir = path.join(raiz, 'dados');
  fs.writeFileSync(dataDir, 'um arquivo no lugar da pasta'); // gravar ali dentro dá erro
  createAtelie({ preload: '', dataDir, openUrl() {}, getTheme: () => ({ widgets: {} }) }).open();
  canais['atelie:set']({ sender: win.webContents }, 'atelie:doc:a', '"texto"');
  t.mock.timers.tick(400);
  assert.deepEqual(enviados, [['atelie:falha', true]]);
  t.mock.timers.tick(5000);
  assert.equal(enviados.length, 1, 'continua falhando: não repete o aviso');

  fs.unlinkSync(dataDir);
  fs.mkdirSync(dataDir);
  t.mock.timers.tick(5000);
  assert.deepEqual(enviados.at(-1), ['atelie:falha', false]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dataDir, 'atelie.json'), 'utf8'))['atelie:doc:a'], '"texto"');
  fs.rmSync(raiz, { recursive: true, force: true });
});
