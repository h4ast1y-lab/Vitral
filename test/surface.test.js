const test = require('node:test');
const assert = require('node:assert/strict');
const { createRepinner, openOptions } = require('../src/desktop/surface');

test('repina quando o Progman muda', () => {
  let h = 1n;
  let n = 0;
  const r = createRepinner({ findProgman: () => h, repin: () => n++ });
  r.tick(); r.tick(); h = 2n; r.tick(); r.tick();
  assert.equal(n, 1);
});

test('não repina enquanto o Progman não existe', () => {
  let h = null;
  let n = 0;
  const r = createRepinner({ findProgman: () => h, repin: () => n++ });
  r.tick(); h = 5n; r.tick(); r.tick();
  assert.equal(n, 0);
});

const rect = { x: 10, y: 20, width: 300, height: 200 };

test('cartão com desfoque usa o acrílico do sistema', () => {
  const o = openOptions({ rect, blur: true }, 'acrylic');
  assert.equal(o.backgroundMaterial, 'acrylic');
  assert.equal(o.transparent, false);
  assert.equal(o.focusable, false);
  assert.deepEqual([o.x, o.y, o.width, o.height], [10, 20, 300, 200]);
});

test('sem efeitos de transparência o cartão fica transparente, sem acrílico', () => {
  const o = openOptions({ rect, blur: true }, 'tint');
  assert.equal(o.backgroundMaterial, undefined);
  assert.equal(o.transparent, true);
});

test('painel nunca desfoca', () => {
  const o = openOptions({ rect, blur: false }, 'acrylic');
  assert.equal(o.backgroundMaterial, undefined);
  assert.equal(o.transparent, true);
});

const { EventEmitter } = require('node:events');
const { keepRestored } = require('../src/desktop/surface');
test('cartão minimizado (Win+M) volta sozinho, sem pegar o foco', async () => {
  const win = new EventEmitter();
  let shown = 0;
  win.isDestroyed = () => false;
  win.showInactive = () => { shown++; };
  keepRestored(win);
  win.emit('minimize');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(shown, 1);
});
test('janela já fechada não é restaurada', async () => {
  const win = new EventEmitter();
  let shown = 0;
  win.isDestroyed = () => true;
  win.showInactive = () => { shown++; };
  keepRestored(win);
  win.emit('minimize');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(shown, 0);
});

test('depois de voltar, o cartão avisa para reempilhar', async () => {
  const win = new EventEmitter();
  const calls = [];
  win.isDestroyed = () => false;
  win.showInactive = () => calls.push('show');
  keepRestored(win, () => calls.push('restack'));
  win.emit('minimize');
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(calls, ['show', 'restack']);
});

test('ordem das camadas não mexe na lista de abertura', () => {
  const names = ['Painel', 'Relogio', 'caixa:novos'];
  assert.deepEqual(stackOrder(names), ['Painel', 'Relogio', 'caixa:novos']);
  assert.deepEqual(names, ['Painel', 'Relogio', 'caixa:novos']);
});

const { remember } = require('../src/desktop/surface');
test('cartão reaberto vai para o fim da ordem de abertura (caixas continuam acima dos widgets)', () => {
  const wins = new Map([['caixa:novos', 'velha'], ['Relogio', 'r']]);
  remember(wins, 'caixa:novos', 'nova');
  assert.deepEqual([...wins.keys()], ['Relogio', 'caixa:novos']);
  assert.equal(wins.get('caixa:novos'), 'nova');
  assert.deepEqual(stackOrder([...wins.keys()]), ['Relogio', 'caixa:novos']);
});

test('palco: transparente, pode receber o teclado, nasce escondido, sem acrílico', () => {
  const o = openOptions({ rect, blur: false, stage: true }, 'acrylic');
  assert.equal(o.transparent, true);
  assert.equal(o.focusable, true);
  assert.equal(o.show, false);
  assert.equal(o.backgroundMaterial, undefined);
  assert.equal(o.skipTaskbar, true);
});

const { stackOrder } = require('../src/desktop/surface');
test('pilha: acrílico do calendário, palco, widgets e caixas, seja qual for a ordem de abertura', () => {
  const names = ['caixa:novos', 'Relogio', 'Palco', 'Galeria', 'Calendario', 'caixa:jogos'];
  assert.deepEqual(stackOrder(names), ['Calendario', 'Palco', 'Relogio', 'Galeria', 'caixa:novos', 'caixa:jogos']);
});
