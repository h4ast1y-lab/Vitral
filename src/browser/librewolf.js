// Onde está o LibreWolf, qual versão, se está aberto, e como baixar a versão portátil para a pasta do Vitral.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { readJson, saveJson } = require('../store');

const RELEASES_API = 'https://librewolf.dev/api/v1/repos/librewolf/bsys6/releases/latest';
const RELEASES_PAGE = 'https://librewolf.dev/librewolf/bsys6/releases';
const DOWNLOAD = 'https://dl.librewolf.net/librewolf';
const EXE = process.platform === 'win32' ? 'librewolf.exe' : 'librewolf';

const isTag = (t) => /^\d+(\.\d+){0,3}-\d+$/.test(String(t || ''));
// "161.0.1-1" > "146.0.1-1"? Compara número a número: primeiro a versão (161.0.1, sempre com quatro
// números, para a revisão não cair no lugar da correção: 146.0.1-1 é mais nova que 146.0-2), depois a revisão.
function newer(a, b) {
  const n = (t) => {
    const [version, revision] = String(t || '').split('-');
    const parts = version.split('.');
    return [0, 1, 2, 3].map((i) => parts[i]).concat(revision).map((x) => parseInt(x, 10) || 0);
  };
  const [x, y] = [n(a), n(b)];
  const i = x.findIndex((v, k) => v !== y[k]);
  return i >= 0 && x[i] > y[i];
}
const arch = () => (process.arch === 'arm64' ? 'arm64' : 'x86_64');
const portableUrl = (tag, a = arch()) => `${DOWNLOAD}/${tag}/librewolf-${tag}-windows-${a}-portable.zip`;

// Versão escrita no application.ini ao lado do executável.
function versionOf(exe) {
  try {
    const ini = fs.readFileSync(path.join(path.dirname(exe), 'application.ini'), 'utf8');
    return /^Version=(.+)$/m.exec(ini)?.[1].trim() || null;
  } catch { return null; }
}

// Lugares onde o instalador, o Scoop e o winget costumam pôr o LibreWolf.
function systemCandidates(env = process.env) {
  if (process.platform !== 'win32') return env.VITRAL_LIBREWOLF ? [env.VITRAL_LIBREWOLF] : ['/usr/bin/librewolf', '/usr/lib/librewolf/librewolf'];
  const list = [];
  const add = (base, ...rest) => { if (base) list.push(path.join(base, ...rest)); };
  add(env.ProgramFiles, 'LibreWolf', EXE);
  add(env.ProgramW6432, 'LibreWolf', EXE);
  add(env['ProgramFiles(x86)'], 'LibreWolf', EXE);
  add(env.LOCALAPPDATA, 'Programs', 'LibreWolf', EXE);
  add(env.LOCALAPPDATA, 'LibreWolf', EXE);
  add(env.USERPROFILE, 'scoop', 'apps', 'librewolf', 'current', EXE);
  add(env.ProgramData, 'chocolatey', 'lib', 'librewolf', 'tools', 'LibreWolf', EXE);
  return [...new Set(list)];
}

// Caminho registrado no Windows (App Paths), para instalações em lugares diferentes.
function registryPath() {
  if (process.platform !== 'win32') return Promise.resolve(null);
  const keys = ['HKLM', 'HKCU'].map((h) => `${h}\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\librewolf.exe`);
  const one = (key) => new Promise((res) => {
    execFile('reg.exe', ['query', key, '/ve'], { windowsHide: true, timeout: 4000 }, (err, out) => {
      if (err) return res(null);
      const m = /REG_(?:EXPAND_)?SZ\s+(.+\.exe)/i.exec(String(out));
      res(m ? m[1].trim().replace(/^"|"$/g, '').replace(/%([^%]+)%/g, (_, v) => process.env[v] || '') : null);
    });
  });
  return Promise.all(keys.map(one)).then((r) => r.find(Boolean) || null);
}

const exists = (f) => { try { return !!f && fs.statSync(f).isFile(); } catch { return false; } };

// O LibreWolf está aberto com este perfil? No Windows ele trava o parent.lock; no Linux o "lock"
// aponta para o processo dono.
function profileInUse(dir) {
  if (process.platform === 'win32') {
    const lock = path.join(dir, 'parent.lock');
    let fd = null;
    try { fd = fs.openSync(lock, 'r+'); return false; } catch (err) { return ['EBUSY', 'EPERM', 'EACCES'].includes(err.code); } finally { if (fd !== null) fs.closeSync(fd); }
  }
  try {
    const target = fs.readlinkSync(path.join(dir, 'lock'));
    const pid = Number(/\+(\d+)$/.exec(target)?.[1]);
    if (!pid) return false;
    process.kill(pid, 0);
    return true;
  } catch { return false; }
}

// Procura o executável dentro do que o zip portátil trouxe (librewolf-x/LibreWolf/librewolf.exe).
function findExe(dir, depth = 3, name = EXE) {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return null; }
  const hit = entries.find((e) => e.isFile() && e.name.toLowerCase() === name);
  if (hit) return path.join(dir, hit.name);
  if (depth <= 0) return null;
  for (const e of entries) {
    if (!e.isDirectory() || /^profiles?$/i.test(e.name)) continue;
    const f = findExe(path.join(dir, e.name), depth - 1, name);
    if (f) return f;
  }
  return null;
}

// Última versão publicada: pela API do Forgejo do LibreWolf, ou lendo a página de versões.
async function latestTag(fetchFn) {
  try {
    const r = await fetchFn(RELEASES_API, { headers: { accept: 'application/json' } });
    if (r.ok) {
      const tag = String((await r.json())?.tag_name || '').replace(/^v/, '');
      if (isTag(tag)) return tag;
    }
  } catch { /* tenta a página */ }
  const r = await fetchFn(RELEASES_PAGE);
  if (!r.ok) throw new Error(`o site do LibreWolf respondeu ${r.status}`);
  const html = await r.text();
  const tag = (html.match(/releases\/tag\/v?(\d+(?:\.\d+){0,3}-\d+)/g) || [])
    .map((m) => m.replace(/^.*tag\/v?/, ''))
    .filter(isTag)
    .sort((a, b) => (newer(a, b) ? -1 : newer(b, a) ? 1 : 0))[0];
  if (!tag) throw new Error('não achei a versão mais nova do LibreWolf');
  return tag;
}

// Baixa para um arquivo, contando o progresso e calculando o SHA-256 no caminho. Não gravar (disco
// cheio) vira um erro comum; stallMs sem receber nada (a rede caiu sem avisar) também.
async function download(fetchFn, url, file, onProgress, stallMs = 60000) {
  const stop = new AbortController();
  let watchdog;
  const alive = () => {
    clearTimeout(watchdog);
    watchdog = setTimeout(() => stop.abort(new Error('o download parou (sem internet?)')), stallMs);
  };
  let out = null;
  let total = 0;
  let got = 0;
  let last = 0;
  const hash = crypto.createHash('sha256');
  try {
    alive();
    const r = await fetchFn(url, { signal: stop.signal });
    if (!r.ok || !r.body) throw new Error(`download falhou (${r.status})`);
    total = Number(r.headers.get('content-length')) || 0;
    out = await fs.promises.open(file, 'w');
    const reader = r.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      alive();
      hash.update(value);
      got += value.length;
      await out.writeFile(value); // continua de onde a escrita anterior parou
      if (onProgress && Date.now() - last > 250) { last = Date.now(); onProgress(total ? got / total : 0, got); }
    }
  } catch (err) {
    stop.abort(err); // larga o resto do download
    throw stop.signal.reason;
  } finally {
    clearTimeout(watchdog);
    await out?.close();
  }
  if (total && got !== total) throw new Error('o download veio incompleto');
  return hash.digest('hex');
}

// Descompacta com o tar do próprio Windows (vem no Windows 10 e 11); no Linux, com unzip.
function unzip(zip, dir) {
  const win = process.platform === 'win32';
  const cmd = win ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'unzip';
  const args = win ? ['-xf', zip, '-C', dir] : ['-q', zip, '-d', dir];
  return new Promise((res, rej) => {
    execFile(cmd, args, { windowsHide: true, timeout: 10 * 60000, maxBuffer: 1 << 20 }, (err, _o, stderr) => (err ? rej(new Error(`não deu para descompactar: ${String(stderr || err.message).trim().slice(0, 200)}`)) : res()));
  });
}

// Baixa e instala a versão portátil em <root>/<versão>/. Não mexe na versão em uso: só
// troca o "atual.json" no fim, e a cópia velha sai quando o navegador estiver fechado.
async function installPortable({ root, fetchFn, tag = null, onProgress = () => {}, exeName = EXE, stallMs }) {
  fs.mkdirSync(root, { recursive: true });
  onProgress({ phase: 'versão', pct: 0 });
  const version = tag || await latestTag(fetchFn);
  const url = portableUrl(version);
  const zip = path.join(root, `baixando-${version}.zip`);
  const tmp = path.join(root, `descompactando-${version}`);
  const dest = path.join(root, version);
  try {
    let expected = null;
    try {
      const s = await fetchFn(`${url}.sha256sum`);
      if (s.ok) expected = /\b([0-9a-f]{64})\b/i.exec(await s.text())?.[1].toLowerCase() || null;
    } catch { /* confere pelo sha256sums.txt abaixo */ }
    if (!expected) {
      const s = await fetchFn(`${DOWNLOAD}/${version}/sha256sums.txt`);
      if (s.ok) {
        const name = path.basename(url);
        const line = (await s.text()).split(/\r?\n/).find((l) => l.includes(name));
        expected = /\b([0-9a-f]{64})\b/i.exec(line || '')?.[1].toLowerCase() || null;
      }
    }
    if (!expected) throw new Error('não achei a soma de verificação do download');
    const got = await download(fetchFn, url, zip, (pct, bytes) => onProgress({ phase: 'baixando', pct, bytes }), stallMs);
    if (got !== expected) throw new Error('o arquivo baixado não confere com a soma de verificação do LibreWolf');
    onProgress({ phase: 'descompactando', pct: 1 });
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(tmp, { recursive: true });
    await unzip(zip, tmp);
    const exe = findExe(tmp, 3, exeName);
    if (!exe) throw new Error('o pacote do LibreWolf veio sem o librewolf.exe');
    fs.rmSync(dest, { recursive: true, force: true });
    await renameRetry(path.dirname(exe), dest);
    const final = path.join(dest, path.basename(exe));
    writeState(root, { ...readState(root), tag: version, exe: final, installedAt: Date.now() });
    return { tag: version, exe: final };
  } finally {
    // O que não sair agora (o antivírus segura arquivos novos por um instante) não pode virar "não deu
    // para baixar" depois de ter dado certo: sai na próxima limpeza (cleanOld).
    for (const p of [zip, tmp]) try { fs.rmSync(p, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); } catch {}
  }
}

// O antivírus do Windows às vezes segura os arquivos recém-descompactados por um instante.
async function renameRetry(from, to, tries = 8) {
  for (let i = 0; ; i++) {
    try { fs.renameSync(from, to); return; } catch (err) {
      if (i >= tries || !['EPERM', 'EBUSY', 'EACCES'].includes(err.code)) throw err;
      await new Promise((res) => setTimeout(res, 400 * (i + 1)));
    }
  }
}

const stateFile = (root) => path.join(root, 'atual.json');
const readState = (root) => readJson(stateFile(root), (s) => (typeof s === 'object' && !Array.isArray(s) ? s : null)) || {};
const writeState = (root, s) => saveJson(stateFile(root), s, { backup: false });

// Apaga as versões portáteis antigas (só chamar com o navegador fechado).
function cleanOld(root, keepDirs) {
  const keep = new Set(keepDirs.filter(Boolean).map((d) => path.resolve(d).toLowerCase()));
  let entries = [];
  try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    if (e.name === 'perfil') continue;
    const dir = path.join(root, e.name);
    if (!(e.isDirectory() ? isTag(e.name) || /^descompactando-/.test(e.name) : /^baixando-.+\.zip$/.test(e.name))) continue;
    if (keep.has(path.resolve(dir).toLowerCase())) continue;
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* em uso: fica para a próxima */ }
  }
}

// LibreWolf recém-aberto leva um ou dois segundos para travar o perfil (parent.lock). Nesse meio tempo o
// cadeado ainda diz "fechado", e um segundo pedido abriria outra cópia ("já está aberto") ou reescreveria
// o perfil com ele subindo. launched() marca a abertura; settle() espera o cadeado aparecer (ou o prazo
// acabar); running() conta como aberto durante o prazo. O processo que abrimos pode sair logo (no
// Windows ele só lança o navegador de verdade), por isso vale o cadeado, não o processo.
function startGate({ inUse, now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), windowMs = 15000 }) {
  let until = 0;
  const starting = () => until > now() && !inUse();
  return {
    launched() { until = now() + windowMs; },
    failed() { until = 0; },
    running: () => inUse() || until > now(),
    async settle(step = 250) {
      while (starting()) await sleep(step);
      until = 0;
    },
  };
}

module.exports = { startGate, systemCandidates, registryPath, versionOf, profileInUse, findExe, latestTag, installPortable, readState, writeState, cleanOld, newer, isTag, portableUrl, exists, EXE };
