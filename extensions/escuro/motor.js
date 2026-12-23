// Motor de cores do Escuro do Vitral: lê as regras de CSS do site e escreve outras, com as mesmas
// seletoras, trocando só as cores. Fundos claros viram escuros, textos escuros viram claros, e a cor
// (o tom) de cada coisa é mantida: um botão azul continua azul. Imagens e vídeos não são tocados.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EscuroMotor = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const NOMES = {
    black: '000000', white: 'ffffff', red: 'ff0000', green: '008000', blue: '0000ff', yellow: 'ffff00', gray: '808080', grey: '808080',
    silver: 'c0c0c0', maroon: '800000', purple: '800080', fuchsia: 'ff00ff', lime: '00ff00', olive: '808000', navy: '000080', teal: '008080',
    aqua: '00ffff', orange: 'ffa500', whitesmoke: 'f5f5f5', gainsboro: 'dcdcdc', lightgray: 'd3d3d3', lightgrey: 'd3d3d3', darkgray: 'a9a9a9',
    darkgrey: 'a9a9a9', dimgray: '696969', dimgrey: '696969', snow: 'fffafa', ivory: 'fffff0', ghostwhite: 'f8f8ff', aliceblue: 'f0f8ff',
    azure: 'f0ffff', honeydew: 'f0fff0', mintcream: 'f5fffa', seashell: 'fff5ee', linen: 'faf0e6', oldlace: 'fdf5e6', floralwhite: 'fffaf0',
    beige: 'f5f5dc', lavender: 'e6e6fa', lavenderblush: 'fff0f5', mistyrose: 'ffe4e1', cornsilk: 'fff8dc', lemonchiffon: 'fffacd',
    lightyellow: 'ffffe0', lightcyan: 'e0ffff', lightblue: 'add8e6', lightgreen: '90ee90', lightpink: 'ffb6c1', pink: 'ffc0cb', antiquewhite: 'faebd7',
    papayawhip: 'ffefd5', blanchedalmond: 'ffebcd', bisque: 'ffe4c4', wheat: 'f5deb3', darkblue: '00008b', darkred: '8b0000', darkgreen: '006400',
    steelblue: '4682b4', royalblue: '4169e1', dodgerblue: '1e90ff', slategray: '708090', slategrey: '708090', lightslategray: '778899',
    darkslategray: '2f4f4f', darkslategrey: '2f4f4f', crimson: 'dc143c', tomato: 'ff6347', gold: 'ffd700', indigo: '4b0082', violet: 'ee82ee',
    brown: 'a52a2a', chocolate: 'd2691e', coral: 'ff7f50', salmon: 'fa8072', khaki: 'f0e68c', skyblue: '87ceeb', lightsteelblue: 'b0c4de',
  };
  const NOME_RE = Object.keys(NOMES).sort((a, b) => b.length - a.length).join('|');
  const COR_RE = new RegExp(`#[0-9a-fA-F]{3,8}\\b|(?<![-\\w])(?:rgba?|hsla?|hwb|oklch|oklab|lch|lab|color)\\([^()]*\\)|(?<![-\\w.])(?:${NOME_RE}|transparent)(?![-\\w])`, 'gi');
  // Endereços e textos entre aspas não têm cor: "url(#fade)" aponta para um desenho, não é o cinza #fade.
  const INTACTO_RE = /url\((?:"[^"]*"|'[^']*'|[^)"']*)\)|"[^"]*"|'[^']*'/gi;
  const VALOR_RE = new RegExp(`${INTACTO_RE.source}|${COR_RE.source}`, 'gi');

  // ---------- conversões ----------
  function parse(s) {
    s = s.trim().toLowerCase();
    if (s === 'transparent') return [0, 0, 0, 0];
    if (NOMES[s]) s = `#${NOMES[s]}`;
    if (s[0] === '#') {
      let h = s.slice(1);
      if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
      if (h.length !== 6 && h.length !== 8) return null;
      const n = (i) => parseInt(h.slice(i, i + 2), 16);
      return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
    }
    if (/^(?:hwb|oklch|oklab|lch|lab|color)\(/.test(s)) return parseModerna(s);
    const m = s.match(/^(rgba?|hsla?)\((.*)\)$/);
    if (!m) return null;
    const parts = m[2].replace(/\s*\/\s*/, ' / ').split(/\s*,\s*|\s+/).filter((p) => p && p !== '/');
    if (parts.length < 3 || parts.some((p) => /[a-z(]/.test(p.replace(/(deg|%)$/, '')))) return null;
    const num = (p, max) => (p.endsWith('%') ? (parseFloat(p) / 100) * max : parseFloat(p));
    const a = parts[3] !== undefined ? num(parts[3], 1) : 1;
    if (m[1].startsWith('rgb')) return [num(parts[0], 255), num(parts[1], 255), num(parts[2], 255), a];
    const [r, g, b] = hslToRgb(parseFloat(parts[0]) / 360, num(parts[1], 1), num(parts[2], 1));
    return [r, g, b, a];
  }
  // hwb(), lab(), lch(), oklab(), oklch() e color(srgb …), que os sites novos usam (Tailwind 4, shadcn).
  function parseModerna(s) {
    const m = s.match(/^([a-z]+)\((.*)\)$/);
    if (!m) return null;
    const [corpo, alfa] = m[2].split('/');
    const partes = corpo.trim().split(/[\s,]+/);
    const espaco = m[1] === 'color' ? partes.shift() : m[1];
    if (partes.length < 3) return null;
    // cheio: quanto vale 100% naquela posição.
    const num = (p, cheio = 1) => (p === 'none' ? 0 : p.endsWith('%') ? (parseFloat(p) / 100) * cheio : parseFloat(p));
    const graus = (p) => { const n = num(p, 360); return /turn$/.test(p) ? n * 360 : /grad$/.test(p) ? n * 0.9 : /rad$/.test(p) ? (n * 180) / Math.PI : n; };
    const a = alfa === undefined ? 1 : clamp(num(alfa.trim()));
    const polar = (c, h) => [c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];
    let rgb;
    if (espaco === 'hwb') {
      let w = num(partes[1]);
      let k = num(partes[2]);
      if (w + k > 1) { const t = w + k; w /= t; k /= t; }
      rgb = hslToRgb(graus(partes[0]) / 360, 1, 0.5).map((c) => c * (1 - w - k) + w * 255);
    } else if (espaco === 'oklab' || espaco === 'oklch') {
      const [x, y] = espaco === 'oklab' ? [num(partes[1], 0.4), num(partes[2], 0.4)] : polar(num(partes[1], 0.4), graus(partes[2]));
      rgb = oklabToRgb(num(partes[0]), x, y);
    } else if (espaco === 'lab' || espaco === 'lch') {
      const [x, y] = espaco === 'lab' ? [num(partes[1], 125), num(partes[2], 125)] : polar(num(partes[1], 150), graus(partes[2]));
      rgb = labToRgb(num(partes[0], 100), x, y);
    } else if (espaco === 'srgb' || espaco === 'display-p3') rgb = partes.slice(0, 3).map((p) => num(p) * 255);
    else return null;
    rgb = rgb.map((c) => clamp(c, 0, 255));
    return rgb.some((c) => !Number.isFinite(c)) || !Number.isFinite(a) ? null : [...rgb, a];
  }
  const gama = (c) => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
  function oklabToRgb(L, a, b) {
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(gama);
  }
  function labToRgb(L, a, b) {
    const fy = (L + 16) / 116;
    const volta = (t) => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27));
    const x = 0.3457 / 0.3585 * volta(fy + a / 500);
    const y = L > 8 ? fy ** 3 : L / (24389 / 27);
    const z = (1 - 0.3457 - 0.3585) / 0.3585 * volta(fy - b / 200);
    // XYZ em D50 direto para o sRGB linear.
    return [3.1341359 * x - 1.6173863 * y - 0.4906619 * z, -0.9787955 * x + 1.9162544 * y + 0.0334427 * z, 0.0719554 * x - 0.2289768 * y + 1.4053860 * z].map(gama);
  }
  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h;
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    return [h / 6, s, l];
  }
  function hslToRgb(h, s, l) {
    h = ((h % 1) + 1) % 1;
    if (s === 0) return [l * 255, l * 255, l * 255];
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const f = (t) => {
      t = ((t % 1) + 1) % 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
  }
  const fmt = ([r, g, b, a]) => {
    const c = (v) => Math.round(Math.max(0, Math.min(255, v)));
    return a >= 1 ? `rgb(${c(r)}, ${c(g)}, ${c(b)})` : `rgba(${c(r)}, ${c(g)}, ${c(b)}, ${Math.round(a * 1000) / 1000})`;
  };
  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

  // ---------- as trocas ----------
  // papel: fundo, texto, borda, sombra. Devolve [r, g, b, a].
  function trocar(cor, papel) {
    const [r, g, b, a] = cor;
    if (a === 0) return cor;
    let [h, s, l] = rgbToHsl(r, g, b);
    let l2 = l;
    let s2 = s;
    if (papel === 'fundo') {
      if (l > 0.3) {
        const t = (l - 0.3) / 0.7; // 0 = já escuro, 1 = branco
        l2 = 0.3 - t * 0.2; // branco vira ~10%
        // Cor forte de tamanho médio (botão, etiqueta): continua viva, só um pouco mais escura.
        if (s > 0.35 && l < 0.78) l2 = Math.max(l2, Math.min(l * 0.82, 0.48));
        if (l > 0.85) s2 = s * 0.55;
      }
    } else if (papel === 'texto') {
      if (l < 0.6) {
        l2 = s > 0.35 && l >= 0.22 ? Math.min(0.82, l + 0.3) : 0.92 - l * 0.55; // preto vira 92%
      }
    } else if (papel === 'borda') {
      l2 = l > 0.5 ? 0.17 + (1 - l) * 0.45 : 0.42 + (0.5 - l) * 0.45;
      s2 = s * 0.8;
    } else if (papel === 'sombra') {
      l2 = l * 0.12;
    }
    if (l2 === l && s2 === s) return cor;
    const [r2, g2, b2] = hslToRgb(h, clamp(s2), clamp(l2));
    return [r2, g2, b2, a];
  }

  const TRIO_HSL = /^(-?\d+(?:\.\d+)?)(?:deg)?(\s*,\s*|\s+)(\d+(?:\.\d+)?)%\2(\d+(?:\.\d+)?)%$/;
  const cache = new Map();
  // Troca todas as cores de um valor de CSS (um gradiente pode ter várias).
  function valor(v, papel) {
    if (!v || v.length > 4000) return v;
    const k = `${papel}|${v}`;
    if (cache.has(k)) return cache.get(k);
    let out;
    // Trio de números usado como rgb(var(--x)): "255, 255, 255" ou "255 255 255".
    const trio = v.trim().match(/^(\d{1,3})(\s*,\s*|\s+)(\d{1,3})\2(\d{1,3})$/);
    // O mesmo para hsl(var(--x)): "0 0% 100%" ou "222.2, 84%, 4.9%".
    const trioHsl = v.trim().match(TRIO_HSL);
    if (trioHsl) {
      const c = trocar([...hslToRgb(+trioHsl[1] / 360, trioHsl[3] / 100, trioHsl[4] / 100), 1], papel);
      const [h, s, l] = rgbToHsl(c[0], c[1], c[2]);
      const n = (x) => String(Math.round(x * 10) / 10);
      out = [n(h * 360), `${n(s * 100)}%`, `${n(l * 100)}%`].join(trioHsl[2].includes(',') ? ', ' : ' ');
    } else if (trio) {
      const c = trocar([+trio[1], +trio[3], +trio[4], 1], papel);
      out = [c[0], c[1], c[2]].map((n) => Math.round(n)).join(trio[2].includes(',') ? ', ' : ' ');
    } else {
      out = v.replace(VALOR_RE, (m) => {
        const c = /^(?:url\(|["'])/i.test(m) ? null : parse(m);
        if (!c) return m;
        const t = trocar(c, papel);
        return t === c ? m : fmt(t);
      });
    }
    if (cache.size > 20000) cache.clear();
    cache.set(k, out);
    return out;
  }

  const PAPEIS = {
    'background-color': 'fundo', 'background-image': 'fundo',
    color: 'texto', 'caret-color': 'texto', '-webkit-text-fill-color': 'texto', 'text-decoration-color': 'texto', fill: 'texto', stroke: 'texto',
    'border-top-color': 'borda', 'border-right-color': 'borda', 'border-bottom-color': 'borda', 'border-left-color': 'borda',
    'border-block-start-color': 'borda', 'border-block-end-color': 'borda', 'border-inline-start-color': 'borda', 'border-inline-end-color': 'borda',
    'outline-color': 'borda', 'column-rule-color': 'borda',
    'box-shadow': 'sombra', 'text-shadow': 'sombra',
  };
  // Variáveis (--x): o mesmo valor pode ser fundo num lugar e texto noutro. Para cada variável de cor
  // nascem quatro versões (--vx-fundo--x, --vx-texto--x, --vx-borda--x, --vx-sombra--x) e cada
  // propriedade passa a usar a versão do seu papel, com a original de reserva:
  //   color: var(--x)  →  color: var(--vx-texto--x, var(--x))
  const PAPEIS_VAR = ['fundo', 'texto', 'borda', 'sombra'];
  const temCor = (v) => { COR_RE.lastIndex = 0; const ok = COR_RE.test(v.replace(INTACTO_RE, '')); COR_RE.lastIndex = 0; return ok; };
  const ehTrio = (v) => /^\s*\d{1,3}(?:\s*,\s*|\s+)\d{1,3}(?:\s*,\s*|\s+)\d{1,3}\s*$/.test(v) || TRIO_HSL.test(v.trim());

  // Troca cada var(--x, reserva) por var(--vx-papel--x, var(--x, reserva trocada)), respeitando parênteses.
  function trocarVars(v, papel) {
    let out = '';
    let i = 0;
    while (i < v.length) {
      const k = v.indexOf('var(', i);
      if (k < 0) { out += v.slice(i); break; }
      out += v.slice(i, k);
      // Acha o ")" que fecha este var(.
      let depth = 0;
      let j = k + 3;
      for (; j < v.length; j++) {
        if (v[j] === '(') depth++;
        else if (v[j] === ')') { depth--; if (depth === 0) break; }
      }
      const inner = v.slice(k + 4, j);
      const virg = inner.indexOf(',');
      const nome = (virg < 0 ? inner : inner.slice(0, virg)).trim();
      if (!nome.startsWith('--') || nome.startsWith('--vx-')) { out += v.slice(k, j + 1); i = j + 1; continue; }
      const reserva = virg < 0 ? '' : `,${trocarVars(valor(inner.slice(virg + 1), papel), papel)}`;
      out += `var(--vx-${papel}${nome}, var(${nome}${reserva}))`;
      i = j + 1;
    }
    return out;
  }
  function variantes(nome, v, imp) {
    if (nome.startsWith('--vx-') || !(temCor(v) || ehTrio(v) || /var\(/.test(v))) return '';
    let out = '';
    for (const papel of PAPEIS_VAR) out += `--vx-${papel}${nome}:${trocarVars(valor(v, papel), papel)}${imp};`;
    return out;
  }

  // Declarações trocadas de um bloco de estilo (regra de CSS ou style="..." de um elemento).
  function declaracoes(style, opcoes = {}) {
    let out = '';
    const vars = opcoes.variaveis !== false;
    let vazias = 0;
    let depois = '';
    for (let i = 0; i < style.length; i++) {
      const p = style[i];
      const v = style.getPropertyValue(p);
      if (!v) { if (PAPEIS[p]) vazias++; continue; }
      const imp = style.getPropertyPriority(p) || opcoes.forcar ? ' !important' : '';
      if (p.startsWith('--vx-atalho-')) {
        // Atalho guardado como variável (ver guardarAtalhos): volta a ser o atalho, trocado, e as
        // partes que vinham depois dele são repetidas para não se perderem.
        const prop = p.slice(12);
        const papel = PAPEIS_ATALHO[prop];
        if (vars && papel) {
          out += `${prop}:${trocarVars(valor(v.trim(), papel), papel)}${imp};`;
          for (let k = 0; k < style.length; k++) {
            const q = style[k];
            if (q.startsWith(`${prop}-`) && !PAPEIS[q] && style.getPropertyValue(q)) depois += `${q}:${style.getPropertyValue(q)};`;
          }
        }
        continue;
      }
      if (p.startsWith('--')) {
        if (vars) out += variantes(p, v, imp);
        continue;
      }
      const papel = PAPEIS[p];
      if (!papel) continue;
      if (papel === 'fundo' && p === 'background-image' && (!/gradient/.test(v) || /url\(/.test(v))) continue;
      // "initial" (também o de all: initial) é preto: sem a troca, a letra sumiria no fundo escuro.
      let nv = v === 'initial' && (p === 'color' || p === 'fill') ? valor('black', papel) : valor(v, papel);
      if (/var\(/.test(nv)) {
        if (!vars) continue; // o tema do site cuida das variáveis
        nv = trocarVars(nv, papel);
      }
      if (nv !== v) out += `${p}:${nv}${imp};`;
    }
    // Atalho com variável (background: var(--x)): o navegador deixa as partes vazias até a página
    // desenhar, então a troca vai no próprio atalho, com a variável do papel certo.
    if (vars && vazias) {
      let achou = false;
      for (const [p, papel] of ATALHOS) {
        const v = style.getPropertyValue(p);
        if (!v || !/var\(/.test(v)) continue;
        achou = true;
        const nv = trocarVars(valor(v, papel), papel);
        if (nv !== v) out += `${p}:${nv}${style.getPropertyPriority(p) || opcoes.forcar ? ' !important' : ''};`;
      }
      // Atalho com variável seguido de uma parte (background: var(--x); background-repeat: ...):
      // aí nem o atalho sobra. Avisa quem chamou para reler o texto da folha (guardarAtalhos).
      if (!achou) opcoes.perdidos = true;
    }
    return out + depois;
  }
  const PAPEIS_ATALHO = {};
  // Antes de o navegador ler o texto de uma folha: atalhos com var() viram variáveis (--vx-atalho-*),
  // que ele guarda como estão escritas. url() relativos viram endereços completos.
  function guardarAtalhos(texto, base) {
    let t = texto.replace(/(^|[;{\s])(background|border(?:-top|-right|-bottom|-left|-color)?|outline|text-decoration|column-rule)\s*:(?=[^;{}]*var\()/g, '$1--vx-atalho-$2:');
    if (base) {
      t = t.replace(/url\(\s*(['"]?)(?!data:|[a-z][\w+.-]*:|\/\/|#)([^'")]+)\1\s*\)/gi, (m, q, u) => {
        try { return `url("${new URL(u, base).href}")`; } catch { return m; }
      });
    }
    return t;
  }
  const ATALHOS = [['background', 'fundo'], ['border', 'borda'], ['border-top', 'borda'], ['border-right', 'borda'],
    ['border-bottom', 'borda'], ['border-left', 'borda'], ['border-color', 'borda'], ['outline', 'borda'],
    ['text-decoration', 'texto'], ['column-rule', 'borda']];
  for (const [p, papel] of ATALHOS) PAPEIS_ATALHO[p] = papel;

  // Regras trocadas de uma lista de regras (@media, @supports e @layer viram blocos iguais).
  function regras(lista, opcoes = {}, prof = 0) {
    let out = '';
    if (!lista || prof > 8) return out;
    for (let i = 0; i < lista.length; i++) {
      const r = lista[i];
      try {
        const tipo = r.constructor?.name || '';
        if (r.selectorText !== undefined && r.style) {
          const d = declaracoes(r.style, opcoes);
          const dentro = r.cssRules && r.cssRules.length ? regras(r.cssRules, opcoes, prof + 1) : '';
          if (d || dentro) out += `${r.selectorText}{${d}${dentro}}`;
        } else if (prof > 0 && r.style && r.cssRules === undefined && r.keyText === undefined && r.type !== 5) {
          out += declaracoes(r.style, opcoes); // declarações soltas depois de uma regra aninhada
        } else if (/Keyframes/.test(tipo)) {
          // Uma animação de cor vence as regras comuns: a animação inteira é repetida com as cores trocadas.
          const op = { ...opcoes, forcar: false }; // !important não vale dentro de @keyframes
          let mudou = false;
          let quadros = '';
          for (let k = 0; k < r.cssRules.length; k++) {
            const q = r.cssRules[k];
            const d = declaracoes(q.style, op);
            if (d) mudou = true;
            quadros += `${q.keyText}{${q.style.cssText}${d}}`;
          }
          if (op.perdidos) opcoes.perdidos = true;
          if (mudou) out += `@keyframes ${r.name}{${quadros}}`;
        } else if (/StartingStyle|Scope/.test(tipo)) {
          const inner = regras(r.cssRules, opcoes, prof + 1);
          const cabeca = /Scope/.test(tipo) ? `@scope${r.start ? ` (${r.start})` : ''}${r.end ? ` to (${r.end})` : ''}` : '@starting-style';
          if (inner) out += `${cabeca}{${inner}}`;
        } else if (r.media && r.cssRules && !r.styleSheet) {
          const inner = regras(r.cssRules, opcoes, prof + 1);
          if (inner) out += `@media ${r.media.mediaText}{${inner}}`;
        } else if (r.conditionText !== undefined && r.cssRules) {
          const inner = regras(r.cssRules, opcoes, prof + 1);
          const kw = /Container/.test(tipo) ? 'container' : 'supports';
          if (inner) out += `@${kw} ${r.conditionText}{${inner}}`;
        } else if (r.styleSheet) {
          let inner = '';
          try { inner = regras(r.styleSheet.cssRules, opcoes, prof + 1); } catch { inner = ''; }
          if (inner) out += r.media && r.media.mediaText ? `@media ${r.media.mediaText}{${inner}}` : inner;
        } else if (r.cssRules) {
          out += regras(r.cssRules, opcoes, prof + 1); // @layer: fora de camada, a troca vence
        }
      } catch { /* regra estranha: pula */ }
    }
    return out;
  }

  return { parse, fmt, trocar, valor, declaracoes, regras, trocarVars, guardarAtalhos, rgbToHsl, PAPEIS };
});
