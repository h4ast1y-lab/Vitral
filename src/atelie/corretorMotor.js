// O Corretor do Vitral (extensions/corretor) fora do navegador: o mesmo motor da extensão do LibreWolf
// (dicionário do LibreOffice, erros comuns e regras de gramática), sem inteligência artificial e sem
// internet. Sem Electron, para poder testar; quem usa é a thread de src/atelie/corretorThread.js.
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', '..', 'extensions', 'corretor');
const Ortografia = require(path.join(DIR, 'lib', 'ortografia'));
const Gramatica = require(path.join(DIR, 'lib', 'gramatica'));
const Corretor = require(path.join(DIR, 'lib', 'corretor'));
const ErrosComuns = require(path.join(DIR, 'lib', 'comuns'));

const MAX_BLOCO = 60000;
const MAX_BLOCOS = 5000;
const CATS = ['ortografia', 'gramatica', 'pontuacao', 'estilo', 'maiusculas'];
const lista = (v, max) => (Array.isArray(v) ? v.filter((w) => typeof w === 'string' && w.trim()).map((w) => w.trim().slice(0, 80)).slice(0, max) : []);

function criarMotor(dir = DIR) {
  const ler = (f) => fs.readFileSync(path.join(dir, 'dict', f), 'utf8');
  const ortografia = Ortografia.create({ aff: ler('pt_BR.aff'), dic: ler('pt_BR.dic'), freq: ler('frequencia.txt') });
  const corretor = Corretor.create({ ortografia, gramatica: Gramatica, comuns: ErrosComuns });

  // blocos: [{ texto, semMaiusculas? }] -> para cada bloco, [{ inicio, fim, tipo, regra, msg, sugestoes }].
  // opcoes: { palavras: [dicionário pessoal], desligadas: [regras], abreviacoes: bool }
  function revisar(blocos, opcoes = {}) {
    ortografia.setWords(lista(opcoes.palavras, 5000));
    const desligadas = lista(opcoes.desligadas, 500);
    const base = { desligadas, abreviacoes: opcoes.abreviacoes === true, orcamentoMs: Infinity };
    return (Array.isArray(blocos) ? blocos.slice(0, MAX_BLOCOS) : []).map((b) => {
      const texto = typeof b?.texto === 'string' ? b.texto.slice(0, MAX_BLOCO) : '';
      if (!texto.trim()) return [];
      const categorias = b.semMaiusculas ? CATS.filter((c) => c !== 'maiusculas') : CATS;
      return corretor.revisar(texto, { ...base, categorias }).map((s) => ({
        inicio: s.inicio, fim: s.fim, tipo: s.tipo, regra: s.regra, msg: s.msg,
        sugestoes: Array.isArray(s.sugestoes) ? s.sugestoes : [], ...(s.palavra ? { palavra: s.palavra } : {}),
      }));
    });
  }
  return { revisar };
}

module.exports = { criarMotor, DIR };
