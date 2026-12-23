// Exportar as anotações: as notas em texto (Markdown) ou uma CÓPIA do PDF com a mesa desenhada
// (grifos, notas e setas; a página cresce para caber as notas da margem). O PDF original não muda.
import { emOrdem, corHex, corNome } from './modelo.mjs';
import { saidaDaCaixa, pontaDoGrifo, caminhoSeta, quebrarLinhas, centro } from './geom.mjs';

const dataBr = (d) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
const citar = (s) => String(s || '').trim().split(/\n+/).map((l) => `> ${l.trim()}`).join('\n');
const recuar = (s, r) => String(s || '').trim().split('\n').map((l, i) => (i ? r + l : l)).join('\n');

// rotulo(i): nome da página i (0, 1...) como o PDF mostra ("iv", "12"...).
export function notasEmTexto({ nome, d, data = new Date(), rotulo = (i) => String(i + 1) }) {
  const notas = new Map(d.notas.map((n) => [n.id, n]));
  const out = [`# ${nome}`, '', `Anotações do Leitor do Vitral, ${dataBr(data)}.`];
  let pagina = -1;
  for (const it of emOrdem(d)) {
    if (it.tipo === 'nota' && it.grifos.length) continue; // aparece embaixo do trecho
    if (it.tipo === 'nota' && !it.item.texto.trim()) continue;
    if (it.pagina !== pagina) {
      pagina = it.pagina;
      out.push('', `## Página ${rotulo(pagina)}`, '');
    }
    if (it.tipo === 'grifo') {
      const g = it.item;
      const estilo = g.estilo === 'sublinhado' ? ', sublinhado' : g.estilo === 'riscado' ? ', riscado' : '';
      out.push(citar(g.texto || '(trecho)'), `> — _${corNome(g.cor).toLowerCase()}${estilo}_`, '');
      for (const id of it.notas) {
        const n = notas.get(id);
        if (n?.texto.trim()) out.push(`- ${recuar(n.texto, '  ')}`);
      }
      if (it.notas.length) out.push('');
    } else {
      out.push(`- ${recuar(it.item.texto, '  ')}`, '');
    }
  }
  if (out.length === 3) out.push('', '_Nenhuma anotação ainda._');
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}

// ---------- PDF anotado ----------

// A conta da página do pdf.js (PageViewport com zoom 1): ponto da página em pt -> ponto do PDF.
// view: [x0, y0, x1, y1] (a caixa visível da página), rotate: 0, 90, 180 ou 270.
export function transformada(view, rotate = 0) {
  const [x0, y0, x1, y1] = view;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const r = ((rotate % 360) + 360) % 360;
  const [a, b, c, d] = { 0: [1, 0, 0, -1], 90: [0, 1, 1, 0], 180: [-1, 0, 0, 1], 270: [0, -1, -1, 0] }[r] || [1, 0, 0, -1];
  const ox = a === 0 ? Math.abs(cy - y0) : Math.abs(cx - x0);
  const oy = a === 0 ? Math.abs(cx - x0) : Math.abs(cy - y0);
  const m = [a, b, c, d, ox - a * cx - c * cy, oy - b * cx - d * cy];
  const det = a * d - b * c;
  // Inversa: (x, y) da página -> (px, py) do PDF.
  const paraPdf = (x, y) => {
    const u = x - m[4];
    const v = y - m[5];
    return { x: (u * d - v * c) / det + 0, y: (v * a - u * b) / det + 0 };
  };
  return { m, paraPdf, rotate: r, w: a === 0 ? y1 - y0 : x1 - x0, h: a === 0 ? x1 - x0 : y1 - y0 };
}

const hexRgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
const clarear = (hex, t) => hexRgb(hex).map((v) => v + (1 - v) * t);
const f2 = (n) => Math.round(n * 100) / 100;
const retangulo = (x, y, w, h, r = 0) => {
  if (!r) return `M${f2(x)} ${f2(y)}H${f2(x + w)}V${f2(y + h)}H${f2(x)}Z`;
  const k = Math.min(r, w / 2, h / 2);
  return `M${f2(x + k)} ${f2(y)}H${f2(x + w - k)}Q${f2(x + w)} ${f2(y)} ${f2(x + w)} ${f2(y + k)}V${f2(y + h - k)}Q${f2(x + w)} ${f2(y + h)} ${f2(x + w - k)} ${f2(y + h)}H${f2(x + k)}Q${f2(x)} ${f2(y + h)} ${f2(x)} ${f2(y + h - k)}V${f2(y + k)}Q${f2(x)} ${f2(y)} ${f2(x + k)} ${f2(y)}Z`;
};

// Medidas da nota no PDF (as mesmas proporções da nota na mesa).
export const NOTA = { fonte: 10.5, linha: 1.38, pad: 8, barra: 3 };

// Caixa de cada nota (em pt) com as linhas já quebradas. medir(texto, tamanho) mede uma linha.
export function caixasDasNotas(notas, medir) {
  const m = new Map();
  for (const n of notas) {
    const larguraTexto = n.w - 2 * NOTA.pad - NOTA.barra;
    const linhas = quebrarLinhas(n.texto || '', larguraTexto, (s) => medir(s, NOTA.fonte));
    const h = 2 * NOTA.pad + Math.max(1, linhas.length) * NOTA.fonte * NOTA.linha;
    m.set(n.id, { x: n.x, y: n.y, w: n.w, h, linhas });
  }
  return m;
}

// Pontas das setas de uma página (só as que ficam inteiras nela). caixas: as das notas, em pt.
export function setasDaPagina(d, pagina, caixas) {
  const grifos = new Map(d.grifos.map((g) => [g.id, g]));
  const notas = new Map(d.notas.map((n) => [n.id, n]));
  const out = [];
  for (const s of d.setas) {
    const de = notas.get(s.de.nota);
    if (!de || de.pagina !== pagina) continue;
    const caixa = caixas.get(de.id);
    let alvo = null;
    if (s.para.grifo) {
      const g = grifos.get(s.para.grifo);
      if (g?.pagina !== pagina) continue;
      alvo = pontaDoGrifo(g.rects, centro(caixa));
    } else if (s.para.nota) {
      const n = notas.get(s.para.nota);
      if (n?.pagina !== pagina) continue;
      alvo = saidaDaCaixa(caixas.get(n.id), centro(caixa));
    } else {
      if (s.para.pagina !== pagina) continue;
      alvo = { x: s.para.x, y: s.para.y, lado: null };
    }
    const saida = saidaDaCaixa(caixa, alvo);
    if (!alvo.lado) alvo.lado = Math.abs(saida.x - alvo.x) > Math.abs(saida.y - alvo.y) ? (saida.x < alvo.x ? 'esq' : 'dir') : (saida.y < alvo.y ? 'cima' : 'baixo');
    out.push({ seta: s, cor: de.cor, ...caminhoSeta(saida, alvo, 7) });
  }
  return out;
}

// bytes: o PDF original; paginas: [{ view, rotate }] de cada página (do pdf.js); fonte: bytes de
// uma fonte TTF (com fontkit) para acentos e outras letras; sem ela, Helvetica.
export async function pdfAnotado({ PDFLib, fontkit = null, fonte = null, bytes, d, paginas }) {
  const { PDFDocument, StandardFonts, rgb, degrees, BlendMode, PDFArray, pushGraphicsState, popGraphicsState, setFillingRgbColor, rectangle, fill } = PDFLib;
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  if (doc.isEncrypted) throw new Error('Este PDF é protegido por senha ou permissões: dá para exportar só as notas em texto.');
  let font;
  let limparTexto = (s) => s;
  if (fontkit && fonte) {
    doc.registerFontkit(fontkit);
    font = await doc.embedFont(fonte, { subset: true });
  } else {
    font = await doc.embedFont(StandardFonts.Helvetica);
    // Helvetica só tem as letras do português e vizinhas: o resto vira "?".
    limparTexto = (s) => [...s].map((c) => { try { font.encodeText(c); return c; } catch { return '?'; } }).join('');
  }
  const medir = (s, tam) => font.widthOfTextAtSize(limparTexto(s), tam);
  const caixas = caixasDasNotas(d.notas, medir);
  const usadas = new Set([...d.grifos.map((g) => g.pagina), ...d.notas.map((n) => n.pagina)]);
  const pages = doc.getPages();

  for (const i of [...usadas].sort((a, b) => a - b)) {
    const page = pages[i];
    const geo = paginas[i];
    if (!page || !geo) continue;
    const t = transformada(geo.view, geo.rotate);
    const origem = t.paraPdf(0, 0);
    const rot = degrees(t.rotate);
    const caminho = (dd, opts) => page.drawSvgPath(dd, { x: origem.x, y: origem.y, rotate: rot, borderWidth: 0, ...opts });

    // Até onde a página cresce: a página + as notas e setas dela, com uma folga.
    const notasDaPagina = d.notas.filter((n) => n.pagina === i);
    const setas = setasDaPagina(d, i, caixas);
    let x1 = Infinity; let y1 = Infinity; let x2 = -Infinity; let y2 = -Infinity;
    const somar = (x, y) => { x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y); };
    for (const n of notasDaPagina) {
      const c = caixas.get(n.id);
      somar(c.x, c.y);
      somar(c.x + c.w, c.y + c.h);
    }
    for (const s of setas) for (const [, xs, ys] of s.d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)) somar(+xs, +ys);
    const cresce = x1 < 0 || y1 < 0 || x2 > t.w || y2 > t.h;
    if (cresce) {
      const folga = 18;
      x1 = Math.min(0, x1 - folga); y1 = Math.min(0, y1 - folga); x2 = Math.max(t.w, x2 + folga); y2 = Math.max(t.h, y2 + folga);
      const cantos = [t.paraPdf(x1, y1), t.paraPdf(x2, y1), t.paraPdf(x1, y2), t.paraPdf(x2, y2)];
      const bx = Math.min(...cantos.map((p) => p.x));
      const by = Math.min(...cantos.map((p) => p.y));
      const bw = Math.max(...cantos.map((p) => p.x)) - bx;
      const bh = Math.max(...cantos.map((p) => p.y)) - by;
      page.setMediaBox(bx, by, bw, bh);
      page.setCropBox(bx, by, bw, bh);
      // Mesa clara atrás de tudo e a folha branca por cima dela (antes do conteúdo original).
      const folha = [t.paraPdf(0, 0), t.paraPdf(t.w, t.h)];
      const fx = Math.min(folha[0].x, folha[1].x);
      const fy = Math.min(folha[0].y, folha[1].y);
      const fundo = doc.context.register(doc.context.contentStream([
        pushGraphicsState(),
        setFillingRgbColor(0.93, 0.93, 0.95), rectangle(bx, by, bw, bh), fill(),
        setFillingRgbColor(0.8, 0.8, 0.84), rectangle(fx - 0.6, fy - 0.6, Math.abs(folha[1].x - folha[0].x) + 1.2, Math.abs(folha[1].y - folha[0].y) + 1.2), fill(),
        setFillingRgbColor(1, 1, 1), rectangle(fx, fy, Math.abs(folha[1].x - folha[0].x), Math.abs(folha[1].y - folha[0].y)), fill(),
        popGraphicsState(),
      ]));
      // Muitos PDFs têm um só fluxo de conteúdo (não uma lista): normalize() o põe numa lista.
      page.node.normalize();
      const conteudo = page.node.Contents();
      if (conteudo instanceof PDFArray) conteudo.insert(0, fundo);
    }

    // Grifos (multiplicados sobre o texto, como marca-texto), sublinhados e riscados.
    for (const g of d.grifos.filter((gg) => gg.pagina === i)) {
      const [r, gg, b] = hexRgb(corHex(g.cor));
      const cor = rgb(r, gg, b);
      for (const q of g.rects) {
        if (g.estilo === 'grifo') caminho(retangulo(q.x, q.y, q.w, q.h, Math.min(2, q.h / 5)), { color: cor, opacity: 0.55, blendMode: BlendMode.Multiply });
        else {
          const esp = Math.max(0.8, q.h * 0.08);
          const y = g.estilo === 'sublinhado' ? q.y + q.h - esp : q.y + q.h * 0.55 - esp / 2;
          caminho(retangulo(q.x, y, q.w, esp), { color: rgb(...hexRgb(corHex(g.cor)).map((v) => v * 0.75)) });
        }
      }
    }
    // Setas por baixo das notas.
    for (const s of setas) {
      const cor = rgb(...hexRgb(corHex(s.cor)).map((v) => v * 0.7));
      caminho(s.d, { borderColor: cor, borderWidth: 1.1, borderOpacity: 0.95 });
      caminho(s.ponta, { color: cor });
    }
    // Notas: cartão claro com a barra da cor e o texto quebrado.
    for (const n of notasDaPagina) {
      const c = caixas.get(n.id);
      caminho(retangulo(c.x, c.y, c.w, c.h, 5), { color: rgb(...clarear(corHex(n.cor), 0.78)), borderColor: rgb(...hexRgb(corHex(n.cor)).map((v) => v * 0.8)), borderWidth: 0.5 });
      caminho(retangulo(c.x, c.y, NOTA.barra, c.h, 1.5), { color: rgb(...hexRgb(corHex(n.cor)).map((v) => v * 0.85)) });
      c.linhas.forEach((linha, k) => {
        if (!linha) return;
        const base = t.paraPdf(c.x + NOTA.pad + NOTA.barra, c.y + NOTA.pad + NOTA.fonte * 0.92 + k * NOTA.fonte * NOTA.linha);
        page.drawText(limparTexto(linha), { x: base.x, y: base.y, size: NOTA.fonte, font, color: rgb(0.12, 0.12, 0.16), rotate: rot });
      });
    }
  }
  return doc.save({ useObjectStreams: true });
}
