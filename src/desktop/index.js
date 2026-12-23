// Widgets e caixas da área de trabalho desenhados pelo próprio Vitral.
// Uma página anfitriã invisível abre os cartões; aqui decidimos onde ficam e que vidro usam.
const { BrowserWindow, screen, nativeTheme } = require('electron');
const surface = require('./surface');
const { computeLayout, desktopCards, boxSpecs, boxCell, screenCards } = require('./layout');
const system = require('../system');
const procs = require('../procs');
const { glassMode } = require('./glass');
const { isLight } = require('../color');
const { createBoxService } = require('./boxService');
const { isOwnPage } = require('./safe');
const w32 = require('../native/win32');
const { pageUrl, vfileUrl } = require('../app/protocols');

const HOST_URL = pageUrl('desktop/host.html');

let host = null;
let ready = null;
let theme = null; // tema em uso (cores das caixas e dos widgets)
let mode = 'acrylic';
let cards = {}; // widgets e o palco (painel de vidro e calendário)
let boxCards = {}; // caixas
let layout = null;
let boxes = null; // serviço das caixas
let boxesOn = true; // desligadas quando o usuário prefere os ícones do Windows
let profile = { name: 'Você', photo: null }; // nome e foto (endereço vfile:) da saudação

const currentLayout = () => computeLayout(screen.getPrimaryDisplay().bounds);
const widgetsOn = (t) => !!t && t.rainmeter?.mode !== 'layout';

function send(channel, payload) {
  if (host && !host.isDestroyed()) host.webContents.send(channel, payload);
}

// Estado das caixas para o anfitrião: caixas, itens que aparecem nelas e a janela de cada uma.
function boxesPayload() {
  const state = boxes.state();
  const iconSize = theme?.boxes?.iconSize || 'medio';
  const next = boxesOn ? boxSpecs(state.boxes, layout, iconSize, theme?.desktopSizes) : {};
  for (const name of Object.keys(boxCards)) if (!next[name]) surface.forgetCard(name);
  for (const [name, spec] of Object.entries(next)) surface.setCard(name, spec);
  boxCards = next;
  const items = {};
  for (const b of state.boxes) {
    for (const id of b.items) {
      const it = boxes.item(id);
      if (it) items[id] = { id, name: it.name, kind: it.kind, mtime: it.mtime || 0 };
    }
  }
  return { boxes: state.boxes, items, cards: boxCards, cell: boxCell(iconSize) };
}

async function publishBoxes() {
  if (!boxes || !layout || !theme) return;
  await ready;
  send('boxes:state', boxesPayload());
}

async function publish() {
  await ready;
  send('desktop:theme', { theme, glassMode: mode, cards, layout, profile });
  await publishBoxes();
}

// Mostra os cartões do tema (ou atualiza os abertos). Com um layout do Rainmeter no tema,
// os widgets somem, mas as caixas ficam (com as cores do tema). O palco fica sempre: é nele que a
// agenda abre.
async function applyDesktopTheme(t) {
  theme = t;
  layout = currentLayout();
  const { workArea } = screen.getPrimaryDisplay();
  const arrange = { sizes: t.desktopSizes, positions: t.widgetPositions }; // aba Arrumar do editor
  const next = desktopCards(widgetsOn(t) ? t.widgets : null, (t.links || []).length, layout, workArea, arrange);
  // Outras telas: o painel do sistema no mesmo retângulo do painel de vidro (layout.js, screenCards).
  const extra = screenCards(screen.getAllDisplays(), screen.getPrimaryDisplay().id, t.screens, arrange);
  for (const spec of Object.values(extra)) {
    // GIF ou vídeo do bloco de mídia: aberto pelo protocolo vfile (src/app/protocols.js).
    if (spec.screen.media) spec.screen.mediaUrl = vfileUrl(spec.screen.media);
  }
  Object.assign(next, extra);
  if (Object.keys(extra).length) system.start(); else system.stop();
  for (const name of Object.keys(cards)) if (!next[name]) surface.forgetCard(name);
  for (const [name, spec] of Object.entries(next)) surface.setCard(name, spec);
  cards = next;
  // O acrílico do Windows segue o tema claro/escuro do app: acompanha a cor do vidro.
  nativeTheme.themeSource = isLight(t.colors.glass) ? 'light' : 'dark';
  await publish();
  // Os widgets do tema na tela (o painel é desenhado dentro do palco).
  const shown = Object.keys(cards).filter((n) => n !== 'Palco' && !n.startsWith('tela:'));
  const telas = Object.keys(extra).length;
  if (telas) shown.push(telas === 1 ? 'Painel do sistema na outra tela' : `Painel do sistema em ${telas} telas`);
  return cards.Palco?.palco.panel ? ['Painel', ...shown] : shown;
}

const logError = (e) => console.error('[área de trabalho]', e?.message || e);

// Redesenha o tema em uso (tela mudou de tamanho, vidro mudou).
function redraw() {
  if (theme) applyDesktopTheme(theme).catch(logError);
}

// "Efeitos de transparência" mudou: os cartões precisam ser recriados com o outro tipo de janela.
function checkGlass() {
  const next = glassMode(w32.isTransparencyEnabled());
  if (next === mode) return;
  mode = next;
  surface.setMode(mode);
  redraw();
}

// Perfil novo: só a saudação é redesenhada (os outros cartões ficam como estão).
async function setProfile(p) {
  profile = p;
  await ready;
  send('desktop:profile', profile);
}

// Agenda (calendário grande): o palco vem para a frente ao abrir e volta para o lugar ao fechar.
// Busca nas caixas: a caixa onde se digita vem para a frente e recebe o teclado enquanto durar.
function focusBox(id, on) {
  const name = `caixa:${id}`;
  const win = surface.windowOf(name);
  if (!win) return false;
  if (on) {
    win.setFocusable(true);
    return surface.raise(name);
  }
  surface.lower(name);
  if (!win.isDestroyed()) win.setFocusable(false);
  return true;
}
// O menu da caixa pediu a busca: o anfitrião abre o campo naquela caixa.
const startBoxSearch = (id) => send('boxes:search', id);

const raiseStage = () => surface.raise('Palco');
const lowerStage = () => surface.lower('Palco');

// Liga ou desliga as janelas das caixas (a organização continua guardada).
function setBoxesEnabled(on) {
  boxesOn = !!on;
  publishBoxes().catch(logError);
}

// onExplorerRestart: o Explorador reiniciou (o Wallpaper Engine pode ter perdido o papel de parede).
// onSessionEnd: o Windows está desligando ou saindo da conta.
// boxDirs/boxFile: pastas da área de trabalho e arquivo onde as caixas ficam guardadas.
// boxImport: [{ name, ids }] para a primeira organização (vinda do iTop), ou nada.
function startDesktop({ preload, onExplorerRestart, onSessionEnd, boxDirs, boxFile, boxImport }) {
  mode = glassMode(w32.isTransparencyEnabled());
  surface.setMode(mode);
  host = new BrowserWindow({
    show: false,
    webPreferences: { preload, contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  if (onSessionEnd) host.on('session-end', onSessionEnd);
  host.webContents.setWindowOpenHandler(({ frameName }) => {
    const options = surface.optionsFor(frameName);
    return options ? { action: 'allow', overrideBrowserWindowOptions: options } : { action: 'deny' };
  });
  // Anfitrião e cartões nunca saem das páginas do Vitral (arquivo ou link solto em cima de um widget).
  const stayHome = (e, url) => { if (!isOwnPage(e.url ?? url)) e.preventDefault(); };
  host.webContents.on('will-navigate', stayHome);
  host.webContents.on('did-create-window', (win, { frameName }) => {
    win.webContents.on('will-navigate', stayHome);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.once('did-finish-load', () => surface.adopt(win, frameName));
  });
  host.webContents.on('console-message', (e) => {
    if (e.level === 'error' || e.level === 'warning' || e.level === 2 || e.level === 3) console.log('[área de trabalho]', e.message);
  });
  host.webContents.on('render-process-gone', () => {
    // Se o desenho dos cartões cair, recarrega e mostra tudo de novo. As janelas antigas caíram
    // junto (mesmo processo): fecham, senão ficariam vazias na tela, por baixo das novas.
    surface.closeAll();
    ready = host.loadURL(HOST_URL);
    ready.then(publish, () => {}).catch(logError);
  });
  ready = host.loadURL(HOST_URL);

  boxes = createBoxService({ dirs: boxDirs, file: boxFile, onChange: () => { publishBoxes().catch(logError); } });
  boxes.start({ importGroups: boxImport });

  surface.startRepinLoop(onExplorerRestart);
  setInterval(checkGlass, 30000);
  // Monitor ligado, desligado ou mudado: cada tela extra ganha (ou perde) o painel dela.
  let screenTimer = null;
  const screensChanged = () => { clearTimeout(screenTimer); screenTimer = setTimeout(redraw, 400); };
  screen.on('display-metrics-changed', screensChanged);
  screen.on('display-added', screensChanged);
  screen.on('display-removed', screensChanged);
  system.onChange((stats) => send('system:stats', stats));
  procs.onChange((list) => send('system:procs', list));
  return ready;
}

const isHost = (sender) => !!host && !host.isDestroyed() && sender === host.webContents;
const currentTheme = () => theme;
const getLayout = () => ({ layout, cards });
const boxService = () => boxes;
// Telas ligadas agora (o editor mostra uma linha para cada uma).
const listScreens = () => {
  const primary = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((d, i) => ({
    id: String(d.id), label: d.label || `Tela ${i + 1}`, primary: d.id === primary,
    width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor),
  }));
};
const systemNow = () => system.now();
const getBoxes = () => (boxes && layout && theme ? boxesPayload() : null);

module.exports = {
  startDesktop, applyDesktopTheme, isHost, currentTheme, getLayout, send, boxService, getBoxes,
  setBoxesEnabled, setProfile, raiseStage, lowerStage, focusBox, startBoxSearch, listScreens, systemNow,
  stopSystem: () => { system.stop(); procs.watch(false); }, watchProcs: procs.watch, killProcess: procs.kill,
};
