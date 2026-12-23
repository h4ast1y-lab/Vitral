// Integração com o Rainmeter: diz se ele está instalado (e que layouts tem), carrega um layout do
// usuário quando o tema pede e desliga os widgets do Vitral v1 ("Vitral\..."), que agora são
// desenhados pelo próprio Vitral.
const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');
const { writeFileAtomic } = require('./store');
const { decodeText } = require('./texto');

const SUITE = 'Vitral';
const SETTINGS_DIR = path.join(process.env.APPDATA || '', 'Rainmeter');

function findExe() {
  const candidates = [
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Rainmeter', 'Rainmeter.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Rainmeter', 'Rainmeter.exe'),
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

// Os .ini do Rainmeter podem estar em UTF-16 (com BOM) ou em ANSI/UTF-8.
const readIni = (file) => decodeText(fs.readFileSync(file));

// Gravamos sempre em UTF-16 LE com BOM: é o formato em que o Rainmeter lê acentos sem erro. O arquivo
// é do Rainmeter: a gravação segura (src/store.js) nunca o deixa pela metade.
function writeIni(file, text) {
  writeFileAtomic(file, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text.replace(/\r?\n/g, '\r\n'), 'utf16le')]));
}

const status = () => ({ installed: !!findExe(), layouts: listLayouts() });

function listLayouts() {
  try {
    return fs.readdirSync(path.join(SETTINGS_DIR, 'Layouts'), { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith('@') && e.name !== SUITE)
      .map((e) => e.name);
  } catch {
    return [];
  }
}

function bang(...args) {
  const exe = findExe();
  if (!exe) return Promise.reject(new Error('Rainmeter não encontrado'));
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}

const loadLayout = (name) => bang('!LoadLayout', name);

// Linhas do .ini com a seção a que cada uma pertence.
function iniLines(text) {
  let section = null;
  return String(text).split(/\r?\n/).map((line) => {
    const m = line.trim().match(/^\[(.+)\]$/);
    if (m) section = m[1];
    return { line, section, isHeader: !!m };
  });
}

const isSuite = (section) => !!section && section.toLowerCase().startsWith(SUITE.toLowerCase() + '\\');

// Seções "[Vitral\...]" com Active diferente de 0 no Rainmeter.ini.
function activeSuiteConfigs(iniText) {
  return iniLines(iniText)
    .filter(({ line, section, isHeader }) => !isHeader && isSuite(section) && /^\s*Active=\s*[1-9]/i.test(line))
    .map(({ section }) => section);
}

function isRunning() {
  return new Promise((resolve) => {
    execFile('tasklist', ['/FI', 'IMAGENAME eq Rainmeter.exe', '/NH'], { windowsHide: true }, (err, out) =>
      resolve(!err && /Rainmeter\.exe/i.test(out)));
  });
}

// Desliga os widgets do v1 (que agora são desenhados pelo próprio Vitral).
// Com o Rainmeter aberto, manda !DeactivateConfig; fechado, só marca Active=0 no .ini,
// para não abrir o Rainmeter à toa.
async function deactivateSuite() {
  const file = path.join(SETTINGS_DIR, 'Rainmeter.ini');
  let text;
  try { text = readIni(file); } catch { return []; }
  const configs = activeSuiteConfigs(text);
  if (!configs.length) return [];
  if (findExe() && (await isRunning())) {
    for (const c of configs) await bang('!DeactivateConfig', c);
  } else {
    const out = iniLines(text).map(({ line, section, isHeader }) =>
      (!isHeader && configs.includes(section) && /^\s*Active=/i.test(line) ? 'Active=0' : line));
    writeIni(file, out.join('\n'));
  }
  return configs;
}

module.exports = { status, loadLayout, activeSuiteConfigs, deactivateSuite };
