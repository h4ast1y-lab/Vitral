// Regras do que o leitor guarda além dos PDFs (testadas em test/leituras.test.js): livros físicos,
// a ficha de cada PDF (status, autor, notas), as sessões de leitura com o cronômetro e a meta do dia.
// Os livros são chamados por uma "chave": a impressão digital do PDF ou o id do livro físico.

const STATUS = ['lendo', 'quero', 'concluido', 'pausado', 'abandonado'];
const MAX_FISICOS = 3000;
const MAX_SESSOES = 50000;
const MAX_SESSAO_SEG = 12 * 3600; // uma sessão esquecida aberta não vira um dia inteiro de leitura
const DIA = 86400000;

const isFisicoId = (id) => typeof id === 'string' && /^fis-[0-9a-z]{6,24}$/.test(id);
const isFingerprintKey = (k) => typeof k === 'string' && /^[0-9a-f]{16,64}$/i.test(k);
const isChave = (k) => isFingerprintKey(k) || isFisicoId(k);
const isSessaoId = (id) => typeof id === 'string' && /^s[0-9a-z]{6,24}$/.test(id);
const chave = (k) => (isFisicoId(k) ? k : isFingerprintKey(k) ? k.toLowerCase() : null);

const num = (v, min, max, d = 0) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Number(v))) : d);
const inteiro = (v, min, max, d = 0) => Math.round(num(v, min, max, d));
const texto = (v, max) => String(v ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '').slice(0, max);
const linha = (v, max) => texto(v, max * 2).replace(/\s+/g, ' ').trim().slice(0, max).trim();
const statusOk = (s) => (STATUS.includes(s) ? s : '');
const idNovo = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

// Data local "AAAA-MM-DD" (o dia em que a pessoa leu, no relógio dela).
function diaDe(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
// Data que existe: "2026-02-30" tem o formato, mas o V8 a leria como 2 de março (a data tem de voltar igual).
const isDia = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && diaDe(new Date(`${s}T12:00:00`).getTime()) === s;

// ---------- livros físicos ----------
// pagina: a página em que a pessoa está (0 = não começou). paginas: o total (0 = não sabe).
function cleanFisico(f) {
  if (!f || typeof f !== 'object' || !isFisicoId(f.id)) return null;
  const titulo = linha(f.titulo, 300);
  if (!titulo) return null;
  const paginas = inteiro(f.paginas, 0, 1e5);
  return {
    id: f.id,
    titulo,
    autor: linha(f.autor, 200),
    paginas,
    pagina: inteiro(f.pagina, 0, paginas || 1e5),
    status: statusOk(f.status) || 'quero',
    notas: texto(f.notas, 20000),
    adicionado: num(f.adicionado, 0, 1e14),
    lido: num(f.lido, 0, 1e14), // última vez que leu (sessão) ou mudou a página
  };
}

function cleanFisicos(list) {
  const out = [];
  const ids = new Set();
  for (const f of Array.isArray(list) ? list : []) {
    const c = cleanFisico(f);
    if (!c || ids.has(c.id)) continue;
    ids.add(c.id);
    out.push(c);
    if (out.length >= MAX_FISICOS) break;
  }
  return out;
}

// Página nova: sair de "quero ler" ao começar e ir para "concluídos" ao chegar na última.
function andar(livro, pagina, agora) {
  const total = livro.paginas || 0;
  const p = inteiro(pagina, 0, total || 1e5, livro.pagina);
  let { status } = livro;
  if (p > 0 && status === 'quero') status = 'lendo';
  if (total && p >= total && status !== 'concluido') status = 'concluido';
  return { ...livro, pagina: p, status, lido: p !== livro.pagina ? agora : livro.lido };
}

// criar {titulo, autor, paginas, pagina, status, notas} · mudar {id, ...campos} · apagar {id}
// Devolve { fisicos, id } ou { fisicos, erro } (sem mudar nada).
function editarFisicos(fisicos, op = {}, { agora = Date.now(), novoId = () => idNovo('fis-') } = {}) {
  const falha = (erro) => ({ fisicos, erro });
  switch (op.op) {
    case 'criar': {
      if (fisicos.length >= MAX_FISICOS) return falha('Livros demais.');
      const id = novoId();
      const novo = cleanFisico({ ...op, id, adicionado: agora, lido: 0 });
      if (!novo) return falha('Dê um título ao livro.');
      const pronto = novo.pagina ? andar({ ...novo, pagina: 0 }, novo.pagina, agora) : novo;
      return { fisicos: [pronto, ...fisicos], id };
    }
    case 'mudar': {
      const antes = fisicos.find((f) => f.id === op.id);
      if (!antes) return falha('Livro não encontrado.');
      const campos = Object.fromEntries(['titulo', 'autor', 'paginas', 'status', 'notas'].filter((k) => op[k] !== undefined).map((k) => [k, op[k]]));
      let novo = cleanFisico({ ...antes, ...campos });
      if (!novo) return falha('Dê um título ao livro.');
      if (op.pagina !== undefined) {
        // Status escolhido à mão vale mais que o automático.
        const andou = andar(novo, op.pagina, agora);
        novo = campos.status ? { ...andou, status: novo.status } : andou;
      }
      return { fisicos: fisicos.map((f) => (f === antes ? novo : f)), id: novo.id };
    }
    case 'apagar':
      if (!fisicos.some((f) => f.id === op.id)) return falha('Livro não encontrado.');
      return { fisicos: fisicos.filter((f) => f.id !== op.id), id: op.id };
    default:
      return falha('Pedido desconhecido.');
  }
}

// ---------- fichas dos PDFs ----------
// O que a pessoa diz de um PDF além do arquivo: status (vazio = automático), autor e notas.
function cleanFicha(f) {
  if (!f || typeof f !== 'object') return null;
  const c = { status: statusOk(f.status), autor: linha(f.autor, 200), notas: texto(f.notas, 20000) };
  return c.status || c.autor || c.notas ? c : null;
}
function cleanFichas(obj, chaves = null) {
  const out = {};
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out;
  for (const [k, v] of Object.entries(obj)) {
    const fp = isFingerprintKey(k) ? k.toLowerCase() : null;
    const c = fp && (!chaves || chaves.has(fp)) ? cleanFicha(v) : null;
    if (c) out[fp] = c;
  }
  return out;
}
// Sem status escolhido: aberto alguma vez = lendo; lido até o fim = concluído; nunca aberto = quero ler.
function statusDoPdf(r, ficha) {
  if (ficha?.status) return ficha.status;
  if (r.progresso >= 1 && r.paginas > 1) return 'concluido';
  return r.aberto ? 'lendo' : 'quero';
}

// ---------- sessões ----------
function cleanSessao(s) {
  if (!s || typeof s !== 'object' || !isSessaoId(s.id)) return null;
  const livro = chave(s.livro);
  const inicio = num(s.inicio, 0, 1e14);
  const seg = inteiro(s.seg, 0, MAX_SESSAO_SEG);
  if (!livro || !inicio || seg < 1) return null;
  const out = { id: s.id, livro, inicio, seg };
  const de = inteiro(s.de, 0, 1e6);
  const ate = inteiro(s.ate, 0, 1e6);
  if (de) out.de = de;
  if (ate) out.ate = ate;
  if (s.manual) out.manual = true;
  return out;
}
// Mais antiga primeiro; acima do limite saem as mais antigas.
function cleanSessoes(list) {
  const out = [];
  const ids = new Set();
  for (const s of Array.isArray(list) ? list : []) {
    const c = cleanSessao(s);
    if (!c || ids.has(c.id)) continue;
    ids.add(c.id);
    out.push(c);
  }
  out.sort((a, b) => a.inicio - b.inicio);
  return out.length > MAX_SESSOES ? out.slice(out.length - MAX_SESSOES) : out;
}

// Cronômetro rodando: { livro, inicio, acumulado (s, das partes antes da pausa), desde (ms|0 se pausado), de }.
function cleanCronometro(c, agora = Date.now()) {
  if (!c || typeof c !== 'object') return null;
  const livro = chave(c.livro);
  const inicio = num(c.inicio, 0, agora);
  if (!livro || !inicio) return null;
  return {
    livro,
    inicio,
    acumulado: num(c.acumulado, 0, MAX_SESSAO_SEG * 4),
    desde: c.desde ? num(c.desde, inicio, agora, 0) : 0,
    de: inteiro(c.de, 0, 1e6),
  };
}
const iniciar = (livro, agora, de = 0) => cleanCronometro({ livro, inicio: agora, acumulado: 0, desde: agora, de }, agora);
const decorrido = (c, agora = Date.now()) => (c ? c.acumulado + (c.desde ? Math.max(0, agora - c.desde) / 1000 : 0) : 0);
const pausar = (c, agora) => (c && c.desde ? { ...c, acumulado: decorrido(c, agora), desde: 0 } : c);
const retomar = (c, agora) => (c && !c.desde ? { ...c, desde: agora } : c);
// Para o cronômetro e devolve a sessão (ou null, se durou menos de um minuto e não foi corrigida).
// seg: os segundos corrigidos pela pessoa; ate: a página em que parou.
function encerrar(c, agora, { seg, ate } = {}, novoId = () => idNovo('s')) {
  if (!c) return null;
  const total = seg !== undefined && seg !== null ? num(seg, 0, MAX_SESSAO_SEG) : decorrido(c, agora);
  if (total < 60 && (seg === undefined || seg === null)) return null;
  return cleanSessao({ id: novoId(), livro: c.livro, inicio: c.inicio, seg: Math.min(total, MAX_SESSAO_SEG), de: c.de, ate });
}
// Livro que sai da Estante (esquecido ou físico apagado) com o cronômetro rodando nele: o tempo lido até
// aqui vira uma sessão e o cronômetro para. Cronômetro de outro livro continua como está.
function pararSeFor(c, livro, agora, ate, novoId) {
  if (!c || c.livro !== livro) return { cronometro: c || null, sessao: null };
  return { cronometro: null, sessao: encerrar(c, agora, { ate }, novoId) };
}
// Leitura registrada à mão (sem cronômetro): no dia escolhido, ao meio-dia.
function sessaoManual({ livro, dia, minutos, de, ate } = {}, novoId = () => idNovo('s')) {
  if (!isDia(dia)) return null;
  return cleanSessao({ id: novoId(), livro, inicio: new Date(`${dia}T12:00:00`).getTime(), seg: num(minutos, 0, MAX_SESSAO_SEG / 60) * 60, de, ate, manual: true });
}

// ---------- totais ----------
// Tempo por livro e por dia, hoje, nos últimos 7 dias, no total, e a sequência de dias seguidos com
// leitura (contando de hoje, ou de ontem se hoje ainda não leu). dias: os últimos N dias, para o gráfico.
function totais(sessoes, agora = Date.now(), { dias = 14 } = {}) {
  const porLivro = {};
  const porDia = {};
  let total = 0;
  for (const s of sessoes) {
    porLivro[s.livro] = (porLivro[s.livro] || 0) + s.seg;
    const d = diaDe(s.inicio);
    porDia[d] = (porDia[d] || 0) + s.seg;
    total += s.seg;
  }
  const hoje = diaDe(agora);
  // Dias de calendário para trás (ao meio-dia, para não tropeçar no horário de verão).
  const meioDia = new Date(`${hoje}T12:00:00`).getTime();
  const diaAtras = (n) => diaDe(meioDia - n * DIA);
  let semana = 0;
  for (let n = 0; n < 7; n++) semana += porDia[diaAtras(n)] || 0;
  let sequencia = 0;
  for (let n = porDia[hoje] ? 0 : 1; porDia[diaAtras(n)]; n++) sequencia++;
  const ultimos = Array.from({ length: dias }, (_, k) => {
    const d = diaAtras(dias - 1 - k);
    return { dia: d, seg: porDia[d] || 0 };
  });
  return { porLivro, porDia, hoje: porDia[hoje] || 0, semana, total, sequencia, ultimos };
}

const cleanMeta = (m) => ({ minutosDia: inteiro(m?.minutosDia, 0, 24 * 60) });

module.exports = {
  STATUS, MAX_SESSAO_SEG, isFisicoId, isChave, isSessaoId, chave, diaDe, isDia,
  cleanFisico, cleanFisicos, editarFisicos, cleanFicha, cleanFichas, statusDoPdf,
  cleanSessao, cleanSessoes, cleanCronometro, iniciar, decorrido, pausar, retomar, encerrar, pararSeFor, sessaoManual, totais, cleanMeta,
};
