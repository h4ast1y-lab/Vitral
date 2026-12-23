// Anfitrião invisível: abre uma janela por cartão (window.open, mesmo processo) e desenha
// o conteúdo de cada uma. O processo principal decide posição, tamanho e tipo de vidro.
import { rgba, textOn, cssFont } from '../shared/color.mjs';
import * as lateral from './widgets/lateral.mjs';
import * as relogio from './widgets/relogio.mjs';
import * as calendario from './widgets/calendario.mjs';
import * as saudacao from './widgets/saudacao.mjs';
import * as galeria from './widgets/galeria.mjs';
import * as player from './widgets/player.mjs';
import * as caixa from './widgets/caixa.mjs';
import * as palco from './widgets/palco.mjs';
import * as sistema from './widgets/sistema.mjs';
import * as agenda from './agenda.mjs';
import * as tarefas from './tarefas.mjs';
import { esconder, montar } from './enxame.mjs';

// O painel de vidro e o cartão do calendário são desenhados no palco; a janela "Calendario" é só o
// acrílico e o clique, por baixo dele.
const WIDGETS = {
  Palco: palco,
  Lateral: lateral,
  Relogio: relogio,
  Calendario: calendario,
  Saudacao: saudacao,
  Galeria: galeria,
  Player: player,
};

const api = window.vitral;
const open = new Map(); // nome -> { win, glass, timers, media, agenda, system }
let current = null; // { theme, glassMode, cards, layout, profile }
let turn = 0; // conta os temas aplicados: a caixa só é redesenhada quando algo dela mudou
let stage = null; // elementos do palco (palco.mjs): painel, cartão do calendário, escurecimento
let profile = null; // { name, photo }: chega junto com o tema e também sozinho, quando muda
let lastMedia = null;
let lastSystem = null; // desempenho do computador (painel das outras telas)
// Janelas das outras telas ('tela:<id>'): o painel do sistema.
const widgetOf = (name) => (name.startsWith('tela:') ? sistema : WIDGETS[name]);
let queue = Promise.resolve();

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- abertura (enxame.mjs) ----------
// Só quando o Vitral inicia: cada cartão nasce escondido e, quando param de chegar cartões, o
// enxame passa desenhando um por um, da esquerda para a direita. Depois disso, nada muda.
let abertura = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let aberturaTimer = 0;
function aberturaEsperar(doc) {
  if (!abertura) return;
  esconder(doc);
  clearTimeout(aberturaTimer);
  aberturaTimer = setTimeout(aberturaComecar, 700);
}
function aberturaComecar() {
  abertura = false;
  const c = current?.theme?.colors || {};
  const cores = [c.accent || '#8b7cf6', '#5ec8f2', '#f2a7c8'];
  const largura = window.screen.availWidth || 1920;
  for (const { win } of open.values()) {
    const doc = !win.closed && win.document;
    if (!doc?.body?.classList.contains('montando')) continue;
    const meio = win.screenX + win.innerWidth / 2;
    montar(doc, { atraso: Math.round(Math.max(0, Math.min(1, meio / largura)) * 1100), cores });
  }
}

async function closeCard(name) {
  const entry = open.get(name);
  if (!entry) return;
  open.delete(name);
  entry.timers.forEach(clearInterval);
  entry.cleanup?.forEach((fn) => fn());
  if (!entry.win.closed) entry.win.close();
  // O nome da janela só fica livre depois que ela fecha de fato.
  for (let i = 0; i < 50 && !entry.win.closed; i++) await wait(20);
}

// Abre a janela e espera a página carregar. Se o "load" não vier (janela que falhou), segue em
// 5 s: a fila de desenho não pode travar, senão nenhum cartão nem caixa se atualiza mais.
function openCard(name, spec) {
  return new Promise((resolve) => {
    const r = spec.rect;
    const win = window.open('card.html', name, `left=${r.x},top=${r.y},width=${r.width},height=${r.height}`);
    if (!win) return resolve(null);
    const entry = { win, glass: current.glassMode, timers: [], media: [], agenda: [], system: [] };
    open.set(name, entry);
    const done = () => { clearTimeout(timer); resolve(entry); };
    const timer = setTimeout(done, 5000);
    win.addEventListener('load', done, { once: true });
  });
}

// Cor de fundo de cada cartão. Com acrílico, o Windows já desfoca e clareia/escurece:
// a película só dá o tom do tema. Sem acrílico, a película fica mais opaca para ler bem.
// O palco é transparente (desenha o painel e o cartão do calendário por dentro) e a janela do
// calendário só mostra o acrílico, sem borda: a cor do cartão vem do palco, por cima dela. Sem
// acrílico, ela fica quase invisível, mas ainda pega o clique.
function look(name, theme, acrylic) {
  const c = theme.colors;
  const alpha = c.glassAlpha / 255;
  const solid = (a) => (acrylic ? a : Math.min(1, a + (1 - a) * 0.55));
  const edge = rgba(c.glass, Math.min(255, c.glassAlpha + 70) / 255);
  if (name === 'Palco') return { bg: 'transparent', edge: null };
  if (name === 'Calendario') return { bg: acrylic ? 'transparent' : 'rgba(0, 0, 0, .004)', edge: null };
  if (name === 'Player') return { bg: rgba('#ffffff', solid(0.55)), edge };
  // Painel das outras telas: o mesmo vidro do painel da tela principal.
  if (name.startsWith('tela:')) return { bg: rgba(c.glass, alpha), edge };
  return { bg: rgba(c.glass, solid(alpha)), edge };
}

// Desenha uma janela: fundo de vidro do tema e o conteúdo do widget (ou da caixa). Devolve se desenhou.
function paint(name, spec, widget, extra = {}) {
  const entry = open.get(name);
  const { theme, glassMode, layout } = current;
  if (!entry || !spec || entry.win.closed || !entry.win.document?.body) return false;
  entry.timers.forEach(clearInterval);
  entry.timers = [];
  entry.cleanup?.forEach((fn) => fn());
  entry.cleanup = [];
  entry.media = [];
  entry.agenda = [];
  entry.system = [];

  const doc = entry.win.document;
  const c = theme.colors;
  const vars = {
    '--font': cssFont(theme.fonts.text, 'Segoe UI Variable Display'),
    '--font-clock': cssFont(theme.fonts.clock, 'Consolas'),
    '--text': c.text,
    '--text-soft': rgba(c.text, 0.67),
    '--accent': c.accent,
    '--accent-text': textOn(c.accent),
    '--card-text': c.cardText,
    '--card-text-soft': rgba(c.cardText, 0.6),
    '--card-text-line': rgba(c.cardText, 0.47),
    '--chip': rgba(c.text, 0.1),
    '--accent-soft': rgba(c.accent, 0.22),
  };
  for (const [k, v] of Object.entries(vars)) doc.documentElement.style.setProperty(k, v);

  const acrylic = spec.blur && glassMode === 'acrylic';
  const { bg, edge } = look(name, theme, acrylic);
  const card = doc.createElement('div');
  card.className = 'card';
  card.style.background = bg;
  if (!acrylic && edge) {
    // Sem acrílico a janela é recortada com cantos grandes; a borda acompanha o recorte.
    card.style.borderRadius = `${spec.radius}px`;
    card.style.border = `1.5px solid ${edge}`;
  }
  // Conteúdo no tamanho em que foi desenhado, escalado para a tela e para o tamanho escolhido no tema.
  const scale = (spec.layoutScale ?? layout.scale) * (spec.contentScale ?? 1);
  const content = doc.createElement('div');
  content.className = 'content';
  content.style.width = `${Math.round(spec.rect.width / scale)}px`;
  content.style.height = `${Math.round(spec.rect.height / scale)}px`;
  content.style.transform = `scale(${scale})`;
  card.append(content);
  doc.body.replaceChildren(card);
  aberturaEsperar(doc);

  const ctx = {
    api: api.desktop,
    media: api.media,
    layout,
    every(ms, fn) {
      fn();
      entry.timers.push(setInterval(fn, ms));
    },
    onMedia(fn) {
      entry.media.push(fn);
      if (lastMedia) fn(lastMedia);
    },
    // Tarefas, lembretes ou notas mudaram (o calendário pequeno redesenha os pontinhos).
    onAgenda(fn) {
      entry.agenda.push(fn);
    },
    // Processos (detalhe do painel do sistema): fn recebe a lista a cada 2 s até a função devolvida
    // ser chamada (ou o cartão ser redesenhado).
    watchProcs(fn) {
      const off = watchProcs(fn);
      entry.cleanup.push(off);
      return off;
    },
    killProcess: (name) => api.desktop.killProcess(name),
    // Desempenho do computador (a cada 2 s, enquanto alguma tela mostra o painel).
    onSystem(fn) {
      entry.system.push(fn);
      if (lastSystem) fn(lastSystem);
    },
    openAgenda: (day) => openAgenda(day),
    // Clique numa imagem da galeria: a função escolhida para aquela posição no editor.
    galleryAction: (action, img) => {
      if (action === 'tarefas') openTasks(img);
      else if (action === 'leitor') api.desktop.openReader();
      else if (action === 'atelie') api.desktop.openAtelie();
      else api.desktop.openGallery();
    },
    // Mouse em cima da janela do calendário: acende o cartão, que fica no palco.
    hoverCalendar: (on) => { if (!agenda.isOpen()) stage?.mini.classList.toggle('hover', on); },
    onStage: (s) => { stage = s; },
    spec,
    glassMode,
    profile: profile || { name: 'Você', photo: null },
    ...extra,
  };
  try {
    widget.render(content, theme, ctx);
  } catch (e) {
    console.error(`Widget ${name}: ${e.message}`);
  }
  return true;
}

const isBox = (name) => name.startsWith('caixa:');
const stale = (entry, glass) => entry.glass !== glass || entry.win.closed;

async function apply(payload) {
  // O palco vai ser redesenhado (ou fechado): uma agenda aberta nele fecha antes, na hora.
  await agenda.dismiss();
  await tarefas.dismiss();
  current = payload;
  turn++;
  if (payload.profile) profile = payload.profile;
  const want = payload.cards || {};
  let opened = false;
  for (const [name, entry] of [...open]) {
    if (!isBox(name) && (!want[name] || stale(entry, payload.glassMode))) await closeCard(name);
  }
  for (const [name, spec] of Object.entries(want)) {
    const widget = widgetOf(name);
    if (!widget) continue;
    if (!open.has(name)) {
      await openCard(name, spec);
      opened = true;
    }
    paint(name, spec, widget);
  }
  if (Object.keys(want).some((n) => n.startsWith('tela:')) && !lastSystem) {
    api.desktop.systemNow().then((st) => { if (st && !lastSystem) onSystem(st); }, () => {});
  }
  // Janela aberta depois fica por cima: as caixas são reabertas para continuar acima dos widgets.
  if (boxesData) await applyBoxes(boxesData, opened);
}

// ---------- caixas ----------
let boxesData = null; // { boxes, items, cards, cell }
let dragging = null; // item sendo arrastado entre janelas
const drag = { get: () => dragging, set: (v) => { dragging = v; } };

// Ícones já pedidos ficam guardados aqui, para redesenhar uma caixa sem piscar: o que já chegou é
// usado na hora (knownIcon), sem esperar outra resposta do processo principal. Arquivo alterado
// (mtime) pede o ícone de novo, e o de antes continua valendo até o novo chegar.
const icons = new Map(); // id -> { promise, src, mtime } (src: undefined enquanto não chega; null sem ícone)
const boxApi = {
  ...api.desktop,
  itemIcon(id) {
    const mtime = boxesData?.items[id]?.mtime;
    const old = icons.get(id);
    if (old && old.mtime === mtime) return old.promise;
    const entry = { src: old?.src || undefined, mtime };
    entry.promise = api.desktop.itemIcon(id).then(
      (src) => { entry.src = src || null; return entry.src; },
      () => { if (icons.get(id) === entry) icons.delete(id); return null; }, // falhou: na próxima vez pede de novo
    );
    icons.set(id, entry);
    return entry.promise;
  },
  // Sem ícone até agora, mas o arquivo mudou: vale perguntar de novo (undefined).
  knownIcon(id) {
    const e = icons.get(id);
    return e?.src === null && e.mtime !== boxesData?.items[id]?.mtime ? undefined : e?.src;
  },
};

// Busca nas caixas: uma só para todas. A caixa onde se digita (boxId) recebe o teclado; o texto
// filtra os ícones de todas as caixas. Cada caixa desenhada se inscreve com watch (a última pintura
// de cada uma substitui a anterior).
const searchWatchers = new Map(); // id da caixa -> fn({ boxId, query })
const boxSearch = (() => {
  let boxId = null;
  let query = '';
  const notify = () => {
    for (const fn of searchWatchers.values()) {
      try { fn({ boxId, query }); } catch (e) { console.error(`Busca nas caixas: ${e.message}`); }
    }
  };
  const api_ = {
    state: () => ({ boxId, query }),
    watch(id, fn) {
      searchWatchers.set(id, fn);
      fn({ boxId, query });
    },
    async start(id) {
      if (boxId === id) return;
      if (boxId) await api_.end();
      boxId = id;
      notify();
      // A caixa vem para a frente e passa a aceitar o teclado; só então o campo pode receber o foco.
      const ok = await api.desktop.focusBox(id, true).catch(() => false);
      if (!ok && boxId === id) { boxId = null; query = ''; }
      notify();
    },
    set(q) {
      query = String(q || '');
      notify();
    },
    async end() {
      const id = boxId;
      if (!id) return;
      boxId = null;
      query = '';
      notify();
      await api.desktop.focusBox(id, false).catch(() => {});
    },
  };
  return api_;
})();
api.desktop.onBoxSearch?.((id) => enqueue(async () => {
  if (boxesData?.boxes.some((b) => b.id === id)) await boxSearch.start(id);
}));

async function applyBoxes(data, reopen = false) {
  boxesData = data;
  for (const id of searchWatchers.keys()) if (!data.boxes.some((b) => b.id === id)) searchWatchers.delete(id);
  if (boxSearch.state().boxId && !data.boxes.some((b) => b.id === boxSearch.state().boxId)) await boxSearch.end();
  for (const id of icons.keys()) if (!data.items[id]) icons.delete(id);
  if (!current?.theme) return;
  for (const [name, entry] of [...open]) {
    if (isBox(name) && (reopen || !data.cards[name] || stale(entry, current.glassMode))) await closeCard(name);
  }
  for (const box of data.boxes) {
    const name = `caixa:${box.id}`;
    const spec = data.cards[name];
    if (!spec) continue;
    if (!open.has(name)) await openCard(name, spec);
    const entry = open.get(name);
    if (!entry) continue;
    // Nada mudou nesta caixa: fica como está (a rolagem, o ícone escolhido e a busca continuam).
    const { width, height } = spec.rect;
    const drawn = JSON.stringify([turn, { ...spec, rect: { width, height } }, box, box.items.map((id) => data.items[id] || null), data.cell]);
    if (entry.drawn === drawn) continue;
    const turned = entry.collapsed !== undefined && entry.collapsed !== box.collapsed;
    const view = caixa.keepView(entry.win.document);
    if (!paint(name, spec, caixa, { api: boxApi, box, items: data.items, cell: data.cell, drag, search: boxSearch, turned })) continue;
    caixa.restoreView(entry.win.document, view);
    entry.drawn = drawn;
    entry.collapsed = box.collapsed;
  }
}

const enqueue = (fn) => {
  queue = queue.then(fn).catch((e) => console.error(`Área de trabalho: ${e.message}`));
};
// Na primeira vez que o tema chega (Vitral abrindo), as tarefas do dia esperam a abertura terminar.
let firstTheme = true;
api.desktop.onTheme((payload) => enqueue(async () => {
  await apply(payload);
  if (firstTheme) {
    firstTheme = false;
    setTimeout(() => enqueue(() => tasksAuto()), 7000);
  }
}));
api.desktop.onBoxes((data) => enqueue(() => applyBoxes(data)));

// Nome ou foto mudaram no editor: só a saudação é redesenhada.
api.desktop.onProfile((p) => enqueue(() => {
  profile = p;
  if (current?.cards?.Saudacao) paint('Saudacao', current.cards.Saudacao, WIDGETS.Saudacao);
}));

// ---------- agenda (calendário grande) ----------
// Janelas que ficam acima do palco na área de trabalho (widgets e caixas), em pixels da tela de
// referência: quando o palco sobe para abrir a agenda, o painel ganha furos no lugar delas.
function stageHoles() {
  const L = current?.layout;
  if (!L) return [];
  const acrylic = current.glassMode === 'acrylic';
  const out = [];
  const add = (name, spec) => {
    if (!spec?.rect || !open.has(name)) return;
    const r = spec.rect;
    const radius = spec.blur && acrylic ? 8 : spec.radius || 0; // 8: cantos do Windows no acrílico
    out.push({
      x: (r.x - L.origin.x) / L.scale,
      y: (r.y - L.origin.y) / L.scale,
      width: r.width / L.scale,
      height: r.height / L.scale,
      radius: radius / L.scale,
    });
  };
  for (const [name, spec] of Object.entries(current.cards || {})) {
    if (name !== 'Palco' && name !== 'Calendario' && !name.startsWith('tela:')) add(name, spec);
  }
  for (const [name, spec] of Object.entries(boxesData?.cards || {})) add(name, spec);
  return out;
}

async function openAgenda(day) {
  if (!current?.theme) return;
  if (tarefas.isOpen()) await tarefas.close();
  const win = open.get('Palco')?.win;
  if (!stage || !win || win.closed || stage.doc !== win.document) return;
  agenda.open({ api: api.desktop, theme: current.theme, day, stage, holes: stageHoles });
}
api.desktop.onAgendaOpen((day) => openAgenda(day)); // clique no aviso de um lembrete
api.desktop.onAgendaChanged(() => {
  for (const entry of open.values()) entry.agenda.forEach((fn) => fn());
  tarefas.changed();
});

// ---------- tarefas do dia ----------
const isoToday = () => {
  const t = new Date();
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
};

// img: a imagem da galeria clicada (a cópia dela voa até o lugar da agenda). Sem ela, abre do meio.
// Cumprida com true quando o bloco apareceu: o dia conta como mostrado (aberto pela galeria ou sozinho),
// e ele não abre sozinho de novo hoje.
async function openTasks(img) {
  const shown = await showTasks(img);
  if (shown) await api.desktop.tasksShown(isoToday()).catch(() => {});
  return shown;
}

function showTasks(img) {
  if (!current?.theme || agenda.isOpen() || tarefas.isOpen()) return;
  const win = open.get('Palco')?.win;
  if (!stage || !win || win.closed || stage.doc !== win.document) return;
  const L = current.layout;
  // O mesmo lugar e tamanho da agenda do calendário (o vidro maior cresce em volta, como nela).
  const target = { ...stage.palco.agenda.card };
  let from = null;
  const gal = open.get('Galeria');
  if (img && gal && img.ownerDocument === gal.win.document && current.cards.Galeria) {
    const r = img.getBoundingClientRect();
    const g = current.cards.Galeria.rect;
    from = {
      img,
      src: img.currentSrc || img.src,
      rect: {
        x: (g.x + r.left - L.origin.x) / L.scale,
        y: (g.y + r.top - L.origin.y) / L.scale,
        width: r.width / L.scale,
        height: r.height / L.scale,
      },
      radius: (22 * (r.width / 172)) / L.scale,
    };
  }
  return tarefas.open({ api: api.desktop, theme: current.theme, stage, target, from, holes: stageHoles });
}

// A imagem da galeria ligada às tarefas (a primeira com essa função), se estiver na tela.
function tasksImage() {
  const i = (current?.theme?.galleryActions || []).indexOf('tarefas');
  const doc = open.get('Galeria')?.win?.document;
  return i >= 0 && doc ? doc.querySelectorAll('.galeria img')[i] || null : null;
}

// Primeira vez do dia: abre sozinho (o processo principal decide; openTasks marca o dia só quando o
// bloco abriu mesmo, senão tenta de novo na próxima vez que a tela aparecer).
async function tasksAuto() {
  if (agenda.isOpen() || tarefas.isOpen()) return;
  if (!(await api.desktop.tasksAutoOpen(isoToday()).catch(() => false))) return;
  await openTasks(tasksImage());
}
api.desktop.onTasksOpen(() => enqueue(() => tasksAuto()));

// Quem está olhando a lista de processos. A coleta (pesada) só roda enquanto alguém olha.
const procWatchers = new Set();
let lastProcs = null;
function watchProcs(fn) {
  procWatchers.add(fn);
  if (procWatchers.size === 1) api.desktop.procsWatch(true).catch(() => {});
  if (lastProcs) fn(lastProcs);
  let done = false;
  return () => {
    if (done) return;
    done = true;
    procWatchers.delete(fn);
    if (!procWatchers.size) { lastProcs = null; api.desktop.procsWatch(false).catch(() => {}); }
  };
}
api.desktop.onProcs((list) => {
  if (!procWatchers.size) return;
  lastProcs = list;
  procWatchers.forEach((fn) => fn(list));
});

function onSystem(st) {
  lastSystem = st;
  for (const entry of open.values()) entry.system.forEach((fn) => fn(st));
}
api.desktop.onSystem(onSystem);

api.media.onChange((np) => {
  lastMedia = np;
  for (const entry of open.values()) entry.media.forEach((fn) => fn(np));
});
api.media.now().then((np) => {
  if (lastMedia) return;
  lastMedia = np;
  for (const entry of open.values()) entry.media.forEach((fn) => fn(np));
});
