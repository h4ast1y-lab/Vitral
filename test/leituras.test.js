const test = require('node:test');
const assert = require('node:assert');
const L = require('../src/leitor/leituras');
const { cleanColecoes, editarColecoes, cleanCapas } = require('../src/leitor/dados');

const fp = (n) => n.toString(16).padStart(32, '0');
const ids = (p = 'fis-') => { let n = 0; return () => `${p}teste${String(++n).padStart(3, '0')}`; };
const ms = (dia, hora = '20:00') => new Date(`${dia}T${hora}:00`).getTime();

test('físicos: criar com título, autor e total; sem título não entra', () => {
  const novoId = ids();
  let r = L.editarFisicos([], { op: 'criar', titulo: '  Livro   de Exemplo ', autor: 'Autora Exemplo', paginas: '336' }, { agora: 5, novoId });
  assert.equal(r.erro, undefined);
  assert.deepEqual(r.fisicos[0], { id: 'fis-teste001', titulo: 'Livro de Exemplo', autor: 'Autora Exemplo', paginas: 336, pagina: 0, status: 'quero', notas: '', adicionado: 5, lido: 0 });
  const sem = L.editarFisicos(r.fisicos, { op: 'criar', titulo: '   ' }, { novoId });
  assert.ok(sem.erro);
  assert.equal(sem.fisicos, r.fisicos);
  // Já começado: entra como "lendo".
  r = L.editarFisicos(r.fisicos, { op: 'criar', titulo: 'Outro livro', pagina: 40 }, { agora: 9, novoId });
  assert.equal(r.fisicos[0].status, 'lendo');
  assert.equal(r.fisicos[0].pagina, 40);
});

test('físicos: andar de página muda o status sozinho, a não ser que a pessoa escolha', () => {
  const novoId = ids();
  let { fisicos } = L.editarFisicos([], { op: 'criar', titulo: 'Livro grosso', paginas: 328 }, { agora: 1, novoId });
  const id = fisicos[0].id;
  fisicos = L.editarFisicos(fisicos, { op: 'mudar', id, pagina: 12 }, { agora: 2 }).fisicos;
  assert.equal(fisicos[0].status, 'lendo');
  assert.equal(fisicos[0].lido, 2);
  fisicos = L.editarFisicos(fisicos, { op: 'mudar', id, pagina: 999 }, { agora: 3 }).fisicos;
  assert.equal(fisicos[0].pagina, 328, 'não passa do total');
  assert.equal(fisicos[0].status, 'concluido');
  fisicos = L.editarFisicos(fisicos, { op: 'mudar', id, pagina: 100, status: 'pausado' }, { agora: 4 }).fisicos;
  assert.equal(fisicos[0].status, 'pausado');
  fisicos = L.editarFisicos(fisicos, { op: 'mudar', id, notas: 'Capítulo III' }).fisicos;
  assert.equal(fisicos[0].notas, 'Capítulo III');
  assert.equal(fisicos[0].pagina, 100, 'mudar as notas não mexe na página');
  assert.ok(L.editarFisicos(fisicos, { op: 'mudar', id: 'fis-naoexiste', titulo: 'x' }).erro);
  assert.equal(L.editarFisicos(fisicos, { op: 'apagar', id }).fisicos.length, 0);
});

test('físicos: lixo é descartado e ids repetidos ficam de fora', () => {
  const lista = L.cleanFisicos([
    { id: 'fis-abc123', titulo: 'Livro de Exemplo', status: 'inventado', pagina: -3 },
    { id: 'fis-abc123', titulo: 'Repetido' },
    { id: '../x', titulo: 'Ruim' },
    { id: 'fis-def456' },
    null,
  ]);
  assert.equal(lista.length, 1);
  assert.equal(lista[0].status, 'quero');
  assert.equal(lista[0].pagina, 0);
  assert.equal(L.cleanFisicos('lixo').length, 0);
});

test('físicos entram em coleções e têm capa, como os PDFs', () => {
  const capa = 'data:image/jpeg;base64,AAAA';
  const col = cleanColecoes([{ id: 'cabc1234', nome: 'Estudos', livros: [fp(1), 'fis-livro01', 'fis-../x'] }]);
  assert.deepEqual(col[0].livros, [fp(1), 'fis-livro01']);
  const r = editarColecoes(col, { op: 'por', id: 'cabc1234', fps: ['fis-livro02'], dentro: true });
  assert.deepEqual(r.colecoes[0].livros, [fp(1), 'fis-livro01', 'fis-livro02']);
  assert.deepEqual(Object.keys(cleanCapas({ 'fis-livro01': capa, 'fis-sem': capa, lixo: capa }, new Set(['fis-livro01']))), ['fis-livro01']);
});

test('fichas dos PDFs: só o que tem conteúdo, só PDFs da estante; status automático', () => {
  const fichas = L.cleanFichas({ [fp(1).toUpperCase()]: { status: 'pausado', autor: ' Autor Exemplo ' }, [fp(2)]: { status: '' }, [fp(3)]: { notas: 'oi' }, 'fis-a12345': { status: 'lendo' } }, new Set([fp(1), fp(2)]));
  assert.deepEqual(fichas, { [fp(1)]: { status: 'pausado', autor: 'Autor Exemplo', notas: '' } });
  assert.equal(L.statusDoPdf({ aberto: 0 }, null), 'quero');
  assert.equal(L.statusDoPdf({ aberto: 5, progresso: 0.3, paginas: 100 }, {}), 'lendo');
  assert.equal(L.statusDoPdf({ aberto: 5, progresso: 1, paginas: 100 }, {}), 'concluido');
  assert.equal(L.statusDoPdf({ aberto: 5, progresso: 1, paginas: 100 }, { status: 'lendo' }), 'lendo');
});

test('cronômetro: pausar, retomar e parar dão o tempo certo', () => {
  const t0 = ms('2026-12-10', '20:00');
  let c = L.iniciar('fis-livro09', t0, 12);
  assert.equal(L.decorrido(c, t0 + 10 * 60000), 600);
  c = L.pausar(c, t0 + 10 * 60000);
  assert.equal(L.decorrido(c, t0 + 60 * 60000), 600, 'pausado não conta');
  c = L.retomar(c, t0 + 60 * 60000);
  const s = L.encerrar(c, t0 + 75 * 60000, { ate: 30 }, () => 'steste01');
  assert.deepEqual(s, { id: 'steste01', livro: 'fis-livro09', inicio: t0, seg: 1500, de: 12, ate: 30 });
  // Menos de um minuto, sem correção: não vira sessão.
  assert.equal(L.encerrar(L.iniciar(fp(1), t0), t0 + 30000), null);
  // Corrigido à mão vale, até o limite de uma sessão.
  assert.equal(L.encerrar(L.iniciar(fp(1), t0), t0 + 30000, { seg: 45 * 60 }, () => 'steste02').seg, 2700);
  assert.equal(L.encerrar(L.iniciar(fp(1), t0), t0 + 3 * 86400000, {}, () => 'steste03').seg, L.MAX_SESSAO_SEG);
  // Cronômetro guardado no disco: lixo vira nada; um "desde" no futuro não conta.
  assert.equal(L.cleanCronometro({ livro: 'x', inicio: 1 }), null);
  assert.equal(L.cleanCronometro({ livro: fp(1), inicio: t0, desde: t0 + 999999 }, t0 + 1000).desde, t0 + 1000);
});

test('sessão registrada à mão cai no dia escolhido', () => {
  const s = L.sessaoManual({ livro: 'fis-livro02', dia: '2026-12-09', minutos: 25, ate: 40 }, () => 'steste04');
  assert.equal(L.diaDe(s.inicio), '2026-12-09');
  assert.equal(s.seg, 1500);
  assert.equal(s.manual, true);
  assert.equal(L.sessaoManual({ livro: 'fis-livro02', dia: 'ontem', minutos: 25 }), null);
  assert.equal(L.sessaoManual({ livro: 'fis-livro02', dia: '2026-12-09', minutos: 0 }), null);
  assert.equal(L.sessaoManual({ livro: '../x', dia: '2026-12-09', minutos: 5 }), null);
  // Dia que não existe (o V8 leria 30/02 como 2 de março).
  assert.equal(L.sessaoManual({ livro: 'fis-livro02', dia: '2026-02-30', minutos: 5 }), null);
  assert.equal(L.isDia('2026-02-28'), true);
});

test('totais: por livro, por dia, hoje, semana e sequência de dias', () => {
  const s = (id, livro, dia, min, hora) => ({ id: `s${id}`, livro, inicio: ms(dia, hora), seg: min * 60 });
  const sessoes = L.cleanSessoes([
    s('teste10', 'fis-livro09', '2026-12-10', 30, '21:00'),
    s('teste11', fp(1), '2026-12-10', 15, '08:00'),
    s('teste12', 'fis-livro09', '2026-12-09', 20),
    s('teste13', 'fis-livro09', '2026-12-08', 10),
    s('teste14', 'fis-livro09', '2026-12-01', 60), // fora da semana; quebra a sequência
    s('teste14', 'fis-livro09', '2026-12-02', 60), // id repetido: fica de fora
    { id: 'steste15', livro: 'fis-livro09', inicio: 0, seg: 60 },
  ]);
  assert.equal(sessoes.length, 5);
  assert.equal(sessoes[0].id, 'steste14', 'mais antiga primeiro');
  const t = L.totais(sessoes, ms('2026-12-10', '22:00'), { dias: 3 });
  assert.equal(t.porLivro['fis-livro09'], 120 * 60);
  assert.equal(t.porLivro[fp(1)], 15 * 60);
  assert.equal(t.porDia['2026-12-10'], 45 * 60);
  assert.equal(t.hoje, 45 * 60);
  assert.equal(t.semana, 75 * 60);
  assert.equal(t.total, 135 * 60);
  assert.equal(t.sequencia, 3);
  assert.deepEqual(t.ultimos.map((d) => [d.dia, d.seg / 60]), [['2026-12-08', 10], ['2026-12-09', 20], ['2026-12-10', 45]]);
  // Hoje ainda sem leitura: a sequência conta a partir de ontem.
  assert.equal(L.totais(sessoes, ms('2026-12-11', '09:00')).sequencia, 3);
  assert.equal(L.totais(sessoes, ms('2026-12-12', '09:00')).sequencia, 0);
});

test('meta do dia em minutos, com limite', () => {
  assert.deepEqual(L.cleanMeta({ minutosDia: '30' }), { minutosDia: 30 });
  assert.deepEqual(L.cleanMeta({ minutosDia: -5 }), { minutosDia: 0 });
  assert.deepEqual(L.cleanMeta(null), { minutosDia: 0 });
});

test('livro que sai da Estante com o cronômetro rodando: o tempo lido vira sessão (apagar físico = esquecer)', () => {
  const t0 = new Date('2026-03-01T10:00:00').getTime();
  const c = L.iniciar('fis-exemplo01', t0);
  const r = L.pararSeFor(c, 'fis-exemplo01', t0 + 40 * 60000, 55, () => 'steste09');
  assert.equal(r.cronometro, null);
  assert.equal(r.sessao.livro, 'fis-exemplo01');
  assert.equal(r.sessao.seg, 2400);
  assert.equal(r.sessao.ate, 55);
  const outro = L.pararSeFor(c, 'fis-outro001', t0 + 40 * 60000, 1);
  assert.equal(outro.cronometro, c, 'cronômetro de outro livro continua');
  assert.equal(outro.sessao, null);
  assert.deepEqual(L.pararSeFor(null, 'fis-exemplo01', t0, 1), { cronometro: null, sessao: null });
});
