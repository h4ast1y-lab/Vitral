// O Ateliê como caderno de estudos: tipos de texto, cadernos (matérias, assuntos), modelos de texto
// novo e os grifos e notas do Leitor de PDF transformados em texto do editor.
// Sem DOM: a página usa como window.AtelieEstudo e os testes com require().
(function (raiz) {
  'use strict';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Tipos de texto. "texto" é o de antes (escrita livre): textos antigos sem tipo ficam nele.
  const TIPOS = [
    { id: 'nota', nome: 'Anotação', plural: 'Anotações' },
    { id: 'fichamento', nome: 'Fichamento', plural: 'Fichamentos' },
    { id: 'resumo', nome: 'Resumo', plural: 'Resumos' },
    { id: 'texto', nome: 'Texto', plural: 'Textos' },
  ];
  const tipoOk = (t) => (TIPOS.some((x) => x.id === t) ? t : 'texto');
  const nomeDoTipo = (t) => TIPOS.find((x) => x.id === tipoOk(t)).nome;

  // Nome de caderno: uma linha curta, sem espaços sobrando ('' = sem caderno).
  const limparCaderno = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);

  // Os cadernos usados pelos textos, com quantos textos cada um tem, em ordem alfabética.
  function cadernosDe(docs) {
    const n = new Map();
    for (const d of Array.isArray(docs) ? docs : []) {
      const c = limparCaderno(d && d.caderno);
      if (!c) continue;
      const k = c.toLocaleLowerCase('pt-BR');
      const atual = n.get(k);
      n.set(k, { nome: atual ? atual.nome : c, n: (atual ? atual.n : 0) + 1 });
    }
    return [...n.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }));
  }
  const mesmoCaderno = (a, b) => limparCaderno(a).toLocaleLowerCase('pt-BR') === limparCaderno(b).toLocaleLowerCase('pt-BR');

  // Livro guardado num texto: { fp, titulo, autor, tipo }, ou null.
  function limparLivro(l) {
    if (!l || typeof l !== 'object' || typeof l.fp !== 'string' || !/^[\w-]{1,64}$/.test(l.fp)) return null;
    const titulo = String(l.titulo || '').trim().slice(0, 300);
    if (!titulo) return null;
    return { fp: l.fp, titulo, autor: String(l.autor || '').trim().slice(0, 200), tipo: l.tipo === 'fisico' ? 'fisico' : 'pdf' };
  }

  const dataCurta = (t) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const vazio = '<p><br></p>';

  // O HTML de um texto novo de cada tipo.
  function modeloHtml(tipo, { livro = null, agora = Date.now() } = {}) {
    const l = limparLivro(livro);
    switch (tipoOk(tipo)) {
      case 'nota':
        return `<h1>Anotação de ${dataCurta(agora)}</h1>${vazio}`;
      case 'fichamento':
        return `<h1>Fichamento: ${l ? esc(l.titulo) : 'título do livro'}</h1>`
          + `<p><strong>Autor:</strong> ${l && l.autor ? esc(l.autor) : ''}</p>`
          + `<h2>Ideia central</h2>${vazio}`
          + `<h2>Citações</h2>${vazio}`
          + `<h2>Comentários</h2>${vazio}`
          + `<h2>Dúvidas e ligações com outras leituras</h2>${vazio}`;
      case 'resumo':
        return `<h1>Resumo: </h1>`
          + `<h2>Pontos principais</h2><ul><li><br></li></ul>`
          + `<h2>Conceitos</h2>${vazio}`
          + `<h2>Perguntas para revisar</h2><ol><li><br></li></ol>`;
      default:
        return vazio;
    }
  }

  // Grifos e notas do Leitor -> HTML para o fim do texto. "vindos": ids já trazidos antes (não repetem).
  // Devolve { html, ids, grifos, notas } (grifos e notas: quantos entraram agora).
  function anotacoesHtml(anot, vindos) {
    const ja = new Set(Array.isArray(vindos) ? vindos : []);
    const grifos = (anot && Array.isArray(anot.grifos) ? anot.grifos : []).filter((g) => g && g.texto && !ja.has(g.id));
    const notas = (anot && Array.isArray(anot.notas) ? anot.notas : []).filter((n) => n && n.texto && !ja.has(n.id));
    let html = '';
    if (grifos.length) {
      html += '<h2>Grifos do Leitor</h2>';
      html += grifos.map((g) => `<blockquote><p>“${esc(g.texto)}” (p. ${g.pagina})</p></blockquote>`).join('');
    }
    if (notas.length) {
      html += '<h2>Notas do Leitor</h2><ul>';
      html += notas.map((n) => `<li><strong>p. ${n.pagina}:</strong> ${esc(n.texto).replace(/\r?\n+/g, '<br>')}</li>`).join('');
      html += '</ul>';
    }
    return { html, ids: [...grifos, ...notas].map((x) => x.id), grifos: grifos.length, notas: notas.length };
  }

  const api = { TIPOS, tipoOk, nomeDoTipo, limparCaderno, cadernosDe, mesmoCaderno, limparLivro, modeloHtml, anotacoesHtml };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.AtelieEstudo = api;
})(typeof window !== 'undefined' ? window : globalThis);
