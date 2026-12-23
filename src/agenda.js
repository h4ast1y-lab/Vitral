// Agenda do calendário grande: tarefas, lembretes e notas de cada dia, e a cor de destaque do dia.
// Fica em agenda.json (gravado por src/store.js, como os outros dados). As repetições (toda semana,
// todo mês, todo ano) são calculadas aqui; a interface só pede os dias que vai mostrar.
const crypto = require('crypto');
const store = require('./store');

const KINDS = ['tarefa', 'lembrete', 'nota'];
const REPEATS = ['nao', 'semana', 'mes', 'ano'];
// Turno de uma tarefa (bloco de tarefas do dia): '' é "qualquer hora".
const TURNOS = ['manha', 'tarde', 'noite'];
// Tarefas não feitas de até tantos dias atrás aparecem em "Ficou para trás" no bloco do dia.
const PENDING_DAYS = 14;
const MARKS = ['vermelho', 'laranja', 'amarelo', 'verde', 'azul', 'roxo', 'rosa'];
const MAX_TEXT = { tarefa: 300, lembrete: 300, nota: 5000 };
// Lembrete que passou com o Vitral fechado (PC desligado, por exemplo) ainda avisa por até 6 horas.
const LATE_WINDOW_MS = 6 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 400;

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const pad = (n) => String(n).padStart(2, '0');
const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const partsOf = (s) => s.split('-').map(Number);
const dateOf = (s) => { const [y, m, d] = partsOf(s); return new Date(y, m - 1, d); };
const daysInMonth = (y, m1) => new Date(y, m1, 0).getDate();

function isDate(s) {
  if (typeof s !== 'string' || !ISO.test(s)) return false;
  const [y, m, d] = partsOf(s);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}
const isTime = (s) => typeof s === 'string' && TIME.test(s);
const turnoOf = (kind, t) => (kind === 'tarefa' && TURNOS.includes(t) ? t : '');

function addDays(s, n) {
  const d = dateOf(s);
  d.setDate(d.getDate() + n);
  return isoOf(d);
}

const emptyState = () => ({ items: [], marks: {} });

// O item acontece neste dia? Dia 31 "todo mês" cai no último dia dos meses curtos; 29/02 "todo ano"
// cai em 28/02 nos anos comuns.
function occursOn(item, day) {
  if (day < item.date) return false;
  if (day === item.date) return true;
  const [, m0, d0] = partsOf(item.date);
  const [y, m, d] = partsOf(day);
  switch (item.repeat) {
    case 'semana': return dateOf(day).getDay() === dateOf(item.date).getDay();
    case 'mes': return d === Math.min(d0, daysInMonth(y, m));
    case 'ano': return m === m0 && d === Math.min(d0, daysInMonth(y, m));
    default: return false;
  }
}

const KIND_ORDER = { lembrete: 0, tarefa: 1, nota: 2 };
// Lembretes pela hora; tarefas por fazer antes das feitas, depois pela hora; notas na ordem em que foram escritas.
function compare(a, b) {
  if (a.kind !== b.kind) return KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
  if (a.kind === 'tarefa' && a.done !== b.done) return a.done ? 1 : -1;
  if (a.kind !== 'nota' && a.time !== b.time) {
    if (!a.time) return 1;
    if (!b.time) return -1;
    return a.time < b.time ? -1 : 1;
  }
  return a.created - b.created;
}

// O que aparece em um dia: cada item já com "feito" daquele dia (tarefas que se repetem
// são marcadas uma vez por dia).
function itemsOn(state, day) {
  return state.items
    .filter((it) => occursOn(it, day))
    .map((it) => ({
      id: it.id, kind: it.kind, text: it.text, time: it.time, repeat: it.repeat,
      date: it.date, created: it.created, done: it.doneOn.includes(day), turno: it.turno || '',
    }))
    .sort(compare);
}

// Dias de from a to (inclusive) que têm algo: { 'aaaa-mm-dd': { items, mark } }.
function range(state, from, to) {
  if (!isDate(from) || !isDate(to) || to < from) return {};
  const out = {};
  let day = from;
  for (let i = 0; i < MAX_RANGE_DAYS && day <= to; i++, day = addDays(day, 1)) {
    const items = itemsOn(state, day);
    const mark = state.marks[day] || null;
    if (items.length || mark) out[day] = { items, mark };
  }
  return out;
}

function cleanText(kind, text) {
  if (typeof text !== 'string') return null;
  const t = kind === 'nota' ? text.replace(/\r\n/g, '\n').trim() : text.replace(/\s+/g, ' ').trim();
  return t ? t.slice(0, MAX_TEXT[kind]) : null;
}

const fail = (error) => ({ ok: false, error });
const findItem = (state, id) => state.items.find((it) => it.id === id);

// Aplica uma mudança vinda da interface. Devolve { ok, id } ou { ok: false, error }.
function apply(state, op, now = Date.now()) {
  if (!op || typeof op !== 'object') return fail('Pedido inválido');
  switch (op.type) {
    case 'add': {
      if (!KINDS.includes(op.kind)) return fail('Tipo inválido');
      if (!isDate(op.date)) return fail('Data inválida');
      const text = cleanText(op.kind, op.text);
      if (!text) return fail('Escreva alguma coisa');
      const time = op.kind === 'nota' ? '' : (op.time ?? '');
      if (time !== '' && !isTime(time)) return fail('Hora inválida');
      if (op.kind === 'lembrete' && !time) return fail('O lembrete precisa de uma hora');
      const repeat = REPEATS.includes(op.repeat) ? op.repeat : 'nao';
      const id = crypto.randomUUID();
      state.items.push({ id, kind: op.kind, date: op.date, text, time, repeat, turno: turnoOf(op.kind, op.turno), doneOn: [], notifiedOn: [], created: now });
      return { ok: true, id };
    }
    case 'edit': {
      const it = findItem(state, op.id);
      if (!it) return fail('Item não encontrado');
      // Confere tudo antes de mudar qualquer coisa: um campo inválido não deixa os outros pela metade.
      const mud = {};
      if (op.text !== undefined) {
        mud.text = cleanText(it.kind, op.text);
        if (!mud.text) return fail('Escreva alguma coisa');
      }
      if (op.time !== undefined && it.kind !== 'nota') {
        mud.time = op.time ?? '';
        if (mud.time !== '' && !isTime(mud.time)) return fail('Hora inválida');
        if (it.kind === 'lembrete' && !mud.time) return fail('O lembrete precisa de uma hora');
      }
      if (op.repeat !== undefined) {
        if (!REPEATS.includes(op.repeat)) return fail('Repetição inválida');
        mud.repeat = op.repeat;
      }
      if (op.turno !== undefined && it.kind === 'tarefa') {
        if (op.turno !== '' && !TURNOS.includes(op.turno)) return fail('Turno inválido');
        mud.turno = op.turno;
      }
      if (mud.time !== undefined && mud.time !== it.time) it.notifiedOn = []; // hora nova: avisa de novo
      Object.assign(it, mud);
      return { ok: true, id: it.id };
    }
    case 'toggle': {
      const it = findItem(state, op.id);
      if (!it || it.kind !== 'tarefa') return fail('Tarefa não encontrada');
      if (!isDate(op.date) || !occursOn(it, op.date)) return fail('Data inválida');
      it.doneOn = it.doneOn.includes(op.date) ? it.doneOn.filter((d) => d !== op.date) : [...it.doneOn, op.date];
      return { ok: true, id: it.id };
    }
    // Leva tarefas que ficaram para trás (sem repetição e não feitas) para outro dia.
    case 'move': {
      if (!isDate(op.date)) return fail('Data inválida');
      const ids = Array.isArray(op.ids) ? op.ids : [op.id];
      const moving = ids.map((id) => findItem(state, id))
        .filter((it) => it && it.kind === 'tarefa' && it.repeat === 'nao' && !it.doneOn.includes(it.date));
      if (!moving.length) return fail('Tarefa não encontrada');
      for (const it of moving) {
        it.date = op.date;
        it.doneOn = [];
      }
      return { ok: true, ids: moving.map((it) => it.id) };
    }
    case 'remove': {
      const before = state.items.length;
      state.items = state.items.filter((it) => it.id !== op.id);
      return state.items.length < before ? { ok: true, id: op.id } : fail('Item não encontrado');
    }
    case 'mark': {
      if (!isDate(op.date)) return fail('Data inválida');
      if (op.color == null) delete state.marks[op.date];
      else if (MARKS.includes(op.color)) state.marks[op.date] = op.color;
      else return fail('Cor inválida');
      return { ok: true };
    }
    default:
      return fail('Pedido inválido');
  }
}

// Tarefas sem repetição de dias anteriores (até PENDING_DAYS atrás) que não foram feitas, das mais
// novas para as mais antigas.
function pending(state, today, days = PENDING_DAYS) {
  if (!isDate(today)) return [];
  const first = addDays(today, -days);
  return state.items
    .filter((it) => it.kind === 'tarefa' && it.repeat === 'nao' && it.date < today && it.date >= first && !it.doneOn.includes(it.date))
    .sort((a, b) => (a.date === b.date ? a.created - b.created : a.date < b.date ? 1 : -1))
    .map((it) => ({ id: it.id, kind: it.kind, text: it.text, time: it.time, date: it.date, turno: it.turno || '', repeat: it.repeat, done: false }));
}

// Lembretes cuja hora chegou e que ainda não avisaram naquele dia.
function dueReminders(state, now = new Date(), windowMs = LATE_WINDOW_MS) {
  const today = isoOf(now);
  const firstDay = isoOf(new Date(now.getTime() - windowMs));
  const out = [];
  for (const it of state.items) {
    if (it.kind !== 'lembrete' || !isTime(it.time)) continue;
    for (let day = firstDay; day <= today; day = addDays(day, 1)) {
      if (!occursOn(it, day) || it.notifiedOn.includes(day)) continue;
      const [h, min] = it.time.split(':').map(Number);
      const at = dateOf(day);
      at.setHours(h, min, 0, 0);
      const late = now - at;
      if (late >= 0 && late <= windowMs) out.push({ id: it.id, day, text: it.text, time: it.time, late: late > 5 * 60 * 1000 });
    }
  }
  return out;
}

function markNotified(state, id, day) {
  const it = findItem(state, id);
  if (!it || it.notifiedOn.includes(day)) return;
  it.notifiedOn = [...it.notifiedOn, day].slice(-20);
}

const validItem = (it) => it && typeof it.id === 'string' && KINDS.includes(it.kind) && isDate(it.date)
  && typeof it.text === 'string' && it.text !== '';

// Confere o conteúdo de agenda.json; null quando não é uma agenda (vazio, cortado, inválido).
function check(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const dates = (a) => (Array.isArray(a) ? a.filter(isDate) : []);
  const items = (Array.isArray(data.items) ? data.items : []).filter(validItem).map((it) => ({
    id: it.id,
    kind: it.kind,
    date: it.date,
    text: it.text,
    time: it.kind !== 'nota' && isTime(it.time) ? it.time : '',
    repeat: REPEATS.includes(it.repeat) ? it.repeat : 'nao',
    turno: turnoOf(it.kind, it.turno),
    doneOn: dates(it.doneOn),
    notifiedOn: dates(it.notifiedOn),
    created: Number.isFinite(it.created) ? it.created : 0,
  }));
  const marks = {};
  for (const [day, color] of Object.entries(data.marks && typeof data.marks === 'object' ? data.marks : {})) {
    if (isDate(day) && MARKS.includes(color)) marks[day] = color;
  }
  return { items, marks };
}

// Se agenda.json estragou (ex.: o PC desligou no meio de uma gravação), usa a cópia de segurança
// (src/store.js): nunca grava uma agenda vazia por cima dos compromissos.
const load = (file) => store.loadJson(file, { check, fallback: emptyState });
const save = (file, state) => store.saveJson(file, state);

// onChange: chamado depois de cada mudança gravada (o calendário pequeno redesenha os pontinhos).
function createAgenda({ file, onChange = () => {} }) {
  const state = load(file);
  // Gravar pode falhar (disco cheio, arquivo preso pelo antivírus): a mudança fica na memória e vai
  // para o disco na próxima gravação. Os lembretes rodam num relógio, onde um erro viraria uma janela de erro.
  const guardar = () => {
    try { save(file, state); } catch (err) { console.error('[vitral] agenda: não deu para gravar:', err.message); }
  };
  return {
    range: (from, to) => range(state, from, to),
    pending: (today) => pending(state, today),
    update(op) {
      const r = apply(state, op);
      if (r.ok) {
        guardar();
        onChange();
      }
      return r;
    },
    due: (now) => dueReminders(state, now),
    notified(id, day) {
      markNotified(state, id, day);
      guardar();
    },
  };
}

module.exports = {
  KINDS, REPEATS, MARKS, TURNOS, pending, isDate, isTime, addDays, occursOn, itemsOn, range, apply, dueReminders, markNotified,
  load, save, emptyState, createAgenda,
};
