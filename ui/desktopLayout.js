// Geometria da área de trabalho: onde fica cada cartão e cada caixa, em que tamanho, e o palco da
// agenda. Tudo é desenhado para uma tela de 1920x1080; em telas maiores fica centralizado e em menores
// (ou com escala > 100%) encolhe.
// Script comum no editor (window.desktopLayout: a prévia usa as mesmas contas da área de trabalho) e
// módulo CommonJS no processo principal (src/desktop/layout.js) e nos testes.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.desktopLayout = api;
})(this, function () {
  const REF = { width: 1920, height: 1080 };
  // Barra de tarefas (52 px, Windhawk): nenhum cartão passa para baixo dela.
  const TASKBAR = 52;
  const BOTTOM = REF.height - TASKBAR;

  const CARDS = {
    Painel: { x: 150, y: 110, w: 1620, h: 750, radius: 38, blur: false, clickThrough: true },
    Lateral: { x: 40, y: 150, w: 76, h: null, radius: 38, blur: true },
    Relogio: { x: 205, y: 140, w: 300, h: 170, radius: 26, blur: true },
    Calendario: { x: 205, y: 330, w: 300, h: 360, radius: 26, blur: true },
    Saudacao: { x: 1440, y: 140, w: 300, h: 120, radius: 26, blur: true },
    Galeria: { x: 1380, y: 270, w: 380, h: 380, radius: 26, blur: true },
    Player: { x: 1390, y: 666, w: 360, h: 92, radius: 24, blur: true },
  };

  // minWidth: com muitas caixas elas ficam mais estreitas, até aqui; depois disso vão para outra linha.
  const BOX = { y: 10, width: 300, minWidth: 200, gap: 12, margin: 16, collapsedHeight: 36, radius: 18 };

  // A barra lateral cresce com os sites, mas para antes da barra de tarefas (o resto rola).
  const LATERAL_MAX_HEIGHT = BOTTOM - CARDS.Lateral.y - 18;
  const lateralHeight = (links) => Math.min(LATERAL_MAX_HEIGHT, 44 + (links + 1) * 62);

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

  // ---------- tamanho de cada elemento (tema: desktopSizes) ----------
  // { all: %, elements: { Relogio: %, 'caixa:<id>': %, ... } }. O tamanho final de um elemento é o
  // geral vezes o dele: 120% em tudo e 75% no relógio deixam o relógio com 90%.
  const SIZE = { min: 60, max: 150 };
  const percent = (v) => (isNum(v) ? clamp(Math.round(v), SIZE.min, SIZE.max) : 100);
  const isBoxName = (name) => typeof name === 'string' && name.startsWith('caixa:') && name.length > 6;
  const sizable = (name) => Object.hasOwn(CARDS, name) || isBoxName(name);

  // Só valores válidos; 100% nem é guardado (é o padrão).
  function normalizeSizes(sizes) {
    const elements = {};
    const given = sizes && typeof sizes.elements === 'object' ? sizes.elements : {};
    for (const [name, v] of Object.entries(given || {})) {
      if (sizable(name) && isNum(v) && percent(v) !== 100) elements[name] = percent(v);
    }
    return { all: percent(sizes?.all), elements };
  }

  const elementPercent = (sizes, name) => percent(Object.hasOwn(sizes?.elements || {}, name) ? sizes.elements[name] : 100);
  const scaleOf = (sizes, name) => (percent(sizes?.all) * elementPercent(sizes, name)) / 10000;

  // ---------- posição de cada widget (tema: widgetPositions) ----------
  // { Relogio: { x, y }, ... }: canto de cima à esquerda, em pixels da tela de referência. Widget sem
  // posição fica no lugar padrão (CARDS). As caixas não se movem: ficam sempre na linha do topo.
  function normalizePositions(positions) {
    const out = {};
    for (const [name, p] of Object.entries(positions && typeof positions === 'object' ? positions : {})) {
      if (!Object.hasOwn(CARDS, name) || !isNum(p?.x) || !isNum(p?.y)) continue;
      out[name] = { x: clamp(Math.round(p.x), 0, REF.width), y: clamp(Math.round(p.y), 0, REF.height) };
    }
    return out;
  }

  // Posição que deixa um cartão w x h inteiro na tela, acima da barra de tarefas.
  const fitPosition = (p, w, h) => ({
    x: clamp(Math.round(p.x), 0, Math.max(0, Math.floor(REF.width - w))),
    y: clamp(Math.round(p.y), 0, Math.max(0, Math.floor(BOTTOM - h))),
  });

  // Um cartão na tela de referência, com o tamanho e a posição do tema: { x, y, w, h, scale }.
  // scale: quanto o conteúdo cresce ou encolhe (1 = como foi desenhado). Nunca maior que a tela.
  // arrange: { links, sizes, positions }.
  function cardBox(name, arrange = {}) {
    const c = CARDS[name];
    if (!c) throw new Error(`Cartão desconhecido: ${name}`);
    const h0 = name === 'Lateral' ? lateralHeight(arrange.links ?? 0) : c.h;
    const scale = Math.min(scaleOf(arrange.sizes, name), REF.width / c.w, BOTTOM / h0);
    const w = c.w * scale;
    const h = h0 * scale;
    const at = arrange.positions?.[name];
    const { x, y } = fitPosition(isNum(at?.x) && isNum(at?.y) ? at : c, w, h);
    return { x, y, w, h, scale };
  }

  function computeLayout(display) {
    const scale = Math.min(1, display.width / REF.width, display.height / REF.height);
    return {
      origin: {
        x: display.x + (display.width - REF.width * scale) / 2,
        y: display.y + (display.height - REF.height * scale) / 2,
      },
      scale,
    };
  }

  const place = (layout, x, y, w, h) => ({
    x: Math.round(layout.origin.x + x * layout.scale),
    y: Math.round(layout.origin.y + y * layout.scale),
    width: Math.round(w * layout.scale),
    height: Math.round(h * layout.scale),
  });

  // Retângulo de um cartão em pixels de tela. arrange: { links, sizes, positions }.
  function cardRect(name, layout, arrange = {}) {
    const b = cardBox(name, arrange);
    return place(layout, b.x, b.y, b.w, b.h);
  }

  const on = (widgets, name) => !!widgets && widgets[name] !== false && widgets[name] !== undefined;

  // Os widgets ligados, na tela de referência (a prévia do editor usa isto). O painel entra junto.
  function widgetBoxes(widgets, arrange = {}) {
    const out = {};
    for (const name of Object.keys(CARDS)) if (on(widgets, name)) out[name] = cardBox(name, arrange);
    return out;
  }

  // O painel de vidro não tem janela própria: é desenhado no palco (stageSpec), junto com o cartão do
  // calendário, para os dois crescerem ali mesmo quando a agenda abre.
  const IN_STAGE = new Set(['Painel']);

  // Opções de janela de cada cartão ligado no tema (em pixels de tela, já na escala).
  // contentScale (só quando o tamanho não é 100%): o anfitrião escala o conteúdo junto.
  function cardSpecs(widgets, links, layout, { sizes, positions } = {}) {
    const out = {};
    for (const [name, c] of Object.entries(CARDS)) {
      if (IN_STAGE.has(name) || !on(widgets, name)) continue;
      const b = cardBox(name, { links, sizes, positions });
      out[name] = {
        rect: place(layout, b.x, b.y, b.w, b.h),
        radius: c.radius * layout.scale * b.scale,
        ...(b.scale === 1 ? {} : { contentScale: b.scale }),
        blur: !!c.blur,
        clickThrough: !!c.clickThrough,
      };
    }
    return out;
  }

  // ---------- encaixe ao arrastar (editor) ----------
  // Bordas e centro de um retângulo (r: { x, y, w, h }) grudam nas bordas e nos centros dos outros
  // cartões e da tela quando chegam a menos de `dist` pixels. guides: as linhas usadas (ou null).
  // area: { w, h } onde o retângulo fica (padrão: a tela acima da barra de tarefas).
  function snap(r, others = [], dist = 8, area = { w: REF.width, h: BOTTOM }) {
    const xs = [0, area.w / 2, area.w];
    const ys = [0, area.h / 2, area.h];
    for (const o of others) {
      xs.push(o.x, o.x + o.w / 2, o.x + o.w);
      ys.push(o.y, o.y + o.h / 2, o.y + o.h);
    }
    const best = (start, size, lines) => {
      let found = null;
      for (const off of [0, size / 2, size]) {
        for (const line of lines) {
          const d = Math.abs(line - (start + off));
          if (d <= dist && (!found || d < found.d)) found = { d, pos: line - off, line };
        }
      }
      return found;
    };
    const bx = best(r.x, r.w, xs);
    const by = best(r.y, r.h, ys);
    return {
      x: bx ? bx.pos : r.x,
      y: by ? by.pos : r.y,
      guides: { x: bx ? bx.line : null, y: by ? by.line : null },
    };
  }

  // ---------- caixas ----------
  // Lugar de cada caixa fechada na tela de referência: linhas no topo, alinhadas à direita. Se não cabem
  // todas com a largura normal, ficam mais estreitas (até BOX.minWidth); se nem assim, sobram para
  // outra linha. scales: o tamanho de cada caixa (1 = normal); uma caixa maior ocupa mais espaço na
  // linha e deixa a linha mais alta.
  function boxSlots(count, scales = []) {
    const s = Array.from({ length: count }, (_, i) => (isNum(scales[i]) && scales[i] > 0 ? scales[i] : 1));
    const room = REF.width - 2 * BOX.margin + BOX.gap; // cada caixa ocupa a largura + um espaço
    const sum = s.reduce((a, k) => a + k, 0);
    const wide = s.reduce((a, k) => a + Math.round(BOX.width * k) + BOX.gap, 0) <= room;
    const base = wide ? BOX.width : Math.max(BOX.minWidth, Math.floor((room - count * BOX.gap) / sum));
    const widths = s.map((k) => Math.round(base * k));

    const slots = [];
    let y = BOX.y;
    let i = 0;
    while (i < count) {
      let used = widths[i] + BOX.gap;
      let end = i + 1;
      while (end < count && used + widths[end] + BOX.gap <= room) used += widths[end++] + BOX.gap;
      let x = REF.width - BOX.margin - (used - BOX.gap);
      let height = 0;
      for (let j = i; j < end; j++) {
        slots.push({ x, y, width: widths[j] });
        x += widths[j] + BOX.gap;
        height = Math.max(height, Math.round(BOX.collapsedHeight * s[j]));
      }
      y += height + BOX.gap;
      i = end;
    }
    return slots;
  }

  // As mesmas posições, em pixels de tela.
  function boxesRow(count, layout) {
    return boxSlots(count).map((s) => {
      const r = place(layout, s.x, s.y, s.width, BOX.collapsedHeight);
      return { x: r.x, y: r.y, width: r.width };
    });
  }

  // Ícones das caixas (tema: boxes.iconSize): pixels, de ICON.min a ICON.max. Temas antigos guardam
  // um nome; os nomes continuam valendo o mesmo de antes.
  const ICON = { min: 32, max: 96, presets: { pequeno: 48, medio: 64, grande: 96 } };
  function iconPixels(v) {
    if (isNum(v)) return clamp(Math.round(v), ICON.min, ICON.max);
    return typeof v === 'string' && Object.hasOwn(ICON.presets, v) ? ICON.presets[v] : ICON.presets.medio;
  }

  // Grade de uma caixa aberta (ui/desktop/card.css, .caixa .grade): borda de 1 px em cima, 10 px de
  // espaço em cima e embaixo, 10 px à esquerda e 2 + 4 px (a barra de rolagem, sempre reservada) à direita.
  const GRID_BORDER = 1;
  const GRID_PAD_Y = 10;
  const GRID_PAD_X = 16;
  const BOX_MAX_HEIGHT = 480;

  // Tamanho de cada ícone numa caixa: ícone + 28 px de largura (pelo menos 76, para um nome como
  // "Documentos" caber numa linha)
  // e + 40 px de altura (nome em 2 linhas). cols: quantos cabem por linha numa caixa dessa largura.
  function boxCell(iconSize, width = BOX.width) {
    const px = iconPixels(iconSize);
    const w = Math.max(76, px + 28);
    return { px, w, h: px + 40, cols: Math.max(1, Math.floor((width - GRID_PAD_X) / w)) };
  }

  // Janela de cada caixa. Fechada só mostra a barra do título; aberta cresce com os itens até 480 px
  // (depois rola). Uma caixa maior ou menor (sizes) é a mesma caixa, escalada (contentScale).
  function boxSpecs(boxes, layout, iconSize, sizes) {
    const scales = boxes.map((b) => scaleOf(sizes, `caixa:${b.id}`));
    const slots = boxSlots(boxes.length, scales);
    const out = {};
    boxes.forEach((b, i) => {
      const slot = slots[i];
      const k = scales[i];
      const cell = boxCell(iconSize, slot.width / k);
      const rows = Math.max(1, Math.ceil(b.items.length / cell.cols));
      const h = b.collapsed ? BOX.collapsedHeight
        : Math.min(BOX_MAX_HEIGHT, BOX.collapsedHeight + GRID_BORDER + 2 * GRID_PAD_Y + rows * cell.h);
      out[`caixa:${b.id}`] = {
        rect: place(layout, slot.x, slot.y, slot.width, h * k),
        radius: BOX.radius * layout.scale * k,
        ...(k === 1 ? {} : { contentScale: k }),
        blur: true,
        clickThrough: false,
      };
    });
    return out;
  }

  // ---------- palco e agenda ----------
  // Calendário grande (agenda): o painel de vidro cresce e o calendário ocupa quase todo ele. Sobra
  // uma margem da tela em volta, escurecida, para o foco ficar no calendário. Fica acima da barra de
  // tarefas (52 px) numa tela de 1920x1080.
  const AGENDA = {
    panel: { x: 96, y: 58, w: 1728, h: 908, radius: 46 },
    card: { x: 124, y: 86, w: 1672, h: 852, radius: 32 },
  };

  const refRect = (c) => ({ x: c.x, y: c.y, width: c.w, height: c.h, radius: c.radius });

  // Um cartão em pixels da tela de referência, no lugar exato da janela dele (já arredondada).
  // scale: tamanho do conteúdo (o calendário pequeno é desenhado no palco nesse tamanho).
  function stageRect(name, layout, arrange = {}) {
    const b = cardBox(name, arrange);
    const r = place(layout, b.x, b.y, b.w, b.h);
    const k = layout.scale;
    return {
      x: (r.x - layout.origin.x) / k,
      y: (r.y - layout.origin.y) / k,
      width: r.width / k,
      height: r.height / k,
      radius: CARDS[name].radius * b.scale,
      scale: b.scale,
    };
  }

  // O palco: janela transparente do tamanho da área útil da tela (sem a barra de tarefas), presa à
  // área de trabalho e que deixa os cliques passarem. Dentro dela, um palco de 1920x1080 na mesma
  // posição e escala dos cartões (offset, em pixels da tela de referência) com o painel de vidro e o
  // cartão do calendário (null quando desligados). Quando a agenda abre, a janela vem para a frente e
  // os dois crescem até o tamanho de agenda. arrange: { sizes, positions } do tema.
  function stageSpec(layout, workArea, widgets = null, arrange = {}) {
    return {
      rect: { x: workArea.x, y: workArea.y, width: workArea.width, height: workArea.height },
      radius: 0,
      blur: false,
      clickThrough: true,
      stage: true,
      palco: {
        offset: { x: (layout.origin.x - workArea.x) / layout.scale, y: (layout.origin.y - workArea.y) / layout.scale },
        panel: on(widgets, 'Painel') ? stageRect('Painel', layout, arrange) : null,
        calendar: on(widgets, 'Calendario') ? stageRect('Calendario', layout, arrange) : null,
        agenda: { panel: refRect(AGENDA.panel), card: refRect(AGENDA.card) },
      },
    };
  }

  // Todas as janelas da área de trabalho, na ordem em que abrem: o acrílico do calendário, o palco
  // (que precisa ficar por cima dele) e os outros widgets. widgets: null quando o tema não usa os
  // widgets do Vitral (o palco fica, para a agenda abrir pelo aviso de um lembrete).
  // arrange: { sizes, positions } do tema.
  function desktopCards(widgets, links, layout, workArea, arrange = {}) {
    const cards = widgets ? cardSpecs(widgets, links, layout, arrange) : {};
    const { Calendario, ...rest } = cards;
    return {
      ...(Calendario ? { Calendario } : {}),
      Palco: stageSpec(layout, workArea, widgets, { ...arrange, links }),
      ...rest,
    };
  }

  // ---------- outras telas (monitores além do principal) ----------
  // Cada tela extra recebe o mesmo retângulo do painel de vidro (tamanho e lugar do tema), na escala
  // daquela tela. O que vai dentro dele (tema: screens): 'sistema' (desempenho do computador) ou
  // 'nada'. screens: { blocks: { cpu, gpu, ram, disco, rede }, byDisplay: { '<id da tela>': modo } }.
  const SCREEN_MODES = ['sistema', 'nada'];
  const SYSTEM_BLOCKS = ['cpu', 'gpu', 'ram', 'disco', 'midia', 'rede'];
  // A mídia (GIF ou vídeo) é opcional: começa desligada.
  const BLOCK_OFF = new Set(['midia']);

  // Painel do sistema: desenhado em 1620 x 750 (o tamanho do painel de vidro). Os blocos ficam numa
  // área abaixo do título (SYS.board) e cada um tem lugar e tamanho próprios (aba Arrumar).
  const SYS = { width: 1620, height: 750, board: { x: 36, y: 120, w: 1548, h: 596 }, gap: 16, min: { w: 220, h: 140 } };

  // Organização padrão. Com a mídia ligada, ela fica embaixo da placa de vídeo e o armazenamento
  // encolhe para a coluna do processador; sem ela, o armazenamento ocupa as duas colunas.
  function defaultGrid(withMedia) {
    const row1 = 330;
    const y2 = row1 + SYS.gap;
    const h2 = SYS.board.h - y2;
    const c1 = 560;
    const c2x = c1 + SYS.gap;
    const c2 = 470;
    const c3x = c2x + c2 + SYS.gap;
    const c3 = SYS.board.w - c3x;
    return {
      cpu: { x: 0, y: 0, w: c1, h: row1 },
      gpu: { x: c2x, y: 0, w: c2, h: row1 },
      ram: { x: c3x, y: 0, w: c3, h: row1 },
      disco: { x: 0, y: y2, w: withMedia ? c1 : c1 + SYS.gap + c2, h: h2 },
      midia: { x: c2x, y: y2, w: c2, h: h2 },
      rede: { x: c3x, y: y2, w: c3, h: h2 },
    };
  }

  // Um bloco sempre inteiro dentro da área, com o tamanho mínimo.
  function fitBlock(r) {
    const B = SYS.board;
    const w = clamp(Math.round(r.w), SYS.min.w, B.w);
    const h = clamp(Math.round(r.h), SYS.min.h, B.h);
    return { x: clamp(Math.round(r.x), 0, B.w - w), y: clamp(Math.round(r.y), 0, B.h - h), w, h };
  }

  // screens: { blocks, byDisplay, grid: { cpu: { x, y, w, h }... }, media: caminho do GIF ou vídeo }.
  function normalizeScreens(s) {
    const blocks = {};
    for (const k of SYSTEM_BLOCKS) blocks[k] = BLOCK_OFF.has(k) ? s?.blocks?.[k] === true : s?.blocks?.[k] !== false;
    const byDisplay = {};
    for (const [id, m] of Object.entries(s && typeof s.byDisplay === 'object' && s.byDisplay ? s.byDisplay : {})) {
      if (SCREEN_MODES.includes(m) && /^[\w.-]{1,40}$/.test(id)) byDisplay[id] = m;
    }
    const grid = {};
    for (const [k, r] of Object.entries(s && typeof s.grid === 'object' && s.grid ? s.grid : {})) {
      if (SYSTEM_BLOCKS.includes(k) && [r?.x, r?.y, r?.w, r?.h].every(isNum)) grid[k] = fitBlock(r);
    }
    const media = typeof s?.media === 'string' && s.media.trim() ? s.media.trim() : null;
    return { blocks, byDisplay, grid, media };
  }

  // Blocos que aparecem, com lugar e tamanho (o que o usuário arrumou, ou o padrão).
  function systemBlocks(screens) {
    const cfg = normalizeScreens(screens);
    const withMedia = cfg.blocks.midia && !!cfg.media;
    const def = defaultGrid(withMedia);
    const out = {};
    for (const k of SYSTEM_BLOCKS) {
      if (!cfg.blocks[k] || (k === 'midia' && !withMedia)) continue;
      out[k] = cfg.grid[k] || def[k];
    }
    return out;
  }

  const screenMode = (screens, id) => normalizeScreens(screens).byDisplay[String(id)] || 'sistema';

  // Janelas das telas extras: { 'tela:<id>': spec }. displays: screen.getAllDisplays() (bounds, id,
  // label); primaryId: id da tela principal, que continua com os widgets de sempre.
  // arrange: { sizes, positions } do tema (o painel de vidro de lá vale aqui também).
  function screenCards(displays, primaryId, screens, arrange = {}) {
    const cfg = normalizeScreens(screens);
    const out = {};
    (displays || []).forEach((d, i) => {
      if (!d?.bounds || String(d.id) === String(primaryId)) return;
      if ((cfg.byDisplay[String(d.id)] || 'sistema') !== 'sistema') return;
      const layout = computeLayout(d.bounds);
      const b = cardBox('Painel', arrange);
      out[`tela:${d.id}`] = {
        rect: place(layout, b.x, b.y, b.w, b.h),
        radius: CARDS.Painel.radius * layout.scale * b.scale,
        layoutScale: layout.scale,
        ...(b.scale === 1 ? {} : { contentScale: b.scale }),
        blur: false,
        clickThrough: false, // os blocos abrem o detalhe dos processos ao clicar
        screen: { id: String(d.id), label: d.label || `Tela ${i + 1}`, blocks: cfg.blocks, grid: systemBlocks(cfg), board: SYS.board, media: cfg.media },
      };
    });
    return out;
  }

  return {
    REF, TASKBAR, BOTTOM, CARDS, BOX, AGENDA, SIZE, ICON,
    percent, normalizeSizes, normalizePositions, scaleOf, elementPercent, fitPosition, iconPixels,
    computeLayout, cardBox, cardRect, widgetBoxes, cardSpecs, snap,
    boxSlots, boxesRow, lateralHeight, boxCell, boxSpecs, stageSpec, desktopCards,
    SCREEN_MODES, SYSTEM_BLOCKS, SYS, defaultGrid, fitBlock, systemBlocks, normalizeScreens, screenMode, screenCards,
  };
});
