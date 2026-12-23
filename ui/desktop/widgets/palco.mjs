// Palco: janela transparente do tamanho da área útil da tela, presa à área de trabalho, que deixa os
// cliques passarem. Aqui ficam o painel de vidro e o cartão do calendário de verdade (o conteúdo do
// calendário é desenhado aqui; o acrílico e o clique ficam na janela "Calendario", logo abaixo).
// Quando a agenda abre (agenda.mjs), esta mesma janela vem para a frente e são estes mesmos
// elementos que crescem; ao fechar, eles voltam e a janela volta para o lugar dela.
import { rgba } from '../../shared/color.mjs';
import { renderMini } from './calendario.mjs';

const DWM_RADIUS = 8; // cantos que o Windows põe nas janelas com acrílico ('round'), em pixels de tela

// Retângulos em pixels da tela de referência: { x, y, width, height, radius }.
export const shrink = (r, k) => ({ x: r.x + (r.width * (1 - k)) / 2, y: r.y + (r.height * (1 - k)) / 2, width: r.width * k, height: r.height * k, radius: r.radius });
export const grow = (r, px) => ({ x: r.x - px, y: r.y - px, width: r.width + 2 * px, height: r.height + 2 * px, radius: r.radius + px });
export const geometry = (r) => ({ left: `${r.x}px`, top: `${r.y}px`, width: `${r.width}px`, height: `${r.height}px`, borderRadius: `${r.radius}px` });
// A parte de `a` que fica dentro de `b` (largura ou altura 0 se não se tocam), com os cantos de `a`.
export function overlap(a, b) {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const width = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - x);
  const height = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - y);
  return { x, y, width, height, radius: a.radius };
}

// Cores e sombras do painel e do cartão, parados na área de trabalho (rest) e com a agenda aberta
// (open). As sombras têm sempre duas camadas (fora e dentro), para a animação passar de uma para a
// outra. line(): espessura em pixels da tela, convertida para a tela de referência.
export function looks(theme, { acrylic, scale }) {
  const c = theme.colors;
  const line = (w) => `${w / scale}px`;
  const edge = rgba(c.glass, Math.min(255, c.glassAlpha + 70) / 255);
  const none = '0 0 0 0 transparent';
  return {
    panel: {
      rest: { backgroundColor: rgba(c.glass, c.glassAlpha / 255), boxShadow: `${none}, inset 0 0 0 ${line(1.5)} ${edge}` },
      open: { backgroundColor: rgba(c.glass, c.glassAlpha / 255), boxShadow: `0 40px 120px rgba(0, 0, 0, .28), inset 0 0 0 ${line(1.5)} ${edge}` },
    },
    card: {
      // Com acrílico a película deixa o desfoque aparecer; sem ele fica mais opaca, para ler bem.
      rest: acrylic
        ? { backgroundColor: rgba(c.card, 0.72), boxShadow: `${none}, inset 0 0 0 ${line(1)} ${rgba(c.cardText, 0.07)}` }
        : { backgroundColor: rgba(c.card, 0.94), boxShadow: `${none}, inset 0 0 0 ${line(1.5)} ${rgba(c.card, 1)}` },
      open: { backgroundColor: rgba(c.card, 0.98), boxShadow: `0 34px 90px rgba(0, 0, 0, .42), inset 0 0 0 ${line(1)} rgba(255, 255, 255, .06)` },
    },
  };
}

// ctx.spec.palco: { offset, panel, calendar, agenda } (layout.js, stageSpec).
// ctx.onStage(stage): entrega os elementos ao anfitrião (agenda e mouse em cima do calendário).
export function render(root, theme, ctx) {
  const doc = root.ownerDocument;
  const { palco } = ctx.spec;
  const scale = ctx.layout.scale;
  const acrylic = ctx.glassMode === 'acrylic';
  const el = (cls) => {
    const e = doc.createElement('div');
    e.className = cls;
    return e;
  };
  const dim = el('palco-dim');
  const stage = el('palco');
  stage.style.left = `${palco.offset.x}px`;
  stage.style.top = `${palco.offset.y}px`;
  // O painel fica dentro de uma camada parada do tamanho do palco: os furos da agenda (agenda.mjs) vão
  // nela, e não no painel, para não precisarem ser redesenhados a cada quadro enquanto ele cresce.
  const furos = el('palco-furos');
  const panel = el('palco-painel');
  const card = el('palco-cal');
  const mini = el('palco-mini');
  furos.append(panel);
  stage.append(furos, card, mini);
  root.append(dim, stage);

  // Desligados no tema, o painel e o cartão ficam invisíveis, prontos para surgir com a agenda
  // (o cartão a partir do meio, o painel em volta dele).
  const cal = palco.calendar && { ...palco.calendar, radius: acrylic ? DWM_RADIUS / scale : palco.calendar.radius };
  const cardRest = cal || shrink(palco.agenda.card, 0.5);
  const panelRest = palco.panel || grow(cardRest, 30);
  const look = looks(theme, { acrylic, scale });
  Object.assign(panel.style, geometry(panelRest), look.panel.rest);
  Object.assign(card.style, geometry(cardRest), look.card.rest);
  if (!palco.panel) panel.style.opacity = '0';
  if (!cal) card.style.opacity = '0';
  if (cal) {
    Object.assign(mini.style, geometry({ ...cal, radius: 0 }));
    // O conteúdo é desenhado no tamanho original do cartão e escalado para o tamanho escolhido no
    // tema (aba Arrumar). A escala fica numa camada de dentro: a agenda anima a de fora.
    const k = palco.calendar.scale ?? 1;
    const inner = el('palco-mini-conteudo');
    Object.assign(inner.style, { width: `${cal.width / k}px`, height: `${cal.height / k}px`, transform: `scale(${k})` });
    mini.append(inner);
    renderMini(inner, ctx);
  } else {
    mini.hidden = true;
  }

  ctx.onStage?.({
    win: doc.defaultView, doc, dim, stage, furos, panel, card, mini, palco, scale, acrylic,
    panelOn: !!palco.panel, cardOn: !!cal,
  });
}
