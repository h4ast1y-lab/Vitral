// Os ícones do Windows ficam escondidos enquanto o Vitral desenha as caixas. Esconder muda uma
// opção que o Windows guarda, então um arquivo-flag marca "fomos nós que escondemos": se o
// Vitral cair, o vigia (ou a próxima partida) vê o flag e mostra os ícones de novo.
const fs = require('fs');
const path = require('path');

function createIconsGuard({ setVisible, flagFile }) {
  const hasFlag = () => fs.existsSync(flagFile);
  const clearFlag = () => fs.rmSync(flagFile, { force: true });
  const flagOwner = () => {
    try { return fs.readFileSync(flagFile, 'utf8').trim(); } catch { return null; }
  };

  return {
    hide() {
      fs.mkdirSync(path.dirname(flagFile), { recursive: true });
      fs.writeFileSync(flagFile, String(process.pid));
      setVisible(false);
    },
    restore() {
      setVisible(true);
      clearFlag();
    },
    // owner (opcional): só restaura se o flag foi gravado por esse PID — o vigia usa isso para
    // não mexer nos ícones de um Vitral que já foi reaberto.
    recoverIfNeeded(owner) {
      if (!hasFlag()) return false;
      if (owner !== undefined && flagOwner() !== String(owner)) return false;
      setVisible(true);
      clearFlag();
      return true;
    },
  };
}

module.exports = { createIconsGuard };
