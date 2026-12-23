// Como o tempo de leitura aparece na tela (testado em test/leitor.test.mjs).

export const STATUS = [
  ['lendo', 'Lendo'],
  ['quero', 'Quero ler'],
  ['concluido', 'Concluídos'],
  ['pausado', 'Pausados'],
  ['abandonado', 'Abandonados'],
];
// Para um livro só ("Status: pausado").
export const STATUS_UM = { lendo: 'Lendo', quero: 'Quero ler', concluido: 'Concluído', pausado: 'Pausado', abandonado: 'Abandonado' };

// Tempo lido: "menos de 1 min", "45 min", "2 h", "2 h 05", "31 h 10".
export function duracao(seg) {
  const m = Math.floor((Number(seg) || 0) / 60);
  if (m < 1) return seg > 0 ? 'menos de 1 min' : '0 min';
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${String(r).padStart(2, '0')}` : `${h} h`;
}

// Cronômetro: "4:07", "12:30", "1:02:05".
export function relogio(seg) {
  const s = Math.max(0, Math.floor(Number(seg) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

// "hoje", "ontem", "seg., 7 dez." (data local "AAAA-MM-DD" ou ms).
export function diaCurto(d, hoje = new Date()) {
  const data = typeof d === 'string' ? new Date(`${d}T12:00:00`) : new Date(d);
  const base = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate(), 12);
  const dias = Math.round((base - new Date(data.getFullYear(), data.getMonth(), data.getDate(), 12)) / 86400000);
  if (dias === 0) return 'hoje';
  if (dias === 1) return 'ontem';
  return data.toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short', ...(data.getFullYear() !== hoje.getFullYear() ? { year: 'numeric' } : {}) });
}

export function hojeIso(agora = new Date()) {
  return `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`;
}
