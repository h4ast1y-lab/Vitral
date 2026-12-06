// O que existe nas pastas da área de trabalho (a do usuário e a pública), mais a Lixeira.
// As caixas só agrupam estes itens: nada aqui move, renomeia ou apaga arquivos.
const fs = require('fs');
const path = require('path');

const RECYCLE_ID = '::lixeira';
const IGNORED = new Set(['desktop.ini', 'thumbs.db']);
const SHORTCUT = /\.(lnk|url)$/i;

function kindOf(dirent, full) {
  if (dirent.isDirectory()) return 'folder';
  if (dirent.isSymbolicLink()) {
    try { if (fs.statSync(full).isDirectory()) return 'folder'; } catch {}
  }
  return SHORTCUT.test(dirent.name) ? 'shortcut' : 'file';
}

// items: o que foi lido; unreadable: pastas que não deu para ler agora (não quer dizer vazias).
function scanItems(dirs) {
  const out = [];
  const unreadable = [];
  for (const dir of dirs) {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { unreadable.push(dir); continue; }
    for (const e of entries) {
      if (IGNORED.has(e.name.toLowerCase()) || e.name.startsWith('~$')) continue;
      const full = path.join(dir, e.name);
      const kind = kindOf(e, full);
      let mtime = 0;
      try { mtime = fs.lstatSync(full).mtimeMs; } catch {}
      out.push({
        id: full.toLowerCase(),
        name: kind === 'shortcut' ? e.name.replace(SHORTCUT, '') : e.name,
        path: full,
        kind,
        mtime,
      });
    }
  }
  out.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }));
  out.push({ id: RECYCLE_ID, name: 'Lixeira', path: 'shell:RecycleBinFolder', kind: 'recycle' });
  return { items: out, unreadable };
}

// Observa as pastas e chama onChange uma vez por rajada de mudanças (400 ms sem novidade).
function watchItems(dirs, onChange) {
  let timer = null;
  const fire = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { timer = null; onChange(); }, 400);
  };
  const watchers = [];
  for (const dir of dirs) {
    try {
      const w = fs.watch(dir, fire);
      w.on('error', () => {});
      watchers.push(w);
    } catch {}
  }
  return function stop() {
    clearTimeout(timer);
    watchers.forEach((w) => w.close());
  };
}

module.exports = { RECYCLE_ID, scanItems, watchItems };
