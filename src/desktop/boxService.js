// Caixas no processo principal: lê as pastas da área de trabalho, mantém a organização em dia,
// grava no disco e avisa quem desenha. Nunca mexe nos arquivos.
const path = require('path');
const { scanItems, watchItems } = require('./items');
const boxes = require('./boxes');
const store = require('./boxStore');

function createBoxService({ dirs, file, onChange = () => {} }) {
  let state = store.load(file);
  let items = new Map(); // id -> item
  let stopWatch = null;

  // Lê as pastas e devolve os ids que existem agora. Uma pasta que não deu para ler (OneDrive
  // sincronizando, permissão, disco de rede) não esvazia as caixas: os itens dela ficam onde estão.
  function scan() {
    const { items: list, unreadable } = scanItems(dirs);
    items = new Map(list.map((i) => [i.id, i]));
    const prefixes = unreadable.map((d) => path.join(d, path.sep).toLowerCase());
    const kept = state.boxes.flatMap((b) => b.items).filter((id) => prefixes.some((p) => id.startsWith(p)));
    return [...list.map((i) => i.id), ...kept];
  }

  // Gravar pode falhar (disco cheio, arquivo preso): a mudança fica na memória e vai para o disco
  // na próxima gravação. Sem isto o erro escaparia do vigia das pastas e o Electron mostraria uma
  // janela de erro (ou, na partida, a área de trabalho não subiria).
  const guardar = () => {
    try { store.save(file, state); } catch (err) { console.error('[vitral] caixas: não deu para gravar:', err.message); }
  };

  const commit = (next) => {
    if (next === state) return state;
    state = next;
    guardar();
    onChange();
    return state;
  };

  function refresh() {
    const next = boxes.reconcile(state, scan());
    if (JSON.stringify(next) !== JSON.stringify(state)) commit(next);
    else onChange(); // os itens podem ter mudado (nome, ícone) sem mudar as caixas
  }

  // importGroups: organização trazida de fora (iTop), aplicada uma vez, na primeira partida.
  function start({ importGroups } = {}) {
    state = boxes.reconcile(state, scan());
    if (importGroups) state = boxes.importBoxes(state, importGroups);
    guardar();
    stopWatch = watchItems(dirs, refresh);
  }

  function stop() {
    if (stopWatch) stopWatch();
    stopWatch = null;
  }

  // op: { type: 'move', itemId, toBoxId, index } | { type: 'toggle', id } |
  //     { type: 'sort', id, by } | { type: 'collapseAll', collapsed } |
  //     { type: 'create', name } | { type: 'rename', id, name } | { type: 'delete', id }
  function update(op) {
    switch (op?.type) {
      case 'move':
        if (!items.has(op.itemId)) return state;
        return commit(boxes.moveItem(state, op.itemId, op.toBoxId, op.index));
      case 'toggle':
        return commit(boxes.toggleBox(state, op.id));
      case 'sort':
        return commit(boxes.setSort(state, op.id, op.by));
      case 'collapseAll':
        return commit(boxes.setAllCollapsed(state, op.collapsed));
      case 'create':
        return commit(boxes.createBox(state, op.name).state);
      case 'rename':
        return commit(boxes.renameBox(state, op.id, op.name));
      case 'delete':
        return commit(boxes.deleteBox(state, op.id));
      case 'import':
        return commit(boxes.importBoxes(state, op.groups));
      default:
        return state;
    }
  }

  return {
    start,
    stop,
    update,
    state: () => state,
    item: (id) => items.get(id),
    items: () => [...items.values()],
    boxOf: (itemId) => state.boxes.find((b) => b.items.includes(itemId)),
  };
}

module.exports = { createBoxService };
