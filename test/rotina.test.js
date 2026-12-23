const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const R = require('../src/rotina');

const textos = (dia) => dia.itens.map((it) => `${it.inicio}${it.fim ? `-${it.fim}` : ''}|${it.turno}|${it.texto}`);

// Uma semana de exemplo (genérica: a rotina de cada pessoa fica só no rotina.json dela).
const exemplo = () => {
  const semana = () => ({
    itens: [
      { inicio: '08:00', texto: 'Café' },
      { inicio: '09:00', fim: '11:00', texto: 'Estudo', detalhe: 'capítulo 2' },
      { inicio: '15:00', fim: '16:00', texto: 'Leitura' },
      { inicio: '20:00', texto: 'Jantar' },
    ],
    obs: '',
  });
  const dias = { 0: { itens: [{ turno: 'tarde', texto: 'Descanso' }], obs: 'Domingo livre.' } };
  for (let d = 1; d <= 6; d++) dias[d] = semana();
  return R.limpar({ nome: 'Rotina de exemplo', dias });
};

test('sem rotina gravada: a semana começa vazia, sem nada escrito no código', () => {
  const r = R.rotinaVazia();
  assert.equal(r.nome, 'Rotina');
  assert.deepEqual(Object.keys(r.dias), R.DIAS);
  for (const d of R.DIAS) assert.deepEqual(r.dias[d], { itens: [], obs: '' });
  assert.deepEqual(r.feitos, {});
});

test('limpar: turnos pela hora, ordem pela hora e ids próprios em cada dia', () => {
  const r = exemplo();
  assert.deepEqual(textos(r.dias['1']), ['08:00|manha|Café', '09:00-11:00|manha|Estudo', '15:00-16:00|tarde|Leitura', '20:00|noite|Jantar']);
  assert.deepEqual(textos(r.dias['0']), ['|tarde|Descanso']);
  assert.equal(r.dias['0'].obs, 'Domingo livre.');
  // Cada dia com os seus próprios ids: editar um não mexe nos outros.
  const ids = new Set(['1', '2', '3', '4', '5', '6'].flatMap((d) => r.dias[d].itens.map((it) => it.id)));
  assert.equal(ids.size, 6 * 4);
});

test('editar um dia não muda os outros; o detalhe se edita como o texto', () => {
  let r = exemplo();
  const estudo = r.dias['3'].itens[1];
  r = R.editar(r, { type: 'edit', dia: 3, id: estudo.id, texto: 'Estudo', detalhe: 'capítulo 3', fim: '10:30' }).rotina;
  assert.equal(r.dias['3'].itens[1].detalhe, 'capítulo 3');
  assert.equal(r.dias['3'].itens[1].fim, '10:30');
  assert.equal(r.dias['4'].itens[1].detalhe, 'capítulo 2');
  r = R.editar(r, { type: 'edit', dia: 3, id: estudo.id, detalhe: '' }).rotina;
  assert.equal(r.dias['3'].itens[1].detalhe, '');
  r = R.editar(r, { type: 'remove', dia: '6', id: r.dias['6'].itens[1].id }).rotina;
  assert.equal(r.dias['6'].itens.length, 3);
  assert.equal(r.dias['5'].itens.length, 4);
});

test('adicionar ordena pela hora; sem hora fica no turno, na ordem', () => {
  let r = R.limpar({});
  r = R.editar(r, { type: 'add', dia: 2, texto: 'Ler', turno: 'tarde' }).rotina;
  r = R.editar(r, { type: 'add', dia: 2, texto: 'Jantar', inicio: '19:00' }).rotina;
  r = R.editar(r, { type: 'add', dia: 2, texto: 'Café', inicio: '07:00', fim: '06:00' }).rotina;
  assert.deepEqual(textos(r.dias['2']), ['07:00|manha|Café', '19:00|noite|Jantar', '|tarde|Ler']);
  // Da noite para a manhã seguinte atravessa a meia-noite; fora disso, um fim antes do início sai.
  r = R.editar(r, { type: 'add', dia: 2, texto: 'Sono', inicio: '22:00', fim: '06:00' }).rotina;
  r = R.editar(r, { type: 'add', dia: 2, texto: 'Filme', inicio: '19:30', fim: '13:00' }).rotina;
  assert.deepEqual(textos(r.dias['2']), ['07:00|manha|Café', '19:00|noite|Jantar', '19:30|noite|Filme', '22:00-06:00|noite|Sono', '|tarde|Ler']);
  assert.ok(R.editar(r, { type: 'add', dia: 2, texto: '   ' }).erro);
  assert.ok(R.editar(r, { type: 'add', dia: 9, texto: 'x' }).erro);
  assert.ok(R.editar(r, { type: 'edit', dia: 2, id: r.dias['2'].itens[0].id, texto: '' }).erro);
});

test('feito vale só para a data; amanhã começa de novo', () => {
  let r = exemplo();
  const quinta = '2026-12-10'; // quinta-feira
  const id = r.dias['4'].itens[0].id;
  r = R.editar(r, { type: 'toggle', data: quinta, id }).rotina;
  assert.equal(R.doDia(r, quinta).itens[0].feito, true);
  assert.equal(R.doDia(r, quinta).nome, 'Quinta');
  assert.equal(R.doDia(r, '2026-12-17').itens[0].feito, false, 'na outra quinta não está feito');
  assert.ok(R.editar(r, { type: 'toggle', data: quinta, id: r.dias['5'].itens[0].id }).erro, 'item de outro dia');
  r = R.editar(r, { type: 'toggle', data: quinta, id }).rotina;
  assert.deepEqual(r.feitos, {});
  // Data que não existe (o V8 leria 30/02 como 2 de março).
  assert.ok(R.editar(r, { type: 'toggle', data: '2026-02-30', id }).erro);
  // Feitos antigos somem.
  assert.deepEqual(Object.keys(R.limpar({ feitos: { '2026-01-01': ['a'], '2026-12-09': ['b'] } }, '2026-12-10').feitos), ['2026-12-09']);
});

test('copiar a lista de um dia para outros, com ids novos', () => {
  let r = exemplo();
  r = R.editar(r, { type: 'copiar', de: '1', para: ['0', '1'] }).rotina;
  assert.deepEqual(textos(r.dias['0']), textos(r.dias['1']));
  assert.ok(r.dias['0'].itens.every((it, i) => it.id !== r.dias['1'].itens[i].id));
  assert.ok(R.editar(r, { type: 'copiar', de: '1', para: [] }).erro);
});

test('arquivo: sem rotina.json começa vazia; com arquivo, guarda o que havia', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rotina-'));
  const file = path.join(dir, 'rotina.json');
  const hoje = () => new Date(2026, 11, 10, 9);
  const a = R.createRotina({ file, hoje });
  assert.equal(a.get().hoje.nome, 'Quinta');
  assert.equal(a.get().hoje.itens.length, 0);
  assert.ok(fs.existsSync(file));
  assert.equal(a.update({ type: 'add', dia: 4, texto: 'Estudo', inicio: '09:00' }).ok, true);
  const id = a.get().dias['4'].itens[0].id;
  assert.equal(a.update({ type: 'toggle', data: '2026-12-10', id }).ok, true);
  assert.equal(a.update({ type: 'obs', dia: 4, texto: 'Dia de sol' }).ok, true);
  const b = R.createRotina({ file, hoje });
  assert.equal(b.get().hoje.itens[0].feito, true);
  assert.equal(b.get().hoje.obs, 'Dia de sol');
  assert.equal(b.get('2026-12-13').hoje.nome, 'Domingo');
  // Uma rotina já gravada abre como está, com o nome dela.
  const c = path.join(dir, 'c.json');
  fs.writeFileSync(c, JSON.stringify(exemplo()));
  const rc = R.createRotina({ file: c, hoje }).get();
  assert.equal(rc.nome, 'Rotina de exemplo');
  assert.deepEqual(textos(rc.dias['2']), textos(exemplo().dias['2']));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('arquivo que existe mas não abre não é trocado pela semana vazia ao abrir', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rotina-'));
  const file = path.join(dir, 'rotina.json');
  fs.writeFileSync(file, '{"dias": {"1": {"itens": [');
  const r = R.createRotina({ file });
  assert.equal(r.get().dias['1'].itens.length, 0, 'mostra a semana vazia');
  assert.equal(fs.readFileSync(file, 'utf8'), '{"dias": {"1": {"itens": [', 'o arquivo ficou como estava');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('rotina.json mudado por fora: o Vitral aberto lê de novo e não grava a cópia velha por cima', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rotina-'));
  const file = path.join(dir, 'rotina.json');
  const hoje = () => new Date(2026, 11, 10, 9);
  const velha = R.limpar({ nome: 'Velha', dias: { 4: { itens: [{ inicio: '08:00', texto: 'Antes' }] } } });
  fs.writeFileSync(file, JSON.stringify(velha));
  const aberto = R.createRotina({ file, hoje });
  assert.equal(aberto.get().dias['4'].itens.length, 1);
  // Outro programa grava uma rotina nova enquanto o Vitral está aberto.
  const nova = R.limpar({ nome: 'Nova', dias: { 4: { itens: [{ inicio: '06:00', texto: 'Acordar' }, { inicio: '22:00', fim: '06:00', texto: 'Sono' }] } } });
  fs.writeFileSync(file, JSON.stringify(nova));
  fs.utimesSync(file, new Date(), new Date(Date.now() + 5000));
  assert.equal(aberto.get().nome, 'Nova', 'mostra a do disco');
  assert.deepEqual(textos(aberto.get().dias['4']), ['06:00|manha|Acordar', '22:00-06:00|noite|Sono']);
  // Um item da tela velha já não existe: a mudança é recusada e o arquivo continua o novo.
  const idVelho = velha.dias['4'].itens[0].id;
  assert.equal(aberto.update({ type: 'toggle', data: '2026-12-10', id: idVelho }).ok, false);
  // Uma mudança feita depois parte da rotina nova, não da velha.
  assert.equal(aberto.update({ type: 'obs', dia: 4, texto: 'ok' }).ok, true);
  const gravada = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(gravada.nome, 'Nova');
  assert.equal(gravada.dias['4'].itens.length, 2);
  assert.equal(gravada.dias['4'].obs, 'ok');
  // Um arquivo estragado por fora não apaga a rotina da memória.
  fs.writeFileSync(file, '{"dias": [');
  fs.utimesSync(file, new Date(), new Date(Date.now() + 10000));
  assert.equal(aberto.get().dias['4'].itens.length, 2);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('limpar: dois itens com o mesmo id no dia não somem (o segundo ganha id novo)', () => {
  const r = R.limpar({ dias: { 1: { itens: [
    { id: 'igual', inicio: '08:00', texto: 'Estudo' },
    { id: 'igual', inicio: '09:00', texto: 'Leitura' },
  ] } } });
  assert.deepStrictEqual(r.dias[1].itens.map((it) => it.texto), ['Estudo', 'Leitura']);
  const ids = r.dias[1].itens.map((it) => it.id);
  assert.strictEqual(new Set(ids).size, 2);
  assert.ok(ids.includes('igual'));
});

test('sem conseguir gravar, a mudança fica na memória e o bloco continua funcionando', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rotina-'));
  const file = path.join(dir, 'dados', 'rotina.json');
  fs.writeFileSync(path.dirname(file), 'um arquivo no lugar da pasta'); // gravar falha
  const erro = console.error;
  console.error = () => {};
  try {
    const r = R.createRotina({ file, hoje: () => new Date(2026, 11, 10, 9) });
    assert.equal(r.get().dias['4'].itens.length, 0);
    assert.equal(r.update({ type: 'add', dia: 4, texto: 'Exemplo' }).ok, true);
    assert.equal(r.get().dias['4'].itens.length, 1);
    // Voltou a dar para gravar: a próxima mudança leva tudo para o disco.
    fs.rmSync(path.dirname(file));
    assert.equal(r.update({ type: 'obs', dia: 4, texto: 'ok' }).ok, true);
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).dias['4'].itens.length, 1);
  } finally {
    console.error = erro;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
