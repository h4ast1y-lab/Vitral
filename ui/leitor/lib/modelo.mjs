// As anotações de um PDF: grifos, notas da mesa e setas. Ficam num arquivo do Vitral, à parte do
// PDF (o original nunca muda). Medidas em pt, presas a uma página (ver lib/geom.mjs).
//
// { v: 1,
//   grifos: [{ id, pagina, rects: [{x,y,w,h}], cor, estilo, texto, criado }],
//   notas:  [{ id, pagina, x, y, w, texto, cor, criado, editado }],
//   setas:  [{ id, de: { nota }, para: { grifo } | { nota } | { pagina, x, y } }] }

export const CORES = [
  { id: 'amarelo', nome: 'Amarelo', hex: '#ffd43b' },
  { id: 'verde', nome: 'Verde', hex: '#8ce99a' },
  { id: 'azul', nome: 'Azul', hex: '#74c0fc' },
  { id: 'rosa', nome: 'Rosa', hex: '#faa2c1' },
  { id: 'roxo', nome: 'Roxo', hex: '#b197fc' },
];
export const ESTILOS = ['grifo', 'sublinhado', 'riscado'];
export const corHex = (id) => (CORES.find((c) => c.id === id) || CORES[0]).hex;
export const corNome = (id) => (CORES.find((c) => c.id === id) || CORES[0]).nome;

export const vazio = () => ({ v: 1, grifos: [], notas: [], setas: [] });

let seq = 0;
export const novoId = (p) => `${p}${Date.now().toString(36)}${(seq++ % 1296).toString(36).padStart(2, '0')}${Math.random().toString(36).slice(2, 5)}`;

const num = (v, min = -1e5, max = 1e5) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Number(v))) : null);
const txt = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const idOk = (v) => typeof v === 'string' && /^[\w-]{1,64}$/.test(v);
const cor = (v) => (CORES.some((c) => c.id === v) ? v : CORES[0].id);

// Confere o que veio do disco: o que não presta sai, o resto fica dentro dos limites.
export function limpar(d, paginas = Infinity) {
  const out = vazio();
  if (!d || typeof d !== 'object') return out;
  const pag = (v) => { const n = num(v, 0, 1e6); return n !== null && Number.isInteger(n) && n < paginas ? n : null; };
  for (const g of Array.isArray(d.grifos) ? d.grifos : []) {
    const pagina = pag(g?.pagina);
    if (!idOk(g?.id) || pagina === null || !Array.isArray(g.rects)) continue;
    const rects = g.rects.slice(0, 400).map((r) => ({ x: num(r?.x), y: num(r?.y), w: num(r?.w, 0), h: num(r?.h, 0) }))
      .filter((r) => r.x !== null && r.y !== null && r.w > 0 && r.h > 0);
    if (!rects.length) continue;
    out.grifos.push({ id: g.id, pagina, rects, cor: cor(g.cor), estilo: ESTILOS.includes(g.estilo) ? g.estilo : 'grifo', texto: txt(g.texto, 20000), criado: num(g.criado, 0, 1e14) || 0 });
  }
  for (const n of Array.isArray(d.notas) ? d.notas : []) {
    const pagina = pag(n?.pagina);
    if (!idOk(n?.id) || pagina === null || num(n.x) === null || num(n.y) === null) continue;
    out.notas.push({
      id: n.id, pagina, x: num(n.x), y: num(n.y), w: num(n.w, 80, 1200) || 220,
      texto: txt(n.texto, 50000), cor: cor(n.cor),
      criado: num(n.criado, 0, 1e14) || 0, editado: num(n.editado, 0, 1e14) || 0,
    });
  }
  const notas = new Set(out.notas.map((n) => n.id));
  const grifos = new Set(out.grifos.map((g) => g.id));
  for (const s of Array.isArray(d.setas) ? d.setas : []) {
    if (!idOk(s?.id) || !notas.has(s.de?.nota)) continue;
    const p = s.para || {};
    let para = null;
    if (grifos.has(p.grifo)) para = { grifo: p.grifo };
    else if (notas.has(p.nota) && p.nota !== s.de.nota) para = { nota: p.nota };
    else if (pag(p.pagina) !== null && num(p.x) !== null && num(p.y) !== null) para = { pagina: pag(p.pagina), x: num(p.x), y: num(p.y) };
    if (para) out.setas.push({ id: s.id, de: { nota: s.de.nota }, para });
  }
  return out;
}

// Apaga uma coisa e o que só existia por causa dela (as setas que tocam a nota ou o grifo).
export function apagar(d, tipo, id) {
  if (tipo === 'nota') {
    d.notas = d.notas.filter((n) => n.id !== id);
    d.setas = d.setas.filter((s) => s.de.nota !== id && s.para.nota !== id);
  } else if (tipo === 'grifo') {
    d.grifos = d.grifos.filter((g) => g.id !== id);
    d.setas = d.setas.filter((s) => s.para.grifo !== id);
  } else if (tipo === 'seta') {
    d.setas = d.setas.filter((s) => s.id !== id);
  }
  return d;
}

// Histórico para desfazer e refazer. Cada mudança trabalha numa cópia; a cópia vira o estado atual
// e o anterior vai para a pilha (até "limite" passos).
export function criarHistorico(inicial = vazio(), { limite = 200 } = {}) {
  let atual = inicial;
  const antes = [];
  const depois = [];
  return {
    get: () => atual,
    // fn(copia) muda a cópia; devolver false desiste (nada entra no histórico).
    mudar(fn) {
      const copia = structuredClone(atual);
      if (fn(copia) === false) return false;
      antes.push(atual);
      if (antes.length > limite) antes.shift();
      depois.length = 0;
      atual = copia;
      return true;
    },
    desfazer() {
      if (!antes.length) return false;
      depois.push(atual);
      atual = antes.pop();
      return true;
    },
    refazer() {
      if (!depois.length) return false;
      antes.push(atual);
      atual = depois.pop();
      return true;
    },
    trocar(d) {
      atual = d;
      antes.length = 0;
      depois.length = 0;
    },
    podeDesfazer: () => antes.length > 0,
    podeRefazer: () => depois.length > 0,
  };
}

// Grifos e notas na ordem de leitura (página, depois de cima para baixo), para a lista do painel e
// para exportar. Cada nota diz a que grifos aponta.
export function emOrdem(d) {
  const ligados = new Map(); // grifo -> notas
  const alvos = new Map(); // nota -> grifos
  for (const s of d.setas) {
    if (!s.para.grifo) continue;
    if (!ligados.has(s.para.grifo)) ligados.set(s.para.grifo, []);
    ligados.get(s.para.grifo).push(s.de.nota);
    if (!alvos.has(s.de.nota)) alvos.set(s.de.nota, []);
    alvos.get(s.de.nota).push(s.para.grifo);
  }
  const itens = [
    ...d.grifos.map((g) => ({ tipo: 'grifo', id: g.id, pagina: g.pagina, y: Math.min(...g.rects.map((r) => r.y)), x: Math.min(...g.rects.map((r) => r.x)), item: g, notas: ligados.get(g.id) || [] })),
    ...d.notas.map((n) => ({ tipo: 'nota', id: n.id, pagina: n.pagina, y: n.y, x: n.x, item: n, grifos: alvos.get(n.id) || [] })),
  ];
  return itens.sort((a, b) => a.pagina - b.pagina || a.y - b.y || a.x - b.x);
}
