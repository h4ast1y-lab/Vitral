const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const profile = require('../src/profile');

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

test('nome: limpo, com limite e com o nome antigo do tema como reserva', () => {
  assert.deepEqual(profile.normalize({ name: '  Ana   Clara ' }), { name: 'Ana Clara', photo: null });
  assert.equal(profile.normalize({ name: '' }, 'Marina').name, 'Marina');
  assert.equal(profile.normalize(undefined).name, 'Você');
  assert.equal(profile.normalize({ name: 'x'.repeat(90) }).name.length, profile.MAX_NAME);
});

test('foto: só arquivos que o próprio Vitral gravou', () => {
  assert.equal(profile.normalize({ photo: 'C:\\dados\\perfil\\foto-123.png' }).photo, 'C:\\dados\\perfil\\foto-123.png');
  assert.equal(profile.normalize({ photo: 'C:\\Windows\\system32\\algo.png' }).photo, null);
});

test('decodePhoto aceita só PNG em data URL', () => {
  assert.deepEqual(profile.decodePhoto(`data:image/png;base64,${PNG.toString('base64')}`), PNG);
  assert.equal(profile.decodePhoto(`data:image/jpeg;base64,${PNG.toString('base64')}`), null);
  assert.equal(profile.decodePhoto(`data:image/png;base64,${Buffer.from('não é png').toString('base64')}`), null);
  assert.equal(profile.decodePhoto('javascript:alert(1)'), null);
  assert.equal(profile.decodePhoto(null), null);
});

test('foto nova substitui a antiga; readSource lê imagens', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vitral-perfil-'));
  const a = profile.writePhoto(dir, PNG, 1);
  fs.writeFileSync(path.join(dir, 'outro.txt'), 'fica');
  const b = profile.writePhoto(dir, PNG, 2);
  assert.equal(fs.existsSync(a), false);
  assert.equal(fs.existsSync(b), true);
  assert.equal(fs.existsSync(path.join(dir, 'outro.txt')), true, 'só apaga as fotos do perfil');
  assert.match(profile.readSource(b), /^data:image\/png;base64,/);
  assert.throws(() => profile.readSource(path.join(dir, 'outro.txt')), /PNG, JPG/);
  profile.removePhotos(dir);
  assert.equal(fs.existsSync(b), false);
});

test('perfil guardado: nome e foto vão juntos para settings.json e para quem ouve', () => {
  const { createSettings } = require('../src/settings');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vitral-perfil-'));
  const settings = createSettings(path.join(root, 'settings.json'));
  const dir = path.join(root, 'perfil');
  const seen = [];
  const p = profile.createProfile({ settings, dir, legacyName: () => 'Do tema', toUrl: (f) => `vfile:${path.basename(f)}`, onChange: (v) => seen.push(v) });
  assert.deepEqual(p.view(), { name: 'Do tema', photo: null }, 'antes do perfil, vale o nome do tema');
  assert.deepEqual(p.setName('  Fulano '), { name: 'Fulano', photo: null });
  const withPhoto = p.savePhoto(`data:image/png;base64,${PNG.toString('base64')}`);
  assert.match(withPhoto.photo, /^vfile:foto-\d+\.png$/);
  assert.deepEqual(p.savePhoto('data:image/png;base64,AAAA'), { error: 'Não deu para guardar essa foto.' });
  assert.deepEqual(p.removePhoto(), { name: 'Fulano', photo: null });
  assert.equal(seen.length, 3);
  assert.deepEqual(settings.get().profile, { name: 'Fulano', photo: null });
  // Foto fora da pasta do perfil (settings.json mexido à mão) não é mostrada.
  settings.set({ profile: { name: 'Fulano', photo: path.join(root, 'foto-1.png') } });
  fs.writeFileSync(path.join(root, 'foto-1.png'), PNG);
  assert.equal(p.view().photo, null);
});

test('foto antiga presa por outro programa não impede guardar a nova', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vitral-perfil-'));
  const presa = path.join(dir, 'foto-1.png');
  fs.mkdirSync(presa); // rmSync sem recursive falha numa pasta, como falharia num arquivo preso
  const nova = profile.writePhoto(dir, PNG, 2);
  assert.equal(fs.existsSync(nova), true);
});
