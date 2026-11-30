// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// gtkStyle.js — o bloco do AeroLights está mesmo no gtk.css do usuário?
//
// Olhar o arquivo (e vigiá-lo) em vez de confiar numa opção: se alguém apagar
// o bloco, os apps GTK voltam a ter overlay em vez de ficar sem botões nossos.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const MARK = '>>> AeroLights >>>';

export class GtkStyle {
    constructor(onChanged) {
        this._onChanged = onChanged;
        this.active = false;
        this._cancellable = new Gio.Cancellable();
        this._file = Gio.File.new_for_path(GLib.build_filenamev([
            GLib.get_user_config_dir(), 'gtk-4.0', 'gtk.css']));
        try {
            this._monitor = this._file.monitor_file(Gio.FileMonitorFlags.WATCH_MOVES, null);
            this._monitor.connectObject('changed', () => this._load(), this);
        } catch (e) {
            console.warn(`AeroLights: sem vigiar o gtk.css: ${e.message}`);
        }
        this._load();
    }

    _load() {
        this._file.load_contents_async(this._cancellable, (file, result) => {
            let active = false;
            try {
                const [, bytes] = file.load_contents_finish(result);
                active = new TextDecoder().decode(bytes).includes(MARK);
            } catch (e) {
                if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                    return;
            }
            if (active === this.active)
                return;
            this.active = active;
            this._onChanged();
        });
    }

    destroy() {
        this._cancellable.cancel();
        this._monitor?.disconnectObject(this);
        this._monitor?.cancel();
        this._monitor = null;
        this._onChanged = null;
    }
}
