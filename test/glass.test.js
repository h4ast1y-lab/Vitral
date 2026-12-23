const test = require('node:test');
const assert = require('node:assert/strict');
const { glassMode } = require('../src/desktop/glass');

// Claro/escuro e cores de 3 dígitos ficam em test/color.test.js (src/color.js).
test('modo', () => {
  assert.equal(glassMode(true), 'acrylic');
  assert.equal(glassMode(false), 'tint');
});
