// Ícone do Vitral na bandeja do Windows. O menu é montado de novo a cada mudança (tema aplicado,
// opção marcada), a partir de template().
const fs = require('fs');
const { app, Tray, Menu } = require('electron');

async function createTray({ icon, onClick, template }) {
  const image = fs.existsSync(icon) ? icon : await app.getFileIcon(process.execPath, { size: 'small' });
  const tray = new Tray(image);
  tray.setToolTip('Vitral');
  tray.on('click', onClick);
  const refresh = () => tray.setContextMenu(Menu.buildFromTemplate(template()));
  refresh();
  return { refresh };
}

module.exports = { createTray };
