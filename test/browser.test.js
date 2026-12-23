const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const PF = require('../src/browser/profile');
const LW = require('../src/browser/librewolf');
const { chromeTheme, folderName } = require('../src/browser/chromeTheme');

const NOITE = { name: 'Noite/estrelada', colors: { accent: '#b75ff2', glass: '#1d0826', glassAlpha: 130, text: '#f4ecff', card: '#0d0d14', cardText: '#e8e8f4' }, fonts: { text: 'Segoe UI Variable Display' } };
const CLARO = { name: 'Claro', colors: { accent: '#2f6fed', glass: '#ffffff', glassAlpha: 220, text: '#1e1e2a', card: '#f5f5f7', cardText: '#1c1c22' } };
const prefsOf = (js) => Object.fromEntries([...js.matchAll(/user_pref\(("[^"]+"), (.+)\);/g)].map(([, k, v]) => [JSON.parse(k), JSON.parse(v)]));

test('tema do Chrome a partir do tema do Vitral', () => {
  const m = chromeTheme(NOITE);
  assert.strictEqual(m.manifest_version, 3);
  assert.deepStrictEqual(m.theme.colors.toolbar, [13, 13, 20]);
  assert.deepStrictEqual(m.theme.colors.ntp_link, [183, 95, 242]);
  for (const v of Object.values(m.theme.colors)) assert.ok(v.every((n) => Number.isInteger(n) && n >= 0 && n <= 255));
  assert.strictEqual(folderName({ name: 'Noite/estrelada' }), 'Vitral - Noiteestrelada');
  assert.ok(chromeTheme({}).theme.colors.frame.length === 3);
});

test('user.js: privacidade e aparência viram preferências do LibreWolf', () => {
  const p = prefsOf(PF.userJs({ theme: NOITE, look: { compact: true, marks: false }, privacy: { fingerprint: false, keepData: false, strictDns: true } }));
  assert.strictEqual(p['toolkit.legacyUserProfileCustomizations.stylesheets'], true);
  assert.strictEqual(p['privacy.resistFingerprinting'], false);
  assert.strictEqual(p['privacy.clearOnShutdown_v2.cookiesAndStorage'], true); // pediu para apagar
  assert.strictEqual(p['privacy.clearOnShutdown.history'], true);
  assert.strictEqual(p['network.trr.mode'], 3);
  assert.strictEqual(p['browser.uidensity'], 1);
  assert.strictEqual(p['browser.newtabpage.activity-stream.feeds.topsites'], false);
  assert.strictEqual(p['browser.theme.toolbar-theme'], 0); // tema escuro
  assert.ok(!('browser.newtabpage.pinned' in p));
  const d = prefsOf(PF.userJs({ theme: CLARO }));
  assert.strictEqual(d['privacy.resistFingerprinting'], true); // padrão do LibreWolf
  assert.strictEqual(d['network.trr.mode'], 2);
  // Padrão: logins (Google etc.) e histórico ficam; só o cache sai ao fechar.
  for (const k of ['privacy.clearOnShutdown_v2.cookiesAndStorage', 'privacy.clearOnShutdown_v2.historyFormDataAndDownloads', 'privacy.clearOnShutdown.cookies', 'privacy.clearOnShutdown.sessions', 'privacy.clearOnShutdown.history']) assert.strictEqual(d[k], false, k);
  assert.strictEqual(d['privacy.clearOnShutdown_v2.cache'], true);
  // O antigo "apagar ao fechar" salvo no navegador.json não desloga mais.
  assert.strictEqual(PF.cleanPrivacy({ clearOnClose: true }).keepData, true);
  assert.strictEqual(d['browser.theme.toolbar-theme'], 1); // tema claro
});

test('user.js: favoritos antigos viram atalhos só na primeira abertura', () => {
  const marks = [{ title: 'Vaticano', url: 'https://www.vatican.va/' }, { title: 'x', url: 'javascript:alert(1)' }, { title: 'dup', url: 'https://www.vatican.va/' }];
  const first = prefsOf(PF.userJs({ theme: NOITE, marks, once: PF.ONCE }));
  assert.deepStrictEqual(JSON.parse(first['browser.newtabpage.pinned']), [{ url: 'https://www.vatican.va/', label: 'Vaticano' }]);
  assert.strictEqual(first['browser.toolbars.bookmarks.visibility'], 'newtab');
  const later = prefsOf(PF.userJs({ theme: NOITE, marks, once: [] }));
  assert.ok(!('browser.newtabpage.pinned' in later) && !('browser.toolbars.bookmarks.visibility' in later));
});

test('user.js: textos estranhos não quebram o arquivo', () => {
  const js = PF.userJs({ theme: NOITE, marks: [{ title: 'a"); evil("', url: 'https://a.com/?q=")' }], once: PF.ONCE });
  for (const line of js.split('\n').filter((l) => l.startsWith('user_pref'))) assert.match(line, /^user_pref\("[^"]+", .+\);$/);
  const p = prefsOf(js);
  assert.strictEqual(JSON.parse(p['browser.newtabpage.pinned'])[0].label, 'a"); evil("');
});

test('userChrome.css: cores do tema, abas pílula e texto legível', () => {
  const css = PF.userChrome({ theme: NOITE, look: { tabs: 'pilula' } });
  assert.match(css, /--vitral-accent: #b75ff2/);
  assert.match(css, /--toolbar-bgcolor: var\(--vitral-card\)/);
  assert.match(css, /border-radius: 999px/);
  assert.strictEqual(css.split('{').length, css.split('}').length);
  const pal = PF.palette({ colors: { card: '#f5f5f7', cardText: '#f0f0f0', glass: '#ffffff', glassAlpha: 255, text: '#ffffff' } });
  assert.deepStrictEqual(pal.cardText, [20, 20, 26]); // texto claro em cartão claro vira escuro
  assert.deepStrictEqual(pal.frameText, [20, 20, 26]);
});

test('userContent.css: nova aba com frase, fundo e sem quebrar o CSS', () => {
  const css = PF.userContent({ theme: NOITE, look: { greeting: 'Paz e bem "}*/ body{display:none} <x>', bg: 'foto', blur: 6, dim: 40 }, background: 'vitral-fundo.jpg?v=1' });
  assert.match(css, /@-moz-document url\("about:newtab"\)/);
  assert.match(css, /url\("vitral-fundo\.jpg\?v=1"\)/);
  assert.match(css, /blur\(6px\)/);
  assert.match(css, /rgba\(0, 0, 0, 0\.40\)/);
  assert.match(css, /content: "Paz e bem \\"}\*\/ body\{display:none\} \\3c x>"/);
  assert.ok(!PF.userContent({ theme: NOITE, look: { greeting: '  ' } }).includes('.search-wrapper::before'));
  // Chaves equilibradas fora das strings.
  const bare = css.replace(/"(?:[^"\\]|\\.)*"/g, '""');
  assert.strictEqual(bare.split('{').length, bare.split('}').length);
});

test('opções inválidas voltam ao padrão', () => {
  assert.deepStrictEqual(PF.cleanLook({ bg: 'x', dim: 'a', blur: 99, tabs: 'z', greeting: 5 }), { ...PF.LOOK, blur: 30 });
  assert.deepStrictEqual(PF.cleanPrivacy(null), PF.PRIVACY);
  assert.deepStrictEqual(PF.cleanPrivacy({ fingerprint: false, sleepMin: 5 }), { ...PF.PRIVACY, fingerprint: false });
});

test('versões do LibreWolf: comparação e endereço do portátil', () => {
  assert.ok(LW.newer('161.0.1-1', '146.0.1-1'));
  assert.ok(LW.newer('161.0.1-2', '161.0.1-1'));
  assert.ok(LW.newer('161.0.2-1', '161.0.1-9'));
  assert.ok(!LW.newer('161.0.1-1', '161.0.1-1'));
  assert.ok(LW.isTag('161.0.1-1') && LW.isTag('162.0-1') && !LW.isTag('../x') && !LW.isTag('161'));
  assert.strictEqual(LW.portableUrl('161.0.1-1', 'x86_64'), 'https://dl.librewolf.net/librewolf/161.0.1-1/librewolf-161.0.1-1-windows-x86_64-portable.zip');
});

test('versão mais nova: pela API ou pela página de versões', async () => {
  const resp = (body, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => JSON.parse(body), text: async () => body });
  assert.strictEqual(await LW.latestTag(async () => resp('{"tag_name":"161.0.1-1"}')), '161.0.1-1');
  const page = '<a href="/librewolf/bsys6/releases/tag/160.0-2">x</a><a href="/librewolf/bsys6/releases/tag/161.0.1-1">y</a>';
  assert.strictEqual(await LW.latestTag(async (u) => (u.includes('/api/') ? resp('', false) : resp(page))), '161.0.1-1');
  await assert.rejects(LW.latestTag(async () => resp('nada')));
});

test('pasta do portátil: acha o executável e limpa versões velhas', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lw-'));
  const exeDir = path.join(root, 'tmp', 'librewolf-161.0.1-1', 'LibreWolf');
  fs.mkdirSync(exeDir, { recursive: true });
  fs.mkdirSync(path.join(root, 'tmp', 'librewolf-161.0.1-1', 'Profiles', 'Default'), { recursive: true });
  fs.writeFileSync(path.join(exeDir, LW.EXE), '');
  fs.writeFileSync(path.join(exeDir, 'application.ini'), '[App]\nVendor=LibreWolf\nVersion=161.0.1\n');
  const exe = LW.findExe(path.join(root, 'tmp'));
  assert.strictEqual(exe, path.join(exeDir, LW.EXE));
  assert.strictEqual(LW.versionOf(exe), '161.0.1');
  for (const d of ['146.0.1-1', '161.0.1-1', 'perfil', 'outra']) fs.mkdirSync(path.join(root, d));
  LW.cleanOld(root, [path.join(root, '161.0.1-1')]);
  assert.deepStrictEqual(fs.readdirSync(root).sort(), ['161.0.1-1', 'outra', 'perfil', 'tmp']);
  LW.writeState(root, { tag: '161.0.1-1' });
  assert.strictEqual(LW.readState(root).tag, '161.0.1-1');
  fs.rmSync(root, { recursive: true, force: true });
});

test('perfil livre ou em uso', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lwp-'));
  assert.strictEqual(LW.profileInUse(dir), false);
  if (process.platform !== 'win32') {
    fs.symlinkSync(`127.0.0.1:+${process.pid}`, path.join(dir, 'lock'));
    assert.strictEqual(LW.profileInUse(dir), true);
  }
  fs.rmSync(dir, { recursive: true, force: true });
});

test('extensões: lista, escolhas e endereço no site da Mozilla', () => {
  assert.deepStrictEqual(PF.cleanExtensions(null), { bitwarden: true, darkreader: true, onetab: true, containers: true, escuro: true, corretor: true });
  assert.deepStrictEqual(PF.cleanExtensions({ onetab: false, outra: true }), { bitwarden: true, darkreader: true, onetab: false, containers: true, escuro: true, corretor: true });
  assert.strictEqual(PF.amoUrl('{446900e4-71c2-419f-a6a7-df9c091e268b}'), 'https://addons.mozilla.org/firefox/downloads/latest/%7B446900e4-71c2-419f-a6a7-df9c091e268b%7D/latest.xpi');
  assert.strictEqual(new Set(PF.EXTENSIONS.map((e) => e.id)).size, PF.EXTENSIONS.length);
  const p = prefsOf(PF.userJs({ theme: NOITE }));
  assert.strictEqual(p['extensions.autoDisableScopes'], 14); // só as da pasta do perfil entram sem perguntar
  assert.strictEqual(p['extensions.startupScanScopes'], 1);
  assert.strictEqual(p['cookiebanners.service.mode'], 1);
});

test('extensões do Vitral sem assinatura: aceitas só enquanto alguma está ligada', () => {
  const pref = (ext) => PF.userJs({ extensions: ext }).match(/user_pref\("xpinstall\.signatures\.required", (\w+)\);/)[1];
  assert.strictEqual(pref(undefined), 'false');
  assert.strictEqual(pref({ escuro: false, corretor: true }), 'false');
  assert.strictEqual(pref({ escuro: false, corretor: false }), 'true');
});

test('LibreWolf recém-aberto: um segundo pedido espera ele travar o perfil (não abre outro nem reescreve o perfil)', async () => {
  let t = 0;
  let travado = false;
  const g = LW.startGate({ inUse: () => travado, now: () => t, sleep: async (ms) => { t += ms; if (t >= 1500) travado = true; }, windowMs: 15000 });
  assert.strictEqual(g.running(), false);
  g.launched();
  assert.strictEqual(g.running(), true, 'acabou de abrir: conta como aberto');
  await g.settle();
  assert.strictEqual(travado, true);
  assert.ok(t >= 1500 && t < 2000, 'esperou o cadeado aparecer, sem esperar a janela inteira');
  assert.strictEqual(g.running(), true);
});

test('LibreWolf que não chegou a abrir: a espera tem limite e depois ele conta como fechado', async () => {
  let t = 0;
  const g = LW.startGate({ inUse: () => false, now: () => t, sleep: async (ms) => { t += ms; }, windowMs: 15000 });
  g.launched();
  await g.settle();
  assert.ok(t >= 15000 && t < 16000);
  assert.strictEqual(g.running(), false);
  g.launched();
  g.failed();
  assert.strictEqual(g.running(), false, 'erro ao abrir: não espera nada');
});

test('nome do tema não fecha o comentário do CSS do LibreWolf (nem com "**//")', () => {
  for (const name of ['a**//b', 'x*/ #nav-bar { display: none } /*', 'linha\n*/ p{}']) {
    const theme = { name, colors: {} };
    for (const css of [PF.userChrome({ theme }), PF.userContent({ theme })]) {
      const primeira = css.split('\n')[0];
      assert.match(primeira, /^\/\* Gerado pelo Vitral: .*\*\/$/);
      assert.strictEqual(primeira.indexOf('*/'), primeira.length - 2, `comentário fechou antes: ${primeira}`);
    }
  }
});

test('versão nova: a revisão (-1, -2) não se mistura com o número de correção', () => {
  assert.ok(LW.newer('146.0.1-1', '146.0-2'), 'a correção 146.0.1 é mais nova que a 2ª revisão da 146.0');
  assert.ok(!LW.newer('146.0-2', '146.0.1-1'));
  assert.ok(LW.newer('146.0-2', '146.0-1'));
  assert.ok(LW.newer('147.0-1', '146.0.4-3'));
});

test('download que não consegue gravar no disco dá erro (sem derrubar o Vitral) e limpa o que ficou', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vitral-lw-'));
  fs.mkdirSync(path.join(root, 'baixando-1.0-1.zip')); // uma pasta no lugar do arquivo: gravar falha
  const fetchFn = async (url) => (/sha256/.test(url)
    ? { ok: true, text: async () => 'a'.repeat(64) }
    : { ok: true, status: 200, headers: new Headers({ 'content-length': '3' }), body: new Response('abc').body });
  await assert.rejects(LW.installPortable({ root, fetchFn, tag: '1.0-1' }));
  assert.deepEqual(fs.readdirSync(root), []);
});

test('download parado (a rede caiu sem avisar) desiste em vez de ficar baixando para sempre', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vitral-lw-'));
  const fetchFn = async (url, opts) => {
    if (/sha256/.test(url)) return { ok: true, text: async () => 'a'.repeat(64) };
    const body = new ReadableStream({
      start(c) { c.enqueue(new Uint8Array([1])); opts?.signal?.addEventListener('abort', () => c.error(opts.signal.reason)); },
    });
    return { ok: true, status: 200, headers: new Headers(), body };
  };
  await assert.rejects(LW.installPortable({ root, fetchFn, tag: '1.0-1', stallMs: 60 }), /parou/);
  assert.deepEqual(fs.readdirSync(root), []);
});
