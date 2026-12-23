const test = require('node:test');
const assert = require('node:assert/strict');
const { activeSuiteConfigs } = require('../src/rainmeter');
const { decodeText } = require('../src/texto');

const INI = String.raw`[Rainmeter]
SkinPath=C:\Users\x\Documents\Rainmeter\Skins\

[Vitral\Relogio]
Active=1
WindowX=215

[Vitral\Dock]
Active=0

[illustro\Clock]
Active=1

[Vitral\Painel]
WindowX=150
Active=2
`;

test('lista só as configs Vitral ativas', () =>
  assert.deepEqual(activeSuiteConfigs(INI), ['Vitral\\Relogio', 'Vitral\\Painel']));
test('aceita fim de linha do Windows', () =>
  assert.deepEqual(activeSuiteConfigs(INI.replace(/\n/g, '\r\n')), ['Vitral\\Relogio', 'Vitral\\Painel']));
test('ini vazio', () => assert.deepEqual(activeSuiteConfigs(''), []));

test('.ini em ANSI (Windows-1252) mantém os acentos; UTF-8 e UTF-16 também', () => {
  const texto = '[Vitral\\Relógio]\r\nActive=1\r\n';
  const bom16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(texto, 'utf16le')]);
  assert.equal(decodeText(Buffer.from(texto, 'latin1')), texto);
  assert.equal(decodeText(Buffer.from(texto, 'utf8')), texto);
  assert.equal(decodeText(Buffer.from('\uFEFF' + texto, 'utf8')), texto);
  assert.equal(decodeText(bom16), texto);
});
