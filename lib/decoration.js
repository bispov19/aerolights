// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// decoration.js — tudo o que o AeroLights põe em UMA janela: os botões, a
// sombra e (opcional) a faixa de duplo clique.
//
// Só reage a sinais da própria janela; nada roda a cada quadro.

import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';
import St from 'gi://St';

import {KINDS, TrafficLights} from './trafficLights.js';
import {VolumeEffect, WindowShadow} from './shadow.js';
import {isEligible, windowIds, windowKind} from './windowFilter.js';
import {mergedProfile, profileKey, resolveLayout} from './profiles.js';

// O que muda de qual app/tipo a janela é (recalcula tudo).
const IDENTITY_PROPS = ['window-type', 'wm-class', 'gtk-application-id', 'skip-taskbar',
    'resizeable', 'decorated'];
// O que muda o que se vê.
const STATE_PROPS = ['fullscreen', 'maximized-horizontally', 'maximized-vertically'];

export class WindowDecoration {
    /**
     * @param {object} manager - config, textures e callbacks (ver manager.js)
     * @param {Meta.WindowActor} actor
     */
    constructor(manager, actor) {
        this._manager = manager;
        this.actor = actor;
        this.window = actor.meta_window;
        this._shadowHolds = 0;
        this._laterId = 0;

        actor.connectObject(
            'destroy', () => this._manager.forget(this),
            // No X11 a superfície da janela chega depois e entraria por cima.
            'child-added', (_a, child) => this._onChildAdded(child),
            this);
        for (const prop of IDENTITY_PROPS)
            this.window.connectObject(`notify::${prop}`, () => this.reload(), this);
        for (const prop of STATE_PROPS)
            this.window.connectObject(`notify::${prop}`, () => this._syncState(), this);
        this.window.connectObject(
            'notify::appears-focused', () => this._syncFocus(),
            'size-changed', () => this._onSizeChanged(),
            'unmanaging', () => this._disconnectWindow(),
            this);
        this.reload();
    }

    _disconnectWindow() {
        // Fechando: os botões acompanham a animação, mas não agem mais.
        this.window?.disconnectObject(this);
        this._lights?.freeze();
        this._gone = true;
    }

    /** Há mais de um monitor, escala ou perfil envolvido: recalcula tudo. */
    reload() {
        if (this._gone)
            return;
        this._eligible = isEligible(this.window);
        const config = this._manager.config;
        this._layout = null;
        this._ignored = true;
        if (this._eligible) {
            const ids = windowIds(this.window);
            this._ignored = ids.some(id => config.ignored.has(id));
            if (!this._ignored) {
                const kind = windowKind(this.window);
                const key = profileKey(ids, config.profiles);
                // Flatpak só enxerga o gtk.css se a permissão foi dada.
                const css = this.window.get_sandboxed_app_id() && !config.gtkCssFlatpak
                    ? null : config.gtkCss;
                this._layout = resolveLayout({...config, gtkCss: css}, kind,
                    key ? mergedProfile(key, config.profiles) : {});
            }
        }
        this._syncActors();
        this._syncState();
    }

    _syncActors() {
        if (this._layout && !this._lights) {
            this._lights = new TrafficLights();
            this._lights.connect('activated', (_l, kind) => this._activate(kind));
            this.actor.add_child(this._lights);
        } else if (!this._layout && this._lights) {
            this._lights.destroy();
            this._lights = null;
        }

        const wantStrip = this._layout?.strip > 0 && this._manager.config.doubleClick;
        if (wantStrip && !this._strip) {
            this._strip = this._createStrip();
            this.actor.insert_child_below(this._strip, this._lights);
        } else if (!wantStrip && this._strip) {
            this._strip.destroy();
            this._strip = null;
        }

        const wantShadow = this._eligible && !this._ignored && this._manager.textures !== null;
        if (wantShadow && !this._shadow) {
            this._shadow = new WindowShadow();
            this.actor.insert_child_at_index(this._shadow, 0);
        } else if (!wantShadow && this._shadow) {
            this._shadow.destroy();
            this._shadow = null;
        }
        this._shadow?.setTextures(this._manager.textures);
        this._syncVolume();

        if (this._lights) {
            this._lights.setLayout(this._layout);
            this._lights.setColors(this._manager.config.colors);
            const kinds = new Set(KINDS);
            if (!this.window.can_close())
                kinds.delete('close');
            if (!this.window.can_minimize())
                kinds.delete('minimize');
            if (!this.window.can_maximize())
                kinds.delete('maximize');
            this._lights.setAvailable(kinds);
        }
    }

    _syncVolume() {
        const wanted = this._shadow !== null && this._shadow !== undefined &&
            this.window.get_client_type() === Meta.WindowClientType.X11;
        if (!wanted && this._volume) {
            this.actor.remove_effect(this._volume);
            this._volume = null;
        } else if (wanted && this._volume) {
            const {spread, offset} = this._manager.textures.metrics;
            this._volume.margin = spread + offset;
        } else if (wanted) {
            const {spread, offset} = this._manager.textures.metrics;
            this._volume = new VolumeEffect(spread + offset);
            // Um efeito só enxerga a área dos que vêm ANTES dele na lista, e o
            // Clutter só deixa pôr no fim. Então os que já estavam lá (ex.:
            // Soft Corners) voltam para depois do nosso, na mesma ordem.
            const others = this.actor.get_effects();
            this.actor.add_effect_with_name('aerolights-volume', this._volume);
            if (!others.some(e => e instanceof Clutter.DeformEffect)) {
                for (const effect of others) {
                    this.actor.remove_effect(effect);
                    this.actor.add_effect(effect);
                }
            }
        }
    }

    _onChildAdded(child) {
        if (child === this._lights || child === this._strip || child === this._shadow)
            return;
        if (this._strip)
            this.actor.set_child_above_sibling(this._strip, null);
        if (this._lights)
            this.actor.set_child_above_sibling(this._lights, null);
    }

    /** Tela cheia, maximizada… */
    _syncState() {
        if (this._gone)
            return;
        const fullscreen = this.window.is_fullscreen();
        if (this._lights)
            this._lights.visible = !fullscreen;
        if (this._strip)
            this._strip.visible = !fullscreen;
        this._flat = fullscreen || this.window.is_maximized();
        this._syncFocus(false);
        this._syncGeometry();
    }

    _onSizeChanged() {
        // Só aqui: a janela pode ter nascido sem tamanho.
        if (isEligible(this.window) !== this._eligible)
            this.reload();
        else
            this._syncGeometry();
    }

    _syncGeometry() {
        if (this._gone)
            return;
        // A origem do ator é a do buffer (que inclui a sombra do app).
        const frame = this.window.get_frame_rect();
        const buffer = this.window.get_buffer_rect();
        const left = frame.x - buffer.x;
        const top = frame.y - buffer.y;

        if (this._lights) {
            const {x, y, corner} = this._layout;
            const {pad} = this._lights;
            this._lights.set_position(
                corner === 'right'
                    ? left + frame.width - x - this._lights.width + pad.x
                    : left + x - pad.x,
                top + y - pad.y);
        }
        if (this._strip) {
            const end = this._layout.corner === 'right'
                ? left : this._lights.x + this._lights.width;
            this._strip.set_position(end, top);
            this._strip.set_size(Math.min(this._layout.strip, frame.width), this._layout.y * 2 + this._layout.size);
        }
        if (this._shadow && !this._flat)
            this._shadow.setFrame(left, top, frame.width, frame.height);
    }

    _syncFocus(animate = true) {
        if (this._gone)
            return;
        const focused = this.window.appears_focused;
        this._lights?.setFocused(focused);
        this._fadeShadow(animate);
    }

    _fadeShadow(animate) {
        if (!this._shadow)
            return;
        const {shadowFocused, shadowUnfocused} = this._manager.config;
        const hidden = this._flat || this._shadowHolds > 0;
        const strength = hidden ? 0
            : this.window.appears_focused ? shadowFocused : shadowUnfocused;
        this._shadow.fadeTo(strength, animate);
    }

    /**
     * Esconde a sombra durante o genie. O Clutter desenha a janela deformada
     * numa textura do tamanho do ator, e a parte da sombra que fica para
     * fora apareceria cortada.
     */
    holdShadow() {
        this._shadowHolds = 1;
        this._fadeShadow(false);
    }

    releaseShadow() {
        if (!this._shadowHolds)
            return;
        this._shadowHolds = 0;
        if (!this._gone)
            this._fadeShadow(true);
    }

    /**
     * Restaurando: a sombra volta quando a animação termina, seja ela um genie
     * (um DeformEffect no ator) ou a do GNOME (uma transição).
     */
    releaseWhenSettled() {
        if (this._laterId)
            return;
        // Um efeito removido não emite sinal: conferimos antes de cada quadro,
        // e só enquanto a animação dura. (Dentro dos sinais do Mutter ainda é
        // cedo: um genie pode estar trocando a animação do GNOME pela dele.)
        this._laterId = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
            const busy = this.actor.get_effects().some(e => e instanceof Clutter.DeformEffect) ||
                ['scale-x', 'scale-y', 'opacity'].some(p => this.actor.get_transition(p));
            if (busy)
                return true;
            this._laterId = 0;
            if (!this.window.minimized)
                this.releaseShadow();
            return false;
        });
    }

    _stopSettling() {
        if (this._laterId)
            global.compositor.get_laters().remove(this._laterId);
        this._laterId = 0;
    }

    _activate(kind) {
        if (this._gone)
            return;
        switch (kind) {
        case 'close':
            this.window.delete(global.get_current_time());
            break;
        case 'minimize':
            // Sem animação própria: quem estiver animando (Orla Dock, o
            // nosso genie ou o GNOME) reage ao sinal do Mutter.
            this.window.minimize();
            break;
        case 'maximize':
            this.toggleMaximize();
            break;
        }
    }

    toggleMaximize() {
        if (this.window.is_maximized())
            this.window.unmaximize();
        else if (this.window.can_maximize())
            this.window.maximize();
    }

    /**
     * Faixa invisível para o duplo clique, só em apps cujo perfil pede. Ela
     * fica por cima do app, então arrastar a partir dela move a janela.
     */
    _createStrip() {
        const strip = new St.Widget({name: 'aerolights-strip', reactive: true});
        let pressX = 0, pressY = 0, pressed = false;
        strip.connect('button-press-event', (_a, event) => {
            if (event.get_button() !== Clutter.BUTTON_PRIMARY || this._gone)
                return Clutter.EVENT_PROPAGATE;
            const now = event.get_time();
            const double = now - (this._lastPress ?? -Infinity) <
                this._manager.config.doubleClickTime;
            this._lastPress = double ? -Infinity : now;
            [pressX, pressY] = event.get_coords();
            pressed = !double;
            this.window.activate(now);
            if (double)
                this.toggleMaximize();
            return Clutter.EVENT_STOP;
        });
        strip.connect('motion-event', (_a, event) => {
            if (!pressed)
                return Clutter.EVENT_PROPAGATE;
            const [x, y] = event.get_coords();
            if (Math.hypot(x - pressX, y - pressY) < 6)
                return Clutter.EVENT_STOP;
            pressed = false;
            const sprite = global.stage.context.get_backend().get_sprite(global.stage, event);
            this.window.begin_grab_op(Meta.GrabOp.MOVING, sprite, event.get_time(), null);
            return Clutter.EVENT_STOP;
        });
        for (const signal of ['button-release-event', 'leave-event']) {
            strip.connect(signal, () => {
                pressed = false;
                return Clutter.EVENT_PROPAGATE;
            });
        }
        return strip;
    }

    destroy() {
        this._stopSettling();
        this.window.disconnectObject(this);
        this.actor.disconnectObject(this);
        this._gone = true;
        this._lights?.destroy();
        this._strip?.destroy();
        this._shadow?.destroy();
        if (this._volume)
            this.actor.remove_effect(this._volume);
        this._volume = null;
        this._lights = this._strip = this._shadow = null;
    }

    /** O ator da janela foi destruído (e os nossos filhos com ele). */
    dropped() {
        this._stopSettling();
        this.window.disconnectObject(this);
        this._gone = true;
        this._lights = this._strip = this._shadow = null;
    }
}
