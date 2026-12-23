// Calendário e saudação (sem tela; usados pelos widgets e pelos testes).

// Linhas de 7 dias, domingo primeiro, com '' nas vagas. month0: 0 = janeiro.
export function monthGrid(year, month0) {
  const offset = new Date(year, month0, 1).getDay();
  const total = new Date(year, month0 + 1, 0).getDate();
  const cells = [...Array(offset).fill(''), ...Array.from({ length: total }, (_, i) => String(i + 1))];
  while (cells.length % 7) cells.push('');
  const rows = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return rows;
}

const two = (n) => String(n).padStart(2, '0');
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export function clockText(date, h24) {
  const h = date.getHours();
  return `${two(h24 ? h : h % 12 || 12)}:${two(date.getMinutes())}`;
}

// "Sexta-feira, 04/12"
export function dateText(date) {
  const weekday = date.toLocaleDateString('pt-BR', { weekday: 'long' });
  return `${capital(weekday)}, ${two(date.getDate())}/${two(date.getMonth() + 1)}`;
}

export const monthName = (date) => capital(date.toLocaleDateString('pt-BR', { month: 'long' }));

export function greeting(hour) {
  if (hour >= 5 && hour < 12) return 'Bom dia';
  if (hour >= 12 && hour < 18) return 'Boa tarde';
  return 'Boa noite';
}
