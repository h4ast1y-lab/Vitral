// Pílula com o nome e a foto (ou a inicial) do perfil, e a saudação conforme a hora.
// Um clique na pílula abre o editor na aba Perfil.
import { greeting } from '../../shared/time.mjs';

export function render(root, theme, ctx) {
  const doc = root.ownerDocument;
  const el = (cls, text) => {
    const e = doc.createElement('div');
    e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const nome = (ctx.profile?.name || 'Você').trim() || 'Você';
  root.classList.add('saudacao');
  const pilula = el('pilula');
  pilula.title = 'Mudar nome e foto';
  const avatar = el('inicial', ([...nome][0] || '').toUpperCase());
  if (ctx.profile?.photo) {
    const img = doc.createElement('img');
    img.className = 'foto';
    img.alt = '';
    img.src = ctx.profile.photo;
    // Foto que não abre (apagada fora do Vitral): fica a inicial.
    img.addEventListener('error', () => img.remove());
    avatar.append(img);
  }
  pilula.append(el('nome', nome), avatar);
  pilula.addEventListener('click', () => ctx.api.openProfile?.());
  const ola = el('ola');
  root.append(pilula, ola);
  ctx.every(60000, () => { ola.textContent = `${greeting(new Date().getHours())}, ${nome}!`; });
}
