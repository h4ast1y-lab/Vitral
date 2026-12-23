// Gramática do Corretor do Vitral: regras escritas à mão para o português do Brasil, no estilo do
// LanguageTool (padrões de palavras com exceções), sem inteligência artificial. Cada regra aponta o
// trecho errado, explica o porquê e sugere a troca. Regras com risco de alarme falso ficam de fora.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Gramatica = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const L = '\\p{L}\\p{N}';
  // \b do JavaScript só conhece letras sem acento: este vale para "à", "é", "ção"...
  const B = `(?:(?<![${L}])(?=[${L}])|(?<=[${L}])(?![${L}]))`;
  const re = (src) => new RegExp(src.replace(/\\b/g, B), 'giud');
  const lower = (s) => s.toLocaleLowerCase('pt-BR');
  const upper = (s) => s.toLocaleUpperCase('pt-BR');
  const keepCase = (orig, s) => {
    if (!s || !orig) return s;
    if (orig.length > 1 && orig === upper(orig) && orig !== lower(orig)) return upper(s);
    if (orig[0] !== lower(orig[0])) return upper(s[0]) + s.slice(1);
    return s;
  };
  const words = (list) => list.trim().split(/\s+/).join('|');

  // ---------- listas ----------
  const PRON_RETO_SING = 'eu tu ele ela você vc isso isto aquilo';
  const NUM = 'um uma dois duas três tres quatro cinco seis sete oito nove dez onze doze treze catorze quatorze quinze dezesseis dezessete dezoito dezenove vinte trinta quarenta cinquenta sessenta setenta oitenta noventa cem cento mil \\d+';
  const TEMPO = 'anos ano meses mês mes semanas semana dias dia horas hora minutos minuto segundos séculos século décadas década tempo tempão';
  const QUANT = `${NUM} muito muitos muitas pouco poucos poucas alguns algumas vários várias tantos tantas bastante uns umas`;
  const MASC_CRASE = 'pé cavalo prazo bordo lápis óleo nível gás vapor caneta_ granel';
  const PRON_SEM_CRASE = 'ele eles você vocês vc vcs mim ti nós vós si isso isto aquilo esse este esses estes essa esta essas estas eu tu cada todo todos tudo nenhum nenhuma alguém ninguém qualquer quem vossa';
  const ADJ_E = 'bom boa ruim verdade mentira melhor pior possível impossível importante difícil fácil certo certa errado errada claro normal legal lindo linda assim tão mesmo sério demais incrível ótimo ótima perfeito perfeita horrível chato chata complicado simples necessário preciso verdadeiro triste engraçado engraçada estranho estranha bonito bonita feio feia caro cara barato barata';
  const MAU_ANTES = { humorado: 'mal-humorado', humorada: 'mal-humorada', educado: 'mal-educado', educada: 'mal-educada', feito: 'malfeito', feita: 'malfeita', estar: 'mal-estar', entendido: 'mal-entendido', agradecido: 'mal-agradecido', agradecida: 'mal-agradecida', criado: 'malcriado', criada: 'malcriada', cheiroso: 'malcheiroso', cheirosa: 'malcheirosa', sucedido: 'malsucedido', sucedida: 'malsucedida', intencionado: 'mal-intencionado', intencionada: 'mal-intencionada', amado: 'mal-amado', amada: 'mal-amada' };
  const MAL_ANTES = 'humor gosto exemplo hábito habito cheiro elemento aluno sinal negócio negocio caráter carater jeito motorista tempo pagador perdedor';
  const A_GENTE = { vamos: 'vai', fomos: 'foi', somos: 'é', estamos: 'está', temos: 'tem', podemos: 'pode', queremos: 'quer', fizemos: 'fez', sabemos: 'sabe', precisamos: 'precisa', gostamos: 'gosta', ficamos: 'fica', vimos: 'viu', íamos: 'ia', estávamos: 'estava', tínhamos: 'tinha', éramos: 'era', fazemos: 'faz', dissemos: 'disse', conseguimos: 'consegue', voltamos: 'volta', chegamos: 'chega', saímos: 'saiu', comemos: 'come', vivemos: 'vive', falamos: 'fala', pensamos: 'pensa', achamos: 'acha' };

  // Infinitivo de verdade tem gerúndio no dicionário ("fazer" → "fazendo"); "líder", "repórter" e
  // "qualquer" não têm. Os que são verbo e também substantivo ou adjetivo feminino ficam de fora.
  const NAO_VERBO = /^(?:mulher|colher|lugar|mar|altar|auxiliar|titular|militar|popular|celular|escolar)$/;
  function infinitivo(v, ctx) {
    const w = lower(v);
    if (NAO_VERBO.test(w)) return false;
    if (!ctx || !ctx.isWord) return true;
    return ctx.isWord(`${w.slice(0, -1).replace(/ô$/, 'o')}ndo`);
  }
  // Depois de "esta" + adjetivo: se vem um substantivo, "esta" é o demonstrativo ("esta boa notícia").
  // Só é o verbo quando a frase acaba ali ou segue com uma destas palavras ("esta melhor hoje").
  const LIGACAO = words('de da do das dos com sem em no na nos nas pra para pro por pelo pela que e mas ou se porque pois quando como desde até enquanto a o ao à um uma agora hoje ontem já ainda também assim aqui aí lá demais não né hein viu sim mesmo você vc');
  const FIM_ORACAO = `(?=\\s*(?:[.,;:!?…)\\n]|$)| (?:${LIGACAO})\\b)`;
  const MAIS_O_QUE = words('bonito bonita legal caro cara barato barata fácil difícil rápido rápida forte fraco fraca feliz triste alto alta baixo baixa novo nova velho velha longe perto tarde cedo gente tempo dinheiro importante interessante simples divertido divertida gostoso gostosa inteligente claro clara profundo profunda complicado complicada cansado cansada calmo calma tranquilo tranquila chance chances pessoas coisa coisas vezes trabalho leve pesado pesada seguro segura quente frio fria');

  // ---------- regras ----------
  // alvo: grupo "x" da expressão (o resto só dá contexto). fix devolve as sugestões para o alvo.
  const RULES = [
    // Crase
    { id: 'crase-a-partir', cat: 'gramatica', re: re('\\b(?<x>à) partir\\b'), msg: 'Não há crase em “a partir”: “partir” é verbo.', fix: () => ['a'] },
    { id: 'crase-verbo', cat: 'gramatica', re: re('\\b(?<x>à) (?<v>\\p{L}+(?:ar|er|ir))\\b'), when: (g, m, t, ctx) => infinitivo(g.v, ctx), msg: 'Não há crase antes de verbo.', fix: () => ['a'] },
    { id: 'crase-pronome', cat: 'gramatica', re: re(`\\b(?<x>à) (?:${words(PRON_SEM_CRASE)})\\b`), msg: 'Não há crase antes de pronome pessoal, demonstrativo (esta, essa) ou de palavras como “cada” e “todo”.', fix: () => ['a'] },
    { id: 'crase-masculino', cat: 'gramatica', re: re(`\\b(?<x>à) (?:${words(MASC_CRASE)})\\b`), msg: 'Não há crase antes de palavra masculina.', fix: () => ['a'] },
    { id: 'crase-as-vezes', cat: 'gramatica', re: re('\\b(?<x>as) vezes\\b(?! (?:em )?que)'), when: (g, m, t) => !/(todas|algumas|muitas|poucas|das|nas|pelas|quantas|tantas|duas|três|tres|várias|varias|outras|mil|as|umas|cem|\d)\s+$/i.test(t.slice(Math.max(0, m.index - 12), m.index)), msg: '“Às vezes” (de vez em quando) leva crase.', fix: () => ['às'] },
    { id: 'crase-locucao', cat: 'gramatica', re: re('\\b(?<x>as?) (?:medida que|beça|toa|pressas|escondidas)\\b'), msg: 'Nesta expressão o “a” leva crase (à medida que, à toa, às pressas).', fix: (g, m) => [/pressas|escondidas/i.test(m[0]) ? 'às' : 'à'] },
    { id: 'crase-vontade', cat: 'gramatica', re: re('\\b(?:fique|fica|ficar|ficou|fiquem|esteja|estejam|está|estão|sinta-se|sintam-se|fiquei|ficamos|estou|tô|tá|à) (?<x>a) vontade\\b'), msg: '“À vontade” leva crase.', fix: () => ['à'] },
    { id: 'crase-direcao', cat: 'gramatica', re: re('\\b(?:vire|virar|vira|virou|dobre|dobrar|fica|fique|ficou|está|esteja|siga|sentado|sentada|sente|sentou|sentei) (?<x>a) (?:direita|esquerda)\\b'), msg: 'Indicando lado ou direção, “à direita”/“à esquerda” levam crase.', fix: () => ['à'] },
    { id: 'crase-horas', cat: 'gramatica', re: re('\\b(?<x>as) (?:\\d{1,2}(?:h\\d*|:\\d\\d| ?horas?\\b)|duas horas|três horas)'), when: (g, m, t) => !/(?:todas|das|pelas|para|pras|até|entre|desde|após|sobre|entre as [^.!?\n]{1,20} e)\s+$/i.test(t.slice(Math.max(0, m.index - 36), m.index))
      && !/^\s+(?:que|seguintes|restantes|extras|de (?!hoje|ontem|amanhã|segunda|terça|quarta|quinta|sexta|sábado|domingo))/i.test(t.slice(m.index + m[0].length)), msg: 'Hora marcada leva crase: “às 3h”.', fix: () => ['às'] },
    { id: 'crase-a-acento', cat: 'gramatica', re: re('(?<=^|[\\s(])(?<x>á)(?=\\s)'), msg: '“Á” com acento agudo não é palavra: use “à” (com crase) ou “a”.', fix: () => ['à', 'a'] },

    // Há / a (tempo)
    { id: 'ha-atras', cat: 'gramatica', re: re(`\\b(?<x>a (?:${words(QUANT)}) (?:${words(TEMPO)}) atrás)\\b`), when: (g, m, t) => !/daqui\s+$/i.test(t.slice(Math.max(0, m.index - 8), m.index)), msg: 'Tempo que já passou se escreve com “há” (do verbo haver). E “há … atrás” repete a ideia: basta um dos dois.', fix: (g) => { const core = g.x.replace(/^a /i, '').replace(/ atrás$/i, ''); return [`há ${core}`, `${core} atrás`]; } },
    { id: 'ha-a-tempo', cat: 'gramatica', re: re(`\\b(?:aconteceu|conheci|conheço|moro|mora|trabalho|trabalha|estudo|estuda|espero|espera|esperando|estou|está|tô|tá|faz|foi|vi|falei|saí|cheguei|chegou|parei|parou|comecei|começou|terminei|terminou|não (?:\\p{L}+))(?: (?:ele|ela|eles|elas|você|vocês|isso|aqui|lá|ali))? (?<x>a) (?:${words(QUANT)}) (?<u>${words(TEMPO)})\\b`), when: (g, m, t) => {
      const depois = t.slice(m.index + m[0].length);
      if (/^\s+(?:de|do|da|dos|das|daqui|dali)(?![\p{L}])/iu.test(depois)) return false; // distância: "a dez minutos do centro"
      return !(/^(?:hora|minuto|segundo)/i.test(g.u) && /^(?:moro|mora|trabalho|trabalha|estudo|estuda|estou|está|tô|tá)(?![\p{L}])/iu.test(m[0]) && !/^\s+\p{L}+ndo(?![\p{L}])/iu.test(depois));
    }, msg: 'Tempo que já passou se escreve com “há” (do verbo haver).', fix: () => ['há'] },
    { id: 'ha-redundante', cat: 'estilo', re: re(`\\b(?<x>há (?:${words(QUANT)}) (?:${words(TEMPO)}) atrás)\\b`), msg: '“Há … atrás” repete a ideia de passado: use só um dos dois.', fix: (g) => { const core = g.x.replace(/^há /i, '').replace(/ atrás$/i, ''); return [`há ${core}`, `${core} atrás`]; } },

    // Haver e fazer impessoais
    { id: 'fazem-tempo', cat: 'gramatica', re: re(`\\b(?<x>fazem) (?:${words(QUANT)}) (?:${words(TEMPO)})\\b`), when: (g, m, t) => !/(eles|elas|vocês|vcs|nós)\s+(já\s+)?$/i.test(t.slice(Math.max(0, m.index - 14), m.index)), msg: 'Indicando tempo decorrido, “fazer” fica no singular: “faz dois anos”.', fix: () => ['faz'] },
    { id: 'houveram', cat: 'gramatica', re: re('\\b(?<x>houveram) (?!\\p{L}+(?:ado|ido|ados|idos)\\b)'), msg: '“Haver” no sentido de existir não vai para o plural: “houve muitos problemas”.', fix: () => ['houve'] },
    { id: 'haviam', cat: 'gramatica', re: re(`\\b(?<x>haviam|haverão|haverao|hajam) (?:${words(QUANT)}|tantas|tantos|mais|menos)\\b`), when: (g, m, t) => !/(eles|elas|vocês|vcs)\s+$/i.test(t.slice(Math.max(0, m.index - 10), m.index)), msg: '“Haver” no sentido de existir fica no singular.', fix: (g) => [{ haviam: 'havia', haverão: 'haverá', haverao: 'haverá', hajam: 'haja' }[lower(g.x)]] },
    { id: 'existe-plural', cat: 'gramatica', re: re(`\\b(?<x>existe|existia|existiu) (?:muitos|muitas|vários|várias|alguns|algumas|poucos|poucas|tantos|tantas|${words(NUM.replace(/\bum uma /, ''))}) `), msg: '“Existir” concorda com o que existe: “existem muitos”.', fix: (g) => [{ existe: 'existem', existia: 'existiam', existiu: 'existiram' }[lower(g.x)]] },

    // A gente / agente
    { id: 'a-gente-verbo', cat: 'gramatica', re: re(`\\ba gente (?:(?:não|já|também|nunca|sempre|só|ainda) )?(?<x>${Object.keys(A_GENTE).join('|')})\\b`), msg: '“A gente” leva o verbo na 3ª pessoa do singular (como “ele”): “a gente vai”.', fix: (g) => [A_GENTE[lower(g.x)]] },
    { id: 'agente', cat: 'gramatica', re: re('\\b(?<x>agente) (?:vai|vamos|foi|fomos|tá|ta|está|esta|pode|podia|tem|tinha|faz|fez|se|não|nao|já|ja|sempre|nunca|também|só|so|precisa|quer|queria|ia|era|é|ficou|fica|sabe|viu|conversa|conversou|combina|combinou)\\b'), when: (g, m, t) => !/\b(o|um|do|no|pelo|ao|este|esse|aquele|nosso|seu|meu)\s+$/i.test(t.slice(Math.max(0, m.index - 8), m.index)), msg: '“Agente” é quem age (agente secreto). No sentido de “nós”, escreva separado: “a gente”.', fix: () => ['a gente'] },

    // Pronomes
    { id: 'para-mim-verbo', cat: 'gramatica', re: re('\\b(?:para|pra) (?<x>mim) (?<v>\\p{L}+(?:ar|er|ir|or|ôr))\\b'), when: (g, m, t, ctx) => !/^(lugar|mulher|jantar|amor|melhor|pior|maior|menor|favor|valor|senhor|dor|cor|flor|calor|mar|bar|par|ar)$/i.test(g.v) && infinitivo(g.v, ctx), msg: 'Antes de verbo no infinitivo o certo é “eu”: “para eu fazer” (quem faz sou eu).', fix: () => ['eu'] },
    { id: 'entre-eu', cat: 'gramatica', re: re('\\bentre (?<x>eu) e\\b'), msg: 'Depois de preposição se usa “mim”: “entre mim e você”.', fix: () => ['mim'] },
    { id: 'com-eu', cat: 'gramatica', re: re('\\b(?<x>com eu)\\b(?! (?:\\p{L}+(?:ar|er|ir))\\b)'), msg: '“Com eu” não existe: o certo é “comigo”.', fix: () => ['comigo'] },

    // Mas / mais
    { id: 'mais-mas', cat: 'gramatica', re: re('(?<=,\\s*)(?<x>mais) (?:eu|ele|ela|eles|elas|nós|você|vocês|vc|vcs|não|nao|já|ja|se|é|agora|ainda|só|nem|enfim|aí|ai|quando|como|isso|também|infelizmente|acho|tipo|a gente|depois|hoje|ontem|amanhã|sempre|nunca|tudo|ninguém|todo|todos|o problema|o importante)\\b'), msg: 'Ideia contrária (porém) é “mas”; “mais” é o contrário de menos.', fix: () => ['mas'] },
    { id: 'mas-mais', cat: 'gramatica', re: re(`\\b(?:cada vez|cada dia|nunca|jamais) (?<x>mas)\\b(?! que\\b)|\\b(?:muito|bem|sempre|um pouco|ainda|nada|ninguém|ninguem) (?<z>mas)(?=\\s*[.!?]| (?:${MAIS_O_QUE})\\b)|\\b(?<y>mas) ou menos\\b`), msg: 'Quantidade é “mais” (o contrário de menos); “mas” quer dizer “porém”.', fix: () => ['mais'] },

    // Mal / mau
    { id: 'mau-mal', cat: 'gramatica', re: re(`\\b(?<x>mau)[ -](?<w>${Object.keys(MAU_ANTES).join('|')})\\b`), msg: '“Mal” é o contrário de “bem”; “mau”, de “bom”. Aqui é “mal”.', fix: (g) => [MAU_ANTES[lower(g.w)]], whole: true },
    { id: 'mal-mau', cat: 'gramatica', re: re(`\\b(?:um|o|de|que|muito|tão|mesmo|bom ou|e) (?<x>mal) (?:${words(MAL_ANTES)})\\b`), when: (g, m) => !/^(?:de|e) mal tempo/i.test(m[0]), msg: '“Mau” é o contrário de “bom”: “mau humor”, “mau exemplo”.', fix: () => ['mau'] },
    { id: 'de-mau-a-pior', cat: 'gramatica', re: re('\\bde (?<x>mau) a pior\\b'), msg: 'A expressão é “de mal a pior”.', fix: () => ['mal'] },

    // Porquês
    { id: 'por-que-fim', cat: 'gramatica', re: re('\\b(?<x>por que|porque|pq)(?=\\s*\\?)'), when: (g, m, t) => !/\b(?:o|um|seu|esse|do|no)\s+$/i.test(t.slice(Math.max(0, m.index - 6), m.index)), msg: 'No fim da pergunta o certo é “por quê”, separado e com acento.', fix: () => ['por quê'] },
    { id: 'por-que-inicio', cat: 'gramatica', re: re('(?:^|(?<=[.!?\\n]\\s*))(?<x>porque|porquê)\\b(?=[^.!?\\n]*\\?)'), msg: 'Na pergunta, “por que” vai separado: “Por que você foi?”.', fix: () => ['por que'] },
    { id: 'o-porque', cat: 'gramatica', re: re('\\b(?:o|um|os|uns|seu|seus|esse|este|qual o|do|no) (?<x>porque|porques|por que|por quê)\\b'), msg: 'Com artigo antes, “porquê” é substantivo (o motivo): junto e com acento.', fix: (g) => [/s$/i.test(g.x) ? 'porquês' : 'porquê'] },
    { id: 'por-que-meio', cat: 'gramatica', re: re('\\b(?<x>por quê) (?=[\\p{L}])'), msg: '“Por quê” (com acento) só no fim da frase; no meio, “por que”.', fix: () => ['por que'] },

    // Onde / aonde
    { id: 'aonde-onde', cat: 'gramatica', re: re(`\\b(?<x>aonde) (?:(?:${words(PRON_RETO_SING)}|vocês|eles|elas|nós|vcs) )?(?:mora|moram|moro|mora|está|estão|estou|esta|fica|ficam|fico|trabalha|trabalham|trabalho|estuda|estudam|estudo|nasceu|nasci|nasceram|estava|estavam|guardou|guardei|deixou|deixei|comprou|comprei|tá|tô)\\b`), msg: '“Aonde” é para movimento (ir aonde). Para lugar parado, “onde”.', fix: () => ['onde'] },

    // É / e
    { id: 'e-verbo', cat: 'gramatica', re: re(`\\b(?:isso|isto|aquilo|ele|ela|tudo|quem|qual|onde|quanto|nada) (?<x>e) (?:${words(ADJ_E)})\\b`), msg: 'Aqui é o verbo ser: “é”, com acento.', fix: () => ['é'] },
    { id: 'nao-e', cat: 'gramatica', re: re(`\\b(?:não|nao) (?<x>e) (?:${words(ADJ_E)}|o|a|um|uma|isso|assim|nada|só|pra|para|tão|bem|muito|verdade)\\b`), when: (g, m, t) => !(/(?:que|disse|diz|dizer|falou|respondeu|sim|talvez|se)\s+$/i.test(t.slice(Math.max(0, m.index - 12), m.index)) && / (?:o|a|um|uma|nada|só|pra|para|assim|isso)$/i.test(m[0])), msg: 'Aqui é o verbo ser: “não é”, com acento.', fix: () => ['é'] },

    { id: 'esta-verbo', cat: 'gramatica', re: re(`\\b(?<x>esta) (?:(?:tudo|bem(?!-)|certo|errado|lá|ótimo|pronto|cansado|chateado|bom|tranquilo|meio|(?<g>\\p{L}+ndo))\\b|(?:certa|errada|ótima|pronta|cansada|feliz|triste|chateada|boa|ruim|melhor|pior|tranquila|(?:muito|tão) \\p{L}+)${FIM_ORACAO}|(?<aqui>aqui|aí|ai)\\b)`), when: (g, m, t, ctx) => {
      if (g.g) return !/^(?:quando|segundo)$/i.test(g.g) && (!ctx.isWord || ctx.isWord(lower(g.g).replace(/ndo$/, 'r')));
      // "Esta aqui é minha": só é o verbo com alguém antes ("ele esta aqui").
      if (g.aqui) return /(?<![\p{L}])(?:ele|ela|você|vc|quem|que|isso|tudo|não|nao|já|ja|também|ainda|onde|gente)\s+$/iu.test(t.slice(Math.max(0, m.index - 10), m.index));
      return true;
    }, msg: 'Aqui é o verbo estar: “está”, com acento.', fix: () => ['está'] },

    // Ter / vir no plural
    { id: 'tem-plural', cat: 'gramatica', re: re('\\b(?:eles|elas|vocês|vcs) (?:(?:não|já|também|ainda|sempre|nunca|só) )?(?<x>tem|vem|contem|detem|mantem|obtem|retem|mantém|obtém|detém|contém|retém)\\b'), msg: 'No plural, “ter” e “vir” levam acento circunflexo: “eles têm”, “eles vêm”.', fix: (g) => [{ tem: 'têm', vem: 'vêm', contem: 'contêm', detem: 'detêm', mantem: 'mantêm', obtem: 'obtêm', retem: 'retêm', mantém: 'mantêm', obtém: 'obtêm', detém: 'detêm', contém: 'contêm', retém: 'retêm' }[lower(g.x)]] },

    // Concordância simples (artigo plural + palavra no singular)
    { id: 'concordancia-artigo', cat: 'gramatica', re: re('\\b(?<a>os|as|uns|umas|meus|minhas|teus|tuas|seus|suas|nossos|nossas|esses|essas|estes|estas|aqueles|aquelas|dos|das|pelos|pelas|outros|outras|muitos|muitas|vários|várias|alguns|algumas|todos os|todas as) (?<x>\\p{Ll}{4,})\\b'), when: (g, m, t, ctx) => {
      const w = lower(g.x);
      if (/[sx]$/.test(w) || !ctx.isWord) return false;
      const before = t.slice(Math.max(0, m.index - 12), m.index);
      if (/(?:^|[\s,])(?:eu|tu|ele|ela|nós|você|vc|vocês|eles|elas|não|nao|já|me|te|se|que|quem|também|só|nunca|sempre)\s+$/i.test(before)) return false; // "eu os vi": pronome oblíquo
      if (/^(?:as|os)$/i.test(g.a) && /(?:ar|er|ir|ou|ei|ava|ia|am|em)$/.test(w)) return false;
      if (NUMS.has(w)) return false;
      if (/^(?:que|quais|mesmo|mesma|demais|deles|delas|dele|dela|seu|sua|nosso|nossa|meu|minha|mais|menos|tal|qual|cujo|cuja|após|sobre|pra|para|com|sem|por|pela|pelo|em|no|na|do|da|ao|à|ainda|hoje|ontem|amanhã|agora|nunca|jamais|talvez|sempre|quase|cedo|assim|aqui|também|muito|muita|pouco|pouca|tanto|bastante|então|porém|quando|como|onde|enquanto|segundo|conforme|durante|entre|contra|desde|perante|mediante|exceto|salvo|cada|algo|alguém|ninguém|nada|tudo|fora|longe|perto|dentro|junto|super)$/.test(w)) return false;
      const plural = pluralOf(w, ctx);
      return plural && plural !== w;
    }, msg: 'A palavra depois de um artigo no plural também vai para o plural.', fix: (g, m, t, ctx) => [pluralOf(lower(g.x), ctx)] },

    // Outras confusões comuns
    { id: 'a-fim-de', cat: 'gramatica', re: re('\\b(?<x>afim) de\\b|\\b(?:está|estou|tá|tô|to|estava|ficou|fiquei|tava|tô) (?<y>afim)\\b'), msg: 'Com sentido de “com vontade/para”, é “a fim” (separado). “Afim” quer dizer semelhante.', fix: () => ['a fim'] },
    { id: 'tras-traz', cat: 'gramatica', re: re('\\b(?:para|pra|por|de|lá|la|pra) (?<x>traz)\\b'), msg: 'Lugar (atrás) é “trás”; “traz” é do verbo trazer.', fix: () => ['trás'] },
    { id: 'traz-tras', cat: 'gramatica', re: re('\\b(?:ele|ela|você|vc|isso|que|quem|me|te|nos|lhe|se|sempre|não|nao) (?<x>trás)\\b(?! de\\b)'), msg: 'Do verbo trazer é “traz”; “trás” indica lugar.', fix: () => ['traz'] },
    { id: 'nada-a-ver', cat: 'gramatica', re: re('\\b(?:nada|tem|tinha|tenho|teve|tudo|coisa|algo) (?<x>haver|aver|a haver)\\b'), when: (g, m) => !/^(?:tem|tinha|teve) a haver/i.test(m[0]), msg: 'No sentido de relação, é “a ver” (de ver): “nada a ver”, “tem a ver”.', fix: () => ['a ver'] },
    { id: 'viajem', cat: 'gramatica', re: re('\\b(?:a|uma|da|na|boa|minha|sua|nossa|essa|esta|pela|dessa|nessa|última|próxima|primeira|de) (?<x>viajem)\\b'), msg: 'O substantivo é “viagem” (com g); “viajem” é do verbo viajar.', fix: () => ['viagem'] },
    { id: 'meia-adj', cat: 'gramatica', re: re('\\b(?:estou|tô|to|está|tá|ficou|fiquei|estava|tava|ela|meio a) (?<x>meia) (?<w>\\p{L}+(?:ada|ida|osa))\\b'), msg: '“Meio” no sentido de “um pouco” não muda: “meio cansada”.', fix: () => ['meio'] },
    { id: 'seje', cat: 'gramatica', re: re('\\b(?<x>seje|esteje|sejem|estejem)\\b'), msg: 'O verbo é “seja” e “esteja”.', fix: (g) => [{ seje: 'seja', esteje: 'esteja', sejem: 'sejam', estejem: 'estejam' }[lower(g.x)]] },
    { id: 'menas', cat: 'gramatica', re: re('\\b(?<x>menas)\\b'), msg: '“Menos” não muda: não existe “menas”.', fix: () => ['menos'] },

    // Repetição
    { id: 'repetida', cat: 'gramatica', re: re('\\b(?<w>\\p{L}+)(?<x> \\k<w>)\\b'), when: (g) => !/^(muito|bem|não|nao|sim|tá|ta|ha|rs|kk|la|lá|pouco|já|ja|vai|oi|hum|ok|nossa|logo|corre|pisca|pega|tchau|vem|bora|fala|então|que|só|so|mais|tão|né|ai|ui|é|cada|era|blá|bla|passo)$/i.test(g.w), msg: 'Palavra repetida.', fix: () => [''] },

    // Redundâncias (estilo)
    { id: 'subir-para-cima', cat: 'estilo', re: re('\\b(?:subir|subi|subiu|sobe|suba|subimos) (?<x>(?:pra|para) cima)\\b|\\b(?:descer|desci|desceu|desce|desça|descemos) (?<y>(?:pra|para) baixo)\\b|\\b(?:sair|saiu|sai|saia|saí|saímos) (?<z>(?:pra|para) fora)\\b|\\b(?:entrar|entrou|entra|entre|entrei|entramos) (?<w>(?:pra|para) dentro)\\b'), msg: 'Redundância: o verbo já diz a direção.', fix: () => [''] },
    { id: 'gerundismo', cat: 'estilo', re: re('\\b(?<x>(?<aux>vou|vamos|vai|vão|irei|iremos|posso|pode|podemos) estar (?<g>\\p{L}+ndo))\\b'), msg: 'Gerundismo: “vou enviar” é mais direto que “vou estar enviando”.', fix: (g) => { const aux = g.aux; const inf = g.g.replace(/^pondo$/i, 'pôr').replace(/ando$/i, 'ar').replace(/endo$/i, 'er').replace(/indo$/i, 'ir').replace(/ondo$/i, 'or'); return [`${aux} ${inf}`]; } },
    { id: 'a-nivel-de', cat: 'estilo', re: re('\\b(?<x>a nível de|à nível de)\\b'), msg: '“A nível de” é considerado modismo: prefira “em nível de”, “quanto a” ou “no âmbito de”.', fix: () => ['em nível de', 'quanto a'] },
  ];

  const NUMS = new Set(NUM.split(' '));
  // Plural simples, confirmado pelo dicionário (só sugere se a forma existe).
  function pluralOf(w, ctx) {
    const tries = [];
    if (/ão$/.test(w)) tries.push(w.replace(/ão$/, 'ões'), w.replace(/ão$/, 'ãos'), w.replace(/ão$/, 'ães'));
    else if (/(?:r|z)$/.test(w)) tries.push(`${w}es`);
    else if (/al$/.test(w)) tries.push(w.replace(/al$/, 'ais'));
    else if (/el$/.test(w)) tries.push(w.replace(/el$/, 'éis'));
    else if (/ol$/.test(w)) tries.push(w.replace(/ol$/, 'óis'));
    else if (/ul$/.test(w)) tries.push(w.replace(/ul$/, 'uis'));
    else if (/il$/.test(w)) tries.push(w.replace(/il$/, 'is'));
    else if (/m$/.test(w)) tries.push(w.replace(/m$/, 'ns'));
    else if (/[aeiouáéíóúâêôãõ]$/.test(w)) tries.push(`${w}s`);
    for (const p of tries) if (ctx.isWord(p) && ctx.isWord(w)) return p;
    return null;
  }

  // ---------- pontuação ----------
  const PUNCT = [
    { id: 'espaco-antes', cat: 'pontuacao', re: /(?<=[\p{L}\p{N}])(?<x>[ \t]+)(?=[,.!?](?![.\d])|[:;](?![-)(DPpOo/\\3|*\d]))/gud, msg: 'Sem espaço antes da pontuação.', fix: () => [''] },
    { id: 'espaco-depois', cat: 'pontuacao', re: /(?<=\p{L})(?<x>[,;])(?=\p{L})/gud, msg: 'Falta espaço depois da vírgula.', fix: (g) => [`${g.x} `] },
    { id: 'espaco-depois-ponto', cat: 'pontuacao', re: /(?<=\p{Ll}{2})(?<x>[.!?])(?=\p{Lu}\p{Ll})/gud, msg: 'Falta espaço depois do ponto.', fix: (g) => [`${g.x} `] },
    { id: 'espaco-duplo', cat: 'pontuacao', re: /(?<=\S)(?<x> {2,})(?=\S)/gd, msg: 'Espaço duplo.', fix: () => [' '] },
    { id: 'virgula-dupla', cat: 'pontuacao', re: /(?<x>,{2,}|(?<!\.)\.\.(?!\.))/gd, msg: 'Pontuação repetida.', fix: (g) => [g.x[0] === ',' ? ',' : '.', ...(g.x[0] === '.' ? ['...'] : [])] },
  ];

  // ---------- maiúsculas (desligado por padrão: em conversa muita gente escreve tudo minúsculo) ----------
  const CAPS = [
    { id: 'inicio-frase', cat: 'maiusculas', re: /(?:^|(?<=[.!?]\s+)|(?<=\n\s*))(?<x>\p{Ll})/gud, when: (g, m, t) => { const prev = t.slice(Math.max(0, m.index - 6), m.index); return !/(?:\b(?:sr|sra|dr|dra|etc|ex|p|pág|n|nº|obs|av)\.\s+|\.\.\.\s*)$/i.test(prev) && !/https?:|www\./i.test(t.slice(m.index, m.index + 12)); }, msg: 'Frase começa com letra maiúscula.', fix: (g) => [upper(g.x)] },
  ];

  const ALL = [...RULES, ...PUNCT, ...CAPS];

  // Procura problemas em `text`. ctx: { isWord(w), categorias: Set, ignorar: Set de ids, pular: [[ini, fim]] }
  function revisar(text, ctx = {}) {
    const cats = ctx.categorias || new Set(['gramatica', 'pontuacao', 'estilo']);
    const off = ctx.desligadas || new Set();
    const skip = ctx.pular || [];
    const inSkip = (a, b) => skip.some(([s, e]) => a < e && b > s);
    const out = [];
    for (const rule of ALL) {
      if (!cats.has(rule.cat) || off.has(rule.id)) continue;
      rule.re.lastIndex = 0;
      let m;
      while ((m = rule.re.exec(text))) {
        if (m[0].length === 0) { rule.re.lastIndex++; continue; }
        const groups = m.groups || {};
        const name = ['x', 'y', 'z', 'w'].find((k) => groups[k] !== undefined && m.indices.groups[k]);
        if (!name) continue;
        const [start, end] = m.indices.groups[name];
        const g = { ...groups, x: groups[name] };
        if (inSkip(Math.min(start, m.index), Math.max(end, m.index + m[0].length))) continue;
        if (rule.when && !rule.when(g, m, text, ctx)) continue;
        let fixes = (rule.fix ? rule.fix(g, m, text, ctx) : []).filter((s) => s !== undefined && s !== null);
        let s0 = start;
        let e0 = end;
        if (rule.whole) { s0 = m.index + (m[0].length - m[0].trimStart().length); e0 = m.index + m[0].length; }
        const orig = text.slice(s0, e0);
        fixes = fixes.map((f) => (f === '' || /^\s+$/.test(f) ? f : keepCase(orig.trim() || g.x, f)));
        // Palavra repetida/redundância: apagar inclui o espaço antes.
        if (fixes.length === 1 && fixes[0] === '' && rule.cat !== 'pontuacao' && text[s0 - 1] === ' ' && !/^\s/.test(orig)) s0 -= 1;
        out.push({ inicio: s0, fim: e0, tipo: rule.cat, regra: rule.id, msg: rule.msg, sugestoes: [...new Set(fixes)] });
      }
    }
    // Sem sobreposição: fica o primeiro (as regras mais específicas vêm antes na lista).
    out.sort((a, b) => a.inicio - b.inicio || (b.fim - b.inicio) - (a.fim - a.inicio));
    const final = [];
    for (const it of out) {
      if (final.some((f) => it.inicio < f.fim && it.fim > f.inicio)) continue;
      final.push(it);
    }
    return final;
  }

  return { revisar, regras: ALL.map((r) => ({ id: r.id, tipo: r.cat })), keepCase, pluralOf };
});
