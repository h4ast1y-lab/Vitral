// O que está tocando no Windows (Spotify, navegador...) com voltar, tocar/pausar e avançar.
// Ícones da fonte Segoe Fluent Icons / MDL2 Assets.
const g = (code) => String.fromCharCode(code);
const ICON = { prev: g(0xE892), play: g(0xE768), pause: g(0xE769), next: g(0xE893) };

export function render(root, theme, ctx) {
  const doc = root.ownerDocument;
  const el = (tag, cls, text) => {
    const e = doc.createElement(tag);
    e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  root.classList.add('player');
  const titulo = el('div', 'titulo', 'Nada tocando');
  const artista = el('div', 'artista', '');
  const botao = (cls, icon, label, cmd) => {
    const b = el('button', cls, icon);
    b.title = label;
    b.addEventListener('click', () => ctx.media.command(cmd));
    return b;
  };
  const toggle = botao('toggle', ICON.play, 'Tocar ou pausar', 'toggle');
  const botoes = el('div', 'botoes');
  botoes.append(botao('prev', ICON.prev, 'Anterior', 'prev'), toggle, botao('next', ICON.next, 'Próxima', 'next'));
  const info = el('div', 'info');
  info.append(titulo, artista, botoes);
  root.append(el('div', 'disco'), info);

  ctx.onMedia((np) => {
    const parado = !np || np.status === 'Closed' || !np.title;
    const tocando = !parado && np.status === 'Playing';
    titulo.textContent = parado ? 'Nada tocando' : np.title;
    artista.textContent = parado ? '' : np.artist || '';
    toggle.textContent = tocando ? ICON.pause : ICON.play;
    root.classList.toggle('tocando', tocando);
  });
}
