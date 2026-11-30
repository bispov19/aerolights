// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// profiles.js — perfis por aplicativo: só preferências do usuário.
//
// Nenhuma posição de app mora aqui. Onde ficam os controles nativos e o centro
// da barra é medido na hora (detect.js); o perfil apenas desloca, muda o
// tamanho ou desliga. Módulo puro, usado pelo Shell e pelas preferências.

import {GAP, MARGIN, SIZE} from './metrics.js';

export const MODES = ['auto', 'forced', 'off'];

/** Apps conhecidos: nomes pelos quais a janela é reconhecida. */
export const BUILTIN = {
    vscode: {
        name: 'Visual Studio Code',
        ids: ['code', 'com.microsoft.vscode', 'code-url-handler', 'com.visualstudio.code',
            'codium', 'vscodium', 'com.vscodium.codium'],
    },
    claude: {name: 'Claude Desktop', ids: ['com.anthropic.claude', 'claude-desktop', 'claude']},
    discord: {name: 'Discord', ids: ['discord', 'com.discordapp.discord']},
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
    // Modo de uma versão anterior (ex.: 'native'): vale o automático.
    if (!MODES.includes(profile.mode))
        delete profile.mode;
    return profile;
}

/** Medidas escolhidas: perfil do app, depois as opções gerais, depois o macOS. */
export function resolveMetrics(config, profile) {
    return {
        size: profile.size || config.size || SIZE,
        gap: profile.spacing >= 0 ? profile.spacing : config.spacing ?? GAP,
        margin: config.marginX ?? MARGIN,
        dx: (config.offsetX ?? 0) + (profile.dx ?? 0),
        dy: (config.offsetY ?? 0) + (profile.dy ?? 0),
        corner: profile.corner === 'right' ? 'right' : 'left',
        strip: profile.strip ?? 0,
    };
}
