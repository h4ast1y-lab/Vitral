// Processos para o detalhe do painel do sistema: o procs.ps1 roda só enquanto algum detalhe está
// aberto. Os processos com o mesmo nome (as várias janelas do Chrome, por exemplo) viram uma linha.
const { createPsLoop } = require('./psLoop');

// Processos que o Windows precisa para continuar de pé: nunca são finalizados pelo painel.
const PROTECTED = new Set([
  'system', 'registry', 'smss', 'csrss', 'wininit', 'winlogon', 'services', 'lsass', 'lsaiso', 'svchost',
  'dwm', 'fontdrvhost', 'memory compression', 'secure system', 'sihost', 'ctfmon', 'wudfhost', 'audiodg',
]);
const isProtected = (name) => PROTECTED.has(String(name || '').toLowerCase().replace(/\.exe$/, ''));

const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

// Junta as linhas do procs.ps1 por nome. Soma tudo, menos a placa de vídeo (limitada a 100%).
function aggregate(rows) {
  const by = new Map();
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!r || typeof r.n !== 'string' || !r.n) continue;
    const key = r.n.toLowerCase();
    let g = by.get(key);
    if (!g) {
      g = { name: r.n, pids: [], cpu: 0, mem: 0, read: 0, write: 0, other: 0, gpu: 0, gpuMem: 0, conns: 0 };
      by.set(key, g);
    }
    if (Number.isInteger(r.i)) g.pids.push(r.i);
    g.cpu += n(r.c);
    g.mem += n(r.m);
    g.read += n(r.r);
    g.write += n(r.w);
    g.other += n(r.o);
    g.gpu = Math.min(100, g.gpu + n(r.g));
    g.gpuMem += n(r.gm);
    g.conns += n(r.k);
  }
  return [...by.values()].map((g) => ({ ...g, cpu: Math.min(100, Math.round(g.cpu * 10) / 10), protected: isProtected(g.name) }));
}

let last = [];
const listeners = new Set();
const loop = createPsLoop('procs.ps1', {
  onData: (rows) => {
    last = aggregate(rows);
    listeners.forEach((fn) => fn(last));
  },
});

// on: algum detalhe abriu (true) ou todos fecharam (false).
function watch(on) {
  if (!on) return loop.stop();
  loop.start();
  if (last.length) setTimeout(() => listeners.forEach((fn) => fn(last)), 0);
}

// Finaliza os processos de uma linha (pelo nome que está na lista agora, nunca um pid qualquer).
function kill(name) {
  const g = last.find((x) => x.name.toLowerCase() === String(name || '').toLowerCase());
  if (!g) return { ok: false, error: 'Esse processo já não está aberto.' };
  if (g.pids.includes(process.pid)) return { ok: false, error: 'Esse é o próprio Vitral.' };
  if (g.protected) return { ok: false, error: 'O Windows precisa desse processo: ele não pode ser finalizado.' };
  let done = 0;
  let denied = 0;
  for (const pid of g.pids) {
    if (pid <= 4 || pid === process.pid) continue;
    try { process.kill(pid); done++; } catch { denied++; }
  }
  if (!done) return { ok: false, error: denied ? 'Sem permissão para finalizar (rode o Vitral como administrador).' : 'Nada para finalizar.' };
  return { ok: true, done, denied };
}

module.exports = { watch, kill, onChange: (fn) => listeners.add(fn), aggregate };
