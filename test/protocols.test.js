const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { videoResponse, decodePath } = require('../src/app/protocols');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'vitral-proto-'));

test('vídeo: arquivo vazio responde sem erro (antes o pedido quebrava)', async () => {
  const f = path.join(tmp(), 'vazio.mp4');
  fs.writeFileSync(f, '');
  const r = await videoResponse(f, null);
  assert.equal(r.status, 200);
  assert.equal((await r.arrayBuffer()).byteLength, 0);
  const r2 = await videoResponse(f, 'bytes=0-');
  assert.equal(r2.status, 416);
});

test('vídeo: pasta com nome de vídeo responde 404', async () => {
  const d = path.join(tmp(), 'pasta.mp4');
  fs.mkdirSync(d);
  assert.equal((await videoResponse(d, null)).status, 404);
});

test('vídeo: pedaços pedidos pelo player (Range)', async () => {
  const f = path.join(tmp(), 'v.webm');
  fs.writeFileSync(f, Buffer.from('0123456789'));
  const r = await videoResponse(f, 'bytes=2-4');
  assert.equal(r.status, 206);
  assert.equal(r.headers.get('content-range'), 'bytes 2-4/10');
  assert.equal(Buffer.from(await r.arrayBuffer()).toString(), '234');
  const fim = await videoResponse(f, 'bytes=-3');
  assert.equal(Buffer.from(await fim.arrayBuffer()).toString(), '789');
  assert.equal((await videoResponse(f, 'bytes=20-')).status, 416);
  const todo = await videoResponse(f, null);
  assert.equal(todo.status, 200);
  assert.equal(Buffer.from(await todo.arrayBuffer()).toString(), '0123456789');
});

test('endereço com % quebrado não derruba o pedido', () => {
  assert.equal(decodePath('/C%3A%5Cfoto.png'), 'C:\\foto.png');
  assert.equal(decodePath('/C%3A%5C100%.png'), null);
});
