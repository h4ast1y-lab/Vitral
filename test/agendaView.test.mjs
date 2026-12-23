import test from 'node:test';
import assert from 'node:assert/strict';
import {
  monthCells, monthSpan, shiftMonth, sameDayIn, addDays, dayTitle, shortDate, relativeDay, suggestedTime, nextRepeat,
} from '../ui/desktop/lib/agendaView.mjs';

test('grade de dezembro/2026: 6 semanas, começa no domingo 29/11', () => {
  const c = monthCells(2026, 11);
  assert.equal(c.length, 42);
  assert.deepEqual(c[0], { iso: '2026-11-29', day: 29, inMonth: false, weekday: 0 });
  assert.deepEqual(c[2], { iso: '2026-12-01', day: 1, inMonth: true, weekday: 2 });
  assert.equal(c[41].iso, '2027-01-09');
  assert.deepEqual(monthSpan(2026, 11), { from: '2026-11-29', to: '2027-01-09' });
});

test('mês que começa no domingo não deixa uma semana vazia no topo', () => {
  assert.equal(monthCells(2026, 1)[0].iso, '2026-02-01');
});

test('passar meses e anos', () => {
  assert.deepEqual(shiftMonth(2026, 11, 1), { year: 2027, month0: 0 });
  assert.deepEqual(shiftMonth(2026, 0, -1), { year: 2025, month0: 11 });
  assert.deepEqual(shiftMonth(2026, 5, -12), { year: 2025, month0: 5 });
  assert.equal(sameDayIn('2026-01-31', 2026, 1), '2026-02-28');
  assert.equal(sameDayIn('2026-12-04', 2027, 6), '2027-07-04');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('títulos do dia', () => {
  assert.deepEqual(dayTitle('2026-12-04'), { weekday: 'Sexta-feira', date: '4 de dezembro de 2026' });
  assert.equal(shortDate('2026-03-15'), '15 de mar.');
  assert.equal(relativeDay('2026-12-04', '2026-12-04'), 'Hoje');
  assert.equal(relativeDay('2026-12-05', '2026-12-04'), 'Amanhã');
  assert.equal(relativeDay('2026-12-01', '2026-12-04'), 'Há 3 dias');
  assert.equal(relativeDay('2026-12-11', '2026-12-04'), 'Daqui a 7 dias');
  assert.equal(relativeDay('2026-12-25', '2026-12-04'), '');
});

test('hora sugerida e repetição', () => {
  assert.equal(suggestedTime('2026-12-04', new Date(2026, 11, 4, 14, 20)), '15:00');
  assert.equal(suggestedTime('2026-12-04', new Date(2026, 11, 4, 23, 50)), '23:00');
  assert.equal(suggestedTime('2026-12-05', new Date(2026, 11, 4, 14, 20)), '09:00');
  assert.equal(nextRepeat('nao'), 'semana');
  assert.equal(nextRepeat('ano'), 'nao');
});
