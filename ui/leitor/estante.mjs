// Estante do leitor: os PDFs (abertos ou só guardados) e as coleções ("Latim", "Filosofia"...).
// Um PDF pode estar em várias coleções. Só a organização fica no Vitral (src/leitor/index.js guarda
// em leitor.json): os arquivos nunca são movidos nem copiados.
import { resumoPdf } from './mesa.mjs';
import { icone } from './icones.mjs';

const $ = (s) => document.querySelector(s);
const nomeDe = (arquivo) => String(arquivo).split(/[\\/]/).pop().replace(/\.pdf$/i, '');
const porNome = (a, b) => a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' });
const TIPO_LIVRO = 'application/x-vitral-livro';

function quando(ms) {
  if (!ms) return '';
  const dias = Math.floor((Date.now() - ms) / 86400000);
  if (dias <= 0) return 'hoje';
  if (dias === 1) return 'ontem';
  if (dias < 30) return `há ${dias} dias`;
  const d = new Date(ms);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

export function criarEstante({ api, aviso, carregando, abrirMenu, fecharMenu, abrirArquivo, docAtual, erroDe }) {
  const el = $('#estante');
  const grade = $('#recentes');
  const chips = $('#colecoes');
  const barra = $('#colecaoBarra');
  let dados = { livros: [], colecoes: [], vista: { colecao: '', ordem: 'recentes' } };
  let criando = null; // { fps } enquanto o campo "nova coleção" está aberto
  let renomeando = false;
  let apagando = false;

  const colecao = () => dados.colecoes.find((c) => c.id === dados.vista.colecao) || null;
  const livro = (fp) => dados.livros.find((l) => l.fp === fp) || null;
  const colecoesDe = (fp) => dados.colecoes.filter((c) => c.livros.includes(fp));

  function receber(novo) {
    if (!novo || !Array.isArray(novo.livros)) return;
    dados = { livros: novo.livros, colecoes: novo.colecoes || [], vista: { colecao: '', ordem: 'recentes', ...dados.vista, ...novo.vista } };
    if (dados.vista.colecao && !colecao()) dados.vista.colecao = '';
  }
  function setVista(v) {
    dados.vista = { ...dados.vista, ...v };
    renomeando = false;
    apagando = false;
    api.cmd('estanteVista', dados.vista).catch(() => {});
    desenhar();
  }

  async function mostrar() {
    receber(await api.cmd('estante').catch(() => null));
    desenhar();
    el.hidden = false;
    if (!docAtual()) $('#bAbrir').focus();
  }
  const esconder = () => { el.hidden = true; fecharMenu(); };

  // ---------- desenhar ----------
  function desenhar() {
    desenharChips();
    desenharBarra();
    desenharLivros();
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
      campo.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') { e.preventDefault(); terminar(true); }
        if (e.key === 'Escape') { e.preventDefault(); terminar(false); }
      });
      campo.addEventListener('blur', () => terminar(true));
      itens.push(campo);
      queueMicrotask(() => campo.focus());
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
    chips.replaceChildren(...itens, ordem);
  }

  function desenharBarra() {
    const c = colecao();
    barra.hidden = !c;
    if (!c) { barra.replaceChildren(); return; }
    const titulo = document.createElement(renomeando ? 'input' : 'h2');
    if (renomeando) {
      titulo.className = 'renomear';
      titulo.value = c.nome;
      titulo.maxLength = 60;
      titulo.spellcheck = false;
      let feito = false;
      const terminar = async (salvar) => {
        if (feito) return;
        feito = true;
        renomeando = false;
        const nome = titulo.value.trim();
        if (salvar && nome && nome !== c.nome) await mudar({ op: 'renomear', id: c.id, nome });
        else desenhar();
      };
      titulo.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') { e.preventDefault(); terminar(true); }
        if (e.key === 'Escape') { e.preventDefault(); terminar(false); }
      });
      titulo.addEventListener('blur', () => terminar(true));
      queueMicrotask(() => { titulo.focus(); titulo.select(); });
    } else {
      titulo.textContent = c.nome;
      titulo.title = 'Duplo clique para renomear';
      titulo.addEventListener('dblclick', () => { renomeando = true; desenharBarra(); });
    }
    const conta = document.createElement('span');
    conta.className = 'conta-colecao';
    conta.textContent = c.livros.length === 1 ? '1 PDF' : `${c.livros.length} PDFs`;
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
        botao('Renomear', 'texto', () => { renomeando = true; desenharBarra(); }),
        botao('Apagar coleção', 'lixo', () => { apagando = true; desenharBarra(); }),
      );
    }
    const esq = document.createElement('div');
    esq.className = 'colecao-nome';
    esq.append(titulo, conta);
    barra.replaceChildren(esq, acoes);
  }

  function visiveis() {
    const c = colecao();
    const lista = c ? c.livros.map(livro).filter(Boolean) : [...dados.livros];
    if (dados.vista.ordem === 'nome') lista.sort((a, b) => porNome(a.nome, b.nome));
    else lista.sort((a, b) => Math.max(b.aberto, b.adicionado || 0) - Math.max(a.aberto, a.adicionado || 0));
    return lista;
  }

  function desenharLivros() {
    const c = colecao();
    const lista = visiveis();
    if (!lista.length) {
      grade.innerHTML = '<div class="vazio-painel"></div>';
      grade.firstChild.textContent = c
        ? `Nenhum PDF em "${c.nome}" ainda. Arraste PDFs do computador para cá, use "Pôr PDFs…" ou, em Todos, arraste um livro até a coleção.`
        : 'Nenhum PDF aberto ainda.';
      return;
    }
    const doc = docAtual();
    const primeiro = dados.vista.ordem === 'recentes' && !c ? lista[0] : null;
    grade.replaceChildren(...lista.map((r) => {
      const el = document.createElement('div');
      el.className = `livro${r.existe ? '' : ' sumiu'}${r === primeiro && doc?.fp !== r.fp ? ' primeiro' : ''}`;
      el.dataset.fp = r.fp;
      el.title = r.arquivo;
      el.draggable = true;
      const capa = document.createElement('div');
      capa.className = 'capa';
      if (r.capa) capa.style.backgroundImage = `url("${r.capa}")`;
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
      info.textContent = !r.existe ? 'arquivo não encontrado'
        : r.aberto ? `pág. ${(r.pagina || 0) + 1} de ${r.paginas || '?'} · ${quando(r.aberto)}`
          : `${r.paginas === 1 ? '1 pág.' : `${r.paginas || '?'} págs.`} · ainda não aberto`;
      el.append(capa, nome, info);
      // Em Todos, as coleções do livro aparecem embaixo do nome.
      const suas = colecoesDe(r.fp);
      if (!c && suas.length) {
        const tags = document.createElement('div');
        tags.className = 'tags';
        tags.textContent = suas.map((x) => x.nome).sort(porNome).join(' · ');
        el.append(tags);
      }
      const tirar = document.createElement('button');
      tirar.className = 'tirar';
      tirar.innerHTML = icone('fechar', 'width="13" height="13"');
      tirar.title = c ? `Tirar de "${c.nome}" (continua na estante)` : 'Tirar da estante e das coleções (as anotações continuam guardadas)';
      tirar.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (c) por(c.id, [r.fp], false);
        else { receber(await api.cmd('esquecer', r.fp).catch(() => null)); desenhar(); }
      });
      const guardar = document.createElement('button');
      guardar.className = 'guardar';
      guardar.innerHTML = icone('colecao', 'width="14" height="14"');
      guardar.title = 'Pôr numa coleção';
      guardar.addEventListener('click', (e) => { e.stopPropagation(); menuLivro(r.fp, guardar); });
      el.append(tirar, guardar);
      el.addEventListener('click', () => {
        if (!r.existe) { aviso(`O arquivo não está mais em ${r.arquivo}. Abra pelo botão "Abrir PDF…" se ele mudou de lugar: as anotações voltam junto.`, true); return; }
        abrirArquivo(r.arquivo);
      });
      el.addEventListener('contextmenu', (e) => { e.preventDefault(); menuLivro(r.fp, { left: e.clientX, right: e.clientX, width: 0, bottom: e.clientY }); });
      el.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData(TIPO_LIVRO, r.fp);
        e.dataTransfer.effectAllowed = 'copy';
        chips.classList.add('recebendo');
      });
      el.addEventListener('dragend', () => chips.classList.remove('recebendo'));
      return el;
    }));
  }

  // ---------- menus ----------
  // As coleções de um PDF: marcar e desmarcar, ou criar uma nova já com ele.
  function menuLivro(fp, alvo) {
    const lista = [...dados.colecoes].sort((a, b) => porNome(a.nome, b.nome));
    const itens = lista.map((c) => {
      const dentro = c.livros.includes(fp);
      return { nome: c.nome, icone: dentro ? 'marcado' : 'colecao', on: dentro, acao: () => por(c.id, [fp], !dentro) };
    });
    if (itens.length) itens.push('-');
    itens.push({ nome: 'Nova coleção com este PDF…', icone: 'mais', acao: () => novaColecao([fp]) });
    const l = livro(fp);
    if (l?.existe) itens.push('-', { nome: 'Mostrar na pasta', icone: 'pasta', acao: () => api.cmd('mostrar', l.arquivo) });
    abrirMenu(alvo, itens);
  }
  function menuColecao(id, alvo) {
    const c = dados.colecoes.find((x) => x.id === id);
    if (!c) return;
    abrirMenu(alvo, [
      { nome: 'Pôr PDFs…', icone: 'mais', acao: () => escolherParaPor(id) },
      { nome: 'Renomear', icone: 'texto', acao: () => { setVista({ colecao: id }); renomeando = true; desenharBarra(); } },
      { nome: 'Apagar coleção', icone: 'lixo', acao: () => { setVista({ colecao: id }); apagando = true; desenharBarra(); } },
    ]);
  }

  // ---------- mudanças ----------
  async function mudar(op) {
    let r = null;
    try { r = await api.cmd('colecao', op); } catch (err) { aviso(`Não deu para mudar as coleções: ${erroDe(err)}`, true); return null; }
    receber(r);
    if (r?.erro) aviso(r.erro, true);
    desenhar();
    return r;
  }
  function novaColecao(fps = []) {
    criando = { fps };
    renomeando = false;
    apagando = false;
    if (el.hidden) mostrar();
    else desenharChips();
  }
  async function criarColecao(nome, fps) {
    const r = await mudar({ op: 'criar', nome, livros: fps });
    if (r?.id && !r.erro) {
      setVista({ colecao: r.id });
      aviso(fps.length ? `Coleção "${nome}" criada com o PDF.` : `Coleção "${nome}" criada. Arraste PDFs para cá ou use "Pôr PDFs…".`);
    }
  }
  async function apagarColecao(id) {
    const c = dados.colecoes.find((x) => x.id === id);
    apagando = false;
    const r = await mudar({ op: 'apagar', id });
    if (r && !r.erro) {
      dados.vista.colecao = '';
      desenhar();
      aviso(`Coleção "${c?.nome}" apagada. Os PDFs continuam na estante.`);
    }
  }
  async function por(id, fps, dentro) {
    const c = dados.colecoes.find((x) => x.id === id);
    const r = await mudar({ op: 'por', id, fps, dentro });
    if (r && !r.erro && c) {
      const nome = fps.length === 1 ? `"${livro(fps[0])?.nome || 'PDF'}"` : `${fps.length} PDFs`;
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
    } finally {
      carregando(null);
    }
    if (!el.hidden) desenhar();
    const c = dados.colecoes.find((x) => x.id === colecaoId);
    const ok = livros.length === 1 ? `"${livros[0].nome}"` : `${livros.length} PDFs`;
    if (falhas.length) aviso(`${livros.length ? `${ok} guardado${livros.length === 1 ? '' : 's'}. ` : ''}Não deu para ler: ${falhas.join('; ')}.`, true);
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

  return {
    mostrar,
    esconder,
    desenhar,
    receber,
    get aberta() { return !el.hidden; },
    get colecaoAtual() { return el.hidden ? null : colecao(); },
    temCapa: (fp) => !!livro(fp)?.capa,
    porArquivos,
    menuDoAberto,
    novaColecao,
    get dados() { return dados; },
  };
}
