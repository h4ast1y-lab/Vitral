// Imagens guardadas em userData/icon-cache: ícones de sites, ícones dos itens das caixas e prévias
// de papéis de parede. Cada imagem é feita uma vez só (pedidos iguais ao mesmo tempo esperam a
// mesma), gravada de forma segura (src/store.js) e reaproveitada nas próximas vezes.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { app } = require('electron');
const { writeFileAtomic } = require('./store');

// Chave curta para um conjunto de valores (arquivo, data, tamanho, versão do jeito de fazer...).
const hashKey = (parts) => crypto.createHash('sha1').update(JSON.stringify(parts)).digest('hex').slice(0, 20);

// sub: subpasta de icon-cache ('' para a raiz). get(nome, make): caminho do arquivo, ou null se
// make() não der uma imagem (Buffer).
function createImageCache(sub) {
  const pending = new Map();
  const dir = () => path.join(app.getPath('userData'), 'icon-cache', sub);
  function get(name, make) {
    const file = path.join(dir(), name);
    if (fs.existsSync(file)) return Promise.resolve(file);
    if (!pending.has(file)) {
      pending.set(file, Promise.resolve()
        .then(make)
        .then((buf) => {
          if (!buf || !buf.length) return null;
          writeFileAtomic(file, buf);
          return file;
        })
        .catch(() => null)
        .finally(() => pending.delete(file)));
    }
    return pending.get(file);
  }
  return { get };
}

module.exports = { createImageCache, hashKey };
