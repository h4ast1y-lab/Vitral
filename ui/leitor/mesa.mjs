// A mesa: as páginas do PDF empilhadas no meio de um "mundo" que anda (arrastar, roda do mouse) e
// muda de zoom (Ctrl+roda), como um quadro solto sobre uma mesa sem fim. Desenha só as páginas
// perto da tela, na resolução do zoom, e põe por cima a camada de texto (para selecionar e grifar) e
// os links do PDF.
import * as pdfjs from './vendor/pdfjs/pdf.min.mjs';
import { U, empilhar, paginaEm, zoomEm, limitarZoom } from './lib/geom.mjs';

const BASE = new URL('./vendor/pdfjs/', import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc = `${BASE}pdf.worker.min.mjs`;
// As páginas são desenhadas num worker próprio (OffscreenCanvas): a tela não perde quadros enquanto
// uma folha nova é desenhada no meio da rolagem. Se o worker falhar, o pdf.js desenha aqui mesmo.
pdfjs.GlobalWorkerOptions.rendererSrc = `${BASE}pdf.renderer.min.mjs`;

const MAX_PIXELS = 16e6; // por página desenhada (a imagem não passa disso, mesmo com muito zoom)
const GAP = 28; // espaço entre as páginas, em px do mundo
const TOPO = 66; // a barra de cima ocupa isto da tela

const OPCOES = {
  cMapUrl: `${BASE}cmaps/`,
  cMapPacked: true,
  standardFontDataUrl: `${BASE}standard_fonts/`,
  wasmUrl: `${BASE}wasm/`,
  iccUrl: `${BASE}iccs/`,
  isEvalSupported: false,
  enableXfa: false,
};

// Abre os bytes de um PDF. pedirSenha(motivo) devolve a senha ou null (desistiu).
export async function carregarPdf(bytes, pedirSenha) {
  const tarefa = pdfjs.getDocument({ ...OPCOES, data: bytes });
  tarefa.onPassword = async (responder, motivo) => {
    const senha = await pedirSenha(motivo === pdfjs.PasswordResponses.INCORRECT_PASSWORD ? 'errada' : 'pedir');
    if (senha === null) tarefa.destroy();
    else responder(senha);
  };
  return tarefa.promise;
}

// Para guardar um PDF na estante sem abrir: impressão digital, número de páginas e a capa (a 1ª
// página, com `largura` px de tela). PDF com senha falha com PasswordException.
export async function resumoPdf(bytes, largura = 150) {
  const tarefa = pdfjs.getDocument({ ...OPCOES, data: bytes, disableWorkerRendering: true });
  let senha = false;
  tarefa.onPassword = () => { senha = true; tarefa.destroy(); };
  let pdf;
  try {
    pdf = await tarefa.promise;
  } catch (err) {
    if (senha) throw Object.assign(new Error('PDF com senha'), { name: 'PasswordException' });
    throw err;
  }
  try {
    const fp = String(pdf.fingerprints?.[0] || '').toLowerCase();
    if (!/^[0-9a-f]{16,64}$/.test(fp)) throw new Error('PDF sem identificação');
    let capa = null;
    try {
      const pg = await pdf.getPage(1);
      const vp = pg.getViewport({ scale: (largura * (window.devicePixelRatio || 1)) / pg.getViewport({ scale: 1 }).width });
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.floor(vp.width));
      c.height = Math.max(1, Math.floor(vp.height));
      await pg.render({ canvas: c, viewport: vp, annotationMode: pdfjs.AnnotationMode.ENABLE }).promise;
      capa = c.toDataURL('image/jpeg', 0.78);
      c.width = 0;
    } catch {}
    return { fp, paginas: pdf.numPages, capa };
  } finally {
    pdf.loadingTask.destroy();
  }
}

export function criarMesa({ mesa, mundo, folhas, limitesExtras = () => null, onVista = () => {}, onLink = () => {}, onPaginaPronta = () => {}, onTexto = () => {} }) {
  let pdf = null;
  let pags = [];
  const v = { x: 0, y: 0, z: 1 };
  let W = mesa.clientWidth;
  let H = mesa.clientHeight;
  const dpr = () => window.devicePixelRatio || 1;
  const textos = new Map(); // página -> TextContent
  let geracao = 0; // muda a cada PDF aberto (respostas atrasadas do anterior são ignoradas)
  let extensao = null; // da folha mais à esquerda à mais à direita (não muda enquanto o PDF está aberto)

  // ---------- abrir e fechar ----------
  async function abrir(doc) {
    fechar();
    const g = ++geracao;
    pdf = doc;
    const n = doc.numPages;
    const proxies = [];
    for (let i = 0; i < n; i += 64) {
      proxies.push(...await Promise.all(Array.from({ length: Math.min(64, n - i) }, (_, k) => doc.getPage(i + k + 1))));
      if (g !== geracao) return false;
    }
    const medidas = proxies.map((p) => {
      const vp = p.getViewport({ scale: 1 });
      return { w: vp.width, h: vp.height };
    });
    const layout = empilhar(medidas, GAP);
    pags = proxies.map((proxy, i) => {
      const el = document.createElement('div');
      el.className = 'pagina';
      el.dataset.i = String(i);
      const L = layout[i];
      Object.assign(el.style, { left: `${L.x}px`, top: `${L.y}px`, width: `${L.w}px`, height: `${L.h}px` });
      const num = document.createElement('div');
      num.className = 'numero';
      num.textContent = String(i + 1);
      const grifos = document.createElement('div');
      grifos.className = 'grifos';
      const achados = document.createElement('div');
      achados.className = 'achados';
      el.append(num, grifos, achados);
      return {
        i, el, proxy, ...L, pt: medidas[i], view: [...proxy.view], rotate: proxy.rotate,
        grifos, achados, canvas: null, escala: 0, tarefa: null, texto: null, textoPronto: null, links: null,
      };
    });
    folhas.replaceChildren(...pags.map((p) => p.el));
    extensao = pags.length ? { x1: Math.min(...pags.map((p) => p.x)), x2: Math.max(...pags.map((p) => p.x + p.w)) } : null;
    zCamada = 0;
    return true;
  }

  function fechar() {
    geracao++;
    pararRolagem();
    pararVista();
    for (const p of pags) {
      p.tarefa?.cancel();
      p.texto?.cancel();
    }
    pags = [];
    extensao = null;
    textos.clear();
    folhas.replaceChildren();
    fila.clear();
    pdf = null;
  }

  // ---------- vista ----------
  // O mundo é uma camada própria da placa de vídeo (will-change): rolar só a desloca, sem redesenhar
  // nada. Depois de um zoom ela é refeita uma vez, na escala nova (senão ficaria esticada).
  // A grade de pontos da mesa também é uma camada que só desliza (só se redesenha quando o zoom muda).
  const grade = document.createElement('div');
  grade.className = 'grade';
  mesa.prepend(grade);
  let gradeTam = 0;
  let tMovendo = null;
  let quadro = null;
  let zCamada = 1; // zoom em que a camada do mundo foi desenhada (0: refazer na próxima parada)
  let ultimoTransform = '';
  function aplicar({ semLimite = false } = {}) {
    if (!semLimite) limitar();
    // Sempre em pixels inteiros da tela: rolando, cada folha continua no mesmo ponto do pixel (nítida,
    // e sem precisar realinhar nada a cada quadro).
    const r = dpr();
    v.x = Math.round(v.x * r) / r;
    v.y = Math.round(v.y * r) / r;
    const t = `translate(${v.x}px, ${v.y}px) scale(${v.z})`;
    if (t !== ultimoTransform) { mundo.style.transform = t; ultimoTransform = t; }
    clearTimeout(tMovendo);
    tMovendo = setTimeout(parou, 180);
    moverGrade();
    if (!quadro) {
      quadro = requestAnimationFrame(() => {
        quadro = null;
        atualizar({ rapido: true });
        alinharFolhas();
        onVista(v);
      });
    }
  }
  function parou() {
    tMovendo = null;
    if (Math.abs(v.z / zCamada - 1) > 1e-4) {
      mundo.classList.add('refazer');
      requestAnimationFrame(() => requestAnimationFrame(() => mundo.classList.remove('refazer')));
    }
    zCamada = v.z;
    atualizar();
  }
  function moverGrade() {
    let g = 28 * v.z;
    while (g < 14) g *= 4;
    if (Math.abs(g - gradeTam) > 1e-3) {
      gradeTam = g;
      Object.assign(grade.style, { backgroundSize: `${g}px ${g}px`, width: `${W + 2 * g}px`, height: `${H + 2 * g}px` });
    }
    const r = dpr();
    const gx = Math.round((((v.x % g) + g) % g - g) * r) / r;
    const gy = Math.round((((v.y % g) + g) % g - g) * r) / r;
    grade.style.transform = `translate(${gx}px, ${gy}px)`;
  }

  // A mesa não deixa o PDF (e as notas) sumirem de vez: sempre sobra um pedaço na tela.
  function limites() {
    if (!pags.length) return null;
    const ult = pags[pags.length - 1];
    let { x1, x2 } = extensao;
    let y1 = 0;
    let y2 = ult.y + ult.h;
    const e = limitesExtras();
    if (e) { x1 = Math.min(x1, e.x1); x2 = Math.max(x2, e.x2); y1 = Math.min(y1, e.y1); y2 = Math.max(y2, e.y2); }
    return { x1, x2, y1, y2 };
  }
  function limitar(alvo = v) {
    const L = limites();
    if (!L) return alvo;
    const z = alvo.z;
    alvo.x = Math.min(-L.x1 * z + 0.75 * W, Math.max(-L.x2 * z + 0.25 * W, alvo.x));
    alvo.y = Math.min(-L.y1 * z + 0.6 * H, Math.max(-L.y2 * z + 0.4 * H, alvo.y));
    return alvo;
  }

  // Rolagem suave (roda do mouse, teclas): cada passo vai do ponto atual ao alvo numa curva curta que
  // freia no fim (sem deslizar depois que a roda para). Medida no relógio, não em quadros: anda igual
  // num monitor de 60 ou de 144 Hz, e um quadro perdido não atrasa o caminho.
  const DUR_RODA = 230; // ms por "clique" da roda (ou seta do teclado)
  const DUR_FINO = 110; // touchpad e rodas de passo miúdo: quase direto
  const DUR_SALTO = 300; // uma tela inteira (espaço, Page Down)
  let rol = null; // { de, ate, t0, ms }
  let exato = null; // posição sem arredondar (a vista vai arredondada ao pixel da tela)
  let rafRol = null;
  let ultimoQuadro = 1000 / 60;
  const freia = (s) => 1 - (1 - s) ** 3;
  function rolar(dx, dy, suave = true) {
    pararVista(); // rolar no meio de um salto: fica onde está e segue a roda
    if (!suave) {
      pararRolagem();
      v.x += dx;
      v.y += dy;
      aplicar();
      return;
    }
    const de = rol ? { ...exato } : { x: v.x, y: v.y };
    const base = rol ? rol.ate : de;
    const ate = limitar({ x: base.x + dx, y: base.y + dy, z: v.z });
    const d = Math.max(Math.abs(ate.x - de.x), Math.abs(ate.y - de.y));
    const passoMiudo = Math.max(Math.abs(dx), Math.abs(dy)) < 40;
    rol = { de, ate, t0: null, ms: passoMiudo ? DUR_FINO : d > 500 ? DUR_SALTO : DUR_RODA, tAnt: rol?.tAnt ?? null };
    exato = de;
    if (!rafRol) rafRol = requestAnimationFrame(passo);
  }
  function passo(t) {
    rafRol = null;
    if (!rol) return;
    if (rol.tAnt !== null) ultimoQuadro = Math.min(34, Math.max(4, t - rol.tAnt));
    rol.tAnt = t;
    // O primeiro quadro já mostra um quadro de caminho (a roda responde na hora).
    if (rol.t0 === null) rol.t0 = t - ultimoQuadro;
    const s = Math.min(1, (t - rol.t0) / rol.ms);
    const k = freia(s);
    exato = { x: rol.de.x + (rol.ate.x - rol.de.x) * k, y: rol.de.y + (rol.ate.y - rol.de.y) * k };
    v.x = exato.x;
    v.y = exato.y;
    if (s >= 1) rol = null;
    aplicar();
    if (rol) rafRol = requestAnimationFrame(passo);
  }
  function pararRolagem() {
    rol = null;
    if (rafRol) { cancelAnimationFrame(rafRol); rafRol = null; }
  }

  function zoom(z, ponto = { x: W / 2, y: H / 2 }) {
    pararRolagem();
    pararVista();
    Object.assign(v, zoomEm(v, z, ponto));
    aplicar();
  }

  // Zoom de um clique da roda: em vez de pular 20% de uma vez, cresce numa curva curta com o ponto
  // debaixo do cursor parado. Vários cliques seguidos somam no destino.
  const DUR_ZOOM = 170;
  let zom = null; // { base, ate, ponto, t0, raf }
  function zoomSuave(fator, ponto) {
    const ate = limitarZoom((zom ? zom.ate : v.z) * fator);
    pararRolagem();
    pararVista();
    if (Math.abs(ate / v.z - 1) < 1e-4) return;
    zom = { base: { ...v }, ate, ponto, t0: null, raf: requestAnimationFrame(passoZoom) };
  }
  function passoZoom(t) {
    if (!zom) return;
    if (zom.t0 === null) zom.t0 = t - ultimoQuadro; // o primeiro quadro já responde
    const s = Math.min(1, (t - zom.t0) / DUR_ZOOM);
    const { base, ate, ponto } = zom;
    Object.assign(v, zoomEm(base, base.z * (ate / base.z) ** freia(s), ponto));
    if (s >= 1) zom = null;
    aplicar();
    if (zom) zom.raf = requestAnimationFrame(passoZoom);
  }

  // Animação curta entre duas vistas (ir para uma página, ajustar zoom).
  let animVista = null; // { alvo, raf }
  function pararVista() {
    if (animVista) { cancelAnimationFrame(animVista.raf); animVista = null; }
    if (zom) { cancelAnimationFrame(zom.raf); zom = null; }
  }
  // Para onde a mesa está indo (no meio de uma animação) ou onde está. Quem soma um passo (próxima
  // página, mais zoom) parte daqui: cliques rápidos não se perdem.
  const vistaAlvo = () => {
    if (animVista) return { ...animVista.alvo };
    if (zom) return zoomEm(zom.base, zom.ate, zom.ponto);
    return rol ? { x: rol.ate.x, y: rol.ate.y, z: v.z } : { ...v };
  };
  function irVista(alvo, ms = 260) {
    pararRolagem();
    pararVista();
    limitar(alvo);
    if (ms <= 0) { Object.assign(v, alvo); aplicar(); return; }
    const de = { ...v };
    const t0 = performance.now();
    // Zoom interpola em escala logarítmica e o ponto do mundo no centro da tela segue em linha reta.
    const cDe = { x: (W / 2 - de.x) / de.z, y: (H / 2 - de.y) / de.z };
    const cAte = { x: (W / 2 - alvo.x) / alvo.z, y: (H / 2 - alvo.y) / alvo.z };
    // Salto longo: começa já perto do destino. Atravessar dezenas de folhas em um quarto de segundo só
    // mostraria páginas em branco passando.
    const perto = (1.5 * H) / alvo.z;
    if (Math.abs(cAte.y - cDe.y) > 2 * perto) cDe.y = cAte.y - Math.sign(cAte.y - cDe.y) * perto;
    const frame = (t) => {
      const k = freia(Math.min(1, Math.max(0, (t - t0) / ms)));
      if (k >= 1) { animVista = null; Object.assign(v, alvo); aplicar(); return; }
      const z = Math.exp(Math.log(de.z) + (Math.log(alvo.z) - Math.log(de.z)) * k);
      const cx = cDe.x + (cAte.x - cDe.x) * k;
      const cy = cDe.y + (cAte.y - cDe.y) * k;
      Object.assign(v, { z, x: W / 2 - cx * z, y: H / 2 - cy * z });
      aplicar({ semLimite: true });
      animVista.raf = requestAnimationFrame(frame);
    };
    animVista = { alvo, raf: requestAnimationFrame(frame) };
  }

  // Zoom de leitura: a página larga o bastante para ler, com espaço nas margens para as notas.
  function zoomLeitura(i = paginaAtual()) {
    const p = pags[i];
    if (!p) return 1;
    return limitarZoom(Math.min(Math.max(W * 0.56, Math.min(W - 120, 760)), 1100) / p.w);
  }
  const zoomLargura = (i = paginaAtual()) => (pags[i] ? limitarZoom((W - 120) / pags[i].w) : 1);
  const zoomPagina = (i = paginaAtual()) => (pags[i] ? limitarZoom(Math.min((H - TOPO - 24) / pags[i].h, (W - 80) / pags[i].w)) : 1);

  // Vista que mostra a página i (ou um ponto dela, em pt) logo abaixo da barra, centrada na horizontal.
  function vistaDaPagina(i, { z = vistaAlvo().z, yPt = null, xPt = null, centroY = false } = {}) {
    const p = pags[Math.max(0, Math.min(pags.length - 1, i))];
    if (!p) return { ...v };
    const wy = p.y + (yPt ?? 0) * U;
    const x = xPt === null ? W / 2 - (p.x + p.w / 2) * z : W / 2 - (p.x + xPt * U) * z;
    const y = centroY ? H / 2 - wy * z : TOPO + 8 - wy * z;
    return { z, x, y };
  }
  const irPara = (i, opts = {}) => irVista(vistaDaPagina(i, opts), opts.ms ?? 260);

  // Para salvar e voltar: página do topo da tela, ponto dela (pt) e zoom.
  function vistaAtual(q = v) {
    if (!pags.length) return null;
    const wy = (TOPO + 8 - q.y) / q.z;
    const i = paginaEm(pags, wy);
    const p = pags[i];
    return { pagina: i, y: Math.round(((wy - p.y) / U) * 10) / 10, z: Math.round(q.z * 1000) / 1000, x: Math.round(((W / 2 - q.x) / q.z) * 10) / 10 };
  }
  function restaurar(vista) {
    pararRolagem();
    pararVista();
    const i = Math.max(0, Math.min(pags.length - 1, Number(vista?.pagina) || 0));
    const z = Number.isFinite(vista?.z) ? limitarZoom(vista.z) : zoomLeitura(i);
    const alvo = vistaDaPagina(i, { z, yPt: Number(vista?.y) || 0 });
    if (Number.isFinite(vista?.x)) alvo.x = W / 2 - vista.x * z;
    Object.assign(v, alvo);
    aplicar();
  }

  // Página que está sendo lida: a que ocupa a altura de leitura (um terço da tela).
  function paginaAtual(q = v) {
    if (!pags.length) return 0;
    return paginaEm(pags, (H * 0.36 - q.y) / q.z);
  }

  // ---------- desenhar ----------
  const fila = new Set();
  let rodando = 0;
  function desejada(p) {
    const s = U * v.z * dpr();
    const teto = Math.sqrt(MAX_PIXELS / (p.pt.w * p.pt.h));
    return Math.min(s, teto);
  }
  function visiveis(folga) {
    const y0 = -v.y / v.z - folga * H / v.z;
    const y1 = (H - v.y) / v.z + folga * H / v.z;
    const x0 = -v.x / v.z - folga * W / v.z;
    const x1 = (W - v.x) / v.z + folga * W / v.z;
    return pags.filter((p) => p.y + p.h >= y0 && p.y <= y1 && p.x + p.w >= x0 && p.x <= x1);
  }

  // Folha nítida. O navegador suaviza toda imagem que passa por um transform (a mesa usa scale), e
  // isso borra as letras mesmo quando a imagem tem o tamanho certo. Então:
  // 1) o canto da imagem vai para o pixel da tela mais perto (a posição da página quase nunca é
  //    inteira: arrasto, zoom no cursor, páginas centralizadas). A mesa começa em (0, 0) da janela;
  // 2) quando a imagem está exatamente no zoom da tela (1 pixel do bitmap = 1 pixel da tela), ela é
  //    copiada pixel a pixel (classe "nitida"), sem suavizar. No meio de um zoom, ou esperando a
  //    imagem nova, fica a suavização normal.
  function alinhar(p) {
    const c = p.canvas;
    if (!c) return;
    const r = dpr();
    const k = U / p.escala; // pixels do mundo por pixel do bitmap
    const sx = (v.x + p.x * v.z) * r;
    const sy = (v.y + p.y * v.z) * r;
    const dx = (Math.round(sx) - sx) / r / v.z;
    const dy = (Math.round(sy) - sy) / r / v.z;
    // Rolando (só translação, em pixels inteiros) nada muda: não mexe no estilo à toa.
    const a = p.alinho;
    if (a && a.c === c && a.k === k && Math.abs(a.dx - dx) < 1e-4 && Math.abs(a.dy - dy) < 1e-4) return;
    p.alinho = { c, k, dx, dy };
    c.style.transform = `translate(${dx}px, ${dy}px) scale(${k})`;
    c.classList.toggle('nitida', Math.abs((v.z * r * k) - 1) < 0.001);
  }
  function alinharFolhas() {
    for (const p of pags) if (p.canvas) alinhar(p);
  }

  function atualizar({ rapido = false } = {}) {
    if (!pags.length) return;
    // Parado, já prepara a tela seguinte (a rolagem encontra as folhas prontas).
    const perto = visiveis(rapido ? 0.6 : 1);
    const ver = new Set(perto);
    for (const p of perto) {
      const s = desejada(p);
      // Durante o movimento só desenha quem ainda não tem imagem; quando parar, a imagem é refeita
      // no zoom exato (uma folha esticada, mesmo pouco, fica borrada).
      const precisa = !p.canvas || (!rapido && Math.abs(p.escala / s - 1) > 0.005);
      if (precisa && !p.tarefa) fila.add(p);
      // A camada de texto (selecionar, grifar, links) espera a mesa parar: montá-la custa quadros.
      if (!p.texto && !rapido) desenharTexto(p);
    }
    // Longe da tela: solta a imagem e a camada de texto (voltam quando a página chegar perto).
    const longe = new Set(visiveis(3));
    for (const p of pags) {
      if (ver.has(p)) continue;
      fila.delete(p);
      if (!longe.has(p)) soltar(p);
    }
    tocarFila();
  }

  function soltar(p) {
    p.tarefa?.cancel();
    p.tarefa = null;
    if (p.canvas) { p.canvas.width = 0; p.canvas.height = 0; p.canvas.remove(); p.canvas = null; p.escala = 0; }
    if (p.texto) { p.texto.cancel(); p.textoEl?.remove(); p.texto = null; p.textoEl = null; p.textoPronto = null; }
    if (p.linksEl) { p.linksEl.remove(); p.linksEl = null; }
    p.el.classList.remove('pronta');
  }

  function tocarFila() {
    while (rodando < 2 && fila.size) {
      // A mais perto do meio da tela primeiro.
      const meio = (H / 2 - v.y) / v.z;
      let melhor = null;
      for (const p of fila) if (!melhor || Math.abs(p.y + p.h / 2 - meio) < Math.abs(melhor.y + melhor.h / 2 - meio)) melhor = p;
      fila.delete(melhor);
      rodando++;
      desenhar(melhor).finally(() => { rodando--; tocarFila(); });
    }
  }

  async function desenhar(p) {
    const g = geracao;
    const s = desejada(p);
    const vp = p.proxy.getViewport({ scale: s });
    const canvas = document.createElement('canvas');
    canvas.className = 'folha';
    canvas.width = Math.max(1, Math.floor(vp.width));
    canvas.height = Math.max(1, Math.floor(vp.height));
    const tarefa = p.proxy.render({ canvas, viewport: vp, annotationMode: pdfjs.AnnotationMode.ENABLE });
    p.tarefa = tarefa;
    try {
      await tarefa.promise;
    } catch (err) {
      canvas.width = 0;
      if (!(err instanceof pdfjs.RenderingCancelledException)) console.error(`Página ${p.i + 1}: ${err?.message || err}`);
      return;
    } finally {
      if (p.tarefa === tarefa) p.tarefa = null;
    }
    if (g !== geracao) return;
    // Troca a imagem velha pela nova só agora (sem piscar em branco).
    if (p.canvas) { p.canvas.width = 0; p.canvas.remove(); }
    // A imagem tem o tamanho do bitmap e é reduzida por transform (sem arredondar o tamanho): no zoom
    // em que foi desenhada, cada pixel do bitmap cai em um pixel da tela.
    canvas.style.width = `${canvas.width}px`;
    canvas.style.height = `${canvas.height}px`;
    p.canvas = canvas;
    p.escala = s;
    p.el.prepend(canvas);
    alinhar(p);
    p.el.classList.add('pronta');
    onPaginaPronta(p.i);
    // O zoom mudou enquanto esta folha era desenhada e a mesa já parou: ninguém mais pediria a imagem
    // na escala nova (ela ficaria borrada até o próximo movimento).
    if (tMovendo === null && Math.abs(s / desejada(p) - 1) > 0.005) atualizar();
  }

  async function textoDe(i) {
    if (textos.has(i)) return textos.get(i);
    const g = geracao;
    const pr = pags[i].proxy.getTextContent().then((t) => {
      if (g !== geracao) return { items: [] };
      return t;
    });
    textos.set(i, pr);
    return pr;
  }

  function desenharTexto(p) {
    const g = geracao;
    const el = document.createElement('div');
    el.className = 'textLayer';
    p.textoEl = el;
    const pronto = textoDe(p.i).then(async (conteudo) => {
      if (g !== geracao || p.textoEl !== el) return null;
      const layer = new pdfjs.TextLayer({ textContentSource: conteudo, container: el, viewport: p.proxy.getViewport({ scale: U }) });
      p.texto = layer;
      await layer.render();
      const fim = document.createElement('div');
      fim.className = 'endOfContent';
      el.append(fim);
      el.addEventListener('mousedown', () => el.classList.add('selecting'));
      onTexto(p.i);
      return layer;
    }).catch((err) => {
      if (err?.name !== 'AbortException') console.error(`Texto da página ${p.i + 1}: ${err?.message || err}`);
      return null;
    });
    p.texto = { cancel: () => {} }; // marca que já começou (troca pela camada de verdade)
    p.textoPronto = pronto;
    p.el.append(el);
    desenharLinks(p);
  }

  async function desenharLinks(p) {
    const g = geracao;
    const el = document.createElement('div');
    el.className = 'links';
    p.linksEl = el;
    p.el.append(el);
    let anots = [];
    try { anots = await p.proxy.getAnnotations({ intent: 'display' }); } catch { return; }
    if (g !== geracao || p.linksEl !== el) return;
    const vp = p.proxy.getViewport({ scale: 1 });
    for (const a of anots) {
      if (a.subtype !== 'Link' || (!a.url && !a.dest && !a.unsafeUrl)) continue;
      const [x1, y1] = vp.convertToViewportPoint(a.rect[0], a.rect[1]);
      const [x2, y2] = vp.convertToViewportPoint(a.rect[2], a.rect[3]);
      const link = document.createElement('a');
      const x = Math.min(x1, x2);
      const y = Math.min(y1, y2);
      Object.assign(link.style, {
        left: `${(x / p.pt.w) * 100}%`, top: `${(y / p.pt.h) * 100}%`,
        width: `${(Math.abs(x2 - x1) / p.pt.w) * 100}%`, height: `${(Math.abs(y2 - y1) / p.pt.h) * 100}%`,
      });
      const url = a.url || a.unsafeUrl || null;
      link.title = url || 'Ir para o ponto do documento';
      link.addEventListener('click', (e) => { e.preventDefault(); onLink(url ? { url } : { dest: a.dest }); });
      el.append(link);
    }
  }

  // Ponto de destino de um link interno ou item do sumário: { pagina, yPt }.
  async function destino(dest) {
    if (!pdf || !dest) return null;
    let d = dest;
    try {
      if (typeof d === 'string') d = await pdf.getDestination(d);
      if (!Array.isArray(d)) return null;
      const ref = d[0];
      const i = typeof ref === 'object' && ref !== null ? await pdf.getPageIndex(ref) : Number.isInteger(ref) ? ref : null;
      if (i === null || !pags[i]) return null;
      const tipo = d[1]?.name;
      let yPt = null;
      if (['XYZ', 'FitH', 'FitBH'].includes(tipo)) {
        const top = tipo === 'XYZ' ? d[3] : d[2];
        if (Number.isFinite(top)) yPt = pags[i].proxy.getViewport({ scale: 1 }).convertToViewportPoint(0, top)[1];
      }
      return { pagina: i, yPt: yPt === null ? null : Math.max(0, yPt - 10) };
    } catch {
      return null;
    }
  }

  // Miniatura de uma página (painel e estante): canvas com a largura pedida.
  async function miniatura(i, largura) {
    const p = pags[i];
    if (!p) return null;
    const s = (largura * dpr()) / p.pt.w;
    const vp = p.proxy.getViewport({ scale: s });
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.floor(vp.width));
    c.height = Math.max(1, Math.floor(vp.height));
    await p.proxy.render({ canvas: c, viewport: vp, annotationMode: pdfjs.AnnotationMode.ENABLE }).promise;
    return c;
  }

  // ---------- coordenadas ----------
  const caixaMesa = () => mesa.getBoundingClientRect();
  function mundoDoCliente(cx, cy) {
    const r = caixaMesa();
    return { x: (cx - r.left - v.x) / v.z, y: (cy - r.top - v.y) / v.z };
  }
  function clienteDoMundo(x, y) {
    const r = caixaMesa();
    return { x: x * v.z + v.x + r.left, y: y * v.z + v.y + r.top };
  }
  // Página debaixo de um ponto da tela (-1: mesa vazia).
  function paginaNoPonto(cx, cy, folga = 0) {
    const m = mundoDoCliente(cx, cy);
    const i = paginaEm(pags, m.y);
    const p = pags[i];
    return p && m.x >= p.x - folga && m.x <= p.x + p.w + folga && m.y >= p.y - folga && m.y <= p.y + p.h + folga ? i : -1;
  }
  // Ponto (pt) da página i que está debaixo de um ponto da tela (pode cair fora da página).
  function ptDoCliente(i, cx, cy) {
    const m = mundoDoCliente(cx, cy);
    const p = pags[i];
    return { x: (m.x - p.x) / U, y: (m.y - p.y) / U };
  }
  const mundoDoPt = (i, x, y) => ({ x: pags[i].x + x * U, y: pags[i].y + y * U });

  // ---------- arrastar a mesa ----------
  let arrasto = null;
  let modoMao = false;
  let espaco = false;
  mesa.addEventListener('pointerdown', (e) => {
    if (e.defaultPrevented) return;
    const t = e.target;
    if (t.closest('.nota, .links a, .setas .toque')) return;
    const naPagina = !!t.closest('.pagina');
    const emTexto = !!t.closest('.textLayer span, .textLayer br');
    const pan = e.button === 1 || (e.button === 0 && (modoMao || espaco || !naPagina || !emTexto));
    if (!pan) return;
    if (e.button === 0 && naPagina && !modoMao && !espaco && e.altKey) return; // Alt+arrastar: seta (anotar.mjs)
    e.preventDefault();
    pararRolagem();
    pararVista();
    arrasto = { id: e.pointerId, x: e.clientX, y: e.clientY, vx: v.x, vy: v.y, moveu: false };
    mesa.setPointerCapture(e.pointerId);
    if (document.activeElement && document.activeElement !== document.body && !document.activeElement.closest?.('.barra')) document.activeElement.blur?.();
    window.getSelection()?.removeAllRanges();
  });
  mesa.addEventListener('pointermove', (e) => {
    if (!arrasto || e.pointerId !== arrasto.id) return;
    const dx = e.clientX - arrasto.x;
    const dy = e.clientY - arrasto.y;
    if (!arrasto.moveu && Math.hypot(dx, dy) < 3) return;
    if (!arrasto.moveu) { arrasto.moveu = true; mesa.classList.add('arrastando'); }
    v.x = arrasto.vx + dx;
    v.y = arrasto.vy + dy;
    aplicar();
  });
  const fimArrasto = (e) => {
    if (!arrasto || e.pointerId !== arrasto.id) return;
    arrasto = null;
    mesa.classList.remove('arrastando');
  };
  mesa.addEventListener('pointerup', fimArrasto);
  mesa.addEventListener('pointercancel', fimArrasto);

  mesa.addEventListener('wheel', (e) => {
    if (!pags.length) return;
    e.preventDefault();
    const r = caixaMesa();
    if (e.ctrlKey || e.metaKey) {
      const f = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.06 : 0.0022));
      const ponto = { x: e.clientX - r.left, y: e.clientY - r.top };
      // Clique da roda: zoom animado. Pinça no touchpad (passos miúdos): segue os dedos, direto.
      if (e.deltaMode !== 0 || Math.abs(e.deltaY) >= 40) zoomSuave(f, ponto);
      else zoom(v.z * f, ponto);
      return;
    }
    let dx = e.deltaX;
    let dy = e.deltaY;
    if (e.deltaMode === 1) { dx *= 40; dy *= 40; } else if (e.deltaMode === 2) { dx *= W; dy *= H; }
    if (e.shiftKey && !dx) { dx = dy; dy = 0; }
    rolar(-dx, -dy, Math.abs(dy) >= 40 || Math.abs(dx) >= 40);
  }, { passive: false });

  moverGrade();
  new ResizeObserver(() => {
    const nW = mesa.clientWidth;
    const nH = mesa.clientHeight;
    if (!nW || !nH) return;
    // Mantém o mesmo ponto no meio da tela (também o destino do que estiver andando).
    for (const q of new Set([v, animVista?.alvo, zom?.base, rol?.de, rol?.ate, exato])) {
      if (!q) continue;
      q.x += (nW - W) / 2;
      q.y += (nH - H) / 2;
    }
    W = nW;
    H = nH;
    gradeTam = 0;
    if (pags.length) aplicar();
    else moverGrade();
  }).observe(mesa);

  return {
    abrir,
    fechar,
    get pdf() { return pdf; },
    get paginas() { return pags; },
    get vista() { return { ...v }; },
    get alvo() { return vistaAlvo(); },
    get tamanho() { return { W, H }; },
    aplicar,
    rolar,
    pararRolagem,
    zoom,
    irVista,
    irPara,
    vistaDaPagina,
    vistaAtual,
    restaurar,
    paginaAtual,
    zoomLeitura,
    zoomLargura,
    zoomPagina,
    atualizar,
    textoDe,
    destino,
    miniatura,
    mundoDoCliente,
    clienteDoMundo,
    paginaNoPonto,
    ptDoCliente,
    mundoDoPt,
    setMao(on) { modoMao = !!on; mesa.classList.toggle('mao', modoMao); },
    setEspaco(on) { espaco = !!on; mesa.classList.toggle('espaco', espaco); },
    get arrastando() { return !!arrasto?.moveu; },
  };
}
