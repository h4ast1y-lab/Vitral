const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const store = require('../src/store');
const { createSettings } = require('../src/settings');
const boxStore = require('../src/desktop/boxStore');
const { createBox, emptyState } = require('../src/desktop/boxes');

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'vitral-store-'));

test('saveJson grava sem sobrar temporário e guarda o anterior como .bak', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'x.json');
  store.saveJson(file, { a: 1 });
  assert.deepEqual(fs.readdirSync(dir), ['x.json']);
  store.saveJson(file, { a: 2 });
  assert.deepEqual(store.readJson(`${file}.bak`), { a: 1 });
  assert.deepEqual(store.readJson(file), { a: 2 });
});

test('loadJson: arquivo estragado volta pela cópia e fica guardado ao lado', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'x.json');
  store.saveJson(file, { a: 1 });
  store.saveJson(file, { a: 2 });
  fs.writeFileSync(file, '');
  assert.deepEqual(store.loadJson(file), { a: 1 });
  assert.ok(fs.readdirSync(dir).some((f) => f.startsWith('x.json.estragado-')));
  assert.equal(store.loadJson(path.join(dir, 'nada.json'), { fallback: () => 'vazio' }), 'vazio');
});

test('readJson aceita BOM e recusa o que check não quer', () => {
  const file = path.join(tmpDir(), 'b.json');
  fs.writeFileSync(file, '﻿{"ok":true}');
  assert.deepEqual(store.readJson(file), { ok: true });
  assert.equal(store.readJson(file, (d) => (d.ok ? null : d)), null);
  assert.equal(store.readJson(file, () => { throw new Error('x'); }), null);
});

test('configurações: lidas uma vez, mudanças somam e sobrevivem a um arquivo estragado', () => {
  const file = path.join(tmpDir(), 'settings.json');
  const s = createSettings(file);
  assert.deepEqual(s.get(), {});
  s.set({ activeTheme: 'rei' });
  s.set({ profile: { name: 'Ana' } });
  assert.deepEqual(createSettings(file).get(), { activeTheme: 'rei', profile: { name: 'Ana' } });
  fs.writeFileSync(file, '{ cortado');
  assert.deepEqual(createSettings(file).get(), { activeTheme: 'rei' }, 'volta pela cópia de segurança');
  fs.writeFileSync(file, '[1,2]');
  assert.deepEqual(createSettings(path.join(tmpDir(), 'novo.json')).get(), {});
});

test('caixas: arquivo estragado não desfaz a organização', () => {
  const file = path.join(tmpDir(), 'boxes.json');
  const s1 = createBox(emptyState(), 'Jogos').state;
  const s2 = createBox(s1, 'Trabalho').state;
  boxStore.save(file, s1);
  boxStore.save(file, s2);
  fs.writeFileSync(file, '{"boxes": [');
  assert.deepEqual(boxStore.load(file), s1);
});

test('writeFileAtomic tenta de novo quando o Windows segura o arquivo por um instante (EPERM/EBUSY)', (t) => {
  const dir = tmpDir();
  const file = path.join(dir, 'x.json');
  const real = fs.renameSync;
  let falhas = 0;
  t.after(() => { fs.renameSync = real; });
  fs.renameSync = (...a) => {
    if (falhas < 2) { falhas++; throw Object.assign(new Error('preso'), { code: falhas === 1 ? 'EPERM' : 'EBUSY' }); }
    return real(...a);
  };
  store.writeFileAtomic(file, '{"a":1}');
  assert.equal(fs.readFileSync(file, 'utf8'), '{"a":1}');
  assert.equal(fs.existsSync(`${file}.tmp`), false);
});

test('writeFileAtomic desiste na hora de um erro que não passa sozinho', (t) => {
  const dir = tmpDir();
  const file = path.join(dir, 'x.json');
  const real = fs.renameSync;
  t.after(() => { fs.renameSync = real; });
  let tentativas = 0;
  fs.renameSync = () => { tentativas++; throw Object.assign(new Error('sem lugar'), { code: 'ENOSPC' }); };
  assert.throws(() => store.writeFileAtomic(file, 'x'), /sem lugar/);
  assert.equal(tentativas, 1);
});
