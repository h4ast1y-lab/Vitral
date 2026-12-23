const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createIconsGuard } = require('../src/desktop/iconsGuard');
const { tick } = require('../src/watchdog');

function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vitral-icones-'));
  const flag = path.join(root, 'dados', 'icones-escondidos.flag');
  const calls = [];
  const guard = createIconsGuard({ setVisible: (v) => calls.push([v, fs.existsSync(flag)]), flagFile: flag });
  return { flag, calls, guard };
}

test('hide grava o flag antes de esconder', () => {
  const { calls, guard } = setup();
  guard.hide();
  assert.deepEqual(calls, [[false, true]]);
});

test('restore mostra e apaga o flag', () => {
  const { flag, calls, guard } = setup();
  guard.hide();
  guard.restore();
  assert.deepEqual(calls.at(-1)[0], true);
  assert.equal(fs.existsSync(flag), false);
});

test('recoverIfNeeded restaura quando há flag antigo', () => {
  const { flag, calls, guard } = setup();
  fs.mkdirSync(path.dirname(flag), { recursive: true });
  fs.writeFileSync(flag, '');
  assert.equal(guard.recoverIfNeeded(), true);
  assert.deepEqual(calls, [[true, true]]);
  assert.equal(fs.existsSync(flag), false);
});

test('recoverIfNeeded não faz nada sem flag', () => {
  const { calls, guard } = setup();
  assert.equal(guard.recoverIfNeeded(), false);
  assert.deepEqual(calls, []);
});

test('recoverIfNeeded com dono só restaura o flag gravado por esse processo', () => {
  const { flag, calls, guard } = setup();
  fs.mkdirSync(path.dirname(flag), { recursive: true });
  fs.writeFileSync(flag, '111');
  assert.equal(guard.recoverIfNeeded(222), false);
  assert.deepEqual(calls, []);
  assert.equal(fs.existsSync(flag), true);
  assert.equal(guard.recoverIfNeeded(111), true);
  assert.deepEqual(calls, [[true, true]]);
  assert.equal(fs.existsSync(flag), false);
});

test('vigia: com o Vitral vivo, só espera', () => {
  const { calls, guard } = setup();
  guard.hide();
  assert.equal(tick({ alive: () => true, guard, pid: process.pid }), false);
  assert.equal(calls.length, 1);
});

test('vigia: Vitral morto com os ícones escondidos → mostra os ícones e para', () => {
  const { flag, calls, guard } = setup();
  guard.hide();
  assert.equal(tick({ alive: () => false, guard, pid: process.pid }), true);
  assert.equal(calls.at(-1)[0], true);
  assert.equal(fs.existsSync(flag), false);
});

test('vigia: Vitral saiu normalmente (sem flag) → só para', () => {
  const { calls, guard } = setup();
  assert.equal(tick({ alive: () => false, guard, pid: process.pid }), true);
  assert.deepEqual(calls, []);
});

test('vigia: o flag é de um Vitral reaberto → não mostra os ícones e para', () => {
  const { flag, calls, guard } = setup();
  guard.hide(); // o Vitral novo escondeu os ícones e gravou o próprio PID
  assert.equal(tick({ alive: () => false, guard, pid: 999999 }), true);
  assert.deepEqual(calls, [[false, true]]);
  assert.equal(fs.existsSync(flag), true);
});
