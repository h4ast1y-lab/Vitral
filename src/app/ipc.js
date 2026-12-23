// Tudo o que as páginas do Vitral podem pedir ao processo principal, num lugar só (o outro lado
// é o preload.js). Cada canal diz quem pode chamá-lo:
// - editor: a janela do editor de temas;
// - host: o anfitrião invisível dos cartões da área de trabalho;
// - vitral: os dois.
// Pedido de qualquer outra página recebe null. As janelas do navegador e do leitor de PDF têm um
// canal próprio, com a lista de comandos delas (src/browser/index.js, src/leitor/index.js).
const { ipcMain, dialog, shell } = require('electron');
const { toWebUrl } = require('../desktop/safe');
const { siteIcon } = require('../desktop/siteIcons');
const { itemIcon } = require('../desktop/itemIcons');
const { galleryImages, galleryFolderToOpen } = require('../desktop/gallery');
const { fillPreviews } = require('../wallpaperPreview');
const { readSource } = require('../profile');
const { vfileUrl } = require('./protocols');
const surface = require('../desktop/surface');

const IMAGES = ['png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp'];

// v: o Vitral montado no main.js (editor, desktop, temas, perfil, agenda...).
function registerIpc(v) {
  const who = {
    editor: (e) => v.editor.isSender(e),
    host: (e) => v.desktop.isHost(e.sender),
    vitral: (e) => v.editor.isSender(e) || v.desktop.isHost(e.sender),
  };
  const handle = (channel, allow, fn) =>
    ipcMain.handle(channel, (e, ...args) => (who[allow](e) ? fn(...args) : null));
  const pick = async (options) => {
    const r = await dialog.showOpenDialog(v.editor.parent() || undefined, options);
    return r.canceled ? null : r.filePaths[0] || null;
  };
  const icon = async (promise) => {
    const file = await promise.catch(() => null);
    return file ? vfileUrl(file) : null;
  };

  // ---------- editor de temas ----------
  handle('status', 'editor', () => v.status());
  handle('themes:list', 'editor', () => v.themes.list());
  handle('themes:defaults', 'editor', () => v.themeDefaults());
  handle('themes:save', 'editor', (t) => v.saveTheme(t));
  handle('themes:remove', 'editor', (id) => v.removeTheme(id));
  handle('themes:apply', 'editor', (id) => v.applyTheme(id));
  handle('wallpapers:list', 'editor', async () => fillPreviews(await v.wallpapers()));
  handle('pick:folder', 'editor', () => pick({ properties: ['openDirectory'] }));
  handle('screens:list', 'editor', () => v.desktop.listScreens());
  // GIF ou vídeo do bloco de mídia das outras telas.
  handle('screens:pickMedia', 'editor', async () => {
    const file = await pick({
      title: 'Escolher GIF ou vídeo',
      properties: ['openFile'],
      filters: [{ name: 'GIF, imagens e vídeos', extensions: ['gif', 'webp', 'png', 'jpg', 'jpeg', 'mp4', 'm4v', 'webm'] }],
    });
    return file ? { path: file, url: vfileUrl(file) } : null;
  });
  handle('browser:open', 'editor', () => { v.browser()?.open(); });
  handle('browser:settings', 'editor', () => { v.browser()?.openSettings(); });
  handle('browser:exportTheme', 'editor', () => v.exportBrowserTheme());

  // Perfil: só o editor muda. A foto chega já recortada (PNG quadrado) pelo próprio editor.
  handle('profile:get', 'editor', () => v.profile.view());
  handle('profile:setName', 'editor', (name) => v.profile.setName(name));
  handle('profile:pickPhoto', 'editor', async () => {
    const file = await pick({ title: 'Escolher foto do perfil', properties: ['openFile'], filters: [{ name: 'Imagens', extensions: IMAGES }] });
    if (!file) return null;
    try {
      return { dataUrl: readSource(file) };
    } catch (err) {
      return { error: err.message };
    }
  });
  handle('profile:savePhoto', 'editor', (dataUrl) => v.profile.savePhoto(dataUrl));
  handle('profile:removePhoto', 'editor', () => v.profile.removePhoto());

  // ---------- editor e área de trabalho ----------
  handle('media:now', 'vitral', () => v.media.now());
  handle('media:command', 'vitral', (cmd) => v.media.command(cmd));
  // Ícone de um site (barra lateral e lista de sites do editor), guardado no computador.
  handle('site:icon', 'vitral', (url) => icon(siteIcon(url)));
  // O anfitrião recebe as caixas já com as janelas; o editor, só a organização.
  ipcMain.handle('boxes:get', (e) => {
    if (who.host(e)) return v.desktop.getBoxes();
    return who.editor(e) ? v.desktop.boxService()?.state() ?? null : null;
  });
  handle('boxes:update', 'vitral', (op) => v.desktop.boxService()?.update(op) ?? null);

  // ---------- área de trabalho ----------
  handle('desktop:getLayout', 'host', () => v.desktop.getLayout());
  handle('desktop:setCard', 'host', (name, spec) => {
    const r = spec?.rect;
    if (typeof name !== 'string' || !r || !['x', 'y', 'width', 'height'].every((k) => Number.isFinite(r[k]))) return false;
    surface.setCard(name, {
      rect: { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) },
      radius: Number(spec.radius) || 0,
      blur: !!spec.blur,
      clickThrough: !!spec.clickThrough,
    });
    return true;
  });
  // Endereços sem "https://" (o editor aceita "youtube.com") ganham o https:// aqui.
  handle('desktop:openUrl', 'host', (url) => {
    const web = toWebUrl(url);
    if (web) v.openUrl(web);
  });
  handle('desktop:gallery', 'host', async () => (await galleryImages(v.desktop.currentTheme()?.galleryFolder)).map(vfileUrl));
  handle('desktop:openGallery', 'host', async () => {
    const folder = await galleryFolderToOpen(v.desktop.currentTheme()?.galleryFolder);
    if (folder) shell.openPath(folder);
  });
  // Clique na pílula da saudação: abre o editor na aba Perfil.
  handle('desktop:openProfile', 'host', () => v.editor.openTab({ tab: 'perfil' }));
  handle('leitor:open', 'host', () => { v.leitor()?.open(); });
  handle('atelie:open', 'host', () => { v.atelie()?.open(); });
  handle('system:now', 'host', () => v.desktop.systemNow());
  handle('system:procsWatch', 'host', (on) => { v.desktop.watchProcs(!!on); });
  handle('system:kill', 'host', (name) => v.desktop.killProcess(name));
  handle('agenda:raise', 'host', () => v.desktop.raiseStage());
  handle('agenda:lower', 'host', () => { v.desktop.lowerStage(); });
  handle('agenda:range', 'host', (from, to) => v.agenda()?.range(from, to) ?? {});
  handle('agenda:pending', 'host', (today) => v.agenda()?.pending(today) ?? []);
  // Bloco da rotina: abre sozinho na primeira vez do dia (main.js decide; o host marca quando abriu).
  handle('tasks:autoOpen', 'host', (today) => v.tasksAutoOpen(today));
  handle('tasks:shown', 'host', (today) => v.tasksShown(today));
  handle('agenda:update', 'host', (op) => v.agenda()?.update(op) ?? { ok: false, error: 'Agenda indisponível' });
  // Rotina por dia da semana (bloco da 1ª imagem da galeria).
  handle('rotina:get', 'host', (dia) => v.rotina()?.get(dia) ?? null);
  handle('rotina:update', 'host', (op) => v.rotina()?.update(op) ?? { ok: false, error: 'Rotina indisponível' });
  handle('boxes:icon', 'host', (id) => icon(itemIcon(v.boxActions.itemOf(id))));
  handle('boxes:open', 'host', (id) => { v.boxActions.open(id); });
  handle('boxes:itemMenu', 'host', (id) => { v.boxActions.itemMenu(id); });
  handle('boxes:boxMenu', 'host', (id) => { v.boxActions.boxMenu(id); });
  handle('boxes:focus', 'host', (id, on) => typeof id === 'string' && v.desktop.focusBox(id, !!on));
}

module.exports = { registerIpc };
