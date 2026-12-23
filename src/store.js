// Gravação e leitura segura dos arquivos de dados do Vitral (%APPDATA%\vitral): configurações,
// caixas, agenda, temas, navegador e caches. Um desligamento no meio de uma gravação nunca deixa
// um arquivo pela metade nem troca os dados do usuário por um arquivo vazio:
// - grava num temporário (.tmp), força o disco (fsync) e só então troca de lugar;
// - nos arquivos com cópia de segurança, o arquivo bom anterior vira .bak antes da troca;
// - ao ler, um arquivo estragado é guardado ao lado (.estragado-<hora>) e a cópia de segurança
//   (ou o temporário) entra no lugar.
const fs = require('fs');
const path = require('path');

// Texto ou Buffer, de uma vez, sem nunca deixar o arquivo pela metade.
function writeFileAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeFileSync(fd, data);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  renameComCalma(tmp, file);
}

// No Windows, antivírus, indexador ou backup podem segurar o arquivo por um instante e a troca
// falha com EPERM/EBUSY/EACCES. Tenta de novo algumas vezes (espera curta, síncrona) antes de desistir.
const PRESO = new Set(['EPERM', 'EBUSY', 'EACCES']);
function renameComCalma(from, to) {
  for (let i = 0; ; i++) {
    try { return fs.renameSync(from, to); } catch (err) {
      if (!PRESO.has(err.code) || i >= 5) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 15 * 2 ** i);
    }
  }
}

// O JSON de um arquivo (aceita BOM), já conferido por check; null quando não existe, não é JSON
// ou check recusa (devolve null ou lança erro).
function readJson(file, check = (d) => d) {
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); } catch { return null; }
  try { return check(data) ?? null; } catch { return null; }
}

// Lê com recuperação: arquivo -> .bak -> .tmp -> fallback(). Um arquivo que existe mas não abre
// fica guardado ao lado, para nada ser perdido de vez.
function loadJson(file, { check, fallback = () => null } = {}) {
  const main = readJson(file, check);
  if (main !== null) return main;
  if (fs.existsSync(file)) {
    try { fs.copyFileSync(file, `${file}.estragado-${Date.now()}`); } catch {}
  }
  return readJson(`${file}.bak`, check) ?? readJson(`${file}.tmp`, check) ?? fallback();
}

// Grava o JSON; com backup, o arquivo atual (se estiver bom) vira .bak antes.
function saveJson(file, value, { backup = true } = {}) {
  const text = JSON.stringify(value, null, 2);
  if (backup && readJson(file) !== null) {
    try { fs.copyFileSync(file, `${file}.bak`); } catch {}
  }
  writeFileAtomic(file, text);
}

module.exports = { writeFileAtomic, readJson, loadJson, saveJson };
