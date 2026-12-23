// Vigia dos ícones: processo separado que sobrevive se o Vitral cair ou for encerrado à força.
// Uso: ELECTRON_RUN_AS_NODE=1 vitral-vigia.exe src/watchdog.js --launch <pid> <flagFile>
// O "--launch" é um intermediário que relança o vigia e sai na hora: assim o vigia fica fora da
// árvore de processos do Vitral ("Finalizar tarefa" no Gerenciador de Tarefas não o leva junto).
// O vigia roda de um link físico do electron.exe com outro nome, para escapar de
// "taskkill /im electron.exe". A cada 2 s olha se o Vitral ainda existe; quando ele some, mostra
// os ícones do Windows (só se o flag disser que esse Vitral os escondeu) e encerra.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { createIconsGuard } = require('./desktop/iconsGuard');

const VIGIA_EXE = 'vitral-vigia.exe';

// true = o vigia pode parar.
function tick({ alive, guard, pid }) {
  if (alive()) return false;
  guard.recoverIfNeeded(pid);
  return true;
}

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM'; // existe, só não temos permissão
  }
}

// Link físico do executável com o nome do vigia, na mesma pasta (o Electron precisa das DLLs
// dela). Não ocupa disco a mais. Se o executável mudou, refaz o link; se não der, usa o original.
function ensureVigiaExe(execPath) {
  const vigia = path.join(path.dirname(execPath), VIGIA_EXE);
  const fileId = (p) => fs.statSync(p, { bigint: true }).ino;
  try {
    if (fs.existsSync(vigia)) {
      if (fileId(vigia) === fileId(execPath)) return vigia;
      fs.rmSync(vigia);
    }
    fs.linkSync(execPath, vigia);
    return vigia;
  } catch {
    return execPath;
  }
}

const detachedOpts = { detached: true, stdio: 'ignore', windowsHide: true };

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args[0] === '--launch') {
    spawn(process.execPath, [__filename, ...args.slice(1)], { ...detachedOpts, env: process.env }).unref();
    process.exit(0);
  }
  const pid = Number(args[0]);
  const flagFile = args[1];
  if (!pid || !flagFile) process.exit(1);
  const w32 = require('./native/win32');
  const guard = createIconsGuard({ setVisible: (v) => w32.setDesktopIconsVisible(v), flagFile });
  setInterval(() => {
    if (tick({ alive: () => isAlive(pid), guard, pid })) process.exit(0);
  }, 2000);
}

module.exports = { tick, ensureVigiaExe, detachedOpts };
