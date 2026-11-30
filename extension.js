// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// extension.js — ponto de entrada. Tudo o que o enable() cria, o disable()
// destrói (atores, sinais, timeouts, texturas).

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {Manager} from './lib/manager.js';

export default class AeroLightsExtension extends Extension {
    enable() {
        this._manager = new Manager(this.getSettings());
    }

    disable() {
        this._manager?.destroy();
        this._manager = null;
    }
}
