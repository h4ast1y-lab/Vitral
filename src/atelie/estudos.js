// O Ateliê como caderno de estudos: o que ele lê da Estante do Leitor de PDF.
// Sem Electron, para poder testar: os livros (PDFs e físicos) e os grifos e notas de um PDF, já limpos
// e na ordem em que aparecem no livro (página, depois altura na página).
const txt = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const idOk = (v) => typeof v === 'string' && /^[\w-]{1,64}$/.test(v);
const STATUS = ['quero', 'lendo', 'concluido', 'pausado', 'abandonado'];

// Livros da Estante -> [{ fp, titulo, autor, tipo: 'pdf'|'fisico', status }], os que estão sendo lidos primeiro.
function livrosDaEstante({ recentes = [], fisicos = [], fichas = {} } = {}, statusDoPdf = () => '') {
  const out = [];
  for (const r of Array.isArray(recentes) ? recentes : []) {
    if (!r || !idOk(r.fp)) continue;
    const f = fichas[r.fp] || {};
    out.push({ fp: r.fp, titulo: txt(r.nome, 300) || 'PDF', autor: txt(f.autor, 200), tipo: 'pdf', status: statusDoPdf(r, f) || '' });
  }
  for (const f of Array.isArray(fisicos) ? fisicos : []) {
    if (!f || !idOk(f.id) || !txt(f.titulo, 300)) continue;
    out.push({ fp: f.id, titulo: txt(f.titulo, 300), autor: txt(f.autor, 200), tipo: 'fisico', status: STATUS.includes(f.status) ? f.status : '' });
  }
  const peso = (l) => (l.status === 'lendo' ? 0 : l.status === 'quero' ? 1 : 2);
  return out.sort((a, b) => peso(a) - peso(b) || a.titulo.localeCompare(b.titulo, 'pt-BR', { sensitivity: 'base' }));
}

// Arquivo de anotações do Leitor -> { grifos: [{ id, pagina, texto }], notas: [{ id, pagina, texto }] }.
// "pagina" começa em 1 (no arquivo do Leitor começa em 0).
function resumoDasAnotacoes(d) {
  const out = { grifos: [], notas: [] };
  if (!d || typeof d !== 'object') return out;
  const ordem = (a, b) => a.pagina - b.pagina || a.y - b.y;
  for (const g of Array.isArray(d.grifos) ? d.grifos : []) {
    const texto = txt(g?.texto, 4000);
    if (!idOk(g?.id) || !texto || !Number.isInteger(g.pagina) || g.pagina < 0) continue;
    const y = Array.isArray(g.rects) && g.rects[0] ? num(g.rects[0].y) : 0;
    out.grifos.push({ id: g.id, pagina: g.pagina + 1, texto, y });
  }
  for (const n of Array.isArray(d.notas) ? d.notas : []) {
    const texto = typeof n?.texto === 'string' ? n.texto.trim().slice(0, 8000) : '';
    if (!idOk(n?.id) || !texto || !Number.isInteger(n.pagina) || n.pagina < 0) continue;
    out.notas.push({ id: n.id, pagina: n.pagina + 1, texto, y: num(n.y) });
  }
  out.grifos.sort(ordem);
  out.notas.sort(ordem);
  for (const l of [out.grifos, out.notas]) for (const x of l) delete x.y;
  return out;
}

module.exports = { livrosDaEstante, resumoDasAnotacoes };
