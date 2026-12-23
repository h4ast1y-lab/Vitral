// Vitral: personalização da área de trabalho do Windows. Este arquivo monta as partes e diz em que
// ordem elas começam; cada parte mora em src/ (o README explica onde fica cada coisa).
const path = require('path');
const { spawn } = require('child_process');
const { app, dialog, shell, powerMonitor } = require('electron');

const { registerSchemes, registerProtocols, vfileUrl } = require('./src/app/protocols');
const { createEditor } = require('./src/app/editor');
const { createTray } = require('./src/app/tray');
const { startReminders } = require('./src/app/reminders');
const { createBoxActions } = require('./src/app/boxActions');
const { registerIpc } = require('./src/app/ipc');
const { APP_ID, APP_ICON, launchTarget } = require('./src/app/identity');
const { createSettings } = require('./src/settings');
const { createThemeStore, defaults: themeDefaults } = require('./src/themes');
const { createProfile } = require('./src/profile');
const { createAgenda, isDate: isAgendaDate } = require('./src/agenda');
const { createRotina } = require('./src/rotina');
const { createStartup, createLaunchShortcuts } = require('./src/startup');
const { applyTheme } = require('./src/apply');
const we = require('./src/wallpaperEngine');
const rm = require('./src/rainmeter');
const media = require('./src/media');
const desktop = require('./src/desktop');
const { createIconsGuard } = require('./src/desktop/iconsGuard');
const { readItopBoxes, itopGroups } = require('./src/desktop/itopImport');
const watchdog = require('./src/watchdog');
const w32 = require('./src/native/win32');
const { createBrowser } = require('./src/browser');
const { createLeitor } = require('./src/leitor');
const { createAtelie } = require('./src/atelie');

const UI_DIR = path.join(__dirname, 'ui');
const PRELOAD = path.join(__dirname, 'preload.js');
// Widgets que o tema liga e desliga (chave no tema, nome no editor).
const WIDGETS = [
  ['Painel', 'Painel de vidro'],
  ['Lateral', 'Barra de sites'],
  ['Relogio', 'Relógio e data'],
  ['Calendario', 'Calendário'],
  ['Saudacao', 'Saudação'],
  ['Galeria', 'Galeria de imagens'],
  ['Player', 'Player de música'],
];

// Uma segunda cópia só chama a primeira e sai, sem tocar na área de trabalho nem nos ícones.
const isPrimary = app.requestSingleInstanceLock();
if (!isPrimary) app.quit();
registerSchemes();
// Ícone e nome do Vitral na barra de tarefas, e não os do Electron (src/app/identity.js).
app.setAppUserModelId(APP_ID);

let quitting = false;
const dataPath = (...p) => path.join(app.getPath('userData'), ...p);
const editor = createEditor({ preload: PRELOAD, icon: APP_ICON, isQuitting: () => quitting });
// Abrir o Vitral de novo (atalho) só traz o editor para a frente.
app.on('second-instance', () => app.whenReady().then(() => editor.show()));

// Dados do usuário (%APPDATA%\vitral), abertos quando o app fica pronto.
let settings = null; // settings.json
let themes = null; // themes\*.json
let profile = null; // nome e foto da saudação
let agenda = null; // agenda.json e lembretes
let rotina = null; // rotina.json: a rotina de cada dia da semana (bloco da 1ª imagem da galeria)
let icons = null; // guarda dos ícones do Windows
let browser = null; // navegador do Vitral (LibreWolf)
let leitor = null; // leitor de PDF (2ª imagem da galeria)
let atelie = null; // Ateliê de Escrita (3ª imagem da galeria)
let tray = null;

const refreshTray = () => tray?.refresh();
const activeTheme = () => themes.get(settings.get().activeTheme);
const linksInBrowser = () => settings.get().linksInBrowser !== false;

// ---------- temas ----------
async function doApply(id) {
  const theme = themes.get(id);
  if (!theme) return [{ ok: false, text: 'Tema não encontrado' }];
  let steps;
  try {
    steps = await applyTheme(theme);
  } catch (err) {
    return [{ ok: false, text: `Não deu para aplicar o tema: ${err.message}` }];
  }
  settings.set({ activeTheme: id });
  refreshTray();
  browser?.applyTheme();
  leitor?.applyTheme();
  atelie?.applyTheme();
  editor.send('theme-applied', { id, steps });
  return steps;
}

function saveTheme(t) {
  const saved = themes.save(t);
  refreshTray();
  // As cores do navegador seguem o tema ativo: só ele muda o LibreWolf.
  if (saved.id === settings.get().activeTheme) { browser?.applyTheme(); leitor?.applyTheme(); atelie?.applyTheme(); }
  return saved;
}

function removeTheme(id) {
  themes.remove(id);
  refreshTray();
  return true;
}

// Ao abrir, volta a mostrar os widgets e as caixas do tema ativo (o papel de parede o Wallpaper
// Engine já guarda). Sem tema ativo, mostra só as caixas, com as cores padrão.
async function restoreActiveTheme() {
  const active = activeTheme();
  if (active && active.rainmeter.mode !== 'layout') await rm.deactivateSuite().catch(() => {});
  await desktop.applyDesktopTheme(active || { ...themeDefaults(), rainmeter: { mode: 'layout', layout: '' } });
}

// Quando o Explorador reinicia, o Wallpaper Engine às vezes fica sem desenhar o papel de parede.
function reapplyWallpaper() {
  setTimeout(() => {
    const theme = activeTheme();
    if (theme) we.applyThemeWallpapers(theme).catch(() => {});
  }, 3000);
}

// ---------- bloco de tarefas do dia ----------
// Abre sozinho na primeira vez de cada dia em que a área de trabalho aparece (Vitral abrindo, PC
// voltando da suspensão ou desbloqueado), se o tema não desligou. today: 'aaaa-mm-dd' local.
function tasksAutoOpen(today) {
  const t = desktop.currentTheme();
  if (!t || t.tasksAutoOpen === false || !isAgendaDate(today)) return false;
  return settings.get().tasksShownOn !== today;
}
// O dia só conta como mostrado depois que o bloco abriu de fato (o host avisa).
function tasksShown(today) {
  if (!isAgendaDate(today)) return false;
  settings.set({ tasksShownOn: today });
  return true;
}
const askTasksOpen = () => desktop.send('tasks:open');

// ---------- navegador ----------
function openUrl(web) {
  if (linksInBrowser() && browser) browser.open(web);
  else shell.openExternal(web).catch(() => {});
}

function exportBrowserTheme() {
  return browser?.exportChromeTheme(editor.parent())
    .catch((err) => dialog.showErrorBox('Vitral', `Não deu para exportar o tema: ${err.message}`));
}

// ---------- ícones do Windows ----------
// Os ícones ficam escondidos enquanto as caixas estão na tela. Um vigia separado os devolve se
// o Vitral cair; ao sair (ou ao desligar o PC) o próprio Vitral os devolve.
function startIconsGuard() {
  const flagFile = dataPath('icones-escondidos.flag');
  icons = createIconsGuard({ setVisible: (v) => w32.setDesktopIconsVisible(v), flagFile });
  icons.recoverIfNeeded(); // a última sessão terminou sem devolver os ícones
  spawn(watchdog.ensureVigiaExe(process.execPath), [path.join(__dirname, 'src', 'watchdog.js'), '--launch', String(process.pid), flagFile], {
    ...watchdog.detachedOpts,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  }).unref();
  showWindowsIcons(!!settings.get().showWindowsIcons);
}

// true: ícones do Windows à vista e caixas desligadas; false: o contrário.
function showWindowsIcons(show) {
  desktop.setBoxesEnabled(!show);
  if (show) icons.restore();
  else icons.hide();
}

function setWindowsIcons(show) {
  settings.set({ showWindowsIcons: show });
  showWindowsIcons(show);
  refreshTray();
}

// ---------- iniciar com o Windows ----------
// Ao entrar no Windows o Vitral abre só na bandeja, sem a janela do editor. O atalho fica na pasta
// Inicializar (src/startup.js diz por que não a chave Run); legacyLoginItem é a entrada antiga.
const legacyLoginItem = () => ({ path: process.execPath, args: [app.getAppPath(), '--hidden'] });
let startup = null;
const getStartup = () => startup ??= createStartup({
  startupDir: path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup'),
  ...launchTarget(),
  writeShortcut: (file, operation, options) => shell.writeShortcutLink(file, operation, options),
  legacyIsOn: () => app.getLoginItemSettings(legacyLoginItem()).openAtLogin,
  removeLegacy: () => app.setLoginItemSettings({ openAtLogin: false, ...legacyLoginItem() }),
});
const startsWithWindows = () => { try { return getStartup().isOn(); } catch { return false; } };

function setStartWithWindows(on) {
  try { getStartup().setOn(!!on); } catch (err) { console.error('[vitral] iniciar com o Windows:', err.message); }
  refreshTray();
}

// Ligado por padrão uma única vez; se o usuário desmarcar, fica desmarcado.
function applyStartDefault() {
  if (settings.get().startDefaultApplied) return getStartup().refresh();
  setStartWithWindows(true);
  settings.set({ startDefaultApplied: true });
}

// Atalhos para abrir o Vitral (Iniciar e Área de Trabalho); o da Área de Trabalho nasce uma vez só.
function ensureLaunchShortcuts() {
  if (process.platform !== 'win32') return;
  const firstRun = !settings.get().launchShortcutsCreated;
  createLaunchShortcuts({
    menuDir: path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    desktopDir: app.getPath('desktop'),
    ...launchTarget(),
    writeShortcut: (file, operation, options) => shell.writeShortcutLink(file, operation, options),
  }).ensure({ firstRun });
  if (firstRun) settings.set({ launchShortcutsCreated: true });
}

// ---------- bandeja ----------
function trayMenu() {
  const s = settings.get();
  return [
    { label: 'Abrir o Vitral', click: () => editor.show() },
    { label: 'Abrir o navegador (LibreWolf)', click: () => browser?.open() },
    { label: 'Personalizar o navegador…', click: () => browser?.openSettings() },
    { label: 'Abrir o leitor de PDF', click: () => leitor?.open() },
    { label: 'Abrir o Ateliê de Escrita', click: () => atelie?.open() },
    { type: 'separator' },
    { label: 'Aplicar tema', enabled: false },
    ...themes.list().map((t) => ({
      label: t.name,
      type: 'radio',
      checked: t.id === s.activeTheme,
      click: () => doApply(t.id).catch((err) => console.error('[vitral] aplicar tema:', err.message)),
    })),
    { type: 'separator' },
    { label: 'Mostrar ícones do Windows', type: 'checkbox', checked: !!s.showWindowsIcons, click: (item) => setWindowsIcons(item.checked) },
    { label: 'Iniciar com o Windows', type: 'checkbox', checked: startsWithWindows(), click: (item) => setStartWithWindows(item.checked) },
    { label: 'Abrir links no navegador do Vitral', type: 'checkbox', checked: linksInBrowser(), click: (item) => { settings.set({ linksInBrowser: item.checked }); refreshTray(); } },
    { label: 'Exportar tema para Brave/Helium…', click: () => exportBrowserTheme() },
    { type: 'separator' },
    { label: 'Sair', click: () => { quitting = true; app.quit(); } },
  ];
}

// ---------- partida ----------
// Cada passo roda mesmo se um anterior falhar (sem bandeja, por exemplo, a área de trabalho ainda
// precisa voltar).
async function step(what, fn) {
  try {
    return await fn();
  } catch (err) {
    console.error(`[vitral] ${what}:`, err?.message || err);
    return null;
  }
}

app.whenReady().then(async () => {
  if (!isPrimary) return;
  settings = createSettings(dataPath('settings.json'));
  themes = createThemeStore({ dir: dataPath('themes'), seedDir: path.join(__dirname, 'themes') });
  profile = createProfile({
    settings,
    dir: dataPath('perfil'),
    legacyName: () => activeTheme()?.userName,
    toUrl: vfileUrl,
    onChange: (view) => desktop.setProfile(view).catch((err) => console.error('[vitral] perfil:', err.message)),
  });
  registerProtocols(UI_DIR);
  const boxActions = createBoxActions({
    boxService: () => desktop.boxService(),
    openBoxesTab: (action, boxId) => editor.openTab({ tab: 'caixas', action, boxId }),
    startSearch: (boxId) => desktop.startBoxSearch(boxId),
  });
  registerIpc({
    editor,
    desktop,
    media,
    themes,
    profile,
    boxActions,
    themeDefaults,
    saveTheme,
    removeTheme,
    applyTheme: doApply,
    openUrl,
    exportBrowserTheme,
    agenda: () => agenda,
    rotina: () => rotina,
    tasksAutoOpen,
    tasksShown,
    browser: () => browser,
    leitor: () => leitor,
    atelie: () => atelie,
    wallpapers: () => we.listWallpapers(),
    status: () => ({
      wallpaperEngine: !!we.findInstall(),
      rainmeter: rm.status(),
      activeTheme: settings.get().activeTheme || null,
      widgets: WIDGETS,
    }),
  });
  media.onChange((np) => {
    editor.send('media', np);
    desktop.send('media', np);
  });
  browser = createBrowser({
    preload: path.join(__dirname, 'src', 'browser', 'preload.js'),
    icon: APP_ICON,
    getTheme: () => activeTheme() || themeDefaults(),
  });
  leitor = createLeitor({
    preload: path.join(__dirname, 'src', 'leitor', 'preload.js'),
    icon: APP_ICON,
    dataDir: dataPath('leitor'),
    getTheme: () => activeTheme() || themeDefaults(),
    openUrl,
  });
  atelie = createAtelie({
    preload: path.join(__dirname, 'src', 'atelie', 'preload.js'),
    icon: APP_ICON,
    dataDir: dataPath('atelie'),
    openUrl,
    getTheme: () => activeTheme() || themeDefaults(),
    // Fichamentos: os livros da Estante e os grifos do Leitor de PDF.
    estante: { livros: () => leitor.livros(), anotacoes: (fp) => leitor.anotacoes(fp), abrirLivro: (fp) => leitor.abrirLivro(fp) },
  });
  media.start();

  // Primeira organização: as caixas do iTop, uma única vez.
  const firstOrganization = !settings.get().itopImported;
  await step('área de trabalho', () => desktop.startDesktop({
    boxImport: firstOrganization ? itopGroups(readItopBoxes()) : null,
    preload: PRELOAD,
    onExplorerRestart: reapplyWallpaper,
    onSessionEnd: () => icons?.restore(),
    boxDirs: [app.getPath('desktop'), path.join(process.env.PUBLIC || 'C:\\Users\\Public', 'Desktop')],
    boxFile: dataPath('boxes.json'),
  }));
  if (firstOrganization) settings.set({ itopImported: true });
  await step('perfil', () => desktop.setProfile(profile.view()));
  // A rotina à parte: uma falha na agenda (ou nos lembretes) não deixa o bloco sem rotina.
  await step('rotina', () => { rotina = createRotina({ file: dataPath('rotina.json') }); });
  await step('agenda', () => {
    agenda = createAgenda({ file: dataPath('agenda.json'), onChange: () => desktop.send('agenda:changed') });
    startReminders({ agenda, icon: APP_ICON, onOpen: (day) => desktop.send('agenda:open', day) });
  });
  await step('tarefas do dia', () => {
    powerMonitor.on('resume', () => setTimeout(askTasksOpen, 3000));
    powerMonitor.on('unlock-screen', () => setTimeout(askTasksOpen, 1500));
  });
  await step('ícones do Windows', startIconsGuard);
  await step('iniciar com o Windows', applyStartDefault);
  await step('atalhos', ensureLaunchShortcuts);
  if (!process.argv.includes('--hidden')) editor.show();
  tray = await step('bandeja', () => createTray({ icon: APP_ICON, onClick: () => editor.show(), template: trayMenu }));
  // Para testes: VITRAL_APPLY=id-do-tema aplica o tema ao abrir e mostra o resultado.
  if (process.env.VITRAL_APPLY) console.log(JSON.stringify(await doApply(process.env.VITRAL_APPLY)));
  else await step('tema ativo', restoreActiveTheme);
});

app.on('before-quit', (e) => {
  // O leitor de PDF grava as anotações e a página antes de fechar; depois o Vitral sai.
  if (leitor?.isOpen()) {
    e.preventDefault();
    // Se algo não foi gravado e a pessoa voltou para o Leitor, o Vitral também fica.
    leitor.close().then((fechou) => { if (fechou) app.quit(); else quitting = false; });
    return;
  }
  quitting = true;
  atelie?.flush();
  media.stop();
  desktop.stopSystem();
  desktop.boxService()?.stop();
  icons?.restore();
});
app.on('window-all-closed', (e) => e.preventDefault());
