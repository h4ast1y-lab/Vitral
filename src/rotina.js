// Rotina por dia da semana (o bloco que a 1ª imagem da galeria abre): uma lista para cada dia,
// de domingo (0) a sábado (6), editada à parte. Fica em rotina.json (gravado por src/store.js).
// Cada item tem hora de início e de fim (opcionais), o texto (curto: "Leitura"), um detalhe opcional
// ("capítulo 3") e o turno (para os que não têm hora).
// "Feito" vale para um dia do calendário: amanhã a rotina começa de novo.
// As tarefas da agenda (agenda.json) não ficam aqui e não mudam.
const crypto = require('crypto');
const fs = require('fs');
const store = require('./store');

const DIAS = ['0', '1', '2', '3', '4', '5', '6'];
const NOMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const TURNOS = ['manha', 'tarde', 'noite'];
const MAX_ITENS = 60;
const MAX_TEXTO = 300;
const MAX_OBS = 500;
const MAX_DETALHE = 200;
const DIAS_FEITOS = 60; // os "feitos" mais antigos que isso saem

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const isTime = (s) => typeof s === 'string' && TIME.test(s);
const isoDe = (t) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
// Data de verdade ("2026-13-01" e "2026-02-30" têm o formato, mas não existem: o V8 aceita o 30 de
// fevereiro como 2 de março, então a data tem de voltar igual).
const isData = (s) => {
  if (typeof s !== 'string' || !ISO.test(s)) return false;
  const t = new Date(`${s}T12:00:00`);
  return !Number.isNaN(t.getTime()) && isoDe(t) === s;
};
const isDia = (d) => DIAS.includes(String(d));
const texto = (v, max) => String(v ?? '').replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim();
const novoId = () => crypto.randomUUID();
const minutos = (t) => (isTime(t) ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : null);

// Turno pela hora de início: antes do meio-dia é manhã, antes das 18h é tarde.
function turnoDaHora(t) {
  const m = minutos(t);
  if (m === null) return '';
  return m < 12 * 60 ? 'manha' : m < 18 * 60 ? 'tarde' : 'noite';
}

const atravessaANoite = (inicio, fim) => minutos(inicio) >= 18 * 60 && minutos(fim) < minutos(inicio) && minutos(fim) <= 12 * 60;

function limparItem(it) {
  if (!it || typeof it !== 'object') return null;
  const t = texto(it.texto, MAX_TEXTO);
  if (!t) return null;
  const inicio = isTime(it.inicio) ? it.inicio : '';
  // Fim depois do início; ou, para o que começa à noite (18h em diante), na manhã seguinte (até o
  // meio-dia): "22:00-06:00 Sono" atravessa a meia-noite. Fora isso, um fim antes do início é erro e sai.
  const fim = inicio && isTime(it.fim) && (minutos(it.fim) > minutos(inicio) || atravessaANoite(inicio, it.fim)) ? it.fim : '';
  const turno = inicio ? turnoDaHora(inicio) : TURNOS.includes(it.turno) ? it.turno : '';
  return { id: typeof it.id === 'string' && it.id.length <= 64 ? it.id : novoId(), inicio, fim, texto: t, detalhe: texto(it.detalhe, MAX_DETALHE), turno };
}

// Com hora primeiro, pela hora; depois os sem hora, na ordem em que foram postos.
function ordenar(itens) {
  return itens.map((it, i) => [it, i]).sort(([a, i], [b, j]) => {
    const ma = minutos(a.inicio);
    const mb = minutos(b.inicio);
    if (ma !== null && mb !== null) return ma - mb || i - j;
    if (ma !== null) return -1;
    if (mb !== null) return 1;
    return i - j;
  }).map(([it]) => it);
}

function limparDia(d) {
  const ids = new Set();
  const itens = [];
  for (const it of Array.isArray(d?.itens) ? d.itens : []) {
    const c = limparItem(it);
    if (!c) continue;
    if (ids.has(c.id)) c.id = novoId(); // id repetido (arquivo editado à mão): o item fica, com id próprio
    ids.add(c.id);
    itens.push(c);
    if (itens.length >= MAX_ITENS) break;
  }
  return { itens: ordenar(itens), obs: texto(d?.obs, MAX_OBS) };
}

function limparFeitos(f, hoje) {
  const out = {};
  if (!f || typeof f !== 'object' || Array.isArray(f)) return out;
  const limite = hoje ? new Date(new Date(`${hoje}T12:00:00`).getTime() - DIAS_FEITOS * 86400000) : null;
  for (const [data, ids] of Object.entries(f)) {
    if (!isData(data) || !Array.isArray(ids)) continue;
    if (limite && new Date(`${data}T12:00:00`) < limite) continue;
    const lista = [...new Set(ids.filter((x) => typeof x === 'string'))];
    if (lista.length) out[data] = lista;
  }
  return out;
}

function limpar(raw, hoje) {
  const dias = {};
  for (const d of DIAS) dias[d] = limparDia(raw?.dias?.[d]);
  return { v: 2, nome: texto(raw?.nome, 60) || 'Rotina', dias, feitos: limparFeitos(raw?.feitos, hoje) };
}

// A rotina de quem ainda não tem rotina.json: os sete dias vazios, para preencher no bloco.
// A rotina de cada pessoa fica só nos dados dela (rotina.json), nunca aqui no código.
function rotinaVazia() {
  return limpar({ nome: 'Rotina' });
}

const diaDaSemana = (iso) => String(new Date(`${iso}T12:00:00`).getDay());

// Uma mudança pedida pelo bloco. Devolve { rotina } ou { erro } (e a rotina sem mudar).
//   add {dia, texto, detalhe?, inicio?, fim?, turno?} · edit {dia, id, texto?, detalhe?, inicio?, fim?, turno?}
//   remove {dia, id} · toggle {data, id} · obs {dia, texto} · copiar {de, para: [dias]}
function editar(rotina, op = {}) {
  if (!op || typeof op !== 'object') op = {};
  const falha = (erro) => ({ rotina, erro });
  const comDia = (d, dia) => ({ ...rotina, dias: { ...rotina.dias, [d]: limparDia(dia) } });
  const d = String(op.dia ?? '');
  switch (op.type) {
    case 'add': {
      if (!isDia(d)) return falha('Dia inválido.');
      if (rotina.dias[d].itens.length >= MAX_ITENS) return falha('Itens demais neste dia.');
      const it = limparItem({ ...op, id: novoId() });
      if (!it) return falha('Escreva o que fazer.');
      return { rotina: comDia(d, { ...rotina.dias[d], itens: [...rotina.dias[d].itens, it] }), id: it.id };
    }
    case 'edit': {
      if (!isDia(d)) return falha('Dia inválido.');
      const antes = rotina.dias[d].itens.find((x) => x.id === op.id);
      if (!antes) return falha('Item não encontrado.');
      const campos = Object.fromEntries(['texto', 'detalhe', 'inicio', 'fim', 'turno'].filter((k) => op[k] !== undefined).map((k) => [k, op[k]]));
      const novo = limparItem({ ...antes, ...campos });
      if (!novo) return falha('O texto não pode ficar vazio.');
      return { rotina: comDia(d, { ...rotina.dias[d], itens: rotina.dias[d].itens.map((x) => (x === antes ? novo : x)) }), id: novo.id };
    }
    case 'remove':
      if (!isDia(d)) return falha('Dia inválido.');
      return { rotina: comDia(d, { ...rotina.dias[d], itens: rotina.dias[d].itens.filter((x) => x.id !== op.id) }) };
    case 'obs':
      if (!isDia(d)) return falha('Dia inválido.');
      return { rotina: comDia(d, { ...rotina.dias[d], obs: op.texto }) };
    case 'toggle': {
      if (!isData(op.data)) return falha('Data inválida.');
      const dia = rotina.dias[diaDaSemana(op.data)];
      if (!dia.itens.some((x) => x.id === op.id)) return falha('Item não encontrado.');
      const feitos = rotina.feitos[op.data] || [];
      const lista = feitos.includes(op.id) ? feitos.filter((x) => x !== op.id) : [...feitos, op.id];
      const todos = { ...rotina.feitos, [op.data]: lista };
      if (!lista.length) delete todos[op.data];
      return { rotina: { ...rotina, feitos: todos } };
    }
    case 'copiar': {
      const de = String(op.de ?? '');
      if (!isDia(de)) return falha('Dia inválido.');
      const para = [...new Set((Array.isArray(op.para) ? op.para : []).map(String).filter((x) => isDia(x) && x !== de))];
      if (!para.length) return falha('Escolha para quais dias copiar.');
      const dias = { ...rotina.dias };
      // Cópias com ids novos: cada dia continua editável à parte.
      for (const p of para) dias[p] = limparDia({ itens: rotina.dias[de].itens.map((it) => ({ ...it, id: novoId() })), obs: rotina.dias[de].obs });
      return { rotina: { ...rotina, dias } };
    }
    default:
      return falha('Pedido desconhecido.');
  }
}

// A rotina de um dia do calendário: os itens do dia da semana, com "feito" daquela data.
function doDia(rotina, iso) {
  const d = diaDaSemana(iso);
  const feitos = new Set(rotina.feitos[iso] || []);
  return { dia: d, nome: NOMES[d], obs: rotina.dias[d].obs, itens: rotina.dias[d].itens.map((it) => ({ ...it, feito: feitos.has(it.id) })) };
}

// rotina.json sem existir: começa com a semana vazia.
// Um rotina.json que existe mas não abriu (nem a cópia de segurança) não é sobrescrito ao abrir: a
// semana vazia fica só na memória até a primeira mudança (o arquivo estragado já ficou guardado ao
// lado por src/store.js).
// O arquivo é a fonte: antes de mostrar ou de mudar, confere se o rotina.json mudou no disco desde a
// última leitura ou gravação (por outro programa, por uma cópia restaurada à mão) e, se mudou, lê de
// novo. Assim um Vitral aberto há horas não mostra uma rotina velha nem grava ela por cima da nova.
function createRotina({ file, hoje = () => new Date() }) {
  const isoHoje = () => isoDe(hoje());
  const objeto = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : null);
  const marca = () => { try { const s = fs.statSync(file); return `${s.mtimeMs}:${s.size}`; } catch { return ''; } };
  let rotina = null;
  let lida = ''; // a marca (hora e tamanho) do rotina.json quando foi lido ou gravado por último
  const carregar = () => {
    if (rotina) {
      const agora = marca();
      if (!agora || agora === lida) return rotina;
      // Mudou por fora: vale o que está no disco. Um arquivo que não abre não troca a rotina da memória.
      const raw = store.readJson(file, objeto);
      if (raw) rotina = limpar(raw, isoHoje());
      else { try { fs.copyFileSync(file, `${file}.estragado-${Date.now()}`); } catch {} }
      lida = agora;
      return rotina;
    }
    const raw = store.loadJson(file, { check: objeto });
    rotina = raw ? limpar(raw, isoHoje()) : rotinaVazia();
    lida = marca();
    const existia = [file, `${file}.bak`, `${file}.tmp`].some((f) => fs.existsSync(f));
    if (!existia) salvar();
    return rotina;
  };
  // Gravar pode falhar (disco cheio, arquivo preso): a mudança fica na memória e vai para o disco na
  // próxima gravação, como na agenda.
  const salvar = () => {
    try { store.saveJson(file, rotina); } catch (err) { console.error('[vitral] rotina: não deu para gravar:', err.message); }
    lida = marca();
  };
  return {
    // Tudo: os sete dias (o bloco mostra um de cada vez) e os feitos da data pedida.
    get: (iso) => {
      const r = carregar();
      const data = isData(iso) ? iso : isoHoje();
      return { nome: r.nome, dias: r.dias, nomes: NOMES, hoje: doDia(r, data), data };
    },
    update: (op) => {
      const r = editar(carregar(), op);
      if (r.erro) return { ok: false, error: r.erro };
      rotina = r.rotina;
      salvar();
      return { ok: true, id: r.id || null };
    },
  };
}

module.exports = { DIAS, NOMES, limpar, editar, doDia, rotinaVazia, turnoDaHora, createRotina };
