# Vitral

Personaliza a área de trabalho do Windows 11 com temas completos. Um tema junta:

- **papel de parede**, aplicado pelo Wallpaper Engine;
- **widgets de vidro** desenhados pelo próprio Vitral (relógio, calendário, saudação, galeria, player de música e barra de sites), com desfoque de verdade;
- **cores**, **tamanho dos ícones das caixas** e **onde fica cada widget e de que tamanho**.

As **caixas** de vidro, no alto da tela, organizam os ícones da área de trabalho (substituem o iTop Easy Desktop). O calendário abre uma **agenda** com tarefas, lembretes e notas, e a saudação mostra o **seu nome e a sua foto**. A **barra de tarefas** vira uma dock de vidro pelo Windhawk (veja abaixo).

## Abrir

O Vitral abre sozinho quando você entra na conta, só na bandeja (perto do relógio), sem a janela do editor. Para abrir (ou reabrir se você tiver fechado pelo **Sair**), use o atalho **Vitral** do Menu Iniciar ou da Área de Trabalho (ou rode `npm start` na pasta do projeto):

- Se o Vitral já estiver rodando na bandeja, o atalho traz a janela do editor para frente.
- Se o Vitral estiver fechado, o atalho inicia o app novamente.

Os atalhos abrem o `electron.exe` da pasta do app direto, e o próprio Vitral os cria e conserta a cada abertura (o da Área de Trabalho só na primeira vez; se você apagar, ele não volta). O `Vitral.exe` antigo não é mais necessário: por ser um programa caseiro sem assinatura digital, o Microsoft Defender o confunde com vírus e o apaga (falso positivo).

## Instalar em outro PC (`VitralSetup.exe`)

Para baixar todo o Vitral do GitHub e instalar as dependências automaticamente (inclusive o Node.js portátil, se não houver Node.js ≥ 22 no PC), execute **`VitralSetup.exe`**. Ele baixa o repositório `h4ast1y-lab/DeskBetter`, instala `electron` e `koffi`, grava `Vitral.exe` e cria os atalhos na Área de Trabalho e no Menu Iniciar.

Para recompilar os executáveis a partir do código-fonte em `installer/`:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\installer\build.ps1
```

Clique com o botão direito no ícone da bandeja para:

- **Abrir o Vitral**: o editor de temas (abas Geral, Papel de parede, Cores, Widgets, Atalhos, Caixas, Arrumar, Telas e Perfil);
- **Abrir o navegador** e **Personalizar o navegador…**: o LibreWolf com as cores do tema (veja abaixo);
- **Abrir o leitor de PDF** (veja abaixo);
- **Aplicar tema**;
- **Mostrar ícones do Windows**: desliga as caixas e mostra os ícones normais (a organização continua guardada);
- **Iniciar com o Windows**: liga ou desliga o atalho de início;
- **Abrir links no navegador do Vitral** e **Exportar tema para Brave/Helium…**;
- **Sair**.

## Navegador (LibreWolf)

- Os links da área de trabalho abrem no LibreWolf, com um perfil só do Vitral: as cores do tema ativo na janela e na nova aba, e a privacidade ligada.
- **Personalizar o navegador…** abre a janela com a prévia: fundo da nova aba (cores do tema, papel de parede ou uma foto sua), frase, atalhos, barra compacta, abas e privacidade.
- Sem LibreWolf no computador, o Vitral baixa a versão portátil (conferida por SHA-256) e procura atualização a cada 3 dias. Um LibreWolf já instalado no Windows também serve.
- O LibreWolf lê as cores ao abrir: com ele aberto, as mudanças aparecem quando ele for reaberto.

## Papel de parede

- A aba **Papel de parede** mostra tudo o que está no Wallpaper Engine: os seus projetos, os do Workshop, os que vêm com ele e também os **vídeos e imagens do seu computador** que você abriu nele (**Abrir papel de parede** → **Abrir do arquivo**). Esses aparecem primeiro, marcados como **vídeo** ou **imagem**; passe o mouse para ver o caminho do arquivo.
- O Vitral lê essa lista no `config.json` do Wallpaper Engine (`localfiles`). Um arquivo que você acabou de pôr lá aparece quando você volta para a janela do Vitral; um que foi apagado do computador some da lista.
- A prévia de um vídeo é o mesmo quadro que o Explorador mostra na miniatura. Imagens grandes também ganham uma prévia menor, para o editor não ficar lento.

## Caixas

- As caixas **só organizam**: nunca movem, renomeiam ou apagam arquivos sozinhas. "Mover para a Lixeira" sempre pergunta antes.
- Mostram o que está em `%USERPROFILE%\Desktop`, em `C:\Users\Public\Desktop` e a Lixeira. Arquivo novo cai em **Novos**.
- Botão direito num ícone: Abrir, Mostrar no Explorador, Mover para a Lixeira…, Tirar da caixa. No título da caixa: Renomear…, Nova caixa…, Apagar caixa… (os itens voltam para Novos).
- Na primeira vez, se houver um iTop Easy Desktop no PC, o Vitral copia a organização das caixas dele.
- Os ícones são os mesmos que o Explorador mostra, em até 256 px (o do programa, o escolhido no atalho, o da pasta, a miniatura de uma foto). Um ícone que só existe pequeno (como o de muitos jogos da Steam) é ampliado para o tamanho da caixa. Enquanto o ícone não chega, ou se o Windows não tiver um, aparece a inicial do nome.
- O **tamanho dos ícones** é do tema: na aba **Caixas**, de 32 a 96 px (as marcas Pequeno, Médio e Grande são os tamanhos antigos). Ao lado aparece uma amostra no tamanho escolhido.
- Se o Vitral fechar ou travar, os ícones normais do Windows voltam em até 3 segundos (um processo à parte, o "vigia", cuida disso).

## Arrumar (lugar e tamanho dos widgets)

- Na aba **Arrumar** do editor, a prévia mostra a tela inteira. Clique num widget ou numa caixa para selecionar.
- **Lugar**: arraste o widget. Ele encaixa nas bordas e no meio dos outros widgets e da tela, com uma linha-guia (segure **Alt** para soltar sem encaixar). Nunca fica atrás da barra de tarefas nem fora da tela.
- **Tamanho**: arraste o círculo do canto, ou use a barra **Tamanho**, de 60% a 150%. O conteúdo cresce junto (letras, ícones, cantos). A barra **Tamanho de todos os elementos** muda tudo de uma vez.
- **Teclado**: com um elemento selecionado, as setas movem 5 px (com Shift, 25 px), **+** e **−** mudam o tamanho e **Esc** tira a seleção.
- As caixas ficam sempre no topo, à direita: só o tamanho delas muda, e elas se rearrumam em linhas se não couberem.
- **Voltar ao padrão** desfaz o elemento selecionado; **Lugares originais** e **Tamanhos originais** desfazem tudo.
- Fica guardado no tema (`desktopSizes` e `widgetPositions`). Use **Aplicar tema** para levar para a área de trabalho.

## Perfil (nome e foto)

- Na aba **Perfil** do editor (ou clicando no seu nome na saudação da área de trabalho) você escolhe o nome e a foto.
- A foto é recortada ali mesmo: arraste para enquadrar e use a rodinha do mouse para aproximar. Sem foto, aparece a inicial do nome.
- Vale para todos os temas e muda na hora, sem precisar aplicar o tema.

## Leitor de PDF

A 2ª imagem da galeria abre o **Leitor do Vitral** (dá para trocar a função de cada imagem no editor, aba Geral). O PDF abre do tamanho da tela, sem moldura, sobre uma **mesa infinita** de vidro: arraste a mesa em qualquer lugar vazio (ou com Espaço/botão do meio), aproxime com Ctrl + rodinha.

- **Grifar**: selecione o texto e escolha a cor na bolha (ou tecle 1 a 5); também sublinhar (U) e riscar (S).
- **Escrever na margem**: puxe o botão **Nota** da bolha até a mesa e solte; nasce um bloquinho de texto ligado ao trecho por uma seta. N faz isso direto, duplo clique na mesa cria uma nota solta e Alt + arrastar numa página puxa uma seta de qualquer ponto. A alça da nota liga uma nota a outra.
- **Painel** (F9): sumário do PDF, miniaturas das páginas e lista das anotações, com filtro por cor.
- **Procurar** (Ctrl+F) sem ligar para acentos; **cor da página** normal, sépia ou noite; **modo foco** (F11); **Estante** com os PDFs recentes, que reabrem onde você parou.
- **Coleções** na Estante (ex.: "Estudos"): crie, renomeie e apague; ponha PDFs arrastando do computador, pelo botão "Pôr PDFs…", pelo botão de pasta de cada livro ou arrastando o livro até a coleção. Um PDF pode estar em várias coleções, e os arquivos nunca saem do lugar: só a organização fica no Vitral.
- **Livros de papel** na mesma Estante ("Livro físico…"): título, autor, total de páginas, a página em que você está, status, capa (escolha, cole ou arraste uma imagem; sem imagem, o Vitral desenha uma) e notas. Entram em coleções como os PDFs.
- **Status** em abas: Lendo, Quero ler, Concluídos, Pausados, Abandonados e Todos. Arraste um livro até uma aba para mudar o status. Os PDFs mudam sozinhos (aberto = lendo, lido até o fim = concluído) até você escolher um status na ficha.
- **Cronômetro de leitura** (relógio na barra de cima), para o PDF aberto ou para um livro de papel. Pausa e continua; segue contando com a janela fechada (dá para ir ler o livro físico e parar depois). Ao parar, você corrige os minutos, se precisar, e diz em que página parou. Leu sem cronômetro? Registre na ficha do livro (dia, minutos, até que página).
- **Tempo lido**: no topo da Estante, hoje (com uma meta diária, se quiser), os últimos 7 dias, os dias seguidos lendo, o total e um gráfico dos últimos 14 dias; em cada livro, o tempo total e a lista de sessões na **ficha** (botão "i" no livro ou clique com o botão direito).
- O PDF original nunca é alterado. **Exportar** gera uma cópia em PDF com os grifos, as notas e as setas (a folha cresce para caber as notas da margem) ou as anotações em texto (.md).
- Feito com o [pdf.js](https://mozilla.github.io/pdf.js/) (Apache 2.0) e o [pdf-lib](https://pdf-lib.js.org/) (MIT); versões e licenças em `ui/leitor/vendor/LEIAME.md`.

## Agenda

- Clique no calendário para abrir a agenda: o painel de vidro cresce, o calendário ocupa o espaço e o resto da tela escurece.
- Navegue com as setas, o botão **Hoje**, a rodinha do mouse ou o teclado (setas, PageUp/PageDown, Shift para pular ano, Home). Clique no mês ou no ano para ver o ano inteiro.
- Em cada dia: **tarefas** (com caixinha de feito), **lembretes** (com horário) e **notas**, que podem repetir toda semana, todo mês ou todo ano. O dia também pode ganhar uma cor.
- Lembretes viram um aviso do Windows na hora marcada; clicar nele abre o dia. Se o Vitral estava fechado, o aviso ainda aparece até 6 horas depois, marcado como atrasado.
- Os dias com algo marcado ganham um pontinho no calendário pequeno.
- Para fechar: **X**, clique fora, Esc ou clique em outra janela.

## Rotina

- A primeira imagem da galeria abre a **rotina da semana**, do tamanho da agenda do calendário: o fundo escurece, o vidro maior cresce e a imagem vira o fundo do bloco. Uma lista para cada dia, de domingo a sábado, editada à parte (abas D S T Q Q S S; o pontinho marca hoje).
- Sem `rotina.json`, a semana começa vazia, para preencher no próprio bloco. A rotina de cada pessoa fica só em `%APPDATA%\vitral\rotina.json`, fora do repositório: não vai para o código, os testes nem este README.
- Cada item tem a hora numa coluna própria (início em cima, fim embaixo), um título curto e um detalhe opcional. No dia de hoje, o item do horário fica destacado como **agora**, e o quadro ao lado diz quanto falta e o que vem depois.
- Para escrever: a hora no começo e o detalhe depois do travessão, como `8:00-10:00 Estudo — capítulo 2` ou `15h Leitura`. Clique no texto de um item para editar; os com hora se ordenam sozinhos e vão para manhã, tarde ou noite.
- A caixinha de feito aparece só no dia de hoje e vale só para hoje: amanhã a lista começa de novo.
- **Copiar este dia para…** repete a lista de um dia em outros (substitui a lista deles).
- No dia de hoje o bloco também mostra a nota do dia, as tarefas e lembretes da agenda e o que ficou para trás.

## Barra de tarefas (Windhawk)

O Vitral não mexe na barra de tarefas. Para ela virar uma dock de vidro, uma combinação que funciona bem:

- **Windhawk**, pelo winget (`RamenSoftware.Windhawk`, do site oficial windhawk.net);
- módulos do Windhawk:
  - **Windows 11 Taskbar Styler**: tema **LiquidGlass** (a alternativa comparada é o FrostyGlass) e **Click-through taskbar** ligado, para o clique passar pelas partes vazias da barra;
  - **Taskbar tray auto-hide (show on hover)**: o relógio e os ícones da direita aparecem ao passar o mouse;
  - **Taskbar height and icon size**: barra de 52 px e ícones de 32 px;
  - **Taskbar tray system icon tweaks** (opcional): esconde volume, rede etc..

Para desfazer: abra o Windhawk e desligue ou remova cada módulo. Para tirar o Windhawk inteiro:

```powershell
winget uninstall RamenSoftware.Windhawk
```

## Voltar ao estado anterior

| O que mudou | Como voltar |
|---|---|
| Ícones da área de trabalho | bandeja → **Mostrar ícones do Windows**, ou **Sair** do Vitral |
| Início com o Windows | bandeja → desmarque **Iniciar com o Windows** (apaga o atalho `Vitral.lnk`) |
| Barra de tarefas | veja a seção acima |

Com "Efeitos de transparência" desligado nas Configurações do Windows (ou no modo Economia de energia), os cartões ficam com fundo colorido translúcido, sem desfoque.

## Onde fica cada coisa

| O quê | Onde |
|---|---|
| Temas | `%APPDATA%\vitral\themes\*.json` (um arquivo por tema) |
| Configurações do app | `%APPDATA%\vitral\settings.json` |
| Navegador | `%APPDATA%\vitral\navegador.json` (opções) e `%APPDATA%\vitral\librewolf\` (perfil e LibreWolf portátil) |
| Caixas e posição de cada ícone | `%APPDATA%\vitral\boxes.json` |
| Tarefas, lembretes e notas | `%APPDATA%\vitral\agenda.json` |
| Rotina da semana (e o que foi feito em cada dia) | `%APPDATA%\vitral\rotina.json` |
| Leitor de PDF | `%APPDATA%\vitral\leitor\leitor.json` (estante, coleções, livros físicos, fichas dos PDFs, meta e cronômetro), `capas.json` (capas da estante), `sessoes.json` (histórico de leitura) e `anotacoes\` (um arquivo por PDF), tudo em `%APPDATA%\vitral\leitor\` |
| Foto do perfil | `%APPDATA%\vitral\perfil\` (o nome fica em `settings.json`) |
| Ícones de sites baixados | `%APPDATA%\vitral\icon-cache\` |
| Prévias dos vídeos e imagens do computador | `%APPDATA%\vitral\icon-cache\wallpapers\` (um JPG por arquivo; pode apagar, elas são refeitas) |
| Ícones dos itens das caixas | `%APPDATA%\vitral\icon-cache\items\` (um PNG por item; pode apagar, eles são refeitos) |
| Aviso de "ícones escondidos" | `%APPDATA%\vitral\icones-escondidos.flag` (o vigia usa para devolver os ícones) |
| Atalho de início | `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Vitral.lnk` |
| Atalhos para abrir | `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Vitral.lnk` e `Vitral.lnk` na Área de Trabalho |

A pasta `themes` do app só traz os temas de partida: na primeira vez eles são copiados para `%APPDATA%\vitral\themes` (com os que as versões antigas gravavam ali), e reinstalar ou atualizar o app não mexe mais nos seus temas.

Os arquivos `.json` de dados são gravados de forma segura: primeiro num temporário, depois trocados de uma vez. O arquivo bom anterior fica como `.bak`; se um arquivo estragar (o PC desligou no meio da gravação), o Vitral volta pela cópia e guarda o estragado ao lado (`.estragado-<data>`).

## Arquivos do app

Processo principal (Node/Electron):

- `main.js`: monta as partes e diz em que ordem elas começam (cada passo roda mesmo se um anterior falhar)
- `src/app/`: o que liga o app ao Windows e às páginas: `protocols` (`vitral://app/` para as páginas e `vfile://` para imagens e vídeos do computador), `ipc` (tudo o que as páginas podem pedir, e quem pode pedir; o outro lado é o `preload.js`), `editor` (a janela), `tray` (a bandeja), `boxActions` (abrir, Lixeira e menus das caixas), `reminders` (avisos da agenda) e `identity` (ícone e nome do Vitral na barra de tarefas, iguais nas janelas e nos atalhos)
- `src/store.js`: a gravação segura de todos os arquivos de dados; `src/settings.js`: `settings.json`; `src/imageCache.js`: os ícones e prévias guardados em `icon-cache`
- `src/themes.js`: temas (formato, valores padrão, migração dos antigos e a pasta de temas); `src/apply.js`: aplica um tema; `src/color.js`: contas de cor (contraste, paleta da janela)
- `src/profile.js`: nome e foto do perfil; `src/agenda.js`: tarefas, lembretes e notas (repetições, avisos); `src/rotina.js`: a rotina por dia da semana
- `src/desktop/`: a área de trabalho: cartões de vidro (`surface`, `glass`), geometria (`layout`, que reexporta `ui/desktopLayout.js`), caixas (`boxes`, `boxStore`, `boxService`, `items`, `itemIcons`, `iconPixels`), barra de sites (`siteIcons`), galeria (`gallery`), importação do iTop (`itopImport`) e proteção dos ícones (`iconsGuard`)
- `src/browser/`: o navegador do Vitral (LibreWolf: achar, baixar, perfil gerado, tema para Brave/Helium)
- `src/leitor/`: a janela do leitor de PDF, os arquivos que ela pode abrir, a estante e as coleções (`dados.js`), os livros físicos, as sessões de leitura, o cronômetro e os totais (`leituras.js`, testado em `test/leituras.test.js`)
- `src/wallpaperEngine.js` e `src/wallpaperPreview.js`: papéis de parede e as prévias deles; `src/rainmeter.js`: layouts do Rainmeter
- `src/psLoop.js`: os scripts do PowerShell que ficam rodando (`media.ps1`: o que está tocando; `system.ps1`: desempenho; `procs.ps1`: processos), usados por `media.js`, `system.js` e `procs.js`
- `src/watchdog.js`: o vigia que devolve os ícones se o Vitral cair; `src/startup.js`: o atalho de início com o Windows e os atalhos "Vitral" do Iniciar e da Área de Trabalho
- `src/native/win32.js`: chamadas ao Windows (koffi); `src/native/shellImage.js`: ícones e miniaturas como o Explorador mostra

Páginas (todas abertas por `vitral://app/`):

- `ui/shared/`: o que as páginas têm em comum: `base.css` (cores, cantos, letra, botões e campos das janelas do Vitral), `color.mjs` e `time.mjs` (cores do tema, relógio, calendário e saudação)
- `ui/index.html`, `ui/app.js`, `ui/style.css`: o editor de temas; `ui/desktopLayout.js` e `ui/boxesView.js`: as contas da área de trabalho, as mesmas no app e na prévia do editor
- `ui/desktop/`: a janela anfitriã, os widgets e a agenda grande (`agenda.mjs`, `agenda.css`)
- `ui/navegador/`: a janela "Navegador do Vitral"
- `ui/leitor/`: o leitor de PDF: `mesa.mjs` (a mesa infinita e as páginas), `anotar.mjs` (grifos, notas e setas), `painel.mjs`, `busca.mjs`, `estante.mjs` (estante, status, coleções e tempo lido), `ficha.mjs` (ficha de cada livro), `cronometro.mjs` (o cronômetro da barra), `leitor.mjs` (liga tudo); contas puras em `lib/` (testadas em `test/leitor.test.mjs`); pdf.js e pdf-lib em `vendor/`

Outros:

- `tools/`: scripts de conferência (janelas, ordem, captura da área de trabalho)
- `installer/`: código-fonte do `Vitral.exe` (`VitralLauncher.cs`), do `VitralSetup.exe` (`VitralSetup.cs`) e script de compilação (`build.ps1`)

## Testes

```powershell
npm test
```
