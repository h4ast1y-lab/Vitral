// Leitor de PDF do Vitral: monta a mesa, as anotações, o painel, a busca e a estante, e liga tudo à
// janela (src/leitor/index.js). As anotações vão para o Vitral sozinhas, pouco depois de cada mudança.
import { carregarPdf, criarMesa } from './mesa.mjs';
import { criarAnotar } from './anotar.mjs';
import { criarPainel } from './painel.mjs';
import { criarBusca } from './busca.mjs';
import { criarEstante } from './estante.mjs';
import { criarFicha } from './ficha.mjs';
import { criarCronometro } from './cronometro.mjs';
import { criarHistorico, limpar, vazio } from './lib/modelo.mjs';
import { notasEmTexto, pdfAnotado } from './lib/exportar.mjs';
import { icone } from './icones.mjs';
import { cssFont } from '../shared/color.mjs';

const api = window.leitor;
const $ = (s) => document.querySelector(s);
const erroDe = (err) => String(err?.message || err || 'erro').replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

// ---------- avisos e dicas ----------
let tAviso = null;
function aviso(texto, erro = false) {
  const el = $('#aviso');
  el.textContent = texto;
  el.classList.toggle('erro', !!erro);
  el.hidden = false;
  clearTimeout(tAviso);
  tAviso = setTimeout(() => { el.hidden = true; }, erro ? 6000 : 2600);
}
function carregando(texto) {
  $('#carregando').hidden = !texto;
  if (texto) $('#carregandoTexto').textContent = texto;
}

let tDica = null;
document.addEventListener('pointerover', (e) => {
  const alvo = e.target.closest?.('[data-dica]');
  clearTimeout(tDica);
  $('#dica').hidden = true;
  if (!alvo) return;
  tDica = setTimeout(() => {
    if (!alvo.isConnected) return; // o botão saiu da página enquanto isso (a dica iria para o canto)
    const d = $('#dica');
    d.textContent = alvo.dataset.dica;
    d.hidden = false;
    const r = alvo.getBoundingClientRect();
    const x = Math.max(6, Math.min(innerWidth - d.offsetWidth - 6, r.left + r.width / 2 - d.offsetWidth / 2));
    const y = r.bottom + 8 + d.offsetHeight > innerHeight ? r.top - d.offsetHeight - 8 : r.bottom + 8;
    d.style.left = `${x}px`;
    d.style.top = `${y}px`;
  }, 450);
});
document.addEventListener('pointerdown', () => { clearTimeout(tDica); $('#dica').hidden = true; }, true);

// ---------- tema ----------
function aplicarTema(t) {
  if (!t) return;
  const r = document.documentElement.style;
  const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : d);
  const c = t.cores || {};
  r.setProperty('--accent', hex(c.accent, '#8b7cf6'));
  r.setProperty('--accent-text', hex(c.accentText, '#ffffff'));
  r.setProperty('--card', hex(c.card, '#1c1c22'));
  r.setProperty('--card-text', hex(c.cardText, '#ffffff'));
  r.setProperty('--frame', hex(c.frame, '#24232e'));
  r.setProperty('--frame-text', hex(c.frameText, '#f1f0f7'));
  if (t.fonte) r.setProperty('--fonte', `${cssFont(t.fonte, 'Segoe UI')}, var(--font-ui)`);
  document.documentElement.style.colorScheme = t.escuro === false ? 'light' : 'dark';
}

// ---------- estado ----------
const NOTAS_TRAVADAS = 'As anotações deste PDF não abriram. Elas ficam guardadas como estão: o que você marcar agora não será salvo. Feche a janela do Leitor e abra o PDF de novo.';
let doc = null; // { pdf, fp, arquivo, nome, rotulos, capa }
const historico = criarHistorico(vazio());
let sujo = false; // há anotações que ainda não foram para o disco
let motivoFalha = ''; // por que a última gravação falhou
const rotulo = (i) => doc?.rotulos?.[i] || String(i + 1);

const mesa = criarMesa({
  mesa: $('#mesa'),
  mundo: $('#mundo'),
  folhas: $('#folhas'),
  limitesExtras: () => anotar?.limitesExtras(),
  onVista: () => vistaMudou(),
  onLink: (l) => seguirLink(l),
  onTexto: (i) => busca?.pintar(i),
});
const anotar = criarAnotar({
  mesa,
  mesaEl: $('#mesa'),
  notasEl: $('#notas'),
  setasEl: $('#setas'),
  vivaEl: $('#seta-viva'),
  bolhaEl: $('#bolha'),
  historico,
  onMudou: () => {
    sujo = true;
    // Anotações travadas: o aviso volta a cada mudança (um aviso só, ao abrir, some em 6 s e o resto
    // do que se marca se perderia sem ninguém saber).
    if (doc?.notasTravadas) aviso(NOTAS_TRAVADAS, true);
    agendarSalvar();
    painel.listarAnotacoes();
    atualizarDesfazer();
  },
  aviso,
});
const painel = criarPainel({ el: $('#painel'), mesa, anotar, dados: () => historico.get(), rotulo });
const busca = criarBusca({ el: $('#busca'), mesa, rotulo, aviso });

// ---------- salvar ----------
let tSalvar = null;
let tVista = null;
function agendarSalvar() {
  clearTimeout(tSalvar);
  tSalvar = setTimeout(salvarAgora, 500);
}
async function salvarAgora() {
  clearTimeout(tSalvar);
  if (!doc || doc.notasTravadas) return;
  const d = historico.get();
  const dados = { ...d, vista: mesa.vistaAtual(), nome: doc.nome, arquivo: doc.arquivo, atualizado: Date.now() };
  const havia = sujo;
  sujo = false;
  try {
    if (!(await api.cmd('salvar', { fp: doc.fp, dados }))) throw new Error('não gravou');
  } catch (err) {
    sujo ||= havia; // se só a posição na página mudou, não há anotação por gravar
    motivoFalha = erroDe(err);
    aviso(`Não deu para salvar as anotações: ${motivoFalha}`, true);
  }
}
async function salvarRecente(extra = {}) {
  if (!doc) return;
  const i = mesa.paginaAtual();
  const n = mesa.paginas.length;
  await api.cmd('recente', { fp: doc.fp, arquivo: doc.arquivo, nome: doc.nome, paginas: n, pagina: i, progresso: n ? (i + 1) / n : 0, ...extra }).catch(() => {});
}
// Lendo: a posição vai para o disco quando a mesa para de andar.
function agendarVista() {
  clearTimeout(tVista);
  tVista = setTimeout(() => { if (doc) { salvarRecente(); salvarAgora(); } }, 1500);
}
// Devolve true se não sobrou anotação por gravar.
async function gravarTudo() {
  anotar.fecharEdicao();
  clearTimeout(tVista);
  if (doc) await Promise.all([salvarAgora(), salvarRecente()]);
  return !sujo || !doc || doc.notasTravadas;
}
// Antes de largar o PDF (fechar a janela ou abrir outro no lugar): se as anotações não foram para o
// disco, quem decide é a pessoa. Devolve 'gravou', 'perder' ou '' (ela quer ficar no PDF).
async function largarPdf(trocando) {
  while (!(await gravarTudo())) {
    const r = await api.cmd('naoSalvou', { nome: doc.nome, motivo: motivoFalha, trocando }).catch(() => 'voltar');
    if (r !== 'tentar') return r === 'perder' ? r : '';
  }
  return 'gravou';
}

// ---------- abrir ----------
let pedidoSenha = null;
function pedirSenha(motivo) {
  return new Promise((resolve) => {
    carregando(null);
    $('#senhaTexto').textContent = motivo === 'errada' ? 'Senha errada. Tente de novo.' : 'Este PDF pede uma senha para abrir.';
    $('#senha').hidden = false;
    $('#senhaCampo').value = '';
    $('#senhaCampo').focus();
    pedidoSenha = (v) => { $('#senha').hidden = true; pedidoSenha = null; if (v !== null) carregando('Abrindo…'); resolve(v); };
  });
}
$('#senhaForm').addEventListener('submit', (e) => { e.preventDefault(); pedidoSenha?.($('#senhaCampo').value); });
$('#senhaCancelar').addEventListener('click', () => pedidoSenha?.(null));
$('#senha').addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  e.preventDefault();
  e.stopPropagation();
  pedidoSenha?.(null);
});

const nomeDe = (arquivo) => String(arquivo).split(/[\\/]/).pop().replace(/\.pdf$/i, '');
let abrindo = false;
let proximo = null; // PDF pedido enquanto outro abria: abre logo depois (o último pedido vale)

// Sem PDF na mesa (a troca falhou no meio): a barra volta a ser a do começo.
function semDocumento() {
  document.body.classList.add('sem-doc');
  $('#titulo').textContent = 'Leitor do Vitral';
  $('#titulo').removeAttribute('title');
  document.title = 'Leitor do Vitral';
  mostrarEstante();
}

async function abrirArquivo(arquivo) {
  if (!arquivo) return;
  if (abrindo) { proximo = arquivo; return; }
  if (doc?.arquivo === arquivo) { esconderEstante(); return; }
  abrindo = true;
  let pdf = null;
  let antigo = null; // o PDF que estava aberto: sai da memória quando o novo entra (ou quando a troca falha)
  try {
    const largou = await largarPdf(true);
    if (!largou) return;
    carregando('Abrindo…');
    const bytes = await api.cmd('ler', arquivo);
    pdf = await carregarPdf(bytes, pedirSenha);
    const fp = String(pdf.fingerprints?.[0] || '').toLowerCase();
    // O que foi marcado no PDF antigo enquanto o novo carregava também vai para o disco (antes de ler
    // as anotações do novo: pode ser uma cópia do mesmo PDF).
    anotar.fecharEdicao();
    if (sujo && largou === 'perder') await salvarAgora(); // já disse que pode perder: tenta e segue
    else if (sujo && !(await largarPdf(true))) { pdf.loadingTask.destroy(); return; }
    // Anotações que existem mas não abriram: o PDF abre, mas nada é gravado por cima delas.
    let notasTravadas = false;
    const salvo = /^[0-9a-f]{16,64}$/.test(fp) ? await api.cmd('anotacoes', fp).catch(() => { notasTravadas = true; return null; }) : null;
    antigo = doc?.pdf ?? null;
    anotar.trocarDocumento();
    painel.limpar();
    busca.limpar();
    doc = null;
    sujo = false;
    clearTimeout(tSalvar);
    if (!(await mesa.abrir(pdf))) {
      pdf.loadingTask.destroy();
      antigo?.loadingTask.destroy();
      semDocumento();
      return;
    }
    antigo?.loadingTask.destroy(); // (no pdf.js 6 o documento não tem mais destroy())
    antigo = null;
    const rotulos = await pdf.getPageLabels().catch(() => null);
    doc = { pdf, fp, arquivo, nome: nomeDe(arquivo), rotulos: Array.isArray(rotulos) ? rotulos : null, notasTravadas };
    if (notasTravadas) aviso(NOTAS_TRAVADAS, true);
    historico.trocar(limpar(salvo, pdf.numPages));
    anotar.desenharTudo();
    mesa.restaurar(salvo?.vista && Number.isFinite(salvo.vista.z) ? salvo.vista : { pagina: 0, y: 0, z: mesa.zoomLeitura(0) });
    document.body.classList.remove('sem-doc');
    $('#titulo').textContent = doc.nome;
    $('#titulo').title = arquivo;
    document.title = `${doc.nome} · Leitor do Vitral`;
    $('#totalPaginas').textContent = `/ ${pdf.numPages}`;
    esconderEstante();
    painel.carregar();
    painel.listarAnotacoes();
    atualizarDesfazer();
    vistaMudou();
    $('#mesa').focus({ preventScroll: true });
    // Capa para a estante (só na primeira vez).
    let capa;
    if (!estante.temCapa(fp)) {
      try {
        const c = await mesa.miniatura(0, 150);
        capa = c?.toDataURL('image/jpeg', 0.78);
      } catch {}
    }
    await salvarRecente(capa ? { capa } : {});
  } catch (err) {
    // O que não ficou na mesa sai da memória (o novo, se a troca falhou, e o antigo, se já tinha saído).
    if (pdf && doc?.pdf !== pdf) pdf.loadingTask.destroy();
    if (antigo && doc?.pdf !== antigo) antigo.loadingTask.destroy();
    const nome = err?.name;
    const msg = nome === 'InvalidPDFException' ? 'Este arquivo não é um PDF válido (ou está corrompido).'
      : nome === 'PasswordException' ? 'Abertura cancelada.'
        : nome === 'MissingPDFException' ? 'O arquivo não foi encontrado.'
          : `Não deu para abrir: ${erroDe(err)}`;
    aviso(msg, true);
    if (!doc) semDocumento();
  } finally {
    carregando(null);
    abrindo = false;
    const seguinte = proximo;
    proximo = null;
    if (seguinte && seguinte !== doc?.arquivo) abrirArquivo(seguinte);
  }
}

async function escolherArquivo() {
  const f = await api.cmd('escolher').catch(() => null);
  if (f) abrirArquivo(f);
}

async function seguirLink(l) {
  if (l.url) { api.cmd('link', l.url); return; }
  const d = await mesa.destino(l.dest);
  if (d) mesa.irPara(d.pagina, { yPt: d.yPt });
}

// ---------- estante ----------
const estante = criarEstante({
  api, aviso, carregando, abrirMenu: (...a) => abrirMenu(...a), fecharMenu: () => fecharMenu(), abrirArquivo, docAtual: () => doc, erroDe,
  abrirFicha: (fp) => ficha.abrir(fp), ler: (fp) => cronometro.ler(fp), onDados: (d) => cronometro?.receber(d.cronometro),
});
const ficha = criarFicha({ api, aviso, estante, abrirArquivo, ler: (fp) => cronometro.ler(fp), erroDe });
// Antes de parar o cronômetro de um PDF, a página onde parou vai para o disco.
const cronometro = criarCronometro({
  api, aviso, estante, abrirMenu: (...a) => abrirMenu(...a), abrirFicha: (fp) => ficha.abrir(fp), docAtual: () => doc, erroDe,
  antesDeParar: () => salvarRecente(),
});
cronometro.receber(null);
const mostrarEstante = () => estante.mostrar();
const esconderEstante = () => estante.esconder();
$('#atalhos').innerHTML = [
  ['Arrastar a mesa', 'arrastar no vazio, Espaço+arrastar ou botão do meio'], ['Zoom', 'Ctrl + roda do mouse'],
  ['Grifar', 'selecione o texto e escolha a cor (1 a 5)'], ['Nota na margem', 'puxe o botão Nota da bolha (ou tecle N)'],
  ['Nota solta', 'duplo clique na mesa vazia'], ['Seta de um ponto', 'Alt + arrastar na página'],
  ['Procurar', 'Ctrl+F'], ['Ir para a página', 'Ctrl+G'], ['Desfazer / refazer', 'Ctrl+Z / Ctrl+Y'],
  ['Painel', 'F9'], ['Modo foco', 'F11'], ['Abrir outro PDF', 'Ctrl+O'],
  ['Cronômetro', 'botão do relógio na barra (vale para livros de papel)'], ['Mudar o status', 'arraste o livro até uma aba'],
].map(([a, b]) => `<div><kbd>${a}</kbd> ${b}</div>`).join('');

// ---------- barra ----------
const ICONES = {
  bPainel: 'painel', bEstante: 'estante', bAnt: 'cima', bProx: 'baixo', bMenos: 'menos', bMais: 'mais', bLargura: 'largura',
  bPaginaInteira: 'pagina', bModo: 'mao', bBusca: 'busca', bLeitura: 'leitura', bExportar: 'exportar', bFoco: 'foco',
  bMin: 'min', bMax: 'max', bFechar: 'fechar', bBuscaAnt: 'cima', bBuscaProx: 'baixo', bBuscaLista: 'lista', bBuscaFechar: 'fechar',
};
for (const [id, nome] of Object.entries(ICONES)) $(`#${id}`).innerHTML = icone(nome);

const passoZoom = (dir) => {
  const { z } = mesa.alvo; // o destino do passo anterior, se ele ainda está andando
  const niveis = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5, 6, 8];
  const prox = dir > 0 ? niveis.find((n) => n > z * 1.01) : [...niveis].reverse().find((n) => n < z * 0.99);
  if (prox) mesa.irVista(zoomCentro(prox), 170);
};
// Zoom novo mantendo o meio da tela no lugar.
function zoomCentro(z) {
  const v = mesa.alvo;
  const { W, H } = mesa.tamanho;
  const cx = (W / 2 - v.x) / v.z;
  const cy = (H / 2 - v.y) / v.z;
  return { z, x: W / 2 - cx * z, y: H / 2 - cy * z };
}
function ajustar(tipo) {
  if (!doc) return;
  const i = mesa.paginaAtual(mesa.alvo);
  if (tipo === 'pagina') { mesa.irPara(i, { z: mesa.zoomPagina(i), yPt: 0 }); return; }
  const z = tipo === 'largura' ? mesa.zoomLargura(i) : 1;
  // Mantém a mesma linha no alto da tela e centraliza a página.
  const va = mesa.vistaAtual(mesa.alvo);
  mesa.irPara(va.pagina, { z, yPt: va.y });
}

function irPagina(i) {
  if (!doc) return;
  mesa.irPara(Math.max(0, Math.min(mesa.paginas.length - 1, i)), { yPt: 0 });
}
function passoPagina(dir) {
  if (!doc) return;
  const alvo = mesa.alvo;
  let i = mesa.paginaAtual(alvo) + dir;
  // Com o zoom bem afastado, a linha de leitura cai na página de baixo da que está no alto: "anterior"
  // continua até uma que suba mesmo.
  while (dir < 0 && i > 0 && mesa.vistaDaPagina(i, { yPt: 0 }).y <= alvo.y + 1) i--;
  irPagina(i);
}
$('#bAnt').addEventListener('click', () => passoPagina(-1));
$('#bProx').addEventListener('click', () => passoPagina(1));
$('#bMenos').addEventListener('click', () => passoZoom(-1));
$('#bMais').addEventListener('click', () => passoZoom(1));
$('#bZoom').addEventListener('click', () => ajustar('real'));
$('#bLargura').addEventListener('click', () => ajustar('largura'));
$('#bPaginaInteira').addEventListener('click', () => ajustar('pagina'));
// Abre ou fecha o painel; ao abrir, afasta a página que ficaria por baixo dele.
function alternarPainel() {
  const aberto = painel.alternar();
  $('#bPainel').classList.toggle('on', aberto);
  if (!aberto || !doc) return;
  const larg = $('#painel').getBoundingClientRect().right + 16;
  const r = document.querySelector(`.pagina[data-i="${mesa.paginaAtual()}"]`)?.getBoundingClientRect();
  if (!r) return;
  const { W, H } = mesa.tamanho;
  // O que fica mais à esquerda na tela: a página ou uma nota visível na margem.
  let esq = r.left;
  for (const n of document.querySelectorAll('.nota')) {
    const q = n.getBoundingClientRect();
    if (q.bottom > 60 && q.top < H && q.right > 0) esq = Math.min(esq, q.left);
  }
  if (esq >= larg) return;
  // Empurra para a direita sem tirar a página da tela.
  const dx = Math.min(larg - Math.max(esq, 0), Math.max(0, W - 16 - r.right));
  if (dx > 4) mesa.rolar(dx, 0, true);
}
$('#bPainel').addEventListener('click', alternarPainel);
$('#bEstante').addEventListener('click', () => (!estante.aberta ? mostrarEstante() : doc && esconderEstante()));
$('#bBusca').addEventListener('click', () => (busca.aberta ? busca.fechar() : busca.abrir()));
let mao = false;
function setMao(on) {
  mao = on;
  mesa.setMao(on);
  $('#bModo').classList.toggle('on', on);
}
$('#bModo').addEventListener('click', () => setMao(!mao));

const campoPagina = $('#campoPagina');
campoPagina.addEventListener('keydown', (e) => {
  e.stopPropagation();
  if (e.key === 'Enter') {
    const t = campoPagina.value.trim();
    let i = doc?.rotulos ? doc.rotulos.indexOf(t) : -1;
    if (i < 0) i = Number.parseInt(t, 10) - 1;
    if (Number.isFinite(i) && i >= 0) irPagina(i);
    campoPagina.blur();
  } else if (e.key === 'Escape') campoPagina.blur();
});
campoPagina.addEventListener('focus', () => campoPagina.select());
campoPagina.addEventListener('blur', () => vistaMudou());

// Janela.
$('#bMin').addEventListener('click', () => api.cmd('janela', 'minimizar'));
$('#bMax').addEventListener('click', () => api.cmd('janela', 'maximizar').then(marcarJanela));
$('#bFechar').addEventListener('click', () => fecharJanela());
document.querySelector('.pegador').addEventListener('dblclick', () => api.cmd('janela', 'maximizar').then(marcarJanela));
function marcarJanela(j) {
  if (!j) return;
  $('#bMax').innerHTML = icone(j.maximizada ? 'restaurar' : 'max');
  $('#bMax').dataset.dica = j.maximizada ? 'Restaurar' : 'Maximizar';
}
// Grava a ficha aberta e as anotações e fecha. Se algo não foi gravado, a janela fica (a não ser que a
// pessoa mande fechar assim mesmo).
let fechandoJanela = false;
async function fecharJanela() {
  if (fechandoJanela) return;
  fechandoJanela = true;
  try {
    api.cmd('janela', 'saindo'); // um PDF pedido enquanto grava abre de novo, numa janela nova
    const pode = await ficha.sair() && await largarPdf(false);
    api.cmd('janela', pode ? 'fechada' : 'ficou');
  } finally { fechandoJanela = false; }
}
api.on('fechar', fecharJanela);
api.on('janela', (j) => {
  marcarJanela(j);
  if (!j.telaCheia && document.body.classList.contains('foco')) setFoco(false, false);
});
api.on('tema', aplicarTema);
api.on('abrir', (f) => abrirArquivo(f));

// ---------- foco e cor da página ----------
function setFoco(on, telaCheia = true) {
  document.body.classList.toggle('foco', on);
  $('#bFoco').innerHTML = icone(on ? 'sairFoco' : 'foco');
  if (telaCheia) api.cmd('janela', 'telaCheia');
  if (on) aviso('Modo foco: leve o mouse até o alto da tela para ver a barra. F11 ou Esc para sair.');
}
$('#bFoco').addEventListener('click', () => setFoco(!document.body.classList.contains('foco')));
document.addEventListener('pointermove', (e) => {
  if (document.body.classList.contains('foco')) document.body.classList.toggle('mostrar-barra', e.clientY < 70 || !!e.target.closest?.('.barra'));
});

let leitura = 'normal';
function setLeitura(modo, gravar = true) {
  leitura = modo;
  document.body.classList.toggle('sepia', modo === 'sepia');
  document.body.classList.toggle('noite', modo === 'noite');
  if (gravar) api.cmd('leitura', modo);
}

// Menus pequenos (cor da página, exportar).
const menuEl = $('#menu');
// alvo: o botão do menu, ou um retângulo { left, right, width, bottom } (clique com o botão direito).
function abrirMenu(alvo, itens) {
  menuEl.replaceChildren(...itens.map((it) => {
    if (it === '-') return Object.assign(document.createElement('div'), { className: 'sep' });
    const b = document.createElement('button');
    b.innerHTML = `${icone(it.icone || 'texto')}<span></span>${it.atalho ? `<small>${it.atalho}</small>` : ''}`;
    b.querySelector('span').textContent = it.nome; // nomes de coleções vêm do usuário
    if (it.on) b.classList.add('on');
    b.addEventListener('click', () => { fecharMenu(); it.acao(); });
    return b;
  }));
  menuEl.hidden = false;
  const r = alvo.getBoundingClientRect ? alvo.getBoundingClientRect() : alvo;
  const h = menuEl.offsetHeight;
  menuEl.style.left = `${Math.max(8, Math.min(innerWidth - menuEl.offsetWidth - 8, r.left + r.width / 2 - menuEl.offsetWidth / 2))}px`;
  // Sem espaço embaixo, abre para cima.
  menuEl.style.top = `${r.bottom + 10 + h > innerHeight - 8 ? Math.max(8, (r.top ?? r.bottom) - h - 10) : r.bottom + 10}px`;
}
const fecharMenu = () => { menuEl.hidden = true; };
document.addEventListener('pointerdown', (e) => {
  if (!menuEl.hidden && !e.target.closest('#menu, #bLeitura, #bExportar, #bCrono')) fecharMenu();
  if (!e.target.closest('#parar, #crono')) cronometro.desistirDeParar();
});
$('#bLeitura').addEventListener('click', (e) => {
  if (!menuEl.hidden) { fecharMenu(); return; }
  abrirMenu(e.currentTarget, [
    { nome: 'Página normal', icone: 'pagina', on: leitura === 'normal', acao: () => setLeitura('normal') },
    { nome: 'Sépia (descansa a vista)', icone: 'leitura', on: leitura === 'sepia', acao: () => setLeitura('sepia') },
    { nome: 'Noite (fundo escuro)', icone: 'leitura', on: leitura === 'noite', acao: () => setLeitura('noite') },
  ]);
});
$('#bExportar').addEventListener('click', (e) => {
  if (!menuEl.hidden) { fecharMenu(); return; }
  abrirMenu(e.currentTarget, [
    { nome: 'PDF anotado (cópia, com as notas)', icone: 'exportar', acao: exportarPdf },
    { nome: 'Anotações em texto (.md)', icone: 'texto', acao: exportarTexto },
    { nome: 'Copiar todas as anotações', icone: 'copiar', acao: copiarTexto },
    '-',
    { nome: 'Pôr numa coleção…', icone: 'colecao', acao: () => estante.menuDoAberto($('#bExportar')) },
    { nome: 'Mostrar o PDF na pasta', icone: 'pasta', acao: () => api.cmd('mostrar', doc?.arquivo) },
    { nome: 'Abrir no programa padrão (imprimir)', icone: 'abrirFora', acao: () => api.cmd('abrirFora', doc?.arquivo) },
  ]);
});

// ---------- exportar ----------
const textoDasNotas = () => notasEmTexto({ nome: doc.nome, d: historico.get(), rotulo });
async function exportarTexto() {
  if (!doc) return;
  anotar.fecharEdicao();
  try {
    const f = await api.cmd('exportar', { dados: textoDasNotas(), nome: doc.nome, tipo: 'md', arquivo: doc.arquivo });
    if (f) aviso('Anotações salvas.');
  } catch (err) { aviso(`Não deu para salvar: ${erroDe(err)}`, true); }
}
async function copiarTexto() {
  if (!doc) return;
  anotar.fecharEdicao();
  navigator.clipboard.writeText(textoDasNotas()).then(() => aviso('Anotações copiadas.'), () => aviso('Não deu para copiar.', true));
}
let fontkitPronto = null;
function carregarFontkit() {
  fontkitPronto ??= new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'vendor/fontkit/fontkit.umd.min.js';
    s.onload = () => resolve(window.fontkit || null);
    s.onerror = () => resolve(null);
    document.head.append(s);
  });
  return fontkitPronto;
}
async function exportarPdf() {
  if (!doc) return;
  anotar.fecharEdicao();
  const d = historico.get();
  if (!d.grifos.length && !d.notas.length) { aviso('Ainda não há grifos nem notas para exportar.'); return; }
  carregando('Preparando o PDF anotado…');
  try {
    const [PDFLib, fontkit, bytes, fonte] = await Promise.all([
      import('./vendor/pdf-lib/pdf-lib.min.mjs'), carregarFontkit(), api.cmd('ler', doc.arquivo), api.cmd('fonte').catch(() => null),
    ]);
    const paginas = mesa.paginas.map((p) => ({ view: p.view, rotate: p.rotate }));
    const out = await pdfAnotado({ PDFLib, fontkit, fonte, bytes, d, paginas });
    carregando(null);
    const f = await api.cmd('exportar', { dados: out, nome: doc.nome, tipo: 'pdf', arquivo: doc.arquivo });
    if (f) aviso('PDF anotado salvo. O original continua como estava.');
  } catch (err) {
    aviso(erroDe(err), true);
  } finally {
    carregando(null);
  }
}

// ---------- vista ----------
let tIndicador = null;
function vistaMudou() {
  anotar?.posicionarBolha();
  if (!doc) return;
  if (!tIndicador) {
    tIndicador = setTimeout(() => {
      tIndicador = null;
      const i = mesa.paginaAtual();
      if (document.activeElement !== campoPagina) campoPagina.value = rotulo(i);
      $('#bZoom').textContent = `${Math.round(mesa.vista.z * 100)}%`;
      $('#bAnt').disabled = i <= 0;
      $('#bProx').disabled = i >= mesa.paginas.length - 1;
      painel.marcarAtual(i);
    }, 90);
  }
  agendarVista();
}
function atualizarDesfazer() { /* os botões ficam no teclado (Ctrl+Z / Ctrl+Y) */ }

// ---------- teclado ----------
let espaco = null; // { arrastou }
const digitando = () => {
  const a = document.activeElement;
  return !!a && (a.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName));
};
document.addEventListener('keydown', (e) => {
  const ctrl = e.ctrlKey || e.metaKey;
  const k = e.key;
  if (k === 'F11') { e.preventDefault(); setFoco(!document.body.classList.contains('foco')); return; }
  if (k === 'F9' && doc) { e.preventDefault(); alternarPainel(); return; }
  if (ctrl && k.toLowerCase() === 'w') { e.preventDefault(); fecharJanela(); return; }
  if (ctrl && k.toLowerCase() === 'o') { e.preventDefault(); if (estante.aberta || !doc) escolherArquivo(); else mostrarEstante(); return; }
  if (digitando()) return;
  if (!$('#senha').hidden) return;
  if (k === 'Escape') {
    if (!menuEl.hidden) fecharMenu();
    else if (cronometro.desistirDeParar()) { /* era a pergunta do cronômetro */ }
    else if (ficha.aberta) ficha.sair();
    else if (estante.aberta && doc) esconderEstante();
    else if (anotar.selecionado || !$('#bolha').hidden) { anotar.limparSelecao(); window.getSelection()?.removeAllRanges(); }
    else if (busca.aberta) busca.fechar();
    else if (document.body.classList.contains('foco')) setFoco(false);
    return;
  }
  // Com a estante ou a ficha por cima, as teclas são delas (Delete apagava um grifo que nem se via).
  if (!doc || estante.aberta || ficha.aberta) return;
  if (ctrl && k.toLowerCase() === 'f') {
    e.preventDefault();
    const s = window.getSelection()?.toString().trim();
    busca.abrir(s && s.length < 80 ? s : '');
    return;
  }
  if (ctrl && k.toLowerCase() === 'g') { e.preventDefault(); campoPagina.focus(); return; }
  if (ctrl && !e.shiftKey && k.toLowerCase() === 'z') { e.preventDefault(); if (!anotar.desfazer()) aviso('Nada para desfazer.'); return; }
  if (ctrl && (k.toLowerCase() === 'y' || (e.shiftKey && k.toLowerCase() === 'z'))) { e.preventDefault(); if (!anotar.refazer()) aviso('Nada para refazer.'); return; }
  if (ctrl && (k === '=' || k === '+')) { e.preventDefault(); passoZoom(1); return; }
  if (ctrl && k === '-') { e.preventDefault(); passoZoom(-1); return; }
  if (ctrl && k === '0') { e.preventDefault(); ajustar('pagina'); return; }
  if (ctrl && k === '1') { e.preventDefault(); ajustar('real'); return; }
  if (ctrl && k === '2') { e.preventDefault(); ajustar('largura'); return; }
  if (ctrl) return;
  if (k === 'Delete' || k === 'Backspace') { if (anotar.apagarSelecionado()) e.preventDefault(); return; }
  if (/^[1-5]$/.test(k)) { if (anotar.corPorNumero(Number(k) - 1)) e.preventDefault(); return; }
  const low = k.toLowerCase();
  if (low === 'n') { if (anotar.notaDaSelecao()) e.preventDefault(); return; }
  if (low === 'u' && anotar.temSelecaoDeTexto()) { anotar.grifarSelecao(undefined, 'sublinhado'); return; }
  if (low === 's' && anotar.temSelecaoDeTexto()) { anotar.grifarSelecao(undefined, 'riscado'); return; }
  if (low === 'h') { setMao(true); return; }
  if (low === 'v') { setMao(false); return; }
  const { H } = mesa.tamanho;
  const passo = { ArrowDown: [0, -70], ArrowUp: [0, 70], j: [0, -70], k: [0, 70], ArrowLeft: [70, 0], ArrowRight: [-70, 0], PageDown: [0, -(H - 120)], PageUp: [0, H - 120] }[k];
  if (passo) { e.preventDefault(); mesa.rolar(passo[0], passo[1], true); return; }
  if (k === 'Home') { e.preventDefault(); irPagina(0); return; }
  if (k === 'End') { e.preventDefault(); irPagina(mesa.paginas.length - 1); return; }
  if (k === ' ') {
    e.preventDefault();
    if (!espaco) { espaco = { arrastou: false, shift: e.shiftKey }; mesa.setEspaco(true); }
  }
});
document.addEventListener('keyup', (e) => {
  if (e.key !== ' ' || !espaco) return;
  const s = espaco;
  espaco = null;
  mesa.setEspaco(false);
  // Espaço sem arrastar: desce uma tela (Shift+Espaço sobe).
  if (!s.arrastou && doc && !digitando()) mesa.rolar(0, (s.shift ? 1 : -1) * (mesa.tamanho.H - 120), true);
});
$('#mesa').addEventListener('pointermove', (e) => { if (espaco && e.buttons) espaco.arrastou = true; });
window.addEventListener('blur', () => { if (espaco) { espaco = null; mesa.setEspaco(false); } });

// ---------- arrastar um PDF para a janela ----------
let contaArrasto = 0;
const temArquivo = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
window.addEventListener('dragenter', (e) => {
  if (!temArquivo(e)) return;
  e.preventDefault();
  contaArrasto++;
  const c = estante.colecaoAtual;
  $('#soltar').firstElementChild.textContent = c ? `Solte para pôr em "${c.nome}"` : 'Solte o PDF para abrir';
  $('#soltar').hidden = false;
});
window.addEventListener('dragleave', (e) => { if (!temArquivo(e)) return; contaArrasto = Math.max(0, contaArrasto - 1); if (!contaArrasto) $('#soltar').hidden = true; });
window.addEventListener('dragover', (e) => { if (temArquivo(e)) e.preventDefault(); });
// Soltou em qualquer lugar (a ficha fica com as imagens e não passa o evento adiante): a faixa some.
window.addEventListener('drop', () => { contaArrasto = 0; $('#soltar').hidden = true; }, true);
// Com a estante aberta numa coleção, os PDFs soltos entram nela; vários de uma vez vão para a estante.
// Fora isso, o PDF solto abre.
window.addEventListener('drop', async (e) => {
  if (!temArquivo(e)) return; // um livro da própria estante (estante.mjs cuida)
  e.preventDefault();
  const pdfs = [...(e.dataTransfer?.files || [])].filter((x) => /\.pdf$/i.test(x.name));
  if (!pdfs.length) { aviso('Solte um arquivo PDF.', true); return; }
  const caminhos = [];
  for (const f of pdfs) {
    const c = api.caminhoDe(f);
    if (c && await api.cmd('arrastado', c).catch(() => false)) caminhos.push(c);
  }
  if (!caminhos.length) { aviso('Não deu para abrir esse arquivo.', true); return; }
  const colecao = estante.colecaoAtual;
  if (colecao || (estante.aberta && caminhos.length > 1)) estante.porArquivos(caminhos, colecao?.id || '');
  else abrirArquivo(caminhos[0]);
});

// ---------- começo ----------
(async () => {
  let st = null;
  try { st = await api.cmd('pronto'); } catch {}
  aplicarTema(st?.tema);
  setLeitura(st?.leitura || 'normal', false);
  marcarJanela(st?.janela);
  estante.receber(st?.estante);
  if (st?.abrir) await abrirArquivo(st.abrir);
  else if (st?.ultimo?.arquivo) await abrirArquivo(st.ultimo.arquivo);
  else mostrarEstante();
})();

// Para testes automáticos (sem efeito no uso normal).
window.__leitor = { mesa, anotar, historico, estante, ficha, cronometro, abrirArquivo, gravarTudo, get doc() { return doc; }, get sujo() { return sujo; } };
