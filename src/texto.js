// Texto de arquivos do Windows que não dizem em que codificação estão (.ini, .url): UTF-16 com BOM,
// UTF-8 (com ou sem BOM) ou ANSI (Windows-1252). Ler um ANSI como UTF-8 troca cada acento por "�", e
// gravar o arquivo de volta estragaria o texto para sempre.
const { isUtf8 } = require('buffer');

function decodeText(buf) {
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString('utf16le');
  if (!isUtf8(buf)) return new TextDecoder('windows-1252').decode(buf);
  return buf.toString('utf8').replace(/^\uFEFF/, '');
}

module.exports = { decodeText };
