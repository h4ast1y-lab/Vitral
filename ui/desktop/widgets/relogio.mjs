// Relógio grande e a data por extenso.
import { clockText, dateText } from '../../shared/time.mjs';

export function render(root, theme, ctx) {
  const doc = root.ownerDocument;
  root.classList.add('relogio');
  const hora = doc.createElement('div');
  hora.className = 'hora';
  const data = doc.createElement('div');
  data.className = 'data';
  root.append(hora, data);
  ctx.every(1000, () => {
    const now = new Date();
    const h = clockText(now, theme.clock24 !== false);
    const d = dateText(now);
    if (hora.textContent !== h) hora.textContent = h;
    if (data.textContent !== d) data.textContent = d;
  });
}
