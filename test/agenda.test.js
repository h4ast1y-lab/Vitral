const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ag = require('../src/agenda');

const item = (over) => ({ id: 'x', kind: 'lembrete', date: '2026-01-31', text: 't', time: '09:00', repeat: 'nao', doneOn: [], notifiedOn: [], created: 0, ...over });

test('datas e horas válidas', () => {
  assert.equal(ag.isDate('2026-12-04'), true);
  assert.equal(ag.isDate('2026-02-30'), false);
  assert.equal(ag.isDate('2026-2-3'), false);
  assert.equal(ag.isTime('23:59'), true);
  assert.equal(ag.isTime('24:00'), false);
  assert.equal(ag.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(ag.addDays('2026-03-01', -1), '2026-02-28');
});

test('repetições', () => {
  const sem = item({ date: '2026-12-04', repeat: 'semana' }); // sexta
  assert.equal(ag.occursOn(sem, '2026-12-11'), true);
  assert.equal(ag.occursOn(sem, '2026-12-12'), false);
  assert.equal(ag.occursOn(sem, '2026-11-27'), false, 'não volta para antes do começo');

  const mes = item({ date: '2026-01-31', repeat: 'mes' });
  assert.equal(ag.occursOn(mes, '2026-02-28'), true, 'dia 31 cai no último dia de fevereiro');
  assert.equal(ag.occursOn(mes, '2026-03-31'), true);
  assert.equal(ag.occursOn(mes, '2026-04-30'), true);
  assert.equal(ag.occursOn(mes, '2026-04-29'), false);

  const ano = item({ date: '2024-02-29', repeat: 'ano' });
  assert.equal(ag.occursOn(ano, '2025-02-28'), true);
  assert.equal(ag.occursOn(ano, '2028-02-29'), true);
  assert.equal(ag.occursOn(ano, '2028-02-28'), false);

  assert.equal(ag.occursOn(item({ repeat: 'nao' }), '2026-02-28'), false);
});

test('adicionar valida tipo, data, texto e hora', () => {
  const s = ag.emptyState();
  assert.equal(ag.apply(s, { type: 'add', kind: 'lembrete', date: '2026-12-04', text: 'Dentista' }).ok, false, 'lembrete sem hora');
  assert.equal(ag.apply(s, { type: 'add', kind: 'tarefa', date: '2026-12-04', text: '   ' }).ok, false);
  assert.equal(ag.apply(s, { type: 'add', kind: 'tarefa', date: '04/12/2026', text: 'x' }).ok, false);
  assert.equal(ag.apply(s, { type: 'add', kind: 'evento', date: '2026-12-04', text: 'x' }).ok, false);
  const r = ag.apply(s, { type: 'add', kind: 'nota', date: '2026-12-04', text: '  linha 1\r\nlinha 2 ', time: '10:00' });
  assert.equal(r.ok, true);
  assert.equal(s.items[0].text, 'linha 1\nlinha 2');
  assert.equal(s.items[0].time, '', 'nota não tem hora');
});

test('dia: lembretes pela hora, tarefas por fazer primeiro, notas no fim', () => {
  const s = ag.emptyState();
  const add = (kind, text, time = '', created = 0) => ag.apply(s, { type: 'add', kind, date: '2026-12-04', text, time }, created).id;
  add('nota', 'n', '', 1);
  const t1 = add('tarefa', 'feita', '08:00', 2);
  add('tarefa', 'sem hora', '', 3);
  add('tarefa', 'às 9', '09:00', 4);
  add('lembrete', 'tarde', '15:00', 5);
  add('lembrete', 'manhã', '07:30', 6);
  ag.apply(s, { type: 'toggle', id: t1, date: '2026-12-04' });
  assert.deepEqual(ag.itemsOn(s, '2026-12-04').map((i) => i.text), ['manhã', 'tarde', 'às 9', 'sem hora', 'feita', 'n']);
});

test('tarefa que se repete é marcada um dia por vez', () => {
  const s = ag.emptyState();
  const { id } = ag.apply(s, { type: 'add', kind: 'tarefa', date: '2026-12-01', text: 'Academia', repeat: 'semana' });
  assert.equal(ag.apply(s, { type: 'toggle', id, date: '2026-12-02' }).ok, false, 'não acontece nesse dia');
  ag.apply(s, { type: 'toggle', id, date: '2026-12-08' });
  assert.equal(ag.itemsOn(s, '2026-12-08')[0].done, true);
  assert.equal(ag.itemsOn(s, '2026-12-15')[0].done, false);
  ag.apply(s, { type: 'toggle', id, date: '2026-12-08' });
  assert.equal(ag.itemsOn(s, '2026-12-08')[0].done, false);
});

test('range devolve só os dias com algo, com a cor do dia', () => {
  const s = ag.emptyState();
  ag.apply(s, { type: 'add', kind: 'lembrete', date: '2026-12-01', text: 'Conta', time: '10:00', repeat: 'semana' });
  ag.apply(s, { type: 'mark', date: '2026-12-25', color: 'vermelho' });
  assert.equal(ag.apply(s, { type: 'mark', date: '2026-12-25', color: 'dourado' }).ok, false);
  const r = ag.range(s, '2026-12-01', '2026-12-31');
  assert.deepEqual(Object.keys(r), ['2026-12-01', '2026-12-08', '2026-12-15', '2026-12-22', '2026-12-25', '2026-12-29']);
  assert.equal(r['2026-12-25'].mark, 'vermelho');
  assert.deepEqual(r['2026-12-25'].items, []);
  ag.apply(s, { type: 'mark', date: '2026-12-25', color: null });
  assert.equal(ag.range(s, '2026-12-25', '2026-12-25')['2026-12-25'], undefined);
  assert.deepEqual(ag.range(s, '2026-12-31', '2026-12-01'), {});
});

test('editar e apagar', () => {
  const s = ag.emptyState();
  const { id } = ag.apply(s, { type: 'add', kind: 'lembrete', date: '2026-12-04', text: 'a', time: '10:00' });
  s.items[0].notifiedOn = ['2026-12-04'];
  assert.equal(ag.apply(s, { type: 'edit', id, time: '' }).ok, false, 'lembrete não fica sem hora');
  assert.equal(ag.apply(s, { type: 'edit', id, text: 'b', time: '11:00', repeat: 'mes' }).ok, true);
  assert.deepEqual([s.items[0].text, s.items[0].time, s.items[0].repeat, s.items[0].notifiedOn], ['b', '11:00', 'mes', []]);
  assert.equal(ag.apply(s, { type: 'remove', id }).ok, true);
  assert.equal(ag.apply(s, { type: 'remove', id }).ok, false);
});

test('lembretes vencidos: na hora, atrasado até 6 h, uma vez por dia', () => {
  const s = ag.emptyState();
  ag.apply(s, { type: 'add', kind: 'lembrete', date: '2026-12-04', text: 'Remédio', time: '22:00', repeat: 'semana' });
  ag.apply(s, { type: 'add', kind: 'lembrete', date: '2026-12-04', text: 'Futuro', time: '23:00' });
  ag.apply(s, { type: 'add', kind: 'tarefa', date: '2026-12-04', text: 'Tarefa com hora', time: '21:00' });
  const at = (iso, hh, mm) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d, hh, mm); };

  assert.deepEqual(ag.dueReminders(s, at('2026-12-04', 21, 59)), []);
  const due = ag.dueReminders(s, at('2026-12-04', 22, 1));
  assert.deepEqual(due.map((d) => [d.text, d.day, d.late]), [['Remédio', '2026-12-04', false]]);
  ag.markNotified(s, due[0].id, due[0].day);
  assert.deepEqual(ag.dueReminders(s, at('2026-12-04', 22, 2)).map((d) => d.text), []);

  // Na semana seguinte, o PC ligou 1 hora depois (passa da meia-noite): avisa atrasado.
  const late = ag.dueReminders(s, at('2026-12-11', 23, 30)).filter((d) => d.text === 'Remédio');
  assert.deepEqual(late.map((d) => [d.day, d.late]), [['2026-12-11', true]]);
  // Mais de 6 horas depois, não avisa mais.
  assert.deepEqual(ag.dueReminders(s, at('2026-12-12', 5, 0)).filter((d) => d.text === 'Remédio'), []);
});

test('arquivo: grava, lê de volta e ignora o que estiver estragado', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vitral-agenda-'));
  const file = path.join(dir, 'agenda.json');
  let changes = 0;
  const a = ag.createAgenda({ file, onChange: () => changes++ });
  a.update({ type: 'add', kind: 'tarefa', date: '2026-12-04', text: 'Comprar pão', time: '08:00' });
  a.update({ type: 'add', kind: 'tarefa', date: 'ontem', text: 'x' });
  assert.equal(changes, 1, 'pedido inválido não grava');
  const b = ag.createAgenda({ file });
  assert.equal(b.range('2026-12-04', '2026-12-04')['2026-12-04'].items[0].text, 'Comprar pão');

  fs.writeFileSync(file, JSON.stringify({ items: [{ id: 1 }, item({ id: 'ok', time: '99:99', repeat: 'sempre' })], marks: { 'x': 'azul', '2026-12-04': 'azul' } }));
  const st = ag.load(file);
  assert.deepEqual(st.items.map((i) => [i.id, i.time, i.repeat]), [['ok', '', 'nao']]);
  assert.deepEqual(st.marks, { '2026-12-04': 'azul' });
  fs.writeFileSync(file, '{ quebrado');
  assert.deepEqual(ag.load(file), ag.emptyState());
});

test('arquivo estragado não apaga a agenda', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agenda-'));
  const file = path.join(dir, 'agenda.json');
  const a = ag.createAgenda({ file });
  assert.equal(a.update({ type: 'add', kind: 'tarefa', date: '2026-12-27', text: 'dia 27' }).ok, true);
  assert.equal(a.update({ type: 'add', kind: 'tarefa', date: '2026-12-28', text: 'dia 28' }).ok, true);
  assert.ok(fs.existsSync(`${file}.bak`), 'cópia de segurança criada');

  fs.writeFileSync(file, ''); // PC desligou no meio da gravação
  const b = ag.createAgenda({ file });
  const dias = Object.keys(b.range('2026-12-01', '2026-12-31'));
  assert.ok(dias.includes('2026-12-27'), 'recuperou pela cópia');
  assert.ok(fs.readdirSync(dir).some((f) => f.includes('.estragado-')), 'guardou o arquivo estragado');

  b.update({ type: 'add', kind: 'nota', date: '2026-12-30', text: 'nova' });
  const c = ag.load(file);
  assert.ok(c.items.some((it) => it.text === 'dia 27'), 'gravar de novo não perde o dia 27');
});

test('tarefas do dia: turno, pendentes e levar para hoje', () => {
  const st = ag.emptyState();
  const a = ag.apply(st, { type: 'add', kind: 'tarefa', date: '2026-12-05', text: 'Ler', turno: 'manha' }, 1);
  const b = ag.apply(st, { type: 'add', kind: 'tarefa', date: '2026-12-04', text: 'Caminhar', turno: 'noite' }, 2);
  const c = ag.apply(st, { type: 'add', kind: 'tarefa', date: '2026-12-05', text: 'Feita' }, 3);
  ag.apply(st, { type: 'add', kind: 'tarefa', date: '2026-12-01', text: 'Toda semana', repeat: 'semana' }, 4);
  ag.apply(st, { type: 'add', kind: 'lembrete', date: '2026-12-05', text: 'L', time: '10:00', turno: 'tarde' }, 5);
  ag.apply(st, { type: 'toggle', id: c.id, date: '2026-12-05' });
  assert.equal(ag.itemsOn(st, '2026-12-05').find((i) => i.id === a.id).turno, 'manha');
  assert.equal(ag.itemsOn(st, '2026-12-05').find((i) => i.kind === 'lembrete').turno, '', 'só tarefa tem turno');
  assert.equal(ag.apply(st, { type: 'add', kind: 'tarefa', date: '2026-12-05', text: 'x', turno: 'madrugada' }).ok, true);

  const pend = ag.pending(st, '2026-12-06');
  assert.deepEqual(pend.map((p) => p.text), ['Ler', 'x', 'Caminhar'], 'mais novas primeiro; sem feitas e sem repetições');
  assert.deepEqual(ag.pending(st, '2026-12-30'), [], 'só até 14 dias atrás');

  const r = ag.apply(st, { type: 'move', ids: [a.id, b.id], date: '2026-12-06' });
  assert.equal(r.ok, true);
  assert.deepEqual(ag.itemsOn(st, '2026-12-06').filter((i) => i.kind === 'tarefa' && i.repeat === 'nao').map((i) => i.text), ['Ler', 'Caminhar']);
  assert.equal(ag.itemsOn(st, '2026-12-06').find((i) => i.text === 'Caminhar').turno, 'noite', 'turno vai junto');
  assert.deepEqual(ag.pending(st, '2026-12-06').map((p) => p.text), ['x']);
  assert.equal(ag.apply(st, { type: 'move', ids: [c.id], date: '2026-12-06' }).ok, false, 'feita não é levada');

  assert.equal(ag.apply(st, { type: 'edit', id: a.id, turno: 'tarde' }).ok, true);
  assert.equal(ag.apply(st, { type: 'edit', id: a.id, turno: 'xx' }).ok, false);
});

test('turno sobrevive à leitura do arquivo', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-turno-'));
  const file = path.join(dir, 'agenda.json');
  const agenda = ag.createAgenda({ file });
  agenda.update({ type: 'add', kind: 'tarefa', date: '2026-12-06', text: 'Passeio', turno: 'manha' });
  const again = ag.createAgenda({ file });
  assert.equal(again.range('2026-12-06', '2026-12-06')['2026-12-06'].items[0].turno, 'manha');
});

test('edição com um campo inválido não muda nada (nem os campos válidos)', () => {
  const s = { items: [], marks: {} };
  const { id } = ag.apply(s, { type: 'add', kind: 'tarefa', date: '2026-01-10', text: 'antes', time: '08:00' });
  const antes = JSON.stringify(s);
  assert.equal(ag.apply(s, { type: 'edit', id, text: 'depois', time: '99:99' }).ok, false);
  assert.equal(ag.apply(s, { type: 'edit', id, repeat: 'semana', turno: 'xx' }).ok, false);
  assert.equal(ag.apply(s, { type: 'edit', id, text: 'depois', repeat: 'sempre' }).ok, false);
  assert.equal(JSON.stringify(s), antes);
});

test('hora vazia vira texto vazio, nunca null', () => {
  const s = { items: [], marks: {} };
  const a = ag.apply(s, { type: 'add', kind: 'tarefa', date: '2026-01-10', text: 'a', time: null });
  assert.equal(a.ok, true);
  assert.equal(s.items[0].time, '');
  const { id } = ag.apply(s, { type: 'add', kind: 'tarefa', date: '2026-01-10', text: 'b', time: '08:00' });
  assert.equal(ag.apply(s, { type: 'edit', id, time: null }).ok, true);
  assert.equal(s.items[1].time, '');
  assert.equal(ag.apply(s, { type: 'add', kind: 'tarefa', date: '2026-01-10', text: 'c', time: 800 }).ok, false);
  assert.equal(ag.apply(s, { type: 'add', kind: 'tarefa', date: '2026-01-10', text: 'd', time: false }).ok, false);
});

test('se gravar falhar, a agenda guarda a mudança na memória e não lança erro (lembretes rodam num relógio)', (t) => {
  const store = require('../src/store');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vitral-agenda-'));
  let avisos = 0;
  const a = ag.createAgenda({ file: path.join(dir, 'agenda.json'), onChange: () => { avisos++; } });
  const real = store.saveJson;
  const erro = console.error;
  t.after(() => { store.saveJson = real; console.error = erro; });
  store.saveJson = () => { throw Object.assign(new Error('preso'), { code: 'EPERM' }); };
  console.error = () => {};
  let r;
  assert.doesNotThrow(() => { r = a.update({ type: 'add', kind: 'lembrete', date: '2026-01-10', text: 'Estudo', time: '08:00' }); });
  assert.equal(r.ok, true);
  assert.equal(avisos, 1);
  assert.doesNotThrow(() => a.notified(r.id, '2026-01-10'));
  assert.equal(a.due(new Date(2026, 0, 10, 8, 5)).length, 0, 'já avisado (na memória)');
});
