const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  NOVOS_ID, emptyState, reconcile, moveItem, createBox, renameBox, deleteBox, toggleBox, importBoxes,
} = require('../src/desktop/boxes');
const store = require('../src/desktop/boxStore');

const state = (boxes) => ({ boxes: boxes.map(([id, items]) => ({ id, name: id, collapsed: false, items })) });
const itemsOf = (s, id) => s.boxes.find((b) => b.id === id)?.items;

test('estado vazio tem Novos', () => {
  assert.deepEqual(emptyState().boxes.map((b) => b.id), ['novos']);
  assert.equal(NOVOS_ID, 'novos');
  assert.equal(emptyState().boxes[0].name, 'Novos');
});

test('itens novos vão para Novos e sumidos saem', () => {
  const s = reconcile(state([['novos', []], ['jogos', ['a', 'b']]]), ['a', 'c']);
  assert.deepEqual(itemsOf(s, 'jogos'), ['a']);
  assert.deepEqual(itemsOf(s, 'novos'), ['c']);
});

test('renomeado fica na mesma caixa e posição', () => {
  const s = reconcile(state([['novos', []], ['jogos', ['x\\z.lnk', 'x\\a.lnk', 'x\\y.lnk']]]), ['x\\z.lnk', 'x\\b.lnk', 'x\\y.lnk']);
  assert.deepEqual(itemsOf(s, 'jogos'), ['x\\z.lnk', 'x\\b.lnk', 'x\\y.lnk']);
  assert.deepEqual(itemsOf(s, 'novos'), []);
});

test('troca de pasta não conta como renomeação', () => {
  const s = reconcile(state([['novos', []], ['jogos', ['x\\a.lnk']]]), ['w\\a.lnk']);
  assert.deepEqual(itemsOf(s, 'jogos'), []);
  assert.deepEqual(itemsOf(s, 'novos'), ['w\\a.lnk']);
});

test('dois sumidos e dois novos não contam como renomeação', () => {
  const s = reconcile(state([['novos', []], ['jogos', ['x\\a.lnk', 'x\\b.lnk']]]), ['x\\c.lnk', 'x\\d.lnk']);
  assert.deepEqual(itemsOf(s, 'jogos'), []);
  assert.deepEqual(itemsOf(s, 'novos'), ['x\\c.lnk', 'x\\d.lnk']);
});

test('reconcile recria Novos e tira repetidos', () => {
  const s = reconcile(state([['jogos', ['a', 'a']], ['apps', ['a', 'b']]]), ['a', 'b']);
  assert.equal(s.boxes[0].id, 'novos');
  assert.deepEqual(itemsOf(s, 'jogos'), ['a']);
  assert.deepEqual(itemsOf(s, 'apps'), ['b']);
});

test('mover entre caixas na posição', () => {
  const s = moveItem(state([['novos', ['a']], ['jogos', ['b', 'c']]]), 'a', 'jogos', 0);
  assert.deepEqual(itemsOf(s, 'jogos'), ['a', 'b', 'c']);
  assert.deepEqual(itemsOf(s, 'novos'), []);
});

test('mover sem posição vai para o fim; caixa inexistente não muda nada', () => {
  const s0 = state([['novos', ['a']], ['jogos', ['b']]]);
  assert.deepEqual(itemsOf(moveItem(s0, 'a', 'jogos'), 'jogos'), ['b', 'a']);
  assert.deepEqual(moveItem(s0, 'a', 'nada', 0), s0);
});

test('mover dentro da mesma caixa', () => {
  const s = moveItem(state([['novos', []], ['jogos', ['a', 'b', 'c']]]), 'c', 'jogos', 0);
  assert.deepEqual(itemsOf(s, 'jogos'), ['c', 'a', 'b']);
});

test('apagar caixa manda itens para Novos', () => {
  const s = deleteBox(state([['novos', ['z']], ['jogos', ['a', 'b']]]), 'jogos');
  assert.deepEqual(s.boxes.map((b) => b.id), ['novos']);
  assert.deepEqual(itemsOf(s, 'novos'), ['z', 'a', 'b']);
});

test('Novos não pode ser apagada', () => {
  const s = emptyState();
  assert.deepEqual(deleteBox(s, 'novos'), s);
});

test('createBox gera id único', () => {
  const a = createBox(emptyState(), 'Jogos');
  const b = createBox(a.state, 'Jogos');
  assert.equal(a.id, 'jogos');
  assert.equal(b.id, 'jogos-2');
  assert.deepEqual(b.state.boxes.map((x) => x.name), ['Novos', 'Jogos', 'Jogos']);
});

test('createBox com nome acentuado ou vazio', () => {
  assert.equal(createBox(emptyState(), 'Área de Trabalho').id, 'area-de-trabalho');
  assert.equal(createBox(emptyState(), '   ').id, 'caixa');
});

test('renomear e recolher', () => {
  const s = renameBox(state([['novos', []], ['jogos', []]]), 'jogos', 'Games');
  assert.equal(s.boxes[1].name, 'Games');
  assert.equal(s.boxes[1].id, 'jogos');
  assert.equal(toggleBox(s, 'jogos').boxes[1].collapsed, true);
  assert.equal(toggleBox(toggleBox(s, 'jogos'), 'jogos').boxes[1].collapsed, false);
});

test('importBoxes cria as caixas e move só itens conhecidos', () => {
  const s = importBoxes(state([['novos', ['a', 'b', 'c']]]), [
    { name: 'Jogos', ids: ['a', 'fantasma'] },
    { name: 'Apps', ids: ['c'] },
  ]);
  assert.deepEqual(s.boxes.map((b) => b.name), ['novos', 'Jogos', 'Apps']);
  assert.deepEqual(s.boxes[1].items, ['a']);
  assert.deepEqual(s.boxes[2].items, ['c']);
  assert.deepEqual(itemsOf(s, 'novos'), ['b']);
});

test('importBoxes reaproveita caixa com o mesmo nome', () => {
  const first = createBox(state([['novos', ['a', 'b']]]), 'Jogos').state;
  const s = importBoxes(first, [{ name: 'jogos', ids: ['b'] }]);
  assert.equal(s.boxes.length, 2);
  assert.deepEqual(s.boxes[1].items, ['b']);
});

test('funções não mudam o estado recebido', () => {
  const s0 = state([['novos', ['a']], ['jogos', ['b']]]);
  const copy = JSON.parse(JSON.stringify(s0));
  moveItem(s0, 'a', 'jogos', 0);
  deleteBox(s0, 'jogos');
  reconcile(s0, ['c']);
  assert.deepEqual(s0, copy);
});

// ---------- boxStore ----------
const tmpFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vitral-caixas-')), 'caixas.json');

test('load sem arquivo ou corrompido dá o estado vazio', () => {
  const f = tmpFile();
  assert.deepEqual(store.load(f), emptyState());
  fs.writeFileSync(f, '{ isto não é json');
  assert.deepEqual(store.load(f), emptyState());
  fs.writeFileSync(f, JSON.stringify({ boxes: 'errado' }));
  assert.deepEqual(store.load(f), emptyState());
});

test('save e load ida e volta, sem sobrar temporário', () => {
  const f = tmpFile();
  const s = createBox(emptyState(), 'Jogos').state;
  store.save(f, s);
  assert.deepEqual(store.load(f), s);
  assert.deepEqual(fs.readdirSync(path.dirname(f)), ['caixas.json']);
});

test('load sem Novos acrescenta Novos', () => {
  const f = tmpFile();
  fs.writeFileSync(f, JSON.stringify({ boxes: [{ id: 'jogos', name: 'Jogos', collapsed: false, items: ['a'] }] }));
  assert.deepEqual(store.load(f).boxes.map((b) => b.id), ['novos', 'jogos']);
});

test('ordem da caixa: guarda só o que não é manual e ignora valor estranho', () => {
  const { setSort } = require('../src/desktop/boxes');
  const s = state([['novos', []], ['jogos', ['a', 'b']]]);
  const n = setSort(s, 'jogos', 'nome');
  assert.equal(n.boxes[1].sort, 'nome');
  assert.deepEqual(n.boxes[1].items, ['a', 'b']);
  assert.equal(s.boxes[1].sort, undefined);
  assert.equal(setSort(n, 'jogos', 'nome'), n);
  assert.equal(setSort(n, 'jogos', 'cor'), n);
  assert.equal(setSort(n, 'nada', 'data'), n);
  assert.equal('sort' in setSort(n, 'jogos', 'manual').boxes[1], false);
});

test('recolher e abrir todas', () => {
  const { setAllCollapsed } = require('../src/desktop/boxes');
  const s = state([['novos', []], ['jogos', ['a']]]);
  const r = setAllCollapsed(s, true);
  assert.deepEqual(r.boxes.map((b) => b.collapsed), [true, true]);
  assert.equal(setAllCollapsed(r, true), r);
  assert.deepEqual(setAllCollapsed(r, false).boxes.map((b) => b.collapsed), [false, false]);
});

test('arquivo guarda a ordem válida e descarta a inválida', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caixas-'));
  const f = path.join(dir, 'boxes.json');
  fs.writeFileSync(f, JSON.stringify({ boxes: [
    { id: 'novos', name: 'Novos', items: [], sort: 'data' },
    { id: 'jogos', name: 'Jogos', items: ['a'], sort: 'cor' },
  ] }));
  const s = store.load(f);
  assert.equal(s.boxes[0].sort, 'data');
  assert.equal('sort' in s.boxes[1], false);
});
