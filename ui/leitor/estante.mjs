// Estante do leitor: os PDFs (abertos ou só guardados), os livros de papel, as coleções ("Estudos",
// "Filosofia"...) e o tempo de leitura. Um livro pode estar em várias coleções. Só a organização fica no
// Vitral (src/leitor/index.js guarda em leitor.json): os arquivos nunca são movidos nem copiados.
// Cada livro tem "fp": a impressão digital do PDF ou o id do livro físico ("fis-...").
import { resumoPdf } from './mesa.mjs';
import { icone } from './icones.mjs';
import { STATUS, STATUS_UM, duracao, diaCurto } from './lib/tempo.mjs';

const $ = (s) => document.querySelector(s);
const nomeDe = (arquivo) => String(arquivo).split(/[\\/]/).pop().replace(/\.pdf$/i, '');
const porNome = (a, b) => a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' });
const TIPO_LIVRO = 'application/x-vitral-livro';

function quando(ms) {
  if (!ms) return '';
  // Dias do calendário, não blocos de 24 horas: o que foi aberto ontem à noite é "ontem".
  const meiaNoite = (t) => new Date(t).setHours(0, 0, 0, 0);
  const dias = Math.round((meiaNoite(Date.now()) - meiaNoite(ms)) / 86400000);
  if (dias <= 0) return 'hoje';
  if (dias === 1) return 'ontem';
  if (dias < 30) return `há ${dias} dias`;
  const d = new Date(ms);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

// Capa desenhada para um livro sem imagem: duas cores tiradas do título.
function corDe(texto) {
  let h = 0;
  for (const ch of String(texto)) h = (h * 31 + ch.codePointAt(0)) % 360;
  return h;
}
export function capaGerada(capa, l) {
  const h = corDe(l.nome);
  capa.classList.add('gerada');
  capa.style.background = `linear-gradient(155deg, hsl(${h} 42% 38%), hsl(${(h + 40) % 360} 38% 16%))`;
  const t = document.createElement('div');
  t.className = 'gen';
  t.innerHTML = '<b></b><small></small>';
  t.firstChild.textContent = l.nome;
  t.lastChild.textContent = l.autor || '';
  capa.append(t);
}
export const ehFisico = (l) => l?.tipo === 'fisico';

export function criarEstante({ api, aviso, carregando, abrirMenu, fecharMenu, abrirArquivo, docAtual, erroDe, abrirFicha, ler, onDados }) {
  const el = $('#estante');
  const grade = $('#recentes');
  const chips = $('#colecoes');
  const barra = $('#colecaoBarra');
  const abas = $('#abasStatus');
  const tempoEl = $('#tempo');
  let dados = { livros: [], colecoes: [], vista: { colecao: '', ordem: 'recentes', status: 'lendo' }, tempo: null, meta: { minutosDia: 0 }, cronometro: null };
  // Campos abertos no meio da estante: { texto } é o que já foi digitado (null: ainda nada).
  let editandoMeta = null;
  let criando = null; // { fps, texto } enquanto o campo "nova coleção" está aberto
  let renomeando = null;
  let apagando = false;
  let cartoes = new Map(); // fp -> { chave, img, el }: um livro que não mudou não é refeito

  // Troca o conteúdo de uma parte da estante. Tirar da página um campo com o cursor faz o navegador
  // avisar que ele perdeu o foco: isso não é a pessoa terminando, e o que ela digitou continua no
  // campo novo.
  let trocando = false;
  function trocar(onde, ...filhos) {
    trocando = true;
    try { onde.replaceChildren(...filhos); } finally { trocando = false; }
  }
  // Campo de texto de uma linha: Enter ou sair dele termina(true), Esc termina(false).
  function ligarCampo(campo, estado, inicial, terminar) {
    campo.value = estado.texto ?? inicial;
    campo.addEventListener('input', () => { estado.texto = campo.value; });
    campo.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); terminar(true); }
      if (e.key === 'Escape') { e.preventDefault(); terminar(false); }
    });
    campo.addEventListener('blur', () => { if (!trocando && campo.isConnected) terminar(true); });
    queueMicrotask(() => { campo.focus(); if (estado.texto == null) campo.select(); });
  }

  const colecao = () => dados.colecoes.find((c) => c.id === dados.vista.colecao) || null;
  const livro = (fp) => dados.livros.find((l) => l.fp === fp) || null;
  const colecoesDe = (fp) => dados.colecoes.filter((c) => c.livros.includes(fp));

  function receber(novo) {
    if (!novo || !Array.isArray(novo.livros)) return;
    dados = {
      livros: novo.livros,
      colecoes: novo.colecoes || [],
      vista: { colecao: '', ordem: 'recentes', status: 'lendo', ...dados.vista, ...novo.vista },
      tempo: novo.tempo || dados.tempo,
      meta: novo.meta || dados.meta,
      cronometro: novo.cronometro ?? null,
    };
    if (dados.vista.colecao && !colecao()) dados.vista.colecao = '';
    onDados?.(dados);
  }
  // Uma resposta do Vitral com a estante nova: guarda, avisa o erro e redesenha.
  function aplicar(r, erroPadrao = '') {
    receber(r);
    if (r?.erro) aviso(r.erro, true);
    else if (!r && erroPadrao) aviso(erroPadrao, true);
    if (!el.hidden) desenhar();
    return r;
  }
  // Muda um livro: físico (título, página, status, notas, capa...) ou a ficha do PDF (status, autor, notas).
  async function mudarLivro(fp, campos) {
    const l = livro(fp);
    if (!l) return null;
    try {
      return aplicar(ehFisico(l) ? await api.cmd('fisico', { op: 'mudar', id: fp, ...campos }) : await api.cmd('ficha', { fp, ...campos }));
    } catch (err) { aviso(`Não deu para salvar: ${erroDe(err)}`, true); return null; }
  }
  function setVista(v) {
    dados.vista = { ...dados.vista, ...v };
    renomeando = null;
    apagando = false;
    api.cmd('estanteVista', dados.vista).catch(() => {});
    desenhar();
  }

  let vez = 0; // se a estante foi escondida enquanto os dados vinham, ela não volta sozinha
  async function mostrar() {
    const minha = ++vez;
    receber(await api.cmd('estante').catch(() => null));
    if (minha !== vez) return;
    desenhar();
    el.hidden = false;
    if (!docAtual()) $('#bAbrir').focus();
  }
  const esconder = () => { vez++; el.hidden = true; fecharMenu(); };

  // ---------- desenhar ----------
  function desenhar() {
    desenharTempo();
    desenharAbas();
    desenharChips();
    desenharBarra();
    desenharLivros();
  }

  // Tempo lido: hoje (contra a meta), 7 dias, sequência e total, e as barras dos últimos 14 dias.
  function desenharTempo() {
    const t = dados.tempo;
    if (!t) { tempoEl.replaceChildren(); return; }
    const meta = dados.meta?.minutosDia || 0;
    const caixa = (valor, rotulo, extra) => {
      const d = document.createElement('div');
      d.className = 'stat';
      d.innerHTML = '<b></b><span></span>';
      d.firstChild.textContent = valor;
      d.lastChild.textContent = rotulo;
      if (extra) d.append(extra);
      return d;
    };
    // Hoje e a meta (clique para mudar a meta).
    const hoje = caixa(duracao(t.hoje), meta ? `hoje · meta ${duracao(meta * 60)}` : 'hoje');
    hoje.classList.add('hoje');
    if (meta) {
      const b = document.createElement('div');
      b.className = 'meta-barra';
      b.innerHTML = '<i></i>';
      b.firstChild.style.width = `${Math.min(100, Math.round((t.hoje / (meta * 60)) * 100))}%`;
      hoje.classList.toggle('batida', t.hoje >= meta * 60);
      hoje.append(b);
    }
    if (editandoMeta) {
      const campo = document.createElement('input');
      campo.type = 'number';
      campo.min = '0';
      campo.max = '1440';
      campo.step = '5';
      campo.placeholder = 'min';
      campo.className = 'campo-meta';
      campo.title = 'Minutos por dia (0 ou vazio: sem meta)';
      let feito = false;
      const terminar = async (salvar) => {
        if (feito) return;
        feito = true;
        editandoMeta = null;
        if (salvar) aplicar(await api.cmd('meta', { minutosDia: Number(campo.value) || 0 }).catch(() => null), 'Não deu para salvar a meta.');
        else desenharTempo();
      };
      ligarCampo(campo, editandoMeta, meta || '', terminar);
      const linha = document.createElement('label');
      linha.className = 'meta-linha';
      linha.append('Meta: ', campo, ' min por dia');
      hoje.append(linha);
    } else {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'link';
      b.textContent = meta ? 'mudar a meta' : 'pôr uma meta diária';
      b.addEventListener('click', () => { editandoMeta = { texto: null }; desenharTempo(); });
      hoje.append(b);
    }
    const seq = t.sequencia === 1 ? '1 dia' : `${t.sequencia} dias`;
    // Últimos 14 dias.
    const graf = document.createElement('div');
    graf.className = 'dias';
    const max = Math.max(meta * 60, ...t.ultimos.map((d) => d.seg), 1);
    for (const d of t.ultimos) {
      const col = document.createElement('div');
      col.className = 'dia';
      col.title = `${diaCurto(d.dia)}: ${duracao(d.seg)}`;
      const barraDia = document.createElement('i');
      barraDia.style.height = `${d.seg ? Math.max(6, Math.round((d.seg / max) * 100)) : 0}%`;
      if (meta && d.seg >= meta * 60) barraDia.className = 'batida';
      col.append(barraDia);
      graf.append(col);
    }
    if (meta) {
      const linhaMeta = document.createElement('div');
      linhaMeta.className = 'linha-meta';
      linhaMeta.style.bottom = `${Math.round((meta * 60 / max) * 100)}%`;
      graf.append(linhaMeta);
    }
    const grafCaixa = document.createElement('div');
    grafCaixa.className = 'stat graf';
    grafCaixa.append(graf);
    const legenda = document.createElement('span');
    legenda.textContent = 'últimos 14 dias';
    grafCaixa.append(legenda);
    trocar(tempoEl, hoje, caixa(duracao(t.semana), 'nos últimos 7 dias'), caixa(seq, 'de sequência'), caixa(duracao(t.total), 'no total'), grafCaixa);
  }

  // Abas de status, contando só os livros da coleção escolhida.
  function desenharAbas() {
    const base = daColecao();
    const v = dados.vista.status;
    const itens = [...STATUS, ['todos', 'Todos']].map(([k, rot]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(v === k));
      b.className = v === k ? 'on' : '';
      b.innerHTML = '<span></span><small></small>';
      b.firstChild.textContent = rot;
      b.lastChild.textContent = k === 'todos' ? base.length : base.filter((l) => l.status === k).length;
      b.addEventListener('click', () => setVista({ status: k }));
      // Soltar um livro numa aba muda o status dele.
      if (k !== 'todos') {
        b.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes(TIPO_LIVRO)) { e.preventDefault(); b.classList.add('alvo'); } });
        b.addEventListener('dragleave', () => b.classList.remove('alvo'));
        b.addEventListener('drop', (e) => {
          b.classList.remove('alvo');
          const fp = e.dataTransfer.getData(TIPO_LIVRO);
          if (!fp) return;
          e.preventDefault();
          e.stopPropagation();
          mudarStatus(fp, k);
        });
      }
      return b;
    });
    abas.replaceChildren(...itens);
  }
  async function mudarStatus(fp, status) {
    const l = livro(fp);
    if (!l || l.status === status) return;
    const r = await mudarLivro(fp, { status });
    if (r && !r.erro) aviso(`"${l.nome}" em ${STATUS_UM[status].toLowerCase()}.`);
  }

  function chip(nome, conta, { on = false, id = '' } = {}) {
    const b = document.createElement('button');
    b.className = `colecao-chip${on ? ' on' : ''}`;
    b.dataset.colecao = id;
    b.innerHTML = `<span></span><small>${conta}</small>`;
    b.firstChild.textContent = nome;
    b.addEventListener('click', () => setVista({ colecao: id }));
    if (id) {
      b.title = `Coleção "${nome}" (arraste um PDF para cá para pôr nela; botão direito: mais)`;
      b.addEventListener('contextmenu', (e) => { e.preventDefault(); menuColecao(id, { left: e.clientX, right: e.clientX, width: 0, bottom: e.clientY }); });
      // Soltar um livro da estante em cima da coleção põe o livro nela.
      b.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes(TIPO_LIVRO)) { e.preventDefault(); b.classList.add('alvo'); } });
      b.addEventListener('dragleave', () => b.classList.remove('alvo'));
      b.addEventListener('drop', (e) => {
        b.classList.remove('alvo');
        const fp = e.dataTransfer.getData(TIPO_LIVRO);
        if (!fp) return;
        e.preventDefault();
        e.stopPropagation();
        por(id, [fp], true);
      });
    }
    return b;
  }

  function desenharChips() {
    const v = dados.vista;
    const lista = [...dados.colecoes].sort((a, b) => porNome(a.nome, b.nome));
    const itens = [chip('Todos', dados.livros.length, { on: !v.colecao }), ...lista.map((c) => chip(c.nome, c.livros.length, { on: v.colecao === c.id, id: c.id }))];
    if (criando) {
      const campo = document.createElement('input');
      campo.className = 'chip-campo';
      campo.placeholder = 'Nome da coleção';
      campo.maxLength = 60;
      campo.spellcheck = false;
      let feito = false;
      const terminar = async (criar) => {
        if (feito) return;
        feito = true;
        const nome = campo.value.trim();
        const fps = criando?.fps || [];
        criando = null;
        if (criar && nome) await criarColecao(nome, fps);
        else desenharChips();
      };
      ligarCampo(campo, criando, '', terminar);
      itens.push(campo);
    } else {
      const nova = document.createElement('button');
      nova.className = 'colecao-chip nova';
      nova.innerHTML = `${icone('mais', 'width="14" height="14"')}<span>Nova coleção</span>`;
      nova.addEventListener('click', () => novaColecao());
      itens.push(nova);
    }
    const ordem = document.createElement('div');
    ordem.className = 'seg ordem';
    for (const [o, rot, dica] of [['recentes', 'Recentes', 'Os lidos por último primeiro'], ['nome', 'A–Z', 'Pelo nome']]) {
      const b = document.createElement('button');
      b.textContent = rot;
      b.title = dica;
      b.classList.toggle('on', v.ordem === o);
      b.addEventListener('click', () => setVista({ ordem: o }));
      ordem.append(b);
    }
    trocar(chips, ...itens, ordem);
  }

  function desenharBarra() {
    const c = colecao();
    barra.hidden = !c;
    if (!c) { trocar(barra); return; }
    const titulo = document.createElement(renomeando ? 'input' : 'h2');
    if (renomeando) {
      titulo.className = 'renomear';
      titulo.maxLength = 60;
      titulo.spellcheck = false;
      let feito = false;
      const terminar = async (salvar) => {
        if (feito) return;
        feito = true;
        renomeando = null;
        const nome = titulo.value.trim();
        if (salvar && nome && nome !== c.nome) await mudar({ op: 'renomear', id: c.id, nome });
        else desenhar();
      };
      ligarCampo(titulo, renomeando, c.nome, terminar);
    } else {
      titulo.textContent = c.nome;
      titulo.title = 'Duplo clique para renomear';
      titulo.addEventListener('dblclick', () => { renomeando = { texto: null }; desenharBarra(); });
    }
    const conta = document.createElement('span');
    conta.className = 'conta-colecao';
    conta.textContent = c.livros.length === 1 ? '1 livro' : `${c.livros.length} livros`;
    const botao = (texto, ic, acao, classe = 'ghost') => {
      const b = document.createElement('button');
      b.className = `btn ${classe}`;
      b.innerHTML = `${icone(ic, 'width="15" height="15"')}<span></span>`;
      b.lastChild.textContent = texto;
      b.addEventListener('click', acao);
      return b;
    };
    const acoes = document.createElement('div');
    acoes.className = 'linha';
    if (apagando) {
      const p = document.createElement('span');
      p.className = 'pergunta';
      p.textContent = 'Apagar a coleção? Os PDFs e as anotações continuam.';
      acoes.append(p, botao('Não', 'fechar', () => { apagando = false; desenharBarra(); }), botao('Apagar', 'lixo', () => apagarColecao(c.id), 'danger'));
    } else {
      acoes.append(
        botao('Pôr PDFs…', 'mais', () => escolherParaPor(c.id), 'primary'),
        botao('Renomear', 'texto', () => { renomeando = { texto: null }; desenharBarra(); }),
        botao('Apagar coleção', 'lixo', () => { apagando = true; desenharBarra(); }),
      );
    }
    const esq = document.createElement('div');
    esq.className = 'colecao-nome';
    esq.append(titulo, conta);
    trocar(barra, esq, acoes);
  }

  const daColecao = () => {
    const c = colecao();
    return c ? c.livros.map(livro).filter(Boolean) : [...dados.livros];
  };
  function visiveis() {
    const st = dados.vista.status;
    const lista = daColecao().filter((l) => st === 'todos' || l.status === st);
    if (dados.vista.ordem === 'nome') lista.sort((a, b) => porNome(a.nome, b.nome));
    else lista.sort((a, b) => Math.max(b.aberto, b.adicionado || 0) - Math.max(a.aberto, a.adicionado || 0));
    return lista;
  }

  function desenharLivros() {
    // Um cartão que sai da página no meio de um arrasto não avisa que o arrasto acabou.
    chips.classList.remove('recebendo');
    abas.classList.remove('recebendo');
    const c = colecao();
    const lista = visiveis();
    const st = dados.vista.status;
    if (!lista.length) {
      grade.innerHTML = '<div class="vazio-painel"></div>';
      const nomeSt = st === 'todos' ? '' : ` em "${STATUS.find(([k]) => k === st)[1]}"`;
      grade.firstChild.textContent = c && !daColecao().length
        ? `Nenhum livro em "${c.nome}" ainda. Arraste PDFs do computador para cá, use "Pôr PDFs…" ou, em Todos, arraste um livro até a coleção.`
        : dados.livros.length ? `Nenhum livro${nomeSt}${c ? ` na coleção "${c.nome}"` : ''}. Arraste um livro até uma aba para mudar o status dele.`
          : 'A estante está vazia. Abra um PDF ou cadastre um livro físico.';
      return;
    }
    const doc = docAtual();
    const cron = dados.cronometro;
    const primeiro = dados.vista.ordem === 'recentes' && !c ? lista[0] : null;
    const novos = new Map();
    const feitos = lista.map((r) => {
      const fisico = ehFisico(r);
      const destaque = r === primeiro && doc?.fp !== r.fp;
      const suas = c ? [] : colecoesDe(r.fp).map((x) => x.nome).sort(porNome);
      // Tudo o que aparece no cartão ou muda o que ele faz.
      const { capa: img, ...resto } = r;
      const chave = JSON.stringify([resto, destaque, cron?.livro === r.fp, st === 'todos', c?.id, c?.nome, suas, quando(r.aberto)]);
      const velho = cartoes.get(r.fp);
      if (velho && velho.chave === chave && velho.img === img) { novos.set(r.fp, velho); return velho.el; }
      const el = document.createElement('div');
      novos.set(r.fp, { chave, img, el });
      el.className = `livro${r.existe ? '' : ' sumiu'}${destaque ? ' primeiro' : ''}${fisico ? ' fisico' : ''}${cron?.livro === r.fp ? ' lendo-agora' : ''}`;
      el.dataset.fp = r.fp;
      el.title = fisico ? `${r.nome}${r.autor ? ` · ${r.autor}` : ''}\nClique para ver a ficha` : r.arquivo;
      el.draggable = true;
      const capa = document.createElement('div');
      capa.className = 'capa';
      if (r.capa) capa.style.backgroundImage = `url("${r.capa}")`;
      else if (fisico) capaGerada(capa, r);
      if (fisico) {
        const selo = document.createElement('span');
        selo.className = 'selo';
        selo.textContent = 'papel';
        capa.append(selo);
      }
      const lida = document.createElement('div');
      lida.className = 'barra-lida';
      lida.innerHTML = '<i></i>';
      lida.firstChild.style.width = `${Math.round((r.progresso || 0) * 100)}%`;
      capa.append(lida);
      const nome = document.createElement('div');
      nome.className = 'nome';
      nome.textContent = r.nome;
      const info = document.createElement('div');
      info.className = 'info';
      const tempo = r.seg ? ` · ${duracao(r.seg)}` : '';
      info.textContent = fisico
        ? (r.pagina ? `pág. ${r.pagina}${r.paginas ? ` de ${r.paginas}` : ''}${tempo}` : `${r.paginas ? `${r.paginas} págs. · ` : ''}não começado${tempo}`)
        : !r.existe ? 'arquivo não encontrado'
          : r.aberto ? `pág. ${(r.pagina || 0) + 1} de ${r.paginas || '?'}${tempo || ` · ${quando(r.aberto)}`}`
            : `${r.paginas === 1 ? '1 pág.' : `${r.paginas || '?'} págs.`} · ainda não aberto`;
      el.append(capa, nome, info);
      // Em "Todos", o status aparece em cada livro.
      if (st === 'todos') {
        const s = document.createElement('div');
        s.className = `st st-${r.status}`;
        s.textContent = STATUS_UM[r.status] || '';
        el.append(s);
      }
      // Em Todos, as coleções do livro aparecem embaixo do nome.
      if (suas.length) {
        const tags = document.createElement('div');
        tags.className = 'tags';
        tags.textContent = suas.join(' · ');
        el.append(tags);
      }
      const botao = (classe, ic, dica, acao) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = classe;
        b.innerHTML = icone(ic, 'width="14" height="14"');
        b.title = dica;
        b.addEventListener('click', (e) => { e.stopPropagation(); acao(b); });
        return b;
      };
      // Livro físico só se apaga pela ficha (tem página, notas e tempo).
      if (c || !fisico) {
        el.append(botao('tirar', 'fechar', c ? `Tirar de "${c.nome}" (continua na estante)` : 'Tirar da estante e das coleções (as anotações e o tempo lido continuam guardados)', async () => {
          if (c) por(c.id, [r.fp], false);
          else aplicar(await api.cmd('esquecer', r.fp).catch(() => null), 'Não deu para tirar da estante.');
        }));
      }
      el.append(
        botao('guardar', 'colecao', 'Pôr numa coleção', (b) => menuLivro(r.fp, b)),
        botao('detalhes', 'info', 'Ficha: página, status, notas e tempo de leitura', () => abrirFicha(r.fp)),
      );
      if (cron?.livro !== r.fp && r.status !== 'concluido') {
        el.append(botao('ler', 'cronometro', fisico ? 'Começar a ler (liga o cronômetro)' : 'Ligar o cronômetro para este PDF', () => ler(r.fp)));
      }
      el.addEventListener('click', () => {
        if (fisico) { abrirFicha(r.fp); return; }
        if (!r.existe) { aviso(`O arquivo não está mais em ${r.arquivo}. Abra pelo botão "Abrir PDF…" se ele mudou de lugar: as anotações voltam junto.`, true); return; }
        abrirArquivo(r.arquivo);
      });
      el.addEventListener('contextmenu', (e) => { e.preventDefault(); menuLivro(r.fp, { left: e.clientX, right: e.clientX, width: 0, bottom: e.clientY }); });
      el.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData(TIPO_LIVRO, r.fp);
        e.dataTransfer.effectAllowed = 'copy';
        chips.classList.add('recebendo');
        abas.classList.add('recebendo');
      });
      el.addEventListener('dragend', () => { chips.classList.remove('recebendo'); abas.classList.remove('recebendo'); });
      return el;
    });
    cartoes = novos;
    // Nada mudou de lugar: nem mexe na página.
    if (feitos.length !== grade.children.length || feitos.some((e, k) => e !== grade.children[k])) grade.replaceChildren(...feitos);
  }

  // ---------- menus ----------
  // Um livro: a ficha, o cronômetro, o status e as coleções (marcar, desmarcar ou criar uma nova).
  function menuLivro(fp, alvo) {
    const l = livro(fp);
    if (!l) return;
    const itens = [
      { nome: 'Ficha e tempo de leitura…', icone: 'info', acao: () => abrirFicha(fp) },
      { nome: dados.cronometro?.livro === fp ? 'Cronômetro ligado' : 'Ler agora (cronômetro)', icone: 'cronometro', on: dados.cronometro?.livro === fp, acao: () => ler(fp) },
      '-',
      ...STATUS.map(([k]) => ({ nome: STATUS_UM[k], icone: l.status === k ? 'marcado' : 'vazio', on: l.status === k, acao: () => mudarStatus(fp, k) })),
      '-',
    ];
    const lista = [...dados.colecoes].sort((a, b) => porNome(a.nome, b.nome));
    for (const c of lista) {
      const dentro = c.livros.includes(fp);
      itens.push({ nome: c.nome, icone: dentro ? 'marcado' : 'colecao', on: dentro, acao: () => por(c.id, [fp], !dentro) });
    }
    itens.push({ nome: 'Nova coleção com este livro…', icone: 'mais', acao: () => novaColecao([fp]) });
    if (!ehFisico(l) && l.existe) itens.push('-', { nome: 'Mostrar na pasta', icone: 'pasta', acao: () => api.cmd('mostrar', l.arquivo) });
    abrirMenu(alvo, itens);
  }
  function menuColecao(id, alvo) {
    const c = dados.colecoes.find((x) => x.id === id);
    if (!c) return;
    abrirMenu(alvo, [
      { nome: 'Pôr PDFs…', icone: 'mais', acao: () => escolherParaPor(id) },
      { nome: 'Renomear', icone: 'texto', acao: () => { setVista({ colecao: id }); renomeando = { texto: null }; desenharBarra(); } },
      { nome: 'Apagar coleção', icone: 'lixo', acao: () => { setVista({ colecao: id }); apagando = true; desenharBarra(); } },
    ]);
  }

  // ---------- mudanças ----------
  async function mudar(op) {
    let r = null;
    try {
      r = await api.cmd('colecao', op);
    } catch (err) {
      aviso(`Não deu para mudar as coleções: ${erroDe(err)}`, true);
      desenhar(); // o campo que estava aberto sai (ele já não responderia mais)
      return null;
    }
    receber(r);
    if (r?.erro) aviso(r.erro, true);
    desenhar();
    return r;
  }
  function novaColecao(fps = []) {
    criando = { fps, texto: null };
    renomeando = null;
    apagando = false;
    if (el.hidden) mostrar();
    else desenharChips();
  }
  async function criarColecao(nome, fps) {
    const r = await mudar({ op: 'criar', nome, livros: fps });
    if (r?.id && !r.erro) {
      setVista({ colecao: r.id });
      aviso(fps.length ? `Coleção "${nome}" criada com o livro.` : `Coleção "${nome}" criada. Arraste livros para cá ou use "Pôr PDFs…".`);
    }
  }
  async function apagarColecao(id) {
    const c = dados.colecoes.find((x) => x.id === id);
    apagando = false;
    const r = await mudar({ op: 'apagar', id });
    if (r && !r.erro) {
      dados.vista.colecao = '';
      desenhar();
      aviso(`Coleção "${c?.nome}" apagada. Os livros continuam na estante.`);
    }
  }
  async function por(id, fps, dentro) {
    const c = dados.colecoes.find((x) => x.id === id);
    const r = await mudar({ op: 'por', id, fps, dentro });
    if (r && !r.erro && c) {
      const nome = fps.length === 1 ? `"${livro(fps[0])?.nome || 'livro'}"` : `${fps.length} livros`;
      aviso(dentro ? `${nome} em "${c.nome}".` : `${nome} fora de "${c.nome}".`);
    }
  }

  // PDFs do computador (escolhidos ou arrastados): lê cada um (impressão digital, páginas e capa)
  // sem abrir e põe na estante e, se for o caso, na coleção.
  async function porArquivos(arquivos, colecaoId = '') {
    const lista = [...new Set(arquivos)];
    if (!lista.length) return;
    const livros = [];
    const falhas = [];
    try {
      for (const [k, arquivo] of lista.entries()) {
        carregando(lista.length > 1 ? `Lendo ${k + 1} de ${lista.length}…` : 'Lendo o PDF…');
        try {
          const bytes = await api.cmd('ler', arquivo);
          livros.push({ arquivo, nome: nomeDe(arquivo), ...(await resumoPdf(bytes)) });
        } catch (err) {
          falhas.push(`${nomeDe(arquivo)} (${err?.name === 'PasswordException' ? 'tem senha: abra uma vez para guardar' : erroDe(err)})`);
        }
      }
      if (livros.length) {
        const r = await api.cmd('adicionar', { livros, colecao: colecaoId || null });
        receber(r);
        if (r?.erro) { aviso(r.erro, true); return; }
      }
    } catch (err) {
      aviso(`Não deu para guardar na estante: ${erroDe(err)}`, true);
      return;
    } finally {
      carregando(null);
    }
    if (!el.hidden) desenhar();
    const c = dados.colecoes.find((x) => x.id === colecaoId);
    // Fora de coleções a estante guarda só os 40 PDFs mais recentes (MAX_RECENTES em src/leitor/dados.js):
    // conta só os que ficaram e diz quantos não couberam.
    const guardados = livros.filter((l) => livro(l.fp));
    const fora = livros.length - guardados.length;
    const ok = guardados.length === 1 ? `"${guardados[0].nome}"` : `${guardados.length} PDFs`;
    const naoCoube = fora ? `${fora === 1 ? '1 PDF não coube' : `${fora} PDFs não couberam`}: fora de coleções a estante guarda até 40. ` : '';
    if (falhas.length) aviso(`${guardados.length ? `${ok} guardado${guardados.length === 1 ? '' : 's'}. ` : ''}${naoCoube}Não deu para ler: ${falhas.join('; ')}.`, true);
    else if (fora) aviso(`${guardados.length ? `${ok} ${c ? `em "${c.nome}"` : 'na estante'}. ` : ''}${naoCoube}`.trim(), true);
    else aviso(c ? `${ok} em "${c.nome}".` : `${ok} na estante.`);
  }
  async function escolherParaPor(colecaoId = dados.vista.colecao) {
    const arquivos = await api.cmd('escolherVarios').catch(() => []);
    if (arquivos?.length) await porArquivos(arquivos, colecaoId);
  }

  // Menu "Pôr numa coleção" do PDF aberto (no botão Exportar e mais).
  async function menuDoAberto(alvo) {
    const doc = docAtual();
    if (!doc) return;
    receber(await api.cmd('estante').catch(() => null));
    if (!livro(doc.fp)) { aviso('Este PDF ainda não está na estante.', true); return; }
    menuLivro(doc.fp, alvo);
  }

  el.addEventListener('pointerdown', (e) => { if (e.target === el && docAtual()) esconder(); });
  $('#bAbrir').addEventListener('click', async () => {
    const f = await api.cmd('escolher').catch(() => null);
    if (f) abrirArquivo(f);
  });

  $('#bFisico').addEventListener('click', () => abrirFicha(null));

  return {
    mostrar,
    esconder,
    desenhar,
    receber,
    aplicar,
    mudarLivro,
    livro,
    get aberta() { return !el.hidden; },
    get colecaoAtual() { return el.hidden ? null : colecao(); },
    temCapa: (fp) => !!livro(fp)?.capa,
    porArquivos,
    menuDoAberto,
    novaColecao,
    get dados() { return dados; },
  };
}
