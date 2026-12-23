const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ensureVigiaExe } = require('../src/watchdog');

// Um "executável" falso numa pasta temporária, no lugar do electron.exe.
function fakeExe() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vitral-vigia-'));
  const exe = path.join(dir, 'electron.exe');
  fs.writeFileSync(exe, 'versão 1');
  return { dir, exe };
}

const sameFile = (a, b) => fs.statSync(a, { bigint: true }).ino === fs.statSync(b, { bigint: true }).ino;

test('vigia: cria vitral-vigia.exe como link físico do executável, na mesma pasta', () => {
  const { dir, exe } = fakeExe();
  const vigia = ensureVigiaExe(exe);
  assert.equal(vigia, path.join(dir, 'vitral-vigia.exe'));
  assert.ok(sameFile(vigia, exe));
});

test('vigia: refaz o link quando o executável foi trocado (Electron atualizado)', () => {
  const { exe } = fakeExe();
  const vigia = ensureVigiaExe(exe);
  fs.rmSync(exe);
  fs.writeFileSync(exe, 'versão 2');
  assert.equal(ensureVigiaExe(exe), vigia);
  assert.ok(sameFile(vigia, exe));
  assert.equal(fs.readFileSync(vigia, 'utf8'), 'versão 2');
});

test('vigia: sem como criar o link, usa o próprio executável', () => {
  const exe = path.join(os.tmpdir(), 'vitral-nao-existe', 'electron.exe');
  assert.equal(ensureVigiaExe(exe), exe);
});
