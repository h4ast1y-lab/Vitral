// Ateliê de Escrita: o caderno de estudos do Vitral (anotações, fichamentos dos livros da Estante,
// resumos e textos), com revisão de texto pelo Corretor do Vitral (o mesmo motor da extensão do
// LibreWolf: dicionário, erros comuns e regras de gramática, sem IA e sem internet).
// A página (ui/atelie) faz tudo; aqui ficam a janela (vidro e cores do tema ativo), os dados, a ponte
// com a Estante do Leitor de PDF e o Corretor (numa thread própria, src/atelie/corretor.js).
// Dados: %APPDATA%\vitral\atelie\atelie.json (textos e preferências: as mesmas chaves que o
// artefato guardava no navegador).
const fs = require('fs');
const path = require('path');
const { BrowserWindow, ipcMain, dialog, screen, Menu } = require('electron');
const store = require('../store');
const { hex, themePalette } = require('../color');
const { pageUrl } = require('../app/protocols');
const { brandWindow } = require('../app/identity');
const { createCorretor } = require('./corretor');

function createAtelie({ preload, icon, dataDir, openUrl, getTheme = () => null, estante = null }) {
  let win = null;
  let dados = null; // { chave: texto JSON } como o localStorage do artefato
  let salvarT = null;
  const corretor = createCorretor();

  const dadosFile = () => path.join(dataDir, 'atelie.json');
  const alive = () => !!win && !win.isDestroyed();
  const daJanela = (e) => alive() && e.sender === win.webContents;

  // As cores do tema ativo, como o Leitor recebe (src/leitor/index.js).
  function tema() {
    const t = getTheme();
    const p = themePalette(t);
    return {
      fonte: t?.fonts?.text || '',
      cores: { card: hex(p.card), cardText: hex(p.cardText), accent: hex(p.accent), accentText: hex(p.accentText), frame: hex(p.frame), frameText: hex(p.frameText), field: hex(p.field) },
      escuro: !!p.dark,
    };
  }
  // Os botões do Windows (minimizar, maximizar, fechar) ficam por cima da barra do Ateliê.
  const overlay = () => ({ color: '#00000000', symbolColor: tema().cores.frameText, height: 48 });
  function applyTheme() {
    if (!alive()) return;
    win.webContents.send('atelie:tema', tema());
    try { win.setTitleBarOverlay(overlay()); } catch { /* sem barra sobreposta */ }
  }

  const carregar = () => {
    if (dados) return dados;
    const raw = store.loadJson(dadosFile(), { check: (d) => (d && typeof d === 'object' && !Array.isArray(d) ? d : null), fallback: () => ({}) });
    dados = Object.fromEntries(Object.entries(raw).filter(([k, v]) => typeof k === 'string' && typeof v === 'string'));
    return dados;
  };
  // Grava já (ao fechar e ao sair do Vitral) ou logo depois da última mudança. Se o disco recusar
  // (cheio, arquivo preso por outro programa), avisa a página e tenta de novo até conseguir.
  let falhou = false;
  function avisarFalha(f) {
    if (f === falhou) return;
    falhou = f;
    if (alive()) win.webContents.send('atelie:falha', f);
  }
  function flush() {
    clearTimeout(salvarT);
    salvarT = null;
    if (!dados) return;
    try {
      store.saveJson(dadosFile(), dados);
      avisarFalha(false);
    } catch (err) {
      console.error('[atelie] salvar:', err.message);
      avisarFalha(true);
      salvarT = setTimeout(flush, 5000);
    }
  }
  const agendar = () => { clearTimeout(salvarT); salvarT = setTimeout(flush, 400); };

  // Texto (.md) ou bytes (.docx, montado na página), onde o usuário escolher.
  async function salvarArquivo({ filename, texto, bytes }) {
    const nome = String(filename || 'texto.md').replace(/[\\/:*?"<>|]+/g, '').trim() || 'texto.md';
    const word = bytes instanceof Uint8Array;
    const r = await dialog.showSaveDialog(win, { defaultPath: nome, filters: [word ? { name: 'Documento do Word', extensions: ['docx'] } : { name: 'Markdown', extensions: ['md'] }] });
    if (r.canceled || !r.filePath) return { ok: false, code: 'cancelled' };
    if (word) fs.writeFileSync(r.filePath, bytes); else fs.writeFileSync(r.filePath, String(texto ?? ''), 'utf8');
    return { ok: true };
  }

  // ---------- comunicação com a página ----------
  ipcMain.on('atelie:dados', (e) => { e.returnValue = daJanela(e) ? carregar() : {}; });
  ipcMain.on('atelie:tema', (e) => { e.returnValue = daJanela(e) ? tema() : null; });
  ipcMain.on('atelie:set', (e, k, v) => {
    if (!daJanela(e) || typeof k !== 'string') return;
    if (typeof v === 'string') carregar()[k] = v; else delete carregar()[k];
    agendar();
  });
  const CMDS = {
    // Revisão de texto: os blocos do texto aberto -> os problemas de cada um.
    revisar: (p) => corretor.revisar(p?.blocos, p?.opcoes),
    salvar: salvarArquivo,
    abrirLink: (url) => { if (/^https?:\/\//i.test(String(url))) openUrl(String(url)); },
    // Estante do Leitor: os livros, os grifos e notas de um PDF e abrir o livro no Leitor.
    livros: () => { try { return estante?.livros() || []; } catch { return []; } },
    anotacoes: (fp) => { try { return estante?.anotacoes(String(fp || '')) || { grifos: [], notas: [] }; } catch { return { grifos: [], notas: [] }; } },
    abrirLivro: (fp) => { estante?.abrirLivro(String(fp || '')); },
  };
  ipcMain.handle('atelie:cmd', (e, nome, arg) => {
    if (!daJanela(e) || !Object.hasOwn(CMDS, nome)) return null;
    return CMDS[nome](arg);
  });

  function menuDeContexto(p) {
    const itens = [];
    if (p.isEditable) {
      for (const s of (p.dictionarySuggestions || []).slice(0, 5)) itens.push({ label: s, click: () => win.webContents.replaceMisspelling(s) });
      if (p.misspelledWord) {
        itens.push({ label: 'Adicionar ao dicionário', click: () => win.webContents.session.addWordToSpellCheckerDictionary(p.misspelledWord) });
        itens.push({ type: 'separator' });
      }
      itens.push({ label: 'Recortar', role: 'cut', enabled: p.editFlags.canCut }, { label: 'Copiar', role: 'copy', enabled: p.editFlags.canCopy },
        { label: 'Colar', role: 'paste', enabled: p.editFlags.canPaste }, { type: 'separator' }, { label: 'Selecionar tudo', role: 'selectAll' });
    } else if (p.selectionText) {
      itens.push({ label: 'Copiar', role: 'copy' });
    }
    if (itens.length) Menu.buildFromTemplate(itens).popup({ window: win });
  }

  function open() {
    if (alive()) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
      return;
    }
    const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    win = new BrowserWindow({
      width: Math.min(1280, area.width),
      height: Math.round(area.height * 0.9),
      minWidth: 420,
      minHeight: 400,
      show: false,
      title: 'Ateliê de Escrita',
      backgroundColor: '#00000000',
      backgroundMaterial: 'acrylic',
      titleBarStyle: 'hidden',
      titleBarOverlay: overlay(),
      autoHideMenuBar: true,
      ...(icon && fs.existsSync(icon) ? { icon } : {}),
      webPreferences: { preload, contextIsolation: true, sandbox: true, spellcheck: true },
    });
    brandWindow(win);
    win.setMenu(null);
    try { win.webContents.session.setSpellCheckerLanguages(['pt-BR']); } catch { /* idioma indisponível */ }
    win.loadURL(pageUrl('atelie/index.html'));
    win.once('ready-to-show', () => { win.maximize(); win.show(); win.focus(); });
    win.webContents.on('did-finish-load', () => { if (falhou) win.webContents.send('atelie:falha', true); });
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.setWindowOpenHandler(({ url }) => { CMDS.abrirLink(url); return { action: 'deny' }; });
    win.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 3) console.log('[atelie]', e.message); });
    win.webContents.on('context-menu', (_e, p) => menuDeContexto(p));
    win.on('closed', () => {
      win = null;
      corretor.encerrar();
      flush();
    });
  }

  return { open, flush, applyTheme, isOpen: alive };
}

module.exports = { createAtelie };
