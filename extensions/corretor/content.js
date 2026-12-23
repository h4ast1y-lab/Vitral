// Corretor do Vitral na página: acompanha o campo onde você escreve (caixa de texto ou editor como o
// do WhatsApp), manda o texto para o fundo da extensão revisar e sublinha os erros por cima do campo,
// sem mexer no que está escrito. Clicar numa palavra sublinhada abre as sugestões.
(() => {
  'use strict';
  if (window.__vitralCorretor) return;
  window.__vitralCorretor = true;

  const host = location.hostname || 'local';
  let config = null;
  const ativo = () => !!config && config.ligado && config.sites[host] !== false;

  const LIMITE = 40000; // textos maiores que isso não são revisados (editores de código, documentos enormes)
  const ESPERA = 380; // ms depois da última tecla
  const TIPOS_INPUT = new Set(['', 'text']);
  const BLOCO = /^(?:DIV|P|LI|H[1-6]|BLOCKQUOTE|PRE|TR|TD|SECTION|ARTICLE|UL|OL|TABLE|HEADER|FOOTER|FIGURE|DD|DT)$/;
  const NOMES = { ortografia: 'Ortografia', gramatica: 'Gramática', pontuacao: 'Pontuação', estilo: 'Estilo', maiusculas: 'Maiúsculas' };

  const nossos = new WeakSet(); // campos em que o Vitral desligou o corretor nativo (spellcheck)
  const campos = new Map();

  // ---------- camada por cima da página ----------
  // Janelas do site (<dialog>, popover, tela cheia) são desenhadas acima de tudo o que está na página,
  // qualquer que seja o z-index. A camada também sobe para lá (popover): uma para a página e uma para
  // cada janela com campos, logo acima dela e abaixo das que abrirem depois.
  const acima = (n) => n.openOrClosedAssignedSlot || n.assignedSlot || n.parentElement || n.getRootNode().host || null;
  const JANELA = [':modal', ':popover-open', ':fullscreen'].filter((s) => { try { document.createElement('p').matches(s); return true; } catch { return false; } }).join();
  function janelaDe(n) {
    while (n && !(JANELA && n.matches(JANELA))) n = acima(n);
    return n || null;
  }
  const corpo = () => document.body || document.documentElement;
  function novaRaiz(casa) {
    const r = document.createElement('vitral-corretor');
    r.setAttribute('popover', 'manual');
    casa.appendChild(r);
    return r;
  }
  function erguer(r) {
    try { if (r.matches(':popover-open')) r.hidePopover(); r.showPopover(); } catch { /* sem popover: fica o z-index */ }
  }
  const raizes = new Map(); // janela do site (null: a própria página) -> camada dos campos dela
  function raiz(janela) {
    let r = raizes.get(janela);
    if (r && r.isConnected) return r;
    r = novaRaiz(corpo());
    raizes.set(janela, r);
    erguer(r);
    return r;
  }
  function varrer() {
    for (const [janela, r] of raizes) if (!r.firstElementChild) { r.remove(); raizes.delete(janela); }
  }

  // ---------- quais campos ----------
  function editorDe(node) {
    if (!node || node.nodeType !== 1) return null;
    if (node.closest?.('vitral-corretor')) return null;
    if (node.tagName === 'TEXTAREA') return node.readOnly || node.disabled ? null : node;
    if (node.tagName === 'INPUT') return TIPOS_INPUT.has((node.getAttribute('type') || '').toLowerCase()) && !node.readOnly && !node.disabled ? node : null;
    if (!node.isContentEditable) return null;
    let el = node;
    while (el.parentElement && el.parentElement.isContentEditable) el = el.parentElement;
    return el;
  }
  // O site pediu para não corrigir (editores de código, campos de senha disfarçados).
  const recusado = (el) => !nossos.has(el) && el.getAttribute('spellcheck') === 'false';

  // ---------- texto do editor (contenteditable) com mapa para o DOM ----------
  function lerEditor(root) {
    let texto = '';
    const segs = [];
    const fimDeLinha = () => { if (texto && !texto.endsWith('\n')) texto += '\n'; };
    const walk = (node) => {
      for (let n = node.firstChild; n; n = n.nextSibling) {
        if (texto.length > LIMITE) return;
        if (n.nodeType === 3) {
          if (n.data) { segs.push({ node: n, ini: texto.length, fim: texto.length + n.data.length }); texto += n.data; }
        } else if (n.nodeType === 1) {
          const tag = n.tagName;
          if (tag === 'BR') { texto += '\n'; continue; }
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'VITRAL-CORRETOR') continue;
          if (tag === 'IMG' || n.getAttribute('contenteditable') === 'false') { texto += '\uFFFC'; continue; }
          const bloco = BLOCO.test(tag);
          if (bloco) fimDeLinha();
          walk(n);
          if (bloco) fimDeLinha();
        }
      }
    };
    walk(root);
    return { texto, segs };
  }
  function pontoNoTexto(segs, pos, fim) {
    for (const s of segs) {
      if (pos > s.ini && pos < s.fim) return [s.node, pos - s.ini];
      if (pos === s.ini && !fim) return [s.node, 0];
      if (pos === s.fim && fim) return [s.node, s.fim - s.ini];
    }
    for (const s of segs) if (pos >= s.ini && pos <= s.fim) return [s.node, pos - s.ini];
    return null;
  }
  function intervalo(segs, a, b) {
    const p = pontoNoTexto(segs, a, false);
    const q = pontoNoTexto(segs, b, true);
    if (!p || !q) return null;
    const r = document.createRange();
    try { r.setStart(p[0], p[1]); r.setEnd(q[0], q[1]); } catch { return null; }
    return r;
  }
  function deslocamento(segs, node, off) {
    if (node && node.nodeType === 3) {
      const s = segs.find((x) => x.node === node);
      return s ? s.ini + Math.min(off, s.fim - s.ini) : -1;
    }
    if (!node) return -1;
    const filho = node.childNodes[off];
    for (const s of segs) {
      if (!filho) { if (node.contains(s.node)) continue; }
      else if (filho === s.node || filho.contains(s.node) || (filho.compareDocumentPosition(s.node) & Node.DOCUMENT_POSITION_FOLLOWING)) return s.ini;
    }
    const dentro = segs.filter((s) => node.contains(s.node));
    return dentro.length ? dentro[dentro.length - 1].fim : -1;
  }

  // Quem corta o campo na tela (caixas com rolagem ou "overflow: hidden" em volta dele): o sublinhado
  // de uma linha rolada para fora não pode aparecer por cima do resto da página.
  function recortes(el) {
    const out = [];
    const janela = janelaDe(el); // o que está em volta da janela não a corta
    let pos = getComputedStyle(el).position;
    for (let n = el; n !== janela && pos !== 'fixed';) {
      n = acima(n);
      if (!n) break;
      const cs = getComputedStyle(n);
      if (pos === 'absolute' && cs.position === 'static') continue;
      if (n !== document.body && n !== document.documentElement && (cs.overflowX !== 'visible' || cs.overflowY !== 'visible')) out.push(n);
      pos = cs.position;
    }
    return out;
  }
  const aparece = (el) => !el.checkVisibility || el.checkVisibility({ opacityProperty: true, visibilityProperty: true, checkOpacity: true, checkVisibilityCSS: true });

  // Tapado por outra coisa (um aviso, uma janela do site): cinco pontos do campo, e em todos eles o que
  // está na frente não é o campo, nem algo dentro ou em volta dele.
  function tapado(el, v) {
    const volta = new Set();
    const arvores = new Set();
    for (let n = el; n; n = acima(n)) { volta.add(n); arvores.add(n.getRootNode()); }
    const dx = Math.min(6, (v.r - v.l) / 4);
    const dy = Math.min(6, (v.b - v.t) / 4);
    let vistos = 0;
    for (const [x, y] of [[(v.l + v.r) / 2, (v.t + v.b) / 2], [v.l + dx, v.t + dy], [v.r - dx, v.t + dy], [v.l + dx, v.b - dy], [v.r - dx, v.b - dy]]) {
      if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) continue;
      vistos++;
      let livre = true;
      for (const a of arvores) {
        const n = a.elementFromPoint(x, y);
        if (n && !volta.has(n) && !el.contains(n) && !n.closest('vitral-corretor')) livre = false;
      }
      if (livre) return false;
    }
    return vistos > 0;
  }

  // ---------- campo acompanhado ----------
  class Campo {
    constructor(el) {
      this.el = el;
      this.editor = !(el.tagName === 'TEXTAREA' || el.tagName === 'INPUT');
      this.texto = '';
      this.segs = [];
      this.problemas = [];
      this.ignorados = new Set();
      this.versao = 0;
      this.timer = 0;
      this.camada = document.createElement('vitral-corretor-camada');
      this.abrigar();
      if (!this.editor) {
        this.espelho = document.createElement('vitral-corretor-espelho');
        this.camada.appendChild(this.espelho);
      }
      this.marcas = [];
      this.onInput = () => this.mudou();
      this.onScroll = () => desenharTudo();
      this.onCaret = (e) => {
        if (e.type === 'click') this.dispensado = null;
        // Soltar o Esc que fechou o cartão (ou um Shift, Ctrl, Alt) não é andar pelo texto.
        else if (/^(?:Escape|Shift|Control|Alt|AltGraph|Meta|CapsLock)$/.test(e.key)) return;
        setTimeout(() => this.cursor(), 0);
      };
      el.addEventListener('input', this.onInput);
      el.addEventListener('scroll', this.onScroll, { passive: true });
      el.addEventListener('click', this.onCaret);
      el.addEventListener('keyup', this.onCaret);
      // Tira o sublinhado nativo (o LibreWolf só traz dicionário em inglês e marcaria tudo).
      this.nativo = el.getAttribute('spellcheck');
      if (el.spellcheck !== false) { nossos.add(el); el.spellcheck = false; }
      this.cortes = recortes(el);
      this.texto = this.ler();
      this.revisar(0);
    }
    destruir() {
      clearTimeout(this.timer);
      this.el.removeEventListener('input', this.onInput);
      this.el.removeEventListener('scroll', this.onScroll);
      this.el.removeEventListener('click', this.onCaret);
      this.el.removeEventListener('keyup', this.onCaret);
      if (nossos.has(this.el)) {
        if (this.nativo === null) this.el.removeAttribute('spellcheck'); else this.el.setAttribute('spellcheck', this.nativo);
        nossos.delete(this.el);
      }
      this.camada.remove();
      varrer();
      if (cartao.campo === this) fecharCartao();
      campos.delete(this.el);
    }
    // Põe os sublinhados na camada da janela em que o campo está agora.
    abrigar() {
      const r = raiz(janelaDe(this.el));
      if (this.camada.parentNode !== r) r.appendChild(this.camada);
    }
    ler() {
      if (this.editor) {
        const { texto, segs } = lerEditor(this.el);
        this.segs = segs;
        return texto;
      }
      return this.el.value;
    }
    // O site pode trocar o texto sem avisar (limpar a caixa ao enviar, abrir outra conversa).
    conferir() {
      if (!this.el.isConnected) return;
      this.abrigar();
      this.cortes = recortes(this.el);
      const { v } = this.area();
      const foco = this.el.getRootNode().activeElement;
      this.tapado = !!v && foco !== this.el && !this.el.contains(foco) && tapado(this.el, v);
      if (this.ler() !== this.texto) this.mudou();
    }
    // Enquanto a pessoa digita, os sublinhados depois do trecho mudado andam junto; os do trecho somem.
    mudou() {
      const novo = this.ler();
      const velho = this.texto;
      if (novo === velho) { desenharTudo(); return; }
      this.dispensado = null;
      let p = 0;
      while (p < velho.length && p < novo.length && velho[p] === novo[p]) p++;
      let s = 0;
      while (s < velho.length - p && s < novo.length - p && velho[velho.length - 1 - s] === novo[novo.length - 1 - s]) s++;
      const fimVelho = velho.length - s;
      const delta = novo.length - velho.length;
      this.problemas = this.problemas.filter((i) => i.fim < p || i.inicio > fimVelho);
      for (const i of this.problemas) if (i.inicio > fimVelho) { i.inicio += delta; i.fim += delta; }
      this.texto = novo;
      if (cartao.campo === this) fecharCartao();
      desenharTudo();
      this.revisar(ESPERA);
    }
    revisar(espera) {
      clearTimeout(this.timer);
      this.timer = setTimeout(async () => {
        const texto = this.ler();
        if (texto !== this.texto) { this.mudou(); return; }
        const v = ++this.versao;
        if (!texto.trim() || texto.length > LIMITE) { this.problemas = []; desenharTudo(); return; }
        let lista = [];
        try { lista = await browser.runtime.sendMessage({ tipo: 'revisar', texto }); } catch { return; }
        if (v !== this.versao || !this.el.isConnected) return;
        if (this.ler() !== texto) return; // mudou enquanto revisava: vem outra revisão
        // O que já estava marcado continua sendo o mesmo objeto: um cartão aberto não fecha por causa da revisão.
        const antes = new Map(this.problemas.map((i) => [`${i.regra}:${i.inicio}:${i.fim}`, i]));
        this.problemas = (lista || []).filter((i) => !this.ignorados.has(chave(i, texto))).map((i) => {
          const velho = antes.get(`${i.regra}:${i.inicio}:${i.fim}`);
          return velho ? Object.assign(velho, i, { sugestoes: i.sugestoes || velho.sugestoes }) : i;
        });
        desenharTudo();
      }, espera);
    }
    // Retângulos (na tela) de cada trecho com problema.
    retangulos() {
      const out = [];
      if (this.editor) {
        for (const p of this.problemas) {
          const r = intervalo(this.segs, p.inicio, p.fim);
          if (!r) continue;
          const rects = [...r.getClientRects()].filter((x) => x.width > 0.5);
          if (rects.length) out.push({ p, rects });
        }
        return out;
      }
      const esp = this.espelho;
      if (esp.__texto !== this.texto || esp.__n !== this.problemas.length || esp.__lista !== this.problemas) {
        esp.replaceChildren();
        let pos = 0;
        esp.__spans = [];
        for (const p of this.problemas) {
          if (p.inicio < pos) continue;
          esp.appendChild(document.createTextNode(this.texto.slice(pos, p.inicio)));
          const span = document.createElement('vitral-corretor-trecho');
          span.textContent = this.texto.slice(p.inicio, p.fim) || '\u200B';
          esp.appendChild(span);
          esp.__spans.push({ p, span });
          pos = p.fim;
        }
        esp.appendChild(document.createTextNode(`${this.texto.slice(pos)}\u200B`));
        esp.__texto = this.texto;
        esp.__lista = this.problemas;
        esp.__n = this.problemas.length;
      }
      esp.scrollTop = this.el.scrollTop;
      esp.scrollLeft = this.el.scrollLeft;
      for (const { p, span } of esp.__spans) {
        const rects = [...span.getClientRects()].filter((x) => x.width > 0.5);
        if (rects.length) out.push({ p, rects });
      }
      return out;
    }
    // O campo na tela (caixa) e a parte dele que não está cortada (v, nulo se não sobra nada).
    area() {
      const caixa = this.el.getBoundingClientRect();
      const v = { l: caixa.left, t: caixa.top, r: caixa.right, b: caixa.bottom };
      for (const n of this.cortes) {
        const q = n.getBoundingClientRect();
        v.l = Math.max(v.l, q.left); v.t = Math.max(v.t, q.top); v.r = Math.min(v.r, q.right); v.b = Math.min(v.b, q.bottom);
      }
      return { caixa, v: v.r > v.l && v.b > v.t && aparece(this.el) ? v : null };
    }
    desenhar() {
      if (!this.el.isConnected) { this.destruir(); return; }
      const { caixa, v } = this.area();
      this.visivel = ativo() && !this.tapado ? v : null;
      const c = this.camada.style;
      if (!this.visivel) { c.display = 'none'; return; }
      c.display = 'block';
      c.clipPath = this.cortes.length ? `inset(${v.t - caixa.top}px ${caixa.right - v.r}px ${caixa.bottom - v.b}px ${v.l - caixa.left}px)` : 'none';
      c.left = `${caixa.left}px`; c.top = `${caixa.top}px`; c.width = `${caixa.width}px`; c.height = `${caixa.height}px`;
      if (!this.editor) copiarEstilo(this.el, this.espelho, caixa);
      const lista = this.problemas.length ? this.retangulos() : [];
      let i = 0;
      for (const { p, rects } of lista) {
        for (const r of rects) {
          let m = this.marcas[i];
          if (!m) { m = document.createElement('vitral-corretor-marca'); this.camada.appendChild(m); this.marcas[i] = m; }
          m.dataset.tipo = p.tipo;
          const s = m.style;
          s.display = 'block';
          s.left = `${r.left - caixa.left}px`;
          s.top = `${r.bottom - caixa.top - 2}px`;
          s.width = `${r.width}px`;
          i++;
        }
      }
      for (; i < this.marcas.length; i++) this.marcas[i].style.display = 'none';
    }
    posCursor() {
      if (!this.editor) return this.el.selectionStart === this.el.selectionEnd ? this.el.selectionStart : -1;
      const sel = (this.el.getRootNode().getSelection?.() || document.getSelection());
      if (!sel || !sel.isCollapsed || !sel.focusNode || !this.el.contains(sel.focusNode)) return -1;
      this.ler();
      return deslocamento(this.segs, sel.focusNode, sel.focusOffset);
    }
    cursor() {
      const pos = this.posCursor();
      const p = pos < 0 ? null : this.problemas.find((x) => pos >= x.inicio && pos <= x.fim && x.fim > x.inicio);
      if (p !== this.dispensado) this.dispensado = null;
      if (p && (p === this.dispensado || (cartao.campo === this && cartao.p === p))) return;
      if (p) abrirCartao(this, p); else if (cartao.campo === this) fecharCartao();
    }
    // Troca o trecho pela sugestão do jeito que uma pessoa digitaria (o site percebe e o desfazer funciona).
    async trocar(p, novo) {
      const el = this.el;
      const atual = this.ler();
      if (atual.slice(p.inicio, p.fim) !== this.texto.slice(p.inicio, p.fim)) return;
      el.focus({ preventScroll: true });
      let ok = false;
      if (!this.editor) {
        el.setSelectionRange(p.inicio, p.fim);
        ok = novo ? document.execCommand('insertText', false, novo) : document.execCommand('delete');
        if (!ok) {
          el.setRangeText(novo, p.inicio, p.fim, 'end');
          el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText', data: novo }));
        }
      } else {
        const r = intervalo(this.segs, p.inicio, p.fim);
        if (!r) return;
        const sel = el.getRootNode().getSelection?.() || document.getSelection();
        sel.removeAllRanges();
        sel.addRange(r);
        // Editores como o do WhatsApp (Lexical) leem a seleção num evento à parte: espera um quadro.
        await new Promise((res) => requestAnimationFrame(() => setTimeout(res, 0)));
        ok = novo ? document.execCommand('insertText', false, novo) : document.execCommand('delete');
        if (!ok) {
          r.deleteContents();
          if (novo) r.insertNode(document.createTextNode(novo));
          el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText', data: novo }));
        }
      }
      this.mudou();
    }
  }
  const chave = (p, texto) => `${p.regra}:${texto.slice(p.inicio, p.fim).toLocaleLowerCase('pt-BR')}`;

  // Espelho invisível com a mesma letra, tamanho e quebra de linha da caixa de texto.
  const COPIAR = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontVariant', 'fontStretch', 'letterSpacing', 'wordSpacing',
    'textTransform', 'textIndent', 'lineHeight', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
    'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'boxSizing', 'tabSize', 'direction', 'textAlign'];
  function copiarEstilo(el, esp, caixa) {
    const cs = getComputedStyle(el);
    const s = esp.style;
    for (const k of COPIAR) s[k] = cs[k];
    s.borderStyle = 'solid';
    s.borderColor = 'transparent';
    s.boxSizing = 'border-box';
    s.width = `${caixa.width}px`;
    s.height = `${caixa.height}px`;
    if (el.tagName === 'INPUT') {
      s.whiteSpace = 'pre';
      const inner = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      s.lineHeight = `${Math.max(0, inner)}px`;
    } else {
      s.whiteSpace = /^(?:pre|nowrap)$/.test(cs.whiteSpace) ? cs.whiteSpace : 'pre-wrap'; // wrap="off" não quebra linha
      s.overflowWrap = cs.overflowWrap === 'normal' && cs.wordWrap !== 'break-word' ? 'break-word' : cs.overflowWrap;
      // A barra de rolagem come largura do texto: o espelho perde a mesma largura.
      const barra = el.offsetWidth - el.clientWidth - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth);
      s.paddingRight = `${parseFloat(cs.paddingRight) + Math.max(0, barra)}px`;
    }
  }

  let quadro = 0;
  function desenharTudo() {
    if (quadro) return;
    quadro = requestAnimationFrame(() => {
      quadro = 0;
      for (const c of [...campos.values()]) c.desenhar();
      if (cartao.campo) posicionarCartao();
    });
  }

  // ---------- cartão de sugestões ----------
  const cartao = { el: null, raiz: null, campo: null, p: null, sair: 0 };
  // Com uma janela aberta, o que está fora dela não recebe cliques (ou a fecha): o cartão entra na
  // janela do campo enquanto está aberto e depois sai de lá.
  function porCartao(campo) {
    clearTimeout(cartao.sair);
    const janela = janelaDe(acima(campo.el));
    const casa = janela && !janela.contains(corpo()) ? janela : corpo();
    if (cartao.campo && cartao.raiz?.isConnected && cartao.raiz.parentNode === casa) return;
    if (!cartao.raiz?.isConnected || cartao.raiz.parentNode !== casa) {
      cartao.raiz?.remove();
      cartao.raiz = novaRaiz(casa);
      cartao.el = document.createElement('vitral-corretor-cartao');
      cartao.raiz.appendChild(cartao.el);
      // Clicar no cartão não tira o foco do campo, e o site não vê um clique "fora" da janela dele.
      cartao.el.addEventListener('mousedown', (e) => e.preventDefault());
      for (const tipo of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick']) cartao.raiz.addEventListener(tipo, (e) => e.stopPropagation());
      vestir(cartao.raiz);
    }
    cartao.raiz.inert = false; // janelas feitas pelo site desligam o resto da página
    erguer(cartao.raiz);
  }
  // Dentro de uma parte isolada do site (shadow DOM) a folha da extensão não chega: o cartão leva a sua.
  let folha = null;
  async function vestir(r) {
    if (r.getRootNode() === document) return;
    r.style.display = 'none'; // só aparece vestido (a folha manda display: block !important)
    if (!folha) folha = browser.runtime.sendMessage({ tipo: 'estilo' }).catch(() => { folha = null; return ''; });
    const css = await folha;
    const s = document.createElement('style');
    s.textContent = css;
    r.prepend(s);
    if (cartao.raiz === r && cartao.campo) posicionarCartao();
  }
  function botao(texto, classe, acao) {
    const b = document.createElement('vitral-corretor-botao');
    b.className = classe;
    b.textContent = texto;
    b.setAttribute('role', 'button');
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); acao(); });
    return b;
  }
  async function abrirCartao(campo, p) {
    porCartao(campo);
    cartao.campo = campo;
    cartao.p = p;
    const el = cartao.el;
    el.dataset.tipo = p.tipo;
    const titulo = document.createElement('vitral-corretor-titulo');
    titulo.textContent = NOMES[p.tipo] || 'Revisão';
    const msg = document.createElement('vitral-corretor-msg');
    msg.textContent = p.msg;
    const sugs = document.createElement('vitral-corretor-sugestoes');
    const acoes = document.createElement('vitral-corretor-acoes');
    const preencher = (lista, texto = 'Sem sugestões.') => {
      sugs.replaceChildren();
      const itens = (lista || []).slice(0, 5);
      if (!itens.length) {
        const vazio = document.createElement('vitral-corretor-msg');
        vazio.className = 'vazio';
        vazio.textContent = texto;
        sugs.appendChild(vazio);
      }
      for (const s of itens) sugs.appendChild(botao(s === '' ? 'Apagar' : s.replace(/ $/, ' ␣').replace(/^ $/, '␣'), 'sug', () => { fecharCartao(); campo.trocar(p, s); }));
    };
    preencher(p.sugestoes, p.sugestoes ? undefined : 'Procurando sugestões…');
    if (!p.sugestoes) {
      browser.runtime.sendMessage({ tipo: 'sugerir', palavra: p.palavra }).then((lista) => {
        p.sugestoes = lista || [];
        if (cartao.p === p) { preencher(p.sugestoes); posicionarCartao(); }
      }).catch(() => { if (cartao.p === p) preencher([]); });
    }
    acoes.appendChild(botao('Ignorar', 'acao', () => {
      campo.ignorados.add(chave(p, campo.texto));
      campo.problemas = campo.problemas.filter((x) => x !== p);
      fecharCartao();
      desenharTudo();
    }));
    if (p.tipo === 'ortografia') {
      acoes.appendChild(botao('Adicionar ao dicionário', 'acao', () => {
        const w = p.palavra || campo.texto.slice(p.inicio, p.fim);
        browser.runtime.sendMessage({ tipo: 'adicionar', palavra: w }).catch(() => {});
        for (const c of campos.values()) c.problemas = c.problemas.filter((x) => !(x.tipo === 'ortografia' && c.texto.slice(x.inicio, x.fim) === w));
        fecharCartao();
        desenharTudo();
      }));
    } else {
      acoes.appendChild(botao('Desligar esta regra', 'acao', () => {
        browser.runtime.sendMessage({ tipo: 'desligarRegra', regra: p.regra }).catch(() => {});
        for (const c of campos.values()) c.problemas = c.problemas.filter((x) => x.regra !== p.regra);
        fecharCartao();
        desenharTudo();
      }));
    }
    el.replaceChildren(titulo, msg, sugs, acoes);
    posicionarCartao();
  }
  function posicionarCartao() {
    const { el, campo, p } = cartao;
    if (!el || !campo) return;
    if (!campo.problemas.includes(p) || !campo.el.isConnected) { fecharCartao(); return; }
    const item = campo.retangulos().find((x) => x.p === p);
    const r = item && item.rects[0];
    const v = campo.visivel;
    // Rolou para fora do campo: o cartão some e volta junto com a palavra.
    if (!r || !v || r.bottom < v.t || r.top > v.b || r.right < v.l || r.left > v.r) { el.classList.remove('aberto'); return; }
    const w = el.offsetWidth || 280;
    const h = el.offsetHeight || 120;
    let left = Math.min(Math.max(8, r.left), window.innerWidth - w - 8);
    let top = r.bottom + 6;
    if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 6);
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    el.classList.add('aberto');
  }
  function fecharCartao() {
    if (cartao.el) cartao.el.classList.remove('aberto');
    if (cartao.campo) {
      clearTimeout(cartao.sair);
      cartao.sair = setTimeout(() => { cartao.raiz?.remove(); cartao.raiz = cartao.el = null; }, 250); // depois da saída animada
    }
    cartao.campo = null;
    cartao.p = null;
  }
  const noCartao = (e) => {
    if (!cartao.campo) return false;
    if (e.composedPath().includes(cartao.el)) return true;
    const r = cartao.el.getBoundingClientRect(); // numa parte fechada do site o caminho do clique não aparece
    return cartao.el.classList.contains('aberto') && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  };

  // ---------- ligar nos campos ----------
  function acompanhar(node) {
    if (!ativo()) return;
    const el = editorDe(node);
    if (!el || recusado(el) || campos.has(el)) return;
    campos.set(el, new Campo(el));
  }
  // Foco, digitação ou clique: o campo pode ter ganhado foco antes de o corretor carregar (a caixa de
  // mensagem do WhatsApp já abre focada), então qualquer um desses serve para começar a acompanhar.
  for (const tipo of ['focusin', 'input', 'keydown', 'mousedown']) {
    document.addEventListener(tipo, (e) => acompanhar(e.composedPath()[0]), true);
  }
  // Esc fecha só o cartão: o site não recebe a tecla (no WhatsApp ela fecharia a conversa).
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !cartao.campo) return;
    cartao.campo.dispensado = cartao.p;
    fecharCartao();
    e.preventDefault();
    e.stopPropagation();
  }, true);
  document.addEventListener('mousedown', (e) => {
    if (cartao.campo && !noCartao(e) && !e.composedPath().includes(cartao.campo.el)) fecharCartao();
  }, true);
  function conferirTudo() {
    for (const c of campos.values()) c.conferir();
    varrer();
    desenharTudo();
  }
  // Janela do site que abriu (ou reabriu): a camada dela sobe de novo, senão ficaria por baixo.
  document.addEventListener('toggle', (e) => {
    if (!campos.size) return;
    if (e.newState === 'open') {
      if (raizes.has(e.target)) erguer(raizes.get(e.target));
      if (cartao.campo && e.target.contains(cartao.raiz) && e.target !== cartao.raiz) erguer(cartao.raiz);
    }
    conferirTudo();
  }, true);
  document.addEventListener('fullscreenchange', () => { if (campos.size) conferirTudo(); }, true);
  document.addEventListener('focusin', (e) => {
    const c = campos.get(editorDe(e.composedPath()[0]));
    if (c) { c.conferir(); desenharTudo(); }
  }, true);
  window.addEventListener('scroll', desenharTudo, { capture: true, passive: true });
  window.addEventListener('resize', desenharTudo, { passive: true });
  // O site pode mexer no layout sem rolar (abrir um painel, trocar de conversa): confere de vez em quando.
  setInterval(() => {
    if (campos.size && !document.hidden) conferirTudo();
  }, 700);

  function aplicarConfig(novo) {
    config = novo;
    if (!ativo()) { for (const c of [...campos.values()]) c.destruir(); return; }
    for (const c of campos.values()) c.revisar(0);
    let foco = document.activeElement;
    while (foco && foco.shadowRoot && foco.shadowRoot.activeElement) foco = foco.shadowRoot.activeElement;
    if (foco) acompanhar(foco);
  }
  browser.storage.local.get('config').then((r) => aplicarConfig(r.config || { ligado: true, sites: {} })).catch(() => {});
  browser.storage.onChanged.addListener((mud, area) => { if (area === 'local' && mud.config) aplicarConfig(mud.config.newValue || { ligado: true, sites: {} }); });
})();
