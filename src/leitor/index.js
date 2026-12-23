// Leitor de PDF do Vitral: uma janela sem moldura, do tamanho da tela, onde o PDF fica sobre uma
// mesa de vidro. A página (ui/leitor) faz tudo com o pdf.js; aqui ficam a janela, os arquivos e os
// dados: %APPDATA%\vitral\leitor\leitor.json (Estante, coleções, livros físicos, fichas dos PDFs, meta e
// cronômetro), capas.json (as capas da Estante), sessoes.json (o histórico de leitura) e
// anotacoes\<impressão digital>.json.
// O PDF original nunca é alterado: anotações ficam nesses arquivos e só saem num PDF exportado.
const fs = require('fs');
const path = require('path');
const { BrowserWindow, ipcMain, dialog, shell, screen, Menu } = require('electron');
const store = require('../store');
const { hex, themePalette } = require('../color');
const { pageUrl } = require('../app/protocols');
const { brandWindow } = require('../app/identity');
const {
  cleanRecents, upsertRecent, addBook, cleanCapas, cleanColecoes, fpsEmColecoes, editarColecoes,
  isFingerprint, isPdfPath, isColecaoId, capaOk, MAX_PDF_BYTES,
} = require('./dados');
const L = require('./leituras');
const { livrosDaEstante, resumoDasAnotacoes } = require('../atelie/estudos');

function createLeitor({ preload, icon, dataDir, getTheme, openUrl }) {
  let win = null;
  let fechando = false; // a página já gravou tudo e pode fechar
  let saindo = false; // a janela está fechando (a página grava antes): um pedido novo espera ela fechar
  let pedido = null; // PDF pedido antes da janela ficar pronta
  let pronta = false; // a página já pediu "pronto": daí em diante um PDF pedido vai direto para ela
  let reabrir = false; // pedido feito enquanto a janela fechava: abre uma janela nova quando ela fechar
  let vigia = null; // prazo da página para responder ao pedido de fechar
  let perguntando = false; // a pessoa está decidindo o que fazer com anotações que não foram gravadas
  let esperando = []; // quem pediu para fechar (ao sair do Vitral) e quer saber se fechou mesmo
  const permitidos = new Set(); // PDFs que a página pode ler (escolhidos, arrastados, recentes)

  const cfgFile = () => path.join(dataDir, 'leitor.json');
  const capasFile = () => path.join(dataDir, 'capas.json');
  const sessoesFile = () => path.join(dataDir, 'sessoes.json');
  const notasFile = (fp) => path.join(dataDir, 'anotacoes', `${fp.toLowerCase()}.json`);
  const objeto = (d) => (d && typeof d === 'object' && !Array.isArray(d) ? d : null);
  const vistaDaEstante = (v) => ({
    colecao: isColecaoId(v?.colecao) ? v.colecao : '',
    ordem: v?.ordem === 'nome' ? 'nome' : 'recentes',
    status: [...L.STATUS, 'todos'].includes(v?.status) ? v.status : 'lendo',
  });
  let cfg = null;
  let capas = {};
  let sessoes = null;
  // PDFs que ficam na Estante além do limite de recentes: os das coleções, os que têm ficha e o do
  // cronômetro (senão o livro sendo lido podia sair da Estante com o tempo ainda contando).
  const manterPdfs = () => new Set([...fpsEmColecoes(cfg.colecoes), ...Object.keys(cfg.fichas), ...(cfg.cronometro ? [cfg.cronometro.livro] : [])]);
  const config = () => {
    if (cfg) return cfg;
    const raw = store.loadJson(cfgFile(), { check: objeto, fallback: () => ({}) });
    const colecoes = cleanColecoes(raw.colecoes);
    const fichas = L.cleanFichas(raw.fichas);
    const rodando = L.cleanCronometro(raw.cronometro);
    cfg = {
      recentes: cleanRecents(raw.recentes, new Set([...fpsEmColecoes(colecoes), ...Object.keys(fichas), ...(rodando ? [rodando.livro] : [])])),
      colecoes,
      fisicos: L.cleanFisicos(raw.fisicos),
      fichas,
      meta: L.cleanMeta(raw.meta),
      cronometro: rodando,
      ultimo: isFingerprint(raw.ultimo) ? raw.ultimo : null,
      leitura: ['normal', 'sepia', 'noite'].includes(raw.leitura) ? raw.leitura : 'normal',
      pastaExportar: typeof raw.pastaExportar === 'string' ? raw.pastaExportar : '',
      estante: vistaDaEstante(raw.estante),
    };
    // As capas moravam dentro dos recentes (até a versão das coleções): passam para capas.json uma vez.
    const antigas = Object.fromEntries((Array.isArray(raw.recentes) ? raw.recentes : [])
      .filter((r) => isFingerprint(r?.fp) && capaOk(r.capa)).map((r) => [r.fp.toLowerCase(), r.capa]));
    capas = { ...antigas, ...store.loadJson(capasFile(), { check: objeto, fallback: () => ({}) }) };
    arrumar();
    if (Object.keys(antigas).length) { saveConfig(); saveCapas(); }
    return cfg;
  };
  // Depois de cada mudança: tira o excesso de soltos, as capas, fichas e entradas de coleção sem livro.
  function arrumar() {
    cfg.recentes = cleanRecents(cfg.recentes, manterPdfs());
    const pdfs = new Set(cfg.recentes.map((r) => r.fp));
    cfg.fichas = L.cleanFichas(cfg.fichas, pdfs);
    const fps = new Set([...pdfs, ...cfg.fisicos.map((f) => f.id)]);
    cfg.colecoes = cfg.colecoes.map((c) => (c.livros.every((f) => fps.has(f)) ? c : { ...c, livros: c.livros.filter((f) => fps.has(f)) }));
    const antes = Object.keys(capas).length;
    capas = cleanCapas(capas, fps);
    for (const r of cfg.recentes) permitir(r.arquivo);
    return Object.keys(capas).length !== antes;
  }
  const saveConfig = () => {
    // Com cópia de segurança: leitor.json guarda a Estante inteira (livros, coleções, fichas).
    try { store.saveJson(cfgFile(), config()); } catch (err) { console.error('[leitor] salvar:', err.message); }
  };
  const carregarSessoes = () => {
    sessoes ??= L.cleanSessoes(store.loadJson(sessoesFile(), { check: (d) => (Array.isArray(d) ? d : null), fallback: () => [] }));
    return sessoes;
  };
  const saveSessoes = () => {
    try { store.saveJson(sessoesFile(), carregarSessoes()); } catch (err) { console.error('[leitor] salvar sessões:', err.message); }
  };
  const saveCapas = () => {
    try { store.saveJson(capasFile(), capas, { backup: false }); } catch (err) { console.error('[leitor] salvar capas:', err.message); }
  };
  const alive = () => !!win && !win.isDestroyed();
  const send = (canal, dado) => { if (alive()) win.webContents.send(canal, dado); };
  const permitir = (file) => permitidos.add(path.resolve(file).toLowerCase());

  function tema() {
    const t = getTheme();
    const p = themePalette(t);
    return {
      fonte: t?.fonts?.text || '',
      cores: { card: hex(p.card), cardText: hex(p.cardText), accent: hex(p.accent), accentText: hex(p.accentText), frame: hex(p.frame), frameText: hex(p.frameText), field: hex(p.field) },
      escuro: !!p.dark,
    };
  }

  // Quais PDFs da Estante ainda estão no lugar. Conferido sem travar o Vitral: um livro num disco de
  // rede que não responde conta como presente depois de 1,5 s.
  const sumidos = new Set();
  async function conferirArquivos() {
    await Promise.all(config().recentes.map(async (r) => {
      let limite;
      const falta = await Promise.race([
        fs.promises.access(r.arquivo).then(() => false, () => true),
        new Promise((ok) => { limite = setTimeout(() => ok(false), 1500); }),
      ]);
      clearTimeout(limite);
      if (falta) sumidos.add(r.arquivo); else sumidos.delete(r.arquivo);
    }));
  }

  // O que a Estante mostra: os livros (PDFs, com a capa e se o arquivo ainda está lá, e os físicos), as
  // coleções, a vista, o tempo lido, a meta e o cronômetro. Todo livro tem "fp": a sua chave.
  function estante() {
    const c = config();
    const t = L.totais(carregarSessoes());
    const pdfs = c.recentes.map((r) => {
      const f = c.fichas[r.fp] || {};
      return {
        ...r, tipo: 'pdf', capa: capas[r.fp] || null, existe: !sumidos.has(r.arquivo),
        status: L.statusDoPdf(r, f), statusFixo: f.status || '', autor: f.autor || '', notas: f.notas || '', seg: t.porLivro[r.fp] || 0,
      };
    });
    const fisicos = c.fisicos.map((f) => ({
      ...f, tipo: 'fisico', fp: f.id, nome: f.titulo, existe: true, capa: capas[f.id] || null, aberto: f.lido,
      progresso: f.paginas ? Math.min(1, f.pagina / f.paginas) : 0, seg: t.porLivro[f.id] || 0,
    }));
    return {
      livros: [...pdfs, ...fisicos],
      colecoes: c.colecoes,
      vista: c.estante,
      tempo: { hoje: t.hoje, semana: t.semana, total: t.total, sequencia: t.sequencia, ultimos: t.ultimos },
      meta: c.meta,
      cronometro: cronometro(),
    };
  }
  const nomeDoLivro = (k) => {
    const c = config();
    return c.fisicos.find((f) => f.id === k)?.titulo || c.recentes.find((r) => r.fp === k)?.nome || '';
  };
  // O cronômetro como a página precisa: o livro, os segundos até agora e se está pausado.
  function cronometro() {
    const k = config().cronometro;
    if (!k) return null;
    return { ...k, nome: nomeDoLivro(k.livro), segundos: L.decorrido(k), pausado: !k.desde, agora: Date.now() };
  }
  // A página em que o livro está agora (1, 2, 3...; 0 = não sabe).
  // Cronômetro rodando no livro que sai da Estante: o tempo lido até aqui vira uma sessão (como no "esquecer").
  function pararCronometroDe(k, pagina) {
    const c = config();
    const r = L.pararSeFor(c.cronometro, k, Date.now(), pagina);
    if (r.sessao) { carregarSessoes().push(r.sessao); saveSessoes(); }
    c.cronometro = r.cronometro;
  }
  function paginaDe(k) {
    const c = config();
    const f = c.fisicos.find((x) => x.id === k);
    if (f) return f.pagina;
    const r = c.recentes.find((x) => x.fp === k);
    return r && r.aberto ? r.pagina + 1 : 0;
  }
  const existeLivro = (k) => !!L.chave(k) && (config().fisicos.some((f) => f.id === k) || config().recentes.some((r) => r.fp === L.chave(k)));
  // Começou a ler: o que estava em "quero ler" passa para "lendo".
  function comecou(k) {
    const c = config();
    const f = c.fisicos.find((x) => x.id === k);
    if (f && f.status === 'quero') c.fisicos = c.fisicos.map((x) => (x === f ? { ...x, status: 'lendo' } : x));
    if (c.fichas[k]?.status === 'quero') c.fichas[k] = { ...c.fichas[k], status: 'lendo' };
  }
  // Leu (até a página "ate", se veio): o livro físico anda e pode ir para concluídos.
  // soAvancar: uma leitura registrada para trás no tempo não faz o livro voltar de página.
  function leuAte(k, ate, agora = Date.now(), { soAvancar = false } = {}) {
    const c = config();
    const antes = c.fisicos.find((x) => x.id === k);
    if (!antes) return;
    let f = antes;
    if (ate && !(soAvancar && Number(ate) <= antes.pagina)) {
      const r = L.editarFisicos(c.fisicos, { op: 'mudar', id: k, pagina: ate }, { agora });
      if (!r.erro) f = r.fisicos.find((x) => x.id === k);
    }
    c.fisicos = c.fisicos.map((x) => (x.id === k ? { ...f, lido: Math.max(antes.lido, agora) } : x));
  }
  const autorizado = (f) => isPdfPath(f) && permitidos.has(path.resolve(f).toLowerCase());

  // ---------- janela ----------
  function criar() {
    // Na tela onde está o mouse, ocupando a área de trabalho (como um app maximizado, sem moldura).
    const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    const w = Math.round(area.width * 0.82);
    const h = Math.round(area.height * 0.86);
    fechando = false;
    saindo = false;
    pronta = false;
    win = new BrowserWindow({
      x: area.x + Math.round((area.width - w) / 2),
      y: area.y + Math.round((area.height - h) / 2),
      width: w,
      height: h,
      minWidth: 560,
      minHeight: 400,
      show: false,
      title: 'Leitor do Vitral',
      backgroundColor: '#00000000',
      backgroundMaterial: 'acrylic',
      titleBarStyle: 'hidden', // sem barra de título nem botões do Windows: a mesa vai até a borda
      ...(icon && fs.existsSync(icon) ? { icon } : {}),
      webPreferences: { preload, contextIsolation: true, sandbox: true, spellcheck: true },
    });
    brandWindow(win);
    win.loadURL(pageUrl('leitor/index.html'));
    win.once('ready-to-show', () => { win.maximize(); win.show(); win.focus(); });
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 3) console.log('[leitor]', e.message); });
    win.webContents.on('context-menu', (_e, p) => menuDeContexto(p));
    for (const ev of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) {
      win.on(ev, () => send('leitor:janela', { maximizada: win.isMaximized(), telaCheia: win.isFullScreen() }));
    }
    // Fechar: a página grava as anotações e a posição antes (com um limite, para nunca travar) e responde
    // "fechada" ou, se não gravou e a pessoa preferiu não perder o que marcou, "ficou".
    win.on('close', (e) => {
      if (fechando) return;
      e.preventDefault();
      if (perguntando) return;
      saindo = true;
      send('leitor:fechar');
      vigiar();
    });
    win.on('closed', () => {
      win = null;
      semVigia();
      responder(true);
      if (reabrir) { reabrir = false; open(); }
    });
  }
  // A página tem 2,5 s para responder. Cada comando dela renova o prazo: um disco lento não faz a
  // janela fechar no meio da gravação.
  function vigiar() {
    semVigia();
    vigia = setTimeout(() => { vigia = null; if (alive()) { fechando = true; win.close(); } }, 2500);
  }
  function semVigia() { clearTimeout(vigia); vigia = null; }
  function responder(fechou) { for (const r of esperando.splice(0)) r(fechou); }
  // A janela não vai mais fechar: volta ao normal, e o que foi pedido enquanto ela fechava abre nela.
  function ficou() {
    semVigia();
    saindo = false;
    reabrir = false;
    responder(false);
    open();
  }

  // Corretor ortográfico nas notas e copiar/colar com o botão direito.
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

  // Abre a janela (ou traz para a frente). arquivo: um PDF para abrir nela.
  function open(arquivo = null) {
    if (arquivo && isPdfPath(arquivo)) { permitir(arquivo); pedido = arquivo; }
    if (!alive()) return criar();
    // Fechando: abre de novo assim que fechar, com o PDF pedido (senão o pedido some com a janela).
    if (saindo) {
      reabrir = true;
      return;
    }
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    // Página ainda carregando: o pedido fica para o "pronto" (senão se perderia no caminho).
    if (pedido && pronta) { send('leitor:abrir', pedido); pedido = null; }
  }

  // Sem parar o resto do Vitral enquanto um PDF grande (ou num disco lento) é lido.
  async function ler(arquivo) {
    if (!isPdfPath(arquivo)) throw new Error('Só arquivos PDF.');
    const abs = path.resolve(arquivo);
    if (!permitidos.has(abs.toLowerCase())) throw new Error('Arquivo não autorizado.');
    const st = await fs.promises.stat(abs);
    if (!st.isFile()) throw new Error('Não é um arquivo.');
    if (st.size > MAX_PDF_BYTES) throw new Error('PDF grande demais (mais de 1 GB).');
    const dados = await fs.promises.readFile(abs);
    sumidos.delete(arquivo);
    return dados;
  }

  async function salvarComo({ dados, nome, tipo, arquivo }) {
    const pdf = tipo === 'pdf';
    const pasta = config().pastaExportar || (isPdfPath(arquivo) ? path.dirname(arquivo) : '');
    const base = String(nome || 'documento').replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '').slice(0, 120) || 'documento';
    const r = await dialog.showSaveDialog(win, {
      title: pdf ? 'Salvar PDF anotado' : 'Salvar as anotações',
      defaultPath: path.join(pasta, pdf ? `${base} (anotado).pdf` : `${base} (anotações).md`),
      filters: pdf ? [{ name: 'PDF', extensions: ['pdf'] }] : [{ name: 'Texto (Markdown)', extensions: ['md'] }, { name: 'Texto', extensions: ['txt'] }],
    });
    if (r.canceled || !r.filePath) return null;
    store.writeFileAtomic(r.filePath, pdf ? Buffer.from(dados) : String(dados));
    config().pastaExportar = path.dirname(r.filePath);
    saveConfig();
    shell.showItemInFolder(r.filePath);
    return r.filePath;
  }

  // A página só pode mandar comandos desta lista.
  const COMMANDS = {
    pronto: async () => {
      await conferirArquivos();
      const c = config();
      const ultimo = pedido ? null : c.recentes.find((r) => r.fp === c.ultimo && !sumidos.has(r.arquivo)) || null;
      const abrir = pedido;
      pedido = null;
      pronta = true;
      return { tema: tema(), estante: estante(), ultimo, abrir, leitura: c.leitura, janela: { maximizada: alive() && win.isMaximized() } };
    },
    escolher: async () => {
      const r = await dialog.showOpenDialog(win, { title: 'Abrir PDF', properties: ['openFile'], filters: [{ name: 'PDF', extensions: ['pdf'] }] });
      const f = r.canceled ? null : r.filePaths[0];
      if (f) permitir(f);
      return f || null;
    },
    // Vários PDFs de uma vez (para pôr na Estante ou numa coleção sem abrir).
    escolherVarios: async () => {
      const r = await dialog.showOpenDialog(win, { title: 'Pôr PDFs na Estante', properties: ['openFile', 'multiSelections'], filters: [{ name: 'PDF', extensions: ['pdf'] }] });
      const arquivos = r.canceled ? [] : r.filePaths.filter(isPdfPath);
      for (const f of arquivos) permitir(f);
      return arquivos;
    },
    // Arquivo arrastado para a janela (o caminho vem do próprio Electron, no preload).
    arrastado: (f) => { if (!isPdfPath(f)) return false; permitir(f); return true; },
    ler: (f) => ler(f),
    // null: o PDF ainda não tem anotações. Se há arquivo e nada dele (nem a cópia) abriu, é erro:
    // a página então não grava por cima (senão as anotações viravam um arquivo vazio).
    // Um .tmp sozinho que não abre é uma primeira gravação que não terminou (o arquivo de verdade
    // nunca chegou a existir): fica guardado ao lado e o PDF segue sem anotações, sem travar para sempre.
    anotacoes: (fp) => {
      if (!isFingerprint(fp)) return null;
      const f = notasFile(fp);
      const d = store.loadJson(f, { check: (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : null) });
      if (d !== null) return d;
      // Existe mas não deu para ler (outro programa segurando): trava, para não gravar por cima.
      // Se abre mas está estragado, store.loadJson já guardou uma cópia (.estragado-<hora>): o PDF
      // abre sem anotações e volta a gravar normalmente (a primeira gravação conserta o arquivo).
      const ilegivel = (x) => { try { fs.readFileSync(x); return false; } catch (e) { return e.code !== 'ENOENT'; } };
      if ([f, `${f}.bak`].some(ilegivel)) {
        throw new Error('o arquivo de anotações deste PDF não abriu');
      }
      const tmp = `${f}.tmp`;
      if (fs.existsSync(tmp)) {
        try { fs.renameSync(tmp, `${tmp}.estragado-${Date.now()}`); } catch {}
      }
      return null;
    },
    salvar: ({ fp, dados } = {}) => {
      if (!isFingerprint(fp) || !dados || typeof dados !== 'object') return false;
      const texto = JSON.stringify(dados);
      if (texto.length > 20 * 1024 * 1024) return false;
      store.saveJson(notasFile(fp), dados);
      return true;
    },
    // As anotações não foram gravadas e a janela vai fechar (ou outro PDF vai abrir no lugar): só a
    // pessoa decide se perde o que marcou. Devolve 'tentar', 'voltar' ou 'perder'.
    naoSalvou: async ({ nome, motivo, trocando } = {}) => {
      semVigia();
      perguntando = true;
      try {
        if (win.isMinimized()) win.restore();
        const { response } = await dialog.showMessageBox(win, {
          type: 'warning',
          title: 'Leitor do Vitral',
          message: `Não deu para salvar as anotações de "${String(nome || 'este PDF').slice(0, 200)}".`,
          detail: `${motivo ? `Motivo: ${String(motivo).slice(0, 400)}\n\n` : ''}Sem salvar, o que você marcou desde a última gravação se perde.`,
          buttons: ['Tentar de novo', 'Voltar ao Leitor', trocando ? 'Abrir o outro sem salvar' : 'Fechar sem salvar'],
          defaultId: 0,
          cancelId: 1,
          noLink: true,
        });
        return ['tentar', 'voltar', 'perder'][response] || 'voltar';
      } finally {
        perguntando = false;
        if (saindo) vigiar();
      }
    },
    // Abriu ou leu mais um pouco: entra (ou sobe) na Estante, com a página e a capa.
    recente: (r = {}) => {
      const c = config();
      if (!isFingerprint(r.fp) || !autorizado(r.arquivo)) return false;
      const fp = r.fp.toLowerCase();
      const capaNova = capaOk(r.capa) && capas[fp] !== r.capa;
      if (capaNova) capas[fp] = r.capa;
      // Com manterPdfs: só as coleções deixariam cair um livro com ficha (e a ficha e as notas iriam junto).
      c.recentes = upsertRecent(c.recentes, { ...r, capa: undefined }, manterPdfs());
      c.ultimo = fp;
      if (arrumar() || capaNova) saveCapas();
      saveConfig();
      return true;
    },
    // Tira da Estante e de todas as coleções (as anotações e o tempo lido continuam guardados). Um
    // livro físico é apagado.
    esquecer: (fp) => {
      const c = config();
      const k = String(fp || '').toLowerCase();
      const pagina = paginaDe(k); // antes de sair da Estante
      c.recentes = c.recentes.filter((r) => r.fp !== k);
      c.fisicos = c.fisicos.filter((f) => f.id !== k);
      delete c.fichas[k];
      pararCronometroDe(k, pagina);
      c.colecoes = editarColecoes(c.colecoes, { op: 'tirarDeTodas', fps: [k] }).colecoes;
      if (c.ultimo === k) c.ultimo = null;
      if (arrumar()) saveCapas();
      saveConfig();
      return estante();
    },
    estante: async () => { await conferirArquivos(); return estante(); },
    estanteVista: (v) => { config().estante = vistaDaEstante(v); saveConfig(); },
    // Criar, renomear e apagar coleções; pôr e tirar PDFs (só os que já estão na Estante).
    colecao: (op = {}) => {
      const c = config();
      const naEstante = new Set([...c.recentes.map((r) => r.fp), ...c.fisicos.map((f) => f.id)]);
      const fps = (l) => (Array.isArray(l) ? l : []).map((f) => String(f).toLowerCase()).filter((f) => naEstante.has(f));
      const r = editarColecoes(c.colecoes, { ...op, fps: fps(op.fps), livros: fps(op.livros) });
      if (!r.erro) {
        c.colecoes = r.colecoes;
        if (op.op === 'apagar' && c.estante.colecao === op.id) c.estante = vistaDaEstante({ ...c.estante, colecao: '' });
        if (arrumar()) saveCapas();
        saveConfig();
      }
      return { ...estante(), id: r.id || null, erro: r.erro || null };
    },
    // PDFs lidos pela página (impressão digital, páginas, capa) sem abrir: entram na Estante e, se
    // vier uma coleção, nela também.
    adicionar: ({ livros = [], colecao = null } = {}) => {
      const c = config();
      const validos = (Array.isArray(livros) ? livros : []).filter((l) => isFingerprint(l?.fp) && autorizado(l.arquivo)).slice(0, 1000);
      const fps = validos.map((l) => l.fp.toLowerCase());
      if (colecao) {
        const r = editarColecoes(c.colecoes, { op: 'por', id: colecao, fps, dentro: true });
        if (r.erro) return { ...estante(), erro: r.erro };
        c.colecoes = r.colecoes;
      }
      const manter = manterPdfs();
      const agora = Date.now();
      validos.forEach((l, k) => {
        c.recentes = addBook(c.recentes, { fp: l.fp, arquivo: l.arquivo, nome: l.nome, paginas: l.paginas }, manter, agora - k);
        if (capaOk(l.capa) && !capas[fps[k]]) capas[fps[k]] = l.capa;
      });
      arrumar();
      saveConfig();
      saveCapas();
      return { ...estante(), erro: null };
    },
    // Livro físico: criar, mudar (título, autor, páginas, página atual, status, notas, capa) e apagar.
    fisico: (op = {}) => {
      const c = config();
      const paginaApagada = op.op === 'apagar' ? paginaDe(String(op.id || '')) : 0; // antes de sair da Estante
      const r = L.editarFisicos(c.fisicos, op);
      if (r.erro) return { ...estante(), erro: r.erro };
      c.fisicos = r.fisicos;
      let capaMudou = false;
      if (op.op !== 'apagar' && op.capa !== undefined) {
        if (op.capa === null) capaMudou = delete capas[r.id];
        else if (capaOk(op.capa)) { capas[r.id] = op.capa; capaMudou = true; }
      }
      if (op.op === 'apagar') {
        c.colecoes = editarColecoes(c.colecoes, { op: 'tirarDeTodas', fps: [r.id] }).colecoes;
        pararCronometroDe(r.id, paginaApagada);
      }
      if (arrumar() || capaMudou) saveCapas();
      saveConfig();
      return { ...estante(), id: r.id, erro: null };
    },
    // Ficha de um PDF: status (vazio = automático), autor e notas.
    ficha: ({ fp, ...campos } = {}) => {
      const c = config();
      const k = L.chave(fp);
      if (!k || !c.recentes.some((r) => r.fp === k)) return { ...estante(), erro: 'PDF não encontrado na estante.' };
      const nova = L.cleanFicha({ ...c.fichas[k], ...campos });
      if (nova) c.fichas[k] = nova;
      else delete c.fichas[k];
      arrumar();
      saveConfig();
      return { ...estante(), erro: null };
    },
    meta: (m) => { config().meta = L.cleanMeta(m); saveConfig(); return estante(); },
    // Cronômetro de leitura (um de cada vez, para PDF ou livro físico). Continua contando com a janela
    // fechada: dá para ler o livro de papel e parar depois.
    //   iniciar {livro} · pausar · retomar · parar {seg?, ate?} · descartar
    cronometro: ({ acao, livro, seg, ate } = {}) => {
      const c = config();
      const agora = Date.now();
      let sessao = null;
      if (acao === 'iniciar') {
        const k = L.chave(livro);
        if (!existeLivro(k)) return { ...estante(), erro: 'Livro não encontrado.' };
        if (c.cronometro && c.cronometro.livro !== k) {
          // Outro livro no cronômetro: aquela sessão termina aqui.
          sessao = L.encerrar(c.cronometro, agora, { ate: paginaDe(c.cronometro.livro) });
          leuAte(c.cronometro.livro, 0, agora);
        }
        if (c.cronometro?.livro !== k) c.cronometro = L.iniciar(k, agora, paginaDe(k));
        else c.cronometro = L.retomar(c.cronometro, agora);
        comecou(k);
      } else if (acao === 'pausar') c.cronometro = L.pausar(c.cronometro, agora);
      else if (acao === 'retomar') c.cronometro = L.retomar(c.cronometro, agora);
      else if (acao === 'parar' && c.cronometro) {
        const k = c.cronometro.livro;
        const pagina = ate !== undefined && ate !== null && ate !== '' ? ate : paginaDe(k);
        sessao = L.encerrar(c.cronometro, agora, { seg, ate: pagina });
        c.cronometro = null;
        leuAte(k, pagina, agora);
      } else if (acao === 'descartar') c.cronometro = null;
      if (sessao) { carregarSessoes().push(sessao); saveSessoes(); }
      arrumar();
      saveConfig();
      return { ...estante(), sessao, erro: null };
    },
    // Leitura sem cronômetro: { livro, dia "AAAA-MM-DD", minutos, ate }.
    registrar: (p = {}) => {
      const k = L.chave(p.livro);
      if (!existeLivro(k)) return { ...estante(), erro: 'Livro não encontrado.' };
      const s = L.sessaoManual({ ...p, livro: k, de: paginaDe(k) });
      if (!s) return { ...estante(), erro: 'Diga o dia e quantos minutos leu.' };
      carregarSessoes().push(s);
      sessoes = L.cleanSessoes(sessoes);
      saveSessoes();
      comecou(k);
      leuAte(k, p.ate, s.inicio, { soAvancar: true });
      saveConfig();
      return { ...estante(), sessao: s, erro: null };
    },
    // As sessões de um livro (a mais nova primeiro), para a ficha.
    sessoes: (livro) => {
      const k = L.chave(livro);
      return k ? carregarSessoes().filter((s) => s.livro === k).reverse() : [];
    },
    apagarSessao: (id) => {
      const antes = carregarSessoes().length;
      sessoes = sessoes.filter((s) => s.id !== id);
      if (sessoes.length !== antes) saveSessoes();
      return estante();
    },
    leitura: (modo) => { if (['normal', 'sepia', 'noite'].includes(modo)) { config().leitura = modo; saveConfig(); } },
    exportar: (p = {}) => salvarComo(p),
    fonte: () => {
      // Fonte para os acentos e outras letras no PDF exportado (a Liberation Sans do pdf.js).
      const f = path.join(__dirname, '..', '..', 'ui', 'leitor', 'vendor', 'pdfjs', 'standard_fonts', 'LiberationSans-Regular.ttf');
      return fs.existsSync(f) ? fs.readFileSync(f) : null;
    },
    link: (url) => {
      const u = String(url || '');
      if (/^https?:\/\//i.test(u)) openUrl(u);
      else if (/^mailto:/i.test(u)) shell.openExternal(u).catch(() => {});
    },
    mostrar: (f) => { if (autorizado(f)) shell.showItemInFolder(f); },
    abrirFora: (f) => { if (autorizado(f)) shell.openPath(f); },
    janela: (acao) => {
      if (!alive()) return null;
      if (acao === 'minimizar') win.minimize();
      else if (acao === 'maximizar') (win.isMaximized() ? win.unmaximize() : win.maximize());
      else if (acao === 'telaCheia') win.setFullScreen(!win.isFullScreen());
      else if (acao === 'fechar') win.close();
      else if (acao === 'saindo') saindo = true;
      else if (acao === 'ficou') ficou();
      else if (acao === 'fechada') { fechando = true; win.close(); }
      return { maximizada: win.isMaximized(), telaCheia: win.isFullScreen() };
    },
  };
  ipcMain.handle('leitor:cmd', async (e, name, arg) => {
    if (!alive() || e.sender !== win.webContents || !Object.hasOwn(COMMANDS, name)) return null;
    try { return await COMMANDS[name](arg); } finally { if (vigia) vigiar(); }
  });

  // ---------- para o Ateliê de Escrita (fichamentos) ----------
  // Os livros da Estante, os grifos e notas gravados de um PDF e abrir um livro no Leitor.
  const livros = () => livrosDaEstante(config(), L.statusDoPdf);
  function anotacoesDe(k) {
    if (!isFingerprint(k)) return { grifos: [], notas: [] };
    return resumoDasAnotacoes(store.readJson(notasFile(k), objeto));
  }
  function abrirLivro(k) {
    const r = config().recentes.find((x) => x.fp === String(k).toLowerCase());
    if (r) open(r.arquivo); else open();
  }

  // Fecha gravando tudo antes (usado ao sair do Vitral). Devolve false se a janela ficou aberta: algo
  // não foi gravado e a pessoa preferiu voltar.
  function close() {
    if (!alive()) return Promise.resolve(true);
    return new Promise((resolve) => { esperando.push(resolve); win.close(); });
  }

  return {
    open,
    close,
    applyTheme: () => send('leitor:tema', tema()),
    isOpen: () => alive(),
    livros,
    anotacoes: anotacoesDe,
    abrirLivro,
  };
}

module.exports = { createLeitor };
