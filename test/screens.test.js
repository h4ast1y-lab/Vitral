const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../ui/desktopLayout');
const { cpuUsage, parseNvidia } = require('../src/system');
const themes = require('../src/themes');

const displays = [
  { id: 1, label: 'Principal', bounds: { x: 0, y: 0, width: 1920, height: 1080 } },
  { id: 2, label: 'Lateral', bounds: { x: 1920, y: 0, width: 2560, height: 1440 } },
  { id: 3, bounds: { x: -1280, y: 0, width: 1280, height: 720 } },
];

test('telas extras: painel no mesmo retângulo do painel de vidro, na escala de cada tela', () => {
  const out = L.screenCards(displays, 1, null);
  assert.deepEqual(Object.keys(out), ['tela:2', 'tela:3']);
  const big = out['tela:2'];
  // 2560x1440: escala 1, centralizado.
  assert.deepEqual(big.rect, { x: 1920 + 320 + 150, y: 180 + 110, width: 1620, height: 750 });
  assert.equal(big.layoutScale, 1);
  assert.equal(big.screen.label, 'Lateral');
  const small = out['tela:3'];
  assert.equal(small.layoutScale, 1280 / 1920);
  assert.equal(small.rect.x, -1280 + 100);
  assert.equal(small.screen.label, 'Tela 3');
  assert.equal(small.clickThrough, false);
});

test('telas extras: "nada" tira a tela; tamanho e lugar do painel valem também', () => {
  const out = L.screenCards(displays, 1, { byDisplay: { 3: 'nada' } }, { sizes: { all: 100, elements: { Painel: 80 } }, positions: { Painel: { x: 0, y: 0 } } });
  assert.deepEqual(Object.keys(out), ['tela:2']);
  assert.equal(out['tela:2'].contentScale, 0.8);
  assert.deepEqual(out['tela:2'].rect, { x: 2240, y: 180, width: 1296, height: 600 });
  assert.deepEqual(L.screenCards(displays.slice(0, 1), 1, null), {});
});

test('configuração das telas: valores estranhos somem, blocos ligados por padrão', () => {
  const s = L.normalizeScreens({ blocks: { gpu: false, xyz: true }, byDisplay: { 2: 'nada', 3: 'foo', '../x': 'nada' } });
  assert.deepEqual(s, { blocks: { cpu: true, gpu: false, ram: true, disco: true, midia: false, rede: true }, byDisplay: { 2: 'nada' }, grid: {}, media: null });
  assert.equal(L.screenMode(s, 2), 'nada');
  assert.equal(L.screenMode(s, 9), 'sistema');
  assert.deepEqual(themes.normalize({}).screens.byDisplay, {});
});

test('uso do processador entre duas leituras', () => {
  const t = (user, idle) => ({ user, nice: 0, sys: 0, irq: 0, idle });
  const r = cpuUsage([t(100, 100), t(0, 0)], [t(150, 150), t(100, 100)]);
  assert.deepEqual(r.cores, [50, 50]);
  assert.equal(r.total, 50);
  assert.deepEqual(cpuUsage(null, [t(1, 1)]).cores, [0]);
});

test('nvidia-smi: nome, uso, temperatura e memória', () => {
  const [g] = parseNvidia('NVIDIA GeForce RTX 3060, 37, 54, 2048, 12288\r\n');
  assert.deepEqual(g, { name: 'NVIDIA GeForce RTX 3060', util: 37, temp: 54, vramUsed: 2048 * 1048576, vramTotal: 12288 * 1048576 });
  assert.equal(parseNvidia('GPU X, [N/A], , 10, 20')[0].temp, null);
  assert.deepEqual(parseNvidia(''), []);
});

test('blocos do painel: padrão com e sem mídia, e o que o usuário arrumou', () => {
  const B = L.SYS.board;
  const semMidia = L.systemBlocks({ blocks: { midia: true } }); // ligada, mas sem arquivo: não aparece
  assert.equal(semMidia.midia, undefined);
  assert.equal(semMidia.disco.w, 560 + 16 + 470);
  const com = L.systemBlocks({ blocks: { midia: true }, media: 'C:\\gif\\a.gif' });
  assert.deepEqual(com.midia, { x: 576, y: 346, w: 470, h: 250 });
  assert.equal(com.disco.w, 560);
  for (const r of Object.values(com)) {
    assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= B.w && r.y + r.h <= B.h);
  }
  // Bloco movido para fora e pequeno demais: volta para dentro, com o mínimo.
  const s = L.normalizeScreens({ grid: { cpu: { x: 5000, y: -20, w: 10, h: 10 }, xyz: { x: 0, y: 0, w: 1, h: 1 } } });
  assert.deepEqual(s.grid, { cpu: { x: B.w - L.SYS.min.w, y: 0, w: L.SYS.min.w, h: L.SYS.min.h } });
  assert.deepEqual(L.systemBlocks(s).cpu, s.grid.cpu);
  // Mídia começa desligada; blocos desligados somem.
  assert.equal(L.normalizeScreens({}).blocks.midia, false);
  assert.equal(L.systemBlocks({ blocks: { rede: false } }).rede, undefined);
  // As telas extras recebem a organização.
  const out = L.screenCards(displays, 1, { blocks: { midia: true }, media: 'x.mp4' });
  assert.equal(out['tela:2'].screen.grid.midia.w, 470);
  assert.equal(out['tela:2'].screen.media, 'x.mp4');
});

test('processos: mesmo nome vira uma linha; protegidos não podem ser finalizados', () => {
  const { aggregate } = require('../src/procs');
  const list = aggregate([
    { i: 10, n: 'chrome', c: 5, m: 100, r: 1, w: 2, o: 3, g: 60, gm: 10, k: 2 },
    { i: 11, n: 'chrome', c: 7.5, m: 50, r: 0, w: 0, o: 0, g: 70, gm: 5, k: 1 },
    { i: 12, n: 'svchost', c: 0, m: 10, r: 0, w: 0, o: 0, g: 0, gm: 0, k: 0 },
    { i: 13 }, null,
  ]);
  assert.equal(list.length, 2);
  const c = list.find((p) => p.name === 'chrome');
  assert.deepEqual(c.pids, [10, 11]);
  assert.equal(c.cpu, 12.5);
  assert.equal(c.mem, 150);
  assert.equal(c.gpu, 100);
  assert.equal(c.conns, 3);
  assert.equal(c.protected, false);
  assert.equal(list.find((p) => p.name === 'svchost').protected, true);
  assert.deepEqual(aggregate('x'), []);
});
