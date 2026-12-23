// Onde o bloco de tarefas do dia abre: o maior retângulo da tela sem nenhum widget, caixa ou o
// calendário por cima (só o papel de parede e o painel de vidro). Tudo em pixels da tela de
// referência (1920x1080). O bloco fica no meio desse espaço, com no máximo `max` de tamanho.

// obstacles: [{ x, y, width, height }]. bounds: a área onde procurar. margin: folga em volta deles.
export function largestFree(obstacles, bounds, margin = 0) {
  const obs = obstacles
    .filter((o) => o && o.width > 0 && o.height > 0)
    .map((o) => ({ x1: o.x - margin, y1: o.y - margin, x2: o.x + o.width + margin, y2: o.y + o.height + margin }));
  const bx1 = bounds.x;
  const by1 = bounds.y;
  const bx2 = bounds.x + bounds.width;
  const by2 = bounds.y + bounds.height;
  const inside = (v, lo, hi) => v >= lo && v <= hi;
  const uniq = (a) => [...new Set(a)].sort((m, n) => m - n);
  const xs1 = uniq([bx1, ...obs.map((o) => o.x2)].filter((v) => inside(v, bx1, bx2)));
  const xs2 = uniq([bx2, ...obs.map((o) => o.x1)].filter((v) => inside(v, bx1, bx2)));
  const ys1 = uniq([by1, ...obs.map((o) => o.y2)].filter((v) => inside(v, by1, by2)));
  const ys2 = uniq([by2, ...obs.map((o) => o.y1)].filter((v) => inside(v, by1, by2)));
  const hits = (x1, y1, x2, y2) => obs.some((o) => o.x1 < x2 && o.x2 > x1 && o.y1 < y2 && o.y2 > y1);
  const cx = (bx1 + bx2) / 2;
  const cy = (by1 + by2) / 2;
  let best = null;
  for (const x1 of xs1) {
    for (const x2 of xs2) {
      if (x2 <= x1) continue;
      for (const y1 of ys1) {
        for (const y2 of ys2) {
          if (y2 <= y1) continue;
          const area = (x2 - x1) * (y2 - y1);
          if (best && area < best.area) continue;
          if (hits(x1, y1, x2, y2)) continue;
          // Empate: o mais perto do meio da tela.
          const dist = Math.hypot((x1 + x2) / 2 - cx, (y1 + y2) / 2 - cy);
          if (!best || area > best.area || dist < best.dist) best = { x: x1, y: y1, width: x2 - x1, height: y2 - y1, area, dist };
        }
      }
    }
  }
  return best && { x: best.x, y: best.y, width: best.width, height: best.height };
}

// O retângulo do bloco: no meio do espaço livre, no máximo `max`, e pelo menos `min` (se o espaço
// livre for pequeno demais, usa o meio da tela por cima de tudo).
export function blockRect(obstacles, { bounds, margin = 28, max = { width: 820, height: 640 }, min = { width: 520, height: 420 } }) {
  const free = largestFree(obstacles, bounds, margin);
  const center = (area, w, h) => ({ x: Math.round(area.x + (area.width - w) / 2), y: Math.round(area.y + (area.height - h) / 2), width: Math.round(w), height: Math.round(h) });
  if (!free || free.width < min.width || free.height < min.height) {
    return { ...center(bounds, Math.min(max.width, bounds.width), Math.min(max.height, bounds.height)), covers: true };
  }
  return { ...center(free, Math.min(max.width, free.width), Math.min(max.height, free.height)), covers: false };
}
