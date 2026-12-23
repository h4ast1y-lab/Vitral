// A revisão do Ateliê pelo Corretor do Vitral, numa thread própria (corretorThread.js). A thread nasce
// no primeiro pedido e é encerrada quando o Ateliê fecha, devolvendo a memória do dicionário.
const path = require('path');
const { Worker } = require('worker_threads');

function createCorretor({ arquivo = path.join(__dirname, 'corretorThread.js'), limiteMs = 60000 } = {}) {
  let worker = null;
  let n = 0;
  const pendentes = new Map(); // id -> { resolve, timer }

  function falharTodos(code) {
    for (const [id, p] of pendentes) { clearTimeout(p.timer); p.resolve({ ok: false, code }); pendentes.delete(id); }
  }
  function iniciar() {
    if (worker) return worker;
    const w = new Worker(arquivo);
    w.on('message', (r) => {
      const p = pendentes.get(r && r.id);
      if (!p) return;
      clearTimeout(p.timer);
      pendentes.delete(r.id);
      p.resolve(r.ok ? { ok: true, itens: r.itens } : { ok: false, code: 'erro' });
    });
    // Só a thread atual responde pelos pedidos: uma encerrada por encerrar() já os devolveu.
    const morreu = () => { if (worker !== w) return; worker = null; falharTodos('erro'); };
    w.on('error', (err) => { console.error('[atelie] corretor:', err.message); morreu(); });
    w.on('exit', morreu);
    worker = w;
    return w;
  }

  // blocos: [{ texto, semMaiusculas }] -> { ok: true, itens: [[...], ...] } ou { ok: false, code }.
  function revisar(blocos, opcoes) {
    return new Promise((resolve) => {
      const id = ++n;
      const timer = setTimeout(() => { pendentes.delete(id); resolve({ ok: false, code: 'demorou' }); encerrar(); }, limiteMs);
      pendentes.set(id, { resolve, timer });
      try { iniciar().postMessage({ id, blocos, opcoes }); } catch { clearTimeout(timer); pendentes.delete(id); resolve({ ok: false, code: 'erro' }); }
    });
  }

  function encerrar() {
    const w = worker;
    worker = null;
    falharTodos('cancelado');
    if (w) w.terminate().catch(() => {});
  }

  return { revisar, encerrar, ativo: () => !!worker };
}

module.exports = { createCorretor };
