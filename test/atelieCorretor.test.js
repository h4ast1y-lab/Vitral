// Revisão do Ateliê pelo Corretor do Vitral (o motor da extensão do LibreWolf, sem IA).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { criarMotor } = require('../src/atelie/corretorMotor');
const { createCorretor } = require('../src/atelie/corretor');

let motor = null;
const m = () => (motor ||= criarMotor());
const trechos = (texto, r) => r.map((s) => texto.slice(s.inicio, s.fim));

test('corretor do ateliê: ortografia, erros comuns e gramática', () => {
  const t = 'Fazem muitos anos que ele se foi. Foi alí que li, mais ele não entendeu. Houveram problemas.';
  const [r] = m().revisar([{ texto: t }]);
  const por = Object.fromEntries(r.map((s) => [t.slice(s.inicio, s.fim), s]));
  assert.equal(por.Fazem.regra, 'fazem-tempo');
  assert.deepEqual(por.Fazem.sugestoes, ['Faz']);
  assert.equal(por['alí'].tipo, 'ortografia');
  assert.equal(por['alí'].sugestoes[0], 'ali');
  assert.equal(por['alí'].palavra, 'alí'); // o Ateliê usa para "Adicionar ao dicionário"
  assert.equal(por.mais.regra, 'mais-mas');
  assert.equal(por.Houveram.regra, 'houveram');
});

test('corretor do ateliê: abreviação de conversa é erro, crase e porquês', () => {
  const t = 'Vc sabe porque? Fui à pé.';
  const [r] = m().revisar([{ texto: t }]);
  assert.ok(trechos(t, r).includes('Vc'));
  assert.ok(r.some((s) => s.regra === 'por-que-fim'));
  assert.ok(r.some((s) => s.regra === 'crase-masculino'));
});

test('corretor do ateliê: dicionário pessoal, regras desligadas e maiúsculas', () => {
  const t = 'o Zorbalino chegou. mais tarde.';
  const [r1, r2] = m().revisar([{ texto: t }, { texto: t, semMaiusculas: true }]);
  assert.ok(trechos(t, r1).includes('Zorbalino'));
  assert.ok(r1.some((s) => s.regra === 'inicio-frase'));
  assert.ok(!r2.some((s) => s.regra === 'inicio-frase'));
  const [r3] = m().revisar([{ texto: t }], { palavras: ['Zorbalino'], desligadas: ['inicio-frase'] });
  assert.ok(!trechos(t, r3).includes('Zorbalino'));
  assert.ok(!r3.some((s) => s.regra === 'inicio-frase'));
  // O dicionário vale só para aquele pedido.
  const [r4] = m().revisar([{ texto: t }]);
  assert.ok(trechos(t, r4).includes('Zorbalino'));
});

test('corretor do ateliê: entradas estranhas não quebram', () => {
  assert.deepEqual(m().revisar(null), []);
  assert.deepEqual(m().revisar([null, { texto: 5 }, { texto: '   ' }]), [[], [], []]);
});

test('corretor do ateliê: a thread revisa e é encerrada', async () => {
  const c = createCorretor();
  try {
    const r = await c.revisar([{ texto: 'Houveram problemas.' }], {});
    assert.equal(r.ok, true);
    assert.equal(r.itens[0][0].regra, 'houveram');
    assert.equal(c.ativo(), true);
  } finally { c.encerrar(); }
  assert.equal(c.ativo(), false);
});

test('corretor do ateliê: thread que falha devolve erro, sem travar', async () => {
  const c = createCorretor({ arquivo: path.join(__dirname, 'nao-existe.js') });
  const r = await c.revisar([{ texto: 'x' }], {});
  assert.equal(r.ok, false);
  c.encerrar();
});
