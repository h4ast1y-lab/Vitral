// Anotar na mesa: grifos sobre o texto, notas (bloquinhos digitados) em qualquer lugar da mesa e
// setas puxadas com o mouse de uma nota até um trecho, um ponto da página ou outra nota.
//
// Gestos:
// - selecionar texto -> bolha com as cores (grifar), sublinhar, riscar, "Nota" e copiar;
// - "Nota" da bolha: clicar põe a nota na margem, ao lado do trecho; arrastar puxa a seta até onde
//   a nota deve ficar (soltar em cima de outra nota liga a ela);
// - clicar num grifo -> a mesma bolha, para mudar a cor, anotar, copiar ou apagar;
// - duplo clique na mesa vazia -> nota solta; Alt+arrastar na página -> seta de um ponto dela;
// - a bolinha na borda da nota puxa mais setas (para um trecho, um ponto ou outra nota).
import { U, centro, caixaDe, dentro, juntarLinhas, saidaDaCaixa, pontaDoGrifo, caminhoSeta, lugarNaMargem, paginaEm } from './lib/geom.mjs';
import { CORES, corHex, novoId, apagar } from './lib/modelo.mjs';
import { icone } from './icones.mjs';

const SVG = 'http://www.w3.org/2000/svg';
const LARGURA_NOTA = 200; // pt
const MIN_NOTA = 90;
const MAX_NOTA = 760;

const limparTextoSelecionado = (s) => String(s || '')
  .replace(/(\p{L})[-­]\s*\n\s*(\p{Ll})/gu, '$1$2')
  .replace(/\s+/g, ' ')
  .trim();

export function criarAnotar({ mesa, mesaEl, notasEl, setasEl, vivaEl, bolhaEl, historico, onMudou, aviso }) {
  let rascunho = null; // nota nova ainda não gravada: { nota, setas: [] }
  let sel = null; // { tipo: 'grifo'|'nota'|'seta', id }
  let editando = null; // id da nota com o cursor dentro
  let cor = 'amarelo';
  let gesto = null; // arrasto em andamento (puxar seta, mover nota, largura)
  let toque = null; // clique que ainda pode virar duplo clique
  let ultimoToque = null;
  let selecaoTexto = null; // info da seleção de texto com a bolha aberta
  const els = new Map(); // id da nota -> elemento
  const sobrepor = new Map(); // id da nota -> { x, y, w } enquanto arrasta

  const dados = () => historico.get();
  const pags = () => mesa.paginas;
  const notasVisiveis = () => (rascunho ? [...dados().notas, rascunho.nota] : dados().notas);
  const setasVisiveis = () => (rascunho ? [...dados().setas, ...rascunho.setas] : dados().setas);
  const notaPorId = (id) => notasVisiveis().find((n) => n.id === id);
  const grifoPorId = (id) => dados().grifos.find((g) => g.id === id);

  function mudar(fn) {
    if (!historico.mudar(fn)) return false;
    desenharTudo();
    montarBolha(); // a cor e o estilo marcados na bolha acompanham a mudança
    onMudou();
    return true;
  }

  // ---------- desenhar ----------
  function desenharGrifos() {
    const porPagina = new Map();
    for (const g of dados().grifos) {
      if (!porPagina.has(g.pagina)) porPagina.set(g.pagina, []);
      porPagina.get(g.pagina).push(g);
    }
    for (const p of pags()) {
      const lista = porPagina.get(p.i) || [];
      const divs = [];
      for (const g of lista) {
        for (const r of g.rects) {
          const d = document.createElement('div');
          d.className = `grifo ${g.estilo}${sel?.tipo === 'grifo' && sel.id === g.id ? ' sel' : ''}`;
          d.dataset.id = g.id;
          d.style.setProperty('--c', corHex(g.cor));
          Object.assign(d.style, { left: `${(r.x / p.pt.w) * 100}%`, top: `${(r.y / p.pt.h) * 100}%`, width: `${(r.w / p.pt.w) * 100}%`, height: `${(r.h / p.pt.h) * 100}%` });
          divs.push(d);
        }
      }
      // Pontos de chegada das setas que apontam para um lugar da página.
      for (const s of setasVisiveis()) {
        if (s.para.pagina !== p.i) continue;
        const d = document.createElement('div');
        d.className = 'ponto-alvo';
        const n = notaPorId(s.de.nota);
        d.style.setProperty('--c', corHex(n?.cor));
        Object.assign(d.style, { left: `${(s.para.x / p.pt.w) * 100}%`, top: `${(s.para.y / p.pt.h) * 100}%` });
        divs.push(d);
      }
      p.grifos.replaceChildren(...divs);
    }
  }

  function posicaoNota(n) {
    const o = sobrepor.get(n.id);
    const m = mesa.mundoDoPt(n.pagina, o?.x ?? n.x, o?.y ?? n.y);
    return { ...m, w: (o?.w ?? n.w) * U };
  }

  function criarElNota(n) {
    const el = document.createElement('div');
    el.className = 'nota';
    el.dataset.id = n.id;
    const txt = document.createElement('div');
    txt.className = 'nota-txt';
    txt.dataset.vazio = 'Escreva aqui…';
    txt.spellcheck = true;
    txt.addEventListener('input', () => { if (editando === n.id) desenharSetas(); });
    txt.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); txt.blur(); }
    });
    txt.addEventListener('blur', () => terminarEdicao(n.id));
    txt.addEventListener('paste', (e) => {
      // Só texto simples (nada de formatação vinda de outro lugar).
      e.preventDefault();
      const t = e.clipboardData?.getData('text/plain') || '';
      document.execCommand('insertText', false, t);
    });
    const alca = document.createElement('button');
    alca.className = 'nota-alca';
    alca.title = 'Puxe para ligar a um trecho, a um ponto ou a outra nota';
    alca.tabIndex = -1;
    const larg = document.createElement('div');
    larg.className = 'nota-larg';
    el.append(txt, alca, larg);
    el.addEventListener('pointerenter', () => acender('nota', n.id, true));
    el.addEventListener('pointerleave', () => acender('nota', n.id, false));
    return el;
  }

  function desenharNotas() {
    const vivas = new Set();
    for (const n of notasVisiveis()) {
      vivas.add(n.id);
      let el = els.get(n.id);
      if (!el) {
        el = criarElNota(n);
        els.set(n.id, el);
        notasEl.append(el);
      }
      const pos = posicaoNota(n);
      Object.assign(el.style, { left: `${pos.x}px`, top: `${pos.y}px`, width: `${pos.w}px` });
      el.style.setProperty('--c', corHex(n.cor));
      el.classList.toggle('sel', sel?.tipo === 'nota' && sel.id === n.id);
      const txt = el.firstChild;
      if (editando !== n.id && txt.textContent !== n.texto) txt.textContent = n.texto;
    }
    for (const [id, el] of els) {
      if (!vivas.has(id)) { el.remove(); els.delete(id); }
    }
  }

  const caixaNota = (id) => {
    const el = els.get(id);
    return el ? { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight } : null;
  };
  const rectsMundo = (g) => g.rects.map((r) => ({ ...mesa.mundoDoPt(g.pagina, r.x, r.y), w: r.w * U, h: r.h * U }));

  // Pontas de uma seta no mundo: { saida, alvo } (null se algo sumiu).
  function pontas(s) {
    const caixa = caixaNota(s.de.nota);
    if (!caixa) return null;
    const c = centro(caixa);
    let alvo;
    if (s.para.grifo) {
      const g = grifoPorId(s.para.grifo);
      if (!g || !pags()[g.pagina]) return null;
      alvo = pontaDoGrifo(rectsMundo(g), c);
    } else if (s.para.nota) {
      const b = caixaNota(s.para.nota);
      if (!b) return null;
      alvo = saidaDaCaixa(b, c);
    } else {
      if (!pags()[s.para.pagina]) return null;
      alvo = { ...mesa.mundoDoPt(s.para.pagina, s.para.x, s.para.y), lado: null };
    }
    const saida = saidaDaCaixa(caixa, alvo);
    if (!alvo.lado) alvo.lado = Math.abs(saida.x - alvo.x) > Math.abs(saida.y - alvo.y) ? (saida.x < alvo.x ? 'esq' : 'dir') : (saida.y < alvo.y ? 'cima' : 'baixo');
    return { saida, alvo };
  }

  function grupoSeta(d, ponta, corSeta, id = null) {
    const g = document.createElementNS(SVG, 'g');
    g.style.setProperty('--c', corSeta);
    if (id) g.dataset.id = id;
    for (const [cls, dd] of [['toque', d], ['seta', d], ['ponta', ponta]]) {
      if (cls === 'toque' && !id) continue;
      const p = document.createElementNS(SVG, 'path');
      p.setAttribute('class', cls);
      p.setAttribute('d', dd);
      g.append(p);
    }
    return g;
  }

  function desenharSetas() {
    const gs = [];
    for (const s of setasVisiveis()) {
      const pp = pontas(s);
      if (!pp) continue;
      const { d, ponta } = caminhoSeta(pp.saida, pp.alvo, 9);
      const g = grupoSeta(d, ponta, corHex(notaPorId(s.de.nota)?.cor), s.id);
      if (sel?.tipo === 'seta' && sel.id === s.id) g.classList.add('sel');
      gs.push(g);
    }
    setasEl.replaceChildren(...gs);
    // Bolinha da nota do lado de onde as setas costumam sair.
    for (const [id, el] of els) {
      const s = setasVisiveis().find((x) => x.de.nota === id);
      const pp = s && pontas(s);
      el.querySelector('.nota-alca').classList.toggle('esq', pp?.saida.lado === 'esq');
    }
  }

  function desenharTudo() {
    desenharGrifos();
    desenharNotas();
    desenharSetas();
    posicionarBolha();
  }

  // Acende o que está ligado a uma nota ou a um grifo (mouse em cima).
  function acender(tipo, id, on) {
    const ligados = [];
    for (const s of setasVisiveis()) {
      if (tipo === 'nota' && s.de.nota === id) ligados.push(s.para);
      if (tipo === 'grifo' && s.para.grifo === id) ligados.push({ nota: s.de.nota });
      if (tipo === 'nota' && s.para.nota === id) ligados.push({ nota: s.de.nota });
    }
    for (const l of ligados) {
      if (l.grifo) document.querySelectorAll(`.grifo[data-id="${CSS.escape(l.grifo)}"]`).forEach((e) => e.classList.toggle('aceso', on));
      if (l.nota) els.get(l.nota)?.classList.toggle('aceso', on);
    }
  }

  // ---------- seleção de texto ----------
  // As partes da seleção, uma por página: { pagina, rects (pt), texto }.
  function partesDaSelecao() {
    const s = window.getSelection();
    if (!s || s.isCollapsed || !s.rangeCount) return null;
    const range = s.getRangeAt(0);
    const partes = [];
    for (const p of pags()) {
      const camada = p.el.querySelector('.textLayer');
      if (!camada || !range.intersectsNode(camada)) continue;
      const r = document.createRange();
      r.selectNodeContents(camada);
      if (range.compareBoundaryPoints(Range.START_TO_START, r) > 0) r.setStart(range.startContainer, range.startOffset);
      if (range.compareBoundaryPoints(Range.END_TO_END, r) < 0) r.setEnd(range.endContainer, range.endOffset);
      const texto = limparTextoSelecionado(r.toString());
      const caixa = p.el.getBoundingClientRect();
      const kx = p.pt.w / caixa.width;
      const ky = p.pt.h / caixa.height;
      const brutos = [...r.getClientRects()]
        .filter((q) => q.width > 0.5 && q.height > 0.5 && q.height < caixa.height * 0.3)
        .map((q) => ({ x: (q.left - caixa.left) * kx, y: (q.top - caixa.top) * ky, w: q.width * kx, h: q.height * ky }))
        .filter((q) => q.x < p.pt.w && q.y < p.pt.h && q.x + q.w > 0 && q.y + q.h > 0);
      const rects = juntarLinhas(brutos).map((q) => ({ x: Math.round(q.x * 100) / 100, y: Math.round(q.y * 100) / 100, w: Math.round(q.w * 100) / 100, h: Math.round(q.h * 100) / 100 }));
      if (rects.length && texto) partes.push({ pagina: p.i, rects, texto });
    }
    return partes.length ? partes : null;
  }

  function grifarSelecao(c = cor, estilo = 'grifo') {
    const partes = selecaoTexto?.partes || partesDaSelecao();
    if (!partes) return null;
    const ids = partes.map(() => novoId('g'));
    mudar((d) => {
      partes.forEach((pt, k) => d.grifos.push({ id: ids[k], pagina: pt.pagina, rects: pt.rects, cor: c, estilo, texto: pt.texto, criado: Date.now() }));
    });
    cor = c;
    window.getSelection()?.removeAllRanges();
    selecaoTexto = null;
    selecionar({ tipo: 'grifo', id: ids[0] });
    return ids[0];
  }

  // ---------- notas ----------
  function novaNota({ pagina, x, y, w = LARGURA_NOTA, para = null, c = cor }) {
    terminarEdicao(editando);
    const nota = { id: novoId('n'), pagina, x, y, w, texto: '', cor: c, criado: Date.now(), editado: Date.now() };
    rascunho = { nota, setas: para ? [{ id: novoId('s'), de: { nota: nota.id }, para }] : [] };
    desenharTudo();
    editar(nota.id);
    return nota.id;
  }

  function editar(id, ponto = null) {
    const el = els.get(id);
    if (!el) return;
    if (editando && editando !== id) terminarEdicao(editando);
    editando = id;
    selecionar({ tipo: 'nota', id }, { manterEdicao: true });
    el.classList.add('editando');
    const txt = el.firstChild;
    txt.contentEditable = 'plaintext-only';
    txt.focus({ preventScroll: true });
    const s = window.getSelection();
    let pos = ponto && document.caretPositionFromPoint?.(ponto.x, ponto.y);
    if (pos && !txt.contains(pos.offsetNode)) pos = null;
    const r = document.createRange();
    if (pos) r.setStart(pos.offsetNode, pos.offset);
    else { r.selectNodeContents(txt); r.collapse(false); }
    s.removeAllRanges();
    s.addRange(r);
    garantirVisivel(el);
  }

  function terminarEdicao(id) {
    if (!id || editando !== id) return;
    const el = els.get(id);
    editando = null;
    if (el) {
      el.classList.remove('editando');
      el.firstChild.contentEditable = 'false';
    }
    const texto = (el?.firstChild.textContent || '').replace(/ /g, ' ').replace(/\s+$/, '');
    if (rascunho?.nota.id === id) {
      const r = rascunho;
      rascunho = null;
      if (texto.trim()) {
        r.nota.texto = texto;
        mudar((d) => { d.notas.push(r.nota); d.setas.push(...r.setas); });
      } else {
        if (sel?.id === id) sel = null;
        desenharTudo();
      }
      return;
    }
    const n = dados().notas.find((x) => x.id === id);
    if (!n) return;
    if (!texto.trim()) {
      // Apagou todo o texto: a nota some (dá para desfazer).
      if (sel?.id === id) sel = null;
      mudar((d) => apagar(d, 'nota', id));
      aviso('Nota vazia apagada. Ctrl+Z traz de volta.');
      return;
    }
    if (texto !== n.texto) mudar((d) => { const m = d.notas.find((x) => x.id === id); m.texto = texto; m.editado = Date.now(); });
  }

  // Se a nota saiu da tela, a mesa anda até ela.
  function garantirVisivel(el) {
    requestAnimationFrame(() => {
      const r = el.getBoundingClientRect();
      const { W, H } = mesa.tamanho;
      let dx = 0;
      let dy = 0;
      if (r.left < 20) dx = 40 - r.left;
      else if (r.right > W - 20) dx = W - 40 - r.right;
      if (r.top < 70) dy = 90 - r.top;
      else if (r.bottom > H - 20) dy = H - 40 - r.bottom;
      if (dx || dy) mesa.rolar(dx, dy, true);
    });
  }

  // Lugar para uma nota ligada a um grifo, na margem (sem cobrir outras notas da mesma página).
  function notaNaMargem(grifoId) {
    const g = grifoPorId(grifoId);
    if (!g) return;
    const p = pags()[g.pagina];
    const outras = notasVisiveis().filter((n) => n.pagina === g.pagina).map((n) => {
      const b = caixaNota(n.id);
      return { x: n.x, y: n.y, w: n.w, h: b ? b.h / U : 40 };
    });
    const lugar = lugarNaMargem({ pagina: p.pt, trecho: caixaDe(g.rects), outras, largura: LARGURA_NOTA, altura: 44 });
    novaNota({ pagina: g.pagina, x: lugar.x, y: lugar.y, para: { grifo: g.id }, c: g.cor });
  }

  // ---------- seleção (grifo, nota ou seta) e bolha ----------
  function selecionar(alvo, { manterEdicao = false } = {}) {
    if (!manterEdicao && editando && !(alvo?.tipo === 'nota' && alvo.id === editando)) terminarEdicao(editando);
    sel = alvo;
    if (alvo) { selecaoTexto = null; }
    document.querySelectorAll('.grifo.sel').forEach((e) => e.classList.remove('sel'));
    if (alvo?.tipo === 'grifo') document.querySelectorAll(`.grifo[data-id="${CSS.escape(alvo.id)}"]`).forEach((e) => e.classList.add('sel'));
    for (const [id, el] of els) el.classList.toggle('sel', alvo?.tipo === 'nota' && alvo.id === id);
    setasEl.querySelectorAll('g').forEach((g) => g.classList.toggle('sel', alvo?.tipo === 'seta' && g.dataset.id === alvo.id));
    montarBolha();
  }

  function limparSelecao() {
    if (editando) terminarEdicao(editando);
    selecaoTexto = null;
    if (sel) selecionar(null);
    else montarBolha();
  }

  const botao = (cls, html, dica, acao) => {
    const b = document.createElement('button');
    b.className = cls;
    b.innerHTML = html;
    if (dica) b.dataset.dica = dica;
    if (acao) b.addEventListener('click', acao);
    return b;
  };
  const separador = () => Object.assign(document.createElement('span'), { className: 'sep' });

  function botoesCor(atual, aoEscolher) {
    return CORES.map((c, k) => {
      const b = botao(`cor${atual === c.id ? ' on' : ''}`, '<i></i>', `${c.nome} (${k + 1})`, () => aoEscolher(c.id));
      b.style.setProperty('--c', c.hex);
      return b;
    });
  }

  // O botão "Nota" da bolha: clique põe a nota na margem; arrastar puxa a seta até onde ela vai.
  function botaoPuxar(origem) {
    const b = botao('ico puxar', `${icone('nota')}<span>Nota</span>`, 'Clique: nota na margem. Arraste: puxe a seta até onde a nota deve ficar (N)');
    b.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      comecarPuxar(e, origem());
    });
    return b;
  }

  function montarBolha() {
    const filhos = [];
    if (selecaoTexto) {
      filhos.push(...botoesCor(null, (c) => grifarSelecao(c, 'grifo')), separador(),
        botao('ico', icone('sublinhado'), 'Sublinhar (U)', () => grifarSelecao(cor, 'sublinhado')),
        botao('ico', icone('riscado'), 'Riscar (S)', () => grifarSelecao(cor, 'riscado')), separador(),
        botaoPuxar(() => ({ tipo: 'selecao' })),
        botao('ico', icone('copiar'), 'Copiar (Ctrl+C)', () => copiar(selecaoTexto.partes.map((p) => p.texto).join(' '))));
    } else if (sel?.tipo === 'grifo' && grifoPorId(sel.id)) {
      const g = grifoPorId(sel.id);
      const mudarGrifo = (patch) => mudar((d) => { Object.assign(d.grifos.find((x) => x.id === g.id), patch); });
      filhos.push(...botoesCor(g.cor, (c) => { cor = c; mudarGrifo({ cor: c }); }), separador(),
        botao(`ico${g.estilo === 'grifo' ? ' on' : ''}`, icone('grifo'), 'Marca-texto', () => mudarGrifo({ estilo: 'grifo' })),
        botao(`ico${g.estilo === 'sublinhado' ? ' on' : ''}`, icone('sublinhado'), 'Sublinhado', () => mudarGrifo({ estilo: 'sublinhado' })),
        botao(`ico${g.estilo === 'riscado' ? ' on' : ''}`, icone('riscado'), 'Riscado', () => mudarGrifo({ estilo: 'riscado' })), separador(),
        botaoPuxar(() => ({ tipo: 'grifo', id: g.id })),
        botao('ico', icone('copiar'), 'Copiar o trecho', () => copiar(g.texto)),
        botao('ico', icone('lixo'), 'Apagar o grifo (Delete)', () => apagarSelecionado()));
    } else if (sel?.tipo === 'nota' && notaPorId(sel.id)) {
      const n = notaPorId(sel.id);
      filhos.push(...botoesCor(n.cor, (c) => {
        cor = c;
        if (rascunho?.nota.id === n.id) { rascunho.nota.cor = c; desenharTudo(); montarBolha(); return; }
        const id = n.id;
        const voltar = editando === id;
        if (voltar) terminarEdicao(id);
        mudar((d) => { const m = d.notas.find((x) => x.id === id); if (m) m.cor = c; });
        if (voltar && els.get(id)) editar(id);
      }), separador(),
      botao('ico', icone('lixo'), 'Apagar a nota (Delete)', () => apagarSelecionado()));
    } else if (sel?.tipo === 'seta' && dados().setas.some((s) => s.id === sel.id)) {
      filhos.push(botao('ico', icone('lixo'), 'Apagar a seta (Delete)', () => apagarSelecionado()));
    }
    bolhaEl.replaceChildren(...filhos);
    bolhaEl.hidden = !filhos.length;
    // Botões da bolha não tiram o foco da nota nem desfazem a seleção de texto.
    posicionarBolha();
  }
  bolhaEl.addEventListener('pointerdown', (e) => { if (!e.target.closest('.puxar')) e.preventDefault(); });

  function posicionarBolha() {
    if (bolhaEl.hidden) return;
    let r = null;
    if (selecaoTexto) {
      const s = window.getSelection();
      if (s?.rangeCount && !s.isCollapsed) r = s.getRangeAt(0).getBoundingClientRect();
    } else if (sel?.tipo === 'grifo') {
      const ds = [...document.querySelectorAll(`.grifo[data-id="${CSS.escape(sel.id)}"]`)].map((d) => d.getBoundingClientRect());
      if (ds.length) r = { left: Math.min(...ds.map((q) => q.left)), top: Math.min(...ds.map((q) => q.top)), right: Math.max(...ds.map((q) => q.right)), bottom: Math.max(...ds.map((q) => q.bottom)) };
    } else if (sel?.tipo === 'nota') {
      r = els.get(sel.id)?.getBoundingClientRect();
    } else if (sel?.tipo === 'seta') {
      r = setasEl.querySelector(`g[data-id="${CSS.escape(sel.id)}"]`)?.getBoundingClientRect();
    }
    if (!r) { bolhaEl.hidden = true; return; }
    const bw = bolhaEl.offsetWidth;
    const bh = bolhaEl.offsetHeight;
    const { W, H } = mesa.tamanho;
    let x = (r.left + r.right) / 2 - bw / 2;
    let y = r.top - bh - 10;
    if (y < 62) y = r.bottom + 10;
    if (y + bh > H - 6) y = Math.max(62, Math.min(H - bh - 6, r.top + 10));
    x = Math.max(8, Math.min(W - bw - 8, x));
    bolhaEl.style.left = `${Math.round(x)}px`;
    bolhaEl.style.top = `${Math.round(y)}px`;
  }

  function copiar(texto) {
    navigator.clipboard?.writeText(texto || '').then(() => aviso('Copiado.'), () => aviso('Não deu para copiar.', true));
  }

  function apagarSelecionado() {
    if (!sel) return false;
    const { tipo, id } = sel;
    if (tipo === 'nota' && rascunho?.nota.id === id) {
      rascunho = null;
      editando = null;
      sel = null;
      desenharTudo();
      montarBolha();
      return true;
    }
    if (tipo === 'nota' && editando === id) { editando = null; }
    sel = null;
    mudar((d) => apagar(d, tipo, id));
    montarBolha();
    return true;
  }

  // ---------- puxar seta ----------
  // origem: { tipo: 'selecao' } | { tipo: 'grifo', id } | { tipo: 'nota', id } | { tipo: 'ponto', pagina, x, y }
  function comecarPuxar(e, origem) {
    if (origem.tipo === 'selecao') {
      const id = grifarSelecao(cor, 'grifo');
      if (!id) return;
      origem = { tipo: 'grifo', id };
    }
    // Puxando da própria nota que acabou de nascer: ela continua aberta (terminar a edição de uma nota
    // ainda vazia a apagaria, e a seta ficaria sem dona).
    if (editando && !(origem.tipo === 'nota' && rascunho?.nota.id === origem.id)) terminarEdicao(editando);
    if (origem.tipo === 'nota' && !notaPorId(origem.id)) return;
    gesto = { tipo: 'puxar', origem, x0: e.clientX, y0: e.clientY, moveu: false, id: e.pointerId };
    mesaEl.classList.add('puxando');
    bolhaEl.hidden = true;
  }

  // Ponto de saída da origem, no mundo, olhando para "para".
  function pontoDaOrigem(origem, para) {
    if (origem.tipo === 'grifo') {
      const g = grifoPorId(origem.id);
      return g ? pontaDoGrifo(rectsMundo(g), para) : null;
    }
    if (origem.tipo === 'nota') {
      const b = caixaNota(origem.id);
      return b ? saidaDaCaixa(b, para) : null;
    }
    return { ...mesa.mundoDoPt(origem.pagina, origem.x, origem.y), lado: null };
  }

  // O que está debaixo do cursor ao soltar: uma nota, um grifo, um ponto de página ou a mesa.
  function alvoNoPonto(cx, cy, ignorarNota = null) {
    const el = document.elementsFromPoint(cx, cy).find((x) => x.closest?.('.nota'));
    const nEl = el?.closest('.nota');
    if (nEl && nEl.dataset.id !== ignorarNota) return { tipo: 'nota', id: nEl.dataset.id };
    const i = mesa.paginaNoPonto(cx, cy);
    if (i < 0) return { tipo: 'mesa' };
    const pt = mesa.ptDoCliente(i, cx, cy);
    const g = [...dados().grifos].reverse().find((x) => x.pagina === i && x.rects.some((r) => dentro(r, pt, 1.5)));
    if (g) return { tipo: 'grifo', id: g.id };
    return { tipo: 'ponto', pagina: i, x: Math.round(pt.x * 10) / 10, y: Math.round(pt.y * 10) / 10 };
  }

  function desenharViva(cx, cy) {
    const m = mesa.mundoDoCliente(cx, cy);
    const inicio = pontoDaOrigem(gesto.origem, m);
    if (!inicio) { vivaEl.replaceChildren(); return; }
    const corV = gesto.origem.tipo === 'nota' ? corHex(notaPorId(gesto.origem.id)?.cor) : gesto.origem.tipo === 'grifo' ? corHex(grifoPorId(gesto.origem.id)?.cor) : corHex(cor);
    const ponta = { ...m, lado: null };
    // A ponta fica no trecho (a nota aponta para ele); puxando de uma nota, a ponta vai no cursor.
    let de;
    let ate;
    if (gesto.origem.tipo === 'nota') {
      de = inicio;
      ate = { ...ponta, lado: Math.abs(m.x - inicio.x) > Math.abs(m.y - inicio.y) ? (m.x > inicio.x ? 'esq' : 'dir') : (m.y > inicio.y ? 'cima' : 'baixo') };
    } else {
      de = { ...ponta, lado: Math.abs(m.x - inicio.x) > Math.abs(m.y - inicio.y) ? (m.x < inicio.x ? 'dir' : 'esq') : (m.y < inicio.y ? 'baixo' : 'cima') };
      ate = { ...inicio, lado: inicio.lado || (de.lado === 'dir' ? 'esq' : de.lado === 'esq' ? 'dir' : de.lado === 'baixo' ? 'cima' : 'baixo') };
    }
    const { d, ponta: p } = caminhoSeta(de, ate, 9);
    vivaEl.replaceChildren(grupoSeta(d, p, corV));
  }

  function terminarPuxar(e) {
    const g = gesto;
    gesto = null;
    vivaEl.replaceChildren();
    mesaEl.classList.remove('puxando');
    const { origem } = g;
    // Clique sem arrastar no "Nota" da bolha: nota na margem.
    if (!g.moveu) {
      if (origem.tipo === 'grifo') notaNaMargem(origem.id);
      else montarBolha();
      return;
    }
    const alvo = alvoNoPonto(e.clientX, e.clientY, origem.tipo === 'nota' ? origem.id : null);
    const m = mesa.mundoDoCliente(e.clientX, e.clientY);
    const destinoDe = (o) => (o.tipo === 'grifo' ? { grifo: o.id } : o.tipo === 'ponto' ? { pagina: o.pagina, x: o.x, y: o.y } : null);

    if (origem.tipo === 'nota') {
      if (alvo.tipo === 'mesa') {
        // Soltou no vazio: nota nova ali, ligada à nota de origem.
        const lugar = lugarDaNovaNota(m, pontoDaOrigem(origem, m));
        const nova = novaNota({ ...lugar, c: notaPorId(origem.id)?.cor || cor });
        // A nota de origem pode ter sumido (era nova e ficou sem texto).
        if (notaPorId(origem.id)) rascunho.setas.push({ id: novoId('s'), de: { nota: origem.id }, para: { nota: nova } });
        desenharTudo();
        return;
      }
      const para = alvo.tipo === 'nota' ? { nota: alvo.id } : destinoDe(alvo);
      if (!para) return;
      if (rascunho?.nota.id === origem.id) { rascunho.setas.push({ id: novoId('s'), de: { nota: origem.id }, para }); desenharTudo(); return; }
      mudar((d) => { d.setas.push({ id: novoId('s'), de: { nota: origem.id }, para }); });
      return;
    }
    // De um grifo ou de um ponto da página.
    const para = origem.tipo === 'grifo' ? { grifo: origem.id } : { pagina: origem.pagina, x: origem.x, y: origem.y };
    if (alvo.tipo === 'nota') {
      if (rascunho?.nota.id === alvo.id) { rascunho.setas.push({ id: novoId('s'), de: { nota: alvo.id }, para }); desenharTudo(); return; }
      mudar((d) => { d.setas.push({ id: novoId('s'), de: { nota: alvo.id }, para }); });
      selecionar({ tipo: 'nota', id: alvo.id });
      return;
    }
    const inicio = pontoDaOrigem(origem, m);
    const lugar = lugarDaNovaNota(m, inicio);
    const c = origem.tipo === 'grifo' ? grifoPorId(origem.id)?.cor || cor : cor;
    novaNota({ ...lugar, para, c });
  }

  // A nota nova encosta no ponto onde a seta foi solta, virada para longe do trecho, e fica inteira
  // na tela (se não couber do lado pedido, desliza para dentro).
  function lugarDaNovaNota(m, inicio) {
    const pag = paginaEm(pags(), m.y);
    const w = LARGURA_NOTA * U;
    const paraEsquerda = inicio ? m.x < inicio.x : false;
    let x = paraEsquerda ? m.x - w : m.x;
    const y = m.y - 20;
    const { W } = mesa.tamanho;
    const esq = mesa.mundoDoCliente(16, 0).x;
    const dir = mesa.mundoDoCliente(W - 16, 0).x;
    if (w < dir - esq) x = Math.max(esq, Math.min(dir - w, x));
    const p = pags()[pag];
    return { pagina: pag, x: (x - p.x) / U, y: (y - p.y) / U };
  }

  // ---------- mover e alargar notas ----------
  function comecarMover(e, id) {
    const n = notaPorId(id);
    if (!n) return;
    mesa.pararRolagem();
    gesto = { tipo: 'mover', id, x0: e.clientX, y0: e.clientY, m0: mesa.mundoDoCliente(e.clientX, e.clientY), nx: n.x, ny: n.y, moveu: false, alvoTexto: e.target.closest('.nota-txt') ? { x: e.clientX, y: e.clientY } : null };
  }
  function comecarLargura(e, id) {
    const n = notaPorId(id);
    if (!n) return;
    gesto = { tipo: 'largura', id, x0: e.clientX, m0: mesa.mundoDoCliente(e.clientX, e.clientY), w0: n.w, moveu: false };
  }

  function terminarMover() {
    const g = gesto;
    gesto = null;
    els.get(g.id)?.classList.remove('movendo');
    const n = notaPorId(g.id);
    const o = sobrepor.get(g.id);
    sobrepor.delete(g.id);
    if (!g.moveu) {
      // Clique: escreve na nota (o cursor vai para onde clicou).
      editar(g.id, g.alvoTexto);
      return;
    }
    if (!n || !o) return;
    // A nota passa a ser da página mais perto de onde caiu (acompanha essa página).
    const mundo = mesa.mundoDoPt(n.pagina, o.x, o.y);
    const b = caixaNota(g.id);
    const cy = mundo.y + (b ? b.h / 2 : 0);
    const pagina = paginaEm(pags(), cy);
    const p = pags()[pagina];
    const pos = { pagina, x: Math.round(((mundo.x - p.x) / U) * 10) / 10, y: Math.round(((mundo.y - p.y) / U) * 10) / 10 };
    if (rascunho?.nota.id === g.id) { Object.assign(rascunho.nota, pos); desenharTudo(); montarBolha(); return; }
    mudar((d) => { Object.assign(d.notas.find((x) => x.id === g.id), pos); });
  }

  function terminarLargura() {
    const g = gesto;
    gesto = null;
    const o = sobrepor.get(g.id);
    sobrepor.delete(g.id);
    if (!g.moveu || !o) return;
    if (rascunho?.nota.id === g.id) { rascunho.nota.w = o.w; desenharTudo(); return; }
    mudar((d) => { d.notas.find((x) => x.id === g.id).w = o.w; });
  }

  // ---------- ponteiro ----------
  mesaEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const t = e.target;
    const notaEl = t.closest('.nota');
    if (t.closest('.nota-alca') && notaEl) {
      e.preventDefault();
      e.stopPropagation();
      comecarPuxar(e, { tipo: 'nota', id: notaEl.dataset.id });
      return;
    }
    if (t.closest('.nota-larg') && notaEl) {
      e.preventDefault();
      e.stopPropagation();
      comecarLargura(e, notaEl.dataset.id);
      return;
    }
    if (notaEl) {
      const id = notaEl.dataset.id;
      // Escrevendo: clicar no texto mexe no cursor; na borda da nota, arrasta.
      if (editando === id && t.closest('.nota-txt')) return;
      e.preventDefault();
      e.stopPropagation();
      comecarMover(e, id);
      return;
    }
    const seta = t.closest('.setas g[data-id]');
    if (seta) {
      e.preventDefault();
      e.stopPropagation();
      selecionar({ tipo: 'seta', id: seta.dataset.id });
      return;
    }
    // Alt+arrastar numa página: seta saindo daquele ponto.
    if (e.altKey && !mesaEl.classList.contains('mao')) {
      const i = mesa.paginaNoPonto(e.clientX, e.clientY);
      if (i >= 0) {
        e.preventDefault();
        e.stopPropagation();
        const pt = mesa.ptDoCliente(i, e.clientX, e.clientY);
        comecarPuxar(e, { tipo: 'ponto', pagina: i, x: Math.round(pt.x * 10) / 10, y: Math.round(pt.y * 10) / 10 });
        return;
      }
    }
    toque = { x: e.clientX, y: e.clientY, t: performance.now() };
  }, true);

  // Acompanha o gesto até o ponto do evento (também no soltar: o último movimento pode ter sido
  // juntado pelo navegador e não chegar antes do pointerup).
  function seguirGesto(e) {
    const dx = e.clientX - gesto.x0;
    const dy = e.clientY - (gesto.y0 ?? e.clientY);
    if (!gesto.moveu && Math.hypot(dx, dy) < 4) return;
    gesto.moveu = true;
    // Medido no mundo, não na tela: a roda pode rolar ou mudar o zoom no meio do arrasto.
    const m = mesa.mundoDoCliente(e.clientX, e.clientY);
    if (gesto.tipo === 'puxar') desenharViva(e.clientX, e.clientY);
    else if (gesto.tipo === 'mover') {
      els.get(gesto.id)?.classList.add('movendo');
      sobrepor.set(gesto.id, { x: gesto.nx + (m.x - gesto.m0.x) / U, y: gesto.ny + (m.y - gesto.m0.y) / U });
      desenharNotas();
      desenharSetas();
      bolhaEl.hidden = true;
    } else if (gesto.tipo === 'largura') {
      const w = Math.max(MIN_NOTA, Math.min(MAX_NOTA, gesto.w0 + (m.x - gesto.m0.x) / U));
      sobrepor.set(gesto.id, { w });
      desenharNotas();
      desenharSetas();
      posicionarBolha();
    }
  }
  window.addEventListener('pointermove', (e) => {
    if (gesto) { seguirGesto(e); return; }
    if (!e.buttons) passarPor(e);
  });

  // O Windows interrompeu o arrasto (toque que virou rolagem, caneta fora do alcance): desiste dele.
  window.addEventListener('pointercancel', () => {
    toque = null;
    document.querySelectorAll('.textLayer.selecting').forEach((el) => el.classList.remove('selecting'));
    if (!gesto) return;
    const { id } = gesto;
    gesto = null;
    sobrepor.delete(id);
    els.get(id)?.classList.remove('movendo');
    vivaEl.replaceChildren();
    mesaEl.classList.remove('puxando');
    desenharTudo();
    montarBolha();
  });

  window.addEventListener('pointerup', (e) => {
    document.querySelectorAll('.textLayer.selecting').forEach((el) => el.classList.remove('selecting'));
    if (gesto) {
      if (gesto.tipo !== 'puxar') seguirGesto(e);
      if (gesto.tipo === 'puxar') terminarPuxar(e);
      else if (gesto.tipo === 'mover') terminarMover();
      else if (gesto.tipo === 'largura') terminarLargura();
      return;
    }
    if (!toque || e.button !== 0) return;
    const parado = Math.hypot(e.clientX - toque.x, e.clientY - toque.y) < 5;
    const t0 = toque;
    toque = null;
    // Terminou de selecionar texto: bolha para grifar.
    const partes = partesDaSelecao();
    if (partes) {
      if (editando) terminarEdicao(editando);
      sel = null;
      document.querySelectorAll('.grifo.sel').forEach((x) => x.classList.remove('sel'));
      for (const el of els.values()) el.classList.remove('sel');
      selecaoTexto = { partes };
      montarBolha();
      // Clique parado dentro do que já estava selecionado: o navegador desfaz a seleção logo depois
      // deste evento. A bolha vai junto (senão grifaria um trecho que não está mais marcado).
      if (parado) setTimeout(() => { if (selecaoTexto && window.getSelection()?.isCollapsed) limparSelecao(); }, 0);
      return;
    }
    if (!parado || mesa.arrastando) return;
    const duplo = ultimoToque && performance.now() - ultimoToque.t < 420 && Math.hypot(t0.x - ultimoToque.x, t0.y - ultimoToque.y) < 8;
    ultimoToque = duplo ? null : { ...t0, t: performance.now() };
    const i = mesa.paginaNoPonto(e.clientX, e.clientY);
    if (i >= 0) {
      const pt = mesa.ptDoCliente(i, e.clientX, e.clientY);
      const g = [...dados().grifos].reverse().find((x) => x.pagina === i && x.rects.some((r) => dentro(r, pt, 1.5)));
      if (g) { selecionar({ tipo: 'grifo', id: g.id }); return; }
      limparSelecao();
      return;
    }
    if (duplo) {
      // Duplo clique na mesa vazia: nota solta ali (presa à página mais perto).
      const m = mesa.mundoDoCliente(e.clientX, e.clientY);
      const perto = paginaEm(pags(), m.y);
      const p = pags()[perto];
      if (!p) return;
      // A nota nasce onde clicou; perto da borda da tela, desliza para caber inteira.
      const w = LARGURA_NOTA * U;
      const dir = mesa.mundoDoCliente(mesa.tamanho.W - 16, 0).x;
      const x = Math.min(m.x - 12 * U, dir - w);
      novaNota({ pagina: perto, x: (x - p.x) / U, y: (m.y - p.y) / U - 14 });
      return;
    }
    limparSelecao();
  });

  // Mouse sobre um grifo: mão de clicar e acende as notas ligadas.
  let sobre = null;
  let rafSobre = 0;
  function passarPor(e) {
    if (rafSobre) return;
    rafSobre = requestAnimationFrame(() => {
      rafSobre = 0;
      const i = mesa.paginaNoPonto(e.clientX, e.clientY);
      let g = null;
      if (i >= 0 && !mesaEl.classList.contains('mao')) {
        const pt = mesa.ptDoCliente(i, e.clientX, e.clientY);
        g = [...dados().grifos].reverse().find((x) => x.pagina === i && x.rects.some((r) => dentro(r, pt, 1)));
      }
      const id = g?.id || null;
      if (id === sobre) return;
      if (sobre) acender('grifo', sobre, false);
      document.querySelectorAll('.pagina.sobre-grifo').forEach((x) => x.classList.remove('sobre-grifo'));
      sobre = id;
      if (id) {
        acender('grifo', id, true);
        pags()[i]?.el.classList.add('sobre-grifo');
      }
    });
  }

  // ---------- painel e teclado ----------
  function irPara(tipo, id) {
    if (tipo === 'grifo') {
      const g = grifoPorId(id);
      if (!g) return;
      const c = centro(caixaDe(g.rects));
      mesa.irPara(g.pagina, { yPt: c.y, centroY: true });
      selecionar({ tipo: 'grifo', id });
      setTimeout(() => document.querySelectorAll(`.grifo[data-id="${CSS.escape(id)}"]`).forEach((d) => { d.classList.remove('piscar'); void d.offsetWidth; d.classList.add('piscar'); }), 280);
    } else if (tipo === 'nota') {
      const n = notaPorId(id);
      if (!n) return;
      const b = caixaNota(id);
      const p = pags()[n.pagina];
      const cx = b ? b.x + b.w / 2 : p.x + n.x * U;
      const cy = b ? b.y + b.h / 2 : p.y + n.y * U;
      const { W, H } = mesa.tamanho;
      const { z } = mesa.alvo;
      mesa.irVista({ z, x: W / 2 - cx * z, y: H / 2 - cy * z });
      selecionar({ tipo: 'nota', id });
      setTimeout(() => { const el = els.get(id); if (el) { el.classList.remove('piscar'); void el.offsetWidth; el.classList.add('piscar'); } }, 280);
    }
  }

  // Extremos das notas no mundo (a mesa não deixa elas sumirem da tela).
  function limitesExtras() {
    if (!els.size) return null;
    let x1 = Infinity; let y1 = Infinity; let x2 = -Infinity; let y2 = -Infinity;
    for (const el of els.values()) {
      x1 = Math.min(x1, el.offsetLeft);
      y1 = Math.min(y1, el.offsetTop);
      x2 = Math.max(x2, el.offsetLeft + el.offsetWidth);
      y2 = Math.max(y2, el.offsetTop + el.offsetHeight);
    }
    return { x1, y1, x2, y2 };
  }

  function trocarDocumento() {
    rascunho = null;
    sel = null;
    editando = null;
    selecaoTexto = null;
    gesto = null;
    for (const el of els.values()) el.remove();
    els.clear();
    sobrepor.clear();
    vivaEl.replaceChildren();
    setasEl.replaceChildren();
    bolhaEl.hidden = true;
  }

  return {
    desenharTudo,
    desenharSetas,
    posicionarBolha,
    trocarDocumento,
    limitesExtras,
    irPara,
    grifarSelecao,
    apagarSelecionado,
    limparSelecao,
    selecionar,
    // Atalhos de teclado com texto selecionado ou algo escolhido.
    temSelecaoDeTexto: () => !!(selecaoTexto || partesDaSelecao()),
    corPorNumero(k) {
      const c = CORES[k]?.id;
      if (!c) return false;
      if (selecaoTexto || partesDaSelecao()) { grifarSelecao(c, 'grifo'); return true; }
      if (sel?.tipo === 'grifo') { cor = c; mudar((d) => { d.grifos.find((x) => x.id === sel.id).cor = c; }); return true; }
      if (sel?.tipo === 'nota' && !rascunho) { cor = c; mudar((d) => { const n = d.notas.find((x) => x.id === sel.id); if (n) n.cor = c; }); return true; }
      return false;
    },
    notaDaSelecao() {
      if (selecaoTexto || partesDaSelecao()) {
        const id = grifarSelecao(cor, 'grifo');
        if (id) notaNaMargem(id);
        return !!id;
      }
      if (sel?.tipo === 'grifo') { notaNaMargem(sel.id); return true; }
      return false;
    },
    get editando() { return editando; },
    get selecionado() { return sel; },
    get ocupado() { return !!gesto; },
    desfazer() { if (editando) terminarEdicao(editando); rascunho = null; if (historico.desfazer()) { sel = null; desenharTudo(); montarBolha(); onMudou(); return true; } return false; },
    refazer() { if (editando) terminarEdicao(editando); if (historico.refazer()) { sel = null; desenharTudo(); montarBolha(); onMudou(); return true; } return false; },
    fecharEdicao() { if (editando) terminarEdicao(editando); },
  };
}
