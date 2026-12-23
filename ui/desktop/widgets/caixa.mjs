// Uma caixa: barra com o nome e a contagem; aberta, a grade com os ícones.
// Arrastar entre caixas usa o estado guardado no anfitrião (ctx.drag), comum a todas as janelas.
// A busca (ctx.search) também é do anfitrião: o que se digita numa caixa filtra todas elas.
import { sortIds, matches, dropIndex } from '../lib/caixas.mjs';

const LUPA = '<svg viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" '
  + 'stroke-width="1.8"/><path d="M10.5 10.5L14 14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
const SETA = '<svg viewBox="0 0 16 16"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" '
  + 'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const TIPO = 'application/x-vitral-item';
const SUAVE = 'cubic-bezier(.16, 1, .3, 1)';

// Rolagem e ícone escolhido, guardados antes de redesenhar a caixa e devolvidos depois.
export function keepView(doc) {
  const grade = doc?.querySelector('.caixa .grade');
  return grade && { top: grade.scrollTop, sel: grade.querySelector('.item.sel')?.dataset.id };
}
export function restoreView(doc, view) {
  const grade = view && doc.querySelector('.caixa .grade');
  if (!grade) return;
  if (view.sel) for (const c of grade.querySelectorAll('.item')) c.classList.toggle('sel', c.dataset.id === view.sel);
  grade.scrollTop = view.top;
}

// turned: a caixa acabou de abrir ou fechar (a seta gira e a grade entra).
export function render(root, theme, ctx) {
  const { box, items, cell, api, drag, search, turned } = ctx;
  const doc = root.ownerDocument;
  const animar = turned && !doc.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = (tag, cls, text) => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  root.classList.add('caixa');
  root.classList.toggle('fechada', box.collapsed);
  root.style.setProperty('--cel-w', `${cell.w}px`);
  root.style.setProperty('--cel-h', `${cell.h}px`);
  root.style.setProperty('--icone', `${cell.px}px`);

  const sorted = !!box.sort && box.sort !== 'manual';
  const visible = sortIds(box.items.filter((id) => items[id]), items, box.sort);
  // Numa caixa em ordem automática (ou durante a busca) a posição de soltura não vale: o ícone vai
  // para o fim da ordem manual, e mexer dentro da própria caixa não muda nada.
  const soltar = (index) => {
    const d = drag.get();
    drag.set(null);
    if (!d) return;
    const livre = !sorted && !search?.state().query;
    if (!livre && box.items.includes(d.itemId)) return;
    const at = livre && Number.isInteger(index) ? dropIndex(box.items, visible, d.itemId, index) : undefined;
    api.updateBoxes({ type: 'move', itemId: d.itemId, toBoxId: box.id, index: at });
  };
  const aceitar = (alvo) => {
    alvo.addEventListener('dragover', (e) => {
      if (!drag.get()) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      root.classList.add('alvo');
    });
    alvo.addEventListener('dragleave', (e) => {
      if (!alvo.contains(e.relatedTarget)) root.classList.remove('alvo');
    });
  };

  // Ícone de um item. Enquanto o ícone do Windows não chega (ou se ele não existir), fica a inicial do
  // nome no lugar. Ícone que já veio antes (api.knownIcon) aparece direto, sem a letra piscar.
  const icon = (it, id) => {
    const img = el('img', 'icone');
    img.alt = '';
    img.draggable = false;
    if (it.kind === 'recycle') {
      img.src = 'img/lixeira.svg';
      return img;
    }
    const letra = el('span', 'icone icone-letra', [...it.name.trim()][0]?.toLocaleUpperCase('pt-BR') || '?');
    letra.setAttribute('aria-hidden', 'true');
    const show = (src) => {
      if (!src) return;
      img.addEventListener('load', () => letra.replaceWith(img), { once: true });
      img.src = src;
    };
    img.addEventListener('error', () => img.replaceWith(letra), { once: true });
    const known = api.knownIcon?.(id);
    if (known) {
      img.src = known;
      // O arquivo mudou: o ícone de antes fica até o novo chegar.
      api.itemIcon(id).then((src) => { if (src && src !== known) img.src = src; }, () => {});
      return img;
    }
    if (known === undefined) api.itemIcon(id).then(show, () => {});
    return letra;
  };

  // ---- barra do título ----
  const barra = el('div', 'barra');
  const seta = el('span', 'seta');
  seta.innerHTML = SETA;
  const nome = el('span', 'nome', box.name);
  const conta = el('span', 'conta', String(visible.length));
  const lupa = el('button', 'lupa');
  lupa.type = 'button';
  lupa.title = 'Buscar nas caixas';
  lupa.setAttribute('aria-label', 'Buscar nas caixas');
  lupa.innerHTML = LUPA;
  lupa.addEventListener('click', (e) => { e.stopPropagation(); search?.start(box.id); });
  barra.append(nome, lupa, conta, seta);
  barra.title = box.collapsed ? 'Abrir caixa' : 'Fechar caixa';
  barra.addEventListener('click', () => {
    if (!campo) api.updateBoxes({ type: 'toggle', id: box.id });
  });
  barra.addEventListener('contextmenu', (e) => { e.preventDefault(); api.boxMenu(box.id); });
  aceitar(barra);
  barra.addEventListener('drop', (e) => { e.preventDefault(); root.classList.remove('alvo'); soltar(); });
  root.append(barra);
  if (animar) {
    const giro = ['rotate(-90deg)', 'rotate(0deg)'];
    if (box.collapsed) giro.reverse();
    seta.firstElementChild.animate({ transform: giro }, { duration: 260, easing: SUAVE });
  }

  // ---- busca ----
  // Campo no lugar do nome, só na caixa onde a busca começou. Esc ou sair da janela encerra.
  let campo = null;
  let cells = [];
  let vaziaBusca = null;
  const abrirCampo = () => {
    campo = el('input', 'busca');
    campo.type = 'search';
    campo.placeholder = 'Buscar nas caixas';
    campo.spellcheck = false;
    campo.value = search.state().query;
    campo.addEventListener('click', (e) => e.stopPropagation());
    campo.addEventListener('input', () => search.set(campo.value));
    campo.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); search.end(); }
      if (e.key === 'Enter') {
        e.preventDefault();
        const first = cells.find((c) => !c.hidden);
        if (first) { api.openItem(first.dataset.id); search.end(); }
      }
    });
    nome.replaceWith(campo);
    root.classList.add('buscando');
  };
  const fecharCampo = () => {
    campo?.replaceWith(nome);
    campo = null;
    root.classList.remove('buscando');
  };
  const filtrar = ({ boxId, query }) => {
    if (boxId === box.id && !campo) abrirCampo();
    if (boxId !== box.id && campo) fecharCampo();
    if (campo && root.ownerDocument.activeElement !== campo) {
      campo.focus();
      const end = campo.value.length;
      campo.setSelectionRange(end, end);
    }
    let n = 0;
    const ids = query ? visible.filter((id) => matches(items[id], query)) : visible;
    const achados = new Set(ids);
    for (const c of cells) {
      c.hidden = !achados.has(c.dataset.id);
      if (!c.hidden) n++;
    }
    conta.textContent = String(query ? ids.length : visible.length);
    root.classList.toggle('achou', !!query && ids.length > 0);
    root.classList.toggle('nada', !!query && ids.length === 0);
    if (vaziaBusca) vaziaBusca.hidden = !(query && n === 0 && visible.length);
  };
  // Clicar fora da caixa (outra janela) encerra a busca.
  root.ownerDocument.defaultView.onblur = () => { if (campo) search.end(); };

  if (box.collapsed) {
    search?.watch(box.id, filtrar);
    return;
  }

  // ---- grade de ícones ----
  const grade = el('div', 'grade');
  const select = (c) => {
    grade.querySelectorAll('.item.sel').forEach((x) => x.classList.remove('sel'));
    if (c) c.classList.add('sel');
  };
  if (!visible.length) grade.append(el('div', 'vazia', 'Arraste ícones para cá'));
  else {
    vaziaBusca = el('div', 'vazia', 'Nada com esse nome aqui');
    vaziaBusca.hidden = true;
  }
  for (const id of visible) {
    const it = items[id];
    const c = el('div', 'item');
    c.draggable = true;
    c.title = it.name;
    c.dataset.id = id;
    c.append(icon(it, id), el('div', 'rotulo', it.name));
    c.addEventListener('click', (e) => { e.stopPropagation(); select(c); });
    c.addEventListener('dblclick', () => api.openItem(id));
    c.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); select(c); api.itemMenu(id); });
    c.addEventListener('dragstart', (e) => {
      drag.set({ itemId: id });
      e.dataTransfer.setData(TIPO, id);
      e.dataTransfer.effectAllowed = 'move';
      c.classList.add('arrastando');
    });
    c.addEventListener('dragend', () => {
      drag.set(null);
      c.classList.remove('arrastando');
      doc.querySelectorAll('.caixa.alvo').forEach((x) => x.classList.remove('alvo'));
    });
    grade.append(c);
    cells.push(c);
  }
  if (vaziaBusca) grade.append(vaziaBusca);
  grade.addEventListener('click', () => select(null));

  // Posição de soltura: antes do primeiro ícone que fica depois do ponteiro (ordem de leitura),
  // contando sem o próprio ícone arrastado.
  const indexAt = (e) => {
    const d = drag.get();
    const outros = cells.filter((c) => c.dataset.id !== d?.itemId);
    const i = outros.findIndex((c) => {
      const r = c.getBoundingClientRect();
      return e.clientY < r.top || (e.clientY < r.bottom && e.clientX < r.left + r.width / 2);
    });
    return i < 0 ? outros.length : i;
  };
  aceitar(grade);
  grade.addEventListener('drop', (e) => {
    if (!drag.get()) return;
    e.preventDefault();
    root.classList.remove('alvo');
    soltar(indexAt(e));
  });
  root.append(grade);
  if (animar) {
    grade.animate({ opacity: [0, 1], transform: ['translateY(-8px)', 'none'] }, { duration: 260, easing: SUAVE });
  }
  search?.watch(box.id, filtrar);
}
