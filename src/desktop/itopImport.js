// Lê a organização das caixas do iTop Easy Desktop, para a primeira organização do Vitral.
// Só lê: nunca mexe nos arquivos do iTop nem nos da área de trabalho.
//   %LOCALAPPDATA%\iTop Easy Desktop\BoxConfig.ini → uma seção [Box_...] por caixa (BoxName, IsDir)
//   %LOCALAPPDATA%\iTop Easy Desktop\Data\Box_....dat → um caminho por linha, na ordem da caixa
// Os dois em UTF-16 LE com BOM. Caixas ligadas a uma pasta (IsDir=1) ficam de fora: o conteúdo
// delas não está na área de trabalho.
const fs = require('fs');
const path = require('path');
const { decodeText } = require('../texto');

const defaultDir = () => path.join(process.env.LOCALAPPDATA || '', 'iTop Easy Desktop');

const readText = (file) => decodeText(fs.readFileSync(file));

const lines = (text) => text.split(/\r?\n/).map((l) => l.trim());

// [{ id, values: { chave: valor } }] na ordem do arquivo.
function parseIni(text) {
  const sections = [];
  for (const line of lines(text)) {
    const head = /^\[(.+)\]$/.exec(line);
    if (head) sections.push({ id: head[1], values: {} });
    else if (sections.length && line.includes('=')) {
      const at = line.indexOf('=');
      sections.at(-1).values[line.slice(0, at)] = line.slice(at + 1);
    }
  }
  return sections;
}

const isWindowsPath = (line) => /^[a-z]:\\/i.test(line);

function readPaths(file) {
  try {
    return lines(readText(file)).filter(isWindowsPath);
  } catch {
    return [];
  }
}

// -> Array<{ name, paths }> | null (null = iTop não está no PC)
function readItopBoxes(dir = defaultDir()) {
  let config;
  try {
    config = readText(path.join(dir, 'BoxConfig.ini'));
  } catch {
    return null;
  }
  return parseIni(config)
    .filter((s) => s.id.startsWith('Box_') && s.values.BoxName?.trim() && s.values.IsDir !== '1')
    .map((s) => ({ name: s.values.BoxName.trim(), paths: readPaths(path.join(dir, 'Data', `${s.id}.dat`)) }));
}

// Caminhos → ids dos itens do Vitral (o mesmo caminho absoluto, em minúsculas).
const itopGroups = (boxes) => (boxes || []).map((b) => ({ name: b.name, ids: b.paths.map((p) => p.toLowerCase()) }));

module.exports = { readItopBoxes, itopGroups };
