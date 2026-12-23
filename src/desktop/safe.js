// Os widgets só podem pedir para abrir endereços da web, nunca arquivos ou programas.
function isWebUrl(value) {
  if (typeof value !== 'string' || !value) return false;
  try {
    const u = new URL(value);
    return (u.protocol === 'http:' || u.protocol === 'https:') && !!u.hostname;
  } catch {
    return false;
  }
}

// O editor aceita "youtube.com" sem o https:// (a prévia já mostra o ícone assim): aqui ele
// ganha o https:// que falta. Devolve o endereço pronto ou null se não for da web.
function toWebUrl(value) {
  if (typeof value !== 'string') return null;
  const v = value.trim();
  if (!v) return null;
  const full = /^[a-z][a-z0-9+.-]*:/i.test(v) && !/^[^:/]+:\d/.test(v) ? v : `https://${v}`;
  if (!isWebUrl(full)) return null;
  return new URL(full).href;
}

// O anfitrião e os cartões só mostram páginas do Vitral. Sem esta trava, um arquivo ou link solto em
// cima de um widget trocava o widget por ele.
function isOwnPage(value) {
  try { const u = new URL(value); return u.protocol === 'vitral:' && u.host === 'app'; } catch { return false; }
}

module.exports = { isWebUrl, toWebUrl, isOwnPage };
