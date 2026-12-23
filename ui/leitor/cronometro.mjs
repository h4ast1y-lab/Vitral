// Cronômetro de leitura na barra de cima. Um livro de cada vez: o PDF aberto ou um livro de papel
// (ele continua contando com a janela fechada; quem guarda é o Vitral, em leitor.json). Ao parar,
// dá para corrigir os minutos e dizer em que página parou; a sessão vai para sessoes.json.
import { icone } from './icones.mjs';
import { ehFisico } from './estante.mjs';
import { relogio, duracao } from './lib/tempo.mjs';

const $ = (s) => document.querySelector(s);

export function criarCronometro({ api, aviso, estante, abrirMenu, abrirFicha, docAtual, antesDeParar, erroDe }) {
  const el = $('#crono');
  const parar = $('#parar');
  let estado = null; // { livro, nome, segundos, pausado } como veio do Vitral
  let recebido = 0; // quando chegou (para contar daqui em diante)
  let tique = null;

  const segundosAgora = () => (estado ? estado.segundos + (estado.pausado ? 0 : (Date.now() - recebido) / 1000) : 0);

  // Chamado pela estante a cada resposta do Vitral.
  function receber(c) {
    estado = c || null;
    recebido = Date.now();
    desenhar();
  }

  async function comando(arg) {
    try {
      const r = await api.cmd('cronometro', arg);
      estante.aplicar(r);
      return r;
    } catch (err) { aviso(`Cronômetro: ${erroDe(err)}`, true); return null; }
  }

  // Liga para um livro (se outro estava ligado, aquela sessão termina e é guardada).
  async function ler(fp) {
    const l = estante.livro(fp);
    if (!l) { aviso('Esse livro não está na estante.', true); return; }
    const outro = estado && estado.livro !== fp ? estado : null;
    if (outro && estante.livro(outro.livro) && !ehFisico(estante.livro(outro.livro))) await antesDeParar();
    const r = await comando({ acao: 'iniciar', livro: fp });
    if (!r || r.erro) return;
    if (outro && r.sessao) aviso(`${duracao(r.sessao.seg)} de "${outro.nome}" guardados. Agora: "${l.nome}".`);
    else aviso(ehFisico(l) ? `Cronômetro ligado para "${l.nome}". Pode fechar a janela e ir ler: ele continua contando.` : `Cronômetro ligado para "${l.nome}".`);
  }

  function desenhar() {
    clearInterval(tique);
    tique = null;
    if (!estado) {
      el.classList.remove('ligado', 'pausado');
      el.innerHTML = `<button class="ico crono-ligar" id="bCrono" data-dica="Cronômetro de leitura: conta o tempo do PDF aberto ou de um livro de papel">${icone('cronometro')}</button>`;
      $('#bCrono').addEventListener('click', (e) => escolher(e.currentTarget));
      return;
    }
    el.classList.add('ligado');
    el.classList.toggle('pausado', !!estado.pausado);
    el.innerHTML = `<button class="crono-livro" id="bCronoLivro"><span class="nome"></span><span class="tempo" id="cronoTempo"></span></button>
      <button class="ico" id="bCronoPausar" data-dica="${estado.pausado ? 'Continuar' : 'Pausar'}">${icone(estado.pausado ? 'continuar' : 'pausar')}</button>
      <button class="ico" id="bCronoParar" data-dica="Parar e guardar a sessão">${icone('parar')}</button>`;
    el.querySelector('.nome').textContent = estado.nome || 'Livro';
    $('#bCronoLivro').dataset.dica = estado.pausado ? `Pausado: ${estado.nome}` : `Lendo: ${estado.nome} (clique para a ficha)`;
    $('#bCronoLivro').addEventListener('click', () => abrirFicha(estado.livro));
    $('#bCronoPausar').addEventListener('click', () => { fecharParada(); comando({ acao: estado.pausado ? 'retomar' : 'pausar' }); });
    $('#bCronoParar').addEventListener('click', () => perguntarParada());
    const pintar = () => { const t = $('#cronoTempo'); if (t) t.textContent = relogio(segundosAgora()); };
    pintar();
    if (!estado.pausado) tique = setInterval(pintar, 1000);
  }

  // Sem cronômetro: o PDF aberto (se houver) e os livros que estão sendo lidos.
  function escolher(alvo) {
    const doc = docAtual();
    const lendo = estante.dados.livros.filter((l) => l.status === 'lendo' && l.fp !== doc?.fp)
      .sort((a, b) => Math.max(b.aberto, b.adicionado || 0) - Math.max(a.aberto, a.adicionado || 0)).slice(0, 12);
    const itens = [];
    if (doc && estante.livro(doc.fp)) itens.push({ nome: `Este PDF: ${doc.nome}`, icone: 'pagina', acao: () => ler(doc.fp) });
    if (itens.length && lendo.length) itens.push('-');
    for (const l of lendo) itens.push({ nome: l.nome, icone: ehFisico(l) ? 'livro' : 'pagina', acao: () => ler(l.fp) });
    if (itens.length) itens.push('-');
    itens.push({ nome: 'Outro livro (abrir a estante)…', icone: 'estante', acao: () => estante.mostrar() });
    abrirMenu(alvo, itens);
  }

  // Parar: quanto tempo (dá para corrigir) e, num livro de papel, em que página parou.
  async function perguntarParada() {
    // Já está perguntando: um segundo clique não recomeça (e não esquece que estava contando).
    if (!estado || !parar.hidden) return;
    const l = estante.livro(estado.livro);
    const fisico = ehFisico(l);
    // Até 720 min, o máximo do campo (e de uma sessão): um cronômetro esquecido por dias não trava o "Guardar".
    const min = Math.min(720, Math.max(1, Math.round(segundosAgora() / 60)));
    const estavaPausado = !!estado.pausado;
    if (!estavaPausado) await comando({ acao: 'pausar' }); // o tempo para enquanto a pessoa responde
    if (!estado || !parar.hidden) return;
    parar.innerHTML = `<h3></h3>
      <label class="campo">Tempo lido<span class="com-unidade"><input name="minutos" type="number" min="0" max="720" value="${min}"> min</span></label>
      ${fisico ? `<label class="campo">Parei na página<span class="com-unidade"><input name="ate" type="number" min="0" max="100000" value="${l.pagina || ''}" placeholder="${l.pagina || 0}">${l.paginas ? ` de ${l.paginas}` : ''}</span></label>` : ''}
      <div class="linha">
        <button type="button" class="btn ghost" id="pararDescartar" title="Apaga esta sessão sem guardar">Descartar</button>
        <span class="espaco"></span>
        <button type="button" class="btn ghost" id="pararVoltar">Continuar lendo</button>
        <button class="btn primary">Guardar</button>
      </div>`;
    parar.querySelector('h3').textContent = `Sessão de ${l?.nome || estado.nome}`;
    parar.hidden = false;
    const r = el.getBoundingClientRect();
    parar.style.left = `${Math.max(8, Math.min(innerWidth - parar.offsetWidth - 8, r.left))}px`;
    parar.style.top = `${r.bottom + 10}px`;
    (parar.ate || parar.minutos).focus();
    (parar.ate || parar.minutos).select();
    parar.dataset.min = String(min);
    parar.dataset.estavaPausado = estavaPausado ? '1' : '';
  }
  const fecharParada = () => { parar.hidden = true; };
  // "Continuar lendo" ou Esc: volta como estava (um cronômetro que já estava pausado continua pausado).
  const voltar = () => { fecharParada(); if (!parar.dataset.estavaPausado) comando({ acao: 'retomar' }); };
  // Clicar fora da pergunta (ou Esc na janela) também é continuar lendo. Devolve se havia pergunta.
  const desistirDeParar = () => { if (parar.hidden) return false; voltar(); return true; };
  parar.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!estado) { fecharParada(); return; }
    const nome = estado.nome;
    const livro = estado.livro;
    const min = Number(parar.minutos.value);
    const corrigido = parar.minutos.value !== parar.dataset.min;
    if (!ehFisico(estante.livro(livro))) await antesDeParar();
    const r = await comando({ acao: 'parar', seg: corrigido ? Math.max(0, min) * 60 : undefined, ate: parar.ate ? Number(parar.ate.value) || 0 : undefined });
    fecharParada();
    if (!r || r.erro) return;
    if (r.sessao) {
      const l = estante.livro(livro);
      const fim = l?.status === 'concluido' && ehFisico(l) ? ' Livro concluído!' : '';
      aviso(`${duracao(r.sessao.seg)} de "${nome}" guardados.${fim}`);
    } else aviso('Menos de um minuto: a sessão não foi guardada.');
  });
  parar.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (b?.id === 'pararVoltar') voltar();
    if (b?.id === 'pararDescartar') {
      fecharParada();
      const r = await comando({ acao: 'descartar' });
      if (r && !r.erro) aviso('Sessão descartada.');
    }
  });
  parar.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); voltar(); }
  });

  return { receber, ler, desistirDeParar, get ligado() { return !!estado; }, get livro() { return estado?.livro || null; } };
}
