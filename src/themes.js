// Temas: um arquivo .json por tema na pasta "themes" dos dados do app (%APPDATA%\vitral\themes).
// A pasta "themes" do app só tem os temas de partida: na primeira vez eles são copiados para os
// dados (junto com os que as versões antigas gravavam ali) e, daí em diante, reinstalar ou
// atualizar o app não mexe nos temas do usuário.
const fs = require('fs');
const path = require('path');
const store = require('./store');
const { normalizeSizes, normalizePositions, normalizeScreens, iconPixels, ICON } = require('./desktop/layout');

const HOME = process.env.USERPROFILE || '';

const slug = (s) =>
  String(s || 'tema').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'tema';

// O id é o nome do arquivo sem ".json". Vem da interface: só um nome, nunca um caminho.
const isThemeId = (id) =>
  typeof id === 'string' && id !== '' && id.trim() === id && !/^\.+$/.test(id) && !/[\\/:*?"<>|\x00-\x1f]/.test(id);

function defaults() {
  return {
    name: 'Novo tema',
    clock24: true,
    wallpaper: null, // { projectFile, title, preview }: o de todos os monitores
    // Um papel de parede próprio para cada monitor ("0", "1"...: número do monitor no Wallpaper Engine).
    wallpapers: {},
    monitor: '', // só temas antigos: o monitor do "wallpaper" (vira uma entrada de "wallpapers")
    // mode: 'none' = widgets do Vitral; 'layout' = carregar um layout existente do Rainmeter
    rainmeter: { mode: 'none', layout: '' },
    colors: { accent: '#8b7cf6', glass: '#ffffff', glassAlpha: 70, text: '#1e1e2a', card: '#1c1c22', cardText: '#ffffff' },
    fonts: { text: 'Segoe UI Variable Display', clock: 'Consolas' },
    widgets: { Painel: true, Lateral: true, Relogio: true, Calendario: true, Saudacao: true, Galeria: true, Player: true },
    boxes: { iconSize: 'medio' }, // pixels (32 a 96) ou, nos temas antigos, 'pequeno', 'medio', 'grande'
    // Aba Arrumar do editor: tamanho de cada widget e caixa (em %) e lugar de cada widget na tela.
    desktopSizes: { all: 100, elements: {} },
    widgetPositions: {},
    // Outras telas: o que cada monitor extra mostra e que blocos o painel do sistema tem.
    screens: { blocks: { cpu: true, gpu: true, ram: true, disco: true, midia: false, rede: true }, byDisplay: {}, grid: {}, media: null },
    searchUrl: 'https://www.google.com',
    links: [
      { name: 'YouTube', url: 'https://www.youtube.com/' },
    ],
    galleryFolder: path.join(HOME, 'Pictures'),
    // O que cada imagem da galeria faz ao ser clicada, pela posição (1ª a 4ª): GALLERY_ACTIONS.
    galleryActions: ['tarefas', 'leitor', 'atelie', 'pasta'],
    // 2: a 2ª imagem passou a abrir o leitor de PDF; 3: a 3ª, o Ateliê de Escrita (dez/2026)
    galleryActionsV: 3,
    tasksAutoOpen: true, // bloco de tarefas do dia abre sozinho na primeira vez do dia
  };
}

const GALLERY_ACTIONS = ['pasta', 'tarefas', 'leitor', 'atelie'];
function normalizeGalleryActions(a, versao) {
  const d = defaults().galleryActions;
  const out = d.map((def, i) => (Array.isArray(a) && GALLERY_ACTIONS.includes(a[i]) ? a[i] : def));
  // Temas de antes do leitor: a 2ª imagem, se só abria a pasta, passa a abrir o leitor (uma vez).
  const v = Number(versao) || 1;
  if (v < 2 && out[1] === 'pasta') out[1] = 'leitor';
  // Temas de antes do Ateliê: a 3ª imagem, se só abria a pasta, passa a abrir o Ateliê (uma vez).
  if (v < 3 && out[2] === 'pasta') out[2] = 'atelie';
  return out;
}

// Tamanho dos ícones das caixas: um nome antigo ('medio'...) continua como está; o resto vira pixels válidos.
function iconSizeOf(v = 'medio') {
  return typeof v === 'string' && Object.hasOwn(ICON.presets, v) ? v : iconPixels(v);
}

const isWp = (w) => !!w && typeof w === 'object' && typeof w.projectFile === 'string' && w.projectFile !== '';

// Papéis de parede: o de todos os monitores e um por monitor. Um tema antigo com "monitor" escolhido
// passa o seu papel de parede para aquele monitor, que é o mesmo que ele já fazia.
function normalizeWallpapers(t) {
  let wallpaper = isWp(t.wallpaper) ? t.wallpaper : null;
  const wallpapers = {};
  for (const [k, w] of Object.entries(t.wallpapers && typeof t.wallpapers === 'object' ? t.wallpapers : {})) {
    if (/^\d+$/.test(k) && isWp(w)) wallpapers[String(Number(k))] = w;
  }
  const m = String(t.monitor ?? '');
  if (wallpaper && /^\d+$/.test(m)) {
    if (!wallpapers[m]) wallpapers[m] = wallpaper;
    wallpaper = null;
  }
  return { wallpaper, wallpapers, monitor: '' };
}

// A imagem que representa o tema: a de todos os monitores ou, sem ela, a do primeiro monitor.
function themeWallpaper(t) {
  if (t?.wallpaper?.projectFile) return t.wallpaper;
  const by = t?.wallpapers || {};
  const k = Object.keys(by).sort((a, b) => a - b)[0];
  return k === undefined ? null : by[k];
}
const themePreview = (t) => themeWallpaper(t)?.preview || null;

// Completa um tema com os valores padrão que faltarem e migra temas do v1
// (widgets do Rainmeter e dock própria saíram no v2).
function normalize(t) {
  const d = defaults();
  const { dock: _dock, ...rest } = t;
  const rainmeter = { ...d.rainmeter, ...(t.rainmeter || {}) };
  if (rainmeter.mode === 'vitral') rainmeter.mode = 'none';
  const { Dock: _Dock, ...widgets } = { ...d.widgets, ...(t.widgets || {}) };
  return {
    ...d, ...rest,
    name: String(t.name ?? '').trim() || (t.name === undefined ? d.name : 'Tema sem nome'),
    links: Array.isArray(t.links) ? t.links.filter((l) => l && typeof l === 'object') : d.links,
    rainmeter,
    colors: { ...d.colors, ...(t.colors || {}) },
    fonts: { ...d.fonts, ...(t.fonts || {}) },
    widgets,
    boxes: { ...d.boxes, ...(t.boxes || {}), iconSize: iconSizeOf(t.boxes?.iconSize) },
    desktopSizes: normalizeSizes(t.desktopSizes),
    widgetPositions: normalizePositions(t.widgetPositions),
    screens: normalizeScreens(t.screens),
    galleryActions: normalizeGalleryActions(t.galleryActions, t.galleryActionsV),
    galleryActionsV: 3,
    tasksAutoOpen: t.tasksAutoOpen !== false,
    ...normalizeWallpapers(t),
  };
}

const jsonFiles = (dir) => {
  try { return fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.json')); } catch { return []; }
};

// dir: pasta dos temas nos dados do app; seedDir: pasta "themes" do app (temas de partida).
function createThemeStore({ dir, seedDir }) {
  const fileOf = (id) => path.join(dir, `${id}.json`);

  // Primeira vez: copia os temas do app para uma pasta ao lado e só então a põe no lugar, para uma
  // cópia interrompida não deixar a pasta pela metade.
  function ensureDir() {
    if (fs.existsSync(dir)) return;
    const tmp = `${dir}.copiando`;
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(tmp, { recursive: true });
    for (const f of jsonFiles(seedDir)) fs.copyFileSync(path.join(seedDir, f), path.join(tmp, f));
    fs.renameSync(tmp, dir);
  }

  function read(file) {
    const data = store.readJson(path.join(dir, file), (d) => (d && typeof d === 'object' && !Array.isArray(d) ? d : null));
    return data && normalize({ ...data, id: file.replace(/\.json$/i, '') });
  }

  function list() {
    ensureDir();
    return jsonFiles(dir).map(read).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }

  const get = (id) => (isThemeId(id) ? (ensureDir(), read(`${id}.json`)) : null);

  function save(theme) {
    ensureDir();
    let id = theme.id;
    if (id && !isThemeId(id)) throw new Error(`Tema inválido: ${id}`);
    if (!id) {
      id = slug(theme.name);
      let n = 2;
      while (fs.existsSync(fileOf(id))) id = `${slug(theme.name)}-${n++}`;
    }
    const { id: _omit, ...data } = normalize(theme);
    store.writeFileAtomic(fileOf(id), JSON.stringify(data, null, 2));
    return { ...data, id };
  }

  // Apaga pelo id exato (o mesmo que list() devolve), também em arquivos com nome fora do padrão.
  function remove(id) {
    if (isThemeId(id)) fs.rmSync(fileOf(id), { force: true });
  }

  return { dir, list, get, save, remove };
}

module.exports = { GALLERY_ACTIONS, createThemeStore, defaults, normalize, isThemeId, themeWallpaper, themePreview };
