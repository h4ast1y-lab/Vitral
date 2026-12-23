// Guarda as caixas em boxes.json, com a mesma gravação segura dos outros dados (src/store.js): um
// arquivo estragado volta pela cópia de segurança em vez de desfazer a organização das caixas.
const store = require('../store');
const { emptyState, NOVOS_ID, SORTS } = require('./boxes');

const validBox = (b) => b && typeof b.id === 'string' && typeof b.name === 'string'
  && Array.isArray(b.items) && b.items.every((i) => typeof i === 'string');

function check(data) {
  if (!data || !Array.isArray(data.boxes) || !data.boxes.every(validBox)) return null;
  const boxes = data.boxes.map((b) => ({
    id: b.id, name: b.name, collapsed: !!b.collapsed,
    ...(SORTS.includes(b.sort) && b.sort !== 'manual' ? { sort: b.sort } : {}),
    items: [...b.items],
  }));
  if (!boxes.some((b) => b.id === NOVOS_ID)) boxes.unshift(emptyState().boxes[0]);
  return { boxes };
}

const load = (file) => store.loadJson(file, { check, fallback: emptyState });
const save = (file, state) => store.saveJson(file, state);

module.exports = { load, save };
