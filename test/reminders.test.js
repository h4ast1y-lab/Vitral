const test = require('node:test');
const assert = require('node:assert/strict');
const { startReminders } = require('../src/app/reminders');

const semRelogio = { setTimeout: () => {}, setInterval: () => {} };

test('lembretes: um erro na agenda ou no aviso do Windows não escapa do relógio', (t) => {
  const erro = console.error;
  t.after(() => { console.error = erro; });
  console.error = () => {};
  const quebrada = { due: () => { throw new Error('arquivo estragado'); }, notified: () => {} };
  const r1 = startReminders({ agenda: quebrada, icon: '', onOpen: () => {}, Notification: { isSupported: () => true }, timers: semRelogio });
  assert.doesNotThrow(() => r1.check());

  const avisados = [];
  const agenda = { due: () => [{ id: 'a', day: '2026-01-10', time: '08:00', text: 'Estudo' }, { id: 'b', day: '2026-01-10', time: '09:00', text: 'Leitura' }], notified: (id) => avisados.push(id) };
  class Recusa { static isSupported() { return true; } constructor() { throw new Error('o Windows recusou'); } }
  const r2 = startReminders({ agenda, icon: '', onOpen: () => {}, Notification: Recusa, timers: semRelogio });
  assert.doesNotThrow(() => r2.check());
  assert.deepEqual(avisados, ['a', 'b'], 'um aviso que falha não impede os outros');
});

test('lembretes: liga os dois relógios (primeira olhada e a cada 20 s)', () => {
  const ligados = [];
  startReminders({
    agenda: { due: () => [], notified: () => {} }, icon: '', onOpen: () => {}, Notification: { isSupported: () => false },
    timers: { setTimeout: (_f, ms) => ligados.push(['uma vez', ms]), setInterval: (_f, ms) => ligados.push(['sempre', ms]) },
  });
  assert.deepEqual(ligados, [['uma vez', 5000], ['sempre', 20000]]);
});
