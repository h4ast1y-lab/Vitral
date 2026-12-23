// Integração com o Wallpaper Engine: acha a instalação, lista os papéis
// de parede e aplica um deles pela linha de comando oficial (-control).
// A lista é lida sem travar o processo principal: o editor pede de novo a cada vez que volta à frente.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { readJson } = require('./store');

const fsp = fs.promises;
const exists = (p) => fsp.access(p).then(() => true, () => false);

const STEAM_DEFAULT = 'C:\\Program Files (x86)\\Steam';

function steamLibraries() {
  const libs = new Set([STEAM_DEFAULT]);
  try {
    const vdf = fs.readFileSync(path.join(STEAM_DEFAULT, 'steamapps', 'libraryfolders.vdf'), 'utf8');
    for (const m of vdf.matchAll(/"path"\s+"([^"]+)"/g)) libs.add(m[1].replace(/\\\\/g, '\\'));
  } catch {}
  return [...libs];
}

function findInstall() {
  for (const lib of steamLibraries()) {
    const dir = path.join(lib, 'steamapps', 'common', 'wallpaper_engine');
    if (fs.existsSync(path.join(dir, 'wallpaper64.exe'))) {
      return { dir, exe: path.join(dir, 'wallpaper64.exe'), workshop: path.join(lib, 'steamapps', 'workshop', 'content', '431960') };
    }
  }
  return null;
}

async function readProject(folder, source) {
  const projectFile = path.join(folder, 'project.json');
  let p;
  try { p = JSON.parse((await fsp.readFile(projectFile, 'utf8')).replace(/^\uFEFF/, '')); } catch { return null; }
  if (!p || typeof p !== 'object') return null;
  const preview = typeof p.preview === 'string' && p.preview ? path.join(folder, p.preview) : null;
  return {
    id: path.basename(folder),
    title: String(p.title || path.basename(folder)),
    type: String(p.type || '?'),
    projectFile,
    preview: preview && (await exists(preview)) ? preview : null,
    source,
  };
}

const VIDEO_EXT = /\.(mp4|webm|mkv|avi|mov|wmv|m4v)$/i;
const IMAGE_EXT = /\.(jpe?g|png|bmp|gif|webp)$/i;

// Arquivos do computador que o Wallpaper Engine conhece fora das pastas dele: o que foi aberto
// pelo "Abrir do arquivo" (vídeos, imagens, projetos de outra pasta) fica em general.localfiles de
// cada usuário do config.json; o que está na tela agora também entra.
function localFiles(config) {
  const files = [];
  for (const user of Object.values(config && typeof config === 'object' ? config : {})) {
    const g = user?.general;
    if (!g || typeof g !== 'object') continue;
    if (Array.isArray(g.localfiles)) files.push(...g.localfiles);
    for (const sel of Object.values(g.wallpaperconfig?.selectedwallpapers || {})) files.push(sel?.file);
  }
  return files.filter((f) => typeof f === 'string' && f.trim());
}

// Um desses arquivos como papel de parede, ou null se ele sumiu. Vídeo e imagem vão direto para o
// Wallpaper Engine (o -file aceita o arquivo); a miniatura deles é feita à parte (wallpaperPreview).
async function localItem(file) {
  const full = path.normalize(file.trim());
  let st;
  try { st = await fsp.stat(full); } catch { return null; }
  if (st.isDirectory()) return readProject(full, 'local');
  if (VIDEO_EXT.test(full) || IMAGE_EXT.test(full)) {
    const video = VIDEO_EXT.test(full);
    return {
      id: path.basename(full),
      title: path.parse(full).name,
      type: video ? 'video' : 'image',
      projectFile: full,
      preview: video ? null : full,
      source: 'local',
    };
  }
  // project.json, scene.pkg, index.html...: o projeto é a pasta em volta.
  return readProject(path.dirname(full), 'local');
}

async function listWallpapers(we = findInstall()) {
  if (!we) return { installed: false, items: [] };
  const sources = [
    [path.join(we.dir, 'projects', 'myprojects'), 'meus'],
    [we.workshop, 'workshop'],
    [path.join(we.dir, 'projects', 'defaultprojects'), 'padrão'],
  ];
  const projects = (await Promise.all(sources.map(async ([dir, source]) => {
    let entries = [];
    try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return []; }
    return Promise.all(entries.filter((e) => e.isDirectory()).map((e) => readProject(path.join(dir, e.name), source)));
  }))).flat().filter(Boolean);
  // Os do computador vêm primeiro; um que já apareceu (ou que está numa pasta do Wallpaper Engine)
  // não se repete.
  const key = (w) => path.normalize(w.projectFile).toLowerCase();
  const seen = new Set(projects.map(key));
  const local = [];
  const files = localFiles(readJson(path.join(we.dir, 'config.json')));
  for (const item of await Promise.all(files.map(localItem))) {
    if (!item || seen.has(key(item))) continue;
    seen.add(key(item));
    local.push(item);
  }
  return { installed: true, items: [...local, ...projects] };
}

// monitor: número do monitor (0, 1...) ou null para deixar o Wallpaper Engine decidir
function applyWallpaper(projectFile, monitor = null) {
  const we = findInstall();
  if (!we) return Promise.reject(new Error('Wallpaper Engine não encontrado'));
  const args = ['-control', 'openWallpaper', '-file', projectFile];
  if (monitor !== null && monitor !== undefined && monitor !== '') args.push('-monitor', String(monitor));
  // Se o Wallpaper Engine estiver fechado, este comando o abre e continua
  // rodando; por isso não esperamos o processo terminar.
  return new Promise((resolve, reject) => {
    const child = spawn(we.exe, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}

// O que aplicar de um tema, em ordem: primeiro o de todos os monitores, depois o de cada monitor
// (que fica por cima do primeiro naquele monitor).
function wallpaperPlan(theme) {
  const plan = [];
  if (theme?.wallpaper?.projectFile) plan.push({ ...theme.wallpaper, monitor: theme.monitor ?? null });
  const by = theme?.wallpapers || {};
  for (const k of Object.keys(by).sort((a, b) => a - b)) {
    if (by[k]?.projectFile) plan.push({ ...by[k], monitor: Number(k) });
  }
  return plan;
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// Os monitores que o Wallpaper Engine usa agora, pelo número dele (as chaves "Monitor0",
// "Monitor1"... de selectedwallpapers no config.json). O número dele não muda quando uma tela é
// desligada: com só a segunda tela ligada, a única que ele tem é a "1".
function weMonitors(config) {
  const nums = new Set();
  for (const user of Object.values(config && typeof config === 'object' ? config : {})) {
    for (const k of Object.keys(user?.general?.wallpaperconfig?.selectedwallpapers || {})) {
      const m = /^Monitor(\d+)$/.exec(k);
      if (m) nums.add(Number(m[1]));
    }
  }
  return [...nums].sort((a, b) => a - b);
}

// O monitor N do Vitral (a N-ésima tela ligada agora) é o N-ésimo monitor do Wallpaper Engine.
// Devolve null quando não dá para saber (o número do Vitral é usado direto, como antes).
function monitorMap(weNums, screenCount) {
  if (!Number.isInteger(screenCount) || screenCount < 1 || weNums.length !== screenCount) return null;
  return weNums;
}

function screenCountNow() {
  try { return require('electron').screen.getAllDisplays().length; } catch { return null; }
}

function currentMonitorMap() {
  const we = findInstall();
  return we ? monitorMap(weMonitors(readJson(path.join(we.dir, 'config.json'))), screenCountNow()) : null;
}

// Aplica todos os papéis de parede do tema, um de cada vez: cada comando vai para o mesmo
// Wallpaper Engine, e o primeiro pode estar abrindo o programa. monitors: o número no Wallpaper
// Engine de cada tela ligada (null: o número do Vitral vale); o de uma tela desligada fica guardado.
async function applyThemeWallpapers(theme, { log = () => {}, apply = applyWallpaper, exists = fs.existsSync, gap = 1500, monitors } = {}) {
  const plan = wallpaperPlan(theme);
  const map = monitors === undefined ? currentMonitorMap() : monitors;
  const where = (m) => (m === null || m === undefined || m === '' ? '' : ` (monitor ${Number(m) + 1})`);
  let sent = 0;
  for (const wp of plan) {
    const mon = wp.monitor === null || wp.monitor === '' || !map ? wp.monitor : map[Number(wp.monitor)];
    if (mon === undefined) { log(true, `Monitor ${Number(wp.monitor) + 1} desligado agora: ${wp.title} fica para quando ele voltar`); continue; }
    if (!exists(wp.projectFile)) { log(false, `Papel de parede não encontrado: ${wp.title}${where(wp.monitor)}`); continue; }
    if (sent++) await pause(gap);
    try { await apply(wp.projectFile, mon); log(true, `Papel de parede: ${wp.title}${where(wp.monitor)}`); }
    catch (e) { log(false, `Wallpaper Engine: ${e.message}`); }
  }
  return plan.length;
}

module.exports = { findInstall, listWallpapers, applyWallpaper, applyThemeWallpapers, wallpaperPlan, localFiles, localItem, weMonitors, monitorMap };
