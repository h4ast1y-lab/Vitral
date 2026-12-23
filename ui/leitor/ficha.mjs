// Ficha de um livro: cadastrar e editar livros físicos (título, autor, páginas, página atual, status,
// capa, notas) e a ficha de um PDF (autor, status, notas). Embaixo, o tempo lido: as sessões do
// cronômetro e as leituras registradas à mão, com o total.
import { icone } from './icones.mjs';
import { capaGerada, ehFisico } from './estante.mjs';
import { STATUS, STATUS_UM, duracao, diaCurto, hojeIso } from './lib/tempo.mjs';
import { mudancas } from './lib/ficha.mjs';

const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Imagem escolhida → capa 3:4 de 300×400 em JPEG (pequena para o capas.json).
function imagemParaCapa(file) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type)) { reject(new Error('Isso não é uma imagem.')); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const W = 300;
      const H = 400;
      const cv = document.createElement('canvas');
      cv.width = W;
      cv.height = H;
      const r = Math.max(W / img.width, H / img.height);
      cv.getContext('2d').drawImage(img, (W - img.width * r) / 2, (H - img.height * r) / 2, img.width * r, img.height * r);
      URL.revokeObjectURL(url);
      resolve(cv.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Não deu para abrir essa imagem.')); };
    img.src = url;
  });
}

export function criarFicha({ api, aviso, estante, abrirArquivo, ler, erroDe }) {
  const el = $('#ficha');
  const form = $('#fichaForm');
  let atual = null; // { fp, novo, capa (undefined = sem mudança, null = tirar), preparandoCapa }
  let apagando = false;

  const aberta = () => !el.hidden;
  function fechar() {
    el.hidden = true;
    atual = null;
  }

  async function abrir(fp) {
    const l = fp ? estante.livro(fp) : null;
    if (fp && !l) return;
    atual = { fp, novo: !fp, capa: undefined };
    apagando = false;
    desenhar(l);
    el.hidden = false;
    form.querySelector(fp ? '[name=pagina], [name=autor]' : '[name=titulo]')?.focus();
    if (fp) carregarSessoes();
  }

  function desenhar(l) {
    const fisico = !l || ehFisico(l);
    const titulo = l ? l.nome : '';
    const statusAtual = l ? (ehFisico(l) ? l.status : l.statusFixo) : 'quero';
    const opcoes = [...(fisico ? [] : [['', `Automático (${STATUS_UM[l.status].toLowerCase()})`]]), ...STATUS.map(([k]) => [k, STATUS_UM[k]])]
      .map(([k, rot]) => `<option value="${k}" ${statusAtual === k ? 'selected' : ''}>${esc(rot)}</option>`).join('');
    const cron = estante.dados.cronometro;
    form.innerHTML = `
      <div class="ficha-topo">
        <div class="ficha-capa">
          <div class="capa" id="fichaCapa" ${fisico ? 'title="Clique, cole (Ctrl+V) ou arraste uma imagem para a capa"' : ''}></div>
          ${fisico ? `<input type="file" id="fichaArquivo" accept="image/*" hidden>
          <div class="capa-botoes"><button type="button" class="link" id="fichaPorCapa">${l?.capa ? 'Trocar capa' : 'Pôr capa'}</button>
          ${l?.capa ? '<button type="button" class="link" id="fichaTirarCapa">Tirar</button>' : ''}</div>` : ''}
        </div>
        <div class="ficha-campos">
          <h2>${l ? (fisico ? 'Livro físico' : 'PDF') : 'Novo livro físico'}</h2>
          ${fisico
    ? `<label class="campo">Título<input name="titulo" maxlength="300" required value="${esc(titulo)}" placeholder="Ex.: Dom Casmurro"></label>`
    : `<div class="nome-pdf" title="${esc(l.arquivo)}">${esc(titulo)}</div>`}
          <label class="campo">Autor<input name="autor" maxlength="200" value="${esc(l?.autor)}" placeholder="${fisico ? 'Ex.: Machado de Assis' : 'Opcional'}"></label>
          <div class="linha-campos">
            ${fisico
    ? `<label class="campo">Estou na página<span class="passo"><button type="button" class="ico" data-passo="-1" title="Uma página a menos">${icone('menos', 'width="15" height="15"')}</button><input name="pagina" type="number" min="0" max="100000" value="${l?.pagina || ''}" placeholder="0"><button type="button" class="ico" data-passo="1" title="Uma página a mais">${icone('mais', 'width="15" height="15"')}</button></span></label>
            <label class="campo">de<input name="paginas" type="number" min="0" max="100000" value="${l?.paginas || ''}" placeholder="total"></label>`
    : `<div class="campo">Onde parou<span class="valor">${l.aberto ? `pág. ${l.pagina + 1} de ${l.paginas}` : 'ainda não aberto'}</span></div>`}
            <label class="campo">Status<select name="status">${opcoes}</select></label>
          </div>
          <label class="campo">Notas<textarea name="notas" rows="4" maxlength="20000" placeholder="Impressões, citações, onde parei, o que quero lembrar…">${esc(l?.notas)}</textarea></label>
        </div>
      </div>
      ${l ? `<section class="ficha-tempo">
        <div class="ficha-tempo-topo"><h3>Tempo de leitura</h3><span class="total" id="fichaTotal">${duracao(l.seg)}</span></div>
        <div class="registrar">
          <span>Leu sem o cronômetro?</span>
          <input name="dia" type="date" value="${hojeIso()}" max="${hojeIso()}" aria-label="Dia">
          <input name="minutos" type="number" min="1" max="720" placeholder="min" aria-label="Minutos">
          ${fisico ? '<input name="ate" type="number" min="0" max="100000" placeholder="até a pág." aria-label="Até a página">' : ''}
          <button type="button" class="btn" id="fichaRegistrar">Registrar</button>
        </div>
        <div class="sessoes" id="fichaSessoes"><div class="vazio-painel">Carregando…</div></div>
      </section>` : ''}
      <div class="ficha-rodape">
        <div class="linha">
          ${l && fisico ? (apagando
    ? '<span class="pergunta">Apagar o livro? O tempo lido continua no total.</span><button type="button" class="btn ghost" id="fichaNaoApagar">Não</button><button type="button" class="btn danger" id="fichaSimApagar">Apagar</button>'
    : `<button type="button" class="btn danger" id="fichaApagar">${icone('lixo', 'width="15" height="15"')}Apagar</button>`) : ''}
          ${l && !fisico && l.existe ? `<button type="button" class="btn" id="fichaAbrir">${icone('pagina', 'width="15" height="15"')}Abrir o PDF</button>` : ''}
          ${l && cron?.livro !== l.fp ? `<button type="button" class="btn" id="fichaLer">${icone('cronometro', 'width="15" height="15"')}Ler agora</button>` : ''}
        </div>
        <div class="linha">
          <button type="button" class="btn ghost" id="fichaCancelar">${l ? 'Fechar' : 'Cancelar'}</button>
          <button class="btn primary">${l ? 'Salvar' : 'Pôr na estante'}</button>
        </div>
      </div>`;
    pintarCapa(l);
  }

  function pintarCapa(l) {
    const capa = $('#fichaCapa');
    if (!capa) return;
    capa.replaceChildren();
    capa.className = 'capa';
    capa.style.background = '';
    const img = atual.capa !== undefined ? atual.capa : l?.capa;
    if (img) capa.style.backgroundImage = `url("${img}")`;
    else capaGerada(capa, { nome: form.titulo?.value || l?.nome || 'Novo livro', autor: form.autor?.value || '' });
  }

  async function porCapa(file) {
    const f = atual;
    if (!f) return;
    // Quem guarda a ficha espera a imagem ficar pronta (senão clicar fora logo em seguida a perderia).
    const pronta = imagemParaCapa(file).then((capa) => { f.capa = capa; }, (err) => aviso(err.message, true));
    f.preparandoCapa = pronta;
    await pronta;
    if (f.preparandoCapa === pronta) f.preparandoCapa = null;
    if (atual !== f) return; // a ficha pode ter fechado nesse meio-tempo
    pintarCapa(f.fp ? estante.livro(f.fp) : null);
    rotularFechar();
  }

  async function carregarSessoes() {
    const fp = atual?.fp;
    if (!fp) return;
    const lista = await api.cmd('sessoes', fp).catch(() => null) || [];
    if (atual?.fp !== fp) return;
    const caixa = $('#fichaSessoes');
    if (!caixa) return;
    if (!lista.length) {
      caixa.innerHTML = '<div class="vazio-painel">Nenhuma leitura registrada ainda. Ligue o cronômetro ("Ler agora") ou registre acima o que leu.</div>';
      return;
    }
    caixa.replaceChildren(...lista.slice(0, 200).map((s) => {
      const d = document.createElement('div');
      d.className = 'sessao';
      const hora = new Date(s.inicio).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      const pags = s.ate ? (s.de && s.de !== s.ate ? `pág. ${s.de} → ${s.ate}` : `até a pág. ${s.ate}`) : '';
      d.innerHTML = `<span class="quando"></span><b></b><span class="pags"></span><button type="button" class="ico" title="Apagar esta leitura">${icone('fechar', 'width="13" height="13"')}</button>`;
      d.children[0].textContent = `${diaCurto(s.inicio)}${s.manual ? '' : `, ${hora}`}`;
      d.children[1].textContent = duracao(s.seg);
      d.children[2].textContent = [pags, s.manual ? 'registrado à mão' : ''].filter(Boolean).join(' · ');
      d.lastChild.addEventListener('click', async () => {
        estante.aplicar(await api.cmd('apagarSessao', s.id).catch(() => null), 'Não deu para apagar.');
        atualizarTotal();
        carregarSessoes();
      });
      return d;
    }));
  }
  function atualizarTotal() {
    const l = atual?.fp && estante.livro(atual.fp);
    if (l && $('#fichaTotal')) $('#fichaTotal').textContent = duracao(l.seg);
  }

  function campos() {
    const f = form;
    const out = { autor: f.autor.value, status: f.status.value, notas: f.notas.value };
    if (f.titulo) out.titulo = f.titulo.value;
    if (f.paginas) { out.paginas = Number(f.paginas.value) || 0; out.pagina = Number(f.pagina.value) || 0; }
    return out;
  }

  // "Leu sem o cronômetro?" preenchido e ainda não registrado.
  const leituraDigitada = () => (form.minutos?.value || form.ate?.value ? { dia: form.dia.value, minutos: Number(form.minutos.value), ate: Number(form.ate?.value) || 0 } : null);
  const temMudanca = () => !!atual && (atual.capa !== undefined || !!atual.preparandoCapa || !!leituraDigitada()
    || Object.keys(mudancas(estante.livro(atual.fp), campos())).length > 0);
  // Com algo por guardar, "Fechar" diz o que faz: joga fora o que foi digitado.
  function rotularFechar() {
    if (atual && !atual.novo) $('#fichaCancelar').textContent = temMudanca() ? 'Descartar' : 'Fechar';
  }
  async function registrar(fp, leitura) {
    if (!(leitura.minutos > 0)) { aviso('Diga quantos minutos leu.', true); form.minutos?.focus(); return false; }
    const r = estante.aplicar(await api.cmd('registrar', { livro: fp, ...leitura }).catch(() => null), 'Não deu para registrar.');
    if (!r || r.erro) return false;
    aviso(`${duracao(leitura.minutos * 60)} registrados.`);
    return true;
  }

  // Clicar fora, Esc e fechar a janela: o que foi digitado é guardado (para jogar fora, há o botão).
  // Devolve false se não deu: a ficha continua aberta e o aviso diz por quê.
  async function sair() {
    if (temMudanca()) return salvar();
    fechar();
    return true;
  }
  // Guarda e fecha. Devolve true se deu certo. Uma gravação de cada vez: dois cliques rápidos em "Pôr
  // na estante" criavam o livro duas vezes.
  let salvando = null;
  function salvar() {
    if (!atual) return Promise.resolve(true);
    salvando ??= guardar(atual).finally(() => { salvando = null; });
    return salvando;
  }
  async function guardar(f) {
    const c = campos();
    const leitura = leituraDigitada();
    await f.preparandoCapa;
    const fecharEsta = () => { if (atual === f) fechar(); return true; };
    if (f.novo) {
      if (!c.titulo.trim()) { aviso('Dê um título ao livro.', true); form.titulo.focus(); return false; }
      const r = estante.aplicar(await api.cmd('fisico', { op: 'criar', ...c, ...(f.capa ? { capa: f.capa } : {}) }).catch((err) => ({ erro: erroDe(err) })));
      if (!r || r.erro) return false;
      aviso(`"${c.titulo.trim()}" na estante.`);
      return fecharEsta();
    }
    const l = estante.livro(f.fp);
    if (!l) return fecharEsta();
    const mudou = mudancas(l, c);
    if (f.capa !== undefined) mudou.capa = f.capa;
    if (Object.keys(mudou).length) {
      const r = await estante.mudarLivro(f.fp, mudou);
      if (!r || r.erro) return false;
      aviso('Ficha salva.');
      f.capa = undefined; // já gravada
    }
    if (leitura && !(await registrar(f.fp, leitura))) return false;
    return fecharEsta();
  }

  form.addEventListener('submit', (e) => { e.preventDefault(); salvar(); });
  // Enter nos campos de "Leu sem o cronômetro?" registra a leitura (não salva e fecha a ficha).
  form.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !e.target.closest('.registrar input')) return;
    e.preventDefault();
    $('#fichaRegistrar').click();
  });
  form.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b || !atual) return;
    const { fp } = atual;
    const passo = Number(b.dataset.passo);
    if (passo) {
      const p = form.pagina;
      const max = Number(form.paginas.value) || 1e5;
      p.value = Math.max(0, Math.min(max, (Number(p.value) || 0) + passo));
      rotularFechar();
      return;
    }
    switch (b.id) {
      case 'fichaCancelar': fechar(); break;
      case 'fichaPorCapa': $('#fichaArquivo').click(); break;
      case 'fichaTirarCapa': atual.capa = null; pintarCapa(null); b.remove(); rotularFechar(); break;
      // O que foi digitado é guardado antes (e, se não deu para guardar, a ficha continua aberta).
      case 'fichaAbrir': { const arquivo = estante.livro(fp)?.arquivo; if (await salvar() && arquivo) abrirArquivo(arquivo); break; }
      case 'fichaLer': if (await salvar()) ler(fp); break;
      case 'fichaApagar': apagando = true; redesenharRodape(); break;
      case 'fichaNaoApagar': apagando = false; redesenharRodape(); break;
      case 'fichaSimApagar': {
        const l = estante.livro(fp);
        b.disabled = true;
        const r = estante.aplicar(await api.cmd('fisico', { op: 'apagar', id: fp }).catch(() => null), 'Não deu para apagar.');
        b.disabled = false;
        if (r && !r.erro) { aviso(`"${l?.nome}" apagado.`); if (atual?.fp === fp) fechar(); }
        break;
      }
      case 'fichaRegistrar': {
        if (b.disabled) return;
        b.disabled = true;
        const deu = await registrar(fp, leituraDigitada() || { minutos: 0 });
        b.disabled = false;
        if (!deu || atual?.fp !== fp) return; // não registrou, ou a ficha já fechou
        form.minutos.value = '';
        if (form.ate?.value) { form.pagina.value = estante.livro(fp)?.pagina || form.ate.value; form.ate.value = ''; }
        atualizarTotal();
        carregarSessoes();
        rotularFechar();
        break;
      }
      default:
    }
  });
  // Redesenha só o rodapé (sem perder o que foi digitado nos campos).
  function redesenharRodape() {
    const valores = Object.fromEntries([...form.elements].filter((x) => x.name).map((x) => [x.name, x.value]));
    desenhar(estante.livro(atual.fp));
    for (const [k, v] of Object.entries(valores)) if (form[k]) form[k].value = v;
    pintarCapa(estante.livro(atual.fp));
    rotularFechar();
    carregarSessoes();
  }
  form.addEventListener('change', (e) => {
    if (e.target.id !== 'fichaArquivo' || !e.target.files[0]) return;
    porCapa(e.target.files[0]);
    e.target.value = ''; // escolher a mesma imagem de novo (depois de "Tirar") também vale
  });
  form.addEventListener('input', rotularFechar);
  form.addEventListener('input', (e) => { if ((e.target.name === 'titulo' || e.target.name === 'autor') && atual && atual.capa === undefined && !estante.livro(atual.fp)?.capa) pintarCapa(null); });
  // Capa por colar ou arrastar uma imagem.
  form.addEventListener('paste', (e) => {
    if (!$('#fichaArquivo')) return;
    // Texto copiado do Word ou de uma página vem também como imagem: num campo, vale o texto.
    if (e.target.closest('input, textarea') && e.clipboardData?.types.includes('text/plain')) return;
    const f = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'))?.getAsFile();
    if (f) { e.preventDefault(); porCapa(f); }
  });
  el.addEventListener('dragover', (e) => { if ($('#fichaArquivo') && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); e.stopPropagation(); } });
  el.addEventListener('drop', (e) => {
    const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith('image/'));
    if (!f || !$('#fichaArquivo')) return;
    e.preventDefault();
    e.stopPropagation();
    porCapa(f);
  });
  form.addEventListener('click', (e) => { if (e.target.closest('#fichaCapa') && $('#fichaArquivo')) $('#fichaArquivo').click(); });
  // Teclas dentro da ficha não vão para a mesa; Esc guarda e fecha.
  el.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); sair(); }
  });
  el.addEventListener('pointerdown', (e) => { if (e.target === el) sair(); });
  // O clique fora não tira o cursor do campo (a ficha pode continuar aberta, pedindo o que falta).
  el.addEventListener('mousedown', (e) => { if (e.target === el) e.preventDefault(); });

  return { abrir, fechar, sair, get aberta() { return aberta(); } };
}
