// Perfil do LibreWolf gerado pelo Vitral: user.js (privacidade e aparência), userChrome.css (cores da
// janela) e userContent.css (nova aba no estilo do Vitral). Só funções puras: quem grava é o index.js.
const { hex, rgba, mix, readable, themePalette } = require('../color');

const LOOK = { bg: 'none', dim: 35, blur: 0, greeting: 'Navegar com calma', marks: true, compact: false, tabs: 'vitral' };
// keepData: guarda cookies, logins e histórico ao fechar (antes era clearOnClose, ligado por padrão,
// que deslogava tudo a cada abertura; o valor antigo é ignorado de propósito).
const PRIVACY = { fingerprint: true, keepData: true, strictDns: false };
const DOH = 'https://dns.quad9.net/dns-query';

// Extensões que o Vitral põe no perfil (baixadas do addons.mozilla.org, assinadas pela Mozilla).
// De privacidade, só as que somam ao que o LibreWolf e o uBlock Origin já fazem.
const EXTENSIONS = [
  { key: 'bitwarden', id: '{446900e4-71c2-419f-a6a7-df9c091e268b}', name: 'Bitwarden', about: 'Cofre de senhas aberto e cifrado, sincroniza com o celular.' },
  { key: 'darkreader', id: 'addon@darkreader.org', name: 'Dark Reader', about: 'Modo escuro em qualquer site.' },
  { key: 'onetab', id: 'extension@one-tab.com', name: 'OneTab', about: 'Junta todas as abas numa lista e libera memória.' },
  { key: 'containers', id: '@testpilot-containers', name: 'Multi-Account Containers', about: 'Separa sites em caixas (trabalho, banco, compras): um não vê os cookies do outro.' },
  // Feitas pelo Vitral (pasta extensions/ do projeto): empacotadas na hora, sem baixar nada.
  { key: 'escuro', id: 'escuro@vitral.local', local: 'escuro', name: 'Escuro do Vitral', about: 'Modo escuro bonito, ligado site por site (o Pinterest já começa escuro). Botão na barra ou Alt+Shift+E.' },
  { key: 'corretor', id: 'corretor@vitral.local', local: 'corretor', name: 'Corretor do Vitral', about: 'Corrige português do Brasil onde você escreve (WhatsApp, e-mails, formulários), no seu computador, sem IA.' },
];
const amoUrl = (id) => `https://addons.mozilla.org/firefox/downloads/latest/${encodeURIComponent(id)}/latest.xpi`;

const clamp = (v, lo, hi, d) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.max(lo, Math.min(hi, Math.round(Number(v)))) : d);
function cleanLook(raw = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    bg: ['none', 'tema', 'foto'].includes(r.bg) ? r.bg : LOOK.bg,
    dim: clamp(r.dim, 0, 85, LOOK.dim),
    blur: clamp(r.blur, 0, 30, LOOK.blur),
    greeting: typeof r.greeting === 'string' ? r.greeting.replace(/[\x00-\x1f]/g, ' ').slice(0, 60) : LOOK.greeting,
    marks: r.marks === undefined ? LOOK.marks : !!r.marks,
    compact: !!r.compact,
    tabs: r.tabs === 'pilula' ? 'pilula' : 'vitral',
  };
}
// Quais extensões o usuário quer (todas ligadas por padrão).
function cleanExtensions(raw = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return Object.fromEntries(EXTENSIONS.map((e) => [e.key, r[e.key] === undefined ? true : !!r[e.key]]));
}
function cleanPrivacy(raw = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const bool = (k) => (r[k] === undefined ? PRIVACY[k] : !!r[k]);
  return { fingerprint: bool('fingerprint'), keepData: bool('keepData'), strictDns: bool('strictDns') };
}
const isWebUrl = (u) => {
  try { const x = new URL(String(u)); return x.protocol === 'https:' || x.protocol === 'http:'; } catch { return false; }
};
function cleanMarks(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const b of list) {
    if (!b || !isWebUrl(b.url) || seen.has(b.url)) continue;
    seen.add(b.url);
    out.push({ title: String(b.title || '').replace(/[\x00-\x1f]/g, ' ').trim().slice(0, 60) || new URL(b.url).hostname, url: String(b.url).slice(0, 2000) });
    if (out.length >= 16) break;
  }
  return out;
}

// ---------- cores ----------
// Paleta do navegador a partir das cores do tema do Vitral (src/color.js).
const palette = themePalette;

// Texto dentro de um comentário /* */: sem * nem / ("**//" viraria "*/" depois de tirar um "*/") e sem quebra de linha.
const commentText = (s) => String(s).replace(/[*/\x00-\x1f\x7f]/g, '').slice(0, 80);
// Texto seguro dentro de content: "..." no CSS.
const cssString = (s) => `"${String(s).replace(/[\\"]/g, '\\$&').replace(/[\x00-\x1f\x7f]/g, ' ').replace(/</g, '\\3c ')}"`;
const fontFamily = (theme) => {
  const f = String(theme?.fonts?.text || '').replace(/[^\p{L}\p{N} _-]/gu, '').trim();
  return `${f ? `${cssString(f)}, ` : ''}"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif`;
};

// ---------- user.js ----------
const prefLine = (k, v) => `user_pref(${JSON.stringify(k)}, ${typeof v === 'string' ? JSON.stringify(v) : v});`;

// Ajustes aplicados uma vez só (depois o usuário muda no próprio LibreWolf sem o Vitral desfazer).
const ONCE = ['pins', 'bookmarksBar'];

function userPrefs({ theme, look, privacy, marks = [], once = [], extensions } = {}) {
  const L = cleanLook(look);
  const P = cleanPrivacy(privacy);
  const pal = palette(theme);
  const pins = cleanMarks(marks).map(({ title, url }) => ({ url, label: title }));
  const p = {
    // Lê o userChrome.css e o userContent.css do perfil.
    'toolkit.legacyUserProfileCustomizations.stylesheets': true,
    'intl.locale.requested': 'pt-BR,en-US',
    'browser.shell.checkDefaultBrowser': false,
    // Janela: escura ou clara conforme as cores do tema, compacta se pedido, vidro do Windows 11.
    'browser.theme.toolbar-theme': pal.dark ? 0 : 1,
    'browser.uidensity': L.compact ? 1 : 0,
    'browser.compactmode.show': true,
    'widget.windows.mica': true,
    // Nova aba e página inicial: a do LibreWolf, vestida pelo userContent.css.
    'browser.startup.homepage': 'about:home',
    'browser.newtabpage.enabled': true,
    'browser.newtabpage.activity-stream.showSearch': true,
    'browser.newtabpage.activity-stream.feeds.topsites': L.marks,
    'browser.newtabpage.activity-stream.topSitesRows': pins.length > 8 ? 2 : 1,
    'browser.newtabpage.activity-stream.logowordmark.alwaysVisible': false,
    'browser.newtabpage.activity-stream.newtabWallpapers.enabled': false,
    // Privacidade (o resto já vem ligado no LibreWolf).
    'privacy.resistFingerprinting': P.fingerprint,
    // Ao fechar: o cache sempre vai embora; cookies, logins, histórico e formulários ficam se keepData.
    // O LibreWolf apaga tudo isso por padrão, então cada chave precisa ser dita aqui.
    'privacy.sanitize.sanitizeOnShutdown': true,
    'privacy.clearOnShutdown_v2.cookiesAndStorage': !P.keepData,
    'privacy.clearOnShutdown_v2.historyFormDataAndDownloads': !P.keepData,
    'privacy.clearOnShutdown_v2.browsingHistoryAndDownloads': !P.keepData,
    'privacy.clearOnShutdown_v2.formdata': !P.keepData,
    'privacy.clearOnShutdown_v2.siteSettings': false,
    'privacy.clearOnShutdown.cookies': !P.keepData,
    'privacy.clearOnShutdown.offlineApps': !P.keepData,
    'privacy.clearOnShutdown.sessions': !P.keepData,
    'privacy.clearOnShutdown.history': !P.keepData,
    'privacy.clearOnShutdown.formdata': !P.keepData,
    'privacy.clearOnShutdown.downloads': !P.keepData,
    'privacy.clearOnShutdown.siteSettings': false,
    'places.history.enabled': true,
    'privacy.clearOnShutdown_v2.cache': true,
    'privacy.globalprivacycontrol.enabled': true,
    // Avisos de cookies recusados sozinhos, quando o site tem regra conhecida.
    'cookiebanners.service.mode': 1,
    'cookiebanners.service.mode.privateBrowsing': 1,
    // Extensões postas pelo Vitral na pasta do perfil entram ligadas, sem pedir confirmação.
    // As de outros programas (pastas do Windows) continuam pedindo.
    'extensions.autoDisableScopes': 14,
    'extensions.startupScanScopes': 1, // olha a pasta do perfil ao abrir (é onde o Vitral põe as extensões)
    // As extensões do próprio Vitral (Escuro e Corretor) não têm assinatura da Mozilla: com alguma
    // delas ligada, o perfil aceita extensões sem assinatura (escolha do usuário). Com as duas
    // desligadas, a conferência volta.
    'xpinstall.signatures.required': !EXTENSIONS.some((e) => e.local && cleanExtensions(extensions)[e.key]),
    // DNS cifrado (Quad9): com volta ao DNS comum, ou sempre (modo 3).
    'network.trr.mode': P.strictDns ? 3 : 2,
    'network.trr.uri': DOH,
    'network.trr.custom_uri': DOH,
  };
  // Atalhos da nova aba vêm dos favoritos do navegador antigo do Vitral.
  if (once.includes('pins') && pins.length) p['browser.newtabpage.pinned'] = JSON.stringify(pins);
  // Barra de favoritos vazia ocupando espaço em toda página: começa só na nova aba.
  if (once.includes('bookmarksBar')) p['browser.toolbars.bookmarks.visibility'] = 'newtab';
  return p;
}

function userJs(opts) {
  const lines = Object.entries(userPrefs(opts)).map(([k, v]) => prefLine(k, v));
  return [
    '// Gerado pelo Vitral a cada abertura do navegador. Mudanças feitas aqui se perdem:',
    '// use "Personalizar o navegador" no Vitral. O que você mudar nas configurações do LibreWolf',
    '// e não estiver nesta lista fica do jeito que você deixou.',
    ...lines,
    '',
  ].join('\n');
}

// ---------- userChrome.css (janela) ----------
function userChrome({ theme, look } = {}) {
  const L = cleanLook(look);
  const pal = palette(theme);
  const { card, cardText, accent, accentText, frame, frameText, field } = pal;
  const soft = (c, a) => rgba(c, a);
  const glassFrame = rgba(frame, Math.max(0.72, Math.min(0.94, pal.alpha + 0.45)));
  const radius = L.tabs === 'pilula' ? '999px' : '9px 9px 0 0';
  return `/* Gerado pelo Vitral: cores do tema "${commentText(theme?.name || 'Vitral')}". */
:root {
  --vitral-card: ${hex(card)};
  --vitral-card-text: ${hex(cardText)};
  --vitral-accent: ${hex(accent)};
  --vitral-frame: ${hex(frame)};
  --vitral-frame-text: ${hex(frameText)};
  --vitral-field: ${hex(field)};

  --toolbox-bgcolor: ${glassFrame} !important;
  --toolbox-bgcolor-inactive: ${hex(mix(frame, card, 0.35))} !important;
  --toolbox-textcolor: var(--vitral-frame-text) !important;
  --toolbox-textcolor-inactive: ${soft(frameText, 0.75)} !important;
  --lwt-accent-color: var(--vitral-frame) !important;
  --lwt-text-color: var(--vitral-frame-text) !important;
  --toolbar-bgcolor: var(--vitral-card) !important;
  --toolbar-color: var(--vitral-card-text) !important;
  --toolbar-field-background-color: var(--vitral-field) !important;
  --toolbar-field-color: var(--vitral-card-text) !important;
  --toolbar-field-focus-background-color: var(--vitral-field) !important;
  --toolbar-field-focus-color: var(--vitral-card-text) !important;
  --toolbar-field-focus-border-color: var(--vitral-accent) !important;
  --toolbarbutton-icon-fill: var(--vitral-card-text) !important;
  --toolbarbutton-icon-fill-attention: var(--vitral-accent) !important;
  --tab-selected-bgcolor: var(--vitral-card) !important;
  --tab-selected-textcolor: var(--vitral-card-text) !important;
  --tab-loading-fill: var(--vitral-accent) !important;
  --tab-border-radius: ${L.tabs === 'pilula' ? '999px' : '9px'} !important;
  --focus-outline-color: var(--vitral-accent) !important;
  --arrowpanel-background: var(--vitral-card) !important;
  --arrowpanel-color: var(--vitral-card-text) !important;
  --arrowpanel-border-color: ${soft(cardText, 0.14)} !important;
  --panel-separator-color: ${soft(cardText, 0.14)} !important;
  --urlbarView-highlight-background: var(--vitral-accent) !important;
  --urlbarView-highlight-color: ${hex(accentText)} !important;
  --urlbarView-separator-color: ${soft(cardText, 0.12)} !important;
  --button-primary-bgcolor: var(--vitral-accent) !important;
  --button-primary-color: ${hex(accentText)} !important;
  --color-accent-primary: var(--vitral-accent) !important;
  --sidebar-background-color: var(--vitral-card) !important;
  --sidebar-text-color: var(--vitral-card-text) !important;
  --chrome-content-separator-color: transparent !important;
}
:root, #navigator-toolbox { font-family: ${fontFamily(theme)}; }

/* Faixa das abas: o vidro do Vitral. */
#navigator-toolbox {
  background-color: var(--toolbox-bgcolor) !important;
  color: var(--toolbox-textcolor) !important;
  border-bottom: 0 !important;
}
#navigator-toolbox:-moz-window-inactive { background-color: var(--toolbox-bgcolor-inactive) !important; }
#TabsToolbar, #titlebar { background: transparent !important; color: var(--toolbox-textcolor) !important; }
#nav-bar, #PersonalToolbar { background-color: var(--toolbar-bgcolor) !important; color: var(--toolbar-color) !important; border: 0 !important; box-shadow: none !important; }

/* Abas */
.tabbrowser-tab { color: ${soft(frameText, 0.78)} !important; }
.tabbrowser-tab:is([selected], [multiselected]) { color: var(--tab-selected-textcolor) !important; }
.tab-background { border-radius: ${radius} !important; border: 0 !important; outline: 0 !important; }
.tabbrowser-tab:hover > .tab-stack > .tab-background:not([selected], [multiselected]) { background-color: ${soft(frameText, 0.1)} !important; }
.tab-background:is([selected], [multiselected]) {
  background-color: var(--tab-selected-bgcolor) !important;
  background-image: none !important;
  box-shadow: inset 0 2px 0 var(--vitral-accent) !important;
}
${L.tabs === 'pilula' ? `.tab-background { margin-block: 5px !important; }
.tab-background:is([selected], [multiselected]) { box-shadow: 0 0 0 1px ${soft(accent, 0.55)}, 0 0 12px ${soft(accent, 0.35)} !important; }` : ''}
.tab-throbber[busy]::before { fill: var(--vitral-accent) !important; }
.tabbrowser-tab[usercontextid] .tab-context-line { border-radius: 2px; }

/* Barra de endereço */
#urlbar-background { border-radius: 10px !important; border: 1px solid ${soft(cardText, 0.1)} !important; box-shadow: none !important; }
#urlbar[focused] > #urlbar-background { border-color: var(--vitral-accent) !important; box-shadow: 0 0 0 1px var(--vitral-accent), 0 0 14px ${soft(accent, 0.3)} !important; }
#urlbar-searchmode-switcher, #identity-box > box, #identity-icon-box, #tracking-protection-icon-container { background-color: transparent !important; }
#urlbar-searchmode-switcher:hover, #identity-icon-box:hover { background-color: ${soft(cardText, 0.1)} !important; }
#urlbar ::selection, #searchbar ::selection { background-color: var(--vitral-accent) !important; color: ${hex(accentText)} !important; }

/* Menus e painéis */
menupopup, panel { --panel-background: var(--vitral-card) !important; --panel-color: var(--vitral-card-text) !important; --panel-border-radius: 12px !important; }
#PersonalToolbar toolbarbutton.bookmark-item { border-radius: 8px !important; }
`;
}

// ---------- userContent.css (nova aba) ----------
const NEWTAB = '@-moz-document url("about:newtab"), url("about:home"), url("about:privatebrowsing")';

function userContent({ theme, look, background = null } = {}) {
  const L = cleanLook(look);
  const { card, cardText, accent, accentText, frame, frameText, field } = palette(theme);
  // Fundo sem foto: entre o vidro e o cartão, com brilhos da cor de destaque.
  const base = background ? card : mix(frame, card, 0.55);
  const text = background ? [255, 255, 255] : readable(base, frameText, cardText, [255, 255, 255], [20, 20, 26]);
  const bgRule = background
    ? `body::before {
    content: ""; position: fixed; inset: ${L.blur ? `-${L.blur * 2}px` : '0'}; z-index: -2; pointer-events: none;
    background: url(${cssString(background)}) center / cover no-repeat;${L.blur ? `\n    filter: blur(${L.blur}px);` : ''}
  }
  body::after {
    content: ""; position: fixed; inset: 0; z-index: -1; pointer-events: none;
    background: rgba(0, 0, 0, ${(L.dim / 100).toFixed(2)});
  }`
    : `body::before {
    content: ""; position: fixed; inset: 0; z-index: -1; pointer-events: none;
    background: radial-gradient(1100px 620px at 50% -10%, ${rgba(accent, 0.34)}, transparent 70%),
      radial-gradient(900px 520px at 100% 110%, ${rgba(mix(accent, [94, 200, 242], 0.5), 0.16)}, transparent 70%);
  }`;
  const greeting = L.greeting.trim();
  return `/* Gerado pelo Vitral: nova aba com o tema "${commentText(theme?.name || 'Vitral')}". */
${NEWTAB} {
  :root {
    --newtab-background-color: ${hex(base)} !important;
    --newtab-background-color-secondary: ${hex(card)} !important;
    --newtab-text-primary-color: ${hex(text)} !important;
    --newtab-primary-action-background: ${hex(accent)} !important;
    --newtab-element-hover-color: ${rgba(cardText, 0.1)} !important;
    --newtab-textbox-background-color: ${hex(field)} !important;
    --newtab-textbox-focus-color: ${hex(accent)} !important;
    --newtab-search-icon-color: ${rgba(cardText, 0.7)} !important;
    --newtab-button-background: ${hex(card)} !important;
    --newtab-button-text: ${hex(cardText)} !important;
    --in-content-page-background: ${hex(base)} !important;
    --color-accent-primary: ${hex(accent)} !important;
    --button-background-color-primary: ${hex(accent)} !important;
    --button-text-color-primary: ${hex(accentText)} !important;
  }
  html { background-color: ${hex(base)} !important; }
  body, .outer-wrapper, main, .non-collapsible-section, .body-wrapper {
    background: transparent !important;
  }
  body {
    color: ${hex(text)} !important;
    font-family: ${fontFamily(theme)} !important;
  }
  ${bgRule}

  /* No lugar do logo do LibreWolf, a frase do Vitral. */
  .logo-and-wordmark, .logo-and-wordmark-wrapper, .wordmark, .logo { display: none !important; }
  .search-wrapper { padding-top: 0 !important; }
  ${greeting ? `.search-wrapper::before {
    content: ${cssString(greeting)};
    display: block; text-align: center; margin: 0 auto 26px;
    font-size: 40px; font-weight: 300; letter-spacing: .3px; line-height: 1.15;
    color: ${hex(text)};${background ? '\n    text-shadow: 0 2px 18px rgba(0, 0, 0, .45);' : ''}
  }` : ''}

  /* Caixa de busca como vidro. */
  .search-handoff-button, #newtab-search-text, .search-inner-wrapper input, .search-inner-wrapper .search-handoff-button {
    background-color: ${rgba(card, background ? 0.72 : 0.9)} !important;
    color: ${hex(cardText)} !important;
    border: 1px solid ${rgba(cardText, 0.14)} !important;
    border-radius: 14px !important;
    box-shadow: 0 10px 34px rgba(0, 0, 0, .25) !important;
    backdrop-filter: blur(14px);
  }
  .search-handoff-button:hover, .search-handoff-button.focused, #newtab-search-text:focus, .search-inner-wrapper input:focus {
    border-color: ${hex(accent)} !important;
    box-shadow: 0 0 0 1px ${hex(accent)}, 0 10px 34px rgba(0, 0, 0, .25) !important;
  }
  .search-handoff-button .fake-textbox, .search-handoff-button .fake-caret { color: ${rgba(cardText, 0.7)} !important; }

  /* Atalhos (favoritos do Vitral) como cartões. */
  .top-site-outer .tile {
    background-color: ${rgba(card, background ? 0.72 : 0.9)} !important;
    border-radius: 14px !important;
    box-shadow: 0 6px 22px rgba(0, 0, 0, .22) !important;
    backdrop-filter: blur(12px);
  }
  .top-site-outer:is(:hover, :focus-within) .tile { outline: 1px solid ${hex(accent)} !important; }
  .top-site-outer .title, .top-site-outer .title span { color: ${hex(text)} !important; }${background ? `
  .top-site-outer .title { text-shadow: 0 1px 6px rgba(0, 0, 0, .6); }` : ''}

  /* Botão de personalizar do LibreWolf some: quem personaliza é o Vitral. */
  .personalize-button, .customize-menu-button, button.personalize-button { opacity: .35 !important; }
  .personalize-button:hover { opacity: 1 !important; }

  ::selection { background: ${hex(accent)}; color: ${hex(accentText)}; }
}
`;
}

module.exports = { EXTENSIONS, amoUrl, cleanExtensions, ONCE, userJs, userChrome, userContent, palette, cleanLook, cleanPrivacy, cleanMarks, isWebUrl, LOOK, PRIVACY };
