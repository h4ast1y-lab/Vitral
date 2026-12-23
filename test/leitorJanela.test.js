// Os comandos da janela do Leitor (src/leitor/index.js), com um Electron de mentira: os dados vão para
// uma pasta temporária.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const { EventEmitter } = require('events');

const handlers = {};
class Janela extends EventEmitter {
  constructor() {
    super();
    this.enviados = [];
    this.webContents = Object.assign(new EventEmitter(), { send: (...m) => { this.enviados.push(m); }, setWindowOpenHandler() {}, session: {} });
    this.fechada = false;
    Janela.ultima = this;
  }
  // Como no Electron: quem ouve "close" pode impedir; senão a janela fecha e avisa com "closed".
  close() {
    let impedido = false;
    this.emit('close', { preventDefault: () => { impedido = true; } });
    if (!impedido && !this.fechada) { this.fechada = true; this.emit('closed'); }
  }
  isDestroyed() { return this.fechada; }
  isMaximized() { return false; }
  isMinimized() { return false; }
  isFullScreen() { return false; }
  loadURL() {} maximize() {} show() {} focus() {}
}
const electron = {
  BrowserWindow: Janela,
  ipcMain: { handle: (c, fn) => { handlers[c] = fn; }, on() {} },
  dialog: {}, shell: {}, Menu: {}, app: { getPath: () => os.tmpdir() }, protocol: {}, net: {},
  screen: { getCursorScreenPoint: () => ({ x: 0, y: 0 }), getDisplayNearestPoint: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }) },
};

function abrir(leitorJson, extras = {}) {
  const load = Module._load;
  Module._load = function (id, ...r) {
    if (id === 'electron') return electron;
    if (/app\/identity$/.test(id)) return { brandWindow() {} };
    return load.call(this, id, ...r);
  };
  try {
    const { createLeitor } = require('../src/leitor');
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vitral-leitor-'));
    fs.writeFileSync(path.join(dataDir, 'leitor.json'), JSON.stringify(leitorJson));
    const leitor = createLeitor({ preload: '', dataDir, getTheme: () => extras.tema ?? { widgets: {} }, openUrl() {} });
    leitor.open();
    const cmd = (nome, arg) => handlers['leitor:cmd']({ sender: Janela.ultima.webContents }, nome, arg);
    return { cmd, dataDir, leitor, gravado: () => JSON.parse(fs.readFileSync(path.join(dataDir, 'leitor.json'), 'utf8')) };
  } finally {
    Module._load = load;
  }
}

const fp = (n) => String(n).padStart(32, '0');
const pdf = (n, aberto) => ({ fp: fp(n), arquivo: path.join(os.tmpdir(), `livro-${n}.pdf`), nome: `Livro ${n}`, paginas: 100, aberto, adicionado: 1 });

test('ler um PDF não tira da Estante um livro antigo com ficha nem apaga a ficha', async () => {
  const recentes = Array.from({ length: 46 }, (_, i) => pdf(i + 1, 1e12 - i * 1000));
  const antigo = fp(46);
  const { cmd, gravado } = abrir({ recentes, fichas: { [antigo]: { status: 'pausado', notas: 'parei no capítulo 3' } } });
  assert.ok((await cmd('estante')).livros.some((l) => l.fp === antigo), 'está na Estante ao abrir');
  await cmd('recente', { fp: fp(1), arquivo: recentes[0].arquivo, pagina: 5, progresso: 0.05 });
  assert.ok((await cmd('estante')).livros.some((l) => l.fp === antigo), 'continua na Estante');
  assert.equal(gravado().fichas[antigo].notas, 'parei no capítulo 3');
  // Pôr um PDF novo na Estante também não.
  await cmd('arrastado', path.join(os.tmpdir(), 'livro-99.pdf'));
  await cmd('adicionar', { livros: [{ ...pdf(99, 0) }] });
  assert.equal(gravado().fichas[antigo].notas, 'parei no capítulo 3');
});

test('o livro do cronômetro continua na Estante ao abrir, mesmo além do limite de soltos', async () => {
  const recentes = Array.from({ length: 46 }, (_, i) => pdf(i + 1, 1e12 - i * 1000));
  const { cmd } = abrir({ recentes, cronometro: { livro: fp(46), inicio: Date.now() - 60000, acumulado: 0, desde: Date.now() - 60000, de: 1 } });
  const e = await cmd('estante');
  assert.ok(e.livros.some((l) => l.fp === fp(46)));
  assert.equal(e.cronometro.nome, 'Livro 46');
});

test('a Estante diz quais PDFs sumiram do lugar', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vitral-pdf-'));
  const aqui = path.join(dir, 'aqui.pdf');
  fs.writeFileSync(aqui, '%PDF-');
  const { cmd } = abrir({ recentes: [{ ...pdf(1, 5), arquivo: aqui }, { ...pdf(2, 4), arquivo: path.join(dir, 'sumiu.pdf') }] });
  const existe = Object.fromEntries((await cmd('estante')).livros.map((l) => [l.fp, l.existe]));
  assert.deepEqual(existe, { [fp(1)]: true, [fp(2)]: false });
  assert.equal(String(await cmd('ler', aqui)), '%PDF-');
  await assert.rejects(async () => cmd('ler', path.join(dir, 'outro.pdf')), /não autorizado/);
});

// ---------- fechar sem perder anotações ----------
const pediuFechar = (w) => w.enviados.filter(([c]) => c === 'leitor:fechar').length;

test('fechar: a página que não responde não prende a janela', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { leitor } = abrir({});
  const w = Janela.ultima;
  w.close();
  assert.equal(pediuFechar(w), 1, 'pede à página para gravar');
  t.mock.timers.tick(2400);
  assert.equal(w.fechada, false);
  t.mock.timers.tick(200);
  assert.equal(w.fechada, true);
  assert.equal(leitor.isOpen(), false);
});

test('fechar: enquanto a pessoa decide o que fazer com o que não foi gravado, a janela espera', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { cmd, leitor } = abrir({});
  const w = Janela.ultima;
  let responder;
  const pedidos = [];
  electron.dialog.showMessageBox = (janela, op) => { pedidos.push([janela, op]); return new Promise((r) => { responder = r; }); };
  const saiu = leitor.close();
  const resposta = cmd('naoSalvou', { nome: 'Azul', motivo: 'disco cheio' });
  assert.equal(pedidos[0][0], w);
  assert.match(pedidos[0][1].message, /Azul/);
  assert.match(pedidos[0][1].detail, /disco cheio/);
  w.close(); // o X do Windows de novo, com a pergunta aberta
  t.mock.timers.tick(60000);
  assert.equal(w.fechada, false, 'não fecha com a pergunta aberta');
  // Esc na pergunta é o mesmo que voltar.
  responder({ response: pedidos[0][1].cancelId });
  assert.equal(await resposta, 'voltar');
  await cmd('janela', 'ficou');
  t.mock.timers.tick(60000);
  assert.equal(w.fechada, false, 'voltou: a janela fica');
  assert.equal(await saiu, false, 'quem ia sair do Vitral fica sabendo que o Leitor não fechou');

  // Os outros dois botões.
  for (const [nome, vale] of [['Tentar de novo', 'tentar'], ['Fechar sem salvar', 'perder']]) {
    const r = cmd('naoSalvou', { nome: 'Azul' });
    const { buttons } = pedidos.at(-1)[1];
    assert.ok(buttons.includes(nome), nome);
    responder({ response: buttons.indexOf(nome) });
    assert.equal(await r, vale);
  }
  const fim = leitor.close();
  await cmd('janela', 'fechada').catch(() => {});
  assert.equal(await fim, true);
  assert.equal(w.fechada, true);
});

test('fechar: gravação demorada renova o prazo, em vez de a janela fechar no meio', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { cmd } = abrir({});
  const w = Janela.ultima;
  w.close();
  for (let k = 0; k < 4; k++) {
    t.mock.timers.tick(2000);
    await cmd('salvar', { fp: fp(1), dados: { grifos: [], k } });
  }
  assert.equal(w.fechada, false);
  t.mock.timers.tick(2600);
  assert.equal(w.fechada, true, 'e, se a página parar de responder, fecha');
});

test('fechar: PDF pedido enquanto fechava abre na mesma janela se a pessoa ficou', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { cmd, leitor } = abrir({});
  const w = Janela.ultima;
  await cmd('pronto');
  w.close();
  const outro = path.join(os.tmpdir(), 'outro.pdf');
  leitor.open(outro);
  assert.ok(!w.enviados.some(([c]) => c === 'leitor:abrir'), 'fechando: espera');
  await cmd('janela', 'ficou');
  assert.deepEqual(w.enviados.filter(([c]) => c === 'leitor:abrir'), [['leitor:abrir', outro]]);
  w.close();
  await cmd('janela', 'fechada').catch(() => {});
  assert.equal(Janela.ultima, w, 'fechou de verdade depois: não abre outra janela sozinho');
  // Já o pedido feito enquanto a janela fecha mesmo abre uma nova.
  leitor.open();
  const nova = Janela.ultima;
  nova.close();
  leitor.open(outro);
  await cmd('janela', 'fechada').catch(() => {});
  assert.notEqual(Janela.ultima, nova);
  assert.equal(leitor.isOpen(), true);
});
