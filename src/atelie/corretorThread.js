// Thread do Corretor: carrega o dicionário (~0,3 s, ~100 MB) longe do processo principal, para não
// travar os widgets, e responde aos pedidos de revisão do Ateliê. Ver src/atelie/corretor.js.
const { parentPort } = require('worker_threads');
const { criarMotor } = require('./corretorMotor');

let motor = null;
parentPort.on('message', ({ id, blocos, opcoes }) => {
  try {
    if (!motor) motor = criarMotor();
    parentPort.postMessage({ id, ok: true, itens: motor.revisar(blocos, opcoes) });
  } catch (err) {
    parentPort.postMessage({ id, ok: false, erro: String(err && err.message || err) });
  }
});
