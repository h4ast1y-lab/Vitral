import test from 'node:test';
import assert from 'node:assert/strict';
import { lerLinha, escreverLinha, faixa } from '../ui/desktop/lib/rotinaTexto.mjs';

test('rotina: ler a hora escrita no começo da linha', () => {
  assert.deepEqual(lerLinha('8:00-10:00 Estudo'), { inicio: '08:00', fim: '10:00', texto: 'Estudo', detalhe: '' });
  assert.deepEqual(lerLinha('10:30 – 11:00 Música'), { inicio: '10:30', fim: '11:00', texto: 'Música', detalhe: '' });
  assert.deepEqual(lerLinha('15h Leitura'), { inicio: '15:00', fim: '', texto: 'Leitura', detalhe: '' });
  assert.deepEqual(lerLinha('7h30 Exercício'), { inicio: '07:30', fim: '', texto: 'Exercício', detalhe: '' });
  assert.deepEqual(lerLinha('13:00 até 14:30 Projeto'), { inicio: '13:00', fim: '14:30', texto: 'Projeto', detalhe: '' });
  assert.deepEqual(lerLinha('8h às 10h Estudo'), { inicio: '08:00', fim: '10:00', texto: 'Estudo', detalhe: '' });
  assert.deepEqual(lerLinha('7h assistir aula'), { inicio: '07:00', fim: '', texto: 'assistir aula', detalhe: '' });
  assert.deepEqual(lerLinha('  Ler um livro '), { inicio: '', fim: '', texto: 'Ler um livro', detalhe: '' });
  // Número que não é hora fica no texto.
  assert.deepEqual(lerLinha('25:00 algo'), { inicio: '', fim: '', texto: '25:00 algo', detalhe: '' });
  assert.deepEqual(lerLinha('3 capítulos do livro'), { inicio: '', fim: '', texto: '3 capítulos do livro', detalhe: '' });
});

test('rotina: escrever a linha de volta e a faixa de horário', () => {
  const it = { inicio: '08:00', fim: '10:00', texto: 'Estudo', detalhe: '' };
  assert.equal(escreverLinha(it), '08:00-10:00 Estudo');
  assert.deepEqual(lerLinha(escreverLinha(it)), it);
  assert.equal(faixa(it), '08:00 – 10:00');
  assert.equal(faixa({ inicio: '07:30', fim: '', texto: 'x' }), '07:30');
  assert.equal(escreverLinha({ inicio: '', fim: '', texto: 'Leitura' }), 'Leitura');
});

test('rotina: o detalhe vem depois do travessão ou da barra', async () => {
  const { lerLinha, escreverLinha } = await import('../ui/desktop/lib/rotinaTexto.mjs');
  assert.deepEqual(lerLinha('8:00-10:00 Estudo — capítulo 2 + exercícios'), { inicio: '08:00', fim: '10:00', texto: 'Estudo', detalhe: 'capítulo 2 + exercícios' });
  assert.deepEqual(lerLinha('Leitura | cap. 5'), { inicio: '', fim: '', texto: 'Leitura', detalhe: 'cap. 5' });
  // Hífen dentro do texto não separa.
  assert.deepEqual(lerLinha('Revisão pré-prova'), { inicio: '', fim: '', texto: 'Revisão pré-prova', detalhe: '' });
  const it = { inicio: '16:10', fim: '16:40', texto: 'Revisão', detalhe: 'resumo' };
  assert.deepEqual(lerLinha(escreverLinha(it)), it);
});

test('rotina: o item de agora e o próximo', async () => {
  const { agoraNa, duracao } = await import('../ui/desktop/lib/rotinaTexto.mjs');
  const itens = [
    { id: 'a', inicio: '08:00', fim: '' },
    { id: 'b', inicio: '08:30', fim: '09:00' },
    { id: 'c', inicio: '09:00', fim: '11:00' },
    { id: 'd', inicio: '11:20', fim: '11:50' },
    { id: 'e', inicio: '', fim: '' },
  ];
  const m = (h, mm = 0) => h * 60 + mm;
  assert.equal(agoraNa(itens, m(8, 10)).atual.id, 'a', 'sem fim, vai até o seguinte');
  assert.equal(agoraNa(itens, m(8, 10)).fim, m(8, 30));
  assert.equal(agoraNa(itens, m(9)).atual.id, 'c');
  const intervalo = agoraNa(itens, m(11, 5));
  assert.equal(intervalo.atual, null, 'entre 11:00 e 11:20 não há item');
  assert.equal(intervalo.proximo.id, 'd');
  assert.equal(agoraNa(itens, m(7)).proximo.id, 'a');
  assert.deepEqual(agoraNa(itens, m(23)), { atual: null, inicio: null, fim: null, proximo: null });
  // O último, sem fim, não passa da meia-noite.
  assert.equal(agoraNa([{ id: 'n', inicio: '23:30', fim: '' }], m(23, 45)).fim, m(24));
  // Sono das 22:00 às 06:00: à noite falta até as 6 do dia seguinte; de madrugada vem do dia anterior.
  const dia = [{ id: 'j', inicio: '19:00', fim: '20:00' }, { id: 's', inicio: '22:00', fim: '06:00' }];
  assert.deepEqual(agoraNa(dia, m(23)), { atual: dia[1], inicio: m(22), fim: m(30), proximo: null });
  const madrugada = agoraNa([{ id: 'c', inicio: '06:00', fim: '' }], m(2), dia);
  assert.equal(madrugada.atual.id, 's');
  assert.equal(madrugada.fim - m(2), 4 * 60, 'faltam 4 h');
  assert.equal(madrugada.inicio, m(-2));
  assert.equal(madrugada.proximo.id, 'c');
  assert.equal(agoraNa([{ id: 'c', inicio: '06:00', fim: '' }], m(6, 30), dia).atual.id, 'c', 'depois das 6 o sono de ontem acabou');
  assert.equal(duracao(40), '40 min');
  assert.equal(duracao(60), '1 h');
  assert.equal(duracao(75), '1 h 15');
});
