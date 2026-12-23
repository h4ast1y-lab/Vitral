// Cores dos temas no processo principal ('#rrggbb' -> [r, g, b] e contas de contraste). As páginas
// usam ui/shared/color.mjs, com as mesmas regras. themePalette() é a paleta de "janela" que sai de
// um tema: a mesma no LibreWolf, no tema exportado para Brave/Helium e na janela do navegador.

// '#rrggbb' ou '#rgb' -> [r, g, b]; fallback quando não é uma cor.
function rgb(hex, fallback = [0, 0, 0]) {
  let h = String(hex ?? '').trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(h)) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(h)) return fallback;
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const hex = (c) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
const rgba = (c, a) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${Number(a.toFixed(2))})`;
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

// Luminância relativa (WCAG) e contraste entre duas cores.
const lum = (c) => {
  const [r, g, b] = c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
// A opção com mais contraste sobre o fundo.
const readable = (bg, ...opts) => opts.reduce((best, c) => (contrast(bg, c) > contrast(bg, best) ? c : best));

// Cor clara (pede o acrílico claro do Windows e texto escuro por cima).
const isLight = (hex) => { const [r, g, b] = rgb(hex); return 0.299 * r + 0.587 * g + 0.114 * b > 128; };

// Opacidade do vidro do tema (0 a 255; 0 vale: vidro sem cor nenhuma).
const glassAlpha = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.max(0, Math.min(255, Number(v))) : 70);

const DARK_TEXT = [20, 20, 26];
const WHITE = [255, 255, 255];

function themePalette(theme) {
  const c = theme?.colors || {};
  const card = rgb(c.card, [28, 28, 34]);
  const cardText = readable(card, rgb(c.cardText, WHITE), WHITE, DARK_TEXT);
  const accent = rgb(c.accent, [139, 124, 246]);
  const glass = rgb(c.glass, [40, 40, 50]);
  const alpha = glassAlpha(c.glassAlpha) / 255;
  // O vidro do Vitral fica sobre o papel de parede; numa janela ele vira uma cor sobre o fundo dos cartões.
  const frame = mix(card, glass, alpha);
  const frameText = readable(frame, rgb(c.text, [240, 240, 245]), cardText, WHITE, DARK_TEXT);
  const dark = lum(card) < 0.2;
  const field = mix(card, dark ? [0, 0, 0] : WHITE, dark ? 0.28 : 0.6);
  const accentText = readable(accent, WHITE, DARK_TEXT);
  return { card, cardText, accent, accentText, frame, frameText, field, dark, glass, alpha };
}

module.exports = { rgb, hex, rgba, mix, lum, contrast, readable, isLight, glassAlpha, themePalette };
