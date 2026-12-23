// .docx <-> HTML do Ateliê, para abrir e salvar arquivos do Word. Tudo local e sem bibliotecas: um .docx é
// um zip de XMLs. Cobre o que o editor tem: títulos, parágrafos, citações, listas, alinhamento, recuo,
// separador, links, negrito, itálico, sublinhado, tachado, fonte, tamanho, cor e realce.
// Imagens não entram; de tabelas vem só o texto. Os formatos por trecho são <span class="fmt"> com
// --ff (fonte), --fs (pontos), --cor e --re (realce) no style, como em atelie.js.
(function (raiz) {
  'use strict';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // O XML do Word não aceita caracteres de controle.
  const xml = (s) => esc(String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\u200b\ufffe\uffff]/g, ''));

  // ---------- zip ----------
  const TAB = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc32 = (b) => { let c = ~0; for (const x of b) c = TAB[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const passar = async (bytes, fluxo) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(fluxo)).arrayBuffer());
  async function zipar(arquivos) {
    const te = new TextEncoder(); const partes = []; const central = []; let pos = 0;
    for (const [nome, texto] of Object.entries(arquivos)) {
      const n = te.encode(nome); const cru = te.encode(texto); const comp = await passar(cru, new CompressionStream('deflate-raw'));
      const cab = (assinatura, extra) => {
        const v = new DataView(new ArrayBuffer(extra ? 46 : 30)); let o = 0;
        const u16 = (x) => { v.setUint16(o, x, true); o += 2; }; const u32 = (x) => { v.setUint32(o, x, true); o += 4; };
        u32(assinatura); if (extra) u16(20);
        u16(20); u16(0x800); u16(8); u16(0); u16(0x21); u32(crc32(cru)); u32(comp.length); u32(cru.length); u16(n.length); u16(0);
        if (extra) { u16(0); u16(0); u16(0); u32(0); u32(pos); }
        return new Uint8Array(v.buffer);
      };
      central.push(cab(0x02014b50, true), n);
      const local = cab(0x04034b50, false);
      partes.push(local, n, comp); pos += local.length + n.length + comp.length;
    }
    const tam = central.reduce((s, b) => s + b.length, 0); const q = Object.keys(arquivos).length;
    const fim = new DataView(new ArrayBuffer(22));
    fim.setUint32(0, 0x06054b50, true); fim.setUint16(8, q, true); fim.setUint16(10, q, true); fim.setUint32(12, tam, true); fim.setUint32(16, pos, true);
    return new Uint8Array(await new Blob([...partes, ...central, fim]).arrayBuffer());
  }
  const MAX = 80 * 1024 * 1024; // XML descomprimido: um arquivo maior que isso não é um texto
  function abrirZip(b) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength); let f = b.length - 22;
    while (f >= 0 && v.getUint32(f, true) !== 0x06054b50) f--;
    if (f < 0) throw new Error('não é um .docx');
    const lista = new Map(); let p = v.getUint32(f + 16, true);
    for (let i = v.getUint16(f + 10, true); i > 0 && v.getUint32(p, true) === 0x02014b50; i--) {
      const n = v.getUint16(p + 28, true);
      lista.set(new TextDecoder().decode(b.subarray(p + 46, p + 46 + n)), { metodo: v.getUint16(p + 10, true), comp: v.getUint32(p + 20, true), tam: v.getUint32(p + 24, true), pos: v.getUint32(p + 42, true) });
      p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    return async (nome) => {
      const e = lista.get(nome); if (!e) return null;
      if (e.tam > MAX) throw new Error('arquivo grande demais');
      const ini = e.pos + 30 + v.getUint16(e.pos + 26, true) + v.getUint16(e.pos + 28, true); const cru = b.subarray(ini, ini + e.comp);
      return new TextDecoder().decode(e.metodo === 8 ? await passar(cru, new DecompressionStream('deflate-raw')) : cru);
    };
  }

  // ---------- XML -> árvore { t: nome sem prefixo, a: atributos, c: filhos } (texto = string) ----------
  const solta = (s) => s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (m, d, h, n) => (n ? { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[n] ?? m : String.fromCodePoint(Math.min(0x10ffff, d ? +d : parseInt(h, 16)))));
  function lerXml(s) {
    const topo = { t: '', a: {}, c: [] }; const pilha = [topo];
    for (const m of String(s || '').matchAll(/<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g)) {
      const [, cdata, fecha, nome, atr, so, txt] = m; const pai = pilha[pilha.length - 1];
      if (txt !== undefined) pai.c.push(solta(txt));
      else if (cdata !== undefined) pai.c.push(cdata);
      else if (fecha) { if (pilha.length > 1) pilha.pop(); } else if (nome) {
        const no = { t: nome.replace(/^.*:/, ''), a: {}, c: [] };
        for (const x of atr.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) no.a[x[1].replace(/^.*:/, '')] = solta(x[2] ?? x[3]);
        pai.c.push(no); if (!so) pilha.push(no);
      }
    }
    return topo;
  }
  const f1 = (no, t) => (no ? no.c.find((x) => x.t === t) : undefined);
  const fs = (no, t) => (no ? no.c.filter((x) => x.t === t) : []);
  const val = (no, t) => f1(no, t)?.a.val;
  const ligado = (no, t) => { const x = f1(no, t); return x ? !/^(0|false|off|none)$/.test(x.a.val ?? '1') : undefined; };

  // ---------- .docx -> HTML ----------
  const REALCE = { yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', magenta: '#ff00ff', blue: '#0000ff', red: '#ff0000', darkBlue: '#000080', darkCyan: '#008080', darkGreen: '#008000', darkMagenta: '#800080', darkRed: '#800000', darkYellow: '#808000', darkGray: '#808080', lightGray: '#c0c0c0', black: '#000000', white: '#ffffff' };
  const corOk = (c) => (/^[\da-f]{6}$/i.test(c || '') ? `#${c.toLowerCase()}` : undefined);
  const fonteOk = (f) => String(f || '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 60) || undefined;
  async function docxToHtml(bytes) {
    const ler = abrirZip(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
    const doc = await ler('word/document.xml'); if (!doc) throw new Error('não é um .docx');
    const [sX, nX, rX, tX] = await Promise.all(['word/styles.xml', 'word/numbering.xml', 'word/_rels/document.xml.rels', 'word/theme/theme1.xml'].map(ler));
    const rels = Object.fromEntries(fs(f1(lerXml(rX), 'Relationships'), 'Relationship').map((r) => [r.a.Id, r.a.Target]));
    const esq = f1(f1(f1(lerXml(tX), 'theme'), 'themeElements'), 'fontScheme');
    const doTema = (n) => f1(f1(esq, /^major/.test(n) ? 'majorFont' : 'minorFont'), 'latin')?.a.typeface;

    // Propriedades de um trecho (rPr): só as que estão escritas ali.
    function props(r) {
      const o = {}; if (!r) return o;
      const por = (k, v) => { if (v !== undefined) o[k] = v; };
      por('b', ligado(r, 'b')); por('i', ligado(r, 'i')); por('u', ligado(r, 'u')); por('s', ligado(r, 'strike') ?? ligado(r, 'dstrike'));
      const rf = f1(r, 'rFonts')?.a; if (rf) por('ff', fonteOk(rf.asciiTheme ? doTema(rf.asciiTheme) : rf.ascii ?? rf.hAnsi));
      const sz = parseFloat(val(r, 'sz')); if (sz > 0) o.fs = sz / 2;
      const c = val(r, 'color'); if (c) o.cor = corOk(c) || null;
      const h = val(r, 'highlight'); const sh = f1(r, 'shd')?.a.fill;
      if (h) o.re = REALCE[h] || null; else if (sh) o.re = corOk(sh) || null;
      if (ligado(r, 'vanish')) o.oculto = true;
      return o;
    }
    const raizS = f1(lerXml(sX), 'styles'); const estilos = {}; let normal = null;
    for (const s of fs(raizS, 'style')) { estilos[s.a.styleId] = s; if (s.a.type === 'paragraph' && /^(1|true)$/.test(s.a.default || '')) normal = s.a.styleId; }
    const cadeia = (id) => { const l = []; for (let s = estilos[id]; s && !l.includes(s) && l.length < 20; s = estilos[val(s, 'basedOn')]) l.unshift(s); return l; };
    const rDe = (id) => Object.assign({}, ...cadeia(id).map((s) => props(f1(s, 'rPr'))));
    const padrao = { ...props(f1(f1(f1(raizS, 'docDefaults'), 'rPrDefault'), 'rPr')), ...rDe(normal) };
    const base = { ff: padrao.ff, fs: padrao.fs || 10, cor: padrao.cor || null, re: padrao.re || null };

    // Listas: numId + nível -> marcador ou número.
    const nr = f1(lerXml(nX), 'numbering');
    const abstratos = Object.fromEntries(fs(nr, 'abstractNum').map((a) => [a.a.abstractNumId, a]));
    const nums = Object.fromEntries(fs(nr, 'num').map((n) => [n.a.numId, n]));
    function nivel(numId, lv) {
      const n = nums[numId]; const acha = (x) => fs(x, 'lvl').find((l) => +l.a.ilvl === lv);
      const troca = fs(n, 'lvlOverride').find((o) => +o.a.ilvl === lv); const l = acha(troca) || acha(abstratos[val(n, 'abstractNumId')]);
      return { fmt: val(l, 'numFmt') || 'decimal', inicio: parseInt(val(troca, 'startOverride') ?? val(l, 'start') ?? '1', 10) || 1 };
    }

    const perdas = { imagens: 0, tabelas: 0, notas: 0 };
    function trecho(txt, p) {
      if (!txt || p.oculto) return '';
      const st = [];
      if (p.ff && p.ff !== base.ff) st.push(`--ff:'${p.ff}'`);
      if (p.fs && p.fs !== base.fs) st.push(`--fs:${p.fs}`);
      if (p.cor && p.cor !== base.cor) st.push(`--cor:${p.cor}`);
      if (p.re && p.re !== base.re) st.push(`--re:${p.re}`);
      let h = st.length && txt !== '<br>' ? `<span class="fmt" style="${esc(st.join(';'))}">${txt}</span>` : txt;
      if (p.s) h = `<s>${h}</s>`; if (p.u) h = `<u>${h}</u>`; if (p.i) h = `<em>${h}</em>`; if (p.b) h = `<strong>${h}</strong>`;
      return h;
    }
    // Junta trechos vizinhos com o mesmo formato (o Word corta a mesma frase em vários).
    function emLinha(no, herda, link) {
      const out = []; let campo = 0; // campo: dentro do código de um campo (ex.: PAGEREF), que não é texto
      const por = (txt, p) => { const u = out[out.length - 1]; const k = JSON.stringify(p); if (u && u.k === k && !u.html) u.txt += txt; else out.push({ txt, p, k }); };
      const anda = (x) => {
        for (const c of x.c) {
          if (typeof c === 'string') continue;
          if (c.t === 'r') {
            const rp = f1(c, 'rPr'); const p = { ...herda, ...(val(rp, 'rStyle') ? rDe(val(rp, 'rStyle')) : {}), ...props(rp) };
            if (link) { p.u = false; p.cor = null; }
            for (const e of c.c) {
              if (e.t === 'fldChar') { if (e.a.fldCharType === 'begin') campo++; else if (campo && e.a.fldCharType !== 'begin') campo--, campo = Math.max(0, campo); } else if (campo && e.t !== 'drawing') continue;
              else if (e.t === 't') por(esc(e.c.join('')), p);
              else if (e.t === 'tab') por('\u2003', p);
              else if (e.t === 'noBreakHyphen') por('\u2011', p);
              else if (e.t === 'br' || e.t === 'cr') { if (!/page|column/.test(e.a.type || '')) out.push({ html: '<br>' }); } else if (/^(drawing|pict|object|AlternateContent)$/.test(e.t)) perdas.imagens++;
              else if (/^(footnote|endnote)Reference$/.test(e.t)) perdas.notas++;
            }
          } else if (c.t === 'hyperlink') {
            const url = rels[c.a.id] || ''; const dentro = emLinha(c, herda, /^(https?|mailto):/i.test(url));
            out.push({ html: /^(https?|mailto):/i.test(url) && dentro ? `<a href="${esc(url)}">${dentro}</a>` : dentro });
          } else if (/^(ins|moveTo|smartTag|sdt|sdtContent|fldSimple|customXml|dir|bdo)$/.test(c.t)) anda(c);
        }
      };
      anda(no);
      return out.map((o) => o.html ?? trecho(o.txt, o.p)).join('');
    }

    const out = []; let pilha = []; const conta = {}; // pilha: listas abertas; conta: números já usados
    const fechar = (n = 0) => { while (pilha.length > n) out.push('</li>', `</${pilha.pop()}>`); };
    let citando = false; const citar = (on) => { if (on !== citando) { out.push(on ? '<blockquote>' : '</blockquote>'); citando = on; } };
    function paragrafo(p) {
      const pp = f1(p, 'pPr'); const id = val(pp, 'pStyle') ?? normal; const linha = [...cadeia(id).map((s) => f1(s, 'pPr')), pp].filter(Boolean);
      const ult = (t) => linha.map((x) => f1(x, t)).filter(Boolean).pop();
      const nomes = cadeia(id).map((s) => (val(s, 'name') || '').toLowerCase());
      let h = 0;
      for (const n of nomes) { const m = /^(?:heading|título|titulo) (\d)$/.exec(n); if (m) h = Math.min(3, +m[1]); else if (n === 'title') h = 1; else if (n === 'subtitle') h = 2; }
      const nv = parseInt(ult('outlineLvl')?.a.val, 10); if (!h && nv >= 0 && nv < 9) h = Math.min(3, nv + 1);
      const cita = !h && nomes.some((n) => /quote|citação|citacao/.test(n));
      // Títulos e citações usam a aparência do Ateliê: do Word fica só o que foi mudado no próprio trecho.
      const herda = h || cita ? { ff: base.ff, fs: base.fs } : { ...padrao, ...rDe(id) };
      const html = emLinha(p, herda, false);
      const np = ult('numPr'); const numId = val(np, 'numId');
      if (!h && np && numId && numId !== '0' && nums[numId]) {
        if (!html) return;
        citar(false);
        const lv = Math.min(8, parseInt(val(np, 'ilvl') || '0', 10) || 0); const n = nivel(numId, lv);
        if (n.fmt !== 'none') {
          const tag = n.fmt === 'bullet' ? 'ul' : 'ol'; const alvo = Math.min(lv + 1, pilha.length + 1); // níveis pulados não existem em HTML
          fechar(alvo); if (pilha.length === alvo && (pilha[alvo - 1] !== tag || (alvo === 1 && paragrafo.num !== numId))) fechar(alvo - 1);
          const k = `${numId}/${lv}`; const abre = pilha.length < alvo;
          if (abre && lv && paragrafo.pai !== `${numId}/${lv - 1}/${conta[`${numId}/${lv - 1}`]}`) delete conta[k]; // subnível recomeça a cada item
          conta[k] = (conta[k] ?? n.inicio - 1) + 1;
          if (abre) { out.push(tag === 'ol' && conta[k] > 1 ? `<ol start="${conta[k]}">` : `<${tag}>`); pilha.push(tag); } else out.push('</li>');
          out.push(`<li>${html}`); if (!lv) paragrafo.num = numId; else paragrafo.pai = `${numId}/${lv - 1}/${conta[`${numId}/${lv - 1}`]}`;
          return;
        }
      }
      fechar(); citar(cita);
      const borda = f1(pp, 'pBdr');
      if (!html && borda && (f1(borda, 'bottom') || f1(borda, 'top'))) { out.push('<hr>'); return; }
      if (h) { if (!html) return; }
      const jc = { center: 'center', right: 'right', end: 'right', both: 'justify', distribute: 'justify' }[ult('jc')?.a.val];
      const ind = ult('ind')?.a || {}; const r = cita || h ? 0 : Math.max(0, Math.min(3, Math.round((parseInt(ind.left ?? ind.start, 10) || 0) / 708)));
      const tag = h ? `h${h}` : 'p';
      out.push(`<${tag}${r ? ` class="r${r}"` : ''}${jc ? ` style="text-align:${jc}"` : ''}>${html || '<br>'}</${tag}>`);
    }
    function corpo(no) {
      for (const c of no.c) {
        if (c.t === 'p') paragrafo(c);
        else if (c.t === 'tbl') { perdas.tabelas++; for (const l of fs(c, 'tr')) for (const x of fs(l, 'tc')) corpo(x); } else if (/^(sdt|sdtContent|ins|customXml)$/.test(c.t)) corpo(c);
      }
    }
    const body = f1(f1(lerXml(doc), 'document'), 'body'); if (!body) throw new Error('não é um .docx');
    corpo(body); fechar(); citar(false);
    return { html: out.join(''), fonte: base.ff || '', pt: base.fs, perdas };
  }

  // ---------- HTML (nós do editor) -> .docx ----------
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const CAB = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const BLOCO = /^(P|DIV|H[1-6]|BLOCKQUOTE|UL|OL|LI|HR)$/;
  function lerFmt(st) {
    const v = (k) => (new RegExp(`(?:^|;)\\s*--${k}\\s*:\\s*([^;]+)`).exec(st || '') || [])[1]?.trim();
    const hex = (c) => (/^#[\da-f]{6}$/i.test(c || '') ? c.slice(1).toUpperCase() : undefined);
    const o = { ff: fonteOk(v('ff')), fs: parseFloat(v('fs')) || undefined, cor: hex(v('cor')), re: hex(v('re')) };
    return Object.fromEntries(Object.entries(o).filter(([, x]) => x !== undefined));
  }
  const fonteX = (f) => `<w:rFonts w:ascii="${xml(f)}" w:hAnsi="${xml(f)}" w:cs="${xml(f)}"/>`;
  const tamX = (pt) => `<w:sz w:val="${Math.round(pt * 2)}"/><w:szCs w:val="${Math.round(pt * 2)}"/>`;
  // opc: { fonte, pt, margem (px), linha (1 = simples), primeiraLinha, titulo }
  async function htmlToDocx(no, opc = {}) {
    const { fonte = 'Calibri', pt = 12, margem = 96, linha = 1.5, primeiraLinha = false, titulo = '' } = opc;
    const links = []; const nums = []; // links: endereços; nums: uma lista numerada por <ol> de fora ou de dentro
    // A ordem das propriedades é a que o formato exige.
    const rPr = (p) => { const x = (p.link ? '<w:rStyle w:val="Hyperlink"/>' : '') + (p.ff ? fonteX(p.ff) : '') + (p.b ? '<w:b/>' : '') + (p.i ? '<w:i/>' : '') + (p.s ? '<w:strike/>' : '') + (p.cor ? `<w:color w:val="${p.cor}"/>` : '') + (p.fs ? tamX(p.fs) : '') + (p.u ? '<w:u w:val="single"/>' : '') + (p.re ? `<w:shd w:val="clear" w:color="auto" w:fill="${p.re}"/>` : ''); return x && `<w:rPr>${x}</w:rPr>`; };
    function runs(nos, p = {}) {
      let s = '';
      for (const c of nos) {
        if (c.nodeType === 3) { const t = xml(c.nodeValue.replace(/\r?\n/g, ' ')); if (t) s += `<w:r>${rPr(p)}<w:t xml:space="preserve">${t}</w:t></w:r>`; continue; }
        if (c.nodeType !== 1) continue;
        const f = [...c.childNodes]; const t = c.tagName;
        if (t === 'BR') s += `<w:r>${rPr(p)}<w:br/></w:r>`;
        else if (/^(B|STRONG)$/.test(t)) s += runs(f, { ...p, b: true });
        else if (/^(I|EM)$/.test(t)) s += runs(f, { ...p, i: true });
        else if (t === 'U') s += runs(f, { ...p, u: true });
        else if (/^(S|DEL|STRIKE)$/.test(t)) s += runs(f, { ...p, s: true });
        else if (t === 'A' && /^(https?|mailto):/i.test(c.getAttribute('href') || '')) { links.push(c.getAttribute('href')); s += `<w:hyperlink r:id="rL${links.length}">${runs(f, { ...p, link: true })}</w:hyperlink>`; } else s += runs(f, t === 'SPAN' ? { ...p, ...lerFmt(c.getAttribute('style')) } : p);
      }
      return s;
    }
    const JC = { center: 'center', right: 'right', justify: 'both', left: 'left' };
    // Um parágrafo; a quebra que o editor deixa no fim dele não conta.
    function par(nos, el, { estilo = '', num = '', recuo = 0 } = {}) {
      nos = [...nos]; while (nos.length && nos[nos.length - 1].nodeType === 1 && nos[nos.length - 1].tagName === 'BR') { nos.pop(); break; }
      const at = (k) => (el && el.getAttribute && el.getAttribute(k)) || '';
      const r = +(/\br([1-3])\b/.exec(at('class')) || [])[1] || 0; const jc = JC[(/text-align\s*:\s*(\w+)/.exec(at('style')) || [])[1]];
      const esq = recuo || r * 708;
      const pp = (estilo ? `<w:pStyle w:val="${estilo}"/>` : '') + num + (esq && !num ? `<w:ind w:left="${esq}"${recuo ? ' w:firstLine="0"' : ''}/>` : '') + (jc ? `<w:jc w:val="${jc}"/>` : '');
      return `<w:p>${pp ? `<w:pPr>${pp}</w:pPr>` : ''}${runs(nos)}</w:p>`;
    }
    const ehBloco = (n) => n.nodeType === 1 && (BLOCO.test(n.tagName) || [...n.childNodes].some(ehBloco));
    function blocos(no2, ctx = {}) {
      let s = ''; let soltos = [];
      const solta2 = () => { if (soltos.some((n) => n.nodeType === 1 || n.nodeValue.trim())) s += par(soltos, null, ctx); soltos = []; };
      for (const c of no2.childNodes) {
        if (!ehBloco(c)) { soltos.push(c); continue; }
        solta2(); const t = c.tagName;
        if (/^H[1-6]$/.test(t)) s += par(c.childNodes, c, { estilo: `Heading${Math.min(3, +t[1])}` });
        else if (t === 'HR') s += '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="auto"/></w:pBdr></w:pPr></w:p>';
        else if (t === 'BLOCKQUOTE') s += blocos(c, { estilo: 'Quote' });
        else if (t === 'UL' || t === 'OL') s += lista(c, 0);
        else if ([...c.childNodes].some(ehBloco)) s += blocos(c, ctx);
        else s += par(c.childNodes, c, ctx);
      }
      solta2(); return s;
    }
    function lista(no2, lv) {
      let id = 1;
      if (no2.tagName === 'OL') { nums.push({ lv, inicio: parseInt(no2.getAttribute('start') || '1', 10) || 1 }); id = nums.length + 1; }
      let s = '';
      for (const li of no2.childNodes) {
        if (li.nodeType === 1 && /^(UL|OL)$/.test(li.tagName)) { s += lista(li, Math.min(8, lv + 1)); continue; } // o editor põe a lista de dentro direto na de fora
        if (li.nodeType !== 1) { if (!(li.nodeValue || '').trim()) continue; }
        const num = `<w:numPr><w:ilvl w:val="${lv}"/><w:numId w:val="${id}"/></w:numPr>`; let primeiro = true; let soltos = [];
        const por = (nos, el) => { s += par(nos, el, primeiro ? { estilo: 'ListParagraph', num } : { estilo: 'ListParagraph', recuo: 720 * (lv + 1) }); primeiro = false; };
        const solta2 = () => { if (soltos.some((n) => n.nodeType === 1 || n.nodeValue.trim())) por(soltos, li); soltos = []; };
        for (const c of li.nodeType === 1 ? li.childNodes : [li]) {
          if (!ehBloco(c)) { soltos.push(c); continue; }
          solta2();
          if (/^(UL|OL)$/.test(c.tagName)) { if (primeiro) por([], li); s += lista(c, Math.min(8, lv + 1)); } else por(c.childNodes, c);
        }
        solta2(); if (primeiro) por([], li);
      }
      return s;
    }
    const corpo = blocos(no) || '<w:p/>';
    const mg = Math.round(margem * 15);
    const est = (id, nome, ppr, rpr, extra = '') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${nome}"/><w:basedOn w:val="Normal"/>${extra}<w:qFormat/><w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`;
    const tit = (n, k) => est(`Heading${n}`, `heading ${n}`, `<w:keepNext/><w:spacing w:before="${n === 1 ? 360 : 240}" w:after="120"/><w:ind w:firstLine="0"/><w:outlineLvl w:val="${n - 1}"/>`, `<w:b/><w:color w:val="1F3864"/>${tamX(Math.round(pt * k * 2) / 2)}`, '<w:next w:val="Normal"/>');
    const styles = `${CAB}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr>${fonteX(fonte)}${tamX(pt)}<w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault><w:pPrDefault/></w:docDefaults>`
      + `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="${primeiraLinha ? 80 : 200}" w:line="${Math.round(linha * 240)}" w:lineRule="auto"/>${primeiraLinha ? '<w:ind w:firstLine="454"/>' : ''}</w:pPr></w:style>`
      + tit(1, 1.75) + tit(2, 1.3) + tit(3, 1.1)
      + est('Quote', 'Quote', '<w:pBdr><w:left w:val="single" w:sz="18" w:space="10" w:color="8EAADB"/></w:pBdr><w:ind w:left="567" w:right="567" w:firstLine="0"/>', '<w:i/>')
      + est('ListParagraph', 'List Paragraph', '<w:ind w:left="720" w:firstLine="0"/><w:contextualSpacing/>', '')
      + '<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style></w:styles>';
    const niveis = (f) => Array.from({ length: 9 }, (_, i) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${f ? 'bullet' : ['decimal', 'lowerLetter', 'lowerRoman'][i % 3]}"/><w:lvlText w:val="${f ? ['•', '◦', '▪'][i % 3] : `%${i + 1}.`}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (i + 1)}" w:hanging="360"/></w:pPr></w:lvl>`).join('');
    const numbering = `${CAB}<w:numbering ${NS}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${niveis(true)}</w:abstractNum><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${niveis(false)}</w:abstractNum>`
      + '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>' + nums.map((n, i) => `<w:num w:numId="${i + 2}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="${n.lv}"><w:startOverride w:val="${n.inicio}"/></w:lvlOverride></w:num>`).join('') + '</w:numbering>';
    const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'; const P = 'http://schemas.openxmlformats.org/package/2006';
    const CT = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';
    return zipar({
      '[Content_Types].xml': `${CAB}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${CT}document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${CT}styles+xml"/><Override PartName="/word/numbering.xml" ContentType="${CT}numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
      '_rels/.rels': `${CAB}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="${P}/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
      'docProps/core.xml': `${CAB}<cp:coreProperties xmlns:cp="${P}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(titulo)}</dc:title></cp:coreProperties>`,
      'word/document.xml': `${CAB}<w:document ${NS}><w:body>${corpo}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="${mg}" w:right="${mg}" w:bottom="${mg}" w:left="${mg}" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`,
      'word/styles.xml': styles,
      'word/numbering.xml': numbering,
      'word/_rels/document.xml.rels': `${CAB}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${R}/numbering" Target="numbering.xml"/>${links.map((u, i) => `<Relationship Id="rL${i + 1}" Type="${R}/hyperlink" Target="${xml(u)}" TargetMode="External"/>`).join('')}</Relationships>`,
    });
  }

  const api = { docxToHtml, htmlToDocx };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.AtelieDocx = api;
})(typeof window !== 'undefined' ? window : globalThis);
