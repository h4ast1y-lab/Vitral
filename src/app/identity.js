// Identidade do Vitral no Windows. O processo é o electron.exe, então sem isto a barra de tarefas
// mostra o ícone e o nome do Electron, e fixar a janela na barra fixaria o Electron puro.
// O mesmo AppUserModelID vai no processo (main.js), em cada janela (brandWindow) e nos atalhos
// (src/startup.js): assim o Windows junta tudo como um app só, com o ícone e o nome do Vitral.
const path = require('path');
const { app } = require('electron');

const APP_ID = 'Vitral';
const APP_ICON = path.join(__dirname, '..', '..', 'installer', 'vitral.ico');

// O que abre o Vitral de novo (atalhos e janela fixada na barra): o electron.exe com a pasta do
// app, mais o ícone e o AppUserModelID.
const launchTarget = () => ({ execPath: process.execPath, appPath: app.getAppPath(), icon: APP_ICON, appId: APP_ID });

function brandWindow(win) {
  if (process.platform !== 'win32') return;
  const { execPath, appPath } = launchTarget();
  win.setAppDetails({
    appId: APP_ID,
    appIconPath: APP_ICON,
    appIconIndex: 0,
    relaunchCommand: `"${execPath}" "${appPath}"`,
    relaunchDisplayName: 'Vitral',
  });
}

module.exports = { APP_ID, APP_ICON, launchTarget, brandWindow };
