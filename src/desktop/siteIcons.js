// Ícones de sites (barra lateral da área de trabalho e lista de sites do editor): baixados uma vez
// e guardados em userData/icon-cache, um PNG por endereço (src/imageCache.js).
const { net } = require('electron');
const { createImageCache } = require('../imageCache');
const { toWebUrl } = require('./safe');

const cache = createImageCache('');

// Caminho do PNG do ícone do site, ou null (endereço inválido, sem internet, site sem ícone).
async function siteIcon(site) {
  const web = toWebUrl(site);
  const host = web && new URL(web).hostname;
  if (!host) return null;
  return cache.get(`${host.replace(/[^a-z0-9.-]/gi, '_')}.png`, async () => {
    const res = await net.fetch(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=128`);
    return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
  });
}

module.exports = { siteIcon };
