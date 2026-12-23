import test from 'node:test';
import assert from 'node:assert/strict';
import { fmtBytes, fmtRate, fmtUptime, sparkPath } from '../ui/desktop/widgets/sistema.mjs';

test('painel do sistema: textos', () => {
  assert.equal(fmtBytes(512), '512 B');
  assert.equal(fmtBytes(1536 * 1024 * 1024), '1,5 GB');
  assert.equal(fmtBytes(476 * 1024 ** 3), '476 GB');
  assert.equal(fmtBytes(null), '—');
  assert.equal(fmtRate(125000), '1,0 Mb/s');
  assert.equal(fmtRate(50), '400 b/s');
  assert.equal(fmtUptime(3 * 3600 + 12 * 60), '3 h 12 min');
  assert.equal(fmtUptime(2 * 86400 + 5 * 3600), '2 d 5 h');
});

test('painel do sistema: gráfico', () => {
  assert.equal(sparkPath([1], 100, 10).line, '');
  const p = sparkPath([0, 100], 100, 10, 100);
  assert.equal(p.line, 'M0.0 9.0 L100.0 1.0');
  assert.ok(p.area.endsWith('L100 10 L0 10 Z'));
});

test('processos: ordenar por coluna', async () => {
  const { sortProcs } = await import('../ui/desktop/widgets/sistema.mjs');
  const l = [{ name: 'b', cpu: 1 }, { name: 'a', cpu: 5 }, { name: 'c', cpu: 1 }];
  assert.deepEqual(sortProcs(l, 'cpu').map((p) => p.name), ['a', 'b', 'c']);
  assert.deepEqual(sortProcs(l, 'cpu', false).map((p) => p.name), ['b', 'c', 'a']);
  assert.deepEqual(sortProcs(l, 'name', false).map((p) => p.name), ['a', 'b', 'c']);
});

test('discos: uma unidade de rede sem resposta não prende as outras nem é perguntada de novo', { skip: process.platform !== 'win32' }, async () => {
  const { readDrives } = (await import('../src/system.js')).default;
  const pedidos = [];
  let solta;
  const statfs = (p) => {
    pedidos.push(p[0]);
    if (p[0] === 'C') return Promise.resolve({ blocks: 100, bsize: 10, bavail: 40 });
    if (p[0] === 'Z') return new Promise((r) => { solta = r; });
    return Promise.reject(new Error('ENOENT'));
  };
  const so = [{ letter: 'C', total: 1000, free: 400 }];
  assert.deepEqual(await readDrives(statfs, 30), so);
  assert.deepEqual(await readDrives(statfs, 30), so);
  assert.equal(pedidos.filter((l) => l === 'Z').length, 1);
  assert.equal(pedidos.filter((l) => l === 'C').length, 2);
  solta({ blocks: 100, bsize: 10, bavail: 10 });
  await new Promise((r) => setTimeout(r, 5));
  assert.equal((await readDrives(statfs, 30)).length, 1);
  assert.equal(pedidos.filter((l) => l === 'Z').length, 2, 'respondeu: volta a ser perguntada');
});
