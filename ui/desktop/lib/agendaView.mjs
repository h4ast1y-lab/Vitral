// Contas de data do calendário grande (sem tela; usadas pela agenda, pelo cartão pequeno e pelos testes).
// Datas viajam como texto 'aaaa-mm-dd', no fuso do PC.

export const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export const WEEKDAYS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
export const WEEKDAYS_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const pad = (n) => String(n).padStart(2, '0');
export const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function dateOf(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(iso, n) {
  const d = dateOf(iso);
  d.setDate(d.getDate() + n);
  return isoOf(d);
}

// Mês vizinho: { year, month0 } (month0: 0 = janeiro).
export function shiftMonth(year, month0, delta) {
  const d = new Date(year, month0 + delta, 1);
  return { year: d.getFullYear(), month0: d.getMonth() };
}

// Mesmo dia em outro mês; dia 31 vira o último dia de um mês mais curto.
export function sameDayIn(iso, year, month0) {
  const day = dateOf(iso).getDate();
  return isoOf(new Date(year, month0, Math.min(day, new Date(year, month0 + 1, 0).getDate())));
}

// As 42 casas (6 semanas, domingo primeiro) que mostram um mês, com os dias dos meses vizinhos.
export function monthCells(year, month0) {
  const first = new Date(year, month0, 1);
  const start = new Date(year, month0, 1 - first.getDay());
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    return { iso: isoOf(d), day: d.getDate(), inMonth: d.getMonth() === month0, weekday: d.getDay() };
  });
}

// Primeiro e último dia mostrados na grade do mês.
export function monthSpan(year, month0) {
  const cells = monthCells(year, month0);
  return { from: cells[0].iso, to: cells[41].iso };
}

// "Sexta-feira" e "4 de dezembro de 2026".
export function dayTitle(iso) {
  const d = dateOf(iso);
  return { weekday: WEEKDAYS[d.getDay()], date: `${d.getDate()} de ${MONTHS[d.getMonth()].toLowerCase()} de ${d.getFullYear()}` };
}

// "4 de dez." (para o campo de escrever).
export function shortDate(iso) {
  const d = dateOf(iso);
  return `${d.getDate()} de ${MONTHS[d.getMonth()].slice(0, 3).toLowerCase()}.`;
}

// Hoje, Amanhã, Ontem, ou daqui a / há N dias (até uma semana).
export function relativeDay(iso, todayIso) {
  const diff = Math.round((dateOf(iso) - dateOf(todayIso)) / 86400000);
  if (diff === 0) return 'Hoje';
  if (diff === 1) return 'Amanhã';
  if (diff === -1) return 'Ontem';
  if (diff > 1 && diff <= 7) return `Daqui a ${diff} dias`;
  if (diff < -1 && diff >= -7) return `Há ${-diff} dias`;
  return '';
}

// Hora sugerida para um lembrete novo: a próxima hora cheia hoje; 09:00 em outro dia.
export function suggestedTime(iso, now = new Date()) {
  if (iso !== isoOf(now)) return '09:00';
  return `${pad(Math.min(23, now.getHours() + 1))}:00`;
}

export const REPEAT_LABELS = { nao: 'Não repete', semana: 'Toda semana', mes: 'Todo mês', ano: 'Todo ano' };
export const REPEAT_ORDER = ['nao', 'semana', 'mes', 'ano'];
export const nextRepeat = (r) => REPEAT_ORDER[(REPEAT_ORDER.indexOf(r) + 1) % REPEAT_ORDER.length];

// Cores de destaque do dia (as mesmas chaves que src/agenda.js aceita).
export const MARK_COLORS = {
  vermelho: '#ef5b5b', laranja: '#f59f3a', amarelo: '#eec540', verde: '#3fbf7f', azul: '#4c9df0', roxo: '#9d7cf6', rosa: '#f27ab0',
};
