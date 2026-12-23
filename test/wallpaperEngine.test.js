const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { listWallpapers, localFiles, localItem } = require('../src/wallpaperEngine');

// Um Wallpaper Engine de mentira: um projeto em myprojects, outro fora das pastas dele, um vídeo e
// uma imagem soltos, e o config.json que aponta para eles (com barras "/", como o original).
function fakeInstall() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vitral-we-'));
  const dir = path.join(root, 'wallpaper_engine');
  const project = (folder, title) => {
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, 'project.json'), '\uFEFF' + JSON.stringify({ title, type: 'scene', preview: 'preview.gif' }));
    fs.writeFileSync(path.join(folder, 'preview.gif'), '');
    fs.writeFileSync(path.join(folder, 'scene.pkg'), '');
  };
  project(path.join(dir, 'projects', 'myprojects', '111'), 'Aurora');
  project(path.join(root, 'outros', 'cena'), 'Cena de fora');
  const files = path.join(root, 'Downloads');
  fs.mkdirSync(files);
  fs.writeFileSync(path.join(files, 'rei.mp4'), '');
  fs.writeFileSync(path.join(files, '1314468.jpg'), '');
  const slash = (p) => p.replace(/\\/g, '/');
  const config = {
    '?installdirectory': slash(dir),
    fulano: {
      general: {
        localfiles: [
          slash(path.join(files, '1314468.jpg')),
          slash(path.join(files, 'rei.mp4')),
          slash(path.join(files, 'apagado.mp4')),
          slash(path.join(root, 'outros', 'cena', 'project.json')),
        ],
        wallpaperconfig: {
          selectedwallpapers: {
            Monitor0: { file: slash(path.join(files, 'rei.mp4')), local: true },
            Monitor1: { file: slash(path.join(dir, 'projects', 'myprojects', '111', 'scene.pkg')), local: true },
          },
        },
      },
    },
  };
  fs.writeFileSync(path.join(dir, 'config.json'), '\uFEFF' + JSON.stringify(config));
  return { root, dir, files, we: { dir, workshop: path.join(root, 'workshop') } };
}

test('vídeos e imagens postos no Wallpaper Engine entram na lista, primeiro', async () => {
  const f = fakeInstall();
  const { installed, items } = await listWallpapers(f.we);
  assert.equal(installed, true);
  assert.deepEqual(items.map((w) => [w.title, w.source, w.type]), [
    ['1314468', 'local', 'image'],
    ['rei', 'local', 'video'],
    ['Cena de fora', 'local', 'scene'],
    ['Aurora', 'meus', 'scene'],
  ]);
  const [img, video] = items;
  assert.equal(img.projectFile, path.join(f.files, '1314468.jpg'));
  assert.equal(img.preview, img.projectFile, 'a prévia de uma imagem é ela mesma');
  assert.equal(video.projectFile, path.join(f.files, 'rei.mp4'));
  assert.equal(video.preview, null, 'a prévia do vídeo é feita à parte');
  assert.equal(items[2].projectFile, path.join(f.root, 'outros', 'cena', 'project.json'));
});

test('arquivo apagado do computador não aparece, e nada se repete', async () => {
  const { items } = await listWallpapers(fakeInstall().we);
  assert.equal(items.some((w) => /apagado/.test(w.projectFile)), false);
  const keys = items.map((w) => w.projectFile.toLowerCase());
  assert.equal(new Set(keys).size, keys.length);
});

test('sem config.json (ou com ele quebrado) a lista continua com os projetos', async () => {
  const f = fakeInstall();
  fs.writeFileSync(path.join(f.dir, 'config.json'), '{ quebrado');
  assert.deepEqual((await listWallpapers(f.we)).items.map((w) => w.title), ['Aurora']);
  fs.rmSync(path.join(f.dir, 'config.json'));
  assert.deepEqual((await listWallpapers(f.we)).items.map((w) => w.title), ['Aurora']);
});

test('localFiles junta os arquivos de todos os usuários e ignora o que não é caminho', () => {
  assert.deepEqual(localFiles({
    '?installdirectory': 'C:/x',
    a: { general: { localfiles: ['C:/a.mp4', '', null, 3] } },
    b: { general: { localfiles: 'C:/não-é-lista.mp4', wallpaperconfig: { selectedwallpapers: { Monitor0: { file: 'C:/b.jpg' }, Monitor1: null } } } },
    c: 'texto',
  }), ['C:/a.mp4', 'C:/b.jpg']);
  assert.deepEqual(localFiles(null), []);
});

test('localItem: arquivo que o Wallpaper Engine não abre fica de fora', async () => {
  const f = fakeInstall();
  fs.writeFileSync(path.join(f.files, 'notas.txt'), '');
  assert.equal(await localItem(path.join(f.files, 'notas.txt')), null);
  // Extensão em maiúsculas também vale.
  fs.writeFileSync(path.join(f.files, 'CLIPE.MP4'), '');
  assert.equal((await localItem(path.join(f.files, 'CLIPE.MP4')))?.type, 'video');
});

test('aplica os papéis de parede de todos os monitores, em ordem', async () => {
  const { wallpaperPlan, applyThemeWallpapers } = require('../src/wallpaperEngine');
  const w = (n) => ({ projectFile: `C:/${n}.json`, title: n });
  const theme = { wallpaper: w('todos'), monitor: '', wallpapers: { 1: w('dois'), 0: w('um'), 3: w('sumiu') } };
  assert.deepEqual(wallpaperPlan(theme).map((p) => [p.title, p.monitor]), [['todos', ''], ['um', 0], ['dois', 1], ['sumiu', 3]]);
  const sent = []; const steps = [];
  const n = await applyThemeWallpapers(theme, {
    gap: 0, exists: (f) => !f.includes('sumiu'),
    apply: async (f, m) => { sent.push([f, m]); },
    log: (ok, text) => steps.push([ok, text]),
  });
  assert.equal(n, 4);
  assert.deepEqual(sent, [['C:/todos.json', ''], ['C:/um.json', 0], ['C:/dois.json', 1]]);
  assert.deepEqual(steps.map((s) => s[0]), [true, true, true, false]);
  assert.match(steps[2][1], /monitor 2/);
  assert.equal(wallpaperPlan({ wallpapers: {} }).length, 0);
});

test('monitores do Wallpaper Engine: os ligados agora, na ordem do config.json', () => {
  const { weMonitors, monitorMap } = require('../src/wallpaperEngine');
  const cfg = (keys) => ({ eu: { general: { wallpaperconfig: { selectedwallpapers: Object.fromEntries(keys.map((k) => [k, { file: 'x' }])) } } } });
  assert.deepEqual(weMonitors(cfg(['Monitor1', 'Monitor0'])), [0, 1]);
  assert.deepEqual(weMonitors(cfg(['Monitor1'])), [1]);
  assert.deepEqual(weMonitors(cfg(['\\\\?\\DISPLAY#X'])), []);
  assert.deepEqual(weMonitors(null), []);
  // Só a segunda tela ligada (notebook fechado, por exemplo): a única tela é o "1" dele.
  assert.deepEqual(monitorMap([1], 1), [1]);
  assert.deepEqual(monitorMap([0, 1], 2), [0, 1]);
  // Sem saber quantas telas há, ou com o config.json diferente das telas: o número do Vitral vale.
  assert.equal(monitorMap([1], null), null);
  assert.equal(monitorMap([], 1), null);
  assert.equal(monitorMap([0, 1], 1), null);
});

test('com uma tela só, ela recebe o papel de parede do monitor 1 e o do monitor 2 fica guardado', async () => {
  const { applyThemeWallpapers } = require('../src/wallpaperEngine');
  const w = (n) => ({ projectFile: `C:/${n}.json`, title: n });
  const theme = { wallpaper: null, monitor: '', wallpapers: { 0: w('um'), 1: w('dois') } };
  const sent = []; const steps = [];
  await applyThemeWallpapers(theme, {
    gap: 0, exists: () => true, monitors: [1],
    apply: async (f, m) => { sent.push([f, m]); },
    log: (ok, text) => steps.push([ok, text]),
  });
  assert.deepEqual(sent, [['C:/um.json', 1]]);
  assert.match(steps[0][1], /um \(monitor 1\)/);
  assert.match(steps[1][1], /Monitor 2 desligado/);
  // Sem mapa (não deu para saber), tudo vai com o número do Vitral, como antes.
  sent.length = 0;
  await applyThemeWallpapers(theme, { gap: 0, exists: () => true, monitors: null, apply: async (f, m) => { sent.push([f, m]); } });
  assert.deepEqual(sent, [['C:/um.json', 0], ['C:/dois.json', 1]]);
});
