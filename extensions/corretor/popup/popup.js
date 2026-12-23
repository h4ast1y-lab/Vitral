// Opções do Corretor do Vitral (janelinha do botão na barra do navegador).
'use strict';
const $ = (id) => document.getElementById(id);
let site = '';
let config = null;

// Uma gravação de cada vez: dois cliques seguidos não desfazem um ao outro.
let fila = Promise.resolve();
function salvar(muda) {
  fila = fila.catch(() => {}).then(async () => {
    const { config: atual = {} } = await browser.storage.local.get('config');
    const c = { ligado: true, sites: {}, categorias: {}, abreviacoes: true, palavras: [], desligadas: [], ...atual };
    muda(c);
    await browser.storage.local.set({ config: c });
  });
  return fila;
}

function chip(texto, remover) {
  const s = document.createElement('span');
  s.className = 'chip';
  s.textContent = texto;
  const b = document.createElement('button');
  b.textContent = '×';
  b.title = 'Tirar';
  b.onclick = remover;
  s.appendChild(b);
  return s;
}

function render() {
  const c = config;
  $('ligado').checked = c.ligado !== false;
  $('neste').checked = c.ligado !== false && (c.sites || {})[site] !== false;
  $('neste').disabled = !site || c.ligado === false;
  $('site').textContent = site || 'Esta página não aceita extensões';
  for (const el of document.querySelectorAll('[data-cat]')) {
    const padrao = el.dataset.cat !== 'maiusculas';
    const v = (c.categorias || {})[el.dataset.cat];
    el.checked = v === undefined ? padrao : !!v;
  }
  $('abreviacoes').checked = c.abreviacoes !== false;
  const palavras = c.palavras || [];
  $('nPalavras').textContent = palavras.length ? `· ${palavras.length}` : '';
  $('palavras').replaceChildren(...(palavras.length
    ? palavras.slice().sort((a, b) => a.localeCompare(b, 'pt-BR')).map((w) => chip(w, () => salvar((x) => { x.palavras = x.palavras.filter((p) => p !== w); })))
    : [Object.assign(document.createElement('span'), { className: 'vazio', textContent: 'Palavras que você adicionar aparecem aqui.' })]));
  const regras = c.desligadas || [];
  $('tituloRegras').hidden = !regras.length;
  $('regras').replaceChildren(...regras.map((r) => chip(r, () => salvar((x) => { x.desligadas = x.desligadas.filter((p) => p !== r); }))));
}

// O valor é lido na hora do clique: a fila pode gravar um pouco depois, com a janelinha já redesenhada.
const aoTrocar = (el, muda) => { el.onchange = () => { const v = el.checked; salvar((c) => muda(c, v)); }; };
aoTrocar($('ligado'), (c, v) => { c.ligado = v; });
aoTrocar($('neste'), (c, v) => { c.sites = { ...(c.sites || {}) }; if (v) delete c.sites[site]; else c.sites[site] = false; });
aoTrocar($('abreviacoes'), (c, v) => { c.abreviacoes = v; });
for (const el of document.querySelectorAll('[data-cat]')) {
  aoTrocar(el, (c, v) => { c.categorias = { ...(c.categorias || {}), [el.dataset.cat]: v }; });
}

browser.storage.onChanged.addListener((mud, area) => { if (area === 'local' && mud.config) { config = mud.config.newValue || {}; render(); } });
(async () => {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  try { const u = new URL(tab?.url || ''); site = /^https?:$/.test(u.protocol) ? u.hostname : ''; } catch { site = ''; }
  config = (await browser.storage.local.get('config')).config || {};
  render();
})();
