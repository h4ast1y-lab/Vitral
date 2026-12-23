const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readItopBoxes, itopGroups } = require('../src/desktop/itopImport');

// O iTop grava em UTF-16 LE com BOM e quebras CRLF.
const utf16 = (text) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text.replace(/\n/g, '\r\n'), 'utf16le')]);

// Exemplo anonimizado copiado do formato real de %LOCALAPPDATA%\iTop Easy Desktop.
const BOX_CONFIG = String.raw`
[Box_20260101_120000_001_100000001]
PostionV2=1
Init=1
Top=0
Left=2816
Height=191
Width=464
ScreenResolution_LastScreen=7f3f0ac3a23d12d1babbf348d87e1080
IsDataRecord=1
BoxName=Programas
IsDir=0
RollUpBox=1
SortState=1
[Box_20260101_120001_002_100000002]
PostionV2=1
Top=0
Left=2354
IsDataRecord=1
BoxName=Pastas
IsDir=0
[Box_20260101_120002_003_100000003]
IsDataRecord=1
BoxName=Portal
IsDir=1
[Box_20260101_120003_004_100000004]
IsDataRecord=1
BoxName=Vazia
IsDir=0
`;

const PROGRAMAS = String.raw`C:\Users\Public\Desktop\Editor.lnk
C:\Users\fulano\Desktop\Jogo.url
20000014
C:\Users\fulano\Desktop\projeto.aup3

`;
const PASTAS = String.raw`C:\Users\fulano\Desktop\Fotos
C:\Users\fulano\Desktop\Downloads - Atalho.lnk
`;

function fakeItop() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vitral-itop-'));
  fs.mkdirSync(path.join(dir, 'Data'));
  fs.writeFileSync(path.join(dir, 'BoxConfig.ini'), utf16(BOX_CONFIG));
  fs.writeFileSync(path.join(dir, 'Data', 'Box_20260101_120000_001_100000001.dat'), utf16(PROGRAMAS));
  fs.writeFileSync(path.join(dir, 'Data', 'Box_20260101_120001_002_100000002.dat'), utf16(PASTAS));
  fs.writeFileSync(path.join(dir, 'Data', 'Box_20260101_120002_003_100000003.dat'), utf16(String.raw`D:\Portal\coisa.txt`));
  return dir;
}

test('iTop: lê as caixas na ordem do arquivo, cada uma com os caminhos na ordem dela', () => {
  const boxes = readItopBoxes(fakeItop());
  assert.deepEqual(boxes.map((b) => b.name), ['Programas', 'Pastas', 'Vazia']);
  assert.deepEqual(boxes[1].paths, [String.raw`C:\Users\fulano\Desktop\Fotos`, String.raw`C:\Users\fulano\Desktop\Downloads - Atalho.lnk`]);
});

test('iTop: ignora códigos internos (como 20000014) e linhas vazias', () => {
  const [programas] = readItopBoxes(fakeItop());
  assert.deepEqual(programas.paths, [
    String.raw`C:\Users\Public\Desktop\Editor.lnk`,
    String.raw`C:\Users\fulano\Desktop\Jogo.url`,
    String.raw`C:\Users\fulano\Desktop\projeto.aup3`,
  ]);
});

test('iTop: caixa ligada a uma pasta (IsDir=1) fica de fora', () => {
  assert.equal(readItopBoxes(fakeItop()).some((b) => b.name === 'Portal'), false);
});

test('iTop: caixa sem arquivo de itens vem vazia', () => {
  assert.deepEqual(readItopBoxes(fakeItop()).find((b) => b.name === 'Vazia').paths, []);
});

test('iTop: sem o iTop no PC → null', () => {
  assert.equal(readItopBoxes(fs.mkdtempSync(path.join(os.tmpdir(), 'vitral-sem-itop-'))), null);
});

test('iTop: os caminhos viram os ids das caixas do Vitral (minúsculas)', () => {
  const groups = itopGroups([{ name: 'Pastas', paths: [String.raw`C:\Users\Fulano\Desktop\Fotos`] }]);
  assert.deepEqual(groups, [{ name: 'Pastas', ids: [String.raw`c:\users\fulano\desktop\fotos`] }]);
});
