import test from 'node:test';
import assert from 'node:assert/strict';
import { sortIds, matches, fold, dropIndex } from '../ui/desktop/lib/caixas.mjs';

const items = {
  b: { name: 'Bloco de notas', kind: 'shortcut', mtime: 30 },
  a: { name: 'Área de projetos', kind: 'folder', mtime: 10 },
  z: { name: 'zeta.txt', kind: 'file', mtime: 50 },
  p: { name: 'apresentação.pdf', kind: 'file', mtime: 20 },
  l: { name: 'Lixeira', kind: 'recycle', mtime: 0 },
  c: { name: 'Café 10', kind: 'shortcut', mtime: 40 },
  c2: { name: 'Café 9', kind: 'shortcut', mtime: 40 },
};
const ids = ['l', 'b', 'a', 'z', 'p', 'c', 'c2'];

test('manual mantém a ordem e não muda a lista original', () => {
  const out = sortIds(ids, items, 'manual');
  assert.deepEqual(out, ids);
  assert.notEqual(out, ids);
  assert.deepEqual(sortIds(ids, items), ids);
  assert.deepEqual(sortIds(ids, items, 'inventada'), ids);
});

test('nome ignora acento e caixa, números em ordem natural, Lixeira no fim', () => {
  assert.deepEqual(sortIds(ids, items, 'nome'), ['p', 'a', 'b', 'c2', 'c', 'z', 'l']);
});

test('tipo: pastas, atalhos, arquivos por extensão', () => {
  assert.deepEqual(sortIds(ids, items, 'tipo'), ['a', 'b', 'c2', 'c', 'p', 'z', 'l']);
});

test('data: mais novo primeiro, empate pelo nome', () => {
  assert.deepEqual(sortIds(ids, items, 'data'), ['z', 'c2', 'c', 'b', 'p', 'a', 'l']);
});

test('busca sem acento, várias palavras em qualquer ordem', () => {
  assert.equal(fold('  ÁRea '), 'area');
  assert.ok(matches(items.c, 'cafe'));
  assert.ok(matches(items.a, 'projetos area'));
  assert.ok(!matches(items.a, 'projetos notas'));
  assert.ok(matches(items.b, ''));
  assert.ok(matches(items.b, '   '));
});

test('soltar um ícone: a posição na tela vira a posição na lista, mesmo com itens que não aparecem', () => {
  const all = ['a', 'fantasma', 'b', 'c'];
  const shown = ['a', 'b', 'c'];
  assert.equal(dropIndex(all, shown, 'x', 1), 2, 'antes de "b"');
  assert.equal(dropIndex(all, shown, 'x', 3), 4, 'no fim');
  assert.equal(dropIndex(all, shown, 'a', 1), 2, 'arrastando "a" para antes de "c"');
  assert.equal(dropIndex(['a', 'b', 'c'], ['a', 'b', 'c'], 'c', 0), 0);
});
