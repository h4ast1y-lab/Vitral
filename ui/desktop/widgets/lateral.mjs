// Barra lateral: lupa (abre o buscador do tema) e um botão por site.
const LUPA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round">'
  + '<circle cx="10.5" cy="10.5" r="6.5" stroke-width="2.4"/><path d="M15.6 15.6 20.5 20.5" stroke-width="2.8"/></svg>';

export function render(root, theme, ctx) {
  const doc = root.ownerDocument;
  root.classList.add('lateral');

  const busca = doc.createElement('button');
  busca.className = 'busca';
  busca.title = 'Pesquisar';
  busca.innerHTML = LUPA;
  busca.addEventListener('click', () => ctx.api.openUrl(theme.searchUrl));
  root.append(busca);

  for (const link of theme.links || []) {
    const b = doc.createElement('button');
    b.className = 'site';
    b.title = link.name || link.url;
    b.addEventListener('click', () => ctx.api.openUrl(link.url));
    const letra = () => {
      const s = doc.createElement('span');
      s.className = 'letra';
      s.textContent = ([...(link.name || '').trim()][0] || '?').toUpperCase();
      b.replaceChildren(s);
    };
    letra();
    ctx.api.siteIcon(link.url).then((src) => {
      if (!src) return;
      const img = doc.createElement('img');
      img.alt = '';
      img.onload = () => b.replaceChildren(img);
      img.src = src;
    }, () => {});
    root.append(b);
  }
}
