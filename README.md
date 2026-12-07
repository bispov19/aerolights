<p align="center"><img src="icons/aerolights-mark.svg" width="128" alt="AeroLights icon"></p>

# AeroLights

**Traffic-light window buttons on top of every GNOME window, with per-app profiles, a soft shadow and a Genie effect.**

| GTK | VS Code |
| --- | --- |
| ![The same buttons on a GTK window](store/screenshots/01-windows.png) | ![Buttons over VS Code](store/screenshots/03-vscode.png) |

| Genie | Preferences |
| --- | --- |
| ![Genie effect](store/screenshots/04-genie.png) | ![Preferences](store/screenshots/05-preferences.png) |

## Description

AeroLights is a native GNOME Shell extension that draws close, minimize and maximize buttons on top of every window, including the ones that draw their own title bar and ignore GTK themes: VS Code, Brave, Firefox, GTK4/libadwaita apps and Flatpaks.

The buttons are children of the window itself, so they follow it while it moves, resizes, changes workspace and minimizes. They turn gray on unfocused windows, show their symbols when the pointer is over the group, and only react inside the buttons: dragging and clicking the rest of the title bar still belongs to the app.

The app's own controls are found by looking at its title bar and hidden behind a live copy of the bar's own background, so they never show through and never react. The buttons take their place, with the same size and spacing in every app and at any screen scale. AeroLights only touches the buttons: it never changes the theme, settings or files of any app.

A soft shadow, stronger on the focused window, and a Genie minimize effect are optional and off by default. The Genie is the one from Orla Dock, and the two never run at the same time. AeroLights works together with Orla Dock, Soft Corners and Blur my Shell.

---

## Em português

Botões de janela no estilo do macOS (fechar, minimizar, maximizar) por cima de **todas** as janelas do GNOME Shell, mesmo as de apps que desenham a própria barra de título.

## Recursos

- **Somente botões** (padrão): a AeroLights mexe só nos três botões. Nunca escreve em tema, configuração ou arquivo de outro app.
- **Os mesmos botões em todas as janelas**, proporcionais a um único valor D (16 px, de 12 a 32): 1,65 D entre centros, 1,2 D da borda esquerda, 1,4 D do topo. Em barras de altura comum, ficam no centro delas.
- **Como no macOS:** cinza sem foco (claro ou escuro, seguindo a barra do app), símbolos só com o mouse no grupo.
- **Do lado do app:** se os botões do próprio app ficam à direita (Discord, ONLYOFFICE, muitos apps com barra própria), os do AeroLights ficam à direita também, no lugar deles, na ordem minimizar, maximizar, fechar. O perfil do app pode fixar o lado (`corner`), e então o outro canto nem é lido.
- **Controles do app escondidos**, sem restos e sem clique. Se o app já tem botões estilo macOS à esquerda, não há um segundo grupo.
- **Perfis por aplicativo** (só deslocamento horizontal, canto ou desligar), lista de ignorados e modo de depuração.
- **Opcionais:** sombra de janela (com "Somente botões" desligado) e efeito genie (desligado por padrão; com a Orla Dock ativa, ela cuida do genie).

## Como cada janela é tratada

A estratégia é uma só (`lib/strategy.js`): botões por cima, nativos escondidos.

| Janela | Testado |
| --- | --- |
| GTK4/libadwaita (os apps do GNOME), GTK3 e Flatpak | sim |
| Moldura X11 do sistema (Spotify) | sim |
| VS Code, barra própria e nativa | sim |
| Brave, abas horizontais e verticais; Firefox; Claude Desktop | sim |
| Thunderbird (controles depois de uma barra lateral), LibreOffice, Deezer, VLC, Solaar, YouTube Music, LocalSend | sim |
| Discord, ONLYOFFICE e qualquer app com os botões à direita | botões à direita, no lugar dos dele (Discord: login; ONLYOFFICE: janela que imita a barra) |

**Como os controles são achados** (`lib/detect.js`): o compositor só vê um retângulo, então o topo da janela é lido e procuramos o X de fechar com − e □ (ou duas setas) no mesmo passo, em qualquer lugar da barra. Um ou dois botões só valem na borda, e quando a janela não maximiza ou o GNOME está configurado assim. A leitura acontece quando a janela muda (tamanho, estado, escala, monitor, tema) e, com intervalo mínimo, quando o app redesenha. Uma medida só vale como firme depois de duas leituras iguais, e só se, com a máscara aplicada, não sobrar um X de fechar do lado de fora. `tests/fuzz.js` sorteia milhares de barras diferentes: nenhuma pode sair errada.

**Como a janela abre sem piscar** (`lib/sampler.js`, `lib/memory.js`): a leitura usa um clone do conteúdo, então vale já no começo da animação de abrir. O conteúdo fica invisível até os nativos estarem cobertos: uns 30 a 80 ms num app conhecido, até 300 ms na primeira vez de um app novo. A posição fica lembrada por app nas opções da extensão.

**Como são escondidos** (`lib/nativeMask.js`): uma coluna de 1 px da própria janela, entre dois botões, é esticada por cima deles. É um clone ao vivo, então acompanha tema, foco e degradê sem ler pixels. Um segundo ator recebe os cliques da área e age como barra de título.

## Instalação

Precisa do GNOME Shell 51.

```bash
git clone https://github.com/bispov19/aerolights.git
cd aerolights
./scripts/install.sh
```

Saia da sessão e entre de novo (no Wayland o Shell só descobre extensões novas ao iniciar). Depois:

```bash
gnome-extensions enable aerolights@bispov19
gnome-extensions prefs aerolights@bispov19
```

**Vindo da versão 0.1 ou 0.2:** se você aplicou algo pelo assistente antigo, tire a linha `"window.titleBarStyle": "native"` do settings.json do VS Code e o bloco entre `>>> AeroLights >>>` e `<<< AeroLights <<<` de `~/.config/gtk-3.0/gtk.css` e `~/.config/gtk-4.0/gtk.css`.

## Testes

```bash
./scripts/check.sh                      # sintaxe, schema, cabeçalhos, genie igual ao da Orla
./scripts/test-prefs.sh                 # métricas, detecção e todas as abas das preferências
./scripts/test-shell.sh                 # num GNOME Shell descartável, com mouse virtual
WITH_OTHERS=1 ./scripts/test-shell.sh   # junto com Orla Dock, Soft Corners e Blur my Shell
MONITORS="1920x1080 3840x2160" SCALES=1.25,2 ONLY=monitors ./scripts/test-shell.sh
APPS='[{"name":"x","argv":["app"]}]' ONLY=sweep ./scripts/test-shell.sh   # abre, mede e fecha cada app da lista
```

Com a extensão ligada, `./scripts/geometry.sh` mostra a posição e o tamanho dos botões de cada janela aberta.

## Organização do código

- `lib/manager.js` cria uma `WindowDecoration` (`lib/decoration.js`) por janela.
- `lib/metrics.js` é a fonte das medidas, cores e do desenho; `lib/strategy.js` decide o que cada janela recebe.
- `lib/detect.js` e `lib/sampler.js` medem a barra do app; `lib/nativeMask.js` esconde os controles dele.
- `lib/trafficLights.js`, `lib/shadow.js` e `lib/genie.js` são as peças visuais.
- `prefs/` tem as abas. `tests/measure.py` mede os botões numa captura de tela.
- Etapa 2 (ainda não feita): o menu do botão verde vai ouvir o sinal `zoom-hover`; as animações de abrir e fechar entram no `manager.js` como um módulo ao lado do genie.

## Limitações conhecidas

- **Espaço do app:** o Shell não consegue empurrar o conteúdo de um app. Por isso os controles nativos ficam ligados e à esquerda (`close,minimize,maximize:`): o espaço deles vira o nosso.
- **Discord na primeira abertura:** a página desenha os controles uns 3 s depois de a janela abrir; até a leitura seguinte, eles podem aparecer por um instante. Da segunda vez em diante, a posição já é lembrada.
- **Controles sem X de fechar** (desenho totalmente próprio) não são reconhecidos: os nossos botões aparecem num espaço livre, e os do app continuam visíveis.
- **Altura:** as barras dos apps vão de 33 a 47 px, e a extensão não pode mudá-las; os botões ficam no centro da barra de cada um.
- **Conteúdo colado nos controles** (ex.: aba do Brave a 103 px): o grupo recua para a esquerda até caber, sem mudar o espaço entre os botões.
- **Diálogos** não recebem botões.
- **Sombra no genie:** ela se esconde durante o efeito e volta no fim.
- **Sombra dupla:** apps que já desenham sombra ficam com a deles somada à nossa.

## Créditos / Credits

- **Autor / Author:** Vinícius de Souza Bispo
- **GitHub:** <https://github.com/bispov19/aerolights>

## Licença / License

Copyright (c) 2026 Vinícius de Souza Bispo

**English.** AeroLights uses a custom license based on MIT, with mandatory attribution (`LicenseRef-MIT-Attribution`). If you distribute or make available a copy, a fork, a modified version or a project with substantial portions of this code, you must:

- **Keep the copyright:** the notice "Copyright (c) 2026 Vinícius de Souza Bispo", the file headers and the license text.
- **Show the credit** below, with the link, in the README and on the "About" screen, if there is one. An unmodified copy only has to keep the ones already here.
- **State that you modified the code**, if you did, and not present your version as the original project.

Anyone who distributes it without meeting these conditions has no permission to use the code. If you only use the extension on your own computer, you don't have to do anything.

Required credit (exact text):

```text
Based on AeroLights by Vinícius de Souza Bispo
https://github.com/bispov19/aerolights
```

**Português.** O AeroLights usa uma licença própria baseada na MIT, com atribuição obrigatória (`LicenseRef-MIT-Attribution`). Quem distribuir ou disponibilizar uma cópia, um fork, uma versão modificada ou um projeto com partes substanciais deste código deve:

- **Manter o copyright:** o aviso "Copyright (c) 2026 Vinícius de Souza Bispo", os cabeçalhos dos arquivos e o texto da licença.
- **Mostrar o crédito** acima, com o link, no README e na tela "Sobre", se houver. Uma cópia sem modificações só precisa manter os que já estão aqui.
- **Avisar que modificou o código**, se for o caso, e não se passar pelo projeto original.

Quem distribuir sem cumprir essas condições não tem permissão para usar o código. Quem só usa a extensão no próprio computador não precisa fazer nada.

> **Nota / Note:** esta não é a licença MIT pura, e o GitHub pode mostrá-la como "Other". / This is not the plain MIT License, and GitHub may show it as "Other".

O texto completo está em / The full text is in [LICENSE](LICENSE).
