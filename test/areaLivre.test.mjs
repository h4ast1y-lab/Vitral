import test from 'node:test';
import assert from 'node:assert/strict';
import { largestFree, blockRect } from '../ui/desktop/lib/areaLivre.mjs';
import { turnoOf } from '../ui/desktop/lib/turno.mjs';

const R = (x, y, w, h) => ({ x, y, width: w, height: h });
const bounds = R(0, 0, 1920, 1028);
// Widgets do tema padrão (ui/desktopLayout.js): barra lateral, relógio, calendário, saudação, galeria, player.
const padrao = [R(40, 150, 76, 700), R(205, 140, 300, 170), R(205, 330, 300, 360), R(1440, 140, 300, 120), R(1380, 270, 380, 380), R(1390, 666, 360, 92)];
const cruza = (a, b) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

test('espaço livre: o meio entre o calendário e a galeria', () => {
  const free = largestFree(padrao, bounds, 28);
  assert.equal(free.x, 533);
  assert.equal(free.x + free.width, 1352);
  const b = blockRect(padrao, { bounds });
  assert.equal(b.covers, false);
  assert.ok(padrao.every((o) => !cruza(b, o)), 'não cobre nenhum widget');
  assert.ok(b.width <= 820 && b.height <= 640);
});

test('sem espaço: abre no meio da tela', () => {
  const cheio = [R(0, 0, 1920, 1028)];
  const b = blockRect(cheio, { bounds });
  assert.equal(b.covers, true);
  assert.equal(b.x, Math.round((1920 - 820) / 2));
});

test('turno pela hora quando a tarefa não tem', () => {
  assert.equal(turnoOf({ turno: 'noite', time: '08:00' }), 'noite');
  assert.equal(turnoOf({ turno: '', time: '08:00' }), 'manha');
  assert.equal(turnoOf({ turno: '', time: '13:30' }), 'tarde');
  assert.equal(turnoOf({ turno: '', time: '19:00' }), 'noite');
  assert.equal(turnoOf({ turno: '', time: '' }), '');
});

test('dentro do vidro maior: ocupa o meio inteiro, sem passar da borda', () => {
  const panel = R(150, 110, 1620, 750);
  const b30 = R(180, 140, 1560, 690);
  const b = blockRect(padrao, { bounds: b30, max: { width: 860, height: b30.height } });
  assert.equal(b.covers, false);
  assert.ok(padrao.every((o) => !cruza(b, o)));
  assert.ok(b.x >= panel.x && b.y >= panel.y && b.x + b.width <= panel.x + panel.width && b.y + b.height <= panel.y + panel.height);
  assert.equal(b.y, 140);
  assert.equal(b.height, 690);
});
