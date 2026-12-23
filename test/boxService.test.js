const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createBoxService } = require('../src/desktop/boxService');
const store = require('../src/desktop/boxStore');

function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vitral-servico-'));
  const desk = path.join(root, 'Desktop');
  fs.mkdirSync(desk);
  fs.writeFileSync(path.join(desk, 'Steam.lnk'), 'x');
  fs.writeFileSync(path.join(desk, 'notas.txt'), 'x');
  const file = path.join(root, 'dados', 'boxes.json');
  return { desk, file };
}

const idOf = (desk, name) => path.join(desk, name).toLowerCase();
const box = (state, id) => state.boxes.find((b) => b.id === id);

test('ao iniciar, tudo o que existe vai para Novos e é salvo', () => {
  const { desk, file } = setup();
  const svc = createBoxService({ dirs: [desk], file });
  svc.start();
  try {
    const items = [...box(svc.state(), 'novos').items];
    assert.deepEqual(items.sort(),[idOf(desk, 'notas.txt'), idOf(desk, 'Steam.lnk'), '::lixeira'].sort());
    assert.deepEqual(store.load(file), svc.state());
    assert.equal(svc.item(idOf(desk, 'Steam.lnk')).name, 'Steam');
  } finally {
    svc.stop();
  }
});

test('ao abrir de novo, cada item continua na caixa e na posição em que estava', () => {
  const { desk, file } = setup();
  const steam = idOf(desk, 'Steam.lnk');
  const notas = idOf(desk, 'notas.txt');
  store.save(file, {
    boxes: [
      { id: 'novos', name: 'Novos', collapsed: false, items: [notas, '::lixeira'] },
      { id: 'jogos', name: 'Jogos', collapsed: true, items: [steam] },
    ],
  });
  const svc = createBoxService({ dirs: [desk], file });
  svc.start();
  try {
    assert.deepEqual(box(svc.state(), 'jogos').items, [steam]);
    assert.deepEqual(box(svc.state(), 'novos').items, [notas, '::lixeira']);
    assert.equal(box(svc.state(), 'jogos').collapsed, true);
  } finally {
    svc.stop();
  }
});

test('pasta que não dá para ler não tira os itens dela das caixas', () => {
  const { desk, file } = setup();
  const steam = idOf(desk, 'Steam.lnk');
  const notas = idOf(desk, 'notas.txt');
  store.save(file, {
    boxes: [
      { id: 'novos', name: 'Novos', collapsed: false, items: ['::lixeira'] },
      { id: 'jogos', name: 'Jogos', collapsed: false, items: [steam, notas] },
    ],
  });
  // A Área de Trabalho some por um momento (OneDrive sincronizando, permissão, disco de rede).
  fs.renameSync(desk, `${desk}.fora`);
  const offline = createBoxService({ dirs: [desk], file });
  offline.start();
  offline.stop();
  assert.deepEqual(box(store.load(file), 'jogos').items, [steam, notas]);
  // Quando ela volta, tudo continua onde estava.
  fs.renameSync(`${desk}.fora`, desk);
  const svc = createBoxService({ dirs: [desk], file });
  svc.start();
  try {
    assert.deepEqual(box(svc.state(), 'jogos').items, [steam, notas]);
    assert.deepEqual(box(svc.state(), 'novos').items, ['::lixeira']);
  } finally {
    svc.stop();
  }
});

test('criar, mover, recolher, renomear e apagar', () => {
  const { desk, file } = setup();
  const svc = createBoxService({ dirs: [desk], file });
  svc.start();
  try {
    svc.update({ type: 'create', name: 'Jogos' });
    svc.update({ type: 'move', itemId: idOf(desk, 'Steam.lnk'), toBoxId: 'jogos', index: 0 });
    assert.deepEqual(box(svc.state(), 'jogos').items, [idOf(desk, 'Steam.lnk')]);
    svc.update({ type: 'toggle', id: 'jogos' });
    assert.equal(box(svc.state(), 'jogos').collapsed, true);
    svc.update({ type: 'rename', id: 'jogos', name: 'Games' });
    assert.equal(box(svc.state(), 'jogos').name, 'Games');
    assert.deepEqual(store.load(file), svc.state());
    svc.update({ type: 'delete', id: 'jogos' });
    assert.equal(box(svc.state(), 'jogos'), undefined);
    assert.ok(box(svc.state(), 'novos').items.includes(idOf(desk, 'Steam.lnk')));
  } finally {
    svc.stop();
  }
});

test('pedido estranho não muda nada', () => {
  const { desk, file } = setup();
  const svc = createBoxService({ dirs: [desk], file });
  svc.start();
  try {
    const before = svc.state();
    assert.deepEqual(svc.update({ type: 'qualquer' }), before);
    assert.deepEqual(svc.update({ type: 'move', itemId: 'c:\\fantasma.txt', toBoxId: 'novos' }), before);
    assert.deepEqual(svc.update(null), before);
  } finally {
    svc.stop();
  }
});

test('arquivo novo na área de trabalho aparece em Novos e avisa', async () => {
  const { desk, file } = setup();
  let changes = 0;
  const svc = createBoxService({ dirs: [desk], file, onChange: () => { changes++; } });
  svc.start();
  try {
    fs.writeFileSync(path.join(desk, 'Teste Vitral.txt'), 'x');
    await new Promise((r) => setTimeout(r, 1000));
    assert.ok(box(svc.state(), 'novos').items.includes(idOf(desk, 'Teste Vitral.txt')));
    assert.ok(changes >= 1);
  } finally {
    svc.stop();
  }
});

test('na primeira partida, a organização do iTop vai para as caixas', () => {
  const { desk, file } = setup();
  const steam = idOf(desk, 'Steam.lnk');
  const svc = createBoxService({ dirs: [desk], file });
  svc.start({ importGroups: [{ name: 'Jogos', ids: [steam, 'c:/nao/existe.lnk'] }] });
  try {
    const jogos = svc.state().boxes.find((b) => b.name === 'Jogos');
    assert.deepEqual(jogos.items, [steam]);
    assert.equal(box(svc.state(), 'novos').items.includes(steam), false);
    assert.deepEqual(store.load(file), svc.state());
  } finally {
    svc.stop();
  }
});

test('se gravar falhar (disco cheio, arquivo preso), a mudança fica na memória e nada quebra', (t) => {
  const { desk, file } = setup();
  let avisos = 0;
  const svc = createBoxService({ dirs: [desk], file, onChange: () => { avisos++; } });
  svc.start();
  const real = store.save;
  const erro = console.error;
  t.after(() => { store.save = real; console.error = erro; svc.stop(); });
  store.save = () => { throw Object.assign(new Error('disco cheio'), { code: 'ENOSPC' }); };
  console.error = () => {};
  let depois;
  assert.doesNotThrow(() => { depois = svc.update({ type: 'create', name: 'Jogos' }); });
  assert.ok(depois.boxes.some((b) => b.name === 'Jogos'));
  assert.ok(svc.state().boxes.some((b) => b.name === 'Jogos'));
  assert.equal(avisos, 1);
});

test('sem conseguir gravar na partida, as caixas funcionam assim mesmo (a pasta continua vigiada)', async () => {
  const { desk, file } = setup();
  fs.writeFileSync(path.dirname(file), 'um arquivo no lugar da pasta de dados'); // gravar falha
  let changes = 0;
  const erro = console.error;
  console.error = () => {};
  const svc = createBoxService({ dirs: [desk], file, onChange: () => { changes++; } });
  try {
    assert.doesNotThrow(() => svc.start());
    assert.equal(svc.item(idOf(desk, 'Steam.lnk')).name, 'Steam');
    fs.writeFileSync(path.join(desk, 'novo.txt'), 'x');
    for (let i = 0; i < 60 && !svc.item(idOf(desk, 'novo.txt')); i++) await new Promise((r) => setTimeout(r, 50));
    assert.ok(svc.item(idOf(desk, 'novo.txt')), 'o arquivo novo apareceu');
    assert.ok(changes > 0);
  } finally {
    svc.stop();
    console.error = erro;
  }
});
