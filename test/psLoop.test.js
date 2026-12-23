const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const { createPsLoop } = require('../src/psLoop');

// PowerShell de mentira: stdout que o teste escreve, stdin que o teste lê.
function fakeSpawn(log) {
  return () => {
    const p = new EventEmitter();
    p.stdout = new PassThrough();
    p.stdin = new PassThrough();
    p.killed = false;
    p.kill = () => { p.killed = true; p.emit('exit', 0); };
    log.push(p);
    return p;
  };
}

test('lê uma linha de JSON por vez, ignora lixo e volta sozinho quando cai', async () => {
  const procs = [];
  const got = [];
  const loop = createPsLoop('x.ps1', { onData: (d) => got.push(d), retryMs: 5, input: true, spawnFn: fakeSpawn(procs), platform: 'win32' });
  loop.start();
  loop.start(); // já está rodando: não abre outro
  assert.equal(procs.length, 1);
  procs[0].stdout.write('{"a":1}\nnão é json\n{"a"');
  procs[0].stdout.write(':2}\n');
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(got, [{ a: 1 }, { a: 2 }]);

  loop.write('next');
  assert.equal(procs[0].stdin.read().toString(), 'next\n');

  procs[0].emit('exit', 1); // caiu
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(procs.length, 2, 'abriu de novo');

  loop.stop();
  assert.equal(procs[1].killed, true);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(procs.length, 2, 'parado não volta');
});

test('fora do Windows não abre nada', () => {
  const procs = [];
  const loop = createPsLoop('x.ps1', { onData: () => {}, spawnFn: fakeSpawn(procs), platform: 'linux' });
  loop.start();
  loop.write('x');
  loop.stop();
  assert.equal(procs.length, 0);
});
