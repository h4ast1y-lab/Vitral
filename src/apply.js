// Aplica um tema: papel de parede no Wallpaper Engine e widgets desenhados pelo Vitral
// (ou, se o tema pedir, um layout salvo do Rainmeter).
const we = require('./wallpaperEngine');
const rm = require('./rainmeter');
const desktop = require('./desktop');

async function applyTheme(theme) {
  const steps = [];
  const log = (ok, text) => steps.push({ ok, text });

  // 1. Papel de parede
  if (!(await we.applyThemeWallpapers(theme, { log }))) log(true, 'Papel de parede mantido (o tema não escolhe um)');

  // 2. Widgets
  if (theme.rainmeter.mode === 'layout') {
    await desktop.applyDesktopTheme(theme);
    log(true, 'Widgets do Vitral escondidos (as caixas continuam)');
    if (theme.rainmeter.layout) {
      await rm.loadLayout(theme.rainmeter.layout).then(
        () => log(true, `Rainmeter: layout "${theme.rainmeter.layout}"`),
        (e) => log(false, `Rainmeter: ${e.message}`),
      );
    }
  } else {
    try {
      const off = await rm.deactivateSuite();
      if (off.length) log(true, `Rainmeter: ${off.length} widgets antigos do Vitral desligados`);
    } catch (e) {
      log(false, `Rainmeter: ${e.message}`);
    }
    const shown = await desktop.applyDesktopTheme(theme);
    log(true, `Widgets do Vitral: ${shown.length} cartões`);
  }
  return steps;
}

module.exports = { applyTheme };
