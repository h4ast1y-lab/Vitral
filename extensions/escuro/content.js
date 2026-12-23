// Escuro do Vitral na página. Roda antes do site desenhar (document_start) só nos sites ligados.
// Põe um fundo escuro na hora (sem "piscar" branco) e depois troca as cores de todas as folhas de
// estilo do site pelo motor (motor.js). Sites com tema próprio (temas/*.js) ganham esse tema por cima.
// As partes isoladas da página (shadow DOM), aonde as folhas de fora não chegam, recebem a sua troca.
/* global EscuroMotor, EscuroTemas, XPCNativeWrapper, exportFunction */
(() => {
  'use strict';
  if (window.__vitralEscuro) { window.__vitralEscuro.ligar(); return; }

  const M = EscuroMotor;
  const host = location.hostname;
  const tema = Object.values(globalThis.EscuroTemas || {}).find((t) => t.dominios.some((d) => host === d || host.endsWith(`.${d}`)));
  const opcoes = { variaveis: tema ? tema.variaveis : true };

  const BASE = `:root { color-scheme: dark !important; }
html { background-color: #141416 !important; }
html, body { color: #e3e1ea; }
:where(a:link) { color: #8ab4f8; }
:where(a:visited) { color: #c3a6f5; }
:where(input, textarea, select, button) { color-scheme: dark; }
/* Quadro de outro site (login do Google, vídeos): sem isto o Firefox pinta um fundo branco em volta. */
iframe { color-scheme: light; }
::-moz-selection { background-color: rgba(122, 162, 247, .45); color: inherit; }`;
  // Numa parte isolada o resto da base chega por herança. O !important é para os componentes que
  // recomeçam do zero (:host { all: initial }): sem ele os campos deles voltariam a ser claros.
  const BASE_SOMBRA = ':host { color-scheme: dark !important; } iframe { color-scheme: light; }';

  let ligado = false;
  const estilos = { base: null, tema: null, troca: null, attrs: null };
  let folhas = new WeakMap(); // CSSStyleSheet -> { estado, css } (só refaz a folha que mudou)
  const externas = new Map(); // endereço -> css trocado (folhas de outro domínio, lidas pela extensão)
  let observador = null;
  let relogio = 0;
  let pendente = 0;
  const sujas = new Set(); // o que falta refazer: o documento e as partes isoladas que mudaram

  function estilo(id, css) {
    let el = estilos[id];
    if (!el || !el.isConnected) {
      el = document.createElement('style');
      el.dataset.escuroVitral = id;
      estilos[id] = el;
    }
    if (el.textContent !== css) el.textContent = css;
    return el;
  }
  // Sempre por último no documento (depois até do <body>): assim vence as regras do site com a mesma
  // força, inclusive os <style> que o site põe no meio da página. Só mexe se saiu do lugar: mover um
  // <style> faz o navegador ler e pintar tudo de novo.
  function ordenar() {
    const pai = document.documentElement;
    const nossos = [estilos.base, estilos.troca, estilos.attrs, estilos.tema].filter(Boolean);
    let el = pai.lastElementChild;
    let certo = true;
    for (let i = nossos.length - 1; i >= 0 && certo; i--) { certo = el === nossos[i]; el = el && el.previousElementSibling; }
    if (!certo) pai.append(...nossos);
  }
  // Listas da página (styleSheets, cssRules, NodeList) vistas pela extensão não aceitam for…of no
  // Firefox: copia para um array comum pelo índice.
  const lista = (l) => {
    const out = [];
    if (!l) return out;
    for (let i = 0; i < l.length; i++) out.push(l[i]);
    return out;
  };
  const nosso = (node) => !!(node && node.dataset && node.dataset.escuroVitral);

  // ---------- folhas adotadas (adoptedStyleSheets) ----------
  // O Firefox não mostra essas folhas à extensão: só pelo objeto da própria página (wrappedJSObject).
  // Cada folha volta protegida (XPCNativeWrapper), como tudo o que a extensão lê da página.
  const daPagina = (o) => o.wrappedJSObject || o;
  const protegida = (s) => (typeof XPCNativeWrapper === 'function' ? XPCNativeWrapper(s) : s);
  const nossas = new WeakSet(); // as folhas escuras que o Escuro adotou
  const adotadas = (raiz) => { try { return lista(daPagina(raiz).adoptedStyleSheets).map(protegida); } catch { return []; } };
  function adotar(raiz, quais) {
    const novas = new (daPagina(window).Array)();
    for (const s of quais) novas.push(s);
    daPagina(raiz).adoptedStyleSheets = novas;
  }
  // Uma folha escura para cada texto: os mil botões iguais de um site usam todos a mesma.
  let escuras = new Map();
  function folhaEscura(css) {
    let s = escuras.get(css);
    if (s) return s;
    const crua = new (daPagina(window).CSSStyleSheet)();
    crua.replaceSync(css);
    s = protegida(crua);
    nossas.add(s);
    if (escuras.size > 2000) escuras.clear(); // sites que inventam estilos sem parar
    escuras.set(css, s);
    return s;
  }
  // Deixa as escuras logo depois das folhas do site (assim vencem as regras com a mesma força). Não
  // mexe se já estão lá: trocar as folhas faz o navegador recalcular os estilos.
  const postas = new WeakMap(); // raiz -> as folhas escuras que ela tem
  const noLugar = (todas, quero) => quero.every((s, i) => s === todas[todas.length - quero.length + i])
    && todas.filter((s) => nossas.has(s)).length === quero.length;
  function porEscuras(raiz, todas, quero) {
    postas.set(raiz, quero);
    if (!noLugar(todas, quero)) adotar(raiz, [...todas.filter((s) => !nossas.has(s)), ...quero]);
  }

  // Texto de uma folha → css trocado (atalhos com var() guardados antes, ver motor.guardarAtalhos).
  const IMPORT_RE = /@import\s+(?:url\((?:"[^"]*"|'[^']*'|[^)]*)\)|"[^"]*"|'[^']*')[^;]*;/gi;
  function deTexto(texto, base) {
    const copia = new CSSStyleSheet();
    copia.replaceSync(M.guardarAtalhos(texto.replace(IMPORT_RE, ''), base));
    return M.regras(copia.cssRules, { ...opcoes });
  }
  // Baixa o arquivo da folha pela extensão (vem do cache do navegador) e troca pelo texto.
  function baixar(url, guardar) {
    browser.runtime.sendMessage({ tipo: 'css', url }).then((texto) => {
      if (!texto) return;
      guardar(deTexto(texto, url));
      for (const raiz of sombras) sujas.add(raiz);
      agendar();
    }).catch(() => {});
  }

  // Folha de outro domínio: o Firefox não deixa ler (ou devolve vazia); a extensão baixa o arquivo.
  function deFora(sheet) {
    try { return !!sheet.href && new URL(sheet.href, location.href).origin !== location.origin; } catch { return true; }
  }
  const mediaDe = (sheet) => (sheet.media && sheet.media.mediaText) || '';
  // Muda quando a folha muda: número de regras, media, ligada ou não.
  function estadoDe(sheet) {
    let n = -1;
    if (folhas.get(sheet)?.igual) n = 'igual';
    else try { if (!deFora(sheet)) n = sheet.cssRules.length; } catch { /* a página não deixa ler */ }
    return `${n}|${sheet.disabled ? 1 : 0}|${mediaDe(sheet)}|${sheet.href || ''}`;
  }
  // As regras valem só onde a folha original vale (print, "max-width: 600px"…).
  function lerFolha(sheet) {
    const css = regrasDa(sheet);
    const media = mediaDe(sheet);
    return css && media && media !== 'all' ? `@media ${media}{${css}}` : css;
  }
  // A folha escura de uma folha do site, lembrada junto com ela (procurar pelo texto inteiro pesa).
  function escuraDe(sheet) {
    const css = lerFolha(sheet);
    const memo = folhas.get(sheet);
    if (memo.texto !== css) { memo.texto = css; memo.escura = css ? folhaEscura(css) : null; }
    return memo.escura;
  }
  // Componentes repetidos trazem cada um o seu <style> com o mesmo texto. O Firefox guarda uma cópia só
  // para todos, até alguém pedir as regras (cssRules): aí cada um ganha a sua e a página pesa. Por isso
  // só os primeiros são lidos; se algum tiver regras além do texto (insertRule), todos são.
  const iguais = new Map(); // texto do <style> -> { n: regras no texto, css, vistas, varia }
  function textoDe(sheet) {
    const no = sheet.href ? null : sheet.ownerNode;
    return no && no.tagName === 'STYLE' ? no.textContent : '';
  }
  const deParte = (sheet) => !!sheet.ownerNode && sheet.ownerNode.getRootNode() !== document;
  function repetida(sheet) {
    const texto = deParte(sheet) && textoDe(sheet);
    const i = texto && iguais.get(texto);
    return i && !i.varia && i.vistas >= 5 ? i : null;
  }
  function contarRegras(texto) {
    const copia = new CSSStyleSheet();
    copia.replaceSync(texto);
    return copia.cssRules.length;
  }
  function regrasDa(sheet) {
    const memo = folhas.get(sheet);
    if (!memo) folhas.set(sheet, { igual: repetida(sheet) });
    const estado = estadoDe(sheet);
    if (memo && memo.estado === estado) return memo.fora ? externas.get(memo.fora) || '' : memo.css;
    const novo = { estado, css: '', igual: folhas.get(sheet).igual };
    folhas.set(sheet, novo);
    if (sheet.disabled) return '';
    if (novo.igual) { novo.css = novo.igual.css; return novo.css; }
    let regras;
    try { regras = deFora(sheet) ? null : sheet.cssRules; } catch { regras = null; }
    if (regras) {
      const texto = textoDe(sheet);
      let igual = null;
      if (texto && deParte(sheet)) {
        igual = iguais.get(texto);
        if (!igual) {
          if (iguais.size > 500) iguais.clear();
          iguais.set(texto, igual = { n: contarRegras(texto), css: null, vistas: 0, varia: false });
        }
        if (igual.n !== regras.length) igual.varia = true;
        igual.vistas++;
        if (!igual.varia && igual.css !== null) { novo.css = igual.css; return novo.css; }
      }
      const op = { ...opcoes };
      novo.css = M.regras(regras, op);
      // Algum atalho com var() se perdeu na leitura do navegador: troca pelo texto da folha.
      if (op.perdidos) {
        if (texto) {
          try { novo.css = deTexto(texto, location.href); } catch { /* fica a leitura normal */ }
        } else if (sheet.href) {
          baixar(sheet.href, (c) => { if (c) novo.css = c; });
        }
      }
      if (igual && !igual.varia) igual.css = novo.css;
      return novo.css;
    }
    // Folha de outro domínio que a página não deixa ler.
    const url = sheet.href;
    if (!url) return '';
    novo.fora = url;
    if (!externas.has(url)) {
      externas.set(url, '');
      baixar(url, (c) => externas.set(url, c));
    }
    return externas.get(url) || '';
  }

  // Cores escritas no próprio elemento (style="", bgcolor, fill de ícones SVG).
  let numero = 0;
  const numeros = new Map(); // troca -> número: elementos com as mesmas cores dividem a mesma regra
  let marcados = new WeakMap(); // elemento -> { id, chave, css } (só refaz o elemento que mudou)
  const corDeAtributo = (v) => (/^\s*(?:[0-9a-f]{6}|[0-9a-f]{3})\s*$/i.test(v) ? `#${v.trim()}` : v); // bgcolor="ffffff"
  function atributos(raiz) {
    const css = new Set();
    const achados = raiz.querySelectorAll('[data-escuro-vitral-id], [style*="--"], [style*="color"], [style*="background"], [style*="border"], [style*="fill"], [style*="shadow"], [bgcolor], font[color], svg [fill], svg [stroke], [text], [link]');
    let i = 0;
    for (const el of lista(achados)) {
      if (++i > 4000) break;
      const bg = el.getAttribute('bgcolor');
      const fc = el.tagName === 'FONT' ? el.getAttribute('color') : el.tagName === 'BODY' ? el.getAttribute('text') : null;
      const fill = el.getAttribute('fill');
      const stroke = el.getAttribute('stroke');
      const chave = [el.getAttribute('style'), bg, fc, fill, stroke].join('\n');
      let m = marcados.get(el);
      if (m && m.chave === chave) { css.add(m.css); continue; }
      if (!m) { m = { id: el.getAttribute('data-escuro-vitral-id') || '' }; marcados.set(el, m); } // cópia feita pelo site traz o número
      m.chave = chave;
      const d = el.style && el.style.length ? M.declaracoes(el.style, { ...opcoes, forcar: true }) : '';
      // Atributos de cor são o que há de mais fraco: qualquer regra do site vence. :where() mantém assim.
      let a = '';
      if (bg) a += `background-color:${M.valor(corDeAtributo(bg), 'fundo')};`;
      if (fc) a += `color:${M.valor(corDeAtributo(fc), 'texto')};`;
      if (el instanceof SVGElement) {
        for (const [nome, v] of [['fill', fill], ['stroke', stroke]]) {
          if (!v || /^\s*(none|currentcolor|url|inherit|transparent)/i.test(v)) continue;
          const nv = M.valor(v, 'texto');
          if (nv !== v) a += `${nome}:${nv};`;
        }
      }
      const troca = d || a ? `${d}|${a}` : '';
      let id = troca && numeros.get(troca);
      if (troca && !id) {
        if (numeros.size > 5000) numeros.clear(); // cores que o site anima sem parar
        numeros.set(troca, id = String(++numero));
      }
      if (id !== m.id) {
        m.id = id;
        if (id) el.setAttribute('data-escuro-vitral-id', id); else el.removeAttribute('data-escuro-vitral-id');
      }
      const alvo = `[data-escuro-vitral-id="${id}"]`;
      m.css = (d ? `${alvo}{${d}}` : '') + (a ? `:where(${alvo}){${a}}` : '');
      css.add(m.css);
    }
    return [...css].join('');
  }

  const folhasDe = (raiz) => lista(raiz.styleSheets).filter((s) => !nosso(s.ownerNode));
  // Alguma folha do site mudou, chegou, ou o site trocou as adotadas (e tirou as nossas)?
  function mudou(raiz) {
    const todas = adotadas(raiz);
    return folhasDe(raiz).concat(todas.filter((s) => !nossas.has(s))).some((s) => !folhas.has(s) || folhas.get(s).estado !== estadoDe(s))
      || !noLugar(todas, postas.get(raiz) || []);
  }
  function pintarPagina() {
    estilo('troca', folhasDe(document).map(lerFolha).join(''));
    estilo('attrs', atributos(document));
    if (tema) estilo('tema', tema.css);
    ordenar();
    const todas = adotadas(document);
    porEscuras(document, todas, todas.filter((s) => !nossas.has(s)).map(escuraDe).filter(Boolean));
  }
  // Uma parte isolada só recebe folhas adotadas: nenhum elemento é posto no meio dos do site.
  function pintarSombra(raiz) {
    const todas = adotadas(raiz);
    const doSite = folhasDe(raiz).concat(todas.filter((s) => !nossas.has(s)));
    const attrs = atributos(raiz);
    porEscuras(raiz, todas, [folhaEscura(BASE_SOMBRA), ...doSite.map(escuraDe), attrs && folhaEscura(attrs)].filter(Boolean));
  }
  function pintar(raiz) {
    try {
      if (raiz === document) pintarPagina(); else pintarSombra(raiz);
    } catch (err) { console.warn('Escuro do Vitral:', err); } // uma parte estranha não impede as outras
  }
  function aplicar() {
    clearTimeout(pendente);
    pendente = 0;
    if (!ligado) return;
    const agora = [...sujas];
    sujas.clear();
    for (const raiz of agora) if (raiz === document || sombras.has(raiz)) pintar(raiz);
  }
  function agendar(ms = 120, raiz = document) {
    sujas.add(raiz);
    if (!pendente) pendente = setTimeout(aplicar, ms);
  }

  // ---------- partes isoladas (shadow DOM) ----------
  const sombras = new Set(); // ShadowRoot na página, com a troca feita
  const indefinidos = new Set(); // elementos próprios do site que ainda não foram definidos por ele
  const rever = new Map(); // elemento novo que ainda pode ganhar uma -> quantas vezes conferir
  const OBSERVA = { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'bgcolor', 'fill', 'stroke'] };
  // Só estes elementos podem ter uma parte isolada feita pelo site (vídeos e campos têm a do navegador).
  const HOSPEDA = /-|^(?:article|aside|blockquote|body|div|footer|h[1-6]|header|main|nav|p|section|span)$/;
  // No Firefox a extensão enxerga também as fechadas (mode: 'closed').
  const sombraDe = (el) => ('openOrClosedShadowRoot' in el ? el.openOrClosedShadowRoot : el.shadowRoot);
  // Procura partes isoladas em "no" e no que há dentro dele. vistos: o que já foi conferido nesta leva.
  function achar(no, vistos = null) {
    if (no.nodeType === 1) conferir(no, vistos);
    if (!no.firstElementChild) return;
    const anda = document.createTreeWalker(no, NodeFilter.SHOW_ELEMENT);
    while (anda.nextNode()) conferir(anda.currentNode, vistos);
  }
  function conferir(el, vistos) {
    if (vistos) { if (vistos.has(el)) return; vistos.add(el); }
    const nome = el.localName;
    if (!HOSPEDA.test(nome)) return;
    const raiz = sombraDe(el);
    if (raiz) entrar(raiz);
    else if (nome.includes('-') && !el.matches(':defined')) { indefinidos.add(el); avisarDefinido(nome); } else {
      rever.set(el, 3);
      if (!cedo) cedo = setTimeout(() => { cedo = 0; aosPoucos(conferirNovos); }, 150);
    }
  }
  let cedo = 0;
  // Assim que o site define um elemento próprio, as partes dele escurecem antes de serem desenhadas.
  const avisados = new Set();
  function avisarDefinido(nome) {
    if (avisados.has(nome)) return;
    avisados.add(nome);
    const f = () => { if (ligado) for (const el of [...indefinidos]) if (el.localName === nome) definido(el); };
    try { daPagina(window).customElements.whenDefined(nome).then(typeof exportFunction === 'function' ? exportFunction(f, window) : f); } catch { /* fica para a ronda */ }
  }
  function definido(el) {
    if (el.isConnected && !el.matches(':defined')) return;
    indefinidos.delete(el);
    if (el.isConnected) achar(el);
  }
  function entrar(raiz) {
    if (sombras.has(raiz)) return;
    sombras.add(raiz);
    observador.observe(raiz, OBSERVA);
    raiz.addEventListener('load', carregou, true);
    achar(raiz);
    pintar(raiz); // na hora: ainda não foi desenhada, então não pisca branco
  }
  // O navegador não avisa quando uma parte isolada nasce num elemento que já estava na página: o que
  // entrou há pouco é conferido de novo.
  function* conferirNovos() {
    for (const [el, vezes] of rever) {
      if (vezes > 1) rever.set(el, vezes - 1); else rever.delete(el);
      const raiz = sombraDe(el);
      if (raiz && el.isConnected) { rever.delete(el); entrar(raiz); }
      yield;
    }
    for (const el of indefinidos) { definido(el); yield; }
  }
  function* conferirSombras() {
    for (const raiz of sombras) {
      if (!raiz.isConnected) soltar(raiz); // se o site a puser de volta, ela é refeita ao entrar
      else if (mudou(raiz)) agendar(120, raiz);
      yield;
    }
  }
  // Nas folgas do navegador, um pouco por vez: conferir milhares de partes de uma vez travaria a página.
  const andando = new Set();
  function aosPoucos(tarefa) {
    if (andando.has(tarefa)) return;
    andando.add(tarefa);
    const passos = tarefa();
    const vai = (prazo) => {
      for (let n = 1; ligado && !passos.next().done; n++) {
        if (n % 20 === 0 && prazo.timeRemaining() < 1) { requestIdleCallback(vai, { timeout: 500 }); return; }
      }
      andando.delete(tarefa);
    };
    requestIdleCallback(vai, { timeout: 500 });
  }
  function soltar(raiz) {
    sombras.delete(raiz);
    raiz.removeEventListener('load', carregou, true);
    try { if (adotadas(raiz).some((s) => nossas.has(s))) adotar(raiz, adotadas(raiz).filter((s) => !nossas.has(s))); } catch { /* o site travou as folhas dela */ }
  }

  const INTERESSA = 'style, link, [style], [bgcolor], font[color], svg, svg *, [data-escuro-vitral-id]';
  // Só posição ou tamanho mudando em style="" (animações do site) não tem cor para trocar.
  const semCor = (el) => !marcados.get(el)?.id && !/color|background|border|fill|stroke|shadow|outline|--/i.test(el.getAttribute('style') || '');
  function ligar() {
    if (ligado) return;
    ligado = true;
    estilo('base', BASE);
    if (tema) estilo('tema', tema.css);
    ordenar();
    observador = new MutationObserver((muds) => {
      const vistos = new Set();
      for (const m of muds) {
        const raiz = m.target.getRootNode();
        const falta = () => !sujas.has(raiz) && (raiz === document || sombras.has(raiz));
        if (m.type === 'attributes') {
          if (falta() && !nosso(m.target) && !(m.attributeName === 'style' && semCor(m.target))) agendar(250, raiz);
          continue;
        }
        for (const n of lista(m.addedNodes)) {
          if (n.nodeType !== 1 || nosso(n)) continue;
          if (!vistos.has(n)) achar(n, vistos);
          if (falta() && (n.matches(INTERESSA) || n.querySelector(INTERESSA))) agendar(120, raiz);
        }
      }
    });
    observador.observe(document.documentElement, OBSERVA);
    // CSS-in-JS acrescenta regras sem criar elementos: confere as folhas de vez em quando.
    relogio = setInterval(() => {
      if (document.hidden) return;
      if (mudou(document)) agendar();
      aosPoucos(conferirNovos);
      aosPoucos(conferirSombras);
    }, 1200);
    tudo();
  }
  function tudo() {
    if (!ligado) return;
    achar(document.documentElement);
    sujas.add(document);
    aplicar();
  }
  function carregou(e) {
    if (ligado && e.target && e.target.tagName === 'LINK') agendar(120, e.target.getRootNode());
  }
  // Uma vez só por página, mesmo que o modo escuro seja ligado e desligado várias vezes.
  document.addEventListener('load', carregou, true);
  document.addEventListener('DOMContentLoaded', tudo, { once: true });
  window.addEventListener('load', () => { if (ligado) agendar(); }, { once: true });
  function desligar() {
    if (!ligado) return;
    ligado = false;
    observador?.disconnect();
    clearInterval(relogio);
    clearTimeout(pendente);
    clearTimeout(cedo);
    pendente = cedo = 0;
    for (const k of Object.keys(estilos)) { estilos[k]?.remove(); estilos[k] = null; }
    for (const raiz of [document, ...sombras]) {
      for (const el of lista(raiz.querySelectorAll('[data-escuro-vitral-id]'))) el.removeAttribute('data-escuro-vitral-id');
      soltar(raiz);
    }
    document.addEventListener('load', carregou, true); // o do documento fica, para quando ligar de novo
    for (const c of [sujas, indefinidos, avisados, rever, escuras, iguais, numeros]) c.clear();
    folhas = new WeakMap();
    marcados = new WeakMap();
  }

  window.__vitralEscuro = { ligar, desligar };
  browser.runtime.onMessage.addListener((msg) => {
    if (msg && msg.tipo === 'escuro') { if (msg.ligado) ligar(); else desligar(); }
  });
  ligar();
})();
