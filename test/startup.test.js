const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createStartup, createLaunchShortcuts } = require('../src/startup');

// Caminhos tão longos quanto os reais (a pasta da sessão do app): o comando inteiro passaria de
// 260 caracteres, o limite da chave Run do Windows.
const appPath = String.raw`C:\Users\fulano\AppData\Local\Claude-Data\claude_xxxxxxxxxxxxx\scratch-workspaces\00000000-0000-4000-8000-000000000001\00000000-0000-4000-8000-000000000002\scratch-2026-12-04-0ec387\vitral`;
const execPath = String.raw`${appPath}\node_modules\electron\dist\electron.exe`;

function setup({ legacyOn = false } = {}) {
  const startupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vitral-inicializar-'));
  const calls = { shortcuts: [], legacyRemoved: 0 };
  const startup = createStartup({
    startupDir,
    execPath,
    appPath,
    // No app de verdade é shell.writeShortcutLink; aqui grava um arquivo no lugar do atalho.
    writeShortcut: (file, operation, options) => {
      calls.shortcuts.push({ file, operation, options });
      fs.writeFileSync(file, JSON.stringify(options));
      return true;
    },
    legacyIsOn: () => legacyOn,
    removeLegacy: () => { calls.legacyRemoved++; legacyOn = false; },
  });
  return { startup, startupDir, calls };
}

test('início: ligar cria o atalho "Vitral" na pasta Inicializar, abrindo escondido', () => {
  const { startup, startupDir, calls } = setup();
  startup.setOn(true);
  assert.equal(startup.isOn(), true);
  assert.deepEqual(calls.shortcuts, [{
    file: path.join(startupDir, 'Vitral.lnk'),
    operation: 'create',
    options: { target: execPath, args: `"${appPath}" --hidden`, cwd: appPath, description: 'Vitral' },
  }]);
});

test('início: o comando longo antigo da chave Run sai, porque o Windows ignora mais de 260 caracteres', () => {
  assert.ok(`"${execPath}" "${appPath}" --hidden`.length > 260);
  const { startup, calls } = setup();
  startup.setOn(true);
  assert.equal(calls.legacyRemoved, 1);
});

test('início: desligar apaga o atalho e a entrada antiga', () => {
  const { startup, calls } = setup();
  startup.setOn(true);
  startup.setOn(false);
  assert.equal(startup.isOn(), false);
  assert.equal(calls.legacyRemoved, 2);
});

test('início: ao abrir, refaz o atalho ligado com o caminho atual (pasta do projeto mudou)', () => {
  const { startup, calls } = setup();
  startup.setOn(true);
  startup.refresh();
  assert.equal(calls.shortcuts.length, 2);
  assert.equal(calls.shortcuts[1].options.target, execPath);
});

test('início: ao abrir, não recria o atalho que o usuário desligou, mas tira a entrada antiga', () => {
  const { startup, calls } = setup();
  startup.refresh();
  assert.equal(startup.isOn(), false);
  assert.equal(calls.shortcuts.length, 0);
  assert.equal(calls.legacyRemoved, 1);
});

test('início: quem já estava ligado pela entrada antiga passa para o atalho', () => {
  const { startup, calls } = setup({ legacyOn: true });
  startup.refresh();
  assert.equal(startup.isOn(), true);
  assert.equal(calls.shortcuts.length, 1);
  assert.equal(calls.legacyRemoved, 1);
});

function setupLaunch() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vitral-atalhos-'));
  const menuDir = path.join(root, 'Programs');
  const desktopDir = path.join(root, 'Desktop');
  fs.mkdirSync(desktopDir);
  const icon = String.raw`${appPath}\installer\vitral.ico`;
  const written = [];
  const shortcuts = createLaunchShortcuts({
    menuDir, desktopDir, execPath, appPath, icon, appId: 'Vitral',
    writeShortcut: (file, operation, options) => {
      written.push({ file, operation, options });
      fs.writeFileSync(file, JSON.stringify(options));
      return true;
    },
  });
  return { shortcuts, menuDir, desktopDir, icon, written };
}

test('atalhos: na primeira vez cria "Vitral" no Iniciar e na Área de Trabalho, direto no electron.exe', () => {
  const { shortcuts, menuDir, desktopDir, icon, written } = setupLaunch();
  shortcuts.ensure({ firstRun: true });
  const options = { target: execPath, args: `"${appPath}"`, cwd: appPath, description: 'Abrir o Vitral', icon, iconIndex: 0, appUserModelId: 'Vitral' };
  assert.deepEqual(written, [
    { file: path.join(menuDir, 'Vitral.lnk'), operation: 'create', options },
    { file: path.join(desktopDir, 'Vitral.lnk'), operation: 'create', options },
  ]);
});

test('atalhos: depois, o da Área de Trabalho apagado pelo usuário não volta; o do Iniciar é refeito', () => {
  const { shortcuts, menuDir, desktopDir, written } = setupLaunch();
  shortcuts.ensure({ firstRun: true });
  fs.rmSync(path.join(desktopDir, 'Vitral.lnk'));
  written.length = 0;
  shortcuts.ensure();
  assert.deepEqual(written.map((w) => w.file), [path.join(menuDir, 'Vitral.lnk')]);
});

test('atalhos: um atalho antigo na Área de Trabalho (do Vitral.exe) é refeito para o electron.exe', () => {
  const { shortcuts, desktopDir, written } = setupLaunch();
  fs.writeFileSync(path.join(desktopDir, 'Vitral.lnk'), 'antigo');
  shortcuts.ensure();
  assert.equal(written.length, 2);
  assert.equal(written[1].options.target, execPath);
});

test('início: com ícone e AppUserModelID, o atalho de início leva os dois (barra mostra o Vitral)', () => {
  const startupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vitral-inicializar-'));
  const written = [];
  const icon = String.raw`${appPath}\installer\vitral.ico`;
  createStartup({
    startupDir, execPath, appPath, icon, appId: 'Vitral',
    writeShortcut: (file, operation, options) => { written.push(options); fs.writeFileSync(file, ''); return true; },
    removeLegacy: () => {},
  }).setOn(true);
  assert.deepEqual(written, [{
    target: execPath, args: `"${appPath}" --hidden`, cwd: appPath, description: 'Vitral', icon, iconIndex: 0, appUserModelId: 'Vitral',
  }]);
});
