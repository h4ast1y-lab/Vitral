// Extensões próprias do Vitral para o navegador: Corretor (português do Brasil) e Escuro (modo escuro).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const XPI = require('../src/browser/xpi');
const PF = require('../src/browser/profile');

const EXT = path.join(__dirname, '..', 'extensions');
const O = require('../extensions/corretor/lib/ortografia');
const G = require('../extensions/corretor/lib/gramatica');
const C = require('../extensions/corretor/lib/corretor');
const K = require('../extensions/corretor/lib/comuns');
const M = require('../extensions/escuro/motor');
const { siteDe } = require('../extensions/escuro/sites');

const dict = (f) => fs.readFileSync(path.join(EXT, 'corretor', 'dict', f), 'utf8');
let corretor = null;
const revisor = () => {
  if (!corretor) corretor = C.create({ ortografia: O.create({ aff: dict('pt_BR.aff'), dic: dict('pt_BR.dic'), freq: dict('frequencia.txt') }), gramatica: G, comuns: K });
  return corretor;
};
// Trechos marcados num texto, como "trecho→sugestão".
const marcas = (texto, opcoes) => revisor().revisar(texto, opcoes).map((p) => `${texto.slice(p.inicio, p.fim)}→${(p.sugestoes || [])[0] ?? ''}`);

// ---------- pacote .xpi ----------
// Lê um zip simples (diretório central) e devolve { nome: conteúdo }.
function unzip(buf) {
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const n = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  const out = {};
  for (let i = 0; i < n; i++) {
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extra = buf.readUInt16LE(p + 30);
    const comment = buf.readUInt16LE(p + 32);
    const off = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    const lnLen = buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    const body = buf.subarray(off + 30 + lnLen, off + 30 + lnLen + size);
    const data = method === 8 ? zlib.inflateRawSync(body) : body;
    assert.strictEqual(XPI.crc32(data), crc, `crc de ${name}`);
    out[name] = data;
    p += 46 + nameLen + extra + comment;
  }
  return out;
}

test('xpi: as duas extensões viram zips com manifest e todos os arquivos', () => {
  for (const nome of ['corretor', 'escuro']) {
    const dir = path.join(EXT, nome);
    const files = unzip(XPI.zip(dir));
    const manifest = JSON.parse(files['manifest.json']);
    assert.strictEqual(manifest.manifest_version, 2);
    const entry = PF.EXTENSIONS.find((e) => e.local === nome);
    assert.strictEqual(manifest.browser_specific_settings.gecko.id, entry.id);
    assert.deepStrictEqual(Object.keys(files).sort(), XPI.listFiles(dir).sort());
    // Tudo que o manifest cita existe no pacote.
    const cited = [...manifest.background.scripts, ...(manifest.content_scripts || []).flatMap((c) => [...c.js, ...(c.css || [])]), manifest.browser_action.default_popup];
    for (const f of cited) assert.ok(files[f], `${nome}: falta ${f}`);
    // Mesmo conteúdo, mesmo pacote e mesmo hash (só refaz quando algo muda).
    assert.ok(XPI.zip(dir).equals(XPI.zip(dir)));
    assert.match(XPI.hashDir(dir), /^[0-9a-f]{16}$/);
  }
  assert.strictEqual(XPI.crc32(Buffer.from('123456789')), 0xcbf43926);
});

test('extensões próprias ficam na lista do Vitral, ligadas por padrão, sem baixar da loja', () => {
  const locais = PF.EXTENSIONS.filter((e) => e.local);
  assert.deepStrictEqual(locais.map((e) => e.key), ['escuro', 'corretor']);
  assert.strictEqual(PF.cleanExtensions({}).escuro, true);
  assert.strictEqual(PF.cleanExtensions({ corretor: false }).corretor, false);
});

// ---------- corretor: ortografia ----------
test('ortografia: palavras certas, flexões, maiúsculas e hífen', () => {
  const sp = revisor().ortografia;
  for (const w of ['casa', 'Casa', 'CASA', 'você', 'não', 'elétrica', 'cantávamos', 'refazíamos', 'fazê-lo', 'amá-la', 'dá-se', 'ex-marido', 'palavra-chave', 'guarda-chuva', 'bem-vindo', 'Brasil', 'infelizmente', 'WhatsApp']) {
    assert.ok(sp.check(w), `${w} deveria estar certo`);
  }
  for (const w of ['voce', 'nao', 'eletrica', 'menas', 'seje', 'derrepente', 'concerteza', 'excessão', 'ancioso', 'agua']) {
    assert.ok(!sp.check(w), `${w} deveria estar errado`);
  }
});

test('ortografia: sugestões na ordem certa e rápidas', () => {
  const sp = revisor().ortografia;
  const casos = { voce: 'você', nao: 'não', eletrica: 'elétrica', agua: 'água', derrepente: 'de repente', concerteza: 'com certeza', porisso: 'por isso', presisa: 'precisa', tambem: 'também', pesoas: 'pessoas', quizer: 'quiser', ancioso: 'ansioso', seje: 'seja', menas: 'menos', Voce: 'Você' };
  for (const [errado, certo] of Object.entries(casos)) {
    const t = Date.now();
    const s = sp.suggest(errado);
    assert.strictEqual(s[0], certo, `${errado} → ${s.join(', ')}`);
    assert.ok(Date.now() - t < 1500, `${errado} demorou ${Date.now() - t} ms`);
  }
  // Erro comum fora do alcance de uma letra: a lista curada põe a certa na frente.
  assert.strictEqual(revisor().sugestoes('excessão')[0], 'exceção');
  assert.strictEqual(revisor().sugestoes('cabeleleiro')[0], 'cabeleireiro');
});

test('ortografia: dicionário pessoal', () => {
  const sp = O.create({ aff: 'SET UTF-8\nTRY abc\n', dic: '2\ncasa\nbola\n' });
  assert.ok(!sp.check('Xuntu'));
  sp.addWord('Xuntu');
  assert.ok(sp.check('Xuntu'));
  sp.setWords([]);
  assert.ok(!sp.check('Xuntu'));
});

// ---------- corretor: texto inteiro ----------
test('revisão: links, e-mails, menções, risadas e abreviações não são erro', () => {
  assert.deepStrictEqual(marcas('olha https://www.exemplo.com/caminho_xyz e fulano@gmail.com #partiu @maria kkkkk vc viu? blz, tá bom'), []);
  assert.deepStrictEqual(marcas('vc viu?', { abreviacoes: false }), ['vc→você']);
  assert.deepStrictEqual(marcas('O CPF e o PIX chegaram. Comprei 2kg.'), []);
});

test('revisão: parágrafo em outra língua fica sem correção', () => {
  assert.deepStrictEqual(marcas('The playground is a demo environment built with React. Try typing some text.\nvoce vem?'), ['voce→você']);
  assert.deepStrictEqual(marcas('Hola, ¿cómo estás? Muy bien, gracias amigo mío.'), []);
});

test('revisão: português escrito sem acento não é outra língua', () => {
  assert.deepStrictEqual(marcas('voce nao vem hoje tambem'), ['voce→você', 'nao→não', 'tambem→também']);
});

test('revisão: dicionário pessoal e regra desligada valem para o acento provável', () => {
  const r = revisor();
  assert.deepStrictEqual(marcas('A musica acabou.', { desligadas: ['acento-provavel'] }), []);
  r.ortografia.setWords(['musica']);
  try { assert.deepStrictEqual(marcas('A musica acabou.'), []); } finally { r.ortografia.setWords([]); }
  assert.deepStrictEqual(marcas('A musica acabou.'), ['musica→música']);
});

test('revisão: nomes femininos em -er/-ar, distância, demonstrativo e numerais não são erro', () => {
  const certas = [
    'Entreguei o pedido à líder do grupo. Ela disse à repórter que não sabia.',
    'Isso não importa para mim qualquer que seja o resultado.',
    'O museu abre entre as 10h e as 12h. Só chego após as 18h, desde as 8h da manhã.',
    'As 8 horas de sono fizeram bem. Moro a dez minutos do centro.',
    'Recebi esta boa notícia. Prefiro esta melhor versão. Esta aqui é a minha casa.',
    'Escolhi esta quando cheguei. Esta tão sonhada viagem chegou.',
    'Gosto muito mas não posso ir. Não fez nada mas reclamou.',
    'Os treze alunos e os cento e vinte pais chegaram. Alguns nunca aprendem. Outros talvez venham.',
    'O Guarda-Chuva e o Porta-Malas da Segunda-Feira.',
    'Disse que não e a porta fechou.',
  ];
  for (const f of certas) assert.deepStrictEqual(marcas(f), [], f);
});

test('revisão: os mesmos casos, quando são erro, continuam marcados', () => {
  assert.deepStrictEqual(marcas('Começou à chover e saiu as 18h.'), ['à→a', 'as→às']);
  assert.deepStrictEqual(marcas('Isso é para mim pôr na mesa.'), ['mim→eu']);
  assert.deepStrictEqual(marcas('Ela esta melhor hoje. Ele esta aqui.'), ['esta→está', 'esta→está']);
  assert.deepStrictEqual(marcas('É muito mas bonito. Nunca mas volto.'), ['mas→mais', 'mas→mais']);
  assert.deepStrictEqual(marcas('Conheci ela a dois anos.'), ['a→há']);
  assert.deepStrictEqual(marcas('Vou estar pondo a mesa.'), ['Vou estar pondo→Vou pôr']);
});

test('revisão: ortografia e gramática juntas', () => {
  assert.deepStrictEqual(marcas('voce vai a festa? eu nao sei, mais acho que sim'), ['voce→você', 'nao→não', 'mais→mas']);
  assert.deepStrictEqual(marcas('Fazem dois anos que a gente vamos lá. Eu vi ele a 3 anos atrás.'), ['Fazem→Faz', 'vamos→vai', 'a 3 anos atrás→há 3 anos']);
  assert.deepStrictEqual(marcas('Houveram muitos problemas.'), ['Houveram→Houve']);
  assert.deepStrictEqual(marcas('Ela chegou à partir das 10h e saiu as 18h.'), ['à→a', 'as→às']);
  assert.deepStrictEqual(marcas('Porque você não veio? Não sei o porque.'), ['Porque→Por que', 'porque→porquê']);
  assert.deepStrictEqual(marcas('Você não veio por que?'), ['por que→por quê']);
  assert.deepStrictEqual(marcas('Agente vai sair, fica a vontade.'), ['Agente→A gente', 'a→à']);
  assert.deepStrictEqual(marcas('É para mim fazer isso? Entre eu e você, nada aver.'), ['mim→eu', 'eu→mim', 'aver→a ver']);
  assert.deepStrictEqual(marcas('Ele estava de mal humor e foi mau educado com as pessoa.'), ['mal→mau', 'mau educado→mal-educado', 'pessoa→pessoas']);
  assert.deepStrictEqual(marcas('Isso e verdade. Eles tem razão.'), ['e→é', 'tem→têm']);
  assert.deepStrictEqual(marcas('O o carro quebrou.'), [' o→']);
  assert.deepStrictEqual(marcas('Aonde você mora?'), ['Aonde→Onde']);
  assert.deepStrictEqual(marcas('as vezes eu vou.'), ['as→às']);
});

test('revisão: palavra que existe sem acento, mas quase sempre é com acento', () => {
  assert.deepStrictEqual(marcas('Obrigado pela ajuda, ate amanha'), ['ate→até', 'amanha→amanhã']);
  assert.deepStrictEqual(marcas('A historia da musica. O negocio é publico.'), ['historia→história', 'musica→música', 'negocio→negócio', 'publico→público']);
  assert.deepStrictEqual(marcas('Esta tudo bem? Não sei se esta certo.'), ['Esta→Está', 'esta→está']);
  // Ambíguas de verdade ficam quietas.
  assert.deepStrictEqual(marcas('Ele duvida que a secretaria esteja no pais. Esta casa é minha. Ele bebe e sabia.'), []);
});

test('revisão: frases certas não ganham marca (sem alarme falso)', () => {
  const certas = [
    'Isso aconteceu há muito tempo. Daqui a dois anos eu volto.',
    'Às vezes eu vou. Todas as vezes que fui, gostei.',
    'Vou aonde você for. Ele traz o bolo e fica lá atrás.',
    'Muito muito obrigado! Não, não quero.',
    'Eu os vi ontem; uns cinco dias depois, as meninas voltaram.',
    'Disse que não e foi embora.',
    'O agente secreto chegou. A gente vai junto.',
    'Ele tem razão. Eles têm razão. A mulher à mesa pediu água.',
    'Por que você foi? Não sei por quê. Fui porque quis. Entendi o porquê.',
    'Ganhe isso e muito mais.',
    'Fique à vontade para chegar às 15h.',
  ];
  for (const f of certas) assert.deepStrictEqual(marcas(f), [], f);
});

test('revisão: pontuação, estilo e maiúsculas (estas desligadas por padrão)', () => {
  assert.deepStrictEqual(marcas('Obrigado,abraço. Tudo bem ?'), [',→, ', ' →']);
  assert.deepStrictEqual(marcas('Vou estar enviando amanhã.'), ['Vou estar enviando→Vou enviar']);
  assert.deepStrictEqual(marcas('Vou estar enviando amanhã.', { categorias: ['ortografia', 'gramatica'] }), []);
  assert.deepStrictEqual(marcas('oi. tudo bem?', { categorias: ['maiusculas'] }), ['o→O', 't→T']);
  assert.deepStrictEqual(marcas('Fazem dois anos.', { desligadas: ['fazem-tempo'] }), []);
});

test('revisão: emoticons e reticências não são pontuação errada', () => {
  assert.deepStrictEqual(marcas('oi :) tudo bem :D ok... e aí ;)'), []);
});

// ---------- escuro ----------
test('escuro: fundos claros escurecem, textos escuros clareiam, cor viva continua viva', () => {
  const l = (c) => M.rgbToHsl(...M.parse(c))[2];
  assert.ok(l(M.valor('#ffffff', 'fundo')) < 0.12);
  assert.ok(l(M.valor('#f5f5f5', 'fundo')) < 0.13);
  assert.ok(l(M.valor('#000', 'texto')) > 0.88);
  assert.ok(l(M.valor('#333', 'texto')) > 0.78);
  // Fundo já escuro e texto já claro ficam como estão.
  assert.strictEqual(M.valor('#111', 'fundo'), '#111');
  assert.strictEqual(M.valor('#eee', 'texto'), '#eee');
  // Vermelho do Pinterest: continua vermelho (mesmo tom), nem preto nem rosa-claro.
  const [h1, s1] = M.rgbToHsl(...M.parse('#e60023'));
  const [h2, s2, l2] = M.rgbToHsl(...M.parse(M.valor('#e60023', 'fundo')));
  assert.ok(Math.abs(h1 - h2) < 0.01 && s2 > 0.8 && l2 > 0.3);
  // Transparência, gradientes, nomes e o trio "255, 255, 255" usado em rgb(var(--x)).
  assert.match(M.valor('rgba(255, 255, 255, .5)', 'fundo'), /^rgba\(\d+, \d+, \d+, 0.5\)$/);
  assert.match(M.valor('linear-gradient(#fff, white)', 'fundo'), /^linear-gradient\(rgb\(25, 25, 25\), rgb\(25, 25, 25\)\)$/);
  assert.strictEqual(M.valor('255, 255, 255', 'fundo'), '25, 25, 25');
  assert.strictEqual(M.valor('var(--white)', 'fundo'), 'var(--white)');
});

test('escuro: cores modernas (oklch, oklab, lab, lch, hwb, color) e trio de hsl()', () => {
  const perto = (cor, rgb) => { const c = M.parse(cor); assert.ok(c && rgb.every((v, i) => Math.abs(c[i] - v) <= 2), `${cor} → ${c}`); };
  perto('oklch(100% 0 0)', [255, 255, 255]);
  perto('oklch(0.628 0.2577 29.23)', [255, 0, 0]);
  perto('oklch(21% .034 264.665)', [16, 24, 40]); // gray-900 do Tailwind 4
  perto('oklab(0.452 -0.032 -0.312)', [0, 0, 255]);
  perto('lab(100 0 0)', [255, 255, 255]);
  perto('lab(54.29 80.8 69.9)', [255, 0, 0]);
  perto('lch(29.57 131.2 301.4)', [0, 0, 255]);
  perto('hwb(0 0% 0%)', [255, 0, 0]);
  perto('color(srgb 1 1 1)', [255, 255, 255]);
  assert.strictEqual(M.parse('oklch(100% 0 0 / 50%)')[3], 0.5);
  assert.strictEqual(M.parse('oklch(from red l c h)'), null);
  assert.strictEqual(M.valor('oklch(100% 0 0)', 'fundo'), 'rgb(25, 25, 25)');
  // shadcn: hsl(var(--background)) com "0 0% 100%".
  assert.strictEqual(M.valor('0 0% 100%', 'fundo'), '0 0% 10%');
  assert.match(M.valor('222.2, 84%, 4.9%', 'texto'), /^[\d.]+, [\d.]+%, (?:8|9)[\d.]*%$/);
});

test('escuro: url(#id) e textos entre aspas não são cor', () => {
  assert.strictEqual(M.valor('url(#fade)', 'texto'), 'url(#fade)');
  assert.strictEqual(M.valor('url("a.png#fff") #fff', 'fundo'), 'url("a.png#fff") rgb(25, 25, 25)');
  assert.strictEqual(M.valor('"white house"', 'fundo'), '"white house"');
});

test('escuro: só endereços que cabem num padrão da extensão são guardados', () => {
  const { siteValido } = require('../extensions/escuro/sites');
  for (const s of ['pinterest.com', 'localhost', '127.0.0.1', 'xn--caf-dma.com']) assert.ok(siteValido(s), s);
  for (const s of ['', '[::1]', 'a b.com', '*.com', 'a/b', null, undefined]) assert.ok(!siteValido(s), String(s));
});

test('escuro: regras e variáveis do site', () => {
  const style = (decl) => {
    const props = Object.keys(decl);
    return Object.assign(props.slice(), {
      getPropertyValue: (p) => decl[p] || '',
      getPropertyPriority: (p) => (p === 'color' && decl.important ? 'important' : ''),
    });
  };
  const rules = [
    { selectorText: 'body', style: style({ 'background-color': '#fff', color: '#222' }) },
    { selectorText: '.btn', style: style({ 'background-color': 'var(--x)', 'border-top-color': '#ddd' }) },
    { selectorText: ':root', style: style({ '--bg': '#fafafa', '--text-muted': '#666', '--accent': '#1a73e8' }) },
    { media: { mediaText: '(min-width: 600px)' }, cssRules: [{ selectorText: 'a', style: style({ color: '#000' }) }] },
    { selectorText: 'img', style: style({ width: '10px' }) },
    // Atalho com variável: as partes ficam vazias no navegador, só o atalho tem o valor.
    { selectorText: '.capa', style: Object.assign(['background-color', 'background-image'], { getPropertyValue: (p) => (p === 'background' ? 'var(--capa) center' : ''), getPropertyPriority: () => '' }) },
  ];
  const css = M.regras(rules);
  assert.match(css, /^body\{background-color:rgb\(25, 25, 25\);color:rgb\(\d+, \d+, \d+\);\}/);
  // Cada variável ganha uma versão por papel; quem usa a variável pega a do seu papel.
  assert.match(css, /:root\{--vx-fundo--bg:rgb\(\d+, \d+, \d+\);--vx-texto--bg:/);
  assert.match(css, /--vx-texto--text-muted:rgb\(\d+, \d+, \d+\);/);
  assert.match(css, /\.btn\{background-color:var\(--vx-fundo--x, var\(--x\)\);border-top-color:/);
  assert.match(css, /@media \(min-width: 600px\)\{a\{color:rgb\(235, 235, 235\);\}\}/);
  assert.doesNotMatch(css, /img/);
  assert.match(css, /\.capa\{background:var\(--vx-fundo--capa, var\(--capa\)\) center;\}/);
  // Atalho seguido de uma parte: o navegador perde o atalho; o motor avisa e, no texto, o guarda
  // numa variável que volta a ser o atalho (com a parte repetida depois).
  const perdida = Object.assign(['background-color', 'background-image'], { getPropertyValue: () => '', getPropertyPriority: () => '' });
  const op = {};
  M.regras([{ selectorText: '.fade::after', style: perdida }], op);
  assert.strictEqual(op.perdidos, true);
  const texto = M.guardarAtalhos('.fade::after{background:linear-gradient(#fff0,var(--bg,#fff));background-repeat:no-repeat}.x{--y-background:var(--z)}.i{background:var(--c) url(img/a.png)}', 'https://site.com/css/a.css');
  assert.match(texto, /\.fade::after\{--vx-atalho-background:linear-gradient/);
  assert.match(texto, /--y-background:var\(--z\)/);
  assert.match(texto, /url\("https:\/\/site\.com\/css\/img\/a\.png"\)/);
  const guardada = Object.assign(['--vx-atalho-background', 'background-repeat'], {
    getPropertyValue: (p) => ({ '--vx-atalho-background': 'linear-gradient(rgba(255,255,255,0), var(--bg, #fff))', 'background-repeat': 'no-repeat' })[p],
    getPropertyPriority: () => '',
  });
  assert.strictEqual(M.declaracoes(guardada), 'background:linear-gradient(rgba(255,255,255,0), var(--vx-fundo--bg, var(--bg, rgb(25, 25, 25))));background-repeat:no-repeat;');
  // all: initial (componentes que recomeçam do zero) deixa a letra preta: também é trocada.
  assert.strictEqual(M.declaracoes(style({ color: 'initial', 'background-color': 'initial', 'border-top-color': 'initial' })), 'color:rgb(235, 235, 235);');
  // Pinterest: as variáveis vêm do tema dele, o motor não mexe.
  assert.doesNotMatch(M.regras(rules, { variaveis: false }), /--bg|var\(/);
  // Reserva dentro do var() também é trocada, e var() aninhado continua com os parênteses certos.
  assert.strictEqual(M.trocarVars('var(--a, #fff)', 'fundo'), 'var(--vx-fundo--a, var(--a, rgb(25, 25, 25)))');
  assert.strictEqual(M.trocarVars('0 1px var(--a, var(--b)) red', 'sombra'), '0 1px var(--vx-sombra--a, var(--a, var(--vx-sombra--b, var(--b)))) red');
});

test('escuro: tema do Pinterest com as variáveis escuras do Gestalt', () => {
  globalThis.EscuroTemas = undefined;
  require('../extensions/escuro/temas/pinterest');
  const t = globalThis.EscuroTemas.pinterest;
  assert.ok(t.dominios.includes('pinterest.com'));
  assert.strictEqual(t.variaveis, false);
  assert.match(t.css, /^:root:root \{/);
  assert.match(t.css, /--sema-color-text-default: var\(--base-color-grayscale-0\);/);
  assert.match(t.css, /--sema-color-background-default: #111110;/);
  assert.ok((t.css.match(/--[\w-]+:/g) || []).length > 600);
});

test('escuro: mesmo site com e sem subdomínio', () => {
  assert.strictEqual(siteDe('br.pinterest.com'), 'pinterest.com');
  assert.strictEqual(siteDe('www.youtube.com'), 'youtube.com');
  assert.strictEqual(siteDe('g1.globo.com'), 'globo.com');
  assert.strictEqual(siteDe('sistema.receita.gov.br'), 'receita.gov.br');
  assert.strictEqual(siteDe('loja.com.br'), 'loja.com.br');
  assert.strictEqual(siteDe('localhost'), 'localhost');
});
