// Um script do PowerShell que fica rodando em segundo plano e escreve uma linha de JSON por leitura
// (media.ps1, system.ps1, procs.ps1). Se o script cair (ou nem abrir), volta sozinho depois de
// retryMs, até stop(). Fora do Windows não faz nada.
const path = require('path');
const { spawn } = require('child_process');

// Dentro do app empacotado, os .ps1 ficam fora do app.asar (o PowerShell não lê o arquivo de dentro dele).
const scriptPath = (name) => path.join(__dirname, name).replace('app.asar', 'app.asar.unpacked');

// onData(objeto): cada linha que é JSON. input: o script lê comandos do stdin (write).
function createPsLoop(script, { onData, retryMs = 3000, input = false, spawnFn = spawn, platform = process.platform }) {
  let child = null;
  let running = false;
  let timer = null;

  function launch() {
    timer = null;
    if (!running || child || platform !== 'win32') return;
    const proc = spawnFn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', scriptPath(script)], {
      windowsHide: true,
      stdio: [input ? 'pipe' : 'ignore', 'pipe', 'ignore'],
    });
    child = proc;
    // Sem este ouvinte, escrever num PowerShell que morreu (EPIPE) derruba o processo principal.
    proc.stdin?.on('error', () => {});
    let buf = '';
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (chunk) => {
      buf += chunk;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        let data;
        try { data = JSON.parse(line); } catch { continue; }
        try { onData(data); } catch (err) { console.error(`[vitral] ${script}:`, err.message); }
      }
    });
    const gone = () => {
      if (child !== proc) return;
      child = null;
      if (running && !timer) timer = setTimeout(launch, retryMs);
    };
    proc.on('exit', gone);
    proc.on('error', gone);
  }

  return {
    start() { running = true; launch(); },
    stop() {
      running = false;
      clearTimeout(timer);
      timer = null;
      if (child) { const p = child; child = null; p.kill(); }
    },
    write(line) { if (child?.stdin?.writable) child.stdin.write(`${line}\n`); },
  };
}

module.exports = { createPsLoop };
