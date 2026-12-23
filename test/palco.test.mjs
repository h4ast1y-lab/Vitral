import test from 'node:test';
import assert from 'node:assert/strict';
import { overlap } from '../ui/desktop/widgets/palco.mjs';
import layout from '../ui/desktopLayout.js';

const { AGENDA, CARDS } = layout;
const rect = (c) => ({ x: c.x, y: c.y, width: c.w, height: c.h, radius: c.radius });

test('furos da agenda: só na parte do painel que o cartão aberto cobre', () => {
  const card = rect(AGENDA.card);
  // Painel padrão: cabe inteiro no cartão aberto.
  assert.deepEqual(overlap(rect(CARDS.Painel), card), rect(CARDS.Painel));
  // Painel arrastado para a esquerda e maior: a parte de fora do cartão fica sem furos.
  assert.deepEqual(overlap({ x: 0, y: 40, width: 1900, height: 900, radius: 40 }, card),
    { x: 124, y: 86, width: 1672, height: 852, radius: 40 });
  // Longe do cartão: nenhum furo.
  const none = overlap({ x: 0, y: 0, width: 100, height: 50, radius: 10 }, card);
  assert.equal(none.width * none.height, 0);
});
