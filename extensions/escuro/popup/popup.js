// Janelinha do Escuro do Vitral: liga/desliga o site da aba atual e lista os sites escuros.
'use strict';
const $ = (id) => document.getElementById(id);
let site = null;

function chip(texto, remover) {
  const s = document.createElement('span');
  s.className = 'chip';
  s.textContent = texto;
  const b = document.createElement('button');
  b.textContent = '×';
  b.title = 'Deixar claro';
  b.onclick = remover;
  s.appendChild(b);
  return s;
}

async function definir(alvo, ligado) {
  try { await browser.runtime.sendMessage({ tipo: 'definir', site: alvo, ligado }); } catch { /* o desenho abaixo mostra como ficou */ }
  await render();
}

async function render() {
  const e = await browser.runtime.sendMessage({ tipo: 'estado', site });
  $('site').textContent = site || 'Esta página não aceita extensões';
  $('neste').disabled = !site;
  $('neste').checked = !!e.ligado;
  $('nota').textContent = e.tema ? 'Este site tem um tema escuro feito sob medida.' : site ? 'Cores trocadas automaticamente; imagens ficam como são.' : '';
  const ligados = Object.keys(e.sites).filter((s) => e.sites[s]).sort();
  $('lista').replaceChildren(...(ligados.length
    ? ligados.map((s) => chip(s, () => definir(s, false)))
    : [Object.assign(document.createElement('span'), { className: 'vazio', textContent: 'Nenhum site escuro ainda.' })]));
}

$('neste').onchange = (ev) => definir(site, ev.target.checked);

(async () => {
  const [aba] = await browser.tabs.query({ active: true, currentWindow: true });
  try {
    const u = new URL(aba?.url || '');
    site = /^https?:$/.test(u.protocol) ? await browser.runtime.sendMessage({ tipo: 'siteDe', host: u.hostname }) : null;
  } catch { site = null; }
  render();
})();
