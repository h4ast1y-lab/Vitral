const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const {
  isFingerprint, isPdfPath, cleanRecents, upsertRecent, addBook, cleanCapas, cleanColecoes, fpsEmColecoes, editarColecoes, MAX_RECENTES,
} = require('../src/leitor/dados');

const fp = (n) => n.toString(16).padStart(32, '0');
const pdf = (nome) => path.resolve('pdfs', `${nome}.pdf`);

test('leitor: só abre caminhos absolutos de .pdf e impressões digitais válidas', () => {
  assert.ok(isPdfPath(pdf('livro')));
  assert.ok(isPdfPath(pdf('LIVRO').replace(/pdf$/, 'PDF')));
  assert.ok(!isPdfPath('livro.pdf'));
  assert.ok(!isPdfPath(path.resolve('livro.exe')));
  assert.ok(!isPdfPath(`${pdf('a')}\0.pdf`));
  assert.ok(!isPdfPath(null));
  assert.ok(isFingerprint('24F9B93C6FE4DC8E96AD3C857BC6D585'));
  assert.ok(!isFingerprint('../../x'));
  assert.ok(!isFingerprint('abc'));
});

test('leitor: recentes limpos, sem repetidos, mais novo primeiro e com limite', () => {
  const lista = cleanRecents([
    { fp: fp(1), arquivo: pdf('um'), aberto: 10, pagina: 3, paginas: 9, progresso: 2, capa: 'javascript:alert(1)' },
    { fp: fp(2), arquivo: pdf('dois'), aberto: 20, capa: 'data:image/jpeg;base64,AAAA' },
    { fp: fp(1), arquivo: pdf('um-de-novo'), aberto: 5 },
    { fp: 'ruim', arquivo: pdf('x') },
    { fp: fp(3), arquivo: 'relativo.pdf' },
    null,
  ]);
  assert.deepEqual(lista.map((r) => r.nome), ['dois', 'um']);
  assert.equal(lista[1].progresso, 1);
  assert.ok(!('capa' in lista[0]), 'a capa mora em capas.json');
  const muitos = Array.from({ length: MAX_RECENTES + 5 }, (_, i) => ({ fp: fp(i + 1), arquivo: pdf(`l${i}`), aberto: i }));
  assert.equal(cleanRecents(muitos).length, MAX_RECENTES);
  assert.equal(cleanRecents('lixo').length, 0);
});

test('leitor: abrir de novo sobe o PDF e mantém a capa e a página de antes', () => {
  let lista = upsertRecent([], { fp: fp(1), arquivo: pdf('um'), pagina: 4, paginas: 9, aberto: 1 });
  lista = upsertRecent(lista, { fp: fp(2), arquivo: pdf('dois'), aberto: 2 });
  lista = upsertRecent(lista, { fp: fp(1).toUpperCase(), arquivo: pdf('um'), paginas: null, aberto: 3 });
  assert.deepEqual(lista.map((r) => r.nome), ['um', 'dois']);
  assert.equal(lista[0].paginas, 9);
  assert.equal(lista[0].pagina, 4);
  assert.deepEqual(upsertRecent(lista, { fp: 'x', arquivo: pdf('y') }), lista);
});

test('leitor: PDFs de coleções ficam na Estante além do limite de recentes', () => {
  const muitos = Array.from({ length: MAX_RECENTES + 10 }, (_, i) => ({ fp: fp(i + 1), arquivo: pdf(`l${i}`), aberto: i + 1 }));
  const manter = new Set([fp(1), fp(2)]); // os dois mais antigos estão numa coleção
  const lista = cleanRecents(muitos, manter);
  assert.equal(lista.length, MAX_RECENTES + 2);
  assert.ok(lista.some((r) => r.fp === fp(1)) && lista.some((r) => r.fp === fp(2)));
  assert.ok(!lista.some((r) => r.fp === fp(3)), 'o solto mais antigo sai');
});

test('leitor: pôr na Estante sem abrir não mexe em aberto nem na página', () => {
  let lista = upsertRecent([], { fp: fp(1), arquivo: pdf('um'), pagina: 7, paginas: 20, aberto: 100 });
  lista = addBook(lista, { fp: fp(1), arquivo: pdf('um-movido'), paginas: 20 }, new Set(), 500);
  assert.equal(lista[0].pagina, 7);
  assert.equal(lista[0].aberto, 100);
  assert.equal(lista[0].arquivo, pdf('um-movido'));
  lista = addBook(lista, { fp: fp(2), arquivo: pdf('novo'), paginas: 3, nome: 'Novo' }, new Set(), 900);
  assert.deepEqual(lista.map((r) => [r.nome, r.aberto, r.adicionado]), [['Novo', 0, 900], ['um', 100, 0]]);
  assert.deepEqual(addBook(lista, { fp: 'ruim', arquivo: pdf('x') }), lista);
});

test('leitor: capas só válidas e só de PDFs da Estante', () => {
  const capas = cleanCapas({ [fp(1).toUpperCase()]: 'data:image/jpeg;base64,AAAA', [fp(2)]: 'javascript:x', [fp(3)]: 'data:image/png;base64,AA==', ruim: 'data:image/png;base64,AA==' }, new Set([fp(1), fp(2)]));
  assert.deepEqual(Object.keys(capas), [fp(1)]);
  assert.deepEqual(cleanCapas(null), {});
});

test('leitor: coleções limpas (ids, nomes, sem repetidos)', () => {
  const cs = cleanColecoes([
    { id: 'c0000001', nome: '  Estudos  ', livros: [fp(1), fp(1).toUpperCase(), 'ruim', fp(2)] },
    { id: 'c0000002', nome: 'estudos' }, // mesmo nome
    { id: 'c0000001', nome: 'Outra' }, // mesmo id
    { id: '../x', nome: 'Ruim' },
    { id: 'c0000003', nome: '   ' },
    { id: 'c0000004', nome: 'Filosofia\n\tantiga', livros: 'lixo' },
    null,
  ]);
  assert.deepEqual(cs.map((c) => [c.id, c.nome, c.livros.length]), [['c0000001', 'Estudos', 2], ['c0000004', 'Filosofia antiga', 0]]);
  assert.deepEqual([...fpsEmColecoes(cs)], [fp(1), fp(2)]);
  assert.deepEqual(cleanColecoes('lixo'), []);
});

test('leitor: criar, renomear, pôr, tirar e apagar coleções', () => {
  const opts = { agora: 5, novoId: () => 'c1234567' };
  let r = editarColecoes([], { op: 'criar', nome: 'Estudos', livros: [fp(1)] }, opts);
  assert.equal(r.id, 'c1234567');
  let cs = r.colecoes;
  assert.deepEqual(cs, [{ id: 'c1234567', nome: 'Estudos', livros: [fp(1)], criada: 5 }]);
  assert.match(editarColecoes(cs, { op: 'criar', nome: 'ESTUDOS ' }).erro, /Já existe/);
  assert.match(editarColecoes(cs, { op: 'criar', nome: ' ' }).erro, /nome/);
  cs = editarColecoes(cs, { op: 'por', id: 'c1234567', fps: [fp(2), fp(1), 'ruim'] }).colecoes;
  assert.deepEqual(cs[0].livros, [fp(1), fp(2)]);
  cs = editarColecoes(cs, { op: 'por', id: 'c1234567', fps: [fp(1)], dentro: false }).colecoes;
  assert.deepEqual(cs[0].livros, [fp(2)]);
  r = editarColecoes(cs, { op: 'renomear', id: 'c1234567', nome: 'Estudos gerais' });
  assert.equal(r.colecoes[0].nome, 'Estudos gerais');
  cs = editarColecoes(r.colecoes, { op: 'criar', nome: 'Filosofia' }, { novoId: () => 'c7654321' }).colecoes;
  assert.match(editarColecoes(cs, { op: 'renomear', id: 'c7654321', nome: 'estudos gerais' }).erro, /Já existe/);
  assert.equal(editarColecoes(cs, { op: 'renomear', id: 'c7654321', nome: 'filosofia' }).colecoes[1].nome, 'filosofia');
  cs = editarColecoes(cs, { op: 'por', id: 'c7654321', fps: [fp(2)] }).colecoes;
  cs = editarColecoes(cs, { op: 'tirarDeTodas', fps: [fp(2)] }).colecoes;
  assert.deepEqual(cs.map((c) => c.livros), [[], []]);
  cs = editarColecoes(cs, { op: 'apagar', id: 'c1234567' }).colecoes;
  assert.deepEqual(cs.map((c) => c.nome), ['Filosofia']);
  assert.ok(editarColecoes(cs, { op: 'apagar', id: 'c0000000' }).erro);
  assert.ok(editarColecoes(cs, { op: 'formatar' }).erro);
  assert.equal(editarColecoes(cs, { op: 'formatar' }).colecoes, cs);
});
