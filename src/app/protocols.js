// Protocolos próprios do Vitral:
// - vitral://app/...  as páginas do Vitral (editor, navegador, área de trabalho): só arquivos da pasta ui;
// - vfile://local/... imagens e vídeos do computador (papel de parede, galeria, ícones, foto do perfil).
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { Readable } = require('stream');
const { protocol, net } = require('electron');

const IMAGE = /\.(png|jpe?g|gif|bmp|webp)$/i;
const VIDEO_TYPES = { '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm' };
const notFound = () => new Response('', { status: 404 });

// Endereço vfile de um arquivo. encodeURIComponent deixa ' ( ) passarem, e eles quebram um url('...')
// do CSS (pasta "O'Brien"): também viram %xx.
const vfileUrl = (file) => (file
  ? `vfile://local/${encodeURIComponent(file).replace(/['()]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`
  : null);

// Precisa vir antes do app ficar pronto.
function registerSchemes() {
  protocol.registerSchemesAsPrivileged([
    { scheme: 'vfile', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
    { scheme: 'vitral', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  ]);
}

// Vídeo (bloco de mídia das outras telas): o player pede pedaços do arquivo (Range) para tocar em loop.
async function videoResponse(file, range) {
  let st;
  try { st = await fs.promises.stat(file); } catch { return notFound(); }
  if (!st.isFile()) return notFound();
  const size = st.size;
  const m = /^bytes=(\d*)-(\d*)$/.exec(range || '');
  // Arquivo vazio: não há byte para mandar (ler de 0 a -1 quebrava o pedido).
  if (size === 0) return new Response('', m ? { status: 416, headers: { 'content-range': 'bytes */0' } } : { status: 200 });
  let start = 0;
  let end = size - 1;
  if (m && (m[1] || m[2])) {
    if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(size - 1, Number(m[2])); }
    else start = Math.max(0, size - Number(m[2]));
    if (start > end || start >= size) return new Response('', { status: 416, headers: { 'content-range': `bytes */${size}` } });
  }
  const body = Readable.toWeb(fs.createReadStream(file, { start, end }));
  const headers = { 'content-type': VIDEO_TYPES[path.extname(file).toLowerCase()], 'accept-ranges': 'bytes', 'content-length': String(end - start + 1) };
  if (m) headers['content-range'] = `bytes ${start}-${end}/${size}`;
  return new Response(body, { status: m ? 206 : 200, headers });
}

// Caminho do endereço sem a barra do começo; null quando tem um % quebrado (decodeURIComponent lançaria).
function decodePath(pathname) {
  try { return decodeURIComponent(pathname.replace(/^\//, '')); } catch { return null; }
}

// Arquivo que sumiu (papel de parede apagado, pasta da galeria movida) responde 404, sem erro no console.
async function fileResponse(file) {
  try { await fs.promises.access(file); } catch { return notFound(); }
  return net.fetch(pathToFileURL(file).toString());
}

function registerProtocols(uiDir) {
  protocol.handle('vfile', (req) => {
    const file = decodePath(new URL(req.url).pathname);
    if (file === null) return new Response('', { status: 400 });
    if (Object.hasOwn(VIDEO_TYPES, path.extname(file).toLowerCase())) return videoResponse(file, req.headers.get('range'));
    if (!IMAGE.test(file)) return new Response('', { status: 403 });
    return fileResponse(file);
  });
  protocol.handle('vitral', async (req) => {
    const url = new URL(req.url);
    const rel = decodePath(url.pathname);
    if (rel === null) return new Response('', { status: 400 });
    const file = path.normalize(path.join(uiDir, rel));
    if (url.host !== 'app' || !file.startsWith(uiDir + path.sep)) return new Response('', { status: 403 });
    const res = await fileResponse(file);
    if (!res.ok || !/\.m?js$/i.test(file)) return res;
    return new Response(res.body, { status: res.status, headers: { 'content-type': 'text/javascript; charset=utf-8' } });
  });
}

const pageUrl = (page) => `vitral://app/${page}`;

module.exports = { registerSchemes, registerProtocols, vfileUrl, pageUrl, videoResponse, decodePath };
