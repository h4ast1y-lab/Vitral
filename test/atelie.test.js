const test = require('node:test');
const assert = require('node:assert/strict');
const { mdToHtml } = require('../ui/atelie/markdown');

test('ateliê: Markdown importado vira o HTML do editor', () => {
  assert.equal(mdToHtml('# Título\n\nUm **forte** e *leve*.'), '<h1>Título</h1><p>Um <strong>forte</strong> e <em>leve</em>.</p>');
  assert.equal(mdToHtml('#### Fundo'), '<h3>Fundo</h3>');
  assert.equal(mdToHtml('> citação'), '<blockquote><p>citação</p></blockquote>');
  assert.equal(mdToHtml('- a\n- b'), '<ul><li>a</li><li>b</li></ul>');
  assert.equal(mdToHtml('verso um  \nverso dois'), '<p>verso um<br>verso dois</p>');
  assert.equal(mdToHtml('[x](javascript:void)'), '<p>x</p>');
  assert.equal(mdToHtml('<script>'), '<p>&lt;script&gt;</p>');
  assert.equal(mdToHtml('---'), '<hr>');
});

const estudo = require('../ui/atelie/estudo');
const { livrosDaEstante, resumoDasAnotacoes } = require('../src/atelie/estudos');

test('ateliê: tipos e cadernos dos textos de estudo', () => {
  assert.equal(estudo.tipoOk('fichamento'), 'fichamento');
  assert.equal(estudo.tipoOk(undefined), 'texto'); // textos de antes
  assert.equal(estudo.nomeDoTipo('nota'), 'Anotação');
  assert.equal(estudo.limparCaderno('  Filosofia   antiga '), 'Filosofia antiga');
  assert.equal(estudo.limparCaderno('x'.repeat(80)).length, 60);
  const docs = [{ caderno: 'história' }, { caderno: 'História' }, { caderno: '' }, { caderno: 'Álgebra' }, {}];
  assert.deepEqual(estudo.cadernosDe(docs), [{ nome: 'Álgebra', n: 1 }, { nome: 'história', n: 2 }]);
  assert.ok(estudo.mesmoCaderno(' HISTÓRIA', 'história'));
  assert.equal(estudo.limparLivro({ fp: 'a/b', titulo: 'X' }), null);
  assert.deepEqual(estudo.limparLivro({ fp: 'f1', titulo: ' Livro ', autor: 'A', tipo: 'fisico' }), { fp: 'f1', titulo: 'Livro', autor: 'A', tipo: 'fisico' });
});

test('ateliê: modelos de texto novo', () => {
  const agora = new Date(2026, 0, 5).getTime();
  assert.equal(estudo.modeloHtml('nota', { agora }), '<h1>Anotação de 05/01/2026</h1><p><br></p>');
  const f = estudo.modeloHtml('fichamento', { livro: { fp: 'f1', titulo: 'A <Obra>', autor: 'Fulano' } });
  assert.match(f, /^<h1>Fichamento: A &lt;Obra&gt;<\/h1><p><strong>Autor:<\/strong> Fulano<\/p>/);
  assert.match(f, /<h2>Citações<\/h2>/);
  assert.match(estudo.modeloHtml('fichamento'), /Fichamento: título do livro/);
  assert.match(estudo.modeloHtml('resumo'), /<h2>Perguntas para revisar<\/h2><ol><li><br><\/li><\/ol>$/);
  assert.equal(estudo.modeloHtml('texto'), '<p><br></p>');
});

test('ateliê: grifos e notas do Leitor viram texto, sem repetir os já trazidos', () => {
  const anot = { grifos: [{ id: 'g1', pagina: 3, texto: 'um <grifo>' }, { id: 'g2', pagina: 9, texto: 'outro' }], notas: [{ id: 'n1', pagina: 4, texto: 'linha 1\nlinha 2' }] };
  const r = estudo.anotacoesHtml(anot, ['g2']);
  assert.deepEqual(r.ids, ['g1', 'n1']);
  assert.equal(r.grifos, 1);
  assert.equal(r.notas, 1);
  assert.equal(r.html, '<h2>Grifos do Leitor</h2><blockquote><p>“um &lt;grifo&gt;” (p. 3)</p></blockquote>'
    + '<h2>Notas do Leitor</h2><ul><li><strong>p. 4:</strong> linha 1<br>linha 2</li></ul>');
  assert.deepEqual(estudo.anotacoesHtml(anot, ['g1', 'g2', 'n1']), { html: '', ids: [], grifos: 0, notas: 0 });
  assert.equal(estudo.anotacoesHtml(null).html, '');
});

test('ateliê: anotações do Leitor em ordem de leitura, páginas a partir de 1', () => {
  const r = resumoDasAnotacoes({
    grifos: [
      { id: 'b', pagina: 2, texto: ' segundo ', rects: [{ y: 50 }] },
      { id: 'a', pagina: 2, texto: 'primeiro', rects: [{ y: 10 }] },
      { id: 'c', pagina: 0, texto: '' },
      { id: '../x', pagina: 1, texto: 'id ruim' },
    ],
    notas: [{ id: 'n', pagina: 0, texto: 'nota', y: 5 }, { id: 'm', pagina: -1, texto: 'fora' }],
  });
  assert.deepEqual(r, { grifos: [{ id: 'a', pagina: 3, texto: 'primeiro' }, { id: 'b', pagina: 3, texto: 'segundo' }], notas: [{ id: 'n', pagina: 1, texto: 'nota' }] });
  assert.deepEqual(resumoDasAnotacoes(null), { grifos: [], notas: [] });
});

test('ateliê: livros da Estante, os em leitura primeiro', () => {
  const ls = livrosDaEstante({
    recentes: [{ fp: 'aa11', nome: 'Zeta' }, { fp: 'bb22', nome: 'Alfa' }],
    fisicos: [{ id: 'f-1', titulo: 'Físico', autor: 'B', status: 'lendo' }, { id: 'f-2', titulo: '' }],
    fichas: { bb22: { autor: 'A' } },
  }, (r) => (r.fp === 'aa11' ? 'lendo' : 'concluido'));
  assert.deepEqual(ls.map((l) => [l.titulo, l.tipo, l.status, l.autor]), [
    ['Físico', 'fisico', 'lendo', 'B'], ['Zeta', 'pdf', 'lendo', ''], ['Alfa', 'pdf', 'concluido', 'A'],
  ]);
});
