// Cores e letras dos temas nas páginas do Vitral (editor e área de trabalho). O processo principal
// usa src/color.js, com as mesmas regras.

// '#rrggbb' ou '#rgb' -> [r, g, b] (o que não é cor vira branco).
export function rgb(hex) {
  let h = String(hex ?? '').trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(h)) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(h)) return [255, 255, 255];
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const rgba = (hex, alpha) => `rgba(${rgb(hex).join(', ')}, ${Math.round(alpha * 1000) / 1000})`;

export function isLight(hex) {
  const [r, g, b] = rgb(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b > 128;
}

// Luminância relativa (WCAG), a mesma conta de src/color.js.
const lum = (hex) => {
  const [r, g, b] = rgb(hex).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

// Texto legível sobre uma cor (o destaque do tema, por exemplo): branco ou quase preto, o que tiver
// mais contraste (a mesma escolha do navegador, em src/color.js).
export const textOn = (hex) => (contrast(hex, '#14141a') > contrast(hex, '#ffffff') ? '#1e1e2a' : '#ffffff');

// Nome de fonte do tema pronto para o CSS: aspas e símbolos que quebrariam a regra saem.
export const cssFont = (name, fallback) => `'${String(name || fallback).replace(/['"\;{}<>]/g, '').trim() || fallback}'`;
