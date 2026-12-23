// Janela "Navegador do Vitral": prévia do LibreWolf com o tema e as opções. Só desenha o estado que o
// processo principal manda e devolve comandos da lista do src/browser/index.js.
const api = window.navegador;
const $ = (id) => document.getElementById(id);
let state = null;
let notice = ''; // recado curto ao lado da versão (o estado novo chega logo e apagaria um texto solto)
let noticeTimer = 0;

function setTheme({ colors = {}, font = '', name = '' }) {
  const r = document.documentElement.style;
  const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : d);
  r.setProperty('--lw-frame', hex(colors.frame, '#2a2a33'));
  r.setProperty('--lw-frame-text', hex(colors.frameText, '#f1f0f7'));
  r.setProperty('--lw-card', hex(colors.card, '#1c1c22'));
  r.setProperty('--lw-card-text', hex(colors.cardText, '#ffffff'));
  r.setProperty('--lw-field', hex(colors.field, '#141418'));
  // O destaque do tema vale para a janela toda, como no editor.
  r.setProperty('--accent', hex(colors.accent, '#8b7cf6'));
  r.setProperty('--accent-text', hex(colors.accentText, '#ffffff'));
  const f = String(font).replace(/[^\p{L}\p{N} _-]/gu, '').trim();
  if (f) r.setProperty('--lw-font', `"${f}", "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif`);
  $('caption').textContent = `Prévia com as cores do tema "${name || 'Vitral'}".`;
}

const MB = (b) => `${Math.round(b / 1048576)} MB`;
const SOURCE = { vitral: 'baixado pelo Vitral', sistema: 'instalado no Windows', escolhido: 'escolhido por você' };
const PHASE = { 'versão': 'Procurando a versão mais nova…', baixando: 'Baixando o LibreWolf', descompactando: 'Descompactando…' };

function renderStatus(s) {
  const b = s.busy;
  $('progress').hidden = !b;
  if (b) {
    $('bar').style.transform = `scaleX(${b.pct || 0})`;
    $('status').textContent = b.phase === 'baixando' && b.bytes ? `${PHASE.baixando}: ${MB(b.bytes)}${b.pct ? ` (${Math.round(b.pct * 100)}%)` : ''}` : PHASE[b.phase] || 'Trabalhando…';
  } else if (s.found) {
    $('status').textContent = `LibreWolf ${s.version || ''} ${SOURCE[s.source] || ''}${s.running ? ' · aberto agora' : ''}. ${notice}`.replace(/\s+/g, ' ').trim();
  } else {
    $('status').textContent = 'O LibreWolf ainda não está neste computador. O Vitral baixa a versão portátil (uns 100 MB), sem instalar nada no Windows e sem pedir senha de administrador.';
  }
  $('error').hidden = !s.error;
  $('error').textContent = s.error || '';
  $('open').hidden = !s.found;
  $('open').disabled = !!b;
  $('install').hidden = s.found || !!b;
  $('update').hidden = !s.managed || s.source !== 'vitral' || !!b;
  $('automatic').hidden = !s.chosen;
  $('pending').hidden = !s.pending;
}

function renderLook(s) {
  const L = s.look;
  document.body.classList.toggle('compact', L.compact);
  document.body.classList.toggle('pill', L.tabs === 'pilula');
  document.body.classList.toggle('has-bg', L.bg !== 'none');
  const r = document.documentElement.style;
  r.setProperty('--dim', String(L.dim / 100));
  r.setProperty('--blur', `${L.blur * 0.6}px`);
  $('greet').textContent = L.greeting;
  $('greet').hidden = !L.greeting.trim();
  $('marks').hidden = !L.marks;
  for (const b of $('bgSeg').children) b.classList.toggle('on', b.dataset.bg === L.bg);
  for (const b of $('tabsSeg').children) b.classList.toggle('on', b.dataset.tabs === L.tabs);
  $('dim').disabled = L.bg === 'none';
  $('blur').disabled = L.bg === 'none';
  const set = (id, v) => { if (document.activeElement !== $(id)) $(id)[typeof v === 'boolean' ? 'checked' : 'value'] = v; };
  set('dim', String(L.dim)); set('blur', String(L.blur)); set('greeting', L.greeting);
  set('marksOn', L.marks); set('compact', L.compact);
  const P = s.privacy;
  set('fingerprint', P.fingerprint); set('keepData', P.keepData); set('strictDns', P.strictDns);
}

function renderExtensions(s) {
  const box = $('exts');
  const status = (e) => (!e.on ? '' : e.installed ? 'instalada' : e.ready ? 'entra quando o navegador abrir' : s.fetching ? 'baixando…' : 'entra quando o navegador abrir');
  if (box.children.length !== s.extensions.length) {
    box.replaceChildren(...s.extensions.map((e) => {
      const label = document.createElement('label');
      label.className = 'check';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.dataset.key = e.key;
      input.onchange = () => api.cmd('extension', { key: e.key, on: input.checked });
      const text = document.createElement('span');
      const name = document.createElement('b');
      name.className = 'ext-name';
      const tag = document.createElement('em');
      tag.className = 'ext-tag';
      const about = document.createElement('small');
      text.append(name, tag, about);
      label.append(input, text);
      return label;
    }));
  }
  s.extensions.forEach((e, i) => {
    const label = box.children[i];
    const input = label.querySelector('input');
    if (document.activeElement !== input) input.checked = e.on;
    label.querySelector('.ext-name').textContent = e.name;
    label.querySelector('.ext-tag').textContent = status(e);
    label.querySelector('small').textContent = e.about;
  });
}

function render(s) {
  state = s;
  renderExtensions(s);
  renderStatus(s);
  renderLook(s);
}

// ---------- comandos ----------
$('open').onclick = () => api.cmd('open');
$('install').onclick = () => api.cmd('install');
$('update').onclick = async () => {
  $('update').disabled = true;
  const r = await api.cmd('update');
  $('update').disabled = false;
  if (r !== false) return;
  notice = 'Já é a versão mais nova.';
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { notice = ''; if (state) renderStatus(state); }, 6000);
  if (state) renderStatus(state);
};
$('pickExe').onclick = () => api.cmd('pickExe');
$('automatic').onclick = () => api.cmd('automatic');
$('downloadPage').onclick = () => api.cmd('downloadPage');
$('exportTheme').onclick = () => api.cmd('exportTheme');

for (const b of $('bgSeg').children) b.onclick = () => (b.dataset.bg === 'foto' && !state?.look.hasPhoto ? api.cmd('photo') : api.cmd('look', { bg: b.dataset.bg }));
for (const b of $('tabsSeg').children) b.onclick = () => api.cmd('look', { tabs: b.dataset.tabs });
$('pickPhoto').onclick = () => api.cmd('photo');
$('dim').oninput = () => document.documentElement.style.setProperty('--dim', String($('dim').value / 100));
$('dim').onchange = () => api.cmd('look', { dim: Number($('dim').value) });
$('blur').oninput = () => document.documentElement.style.setProperty('--blur', `${$('blur').value * 0.6}px`);
$('blur').onchange = () => api.cmd('look', { blur: Number($('blur').value) });
$('greeting').oninput = () => { $('greet').textContent = $('greeting').value; $('greet').hidden = !$('greeting').value.trim(); };
$('greeting').onchange = () => api.cmd('look', { greeting: $('greeting').value });
$('marksOn').onchange = () => api.cmd('look', { marks: $('marksOn').checked });
$('compact').onchange = () => api.cmd('look', { compact: $('compact').checked });
for (const id of ['fingerprint', 'keepData', 'strictDns']) $(id).onchange = () => api.cmd('privacy', { [id]: $(id).checked });

api.onBackground((img) => { $('bg').style.backgroundImage = img ? `url("${img}")` : ''; });
api.onState(render);
api.onTheme(setTheme);
api.cmd('ready').then((r) => { if (!r) return; setTheme(r.theme); render(r.state); });
