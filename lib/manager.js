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

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {GenieEffect} from './genie.js';
import {Memory} from './memory.js';
import {WhenIdle} from './orla.js';
import {Sampler} from './sampler.js';
import {ShadowTextures} from './shadow.js';
import {WindowDecoration} from './decoration.js';
import {normalizeId, parseProfiles} from './profiles.js';

const SHADOW_KEYS = ['buttons-only', 'shadow-enabled', 'shadow-size', 'shadow-offset'];
// Opções que não mudam nada nas janelas abertas.
const INERT_KEYS = ['genie-enabled', 'genie-duration', 'learned'];

const DBUS_PATH = '/org/gnome/Shell/Extensions/AeroLights';
const DBUS_XML = `<node><interface name="org.gnome.Shell.Extensions.AeroLights">
  <method name="Dump"><arg type="s" direction="out"/></method>
</interface></node>`;

export class Manager {
    constructor(settings) {
        this._settings = settings;
        this._decorations = new Map();   // Meta.WindowActor → WindowDecoration
        this.textures = null;
        this._wmPrefs = new Gio.Settings({schema_id: 'org.gnome.desktop.wm.preferences'});

        this._settings.connectObject('changed', (_s, key) => this._onChanged(key), this);
        this._mousePrefs = new Gio.Settings({schema_id: 'org.gnome.desktop.peripherals.mouse'});
        this._interface = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        this._wmPrefs.connectObject('changed::button-layout', () => this._remeasureAll(), this);
        this._interface.connectObject('changed::color-scheme', () => this._reloadAll(), this);
        this._genie = new GenieEffect(settings);
        this._sync();
    }

    destroy() {
        this._settings.disconnectObject(this);
        this._wmPrefs.disconnectObject(this);
        this._genie.destroy();
        this._genie = null;
        this._interface.disconnectObject(this);
        this._stop();
        this._wmPrefs = this._mousePrefs = this._interface = null;
    }

    /** @returns {WindowDecoration|undefined} (usado nos testes) */
    decorationFor(actor) {
        return this._decorations.get(actor);
    }

    /**
     * Quantos botões nativos a janela deve ter em cada lado, pelo layout do
     * GNOME e pelo que ela permite. Apps com layout próprio não seguem isto: só
     * serve para saber quando procurar por menos de três.
     */
    expectedButtons(window) {
        const allowed = {
            close: window.can_close(), minimize: window.can_minimize(), maximize: window.can_maximize(),
        };
        const [left = '', right = ''] = this._wmPrefs.get_string('button-layout').split(':');
        const count = side => side.split(',').filter(kind => allowed[kind.trim()]).length || 3;
        return {left: count(left), right: count(right)};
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
        this.idle = new WhenIdle();
        this.sampler = new Sampler();
        this.memory = new Memory(this._settings);
        this._readConfig();
        this._createTextures();
        global.display.connectObject('window-created', (_d, window) => {
            const actor = window.get_compositor_private();
            if (actor)
                this._track(actor);
        }, this);
        this.grabbed = null;    // a janela sendo arrastada
        global.display.connectObject(
            'grab-op-begin', (_d, window) => (this.grabbed = window),
            'grab-op-end', (_d, window) => {
                this.grabbed = null;
                this._decorations.get(window?.get_compositor_private())?.remeasure();
            }, this);
        // Monitor, escala ou área útil mudaram: mede tudo de novo.
        global.display.connectObject('workareas-changed', () => this._remeasureAll(), this);
        Main.layoutManager.connectObject('monitors-changed', () => this._remeasureAll(), this);
        // Ao sair da Visão Geral e ao trocar de workspace, janelas que estavam
        // fora da tela passam a poder ser medidas.
        Main.overview.connectObject('hidden', () => this._remeasureAll(), this);
        global.workspace_manager.connectObject('active-workspace-changed',
            () => this._remeasureAll(), this);
        this._dbus = Gio.DBusExportedObject.wrapJSObject(DBUS_XML, {Dump: () => this.dump()});
        this._dbus.export(Gio.DBus.session, DBUS_PATH);
        global.window_manager.connectObject(
            'map', (_wm, actor) => {
                this._track(actor);
                this._decorations.get(actor)?.onMap();
            },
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
        Main.layoutManager.disconnectObject(this);
        Main.overview.disconnectObject(this);
        global.workspace_manager.disconnectObject(this);
        this._dbus.unexport();
        this._dbus = null;
        for (const decoration of this._decorations.values())
            decoration.destroy();
        this._decorations.clear();
        this.idle.destroy();
        this.idle = null;
        this.sampler.destroy();
        this.sampler = null;
        this.memory = null;
        this.grabbed = null;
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
        this.textures = s.get_boolean('shadow-enabled') && !s.get_boolean('buttons-only')
            ? new ShadowTextures(s.get_int('shadow-size'), s.get_int('shadow-offset')) : null;
    }

    _readConfig() {
        const s = this._settings;
        this.config = {
            size: s.get_int('button-size'),
            offsetX: s.get_int('offset-x'),
            offsetY: s.get_int('offset-y'),
            colors: {
                close: s.get_string('color-close'),
                minimize: s.get_string('color-minimize'),
                maximize: s.get_string('color-maximize'),
            },
            gray: s.get_string('color-unfocused'),
            dark: this._interface.get_string('color-scheme') === 'prefer-dark',
            debug: s.get_boolean('debug-geometry'),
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

    _remeasureAll() {
        for (const decoration of this._decorations.values())
            decoration.remeasure();
    }

    /** scripts/geometry.sh: a geometria calculada de cada janela, em JSON. */
    dump() {
        return JSON.stringify([...this._decorations.values()]
            .filter(d => d._eligible).map(d => d.describe()));
    }
}
