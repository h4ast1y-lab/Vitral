// Contas de geometria do leitor, sem nada da página (testadas em test/leitor.test.mjs).
//
// Unidades: "pt" é a medida da página no pdf.js com zoom 1 (1/72 de polegada, y para baixo, a
// partir do canto de cima à esquerda da página). Grifos, notas e setas são guardados em pt, presos
// a uma página. A mesa (o "mundo") mede em px de zoom 100%: 1 pt = U px.
export const U = 96 / 72;

export const ZOOM_MIN = 0.1;
export const ZOOM_MAX = 8;
export const limitarZoom = (z) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Number(z) || 1));

// Vista: o ponto (0, 0) do mundo aparece em (x, y) da tela, com zoom z.
export const paraMundo = (v, p) => ({ x: (p.x - v.x) / v.z, y: (p.y - v.y) / v.z });
export const paraTela = (v, p) => ({ x: p.x * v.z + v.x, y: p.y * v.z + v.y });

// Zoom novo mantendo parado o ponto p da tela (o cursor, por exemplo).
export function zoomEm(v, z, p) {
  const z2 = limitarZoom(z);
  const m = paraMundo(v, p);
  return { z: z2, x: p.x - m.x * z2, y: p.y - m.y * z2 };
}

// Páginas uma embaixo da outra, centradas em x = 0. tamanhos: [{ w, h }] em pt.
export function empilhar(tamanhos, gap = 28) {
  let y = 0;
  return tamanhos.map(({ w, h }) => {
    const p = { x: (-w * U) / 2, y, w: w * U, h: h * U };
    y += p.h + gap;
    return p;
  });
}

// Página mais perto de um y do mundo (a que contém ou a de borda mais próxima).
export function paginaEm(layout, y) {
  let melhor = 0;
  let dist = Infinity;
  layout.forEach((p, i) => {
    const d = y < p.y ? p.y - y : y > p.y + p.h ? y - (p.y + p.h) : 0;
    if (d < dist) { dist = d; melhor = i; }
  });
  return melhor;
}

const sobrepoe = (a, b) => Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);

// Retângulos de uma seleção (um por pedaço de texto) -> um por linha, sem buracos entre palavras.
// Pedaços da mesma altura só se juntam se estiverem perto (duas colunas continuam separadas).
export function juntarLinhas(rects) {
  const rs = rects.filter((r) => r.w > 0.5 && r.h > 0.5).map((r) => ({ ...r })).sort((a, b) => a.y - b.y);
  const linhas = [];
  for (const r of rs) {
    const l = linhas.find((q) => sobrepoe(q.faixa, r) > 0.5 * Math.min(q.faixa.h, r.h));
    if (l) l.rs.push(r);
    else linhas.push({ faixa: { y: r.y, h: r.h }, rs: [r] });
  }
  const out = [];
  for (const { rs: lin } of linhas) {
    lin.sort((a, b) => a.x - b.x);
    let atual = null;
    for (const r of lin) {
      if (atual && r.x <= atual.x + atual.w + Math.max(atual.h, r.h) * 1.2) {
        const y1 = Math.min(atual.y, r.y);
        const x2 = Math.max(atual.x + atual.w, r.x + r.w);
        const y2 = Math.max(atual.y + atual.h, r.y + r.h);
        Object.assign(atual, { y: y1, w: x2 - atual.x, h: y2 - y1 });
      } else {
        atual = { ...r };
        out.push(atual);
      }
    }
  }
  return out.sort((a, b) => a.y - b.y || a.x - b.x);
}

export const dentro = (r, p, folga = 0) => p.x >= r.x - folga && p.x <= r.x + r.w + folga && p.y >= r.y - folga && p.y <= r.y + r.h + folga;
export const centro = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
export const caixaDe = (rs) => {
  const x1 = Math.min(...rs.map((r) => r.x));
  const y1 = Math.min(...rs.map((r) => r.y));
  return { x: x1, y: y1, w: Math.max(...rs.map((r) => r.x + r.w)) - x1, h: Math.max(...rs.map((r) => r.y + r.h)) - y1 };
};

// Ponto da borda de uma caixa por onde sai a seta para "alvo", e o lado (para a curva sair reta).
export function saidaDaCaixa(caixa, alvo) {
  const c = centro(caixa);
  const dx = alvo.x - c.x;
  const dy = alvo.y - c.y;
  // Sai pelos lados quando o alvo está mais para o lado do que para cima/baixo (proporção da caixa).
  if (Math.abs(dx) * caixa.h >= Math.abs(dy) * caixa.w * 0.6 || caixa.h < 1) {
    const lado = dx < 0 ? 'esq' : 'dir';
    const y = Math.min(caixa.y + caixa.h - 6, Math.max(caixa.y + 6, alvo.y));
    return { x: lado === 'esq' ? caixa.x : caixa.x + caixa.w, y: caixa.h < 12 ? c.y : y, lado };
  }
  const lado = dy < 0 ? 'cima' : 'baixo';
  const x = Math.min(caixa.x + caixa.w - 8, Math.max(caixa.x + 8, alvo.x));
  return { x: caixa.w < 16 ? c.x : x, y: lado === 'cima' ? caixa.y : caixa.y + caixa.h, lado };
}

// Onde a seta encosta num grifo: a ponta do trecho virada para quem vem (o começo da primeira
// linha, o fim da última ou a borda de cima/baixo).
export function pontaDoGrifo(rects, de) {
  if (!rects.length) return { x: de.x, y: de.y, lado: 'esq' };
  let melhor = null;
  for (const r of rects) {
    const opcoes = [
      { x: r.x, y: r.y + r.h / 2, lado: 'esq' },
      { x: r.x + r.w, y: r.y + r.h / 2, lado: 'dir' },
      { x: Math.min(r.x + r.w, Math.max(r.x, de.x)), y: r.y, lado: 'cima' },
      { x: Math.min(r.x + r.w, Math.max(r.x, de.x)), y: r.y + r.h, lado: 'baixo' },
    ];
    for (const o of opcoes) {
      // Encostar pelos lados é mais natural num texto: as bordas de cima e de baixo pesam mais.
      const peso = o.lado === 'cima' || o.lado === 'baixo' ? 1.6 : 1;
      const d = Math.hypot(o.x - de.x, o.y - de.y) * peso;
      if (!melhor || d < melhor.d) melhor = { ...o, d };
    }
  }
  const { d: _d, ...p } = melhor;
  return p;
}

const DIR = { esq: [-1, 0], dir: [1, 0], cima: [0, -1], baixo: [0, 1] };

// Curva da seta: sai de "de" na direção do lado dela e chega em "ate" pela direção do lado dele.
// -> { d (caminho SVG), ponta (triângulo da ponta, SVG), fim (onde a linha para, antes da ponta) }
export function caminhoSeta(de, ate, tamanhoPonta = 9) {
  const dist = Math.hypot(ate.x - de.x, ate.y - de.y);
  const k = Math.max(24, Math.min(160, dist * 0.42));
  const [sx, sy] = DIR[de.lado] || [Math.sign(ate.x - de.x) || 1, 0];
  const [ex, ey] = DIR[ate.lado] || [Math.sign(de.x - ate.x) || -1, 0];
  // A ponta aponta para dentro do alvo, vinda de fora (o lado do alvo diz de onde ela chega).
  const s = tamanhoPonta;
  const fim = { x: ate.x + ex * s * 0.9, y: ate.y + ey * s * 0.9 };
  const c1 = { x: de.x + sx * k, y: de.y + sy * k };
  const c2 = { x: fim.x + ex * k, y: fim.y + ey * k };
  const f = (n) => Math.round(n * 100) / 100;
  const d = `M${f(de.x)} ${f(de.y)}C${f(c1.x)} ${f(c1.y)} ${f(c2.x)} ${f(c2.y)} ${f(fim.x)} ${f(fim.y)}`;
  // Triângulo: bico em "ate", base perpendicular à chegada.
  const bx = ate.x + ex * s;
  const by = ate.y + ey * s;
  const px = -ey * s * 0.55;
  const py = ex * s * 0.55;
  const ponta = `M${f(ate.x)} ${f(ate.y)}L${f(bx + px)} ${f(by + py)}L${f(bx - px)} ${f(by - py)}Z`;
  return { d, ponta, fim };
}

// Lugar de uma nota nova na margem, ao lado do trecho: na margem mais perto dele, descendo até achar
// espaço livre entre as notas que já estão lá. Tudo em pt, relativo à página.
export function lugarNaMargem({ pagina, trecho, outras = [], largura = 220, altura = 64, gap = 36 }) {
  const c = centro(trecho);
  const esquerda = c.x < pagina.w / 2;
  const x = esquerda ? -gap - largura : pagina.w + gap;
  let y = Math.max(-altura / 2, c.y - altura / 2);
  const ocupa = (yy) => outras.some((o) => o.x < x + largura && o.x + o.w > x && o.y < yy + altura + 10 && o.y + o.h + 10 > yy);
  for (let i = 0; i < 60 && ocupa(y); i++) {
    const bate = outras.filter((o) => o.x < x + largura && o.x + o.w > x && o.y < y + altura + 10 && o.y + o.h + 10 > y);
    y = Math.max(...bate.map((o) => o.y + o.h + 10));
  }
  return { x, y, lado: esquerda ? 'esq' : 'dir' };
}

// Quebra um texto em linhas que cabem numa largura (medir(texto) devolve a largura). Respeita as
// quebras de linha digitadas e parte palavras maiores que a linha.
export function quebrarLinhas(texto, largura, medir) {
  const linhas = [];
  const partir = (palavra) => {
    let resto = palavra;
    while (resto.length > 1 && medir(resto) > largura) {
      let n = resto.length - 1;
      while (n > 1 && medir(resto.slice(0, n)) > largura) n--;
      linhas.push(resto.slice(0, n));
      resto = resto.slice(n);
    }
    return resto;
  };
  for (const par of String(texto ?? '').split('\n')) {
    let atual = '';
    for (const palavra of par.split(/\s+/).filter(Boolean)) {
      const tentativa = atual ? `${atual} ${palavra}` : palavra;
      if (medir(tentativa) <= largura) { atual = tentativa; continue; }
      if (atual) linhas.push(atual);
      atual = partir(palavra);
    }
    linhas.push(atual);
  }
  return linhas;
}
