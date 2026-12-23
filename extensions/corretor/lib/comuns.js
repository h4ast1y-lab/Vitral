// Erros de ortografia comuns no Brasil, com a correção certa na frente das sugestões automáticas.
// (O Word e o LanguageTool têm listas assim: "AutoCorreção" e "replace.txt".)
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ErrosComuns = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const LISTA = {
    derrepente: 'de repente', concerteza: 'com certeza', porisso: 'por isso', poriso: 'por isso', apartir: 'a partir',
    emcima: 'em cima', denovo: 'de novo', atoa: 'à toa', excessão: 'exceção', excesão: 'exceção', exessão: 'exceção',
    ancioso: 'ansioso', anciosa: 'ansiosa', previlégio: 'privilégio', previlegio: 'privilégio',
    beneficiente: 'beneficente', mortandela: 'mortadela', asterístico: 'asterisco', seje: 'seja', esteje: 'esteja',
    menas: 'menos', impecilho: 'empecilho', cabeleleiro: 'cabeleireiro', cabelereiro: 'cabeleireiro',
    cabeleleira: 'cabeleireira', bicabornato: 'bicarbonato', advinhar: 'adivinhar', advinha: 'adivinha',
    iorgute: 'iogurte', mendingo: 'mendigo', entertido: 'entretido', metereologia: 'meteorologia',
    prazeiroso: 'prazeroso', prazeirosa: 'prazerosa', previnir: 'prevenir', interviu: 'interveio', ingual: 'igual',
    mindingo: 'mendigo', pobrema: 'problema', poblema: 'problema', probrema: 'problema', própio: 'próprio',
    propio: 'próprio', própia: 'própria', propia: 'própria', estrupo: 'estupro', estrupar: 'estuprar',
    largatixa: 'lagartixa', largato: 'lagarto', mortadella: 'mortadela', carangueijo: 'caranguejo',
    bandeija: 'bandeja', sombrancelha: 'sobrancelha', cincoenta: 'cinquenta', cinqüenta: 'cinquenta',
    freqüência: 'frequência', lingüiça: 'linguiça', tranqüilo: 'tranquilo', agüentar: 'aguentar', idéia: 'ideia',
    assembléia: 'assembleia', européia: 'europeia', heróico: 'heroico', jóia: 'joia', paranóia: 'paranoia',
    vôo: 'voo', enjôo: 'enjoo', lêem: 'leem', crêem: 'creem', dêem: 'deem', vêem: 'veem', pára: 'para',
    rúbrica: 'rubrica', gratuíto: 'gratuito', récorde: 'recorde', obcessão: 'obsessão', obseção: 'obsessão',
    paralizar: 'paralisar', paralizado: 'paralisado', analizar: 'analisar', analizando: 'analisando',
    pesquizar: 'pesquisar', pesquiza: 'pesquisa', atravéz: 'através', atraz: 'atrás', chícara: 'xícara',
    cançado: 'cansado', cançada: 'cansada', assougue: 'açougue', exitar: 'hesitar', exitou: 'hesitou',
    ezitar: 'hesitar', exitação: 'hesitação', discução: 'discussão', discusão: 'discussão', sucesão: 'sucessão',
    conciência: 'consciência', conciente: 'consciente', nescessário: 'necessário', necessario: 'necessário',
    nescessidade: 'necessidade', nessecidade: 'necessidade', nessecário: 'necessário', esceto: 'exceto',
    ecesso: 'excesso', conceção: 'concessão', admição: 'admissão', inpressão: 'impressão', enpresa: 'empresa',
    enpregado: 'empregado', inpossível: 'impossível', tambem: 'também', voce: 'você', vocẽ: 'você', nao: 'não',
    entao: 'então', sao: 'são', ja: 'já', ate: 'até', porem: 'porém', alguem: 'alguém', ninguem: 'ninguém',
    tambén: 'também', vamu: 'vamos', obrigadu: 'obrigado', gratidao: 'gratidão', coraçao: 'coração',
    coracao: 'coração', informaçao: 'informação', informacao: 'informação',
  };
  // Abreviações de conversa (quando a pessoa desliga "aceitar jeito de conversa").
  const ABREV = { vc: 'você', vcs: 'vocês', pq: 'porque', tb: 'também', tbm: 'também', hj: 'hoje', msg: 'mensagem', msgs: 'mensagens', mt: 'muito', mto: 'muito', obg: 'obrigado', td: 'tudo', tds: 'todos', cmg: 'comigo', ctz: 'certeza', pfv: 'por favor', pf: 'por favor', vdd: 'verdade', dps: 'depois', qnd: 'quando', agr: 'agora', blz: 'beleza', ngm: 'ninguém', nd: 'nada' };
  const map = new Map([...Object.entries(ABREV), ...Object.entries(LISTA)]);
  return { get: (w) => map.get(w) || null, size: map.size };
});
