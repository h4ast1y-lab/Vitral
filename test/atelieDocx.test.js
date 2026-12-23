// .docx do Ateliê: o que se salva para o Word volta igual ao abrir.
const test = require('node:test');
const assert = require('node:assert/strict');
const { docxToHtml, htmlToDocx } = require('../ui/atelie/docx');

const solta = (s) => s.replace(/&(amp|lt|gt|quot|#39);/g, (_m, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }[e]));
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

test('ateliê: salvar em .docx e abrir de volta dá o mesmo texto', async () => {
  for (const html of [
    '<h1>Título</h1><p>Um <strong>forte</strong>, um <em>leve</em>, <u>sublinhado</u> e <s>riscado</s>.</p><hr><p>Fim &amp; &lt;fim&gt;.</p>',
    '<p>Um <span class="fmt" style="--ff:&#39;Times New Roman&#39;;--fs:18;--cor:#c00000;--re:#ffff00">trecho</span> assim e <strong><span class="fmt" style="--fs:10.5">outro</span></strong>.</p>',
    '<p style="text-align:center">centro</p><p class="r2">recuado</p><p class="r1" style="text-align:justify">os dois</p>',
    '<ul><li>a<ul><li>b</li><li>c<ol><li>d</li><li>e</li></ol></li></ul></li><li>f</li></ul>',
    '<ol><li>um</li><li>dois</li></ol><p>meio</p><ol start="3"><li>três</li></ol><p>x</p><ol><li>recomeça</li></ol>',
    '<ol><li>a<ol><li>x</li><li>y</li></ol></li><li>b<ol><li>z</li></ol></li></ol>',
    '<blockquote><p>citação</p><p>outra</p></blockquote><p>verso um<br>verso dois</p><p><br></p><p>depois</p>',
    '<p>Um <a href="https://x.com/?a=1&amp;b=2">link <strong>forte</strong></a>.</p>',
  ]) {
    const r = await docxToHtml(await htmlToDocx(dom(html), { fonte: 'Cambria', pt: 11 }));
    assert.equal(r.html, html);
    assert.equal(r.fonte, 'Cambria');
    assert.equal(r.pt, 11);
  }
});

test('ateliê: um arquivo que não é .docx dá erro, sem travar', async () => {
  await assert.rejects(docxToHtml(new TextEncoder().encode('isto é um texto comum, não um zip do Word')));
  await assert.rejects(docxToHtml(new Uint8Array(0)));
});
