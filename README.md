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

Built-in profiles place the buttons exactly over the native ones of each app. A setup assistant can switch VS Code to the system title bar, style GTK apps so the space matches, and undo everything it changed.

A soft shadow, stronger on the focused window, and an optional Genie minimize effect complete the look. The Genie is the one from Orla Dock, and the two never run at the same time. AeroLights works together with Orla Dock, Soft Corners and Blur my Shell.

---

## Em português

Botões de janela no estilo do macOS (fechar, minimizar, maximizar) por cima de **todas** as janelas do GNOME Shell, mesmo as de apps que desenham a própria barra de título.

## Recursos

- **Botões em qualquer janela**, presos ao ator dela: seguem movimento, redimensionamento, workspaces, Visão Geral e o genie. Somem em tela cheia. Menus, diálogos e telas de abertura ficam de fora.
- **Como no macOS:** cinza sem foco, coloridos com foco, símbolos nos três ao passar o mouse.
- **Perfis por aplicativo:** modo, canto, deslocamento, tamanho e espaçamento. Prontos para VS Code, Discord, Brave, Chromium/Chrome e Firefox.
- **Assistente** com desfazer para GTK/libadwaita, VS Code e os botões nativos à esquerda; instruções para Flatpak, Chromium e Discord.
- **Sombra** suave, mais forte na janela com foco.
- **Genie** igual ao da Orla Dock. Com o Gênio da Orla ativo, o daqui fica parado.

## O que cada app faz

| App | Modo | Testado |
| --- | --- | --- |
| Arquivos, Configurações, Terminal (Ptyxis), Editor de Texto | nativo + AeroLights | sim |
| Flatpak (Extension Manager) | nativo + AeroLights | sim |
| Janelas X11 com moldura do sistema | nativo + AeroLights | sim |
| VS Code 1.148 | forçado; nativo pelo assistente | sim, nos dois |
| Brave Origin 1.100 | forçado; nativo só via XWayland | sim, nos dois |
| Firefox | forçado | sim |
| Discord | forçado | só na tela de login |
| Chromium / Chrome | forçado (mesma geometria do Brave) | não instalado na máquina de teste |
| Snap | detectado pelo tipo de janela | não instalado na máquina de teste |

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

Se você usou o assistente, desfaça as mudanças na aba **Apps** antes de desinstalar.

## Testes

```bash
./scripts/check.sh                      # sintaxe, schema, cabeçalhos, genie igual ao da Orla
./scripts/test-prefs.sh                 # assistente e todas as abas das preferências
./scripts/test-shell.sh                 # num GNOME Shell descartável, com mouse virtual
WITH_OTHERS=1 ./scripts/test-shell.sh   # junto com Orla Dock, Soft Corners e Blur my Shell
MONITORS="1920x1080 3840x2160" SCALES=1.25,2 ONLY=monitors ./scripts/test-shell.sh
```

## Organização do código

- `lib/manager.js` cria uma `WindowDecoration` (`lib/decoration.js`) por janela.
- `lib/trafficLights.js`, `lib/shadow.js` e `lib/genie.js` são as peças visuais.
- `lib/profiles.js` (puro) calcula a posição dos botões; o Shell e as preferências usam o mesmo.
- `prefs/` tem as abas e o assistente (`assistant.js`, `jsonc.js`, `gtkCss.js`).
- Etapa 2 (ainda não feita): o menu do botão verde vai ouvir o sinal `zoom-hover`; as animações de abrir e fechar entram no `manager.js` como um módulo ao lado do genie.

## Limitações conhecidas

- **Espaço do app:** o Shell não consegue empurrar o conteúdo de um app. Os botões cobrem os nativos, por isso eles precisam estar à esquerda (`close,minimize,maximize:`); o assistente faz isso.
- **Brave e Chromium no Wayland:** o GNOME não oferece barra do sistema a janelas Wayland, então "Usar barra de título e bordas do sistema" só tem efeito via XWayland.
- **Discord:** a janela é criada com `frame: false`, sem opção para mudar. Os botões dele continuam à direita.
- **Duplo clique em barras próprias:** o Shell não vê cliques dentro de um app Wayland. Electron e Chromium já maximizam sozinhos; para os demais, o perfil pode criar uma faixa, que fica por cima do app.
- **Sombra no genie:** ela se esconde durante o efeito e volta no fim, porque o Clutter desenha a janela deformada numa textura do tamanho dela.
- **Sombra dupla:** apps que já desenham sombra (GTK) ficam com a deles somada à nossa.
- **GTK3 com o estilo do assistente:** os botões ficam com 16 px e mais afastados.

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
