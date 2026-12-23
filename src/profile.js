// Perfil do usuário (nome e foto da saudação), o mesmo em todos os temas. O nome fica no
// settings.json; a foto, já recortada em quadrado pelo editor, na pasta "perfil" dos dados do app.
// createProfile junta as duas coisas; o resto são as regras (testadas sem Electron).
const fs = require('fs');
const path = require('path');

const DEFAULT_NAME = 'Você';
const MAX_NAME = 40;
const MAX_PHOTO_BYTES = 4 * 1024 * 1024; // a foto recortada (PNG de 320 px) fica bem abaixo disso
const MAX_SOURCE_BYTES = 40 * 1024 * 1024; // foto original escolhida, antes do recorte
const SOURCE_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp' };
const PHOTO_FILE = /^foto-\d+\.png$/;

const cleanName = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);

// legacyName: o nome que ficava em cada tema, antes de existir o perfil.
function normalize(p, legacyName) {
  return {
    name: cleanName(p?.name) || cleanName(legacyName) || DEFAULT_NAME,
    // path.win32 separa por \ e por /: o caminho é do Windows mesmo quando os testes rodam em outro sistema.
    photo: typeof p?.photo === 'string' && PHOTO_FILE.test(path.win32.basename(p.photo)) ? p.photo : null,
  };
}

// Foto escolhida no disco -> data URL, para o editor mostrar e recortar.
function readSource(file) {
  const type = SOURCE_TYPES[path.extname(String(file)).slice(1).toLowerCase()];
  if (!type) throw new Error('Escolha uma imagem PNG, JPG, GIF, BMP ou WebP.');
  if (fs.statSync(file).size > MAX_SOURCE_BYTES) throw new Error('Essa imagem é grande demais (mais de 40 MB).');
  return `data:${type};base64,${fs.readFileSync(file).toString('base64')}`;
}

// 'data:image/png;base64,...' vindo do editor -> Buffer. Só PNG de verdade, até 4 MB.
function decodePhoto(dataUrl) {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(String(dataUrl ?? ''));
  if (!m) return null;
  const buf = Buffer.from(m[1], 'base64');
  if (buf.length < 8 || buf.length > MAX_PHOTO_BYTES) return null;
  return buf.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' ? buf : null;
}

// Apaga as fotos guardadas, menos keep. Uma que não sai agora (presa por outro programa) fica para a
// próxima: não pode impedir a foto nova de ser guardada.
function removePhotos(dir, keep = null) {
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return; }
  for (const n of names) {
    const p = path.join(dir, n);
    if (!PHOTO_FILE.test(n) || p === keep) continue;
    try { fs.rmSync(p, { force: true }); } catch {}
  }
}

// Cada foto nova ganha um nome novo: a área de trabalho não fica mostrando a antiga, guardada em cache.
function writePhoto(dir, buf, now = Date.now()) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `foto-${now}.png`);
  fs.writeFileSync(file, buf);
  removePhotos(dir, file);
  return file;
}

// settings: src/settings.js; dir: pasta "perfil"; legacyName(): o nome do tema ativo (perfis de
// antes desta versão); toUrl: endereço da foto para as páginas; onChange(view): perfil novo gravado.
function createProfile({ settings, dir, legacyName = () => null, toUrl, onChange = () => {} }) {
  function read() {
    const s = settings.get();
    const p = normalize(s.profile, s.profile ? null : legacyName());
    const photoOk = p.photo && path.dirname(p.photo) === dir && fs.existsSync(p.photo);
    return { name: p.name, photo: photoOk ? p.photo : null };
  }
  // O perfil com a foto como endereço que as páginas conseguem abrir.
  const view = (p = read()) => ({ name: p.name, photo: p.photo ? toUrl(p.photo) : null });
  function save(p) {
    settings.set({ profile: { name: p.name, photo: p.photo } });
    const v = view(p);
    onChange(v);
    return v;
  }
  return {
    view,
    setName: (name) => save({ ...read(), name: cleanName(name) || DEFAULT_NAME }),
    savePhoto(dataUrl) {
      const buf = decodePhoto(dataUrl);
      if (!buf) return { error: 'Não deu para guardar essa foto.' };
      return save({ ...read(), photo: writePhoto(dir, buf) });
    },
    removePhoto() {
      removePhotos(dir);
      return save({ ...read(), photo: null });
    },
  };
}

module.exports = { DEFAULT_NAME, MAX_NAME, cleanName, normalize, readSource, decodePhoto, removePhotos, writePhoto, createProfile };
