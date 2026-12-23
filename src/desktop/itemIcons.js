// Ícones dos itens das caixas, extraídos do Windows em 256 px e guardados em
// userData/icon-cache/items (um PNG por item; muda quando o item ou o arquivo do ícone muda).
// Primeiro do jeito do Explorer (src/native/shellImage.js); se falhar, pelo Electron, que só dá
// 32 ou 48 px e às vezes o ícone genérico.
const fs = require('fs');
const path = require('path');
const { app, shell, nativeImage } = require('electron');
const { createImageCache, hashKey } = require('../imageCache');
const { decodeText } = require('../texto');

const SIZE = 256;
// Sobe quando a escolha do ícone muda: os PNGs antigos (pequenos, ou com o ícone genérico) deixam
// de ser usados.
const VERSION = 3;
const cache = createImageCache('items');

// Caminho escrito num atalho: sem aspas, com %VARIAVEIS% trocadas e, se for relativo, a partir da
// pasta do próprio atalho.
function resolveFrom(shortcut, p) {
  const clean = String(p || '').trim().replace(/^"(.*)"$/, '$1')
    .replace(/%([^%]+)%/g, (m, v) => process.env[v] ?? m);
  return clean ? path.resolve(path.dirname(shortcut), clean) : null;
}


// De onde tirar o ícone, em ordem de preferência. O próprio atalho fica por último: o Windows às
// vezes devolve para ele uma folha em branco com a setinha, mas é o único caminho para atalhos de
// apps da Loja e de pastas especiais (sem destino em arquivo).
function sources(item) {
  if (item.kind !== 'shortcut') return [item.path];
  try {
    if (/\.lnk$/i.test(item.path)) {
      const link = shell.readShortcutLink(item.path);
      // Ícone escolhido no atalho só serve se for o primeiro do arquivo (índice 0).
      const icon = link.iconIndex ? null : resolveFrom(item.path, link.icon);
      return [icon, resolveFrom(item.path, link.target), item.path];
    }
    const icon = decodeText(fs.readFileSync(item.path)).match(/^\s*IconFile[ \t]*=[ \t]*([^\r\n]+)/im)?.[1];
    return [resolveFrom(item.path, icon), item.path];
  } catch {
    return [item.path];
  }
}

// [caminho, data, tamanho] de cada fonte que existe: entra na chave do cache, para um ícone novo
// (programa atualizado, ícone trocado) aparecer sem precisar limpar nada. Sem travar o processo
// principal: um atalho pode apontar para um disco de rede que não responde.
async function stamp(file) {
  try {
    const st = await fs.promises.stat(file);
    return [file, st.mtimeMs, st.size];
  } catch {
    return null;
  }
}

let native;
function shellImage(...args) {
  if (native === undefined) {
    try {
      native = require('../native/shellImage').shellImage;
    } catch {
      native = null;
    }
  }
  return native ? native(...args) : null;
}

// Pastas e atalhos: só o ícone. Arquivos: a miniatura, como na área de trabalho (foto, vídeo).
function explorerIcon(item) {
  try {
    const raw = shellImage(item.path, SIZE, { thumbnail: item.kind === 'file' });
    return raw && nativeImage.createFromBitmap(raw.bgra, { width: raw.width, height: raw.height });
  } catch {
    return null;
  }
}

async function extract(item, files) {
  // A extração nativa é síncrona: deixa os outros pedidos e eventos andarem antes de cada uma.
  await new Promise((done) => setImmediate(done));
  const img = explorerIcon(item);
  if (img && !img.isEmpty()) return img;
  for (const file of files) {
    try {
      // .ico e imagens: lidos direto. A miniatura do Windows pode vir em branco para um .ico.
      if (/\.(ico|png|jpe?g)$/i.test(file)) {
        const img = nativeImage.createFromPath(file);
        if (!img.isEmpty()) return img;
      } else {
        const img = await nativeImage.createThumbnailFromPath(file, { width: SIZE, height: SIZE });
        if (!img.isEmpty()) return img;
      }
    } catch {}
    try {
      const img = await app.getFileIcon(file, { size: 'large' });
      if (!img.isEmpty()) return img;
    } catch {}
  }
  return null;
}

// Devolve o caminho do PNG do ícone (ou null: a caixa mostra a inicial do nome). A Lixeira tem ícone
// próprio na interface.
async function itemIcon(item) {
  if (!item || item.kind === 'recycle') return null;
  const found = (await Promise.all([...new Set(sources(item).filter(Boolean))].map(stamp))).filter(Boolean);
  if (!found.length) return null;
  const key = hashKey([VERSION, item.path, found]);
  return cache.get(`${key}.png`, async () => (await extract(item, found.map(([f]) => f)))?.toPNG());
}

module.exports = { itemIcon };
