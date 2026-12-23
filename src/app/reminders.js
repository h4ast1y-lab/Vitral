// Lembretes da agenda: avisos do Windows na hora marcada (e até 6 horas depois, se o PC estava
// desligado). Clicar no aviso abre a agenda naquele dia.
const fs = require('fs');

// Notification e timers podem ser trocados nos testes (sem Electron).
function startReminders({ agenda, icon, onOpen, Notification = require('electron').Notification, timers = { setTimeout, setInterval } }) {
  const notices = new Set(); // avisos na tela (sem referência, o clique no aviso se perde)

  function show(r) {
    if (!Notification.isSupported()) return;
    const n = new Notification({
      title: r.late ? `Lembrete das ${r.time} (atrasado)` : `Lembrete · ${r.time}`,
      body: r.text,
      ...(fs.existsSync(icon) ? { icon } : {}),
    });
    notices.add(n);
    const forget = () => notices.delete(n);
    n.on('click', () => { forget(); onOpen(r.day); });
    n.on('close', forget);
    n.on('failed', (_e, err) => { forget(); console.error('[vitral] lembrete:', err); });
    n.show();
  }

  // Roda num relógio: um erro aqui (aviso que o Windows recusou, arquivo preso) não pode escapar,
  // senão o Electron mostraria uma janela de erro a cada 20 segundos.
  function check() {
    try {
      for (const r of agenda.due(new Date())) {
        agenda.notified(r.id, r.day);
        try { show(r); } catch (err) { console.error('[vitral] lembrete:', err); }
      }
    } catch (err) { console.error('[vitral] lembretes:', err); }
  }

  timers.setTimeout(check, 5000);
  timers.setInterval(check, 20000);
  return { check };
}

module.exports = { startReminders };
