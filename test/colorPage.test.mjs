import test from 'node:test';
import assert from 'node:assert/strict';
import { rgb, rgba, isLight, textOn, cssFont } from '../ui/shared/color.mjs';
import C from '../src/color.js';

test('páginas: cores do tema', () => {
  assert.deepEqual(rgb('#fff'), [255, 255, 255]);
  assert.equal(rgba('#112233', 0.5), 'rgba(17, 34, 51, 0.5)');
  assert.equal(isLight('#ffffff'), true);
  assert.equal(isLight('#1d0826'), false);
});

test('texto sobre o destaque: a mesma escolha nas páginas e no processo principal', () => {
  for (const hex of ['#8b7cf6', '#3fbf8f', '#b75ff2', '#4a28a9', '#ff0000', '#ffe066', '#000000', '#5ec8f2']) {
    const main = C.readable(C.rgb(hex), [255, 255, 255], [20, 20, 26]);
    assert.equal(textOn(hex) === '#ffffff', main[0] === 255, hex);
  }
});

test('nome de fonte não quebra o CSS', () => {
  assert.equal(cssFont('Segoe UI', 'x'), "'Segoe UI'");
  assert.equal(cssFont("Bad'; } body { color: red", 'Consolas'), "'Bad  body  color: red'");
  assert.equal(cssFont('', 'Consolas'), "'Consolas'");
  assert.equal(cssFont("'''", 'Consolas'), "'Consolas'");
});
