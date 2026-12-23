// Acertos nos pixels BGRA que o Windows devolve para ícones e miniaturas (sem nada nativo:
// testável no Node). Uma imagem é { width, height, bgra } com 4 bytes por pixel, de cima para baixo.

// O Windows devolve o alfa às vezes pré-multiplicado, às vezes não, e às vezes nenhum (tudo 0).
// Deixa sempre pré-multiplicado, que é o que nativeImage.createFromBitmap espera, e diz se havia alfa.
function premultiply(bgra) {
  let straight = false;
  let alpha = false;
  for (let i = 0; i < bgra.length; i += 4) {
    const a = bgra[i + 3];
    if (a) alpha = true;
    if (bgra[i] > a || bgra[i + 1] > a || bgra[i + 2] > a) straight = true;
    if (straight && alpha) break;
  }
  if (!alpha) {
    for (let i = 3; i < bgra.length; i += 4) bgra[i] = 255;
  } else if (straight) {
    for (let i = 0; i < bgra.length; i += 4) {
      const a = bgra[i + 3];
      if (a === 255) continue;
      bgra[i] = Math.round((bgra[i] * a) / 255);
      bgra[i + 1] = Math.round((bgra[i + 1] * a) / 255);
      bgra[i + 2] = Math.round((bgra[i + 2] * a) / 255);
    }
  }
  return alpha;
}

// Miniatura que perdeu a transparência: sem alfa e com os quatro cantos pretos (a prévia de uma
// pasta, um PNG transparente). Uma foto quase nunca tem os quatro cantos em preto puro.
function lostAlpha({ width: w, height: h, bgra }, alpha) {
  if (alpha) return false;
  return [0, w - 1, (h - 1) * w, h * w - 1].every((p) => !bgra[p * 4] && !bgra[p * 4 + 1] && !bgra[p * 4 + 2]);
}

// O Windows põe um ícone pequeno (32 ou 48 px, como o de muitos jogos) no meio do tamanho pedido,
// numa moldura quase transparente: na caixa ele ficaria minúsculo. Se a parte visível (alfa acima
// da metade) cabe em metade da imagem, recorta um quadrado em volta dela, sem a moldura.
function trimSmall(img) {
  const { width: w, height: h, bgra } = img;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (bgra[(y * w + x) * 4 + 3] <= 128) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return img;
  const content = Math.max(x1 - x0 + 1, y1 - y0 + 1);
  const short = Math.min(w, h);
  if (content > short / 2) return img;
  const side = Math.min(short, content + 2 * Math.ceil(content / 16));
  const clamp = (v, max) => Math.max(0, Math.min(max, v));
  const left = clamp(Math.round((x0 + x1 + 1 - side) / 2), w - side);
  const top = clamp(Math.round((y0 + y1 + 1 - side) / 2), h - side);
  const out = Buffer.alloc(side * side * 4);
  for (let y = 0; y < side; y++) {
    const from = ((top + y) * w + left) * 4;
    bgra.copy(out, y * side * 4, from, from + side * 4);
  }
  return { width: side, height: side, bgra: out };
}

module.exports = { premultiply, lostAlpha, trimSmall };
