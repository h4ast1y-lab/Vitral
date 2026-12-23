// As 4 imagens mais recentes da pasta da galeria. Clicar faz o que o tema escolheu para aquela
// posição (galleryActions): abrir a pasta, as tarefas do dia, o leitor de PDF ou o Ateliê de Escrita.
export function render(root, theme, ctx) {
  const doc = root.ownerDocument;
  root.classList.add('galeria');
  let last = '';
  const load = () => ctx.api.gallery().then((srcs) => {
    const key = srcs.join('|');
    if (key === last && root.childElementCount) return;
    last = key;
    if (!srcs.length) {
      const vazio = doc.createElement('div');
      vazio.className = 'vazio';
      vazio.textContent = 'Nenhuma imagem na pasta da galeria';
      root.replaceChildren(vazio);
      return;
    }
    const actions = theme.galleryActions || [];
    root.replaceChildren(...srcs.slice(0, 4).map((src, i) => {
      const img = doc.createElement('img');
      img.alt = '';
      img.decoding = 'async'; // foto grande não trava os outros cartões enquanto abre
      img.src = src;
      const action = actions[i] || 'pasta';
      if (action === 'tarefas') img.title = 'Rotina';
      else if (action === 'leitor') img.title = 'Leitor de PDF';
      else if (action === 'atelie') img.title = 'Ateliê de Escrita';
      img.addEventListener('click', () => (ctx.galleryAction ? ctx.galleryAction(action, img) : ctx.api.openGallery()));
      return img;
    }));
  }, () => {});
  ctx.every(10 * 60000, load);
}
