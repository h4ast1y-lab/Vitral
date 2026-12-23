// Painel da esquerda: sumário do PDF, miniaturas das páginas e a lista de grifos e notas.
import { CORES, corHex, emOrdem } from './lib/modelo.mjs';

export function criarPainel({ el, mesa, anotar, dados, rotulo }) {
  const $ = (s) => el.querySelector(s);
  let aba = 'sumario';
  let filtro = null; // cor escolhida na lista de anotações
  let itensSumario = []; // [{ el, pagina }]
  let observador = null;
  let atual = -1;
  let geracao = 0;

  el.querySelectorAll('.abas button').forEach((b) => b.addEventListener('click', () => mostrarAba(b.dataset.aba)));

  function mostrarAba(nome) {
    aba = nome;
    el.querySelectorAll('.abas button').forEach((b) => b.classList.toggle('on', b.dataset.aba === nome));
    el.querySelectorAll('.aba').forEach((a) => { a.hidden = a.dataset.aba !== nome; });
    if (nome === 'anotacoes') listarAnotacoes();
    if (nome === 'paginas') montarMiniaturas();
    marcarAtual(atual, true);
  }

  // ---------- sumário ----------
  async function carregar() {
    const g = ++geracao;
    itensSumario = [];
    miniaturasFeitas = false;
    $('#miniaturas').replaceChildren();
    if (aba === 'paginas' && !el.hidden) montarMiniaturas(); // painel já aberto nas páginas
    const caixa = $('#sumario');
    caixa.replaceChildren();
    let outline = null;
    try { outline = await mesa.pdf.getOutline(); } catch {}
    if (g !== geracao) return;
    if (!outline?.length) {
      caixa.innerHTML = '<div class="vazio-painel">Este PDF não tem sumário. Use a aba Páginas para ver as miniaturas.</div>';
      if (aba === 'sumario' && mesa.paginas.length) mostrarAba('paginas');
      return;
    }
    const montar = (itens, nivel) => itens.map((it) => {
      const wrap = document.createElement('div');
      const linha = document.createElement('div');
      linha.className = 'item';
      const abre = document.createElement('span');
      abre.className = 'abre';
      const t = document.createElement('span');
      t.className = 't';
      t.textContent = it.title || '(sem título)';
      if (it.bold) t.style.fontWeight = '600';
      if (it.italic) t.style.fontStyle = 'italic';
      const p = document.createElement('span');
      p.className = 'p';
      linha.append(abre, t, p);
      wrap.append(linha);
      const ref = { el: linha, pagina: null };
      itensSumario.push(ref);
      if (it.dest) {
        mesa.destino(it.dest).then((d) => {
          if (g !== geracao || !d) return;
          ref.pagina = d.pagina;
          ref.yPt = d.yPt;
          p.textContent = rotulo(d.pagina);
        });
      }
      linha.addEventListener('click', async (e) => {
        if (e.target === abre && filhos) {
          abre.classList.toggle('fechado');
          filhos.classList.toggle('fechado');
          return;
        }
        if (it.url) { window.leitor.cmd('link', it.url); return; }
        const d = await mesa.destino(it.dest);
        if (d) mesa.irPara(d.pagina, { yPt: d.yPt });
      });
      let filhos = null;
      if (it.items?.length) {
        filhos = document.createElement('div');
        filhos.className = 'filhos';
        filhos.append(...montar(it.items, nivel + 1));
        abre.textContent = '▾';
        // Sumários longos começam com os níveis de baixo fechados.
        if (nivel >= 1) { abre.classList.add('fechado'); filhos.classList.add('fechado'); }
        wrap.append(filhos);
      }
      return wrap;
    });
    caixa.append(...montar(outline, 0));
  }

  // ---------- miniaturas ----------
  let miniaturasFeitas = false;
  function montarMiniaturas() {
    if (miniaturasFeitas) { marcarMiniaturas(); return; }
    miniaturasFeitas = true;
    const g = geracao;
    observador?.disconnect();
    const grade = $('#miniaturas');
    const lista = mesa.paginas.map((p) => {
      const m = document.createElement('div');
      m.className = 'mini';
      m.dataset.i = String(p.i);
      const img = document.createElement('div');
      img.className = 'img';
      img.style.aspectRatio = `${p.pt.w} / ${p.pt.h}`;
      const marcas = document.createElement('div');
      marcas.className = 'marcas';
      img.append(marcas);
      const n = document.createElement('span');
      n.textContent = rotulo(p.i);
      m.append(img, n);
      m.addEventListener('click', () => mesa.irPara(p.i));
      return m;
    });
    grade.replaceChildren(...lista);
    const fila = [];
    let rodando = false;
    const tocar = async () => {
      if (rodando) return;
      rodando = true;
      while (fila.length) {
        const m = fila.shift();
        if (g !== geracao || m.dataset.feita) continue;
        m.dataset.feita = '1';
        try {
          const c = await mesa.miniatura(Number(m.dataset.i), 130);
          if (c && g === geracao) m.firstChild.prepend(c);
        } catch { delete m.dataset.feita; }
      }
      rodando = false;
    };
    observador = new IntersectionObserver((ents) => {
      for (const e of ents) {
        const k = fila.indexOf(e.target);
        if (e.isIntersecting && !e.target.dataset.feita) { if (k < 0) fila.push(e.target); }
        else if (k >= 0) fila.splice(k, 1); // passou direto na rolagem: não atrasa as que estão à vista
      }
      tocar();
    }, { root: $('.aba[data-aba="paginas"]'), rootMargin: '300px 0px' });
    lista.forEach((m) => observador.observe(m));
    marcarMiniaturas();
  }

  // Bolinhas nas miniaturas das páginas com grifos ou notas.
  function marcarMiniaturas() {
    if (!miniaturasFeitas) return;
    const cores = new Map();
    const d = dados();
    for (const x of [...d.grifos, ...d.notas]) {
      if (!cores.has(x.pagina)) cores.set(x.pagina, new Set());
      cores.get(x.pagina).add(x.cor);
    }
    $('#miniaturas').querySelectorAll('.mini').forEach((m) => {
      const cs = [...(cores.get(Number(m.dataset.i)) || [])].slice(0, 4);
      m.querySelector('.marcas').replaceChildren(...cs.map((c) => { const i = document.createElement('i'); i.style.setProperty('--c', corHex(c)); return i; }));
    });
  }

  // ---------- anotações ----------
  function listarAnotacoes() {
    const d = dados();
    const total = d.grifos.length + d.notas.length;
    $('#contaAnot').textContent = total ? String(total) : '';
    marcarMiniaturas();
    if (aba !== 'anotacoes') return;
    const f = $('#filtros');
    const todos = document.createElement('button');
    todos.className = `todos${filtro ? '' : ' on'}`;
    todos.textContent = 'Todas';
    todos.addEventListener('click', () => { filtro = null; listarAnotacoes(); });
    f.replaceChildren(todos, ...CORES.map((c) => {
      const b = document.createElement('button');
      b.className = filtro === c.id ? 'on' : '';
      b.title = c.nome;
      b.style.setProperty('--c', c.hex);
      b.addEventListener('click', () => { filtro = filtro === c.id ? null : c.id; listarAnotacoes(); });
      return b;
    }));
    const notas = new Map(d.notas.map((n) => [n.id, n]));
    const itens = emOrdem(d).filter((it) => !(it.tipo === 'nota' && it.grifos.length) && (!filtro || it.item.cor === filtro));
    const lista = $('#listaAnot');
    if (!itens.length) {
      lista.innerHTML = `<div class="vazio-painel">${total ? 'Nenhuma anotação nesta cor.' : 'Nada anotado ainda.<br><br>Selecione um trecho para grifar. Puxe o botão <b>Nota</b> até a margem para escrever ao lado, ou dê um duplo clique na mesa vazia.'}</div>`;
      return;
    }
    lista.replaceChildren(...itens.map((it) => {
      const a = document.createElement('div');
      a.className = 'anot';
      a.style.setProperty('--c', corHex(it.item.cor));
      const onde = document.createElement('div');
      onde.className = 'onde';
      onde.textContent = `Página ${rotulo(it.pagina)}`;
      a.append(onde);
      if (it.tipo === 'grifo') {
        const t = document.createElement('div');
        t.className = `trecho estilo-${it.item.estilo}`;
        t.textContent = it.item.texto || '(trecho)';
        a.append(t);
        for (const id of it.notas) {
          const n = notas.get(id);
          if (!n?.texto) continue;
          const x = document.createElement('div');
          x.className = 'texto';
          x.textContent = n.texto;
          a.append(x);
        }
      } else {
        const x = document.createElement('div');
        x.className = 'texto';
        x.textContent = it.item.texto;
        a.append(x);
      }
      a.addEventListener('click', () => anotar.irPara(it.tipo, it.id));
      return a;
    }));
  }

  // Página que está sendo lida: acende no sumário (a seção) e nas miniaturas.
  function marcarAtual(i, rolarAte = false) {
    const mudou = i !== atual;
    atual = i;
    if (el.hidden) return;
    if (aba === 'paginas') {
      $('#miniaturas').querySelectorAll('.mini.atual').forEach((m) => m.classList.remove('atual'));
      const m = $(`#miniaturas .mini[data-i="${i}"]`);
      m?.classList.add('atual');
      if (m && (mudou || rolarAte)) m.scrollIntoView({ block: 'nearest' });
    } else if (aba === 'sumario') {
      let melhor = null;
      for (const it of itensSumario) if (it.pagina !== null && it.pagina <= i && (!melhor || it.pagina >= melhor.pagina)) melhor = it;
      itensSumario.forEach((it) => it.el.classList.toggle('atual', it === melhor));
      if (melhor && (mudou || rolarAte) && melhor.el.offsetParent) melhor.el.scrollIntoView({ block: 'nearest' });
    }
  }

  return {
    carregar,
    mostrarAba,
    listarAnotacoes,
    marcarAtual,
    alternar(on = el.hidden) {
      el.hidden = !on;
      if (on) mostrarAba(aba);
      return on;
    },
    get aberto() { return !el.hidden; },
    limpar() {
      geracao++;
      observador?.disconnect();
      miniaturasFeitas = false;
      itensSumario = [];
      $('#sumario').replaceChildren();
      $('#miniaturas').replaceChildren();
      $('#listaAnot').replaceChildren();
    },
  };
}
