// O que está tocando agora (media.ps1 em segundo plano) e os botões do player.
const { createPsLoop } = require('./psLoop');

const COMMANDS = ['toggle', 'next', 'prev'];
let current = { title: '', artist: '', status: 'Closed', app: '' };
const listeners = new Set();

const loop = createPsLoop('media.ps1', {
  input: true,
  onData: (np) => {
    current = np;
    listeners.forEach((fn) => fn(current));
  },
});

module.exports = {
  start: () => loop.start(),
  stop: () => loop.stop(),
  command: (cmd) => { if (COMMANDS.includes(cmd)) loop.write(cmd); },
  now: () => current,
  onChange: (fn) => listeners.add(fn),
};
