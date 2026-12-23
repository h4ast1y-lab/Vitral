import test from 'node:test';
import assert from 'node:assert/strict';
import { monthGrid, greeting, clockText, dateText, monthName } from '../ui/shared/time.mjs';

test('relógio 24h e 12h', () => {
  assert.equal(clockText(new Date(2026, 11, 4, 21, 5), true), '21:05');
  assert.equal(clockText(new Date(2026, 11, 4, 21, 5), false), '09:05');
  assert.equal(clockText(new Date(2026, 11, 4, 0, 7), false), '12:07');
  assert.equal(clockText(new Date(2026, 11, 4, 7, 30), true), '07:30');
});

test('data por extenso', () => assert.equal(dateText(new Date(2026, 11, 4)), 'Sexta-feira, 04/12'));
test('nome do mês', () => assert.equal(monthName(new Date(2026, 2, 1)), 'Março'));

test('dezembro/2026 começa na terça', () => {
  const g = monthGrid(2026, 11);
  assert.deepEqual(g[0], ['', '', '1', '2', '3', '4', '5']);
  assert.deepEqual(g.at(-1), ['27', '28', '29', '30', '31', '', '']);
  assert.equal(g.length, 5);
});

test('fevereiro/2026 cabe em 4 linhas', () => assert.equal(monthGrid(2026, 1).length, 4));

test('saudação', () => {
  assert.equal(greeting(4), 'Boa noite');
  assert.equal(greeting(5), 'Bom dia');
  assert.equal(greeting(12), 'Boa tarde');
  assert.equal(greeting(18), 'Boa noite');
});
