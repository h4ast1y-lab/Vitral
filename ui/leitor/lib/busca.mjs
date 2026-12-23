// Busca no texto do PDF sem ligar para acentos, maiúsculas, ligaduras (ﬁ), aspas curvas nem
// palavras quebradas no fim da linha ("pala-\nvra" acha "palavra").
//
// O texto de cada página vem do pdf.js em pedaços (items, os mesmos do TextLayer, na mesma ordem).
// indexar() junta os pedaços num texto "dobrado" e guarda, para cada letra dele, de que pedaço e de
// que posição no pedaço ela veio: assim um achado vira um trecho exato na camada de texto da página.

const ASPAS = { '‘': "'", '’': "'", '‚': "'", '‛': "'", '“': '"', '”': '"', '„': '"', '«': '"', '»': '"' };
const TRACOS = /[‐-―−]/;

// Uma letra do PDF -> o que ela vale na busca ('' quando não conta).
export function dobrar(ch) {
  if (ASPAS[ch]) return ASPAS[ch];
  if (TRACOS.test(ch)) return '-';
  if (/\s/.test(ch)) return ' ';
  return ch.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
}

// A frase procurada, dobrada do mesmo jeito (espaços juntos num só).
export function dobrarTexto(s) {
  let out = '';
  for (const ch of String(s ?? '')) {
    const f = dobrar(ch);
    if (f === ' ' && (out === '' || out.endsWith(' '))) continue;
    out += f;
  }
  return out.trim();
}

const LETRA = /\p{L}/u;

// items: [{ str, hasEOL }] (os itens de texto da página, sem os de marcação).
// -> { texto, mapa } com mapa[2k] = pedaço e mapa[2k+1] = posição da letra k do texto.
export function indexar(items) {
  let texto = '';
  const mapa = [];
  const push = (s, i, o) => {
    for (const c of s) {
      if (c === ' ' && (texto === '' || texto.endsWith(' '))) continue;
      texto += c;
      mapa.push(i, o);
    }
  };
  items.forEach((item, i) => {
    const str = String(item?.str ?? '');
    let o = 0;
    for (const ch of str) {
      push(dobrar(ch), i, o);
      o += ch.length;
    }
    if (!item?.hasEOL) return;
    // Palavra quebrada com hífen no fim da linha: o hífen e a quebra somem.
    const n = texto.length;
    if (n >= 2 && texto[n - 1] === '-' && LETRA.test(texto[n - 2])) {
      texto = texto.slice(0, -1);
      mapa.length -= 2;
      return;
    }
    push(' ', i, str.length);
  });
  return { texto, mapa };
}

// Todos os achados de q (já dobrada) num índice: [{ de: [pedaço, pos], ate: [pedaço, pos] }],
// com "ate" logo depois da última letra (como num Range).
export function procurar(indice, q, limite = 5000) {
  const achados = [];
  if (!q) return achados;
  const { texto, mapa } = indice;
  let at = texto.indexOf(q);
  while (at !== -1 && achados.length < limite) {
    const fim = at + q.length - 1;
    achados.push({
      de: [mapa[2 * at], mapa[2 * at + 1]],
      ate: [mapa[2 * fim], mapa[2 * fim + 1] + 1],
    });
    at = texto.indexOf(q, at + Math.max(1, q.length));
  }
  return achados;
}

// Texto dos pedaços de [pedaço, pos] até [pedaço, pos], com espaço onde a linha quebra.
function trecho(items, [ia, oa], [ib, ob]) {
  let s = '';
  for (let i = ia; i <= ib && i < items.length; i++) {
    const str = String(items[i]?.str ?? '');
    s += str.slice(i === ia ? oa : 0, i === ib ? ob : str.length);
    if (i < ib && items[i]?.hasEOL) s = /\p{L}-$/u.test(s) ? s.slice(0, -1) : s + ' ';
  }
  return s;
}

// Trecho ao redor de um achado, para a lista de resultados ("… o reino dos céus …").
export function contexto(items, achado, raio = 40) {
  const { de, ate } = achado;
  const limpa = (s) => s.replace(/\s+/g, ' ');
  const a = limpa(trecho(items, [Math.max(0, de[0] - 8), 0], de));
  const d = limpa(trecho(items, ate, [Math.min(items.length - 1, ate[0] + 8), Infinity]));
  return {
    antes: (a.length > raio ? '…' + a.slice(-raio) : a).trimStart(),
    meio: limpa(trecho(items, de, ate)),
    depois: (d.length > raio ? d.slice(0, raio) + '…' : d).trimEnd(),
  };
}
