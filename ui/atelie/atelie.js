// Ateliê de Escrita no Vitral: o caderno de estudos (anotações, fichamentos, resumos e textos, em
// cadernos por matéria ou assunto, ligados aos livros da Estante do Leitor de PDF), com o visual do
// tema ativo. Veio do artefato do claude.ai; o que mudou para morar aqui:
// - os textos, o perfil e as preferências ficam em %APPDATA%\vitral\atelie (window.atelie, do preload),
//   no lugar do localStorage e do banco online do claude.ai;
// - a revisão é a do Corretor do Vitral (dicionário e regras de gramática, sem IA), feita no computador;
// - importar e exportar .md usam o conversor local (markdown.js) e a janela "Salvar como" do Windows.
(() => {
'use strict';
const $ = s => document.querySelector(s);
const ed = $('#editor');
const A = window.atelie;
const E = window.AtelieEstudo; // tipos, cadernos, modelos e grifos do Leitor (estudo.js)
const LS = {
  get(k, d) { try { const v = A.get('atelie:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { A.set('atelie:' + k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { A.del('atelie:' + k); } catch {} }
};
const norm = s => (s || '').replace(/ /g, ' ');
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rolagem = () => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
const hhmm = () => new Date().toLocaleTimeString('pt-BR', {hour:'2-digit', minute:'2-digit'});
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 3200); }
function setStatus(msg, err) { const s = $('#status'); s.textContent = msg; s.classList.toggle('err', !!err); }
// Troca o conteúdo só quando ele mudou de verdade (redesenhar igual fecharia listas e perderia cliques).
function porHtml(el, html) { if (el._html === html) return; el._html = html; el.innerHTML = html; }
// Redesenhar uma lista com o botão do mouse apertado nela perderia o clique: espera soltar.
let apertado = null;
const esperando = new Map();
function quandoSoltar(box, fn) { if (apertado && box.contains(apertado)) esperando.set(box, fn); else fn(); }
function soltou() {
  if (!apertado) return;
  setTimeout(() => { apertado = null; const l = [...esperando.values()]; esperando.clear(); for (const fn of l) fn(); }, 0); // depois do clique
}
addEventListener('pointerdown', e => { apertado = e.target; }, true);
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, soltou, true);
addEventListener('blur', soltou); // só o da janela: o dos campos não sobe até aqui
addEventListener('pointermove', e => { if (!e.buttons) soltou(); }, { capture: true, passive: true });

/* ---------- Estado global ---------- */
/* ---------- Tema do Vitral e preferências ----------
   As cores, o destaque e a letra da interface são as do tema ativo (vêm do processo principal ao abrir
   e de novo a cada tema aplicado). A única escolha daqui é a folha: cor dos cartões do tema ou papel claro. */
const cor = (v, d) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : d);
function aplicarTema(t) {
  if (!t) return;
  const r = document.documentElement, c = t.cores || {};
  const set = (k, v) => r.style.setProperty(k, v);
  set('--accent', cor(c.accent, '#8b7cf6')); set('--accent-ink', cor(c.accentText, '#ffffff'));
  set('--card', cor(c.card, '#1c1c22')); set('--card-text', cor(c.cardText, '#ffffff'));
  set('--frame', cor(c.frame, '#24232e')); set('--frame-text', cor(c.frameText, '#f1f0f7'));
  set('--field', cor(c.field, '#15151a'));
  const fonte = String(t.fonte || '').replace(/['";{}<>]/g, '').trim();
  if (fonte) set('--f-ui', `'${fonte}', "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif`);
  else r.style.removeProperty('--f-ui');
  r.dataset.tom = t.escuro === false ? 'claro' : 'escuro';
}
aplicarTema(A.tema);
try { A.onTema(aplicarTema); } catch {}

const prefs = Object.assign({ folha: 'papel', font: 'Literata', size: 16, firstIndent: false, lateral: true, regua: true, zoom: 100, margem: 96, linha: 1.72 }, LS.get('prefs', {}));
delete prefs.theme; // o claro/escuro próprio do artefato: agora quem manda é o tema do Vitral
if (!prefs.sizeV3) { if (prefs.size < 16) prefs.size = 17; prefs.sizeV3 = true; prefs.sizeV2 = true; LS.set('prefs', prefs); }
if (!prefs.sizeV2) { if (prefs.size >= 19) prefs.size = 16; prefs.sizeV2 = true; LS.set('prefs', prefs); }
// Visual de Word: a folha passa a branca uma vez; quem preferir a cor do tema volta em Exibir.
if (!prefs.pt) { prefs.pt = Math.round(prefs.size * 1.5) / 2; LS.set('prefs', prefs); } // o tamanho era em pixels; agora em pontos, como no Word
if (!prefs.word1) { prefs.folha = 'papel'; prefs.word1 = true; LS.set('prefs', prefs); }
const papel = document.head.appendChild(document.createElement('style')); // margens da impressão
function applyPrefs() {
  const branca = prefs.folha === 'papel';
  document.body.classList.toggle('folha-papel', branca);
  $('#themeBtn').setAttribute('aria-pressed', String(branca));
  $('#themeBtn').title = branca ? 'Folha branca (clique para usar a cor do tema)' : 'Folha na cor do tema (clique para usar a branca)';
  const fonte = fonteBase();
  const fb = /^(Atkinson Hyperlegible|Calibri|Arial|Verdana)$/.test(fonte) ? 'system-ui, sans-serif' : 'Georgia, serif';
  document.documentElement.style.setProperty('--f-text', `"${fonte}", ${fb}`);
  document.documentElement.style.setProperty('--size', ptBase() + 'pt');
  document.body.classList.toggle('indent-first', !!prefs.firstIndent);
  $('#firstIndentBtn').setAttribute('aria-pressed', String(!!prefs.firstIndent));
  const st = document.documentElement.style;
  st.setProperty('--linha', prefs.linha); $('#linhaSel').value = String(prefs.linha);
  st.setProperty('--margem', prefs.margem + 'px'); $('#margemSel').value = String(prefs.margem);
  st.setProperty('--zoom', prefs.zoom / 100); $('#zoom').value = prefs.zoom; $('#zoomN').textContent = prefs.zoom + '%';
  $('#regua').hidden = !prefs.regua; $('#reguaBtn').setAttribute('aria-pressed', String(!!prefs.regua));
  papel.textContent = `@page{size:A4;margin:${prefs.margem}px}`;
  desenharRegua(); pedirPaginas();
  pedirBarra(); // as caixas de fonte e tamanho
}
const mudarPref = (k, v) => { prefs[k] = v; LS.set('prefs', prefs); applyPrefs(); };
$('#linhaSel').onchange = e => { mudarPref('linha', +e.target.value); ed.focus(); };
$('#margemSel').onchange = e => { mudarPref('margem', +e.target.value); ed.focus(); };
$('#reguaBtn').onclick = () => mudarPref('regua', !prefs.regua);

/* Folha A4 como no Word: régua em centímetros, zoom e número de páginas (estimado pela altura do texto). */
const CM = 96 / 2.54, A4 = { l: 794, a: 1123 };
function desenharRegua() {
  // O zero fica na margem esquerda, como no Word.
  const m = prefs.margem / CM; let h = '';
  for (let k = Math.ceil(-m * 2); m + k / 2 < 21; k++) {
    const x = (m + k / 2) / 21 * 100;
    if (x > 0 && k) h += k % 2 ? `<i style="left:${x}%"></i>` : `<span style="left:${x}%">${Math.abs(k / 2)}</span>`;
  }
  porHtml($('#regua'), h);
}
function setZoom(z) { z = Math.max(50, Math.min(200, Math.round(z / 10) * 10)); if (z !== prefs.zoom) mudarPref('zoom', z); }
$('#zoom').oninput = e => setZoom(+e.target.value);
$('#zoomMenos').onclick = () => setZoom(prefs.zoom - 10);
$('#zoomMais').onclick = () => setZoom(prefs.zoom + 10);
$('#zoom100').onclick = () => setZoom(100);
addEventListener('wheel', e => {
  if (!e.ctrlKey) return;
  e.preventDefault();
  if (reader.hidden && !$('#view-escrever').hidden) setZoom(prefs.zoom + (e.deltaY < 0 ? 10 : -10));
}, { passive: false });
let pagT = 0;
function pedirPaginas() { pagT ||= requestAnimationFrame(() => { pagT = 0; contarPaginas(); }); }
function contarPaginas() {
  const fim = ed.lastElementChild; if (!fim || !ed.offsetParent) return;
  const topo = ed.getBoundingClientRect().top, util = (A4.a - 2 * prefs.margem) * prefs.zoom / 100;
  const pag = y => Math.max(1, Math.ceil((y - topo - 1) / util));
  const total = pag(fim.getBoundingClientRect().bottom);
  const s = getSelection(), b = s.rangeCount && ed.contains(s.anchorNode) ? blockOf(s.anchorNode) : null;
  const atual = b ? Math.min(total, pag(b.getBoundingClientRect().top + 2)) : 1;
  $('#paginas').textContent = `Página ${atual} de ${total}`;
}
// Fonte e tamanho de base: os do texto aberto (um .docx traz os dele) ou o padrão do Ateliê.
const fonteBase = () => (curMeta() || {}).fonte || prefs.font;
const ptBase = () => (curMeta() || {}).pt || prefs.pt;
$('#themeBtn').onclick = () => mudarPref('folha', prefs.folha === 'papel' ? 'tema' : 'papel');
$('#firstIndentBtn').addEventListener('mousedown', e => e.preventDefault());
$('#firstIndentBtn').onclick = () => mudarPref('firstIndent', !prefs.firstIndent);

function setHdr() {
  const h = $('#hdr'), tb = $('.toolbar-wrap'), st = document.documentElement.style;
  const hs = h.offsetParent && getComputedStyle(h).position === 'sticky' ? h.offsetHeight : 0;
  st.setProperty('--hdr', hs + 'px');
  st.setProperty('--stick', hs + (tb && tb.offsetParent ? tb.offsetHeight : 0) + 'px');
}
addEventListener('resize', setHdr);
try { const ro = new ResizeObserver(setHdr); ro.observe($('#hdr')); ro.observe($('.toolbar-wrap')); } catch {}

/* ---------- Janela estreita ---------- */
const mqMobile = matchMedia('(max-width: 760px)');
const mqSheet = matchMedia('(max-width: 980px)');
const isTouch = () => matchMedia('(pointer: coarse)').matches;
function layout() {
  const m = mqMobile.matches;
  document.body.classList.toggle('mobile', m);
  document.body.classList.toggle('sheetpanel', mqSheet.matches);
  layoutLateral(); setHdr(); panelSize(); pedirPaginas();
}
/* ---------- Abas ---------- */
// As guias da faixa de opções (Página Inicial, Inserir…) são todas da tela de escrever; "Cadernos" é a outra tela.
const TABS = ['escrever', 'biblioteca'];
let guia = 'inicio';
function setGuia(g) {
  guia = g;
  const naTela = !$('#view-escrever').hidden;
  for (const b of document.querySelectorAll('[data-rib]')) {
    b.setAttribute('aria-selected', String(naTela && b.dataset.rib === g));
    $('#rib-' + b.dataset.rib).hidden = b.dataset.rib !== g;
  }
}
function showTab(which) {
  if (!TABS.includes(which)) which = 'escrever';
  for (const t of TABS) $('#view-' + t).hidden = t !== which;
  $('#tab-biblioteca').setAttribute('aria-selected', String(which === 'biblioteca'));
  document.body.classList.toggle('em-cadernos', which === 'biblioteca');
  fecharAchar(false); setGuia(guia); pedirPaginas();
  if (which === 'biblioteca') renderLibrary();
  try { history.replaceState(null, '', '#' + which); } catch {}
}
for (const b of document.querySelectorAll('[data-rib]')) b.onclick = () => { showTab('escrever'); setGuia(b.dataset.rib); };
$('#tab-biblioteca').onclick = () => showTab('biblioteca');
$('.tabs').addEventListener('keydown', e => {
  const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return;
  const l = [...$('.tabs').children], b = l[(l.indexOf(document.activeElement) + d + l.length) % l.length];
  e.preventDefault(); b.focus(); if (b.id !== 'arquivoBtn') b.click();
});

/* Menu Arquivo */
const arqMenu = $('#arquivoMenu'), arqBtn = $('#arquivoBtn');
function abrirArquivo(on) {
  arqMenu.hidden = !on; arqBtn.setAttribute('aria-expanded', String(on));
  if (!on) return;
  const c = arqBtn.getBoundingClientRect();
  arqMenu.style.left = c.left + 'px'; arqMenu.style.top = c.bottom + 4 + 'px';
  arqMenu.querySelector('button').focus();
}
arqBtn.onclick = () => abrirArquivo(arqMenu.hidden);
arqMenu.addEventListener('click', e => { if (e.target.closest('button')) abrirArquivo(false); });
document.addEventListener('pointerdown', e => { if (!arqMenu.hidden && !arqMenu.contains(e.target) && !arqBtn.contains(e.target)) abrirArquivo(false); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !arqMenu.hidden) { e.preventDefault(); e.stopPropagation(); abrirArquivo(false); arqBtn.focus(); } }, true);
$('#salvarBtn').onclick = () => salvarJa();
async function salvarJa() { await saveNow(); if (!dirty && !falhaDisco) toast('Texto salvo.'); }
async function imprimir() { await saveNow(); showTab('escrever'); clearReview(); setTimeout(() => print(), 60); }
$('#printBtn').onclick = imprimir;

/* ---------- Sanitização (colar / importar) ---------- */
const ALLOWED = new Set(['P','H1','H2','H3','STRONG','B','EM','I','U','S','DEL','STRIKE','UL','OL','LI','BLOCKQUOTE','HR','A','BR']);
const DROP = new Set(['SCRIPT','STYLE','META','LINK','TITLE','IFRAME','OBJECT','EMBED','SVG','IMG','VIDEO','AUDIO','CANVAS','FORM','INPUT','BUTTON','SELECT','TEXTAREA','HEAD']);
function cleanNode(node, keep) {
  for (const ch of [...node.childNodes]) {
    if (ch.nodeType === 3) continue;
    if (ch.nodeType !== 1) { ch.remove(); continue; }
    let tag = ch.tagName;
    if (DROP.has(tag)) { ch.remove(); continue; }
    const st = ch.getAttribute('style') || '';
    if (tag === 'B' && /font-weight\s*:\s*(normal|400)/i.test(st)) { cleanNode(ch, keep); ch.replaceWith(...ch.childNodes); continue; }
    if (tag === 'SPAN') {
      const fmt = ch.classList.contains('fmt') && textoFmt(lerFmt(ch));
      if (fmt) { cleanNode(ch, keep); for (const a of [...ch.attributes]) ch.removeAttribute(a.name); ch.className = 'fmt'; ch.setAttribute('style', fmt); continue; }
      const bold = /font-weight\s*:\s*(bold|[6-9]00)/i.test(st), it = /font-style\s*:\s*italic/i.test(st);
      cleanNode(ch, keep);
      let frag = [...ch.childNodes];
      if (bold || it) { const w = document.createElement(bold ? 'strong' : 'em'); w.append(...frag); if (bold && it) { const e2 = document.createElement('em'); e2.append(...w.childNodes); w.append(e2); } ch.replaceWith(w); }
      else ch.replaceWith(...frag);
      continue;
    }
    if (/^H[4-6]$/.test(tag)) { const h = document.createElement('h3'); h.append(...ch.childNodes); ch.replaceWith(h); cleanNode(h, keep); continue; }
    if (['DIV','SECTION','ARTICLE','MAIN','HEADER','FOOTER','PRE','FIGURE','TD','TH'].includes(tag)) {
      const hasBlock = ch.querySelector('p,div,h1,h2,h3,h4,h5,h6,ul,ol,blockquote,section,article,table,pre');
      if (hasBlock) { cleanNode(ch, keep); ch.replaceWith(...ch.childNodes); }
      else { const p = document.createElement('p'); const al = keep && /text-align\s*:\s*(left|center|right|justify)/i.exec(st); if (al) p.setAttribute('style', 'text-align:' + al[1].toLowerCase()); p.append(...ch.childNodes); ch.replaceWith(p); cleanNode(p, keep); }
      continue;
    }
    cleanNode(ch, keep);
    if (!ALLOWED.has(tag)) { ch.replaceWith(...ch.childNodes); continue; }
    for (const a of [...ch.attributes]) {
      if (tag === 'A' && a.name === 'href') continue;
      if (keep && a.name === 'style') { const al = /text-align\s*:\s*(left|center|right|justify)/i.exec(a.value); if (al) { ch.setAttribute('style', 'text-align:' + al[1].toLowerCase()); continue; } }
      if (tag === 'OL' && a.name === 'start' && /^\d{1,5}$/.test(a.value)) continue;
      if (keep && a.name === 'class') { const c = a.value.split(/\s+/).filter(x => /^r[1-3]$/.test(x)).join(' '); if (c) { ch.setAttribute('class', c); continue; } }
      ch.removeAttribute(a.name);
    }
    if (tag === 'A' && /^\s*(javascript|data|vbscript):/i.test(ch.getAttribute('href') || '')) ch.removeAttribute('href');
  }
}
/* Formato por trecho: <span class="fmt"> com variáveis próprias no style (--ff fonte, --fs pontos, --cor,
   --re realce). Com nomes nossos, não se confundem com os estilos que o Chromium injeta sozinho. */
const FMT = {
  ff: v => { const f = v.replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 60); return f && `'${f}'`; },
  fs: v => { const n = Math.round(parseFloat(v) * 2) / 2; return n >= 1 && n <= 400 ? String(n) : ''; },
  cor: v => /^#[\da-f]{6}$/i.test(v) ? v.toLowerCase() : '',
  re: v => /^#[\da-f]{6}$/i.test(v) ? v.toLowerCase() : '',
};
function lerFmt(el) {
  const o = {};
  for (const x of (el.getAttribute('style') || '').split(';')) { const m = /^\s*--(ff|fs|cor|re)\s*:\s*(.+?)\s*$/.exec(x), v = m && FMT[m[1]](m[2]); if (v) o[m[1]] = v; }
  return o;
}
const textoFmt = o => Object.keys(FMT).filter(k => o[k]).map(k => `--${k}:${o[k]}`).join(';');

/* O Chromium injeta <span style="font-size…;color…"> ao colar/mesclar; mantém só o alinhamento */
function stripStyles(root) {
  let n = 0;
  for (const el of [...root.querySelectorAll('span,font,[style]')]) {
    if (el.closest && el.closest('mark.am') === el) continue;
    if (el.tagName === 'SPAN' || el.tagName === 'FONT') { 
      if (!el.classList.length) { el.replaceWith(...el.childNodes); n++; } else if (el.classList.contains('fmt')) {
        const f = textoFmt(lerFmt(el));
        if (!f) { el.replaceWith(...el.childNodes); n++; } else if (el.getAttribute('style') !== f) { el.setAttribute('style', f); n++; }
      }
      continue;
    }
    const al = /text-align\s*:\s*(left|center|right|justify)/i.exec(el.getAttribute('style') || '');
    const want = al ? 'text-align:' + al[1].toLowerCase() : null;
    if ((el.getAttribute('style') || null) !== want) { want ? el.setAttribute('style', want) : el.removeAttribute('style'); n++; }
  }
  return n;
}
/* Títulos não podem conter blocos: move parágrafos de dentro de h1–h3 para depois deles */
function fixHeadings(root) {
  stripStyles(root);
  const BLK = 'p,blockquote,ul,ol,h1,h2,h3,hr,div';
  let changed = false;
  for (const h of [...root.querySelectorAll('h1,h2,h3')]) {
    if (!h.isConnected && root !== h.getRootNode()) continue;
    if (!h.querySelector(BLK)) continue;
    changed = true;
    const after = [];
    let seen = false;
    for (const ch of [...h.childNodes]) {
      if (ch.nodeType === 1 && ch.matches(BLK)) seen = true;
      if (seen) after.push(ch);
    }
    h.after(...after);
    if (!h.textContent.trim()) h.remove();
  }
  return changed;
}
function sanitize(html, keep) { const t = document.createElement('template'); t.innerHTML = html; cleanNode(t.content, !!keep); fixHeadings(t.content); return t.innerHTML; }

/* ---------- HTML limpo / Markdown ---------- */
function cleanHTML() {
  const c = ed.cloneNode(true);
  c.querySelectorAll('mark.am').forEach(m => m.replaceWith(...m.childNodes));
  c.querySelectorAll('.cur').forEach(n => { n.classList.remove('cur'); if (!n.className) n.removeAttribute('class'); });
  return c.innerHTML.replace(/\u200b/g, '').replace(/<span class="fmt"[^>]*><\/span>/g, '');
}
function toMarkdown() {
  const t = document.createElement('template'); t.innerHTML = cleanHTML();
  return window.AtelieMd.htmlToMd(t.content);
}
const fromMarkdown = md => sanitize(window.AtelieMd.mdToHtml(md));

/* ---------- Editor: conteúdo inicial ---------- */
const SAMPLE = `<h2>A biblioteca do avô</h2><p>Quando era criança, passava as férias na casa do meu avô, onde havia uma biblioteca que cheirava a papel antigo. Ele me dizia que os livros, assim como as pessoas, precisam ser visitados.</p><p>Fazem muitos anos que ele se foi, mas ainda lembro da poltrona de couro perto da janela. Foi alí que li Machado de Assis pela primeira vez, sem entender metade das ironias, e voltei a ele anos depois, à procura do que tinha perdido.</p><p>Hoje, quando abro um livro velho, me pergunto se o papel guarda a memória das mãos que o seguraram. Talvez não guarde. Mas eu guardo.</p>`;
// Mexer nas marcas e nos estilos move os nós de texto, e o cursor que estava neles iria parar noutro
// lugar: guarda a seleção e a repõe.
function comSelecao(fn) {
  const s = getSelection(), a = s.anchorNode, i = s.anchorOffset, f = s.focusNode, j = s.focusOffset;
  const r = fn();
  const ok = n => n && n.nodeType === 3 && ed.contains(n);
  if (ok(a) && ok(f) && (s.anchorNode !== a || s.anchorOffset !== i || s.focusNode !== f || s.focusOffset !== j))
    s.setBaseAndExtent(a, Math.min(i, a.length), f, Math.min(j, f.length));
  return r;
}
function setEditorHTML(html, viaUndo) {
  if (viaUndo) {
    ed.focus(); document.execCommand('selectAll'); document.execCommand('insertHTML', false, html || '<p><br></p>');
  } else { ed.innerHTML = html || '<p><br></p>'; fixHeadings(ed); }
  updateCounts();
}
try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch {}

/* ---------- Documentos ---------- */
const newId = () => 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const wc = t => (norm(t).match(/[\p{L}\p{N}]+(?:[-'’][\p{L}\p{N}]+)*/gu) || []).length;
function htmlToText(html) {
  const d = document.createElement('div');
  d.innerHTML = String(html || '').replace(/<\/(p|h[1-6]|li|blockquote|div)>|<br\s*\/?>|<[uo]l\b[^>]*>/gi, m => m + '\n');
  return norm(d.textContent).replace(/\n{2,}/g, '\n').trim();
}
function metaFrom(id, html, updatedAt, criadoEm) {
  const d = document.createElement('div'); d.innerHTML = html || '';
  const text = htmlToText(html);
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const h = [...d.children].filter(el => norm(el.textContent).trim()).slice(0, 3).find(el => /^H[1-3]$/.test(el.tagName));
  const titulo = ((h ? norm(h.textContent) : lines[0]) || '').trim().slice(0, 90) || 'Sem título';
  const body = (h ? lines.filter(l => l !== norm(h.textContent).trim()) : lines.slice(1)).join(' ');
  return { id, titulo, palavras: wc(text), excerto: (body || '').slice(0, 260), criadoEm: criadoEm || updatedAt, updatedAt };
}
let docs = LS.get('docs', null);
let currentId = LS.get('currentId', null);
const persistDocs = () => LS.set('docs', docs);
if (!Array.isArray(docs)) {
  const id = newId(), t = Date.now();
  docs = [Object.assign(metaFrom(id, SAMPLE, t, t), { exemplo: true })];
  LS.set('doc:' + id, { html: SAMPLE, updatedAt: t });
  currentId = id; persistDocs(); LS.set('currentId', id);
}
if (!docs.length) { const id = newId(), t = Date.now(); docs.push({ id, titulo: 'Sem título', palavras: 0, excerto: '', criadoEm: t, updatedAt: t }); LS.set('doc:' + id, { html: '<p><br></p>', updatedAt: t }); persistDocs(); }
if (!docs.find(d => d.id === currentId)) { currentId = docs.slice().sort((a, b) => b.updatedAt - a.updatedAt)[0].id; LS.set('currentId', currentId); }
const curMeta = () => docs.find(d => d.id === currentId);
// Ficha de estudo de cada texto: tipo, caderno e livro (textos de antes ficam "Texto", sem caderno).
for (const d of docs) { d.tipo = E.tipoOk(d.tipo); d.caderno = E.limparCaderno(d.caderno); d.livro = E.limparLivro(d.livro); }

/* ---------- Estudos: livros da Estante, ficha do texto, lista lateral e menu "Novo" ---------- */
let livros = []; // [{ fp, titulo, autor, tipo: 'pdf'|'fisico', status }] da Estante do Leitor
const fechadosLat = new Set(LS.get('latFechados', [])); // cadernos recolhidos na lista lateral
const DESC_TIPO = {
  nota: 'Página datada para ideias, aulas e lembretes',
  fichamento: 'De um livro da Estante, com citações e os grifos do Leitor',
  resumo: 'Pontos principais, conceitos e perguntas para revisar',
  texto: 'Escrita livre, folha em branco',
};
const fmtDia = t => t ? new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }) : '';
async function carregarLivros() {
  try { livros = (await A.cmd('livros')) || []; } catch { livros = []; }
  renderFicha();
}
function renderCadernosDatalist() {
  porHtml($('#cadernosList'), E.cadernosDe(docs).map(c => `<option value="${esc(c.nome)}"></option>`).join(''));
}
function renderFicha() {
  const m = curMeta(); if (!m) return;
  const tSel = $('#fTipo');
  if (!tSel.options.length) tSel.innerHTML = E.TIPOS.map(t => `<option value="${t.id}">${t.nome}</option>`).join('');
  tSel.value = E.tipoOk(m.tipo);
  if (document.activeElement !== $('#fCaderno')) $('#fCaderno').value = m.caderno || '';
  const lista = livros.slice();
  if (m.livro && !lista.some(l => l.fp === m.livro.fp)) lista.unshift(Object.assign({ fora: true }, m.livro));
  const STATUS = { lendo: 'lendo', quero: 'quero ler', concluido: 'lido' };
  porHtml($('#fLivro'), '<option value="">Nenhum</option>' + lista.map(l =>
    `<option value="${esc(l.fp)}">${esc(l.titulo)}${l.autor ? ' — ' + esc(l.autor) : ''}${l.fora ? ' (fora da Estante)' : STATUS[l.status] ? ' · ' + STATUS[l.status] : ''}</option>`).join(''));
  $('#fLivro').value = m.livro ? m.livro.fp : '';
  const naEstante = m.livro && livros.find(l => l.fp === m.livro.fp);
  $('#fAbrir').hidden = !naEstante;
  $('#fGrifos').hidden = !(naEstante && naEstante.tipo === 'pdf');
  renderCadernosDatalist();
}
function mudouFicha() { persistDocs(); renderLateral(); renderFicha(); if (!$('#view-biblioteca').hidden) renderLibrary(); }
$('#fTipo').onchange = e => { const m = curMeta(); if (!m) return; m.tipo = E.tipoOk(e.target.value); mudouFicha(); };
$('#fCaderno').addEventListener('change', e => { const m = curMeta(); if (!m) return; m.caderno = E.limparCaderno(e.target.value); e.target.value = m.caderno; abrirGrupoAtual(); mudouFicha(); });
$('#fCaderno').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); ed.focus(); } });
$('#fLivro').onchange = e => {
  const m = curMeta(); if (!m) return;
  const l = livros.find(x => x.fp === e.target.value);
  m.livro = l ? E.limparLivro(l) : null;
  // Fichamento ainda com o título do modelo: ganha o título e o autor do livro.
  const h1 = ed.querySelector('h1');
  if (l && h1 && norm(h1.textContent).trim() === 'Fichamento: título do livro') {
    h1.textContent = 'Fichamento: ' + l.titulo;
    const p = h1.nextElementSibling;
    if (p && l.autor && /^Autor:\s*$/.test(norm(p.textContent).trim())) p.innerHTML = '<strong>Autor:</strong> ' + esc(l.autor);
    afterEdit();
  }
  mudouFicha();
};
$('#fAbrir').onclick = () => { const m = curMeta(); if (m && m.livro) A.cmd('abrirLivro', m.livro.fp); };
// Os grifos e notas que você fez neste PDF no Leitor vão para o fim do texto (só os que ainda não vieram).
$('#fGrifos').onclick = async () => {
  const m = curMeta(); if (!m || !m.livro) return;
  let anot;
  try { anot = await A.cmd('anotacoes', m.livro.fp); } catch { anot = null; }
  if (curMeta() !== m) return; // outro texto foi aberto enquanto os grifos vinham
  if (!anot) { toast('Não consegui ler as anotações do Leitor.'); return; }
  const r = E.anotacoesHtml(anot, m.grifosVindos);
  if (!r.ids.length) {
    toast(anot.grifos.length + anot.notas.length ? 'Nada novo: os grifos e notas deste PDF já estão no texto.' : 'Este PDF ainda não tem grifos nem notas com texto no Leitor.');
    return;
  }
  hist.registrar();
  const last = ed.lastElementChild;
  if (last && last.tagName === 'P' && !norm(last.textContent).trim()) last.remove();
  ed.insertAdjacentHTML('beforeend', sanitize(r.html) + '<p><br></p>');
  m.grifosVindos = [...(m.grifosVindos || []), ...r.ids].slice(-5000);
  afterEdit();
  const alvo = [...ed.querySelectorAll('h2')].reverse().find(h => /do Leitor$/.test(h.textContent));
  if (alvo) alvo.scrollIntoView({ block: 'start', behavior: rolagem() });
  const partes = [r.grifos ? `${r.grifos} grifo${r.grifos === 1 ? '' : 's'}` : '', r.notas ? `${r.notas} nota${r.notas === 1 ? '' : 's'}` : ''].filter(Boolean);
  toast(`${partes.join(' e ')} do Leitor no fim do texto.`);
};
addEventListener('focus', carregarLivros); // a Estante pode ter mudado enquanto a janela estava atrás

// Lista lateral: os textos agrupados por caderno, o aberto em destaque.
// Abrir um texto mostra o caderno dele mesmo que esteja recolhido, até você recolher de novo.
let latForcado = null;
const chaveCad = nome => (nome || '').toLocaleLowerCase('pt-BR');
function abrirGrupoAtual() { latForcado = chaveCad((curMeta() || {}).caderno); }
const grupoAberto = k => !fechadosLat.has(k) || k === latForcado;
function renderLateral() { quandoSoltar($('#latLista'), desenharLateral); }
function desenharLateral() {
  const box = $('#latLista');
  const q = $('#latBusca').value.trim().toLocaleLowerCase('pt-BR');
  let lista = docs.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  if (q) lista = lista.filter(d => [d.titulo, d.excerto, d.caderno, d.livro && d.livro.titulo, d.livro && d.livro.autor].join(' ').toLocaleLowerCase('pt-BR').includes(q));
  if (!lista.length) { porHtml(box, `<div class="lat-vazio">${q ? 'Nada encontrado.' : 'Nenhum texto ainda.'}</div>`); return; }
  const grupos = E.cadernosDe(lista).map(c => ({ nome: c.nome, docs: lista.filter(d => E.mesmoCaderno(d.caderno, c.nome)) }));
  const soltos = lista.filter(d => !d.caderno);
  if (soltos.length) grupos.push({ nome: '', docs: soltos });
  const item = d => {
    const info = [E.nomeDoTipo(d.tipo), d.livro ? d.livro.titulo : fmtDia(d.updatedAt)].filter(Boolean).join(' · ');
    return `<button class="lat-item${d.id === currentId ? ' now' : ''}" data-id="${d.id}" title="${esc(d.titulo)}"><b>${esc(d.titulo)}</b><span>${esc(info)}</span></button>`;
  };
  porHtml(box, grupos.map(g => {
    const k = chaveCad(g.nome);
    return `<details class="lat-grupo" data-k="${esc(k)}"${q || grupoAberto(k) ? ' open' : ''}><summary><span>${esc(g.nome || 'Sem caderno')}</span><span class="n">${g.docs.length}</span></summary>${g.docs.map(item).join('')}</details>`;
  }).join(''));
}
$('#latLista').addEventListener('click', async e => {
  const b = e.target.closest('.lat-item'); if (!b) return;
  if (b.dataset.id !== currentId) await openDoc(b.dataset.id);
  ed.focus();
});
$('#latLista').addEventListener('toggle', e => {
  const d = e.target; if (!d.classList || !d.classList.contains('lat-grupo') || $('#latBusca').value.trim()) return;
  const k = d.dataset.k;
  if (d.open === grupoAberto(k)) return; // é o desenho da lista, não um clique
  if (d.open) fechadosLat.delete(k); else { fechadosLat.add(k); if (latForcado === k) latForcado = null; }
  LS.set('latFechados', [...fechadosLat]);
}, true);
$('#latBusca').addEventListener('input', renderLateral);
const mqLat = matchMedia('(min-width: 1100px)');
function layoutLateral() {
  const on = !!prefs.lateral && mqLat.matches && !document.body.classList.contains('mobile') && !document.body.classList.contains('focus');
  $('#lateral').hidden = !on;
  $('#workspace').classList.toggle('has-lat', on);
  $('#latBtn').disabled = !mqLat.matches || document.body.classList.contains('mobile');
  $('#latBtn').setAttribute('aria-pressed', String(!!prefs.lateral));
}
function toggleLateral() { prefs.lateral = !prefs.lateral; LS.set('prefs', prefs); layoutLateral(); }
$('#latBtn').onclick = toggleLateral;
mqLat.addEventListener('change', layoutLateral);
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === '\\') { e.preventDefault(); toggleLateral(); } });

// Menu "Novo": o tipo traz um modelo; o texto entra no caderno que está à vista.
const novoMenu = $('#novoMenu');
const cadernoDoContexto = () => (!$('#view-biblioteca').hidden ? (lib.caderno || '') : ((curMeta() || {}).caderno || ''));
function abrirNovo(btn) {
  const cad = cadernoDoContexto();
  novoMenu.innerHTML = E.TIPOS.map(t => `<button role="menuitem" data-tipo="${t.id}"><b>${t.nome}</b><span>${DESC_TIPO[t.id]}</span></button>`).join('')
    + (cad ? `<div class="menu-nota">Entra no caderno “${esc(cad)}”.</div>` : '');
  novoMenu.dataset.cad = cad;
  novoMenu.hidden = false;
  const r = btn.getBoundingClientRect(), w = novoMenu.offsetWidth, h = novoMenu.offsetHeight;
  const x = r.width ? Math.max(8, Math.min(innerWidth - w - 8, r.left)) : (innerWidth - w) / 2;
  const y = r.height ? (r.bottom + 6 + h > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6) : Math.max(8, innerHeight - h - 24);
  novoMenu.style.left = x + 'px'; novoMenu.style.top = y + 'px';
  novoMenu.querySelector('button').focus();
}
const fecharNovo = () => { novoMenu.hidden = true; };
novoMenu.addEventListener('click', e => {
  const b = e.target.closest('[data-tipo]'); if (!b) return;
  fecharNovo(); newDoc(b.dataset.tipo, { caderno: novoMenu.dataset.cad });
});
document.addEventListener('pointerdown', e => { if (!novoMenu.hidden && !novoMenu.contains(e.target) && !e.target.closest('[aria-haspopup="menu"]')) fecharNovo(); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !novoMenu.hidden) { e.preventDefault(); e.stopPropagation(); fecharNovo(); } }, true);
for (const id of ['#latNovo', '#libNew']) $(id).onclick = e => { e.stopPropagation(); if (novoMenu.hidden) abrirNovo(e.currentTarget); else fecharNovo(); };
$('#newDocBtn').onclick = () => abrirNovo(arqBtn);
// Num modelo, o cursor vai para o primeiro lugar a preencher.
function cursorNoModelo(tipo, livro) {
  ed.focus();
  const alvo = tipo === 'resumo' || (tipo === 'fichamento' && !livro) ? ed.querySelector('h1')
    : [...ed.querySelectorAll('p,li')].find(el => !norm(el.textContent).trim()) || ed.lastElementChild;
  if (!alvo) return;
  const r = document.createRange(); r.selectNodeContents(alvo); r.collapse(false);
  const g = getSelection(); g.removeAllRanges(); g.addRange(r);
  alvo.scrollIntoView({ block: 'nearest' });
}
{
  const rec = LS.get('doc:' + currentId, null), m = curMeta();
  ed.innerHTML = (rec && rec.html) || '<p><br></p>'; fixHeadings(ed);
  $('#sampleNote').hidden = !(m && m.exemplo);
}
function updateDocName() { const m = curMeta(); $('#docName').textContent = m ? m.titulo : ''; renderLateral(); renderFicha(); }
abrirGrupoAtual(); updateDocName();
$('#clearSample').onclick = () => { $('#sampleNote').hidden = true; clearReview(); setEditorHTML('<p><br></p>', true); try { document.execCommand('formatBlock', false, 'p'); } catch {} updateCounts(); scheduleSave(); ed.focus(); };

/* ---------- Contagem ---------- */
// Contar lê o texto inteiro: enquanto se digita, só depois de uma pausa curta (o "Comece a escrever…" sai na hora).
let contarT = 0;
const marcarVazio = () => ed.classList.toggle('is-empty', !ed.textContent.trim() && !ed.querySelector('hr,li'));
function contarDepois() { marcarVazio(); clearTimeout(contarT); contarT = setTimeout(updateCounts, 200); }
function updateCounts() {
  clearTimeout(contarT);
  const t = norm(ed.innerText || '');
  const words = (t.match(/[\p{L}\p{N}]+(?:[-'’][\p{L}\p{N}]+)*/gu) || []).length;
  const chars = t.replace(/\n/g, '').length;
  const noSp = t.replace(/\s/g, '').length;
  $('#counts').textContent = `${words.toLocaleString('pt-BR')} palavra${words === 1 ? '' : 's'}`;
  $('#counts').title = `${chars.toLocaleString('pt-BR')} caracteres (${noSp.toLocaleString('pt-BR')} sem espaços)`;
  pedirPaginas();
  marcarVazio();
}
updateCounts();

/* ---------- Salvamento (no Vitral: %APPDATA%\vitral\atelie) ---------- */
let saveTimer = null, dirty = false, falhaDisco = false;
const statusSalvo = msg => falhaDisco ? setStatus('Não foi possível salvar. Exporte o texto.', true) : setStatus(msg);
try { A.onFalha(f => { falhaDisco = f; if (f || !dirty) statusSalvo('Salvo às ' + hhmm()); }); } catch {}
function scheduleSave() {
  dirty = true;
  setStatus('Alterações não salvas');
  clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 1200);
}
async function getDocHTML(id) { const rec = LS.get('doc:' + id, null); return rec ? rec.html : ''; }
async function saveNow() {
  clearTimeout(saveTimer);
  if (!dirty) return;
  const m = curMeta(); if (!m) return;
  dirty = false;
  const html = cleanHTML(), t = Date.now();
  Object.assign(m, metaFrom(m.id, html, t, m.criadoEm)); delete m.exemplo;
  const ok = LS.set('doc:' + m.id, { html, updatedAt: t }); persistDocs(); updateDocName();
  if (ok) { statusSalvo('Salvo às ' + hhmm()); return; }
  dirty = true; saveTimer = setTimeout(saveNow, 5000); // continua por salvar: tenta de novo
  setStatus('Não foi possível salvar. Exporte o texto.', true);
}
// Grava na hora ao fechar a janela.
addEventListener('pagehide', () => { saveNow(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNow(); });

async function openDoc(id) {
  if (currentId && id !== currentId) {
    await saveNow();
    const prev = curMeta();
    if (prev && docs.length > 1 && !prev.exemplo && !htmlToText(cleanHTML()).trim()) removeDoc(prev.id);
  }
  clearReview();
  currentId = id; LS.set('currentId', id);
  const m = curMeta(); applyPrefs();
  abrirGrupoAtual(); updateDocName(); setStatus('Abrindo…');
  const html = await getDocHTML(id);
  if (currentId !== id) return;
  fecharAchar(false);
  ed.innerHTML = html || '<p><br></p>'; fixHeadings(ed);
  dirty = false; hist.zerar();
  $('#sampleNote').hidden = !(m && m.exemplo);
  updateCounts(); statusSalvo('Salvo no Vitral');
}
// Texto novo de um tipo (anotação, fichamento, resumo ou texto), já no caderno pedido.
async function newDoc(tipo, opts) {
  tipo = E.tipoOk(typeof tipo === 'string' ? tipo : 'texto');
  const caderno = E.limparCaderno(opts && 'caderno' in opts ? opts.caderno : cadernoDoContexto());
  const livro = E.limparLivro(opts && opts.livro);
  const atual = curMeta();
  if (tipo === 'texto' && atual && !htmlToText(cleanHTML()).trim() && !atual.exemplo) {
    atual.tipo = 'texto'; atual.caderno = caderno; atual.livro = livro; delete atual.grifosVindos; delete atual.fonte; delete atual.pt; applyPrefs();
    abrirGrupoAtual(); mudouFicha(); showTab('escrever'); ed.focus(); return;
  }
  await saveNow();
  const id = newId(), t = Date.now();
  const html = E.modeloHtml(tipo, { livro, agora: t });
  docs.unshift(Object.assign(metaFrom(id, html, t, t), { tipo, caderno, livro }));
  LS.set('doc:' + id, { html, updatedAt: t }); persistDocs();
  await openDoc(id); showTab('escrever');
  cursorNoModelo(tipo, livro);
  if (tipo === 'fichamento' && !livro) { setGuia('estudo'); toast('Escolha o livro na guia Estudo, no alto da janela.'); }
}
function removeDoc(id) {
  const m = docs.find(d => d.id === id); if (!m) return null;
  if (id === currentId) { dirty = false; clearTimeout(saveTimer); }
  docs = docs.filter(d => d.id !== id); persistDocs();
  LS.del('doc:' + id);
  return m;
}
async function deleteDoc(id) {
  const m = removeDoc(id); if (!m) return;
  if (id === currentId) {
    currentId = null;
    if (docs.length) await openDoc(docs.slice().sort((a, b) => b.updatedAt - a.updatedAt)[0].id);
    else await newDoc();
  }
  renderLibrary();
  toast(`“${m.titulo}” excluído.`);
}
$('#goLib').onclick = () => showTab('biblioteca');

/* ---------- Seleção e comandos ---------- */
let lastRange = null;
document.addEventListener('selectionchange', () => {
  const s = getSelection();
  if (s.rangeCount && ed.contains(s.anchorNode)) { lastRange = s.getRangeAt(0).cloneRange(); pedirBarra(); markCurrent(); }
});
// Perguntar ao navegador o estado de cada botão custa caro: no máximo uma vez por quadro.
let barraT = 0;
function pedirBarra() { barraT ||= requestAnimationFrame(() => { barraT = 0; refreshToolbar(); }); }
function restoreSel() {
  const s = getSelection();
  // Com o cursor já no editor, vale o de agora: "lastRange" pode estar um quadro atrasado.
  if (document.activeElement === ed && s.rangeCount && ed.contains(s.anchorNode)) return;
  ed.focus();
  if (lastRange && ed.contains(lastRange.startContainer)) { s.removeAllRanges(); s.addRange(lastRange); }
}
function blockOf(node) {
  let n = node && (node.nodeType === 3 ? node.parentNode : node);
  while (n && n !== ed && !(n.parentNode === ed || /^(P|H[1-6]|LI|BLOCKQUOTE)$/.test(n.tagName))) n = n.parentNode;
  return n && n !== ed ? n : null;
}
function topBlockOf(node) { let n = node && (node.nodeType === 3 ? node.parentNode : node); while (n && n.parentNode !== ed) n = n.parentNode; return n; }
let curEl = null;
function markCurrent() {
  if (!document.body.classList.contains('focus')) return;
  const s = getSelection(); if (!s.rangeCount) return;
  const b = blockOf(s.anchorNode);
  if (b === curEl) return;
  if (curEl) { curEl.classList.remove('cur'); if (!curEl.className) curEl.removeAttribute('class'); }
  curEl = b; if (b) b.classList.add('cur');
}
function inTag(tag) { const s = getSelection(); if (!s.rangeCount) return null; let n = s.anchorNode; while (n && n !== ed) { if (n.nodeType === 1 && n.tagName === tag) return n; n = n.parentNode; } return null; }
function refreshToolbar() {
  for (const b of document.querySelectorAll('button[data-cmd]')) {
    const c = b.dataset.cmd;
    if (['bold','italic','underline','strikeThrough','justifyLeft','justifyCenter','justifyRight','justifyFull','insertUnorderedList','insertOrderedList'].includes(c)) {
      let v = false; try { v = document.queryCommandState(c); } catch {}
      b.setAttribute('aria-pressed', String(v));
    }
    if (c === 'quote') b.setAttribute('aria-pressed', String(!!inTag('BLOCKQUOTE')));
  }
  const s = getSelection();
  const tb = s.rangeCount ? topBlockOf(s.anchorNode) : null, tg = tb && tb.tagName ? tb.tagName.toLowerCase() : 'p';
  const est = inTag('BLOCKQUOTE') ? 'blockquote' : ['h1', 'h2', 'h3'].includes(tg) ? tg : 'p';
  for (const b of $('#estilos').children) b.setAttribute('aria-pressed', String(b.dataset.val === est));
  pedirPaginas();
  mostrarFonte();
}
// A caixa de fonte e a de tamanho mostram o que vale onde está o cursor.
function mostrarFonte() {
  const el = noDoCursor(), f = el && el.closest('.fmt'), o = f && ed.contains(f) ? lerFmt(f) : {};
  porOpcao($('#fontSel'), (o.ff || fonteBase()).replace(/'/g, ''));
  porOpcao($('#sizeSel'), String(ptNoCursor(el)).replace('.', ','));
}
function noDoCursor() {
  const s = getSelection(); if (!s.rangeCount || !ed.contains(s.anchorNode)) return null;
  const r = s.getRangeAt(0); let n = r.startContainer;
  if (!r.collapsed) n = textosDe(r)[0] || n; // o começo do trecho pode ser o fim do texto anterior
  return n.nodeType === 3 ? n.parentElement : n;
}
const ptNoCursor = el => el && ed.contains(el) ? Math.round(parseFloat(getComputedStyle(el).fontSize) * 0.75 / (prefs.zoom / 100) * 2) / 2 : ptBase();
function porOpcao(sel, v) {
  if (sel.value === v) return;
  let op = [...sel.options].find(x => x.value === v);
  for (const x of sel.querySelectorAll('[data-extra]')) if (x !== op) x.remove();
  if (!op) { op = new Option(v, v); op.dataset.extra = ''; sel.prepend(op); }
  sel.value = v;
}

/* ---------- Fonte, tamanho, cor e realce do trecho selecionado ----------
   Sem seleção vale para a palavra do cursor; fora de uma palavra, para o que for digitado em seguida. */
function textosDe(r) {
  if (r.startContainer.nodeType === 3 && r.startContainer === r.endContainer) return [r.startContainer];
  const l = [], w = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) {
    if (!r.intersectsNode(n) || n.parentNode === ed || /^(UL|OL)$/.test(n.parentNode.tagName)) continue;
    if ((n === r.startContainer && r.startOffset === n.length) || (n === r.endContainer && r.endOffset === 0)) continue;
    l.push(n);
  }
  return l;
}
function envolver(n, o) { const x = document.createElement('span'); x.className = 'fmt'; x.setAttribute('style', textoFmt(o)); n.replaceWith(x); x.append(n); return x; }
// Troca as propriedades de "muda" (valor vazio = tirar) em cada texto da seleção.
function formatar(muda) {
  if (ed.getAttribute('contenteditable') !== 'true') return;
  restoreSel();
  const s = getSelection(); if (!s.rangeCount) return;
  hist.registrar();
  let r = s.getRangeAt(0), volta = null;
  if (r.collapsed) {
    const n = r.startContainer, i = r.startOffset, L = /[\p{L}\p{N}\p{M}'’-]/u;
    let a = i, b = i;
    if (n.nodeType === 3) { while (a > 0 && L.test(n.data[a - 1])) a--; while (b < n.length && L.test(n.data[b])) b++; }
    if (a < i && b > i) { volta = i - a; r = document.createRange(); r.setStart(n, a); r.setEnd(n, b); }
    else {
      const t = document.createTextNode('\u200b'); // segura o formato até a primeira letra
      const f = n.nodeType === 3 && n.parentElement.closest('.fmt'), o = textoFmt(Object.assign(f ? lerFmt(f) : {}, muda));
      const br = n.nodeType === 1 && n.childNodes[i];
      r.insertNode(t); if (br && br.nodeName === 'BR') br.remove();
      if (f && ed.contains(f)) { // sai do trecho de fora: o que vem depois do cursor continua nele
        const resto = f.cloneNode(false); while (t.nextSibling) resto.append(t.nextSibling);
        f.after(t); if (resto.textContent) t.after(resto); if (!f.textContent) f.remove();
      }
      if (o) envolver(t, Object.assign(f ? lerFmt(f) : {}, muda));
      s.collapse(t, 1); afterEdit(); return;
    }
  }
  let l = textosDe(r); if (!l.length) return;
  const a = r.startContainer, ai = r.startOffset, b = r.endContainer, bi = r.endOffset;
  if (l[l.length - 1] === b && bi < b.length) b.splitText(bi);
  if (l[0] === a && ai > 0) l[0] = a.splitText(ai);
  for (const n of l) {
    const f = n.parentElement.closest('.fmt'), antes = f && ed.contains(f) ? lerFmt(f) : {};
    // O formato desce para cada pedaço de texto, para mudar só o que está na seleção.
    if (f && ed.contains(f) && !(f.childNodes.length === 1 && f.firstChild === n)) {
      const w = document.createTreeWalker(f, NodeFilter.SHOW_TEXT), dentro = []; let x; while ((x = w.nextNode())) dentro.push(x);
      for (const y of dentro) if (y.data) envolver(y, antes);
      f.replaceWith(...f.childNodes);
    }
    const p = n.parentElement, depois = Object.assign({}, antes, muda), st = textoFmt(depois);
    if (p.classList.contains('fmt')) { if (st) p.setAttribute('style', st); else p.replaceWith(n); }
    else if (st) envolver(n, depois);
  }
  // Pedaços vizinhos iguais viram um só.
  for (const f of [...ed.querySelectorAll('.fmt')]) {
    let v = f.previousSibling; while (v && v.nodeType === 3 && !v.data) { const x = v.previousSibling; v.remove(); v = x; }
    if (!f.textContent) f.remove();
    else if (v && v.nodeType === 1 && v.className === 'fmt' && v.getAttribute('style') === f.getAttribute('style')) { f.prepend(...v.childNodes); v.remove(); }
  }
  const z = l[l.length - 1];
  if (volta !== null) s.collapse(l[0], volta); else s.setBaseAndExtent(l[0], 0, z, z.length);
  afterEdit(); hist.registrar();
}
$('#fontSel').onchange = e => formatar({ ff: FMT.ff(e.target.value) });
$('#sizeSel').onchange = e => formatar({ fs: FMT.fs(e.target.value.replace(',', '.')) });
for (const [id, d] of [['#sizeUp', 1], ['#sizeDown', -1]]) {
  $(id).addEventListener('mousedown', e => e.preventDefault());
  $(id).onclick = () => {
    restoreSel();
    const T = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72], at = ptNoCursor(noDoCursor());
    const v = d > 0 ? T.find(x => x > at) : T.findLast(x => x < at); if (v) formatar({ fs: String(v) });
  };
}
// Cor do texto e realce: o botão repete a última cor; a seta abre a paleta, como no Word.
const CORES = { cor: ['#000000', '#7f7f7f', '#c00000', '#e0301e', '#ed7d31', '#bf9000', '#548235', '#00806a', '#2e75b6', '#1f3864', '#7030a0', '#c2185b'], re: ['#ffff00', '#ffe599', '#c6efce', '#b7f0ee', '#cfe2ff', '#e4d7ff', '#ffd6e7', '#f8cbad', '#d9d9d9'] };
const ultima = { cor: '#c00000', re: '#ffff00' }, corMenu = $('#corMenu');
for (const k of ['cor', 're']) {
  const b = $(`#${k}Btn`), m = $(`#${k}Mais`);
  for (const x of [b, m]) x.addEventListener('mousedown', e => e.preventDefault());
  b.onclick = () => formatar({ [k]: ultima[k] });
  m.onclick = () => {
    if (!corMenu.hidden && corMenu.dataset.k === k) { corMenu.hidden = true; return; }
    corMenu.dataset.k = k;
    corMenu.innerHTML = `<button data-c="">${k === 'cor' ? 'Cor automática' : 'Sem realce'}</button><div class="paleta">${CORES[k].map(c => `<button data-c="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')}</div>`;
    corMenu.hidden = false;
    const c = m.getBoundingClientRect(); corMenu.style.left = Math.min(c.left - 30, innerWidth - 190) + 'px'; corMenu.style.top = c.bottom + 4 + 'px';
  };
}
corMenu.addEventListener('mousedown', e => e.preventDefault());
corMenu.onclick = e => {
  const b = e.target.closest('[data-c]'); if (!b) return;
  const k = corMenu.dataset.k, c = b.dataset.c; corMenu.hidden = true;
  if (c) { ultima[k] = c; $(`#${k}Btn`).style.setProperty('--amostra', c); }
  formatar({ [k]: c });
};
document.addEventListener('pointerdown', e => { if (!corMenu.hidden && !corMenu.contains(e.target) && !e.target.closest('#corMais,#reMais')) corMenu.hidden = true; }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !corMenu.hidden) { e.preventDefault(); e.stopPropagation(); corMenu.hidden = true; } }, true);
$('#padraoBtn').addEventListener('mousedown', e => e.preventDefault());
$('#padraoBtn').onclick = () => {
  const el = noDoCursor(), f = el && el.closest('.fmt'), o = f && ed.contains(f) ? lerFmt(f) : {}, m = curMeta();
  prefs.font = (o.ff || fonteBase()).replace(/'/g, ''); prefs.pt = +(o.fs || ptBase()); LS.set('prefs', prefs);
  if (m) { delete m.fonte; delete m.pt; persistDocs(); }
  applyPrefs(); pedirBarra();
  toast(`${prefs.font}, ${String(prefs.pt).replace('.', ',')} pt é o novo padrão dos seus textos.`);
};

/* ---------- Desfazer e refazer ----------
   Próprios do Ateliê: o do navegador se perde quando a página muda o texto por fora dele (fonte, recuo,
   grifos do Leitor). Cada passo guarda o texto e o cursor; o que se digita vira um passo a cada pausa. */
const hist = (() => {
  let p = [], i = -1, t = 0, desde = 0;
  const caminho = (n, o) => { const c = [o]; for (; n && n !== ed; n = n.parentNode) c.unshift([...n.parentNode.childNodes].indexOf(n)); return n ? c : null; };
  const cursor = () => { const s = getSelection(); return s.rangeCount && ed.contains(s.anchorNode) && ed.contains(s.focusNode) ? [caminho(s.anchorNode, s.anchorOffset), caminho(s.focusNode, s.focusOffset)] : null; };
  const achar = c => { let n = ed; for (const k of c.slice(0, -1)) { if (!n.childNodes[k]) return null; n = n.childNodes[k]; } return [n, Math.min(c[c.length - 1], n.nodeType === 3 ? n.length : n.childNodes.length)]; };
  function registrar() {
    clearTimeout(t); t = 0; desde = 0;
    const chave = cleanHTML(), at = p[i], novo = { chave, html: ed.innerHTML, sel: cursor() || (at && at.sel) };
    if (at && at.chave === chave) { p[i] = novo; return; }
    p.length = i + 1; p.push(novo); if (p.length > 150) p.shift(); i = p.length - 1;
  }
  function ir(d) {
    if (reviewing || ed.getAttribute('contenteditable') !== 'true') return;
    registrar();
    if (!p[i + d]) return;
    const x = p[i += d];
    ed.innerHTML = x.html;
    for (const m of ed.querySelectorAll('mark.am')) if (!items.some(c => c.id === m.dataset.id)) m.replaceWith(...m.childNodes);
    ed.focus({ preventScroll: true });
    const a = x.sel && achar(x.sel[0]), b = x.sel && achar(x.sel[1]);
    if (a && b) { getSelection().setBaseAndExtent(...a, ...b); const bl = blockOf(a[0]); if (bl) bl.scrollIntoView({ block: 'nearest' }); }
    curEl = null; markCurrent(); contarDepois(); pedirBarra(); pruneStale(); scheduleSave();
    if (!$('#achar').hidden) procurar(true);
  }
  return {
    registrar, desfazer: () => ir(-1), refazer: () => ir(1),
    zerar() { p = []; i = -1; registrar(); },
    depois() { const h = Date.now(); desde ||= h; clearTimeout(t); t = setTimeout(registrar, h - desde > 2500 ? 0 : 500); },
  };
})();
ed.addEventListener('beforeinput', e => {
  if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') { e.preventDefault(); hist[e.inputType === 'historyUndo' ? 'desfazer' : 'refazer'](); }
  else if (!/^insert(Text|CompositionText)$|^deleteContent(Back|For)ward$/.test(e.inputType)) hist.registrar(); // colar, quebrar parágrafo: passo novo
});
function exec(cmd, val) {
  if (cmd === 'undo') return hist.desfazer();
  if (cmd === 'redo') return hist.refazer();
  if (ed.getAttribute('contenteditable') !== 'true') return;
  restoreSel();
  hist.registrar();
  if (cmd === 'removeFormat' && !getSelection().isCollapsed) formatar({ ff: '', fs: '', cor: '', re: '' });
  switch (cmd) {
    case 'estilo': {
      const q = !!inTag('BLOCKQUOTE');
      if (val === 'blockquote' && q) break;
      if (q) document.execCommand('formatBlock', false, 'p');
      document.execCommand('formatBlock', false, val); break;
    }
    case 'quote': document.execCommand('formatBlock', false, inTag('BLOCKQUOTE') ? 'p' : 'blockquote'); break;
    case 'link': openLinkPop(); return;
    case 'indent': case 'outdent': {
      if (inTag('LI')) { document.execCommand(cmd); break; }
      const b = blockOf(getSelection().anchorNode); if (!b) break;
      let lv = +((b.className.match(/\br([1-3])\b/) || [])[1] || 0);
      lv = Math.max(0, Math.min(3, lv + (cmd === 'indent' ? 1 : -1)));
      b.classList.remove('r1', 'r2', 'r3'); if (lv) b.classList.add('r' + lv); if (!b.className) b.removeAttribute('class');
      break;
    }
    default: document.execCommand(cmd, false, val);
  }
  afterEdit(); hist.registrar();
}
let emLote = false; // várias trocas seguidas ("Aceitar as sugestões"): a tela se atualiza uma vez, no fim
function afterEdit() { if (emLote) return; contarDepois(); pedirBarra(); pruneStale(); scheduleSave(); hist.depois(); }
for (const b of document.querySelectorAll('button[data-cmd]')) {
  b.addEventListener('mousedown', e => e.preventDefault());
  b.addEventListener('click', () => exec(b.dataset.cmd, b.dataset.val));
}

// "--" vira travessão ao digitar (também "–-", caso o teclado já tenha trocado o primeiro hífen)
ed.addEventListener('input', e => {
  if (e.inputType !== 'insertText' || !/-$/.test(e.data || '')) return;
  const sel = getSelection(); if (!sel.rangeCount || !sel.isCollapsed) return;
  const n = sel.anchorNode, o = sel.anchorOffset;
  if (!n || n.nodeType !== 3 || o < 2) return;
  const two = n.nodeValue.slice(o - 2, o);
  if (two !== '--' && two !== '–-') return;
  if (/(?:\S+:\/\/|www\.)\S*$/i.test(n.nodeValue.slice(0, o - 2))) return; // dentro de um endereço
  const r = document.createRange(); r.setStart(n, o - 2); r.setEnd(n, o);
  sel.removeAllRanges(); sel.addRange(r);
  document.execCommand('insertText', false, '—');
});
// Depois de apagar tudo, o navegador digita solto no editor, fora de um parágrafo (e a revisão não veria).
let emParagrafo = false;
function porEmParagrafo() {
  let n = getSelection().anchorNode; if (emParagrafo || !n || n === ed || !ed.contains(n)) return;
  while (n.parentNode !== ed) n = n.parentNode;
  if (n.nodeType !== 3 && !/^(B|STRONG|I|EM|U|S|A|SPAN|FONT)$/.test(n.tagName)) return;
  emParagrafo = true;
  try { document.execCommand('formatBlock', false, 'p'); } finally { emParagrafo = false; }
}
ed.addEventListener('input', e => {
  $('#sampleNote').hidden = true;
  if (!e.isComposing) {
    porEmParagrafo();
    const n = getSelection().anchorNode; // o espaço invisível que segurava o formato já não é preciso
    if (n && n.nodeType === 3 && n.length > 1) { const i = n.data.indexOf('\u200b'); if (i >= 0) n.deleteData(i, 1); }
  }
  if (ed.querySelector('span:not([class]),font,[style*="font"],[style*="color"]')) comSelecao(() => stripStyles(ed));
  afterEdit();
});
// No teclado ABNT2, Ctrl+Alt+1 chega como AltGr+1 ("¹", sem ctrlKey). O AltGr é o Alt da direita: com o
// da esquerda e um Ctrl apertados, é o atalho.
const apertadas = new Set();
addEventListener('keydown', e => { if (/^(Control|Alt)/.test(e.code)) apertadas.add(e.code); }, true);
addEventListener('keyup', e => apertadas.delete(e.code), true);
addEventListener('blur', () => apertadas.clear());
const ctrlAlt = () => apertadas.has('AltLeft') && (apertadas.has('ControlLeft') || apertadas.has('ControlRight'));
ed.addEventListener('keydown', e => {
  const dig = /^Digit([0-3])$/.exec(e.code);
  if (dig && ctrlAlt()) { e.preventDefault(); exec('formatBlock', dig[1] === '0' ? 'p' : 'h' + dig[1]); return; }
  const mod = e.ctrlKey || e.metaKey; if (!mod) return;
  const k = e.key.toLowerCase();
  if (k === 'k') { e.preventDefault(); exec('link'); }
  else if (e.altKey && ['0','1','2','3'].includes(e.key)) { e.preventDefault(); exec('formatBlock', e.key === '0' ? 'p' : 'h' + e.key); }
  else if (e.shiftKey && k === 'x') { e.preventDefault(); exec('strikeThrough'); }
  else if (e.shiftKey && (e.key === '7' || e.code === 'Digit7')) { e.preventDefault(); exec('insertOrderedList'); }
  else if (e.shiftKey && (e.key === '8' || e.code === 'Digit8')) { e.preventDefault(); exec('insertUnorderedList'); }
  else if (e.shiftKey && k === 'f') { e.preventDefault(); toggleFocus(); }
  else if (['b','i','u'].includes(k)) setTimeout(afterEdit, 0);
});
// Aplica fn só fora dos endereços (https://…/a--b), que não podem mudar.
const ENDERECO = /((?:[a-z][\w+.-]*:\/\/|www\.)\S+)/i;
const foraDeEnderecos = (t, fn) => t.split(ENDERECO).map((p, i) => i % 2 ? p : fn(p)).join('');
const travessoes = t => foraDeEnderecos(t, p => p.replace(/(?<!-)--(?!-)/g, '—'));
function colarHtml(html) {
  const t = document.createElement('template'); t.innerHTML = sanitize(html);
  const w = document.createTreeWalker(t.content, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) { const v = travessoes(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; }
  return t.innerHTML;
}
ed.addEventListener('paste', e => {
  const cd = e.clipboardData; if (!cd) return;
  const html = cd.getData('text/html'), txt = travessoes(cd.getData('text/plain'));
  e.preventDefault();
  if (html) document.execCommand('insertHTML', false, colarHtml(html));
  else if (txt) {
    const t = txt.replace(/\r/g, '').replace(/^\n+|\n+$/g, '');
    const parts = /\n[ \t]*\n/.test(t)
      ? t.split(/\n[ \t]*\n+/).map(p => '<p>' + esc(p.trim()).replace(/\n/g, '<br>') + '</p>')   // parágrafos com linha em branco: quebras simples são versos
      : t.split('\n').map(p => '<p>' + (esc(p.trim()) || '<br>') + '</p>');                       // sem linha em branco: cada linha é um parágrafo
    if (parts.length > 1) document.execCommand('insertHTML', false, parts.join(''));
    else document.execCommand('insertText', false, t);
  }
  comSelecao(() => stripStyles(ed));
  afterEdit();
});
// Ctrl+clique num link abre no navegador do Vitral.
ed.addEventListener('click', e => { const a = e.target.closest('a'); if (a && (e.ctrlKey || e.metaKey) && a.href) A.cmd('abrirLink', a.href); });

/* Link */
const pop = $('#linkPop');
function openLinkPop() {
  const s = getSelection(); if (!s.rangeCount) return;
  lastRange = s.getRangeAt(0).cloneRange();
  let r = lastRange.getBoundingClientRect();
  if (!r.width && !r.height) { // linha vazia: o cursor não tem retângulo, vale o do parágrafo
    const n = lastRange.startContainer;
    r = (blockOf(n) || (n === ed && ed.children[Math.min(lastRange.startOffset, ed.children.length - 1)]) || ed).getBoundingClientRect();
  }
  const a = inTag('A');
  $('#linkIn').value = a ? a.getAttribute('href') || '' : '';
  $('#linkRm').hidden = !a;
  pop.hidden = false;
  pop.style.top = Math.max(8, Math.min(innerHeight - 60, r.bottom + 8)) + 'px';
  pop.style.left = Math.max(16, Math.min(innerWidth - pop.offsetWidth - 16, r.left)) + 'px';
  $('#linkIn').focus();
}
function applyLink() {
  let u = $('#linkIn').value.trim(); pop.hidden = true;
  restoreSel();
  if (!u) return;
  if (!/^(https?:|mailto:|#)/i.test(u)) u = 'https://' + u;
  if (getSelection().isCollapsed) selecionarLink(); // só o cursor no link: troca o endereço do link inteiro
  if (getSelection().isCollapsed) document.execCommand('insertHTML', false, `<a href="${esc(u)}">${esc(u)}</a>`);
  else document.execCommand('createLink', false, u);
  afterEdit();
}
function selecionarLink() { const a = inTag('A'); if (a) getSelection().selectAllChildren(a); }
$('#linkOk').onclick = applyLink;
$('#linkRm').onclick = () => { pop.hidden = true; restoreSel(); selecionarLink(); document.execCommand('unlink'); afterEdit(); };
$('#linkIn').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); applyLink(); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); pop.hidden = true; restoreSel(); } });
document.addEventListener('mousedown', e => { if (!pop.hidden && !pop.contains(e.target)) pop.hidden = true; });

/* Localizar e substituir: os achados são realçados sem mexer no texto (CSS Highlight). */
const achar = $('#achar');
let achados = [], achadoI = -1;
const semAcento = c => { const b = c.normalize('NFD')[0].toLocaleLowerCase('pt-BR'); return b.length === 1 ? b : c; };
const chave = t => Array.from({ length: t.length }, (_, i) => semAcento(t[i])).join(''); // mesma posição, letra a letra
function faixa(u, ini, fim) {
  const r = document.createRange(); let pos = 0, comecou = false;
  for (const n of pedacos(u)) {
    const L = n ? n.nodeValue.length : 1;
    if (n && !comecou && ini < pos + L) { r.setStart(n, ini - pos); comecou = true; }
    if (n && comecou && fim <= pos + L) { r.setEnd(n, fim - pos); return r; }
    pos += L;
  }
  return null;
}
function procurar(manter) {
  const q = chave(norm($('#acharIn').value)); achados = [];
  if (q && !achar.hidden) for (const u of units()) {
    const t = chave(unitText(u));
    for (let i = t.indexOf(q); i >= 0; i = t.indexOf(q, i + q.length)) { const f = faixa(u, i, i + q.length); if (f) achados.push(f); }
  }
  achadoI = achados.length ? Math.max(0, Math.min(manter ? achadoI : 0, achados.length - 1)) : -1;
  realcar(!manter);
}
function realcar(rolar) {
  CSS.highlights.delete('achado'); CSS.highlights.delete('achado-atual');
  if (achados.length) { CSS.highlights.set('achado', new Highlight(...achados)); CSS.highlights.set('achado-atual', Object.assign(new Highlight(achados[achadoI]), { priority: 1 })); }
  $('#acharN').textContent = $('#acharIn').value ? (achados.length ? `${achadoI + 1} de ${achados.length}` : 'Nada encontrado') : '';
  $('#substUm').disabled = $('#substTudo').disabled = !achados.length;
  if (rolar && achados.length) { const c = achados[achadoI].getBoundingClientRect(); if (c.top < 200 || c.bottom > innerHeight - 80) scrollBy({ top: c.top - innerHeight / 2, behavior: rolagem() }); }
}
function andar(d) { if (!achados.length) return; achadoI = (achadoI + d + achados.length) % achados.length; realcar(true); }
function abrirAchar(subst) {
  if (!reader.hidden || document.body.classList.contains('em-cadernos')) return;
  const s = String(getSelection()).trim();
  achar.hidden = false; $('#substL').hidden = !subst;
  if (s && !s.includes('\n') && s.length < 80 && ed.contains(getSelection().anchorNode)) $('#acharIn').value = s;
  procurar(); $('#acharIn').focus(); $('#acharIn').select();
}
function fecharAchar(voltar = true) {
  if (achar.hidden) return;
  const f = achados[achadoI];
  achar.hidden = true; achados = []; realcar(false);
  if (voltar) { ed.focus({ preventScroll: true }); if (f) { const s = getSelection(); s.removeAllRanges(); s.addRange(f); } }
}
function substituir(todas) {
  if (reviewing || !achados.length) return;
  const novo = $('#substIn').value, alvos = todas ? achados.slice().reverse() : [achados[achadoI]], n = alvos.length;
  // Do fim para o começo: trocar um trecho não muda os que vêm antes.
  hist.registrar(); emLote = true;
  try {
    ed.focus({ preventScroll: true });
    for (const f of alvos) {
      const s = getSelection(); s.removeAllRanges(); s.addRange(f);
      if (novo) document.execCommand('insertText', false, novo); else document.execCommand('delete');
    }
  } finally { emLote = false; }
  afterEdit(); procurar(true); realcar(true); $(!achados.length ? '#acharIn' : todas ? '#substTudo' : '#substUm').focus(); // botão desligado não segura o foco (o Esc se perderia)
  if (todas) toast(`${n} ${n === 1 ? 'troca feita' : 'trocas feitas'}. O botão Desfazer volta tudo de uma vez.`);
}
$('#findBtn').onclick = () => abrirAchar(false);
$('#replBtn').onclick = () => abrirAchar(true);
for (const id of ['#findBtn', '#replBtn']) $(id).addEventListener('mousedown', e => e.preventDefault());
$('#acharIn').addEventListener('input', () => procurar());
$('#acharProx').onclick = () => andar(1); $('#acharAnt').onclick = () => andar(-1); $('#acharX').onclick = () => fecharAchar();
$('#substUm').onclick = () => substituir(false); $('#substTudo').onclick = () => substituir(true);
achar.addEventListener('keydown', e => {
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fecharAchar(); }
  else if (e.key === 'Enter' && e.target.id === 'acharIn') { e.preventDefault(); andar(e.shiftKey ? -1 : 1); }
  else if (e.key === 'Enter' && e.target.id === 'substIn') { e.preventDefault(); substituir(false); $('#substIn').focus(); }
});
ed.addEventListener('input', () => { if (!achar.hidden && !emLote) procurar(true); });
document.addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
  const k = e.key.toLowerCase();
  if (k === 'z' || k === 'y') { if (e.target === ed || e.target === document.body) { e.preventDefault(); exec(k === 'z' ? 'undo' : 'redo'); } }
  else if (k === 'f' || k === 'h') { e.preventDefault(); abrirAchar(k === 'h'); }
  else if (k === 'p') { e.preventDefault(); if (reader.hidden) imprimir(); }
  else if (k === 's') { e.preventDefault(); salvarJa(); }
});

/* Modo foco */
function toggleFocus() {
  const on = document.body.classList.toggle('focus');
  $('#focusBtn').setAttribute('aria-pressed', String(on)); fecharAchar(false);
  if (on && document.body.classList.contains('mobile')) ed.focus();
  if (!on && curEl) { curEl.classList.remove('cur'); if (!curEl.className) curEl.removeAttribute('class'); curEl = null; }
  else markCurrent();
  layoutLateral(); setHdr();
}
$('#focusBtn').onclick = toggleFocus;
$('#focusExit').onclick = () => { if (document.body.classList.contains('focus')) toggleFocus(); };
document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('focus')) toggleFocus(); });

/* Importar / exportar */
$('#importBtn').onclick = () => $('#fileIn').click();
// Arquivos antigos do Windows vêm em ANSI (windows-1252): lidos como UTF-8, perderiam os acentos.
async function lerTexto(f) {
  const b = new Uint8Array(await f.arrayBuffer());
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
}
// Cada arquivo importado vira um texto novo nos Cadernos; nada do texto aberto é substituído.
$('#fileIn').onchange = async e => {
  const files = [...e.target.files]; e.target.value = ''; if (!files.length) return;
  await saveNow();
  let first = null, n = 0;
  const perdeu = { imagens: 0, tabelas: 0, notas: 0 };
  for (const f of files) {
    try {
      const word = /\.docx$/i.test(f.name), d = word ? await window.AtelieDocx.docxToHtml(await f.arrayBuffer()) : null;
      const html = word ? sanitize(d.html, true) : fromMarkdown(await lerTexto(f));
      if (!htmlToText(html).trim()) continue;
      const id = newId(), t = Date.now() + n;
      const m = Object.assign(metaFrom(id, html, t, t), { tipo: 'texto', caderno: E.limparCaderno(cadernoDoContexto()), livro: null });
      if (d) { if (d.fonte) m.fonte = d.fonte; m.pt = d.pt; for (const k in perdeu) perdeu[k] += d.perdas[k]; }
      docs.unshift(m); LS.set('doc:' + id, { html, updatedAt: t });
      if (!first) first = id; n++;
    } catch (e) { console.error('abrir ' + f.name + ': ' + e.message); }
  }
  persistDocs();
  if (!n) { toast('Não consegui ler esse arquivo. Ele precisa ser .docx, .md ou .txt e ter algum texto (o .doc antigo não abre: salve como .docx no Word).'); return; }
  await openDoc(first); showTab('escrever'); renderLibrary();
  const falta = [perdeu.imagens && 'imagens não vieram', perdeu.tabelas && 'tabelas viraram parágrafos', perdeu.notas && 'notas de rodapé não vieram'].filter(Boolean).join('; ');
  toast((n === 1 ? `“${curMeta().titulo}” aberto como texto novo.` : `${n} textos abertos nos Cadernos.`) + (falta ? ` Atenção: ${falta}.` : ''));
};
function docTitle() { const t = metaFrom('x', cleanHTML(), 0, 0).titulo.slice(0, 60); return (t || 'texto').replace(/[\\/:*?"<>|]+/g, '').trim() || 'texto'; }
// Entrelinha do Ateliê -> a do Word (1 = simples).
const LINHA_WORD = { 1.2: 1, 1.38: 1.15, 1.72: 1.5, 2.4: 2 };
$('#docxBtn').onclick = async () => {
  await saveNow();
  try {
    const t = document.createElement('template'); t.innerHTML = cleanHTML();
    const bytes = await window.AtelieDocx.htmlToDocx(t.content, { fonte: fonteBase(), pt: ptBase(), margem: prefs.margem, linha: LINHA_WORD[prefs.linha] || 1.5, primeiraLinha: !!prefs.firstIndent, titulo: docTitle() });
    const r = await A.cmd('salvar', { filename: docTitle() + '.docx', bytes });
    if (r && r.ok) toast('Arquivo do Word salvo.');
  } catch { toast('Não deu para salvar. Se o arquivo estiver aberto no Word, feche-o e tente de novo.'); }
};
$('#exportBtn').onclick = async () => {
  const md = toMarkdown();
  try {
    const r = await A.cmd('salvar', { filename: docTitle() + '.md', texto: md });
    if (r && r.ok) toast('Arquivo salvo.');
  } catch { toast(await copyText(md) ? 'Não deu para salvar. Copiei o Markdown para a área de transferência.' : 'Não deu para salvar nem copiar. Tente de novo.'); }
};
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; }
  catch {
    const ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.append(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch {} ta.remove(); return ok;
  }
}
$('#copyMdBtn').onclick = async () => { const ok = await copyText(toMarkdown()); toast(ok ? 'Markdown copiado.' : 'Não consegui copiar. Tente de novo.'); };

/* ================== REVISÃO (Corretor do Vitral) ==================
   O mesmo motor do Corretor da extensão do LibreWolf, rodando no computador (processo principal, numa
   thread própria): dicionário do LibreOffice, lista de erros comuns e regras de gramática (crase,
   "houveram", mais/mas, porquês…). Sem IA e sem internet. Nada muda no texto sem você aceitar.
   Tipos no painel: fix = ortografia, obs = gramática, sty = pontuação e estilo, rep = repetições. */
let items = [];          // {id, kind, original, sugs: [...], sugestao, regra, msg, palavra}
let reviewing = false, reviewGen = 0;
const filt = { fix: true, obs: true, rep: true, sty: true };
let panelMode = 'review'; // 'review' (Revisar) ou 'rep' (Repetições)
let reviewNote = '';
const KIND = { ortografia: 'fix', gramatica: 'obs', pontuacao: 'sty', estilo: 'sty', maiusculas: 'sty' };
const NOME_KIND = { fix: 'Ortografia', obs: 'Gramática', sty: 'Pontuação e estilo', rep: 'Repetição' };
// Dicionário pessoal e regras desligadas (só do Ateliê; a extensão do navegador guarda os dela).
const corr = Object.assign({ palavras: [], desligadas: [] }, LS.get('corretor', {}));
corr.palavras = Array.isArray(corr.palavras) ? corr.palavras.filter(w => typeof w === 'string') : [];
corr.desligadas = Array.isArray(corr.desligadas) ? corr.desligadas.filter(w => typeof w === 'string') : [];
const saveCorr = () => LS.set('corretor', { palavras: corr.palavras, desligadas: corr.desligadas });
function setBusy(b) { $('#reviewBtn').disabled = b; $('#repBtn').disabled = b; }

// Blocos do editor com texto próprio (parágrafos, títulos, itens de lista, citações). O texto de um bloco
// dentro de outro (uma lista dentro de um item) é só do de dentro.
function units() { return [...ed.querySelectorAll('p,h1,h2,h3,h4,li,blockquote,div')].filter(u => unitText(u).trim()); }
// Os nós de texto de um bloco, na ordem; null = quebra (<br> ou um bloco dentro dele).
function* pedacos(u) {
  for (const n of u.childNodes) {
    if (n.nodeType === 3) yield n;
    else if (n.nodeType === 1) { if (n.matches('br,p,h1,h2,h3,h4,li,blockquote,div,ul,ol,hr')) yield null; else yield* pedacos(n); }
  }
}
// Texto do bloco com as quebras como "\n" (versos): as posições batem com as de wrapRange.
function unitText(u) { let out = ''; for (const n of pedacos(u)) out += n ? n.nodeValue : '\n'; return norm(out); }
const isQuote = u => !!(u && u.closest && u.closest('blockquote'));

// Palavras que não contam como repetição (artigos, preposições, verbos de ligação…).
const STOP = new Set(('a o as os um uma uns umas de do da dos das em no na nos nas por pelo pela pelos pelas para pra com sem sob sobre entre até após ante e ou mas nem que se como quando onde quem qual quais cujo cuja porque pois porém contudo todavia logo então também já ainda não sim mais menos muito muita muitos muitas pouco tão tanto tanta só apenas é ser foi era são estar está estava estão ter tem tinha têm há havia isso isto aquilo esse essa esses essas este esta estes estas aquele aquela aqueles aquelas ele ela eles elas eu tu você vocês nós me te lhe nos vos lhes meu minha meus minhas seu sua seus suas nosso nossa nossos nossas dele dela deles delas ao aos à às num numa outro outra outros outras cada aqui ali lá cá assim bem mal sua seu foram será seria pode podem').split(' '));

function wrapRange(unit, start, end, kind, id) {
  const segs = []; let pos = 0;
  for (const n of pedacos(unit)) {
    if (!n) { pos += 1; if (pos >= end) break; continue; }
    const L = n.nodeValue.length, a = Math.max(start, pos), b = Math.min(end, pos + L);
    if (a < b) { if (n.parentElement.closest('mark.am')) return false; segs.push([n, a - pos, b - pos]); }
    pos += L; if (pos >= end) break;
  }
  if (!segs.length) return false;
  for (let [node, a, b] of segs) {
    if (b < node.nodeValue.length) node.splitText(b);
    if (a > 0) node = node.splitText(a);
    const m = document.createElement('mark');
    m.className = 'am am-' + kind;
    m.dataset.id = id;
    node.replaceWith(m); m.append(node);
  }
  return true;
}
function marksOf(id) { return [...ed.querySelectorAll(`mark.am[data-id="${id}"]`)]; }
function unwrap(id) { const ms = marksOf(id); if (ms.length) comSelecao(() => { for (const m of ms) m.replaceWith(...m.childNodes); }); }
function markText(id) { return marksOf(id).map(m => m.textContent).join(''); }

function lockEditor(on) { ed.setAttribute('contenteditable', on ? 'false' : 'true'); }
function panelSize() {
  const p = $('#panel'), on = !p.hidden && document.body.classList.contains('sheetpanel');
  document.body.classList.toggle('panel-open', on);
  document.documentElement.style.setProperty('--panelH', on ? p.offsetHeight + 'px' : '0px');
}
try { new ResizeObserver(panelSize).observe($('#panel')); } catch {}
function setPanelCollapsed(c) {
  const p = $('#panel'); p.classList.toggle('collapsed', c);
  $('#panelToggle').setAttribute('aria-expanded', String(!c));
  $('#panelToggle').setAttribute('aria-label', c ? 'Expandir painel' : 'Recolher painel');
  panelSize();
}
function showPanel(on) {
  $('#panel').hidden = !on; $('#workspace').classList.toggle('has-panel', on);
  if (on) setPanelCollapsed(false);
  panelSize();
}
$('#panelToggle').onclick = () => setPanelCollapsed(!$('#panel').classList.contains('collapsed'));
function clearReview() {
  reviewGen++;
  if (reviewing) { reviewing = false; lockEditor(false); setBusy(false); $('#progress').hidden = true; }
  comSelecao(() => ed.querySelectorAll('mark.am').forEach(m => m.replaceWith(...m.childNodes)));
  ed.normalize();
  items = []; reviewNote = ''; renderPanel(); showPanel(false);
}
$('#closePanel').onclick = clearReview;
$('#reviewBtn').onclick = () => runReview();
$('#repBtn').onclick = () => runRepetitions();
$('#stopBtn').onclick = () => clearReview();

function startPanel(mode, label, phase) {
  panelMode = mode;
  $('#chipRep').hidden = mode !== 'rep';
  for (const f of ['fix', 'obs', 'sty']) $(`#filters [data-f="${f}"]`).hidden = mode === 'rep';
  $('#progress').hidden = false; showPanel(true);
  $('#progLabel').innerHTML = label;
  $('#progPhase').textContent = phase;
  renderPanel();
}
function endPanel() {
  reviewing = false;
  lockEditor(false); setBusy(false);
  $('#progress').hidden = true;
}

async function runReview() {
  if (reviewing) return;
  clearReview();
  const us = units().filter(u => !isQuote(u));
  if (!us.length) { toast(units().length ? 'Só há citações neste texto: elas não são revisadas.' : 'Escreva algo antes de revisar.'); return; }
  if (dirty) saveNow();
  const gen = ++reviewGen;
  reviewing = true; lockEditor(true); setBusy(true);
  startPanel('review', '<b>Texto inteiro</b>Revisando', 'Conferindo ortografia, gramática e pontuação…');
  const textos = us.map(unitText);
  let r = null;
  try {
    r = await A.cmd('revisar', {
      blocos: us.map((u, i) => ({ texto: textos[i], semMaiusculas: u.tagName === 'LI' || !!u.closest('li') })),
      opcoes: { palavras: corr.palavras, desligadas: corr.desligadas, abreviacoes: false }
    });
  } catch { r = null; }
  if (gen !== reviewGen) return; // limpo ou parado no meio
  endPanel();
  const errors = [];
  if (!r || !r.ok || !Array.isArray(r.itens)) errors.push({ msg: r && r.code === 'demorou' ? 'A revisão demorou demais e foi interrompida. Tente de novo.' : 'O Corretor não conseguiu revisar agora. Tente de novo.' });
  else {
    let k = 0;
    r.itens.forEach((lista, i) => {
      const u = us[i];
      if (!u || !u.isConnected || unitText(u) !== textos[i] || !Array.isArray(lista)) return;
      // Do fim para o começo: marcar um trecho não muda as posições dos anteriores.
      for (const s of lista.slice().sort((a, b) => b.inicio - a.inicio)) {
        const kind = KIND[s.tipo] || 'sty';
        const original = textos[i].slice(s.inicio, s.fim);
        if (!original) continue;
        // Linha depois de uma quebra (verso) pode começar com minúscula.
        if (s.regra === 'inicio-frase' && /\n\s*$/.test(textos[i].slice(0, s.inicio))) continue;
        const sugs = (Array.isArray(s.sugestoes) ? s.sugestoes : []).filter(x => typeof x === 'string' && x !== original);
        const id = 'c' + (++k);
        if (!wrapRange(u, s.inicio, s.fim, kind, id)) continue;
        items.push({ id, kind, u: i, at: s.inicio, original, sugs, sugestao: sugs.length ? sugs[0] : null, regra: String(s.regra || ''), msg: String(s.msg || ''), palavra: String(s.palavra || '') });
      }
    });
    items.sort((a, b) => a.u - b.u || a.at - b.at);
  }
  const nQ = units().filter(isQuote).length;
  reviewNote = nQ ? `Citações (${nQ} bloco${nQ === 1 ? '' : 's'}) ficam como estão: não são revisadas.` : '';
  renderPanel(errors);
  if (!items.length && !errors.length) toast('Nenhum problema encontrado.');
}

/* ---------- Repetições (só quando você pede) ----------
   Contadas pelo próprio app: a MESMA palavra 3 vezes em até 50 palavras, ou 2 vezes em até 8.
   Cada grupo fica marcado no texto; trocar ou não é com você. */
const REP_WIN3 = 50, REP_WIN2 = 8, REP_MAX_GROUPS = 12;
function findExcess(us) {
  const toks = [], proper = new Set();
  us.forEach((u, ui) => {
    if (isQuote(u) || /^H[1-4]$/.test(u.tagName)) return;
    const t = unitText(u), re = /\p{L}+(?:-\p{L}+)*/gu; let m;
    while ((m = re.exec(t))) {
      const w = m[0].toLocaleLowerCase('pt-BR'), pre = t.slice(0, m.index);
      const b = pre.replace(/[\s"“'‘(—–-]+$/u, '');
      const sentStart = !b || /[.!?…:]$/.test(b) || /\n[\s"“'‘(—–-]*$/u.test(pre);
      if (/^\p{Lu}/u.test(m[0]) && !sentStart) proper.add(w);   // maiúscula no meio da frase = nome próprio
      toks.push({ ui, s: m.index, e: m.index + m[0].length, w, orig: m[0] });
    }
  });
  const by = new Map();
  toks.forEach((t, i) => { if (t.w.length < 4 || STOP.has(t.w)) return; if (!by.has(t.w)) by.set(t.w, []); by.get(t.w).push(i); });
  const groups = [];
  for (const [w, idx] of by) {
    if (proper.has(w) || idx.length < 2) continue;
    const flag = idx.map(() => false);
    for (let i = 0; i < idx.length; i++) {
      if (i + 2 < idx.length && idx[i + 2] - idx[i] <= REP_WIN3) flag[i] = flag[i + 1] = flag[i + 2] = true;
      if (i + 1 < idx.length && idx[i + 1] - idx[i] <= REP_WIN2) flag[i] = flag[i + 1] = true;
    }
    let cur = null;
    for (let i = 0; i < idx.length; i++) {
      if (!flag[i]) { cur = null; continue; }
      if (cur && idx[i] - cur[cur.length - 1] <= REP_WIN3) cur.push(idx[i]);
      else { cur = [idx[i]]; groups.push({ w, occ: cur }); }
    }
  }
  for (const g of groups) g.span = g.occ[g.occ.length - 1] - g.occ[0] + 1;
  groups.sort((a, b) => b.occ.length / b.span - a.occ.length / a.span);
  return { toks, groups: groups.filter(g => g.occ.length >= 2).slice(0, REP_MAX_GROUPS) };
}
function runRepetitions() {
  if (reviewing) return;
  clearReview();
  const us = units();
  if (!us.length) { toast('Escreva algo antes de procurar repetições.'); return; }
  const { toks, groups } = findExcess(us);
  if (!groups.length) { toast('Nenhuma palavra se repete em excesso neste texto.'); return; }
  startPanel('rep', `<b>${groups.length} grupo${groups.length === 1 ? '' : 's'}</b>de palavras repetidas`, '');
  groups.forEach((g, k) => {
    const id = 'r' + k;
    // Do fim para o começo, pelo mesmo motivo da revisão.
    const ok = g.occ.slice().reverse().filter(i => { const t = toks[i]; return wrapRange(us[t.ui], t.s, t.e, 'rep', id); }).length;
    if (!ok) return;
    const first = toks[g.occ[0]];
    items.push({ id, kind: 'rep', u: first.ui, at: first.s, original: markText(id), sugs: [], sugestao: null, regra: '', palavra: g.w,
      msg: `“${g.w}” aparece ${g.occ.length} vezes em ${g.span} palavras. Se não for de propósito, varie com um sinônimo, um pronome ou cortando uma das vezes.` });
  });
  items.sort((a, b) => a.u - b.u || a.at - b.at);
  endPanel();
  renderPanel();
}

// Trecho só de espaços fica legível no cartão: "(2 espaços)", "(apagar)".
const visivel = s => !s ? '<em>(apagar)</em>' : s.trim() ? esc(s) : `<em>(${s.length === 1 ? 'um espaço' : s.length + ' espaços'})</em>`;
function cardHTML(c) {
  const label = c.kind === 'rep' ? `“${esc(c.palavra)}”` : NOME_KIND[c.kind];
  const sugs = c.sugs.map((s, i) => `<button class="sug" data-act="accept" data-i="${i}" title="Trocar por esta">${visivel(s)}</button>`).join('');
  const change = c.kind === 'rep' ? '' : `<div class="change"><del>${visivel(c.original)}</del>${sugs ? `<span class="arrow">→</span>${sugs}` : ''}</div>`;
  const extra = c.kind === 'fix' && c.palavra ? '<button class="btn sm" data-act="dict" title="Esta palavra não será mais marcada no Ateliê">Adicionar ao dicionário</button>'
    : c.kind !== 'rep' && c.regra ? '<button class="btn sm" data-act="rule" title="Esta regra não será mais usada no Ateliê">Desligar a regra</button>' : '';
  return `<div class="card ${c.kind}" data-id="${c.id}" tabindex="0">
    <div class="card-top"><span>${label}</span></div>
    ${change}
    ${c.msg ? `<div class="rule">${esc(c.msg)}</div>` : ''}
    <div class="card-actions">${c.sugs.length ? '<button class="btn sm primary" data-act="accept" data-i="0">Aceitar</button>' : ''}<button class="btn sm" data-act="reject">${c.kind === 'rep' ? 'Dispensar' : 'Ignorar'}</button>${extra}</div></div>`;
}
let ajustesAbertos = false; // "Seu dicionário…" continua aberto quando o painel se redesenha
$('#panelList').addEventListener('toggle', e => { if (e.target.classList.contains('manias')) ajustesAbertos = e.target.open; }, true);
function ajustesHTML() {
  if (!corr.palavras.length && !corr.desligadas.length) return '';
  const pal = corr.palavras.map(w => `<li>${esc(w)} <button class="linkbtn" data-undict="${esc(w)}">tirar</button></li>`).join('');
  const reg = corr.desligadas.map(r => `<li>${esc(r)} <button class="linkbtn" data-unrule="${esc(r)}">religar</button></li>`).join('');
  return `<details class="manias"${ajustesAbertos ? ' open' : ''}><summary>Seu dicionário (${corr.palavras.length}) e regras desligadas (${corr.desligadas.length})</summary>
    ${pal ? `<h4>Palavras aceitas</h4><ul>${pal}</ul>` : ''}${reg ? `<h4>Regras desligadas</h4><ul>${reg}</ul>` : ''}</details>`;
}
function renderPanel(errors) {
  const n = k => items.filter(c => c.kind === k).length;
  $('#nFix').textContent = n('fix'); $('#nObs').textContent = n('obs'); $('#nSty').textContent = n('sty'); $('#nRep').textContent = n('rep');
  const nAll = applicable().length;
  $('#acceptAll').textContent = `Aceitar as sugestões (${nAll})`;
  $('#acceptAll').disabled = reviewing || !nAll;
  $('#acceptAll').hidden = panelMode === 'rep';
  let html = '';
  if (panelMode === 'rep') html += `<div class="scope">Palavras que voltam muitas vezes em pouco espaço. Nada muda no texto: troque à mão as que quiser.</div>`;
  else if (reviewNote) html += `<div class="scope">${esc(reviewNote)}</div>`;
  if (errors && errors.length) html += errors.map(e => `<div class="alert err">${esc(e.msg)}</div>`).join('');
  if (panelMode === 'review' && !reviewing) html += ajustesHTML();
  $('#panelSum').textContent = reviewing ? 'revisando…' : (items.length ? `${items.length} pendente${items.length === 1 ? '' : 's'}` : '');
  html += items.filter(c => filt[c.kind]).map(cardHTML).join('');
  if (!items.length && !reviewing && !(errors && errors.length)) html += `<div class="empty-panel">${panelMode === 'rep' ? 'Nenhuma repetição em excesso.' : 'Nenhum problema encontrado.'}</div>`;
  $('#panelList').innerHTML = html;
  for (const b of $('#panelList').querySelectorAll('[data-act]')) b.disabled = reviewing;
}
$('#filters').onclick = e => {
  const c = e.target.closest('.chip'); if (!c) return;
  filt[c.dataset.f] = !filt[c.dataset.f]; c.setAttribute('aria-pressed', String(filt[c.dataset.f])); renderPanel();
};
$('#panelList').addEventListener('click', e => {
  const un = e.target.closest('[data-undict]');
  if (un) { corr.palavras = corr.palavras.filter(w => w !== un.dataset.undict); saveCorr(); renderPanel(); toast(`“${un.dataset.undict}” saiu do seu dicionário.`); return; }
  const ur = e.target.closest('[data-unrule]');
  if (ur) { corr.desligadas = corr.desligadas.filter(w => w !== ur.dataset.unrule); saveCorr(); renderPanel(); toast('Regra religada. Vale na próxima revisão.'); return; }
  const card = e.target.closest('.card'); if (!card) return;
  const id = card.dataset.id, act = e.target.closest('[data-act]');
  if (act) {
    const a = act.dataset.act;
    if (a === 'accept') accept(id, +act.dataset.i || 0);
    else if (a === 'dict') addToDict(id);
    else if (a === 'rule') turnOffRule(id);
    else reject(id);
    return;
  }
  focusItem(id);
});
$('#panelList').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('card')) focusItem(e.target.dataset.id); });
function focusItem(id) {
  const ms = marksOf(id); if (!ms.length) return;
  ms[0].scrollIntoView({ behavior: rolagem(), block: 'center' });
  ms.forEach(m => m.classList.add('flash')); setTimeout(() => ms.forEach(m => m.classList.remove('flash')), 1400);
  document.querySelectorAll('.card.active').forEach(c => c.classList.remove('active'));
  const card = document.querySelector(`.card[data-id="${id}"]`); if (card) card.classList.add('active');
}
function selectCard(id) {
  const card = document.querySelector(`.card[data-id="${id}"]`); if (!card) return;
  if ($('#panel').classList.contains('collapsed')) setPanelCollapsed(false);
  document.querySelectorAll('.card.active').forEach(c => c.classList.remove('active')); card.classList.add('active');
  card.scrollIntoView({ behavior: rolagem(), block: 'nearest' });
}
ed.addEventListener('click', e => { const m = e.target.closest('mark.am'); if (m) selectCard(m.dataset.id); });
let quietFocus = false;
ed.addEventListener('focus', () => { if (!quietFocus && document.body.classList.contains('sheetpanel') && !$('#panel').hidden && isTouch()) setPanelCollapsed(true); });
// Aplica alterações no editor sem abrir o teclado virtual em telas de toque.
function withEditor(fn) {
  const had = document.activeElement === ed, quiet = isTouch() && !had;
  if (quiet) ed.setAttribute('inputmode', 'none');
  quietFocus = true; ed.focus({ preventScroll: true }); quietFocus = false;
  try { fn(); } finally { if (quiet) { ed.blur(); ed.removeAttribute('inputmode'); } }
}
// Troca o trecho marcado pela sugestão (vazia = apagar), pelo execCommand: o Desfazer volta cada troca.
function applyItem(c, sug) {
  const ms = marksOf(c.id); if (!ms.length) return false;
  // tira a marca antes de trocar, senão o navegador copia o realce dela para o texto novo
  const blk = ms[0].closest('p,h1,h2,h3,h4,li,blockquote,div') || ed;
  const off = () => { let k = 0; const w = document.createTreeWalker(blk, NodeFilter.SHOW_TEXT); let t; while ((t = w.nextNode()) && !ms[0].contains(t)) k += t.nodeValue.length; return k; };
  const start = off(), len = ms.reduce((k, m) => k + m.textContent.length, 0);
  unwrap(c.id); blk.normalize();
  const at = (pos, next) => { const w = document.createTreeWalker(blk, NodeFilter.SHOW_TEXT); let t, k = 0, lastT = null; while ((t = w.nextNode())) { const L = t.nodeValue.length; if (next ? k + L > pos : k + L >= pos) return [t, pos - k]; k += L; lastT = t; } return lastT && k === pos ? [lastT, lastT.nodeValue.length] : null; };
  const A2 = at(start, true), B = at(start + len, false); if (!A2 || !B) return false;
  const r = document.createRange();
  r.setStart(A2[0], A2[1]); r.setEnd(B[0], B[1]);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  if (sug) document.execCommand('insertText', false, sug); else document.execCommand('delete');
  return true;
}
// Itens visíveis com sugestão: "Aceitar as sugestões" usa a primeira de cada um. Palavra só "fora do
// dicionário" (nome próprio, termo técnico) fica de fora: a primeira sugestão pode ser outra palavra.
const desconhecida = c => c.regra === 'ortografia' && !/^Erro comum/.test(c.msg);
const applicable = () => items.filter(c => filt[c.kind] && c.sugs.length && !desconhecida(c));
function dropItems(ids) { items = items.filter(c => !ids.has(c.id)); ed.normalize(); renderPanel(); afterEdit(); }
$('#acceptAll').onclick = () => {
  const list = applicable(); if (!list.length || reviewing) return;
  hist.registrar();
  emLote = true;
  try { withEditor(() => { for (const c of list) applyItem(c, c.sugestao); }); } finally { emLote = false; }
  dropItems(new Set(list.map(c => c.id)));
  toast(`${list.length} sugest${list.length === 1 ? 'ão aplicada' : 'ões aplicadas'}. O botão Desfazer volta tudo de uma vez.`);
};
function accept(id, i) {
  const c = items.find(x => x.id === id); if (!c || reviewing || !c.sugs.length) return;
  hist.registrar();
  withEditor(() => applyItem(c, c.sugs[Math.max(0, Math.min(c.sugs.length - 1, i))]));
  dropItems(new Set([id]));
}
function reject(id) {
  unwrap(id); ed.normalize();
  items = items.filter(x => x.id !== id); renderPanel();
}
// "Adicionar ao dicionário": a palavra deixa de ser marcada aqui e nas próximas revisões.
function addToDict(id) {
  const c = items.find(x => x.id === id); if (!c || !c.palavra) return;
  if (!corr.palavras.includes(c.palavra)) { corr.palavras.push(c.palavra); corr.palavras = corr.palavras.slice(-5000); saveCorr(); }
  const lw = c.palavra.toLocaleLowerCase('pt-BR');
  for (const x of items.filter(x => x.kind === 'fix' && x.palavra.toLocaleLowerCase('pt-BR') === lw)) reject(x.id);
  toast(`“${c.palavra}” entrou no seu dicionário do Ateliê.`);
}
function turnOffRule(id) {
  const c = items.find(x => x.id === id); if (!c || !c.regra) return;
  if (!corr.desligadas.includes(c.regra)) { corr.desligadas.push(c.regra); saveCorr(); }
  for (const x of items.filter(x => x.regra === c.regra)) reject(x.id);
  toast('Regra desligada no Ateliê. Dá para religar no fim do painel de revisão.');
}
// Um trecho marcado que você editou à mão deixa de valer: a marca sai.
function pruneStale() {
  if (!items.length || reviewing) return;
  let changed = false;
  items = items.filter(c => { if (markText(c.id) === c.original) return true; unwrap(c.id); changed = true; return false; });
  if (changed) renderPanel();
}

/* ================== CADERNOS (a antiga Biblioteca) ==================
   À esquerda, os cadernos (matérias, assuntos); à direita, os textos do caderno escolhido, com filtro por
   tipo. */
const lib = { q: '', sort: 'recent', caderno: null, show: { nota: true, fichamento: true, resumo: true, texto: true } };
const readMin = w => Math.max(1, Math.round(w / 200));
const fmtDate = t => t ? new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
const noCaderno = d => lib.caderno === null || (lib.caderno === '' ? !d.caderno : E.mesmoCaderno(d.caderno, lib.caderno));
// O texto de cada documento, para a busca: refeito só quando ele muda (a busca roda a cada letra).
const textoBusca = new Map(); // id -> { t, texto }
function textoDe(d) {
  let c = textoBusca.get(d.id);
  if (!c || c.t !== d.updatedAt) { const rec = LS.get('doc:' + d.id, null); textoBusca.set(d.id, c = { t: d.updatedAt, texto: rec ? htmlToText(rec.html) : '' }); }
  return c.texto;
}
function libEntries() {
  const a = [];
  for (const d of docs) {
    if (!lib.show[E.tipoOk(d.tipo)] || !noCaderno(d)) continue;
    a.push({ type: 'doc', id: d.id, titulo: d.titulo, excerto: d.excerto, palavras: d.palavras, updatedAt: d.updatedAt, criadoEm: d.criadoEm, exemplo: d.exemplo, tipo: E.tipoOk(d.tipo), caderno: d.caderno || '', livro: d.livro || null });
  }
  const q = lib.q.trim().toLocaleLowerCase('pt-BR');
  let r = a;
  if (q) r = a.filter(e => {
    const hay = [e.titulo, e.excerto, e.caderno, e.livro && e.livro.titulo, e.livro && e.livro.autor, textoDe(e)].join(' ');
    return hay.toLocaleLowerCase('pt-BR').includes(q);
  });
  const byTitle = (x, y) => x.titulo.localeCompare(y.titulo, 'pt-BR', { sensitivity: 'base' });
  const cmp = {
    recent: (x, y) => (y.updatedAt || 0) - (x.updatedAt || 0),
    created: (x, y) => (y.criadoEm || 0) - (x.criadoEm || 0),
    long: (x, y) => y.palavras - x.palavras,
    title: byTitle,
    livro: (x, y) => (!x.livro - !y.livro) || (x.livro && y.livro ? x.livro.titulo.localeCompare(y.livro.titulo, 'pt-BR', { sensitivity: 'base' }) : 0) || byTitle(x, y),
  }[lib.sort] || ((x, y) => (y.updatedAt || 0) - (x.updatedAt || 0));
  return r.sort(cmp);
}
let renomeando = null; // caderno com o nome em edição
function renderCadList() {
  const cads = E.cadernosDe(docs), soltos = docs.filter(d => !d.caderno).length;
  const linha = (k, nome, n, ren) => {
    const on = lib.caderno === k || (k !== null && lib.caderno !== null && k !== '' && E.mesmoCaderno(k, lib.caderno));
    if (ren && renomeando !== null && E.mesmoCaderno(renomeando, k)) return `<div class="cad on"><input id="cadRen" value="${esc(k)}" maxlength="60" aria-label="Novo nome do caderno"></div>`;
    return `<div class="cad${on ? ' on' : ''}"><button class="cad-nome" ${k === null ? 'data-todos' : `data-cad="${esc(k)}"`}><span>${esc(nome)}</span><span class="n">${n}</span></button>${ren ? `<button class="cad-ren" data-ren="${esc(k)}" title="Renomear o caderno" aria-label="Renomear ${esc(nome)}">✎</button>` : ''}</div>`;
  };
  const ren = renomeando; renomeando = null; // tirar o campo antigo da tela não é confirmar o nome
  $('#cadList').textContent = ''; renomeando = ren;
  $('#cadList').innerHTML = linha(null, 'Todos os textos', docs.length, false)
    + (cads.length ? '<div class="cad-sep"></div>' : '')
    + cads.map(c => linha(c.nome, c.nome, c.n, true)).join('')
    + (soltos && cads.length ? '<div class="cad-sep"></div>' + linha('', 'Sem caderno', soltos, false) : '');
  const inp = $('#cadRen');
  if (inp) { inp.focus(); inp.select(); }
}
function renomearCaderno(velho, novo) {
  novo = E.limparCaderno(novo); renomeando = null;
  if (novo && novo !== velho) {
    let n = 0;
    for (const d of docs) if (d.caderno && E.mesmoCaderno(d.caderno, velho)) { d.caderno = novo; n++; }
    if (lib.caderno && E.mesmoCaderno(lib.caderno, velho)) lib.caderno = novo;
    persistDocs(); renderLateral(); renderFicha();
    if (n) toast(`Caderno renomeado para “${novo}” em ${n} texto${n === 1 ? '' : 's'}.`);
  }
  renderLibrary();
}
$('#cadList').addEventListener('click', e => {
  const ren = e.target.closest('[data-ren]');
  if (ren) { renomeando = ren.dataset.ren; renderLibrary(); return; }
  const b = e.target.closest('[data-cad],[data-todos]'); if (!b) return;
  lib.caderno = 'todos' in b.dataset ? null : b.dataset.cad;
  renderLibrary();
});
$('#cadList').addEventListener('keydown', e => {
  if (e.target.id !== 'cadRen') return;
  if (e.key === 'Enter') { e.preventDefault(); renomearCaderno(renomeando, e.target.value); }
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); renomeando = null; renderCadList(); }
});
$('#cadList').addEventListener('focusout', e => { if (e.target.id === 'cadRen' && renomeando !== null) renomearCaderno(renomeando, e.target.value); });
function renderLibFilters() {
  const base = docs.filter(noCaderno);
  const COR = { nota: '--obs', fichamento: '--accent', resumo: '--rep', texto: '--muted' };
  const chips = E.TIPOS.map(t => ({ f: t.id, nome: t.plural, n: base.filter(d => E.tipoOk(d.tipo) === t.id).length }));
  $('#libFilters').innerHTML = chips.map(c => `<button class="chip" data-f="${c.f}" aria-pressed="${!!lib.show[c.f]}"><span class="dot" style="background:var(${COR[c.f]})"></span>${c.nome} <span class="n">${c.n}</span></button>`).join('');
}
function renderLibrary() { quandoSoltar($('#view-biblioteca'), desenharBiblioteca); }
function desenharBiblioteca() {
  renderCadList(); renderLibFilters();
  const titulo = lib.caderno === null ? 'Todos os textos' : lib.caderno === '' ? 'Sem caderno' : lib.caderno;
  $('#libTitulo').textContent = titulo;
  const doCaderno = docs.filter(noCaderno);
  const totalW = doCaderno.reduce((s, d) => s + (d.palavras || 0), 0);
  const nLivros = new Set(doCaderno.filter(d => d.livro).map(d => d.livro.fp)).size;
  $('#libSummary').textContent = `${doCaderno.length} texto${doCaderno.length === 1 ? '' : 's'}, ${totalW.toLocaleString('pt-BR')} palavras${nLivros ? ` · ${nLivros} livro${nLivros === 1 ? '' : 's'} fichado${nLivros === 1 ? '' : 's'}` : ''}.`;
  const list = libEntries();
  if (!list.length) {
    $('#libGrid').innerHTML = `<div class="emptybox" style="grid-column:1/-1">${lib.q ? 'Nada encontrado para essa busca.' : 'Nenhum texto aqui com esses filtros. Use “+ Novo” para começar uma anotação, um fichamento ou um resumo.'}</div>`;
    return;
  }
  $('#libGrid').innerHTML = list.map(e => {
    const now = e.type === 'doc' && e.id === currentId;
    const tags = [
      now ? '<span class="tag now">No editor</span>' : '',
      `<span class="tag t-${e.tipo}">${E.nomeDoTipo(e.tipo)}</span>`,
      e.type === 'doc' && e.caderno && lib.caderno === null ? `<button class="tag cad" data-cad="${esc(e.caderno)}" title="Ver o caderno">${esc(e.caderno)}</button>` : '',
      e.exemplo ? '<span class="tag">Exemplo</span>' : '',
    ].join('');
    const livro = e.livro ? `<div class="tag livro" title="${esc(e.livro.titulo)}">Livro: ${esc(e.livro.titulo)}${e.livro.autor ? ' — ' + esc(e.livro.autor) : ''}</div>` : '';
    return `<div class="doc-card${now ? ' current' : ''}" data-type="${e.type}" data-id="${e.id}">
      <div class="tags">${tags}</div>
      <h3>${esc(e.titulo)}</h3>${livro}
      <p class="ex">${esc(e.excerto) || '<em>Sem conteúdo ainda.</em>'}</p>
      <div class="meta">${e.palavras.toLocaleString('pt-BR')} palavras · ${readMin(e.palavras)} min de leitura · ${fmtDate(e.updatedAt)}</div>
      <div class="acts"><button class="btn sm" data-a="read">Ler</button><button class="btn sm" data-a="edit">Editar</button><span style="flex:1"></span><button class="btn sm danger" data-a="del">Excluir</button></div>
    </div>`;
  }).join('');
}
let buscaT = 0;
$('#libSearch').addEventListener('input', e => { lib.q = e.target.value; clearTimeout(buscaT); buscaT = setTimeout(renderLibrary, 120); });
$('#libSort').onchange = e => { lib.sort = e.target.value; renderLibrary(); };
$('#libFilters').onclick = e => {
  const c = e.target.closest('.chip'); if (!c) return;
  lib.show[c.dataset.f] = !lib.show[c.dataset.f]; renderLibrary();
};
$('#libGrid').addEventListener('click', async e => {
  const cad = e.target.closest('[data-cad]');
  if (cad) { lib.caderno = cad.dataset.cad; renderLibrary(); return; }
  const b = e.target.closest('[data-a]'); if (!b) return;
  const card = b.closest('.doc-card'), type = card.dataset.type, id = card.dataset.id;
  if (b.dataset.a === 'read') openReader(type, id);
  else if (b.dataset.a === 'edit') editEntry(type, id);
  else if (b.dataset.a === 'del') {
    if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; b.textContent = 'Confirmar exclusão'; setTimeout(() => { if (b.isConnected) { b.dataset.confirm = ''; b.textContent = 'Excluir'; } }, 4000); return; }
    if (type === 'doc') deleteDoc(id);
  }
});
async function editEntry(type, id) {
  if (type === 'doc') { if (id !== currentId) await openDoc(id); showTab('escrever'); ed.focus(); }
}

/* ---------- Leitor ---------- */
const reader = $('#reader');
let rd = { list: [], i: -1, type: null, id: null, from: null };
function stepSize(d) {
  const T = [10, 11, 12, 13, 14, 16, 18, 20, 24], m = curMeta(), n = T.indexOf(T.reduce((a, b) => Math.abs(b - ptBase()) < Math.abs(a - ptBase()) ? b : a)), v = T[Math.max(0, Math.min(T.length - 1, n + d))];
  if (m && m.pt) { m.pt = v; persistDocs(); } else { prefs.pt = v; LS.set('prefs', prefs); }
  applyPrefs();
}
$('#rdMinus').onclick = () => stepSize(-1);
$('#rdPlus').onclick = () => stepSize(1);
async function openReader(type, id, keepList) {
  if (!keepList) {
    const full = libEntries();
    rd.list = full.some(e => e.type === type && e.id === id) ? full : [{ type, id }];
  }
  rd.i = rd.list.findIndex(e => e.type === type && e.id === id);
  rd.type = type; rd.id = id;
  if (reader.hidden) rd.from = document.activeElement;
  let html = '', titulo = '', kicker = '', upd = 0;
  const m = docs.find(d => d.id === id); if (!m) return;
  if (id === currentId) { await saveNow(); html = cleanHTML(); } else html = await getDocHTML(id);
  titulo = m.titulo; upd = m.updatedAt;
  kicker = [E.nomeDoTipo(m.tipo), m.caderno, m.livro && m.livro.titulo].filter(Boolean).join(' · ');
  const box = $('#rdText');
  box.innerHTML = sanitize(html, true);
  const first = box.firstElementChild;
  if (first && /^H[1-3]$/.test(first.tagName) && norm(first.textContent).trim() === titulo.trim()) first.remove();
  const words = wc(htmlToText(html));
  $('#rdKicker').textContent = kicker;
  $('#rdTitle').textContent = titulo;
  $('#rdBarTitle').textContent = titulo;
  $('#rdSub').textContent = `${words.toLocaleString('pt-BR')} palavras · ${readMin(words)} min de leitura · editado em ${fmtDate(upd)}`;
  const prev = rd.list[rd.i - 1], next = rd.list[rd.i + 1];
  const nameOf = e => e ? (e.titulo || (docs.find(d => d.id === e.id) || {}).titulo || '') : '';
  $('#rdPrev').hidden = !prev; $('#rdPrev').textContent = prev ? '← ' + nameOf(prev) : '';
  $('#rdNext').hidden = !next; $('#rdNext').textContent = next ? nameOf(next) + ' →' : '';
  reader.hidden = false; document.body.classList.add('reading');
  reader.scrollTop = 0; updateReadPg();
  $('#rdClose').focus();
}
function closeReader() {
  reader.hidden = true; document.body.classList.remove('reading');
  if (rd.from && rd.from.isConnected) try { rd.from.focus(); } catch {}
}
function updateReadPg() {
  const max = reader.scrollHeight - reader.clientHeight;
  $('#rdPg').style.transform = `scaleX(${max > 0 ? Math.min(1, reader.scrollTop / max) : 1})`;
}
reader.addEventListener('scroll', updateReadPg, { passive: true });
$('#rdClose').onclick = closeReader;
$('#rdEdit').onclick = () => { closeReader(); editEntry(rd.type, rd.id); };
$('#rdPrev').onclick = () => { const e = rd.list[rd.i - 1]; if (e) openReader(e.type, e.id, true); };
$('#rdNext').onclick = () => { const e = rd.list[rd.i + 1]; if (e) openReader(e.type, e.id, true); };
document.addEventListener('keydown', e => {
  if (reader.hidden) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeReader(); }
}, true);
$('#readCurrent').onclick = () => openReader('doc', currentId);

/* ---------- Travessões: corrige "--", " - ", " – " e "- " de diálogo em todos os textos (uma vez) ---------- */
function dashText(t, startOfBlock) {
  let r = foraDeEnderecos(t, p => p.replace(/(?<!-)--(?!-)/g, '—')
    .replace(/(?<!\d)([  ])[-–]([  ])(?!\d)/g, '$1—$2'));
  if (startOfBlock) r = r.replace(/^(\s*)[-–](?=\s*[\p{L}"“'‘¿¡(])/u, '$1—');
  return r;
}
function dashNodeTree(root) {
  let n = 0;
  const blocks = root.querySelectorAll('p,h1,h2,h3,h4,li,blockquote');
  const firstText = new Set();
  blocks.forEach(b => { const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); let x; while ((x = w.nextNode())) { if (x.nodeValue.trim()) { firstText.add(x); break; } } });
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let x;
  while ((x = w.nextNode())) {
    if (x.parentElement && x.parentElement.closest('code,pre')) continue;
    const v = dashText(x.nodeValue, firstText.has(x));
    if (v !== x.nodeValue) { x.nodeValue = v; n++; }
  }
  return n;
}
async function fixDashesAll() {
  if (LS.get('mig:travessao1', false)) return;
  let total = 0;
  for (const m of docs.slice()) {
    if (m.exemplo) continue;
    try {
      if (m.id === currentId) {
        if (dashNodeTree(ed)) { total++; afterEdit(); scheduleSave(); }
        continue;
      }
      const html = await getDocHTML(m.id); if (!html) continue;
      const tpl = document.createElement('template'); tpl.innerHTML = html;
      if (!dashNodeTree(tpl.content)) continue;
      const nh = tpl.innerHTML, t = Date.now();
      Object.assign(m, metaFrom(m.id, nh, t, m.criadoEm));
      LS.set('doc:' + m.id, { html: nh, updatedAt: t });
      total++;
    } catch {}
  }
  persistDocs(); renderLibrary();
  LS.set('mig:travessao1', true);
  if (total) toast(`Travessões corrigidos em ${total} texto${total === 1 ? '' : 's'}.`);
}

applyPrefs(); hist.zerar();
statusSalvo('Salvo no Vitral');
carregarLivros();
fixDashesAll().catch(() => {});
renderLibrary();
mqMobile.addEventListener('change', layout); mqSheet.addEventListener('change', layout);
layout();
showTab((location.hash || '').slice(1) || 'escrever');
})();
