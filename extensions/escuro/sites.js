// Nome do site a partir do endereço: "br.pinterest.com" e "pinterest.com" são o mesmo site;
// "g1.globo.com" é "globo.com"; "gov.br" e "com.br" contam como uma parte só.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EscuroSites = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  function siteDe(host) {
    const h = String(host || '').toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
    const partes = h.split('.');
    if (partes.length <= 2 || /^\d+$/.test(partes[partes.length - 1])) return h;
    const dois = partes.slice(-2).join('.');
    if (/^(com|net|org|gov|edu|co|art|blog|app|nom|tv|jus|mil)\.[a-z]{2}$/.test(dois)) return partes.slice(-3).join('.');
    return dois;
  }
  // Só nomes que cabem num padrão de endereço da extensão. Um "[::1]" guardado faria o registro falhar
  // para todos os sites, e o modo escuro pararia de vez.
  const siteValido = (s) => typeof s === 'string' && /^[a-z0-9_-]+(?:\.[a-z0-9_-]+)*$/i.test(s);
  return { siteDe, siteValido };
});
