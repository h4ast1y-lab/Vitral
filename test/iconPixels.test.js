const test = require('node:test');
const assert = require('node:assert/strict');
const { premultiply, lostAlpha, trimSmall } = require('../src/desktop/iconPixels');

// Imagem w x h com fill(x, y) -> [b, g, r, a].
function image(w, h, fill) {
  const bgra = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) bgra.set(fill(x, y), (y * w + x) * 4);
  return { width: w, height: h, bgra };
}
const px = (img, x, y) => [...img.bgra.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4)];

test('premultiply: alfa comum é pré-multiplicado', () => {
  const img = image(1, 2, (x, y) => (y ? [200, 100, 50, 128] : [10, 20, 30, 255]));
  assert.equal(premultiply(img.bgra), true);
  assert.deepEqual(px(img, 0, 0), [10, 20, 30, 255]);
  assert.deepEqual(px(img, 0, 1), [100, 50, 25, 128]);
});

test('premultiply: já pré-multiplicado fica igual', () => {
  const img = image(1, 2, (x, y) => (y ? [60, 40, 20, 128] : [0, 0, 0, 0]));
  assert.equal(premultiply(img.bgra), true);
  assert.deepEqual(px(img, 0, 1), [60, 40, 20, 128]);
});

test('premultiply: sem alfa nenhum vira opaco', () => {
  const img = image(2, 1, () => [9, 8, 7, 0]);
  assert.equal(premultiply(img.bgra), false);
  assert.deepEqual(px(img, 1, 0), [9, 8, 7, 255]);
});

test('lostAlpha: cantos pretos sem alfa; foto e ícone com alfa não', () => {
  const folder = image(4, 4, (x, y) => ((x === 0 || x === 3) && (y === 0 || y === 3) ? [0, 0, 0, 255] : [80, 200, 250, 255]));
  assert.equal(lostAlpha(folder, false), true);
  assert.equal(lostAlpha(folder, true), false);
  const photo = image(4, 4, (x) => (x ? [0, 0, 0, 255] : [13, 13, 13, 255]));
  assert.equal(lostAlpha(photo, false), false);
});

test('trimSmall: ícone de 48 no meio de 256 sai recortado, sem a moldura', () => {
  const img = image(256, 256, (x, y) => {
    if (x < 3 || y < 3 || x > 252 || y > 252) return [77, 77, 77, 77]; // moldura quase transparente
    if (x >= 104 && x < 152 && y >= 110 && y < 146) return [1, 2, 3, 255]; // ícone 48 x 36
    return [0, 0, 0, 0];
  });
  const out = trimSmall(img);
  assert.equal(out.width, 54);
  assert.equal(out.height, 54);
  assert.equal(out.bgra.length, 54 * 54 * 4);
  assert.deepEqual(px(out, 27, 27), [1, 2, 3, 255]);
  assert.deepEqual(px(out, 0, 0), [0, 0, 0, 0]);
  // Todo o ícone cabe no recorte.
  let opaque = 0;
  for (let i = 3; i < out.bgra.length; i += 4) if (out.bgra[i] === 255) opaque++;
  assert.equal(opaque, 48 * 36);
});

test('trimSmall: ícone grande (ou vazio) fica como está', () => {
  const big = image(256, 256, (x, y) => (x > 20 && x < 236 && y > 20 && y < 236 ? [5, 5, 5, 255] : [0, 0, 0, 0]));
  assert.equal(trimSmall(big), big);
  const empty = image(8, 8, () => [0, 0, 0, 0]);
  assert.equal(trimSmall(empty), empty);
});
