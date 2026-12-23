// Imagem de um arquivo do jeito que o Explorer a mostra (ícone do programa, do atalho, da pasta,
// ou miniatura de foto e vídeo), em qualquer tamanho, via IShellItemImageFactory (via koffi).
// O Electron só dá 32 ou 48 px (app.getFileIcon) e, para muitos .exe, o ícone genérico de janela.
const koffi = require('koffi');
const { premultiply, lostAlpha, trimSmall } = require('../desktop/iconPixels');

const ole32 = koffi.load('ole32.dll');
const shell32 = koffi.load('shell32.dll');
const gdi32 = koffi.load('gdi32.dll');
const user32 = koffi.load('user32.dll');

koffi.struct('VITRAL_GUID', {
  a: 'uint32',
  b: 'uint16',
  c: 'uint16',
  d: koffi.array('uint8', 8),
});
koffi.struct('VITRAL_SIZE', { cx: 'int32', cy: 'int32' });

const CoInitializeEx = ole32.func('int32_t __stdcall CoInitializeEx(void *reserved, uint32_t mode)');
const SHCreateItemFromParsingName = shell32.func('int32_t __stdcall SHCreateItemFromParsingName(const char16_t *path, void *ctx, VITRAL_GUID *riid, _Out_ uintptr_t *item)');
const GetDC = user32.func('uintptr_t __stdcall GetDC(uintptr_t hwnd)');
const ReleaseDC = user32.func('int __stdcall ReleaseDC(uintptr_t hwnd, uintptr_t dc)');
const GetDIBits = gdi32.func('int __stdcall GetDIBits(uintptr_t dc, uintptr_t bitmap, uint32_t start, uint32_t lines, _Out_ void *bits, _Inout_ void *info, uint32_t usage)');
const GetObjectW = gdi32.func('int __stdcall GetObjectW(uintptr_t obj, int size, _Out_ void *out)');
const DeleteObject = gdi32.func('bool __stdcall DeleteObject(uintptr_t obj)');

// Métodos COM: chamados pela tabela virtual do objeto (IUnknown: 0..2; GetImage é o 3º método).
const Release = koffi.proto('uint32_t __stdcall VitralRelease(uintptr_t self)');
const GetImage = koffi.proto('int32_t __stdcall VitralGetImage(uintptr_t self, VITRAL_SIZE size, int32_t flags, _Out_ uintptr_t *bitmap)');

// {bcc18b79-ba16-442f-80c4-8a59c30c463b}
const IID_IShellItemImageFactory = { a: 0xbcc18b79, b: 0xba16, c: 0x442f, d: [0x80, 0xc4, 0x8a, 0x59, 0xc3, 0x0c, 0x46, 0x3b] };
const COINIT_APARTMENTTHREADED = 0x2;
const SIIGBF_RESIZETOFIT = 0x0;
const SIIGBF_ICONONLY = 0x4;
const DIB_RGB_COLORS = 0;
const PTR = 8;

// A thread principal do Electron já tem COM; isto só garante (e devolve S_FALSE nesse caso).
let comReady = false;
function ensureCom() {
  if (!comReady) {
    CoInitializeEx(null, COINIT_APARTMENTTHREADED);
    comReady = true;
  }
}

function method(obj, index) {
  const vtable = koffi.decode(BigInt(obj), 'uintptr_t');
  return koffi.decode(BigInt(vtable), index * PTR, 'uintptr_t');
}

// Pixels BGRA (de cima para baixo) de um HBITMAP de 32 bits.
function readBitmap(bitmap) {
  const info = Buffer.alloc(32); // BITMAP: type, width, height, widthBytes, planes, bitsPixel, bits
  if (!GetObjectW(bitmap, info.length, info)) return null;
  const width = info.readInt32LE(4);
  const height = Math.abs(info.readInt32LE(8));
  if (!width || !height) return null;
  const header = Buffer.alloc(44); // BITMAPINFOHEADER + 1 cor
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(width, 4);
  header.writeInt32LE(-height, 8); // negativo: linhas de cima para baixo
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  const bgra = Buffer.alloc(width * height * 4);
  const dc = GetDC(0);
  try {
    if (GetDIBits(dc, bitmap, 0, height, bgra, header, DIB_RGB_COLORS) !== height) return null;
  } finally {
    ReleaseDC(0, dc);
  }
  return { width, height, bgra };
}

// Imagem crua do Windows, com alfa pré-multiplicado, ou null.
function render(file, size, flags) {
  ensureCom();
  const out = [0];
  if (SHCreateItemFromParsingName(file, null, IID_IShellItemImageFactory, out) < 0 || !out[0]) return null;
  const factory = out[0];
  try {
    const bitmap = [0];
    const hr = koffi.call(method(factory, 3), GetImage, factory, { cx: size, cy: size }, flags, bitmap);
    if (hr < 0 || !bitmap[0]) return null;
    try {
      const img = readBitmap(bitmap[0]);
      if (img) img.alpha = premultiply(img.bgra);
      return img;
    } finally {
      DeleteObject(bitmap[0]);
    }
  } finally {
    koffi.call(method(factory, 2), Release, factory);
  }
}

// O que o Explorer mostra para o arquivo, em até size px: { width, height, bgra } ou null.
// thumbnail: aceita miniatura (foto, vídeo); se ela vier sem a transparência, usa o ícone.
function shellImage(file, size, { thumbnail = false } = {}) {
  let img = thumbnail ? render(file, size, SIIGBF_RESIZETOFIT) : null;
  if (!img || lostAlpha(img, img.alpha)) img = render(file, size, SIIGBF_ICONONLY) || img;
  return img && trimSmall(img);
}

module.exports = { shellImage };
