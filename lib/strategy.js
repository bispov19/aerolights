// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// strategy.js — O lugar onde se decide como cada janela é tratada.
//
//   css      o gtk.css do AeroLights já desenha os botões: nada por cima
//   overlay  os nossos botões, com os nativos detectados e mascarados
//   none     sem botões
//
// Estratégia por tipo de app, e por quê:
//
//   GTK3/GTK4/libadwaita → css. O próprio app desenha círculos com as medidas
//     do metrics.js, centrados no cabeçalho dele. Sem overlay: nunca há dois.
//   Moldura X11 do sistema (mutter-x11-frames é GTK4) → css, pelo mesmo motivo.
//   GTK sem acesso ao gtk.css (Flatpak sem permissão) → overlay com máscara.
//   Chromium/Electron com Window Controls Overlay (Brave, VS Code, Claude)
//     → overlay com máscara. Pedir para o app não desenhar os controles é
//     possível (button-layout vazio ou controlsStyle: hidden), mas aí ele
//     também devolve o espaço e o conteúdo vai para baixo dos nossos. Com os
//     controles ligados, o espaço é nosso: ficamos dentro dele.
//   Discord → overlay com máscara. Os controles são HTML da página
//     (frame: false), à direita, sem opção para desligar.
//   Qualquer outro → overlay; a máscara só existe se houver o que mascarar.
//
// Para tratar um app novo de outro jeito, acrescente uma regra em decide().

import {windowKind} from './windowFilter.js';

/**
 * @param {Meta.Window} window
 * @param {object} profile - perfil do app ({} se não houver)
 * @param {object} gtk - {active, flatpak}: ver gtkStyle.js
 */
export function decide(window, profile, gtk) {
    const kind = windowKind(window);
    if (profile.mode === 'off')
        return {kind, strategy: 'none', reason: 'desligado no perfil'};
    if (profile.mode === 'forced')
        return {kind, strategy: 'overlay', reason: 'forçado no perfil'};
    if (kind === 'forced')
        return {kind, strategy: 'overlay', reason: 'o app desenha a própria barra'};
    if (!gtk.active)
        return {kind, strategy: 'overlay', reason: 'estilo GTK não instalado'};
    if (window.get_sandboxed_app_id() && !gtk.flatpak)
        return {kind, strategy: 'overlay', reason: 'Flatpak sem acesso ao gtk.css'};
    return {kind, strategy: 'css', reason: 'o gtk.css desenha os botões'};
}
