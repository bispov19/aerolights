// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// shadow.js — a sombra de uma janela: 8 fatias em volta dela.
//
// As texturas (pequenas) são criadas uma vez e usadas por todas as janelas.
// Mudar de tamanho só move as fatias; mudar o foco só anima a opacidade.
// Nada é recalculado a cada quadro.

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {renderSlice, shadowMetrics, sliceRects} from './shadowMath.js';

const FADE_MS = 180;

/**
 * Aumenta a área de pintura das janelas X11. Nelas o Mutter calcula a área
 * sozinho, sem contar os nossos filhos, e a sombra sairia cortada quando outro
 * efeito (ex.: Soft Corners) desenha a janela numa textura. Não desenha nada.
 */
export const VolumeEffect = GObject.registerClass(
class AeroLightsVolume extends Clutter.Effect {
    _init(margin) {
        super._init();
        this.margin = margin;
    }

    vfunc_modify_paint_volume(volume) {
        const m = this.margin;
        const origin = volume.get_origin();
        origin.x -= m;
        origin.y -= m;
        volume.set_origin(origin);
        volume.set_width(volume.get_width() + 2 * m);
        volume.set_height(volume.get_height() + 2 * m);
        return true;
    }
});

/** Texturas das fatias, compartilhadas por todas as janelas. */
export class ShadowTextures {
    constructor(spread, offset) {
        this.metrics = shadowMetrics(spread, offset);
        this.rects = sliceRects(this.metrics);
        const cogl = global.stage.context.get_backend().get_cogl_context();
        this.contents = {};
        for (const [name, [x, y, w, h]] of Object.entries(this.rects)) {
            const content = St.ImageContent.new_with_preferred_size(w, h);
            content.set_bytes(cogl, new GLib.Bytes(renderSlice(this.metrics, x, y, w, h)),
                Cogl.PixelFormat.RGBA_8888_PRE, w, h, w * 4);
            this.contents[name] = content;
        }
    }
}

export const WindowShadow = GObject.registerClass(
class AeroLightsShadow extends Clutter.Actor {
    _init() {
        super._init({name: 'aerolights-shadow', reactive: false, opacity: 0});
        this._aeroOwned = true;
        this._slices = {};
        for (const name of ['tl', 'tr', 'bl', 'br', 't', 'b', 'l', 'r']) {
            this._slices[name] = new Clutter.Actor();
            this.add_child(this._slices[name]);
        }
    }

    setTextures(textures) {
        this._textures = textures;
        for (const [name, slice] of Object.entries(this._slices))
            slice.set_content(textures.contents[name]);
        this._size = '';
    }

    /** Posiciona em volta da janela (coordenadas relativas ao window actor). */
    setFrame(x, y, width, height) {
        const {metrics: m, rects} = this._textures;
        this.set_position(x, y);
        const key = `${width}x${height}`;
        if (this._size === key)
            return;
        this._size = key;
        // Janela menor que os cantos da sombra: melhor nenhuma que uma torta.
        this._fits = width >= 2 * m.inner && height >= 2 * m.inner;
        this._syncVisible();
        if (!this._fits)
            return;

        const right = width - 2 * m.inner, bottom = height - 2 * m.inner;
        for (const [name, slice] of Object.entries(this._slices)) {
            const [rx, ry, rw, rh] = rects[name];
            const stretchX = name === 't' || name === 'b';
            const stretchY = name === 'l' || name === 'r';
            slice.set_position(
                stretchX ? m.inner : rx + (rx >= m.inner ? right : 0),
                stretchY ? m.inner : ry + (ry >= m.inner ? bottom : 0));
            slice.set_size(
                stretchX ? width - 2 * m.inner : rw,
                stretchY ? height - 2 * m.inner : rh);
        }
    }

    /** Fora da área desenhada da janela, e não só transparente. */
    hold(held) {
        this._heldBack = held;
        this._syncVisible();
    }

    _syncVisible() {
        this.visible = Boolean(this._fits) && !this._heldBack;
    }

    /** @param {number} strength - 0..1 */
    fadeTo(strength, animate = true) {
        const opacity = Math.round(255 * strength);
        this.remove_all_transitions();
        if (!animate) {
            this.opacity = opacity;
            return;
        }
        this.ease({opacity, duration: FADE_MS, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
    }
});
