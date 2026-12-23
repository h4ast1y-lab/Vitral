// Organização das caixas: funções puras que recebem um estado e devolvem outro, novo.
// Estado: { boxes: [{ id, name, collapsed, sort?, items: [idDoItem] }] }. "Novos" sempre existe.
const { dirname } = require('path').win32;

const NOVOS_ID = 'novos';

const novosBox = () => ({ id: NOVOS_ID, name: 'Novos', collapsed: false, items: [] });
const emptyState = () => ({ boxes: [novosBox()] });

const slug = (s) =>
  String(s || '').normalize('NFD').replace(/\p{M}/gu, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'caixa';

const clone = (state) => ({ boxes: state.boxes.map((b) => ({ ...b, items: [...b.items] })) });

function withNovos(s) {
  if (!s.boxes.some((b) => b.id === NOVOS_ID)) s.boxes.unshift(novosBox());
  return s;
}

const novos = (s) => s.boxes.find((b) => b.id === NOVOS_ID);

// Pasta de um item; null quando o id não tem pasta (a Lixeira, por exemplo).
const folderOf = (id) => {
  const d = dirname(id);
  return d === '.' ? null : d;
};

// Acerta as caixas com o que existe agora na área de trabalho:
// some o que sumiu, o que é novo vai para "Novos". Um único item renomeado na mesma pasta
// fica no lugar do antigo.
function reconcile(state, ids) {
  const s = withNovos(clone(state));
  const current = new Set(ids);
  const seen = new Set();
  for (const b of s.boxes) {
    b.items = b.items.filter((id) => {
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }
  const gone = [...seen].filter((id) => !current.has(id));
  const fresh = [...current].filter((id) => !seen.has(id));
  if (gone.length === 1 && fresh.length === 1 && folderOf(gone[0]) && folderOf(gone[0]) === folderOf(fresh[0])) {
    for (const b of s.boxes) {
      const i = b.items.indexOf(gone[0]);
      if (i >= 0) b.items[i] = fresh[0];
    }
    return s;
  }
  for (const b of s.boxes) b.items = b.items.filter((id) => current.has(id));
  novos(s).items.push(...fresh);
  return s;
}

// Põe o item na caixa de destino, na posição pedida (ou no fim), tirando-o de onde estava.
function moveItem(state, itemId, toBoxId, index) {
  if (!state.boxes.some((b) => b.id === toBoxId)) return state;
  const s = clone(state);
  for (const b of s.boxes) b.items = b.items.filter((id) => id !== itemId);
  const target = s.boxes.find((b) => b.id === toBoxId);
  const at = Number.isInteger(index) ? Math.max(0, Math.min(index, target.items.length)) : target.items.length;
  target.items.splice(at, 0, itemId);
  return s;
}

function createBox(state, name) {
  const s = clone(state);
  const base = slug(name);
  let id = base;
  for (let n = 2; s.boxes.some((b) => b.id === id); n++) id = `${base}-${n}`;
  s.boxes.push({ id, name: String(name || '').trim() || 'Caixa', collapsed: false, items: [] });
  return { state: s, id };
}

function renameBox(state, id, name) {
  const clean = String(name || '').trim();
  if (!clean || !state.boxes.some((b) => b.id === id)) return state;
  const s = clone(state);
  s.boxes.find((b) => b.id === id).name = clean;
  return s;
}

// Apagar uma caixa nunca apaga arquivos: os itens voltam para "Novos".
function deleteBox(state, id) {
  if (id === NOVOS_ID || !state.boxes.some((b) => b.id === id)) return state;
  const s = withNovos(clone(state));
  const box = s.boxes.find((b) => b.id === id);
  novos(s).items.push(...box.items);
  s.boxes = s.boxes.filter((b) => b.id !== id);
  return s;
}

function toggleBox(state, id) {
  if (!state.boxes.some((b) => b.id === id)) return state;
  const s = clone(state);
  const box = s.boxes.find((b) => b.id === id);
  box.collapsed = !box.collapsed;
  return s;
}

// Ordem em que a caixa mostra os ícones. 'manual' (o padrão) é a ordem de arrastar; as outras só
// mudam o desenho, a ordem manual continua guardada para quando voltar.
const SORTS = ['manual', 'nome', 'tipo', 'data'];

function setSort(state, id, by) {
  const box = state.boxes.find((b) => b.id === id);
  if (!box || !SORTS.includes(by) || (box.sort || 'manual') === by) return state;
  const s = clone(state);
  const b = s.boxes.find((x) => x.id === id);
  if (by === 'manual') delete b.sort;
  else b.sort = by;
  return s;
}

// Recolhe (ou abre) todas as caixas de uma vez.
function setAllCollapsed(state, collapsed) {
  if (state.boxes.every((b) => b.collapsed === !!collapsed)) return state;
  const s = clone(state);
  for (const b of s.boxes) b.collapsed = !!collapsed;
  return s;
}

// groups: [{ name, ids }] (por exemplo, as caixas do iTop). Reaproveita caixa com o mesmo nome
// e só move itens que já estão em alguma caixa.
function importBoxes(state, groups) {
  let s = withNovos(clone(state));
  const known = new Set(s.boxes.flatMap((b) => b.items));
  for (const g of groups || []) {
    const name = String(g.name || '').trim();
    if (!name) continue;
    let boxId = s.boxes.find((b) => b.name.trim().toLowerCase() === name.toLowerCase())?.id;
    if (!boxId) ({ state: s, id: boxId } = createBox(s, name));
    for (const id of g.ids || []) if (known.has(id)) s = moveItem(s, id, boxId);
  }
  return s;
}

module.exports = {
  NOVOS_ID, emptyState, reconcile, moveItem, createBox, renameBox, deleteBox, toggleBox, importBoxes,
  SORTS, setSort, setAllCollapsed,
};
