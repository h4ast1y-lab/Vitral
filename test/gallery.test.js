const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { galleryImages } = require('../src/desktop/gallery');

test('galeria: as imagens mais novas, até 2 níveis de subpastas, sem capturas de tela', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vitral-galeria-'));
  fs.mkdirSync(path.join(dir, 'a', 'b', 'c'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'Screenshots'));
  const files = [['1.jpg', 1], ['a/2.png', 5], ['a/b/3.gif', 3], ['a/b/c/fundo.jpg', 9], ['Screenshots/tela.jpg', 10], ['notas.txt', 11], ['a/4.webp', 2], ['5.bmp', 4]];
  for (const [f, t] of files) {
    fs.writeFileSync(path.join(dir, f), '');
    fs.utimesSync(path.join(dir, f), t, t);
  }
  const got = (await galleryImages(dir)).map((p) => path.relative(dir, p).split(path.sep).join('/'));
  assert.deepEqual(got, ['a/2.png', '5.bmp', 'a/b/3.gif', 'a/4.webp']);
  assert.deepEqual(await galleryImages(path.join(dir, 'não existe')), []);
  assert.deepEqual(await galleryImages(undefined), []);
});

test('galeria: só abre no Explorador uma pasta que existe (nunca um programa ou arquivo)', async () => {
  const { galleryFolderToOpen } = require('../src/desktop/gallery');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vitral-gal-'));
  const prog = path.join(dir, 'programa.exe');
  fs.writeFileSync(prog, 'x');
  assert.equal(await galleryFolderToOpen(dir), dir);
  assert.equal(await galleryFolderToOpen(prog), null);
  assert.equal(await galleryFolderToOpen(path.join(dir, 'sumiu')), null);
  assert.equal(await galleryFolderToOpen('pasta\\relativa'), null);
  assert.equal(await galleryFolderToOpen(''), null);
  assert.equal(await galleryFolderToOpen(42), null);
});
