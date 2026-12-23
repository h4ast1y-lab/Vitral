// Ordem e busca dos ícones de uma caixa, sem DOM (testadas em test/caixas.test.mjs).
// items: { id: { name, kind, mtime } }.

const KIND_ORDER = { folder: 0, shortcut: 1, file: 2, recycle: 3 };
const collator = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });
const extOf = (name) => {
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(i + 1).toLowerCase() : '';
};

// ids na ordem pedida: 'manual' (a de arrastar), 'nome', 'tipo' (pastas, atalhos, arquivos por
// extensão) ou 'data' (o mais novo primeiro). A Lixeira fica sempre no fim quando a ordem é automática.
export function sortIds(ids, items, by = 'manual') {
  if (!by || by === 'manual') return [...ids];
  const byName = (a, b) => collator.compare(items[a].name, items[b].name);
  const last = (id) => (items[id].kind === 'recycle' ? 1 : 0);
  const cmp = {
    nome: byName,
    tipo: (a, b) => (KIND_ORDER[items[a].kind] ?? 2) - (KIND_ORDER[items[b].kind] ?? 2)
      || (items[a].kind === 'file' ? collator.compare(extOf(items[a].name), extOf(items[b].name)) : 0)
      || byName(a, b),
    data: (a, b) => (items[b].mtime || 0) - (items[a].mtime || 0) || byName(a, b),
  }[by];
  if (!cmp) return [...ids];
  return [...ids].sort((a, b) => last(a) - last(b) || cmp(a, b));
}

// Posição de soltura na lista guardada da caixa (all), a partir da posição entre os ícones que
// aparecem (index, contado sem o arrastado). A lista pode ter itens que não aparecem agora.
export function dropIndex(all, shown, dragged, index) {
  const rest = all.filter((id) => id !== dragged);
  const at = rest.indexOf(shown.filter((id) => id !== dragged)[index]);
  return at < 0 ? rest.length : at;
}

// Texto sem acento e em minúsculas, para "cafe" achar "Café".
export const fold = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

// O item aparece na busca? Todas as palavras digitadas precisam estar no nome, em qualquer ordem.
export function matches(item, query) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const name = fold(item?.name);
  return words.every((w) => name.includes(w));
}
