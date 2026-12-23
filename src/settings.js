// settings.json: tema ativo, perfil, ícones do Windows, links no navegador e marcas de coisas que
// só acontecem uma vez. Lido uma vez e guardado em memória; cada mudança grava o arquivo inteiro
// com a gravação segura de src/store.js.
const store = require('./store');

const isObject = (d) => (d && typeof d === 'object' && !Array.isArray(d) ? d : null);

function createSettings(file) {
  let cache = null;
  const get = () => (cache ??= store.loadJson(file, { check: isObject, fallback: () => ({}) }));
  return {
    get,
    set(patch) {
      cache = { ...get(), ...patch };
      store.saveJson(file, cache);
      return cache;
    },
  };
}

module.exports = { createSettings };
