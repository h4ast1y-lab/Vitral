// Fundo do Corretor do Vitral: carrega o dicionário uma vez e revisa os textos que as páginas mandam.
// Nada sai do computador: o texto vai da página para cá e volta com os erros marcados.
/* global Ortografia, ErrosComuns, Gramatica, Corretor */
'use strict';

const PADRAO = {
  ligado: true,
  sites: {}, // site -> false quando desligado só nele
  categorias: { ortografia: true, gramatica: true, pontuacao: true, estilo: true, maiusculas: false },
  abreviacoes: true,
  palavras: [], // dicionário pessoal
  desligadas: [], // regras desligadas
};
const limpar = (c = {}) => ({
  ligado: c.ligado !== false,
  sites: c.sites && typeof c.sites === 'object' ? c.sites : {},
  categorias: { ...PADRAO.categorias, ...(c.categorias || {}) },
  abreviacoes: c.abreviacoes !== false,
  palavras: Array.isArray(c.palavras) ? c.palavras.filter((w) => typeof w === 'string').slice(0, 5000) : [],
  desligadas: Array.isArray(c.desligadas) ? c.desligadas.filter((w) => typeof w === 'string') : [],
});

let config = limpar();
let corretor = null;
const pronto = (async () => {
  const ler = (f) => fetch(browser.runtime.getURL(f)).then((r) => r.text());
  const [aff, dic, freq] = await Promise.all([ler('dict/pt_BR.aff'), ler('dict/pt_BR.dic'), ler('dict/frequencia.txt')]);
  const ortografia = Ortografia.create({ aff, dic, freq });
  corretor = Corretor.create({ ortografia, gramatica: Gramatica, comuns: ErrosComuns });
  const salvo = await browser.storage.local.get('config');
  config = limpar(salvo.config);
  if (!salvo.config) await browser.storage.local.set({ config });
  ortografia.setWords(config.palavras);
})();

browser.storage.onChanged.addListener((mud, area) => {
  if (area !== 'local' || !mud.config) return;
  config = limpar(mud.config.newValue);
  corretor?.ortografia.setWords(config.palavras);
});

// Uma gravação de cada vez: duas palavras adicionadas em seguida não apagam uma à outra.
let fila = Promise.resolve();
function salvar(muda) {
  fila = fila.catch(() => {}).then(async () => {
    const atual = limpar((await browser.storage.local.get('config')).config);
    await browser.storage.local.set({ config: limpar(muda(atual) || atual) });
  });
  return fila;
}

browser.runtime.onMessage.addListener((msg) => {
  if (!msg || typeof msg !== 'object') return undefined;
  if (msg.tipo === 'revisar') {
    return pronto.then(() => {
      const texto = String(msg.texto || '').slice(0, 60000);
      const categorias = Object.entries(config.categorias).filter(([, v]) => v).map(([k]) => k);
      return corretor.revisar(texto, { categorias, abreviacoes: config.abreviacoes, desligadas: config.desligadas });
    });
  }
  if (msg.tipo === 'sugerir') return pronto.then(() => corretor.sugestoes(String(msg.palavra || '').slice(0, 80)));
  if (msg.tipo === 'adicionar') {
    const w = String(msg.palavra || '').trim().slice(0, 80);
    if (!w) return undefined;
    corretor?.ortografia.addWord(w);
    return salvar((c) => { if (!c.palavras.includes(w)) c.palavras.push(w); });
  }
  if (msg.tipo === 'desligarRegra') {
    const id = String(msg.regra || '');
    return salvar((c) => { if (id && !c.desligadas.includes(id)) c.desligadas.push(id); });
  }
  if (msg.tipo === 'pronto') return pronto.then(() => true);
  if (msg.tipo === 'estilo') return fetch(browser.runtime.getURL('content.css')).then((r) => r.text());
  return undefined;
});
