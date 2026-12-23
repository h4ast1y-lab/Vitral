// Regras dos dados do leitor (testadas em test/leitorDados.test.js): quais arquivos ele abre, os PDFs
// da Estante e as coleções. Só a organização fica aqui: os PDFs nunca são movidos nem copiados.
const path = require('path');

const MAX_RECENTES = 40; // PDFs soltos (fora de qualquer coleção) que a Estante guarda
const MAX_LIVROS = 3000; // todos, com os das coleções
const MAX_COLECOES = 200;
const MAX_NOME_COLECAO = 60;
const MAX_PDF_BYTES = 1024 * 1024 * 1024;

// Impressão digital do pdf.js (32 letras hexadecimais): o nome do arquivo de anotações do PDF. Assim
// as notas acompanham o PDF mesmo se ele mudar de pasta ou de nome.
const isFingerprint = (fp) => typeof fp === 'string' && /^[0-9a-f]{16,64}$/i.test(fp);
// Livro físico (sem PDF): ele também tem capa e entra em coleções. Ver leituras.js.
const isFisicoId = (id) => typeof id === 'string' && /^fis-[0-9a-z]{6,24}$/.test(id);
const isChave = (k) => isFingerprint(k) || isFisicoId(k);
const isPdfPath = (f) => typeof f === 'string' && f.length < 4096 && path.isAbsolute(f) && /\.pdf$/i.test(f) && !f.includes('\0');
const isColecaoId = (id) => typeof id === 'string' && /^c[0-9a-z]{6,24}$/.test(id);

const num = (v, min, max, d = 0) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Number(v))) : d);
const capaOk = (c) => typeof c === 'string' && c.length < 200000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(c);

// ---------- livros da Estante ----------
// A capa não fica aqui (vai para capas.json, gravado só quando muda): o leitor.json é regravado a
// cada pausa na leitura e precisa ser pequeno mesmo com centenas de PDFs.
function cleanRecent(r) {
  if (!r || typeof r !== 'object' || !isFingerprint(r.fp) || !isPdfPath(r.arquivo)) return null;
  return {
    fp: r.fp.toLowerCase(),
    arquivo: r.arquivo,
    nome: String(r.nome || path.basename(r.arquivo, path.extname(r.arquivo))).slice(0, 300),
    paginas: Math.round(num(r.paginas, 0, 1e6)),
    pagina: Math.round(num(r.pagina, 0, 1e6)),
    progresso: num(r.progresso, 0, 1),
    aberto: num(r.aberto, 0, 1e14), // 0: posto na Estante sem nunca ter sido aberto
    adicionado: num(r.adicionado, 0, 1e14),
  };
}
const recencia = (r) => Math.max(r.aberto, r.adicionado);

// Sem repetidos, o mais recente primeiro. Os soltos param em MAX_RECENTES; os que estão em alguma
// coleção (manter) ficam sempre.
function cleanRecents(list, manter = new Set()) {
  const todos = [];
  const vistos = new Set();
  for (const r of Array.isArray(list) ? list : []) {
    const c = cleanRecent(r);
    if (!c || vistos.has(c.fp)) continue;
    vistos.add(c.fp);
    todos.push(c);
  }
  todos.sort((a, b) => recencia(b) - recencia(a));
  const out = [];
  let soltos = 0;
  for (const r of todos) {
    if (!manter.has(r.fp)) {
      if (soltos >= MAX_RECENTES) continue;
      soltos++;
    }
    out.push(r);
    if (out.length >= MAX_LIVROS) break;
  }
  return out;
}

const semVazios = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null));

// Abriu ou leu mais um pouco: põe (ou atualiza) o PDF no topo. Campos que não vieram continuam os
// de antes.
function upsertRecent(list, r, manter = new Set()) {
  const antes = list.find((x) => x.fp === String(r.fp).toLowerCase()) || {};
  const novo = cleanRecent({ ...antes, ...semVazios(r), aberto: r.aberto ?? Date.now() });
  if (!novo) return list;
  return cleanRecents([novo, ...list.filter((x) => x.fp !== novo.fp)], manter);
}

// Posto na Estante (ou numa coleção) sem abrir: não mexe em "aberto" nem na página onde parou; só
// atualiza onde o arquivo está agora.
function addBook(list, r, manter = new Set(), agora = Date.now()) {
  const fp = String(r.fp || '').toLowerCase();
  const antes = list.find((x) => x.fp === fp);
  const novo = antes
    ? cleanRecent({ ...antes, arquivo: r.arquivo, paginas: antes.paginas || r.paginas })
    : cleanRecent({ ...r, fp, aberto: 0, adicionado: agora, pagina: 0, progresso: 0 });
  if (!novo) return list;
  return cleanRecents([novo, ...list.filter((x) => x.fp !== fp)], manter);
}

function cleanCapas(obj, fps = null) {
  const out = {};
  if (!obj || typeof obj !== 'object') return out;
  for (const [fp, capa] of Object.entries(obj)) {
    const k = String(fp).toLowerCase();
    if (isChave(k) && capaOk(capa) && (!fps || fps.has(k))) out[k] = capa;
  }
  return out;
}

// ---------- coleções ----------
const nomeColecao = (n) => String(n ?? '').replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_NOME_COLECAO).trim();
// "Estudos" e "estudos " são a mesma coleção.
const chaveNome = (n) => nomeColecao(n).toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[̀-ͯ]/g, '');
const fpsDe = (lista) => [...new Set((Array.isArray(lista) ? lista : []).filter(isChave).map((f) => f.toLowerCase()))];

function cleanColecoes(list) {
  const out = [];
  const ids = new Set();
  const nomes = new Set();
  for (const c of Array.isArray(list) ? list : []) {
    if (!c || typeof c !== 'object' || !isColecaoId(c.id) || ids.has(c.id)) continue;
    const nome = nomeColecao(c.nome);
    if (!nome || nomes.has(chaveNome(nome))) continue;
    ids.add(c.id);
    nomes.add(chaveNome(nome));
    out.push({ id: c.id, nome, livros: fpsDe(c.livros).slice(0, MAX_LIVROS), criada: num(c.criada, 0, 1e14) });
    if (out.length >= MAX_COLECOES) break;
  }
  return out;
}

const fpsEmColecoes = (colecoes) => new Set(colecoes.flatMap((c) => c.livros));
const novoIdColecao = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// Uma mudança pedida pela Estante. Devolve { colecoes, id } ou { erro } (e as coleções sem mudar).
//   criar {nome, livros?} · renomear {id, nome} · apagar {id} · por {id, fps, dentro} · tirarDeTodas {fps}
function editarColecoes(colecoes, op = {}, { agora = Date.now(), novoId = novoIdColecao } = {}) {
  const falha = (erro) => ({ colecoes, erro });
  const acha = (id) => colecoes.find((c) => c.id === id);
  const nomeLivre = (nome, id = null) => !colecoes.some((c) => c.id !== id && chaveNome(c.nome) === chaveNome(nome));
  switch (op.op) {
    case 'criar': {
      const nome = nomeColecao(op.nome);
      if (!nome) return falha('Dê um nome à coleção.');
      if (!nomeLivre(nome)) return falha(`Já existe uma coleção chamada "${nome}".`);
      if (colecoes.length >= MAX_COLECOES) return falha('Coleções demais.');
      const id = novoId();
      return { colecoes: [...colecoes, { id, nome, livros: fpsDe(op.livros), criada: agora }], id };
    }
    case 'renomear': {
      const c = acha(op.id);
      const nome = nomeColecao(op.nome);
      if (!c) return falha('Coleção não encontrada.');
      if (!nome) return falha('Dê um nome à coleção.');
      if (!nomeLivre(nome, c.id)) return falha(`Já existe uma coleção chamada "${nome}".`);
      return { colecoes: colecoes.map((x) => (x === c ? { ...x, nome } : x)), id: c.id };
    }
    case 'apagar':
      if (!acha(op.id)) return falha('Coleção não encontrada.');
      return { colecoes: colecoes.filter((c) => c.id !== op.id), id: op.id };
    case 'por': {
      const c = acha(op.id);
      if (!c) return falha('Coleção não encontrada.');
      const fps = fpsDe(op.fps);
      const livros = op.dentro === false ? c.livros.filter((f) => !fps.includes(f)) : [...c.livros, ...fps.filter((f) => !c.livros.includes(f))];
      return { colecoes: colecoes.map((x) => (x === c ? { ...x, livros: livros.slice(0, MAX_LIVROS) } : x)), id: c.id };
    }
    case 'tirarDeTodas': {
      const fps = new Set(fpsDe(op.fps));
      return { colecoes: colecoes.map((c) => (c.livros.some((f) => fps.has(f)) ? { ...c, livros: c.livros.filter((f) => !fps.has(f)) } : c)) };
    }
    default:
      return falha('Pedido desconhecido.');
  }
}

module.exports = {
  MAX_RECENTES, MAX_LIVROS, MAX_COLECOES, MAX_PDF_BYTES, isFingerprint, isFisicoId, isChave, isPdfPath, isColecaoId, capaOk,
  cleanRecents, upsertRecent, addBook, cleanCapas, cleanColecoes, fpsEmColecoes, editarColecoes, nomeColecao,
};
