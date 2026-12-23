// Painel do sistema: o que as outras telas (monitores além do principal) mostram no lugar dos widgets.
// Fica no mesmo retângulo do painel de vidro da tela principal, com blocos no estilo do cartão do
// calendário: processador, placa de vídeo, memória, armazenamento e rede. Os dados chegam a cada 2 s
// (ctx.onSystem, src/system.js); a página é montada uma vez e só os números e gráficos mudam.
import { clockText, dateText } from '../../shared/time.mjs';
import { rgba } from '../../shared/color.mjs';

const NS = 'http://www.w3.org/2000/svg';
const num = (v, d = 0) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const ok = (v) => typeof v === 'number' && Number.isFinite(v);

// ---------- textos (testados) ----------
export function fmtBytes(b) {
  if (!ok(b) || b < 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = b;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${num(v, v >= 100 || i === 0 ? 0 : 1)} ${units[i]}`;
}

export function fmtRate(bps) {
  if (!ok(bps) || bps < 0) return '—';
  const bits = bps * 8;
  if (bits < 1000) return `${num(bits)} b/s`;
  if (bits < 1e6) return `${num(bits / 1e3, bits < 1e4 ? 1 : 0)} kb/s`;
  if (bits < 1e9) return `${num(bits / 1e6, bits < 1e7 ? 1 : 0)} Mb/s`;
  return `${num(bits / 1e9, 1)} Gb/s`;
}

export function fmtUptime(s) {
  if (!ok(s) || s < 0) return '';
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d) return `${d} d ${h} h`;
  if (h) return `${h} h ${m} min`;
  return `${m} min`;
}

// Caminho de um gráfico de área (viewBox 0 0 w h): os valores vão de 0 a max (ou ao maior deles).
export function sparkPath(values, w, h, max = null) {
  const vals = (values || []).filter(ok);
  if (vals.length < 2) return { line: '', area: '' };
  const top = max ?? Math.max(1, ...vals);
  const step = w / (vals.length - 1);
  const pts = vals.map((v, i) => [i * step, h - (Math.min(v, top) / top) * (h - 2) - 1]);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  return { line, area: `${line} L${w} ${h} L0 ${h} Z` };
}

// ---------- desenho ----------
const ICONS = {
  cpu: '<rect x="7" y="7" width="10" height="10" rx="2"/><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"/><rect x="4" y="4" width="16" height="16" rx="3"/>',
  gpu: '<rect x="2" y="6" width="20" height="12" rx="2.5"/><circle cx="9" cy="12" r="3"/><circle cx="16.5" cy="12" r="1.6"/><path d="M5 18v2M19 18v2"/>',
  ram: '<rect x="2" y="7" width="20" height="10" rx="1.5"/><path d="M6 10v4M10 10v4M14 10v4M18 10v4M5 17v2M19 17v2"/>',
  disco: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  rede: '<path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19.5" r="1"/>',
};

// Barrinhas crescem por transform (0 a 1): a placa de vídeo anima sozinha, sem refazer a página.
const fillX = (bar, share) => { bar.style.transform = `scaleX(${Math.max(0, Math.min(1, share || 0))})`; };

export function render(root, theme, ctx) {
  const doc = root.ownerDocument;
  const c = theme.colors;
  const scr = ctx.spec.screen || {};
  // Lugar e tamanho de cada bloco (layout.js, systemBlocks), dentro da área abaixo do título.
  const grid = scr.grid || {};
  const board = scr.board || { x: 36, y: 120, w: 1548, h: 596 };
  root.classList.add('sistema');
  root.style.setProperty('--tile', rgba(c.card, ctx.glassMode === 'acrylic' ? 0.86 : 0.92));
  root.style.setProperty('--tile-solid', rgba(c.card, 0.97));
  root.style.setProperty('--tile-line', rgba(c.cardText, 0.08));
  root.style.setProperty('--track', rgba(c.cardText, 0.1));
  root.style.setProperty('--glow', rgba(c.accent, 0.2));

  const h = (tag, cls, text) => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const svg = (tag, attrs = {}) => {
    const e = doc.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
  };
  let gid = 0;

  // Topo: nome do computador, sistema, tempo ligado e a hora.
  const top = h('div', 'sis-topo');
  const title = h('div', 'sis-titulo');
  const eyebrow = h('div', 'sis-sobre', 'Desempenho');
  const host = h('div', 'sis-nome', 'Este computador');
  const sub = h('div', 'sis-sub', '');
  title.append(eyebrow, host, sub);
  const clock = h('div', 'sis-relogio');
  const hora = h('div', 'sis-hora');
  const data = h('div', 'sis-data');
  clock.append(hora, data);
  top.append(title, clock);
  ctx.every(1000, () => {
    const now = new Date();
    const t = clockText(now, theme.clock24 !== false);
    const d = dateText(now);
    if (hora.textContent !== t) hora.textContent = t;
    if (data.textContent !== d) data.textContent = d;
  });

  const grade = h('div', 'sis-grade');
  Object.assign(grade.style, { left: `${board.x}px`, top: `${board.y}px`, width: `${board.w}px`, height: `${board.h}px` });
  root.append(top, grade);

  function tile(key, name) {
    const b = h('section', `sis-bloco b-${key}`);
    const r = grid[key];
    Object.assign(b.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    const head = h('div', 'sis-cab');
    const ico = h('span', 'sis-ico');
    const icoSvg = svg('svg', { viewBox: '0 0 24 24' });
    icoSvg.innerHTML = ICONS[key];
    ico.append(icoSvg);
    const names = h('div', 'sis-nomes');
    const nm = h('div', 'sis-bloco-nome', name);
    const det = h('div', 'sis-bloco-det', '');
    names.append(nm, det);
    head.append(ico, names);
    b.append(head);
    grade.append(b);
    // Clique: abre a lista de processos daquele recurso (tipo gerenciador de tarefas).
    if (ctx.watchProcs) {
      b.classList.add('clicavel');
      b.title = 'Ver os processos';
      b.addEventListener('click', () => openDetail(key));
    }
    return { el: b, det };
  }

  // Anel de uso com marquinhas em volta.
  function ring(parent, label) {
    const wrap = h('div', 'sis-anel');
    const s = svg('svg', { viewBox: '0 0 160 160' });
    const R = 62;
    const C = 2 * Math.PI * R;
    const id = `g${++gid}`;
    const defs = svg('defs');
    const grad = svg('linearGradient', { id, x1: '0', y1: '0', x2: '1', y2: '1' });
    grad.append(svg('stop', { offset: '0', 'stop-color': rgba(c.accent, 0.65) }), svg('stop', { offset: '1', 'stop-color': c.accent }));
    defs.append(grad);
    const ticks = svg('circle', { cx: 80, cy: 80, r: 75, class: 'sis-marcas', 'stroke-dasharray': `1.2 ${(2 * Math.PI * 75) / 60 - 1.2}` });
    const track = svg('circle', { cx: 80, cy: 80, r: R, class: 'sis-trilho' });
    const arc = svg('circle', { cx: 80, cy: 80, r: R, class: 'sis-arco', stroke: `url(#${id})`, 'stroke-dasharray': `${C} ${C}`, 'stroke-dashoffset': C, transform: 'rotate(-90 80 80)' });
    s.append(defs, ticks, track, arc);
    const mid = h('div', 'sis-anel-meio');
    const val = h('div', 'sis-anel-valor', '—');
    const lab = h('div', 'sis-anel-rotulo', label);
    mid.append(val, lab);
    wrap.append(s, mid);
    parent.append(wrap);
    return (pct) => {
      const p = ok(pct) ? Math.max(0, Math.min(100, pct)) : 0;
      arc.setAttribute('stroke-dashoffset', String(C * (1 - p / 100)));
      val.innerHTML = ok(pct) ? `${Math.round(p)}<small>%</small>` : '—';
    };
  }

  // Lista de dados (rótulo e valor), com barrinha opcional.
  function facts(parent, rows) {
    const list = h('div', 'sis-dados');
    const out = {};
    for (const [key, label, withBar] of rows) {
      const r = h('div', 'sis-dado');
      const l = h('div', 'sis-dado-rotulo', label);
      const v = h('div', 'sis-dado-valor', '—');
      r.append(l, v);
      let bar = null;
      if (withBar) {
        const track = h('div', 'sis-barra');
        bar = h('i');
        track.append(bar);
        r.append(track);
      }
      list.append(r);
      out[key] = (text, pct) => {
        if (v.textContent !== text) v.textContent = text;
        if (bar) fillX(bar, ok(pct) ? pct / 100 : 0);
      };
    }
    parent.append(list);
    return out;
  }

  // Gráfico dos últimos 2 minutos. lines: [{ cls }]; devolve update(values[], max).
  function chart(parent, lines) {
    const W = 300;
    const H = 60;
    const s = svg('svg', { class: 'sis-graf', viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none' });
    const id = `a${++gid}`;
    const defs = svg('defs');
    const grad = svg('linearGradient', { id, x1: '0', y1: '0', x2: '0', y2: '1' });
    grad.append(svg('stop', { offset: '0', 'stop-color': rgba(c.accent, 0.38) }), svg('stop', { offset: '1', 'stop-color': rgba(c.accent, 0) }));
    defs.append(grad);
    s.append(defs);
    const paths = lines.map((l, i) => {
      const area = i === 0 ? svg('path', { fill: `url(#${id})`, stroke: 'none' }) : null;
      const line = svg('path', { class: `sis-linha-graf ${l.cls || ''}`, fill: 'none', 'vector-effect': 'non-scaling-stroke' });
      if (area) s.append(area);
      s.append(line);
      return { area, line };
    });
    parent.append(s);
    return (series, max = null) => {
      const top = max ?? Math.max(1, ...series.flat().filter(ok));
      series.forEach((vals, i) => {
        const p = sparkPath(vals, W, H, top);
        paths[i].line.setAttribute('d', p.line);
        if (paths[i].area) paths[i].area.setAttribute('d', p.area);
      });
    };
  }

  // GIF ou vídeo escolhido no editor, rodando sem som, no lugar e tamanho do bloco.
  function mediaTile(url) {
    const b = h('section', 'sis-bloco sis-midia');
    const r = grid.midia;
    Object.assign(b.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    const video = /\.(mp4|m4v|webm)$/i.test(decodeURIComponent(url));
    const m = h(video ? 'video' : 'img');
    if (video) Object.assign(m, { muted: true, loop: true, autoplay: true, playsInline: true, disablePictureInPicture: true });
    m.src = url;
    m.addEventListener('error', () => { b.classList.add('sem'); b.textContent = 'Não deu para abrir o arquivo da mídia.'; });
    b.append(m);
    grade.append(b);
    if (video) m.play?.().catch(() => {});
  }

  const updates = [];

  if (grid.cpu) {
    const t = tile('cpu', 'Processador');
    const body = h('div', 'sis-corpo');
    t.el.append(body);
    const setRing = ring(body, 'uso');
    const f = facts(body, [['mhz', 'Frequência'], ['threads', 'Núcleos lógicos'], ['procs', 'Processos'], ['temp', 'Temperatura']]);
    const cores = h('div', 'sis-nucleos');
    t.el.append(cores);
    let bars = [];
    updates.push((st) => {
      const cpu = st.cpu;
      t.det.textContent = cpu.model;
      setRing(cpu.pct);
      f.mhz(ok(cpu.mhz) ? `${num(cpu.mhz / 1000, 2)} GHz` : '—');
      f.threads(String(cpu.threads));
      f.procs(ok(cpu.procs) ? num(cpu.procs) : '—');
      f.temp(ok(cpu.temp) ? `${num(cpu.temp)} °C` : '—');
      if (bars.length !== cpu.cores.length) {
        cores.replaceChildren();
        bars = cpu.cores.map(() => { const b = h('span'); b.append(h('i')); cores.append(b); return b.firstChild; });
      }
      cpu.cores.forEach((v, i) => { bars[i].style.transform = `scaleY(${Math.max(3, Math.min(100, v || 0)) / 100})`; });
    });
  }

  if (grid.gpu) {
    const t = tile('gpu', 'Placa de vídeo');
    const body = h('div', 'sis-corpo');
    t.el.append(body);
    const setRing = ring(body, 'uso');
    const f = facts(body, [['vram', 'Memória de vídeo', true], ['temp', 'Temperatura']]);
    const draw = chart(t.el, [{}]);
    updates.push((st) => {
      const g = st.gpu;
      t.det.textContent = g.name || 'Não identificada';
      setRing(g.pct);
      // Placa integrada: usa a memória do sistema (compartilhada), sem um total fixo.
      const vp = ok(g.vramUsed) && g.vramTotal && !g.shared ? (g.vramUsed / g.vramTotal) * 100 : null;
      f.vram(ok(g.vramUsed) ? `${fmtBytes(g.vramUsed)}${g.shared ? ' compartilhada' : g.vramTotal ? ` de ${fmtBytes(g.vramTotal)}` : ''}` : '—', vp);
      f.temp(ok(g.temp) ? `${num(g.temp)} °C` : '—');
      draw([st.history.gpu], 100);
    });
  }

  if (grid.ram) {
    const t = tile('ram', 'Memória RAM');
    const body = h('div', 'sis-corpo');
    t.el.append(body);
    const setRing = ring(body, 'em uso');
    const f = facts(body, [['used', 'Em uso'], ['free', 'Disponível'], ['total', 'Total']]);
    const draw = chart(t.el, [{}]);
    updates.push((st) => {
      const r = st.ram;
      t.det.textContent = `${fmtBytes(r.total)} instalados`;
      setRing(r.pct);
      f.used(fmtBytes(r.used));
      f.free(fmtBytes(r.total - r.used));
      f.total(fmtBytes(r.total));
      draw([st.history.ram], 100);
    });
  }

  if (grid.disco) {
    const t = tile('disco', 'Armazenamento');
    const list = h('div', 'sis-discos');
    t.el.append(list);
    let sig = '';
    let rows = {};
    updates.push((st) => {
      const ds = st.drives || [];
      const free = ds.reduce((a, d) => a + d.free, 0);
      t.det.textContent = ds.length ? `${ds.length} ${ds.length === 1 ? 'unidade' : 'unidades'} · ${fmtBytes(free)} livres` : 'Lendo as unidades…';
      const now = ds.map((d) => d.letter).join('');
      if (now !== sig) {
        sig = now;
        rows = {};
        list.replaceChildren();
        list.classList.toggle('muitas', ds.length > 3);
        for (const d of ds) {
          const r = h('div', 'sis-disco');
          const badge = h('div', 'sis-letra', `${d.letter}:`);
          const mid = h('div', 'sis-disco-meio');
          const txt = h('div', 'sis-disco-txt');
          const track = h('div', 'sis-barra grossa');
          const bar = h('i');
          track.append(bar);
          mid.append(txt, track);
          const pct = h('div', 'sis-disco-pct');
          r.append(badge, mid, pct);
          list.append(r);
          rows[d.letter] = { txt, bar, pct };
        }
      }
      for (const d of ds) {
        const r = rows[d.letter];
        const p = d.total ? ((d.total - d.free) / d.total) * 100 : 0;
        r.txt.textContent = `${fmtBytes(d.free)} livres de ${fmtBytes(d.total)}`;
        fillX(r.bar, p / 100);
        r.bar.classList.toggle('cheio', p >= 90);
        r.pct.textContent = `${Math.round(p)}%`;
      }
    });
  }

  if (grid.midia && scr.mediaUrl) mediaTile(scr.mediaUrl);

  if (grid.rede) {
    const t = tile('rede', 'Rede');
    const body = h('div', 'sis-rede');
    const down = h('div', 'sis-taxa');
    const up = h('div', 'sis-taxa sobe');
    const mk = (el, arrow, label) => {
      const a = h('span', 'sis-seta', arrow);
      const box = h('div');
      const v = h('div', 'sis-taxa-valor', '—');
      box.append(v, h('div', 'sis-dado-rotulo', label));
      el.append(a, box);
      return v;
    };
    const vDown = mk(down, '↓', 'Recebendo');
    const vUp = mk(up, '↑', 'Enviando');
    body.append(down, up);
    t.el.append(body);
    const draw = chart(t.el, [{}, { cls: 'sobe' }]);
    updates.push((st) => {
      t.det.textContent = 'Todas as conexões';
      vDown.textContent = fmtRate(st.net.rx);
      vUp.textContent = fmtRate(st.net.tx);
      draw([st.history.rx, st.history.tx]);
    });
  }

  // ---------- detalhe: processos ----------
  let detail = null;
  function openDetail(key) {
    if (detail) return detail.show(key);
    detail = procDetail(root, { h, svg, ctx, onClose: () => { detail = null; } });
    detail.show(key);
  }

  if (!grade.childElementCount) grade.append(h('div', 'sis-vazio', 'Nenhum bloco ligado para esta tela.'));

  ctx.onSystem?.((st) => {
    host.textContent = st.host || 'Este computador';
    const up = fmtUptime(st.uptime);
    sub.textContent = [st.os, up && `ligado há ${up}`].filter(Boolean).join(' · ');
    for (const fn of updates) {
      try { fn(st); } catch (e) { console.error(`Painel do sistema: ${e.message}`); }
    }
  });
}

// ---------- detalhe dos processos ----------
// Colunas de cada aba: [campo, título, texto]. A primeira coluna de número é a que ordena no começo.
const pct = (v) => `${num(v, v < 10 && v > 0 ? 1 : 0)}%`;
export const DETAIL_TABS = {
  cpu: { name: 'Processador', cols: [['cpu', 'CPU', pct], ['mem', 'Memória', fmtBytes]] },
  ram: { name: 'Memória', cols: [['mem', 'Memória', fmtBytes], ['cpu', 'CPU', pct]] },
  gpu: { name: 'Placa de vídeo', cols: [['gpu', 'GPU', pct], ['gpuMem', 'Memória de vídeo', fmtBytes]] },
  disco: { name: 'Armazenamento', cols: [['read', 'Leitura', (v) => `${fmtBytes(v)}/s`], ['write', 'Escrita', (v) => `${fmtBytes(v)}/s`]] },
  rede: { name: 'Rede', cols: [['conns', 'Conexões', (v) => num(v)], ['other', 'Tráfego', (v) => `${fmtBytes(v)}/s`]] },
};

// Ordena a lista: maior primeiro (ou menor), empate pelo nome.
export function sortProcs(list, field, desc = true) {
  return [...(list || [])].sort((a, b) => {
    const d = field === 'name' ? a.name.localeCompare(b.name, 'pt-BR') : (a[field] || 0) - (b[field] || 0);
    return (desc ? -d : d) || a.name.localeCompare(b.name, 'pt-BR');
  });
}

function procDetail(root, { h, ctx, onClose }) {
  const box = h('div', 'sis-det');
  const top = h('div', 'sis-det-topo');
  const back = h('button', 'sis-det-voltar', '←');
  back.title = 'Voltar ao painel';
  const titles = h('div', 'sis-det-titulos');
  const title = h('div', 'sis-det-titulo', 'Processos');
  const sub = h('div', 'sis-det-sub', 'Lendo os processos…');
  titles.append(title, sub);
  const tabs = h('div', 'sis-det-abas');
  const tabBtns = {};
  for (const [k, t] of Object.entries(DETAIL_TABS)) {
    const b = h('button', '', t.name);
    b.addEventListener('click', () => show(k));
    tabBtns[k] = b;
    tabs.append(b);
  }
  top.append(back, titles, tabs);
  const head = h('div', 'sis-det-linha cab');
  const body = h('div', 'sis-det-corpo');
  const note = h('div', 'sis-det-aviso');
  box.append(top, head, body, note);
  root.append(box);
  // Lê o tamanho para o Chromium desenhar o começo da transição. (Um quadro de animação daqui não
  // serviria: este código roda na página invisível do anfitrião, não na janela do cartão.)
  void box.offsetWidth;
  box.classList.add('on');
  root.classList.add('detalhe');

  let tab = 'cpu';
  let sort = null; // { field, desc }
  let list = null;
  const confirming = new Map(); // nome -> timer
  let noteTimer = null;

  const say = (text, bad = false) => {
    note.textContent = text;
    note.classList.toggle('ruim', bad);
    note.classList.add('on');
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => note.classList.remove('on'), 4000);
  };

  function header() {
    const cols = DETAIL_TABS[tab].cols;
    head.replaceChildren();
    const mk = (field, label) => {
      const b = h('button', `sis-det-col${sort.field === field ? ' on' : ''}`, label);
      if (sort.field === field) b.append(h('span', 'seta', sort.desc ? ' ↓' : ' ↑'));
      b.addEventListener('click', () => {
        sort = sort.field === field ? { field, desc: !sort.desc } : { field, desc: field !== 'name' };
        header();
        rows();
        body.scrollTop = 0;
      });
      return b;
    };
    head.append(mk('name', 'Nome'), ...cols.map(([f, l]) => mk(f, l)), h('span'));
  }

  const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };

  // Uma linha por programa. Ela é montada uma vez e depois só os números e as barras mudam: refeita a
  // cada 2 s, um clique em "Finalizar" podia cair numa linha que já não existia.
  let made = new Map(); // nome -> { el, qtd, cells, end }
  function makeRow(name) {
    const el = h('div', 'sis-det-linha');
    const label = h('div', 'sis-det-nome');
    const qtd = h('span', 'qtd');
    label.append(h('span', 'n', name), qtd);
    el.append(label);
    const cells = DETAIL_TABS[tab].cols.map((_, i) => {
      const cell = h('div', `sis-det-val${i === 0 ? ' prim' : ''}`);
      const text = h('span', 't');
      const bar = h('div', 'sis-barra');
      const fill = h('i');
      bar.append(fill);
      cell.append(text, bar);
      el.append(cell);
      return { text, fill };
    });
    const end = h('button', 'sis-det-fim');
    end.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!confirming.has(name)) {
        confirming.set(name, setTimeout(() => { confirming.delete(name); rows(); }, 4000));
        return rows();
      }
      clearTimeout(confirming.get(name));
      confirming.delete(name);
      rows();
      const res = await ctx.killProcess(name).catch((err) => ({ ok: false, error: err.message }));
      if (res?.ok) say(`${name} finalizado${res.done > 1 ? ` (${res.done} processos)` : ''}.`);
      else say(res?.error || 'Não deu para finalizar.', true);
    });
    el.append(end);
    return { el, qtd, cells, end };
  }

  function rows() {
    if (!list) return;
    const cols = DETAIL_TABS[tab].cols;
    const max = Object.fromEntries(cols.map(([f]) => [f, list.reduce((a, p) => Math.max(a, p[f] || 0), 1e-9)]));
    const sorted = sortProcs(list, sort.field, sort.desc).slice(0, 120);
    const now = new Map(sorted.map((p) => [p.name, made.get(p.name) || makeRow(p.name)]));
    for (const [name, r] of made) if (now.get(name) !== r) r.el.remove();
    made = now;
    sorted.forEach((p, i) => {
      const r = now.get(p.name);
      // Só muda de lugar a linha que saiu da ordem: a que desceu vai para o fim (e volta ao lugar
      // dela adiante), em vez de todas as outras subirem uma a uma.
      let here = body.children[i];
      if (here && here !== r.el && here.nextElementSibling === r.el) { body.append(here); here = r.el; }
      if (here !== r.el) body.insertBefore(r.el, here || null);
      r.qtd.hidden = p.pids.length < 2;
      setText(r.qtd, `×${p.pids.length}`);
      cols.forEach(([f, , fmt], j) => {
        setText(r.cells[j].text, fmt(p[f] || 0));
        fillX(r.cells[j].fill, (p[f] || 0) / max[f]);
      });
      const conf = confirming.has(p.name);
      setText(r.end, conf ? 'Confirmar?' : 'Finalizar');
      r.end.classList.toggle('conf', conf);
      r.end.disabled = !!p.protected;
      r.end.title = p.protected ? 'O Windows precisa deste processo' : '';
    });
    const total = list.reduce((a, p) => a + p.pids.length, 0);
    sub.textContent = `${num(list.length)} programas · ${num(total)} processos · atualiza a cada 2 s`;
  }

  function show(k) {
    tab = DETAIL_TABS[k] ? k : 'cpu';
    made = new Map(); // outras colunas: as linhas são refeitas
    body.replaceChildren();
    sort = { field: DETAIL_TABS[tab].cols[0][0], desc: true };
    for (const [key, b] of Object.entries(tabBtns)) b.classList.toggle('on', key === tab);
    title.textContent = `Processos · ${DETAIL_TABS[tab].name}`;
    body.scrollTop = 0;
    header();
    rows();
  }

  const stop = ctx.watchProcs((l) => { list = l; rows(); });
  const close = () => {
    stop();
    for (const t of confirming.values()) clearTimeout(t);
    box.classList.remove('on');
    root.classList.remove('detalhe');
    setTimeout(() => box.remove(), 280); // depois da transição de saída (card.css)
    onClose();
  };
  back.addEventListener('click', close);
  return { show };
}
