// Fundo do Escuro do Vitral: guarda quais sites ficam escuros e coloca o script nesses sites antes
// de a página desenhar (contentScripts.register com document_start), para não piscar branco.
/* global EscuroTemas, EscuroSites */
'use strict';

const ARQUIVOS = ['motor.js', 'temas/pinterest.js', 'content.js'];
// Pinterest já começa escuro (tem tema próprio); o resto, só quando a pessoa liga.
const PADRAO = { 'pinterest.com': true };

const { siteDe, siteValido } = globalThis.EscuroSites;
const padroes = (site) => [`*://${site}/*`, `*://*.${site}/*`];

let sites = {};
let registro = null;

async function carregar() {
  const r = await browser.storage.local.get('sites');
  sites = { ...PADRAO, ...(r.sites || {}) };
  await registrar();
}
// Um registro de cada vez: dois cliques seguidos não deixam um registro velho vivo (que manteria
// escuro um site já desligado).
let filaRegistro = Promise.resolve();
function registrar() {
  filaRegistro = filaRegistro.catch(() => {}).then(async () => {
    if (registro) { try { await registro.unregister(); } catch { /* já foi */ } registro = null; }
    const ligados = Object.keys(sites).filter((s) => sites[s] && siteValido(s));
    if (!ligados.length) return;
    registro = await browser.contentScripts.register({
      matches: ligados.flatMap(padroes),
      js: ARQUIVOS.map((file) => ({ file })),
      runAt: 'document_start',
      allFrames: true,
      matchAboutBlank: true,
    });
  });
  return filaRegistro;
}
const pronto = carregar();

async function definir(site, ligado) {
  if (!siteValido(site)) return;
  await pronto.catch(() => {});
  sites = { ...sites, [site]: !!ligado };
  await browser.storage.local.set({ sites });
  await registrar();
  // Abas já abertas desse site mudam na hora.
  const abas = await browser.tabs.query({ url: padroes(site) });
  for (const aba of abas) {
    if (ligado) {
      for (const file of ARQUIVOS) {
        await browser.tabs.executeScript(aba.id, { file, allFrames: true, runAt: 'document_start' }).catch(() => {});
      }
    } else {
      browser.tabs.sendMessage(aba.id, { tipo: 'escuro', ligado: false }).catch(() => {});
    }
  }
}

async function siteDaAba(aba) {
  try {
    const u = new URL(aba?.url || '');
    const site = /^https?:$/.test(u.protocol) ? siteDe(u.hostname) : null;
    return siteValido(site) ? site : null;
  } catch { return null; }
}

browser.runtime.onMessage.addListener((msg, sender) => {
  if (!msg || typeof msg !== 'object') return undefined;
  // Folha de estilo de outro domínio que a página não deixa o script ler.
  if (msg.tipo === 'css') {
    const url = String(msg.url || '');
    if (!/^https?:\/\//.test(url)) return Promise.resolve('');
    return fetch(url, { credentials: 'omit', cache: 'force-cache' })
      .then((r) => (r.ok && /css|text\/plain|octet/.test(r.headers.get('content-type') || 'text/css') ? r.text() : ''))
      .then((t) => t.slice(0, 4_000_000))
      .catch(() => '');
  }
  if (msg.tipo === 'estado') return pronto.catch(() => {}).then(() => ({ sites, site: msg.site, ligado: !!sites[msg.site], tema: temaDe(msg.site) }));
  if (msg.tipo === 'definir') return definir(String(msg.site || ''), msg.ligado).then(() => true);
  if (msg.tipo === 'siteDe') { const s = siteDe(msg.host); return Promise.resolve(siteValido(s) ? s : null); }
  return undefined;
});
const temaDe = (site) => Object.entries(globalThis.EscuroTemas || {}).find(([, t]) => t.dominios.includes(site))?.[0] || null;

browser.commands.onCommand.addListener(async (cmd) => {
  if (cmd !== 'alternar') return;
  const [aba] = await browser.tabs.query({ active: true, currentWindow: true });
  const site = await siteDaAba(aba);
  if (!site) return;
  await pronto;
  await definir(site, !sites[site]);
});

