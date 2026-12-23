// Linha de um item da rotina escrita no campo: "7:00-9:00 Estudo — capítulo 2", "14h Leitura",
// "6:30 Exercício" ou só "Ler". O detalhe vem depois de " — ", " – " ou " | ".
// Testado em test/rotinaTexto.test.mjs.

// Hora precisa de ":" ou "h" ("7:00", "14h", "6h30"): "3 capítulos" não é hora.
const HORA = String.raw`(\d{1,2})(?:[:h.](\d{2})|h)`;
const LINHA = new RegExp(String.raw`^\s*${HORA}(?:\s*(?:-|–|—|até|às|as|a)\s*${HORA})?\s+(.+)$`, 'i');

const hora = (h, m) => {
  const H = Number(h);
  const M = Number(m || 0);
  return H <= 23 && M <= 59 ? `${String(H).padStart(2, '0')}:${String(M).padStart(2, '0')}` : null;
};

const DETALHE = /\s+(?:—|–|\|)\s+/;
const partes = (t) => {
  const i = t.search(DETALHE);
  if (i < 0) return { texto: t, detalhe: '' };
  return { texto: t.slice(0, i).trim(), detalhe: t.slice(i).replace(DETALHE, '').trim() };
};

export function lerLinha(s) {
  const t = String(s ?? '').trim();
  const m = LINHA.exec(t);
  if (m) {
    const inicio = hora(m[1], m[2]);
    const fim = m[3] ? hora(m[3], m[4]) : '';
    if (inicio && fim !== null) return { inicio, fim, ...partes(m[5].trim()) };
  }
  return { inicio: '', fim: '', ...partes(t) };
}

// O contrário: o item como linha para editar ("07:00-09:00 Estudo — capítulo 2").
export function escreverLinha(it) {
  const h = it.inicio ? `${it.inicio}${it.fim ? `-${it.fim}` : ''} ` : '';
  return `${h}${it.texto}${it.detalhe ? ` — ${it.detalhe}` : ''}`;
}

// "07:00 – 09:00", "06:30" ou "".
export const faixa = (it) => (it.inicio ? (it.fim ? `${it.inicio} – ${it.fim}` : it.inicio) : '');

export const NOMES_LONGOS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
export const INICIAIS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
export const CURTOS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const min = (t) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : null);
const DIA = 24 * 60;

// Item que atravessa a meia-noite ("22:00-06:00 Sono"): o fim é no dia seguinte.
export const atravessa = (it) => !!(it.inicio && it.fim && min(it.fim) < min(it.inicio));

// Onde a parte do dia termina, em minutos (um fim depois da meia-noite conta como 24h + fim).
export const fimEmMinutos = (it) => (it.fim ? min(it.fim) + (atravessa(it) ? DIA : 0) : min(it.inicio));

// O item de agora e o próximo, pelos horários (itens já em ordem). Sem hora de fim, um item vai
// até o começo do seguinte (ou dura uma hora, se for o último, sem passar da meia-noite). agora:
// minutos desde a meia-noite. ontem: os itens do dia anterior, para o que começou ontem e ainda não
// acabou (o sono das 22:00 às 06:00, de madrugada).
// Devolve { atual, inicio, fim (minutos, contados de hoje à meia-noite), proximo }, com null onde não houver.
export function agoraNa(itens, agora, ontem = []) {
  const comHora = itens.filter((it) => it.inicio);
  let atual = null;
  let iniAtual = null;
  let fimAtual = null;
  let proximo = null;
  comHora.forEach((it, i) => {
    const ini = min(it.inicio);
    const seguinte = comHora.slice(i + 1).map((x) => min(x.inicio)).find((m) => m > ini);
    const fim = it.fim ? fimEmMinutos(it) : seguinte ?? Math.min(ini + 60, DIA);
    if (ini <= agora && agora < fim) { atual = it; iniAtual = ini; fimAtual = fim; }
    if (ini > agora && !proximo) proximo = it;
  });
  if (!atual) {
    const deOntem = ontem.find((it) => atravessa(it) && agora < min(it.fim));
    if (deOntem) { atual = deOntem; iniAtual = min(deOntem.inicio) - DIA; fimAtual = min(deOntem.fim); }
  }
  return { atual, inicio: iniAtual, fim: fimAtual, proximo };
}

// "40 min", "1 h", "1 h 15".
export function duracao(m) {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${String(r).padStart(2, '0')}` : `${h} h`;
}
