const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/color');
const { glassMode } = require('../src/desktop/glass');
const { chromeTheme } = require('../src/browser/chromeTheme');

test('tipo de vidro', () => {
  assert.equal(glassMode(true), 'acrylic');
  assert.equal(glassMode(false), 'tint');
});

test('cores: #rgb vale como #rrggbb; o que não é cor usa a reserva', () => {
  assert.deepEqual(C.rgb('#fff'), [255, 255, 255]);
  assert.deepEqual(C.rgb('#112233'), [17, 34, 51]);
  assert.deepEqual(C.rgb('azul', [1, 2, 3]), [1, 2, 3]);
  assert.equal(C.hex([17, 34, 51]), '#112233');
});

test('vidro claro ou escuro', () => {
  assert.equal(C.isLight('#ffffff'), true);
  assert.equal(C.isLight('#fff'), true);
  assert.equal(C.isLight('#1d0826'), false);
  assert.equal(C.isLight('#8b7cf6'), true);
});

test('vidro com opacidade 0 é vidro sem cor (não vira o padrão)', () => {
  const theme = (glassAlpha) => ({ colors: { card: '#000000', glass: '#ffffff', glassAlpha } });
  assert.deepEqual(C.themePalette(theme(0)).frame, [0, 0, 0]);
  assert.deepEqual(C.themePalette(theme(255)).frame, [255, 255, 255]);
  assert.equal(C.themePalette(theme(undefined)).alpha, 70 / 255);
  assert.equal(C.themePalette(theme(999)).alpha, 1);
});

test('texto sempre legível: um texto claro num cartão claro vira escuro', () => {
  const p = C.themePalette({ colors: { card: '#f4f4f4', cardText: '#ffffff', accent: '#ffe066' } });
  assert.deepEqual(p.cardText, [20, 20, 26]);
  assert.deepEqual(p.accentText, [20, 20, 26]);
  // O tema exportado para Brave/Helium usa as mesmas cores do LibreWolf.
  assert.deepEqual(chromeTheme({ colors: { card: '#f4f4f4', cardText: '#ffffff' } }).theme.colors.toolbar_text, [20, 20, 26]);
});
