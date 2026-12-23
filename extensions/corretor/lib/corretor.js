// Junta ortografia (dicionário Hunspell + erros comuns) e gramática (regras) numa só revisão.
// Recebe o texto puro e devolve os trechos com problema: { inicio, fim, tipo, msg, sugestoes }.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Corretor = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const lower = (s) => s.toLocaleLowerCase('pt-BR');
  const upper = (s) => s.toLocaleUpperCase('pt-BR');

  // Jeito de escrever em conversa: não é erro (dá para desligar nas opções).
  const ABREVIACOES = new Set(`vc vcs cê cês pq pqp tb tbm tmb blz hj mt mto mta mts msg msgs obg obgd td tds q n s cmg ctg ctz pfv pf pfvr sla vdd fds aff afe ok oi oie
    né tá ta tô to pra pro pras pros dps amg amgs mn tlg vlw flw bjs bjo bj pls plmds slk mds omg lol ahn uhum aham eita opa oxe vish oxi
    email emails pqp krl tmj gnt add qnd qd qdo cm cmo dnv hrs min seg nd ngm algm vdd agr ent entt tava tavam tamo tamos bora bom-dia fmz fml`.split(/\s+/));
  const RISOS = /^(?:k{2,}|(?:ha){2,}h?|(?:he){2,}|(?:hi){2,}|(?:rs){1,}|(?:ah)+h*|o+i+e*|a+h+|e+h+|u+h+|h+m+|hu+m+|aff+|nossa+|uau+|aa+|ss+|nn+)$/i;

  // Trechos que não são texto para corrigir: endereços, e-mails, @menções, #hashtags, `código`.
  const SKIP = /(?:https?:\/\/|www\.)[^\s<>"]+|[\w.+-]+@[\w-]+\.[\w.-]+|(?<![\p{L}\p{N}])[@#][\p{L}\p{N}_]+|`[^`\n]*`|[\p{L}\p{N}]*[\\/_][\p{L}\p{N}\\/_.-]*[\p{L}\p{N}]|\b[\w-]+\.(?:com|br|net|org|io|app|dev|gov|edu)(?:\.br)?\b/gu;
  // Palavra: letras, com hífen ou apóstrofo no meio ("fazê-lo", "d'água").
  const WORD = /[\p{L}\p{M}]+(?:[-'’][\p{L}\p{M}]+)*/gu;

  function create({ ortografia, gramatica, comuns } = {}) {
    const sugCache = new Map();

    function spans(text) {
      const out = [];
      SKIP.lastIndex = 0;
      let m;
      while ((m = SKIP.exec(text))) out.push([m.index, m.index + m[0].length]);
      return out;
    }

    function sugestoes(word) {
      if (sugCache.has(word)) return sugCache.get(word);
      const fixed = comuns?.get(lower(word));
      let list = ortografia.suggest(word, 6);
      if (fixed) {
        const f = word[0] !== lower(word[0]) ? upper(fixed[0]) + fixed.slice(1) : fixed;
        list = [f, ...list.filter((s) => lower(s) !== lower(f))];
      }
      if (sugCache.size > 3000) sugCache.clear();
      sugCache.set(word, list.slice(0, 6));
      return sugCache.get(word);
    }

    // Palavra certa sem acento que quase sempre aparece com acento: "ate" (de atar) é muito mais raro
    // que "até". Só marca quando a diferença de uso é grande (8 vezes ou mais) e a com acento é comum;
    // casos de verdade ambíguos (esta/está, pais/país, duvida/dúvida) ficam de fora.
    const acentoCache = new Map();
    function provavelAcento(w) {
      const lw = lower(w);
      if (lw.length < 2 || /[^a-z]/.test(lw) || (w !== lw && w.slice(1) !== lw.slice(1))) return null;
      if (acentoCache.has(lw)) return acentoCache.get(lw);
      const achadas = [];
      const rw = ortografia.frequency(lw) || 100000;
      if (rw > 1000) {
        for (const v of ortografia.accented(lw)) {
          const rv = ortografia.frequency(v);
          if (rv && rv <= 8000 && rw >= rv * 8) achadas.push({ v, rv });
        }
      }
      achadas.sort((x, y) => x.rv - y.rv);
      if (acentoCache.size > 20000) acentoCache.clear();
      acentoCache.set(lw, achadas.length ? achadas.map((x) => x.v) : null);
      return acentoCache.get(lw);
    }

    // Parágrafo em outra língua (inglês, espanhol…): mais da metade das palavras não existe em
    // português. Esse trecho fica sem correção, como fazem o Word e o Google Docs.
    function outraLingua(text, skip) {
      const out = [];
      let ini = 0;
      for (const par of text.split('\n')) {
        const fim = ini + par.length;
        const palavras = [...par.matchAll(WORD)].filter((m) => {
          const a = ini + m.index;
          return m[0].length > 1 && !skip.some(([s, e]) => a < e && a + m[0].length > s) && m[0] !== upper(m[0]);
        }).map((m) => m[0]);
        if (palavras.length >= 4) {
          // Português escrito sem acento ("voce nao vem tambem") não é outra língua.
          const semAcento = (w) => !!comuns?.get(lower(w)) || ortografia.accented(w).length > 0;
          const fora = palavras.filter((w) => !ortografia.check(w) && !ABREVIACOES.has(lower(w)) && !semAcento(w)).length;
          if (fora / palavras.length > 0.5) out.push([ini, fim]);
        }
        ini = fim + 1;
      }
      return out;
    }

    // opcoes: { categorias: [...], abreviacoes: bool, ignorar: [...palavras], desligadas: [...regras], orcamentoMs }
    function revisar(text, opcoes = {}) {
      const t0 = Date.now();
      const cats = new Set(opcoes.categorias || ['ortografia', 'gramatica', 'pontuacao', 'estilo']);
      const ignorar = new Set((opcoes.ignorar || []).map((w) => lower(w)));
      const desligadas = new Set(opcoes.desligadas || []);
      const enderecos = spans(text);
      const pular = enderecos.concat(outraLingua(text, enderecos));
      const inSkip = (a, b) => pular.some(([s, e]) => a < e && b > s);
      const budget = opcoes.orcamentoMs ?? 250;

      const issues = [];
      if (cats.has('ortografia')) {
        WORD.lastIndex = 0;
        let m;
        while ((m = WORD.exec(text))) {
          const w = m[0];
          const a = m.index;
          const b = a + w.length;
          if (w.length < 2 || inSkip(a, b)) continue;
          // Grudada em número ou símbolo (abc123, R$, 2ª): não é palavra comum.
          if (/[\p{N}_$%&*=+]/u.test(text[a - 1] || '') || /[\p{N}_$%&*=+]/u.test(text[b] || '')) continue;
          // Sigla curta em maiúsculas (CPF, ONU, PIX).
          if (w.length <= 5 && w === upper(w) && w !== lower(w)) continue;
          const lw = lower(w);
          if (ignorar.has(lw)) continue;
          if (opcoes.abreviacoes !== false && (ABREVIACOES.has(lw) || RISOS.test(lw))) continue;
          if (ortografia.check(w)) {
            // Palavra do dicionário pessoal ou regra desligada: a pessoa já disse que é assim mesmo.
            const acento = desligadas.has('acento-provavel') || ortografia.personal?.(w) ? null : provavelAcento(w);
            if (acento) {
              issues.push({
                inicio: a, fim: b, tipo: 'ortografia', regra: 'acento-provavel', palavra: w,
                msg: `Provavelmente é “${acento[0]}”, com acento. “${lw}” também existe, mas é bem mais raro.`,
                sugestoes: acento.map((v) => (w[0] !== lw[0] ? upper(v[0]) + v.slice(1) : v)),
              });
            }
            continue;
          }
          const fixed = comuns?.get(lw);
          const late = Date.now() - t0 > budget;
          issues.push({
            inicio: a, fim: b, tipo: 'ortografia', regra: 'ortografia', palavra: w,
            msg: fixed ? `Erro comum: o certo é “${fixed}”.` : 'Palavra que não está no dicionário.',
            sugestoes: late && !sugCache.has(w) ? null : sugestoes(w),
          });
        }
      }
      const gram = gramatica.revisar(text, {
        isWord: (w) => ortografia.check(w),
        categorias: cats,
        desligadas,
        pular,
      });
      // Regra de gramática que cobre a palavra (ex.: "nada aver") fica no lugar do erro de ortografia.
      const final = issues.filter((s) => !gram.some((g) => g.inicio <= s.inicio && g.fim >= s.fim));
      for (const g of gram) if (!final.some((s) => g.inicio < s.fim && g.fim > s.inicio)) final.push(g);
      final.sort((x, y) => x.inicio - y.inicio);
      return final;
    }

    return { revisar, sugestoes, ortografia };
  }

  return { create, ABREVIACOES };
});
