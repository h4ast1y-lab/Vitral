// Janelas de cartão presas à área de trabalho:
// acrílico do sistema definido na criação, cantos do Windows nos cartões com desfoque,
// recorte arredondado nos sem desfoque, e todas "pertencendo" ao Progman.
// O palco (spec.stage) é a janela transparente que guarda o painel de vidro e o cartão do
// calendário. Quando a agenda abre, é ela mesma que vem para a frente (raise) e depois volta para o
// lugar dela (lower): o painel e o calendário crescem ali, sem cópias numa janela nova.
// Não exige `electron` nem o módulo nativo no topo, para os testes rodarem em Node puro.

const specs = new Map(); // nome -> { rect, radius, blur, clickThrough, stage }
const wins = new Map(); // nome -> BrowserWindow (cartões presos à área de trabalho)
const lifted = new Map(); // nome -> { prev }: palco na frente (agenda aberta) e quem tinha o foco antes
let mode = 'acrylic';

const native = () => require('../native/win32');
// Escala da tela onde a janela está (cada monitor pode ter a sua).
const scaleFactor = (win) => {
  const { screen } = require('electron');
  return (win ? screen.getDisplayMatching(win.getBounds()) : screen.getPrimaryDisplay()).scaleFactor;
};

const usesAcrylic = (spec, glass) => !!spec.blur && glass === 'acrylic';

// Opções de criação da janela de um cartão (usadas no setWindowOpenHandler do anfitrião).
function openOptions(spec, glass = mode) {
  const { x, y, width, height } = spec.rect;
  const base = {
    x, y, width, height,
    frame: false, show: true, skipTaskbar: true, resizable: false, movable: false,
    minimizable: false, maximizable: false, fullscreenable: false, focusable: false,
    hasShadow: false, backgroundColor: '#00000000',
  };
  // O palco recebe o teclado quando a agenda abre (para escrever tarefas e notas). Nasce escondido:
  // só aparece depois de marcado para o Windows nunca ativá-lo sozinho (adopt), senão roubaria o foco.
  if (spec.stage) return { ...base, transparent: true, focusable: true, show: false };
  return usesAcrylic(spec, glass)
    ? { ...base, transparent: false, backgroundMaterial: 'acrylic' }
    : { ...base, transparent: true };
}

function optionsFor(name) {
  const spec = specs.get(name);
  return spec ? openOptions(spec) : null;
}

// mouse: false mantém os cliques como estão (palco na frente, com a agenda aberta).
// O palco não tem recorte: é um retângulo do tamanho da área útil, e trocar a região da janela a cada
// descida faria o Windows redesenhá-la.
function applyShape(win, spec, { mouse = true } = {}) {
  const w32 = native();
  const hwnd = w32.hwndOf(win);
  if (spec.stage) { /* sem recorte */ } else if (usesAcrylic(spec, mode)) w32.setDwmCorner(hwnd, 'round');
  else {
    const sf = scaleFactor(win);
    const [w, h] = win.getSize();
    w32.setRoundRegion(hwnd, w * sf, h * sf, (spec.radius || 0) * sf);
  }
  if (mouse) win.setIgnoreMouseEvents(!!spec.clickThrough);
}

function pin(win) {
  const w32 = native();
  const progman = w32.findProgman();
  if (progman) w32.setOwner(w32.hwndOf(win), progman);
}

// "Minimizar tudo" do Windows (Win+M) minimiza até janelas sem botão de minimizar:
// o cartão volta na hora, sem pegar o foco. onRestored: chamado depois que ele volta.
function keepRestored(win, onRestored) {
  win.on('minimize', () => setTimeout(() => {
    if (win.isDestroyed()) return;
    win.showInactive();
    if (onRestored) onRestored();
  }, 0));
}

// Camadas de baixo para cima: o acrílico do calendário, o palco (painel e cartão do calendário, que
// precisa ficar por cima do próprio acrílico), os outros widgets e as caixas. Dentro de cada camada,
// vale a ordem de abertura. names vai na ordem de abertura.
const LAYERS = { Calendario: 0, Palco: 1 };
const layerOf = (name) => (name.startsWith('caixa:') ? 3 : LAYERS[name] ?? 2);
const stackOrder = (names) => names
  .map((name, i) => ({ name, i }))
  .sort((a, b) => layerOf(a.name) - layerOf(b.name) || a.i - b.i)
  .map((e) => e.name);
// A mesma ordem, de cima para baixo.

// Cartão novo ou que voltou de minimizado fica por cima de tudo. O de baixo vai para o fundo (logo
// acima da área de trabalho: o Windows não deixa passar do Progman, que é o dono) e cada um dos
// outros vai para logo acima do anterior, numa chamada só: nenhum par que já estava na ordem certa
// troca de lugar no caminho (o palco nunca passa por baixo do acrílico do calendário).
// O palco erguido (agenda aberta) fica de fora.
function restack() {
  const w32 = native();
  const alive = [...wins].filter(([name, w]) => !w.isDestroyed() && !lifted.has(name)).map(([name]) => name);
  let below = null;
  for (const name of stackOrder(alive)) {
    const hwnd = w32.hwndOf(wins.get(name));
    if (below === null) w32.sendToBottom(hwnd);
    else w32.placeAbove(hwnd, below);
    below = hwnd;
  }
}

let restackTimer = null;
function scheduleRestack() {
  clearTimeout(restackTimer);
  restackTimer = setTimeout(restack, 100);
}

// Guarda a janela no fim da ordem de abertura. Um Map.set num nome que já existe mantém a posição
// antiga: uma caixa reaberta ficaria "embaixo" na conta do restack e podia acabar sob um widget.
function remember(map, name, win) {
  map.delete(name);
  map.set(name, win);
}

// Chamado no did-create-window: prende a janela e aplica cantos e cliques.
function adopt(win, name) {
  remember(wins, name, win);
  win.on('closed', () => {
    if (wins.get(name) !== win) return;
    wins.delete(name);
    lifted.delete(name);
  });
  keepRestored(win, scheduleRestack);
  const spec = specs.get(name);
  const w32 = native();
  if (spec?.stage) w32.setNoActivate(w32.hwndOf(win), true);
  // Numa tela com outra escala, o Windows pode abrir a janela no tamanho errado: o lugar é reafirmado.
  if (spec && name.startsWith('tela:')) win.setBounds(spec.rect);
  pin(win);
  if (spec) applyShape(win, spec);
  if (spec?.stage) {
    // Já no lugar certo da pilha antes de aparecer: nem por um instante na frente das janelas.
    restack();
    win.showInactive();
  }
  scheduleRestack();
}

// Se a agenda perder o foco e o anfitrião não devolver o palco (um erro no meio do caminho), ele
// volta sozinho: uma janela que cobre a tela e pega os cliques não pode ficar na frente.
const rescued = new WeakSet();
function rescueOnBlur(name, win) {
  if (rescued.has(win)) return;
  rescued.add(win);
  let timer = null;
  win.on('blur', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (lifted.has(name) && !win.isDestroyed() && !win.isFocused()) lower(name);
    }, 5000);
  });
  win.on('focus', () => clearTimeout(timer));
}

// A agenda abriu: o palco solta da área de trabalho, vem para a frente, passa a pegar os cliques
// e recebe o teclado. Guarda quem tinha o foco, para devolver no fim.
function raise(name) {
  const win = wins.get(name);
  if (!win || win.isDestroyed()) return false;
  const w32 = native();
  const hwnd = w32.hwndOf(win);
  if (!lifted.has(name)) lifted.set(name, { prev: w32.foreground() });
  w32.setOwner(hwnd, 0);
  w32.setNoActivate(hwnd, false);
  win.setIgnoreMouseEvents(false);
  win.moveTop();
  win.focus();
  rescueOnBlur(name, win);
  return true;
}

// A agenda fechou (a animação já terminou): o foco volta para quem tinha antes (ou para a área de
// trabalho) e o palco volta para o lugar dele na pilha, deixando os cliques passarem de novo.
function lower(name) {
  const info = lifted.get(name);
  lifted.delete(name);
  const win = wins.get(name);
  if (!win || win.isDestroyed()) return;
  const w32 = native();
  const hwnd = w32.hwndOf(win);
  if (win.isFocused()) {
    const prev = info?.prev;
    const back = prev && prev !== hwnd && w32.isShown(prev) ? prev : w32.findProgman();
    if (back) w32.activate(back);
  }
  w32.setNoActivate(hwnd, true);
  pin(win);
  const spec = specs.get(name);
  if (spec) applyShape(win, spec);
  restack();
}

// Registra ou atualiza um cartão. Antes de abrir: guarda as opções; depois: reposiciona.
function setCard(name, spec) {
  const next = { ...(specs.get(name) || {}), ...spec };
  specs.set(name, next);
  const win = wins.get(name);
  if (win && !win.isDestroyed()) {
    win.setBounds(next.rect);
    applyShape(win, next, { mouse: !lifted.has(name) });
  }
}

function forgetCard(name) {
  specs.delete(name);
}

// O desenho dos cartões caiu: as janelas antigas ficariam vazias na tela, embaixo das novas.
function closeAll() {
  for (const win of wins.values()) if (!win.isDestroyed()) win.destroy();
  wins.clear();
  lifted.clear();
}

const setMode = (m) => { mode = m; };

// Quando o Explorador reinicia, o Progman muda de identificador e os cartões soltam.
function createRepinner({ findProgman, repin }) {
  let last;
  return {
    tick() {
      const h = findProgman();
      if (h == null) return;
      if (last !== undefined && h !== last) repin(h);
      last = h;
    },
  };
}

function repinAll() {
  for (const [name, win] of wins) {
    if (win.isDestroyed() || lifted.has(name)) continue;
    pin(win);
    const spec = specs.get(name);
    if (spec) applyShape(win, spec);
  }
}

let repinTimer = null;
// onRestart: chamado depois de prender os cartões de novo (o Explorador reiniciou).
function startRepinLoop(onRestart) {
  if (repinTimer) return;
  const repin = () => {
    repinAll();
    if (onRestart) onRestart();
  };
  const r = createRepinner({ findProgman: () => native().findProgman(), repin });
  r.tick();
  repinTimer = setInterval(() => r.tick(), 5000);
}

// A janela de um cartão (para ancorar menus).
const windowOf = (name) => { const w = wins.get(name); return w && !w.isDestroyed() ? w : undefined; };

module.exports = {
  keepRestored, stackOrder, remember, windowOf, openOptions, optionsFor, adopt, setCard, forgetCard,
  closeAll, raise, lower, setMode, createRepinner, startRepinLoop, repinAll,
};
