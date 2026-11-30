// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// windowFilter.js — quais janelas recebem botões, e de que tipo elas são.

import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import {normalizeId} from './profiles.js';

// Menor que isto não cabe uma barra de título.
const MIN_WIDTH = 160;
const MIN_HEIGHT = 80;
// Telas de abertura: tamanho fixo, pequenas e sem barra (ex.: o atualizador
// do Discord, 300 × 350).
const SPLASH_MAX = 620;

/** Todos os nomes pelos quais a janela pode ser reconhecida. */
export function windowIds(window) {
    const app = Shell.WindowTracker.get_default().get_window_app(window);
    return [
        window.get_wm_class(),
        window.get_wm_class_instance(),
        window.get_gtk_application_id(),
        window.get_sandboxed_app_id(),
        app?.get_id(),
    ].filter(id => id).map(normalizeId);
}

/** @returns {'gtk'|'ssd'|'forced'} */
export function windowKind(window) {
    if (window.get_gtk_application_id())
        return 'gtk';
    if (window.get_client_type() === Meta.WindowClientType.X11 && window.decorated)
        return 'ssd';
    return 'forced';
}

export function isEligible(window) {
    if (window.is_override_redirect() || window.is_skip_taskbar() ||
        window.get_window_type() !== Meta.WindowType.NORMAL ||
        window.get_transient_for() !== null)
        return false;

    const {width, height} = window.get_frame_rect();
    // 0 × 0: a janela ainda não tem conteúdo ('size-changed' avisa depois).
    if (width < MIN_WIDTH || height < MIN_HEIGHT)
        return false;

    const splash = !window.resizeable && windowKind(window) === 'forced' &&
        width <= SPLASH_MAX && height <= SPLASH_MAX;
    return !splash;
}
