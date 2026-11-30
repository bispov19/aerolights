// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// profiles.js — perfis por aplicativo: só preferências do usuário.
//
// Nenhuma posição de app mora aqui. Onde ficam os controles nativos e o centro
// da barra é medido na hora (detect.js); o perfil apenas desloca na horizontal,
// troca o canto ou desliga. Tamanho, espaço e altura são iguais em todos. Módulo puro, usado pelo Shell e pelas preferências.

import {SIZE} from './metrics.js';

export const MODES = ['auto', 'off'];

/** Apps conhecidos: nomes pelos quais a janela é reconhecida. */
export const BUILTIN = {
    vscode: {
        name: 'Visual Studio Code',
        ids: ['code', 'com.microsoft.vscode', 'code-url-handler', 'com.visualstudio.code',
            'codium', 'vscodium', 'com.vscodium.codium'],
    },
    claude: {name: 'Claude Desktop', ids: ['com.anthropic.claude', 'claude-desktop', 'claude']},
    // Ignorado de propósito: fica com os botões dele (ver strategy.js).
    discord: {name: 'Discord', ids: ['discord', 'com.discordapp.discord'], mode: 'off'},
    brave: {
        name: 'Brave',
        ids: ['brave-origin', 'brave-browser', 'com.brave.origin', 'com.brave.browser'],
    },
    chromium: {
        name: 'Chromium / Chrome',
        ids: ['chromium', 'chromium-browser', 'org.chromium.chromium', 'google-chrome',
            'com.google.chrome'],
    },
    firefox: {name: 'Firefox', ids: ['org.mozilla.firefox', 'firefox']},
};

export const normalizeId = id => id.trim().toLowerCase().replace(/\.desktop$/, '');

export function parseProfiles(json) {
    try {
        const value = JSON.parse(json);
        return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    } catch {
        return {};
    }
}

/** Chave do perfil de um app: a do app conhecido ou o próprio id. */
export function profileKey(ids, user) {
    for (const id of ids) {
        for (const [key, builtin] of Object.entries(BUILTIN)) {
            if (builtin.ids.includes(id))
                return key;
        }
    }
    return ids.find(id => id in user) ?? null;
}

export function mergedProfile(key, user) {
    const profile = {...BUILTIN[key] ?? {}, ...user[key] ?? {}};
    // Modo de uma versão anterior (ex.: 'native', 'forced'): vale o automático.
    if (!MODES.includes(profile.mode))
        profile.mode = BUILTIN[key]?.mode;
    return profile;
}

/** D e os deslocamentos: opções gerais + perfil do app. */
export function resolveMetrics(config, profile) {
    return {
        size: config.size || SIZE,
        dx: (config.offsetX ?? 0) + (profile.dx ?? 0),
        dy: config.offsetY ?? 0,
        corner: profile.corner === 'right' ? 'right' : 'left',
        strip: profile.strip ?? 0,
    };
}
