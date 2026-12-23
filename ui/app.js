// Editor de temas. As contas de lugar e tamanho (desktopLayout.js), as cores e o calendário são os
// mesmos da área de trabalho: a prévia mostra o que vai aparecer na tela.
import { rgba, textOn, cssFont } from './shared/color.mjs';
import { monthGrid, monthName, clockText, dateText, greeting } from './shared/time.mjs';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const api = window.vitral;

const state = {
  status: null, themes: [], wallpapers: [], cur: null, selId: null, dirty: false, boxes: null,
  profile: { name: 'Você', photo: null },
  wpTarget: 'todos', // aba Papel de parede: 'todos' ou o número do monitor ("0", "1"...)
  screenList: [],
};
const view = window.boxesView;
const L = window.desktopLayout; // as mesmas contas de lugar e tamanho da área de trabalho

// encodeURIComponent deixa ' ( ) passarem, e eles quebram um url('...') do CSS (pasta "O'Brien").
const fileUrl = (p) => (p ? `vfile://local/${encodeURIComponent(p).replace(/['()]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}` : '');
// O papel de parede que representa o tema: o de todos os monitores ou o do primeiro monitor.
const wpKeys = (t) => Object.keys(t.wallpapers || {}).sort((a, b) => a - b);
const themeWp = (t) => t.wallpaper || (t.wallpapers || {})[wpKeys(t)[0]] || null;
function wpSummary(t) {
  const n = wpKeys(t).length + (t.wallpaper ? 1 : 0);
  return n > 1 ? `${n} papéis de parede` : themeWp(t)?.title || 'sem papel de parede';
}
const bgImage = (url) => (url ? `background-image:url('${url}');` : '');
// Ícone de um site: o mesmo arquivo guardado que a barra lateral da área de trabalho usa. Um que não
// veio (sem internet) não fica guardado: a janela do editor só se esconde, e ele nunca mais viria.
const icons = new Map();
const siteIcon = (url) => {
  const key = String(url || '').trim();
  if (!icons.has(key)) {
    icons.set(key, api.siteIcon(key).catch(() => null).then((src) => {
      if (!src) icons.delete(key);
      return src;
    }));
  }
  return icons.get(key);
};
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const PRESETS = [
  { name: 'Vidro claro', colors: { accent: '#8b7cf6', glass: '#ffffff', glassAlpha: 70, text: '#1e1e2a', card: '#1c1c22', cardText: '#ffffff' } },
  { name: 'Vidro escuro', colors: { accent: '#5ec8f2', glass: '#12121c', glassAlpha: 130, text: '#f4f4fa', card: '#0d0d14', cardText: '#e8e8f4' } },
  { name: 'Sakura', colors: { accent: '#f28bb5', glass: '#fff0f6', glassAlpha: 80, text: '#3a2230', card: '#3a2230', cardText: '#ffe6f0' } },
  { name: 'Menta', colors: { accent: '#3fbf8f', glass: '#eafff6', glassAlpha: 70, text: '#123329', card: '#123329', cardText: '#e6fff4' } },
];

// Um pedido ao Vitral que falhou sem ninguém tratando (trocar o nome de uma caixa, guardar o perfil...)
// aparece no rodapé, em vez de parecer que deu certo.
window.addEventListener('unhandledrejection', (e) => showLog([{ ok: false, text: e.reason?.message || String(e.reason) }]));

// ---------------- início ----------------
// Ouvintes registrados já ao carregar a página: o menu de uma caixa pode abrir o editor e mandar o
// pedido antes do init() terminar; ele espera aqui em vez de se perder.
let started = null;
const whenReady = (fn) => (...args) => started.then(() => fn(...args), () => {});
api.onOpenTab(whenReady((r) => openTab(r)));
api.onApplied(whenReady(({ id, steps }) => { state.status.activeTheme = id; renderList(); showLog(steps); }));

async function init() {
  state.status = await api.status();
  renderChips();
  const wp = await api.wallpapers();
  state.wallpapers = wp.items;
  state.screenList = await api.screens().catch(() => []);
  state.themes = await api.themes.list();
  if (!state.themes.length) await createStarterThemes();
  setupIconSize();
  bindProfile();
  setProfile(await api.profile.get());
  select(state.status.activeTheme && state.themes.some((t) => t.id === state.status.activeTheme)
    ? state.status.activeTheme : state.themes[0].id);
  renderPresets();
  bindForm();
  bindArrange();
  bindScreens();
  new ResizeObserver(([e]) => {
    $('#preview').style.setProperty('--preview-scale', e.contentRect.width / L.REF.width);
  }).observe($('#preview'));
  setInterval(renderClock, 15000);
  api.media.onChange(renderMedia);
  renderMedia(await api.media.now());
  // Voltando para a janela, as caixas podem ter mudado na área de trabalho (sem perder um nome sendo digitado).
  window.addEventListener('focus', () => { if (!document.activeElement?.closest('#boxList')) loadBoxes(); });
  // Um vídeo ou imagem que você acabou de pôr no Wallpaper Engine aparece ao voltar para a janela.
  window.addEventListener('focus', reloadWallpapers);
  await loadBoxes();
}

async function createStarterThemes() {
  const base = await api.themes.defaults();
  const mine = state.wallpapers.find((w) => w.source === 'meus') || state.wallpapers[0];
  const space = state.wallpapers.find((w) => /deep space/i.test(w.title)) || state.wallpapers[1];
  const pick = (w) => (w ? { projectFile: w.projectFile, title: w.title, preview: w.preview } : null);
  await api.themes.save({ ...base, name: 'Vidro claro', wallpaper: pick(mine), colors: { ...PRESETS[0].colors, accent: '#3fa36b' } });
  await api.themes.save({ ...base, name: 'Noite estrelada', wallpaper: pick(space), colors: PRESETS[1].colors });
  state.themes = await api.themes.list();
}

function renderChips() {
  const s = state.status;
  $('#chips').innerHTML = [
    [s.wallpaperEngine, 'Wallpaper Engine'],
    [s.rainmeter.installed, 'Rainmeter'],
  ].map(([ok, n]) => `<span class="chip ${ok ? 'ok' : ''}">${n}${ok ? '' : ' não encontrado'}</span>`).join('');
}

// ---------------- lista de temas ----------------
// A lista só é refeita quando algo dela muda: escolher outro tema troca só a marca (as linhas são as
// mesmas, e o fundo delas muda com a transição do CSS).
let listHtml = null;
function renderList() {
  const html = state.themes.map((t) => `
    <li data-id="${esc(t.id)}">
      <div class="thumb" style="${bgImage(fileUrl(themeWp(t)?.preview))}--glass:${rgba(t.colors.glass, t.colors.glassAlpha / 255)}"></div>
      <div class="info">
        <div class="name">${esc(t.name)}</div>
        <div class="meta"><span class="dot" style="background:${esc(t.colors.accent)}"></span><span class="wp-title">${esc(wpSummary(t))}</span></div>
        ${t.id === state.status.activeTheme ? '<div class="badge">● em uso</div>' : ''}
      </div>
    </li>`).join('');
  if (html !== listHtml) {
    listHtml = html;
    $('#themeList').innerHTML = html;
    $$('#themeList li').forEach((li) => li.addEventListener('click', () => {
      if (state.dirty && !confirm('Há alterações não salvas neste tema. Descartar?')) return;
      select(li.dataset.id);
    }));
  }
  $$('#themeList li').forEach((li) => li.classList.toggle('sel', li.dataset.id === state.selId));
}

function select(id) {
  const t = state.themes.find((x) => x.id === id);
  if (!t) return;
  state.selId = id;
  state.cur = structuredClone(t);
  state.dirty = false;
  renderList();
  fillForm();
  renderPreview();
}

// ---------------- formulário ----------------
function fillForm() {
  const t = state.cur;
  $('#fName').value = t.name;
  $('#fClock').value = t.clock24 === false ? '12' : '24';
  $('#fSearch').value = t.searchUrl;
  $('#fGallery').value = t.galleryFolder || '';
  renderGalleryActions();
  $('#cAccent').value = t.colors.accent;
  $('#cGlass').value = t.colors.glass;
  $('#cAlpha').value = t.colors.glassAlpha;
  $('#cAlphaOut').value = `${Math.round((t.colors.glassAlpha / 255) * 100)}% opaco`;
  $('#cText').value = t.colors.text;
  $('#cCard').value = t.colors.card;
  $('#cCardText').value = t.colors.cardText;
  $('#fMode').value = t.rainmeter.mode;
  renderIconSize();
  renderLayouts();
  $('#btnDelete').disabled = !t.id;
  renderWallpapers();
  renderToggles();
  renderScreens();
  renderLinks();
}

// O select mostrava o primeiro layout como escolhido mesmo com o tema sem layout nenhum: aplicar
// escondia os widgets e não carregava nada. Agora "Nenhum" aparece de verdade, e um layout que
// sumiu do Rainmeter continua visível (marcado), em vez de trocar sozinho por outro.
function renderLayouts() {
  const cur = state.cur.rainmeter.layout || '';
  const layouts = state.status.rainmeter.layouts;
  const opts = [['', 'Nenhum (só esconde os widgets)'], ...layouts.map((l) => [l, l])];
  if (cur && !layouts.includes(cur)) opts.push([cur, `${cur} (não encontrado)`]);
  $('#fLayout').innerHTML = opts.map(([v, label]) => `<option value="${esc(v)}">${esc(label)}</option>`).join('');
  $('#fLayout').value = cur;
}

// Funções das imagens da galeria, pela posição (a galeria mostra as 4 mais recentes da pasta).
const GALLERY_ACTIONS = [['pasta', 'Abrir a pasta'], ['tarefas', 'Rotina da semana'], ['leitor', 'Leitor de PDF'], ['atelie', 'Ateliê de Escrita']];
const GALLERY_SLOTS = ['1ª imagem (em cima, à esquerda)', '2ª imagem (em cima, à direita)', '3ª imagem (embaixo, à esquerda)', '4ª imagem (embaixo, à direita)'];
function renderGalleryActions() {
  const t = state.cur;
  const acts = t.galleryActions || ['tarefas', 'leitor', 'atelie', 'pasta'];
  $('#galFuncs').innerHTML = GALLERY_SLOTS.map((label, i) => `
    <label>${label}<select data-i="${i}">${GALLERY_ACTIONS.map(([v, l]) => `<option value="${v}" ${acts[i] === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`).join('');
  $$('#galFuncs select').forEach((sel) => sel.addEventListener('change', () => {
    const next = [...(state.cur.galleryActions || acts)];
    next[Number(sel.dataset.i)] = sel.value;
    state.cur.galleryActions = next;
    changed();
  }));
  $('#fTasksAuto').checked = t.tasksAutoOpen !== false;
}

function changed() {
  state.dirty = true;
  renderPreview();
}

function bindForm() {
  $$('#tabs button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
  const bind = (sel, fn, ev = 'input') => $(sel).addEventListener(ev, (e) => { fn(e.target.value); changed(); });
  bind('#fName', (v) => (state.cur.name = v));
  bind('#fClock', (v) => (state.cur.clock24 = v === '24'), 'change');
  bind('#fSearch', (v) => (state.cur.searchUrl = v));
  bind('#fGallery', (v) => (state.cur.galleryFolder = v));
  bind('#cAccent', (v) => (state.cur.colors.accent = v));
  bind('#cGlass', (v) => (state.cur.colors.glass = v));
  bind('#cAlpha', (v) => {
    state.cur.colors.glassAlpha = Number(v);
    $('#cAlphaOut').value = `${Math.round((v / 255) * 100)}% opaco`;
  });
  bind('#cText', (v) => (state.cur.colors.text = v));
  bind('#cCard', (v) => (state.cur.colors.card = v));
  bind('#cCardText', (v) => (state.cur.colors.cardText = v));
  bind('#fMode', (v) => { state.cur.rainmeter.mode = v; renderToggles(); }, 'change');
  bind('#fLayout', (v) => (state.cur.rainmeter.layout = v), 'change');
  $('#fIconSize').addEventListener('input', (e) => {
    state.cur.boxes = { ...state.cur.boxes, iconSize: e.target.valueAsNumber };
    state.dirty = true;
    renderIconSize();
  });

  $('#fTasksAuto').addEventListener('change', (e) => { state.cur.tasksAutoOpen = e.target.checked; changed(); });
  $('#btnGallery').addEventListener('click', async () => {
    const p = await api.pickFolder();
    if (p) { state.cur.galleryFolder = p; $('#fGallery').value = p; changed(); }
  });
  $('#btnAddLink').addEventListener('click', () => { state.cur.links.push({ name: 'Novo site', url: 'https://' }); renderLinks(); changed(); });
  $('#btnAddBox').addEventListener('click', createBox);
  $('#btnBrowser').addEventListener('click', () => api.browser.open());
  $('#btnBrowserSettings').addEventListener('click', () => api.browser.settings());
  $('#btnNew').addEventListener('click', async () => {
    if (state.dirty && !confirm('Há alterações não salvas neste tema. Descartar?')) return;
    await newTheme();
    showTab('geral'); // o campo do nome precisa estar à vista para ficar selecionado
    $('#fName').select();
  });
  $('#btnSave').addEventListener('click', () => busy(save));
  $('#btnApply').addEventListener('click', () => busy(async () => {
    const id = await save();
    showLog([{ ok: true, text: 'Aplicando…' }]);
    showLog(await api.themes.apply(id));
  }));
  $('#btnDelete').addEventListener('click', () => busy(async () => {
    if (!state.selId || !confirm(`Excluir o tema "${state.cur.name}"?`)) return;
    await api.themes.remove(state.selId);
    state.themes = await api.themes.list();
    state.dirty = false;
    if (state.themes.length) select(state.themes[0].id);
    else await newTheme(); // excluiu o último: o formulário não pode continuar mostrando o tema apagado
  }));
}

// Começa um tema novo no formulário (ainda não salvo).
async function newTheme() {
  const base = await api.themes.defaults();
  state.cur = { ...base, name: 'Novo tema', wallpaper: state.cur?.wallpaper || null, wallpapers: { ...(state.cur?.wallpapers || {}) } };
  state.selId = null;
  state.dirty = true;
  renderList();
  fillForm();
  renderPreview();
}

// Um clique por vez: um segundo clique em Salvar ou Aplicar antes do primeiro terminar
// gravava o tema novo duas vezes ("novo-tema" e "novo-tema-2").
let working = false;
async function busy(fn) {
  if (working) return;
  working = true;
  setBusy(true);
  try {
    await fn();
  } catch (e) {
    showLog([{ ok: false, text: e.message }]);
  } finally {
    working = false;
    setBusy(false);
  }
}

async function save() {
  const cur = state.cur;
  const sent = JSON.stringify(cur);
  const saved = await api.themes.save({ ...cur, id: state.selId || undefined });
  state.themes = await api.themes.list();
  if (state.cur === cur) { // não escolheu outro tema enquanto gravava
    state.selId = saved.id;
    if (JSON.stringify(cur) === sent) { // algo digitado enquanto gravava continua aqui, por salvar
      state.cur = structuredClone(state.themes.find((t) => t.id === saved.id) || saved);
      state.dirty = false;
      if ($('#fName').value !== state.cur.name) $('#fName').value = state.cur.name; // nome vazio vira "Tema sem nome"
    }
    $('#btnDelete').disabled = false;
  }
  renderList();
  showLog([{ ok: true, text: `Tema "${saved.name}" salvo` }]);
  return saved.id;
}

function setBusy(b) {
  $$('.actions .btn').forEach((x) => (x.disabled = b));
  if (!b) $('#btnDelete').disabled = !state.selId; // tema novo, ainda não salvo, não tem o que excluir
}

function showLog(steps) {
  // O Electron põe "Error invoking remote method…" na frente do erro: a pessoa só precisa do motivo.
  const limpo = (t) => String(t).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '');
  $('#log').innerHTML = steps.map((s) => `<span class="${s.ok ? 'ok' : 'err'}">${s.ok ? '✓' : '!'} ${esc(limpo(s.text))}</span>`).join('');
}

// ---------------- abas ----------------
// De onde vem: vídeo ou imagem do computador (aberto no Wallpaper Engine pelo "Abrir do arquivo"),
// ou uma pasta do Wallpaper Engine (meus, workshop, padrão).
const wpSource = (w) => (w.source === 'local' ? ({ video: 'vídeo', image: 'imagem' }[w.type] || 'computador') : w.source);

async function reloadWallpapers() {
  const sig = (list) => JSON.stringify(list.map((w) => [w.projectFile, w.title, w.preview]));
  const wp = await api.wallpapers();
  if (sig(wp.items) === sig(state.wallpapers)) return;
  state.wallpapers = wp.items;
  if (state.cur) renderWallpapers();
}

// Para que monitor se está escolhendo: "Todos" (o papel de parede de sempre) ou um monitor, que
// fica com o seu próprio. Os monitores vêm da tela de agora e dos que o tema já tem.
async function loadScreenList() {
  state.screenList = await api.screens().catch(() => []);
  if (state.cur) renderWallpapers();
}

function renderWpTargets() {
  const t = state.cur;
  t.wallpapers ||= {};
  const n = Math.max(state.screenList.length, ...wpKeys(t).map((k) => Number(k) + 1), 0);
  if (state.wpTarget !== 'todos' && Number(state.wpTarget) >= n) state.wpTarget = 'todos';
  const name = (w) => (w ? esc(w.title) : '');
  const btn = (key, label, sub) => `<button data-k="${key}" class="${state.wpTarget === key ? 'on' : ''}">${label}<small>${sub}</small></button>`;
  const monitors = Array.from({ length: n }, (_, i) => {
    const d = state.screenList[i];
    const w = t.wallpapers[String(i)];
    const info = d ? `${d.width}×${d.height}${d.primary ? ', principal' : ''}` : 'desligado agora';
    return btn(String(i), `Monitor ${i + 1}`, w ? name(w) : t.wallpaper ? 'igual a todos' : info);
  });
  $('#wpTargets').innerHTML = btn('todos', 'Todos os monitores', t.wallpaper ? name(t.wallpaper) : 'nenhum') + monitors.join('');
  $('#wpTargets').title = n > 1 ? 'O de cada monitor fica por cima do de todos. Ao aplicar o tema, todos mudam juntos.' : '';
  $$('#wpTargets button').forEach((b) => b.addEventListener('click', () => {
    state.wpTarget = b.dataset.k;
    renderWallpapers();
  }));
}

// A grade só é refeita quando a lista de papéis de parede muda; escolher um troca só a marca (refeita
// a cada clique, o cartão embaixo do mouse voltava ao lugar e pulava de novo).
let gridOf = null;
function renderWallpapers() {
  renderWpTargets();
  const t = state.cur;
  const mon = state.wpTarget !== 'todos';
  const sel = (mon ? t.wallpapers[state.wpTarget] : t.wallpaper)?.projectFile;
  const local = state.wallpapers.filter((w) => w.source === 'local').length;
  $('#weHint').textContent = !state.status.wallpaperEngine ? 'O Wallpaper Engine não foi encontrado.'
    : `${state.wallpapers.length} papéis de parede encontrados no Wallpaper Engine${local ? `, ${local} do seu computador` : ''}.`;
  if (gridOf !== state.wallpapers) {
    gridOf = state.wallpapers;
    fillWallpaperGrid();
  }
  $('#wpGrid .wp .img').textContent = mon ? 'usar o de todos' : 'manter o atual';
  $$('#wpGrid .wp').forEach((el) => el.classList.toggle('sel', el.dataset.file === (sel || '')));
}

function fillWallpaperGrid() {
  $('#wpGrid').innerHTML = `
    <div class="wp" data-file="">
      <div class="img" style="display:grid;place-items:center;color:var(--muted)"></div>
      <div class="cap"><span>Nenhum</span><span></span></div>
    </div>` + state.wallpapers.map((w) => `
    <div class="wp" data-file="${esc(w.projectFile)}" title="${esc(w.source === 'local' ? w.projectFile : w.title)}">
      <div class="img${w.preview ? '' : ' empty'}" style="${bgImage(fileUrl(w.preview))}">${w.preview ? '' : 'sem prévia'}</div>
      <div class="cap"><span>${esc(w.title)}</span><span>${esc(wpSource(w))}</span></div>
    </div>`).join('');
  $$('#wpGrid .wp').forEach((el) => el.addEventListener('click', () => {
    const w = state.wallpapers.find((x) => x.projectFile === el.dataset.file);
    const pick = w ? { projectFile: w.projectFile, title: w.title, preview: w.preview } : null;
    const t = state.cur; // o de agora: "Salvar" troca state.cur por outro objeto
    t.wallpapers ||= {};
    if (state.wpTarget === 'todos') t.wallpaper = pick;
    else if (pick) t.wallpapers[state.wpTarget] = pick;
    else t.wallpapers = Object.fromEntries(Object.entries(t.wallpapers).filter(([k]) => k !== state.wpTarget));
    t.monitor = '';
    renderWallpapers();
    changed();
  }));
}

function renderPresets() {
  $('#presets').innerHTML = '<span class="hint" style="margin:0;align-self:center">Prontos:</span>' +
    PRESETS.map((p, i) => `<button data-i="${i}"><i style="background:linear-gradient(135deg, ${p.colors.glass}, ${p.colors.accent})"></i>${p.name}</button>`).join('');
  $$('#presets button').forEach((b) => b.addEventListener('click', () => {
    state.cur.colors = { ...PRESETS[b.dataset.i].colors };
    fillForm();
    changed();
  }));
}

function renderToggles() {
  const mode = state.cur.rainmeter.mode;
  $('#layoutPick').classList.toggle('hide', mode !== 'layout');
  $('#toggles').classList.toggle('hide', mode !== 'none');
  $('#toggles').innerHTML = state.status.widgets.map(([key, label]) => `
    <label class="toggle">${label}<input type="checkbox" data-k="${key}" ${state.cur.widgets[key] !== false ? 'checked' : ''}></label>`).join('');
  $$('#toggles input').forEach((c) => c.addEventListener('change', () => { state.cur.widgets[c.dataset.k] = c.checked; changed(); }));
}

// ---------------- telas (outros monitores) ----------------
const SCREEN_BLOCKS = [['cpu', 'Processador'], ['gpu', 'Placa de vídeo'], ['ram', 'Memória RAM'], ['disco', 'Armazenamento'], ['midia', 'GIF ou vídeo'], ['rede', 'Rede']];
const isVideo = (p) => /\.(mp4|m4v|webm)$/i.test(p || '');
const baseName = (p) => String(p || '').split(/[\\/]/).pop();

// Miniatura do GIF ou vídeo (aba Telas e prévia da aba Arrumar).
function mediaEl(p) {
  const el = document.createElement(isVideo(p) ? 'video' : 'img');
  if (isVideo(p)) Object.assign(el, { muted: true, loop: true, autoplay: true, playsInline: true });
  el.src = fileUrl(p);
  return el;
}
const SCREEN_MODES = [['sistema', 'Painel do sistema'], ['nada', 'Nada (só o papel de parede)']];

// As telas do tema de agora. Sempre lidas na hora: "Salvar" troca state.cur por outro objeto, e uma
// mudança feita no de antes se perdia.
const screensOf = () => (state.cur.screens = L.normalizeScreens(state.cur.screens));

async function renderScreens() {
  if (!state.cur) return;
  const list = await api.screens().catch(() => []);
  const screens = screensOf();
  const extra = list.filter((d) => !d.primary);
  $('#screenList').innerHTML = list.map((d, i) => `
    <div class="item screen surface">
      <span class="screen-n">${i + 1}</span>
      <span><b>${esc(d.label)}</b><small>${d.width} × ${d.height}${d.primary ? ' · principal' : ''}</small></span>
      ${d.primary ? '<span class="screen-fixed">Widgets do tema</span>' : `<select data-id="${esc(d.id)}">${SCREEN_MODES.map(([v, l]) =>
        `<option value="${v}" ${L.screenMode(screens, d.id) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`}
    </div>`).join('') + (extra.length ? '' : '<p class="hint">Só uma tela ligada agora. Ligue outro monitor e ele aparece aqui.</p>');
  $$('#screenList select').forEach((sel) => sel.addEventListener('change', () => {
    screensOf().byDisplay[sel.dataset.id] = sel.value;
    changed();
  }));
  $('#screenBlocks').innerHTML = SCREEN_BLOCKS.map(([k, label]) => `
    <label class="toggle">${label}<input type="checkbox" data-k="${k}" ${screens.blocks[k] !== false ? 'checked' : ''}></label>`).join('');
  $$('#screenBlocks input').forEach((c) => c.addEventListener('change', async () => {
    const s = screensOf();
    s.blocks[c.dataset.k] = c.checked;
    changed();
    // Ligou a mídia sem arquivo: já abre a escolha.
    if (c.dataset.k === 'midia' && c.checked && !s.media) await pickScreenMedia();
  }));
  renderScreenMedia();
}

function renderScreenMedia() {
  const m = state.cur?.screens?.media;
  $('#smName').textContent = m ? baseName(m) : 'Nenhum escolhido';
  $('#smName').title = m || '';
  $('#smRemove').disabled = !m;
  $('#smPreview').replaceChildren(...(m ? [mediaEl(m)] : []));
}

async function pickScreenMedia() {
  const t = state.cur;
  const r = await api.pickScreenMedia();
  if (!r || state.cur !== t) return;
  const s = screensOf();
  s.media = r.path;
  s.blocks.midia = true;
  changed();
  renderScreens();
}

function bindScreens() {
  $('#smPick').addEventListener('click', pickScreenMedia);
  $('#smRemove').addEventListener('click', () => {
    const s = screensOf();
    s.media = null;
    s.blocks.midia = false;
    changed();
    renderScreens();
  });
  $('#smArrange').addEventListener('click', () => { setTarget('telas'); showTab('arrumar'); });
  $$('#arTarget button').forEach((b) => b.addEventListener('click', () => setTarget(b.dataset.t)));
  $('#arsReset').addEventListener('click', () => resetBlock(arrange.sel));
  $('#arsResetAll').addEventListener('click', () => {
    state.cur.screens = { ...L.normalizeScreens(state.cur.screens), grid: {} };
    arranged();
  });
}

function moveBtns(i) {
  return `<span><button class="mv" data-mv="-1" data-i="${i}" title="Subir">▲</button><button class="mv" data-mv="1" data-i="${i}" title="Descer">▼</button><button class="x" data-i="${i}" title="Remover">×</button></span>`;
}

// list(): a lista atual, lida a cada clique. Antes a lista ficava presa ao tema de antes de
// "Salvar" (state.cur vira outro objeto): edições depois de salvar se perdiam e o × não fazia nada.
function wireList(container, list, rerender) {
  $$('.x', container).forEach((b) => b.addEventListener('click', () => { list().splice(+b.dataset.i, 1); rerender(); changed(); }));
  $$('.mv', container).forEach((b) => b.addEventListener('click', () => {
    const arr = list();
    const i = +b.dataset.i;
    const j = i + +b.dataset.mv;
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    rerender();
    changed();
  }));
  $$('input', container).forEach((inp) => inp.addEventListener('input', () => {
    const item = list()[+inp.dataset.i];
    if (item) item[inp.dataset.f] = inp.value;
    changed();
  }));
}

function renderLinks() {
  const box = $('#linkList');
  box.innerHTML = state.cur.links.map((l, i) => `
    <div class="item link">
      <img alt="">
      <input type="text" data-i="${i}" data-f="name" value="${esc(l.name)}" placeholder="Nome">
      <input type="text" data-i="${i}" data-f="url" value="${esc(l.url)}" placeholder="https://…">
      ${moveBtns(i)}
    </div>`).join('');
  wireList(box, () => state.cur.links, renderLinks);
  // Endereço novo: só o ícone daquela linha muda. Redesenhar a lista inteira tirava o foco do campo
  // seguinte ao passar com Tab.
  const showIcon = async (img, url) => {
    img.removeAttribute('src'); // sem ícone, fica só o quadradinho
    img.dataset.url = url;
    const src = await siteIcon(url);
    if (src && img.dataset.url === url) img.src = src;
  };
  $$('input[data-f="url"]', box).forEach((inp) => {
    const img = inp.closest('.item').querySelector('img');
    showIcon(img, inp.value);
    inp.addEventListener('change', () => { showIcon(img, inp.value); renderPreview(); });
  });
}

// ---------------- caixas ----------------
// As caixas não fazem parte do tema: cada mudança vai direto para a área de trabalho.
function showTab(name) {
  $$('#tabs button').forEach((x) => x.classList.toggle('on', x.dataset.tab === name));
  $$('.tab').forEach((x) => x.classList.toggle('on', x.dataset.tab === name));
  if (name === 'caixas') loadBoxes();
  if (name === 'telas') renderScreens();
  if (name === 'papel') loadScreenList();
  setArranging(name === 'arrumar');
}

function setBoxes(s) {
  if (!s) return;
  state.boxes = s;
  renderBoxes();
  if (state.cur) renderLayoutPreview();
}

async function loadBoxes() {
  setBoxes(await api.boxes.get());
}

async function updateBoxes(op) {
  setBoxes(await api.boxes.update(op));
}

// As linhas de antes são reaproveitadas, sem sair da página: refazer a lista tirava o foco de quem
// passava com Tab para a caixa seguinte e gravava o nome dela pela metade (tirar da página um campo
// que está sendo digitado conta como terminar de digitar).
function renderBoxes() {
  const list = $('#boxList');
  const old = new Map([...list.children].map((el) => [el.dataset.id, el]));
  const rows = view.boxRows(state.boxes);
  const els = rows.map((b) => {
    const el = old.get(b.id) || boxRow(b);
    old.delete(b.id);
    const inp = $('input', el);
    if (inp !== document.activeElement || inp.value === inp.defaultValue) inp.value = b.name;
    inp.defaultValue = b.name;
    $('.count', el).textContent = b.count === 1 ? '1 item' : `${b.count} itens`;
    return el;
  });
  for (const el of old.values()) el.remove();
  els.forEach((el, i) => { if (list.children[i] !== el) list.insertBefore(el, list.children[i] || null); });
}

function boxRow(b) {
  const el = Object.assign(document.createElement('div'), { className: 'item box' });
  el.dataset.id = b.id;
  el.innerHTML = `<input type="text" data-id="${esc(b.id)}" aria-label="Nome da caixa"><span class="count"></span>
    ${b.canDelete ? '<button class="x" title="Apagar caixa">×</button>' : '<span></span>'}`;
  const inp = $('input', el);
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') inp.value = inp.defaultValue; // desiste: volta o nome de antes, sem gravar
    if (e.key === 'Enter' || e.key === 'Escape') inp.blur();
  });
  inp.addEventListener('change', () => updateBoxes({ type: 'rename', id: b.id, name: inp.value }));
  $('.x', el)?.addEventListener('click', () => askDeleteBox(b.id));
  return el;
}

function focusBox(id) {
  const inp = $$('#boxList input').find((x) => x.dataset.id === id);
  if (inp) { inp.focus(); inp.select(); }
}

async function createBox() {
  const before = new Set((state.boxes?.boxes || []).map((b) => b.id));
  await updateBoxes({ type: 'create', name: view.newBoxName(state.boxes) });
  const added = (state.boxes?.boxes || []).find((b) => !before.has(b.id));
  if (added) focusBox(added.id);
}

function askDeleteBox(id) {
  const row = view.boxRows(state.boxes).find((b) => b.id === id);
  if (!row || !row.canDelete || !confirm(view.deleteQuestion(row))) return;
  updateBoxes({ type: 'delete', id });
}

// Pedido do menu de uma caixa na área de trabalho: { tab: 'caixas', action, boxId }.
async function openTab({ tab, action, boxId }) {
  showTab(tab);
  if (tab !== 'caixas') return;
  await loadBoxes();
  if (action === 'rename') focusBox(boxId);
  else if (action === 'create') createBox();
  else if (action === 'delete') askDeleteBox(boxId);
}

// ---------------- tamanho dos ícones (aba Caixas) ----------------
// É do tema: pixels de 32 a 96, com marcas nos tamanhos de antes (Pequeno, Médio, Grande).
const ICON_NAMES = { pequeno: 'Pequeno', medio: 'Médio', grande: 'Grande' };

function setupIconSize() {
  $('#fIconSize').min = L.ICON.min;
  $('#fIconSize').max = L.ICON.max;
  $('#iconMarks').innerHTML = Object.entries(L.ICON.presets)
    .map(([k, px]) => `<option value="${px}" label="${ICON_NAMES[k]}"></option>`).join('');
  // Uma linha de caixa no tamanho real, para ver o ícone e o nome como vão ficar.
  $('#iconDemo').innerHTML = '<div class="cel"><img class="icone" src="desktop/img/lixeira.svg" alt=""><span class="nome">Lixeira</span></div>'
    + '<div class="cel"><span class="icone letra">D</span><span class="nome">Documentos</span></div>'
    + '<div class="cel"><span class="icone letra">P</span><span class="nome">Planilha de gastos de 2026</span></div>';
}

function renderIconSize() {
  const cell = L.boxCell(state.cur.boxes?.iconSize);
  const preset = Object.keys(L.ICON.presets).find((k) => L.ICON.presets[k] === cell.px);
  $('#fIconSize').value = cell.px;
  $('#fIconSizeOut').value = preset ? `${cell.px} px · ${ICON_NAMES[preset]}` : `${cell.px} px`;
  const demo = $('#iconDemo').style;
  demo.setProperty('--icone', `${cell.px}px`);
  demo.setProperty('--cel-w', `${cell.w}px`);
  demo.setProperty('--cel-h', `${cell.h}px`);
}

// ---------------- prévia: lugar e tamanho dos elementos; aba Arrumar ----------------
// Os widgets e as caixas da prévia ficam onde e como ficam na área de trabalho (desktopLayout.js).
// Na aba Arrumar a prévia vira o lugar de mexer neles: arrastar um widget muda o lugar dele, o círculo
// do canto do selecionado muda o tamanho, e os controles da aba fazem o mesmo com precisão. Tudo vai
// para o tema (desktopSizes e widgetPositions) e para a área de trabalho ao aplicá-lo.
const arrange = { on: false, sel: '', drag: null, target: 'principal', sys: null };
let shown = new Map(); // nome -> { x, y, w, h, scale, box, el }: o que está na prévia, em px de 1920 x 1080

const isBoxName = (name) => name.startsWith('caixa:');
const previewScale = () => $('#preview').clientWidth / L.REF.width || 0.3;
const pxOf = (v) => `calc(var(--preview-scale) * ${v}px)`;

const isBlockName = (name) => name.startsWith('sis:');

function labelOf(name) {
  if (isBlockName(name)) return new Map(SCREEN_BLOCKS).get(name.slice(4)) || name;
  if (!isBoxName(name)) return new Map(state.status.widgets).get(name) || name;
  const box = state.boxes?.boxes.find((b) => `caixa:${b.id}` === name);
  return `Caixa “${box?.name ?? ''}”`;
}

// Coloca um elemento da prévia no lugar (r: { x, y, w, h }, tela de referência). --s faz o conteúdo
// dele crescer ou encolher junto (o CSS mede tudo em calc(var(--s) * ...)).
function placePv(el, r, scale = 1) {
  Object.assign(el.style, { left: pxOf(r.x), top: pxOf(r.y), width: pxOf(r.w), height: pxOf(r.h) });
  el.style.setProperty('--s', `calc(var(--preview-scale) * ${scale})`);
}

// Qual tela a aba Arrumar mostra: a principal (widgets e caixas) ou as outras (painel do sistema).
function setTarget(target) {
  if (arrange.target === target) return;
  arrange.target = target;
  arrange.sel = '';
  endDrag();
  $$('#arTarget button').forEach((b) => b.classList.toggle('on', b.dataset.t === target));
  $('.tab[data-tab="arrumar"]').classList.toggle('telas', target === 'telas');
  if (state.cur) renderLayoutPreview();
}

const screenMode = () => arrange.on && arrange.target === 'telas';

// Painel do sistema na prévia: o painel de vidro e os blocos, no lugar e tamanho de cada um.
function renderScreenPreview() {
  const t = state.cur;
  const cfg = L.normalizeScreens(t.screens);
  const grid = L.systemBlocks(cfg);
  const pb = L.cardBox('Painel', { links: t.links.length, sizes: t.desktopSizes, positions: t.widgetPositions });
  const k = pb.scale;
  const B = L.SYS.board;
  arrange.sys = { pb, k };
  for (const el of $$('.pv[data-w]')) el.classList.add('off');
  $('#pvBoxes').hidden = true;
  $('#pvSis').hidden = false;
  placePv($('#pvSisPanel'), pb, k);
  shown = new Map();
  const wrap = $('#pvSis');
  const old = new Map($$('.pv-blk', wrap).map((el) => [el.dataset.ar, el]));
  for (const [key, g] of Object.entries(grid)) {
    const name = `sis:${key}`;
    let el = old.get(name);
    old.delete(name);
    const media = key === 'midia' ? cfg.media : null;
    if (!el || el.dataset.media !== (media || '')) {
      el?.remove();
      el = Object.assign(document.createElement('div'), { className: `pv-blk ${key}` });
      el.dataset.ar = name;
      el.dataset.media = media || '';
      if (media) el.append(mediaEl(media));
      else el.append(document.createElement('i'));
      el.append(Object.assign(document.createElement('span'), { textContent: labelOf(name) }));
      wrap.append(el);
    }
    const r = { x: pb.x + (B.x + g.x) * k, y: pb.y + (B.y + g.y) * k, w: g.w * k, h: g.h * k };
    placePv(el, r);
    shown.set(name, { ...r, scale: 1, box: false, block: true, bd: g, el });
  }
  for (const el of old.values()) el.remove();
  renderArrange();
}

function renderLayoutPreview() {
  const t = state.cur;
  if (screenMode()) return renderScreenPreview();
  $('#pvSis').hidden = true;
  $('#pvBoxes').hidden = false;
  const widgets = t.rainmeter.mode === 'none' ? t.widgets : null;
  const cards = L.widgetBoxes(widgets, { links: t.links.length, sizes: t.desktopSizes, positions: t.widgetPositions });
  shown = new Map();
  for (const el of $$('.pv[data-w]')) {
    const b = cards[el.dataset.w];
    el.classList.toggle('off', !b);
    if (!b) continue;
    placePv(el, b, b.scale);
    shown.set(el.dataset.w, { ...b, box: false, el });
  }

  // Caixas: as mesmas divs de antes são reaproveitadas (não perdem o foco ao mudar de tamanho).
  const wrap = $('#pvBoxes');
  const old = new Map([...wrap.children].map((el) => [el.dataset.ar, el]));
  const els = view.previewBoxes(state.boxes, t.desktopSizes).map((b) => {
    const name = `caixa:${b.id}`;
    const el = old.get(name) || Object.assign(document.createElement('div'), { className: 'pv-box' });
    const r = { x: b.x, y: b.y, w: b.width, h: b.height };
    el.dataset.ar = name;
    el.textContent = b.name;
    placePv(el, r, b.scale);
    el.style.borderRadius = pxOf(b.radius);
    shown.set(name, { ...r, scale: b.scale, box: true, el });
    return el;
  });
  if (els.length !== wrap.children.length || els.some((el, i) => wrap.children[i] !== el)) wrap.replaceChildren(...els);
  renderArrange();
}

function renderArrange() {
  const pv = $('#preview');
  pv.classList.toggle('arranging', arrange.on);
  if (arrange.sel && !shown.has(arrange.sel)) arrange.sel = '';
  for (const el of $$('[data-ar]', pv)) {
    const s = arrange.on && shown.get(el.dataset.ar);
    el.tabIndex = s ? 0 : -1;
    if (s) {
      el.setAttribute('role', 'button');
      el.setAttribute('aria-label', s.block ? labelOf(el.dataset.ar) : `${labelOf(el.dataset.ar)}, ${Math.round(s.scale * 100)}%`);
      el.setAttribute('aria-pressed', String(el.dataset.ar === arrange.sel));
    } else {
      ['role', 'aria-label', 'aria-pressed'].forEach((a) => el.removeAttribute(a));
    }
  }

  const sel = arrange.on ? shown.get(arrange.sel) : null;
  const frame = $('#arFrame');
  frame.hidden = !sel;
  if (sel) {
    placePv(frame, sel);
    frame.classList.toggle('left', sel.box); // caixas crescem para a esquerda: o círculo fica lá
    // O nome fica em cima do quadro, fora do elemento; sem espaço em cima, embaixo; perto da borda
    // direita, alinhado pela direita.
    const k = previewScale();
    frame.classList.toggle('tag-below', sel.y * k < 24);
    frame.classList.toggle('tag-right', (sel.x + sel.w) * k > $('#preview').clientWidth - 140 && sel.x * k > 140);
    $('#arTag').textContent = sel.block
      ? `${labelOf(arrange.sel)} · ${sel.bd.w} × ${sel.bd.h}`
      : `${labelOf(arrange.sel)} · ${Math.round(sel.scale * 100)}%`;
  }
  renderArrangeControls();
}

function renderArrangeControls() {
  const t = state.cur;
  if (screenMode()) {
    const sel = shown.get(arrange.sel);
    $('#arsName').textContent = sel ? labelOf(arrange.sel) : 'Nada selecionado';
    $('#arsReset').disabled = !sel || !Object.hasOwn(L.normalizeScreens(t.screens).grid, arrange.sel.slice(4));
    $('#arsWhat').textContent = sel
      ? `${sel.bd.w} × ${sel.bd.h}, no ponto ${sel.bd.x}, ${sel.bd.y} do painel. Arraste para mover; o círculo do canto muda o tamanho.`
      : 'Clique num bloco do painel do sistema, na prévia.';
    $('#arsResetAll').disabled = !Object.keys(L.normalizeScreens(t.screens).grid).length;
    return;
  }
  const sizes = t.desktopSizes || {};
  const all = L.percent(sizes.all);
  const name = arrange.sel;
  const sel = shown.get(name);
  $('#arAll').value = all;
  $('#arAllOut').value = `${all}%`;
  $('#arName').textContent = sel ? labelOf(name) : 'Nada selecionado';
  $('#arSize').disabled = !sel;
  const own = sel ? L.elementPercent(sizes, name) : 100;
  const real = sel ? Math.round(sel.scale * 100) : 100;
  $('#arSize').value = own;
  $('#arSizeOut').value = !sel ? '' : real === own ? `${own}%` : `${own}% · fica com ${real}%`;
  $('#arReset').disabled = !sel || (!Object.hasOwn(sizes.elements || {}, name) && !Object.hasOwn(t.widgetPositions || {}, name));
  const vitral = t.rainmeter.mode === 'none';
  $('#arWhat').textContent = !sel
    ? (vitral ? 'Clique num widget ou numa caixa, na prévia.' : 'Este tema usa um layout do Rainmeter: só as caixas aparecem. Clique numa caixa, na prévia.')
    : sel.box ? 'As caixas ficam sempre na linha do topo: aqui muda só o tamanho.'
    : `No ponto ${Math.round(sel.x)}, ${Math.round(sel.y)} da tela de 1920 × 1080.`;
  $('#arResetPos').disabled = !Object.keys(t.widgetPositions || {}).length;
  $('#arResetSizes').disabled = all === 100 && !Object.keys(sizes.elements || {}).length;
}

// Mudanças: vão para o tema (ainda não salvo) e a prévia se ajusta na hora.
function arranged() {
  state.dirty = true;
  renderLayoutPreview();
}

function sizesOf() {
  const s = (state.cur.desktopSizes ??= { all: 100, elements: {} });
  s.elements ??= {};
  return s;
}

function setElementSize(name, value) {
  const s = sizesOf();
  const v = L.percent(value);
  if (v === L.elementPercent(s, name)) return;
  if (v === 100) delete s.elements[name];
  else s.elements[name] = v;
  arranged();
}

function setAllSize(value) {
  const s = sizesOf();
  if (L.percent(value) === L.percent(s.all)) return;
  s.all = L.percent(value);
  arranged();
}

// Novo lugar de um widget, sempre inteiro na tela. No lugar padrão, nem fica guardado.
function setPosition(name, x, y) {
  const b = shown.get(name);
  if (!b || b.box) return;
  const p = L.fitPosition({ x, y }, b.w, b.h);
  if (p.x === b.x && p.y === b.y) return;
  const positions = (state.cur.widgetPositions ??= {});
  if (p.x === L.CARDS[name].x && p.y === L.CARDS[name].y) delete positions[name];
  else positions[name] = p;
  arranged();
}

// Lugar e tamanho de um bloco do painel do sistema (r em unidades do painel, 1620 x 750).
function setBlock(name, r) {
  const t = state.cur;
  const key = name.slice(4);
  t.screens = L.normalizeScreens(t.screens);
  const next = L.fitBlock(r);
  const cur = shown.get(name)?.bd;
  if (cur && ['x', 'y', 'w', 'h'].every((p) => cur[p] === next[p])) return;
  t.screens.grid[key] = next;
  arranged();
}

function resetBlock(name) {
  if (!name) return;
  const t = state.cur;
  t.screens = L.normalizeScreens(t.screens);
  delete t.screens.grid[name.slice(4)];
  arranged();
}

function resetElement(name) {
  if (!name) return;
  delete sizesOf().elements[name];
  if (state.cur.widgetPositions) delete state.cur.widgetPositions[name];
  arranged();
}

function selectElement(name) {
  arrange.sel = name;
  renderArrange();
  if (name) shown.get(name)?.el.focus({ preventScroll: true });
}

function setArranging(on) {
  if (arrange.on === on) return;
  arrange.on = on;
  if (!on) endDrag();
  if (state.cur) (arrange.target === 'telas' ? renderLayoutPreview() : renderArrange());
}

function showGuides(g) {
  for (const axis of ['x', 'y']) {
    const el = $(axis === 'x' ? '#arGuideX' : '#arGuideY');
    const at = g?.[axis];
    el.hidden = at == null;
    if (at != null) el.style[axis === 'x' ? 'left' : 'top'] = pxOf(at);
  }
}

function endDrag() {
  const d = arrange.drag;
  if (!d) return;
  arrange.drag = null;
  const pv = $('#preview');
  pv.classList.remove('dragging', 'sizing', 'left');
  showGuides(null);
  if (pv.hasPointerCapture(d.id)) pv.releasePointerCapture(d.id);
}

function bindArrange() {
  const pv = $('#preview');
  for (const id of ['#arAll', '#arSize']) {
    $(id).min = L.SIZE.min;
    $(id).max = L.SIZE.max;
  }
  $('#arAll').addEventListener('input', (e) => setAllSize(e.target.valueAsNumber));
  $('#arSize').addEventListener('input', (e) => { if (arrange.sel) setElementSize(arrange.sel, e.target.valueAsNumber); });
  $('#arReset').addEventListener('click', () => resetElement(arrange.sel));
  $('#arResetPos').addEventListener('click', () => { state.cur.widgetPositions = {}; arranged(); });
  $('#arResetSizes').addEventListener('click', () => { state.cur.desktopSizes = { all: 100, elements: {} }; arranged(); });

  pv.addEventListener('pointerdown', (e) => {
    if (!arrange.on || e.button !== 0 || arrange.drag) return;
    const handle = e.target.closest('#arHandle');
    const el = handle ? null : e.target.closest('[data-ar]:not(.off)');
    const name = handle ? arrange.sel : el?.dataset.ar || '';
    const s = shown.get(name);
    if (!handle) selectElement(name);
    if (!s || (!handle && s.box)) return; // caixa: só seleciona (o lugar dela é automático)
    e.preventDefault();
    pv.setPointerCapture(e.pointerId);
    arrange.drag = {
      kind: handle ? 'size' : 'move', name, id: e.pointerId, x0: e.clientX, y0: e.clientY, theme: state.cur,
      from: { x: s.x, y: s.y, w: s.w, h: s.h }, bd: s.bd, start: L.elementPercent(state.cur.desktopSizes, name), moved: false,
    };
    if (handle) pv.classList.add('sizing', ...(s.box ? ['left'] : []));
  });

  pv.addEventListener('pointermove', (e) => {
    const d = arrange.drag;
    if (!d || e.pointerId !== d.id) return;
    if (d.theme !== state.cur || !shown.has(d.name)) return endDrag();
    const k = previewScale();
    const dx = (e.clientX - d.x0) / k;
    const dy = (e.clientY - d.y0) / k;
    const { w, h } = d.from;
    if (d.bd) return moveBlock(d, dx, dy, e.altKey);
    if (d.kind === 'size') {
      // O canto acompanha o ponteiro: a escala que mais aproxima o canto de onde ele está.
      const along = (shown.get(d.name).box ? -dx : dx) * w + dy * h;
      setElementSize(d.name, d.start * (1 + along / (w * w + h * h)));
      return;
    }
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 3) return; // clique, não arraste
    d.moved = true;
    pv.classList.add('dragging');
    let target = { x: d.from.x + dx, y: d.from.y + dy, guides: null };
    if (!e.altKey) {
      const others = [...shown].filter(([n, o]) => n !== d.name && !o.box).map(([, o]) => o);
      target = L.snap({ ...target, w, h }, others, Math.max(8, 6 / k));
    }
    setPosition(d.name, target.x, target.y);
    showGuides(target.guides);
  });
  // Blocos do painel do sistema: em unidades do painel; encaixam nas bordas e no meio dos outros,
  // e também a um espaço (SYS.gap) deles, como na organização padrão.
  function moveBlock(d, dx, dy, free) {
    const { k, pb } = arrange.sys;
    const b = d.bd;
    if (d.kind === 'size') return setBlock(d.name, { ...b, w: b.w + dx / k, h: b.h + dy / k });
    if (!d.moved && Math.hypot(dx * previewScale(), dy * previewScale()) < 3) return;
    d.moved = true;
    pv.classList.add('dragging');
    let target = { x: b.x + dx / k, y: b.y + dy / k, guides: null };
    if (!free) {
      const gap = L.SYS.gap;
      const others = [...shown].filter(([n]) => n !== d.name).flatMap(([, o]) => [
        o.bd, { x: o.bd.x - gap, y: o.bd.y - gap, w: o.bd.w + 2 * gap, h: o.bd.h + 2 * gap }]);
      target = L.snap({ ...target, w: b.w, h: b.h }, others, Math.max(8, 6 / (previewScale() * k)), { w: L.SYS.board.w, h: L.SYS.board.h });
    }
    setBlock(d.name, { ...b, x: target.x, y: target.y });
    const B = L.SYS.board;
    const g = target.guides;
    showGuides(g && {
      x: g.x == null ? null : pb.x + (B.x + g.x) * k,
      y: g.y == null ? null : pb.y + (B.y + g.y) * k,
    });
  }

  const stop = (e) => { if (e.pointerId === arrange.drag?.id) endDrag(); };
  pv.addEventListener('pointerup', stop);
  pv.addEventListener('pointercancel', stop);
  pv.addEventListener('lostpointercapture', stop);

  pv.addEventListener('focusin', (e) => {
    const name = e.target.closest?.('[data-ar]')?.dataset.ar;
    if (arrange.on && name && name !== arrange.sel) selectElement(name);
  });
  pv.addEventListener('keydown', (e) => {
    const name = e.target.closest?.('[data-ar]')?.dataset.ar;
    const s = arrange.on && shown.get(name);
    if (!s) return;
    const dirs = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const step = e.shiftKey ? 25 : 5;
    if (s.block) {
      const b = s.bd;
      if (dirs[e.key]) setBlock(name, { ...b, x: b.x + dirs[e.key][0] * step, y: b.y + dirs[e.key][1] * step });
      else if (e.key === '+' || e.key === '=') setBlock(name, { ...b, w: b.w + 20, h: b.h + 20 });
      else if (e.key === '-' || e.key === '_') setBlock(name, { ...b, w: b.w - 20, h: b.h - 20 });
      else if (e.key === 'Escape') { selectElement(''); e.target.blur(); }
      else return;
      e.preventDefault();
      return;
    }
    if (dirs[e.key] && !s.box) setPosition(name, s.x + dirs[e.key][0] * step, s.y + dirs[e.key][1] * step);
    else if (e.key === '+' || e.key === '=') setElementSize(name, L.elementPercent(state.cur.desktopSizes, name) + 5);
    else if (e.key === '-' || e.key === '_') setElementSize(name, L.elementPercent(state.cur.desktopSizes, name) - 5);
    else if (e.key === 'Escape') { selectElement(''); e.target.blur(); }
    else return;
    e.preventDefault();
  });
}

// ---------------- perfil ----------------
// Nome e foto da saudação valem para todos os temas e mudam na hora na área de trabalho (como as caixas).
// A foto é recortada aqui mesmo: o editor manda só o quadrado final, em PNG de 320 px.
const CROP_FRAME = 168; // tamanho do círculo de recorte (style.css, .avatar-frame)
const CROP_OUT = 320;
const crop = { on: false, img: null, zoom: 1, ox: 0, oy: 0, drag: null };
const initialOf = (name) => ([...(name || '').trim()][0] || 'V').toUpperCase(); // [...]: um emoji inteiro, não a metade
const greetingNow = () => greeting(new Date().getHours());

// Bolinha com a foto (ou a inicial, se não houver foto ou ela não abrir). Só muda quando a foto ou a
// inicial mudam: refeita a cada letra digitada e a cada passo de uma cor, a foto piscava.
const avatars = new WeakMap(); // elemento -> { initial, photo }
function fillAvatar(el, p) {
  const initial = initialOf(p.name);
  const old = avatars.get(el);
  if (old && old.initial === initial && old.photo === p.photo) return;
  avatars.set(el, { initial, photo: p.photo });
  const same = old?.photo === p.photo ? el.querySelector('img') : null;
  el.textContent = initial;
  if (same) el.append(same);
  if (same || !p.photo) return;
  const img = document.createElement('img');
  img.alt = '';
  img.src = p.photo;
  img.addEventListener('error', () => img.remove());
  el.append(img);
}

function setProfile(p) {
  if (!p || p.error) return;
  state.profile = p;
  renderProfile();
}

function renderProfile() {
  const p = state.profile;
  if (document.activeElement !== $('#pName')) $('#pName').value = p.name;
  $('#pcName').textContent = p.name;
  fillAvatar($('#pcAvatar'), p);
  $('#ppName').textContent = p.name;
  fillAvatar($('#ppAvatar'), p);
  $('#ppHi').textContent = `${greetingNow()}, ${p.name}!`;
  $('#btnPhotoRemove').disabled = !p.photo;
  if (!crop.on) showStoredPhoto();
  if (state.cur) renderPreview();
}

function showStoredPhoto() {
  const p = state.profile;
  const img = $('#avImg');
  $('#avInitial').textContent = initialOf(p.name);
  img.removeAttribute('style');
  img.classList.toggle('hide', !p.photo);
  if (p.photo) img.src = p.photo;
  else img.removeAttribute('src');
}

let nameTimer = null;
async function saveName() {
  clearTimeout(nameTimer);
  nameTimer = null;
  const p = await api.profile.setName($('#pName').value);
  if (!nameTimer) setProfile(p); // já digitou mais: a resposta é do nome de antes
}

function bindProfile() {
  $('#profileChip').addEventListener('click', () => showTab('perfil'));
  $('#pName').addEventListener('input', () => {
    // A prévia muda enquanto digita; a área de trabalho, meio segundo depois de parar.
    state.profile = { ...state.profile, name: $('#pName').value.replace(/\s+/g, ' ').trim() || 'Você' };
    renderProfile();
    clearTimeout(nameTimer);
    nameTimer = setTimeout(saveName, 500);
  });
  $('#pName').addEventListener('change', saveName);
  $('#pName').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#pName').blur(); });
  $('#btnPhoto').addEventListener('click', pickPhoto);
  $('#btnPhotoRemove').addEventListener('click', async () => {
    const p = await api.profile.removePhoto();
    if (!p || p.error) return showLog([{ ok: false, text: p?.error || 'Não deu para remover a foto.' }]);
    setProfile(p);
    showLog([{ ok: true, text: 'Foto do perfil removida' }]);
  });
  $('#btnCropCancel').addEventListener('click', endCrop);
  $('#btnCropSave').addEventListener('click', saveCrop);
  $('#avZoom').addEventListener('input', () => zoomTo(Number($('#avZoom').value)));

  const frame = $('#avFrame');
  frame.addEventListener('pointerdown', (e) => {
    if (!crop.on) return;
    frame.setPointerCapture(e.pointerId);
    crop.drag = { x: e.clientX, y: e.clientY, ox: crop.ox, oy: crop.oy };
  });
  frame.addEventListener('pointermove', (e) => {
    if (!crop.drag) return;
    crop.ox = crop.drag.ox + e.clientX - crop.drag.x;
    crop.oy = crop.drag.oy + e.clientY - crop.drag.y;
    layoutCrop();
  });
  const stop = () => { crop.drag = null; };
  frame.addEventListener('pointerup', stop);
  frame.addEventListener('pointercancel', stop);
  frame.addEventListener('wheel', (e) => {
    if (!crop.on) return;
    e.preventDefault();
    zoomTo(crop.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08));
  }, { passive: false });
}

async function pickPhoto() {
  const r = await api.profile.pickPhoto();
  if (!r) return;
  if (r.error) return showLog([{ ok: false, text: r.error }]);
  const img = new Image();
  img.src = r.dataUrl;
  try {
    await img.decode();
  } catch {
    return showLog([{ ok: false, text: 'Não deu para abrir essa imagem.' }]);
  }
  Object.assign(crop, { on: true, img, zoom: 1, ox: 0, oy: 0, drag: null });
  $('#avZoom').value = '1';
  $('#avImg').src = img.src;
  $('#avImg').classList.remove('hide');
  $('#avFrame').classList.add('cropping');
  $('#cropTools').classList.remove('hide');
  $('#photoActions').classList.add('hide');
  layoutCrop();
}

function endCrop() {
  Object.assign(crop, { on: false, img: null, drag: null });
  $('#avFrame').classList.remove('cropping');
  $('#cropTools').classList.add('hide');
  $('#photoActions').classList.remove('hide');
  showStoredPhoto();
}

// Tamanho da foto no círculo: cobre o círculo inteiro com zoom 1.
function cropSize() {
  const { naturalWidth: w, naturalHeight: h } = crop.img;
  const s = (CROP_FRAME / Math.min(w, h)) * crop.zoom;
  return { w: w * s, h: h * s };
}

function zoomTo(z) {
  if (!crop.on) return;
  const next = Math.min(4, Math.max(1, z));
  crop.ox *= next / crop.zoom;
  crop.oy *= next / crop.zoom;
  crop.zoom = next;
  $('#avZoom').value = String(next);
  layoutCrop();
}

// A foto nunca deixa um pedaço do círculo vazio.
function layoutCrop() {
  const { w, h } = cropSize();
  const mx = (w - CROP_FRAME) / 2;
  const my = (h - CROP_FRAME) / 2;
  crop.ox = Math.max(-mx, Math.min(mx, crop.ox));
  crop.oy = Math.max(-my, Math.min(my, crop.oy));
  Object.assign($('#avImg').style, {
    width: `${w}px`, height: `${h}px`, left: `${(CROP_FRAME - w) / 2 + crop.ox}px`, top: `${(CROP_FRAME - h) / 2 + crop.oy}px`,
  });
}

async function saveCrop() {
  const { w, h } = cropSize();
  const k = CROP_OUT / CROP_FRAME;
  const canvas = document.createElement('canvas');
  canvas.width = CROP_OUT;
  canvas.height = CROP_OUT;
  const g = canvas.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(crop.img, ((CROP_FRAME - w) / 2 + crop.ox) * k, ((CROP_FRAME - h) / 2 + crop.oy) * k, w * k, h * k);
  const r = await api.profile.savePhoto(canvas.toDataURL('image/png'));
  if (!r || r.error) return showLog([{ ok: false, text: r?.error || 'Não deu para guardar a foto.' }]);
  endCrop();
  setProfile(r);
  showLog([{ ok: true, text: 'Foto do perfil atualizada' }]);
}

// ---------------- prévia ----------------
// As mesmas cores e letras dos cartões (ui/desktop/host.js).
function renderPreview() {
  const t = state.cur;
  const pv = $('#preview');
  const c = t.colors;
  const vars = {
    '--pv-glass': rgba(c.glass, c.glassAlpha / 255),
    '--pv-glass-border': rgba(c.glass, Math.min(255, c.glassAlpha + 70) / 255),
    '--pv-text': c.text,
    '--pv-card': rgba(c.card, 0.92),
    '--pv-card-text': c.cardText,
    '--pv-card-soft': rgba(c.cardText, 0.6),
    '--pv-card-line': rgba(c.cardText, 0.47),
    '--pv-accent': c.accent,
    '--pv-accent-text': textOn(c.accent),
    '--pv-font': cssFont(t.fonts?.text, 'Segoe UI Variable Display'),
    '--pv-font-clock': cssFont(t.fonts?.clock, 'Consolas'),
  };
  for (const [k, v] of Object.entries(vars)) pv.style.setProperty(k, v);
  // A janela do editor ganha o destaque do tema escolhido.
  document.documentElement.style.setProperty('--accent', c.accent);
  document.documentElement.style.setProperty('--accent-text', textOn(c.accent));
  $('#pvBg').style.backgroundImage = themeWp(t)?.preview ? `url('${fileUrl(themeWp(t).preview)}')` : '';

  renderSideIcons();
  renderLayoutPreview();
  $('#pvName').textContent = state.profile.name;
  fillAvatar($('#pvInitial'), state.profile);
  renderClock();
}

// Barra lateral da prévia: a lupa e um círculo por site, com o ícone quando ele chega. O endereço é o
// já confirmado na aba Atalhos (o do ícone da linha): com o que está sendo digitado, cada letra virava
// um pedido de ícone ("https://g", "https://gi"...).
let sideUrls = null;
function renderSideIcons() {
  const urls = $$('#linkList img').map((img) => img.dataset.url || '');
  if (sideUrls?.join('\n') === urls.join('\n')) return;
  sideUrls = urls;
  const dots = urls.map((url) => {
    const i = document.createElement('i');
    siteIcon(url).then((src) => { if (src) i.style.backgroundImage = `url('${src}')`; });
    return i;
  });
  $('#pvSide').replaceChildren(Object.assign(document.createElement('i'), { className: 'search' }), ...dots);
}

const SEMANA = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
let shownDay = '';

function renderClock() {
  if (!state.cur) return;
  const now = new Date();
  $('#pvTime').textContent = clockText(now, state.cur.clock24 !== false);
  $('#pvDate').textContent = dateText(now);
  $('#pvHi').textContent = `${greetingNow()}, ${state.profile.name}!`;
  if (shownDay === now.toDateString()) return;
  shownDay = now.toDateString();
  $('#pvMonth').textContent = monthName(now);
  const today = String(now.getDate());
  const cells = [
    ...SEMANA.map((d) => [d, 'sem']),
    ...monthGrid(now.getFullYear(), now.getMonth()).flat().map((d) => [d, d === today ? 'hoje' : '']),
  ];
  $('#pvDays').replaceChildren(...cells.map(([text, cls]) => Object.assign(document.createElement('span'), { textContent: text, className: cls })));
}

function renderMedia(np) {
  const playing = np && np.status !== 'Closed' && np.title;
  $('#pvTrack').textContent = playing ? np.title : 'Nada tocando';
  $('#pvArtist').textContent = playing ? np.artist : '';
}

started = init();
started.catch((e) => showLog([{ ok: false, text: e.message }]));
