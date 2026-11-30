<p align="center"><img src="icons/aerolights-mark.svg" width="128" alt="AeroLights icon"></p>

# AeroLights

**Traffic-light window buttons on top of every GNOME window, with per-app profiles, a soft shadow and a Genie effect.**

| Windows and shadow | VS Code |
| --- | --- |
| ![Focused and unfocused windows](store/screenshots/01-windows.png) | ![Buttons over VS Code](store/screenshots/03-vscode.png) |

| Genie | Preferences |
| --- | --- |
| ![Genie effect](store/screenshots/04-genie.png) | ![Preferences](store/screenshots/05-preferences.png) |

## Description

AeroLights is a native GNOME Shell extension that draws close, minimize and maximize buttons on top of every window, including the ones that draw their own title bar and ignore GTK themes: VS Code, Discord, Brave, Firefox, GTK4/libadwaita apps and Flatpaks.

The buttons are children of the window itself, so they follow it while it moves, resizes, changes workspace and minimizes. They turn gray on unfocused windows, show their symbols when the pointer is over the group, and only react inside the buttons: dragging and clicking the rest of the title bar still belongs to the app.

The app's own controls are found by looking at its title bar and hidden behind a live copy of the bar's own background, so they never show through and never react. The buttons sit in the space they leave, centered on the bar, with the same size and spacing in every app and at any screen scale. GTK apps draw the same buttons themselves, through CSS.

A soft shadow, stronger on the focused window, and an optional Genie minimize effect complete the look. The Genie is the one from Orla Dock, and the two never run at the same time. AeroLights works together with Orla Dock, Soft Corners and Blur my Shell.

---

## Em português

Botões de janela no estilo do macOS (fechar, minimizar, maximizar) por cima de **todas** as janelas do GNOME Shell, mesmo as de apps que desenham a própria barra de título.

## Recursos

- **Os mesmos botões em todas as janelas:** 12 px, 8 px de espaço, 8 px de margem, centrados na barra. Medidas e cores moram em `lib/metrics.js`.
- **Como no macOS:** cinza sem foco (claro ou escuro, seguindo a barra do app), símbolos só com o mouse no grupo.
- **Controles do app escondidos**, sem restos e sem clique, em qualquer posição, escala ou tema.
- **Perfis por aplicativo**, lista de ignorados, assistente com desfazer e modo de depuração.
- **Sombra** suave, mais forte na janela com foco.
- **Genie** igual ao da Orla Dock. Com o Gênio da Orla ativo, o daqui fica parado.

## Como cada janela é tratada

A decisão fica num lugar só, `lib/strategy.js`:

| Janela | Estratégia | Testado |
| --- | --- | --- |
| GTK4/libadwaita (Arquivos, Configurações, Terminal…) | `css`: o GTK desenha os botões | sim |
| GTK3 | `css` | sim |
| Moldura X11 do sistema (Spotify, Brave via XWayland) | `css` | sim |
| GTK sem acesso ao gtk.css (Flatpak sem permissão) | `overlay` com máscara | sim |
| VS Code, barra própria e nativa | `overlay` com máscara | sim |
| Brave, abas horizontais e verticais | `overlay` com máscara | sim |
| Claude Desktop, Firefox | `overlay` com máscara | sim |
| Discord | `overlay`, máscara à direita | tela de login |
| Qualquer outro | `overlay`, máscara se houver o que esconder | |

**Como os controles são achados** (`lib/detect.js`): o compositor só vê um retângulo, então o topo da janela é lido e procuramos três símbolos no mesmo passo, um deles um traço. A leitura acontece quando a janela muda (tamanho, estado, escala, monitor, tema) e, com intervalo mínimo, quando o app redesenha. Uma medida só vale como firme depois de duas leituras iguais.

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

Para os apps GTK, aplique o estilo na aba **Apps** (ou `gjs -m scripts/gtk-style.js apply`) e reabra os apps.

Se você usou o assistente, desfaça as mudanças na aba **Apps** antes de desinstalar.

## Testes

```bash
./scripts/check.sh                      # sintaxe, schema, cabeçalhos, genie igual ao da Orla
./scripts/test-prefs.sh                 # assistente e todas as abas das preferências
./scripts/test-shell.sh                 # num GNOME Shell descartável, com mouse virtual
WITH_OTHERS=1 ./scripts/test-shell.sh   # junto com Orla Dock, Soft Corners e Blur my Shell
MONITORS="1920x1080 3840x2160" SCALES=1.25,2 ONLY=monitors ./scripts/test-shell.sh
```

Com a extensão ligada, `./scripts/geometry.sh` mostra a posição e o tamanho dos botões de cada janela aberta.

## Organização do código

- `lib/manager.js` cria uma `WindowDecoration` (`lib/decoration.js`) por janela.
- `lib/metrics.js` é a fonte das medidas, cores e do desenho; `lib/strategy.js` decide o que cada janela recebe.
- `lib/detect.js` e `lib/sampler.js` medem a barra do app; `lib/nativeMask.js` esconde os controles dele.
- `lib/trafficLights.js`, `lib/shadow.js` e `lib/genie.js` são as peças visuais.
- `prefs/` tem as abas e o assistente (`assistant.js`, `jsonc.js`, `gtkCss.js`).
- Etapa 2 (ainda não feita): o menu do botão verde vai ouvir o sinal `zoom-hover`; as animações de abrir e fechar entram no `manager.js` como um módulo ao lado do genie.

## Limitações conhecidas

- **Espaço do app:** o Shell não consegue empurrar o conteúdo de um app. Por isso os controles nativos ficam ligados e à esquerda (`close,minimize,maximize:`): o espaço deles vira o nosso.
- **Discord:** a página não reserva espaço à esquerda. Para não cobrir as setas de navegação, os botões ficam no primeiro espaço livre depois delas. Um deslocamento negativo no perfil os traz para a borda, por cima das setas.
- **Controles muito diferentes** (sem o traço de minimizar, ou só um botão) não são reconhecidos: os nossos botões aparecem, mas os do app continuam visíveis.
- **GTK3:** o símbolo aparece só no botão sob o mouse; o GTK3 não informa o hover do grupo.
- **Passo na escala fracionada:** 20 px a 133% são 26,67 pixels físicos; usamos 27 para os três ficarem iguais e nítidos.
- **Diálogos** não recebem overlay: nos apps GTK o próprio CSS cuida deles.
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
