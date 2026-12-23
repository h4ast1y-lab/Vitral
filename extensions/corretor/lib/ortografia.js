// Ortografia do Corretor do Vitral: lê um dicionário Hunspell (.aff + .dic) e confere palavras do
// mesmo jeito que o Hunspell (o corretor do LibreOffice, do Firefox e do Chrome): a palavra está na
// lista, ou é uma palavra da lista com um prefixo/sufixo que ela aceita. As sugestões seguem a mesma
// receita (trocas da tabela REP, acentos da MAP, uma letra a mais/a menos/trocada) e são ordenadas
// pelo quanto a palavra é usada no português do Brasil (lista de frequência). Tudo roda local.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Ortografia = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const lower = (s) => s.toLocaleLowerCase('pt-BR');
  const upper = (s) => s.toLocaleUpperCase('pt-BR');
  const capital = (s) => (s ? upper(s[0]) + s.slice(1) : s);
  const isCapital = (s) => s.length > 0 && s[0] === upper(s[0]) && s[0] !== lower(s[0]) && s.slice(1) === lower(s.slice(1));
  const isAllCaps = (s) => s === upper(s) && s !== lower(s);
  const stripAccents = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  // Teclado ABNT2: letras vizinhas custam menos na hora de ordenar (erro de digitação).
  const ROWS = ['qwertyuiop', 'asdfghjklç', 'zxcvbnm'];
  const NEAR = new Map();
  ROWS.forEach((row, r) => [...row].forEach((ch, c) => {
    const set = new Set();
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const other = ROWS[r + dr]?.[c + dc];
      if (other && other !== ch) set.add(other);
    }
    NEAR.set(ch, set);
  }));

  // Condição de um afixo ("[^aeiou]o", "ável", ".") vira expressão regular.
  function condition(cond, suffix) {
    if (!cond || cond === '.') return null;
    try { return new RegExp(suffix ? `${cond}$` : `^${cond}`, 'u'); } catch { return null; }
  }

  function parseAff(text) {
    const aff = { pfx: new Map(), sfx: new Map(), rep: [], map: [], tryChars: '', forbidden: null, noSuggest: null, warn: null, breaks: [] };
    const groups = new Map(); // flag -> { cross, type }
    for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
      const line = raw.replace(/\s+#.*$/, '').trim();
      if (!line || line.startsWith('#')) continue;
      const f = line.split(/\s+/);
      switch (f[0]) {
        case 'TRY': aff.tryChars = f[1] || ''; break;
        case 'FORBIDDENWORD': aff.forbidden = f[1]; break;
        case 'NOSUGGEST': aff.noSuggest = f[1]; break;
        case 'WARN': aff.warn = f[1]; break;
        case 'REP': if (f.length >= 3) aff.rep.push([f[1].replace(/_/g, ' '), f[2].replace(/_/g, ' ')]); break;
        case 'MAP': if (f.length >= 2 && !/^\d+$/.test(f[1])) aff.map.push([...f[1]]); break;
        case 'BREAK': if (f.length >= 2 && !/^\d+$/.test(f[1])) aff.breaks.push(f[1]); break;
        case 'PFX': case 'SFX': {
          const suffix = f[0] === 'SFX';
          const flag = f[1];
          if (f.length === 4 && /^\d+$/.test(f[3]) && (f[2] === 'Y' || f[2] === 'N')) {
            groups.set(`${f[0]}${flag}`, { cross: f[2] === 'Y' });
            break;
          }
          if (f.length < 4) break;
          const head = groups.get(`${f[0]}${flag}`);
          const strip = f[2] === '0' ? '' : f[2];
          const add = f[3].split('/')[0];
          const affix = add === '0' ? '' : add;
          const entry = { flag, strip, affix, cond: condition(f[4], suffix), cross: head ? head.cross : false };
          // Índice: afixo -> parte retirada -> regras. Assim cada radical possível é procurado uma vez só.
          const index = suffix ? aff.sfx : aff.pfx;
          if (!index.has(affix)) index.set(affix, new Map());
          const byStrip = index.get(affix);
          if (!byStrip.has(strip)) byStrip.set(strip, []);
          byStrip.get(strip).push(entry);
          break;
        }
        default: break;
      }
    }
    aff.maxSfx = Math.max(0, ...[...aff.sfx.keys()].map((k) => k.length));
    aff.maxPfx = Math.max(0, ...[...aff.pfx.keys()].map((k) => k.length));
    return aff;
  }

  function parseDic(text) {
    const words = new Map(); // palavra -> letras de afixo (homônimos juntos)
    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;
      // "palavra/FLAGS" ou só "palavra"; uma barra escapada (\/) faz parte da palavra.
      let slash = -1;
      for (let j = 0; j < line.length; j++) {
        if (line[j] === '\\') { j++; continue; }
        if (line[j] === '/') { slash = j; break; }
      }
      let word = slash < 0 ? line : line.slice(0, slash);
      let flags = slash < 0 ? '' : line.slice(slash + 1);
      const tab = flags.search(/[\t ]/);
      if (tab >= 0) flags = flags.slice(0, tab);
      const tab2 = word.search(/\t/);
      if (tab2 >= 0) word = word.slice(0, tab2);
      word = word.replace(/\\\//g, '/').trim();
      if (!word) continue;
      const prev = words.get(word);
      words.set(word, prev === undefined ? flags : `${prev}\u0001${flags}`);
    }
    return words;
  }

  function create({ aff, dic, freq = '' } = {}) {
    const A = typeof aff === 'string' ? parseAff(aff) : aff;
    const W = typeof dic === 'string' ? parseDic(dic) : dic;
    const F = new Map();
    if (freq) {
      let rank = 0;
      for (const line of freq.split(/\r?\n/)) {
        const w = line.split(/\s+/)[0];
        if (w && !F.has(w)) F.set(w, ++rank);
      }
    }
    const extra = new Set(); // dicionário pessoal (palavras como foram escritas e em minúsculas)

    const hasFlag = (flags, flag) => flags !== undefined && flags.includes(flag);
    // Palavra inteira da lista, sem estar marcada como proibida.
    function stem(word) {
      const flags = W.get(word);
      if (flags === undefined) return undefined;
      if (A.forbidden && flags.split('\u0001').every((f) => f.includes(A.forbidden))) return undefined;
      return flags;
    }
    const forbiddenWord = (word) => {
      const flags = W.get(word);
      return !!(A.forbidden && flags !== undefined && flags.split('\u0001').every((f) => f.includes(A.forbidden)));
    };

    function viaSuffix(word, needCross = false, pfxFlag = null) {
      for (let k = 0; k <= Math.min(A.maxSfx, word.length - 1); k++) {
        const byStrip = A.sfx.get(k === 0 ? '' : word.slice(-k));
        if (!byStrip) continue;
        const base = word.slice(0, word.length - k);
        for (const [strip, list] of byStrip) {
          const s = base + strip;
          if (!s) continue;
          const flags = stem(s);
          if (flags === undefined || (pfxFlag && !hasFlag(flags, pfxFlag))) continue;
          for (const e of list) {
            if (needCross && !e.cross) continue;
            if (hasFlag(flags, e.flag) && (!e.cond || e.cond.test(s))) return true;
          }
        }
      }
      return false;
    }
    function viaPrefix(word) {
      for (let k = 1; k <= Math.min(A.maxPfx, word.length - 1); k++) {
        const byStrip = A.pfx.get(word.slice(0, k));
        if (!byStrip) continue;
        const rest = word.slice(k);
        for (const [strip, list] of byStrip) {
          const s = strip + rest;
          const flags = stem(s);
          for (const e of list) {
            if (e.cond && !e.cond.test(s)) continue;
            if (flags !== undefined && hasFlag(flags, e.flag)) return true;
            // Prefixo e sufixo juntos, quando os dois aceitam.
            if (e.cross && viaSuffix(s, true, e.flag)) return true;
          }
        }
      }
      return false;
    }

    const cache = new Map();
    function known(word) {
      if (!word) return false;
      if (cache.has(word)) return cache.get(word);
      let ok = false;
      if (forbiddenWord(word)) ok = false;
      else ok = stem(word) !== undefined || viaSuffix(word) || viaPrefix(word);
      if (cache.size > 300000) cache.clear();
      cache.set(word, ok);
      return ok;
    }

    // Partes separadas por hífen que o dicionário permite (BREAK do .aff), ex.: "ex-marido", "palavra-chave".
    function viaBreak(word) {
      for (const b of A.breaks) {
        if (b.startsWith('^')) {
          const p = b.slice(1);
          if (word.startsWith(p) && word.length > p.length && correctCase(word.slice(p.length))) return true;
        } else if (b.endsWith('$')) {
          const p = b.slice(0, -1);
          if (word.endsWith(p) && word.length > p.length && correctCase(word.slice(0, -p.length))) return true;
        }
      }
      return false;
    }

    // Maiúsculas como o Hunspell: "Casa" vale se "casa" existe; "CASA" vale se "casa" ou "Casa" existe.
    function correctCase(word) {
      if (known(word)) return true;
      if (isCapital(word)) return known(lower(word));
      if (isAllCaps(word)) return known(lower(word)) || known(capital(lower(word)));
      return false;
    }

    function check(word) {
      if (!word) return true;
      const w = word.normalize('NFC').replace(/[’ʼ]/g, "'");
      if (extra.has(w) || extra.has(lower(w))) return true;
      if (correctCase(w)) return true;
      if (w.includes('-')) {
        if (viaBreak(w)) return true;
        // Título ou nome com cada parte em maiúscula: "Segunda-Feira", "Guarda-Chuva".
        const parts = w.split('-');
        if (parts.length > 1 && isCapital(parts[0]) && parts.every((p) => isCapital(p) || p === lower(p)) && known(lower(w))) return true;
      }
      // Palavra com letras maiúsculas no meio (iPhone, WhatsApp, McDonald's): nome próprio, não confere.
      if (/\p{Ll}\p{Lu}/u.test(w)) return true;
      return false;
    }

    // ---------- sugestões ----------
    const mapOf = new Map();
    for (const group of A.map) for (const ch of group) mapOf.set(ch, group.filter((c) => c !== ch && lower(c) === c));
    const tryChars = [...new Set([...lower(A.tryChars || 'aeiosrnmtcdulpvgqhbfzjxçãáéíóúâêôõà')])].filter((c) => /\p{L}/u.test(c));

    // Custo de uma troca (quanto menor, mais provável). Acento esquecido é o erro mais comum.
    function cost(a, b) {
      if (a === b) return 0;
      const da = stripAccents(lower(a));
      const db = stripAccents(lower(b));
      if (da === db) return 0.4;
      return levenshtein(lower(a), lower(b), true);
    }
    function levenshtein(a, b, weighted) {
      const m = a.length;
      const n = b.length;
      let prev = Array.from({ length: n + 1 }, (_, j) => j);
      let prev2 = null;
      for (let i = 1; i <= m; i++) {
        const cur = [i];
        for (let j = 1; j <= n; j++) {
          const ca = a[i - 1];
          const cb = b[j - 1];
          let sub = 1;
          if (ca === cb) sub = 0;
          else if (weighted && stripAccents(ca) === stripAccents(cb)) sub = 0.3;
          else if (weighted && NEAR.get(ca)?.has(cb)) sub = 0.7;
          let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + sub);
          if (prev2 && i > 1 && j > 1 && ca === b[j - 2] && a[i - 2] === cb) v = Math.min(v, prev2[j - 2] + (weighted ? 0.6 : 1));
          cur.push(v);
        }
        prev2 = prev;
        prev = cur;
      }
      return prev[n];
    }

    const ok = (w) => check(w) && !noSuggest(w);
    function noSuggest(w) {
      if (!A.noSuggest) return false;
      const flags = W.get(w) ?? W.get(lower(w));
      return flags !== undefined && flags.split('\u0001').every((f) => f.includes(A.noSuggest));
    }

    function edits1(w) {
      const out = new Set();
      for (let i = 0; i <= w.length; i++) {
        const a = w.slice(0, i);
        const b = w.slice(i);
        if (b) out.add(a + b.slice(1)); // falta
        if (b.length > 1) out.add(a + b[1] + b[0] + b.slice(2)); // troca de lugar
        for (const c of tryChars) {
          if (b) out.add(a + c + b.slice(1)); // trocada
          out.add(a + c + b); // a mais
        }
      }
      out.delete(w);
      return out;
    }
    // Só acentos e ç: até três posições de uma vez ("eletrica" → "elétrica", "nao" → "não").
    function accentVariants(w, maxDepth = 3) {
      const pos = [];
      [...w].forEach((ch, i) => { if (mapOf.has(stripAccents(ch)) || mapOf.has(ch)) pos.push(i); });
      const chars = [...w];
      const out = new Set();
      const alts = (ch) => [...new Set([stripAccents(ch), ...(mapOf.get(stripAccents(ch)) || []), ...(mapOf.get(ch) || [])])].filter((c) => c !== ch);
      const walk = (start, depth, arr) => {
        if (depth === 0) return;
        for (let p = start; p < pos.length; p++) {
          const i = pos[p];
          for (const c of alts(arr[i])) {
            const next = arr.slice();
            next[i] = c;
            out.add(next.join(''));
            if (pos.length <= 8) walk(p + 1, depth - 1, next);
          }
        }
      };
      walk(0, pos.length <= 8 ? maxDepth : 1, chars);
      out.delete(w);
      return out;
    }
    function repVariants(w) {
      const out = new Set();
      for (const [from, to] of A.rep) {
        let i = w.indexOf(from);
        while (i >= 0) {
          out.add(w.slice(0, i) + to + w.slice(i + from.length));
          i = w.indexOf(from, i + 1);
        }
      }
      out.delete(w);
      return out;
    }

    function suggest(word, max = 6) {
      const original = word.normalize('NFC');
      const caps = isAllCaps(original) && original.length > 1 ? 'all' : isCapital(original) ? 'cap' : 'none';
      const w = lower(original);
      const found = new Map(); // sugestão (minúsculas) -> custo
      const add = (s, extraCost = 0) => {
        if (!s || s === w) return;
        const parts = s.split(' ');
        if (parts.some((p) => !p || !ok(p) && !ok(capital(p)))) return;
        const c = cost(w, s) + extraCost;
        if (!found.has(s) || found.get(s) > c) found.set(s, c);
      };
      for (const s of accentVariants(w)) add(s);
      for (const s of repVariants(w)) add(s, s.includes(' ') ? 0.3 : -0.2);
      const e1 = edits1(w);
      for (const s of e1) add(s);
      // Duas palavras grudadas ("porisso" → "por isso").
      for (let i = 1; i < w.length; i++) {
        const a = w.slice(0, i);
        const b = w.slice(i);
        if ((a.length > 1 || 'aeoé'.includes(a)) && b.length > 1 && ok(a) && ok(b)) add(`${a} ${b}`, 0.3);
        // Letra dobrada na emenda ("derrepente" → "de repente").
        if (w[i] === w[i - 1] && i < w.length - 1) {
          const a2 = w.slice(0, i - 1);
          const b2 = w.slice(i);
          if ((a2.length > 1 || 'aeoé'.includes(a2)) && b2.length > 1 && ok(a2) && ok(b2)) add(`${a2} ${b2}`, -0.4);
        }
      }
      // Nada perto: tenta acentos e trocas sobre as variações de uma letra.
      if (found.size < 3 && w.length > 3) {
        for (const s of e1) {
          for (const t of accentVariants(s, 1)) add(t, 0.3);
          if (found.size > 40) break;
        }
        if (found.size < 3) {
          for (const s of e1) {
            if (s.length < 3) continue;
            for (let i = 0; i < s.length; i++) add(s.slice(0, i) + s.slice(i + 1), 0.2);
          }
        }
      }
      const rank = (s) => {
        // Palavras comuns ganham: a mais usada do Brasil custa ~0, uma rara custa ~1.2.
        const one = (p) => { const r = F.get(p); return r ? Math.log10(r) / 4 : 1.4; };
        return s.includes(' ') ? Math.max(...s.split(' ').map(one)) : one(s);
      };
      const sorted = [...found.entries()]
        .map(([s, c]) => ({ s, score: c * 1.6 + rank(s) }))
        .sort((a, b) => a.score - b.score)
        .map((x) => x.s);
      const fix = (s) => {
        // Devolve como está no dicionário quando ele pede maiúscula (nomes próprios).
        if (!known(s) && known(capital(s))) s = capital(s);
        return caps === 'all' ? upper(s) : caps === 'cap' ? capital(s) : s;
      };
      return [...new Set(sorted.map(fix))].slice(0, max);
    }

    return {
      check,
      suggest,
      known: (w) => check(w),
      personal: (w) => { const n = String(w).normalize('NFC').replace(/[’ʼ]/g, "'"); return extra.has(n) || extra.has(lower(n)); },
      frequency: (w) => F.get(lower(w)) || 0,
      // Versões com acento que existem no dicionário ("ate" → "até", "amanha" → "amanhã").
      accented: (w) => [...accentVariants(lower(w), 2)].filter((v) => v !== lower(w) && /[^a-z]/.test(v) && known(v)),
      addWord: (w) => { if (w) extra.add(String(w).normalize('NFC')); },
      removeWord: (w) => { extra.delete(String(w).normalize('NFC')); },
      setWords: (list) => { extra.clear(); for (const w of list || []) if (w) extra.add(String(w).normalize('NFC')); },
      size: () => W.size,
    };
  }

  return { create, parseAff, parseDic, stripAccents, lower, capital, isCapital, isAllCaps };
});
