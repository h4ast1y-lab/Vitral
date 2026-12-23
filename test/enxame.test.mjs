import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planejar, escolher } from '../ui/desktop/enxame.mjs';

test('planejar monta de cima para baixo, divide entre os cursores e cabe no tempo', () => {
  const pecas = Array.from({ length: 14 }, (_, i) => ({ x: (i * 37) % 300, y: 400 - i * 20, w: 120, h: 60, texto: i % 3 ? undefined : '21:42' }));
  const plano = planejar(pecas, 7);
  assert.equal(plano.length, 14);
  for (let i = 1; i < plano.length; i++) assert.ok(plano[i].alvo.y >= plano[i - 1].alvo.y);
  assert.deepEqual([...new Set(plano.map((p) => p.cursor))].sort(), [0, 1, 2, 3, 4, 5, 6]);
  assert.ok(Math.max(...plano.map((p) => p.fim)) <= 2600, 'termina antes do limite');
  assert.ok(plano.filter((p) => p.alvo.texto).every((p) => p.digitar > 0));
  assert.deepEqual(planejar([], 3), []);
});

test('escolher fica com as maiores peças', () => {
  const pecas = Array.from({ length: 30 }, (_, i) => ({ x: 0, y: 0, w: i + 1, h: 10 }));
  const out = escolher(pecas, 14);
  assert.equal(out.length, 14);
  assert.equal(Math.min(...out.map((p) => p.w)), 17);
});
