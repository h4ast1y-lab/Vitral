// Barra de busca (Ctrl+F): procura em todas as páginas sem ligar para acentos nem maiúsculas,
// pinta os achados nas páginas e anda entre eles (Enter, Shift+Enter) ou pela lista.
import { dobrarTexto, indexar, procurar, contexto } from './lib/busca.mjs';

export function criarBusca({ el, mesa, rotulo, aviso }) {
  const $ = (s) => el.querySelector(s);
  const campo = $('#campoBusca');
  const conta = $('#contaBusca');
  const lista = $('#resultados');
  const indices = new Map(); // página -> { items, indice }
  let q = '';
  let achados = []; // [{ pagina, de, ate }]
  let atual = -1;
  let geracao = 0;
  let tDigitar = null;
  let documento = 0; // muda a cada PDF (limpar): índice que chega atrasado do anterior não fica guardado

  async function indiceDe(i) {
    if (indices.has(i)) return indices.get(i);
    const d = documento;
    // Página sem texto que se possa ler: conta como vazia (a busca não para nela).
    const t = await mesa.textoDe(i).catch(() => ({ items: [] }));
    const items = (t.items || []).filter((it) => it.str !== undefined);
    const r = { items, indice: indexar(items) };
    if (d === documento) indices.set(i, r);
    return r;
  }

  async function buscar(texto) {
    const g = ++geracao;
    q = dobrarTexto(texto);
    achados = [];
    atual = -1;
    limparPintura();
    lista.hidden = true;
    if (!q) { conta.textContent = ''; return; }
    conta.textContent = 'procurando…';
    const n = mesa.paginas.length;
    const inicio = mesa.paginaAtual();
    let foiPara = false;
    for (let i = 0; i < n; i++) {
      const { indice } = await indiceDe(i);
      if (g !== geracao) return;
      for (const a of procurar(indice, q)) achados.push({ pagina: i, ...a });
      // O primeiro achado a partir da página que está sendo lida aparece logo, sem esperar o resto.
      if (!foiPara && i >= inicio && achados.some((a) => a.pagina >= inicio)) {
        foiPara = true;
        ir(achados.findIndex((a) => a.pagina >= inicio));
      }
      if (i % 25 === 24) {
        conta.textContent = `${achados.length}… (pág. ${i + 1})`;
        await new Promise((r) => setTimeout(r, 0));
        if (g !== geracao) return;
      }
    }
    if (!foiPara && achados.length) ir(0);
    mostrarConta();
    pintarVisiveis();
    if (!achados.length) conta.textContent = 'nada achado';
  }

  function mostrarConta() {
    conta.textContent = achados.length ? `${atual + 1} de ${achados.length}` : (q ? 'nada achado' : '');
  }

  // ---------- pintar nas páginas ----------
  function limparPintura() {
    for (const p of mesa.paginas) p.achados.replaceChildren();
  }

  function rectsDoAchado(p, a) {
    const divs = p.texto?.textDivs;
    if (!divs) return [];
    const no = (k, off) => {
      const span = divs[k];
      const t = span?.firstChild;
      return t ? { t, off: Math.min(off, t.length) } : null;
    };
    const de = no(a.de[0], a.de[1]);
    const ate = no(a.ate[0], a.ate[1]);
    if (!de || !ate) return [];
    const r = document.createRange();
    try {
      r.setStart(de.t, de.off);
      r.setEnd(ate.t, ate.off);
    } catch { return []; }
    const caixa = p.el.getBoundingClientRect();
    return [...r.getClientRects()].filter((q2) => q2.width > 0.5 && q2.height > 0.5 && q2.height < caixa.height * 0.3).map((q2) => ({
      left: ((q2.left - caixa.left) / caixa.width) * 100,
      top: ((q2.top - caixa.top) / caixa.height) * 100,
      width: (q2.width / caixa.width) * 100,
      height: (q2.height / caixa.height) * 100,
    }));
  }

  // Desenha os achados de uma página cuja camada de texto já está pronta.
  function pintar(i) {
    const p = mesa.paginas[i];
    if (!p || !q || !p.texto?.textDivs) return;
    const divs = [];
    achados.forEach((a, k) => {
      if (a.pagina !== i) return;
      for (const r of rectsDoAchado(p, a)) {
        const d = document.createElement('div');
        d.className = `achado${k === atual ? ' atual' : ''}`;
        Object.assign(d.style, { left: `${r.left}%`, top: `${r.top}%`, width: `${r.width}%`, height: `${r.height}%` });
        divs.push(d);
      }
    });
    p.achados.replaceChildren(...divs);
  }
  function pintarVisiveis() {
    for (const p of mesa.paginas) if (p.textoEl) p.textoPronto?.then(() => pintar(p.i));
  }

  // ---------- andar entre os achados ----------
  async function ir(k) {
    if (!achados.length) return;
    const g = geracao;
    atual = ((k % achados.length) + achados.length) % achados.length;
    mostrarConta();
    const a = achados[atual];
    const { items } = await indiceDe(a.pagina);
    if (g !== geracao || a !== achados[atual]) return; // outra busca, fechou ou já foi para o próximo
    const item = items[a.de[0]];
    const p = mesa.paginas[a.pagina];
    let yPt = null;
    let xPt = null;
    if (item?.transform) {
      const [x, y] = p.proxy.getViewport({ scale: 1 }).convertToViewportPoint(item.transform[4], item.transform[5]);
      yPt = y;
      xPt = x;
    }
    // Só anda se o achado não estiver bem à vista (onde a mesa vai parar, se ainda está andando).
    const v = mesa.alvo;
    const { W, H } = mesa.tamanho;
    const alvo = yPt === null ? null : { x: (p.x + (xPt ?? 0) * 1.3333333) * v.z + v.x, y: (p.y + yPt * 1.3333333) * v.z + v.y };
    const visivel = alvo && alvo.y > 90 && alvo.y < H - 60 && alvo.x > 20 && alvo.x < W - 20;
    if (!visivel) mesa.irPara(a.pagina, { yPt: yPt ?? 0, centroY: true, z: v.z, ms: 200 });
    // Espera a camada de texto daquela página e pinta.
    setTimeout(() => { if (g !== geracao) return; mesa.atualizar(); p.textoPronto?.then(() => { pintar(a.pagina); for (const o of mesa.paginas) if (o.i !== a.pagina && o.achados.firstChild) pintar(o.i); }); }, visivel ? 0 : 230);
    if (!lista.hidden) marcarNaLista();
  }

  function marcarNaLista() {
    lista.querySelectorAll('.resultado.atual').forEach((r) => r.classList.remove('atual'));
    const r = lista.querySelector(`.resultado[data-k="${atual}"]`);
    r?.classList.add('atual');
    r?.scrollIntoView({ block: 'nearest' });
  }

  async function montarLista() {
    if (!achados.length) { lista.hidden = true; return; }
    const g = geracao;
    const linhas = [];
    for (let k = 0; k < Math.min(400, achados.length); k++) {
      const a = achados[k];
      const { items } = await indiceDe(a.pagina);
      if (g !== geracao) return;
      const c = contexto(items, a);
      const r = document.createElement('div');
      r.className = 'resultado';
      r.dataset.k = String(k);
      const pg = document.createElement('span');
      pg.className = 'p';
      pg.textContent = `p. ${rotulo(a.pagina)}`;
      const mark = document.createElement('mark');
      mark.textContent = c.meio;
      r.append(pg, document.createTextNode(c.antes), mark, document.createTextNode(c.depois));
      r.addEventListener('click', () => ir(k));
      linhas.push(r);
    }
    if (achados.length > 400) {
      const mais = document.createElement('div');
      mais.className = 'vazio-painel';
      mais.textContent = `E mais ${achados.length - 400} resultados.`;
      linhas.push(mais);
    }
    lista.replaceChildren(...linhas);
    lista.hidden = false;
    marcarNaLista();
  }

  campo.addEventListener('input', () => {
    clearTimeout(tDigitar);
    tDigitar = setTimeout(() => buscar(campo.value), 220);
  });
  campo.addEventListener('keydown', (e) => {
    // Atalhos da janela (F9, F11, Ctrl+W, Ctrl+O) continuam valendo dentro do campo.
    if (/^F\d+$/.test(e.key) || ((e.ctrlKey || e.metaKey) && /^[wo]$/i.test(e.key))) return;
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      if (dobrarTexto(campo.value) !== q) { clearTimeout(tDigitar); buscar(campo.value); return; }
      ir(atual + (e.shiftKey ? -1 : 1));
    } else if (e.key === 'Escape') {
      e.preventDefault();
      fechar();
    }
  });
  $('#bBuscaProx').addEventListener('click', () => ir(atual + 1));
  $('#bBuscaAnt').addEventListener('click', () => ir(atual - 1));
  $('#bBuscaLista').addEventListener('click', () => { if (lista.hidden) montarLista(); else lista.hidden = true; });
  $('#bBuscaFechar').addEventListener('click', () => fechar());

  function abrir(texto = '') {
    el.hidden = false;
    if (texto) { campo.value = texto; buscar(texto); }
    campo.focus();
    campo.select();
  }
  function fechar() {
    if (el.contains(document.activeElement)) document.activeElement.blur();
    clearTimeout(tDigitar);
    el.hidden = true;
    geracao++;
    q = '';
    achados = [];
    lista.hidden = true;
    limparPintura();
    conta.textContent = '';
  }

  return {
    abrir,
    fechar,
    get aberta() { return !el.hidden; },
    pintar: (i) => { if (q) pintar(i); },
    limpar() { fechar(); documento++; indices.clear(); campo.value = ''; },
    aviso,
  };
}
