// Abertura da área de trabalho: quando o Vitral inicia, um enxame de cursores, nas cores do tema,
// desenha cada widget (relógio, calendário, galeria, painel do sistema, caixas...): contorna as
// peças, puxa as imagens e digita os textos; depois o widget de verdade aparece no lugar.
// Cada cartão é uma janela; o enxame passa da esquerda para a direita, cartão por cartão.
// A ideia vem do Swarm (Joel Califa) e do Swarm Rebuild (Dhvanil Patel); o código é todo nosso,
// porque nenhum dos dois tem licença. Canvas 2D só durante a montagem (~2,5 s), depois some.

const MAX_PECAS = 14;
const LIMITE = 2600; // ms de montagem num cartão; o que não terminou aparece junto
const REVELAR = 500;
const SEGURANCA = 6000; // se a janela não desenhar (escondida), o widget aparece assim mesmo

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);

// Divide as peças entre os cursores e marca quando cada uma começa (ms após a entrada do enxame).
// Pura, para dar para testar: pecas = [{ x, y, w, h, texto? }].
export function planejar(pecas, n) {
  const ordem = [...pecas].sort((a, b) => a.y - b.y || a.x - b.x); // de cima para baixo
  const passo = ordem.length > 1 ? Math.min(90, 700 / (ordem.length - 1)) : 0;
  return ordem.map((alvo, i) => {
    const inicio = Math.round(i * passo);
    const ir = 260;
    const arrastar = Math.round(Math.min(420, 200 + (alvo.w + alvo.h) * 0.2));
    const digitar = alvo.texto ? Math.min(alvo.texto.length, 16) * 34 : 0;
    return { alvo, cursor: i % n, inicio, ir, arrastar, digitar, fim: inicio + ir + arrastar + digitar };
  });
}

// Escolhe as peças: no máximo MAX_PECAS, as maiores; textos curtos e sozinhos são digitados.
export function escolher(pecas, max = MAX_PECAS) {
  return [...pecas].sort((a, b) => b.w * b.h - a.w * a.h).slice(0, max);
}

const transparente = (cor) => !cor || cor === 'transparent' || /rgba\([^)]*,\s*0(\.0+)?\)$/.test(cor);

function medir(doc) {
  const win = doc.defaultView;
  const vw = doc.documentElement.clientWidth, vh = doc.documentElement.clientHeight;
  const pecas = [];
  const card = doc.querySelector('.card');
  if (!card) return pecas;
  const cs0 = win.getComputedStyle(card);
  if (!transparente(cs0.backgroundColor)) pecas.push({ x: 1, y: 1, w: vw - 2, h: vh - 2, raio: 8, fundo: true });
  for (const el of card.querySelectorAll('*')) {
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8 || r.right < 0 || r.bottom < 0 || r.left > vw || r.top > vh) continue;
    if (r.width > vw * 0.97 && r.height > vh * 0.97) continue; // camada do tamanho da janela
    const cs = win.getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue;
    const escala = el.offsetWidth ? r.width / el.offsetWidth : 1;
    const raio = (parseFloat(cs.borderTopLeftRadius) || 4) * escala;
    const texto = !el.children.length && el.textContent.trim();
    if (texto && texto.length <= 40) {
      const faixa = doc.createRange();
      faixa.selectNodeContents(el);
      const t = faixa.getBoundingClientRect();
      const tam = parseFloat(cs.fontSize) * escala;
      const bruto = cs.textTransform === 'uppercase' ? texto.toUpperCase() : texto;
      pecas.push({
        x: r.left, y: r.top, w: r.width, h: r.height, raio, texto: bruto,
        tx: t.left, ty: t.top + t.height / 2, tw: t.width, tam,
        fonte: `${cs.fontStyle} ${cs.fontWeight} ${tam}px ${cs.fontFamily}`,
        espaco: cs.letterSpacing === 'normal' ? '0px' : `${parseFloat(cs.letterSpacing) * escala}px`,
        cor: cs.color,
      });
      continue;
    }
    const imagem = /^(IMG|CANVAS|SVG|VIDEO)$/i.test(el.tagName) || cs.backgroundImage !== 'none';
    const caixa = !transparente(cs.backgroundColor) || parseFloat(cs.borderTopWidth) > 0;
    if (imagem || caixa) pecas.push({ x: r.left, y: r.top, w: r.width, h: r.height, raio, imagem });
  }
  return escolher(pecas);
}

function seta(g, x, y, cor) {
  g.save();
  g.translate(x, y);
  g.beginPath();
  g.moveTo(0, 0); g.lineTo(0, 15); g.lineTo(4, 11.4); g.lineTo(6.6, 17); g.lineTo(9, 16); g.lineTo(6.5, 10.4); g.lineTo(11.4, 10.4);
  g.closePath();
  g.fillStyle = cor; g.fill();
  g.lineWidth = 1.2; g.strokeStyle = 'rgba(255,255,255,.92)'; g.stroke();
  g.restore();
}

function contorno(g, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

const ESTILO = `
body.montando .card { opacity: 0; }
.card { transition: opacity ${REVELAR}ms ease; }
canvas.enxame { position: fixed; inset: 0; width: 100%; height: 100%; z-index: 99999; pointer-events: none; }`;

// Esconde o widget até o enxame desenhá-lo (chamado antes de o widget aparecer).
export function esconder(doc) {
  if (!doc.getElementById('enxame-estilo')) {
    const s = doc.createElement('style');
    s.id = 'enxame-estilo';
    s.textContent = ESTILO;
    doc.head.append(s);
  }
  doc.body.classList.add('montando');
}

// Monta um cartão. atraso: ms até o enxame chegar nele. cores: lista de cores dos cursores.
export function montar(doc, { atraso = 0, cores = ['#8b7cf6'] } = {}) {
  const win = doc.defaultView;
  const corpo = doc.body;
  let acabou = false;
  const mostrar = () => corpo.classList.remove('montando');
  const seguranca = win.setTimeout(() => encerrar(), atraso + SEGURANCA);
  let tela = null, raf = 0;
  function encerrar() {
    if (acabou) return;
    acabou = true;
    win.clearTimeout(seguranca);
    win.cancelAnimationFrame(raf);
    tela?.remove();
    mostrar();
  }

  win.setTimeout(() => {
    if (acabou) return;
    const pecas = medir(doc);
    if (!pecas.length) return encerrar();
    const W = doc.documentElement.clientWidth, H = doc.documentElement.clientHeight;
    tela = doc.createElement('canvas');
    tela.className = 'enxame';
    tela.setAttribute('aria-hidden', 'true');
    const dpr = Math.min(win.devicePixelRatio || 1, 1.25); // leve para a Iris Xe
    tela.width = Math.round(W * dpr); tela.height = Math.round(H * dpr);
    corpo.append(tela);
    const g = tela.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);

    const n = Math.max(3, Math.min(9, pecas.length));
    const plano = planejar(pecas, n);
    // O enxame chega pela esquerda (vem do cartão anterior) e sai pela direita.
    const cursores = Array.from({ length: n }, (_, i) => ({
      x: -20 - Math.random() * 40, y: H * (0.2 + 0.6 * Math.random()), vx: 0, vy: 0, fase: i * 1.7, tarefa: null, cor: cores[i % cores.length],
    }));
    const t0 = win.performance.now();
    let antes = t0;
    let tRevelar = 0;

    const quadro = (agora) => {
      if (acabou) return;
      if (!tela.isConnected) return encerrar(); // o widget foi redesenhado no meio
      const t = agora - t0;
      // Tempo desde o último quadro, contado em quadros de 60 Hz: num monitor de 144 Hz (ou num quadro
      // atrasado) os cursores voam na mesma velocidade.
      const q = Math.max(0.05, Math.min(3, (agora - antes) / (1000 / 60)));
      antes = agora;
      const sumir = tRevelar ? clamp01((agora - tRevelar) / REVELAR) : 0;
      g.clearRect(0, 0, W, H);
      g.globalAlpha = 1 - sumir;
      let pendentes = 0;
      const ocupado = new Map();
      for (const p of plano) {
        const a = p.alvo, tp = t - p.inicio;
        const cor = cursores[p.cursor].cor;
        if (tp < p.fim - p.inicio) pendentes++;
        if (tp >= 0 && tp < p.fim - p.inicio) ocupado.set(p.cursor, { p, tp });
        if (tp < p.ir) continue;
        const k = ease(clamp01((tp - p.ir) / p.arrastar));
        if (a.texto) {
          const total = Math.min(a.texto.length, 16);
          const nch = Math.floor(clamp01((tp - p.ir - p.arrastar) / p.digitar) * total);
          const txt = nch >= total ? a.texto : a.texto.slice(0, nch);
          g.globalAlpha = (1 - sumir) * 0.18 * (1 - clamp01((tp - p.ir - p.arrastar) / 300));
          g.fillStyle = cor; contorno(g, a.tx - 2, a.ty - a.tam * 0.6, Math.max(1, (a.tw + 4) * k), a.tam * 1.2, 3); g.fill();
          g.globalAlpha = 1 - sumir;
          g.font = a.fonte; g.letterSpacing = a.espaco; g.textBaseline = 'middle'; g.fillStyle = a.cor;
          g.fillText(txt, a.tx, a.ty);
          if (k >= 1 && nch < total && !tRevelar) {
            const cx = a.tx + g.measureText(txt).width + 1;
            g.fillStyle = cor; g.fillRect(cx, a.ty - a.tam * 0.55, 1.5, a.tam * 1.1);
          }
          g.letterSpacing = '0px';
        } else {
          contorno(g, a.x + 0.75, a.y + 0.75, Math.max(1, a.w * k - 1.5), Math.max(1, a.h * k - 1.5), a.raio);
          g.strokeStyle = cor; g.lineWidth = 1.5; g.stroke();
          g.globalAlpha = (1 - sumir) * (a.imagem ? 0.16 : 0.08); g.fillStyle = cor; g.fill();
          g.globalAlpha = 1 - sumir;
          if (k > 0.05 && k < 1 && !a.fundo) { // etiqueta de tamanho, como num editor de design
            const c = cursores[p.cursor];
            const rot = `${Math.round(a.w * k)} × ${Math.round(a.h * k)}`;
            g.font = '600 10px "Segoe UI", system-ui, sans-serif';
            const lw = g.measureText(rot).width + 10;
            g.fillStyle = cor; contorno(g, c.x + 13, c.y + 17, lw, 16, 4); g.fill();
            g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(rot, c.x + 18, c.y + 25.5);
          }
        }
      }

      for (let i = 0; i < n; i++) {
        const c = cursores[i];
        const job = !tRevelar && ocupado.get(i);
        if (job) {
          const { p, tp } = job, a = p.alvo;
          if (c.tarefa !== p) { c.tarefa = p; p.ox = c.x; p.oy = c.y; }
          let x, y;
          if (tp < p.ir) { const k = ease(tp / p.ir); x = lerp(p.ox, a.x, k); y = lerp(p.oy, a.y, k); }
          else if (tp < p.ir + p.arrastar) { const k = ease((tp - p.ir) / p.arrastar); x = a.x + a.w * k; y = a.y + a.h * k; }
          else if (a.texto) { x = a.tx + a.tw * clamp01((tp - p.ir - p.arrastar) / p.digitar); y = a.ty + a.tam * 0.6; }
          else { x = a.x + a.w; y = a.y + a.h; }
          c.vx = (x - c.x) / q; c.vy = (y - c.y) / q; c.x = x; c.y = y;
        } else if (tRevelar) { // vão embora para a direita, rumo ao próximo cartão
          const freio = 0.9 ** q;
          c.vx = Math.max(c.vx * freio, 0) + 22 * (1 - freio); c.vy *= freio; c.x += c.vx * q; c.y += c.vy * q;
        } else { // sem peça: voam juntos perto do meio do cartão, sem se encostar
          c.fase += 0.04 * q;
          const ax = W * 0.5 + Math.cos(c.fase) * W * 0.18, ay = H * 0.5 + Math.sin(c.fase * 1.3) * H * 0.2;
          c.vx += (ax - c.x) * 0.012 * q; c.vy += (ay - c.y) * 0.012 * q;
          for (let j = 0; j < n; j++) {
            if (j === i) continue;
            const dx = c.x - cursores[j].x, dy = c.y - cursores[j].y, d2 = dx * dx + dy * dy;
            if (d2 < 400 && d2 > 0.01) { c.vx += (dx / d2) * 3 * q; c.vy += (dy / d2) * 3 * q; }
          }
          c.vx *= 0.88 ** q; c.vy *= 0.88 ** q; c.x += c.vx * q; c.y += c.vy * q;
        }
        g.globalAlpha = 1 - sumir;
        seta(g, c.x, c.y, c.cor);
      }
      g.globalAlpha = 1;

      if (!tRevelar && (pendentes === 0 || t > LIMITE)) { tRevelar = agora; mostrar(); }
      if (tRevelar && sumir >= 1) return encerrar();
      raf = win.requestAnimationFrame(quadro);
    };
    raf = win.requestAnimationFrame(quadro);
  }, atraso);
  return encerrar;
}
