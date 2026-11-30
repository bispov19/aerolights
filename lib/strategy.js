// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// strategy.js — O lugar onde se decide como cada janela é tratada.
//
//   overlay  os nossos botões, com os nativos detectados e escondidos
//   none     sem botões
//
// Regra principal: a AeroLights só mexe nos botões. Nada de CSS, configuração
// ou arquivo de app nenhum; tudo acontece por cima da janela, no compositor.
// Por isso a estratégia é a mesma para GTK, Chromium, Electron, Qt e X11, e o
// resultado também. Em decoration.js:
//
//   • controles nativos achados → são escondidos e os nossos entram no lugar;
//   • o app já tem botões estilo macOS à esquerda → não desenhamos outros;
//   • Discord → fica como é. A página não deixa espaço à esquerda (há setas ali)
//     e não dá para mudar isso sem modificá-lo. Está em BUILTIN com modo 'off'.
//   • nada achado → os nossos, no primeiro espaço livre.
//
// Para tratar um app novo de outro jeito, acrescente uma regra em decide().

import {windowKind} from './windowFilter.js';

/**
 * @param {Meta.Window} window
 * @param {object} profile - perfil do app ({} se não houver)
 */
export function decide(window, profile) {
    const kind = windowKind(window);
    if (profile.mode === 'off')
        return {kind, strategy: 'none', reason: 'desligado no perfil'};
    return {kind, strategy: 'overlay', reason: 'botões por cima, nativos escondidos'};
}
