# Bibliotecas de terceiros do Leitor de PDF

Copiadas sem mudança (só sem a linha `sourceMappingURL`), para o Vitral funcionar sem `npm install`.

| Pasta | Biblioteca | Versão | Licença |
| --- | --- | --- | --- |
| `pdfjs/` | [pdf.js](https://github.com/mozilla/pdf.js) (`pdfjs-dist`), da Mozilla | 6.5.438 | Apache-2.0 (`pdfjs/LICENSE`; fontes e wasm com as licenças ao lado) |
| `pdf-lib/` | [pdf-lib](https://github.com/Hopding/pdf-lib) | 1.17.1 | MIT (`pdf-lib/LICENSE.md`) |
| `fontkit/` | [@pdf-lib/fontkit](https://github.com/Hopding/fontkit) | 1.1.1 | MIT (`fontkit/LICENSE`) |

O pdf.js lê e desenha os PDFs (`pdf.worker.min.mjs` lê; `pdf.renderer.min.mjs` desenha as páginas fora da tela principal, para a rolagem não perder quadros). O pdf-lib (com o fontkit, para letras fora do alfabeto latino) só
entra ao exportar um PDF anotado: o original nunca é alterado.
