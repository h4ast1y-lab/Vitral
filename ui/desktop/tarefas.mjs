// Bloco da rotina. Abre no palco (widgets/palco.mjs) como a agenda do calendário: o fundo escurece, o
// vidro maior cresce e o bloco ocupa o mesmo lugar que a agenda ocupa (palco.agenda.card). A imagem
// da galeria que foi clicada voa até lá e vira o fundo, desfocado. Mostra a rotina de um dia da
// semana (rotina.json, src/rotina.js), cada dia com a sua lista; no dia de hoje, também o que está
// acontecendo agora, o que a agenda (agenda.json) tem para hoje e o que ficou para trás. Fechar faz o
// caminho de volta e devolve o painel e o calendário exatamente como eram.
import { rgba, textOn, isLight } from '../shared/color.mjs';
import { geometry, looks, overlap } from './widgets/palco.mjs';
import { holesMask } from './agenda.mjs';
import * as V from './lib/agendaView.mjs';
import { lerLinha, escreverLinha, faixa, agoraNa, fimEmMinutos, duracao, NOMES_LONGOS, INICIAIS, CURTOS } from './lib/rotinaTexto.mjs';

const EASE = {
  out: 'cubic-bezier(.16, 1, .3, 1)',
  inOut: 'cubic-bezier(.65, 0, .35, 1)',
  soft: 'cubic-bezier(.4, 0, .2, 1)',
  back: 'cubic-bezier(.34, 1.56, .64, 1)',
};

const svg = (body) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const ICON = {
  manha: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  tarde: svg('<path d="M12 3v2M5.6 5.6l1.4 1.4M3 13h2M19 13h2M17 7l1.4-1.4"/><path d="M7 17a5 5 0 0 1 10 0"/><path d="M3 21h18"/>'),
  noite: svg('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'),
  sem: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  close: svg('<path d="M18 6 6 18M6 6l12 12"/>'),
  trash: svg('<path d="M18 6 6 18M6 6l12 12"/>'),
  repeat: svg('<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>'),
  trazer: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
};
const TURNOS = [
  { id: 'manha', nome: 'Manhã' },
  { id: 'tarde', nome: 'Tarde' },
  { id: 'noite', nome: 'Noite' },
];

let session = null;
export const isOpen = () => !!session;

// Fecha com a animação (outra coisa vai abrir no palco).
export async function close() {
  await session?.close?.();
}
// Tarefas mudaram em outro lugar (agenda grande, outro dia): redesenha.
export function changed() {
  session?.changed?.();
}
// Fecha na hora, sem animação: o palco vai ser redesenhado.
export async function dismiss() {
  await session?.dismiss?.();
}

function addStyles(doc) {
  if (doc.querySelector('link[data-tarefas]')) return Promise.resolve();
  return new Promise((resolve) => {
    const link = doc.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'tarefas.css';
    link.dataset.tarefas = '';
    link.onload = link.onerror = () => resolve();
    doc.head.append(link);
  });
}

// Cópia pequena e já desfocada da imagem da galeria, para o fundo do bloco. Pronta antes de a animação
// começar: desfocar a foto a cada quadro, com o bloco crescendo, pesava na placa de vídeo.
function blurred(doc, img) {
  if (!img?.naturalWidth) return null;
  const canvas = doc.createElement('canvas');
  canvas.className = 'tf-foto tf-foto-desfocada';
  canvas.width = 480;
  canvas.height = Math.max(1, Math.round((480 * img.naturalHeight) / img.naturalWidth));
  const g = canvas.getContext('2d');
  g.filter = 'blur(6px) saturate(1.2)';
  // Passa das bordas, para o desfoque não clareá-las.
  g.drawImage(img, -14, -14, canvas.width + 28, canvas.height + 28);
  return canvas;
}

function setVars(el, theme) {
  const c = theme.colors;
  const vars = {
    '--accent': c.accent,
    '--accent-text': textOn(c.accent),
    '--accent-soft': rgba(c.accent, 0.2),
    '--accent-line': rgba(c.accent, 0.6),
    '--card': rgba(c.card, 0.92),
    '--card-2': rgba(c.card, 0.97),
    '--ink': c.cardText,
    '--ink-2': rgba(c.cardText, 0.66),
    '--ink-3': rgba(c.cardText, 0.4),
    '--line': rgba(c.cardText, 0.1),
    '--fill': rgba(c.cardText, 0.05),
    '--fill-2': rgba(c.cardText, 0.09),
    '--fill-3': rgba(c.cardText, 0.15),
  };
  for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v);
  el.style.colorScheme = isLight(c.card) ? 'light' : 'dark';
}

// api: window.vitral.desktop. stage: elementos do palco. target: retângulo do bloco (pixels da tela
// de referência; o anfitrião passa o da agenda). from: { src, rect, radius, img } da imagem clicada,
// ou null (abre do meio). holes(): janelas acima do palco. Devolve true se o bloco apareceu na tela.
export async function open({ api, theme, stage, target, from, holes }) {
  if (session) return false;
  const mine = { close: null, dismiss: null };
  session = mine;
  const forget = () => { if (session === mine) session = null; };
  try {
    return (await mount({ api, theme, stage, target, from, holes, mine, onClosed: forget })) === true;
  } catch (e) {
    console.error(`Tarefas: ${e.message}`);
    await mine.dismiss?.().catch(() => {});
    forget();
    return false;
  }
}

async function mount({ api, theme, stage, target, from, holes, mine, onClosed }) {
  const { win, doc, dim, furos, panel, card, mini, palco } = stage;
  const T = win.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.35 : 1;
  const life = new AbortController();
  const live = { signal: life.signal };
  // Até o bloco ter os seus close/dismiss de verdade (lá embaixo), um pedido de fechar cancela a abertura:
  // quem pediu (agenda abrindo, palco sendo redesenhado) não pode seguir com o bloco ainda montando.
  let cancelado = false;
  mine.close = mine.dismiss = async () => { cancelado = true; };
  await addStyles(doc);
  if (cancelado) { onClosed(); return false; }

  const h = (tag, cls, content, attrs) => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (tag === 'button') e.type = 'button';
    if (typeof content === 'string') e.textContent = content;
    else if (Array.isArray(content)) e.append(...content.filter(Boolean));
    else if (content?.html !== undefined) e.innerHTML = content.html; // só os ícones fixos daqui
    if (attrs) Object.assign(e, attrs);
    return e;
  };
  const play = (el, keyframes, o = {}) => el.animate(keyframes, {
    fill: 'backwards', ...o, duration: (o.duration ?? 400) * T, delay: (o.delay ?? 0) * T,
  });

  // Mudam se o bloco ficar aberto depois da meia-noite (o relógio lá embaixo confere).
  let today = V.isoOf(new Date());
  let hojeDia = String(V.dateOf(today).getDay());
  const agoraMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
  // dia: o dia da semana mostrado ('0' = domingo). Os "feitos" só valem vendo o dia de hoje.
  // rascunho: o que já foi digitado no item em edição (um redesenho no meio não apaga).
  const st = { dia: hojeDia, rotina: null, agenda: [], pending: [], editando: null, rascunho: null, copiando: null, opened: false, closing: false, hadFocus: false };

  // ---------- estrutura ----------
  const box = h('div', 'tf');
  setVars(box, theme);
  const foto = from?.src ? h('img', 'tf-foto', null, { src: from.src, alt: '', draggable: false }) : null;
  const desfocada = foto && blurred(doc, from.img);
  const veu = h('div', 'tf-veu');
  // O conteúdo já nasce no tamanho final: enquanto o bloco cresce em volta dele, os textos não são
  // quebrados de novo a cada quadro.
  const body = h('div', 'tf-corpo');
  Object.assign(body.style, { right: 'auto', bottom: 'auto', width: `${target.width}px`, height: `${target.height}px` });
  box.append(...[foto, desfocada, veu, body].filter(Boolean));

  const kicker = h('div', 'tf-kicker', 'Rotina');
  const title = h('div', 'tf-titulo');
  const sub = h('div', 'tf-sub');
  // Domingo a sábado: cada dia tem a sua lista.
  const tabs = INICIAIS.map((ini, i) => {
    const b = h('button', 'tf-tab tf-dia', ini, { title: NOMES_LONGOS[i] });
    b.addEventListener('click', () => setDia(String(i)));
    return b;
  });
  const closeBtn = h('button', 'tf-fechar', { html: ICON.close }, { title: 'Fechar (Esc)' });
  const head = h('header', 'tf-head', [
    h('div', 'tf-titulos', [kicker, title, sub]),
    h('div', 'tf-acoes', [h('div', 'tf-tabs tf-dias', tabs), closeBtn]),
  ]);

  // As três partes do dia, cada uma com a sua lista e o seu campo de adicionar.
  const cols = TURNOS.map((t) => {
    const list = h('ul', 'tf-lista');
    const faixaTurno = h('span', 'tf-col-faixa');
    const count = h('span', 'tf-conta');
    const input = h('input', 'tf-novo', null, { type: 'text', maxLength: 520, placeholder: 'Adicionar e Enter' });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(t.id, input); }
    });
    const col = h('section', `tf-col tf-${t.id}`, [
      h('div', 'tf-col-head', [h('span', 'tf-col-icon', { html: ICON[t.id] }), h('span', 'tf-col-nome', t.nome), faixaTurno, count]),
      list,
      h('label', 'tf-add', [h('span', 'tf-add-icon', { html: ICON.plus }), input]),
    ]);
    return { ...t, col, list, count, faixaTurno, input };
  });
  const grid = h('div', 'tf-grade', cols.map((c) => c.col));

  // ---------- lateral ----------
  // Agora: o item do horário, quanto falta e o que vem depois (só no dia de hoje).
  const agoraRotulo = h('div', 'tf-agora-rotulo');
  const agoraTitulo = h('div', 'tf-agora-titulo');
  const agoraDet = h('div', 'tf-agora-det');
  const agoraHora = h('div', 'tf-agora-hora');
  const agoraBarra = h('div', 'tf-agora-barra', [h('i')]);
  const agoraDepois = h('div', 'tf-agora-depois');
  const agoraCard = h('section', 'tf-agora', [agoraRotulo, agoraTitulo, agoraDet, agoraHora, agoraBarra, agoraDepois]);

  const barra = h('div', 'tf-barra', [h('i')]);
  const resumo = h('div', 'tf-resumo');
  const progresso = h('section', 'tf-progresso', [resumo, barra]);

  // Nota do dia (ex.: "Dia livre.").
  const obs = h('input', 'tf-obs', null, { type: 'text', maxLength: 500, placeholder: 'Uma nota para este dia (opcional)', spellcheck: true });
  // Uma vez só por mudança: o "change" do campo e a troca de dia (setDia) chegam juntos.
  let obsEnviada = null;
  const salvarObs = () => {
    const d = st.rotina?.dias?.[st.dia];
    const v = obs.value.trim();
    const chave = `${st.dia}\n${v}`;
    if (d && v !== d.obs && chave !== obsEnviada) { obsEnviada = chave; update({ type: 'obs', dia: st.dia, texto: obs.value }).finally(() => { obsEnviada = null; }); }
  };
  obs.addEventListener('change', salvarObs);
  obs.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); obs.blur(); } });
  const nota = h('section', 'tf-nota', [h('div', 'tf-lado-titulo', 'Nota do dia'), obs]);

  // O que a agenda tem para hoje (as tarefas e lembretes de antes continuam aqui).
  const atrasList = h('div', 'tf-atras-lista');
  const atrasAll = h('button', 'tf-atras-todas', 'Trazer todas');
  const atras = h('section', 'tf-atras', [
    h('div', 'tf-atras-head', [h('span', 'tf-atras-titulo', 'Ficou para trás'), atrasAll]),
    atrasList,
  ]);
  const agendaSec = h('section', 'tf-agenda');

  // Copiar a lista deste dia para outros (substitui a lista deles).
  const copiarBtn = h('button', 'tf-copiar', 'Copiar este dia para…');
  const copiarBox = h('div', 'tf-copiar-dias');
  copiarBtn.addEventListener('click', () => { st.copiando = st.copiando ? null : new Set(); renderCopiar(); });
  const dica = h('p', 'tf-dica', 'Hora no começo e detalhe depois do travessão: “14:00-15:30 Leitura — capítulo 5”. Clique num item para editar.');
  const ferramentas = h('section', 'tf-ferramentas', [copiarBtn, copiarBox, dica]);

  const lado = h('aside', 'tf-lado', [agoraCard, progresso, nota, atras, agendaSec, ferramentas]);
  const meio = h('div', 'tf-meio', [grid, lado]);
  body.append(head, meio);

  // ---------- dados ----------
  async function load() {
    const [r, days, pend] = await Promise.all([
      api.rotinaGet(today).catch(() => null),
      api.agendaRange(today, today).catch(() => ({})),
      api.agendaPending(today).catch(() => []),
    ]);
    st.rotina = r;
    st.agenda = (days?.[today]?.items || []).filter((it) => it.kind !== 'nota');
    st.pending = pend || [];
  }
  const diaAtual = () => st.rotina?.dias?.[st.dia] || { itens: [], obs: '' };
  const ehHoje = () => st.dia === hojeDia;
  // Os itens de ontem: o que começou ontem e passa da meia-noite (o sono) ainda é o de agora de madrugada.
  const itensDeOntem = () => st.rotina?.dias?.[String((Number(hojeDia) + 6) % 7)]?.itens || [];
  const feitos = () => new Set(ehHoje() ? (st.rotina?.hoje?.itens || []).filter((it) => it.feito).map((it) => it.id) : []);
  const hhmm = (m) => { const t = m % 1440; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };

  // Item da rotina: hora (coluna fixa), título e detalhe (clique para editar) e apagar; no dia de hoje,
  // também a caixinha de feito e o destaque de "agora".
  function rotinaRow(it, feito, agoraId) {
    const agora = it.id === agoraId;
    const li = h('li', `tf-item tf-rot${feito ? ' feita' : ''}${ehHoje() ? '' : ' sem-check'}${agora ? ' agora' : ''}`);
    li.dataset.id = it.id;
    if (st.editando === it.id) {
      const campo = h('input', 'tf-editar', null, { type: 'text', maxLength: 520, value: st.rascunho ?? escreverLinha(it), title: 'Enter salva, Esc cancela. Hora no começo, detalhe depois do travessão: 8:00-10:00 Estudo — capítulo 2' });
      campo.addEventListener('input', () => { st.rascunho = campo.value; });
      let feito2 = false;
      const terminar = (salvar) => {
        if (feito2) return;
        feito2 = true;
        st.editando = null;
        st.rascunho = null;
        const l = lerLinha(campo.value);
        if (salvar && l.texto && escreverLinha(l) !== escreverLinha(it)) update({ type: 'edit', dia: st.dia, id: it.id, ...l });
        else render();
      };
      campo.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); terminar(true); }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); terminar(false); }
      });
      campo.addEventListener('blur', () => terminar(true));
      li.classList.add('editando');
      li.append(campo);
      queueMicrotask(() => { campo.focus(); campo.setSelectionRange(campo.value.length, campo.value.length); });
      return li;
    }
    if (ehHoje()) {
      const check = h('button', 'tf-check', null, { title: feito ? 'Desmarcar' : 'Marcar como feito hoje' });
      check.addEventListener('click', () => update({ type: 'toggle', data: today, id: it.id }).then((ok) => { if (ok) pop(it.id); }));
      li.append(check);
    }
    // Hora empilhada (início em cima, fim embaixo): a coluna fica estreita e o texto ganha espaço.
    li.append(h('span', 'tf-faixa', [h('b', null, it.inicio), it.fim ? h('span', null, it.fim) : null], { title: faixa(it) }));
    const text = h('div', 'tf-texto', [
      h('div', 'tf-item-titulo', [h('span', null, it.texto), agora ? h('span', 'tf-agora-chip', 'agora') : null]),
      it.detalhe ? h('div', 'tf-item-det', it.detalhe) : null,
    ], { title: 'Clique para editar' });
    text.addEventListener('click', () => { st.editando = it.id; st.rascunho = null; render(); });
    const del = h('button', 'tf-apagar', { html: ICON.trash }, { title: `Tirar da lista de ${NOMES_LONGOS[st.dia].toLowerCase()}` });
    del.addEventListener('click', () => update({ type: 'remove', dia: st.dia, id: it.id }));
    li.append(text, del);
    return li;
  }

  // Item da agenda de hoje (como era antes): caixinha, texto e hora.
  function agendaRow(it) {
    const li = h('li', `tf-item tf-ag${it.done ? ' feita' : ''}`);
    li.dataset.id = it.id;
    const text = h('span', 'tf-texto', it.text);
    const extra = [];
    if (it.time) extra.push(h('span', 'tf-hora', it.time));
    if (it.repeat && it.repeat !== 'nao') extra.push(h('span', 'tf-rep', { html: ICON.repeat }, { title: V.REPEAT_LABELS[it.repeat] }));
    if (it.kind === 'tarefa') {
      const check = h('button', 'tf-check', null, { title: it.done ? 'Desmarcar' : 'Marcar como feita' });
      const toggle = () => updateAgenda({ type: 'toggle', id: it.id, date: today }).then((ok) => { if (ok) pop(it.id); });
      check.addEventListener('click', toggle);
      text.addEventListener('click', toggle);
      li.append(check);
    } else li.classList.add('sem-check');
    li.append(text, ...extra);
    return li;
  }

  // A linha é refeita ao marcar: a caixinha nova dá o pulinho.
  function pop(id) {
    const check = [...body.querySelectorAll('.tf-item')].find((li) => li.dataset.id === String(id))?.querySelector('.tf-check');
    if (check) play(check, [{ transform: 'scale(.7)' }, { transform: 'scale(1.15)', offset: 0.55 }, { transform: 'none' }], { duration: 360, easing: EASE.out });
  }

  function renderCopiar() {
    copiarBox.hidden = !st.copiando;
    copiarBtn.classList.toggle('on', !!st.copiando);
    if (!st.copiando) return;
    const outros = NOMES_LONGOS.map((n, i) => String(i)).filter((d) => d !== st.dia);
    const chips = outros.map((d) => {
      const b = h('button', `tf-chip${st.copiando.has(d) ? ' on' : ''}`, CURTOS[d], { title: NOMES_LONGOS[d] });
      b.addEventListener('click', () => { st.copiando.has(d) ? st.copiando.delete(d) : st.copiando.add(d); renderCopiar(); });
      return b;
    });
    const ok = h('button', 'tf-chip tf-chip-ok', st.copiando.size ? `Copiar (substitui ${st.copiando.size === 1 ? 'a lista desse dia' : 'as listas desses dias'})` : 'Escolha os dias');
    ok.disabled = !st.copiando.size;
    ok.addEventListener('click', async () => {
      const para = [...st.copiando];
      st.copiando = null;
      await update({ type: 'copiar', de: st.dia, para });
    });
    copiarBox.replaceChildren(h('span', 'tf-copiar-rotulo', `Copiar ${NOMES_LONGOS[st.dia].toLowerCase()} para:`), h('div', 'tf-chips', chips), ok);
  }

  // O quadro "Agora" (só hoje).
  function renderAgora(itens, ag) {
    agoraCard.hidden = !ehHoje();
    if (!ehHoje()) return;
    const m = agoraMin();
    const { atual, inicio: ini, fim, proximo } = ag;
    agoraCard.classList.toggle('livre', !atual);
    if (atual) {
      agoraRotulo.textContent = 'Agora';
      agoraTitulo.textContent = atual.texto;
      agoraDet.textContent = atual.detalhe || '';
      agoraDet.hidden = !atual.detalhe;
      agoraHora.textContent = `${faixa(atual)}${atual.fim ? '' : ` – ${hhmm(fim)}`} · falta${fim - m === 1 ? '' : 'm'} ${duracao(fim - m)}`;
      agoraBarra.hidden = false;
      agoraBarra.firstChild.style.transform = `scaleX(${Math.min(1, Math.max(0, (m - ini) / Math.max(1, fim - ini)))})`;
    } else {
      agoraRotulo.textContent = 'Agora';
      const primeiro = itens.find((it) => it.inicio);
      agoraTitulo.textContent = !primeiro ? 'Sem horários hoje'
        : !proximo ? 'Por hoje é só'
          : proximo === primeiro ? 'O dia ainda não começou' : 'Intervalo';
      agoraDet.hidden = true;
      agoraHora.textContent = proximo ? `Começa em ${duracao(Number(proximo.inicio.slice(0, 2)) * 60 + Number(proximo.inicio.slice(3)) - m)}` : '';
      agoraBarra.hidden = true;
    }
    agoraHora.hidden = !agoraHora.textContent;
    agoraDepois.hidden = !proximo;
    agoraDepois.textContent = proximo ? `Depois: ${proximo.texto} às ${proximo.inicio}` : '';
  }

  // Com o botão do mouse apertado, redesenhar trocaria as linhas no meio do clique (sair de um item em
  // edição clicando noutro) e o clique se perderia: o redesenho espera o botão soltar.
  let apertado = false;
  let adiado = false;
  box.addEventListener('pointerdown', () => { apertado = true; }, true);
  const soltou = () => {
    apertado = false;
    if (adiado) win.setTimeout(() => { if (adiado) render(); }, 0);
  };
  win.addEventListener('pointerup', soltou, { ...live, capture: true });
  win.addEventListener('pointercancel', soltou, { ...live, capture: true });

  function render() {
    adiado = apertado;
    if (adiado) return;
    const d = diaAtual();
    const nome = NOMES_LONGOS[st.dia];
    kicker.textContent = st.rotina?.nome || 'Rotina';
    title.textContent = nome;
    if (ehHoje()) {
      const t = V.dayTitle(today);
      sub.textContent = `Hoje, ${t.date.replace(/ de \d{4}$/, '')}`;
    } else sub.textContent = `${['Domingo', 'Sábado'].includes(nome) ? 'Todo' : 'Toda'} ${nome.toLowerCase()}`;
    tabs.forEach((b, i) => {
      b.classList.toggle('on', String(i) === st.dia);
      b.classList.toggle('hoje', String(i) === hojeDia);
    });
    if (doc.activeElement !== obs) obs.value = d.obs || '';

    const ag = ehHoje() ? agoraNa(d.itens, agoraMin(), itensDeOntem()) : { atual: null, fim: null, proximo: null };
    st.agoraId = ag.atual?.id ?? null;
    renderAgora(d.itens, ag);

    // A agenda só no dia de hoje.
    atras.hidden = !ehHoje() || !st.pending.length;
    atrasList.replaceChildren(...st.pending.map((it) => {
      const quando = V.relativeDay(it.date, today) || V.shortDate(it.date);
      const b = h('button', 'tf-trazer', { html: ICON.trazer }, { title: 'Trazer para hoje' });
      b.addEventListener('click', () => updateAgenda({ type: 'move', ids: [it.id], date: today }));
      return h('div', 'tf-atras-item', [h('span', 'tf-texto', it.text), h('span', 'tf-quando', quando), b]);
    }));
    atrasAll.hidden = st.pending.length < 2;
    agendaSec.hidden = !ehHoje() || !st.agenda.length;
    const rolagem = agendaSec.querySelector('.tf-lista')?.scrollTop || 0;
    const daAgenda = h('ul', 'tf-lista', st.agenda.map(agendaRow));
    agendaSec.replaceChildren(h('div', 'tf-lado-titulo', 'Da agenda, hoje'), daAgenda);
    if (rolagem) daAgenda.scrollTop = rolagem;

    const f = feitos();
    const by = { manha: [], tarde: [], noite: [] };
    for (const it of d.itens) (by[it.turno] || by.manha).push(it);
    for (const c of cols) {
      const list = by[c.id];
      c.list.replaceChildren(...(list.length
        ? list.map((it) => rotinaRow(it, f.has(it.id), ag.atual?.id))
        : [h('li', 'tf-vazio', `Nada ${c.id === 'manha' ? 'de manhã' : c.id === 'tarde' ? 'à tarde' : 'à noite'}.`)]));
      const n = list.filter((it) => f.has(it.id)).length;
      c.count.textContent = list.length ? (ehHoje() ? `${n}/${list.length}` : String(list.length)) : '';
      // "08:00 – 11:30": do primeiro horário ao último fim da parte do dia (um fim depois da
      // meia-noite, como o do sono, é o último). Só "20:00" quando começa e acaba no mesmo horário.
      const comHora = list.filter((it) => it.inicio);
      const ultimo = comHora.reduce((a, it) => (!a || fimEmMinutos(it) > fimEmMinutos(a) ? it : a), null);
      const ultimoTxt = ultimo && (ultimo.fim || ultimo.inicio);
      c.faixaTurno.textContent = !comHora.length ? ''
        : ultimoTxt === comHora[0].inicio ? ultimoTxt : `${comHora[0].inicio} – ${ultimoTxt}`;
      c.col.classList.toggle('vazia', !list.length);
      c.col.classList.toggle('com-agora', !!ag.atual && ag.atual.turno === c.id);
    }
    const total = d.itens.length;
    const feitas = d.itens.filter((it) => f.has(it.id)).length;
    barra.hidden = !ehHoje() || !total;
    barra.firstChild.style.transform = `scaleX(${total ? feitas / total : 0})`;
    resumo.textContent = !total ? `Nada na lista de ${nome.toLowerCase()}.`
      : !ehHoje() ? `${total} ${total === 1 ? 'item' : 'itens'}. Os feitos se marcam no próprio dia.`
        : feitas === total ? `Tudo feito: ${total} de ${total}` : `${feitas} de ${total} feitos hoje`;
    renderCopiar();
  }

  // Uma mudança de cada vez. Um erro numa delas não trava as seguintes.
  let busy = Promise.resolve();
  const depois = (fn) => {
    busy = busy.then(fn).catch((e) => { console.error(`Tarefas: ${e?.message || e}`); return false; });
    return busy;
  };
  // Cumprida com true quando a rotina aceitou e gravou a mudança.
  function update(op) {
    return depois(async () => {
      const r = await api.rotinaUpdate(op).catch(() => null);
      // Recusada (por exemplo, a rotina mudou no disco e o item já não existe): mostra a de agora.
      if (!r?.ok) { if (r?.error) console.error(`Rotina: ${r.error}`); await load(); render(); return false; }
      await load();
      render();
      return true;
    });
  }
  function updateAgenda(op) {
    return depois(async () => {
      const r = await api.agendaUpdate(op).catch(() => null);
      if (!r?.ok) { if (r?.error) console.error(`Agenda: ${r.error}`); return false; }
      await load();
      render();
      return true;
    });
  }
  async function add(turno, input) {
    const escrito = input.value;
    const l = lerLinha(escrito);
    if (!l.texto) return;
    input.value = '';
    // Recusado (ex.: itens demais no dia): o que foi digitado volta para o campo.
    if (!(await update({ type: 'add', dia: st.dia, turno, ...l })) && !input.value) input.value = escrito;
    input.focus();
  }
  function setDia(dia) {
    if (dia === st.dia) return;
    salvarObs();
    st.dia = dia;
    st.editando = null;
    st.rascunho = null;
    st.copiando = null;
    render();
    [...cols.map((c) => c.col), ...lado.children].forEach((el, i) => {
      if (el.hidden) return;
      play(el, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 360, delay: i * 35, easing: EASE.out });
    });
  }
  atrasAll.addEventListener('click', () => updateAgenda({ type: 'move', ids: st.pending.map((it) => it.id), date: today }));
  // Mudou na agenda grande, num lembrete ou noutra janela: redesenha.
  const onChanged = async () => {
    if (st.closing) return;
    await load();
    render();
  };
  mine.changed = onChanged;
  // O "agora" anda com o relógio (sem atrapalhar um item que está sendo editado). Só o quadro "Agora"
  // muda a cada volta; as listas são refeitas quando o item de agora troca (refazer tudo a cada 30 s
  // perderia a rolagem da agenda, o foco do teclado e um clique dado bem na hora). Passou da
  // meia-noite: "hoje" vira o dia novo e tudo é recarregado.
  const relogio = win.setInterval(() => {
    if (!st.opened || st.closing || st.editando) return;
    const agora = V.isoOf(new Date());
    if (agora !== today) {
      const eraHoje = ehHoje();
      today = agora;
      hojeDia = String(V.dateOf(agora).getDay());
      if (eraHoje) { st.dia = hojeDia; st.copiando = null; }
      load().then(() => { if (!st.closing) render(); }, () => {});
      return;
    }
    if (!ehHoje()) return;
    const d = diaAtual();
    const ag = agoraNa(d.itens, agoraMin(), itensDeOntem());
    if ((ag.atual?.id ?? null) !== st.agoraId) render();
    else renderAgora(d.itens, ag);
  }, 30000);
  life.signal.addEventListener('abort', () => win.clearInterval(relogio));

  // ---------- abrir e fechar ----------
  // Como a agenda: o palco vem para a frente (agendaRaise), o fundo escurece, o vidro maior cresce até
  // o tamanho da agenda e o cartão do calendário some por baixo do bloco. As animações que seguram
  // tudo aberto (held) são soltas no fim: painel e cartão voltam ao estilo de sempre deles.
  const start = from?.rect
    ? { ...from.rect, radius: from.radius ?? 22 }
    : { x: target.x + target.width * 0.04, y: target.y + target.height * 0.04, width: target.width * 0.92, height: target.height * 0.92, radius: 32 };
  const end = { ...target, radius: target.radius ?? 32 };
  Object.assign(box.style, geometry(end));

  const look = looks(theme, { acrylic: stage.acrylic, scale: stage.scale });
  const GEO = ['left', 'top', 'width', 'height', 'borderRadius'];
  const read = (el, props) => {
    const cs = win.getComputedStyle(el);
    return Object.fromEntries(props.map((p) => [p, cs[p]]));
  };
  const pick = (o, props) => Object.fromEntries(props.map((p) => [p, o[p]]));
  const rest = {
    panel: read(panel, [...GEO, 'boxShadow', 'opacity']),
    card: read(card, ['opacity']),
    mini: read(mini, ['opacity']),
  };
  const toPanel = palco.agenda?.panel;

  const holeList = stage.panelOn ? holes?.() || [] : [];
  const furado = holeList.length > 0;
  const held = [];
  const hold = (el, kf, o) => {
    const a = play(el, kf, { fill: 'both', ...o });
    held.push(a);
    return a;
  };
  const frame = () => new Promise((r) => win.requestAnimationFrame(r));
  const painted = async (n = 2, ms = 0) => {
    for (let i = 0; i < n; i++) await frame();
    if (ms) await new Promise((r) => win.setTimeout(r, ms));
  };
  const settle = (anims) => Promise.all(anims.map((a) => a.finished.catch(() => {})));
  const borda = (a) => `0 0 0 0 transparent, inset 0 0 0 3px rgba(255, 255, 255, ${a})`;
  const sombra = `0 34px 90px rgba(0, 0, 0, .42), inset 0 0 0 1px rgba(255, 255, 255, .06)`;

  async function animateOpen() {
    const anims = [];
    const add = (el, kf, o) => anims.push(hold(el, kf, o));
    add(dim, [{ opacity: 0 }, { opacity: 1 }], { duration: 620, easing: EASE.soft });
    if (toPanel) {
      add(panel, [pick(rest.panel, [...GEO, 'boxShadow']), { ...geometry(toPanel), boxShadow: look.panel.open.boxShadow }], { duration: 980, delay: 50, easing: EASE.out });
      if (!stage.panelOn) add(panel, [{ opacity: 0 }, { opacity: 1 }], { duration: 480, easing: EASE.soft });
    }
    // O calendário pequeno some por baixo do bloco (fica por cima do escurecimento, então não pode ficar).
    if (stage.cardOn) {
      add(card, [{ opacity: rest.card.opacity }, { opacity: 0 }], { duration: 360, delay: 120, easing: EASE.soft });
      add(mini, [{ opacity: rest.mini.opacity, filter: 'blur(0px)' }, { opacity: 0, filter: 'blur(8px)' }], { duration: 320, delay: 60, easing: EASE.soft });
    }
    if (from?.rect) {
      add(box, [geometry(start), geometry(end)], { duration: 980, easing: EASE.out });
      add(box, [{ boxShadow: borda(0.9) }, { boxShadow: sombra }], { duration: 700, delay: 120, easing: EASE.soft });
      if (desfocada) add(desfocada, [{ opacity: 0 }, { opacity: 1 }], { duration: 520, delay: 300, easing: EASE.soft });
      add(veu, [{ opacity: 0 }, { opacity: 1 }], { duration: 560, delay: 380, easing: EASE.soft });
    } else {
      add(box, [{ ...geometry(start), opacity: 0 }, { ...geometry(end), opacity: 1 }], { duration: 700, easing: EASE.out });
      add(box, [{ boxShadow: borda(0) }, { boxShadow: sombra }], { duration: 700, easing: EASE.soft });
    }
    const base = from?.rect ? 560 : 300;
    [...head.children].forEach((el, i) => {
      anims.push(play(el, [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 600, delay: base + i * 70, easing: EASE.out }));
    });
    cols.forEach((c, i) => {
      anims.push(play(c.col, [{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }], { duration: 620, delay: base + 100 + i * 70, easing: EASE.out }));
    });
    [...lado.children].filter((el) => !el.hidden).forEach((el, i) => {
      anims.push(play(el, [{ opacity: 0, transform: 'translateX(30px)' }, { opacity: 1, transform: 'none' }], { duration: 620, delay: base + 160 + i * 60, easing: EASE.out }));
    });
    add(closeBtn, [{ opacity: 0, transform: 'rotate(-90deg)' }, { opacity: 1, transform: 'none' }], { duration: 560, delay: base + 200, easing: EASE.back });
    await settle(anims);
  }

  async function animateClose() {
    box.getAnimations({ subtree: true }).forEach((a) => a.finish());
    const now = {
      panel: read(panel, [...GEO, 'boxShadow', 'opacity']),
      card: read(card, ['opacity']),
      mini: read(mini, ['opacity']),
      dim: read(dim, ['opacity']),
    };
    held.splice(0).forEach((a) => a.cancel());
    const anims = [];
    const add = (el, kf, o) => anims.push(hold(el, kf, o));
    add(body, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(8px)' }], { duration: 200, easing: EASE.soft });
    if (from?.rect) {
      add(veu, [{ opacity: 1 }, { opacity: 0 }], { duration: 320, delay: 80, easing: EASE.soft });
      if (desfocada) add(desfocada, [{ opacity: 1 }, { opacity: 0 }], { duration: 440, delay: 80, easing: EASE.soft });
      add(box, [{ ...geometry(end), boxShadow: sombra }, { ...geometry(start), boxShadow: borda(0.9) }], { duration: 680, delay: 140, easing: EASE.inOut });
    } else {
      add(box, [{ ...geometry(end), opacity: 1 }, { ...geometry(start), opacity: 0 }], { duration: 400, delay: 80, easing: EASE.soft });
    }
    if (toPanel) {
      add(panel, [pick(now.panel, [...GEO, 'boxShadow']), pick(rest.panel, [...GEO, 'boxShadow'])], { duration: 680, delay: 70, easing: EASE.inOut });
      add(panel, [{ opacity: now.panel.opacity }, { opacity: rest.panel.opacity }], { duration: 460, delay: 380, easing: EASE.soft });
    }
    if (stage.cardOn) {
      add(card, [{ opacity: now.card.opacity }, { opacity: rest.card.opacity }], { duration: 320, delay: 460, easing: EASE.soft });
      add(mini, [{ opacity: now.mini.opacity, filter: 'blur(6px)' }, { opacity: rest.mini.opacity, filter: 'blur(0px)' }], { duration: 300, delay: 540, easing: EASE.out });
    }
    add(dim, [{ opacity: now.dim.opacity }, { opacity: 0 }], { duration: 460, delay: 380, easing: EASE.soft });
    await settle(anims);
  }

  let raised = false;
  let ended = null;
  // Cumprida quando o bloco sumiu de vez (o palco já voltou para trás): quem pede para fechar no meio
  // da abertura espera por ela antes de pôr outra coisa no palco.
  let avisarFechado = null;
  const fechado = new Promise((resolve) => { avisarFechado = resolve; });
  function finish({ instant = false } = {}) {
    ended ??= (async () => {
      st.closing = true;
      life.abort();
      if (instant) held.splice(0).forEach((a) => a.cancel());
      // A imagem da galeria volta a aparecer antes de a cópia sumir (estão no mesmo lugar).
      if (from?.img) from.img.style.visibility = '';
      if (raised) {
        raised = false;
        try { await api.agendaLower(); } catch (e) { console.error(`Tarefas: ${e.message}`); }
      }
      if (furado && !instant) {
        await play(furos, [{ '--tapa': 0 }, { '--tapa': 1 }], { duration: 260, easing: EASE.soft, fill: 'forwards' }).finished.catch(() => {});
      }
      held.splice(0).forEach((a) => a.cancel());
      furos.getAnimations().forEach((a) => a.cancel());
      furos.classList.remove('furado');
      furos.style.removeProperty('--furos');
      box.remove();
      doc.body.classList.remove('tarefas-aberto');
      onClosed();
      avisarFechado();
    })();
    return ended;
  }

  async function close() {
    // Já fechando (animação ou fim em curso): responde só quando o bloco sumiu e o palco desceu, senão
    // quem espera (a agenda abrindo) subiria o palco e o fim deste o desceria por baixo dela.
    if (st.closing) return fechado;
    if (!st.opened) {
      // Ainda abrindo: fecha logo que a abertura terminar, e só então responde.
      st.wantClose = true;
      return fechado;
    }
    st.closing = true;
    doc.activeElement?.blur?.();
    try {
      await animateClose();
    } finally {
      await finish();
    }
    return ended;
  }

  closeBtn.addEventListener('click', () => close());
  // Clique fora do bloco (no fundo escurecido) fecha.
  doc.addEventListener('pointerdown', (e) => { if (st.opened && !box.contains(e.target)) close(); }, live);
  doc.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    // Com algo escrito num campo de adicionar, o Esc só sai do campo (o texto fica), como na agenda.
    if (e.target.classList?.contains('tf-novo') && e.target.value.trim()) e.target.blur();
    else close();
  }, live);
  win.addEventListener('focus', () => { st.hadFocus = true; }, live);
  win.addEventListener('blur', () => setTimeout(() => {
    if (st.hadFocus && !doc.hasFocus()) close();
  }, 120), live);

  mine.dismiss = () => finish({ instant: true });
  mine.close = () => close();

  // ---------- começo ----------
  await load();
  if (ended) return false;
  render();
  doc.body.classList.add('tarefas-aberto');
  box.style.visibility = 'hidden';
  stage.stage.append(box);
  box.getBoundingClientRect();
  if (furado) {
    // Furos só onde o bloco aberto vai cobrir (como a agenda).
    furos.style.setProperty('--furos', holesMask(holeList, overlap(palco.panel, target)));
    furos.classList.add('furado');
    await painted(3, 40);
  } else {
    await painted();
  }
  if (ended) return false;
  const up = !!(await api.agendaRaise());
  if (ended) {
    if (up) await api.agendaLower();
    return false;
  }
  raised = up;
  if (!raised) throw new Error('o palco não veio para a frente');
  box.style.visibility = '';
  if (from?.img) from.img.style.visibility = 'hidden';
  try {
    await animateOpen();
  } finally {
    st.opened = true;
  }
  if (st.wantClose) close();
  return true; // apareceu na tela
}
