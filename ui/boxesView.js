// Lógica da aba Caixas e das caixas na prévia, sem DOM. Script comum no editor (window.boxesView)
// e módulo CommonJS nos testes. As posições vêm de desktopLayout.js, as mesmas da área de trabalho.
(function (root, layout) {
  const NOVOS = 'novos';
  const REFERENCE = { origin: { x: 0, y: 0 }, scale: 1 };

  const boxRows = (state) =>
    (state?.boxes || []).map((b) => ({ id: b.id, name: b.name, count: b.items.length, canDelete: b.id !== NOVOS }));

  function deleteQuestion(row) {
    const items = row.count === 0 ? 'Ela está vazia.'
      : row.count === 1 ? 'O item dela volta para Novos.'
      : `Os ${row.count} itens dela voltam para Novos.`;
    return `Apagar a caixa "${row.name}"?\n\n${items} Nenhum arquivo é apagado.`;
  }

  function newBoxName(state) {
    const taken = new Set((state?.boxes || []).map((b) => b.name.trim().toLowerCase()));
    if (!taken.has('nova caixa')) return 'Nova caixa';
    let n = 2;
    while (taken.has(`nova caixa ${n}`)) n++;
    return `Nova caixa ${n}`;
  }

  // Caixas fechadas no topo, à direita, em pixels da tela de referência, com o tamanho de cada uma
  // (sizes: desktopSizes do tema). scale: tamanho do conteúdo (1 = normal).
  function previewBoxes(state, sizes) {
    const closed = (state?.boxes || []).map((b) => ({ ...b, collapsed: true }));
    const specs = layout.boxSpecs(closed, REFERENCE, undefined, sizes);
    return closed.map((b) => {
      const { rect, radius, contentScale } = specs[`caixa:${b.id}`];
      return { id: b.id, name: b.name, ...rect, radius, scale: contentScale ?? 1 };
    });
  }

  const api = { boxRows, deleteQuestion, newBoxName, previewBoxes };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.boxesView = api;
})(this, typeof module === 'object' && module.exports ? require('./desktopLayout') : this.desktopLayout);
