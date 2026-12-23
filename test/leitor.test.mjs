import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dobrarTexto, indexar, procurar, contexto } from '../ui/leitor/lib/busca.mjs';
import { U, empilhar, paginaEm, juntarLinhas, zoomEm, paraMundo, paraTela, saidaDaCaixa, pontaDoGrifo, caminhoSeta, lugarNaMargem, quebrarLinhas, limitarZoom } from '../ui/leitor/lib/geom.mjs';
import { limpar, apagar, criarHistorico, emOrdem, vazio } from '../ui/leitor/lib/modelo.mjs';
import { notasEmTexto, transformada, pdfAnotado, caixasDasNotas } from '../ui/leitor/lib/exportar.mjs';
import { mudancas } from '../ui/leitor/lib/ficha.mjs';
import * as PDFLib from '../ui/leitor/vendor/pdf-lib/pdf-lib.min.mjs';

const require = createRequire(import.meta.url);

test('busca: sem acento, sem maiúscula, com palavra quebrada no fim da linha', () => {
  const items = [
    { str: 'A Praça da Luz é ', hasEOL: false },
    { str: 'super-', hasEOL: true },
    { str: 'abundante. A PRAÇA', hasEOL: true },
    { str: 'basta.', hasEOL: false },
  ];
  const idx = indexar(items);
  assert.equal(idx.texto, 'a praca da luz e superabundante. a praca basta.');
  const achados = procurar(idx, dobrarTexto('praça'));
  assert.equal(achados.length, 2);
  assert.deepEqual(achados[0], { de: [0, 2], ate: [0, 7] });
  assert.deepEqual(achados[1], { de: [2, 13], ate: [2, 18] });
  // Atravessa a quebra de linha com hífen.
  const s = procurar(idx, dobrarTexto('Superabundante'));
  assert.deepEqual(s, [{ de: [1, 0], ate: [2, 9] }]);
  // Quebra de linha comum vira espaço.
  assert.equal(procurar(idx, dobrarTexto('PRAÇA   basta')).length, 1);
  const ctx = contexto(items, achados[1]);
  assert.equal(ctx.meio, 'PRAÇA');
  // O contexto junta as linhas com espaço e emenda a palavra quebrada com hífen.
  assert.equal(ctx.antes, 'A Praça da Luz é superabundante. A ');
  assert.equal(ctx.depois, ' basta.');
});

test('busca: ligaduras e aspas curvas', () => {
  const idx = indexar([{ str: 'a “ﬁlosoﬁa” de São Paulo', hasEOL: false }]);
  assert.equal(procurar(idx, dobrarTexto('"filosofia"')).length, 1);
  assert.equal(procurar(idx, dobrarTexto('sao paulo')).length, 1);
  assert.deepEqual(procurar(idx, ''), []);
});

test('geometria: páginas empilhadas, página num ponto e zoom parado no cursor', () => {
  const L = empilhar([{ w: 600, h: 800 }, { w: 300, h: 400 }], 20);
  assert.equal(L[0].w, 600 * U);
  assert.equal(L[0].x, -300 * U);
  assert.equal(L[1].y, 800 * U + 20);
  assert.equal(paginaEm(L, 10), 0);
  assert.equal(paginaEm(L, 800 * U + 15), 1); // no vão, a página de baixo está mais perto
  assert.equal(paginaEm(L, 99999), 1);
  const v = { x: 100, y: 50, z: 1 };
  const p = { x: 400, y: 300 };
  const v2 = zoomEm(v, 2, p);
  assert.deepEqual(paraTela(v2, paraMundo(v, p)), p);
  assert.equal(limitarZoom(100), 8);
  assert.equal(limitarZoom(0), 1);
});

test('geometria: pedaços de seleção viram uma faixa por linha', () => {
  const linhas = juntarLinhas([
    { x: 10, y: 10, w: 30, h: 10 }, { x: 42, y: 10.5, w: 30, h: 9.5 }, { x: 75, y: 10, w: 20, h: 10 },
    { x: 10, y: 24, w: 50, h: 10 }, { x: 0, y: 0, w: 0, h: 0 },
  ]);
  assert.equal(linhas.length, 2);
  assert.deepEqual(linhas[0], { x: 10, y: 10, w: 85, h: 10 });
});

test('geometria: seta sai da nota pelo lado do trecho e chega na ponta do trecho', () => {
  const nota = { x: -260, y: 100, w: 220, h: 80 };
  const rects = [{ x: 60, y: 120, w: 300, h: 12 }, { x: 60, y: 134, w: 120, h: 12 }];
  const ponta = pontaDoGrifo(rects, { x: -150, y: 140 });
  assert.equal(ponta.lado, 'esq');
  assert.equal(ponta.x, 60);
  const saida = saidaDaCaixa(nota, ponta);
  assert.equal(saida.lado, 'dir');
  assert.equal(saida.x, -40);
  const s = caminhoSeta(saida, ponta);
  assert.match(s.d, /^M-40 \d/);
  assert.match(s.ponta, /^M60 /);
  // Nota embaixo do alvo: sai por cima.
  assert.equal(saidaDaCaixa({ x: 0, y: 300, w: 200, h: 60 }, { x: 100, y: 0 }).lado, 'cima');
});

test('geometria: nota nova vai para a margem mais perto, sem cobrir outra', () => {
  const pagina = { w: 600, h: 800 };
  const a = lugarNaMargem({ pagina, trecho: { x: 50, y: 100, w: 100, h: 12 }, largura: 200, altura: 60 });
  assert.equal(a.lado, 'esq');
  assert.ok(a.x + 200 < 0);
  const b = lugarNaMargem({ pagina, trecho: { x: 400, y: 100, w: 100, h: 12 }, largura: 200, altura: 60, outras: [{ x: 636, y: 70, w: 200, h: 90 }] });
  assert.equal(b.lado, 'dir');
  assert.ok(b.y >= 170, 'desceu para depois da outra nota');
});

test('geometria: quebra de linhas respeita a largura e as quebras digitadas', () => {
  const medir = (s) => s.length * 6;
  const l = quebrarLinhas('Bem-aventurados os pobres de espírito\nporque deles é o Reino', 60, medir);
  assert.ok(l.every((x) => medir(x) <= 60));
  assert.equal(l.join(' ').replace(/\s+/g, ' '), 'Bem-aventu rados os pobres de espírito porque deles é o Reino');
  assert.deepEqual(quebrarLinhas('', 60, medir), ['']);
});

test('modelo: limpar descarta o que não presta e mantém o resto', () => {
  const d = limpar({
    grifos: [{ id: 'g1', pagina: 0, rects: [{ x: 1, y: 2, w: 3, h: 4 }], cor: 'verde', estilo: 'sublinhado', texto: 'oi' },
      { id: 'g2', pagina: 9, rects: [{ x: 1, y: 2, w: 3, h: 4 }] }, { id: '../x', pagina: 0, rects: [] }],
    notas: [{ id: 'n1', pagina: 0, x: -100, y: 5, w: 5000, texto: 'nota', cor: 'xx' }],
    setas: [{ id: 's1', de: { nota: 'n1' }, para: { grifo: 'g1' } }, { id: 's2', de: { nota: 'nada' }, para: { grifo: 'g1' } },
      { id: 's3', de: { nota: 'n1' }, para: { pagina: 0, x: 3, y: 4 } }],
  }, 2);
  assert.equal(d.grifos.length, 1);
  assert.equal(d.grifos[0].estilo, 'sublinhado');
  assert.equal(d.notas[0].w, 1200);
  assert.equal(d.notas[0].cor, 'amarelo');
  assert.deepEqual(d.setas.map((s) => s.id), ['s1', 's3']);
  assert.deepEqual(limpar(null), vazio());
});

test('modelo: apagar leva junto as setas; desfazer e refazer', () => {
  const h = criarHistorico(limpar({
    grifos: [{ id: 'g1', pagina: 0, rects: [{ x: 1, y: 2, w: 3, h: 4 }] }],
    notas: [{ id: 'n1', pagina: 0, x: 0, y: 0, texto: 'a' }],
    setas: [{ id: 's1', de: { nota: 'n1' }, para: { grifo: 'g1' } }],
  }));
  h.mudar((d) => apagar(d, 'grifo', 'g1'));
  assert.equal(h.get().setas.length, 0);
  assert.equal(h.get().notas.length, 1);
  assert.ok(h.desfazer());
  assert.equal(h.get().setas.length, 1);
  assert.ok(h.refazer());
  assert.equal(h.get().grifos.length, 0);
  assert.equal(h.mudar(() => false), false);
  assert.equal(h.podeRefazer(), false);
});

const exemplo = () => limpar({
  grifos: [
    { id: 'g1', pagina: 0, rects: [{ x: 72, y: 100, w: 200, h: 12 }], cor: 'amarelo', texto: 'No começo era o mapa' },
    { id: 'g2', pagina: 1, rects: [{ x: 72, y: 300, w: 100, h: 12 }], cor: 'azul', estilo: 'sublinhado', texto: 'e o mapa virou viagem' },
  ],
  notas: [
    { id: 'n1', pagina: 0, x: -250, y: 90, w: 220, texto: 'Resumo do capítulo: a partida.\nVer também a pág. 1,1.', cor: 'amarelo' },
    { id: 'n2', pagina: 1, x: 640, y: 20, w: 200, texto: 'Introdução — Καλημέρα, ὦ κόσμε', cor: 'roxo' },
  ],
  setas: [{ id: 's1', de: { nota: 'n1' }, para: { grifo: 'g1' } }],
}, 3);

test('exportar: notas em texto na ordem das páginas', () => {
  const md = notasEmTexto({ nome: 'Livro', d: exemplo(), data: new Date(2026, 11, 6) });
  assert.match(md, /^# Livro\n\nAnotações do Leitor do Vitral, 06\/12\/2026\./);
  assert.ok(md.indexOf('## Página 1') < md.indexOf('## Página 2'));
  assert.match(md, /> No começo era o mapa\n> — _amarelo_\n\n- Resumo do capítulo: a partida.\n {2}Ver também a pág. 1,1./);
  assert.match(md, /> — _azul, sublinhado_/);
  assert.match(md, /- Introdução/);
  assert.match(notasEmTexto({ nome: 'x', d: vazio() }), /Nenhuma anotação/);
});

test('exportar: a conta da página é a mesma do pdf.js (com e sem rotação)', () => {
  const t = transformada([0, 0, 600, 800], 0);
  assert.deepEqual(t.paraPdf(0, 0), { x: 0, y: 800 });
  assert.deepEqual(t.paraPdf(600, 800), { x: 600, y: 0 });
  const r = transformada([0, 0, 600, 800], 90);
  assert.equal(r.w, 800);
  assert.equal(r.h, 600);
  // Com 90°, o canto de cima à esquerda da tela é o canto de baixo à esquerda do PDF.
  assert.deepEqual(r.paraPdf(0, 0), { x: 0, y: 0 });
  assert.deepEqual(r.paraPdf(800, 600), { x: 600, y: 800 });
  const o = transformada([10, 20, 610, 820], 0);
  assert.deepEqual(o.paraPdf(0, 0), { x: 10, y: 820 });
});

test('exportar: PDF anotado cresce a página e mantém as outras', async () => {
  const orig = await PDFLib.PDFDocument.create();
  for (let i = 0; i < 3; i++) orig.addPage([600, 800]).drawText(`Página ${i + 1}`, { x: 72, y: 700, size: 20 });
  orig.getPage(1).setRotation(PDFLib.degrees(90));
  const bytes = await orig.save();
  const paginas = [0, 1, 2].map((i) => ({ view: [0, 0, 600, 800], rotate: i === 1 ? 90 : 0 }));
  const fontkit = require('../ui/leitor/vendor/fontkit/fontkit.umd.min.js');
  const fonte = readFileSync(new URL('../ui/leitor/vendor/pdfjs/standard_fonts/LiberationSans-Regular.ttf', import.meta.url));
  const out = await pdfAnotado({ PDFLib, fontkit, fonte, bytes, d: exemplo(), paginas });
  const doc = await PDFLib.PDFDocument.load(out);
  assert.equal(doc.getPageCount(), 3);
  const [p0, p1, p2] = doc.getPages();
  const m0 = p0.getMediaBox();
  assert.ok(m0.x < -200, 'cresceu para a esquerda para caber a nota');
  assert.equal(m0.y, 0);
  assert.ok(p1.getMediaBox().height > 800, 'página girada cresceu (em pé no PDF)');
  assert.deepEqual(p2.getMediaBox(), { x: 0, y: 0, width: 600, height: 800 });
  // Original intacto.
  assert.deepEqual((await PDFLib.PDFDocument.load(bytes)).getPage(0).getMediaBox(), { x: 0, y: 0, width: 600, height: 800 });
  // Sem fonte: Helvetica, com "?" no lugar do grego.
  const semFonte = await pdfAnotado({ PDFLib, bytes, d: exemplo(), paginas });
  assert.ok(semFonte.length > 0);
});

test('exportar: caixa da nota cresce com o texto', () => {
  const medir = (s, t) => s.length * t * 0.5;
  const c = caixasDasNotas([{ id: 'a', x: 0, y: 0, w: 120, texto: 'uma linha só' }, { id: 'b', x: 0, y: 0, w: 120, texto: 'muitas palavras que não cabem numa linha só de jeito nenhum' }], medir);
  assert.ok(c.get('b').h > c.get('a').h);
  assert.ok(c.get('b').linhas.length > 2);
});

test('tempo de leitura: duração, relógio e dias', async () => {
  const { duracao, relogio, diaCurto, hojeIso } = await import('../ui/leitor/lib/tempo.mjs');
  assert.equal(duracao(0), '0 min');
  assert.equal(duracao(30), 'menos de 1 min');
  assert.equal(duracao(45 * 60), '45 min');
  assert.equal(duracao(2 * 3600), '2 h');
  assert.equal(duracao(2 * 3600 + 5 * 60), '2 h 05');
  assert.equal(duracao(31 * 3600 + 10 * 60), '31 h 10');
  assert.equal(relogio(247), '4:07');
  assert.equal(relogio(3725), '1:02:05');
  assert.equal(relogio(-3), '0:00');
  const hoje = new Date(2026, 11, 10, 9);
  assert.equal(hojeIso(hoje), '2026-12-10');
  assert.equal(diaCurto('2026-12-10', hoje), 'hoje');
  assert.equal(diaCurto(new Date(2026, 11, 9, 23, 50).getTime(), hoje), 'ontem');
  assert.match(diaCurto('2026-12-07', hoje), /7/);
  assert.match(diaCurto('2025-12-07', hoje), /2025/);
});

test('ficha: só o que a pessoa mudou é gravado', () => {
  const pdf = { tipo: 'pdf', nome: 'Azul', autor: '', notas: undefined, status: 'lendo', statusFixo: '' };
  const iguais = { autor: '', status: '', notas: '' };
  assert.deepEqual(mudancas(pdf, iguais), {}, 'o status automático não vira escolha');
  assert.deepEqual(mudancas(pdf, { ...iguais, notas: 'ideia', status: 'pausado' }), { notas: 'ideia', status: 'pausado' });
  const fisico = { tipo: 'fisico', nome: 'Dom Casmurro', autor: 'Machado', notas: 'x', status: 'lendo', pagina: 30, paginas: 200 };
  const campos = { titulo: 'Dom Casmurro', autor: 'Machado', notas: 'x', status: 'lendo', pagina: 30, paginas: 200 };
  assert.deepEqual(mudancas(fisico, campos), {});
  assert.deepEqual(mudancas(fisico, { ...campos, pagina: 0, notas: '' }), { pagina: 0, notas: '' }, 'apagar também é mudança');
  // Cadastro novo: vazio não conta, mesmo com um status escolhido.
  const novo = { titulo: '', autor: '', notas: '', status: 'lendo', pagina: 0, paginas: 0 };
  assert.deepEqual(mudancas(null, novo), {});
  assert.deepEqual(mudancas(null, { ...novo, autor: 'Machado' }), { autor: 'Machado' });
});
