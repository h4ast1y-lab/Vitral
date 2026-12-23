// Navegador do Vitral: o LibreWolf (motor Gecko, do Firefox) com um perfil só do Vitral. O Vitral escreve
// nesse perfil as cores do tema (userChrome.css), a nova aba (userContent.css) e a privacidade (user.js),
// e abre os links nele. Esta janela pequena é só para personalizar e baixar/atualizar o LibreWolf.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { BrowserWindow, ipcMain, dialog, shell, app, nativeImage, net } = require('electron');
const LW = require('./librewolf');
const XPI = require('./xpi');
const PF = require('./profile');
const { chromeTheme, folderName } = require('./chromeTheme');
const { hex, themePalette } = require('../color');
const store = require('../store');
const { themePreview } = require('../themes');
const { pageUrl } = require('../app/protocols');
const { brandWindow } = require('../app/identity');

const UPDATE_EVERY = 3 * 24 * 3600 * 1000; // procura versão nova do LibreWolf a cada 3 dias
const BG_FILE = 'vitral-fundo.jpg';

function createBrowser({ preload, icon, getTheme }) {
  let win = null; // janela "Personalizar o navegador"
  let busy = null; // { phase, pct } enquanto baixa/instala
  let lastError = null;
  let pendingUrls = []; // links pedidos enquanto o LibreWolf ainda baixa
  let systemExe = null; // LibreWolf instalado no Windows
  let changedWhileOpen = false;

  const userData = () => app.getPath('userData');
  const root = () => path.join(userData(), 'librewolf');
  const profileDir = () => path.join(root(), 'perfil');
  const lookDir = () => path.join(userData(), 'navegador');
  const photoFile = () => path.join(lookDir(), 'fundo.jpg');
  const fetchFn = (url, opts) => net.fetch(url, opts);

  // ---------- configurações (as mesmas do navegador antigo, no mesmo arquivo) ----------
  const cfgFile = () => path.join(userData(), 'navegador.json');
  let cfg = null;
  const config = () => {
    if (cfg) return cfg;
    const raw = store.loadJson(cfgFile(), { check: (d) => (d && typeof d === 'object' ? d : null), fallback: () => ({}) });
    cfg = {
      look: PF.cleanLook(raw.look),
      privacy: PF.cleanPrivacy(raw.privacy),
      // Favoritos do navegador antigo viram atalhos da nova aba na primeira abertura.
      bookmarks: PF.cleanMarks(raw.bookmarks),
      // Ajustes de uma vez só que já foram para o LibreWolf (o antigo pinsDone = atalhos).
      applied: Array.isArray(raw.applied) ? raw.applied.filter((k) => PF.ONCE.includes(k)) : raw.pinsDone ? ['pins'] : [],
      extensions: PF.cleanExtensions(raw.extensions),
      // Extensões que o Vitral já pôs no perfil. Se o usuário tirar uma pelo LibreWolf, ela não volta sozinha.
      extDone: Array.isArray(raw.extDone) ? raw.extDone.filter((id) => PF.EXTENSIONS.some((e) => e.id === id)) : [],
      // Versão (hash do conteúdo) de cada extensão própria que já está no perfil.
      localHash: raw.localHash && typeof raw.localHash === 'object' ? raw.localHash : {},
      // Extensões próprias que o LibreWolf chegou a instalar (aparecem no extensions.json do perfil).
      localSeen: Array.isArray(raw.localSeen) ? raw.localSeen.filter((id) => PF.EXTENSIONS.some((e) => e.local && e.id === id)) : [],
      exePath: typeof raw.exePath === 'string' ? raw.exePath : null,
      lastCheck: Number(raw.lastCheck) || 0,
      oldCleaned: !!raw.oldCleaned,
    };
    return cfg;
  };
  const saveConfig = () => {
    try { store.saveJson(cfgFile(), config()); } catch (err) { console.error('[navegador] salvar:', err.message); }
  };

  // ---------- qual LibreWolf usar ----------
  // 1) o que o usuário escolheu; 2) o portátil baixado pelo Vitral; 3) o instalado no Windows.
  // Achado uma vez, fica guardado; sem achar, procura de novo a cada pedido (a pessoa pode ter instalado
  // o LibreWolf com o Vitral aberto).
  async function findSystem() {
    if (LW.exists(systemExe)) return systemExe;
    systemExe = LW.systemCandidates().find(LW.exists) || null;
    if (!systemExe) {
      const reg = await LW.registryPath().catch(() => null);
      if (LW.exists(reg)) systemExe = reg;
    }
    return systemExe;
  }
  function current() {
    const c = config();
    if (LW.exists(c.exePath)) return { exe: c.exePath, source: 'escolhido' };
    const st = LW.readState(root());
    if (LW.exists(st.exe)) return { exe: st.exe, source: 'vitral', tag: st.tag };
    if (LW.exists(systemExe)) return { exe: systemExe, source: 'sistema' };
    return null;
  }
  const gate = LW.startGate({ inUse: () => LW.profileInUse(profileDir()) });
  const running = () => gate.running();

  // ---------- perfil ----------
  // Imagem do fundo (a foto do usuário ou o papel de parede do tema) já reduzida a maxWidth. PNG e
  // JPEG abrem direto; GIF (a prévia da maioria dos papéis do Wallpaper Engine), WebP e BMP, pela
  // miniatura do Windows.
  async function loadImage(src, maxWidth) {
    if (!src || !fs.existsSync(src)) return null;
    let img = nativeImage.createFromPath(src);
    if (img.isEmpty()) img = await nativeImage.createThumbnailFromPath(src, { width: maxWidth, height: Math.round(maxWidth * 0.625) }).catch(() => null);
    if (!img || img.isEmpty()) return null;
    return img.getSize().width > maxWidth ? img.resize({ width: maxWidth, quality: 'good' }) : img;
  }
  const backgroundSource = () => {
    const { bg } = config().look;
    return bg === 'foto' ? photoFile() : bg === 'tema' ? themePreview(getTheme()) : null;
  };

  // Fundo da nova aba, no máximo 2560 px.
  async function writeBackground(chromeDir) {
    const dest = path.join(chromeDir, BG_FILE);
    const img = await loadImage(backgroundSource(), 2560).catch((err) => { console.error('[navegador] fundo:', err.message); return null; });
    // Uma imagem que não deu para trocar (presa pelo LibreWolf aberto) não impede as cores e a
    // privacidade de serem gravadas: a anterior fica até a próxima vez.
    try {
      if (!img) { fs.rmSync(dest, { force: true }); return null; }
      store.writeFileAtomic(dest, img.toJPEG(86));
    } catch (err) {
      console.error('[navegador] fundo:', err.message);
      if (!img || !fs.existsSync(dest)) return null;
    }
    return `${BG_FILE}?v=${Date.now().toString(36)}`;
  }

  // Grava o perfil inteiro; uma gravação espera a anterior terminar. Devolve true se levou ajustes
  // de uma vez só (ONCE) que ainda não tinham ido.
  let writing = Promise.resolve();
  function writeProfile() {
    const run = async () => {
      const c = config();
      const dir = profileDir();
      const chromeDir = path.join(dir, 'chrome');
      fs.mkdirSync(chromeDir, { recursive: true });
      const theme = getTheme();
      const background = await writeBackground(chromeDir);
      const once = PF.ONCE.filter((k) => !c.applied.includes(k));
      store.writeFileAtomic(path.join(dir, 'user.js'), PF.userJs({ theme, look: c.look, privacy: c.privacy, marks: c.bookmarks, once, extensions: c.extensions }));
      store.writeFileAtomic(path.join(chromeDir, 'userChrome.css'), PF.userChrome({ theme, look: c.look }));
      store.writeFileAtomic(path.join(chromeDir, 'userContent.css'), PF.userContent({ theme, look: c.look, background }));
      return once.length > 0;
    };
    const next = writing.then(run, run);
    writing = next.catch(() => {});
    return next;
  }

  // O navegador antigo (Electron) guardava cookies e uma lista de rastreadores: sai tudo, uma vez.
  function cleanOldBrowser() {
    const c = config();
    if (c.oldCleaned) return;
    for (const p of [path.join(userData(), 'Partitions', 'navegador'), path.join(lookDir(), 'lista-rastreadores.txt')]) {
      try { fs.rmSync(p, { recursive: true, force: true }); } catch { /* fica para a próxima */ }
    }
    c.oldCleaned = true;
    saveConfig();
  }

  // ---------- extensões ----------
  // Baixadas do addons.mozilla.org para uma pasta de espera; na hora de abrir o LibreWolf (fechado),
  // são copiadas para a pasta "extensions" do perfil. Depois o próprio LibreWolf as atualiza.
  const extCache = () => path.join(root(), 'extensoes');
  const extFile = (dir, e) => path.join(dir, `${e.id}.xpi`);
  const missing = () => PF.EXTENSIONS.filter((e) => !e.local && config().extensions[e.key] && !config().extDone.includes(e.id) && !LW.exists(extFile(extCache(), e)));
  // Pasta da extensão própria dentro do Vitral (extensions/escuro, extensions/corretor).
  const localDir = (e) => path.join(app.getAppPath(), 'extensions', e.local);
  // Ids das extensões que o LibreWolf tem instaladas no perfil.
  function installedIds() {
    try {
      const j = JSON.parse(fs.readFileSync(path.join(profileDir(), 'extensions.json'), 'utf8'));
      return new Set((j.addons || []).map((a) => a.id));
    } catch { return new Set(); }
  }
  // Só com o LibreWolf fechado: grava o .xpi quando a extensão é nova ou mudou desde a última vez.
  function placeLocal(e, dir) {
    const c = config();
    const src = localDir(e);
    if (!fs.existsSync(path.join(src, 'manifest.json'))) return;
    const hash = XPI.hashDir(src);
    const dest = extFile(dir, e);
    const existe = fs.existsSync(dest);
    if (installedIds().has(e.id) && !c.localSeen.includes(e.id)) c.localSeen.push(e.id);
    // Já posta e igual: nada a fazer.
    if (c.extDone.includes(e.id) && c.localHash[e.id] === hash && existe) return;
    // Sumiu depois de o LibreWolf instalar: o usuário tirou (não volta sozinha; volta se ele desligar
    // e ligar de novo no Vitral). Se o LibreWolf nunca instalou (recusou), põe de novo.
    if (c.extDone.includes(e.id) && !existe && c.localSeen.includes(e.id)) return;
    fs.mkdirSync(dir, { recursive: true });
    store.writeFileAtomic(dest, XPI.zip(src));
    c.localHash[e.id] = hash;
    if (!c.extDone.includes(e.id)) c.extDone.push(e.id);
  }
  let prefetching = null;
  function prefetchExtensions() {
    if (prefetching) return prefetching;
    const list = missing();
    if (!list.length) return Promise.resolve();
    fs.mkdirSync(extCache(), { recursive: true });
    prefetching = Promise.all(list.map(async (e) => {
      try {
        const r = await fetchFn(PF.amoUrl(e.id));
        if (!r.ok) throw new Error(`resposta ${r.status}`);
        const buf = Buffer.from(await r.arrayBuffer());
        // Um .xpi é um zip; o LibreWolf ainda confere a assinatura da Mozilla ao instalar.
        if (buf.length < 1000 || buf.length > 80 * 1048576 || buf.readUInt32LE(0) !== 0x04034b50) throw new Error('arquivo estranho');
        const tmp = `${extFile(extCache(), e)}.baixando`;
        fs.writeFileSync(tmp, buf);
        fs.renameSync(tmp, extFile(extCache(), e));
      } catch (err) { console.error(`[navegador] extensão ${e.name}:`, err.message); }
    })).finally(() => { prefetching = null; push(); });
    return prefetching;
  }
  // Só com o LibreWolf fechado: põe as que faltam e tira as que o usuário desligou no Vitral.
  function placeExtensions() {
    const c = config();
    const dir = path.join(profileDir(), 'extensions');
    for (const e of PF.EXTENSIONS) {
      const want = c.extensions[e.key];
      const done = c.extDone.includes(e.id);
      try {
        if (e.local) {
          if (want) placeLocal(e, dir);
          else if (done) {
            fs.rmSync(extFile(dir, e), { force: true });
            c.extDone = c.extDone.filter((id) => id !== e.id);
            delete c.localHash[e.id];
            c.localSeen = c.localSeen.filter((id) => id !== e.id);
          }
        } else if (want && !done && LW.exists(extFile(extCache(), e))) {
          fs.mkdirSync(dir, { recursive: true });
          fs.copyFileSync(extFile(extCache(), e), extFile(dir, e));
          c.extDone.push(e.id);
        } else if (!want && done) {
          fs.rmSync(extFile(dir, e), { force: true });
          c.extDone = c.extDone.filter((id) => id !== e.id);
        }
      } catch (err) { console.error(`[navegador] extensão ${e.name}:`, err.message); }
    }
    saveConfig();
  }
  const waitAtMost = (p, ms) => Promise.race([p, new Promise((res) => setTimeout(res, ms))]);

  // ---------- abrir ----------
  function launch(exe, urls) {
    const args = ['-profile', profileDir(), '-allow-downgrade'];
    for (const u of urls) args.push('-new-tab', u);
    const child = spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: false, cwd: path.dirname(exe) });
    gate.launched();
    child.on('error', (err) => {
      gate.failed();
      lastError = `Não deu para abrir o LibreWolf: ${err.message}`;
      push();
    });
    child.unref();
  }

  // Abre o navegador (e os endereços, se vierem: um ou uma lista). Sem LibreWolf, mostra a janela para baixar.
  let launching = null;
  async function open(url = null) {
    // Dois cliques seguidos enquanto ele ainda prepara: o segundo espera e só leva o link.
    if (launching) {
      await launching.catch(() => {});
      return url && url.length ? open(url) : true;
    }
    launching = openNow(url);
    try { return await launching; } finally { launching = null; }
  }
  async function openNow(url) {
    const urls = (Array.isArray(url) ? url : [url]).filter((u) => u && PF.isWebUrl(u));
    await findSystem();
    const cur = current();
    if (!cur) {
      pendingUrls.push(...urls);
      openSettings();
      return false;
    }
    // Abriu há pouco e ainda não travou o perfil: espera, para o link ir para a cópia que está subindo
    // (e o perfil não ser reescrito com ela abrindo).
    await gate.settle();
    const wasRunning = running();
    let exe = cur.exe;
    // Com o LibreWolf aberto, o pedido vai para a mesma cópia que está rodando.
    const st = LW.readState(root());
    if (wasRunning && LW.exists(st.lastExe)) exe = st.lastExe;
    try {
      if (!wasRunning) {
        cleanOldBrowser();
        await waitAtMost(prefetchExtensions(), 20000);
        placeExtensions();
        if (await writeProfile()) { config().applied = [...PF.ONCE]; saveConfig(); }
        changedWhileOpen = false;
        if (cur.source === 'vitral' && !busy) LW.cleanOld(root(), [path.dirname(exe)]);
      }
      launch(exe, urls);
      LW.writeState(root(), { ...LW.readState(root()), lastExe: exe });
      lastError = null;
    } catch (err) {
      lastError = `Não deu para preparar o navegador: ${err.message}`;
      openSettings();
      return false;
    }
    if (cur.source === 'vitral') autoUpdate();
    push();
    return true;
  }

  // ---------- baixar e atualizar ----------
  async function install(tag = null, { launch: openAfter = true } = {}) {
    if (busy) return;
    busy = { phase: 'versão', pct: 0 };
    lastError = null;
    push();
    try {
      await LW.installPortable({ root: root(), fetchFn, tag, onProgress: (p) => { busy = p; push(); } });
      config().lastCheck = Date.now();
      saveConfig();
      busy = null;
      push();
      // Baixou porque o usuário pediu: já abre (com os links que estavam esperando).
      if (openAfter) {
        const urls = pendingUrls.splice(0);
        await open(urls.length ? urls : null); // todos de uma vez, numa abertura só
      }
    } catch (err) {
      busy = null;
      lastError = `Não deu para baixar o LibreWolf: ${err.message}`;
      push();
    }
  }

  // Versão nova do LibreWolf (correções de segurança): baixa em segundo plano, sem mexer na que está
  // aberta. A nova passa a valer na próxima vez que o navegador abrir.
  let checking = false;
  async function autoUpdate(force = false) {
    const c = config();
    if (checking || busy || (!force && Date.now() - c.lastCheck < UPDATE_EVERY)) return null;
    checking = true;
    try {
      const st = LW.readState(root());
      const tag = await LW.latestTag(fetchFn);
      c.lastCheck = Date.now();
      saveConfig();
      if (st.tag && !LW.newer(tag, st.tag)) return false;
      await install(tag, { launch: false });
      return lastError ? null : true; // false quer dizer "já é a mais nova", não "falhou"
    } catch (err) {
      console.error('[navegador] atualizar:', err.message);
      if (force) { lastError = `Não deu para procurar atualização: ${err.message}`; push(); }
      return null;
    } finally { checking = false; }
  }

  async function pickExe() {
    const r = await dialog.showOpenDialog(win || undefined, {
      title: 'Onde está o librewolf.exe?', properties: ['openFile'],
      filters: process.platform === 'win32' ? [{ name: 'LibreWolf', extensions: ['exe'] }] : [],
    });
    const f = r.filePaths?.[0];
    if (r.canceled || !f) return;
    if (path.basename(f).toLowerCase() !== LW.EXE) {
      dialog.showErrorBox('Navegador Vitral', 'Escolha o arquivo librewolf.exe (fica na pasta onde o LibreWolf foi instalado).');
      return;
    }
    config().exePath = f;
    saveConfig();
    push();
  }
  function useAutomatic() {
    config().exePath = null;
    saveConfig();
    push();
  }

  // ---------- personalizar ----------
  async function pickPhoto() {
    const r = await dialog.showOpenDialog(win, { title: 'Foto de fundo', properties: ['openFile'], filters: [{ name: 'Imagens', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp'] }] });
    if (r.canceled || !r.filePaths[0]) return;
    const img = await loadImage(r.filePaths[0], 2560);
    if (!img) { dialog.showErrorBox('Navegador Vitral', 'Não deu para abrir essa imagem.'); return; }
    store.writeFileAtomic(photoFile(), img.toJPEG(88));
    setLook({ bg: 'foto' }, true);
  }
  // Grava o perfil de novo; com o LibreWolf aberto, vale quando ele for reaberto.
  function refreshProfile() {
    if (!fs.existsSync(profileDir()) && !current()) return;
    if (running()) changedWhileOpen = true;
    writeProfile().catch((err) => console.error('[navegador] perfil:', err.message));
  }
  function setLook(part, newPhoto = false) {
    const c = config();
    const before = c.look;
    c.look = PF.cleanLook({ ...before, ...part });
    saveConfig();
    refreshProfile();
    if (c.look.bg !== before.bg || newPhoto) sendBackground();
    push();
  }
  function setExtension({ key, on } = {}) {
    const c = config();
    if (!PF.EXTENSIONS.some((e) => e.key === key)) return;
    c.extensions = PF.cleanExtensions({ ...c.extensions, [key]: !!on });
    saveConfig();
    if (on) prefetchExtensions();
    if (running()) changedWhileOpen = true;
    push();
  }
  function setPrivacy(part) {
    const c = config();
    c.privacy = PF.cleanPrivacy({ ...c.privacy, ...part });
    saveConfig();
    refreshProfile();
    push();
  }

  // Prévia na janela: a imagem vai reduzida (no máximo 1280 px) para não pesar.
  async function previewImage() {
    const img = await loadImage(backgroundSource(), 1280).catch(() => null);
    return img ? `data:image/jpeg;base64,${img.toJPEG(80).toString('base64')}` : null;
  }
  async function sendBackground() {
    const data = await previewImage();
    if (win && !win.isDestroyed()) win.webContents.send('navegador:background', data);
  }

  function themePayload() {
    const t = getTheme();
    const p = themePalette(t);
    return {
      name: t?.name || 'Vitral',
      font: t?.fonts?.text || '',
      colors: { card: hex(p.card), cardText: hex(p.cardText), accent: hex(p.accent), accentText: hex(p.accentText), frame: hex(p.frame), frameText: hex(p.frameText), field: hex(p.field) },
    };
  }
  function applyTheme() {
    refreshProfile();
    if (!win || win.isDestroyed()) return;
    win.webContents.send('navegador:theme', themePayload());
    if (config().look.bg === 'tema') sendBackground();
    push();
  }

  function state() {
    const cur = current();
    const st = LW.readState(root());
    const isOpen = !!cur && running();
    return {
      found: !!cur,
      source: cur?.source || null,
      exe: cur?.exe || null,
      version: cur ? (cur.tag || LW.versionOf(cur.exe)) : null,
      chosen: !!config().exePath,
      managed: LW.exists(st.exe),
      running: isOpen,
      pending: isOpen && changedWhileOpen,
      busy,
      error: lastError,
      look: { ...config().look, hasPhoto: fs.existsSync(photoFile()) },
      privacy: config().privacy,
      extensions: PF.EXTENSIONS.map((e) => ({
        key: e.key, name: e.name, about: e.about, on: config().extensions[e.key],
        installed: config().extDone.includes(e.id),
        ready: e.local ? true : LW.exists(extFile(extCache(), e)),
      })),
      fetching: !!prefetching,
    };
  }
  let pushTimer = null;
  function push() {
    if (pushTimer || !win) return;
    pushTimer = setTimeout(() => {
      pushTimer = null;
      if (win && !win.isDestroyed()) win.webContents.send('navegador:state', state());
    }, 80);
  }

  async function exportChromeTheme(parent = win) {
    const theme = getTheme();
    const r = await dialog.showOpenDialog(parent || undefined, { title: 'Onde salvar o tema para o Brave/Helium?', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    const dir = path.join(r.filePaths[0], folderName(theme));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(chromeTheme(theme), null, 2));
    await dialog.showMessageBox(parent || undefined, {
      type: 'info', title: 'Tema exportado', noLink: true,
      message: 'Tema salvo. Para usar no Brave, Helium ou Chromium:',
      detail: '1. Abra brave://extensions (ou chrome://extensions).\n2. Ligue o "Modo do desenvolvedor".\n3. Clique em "Carregar sem compactação" e escolha a pasta:\n' + dir,
    });
    shell.showItemInFolder(path.join(dir, 'manifest.json'));
    return dir;
  }

  // ---------- janela "Personalizar o navegador" ----------
  function openSettings() {
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
      push();
      return;
    }
    findSystem().then(push);
    // A mesma moldura do editor: vidro do Windows e barra de título própria.
    win = new BrowserWindow({
      width: 1180, height: 760, minWidth: 900, minHeight: 600, show: false,
      title: 'Navegador do Vitral',
      backgroundColor: '#00000000',
      backgroundMaterial: 'acrylic',
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: '#00000000', symbolColor: '#e8e6f0', height: 44 },
      ...(icon && fs.existsSync(icon) ? { icon } : {}),
      webPreferences: { preload, contextIsolation: true, sandbox: true, spellcheck: false },
    });
    brandWindow(win);
    win.loadURL(pageUrl('navegador/index.html'));
    win.once('ready-to-show', () => win.show());
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.once('did-finish-load', sendBackground);
    // Enquanto a janela está aberta, acompanha se o LibreWolf abriu ou fechou.
    const watch = setInterval(push, 2500);
    win.on('closed', () => { clearInterval(watch); win = null; });
  }

  // A janela só pode mandar comandos desta lista.
  const COMMANDS = {
    ready: () => ({ theme: themePayload(), state: state() }),
    open: () => open(),
    install: () => install(),
    update: () => autoUpdate(true).then((r) => { if (r === false) { lastError = null; push(); } return r; }),
    pickExe: () => pickExe(),
    automatic: () => useAutomatic(),
    downloadPage: () => shell.openExternal('https://librewolf.net/installation/windows/'),
    look: (part) => setLook(part && typeof part === 'object' ? part : {}),
    privacy: (part) => setPrivacy(part && typeof part === 'object' ? part : {}),
    extension: (part) => setExtension(part && typeof part === 'object' ? part : {}),
    photo: () => pickPhoto().catch((err) => dialog.showErrorBox('Navegador Vitral', err.message)),
    exportTheme: () => exportChromeTheme().catch((err) => dialog.showErrorBox('Navegador Vitral', err.message)),
  };
  ipcMain.handle('navegador:cmd', async (e, name, arg) => {
    if (!win || e.sender !== win.webContents || !Object.hasOwn(COMMANDS, name)) return null;
    const out = await COMMANDS[name](typeof arg === 'string' ? arg.slice(0, 200) : arg);
    return name === 'ready' || name === 'update' ? out : null;
  });

  // Deixa as extensões baixadas antes da primeira abertura, sem atrasar o início do Vitral.
  setTimeout(() => { findSystem().then(() => { if (current()) prefetchExtensions(); }).catch(() => {}); }, 30000);

  return { open, openSettings, applyTheme, exportChromeTheme, isOpen: () => running() };
}

module.exports = { createBrowser };
