// Galeria da área de trabalho: as imagens mais recentes da pasta do tema (e de até 2 níveis de
// subpastas, menos as de capturas de tela). Lida sem travar o processo principal.
const fs = require('fs');
const path = require('path');

const IMAGE_EXT = /\.(jpe?g|png|bmp|gif|webp)$/i;
const SKIP_DIR = /screenshot|captura/i;

async function galleryImages(folder, limit = 4) {
  const found = [];
  async function walk(dir, depth) {
    let entries = [];
    try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { return; }
    const subdirs = [];
    await Promise.all(entries.map(async (e) => {
      const p = path.join(dir, e.name);
      if (e.isFile() && IMAGE_EXT.test(e.name)) {
        try { found.push({ p, t: (await fs.promises.stat(p)).mtimeMs }); } catch {}
      } else if (e.isDirectory() && depth > 0 && !SKIP_DIR.test(e.name)) subdirs.push(p);
    }));
    for (const d of subdirs) await walk(d, depth - 1);
  }
  if (typeof folder === 'string' && folder) await walk(folder, 2);
  return found.sort((a, b) => b.t - a.t).slice(0, limit).map((f) => f.p);
}

// Pasta da galeria que pode ir para o Explorador: caminho completo de uma pasta que existe. O tema é
// um arquivo JSON que pode vir de outra pessoa: um .exe ou atalho ali seria executado por shell.openPath.
async function galleryFolderToOpen(folder) {
  if (typeof folder !== 'string' || !folder || !path.isAbsolute(folder)) return null;
  try { return (await fs.promises.stat(folder)).isDirectory() ? folder : null; } catch { return null; }
}

module.exports = { galleryImages, galleryFolderToOpen };
