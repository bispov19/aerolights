// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// manager.js — cria e remove as decorações e guarda as opções já lidas.
//
// Arquitetura para a Etapa 2 (ainda não implementada):
//  • menu do botão verde: ouvir 'zoom-hover' de cada TrafficLights;
//  • animações de abrir/fechar: um módulo como o GenieEffect, com enable() no
//    construtor e destroy(), criado aqui ao lado dele.

import Gio from 'gi://Gio';

import {GenieEffect} from './genie.js';
import {ShadowTextures} from './shadow.js';
import {WindowDecoration} from './decoration.js';
import {nativeButtonsOnLeft, normalizeId, parseProfiles} from './profiles.js';

const SHADOW_KEYS = ['shadow-enabled', 'shadow-size', 'shadow-offset'];
// Opções que não mudam nada nas janelas abertas.
const INERT_KEYS = ['backups', 'genie-enabled', 'genie-duration'];

export class Manager {
    constructor(settings) {
        this._settings = settings;
        this._decorations = new Map();   // Meta.WindowActor → WindowDecoration
        this.textures = null;
        this._wmPrefs = new Gio.Settings({schema_id: 'org.gnome.desktop.wm.preferences'});

        this._settings.connectObject('changed', (_s, key) => this._onChanged(key), this);
        this._mousePrefs = new Gio.Settings({schema_id: 'org.gnome.desktop.peripherals.mouse'});
        this._wmPrefs.connectObject('changed::button-layout', () => this._reloadAll(), this);
        this._genie = new GenieEffect(settings);
        this._sync();
    }

    destroy() {
        this._settings.disconnectObject(this);
        this._wmPrefs.disconnectObject(this);
        this._genie.destroy();
        this._genie = null;
        this._stop();
        this._wmPrefs = this._mousePrefs = null;
    }

    /** @returns {WindowDecoration|undefined} (usado nos testes) */
    decorationFor(actor) {
        return this._decorations.get(actor);
    }

    get genie() {
        return this._genie;
    }

    _onChanged(key) {
        if (INERT_KEYS.includes(key))
            return;
        if (key === 'enabled') {
            this._sync();
            return;
        }
        if (!this._running)
            return;
        if (SHADOW_KEYS.includes(key))
            this._createTextures();
        this._reloadAll();
    }

    _sync() {
        const wanted = this._settings.get_boolean('enabled');
        if (wanted && !this._running)
            this._start();
        else if (!wanted && this._running)
            this._stop();
    }

    _start() {
        this._running = true;
        this._readConfig();
        this._createTextures();
        global.display.connectObject('window-created', (_d, window) => {
            const actor = window.get_compositor_private();
            if (actor)
                this._track(actor);
        }, this);
        global.window_manager.connectObject(
            'minimize', (_wm, actor) => this._decorations.get(actor)?.holdShadow(),
            'unminimize', (_wm, actor) => this._holdUntilShown(actor),
            this);
        for (const actor of global.get_window_actors())
            this._track(actor);
    }

    _stop() {
        if (!this._running)
            return;
        this._running = false;
        global.display.disconnectObject(this);
        global.window_manager.disconnectObject(this);
        for (const decoration of this._decorations.values())
            decoration.destroy();
        this._decorations.clear();
        this.textures = null;
    }

    _track(actor) {
        if (!this._decorations.has(actor) && actor.meta_window)
            this._decorations.set(actor, new WindowDecoration(this, actor));
    }

    /** Chamado pela decoração quando o ator da janela é destruído. */
    forget(decoration) {
        this._decorations.delete(decoration.actor);
        decoration.dropped();
    }

    _holdUntilShown(actor) {
        const decoration = this._decorations.get(actor);
        if (!decoration)
            return;
        decoration.holdShadow();
        decoration.releaseWhenSettled();
    }

    _createTextures() {
        const s = this._settings;
        this.textures = s.get_boolean('shadow-enabled')
            ? new ShadowTextures(s.get_int('shadow-size'), s.get_int('shadow-offset')) : null;
    }

    _readConfig() {
        const s = this._settings;
        this.config = {
            size: s.get_int('button-size'),
            spacing: s.get_int('button-spacing'),
            marginX: s.get_int('margin-x'),
            marginY: s.get_int('margin-y'),
            offsetX: s.get_int('offset-x'),
            offsetY: s.get_int('offset-y'),
            nativeLeft: nativeButtonsOnLeft(this._wmPrefs.get_string('button-layout')),
            gtkCss: s.get_boolean('gtk-css')
                ? {size: s.get_int('gtk-css-size'), spacing: s.get_int('gtk-css-spacing')} : null,
            gtkCssFlatpak: s.get_boolean('gtk-css-flatpak'),
            colors: {
                close: s.get_string('color-close'),
                minimize: s.get_string('color-minimize'),
                maximize: s.get_string('color-maximize'),
                unfocused: s.get_string('color-unfocused'),
            },
            doubleClick: s.get_boolean('double-click'),
            doubleClickTime: this._mousePrefs.get_int('double-click'),
            shadowFocused: s.get_int('shadow-focused') / 100,
            shadowUnfocused: s.get_int('shadow-unfocused') / 100,
            profiles: parseProfiles(s.get_string('profiles')),
            ignored: new Set(s.get_strv('ignored-apps').map(normalizeId).filter(id => id)),
        };
    }

    _reloadAll() {
        if (!this._running)
            return;
        this._readConfig();
        for (const decoration of this._decorations.values())
            decoration.reload();
    }
}
