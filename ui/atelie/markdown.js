// Markdown <-> HTML do Ateliê, para importar e exportar .md. Cobre o que o editor produz: títulos,
// parágrafos, citações, listas (também dentro de listas), separador, negrito, itálico, sublinhado,
// tachado e links. O que se exporta volta igual ao importar.
// No claude.ai o artefato usava as bibliotecas marked e turndown; aqui é tudo local.
(function (raiz) {
  'use strict';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- Markdown -> HTML ----------
  // Formatação dentro de um parágrafo ("\n" = quebra de linha). O que não pode mais mudar (sinal com
  // barra antes, código, endereço) sai do texto e volta no fim: "\uE000número\uE001" guarda o lugar.
  const URL_MD = /\(\s*(?:<([^<>\n]*)>|((?:[^\s()]|\([^\s()]*\))+))(?:\s+(?:"[^"]*"|'[^']*'|\([^()]*\)))?\s*\)/.source;
  const LINK = new RegExp(`(!?)\\[((?:[^\\[\\]]|\\[[^\\[\\]]*\\])*)\\]${URL_MD}`, 'g');
  function inline(bruto) {
    const guarda = []; // [html, texto cru]
    const por = (html, cru = html) => `\uE000${guarda.push([html, cru]) - 1}\uE001`;
    const volta = (s, qual) => s.replace(/\uE000(\d+)\uE001/g, (_m, i) => guarda[i][qual]);
    const abre = (url) => por(`<a href="${esc(url)}">`);
    let t = bruto.replace(/[\uE000\uE001]/g, '')
      .replace(/\\([!-/:-@[-`{-~])|(`+)(?!`)([\s\S]*?[^`])\2(?!`)/g, (m, sinal) => (sinal ? por(esc(sinal), sinal) : por(esc(m), m)))
      .replace(LINK, (_m, imagem, texto, u1, u2) => {
        const url = volta(u1 ?? u2, 1);
        if (imagem || /^[\s\0-\x1f]*(javascript|data|vbscript):/i.test(url)) return texto;
        return `${abre(url)}${texto.trim() ? texto : por(esc(url))}${por('</a>')}`;
      })
      .replace(/<((?:https?:\/\/|mailto:)[^\s<>]+)>/gi, (_m, url) => `${abre(volta(url, 1))}${por(esc(volta(url, 1)))}${por('</a>')}`)
      .replace(/(?:https?:\/\/|www\.)[^\s<>*\uE000]*[^\s<>*_~\uE000]/gi, (url) => por(esc(url), url));
    t = esc(t)
      .replace(/&lt;u&gt;([\s\S]*?)&lt;\/u&gt;/gi, '<u>$1</u>')
      .replace(/&lt;br\s*\/?&gt;/gi, '<br>')
      .replace(/\*\*\*(?=[^\s*])([^*]*[^\s*])\*\*\*(?!\*)/g, '<strong><em>$1</em></strong>')
      .replace(/\*\*(?=[^\s*])([\s\S]*?\S)\*\*(?!\*)/g, '<strong>$1</strong>')
      .replace(/(?<![\p{L}\p{N}_])__(?=[^\s_])([\s\S]*?\S)__(?![\p{L}\p{N}_])/gu, '<strong>$1</strong>')
      .replace(/(?<!\*)\*(?=[^\s*])([^*]*[^\s*]|)\*(?!\*)/g, (m, x) => (x ? `<em>${x}</em>` : m))
      .replace(/(?<![\p{L}\p{N}_])_(?=[^\s_])([\s\S]*?[^\s_])_(?![\p{L}\p{N}_])/gu, '<em>$1</em>')
      .replace(/~~(?=[^\s~])([\s\S]*?\S)~~(?!~)/g, '<s>$1</s>')
      .replace(/\n/g, '<br>');
    return volta(t, 0);
  }

  // Linhas de um parágrafo: quebra forçada (dois espaços ou \ no fim) vira "\n"; o resto, espaço.
  const QUEBRA = /( {2,}|(?<!\\)(?:\\\\)*\\)$/;
  function linhas(ls) {
    let out = '';
    ls.forEach((l, i) => {
      if (i === ls.length - 1) { out += l.trim(); return; }
      const quebra = QUEBRA.test(l);
      out += (quebra ? l.replace(/( {2,}|\\)$/, '') : l).trim() + (quebra ? '\n' : ' ');
    });
    return out;
  }

  const TITULO = /^ {0,3}(#{1,6})(?:\s+(.*?))??(?:\s+#+)?\s*$/;
  const SEPARADOR = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
  const CITA = /^ {0,3}> ?/;
  const CERCA = /^ {0,3}(`{3,}|~{3,})[^`]*$/;
  const ITEM = /^( *)([-*+]|\d{1,9}[.)])(?:( +)(.*))?$/;
  const SUBLINHA = /^ {0,3}(={2,}|-{2,})\s*$/; // Título / ===
  const recuoDe = (l) => /^ */.exec(l)[0].length;
  const itemDe = (l) => (SEPARADOR.test(l) ? null : ITEM.exec(l));
  // A linha começa outra coisa no meio de um parágrafo? (Lista numerada, só do 1: "1990. Foi…" é texto.)
  function interrompe(l) {
    if (TITULO.test(l) || SEPARADOR.test(l) || CITA.test(l) || CERCA.test(l)) return true;
    const m = ITEM.exec(l);
    return !!m && !!(m[4] || '').trim() && (!/\d/.test(m[2]) || parseInt(m[2], 10) === 1);
  }

  // As linhas -> [{ p: é parágrafo, html }]
  function blocosMd(L) {
    const out = [];
    let i = 0;
    const bloco = (html) => out.push({ p: false, html });
    const cheia = (j) => { while (j < L.length && !L[j].trim()) j++; return j; }; // próxima linha com texto
    while ((i = cheia(i)) < L.length) {
      const l = L[i];
      const cerca = CERCA.exec(l);
      if (cerca) { // código: o texto como está, sem formatação
        const cod = [];
        for (i++; i < L.length && !L[i].trim().startsWith(cerca[1]); i++) cod.push(esc(L[i]));
        i++;
        if (cod.length) out.push({ p: true, html: `<p>${cod.join('<br>')}</p>` });
        continue;
      }
      const h = TITULO.exec(l);
      if (h) { const n = Math.min(3, h[1].length); if (h[2]) bloco(`<h${n}>${inline(h[2])}</h${n}>`); i++; continue; }
      if (SEPARADOR.test(l)) { bloco('<hr>'); i++; continue; }
      if (CITA.test(l)) {
        const q = [];
        while (i < L.length && L[i].trim() && (CITA.test(L[i]) || !interrompe(L[i]))) q.push(L[i++].replace(CITA, ''));
        bloco(`<blockquote>${blocosMd(q).map((b) => b.html).join('')}</blockquote>`);
        continue;
      }
      if (itemDe(l)) { bloco(lista()); continue; }
      const p = [];
      let titulo = 0;
      while (i < L.length && L[i].trim() && !(p.length && interrompe(L[i]) && !SUBLINHA.test(L[i]))) {
        const s = p.length && SUBLINHA.exec(L[i]);
        if (s) { titulo = s[1][0] === '=' ? 1 : 2; i++; break; }
        p.push(L[i++]);
      }
      if (titulo) bloco(`<h${titulo}>${inline(linhas(p))}</h${titulo}>`);
      else out.push({ p: true, html: `<p>${inline(linhas(p))}</p>` });
    }
    return out;

    // Uma lista a partir da linha i. Cada item leva as linhas recuadas dele, e listas dentro saem dali.
    function lista() {
      const um = itemDe(L[i]);
      const base = um[1].length;
      const numerada = /\d/.test(um[2]);
      const mesma = (m) => !!m && Math.abs(m[1].length - base) < 2 && /\d/.test(m[2]) === numerada;
      const itens = [];
      while (i < L.length) {
        const m = itemDe(L[i]);
        if (!mesma(m)) break;
        const recuo = m[1].length + m[2].length + Math.min((m[3] || ' ').length, 4);
        const corpo = [m[4] || ''];
        i++;
        while (i < L.length) {
          if (!L[i].trim()) { // linha em branco: o item só continua se o que vem depois está recuado
            const j = cheia(i);
            if (j >= L.length || recuoDe(L[j]) < base + 2) break;
            corpo.push('');
            i = j;
          } else if (recuoDe(L[i]) >= base + 2) {
            corpo.push(L[i].slice(Math.min(recuoDe(L[i]), recuo)));
            i++;
          } else if (itemDe(L[i]) || interrompe(L[i])) break;
          else corpo.push(L[i++].trim());
        }
        const bs = blocosMd(corpo);
        const solto = bs.filter((b) => b.p).length < 2; // um parágrafo só: o texto fica direto no item
        itens.push(bs.map((b) => (b.p && solto ? b.html.slice(3, -4) : b.html)).join('') || '<br>');
        const j = cheia(i);
        if (j > i && j < L.length && mesma(itemDe(L[j]))) i = j; // itens separados por linha em branco
      }
      const tag = numerada ? 'ol' : 'ul';
      return `<${tag}>${itens.map((x) => `<li>${x}</li>`).join('')}</${tag}>`;
    }
  }
  function mdToHtml(md) {
    const L = String(md || '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/^[ \t]+/, (s) => s.replace(/\t/g, '    ')));
    return blocosMd(L).map((b) => b.html).join('');
  }

  // ---------- HTML (nós do editor) -> Markdown ----------
  // Lê só childNodes, nodeType, nodeValue, tagName e getAttribute (os testes usam nós de mentira).
  const BLOCOS = /^(P|DIV|H[1-6]|BLOCKQUOTE|UL|OL|LI|HR|SECTION|ARTICLE)$/;
  const ehBloco = (n) => n.nodeType === 1 && BLOCOS.test(n.tagName);
  const temBloco = (n) => n.nodeType === 1 && [...n.childNodes].some((c) => ehBloco(c) || temBloco(c));
  const MARCA = { STRONG: 'b', B: 'b', EM: 'i', I: 'i', S: 's', DEL: 's', STRIKE: 's', U: 'u' };

  // Sinais que seriam lidos como formatação ganham uma barra antes (nos endereços, só o asterisco).
  const semFormatar = (s) => s.split(/((?:https?:\/\/|www\.)\S+)/i).map((p, i) => (i % 2 ? p.replace(/\*/g, '\\*')
    : p.replace(/\\(?=[!-/:-@[-`{-~]|$)|[*`]|~(?=~)|\](?=\()|<(?=[a-z/!])|&(?=#?\w+;)/gi, '\\$&')
      .replace(/(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])/gu, '\\_'))).join('');
  // No começo da linha: "- ", "# ", "> ", "1. ", "---" seriam lista, título, citação ou separador.
  const semBloco = (l) => l.replace(/^(?=(?:[-+]|#{1,6})(?:\s|$)|>|={2,}\s*$|-{2,}\s*$)/, '\\').replace(/^(\d{1,9})([.)])(?=\s|$)/, '$1\\$2');

  // Os sinais ficam colados no texto: "**texto **" não é negrito em Markdown.
  function marcar(s, sinal, fim = sinal) {
    const [, antes, meio, depois] = /^(\s*)([\s\S]*?)(\s*)$/.exec(s);
    return meio ? antes + sinal + meio + fim + depois : s;
  }
  function emLinha(no, emNegrito = false) {
    let s = '';
    const nos = [...no.childNodes];
    for (let i = 0; i < nos.length; i++) {
      const c = nos[i];
      if (c.nodeType === 3) { s += semFormatar(c.nodeValue.replace(/\u00a0/g, ' ').replace(/\s*\n\s*/g, ' ')); continue; }
      if (c.nodeType !== 1) continue;
      if (c.tagName === 'BR') { s += '  \n'; continue; }
      const marca = MARCA[c.tagName];
      const filhos = [...c.childNodes];
      // Dois negritos seguidos são um só: "**a****b**" não funciona.
      while (marca && nos[i + 1] && MARCA[nos[i + 1].tagName] === marca) filhos.push(...nos[++i].childNodes);
      const dentro = emLinha({ childNodes: filhos }, emNegrito || marca === 'b');
      if (marca === 'b') s += marcar(dentro, '**');
      else if (marca === 'i') s += marcar(dentro, emNegrito || /^\s*\*|\*\s*$/.test(dentro) ? '_' : '*');
      else if (marca === 's') s += marcar(dentro, '~~');
      else if (marca === 'u') s += marcar(dentro, '<u>', '</u>');
      else if (c.tagName === 'A' && c.getAttribute('href') && dentro.trim()) {
        const url = c.getAttribute('href').trim().replace(/[\s()<>\\]/g, (x) => `%${x.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`);
        s += marcar(dentro.replace(/\\[\s\S]|[[\]]/g, (m) => (m.length > 1 ? m : `\\${m}`)), '[', `](${url})`);
      } else s += dentro;
    }
    return s;
  }
  // Um bloco de texto. Quebras seguidas (verso em branco) usam <br>: linha vazia acabaria o parágrafo.
  const texto = (no) => emLinha(no).trim().split(/[ \t]*\n[ \t]*/).map(semBloco).join('\n')
    .replace(/\n(?=\n)/g, '<br>').replace(/\n/g, '  \n');
  const recuar = (s, n) => s.split('\n').map((l, i) => (i && l ? ' '.repeat(n) + l : l)).join('\n');

  function lista(no) {
    const out = [];
    let k = 0;
    let recuo = 2;
    for (const c of no.childNodes) {
      if (c.nodeType !== 1 && !(c.nodeType === 3 && c.nodeValue.trim())) continue;
      // O editor põe a lista de dentro direto na de fora: ela é do item anterior.
      if (/^(UL|OL)$/.test(c.tagName) && k) { out.push(' '.repeat(recuo) + recuar(lista(c), recuo)); continue; }
      const marca = no.tagName === 'OL' ? `${++k}.` : (k++, '-');
      recuo = marca.length + 1;
      let corpo = '';
      for (const b of blocos(c.nodeType === 1 ? c : { childNodes: [c] })) {
        corpo += (corpo ? (b.lista && !/^(-|1\.)(\n|$)/.test(b.md) ? '\n' : '\n\n') : '') + b.md;
      }
      out.push(`${marca} ${recuar(corpo, recuo)}`.trimEnd());
    }
    return out.join('\n');
  }
  // Os blocos de um nó: [{ md, lista }]. Texto e formatação soltos entre blocos viram um parágrafo.
  function blocos(no) {
    const out = [];
    let soltos = [];
    const por = (md, ehLista = false) => { if (md) out.push({ md, lista: ehLista }); };
    const fecha = () => { por(texto({ childNodes: soltos })); soltos = []; };
    for (const c of no.childNodes) {
      if (!ehBloco(c) && !temBloco(c)) { soltos.push(c); continue; }
      fecha();
      const t = c.tagName;
      if (/^H[1-6]$/.test(t)) {
        const txt = emLinha(c).trim().replace(/\s*\n\s*/g, '<br>').replace(/(\s)(#+)$/, '$1\\$2');
        por(txt && `${'#'.repeat(Math.min(3, +t[1]))} ${txt}`);
      } else if (t === 'HR') por('---');
      else if (t === 'BLOCKQUOTE') por(blocos(c).map((b) => b.md).join('\n\n').replace(/^(?=.)/gm, '> ').replace(/^$/gm, '>').replace(/^>$/, ''));
      else if (t === 'UL' || t === 'OL') por(lista(c), true);
      else if (temBloco(c)) out.push(...blocos(c));
      else por(texto(c));
    }
    fecha();
    return out;
  }
  const htmlToMd = (no) => `${blocos(no).map((b) => b.md).join('\n\n').trim()}\n`;

  const api = { mdToHtml, htmlToMd };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.AtelieMd = api;
})(typeof window !== 'undefined' ? window : globalThis);
