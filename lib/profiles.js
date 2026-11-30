// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// profiles.js — perfis por aplicativo e o cálculo da posição dos botões.
//
// Módulo puro (nada de St/Clutter/GTK): o Shell e a janela de preferências
// importam este mesmo arquivo, então a posição mostrada é sempre a usada.
//
// Há três "tipos" de janela (kind):
//   gtk    – app GTK com barra nativa (libadwaita e GTK3)
//   ssd    – janela X11 com a moldura desenhada pelo sistema
//   forced – o app desenha a própria barra (Electron, Chromium, Qt…)
//
// Os perfis prontos foram medidos com o app de verdade (ver README), com os
// botões nativos à esquerda (close,minimize,maximize:). `native` guarda onde
// o app põe os botões dele: centro do primeiro (cx, cy) e a distância entre
// eles (pitch). Os nossos são desenhados exatamente por cima.

export const MODES = ['auto', 'native', 'forced', 'off'];

/** Onde ficam os botões nativos do GTK/libadwaita. */
export const GTK_NATIVE = {cx: 23, cy: 23, pitch: 37};
/** Barra nativa que o Chromium/Electron desenha com o tema GTK. */
export const CHROMIUM_NATIVE = {cx: 18, cy: 18, pitch: 34};

/** Chromium com abas na barra de título (a dele, não a do sistema). */
export const CHROMIUM_TABS = {cx: 16, cy: 20, pitch: 32};
export const FIREFOX_TABS = {cx: 19, cy: 18, pitch: 37};
/** Moldura do sistema nas janelas X11 (mutter-x11-frames). */
export const SSD_NATIVE = {cx: 19, cy: 19, pitch: 36};

/** O bloco do gtk.css põe os botões aqui (e reserva o espaço certo). */
export const GTK_CSS_X = 14;
export const GTK_HEADER_HEIGHT = 47;
const SSD_CSS_X = 12;
const SSD_HEADER_HEIGHT = 38;

/** Diâmetro mínimo para cobrir o símbolo do botão nativo. */
const COVER_SIZE = 14;

export const BUILTIN = {
    vscode: {
        name: 'Visual Studio Code',
        ids: ['code', 'com.microsoft.vscode', 'code-url-handler', 'com.visualstudio.code',
            'codium', 'vscodium', 'com.vscodium.codium'],
        assistant: 'vscode',
        mode: 'forced',
        native: {forced: {cx: 16, cy: 17.5, pitch: 32}, native: CHROMIUM_NATIVE},
    },
    discord: {
        name: 'Discord',
        ids: ['discord', 'com.discordapp.discord'],
        assistant: 'discord',
        // A janela é criada com frame:false: só existe o modo forçado. Os
        // botões do Discord ficam à direita.
        mode: 'forced',
        x: 12, y: 10,
    },
    brave: {
        name: 'Brave',
        ids: ['brave-origin', 'brave-browser', 'com.brave.origin', 'com.brave.browser'],
        assistant: 'chromium',
        mode: 'forced',
        native: {forced: CHROMIUM_TABS, native: CHROMIUM_NATIVE},
    },
    chromium: {
        name: 'Chromium / Chrome',
        ids: ['chromium', 'chromium-browser', 'org.chromium.chromium', 'google-chrome',
            'com.google.chrome'],
        assistant: 'chromium',
        mode: 'forced',
        native: {forced: CHROMIUM_TABS, native: CHROMIUM_NATIVE},
    },
    firefox: {
        name: 'Firefox',
        ids: ['org.mozilla.firefox', 'firefox'],
        mode: 'forced',
        native: {forced: FIREFOX_TABS, native: CHROMIUM_NATIVE},
    },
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

/** Chave do perfil de um app: a do perfil pronto ou o próprio id. */
export function profileKey(ids, user) {
    for (const id of ids) {
        for (const [key, builtin] of Object.entries(BUILTIN)) {
            if (builtin.ids.includes(id))
                return key;
        }
    }
    return ids.find(id => id in user) ?? null;
}

/** Perfil pronto + o que o usuário mudou. */
export function mergedProfile(key, user) {
    return {...BUILTIN[key] ?? {}, ...user[key] ?? {}};
}

/** "close,minimize,maximize:" → os botões nativos estão à esquerda, nesta ordem? */
export function nativeButtonsOnLeft(layout) {
    const left = layout.split(':')[0].split(',').map(s => s.trim())
        .filter(s => s && s !== 'appmenu' && s !== 'icon' && s !== 'menu' && s !== 'spacer');
    return left.join(',') === 'close,minimize,maximize';
}

/**
 * Posição e tamanho dos botões.
 *
 * @param {object} g - opções globais: size, spacing, marginX, marginY, offsetX,
 *   offsetY, nativeLeft, gtkCss ({size, spacing} ou null)
 * @param {string} kind - 'gtk', 'ssd' ou 'forced'
 * @param {object} profile - resultado de mergedProfile() ({} se não houver)
 * @returns {object|null} {size, spacing, x, y, corner}; null = sem botões
 */
export function resolveLayout(g, kind, profile) {
    const mode = profile.mode ?? 'auto';
    if (mode === 'off')
        return null;

    const corner = profile.corner === 'right' ? 'right' : 'left';
    let size = g.size, spacing = g.spacing, x = g.marginX, y = g.marginY;

    let native = null;
    if (kind === 'gtk')
        native = GTK_NATIVE;
    else if (kind === 'ssd')
        native = SSD_NATIVE;
    else if (profile.native)
        native = profile.native[mode === 'native' ? 'native' : 'forced'];

    if (g.gtkCss && g.nativeLeft && corner === 'left' && (kind === 'gtk' || kind === 'ssd')) {
        // O gtk.css já deixou o espaço exato para os nossos botões.
        const height = kind === 'gtk' ? GTK_HEADER_HEIGHT : SSD_HEADER_HEIGHT;
        size = g.gtkCss.size;
        spacing = g.gtkCss.spacing;
        x = kind === 'gtk' ? GTK_CSS_X : SSD_CSS_X;
        y = Math.floor((height - size) / 2);
    } else if (g.gtkCss && native === CHROMIUM_NATIVE && g.nativeLeft && corner === 'left') {
        // A barra nativa do Chromium/Electron também usa o tema GTK, mas com
        // medidas próprias: botões de 16 px a cada 30.
        size = profile.size || 16;
        spacing = Math.max(0, 30 - size);
        x = Math.round(16 - size / 2);
        y = Math.round(18 - size / 2);
    } else if (native && g.nativeLeft && corner === 'left') {
        // Cobre os botões nativos: mesmo centro, mesma distância.
        size = profile.size || Math.max(size, COVER_SIZE);
        spacing = Math.max(0, native.pitch - size);
        x = Math.round(native.cx - size / 2);
        y = Math.round(native.cy - size / 2);
    } else {
        x = profile.x ?? x;
        y = profile.y ?? y;
    }

    // O que o usuário escolheu para este app vale mais que o perfil pronto.
    if (profile.size)
        size = profile.size;
    if (profile.spacing !== undefined && profile.spacing >= 0)
        spacing = profile.spacing;
    x += g.offsetX + (profile.dx ?? 0);
    y += g.offsetY + (profile.dy ?? 0);
    return {size, spacing, x, y, corner, strip: profile.strip ?? 0};
}
