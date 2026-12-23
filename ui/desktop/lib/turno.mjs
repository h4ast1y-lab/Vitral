// Turno de uma tarefa no bloco do dia. Tarefa criada na agenda grande, sem turno: pela hora, se tiver.
export function turnoOf(item) {
  if (item.turno) return item.turno;
  if (!item.time) return '';
  const h = Number(item.time.slice(0, 2));
  return h < 12 ? 'manha' : h < 18 ? 'tarde' : 'noite';
}
