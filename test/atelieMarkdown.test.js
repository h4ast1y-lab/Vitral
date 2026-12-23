// Markdown do Ateliê: o que se exporta em .md volta igual ao importar, e um .md de fora entra direito.
const test = require('node:test');
const assert = require('node:assert/strict');
const { mdToHtml, htmlToMd } = require('../ui/atelie/markdown');

// Um DOM mínimo para HTML bem formado: o suficiente para o que o conversor lê dos nós.
const solta = (s) => s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_m, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: '\u00a0' }[e]));
function dom(html) {
  const raiz = { nodeType: 11, childNodes: [] };
  const pilha = [raiz];
  for (const [, fecha, tag, attrs, texto] of html.matchAll(/<(\/?)([a-z][a-z0-9]*)([^>]*)>|([^<]+)/g)) {
    if (texto !== undefined) { pilha.at(-1).childNodes.push({ nodeType: 3, nodeValue: solta(texto) }); continue; }
    if (fecha) { pilha.pop(); continue; }
    const at = Object.fromEntries([...attrs.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], solta(m[2])]));
    const no = { nodeType: 1, tagName: tag.toUpperCase(), childNodes: [], getAttribute: (k) => at[k] ?? null };
    pilha.at(-1).childNodes.push(no);
    if (tag !== 'br' && tag !== 'hr') pilha.push(no);
  }
  return raiz;
}
const md = (html) => htmlToMd(dom(html));

test('ateliê: exportar e importar de volta dá o mesmo texto', () => {
  for (const html of [
    '<h1>Título</h1><p>Um <strong>forte</strong>, um <em>leve</em>, <u>sublinhado</u> e <s>riscado</s>.</p><hr><p>Fim.</p>',
    '<ul><li>a<ul><li>b</li><li>c<ol><li>d</li><li>e</li></ol></li></ul></li><li>f</li></ul>',
    '<ol><li>um</li><li>dois<ul><li>dentro</li></ul></li><li>três</li></ol>',
    '<ul><li><p>primeiro parágrafo</p><p>segundo parágrafo</p></li><li>outro</li></ul>',
    '<ul><li>verso um<br>verso dois</li><li>outro</li></ul>',
    '<p>verso um<br>verso dois<br><br>outra estrofe</p>',
    '<blockquote><p>citação</p><ul><li>com lista</li></ul></blockquote><p>depois</p>',
    '<p><strong>todo <em>o meio</em> forte</strong> e <em>leve <strong>com forte</strong></em>.</p>',
    '<p><strong><em>os dois</em></strong> e <strong><em>começo</em> leve</strong>.</p>',
    '<p><strong>forte<br>em duas linhas</strong></p>',
    '<p>Contas: 2 * 3 * 4, nome_de_arquivo, _solto_, [colchete](parêntese), ~~til~~, `crase`, C:\\pasta\\*, &lt;u&gt; e &amp;copy;.</p>',
    '<p>- Olá, disse ela.</p><p># não é título</p><p>1990. Foi um ano bom.</p><p>&gt; não é citação</p><p>---</p><p>+ mais</p>',
    '<p><a href="https://x.com/a_b_c*d">um <em>link</em></a> e <a href="https://x.com/">https://x.com/</a></p>',
    '<h2>Aprender C#</h2><h2>Nota #</h2><p>x</p>',
  ]) assert.equal(mdToHtml(md(html)), html, md(html));
});

test('ateliê: a lista que o editor põe direto dentro de outra lista não se perde ao exportar', () => {
  assert.equal(md('<ul><li>a</li><ul><li>b</li></ul><li>c</li></ul>'), '- a\n  - b\n- c\n');
  assert.equal(md('<ol><li>a</li><ol><li>b</li></ol><li>c</li></ol>'), '1. a\n   1. b\n2. c\n');
});

test('ateliê: exportar deixa o Markdown válido', () => {
  assert.equal(md('<p>a <strong>texto </strong>b<s> c </s>d</p>'), 'a **texto** b ~~c~~ d\n');
  assert.equal(md('<p><strong>um</strong><strong>dois</strong></p>'), '**umdois**\n');
  assert.equal(md('<p><a href="https://pt.wikipedia.org/wiki/A_(b)">A</a></p>'), '[A](https://pt.wikipedia.org/wiki/A_%28b%29)\n');
  assert.equal(md('<ul><li><br></li></ul>'), '-\n');
  assert.equal(md('texto solto<p>parágrafo</p>'), 'texto solto\n\nparágrafo\n');
});

test('ateliê: importar Markdown de outros programas', () => {
  const casos = {
    'Título\n===\n\nOutro\n---\ntexto': '<h1>Título</h1><h2>Outro</h2><p>texto</p>',
    'texto\n***\nmais': '<p>texto</p><hr><p>mais</p>',
    '**forte com *leve* dentro**': '<p><strong>forte com <em>leve</em> dentro</strong></p>',
    '***os dois***': '<p><strong><em>os dois</em></strong></p>',
    'a \\*não\\* é': '<p>a *não* é</p>',
    '[W](https://pt.wikipedia.org/wiki/A_(b))': '<p><a href="https://pt.wikipedia.org/wiki/A_(b)">W</a></p>',
    '[x](https://a.com "um título")': '<p><a href="https://a.com">x</a></p>',
    '[x](https://a.com/_b_/*c*)': '<p><a href="https://a.com/_b_/*c*">x</a></p>',
    'veja ![figura](a.png) aqui': '<p>veja figura aqui</p>',
    '<https://a.com>': '<p><a href="https://a.com">https://a.com</a></p>',
    '- a\n\n- b': '<ul><li>a</li><li>b</li></ul>',
    '* a\n    * b\n* c': '<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>',
    '1. a\n\t- b\n2. c': '<ol><li>a<ul><li>b</li></ul></li><li>c</li></ol>',
    '- a\ncontinua': '<ul><li>a continua</li></ul>',
    '> um\ndois\n\ntrês': '<blockquote><p>um dois</p></blockquote><p>três</p>',
    'Nasceu em\n1990. Morreu velho.': '<p>Nasceu em 1990. Morreu velho.</p>',
    '```\na *b*\n  c\n```': '<p>a *b*<br>  c</p>',
    'snake_case_nome e 5 * 3 * 2': '<p>snake_case_nome e 5 * 3 * 2</p>',
    '[x](JavaScript:alert(1))': '<p>x</p>',
    '': '',
  };
  for (const [m, h] of Object.entries(casos)) assert.equal(mdToHtml(m), h, JSON.stringify(m));
});
