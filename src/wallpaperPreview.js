// Prévia de um vídeo ou imagem do computador usado como papel de parede: a mesma miniatura que o
// Explorador mostra, em até 1280 px, guardada em userData/icon-cache/wallpapers (um JPG por arquivo;
// muda quando o arquivo muda). Um vídeo não tem outra prévia; uma imagem tem ela mesma, mas uma
// foto de 8K e 30 MB deixaria o editor lento.
const fs = require('fs');
const { nativeImage } = require('electron');
const { createImageCache, hashKey } = require('./imageCache');

const VERSION = 1;
const cache = createImageCache('wallpapers');

// Caminho do JPG da prévia, ou null se o Windows não souber fazer a miniatura.
async function mediaPreview(file) {
  let st;
  try { st = await fs.promises.stat(file); } catch { return null; }
  return cache.get(`${hashKey([VERSION, file, st.mtimeMs, st.size])}.jpg`, async () => {
    const img = await nativeImage.createThumbnailFromPath(file, { width: 1280, height: 800 });
    return img.isEmpty() ? null : img.toJPEG(88);
  });
}

// Troca a prévia dos vídeos e imagens do computador pela miniatura (se ela sair).
async function fillPreviews(list) {
  await Promise.all(list.items.map(async (w) => {
    if (w.source === 'local' && (w.type === 'video' || w.type === 'image')) w.preview = (await mediaPreview(w.projectFile)) || w.preview;
  }));
  return list;
}

module.exports = { fillPreviews };
